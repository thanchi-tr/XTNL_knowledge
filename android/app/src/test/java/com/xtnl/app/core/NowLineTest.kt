package com.xtnl.app.core

import com.xtnl.app.data.GoalPart
import com.xtnl.app.data.TaskItem
import com.xtnl.app.data.WorkItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** The opening screen's rules (the web's now-model.ts): what is asked, in which order, what is put off, and the bar. */
class NowLineTest {
    /** 11:00 on Sun 25 Oct, Sydney. */
    private val now = Instant.parse("2026-10-25T00:00:00Z")

    private fun task(id: String, lane: String, status: String = "OPEN", due: String? = null, minutes: Int? = 30, side: Boolean = false) =
        TaskItem(id, "T $id", lane, status, dueLabel = due, minutes = minutes, side = side)

    private val must = task("m", "MUST")
    private val habit = task("h", "HABIT", minutes = 5)
    private val plan = task("p", "PLANNED")
    private val late = task("l", "PLANNED", due = "late 2d")

    private fun ids(i: NowLine.Input) = NowLine.itemsOf(i).map { it.id }

    @Test fun theOrderIsRungJobThenCheckinsCardsLateAndTheRest() {
        val rang = WorkItem("rang", title = "Call Jordan", dueAt = "2026-10-24T23:00:00Z", boardName = "Work")
        val soon = WorkItem("soon", title = "Send it", dueAt = "2026-10-25T05:00:00Z")
        val old = WorkItem("old", title = "Old", dueAt = "2026-10-22T05:00:00Z")
        val got = ids(NowLine.Input(listOf(habit, plan, late, must), work = listOf(soon, rang, old), askMood = true, askWeigh = true, cards = 6, now = now))
        assertEquals(listOf("w:rang", "mood", "weigh", "cards", "t:l", "w:old", "t:m", "t:p", "w:soon", "t:h"), got)
    }

    @Test fun whatIsDoneRestingOrASideQuestIsNotAsked() {
        val tasks = listOf(task("a", "MUST", "DONE"), task("b", "MUST", "SKIPPED"), task("c", "PLANNED", "LOCKED"), task("s", "PLANNED", side = true), must)
        assertEquals(listOf("t:m"), ids(NowLine.Input(tasks, now = now)))
    }

    @Test fun aRowPickedByHandComesFirstEvenFromYesterday() {
        val got = NowLine.itemsOf(NowLine.Input(listOf(must), yesterday = listOf(habit), cards = 1, picked = listOf("y:h"), now = now))
        assertEquals(listOf("y:h", "cards", "t:m"), got.map { it.id })
        assertTrue(got.first().yesterday)
        assertEquals("Habit, 5 min, from yesterday", got.first().note)
        assertEquals("1 card to review", got[1].title)
        assertEquals("yesterday is only asked when it was picked", listOf("t:m"), ids(NowLine.Input(listOf(must), yesterday = listOf(habit), now = now)))
    }

    @Test fun theMainGoalComesBeforeTheOtherTasksAndSaysSo() {
        val goal = task("g", "HABIT", minutes = 20).copy(goal = GoalPart("practice", "Swap chords.", "/library/goals/x"))
        val got = NowLine.itemsOf(NowLine.Input(listOf(must, plan, late, habit, goal), cards = 1, now = now))
        assertEquals(listOf("cards", "t:l", "t:g", "t:m", "t:p", "t:h"), got.map { it.id })
        assertEquals("Your goal, 20 min", got[2].note)
    }

    @Test fun theNotesSayWhatHowLongAndWhy() {
        assertEquals("Task, 30 min, 2 days late", NowLine.noteOf(late, false))
        assertEquals("Must, 1 h 30 min", NowLine.noteOf(task("x", "MUST", minutes = 90), false))
        assertEquals("late, 10:00", NowLine.workItem(WorkItem("w", title = "x", dueAt = "2026-10-24T23:00:00Z"), now, h24 = true).note)
        assertEquals("Work", NowLine.workItem(WorkItem("w", title = "x"), now).note)
    }

