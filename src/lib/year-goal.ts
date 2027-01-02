/**
 * The year's goals: one main goal and two side goals a year, each broken down year → quarter → month → day
 * (docs/life-plan/year-goals-plan-2027-01-02.md, the version attacked twice).
 *
 * Here is what code decides and the model never does: every date, how many steps, how long, what has the day, how much a
 * body may take on, what a proof pays, and the words of a message. Each is worked out from what is stored, when asked:
 * a proof's day, above all, is never stored, since days off and a change of days move it.
 *
 * Pure and client-importable: no Prisma, no clock, no SDK.
 */
import { addDays, daysBetween, weekStartKeyOf, weekdayOf, type DayKey } from "./life-day";

// ── The three places ────────────────────────────────────────────────────────

/** 0 is the year's main goal, 1 and 2 its side goals. There is no fourth. */
export const SLOTS = [0, 1, 2] as const;
export type Slot = (typeof SLOTS)[number];
/** 1 is Monday. */
export const weekday = weekdayOf;
export const isSlot = (v: unknown): v is Slot => v === 0 || v === 1 || v === 2;
export const isMain = (slot: number): boolean => slot === 0;
export const slotWords = (slot: number): string => (isMain(slot) ? "Main goal" : "Side goal");

export const YEAR_KINDS = ["KNOW", "LANGUAGE", "SKILL", "BODY", "BUILD", "LIFE"] as const;
export type YearKind = (typeof YEAR_KINDS)[number];

export interface Span {
  from: DayKey;
  to: DayKey;
}
export interface MonthSpan extends Span {
  /** The calendar month it ends in, 1 to 12. */
  no: number;
  quarter: number;
  /** What its proof closes: the last month of a quarter has the quarter's, December's the year's. */
  closes: "MONTH" | "QUARTER" | "YEAR";
}
/** What the calendar needs to know of a goal. */
export interface Paced {
  slot: number;
  kind: YearKind;
  /** Weekdays practised on, 1 is Monday. */
  days: readonly number[];
  away: readonly Span[];
  hoursPerWeek?: number;
  /** Minutes by weekday, where the days differ. */
  times?: DayTimes | null;
}

// ── The calendar ────────────────────────────────────────────────────────────

const pad = (n: number): string => String(n).padStart(2, "0");
const firstOf = (y: number, m: number): DayKey => `${y}-${pad(m)}-01`;
const lastOfMonth = (y: number, m: number): DayKey => addDays(m === 12 ? firstOf(y + 1, 1) : firstOf(y, m + 1), -1);
export const inSpan = (s: Span, d: DayKey): boolean => s.from <= d && d <= s.to;

/** The year a goal set up today is for, and its first day. From 1 December it is next year's. */
export function yearFor(today: DayKey, placeTaken: (year: number) => boolean): { year: number; start: DayKey } {
  const [y, m] = today.split("-").map(Number);
  const tomorrow = addDays(today, 1);
  if (m < 12) return { year: y, start: tomorrow };
  return { year: y + 1, start: placeTaken(y) ? firstOf(y + 1, 1) : tomorrow };
}

export const MONTH_LEAST_DAYS = 10;
/** Practice days a first month has before its proof, at the least. */
export const MONTH_LEAST_PRACTICE = 3;

/** The goal's months, made once when it is confirmed: everything after looks them up. */
export function makeMonths(year: number, start: DayKey, goal: Pick<Paced, "slot" | "kind" | "days">): MonthSpan[] {
  const out: MonthSpan[] = [];
  let from = start;
  for (let m = 1; m <= 12; m++) {
    const to = lastOfMonth(year, m);
    if (to < start) continue;
    const span = { from, to };
    const days = practiceDays(span, { ...goal, away: [] });
    const before = days.indexOf(proofDayOf(span, { ...goal, away: [] }) ?? "");
    const short = out.length === 0 && m < 12 && (daysBetween(from, to) + 1 < MONTH_LEAST_DAYS || before < MONTH_LEAST_PRACTICE);
    // Too short to prove anything: its days belong to the month after.
    if (short) continue;
    out.push({ ...span, no: m, quarter: Math.ceil(m / 3), closes: m === 12 ? "YEAR" : m % 3 === 0 ? "QUARTER" : "MONTH" });
    from = addDays(to, 1);
  }
  // A first quarter with no whole calendar month in it belongs to the quarter after.
  const first = out[0]?.quarter;
  const whole = out.some((x) => x.quarter === first && x.from <= firstOf(year, x.no));
  if (first !== undefined && first < 4 && !whole) for (const x of out) if (x.quarter === first) Object.assign(x, { quarter: first + 1, closes: "MONTH" });
  return out;
}
export const monthOn = <T extends Span>(months: readonly T[], day: DayKey): T | null => months.find((m) => inSpan(m, day)) ?? null;
export function quarterSpan(months: readonly MonthSpan[], quarter: number): Span | null {
  const of = months.filter((m) => m.quarter === quarter);
  return of.length ? { from: of[0].from, to: of[of.length - 1].to } : null;
}

const isAway = (goal: Pick<Paced, "away">, d: DayKey): boolean => goal.away.some((a) => inSpan(a, d));
export const isPracticeDay = (goal: Pick<Paced, "days" | "away">, d: DayKey): boolean => goal.days.includes(weekdayOf(d)) && !isAway(goal, d);
export function practiceDays(span: Span, goal: Pick<Paced, "days" | "away">): DayKey[] {
  const out: DayKey[] = [];
  for (let d = span.from; d <= span.to; d = addDays(d, 1)) if (isPracticeDay(goal, d)) out.push(d);
  return out;
}

