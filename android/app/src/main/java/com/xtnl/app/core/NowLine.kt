package com.xtnl.app.core

import com.xtnl.app.data.TaskItem
import com.xtnl.app.data.WorkItem
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlin.math.roundToInt

/**
 * The opening screen's list, as pure rules: what is asked today, one thing at a time (the web's now-model.ts).
 *
 *   itemsOf     everything today still asks for, in order: what was picked by hand, a work job whose time has come, the
 *               check-in, the weigh-in, the cards, what is late, the main goal, then the rest (musts, tasks, work, habits)
 *   queueOf     the same without what was put off or skipped, and what was put off, kept apart
 *   progressOf  the bar: done today against everything today asked for
 *   Put         what was put off or skipped today, one short line kept on the phone, for one life day
 *
 * The rows are the board's own (/check), so this never decides what is due.
 */
object NowLine {
    enum class Tone { LATE, MUST, HABIT, PLAIN }
    enum class Kind { MOOD, WEIGH, CARDS, TASK, WORK }

    data class Item(
        val id: String, val kind: Kind, val title: String, val minutes: Double, val tone: Tone, val note: String,
        val task: TaskItem? = null,
        /** A row of the Yesterday lane: it counts for yesterday. */
        val yesterday: Boolean = false,
        val work: WorkItem? = null,
    )

    const val MOOD = "mood"
    const val WEIGH = "weigh"
    const val CARDS = "cards"
    private const val MOOD_MIN = 0.2
    private const val WEIGH_MIN = 0.3
    /** 20 seconds a card, as the rest of the app counts it. */
    const val CARD_MIN = 1.0 / 3
    private const val WORK_MIN = 10
    /** A row the board gives no estimate for. */
    private const val TASK_MIN = 10

    /** Past this many the bar is one piece: its pieces would be thinner than the gaps between them. */
    const val SEGMENTS_MAX = 16

    fun taskId(templateId: String, yesterday: Boolean) = (if (yesterday) "y:" else "t:") + templateId
    fun workId(id: String) = "w:$id"

    fun spanOf(minutes: Double): String {
        val m = minutes.roundToInt().coerceAtLeast(1)
        return if (m < 60) "$m min" else "${m / 60} h" + (if (m % 60 != 0) " ${m % 60} min" else "")
    }

    private val LATE = Regex("""^late (\d+)d$""")
    private fun late(t: TaskItem) = t.dueLabel?.startsWith("late") == true

    /** The quiet line over a task: what kind it is, how long, and why today. */
    fun noteOf(t: TaskItem, yesterday: Boolean): String = listOfNotNull(
        if (t.goal != null) "Your goal" else when (t.lane) { "MUST" -> "Must"; "HABIT" -> "Habit"; else -> "Task" },
        spanOf((t.minutes ?: TASK_MIN).toDouble()),
        if (yesterday) "from yesterday" else t.dueLabel?.takeIf { it.isNotBlank() }?.let { d -> LATE.find(d)?.let { Fmt.plural(it.groupValues[1].toInt(), "day") + " late" } ?: d },
    ).joinToString(", ")

    fun taskItem(t: TaskItem, yesterday: Boolean = false): Item = Item(
        taskId(t.templateId, yesterday), Kind.TASK, t.title, (t.minutes ?: TASK_MIN).toDouble(),
        when { yesterday || late(t) -> Tone.LATE; t.lane == "MUST" -> Tone.MUST; t.lane == "HABIT" -> Tone.HABIT; else -> Tone.PLAIN },
        noteOf(t, yesterday), task = t, yesterday = yesterday,
    )

    fun workItem(w: WorkItem, now: Instant, h24: Boolean = false): Item {
        val at = TimeLabels.parseInstant(w.dueAt)
        val today = TimeLabels.lifeDay(now)
        val day = at?.let { TimeLabels.lifeDay(it) }
        val late = at != null && day != null && (if (w.allDay) day < today else at < now)
        val time = at?.let { TimeLabels.clock(it, h24 = h24) }
        val whenDue = when {
            day == null -> null
            day < today -> Fmt.plural(ChronoUnit.DAYS.between(day, today).toInt(), "day") + " late"
            w.allDay -> "today"
            late -> "late, $time"
            else -> time
        }
        return Item(
            workId(w.id), Kind.WORK, w.title, WORK_MIN.toDouble(), if (late) Tone.LATE else Tone.PLAIN,
            listOfNotNull(w.boardName, w.customer?.name, whenDue).filter { it.isNotBlank() }.joinToString(", ").ifEmpty { "Work" }, work = w,
        )
    }

