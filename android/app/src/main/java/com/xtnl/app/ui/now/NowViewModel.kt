package com.xtnl.app.ui.now

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.xtnl.app.AppGraph
import com.xtnl.app.core.CheckinLine
import com.xtnl.app.core.Fmt
import com.xtnl.app.core.NowLine
import com.xtnl.app.core.SendLine
import com.xtnl.app.core.YesterdayLine
import com.xtnl.app.data.CheckAnswer
import com.xtnl.app.data.CheckQuote
import com.xtnl.app.data.Landed
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.QueuedWrite
import com.xtnl.app.data.SendQueue
import com.xtnl.app.data.TaskItem
import com.xtnl.app.data.WorkItem
import com.xtnl.app.ui.check.CheckViewModel
import com.xtnl.app.ui.review.ReviewViewModel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import java.time.Instant
import java.util.UUID

/**
 * The opening screen: one thing at a time. The rows are the board's (CheckViewModel), the cards the one review run
 * (ReviewViewModel); only what is this screen's own lives here: what was put off or skipped today, what is on screen, the
 * one Undo, and what was done here today. core/NowLine holds the rules.
 *
 * Undo is only ever the last thing done, never something behind it: whatever is done next settles what came before (a
 * rating inside its Undo time is sent at once).
 */
class NowViewModel(private val graph: AppGraph, private val check: CheckViewModel, private val review: ReviewViewModel) : ViewModel() {

    /** The last thing done, while it can be taken back. [brings]: the thing it puts back on screen. */
    data class Undo(val id: String, val what: String, val brings: String?)

    /** One line of what was done here today: its name and what it came to ("+7 XP"). */
    data class Done(val id: String, val name: String, val end: String = "")

    data class Ui(
        /** The life day all of this is for. */
        val day: String? = null,
        val put: NowLine.Put = NowLine.Put(),
        val picked: List<String> = emptyList(),
        val current: String? = null,
        val undo: Undo? = null,
        val said: String = "",
        val log: List<Done> = emptyList(),
        /** Saved here, before the next /check says so. */
        val moodDone: Boolean = false,
        val weighDone: Boolean = false,
        val workDone: Int = 0,
        /** The check-in's pick and the weigh-in's figure, kept across a fold. Null: the last weigh-in's. */
        val cell: CheckinLine.Cell? = null,
        val figure: String? = null,
        /** The check-up's questions: 0 the grid with stress, 1 life, 2 the goal; and what they were answered so far. */
        val step: Int = 0,
        val stress: Int? = null,
        val life: Int? = null,
        /** What came back for the check-up, up until Next. */
        val reply: Reply? = null,
        val figureError: String? = null,
    )

    /** [answer] null: still on its way. [at]: the quote on screen; [kept]: the ones kept or let go here. */
    data class Reply(val answer: CheckAnswer? = null, val at: Int = 0, val kept: Map<String, Boolean> = emptyMap()) {
        val quote: CheckQuote? get() = answer?.quotes?.getOrNull(at)
        fun isKept(q: CheckQuote) = kept[q.key] ?: q.kept
    }

    private val _ui = MutableStateFlow(Ui())
    val ui: StateFlow<Ui> = _ui.asStateFlow()

    /** How the last thing done is taken back. False when it couldn't be just now. */
    private var takeBack: (() -> Boolean)? = null

    /** A weigh-in: its undo once the server has answered, or once the queue has landed it. */
    private class Weighing(val clientId: String) { var undo: JsonObject? = null; var queued = false; var takenBack = false }
    private var weighing: Weighing? = null

    /** Taken back here, by its Undo's id: put back as it was if that turns out not to have happened. [act]: when. */
    private class Undoing(val undo: Undo, val back: () -> Boolean, val line: Done?, val act: Int)
    private val undoing = mutableMapOf<String, Undoing>()

