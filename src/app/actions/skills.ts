"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { getSkill } from "@/lib/skill-pool";
import {
  loadProgressionFresh,
  unlockBlockers,
  LOADOUT_SLOTS,
  type UnlockBlocker,
} from "@/lib/skill-effects";
import { getMasteryBalanceFresh, submitAttestation, type AttestationResult } from "@/lib/mastery";
import { activityData, invalidateActivity, isDuplicateActivity } from "@/lib/activity";
import { invalidate } from "@/lib/cache";
import { ATTRIBUTE_META } from "@/lib/attributes";
import { formatExpiry } from "@/lib/format-date";
import { SKILL_POOL } from "@/lib/skill-pool";
import { SLOTS_FULL, freeCodesOf, planPick } from "@/lib/free-emblems";
import { levelOf } from "@/lib/level";
import { readLevelXp } from "@/lib/level-server";
import { isGiftObject, planGift } from "@/lib/level-gift";
import { giftGround } from "@/lib/level-gift-server";
import { readCollectFacts } from "@/lib/collect-server";
import type { FindShow } from "@/lib/collection-types";
import { todayKey } from "@/lib/life-day";
import { giftKey } from "@/lib/momentum";
import { captureSnapshot, detectCelebrations } from "@/lib/celebrations";
import type { CelebrationEvent, ProgressSnapshot } from "@/lib/celebration-types";
import { opensAfter, requirementsOf } from "@/components/skills/ladder";
import { buildUnlockEvent, firstOfDepth, mergeUnlockEvents } from "@/components/skills/unlock-event";

export type SkillActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

const UNLOCK_UNSURE = "Couldn't confirm the unlock. Try again: it can't be charged twice.";
const LOADOUT_FAILED = "Couldn't change the loadout. Try again.";
const GRADE_FAILED = "Couldn't grade it. Your text is still here. Try again.";

function describeBlockers(blockers: UnlockBlocker[]): string {
  return blockers
    .map((b) => {
      switch (b.reason) {
        case "ALREADY_OWNED":
          return "Already unlocked.";
        case "PREREQUISITE":
          return `Requires ${b.missing} first.`;
        case "ATTRIBUTE":
          return `${ATTRIBUTE_META[b.attribute].label} ${b.have.toFixed(1)} / ${b.need.toFixed(1)} needed.`;
        case "BREADTH":
          return `Breadth: ${ATTRIBUTE_META[b.attribute].label} ${b.have.toFixed(1)} / ${b.need.toFixed(1)} needed.`;
        case "MASTERY":
          return `Needs ${b.need} mastery points (have ${b.have}).`;
      }
    })
    .join(" ");
}

export interface UnlockResult {
  skillCode: string;
  masteryPaid: number;
  balanceBefore: number;
  balanceAfter: number;
  /**
   * The Ascension first (the emblem-unlock T3, with its exact cost and
   * cause), then anything else the unlock moved (a title, a band), as L3's
   * detectors return them. The client enqueues each; nothing plays twice.
   */
  events: CelebrationEvent[];
  /** The player's first emblem at this depth (13–15): its Ascension plays the Cataclysm backdrop. */
  firstOfDepth: boolean;
}

/** Never lets the celebration layer take an unlock down: a failed snapshot means no detected extras. */
async function snapshotOrNull(userId: string): Promise<ProgressSnapshot | null> {
  try {
    // The unlock scope: owned emblems, the MP balance and the levels (a first Ultimate changes the title).
    return await captureSnapshot(userId, { scope: "unlock" });
  } catch {
    return null;
  }
}

/**
 * Spends mastery points to unlock a skill. Re-checks every blocker
 * server-side against a freshly loaded `ProgressionState` — the UI's own
 * blocker list is advisory, this is the enforcement.
 *
 * Returns the unlock's Ascension (T3): the emblem, what it grants, what it
 * cost (the balance before and after, from the same fresh read that priced
 * it) and why it was allowed. Deterministic: nothing is rolled.
 */
