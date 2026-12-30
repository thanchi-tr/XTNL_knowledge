package com.xtnl.app.ui.places

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.xtnl.app.AppGraph
import com.xtnl.app.core.PlaceFilter
import com.xtnl.app.core.PlaceKind
import com.xtnl.app.core.PlaceLine
import com.xtnl.app.data.DraftPhoto
import com.xtnl.app.data.Net
import com.xtnl.app.data.Outcome
import com.xtnl.app.data.PlaceDraft
import com.xtnl.app.data.PlacePhoto
import com.xtnl.app.data.PlaceVisit
import com.xtnl.app.data.PlaceVisitPage
import com.xtnl.app.data.PlacesData
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File
import java.util.UUID

/**
 * More › Places (docs/mobile-api.md `/places*`): the list, one visit, and the form for a check-in or an edit.
 *
 * The form is kept on this phone as it is typed (filesDir/places, one file per server, never backed up): a check-in not
 * saved yet is there again after Back, a call, or the camera pushing the app out of memory. An edit is kept only while its form is
 * open. A save keeps its clientId until the server answers, so sending it again never makes a second visit, and each new
 * photo keeps the place it was first sent to, so a retry replaces and never adds.
 *
 * State is Compose state, read and written on the main thread: what is typed is on screen in the same frame. A read or
 * save that left before Settings switched the server is dropped.
 */
class PlacesViewModel(private val graph: AppGraph, private val app: Context, private val handle: SavedStateHandle) : ViewModel() {
    enum class Page { LIST, VISIT, FORM }
    enum class Phase { EDIT, SAVING, SENDING, UNSENT }

    data class Ui(
        val data: PlacesData? = null,
        val loading: Boolean = true,
        val refreshing: Boolean = false,
        val error: String? = null,
        val page: Page = Page.LIST,
        val visitId: String? = null,
        val visit: PlaceVisitPage? = null,
        val visitError: String? = null,
        val deleting: Boolean = false,
        val deleteError: String? = null,
        val favouriteError: String? = null,
        val form: PlaceDraft? = null,
        /** What an edit started from. */
        val from: PlaceDraft? = null,
        /** Why the form is not empty: a line over it. */
        val note: String? = null,
        val phase: Phase = Phase.EDIT,
        val preparing: Int = 0,
        val locating: Boolean = false,
        val locationLine: String? = null,
        val photoLine: String? = null,
        val nameError: String? = null,
        val tagError: String? = null,
        val formError: String? = null,
        /** The photo on its way, "2 of 3". */
        val sending: Pair<Int, Int>? = null,
        /** Saved visits whose photos wait on this phone, and how many. */
        val waiting: Map<String, Int> = emptyMap(),
    ) {
        val visits: List<PlaceVisit> get() = data?.visits.orEmpty()
        val busy: Boolean get() = phase == Phase.SAVING || phase == Phase.SENDING
        /** The visit as last read: its own page, else its row in the list. */
        val shownVisit: PlaceVisit? get() = visit?.visit?.takeIf { it.id == visitId } ?: visits.firstOrNull { it.id == visitId }
    }

    var ui by mutableStateOf(Ui())
        private set
    var query by mutableStateOf(handle["query"] ?: "")
        private set
    var filter by mutableStateOf(PlaceFilter())
        private set

    val dir = File(app.filesDir, "places")
    val photos = PlacePhotos(File(app.cacheDir, "places")) { graph.api.placeImage(it) }

    private var listJob: Job? = null
    private var visitJob: Job? = null
    private var saveJob: Job? = null
    private var deleteJob: Job? = null
    private var locateJob: Job? = null
    /** Each place's heart as last tapped, and its save on the way (by placeKey). */
    private val hearts = mutableMapOf<String, Boolean>()
    private val heartJobs = mutableMapOf<String, Job>()
    private var deleteId: Pair<String, String>? = null
    /** Steps when the form changes hands, so a photo or a location that comes late never lands in another one. */
    @Volatile private var formSeq = 0
    /** The form opened with a save already sent: another place or day in it is another visit, not a correction. */
    private var sentEarlier = false

    @Serializable
    private data class Kept(val draft: PlaceDraft, val from: PlaceDraft? = null)

