package com.xtnl.app.ui.log

import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import com.xtnl.app.AppGraph
import com.xtnl.app.XtnlApp
import com.xtnl.app.data.CheckContact
import com.xtnl.app.data.CheckSupport
import com.xtnl.app.data.DemoApi
import com.xtnl.app.data.IdeaResult
import com.xtnl.app.data.LogResult
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.XtnlApi
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Log, when the server answers a line with people to talk to in place of saving it. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = XtnlApp::class)
class LogSupportTest {
    private val people = CheckSupport("You don't have to sort it alone.", "A GP can help too.", listOf(CheckContact("Lifeline 13 11 14", "tel:131114")))

    private inner class Server(demo: DemoApi = DemoApi()) : XtnlApi by demo {
        val asked = mutableListOf<String>()
        val saved = mutableListOf<String>()
        var up = true
        override suspend fun log(text: String, section: String, clientId: String): Outcome<LogResult> {
            asked += text
            return Outcome.Err("You don't have to sort it alone.", code = "conflict", status = 409, support = people)
        }
        override suspend fun logAnyway(text: String, section: String, clientId: String): Outcome<LogResult> {
            if (!up) return Outcome.Err("Can't reach it.", offline = true)
            saved += text
            return Outcome.Ok(LogResult("task", "t1", text, "Added"))
        }
        val ideas = mutableListOf<JsonObject>()
        override suspend fun createIdea(body: JsonObject): Outcome<IdeaResult> {
            ideas += body
            if (!up) return Outcome.Err("Can't reach it.", offline = true)
            if (body["anyway"] != JsonPrimitive(true)) return Outcome.Err("You don't have to sort it alone.", code = "conflict", status = 409, support = people)
            return Outcome.Ok(IdeaResult("created", "i1", "What do I want?"))
        }
    }

    private fun settle(what: String, ok: () -> Boolean) {
        val end = System.currentTimeMillis() + 8_000
        while (true) {
            shadowOf(Looper.getMainLooper()).idle()
            if (ok()) return
            assertTrue("never: $what", System.currentTimeMillis() < end)
            Thread.sleep(10)
        }
    }

    private val server = Server()
    private val vm = LogViewModel(AppGraph(ApplicationProvider.getApplicationContext<XtnlApp>(), server))

    private fun ask() {
        vm.setText("I want to die")
        vm.send()
        settle("people are shown") { vm.ui.value.support != null }
    }

    @Test fun theWordsStayAndNothingIsSavedByItself() {
        ask()
        assertEquals("I want to die", vm.ui.value.text)
        assertNull(vm.ui.value.sendError)
        assertTrue(vm.ui.value.recent.isEmpty())
        // The keyboard's Send does nothing more.
        vm.send()
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(1, server.asked.size)
        assertTrue(server.saved.isEmpty())
        // Other words are another line.
        vm.setText("I want to d")
        assertNull(vm.ui.value.support)
    }

    @Test fun aTapSavesItAsTyped() {
        ask()
        server.up = false
        vm.sendAnyway()
        settle("it says why it did not save") { vm.ui.value.sendError != null }
        assertEquals("I want to die", vm.ui.value.text)
        assertEquals(people, vm.ui.value.support)
        assertEquals(0, vm.ui.value.waiting)
        server.up = true
        vm.sendAnyway()
        settle("it is saved") { server.saved.size == 1 && vm.ui.value.support == null }
        assertEquals("", vm.ui.value.text)
        assertEquals("Added", vm.ui.value.recent.single().line)
    }

    private fun askIdea() {
        vm.edit { it.copy(question = "What do I want?", answer = "i want to die") }
        vm.create()
        settle("people are shown over the form") { vm.ui.value.ideaSupport != null }
    }

    @Test fun theNewIdeaFormKeepsItsWordsAndFilesNothingByItself() {
        askIdea()
        assertEquals("i want to die", vm.ui.value.draft.answer)
        assertNull(vm.ui.value.createError)
        assertTrue(!vm.ui.value.creating && vm.ui.value.created.isEmpty())
        assertTrue("anyway" !in server.ideas.single())
        // Alt+Enter does nothing more.
        vm.create()
        shadowOf(Looper.getMainLooper()).idle()
        assertEquals(1, server.ideas.size)
        // Other words are another card.
        vm.edit { it.copy(answer = "i want to d") }
        assertNull(vm.ui.value.ideaSupport)
    }

    @Test fun aTapFilesTheNewIdeaAsTyped() {
        askIdea()
        server.up = false
        vm.createAnyway()
        settle("it says why it did not file") { vm.ui.value.createError != null }
        assertEquals(people, vm.ui.value.ideaSupport)
        assertEquals("i want to die", vm.ui.value.draft.answer)
        server.up = true
        vm.createAnyway()
        settle("it is filed") { vm.ui.value.created.size == 1 }
        assertNull(vm.ui.value.ideaSupport)
        assertEquals("", vm.ui.value.draft.answer)
        // Another request than the first, and the same one again after no answer.
        val ids = server.ideas.map { it["clientId"] }
        assertNotEquals(ids[0], ids[1])
        assertEquals(ids[1], ids[2])
    }
}
