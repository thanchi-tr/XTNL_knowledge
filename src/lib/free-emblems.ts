/**
 * The free emblem (reward plan §3.3): every fifth level gives a gift (level-gift.ts), and a guard for the cards is one of the
 * things it can be. Pure, for the server and the screens.
 *
 *   emblemOffer(held)          the kinds there are, the one a gift offers first; fewer near the top of the lines, none at it
 *   picksLeft(level, held)     how many gifts are still to choose
 *   saysOf(code)               what one does, in a sentence
 *   planPick(code, level, rows) what a pick writes, or why it can't: decided from the rows read under the lock
 *
 * Only three kinds, because each is a whole number that works in full on its own (skill-gates keepWhole), on cards rated by hand
 * too; a percentage alone would be cut to 15%, and a longer run (CRESCENDO) counts only answers the app checks. Two of a kind never add up (the strongest counts), so a kind owned is raised, never doubled.
 */
import type { Attribute } from "@prisma/client";
import { LEVELS_PER_PICK, picksOf } from "./level";
import { LOADOUT_SLOTS } from "./loadout";
import type { EmblemOffer } from "./reward-types";
import { SKILL_POOL, getSkill, type Skill } from "./skill-pool";

/** The kinds in the offer's order, each with the line it starts on. */
export const FREE_KINDS: readonly { kind: string; attribute: Attribute }[] = [
  { kind: "WARD", attribute: "STUBBORNNESS" },
  { kind: "CLEMENCY", attribute: "SELF_RESPECT" },
  { kind: "FORTITUDE", attribute: "PHYSICAL" },
];
/** No longer offered. One already picked stays a free one: it works in full, and its level's pick is taken. */
const PAST_KINDS: readonly string[] = ["CRESCENDO"];

export const OFFER_SIZE = 3;

/** What the offer reads; a ProgressionState is one. */
export interface EmblemsHeld {
  ownedCodes: readonly string[];
  /** The ones a level gave, oldest first. */
  freeCodes: readonly string[];
  /** The gifts that were an object (level-gift.ts): each took its level's pick. */
  gifts?: number;
}

/** An UnlockedSkill row, as far as a pick reads it. */
export interface HeldRow {
  skillCode: string;
  equippedSlot: number | null;
  /** The MP it cost. A bought one always has it, so 0 is a free one; absent counts as bought. */
  masteryPaid?: number;
}

const isFreeKind = (s: Skill | undefined): s is Skill => s?.rank === "PURE" && (FREE_KINDS.some((k) => k.kind === s.archetypeCode) || PAST_KINDS.includes(s.archetypeCode));

/** The free ones among the rows, in the rows' order. */
export const freeCodesOf = (rows: readonly HeldRow[]): string[] => rows.filter((r) => r.masteryPaid === 0 && isFreeKind(getSkill(r.skillCode))).map((r) => r.skillCode);

/** What the emblem pages carry of them beside the ladder's own context: code → the level it was for. */
export interface FreeLevels {
  free?: Readonly<Record<string, number>>;
}

/** The level of the nth gift (from 0) that is no object: 5, 10, 15, past the levels whose gift was one. */
export function giftLevelAt(n: number, objects: readonly number[]): number {
  let level = LEVELS_PER_PICK;
  for (let left = n; left > 0 || objects.includes(level); level += LEVELS_PER_PICK) if (!objects.includes(level)) left -= 1;
  return level;
}
/** Each free emblem's level: code → 5, 10, 15 in the order they were taken. `objects`: the levels whose gift was an object. */
export const freeLevelsOf = (freeCodes: readonly string[], objects: readonly number[] = []): Record<string, number> => Object.fromEntries(freeCodes.map((c, i) => [c, giftLevelAt(i, objects)]));

/** The kind's next emblem: the first tier not owned, along the line that is furthest (its first line when none is). */
function nextOf({ kind, attribute }: (typeof FREE_KINDS)[number], owned: ReadonlySet<string>): { tier: number; next: Skill | null } {
  const lines = SKILL_POOL.filter((s) => s.rank === "PURE" && s.archetypeCode === kind);
  const held = lines.filter((s) => owned.has(s.code));
  const tier = Math.max(0, ...held.map((s) => s.tier));
  const top = held.filter((s) => s.tier === tier);
  const line = (top.find((s) => s.attributes[0] === attribute) ?? top[0])?.attributes[0] ?? attribute;
  return { tier, next: lines.filter((s) => s.attributes[0] === line && s.tier > tier).sort((a, b) => a.tier - b.tier)[0] ?? null };
}

