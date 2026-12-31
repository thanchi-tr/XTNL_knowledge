import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { cached, invalidate } from "./cache";
import { gradeMasteryAttestation } from "./gemini";
import { SKILL_POOL } from "./skill-pool";
import { loadProgressionFresh, unlockBlockers } from "./skill-effects";
import { dayEndOf, dayKeyOf, dayStartOf, type DayKey } from "./life-day";
import { activityOp, invalidateActivity, isDuplicateActivity } from "./activity";
import { DECAY_GRACE_REASON, isMintReasonIn, mintDetail, round2, type LifeMintInput, type LifeMintReason } from "./life-economy";
import { lifeMpModelOn } from "./momentum";
import type { ActivityInput } from "./life-types";
import { loadNightlyRuns, runsAfter } from "./nightly-runs";

/**
 * The mastery-point economy. `MasteryLedgerEntry` is append-only (see its
 * schema doc comment) — this module is the only place that writes to it,
 * across three income paths and one expense:
 *
 *   1. **Every passed review** mints a small *fraction* of a point,
 *      scaling with the level cleared (`reviewMasteryFraction`). This is
 *      what makes routine review feel like it accrues toward the skill
 *      tree instead of only paying Domain XP.
 *   2. **Mastering an Idea** (level 12, once ever) mints a whole point,
 *      scaled by MASTERY_YIELD.
 *   3. **Attestation** — a written account of what the user understands,
 *      graded by the one legitimate model call in this system
 *      (gemini.ts's gradeMasteryAttestation — judges the writing, never
 *      invents a rule). Rate-limited to once per life day (04:00 local,
 *      life-day.ts).
 *
 *   4. **Decay** debited idle points — off (MASTERY_IDLE_DECAY): unspent MP is kept.
 *
 * Life (M5) mints through `mintLifeMasteryOps`: 1.5 per kept track-week and
 * what a closed goal states, within the 8 MP life-week cap (life-economy.ts),
 * each as an MP_MINT decision row plus a ledger entry, idempotent on the
 * row's dedupe key.
 *
 * All four paths are deliberately slow. Driving one Idea from level 1 to
 * mastery yields ~2.3 points total, and the top of the tree costs
 * thousands, so reaching an Ultimate is a campaign measured in real months
 * and — because Ultimates also gate on breadth attributes — one that
 * cannot be finished inside a single subject.
 */

/**
 * Driving one Idea to level 12 is roughly a 500-day campaign. Paying 1 point
 * for it — against a pool whose cheapest emblem is 4 and whose dearest is in
 * the thousands — made the single most demanding thing a player does the
 * least rewarding. 25 is measured, not chosen: see `balance:horizon`.
 */
export const IDEA_MASTERY_POINTS = 25;
const ATTESTATION_MAX_POINTS = 3;

/**
 * Fraction of a mastery point minted per passed review, scaled by the level
 * being cleared. Linear at 0.02/level: clearing a level-1 card is worth
 * 0.02, a level-11 card 0.22, and an Idea's whole 1→12 climb sums to ~1.32
 * — meaningful in aggregate, negligible per click, which is what keeps
 * grinding easy cards from being a viable strategy against the far larger
 * costs at the top of the tree.
 */
/**
 * Per level, per passed review. At 0.02 a full day of reviewing bought a
 * fortieth of the cheapest emblem in the game, and the whole pool needed
 * seven million reviews — the emblem tail was not expensive, it was
 * decorative. This is the main income lever and it is why a deep library is
 * worth having: a level-20 Idea pays twenty times what a level-1 does.
 */
export const REVIEW_MASTERY_PER_LEVEL = 0.1;

export function reviewMasteryFraction(ideaLevel: number): number {
  return REVIEW_MASTERY_PER_LEVEL * Math.max(1, ideaLevel);
}

