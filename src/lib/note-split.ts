/**
 * A captured note as review cards, by the rules of "Split an idea" (idea-split.ts). No language model, so filing a note
 * costs one embedding for each card and nothing else.
 *
 * On /add the user sees the cards before they are saved. Nobody looks at a note being filed, so this is stricter:
 *
 *   - a card that isn't finished (a question with no answer) is never filed as if it were;
 *   - a few words are a card only when they plainly say something: "Bayes rule" waits for an answer, and is never asked
 *     as "Bayes ___";
 *   - a heading its cards leave out goes in front of them, or is kept beside them;
 *   - a question the user wrote with its answer stays one card, unless every card in the note is such a pair;
 *   - when the rules can't place all of it, the note is one plain card with every word on its back (note-card.ts), as
 *     it always could be. A few leftover words (the link a fact came from) go under the first card instead.
 *
 * Pure. idea-filing.ts files what this returns.
 */
import { cleanEditContent, contentOfAddState } from "./idea-edit";
import type { IdeaContent } from "./idea-payload";
import { SPLIT_MAX_CARDS, draftOf, headOn, isActing, isAsking, numberSteps, savedState, verbsIn } from "./idea-split";
import { marked, planNote, type NoteWait } from "./note-card";
import { escapeShortAnswer } from "./short-answer";

export interface NoteCard {
  content: IdeaContent;
  /** The user's words it was made from: what is kept when they only repeat a card. */
  source: string;
  /** Its question is a cue the app made up, so it is compared by `source` alone. */
  cue?: true;
}
export type NoteCards =
  | {
      kind: "cards";
      cards: NoteCard[];
      /** Words on no card. They are kept under the first one. */
      left: string[];
      /** What it is about: a new Topic's name. */
      topic: string | null;
    }
  | { kind: "wait"; why: NoteWait };

