/**
 * How big a goal is, and what a year can hold of it (docs/life-plan/goal-size-design-2027-01-02.md).
 *
 * The AI counts the work without being told how much time there is (SIZE, year-goal-plan.ts). Code sets that against the
 * hours to the person's own day, or to the year's end: it fits, it is tight, or it is too big, and then the person
 * chooses before anything is planned. Pure and client-importable: the size screen works its hours out with the same code.
 */
import { addDays, daysBetween, type DayKey } from "./life-day";
import { LONGEST_SITTING, minutesOn, weekday, type DayTimes } from "./year-goal";

export interface Range { low: number; high: number }
/** What really limits a goal. HABIT: how someone behaves, or a relationship, where hours say nothing. */
export const LIMITED_BY = ["HOURS", "BODY", "MONEY", "OTHERS", "HABIT"] as const;
export type LimitedBy = (typeof LIMITED_BY)[number];
export interface SizePart { name: string; hours: Range }
/** A place on the way that is worth having by itself. Its hours count from where the person is now. */
export interface Stage { result: string; /** The person's own words it is about. */ uses: string; hours: Range; weeks: Range; /** The parts it takes, by number from 1. */ parts: number[] }
export interface Size {
  parts: SizePart[];
  total: Range;
  by: LimitedBy;
  /** Calendar weeks it takes whatever the hours; nought where only hours count. */
  weeks: Range;
  /** What else stands in the way, in the person's own figures; "" when nothing. */
  limit: string;
  /** The person's own day: the words they said it in, its month, and its date (null when only the month was said). */
  day: { words: string; month: number; date: number | null } | null;
  stages: Stage[];
  end: string;
}
/** PART: this year's part first. ALL: the whole of it this year, though it is too big. Null: nothing was asked, it fits. */
export type Choice = "PART" | "ALL" | null;
export interface Road { size: Size; choice: Choice; /** The stage this year ends with, when it is a part. */ part: number | null; /** The year it was set against. */ year: number; /** The person wrote the year's result themselves: the stage's hours are not its any more. */ edited?: true; /** The part was more than there was when it was chosen: they knew. */ short?: true; /** It was counted up to a day of their own. */ own?: true; /** Hours planned before the last change of the time it gets, and the day that was. */ done?: { hours: number; to: DayKey } }

/** Why a part has no month this year, where the person chose to take it later. */
export const LATER = "a later year";
/** …and where it was for a day of their own: that day comes once. */
export const PAST_DAY = "more than fits before your day";
/** A part that was counted, and that the goal was then framed without: it is named, for the person to take in. */
export const UNSAID = "the plan gives no reason";

export const middle = (r: Range): number => Math.sqrt(Math.max(r.low, 0) * Math.max(r.high, 0));
/** The parts' sum and the count of the whole by itself, half of each. */
export function neededOf(s: Pick<Size, "parts" | "total">): Range {
  const sum = (k: keyof Range): number => s.parts.reduce((a, p) => a + p.hours[k], 0);
  const half = (k: keyof Range): number => (sum(k) > 0 && s.total[k] > 0 ? Math.sqrt(sum(k) * s.total[k]) : Math.max(sum(k), s.total[k]));
  return { low: half("low"), high: half("high") };
}

// ── The time there is ───────────────────────────────────────────────────────

export interface Time { hoursPerWeek: number; days: readonly number[]; times?: DayTimes | null }
/** Hours on the chosen days from `from` to `to`, both in them, each day as long as it is planned. */
export function hoursBetween(t: Time, from: DayKey, to: DayKey): number {
  let minutes = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (t.days.includes(weekday(d))) minutes += minutesOn(t, d);
  return minutes / 60;
}
const pad = (n: number): string => String(n).padStart(2, "0");
const lastOf = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
/** The person's own day in this year; null when they named none, or it is over. Of a month with no date its middle counts, and from then on its last day. */
export function ownDayOf(s: Pick<Size, "day">, from: DayKey, year: number): DayKey | null {
  if (!s.day) return null;
  const on = (d: number): DayKey => `${year}-${pad(s.day!.month)}-${pad(Math.min(d, lastOf(year, s.day!.month)))}`;
  return (s.day.date === null ? [on(15), on(31)] : [on(s.day.date)]).find((d) => d > from) ?? null;
}

// ── What comes of it ────────────────────────────────────────────────────────