    init {
        val page = Page.entries.firstOrNull { it.name == handle.get<String>("page") } ?: Page.LIST
        val visitId = handle.get<String>("visit")
        // The form comes back as it was when the phone took the app out of memory.
        val editing = page == Page.FORM && handle.get<Boolean>("editing") == true
        val kept = if (page == Page.FORM) handle.get<String>("sent")?.let { readKept(sentFile(it)) } ?: readKept(file(editing)) else null
        ui = when {
            kept != null -> Ui(page = Page.FORM, visitId = visitId, form = kept.draft, from = kept.from, phase = phaseOf(kept.draft), note = noteOf(kept.draft))
            // It was saved after the phone last noted where the user was: the visit, not an empty form.
            page == Page.FORM && handle.get<String>("sent") != null -> Ui(page = Page.VISIT, visitId = handle["sent"])
            page == Page.FORM && handle.get<Boolean>("saving") == true -> Ui()
            page == Page.FORM && !editing -> Ui(page = Page.FORM, form = blank())
            page == Page.VISIT && visitId != null -> Ui(page = Page.VISIT, visitId = visitId)
            else -> Ui()
        }
        sentEarlier = ui.form?.sentName != null
        if (!editing) file(true).delete()
        ui = ui.copy(waiting = readWaiting())
        remember()
        val inHand = kept?.draft
        viewModelScope.launch(Dispatchers.IO) { sweep(inHand) }
        if (ui.page == Page.VISIT) readVisit()
        viewModelScope.launch {
            graph.settings.state.map { if (it.demo) "demo" else it.server }.distinctUntilChanged().drop(1).collect {
                for (j in listOf(listJob, visitJob, saveJob, deleteJob, locateJob) + heartJobs.values) j?.cancel()
                hearts.clear()
                heartJobs.clear()
                formSeq++
                ui = Ui(waiting = readWaiting())
                query = ""
                filter = PlaceFilter()
                remember()
                refresh(quiet = true)
            }
        }
    }

    // ── The list ────────────────────────────────────────────────────────────

    fun refresh(quiet: Boolean = false) {
        if (listJob?.isActive == true) {
            if (!quiet) ui = ui.copy(refreshing = true)
            return
        }
        if (!quiet) ui = ui.copy(refreshing = true)
        listJob = viewModelScope.launch {
            val source = graph.source
            val r = graph.api.places()
            if (source != graph.source) return@launch
            ui = when (r) {
                is Outcome.Ok -> ui.copy(data = r.value, loading = false, refreshing = false, error = null)
                is Outcome.Err -> ui.copy(loading = false, refreshing = false, error = r.message)
            }
            if (r is Outcome.Ok) landed()
            // A tag no visit has any more is let go.
            if (r is Outcome.Ok && filter.tag != null && r.value.visits.none { v -> v.tags.any { PlaceLine.fold(it) == filter.tag } }) filter = filter.copy(tag = null)
        }
        if (!quiet && ui.page == Page.VISIT) readVisit()
    }

    /** After a write: a read already on its way may have left before it. */
    private fun readAgain() {
        listJob?.cancel()
        refresh(quiet = true)
    }

    fun search(text: String) {
        query = text
        handle["query"] = text
    }

    fun narrow(f: PlaceFilter) {
        filter = f
    }

    // ── A visit ─────────────────────────────────────────────────────────────

    fun open(id: String) {
        if (ui.busy) return
        ui = ui.copy(page = Page.VISIT, visitId = id, visit = ui.visit?.takeIf { it.visit.id == id }, visitError = null, deleteError = null, favouriteError = null)
        remember()
        readVisit()
    }

    /** Back to the list. */
    fun close() {
        ui = ui.copy(page = Page.LIST, visitId = null, visit = null)
        remember()
    }

    fun readVisit() {
        val id = ui.visitId ?: return
        visitJob?.cancel()
        visitJob = viewModelScope.launch {
            val source = graph.source
            val r = graph.api.placeVisit(id)
            if (source != graph.source || ui.visitId != id) return@launch
            ui = when (r) {
                is Outcome.Ok -> ui.copy(visit = r.value, visitError = null)
                is Outcome.Err -> ui.copy(visitError = r.message)
            }
            if (r is Outcome.Ok) landed()
        }
    }

