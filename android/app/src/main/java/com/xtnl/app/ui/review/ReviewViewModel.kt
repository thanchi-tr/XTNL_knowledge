package com.xtnl.app.ui.review

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.xtnl.app.AppGraph
import com.xtnl.app.core.AnswerDraft
import com.xtnl.app.core.AnswerShape
import com.xtnl.app.core.CardKind
import com.xtnl.app.core.Comeback
import com.xtnl.app.core.ReviewSession
import com.xtnl.app.core.SendLine
import com.xtnl.app.data.AnswerResult
import com.xtnl.app.data.Fatigue
import com.xtnl.app.data.Landed
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.Quest
import com.xtnl.app.data.QueuedWrite
import com.xtnl.app.data.ReviewCard
import com.xtnl.app.data.celebrationTitles
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

/**
 * A review run: GET /review/queue, then one answer per card. The opening screen
 * and the Review tab are two views of the one run, so no card is asked twice.
 *
 *   most cards       a tap shows the answer ([show]), and the reader says Got it or Not yet ([rate]). The next card is up
 *                    at once: the rating is written to the send queue at the tap, held there [HOLD_MS] for [undoRating],
 *                    then sent, and sent again until it lands. Its points and level join the run when they come.
 *   multiple choice  the option goes to the server ([submit]), which checks it; it never waits on the phone.
 *
 * The run lives here, so folding, unfolding or switching tabs mid-run changes nothing.
 */
class ReviewViewModel(private val graph: AppGraph) : ViewModel() {

    enum class Phase { IDLE, LOADING, ANSWERING, REVEALED, SUBMITTING, FEEDBACK, SUMMARY, EMPTY, ERROR }

    data class Ui(
        val phase: Phase = Phase.IDLE,
        val session: ReviewSession? = null,
        val dueTotal: Int = 0,
        /** Due cards the app can't serve (DIAGRAM, an image to label), known when the queue came back short. */
        val webOnly: Int = 0,
        val draft: AnswerDraft = AnswerDraft(),
        /** The feedback for the card just answered, and that card. */
        val result: AnswerResult? = null,
        val answered: ReviewCard? = null,
        val answeredWasRetry: Boolean = false,
        val error: String? = null,
        val submitError: String? = null,
        /** A line about the run itself: a card deleted on the web was skipped. */
        val note: String? = null,
        val now: String? = null,
        /** Review fatigue (P30) as this run's queue said it: Fatigued's end, or null (none, switched off, an older server). */
        val fatigued: Fatigue? = null,
        val quest: Quest? = null,
        val streakSecured: Boolean = false,
        val celebrations: List<String> = emptyList(),
        /**
         * Tick per moment, for the animations. They keep counting across runs (a new run, an ended one), so a
         * moment's key is never reused: one played once is never taken for a new one.
         */
        val correctKey: Int = 0,
        val missKey: Int = 0,
        val levelUpKey: Int = 0,
        val summaryKey: Int = 0,
        val levelUps: Int = 0,
        /** The combo before the last answer (a break, a tier entered). */
        val prevCombo: Int = 0,
        /** Ticks with each run started: a card's showing is keyed by it (the same card can open two runs). */
        val run: Int = 0,
        /** The last rating while it can still be taken back: the card's words and which rating it was. */
        val held: HeldRating? = null,
        /** What was typed before looking (null: the field isn't open). For the reader's eyes: nothing grades it. */
        val typed: String? = null,
    ) {
        val card: ReviewCard? get() = session?.current
        val running: Boolean get() = phase == Phase.ANSWERING || phase == Phase.REVEALED || phase == Phase.SUBMITTING || phase == Phase.FEEDBACK
        /**
         * Due cards this run didn't reach (past the queue's limit, or the run ended early), so "Review more" has
         * something to start. Cards, not answers: a missed card's return is the same card.
         */
        val moreDue: Boolean get() = dueTotal - webOnly - (session?.cardsAnswered ?: 0) > 0
    }

    /** A rating inside its Undo time. */
    data class HeldRating(val card: String, val got: Boolean)

    /** The rating held now, the run from before it, and whether the queue has it (demo data goes straight to the demo). */
    private class Holding(val item: QueuedWrite, val before: ReviewSession, val typed: String?, val queued: Boolean)

    private var holding: Holding? = null
    private var holdJob: Job? = null
    /** This run's ratings by key: only their answers move its points. */
    private val runKeys = mutableSetOf<String>()
    /** Ratings on their way without the queue. */
    private val out = mutableSetOf<String>()
    /** How far the server's clock was from the phone's when this run's queue was read. */
    private var offsetMs: Long? = null

    private val _ui = MutableStateFlow(Ui())
    val ui: StateFlow<Ui> = _ui.asStateFlow()

