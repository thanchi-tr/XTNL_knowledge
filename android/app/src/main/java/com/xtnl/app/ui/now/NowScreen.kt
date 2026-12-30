package com.xtnl.app.ui.now

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.text.format.DateFormat
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.xtnl.app.core.CardKind
import com.xtnl.app.core.CheckinLine
import com.xtnl.app.core.Fmt
import com.xtnl.app.core.NowLine
import com.xtnl.app.core.Posture
import com.xtnl.app.core.ProofLine
import com.xtnl.app.core.YesterdayLine
import com.xtnl.app.data.Quest
import com.xtnl.app.data.WeighState
import com.xtnl.app.ui.LocalWindowLayout
import com.xtnl.app.ui.check.CheckViewModel
import com.xtnl.app.ui.check.LifelineLine
import com.xtnl.app.ui.check.MinutesSheet
import com.xtnl.app.ui.check.MoodGrid
import com.xtnl.app.ui.components.Calm
import com.xtnl.app.ui.components.CalmButton
import com.xtnl.app.ui.components.LocalCalmShort
import com.xtnl.app.ui.components.CalmPair
import com.xtnl.app.ui.components.CalmText
import com.xtnl.app.ui.components.Glyphs
import com.xtnl.app.ui.components.rememberArmed
import com.xtnl.app.ui.motion.EaseOut
import com.xtnl.app.ui.motion.LocalFeel
import com.xtnl.app.ui.motion.LocalMotion
import com.xtnl.app.ui.motion.MotionLevel
import com.xtnl.app.ui.review.CardAnswer
import com.xtnl.app.ui.review.CardOptions
import com.xtnl.app.ui.review.CardQuestion
import com.xtnl.app.ui.review.OptionResult
import com.xtnl.app.ui.review.ReviewViewModel
import com.xtnl.app.ui.review.TypedAnswer
import com.xtnl.app.ui.review.contextOf
import com.xtnl.app.ui.theme.X
import kotlinx.coroutines.delay
import java.time.Instant

private val SIDE = 24.dp
private val LIST_W = 304.dp
/** Under this height the window is short: the cover screen held sideways. */
private const val SHORT_DP = 500

/**
 * The opening screen (the web's /now): one thing at a time on the bare page. A bar with a piece per thing, the thing in
 * big light words, its two buttons where the thumb is, and under them Undo, + and See all. On the open Fold the day's list
 * stands beside it; on the cover screen it is behind See all (the Check board).
 */