    /** The whole place. Shown at once; a tap while one is being saved counts, and the last answer wins. */
    fun favourite() {
        val v = ui.shownVisit ?: return
        val key = v.placeKey
        hearts[key] = !v.favourite
        paint(key, !v.favourite)
        ui = ui.copy(favouriteError = null)
        if (heartJobs[key]?.isActive == true) return
        heartJobs[key] = viewModelScope.launch {
            val source = graph.source
            var saved = v.favourite
            while (saved != hearts[key]) {
                val send = hearts[key] == true
                val r = graph.api.placeFavourite(v.id, send, UUID.randomUUID().toString())
                if (source != graph.source) return@launch
                if (r is Outcome.Err) {
                    paint(key, saved)
                    if (ui.shownVisit?.placeKey == key) ui = ui.copy(favouriteError = r.message)
                    break
                }
                saved = send
            }
            // Read again once no heart is still on its way: a read before that would take it back on screen.
            heartJobs.remove(key)
            if (heartJobs.values.none { it.isActive }) readAgain()
        }
    }

    /** A read came in: photos that couldn't be had are tried again, and a heart still being saved stays as tapped. */
    private fun landed() {
        photos.round++
        for ((key, job) in heartJobs) if (job.isActive) hearts[key]?.let { paint(key, it) }
    }

    private fun paint(placeKey: String, on: Boolean) {
        fun PlaceVisit.set() = if (this.placeKey == placeKey) copy(favourite = on) else this
        ui = ui.copy(data = ui.data?.let { d -> d.copy(visits = d.visits.map { it.set() }) }, visit = ui.visit?.let { it.copy(visit = it.visit.set()) })
    }

    fun delete() {
        val id = ui.visitId ?: return
        if (deleteJob?.isActive == true) return
        val clientId = deleteId?.takeIf { it.first == id }?.second ?: UUID.randomUUID().toString()
        deleteId = id to clientId
        ui = ui.copy(deleting = true, deleteError = null)
        deleteJob = viewModelScope.launch {
            val source = graph.source
            val r = graph.api.placeDelete(id, clientId)
            if (source != graph.source) return@launch
            if (r is Outcome.Err && r.code != "gone") {
                ui = ui.copy(deleting = false, deleteError = r.message)
                return@launch
            }
            // Photos of it still waiting here have nowhere to go.
            readKept(sentFile(id))?.draft?.let { d ->
                synchronized(disk) { sentFile(id).delete() }
                d.photos.forEach { dropFiles(it.key) }
            }
            ui = ui.copy(deleting = false, waiting = readWaiting(), data = ui.data?.let { d -> d.copy(visits = d.visits.filter { it.id != id }) })
            if (ui.visitId == id) {
                ui = ui.copy(page = if (ui.page == Page.VISIT) Page.LIST else ui.page, visitId = null, visit = null)
                remember()
            }
            readAgain()
        }
    }

    // ── The form ────────────────────────────────────────────────────────────

    /** Check in: what was left here before, else an empty form. */
    fun checkIn() {
        if (ui.busy) return
        val kept = readKept(file(false))?.draft?.takeIf { PlaceLine.changed(it, null) }
        openForm(kept ?: blank(), null, kept?.let(::noteOf))
    }

    fun edit() {
        val page = ui.visit?.takeIf { it.visit.id == ui.visitId } ?: return
        if (ui.busy) return
        // Photos of this visit are still here, not sent: they go first, or an edit would move the places they go to.
        if (sendWaiting(page.visit.id)) return
        val d = PlaceLine.draftOf(page.visit, page.photos, UUID.randomUUID().toString())
        openForm(d, d, null)
    }

    /** The photos of a saved visit that wait here: their page, to send them or leave them out. False: there are none. */
    fun sendWaiting(id: String): Boolean {
        if (ui.busy) return false
        val kept = readKept(sentFile(id)) ?: return false
        openForm(kept.draft, kept.from, null)
        return true
    }

    private fun blank() = PlaceDraft(clientId = UUID.randomUUID().toString(), visitedLocal = PlaceLine.nowWall())

    private fun openForm(d: PlaceDraft, from: PlaceDraft?, note: String?) {
        formSeq++
        locateJob?.cancel()
        sentEarlier = d.sentName != null
        ui = ui.copy(
            page = Page.FORM, form = d, from = from, note = note, phase = phaseOf(d), preparing = 0, locating = false, locationLine = null, photoLine = null,
            nameError = null, tagError = null, formError = null, sending = null,
        )
        remember()
        keep()
    }