    data class Input(
        val tasks: List<TaskItem> = emptyList(),
        val yesterday: List<TaskItem> = emptyList(),
        val work: List<WorkItem> = emptyList(),
        val askMood: Boolean = false,
        val askWeigh: Boolean = false,
        /** The last weigh-in as shown ("73.4 kg"), or null. */
        val lastWeight: String? = null,
        /** Cards left in this batch. */
        val cards: Int = 0,
        /** Rows not asked today that were picked by hand, by id, first. */
        val picked: List<String> = emptyList(),
        val now: Instant,
        val h24: Boolean = false,
    )

    /** Whether a row of today is asked here at all: open, and not a side quest. One that rests or completes itself is not open. */
    private fun asked(t: TaskItem) = t.open && !t.side

    fun itemsOf(i: Input): List<Item> {
        val open = i.tasks.filter(::asked).map { taskItem(it) }
        val jobs = i.work.map { workItem(it, i.now, i.h24) }
        val musts = open.filter { it.task?.lane == "MUST" }
        val habits = open.filter { it.task?.lane == "HABIT" }
        val rest = musts + (open - musts.toSet() - habits.toSet()) + jobs + habits
        val first = buildList {
            if (i.askMood) add(Item(MOOD, Kind.MOOD, "How do you feel right now?", MOOD_MIN, Tone.PLAIN, "Check in, 5 seconds"))
            if (i.askWeigh) add(Item(WEIGH, Kind.WEIGH, "What do you weigh today?", WEIGH_MIN, Tone.PLAIN, "Weigh-in" + (i.lastWeight?.let { ", last time $it" } ?: "")))
            if (i.cards > 0) add(Item(CARDS, Kind.CARDS, Fmt.plural(i.cards, "card") + " to review", i.cards * CARD_MIN, Tone.PLAIN, spanOf(i.cards * CARD_MIN)))
        }
        // A call set for 10:00 can't wait behind the cards.
        val today = TimeLabels.lifeDay(i.now)
        val rang = jobs.filter { j ->
            j.tone == Tone.LATE && j.work?.allDay == false && TimeLabels.parseInstant(j.work.dueAt)?.let { TimeLabels.lifeDay(it) } == today
        }
        val every = i.yesterday.filter { it.open }.map { taskItem(it, yesterday = true) } + i.tasks.filter { it.open }.map { taskItem(it) }
        val picked = i.picked.mapNotNull { id -> every.firstOrNull { it.id == id } }
        val late = rest.filter { it.tone == Tone.LATE && it !in rang }
        // The main goal comes before the other tasks: it is what the day is for.
        val (goal, others) = rest.filter { it.tone != Tone.LATE }.partition { it.task?.goal != null }
        return (picked + rang + first + late + goal + others).distinctBy { it.id }
    }

    // ── Put off, and skipped ────────────────────────────────────────────────

    /** [later] put off for later today, in the order it was; [skip] left out for today (a check-in, a weigh-in, the cards after a batch). */
    data class Put(val later: List<String> = emptyList(), val skip: List<String> = emptyList()) {
        fun off(id: String) = copy(later = without(later, id) + id)
        fun skipped(id: String) = Put(without(later, id), skip - id + id)
        fun again(vararg ids: String) = ids.fold(this) { p, id -> Put(without(p.later, id), p.skip - id) }

        private fun without(list: List<String>, id: String) = list.filter { thingOf(it) != thingOf(id) }
    }

    /**
     * How a thing is put off: a work job whose time is still to come only waits until then ("s:" before its id), so a call
     * set for 3 pm that is put off in the morning still comes up at 3.
     */
    fun offId(i: Item): String = if (i.work != null && !i.work.allDay && i.tone != Tone.LATE) "s:" + i.work.id else i.id