    /** Counts each thing done, so a failed Undo is only offered again while nothing was done after it. */
    private var acts = 0

    /** This screen is the one up. */
    private var here = true

    init {
        viewModelScope.launch { check.ui.map { it.data?.day }.distinctUntilChanged().collect { day -> if (day != null && day != _ui.value.day) open(day) } }
        // Another server, or demo data on or off: that source's day starts over.
        viewModelScope.launch {
            graph.settings.state.map { if (it.demo) SendQueue.DEMO else it.server }.distinctUntilChanged().drop(1).collect { forget(); _ui.value = Ui() }
        }
        viewModelScope.launch { check.events.collect(::follow) }
        // A batch of cards that is over is not asked again by itself today; Undo of its last card brings it back.
        viewModelScope.launch {
            review.ui.map { it.phase }.distinctUntilChanged().collect { p ->
                if (p == ReviewViewModel.Phase.SUMMARY || p == ReviewViewModel.Phase.EMPTY) putIt { it.skipped(NowLine.CARDS) }
            }
        }
        // What the run says about itself (a card deleted on the web) is said once, until the next thing.
        viewModelScope.launch {
            review.ui.map { it.note }.distinctUntilChanged().collect { line -> if (line != null && here) _ui.update { it.copy(said = line) } }
        }
        // A weigh-in that waited: its undo comes with what the queue landed; one the server refused is asked again.
        viewModelScope.launch {
            graph.sendQueue.landed.collect { l ->
                val w = weighing?.takeIf { l is Landed.Log && l.item.clientId == it.clientId } ?: return@collect
                w.queued = false
                answered(w, (l as Landed.Log).result.undo)
            }
        }
        viewModelScope.launch {
            graph.sendQueue.setAside.collect { note ->
                val w = weighing?.takeIf { note.item.clientId == it.clientId } ?: return@collect
                weighBack()
                expire("weigh:${w.clientId}")
            }
        }
    }

    private fun forget() {
        takeBack = null
        undoing.clear()
        weighing = null
        checkin = null
        mine = null
    }

    fun entered() { here = true }

    /** Another screen is up: what is done there comes after what was done here, so the Undo on offer ends. */
    fun left() {
        here = false
        takeBack = null
        _ui.update { it.copy(undo = null) }
    }

    /** The thing on screen stays there, whatever lands around it, until it is done, moved or put off. */
    fun shown(id: String) = _ui.update { if (it.current == id) it else it.copy(current = id) }

    /** Whether this screen says [e] itself: it was done, or taken back, here. Anything else still gets its own line. */
    fun says(e: CheckViewModel.Event): Boolean {
        fun ours(id: String, undoId: String) = _ui.value.log.any { it.id == id } || undoId in undoing
        return when (e) {
            is CheckViewModel.Event.TaskKept -> ours(idOf(e.templateId), "task:${e.templateId}")
            is CheckViewModel.Event.TaskQueued -> ours(idOf(e.templateId), "task:${e.templateId}")
            is CheckViewModel.Event.TaskUndone -> "task:${e.templateId}" in undoing
            is CheckViewModel.Event.WorkDone -> ours(NowLine.workId(e.item.id), "work:${e.item.id}")
            is CheckViewModel.Event.WorkQueued -> ours(NowLine.workId(e.item.id), "work:${e.item.id}")
            is CheckViewModel.Event.CheckinLogged -> e.clientId == mine
            is CheckViewModel.Event.CheckinQueued -> e.clientId == mine
            is CheckViewModel.Event.CheckinUndone -> MOOD_UNDO in undoing
            // The board's own moment is drawn on the board.
            is CheckViewModel.Event.BoardClear -> true
            else -> false
        }
    }

    private fun open(day: String) {
        forget()
        // Yesterday's batch is over with its day: today asks for its own.
        if (_ui.value.day != null && !review.ui.value.running) review.reset()
        val put = if (graph.source == SendQueue.DEMO) NowLine.Put() else NowLine.parsePut(graph.settings.nowPut, day)
        _ui.value = Ui(day = day, put = put)
    }