/**
 * Combo bonus on mastery income — a deliberately gentle, capped counterpart
 * to XP's own combo bonus (`COMBO_STEP`/`COMBO_CAP` in xp.ts), not a copy of
 * it. Mastery is the currency the entire skill tree is priced in; a linear
 * bonus here, or one with no ceiling, would let a single long session
 * outrun the slow income curve the rest of this module is built around (see
 * the module doc comment — "all four paths are deliberately slow").
 *
 * Diminishing (sqrt) rather than linear, so the first few consecutive
 * correct answers matter most and a marathon session past combo 25 buys
 * almost nothing more — capped at the same +50% ceiling XP's own combo bonus
 * tops out at, so one long streak can never out-earn what it already earns
 * in XP terms by a wide margin.
 */
export const MASTERY_COMBO_RATE = 0.1;
export const MASTERY_COMBO_CAP = 0.5;

export function comboMasteryBonus(combo: number): number {
  return 1 + Math.min(MASTERY_COMBO_CAP, MASTERY_COMBO_RATE * Math.sqrt(Math.max(0, combo)));
}

/** A Prisma op, not awaited — pushed into srs.ts's existing mastery-transition `$transaction([...])` array. */
export function mintIdeaMasteryOp(userId: string, ideaId: string, multiplier: number) {
  return prisma.masteryLedgerEntry.create({
    data: { userId, delta: IDEA_MASTERY_POINTS * multiplier, reason: "IDEA_MASTERED", ideaId },
  });
}

/** Ditto, for the per-review fraction. Same transaction, so a review's XP and its mastery income can never disagree. */
export function mintReviewFractionOp(userId: string, ideaId: string, ideaLevel: number, multiplier: number) {
  return prisma.masteryLedgerEntry.create({
    data: {
      userId,
      delta: reviewMasteryFraction(ideaLevel) * multiplier,
      reason: "REVIEW_FRACTION",
      ideaId,
    },
  });
}

export const getMasteryBalance = cache(async (userId: string): Promise<number> => {
  return cached(`masteryBalance:${userId}`, ["progress"], () => getMasteryBalanceFresh(userId));
});

/** Uncached. Spending paths must never price a purchase off a stale balance. */
export async function getMasteryBalanceFresh(userId: string): Promise<number> {
  const agg = await prisma.masteryLedgerEntry.aggregate({ where: { userId }, _sum: { delta: true } });
  // Float column — round to 2dp so a long tail of 0.02s never surfaces as
  // 4.800000000000001 in the UI or in a cost comparison.
  return Math.round((agg._sum.delta ?? 0) * 100) / 100;
}

export type AttestationResult =
  | { status: "graded"; points: number; rationale: string }
  | { status: "rate_limited"; nextAvailableAt: Date };

/**
 * Grades and records one attestation. The rate-limit check runs, and can
 * reject, before `gradeMasteryAttestation` is ever called — a blocked
 * attempt costs nothing.
 *
 * The limit is one per life day. The ledger check above the model call is
 * the cheap gate; the ATTESTATION activity row, keyed by the day, is the
 * atomic one: two submissions racing past the check cannot both commit, and
 * the loser's points roll back with its row.
 */
export async function submitAttestation(
  userId: string,
  ideaId: string | null,
  text: string,
  now: Date = new Date()
): Promise<AttestationResult> {
  const today = dayKeyOf(now);
  const usedToday = await prisma.masteryLedgerEntry.findFirst({
    where: { userId, reason: "ATTESTATION", createdAt: { gte: dayStartOf(today) } },
  });

  if (usedToday) {
    return { status: "rate_limited", nextAvailableAt: dayEndOf(today) };
  }

  const graded = await gradeMasteryAttestation(text);
  // The model's own cap is stated in the prompt; this clamp is the one that
  // actually matters, since a returned score is never trusted past it.
  const points = Math.max(0, Math.min(ATTESTATION_MAX_POINTS, Math.round(graded.points)));

  const event = {
    source: "ATTESTATION",
    sink: "NONE",
    qty: points,
    sourceId: ideaId,
    occurredAt: now,
    detail: `${points} of ${ATTESTATION_MAX_POINTS}`,
    dedupeKey: `attestation:${today}`,
  } as const;
  try {
    await prisma.$transaction([
      prisma.masteryLedgerEntry.create({
        data: { userId, delta: points, reason: "ATTESTATION", detail: graded.rationale, ideaId: ideaId ?? undefined },
      }),
      activityOp(userId, event),
    ]);
  } catch (err) {
    if (isDuplicateActivity(err)) return { status: "rate_limited", nextAvailableAt: dayEndOf(today) };
    throw err;
  }
  invalidate("progress");
  invalidateActivity(event);

  return { status: "graded", points, rationale: graded.rationale };
}

