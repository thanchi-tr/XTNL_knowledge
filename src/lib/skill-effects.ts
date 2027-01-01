import { cache } from "react";
import { prisma } from "./prisma";
import { cached } from "./cache";
import {
  computeAttributeScores,
  type AttributeScores,
  type Composition,
  type FieldContribution,
  emptyComposition,
} from "./attributes";
import { getSkill, type Skill } from "./skill-pool";
import { LOADOUT_SLOTS } from "./loadout";
import { effectiveFieldComposition } from "./attribute-inference";
import { loadFieldStreakBonuses } from "./field-streaks";
import { loadActiveDebuffs, type ActiveDebuffRow } from "./debuffs";
import { loadActiveBoons, type ActiveBoonRow } from "./boons";
import {
  foldEffects,
  foldDebuffs,
  foldBoons,
  attenuateModifiers,
  keepWhole,
  meetsRequirements,
  resolveWardAnchor,
  NEUTRAL_MODIFIERS,
  type ActiveModifiers,
} from "./skill-gates";
import { freeCodesOf, picksLeft, type HeldRow } from "./free-emblems";
import { picksOf } from "./level";
import { giftLevel, giftOffer } from "./level-gift";
import { giftGround, readGifts } from "./level-gift-server";
import { readCollectFacts } from "./collect-server";
import type { EmblemOffer } from "./reward-types";
import { resolveResonance, foldSetGrants, type LoadoutResonance } from "./loadout-sets";
import { loadAugments, computeRate, type CapitalRate } from "./capital";
import { todayKey, weekStartOf } from "./life-day";
import { fieldBreadth } from "./xp";
import type { OwnedAugment } from "./augments";
import { loadLifeTracks } from "./life-tracks-server";
import {
  attributeConditionsOf,
  frozenEmblemsOf,
  guardsLevels,
  idleFeedersOf,
  scaleFieldLevel,
  scaleLifeRows,
  traitScaleOf,
  withLevelGuards,
  type ConditionBasis,
  type TraitScale,
} from "./skill-decay";
import { loadConditionBasis } from "./skill-decay-server";

/**
 * The database half of the progression system: reads Field/streak/skill/
 * debuff state and resolves it into one `ActiveModifiers` the engine uses.
 *
 * The pure half — `foldEffects`, `unlockBlockers`, `meetsRequirements` and
 * friends — lives in `skill-gates.ts` so client components can evaluate
 * gates without pulling Prisma into the browser bundle. Everything is
 * re-exported here so existing server-side callers keep one import site.
 */

export { LOADOUT_SLOTS } from "./loadout";

export {
  foldEffects,
  foldDebuffs,
  effectiveScoreFactor,
  meetsRequirements,
  resolveWardAnchor,
  unlockBlockers,
  NEUTRAL_MODIFIERS,
  type ActiveModifiers,
  type UnlockBlocker,
  type WardSkill,
} from "./skill-gates";

export interface EquippedEntry {
  slot: number;
  skill: Skill;
  /** False when equipped but the attribute requirements are no longer met (never for a free one). */
  active: boolean;
  /**
   * Blueprint P28 (D24b): its line ("Frozen · Body 12 days idle · a Body tick thaws it (Physical 120)") when it is
   * inactive only because condition lowered a trait (the full traits meet it); null otherwise, never on a level guard,
   * and always while DECAY_LAUNCH_DAY is not in force.
   */
  frozen: string | null;
}