// ── The proof's day ─────────────────────────────────────────────────────────

/** The day a month's proof opens: its second-to-last practice day (a side goal's last), earlier by the head start. Null: no day to practise on. */
export function proofDayOf(span: Span, goal: Paced | (Pick<Paced, "slot" | "days" | "away">), share = 0): DayKey | null {
  const days = practiceDays(span, goal);
  if (days.length === 0) return null;
  const at = Math.max(0, days.length - (isMain(goal.slot) ? 2 : 1));
  return days[Math.max(0, at - Math.round(share * days.length))];
}

export type Tried = { day: DayKey; passed: boolean };
/** Tries a month's proof gets inside its month. A body gets one: a second hardest effort two days later is no test. */
export const triesOf = (kind: YearKind): number => (kind === "BODY" ? 1 : 2);

/** Whether a month's proof has this day. `next`: the month after it, for the one day an untried proof is carried to. */
export function proofOpens(m: Span, next: Span | null, goal: Paced, tries: readonly Tried[], today: DayKey, share = 0): boolean {
  if (tries.some((t) => t.passed) || !isPracticeDay(goal, today)) return false;
  if (inSpan(m, today)) {
    const day = proofDayOf(m, goal, share);
    if (!day || today < day || tries.length >= triesOf(goal.kind)) return false;
    if (tries.length === 0) return true;
    const days = practiceDays(m, goal);
    return today === days[days.length - 1] && tries.every((t) => t.day < today);
  }
  // A month spent wholly away has no proof to carry.
  return tries.length === 0 && next !== null && proofDayOf(m, goal, share) !== null && today === practiceDays(next, goal)[0];
}
/** Nothing more can come of this month's proof. */
export function proofSettled(m: Span, next: Span | null, goal: Paced, tries: readonly Tried[], today: DayKey, share = 0): boolean {
  if (tries.some((t) => t.passed)) return true;
  for (let d = today; d <= m.to; d = addDays(d, 1)) if (proofOpens(m, next, goal, tries, d, share)) return false;
  const carried = next ? practiceDays(next, goal)[0] : undefined;
  return !(carried && carried >= today && proofOpens(m, next, goal, tries, carried, share));
}
/** The next month may be written from two days before this one ends, once its proof can't change any more in it; on its first day in any case. */
export function planNext(m: Span, next: Span, goal: Paced, tries: readonly Tried[], today: DayKey, share = 0): boolean {
  if (today >= next.from) return true;
  if (today < addDays(m.to, -1)) return false;
  return tries.some((t) => t.passed) || (tries.length > 0 && proofSettled(m, next, goal, tries, today, share));
}

// ── The line of steps ───────────────────────────────────────────────────────

export const BATCH_MOST = 6;
export const refillAt = (slot: number): number => (isMain(slot) ? 2 : 1);

/** The days a step is still wanted for: up to the proof, and past it to the month's end. `today` counts while it is unserved. */
export function daysToFill(m: Span, goal: Paced, tries: readonly Tried[], today: DayKey, share = 0): DayKey[] {
  const proof = proofDayOf(m, goal, share);
  const from = today > m.from ? today : m.from;
  const again = tries.length > 0 && !tries.some((t) => t.passed) && tries.length < triesOf(goal.kind);
  const all = practiceDays(m, goal).filter((d) => d >= from);
  return all.filter((d) => (tries.length === 0 ? d !== proof : !(again && d === all[all.length - 1])));
}
/** How many steps to write now: none while enough are waiting, never more than there are days for. */
export function batchOf(goal: Paced, days: number, open: number, waiting: number): number {
  const need = days - open - waiting;
  return need > 0 && waiting <= refillAt(goal.slot) ? Math.min(BATCH_MOST, need) : 0;
}

/** What one step cost to write and have read once, in US$, as it did in the exams; and what a month and a quarter cost beside them. */
const STEP_USD: Record<YearKind, number> = { KNOW: 0.022, SKILL: 0.019, LANGUAGE: 0.016, BUILD: 0.016, BODY: 0.011, LIFE: 0.011 };
const MONTH_USD = 0.1;
const QUARTER_USD = 0.3;
/** Of it, the second and third reading of its plan. */
const REREAD_USD = 0.15;
/** What a goal's own steps have cost says more than the exams once there are about this many of them. */
const STEPS_KNOWN = 24;
export interface Costs { slot: number; kind: YearKind; /** Days to come that no step is written for. */ days: number; perWeek: number; months: number; /** What was paid for its steps this year, and how many of them it kept. */ paid?: number; kept?: number }
/** To the end of the year: the steps, if they go on costing what they did; and the months and quarters, which come first. */
export const stepsUsd = (g: Costs): number => (g.days * (STEP_USD[g.kind] * STEPS_KNOWN + (g.paid ?? 0))) / (STEPS_KNOWN + (g.kept ?? 0));
export const planUsd = (g: Costs, once = false): number => g.months * MONTH_USD + Math.floor(g.months / 3) * (QUARTER_USD - (once ? REREAD_USD : 0));
export interface Purse { /** No second writing of what is only dull. */ plain: boolean; /** Days from one batch to the next; 0: as soon as they are wanted. */ every: number; /** A new month has its first steps whatever `every` says: there is enough for one batch in each. */ monthly: boolean; /** A quarter's plan is read over once, not three times: the steps need the money more. */ once: boolean }
export const FULL_PURSE: Purse = { plain: false, every: 0, monthly: true, once: false };
/** Of every dollar short, a side goal gives up so much more than the main one. */
const SIDE_WEIGHT = 0.5;
/** Steps written for fewer days than this cost as much as six: when money is short they aren't. */
export const WORTH_WRITING = 3;
/**
 * How one goal may spend what the year has left for steps, so that they last to December: a main goal that had its steps
 * read three times over stood still in August (the manager, 2027-01-02). The months and quarters to come are set aside
 * first. When the rest doesn't reach for every step, the main goal has one batch in each month before anything else; the
 * others come further apart, twice as far for a side goal, and the days between them do once more what went well.
 */