    /** The last failed answer: the same card and the same answer again send the same clientId. */
    private var failedAnswer: Triple<String, AnswerDraft, String>? = null

    init {
        viewModelScope.launch {
            graph.sendQueue.landed.collect { l -> if (l is Landed.Rating && l.item.source == graph.source) paid(l.item, l.result) }
        }
        // Another server, or demo data on or off: its run was the old one's.
        viewModelScope.launch {
            graph.settings.state.map { if (it.demo) "demo" else it.server }.distinctUntilChanged().drop(1).collect { release(); reset() }
        }
    }

    /** Whether a tap shows this card's answer. An older server sends none, and a multiple choice is checked by the server. */
    fun reveals(card: ReviewCard?): Boolean = card?.back != null && CardKind.of(card.type) != CardKind.MCQ

    fun type(text: String?) = _ui.update { it.copy(typed = text?.take(TYPED_MAX)) }

    /** The tap: the answer is up. */
    fun show() = _ui.update { if (it.phase == Phase.ANSWERING && reveals(it.card)) it.copy(phase = Phase.REVEALED, note = null) else it }

    /** Got it, or Not yet. The next card is up at once; where a missed one goes is returned, null for Got it or no card to rate. */
    fun rate(got: Boolean): Comeback? {
        val u = _ui.value
        val s = u.session ?: return null
        val card = s.current ?: return null
        if (u.phase != Phase.REVEALED) return null
        // The one before it can't be taken back any more: Undo is only ever the last thing done.
        release()
        val at = SendLine.serverNow(System.currentTimeMillis(), offsetMs).toString()
        val item = QueuedWrite.rating(UUID.randomUUID().toString(), graph.source, at, card.prompt, card.ideaId, got, s.sessionMisses(card.ideaId), HOLD_MS)
        val back = if (got) null else s.comeback()
        runKeys += item.clientId
        holding = Holding(item, s, u.typed, queued = graph.sendQueue.enqueue(item))
        val next = s.rate(got)
        val now = next.current
        _ui.update {
            it.copy(
                session = next, held = HeldRating(card.prompt, got), typed = null, note = null, result = null, answered = null, submitError = null,
                draft = now?.let { c -> AnswerDraft.start(c) } ?: it.draft,
                phase = if (now == null) Phase.SUMMARY else Phase.ANSWERING,
                summaryKey = if (now == null) it.summaryKey + 1 else it.summaryKey,
            )
        }
        holdJob = viewModelScope.launch { delay(HOLD_MS); release() }
        return back
    }

    /** The held rating goes now: its Undo is over. */
    fun release() {
        val h = holding ?: return
        holding = null
        holdJob?.cancel()
        _ui.update { it.copy(held = null) }
        if (h.queued) {
            graph.sendQueue.release(h.item.clientId)
            graph.sendQueue.kick()
            return
        }
        // Demo data, or a queue that is full: straight to the server, once.
        val item = h.item
        out += item.ideaId.orEmpty()
        graph.scope.launch(kotlinx.coroutines.Dispatchers.Main) {
            when (val r = graph.api.rate(item.ideaId.orEmpty(), item.got == true, item.at.orEmpty(), item.misses, item.clientId)) {
                is Outcome.Ok -> { paid(item, r.value); graph.changes.tryEmit("review") }
                is Outcome.Err -> if (!SendLine.settled(item.kind, r)) _ui.update { it.copy(note = "A rating wasn't saved: ${r.message}") }
            }
            out -= item.ideaId.orEmpty()
        }
    }

    /** Takes the last rating back: its card is up again with its answer. False when it has already gone. */
    fun undoRating(): Boolean {
        val h = holding ?: return false
        holding = null
        holdJob?.cancel()
        if (h.queued && !graph.sendQueue.cancel(h.item.clientId)) {
            _ui.update { it.copy(held = null) }
            return false
        }
        runKeys -= h.item.clientId
        // What the server paid for the ones before it meanwhile stays.
        val points = _ui.value.session?.points ?: h.before.points
        val card = h.before.current ?: return false
        _ui.update { it.copy(session = h.before.copy(points = points), held = null, phase = Phase.REVEALED, typed = h.typed, draft = AnswerDraft.start(card), note = null, submitError = null) }
        return true
    }

    /** A rating's answer: its points and level join the run it was given in. */
    private fun paid(item: QueuedWrite, res: AnswerResult) {
        val mine = item.clientId in runKeys
        _ui.update {
            it.copy(
                session = if (mine) it.session?.paid(item.ideaId.orEmpty(), res.xp, res.levelTo) else it.session,
                quest = res.quest?.let { q -> q.copy(target = q.target ?: it.quest?.target) } ?: it.quest,
                streakSecured = it.streakSecured || (mine && res.streakSecured),
                celebrations = if (mine) it.celebrations + celebrationTitles(res.celebrations) else it.celebrations,
                levelUps = if (mine && res.leveledUp) it.levelUps + 1 else it.levelUps,
            )
        }
    }