export type Verdict = "FITS" | "TIGHT" | "BIG";
/** Tried on 29 goals with three estimates each: past 1.3 times the hours, eight of nine that were too big, and no other. */
export const TIGHT_MOST = 1.3;
/** A stage may ask for a tenth more than there is: both are counts nobody can make to the hour. */
const STAGE_OVER = 1.1;
/** Past this many years nobody can say when: the limit is named, and no year. */
export const FAR_YEARS = 5;
export interface Look {
  verdict: Verdict;
  /** Hours it takes, hours there are, and up to which day they are counted. */
  needs: Range;
  hours: number;
  until: DayKey;
  /** The person's own day, when the hours are counted to that. */
  own: boolean;
  /** They said its date, not its month alone. */
  dated: boolean;
  /** The stage this year can end with. `short`: even the first takes more than there is. */
  part: number | null;
  short: boolean;
  /** …and it is the calendar that is too short for it: no hours bring it nearer. */
  shortByWeeks: boolean;
  /** The calendar decides, not the hours: more hours a week bring it no nearer. */
  byWeeks: boolean;
  /** Years from now to the whole of it, at this pace. `far`: more than anyone can say. */
  years: Range;
  far: boolean;
  /** Set up from 1 December it would have the whole next year, and then it fits. */
  waits: boolean;
  /** A whole year at this pace holds it: it is this one that is short. */
  aYear: boolean;
  /** How many times the time there is. */
  over: number;
}
export function lookAt(s: Size, t: Time, from: DayKey, year: number): Look {
  const end = `${year}-12-31`;
  const day = ownDayOf(s, from, year);
  const until = day ? addDays(day, -1) : end;
  const hours = hoursBetween(t, from, until);
  const weeks = Math.max(1, daysBetween(from, until) + 1) / 7;
  const needs = neededOf(s);
  const ofHours = (h: Range, hs: number): number => middle(h) / Math.max(hs, 0.5);
  const over = (h: Range, w: Range, hs: number, ws: number): number => Math.max(ofHours(h, hs), middle(w) / ws);
  const ratio = s.by === "HABIT" ? 0 : over(needs, s.weeks, hours, weeks);
  const verdict: Verdict = ratio <= 1 ? "FITS" : ratio <= TIGHT_MOST ? "TIGHT" : "BIG";
  const fits = s.stages.flatMap((x, k) => (over(x.hours, x.weeks, hours, weeks) <= STAGE_OVER ? [k] : []));
  const full = hoursBetween(t, `${year + 1}-01-01`, `${year + 1}-12-31`);
  const rest = (daysBetween(from, end) + 1) / 365;
  const here = day ? hoursBetween(t, from, end) : hours;
  const yearsTo = (h: number, w: number): number => Math.max(h <= here ? (rest * h) / Math.max(here, 0.5) : rest + (h - here) / Math.max(full, 1), w / 52);
  const years = { low: yearsTo(needs.low, s.weeks.low), high: yearsTo(needs.high, s.weeks.high) };
  return {
    verdict, needs, hours, until, own: day !== null, dated: typeof s.day?.date === "number", over: ratio, byWeeks: middle(s.weeks) / weeks > ofHours(needs, hours),
    part: s.stages.length ? (fits[fits.length - 1] ?? 0) : null,
    short: s.stages.length > 0 && fits.length === 0,
    shortByWeeks: s.stages.length > 0 && fits.length === 0 && ofHours(s.stages[0].hours, hours) <= STAGE_OVER,
    years,
    far: yearsTo(middle(needs), middle(s.weeks)) > FAR_YEARS,
    aYear: over(needs, s.weeks, full, 52) <= 1,
    waits: verdict === "BIG" && !day && from >= `${year}-10-01` && from < `${year}-12-01` && over(needs, s.weeks, full, 52) <= 1,
  };
}
/** The road as it is kept once the person chose, or nothing had to be chosen. */
export function roadFor(size: Size, t: Time, from: DayKey, year: number, choice: Choice): Road {
  const look = lookAt(size, t, from, year);
  const big = look.verdict === "BIG" && look.part !== null;
  const now = look.verdict !== "BIG" ? null : choice === "PART" && !big ? "ALL" : choice;
  return { size, choice: now, part: now === "PART" ? look.part : null, year, ...(now === "PART" && look.short ? { short: true as const } : {}), ...(look.own ? { own: true as const } : {}) };
}
/** It was counted up to a day of their own, and that day went by: the same date a year on is another. */
export const dayGone = (r: Road, l: Pick<Look, "own" | "until">): boolean => r.own === true && (!l.own || Number(addDays(l.until, 1).slice(0, 4)) !== r.year);
/**
 * Whether a draft that waited has to be chosen once more before it starts. Another year is another choice for a part cut out
 * of the last one; in the same year only what has clearly stopped fitting is, so nobody chooses twice for a day gone by.
 */
