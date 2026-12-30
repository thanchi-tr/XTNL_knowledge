package com.xtnl.app.ui.places

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.xtnl.app.core.PlaceFilter
import com.xtnl.app.core.PlaceGroup
import com.xtnl.app.core.PlaceKind
import com.xtnl.app.core.PlaceLine
import com.xtnl.app.data.PlacePhoto
import com.xtnl.app.data.PlaceVisit
import com.xtnl.app.ui.LocalWindowLayout
import com.xtnl.app.ui.TwoPane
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
import com.xtnl.app.ui.theme.figures

internal val PhotoShape = RoundedCornerShape(14.dp)

/**
 * More › Places: the restaurants and views the user has been to, with photos, stars, tags and a few words. A record: it
 * pays no XP. One page at a time on the front display (the list, a visit, the form); on the main display the list stays
 * in the first pane and the visit or the form is in the second.
 */
@Composable
fun PlacesScreen(vm: PlacesViewModel, onBack: () -> Unit) {
    val ui = vm.ui
    val two = LocalWindowLayout.current.mode.twoPane
    val c = X.c
    /** Where to go once the open form is let go: it asks first. */
    var leaving by remember { mutableStateOf<(() -> Unit)?>(null) }
    LaunchedEffect(Unit) { vm.refresh(quiet = true) }
    // What is typed is on disk before the phone may stop the app.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { vm.flush() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { vm.wake() }
    // All of these are held here, above the one-pane and two-pane layouts, so folding or unfolding the phone keeps them.
    val hands = rememberHands(vm)
    val listAt = rememberLazyListState()
    val scroll = rememberSaveable(ui.page, ui.visitId, saver = ScrollState.Saver) { ScrollState(0) }
    var sheet by rememberSaveable(ui.page, ui.visitId) { mutableStateOf<Sheet?>(null) }
    var photo by rememberSaveable(ui.visitId) { mutableIntStateOf(0) }

    /** Leaves the form, if one is open: a check-in, and photos that didn't send, are kept for next time; an edit that changed asks. */
    fun leave(then: () -> Unit) {
        val d = vm.ui.form
        when {
            vm.ui.busy -> Unit
            vm.ui.page != PlacesViewModel.Page.FORM -> then()
            vm.ui.preparing > 0 -> vm.stillPreparing()
            d?.id != null && d.savedId == null && vm.formChanged -> leaving = then
            else -> { vm.leaveForm(); then() }
        }
    }

    fun back() {
        when (vm.ui.page) {
            PlacesViewModel.Page.LIST -> onBack()
            PlacesViewModel.Page.VISIT -> vm.close()
            PlacesViewModel.Page.FORM -> leave {}
        }
    }
    BackHandler(enabled = ui.page != PlacesViewModel.Page.LIST) { back() }

    val list = @Composable { ListPage(vm, listAt, onBack, { id -> leave { vm.open(id) } }, { leave(vm::checkIn) }, { id -> leave { vm.sendWaiting(id) } }, if (two) 20.dp else 16.dp, if (two) 4.dp else 16.dp) }
    val detail = @Composable {
        val start = if (two) 4.dp else 16.dp
        val end = if (two) 20.dp else 16.dp
        when (ui.page) {
            PlacesViewModel.Page.FORM -> PlaceForm(vm, hands, scroll, { sheet = it }, ::back, start, end)
            PlacesViewModel.Page.VISIT -> VisitPage(vm, scroll, { sheet = Sheet.DELETE }, { photo = it; sheet = Sheet.PHOTO }, ::back, start, end)
            PlacesViewModel.Page.LIST -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                Text(if (ui.visits.isEmpty()) "" else "Choose a place to see its photos and stars.", style = MaterialTheme.typography.bodyMedium, color = c.ink2)
            }
        }
    }
    when {
        two -> TwoPane(first = { list() }, second = { detail() })
        ui.page == PlacesViewModel.Page.LIST -> list()
        else -> detail()
    }

    val close = { sheet = null }
    when (sheet) {
        Sheet.CLEAR -> Ask("Clear this check-in and start again?", yes = "Clear it", no = "Keep it", onYes = { close(); vm.clearForm() }, onNo = close)
        Sheet.DELETE -> Ask(PlaceLine.DELETE_ASK, yes = "Delete", no = "Keep it", onYes = { close(); vm.delete() }, onNo = close)
        Sheet.DAY, Sheet.TIME -> ui.form?.let { WhenPicker(vm, it, day = sheet == Sheet.DAY, onClose = close) }
        Sheet.PHOTO -> ui.visit?.takeIf { it.visit.id == ui.visitId && photo in it.photos.indices }?.let { Whole(vm.photos, it.visit.placeName, it.photos, photo, close) }
        null -> Unit
    }
    leaving?.let { then ->
        Ask("Leave without saving your changes?", yes = "Discard changes", no = "Keep editing", onYes = { leaving = null; vm.leaveForm(); then() }, onNo = { leaving = null })
    }
}

