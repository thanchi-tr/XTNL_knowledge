import { saysOf } from "./free-emblems";
import { LOADOUT_SLOTS } from "./loadout";
import { resolveResonance } from "./loadout-sets";
import { NEUTRAL_MODIFIERS, attenuateModifiers, foldEffects, keepWhole, type ActiveModifiers } from "./skill-gates";
import type { Skill, SkillEffect } from "./skill-pool";

/**
 * Turns the folded `ActiveModifiers` into the lines an inventory screen
 * shows: "what am I actually running right now."
 *
 * Only deviations from neutral are emitted. A loadout screen listing
 * thirteen rows of "no change" would bury the two that matter, and the
 * whole reason this view exists is that the numbers were previously
 * invisible — the engine used them, the player never saw them.
 *
 * Pure and DB-free, so the client can render it (see `skill-gates.ts` for
 * why that split exists).
 *
 *   describeModifiers(m)            the lines of a whole loadout
 *   emblemTruthOf(skill, active)    what ONE emblem does in this loadout, in a sentence, and its full strength beside it
 *   outdoneBy(skill, active)        the emblem in a slot that already does what this one does, or more
 *   inLoadoutWords(now)             "In your loadout: +1% points for a right answer."
 *   emblemGrantOf(skill)            what an unlock brings, said without a loadout to read
 */

export interface ModifierLine {
  label: string;
  /** Formatted for display, sign included where it reads as a delta. */
  value: string;
  /** Where in the engine this actually lands — the honesty check on every buff. */
  hook: string;
  tone: "buff" | "debuff";
}

/** Whole percents; one decimal below 1, so a small effect never reads as none. */
function percent(v: number): string {
  const shown = Math.abs(v) >= 1 || v === 0 ? Math.round(v) : Math.sign(v) * Math.max(0.1, Math.round(Math.abs(v) * 10) / 10);
  return `${shown >= 0 ? "+" : ""}${shown}%`;
}

function pct(multiplier: number): string {
  // Rounded first: 1.15 - 1 is 0.1499…, which would read as 14.99.
  return percent(Math.round((multiplier - 1) * 1e6) / 1e4);
}

