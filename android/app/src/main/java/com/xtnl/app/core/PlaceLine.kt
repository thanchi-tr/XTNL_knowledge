package com.xtnl.app.core

import com.xtnl.app.data.DraftPhoto
import com.xtnl.app.data.PlaceDraft
import com.xtnl.app.data.PlacePhoto
import com.xtnl.app.data.PlaceSpot
import com.xtnl.app.data.PlaceVisit
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.text.Normalizer
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

/** A kind of place: its word, its word over a list, and the four ratings it asks. */
enum class PlaceKind(val key: String, val label: String, val plural: String, val ratings: List<String>) {
    RESTAURANT("restaurant", "Restaurant", "Restaurants", listOf("service", "food", "premises", "parking")),
    SCENERY("scenery", "Scenery", "Scenery", listOf("view", "calm", "access", "worth")),
    OTHER("other", "Other", "Other", listOf("service", "food", "premises", "parking"));

    companion object {
        fun of(key: String?): PlaceKind = entries.firstOrNull { it.key == key } ?: OTHER
    }
}

/** A place in the list: its visits, newest first. */
data class PlaceGroup(val visits: List<PlaceVisit>) {
    val latest: PlaceVisit get() = visits.first()
    val favourite: Boolean get() = visits.any { it.favourite }
}

/** What the list is narrowed to, besides the search; [tag] is a folded tag. */
data class PlaceFilter(val kind: PlaceKind? = null, val favourites: Boolean = false, val tag: String? = null) {
    val on: Boolean get() = kind != null || favourites || tag != null
}

/**
 * Places' words and rules on the phone, the same as the web's (src/lib/places.ts): how visits group, what a search and a
 * filter keep, the averages, what a known place fills in, and the save's body. The server checks everything again.
 */
object PlaceLine {
    const val TITLE = "Places"
    const val MORE_SUB = "Restaurants and views: photos, stars, tags and a few words"
    const val CHECK_IN = "Check in"
    const val EMPTY = "No visits yet. Check in at a restaurant or a view to keep its photos, stars and a few words."
    const val NO_MATCH = "No visits match that."
    const val FAILED = "Couldn't load your places."
    const val NOT_RATED = "Not rated"
    const val NAME_NEEDED = "Name the place."
    const val DELETE_ASK = "Delete this visit and its photos? It can't be undone."
    const val PREPARING = "A photo is still being prepared. Save again in a moment."
    const val PREPARING_STAY = "A photo is still being prepared. Go back in a moment."
    const val PHOTO_UNREAD = "That photo couldn't be read. Try another."
    const val PHOTOS_FULL = "A visit holds up to 4 photos."
    const val LOCATING = "Finding where you are…"
    const val LOCATION_WAIT = "Still finding your location. Save again in a moment, or tap Stop looking."
    const val LOCATION_DENIED = "XTNL isn't allowed to read the location. You can allow it in the phone's settings."
    const val LOCATION_OFF = "Location is turned off on this phone."
    const val LOCATION_FAILED = "Couldn't get a location. Try again."
    const val DRAFT_BACK = "What you had here before is back."
    const val DRAFT_SENT = "Your last save may not have gone through. Save it again to be sure."
    const val STARS_HIDDEN = "Stars you gave as another kind of place aren't saved."

    const val NAME_MAX = 80
    const val ADDRESS_MAX = 160
    const val SUMMARY_MAX = 280
    const val TAGS_MAX = 8
    const val TAG_MAX = 24
    const val PHOTOS_MAX = 4
    const val TAGS_SHOWN = 10
    const val TAG_TOO_LONG = "Keep each tag to $TAG_MAX characters."
    const val TAGS_FULL = "Up to $TAGS_MAX tags."

    val RATING_LABEL = mapOf(
        "service" to "Service", "food" to "Food", "premises" to "Premises", "parking" to "Parking",
        "view" to "View", "calm" to "Calm", "access" to "Getting there", "worth" to "Worth the trip",
    )
    private val WORDS = listOf("", "Poor", "Fair", "Good", "Very good", "Excellent")
    fun word(stars: Int?): String = WORDS.getOrNull(stars ?: 0)?.ifEmpty { null } ?: NOT_RATED

    // ── Text ────────────────────────────────────────────────────────────────

    private val UNMARKED = mapOf('đ' to "d", 'ð' to "d", 'ø' to "o", 'ł' to "l", 'æ' to "ae", 'œ' to "oe", 'ß' to "ss", 'ı' to "i", 'þ' to "th")
    private val MARKS = Regex("[\\p{M}\\p{Cf}]")
    private val SPACES = Regex("[\\s\\p{Cc}]+")