// ============================================================================
// Life mints (M5): kept weeks and goals
// ============================================================================

/** One planned life mint and the instant it is written (the judge's or the close's `now`). */
export type LifeMint = LifeMintInput & { now: Date };

/** The MasteryLedgerEntry a paying life mint writes. */
export interface LifeLedgerEntryData {
  userId: string;
  delta: number;
  reason: LifeMintReason;
  detail: string;
}

/**
 * The rows one life mint becomes, pure (scripts/character-check.ts §6):
 *
 *   event   the MP_MINT decision row: sink NONE, the track, sourceId = the
 *           goal's template id, day = the mint's life day, qty = MP paid,
 *           detail = mintDetail(reason, why), and the dedupe key that makes
 *           it happen once ('mp:LIFE_WEEK_KEPT:<TRACK>:<week>', 'mp:GOAL:<id>');
 *   ledger  the MasteryLedgerEntry with the same delta, reason and detail, or
 *           null when it pays 0 (a goal closed for nothing writes the
 *           decision row alone).
 *
 * The delta is taken as planned (already rounded and capped by the caller);
 * anything negative or not finite reads as 0, so a mint can never debit.
 * LIFE_PR is reserved and refused. A momentum reason (LIFE_CHEST, LIFE_MILESTONE, …) is refused on a day
 * before MOMENTUM_LAUNCH_DAY (always, while it is null): the model of the mint's own day decides.
 */
export function lifeMintData(userId: string, mint: LifeMint): { event: ActivityInput; ledger: LifeLedgerEntryData | null } {
  if (!isMintReasonIn(lifeMpModelOn(mint.day), mint.reason)) {
    throw new Error(`Not a life mastery reason: ${String(mint.reason)}`);
  }
  const delta = Number.isFinite(mint.delta) && mint.delta > 0 ? round2(mint.delta) : 0;
  const detail = mintDetail(mint.reason, mint.why);
  const event: ActivityInput = {
    source: "MP_MINT",
    sink: "NONE",
    track: mint.track ?? null,
    templateId: mint.templateId ?? null,
    sourceId: mint.templateId ?? null,
    day: mint.day,
    occurredAt: mint.now,
    qty: delta,
    countsForStreak: false,
    detail,
    dedupeKey: mint.dedupeKey,
  };
  return { event, ledger: delta > 0 ? { userId, delta, reason: mint.reason, detail } : null };
}

/**
 * The ops for one life mint, un-awaited, for a `$transaction([...])` array:
 * the MP_MINT row first, then the MasteryLedgerEntry only when it pays. A
 * replayed dedupe key raises P2002 on the first op and rolls back both, so a
 * key pays exactly once across renders, devices and retries.
 *
 * Callers run invalidate('progress', 'life', 'activity') after the commit:
 * the balance is cached under 'progress' and MP_MINT rows are sink NONE.
 */
export function mintLifeMasteryOps(userId: string, mint: LifeMint): Prisma.PrismaPromise<unknown>[] {
  const { event, ledger } = lifeMintData(userId, mint);
  const ops: Prisma.PrismaPromise<unknown>[] = [activityOp(userId, event)];
  if (ledger) ops.push(prisma.masteryLedgerEntry.create({ data: ledger }));
  return ops;
}

// ============================================================================
// Idle-point decay
// ============================================================================

/**
 * Off: MP you have not spent is kept, for ever. Nothing you earned is taken for being away. Turned on, the rule below
 * runs as it did, and so do its words.
 */
