package com.xtnl.app.ui.now

import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import com.xtnl.app.AppGraph
import com.xtnl.app.XtnlApp
import com.xtnl.app.core.CheckinLine
import com.xtnl.app.core.NowLine
import com.xtnl.app.core.ReviewSession
import com.xtnl.app.core.TimeLabels
import com.xtnl.app.data.AnswerResult
import com.xtnl.app.data.CardBack
import com.xtnl.app.data.CheckData
import com.xtnl.app.data.CheckAnswer
import com.xtnl.app.data.CheckQuote
import com.xtnl.app.data.CheckinBody
import com.xtnl.app.data.CheckinResult
import com.xtnl.app.data.CheckinState
import com.xtnl.app.data.CheckinUndoResult
import com.xtnl.app.data.CompleteResult
import com.xtnl.app.data.DemoApi
import com.xtnl.app.data.LogResult
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.QuestsData
import com.xtnl.app.data.ReviewCard
import com.xtnl.app.data.QuoteResult
import com.xtnl.app.data.ReviewQueue
import com.xtnl.app.data.ReviewSummary
import com.xtnl.app.data.TaskItem
import com.xtnl.app.data.UndoTaskResult
import com.xtnl.app.data.WeighState
import com.xtnl.app.data.WorkItem
import com.xtnl.app.data.WorkResult
import com.xtnl.app.data.XtnlApi
import com.xtnl.app.ui.check.CheckViewModel
import com.xtnl.app.ui.review.ReviewViewModel
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * The opening screen's Undo and order against a server that is slow, out of reach, or says no: what is on screen, what
 * the server ends up with, and what the user is told agree. The view models are the real ones; only the server is not.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = XtnlApp::class)
class NowFlowTest {
    private val offline = Outcome.Err("No connection.", offline = true)
    private val refused = Outcome.Err("The server had a problem.", code = "server", status = 500)

