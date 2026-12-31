/**
 * The quote that answers a daily check-up (the user's request of 2026-12-31: say how you feel about life, the goal and
 * your mood, and get the quote that helps). Fixed rules, no model, nothing sent anywhere. Pure and client-importable;
 * the words are quotes-library.ts, what the user keeps, hides or adds is quotes-server.ts.
 *
 *   needsOf(check)        what the check-up asks for, most needed first. A tense, tired or hard moment is never answered
 *                         with a push: only steady, comfort and hope are in its list. Someone a little low and stuck or
 *                         unsure about the goal gets a line about that too, and then only a gentle one (`soft`). The
 *                         feeling word moves the need it names to the front, and never adds one
 *   quotesFor(…)          every quote that fits, in the order "Another one" shows them: the first need before the next,
 *                         inside a need the ones not seen for longest, among those the plainest first (`lead`), and
 *                         then the day decides. One seen in the last 14 days waits behind every one that was not, those
 *                         of the next need too. A line kept or added is the exception: it comes back on top a week
 *                         after it was last seen, one at a time
 *   answerOf(…)           what comes back: people to talk to when the week has been heavy (mind.ts lowPatternOf), else quotes
 *
 * A record, never a reward, as in mind.ts: nothing here pays, costs or counts, whatever the answer.
 */
import { dayKeyOf, type DayKey } from "./life-day";

export const NEEDS = ["steady", "comfort", "hope", "persist", "begin", "drive", "savour"] as const;
export type Need = (typeof NEEDS)[number];
export const isNeed = (v: unknown): v is Need => (NEEDS as readonly unknown[]).includes(v);

/** The quiet line over a quote: when it is for. */
export const NEED_LINE: Readonly<Record<Need, string>> = {
  steady: "For a tense moment",
  comfort: "For a low or tired day",
  hope: "For a hard stretch",
  persist: "For when you're stuck",
  begin: "For a first step",
  drive: "For when it's going well",
  savour: "For a good moment",
};
/** The same line when nothing said the moment is good: an even mood, and life not called good. */
export const ORDINARY_LINE = "For an ordinary day";
/** The same, as a choice when a quote is added. */
export const NEED_CHOICE: Readonly<Record<Need, string>> = { steady: "Tense", comfort: "Tired or low", hope: "Life is hard", persist: "Stuck", begin: "Unsure", drive: "Going well", savour: "Content" };

export interface CheckUp {
  /** −4..+4 (mind.ts). */
  valence: number;
  energy: number;
  /** 0..4, or null when it was not answered. */
  stress: number | null;
  life: number | null;
  goal: number | null;
  /** The feeling word, when one was given: it reorders the needs, never adds one. */
  word?: string | null;
}

/** 0 to 4, worst first, as they are stored. */
export const LIFE_QUESTION = "How is life right now?";
export const LIFE_LEVELS = ["Really hard", "Hard", "Okay", "Good", "Really good"] as const;
export const GOAL_QUESTION = "How do you feel about your goal?";
/** The same question for someone with no goal in the app: it is stored and matched the same way. */
export const HEADING_QUESTION = "How do you feel about where you're heading?";
export const GOAL_LEVELS = ["Stuck", "Unsure", "Steady", "Moving", "Fired up"] as const;
export const isLevel = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4;

const HEAVY_STRESS = 3;
/** This little energy without a pleasant mood is a tired moment, whatever else was said. */
const TIRED_ENERGY = -2;

/** The need a feeling word names (mind.ts FEELING_WORDS). A word of the user's own is in no row, and changes nothing. */
export const WORD_NEED: Readonly<Record<string, Need>> = {
  anxious: "steady", nervous: "steady", overwhelmed: "steady", restless: "steady", irritated: "steady",
  tired: "comfort", "worn out": "comfort", sad: "comfort", lonely: "comfort", flat: "comfort",
  frustrated: "persist",
  bored: "begin", unsure: "begin", distracted: "begin",
  motivated: "drive", focused: "drive", energetic: "drive", curious: "drive",
  grateful: "savour", peaceful: "savour", relaxed: "savour", rested: "savour",
};

/** A low, tense, tired or hard moment: nothing in its list may push. */
const isLow = (c: CheckUp) => c.valence < 0 || (c.stress ?? 0) >= HEAVY_STRESS || (c.life ?? 2) <= 1 || (c.valence === 0 && c.energy <= TIRED_ENERGY);
/** A little low, with life all right and no heavy stress: a gentle line about the goal still helps. */
const isMildlyLow = (c: CheckUp) => (c.valence === -1 || c.valence === -2) && (c.life ?? 2) >= 2 && (c.stress ?? 0) < HEAVY_STRESS;

export function needsOf(c: CheckUp): Need[] {
  const list = listOf(c);
  const named = c.word ? WORD_NEED[c.word.trim().toLowerCase()] : undefined;
  return named && list.includes(named) ? [named, ...list.filter((n) => n !== named)] : list;
}