export interface ProgressionState {
  /** The traits now: from P28, each source counted at its attribute's condition (D24b); before it, the sources' own. */
  scores: AttributeScores;
  /**
   * The traits at full condition (P28): what the Fields and tracks built, the scores a frozen emblem thaws at, and what
   * a title reads (titles never drop). The same object as `scores` while condition decay is not in force.
   */
  fullScores: AttributeScores;
  ownedCodes: string[];
  /** The owned ones a level gave (free-emblems.ts), oldest first: in effect in their slot whatever the traits say. */
  freeCodes: string[];
  /** Slot -> skill, for the loadout bar. Sparse; length is always LOADOUT_SLOTS. */
  loadout: (EquippedEntry | null)[];
  /** Equipped AND requirements met — the only skills that fold into `modifiers`. */
  activeSkills: Skill[];
  /**
   * P28 (D24: levels never drop): equipped and meeting the full traits, the emblems in effect as before P28. What the
   * level guards read (srs.ts takes a DEGRADATION_WARD's charge from these; `modifiers`' ward, grace, interval and strike
   * fields are their fold), so forgetting and a degrade never read the condition. The same array as `activeSkills`
   * while condition decay is not in force.
   */
  fullActiveSkills: Skill[];
  /** Equipped but requirements no longer met (the frozen ones included). */
  dormantSkills: Skill[];
  /** P28: the equipped ones of those that are frozen (condition's doing, D24b): their effect and their slot's paused. */
  frozenSkills: Skill[];
  /**
   * P28: every owned emblem that is frozen, equipped or benched: code → its line ("Frozen · Body 12 days idle · a Body
   * tick thaws it (Physical 120)"). Never a level guard (skill-decay guardsLevels). Empty while decay is off.
   */
  frozen: Readonly<Record<string, string>>;
  /** Owned but not equipped. Contributes nothing. */
  benchedSkills: Skill[];
  /** Which set shapes the active loadout satisfies, and the power that unlocks. */
  resonance: LoadoutResonance;
  modifiers: ActiveModifiers;
  /** Currently-active debuffs, so the UI can name what is dragging the numbers down. */
  debuffs: ActiveDebuffRow[];
  /** Currently-active boons — Boss spoils, and equally worth naming. */
  boons: ActiveBoonRow[];
  /** Permanent capital-bought upgrades on owned emblems. */
  augments: OwnedAugment[];
  /**
   * Passive capital earned per hour by the active loadout. P28: a frozen emblem is not active, so its rate pauses with
   * its effect (D24b). Capital is claimed, and an unclaimed window (at most capital.ts ACCRUAL_CAP_HOURS) is priced at
   * the claim's rate, as it always was for a dormant emblem: hours before a freeze are paid at the rate on the day of
   * the claim, and a thaw before the claim pays them at the full rate again. The dividend retires at CREDITS_LAUNCH_DAY,
   * expected to flip before DECAY_LAUNCH_DAY (blueprint plan §5), so in the planned order no capital is priced under a
   * freeze at all.
   */
  capitalRate: CapitalRate;
}

/** One Field as the attribute scores read it: its breadth (xp.ts fieldBreadth) and effective composition. */
export interface FieldRow {
  id: string;
  name: string;
  /** fieldBreadth of the Field's Domain levels: what the attributes read, never the depth-first Field level. */
  level: number;
  composition: Composition;
}

/**
 * A Field contributes its *effective* composition — its own split blended
 * with what its Domains actually turned out to be about, weighted by the
 * points sitting in each (`effectiveFieldComposition`).
 *
 * Before this, the entire attribute substrate rested on the Field's name.
 * A Field called "Personal Skill" scored whatever that phrase happened to
 * match, no matter that every Domain under it was about statistics. Domain
 * and Idea attribution only *mean* something if they reach this function —
 * this is where automatic assignment stops being a stored label and starts
 * deciding which skills you can unlock.
 *
 * The level is the Field's breadth from its Domain levels (xp.ts
 * fieldBreadth), not the stored Field level: the Field level went depth
 * first, the attributes did not, so every unlock keeps its pace.
 */
async function loadFieldRows(): Promise<FieldRow[]> {
  return cached("fieldRows", ["fields", "ideas"], async () => {
    const fields = await prisma.field.findMany({
      // One LATERAL JOIN instead of four sequential round trips. Without
      // this Prisma fetched Field, then FieldAttribute, then Domain, then
      // DomainAttribute as separate queries — four network hops for what is
      // one question, on every single page in the app.
      relationLoadStrategy: "join",
      select: {
        id: true,
        name: true,
        attributes: { select: { attribute: true, weight: true } },
        domains: {
          select: {
            level: true,
            totalPoints: true,
            attributes: { select: { attribute: true, weight: true } },
          },
        },
      },
    });

    return fields.map((f) => {
      const own = emptyComposition();
      for (const a of f.attributes) own[a.attribute] = a.weight;

      const domains = f.domains
        .filter((d) => d.attributes.length > 0)
        .map((d) => {
          const composition = emptyComposition();
          for (const a of d.attributes) composition[a.attribute] = a.weight;
          return { composition: composition as Composition, totalPoints: d.totalPoints };
        });

      return {
        id: f.id,
        name: f.name,
        level: fieldBreadth(f.domains.map((d) => d.level)),
        composition: effectiveFieldComposition(own as Composition, domains),
      };
    });
  });
}