export const MASTERY_IDLE_DECAY: boolean = false;
/** Days without an unlock before idle points erode; each charge starts the same count again. */
export const MASTERY_IDLE_GRACE_DAYS = 10;
/** Fraction of the balance one charge takes: one charge every MASTERY_IDLE_GRACE_DAYS days at most (the Cron only looks nightly). */
export const MASTERY_DECAY_RATE = 0.05;
/** Below this, decay stops entirely — a small balance is never worth eroding to nothing. */
export const MASTERY_DECAY_FLOOR = 1;

/** Whole idle days since `since`, leaving out days the nightly job did not run (`runs` absent: the calendar's). Pure. */
export function countedIdleDays(since: Date, now: Date, runs?: readonly Date[] | null): number {
  const calendar = Math.floor((now.getTime() - since.getTime()) / 86_400_000);
  return runs ? Math.min(calendar, runsAfter(runs, since, now) + 1) : calendar;
}

const DAY_MS = 86_400_000;
/** The nightly job is due at 00:00 UTC (vercel.json) and may start up to an hour late. */
const NIGHTLY_LAG_MS = 3_600_000;

/**
 * The first nightly run that would take idle points, while an emblem can be bought: the grace is over, and enough
 * nights have run (countedIdleDays' two limits, read forward). The earliest it can be, so a warning is never late.
 */
export function nextDecayAt(since: Date, now: Date, runs?: readonly Date[] | null): Date {
  const nightFrom = (at: number) => Math.ceil((at - NIGHTLY_LAG_MS) / DAY_MS) * DAY_MS;
  let next = nightFrom(now.getTime());
  if (runs?.some((r) => r.getTime() >= next && r.getTime() <= now.getTime())) next += DAY_MS;
  let at = Math.max(next, nightFrom(since.getTime() + MASTERY_IDLE_GRACE_DAYS * DAY_MS));
  if (runs) {
    const nightsLeft = MASTERY_IDLE_GRACE_DAYS - 1 - runsAfter(runs, since, now);
    at = Math.max(at, next + (nightsLeft - 1) * DAY_MS);
  }
  return new Date(at);
}

const DECAY_PERCENT = `${Math.round(MASTERY_DECAY_RATE * 100)}%`;

/** What Emblems says under the balance while an emblem can be bought. `day` as the page writes it ("8 Jan"). */
export function masteryDecayNotice(day: string): string {
  return `Unspent MP: ${DECAY_PERCENT} goes on ${day} unless you unlock something.`;
}

/** The rule in words, for the rules page. */
export const MASTERY_DECAY_RULE = MASTERY_IDLE_DECAY
  ? `Unspent MP goes down only while there is an emblem you could buy. ${DECAY_PERCENT} of the balance goes once ${MASTERY_IDLE_GRACE_DAYS} days have passed since your last unlock, then ${DECAY_PERCENT} every ${MASTERY_IDLE_GRACE_DAYS} days until you unlock one. While you save for something you can't buy yet, nothing goes.`
  : "Unspent MP is kept: it never goes down by itself.";

/**
 * The life day the next charge falls on if nothing is unlocked, for a balance that can already buy an emblem (the
 * caller checks that). Null while nothing goes, and when it can't be read: the page then says nothing rather than guess.
 */
export async function loadNextDecayDay(userId: string, now: Date = new Date()): Promise<DayKey | null> {
  if (!MASTERY_IDLE_DECAY) return null;
  try {
    const [since, runs] = await Promise.all([
      cached(`masteryIdleSince:${userId}`, ["progress"], async () => (await idleSince(userId, now)).getTime()),
      loadNightlyRuns(userId),
    ]);
    return dayKeyOf(nextDecayAt(new Date(since), now, runs));
  } catch (err) {
    console.error("[mastery] the idle clock could not be read:", err instanceof Error ? err.message.slice(0, 200) : err);
    return null;
  }
}

