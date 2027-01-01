/** What is typed of a goal for the year, before it is saved: one draft for each place, on every screen that asks for it (useTyped.ts). */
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