@Composable
fun NowScreen(
    vm: NowViewModel, check: CheckViewModel, review: ReviewViewModel,
    onAdd: () -> Unit, onSeeAll: () -> Unit, onSettings: () -> Unit, onWeb: (String) -> Unit,
) {
    val n by vm.ui.collectAsStateWithLifecycle()
    val b by check.ui.collectAsStateWithLifecycle()
    val r by review.ui.collectAsStateWithLifecycle()
    val c = X.c
    val feel = LocalFeel.current
    val wl = LocalWindowLayout.current
    val h24 = DateFormat.is24HourFormat(LocalContext.current)
    var clock by remember { mutableStateOf(Instant.now()) }
    LaunchedEffect(Unit) { while (true) { delay(30_000); clock = Instant.now() } }
    val view = remember(n, b, r, clock, h24) { nowViewOf(b, r, n, clock, h24) }
    val current = view.current
    LaunchedEffect(current?.id) { current?.let { vm.shown(it.id) } }

    // The cards are fetched just before they come up, so the first one is there when they do.
    val near = view.queue.queue.take(2).any { it.kind == NowLine.Kind.CARDS } || current?.kind == NowLine.Kind.CARDS
    val start = { review.start(b.data?.review?.let { Quest(it.doneToday, it.target) }) }
    LaunchedEffect(near, r.phase) { if (near && r.phase == ReviewViewModel.Phase.IDLE) start() }

    // A row that needs its minutes or pages is ticked through the board's own sheet.
    var sheetFor by rememberSaveable { mutableStateOf<String?>(null) }
    val sheetItem = sheetFor?.let { id -> view.queue.left.firstOrNull { it.id == id && it.task != null } }
    sheetItem?.let { i ->
        MinutesSheet(
            task = i.task!!, today = b.data?.day,
            forYesterday = if (i.yesterday) YesterdayLine.sheetNote(b.data?.yesterday?.dayLabel) else null,
            onDismiss = { sheetFor = null },
            onDone = { minutes, sessionId, pages -> sheetFor = null; vm.done(i, minutes = minutes, sessionId = sessionId, pages = pages) },
            onMinimum = { sheetFor = null; vm.done(i, mvv = true) },
            onStartTimer = { check.startTimer(i.task) },
            onStopTimer = { check.stopTimer(i.task) },
        )
    }

    val beside = wl.mode.twoPane && wl.mode.posture != Posture.TABLETOP
    // Half open like a book, the list starts at the hinge.
    val window = LocalConfiguration.current.screenWidthDp.dp
    val listW = if (beside && wl.mode.posture == Posture.BOOK) with(LocalDensity.current) { wl.hinge?.takeIf { it.vertical }?.endPx?.toDp() }?.let { window - it } ?: LIST_W else LIST_W
    // While something is typed only the thing and its buttons stay: on a short window the keyboard leaves room for no more.
    val typing = keyboardUp()
    val short = LocalConfiguration.current.screenHeightDp < SHORT_DP
    CompositionLocalProvider(LocalCalmShort provides short) { Row(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxHeight(), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier
                    .widthIn(max = 608.dp)
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical))
                    .padding(start = SIDE, end = SIDE, top = if (short) 8.dp else 20.dp, bottom = if (short) 4.dp else 10.dp),
            ) {
                val session = r.session?.takeIf { r.running && n.reply == null && current?.kind == NowLine.Kind.CARDS }
                val answeredShowing = r.phase == ReviewViewModel.Phase.FEEDBACK
                if (!(short && typing)) Top(view, session?.let { s -> "Card ${(if (answeredShowing) s.done else s.done + 1).coerceAtMost(s.total)} of ${s.total}" })
                val reply = n.reply
                val fresh = if (reply != null) "reply:${reply.quote?.key ?: (reply.answer != null)}" else freshKey(current, r, view) + if (current?.kind == NowLine.Kind.MOOD) ":${n.step}" else ""
                val armed = rememberArmed(fresh, Calm.SETTLE_MS)
                when {
                    reply != null -> ReplyStage(reply, vm, armed)
                    b.data == null && b.loading -> Stage("loading") { Text("Reading your day", style = Calm.body, color = c.ink2) }
                    b.data == null -> {
                        Stage("error") {
                            Text("Can't reach the server", style = Calm.title(0), color = c.ink0, modifier = Modifier.semantics { heading() })
                            Text(b.error ?: "Check the connection.", style = Calm.body, color = c.ink1)
                        }
                        Acts { CalmPair("Settings", "Try again", onSettings, { check.refresh() }) }
                    }
                    current == null && view.queue.waiting.isNotEmpty() -> Waiting(view.queue.waiting, vm, armed)
                    current == null -> End(view, b, r, n, vm, armed)
                    current.kind == NowLine.Kind.MOOD -> Mood(current, n, vm, armed)
                    current.kind == NowLine.Kind.WEIGH -> Weigh(current, b.data?.weigh ?: WeighState(), n, vm, armed)
                    current.kind == NowLine.Kind.CARDS -> CardStage(current, r, review, vm, armed, onRetry = start, onWeb = onWeb)
                    current.kind == NowLine.Kind.WORK -> {
                        Stage(current.id) { Thing(current) }
                        Acts { CalmPair("Later", "Done", { armed { vm.later(current) } }, { armed { feel?.press(); vm.workDone(current) } }) }
                    }
                    else -> Task(current, b, vm, armed, clock, onSheet = { sheetFor = current.id }, onWeb = onWeb)
                }
                // Read out as a new thing comes up: the buttons stay where they were, and would act on it unheard.
                val up = if (reply != null) reply.quote?.text ?: reply.answer?.support?.title else if (current?.kind == NowLine.Kind.CARDS) (if (answeredShowing) null else r.card?.prompt) else current?.title
                if (!typing) Said(n, b, up)
                if (!typing) Foot(canUndo = n.undo != null || r.held != null, what = n.undo?.what ?: r.held?.let { "your rating" }, onUndo = vm::undo, onAdd = onAdd, onSeeAll = onSeeAll)
            }
        }
        if (beside) DayList(view, b, n, onBring = vm::bring, modifier = Modifier.width(listW))
    } }
}

/** The keyboard takes room now (its height, so a keyboard that only says it is there counts for nothing). */
@Composable
private fun keyboardUp(): Boolean {
    val ime = WindowInsets.ime
    val density = LocalDensity.current
    val up by remember(ime, density) { derivedStateOf { ime.getBottom(density) > 0 } }
    return up
}

