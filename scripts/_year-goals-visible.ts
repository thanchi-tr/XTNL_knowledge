/** The four goals the prompts are tuned on. The sealed ones are never read here. */
import type { YearInput } from "../src/lib/year-goal-plan";

export interface LabGoal {
  id: string;
  days: number[];
  input: YearInput;
  /** What this person would say when asked; only the tester knows it. */
  says: string;
}
const g = (id: string, slot: number, hoursPerWeek: number, days: number[], o: Pick<YearInput, "words" | "reason" | "level" | "limits">, says: string): LabGoal => ({ id, days, says, input: { slot, hoursPerWeek, daysPerWeek: days.length, weekdays: days, answers: [], ...o } });
export const VISIBLE: LabGoal[] = [
  g("guitar", 1, 2, [3, 6, 7], { words: "play guitar and sing in front of friends", reason: "I always stop when someone walks in", level: "I know G, C, D and Em, slow changes", limits: "no amp, flat with thin walls" }, "The songs: Wonderwall is too hard; I like Stand By Me and Riptide. Acoustic guitar. I can't sing and strum at once yet."),
  g("father", 0, 3.5, [1, 2, 3, 4, 5, 6, 7], { words: "be a calmer father", reason: "I don't want my son to be scared of me", level: "I shout most evenings", limits: "" }, "One son, 6. It's bedtime and getting out the door in the morning. I shout about 5 evenings of 7. I never hit. My partner works evenings."),
  g("run", 0, 4, [1, 2, 4, 6], { words: "run a half marathon without walking", reason: "turned 45, want to still be strong at 60", level: "I can run 5 km in 34 minutes", limits: "left knee aches after hills" }, "Longest ever run is 7 km, two months ago. About 12 km in a normal week. Flat paths by the river. Doctor says the knee is fine."),
  g("hedge", 0, 7, [1, 2, 3, 4, 5, 6, 7], { words: "be ready for an equity analyst interview", reason: "leave audit before I'm 30", level: "accountant, 4 years, good with statements, never valued a company", limits: "busy season in July" }, "Auditor at a mid-size firm, works on retailers and logistics. Excel daily. Has never pitched a stock. Would like to cover retail."),
];
