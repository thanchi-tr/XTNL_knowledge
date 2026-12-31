import { prisma } from "./prisma";
import { recordActivity } from "./activity";
import { cached } from "./cache";
import { applyDebuff } from "./debuffs";
import { goalFieldIds } from "./field-create";
import { loadMaintenanceIds } from "./field-focus";
import { addDays, dayKeyOf, dayStartOf, weekStartKeyOf, weekStartOf, type DayKey } from "./life-day";
import { runsBetween } from "./nightly-runs";
import { fieldBreadth } from "./xp";

/**
 * The weekly contribution quota: how many new Ideas each Field owes per week,
 * and what missing it costs.
 *
 * Every other pressure in this app points at *review* — cards come due, grace
 * lapses, streaks break. Nothing pushed you to keep writing, so a mature Field
 * could sit at level 12 indefinitely on recall alone while its actual subject
 * moved on. The quota is the counterweight: a Field you have invested in owes
 * you new material, and the more invested it is, the more it owes.
 *
 * A Field owes new ideas from the Monday after it reaches 10 cards. One made
 * for a goal never does: the goal's own steps say what to do next, and
 * finishing its set-up must not open a debt (`owesIdeas`). A Field that was
 * there before the goal goes on owing.
 *
 * Sub-linear in level, matching every other curve in this codebase. A small
 * Field asks for two Ideas a week; a level-9 Field asks for four; a level-36
 * Field asks for seven. Capped, because the point is a steady habit rather
 * than an escalating tax that eventually makes a strong Field unmaintainable.
 *
 * The level it reads is the Field's breadth (xp.ts fieldBreadth of its
 * Domain levels), not the depth-first Field level: the ask was sized against
 * that curve, and a Field level that went depth first must not quietly ask
 * less of a Field with many Domains. Field tiers and the boss unlock read the
 * depth-first level; they are achievements, the quota is a demand.
 */

/** Nobody is asked for less than this while the Field exists at all. */
const QUOTA_FLOOR = 1;
/** Ceiling on the weekly ask, however high a Field climbs. */
export const QUOTA_CAP = 7;
/** A Field with fewer cards than this owes nothing yet: it is still being started. */
export const QUOTA_MIN_CARDS = 10;

/** The weekly ask for a Field of this breadth (xp.ts fieldBreadth of its Domain levels). */
export function weeklyQuotaFor(breadth: number): number {
  return Math.min(QUOTA_CAP, QUOTA_FLOOR + Math.floor(Math.sqrt(Math.max(1, breadth))));
}

/**
 * Monday 04:00 local: the start of the life week (life-day.ts). Same anchor
 * `tryConsumeWardCharge` uses for its weekly charges and the life system uses
 * for its weeks, so "this week" means one thing across the whole app rather
 * than drifting by feature. (It was Monday 00:00 UTC, which for this user is
 * mid-morning Monday.)
 */
export function currentWeekAnchor(now: Date = new Date()): Date {
  return weekStartOf(now);
}

export interface FieldQuota {
  fieldId: string;
  fieldName: string;
  fieldLevel: number;
  quota: number;
  /** Non-archived Ideas created in this Field since the week anchor. */
  added: number;
  /** How many more are owed. 0 once the quota is met. */
  short: number;
  met: boolean;
}

/** A standing with what says whether it is owed at all: the Field's creation date, and its cards as the week began. */
interface DatedQuota extends FieldQuota {
  createdAt: Date;
  held: number;
}

/** Whether a Field owes ideas for the week from `weekStart`: one made during it, or after it, had no full week. */
const owesWeek = (q: DatedQuota, weekStart: Date): boolean => q.createdAt.getTime() <= weekStart.getTime();

/**
 * Whether a Field owes ideas at all: not one made for a goal, and not one still being started. The cards are counted as the week
 * began, so writing the tenth card on a Sunday doesn't put that same week in debt.
 */
const owesIdeas = (q: DatedQuota, goals: ReadonlySet<string>): boolean => q.held >= QUOTA_MIN_CARDS && !goals.has(q.fieldId);

async function loadQuotasUncached(weekStart: Date): Promise<DatedQuota[]> {
  // One relation can be counted one way per query, so the cards there before the week are a second one.
  const [fields, before] = await Promise.all([
    prisma.field.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        level: true,
        createdAt: true,
        domains: {
          select: {
            level: true,
            _count: { select: { ideas: { where: { isArchived: false, createdAt: { gte: weekStart } } } } },
          },
        },
      },
    }),
    prisma.domain.findMany({
      select: { fieldId: true, _count: { select: { ideas: { where: { isArchived: false, createdAt: { lt: weekStart } } } } } },
    }),
  ]);
  const held = new Map<string, number>();
  for (const d of before) held.set(d.fieldId, (held.get(d.fieldId) ?? 0) + d._count.ideas);

  return fields.map((f) => {
    const added = f.domains.reduce((sum, d) => sum + d._count.ideas, 0);
    const quota = weeklyQuotaFor(fieldBreadth(f.domains.map((d) => d.level)));
    return {
      fieldId: f.id,
      fieldName: f.name,
      fieldLevel: f.level,
      quota,
      added,
      short: Math.max(0, quota - added),
      met: added >= quota,
      createdAt: f.createdAt,
      held: held.get(f.id) ?? 0,
    };
  });
}

/**
 * The standing of every Field that owes ideas in the current week.
 *
 * Fields in maintenance, Fields made during the week, small Fields and a
 * goal's Field (`owesIdeas`) are dropped entirely rather than reported as
 * met: they are not owed (the judge below leaves out the same ones), so
 * showing them as satisfying a quota, or as short of one, would misstate what
 * the player is actually being asked for.
 */