    /** Case, accents, spacing and curly quotes folded, as the server folds a place's name into its key. */
    fun fold(raw: String): String {
        val plain = Normalizer.normalize(raw.lowercase(Locale.ROOT), Normalizer.Form.NFKD).replace(MARKS, "")
        val out = StringBuilder(plain.length)
        for (ch in plain) {
            when (ch) {
                in UNMARKED -> out.append(UNMARKED[ch])
                '‘', '’', '‚', '‛', 'ʼ', '`', '´' -> out.append('\'')
                '“', '”', '„', '‟' -> out.append('"')
                in '‐'..'―', '−' -> out.append('-')
                else -> out.append(ch)
            }
        }
        return out.replace(SPACES, " ").trim()
    }

    fun firstLine(summary: String?): String? = summary?.lineSequence()?.map { it.trim() }?.firstOrNull { it.isNotEmpty() }

    // ── The list ────────────────────────────────────────────────────────────

    /** One entry a place, by its newest visit (the visits come newest first). */
    fun groups(visits: List<PlaceVisit>): List<PlaceGroup> = visits.groupBy { it.placeKey }.values.map { PlaceGroup(it) }

    /** The places with a visit that holds every word of [query], and that pass [filter]. */
    fun shown(visits: List<PlaceVisit>, query: String, filter: PlaceFilter): List<PlaceGroup> {
        val words = fold(query).split(' ').filter { it.isNotEmpty() }
        return groups(visits).filter { g ->
            (filter.kind == null || PlaceKind.of(g.latest.kind) == filter.kind) &&
                (!filter.favourites || g.favourite) &&
                (filter.tag == null || g.visits.any { v -> v.tags.any { fold(it) == filter.tag } }) &&
                (words.isEmpty() || g.visits.any { v ->
                    val hay = fold(listOf(v.placeName, v.address.orEmpty(), v.tags.joinToString(" "), v.summary.orEmpty()).joinToString(" "))
                    words.all { it in hay }
                })
        }
    }

    /** The kinds there are, in their order. */
    fun kinds(visits: List<PlaceVisit>): List<PlaceKind> {
        val there = groups(visits).map { PlaceKind.of(it.latest.kind) }.toSet()
        return PlaceKind.entries.filter { it in there }
    }

    /** The tags, the most used first; each as last written. */
    fun tags(visits: List<PlaceVisit>): List<String> {
        val by = LinkedHashMap<String, Pair<String, Int>>()
        for (t in visits.flatMap { it.tags }) by[fold(t)] = by[fold(t)]?.let { it.first to it.second + 1 } ?: (t to 1)
        return by.entries.sortedWith(compareByDescending<Map.Entry<String, Pair<String, Int>>> { it.value.second }.thenBy { it.key }).map { it.value.first }
    }

    /** A place's tags: its newest visit's first, each once. */
    fun tagsOf(g: PlaceGroup): List<String> = g.visits.flatMap { it.tags }.distinctBy { fold(it) }

    private fun mean(v: PlaceVisit): Double? = v.ratings.values.filterNotNull().takeIf { it.isNotEmpty() }?.average()
    private fun tenth(d: Double): Double = (d * 10 + 1e-9).roundToInt() / 10.0

    /** The mean of what was given, to a tenth. */
    fun overall(ratings: Map<String, Int>): Double? = ratings.values.takeIf { it.isNotEmpty() }?.average()?.let(::tenth)
    fun average(g: PlaceGroup): Double? = g.visits.mapNotNull(::mean).takeIf { it.isNotEmpty() }?.average()?.let(::tenth)
    fun score(d: Double): String = String.format(Locale.ENGLISH, "%.1f", d)

    /** "3 visits". */
    fun visits(n: Int): String = if (n == 1) "1 visit" else "$n visits"
    fun places(n: Int): String = if (n == 1) "1 place" else "$n places"

    private val SHORT = DateTimeFormatter.ofPattern("EEE d MMM", Locale.ENGLISH)
    private val SHORT_YEAR = DateTimeFormatter.ofPattern("EEE d MMM yyyy", Locale.ENGLISH)
    private val LONG = DateTimeFormatter.ofPattern("EEEE d MMMM yyyy, HH:mm", Locale.ENGLISH)
    private val WALL = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm", Locale.ENGLISH)

    fun day(day: String, today: String): String {
        val d = TimeLabels.parseDay(day) ?: return day
        val t = TimeLabels.parseDay(today) ?: return d.format(SHORT_YEAR)
        return when {
            d == t -> "Today"
            d == t.minusDays(1) -> "Yesterday"
            d.year == t.year -> d.format(SHORT)
            else -> d.format(SHORT_YEAR)
        }
    }