export function purseOf(left: number, mine: Costs, others: readonly Costs[]): Purse {
  const full = ratioOf(left, mine, others, false);
  if (full.ratio >= 1.5) return FULL_PURSE;
  // Three goals' plans read three times each took as much as all their steps.
  const once = full.ratio < SHORT;
  const less = once ? ratioOf(left, mine, others, true) : full;
  // Never more than with the money for three readings: less money is never more steps.
  const { ratio, monthly } = { ratio: once ? Math.min(SHORT, less.ratio) : less.ratio, monthly: less.monthly };
  const week = (BATCH_MOST * 7) / Math.max(1, mine.perWeek);
  return { plain: true, once, monthly: isMain(mine.slot) && monthly, every: ratio >= 1 ? 0 : Math.min(LONGEST_WAIT, Math.ceil(week / Math.max(ratio, 0.01))) };
}
/** Days: past this there is no money for the goal's steps at all. */
const LONGEST_WAIT = 60;
/** Under this part of its steps a goal's quarters are read over once. */
const SHORT = 0.6;
/** What part of its steps a goal can have: 1 is every one of them. */
function ratioOf(left: number, mine: Costs, others: readonly Costs[], once: boolean): { ratio: number; monthly: boolean } {
  const all = [mine, ...others];
  const sum = (x: readonly Costs[], of: (g: Costs) => number): number => x.reduce((a, g) => a + of(g), 0);
  const mains = all.filter((g) => isMain(g.slot));
  const [main, side] = [sum(mains, stepsUsd), sum(all.filter((g) => !isMain(g.slot)), stepsUsd)];
  const has = Math.max(0, left - sum(all, (g) => planUsd(g, once)));
  // One batch for each month of the main goal, this one among them.
  const first = Math.min(main, sum(mains, (g) => (stepsUsd(g) / Math.max(1, g.days)) * BATCH_MOST * (g.months + 1)));
  const part = Math.max(0, has - first) / Math.max(0.001, main - first + side * SIDE_WEIGHT);
  // What the main goal has no use for is the side goals'.
  const ratio = isMain(mine.slot) ? (Math.min(has, first) + part * (main - first)) / Math.max(0.001, main) : part >= 1 ? (has - main) / Math.max(0.001, side) : part * SIDE_WEIGHT;
  return { ratio: isMain(mine.slot) && main <= 0.001 ? (has > 0 ? 9 : 0) : ratio, monthly: has >= first };
}

export const PART_ALL = "all parts together, as in the proof";
export const PART_FIRST = "the proof itself, tried once as I am today, to find where it breaks";
/**
 * The part each practice day of a month trains. An equal share of days for each part in order, and the last share all of
 * them; a part's every third day joins what has been trained so far, since a part kept apart for a week comes apart in the whole.
 * `first`: the goal's very first day tries the proof. A body's parts take turns.
 */
export function partOn(m: Span, goal: Paced, parts: readonly string[], day: DayKey, first = false): string {
  const days = practiceDays(m, goal);
  const i = Math.max(0, days.indexOf(day));
  if (parts.length === 0) return PART_ALL;
  if (goal.kind === "BODY") return parts[i % parts.length];
  if (first && i === 0) return PART_FIRST;
  const at = Math.floor((i * (parts.length + 1)) / Math.max(1, days.length));
  if (at >= parts.length) return PART_ALL;
  const since = i - Math.ceil((at * days.length) / (parts.length + 1));
  return since % 3 === 2 && at > 0 ? `joined: ${parts.slice(0, at + 1).join(" + ")}` : parts[at];
}

/** A day's own time, where the days differ: {6: 210} is three and a half hours on Saturday. Days not in it have the average. */
export type DayTimes = Partial<Record<number, number>>;
/** The longest sitting planned on a day whose time was given. */
export const LONGEST_SITTING = 240;
/** The time of each day is kept as an answer the user gave, under this question. */
export const TIMES_ASKED = "How long I have on each day";
const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const timesWords = (t: DayTimes): string => [1, 2, 3, 4, 5, 6, 7].flatMap((d) => (t[d] ? [`${DAY_SHORT[d - 1]} ${t[d]} min`] : [])).join(", ");
export function timesIn(words: string): DayTimes | null {
  const out: DayTimes = {};
  for (const m of words.matchAll(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d{1,3}) min\b/g)) if (Number(m[2]) > 0) out[DAY_SHORT.indexOf(m[1]) + 1] = Math.min(LONGEST_SITTING, Number(m[2]));
  return Object.keys(out).length ? out : null;
}
/** Minutes of the step of one day: that day's own, else the average of the week's. */
export const minutesOn = (goal: { hoursPerWeek: number; days: readonly number[]; times?: DayTimes | null }, day: DayKey): number => {
  const own = goal.times?.[weekday(day)];
  return own ? Math.min(LONGEST_SITTING, Math.max(10, Math.round(own / 5) * 5)) : minutesOf(goal.hoursPerWeek, goal.days.length);
};

