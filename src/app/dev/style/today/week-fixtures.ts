/**
 * "Your week" from written rows, for /dev/style/today and scripts/week-check.ts: a week a state, each through the
 * page's own rules (lib/week-view.ts), so a picture and a check never say what the page would not.
 */
import { goalTaskKey } from "@/lib/goal-day";
import type { GrowthFacts, GrowthTick } from "@/lib/growth";
import { addDays, weekStartKeyOf, zonedToInstant, type DayKey } from "@/lib/life-day";
import { monthOf, type MoodCheckView } from "@/lib/mind";
import type { WeekDays } from "@/lib/reward-types";
import type { GoalPlanRow, WeekInput } from "@/lib/week-view";
import type { MainGoal } from "@/lib/goal-view";
import { daysOf } from "../reward/fixtures";

/** A Friday. */
export const WEEK_TODAY: DayKey = "2026-10-16";
export const GOAL_ID = "g1";

export const noonOf = (day: DayKey): Date => {
  const [y, m, d] = day.split("-").map(Number);
  return zonedToInstant(y, m, d, 12);
};
/** 'd' done, 'r' covered, 'a' away, 'm' missed, 'o' today, '.' to come (reward/fixtures.ts), from this Monday. */
export function weekDaysOf(monday: DayKey, letters: string): WeekDays {
  const { dots, count, need, medal } = daysOf(letters);
  return { dots: dots.map((d, i) => ({ ...d, day: addDays(monday, i) })), count, need, medal };
}
export const tick = (day: DayKey, over: Partial<GrowthTick> = {}): GrowthTick => ({ day, status: "DONE", madeUp: false, completedAt: noonOf(day), minutes: null, template: { captureKey: null, estMinutes: 15, mvvMinutes: 5 }, feedsSkill: false, ...over });
export const practice = (day: DayKey, minutes: number | null, milestone = "0.1"): GrowthTick =>
  tick(day, { minutes, template: { captureKey: goalTaskKey(GOAL_ID, milestone, "p"), estMinutes: 40, mvvMinutes: 5 } });
export const factsOf = (over: Partial<GrowthFacts> = {}): GrowthFacts => ({ ledger: [], ticks: [], cards: [], marks: [], sessions: [], visits: [], checks: [], ...over });
let seq = 0;
export const check = (day: DayKey, valence: number, energy: number, over: Partial<MoodCheckView> = {}): MoodCheckView => ({ id: `c${++seq}`, day, at: noonOf(day).toISOString(), valence, energy, stress: null, word: null, tags: [], trigger: "SELF" as MoodCheckView["trigger"], via: "WEB" as MoodCheckView["via"], ...over });

export const mainGoal = (over: Partial<MainGoal> = {}): MainGoal =>
  ({
    id: GOAL_ID, goal: "Run 5 km without stopping", own: null, standing: "Milestone 2 of 3: Run 3 km", milestone: { key: "0.1", name: "Run 3 km", n: 2, of: 3 }, stage: { n: 1, of: 1 },
    passed: 1, known: 0, planned: 3, practised: 220, needed: 360, cards: { added: 0, learned: 0, planned: 0 }, earned: false, practice: null, test: null, finished: false,
    ...over,
  }) as MainGoal;
export const goalRow = (passedAt: string | null): GoalPlanRow => ({
  plan: { v: 1, stages: [{ name: "Start", weeks: 6 }], ladders: [{ milestones: ["Run 1 km", "Run 3 km", "Run 5 km"].map((name) => ({ name, practice: "Run", hours: 6, test: "Run it", cards: [] })) }] },
  marks: passedAt ? { "0.0": { passedAt } } : {},
});

const MON = weekStartKeyOf(WEEK_TODAY);
const at = (i: number): DayKey => addDays(MON, i);
const visits = (...ds: number[]) => ds.map((d, i) => ({ day: at(d), placeKey: `p${i}` }));

