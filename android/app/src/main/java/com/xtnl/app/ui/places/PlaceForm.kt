package com.xtnl.app.ui.places

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.xtnl.app.core.PlaceKind
import com.xtnl.app.core.PlaceLine
import com.xtnl.app.data.DraftPhoto
import com.xtnl.app.data.PlaceDraft
import com.xtnl.app.ui.components.ButtonKind
import com.xtnl.app.ui.components.CalmText
import com.xtnl.app.ui.components.Eyebrow
import com.xtnl.app.ui.components.Glyphs
import com.xtnl.app.ui.components.XButton
import com.xtnl.app.ui.components.XCard
import com.xtnl.app.ui.components.XChip
import com.xtnl.app.ui.components.XField
import com.xtnl.app.ui.components.XIconButton
import com.xtnl.app.ui.theme.X
import java.io.File
import java.time.Instant
import java.time.ZoneOffset

/** What is open over the page. Held, and drawn, above the one-pane and two-pane layouts: a fold keeps it. */
internal enum class Sheet { CLEAR, DELETE, DAY, TIME, PHOTO }

/** What asks another app (the camera, the photo picker, the location question) and waits for its answer. */
internal class Hands(val take: () -> Unit, val choose: () -> Unit, val locate: () -> Unit, val noCamera: Boolean)

/** Held above both layouts, as a fold while the camera or the picker is up would otherwise lose what it hands back. */
@Composable
internal fun rememberHands(vm: PlacesViewModel): Hands {
    val context = LocalContext.current
    // Where the camera writes: kept over the camera pushing the app out of memory.
    var taking by rememberSaveable { mutableStateOf<String?>(null) }
    var noCamera by remember { mutableStateOf(false) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(PlaceLine.PHOTOS_MAX)) { vm.addPhotos(it) }
    val take = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val file = taking?.let(::File)
        taking = null
        if (file != null) if (ok) vm.addPhotos(listOf(Uri.fromFile(file))) { file.delete() } else file.delete()
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { got -> if (got.values.any { it }) vm.locate() else vm.locationDenied() }
    return Hands(
        take = {
            noCamera = false
            runCatching {
                val (file, uri) = PhotoPrep.cameraFile(context)
                taking = file.path
                vm.flush()
                take.launch(uri)
            }.onFailure { noCamera = true; taking = null }
        },
        choose = { vm.flush(); pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
        locate = { if (Locate.allowed(context)) vm.locate() else ask.launch(Locate.PERMISSIONS) },
        noCamera = noCamera,
    )
}

/** A check-in or an edit: only the name is needed. Back keeps a check-in for next time. */
@Composable
internal fun PlaceForm(vm: PlacesViewModel, hands: Hands, scroll: ScrollState, onSheet: (Sheet) -> Unit, onBack: () -> Unit, start: Dp, end: Dp) {
    val ui = vm.ui
    val d = ui.form ?: return
    val c = X.c
    val focus = LocalFocusManager.current
    val nameAt = remember { FocusRequester() }
    val tagAt = remember { FocusRequester() }
    val on = ui.phase == PlacesViewModel.Phase.EDIT
    // What stops a save gets the cursor, so it is on screen and read out.
    LaunchedEffect(ui.nameError, ui.tagError) { runCatching { if (ui.nameError != null) nameAt.requestFocus() else if (ui.tagError != null) tagAt.requestFocus() } }
    Column(
        // The keyboard shortens the page, so the field being typed in is scrolled above it.
        Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.ime.only(WindowInsetsSides.Bottom)).verticalScroll(scroll)
            .windowInsetsPadding(WindowInsets.navigationBars.only(WindowInsetsSides.Bottom))
            .padding(start = start, end = end, top = topInset() + 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Heading(if (d.id == null) PlaceLine.CHECK_IN else "Edit visit", onBack)
        if (ui.phase == PlacesViewModel.Phase.UNSENT || ui.phase == PlacesViewModel.Phase.SENDING) {
            Sending(vm)
            return@Column
        }
        ui.note?.let { line ->
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 4.dp)) {
                Text(line, style = MaterialTheme.typography.bodyMedium, color = c.ink1, modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite })
                if (d.id == null) CalmText("Clear it", { onSheet(Sheet.CLEAR) }, enabled = on)
            }
        }
        NameField(vm, d, on, nameAt) { focus.moveFocus(FocusDirection.Down) }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Eyebrow("What sort of place", Modifier.padding(start = 4.dp))
            Row(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (k in PlaceKind.entries) XChip(k.label, PlaceKind.of(d.kind) == k, { if (on) vm.kind(k) }, height = 44.dp)
            }
        }
        Ratings(d, on, vm::rate)
        PhotoField(vm, hands, d, on)
        XField(
            d.summary, vm::summary, Modifier.fillMaxWidth(), label = "Comment", placeholder = "What to remember", singleLine = false, minLines = 3, enabled = on,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences), fieldModifier = Modifier.semantics { contentDescription = "Comment" },
        )
        if (d.summary.length > PlaceLine.SUMMARY_MAX - 60) Text("${PlaceLine.SUMMARY_MAX - d.summary.length} left", style = MaterialTheme.typography.labelMedium, color = c.ink2, modifier = Modifier.padding(start = 4.dp))
        TagField(vm, d, on, tagAt)
        WhenField(d, on, onSheet)
        WhereField(vm, hands, d, on)
        ui.formError?.let { Wrong(it) }
        XButton(if (d.id == null) "Save check-in" else "Save changes", vm::save, Modifier.fillMaxWidth(), busy = ui.phase == PlacesViewModel.Phase.SAVING)
    }
}

