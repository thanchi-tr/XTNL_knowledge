package com.xtnl.app.core

import com.xtnl.app.data.DraftPhoto
import com.xtnl.app.data.PlaceDraft
import com.xtnl.app.data.PlaceImage
import com.xtnl.app.data.PlacePhoto
import com.xtnl.app.data.PlaceSpot
import com.xtnl.app.data.PlaceVisit
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Places' rules on the phone, the same as the web's (scripts/places-check.ts). */
class PlaceLineTest {
    private fun visit(id: String, name: String, day: String = "2026-12-30", kind: String = "restaurant", ratings: Map<String, Int?> = emptyMap(), tags: List<String> = emptyList(), fav: Boolean = false, address: String? = null, summary: String? = null) =
        PlaceVisit(id, name, PlaceLine.fold(name), address, null, "${day}T01:00:00.000Z", "${day}T12:00", day, kind, ratings, null, tags, fav, summary)

    private val visits = listOf(
        visit("a", "Café Lumen", ratings = mapOf("service" to 5, "food" to 4, "premises" to null), summary = "Busy.\nGo early"),
        visit("b", "Echo Point", "2026-12-20", "scenery", mapOf("view" to 5), listOf("Sunrise"), fav = true),
        visit("c", "cafe  lumen", "2026-12-01", "restaurant", mapOf("food" to 3), listOf("coffee", "sunrise"), address = "12 Harbour St"),
    )
    private val draft = PlaceDraft(clientId = "k", visitedLocal = "2026-12-31T12:00")

    @Test fun oneEntryAPlace() {
        assertEquals("cafe lumen", PlaceLine.fold(" CAFÉ   Lumen\u200B"))
        assertEquals("pho hung", PlaceLine.fold("Phở Hưng"))
        assertEquals(listOf(listOf("a", "c"), listOf("b")), PlaceLine.groups(visits).map { g -> g.visits.map { it.id } })
        // Each visit counts once: (4.5 + 3) / 2.
        assertEquals(3.8, PlaceLine.average(PlaceLine.groups(visits)[0])!!, 1e-9)
        assertNull(PlaceLine.average(PlaceLine.groups(listOf(visit("x", "X")))[0]))
    }

    @Test fun searchAndFilters() {
        fun ids(q: String, f: PlaceFilter = PlaceFilter()) = PlaceLine.shown(visits, q, f).map { it.latest.id }
        assertEquals(listOf("a"), ids("cafe harbour"))
        assertEquals(listOf("a", "b"), ids("", PlaceFilter(tag = "sunrise")))
        assertEquals(listOf("b"), ids("", PlaceFilter(kind = PlaceKind.SCENERY)))
        assertEquals(listOf("b"), ids("", PlaceFilter(favourites = true)))
        assertEquals(emptyList<String>(), ids("sunset"))
        assertEquals(listOf(PlaceKind.RESTAURANT, PlaceKind.SCENERY), PlaceLine.kinds(visits))
        assertEquals(listOf("Sunrise", "coffee"), PlaceLine.tags(visits))
    }

    /** A known place fills in what the user hasn't set; another name takes it back. The tags are its newest visit's that has any. */
    @Test fun aKnownPlaceFillsIn() {
        val at = PlaceLine.known(draft.copy(placeName = "CAFE LUMEN"), visits)
        assertEquals(listOf("restaurant", listOf("coffee", "sunrise"), "12 Harbour St"), listOf(at.kind, at.tags, at.address))
        val echo = PlaceLine.known(at.copy(placeName = "Echo point"), visits)
        assertEquals(listOf("scenery", listOf("Sunrise"), ""), listOf(echo.kind, echo.tags, echo.address))
        assertEquals("restaurant", PlaceLine.known(echo.copy(placeName = "Echo point lookout"), visits).kind)
        // A star given under it holds the kind (PlacesViewModel.rate sets kindSet).
        assertEquals("scenery", PlaceLine.known(echo.copy(placeName = "Echo point lookout", kindSet = true), visits).kind)
        assertEquals(draft.copy(id = "v", placeName = "Echo Point"), PlaceLine.known(draft.copy(id = "v", placeName = "Echo Point"), visits))
        assertEquals(listOf("Café Lumen"), PlaceLine.suggest("lum", visits))
        assertEquals(emptyList<String>(), PlaceLine.suggest("Echo Point", visits))
    }