    /** One day on a server: its rows, and what was written to it. */
    private inner class Server(demo: DemoApi = DemoApi()) : XtnlApi by demo {
        var up = true
        var fail: Outcome.Err? = null
        /** Holds the next write until it is completed. */
        var gate: CompletableDeferred<Unit>? = null
        var tasks = listOf(TaskItem("wash", "Wash the dishes"), TaskItem("run", "Run"))
        val ticked = mutableSetOf<String>()
        var jobs = emptyList<WorkItem>()
        val closed = mutableSetOf<String>()
        var mood: CheckinState? = null
        var weigh: WeighState? = null
        val moods = mutableListOf<String>()
        val said = mutableListOf<CheckinBody>()
        var answer: CheckAnswer? = null
        val quotes = mutableListOf<String>()
        val weights = mutableListOf<String>()
        var due = emptyList<String>()
        val rated = mutableListOf<Pair<String, Boolean>>()
        val asked = mutableListOf<Int>()
        var reads = 0

        private suspend fun <T> write(run: () -> T): Outcome<T> {
            gate?.await()
            if (!up) return offline
            fail?.let { return it }
            return Outcome.Ok(run())
        }

        override suspend fun check(): Outcome<CheckData> {
            reads++
            if (!up) return offline
            val now = Instant.now()
            return Outcome.Ok(
                CheckData(
                    now = now.toString(), day = TimeLabels.lifeDay(now).toString(), tasks = tasks.map { if (it.templateId in ticked) it.copy(status = "DONE") else it },
                    work = jobs.filter { it.id !in closed }, checkin = mood?.copy(todayCount = moods.size), weigh = weigh?.let { it.copy(ask = weights.isEmpty(), done = weights.isNotEmpty()) },
                    review = ReviewSummary(due = left().size, doneToday = rated.size),
                )
            )
        }

        private fun left() = due.filter { id -> rated.none { it.first == id } }

        override suspend fun quests(): Outcome<QuestsData> = offline
        override suspend fun completeTask(templateId: String, mvv: Boolean, clientId: String, minutes: Int?, sessionId: String?, pages: Int?, yesterday: Boolean, day: String?): Outcome<CompleteResult> =
            write { ticked += templateId; CompleteResult("i-$templateId", 7.0, "+7 XP") }
        override suspend fun undoTask(instanceId: String, clientId: String): Outcome<UndoTaskResult> = write { ticked -= instanceId.drop(2); UndoTaskResult(xp = -7.0) }
        override suspend fun workDone(id: String, clientId: String): Outcome<WorkResult> = write { closed += id; WorkResult(id) }
        override suspend fun workReopen(id: String, clientId: String): Outcome<WorkResult> = write { closed -= id; WorkResult(id) }
        override suspend fun checkin(body: CheckinBody, clientId: String): Outcome<CheckinResult> =
            write { moods += clientId; said += body; CheckinResult("c-$clientId", TimeLabels.lifeDay(Instant.now()).toString(), "Logged", undoUntil = Instant.now().plusSeconds(60).toString(), answer = answer) }
        override suspend fun quote(key: String, deed: String, clientId: String): Outcome<QuoteResult> = write { quotes += "$deed $key"; QuoteResult(key, deed) }
        override suspend fun checkinUndo(id: String, clientId: String): Outcome<CheckinUndoResult> = write { moods -= id.drop(2); CheckinUndoResult(id, 1, "Taken back") }
        override suspend fun log(text: String, section: String, clientId: String): Outcome<LogResult> =
            write { weights += text; LogResult("weight", "w", text, "Saved", undo = JsonObject(mapOf("w" to JsonPrimitive(text)))) }
        override suspend fun logUndo(undo: JsonObject, clientId: String): Outcome<Unit> = write { weights.clear() }
        override suspend fun reviewQueue(limit: Int): Outcome<ReviewQueue> {
            asked += limit
            if (!up) return offline
            val cards = left()
            return Outcome.Ok(ReviewQueue(Instant.now().toString(), cards.size, cards.take(limit).map { ReviewCard(it, "SHORT", "Q $it", back = CardBack(listOf("A $it"))) }))
        }
        override suspend fun rate(ideaId: String, got: Boolean, at: String, sessionMisses: Int, clientId: String): Outcome<AnswerResult> =
            write { rated += ideaId to got; AnswerResult(correct = got, xp = 1.0) }
    }

    private val app get() = ApplicationProvider.getApplicationContext<XtnlApp>()

    private inner class Phone(val server: Server) {
        val graph = AppGraph(app, server)
        val check = CheckViewModel(graph)
        val review = ReviewViewModel(graph)
        val now = NowViewModel(graph, check, review)
        val view get() = nowViewOf(check.ui.value, review.ui.value, now.ui.value, Instant.now(), true)

        init { settle("the board is read") { check.ui.value.data?.day != null && now.ui.value.day != null } }

        /** The screen's own part: what is up is pinned. */
        fun current(): NowLine.Item? = view.current?.also { now.shown(it.id) }

        fun settle(what: String, ok: () -> Boolean) {
            val end = System.currentTimeMillis() + 8_000
            while (true) {
                shadowOf(Looper.getMainLooper()).idle()
                if (ok()) return
                assertTrue("never: $what (said \"${now.ui.value.said}\", current ${view.current?.id}, waiting ${check.ui.value.queue.items.size})", System.currentTimeMillis() < end)
                Thread.sleep(10)
            }
        }

        /** The board is read again after everything asked for so far. */
        fun reread() {
            val n = server.reads
            settle("the last read ends") { !check.ui.value.refreshing }
            check.refresh()
            settle("the board is read again") { server.reads > n && !check.ui.value.refreshing }
        }

        fun back() { server.up = true; check.sendWaiting(); settle("what waited is sent") { check.ui.value.queue.items.isEmpty() } }
    }

    private fun job(id: String, title: String, inMin: Long) = WorkItem(id, title = title, dueAt = Instant.now().plus(inMin, ChronoUnit.MINUTES).toString())
    private val warm = CheckinLine.Cell(2, 1)