/** What is on screen, by its own key: a new one rises in and settles before it takes a tap. */
private fun freshKey(i: NowLine.Item?, r: ReviewViewModel.Ui, view: NowView): String = when {
    i == null -> if (view.queue.waiting.isNotEmpty()) "waiting" else "end"
    i.kind == NowLine.Kind.CARDS -> cardKey(r)
    else -> i.id
}

private fun cardKey(r: ReviewViewModel.Ui): String {
    val feedback = r.phase == ReviewViewModel.Phase.FEEDBACK
    val card = if (feedback) r.answered else r.card
    val before = (r.session?.done ?: 0) - if (feedback) 1 else 0
    return "card:${r.run}:${card?.ideaId}#$before"
}

// ── The frame ───────────────────────────────────────────────────────────────

@Composable
private fun Top(view: NowView, right: String?) {
    val c = X.c
    val motion = LocalMotion.current
    val (done, of, part) = view.progress
    val pieces = if (of > NowLine.SEGMENTS_MAX) 1 else of.coerceAtLeast(1)
    val at by animateFloatAsState(
        if (of == 0) 0f else if (pieces == 1 && of > 1) (done + part) / of else done + part,
        if (motion == MotionLevel.FULL) tween(280, easing = EaseOut) else tween(0), label = "bar",
    )
    val track = c.tonal
    val ink = c.ink0
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(
            Modifier.fillMaxWidth().height(4.dp).drawBehind {
                val gap = 6.dp.toPx()
                val w = (size.width - gap * (pieces - 1)) / pieces
                val round = CornerRadius(size.height / 2)
                for (i in 0 until pieces) {
                    val x = i * (w + gap)
                    drawRoundRect(track, Offset(x, 0f), Size(w, size.height), round)
                    val full = (at - i).coerceIn(0f, 1f)
                    if (full > 0f) drawRoundRect(ink, Offset(x, 0f), Size(w * full, size.height), round)
                }
            }
        )
        Row(Modifier.fillMaxWidth()) {
            Text(view.leftLine, Modifier.weight(1f), style = Calm.note, color = c.ink2)
            if (right != null) Text(right, style = Calm.note, color = c.ink2)
        }
    }
}

/** The thing's place: in the middle of what the buttons leave, scrolling when it is long. */
@Composable
private fun ColumnScope.Stage(key: String, gap: Int = 14, content: @Composable ColumnScope.() -> Unit) {
    val motion = LocalMotion.current
    val rise = remember(key) { Animatable(if (motion == MotionLevel.FULL) 1f else 0f) }
    LaunchedEffect(key) { rise.animateTo(0f, tween(280, easing = EaseOut)) }
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
        val h = maxHeight
        androidx.compose.runtime.key(key) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .heightIn(min = h)
                    .graphicsLayer { translationY = rise.value * 14.dp.toPx(); alpha = 1f - rise.value }
                    .padding(vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(gap.dp, Alignment.CenterVertically),
                content = content,
            )
        }
    }
}