    fun parseWall(local: String): LocalDateTime? = runCatching { LocalDateTime.parse(local, WALL) }.getOrNull()
    fun wall(at: LocalDateTime): String = at.format(WALL)
    /** Now on the life clock (Sydney), as a save sends it. */
    fun nowWall(now: Instant = Instant.now()): String = wall(LocalDateTime.ofInstant(now, TimeLabels.SYDNEY))
    fun whenLong(local: String): String = parseWall(local)?.format(LONG) ?: local
    fun dateOf(local: String): String = parseWall(local)?.format(SHORT_YEAR) ?: local
    fun timeOf(local: String): String = parseWall(local)?.let { String.format(Locale.ENGLISH, "%02d:%02d", it.hour, it.minute) } ?: ""
    fun withDate(local: String, date: LocalDate): String = parseWall(local)?.let { wall(date.atTime(it.toLocalTime())) } ?: local
    fun withTime(local: String, hour: Int, minute: Int): String = parseWall(local)?.let { wall(it.withHour(hour).withMinute(minute)) } ?: local

    fun spot(s: PlaceSpot): String = String.format(Locale.ENGLISH, "%.5f, %.5f", s.lat, s.lng) + (s.accuracyM?.let { " · within $it m" } ?: "")

    /** The maps app's link: the pin, or the address when there is none. */
    fun geo(v: PlaceVisit, encode: (String) -> String): String? = when {
        v.location != null -> "geo:${v.location.lat},${v.location.lng}?q=${v.location.lat},${v.location.lng}(${encode(v.placeName)})"
        !v.address.isNullOrBlank() -> "geo:0,0?q=${encode(v.placeName + ", " + v.address)}"
        else -> null
    }

    /** TalkBack's one line for a place in the list. */
    fun describe(g: PlaceGroup, today: String): String = listOfNotNull(
        g.latest.placeName, if (g.favourite) "Favourite" else null, PlaceKind.of(g.latest.kind).label,
        average(g)?.let { "${score(it)} out of 5" } ?: NOT_RATED,
        if (g.visits.size > 1) visits(g.visits.size) + ", last " + day(g.latest.day, today) else day(g.latest.day, today),
        tagsOf(g).joinToString(", ").ifEmpty { null }, firstLine(g.latest.summary),
    ).joinToString(". ")

    // ── The form ────────────────────────────────────────────────────────────

    class Tags(val tags: List<String>, val error: String? = null)

    /** [tags] with what was [typed] added: split at commas, a leading # dropped, each once. */
    fun addTags(tags: List<String>, typed: String): Tags {
        val out = tags.toMutableList()
        for (raw in typed.split(',', '\n')) {
            val t = raw.trimStart(' ', '#').replace(SPACES, " ").trim()
            if (t.isEmpty() || out.any { fold(it) == fold(t) }) continue
            if (t.length > TAG_MAX) return Tags(tags, TAG_TOO_LONG)
            if (out.size == TAGS_MAX) return Tags(tags, TAGS_FULL)
            out += t
        }
        return Tags(out)
    }

    /**
     * The name is typed: a place visited before brings its kind, tags and address, and another name takes them back.
     * What the user set stays.
     */
    fun known(d: PlaceDraft, visits: List<PlaceVisit>): PlaceDraft {
        if (d.id != null) return d
        val key = fold(d.placeName)
        val there = if (key.isEmpty()) emptyList() else visits.filter { it.placeKey == key }
        return d.copy(
            kind = if (d.kindSet) d.kind else there.firstOrNull { !it.kindGuessed }?.kind ?: PlaceKind.RESTAURANT.key,
            tags = if (d.tagsSet) d.tags else there.firstOrNull { it.tags.isNotEmpty() }?.tags.orEmpty(),
            address = if (d.addressSet) d.address else there.firstNotNullOfOrNull { it.address }.orEmpty(),
        )
    }

    /** The places whose name starts with (else holds) what is typed, at most [max]; none once it is one of them. */
    fun suggest(typed: String, visits: List<PlaceVisit>, max: Int = 4): List<String> {
        val q = fold(typed)
        if (q.isEmpty()) return emptyList()
        val names = groups(visits).map { it.latest.placeName }
        if (names.any { fold(it) == q }) return emptyList()
        return names.filter { q in fold(it) }.sortedBy { !fold(it).startsWith(q) }.take(max)
    }

    /** The stars its kind asks, the ones that are saved. */
    fun asked(d: PlaceDraft): Map<String, Int> = d.ratings.filterKeys { it in PlaceKind.of(d.kind).ratings }

    /** An edit starts from the visit as it is. */
    fun draftOf(v: PlaceVisit, photos: List<PlacePhoto>, clientId: String): PlaceDraft = PlaceDraft(
        id = v.id, clientId = clientId, placeName = v.placeName, address = v.address.orEmpty(), location = v.location, visitedLocal = v.visitedLocal, whenPicked = true,
        kind = v.kind, ratings = v.ratings.mapNotNull { (k, n) -> n?.let { k to it } }.toMap(), tags = v.tags, summary = v.summary.orEmpty(),
        photos = photos.sortedBy { it.ord }.map { DraftPhoto(key = it.full.id, stored = it.full, thumb = it.thumb) },
        kindSet = true, tagsSet = true, addressSet = true,
    )