    @Test fun tags() {
        assertEquals(listOf("quiet", "Dogs welcome"), PlaceLine.addTags(listOf("quiet"), "#Quiet, Dogs   welcome ,").tags)
        val long = PlaceLine.addTags(listOf("a"), "b, " + "x".repeat(25))
        assertEquals(listOf(listOf("a"), PlaceLine.TAG_TOO_LONG), listOf(long.tags, long.error))
        assertEquals(PlaceLine.TAGS_FULL, PlaceLine.addTags((1..8).map { "t$it" }, "one more").error)
    }

    @Test fun theSaveSendsItsKindsStarsOnly() {
        val b = PlaceLine.body(draft.copy(placeName = " Echo Point ", kind = "scenery", ratings = mapOf("food" to 4, "view" to 5), tags = listOf("sunrise"), location = PlaceSpot(-33.5, 151.2)))
        assertEquals(JsonPrimitive("Echo Point"), b["placeName"])
        assertEquals(mapOf("view" to JsonPrimitive(5)), b["ratings"]!!.jsonObject.toMap())
        assertEquals(JsonNull, b["address"])
        assertEquals(JsonNull, b["location"]!!.jsonObject["accuracyM"])
        assertFalse("id" in b || "clientId" in b || "remove" in b)
        assertEquals(listOf(JsonPrimitive("p1")), PlaceLine.body(draft.copy(id = "v", placeName = "X", removed = listOf("p1")))["remove"]!!.jsonArray.toList())
    }

    /** The same place on the same day is the same visit sent again; another place, or another day, is another. */
    @Test fun aSentCheckInKeepsItsKey() {
        val sent = draft.copy(placeName = "Café Lumen", sentName = "Café Lumen", sentLocal = "2026-12-31T12:00")
        assertFalse(PlaceLine.isAnother(sent.copy(placeName = "cafe lumen", visitedLocal = "2026-12-31T13:00")))
        assertTrue(PlaceLine.isAnother(sent.copy(placeName = "Echo Point")))
        assertTrue(PlaceLine.isAnother(sent.copy(visitedLocal = "2026-12-30T12:00")))
        assertFalse(PlaceLine.isAnother(draft.copy(placeName = "Echo Point")))
    }

    /** New photos go after the ones the visit keeps; one sent before keeps its place, so a retry replaces it. */
    @Test fun wherePhotosGo() {
        val kept = DraftPhoto("s", stored = PlaceImage("s"))
        val d = draft.copy(base = 1, photos = listOf(kept, DraftPhoto("n1"), DraftPhoto("n2")))
        assertEquals(listOf("n1" to 1, "n2" to 2), PlaceLine.toSend(d).map { it.first.key to it.second })
        val again = d.copy(base = 2, photos = listOf(kept, DraftPhoto("n1", ord = 1, sent = true), DraftPhoto("n2", ord = 2)))
        assertEquals(listOf("n2" to 2), PlaceLine.toSend(again).map { it.first.key to it.second })
    }