/** One quiet row of extras, then the big buttons. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Acts(extra: (@Composable () -> Unit)? = null, buttons: @Composable ColumnScope.() -> Unit) {
    val short = LocalCalmShort.current
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(if (short) 4.dp else 8.dp)) {
        // The row keeps its place when it is empty, so the buttons never move; a short window has no room for that.
        if (!short || (extra != null && !keyboardUp())) FlowRow(Modifier.fillMaxWidth().heightIn(min = 44.dp), horizontalArrangement = Arrangement.Center, verticalArrangement = Arrangement.Center) { extra?.invoke() }
        buttons()
    }
}

@Composable
private fun toneOf(t: NowLine.Tone) = when (t) {
    NowLine.Tone.LATE, NowLine.Tone.MUST -> X.c.must
    NowLine.Tone.HABIT -> X.c.habit
    NowLine.Tone.PLAIN -> X.c.ink2
}

@Composable
private fun Thing(i: NowLine.Item, note: String = i.note) {
    Text(note, style = Calm.note, color = toneOf(i.tone))
    Text(i.title, style = Calm.title(i.title.length), color = X.c.ink0, modifier = Modifier.semantics { heading() })
}

@Composable
private fun Said(n: NowViewModel.Ui, b: CheckViewModel.Ui, up: String?) {
    val c = X.c
    val line = when {
        n.said.isNotEmpty() -> n.said
        b.offline -> "No connection. What you do is kept, and sends by itself"
        b.refused != null -> b.refused
        else -> ""
    }
    Text(
        line, Modifier.fillMaxWidth().padding(top = 8.dp).heightIn(min = 22.dp).semantics {
            liveRegion = LiveRegionMode.Polite
            contentDescription = listOfNotNull(line.takeIf { it.isNotEmpty() }, up).joinToString(". ")
        },
        style = Calm.note.copy(lineHeight = 22.sp), color = c.ink1, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun Foot(canUndo: Boolean, what: String?, onUndo: () -> Unit, onAdd: () -> Unit, onSeeAll: () -> Unit) {
    val c = X.c
    val feel = LocalFeel.current
    Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        CalmText(
            "Undo", onUndo, Modifier.weight(1f).heightIn(min = 56.dp).semantics { contentDescription = if (canUndo) "Undo, $what" else "Undo, nothing to take back" },
            enabled = canUndo, size = 16, start = true,
        )
        Box(
            Modifier.size(56.dp).clip(CircleShape).background(c.tonal).clickable(role = Role.Button, onClickLabel = "Add") { feel?.press(); onAdd() },
            contentAlignment = Alignment.Center,
        ) { Icon(Glyphs.Plus, "Add a task, a weigh-in or an idea", tint = c.ink0, modifier = Modifier.size(24.dp)) }
        CalmText("See all", onSeeAll, Modifier.weight(1f).heightIn(min = 56.dp), size = 16, end = true)
    }
}


// ── A task ──────────────────────────────────────────────────────────────────

@Composable
private fun ColumnScope.Task(i: NowLine.Item, b: CheckViewModel.Ui, vm: NowViewModel, armed: (() -> Unit) -> Unit, clock: Instant, onSheet: () -> Unit, onWeb: (String) -> Unit) {
    val c = X.c
    val feel = LocalFeel.current
    val t = i.task ?: return
    // Its minutes or pages have to be shown; a timer that has run shows them by itself.
    val tap = ProofLine.tapOf(t, clock, if (i.yesterday) null else b.data?.day)
    val sheet = tap == ProofLine.Tap.SHEET
    Stage(i.id) {
        Thing(i)
        t.goal?.note?.takeIf { it.isNotBlank() }?.let { Text(it, style = Calm.body, color = c.ink1) }
        if (sheet) Text(if (t.pages != null) "It asks how many pages you read" else "It asks for its minutes", style = Calm.body, color = c.ink1)
        t.timer?.takeIf { it.running }?.let { timer -> Text("Timer on, ${ProofLine.timerMinutes(timer, clock)} min", style = Calm.body, color = c.ink1) }
    }
    fun done(mvv: Boolean) = armed {
        feel?.tick("now:${i.id}:${SystemClock.uptimeMillis()}", motes = false)
        vm.done(i, mvv = mvv, sessionId = if (!mvv && tap == ProofLine.Tap.TIMER) t.timer?.sessionId else null)
    }
    // The next stage is planned on the web: there is nothing to tick.
    val goal = t.goal
    if (goal?.kind == "plan") return Acts { CalmPair("Later", "Open it", { armed { vm.later(i) } }, { armed { onWeb(goal.path) } }) }
    Acts(extra = {
        if (goal != null) CalmText("Open the goal", { armed { onWeb(goal.path) } })
        if (t.mvv != null && !i.yesterday && !sheet) CalmText("Just the minimum: ${t.mvv}", { done(true) })
    }) {
        CalmPair("Later", if (sheet) "Open it" else if (goal?.kind == "test") "I passed" else "Done", { armed { vm.later(i) } }, { if (sheet) armed(onSheet) else done(false) })
    }
}

// ── The check-in and the weigh-in ───────────────────────────────────────────

/** The daily check-up: the grid with stress, then life, then the goal, one tap each. Save keeps what was answered so far. */
@Composable
private fun ColumnScope.Mood(i: NowLine.Item, n: NowViewModel.Ui, vm: NowViewModel, armed: (() -> Unit) -> Unit) {
    val c = X.c
    val feel = LocalFeel.current
    val openedAt = rememberSaveable { SystemClock.elapsedRealtime() }
    fun save(goal: Int?) = armed {
        feel?.checkIn("checkin:now")
        vm.mood(goal, CheckinLine.tookMs(openedAt, SystemClock.elapsedRealtime()))
    }
    if (n.step > 0) {
        val life = n.step == 1
        Stage("${i.id}:${n.step}") {
            Text("Check-up", style = Calm.note, color = c.ink2)
            Text(if (life) CheckinLine.LIFE_QUESTION else CheckinLine.GOAL_QUESTION, style = Calm.title(100), color = c.ink0, modifier = Modifier.semantics { heading() })
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                (if (life) CheckinLine.LIFE_LEVELS else CheckinLine.GOAL_LEVELS).withIndex().reversed().forEach { (level, label) ->
                    Pill(label, picked = life && n.life == level) { if (life) armed { feel?.select(); vm.life(level) } else save(level) }
                }
            }
        }
        return Acts(extra = { LifelineLine() }) { CalmPair("Back", "Save", { armed(vm::stepBack) }, { save(null) }) }
    }
    val tall = LocalConfiguration.current.screenHeightDp
    Stage(i.id) {
        Text(i.note, style = Calm.note, color = c.ink2)
        Text(i.title, style = Calm.title(100), color = c.ink0, modifier = Modifier.semantics { heading() })
        MoodGrid(n.cell, vm::pick, Modifier.fillMaxWidth().height((tall * 0.29f).dp.coerceIn(180.dp, 300.dp)))
        if (n.cell != null) {
            Text(CheckinLine.STRESS_QUESTION, style = Calm.body, color = c.ink1)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                CheckinLine.STRESS_LEVELS.forEachIndexed { level, label ->
                    val picked = n.stress == level
                    Box(
                        Modifier.weight(1f).heightIn(min = 52.dp).clip(RoundedCornerShape(18.dp)).background(if (picked) c.ink0 else c.tonal)
                            .clickable(role = Role.Button) { armed { feel?.select(); vm.stress(level) } }.semantics { selected = picked }.padding(4.dp),
                        contentAlignment = Alignment.Center,
                    ) { Text(label, color = if (picked) c.page else c.ink0, fontSize = 13.sp, lineHeight = 17.sp, textAlign = TextAlign.Center) }
                }
            }
        }
    }
    Acts(extra = { LifelineLine() }) { CalmPair("Skip", "Save", { armed { vm.skip(i) } }, { save(null) }, yesOn = n.cell != null) }
}

