import { prisma } from "./prisma";
import { invalidate } from "./cache";
import { DEBUFF_META, DEBUFF_KINDS, type DebuffKind, type ActiveDebuffRow } from "./debuff-meta";
import { todayKey } from "./life-day";
import { DOUBT_ON } from "./field-streaks";
import { FATIGUE_ID_PREFIX, fatigueDaySuffixOf } from "./review-fatigue";

/**
 * Debuffs — the mirror image of an unlocked skill. This module owns the
 * database side; the vocabulary and pure folding helpers live in
 * `debuff-meta.ts` so client components can read them without pulling
 * Prisma into the browser bundle.
 *
 * Three rules keep this on the honest side of the line this project has
 * already drawn elsewhere (see the README's "no slot-machine" section):
 *
 * 1. **Never random.** A debuff is always caused by a specific, legible
 *    setback the player can point at — losing a Boss fight they chose to
 *    start, or letting a long Field streak die. Nothing here rolls dice
 *    against the user.
 * 2. **Never destructive.** Debuffs only ever touch `ActiveModifiers`.
 *    They cannot degrade an Idea, remove points, or take a skill away —
 *    the knowledge base is never collateral. The worst a debuff does is
 *    make the next few days' *gains* smaller.
 * 3. **Always self-expiring and bounded.** Every debuff carries its own
 *    `expiresAt` and a magnitude capped by its own table entry, so a bad
 *    week can never compound into an unrecoverable state.
 *
 * Re-applying a debuff that is already active is a refresh, not a stack:
 * `foldDebuffs` takes the single worst magnitude per kind, and the newer
 * row simply carries the later expiry. That falls out of the fold rule
 * rather than needing special-casing at the write site.
 */

export {
  DEBUFF_META,
  DEBUFF_KINDS,
  worstByKind,
  type DebuffKind,
  type DebuffMeta,
  type ActiveDebuffRow,
} from "./debuff-meta";

/** The kinds in force: DOUBT is off while DOUBT_ON is false, for a new one and for one stored before. */
const inForce = (kind: string): kind is DebuffKind => (DEBUFF_KINDS as string[]).includes(kind) && (kind !== "DOUBT" || DOUBT_ON);

/** Writes a debuff, unless its kind is off. Magnitude defaults to (and is clamped by) the kind's own table entry. */
export async function applyDebuff(
  userId: string,
  kind: DebuffKind,
  reason: string,
  now: Date = new Date(),
  magnitude?: number
): Promise<void> {
  if (!inForce(kind)) return;
  const meta = DEBUFF_META[kind];
  const clamped = Math.min(meta.maxMagnitude, Math.max(0, magnitude ?? meta.defaultMagnitude));
  const expiresAt = new Date(now.getTime() + meta.durationHours * 3_600_000);

  await prisma.activeDebuff.create({
    data: { userId, kind, magnitude: clamped, reason, expiresAt },
  });
  invalidate("progress");
}

export async function loadActiveDebuffs(userId: string, now: Date = new Date()): Promise<ActiveDebuffRow[]> {
  const rows = await prisma.activeDebuff.findMany({
    where: { userId, expiresAt: { gt: now } },
    orderBy: { expiresAt: "desc" },
    select: { kind: true, magnitude: true, reason: true, expiresAt: true },
  });
  // `kind` is a free string column (no DB enum, same reasoning as
  // MasteryLedgerEntry.reason) — drop anything the current pool no longer
  // recognises, and a kind that is off, rather than letting it fold into a modifier by accident.
  return rows.filter((r): r is ActiveDebuffRow => inForce(r.kind));
}

/**
 * Housekeeping for the daily Cron — expired rows are inert either way, this just stops the table growing forever.
 *
 * Except today's review-fatigue row (blueprint P30), kept until its day is over: its id is the day's once-a-day key
 * (review-fatigue fatigueIdOf), so deleting it while the day lasts would let the next answer apply Fatigued a second
 * time. It goes with the first purge after its day. No such row exists while FATIGUE_LAUNCH_DAY is null.
 */
export async function purgeExpiredDebuffs(now: Date = new Date()): Promise<number> {
  const today = { startsWith: FATIGUE_ID_PREFIX, endsWith: fatigueDaySuffixOf(todayKey(now)) };
  const { count } = await prisma.activeDebuff.deleteMany({ where: { expiresAt: { lte: now }, NOT: { id: today } } });
  if (count > 0) invalidate("progress");
  return count;
}