/** The visit is saved and its photos are on their way, or some didn't go. */
@Composable
private fun Sending(vm: PlacesViewModel) {
    val ui = vm.ui
    val d = ui.form ?: return
    val c = X.c
    val left = d.photos.count { it.stored == null && !it.sent }
    Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(d.placeName, style = MaterialTheme.typography.titleLarge, color = c.ink0)
        if (ui.phase == PlacesViewModel.Phase.SENDING) {
            Text(
                ui.sending?.let { (i, n) -> if (n == 1) "Sending the photo…" else "Sending photo $i of $n…" } ?: "Sending…",
                style = MaterialTheme.typography.bodyLarge, color = c.ink1, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        } else {
            Wrong(PlaceLine.unsent(left))
            ui.formError?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.ink2) }
            XButton(if (left == 1) "Send it again" else "Send them again", vm::retryPhotos, Modifier.fillMaxWidth())
            XButton("Leave out", { vm.finish() }, Modifier.fillMaxWidth(), kind = ButtonKind.QUIET)
        }
    }
}

@Composable
private fun NameField(vm: PlacesViewModel, d: PlaceDraft, on: Boolean, at: FocusRequester, onNext: () -> Unit) {
    val c = X.c
    var here by remember { mutableStateOf(false) }
    val offers = if (here && d.id == null) remember(d.placeName, vm.ui.data) { PlaceLine.suggest(d.placeName, vm.ui.visits) } else emptyList()
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        XField(
            d.placeName, vm::name, Modifier.fillMaxWidth(), label = "Place", placeholder = "Name of the place", enabled = on,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next), keyboardActions = KeyboardActions(onNext = { onNext() }),
            fieldModifier = Modifier.focusRequester(at).semantics { contentDescription = "Place" }.onFocusChanged {
                if (here && !it.isFocused) vm.nameDone()
                here = it.isFocused
            },
        )
        for (n in offers) Box(
            Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(PhotoShape).clickable(role = Role.Button, onClickLabel = "Use this place") { vm.nameDone(n); onNext() }.padding(horizontal = 14.dp),
            contentAlignment = Alignment.CenterStart,
        ) { Text(n, style = MaterialTheme.typography.bodyMedium, color = c.ink1) }
        vm.ui.nameError?.let { Wrong(it, Modifier.padding(start = 4.dp)) }
    }
}

