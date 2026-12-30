package com.xtnl.app.ui

import android.graphics.Bitmap
import android.net.Uri
import android.os.Looper
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import android.graphics.Canvas
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.longClick
import androidx.test.core.app.ApplicationProvider
import com.xtnl.app.XtnlApp
import com.xtnl.app.core.HealthLine
import com.xtnl.app.core.MallLine
import com.xtnl.app.core.OwedLine
import com.xtnl.app.core.RestTokenLine
import com.xtnl.app.data.OwedItem
import com.xtnl.app.core.StatusLine
import com.xtnl.app.data.MotionChoice
import com.xtnl.app.data.ThemeChoice
import com.xtnl.app.ui.more.HealthRationale
import com.xtnl.app.ui.more.WebHolder
import com.xtnl.app.ui.theme.X
import com.xtnl.app.ui.theme.XtnlTheme
import com.xtnl.app.ui.theme.resolveColors
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestRule
import org.junit.runners.model.Statement
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.io.FileOutputStream
import java.time.Duration

/**
 * Renders the app with demo data at the Galaxy Z Fold 8's sizes (density 420)
 * and walks the three flows, saving a PNG per step. Opt-in, as it is slow:
 *
 *   gradlew testDebugUnitTest -Pxtnl.shots=true --tests "com.xtnl.app.ui.Screens*"
 *
 * Four classes, so four run at the same time (build.gradle): what they share is here, in ScreensKit.
 *
 * The PNGs land in app/build/screens/. Motion is Still so every state is at rest.
 */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
abstract class ScreensKit {
    /** Outermost, so nothing (not even the host activity) starts unless asked; debug only (its manifest has the host). */
    @get:Rule(order = 0)
    val onlyWhenAsked = TestRule { base, _ ->
        object : Statement() {
            override fun evaluate() {
                assumeTrue(System.getProperty("xtnl.shots") == "true" && com.xtnl.app.BuildConfig.DEBUG)
                base.evaluate()
            }
        }
    }

    @get:Rule(order = 1) val rule = createAndroidComposeRule<ComponentActivity>()

    protected val dir = File(System.getProperty("xtnl.shots.dir") ?: "build/screens").apply { mkdirs() }

