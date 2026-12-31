/**
 * The one box behind + on the opening screen (/now): what a typed line means, and what saving it will do. Pure, and
 * rules only: no model is asked. The heavy readers stay the app's own (capture-parse for tasks, idea-split for cards,
 * weight-capture for a weigh-in, training-library for a lift); this only decides which one the line is for.
 *
 *   kindOf(text, ctx)                 the kind a line reads as, on its own
 *   readBox(text, kind, ctx, edits)   the preview and what to save (Reading), or why it can't be saved yet (bad)
 *
 *   canBeGoal(text)                   whether Goal is offered beside the other kinds
 *   canBeMood(text)                   whether Mood is, on a line that is first of all something to do
 *
 * A line about wanting to die or self-harm (mind-support.ts) comes before every other reading: it is saved as nothing by
 * itself, and the box shows the people to talk to.
 *
 * A wrong guess costs one tap: the kinds under the preview switch it, and nothing is saved before Enter.
 */
import { CAPTURE_BATCH_MAX, type ParsedCapture } from "./life-types";
import { MAX_CAPTURE_CHARS, parseCapture, type CaptureSpan } from "./capture-parse";
import { addDays, daysBetween, type DayKey } from "./life-day";
import { formatWeight, fromKg, MAX_KG, MIN_KG, type WeightUnit } from "./weight";
import { weighInOf, weighInUnit } from "@/components/capture/weight-capture";
import { splitPastedLines } from "@/components/capture/capture-ui";
import { OWN_MINUTES_DEFAULT, ownRhythmOf } from "./goal-own";
import { rhythmWords, type OwnPlan } from "./goal-view";
import { SPLIT_MAX_CARDS, SPLIT_MAX_CHARS, isActing, missingOf, savedState, splitIdea, verbsIn } from "./idea-split";
import { feelingIn, needsPeople, type FeltArea } from "./mind-support";
import { NOTE_MAX_CHARS } from "./note-card";
import { cardsOfNote } from "./note-split";
import { escapeShortAnswer } from "./short-answer";
import { contentOfAddState } from "./idea-edit";
import type { AddContentState } from "./idea-handoff";
import type { IdeaContent } from "./idea-payload";
import { KIND_RATINGS, RATING_LABELS, type RatingKey, type Ratings } from "./places";
import { cleanSessionInput, sessionRefusalLineOf, sessionRefusalOf, type RawSessionInput } from "./exercise";
import { SET_LIMITS, libraryNameClash, normNameOf, type LoadKind } from "./training-library";

export type BoxKind = "find" | "weight" | "goal" | "mood" | "lift" | "walk" | "place" | "tick" | "task" | "card";

/** A row on today's list that a line can tick. */
export interface TickRow {
  id: string;
  title: string;
  /** An exercise habit or task: a walk or a run can count as it. */
  exercise: boolean;
}

export interface OwnMovement {
  key: string;
  name: string;
  load: LoadKind;
}

export interface BoxContext {
  today: DayKey;
  unit: WeightUnit;
  rows: readonly TickRow[];
  /** Rows ticked already today. */
  kept?: readonly TickRow[];
  /** The user's own movements; the library's are known here. */
  moves: readonly OwnMovement[];
}

export interface BoxEdits {
  /** Words turned back into text (capture-parse spans). */
  cut: readonly CaptureSpan[];
  /** Cards left out, by key. */
  drop: readonly string[];
  /** Answers typed under a question that had none, by card key. */
  answers: Readonly<Record<string, string>>;
  /** Cards this text has given already, by key: a save that kept only some of them back. */
  saved: readonly string[];
}
export const NO_EDITS: BoxEdits = { cut: [], drop: [], answers: {}, saved: [] };

export type Tone = "plain" | "kept" | "must" | "habit" | "points";

export interface BoxCard {
  key: string;
  type: string;
  question: string;
  answer: string;
  /** Null while its answer is missing: then the question alone is kept, as a note. */
  content: IdeaContent | null;
}

interface Base {
  /** What saving does, in one line. */
  will: string;
  title?: string;
  more?: string;
  tone: Tone;
  /** It can't be saved as it stands; `will` says why. */
  bad?: boolean;
}

export type Reading = Base &
  (
    | { kind: "find"; q: string }
    | { kind: "weight"; line: string }
    /** `minutes`, `often`: how its practice starts, by its own words (goal-own.ts), until the user changes it. */
    | { kind: "goal"; goal: string; minutes: number; often: OwnPlan["recurrence"] }
    /** `line`: the whole line. `keep`: it says more than the word, so it is kept as a note as well. */
    | { kind: "mood"; word: string; valence: number; energy: number; line: string; keep: boolean }
    | { kind: "lift"; lift: Lift | null; tick: TickRow | null }
    | { kind: "walk"; session: RawSessionInput; tick: TickRow | null }
    /** `ago`: days back, 0 for today. */
    | { kind: "place"; name: string; day: DayKey; ago: number; ratings: Partial<Ratings> }
    | { kind: "tick"; row: TickRow | null; minutes: number | null }
    /** `rest`: what one save can't take, kept in the box after it. */
    | { kind: "task"; /** `asNew`: a new task, whatever row the server would find for its words. */ lines: { text: string; reverted: CaptureSpan[]; asNew?: true }[]; parsed: ParsedCapture[]; rest: string }
    /** `left`: words no card came from (a bare link), part of `rest`. */
    | { kind: "card"; cards: BoxCard[]; gone: number; topic: string | null; left: string[]; rest: string }
  );

export interface Lift {
  key: string;
  name: string;
  sets: number;
  reps: number;
  /** Kilograms, or null for body weight alone. */
  kg: number | null;
}

// ── Words ─────────────────────────────────────────────────────────────────