    /** The cards rated here whose rating the server hasn't got yet: its queue may still list them. */
    private fun unsent(): Set<String> =
        out + graph.sendQueue.state.value.of(graph.source).items.filter { it.kind == SendLine.Kind.RATING }.mapNotNull { it.ideaId }

    /** The missed cards that had too few behind them, once more. */
    fun again() {
        // The summary may be of a run ended early: the cards not asked yet come first, then these.
        val s = _ui.value.session?.takeIf { it.waiting.isNotEmpty() && _ui.value.phase == Phase.SUMMARY } ?: return
        release()
        val next = s.again()
        val card = next.current ?: return
        _ui.update { it.copy(session = next, phase = Phase.ANSWERING, draft = AnswerDraft.start(card), typed = null, result = null, answered = null, note = null) }
    }

    override fun onCleared() = release()

    /** Starts a run. [seed] is /check's quest (done today, target), shown until an answer brings the server's. */
    fun start(seed: Quest? = null) {
        if (_ui.value.phase == Phase.LOADING) return
        // A new run's answers are new answers: none resends an old one's clientId.
        failedAnswer = null
        release()
        _ui.update { it.copy(phase = Phase.LOADING, error = null) }
        val source = graph.source
        viewModelScope.launch {
            // Ratings still on their way: the server lists their cards as due until they land, so as many more are asked for.
            val before = unsent()
            val limit = (QUEUE_LIMIT + before.size).coerceAtMost(SERVER_LIMIT)
            val r = graph.api.reviewQueue(limit)
            // Settings moved to another source meanwhile: these cards are the old one's.
            if (source != graph.source) return@launch
            when (r) {
                is Outcome.Ok -> {
                    offsetMs = SendLine.offsetOf(r.value.now, System.currentTimeMillis())
                    // Both reads count: one may have landed after the server listed its card and before the list came back.
                    val sent = before + unsent()
                    val fresh = r.value.cards.filter { it.ideaId !in sent }
                    val cards = fresh.take(QUEUE_LIMIT)
                    val dueTotal = (r.value.dueTotal - (r.value.cards.size - fresh.size)).coerceAtLeast(0)
                    // A short queue holds every due card the app can serve: the rest of dueTotal is for the web.
                    val webOnly = if (r.value.cards.size < limit) (r.value.dueTotal - r.value.cards.size).coerceAtLeast(0) else 0
                    if (cards.isEmpty() && r.value.cards.size >= limit) {
                        // Every card it could list is one rated here already: there may be more behind them.
                        _ui.update { it.copy(phase = Phase.ERROR, error = "Your last ratings are still being sent. Try again in a moment.") }
                    } else if (cards.isEmpty()) {
                        _ui.update { it.copy(phase = Phase.EMPTY, dueTotal = dueTotal, webOnly = webOnly, now = r.value.now, fatigued = r.value.fatigued) }
                    } else {
                        val s = ReviewSession(cards)
                        runKeys.clear()
                        val u = _ui.value
                        _ui.value = cleared(u).copy(
                            phase = Phase.ANSWERING, session = s, dueTotal = dueTotal, webOnly = webOnly, now = r.value.now, fatigued = r.value.fatigued,
                            draft = AnswerDraft.start(cards.first()), quest = seed, run = u.run + 1,
                        )
                    }
                }
                is Outcome.Err -> _ui.update { it.copy(phase = Phase.ERROR, error = r.message) }
            }
        }
    }

    fun edit(change: (AnswerDraft) -> AnswerDraft) = _ui.update { it.copy(draft = change(it.draft), submitError = null) }

    fun ready(): Boolean {
        val u = _ui.value
        val card = u.card ?: return false
        return u.phase == Phase.ANSWERING && AnswerShape.ready(card, u.draft)
    }