    private fun phaseOf(d: PlaceDraft) = if (d.savedId != null) Phase.UNSENT else Phase.EDIT
    private fun noteOf(d: PlaceDraft): String? = when {
        d.savedId != null -> null
        d.sentName != null && !PlaceLine.isAnother(d) -> PlaceLine.DRAFT_SENT
        d.id == null -> PlaceLine.DRAFT_BACK
        else -> null
    }

    private fun set(f: (PlaceDraft) -> PlaceDraft) {
        val d = ui.form ?: return
        if (ui.phase != Phase.EDIT) return
        ui = ui.copy(form = f(d), formError = null)
        keep()
    }

    fun name(text: String) {
        set { it.copy(placeName = text.take(PlaceLine.NAME_MAX)) }
        if (ui.nameError != null) ui = ui.copy(nameError = null)
    }

    /** The name's field was left, or a place picked under it: a known place brings its kind, tags and address. */
    fun nameDone(picked: String? = null) = set { filled(if (picked != null) it.copy(placeName = picked) else it) }

    /** Only once the list is here: with none read, what it filled in before stays. */
    private fun filled(d: PlaceDraft) = if (ui.data == null) d else PlaceLine.known(d, ui.visits)

    fun kind(k: PlaceKind) = set { it.copy(kind = k.key, kindSet = true) }
    fun address(text: String) = set { it.copy(address = text.replace('\n', ' ').take(PlaceLine.ADDRESS_MAX), addressSet = true) }
    /** A star answers what sort of place it is: the name no longer changes the kind under it. */
    fun rate(key: String, stars: Int?) = set { it.copy(ratings = if (stars == null) it.ratings - key else it.ratings + (key to stars), kindSet = it.kindSet || stars != null) }
    fun summary(text: String) = set { it.copy(summary = text.take(PlaceLine.SUMMARY_MAX)) }
    fun whenAt(local: String) = set { it.copy(visitedLocal = local, whenPicked = true) }

    fun tagText(text: String) {
        ui = ui.copy(tagError = null)
        if (text.any { it == ',' || it == '\n' }) addTag(text) else set { it.copy(tagTyped = text) }
    }

    fun addTag(text: String) {
        val d = ui.form ?: return
        val next = PlaceLine.addTags(d.tags, text)
        ui = ui.copy(tagError = next.error)
        set { if (next.error != null) it.copy(tagTyped = text) else it.copy(tags = next.tags, tagTyped = "", tagsSet = it.tagsSet || next.tags != d.tags) }
    }

    fun removeTag(tag: String) {
        ui = ui.copy(tagError = null)
        set { it.copy(tags = it.tags - tag, tagsSet = true) }
    }

    fun locate() {
        if (ui.locating || ui.phase != Phase.EDIT) return
        ui = ui.copy(locating = true, locationLine = null)
        val seq = formSeq
        locateJob = viewModelScope.launch {
            val found = Locate.now(app)
            if (seq != formSeq) return@launch
            ui = ui.copy(locating = false, locationLine = found.line)
            found.spot?.let { s -> set { it.copy(location = s) } }
        }
    }

    fun stopLocating() {
        locateJob?.cancel()
        ui = ui.copy(locating = false)
    }

    fun locationDenied() {
        ui = ui.copy(locationLine = PlaceLine.LOCATION_DENIED)
    }

    fun clearLocation() {
        ui = ui.copy(locationLine = null)
        set { it.copy(location = null) }
    }

    /** Photos chosen or taken, up to the four a visit holds; [then] runs once they are read (the camera's file goes). */
    fun addPhotos(from: List<Uri>, then: () -> Unit = {}) {
        val d = ui.form
        if (d == null || ui.phase != Phase.EDIT || from.isEmpty()) return then()
        val room = PlaceLine.PHOTOS_MAX - d.photos.size - ui.preparing
        val take = from.take(room.coerceAtLeast(0))
        ui = ui.copy(photoLine = if (take.size < from.size) PlaceLine.PHOTOS_FULL else null, preparing = ui.preparing + take.size)
        val seq = formSeq
        viewModelScope.launch {
            for (uri in take) {
                val key = UUID.randomUUID().toString()
                val ok = PhotoPrep.prepare(app, uri, dir, key)
                if (seq != formSeq) {
                    dropFiles(key)
                    continue
                }
                ui = ui.copy(preparing = ui.preparing - 1, photoLine = if (ok) ui.photoLine else PlaceLine.PHOTO_UNREAD)
                if (ok) set { it.copy(photos = it.photos + DraftPhoto(key)) }
            }
            then()
        }
    }