export const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** "15 min", "1 h 3 min". */
export function spanOf(minutes: number): string {
  const m = Math.max(1, Math.round(minutes));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** "20 min, every day": how a goal's practice is said before it is one. */
const paceOf = (minutes: number, often: OwnPlan["recurrence"]): string => rhythmWords({ minutes, recurrence: often }).replace(" min ", " min, ");

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Wed 30 Dec", with its year once that isn't this one. */
export function dateOf(day: DayKey, today: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}${day.slice(0, 4) === today.slice(0, 4) || daysBetween(today, day) < 180 ? "" : ` ${y}`}`;
}
/** "Today", "Tomorrow", else the date. */
export function dayOf(day: DayKey, today: DayKey): string {
  return day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : dateOf(day, today);
}

// ── The shapes ────────────────────────────────────────────────────────────

const VERB =
  /^(call|ring|email|buy|book|pay|send|fix|clean|wash|write|finish|ask|meet|order|pick|return|cancel|check|text|go|get|make|message|renew|submit|reply|print|take|bring|visit|plan|prepare|organi[sz]e|tidy|cook|post|walk|feed|water|charge|collect|drop|update|review|reach|see|study|practi[sc]e|move|sort|read|install|replace|return|sign|file|start|set up|follow up)\b/i;
/** What a person sets out to do ("drink more water", "be patient"): to do, and never the name of a thing. One word alone ("sleep") still is one. */
const ACTION = /^(?:learn|drink|eat|stop|quit|save|sleep|lose|gain|be|become|improve|build|train|stretch|meditate|journal|wake|spend|try|do)\s+(?=\S)/i;
/** Two words that open with one of these are as often a term: "sleep apnea", "train station". */
const TERM_TOO = /^(?:sleep|train|stretch|drink|journal|gain|spend)\s+\S+$/i;
/** "never split the difference": a rule to remember, not the name of a thing. */
const RULE = /^(?:never|always|do\s+not|don['’]?t)\s+(?=\S)/i;
const ACTION_WORDS_MAX = 8;
/** Some of those name a thing as well: "Sleep debt builds up", "Journal entries need a debit" say what is so. */
const NOUN_TOO = /^(?:sleep|train|journal|drink|stretch|stop|learn)$/i;
const SMALL = /^(?:more|less|the|my|a|an|to|for|by|at|in|on|of|this|today|tonight|tomorrow|before|after|until|every|each|and|or|from|with|without|once|twice|how|what|why|well)$/i;
function isFact(t: string): boolean {
  const [first, name, next = "", after = ""] = t.split(/\s+/);
  if (!after || !NOUN_TOO.test(first) || SMALL.test(name) || SMALL.test(next)) return false;
  const one = !/[^s]s$/i.test(name);
  return isActing(name) || isActing(next) || (one ? /[^s]s$/i.test(next) && !SMALL.test(after) : verbsIn(`they ${next}`) > 0);
}
const CLOCK = /\b\d{1,2}(:\d\d)?\s?(am|pm)\b/i;
const DID = /^(?:i(?:['’]ve| have)?\s+)?(?:just\s+)?(?:did|done with|done|finished|completed|x)\s+(?=\S)/i;
/** "did not run", "didn't", "did you call": nothing was done. */
const DID_NOT = /^(?:i\s+)?(?:did\s+(?:not|you|i|we|they|he|she|it)\b|didn['’]?t\b)/i;
/** "done is better than perfect": it says something about being done. */
const DONE_IS = /^(?:done|finished|completed)\s+(?:is|are|was|were|beats?)\b/i;
const ASKS = /^(?:what|who|whom|whose|why|how|when|where|which|do|does|did|is|are|was|were|can|should)\b[^]*\?\s*$/i;
const DID_LAST = /\s+(?:is |are )?(?:done|finished)[.!]*$/i;
const FIND = /^(?:find|search(?: for)?|look for)\b\s*|^\?\s*/i;
const GOAL = /^(?:goal|aim)\s*:\s*/i;
/** The words a wish opens with. What follows them is the goal; "I will learn" keeps its verb. */
const WISH = /^(?:i\s+(?:really\s+)?want\s+to|i(?:['’]d|\s+would)\s+(?:really\s+)?like\s+to|my\s+goal\s+is(?:\s+to)?|i(?:['’]ll|\s+will)(?=\s+learn\b))(?:\s+|$)/i;
const IDEA = /^(?:idea|card)\s*:\s*/i;
const BARE_WEIGHT = /^\d{2,3}(?:[.,]\d+)?$/;
const WEIGHED = /^(?:i\s+)?(?:weigh(?:ed)?|weight)\s*(?:is|was|in at|at|:)?\s*(\d{2,3}(?:[.,]\d+)?)\s*(kgs?|lbs?)?$/i;
const LIFT = /^(.+?)\s+(\d{1,2})\s*[x×]\s*(\d{1,3})(?:\s*(?:at|@)?\s*(\d+(?:[.,]\d+)?)\s*(kgs?|lbs?)?)?$/i;
const WENT = /^(?:i\s+)?(walked|ran|cycled|swam|rowed|hiked)\b(.*\d.*)$/i;
const AT = /^(?:at|went to|ate at)\s+(?=[\p{L}\d])/iu;
const RATED = /\b(food|service|premises|parking)\s*:?\s*([1-5])(?:\s*\/\s*5\b)?(?![\d/]|[.,]\d)/gi;
/** A rating RATED can't take: "food 4.5", "food 8/10". */
const RATED_ELSE = /\b(?:food|service|premises|parking)\s*:?\s*\d/i;
/**
 * A view's ratings, by the names the form gives them. Only as the last thing on the line: "view" and "access" are in the
 * names of places ("Harbour View 2") and in plain talk ("went to view 3 houses").
 */
const SCENE_WORD = "getting there|worth the trip|view|calm|access|worth";
const SCENE_END = new RegExp(`(?:(?:^|[\\s,;]+)(?:and\\s+)?(?:${SCENE_WORD})\\s*:?\\s*[1-5](?:\\s*/\\s*5)?)+\\s*(?:today)?[.!]*$`, "i");
const SCENE = new RegExp(`(${SCENE_WORD})\\s*:?\\s*([1-5])`, "gi");
/** One it can't take there: "view 4.5", "view 8/10". */
const SCENE_ELSE = new RegExp(`[\\s,;](?:${SCENE_WORD})\\s*:?\\s*\\d+(?:[.,]\\d+|\\s*/\\s*\\d+)\\s*[.!]*$`, "i");
const SCENE_KEY: Readonly<Record<string, RatingKey>> = { "getting there": "access", "worth the trip": "worth" };

/** "Bald Rock view 5, calm 4" → the name, and the ratings after it. */
function sceneOf(t: string): { name: string; ratings: Partial<Ratings> } {
  const end = SCENE_END.exec(t);
  const name = end ? t.slice(0, end.index).trim() : t;
  if (!end || !name) return { name: t, ratings: {} };
  return { name, ratings: Object.fromEntries([...end[0].matchAll(SCENE)].map(([, w, n]) => [SCENE_KEY[w.toLowerCase()] ?? w.toLowerCase(), Number(n)])) };
}
const SENTENCES = /[.?!]\s+\S/;
const SAYS = /\b(is|are|was|were|means)\b/i;

const ASKS_ANYTHING = /\?\s*$/;

/** How each area of the mood grid is written down when only a word is given: two steps out from its centre. */
const AREAS: Readonly<Record<FeltArea, { valence: number; energy: number; name: string }>> = {
  tense: { valence: -2, energy: 2, name: "Tense, wired" },
  excited: { valence: 2, energy: 2, name: "Excited, upbeat" },
  low: { valence: -2, energy: -2, name: "Low, drained" },
  calm: { valence: 2, energy: -2, name: "Calm, content" },
  middle: { valence: 0, energy: 0, name: "In the middle" },
};

/** Mood is offered beside the other kinds for a line that says a feeling first. */
export const canBeMood = (text: string): boolean => !!feelingIn(text)?.word;

/** A day gone by, in words, and the text without it: "yesterday", "last night", "on monday", "last friday". Null when none is said. */
function pastIn(t: string, today: DayKey): { day: DayKey; rest: string } | null {
  const m = /\b(?:yesterday|last night)\b(?!['’]s)/i.exec(t) ?? /\b(?:on|last)\s+(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|sday|rsday|urday)?\b(?=[\s.,!]*$)/i.exec(t);
  if (!m) return null;
  const rest = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, " ").trim();
  if (!m[1]) return { day: addDays(today, -1), rest };
  const want = WEEKDAYS.findIndex((d) => m[1].toLowerCase().startsWith(d.toLowerCase()));
  const [y, mo, d] = today.split("-").map(Number);
  const now = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return { day: addDays(today, -((now - want + 7) % 7 || 7)), rest };
}
const pastWord = (day: DayKey, today: DayKey) => (day === addDays(today, -1) ? "yesterday" : dateOf(day, today));

const linesOf = (t: string) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

const num = (s: string) => Number(s.replace(",", "."));

// ── Matching a row on today's list ────────────────────────────────────────

const STOP = new Set("the and for with did done finished today this that all some have been was were are from into out off get got our your his her its just now then about min mins minutes".split(" "));
const stem = (w: string) => (w.length > 4 && w.endsWith("es") && /(?:sh|ch|ss|x)es$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** Said about when or how it was done, not what: they needn't be in the title. */
const ASIDE = new Set("morning afternoon evening tonight already finally again also quick quickly".split(" "));
const wordsOf = (t: string) => [...new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !/^\d+[a-z]*$/.test(w) && !STOP.has(w)).map(stem))];

/** The numbers in it that say which one ("lesson 5"), not how long it took. */
const numbersOf = (t: string) => (t.replace(/\d+(?:[.,]\d+)?\s*(?:h|hrs?|hours?|m|mins?|minutes?)\b/gi, " ").match(/\d+(?:[.,]\d+)?/g) ?? []).map(num);
/** Two numbered things apart: "lesson 5" is not "Lesson 4". A title with no number takes any ("5 pushups"). */
const otherNumber = (typed: string, title: string) => {
  const [said, has] = [numbersOf(typed), numbersOf(title)];
  return has.length > 0 && said.some((n) => !has.includes(n));
};

/** The row the typed words are about, or null: every one of them must be in its title, so "did call mum" never ticks "Call the bank". */
export function rowFor(typed: string, rows: readonly TickRow[]): TickRow | null {
  const said = wordsOf(typed);
  if (said.length === 0) return null;
  let best: { row: TickRow; hits: number; share: number } | null = null;
  for (const row of rows) {
    const title = wordsOf(row.title);
    const hits = said.filter((w) => title.includes(w)).length;
    if (hits === 0 || said.some((w) => !title.includes(w) && !ASIDE.has(w)) || otherNumber(typed, row.title)) continue;
    const share = hits / title.length;
    if (!best || hits > best.hits || (hits === best.hits && share > best.share)) best = { row, hits, share };
  }
  return best?.row ?? null;
}

// ── A lift, a walk ────────────────────────────────────────────────────────

function moveOf(name: string, ctx: BoxContext): OwnMovement | null {
  const tries = [name, name.replace(/s$/i, ""), name.replace(/es$/i, "")].map((n) => normNameOf(n));
  for (const n of tries) {
    const own = ctx.moves.find((m) => normNameOf(m.name) === n);
    if (own) return own;
    const lib = libraryNameClash(n);
    if (lib) return { key: lib.key, name: lib.name, load: lib.load };
  }
  return null;
}

function liftOf(t: string, ctx: BoxContext): { typed: string; move: OwnMovement | null; sets: number; reps: number; kg: number | null; said: string } | null {
  const m = LIFT.exec(t);
  if (!m) return null;
  const unit: WeightUnit = m[5] ? (m[5].toLowerCase().startsWith("lb") ? "lb" : "kg") : ctx.unit;
  const load = m[4] ? num(m[4]) : null;
  return {
    typed: m[1].trim(),
    move: moveOf(m[1].trim(), ctx),
    sets: Number(m[2]),
    reps: Number(m[3]),
    kg: load === null ? null : unit === "lb" ? load / fromKg(1, "lb") : load,
    said: `${many(Number(m[2]), "set")} of ${m[3]}${m[4] ? ` at ${num(m[4])} ${unit}` : ""}`,
  };
}

const WENT_AS: Readonly<Record<string, { kind: string; noun: string; stems: string }>> = {
  walked: { kind: "WALK", noun: "Walk", stems: "walk" },
  hiked: { kind: "WALK", noun: "Walk", stems: "walk hike" },
  ran: { kind: "RUN", noun: "Run", stems: "run" },
  cycled: { kind: "CYCLE", noun: "Ride", stems: "cycle ride bike" },
  swam: { kind: "SWIM", noun: "Swim", stems: "swim" },
  rowed: { kind: "ROW", noun: "Row", stems: "row" },
};

/** "40 min", "1h30m", "1 h 30", "25:30 min", "1:05:20", "an hour and a half". */
function minutesIn(t: string): number | null {
  const clock = /\b(\d{1,2}):(\d\d)(?::(\d\d))?\s*(h|hr|hrs|hours?)?\b/i.exec(t);
  if (clock) {
    const [a, b, c] = [Number(clock[1]), Number(clock[2]), clock[3] === undefined ? null : Number(clock[3])];
    return c !== null ? a * 60 + b + c / 60 : clock[4] ? a * 60 + b : a + b / 60;
  }
  if (/\ban hour and a half\b/i.test(t)) return 90;
  if (/\bhalf an hour\b/i.test(t)) return 30;
  const both = /(\d+)\s*h(?:rs?|ours?)?\s*(?:and\s*)?(\d{1,2})(?:\s*(?:m|min|mins|minutes?))?\b/i.exec(t);
  if (both) return Number(both[1]) * 60 + Number(both[2]);
  const h = /(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?)\b/i.exec(t);
  const min = /(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minutes?)\b/i.exec(t);
  if (h || min) return (h ? num(h[1]) * 60 : 0) + (min ? num(min[1]) : 0);
  return /\ban hour\b/i.test(t) ? 60 : null;
}

function wentOf(t: string): { verb: string; km: number | null; min: number | null } | null {
  const m = WENT.exec(t);
  if (!m) return null;
  const rest = m[2];
  const verb = m[1].toLowerCase();
  const km = /(\d+(?:[.,]\d+)?)\s*(?:km|kms|k|kilomet(?:re|er)s?)\b(?!\s*steps)/i.exec(rest);
  // "swam 1000 m": metres, as a pool and a rowing machine count. Anywhere else a lone "m" is minutes.
  const metres = /(\d{2,5})\s*(?:metres|meters)\b/i.exec(rest) ?? (verb === "swam" || verb === "rowed" ? /(\d{3,5})\s*m\b/i.exec(rest) : null);
  // The distance goes first: in "1h 20 km" the 20 is no minutes.
  const left = [km, metres].reduce((s, d) => (d ? s.replace(d[0], " , ") : s), rest);
  return { verb, km: km ? num(km[1]) : metres ? Number(metres[1]) / 1000 : null, min: minutesIn(left) };
}

// ── Tasks ─────────────────────────────────────────────────────────────────

/** A line that is about a feeling, or asks for people to talk to, is nothing finished whatever it opens with. */
const isHeavy = (t: string) => needsPeople(t) || !!feelingIn(t);
const ticksOf = (t: string) => DID.test(t) && !isHeavy(t) && !DID_NOT.test(t) && !DONE_IS.test(t) && !/\?\s*$/.test(t) && !/^x\s+\d/i.test(t);
/** Nothing done says so itself in the parser's own words, so it is written its way before it is read and sent. */
const asDone = (t: string) => `x ${t.replace(DID, "")}`;

/** The words a task is read from: where the spans of BoxEdits.cut count. */
export const bareTask = (t: string) => t.trim().replace(GOAL, "").replace(IDEA, "").replace(WISH, "");

function taskLine(t: string, ctx: BoxContext, cut: readonly CaptureSpan[]): { text: string; reverted: CaptureSpan[] } {
  if (ticksOf(t)) return { text: asDone(t), reverted: [] };
  // Asked for as a task all the same: every word stays a word.
  if (needsPeople(t) || (DID.test(t) && isHeavy(t))) return { text: t, reverted: [{ start: 0, end: t.length }] };
  // Asked for as a task, a goal, an idea or a wish loses its opening; a weight stays words.
  const bare = bareTask(t);
  if (weighInOf(bare, [], ctx.today, ctx.unit)) return { text: bare, reverted: [{ start: 0, end: bare.length }] };
  return { text: bare, reverted: [...cut] };
}

/** The lines past the ones one save takes, as they were typed. */
const restOf = (t: string, taken: number) => linesOf(t).filter((x) => splitPastedLines(x).lines.length > 0).slice(taken).join("\n");

const parsedOf = (l: { text: string; reverted: CaptureSpan[] }, ctx: BoxContext) => parseCapture(l.text, { today: ctx.today, reverted: l.reverted });

// ── The kind ──────────────────────────────────────────────────────────────

/** A bare number is a weight only where a person's is: "12" and "999" are not. */
const likely = (n: number, unit: WeightUnit) => (unit === "kg" ? n >= 30 && n <= 250 : n >= 66 && n <= 550);

/** The goal a line holds, in the user's own words but for "goal:" and "I want to". */
const goalIn = (t: string) => capital(t.trim().replace(GOAL, "").replace(WISH, "").trim());
const GOAL_CHARS = { min: 3, max: 300 } as const;
/** Goal is offered beside the other kinds only for a line that could be one. */
export function canBeGoal(text: string): boolean {
  const n = goalIn(text).length;
  return !text.trim().includes("\n") && !needsPeople(text) && n >= GOAL_CHARS.min && n <= GOAL_CHARS.max;
}
/** "I want to call mum tomorrow", "I want to walk every day" are for the list; "I want to read 12 books by december" is a goal. */
function forTheList(t: string, ctx: BoxContext): boolean {
  const p = parsedOf({ text: bareTask(t), reverted: [] }, ctx);
  return CLOCK.test(t) || !!p.recurrence || (!!p.dueDay && p.dueKind !== "DEADLINE");
}

/** "I feel tired. Book a blood test on Monday at 9am": the feeling comes with something to do on a day, which belongs on the list. */
const withATask = (t: string, ctx: BoxContext): boolean => t.split(/[.,;!?]\s+|\s+(?:and|so)\s+/).slice(1).some((x) => VERB.test(x)) && forTheList(t, ctx);

export function kindOf(text: string, ctx: BoxContext): BoxKind {
  const t = text.trim();
  if (needsPeople(t)) return "mood";
  if (FIND.test(t)) return "find";
  if (weighInOf(t, [], ctx.today, ctx.unit) || WEIGHED.test(t) || (BARE_WEIGHT.test(t) && likely(num(t), ctx.unit))) return "weight";
  if (GOAL.test(t) && t.replace(GOAL, "")) return "goal";
  if (IDEA.test(t)) return "card";
  // Still a goal while only its opening is typed: then it says what is missing.
  if (WISH.test(t) && !t.includes("\n") && goalIn(t).length <= GOAL_CHARS.max && !ASKS_ANYTHING.test(t)) return forTheList(t, ctx) ? "task" : "goal";
  // What stands under a feeling is kept with it, as its note.
  if (feelingIn(t)) return !t.includes("\n") && withATask(t, ctx) ? "task" : "mood";
  const lift = liftOf(pastIn(t, ctx.today)?.rest ?? t, ctx);
  if (lift && (lift.move || (lift.kg !== null && !VERB.test(t)))) return "lift";
  if (wentOf(t)) return "walk";
  RATED.lastIndex = 0;
  if (AT.test(t) && (RATED_ELSE.test(t) || RATED.test(t))) return "place";
  if (AT.test(t)) {
    const rest = (pastIn(t, ctx.today)?.rest ?? t).replace(AT, "").trim();
    const scene = sceneOf(rest);
    if (Object.keys(scene.ratings).length > 0 ? !CLOCK.test(scene.name) : SCENE_ELSE.test(rest) && !CLOCK.test(rest)) return "place";
  }
  const lines = linesOf(t);
  if (lines.length > 1) return lines.every((x) => VERB.test(splitPastedLines(x).lines[0] ?? x)) || (lines.every((x) => /^(?:[-*•]|\[ ?\])\s/.test(x)) && lines.every((x) => x.length <= 80 && !SAYS.test(x))) ? "task" : "card";
  if (ticksOf(t)) return rowFor(t.replace(DID, ""), ctx.rows) ? "tick" : "task";
  if (DID_LAST.test(t) && rowFor(t.replace(DID_LAST, ""), ctx.rows)) return "tick";
  // A question is one to learn, whatever the task grammar makes of its mark.
  if (DID_NOT.test(t) || SENTENCES.test(t) || t.includes("::") || ASKS.test(t)) return "card";
  if (VERB.test(t) || CLOCK.test(t)) return "task";
  if (ACTION.test(t) && !RULE.test(t) && !SAYS.test(t) && !isFact(t) && !/[,;:=]/.test(t) && t.split(/\s+/).length <= ACTION_WORDS_MAX) return "task";
  const p = parsedOf({ text: t, reverted: [] }, ctx);
  // "The invoice is due Friday" is a task; "The Second World War was in 1939" is not.
  return p.tokens.length > 0 && (!SAYS.test(t) || /\bdue\b/i.test(t)) ? "task" : "card";
}

/** A line for each thing the box can do, the ones the app is for first: a feeling, a goal, a fact, a habit, a place. */
export const TRIES: readonly string[] = [
  "feeling tired",
  "I want to learn guitar",
  "Inflation is when prices rise over time",
  "stretch 10m every day",
  "at Pho Hung food 5 service 4",
  "call the bank tomorrow 15m",
  "walked 3 km in 40 min",
  "squat 3x8 60kg",
  "74.6 kg",
  "find inflation",
];

// ── The preview ───────────────────────────────────────────────────────────

const FORMS: Readonly<Record<string, string>> = { SHORT: "Question", CLOZE: "Fill the gap", NUMERIC: "Number", LIST: "List", ORDER: "Steps in order", FORMULA: "Formula" };

function faceOf(s: AddContentState): { type: string; question: string; answer: string } {
  const type = FORMS[s.type] ?? "Card";
  switch (s.type) {
    case "CLOZE":
      return { type, question: s.clozeText.replace(/\{\{.+?\}\}/g, "____"), answer: [...s.clozeText.matchAll(/\{\{(.+?)\}\}/g)].map((m) => m[1]).join(", ") };
    case "LIST":
      return { type, question: s.listPrompt, answer: s.listItems.filter(Boolean).join(", ") };
    case "ORDER":
      return { type, question: s.orderPrompt, answer: s.orderItems.filter(Boolean).join(", then ") };
    case "NUMERIC":
      return { type, question: s.numericPrompt, answer: `${s.numericValue} ${s.numericUnit}`.trim() };
    case "FORMULA":
      return { type, question: s.formulaQuestion, answer: s.formulaAnswer };
    default:
      return { type, question: s.shortQuestion, answer: s.shortAnswer };
  }
}

/**
 * A few words that only name something ("compound interest"), so a card of them needs a question of its own. Words the
 * rules for a note can cut a card from ("discipline equals freedom") are left to those.
 */
const isFewWords = (t: string): boolean =>
  !(DID_NOT.test(t) || t.split(/\s+/).length > 4 || /[.:=\n?!]/.test(t) || /\b(is|are|was|were|means|has|have)\b/i.test(t) || /^https?:/i.test(t)) && cardsOfNote(t).kind !== "cards";

/** The few words are a thing to do or a rule: "What is never split the difference?" would ask nothing. */
const isThought = (t: string): boolean => RULE.test(t) || isHeavy(t) || (ACTION.test(t) && !TERM_TOO.test(t));
/** So it is finished from its first words, as a note is (note-card.ts): “Never split…”. */
function thoughtOf(t: string): string {
  const words = t.split(/\s+/);
  return `Finish the thought: “${words.slice(0, words.length > 3 ? 2 : 1).join(" ")}…”`;
}

/** The question a name stands for. */
function subjectOf(t: string): string {
  const keep = (/^(?!The |An? )[A-Z][a-z]+ [A-Z]/.test(t) && !/^[A-Z][a-z]+ [A-Z]{2}/.test(t)) || /^[A-Z]{2}/.test(t);
  return `What is ${keep ? t : lowerFirst(t)}?`;
}

/** The key of the one card a few words make: their own, so another one never takes its answer. */
const subjectKey = (t: string) => `subject:${t.toLowerCase()}`;

function cardReading(typed: string, edits: BoxEdits): Reading {
  const t = typed.replace(IDEA, "").trim();
  const base = { kind: "card" as const, tone: "points" as const, cards: [] as BoxCard[], gone: 0, topic: null, left: [] as string[], rest: "" };
  if (t.length > SPLIT_MAX_CHARS) return { ...base, will: `That's ${t.length.toLocaleString("en-US")} characters. Keep it under ${SPLIT_MAX_CHARS.toLocaleString("en-US")}`, bad: true };
  // As typed: "e^x" and "pH" are wrong with a capital.
  const answerOf = (key: string) => (edits.answers[key] ?? "").trim();
  if (!t) return { ...base, will: "Write it in a few words", bad: true };
  if (isFewWords(t)) {
    const key = subjectKey(t);
    if (isThought(t)) {
      const whole = capital(t);
      const question = thoughtOf(whole);
      return { ...base, will: "Makes a card", cards: [{ key, type: FORMS.SHORT, question, answer: whole, content: { type: "SHORT", question, answer: escapeShortAnswer(whole), caseSensitive: false } }] };
    }
    const ask = subjectOf(t);
    const answer = answerOf(key);
    return { ...base, will: "Makes a card", cards: [{ key, type: FORMS.SHORT, question: ask, answer, content: answer ? { type: "SHORT", question: ask, answer, caseSensitive: false } : null }] };
  }
  const split = splitIdea(t);
  const left = [...split.left];
  const read = split.cards.slice(0, SPLIT_MAX_CARDS).flatMap((c): BoxCard[] => {
    let state = savedState(c);
    // Only a question can wait for its answer; anything else half read is no card.
    if (missingOf(state) === "Add the answer" && state.type === "SHORT") state = { ...state, shortAnswer: answerOf(c.key) };
    else if (missingOf(state)) {
      left.push(c.source);
      return [];
    }
    const face = faceOf(state);
    if (face.question.trim()) return [{ key: c.key, ...face, content: contentOfAddState(state) }];
    left.push(c.source);
    return [];
  });
  const all = read.filter((c) => !edits.saved.includes(c.key));
  const cards = all.filter((c) => !edits.drop.includes(c.key));
  const beyond = split.cards.length - SPLIT_MAX_CARDS;
  const will = all.length === 0 ? "There's no card in that yet" : cards.length === 0 ? "No cards left to save" : `Makes ${cards.length === 1 ? "a card" : many(cards.length, "card")}${beyond > 0 ? `, the first ${SPLIT_MAX_CARDS}. Save the rest after` : ""}`;
  return { ...base, will, cards, gone: all.length - cards.length, topic: split.topic, left, rest: [...left, ...split.cards.slice(SPLIT_MAX_CARDS).map((c) => c.source)].join("\n"), ...(cards.length === 0 ? { bad: true } : {}) };
}