/** A day this many times the shortest one is for a step of its own. */
export const WIDE = 1.5;
/** Minutes of one day's step, in fives. */
export const minutesOf = (hoursPerWeek: number, days: number): number => Math.min(120, Math.max(10, Math.round((hoursPerWeek * 60) / Math.max(1, days) / 5) * 5));

/** Days to start a goal with, for the user to change: a main goal's every day, a body's four, a side goal's own days away from the others'. */
export function proposeDays(slot: number, kind: YearKind | null, hoursPerWeek: number, main: readonly number[], side: readonly number[]): number[] {
  if (isMain(slot)) return kind === "BODY" ? [1, 2, 4, 6] : [1, 2, 3, 4, 5, 6, 7];
  const n = Math.min(kind === "BODY" ? 4 : 7, Math.max(1, Math.ceil((hoursPerWeek * 60) / 40)));
  const out: number[] = [];
  const gap = (d: number): number => (out.length ? Math.min(...out.map((o) => Math.min(Math.abs(o - d), 7 - Math.abs(o - d)))) : 3);
  while (out.length < n) {
    const left = [1, 2, 3, 4, 5, 6, 7].filter((d) => !out.includes(d));
    const score = (d: number): number => (main.includes(d) ? 0 : 100) + (side.includes(d) ? 0 : 50) + gap(d) * 2 + (d >= 6 ? 1 : 0);
    out.push(left.reduce((a, b) => (score(b) > score(a) ? b : a)));
  }
  return out.sort((a, b) => a - b);
}

// ── What a body may take on ─────────────────────────────────────────────────

export const EFFORTS = ["EASY", "HARD", "LONG"] as const;
export type Effort = (typeof EFFORTS)[number];
export const LOAD_UNITS = ["min", "km", "m", "reps", "kg", "sec"] as const;
export type LoadUnit = (typeof LOAD_UNITS)[number];
export interface Load {
  day: DayKey;
  amount: number;
  unit: LoadUnit;
  effort: Effort;
  /** One of code's own small ones, in the place of a real one: it says nothing of what the body can do. */
  guard?: "HURT" | "LIMIT";
  /** It was said to hurt. */
  ached?: boolean;
}
/** One small step up, where a tenth would be less than anyone can measure. */
const SMALL_STEP: Record<LoadUnit, number> = { min: 2, km: 0.3, m: 50, reps: 1, kg: 2.5, sec: 5 };
const WEEK_STEP: Record<LoadUnit, number> = { min: 5, km: 0.5, m: 100, reps: 1, kg: 2.5, sec: 5 };
/** Rounded down: 10% is the most, not about the most. */
const up = (base: number, step: number): number => Math.floor(Math.max(base * 1.1, base + step) * 10 + 1e-6) / 10;
/** Said of the session's best set, not of its whole. */
export const isSet = (unit: LoadUnit): boolean => unit === "kg" || unit === "reps" || unit === "sec";
export const DAYS_OFF = 7;
export const EASY_SHARE = 0.7;
/** A week nobody has told us of, as a share of the best session on every day of it: nobody does their best each time. */
const FIRST_WEEK = 0.6;
/** So long a best that was only said is not gone past: it may have hurt, or been a while ago. */
const NO_GROWTH_DAYS = 14;