export type DecayResult =
  | { status: "decayed"; amount: number; balanceAfter: number; idleDays: number }
  | { status: "skipped"; why: "off" | "no_balance" | "within_grace" | "already_today" | "saving_toward_locked" };

/**
 * Erodes hoarded mastery points — but only points that are genuinely idle.
 *
 * The distinction that makes this fair rather than punitive: decay fires
 * only when the player can *already afford something they have not bought*.
 * Every non-mastery gate on that skill is clear and the points are simply
 * sitting there. If the balance is being saved toward something still
 * locked by attributes or prerequisites — the normal state of anyone
 * working toward an Apex or Ultimate, which cost thousands — nothing
 * decays, no matter how long it takes. Without that check this mechanic
 * would make the top of the tree mathematically unreachable, since no
 * realistic income rate outruns a charge that never stops.
 *
 * Idempotent per life day, so running the Cron twice cannot double-charge.
 *
 * `runs` (nightly-runs.ts) are the nights the job ran: days it did not run are
 * not idle days.
 */
export async function decayStaleMastery(userId: string, now: Date = new Date(), runs?: readonly Date[] | null): Promise<DecayResult> {
  if (!MASTERY_IDLE_DECAY) return { status: "skipped", why: "off" };
  // Fresh throughout: this debits real points, so it must not price the
  // decision off a cached balance or a cached skill list.
  const balance = await getMasteryBalanceFresh(userId);
  if (balance <= MASTERY_DECAY_FLOOR) return { status: "skipped", why: "no_balance" };

  const decayedToday = await prisma.masteryLedgerEntry.findFirst({
    where: { userId, reason: "DECAY", createdAt: { gte: dayStartOf(dayKeyOf(now)) } },
  });
  if (decayedToday) return { status: "skipped", why: "already_today" };

  const since = await idleSince(userId, now);
  const idleDays = countedIdleDays(since, now, runs);
  if (idleDays < MASTERY_IDLE_GRACE_DAYS) return { status: "skipped", why: "within_grace" };

  const progression = await loadProgressionFresh(userId, now);
  const canAffordSomething = SKILL_POOL.some(
    (skill) =>
      unlockBlockers(skill, progression.scores, progression.ownedCodes, balance, progression.modifiers).length === 0
  );
  if (!canAffordSomething) return { status: "skipped", why: "saving_toward_locked" };

  const amount = Math.round(balance * MASTERY_DECAY_RATE * 100) / 100;
  if (amount <= 0) return { status: "skipped", why: "no_balance" };

  await prisma.masteryLedgerEntry.create({
    data: {
      userId,
      delta: -amount,
      reason: "DECAY",
      detail: `Idle ${idleDays}d with unspent points that could already be spent.`,
    },
  });
  invalidate("progress");

  return { status: "decayed", amount, balanceAfter: Math.round((balance - amount) * 100) / 100, idleDays };
}

/**
 * When the idle clock last started. It resets on any real spend, and on the previous charge, so a charge comes every
 * MASTERY_IDLE_GRACE_DAYS days rather than nightly from one old date. A zero-delta DECAY_GRACE row (M5's launch writes
 * one: life can make an emblem affordable overnight) resets it too. With none of these it is the first ledger row.
 */
async function idleSince(userId: string, now: Date): Promise<Date> {
  const lastActivity = await prisma.masteryLedgerEntry.findFirst({
    where: { userId, reason: { in: ["SKILL_UNLOCK", "DECAY", DECAY_GRACE_REASON] } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return lastActivity?.createdAt ?? (await earliestLedgerDate(userId, now));
}

async function earliestLedgerDate(userId: string, fallback: Date): Promise<Date> {
  const first = await prisma.masteryLedgerEntry.findFirst({
    // Zero-delta REVIEW_MISS rows (written for a while by the town game, now on
    // the `game` branch) are a record, not income: they must not start the idle clock.
    where: { userId, reason: { not: "REVIEW_MISS" } },
    orderBy: { createdAt: "asc" },
    select: { createdAt: true },
  });
  return first?.createdAt ?? fallback;
}
