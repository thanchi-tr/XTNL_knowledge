/**
 * "How you've been" on Body › Mind: the words beside the 30 days' picture. Pure and client-importable: the days are
 * mind.ts monthOf's, the levels quotes.ts's; no clock, no model. Never a diagnosis, never praise or blame, and nothing
 * worked out between days: a day with no check-up is not mentioned, and nothing is said until there are enough days.
 *
 *   monthLineOf(facts)          the one sentence: none for 0 days (the page asks for the first check-up), what the
 *                               picture waits for under PICTURE_FROM, how many days so far under SAY_FROM, then the first
 *                               true line, most needed first. A hard stretch is said from PICTURE_FROM days on
 *   checkLinesOf(check, goal)   one check-up in the day's panel: when, how it felt, and what else was answered
 *   daySaidOf(day)              'Thu 31 December'
 *   nearestDayOf(month, today, column)   the checked day nearest a tapped column (0 the oldest, MONTH_DAYS − 1 today)
 */
import { DAY_START_HOUR, LIFE_TZ, addDays, daysBetween, weekdayOf, type DayKey } from "./life-day";
import { MONTH_DAYS, areaOf, cellWordsOf, type MindDay, type MoodArea, type MoodCheckView } from "./mind";
import { GOAL_LEVELS, LIFE_LEVELS } from "./quotes";

/** Fewer checked days than this: the day alone, no picture. */
export const PICTURE_FROM = 3;
/** Fewer than this: the count of days, nothing about them. */
export const SAY_FROM = 7;
/** Two groups of days are said to differ from this many steps of pleasantness apart (the axis is −4..+4). */
export const APART = 1.5;
export const EMPTY_LINE = "No check-ups yet. Four taps say how you are, and a line comes back that fits.";
export const WAITING_LINE = "The picture starts on your third day.";

export interface MonthFacts {
  /** The checked days, oldest first. */
  month: readonly MindDay[];
  today: DayKey;
  hardStretch: boolean;
  /** The contacts card is on the page, and says already that nobody has to sort it alone. */
  card?: boolean;
  /** A main goal is set: the question was about it, not about where they're heading. */
  hasGoal: boolean;
  /** Days with a session of movement. */
  moved: readonly DayKey[];
}
export interface MonthLine {
  text: string;
  /** The line is about the goal: the page's link to it goes beside it. */
  goal?: true;
}

const mean = (days: readonly MindDay[]): number => days.reduce((n, d) => n + d.mood, 0) / days.length;

/** A day's area: the one most of its check-ups were in, the latest of those when two are level. */
function areaOfDay(d: MindDay): MoodArea {
  const n = new Map<MoodArea, number>();
  for (const c of d.checks) n.set(areaOf(c.valence, c.energy), (n.get(areaOf(c.valence, c.energy)) ?? 0) + 1);
  const most = Math.max(...n.values());
  return [...d.checks].reverse().map((c) => areaOf(c.valence, c.energy)).find((a) => n.get(a) === most) ?? "middle";
}
const MOSTLY: Readonly<Record<MoodArea, string>> = { calm: "calm", excited: "upbeat", tense: "tense", low: "low or tired", middle: "in between" };
const MIXED: Readonly<Record<MoodArea, string>> = { ...MOSTLY, low: "low" };