/** More than this on no card, and the note is kept whole on one instead. */
const LEFT_MAX = 300;
/** A line that carries on the one above it: "the chance of A⏎once B is known". Not "to drink", "in april …": those start facts of their own. */
const CARRIES_ON = /^(?:and|or|but|because|which|that(?!\s+(?:is|was)\b)|whose|than|of|is|are|was|were)\s/;
/** These do when they are only the end of it: "when rates rise", not "when rates fall bonds rise". */
const CARRIES_ON_SHORT = /^(?:once|when|while|if|unless|until)(?:\s+\S+){1,4}$/;
const PAIRS = /\s[=–—-]\s|:\s|::/;
/** "if vix is over 40": a condition that waits for what to do. */
const CONDITION = /^(?:if|when|unless|after|before|until|once|while)\s/i;
const isCondition = (line: string) => {
  const l = line.trim();
  return CONDITION.test(l) && l.split(/\s+/).length <= 8 && !/[,.;:!?=]|\sthen\b/i.test(l) && !isAsking(l) && verbsIn(l) < 2;
};
/** The same, told more loosely: with a comma or "then" at its end, or two parts. Only to see that something waits. */
const waitsFor = (line: string) => {
  const l = line.trim().replace(/(?:,|,?\s+then)$/i, "");
  return CONDITION.test(l) && !/[,.;:!?=]|\sthen\s/i.test(l) && !isAsking(l) && verbsIn(l) < 2 + (l.match(/\s(?:and|or)\s/gi) ?? []).length;
};
const startsItem = (l: string) => /^(?:#|[-*•]\s|\d+[.)]\s)/.test(l);
/** "clopidogrel 75mg once a day⏎stop 5 days before surgery": an order about the line above, never to be asked without it. */
const DOSE = /\d\s?(?:mg|mcg|µg|ug|ml|iu|units?|puffs?|tablets?)\b/i;
const ORDERS = /^(?:do not|don['’]?t|never|avoid|stop|take|max|not|only|with|hold|start)\b/i;
/** Lines whose meaning hangs on the line above, which the rules would cut from it. */
function hangsOn(lines: readonly string[], head: string): boolean {
  return lines.some((l, i) => {
    const next = lines[i + 1]?.trim() ?? "";
    // "do not buy stocks⏎until the fed stops raising rates": the line above hangs on this one.
    if (!next) return i > 0 && waitsFor(l) && /[^\s.!?:;…]$/.test(lines[i - 1].trimEnd());
    if (waitsFor(l) && l.trim().replace(/[\s:]+$/, "") !== head) return true;
    return DOSE.test(l) && !DOSE.test(next) && ORDERS.test(next);
  });
}
function unwrapped(text: string): string {
  const out: string[] = [];
  const lines = numberSteps(text.split("\n"));
  for (const [i, line] of lines.entries()) {
    const over = out[out.length - 1]?.trimEnd() ?? "";
    const l = line.trim();
    const below = lines[i + 1]?.trim() ?? "";
    const above = out[out.length - 2]?.trim() ?? "";
    const goesOn = /[^\s.!?:;…]$/.test(over) && (CARRIES_ON.test(l) || (CARRIES_ON_SHORT.test(l) && (!below || CONDITION.test(below)))) && !PAIRS.test(over) && !PAIRS.test(l) && !isAsking(l) && over.trimStart().split(" ")[0].toLowerCase() !== l.split(" ")[0].toLowerCase() && !/^\s*(?:#|[-*•]\s|\d+[.)]\s)/.test(over);
    // "if vix is over 40⏎buy in thirds" is one rule. With more lines under it, it stands over them all (hangsOn).
    // A condition between two lines may belong to either: then it is joined to neither, and the note stays whole.
    const thenDo = l !== "" && isCondition(over) && !CONDITION.test(l) && !startsItem(l) && (!below || CONDITION.test(below)) && (!/[^.!?:;…]$/.test(above) || above.startsWith("#") || CONDITION.test(above));
    if (thenDo) out[out.length - 1] = `${over}, ${l}`;
    else if (goesOn) out[out.length - 1] = `${over} ${l}`;
    else out.push(line);
  }
  return out.join("\n");
}
/** "What are cons?": of what, nobody can say. */
const OF_WHAT = /^(?:What (?:is|are)|Name each part:|Define:)\s+(?:the\s+)?(?:pros|cons|causes?|symptoms?|signs?|treatments?|types?|uses?|side effects|benefits?|risks?|downsides?|upsides?|advantages?|disadvantages?|examples?|results?)\??$/i;
const LIST_MARK = /^\s*(?:[-*•]|\(?\d{1,2}[.)]|step\s+\d{1,2}\s*[:.)-])\s+/i;

/** "rates up, bonds down", "interest compounds every month", but not "bond yield curve" or "effective interest rate". */
function saysSomething(text: string): boolean {
  const words = text.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  return words.length > 2 && (/[,;=→]|->|:\s/.test(text) || words.slice(1, -1).some((w) => isActing(w.replace(/[^\p{L}'’]/gu, ""))));
}

/** One line that only asks, in more ways than note-card.ts looks for. */
const asksOnly = (text: string) => !text.trim().includes("\n") && isAsking(text);

/** Does a note wait for an answer although its first look (planNote) says it is a card? The Library shows it. */
export function needsAnswer(text: string): boolean {
  const kind = planNote(text).kind;
  return kind === "words" ? cardsOfNote(text).kind === "wait" : kind === "card" && asksOnly(marked(text));
}

/** The note's cards, or why it waits. */
export function cardsOfNote(typed: string): NoteCards {
  const text = marked(typed.trim());
  const plan = planNote(text);
  if (plan.kind === "wait") return plan;
  if (asksOnly(text)) return { kind: "wait", why: "question" };
  if (plan.kind === "words" && !saysSomething(text)) return { kind: "wait", why: "answer" };
  const split = splitWhole(text);
  if (plan.kind === "words") return split ?? { kind: "wait", why: "answer" };
  if (split && (!plan.exactFront || split.cards.length === 1 || split.cards.every((c) => /::|\?/.test(c.source)))) return split;
  const content: IdeaContent = { type: "SHORT", question: plan.front, answer: escapeShortAnswer(plan.back) };
  return { kind: "cards", cards: [{ content, source: typed.trim(), ...(plan.exactFront ? {} : { cue: true as const }) }], left: [], topic: null };
}

const wordsOf = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The rules' cards, when every one can be saved as it is and hardly a word is left over. */
function splitWhole(text: string): Extract<NoteCards, { kind: "cards" }> | null {
  const whole = unwrapped(text.trim());
  const view = draftOf(whole, []);
  if (view.beyond || view.rows.length === 0 || view.rows.length > SPLIT_MAX_CARDS) return null;
  // On /add a heading that names the Topic is on show there. Here the cards may join a Topic called something else.
  const held = new Set(wordsOf([...view.rows.map((r) => r.source), ...view.left].join(" ")));
  const missed = whole.split("\n").filter((l) => wordsOf(l.replace(LIST_MARK, "")).some((w) => !held.has(w)));
  const head = missed.length === 1 && whole.startsWith(missed[0]) ? missed[0].replace(/^[#\s]+/, "").replace(/[\s:]+$/, "") : "";
  if (hangsOn(whole.split("\n"), head)) return null;
  const rows = view.rows.map((r) => (head && !r.head ? { ...r, head } : r));
  const left = [...view.left, ...missed.filter(() => !head || !rows.some((r) => r.head === head && headOn(r)))];
  if (left.join("\n").length > LEFT_MAX) return null;
  const cards: NoteCard[] = [];
  const said = new Set<string>();
  for (const row of rows) {
    const content = contentOfAddState(savedState(row));
    if (!content || !cleanEditContent(content).ok) return null;
    // Half of a quotation says something else.
    if ((row.source.match(/["“”]/g) ?? []).length % 2 === 1) return null;
    if ("question" in content && OF_WHAT.test(content.question)) return null;
    if ("prompt" in content && OF_WHAT.test(content.prompt)) return null;
    // The same line twice, once without its full stop.
    const bare = JSON.stringify(content).toLowerCase().replace(/\.(?="[,}\]])/g, "");
    if (said.has(bare)) continue;
    said.add(bare);
    const h = headOn(row);
    cards.push({ content, source: h ? `${h}: ${row.source}` : row.source });
  }
  return { kind: "cards", cards, left, topic: view.topic };
}
