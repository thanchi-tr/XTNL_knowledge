package com.xtnl.app.data

import com.xtnl.app.core.PlaceLine
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Places with demo data follows the server's rules (docs/mobile-api.md `/places*`). */
class DemoPlacesTest {
    @Test fun aVisitIsSavedOnceKeepsItsPhotosAndGoes() = runTest {
        val api = DemoApi()
        val list = (api.places() as Outcome.Ok).value
        val body = PlaceLine.body(PlaceDraft(clientId = "k", placeName = "bald rock lookout", visitedLocal = list.nowLocal, kind = "scenery", ratings = mapOf("view" to 4, "food" to 2)))
        val saved = (api.placeSave(body, "k") as Outcome.Ok).value
        assertEquals(PlaceSaved(saved.id, replay = true), (api.placeSave(body, "k") as Outcome.Ok).value)
        assertTrue(api.placePhoto(saved.id, 0, byteArrayOf(1), byteArrayOf(2)) is Outcome.Ok)
        assertTrue(api.placePhoto(saved.id, 0, byteArrayOf(3), byteArrayOf(4)) is Outcome.Ok)
        val page = (api.placeVisit(saved.id) as Outcome.Ok).value
        assertEquals("a photo sent again replaces", 1, page.photos.size)
        assertEquals(listOf<Byte>(3), (api.placeImage(page.photos[0].full.id) as Outcome.Ok).value.toList())
        assertEquals("the kind's own stars only", mapOf("view" to 4), page.visit.ratings.filterValues { it != null })
        // The whole place, by its folded name.
        api.placeFavourite(saved.id, true, "f")
        assertEquals(2, (api.places() as Outcome.Ok).value.visits.count { it.placeKey == "bald rock lookout" && it.favourite })
        val gone = JsonObject(body + ("id" to JsonPrimitive(saved.id)) + ("remove" to kotlinx.serialization.json.JsonArray(listOf(JsonPrimitive(page.photos[0].full.id)))))
        assertEquals(0, (api.placeSave(gone, "e") as Outcome.Ok).value.photoCount)
        assertEquals(1, (api.placeDelete(saved.id, "d") as Outcome.Ok).value.deleted)
        assertEquals("gone", (api.placeVisit(saved.id) as Outcome.Err).code)
        assertTrue(api.placeSave(JsonObject(body + ("placeName" to JsonPrimitive(" "))), "n") is Outcome.Err)
    }
}