/** One answer or one contact, the width of the page. */
@Composable
private fun Pill(label: String, picked: Boolean = false, onClick: () -> Unit) {
    val c = X.c
    Box(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(RoundedCornerShape(26.dp)).background(if (picked) c.ink0 else c.tonal)
            .clickable(role = Role.Button, onClick = onClick).semantics { selected = picked }.padding(horizontal = 20.dp, vertical = 8.dp),
        contentAlignment = Alignment.CenterStart,
    ) { Text(label, style = Calm.body, color = if (picked) c.page else c.ink0) }
}

/** What comes back for a check-up: a quote that fits, or people to talk to when the last days have been low. */
@Composable
private fun ColumnScope.ReplyStage(r: NowViewModel.Reply, vm: NowViewModel, armed: (() -> Unit) -> Unit) {
    val c = X.c
    val ctx = LocalContext.current
    val support = r.answer?.support
    val q = r.quote
    when {
        support != null -> {
            Stage("support") {
                Text("Check-up saved", style = Calm.note, color = c.ink2)
                Text(support.title, style = Calm.title(100), color = c.ink0, modifier = Modifier.semantics { heading() })
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    support.contacts.forEach { p ->
                        Pill(p.label) {
                            // The dialer or the messages app opens with the number filled in: the user presses call or send.
                            val open = Intent(if (p.uri.startsWith("sms:")) Intent.ACTION_SENDTO else Intent.ACTION_DIAL, Uri.parse(p.uri))
                            try { ctx.startActivity(open) } catch (_: ActivityNotFoundException) { }
                        }
                    }
                }
                Text(support.note, style = Calm.body, color = c.ink1)
            }
            Acts { CalmButton("Next", { armed(vm::replyDone) }, Modifier.fillMaxWidth(), primary = true) }
        }
        q != null -> {
            Stage("quote:${q.key}") {
                Text(q.moment, style = Calm.note, color = c.ink2)
                Text(q.text, style = Calm.title(q.text.length), color = c.ink0, modifier = Modifier.semantics { heading() })
                listOfNotNull(q.author, q.source).joinToString("\n").takeIf { it.isNotEmpty() }?.let { Text(it, style = Calm.body, color = c.ink1) }
            }
            Acts(extra = { if (!q.own) CalmText(if (r.isKept(q)) "Kept" else "Keep it", { vm.keep(q) }) }) {
                if ((r.answer?.quotes?.size ?: 0) > 1) CalmPair("Another", "Next", { armed(vm::another) }, { armed(vm::replyDone) })
                else CalmButton("Next", { armed(vm::replyDone) }, Modifier.fillMaxWidth(), primary = true)
            }
        }
        else -> {
            Stage("saved") { Text("Saved", style = Calm.title(0), color = c.ink0, modifier = Modifier.semantics { heading() }) }
            Acts { CalmButton("Next", { armed(vm::replyDone) }, Modifier.fillMaxWidth(), primary = true) }
        }
    }
}