/** Photos of a saved visit that wait on this phone, and the way to send them. */
@Composable
private fun Waiting(n: Int, place: String?, onSend: () -> Unit) {
    Row(Modifier.padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text((place?.let { "$it: " } ?: "") + PlaceLine.waiting(n), style = MaterialTheme.typography.bodyMedium, color = X.c.ink1, modifier = Modifier.weight(1f))
        CalmText(if (n == 1) "Send it" else "Send them", onSend)
    }
}

/** A question over the page: what can't be taken back is asked in words. */
@Composable
internal fun Ask(line: String, yes: String, no: String, onYes: () -> Unit, onNo: () -> Unit) {
    val c = X.c
    Dialog(onDismissRequest = onNo) {
        XCard(color = c.overlay, padding = PaddingValues(20.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Text(line, style = MaterialTheme.typography.bodyLarge, color = c.ink0)
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    XButton(yes, onYes, Modifier.fillMaxWidth(), height = 48.dp)
                    XButton(no, onNo, Modifier.fillMaxWidth(), kind = ButtonKind.QUIET, height = 48.dp)
                }
            }
        }
    }
}

@Composable
internal fun topInset(): Dp = WindowInsets.safeDrawing.only(WindowInsetsSides.Top).asPaddingValues().calculateTopPadding()

@Composable
internal fun Heading(text: String, onBack: () -> Unit, trailing: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        XIconButton(Glyphs.Back, "Back", onBack)
        Text(text, style = MaterialTheme.typography.headlineMedium, color = X.c.ink0, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f).semantics { heading() })
        trailing()
    }
}

/** A line that says what went wrong, read out as it comes. */
@Composable
internal fun Wrong(line: String, modifier: Modifier = Modifier) {
    Text(line, style = MaterialTheme.typography.bodyMedium, color = X.c.owed, modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite })
}