export function chooseAnew(r: Road, t: Time, from: DayKey, year: number): boolean {
  const look = lookAt(r.size, t, from, year);
  // The day it was for went by while it lay.
  if (dayGone(r, look)) return true;
  if (r.year !== year) return r.choice === "PART" || (look.verdict === "BIG" && r.choice === null);
  if (look.verdict !== "BIG" || r.choice === "ALL") return false;
  const now = partOf(r);
  if (!now) return look.over > TIGHT_MOST * 1.1;
  // A part taken although it was too much already is not asked for again.
  const weeks = Math.max(1, daysBetween(from, look.until) + 1) / 7;
  return !r.short && Math.max(middle(now.hours) / Math.max(look.hours, 0.5), middle(now.weeks) / weeks) > TIGHT_MOST;
}
export const partOf = (r: Road | null): Stage | null => (r && r.choice === "PART" && r.part !== null ? (r.size.stages[r.part] ?? null) : null);
/** The parts a stage leaves for later years, by name. */
export const laterOf = (s: Size, stage: Stage): string[] => (stage.parts.length ? s.parts.flatMap((p, k) => (stage.parts.includes(k + 1) ? [] : [p.name])) : []);

/** What comes after this year's part: one line a stage, each in the year it can be reached, and the end. Two in one year are the further one. */
export interface RoadLine { when: string; what: string }
export function roadLines(r: Road, t: Time, from: DayKey): RoadLine[] {
  const now = partOf(r);
  // With a day of their own each stage is that same thing on that day: nothing of it is left for a later year.
  if (!now || r.part === null || r.size.day) return [];
  const has = hoursBetween(t, from, `${r.year}-12-31`);
  const full = Math.max(1, hoursBetween(t, `${r.year + 1}-01-01`, `${r.year + 1}-12-31`));
  const later = new Map<number, string>();
  for (const s of r.size.stages.slice(r.part + 1)) {
    const byWeeks = Number(addDays(from, Math.ceil(middle(s.weeks) * 7)).slice(0, 4));
    const at = Math.max(r.year + 1, r.year + Math.ceil((middle(s.hours) - has) / full), byWeeks);
    if (at - r.year <= FAR_YEARS) later.set(at, s.result);
  }
  return [{ when: `${r.year}, this year`, what: now.result }, ...[...later].slice(0, 3).map(([y, what]) => ({ when: String(y), what })), { when: "In the end", what: r.size.end }];
}

// ── In words ────────────────────────────────────────────────────────────────

