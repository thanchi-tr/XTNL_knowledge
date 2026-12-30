/**
 * The quote that answers a daily check-up (the user's request of 2026-12-31: say how you feel about life, the goal and
 * your mood, and get the quote that helps). Fixed rules, no model, nothing sent anywhere. Pure and client-importable;
 * the words are quotes-library.ts, what the user keeps, hides or adds is quotes-server.ts.
 *
 *   needsOf(check)        what the check-up asks for, most needed first. A tense, tired or hard moment is never answered
 *                         with a push: only steady, comfort and hope are in its list
 *   quotesFor(…)          every quote that fits, in the order "Another one" shows them: the first need before the next,
 *                         inside a need the ones not seen for longest, and among equals the day decides
 *   answerOf(…)           what comes back: people to talk to when the week has been heavy (mind.ts lowPatternOf), else quotes
 *
 * A record, never a reward, as in mind.ts: nothing here pays, costs or counts, whatever the answer.
 */
import type { DayKey } from "./life-day";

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
}

/** 0 to 4, worst first, as they are stored. */
export const LIFE_QUESTION = "How is life right now?";
export const LIFE_LEVELS = ["Really hard", "Hard", "Okay", "Good", "Really good"] as const;
export const GOAL_QUESTION = "How do you feel about your goal?";
export const GOAL_LEVELS = ["Stuck", "Unsure", "Steady", "Moving", "Fired up"] as const;
export const isLevel = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4;

const HEAVY_STRESS = 3;
/** This little energy without a pleasant mood is a tired moment, whatever else was said. */
const TIRED_ENERGY = -2;

export function needsOf(c: CheckUp): Need[] {
  const life = c.life ?? 2;
  const goal = c.goal ?? 2;
  const stressed = (c.stress ?? 0) >= HEAVY_STRESS;
  if (c.valence < 0 || stressed || life <= 1 || (c.valence === 0 && c.energy <= TIRED_ENERGY)) {
    const tense = stressed || (c.valence < 0 && c.energy > 0);
    if (life <= 1) return tense ? ["hope", "steady", "comfort"] : ["hope", "comfort", "steady"];
    return tense ? ["steady", "comfort", "hope"] : ["comfort", "steady", "hope"];
  }
  if (goal === 0) return ["persist", "begin", "hope"];
  if (goal === 1) return ["begin", "persist"];
  if (goal >= 3) return ["drive", "savour"];
  return c.valence > 0 && c.energy > 0 ? ["drive", "savour"] : ["savour", "begin"];
}

/** Whether a quote is wrong for this check-up even in its moment: "it is only your judgement" said to real trouble, sleep to someone awake. */
const jars = (q: Quote, c: CheckUp) => (q.only === "mild" && (c.valence <= -2 || (c.life ?? 2) <= 1)) || (q.only === "tired" && c.energy >= 0);

export interface Quote {
  /** "b:<author>-<n>" from the library, "own:<uuid>" from the user. */
  key: string;
  text: string;
  /** Who said it; null on the user's own with no name given. */
  author: string | null;
  source: string | null;
  needs: readonly Need[];
  /** "mild": not when the mood is very low or life is hard. "tired": only when energy is low. */
  only?: "mild" | "tired";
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
export function quotesFor(all: readonly QuoteView[], check: CheckUp, day: DayKey): Matched[] {
  const used = new Set<string>();
  return needsOf(check).flatMap((need) => {
    const fit = all.filter((q) => !q.hidden && !used.has(q.key) && !jars(q, check) && q.needs.includes(need));
    for (const q of fit) used.add(q.key);
    return fit.sort((a, b) => (a.seenAt ?? "").localeCompare(b.seenAt ?? "") || mix(day + a.key) - mix(day + b.key)).map((quote) => ({ quote, need }));
  });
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
export function answerOf(all: readonly QuoteView[], check: CheckUp, day: DayKey, heavy: boolean): CheckAnswer | null {
  if (heavy) return { kind: "support" };
  const quotes = quotesFor(all, check, day).slice(0, ANSWER_MAX).map(({ quote: q, need }): AnswerQuote => ({ key: q.key, text: q.text, author: q.author, source: q.source, when: NEED_LINE[need], own: q.own, kept: q.kept }));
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