    private fun untilItsTime(id: String) = id.startsWith("s:")
    private fun thingOf(id: String) = if (untilItsTime(id)) workId(id.drop(2)) else id

    private const val PUT_MAX = 60
    private val ID = Regex("""^(?:mood|weigh|cards|[tyws]:[A-Za-z0-9_-]{1,64})$""")

    fun putText(day: String, put: Put): String =
        listOf(day, put.later.takeLast(PUT_MAX).joinToString(","), put.skip.takeLast(PUT_MAX).joinToString(",")).joinToString("|")

    fun parsePut(raw: String?, day: String): Put {
        val p = raw.orEmpty().split("|")
        if (p[0] != day) return Put()
        fun ids(s: String?) = s.orEmpty().split(",").filter { ID.matches(it) }.distinct().take(PUT_MAX)
        return Put(ids(p.getOrNull(1)), ids(p.getOrNull(2)))
    }

    data class Queue(val queue: List<Item>, val waiting: List<Item>) {
        val left: List<Item> get() = queue + waiting
    }

    fun queueOf(items: List<Item>, put: Put): Queue {
        val left = items.filter { it.id !in put.skip }
        val waiting = put.later.mapNotNull { id -> left.firstOrNull { it.id == thingOf(id) && !(untilItsTime(id) && it.tone == Tone.LATE) } }
        return Queue(left - waiting.toSet(), waiting)
    }

    /** The thing on screen stays there whatever lands around it, until it is done, moved or put off. */
    fun currentOf(queue: List<Item>, id: String?): Item? = queue.firstOrNull { it.id == id } ?: queue.firstOrNull()

    // ── The line and the bar over it ────────────────────────────────────────

    /** "7 left, about 40 min"; the cards count one by one. */
    fun leftLine(left: List<Item>, cards: Int, done: Int): String {
        if (left.isEmpty()) return if (done > 0) "All done" else "Nothing due"
        val n = left.sumOf { if (it.kind == Kind.CARDS) cards.coerceAtLeast(1) else 1 }
        return "$n left, about ${spanOf(left.sumOf { it.minutes })}"
    }

    /** [part]: how much of the batch of cards is behind you, while it is under way. */
    data class Progress(val done: Int, val of: Int, val part: Float = 0f)

    /** [cardsDone] of [cardsOf] in this batch; a batch that is over counts as one thing done, [cardsBefore] one from before a restart. */
    fun progressOf(tasks: List<TaskItem>, workDone: Int, left: List<Item>, moodDone: Boolean, weighDone: Boolean, cardsDone: Int, cardsOf: Int, cardsBefore: Boolean = false): Progress {
        val under = left.any { it.kind == Kind.CARDS }
        val done = tasks.count { it.kept } + workDone + (if (moodDone) 1 else 0) + (if (weighDone) 1 else 0) + (if (!under && (cardsDone > 0 || cardsBefore)) 1 else 0)
        return Progress(done, done + left.size, if (under && cardsOf > 0) cardsDone.toFloat() / cardsOf else 0f)
    }

    // ── The weigh-in ────────────────────────────────────────────────────────

    private const val LB_PER_KG = 2.2046226218

    /** A stored weight in the user's own unit, one decimal: "73.4". */
    fun figureOf(kg: Double, unit: String): String = String.format(java.util.Locale.ROOT, "%.1f", if (unit == "lb") kg * LB_PER_KG else kg)

    /** The figure moved by [tenths]; as it was when it isn't a number. */
    fun nudge(figure: String, tenths: Int): String {
        val v = figure.trim().replace(',', '.').toDoubleOrNull() ?: return figure
        return String.format(java.util.Locale.ROOT, "%.1f", ((v * 10).roundToInt() + tenths) / 10.0)
    }

    /** The quick line a weigh-in is sent as ("73.4 kg"), or null when it isn't a weight. */
    fun weighText(figure: String, unit: String): String? {
        val f = figure.trim().replace(',', '.')
        if (!Regex("""\d{2,3}(?:\.\d{1,2})?""").matches(f)) return null
        return "$f $unit".takeIf { LogPreview.weight(it).ok }
    }
}