// ── The list ────────────────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ListPage(vm: PlacesViewModel, at: LazyListState, onBack: () -> Unit, onOpen: (String) -> Unit, onCheckIn: () -> Unit, onSend: (String) -> Unit, start: Dp, end: Dp) {
    val ui = vm.ui
    val c = X.c
    val top = topInset()
    val focus = LocalFocusManager.current
    val pull = rememberPullToRefreshState()
    val data = ui.data
    val shown = remember(data, vm.query, vm.filter) { data?.let { PlaceLine.shown(it.visits, vm.query, vm.filter) }.orEmpty() }
    PullToRefreshBox(
        isRefreshing = ui.refreshing, onRefresh = { vm.refresh() }, state = pull, modifier = Modifier.fillMaxSize(),
        indicator = {
            PullToRefreshDefaults.Indicator(state = pull, isRefreshing = ui.refreshing, modifier = Modifier.align(Alignment.TopCenter).padding(top = top), containerColor = c.overlay, color = c.ink0)
        },
    ) {
        LazyColumn(
            Modifier.fillMaxSize(), state = at,
            contentPadding = PaddingValues(start = start, end = end, top = top + 4.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item(key = "head") {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Heading(PlaceLine.TITLE, onBack) { XButton(PlaceLine.CHECK_IN, { focus.clearFocus(); onCheckIn() }, icon = Glyphs.Plus, height = 48.dp, enabled = !ui.busy) }
                    if (ui.error != null && data != null) Wrong(ui.error, Modifier.padding(start = 12.dp))
                    for ((id, n) in ui.waiting) if (id != ui.form?.savedId) Waiting(n, ui.visits.firstOrNull { it.id == id }?.placeName) { focus.clearFocus(); onSend(id) }
                    if (data != null && data.visits.isNotEmpty()) {
                        XField(
                            vm.query, vm::search, Modifier.fillMaxWidth(), placeholder = "Search your places",
                            fieldModifier = Modifier.semantics { contentDescription = "Search places" },
                            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
                            trailing = {
                                if (vm.query.isEmpty()) Icon(Glyphs.Search, null, tint = c.ink2, modifier = Modifier.padding(end = 10.dp).size(20.dp))
                                else XIconButton(Glyphs.Close, "Clear the search", { vm.search("") }, size = 44.dp)
                            },
                        )
                        Filters(data.visits, vm.filter, vm::narrow)
                        Text(
                            PlaceLine.places(shown.size), style = MaterialTheme.typography.labelMedium, color = c.ink2,
                            modifier = Modifier.padding(start = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                        )
                    }
                }
            }
            when {
                data == null -> item(key = "none") {
                    Column(Modifier.fillMaxWidth().padding(top = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Text(if (ui.loading) "Loading…" else ui.error ?: PlaceLine.FAILED, style = MaterialTheme.typography.bodyMedium, color = c.ink1)
                        if (!ui.loading) XButton("Retry", { vm.refresh() }, icon = Glyphs.Refresh, kind = ButtonKind.QUIET, height = 48.dp)
                    }
                }
                data.visits.isEmpty() -> item(key = "empty") { Text(PlaceLine.EMPTY, style = MaterialTheme.typography.bodyLarge, color = c.ink1, modifier = Modifier.padding(horizontal = 12.dp, vertical = 16.dp)) }
                shown.isEmpty() -> item(key = "no-match") {
                    Column(Modifier.padding(horizontal = 4.dp, vertical = 8.dp)) {
                        Text(PlaceLine.NO_MATCH, style = MaterialTheme.typography.bodyLarge, color = c.ink1)
                        CalmText("Show all", { vm.search(""); vm.narrow(PlaceFilter()) }, start = true)
                    }
                }
                else -> items(shown, key = { "place-" + it.latest.placeKey }, contentType = { "place" }) { g ->
                    PlaceCard(vm.photos, g, data.today, open = g.visits.any { it.id == ui.visitId } && ui.page == PlacesViewModel.Page.VISIT) { focus.clearFocus(); onOpen(g.latest.id) }
                }
            }
        }
    }
}

/** One tap each: favourites and the kinds, then the tags. Each row slides sideways. */
@Composable
private fun Filters(visits: List<PlaceVisit>, f: PlaceFilter, onChange: (PlaceFilter) -> Unit) {
    val kinds = remember(visits) { PlaceLine.kinds(visits) }
    val tags = remember(visits) { PlaceLine.tags(visits).take(PlaceLine.TAGS_SHOWN) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            XChip("Favourites", f.favourites, { onChange(f.copy(favourites = !f.favourites)) }, height = 44.dp, toggle = true, icon = if (f.favourites) Glyphs.HeartOn else Glyphs.Care)
            if (kinds.size > 1 || f.kind != null) for (k in kinds) XChip(k.plural, f.kind == k, { onChange(f.copy(kind = if (f.kind == k) null else k)) }, height = 44.dp, toggle = true)
        }
        if (tags.isNotEmpty()) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (t in tags) {
                val key = PlaceLine.fold(t)
                XChip("#$t", f.tag == key, { onChange(f.copy(tag = if (f.tag == key) null else key)) }, height = 44.dp, toggle = true)
            }
        }
    }
}