/**
 * Folds a Field's activity streak into its *effective level* before scoring
 * — a Field with a 30-day streak contributes as if it were several levels
 * higher, scaled by `streakMultiplier` (1 = the raw field-streaks.ts curve,
 * >1 once a STREAK_AMPLIFIER skill is active). Streak never touches
 * `composition`, so which attributes benefit is still entirely a function
 * of what the Field trains.
 *
 * M5: `lifeRows` (life-tracks.ts LifeContribution, 'Life · Body' at its
 * effectiveLevel) are appended after the Field rows, unamplified: the
 * streak multiplier (STREAK_AMPLIFIER / COVENANT) scales Field streak
 * bonuses only, and a life row's one multiplier is its own kept-week bonus,
 * already inside its level. With no life rows the scores are exactly the
 * pre-M5 ones (the same rows, in the same order).
 */
export function scoresWithStreak(
  rows: readonly FieldRow[],
  streakBonuses: Record<string, number>,
  streakMultiplier: number,
  lifeRows: readonly FieldContribution[] = []
): AttributeScores {
  const contributions: FieldContribution[] = rows.map((f) => {
    const bonusPercent = (streakBonuses[f.id] ?? 0) * streakMultiplier;
    return { fieldName: f.name, level: f.level * (1 + bonusPercent / 100), composition: f.composition };
  });
  return computeAttributeScores(lifeRows.length ? [...contributions, ...lifeRows] : contributions);
}

/**
 * The life tracks' attribute rows (M5). Empty before launch (the view is
 * the not-launched one), and empty when the read fails: a flaky life read
 * hides life for one cache window, it never takes progression (and every
 * page with it) down. The failure is logged.
 */
async function loadLifeRows(userId: string, now?: Date): Promise<FieldContribution[]> {
  try {
    const life = await loadLifeTracks(userId, now);
    return life.launched ? life.contributions : [];
  } catch (err) {
    console.error("[progression] life tracks read failed; attributes read Fields only", err);
    return [];
  }
}

/**
 * Raw attribute scores — streak bonus included at its base (1x, pre-STREAK_AMPLIFIER) strength, no RESONANCE applied.
 * Life rows included (M5), so the Seal's epithet (celebrations.ts) follows a PHYSICAL lead from Body.
 * Life is read with a fresh Date (M5 review C1): React cache() keys a Date by
 * identity, so the call never shares the page render's pre-judge memo; a
 * week judged in after() (and its band or title moment) reads the ledger the
 * judge just invalidated.
 */
export async function loadAttributeScores(userId: string): Promise<AttributeScores> {
  const [rows, streakBonuses, lifeRows] = await Promise.all([loadFieldRows(), loadFieldStreakBonuses(userId), loadLifeRows(userId, new Date())]);
  return scoresWithStreak(rows, streakBonuses, 1, lifeRows);
}

/**
 * Condition decay's basis (blueprint P28): null at once, with no read, while DECAY_LAUNCH_DAY is not in force. A failed
 * read is full condition (nothing is lowered on a read that failed), and logged.
 */
async function loadBasis(userId: string, now: Date): Promise<ConditionBasis | null> {
  try {
    return await loadConditionBasis(userId, now);
  } catch (err) {
    console.error("[progression] condition read failed; traits read at full condition", err);
    return null;
  }
}

/**
 * The scores bootstrap (loadProgression's two passes): base (1x streak) scores, the emblems they open, then the scores
 * at the streak multiplier and the RESONANCE that first pass produced. `keep` holds an emblem in the first pass whatever
 * these scores say (P28: a level guard the full traits' first pass opened, since a guard never freezes); `firstPass` is
 * returned so the lowered pass can be told which.
 */
