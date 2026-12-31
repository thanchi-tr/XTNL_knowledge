/**
 * The days with something done: the day number, the week's seven dots and its medal, and what a long gap changes.
 * Pure and client-importable; momentum-server.ts reads the rows (daysInputOf).
 *
 *   weekOf(input)          DaysView: everything the screens show about days
 *   weekAt(input, monday)  one week's dots, count, need and medal
 *   needOf(free)           the days bronze, silver and gold ask of a week with this many free days
 *   medalOf(count, need)   the best medal reached
 *   lastWeekGold(input)    the week before today's was gold: the next chest is a rare one
 *   smallStart(…)          the day's three begin small: a new account's first days, and the first days back
 *
 * A medal belongs to its week and is read again each time: nothing is written, so an undo takes back what it gave.
 */
import { addDays, daysBetween, weekStartKeyOf, type DayKey } from "./life-day";
import type { DaysView, DotState, Medal } from "./reward-types";

/** "I was ill or away" reaches this many days back. */
export const AWAY_BACK_DAYS = 14;
/** With fewer free days than this a week has no medal. */
const MIN_FREE = 3;
const MEDAL_DAYS: Readonly<Record<Medal, number>> = { bronze: 3, silver: 5, gold: 6 };
/** Until this many days have a deed, the day's three begin small. */
const NEW_DAYS = 7;

export interface DaysInput {
  today: DayKey;
  /** The days with a deed. */
  active: ReadonlySet<DayKey>;
  /** Missed days a rest day covered. */
  held: ReadonlySet<DayKey>;
  /** Missed days set aside as ill or away. */
  away: ReadonlySet<DayKey>;
  /** Rest days declared beforehand (Duty): they were never missed. */
  declared?: ReadonlySet<DayKey>;
}

/** Null under MIN_FREE free days. */
export function needOf(free: number): Record<Medal, number> | null {
  if (free < MIN_FREE) return null;
  const of = (m: Medal) => Math.max(1, Math.ceil((MEDAL_DAYS[m] * Math.min(7, free)) / 7));
  return { bronze: of("bronze"), silver: of("silver"), gold: of("gold") };
}

export function medalOf(count: number, need: Record<Medal, number> | null): Medal | null {
  if (!need) return null;
  return count >= need.gold ? "gold" : count >= need.silver ? "silver" : count >= need.bronze ? "bronze" : null;
}

function firstDeed(p: DaysInput): DayKey {
  let first = p.today;
  for (const d of p.active) if (d < first) first = d;
  return first;
}

function stateOf(p: DaysInput, d: DayKey): DotState {
  if (d > p.today) return "ahead";
  if (p.active.has(d)) return "done";
  if (d === p.today) return "open";
  if (p.away.has(d)) return "away";
  return p.held.has(d) || p.declared?.has(d) ? "rest" : "missed";
}

export function weekAt(p: DaysInput, monday: DayKey): Pick<DaysView, "dots" | "count" | "need" | "medal"> {
  const first = firstDeed(p);
  const dots = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => ({ day, state: stateOf(p, day) }));
  const count = dots.filter((d) => d.state === "done" || d.state === "rest").length;
  // Days before the account's first deed were never there to be kept.
  const need = needOf(dots.filter((d) => d.state !== "away" && d.day >= first).length);
  return { dots, count, need, medal: medalOf(count, need) };
}

export function weekOf(p: DaysInput): DaysView {
  let total = 0;
  let last: DayKey | null = null;
  for (const d of p.active) {
    if (d > p.today) continue;
    total += 1;
    if (last === null || d > last) last = d;
  }
  const missedBefore: DayKey[] = [];
  if (last !== null) {
    for (let i = Math.min(AWAY_BACK_DAYS, daysBetween(last, p.today) - 1); i >= 1; i--) {
      const d = addDays(p.today, -i);
      if (!p.declared?.has(d)) missedBefore.push(d);
    }
  }
  // A day a rest day covered is not one: it counts for its week as it is, and set aside it would not.
  const canSetAside: DayKey[] = [];
  const first = firstDeed(p);
  for (let i = AWAY_BACK_DAYS; i >= 1; i--) {
    const d = addDays(p.today, -i);
    if (d > first && stateOf(p, d) === "missed") canSetAside.push(d);
  }
  return {
    total,
    todayDone: p.active.has(p.today),
    ...weekAt(p, weekStartKeyOf(p.today)),
    missedBefore,
    canSetAside,
    awayToday: missedBefore.length > 0 && missedBefore.every((d) => p.away.has(d)),
    ...(p.away.has(addDays(p.today, -1)) ? { awayYesterday: true } : {}),
  };
}

export function lastWeekGold(p: DaysInput): boolean {
  return weekAt(p, addDays(weekStartKeyOf(p.today), -7)).medal === "gold";
}

/** Fewer than NEW_DAYS days with a deed before today, or one of the first two days after two or more missed ones. */
export function smallStart(active: ReadonlySet<DayKey>, today: DayKey): boolean {
  let before = 0;
  for (const d of active) if (d < today) before += 1;
  const missed = (back: number) => !active.has(addDays(today, -back));
  return before < NEW_DAYS || (missed(2) && (missed(1) || missed(3)));
}