export interface BodyLimit {
  /** The most of one session, in the unit asked for; null when nothing is known of it, and then only an easy one goes. */
  most: number | null;
  /** What is left of this week in it. */
  week: number | null;
  /** A hard or long session may be today. */
  hard: boolean;
  /** Only the easy step code writes: after a week off, or while something hurts. */
  easyOnly: "OFF" | "HURT" | null;
  /** So many days since something hurt, while it is led back to what it did before. */
  back?: number;
  /** An easy one of this size is no load to speak of, also when the week has had its fill. */
  small?: number;
}
/** As long as it hurt, and a week at the least, it takes to get back to what was done before; eight weeks at the most. */
const BACK_DAYS = { least: 7, most: 56 } as const;
/** Where it starts again, as a share of what was done before it hurt. */
const BACK_FROM = 0.5;
const SMALL_SHARE = 0.3;
/** The last time something hurt: its first day and its last. Sessions made small for it count as it, and so does the one that was said to hurt. */
function acheBefore(own: readonly Load[], day: DayKey): { from: DayKey; to: DayKey } | null {
  const line = own.filter((s) => s.day < day).sort((a, b) => (a.day < b.day ? -1 : 1));
  const hurts = (s: Load): boolean => s.guard === "HURT" || s.ached === true;
  const k = line.findLastIndex(hurts);
  if (k < 0) return null;
  let i = k;
  while (i > 0 && hurts(line[i - 1])) i--;
  return { from: line[i].day, to: line[k].day };
}
/** What a body may do on `day`, from what it has done. `all`: every session of every goal, so two hard days never meet. */
export function bodyLimit(own: readonly Load[], all: readonly Load[], day: DayKey, unit: LoadUnit, start: number | null, perWeek: number, hurt: boolean): BodyLimit {
  // Weeks of small ones while something hurt are no training, and what was done before them is not where it goes on.
  const ache = hurt ? null : acheBefore(own, day);
  const since = ache ? daysBetween(ache.to, day) : 0;
  const long = ache ? Math.min(BACK_DAYS.most, Math.max(BACK_DAYS.least, daysBetween(ache.from, ache.to) + 1)) : 0;
  if (ache && since <= long) {
    const then = bodyLimit(own.filter((s) => s.day < ache.from), [], ache.from, unit, start, perWeek, false);
    if (then.most !== null) {
      const share = BACK_FROM + (1 - BACK_FROM) * (since / long);
      const inWeek = (d: DayKey): number => own.filter((s) => s.unit === unit && s.day < d && weekStartKeyOf(s.day) === weekStartKeyOf(d)).reduce((a, s) => a + s.amount, 0);
      const one = (x: number): number => Math.round(x * 10) / 10;
      const most = one(then.most * share);
      const week = isSet(unit) ? one(then.week! * share) : one(Math.max(0, (then.week! + inWeek(ache.from)) * share - inWeek(day)));
      const last = own.filter((s) => s.day < day).map((s) => s.day).sort().at(-1)!;
      return { most, week, hard: since > BACK_DAYS.least && !all.some((s) => s.effort !== "EASY" && Math.abs(daysBetween(s.day, day)) === 1), easyOnly: daysBetween(last, day) > DAYS_OFF ? "OFF" : null, back: since, small: one(most * SMALL_SHARE) };
    }
  }
  const mine = own.filter((s) => s.unit === unit && s.day < day && s.guard !== "HURT");
  const wk = (d: DayKey): DayKey => weekStartKeyOf(d);
  const now = wk(day);
  const sum = (w: DayKey): number => mine.filter((s) => wk(s.day) === w).reduce((a, s) => a + s.amount, 0);
  // A lift's week is its heaviest, not its sum.
  const weekOf = (w: DayKey): number => (isSet(unit) ? Math.max(0, ...mine.filter((s) => wk(s.day) === w).map((s) => s.amount)) : sum(w));
  const longestIn = (from: DayKey, to: DayKey): number => Math.max(0, ...mine.filter((s) => s.day >= from && s.day < to).map((s) => s.amount));
  // Four weeks back: with a day missed here and there, one light week is no reason to fall behind what was done before it.
  const before = [7, 14, 21, 28].map((n) => addDays(now, -n));
  let week = Math.max(...before.map(weekOf));
  let longest = longestIn(before[3], day);
  if (week === 0 && longest === 0) {
    const last = mine.reduce<DayKey | null>((a, s) => (!a || s.day > a ? s.day : a), null);
    if (last) {
      week = weekOf(wk(last)) / 2;
      longest = longestIn(wk(last), addDays(last, 1)) / 2;
    } else if (start !== null) {
      week = isSet(unit) ? start : start * perWeek * FIRST_WEEK;
      longest = start;
    } else return { most: null, week: null, hard: false, easyOnly: hurt ? "HURT" : null };
  } else if (week === 0) week = isSet(unit) ? longest : longest * perWeek;
  // What the user could do at the start holds until there are three weeks to go by: one easy week at first is no decline.
  const began = mine.reduce<DayKey | null>((a, s) => (!a || s.day < a ? s.day : a), null);
  if (start !== null && began && daysBetween(began, day) < 21) {
    longest = Math.max(longest, start);
    week = Math.max(week, isSet(unit) ? start : start * perWeek * FIRST_WEEK);
  }
  const lastDay = own.reduce<DayKey | null>((a, s) => (s.day < day && (!a || s.day > a) ? s.day : a), null);
  const near = all.some((s) => s.effort !== "EASY" && Math.abs(daysBetween(s.day, day)) === 1);
  const said = start !== null && longest === start && (!began || daysBetween(began, day) < NO_GROWTH_DAYS);
  const best = said ? longest : up(longest, SMALL_STEP[unit]);
  return {
    // A best set goes up once a week, not at every session.
    most: isSet(unit) ? Math.min(best, up(week, WEEK_STEP[unit])) : best,
    week: isSet(unit) ? up(week, WEEK_STEP[unit]) : Math.max(0, Math.round((up(week, WEEK_STEP[unit]) - sum(now)) * 10) / 10),
    hard: !near,
    easyOnly: hurt ? "HURT" : lastDay && daysBetween(lastDay, day) > DAYS_OFF ? "OFF" : null,
    ...(isSet(unit) ? {} : { small: Math.round(longest * SMALL_SHARE * 10) / 10 }),
  };
}
/** The furthest one session may safely get by `by`, a tenth a week, with one week in hand for what goes wrong. Null: not known. */
export function reachBy(own: readonly Load[], today: DayKey, by: DayKey, unit: LoadUnit, start: number | null, perWeek: number): number | null {
  const now = bodyLimit(own, own, today, unit, start, perWeek, false).most;
  const weeks = Math.max(0, Math.floor(daysBetween(today, by) / 7) - 1);
  return now === null ? null : roundAs(unit, now * 1.1 ** weeks);
}
/** Whether a written session may still be given on its day. */
export const fits = (s: { amount: number; effort: Effort }, l: BodyLimit): boolean =>
  l.easyOnly === null && (s.effort === "EASY" || l.hard) && (l.most === null ? s.effort === "EASY" : s.amount <= l.most + 1e-9 && s.amount <= Math.max(l.week ?? s.amount, s.effort === "EASY" ? (l.small ?? 0) : 0) + 1e-9);