    fun submit() {
        val u = _ui.value
        val s = u.session ?: return
        val card = s.current ?: return
        if (u.phase != Phase.ANSWERING || !AnswerShape.ready(card, u.draft)) return
        val clientId = failedAnswer?.takeIf { it.first == card.ideaId && it.second == u.draft }?.third ?: UUID.randomUUID().toString()
        val wasRetry = s.isAgain(card.ideaId)
        release()
        _ui.update { it.copy(phase = Phase.SUBMITTING, submitError = null) }
        viewModelScope.launch {
            val r = graph.api.answer(card.ideaId, AnswerShape.shape(card, u.draft), s.combo, s.sessionMisses(card.ideaId), clientId)
            // The run moved on while this was grading (ended, or a new one): the server has the answer, this screen has gone.
            // The same run on the same card, not the same object: an earlier rating's points may have joined it meanwhile.
            val live = _ui.value.session?.takeIf { _ui.value.run == u.run && _ui.value.phase == Phase.SUBMITTING && it.current?.ideaId == card.ideaId }
            if (live == null) {
                if (r is Outcome.Ok) graph.changes.tryEmit("review")
                return@launch
            }
            when (r) {
                is Outcome.Ok -> {
                    failedAnswer = null
                    val res = r.value
                    val next = live.answer(res.correct, res.retry, res.xp, res.comboNext, res.levelTo)
                    _ui.update {
                        it.copy(
                            phase = Phase.FEEDBACK, session = next, result = res, answered = card, answeredWasRetry = wasRetry, note = null, prevCombo = s.combo,
                            // A null quest target means "not fixed yet": keep the one we have.
                            quest = res.quest?.let { q -> q.copy(target = q.target ?: it.quest?.target) } ?: it.quest, streakSecured = it.streakSecured || res.streakSecured,
                            celebrations = it.celebrations + celebrationTitles(res.celebrations),
                            correctKey = if (res.correct) it.correctKey + 1 else it.correctKey,
                            missKey = if (!res.correct) it.missKey + 1 else it.missKey,
                            levelUpKey = if (res.leveledUp) it.levelUpKey + 1 else it.levelUpKey,
                            levelUps = if (res.leveledUp) it.levelUps + 1 else it.levelUps,
                        )
                    }
                    graph.changes.tryEmit("review")
                }
                is Outcome.Err -> when {
                    // Deleted on the web: it can never be answered, so the run goes on without it.
                    r.code == "gone" -> skipCard("That card was deleted on the web, so it was skipped.")
                    alreadyRecorded(r) -> {
                        skipCard(r.message)
                        graph.changes.tryEmit("review")
                    }
                    else -> {
                        failedAnswer = Triple(card.ideaId, u.draft, clientId)
                        _ui.update { it.copy(phase = Phase.ANSWERING, submitError = r.message) }
                    }
                }
            }
        }
    }

    /** The current card leaves the run unanswered here; the next one, or the summary, follows. */
    private fun skipCard(note: String) {
        failedAnswer = null
        _ui.update { u ->
            val s = u.session?.skip() ?: return@update u
            val next = s.current
            u.copy(
                session = s,
                // It has left today's due cards either way.
                dueTotal = (u.dueTotal - 1).coerceAtLeast(0),
                phase = when { next != null -> Phase.ANSWERING; s.done > 0 -> Phase.SUMMARY; else -> Phase.EMPTY },
                draft = next?.let { AnswerDraft.start(it) } ?: u.draft,
                submitError = null,
                note = note,
                summaryKey = if (next == null && s.done > 0) u.summaryKey + 1 else u.summaryKey,
            )
        }
    }

    /** After the feedback: the next card, or the summary. */
    fun next() {
        val u = _ui.value
        if (u.phase != Phase.FEEDBACK) return
        val s = u.session ?: return
        val card = s.current
        if (card == null) {
            _ui.update { it.copy(phase = Phase.SUMMARY, summaryKey = it.summaryKey + 1) }
        } else {
            _ui.update { it.copy(phase = Phase.ANSWERING, draft = AnswerDraft.start(card), typed = null, result = null, answered = null, submitError = null, note = null) }
        }
    }

    /** End the run now: the summary of what was answered. */
    fun finish() {
        val u = _ui.value
        if (u.session == null || u.session.done == 0) {
            _ui.value = cleared(u)
            return
        }
        _ui.update { it.copy(phase = Phase.SUMMARY, summaryKey = it.summaryKey + 1) }
    }

    fun reset() { _ui.value = cleared(_ui.value) }

    /** Nothing of a run, but the moments' keys and the run count go on. */
    private fun cleared(u: Ui) = Ui(correctKey = u.correctKey, missKey = u.missKey, levelUpKey = u.levelUpKey, summaryKey = u.summaryKey, run = u.run, held = u.held)

    companion object {
        /** Cards asked for per run (the web runner's batch). */
        const val QUEUE_LIMIT = 15
        /** The most cards the server lists at once. */
        private const val SERVER_LIMIT = 50

        /** A rating waits this long for its Undo before it is sent (the web's). */
        const val HOLD_MS = 4_000L
        private const val TYPED_MAX = 2_000

        /**
         * 409 `recorded`: a resend of an answer the server already recorded for its clientId (the first reply was lost,
         * or the server failed after the write). Nothing was paid again and the first result isn't sent twice, so the
         * card counts as answered and the run moves on (docs/mobile-api.md, POST /review/answer).
         */
        fun alreadyRecorded(e: Outcome.Err): Boolean = e.code == "recorded"
    }
}
