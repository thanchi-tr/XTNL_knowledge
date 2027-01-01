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