export function describeModifiers(m: ActiveModifiers): ModifierLine[] {
  const lines: ModifierLine[] = [];
  const n = NEUTRAL_MODIFIERS;

  if (m.reviewYieldMultiplier !== n.reviewYieldMultiplier) {
    lines.push({
      label: "Review yield",
      value: pct(m.reviewYieldMultiplier),
      hook: "Points credited per passed review",
      tone: m.reviewYieldMultiplier >= 1 ? "buff" : "debuff",
    });
  }
  if (m.lambda !== n.lambda) {
    lines.push({
      label: "Saturation decay",
      value: `λ ${m.lambda.toFixed(2)}`,
      hook: `Down from ${n.lambda.toFixed(2)} — crowded domains keep paying`,
      tone: "buff",
    });
  }
  if (m.wardCharges > 0) {
    lines.push({
      label: "Degradation ward",
      value: m.wardCharges >= 99 ? "Sealed" : `${m.wardCharges}/week`,
      hook: "Absorbs a decay that would drop an idea a level",
      tone: "buff",
    });
  }
  if (m.graceExtraDays > 0) {
    lines.push({
      label: "Grace period",
      value: `+${m.graceExtraDays}d`,
      hook: "Longer before an unreviewed idea decays",
      tone: "buff",
    });
  }
  if (m.intervalMultiplier !== n.intervalMultiplier) {
    lines.push({
      label: "Review interval",
      value: pct(m.intervalMultiplier),
      hook: "Same retention, fewer sessions",
      tone: "buff",
    });
  }
  if (m.comboCap !== n.comboCap) {
    lines.push({
      label: "Combo ceiling",
      value: `${m.comboCap} answers`,
      hook: `Baseline ${n.comboCap} — how far a run of answers counts`,
      tone: m.comboCap >= n.comboCap ? "buff" : "debuff",
    });
  }
  if (m.comboRetained > 0) {
    lines.push({
      label: "Combo anchor",
      value: `${Math.round(m.comboRetained * 100)}% kept`,
      hook: "Retained on a wrong answer, at least one, instead of resetting to zero",
      tone: "buff",
    });
  }
  if (m.masteryMultiplier !== n.masteryMultiplier) {
    lines.push({
      label: "Mastery yield",
      value: pct(m.masteryMultiplier),
      hook: "Mastery points minted, and the level-12 bonus",
      tone: "buff",
    });
  }
  if (m.extraStrikes > 0) {
    lines.push({
      label: "Strike tolerance",
      value: `+${m.extraStrikes}`,
      hook: "Extra misses before an idea degrades",
      tone: "buff",
    });
  }
  if (m.yieldFloorFraction > 0) {
    lines.push({
      label: "Yield floor",
      value: `${Math.round(m.yieldFloorFraction * 100)}% of base`,
      hook: "New ideas never pay below this, however saturated",
      tone: "buff",
    });
  }
  if (m.dedupThresholdDelta > 0) {
    lines.push({
      label: "Dedup precision",
      value: `+${(m.dedupThresholdDelta * 100).toFixed(1)}pp`,
      hook: "Fewer submissions silently auto-merged",
      tone: "buff",
    });
  }
  if (m.streakMultiplier !== n.streakMultiplier) {
    lines.push({
      label: "Days in a row",
      value: pct(m.streakMultiplier),
      hook: "Adds to what a field's days in a row are worth",
      tone: "buff",
    });
  }
  if (m.resonancePercent > 0) {
    lines.push({
      label: "Resonance",
      value: percent(m.resonancePercent),
      hook: "Added to every attribute score",
      tone: "buff",
    });
  }
  if (m.attributePenaltyPercent > 0) {
    lines.push({
      label: "Doubt",
      value: `−${m.attributePenaltyPercent}%`,
      hook: "Taken off every attribute score",
      tone: "debuff",
    });
  }

  return lines;
}

// ─── One emblem, honestly ───────────────────────────────────────────────────

export interface EmblemTruth {
  /** What it does in this loadout, a sentence: "+1% points for a right answer." */
  now: string;
  /** Its printed figure ("+8%"), null when it already gives all of it. */
  full: string | null;
}

/** The figure of an effect that is a share of something, read off the same lines the loadout shows. */
const FIGURE: Partial<Record<SkillEffect["kind"], (m: ActiveModifiers) => string>> = {
  REVIEW_YIELD: (m) => lineOf(m, "Review yield"),
  DECAY_RESISTANCE: (m) => percent(((NEUTRAL_MODIFIERS.lambda - m.lambda) / NEUTRAL_MODIFIERS.lambda) * 100).replace("+", ""),
  INTERVAL_DILATION: (m) => lineOf(m, "Review interval").replace("+", ""),
  COMBO_ANCHOR: (m) => percent(m.comboRetained * 100).replace("+", ""),
  MASTERY_YIELD: (m) => lineOf(m, "Mastery yield"),
  YIELD_FLOOR: (m) => percent(m.yieldFloorFraction * 100).replace("+", ""),
  DEDUP_PRECISION: (m) => percent(m.dedupThresholdDelta * 100).replace("+", ""),
  STREAK_AMPLIFIER: (m) => lineOf(m, "Days in a row"),
  RESONANCE: (m) => lineOf(m, "Resonance"),
};