export async function unlockSkill(skillCode: string): Promise<SkillActionResult<UnlockResult>> {
  const skill = getSkill(skillCode);
  if (!skill) {
    return { ok: false, error: "That skill does not exist." };
  }

  const userId = getCurrentUserId();
  // Both fresh: this spends points. Pricing a purchase off a cached balance
  // is exactly the kind of staleness that lets a player overspend.
  const read = await Promise.all([loadProgressionFresh(userId), getMasteryBalanceFresh(userId), snapshotOrNull(userId)]).catch((err: unknown) => {
    console.error("unlockSkill could not read the balance:", err);
    return null;
  });
  if (!read) return { ok: false, error: "Couldn't check your balance, so nothing was spent. Try again." };
  const [progression, masteryBalance, before] = read;

  const blockers = unlockBlockers(
    skill,
    progression.scores,
    progression.ownedCodes,
    masteryBalance,
    progression.modifiers
  );
  if (blockers.length > 0) {
    return { ok: false, error: describeBlockers(blockers) };
  }

  try {
    await prisma.$transaction([
      prisma.masteryLedgerEntry.create({
        data: { userId, delta: -skill.masteryCost, reason: "SKILL_UNLOCK", detail: skill.code },
      }),
      prisma.unlockedSkill.create({
        data: { userId, skillCode: skill.code, masteryPaid: skill.masteryCost },
      }),
    ]);
  } catch (err) {
    // @@unique([userId, skillCode]) race — the ALREADY_OWNED check above
    // raced with another unlock of the same skill between check and write.
    if (isDuplicateActivity(err)) return { ok: false, error: "That emblem was already unlocked." };
    // Anything else may have happened before or after the commit: the unique key makes another try safe.
    console.error("unlockSkill failed:", err);
    return { ok: false, error: UNLOCK_UNSURE };
  }
  invalidate("progress");

  const ctx = {
    scores: progression.scores,
    ownedCodes: progression.ownedCodes,
    balance: masteryBalance,
    modifiers: progression.modifiers,
  };
  const balanceAfter = masteryBalance - skill.masteryCost;
  const local = buildUnlockEvent({
    skill,
    balanceBefore: masteryBalance,
    balanceAfter,
    ownedBefore: progression.ownedCodes.length,
    poolSize: SKILL_POOL.length,
    requirements: requirementsOf(skill, ctx),
    opens: opensAfter(skill, progression.ownedCodes),
  });

  let detected: CelebrationEvent[] = [];
  if (before) {
    const after = await snapshotOrNull(userId);
    if (after) detected = await detectCelebrations(before, after, { cause: "unlock" }).catch(() => []);
  }

  return {
    ok: true,
    value: {
      skillCode: skill.code,
      masteryPaid: skill.masteryCost,
      balanceBefore: masteryBalance,
      balanceAfter,
      events: mergeUnlockEvents(local, detected),
      firstOfDepth: firstOfDepth(skill, progression.ownedCodes),
    },
  };
}

const PICK_FAILED = "Couldn't save your pick. Try again.";

export interface FreeEmblemPick {
  code: string;
  name: string;
  says: string;
  /** 0-based; null on the bench, and `note` says why. */
  slot: number | null;
  note: string | null;
  /** Picks still to choose after this one. */
  left: number;
  /** Taken before (a double tap, the other tab): nothing to play. */
  duplicate: boolean;
  /** The object, when it was one. */
  show?: FindShow;
}

/**
 * Takes a level's gift (level-gift.ts): an emblem by its code, which is put on, or an object by its id, which goes to the
 * collection. Picks and offer are decided again from the rows read under the player's life lock (tasks.ts lifeLockOp's key),
 * so two devices never take two for one level. What was done is read before it: it only says which objects are on offer.
 */
