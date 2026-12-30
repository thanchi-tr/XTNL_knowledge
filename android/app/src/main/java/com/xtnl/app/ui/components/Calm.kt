package com.xtnl.app.ui.components

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.xtnl.app.ui.motion.LocalFeel
import com.xtnl.app.ui.theme.X

/** The Calm look's own pieces (the web's /now): big light words, round tonal buttons, nothing outlined. */
object Calm {
    /** A thing's words, smaller as they get longer. */
    fun title(length: Int): TextStyle = when {
        length > 140 -> TextStyle(fontSize = 20.sp, lineHeight = 29.sp, fontWeight = FontWeight.Normal, letterSpacing = (-0.006).em)
        length > 70 -> TextStyle(fontSize = 26.sp, lineHeight = 34.sp, fontWeight = FontWeight.Light, letterSpacing = (-0.018).em)
        else -> TextStyle(fontSize = 32.sp, lineHeight = 41.sp, fontWeight = FontWeight.Light, letterSpacing = (-0.018).em)
    }
    val note = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontFeatureSettings = "tnum")
    val body = TextStyle(fontSize = 16.sp, lineHeight = 24.sp)
    /** An answer, smaller when it is long. */
    fun answer(length: Int): TextStyle = if (length > 140) TextStyle(fontSize = 17.sp, lineHeight = 26.sp) else TextStyle(fontSize = 20.sp, lineHeight = 30.sp)

    /** A thing takes no tap this soon after it comes up: the second tap of a double tap was meant for the one before. */
    const val SETTLE_MS = 350L
    /** And an answer this soon after it shows. */
    const val ARM_MS = 220L
}

/** A short window (the cover screen held sideways): the big buttons are 48 dp, so what they are about has room. */
val LocalCalmShort = staticCompositionLocalOf { false }

/** The big button: 64 dp, fully round. The one to press is ink on the page; the other is a quiet tint. */
@Composable
fun CalmButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, primary: Boolean = false, enabled: Boolean = true, minHeight: Dp = if (LocalCalmShort.current) 48.dp else 64.dp, lead: String? = null) {
    val c = X.c
    val feel = LocalFeel.current
    val source = remember { MutableInteractionSource() }
    val scale = rememberPressScale(source, 0.985f)
    val on = primary && enabled
    val fg = if (on) c.page else if (enabled) c.ink0 else c.ink2
    Box(
        modifier
            .graphicsLayer { scaleX = scale; scaleY = scale }
            .heightIn(min = minHeight)
            .clip(PillShape)
            .background(if (on) c.ink0 else c.tonal)
            .clickable(source, indication = androidx.compose.material3.ripple(color = fg), enabled = enabled, role = Role.Button) { feel?.press(); onClick() }
            .padding(horizontal = 16.dp, vertical = 8.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            if (lead != null) Text(lead, color = if (on) fg else c.ink2, style = Calm.note, textAlign = TextAlign.Center)
            Text(
                text, color = fg, fontSize = if (lead != null) 16.sp else 17.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                maxLines = if (lead != null) 1 else 2, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** The two answers to a thing: the quiet one first. */
@Composable
fun CalmPair(no: String, yes: String, onNo: () -> Unit, onYes: () -> Unit, modifier: Modifier = Modifier, yesOn: Boolean = true) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        CalmButton(no, onNo, Modifier.weight(1f))
        CalmButton(yes, onYes, Modifier.weight(1f), primary = true, enabled = yesOn)
    }
}

/** A button that is only its words, 44 dp tall at least. */
@Composable
fun CalmText(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, size: Int = 15, start: Boolean = false, end: Boolean = false) {
    val c = X.c
    Box(
        modifier
            .heightIn(min = 44.dp)
            .clip(PillShape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = if (start || end) 4.dp else 14.dp),
        contentAlignment = when { start -> Alignment.CenterStart; end -> Alignment.CenterEnd; else -> Alignment.Center },
    ) {
        Text(text, color = if (enabled) c.ink1 else c.inkMute, fontSize = size.sp, lineHeight = 20.sp)
    }
}

/** Runs what it is given only once [ms] have passed since [key] last changed. */
@Composable
fun rememberArmed(key: Any?, ms: Long): (() -> Unit) -> Unit {
    val since = remember(key) { SystemClock.elapsedRealtime() }
    val at by rememberUpdatedState(since)
    return remember(ms) { { go -> if (SystemClock.elapsedRealtime() - at >= ms) go() } }
}