@Composable
private fun PlaceCard(photos: PlacePhotos, g: PlaceGroup, today: String, open: Boolean, onOpen: () -> Unit) {
    val c = X.c
    val v = g.latest
    val said = remember(g, today) { PlaceLine.describe(g, today) }
    XCard(
        Modifier.fillMaxWidth().clip(com.xtnl.app.ui.components.CardShape).clickable(role = Role.Button, onClick = onOpen)
            .clearAndSetSemantics { contentDescription = said; role = Role.Button; onClick { onOpen(); true } },
        border = if (open) c.lineCtl else c.line1, padding = PaddingValues(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            val shot = v.thumb ?: g.visits.firstNotNullOfOrNull { it.thumb }
            Box(Modifier.size(88.dp).clip(PhotoShape).background(c.sunken), contentAlignment = Alignment.Center) {
                if (shot != null) Shot(photos, shot.id, null, Modifier.fillMaxSize()) else Icon(Glyphs.Pin, null, tint = c.inkMute, modifier = Modifier.size(26.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Text(v.placeName, style = MaterialTheme.typography.titleMedium, color = c.ink0, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    if (g.favourite) Icon(Glyphs.HeartOn, null, tint = c.ink1, modifier = Modifier.padding(start = 8.dp, top = 2.dp).size(18.dp))
                }
                Score(PlaceLine.average(g))
                Text(
                    listOf(PlaceKind.of(v.kind).label, PlaceLine.day(v.day, today)).plus(if (g.visits.size > 1) listOf(PlaceLine.visits(g.visits.size)) else emptyList()).joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium, color = c.ink2,
                )
                PlaceLine.tagsOf(g).take(3).takeIf { it.isNotEmpty() }?.let { Text(it.joinToString("  ") { t -> "#$t" }, style = MaterialTheme.typography.labelMedium, color = c.ink1, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                PlaceLine.firstLine(v.summary)?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.ink1, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        }
    }
}

/** "★ 4.3", or that it has no stars. */
@Composable
internal fun Score(score: Double?, large: Boolean = false) {
    val c = X.c
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (score != null) {
            Icon(Glyphs.StarOn, null, tint = c.gold, modifier = Modifier.size(if (large) 22.dp else 16.dp))
            Spacer(Modifier.width(5.dp))
            Text(PlaceLine.score(score), style = (if (large) MaterialTheme.typography.titleLarge else MaterialTheme.typography.labelLarge).figures(), color = c.ink0)
        } else Text(PlaceLine.NOT_RATED, style = MaterialTheme.typography.labelMedium, color = c.ink2)
    }
}

/** A stored photo. While it is on its way, or when it can't be had, its well stays. */
@Composable
internal fun Shot(photos: PlacePhotos, id: String, label: String?, modifier: Modifier, scale: ContentScale = ContentScale.Crop) {
    val image by produceState<ImageBitmap?>(photos.ready(id), id, photos.round) { value = photos.ready(id) ?: photos.load(id) }
    Box(modifier) { image?.let { Image(it, label, Modifier.fillMaxSize(), contentScale = scale) } }
}

// ── A visit ─────────────────────────────────────────────────────────────────

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun VisitPage(vm: PlacesViewModel, scroll: ScrollState, onDelete: () -> Unit, onPhoto: (Int) -> Unit, onBack: () -> Unit, start: Dp, end: Dp) {
    val ui = vm.ui
    val c = X.c
    val v = ui.shownVisit
    val top = topInset()
    val context = LocalContext.current
    var noMaps by remember(ui.visitId) { mutableStateOf(false) }
    if (v == null) {
        Column(Modifier.fillMaxSize().padding(start = start, end = end, top = top + 4.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Heading(PlaceLine.TITLE, onBack)
            Text(ui.visitError ?: "Loading…", style = MaterialTheme.typography.bodyMedium, color = c.ink1, modifier = Modifier.padding(start = 12.dp))
            if (ui.visitError != null) XButton("Retry", vm::readVisit, icon = Glyphs.Refresh, kind = ButtonKind.QUIET, height = 48.dp)
        }
        return
    }
    val photos = ui.visit?.takeIf { it.visit.id == v.id }?.photos
    Column(
        Modifier.fillMaxSize().verticalScroll(scroll).padding(start = start, end = end, top = top + 4.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Heading(v.placeName, onBack) {
            XIconButton(if (v.favourite) Glyphs.HeartOn else Glyphs.Care, if (v.favourite) "Favourite. Tap to take it off" else "Make it a favourite", vm::favourite, tint = if (v.favourite) c.ink0 else c.ink1)
        }
        ui.favouriteError?.let { Wrong(it, Modifier.padding(start = 12.dp)) }
        ui.waiting[v.id]?.let { n -> Waiting(n, null) { vm.sendWaiting(v.id) } }
        if (photos != null) Photos(vm.photos, v.placeName, photos, onPhoto)
        else if (v.photoCount > 0) Box(Modifier.fillMaxWidth().aspectRatio(4f / 3f).clip(PhotoShape).background(c.sunken)) { v.thumb?.let { Shot(vm.photos, it.id, null, Modifier.fillMaxSize()) } }
        if (ui.visitError != null) {
            Wrong(ui.visitError)
            XButton("Retry", vm::readVisit, icon = Glyphs.Refresh, kind = ButtonKind.QUIET, height = 48.dp)
        }
        Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(PlaceKind.of(v.kind).label + " · " + PlaceLine.whenLong(v.visitedLocal), style = MaterialTheme.typography.bodyMedium, color = c.ink2)
            v.address?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.ink1) }
        }
        XCard(Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Score(v.overall, large = true)
                for (k in PlaceKind.of(v.kind).ratings) {
                    val stars = v.ratings[k]
                    val label = PlaceLine.RATING_LABEL.getValue(k)
                    Row(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "$label: ${PlaceLine.word(stars)}" + (stars?.let { ", $it of 5" } ?: "") }, verticalAlignment = Alignment.CenterVertically) {
                        Text(label, style = MaterialTheme.typography.bodyMedium, color = c.ink1, modifier = Modifier.weight(1f))
                        if (stars == null) Text(PlaceLine.NOT_RATED, style = MaterialTheme.typography.labelMedium, color = c.ink2)
                        else for (i in 1..5) Icon(if (i <= stars) Glyphs.StarOn else Glyphs.Star, null, tint = if (i <= stars) c.gold else c.inkMute, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
        v.summary?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = c.ink0, modifier = Modifier.padding(horizontal = 4.dp)) }
        if (v.tags.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(horizontal = 4.dp)) {
            for (t in v.tags) Text("#$t", style = MaterialTheme.typography.bodyMedium, color = c.ink1)
        }
        PlaceLine.geo(v, Uri::encode)?.let { geo ->
            XButton("Open in Maps", {
                noMaps = false
                try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(geo)))
                } catch (e: ActivityNotFoundException) {
                    noMaps = true
                }
            }, Modifier.fillMaxWidth(), kind = ButtonKind.QUIET, icon = Glyphs.Pin, height = 48.dp)
            if (noMaps) Wrong("No maps app on this phone.")
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            XButton("Edit", vm::edit, Modifier.weight(1f), kind = ButtonKind.QUIET, enabled = photos != null && !ui.deleting, height = 48.dp)
            XButton("Delete", onDelete, Modifier.weight(1f), kind = ButtonKind.QUIET, busy = ui.deleting, height = 48.dp)
        }
        ui.deleteError?.let { Wrong(it) }
        val others = ui.visits.filter { it.placeKey == v.placeKey && it.id != v.id }
        if (others.isNotEmpty()) XCard(Modifier.fillMaxWidth(), padding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)) {
            Column {
                Eyebrow("Other visits", Modifier.padding(vertical = 6.dp))
                for (o in others) {
                    HorizontalDivider(color = c.line2)
                    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).clickable(role = Role.Button) { vm.open(o.id) }, verticalAlignment = Alignment.CenterVertically) {
                        Text(PlaceLine.day(o.day, ui.data?.today.orEmpty()), style = MaterialTheme.typography.bodyMedium, color = c.ink0, modifier = Modifier.weight(1f))
                        Score(o.overall)
                        Icon(Glyphs.Chevron, null, tint = c.ink2, modifier = Modifier.padding(start = 8.dp).size(18.dp))
                    }
                }
            }
        }
    }
}

