package com.xtnl.app.data

import kotlinx.serialization.Serializable

// Places (docs/mobile-api.md `/places*`): the visits, one visit's photos, and what the form keeps on this phone.

/** A stored image: [id] is what `GET /places/image` takes. */
@Serializable
data class PlaceImage(val id: String, val width: Int = 0, val height: Int = 0)

@Serializable
data class PlaceSpot(val lat: Double, val lng: Double, val accuracyM: Int? = null)

@Serializable
data class PlaceVisit(
    val id: String,
    val placeName: String,
    /** The name folded: visits with one key are one place. */
    val placeKey: String,
    val address: String? = null,
    val location: PlaceSpot? = null,
    val visitedAt: String = "",
    /** The wall clock in Sydney ("2026-11-01T13:05"), which a save sends back. */
    val visitedLocal: String = "",
    val day: String = "",
    val kind: String = "other",
    /** Each 1..5, or null: not rated. */
    val ratings: Map<String, Int?> = emptyMap(),
    val overall: Double? = null,
    val tags: List<String> = emptyList(),
    val favourite: Boolean = false,
    val summary: String? = null,
    val photoCount: Int = 0,
    val thumb: PlaceImage? = null,
    /** Nothing said what it was: [kind] is only "other" by default. */
    val kindGuessed: Boolean = false,
)

@Serializable
data class PlacesData(val today: String = "", val nowLocal: String = "", val visits: List<PlaceVisit> = emptyList())

@Serializable
data class PlacePhoto(val ord: Int = 0, val full: PlaceImage, val thumb: PlaceImage? = null)

@Serializable
data class PlaceVisitPage(val visit: PlaceVisit, val photos: List<PlacePhoto> = emptyList())

/** [photoCount]: how many photos the visit keeps, so the next one goes at that place. */
@Serializable
data class PlaceSaved(val id: String, val replay: Boolean = false, val photoCount: Int = 0)

@Serializable
data class PlaceFavourite(val favourite: Boolean = false)

@Serializable
data class PlaceDeleted(val deleted: Int = 0)

@Serializable
data class PlacePhotoSaved(val ord: Int = 0)

/** A photo in the form: one the visit has ([stored]), or a new one, resized and kept in the form's folder under [key]. */
@Serializable
data class DraftPhoto(
    val key: String,
    val stored: PlaceImage? = null,
    val thumb: PlaceImage? = null,
    /** The place it was given when it was first sent: a retry goes to the same one, so it replaces and never adds. */
    val ord: Int? = null,
    val sent: Boolean = false,
)

/**
 * The form as it stands, kept on this phone until it is saved: the camera may push the app out of memory, and Back
 * loses nothing. [id] is the visit an edit changes, null for a new check-in.
 */
@Serializable
data class PlaceDraft(
    val id: String? = null,
    val clientId: String,
    val placeName: String = "",
    val address: String = "",
    val location: PlaceSpot? = null,
    val visitedLocal: String,
    /** The time was picked, not the form's own now. */
    val whenPicked: Boolean = false,
    val kind: String = "restaurant",
    val ratings: Map<String, Int> = emptyMap(),
    val tags: List<String> = emptyList(),
    /** A tag still being typed: Save adds it. */
    val tagTyped: String = "",
    val summary: String = "",
    val photos: List<DraftPhoto> = emptyList(),
    /** The stored photos taken away in this form. */
    val removed: List<String> = emptyList(),
    // Set by the user, so a known place's own never replaces it.
    val kindSet: Boolean = false,
    val tagsSet: Boolean = false,
    val addressSet: Boolean = false,
    /** A save got no answer, so it may have landed: what it was sent as. */
    val sentName: String? = null,
    val sentLocal: String? = null,
    /** The visit is saved, and a photo of it isn't yet. */
    val savedId: String? = null,
    val base: Int = 0,
)
