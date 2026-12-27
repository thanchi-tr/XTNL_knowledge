/**
 * The nights the nightly job (api/cron/degrade) really ran, and what counts as overdue because of them.
 *
 * A card, a level, a week or an idle balance is charged only for time the app was working: each run writes one xp-0
 * ledger row, and a day with no run is a day nothing could be reviewed, so it is not counted. With no run recorded yet
 * (the job had been refused since 2026-10-22), every overdue card starts counting from the first one.
 *
 * reachableDays and countedDueDate are pure; the rest reads and writes the ledger.
 */
import { prisma } from "./prisma";
import { cached } from "./cache";
import { activityOp, invalidateActivity, isDuplicateActivity } from "./activity";
import { daysOverdueOf } from "./forgetting";
import { addDays, dateColumn, dayKeyOf } from "./life-day";
import type { ActivityInput } from "./life-types";

const DAY_MS = 86_400_000;
const KEY_PREFIX = "nightly:";
/** How far back runs are read. */
export const NIGHTLY_WINDOW_DAYS = 400;
const NIGHTLY_TTL_MS = 600_000;

/** How many of `runs` came after `since`, up to `until`. */
export function runsAfter(runs: readonly Date[], since: Date, until: Date): number {
  return runs.filter((r) => r.getTime() > since.getTime() && r.getTime() <= until.getTime()).length;
}

/** How many of `runs` fell in [from, to). */
export function runsBetween(runs: readonly Date[], from: Date, to: Date): number {
  return runs.filter((r) => r.getTime() >= from.getTime() && r.getTime() < to.getTime()).length;
}

/**
 * Days past due that count: the calendar's, but never more than the nights the job ran since the due date plus one.
 * With the job running every night the two are the same. After an outage the first run counts 2 days at most, under
 * the 3-day grace floor, so it takes nothing. `runs` null (unknown) reads the calendar.
 */
export function reachableDays(dueDate: Date, now: Date, runs: readonly Date[] | null): number {
  const calendar = daysOverdueOf(dueDate, now);
  return runs === null ? calendar : Math.min(calendar, runsAfter(runs, dueDate, now) + 1);
}

/** The due date a level is read at: the card's own, or moved later by the days that do not count. */
export function countedDueDate(dueDate: Date, now: Date, runs: readonly Date[] | null): Date {
  const counted = reachableDays(dueDate, now, runs);
  return counted === daysOverdueOf(dueDate, now) ? dueDate : new Date(now.getTime() - counted * DAY_MS);
}

/** Bumped by a recorded run, so this process never reads a cached list from before it. */
let recorded = 0;

/** Records tonight's run: one row a UTC day, whatever the number of calls. */
export async function recordNightlyRun(userId: string, now: Date): Promise<void> {
  const row: ActivityInput = {
    source: "ADJUST",
    sink: "NONE",
    xp: 0,
    occurredAt: now,
    countsForStreak: false,
    detail: "nightly run",
    dedupeKey: `${KEY_PREFIX}${now.toISOString().slice(0, 10)}`,
  };
  try {
    await activityOp(userId, row);
  } catch (err) {
    if (!isDuplicateActivity(err)) throw err;
  }
  recorded += 1;
  invalidateActivity(row);
}

/** When the job ran, oldest first. Throws when it cannot be read: a caller that charges must not guess. */
export async function readNightlyRuns(userId: string): Promise<Date[]> {
  const rows = await prisma.activityEvent.findMany({
    where: {
      userId,
      source: "ADJUST",
      day: { gte: dateColumn(addDays(dayKeyOf(new Date()), -NIGHTLY_WINDOW_DAYS)) },
      dedupeKey: { startsWith: KEY_PREFIX },
    },
    select: { occurredAt: true },
    orderBy: { occurredAt: "asc" },
  });
  return rows.map((r) => r.occurredAt);
}

/** The same, cached for ten minutes; null when it cannot be read. */
export async function loadNightlyRuns(userId: string): Promise<Date[] | null> {
  try {
    return await cached(`nightlyRuns:${userId}:${recorded}`, [], () => readNightlyRuns(userId), NIGHTLY_TTL_MS);
  } catch (err) {
    console.error("[nightly] the job's runs could not be read:", err instanceof Error ? err.message.slice(0, 200) : err);
    return null;
  }
}