/** The visit's photos, side by side; a tap shows one whole. */
@Composable
private fun Photos(photos: PlacePhotos, name: String, all: List<PlacePhoto>, onWhole: (Int) -> Unit) {
    if (all.isEmpty()) return
    val c = X.c
    val pager = rememberPagerState { all.size }
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        HorizontalPager(pager, Modifier.fillMaxWidth(), pageSpacing = 8.dp) { i ->
            Shot(photos, all[i].full.id, labelOf(i, all.size, name), Modifier.fillMaxWidth().aspectRatio(4f / 3f).clip(PhotoShape).background(c.sunken).clickable(onClickLabel = "Show it whole", role = Role.Button) { onWhole(i) })
        }
        if (all.size > 1) Text("${pager.currentPage + 1} of ${all.size}", style = MaterialTheme.typography.labelMedium.figures(), color = c.ink2)
    }
}

private fun labelOf(i: Int, n: Int, name: String) = "Photo ${i + 1} of $n, $name"

/** One photo whole, over everything; the others are a swipe away. */
@Composable
private fun Whole(photos: PlacePhotos, name: String, all: List<PlacePhoto>, first: Int, onClose: () -> Unit) {
    Dialog(onClose, DialogProperties(usePlatformDefaultWidth = false)) {
        val big = rememberPagerState(first) { all.size }
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            HorizontalPager(big, Modifier.fillMaxSize()) { i -> Shot(photos, all[i].full.id, labelOf(i, all.size, name), Modifier.fillMaxSize(), ContentScale.Fit) }
            XIconButton(Glyphs.Close, "Close", onClose, Modifier.align(Alignment.TopEnd).windowInsetsPadding(WindowInsets.safeDrawing).padding(8.dp), bg = Color(0x99000000), tint = Color.White)
        }
    }
}