    @Test fun aJobUndoneWhileItsDoneIsStillOutIsNeverMarkedDone() {
        // The Done never gets through: it must not wait on the phone and be sent later.
        val s = Server().apply { tasks = emptyList(); jobs = listOf(job("bob", "Call Bob", 60)) }
        val p = Phone(s)
        s.gate = CompletableDeferred()
        p.now.workDone(p.current()!!)
        p.settle("its row leaves") { p.current() == null }
        p.now.undo()
        assertEquals("w:bob", p.current()?.id)
        s.up = false
        s.gate!!.complete(Unit)
        s.gate = null
        p.settle("the Done has failed") { p.check.ui.value.queue.items.isEmpty() && s.closed.isEmpty() }
        repeat(20) { shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(10) }
        assertTrue("nothing of it waits", p.check.ui.value.queue.items.isEmpty())
        assertEquals("w:bob", p.current()?.id)

        // It gets through after all: it is opened again.
        s.up = true
        s.gate = CompletableDeferred()
        p.now.workDone(p.current()!!)
        p.now.undo()
        s.gate!!.complete(Unit)
        s.gate = null
        p.reread()
        p.settle("the server has it open") { s.closed.isEmpty() && p.current()?.id == "w:bob" }
        assertEquals(0, p.now.ui.value.workDone)
    }

    @Test fun aJobTakenBackComesBackEvenAfterTheBoardWasReadWithoutIt() {
        val s = Server().apply { tasks = emptyList(); jobs = listOf(job("bob", "Call Bob", 60)) }
        val p = Phone(s)
        p.now.workDone(p.current()!!)
        p.settle("it lands") { "bob" in s.closed }
        p.reread()
        assertTrue(p.check.ui.value.data!!.work.isEmpty())
        p.now.undo()
        assertEquals("it is up at once", "w:bob", p.current()?.id)
        p.settle("the server has it open") { s.closed.isEmpty() }
        p.reread()
        assertEquals("w:bob", p.current()?.id)
    }

    @Test fun anUndoTheServerRefusesSaysSoAndIsOfferedAgain() {
        val s = Server()
        val p = Phone(s)
        p.now.done(p.current()!!)
        p.settle("it lands") { p.now.ui.value.log.singleOrNull()?.end == "+7 XP" }
        assertEquals("t:run", p.current()?.id)
        s.up = false
        p.now.undo()
        p.settle("the refusal is said") { p.now.ui.value.said.startsWith("It stays done") }
        assertEquals("its line is back", listOf("t:wash"), p.now.ui.value.log.map { it.id })
        assertEquals("the next thing is up again", "t:run", p.current()?.id)
        s.up = true
        assertEquals("Wash the dishes", p.now.ui.value.undo?.what)
        p.now.undo()
        p.settle("it is taken back") { s.ticked.isEmpty() && p.current()?.id == "t:wash" }

        // The same for a job.
        s.jobs = listOf(job("bob", "Call Bob", 60))
        p.reread()
        p.now.bring("w:bob")
        p.now.workDone(p.current()!!)
        p.settle("the job lands") { "bob" in s.closed }
        s.fail = refused
        p.now.undo()
        p.settle("the refusal is said") { p.now.ui.value.said == "It stays done: The server had a problem." }
        assertEquals(1, p.now.ui.value.workDone)
        assertTrue(p.now.ui.value.undo != null && p.current()?.id != "w:bob")
    }

    @Test fun aWeighInThatWaitedIsTakenBackOffTheServerOnceItHasLanded() {
        val s = Server().apply { tasks = emptyList(); weigh = WeighState(lastKg = 73.0) }
        val p = Phone(s)
        assertEquals("weigh", p.current()?.id)
        s.up = false
        p.now.weigh("73.4", "kg")
        p.settle("it waits") { p.check.ui.value.queue.items.size == 1 }
        p.back()
        assertEquals(listOf("73.4 kg"), s.weights)
        p.now.undo()
        p.settle("the server has let it go") { s.weights.isEmpty() }
        p.reread()
        assertEquals("it is asked again", "weigh", p.current()?.id)
    }