export async function loadWeeklyQuotas(userId: string, now: Date = new Date()): Promise<FieldQuota[]> {
  const weekStart = currentWeekAnchor(now);
  // The goals are read beside the cache, not in it: setting one doesn't clear it.
  const [all, maintained, goals] = await Promise.all([
    cached(`quotas:${weekStart.toISOString()}`, ["fields", "ideas"], () => loadQuotasUncached(weekStart)),
    loadMaintenanceIds(userId),
    goalFieldIds(userId),
  ]);
  return all.filter((q) => owesWeek(q, weekStart) && owesIdeas(q, goals) && !maintained.has(q.fieldId));
}

// ============================================================================
// Enforcement
// ============================================================================

/** Yield lost per Field that came up short. */
const PENALTY_PER_FIELD = 0.08;
/** Hard ceiling, mirroring `DEBUFF_META.STAGNATION.maxMagnitude`. */
const PENALTY_CAP = 0.3;

/** Off: a missed week costs nothing. The standings above still say what a Field could use. */
export const STAGNATION_ON: boolean = false;

export type QuotaEnforcement =
  | { status: "skipped"; why: "off" | "already_run" | "no_fields" | "not_running" }
  | { status: "clear"; fields: number }
  | { status: "penalised"; shortFields: string[]; magnitude: number };

/**
 * Judges the week that just ended and, if any Field came up short, applies a
 * single Stagnation debuff. While STAGNATION_ON is false it judges nothing and writes nothing.
 *
 * One debuff for the whole account rather than one per Field: `foldDebuffs`
 * keeps only the worst magnitude per kind, so per-Field rows would silently
 * collapse to the same effect while making the UI claim several penalties.
 * Magnitude scales with how many Fields were neglected instead, which is the
 * honest encoding of the same information.
 *
 * **Idempotency** rides on the debuff's own lifetime. Stagnation lasts a full
 * week by design — the penalty should hold until you get another chance at
 * the quota — which means the row is still present for every later Cron run
 * in that week, and `findFirst` below sees it. That coupling is deliberate
 * but load-bearing: shortening the duration below a week would let the daily
 * Cron re-apply it. `STAGNATION_MIN_HOURS` documents the floor.
 *
 * A week that passed is ruled on once too, by an xp-0 ledger row named for it
 * (`quotaPassKey`). The standings are read as they are today, so without the
 * row a card archived on Tuesday, a Field taken out of maintenance or a Topic
 * gone up a level would fail a week that Monday had already cleared.
 */
export const STAGNATION_MIN_HOURS = 168;

/** The ledger key of a passed week, by its Monday. */
export function quotaPassKey(monday: DayKey): string {
  return `quota:${monday}`;
}

/** A week the nightly job ran fewer times than this is not judged: the app was away for most of it. */
export const QUOTA_MIN_RUNS = 4;

/** Whether the week from `from` to `to` can be judged (`runs` absent or unknown: yes). Pure. */
export function weekJudged(runs: readonly Date[] | null | undefined, from: Date, to: Date): boolean {
  return !runs || runsBetween(runs, from, to) >= QUOTA_MIN_RUNS;
}

export async function enforceWeeklyQuotas(
  userId: string,
  now: Date = new Date(),
  runs?: readonly Date[] | null,
  on: boolean = STAGNATION_ON
): Promise<QuotaEnforcement> {
  if (!on) return { status: "skipped", why: "off" };
  const weekStart = currentWeekAnchor(now);

  const alreadyRun = await prisma.activeDebuff.findFirst({
    where: { userId, kind: "STAGNATION", createdAt: { gte: weekStart } },
    select: { id: true },
  });
  if (alreadyRun) return { status: "skipped", why: "already_run" };

  // The week being judged is the one that just closed, not the one underway.
  // Stepped back by calendar days, not by 7 × 24 h, so a DST change inside
  // the week cannot shift its start by an hour.
  const lastMonday = addDays(weekStartKeyOf(dayKeyOf(now)), -7);
  const lastWeekStart = dayStartOf(lastMonday);
  const dedupeKey = quotaPassKey(lastMonday);
  const passed = await prisma.activityEvent.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
  if (passed) return { status: "skipped", why: "already_run" };
  const pass = () =>
    recordActivity(userId, { source: "ADJUST", sink: "NONE", xp: 0, occurredAt: now, countsForStreak: false, detail: "weekly quota · nothing owed", dedupeKey });

  if (!weekJudged(runs, lastWeekStart, weekStart)) return { status: "skipped", why: "not_running" };
  const [all, maintained, goals] = await Promise.all([
    loadQuotasUncached(lastWeekStart),
    loadMaintenanceIds(userId),
    goalFieldIds(userId),
  ]);
  // Maintenance is checked at judgement time, not at the start of the week:
  // putting a Field down mid-week should excuse it, not punish a decision the
  // player has already made. A goal's Field and a small one owe nothing (owesIdeas).
  const quotas = all.filter((q) => owesIdeas(q, goals) && !maintained.has(q.fieldId));
  if (quotas.length === 0) {
    if (all.length > 0) await pass();
    return { status: "skipped", why: "no_fields" };
  }

  // A Field created during the week, or after it closed, was never given a
  // full week to meet its quota: it is first judged on the week after.
  const judged = quotas.filter((q) => owesWeek(q, lastWeekStart));
  const short = judged.filter((q) => !q.met);
  if (short.length === 0) {
    await pass();
    return { status: "clear", fields: judged.length };
  }

  const magnitude = Math.min(PENALTY_CAP, short.length * PENALTY_PER_FIELD);
  const names = short.map((q) => q.fieldName);
  await applyDebuff(
    userId,
    "STAGNATION",
    `QUOTA_MISSED: ${names.join(", ")}`,
    now,
    magnitude
  );

  return { status: "penalised", shortFields: names, magnitude };
}
