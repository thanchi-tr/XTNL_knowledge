package com.xtnl.app.ui

import android.graphics.Bitmap
import android.net.Uri
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.test.core.app.ApplicationProvider
import com.xtnl.app.AppGraph
import com.xtnl.app.XtnlApp
import com.xtnl.app.core.PlaceLine
import com.xtnl.app.data.DemoApi
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.PlaceFavourite
import com.xtnl.app.data.PlacePhotoSaved
import com.xtnl.app.data.PlaceSaved
import com.xtnl.app.data.XtnlApi
import com.xtnl.app.ui.places.PlacesViewModel
import com.xtnl.app.ui.places.PlacesViewModel.Page
import com.xtnl.app.ui.places.PlacesViewModel.Phase
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.util.ReflectionHelpers
import java.io.File
import java.time.Duration

/** Places' form against a server that loses answers: nothing typed is lost, no second visit, no photo over another. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
class PlacesViewModelTest {
    /** The demo's rules behind a connection that fails when told to: [lost] does the write and loses its answer. */
    private class Flaky(val demo: DemoApi = DemoApi()) : XtnlApi by demo {
        var saves = 0
        val keys = mutableListOf<String>()
        val hearts = mutableListOf<Pair<String, Boolean>>()
        var lost = false
        var gateway = false
        var photosDown = false
        /** The next photo lands and its answer is lost. */
        var photoLost = false
        val ords = mutableListOf<Int>()
        private val none = Outcome.Err("Couldn't reach the server.", offline = true)
        override suspend fun placeSave(body: JsonObject, clientId: String): Outcome<PlaceSaved> {
            saves++
            keys += clientId
            val r = demo.placeSave(body, clientId)
            return if (gateway) Outcome.Err("HTTP 504", status = 504) else if (lost) none else r
        }
        override suspend fun placePhoto(visitId: String, ord: Int, full: ByteArray, thumb: ByteArray): Outcome<PlacePhotoSaved> {
            if (photosDown) return none
            ords += ord
            val r = demo.placePhoto(visitId, ord, full, thumb)
            return if (photoLost) none.also { photoLost = false } else r
        }
        override suspend fun placeFavourite(id: String, on: Boolean, clientId: String): Outcome<PlaceFavourite> {
            hearts += id to on
            return demo.placeFavourite(id, on, clientId)
        }
    }

    private val app = ApplicationProvider.getApplicationContext<XtnlApp>()
    private val api = Flaky()
    private val graph by lazy { AppGraph(app, api) }

    @Before fun live() {
        File(app.filesDir, "places").deleteRecursively()
        graph.settings.setServer("http://localhost:3100")
        graph.settings.setDemo(false)
    }

    @After fun demo() = graph.settings.setDemo(true)

    private fun settle(done: () -> Boolean = { false }) {
        for (i in 0 until 200) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
            if (done()) return
            if (i > 60) Thread.sleep(5)
        }
    }

    private fun open(handle: SavedStateHandle = SavedStateHandle()) = PlacesViewModel(graph, app, handle).also { vm -> vm.refresh(quiet = true); settle { vm.ui.data != null } }

    private fun visits() = runBlocking { (api.demo.places() as Outcome.Ok).value.visits }

    private fun picture(name: String): Uri {
        val f = File(app.cacheDir, "$name.png")
        f.outputStream().use { Bitmap.createBitmap(2000, 1000, Bitmap.Config.ARGB_8888).apply { eraseColor(name.hashCode() or (0xFF shl 24)) }.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return Uri.fromFile(f)
    }

    private fun PlacesViewModel.photo(name: String) {
        val before = ui.form!!.photos.size
        // The newer decoder only exists on a phone: here the photo goes the older phones' way.
        val sdk = android.os.Build.VERSION.SDK_INT
        ReflectionHelpers.setStaticField(android.os.Build.VERSION::class.java, "SDK_INT", 27)
        try {
            addPhotos(listOf(picture(name)))
            settle { ui.form!!.photos.size == before + 1 }
        } finally {
            ReflectionHelpers.setStaticField(android.os.Build.VERSION::class.java, "SDK_INT", sdk)
        }
        assertNull(ui.photoLine)
    }

    @Test fun aLostAnswerNeverMakesASecondVisit() {
        val vm = open()
        val had = visits().size
        vm.checkIn()
        vm.name("Bald Rok")
        api.lost = true
        vm.save()
        settle { vm.ui.phase == Phase.EDIT && vm.ui.formError != null }
        assertEquals("it did land", had + 1, visits().size)
        // A correction in the open form is the same visit.
        vm.name("Bald Rock")
        vm.save()
        settle { api.saves == 2 && vm.ui.phase == Phase.EDIT }
        assertEquals(listOf(had + 1, 1), listOf(visits().size, visits().count { it.placeName == "Bald Rock" }))
        // Left, and come back to: it says so, and another place there is another visit.
        vm.leaveForm()
        val again = open()
        again.checkIn()
        assertEquals(PlaceLine.DRAFT_SENT, again.ui.note)
        api.lost = false
        again.name("Somewhere else")
        again.save()
        settle { again.ui.page == Page.VISIT }
        assertEquals(had + 2, visits().size)
        assertNotEquals(api.keys[1], api.keys[2])
        again.checkIn()
        assertNull("nothing is left behind", again.ui.note)
    }

    /** A page from the host in between (a 504) says nothing about the save: its key is kept. */
    @Test fun aGatewayErrorIsNoAnswer() {
        val vm = open()
        vm.checkIn()
        vm.name("Echo Point")
        api.gateway = true
        vm.save()
        settle { vm.ui.formError != null }
        assertEquals("Echo Point", vm.ui.form!!.sentName)
        vm.leaveForm()
        vm.checkIn()
        assertEquals(PlaceLine.DRAFT_SENT, vm.ui.note)
    }

    /** Photos that didn't send are sent later into free places, whatever the visit holds by then; Edit waits for them. */
    @Test fun photosLeftNeverTakeAnothersPlace() {
        val vm = open()
        vm.checkIn()
        vm.name("Echo Point")
        vm.photo("one")
        val form = vm.ui.form!!
        assertTrue(File(vm.dir, form.photos[0].key + ".jpg").length() > 0)
        api.photosDown = true
        vm.save()
        settle { vm.ui.phase == Phase.UNSENT }
        val id = vm.ui.form!!.savedId!!
        vm.leaveForm()
        // Another photo reaches the visit from elsewhere, at the place this one was given.
        runBlocking { api.demo.placePhoto(id, 0, byteArrayOf(1), byteArrayOf(1)) }
        val later = open()
        later.open(id)
        settle { later.ui.visit != null }
        assertEquals(mapOf(id to 1), later.ui.waiting)
        later.edit()
        assertEquals("Edit brings the photos left first", Phase.UNSENT, later.ui.phase)
        api.photosDown = false
        later.retryPhotos()
        settle { later.ui.page == Page.VISIT }
        assertEquals(listOf(1), api.ords)
        assertEquals(2, visits().single { it.id == id }.photoCount)
        assertEquals("its files are gone from the phone", 0, later.dir.listFiles().orEmpty().size)
    }

    /** A full visit whose first photo landed with its answer lost: found again later, it is there once and the rest go. */
    @Test fun aLostPhotoAnswerNeverBlocksAFullVisit() {
        val vm = open()
        vm.checkIn()
        vm.name("Echo Point")
        for (n in listOf("red", "green", "blue", "grey")) vm.photo(n)
        api.photoLost = true
        vm.save()
        settle { vm.ui.phase == Phase.UNSENT }
        val id = vm.ui.form!!.savedId!!
        vm.leaveForm()
        vm.checkIn()
        assertEquals("a new check-in starts empty beside it", "", vm.ui.form!!.placeName)
        vm.name("Next stop")
        vm.leaveForm()
        val later = open()
        assertEquals(mapOf(id to 4), later.ui.waiting)
        assertTrue(later.sendWaiting(id))
        later.retryPhotos()
        settle { later.ui.page == Page.VISIT && later.ui.visit != null }
        assertEquals(listOf(0, 1, 2, 3), api.ords)
        assertEquals(4, visits().single { it.id == id }.photoCount)
        assertTrue(later.ui.waiting.isEmpty())
        later.checkIn()
        assertEquals("what was typed since is still there", "Next stop", later.ui.form!!.placeName)
    }

    /** No room left on the visit: what fits goes, the rest waits here and says why. */
    @Test fun photosWithNoRoomWait() {
        val vm = open()
        vm.checkIn()
        vm.name("Echo Point")
        vm.photo("red")
        vm.photo("green")
        api.photosDown = true
        vm.save()
        settle { vm.ui.phase == Phase.UNSENT }
        val id = vm.ui.form!!.savedId!!
        vm.leaveForm()
        runBlocking { for (i in 0..2) api.demo.placePhoto(id, i, byteArrayOf(1), byteArrayOf(1)) }
        api.photosDown = false
        assertTrue(vm.sendWaiting(id))
        for (again in 1..2) {
            vm.retryPhotos()
            settle { vm.ui.phase == Phase.UNSENT && vm.ui.formError != null }
            assertEquals(listOf(3), api.ords)
            assertEquals(PlaceLine.PHOTOS_FULL, vm.ui.formError)
        }
        // Room is made, as the web does it (the places close up): it goes.
        runBlocking {
            val page = (api.demo.placeVisit(id) as Outcome.Ok).value
            val less = PlaceLine.draftOf(page.visit, page.photos, "c-less").copy(removed = listOf(page.photos[0].full.id))
            assertTrue(api.demo.placeSave(PlaceLine.body(less), "c-less") is Outcome.Ok)
        }
        vm.retryPhotos()
        settle { vm.ui.page == Page.VISIT && vm.ui.visit != null }
        assertEquals(4, visits().single { it.id == id }.photoCount)
        assertEquals(0, vm.dir.listFiles().orEmpty().size)
    }

    /** Sent again from the page that was never left: the visit is still looked at first. */
    @Test fun sendingAgainAtOnceLooksFirstToo() {
        val vm = open()
        vm.checkIn()
        vm.name("Echo Point")
        vm.photo("red")
        vm.photo("green")
        api.photosDown = true
        vm.save()
        settle { vm.ui.phase == Phase.UNSENT }
        val id = vm.ui.form!!.savedId!!
        runBlocking { api.demo.placePhoto(id, 0, byteArrayOf(1), byteArrayOf(1)) }
        api.photosDown = false
        vm.retryPhotos()
        settle { vm.ui.page == Page.VISIT }
        assertEquals("each in a free place, none twice", setOf(1, 2), api.ords.toSet())
        assertEquals(3, visits().single { it.id == id }.photoCount)
    }

    /** Saved while the app was away, then stopped: the visit or the list is there, not an empty form. */
    @Test fun aSaveThatEndedAwayNeverComesBackEmpty() {
        assertEquals(Page.LIST, open(SavedStateHandle(mapOf("page" to "FORM", "editing" to false, "saving" to true))).ui.page)
        val vm = open(SavedStateHandle(mapOf("page" to "FORM", "editing" to false, "sent" to "pv-2")))
        assertEquals(listOf<Any?>(Page.VISIT, "pv-2"), listOf(vm.ui.page, vm.ui.visitId))
        assertEquals(Page.FORM, open(SavedStateHandle(mapOf("page" to "FORM", "editing" to false))).ui.page)
    }

    /** An edit is saved, its photo isn't, and the app is swiped away: the photo waits, as a check-in's does. */
    @Test fun anEditsPhotoOutlivesTheApp() {
        val vm = open()
        vm.open("pv-2")
        settle { vm.ui.visit != null }
        vm.edit()
        vm.summary("Fog all morning")
        vm.photo("red")
        api.photosDown = true
        vm.save()
        settle { vm.ui.phase == Phase.UNSENT }
        vm.leaveForm()
        settle { vm.ui.visit != null }
        assertEquals("Back shows the edit", "Fog all morning", vm.ui.shownVisit!!.summary)
        // Another visit's edit meanwhile takes nothing from it.
        val later = open()
        assertEquals(Page.LIST, later.ui.page)
        assertEquals(mapOf("pv-2" to 1), later.ui.waiting)
        later.open("pv-1")
        settle { later.ui.visit != null }
        later.edit()
        later.summary("Closed on Mondays")
        later.flush()
        later.leaveForm()
        api.photosDown = false
        assertTrue(later.sendWaiting("pv-2"))
        later.retryPhotos()
        settle { later.ui.page == Page.VISIT && later.ui.visit?.visit?.id == "pv-2" }
        assertEquals(listOf(3), api.ords)
        assertEquals(4, visits().single { it.id == "pv-2" }.photoCount)
        assertEquals(0, later.dir.listFiles().orEmpty().size)
    }

    /** The phone took the app out of memory: the form is there again, with its photo. */
    @Test fun theFormComesBackAfterTheAppWasStopped() {
        val handle = SavedStateHandle()
        val vm = open(handle)
        vm.checkIn()
        vm.name("Bald Rock Lookout")
        vm.nameDone()
        assertEquals("a known place brings its kind", "scenery", vm.ui.form!!.kind)
        vm.photo("two")
        vm.flush()
        val back = open(SavedStateHandle(handle.keys().associateWith { handle.get<Any?>(it) }))
        assertEquals(Page.FORM, back.ui.page)
        assertEquals(listOf("Bald Rock Lookout", "scenery", 1), back.ui.form!!.let { listOf(it.placeName, it.kind, it.photos.size) })
        // An edit too; leaving it shows its visit, read again.
        back.leaveForm()
        back.open("pv-2")
        settle { back.ui.visit != null }
        back.edit()
        back.summary("Colder now")
        back.flush()
        val h2 = SavedStateHandle(mapOf("page" to "FORM", "visit" to "pv-2", "editing" to true))
        val edit = open(h2)
        assertEquals("Colder now", edit.ui.form!!.summary)
        assertTrue(edit.formChanged)
        edit.leaveForm()
        settle { edit.ui.visit != null }
        assertEquals(Page.VISIT, edit.ui.page)
        assertFalse(edit.dir.listFiles().orEmpty().any { it.name.startsWith("edit-") })
    }

    /** Two places' hearts tapped one after the other are both saved, each its own. */
    @Test fun eachHeartIsItsOwnPlaces() {
        val vm = open()
        vm.open("pv-2")
        vm.favourite()
        vm.open("pv-1")
        vm.favourite()
        settle { visits().let { all -> all.any { it.id == "pv-2" && it.favourite } && all.none { it.id == "pv-1" && it.favourite } } }
        assertEquals(setOf("pv-2" to true, "pv-1" to false), api.hearts.toSet())
        assertEquals(mapOf("pv-1" to false, "pv-2" to true, "pv-3" to false), visits().filter { it.id in listOf("pv-1", "pv-2", "pv-3") }.associate { it.id to it.favourite }.toSortedMap().toMap())
        // On, off, on before the first answers: the last tap holds.
        repeat(3) { vm.favourite() }
        settle()
        assertTrue(visits().first { it.id == "pv-1" }.favourite)
    }
}