export function monthLineOf({ month, today, hardStretch, card = false, hasGoal, moved }: MonthFacts): MonthLine | null {
  const n = month.length;
  if (n === 0) return null;
  if (n < PICTURE_FROM) return { text: WAITING_LINE };
  if (hardStretch) return { text: card ? "The last days have been heavy." : "The last days have been heavy. You don't have to sort it alone." };
  if (n < SAY_FROM) return { text: `${n} days so far.` };

  const weekFrom = addDays(today, -6);
  const week = month.filter((d) => d.day >= weekFrom);
  const before = month.filter((d) => d.day < weekFrom);
  if (week.length >= 3 && before.length >= 5) {
    const moves = mean(week) - mean(before);
    if (moves <= -APART) return { text: "This last week sat lower than the weeks before it. Small is enough today." };
    if (moves >= APART) return { text: "This last week sat higher than the weeks before it." };
  }

  const asked = month.filter((d) => d.goal !== null);
  const stuck = asked.filter((d) => d.goal !== null && d.goal <= 1).length;
  if (asked.length >= 5 && stuck * 2 >= asked.length) {
    return { text: `${hasGoal ? "Your goal" : "Where you're heading"} felt stuck or unsure on ${stuck} of ${asked.length} days. A smaller next step may help.`, goal: true };
  }

  const went = new Set(moved);
  const on = month.filter((d) => went.has(d.day));
  const off = month.filter((d) => !went.has(d.day));
  if (on.length >= 5 && off.length >= 5 && mean(on) - mean(off) >= APART) {
    return { text: `Your mood sat higher on the ${on.length} days you moved. That may be chance, but it is worth knowing.` };
  }

  const areas = new Map<MoodArea, number>();
  for (const d of month) areas.set(areaOfDay(d), (areas.get(areaOfDay(d)) ?? 0) + 1);
  const [[top, days], ...others] = [...areas].sort((a, b) => b[1] - a[1]);
  if (days >= n * 0.6) return { text: `Mostly ${MOSTLY[top]}: ${days} of ${n} days.${top === "low" ? " Telling someone can help." : ""}` };
  return { text: `A mix: ${[`${days} ${MIXED[top]} days`, ...others.map(([a, k]) => `${k} ${MIXED[a]}`)].join(", ")}.` };
}

// ── The day's panel ───────────────────────────────────────────────────────

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** 'Thu 31 December' for a life day. */
export function daySaidOf(day: DayKey): string {
  const [, m, d] = day.split("-").map(Number);
  return `${WEEKDAYS[weekdayOf(day) - 1]} ${d} ${MONTHS[m - 1]}`;
}

const CLOCK = new Intl.DateTimeFormat("en-AU", { timeZone: LIFE_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** '8:40 pm' in the life zone. Before the day turns it is said beside the day before: '1:10 am that night', not its morning. */
function timeOf(at: string): string {
  const parts = CLOCK.formatToParts(new Date(at));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour % 12 === 0 ? 12 : hour % 12}:${minute} ${hour < 12 ? "am" : "pm"}${hour < DAY_START_HOUR ? " that night" : ""}`;
}

const STRESS_SAID = ["No stress.", "Stress low.", "Some stress.", "Stress high.", "Stress very high."] as const;
const AREA_SAID: Readonly<Record<Exclude<MoodArea, "middle">, string>> = { tense: "Tense", excited: "Upbeat", low: "Low", calm: "Calm" };

/** One check-up in the panel: 'Calm, Rested' and 'Life good. Goal steady. Stress low.' (only what was answered). */
export function checkLinesOf(c: MoodCheckView, hasGoal: boolean): { time: string; feel: string; rest: string } {
  const area = areaOf(c.valence, c.energy);
  const feel = !c.word ? cellWordsOf(c.valence, c.energy) : `${area === "middle" ? cellWordsOf(c.valence, c.energy) : AREA_SAID[area]}, ${c.word}`;
  const rest = [
    c.life != null ? `Life ${LIFE_LEVELS[c.life].toLowerCase()}.` : null,
    c.goal != null ? `${hasGoal ? "Goal" : "Heading"} ${GOAL_LEVELS[c.goal].toLowerCase()}.` : null,
    c.stress != null ? STRESS_SAID[c.stress] : null,
  ];
  return { time: timeOf(c.at), feel, rest: rest.filter(Boolean).join(" ") };
}

/** A day's column in the picture: 0 the oldest day, MONTH_DAYS − 1 today. */
export const columnOf = (day: DayKey, today: DayKey): number => MONTH_DAYS - 1 - daysBetween(day, today);

/** The checked day nearest a tapped column; of two as near, the later one. Null with none. */
export function nearestDayOf(month: readonly MindDay[], today: DayKey, column: number): DayKey | null {
  let best: DayKey | null = null;
  let gap = Infinity;
  for (const { day } of month) {
    const g = Math.abs(columnOf(day, today) - column);
    if (g <= gap) {
      best = day;
      gap = g;
    }
  }
  return best;
}