    private fun putIt(change: (NowLine.Put) -> NowLine.Put) {
        val before = _ui.value
        val put = change(before.put)
        if (put == before.put) return
        _ui.update { it.copy(put = put) }
        if (before.day != null && graph.source != SendQueue.DEMO) graph.settings.nowPut = NowLine.putText(before.day, put)
    }

    /** One more thing done: what came before it is settled, and its own Undo is the one on offer. */
    private fun did(undo: Undo?, said: String = "", forMs: Long? = null, back: (() -> Boolean)? = null) {
        review.release()
        acts++
        takeBack = back
        undo?.let { undoing -= it.id }
        _ui.update { it.copy(undo = undo, said = said, figureError = null) }
        if (undo != null && forMs != null) expireIn(forMs, undo)
    }

    private fun expireIn(ms: Long, undo: Undo) {
        // This Undo, not a later one of the same thing.
        viewModelScope.launch { delay(ms); if (_ui.value.undo === undo) expire(undo.id) }
    }

    private fun expire(id: String) {
        if (_ui.value.undo?.id != id) return
        takeBack = null
        _ui.update { it.copy(undo = null) }
    }

    // ── The thing on screen ─────────────────────────────────────────────────

    /** Brings a thing up now, wherever it was: put off, further down the list, or not asked today. */
    fun bring(id: String) {
        putIt { it.again(id) }
        _ui.update { it.copy(current = id, picked = if (id.startsWith("y:") && id !in it.picked) it.picked + id else it.picked, said = "", reply = null) }
    }

    fun later(item: NowLine.Item) {
        val put = _ui.value.put
        putIt { it.off(NowLine.offId(item)) }
        _ui.update { it.copy(current = null) }
        did(Undo("put:${item.id}", item.title, item.id), "Later today") { putIt { put }; true }
    }

    fun skip(item: NowLine.Item) {
        val put = _ui.value.put
        putIt { it.skipped(item.id) }
        _ui.update { it.copy(current = null) }
        did(Undo("put:${item.id}", item.title, item.id), "Skipped today") { putIt { put }; true }
    }

    fun doWaiting() {
        putIt { it.copy(later = emptyList()) }
        _ui.update { it.copy(said = "") }
    }

    /** What waits is left for today: it stays open on the board. */
    fun leaveWaiting(waiting: List<NowLine.Item>) {
        val put = _ui.value.put
        putIt { p -> waiting.fold(p) { q, i -> q.skipped(i.id) } }
        did(Undo("put:all", "what was left", null), "Left for today. They stay on Check") { putIt { put }; true }
    }

    // ── Done ────────────────────────────────────────────────────────────────

    fun done(item: NowLine.Item, mvv: Boolean = false, minutes: Int? = null, sessionId: String? = null, pages: Int? = null) {
        val task = item.task ?: return
        val key = keyOf(task, item.yesterday)
        // Its tick is still out (a double tap): the first one counts.
        if (key in check.ui.value.pending) return
        logged(Done(item.id, item.title))
        did(Undo("task:$key", item.title, item.id), forMs = TASK_UNDO_MS) { graph.feel.untick(ladder = false); check.undo(key) }
        check.complete(task, mvv = mvv, minutes = minutes, sessionId = sessionId, pages = pages, yesterday = item.yesterday)
    }

    fun workDone(item: NowLine.Item) {
        val work = item.work ?: return
        logged(Done(item.id, item.title))
        _ui.update { it.copy(workDone = it.workDone + 1) }
        did(Undo("work:${work.id}", item.title, item.id), forMs = TASK_UNDO_MS) {
            _ui.update { it.copy(workDone = (it.workDone - 1).coerceAtLeast(0)) }
            if (check.ui.value.queue.items.any { it.kind == SendLine.Kind.WORK_DONE && it.workId == work.id }) check.cancelWorkDone(work) else { check.workReopen(work); true }
        }
        check.workDone(work, holdMs = 0L)
    }