export async function pickFreeEmblem(code: string, opts?: { refresh?: boolean }): Promise<SkillActionResult<FreeEmblemPick>> {
  const object = typeof code === "string" && isGiftObject(code);
  if (typeof code !== "string" || (!object && !getSkill(code))) return { ok: false, error: "That gift does not exist." };
  const userId = getCurrentUserId();
  const now = new Date();
  const today = todayKey(now);
  try {
    const { level } = levelOf(await readLevelXp(userId));
    const facts = object ? await readCollectFacts(userId, today) : null;
    const plan = await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`life-complete:${userId}`}::text))`;
        const rows = await tx.unlockedSkill.findMany({
          where: { userId },
          select: { skillCode: true, equippedSlot: true, masteryPaid: true },
          orderBy: { unlockedAt: "asc" },
        });
        const ground = await giftGround(tx, userId, today, facts, { ownedCodes: rows.map((r) => r.skillCode), freeCodes: freeCodesOf(rows) });
        if (object) {
          const g = planGift(code, level, ground);
          if (g.ok && !g.duplicate) await tx.activityEvent.create({ data: activityData(userId, { source: "COLLECT", sink: "NONE", day: today, occurredAt: now, xp: 0, countsForStreak: false, qty: g.finish, detail: code, dedupeKey: giftKey(g.level) }) });
          return g;
        }
        const p = planPick(code, level, rows, ground.won.gifts.length);
        if (!p.ok || p.duplicate) return p;
        // The lower tier it takes the place of goes to the bench: a slot holds one.
        if (p.slot !== null) await tx.unlockedSkill.updateMany({ where: { userId, equippedSlot: p.slot }, data: { equippedSlot: null } });
        await tx.unlockedSkill.create({ data: { userId, skillCode: code, masteryPaid: 0, equippedSlot: p.slot } });
        return p;
      },
      { maxWait: 10_000, timeout: 15_000 }
    );
    if (!plan.ok) {
      // What was offered is not there any more: the new ones come with the answer.
      if (opts?.refresh === true) refresh();
      return plan;
    }
    if ("show" in plan) {
      if (!plan.duplicate) invalidateActivity({ source: "COLLECT" });
      if (opts?.refresh === true) refresh();
      const { show, left, duplicate } = plan;
      return { ok: true, value: { code, name: show.title, says: show.text ?? "", slot: null, note: null, left, duplicate, show } };
    }
    if (!plan.duplicate) invalidate("progress");
    if (opts?.refresh === true) refresh();
    const { offer, slot, left, duplicate } = plan;
    return { ok: true, value: { code, name: offer.name, says: offer.says, slot, note: slot === null ? SLOTS_FULL : null, left, duplicate } };
  } catch (err) {
    console.error("pickFreeEmblem failed:", err);
    return { ok: false, error: PICK_FAILED };
  }
}

export async function submitMasteryAttestation(
  ideaId: string | null,
  text: string
): Promise<SkillActionResult<{ points: number; rationale: string }>> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { ok: false, error: "Write something about what you now understand first." };
  }

  const userId = getCurrentUserId();
  let result: AttestationResult;
  try {
    result = await submitAttestation(userId, ideaId, trimmed);
  } catch (err) {
    console.error("submitMasteryAttestation failed:", err);
    return { ok: false, error: GRADE_FAILED };
  }

  if (result.status === "rate_limited") {
    return {
      ok: false,
      error: `One attestation is graded already today. The next is available ${formatExpiry(result.nextAvailableAt)}.`,
    };
  }

  return { ok: true, value: { points: result.points, rationale: result.rationale } };
}

// ============================================================================
// Loadout
// ============================================================================

/**
 * Equip a skill into a loadout slot, or bench it.
 *
 * Unlocking a skill no longer activates it — the ten slots do. Anything not
 * in a slot contributes nothing to `ActiveModifiers`, which is what stops a
 * long-lived account from simply holding all 749 effects at once.
 *
 * The write is a transaction because equipping is really two edits: vacate
 * whatever occupies the target slot, then move this skill in. Run
 * separately, a failure between them would leave the account either holding
 * a duplicate slot (violating the partial unique index) or silently missing
 * an effect it still believes it has.
 */
export async function equipSkill(
  skillCode: string,
  slot: number | null
): Promise<SkillActionResult<{ slot: number | null }>> {
  const userId = getCurrentUserId();

  const skill = getSkill(skillCode);
  if (!skill) {
    return { ok: false, error: "No such skill." };
  }
  if (slot !== null && (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS)) {
    return { ok: false, error: `Slot must be 0-${LOADOUT_SLOTS - 1}.` };
  }

  try {
    const owned = await prisma.unlockedSkill.findUnique({
      where: { userId_skillCode: { userId, skillCode } },
      select: { id: true },
    });
    if (!owned) {
      return { ok: false, error: "Unlock this emblem before equipping it." };
    }

    await prisma.$transaction(async (tx) => {
      if (slot !== null) {
        // Bench whatever is already here. Equipping into an occupied slot
        // swaps rather than erroring — the bar is a place you rearrange.
        await tx.unlockedSkill.updateMany({
          where: { userId, equippedSlot: slot },
          data: { equippedSlot: null },
        });
      }
      await tx.unlockedSkill.update({
        where: { userId_skillCode: { userId, skillCode } },
        data: { equippedSlot: slot },
      });
    });
  } catch (err) {
    console.error("equipSkill failed:", err);
    return { ok: false, error: LOADOUT_FAILED };
  }

  invalidate("progress");
  return { ok: true, value: { slot } };
}

/** Clears a slot without needing to know what is in it. */
export async function clearSlot(slot: number): Promise<SkillActionResult<{ slot: number }>> {
  const userId = getCurrentUserId();
  if (!Number.isInteger(slot) || slot < 0 || slot >= LOADOUT_SLOTS) {
    return { ok: false, error: `Slot must be 0-${LOADOUT_SLOTS - 1}.` };
  }
  try {
    await prisma.unlockedSkill.updateMany({
      where: { userId, equippedSlot: slot },
      data: { equippedSlot: null },
    });
  } catch (err) {
    console.error("clearSlot failed:", err);
    return { ok: false, error: LOADOUT_FAILED };
  }
  invalidate("progress");
  return { ok: true, value: { slot } };
}