    @Test fun aCheckUpIsFourTapsSavedOnceAndItsQuoteStaysUpUntilNext() {
        val s = Server().apply { mood = CheckinState(live = true); answer = CheckAnswer(listOf(CheckQuote("b:a-1", "One."), CheckQuote("b:b-1", "Two."))) }
        val p = Phone(s)
        p.now.pick(warm)
        p.now.stress(1)
        p.now.life(2)
        p.now.stepBack()
        assertEquals("back keeps what was said", 2, p.now.ui.value.life)
        p.now.life(3)
        assertEquals("nothing is sent before the last answer", 0, s.said.size)
        p.now.mood(0, null)
        p.settle("the quote is up") { p.now.ui.value.reply?.quote?.text == "One." }
        assertEquals(listOf(1, 3, 0), s.said.single().run { listOf(stress, life, goal) })
        assertEquals("the next one starts clean", listOf(0, null, null), p.now.ui.value.run { listOf(step, stress, life) })
        p.now.another()
        assertEquals("Two.", p.now.ui.value.reply?.quote?.text)
        p.now.keep(p.now.ui.value.reply!!.quote!!)
        p.settle("both reach the server") { s.quotes == listOf("seen b:b-1", "keep b:b-1") }
        assertTrue(p.now.ui.value.reply!!.run { isKept(quote!!) })
        s.up = false
        p.now.keep(p.now.ui.value.reply!!.quote!!)
        p.settle("one that didn't reach it is kept after all") { p.now.ui.value.said.startsWith("No connection") && p.now.ui.value.reply!!.run { isKept(quote!!) } }
        p.now.replyDone()
        assertNull(p.now.ui.value.reply)
    }

    @Test fun nextBeforeTheAnswerLandsKeepsTheQuoteAwayAndUndoTakesItOff() {
        val s = Server().apply { mood = CheckinState(live = true); answer = CheckAnswer(listOf(CheckQuote("b:a-1", "One."))); gate = CompletableDeferred() }
        val p = Phone(s)
        p.now.pick(warm)
        p.now.mood(null, null)
        assertNull("saved, and on its way", p.now.ui.value.reply!!.answer)
        p.now.replyDone()
        s.gate!!.complete(Unit)
        p.settle("it landed") { p.now.ui.value.undo?.id == "mood" }
        assertNull(p.now.ui.value.reply)
        p.now.undo()
        p.settle("taken back") { s.moods.isEmpty() }
        p.reread()
        p.now.pick(warm)
        p.now.mood(null, null)
        p.settle("the quote is up") { p.now.ui.value.reply?.quote != null }
        p.now.undo()
        assertNull("an Undo takes the quote off with it", p.now.ui.value.reply)
        assertEquals("mood", p.now.ui.value.current)
    }

    @Test fun aCheckInThatWaitedIsTakenBackOffTheServerOnceItHasLanded() {
        val s = Server().apply { tasks = emptyList(); mood = CheckinState(live = true) }
        val p = Phone(s)
        assertEquals("mood", p.current()?.id)
        s.up = false
        p.now.pick(warm)
        p.now.mood(null, null)
        p.settle("it waits, with its Undo") { p.now.ui.value.undo?.id == "mood" }
        p.back()
        assertEquals(1, s.moods.size)
        p.settle("the landing is heard") { p.check.ui.value.checkin?.todayCount == 1 }
        p.now.undo()
        p.settle("the server has let it go") { s.moods.isEmpty() }
        p.reread()
        assertEquals("it is asked again", "mood", p.current()?.id)
    }