export function inputOf(over: Partial<WeekInput> = {}): WeekInput {
  return { today: WEEK_TODAY, which: null, days: { this: weekDaysOf(MON, "ddmdo.."), last: weekDaysOf(at(-7), "mmmmmmm"), total: 3 }, facts: factsOf(), goal: { view: { main: null, ready: 0, any: false }, plan: null }, mind: { month: [], hardStretch: false }, notes: { this: null, last: null }, ...over };
}
const rich = factsOf({
  ticks: [practice(at(0), 40), practice(at(1), 60), practice(at(3), 60), practice(at(-7), 40), practice(at(-5), 60), ...[0, 0, 1, 1, 3, 3, 3].map((d) => tick(at(d))), ...[-7, -6, -6].map((d) => tick(at(d)))],
  cards: [noonOf(at(1)), noonOf(at(3))],
  sessions: [at(1), at(-6)],
  visits: visits(0, 3),
  checks: [at(0), at(1), at(3)],
});
const feltWeek = monthOf([check(at(0), 2, -2), check(at(0), 3, -1), check(at(1), -1, 2), check(at(1), 2, -3), check(at(3), 3, -2), check(at(4), 1, -1), check(at(-7), 2, 2), check(at(-5), 1, -2), check(at(-4), 2, -2)], WEEK_TODAY);
const hardMonth = monthOf([0, 1, 2, 3].map((d) => check(at(d), -4, -2)), WEEK_TODAY);

export const WEEK_CASES: readonly { name: string; input: WeekInput }[] = [
  { name: "a full week, a goal under way, last week's note", input: inputOf({ days: { this: weekDaysOf(MON, "ddrdo.."), last: weekDaysOf(at(-7), "ddrddad"), total: 12 }, facts: rich, goal: { view: { main: mainGoal(), ready: 0, any: true }, plan: goalRow(null) }, mind: { month: feltWeek, hardStretch: false }, notes: { this: null, last: "Going out right after work. Shoes by the door." } }) },
  { name: "last week, with its note", input: inputOf({ which: "last", days: { this: weekDaysOf(MON, "ddrdo.."), last: weekDaysOf(at(-7), "ddrddad"), total: 12 }, facts: rich, goal: { view: { main: mainGoal(), ready: 0, any: true }, plan: goalRow(noonOf(at(-5)).toISOString()) }, mind: { month: feltWeek, hardStretch: false }, notes: { this: null, last: "Going out right after work. Shoes by the door." } }) },
  { name: "a new account", input: inputOf({ days: { this: weekDaysOf(MON, "mmmmo.."), last: weekDaysOf(at(-7), "mmmmmmm"), total: 0 } }) },
  { name: "only check-ups", input: inputOf({ days: { this: weekDaysOf(MON, "mmmmo.."), last: weekDaysOf(at(-7), "mmmmmmm"), total: 0 }, mind: { month: monthOf([check(at(3), 2, -2), check(at(4), -1, 1)], WEEK_TODAY), hardStretch: false } }) },
  { name: "nothing yet this week", input: inputOf({ which: "this", days: { this: weekDaysOf(MON, "mmmmo.."), last: weekDaysOf(at(-7), "dddmmmm"), total: 9 }, facts: factsOf({ ticks: [-7, -6, -5].map((d) => tick(at(d))) }) }) },
  { name: "no goal yet", input: inputOf({ facts: factsOf({ ticks: [0, 1, 3].map((d) => tick(at(d))) }) }) },
  { name: "a hard week", input: inputOf({ facts: rich, goal: { view: { main: mainGoal(), ready: 0, any: true }, plan: goalRow(null) }, mind: { month: hardMonth, hardStretch: true } }) },
  { name: "a hard week with nothing done", input: inputOf({ days: { this: weekDaysOf(MON, "mmmmo.."), last: weekDaysOf(at(-7), "mmmmmmm"), total: 0 }, mind: { month: hardMonth, hardStretch: true } }) },
  { name: "a part that could not be read", input: inputOf({ facts: null, failed: true }) },
];
