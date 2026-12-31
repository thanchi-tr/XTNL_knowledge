import { normTitleOf } from "./life-lexicon";
import { feelingIn, needsPeople } from "./mind-support";

/**
 * A note (an open IDEA_DRAFT row) and what becomes of it.
 *
 * No language model reads a note (the user, 2026-12-28: "switch captured
 * notes to the free rules too"). The cards are cut from its words by the
 * rules of "Split an idea" (note-split.ts). This is the plan before that:
 * which notes wait, and the one plain card a note gets when the rules can't
 * place all of it: the user's own question when it holds one, else a cue
 * from its first words, with everything they wrote on the back.
 *
 * A bare question, a bare link and a single word wait: they stay searchable
 * and are never answered for the user or drilled. So does a note about a
 * feeling, or one that asks for people to talk to (mind-support.ts). A few words ('words') are a
 * card when they say something ("rates up, bonds down"), and wait for the
 * user's answer when they only name it ("compound interest").
 *
 * Pure and client-safe, and light: every page's capture sheet draws a note's
 * state line from it.
 */

/** Notes turn into cards by themselves. The user's yes, 2026-12-27; false stops the sweep and keeps [Make a card]. */
export const NOTE_FILING_LIVE: boolean = true;
export const NOTE_MAX_CHARS = 4000;
/** A note is filed only once it has sat this long: the capture toast's Undo and Edit always act on a plain note. */
export const NOTE_SETTLE_MS = 15 * 60_000;
/** The longest front a card gets. */
export const NOTE_FRONT_MAX = 200;

export interface NoteRow {
  title: string;
  normTitle?: string | null;
  note: string | null;
  rawText: string | null;
}
/** `answer`: a few words that only name something (note-split.ts decides). */
export type NoteWait = "question" | "link" | "short" | "answer";
export type NotePlan =
  /** `exactFront`: the user's own question. */
  | { kind: "card"; front: string; back: string; exactFront: boolean }
  /** 2 to 4 words: a card when they say something, else they wait for an answer. */
  | { kind: "words" }
  | { kind: "wait"; why: Exclude<NoteWait, "answer"> };
type CardPlan = Extract<NotePlan, { kind: "card" }>;

// ── The note's text ──────────────────────────────────────────────────────

/** The same prefix capture-parse.ts reads. */
const IDEA_PREFIX = /^\s*(?:idea|i)\s*:(?!:)/i;

const numbersIn = (s: string) => s.match(/\d+(?:[.,]\d+)*/g) ?? [];

/**
 * Was the row renamed since it was captured? A rename changes the title and
 * leaves normTitle and rawText alone (tasks.ts renameCore). normTitle drops
 * digits, so a corrected figure is read against the raw line.
 */
function renamed(row: NoteRow, raw: string): boolean {
  if (row.normTitle && normTitleOf(row.title) !== row.normTitle) return true;
  if (!row.normTitle) return false;
  const known = new Set(numbersIn(raw));
  return row.title.length < 200 && numbersIn(row.title).some((n) => !known.has(n));
}

/** ' ?' at the end of a line is how it is put in the Inbox, not a part of it (tasks.ts noteTitleOf). */
const SORT_MARK = /\s+\?\s*$/;
/**
 * A line that asks: 'why do bonds fall', 'is gold a hedge', 'in what year…'; not 'when rates rise, prices fall'.
 * Wide on purpose: a note that waits is safe, a question drilled as its own answer is not.
 */