/** What a body's sessions are counted in: its figure's unit, or minutes when that figure is a weight or a time to bring down. */
export function sessionUnit(f: { unit: string; startFigure: number | null; yearFigure: number | null }): { unit: LoadUnit; start: number | null; down: boolean } {
  const unit = LOAD_UNITS.find((u) => u === f.unit.trim().toLowerCase());
  const down = f.startFigure !== null && f.yearFigure !== null && f.yearFigure < f.startFigure;
  return !unit || (down && unit !== "min") ? { unit: "min", start: null, down } : { unit, start: f.startFigure, down };
}
/** Whether a proof's figure is a longest session: 21 km is, 80 kg or 24 minutes for the same way is not. */
const isSession = (f: Figured): boolean => { const s = sessionUnit(f); return !s.down && s.unit === f.unit.trim().toLowerCase(); };
type Figured = { unit: string; startFigure: number | null; yearFigure: number | null };
/** A proof's figure as a session is counted, or null where it is counted in something else. */
export const sessionFigure = (f: Figured, figure: number | null): number | null => (isSession(f) ? figure : null);
/** The longest session there is any use for: the proof's, or else the time of the longest day. With none it grew a tenth a week for ever, to fourteen hours. */
export const sessionAim = (f: Figured, figure: number | null, longestDay: number): number | null => (isSession(f) ? (figure ?? f.yearFigure ?? (sessionUnit(f).unit === "min" ? longestDay : null)) : longestDay);
/** A session counted in minutes only because the goal's figure isn't one has no more of them than its day. */
export const withinDay = (f: Figured, s: Omit<Load, "day">, minutes: number): Omit<Load, "day"> => (isSession(f) || s.unit !== "min" ? s : { ...s, amount: Math.min(s.amount, minutes) });
const firstEasy = (unit: LoadUnit): number => (unit === "min" ? 15 : SMALL_STEP[unit] * 4);
const roundAs = (unit: LoadUnit, x: number): number => (unit === "km" ? Math.floor(x * 10 + 1e-6) / 10 : unit === "kg" ? Math.floor(x / 2.5 + 1e-6) * 2.5 : Math.max(1, Math.floor(x + 1e-6)));
/** How much of the longest each effort is. */
const SHARE: Record<Effort, number> = { LONG: 1, HARD: 0.8, EASY: 0.6 };
/** Under this share of the longest it is no long or hard one, whatever day it is. */
const EASY_LEAST = 0.5;
/**
 * The sessions of the days to come, each within what bodyLimit leaves after the ones before it: code's, like every other
 * figure of a body. Week by week the last day is the long one and a middle one is hard, never two such days running, and no
 * longer than the proof ahead asks, also when that is less than the best ever done (`aim`; null for a figure to bring down).
 * The writer fills them in.
 */
/** No faster or harder session in a body's first weeks of a goal: what fails then is never that it can't suffer, and it is how beginners get hurt. */
const CALM_DAYS = 28;
/**
 * The next step for a day. One that can only be done on its own weekday (the Sunday call, the week's long ride) waits for
 * it while another goes first, and has that day before any other; a weekday the person no longer has binds nothing. Null: all that is left waits for another day.
 */
export const onItsDay = <T>(line: readonly T[], day: DayKey, onOf: (s: T) => number | null | undefined, days: readonly number[]): T | null =>
  line.find((s) => onOf(s) === weekdayOf(day)) ?? line.find((s) => { const on = onOf(s); return !on || !days.includes(on); }) ?? null;

export function sessionsFor(days: readonly DayKey[], own: readonly Load[], others: readonly Load[], unit: LoadUnit, start: number | null, perWeek: number, practice: readonly DayKey[], aim: number | null, hurt: boolean, test: DayKey | null = null): Omit<Load, "day">[] {
  const planned: Load[] = [];
  for (const day of days) {
    const had = [...own, ...planned];
    const l = bodyLimit(had, [...had, ...others], day, unit, start, perWeek, hurt);
    const week = practice.filter((d) => weekStartKeyOf(d) === weekStartKeyOf(day));
    const calm = !isSet(unit) && daysBetween([...own.map((o) => o.day), days[0]].sort()[0], day) < CALM_DAYS;
    const wants = (d: DayKey): Effort => {
      const k = week.indexOf(d);
      // The one of the week is its long one: always easy, it only ever got shorter.
      if (perWeek === 1) return isSet(unit) ? "HARD" : "LONG";
      if (week.length >= 2 && k === week.length - 1) return isSet(unit) ? "HARD" : "LONG";
      return week.length >= 3 && k === Math.floor((week.length - 1) / 2) ? "HARD" : "EASY";
    };
    const nearHard = others.some((o) => o.effort !== "EASY" && Math.abs(daysBetween(o.day, day)) === 1);
    // Never the long one the day before the test that asks for as much.
    const beforeTest = test !== null && daysBetween(day, test) === 1;
    // In calm weeks the hard one is run easy and keeps its length: the week is as much, only gentler.
    const place = l.most === null || !l.hard || nearHard || hurt || beforeTest ? "EASY" : wants(day);
    let effort: Effort = place === "HARD" && calm ? "EASY" : place;
    let amount: number;
    if (l.most === null) amount = firstEasy(unit);
    else {
      const longest = Math.min(l.most, aim === null ? l.most : aim >= (start ?? 0) ? Math.max(aim, l.most / 1.1) : aim);
      amount = longest * (isSet(unit) ? (effort === "EASY" ? EASY_SHARE : 1) : SHARE[place]);
      if (!isSet(unit)) {
        const rest = week.filter((d) => d >= day).reduce((a, d) => a + SHARE[wants(d)], 0);
        amount = Math.min(amount, Math.max(0, l.week ?? amount) * (SHARE[place] / Math.max(SHARE[place], rest)));
        // Never under the shortest of the last four weeks: an easy one measured by easy ones shrinks month by month.
        const lately = had.filter((o) => o.unit === unit && !o.guard && o.day < day && daysBetween(o.day, day) <= 28).map((o) => o.amount);
        // What is left of the week is shared with the days after it, or its long one had nothing.
        const even = Math.max(0, l.week ?? l.most) / Math.max(1, week.filter((d) => d >= day).length);
        if (lately.length && !hurt && l.back === undefined) amount = Math.max(amount, Math.min(...lately, l.most, even, longest));
        amount = Math.max(amount, Math.min(l.small ?? 0, longest));
        if (effort !== "EASY" && amount < longest * EASY_LEAST) effort = "EASY";
      }
    }
    planned.push({ day, unit, effort, amount: roundAs(unit, amount) });
  }
  return planned.map(({ amount, unit: u, effort }) => ({ amount, unit: u, effort }));
}