    fun pick(cell: CheckinLine.Cell) = _ui.update { it.copy(cell = cell) }

    fun stress(level: Int) = _ui.update { it.copy(stress = level, step = 1) }
    fun life(level: Int) = _ui.update { it.copy(life = level, step = 2) }
    fun stepBack() = _ui.update { it.copy(step = (it.step - 1).coerceAtLeast(0)) }

    /** The check-up is saved with what has been answered; [goal] is its last answer. */
    fun mood(goal: Int?, tookMs: Long?) {
        val (stress, life) = _ui.value.run { stress to life }
        val cell = _ui.value.cell ?: return
        val id = UUID.randomUUID().toString()
        _ui.update { it.copy(moodDone = true, cell = null, step = 0, stress = null, life = null, reply = Reply()) }
        logged(Done(NowLine.MOOD, "Checked in"))
        // Its Undo comes with the server's answer, which names what to take back.
        did(null)
        checkin = id
        mine = id
        undoing -= MOOD_UNDO
        check.checkin(cell, stress, "check", tookMs, id, life, goal)
    }

    /** Next: the day goes on. */
    fun replyDone() = _ui.update { it.copy(reply = null, said = "") }

    fun another() {
        val r = _ui.value.reply ?: return
        val n = r.answer?.quotes?.size ?: return
        val to = r.copy(at = (r.at + 1) % n)
        _ui.update { it.copy(reply = to, said = "") }
        // Shown, so it waits its turn next time. Nothing to say when that didn't reach the server.
        to.quote?.let { q -> viewModelScope.launch { graph.api.quote(q.key, "seen", UUID.randomUUID().toString()) } }
    }

    fun keep(q: CheckQuote) {
        val r = _ui.value.reply ?: return
        val keep = !r.isKept(q)
        fun set(v: Boolean, line: String) = _ui.update { u -> u.copy(reply = u.reply?.let { it.copy(kept = it.kept + (q.key to v)) }, said = line) }
        set(keep, "")
        viewModelScope.launch {
            val res = graph.api.quote(q.key, if (keep) "keep" else "unkeep", UUID.randomUUID().toString())
            if (res is Outcome.Err && _ui.value.reply != null) set(!keep, if (res.offline) "No connection. It wasn't changed" else res.message)
        }
    }

    /** The check-in sent from here that the server hasn't answered yet. */
    private var checkin: String? = null

    /** The last check-in made here, by its clientId: what is said about it is said here. */
    private var mine: String? = null

    private fun moodBack() {
        _ui.update { it.copy(moodDone = false, reply = null, log = it.log.filter { l -> l.id != NowLine.MOOD }) }
    }

    fun figure(text: String) = _ui.update { it.copy(figure = text.take(8), figureError = null) }

    fun weigh(figure: String, unit: String) {
        val text = NowLine.weighText(figure, unit)
        if (text == null) {
            _ui.update { it.copy(figureError = "Type your weight, like " + if (unit == "lb") "160.5" else "72.4") }
            return
        }
        val w = Weighing(UUID.randomUUID().toString())
        weighing = w
        _ui.update { it.copy(weighDone = true) }
        logged(Done(NowLine.WEIGH, "Weigh-in", text))
        did(Undo("weigh:${w.clientId}", "Weigh-in", NowLine.WEIGH), forMs = TASK_UNDO_MS) { unweigh(w) }
        val source = graph.source
        viewModelScope.launch {
            // Its own life day, fixed at the tap: one typed before 04:00 is never saved on the new day.
            val day = graph.sendQueue.today()
            when (val r = graph.api.log(text, "weight", w.clientId)) {
                is Outcome.Ok -> {
                    if (!w.takenBack) graph.changes.tryEmit("log")
                    answered(w, r.value.undo)
                }
                is Outcome.Err -> {
                    // Taken back meanwhile: it is never sent again. No answer may still mean it was saved, so the board is read.
                    if (w.takenBack) { graph.changes.tryEmit("log-undo"); return@launch }
                    if (r.offline && source == graph.source && graph.sendQueue.enqueue(QueuedWrite.log(w.clientId, source, day, text, "weight"))) {
                        w.queued = true
                        _ui.update { it.copy(said = "No connection. It sends by itself") }
                        return@launch
                    }
                    weighBack()
                    expire("weigh:${w.clientId}")
                    _ui.update { it.copy(said = "", figureError = r.message, current = NowLine.WEIGH) }
                }
            }
        }
    }