export function bootstrapScores(
  rows: readonly FieldRow[],
  streakBonuses: Record<string, number>,
  lifeRows: readonly FieldContribution[],
  equippedSkills: Skill[],
  amplified: Set<string>,
  grafted: Set<string>,
  penalty: number,
  keep: (s: Skill) => boolean = () => false
): { scores: AttributeScores; resonancePercent: number; firstPass: Skill[] } {
  const baseScores = scoresWithStreak(rows, streakBonuses, 1, lifeRows);
  const firstPass = equippedSkills.filter((s) => meetsRequirements(s, baseScores, 0, penalty) || keep(s));
  // Attenuated on both passes. Gating on printed values and then paying out
  // attenuated ones would let a loadout unlock skills on strength it does
  // not actually have. Set grants are folded in here too — Focus and
  // Omniscient can grant RESONANCE on their own, with no individual skill
  // involved, and that has to reach the bootstrap or a loadout whose only
  // source of RESONANCE is a completed shape would gate as if it had none.
  const firstResonance = resolveResonance(firstPass);
  const firstFold = foldSetGrants(
    attenuateModifiers(foldEffects(firstPass, amplified, grafted), firstResonance.powerShare),
    firstResonance.sets
  );

  // The amplifier scales Field streaks only; the life rows ride along unamplified.
  return { scores: scoresWithStreak(rows, streakBonuses, firstFold.streakMultiplier, lifeRows), resonancePercent: firstFold.resonancePercent, firstPass };
}

/** P28 (D24b): the Field rows at their breadth × Intellect's condition, the life rows at their level × their attribute's. */
export function conditionedRows(rows: readonly FieldRow[], lifeRows: readonly FieldContribution[], scale: TraitScale): { rows: FieldRow[]; lifeRows: FieldContribution[] } {
  return { rows: rows.map((f) => ({ ...f, level: scaleFieldLevel(f.level, scale) })), lifeRows: scaleLifeRows(lifeRows, scale) };
}

/** What resolveProgression folds: loadProgressionUncached's one wave of reads (the checks build it with no database). */
export interface ProgressionReads {
  rows: readonly FieldRow[];
  streakBonuses: Record<string, number>;
  /** Oldest first. */
  owned: readonly HeldRow[];
  debuffs: ActiveDebuffRow[];
  boons: ActiveBoonRow[];
  augments: OwnedAugment[];
  lifeRows: readonly FieldContribution[];
  /** Condition decay's basis (P28); null while it is not in force. */
  basis: ConditionBasis | null;
}