    /** Come back to later, after the visit was edited: a photo left never goes where another one is now. */
    @Test fun photosLeftGoToFreePlaces() {
        val d = draft.copy(savedId = "v", photos = listOf(DraftPhoto("n1", ord = 0, sent = true), DraftPhoto("n2", ord = 1)))
        fun ords(x: PlaceDraft?) = x?.photos?.map { it.ord }
        assertEquals("nothing moved", listOf(0, 1), ords(PlaceLine.resettle(d, setOf(0))))
        assertEquals("one was added there", listOf(0, 2), ords(PlaceLine.resettle(d, setOf(0, 1))))
        assertEquals("full: it waits", listOf(0, null), ords(PlaceLine.resettle(d, setOf(0, 1, 2, 3))))
        assertEquals("room was made", listOf(0, 1), ords(PlaceLine.resettle(d.copy(photos = d.photos.map { if (it.sent) it else it.copy(ord = null) }), setOf(0))))
        val four = d.copy(photos = (0..3).map { DraftPhoto("p$it", ord = it) })
        assertEquals("room for three of four", listOf(null, 1, 2, 3), ords(PlaceLine.resettle(four, setOf(0))))
        // The first failed and an edit closed the others up from 1, 2 to 0, 1.
        val closed = d.copy(photos = listOf(DraftPhoto("a", ord = 0), DraftPhoto("b", ord = 1, sent = true), DraftPhoto("c", ord = 2, sent = true)))
        assertEquals(listOf(2, 1, 2), ords(PlaceLine.resettle(closed, setOf(0, 1))))
        assertEquals(listOf("a" to 2), PlaceLine.toSend(PlaceLine.resettle(closed, setOf(0, 1))).map { it.first.key to it.second })
    }

    /** The server drops what a file says about itself, at its start; the picture is the same. */
    @Test fun aPhotoIsKnownByItsPicture() {
        val a = ByteArray(1000) { (it * 7).toByte() }
        val stripped = a.copyOfRange(0, 20) + a.copyOfRange(120, 1000)
        assertTrue(PlaceLine.samePhoto(a, a) && PlaceLine.samePhoto(a, stripped))
        // An HDR layer after the picture's end mark, which the server cuts.
        val picture = a + byteArrayOf(0xFF.toByte(), 0xD9.toByte())
        assertTrue(PlaceLine.samePhoto(picture + a.copyOf(300), stripped + byteArrayOf(0xFF.toByte(), 0xD9.toByte())))
        assertFalse(PlaceLine.samePhoto(a, a.copyOf().also { it[900] = 0 }) || PlaceLine.samePhoto(stripped, a) || PlaceLine.samePhoto(a, ByteArray(0)))
    }

    /** "Other" that nothing ever said is no reason to change a new visit's kind. */
    @Test fun aGuessedKindSaysNothing() {
        val old = visit("o", "Nom", kind = "other").copy(kindGuessed = true)
        assertEquals("restaurant", PlaceLine.known(draft.copy(placeName = "nom"), listOf(old)).kind)
        assertEquals("scenery", PlaceLine.known(draft.copy(placeName = "nom"), listOf(old, visit("p", "Nom", "2026-11-01", "scenery"))).kind)
    }

    @Test fun whatWouldBeLost() {
        assertFalse(PlaceLine.changed(draft, null))
        // Filled in by a known place, not by the user.
        assertFalse(PlaceLine.changed(draft.copy(address = "12 Harbour St", tags = listOf("coffee")), null))
        assertTrue(PlaceLine.changed(draft.copy(tagTyped = "sun"), null))
        assertTrue(PlaceLine.changed(draft.copy(photos = listOf(DraftPhoto("n"))), null))
        val from = PlaceLine.draftOf(visits[0], listOf(PlacePhoto(1, PlaceImage("f1")), PlacePhoto(0, PlaceImage("f0"))), "k")
        assertEquals(listOf("f0", "f1"), from.photos.map { it.key })
        assertFalse(PlaceLine.changed(from, from))
        assertTrue(PlaceLine.changed(from.copy(summary = "Quiet"), from))
    }

    @Test fun words() {
        assertEquals("Café Lumen. Restaurant. 3.8 out of 5. 2 visits, last Yesterday. coffee, sunrise. Busy.", PlaceLine.describe(PlaceLine.groups(visits)[0], "2026-12-31"))
        assertEquals("Thu 31 Dec 2026", PlaceLine.dateOf("2026-12-31T12:05"))
        assertEquals("12:05", PlaceLine.timeOf("2026-12-31T12:05"))
        assertEquals("geo:0,0?q=cafe  lumen, 12 Harbour St", PlaceLine.geo(visits[2]) { it })
        assertNull(PlaceLine.geo(visits[0]) { it })
        assertEquals("Not rated", PlaceLine.word(null))
    }
}
