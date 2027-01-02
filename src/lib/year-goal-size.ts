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
  day: { words: string; month: number; date: number | null; /** When it is not the goal's own year. */ year?: number } | null;
  /** They named a day nobody can find in a calendar ("at the end of term"): their words. */
  undated?: string;
  /** Someone it is for can't wait: nothing of it is left for a later year. */
  soon?: string;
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
/** …and where someone can't wait for it. */
export const PAST_YEAR = "more than fits this year";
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
/** "at the end of March", "early May": where in a month with no date. */
const inMonth = (words: string): number => (/\b(?:end of|late)\b/i.test(words) ? 31 : /\b(?:early|start of|beginning of)\b/i.test(words) ? 5 : 15);
/** The person's own day in this year; null when they named none, or it is over. Of a month with no date its middle counts, unless they said which end of it, and from then on its last day. */
export function ownDayOf(s: Pick<Size, "day">, from: DayKey, year: number): DayKey | null {
  if (!s.day || (s.day.year !== undefined && s.day.year !== year)) return null;
  const on = (d: number): DayKey => `${year}-${pad(s.day!.month)}-${pad(Math.min(d, lastOf(year, s.day!.month)))}`;
  return (s.day.date === null ? [on(inMonth(s.day.words)), on(31)] : [on(s.day.date)]).find((d) => d > from) ?? null;
}