/** The progression state from its reads (pure: loadProgressionUncached's fold, and what skill-decay-check drives). */
export function resolveProgression({ rows, streakBonuses, owned, debuffs, boons, augments, lifeRows, basis }: ProgressionReads): ProgressionState {
  const ownedSkills = owned
    .map((o) => getSkill(o.skillCode))
    .filter((s): s is Skill => s !== undefined);

  // Only equipped skills can contribute. Ownership is a receipt; a slot is
  // what makes an effect real.
  const slotOf = new Map<string, number>();
  for (const o of owned) {
    if (o.equippedSlot !== null && o.equippedSlot >= 0 && o.equippedSlot < LOADOUT_SLOTS) {
      slotOf.set(o.skillCode, o.equippedSlot);
    }
  }
  const equippedSkills = ownedSkills.filter((s) => slotOf.has(s.code));
  const freeCodes = freeCodesOf(owned);
  const free = new Set(freeCodes);
  const isFree = (s: Skill) => free.has(s.code);

  // Augment lookups, built once and shared by both folding passes.
  const amplified = new Set(augments.filter((a) => a.kind === "AMPLIFY").map((a) => a.skillCode));
  const grafted = new Set(augments.filter((a) => a.kind === "GRAFT").map((a) => a.skillCode));

  // Debuffs are independent of which skills are active, so their penalty is
  // resolved up front and applied in every pass below.
  const penalty = foldDebuffs(NEUTRAL_MODIFIERS, debuffs).attributePenaltyPercent;

  // The traits at full condition: exactly the scores before blueprint P28, and the only ones while it is off.
  const full = bootstrapScores(rows, streakBonuses, lifeRows, equippedSkills, amplified, grafted, penalty, isFree);
  // P28 (D24b): the traits now, each source at its attribute's condition, through the same two passes on the lowered
  // rows (so a frozen emblem's RESONANCE leaves the bootstrap with it; a level guard the full first pass opened stays,
  // since a guard never freezes). While decay is off this is `full` itself.
  const conditions = basis ? attributeConditionsOf(basis) : null;
  const scale = conditions ? traitScaleOf(conditions) : null;
  const fullFirst = new Set(full.firstPass.map((s) => s.code));
  const loweredBy = (t: TraitScale) => {
    const c = conditionedRows(rows, lifeRows, t);
    return bootstrapScores(c.rows, streakBonuses, c.lifeRows, equippedSkills, amplified, grafted, penalty, (s) => isFree(s) || (guardsLevels(s) && fullFirst.has(s.code)));
  };
  const lowered = scale ? loweredBy(scale) : full;
  const scores = lowered.scores;
  const meetsFull = (s: Skill) => isFree(s) || meetsRequirements(s, full.scores, full.resonancePercent, penalty);
  // P28 (D24: levels never drop): a level guard is in effect whenever the full traits meet it. While decay is off the
  // two sides are one, so this is the gate it always was.
  const isActive = (s: Skill) => isFree(s) || meetsRequirements(s, scores, lowered.resonancePercent, penalty) || (guardsLevels(s) && meetsFull(s));
  const activeSkills = equippedSkills.filter(isActive);
  const fullActiveSkills = scale ? equippedSkills.filter(meetsFull) : activeSkills;
  const dormantSkills = equippedSkills.filter((s) => !isActive(s));
  const benchedSkills = ownedSkills.filter((s) => !slotOf.has(s.code));

  // P28 (D24b): frozen, never re-locked. An owned emblem the lowered traits miss but the full ones meet stays owned;
  // its effect (and its slot's) is out of the fold below while it is frozen, and it thaws on the read that finds the
  // trait back. Nothing is written either way, so a thaw is never a new unlock. Its line names the idle attributes
  // feeding the trait it missed (idleFeedersOf), so it says what thaws it.
  const frozen: Record<string, string> =
    scale && conditions ? frozenEmblemsOf(ownedSkills.filter((s) => !isFree(s)), lowered, full, penalty, (trait) => idleFeedersOf(trait, { fields: rows, life: lifeRows }, conditions)) : {};
  const frozenSkills = dormantSkills.filter((s) => frozen[s.code] != null);

  const loadout: (EquippedEntry | null)[] = Array.from({ length: LOADOUT_SLOTS }, () => null);
  for (const skill of equippedSkills) {
    const slot = slotOf.get(skill.code)!;
    loadout[slot] = { slot, skill, active: isActive(skill), frozen: frozen[skill.code] ?? null };
  }

  const resonance = resolveResonance(activeSkills);
  // Order matters: skills are attenuated to what the loadout's coherence
  // actually realises, set grants land on top of that at full strength
  // (never attenuated by the powerShare they themselves produced — the
  // same reason boons sit outside the attenuation), then boons lift that,
  // then debuffs cut it. Applying debuffs last means a penalty bites the
  // state you actually have rather than being cancelled out by a fresh
  // buff.
  // Whole numbers (a ward, grace days, a longer run, extra tries) are kept under the attenuation (keepWhole), bought and
  // free alike, so four tiers of a ward are four different wards, and the sets and boons still add to them. A free one in
  // a slot is always among the active; a frozen or dormant one never is, so it gives nothing.
  const foldOf = (active: Skill[], r: LoadoutResonance) => {
    const printed = foldEffects(active, amplified, grafted);
    return foldDebuffs(foldBoons(foldSetGrants(keepWhole(attenuateModifiers(printed, r.powerShare), printed), r.sets), boons), debuffs);
  };
  const folded = foldOf(activeSkills, resonance);

  return {
    scores,
    fullScores: full.scores,
    ownedCodes: owned.map((o) => o.skillCode),
    freeCodes,
    loadout,
    activeSkills,
    fullActiveSkills,
    dormantSkills,
    frozenSkills,
    frozen,
    benchedSkills,
    resonance,
    // P28 (D24): while decay is in force the level guards (ward charges, grace, interval, strikes) are the full traits'
    // fold, so neither a frozen emblem nor its resonance moves what keeps a card's level. Off, it is the one fold as before.
    modifiers: scale ? withLevelGuards(folded, foldOf(fullActiveSkills, resolveResonance(fullActiveSkills))) : folded,
    debuffs,
    boons,
    augments,
    capitalRate: computeRate(activeSkills, augments),
  };
}

async function loadProgressionUncached(userId: string, now: Date): Promise<ProgressionState> {
  const [rows, streakBonuses, owned, debuffs, boons, augments, lifeRows, basis] = await Promise.all([
    loadFieldRows(),
    loadFieldStreakBonuses(userId),
    prisma.unlockedSkill.findMany({ where: { userId }, select: { skillCode: true, equippedSlot: true, masteryPaid: true }, orderBy: { unlockedAt: "asc" } }),
    loadActiveDebuffs(userId, now),
    loadActiveBoons(userId, now),
    loadAugments(userId),
    loadLifeRows(userId, now),
    loadBasis(userId, now),
  ]);
  return resolveProgression({ rows, streakBonuses, owned, debuffs, boons, augments, lifeRows, basis });
}