/** The four its kind asks. A second tap on the star given takes it back. */
@Composable
private fun Ratings(d: PlaceDraft, on: Boolean, onRate: (String, Int?) -> Unit) {
    val c = X.c
    XCard(Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (k in PlaceKind.of(d.kind).ratings) {
                val stars = d.ratings[k]
                val label = PlaceLine.RATING_LABEL.getValue(k)
                Column {
                    Row {
                        Text(label, style = MaterialTheme.typography.bodyMedium, color = c.ink0, modifier = Modifier.weight(1f))
                        Text(PlaceLine.word(stars), style = MaterialTheme.typography.labelMedium, color = c.ink2)
                    }
                    Row(Modifier.selectableGroup()) {
                        for (i in 1..5) {
                            val lit = stars != null && i <= stars
                            Box(
                                Modifier.size(48.dp).clip(CircleShape)
                                    .selectable(selected = stars == i, enabled = on, role = Role.RadioButton) { onRate(k, if (stars == i) null else i) }
                                    .semantics { contentDescription = "$label: $i of 5, ${PlaceLine.word(i)}" },
                                contentAlignment = Alignment.Center,
                            ) { Icon(if (lit) Glyphs.StarOn else Glyphs.Star, null, tint = if (lit) c.gold else c.inkMute, modifier = Modifier.size(28.dp)) }
                        }
                    }
                }
            }
            if (PlaceLine.asked(d).size < d.ratings.size) Text(PlaceLine.STARS_HIDDEN, style = MaterialTheme.typography.labelMedium, color = c.ink2)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PhotoField(vm: PlacesViewModel, hands: Hands, d: PlaceDraft, on: Boolean) {
    val c = X.c
    val room = d.photos.size + vm.ui.preparing < PlaceLine.PHOTOS_MAX
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Eyebrow("Photos", Modifier.padding(start = 4.dp))
        if (d.photos.isNotEmpty() || vm.ui.preparing > 0) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            for ((i, p) in d.photos.withIndex()) Box(Modifier.size(96.dp).clip(PhotoShape).background(c.sunken)) {
                DraftShot(vm, p, "Photo ${i + 1}")
                XIconButton(Glyphs.Close, "Remove photo ${i + 1}", { vm.removePhoto(p) }, Modifier.align(Alignment.TopEnd), size = 44.dp, tint = c.ink0, enabled = on)
            }
            repeat(vm.ui.preparing) { Box(Modifier.size(96.dp).clip(PhotoShape).background(c.sunken), contentAlignment = Alignment.Center) { Text("…", color = c.ink2) } }
        }
        if (room) Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            XButton("Take one", hands.take, Modifier.weight(1f), kind = ButtonKind.QUIET, icon = Glyphs.Camera, enabled = on, height = 48.dp)
            XButton("Choose", hands.choose, Modifier.weight(1f), kind = ButtonKind.QUIET, icon = Glyphs.Photo, enabled = on, height = 48.dp)
        }
        (if (hands.noCamera) "Couldn't open the camera." else vm.ui.photoLine)?.let { Wrong(it, Modifier.padding(start = 4.dp)) }
    }
}