    fun removePhoto(p: DraftPhoto) {
        ui = ui.copy(photoLine = null)
        set { it.copy(photos = it.photos - p, removed = if (p.stored != null) it.removed + p.stored.id else it.removed) }
        if (p.stored == null && ui.form?.photos?.contains(p) == false) dropFiles(p.key)
    }

    /** Something here would be lost by leaving it. */
    val formChanged: Boolean get() = ui.form?.let { PlaceLine.changed(it, ui.from) } == true

    /**
     * Leaves the form: a check-in is kept for next time, and so are a saved visit's photos that didn't send; an edit is
     * dropped (the screen asks first when it changed).
     */
    fun leaveForm() {
        if (ui.busy) return
        val d = ui.form
        if (d != null && (d.savedId != null || d.id == null && formChanged)) flush() else dropForm()
        closeForm(if (d?.id != null) Page.VISIT else Page.LIST)
    }

    /** "Clear it": the check-in is dropped, and its photos on this phone with it. */
    fun clearForm() {
        if (ui.busy) return
        dropForm()
        openForm(blank(), null, null)
    }

    /** Leaving now would lose the photo being prepared. */
    fun stillPreparing() {
        ui = ui.copy(photoLine = PlaceLine.PREPARING_STAY)
    }

    /** The app is on screen again: a time nobody picked is now, so what is shown is what is saved. */
    fun wake() {
        val d = ui.form ?: return
        if (ui.phase == Phase.EDIT) ui = ui.copy(form = nowIfUnpicked(d))
    }

    private fun nowIfUnpicked(d: PlaceDraft) = if (d.id == null && !d.whenPicked && d.sentName == null && d.savedId == null) d.copy(visitedLocal = PlaceLine.nowWall()) else d

    private fun closeForm(to: Page) {
        formSeq++
        locateJob?.cancel()
        ui = ui.copy(page = if (to == Page.VISIT && ui.visitId == null) Page.LIST else to, form = null, from = null, note = null, phase = Phase.EDIT, locating = false, preparing = 0, waiting = readWaiting())
        remember()
        if (ui.page == Page.VISIT && ui.visit?.visit?.id != ui.visitId) readVisit()
    }

    // ── Saving ──────────────────────────────────────────────────────────────

    fun save() {
        val start = ui.form ?: return
        if (ui.phase != Phase.EDIT || saveJob?.isActive == true) return
        // Save can be pressed with the cursor still in the name, or a tag still in its line: both count.
        val known = filled(start)
        val tags = PlaceLine.addTags(known.tags, known.tagTyped)
        val line = when {
            start.placeName.isBlank() -> PlaceLine.NAME_NEEDED
            tags.error != null -> tags.error
            ui.preparing > 0 -> PlaceLine.PREPARING
            ui.locating -> PlaceLine.LOCATION_WAIT
            else -> null
        }
        if (line != null) {
            ui = ui.copy(nameError = if (start.placeName.isBlank()) line else null, tagError = tags.error, formError = line)
            return
        }
        var d = known.copy(tags = tags.tags, tagTyped = "", tagsSet = known.tagsSet || tags.tags != known.tags)
        if (sentEarlier && PlaceLine.isAnother(d)) d = d.copy(clientId = UUID.randomUUID().toString(), sentName = null, sentLocal = null)
        // The form's own now is the moment of the save, and stays it when that save is sent again.
        sentEarlier = false
        if (start.id == null && !start.whenPicked && start.sentName == null) d = d.copy(visitedLocal = PlaceLine.nowWall())
        val unsure = d.sentName != null
        d = d.copy(sentName = d.placeName, sentLocal = d.visitedLocal)
        ui = ui.copy(form = d, phase = Phase.SAVING, formError = null, nameError = null, tagError = null, note = null)
        remember()
        flush()
        val source = graph.source
        saveJob = viewModelScope.launch {
            val r = graph.api.placeSave(PlaceLine.body(d), d.clientId)
            if (source != graph.source) return@launch
            when (r) {
                is Outcome.Err -> {
                    // A plain no saved nothing. No answer at all may have landed: the same key goes again.
                    val answered = !r.offline && (r.status ?: 0) < 500 && r.code != "server" && r.code != "unavailable" && !unsure
                    ui = ui.copy(form = if (answered) d.copy(sentName = null, sentLocal = null) else d, phase = Phase.EDIT, formError = r.message)
                    remember()
                    flush()
                }
                is Outcome.Ok -> {
                    // The visit as it was before an edit is not shown again.
                    ui = ui.copy(form = d.copy(savedId = r.value.id, base = r.value.photoCount), phase = Phase.SENDING, visit = null)
                    remember()
                    flush()
                    // From here its photos are in the visit's own file; the form's is free for the next one.
                    synchronized(disk) { file(d.id != null).delete() }
                    graph.changes.tryEmit("places")
                    send(source)
                }
            }
        }
    }