const OPENS_QUESTION =
  /^(?:(?:so|and|but|or|then|ok|okay|also|wait)[,\s]+)*(?:(?:why|how|what|who|where)(?:['’]?(?:s|re|d|ll))?\b|(?:whose|whom|which)\b|when['’]?s\b|when\s+to\b|any(?:one|body)?\s+(?:reason|way|idea|point|know|tried)\b|(?:the\s+)?difference\s+between\b|(?:if|when)\b.*[\s,](?:is|are|do|does|did|can|could|should|would|will|what|why|how)\s+(?:i|we|you|it|they|he|she|the|a|my|\S+\s+(?:always|still|ever|also|usually|often))\b|(?:is|isn['’]?t|are|aren['’]?t|was|wasn['’]?t|were|weren['’]?t|am|do|don['’]?t|does|doesn['’]?t|did|didn['’]?t|can|can['’]?t|could|couldn['’]?t|should|shouldn['’]?t|would|wouldn['’]?t|will|won['’]?t|has|hasn['’]?t|have|haven['’]?t|had|may|might|must)\b|when\s+(?:is|are|was|were|do|does|did|can|could|should|would|will|has|have)\b|(?:in|on|at|by|for|from|to|of|with|under|over|about|after|before|since|during|until)\s+(?:what|which|whom|whose|how)\b)/i;

/** A line sent on from the Inbox, without its mark; a line that asks keeps it as its question mark. */
function unmarked(line: string): string {
  const text = line.replace(SORT_MARK, "").trim();
  return text !== line.trim() && OPENS_QUESTION.test(text) ? `${text}?` : text;
}

/** The user's words, idea prefix (or the Inbox's ' ?' mark) removed, line breaks kept. A renamed row reads as its new title (and its note). */
export function noteTextOf(row: NoteRow): string {
  const raw = (row.rawText ?? "").replace(/\r\n?/g, "\n");
  const text = IDEA_PREFIX.test(raw) ? raw.replace(IDEA_PREFIX, "").trim() : unmarked(raw);
  if (text && !renamed(row, raw)) return text;
  const title = (row.title ?? "").replace(IDEA_PREFIX, "").trim();
  const note = (row.note ?? "").trim();
  return note ? `${title} :: ${note}` : title;
}

/**
 * The note at its first '::' that has a space on a side (or closes a
 * question) and text on both: question left, answer right. 'std::vector' is
 * a word, not a split. Null when there is none.
 */
export function splitNote(text: string): { left: string; right: string } | null {
  for (let at = text.indexOf("::"); at >= 0; at = text.indexOf("::", at + 2)) {
    const left = text.slice(0, at).trim();
    const right = text.slice(at + 2).trim();
    if (left && right && (/[\s?]/.test(text[at - 1]) || /\s/.test(text[at + 2]))) return { left, right };
  }
  return null;
}

// ── Reading it ───────────────────────────────────────────────────────────

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const wordsIn = (s: string) => oneLine(s).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w));

const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|dr|mr|mrs|ms|prof|st|no|fig)\.$/i;

const ASKS_WHAT = /^(?:why|how|what|who|where|when|which|whose|is|are|was|were|do|does|did|can|could|should|would|will|has|have)\b/i;