    @Test fun laterKeepsItApartAndSkipTakesItOut() {
        val items = NowLine.itemsOf(NowLine.Input(listOf(must, habit), cards = 3, now = now))
        val q = NowLine.queueOf(items, NowLine.Put().off("cards").skipped("t:h"))
        assertEquals(listOf("t:m"), q.queue.map { it.id })
        assertEquals(listOf("cards"), q.waiting.map { it.id })
        assertEquals(listOf("t:m", "cards"), q.left.map { it.id })
        val back = NowLine.queueOf(items, NowLine.Put().off("cards").skipped("t:h").again("cards", "t:h"))
        assertEquals(3, back.queue.size)
        assertEquals("a skip ends its Later", NowLine.Put(skip = listOf("cards")), NowLine.Put().off("cards").skipped("cards"))
    }

    @Test fun whatIsOnScreenStaysWhenSomethingLandsAboveIt() {
        val items = NowLine.itemsOf(NowLine.Input(listOf(must, habit), cards = 3, now = now))
        assertEquals("t:h", NowLine.currentOf(items, "t:h")?.id)
        assertEquals("cards", NowLine.currentOf(items, "gone")?.id)
        assertNull(NowLine.currentOf(emptyList(), "t:h"))
    }

    @Test fun whatWasPutOffIsKeptForItsOwnDayOnly() {
        val put = NowLine.Put(listOf("t:abc", "cards"), listOf("mood"))
        val raw = NowLine.putText("2026-10-25", put)
        assertEquals(put, NowLine.parsePut(raw, "2026-10-25"))
        assertEquals(NowLine.Put(), NowLine.parsePut(raw, "2026-10-26"))
        for (bad in listOf(null, "", "2026-10-25", "2026-10-25|<x>,t:a b|")) assertEquals(NowLine.Put(), NowLine.parsePut(bad, "2026-10-25"))
    }

    @Test fun theLineCountsCardsOneByOneAndTheBarCountsThings() {
        val items = NowLine.itemsOf(NowLine.Input(listOf(must), cards = 6, now = now))
        assertEquals("7 left, about 32 min", NowLine.leftLine(items, 6, 0))
        assertEquals("All done", NowLine.leftLine(emptyList(), 0, 3))
        assertEquals("Nothing due", NowLine.leftLine(emptyList(), 0, 0))
        val done = task("d", "MUST", "DONE")
        assertEquals(NowLine.Progress(2, 4, 0.5f), NowLine.progressOf(listOf(done, must), 0, items, moodDone = true, weighDone = false, cardsDone = 3, cardsOf = 6))
        val over = NowLine.progressOf(listOf(done, must), 1, items.filter { it.kind != NowLine.Kind.CARDS }, moodDone = false, weighDone = true, cardsDone = 6, cardsOf = 0)
        assertEquals("a batch that is over is one thing done", NowLine.Progress(4, 5), over)
    }

    @Test fun theWeighInReadsAndMovesInTenths() {
        assertEquals("73.4", NowLine.figureOf(73.4, "kg"))
        assertEquals("161.8", NowLine.figureOf(73.4, "lb"))
        assertEquals("73.5", NowLine.nudge("73.4", 1))
        assertEquals("72.9", NowLine.nudge("73", -1))
        assertEquals("x", NowLine.nudge("x", 1))
        assertEquals("73.4 kg", NowLine.weighText("73,4", "kg"))
        for (bad in listOf("", "7", "abc", "73.", "9999", "10")) assertNull(bad, NowLine.weighText(bad, "kg"))
    }

    @Test fun aBatchFromBeforeARestartStillCounts() {
        val p = NowLine.progressOf(emptyList(), 0, emptyList(), moodDone = false, weighDone = false, cardsDone = 0, cardsOf = 0, cardsBefore = true)
        assertEquals(NowLine.Progress(1, 1), p)
        assertEquals("All done", NowLine.leftLine(emptyList(), 0, p.done))
    }

    @Test fun aJobPutOffUntilItsTimeIsOneThingWithTheJob() {
        val put = NowLine.Put().off("s:bob")
        assertEquals("kept overnight as it is", put, NowLine.parsePut(NowLine.putText("2026-12-31", put), "2026-12-31"))
        assertEquals(NowLine.Put(), put.again("w:bob"))
        assertEquals(NowLine.Put(later = listOf("w:bob")), put.off("w:bob"))
        assertEquals(NowLine.Put(skip = listOf("w:bob")), put.skipped("w:bob"))
    }
}