function listOf(c: CheckUp): Need[] {
  const life = c.life ?? 2;
  const goal = c.goal ?? 2;
  const stressed = (c.stress ?? 0) >= HEAVY_STRESS;
  if (isLow(c)) {
    const tense = stressed || (c.valence < 0 && c.energy > 0);
    if (life <= 1) return tense ? ["hope", "steady", "comfort"] : ["hope", "comfort", "steady"];
    const [first, ...rest]: Need[] = tense ? ["steady", "comfort", "hope"] : ["comfort", "steady", "hope"];
    if (!isMildlyLow(c) || goal > 1) return [first, ...rest];
    const stuck: Need = goal === 0 ? "persist" : "begin";
    return c.valence === -1 ? [stuck, first, ...rest] : [first, stuck, ...rest];
  }
  if (goal === 0) return ["persist", "begin", "hope"];
  if (goal === 1) return ["begin", "persist"];
  if (goal >= 3) return ["drive", "savour"];
  return c.valence > 0 && c.energy > 0 ? ["drive", "savour"] : ["savour", "begin"];
}

/** Whether a quote is wrong for this check-up even in its moment: "it is only your judgement" said to real trouble, sleep to someone awake. */
const jars = (q: Quote, c: CheckUp) => (q.only === "mild" && (c.valence <= -2 || (c.life ?? 2) <= 1)) || (q.only === "tired" && c.energy >= 0) || (q.only === "able" && c.life === 0);
/** The needs that ask someone to go on or to start: in a low moment only a gentle line may answer them. */
const urges = (n: Need) => n === "persist" || n === "begin" || n === "drive";
/** Nothing said the moment is good, so it isn't called one. */
const isOrdinary = (c: CheckUp) => c.valence === 0 && (c.life ?? 2) < 3;

export interface Quote {
  /** "b:<author>-<n>" from the library, "own:<uuid>" from the user. */
  key: string;
  text: string;
  /** Who said it; null on the user's own with no name given. */
  author: string | null;
  source: string | null;
  needs: readonly Need[];
  /** "mild": not when the mood is very low or life is hard. "tired": only when energy is low. "able": not when life is really hard. */
  only?: "mild" | "tired" | "able";
  /** Gentle enough for someone a little low who is stuck or unsure about the goal: it asks for nothing today. */
  soft?: true;
  /** Speaks of a high moment: last of them on an ordinary day. */
  high?: true;
  /** Among the plainest for its moments: ahead of the others there that were last seen when it was, or never. */
  lead?: true;
}
export interface QuoteView extends Quote {
  own: boolean;
  kept: boolean;
  hidden: boolean;
  /** When it was last shown (ISO), or null. */
  seenAt: string | null;
}
/** What the user did with a quote; an own one carries its words too. */
export interface QuoteMark {
  key: string;
  text: string | null;
  author: string | null;
  needs: readonly string[];
  kept: boolean;
  hiddenAt: Date | null;
  seenAt: Date | null;
}

export const OWN_PREFIX = "own:";
export const QUOTE_MAX = 400;
export const AUTHOR_MAX = 80;
export const OWN_QUOTES_MAX = 300;

/** The library with the user's marks on it, their own quotes first (newest first, as given). */
export function quoteViews(library: readonly Quote[], marks: readonly QuoteMark[]): QuoteView[] {
  const by = new Map(marks.map((m) => [m.key, m]));
  const own = marks.flatMap((m): QuoteView[] =>
    m.key.startsWith(OWN_PREFIX) && m.text ? [{ key: m.key, text: m.text, author: m.author, source: null, needs: m.needs.filter(isNeed), own: true, kept: true, hidden: false, seenAt: m.seenAt?.toISOString() ?? null }] : []
  );
  return [...own, ...library.map((q): QuoteView => { const m = by.get(q.key); return { ...q, own: false, kept: m?.kept === true, hidden: m?.hiddenAt != null, seenAt: m?.seenAt?.toISOString() ?? null }; })];
}