@Composable
private fun DraftShot(vm: PlacesViewModel, p: DraftPhoto, label: String) {
    if (p.stored != null) return Shot(vm.photos, (p.thumb ?: p.stored).id, label, Modifier.fillMaxSize())
    val image by produceState<ImageBitmap?>(null, p.key) { value = vm.photos.file(PhotoPrep.thumb(vm.dir, p.key)) }
    image?.let { Image(it, label, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TagField(vm: PlacesViewModel, d: PlaceDraft, on: Boolean, at: FocusRequester) {
    val mine = remember(vm.ui.data) { PlaceLine.tags(vm.ui.visits) }
    val has = d.tags.map(PlaceLine::fold).toSet()
    val offers = if (d.tags.size >= PlaceLine.TAGS_MAX) emptyList() else mine.filter { PlaceLine.fold(it) !in has }.take(6)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        XField(
            d.tagTyped, vm::tagText, Modifier.fillMaxWidth(), label = "Tags", placeholder = "Add a tag", enabled = on,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { vm.addTag(d.tagTyped) }),
            fieldModifier = Modifier.focusRequester(at).semantics { contentDescription = "Add a tag" },
            trailing = if (d.tagTyped.isBlank()) null else ({ XIconButton(Glyphs.Plus, "Add this tag", { vm.addTag(d.tagTyped) }, size = 44.dp) }),
        )
        vm.ui.tagError?.let { Wrong(it, Modifier.padding(start = 4.dp)) }
        if (d.tags.isNotEmpty() || offers.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (t in d.tags) XChip("#$t", true, { if (on) vm.removeTag(t) }, Modifier.semantics { contentDescription = "Tag $t. Tap to take it off" }, height = 44.dp, toggle = true, icon = Glyphs.Close)
            for (t in offers) XChip("#$t", false, { if (on) vm.addTag(if (d.tagTyped.isBlank()) t else d.tagTyped + "," + t) }, height = 44.dp, toggle = true, icon = Glyphs.Plus)
        }
    }
}

@Composable
private fun WhenField(d: PlaceDraft, on: Boolean, onSheet: (Sheet) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Eyebrow("When", Modifier.padding(start = 4.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            XButton(PlaceLine.dateOf(d.visitedLocal), { onSheet(Sheet.DAY) }, Modifier.weight(3f).semantics { contentDescription = "Date: ${PlaceLine.dateOf(d.visitedLocal)}" }, kind = ButtonKind.QUIET, enabled = on, height = 48.dp)
            XButton(PlaceLine.timeOf(d.visitedLocal), { onSheet(Sheet.TIME) }, Modifier.weight(2f).semantics { contentDescription = "Time: ${PlaceLine.timeOf(d.visitedLocal)}" }, kind = ButtonKind.QUIET, enabled = on, height = 48.dp)
        }
    }
}

/** The date or the time picker, over the page. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun WhenPicker(vm: PlacesViewModel, d: PlaceDraft, day: Boolean, onClose: () -> Unit) {
    val at = PlaceLine.parseWall(d.visitedLocal) ?: return
    if (day) {
        val today = remember { PlaceLine.parseWall(PlaceLine.nowWall())!!.toLocalDate() }
        val state = rememberDatePickerState(
            initialSelectedDateMillis = at.toLocalDate().atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long) = !Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().isAfter(today)
                override fun isSelectableYear(year: Int) = year <= today.year
            },
        )
        DatePickerDialog(
            onDismissRequest = onClose,
            confirmButton = {
                CalmText("Set", {
                    state.selectedDateMillis?.let { vm.whenAt(PlaceLine.withDate(d.visitedLocal, Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate())) }
                    onClose()
                })
            },
            dismissButton = { CalmText("Cancel", onClose) },
        ) { DatePicker(state, Modifier.verticalScroll(rememberScrollState())) }
    }
    if (!day) {
        val state = rememberTimePickerState(at.hour, at.minute, android.text.format.DateFormat.is24HourFormat(LocalContext.current))
        Dialog(onClose) {
            XCard(color = X.c.overlay) {
                Column(Modifier.verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
                    TimePicker(state)
                    Row(Modifier.align(Alignment.End)) {
                        CalmText("Cancel", onClose)
                        CalmText("Set", { vm.whenAt(PlaceLine.withTime(d.visitedLocal, state.hour, state.minute)); onClose() })
                    }
                }
            }
        }
    }
}

@Composable
private fun WhereField(vm: PlacesViewModel, hands: Hands, d: PlaceDraft, on: Boolean) {
    val c = X.c
    val ui = vm.ui
    val focus = LocalFocusManager.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        XField(
            d.address, vm::address, Modifier.fillMaxWidth(), label = "Address (optional)", placeholder = "Street or area", enabled = on,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
            fieldModifier = Modifier.semantics { contentDescription = "Address" },
        )
        when {
            ui.locating -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 4.dp)) {
                Text(PlaceLine.LOCATING, style = MaterialTheme.typography.bodyMedium, color = c.ink1, modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite })
                CalmText("Stop looking", vm::stopLocating)
            }
            d.location != null -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 4.dp)) {
                Text(PlaceLine.spot(d.location), style = MaterialTheme.typography.bodyMedium, color = c.ink1, modifier = Modifier.weight(1f))
                CalmText("Remove", vm::clearLocation, enabled = on)
            }
            else -> XButton("Use my location", hands.locate, Modifier.fillMaxWidth(), kind = ButtonKind.QUIET, icon = Glyphs.Pin, enabled = on, height = 48.dp)
        }
        ui.locationLine?.let { Wrong(it, Modifier.padding(start = 4.dp)) }
    }
}