    private fun weighBack() = _ui.update { it.copy(weighDone = false, log = it.log.filter { l -> l.id != NowLine.WEIGH }) }

    /** The server has it, with what takes it back: that runs now when it was undone meanwhile. None: there is no Undo to offer. */
    private fun answered(w: Weighing, undo: JsonObject?) {
        w.undo = undo
        when {
            w.takenBack && undo != null -> unweigh(w)
            w.takenBack -> stays("weigh:${w.clientId}", "it was already saved", again = false)
            undo == null -> expire("weigh:${w.clientId}")
        }
    }

    private fun unweigh(w: Weighing): Boolean {
        w.takenBack = true
        weighBack()
        if (w.queued && graph.sendQueue.cancel(w.clientId)) return true
        // Still on its way: its answer brings what takes it back.
        val undo = w.undo ?: return true
        viewModelScope.launch {
            when (val r = graph.api.logUndo(undo, UUID.randomUUID().toString())) {
                is Outcome.Ok -> graph.changes.tryEmit("log-undo")
                is Outcome.Err -> { w.takenBack = false; stays("weigh:${w.clientId}", r.message) }
            }
        }
        return true
    }

    // ── The cards ───────────────────────────────────────────────────────────

    /** A rating's line, said after it. Its Undo is the run's own (ReviewViewModel.held). */
    fun rated(line: String) {
        acts++
        takeBack = null
        _ui.update { it.copy(undo = null, said = line) }
    }

    /** An option was picked: the server checks it, and nothing behind it can be taken back any more. */
    fun optionPicked() = did(null)

    fun moreCards() {
        putIt { it.again(NowLine.CARDS) }
        _ui.update { it.copy(current = NowLine.CARDS, said = "") }
        // A run left in the middle goes on where it was, its missed cards with it.
        if (review.ui.value.running) return
        if (review.ui.value.session?.waiting?.isNotEmpty() == true) review.again() else review.start()
    }

    // ── Undo ────────────────────────────────────────────────────────────────

    fun undo() {
        if (review.ui.value.held != null) {
            if (review.undoRating()) {
                putIt { it.again(NowLine.CARDS) }
                _ui.update { it.copy(current = NowLine.CARDS, said = "Undone. Rate it again") }
            }
            return
        }
        val u = _ui.value.undo ?: return
        val back = takeBack ?: return
        takeBack = null
        undoing[u.id] = Undoing(u, back, _ui.value.log.firstOrNull { it.id == u.brings }, acts)
        _ui.update { it.copy(undo = null, said = (if (u.id.startsWith("put:")) "Back: " else "Undone: ") + u.what, current = u.brings ?: it.current, log = it.log.filter { l -> l.id != u.brings }) }
        if (!back()) stays(u.id, "it's being sent now. Undo it once it has landed")
    }