@Composable
private fun ColumnScope.Weigh(i: NowLine.Item, w: WeighState, n: NowViewModel.Ui, vm: NowViewModel, armed: (() -> Unit) -> Unit) {
    val c = X.c
    val figure = n.figure ?: (w.lastKg ?: w.startKg)?.let { NowLine.figureOf(it, w.unit) } ?: ""
    val save = { armed { vm.weigh(figure, w.unit) } }
    // Touching the figure selects it whole, so what is typed replaces last time's.
    var field by remember { mutableStateOf(TextFieldValue(figure)) }
    val shown = if (field.text == figure) field else TextFieldValue(figure, TextRange(figure.length))
    var focused by remember { mutableStateOf(false) }
    LaunchedEffect(focused) { if (focused) field = TextFieldValue(figure, TextRange(0, figure.length)) }
    Stage(i.id) {
        Thing(i)
        Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            StepButton("−", "Lower by 0.1") { vm.figure(NowLine.nudge(figure, -1)) }
            BasicTextField(
                shown, { v -> field = v; if (v.text != figure) vm.figure(v.text) }, Modifier.weight(1f).onFocusChanged { focused = it.isFocused }.semantics { contentDescription = "Weight in ${w.unit}" },
                textStyle = TextStyle(color = c.ink0, fontSize = 56.sp, lineHeight = 64.sp, fontWeight = FontWeight.Light, textAlign = TextAlign.Center, fontFeatureSettings = "tnum"),
                singleLine = true, cursorBrush = SolidColor(c.ink0),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { save() }),
                decorationBox = { field -> Box(contentAlignment = Alignment.Center) { if (figure.isEmpty()) Text("0.0", fontSize = 56.sp, lineHeight = 64.sp, fontWeight = FontWeight.Light, color = c.inkMute); field() } },
            )
            StepButton("+", "Raise by 0.1") { vm.figure(NowLine.nudge(figure, 1)) }
        }
        Text(w.unit, Modifier.fillMaxWidth(), style = Calm.note, color = c.ink2, textAlign = TextAlign.Center)
        n.figureError?.let { Text(it, Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Assertive }, style = Calm.body, color = c.must, textAlign = TextAlign.Center) }
    }
    Acts { CalmPair("Skip", "Save", { armed { vm.skip(i) } }, save, yesOn = figure.isNotBlank()) }
}