    protected fun now(name: String, theme: ThemeChoice = ThemeChoice.NIGHT, whole: Boolean = true) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setTheme(theme)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(null)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent { AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {}) }
        settle()
        fun has(m: SemanticsMatcher) = rule.onAllNodes(m).fetchSemanticsNodes().isNotEmpty()
        fun press(m: SemanticsMatcher) { settle(600); rule.onAllNodes(m).onFirst().performClick(); settle(1_000) }
        // The thing on screen is a heading; the list beside it names it too.
        fun up(t: String) = hasText(t).and(SemanticsMatcher.keyIsDefined(androidx.compose.ui.semantics.SemanticsProperties.Heading))
        var shots = 0
        val seen = mutableSetOf<String>()
        fun once(what: String) { if (seen.add(what)) snap("$name-now-${++shots}-$what") }
        // The first thing put off, then brought back by Undo: the same thing is up again.
        once("first")
        press(hasText("Skip").or(hasText("Later")))
        rule.onAllNodes(hasText("Skipped today").or(hasText("Later today"))).onFirst().assertExists()
        press(hasText("Undo"))
        var steps = 0
        while (steps++ < 120) {
            when {
                has(up("How do you feel right now?")) -> {
                    once("mood")
                    rule.onAllNodes(hasContentDescription(com.xtnl.app.core.CheckinLine.GRID_LABEL)).onFirst().performTouchInput { click(androidx.compose.ui.geometry.Offset(width * 0.7f, height * 0.3f)) }
                    settle(600)
                    once("mood-picked")
                    press(hasText("A little"))
                    once("mood-life")
                    press(hasText("Okay"))
                    once("mood-goal")
                    press(hasText("Stuck"))
                    check(!has(up("How do you feel right now?"))) { "the check-up is still up after its last answer" }
                    once("quote")
                    press(hasText("Another"))
                    press(hasText("Keep it"))
                    once("quote-kept")
                    press(hasText("Next"))
                }
                has(up("What do you weigh today?")) -> {
                    press(hasContentDescription("Lower by 0.1"))
                    once("weigh")
                    press(hasText("Save"))
                }
                has(hasText("Not yet")) -> { once("card-answer"); if (!whole) return; press(hasText(if (seen.add("a miss")) "Not yet" else "Got it")) }
                has(hasText("Show the answer")) -> { once("card"); press(hasText("Show the answer")) }
                has(hasText("Jupiter")) && !has(hasText("Next")) -> { once("choice"); press(hasText(if (seen.add("a wrong option")) "Mercury" else "Jupiter")); once("choice-wrong") }
                has(hasText("Next")) -> press(hasText("Next"))
                has(hasText("Open it")) -> { once("open-it"); press(hasText("Later")) }
                has(hasText("The rest is for later")) -> { once("waiting"); press(hasText("Not today")) }
                has(hasText("That's the list.").or(hasText("That's today."))) -> break
                has(hasText("Open the goal")) && "goal" !in seen -> once("goal")
                has(hasText("Done")) -> { once("task"); press(hasText("Done")); once("done") }
                else -> { snap("$name-now-lost"); error("nothing to press on the opening screen") }
            }
        }
        rule.onAllNodes(hasText("That's the list.").or(hasText("That's today."))).onFirst().assertExists()
        once("end")
        press(hasText("See all"))
        rule.onAllNodes(hasContentDescription("Review")).onFirst().assertExists()
        snap("$name-now-${++shots}-see-all")
    }

    protected fun moments(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.FULL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        rule.mainClock.autoAdvance = false
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            // No ripples: Robolectric plays a tap's platform ripple (a View animation) to its end at once, pushing the
            // looper's clock seconds past the frame clock (the demo's replies and the view models' holds would land early).
            CompositionLocalProvider(androidx.compose.material3.LocalRippleConfiguration provides null) {
                AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
            }
        }
        frames(3_000)
        snap("$name-m0-board")

        // 1. A tick at the ladder's root: the press, the stamp's peak and hold, the shock and streaks, the flood, the motes and their landing.
        tapRow(hasText("Gym legs"))
        film("$name-m1-tick", 16, 32, 48, 64, 80, 96, 128, 160, 240, 320, 400, 448, 496, 560, 720)
        frames(600)
        // 1b. Consecutive ticks climb the ladder; the third crosses a level: the character's level up on the header seal.
        tapRow(hasText("Call the dentist"))
        film("$name-m1b-tick-step1", 64, 160, 480)
        frames(300)
        tapRow(hasText("Lodge the tax return"))
        film("$name-m6b-level", 64, 300, 480, 560, 640, 720, 800, 880, 960, 1040, 1120, 1280, 1600)
        frames(1_500)
        // 1c. Undo: the mark undraws, the disc drains, the flood recedes.
        tapRow(hasText("Call the dentist"))
        film("$name-m1c-undo", 16, 64, 112, 160, 240)
        frames(1_200)
        tapRow(hasText("Call the dentist"))
        film("$name-m1d-tick-step3", 64, 160, 480)
        frames(2_000)

        // 11. A work item's Done: the check in the work hue, the row's flood and slide, the gap closing. The work rows sit
        // below the fold on both displays (the cover screen's one column, the main display's second pane).
        reveal(hasContentDescription("Done: Follow up on the contract"))
        frames(400)
        tap(hasContentDescription("Done: Follow up on the contract"))
        film("$name-m11-work", 16, 48, 64, 96, 150, 240, 300, 360, 420, 520, 700)
        frames(2_000)

        // 3, 4, 5, 6a. Review: the first card rises in; a right answer (and its card level); the next card slides in; a
        // combo; a miss and its retry flying to the queue's end; session complete.
        links.value = Uri.parse("xtnl://app/review")
        film("$name-m3-first-card", 200, 600, 900, 1_100, 1_400)
        frames(600)
        tap(hasText("Show the answer"))
        film("$name-m4-reveal", 16, 64, 160, 320)
        frames(400)
        tap(hasText("Got it"))
        film("$name-m3-next-card", 16, 60, 100, 140, 200, 280, 400)
        frames(600)
        repeat(2) {
            tap(hasText("Show the answer"))
            frames(600)
            tap(hasText("Got it"))
            if (it == 0) frames(800)
        }
        film("$name-m3-mcq-enter", 60, 130, 200, 300)
        frames(600)
        tap(hasText("Mercury"))
        frames(360)
        film("$name-m5-miss", 16, 60, 120, 160, 200, 260, 300, 360, 420, 540, 620)
        frames(1_000)
        tap(hasText("Next card"))
        film("$name-m5-exit-right", 40, 80, 120, 200)
        frames(800)
        tap(hasContentDescription("End session"))
        film("$name-m7-summary", 60, 160, 220, 300, 380, 460, 540, 620, 700, 800, 980, 1_200)
        frames(1_500)

        // 2. Board clear: the last two habits; the roll call, the banner inserted and stamped, its burst and sweep.
        tap(hasText("Back to Check"))
        frames(2_500)
        if (name == "front") {
            scrolling { rule.onAllNodes(hasScrollAction()).onFirst().performScrollToIndex(0) }
            frames(400)
        }
        // P23 and P24: the demo's deep-work task takes its minutes and its reading task its pages, through the sheet,
        // before the last two habits clear the board.
        tapRow(hasText("Write the thesis chapter"))
        frames(1_200)
        tap(hasText("90 min"))
        frames(200)
        tap(hasText("Done · 90 min"))
        frames(1_500)
        tapRow(hasText("Read the novel"))
        frames(1_200)
        tap(hasText("Done · 30 pages"))
        frames(1_500)
        tapRow(hasText("Read 20 pages"))
        frames(1_200)
        tapRow(hasText("Stretch"))
        film("$name-m2-clear", 300, 480, 560, 620, 660, 700, 760, 820, 900, 1_000, 1_100, 1_300, 1_500)
        frames(2_000)

        // 8, 9. A new idea: the filing's four stages, then the seal: stamp, contact, wind-up, flight, landing.
        links.value = Uri.parse("xtnl://app/idea")
        frames(1_500)
        typeIdea("Which gas do plants take in for photosynthesis?", "Carbon dioxide")
        tap(hasText("Create"))
        film("$name-m8-filing", 100, 300, 700, 1_000, 2_000, 2_300, 3_400, 4_300, 4_600, 4_900)
        // R: the answer's frame (the stage line says where it was filed); then the seal, its contact, wind-up and flight.
        until(hasText("Filed in", substring = true))
        film("$name-m9-created", 16, 60, 100, 140, 180, 220, 260, 300, 360, 440, 520, 600, 680, 760, 900, 1_200)
        frames(2_500)
        // 9b. The same idea again: folded into the one you have.
        typeIdea("Which gas do plants take in for photosynthesis?", "Carbon dioxide")
        tap(hasText("Create"))
        until(hasText("Folded into one you have"))
        film("$name-m9b-merged", 16, 100, 200, 260, 320, 400, 520)
        frames(2_000)
        // 9c. A twin of a card you have: nothing saved.
        typeIdea("What is the integral of 2x from 0 to 1?", "1")
        tap(hasText("Create"))
        until(hasText("Something close is already here"))
        film("$name-m9c-duplicate", 16, 80, 160, 240, 320, 400, 520)
        frames(2_000)
        hideKeyboard()

        // 10. A tab switch to the right (Check → More): the outgoing tab leaves left, the new one comes in, the pill stretches.
        links.value = Uri.parse("xtnl://app/check")
        frames(1_500)
        tap(hasContentDescription("More"))
        film("$name-m10-tab", 16, 40, 80, 120, 180, 260, 340)
    }

    /** Types an idea into the Short form's question and answer, then puts the keyboard away (as Create does on a device). */
    protected fun typeIdea(q: String, a: String) {
        val fields = rule.onAllNodes(hasSetTextAction())
        fields[0].performTextClearance()
        fields[0].performTextInput(q)
        fields[1].performTextClearance()
        fields[1].performTextInput(a)
        frames(200)
        hideKeyboard()
    }

    /**
     * Robolectric reports the IME as up once a field has had focus: dispatch insets with no IME, as a device does when
     * Create puts the keyboard away, so the bar (the seal's landing place) shows.
     */
    protected fun hideKeyboard() {
        rule.runOnUiThread {
            val insets = androidx.core.view.WindowInsetsCompat.Builder()
                .setVisible(androidx.core.view.WindowInsetsCompat.Type.ime(), false)
                .build()
                .toWindowInsets()
            val content = rule.activity.findViewById<android.view.ViewGroup>(android.R.id.content)
            if (insets != null) content.getChildAt(0)?.dispatchApplyWindowInsets(insets)
        }
        frames(300)
    }

    /** Advances frame by frame until a node matches [m] (at most [maxMs]). */
    protected fun until(m: SemanticsMatcher, maxMs: Long = 8_000) {
        var waited = 0L
        while (waited < maxMs && rule.onAllNodes(m).fetchSemanticsNodes().isEmpty()) {
            frames(16)
            waited += 16
        }
    }

    /** A scroll needs its frames to land: the clock runs on its own for it, then is held again. */
    protected fun scrolling(block: () -> Unit) {
        rule.mainClock.autoAdvance = true
        try { block() } finally { rule.mainClock.autoAdvance = false }
    }

    /** A tap on the first node matching [m], at the current frame. */
    protected fun tap(m: SemanticsMatcher) {
        rule.onAllNodes(m).onFirst().performClick()
    }

    /**
     * Health phase 2: a row the Check in row and the lift card above it can push below the fold (the cover screen,
     * tabletop's top half, the main display's second pane) is scrolled into view first, in whichever list holds it; a
     * row in view doesn't move. The clock is left as it was (running, or held for a film).
     */
    protected fun reveal(m: SemanticsMatcher) {
        val auto = rule.mainClock.autoAdvance
        rule.mainClock.autoAdvance = true
        try {
            val lists = rule.onAllNodes(hasScrollAction())
            for (i in 0 until lists.fetchSemanticsNodes().size) {
                if (runCatching { lists[i].performScrollToNode(m) }.isSuccess) break
            }
        } finally {
            rule.mainClock.autoAdvance = auto
        }
    }

    /** A row's tap, once it is in view ([reveal]). */
    protected fun tapRow(m: SemanticsMatcher) {
        reveal(m)
        tap(m)
    }

    /** Snaps the moment at each time (ms after the tap), advancing the clocks between them. */
    protected fun film(prefix: String, vararg at: Int) {
        var now = 0
        for (t in at) {
            frames((t - now).toLong().coerceAtLeast(1))
            now = t
            // No waitForIdle here: on Robolectric it runs the looper's pending tasks early, ahead of the frame clock.
            snap(prefix + "-" + t.toString().padStart(4, '0') + "ms", idle = false)
        }
    }

    /** Advances both clocks: the demo's delays (main looper) and Compose's frames (the test clock), 16 ms at a time. */
    protected fun frames(ms: Long) {
        var left = ms
        while (left > 0) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(16))
            rule.mainClock.advanceTimeBy(16)
            left -= 16
        }
        Thread.sleep(30)
        shadowOf(Looper.getMainLooper()).idle()
    }

    /** Check with demo data, scrolled until the Quest card is in view (whichever list holds it), then one PNG. */
    protected fun questCard(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val title = hasText("Trade for a living", substring = true)
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(title) } }.isSuccess) break
        }
        settle()
        snap("$name-quest-card")
    }

    /** Check with demo data, scrolled until the side quest's row is in view (whichever list holds it), then one PNG. */
    protected fun sideRow(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val row = hasContentDescription("20-minute walk, Side quest · expires", substring = true)
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(row) } }.isSuccess) break
        }
        settle()
        rule.onAllNodes(row).onFirst().assertExists()
        rule.onAllNodes(hasText("Side quest · expires", substring = true)).onFirst().assertExists()
        snap("$name-side-row")
    }

    /**
     * P7: Check with demo data, scrolled until the Yesterday section's power bill is in view (the cover screen's one column,
     * the main display's first pane), one PNG; a tap ticks it for yesterday (its line ends "· yesterday", with its Undo),
     * and a second PNG; Morning meds stays open there while today's is kept: one template, two rows.
     */
    protected fun yesterdaySection(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val bill = hasContentDescription("Pay the power bill")
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(bill) } }.isSuccess) break
        }
        settle()
        rule.onAllNodes(hasText("2 to record")).onFirst().assertExists()
        rule.onAllNodes(hasText("Anything you tick pays at the full rate", substring = true)).onFirst().assertExists()
        snap("$name-yesterday")
        rule.mainClock.autoAdvance = true
        rule.onAllNodes(bill).onFirst().performClick()
        settle()
        rule.onAllNodes(hasText("· yesterday", substring = true)).onFirst().assertExists()
        rule.onAllNodes(hasText("1 to record")).onFirst().assertExists()
        snap("$name-yesterday-ticked")
    }

    /** Check with demo data, scrolled until the calibration card is in view (whichever list holds it), then one PNG. */
    protected fun calibrationCard(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val card = hasContentDescription("This week, Week of", substring = true)
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(card) } }.isSuccess) break
        }
        settle()
        rule.onAllNodes(card).onFirst().assertExists()
        rule.onAllNodes(hasText("Move 20 min · Finish any 2 tasks")).onFirst().assertExists()
        // P32 review: where the choice is, never a prompt (a Keep on the web never reaches the phone).
        rule.onAllNodes(hasText("Accept and Keep are on the web.")).onFirst().assertExists()
        snap("$name-calibration")
    }

    /**
     * P22: Check with demo data (Duty on, two debts), scrolled until the Owed card is in view, then one PNG; Make up on
     * yesterday's Stretch (the card leaves, the line is said), and a second PNG with the debt left and its Accept the loss.
     * P22 review: the make-up's line carries its Undo; tapping it brings Stretch's card back (a last PNG).
     */
    protected fun owedCard(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val head = hasText(OwedLine.header(listOf(OwedItem("a", debt = 3.0), OwedItem("b", debt = 4.2))).removePrefix("${OwedLine.TITLE}: "))
        val lists = rule.onAllNodes(hasScrollAction())
        fun scrollTo(m: SemanticsMatcher) {
            for (i in 0 until lists.fetchSemanticsNodes().size) {
                if (runCatching { scrolling { lists[i].performScrollToNode(m) } }.isSuccess) break
            }
            settle()
        }
        scrollTo(hasText(OwedLine.ACCEPT))
        rule.onAllNodes(head).onFirst().assertExists()
        rule.onAllNodes(hasText(OwedLine.ACCEPT)).onFirst().assertExists()
        snap("$name-owed-card")
        // Yesterday's Stretch, the second card: its Make up and its minimum, in view before the tap.
        val makeUp = hasText("Make up · ≈ 1.9")
        scrollTo(hasText("Minimum: 1 stretch"))
        snap("$name-owed-card-stretch")
        // scrolling() leaves the test clock held; the make-up's answer and its recomposition need it running again.
        rule.mainClock.autoAdvance = true
        rule.onAllNodes(makeUp).onFirst().performClick()
        settle()
        snap("$name-owed-card-made-up")
        rule.onAllNodes(hasText("Stretch · Yesterday")).assertCountEquals(0)
        rule.onAllNodes(hasText(OwedLine.ACCEPT)).onFirst().assertExists()
        rule.onAllNodes(hasText(OwedLine.UNDO_LABEL)).onFirst().assertExists()
        rule.onAllNodes(hasText(OwedLine.UNDO_LABEL)).onFirst().performClick()
        settle()
        rule.onAllNodes(hasText("Stretch · Yesterday")).onFirst().assertExists()
        snap("$name-owed-card-undone")
    }

    /** More › Attributes (P1's Status screen; titled so since P2) with demo data, opened by its deep link: one PNG at the top, one scrolled to its end (one column), then More's list after Back. */
    protected fun status(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/status"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        snap("$name-status")
        // P2 (D6): the screen is titled Attributes. Asked before the scroll: with P4's targets the list is long enough
        // that its header leaves the composition at the end.
        rule.onAllNodes(hasText(StatusLine.TITLE)).onFirst().assertExists()
        // P4: the avatar targets sit under their rows (the demo's weight goal under Vitality).
        rule.onAllNodes(hasText("Weight 82.4 → 75 kg", substring = true)).onFirst().assertExists()
        // P5: each row counts its skills (the demo's Strength and Walking under Vitality).
        rule.onAllNodes(hasText("2 skills")).onFirst().assertExists()
        val end = hasText("How these read", substring = true, ignoreCase = true)
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(end) } }.isSuccess) break
        }
        settle()
        // P5: the Skills card sits before the note, by hours (Writing first), in the web's words.
        rule.onAllNodes(hasText(StatusLine.SKILLS_ASIDE)).onFirst().assertExists()
        rule.onAllNodes(hasText("≈ 142 h (task estimates, not timed)")).onFirst().assertExists()
        snap("$name-status-end")
        // Back lands on More's list, whose row says the same word (P2). The header and its Back are at the top, which
        // P4's longer list scrolls out of the composition on one column: scroll back up first, as a thumb would.
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToIndex(0) } }.isSuccess) break
        }
        // The scroll above left the frame clock held (scrolling's finally); let it run so the Back lands.
        rule.mainClock.autoAdvance = true
        tap(hasContentDescription("Back"))
        settle()
        rule.onAllNodes(hasText("Open full app")).onFirst().assertExists()
        rule.onAllNodes(hasText(StatusLine.TITLE)).onFirst().assertExists()
        snap("$name-more")
    }

    /**
     * More › Mall (P18) with demo data, opened by its deep link: empty at first (D30: no starter rewards), then two
     * rewards listed through the form (a semantics action each, wherever the field sits), then a refusal in the server's
     * words. One PNG empty, one with the rewards in view, one with the refusal. P19: then Film night bought (Buy, then
     * Confirm · 60 cr), the purchase listed with its Undo, and one PNG of it.
     */
    protected fun mall(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/mall"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        rule.onAllNodes(hasText(MallLine.TITLE)).onFirst().assertExists()
        rule.onAllNodes(hasText(MallLine.EMPTY)).onFirst().assertExists()
        snap("$name-mall-empty")
        fun list(title: String, price: String, note: String = "", category: String? = null) {
            val fields = rule.onAllNodes(hasSetTextAction())
            fields[0].performTextReplacement(title)
            category?.let { rule.onAllNodes(hasText(it)).onFirst().performSemanticsAction(SemanticsActions.OnClick) }
            fields[1].performTextReplacement(price)
            if (note.isNotEmpty()) fields[2].performTextReplacement(note)
            settle(400)
            rule.onAllNodes(hasText(MallLine.ADD_BUTTON)).onFirst().performSemanticsAction(SemanticsActions.OnClick)
            settle()
        }
        list("Takeaway night", "120", "From the Thai place")
        list("Film night", "60", category = "Screen time")
        rule.onAllNodes(hasText("Film night listed at 60 cr.")).onFirst().assertExists()
        val first = hasText("Takeaway night")
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(first) } }.isSuccess) break
        }
        rule.mainClock.autoAdvance = true
        settle()
        rule.onAllNodes(hasText("≈ 3 good days", substring = true)).onFirst().assertExists()
        snap("$name-mall-listed")
        // A rest day stays free: the server's refusal, in its own words, under the form.
        list("Rest day", "50")
        rule.onAllNodes(hasText("Sleep, naps and rest days stay free: the Mall never prices them.")).onFirst().assertExists()
        val refusal = hasText("Sleep, naps and rest days stay free", substring = true)
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(refusal) } }.isSuccess) break
        }
        rule.mainClock.autoAdvance = true
        settle()
        snap("$name-mall-refused")
        // P19: Buy, then Confirm, on Film night (185 cr covers its 60); the purchase lands with its Undo.
        val buy = hasContentDescription("Buy Film night for 60 cr")
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(buy) } }.isSuccess) break
        }
        rule.onAllNodes(buy).onFirst().performSemanticsAction(SemanticsActions.OnClick)
        settle(400)
        rule.onAllNodes(hasContentDescription("Confirm · 60 cr: buy Film night")).onFirst().performSemanticsAction(SemanticsActions.OnClick)
        settle()
        // The wallet's line (the lazy list composes only what is in view, so scroll to each before asserting it).
        fun scrollTo(m: SemanticsMatcher) {
            for (i in 0 until lists.fetchSemanticsNodes().size) {
                if (runCatching { scrolling { lists[i].performScrollToNode(m) } }.isSuccess) break
            }
        }
        val boughtLine = hasText("Film night bought for 60 cr · 125 cr left.")
        scrollTo(boughtLine)
        rule.onAllNodes(boughtLine).onFirst().assertExists()
        val undo = hasContentDescription("Undo the purchase of Film night")
        scrollTo(undo)
        rule.onAllNodes(undo).onFirst().assertExists()
        // The whole Purchases card in view (on the main display it heads the second pane).
        // ("Purchases" alone is also a category chip in the Add form: the card's own aside is unique.)
        scrollTo(hasText("undo within 10 min"))
        rule.mainClock.autoAdvance = true
        settle()
        snap("$name-mall-bought")
        // The review of 2026-10-24: undone, the purchase's price is struck through and read as undone, never "+60 cr".
        rule.onAllNodes(undo).onFirst().performSemanticsAction(SemanticsActions.OnClick)
        settle()
        val undone = hasContentDescription("Film night. 60 cr, undone.", substring = true)
        scrollTo(undone)
        rule.onAllNodes(undone).onFirst().assertExists()
        rule.onAllNodes(hasText("+60 cr")).assertCountEquals(0)
        scrollTo(hasText("undo within 10 min"))
        settle()
        snap("$name-mall-undone")
    }

    /**
     * Review fatigue (P30) with demo data, as a server with it switched on: the demo at its 199th answer of the day, so the
     * run's first answer is the 200th, which applies Fatigued once (after it is paid). Ending the run and starting another
     * reads the queue again, whose `fatigued` the runner says under its bar; that run ended before an answer, the Review
     * tab's Start panel says it with its note, from /check's review.fatigued.
     */
    protected fun places(name: String, theme: ThemeChoice = ThemeChoice.NIGHT) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setTheme(theme)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/places"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent { AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {}) }
        settle()
        fun has(m: SemanticsMatcher) = rule.onAllNodes(m).fetchSemanticsNodes().isNotEmpty()
        fun press(m: SemanticsMatcher) { rule.onAllNodes(m).onFirst().performSemanticsAction(SemanticsActions.OnClick); settle(1_500) }
        fun field(label: String) = rule.onAllNodes(hasSetTextAction().and(hasContentDescription(label))).onFirst()
        rule.onAllNodes(hasContentDescription("Bald Rock Lookout", substring = true)).onFirst().assertExists()
        snap("$name-places-1-list")
        press(hasText("Scenery"))
        check(!has(hasContentDescription("Café Lumen", substring = true))) { "the Scenery filter still lists a restaurant" }
        snap("$name-places-2-scenery")
        press(hasContentDescription("Bald Rock Lookout", substring = true))
        rule.onAllNodes(hasContentDescription("View: Excellent, 5 of 5")).onFirst().assertExists()
        snap("$name-places-3-visit")
        press(hasContentDescription("Make it a favourite"))
        rule.onAllNodes(hasContentDescription("Favourite. Tap to take it off")).onFirst().assertExists()
        press(hasText("Edit"))
        rule.onAllNodes(hasText("Edit visit")).onFirst().assertExists()
        field("Comment").performTextReplacement("Cold before the sun. Bring gloves.")
        settle(400)
        // Back on a changed edit asks; the changes are saved instead.
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        settle(800)
        press(hasText("Keep editing"))
        if (has(hasContentDescription("Bald Rock Lookout", substring = true))) {
            // The list is beside the form: another place asks too, and nothing is lost.
            press(hasText("Scenery"))
            press(hasContentDescription("Café Lumen", substring = true))
            press(hasText("Keep editing"))
            press(hasText("Scenery"))
        }
        press(hasText("Save changes"))
        rule.onAllNodes(hasText("Cold before the sun. Bring gloves.")).onFirst().assertExists()
        press(hasText("Delete"))
        snap("$name-places-4-delete")
        press(hasText("Keep it"))
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        settle()
        press(hasText("Scenery"))
        press(hasText(com.xtnl.app.core.PlaceLine.CHECK_IN))
        snap("$name-places-5-form")
        // Save with no name says so and goes nowhere.
        press(hasText("Save check-in"))
        rule.onAllNodes(hasText(com.xtnl.app.core.PlaceLine.NAME_NEEDED)).onFirst().assertExists()
        // A known place brings its kind; its stars, a tag still in its line, then Back: all of it is there next time.
        field("Place").performTextReplacement("bald rock")
        settle(400)
        press(hasText("Bald Rock Lookout").and(androidx.compose.ui.test.hasClickAction()))
        press(hasContentDescription("View: 5 of 5, Excellent"))
        press(hasContentDescription("Getting there: 2 of 5, Fair"))
        field("Add a tag").performTextReplacement("windy")
        settle(400)
        snap("$name-places-6-filled")
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        settle()
        press(hasText(com.xtnl.app.core.PlaceLine.CHECK_IN))
        rule.onAllNodes(hasText(com.xtnl.app.core.PlaceLine.DRAFT_BACK)).onFirst().assertExists()
        rule.onAllNodes(hasText("Save check-in")).onFirst().performScrollTo()
        settle(400)
        snap("$name-places-7-back-again")
        // A photo of an earlier visit waits on the phone: the list and the visit say so, and Back keeps it.
        val app = ApplicationProvider.getApplicationContext<XtnlApp>()
        val waiting = com.xtnl.app.data.PlaceDraft(clientId = "w", id = "pv-2", placeName = "Bald Rock Lookout", visitedLocal = "2026-10-17T06:10", savedId = "pv-2", base = 3, photos = listOf(com.xtnl.app.data.DraftPhoto("w1", ord = 3)))
        java.io.File(app.filesDir, "places").apply { mkdirs() }.resolve("sent-" + Integer.toHexString(graph.source.hashCode()) + "-pv-2.json")
            .writeText("{\"draft\":" + com.xtnl.app.data.Net.json.encodeToString(com.xtnl.app.data.PlaceDraft.serializer(), waiting) + "}")
        press(hasText("Save check-in"))
        rule.onAllNodes(hasText("#windy")).onFirst().assertExists()
        rule.onAllNodes(hasContentDescription("Getting there: Fair, 2 of 5")).onFirst().assertExists()
        rule.onAllNodes(hasText("Other visits")).onFirst().assertExists()
        snap("$name-places-8-saved")
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        settle()
        rule.onAllNodes(hasContentDescription("2 visits", substring = true)).onFirst().assertExists()
        snap("$name-places-9-list")
        press(hasText("Send it"))
        rule.onAllNodes(hasText("Send it again")).onFirst().assertExists()
        snap("$name-places-10-waiting")
        rule.runOnUiThread { rule.activity.onBackPressedDispatcher.onBackPressed() }
        settle()
        rule.onAllNodes(hasText(com.xtnl.app.core.PlaceLine.waiting(1), substring = true)).onFirst().assertExists()
    }

    protected fun fatigue(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        (graph.api as com.xtnl.app.data.DemoApi).seedAnswersToday(com.xtnl.app.data.DEMO_FATIGUE_ANSWERS - 1)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        links.value = Uri.parse("xtnl://app/review")
        settle()
        rule.onAllNodes(hasContentDescription("Fatigued until", substring = true)).assertCountEquals(0)
        tap(hasText("Show the answer"))
        settle(600)
        tap(hasText("Got it"))
        // Past its Undo time: the demo has it.
        settle(6_000)
        tap(hasContentDescription("End session"))
        settle()
        tap(hasText("Review more"))
        settle()
        // The line is one TalkBack node (its words are its description).
        rule.onAllNodes(hasContentDescription("Fatigued until", substring = true)).onFirst().assertExists()
        snap("$name-fatigue-1-runner")
        // Ended before an answer, the run leaves nothing to sum up: the Review tab's Start panel, on /check's figures.
        tap(hasContentDescription("End session"))
        settle()
        rule.onAllNodes(hasContentDescription(com.xtnl.app.core.FatigueLine.NOTE, substring = true)).onFirst().assertExists()
        snap("$name-fatigue-2-start")
    }

    protected fun walk(name: String, hinge: Hinge? = null, reviewToo: Boolean = true) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        // The test host has an action bar; the app's window doesn't.
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts(hinge = hinge)), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        snap("$name-1-check")
        // P21: the Rest tokens chip is on the check's header, on every display.
        rule.onAllNodes(hasText(RestTokenLine.chip(2))).onFirst().assertExists()
        reveal(hasText("Call the dentist"))
        rule.onAllNodes(hasText("Call the dentist")).onFirst().performClick()
        settle(1_200)
        snap("$name-1b-check-ticked")

        links.value = Uri.parse("xtnl://app/log?section=task")
        settle()
        rule.onAllNodes(hasSetTextAction()).onFirst().performTextInput("gym legs 60m every mon,thu !")
        settle(200)
        snap("$name-2-log-typing")
        rule.onAllNodesWithContentDescription("Send").onFirst().performClick()
        settle()
        snap("$name-3-log-sent")

        links.value = Uri.parse("xtnl://app/idea")
        settle()
        snap("$name-4-new-idea")

        if (reviewToo) {
            links.value = Uri.parse("xtnl://app/review")
            settle()
            snap("$name-5-review-card")
            rule.onAllNodes(hasText("Show the answer")).onFirst().performClick()
            settle(800)
            rule.onAllNodes(hasText("ATP", substring = true)).onFirst().assertExists()
            snap("$name-6-review-answer")
            rule.onAllNodes(hasText("Got it")).onFirst().performClick()
            settle(800)
            snap("$name-6b-review-next")
            // Undo brings the card back with its answer up.
            rule.onAllNodes(hasText("Undo")).onFirst().performClick()
            settle(600)
            rule.onAllNodes(hasText("Not yet")).onFirst().performClick()
            settle(800)
            rule.onAllNodes(hasText("Type my answer")).onFirst().performClick()
            settle(400)
            rule.onAllNodes(hasSetTextAction()).onFirst().performTextInput("Canberra, Sydney")
            settle(400)
            snap("$name-6c-review-typed")
            rule.onAllNodes(hasText("Show the answer")).onFirst().performClick()
            settle(600)
            rule.onAllNodes(hasText("You typed: Canberra, Sydney")).onFirst().assertExists()
        }

        links.value = Uri.parse("xtnl://app/settings")
        settle()
        snap("$name-7-settings")
        // P12 (D37): Settings › Notifications, the week audit's Sunday reminder.
        rule.onAllNodes(hasScrollAction()).onFirst().performScrollToNode(hasText("Demo data: a made-up day", substring = true))
        settle(800)
        snap("$name-7b-settings-notifications")
    }

    /**
     * Settings › Health Connect (P27) with demo data: the section off (its line says nothing is read), then the toggle
     * flipped, which shows the rationale before Health Connect is asked (the sync stays off until it allows the reads).
     */
    protected fun health(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/settings"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        val toggle = hasText(HealthLine.TOGGLE)
        val lists = rule.onAllNodes(hasScrollAction())
        fun scrollTo(m: SemanticsMatcher) {
            for (i in 0 until lists.fetchSemanticsNodes().size) {
                if (runCatching { scrolling { lists[i].performScrollToNode(m) } }.isSuccess) break
            }
        }
        // The section sits above Data, the last one: scrolled to Data's line, the whole of it is in view.
        val end = hasText("Demo data: a made-up day", substring = true)
        scrollTo(end)
        settle(800)
        rule.onAllNodes(hasText("Off: nothing is read from Health Connect.")).onFirst().assertExists()
        snap("$name-health-off")
        rule.mainClock.autoAdvance = true
        tap(toggle)
        settle(800)
        // With Health Connect there, the rationale shows before anything is asked; without it, the line says so. Either
        // way the sync is still off (it starts only once Health Connect allows the reads).
        check(!graph.settings.state.value.healthSync) { "the toggle alone must not turn the sync on" }
        val rationale = runCatching { rule.onAllNodes(hasText("What happens with it")).onFirst().assertExists() }.isSuccess
        scrollTo(if (rationale) hasText("Not now") else end)
        settle(800)
        snap("$name-health-${if (rationale) "rationale-in-settings" else "unavailable"}")
    }

    /**
     * The minutes sheet with demo data (P7, P23, P24): a long press on a chore (its chips and its minimum only), a tap on
     * the deep-work task (chips across its estimate, "No timer yet", Start timer, Done held at "Pick the minutes"), its
     * timer started, its 90 picked over the timer, then the reading task (page chips, the target picked: "Done · 30
     * pages"). Each sheet is ticked with its Done, which closes it. The sheet is its own window: [snapAll] draws it.
     */
    protected fun minutesSheet(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        reveal(hasText("Call the dentist"))
        rule.onAllNodes(hasText("Call the dentist")).onFirst().performTouchInput { longClick() }
        settle(1_200)
        rule.onAllNodes(hasText("Done · ~10 min")).onFirst().assertExists()
        snapAll("$name-sheet-1-chore")
        tap(hasText("Done · ~10 min"))
        settle(1_200)

        tapRow(hasText("Write the thesis chapter"))
        settle(1_200)
        rule.onAllNodes(hasText("Pick the minutes")).onFirst().assertExists()
        rule.onAllNodes(hasText("180 min")).onFirst().assertExists()
        snapAll("$name-sheet-2-proof")
        tap(hasText("Start timer"))
        settle(1_200)
        snapAll("$name-sheet-3-timer")
        tap(hasText("90 min"))
        settle(400)
        rule.onAllNodes(hasText("Done · 90 min")).onFirst().assertExists()
        snapAll("$name-sheet-4-picked")
        tap(hasText("Done · 90 min"))
        settle(1_200)

        // The cover screen's list holds the habits below the fold: scrolled to the reading task first.
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            // The clock runs on its own in this walk already (scrolling would hold it afterwards).
            if (runCatching { lists[i].performScrollToNode(hasText("Read the novel")) }.isSuccess) break
        }
        settle(800)
        tap(hasText("Read the novel"))
        settle(1_200)
        rule.onAllNodes(hasText("Done · 30 pages")).onFirst().assertExists()
        snapAll("$name-sheet-5-pages")
        tap(hasText("Done · 30 pages"))
        settle(1_200)
        snap("$name-sheet-6-board")
    }

    protected fun checkin(name: String, cover: Boolean, minCellDp: Float = 49f) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        // The row under the header: "Check in", no count and no value.
        rule.onAllNodes(hasText(com.xtnl.app.core.CheckinLine.TITLE)).onFirst().assertExists()
        snap("$name-check-row")

        links.value = Uri.parse("xtnl://app/checkin?via=tile")
        settle()
        val grid = hasContentDescription(com.xtnl.app.core.CheckinLine.GRID_LABEL)
        rule.onAllNodes(grid).onFirst().assertExists()
        // §Safety: always visible, with no scrolling, however short the window (it is pinned under the scroll).
        rule.onAllNodes(hasText(com.xtnl.app.core.CheckinLine.SAFETY_FOOTER)).onFirst().assertIsDisplayed()
        rule.onAllNodes(hasText(com.xtnl.app.core.CheckinLine.STRESS_QUESTION)).onFirst().assertExists()
        // One control, its cells at least 49 dp (the cover screen's 475 dp less its margins; 40 dp, the floor, in a short window).
        val density = ApplicationProvider.getApplicationContext<XtnlApp>().resources.displayMetrics.density
        val side = rule.onAllNodes(grid).onFirst().fetchSemanticsNode().boundsInRoot.width / density
        check(side / com.xtnl.app.core.CheckinLine.STEPS >= minCellDp) { "a grid cell is ${side / com.xtnl.app.core.CheckinLine.STEPS} dp" }
        snapAll("$name-checkin-1-sheet")

        // Tap 1: the bottom right, calm and content.
        // By the grid's whole size: in a short window the scroll clips its bottom, and the input's width and height are
        // the visible part's only.
        val full = rule.onAllNodes(grid).onFirst().fetchSemanticsNode().size
        rule.onAllNodes(grid).onFirst().performTouchInput { click(androidx.compose.ui.geometry.Offset(full.width * 0.8f, full.height * 0.8f)) }
        settle(800)
        rule.onAllNodes(SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.StateDescription, "Pleasantness +3, energy −3 · Calm, content")).onFirst().assertExists()
        rule.onAllNodes(hasText(com.xtnl.app.core.CheckinLine.SAFETY_FOOTER)).onFirst().assertIsDisplayed()
        snapAll("$name-checkin-2-picked")

        // Tap 2: a stress level saves; the sheet closes and the receipt shows with its Undo. In a short window the stress
        // row is under the fold, as for the user: scrolled to first (a row in view doesn't move), Lifeline still on screen.
        rule.mainClock.autoAdvance = true
        rule.onAllNodes(hasText("A little")).onFirst().performScrollTo()
        settle(400)
        rule.onAllNodes(hasText(com.xtnl.app.core.CheckinLine.SAFETY_FOOTER)).onFirst().assertIsDisplayed()
        if (minCellDp < 49f) snapAll("$name-checkin-2b-scrolled")
        tap(hasText("A little"))
        settle(1_200)
        rule.onAllNodes(hasText("Logged ", substring = true)).onFirst().assertExists()
        val words = rule.onAllNodes(hasText("Calm, content", substring = true)).fetchSemanticsNodes().size
        // D2: the cover screen (visible on a closed phone) shows the time alone; the main display adds the grid's words.
        check(if (cover) words == 0 else words > 0) { "the receipt's words on the ${if (cover) "cover" else "main"} display: $words" }
        snap("$name-checkin-3-logged")
        tap(hasText("Undo"))
        settle(1_200)
        rule.onAllNodes(hasText("Check-in taken back.")).onFirst().assertExists()
        snap("$name-checkin-4-undone")
    }

    protected fun liftCard(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        graph.settings.setDemo(true)
        graph.settings.setMotion(MotionChoice.STILL)
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check")), {}, WebHolder(), {})
        }
        settle()
        val first = hasContentDescription("Done: Bench press 60 kg × 8")
        val lists = rule.onAllNodes(hasScrollAction())
        fun scrollTo(m: SemanticsMatcher) {
            for (i in 0 until lists.fetchSemanticsNodes().size) {
                if (runCatching { scrolling { lists[i].performScrollToNode(m) } }.isSuccess) break
            }
        }
        scrollTo(first)
        settle(800)
        rule.onAllNodes(hasText("Next: Bench press 60 kg × 8")).onFirst().assertExists()
        rule.onAllNodes(hasText("Set 2 · last 60 × 8")).onFirst().assertExists()
        snap("$name-lift-1-card")

        // The ✓: the set as the last lift had it, then the rest the server gives under its line.
        rule.mainClock.autoAdvance = true
        tap(first)
        settle(1_200)
        rule.onAllNodes(hasText("Bench press: logged 60 kg × 8.")).onFirst().assertExists()
        rule.onAllNodes(hasText("Rest ", substring = true)).onFirst().assertExists()
        rule.onAllNodes(hasText("Set 3 · last 60 × 8")).onFirst().assertExists()
        snap("$name-lift-2-rest")

        // Two more: the third copies 60 × 8, the fourth is the last lift's 72.5 × 5, a big jump the web answers.
        tap(first)
        settle(1_200)
        tap(hasContentDescription("Done: Bench press 72.5 kg × 5"))
        settle(1_200)
        val jump = hasText("Big jump: 72.5 kg (best 60)", substring = true)
        scrollTo(hasText(com.xtnl.app.core.SetLine.OPEN_WEB))
        settle(800)
        rule.onAllNodes(jump).onFirst().assertExists()
        rule.onAllNodes(hasText("Next: Overhead press 40 kg × 8")).onFirst().assertExists()
        snap("$name-lift-3-jump")
    }

    /**
     * Every window on screen, bottom first (the activity, then a sheet or a dialog over it), drawn into one PNG: a
     * ModalBottomSheet is its own window, which [snap] (the activity's view tree alone) would leave out.
     */
    protected fun offlineQueue(name: String) {
        val graph = ApplicationProvider.getApplicationContext<XtnlApp>().graph
        // Never a real server: a local port that refuses at once, so every read and send here is offline.
        val server = "http://localhost:9"
        graph.settings.setDemo(false)
        graph.settings.setServer(server)
        graph.settings.setMotion(MotionChoice.STILL)
        val data = kotlinx.coroutines.runBlocking { (com.xtnl.app.data.DemoApi().check() as com.xtnl.app.data.Outcome.Ok).value }
        kotlinx.coroutines.runBlocking { graph.cache.write(server, data, System.currentTimeMillis() - 25 * 60_000) }
        val day = data.day!!
        val yesterday = java.time.LocalDate.parse(day).minusDays(1).toString()
        graph.sendQueue.restore(
            com.xtnl.app.data.QueueFile(
                items = listOf(
                    com.xtnl.app.data.QueuedWrite.tick("shot-1", server, day, "Gym legs", "t-gym"),
                    com.xtnl.app.data.QueuedWrite.log("shot-2", server, day, "call the plumber fri", "task"),
                ),
                notSent = listOf(
                    com.xtnl.app.data.NotSent(com.xtnl.app.data.QueuedWrite.tick("shot-3", server, yesterday, "Stretch", "t-stretch"), "That task no longer exists."),
                    com.xtnl.app.data.NotSent(com.xtnl.app.data.QueuedWrite.log("shot-4", server, yesterday, "buy milk", "task"), com.xtnl.app.core.SendLine.keptBack(yesterday), keptBack = true),
                ),
            ),
        )
        val links = MutableStateFlow<Uri?>(Uri.parse("xtnl://app/check"))
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            AppRoot(graph, MutableStateFlow(WindowFacts()), links, { links.value = null }, WebHolder(), {})
        }
        settle()
        rule.onAllNodes(hasText("2 waiting to send")).onFirst().assertExists()
        rule.onAllNodes(hasText(com.xtnl.app.core.SendLine.NOT_SENT_TITLE)).onFirst().assertExists()
        rule.onAllNodes(hasText(com.xtnl.app.core.SendLine.SEND_FOR_TODAY)).onFirst().assertExists()
        snap("$name-offline-queue")
        // The rows below: Gym legs ticked, "Waiting to send" on its own line.
        val gym = hasContentDescription("Gym legs")
        val lists = rule.onAllNodes(hasScrollAction())
        for (i in 0 until lists.fetchSemanticsNodes().size) {
            if (runCatching { scrolling { lists[i].performScrollToNode(gym) } }.isSuccess) break
        }
        settle()
        snap("$name-offline-queue-rows")
        // Log: a line sent with no answer (the address refuses) waits on the phone, its entry says so.
        rule.mainClock.autoAdvance = true
        links.value = Uri.parse("xtnl://app/log?section=task")
        settle()
        rule.onAllNodes(hasSetTextAction()).onFirst().performTextInput("water the plants")
        settle(200)
        rule.onAllNodesWithContentDescription("Send").onFirst().performClick()
        settle()
        rule.onAllNodes(hasText(com.xtnl.app.core.SendLine.WAITING)).onFirst().assertExists()
        rule.onAllNodes(hasText("2 waiting to send")).onFirst().assertExists()
        snap("$name-offline-log")
    }

    @OptIn(androidx.glance.appwidget.ExperimentalGlanceRemoteViewsApi::class)
    protected fun widget(name: String) {
        val ctx = ApplicationProvider.getApplicationContext<XtnlApp>()
        val data = kotlinx.coroutines.runBlocking { (com.xtnl.app.data.DemoApi().check() as com.xtnl.app.data.Outcome.Ok).value }
        val now = java.time.Instant.now()
        // A tick waiting and a line not sent (P8): the title band's note, which a narrow widget must never cut.
        val queue = com.xtnl.app.data.QueueState(
            items = listOf(com.xtnl.app.data.QueuedWrite.tick("w-1", "demo", data.day!!, "Stretch", "t-stretch")),
            notSent = listOf(com.xtnl.app.data.NotSent(com.xtnl.app.data.QueuedWrite.tick("w-2", "demo", data.day!!, "Floss", "t-floss"), "That task no longer exists.")),
        )
        val view = com.xtnl.app.core.WidgetRows.of(data, queue, now, demo = true)
        val sizes = listOf(
            "4x2" to androidx.compose.ui.unit.DpSize(440.dp, 200.dp), "4x3" to androidx.compose.ui.unit.DpSize(440.dp, 290.dp),
            "3x2" to androidx.compose.ui.unit.DpSize(300.dp, 200.dp), "2x2" to androidx.compose.ui.unit.DpSize(180.dp, 200.dp),
        )
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        for ((label, size) in sizes) {
            val rv = kotlinx.coroutines.runBlocking {
                androidx.glance.appwidget.GlanceRemoteViews().compose(ctx, size) { com.xtnl.app.widget.WidgetBody(ctx, view) }.remoteViews
            }
            val density = ctx.resources.displayMetrics.density
            rule.runOnUiThread {
                val host = android.widget.FrameLayout(rule.activity).apply { setBackgroundColor(0xFF050609.toInt()) }
                val w = (size.width.value * density).toInt()
                val h = (size.height.value * density).toInt()
                val v = rv.apply(rule.activity, host)
                host.addView(v, android.widget.FrameLayout.LayoutParams(w, h).apply { setMargins((16 * density).toInt(), (24 * density).toInt(), 0, 0) })
                rule.activity.setContentView(host)
            }
            settle(800)
            // The note comes first and is never cut: "1 not sent" fits its line whole at every size.
            rule.runOnUiThread {
                val texts = mutableListOf<android.widget.TextView>()
                fun walk(x: android.view.View) {
                    if (x is android.widget.TextView) texts += x
                    if (x is android.view.ViewGroup) for (i in 0 until x.childCount) walk(x.getChildAt(i))
                }
                walk(rule.activity.window.decorView)
                val sub = texts.firstOrNull { it.text.contains("not sent") } ?: error("no sub line at $label")
                val text = sub.text.toString()
                val end = text.indexOf("1 not sent") + "1 not sent".length
                val room = sub.width - sub.totalPaddingLeft - sub.totalPaddingRight
                check(text.startsWith("1 not sent") && sub.paint.measureText(text, 0, end) <= room) { "the sub line at $label: '$text' in $room px" }
            }
            snap("$name-widget-$label")
        }
    }

    protected fun snapAll(name: String) {
        rule.waitForIdle()
        val decor = rule.activity.window.decorView.rootView
        val views: List<android.view.View> = runCatching {
            val wmg = Class.forName("android.view.WindowManagerGlobal")
            val g = wmg.getMethod("getInstance").invoke(null)
            val f = wmg.getDeclaredField("mViews").apply { isAccessible = true }
            @Suppress("UNCHECKED_CAST")
            (f.get(g) as List<android.view.View>).toList()
        }.getOrDefault(listOf(decor)).filter { it.isShown && it.width > 0 && it.height > 0 }
        val bmp = Bitmap.createBitmap(decor.width, decor.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val origin = IntArray(2).also { decor.getLocationOnScreen(it) }
        for (v in views.ifEmpty { listOf(decor) }) {
            val at = IntArray(2).also { v.getLocationOnScreen(it) }
            canvas.save()
            canvas.translate((at[0] - origin[0]).toFloat(), (at[1] - origin[1]).toFloat())
            var tries = 0
            while (true) {
                try {
                    v.draw(canvas)
                    break
                } catch (e: IllegalArgumentException) {
                    if (++tries > 40) throw e
                    frames(16)
                }
            }
            canvas.restore()
        }
        FileOutputStream(File(dir, "$name.png")).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    protected fun healthRationale(name: String) {
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            XtnlTheme(resolveColors(ThemeChoice.NIGHT)) {
                Box(Modifier.fillMaxSize().background(X.c.page).verticalScroll(rememberScrollState()), contentAlignment = Alignment.TopCenter) {
                    HealthRationale(onContinue = null, onClose = {}, modifier = Modifier.widthIn(max = 560.dp).padding(horizontal = 16.dp, vertical = 24.dp), closeLabel = "Close")
                }
            }
        }
        settle(800)
        rule.onAllNodes(hasText(HealthLine.RATIONALE_TITLE)).onFirst().assertExists()
        snap("$name-health-rationale")
    }

    /** Lets the demo's delays, the cache's IO thread and recomposition all run. */
    protected fun settle(ms: Long = 3_200) {
        var left = ms
        while (left > 0) {
            Thread.sleep(20)
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(200))
            rule.waitForIdle()
            left -= 200
        }
    }

    /**
     * Draws the window's view tree into a bitmap (PixelCopy needs a real display; this doesn't). A list item fading in
     * or out draws through a RenderNode, which a software canvas refuses (and Robolectric can't render): that frame
     * is taken a few frames later instead, once the fade has gone.
     */
    protected fun snap(name: String, idle: Boolean = true) {
        if (idle) rule.waitForIdle()
        val v = rule.activity.window.decorView.rootView
        var bmp: Bitmap? = null
        var tries = 0
        while (bmp == null) {
            try {
                bmp = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888).also { v.draw(Canvas(it)) }
            } catch (e: IllegalArgumentException) {
                if (++tries > 40) throw e
                frames(16)
            }
        }
        FileOutputStream(File(dir, "$name.png")).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