const ANOTHER_DAY = "This ticks off today only. Yesterday's list is in See all";
const NEEDS_A_DAY = "A must needs a day. Without one it's saved as an ordinary task.";

/** Where a parsed task goes, as one line. */
export function taskWill(p: ParsedCapture, today: DayKey): { will: string; tone: Tone } {
  if (p.doneNow) return { will: "Adds it as already done", tone: "kept" };
  if (p.kind === "GOAL") return { will: "Adds a goal to the board", tone: "points" };
  if (p.recurrence) return { will: p.compulsory ? "Adds a must that repeats" : "Adds a habit", tone: p.compulsory ? "must" : "habit" };
  const tone: Tone = p.compulsory ? "must" : "plain";
  const thing = p.compulsory ? "a must" : "a task";
  if (!p.dueDay) return { will: `Adds ${thing} with no day. It waits in Anytime`, tone };
  const when = dayOf(p.dueDay, today);
  return { will: `Adds ${thing} ${p.dueKind === "DEADLINE" ? "due" : "for"} ${/^To/.test(when) ? lowerFirst(when) : when}`, tone };
}

export function readBox(text: string, kind: BoxKind, ctx: BoxContext, edits: BoxEdits = NO_EDITS): Reading {
  const t = text.trim();
  switch (kind) {
    case "find": {
      const q = t.replace(FIND, "").trim();
      return { kind, q, tone: "plain", will: q.length < 2 ? "Type a word to find" : "", bad: true };
    }
    case "weight": {
      const w = WEIGHED.exec(t);
      const typed = BARE_WEIGHT.test(t) ? `weight ${t} ${ctx.unit}` : w ? `weight ${w[1]} ${w[2] ?? ctx.unit}` : t;
      const read = weighInOf(typed, [], ctx.today, ctx.unit);
      if (!read) {
        const [lo, hi] = [Math.ceil(fromKg(MIN_KG, ctx.unit)), Math.floor(fromKg(MAX_KG, ctx.unit))];
        return { kind, line: typed, tone: "plain", will: `Type a weight between ${lo} and ${hi} ${ctx.unit}`, bad: true };
      }
      return { kind, line: typed, tone: "plain", will: `Saves your weight${read.day === ctx.today ? "" : " for yesterday"}`, title: formatWeight(read.kg, weighInUnit(read, ctx.unit)) };
    }
    case "goal": {
      const goal = goalIn(t);
      const pace = { minutes: OWN_MINUTES_DEFAULT, often: ownRhythmOf(goal, "") };
      if (goal.length < GOAL_CHARS.min || goal.length > GOAL_CHARS.max) return { kind, goal, ...pace, tone: "points", will: goal.length < GOAL_CHARS.min ? "Say the goal in a few words" : `Keep the goal under ${GOAL_CHARS.max} characters`, bad: true };
      return { kind, goal, ...pace, tone: "points", will: `New goal: ${paceOf(pace.minutes, pace.often)}`, title: goal };
    }
    case "mood": {
      const no = (will: string): Reading => ({ kind, word: "", valence: 0, energy: 0, line: t, keep: false, tone: "plain", will, bad: true });
      // No check-in and no quote for this one: the box shows the people to talk to.
      if (needsPeople(t)) return no("Nothing is saved or sent. Your words stay in this box");
      const f = feelingIn(t);
      // One word it doesn't know ("feeling meh") is one word already: it says which ones it does.
      if (!f?.word || !f.area) return no(f?.alone ? "Try a word like sad, worried, calm or happy" : "Say how you feel in one word");
      if (t.length > NOTE_MAX_CHARS) return no(`Keep it under ${NOTE_MAX_CHARS.toLocaleString("en-US")} characters`);
      const a = AREAS[f.area];
      const keep = !f.alone;
      return { kind, word: f.word, valence: a.valence, energy: a.energy, line: t, keep, tone: "plain", will: keep ? "Logs how you feel, and keeps your words as a note" : "Logs how you feel", title: f.word, more: a.name };
    }
    case "lift": {
      const past = pastIn(t, ctx.today);
      const l = liftOf(past?.rest ?? t, ctx);
      const no = (will: string): Reading => ({ kind, lift: null, tick: null, tone: "kept", will, title: capital(l?.typed ?? t), more: l?.said, bad: true });
      if (!l) return no("Write it like squat 3x8 60kg");
      if (past) return no("This logs today's training. Log another day in Body");
      if (!l.move) return no(`There's no exercise called ${l.typed} yet. Add it in Body first`);
      if (l.sets < 1 || l.sets > 12) return no("Between 1 and 12 sets");
      if (l.reps < SET_LIMITS.REPS_MIN || l.reps > SET_LIMITS.REPS_MAX) return no(`Between ${SET_LIMITS.REPS_MIN} and ${SET_LIMITS.REPS_MAX} reps`);
      if (l.move.load === "TIME" || l.move.load === "CARRY") return no(`${l.move.name} is counted in time or distance. Log it in Body`);
      if (l.kg === null && l.move.load !== "BW") return no("Add the weight, like 60kg");
      if (l.kg !== null && !(l.kg > 0 && l.kg <= SET_LIMITS.WEIGHT_MAX_KG)) return no(`A weight up to ${SET_LIMITS.WEIGHT_MAX_KG} kg`);
      const exercise = ctx.rows.filter((r) => r.exercise);
      const tick = rowFor(l.typed, exercise) ?? rowFor(l.move.name, exercise);
      return {
        kind,
        lift: { key: l.move.key, name: l.move.name, sets: l.sets, reps: l.reps, kg: l.kg },
        tick,
        tone: "kept",
        will: tick ? `Logs it and ticks off ${tick.title}` : "Logs your training",
        title: l.move.name,
        more: l.said,
      };
    }
    case "walk": {
      const w = wentOf(t);
      const as = w ? WENT_AS[w.verb] : null;
      const more = w ? [w.km !== null && `${w.km} km`, w.min !== null && spanOf(w.min)].filter(Boolean).join(" in ") : undefined;
      const past = pastIn(t, ctx.today);
      const session: RawSessionInput = { kind: as?.kind ?? "WALK", angleDeg: 0, ...(past ? { day: past.day } : {}), ...(w?.km != null ? { distanceKm: w.km } : {}), ...(w?.min != null ? { durationMin: w.min } : {}) };
      const no = (will: string): Reading => ({ kind, session, tick: null, tone: "kept", will, title: as?.noun, more, bad: true });
      if (!w || !as) return no("Write it like walked 3 km in 40 min");
      if (w.min === null) return no("Add the time, like 40 min");
      if (w.km === null && as.kind !== "CYCLE") return no("Add the distance, like 3 km");
      const clean = cleanSessionInput(session, ctx.today);
      if (!clean.ok) return no(clean.error.replace(/\.$/, ""));
      const exercise = ctx.rows.filter((r) => r.exercise);
      // Only today's session can be today's habit.
      const row = past ? null : (as.stems.split(" ").map((s) => rowFor(s, exercise)).find(Boolean) ?? null);
      // The server's own rule (a run under 5 km/h, anything under 5 minutes): never promise a tick it will refuse.
      const refused = sessionRefusalOf(clean.value);
      if (row && refused) return { kind, session, tick: null, tone: "kept", will: `Logs it, but ${row.title} stays open: ${sessionRefusalLineOf(clean.value.kind, refused).replace(/^Recorded · /, "")}`, title: as.noun, more };
      const tick = row;
      return { kind, session, tick, tone: "kept", will: past ? `Logs it for ${pastWord(past.day, ctx.today)}` : tick ? `Logs it and ticks off ${tick.title}` : "Logs your training", title: as.noun, more };
    }
    case "place": {
      const ratings: Partial<Ratings> = {};
      const past = pastIn(t, ctx.today);
      const day = past?.day ?? ctx.today;
      const ago = daysBetween(day, ctx.today);
      const scene = sceneOf((past?.rest ?? t).replace(AT, "").trim());
      Object.assign(ratings, scene.ratings);
      const name = scene.name
        .replace(RATED, (_, k: string, n: string) => {
          ratings[k.toLowerCase() as keyof typeof ratings] = Number(n);
          return "";
        })
        .replace(/(?:^|\s)and(?=\s*$)/i, "")
        .replace(/[\s,;]+/g, " ")
        .trim();
      const more = capital(Object.entries(ratings).map(([k, n]) => `${RATING_LABELS[k as RatingKey].toLowerCase()} ${n}`).join(", "));
      const said = Object.keys(ratings) as RatingKey[];
      if (said.some((k) => KIND_RATINGS.scenery.includes(k)) && said.some((k) => !KIND_RATINGS.scenery.includes(k))) return { kind, name, day, ago, ratings, tone: "plain", will: "Rate it as a restaurant or as scenery, not both", bad: true };
      if (SCENE_ELSE.test(name) || RATED_ELSE.test(name)) return { kind, name, day, ago, ratings, tone: "plain", will: "Rate with a whole number from 1 to 5", bad: true };
      if (!name || name.length > 80) return { kind, name, day, ago, ratings, tone: "plain", will: name ? "Keep the name under 80 characters" : "Name the place", bad: true };
      return { kind, name: capital(name), day, ago, ratings, tone: "plain", will: `Saves a visit${past ? ` for ${pastWord(day, ctx.today)}` : ""}`, title: capital(name), more };
    }
    case "tick": {
      if (pastIn(t, ctx.today)) return { kind, row: null, minutes: null, tone: "kept", will: ANOTHER_DAY, bad: true };
      const row = rowFor(t.replace(DID, "").replace(DID_LAST, ""), ctx.rows);
      if (!row) return { kind, row, minutes: null, tone: "kept", will: "Nothing on today's list matches that", bad: true };
      const minutes = parsedOf({ text: asDone(t), reverted: [] }, ctx).estMinutes;
      return { kind, row, minutes, tone: "kept", will: "Ticks this off", title: row.title, ...(minutes ? { more: spanOf(minutes) } : {}) };
    }
    case "task": {
      const raw = linesOf(t).length > 1 ? splitPastedLines(t) : { lines: [t], truncated: false };
      const one = raw.lines.length === 1;
      // Said to be done, and no row of today: the server matches by the words alone, so "lesson 5" would tick "Lesson 4".
      const numbered = (x: string) => ticksOf(x) && numbersOf(x.replace(DID, "")).length > 0 && !rowFor(x.replace(DID, ""), ctx.rows);
      const lines = raw.lines.map((x) => ({ ...taskLine(x, ctx, one ? edits.cut : []), ...(numbered(x) || (one && kindOf(x, ctx) === "tick") ? { asNew: true as const } : {}) }));
      const already = one && numbered(t) ? rowFor(t.replace(DID, ""), ctx.kept ?? []) : null;
      const parsed = lines.map((l) => parsedOf(l, ctx));
      const all = linesOf(t);
      const rest = raw.truncated ? restOf(t, raw.lines.length) : "";
      const base = { kind, lines, parsed, rest };
      if (all.some((x) => ticksOf(x) && pastIn(x, ctx.today))) return { ...base, tone: "kept", will: ANOTHER_DAY, bad: true };
      // The task grammar takes any "did" for done.
      if (all.some((x) => DID_NOT.test(x) && !needsPeople(x))) return { ...base, tone: "plain", will: "That says it wasn't done. Write what there is to do", bad: true };
      if (already) return { ...base, tone: "kept", will: `${already.title} is ticked already`, bad: true };
      const tooLong = lines.find((l) => l.text.length > MAX_CAPTURE_CHARS);
      if (tooLong) return { ...base, tone: "plain", will: `That's too long for one task. Keep it under ${MAX_CAPTURE_CHARS} characters, or save it as a card`, bad: true };
      if (parsed.some((p) => !p.title.trim())) return { ...base, tone: "plain", will: "Say what the task is", bad: true };
      if (lines.length > 1) return { ...base, tone: "plain", will: `Adds ${raw.truncated ? `the first ${CAPTURE_BATCH_MAX}` : many(lines.length, "task")}${raw.truncated ? " tasks. Save the rest after" : ""}` };
      const p = parsed[0];
      return { ...base, ...taskWill(p, ctx.today), title: p.title, ...(p.compulsoryWarning ? { more: NEEDS_A_DAY } : {}) };
    }
    case "card":
      return cardReading(t, edits);
  }
}