    /**
     * An Undo that didn't happen: the thing is done after all, and says why. It is offered again ([again]) unless something
     * else has been done since.
     */
    private fun stays(undoId: String, why: String, again: Boolean = true) {
        val was = undoing.remove(undoId) ?: return
        _ui.update {
            it.copy(
                log = if (was.line == null || it.log.any { l -> l.id == was.line.id }) it.log else it.log + was.line,
                workDone = if (undoId.startsWith("work:")) it.workDone + 1 else it.workDone,
                moodDone = it.moodDone || undoId == MOOD_UNDO,
                weighDone = it.weighDone || undoId.startsWith("weigh:"),
                current = if (it.current == was.undo.brings) null else it.current,
                said = "It stays done: $why",
            )
        }
        if (!again || acts != was.act || !here || _ui.value.undo != null || review.ui.value.held != null) return
        takeBack = was.back
        _ui.update { it.copy(undo = was.undo) }
    }

    // ── What the board says back ────────────────────────────────────────────

    private fun follow(e: CheckViewModel.Event) {
        when (e) {
            is CheckViewModel.Event.TaskKept -> _ui.update { u ->
                val id = idOf(e.templateId)
                u.copy(log = u.log.map { if (it.id == id && e.xp > 0) it.copy(end = "+${Fmt.figure(e.xp)} XP") else it })
            }
            is CheckViewModel.Event.TaskFailed -> {
                val id = idOf(e.templateId)
                _ui.update { it.copy(log = it.log.filter { l -> l.id != id }) }
                expire("task:${e.templateId}")
            }
            is CheckViewModel.Event.UndoFailed -> stays(if (e.key == CheckViewModel.CHECKIN_KEY) MOOD_UNDO else "task:${e.key}", e.message)
            is CheckViewModel.Event.WorkFailed -> {
                val id = NowLine.workId(e.id)
                if (e.reopen) return stays("work:${e.id}", e.message)
                if (_ui.value.log.none { it.id == id }) return
                _ui.update { it.copy(log = it.log.filter { l -> l.id != id }, workDone = (it.workDone - 1).coerceAtLeast(0)) }
                expire("work:${e.id}")
            }
            is CheckViewModel.Event.CheckinLogged -> if (checkin == e.clientId) {
                checkin = null
                // Next may have been tapped already: then nothing comes up over what is on screen.
                _ui.update { u -> if (u.reply == null || u.reply.answer != null) u else u.copy(reply = e.answer?.takeIf { it.support != null || it.quotes.isNotEmpty() }?.let { Reply(it) }) }
                offerMood(e.undoMs) { check.undoCheckin(e.id); true }
            }
            // One that waited has landed: from now on the server's own undo takes it back, for as long as it allows.
            is CheckViewModel.Event.CheckinSent -> if (e.clientId == mine && _ui.value.undo?.id == MOOD_UNDO) {
                expire(MOOD_UNDO)
                offerMood(e.undoMs) { check.undoCheckin(e.id); true }
            }
            is CheckViewModel.Event.CheckinQueued -> if (checkin == e.clientId) {
                checkin = null
                _ui.update { it.copy(said = "No connection. It sends by itself", reply = null) }
                offerMood(TASK_UNDO_MS) { check.cancelCheckin(e.clientId) }
            }
            // Its Retry is the snackbar's, and so is what is said about it from here on.
            is CheckViewModel.Event.CheckinFailed -> if (checkin != null) { checkin = null; mine = null; moodBack() }
            else -> Unit
        }
    }

    /** The check-in's Undo, unless something was done after it. */
    private fun offerMood(forMs: Long, back: () -> Boolean) {
        if (forMs <= 0 || _ui.value.log.lastOrNull()?.id != NowLine.MOOD || _ui.value.undo != null || review.ui.value.held != null) return
        val u = Undo(MOOD_UNDO, "Check in", NowLine.MOOD)
        takeBack = { moodBack(); back() }
        _ui.update { it.copy(undo = u) }
        expireIn(forMs, u)
    }

    private fun logged(d: Done) = _ui.update { it.copy(log = it.log.filter { l -> l.id != d.id } + d, current = null, said = "") }