    /** Something here would be lost: a new check-in with anything in it, or an edit that differs from [from]. */
    fun changed(d: PlaceDraft, from: PlaceDraft?): Boolean =
        if (from != null) d.copy(clientId = from.clientId) != from
        else d.placeName.isNotBlank() || d.address.isNotBlank() && d.addressSet || d.location != null || d.whenPicked || d.ratings.isNotEmpty() || d.tagsSet && d.tags.isNotEmpty() ||
            d.tagTyped.isNotBlank() || d.summary.isNotBlank() || d.photos.isNotEmpty()

    /**
     * A save that got no answer keeps its key, so sending it again never makes a second visit. Brought back later and
     * turned into another place, or another day there, it is another visit: it needs a new key.
     */
    fun isAnother(d: PlaceDraft): Boolean = d.id == null && d.sentName != null && (fold(d.sentName) != fold(d.placeName) || d.sentLocal?.take(10) != d.visitedLocal.take(10))

    /** `POST /places/save`'s body, less its clientId: every field, an empty one as null. */
    fun body(d: PlaceDraft): JsonObject = buildJsonObject {
        d.id?.let { put("id", it) }
        put("placeName", d.placeName.trim())
        put("address", d.address.trim().ifEmpty { null }?.let(::JsonPrimitive) ?: JsonNull)
        if (d.location != null) putJsonObject("location") {
            put("lat", d.location.lat)
            put("lng", d.location.lng)
            put("accuracyM", d.location.accuracyM?.let { JsonPrimitive(it) } ?: JsonNull)
        }
        put("visitedLocal", d.visitedLocal)
        put("kind", d.kind)
        putJsonObject("ratings") { for ((k, n) in asked(d)) put(k, n) }
        put("tags", buildJsonArray { for (t in d.tags) add(t) })
        put("summary", d.summary.trim().ifEmpty { null }?.let(::JsonPrimitive) ?: JsonNull)
        if (d.id != null && d.removed.isNotEmpty()) putJsonArray("remove") { for (r in d.removed) add(r) }
    }

    /** The new photos not sent yet, each with the place it goes to: the one it was given before, else the next free. */
    fun toSend(d: PlaceDraft): List<Pair<DraftPhoto, Int>> {
        val used = d.photos.mapNotNull { it.ord }.toMutableSet()
        var next = d.base
        return d.photos.filter { it.stored == null && !it.sent }.map { p ->
            val ord = p.ord ?: run { while (next in used) next++; next.also { used += it } }
            p to ord
        }
    }

    /**
     * Where the photos left go now. [stored]: the places the visit's photos hold, none of them one of these (they were
     * compared). A photo sent into a place replaces the one there, so each keeps its place only while that is free (one
     * still on its way in then lands once), and else takes a free one; with no room it has none (null), and waits here.
     */
    fun resettle(d: PlaceDraft, stored: Set<Int>): PlaceDraft {
        val left = d.photos.filter { it.stored == null && !it.sent }
        val held = left.mapNotNull { it.ord }.filter { it !in stored && it < PHOTOS_MAX }.toSet()
        val free = (0 until PHOTOS_MAX).filter { it !in stored && it !in held }.iterator()
        return d.copy(photos = d.photos.map { if (it.stored != null || it.sent || it.ord in held) it else it.copy(ord = if (free.hasNext()) free.next() else null) })
    }

    /**
     * The same photo, sent from here and read back: the server drops what a file says about itself, at its start, and
     * anything after the picture's end mark (a phone's HDR layer), and keeps the picture byte for byte. So the last
     * three quarters are compared, from each end mark there is.
     */
    fun samePhoto(mine: ByteArray, theirs: ByteArray): Boolean {
        val n = theirs.size - theirs.size / 4
        fun endsAt(end: Int) = end >= theirs.size && (1..n).all { mine[end - it] == theirs[theirs.size - it] }
        if (n == 0) return false
        return endsAt(mine.size) || (2 until mine.size).any { mine[it - 2] == 0xFF.toByte() && mine[it - 1] == 0xD9.toByte() && endsAt(it) }
    }

    /** Over the list and on the visit: photos that wait on this phone. */
    fun waiting(n: Int): String = if (n == 1) "1 photo hasn't been sent." else "$n photos haven't been sent."

    fun unsent(n: Int): String = (if (n == 1) "1 photo didn't send." else "$n photos didn't send.") + " The visit is saved."
}