/** The tier an emblem takes the place of: the one before it on its line. */
const replacedBy = (s: Skill): Skill | undefined => (s.prerequisites.length ? getSkill(s.prerequisites[0]) : undefined);

/** Three kinds, the lowest tier owned first, then FREE_KINDS' order. */
export function emblemOffer(held: Pick<EmblemsHeld, "ownedCodes">): EmblemOffer[] {
  const owned = new Set(held.ownedCodes);
  return FREE_KINDS.map((k) => nextOf(k, owned))
    .filter((k): k is { tier: number; next: Skill } => k.next !== null)
    .sort((a, b) => a.tier - b.tier)
    .slice(0, OFFER_SIZE)
    .map(({ next }) => ({ code: next.code, name: next.name, says: saysOf(next.code), replaces: replacedBy(next)?.name ?? null }));
}

/** Picks earned less picks taken. An undone level can put it below zero: what was taken stays, and the next one waits. */
export const picksLeft = (level: number, held: Pick<EmblemsHeld, "freeCodes" | "gifts">): number => Math.max(0, picksOf(level) - held.freeCodes.length - (held.gifts ?? 0));

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${word(n)} times`);

/** What it does, in a sentence; another kind's own effect text; "" for an unknown code. */
export function saysOf(code: string): string {
  const skill = getSkill(code);
  const e = skill?.effect;
  switch (e?.kind) {
    case "DEGRADATION_WARD":
      // The last one of the line (modifier-display's "Sealed"): no week can use it up.
      if (e.weeklyCharges >= 99) return "A card never drops a level.";
      return `${capital(times(e.weeklyCharges))} a week, a card about to drop a level keeps it.`;
    case "GRACE_EXTENSION":
      return `Every card waits ${word(e.extraDays)} more ${e.extraDays === 1 ? "day" : "days"} before it fades.`;
    case "STRIKE_TOLERANCE":
      return `A card can be missed ${e.extraStrikes > 2 ? `${word(e.extraStrikes)} more times` : `${times(e.extraStrikes)} more`} before it drops.`;
    case "COMBO_CEILING":
      return `A run of answers the app checks can grow by ${word(e.extraSteps)} more. Cards you rate yourself do not count.`;
    default:
      return skill?.effectText ?? "";
  }
}

export const SLOTS_FULL = "Your ten slots are full";
export const NO_PICK_LEFT = "There is no gift to pick now.";
export const NOT_ON_OFFER = "That one is not on offer now. Pick from the new ones.";

export type PickPlan =
  | { ok: true; duplicate: boolean; slot: number | null; left: number; offer: EmblemOffer }
  | { ok: false; error: string };

/** A pick against the rows as they are, `gifts` of them objects. The same one twice (a double tap, a second tab) is the first one's result. */
export function planPick(code: string, level: number, rows: readonly HeldRow[], gifts = 0): PickPlan {
  const held: EmblemsHeld = { ownedCodes: rows.map((r) => r.skillCode), freeCodes: freeCodesOf(rows), gifts };
  const left = picksLeft(level, held);
  const skill = getSkill(code);
  if (skill && held.freeCodes.includes(code)) {
    const slot = rows.find((r) => r.skillCode === code)?.equippedSlot ?? null;
    return { ok: true, duplicate: true, slot, left, offer: { code, name: skill.name, says: saysOf(code), replaces: replacedBy(skill)?.name ?? null } };
  }
  if (left < 1) return { ok: false, error: NO_PICK_LEFT };
  const offer = emblemOffer(held).find((o) => o.code === code);
  if (!skill || !offer) return { ok: false, error: NOT_ON_OFFER };

  const lower = replacedBy(skill)?.code;
  const taken = new Set(rows.map((r) => r.equippedSlot).filter((s) => s !== null));
  const free = Array.from({ length: LOADOUT_SLOTS }, (_, i) => i).find((i) => !taken.has(i));
  return { ok: true, duplicate: false, slot: rows.find((r) => r.skillCode === lower)?.equippedSlot ?? free ?? null, left: left - 1, offer };
}