/** The first sentence and what follows it. A line break ends one; a full stop does only before a new start. */
function firstSentence(text: string): { first: string; rest: string } {
  const re = /[.!?…]+["'”’)\]]*(?=\s)|\n/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const end = m.index + (m[0] === "\n" ? 0 : m[0].length);
    const first = text.slice(0, end).trim();
    const rest = text.slice(end).trim();
    if (!first || !rest) continue;
    // Mid-sentence: 'e.g. bonds', 'wait… what', 'he asked "why?" and left'.
    // Not 'who said "veni vidi vici?" julius caesar': a question, and its answer in small letters.
    const answered = /^\?["'”’)\]]+$/.test(m[0]) && ASKS_WHAT.test(first) && wordsIn(rest).length > 1 && !/^(?:means?|in|on|at|to|and|or|of|from|by|is|are|was|were)\b/.test(rest);
    if (/^[.…]|["'”’)\]]$/.test(m[0]) && /^\p{Ll}/u.test(rest) && !answered) continue;
    if (m[0] !== "\n" && ABBREVIATION.test(first)) continue;
    return { first, rest };
  }
  return { first: text.trim(), rest: "" };
}

const asks = (s: string) => /\?["'”’)\]]*$/.test(s);

/** Every sentence is a question: nothing in it answers. */
function onlyAsks(text: string): boolean {
  let left = text;
  while (left) {
    const { first, rest } = firstSentence(left);
    if (!asks(first)) return false;
    left = rest;
  }
  return true;
}

const LINK = /^(?:https?:\/\/|www\.)\S+$/i;
/** A subject that points at something outside the note, or opens a clause: no question can be made from it. */
const NOT_A_SUBJECT = new Set(
  "it this that these those there he she they we you i its his her their our your my here what who which where when why how if while although though because since as after before once unless until so but and or not no nor never".split(" ")
);
const firstWord = (s: string) => (s.match(/[\p{L}\p{N}]+/u)?.[0] ?? "").toLowerCase();

/** Cut at a word, with an ellipsis, so a front never runs over. */
function cutFront(s: string): string {
  const t = oneLine(s);
  if (t.length <= NOTE_FRONT_MAX) return t;
  const cut = t.slice(0, NOTE_FRONT_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The user's own question and answer. A question too long for a front stays whole on the back. */
function ownCard(question: string, answer: string, whole: string): CardPlan {
  const front = cutFront(question);
  return { kind: "card", front, back: front === oneLine(question) ? answer : whole, exactFront: true };
}

/** A cue for a statement: 'Why: X?', 'What is X?', else its first words. */
function cueFor(text: string): string {
  const { first, rest } = firstSentence(text);
  if (!rest) {
    const line = oneLine(first).replace(/[.!…]+$/, "");
    const why = /^(.+?),?\s+because\s+\S/i.exec(line);
    if (why && wordsIn(why[1]).length >= 2 && !(NOT_A_SUBJECT.has(firstWord(why[1])) && wordsIn(why[1]).length < 3)) return `Why: ${why[1]}?`;
    const is = /^(.+?)\s+(is|are|means)\s+\S/i.exec(line);
    if (is && wordsIn(is[1]).length <= 6 && !/[,;:.!?]/.test(is[1]) && !NOT_A_SUBJECT.has(firstWord(is[1]))) {
      const subject = is[1].replace(/^(The|A|An)(?=\s)/, (w) => w.toLowerCase());
      const verb = is[2].toLowerCase();
      return verb === "means" ? `What does ${subject} mean?` : `What ${verb} ${subject}?`;
    }
  }
  const words = oneLine(text).split(" ");
  const head = words.slice(0, Math.max(1, Math.min(8, Math.floor(words.length / 2)))).join(" ");
  return `Finish the thought: “${head.replace(/[.,;:!?…]+$/, "")}…”`;
}

/** The most words a quick log holds; more is a thought, and its own answer. */
export const SUBJECT_MAX_WORDS = 4;
/** "Gold is heavy" says something about its subject; "compound interest" only names one. */
const STATES = /\S\s+(?:is|are|was|were|means|because|has|have|can|cannot|isn['’]?t|aren['’]?t|can['’]?t|=)\s+\S/i;

/** A question typed without its mark ("what is inflation"). Narrow on purpose: "May Fourth Movement" and "Will to power" are subjects. */
const SHORT_ASKS = /^(?:(?:why|how|what|who|where|when|which|whose)(?:['’]?s)?(?=\s)|(?:is|are|was|were|do|does|did)\s+\S+\s+\S)/i;

/** A longer one: "should i sell gold when the fed cuts", "how does the fed set rates". Not "do not add to losers", "what a trade needs is a stop". */
const LONG_ASKS =
  /^(?:(?:so|and|but|ok|okay)\s+)?(?:(?:why|how|what|who|where|when|which)(?:['’]?s|\s+(?:is|are|was|were|do|does|did|can|could|should|would|will|has|have|am))\s+\S|(?:how\s+(?:to|much|many|long|often|far)|when\s+to|why)\s+\S|(?:is|are|was|were|am|does|did|can|could|should|would|will|has)\s+(?:i|we|you|it|they|he|she|this|that|these|those|there|the|a|an|my|any)\s+\S|(?:do|have)\s+(?:i|we|you|they|these|those)\s+\S)/i;
/** "What is important is consistency" says something. */
const ANSWERS_ITSELF = /^(?:what|how|why|where|when|who)\s.*\S\s(?:is|are|was|were|means|matters)\s\S/i;
const asksLong = (s: string) => !/[.:=,;\n]/.test(s) && LONG_ASKS.test(s) && !(ANSWERS_ITSELF.test(s.replace(/^(\S+)(?:['’]?s|\s+(?:is|are|was|were))\s/i, "$1 ")) && !/\s(?:when|if|that|which|who|while|because)\s/i.test(s));

/** "how many bones in the body", "whats a derivative", "what year did vietnam unify": a question, when its answer follows. */
const ASKS_FIRST = /^(?:what['’]?s\s|what\s+(?:year|day|month|age|kind|type|colou?r|number|time|percent(?:age)?)\s|how\s+to\s|how\s+(?:many|much|long|often|far|fast|old|tall|big)\s+(?!(?:you|we|i|they|he|she|it)\s))\s*\S/i;
const asksFirst = (s: string) => !/[.?!:=,;]/.test(s) && wordsIn(s).length > 1 && (ASKS_FIRST.test(s) || LONG_ASKS.test(s)) && !(ANSWERS_ITSELF.test(s.replace(/^(\S+)(?:['’]?s|\s+(?:is|are|was|were))\s/i, "$1 ")));
/** "why do i feel tired⏎even when i sleep": still the question. */
const GOES_ON = /^(?:without|with|or|and|but|even|if|when|while|unless|until|than|as|that|which|who|instead|given|compared|versus|vs)\b/i;
/**
 * A question typed without its mark, with its answer on the next line or after a dash, gets the mark: "how many bones in
 * the body⏎206", "what is alpha - return above the market". Any other text is returned as it is.
 */
export function marked(text: string): string {
  const lines = text.split("\n").filter((l) => l.trim());
  const [ask, reply] = lines.length === 2 ? lines : lines.length === 1 ? (/^(.+?)\s+[-–—]\s+(\S.*)$/.exec(lines[0].trim()) ?? []).slice(1) : [];
  if (!ask || !reply || !asksFirst(ask.trim()) || /^\s*(?:[-*•#]|\d+[.)])\s/.test(reply) || asks(reply.trim()) || asksFirst(reply.trim())) return text;
  // "who was us president 1861 - 1865", "the difference between npv - irr": the dash is inside the question.
  if (lines.length === 1 && ((/\d$/.test(ask) && /^\d/.test(reply)) || /\bbetween\s+(?:(?!\sand\s).)+$/i.test(ask))) return text;
  if (lines.length === 2 && GOES_ON.test(reply.trim())) return `${ask.trim()} ${reply.trim()}`;
  return `${ask.trim()}?\n${reply.trim()}`;
}

/** What a note becomes: a card (front, and the user's words as its back), a few words to be read first, or a note that waits, and why. */
export function planNote(text: string): NotePlan {
  const whole = marked((typeof text === "string" ? text : "").trim());
  // How someone felt is nothing to be asked again, and leaves the app for no embedding.
  if (feelingIn(whole) || needsPeople(whole)) return { kind: "wait", why: "short" };
  const split = splitNote(whole);
  if (split) return ownCard(split.left, split.right, whole);
  const tokens = whole.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => LINK.test(t))) return { kind: "wait", why: "link" };
  if (whole && onlyAsks(whole)) return { kind: "wait", why: "question" };
  const { first, rest } = firstSentence(whole);
  if (rest && asks(first)) return ownCard(first, rest, whole);
  const words = wordsIn(whole).length;
  if (words < 2) return { kind: "wait", why: "short" };
  if (words <= SUBJECT_MAX_WORDS && SHORT_ASKS.test(whole)) return { kind: "wait", why: "question" };
  if (words <= SUBJECT_MAX_WORDS && !STATES.test(whole)) {
    // An address among a few words is a bookmark, not a subject.
    if (tokens.some((t) => LINK.test(t))) return { kind: "wait", why: "link" };
    return { kind: "words" };
  }
  if (words > SUBJECT_MAX_WORDS && asksLong(whole)) return { kind: "wait", why: "question" };
  return { kind: "card", front: cutFront(cueFor(whole)), back: whole, exactFront: false };
}

/** Does this note wait for the user's own answer: a question, or a few words that only name something (`needsAnswer`)? */
export function wantsAnswer(note: { text: string; needsAnswer?: boolean }): boolean {
  if (note.needsAnswer) return true;
  const plan = planNote(note.text);
  return plan.kind === "wait" && plan.why === "question";
}

/** The notes that wait for an answer, the one asked longest ago first. */
export function answersWanted<T extends { text: string; needsAnswer?: boolean; createdAt: number }>(notes: readonly T[]): T[] {
  return notes.filter(wantsAnswer).sort((a, b) => a.createdAt - b.createdAt);
}

/** One line under a note: what happens to it next. */
export function noteStateLine(text: string, live: boolean = NOTE_FILING_LIVE): string {
  const plan = planNote(text);
  if (plan.kind !== "wait") return !live ? "Kept. Make a card when you like" : plan.kind === "words" ? "Becomes a card, or asks you for the answer" : "Becomes a card by itself";
  if (plan.why === "question") return "Open question · needs your answer";
  return plan.why === "link" ? "A link · kept, not reviewed" : "Kept, not reviewed";
}