const SENTENCE: Partial<Record<SkillEffect["kind"], (figure: string) => string>> = {
  REVIEW_YIELD: (f) => `${f} points for a right answer.`,
  DECAY_RESISTANCE: (f) => `Points for new cards in a full topic fall ${f} slower.`,
  INTERVAL_DILATION: (f) => `Cards wait ${f} longer between reviews.`,
  COMBO_ANCHOR: (f) => `A wrong answer keeps ${f} of your run of right ones, at least one. Cards you rate yourself do not count.`,
  MASTERY_YIELD: (f) => `${f} mastery points.`,
  YIELD_FLOOR: (f) => `A new card always pays at least ${f} of its points.`,
  DEDUP_PRECISION: (f) => `Two cards must be ${f} more alike to count as one.`,
  STREAK_AMPLIFIER: (f) => `${f} to what a field's days in a row add.`,
  RESONANCE: (f) => `${f} to every trait.`,
};

function lineOf(m: ActiveModifiers, label: string): string {
  return describeModifiers(m).find((l) => l.label === label)?.value ?? "+0%";
}

/** Both together do what `a` does alone: `b` adds nothing to it. */
const addsNothing = (a: Skill, b: Skill): boolean => JSON.stringify(foldEffects([a, b])) === JSON.stringify(foldEffects([a]));

/**
 * The emblem in a slot that already does what `skill` does, or more: only the strongest of a kind counts (skill-gates
 * foldEffects), so beside it `skill` has no effect of its own. Of two that are equal, the first in the loadout counts.
 */
export function outdoneBy(skill: Skill, active: readonly Skill[]): Skill | undefined {
  const kind = active.filter((s) => s.effect.kind === skill.effect.kind && s.code !== skill.code);
  const best = kind.find((s) => kind.every((o) => addsNothing(s, o)));
  if (!best || !addsNothing(best, skill)) return undefined;
  const at = active.findIndex((s) => s.code === skill.code);
  return at >= 0 && at < active.indexOf(best) && addsNothing(skill, best) ? undefined : best;
}

/**
 * What one emblem really does: its own effect at the power this loadout gives it (`active`: the emblems working in a
 * slot now), with it added when a slot is free, through the arithmetic the engine uses. Whole numbers (a ward, days of
 * grace, tries, a longer run) count in full, as the engine counts them (skill-gates keepWhole). One that a stronger of its
 * kind outdoes says that, and whether it still strengthens the others.
 */
export function emblemTruthOf(skill: Skill, active: readonly Skill[]): EmblemTruth {
  const kind = skill.effect.kind;
  const figure = FIGURE[kind];
  const sentence = SENTENCE[kind];
  const inSlot = active.some((s) => s.code === skill.code);
  const loadout = inSlot || active.length >= LOADOUT_SLOTS ? [...active] : [...active, skill];
  const better = outdoneBy(skill, active);
  if (better) {
    const lifts = resolveResonance(loadout).powerShare > resolveResonance(loadout.filter((s) => s.code !== skill.code)).powerShare;
    return { now: `Only the strongest of a kind counts, and ${better.name} already does this or more.${!lifts ? "" : inSlot ? " It still makes the others stronger." : " In a slot it would make the others stronger."}`, full: null };
  }
  if (!figure || !sentence) return { now: saysOf(skill.code), full: null };
  const { powerShare } = resolveResonance(loadout);
  const printed = foldEffects([skill]);
  const now = figure(keepWhole(attenuateModifiers(printed, powerShare), printed));
  const full = figure(printed);
  return { now: sentence(now), full: powerShare >= 1 || full === now ? null : full };
}

const lower = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** "In your loadout: +1% points for a right answer." */
export const inLoadoutWords = (now: string): string => `In your loadout: ${lower(now)}`;

/** The same on the bench: "In a slot: +1% points for a right answer." */
export const inSlotWords = (now: string): string => `In a slot: ${lower(now)}`;

/** The one line under it, when a set could still make it stronger. */
export const fullStrengthWords = (full: string): string => `At full strength: ${full}. Emblems that belong together make each other stronger.`;

/** What an unlock brings, where no loadout is at hand (its moment, kept for good): on its own, and at full strength. */
export function emblemGrantOf(skill: Skill): string {
  const { now, full } = emblemTruthOf(skill, []);
  return full ? `On its own: ${lower(now)} At full strength: ${full}.` : now;
}