/** "8.4 km", "25 min": no zeros after the point. */
export const amountWords = (amount: number, unit: LoadUnit): string => `${Math.round(amount * 10) / 10} ${unit}`;
const EFFORT_WORDS: Record<Effort, string> = { EASY: "Easy", HARD: "Hard", LONG: "Long" };
/** A body step's title is code's, so its figure is the one that was checked. */
export const bodyTitle = (what: string, s: { amount: number; unit: LoadUnit; effort: Effort }): string => `${EFFORT_WORDS[s.effort]} ${what.toLowerCase()}, ${amountWords(s.amount, s.unit)}`;

export interface StepText {
  title: string;
  do: string;
  rightWhen: string;
  because: string;
  tip: string;
}
/** While it hurts each one is less than the last, down to this share of the last real one: under that it is no session at all. */
const HURT_LEAST = 0.25;
/** What an easy step is measured from: the last one done, or, where that was made small for the week's sake, the last real one. */
export function easyFrom(own: readonly Load[], unit: LoadUnit, why: "OFF" | "HURT" | "LIMIT"): { last: number | null; real: number | null } {
  const mine = own.filter((o) => o.unit === unit);
  const real = mine.findLast((o) => !o.guard)?.amount ?? null;
  return { last: why === "LIMIT" ? (real ?? mine.at(-1)?.amount ?? null) : (mine.at(-1)?.amount ?? null), real };
}
/** The easy step, written here from first word to last: a lower figure beside the model's old words would be two doses. */
export function easyStep(what: string, unit: LoadUnit, last: number | null, why: "OFF" | "HURT" | "LIMIT" | "FIRST", real: number | null = null): StepText & { amount: number; effort: Effort; unit: LoadUnit } {
  const round = (x: number): number => (unit === "km" ? Math.round(x * 10) / 10 : Math.max(1, Math.round(x)));
  const amount = last === null ? round(firstEasy(unit)) : round(Math.max(last * EASY_SHARE, (real ?? 0) * HURT_LEAST));
  const s = { amount, unit, effort: "EASY" as const };
  return {
    ...s,
    title: bodyTitle(what, s),
    do: `${amountWords(amount, unit)}, easy from start to end.${why === "HURT" ? " Stop if the pain comes back. If it is sharp, swollen or there at rest, see a doctor or physio before you go on." : ""}`,
    rightWhen: "You could talk in whole sentences the whole way, and nothing hurt.",
    because: why === "HURT" ? "What hurts has to settle first. Going on through it costs more weeks than this takes." : why === "OFF" ? "It is your first one after days off. Easy now keeps the next one normal." : why === "FIRST" ? "It shows where you are today. The ones after it are measured from this." : "You are at the most your last weeks allow. More would risk the weeks ahead.",
    tip: "",
  };
}
/**
 * A body's session on a day nobody wrote one for: what its weeks allow (sessionsFor), run easy. An easy step after an easy
 * step would be seven tenths of seven tenths, and a runner whose batches came weeks apart was down to 100 metres.
 */
export function holdStep(what: string, s: Omit<Load, "day">, own: readonly Load[], day: DayKey, back = false): StepText & Omit<Load, "day"> {
  const sets = isSet(s.unit);
  // A lift nobody looks over is never more than one done in the last weeks.
  // On the way back from an ache it is the weeks before that which were looked over, and the limit has them.
  const most = back ? 0 : Math.max(0, ...own.filter((o) => !o.guard && o.unit === s.unit && o.day < day && daysBetween(o.day, day) <= 28).map((o) => o.amount));
  const l = { unit: s.unit, effort: s.effort === "HARD" && !sets ? ("EASY" as const) : s.effort, amount: sets && most > 0 ? Math.min(s.amount, most) : s.amount };
  return {
    ...l,
    title: bodyTitle(what, l),
    do: sets ? `${amountWords(l.amount, l.unit)} as your best set, after two lighter ones. Stop each set while you could still do two more.` : `${amountWords(l.amount, l.unit)} at a pace you could talk at, from start to end.`,
    rightWhen: sets ? "The last one looked like the first, and nothing hurt." : "You could talk in whole sentences the whole way, and nothing hurt.",
    because: "It keeps what your last weeks built, and that is what the next harder one stands on.",
    tip: "",
  };
}
/** Whether a body's proof may be tried: nothing hurts, it has trained lately, and the figure is within what its weeks allow. */
export function bodyProofFits(own: readonly Load[], day: DayKey, figure: number | null, l: BodyLimit): boolean {
  if (l.easyOnly) return false;
  // Not in the first week after something hurt, and not the day after a hard or long one.
  if (l.back !== undefined && l.back <= BACK_DAYS.least) return false;
  if (own.some((s) => s.effort !== "EASY" && daysBetween(s.day, day) === 1)) return false;
  if (own.filter((s) => !s.guard && s.day < day && daysBetween(s.day, day) <= 14).length < 2) return false;
  return figure === null || l.most === null || figure <= l.most + 1e-9;
}

