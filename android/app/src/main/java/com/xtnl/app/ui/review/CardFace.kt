package com.xtnl.app.ui.review

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import com.xtnl.app.core.CardKind
import com.xtnl.app.data.AnswerResult
import com.xtnl.app.data.CardBack
import com.xtnl.app.data.ReviewCard
import com.xtnl.app.ui.components.Calm
import com.xtnl.app.ui.components.Glyphs
import com.xtnl.app.ui.components.XField
import com.xtnl.app.ui.theme.X

/*
 * A card's two sides, as the opening screen and the Review tab both draw them: the question in big light words, and the
 * answer under a hairline once it is asked for.
 */

/** "Science › Biology · Fill the blanks" */
internal fun contextOf(card: ReviewCard, again: Boolean): String =
    listOfNotNull(
        listOfNotNull(card.domain, card.field).joinToString(" › ").ifEmpty { null },
        if (CardKind.of(card.type) == CardKind.LIST && (card.listCount ?: 0) > 1) "Name all ${card.listCount}" else kindWord(card),
        "Again".takeIf { again },
    ).joinToString(" · ")

@Composable
internal fun CardQuestion(card: ReviewCard, modifier: Modifier = Modifier) {
    val c = X.c
    val kind = CardKind.of(card.type)
    val style = Calm.title(card.prompt.length)
    Column(modifier.semantics { heading() }) {
        if (kind == CardKind.CLOZE) ClozePrompt(card.prompt, emptyList(), style)
        else MathText(card.prompt, hasMath = card.promptHasMath, style = style)
        card.unit?.takeIf { kind == CardKind.NUMERIC }?.let { Text("Answer in $it", Modifier.padding(top = 8.dp), style = Calm.note, color = c.ink2) }
        if (kind == CardKind.ORDER) {
            Column(Modifier.padding(top = 14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                card.orderItems.orEmpty().forEach { Text("•  $it", style = Calm.body, color = c.ink1) }
            }
        }
    }
}

/** What is typed before looking: for the reader's own eyes, nothing grades it. */
@Composable
internal fun TypedAnswer(text: String, onText: (String) -> Unit, onDone: () -> Unit, modifier: Modifier = Modifier) {
    val focus = remember { FocusRequester() }
    XField(
        text, onText, modifier.fillMaxWidth(), label = "Your answer", placeholder = "Type it from memory",
        keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(imeAction = androidx.compose.ui.text.input.ImeAction.Done),
        keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { onDone() }),
        fieldModifier = Modifier.focusRequester(focus),
    )
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
}

/** The answer: its lines, why, and what was noted on the card since. Read out as it shows. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun CardAnswer(back: CardBack, typed: String?, modifier: Modifier = Modifier) {
    val c = X.c
    val style = Calm.answer(back.lines.sumOf { it.length })
    // On a short window the answer can open below the fold: it comes up to where it is read.
    val seen = remember { BringIntoViewRequester() }
    LaunchedEffect(Unit) { withFrameNanos { }; seen.bringIntoView() }
    Column(modifier.fillMaxWidth().bringIntoViewRequester(seen).semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.line2))
        Spacer(Modifier.height(4.dp))
        typed?.trim()?.takeIf { it.isNotEmpty() }?.let { Text("You typed: $it", style = Calm.note, color = c.ink2) }
        back.lines.forEachIndexed { i, line ->
            val mark = when (back.list) { "numbered" -> "${i + 1}."; "bullets" -> "•"; else -> null }
            if (mark == null) MathText(line, hasMath = back.hasMath, style = style)
            else Row {
                Text(mark, Modifier.width(28.dp), style = style, color = c.ink2)
                MathText(line, hasMath = back.hasMath, modifier = Modifier.weight(1f), style = style)
            }
        }
        back.why?.takeIf { it.isNotBlank() }?.let { Text(it, style = Calm.body, color = c.ink1) }
        back.notes.forEach { Text("Note: $it", style = Calm.note, color = c.ink2) }
    }
}

/** A multiple choice: a tap answers it, and the server says which was right. */
@Composable
internal fun CardOptions(card: ReviewCard, picked: Int?, result: AnswerResult?, enabled: Boolean, onPick: (Int) -> Unit, modifier: Modifier = Modifier) {
    val c = X.c
    val shape = RoundedCornerShape(24.dp)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        card.options.orEmpty().forEachIndexed { i, opt ->
            val right = result != null && opt == result.expectedText
            val wrong = result != null && picked == i && !result.correct
            val tint = when { right -> c.kept; wrong -> c.owed; else -> null }
            Row(
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = 60.dp)
                    .clip(shape)
                    .background(tint?.copy(alpha = 0.16f) ?: if (picked == i) c.tonalHi else c.tonal)
                    .clickable(enabled = enabled, role = Role.Button) { onPick(i) }
                    .semantics { if (right) stateDescription = "The right answer" else if (wrong) stateDescription = "Your answer, not right" }
                    .padding(horizontal = 20.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(opt, Modifier.weight(1f), style = Calm.body, color = c.ink0)
                if (tint != null) Icon(if (right) Glyphs.Tick else Glyphs.Close, null, tint = tint, modifier = Modifier.size(20.dp))
            }
        }
    }
}

/** What an answered option leads to: why, under the options. */
@Composable
internal fun OptionResult(r: AnswerResult, modifier: Modifier = Modifier) {
    val c = X.c
    Column(modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(if (r.correct) "Right" else "Not this time" + (r.expectedText?.let { ". It's $it" } ?: ""), style = Calm.answer(0), color = c.ink0)
        r.explanation?.takeIf { it.isNotBlank() }?.let { Text(it, style = Calm.body, color = c.ink1) }
    }
}