    companion object {
        private const val MOOD_UNDO = "mood"

        /** The server takes a tick back within ten minutes; a little less here, so an Undo on offer works. */
        const val TASK_UNDO_MS = 9 * 60_000L + 30_000L

        fun keyOf(t: TaskItem, yesterday: Boolean) = if (yesterday) YesterdayLine.key(t.templateId) else t.templateId

        /** A board row's key as a thing here: a Yesterday row's names itself. */
        fun idOf(key: String): String = if (YesterdayLine.isKey(key)) NowLine.taskId(YesterdayLine.templateOf(key), true) else NowLine.taskId(key, false)
    }
}

/** Everything the screen draws, worked out from the board, the run and this screen's own state. */
data class NowView(
    val queue: NowLine.Queue, val current: NowLine.Item?, val progress: NowLine.Progress, val leftLine: String,
    /** Rows of the Yesterday lane still open. */
    val yesterday: List<TaskItem>,
    /** Cards for another try, and due cards past this batch. */
    val retry: Int, val more: Int,
    val cardsLeft: Int,
)

fun nowViewOf(b: CheckViewModel.Ui, r: ReviewViewModel.Ui, n: NowViewModel.Ui, now: Instant, h24: Boolean): NowView {
    val data = b.data
    val s = r.session
    val sent = b.queue.items.filter { it.kind == SendLine.Kind.RATING }.mapNotNull { it.ideaId }.distinct().size
    val due = ((data?.review?.due ?: 0) - sent).coerceAtLeast(0)
    val running = r.running && s != null
    val over = r.phase == ReviewViewModel.Phase.SUMMARY
    // An option's result still on screen is its card's: the batch isn't over until it has been read.
    val left = when {
        running -> (s!!.queue.size + if (r.phase == ReviewViewModel.Phase.FEEDBACK) 1 else 0)
        over || r.phase == ReviewViewModel.Phase.EMPTY -> 0
        else -> due.coerceAtMost(ReviewViewModel.QUEUE_LIMIT)
    }
    val weigh = data?.weigh
    val weighQueued = b.queue.items.any { it.kind == SendLine.Kind.LOG && it.section == "weight" }
    val moodQueued = b.queue.items.any { it.kind == SendLine.Kind.CHECKIN && it.day == data?.day }
    val moodDone = n.moodDone || moodQueued || (CheckinLine.shows(b.checkin) && (b.checkin?.todayCount ?: 0) > 0)
    val weighDone = n.weighDone || weighQueued || weigh?.done == true
    val items = NowLine.itemsOf(
        NowLine.Input(
            tasks = b.tasks, yesterday = b.yesterday, work = b.work,
            askMood = CheckinLine.shows(b.checkin) && !moodDone, askWeigh = weigh?.ask == true && !weighDone,
            lastWeight = weigh?.lastKg?.let { NowLine.figureOf(it, weigh.unit) + " " + weigh.unit },
            cards = left, picked = n.picked, now = now, h24 = h24,
        )
    )
    val q = NowLine.queueOf(items, n.put)
    val done = s?.done ?: 0
    val progress = NowLine.progressOf(b.tasks, n.workDone, q.left, moodDone, weighDone, done, if (running) s!!.total else 0, cardsBefore = (data?.review?.doneToday ?: 0) > 0)
    return NowView(
        q, NowLine.currentOf(q.queue, n.current), progress, NowLine.leftLine(q.left, left, progress.done),
        yesterday = b.yesterday.filter { it.open },
        retry = if (over) s?.waiting?.size ?: 0 else 0,
        more = if (over) (r.dueTotal - r.webOnly - (s?.cardsAnswered ?: 0)).coerceAtLeast(0) else if (NowLine.CARDS in n.put.skip && running) left else if (NowLine.CARDS in n.put.skip && r.phase != ReviewViewModel.Phase.EMPTY) due else 0,
        cardsLeft = left,
    )
}