/**
 * Everything the engine and UI need about progression, in one round trip.
 *
 * RESONANCE and STREAK_AMPLIFIER are both resolved in the same two-pass
 * bootstrap: fold once against base (1x) scores to discover which owned
 * skills are active, then re-fold attribute scores with the resonance
 * percent and streak multiplier that first pass produced. Deliberately not
 * iterated to a fixed point — no chain of Resonance/Amplifier skills can
 * bootstrap itself into unlocking further copies of the same kind.
 */
export const loadProgression = cache(async (userId: string): Promise<ProgressionState> => {
  // Two layers, doing different jobs. React `cache` dedupes within a single
  // render — the nav's title badge and the page body both want progression,
  // and without it every route paid for it twice. `cached` then holds the
  // result across requests, which is what actually gets a page under a
  // second when one round trip costs ~816ms. 'life' (M5): the life tracks
  // feed the scores, so a tick, a judged week or a goal close recomputes
  // progression once; its inner loaders (field rows, streak bonuses,
  // augments) stay warm under their own keys.
  return cached(`progression:${userId}`, ["fields", "progress", "life"], () =>
    loadProgressionUncached(userId, new Date())
  );
});

/** Bypasses both cache layers. For write paths that must not act on a stale balance or skill list. */
export function loadProgressionFresh(userId: string, now: Date = new Date()): Promise<ProgressionState> {
  return loadProgressionUncached(userId, now);
}

/**
 * The gift to choose now (level-gift.ts): how many are left, the level the next one is for, and what is on offer. `offer` has
 * something in it exactly when something to pick waits: none without a pick, and none while there is nothing to give yet. For
 * Now, You and Emblems.
 */
export async function loadEmblemPicks(userId: string, level: number, now: Date = new Date()): Promise<{ left: number; offer: EmblemOffer[]; level: number }> {
  if (picksOf(level) === 0) return { left: 0, offer: [], level: 0 };
  const [held, gifts] = await Promise.all([loadProgression(userId), readGifts(userId)]);
  const left = picksLeft(level, { freeCodes: held.freeCodes, gifts: gifts.length });
  if (left === 0) return { left, offer: [], level: 0 };
  const today = todayKey(now);
  const ground = await giftGround(prisma, userId, today, await readCollectFacts(userId, today), held);
  return { left, offer: giftOffer(ground), level: giftLevel(ground) };
}

/** Modifiers alone — the hot path for the review engine. */
export async function loadModifiers(userId: string): Promise<ActiveModifiers> {
  return (await loadProgression(userId)).modifiers;
}

// The life week (Monday 04:00 local, life-day.ts) — fixed rather than a
// rolling 7 days, so "N uses per week" means something consistent, and the
// same week the quota and the life system count in. `weekAnchor` is compared
// by equality, so moving the anchor from Monday 00:00 UTC refreshed every
// ward's charges once, in the player's favour.
function currentWeekAnchor(now: Date): Date {
  return weekStartOf(now);
}

/**
 * Attempts to spend one weekly charge of whichever owned, active
 * DEGRADATION_WARD skill `resolveWardAnchor` picks. Returns that skill on
 * success (caller must not degrade), or `undefined` if no ward is active or
 * its charges are exhausted for the current life week — caller proceeds with
 * the normal degradation.
 */
export async function tryConsumeWardCharge(
  userId: string,
  activeSkills: Skill[],
  now: Date = new Date()
): Promise<Skill | undefined> {
  const anchor = resolveWardAnchor(activeSkills);
  if (!anchor) return undefined;

  const weeklyCharges = anchor.effect.weeklyCharges;
  const weekAnchor = currentWeekAnchor(now);
  const existing = await prisma.unlockedSkill.findUnique({
    where: { userId_skillCode: { userId, skillCode: anchor.code } },
  });

  const usesThisWeek = existing && existing.weekAnchor.getTime() === weekAnchor.getTime() ? existing.usesThisWeek : 0;
  if (usesThisWeek >= weeklyCharges) return undefined;

  await prisma.unlockedSkill.upsert({
    where: { userId_skillCode: { userId, skillCode: anchor.code } },
    create: { userId, skillCode: anchor.code, usesThisWeek: 1, weekAnchor },
    update: { usesThisWeek: usesThisWeek + 1, weekAnchor },
  });

  return anchor;
}