/** Easter Sunday of a year in the Orthodox churches. */
function orthodoxEasterOf(y: number): [number, number] {
  const d = (19 * (y % 19) + 15) % 30;
  const n = d + ((2 * (y % 4) + 4 * (y % 7) - d + 34) % 7) + 114;
  const on = new Date(Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1 + 13));
  return [on.getUTCMonth() + 1, on.getUTCDate()];
}
/** Easter Sunday of a year. */
function easterOf(y: number): [number, number] {
  const [a, b, c] = [y % 19, Math.floor(y / 100), y % 100];
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return [Math.floor(m / 31), (m % 31) + 1];
}
const COUNTED = ["a", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** "in six weeks", "in 3 months' time": a day said by how far off it is. */
export const IN_A_WHILE = new RegExp(`\\b(?:in|within) (?:about |around |the next )?(an?|one|a couple of|half an?|${COUNTED.slice(1).join("|")}|\\d{1,3}) (day|week|month)s?\\b(?!['’]? (?:ago|blocks?|steps?))|\\bin (half a year)\\b`, "i");
/** "two weeks before", "the weekend after": how many days from the feast. */
function daysFrom(words: string): number {
  const x = words.match(new RegExp(`\\b(?:(an?|one|${COUNTED.slice(1).join("|")}|\\d{1,2}) (day|week)s?|(?:the )?(week|weekend|day|night|eve)) (before|after|of)\\b`, "i"));
  if (!x) return /\beve\b/i.test(words) ? -1 : 0;
  const n = !x[1] ? 1 : /^(?:an?|one)$/i.test(x[1]) ? 1 : Number(x[1]) || COUNTED.indexOf(x[1].toLowerCase()) + 1;
  const days = /^(?:day|night|eve)$/i.test(x[2] ?? x[3]) ? n : /weekend/i.test(x[3] ?? "") ? 6 : 7 * n;
  return /of/i.test(x[4]) ? (/eve/i.test(x[3] ?? "") ? -1 : 0) : /before/i.test(x[4]) ? -days : days;
}
/** How near the count's own date must be to the calendar's to be the finer one: "the Friday before Easter". */
const NEAR_FEAST = 21;
/**
 * A day said without a month, by the calendar: code knows what today is, and the count is never told. `said`: the year the person
 * gave it; `theirs`: the date the count gave it, taken when more stands in the words than code can read.
 */
export function dayFromWords(words: string, from: DayKey, year: number, said: number | null = null, theirs: { month: number; date: number } | null = null): Omit<NonNullable<Size["day"]>, "words"> | null {
  const at = (d: DayKey, whole = true) => ({ month: Number(d.slice(5, 7)), date: whole ? Number(d.slice(8)) : null, ...(Number(d.slice(0, 4)) === year ? {} : { year: Number(d.slice(0, 4)) }) });
  const monthOn = (n: number): DayKey => { const k = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + n; const [y, m] = [Math.floor(k / 12), (k % 12) + 1]; return `${y}-${pad(m)}-${pad(Math.min(Number(from.slice(8)), lastOf(y, m)))}`; };
  const far = words.match(IN_A_WHILE);
  if (far?.[3]) return at(monthOn(6));
  if (far) {
    const n = /^(?:an?|one)$/i.test(far[1]) ? 1 : /^half/i.test(far[1]) ? 0.5 : /couple/i.test(far[1]) ? 2 : Number(far[1]) || COUNTED.indexOf(far[1].toLowerCase()) + 1;
    return /month/i.test(far[2]) && n >= 1 ? at(monthOn(n)) : at(addDays(from, Math.max(1, Math.round(n * (/month/i.test(far[2]) ? 30 : /week/i.test(far[2]) ? 7 : 1)))));
  }
  if (/\bnext month\b/i.test(words)) {
    const next = at(monthOn(1), false);
    return theirs?.month === next.month && !/^\W*(?:(?:in|by|for|during|at some point|sometime) )*next month\W*$/i.test(words) ? { ...next, date: theirs.date } : next;
  }
  const feast = /\bchristmas\b/i.test(words) ? (): [number, number] => [12, 25] : /\beaster\b/i.test(words) ? (/\b(?:greek|orthodox)\b/i.test(words) ? orthodoxEasterOf : easterOf) : null;
  if (!feast) return null;
  const on = (y: number): DayKey => { const [m, d] = feast(y); return addDays(`${y}-${pad(m)}-${pad(d)}`, daysFrom(words)); };
  const day = on(said ?? (on(year) > from ? year : year + 1));
  // Something more stands in the words, and code read nothing in it.
  const more = daysFrom(words) === 0 && /\b(?:before|after|week|weekend|friday|saturday|monday|thursday)\b/i.test(words) && theirs;
  const fine = more ? `${day.slice(0, 4)}-${pad(more.month)}-${pad(Math.min(more.date, lastOf(Number(day.slice(0, 4)), more.month)))}` : day;
  const off = (Date.parse(fine) - Date.parse(day)) / 86_400_000;
  return at(Math.abs(off) > NEAR_FEAST || (off > 0 && /\bbefore\b/i.test(words)) || (off < 0 && /\bafter\b/i.test(words)) ? day : fine);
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
  // The next year may have their day in it as well: then it is that one it has to hold by.
  const first = `${year + 1}-01-01`;
  const nextDay = ownDayOf(s, first, year + 1);
  const nextEnd = nextDay ? addDays(nextDay, -1) : `${year + 1}-12-31`;
  const nextHolds = over(needs, s.weeks, hoursBetween(t, first, nextEnd), (daysBetween(first, nextEnd) + 1) / 7) <= 1;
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
    waits: verdict === "BIG" && !day && !s.soon && from >= `${year}-10-01` && from < `${year}-12-01` && nextHolds,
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
  if (!now || r.part === null || r.own || r.size.soon || (r.size.day && (r.size.day.year ?? r.year) === r.year)) return [];
  const day = r.size.day?.year ? ownDayOf(r.size, from, r.size.day.year) : null;
  const byDay = day ? { hours: hoursBetween(t, from, addDays(day, -1)), weeks: (Date.parse(day) - Date.parse(from)) / (7 * 86_400_000), year: r.size.day!.year! } : null;
  // For a day in a later year only what can be reached by that day comes after this one.
  const inTime = (hours: Range, weeks: Range): boolean => !byDay || (middle(hours) <= byDay.hours * STAGE_OVER && middle(weeks) <= byDay.weeks);
  const has = hoursBetween(t, from, `${r.year}-12-31`);
  const full = Math.max(1, hoursBetween(t, `${r.year + 1}-01-01`, `${r.year + 1}-12-31`));
  const later = new Map<number, string>();
  for (const s of r.size.stages.slice(r.part + 1)) {
    if (!inTime(s.hours, s.weeks)) continue;
    const byWeeks = Number(addDays(from, Math.ceil(middle(s.weeks) * 7)).slice(0, 4));
    const at = Math.min(Math.max(r.year + 1, r.year + Math.ceil((middle(s.hours) - has) / full), byWeeks), byDay?.year ?? Infinity);
    if (at - r.year <= FAR_YEARS) later.set(at, s.result);
  }
  const whole = inTime(neededOf(r.size), r.size.weeks);
  if (!later.size && !whole) return [];
  return [{ when: `${r.year}, this year`, what: now.result }, ...[...later].slice(0, 3).map(([y, what]) => ({ when: String(y), what })), ...(whole ? [{ when: byDay ? "On your day" : "In the end", what: r.size.end }] : [])];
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
/** "about 260", or none at all. */
export const hoursThere = (h: number): string => (h < 0.5 ? "none" : `about ${comma(roundHours(h))}`);
/** What is said of a day the count does not go by: one in a later year, or one no calendar has. "" when there is none. */
export function dayNote(s: Pick<Size, "day" | "undated" | "by">, l: Pick<Look, "own" | "until">): string {
  if (s.by === "HABIT") return "";
  if (s.undated) return `You named a day (${s.undated}), but not its month, so this counts up to 31 December. Put the month in your words to have it counted to that day.`;
  const year = Number(l.until.slice(0, 4));
  if (l.own || !s.day?.year || s.day.year === year) return "";
  if (s.day.year < year) return `Your day in ${MONTHS[s.day.month - 1]} ${s.day.year} comes before this goal begins, on 1 January, so this counts up to 31 December. If it has to be done by then, it can't wait for this goal.`;
  return `Your day in ${MONTHS[s.day.month - 1]} ${s.day.year} comes after this year, so this counts up to 31 December.`;
}
/** The one line of a goal that is tight or taken whole against its size; "" when there is nothing to say. */
export function sizeLine(r: Road, l: Look): string {
  // From December on a draft is for the next year: its day may be over, or still to come in this one.
  if (dayGone(r, l)) return Number(l.until.slice(0, 4)) === r.year ? "The day this was for has passed. Change your words, or choose again." : `This is a goal for ${l.until.slice(0, 4)} now, and the day it was for is in ${r.year}. Change your words, or choose again.`;
  if (r.size.by === "HABIT" || l.verdict === "FITS") return "";
  const has = `you have ${hoursThere(l.hours)} ${untilWords(l)}`;
  if (r.choice === "PART") {
    const p = partOf(r);
    if (!p || !l.short || r.edited) return "";
    return `Even this year's part takes roughly ${l.shortByWeeks ? `${weeksWords(p.weeks)}, and there is less time than that` : `${rangeWords(p.hours)}, and ${has}`}. Choose again, or expect a part of it.`;
  }
  if (l.verdict === "TIGHT") return l.byWeeks ? `It is tight: this takes roughly ${weeksWords(r.size.weeks)}, whatever the hours. There is no slack.` : `It is tight: this takes roughly ${rangeWords(l.needs)}, and ${has}. There is no slack.`;
  // Nobody chose this: it fitted when it was counted.
  if (r.choice === null) return `Less of the year is left than when this was counted: it needs roughly ${l.byWeeks ? weeksWords(r.size.weeks) : rangeWords(l.needs)}, and ${has}. Choose again, or make the result smaller.`;
  if (l.byWeeks) return `You take all of it this year: it needs roughly ${weeksWords(r.size.weeks)}, whatever the hours. Expect to get a good way, not to the end.`;
  return `You take all of it this year: it needs roughly ${rangeWords(l.needs)}, and ${has}. ${l.over <= 2 ? "Expect to get a good way, not to the end." : "Expect a start on each part, not the whole of it."}`;
}

/** What was put off and is ticked after all comes on top of the year's part, and what was unticked of it goes off (below nought): said when that is more than there is. `hours`: what the year has of it in all. */
export function tickedLine(r: Road | null, more: readonly Range[], l: Pick<Look, "until" | "own" | "dated"> | null, hours: number): string {
  const part = r && !r.edited ? partOf(r) : null;
  if (!part || !l || !more.some((x) => x.high > 0) || r!.size.by === "HABIT") return "";
  const sum = more.reduce((a, x) => ({ low: a.low + x.low, high: a.high + x.high }), { ...part.hours });
  return middle(sum) / Math.max(hours, 0.5) <= TIGHT_MOST ? "" : `With what you ticked, this year takes roughly ${rangeWords(sum)}, and it has ${hoursThere(hours)} ${untilWords(l)}. Expect a start on each part, or untick some.`;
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
export function shortBy(r: Road | null, before: Time, now: Time, fromDay: DayKey, today: DayKey, toDay: DayKey, more: readonly Range[] = []): { needs: number; has: number } | null {
  if (!r || r.size.by === "HABIT" || r.choice === "ALL" || r.edited) return null;
  const aim = partOf(r)?.hours ?? neededOf(r.size);
  const at = today > fromDay ? today : fromDay;
  const own = ownDayOf(r.size, at, r.year);
  const last = own ? addDays(own, -1) : toDay;
  const needs = middle(aim) + more.reduce((a, x) => a + middle(x), 0) - goneBy(r, before, fromDay, today);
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
