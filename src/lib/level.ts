/**
 * The one level: how much you have done, in total. Pure and client-importable; level-server.ts reads the rows.
 *
 *   dayXp(track, cards)        one life day's XP: what your deeds paid, and half of what your cards paid (at most
 *                              CARD_DAY_MAX), so making cards fast never outruns doing. A day never counts below 0.
 *   totalXp(rows)              the days added up
 *   levelStart(n)              the XP level n starts at: 5n²
 *   levelOf(xp, today?)        LevelView: the level, how far to the next one, both ends in XP, and the day's part when known
 *   xpToGo(view)               whole XP to the next level, never 0
 *   levelsAt(view)             level + progress, what sheet-math titleDistance takes
 *   picksOf(level)             free emblems earned: one every LEVELS_PER_PICK levels
 *   skyIndexOf(level)          the sky you stand under (sky.ts SKY_LADDER), a new one with each pick
 *   skyStrengthOf(l, p)        how strongly it is drawn: it thickens until the next sky
 *   cardXpOf / cardRoomOf      what a run of answered cards added to the level, and how much of that today still takes
 *
 * Nothing here falls for a missed day: only an undo or a reset, which take rows away, can lower it.
 */
import type { CardResult } from "@/components/workspace/review-model";
import type { LevelView } from "./reward-types";
import { SKY_LADDER } from "./sky";

/** Level n starts at LEVEL_XP × n². */
export const LEVEL_XP = 5;
/** The share of a card's points that counts toward the level. */
export const CARD_SHARE = 0.5;
/** The most XP cards can add in one life day. */
export const CARD_DAY_MAX = 60;
/** Every this many levels: a free emblem to pick, and a new sky. */
export const LEVELS_PER_PICK = 5;

const real = (n: number) => (Number.isFinite(n) ? n : 0);

/** One life day of the ledger: its TRACK XP and its card points (REVIEW and IDEA_CREATE; never FORGET). */
export interface LevelDay {
  track: number;
  cards: number;
}

export function dayXp(track: number, cards: number): number {
  return Math.max(0, real(track)) + Math.min(CARD_DAY_MAX, Math.max(0, real(cards)) * CARD_SHARE);
}

export function totalXp(days: readonly LevelDay[]): number {
  return days.reduce((sum, d) => sum + dayXp(d.track, d.cards), 0);
}

export function levelStart(level: number): number {
  return LEVEL_XP * level * level;
}

export function levelOf(xp: number, today?: number): LevelView {
  const total = Math.max(0, real(xp));
  // The epsilon keeps a sum of tenths that lands on a level's start on that level.
  const level = Math.floor(Math.sqrt(total / LEVEL_XP) + 1e-9);
  const startXp = levelStart(level);
  const nextXp = levelStart(level + 1);
  return { xp: total, level, progress: Math.max(0, Math.min(1, (total - startXp) / (nextXp - startXp))), startXp, nextXp, ...(today === undefined ? {} : { today: real(today) }) };
}

export function xpToGo(view: Pick<LevelView, "xp" | "nextXp">): number {
  return Math.max(1, Math.ceil(view.nextXp - view.xp - 1e-6));
}

export function levelsAt(view: Pick<LevelView, "level" | "progress">): number {
  return view.level + view.progress;
}

export function picksOf(level: number): number {
  return Math.floor(Math.max(0, level) / LEVELS_PER_PICK);
}

export function skyIndexOf(level: number): number {
  return Math.min(SKY_LADDER.length - 1, picksOf(level));
}

/** 0.15 on the sky's first level, up to 0.55 as the next one nears; past the last sky it stays full. */
export function skyStrengthOf(level: number, progress: number): number {
  const into = (level + progress - LEVELS_PER_PICK * skyIndexOf(level)) / LEVELS_PER_PICK;
  return 0.15 + 0.4 * Math.max(0, Math.min(1, into));
}

/** What these answers added to the level: a right answer after a miss was paid about a third, in the same session too, and a miss nothing. */
export function cardXpOf(results: readonly CardResult[]): number {
  return results.reduce((sum, { result: { correct, outcome } }) => sum + (correct && outcome.outcome === "advanced" ? outcome.pointsAwarded * CARD_SHARE : 0), 0);
}

/** How much more cards can add today: `track` is what else the day's level XP is made of. */
export function cardRoomOf(level: Pick<LevelView, "today">, track: number): number {
  return Math.max(0, CARD_DAY_MAX - (level.today === undefined ? 0 : Math.max(0, level.today - Math.max(0, track))));
}