/** To fives, tens or hundreds: none of it is known to the hour. */
export function roundHours(h: number): number {
  const to = h < 20 ? 1 : h < 100 ? 5 : h < 1000 ? 10 : 100;
  return Math.max(1, Math.round(h / to) * to);
}
const comma = (n: number): string => n.toLocaleString("en-AU");
export function rangeWords(r: Range, unit = "hours"): string {
  const [a, b] = [roundHours(r.low), roundHours(r.high)];
  return a === b ? `${comma(a)} ${unit}` : `${comma(a)} to ${comma(b)} ${unit}`;
}
export const weeksWords = (r: Range): string => rangeWords({ low: Math.round(r.low), high: Math.round(r.high) }, Math.round(r.high) <= 1 ? "week" : "weeks");
export function yearsWords(l: Pick<Look, "years" | "far">): string {
  if (l.far) return `more than ${FAR_YEARS} years`;
  if (l.years.high < 1.5) {
    const [m, n] = [Math.max(1, Math.round(l.years.low * 12)), Math.max(2, Math.round(l.years.high * 12))];
    return m >= n ? `about ${n} months` : `about ${m} to ${n} months`;
  }
  const [a, b] = [Math.max(1, Math.round(l.years.low)), Math.max(2, Math.round(l.years.high))];
  if (b > FAR_YEARS) return `${a} ${a === 1 ? "year" : "years"} at the least, and perhaps more than ${FAR_YEARS}`;
  return a >= b ? `about ${b} years` : `about ${a} to ${b} years`;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const dayInWords = (d: DayKey): string => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
/** "by 31 December", or "before your day, 18 September". */
export function untilWords(l: Pick<Look, "until" | "own" | "dated">): string {
  if (!l.own) return "by 31 December";
  const day = addDays(l.until, 1);
  return l.dated ? `before your day, ${dayInWords(day)}` : `before your day in ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
}
/** The one line of a goal that is tight or taken whole against its size; "" when there is nothing to say. */
export function sizeLine(r: Road, l: Look): string {
  // From December on a draft is for the next year: its day may be over, or still to come in this one.
  if (dayGone(r, l)) return Number(l.until.slice(0, 4)) === r.year ? "The day this was for has passed. Change your words, or choose again." : `This is a goal for ${l.until.slice(0, 4)} now, and the day it was for is in ${r.year}. Change your words, or choose again.`;
  if (r.size.by === "HABIT" || l.verdict === "FITS") return "";
  const has = `you have about ${comma(roundHours(l.hours))} ${untilWords(l)}`;
  if (r.choice === "PART") {
    const p = partOf(r);
    if (!p || !l.short || r.edited) return "";
    return `Even this year's part takes roughly ${l.shortByWeeks ? `${weeksWords(p.weeks)}, and there is less time than that` : `${rangeWords(p.hours)}, and ${has}`}. Choose again, or expect a part of it.`;
  }
  if (l.verdict === "TIGHT") return l.byWeeks ? `It is tight: this takes roughly ${weeksWords(r.size.weeks)}, whatever the hours. There is no slack.` : `It is tight: this takes roughly ${rangeWords(l.needs)}, and ${has}. There is no slack.`;
  // Nobody chose this: it fitted when it was counted.
  if (r.choice === null) return `Less of the year is left than when this was counted: it needs roughly ${l.byWeeks ? weeksWords(r.size.weeks) : rangeWords(l.needs)}, and ${has}. Choose again, or make the result smaller.`;
  if (l.byWeeks) return `You take all of it this year: it needs roughly ${weeksWords(r.size.weeks)}, whatever the hours. Expect to get a good way, not to the end.`;
  return `You take all of it this year: it needs roughly ${rangeWords(l.needs)}, and ${has}. Expect a start on each part, not the whole of it.`;
}

/** Every day as long as the hours ask for, where the week's hours are more than two a day: what was said is what is planned. */
export const mostHours = (days: readonly number[]): number => (days.length * LONGEST_SITTING) / 60;
export function longDays(hoursPerWeek: number, days: readonly number[]): DayTimes | null {
  const each = (hoursPerWeek * 60) / Math.max(1, days.length);
  return days.length > 0 && each > 120 ? Object.fromEntries(days.map((d) => [d, Math.min(LONGEST_SITTING, Math.round(each / 5) * 5)])) : null;
}

/**
 * For a goal under way whose days or hours change: what this year's aim still takes and what is left for it, when that is
 * too little; null when it goes, or nothing is known. What was planned up to today counts as done.
 */
export function shortBy(r: Road | null, before: Time, now: Time, fromDay: DayKey, today: DayKey, toDay: DayKey): { needs: number; has: number } | null {
  if (!r || r.size.by === "HABIT" || r.choice === "ALL" || r.edited) return null;
  const aim = partOf(r)?.hours ?? neededOf(r.size);
  const at = today > fromDay ? today : fromDay;
  const own = ownDayOf(r.size, at, r.year);
  const last = own ? addDays(own, -1) : toDay;
  const needs = middle(aim) - goneBy(r, before, fromDay, today);
  const has = hoursBetween(now, at, last);
  return needs > has * TIGHT_MOST && has < hoursBetween(before, at, last) ? { needs: roundHours(needs), has: has < 1 ? 0 : roundHours(has) } : null;
}

/** Hours planned from the first day up to yesterday, each stretch with the time it had then. */
export const goneBy = (r: Road, t: Time, fromDay: DayKey, today: DayKey): number => {
  const from = r.done?.to ?? fromDay;
  return (r.done?.hours ?? 0) + (today > from ? hoursBetween(t, from, addDays(today, -1)) : 0);
};

// ── Read back ───────────────────────────────────────────────────────────────

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** What was kept with a goal; null for one from before, or with nothing counted. */
export function roadOf(g: { frame: unknown }): Road | null {
  const r = rec(rec(g.frame).road);
  const s = rec(r.size);
  return Array.isArray(s.parts) && Array.isArray(s.stages) && typeof s.end === "string" && rec(s.total).high !== undefined && typeof r.year === "number" ? (r as unknown as Road) : null;
}