class ScreensTest : ScreensKit() {
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun frontDisplay() = walk("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun mainUpright() = walk("main")

    @Test @Config(qualifiers = "w932dp-h704dp-420dpi")
    fun mainSideways() = walk("sideways", reviewToo = false)

    /** P15: the Quest card (the main quest, this week's sprint, Today's three) on the front display's one column. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun questCardFront() = questCard("front")

    /** P15: the Quest card in the main display's second pane. */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun questCardMain() = questCard("main")

    /** P31: the demo's side quest row (its glyph and "Side quest · expires …" in ink) on the cover screen and the main display. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun sideRowFront() = sideRow("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun sideRowMain() = sideRow("main")

    /** P7: the Yesterday section (Morning meds and the power bill) on the cover screen and the main display, before and after a tick for yesterday. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun yesterdayFront() = yesterdaySection("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun yesterdayMain() = yesterdaySection("main")

    /** P32: the demo's calibration card (this week's sizes, the capacity on offer, Floss eased) on the cover screen and the main display. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun calibrationFront() = calibrationCard("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun calibrationMain() = calibrationCard("main")

    /** P22: the Owed card (Make up, Do minimum, Accept the loss) on the front display's one column, before and after a make-up. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun owedCardFront() = owedCard("front")

    /** P22: the Owed card at the end of the main display's first pane. */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun owedCardMain() = owedCard("main")

    /** Half open and sideways: the hinge across the middle (1848 px tall window, hinge at 924 px). */
    @Test @Config(qualifiers = "w932dp-h704dp-420dpi")
    fun tabletop() = walk("tabletop", hinge = Hinge(vertical = false, startPx = 924, endPx = 924, halfOpen = true))

    /** P30: the review screen's fatigue line (the demo's 200th answer of the day applies Fatigued) on the front display. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun fatigueFront() = fatigue("front")

    /** P30: the same on the main display (the runner's bar over the card, then the Start panel). */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun fatigueMain() = fatigue("main")

    /**
     * P8: the offline queue on Check, the cover screen and the main display: the demo's board as the last /check, read
     * offline (an address that refuses at once: nothing leaves the PC), a tick and a line waiting ("2 waiting to send",
     * Gym legs ticked "waiting to send"), and the Not sent card (a line kept back, a refused tick).
     */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun offlineQueueFront() = offlineQueue("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun offlineQueueMain() = offlineQueue("main")

    /** Health phase 2: the open lift's card on Check (the demo's Push day), a ✓ and its rest, then the big jump the web answers. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun liftCardFront() = liftCard("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun liftCardMain() = liftCard("main")
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
class ScreensNowTest : ScreensKit() {
    /** The opening screen, one thing at a time: every kind of thing, Later, Undo and the end, on each display. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun nowFront() = now("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun nowMain() = now("main")

    @Test @Config(qualifiers = "w932dp-h704dp-420dpi")
    fun nowSideways() = now("sideways")

    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun nowDay() = now("day", theme = ThemeChoice.VELLUM, whole = false)
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
class ScreensMomentsTest : ScreensKit() {
    /**
     * Full motion, frame by frame (the test clock driven by hand), for a critic to judge the moments from PNGs:
     * a tick and its motes, consecutive ticks and a character level up, an undo, a work item's Done, a review's
     * card enter, right answers with a combo and a card level, a miss with its retry, session complete, board
     * clear, the new idea's filing, its seal's flight, a merge and a duplicate, and a tab switch.
     * PNGs: <size>-m<moment>-<name>-<ms after the tap>ms.png.
     */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun frontMoments() = moments("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun mainMoments() = moments("main")
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = XtnlApp::class)
class ScreensMoreTest : ScreensKit() {
    /** P1: More › Status (the five attributes, then Capital and the note) on the front display's one column. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun statusFront() = status("front")

    /** P1: More › Status in the main display's two panes (the attributes, then Capital and the note). */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun statusMain() = status("main")

    /** P1: More › Status on the main display sideways. */
    @Test @Config(qualifiers = "w932dp-h704dp-420dpi")
    fun statusSideways() = status("sideways")

    /** P18: More › Mall on the front display's one column (the wallet, the rewards, the Add form, the note). */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun mallFront() = mall("front")

    /** P18: More › Mall in the main display's two panes (the wallet and the rewards; the Add form and the note). */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun mallMain() = mall("main")

    /** More › Places: the list and its filters, a visit, an edit, a check-in left and come back to, on each display. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun placesFront() = places("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun placesMain() = places("main")

    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun placesDay() = places("day", ThemeChoice.VELLUM)

    /** More › Places, folded and unfolded mid-form: what is typed, what is open over it and how far it is scrolled stay. */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun placesFolds() {
        val app = ApplicationProvider.getApplicationContext<XtnlApp>()
        app.graph.settings.setDemo(true)
        val open = androidx.compose.runtime.mutableStateOf(false)
        val vm = com.xtnl.app.ui.places.PlacesViewModel(app.graph, app, androidx.lifecycle.SavedStateHandle())
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            XtnlTheme(resolveColors(ThemeChoice.NIGHT)) {
                CompositionLocalProvider(
                    LocalWindowLayout provides WindowLayout(if (open.value) com.xtnl.app.core.Layouts.of(704f, 932f, null) else com.xtnl.app.core.Layouts.of(475f, 751f, null), null),
                    com.xtnl.app.ui.motion.LocalMotion provides com.xtnl.app.ui.motion.MotionLevel.STILL,
                ) { com.xtnl.app.ui.places.PlacesScreen(vm, onBack = {}) }
            }
        }
        settle()
        fun has(m: SemanticsMatcher) = rule.onAllNodes(m).fetchSemanticsNodes().isNotEmpty()
        fun fold(to: Boolean) { rule.runOnUiThread { open.value = to }; settle(1_000) }
        rule.runOnUiThread { vm.checkIn() }
        settle(600)
        rule.onAllNodes(hasSetTextAction().and(hasContentDescription("Comment"))).onFirst().performTextReplacement("Windy")
        rule.onAllNodes(hasText("Use my location")).onFirst().performScrollTo()
        rule.onAllNodes(hasContentDescription("Time: ", substring = true)).onFirst().performSemanticsAction(SemanticsActions.OnClick)
        settle(600)
        check(has(hasText("Set"))) { "the time picker didn't open" }
        fold(true)
        check(has(hasText("Set"))) { "unfolding closed the time picker" }
        rule.onAllNodes(hasText("Cancel")).onFirst().performSemanticsAction(SemanticsActions.OnClick)
        settle(600)
        rule.onAllNodes(hasText("Windy")).onFirst().assertExists()
        fold(false)
        rule.onAllNodes(hasText("Use my location")).onFirst().assertIsDisplayed()
        rule.onAllNodes(hasText("Windy")).onFirst().assertExists()
        rule.runOnUiThread { vm.leaveForm() }
        settle(600)
    }

    /** P27: Settings › Health Connect on the front display (off, then the rationale the toggle shows before asking). */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun healthFront() = health("front")

    /** P27: the same on the main display. */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun healthMain() = health("main")

    /** P27: the rationale screen Health Connect opens (HealthRationaleActivity's content: one column, at most 560 dp). */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun healthRationaleFront() = healthRationale("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun healthRationaleMain() = healthRationale("main")

    /** P8: the cover-screen widget (4 × 2 cells there, and taller), drawn from its RemoteViews with the demo's board. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun widgetFront() = widget("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun widgetMain() = widget("main")

    /**
     * Health phase 2: the Check in row under the header, then the check-in sheet opened by its deep link (the tile's,
     * the widget's, the shortcut's), a pick on the grid, a stress tap that saves (the receipt: the time alone on the
     * cover screen, with the grid's words on the main display) and its Undo. The cover screen, the main display upright
     * and sideways (the grid beside the stress levels).
     */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun checkinFront() = checkin("front", cover = true)

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun checkinMain() = checkin("main", cover = false)

    @Test @Config(qualifiers = "w932dp-h704dp-420dpi")
    fun checkinSideways() = checkin("sideways", cover = false)

    /**
     * D2 and §Safety: the cover screen turned sideways (751 × 475 dp; its short side, sw475, is still the cover's) shows
     * the receipt's time alone, and the stacked sheet keeps "Need to talk? Lifeline 13 11 14" on screen with no
     * scrolling (pinned under the scroll; its grid is the 40 dp cells' floor there).
     */
    @Test @Config(qualifiers = "sw475dp-w751dp-h475dp-land-420dpi")
    fun checkinFrontSideways() = checkin("front-sideways", cover = true, minCellDp = 40f)

    /** A short window on the main display (a split screen, 704 × 460 dp): it stacks, Lifeline on screen; under 600 on its short side, no words. */
    @Test @Config(qualifiers = "sw460dp-w704dp-h460dp-land-420dpi")
    fun checkinMainShort() = checkin("main-short", cover = true, minCellDp = 40f)

    /** The minutes sheet (P7, P23, P24) on the cover screen and the main display, with demo data. */
    @Test @Config(qualifiers = "w475dp-h751dp-420dpi")
    fun minutesSheetFront() = minutesSheet("front")

    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun minutesSheetMain() = minutesSheet("main")

    /**
     * D2: a receipt with its words, shown on the main display, drops them the moment the phone folds to the cover screen
     * (the snackbar picks its wording as it draws), keeping the same snackbar and its Undo; unfolded, they are back.
     */
    @Test @Config(qualifiers = "w704dp-h932dp-420dpi")
    fun receiptFolds() {
        val folded = androidx.compose.runtime.mutableStateOf(false)
        var snacks: Snacks? = null
        rule.runOnUiThread { rule.activity.actionBar?.hide() }
        rule.setContent {
            val base = androidx.compose.ui.platform.LocalConfiguration.current
            val config = if (!folded.value) base else android.content.res.Configuration(base).apply { screenWidthDp = 475; screenHeightDp = 751; smallestScreenWidthDp = 475 }
            XtnlTheme(resolveColors(ThemeChoice.NIGHT)) {
                CompositionLocalProvider(
                    androidx.compose.ui.platform.LocalConfiguration provides config,
                    com.xtnl.app.ui.motion.LocalMotion provides com.xtnl.app.ui.motion.MotionLevel.STILL,
                ) {
                    val host = androidx.compose.runtime.remember { androidx.compose.material3.SnackbarHostState() }
                    val scope = androidx.compose.runtime.rememberCoroutineScope()
                    snacks = androidx.compose.runtime.remember { Snacks(host, scope) }
                    Box(Modifier.fillMaxSize().background(X.c.page)) { XSnackHost(host, Modifier.align(Alignment.BottomCenter)) }
                }
            }
        }
        settle(400)
        val line = "Logged 14:12"
        rule.runOnUiThread { snacks!!.show(com.xtnl.app.core.CheckinLine.receipt(line, "Calm, content", cover = false), "Undo", forMs = 5_000, coverMessage = line) {} }
        settle(800)
        rule.onAllNodes(hasText("$line · Calm, content")).onFirst().assertIsDisplayed()
        snap("main-receipt-1-open")
        rule.runOnUiThread { folded.value = true }
        settle(400)
        val words = rule.onAllNodes(hasText("Calm, content", substring = true)).fetchSemanticsNodes().size
        check(words == 0) { "the receipt's words on the cover after a fold: $words" }
        rule.onAllNodes(hasText(line)).onFirst().assertIsDisplayed()
        rule.onAllNodes(hasText("Undo")).onFirst().assertIsDisplayed()
        snap("main-receipt-2-folded")
        rule.runOnUiThread { folded.value = false }
        settle(400)
        rule.onAllNodes(hasText("$line · Calm, content")).onFirst().assertIsDisplayed()
    }
}