@Composable
private fun StepButton(sign: String, label: String, onClick: () -> Unit) {
    val c = X.c
    val feel = LocalFeel.current
    Box(
        Modifier.size(64.dp).clip(CircleShape).background(c.tonal).clickable(role = Role.Button) { feel?.select(); onClick() }.clearAndSetSemantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { Text(sign, color = c.ink0, fontSize = 28.sp) }
}

// ── A card ──────────────────────────────────────────────────────────────────

@Composable
private fun ColumnScope.CardStage(i: NowLine.Item, r: ReviewViewModel.Ui, review: ReviewViewModel, vm: NowViewModel, armed: (() -> Unit) -> Unit, onRetry: () -> Unit, onWeb: (String) -> Unit) {
    val c = X.c
    val feedback = r.phase == ReviewViewModel.Phase.FEEDBACK
    val card = if (feedback) r.answered else r.card
    val later = @Composable { CalmText("Later", { armed { vm.later(i) } }) }
    if (r.phase == ReviewViewModel.Phase.ERROR) {
        Stage("cards-error") {
            Text("Your cards didn't load", style = Calm.title(0), color = c.ink0, modifier = Modifier.semantics { heading() })
            Text(r.error ?: "Check the connection.", style = Calm.body, color = c.ink1)
        }
        return Acts { CalmPair("Later", "Try again", { armed { vm.later(i) } }, onRetry) }
    }
    if (card == null) {
        Stage("cards-loading") { Thing(i); Text("Getting your cards", style = Calm.body, color = c.ink2) }
        return Acts { CalmPair("Later", "Loading", { armed { vm.later(i) } }, {}, yesOn = false) }
    }
    val again = if (feedback) r.answeredWasRetry else r.session?.isAgain(card.ideaId) == true
    val choice = CardKind.of(card.type) == CardKind.MCQ
    val back = card.back
    val showing = r.phase == ReviewViewModel.Phase.REVEALED && back != null
    val shown = rememberArmed(showing, Calm.ARM_MS)
    Stage(cardKey(r)) {
        Text(contextOf(card, again), style = Calm.note, color = c.ink2)
        CardQuestion(card)
        when {
            choice -> {
                CardOptions(card, r.draft.choice, r.result.takeIf { feedback }, enabled = r.phase == ReviewViewModel.Phase.ANSWERING, onPick = { o ->
                    armed { vm.optionPicked(); review.edit { it.copy(choice = o) }; review.submit() }
                }, Modifier.padding(top = 8.dp))
                r.result?.takeIf { feedback }?.let { OptionResult(it) }
            }
            showing -> CardAnswer(back!!, r.typed)
            r.typed != null -> TypedAnswer(r.typed, review::type, onDone = { review.show() })
            back == null -> Text("This card's answer needs a newer server. Answer it on the Review tab.", style = Calm.body, color = c.ink1)
        }
        r.submitError?.let { Text(it, style = Calm.body, color = c.must) }
    }
    when {
        choice && feedback -> Acts { CalmButton("Next", { armed(review::next) }, Modifier.fillMaxWidth(), primary = true) }
        choice -> Acts(extra = later) {}
        showing -> Acts(extra = { CalmText("Fix this card", { onWeb("/library/${card.ideaId}") }) }) {
            CardRating(review, shown) { got, line -> vm.rated(if (got) "Got it" else line) }
        }
        back == null -> Acts { CalmButton("Later", { armed { vm.later(i) } }, Modifier.fillMaxWidth()) }
        else -> Acts(extra = {
            if (r.typed == null) CalmText("Type my answer", { review.type("") })
            later()
        }) { CalmButton("Show the answer", { armed(review::show) }, Modifier.fillMaxWidth(), primary = true) }
    }
}

/** Not yet and Got it, taking a tap only once the answer has been up a moment. */
@Composable
internal fun CardRating(review: ReviewViewModel, armed: (() -> Unit) -> Unit, onRated: (got: Boolean, line: String) -> Unit) {
    fun rate(got: Boolean) = armed {
        if (review.ui.value.phase != ReviewViewModel.Phase.REVEALED) return@armed
        val back = review.rate(got)
        onRated(got, back?.line.orEmpty())
    }
    CalmPair("Not yet", "Got it", { rate(false) }, { rate(true) })
}

// ── What waits, and the end ─────────────────────────────────────────────────

@Composable
private fun ColumnScope.Waiting(waiting: List<NowLine.Item>, vm: NowViewModel, armed: (() -> Unit) -> Unit) {
    Stage("waiting") {
        Text("The rest is for later", style = Calm.title(0), color = X.c.ink0, modifier = Modifier.semantics { heading() })
        Column { waiting.forEach { i -> ListRow(i.title, i.note, toneOf(i.tone)) { vm.bring(i.id) } } }
    }
    Acts { CalmPair("Not today", if (waiting.size == 1) "Do it now" else "Do them now", { armed { vm.leaveWaiting(waiting) } }, { armed(vm::doWaiting) }) }
}

@Composable
private fun ColumnScope.End(view: NowView, b: CheckViewModel.Ui, r: ReviewViewModel.Ui, n: NowViewModel.Ui, vm: NowViewModel, armed: (() -> Unit) -> Unit) {
    val c = X.c
    val yesterday = view.yesterday.firstOrNull()
    val done = doneToday(b, r, n)
    val streak = b.data?.streak?.days ?: 0
    val points = r.session?.points ?: 0.0
    Stage("end", gap = 24) {
        Column {
            Text(if (yesterday != null || view.more > 0 || view.retry > 0) "That's the list." else "That's today.", style = Calm.title(0).copy(fontSize = 44.sp, lineHeight = 50.sp), color = c.ink0, modifier = Modifier.semantics { heading() })
            val earned = listOfNotNull(points.takeIf { it > 0 }?.let { "+${Fmt.figure(it)} review points" }, streak.takeIf { it > 0 }?.let { "$it-day streak" }).joinToString(", ")
            if (earned.isNotEmpty()) Text(earned, Modifier.padding(top = 8.dp), style = Calm.body, color = c.pts)
        }
        if (done.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            done.forEach { (name, end) ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(name, Modifier.weight(1f), style = Calm.body, color = c.ink1, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (end.isNotEmpty()) Text(end, style = Calm.body, color = c.ink2)
                }
            }
        }
    }
    Acts {
        if (yesterday != null) CalmButton(yesterday.title, { armed { vm.bring(NowLine.taskId(yesterday.templateId, true)) } }, Modifier.fillMaxWidth(), lead = "From yesterday. Did you do it?")
        val more = when {
            view.retry > 0 -> Fmt.plural(view.retry, "card") + " to try again"
            view.more > 0 -> Fmt.plural(view.more, "more card") + " to review"
            else -> null
        }
        if (more != null) CalmButton("Keep going", { armed(vm::moreCards) }, Modifier.fillMaxWidth(), lead = more)
    }
}

/** What was done today, in the board's order: its ticks, then what only this screen knows, then the cards. */
private fun doneToday(b: CheckViewModel.Ui, r: ReviewViewModel.Ui, n: NowViewModel.Ui): List<Pair<String, String>> {
    val kept = b.tasks.filter { it.kept }
    val ends = n.log.associate { it.id to it.end }
    val cards = r.session?.takeIf { it.done > 0 }?.let { listOf("${Fmt.plural(it.cardsAnswered, "card")} reviewed" to "${it.firstTry} on the first try") }.orEmpty()
    // A task's own row says whether it is done: one un-ticked on the board since is not.
    val open = b.yesterday.filter { it.open }.map { NowLine.taskId(it.templateId, true) }.toSet()
    return kept.map { it.title to ends[NowLine.taskId(it.templateId, false)].orEmpty() } + n.log.filter { !it.id.startsWith("t:") && it.id !in open }.map { it.name to it.end } + cards
}

// ── The list beside it (the open Fold) ──────────────────────────────────────

@Composable
private fun DayList(view: NowView, b: CheckViewModel.Ui, n: NowViewModel.Ui, onBring: (String) -> Unit, modifier: Modifier = Modifier) {
    val c = X.c
    Column(
        modifier.fillMaxHeight().background(c.card).verticalScroll(rememberScrollState())
            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Vertical)).padding(horizontal = SIDE, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Text("Today", style = Calm.title(100), color = c.ink0, modifier = Modifier.semantics { heading() })
        val left = view.queue.left
        if (left.isNotEmpty()) Section("Still to do") {
            left.forEach { i -> ListRow(i.title, i.note + if (i in view.queue.waiting) ", later" else "", toneOf(i.tone), on = i.id == view.current?.id) { onBring(i.id) } }
        }
        val old = view.yesterday.filter { t -> left.none { it.id == NowLine.taskId(t.templateId, true) } }
        if (old.isNotEmpty()) Section("Still open from yesterday") {
            old.forEach { t -> ListRow(t.title, NowLine.noteOf(t, true), c.ink2) { onBring(NowLine.taskId(t.templateId, true)) } }
        }
        val kept = b.tasks.filter { it.kept }.map { it.title } + n.log.filter { it.id == NowLine.MOOD || it.id == NowLine.WEIGH || it.id.startsWith("w:") }.map { it.name }
        if (kept.isNotEmpty()) Section("Done today") {
            kept.forEach { Text(it, Modifier.padding(vertical = 8.dp), style = Calm.body, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
private fun Section(name: String, content: @Composable () -> Unit) {
    Column {
        Text(name, Modifier.padding(bottom = 4.dp).semantics { heading() }, style = Calm.note, color = X.c.ink2)
        content()
    }
}

@Composable
private fun ListRow(title: String, note: String, tone: androidx.compose.ui.graphics.Color, on: Boolean = false, onClick: () -> Unit) {
    val c = X.c
    Column(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(16.dp)).background(if (on) c.tonal else androidx.compose.ui.graphics.Color.Transparent)
            .clickable(role = Role.Button, onClick = onClick).padding(horizontal = if (on) 12.dp else 0.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(title, style = Calm.body, color = c.ink0, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(note, style = Calm.note, color = tone, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