// ── What has the day ────────────────────────────────────────────────────────

export type DayHolder = "AWAY" | "REST" | "EASY" | "PROOF" | "STEP" | "FLOOR";
/** The one order, asked in one place: days off, a body's guards, the proof, the open step, and never an empty chosen day. */
export function holderOf(o: { away: boolean; practiceDay: boolean; guard: boolean; proof: boolean; proofFits: boolean; step: boolean; stepFits: boolean }): DayHolder {
  if (o.away) return "AWAY";
  if (!o.practiceDay) return "REST";
  if (o.guard) return "EASY";
  if (o.proof && o.proofFits) return "PROOF";
  if (o.step) return o.stepFits ? "STEP" : "EASY";
  return "FLOOR";
}

// ── Keys on a task ──────────────────────────────────────────────────────────

/** Where the year's goals are read and set. */
export const YEAR_HREF = "/library/goals";
export const YEAR_TASK_PREFIX = "yg:";
export type YearTaskRef = { goalId: string; try: number } & ({ kind: "step"; n: number } | { kind: "proof"; no: number });
export const stepKey = (goalId: string, n: number, tryNo: number): string => `${YEAR_TASK_PREFIX}${goalId}:${n}:${tryNo}`;
export const proofKey = (goalId: string, no: number, tryNo: number): string => `${YEAR_TASK_PREFIX}${goalId}:m${no}:${tryNo}`;
export function yearTaskOf(key: string | null | undefined): YearTaskRef | null {
  const m = /^yg:([A-Za-z0-9_-]{1,64}):(m?)(\d{1,4}):(\d{1,3})$/.exec(key ?? "");
  if (!m) return null;
  return m[2] ? { goalId: m[1], kind: "proof", no: Number(m[3]), try: Number(m[4]) } : { goalId: m[1], kind: "step", n: Number(m[3]), try: Number(m[4]) };
}
export const isYearTask = (key: string | null | undefined): boolean => yearTaskOf(key) !== null;
/** A proof is paid once for ever, whichever try passed it. */
export const proofPayKey = (goalId: string, no: number): string => `goal.${goalId}.m${no}`;

const PAY = { MONTH: [80, 12, 40, 6], QUARTER: [250, 50, 120, 20], YEAR: [600, 150, 300, 60] } as const;
/** A passed proof's pay: the largest thing it closes, never the sum. */
export function proofPay(closes: MonthSpan["closes"], slot: number): { xp: number; mp: number } {
  const [xp, mp, sideXp, sideMp] = PAY[closes];
  return isMain(slot) ? { xp, mp } : { xp: sideXp, mp: sideMp };
}

// ── The morning's message ───────────────────────────────────────────────────

export const TITLE_MAX = 60;
export const WHY_MAX = 170;
export const DO_MAX = 420;
export const RIGHT_MAX = 150;
export const RESULT_MAX = 190;
/** The year's own proof: 55 words, and never cut where it is saved. */
export const PROOF_MAX = 400;
/** Everything at its longest, so nothing that was let in is ever cut. */
export const NOTE_MAX = 2400;

export interface Aim {
  title: string;
  result: string;
  because: string;
}
export interface Morning {
  theme: string;
  month: string;
  step: Pick<StepText, "title" | "do" | "rightWhen" | "because"> | null;
  newMonth?: Aim | null;
  newQuarter?: Aim | null;
  newYear?: Aim | null;
}
const says = (what: string, s: string): string => {
  const t = s.trim();
  if (!t) throw new Error(`A goal can't be sent without its ${what}`);
  return t;
};
const aimLine = (head: string, a: Aim): string => `${head}: ${says("words", a.result)}\nWhy: ${says("why", a.because)}`;
/** One goal's message. It can't be composed without a why for each thing it sends. */
export function morningNote(m: Morning): { title: string; body: string } | null {
  const fresh = [m.newMonth && aimLine("This month", m.newMonth), m.newQuarter && aimLine("This quarter", m.newQuarter), m.newYear && aimLine("This year", m.newYear)].filter((x): x is string => Boolean(x));
  const lead = m.newMonth ?? m.newQuarter ?? m.newYear;
  if (!m.step && !lead) return null;
  const head = [says("name", m.theme), m.month.trim()].filter(Boolean).join(" · ");
  const step = m.step ? [says("words", m.step.do), m.step.rightWhen.trim() && `Right when: ${m.step.rightWhen.trim()}`, `Why: ${says("why", m.step.because)}`].filter(Boolean).join("\n") : "";
  const body = [head, step, ...fresh].filter(Boolean).join("\n\n");
  const title = says("title", (m.step ?? lead)!.title);
  if (title.length > TITLE_MAX || body.length > NOTE_MAX) throw new Error("A message is longer than it may be");
  return { title, body };
}
/** What the lock screen shows when the user hides the words. */
export const hiddenNote = (slot: number): { title: string; body: string } => ({ title: `Your ${slotWords(slot).toLowerCase()} for today`, body: "Open the app to see it, and why." });