    /** The photos that didn't send, again. */
    fun retryPhotos() {
        if (ui.phase != Phase.UNSENT || saveJob?.isActive == true) return
        val source = graph.source
        saveJob = viewModelScope.launch {
            val d = ui.form ?: return@launch
            val visit = d.savedId ?: return@launch
            // The visit may have changed since, here or on the web: it is looked at first, every time.
            ui = ui.copy(phase = Phase.SENDING, formError = null)
            val settled = when (val r = graph.api.placeVisit(visit)) {
                is Outcome.Ok -> settle(d, r.value.photos)
                is Outcome.Err -> r
            }
            if (source != graph.source) return@launch
            when (settled) {
                is Outcome.Ok -> {
                    ui = ui.copy(form = settled.value)
                    send(source, settled = true)
                }
                is Outcome.Err -> ui = ui.copy(phase = Phase.UNSENT, formError = settled.message)
            }
        }
    }

    /** Which of the photos left are there after all (their answer was lost), and where the others go. */
    private suspend fun settle(d: PlaceDraft, there: List<PlacePhoto>): Outcome<PlaceDraft> {
        var now = d
        val known = d.photos.mapNotNull { it.stored?.id }
        for (one in there) if (one.full.id !in known) {
            // One that never had a place was never sent.
            val tried = now.photos.filter { it.stored == null && !it.sent && it.ord != null }
            if (tried.isEmpty()) break
            val theirs = when (val r = graph.api.placeImage(one.full.id)) {
                is Outcome.Ok -> r.value
                is Outcome.Err -> return r
            }
            val same = withContext(Dispatchers.IO) { tried.firstOrNull { p -> runCatching { PlaceLine.samePhoto(PhotoPrep.full(dir, p.key).readBytes(), theirs) }.getOrDefault(false) } } ?: continue
            now = now.copy(photos = now.photos.map { if (it.key == same.key) it.copy(sent = true, ord = one.ord) else it })
        }
        return Outcome.Ok(PlaceLine.resettle(now, there.map { it.ord }.toSet()))
    }

    /** [settled]: the visit was just looked at, and a photo with no place has no room there. */
    private suspend fun send(source: String, settled: Boolean = false) {
        val d = ui.form ?: return
        val visit = d.savedId ?: return
        val full = settled && d.photos.any { it.stored == null && !it.sent && it.ord == null }
        val left = PlaceLine.toSend(d).filter { (p, _) -> !full || p.ord != null }
        // Each photo's place is settled, and on disk, before the first is sent.
        val places = left.associate { (p, ord) -> p.key to ord }
        ui = ui.copy(form = d.copy(photos = d.photos.map { p -> places[p.key]?.let { p.copy(ord = it) } ?: p }), phase = Phase.SENDING, formError = null)
        flush()
        var line: String? = if (full) PlaceLine.PHOTOS_FULL else null
        for ((i, one) in left.withIndex()) {
            val (p, ord) = one
            ui = ui.copy(sending = i + 1 to left.size)
            val bytes = withContext(Dispatchers.IO) { runCatching { PhotoPrep.full(dir, p.key).readBytes() to PhotoPrep.thumb(dir, p.key).readBytes() }.getOrNull() }
            val r = if (bytes == null) Outcome.Err(PlaceLine.PHOTO_UNREAD) else graph.api.placePhoto(visit, ord, bytes.first, bytes.second)
            if (source != graph.source) return
            when (r) {
                is Outcome.Ok -> {
                    ui = ui.copy(form = ui.form?.let { f -> f.copy(photos = f.photos.map { if (it.key == p.key) it.copy(sent = true) else it }) })
                    flush()
                }
                is Outcome.Err -> {
                    line = r.message
                    if (r.offline) break
                }
            }
        }
        ui = ui.copy(sending = null)
        if (ui.form?.photos?.any { it.stored == null && !it.sent } == true) {
            ui = ui.copy(phase = Phase.UNSENT, formError = line)
            readAgain()
        } else finish(visit)
    }

