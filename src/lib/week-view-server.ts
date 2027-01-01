/**
 * What "Your week" is drawn from (server only; the rules are week-view.ts). Reads only, in one wave.
 *
 *   loadWeekView(userId, which, now?)    → WeekView   a part that fails to load leaves itself out and is logged once
 *   weekWorthLooking(userId, monday)     → boolean    that week has enough in it to look back at (Now and the bell ask)
 *
 * What was felt goes into the view and nowhere else: no value of it is logged, stored or priced here.
 */
import { yearBriefs } from "./year-goal-read";
import { prisma } from "./prisma";
import { loadMainGoal } from "./goal-day-server";
import { isMissingGoalTable } from "./goal-plan-server";
import { weekReviewKey } from "./duty-economy";
import { activeDaysOf, type GrowthFacts } from "./growth";
import { readGrowthFacts } from "./growth-server";
import { addDays, todayKey, weekKeyOf, type DayKey } from "./life-day";
import { loadMindView } from "./mind-server";
import { loadMomentum } from "./momentum-server";
import { reviewedWeek } from "./rituals";
import { noteWeeksOf, weekNoteKey, weekViewOf, type WeekInput, type WeekView } from "./week-view";

/** With fewer days than this a week has nothing to look back at yet. */
export const WORTH_DAYS = 3;

/** The days of the week from `monday` with a deed, a session or a check-up. */
export function daysInWeek(facts: GrowthFacts, monday: DayKey): number {
  const sunday = addDays(monday, 6);
  return new Set([...activeDaysOf(facts, monday, sunday), ...facts.checks.filter((d) => d >= monday && d <= sunday)]).size;
}

/** From the same cached rows as You's "Last 30 days", so it costs no read of its own. False when they can't be read. */
export async function weekWorthLooking(userId: string, monday: DayKey): Promise<boolean> {
  try {
    return daysInWeek(await readGrowthFacts(userId), monday) >= WORTH_DAYS;
  } catch (err) {
    console.error("your week: whether it is worth a look failed to load.", err);
    return false;
  }
}

/** `which` null: the page picks the week that has something to say (week-view.ts). `hardToday`: the device's own mark (hard-day.ts). */
export async function loadWeekView(userId: string, which: "this" | "last" | null = null, now: Date = new Date(), hardToday = false): Promise<WeekView> {
  const today = todayKey(now);
  let failed = false;
  const part = <T>(what: string, read: Promise<T>): Promise<T | null> =>
    read.catch((err: unknown) => {
      failed = true;
      console.error(`your week: ${what} failed to load.`, err);
      return null;
    });
  const [thisMonday, lastMonday] = noteWeeksOf(today);
  const keys = [weekNoteKey(weekKeyOf(thisMonday)), weekNoteKey(weekKeyOf(lastMonday))];
  const review = reviewedWeek(today);
  const marker = review && weekReviewKey(review.weekKey);
  const [momentum, facts, main, plan, mind, notes, years] = await Promise.all([
    part("the days", loadMomentum(userId, today, { now })),
    part("what was done", readGrowthFacts(userId, now)),
    loadMainGoal(userId, now),
    part(
      "the goal's steps",
      prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null }, select: { plan: true, marks: true } }).catch((err: unknown) => {
        if (!isMissingGoalTable(err)) throw err;
        return null;
      })
    ),
    loadMindView(userId, now),
    part("its note", prisma.activityEvent.findMany({ where: { userId, dedupeKey: { in: marker ? [...keys, marker] : keys } }, select: { dedupeKey: true, detail: true } })),
    yearBriefs(userId, now),
  ]);
  const noteOf = (key: string) => notes?.find((n) => n.dedupeKey === key)?.detail ?? null;
  const input: WeekInput = {
    today,
    which,
    days: momentum?.live ? { this: momentum.days, last: momentum.lastWeekDays, total: momentum.days.total } : null,
    facts,
    goal: main && { view: main, plan },
    year: years.find((g) => g.slot === 0) ?? null,
    // A failed read of the check-ups says so in its own log; one that is off or missing is simply not there.
    mind: mind.ready ? mind : null,
    notes: { this: noteOf(keys[0]), last: noteOf(keys[1]) },
    looked: marker !== null && notes?.some((n) => n.dedupeKey === marker) === true,
    hardToday,
    failed: failed || mind.failed,
  };
  return weekViewOf(input);
}
