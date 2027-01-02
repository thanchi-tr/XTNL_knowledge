/** What is typed of a goal for the year, before it is saved: one draft for each place, on every screen that asks for it (useTyped.ts). */
import { LONGEST_SITTING, type DayTimes } from "@/lib/year-goal";
import { LATER, UNSAID } from "@/lib/year-goal-size";
import { readTyped, writeTyped } from "@/components/goals/useTyped";

export interface YearSpot { slot: number; year: number }
export const yearKey = (p: YearSpot): string => `xtnl:year:${p.year}:${p.slot}`;
/** Words from another screen become the draft's; whatever else it holds stays. Answers what it held before. */
export function keepWords(p: YearSpot, words: string): string {
  const was = readTyped(yearKey(p)) ?? {};
  writeTyped(yearKey(p), { ...was, words }, {});
  return was.words ?? "";
}

/** Of 33 steps judged on 2027-01-02, 11 had something false or unsafe in them (docs/life-plan/year-goals-plan-2027-01-02.md, Results). */
export const WRITTEN_BY_AI = "An AI writes this plan, and it can be wrong. Leave out anything that looks unsafe, and check rules, fees and methods at their source.";
export const STEP_BY_AI = "Written by an AI. If it looks unsafe or wrong, tap Another.";
/** A sentence that goes on after "It's right when". */
export const lower = (s: string): string => (/^(I\b|[A-Z]{2})/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** Why a part of the goal is left out, as it is read: the planner's reason, or the user's own choice. */
/** `box`: it stands beside a box to tick. */
export const outWords = (out: string, box = true): string => (out === "you left it out" ? "You left it out" : out === LATER ? "Kept for a later year" : out === UNSAID ? `Left out, and the plan gives no reason. ${box ? "Tick it to train it" : "You can add it under Change"}` : `Left out: ${lower(out)}`);

/** "1:1.5,6:3.5": the hours of each day as they are typed; null when every day is the same. */
export function hoursByDay(v: string | undefined): Record<number, string> | null {
  const rows = (v ?? "").split(",").map((x) => x.split(":")).filter((x) => x.length === 2);
  return rows.length ? Object.fromEntries(rows) : null;
}
export const timesText = (t: Record<number, string>): string => Object.entries(t).map(([d, h]) => `${d}:${h}`).join(",");
const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Minutes by weekday, as the boxes show them. */
export const timesAsTyped = (t: DayTimes | null | undefined): string => (t ? timesText(Object.fromEntries(Object.entries(t).map(([d, n]) => [d, String(round2((n ?? 0) / 60))]))) : "");
/** A day ticked after the boxes were opened has an hour, one unticked has none; the only day moved to another keeps its time. */
export const timesFor = (times: string, days: number[]): string => {
  const own = hoursByDay(times);
  if (!own || days.length === 0) return times;
  const only = Object.values(own).length === 1 && days.length === 1 ? Object.values(own)[0] : "1";
  return timesText(Object.fromEntries(days.map((n) => [n, own[n] ?? only])));
};
export const totalOf = (own: Record<number, string>, days: number[]): number => round2(days.reduce((a, d) => a + (Number(own[d]) || 0), 0));
/** What a form sends of its time. */
export function timeOf(hours: string, times: string, days: number[]): { hoursPerWeek: number; times: DayTimes | null } {
  const own = hoursByDay(times);
  return own ? { hoursPerWeek: Math.round(totalOf(own, days) * 2) / 2, times: Object.fromEntries(days.map((d) => [d, (Number(own[d]) || 0) * 60])) } : { hoursPerWeek: Number(hours), times: null };
}
export const evenly = (hours: string, days: number[]): string => timesText(Object.fromEntries(days.map((d) => [d, String(Math.min(LONGEST_SITTING / 60, Math.max(0.25, Math.round(((Number(hours) || 1) / days.length) * 4) / 4)))])));