    /** The visit is saved: with everything, or without the photos that wouldn't send. */
    fun finish(visit: String? = ui.form?.savedId) {
        if (visit == null || (ui.phase != Phase.SENDING && ui.phase != Phase.UNSENT)) return
        dropForm()
        closeForm(Page.LIST)
        ui = ui.copy(visit = null)
        open(visit)
        readAgain()
    }

    // ── On this phone ───────────────────────────────────────────────────────

    private fun file(edit: Boolean) = File(dir, (if (edit) "edit-" else "new-") + Integer.toHexString(graph.source.hashCode()) + ".json")

    /** A saved visit's photos that didn't send, one file a visit: a new check-in or edit never writes over it. */
    private fun sentFile(visit: String) = File(dir, sentPrefix() + visit.filter { it.isLetterOrDigit() || it == '-' || it == '_' } + ".json")
    private fun sentPrefix() = "sent-" + Integer.toHexString(graph.source.hashCode()) + "-"
    private fun fileOf(d: PlaceDraft) = d.savedId?.let(::sentFile) ?: file(d.id != null)

    private fun readWaiting(): Map<String, Int> = buildMap {
        for (f in dir.listFiles().orEmpty()) if (f.name.startsWith(sentPrefix()) && f.name.endsWith(".json")) {
            val d = readKept(f)?.draft ?: continue
            val n = d.photos.count { it.stored == null && !it.sent }
            // All there: the app stopped before it could tidy up.
            if (n == 0) f.delete() else d.savedId?.let { put(it, n) }
        }
    }

    private fun readKept(file: File): Kept? = runCatching { file.takeIf { it.exists() }?.readText()?.let { Net.json.decodeFromString(Kept.serializer(), it) }?.let { it.copy(draft = nowIfUnpicked(it.draft)) } }.getOrNull()

    private val disk = Any()

    /** The form as it is now, on disk soon. */
    private fun keep() {
        val seq = formSeq
        viewModelScope.launch(Dispatchers.IO) { synchronized(disk) { if (seq == formSeq) write() } }
    }

    /** …and now: before a save leaves, and as the app leaves the screen. */
    fun flush() = synchronized(disk) { write() }

    private fun write() {
        val now = ui
        val d = now.form ?: return
        val to = fileOf(d)
        runCatching {
            if (d.id == null && d.savedId == null && !PlaceLine.changed(d, null)) {
                to.delete()
                return
            }
            dir.mkdirs()
            val tmp = File(dir, to.name + ".tmp")
            tmp.writeText(Net.json.encodeToString(Kept.serializer(), Kept(d, now.from)))
            if (!tmp.renameTo(to)) {
                to.writeText(tmp.readText())
                tmp.delete()
            }
        }
    }

    private fun dropForm() {
        val d = ui.form ?: return
        formSeq++
        synchronized(disk) { fileOf(d).delete() }
        for (p in d.photos) if (p.stored == null) dropFiles(p.key)
        ui = ui.copy(form = null, from = null)
    }

    private fun dropFiles(key: String) {
        PhotoPrep.full(dir, key).delete()
        PhotoPrep.thumb(dir, key).delete()
    }

    /** Photos no form holds any more (the app stopped before it could tidy up). */
    private fun sweep(inHand: PlaceDraft?) {
        val yesterday = System.currentTimeMillis() - 86_400_000
        File(app.cacheDir, "camera").listFiles()?.forEach { if (it.lastModified() < yesterday) it.delete() }
        val files = dir.listFiles() ?: return
        val drafts = files.filter { it.name.endsWith(".json") }
        val read = drafts.map { f -> runCatching { Net.json.decodeFromString(Kept.serializer(), f.readText()).draft }.getOrNull() ?: return }
        val used = (read + listOfNotNull(inHand)).flatMap { it.photos }.map { it.key }.toSet()
        val old = System.currentTimeMillis() - 60_000
        for (f in files) if (f.name.endsWith(".jpg") && f.lastModified() < old && f.name.removeSuffix(".jpg").removeSuffix("-t") !in used) f.delete()
    }

    private fun remember() {
        handle["page"] = ui.page.name
        handle["visit"] = ui.visitId
        handle["editing"] = ui.form?.id != null
        handle["sent"] = ui.form?.savedId
        handle["saving"] = ui.phase == Phase.SAVING
    }
}