    @Test fun whatIsOnScreenStaysWhenAJobComesDueAndAJobPutOffComesUpAtItsTime() {
        val s = Server().apply { mood = CheckinState(live = true); jobs = listOf(job("bob", "Call Bob", 30)) }
        val p = Phone(s)
        assertEquals("mood", p.current()?.id)
        fun at(min: Long) = nowViewOf(p.check.ui.value, p.review.ui.value, p.now.ui.value, Instant.now().plus(min, ChronoUnit.MINUTES), true)
        assertEquals("a job coming due doesn't take the grid away", "mood", at(31).current?.id)

        p.now.skip(p.current()!!)
        p.now.bring("w:bob")
        p.now.later(p.current()!!)
        assertEquals("it waits", listOf("w:bob"), at(0).queue.waiting.map { it.id })
        assertTrue("until its time", at(31).queue.waiting.isEmpty() && at(31).queue.queue.first().id == "w:bob")
        p.now.undo()
        assertTrue("and Undo takes the Later back", at(0).queue.waiting.isEmpty())
    }

    @Test fun onlyWhatWasDoneHereIsSaidHereAndUndoEndsOnAnotherScreen() {
        val s = Server()
        val p = Phone(s)
        val wash = p.current()!!
        p.now.done(wash)
        fun kept(id: String) = CheckViewModel.Event.TaskKept(id, 7.0, null, false)
        assertTrue(p.now.says(kept("wash")))
        assertFalse("a tick from the board keeps its own line and Undo", p.now.says(kept("run")))
        assertFalse(p.now.says(CheckViewModel.Event.CheckinLogged("c", "Logged", null, 5_000, "from-the-sheet")))
        p.now.left()
        assertNull("what is done on the board next is not behind this Undo", p.now.ui.value.undo)
    }

    @Test fun moreCardsAreAskedForPastTheOnesStillOnTheirWay() {
        val s = Server().apply { tasks = emptyList(); due = (1..20).map { "c%02d".format(it) } }
        val p = Phone(s)
        p.review.start()
        p.settle("the first batch") { p.review.ui.value.card != null }
        assertEquals(ReviewViewModel.QUEUE_LIMIT, p.review.ui.value.session!!.total)
        s.gate = CompletableDeferred()
        repeat(ReviewViewModel.QUEUE_LIMIT) { p.review.show(); p.review.rate(true) }
        assertEquals(ReviewViewModel.Phase.SUMMARY, p.review.ui.value.phase)
        p.now.moreCards()
        p.settle("the rest come") { p.review.ui.value.phase == ReviewViewModel.Phase.ANSWERING }
        assertEquals("the server still lists all of them: enough were asked for", 30, s.asked.last())
        assertEquals((16..20).map { "c$it" }, p.review.ui.value.session!!.queue.map { it.ideaId })
        assertEquals(5, p.review.ui.value.dueTotal)
        s.gate!!.complete(Unit)
        s.gate = null
        p.settle("they all land") { s.rated.size == ReviewViewModel.QUEUE_LIMIT }
    }

    @Test fun keepGoingGoesOnWithTheRunAndARunEndedEarlyCanBeTriedAgain() {
        val s = Server().apply { tasks = emptyList(); due = (1..8).map { "c$it" } }
        val p = Phone(s)
        p.review.start()
        p.settle("the batch") { p.review.ui.value.card != null }
        p.review.show(); p.review.rate(false)
        val run = p.review.ui.value.run
        p.now.later(p.current()!!)
        p.now.leaveWaiting(p.view.queue.waiting)
        assertEquals("what is left of it", 8, p.view.more)
        p.now.moreCards()
        assertEquals("the same run, its missed card still in it", run, p.review.ui.value.run)
        assertEquals("c1", p.review.ui.value.session!!.queue.last().ideaId)

        // Few enough behind it that a miss waits for the end; then the run is ended.
        while (p.review.ui.value.session!!.queue.size > ReviewSession.RETRY_GAP) { p.review.show(); p.review.rate(true) }
        p.review.show(); p.review.rate(false)
        val missed = p.review.ui.value.session!!.waiting.single().ideaId
        p.review.finish()
        assertEquals(ReviewViewModel.Phase.SUMMARY, p.review.ui.value.phase)
        p.now.moreCards()
        assertEquals(ReviewViewModel.Phase.ANSWERING, p.review.ui.value.phase)
        assertTrue(p.review.ui.value.session!!.queue.any { it.ideaId == missed })
    }
}