/** A small stable number from a text (FNV-1a), so a day's order is the same on every screen. */
function mix(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export interface Matched {
  quote: QuoteView;
  /** The need it answers here. */
  need: Need;
}

const DAY_MS = 86_400_000;
/** A line kept or added comes back once it was last seen this long ago… */
const BACK_AFTER_MS = 7 * DAY_MS;
/** …and not this soon after another of them, so the rest still get their turn. */
const BACK_GAP_MS = 2 * DAY_MS;

/** One seen this recently waits behind every line that was not, while there is one. */
export const REST_DAYS = 14;

/** The one line of the user's own choosing that is due back: of `fit` (longest unseen first), or none. */
function dueBack(all: readonly QuoteView[], fit: readonly QuoteView[], now: Date): QuoteView | undefined {
  const chosen = (q: QuoteView) => q.own || q.kept;
  const since = (q: QuoteView) => (q.seenAt === null ? null : now.getTime() - Date.parse(q.seenAt));
  if (all.some((q) => chosen(q) && (since(q) ?? Infinity) < BACK_GAP_MS)) return undefined;
  // A kept one never shown is among the first anyway; one of the user's own is new to them here, and goes ahead.
  return fit.find((q) => chosen(q) && (since(q) ?? (q.own ? Infinity : 0)) >= BACK_AFTER_MS);
}

export function quotesFor(all: readonly QuoteView[], check: CheckUp, day: DayKey, now: Date): Matched[] {
  const used = new Set<string>();
  const low = isLow(check);
  const ordinary = isOrdinary(check);
  let back: QuoteView | undefined;
  const list = needsOf(check).flatMap((need, i): Matched[] => {
    const fit = all.filter((q) => !q.hidden && !used.has(q.key) && !jars(q, check) && q.needs.includes(need) && (!low || !urges(need) || q.soft === true));
    for (const q of fit) used.add(q.key);
    fit.sort((a, b) => (a.seenAt ?? "").localeCompare(b.seenAt ?? "") || Number(b.lead === true) - Number(a.lead === true) || mix(day + a.key) - mix(day + b.key));
    if (i === 0) back = dueBack(all, fit, now);
    const order = ordinary ? [...fit.filter((q) => !q.high), ...fit.filter((q) => q.high)] : fit;
    return order.map((quote) => ({ quote, need }));
  });
  const rested = (q: QuoteView) => q.seenAt === null || now.getTime() - Date.parse(q.seenAt) >= REST_DAYS * DAY_MS;
  const top = list.filter((m) => m.quote === back);
  const rest = list.filter((m) => m.quote !== back);
  return [...top, ...rest.filter((m) => rested(m.quote)), ...rest.filter((m) => !rested(m.quote))];
}

/** The quiet line over a quote, for this check-up. */
export const whenOf = (need: Need, check: CheckUp): string => (need === "savour" && isOrdinary(check) ? ORDINARY_LINE : NEED_LINE[need]);

/** The quote shown last, or null when none has been, or when it was hidden since. */
export function lastShownOf(all: readonly QuoteView[]): QuoteView | null {
  const last = all.reduce<QuoteView | null>((top, q) => (q.seenAt !== null && q.seenAt > (top?.seenAt ?? "") ? q : top), null);
  return last && !last.hidden ? last : null;
}

/** A quote's words, and who said them. */
export interface QuoteLine {
  text: string;
  author: string | null;
}
/** The quote of each life day: the last one shown that day. A day with none, or whose quote was hidden since, isn't in it. */
export function quoteDaysOf(all: readonly QuoteView[]): Record<DayKey, QuoteLine> {
  const out: Record<DayKey, QuoteLine> = {};
  const shown = all.filter((q): q is QuoteView & { seenAt: string } => q.seenAt !== null && !q.hidden).sort((a, b) => (a.seenAt < b.seenAt ? -1 : 1));
  for (const q of shown) out[dayKeyOf(new Date(q.seenAt))] = { text: q.text, author: q.author };
  return out;
}

/** A quote as a check-up answers it. */
export interface AnswerQuote {
  key: string;
  text: string;
  author: string | null;
  source: string | null;
  /** The quiet line over it. */
  when: string;
  own: boolean;
  kept: boolean;
}
export type CheckAnswer = { kind: "support" } | { kind: "quotes"; quotes: AnswerQuote[] };
/** As many as one check-up offers. */
export const ANSWER_MAX = 12;

/** `heavy`: the last days have been low (mind.ts lowPatternOf, not hidden by the user). Null when every quote is hidden. */
export function answerOf(all: readonly QuoteView[], check: CheckUp, day: DayKey, heavy: boolean, now: Date): CheckAnswer | null {
  if (heavy) return { kind: "support" };
  const quotes = quotesFor(all, check, day, now).slice(0, ANSWER_MAX).map(({ quote: q, need }): AnswerQuote => ({ key: q.key, text: q.text, author: q.author, source: q.source, when: whenOf(need, check), own: q.own, kept: q.kept }));
  return quotes.length > 0 ? { kind: "quotes", quotes } : null;
}

export function cleanQuote(raw: unknown): { ok: true; value: { text: string; author: string | null; needs: Need[] } } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const line = (v: unknown) => (typeof v === "string" ? v.replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim() : "");
  const text = line(r.text).replace(/^["“]([\s\S]*)["”]$/, "$1").trim();
  const author = line(r.author).replace(/\n/g, " ").replace(/^[-–—]\s*/, "");
  const needs = NEEDS.filter((n) => Array.isArray(r.needs) && r.needs.includes(n));
  if (!text) return { ok: false, error: "Write the quote first." };
  if (text.length > QUOTE_MAX) return { ok: false, error: `Keep the quote under ${QUOTE_MAX} characters.` };
  if (author.length > AUTHOR_MAX) return { ok: false, error: `Keep the name under ${AUTHOR_MAX} characters.` };
  if (needs.length === 0) return { ok: false, error: "Pick at least one moment it is for." };
  return { ok: true, value: { text, author: author || null, needs } };
}
