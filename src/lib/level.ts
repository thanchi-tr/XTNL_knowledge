/**
 * The one level: how much you have done, in total. Pure and client-importable; level-server.ts reads the rows.
 *
 *   CARD_XP · recallXpOf(…)    what a card adds: a set amount for writing it and for each right answer, kept on its row
 *   cardPaid(levelXp)          that amount as the row stores it, so a later change of price never re-prices a past day
 *   dayXp(track, old, …)       one life day's XP: what your deeds paid, and what your cards add (at most CARD_DAY_MAX), so
 *                              making cards fast never outruns doing. A day never counts below 0.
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
import { SAME_SITTING_MS, dayKeyOf, daysBetween, todayKey, type DayKey } from "./life-day";
import type { Receipt } from "./life-types";
import type { LevelView } from "./reward-types";
import { SKY_LADDER } from "./sky";

/** Level n starts at LEVEL_XP × n². */
export const LEVEL_XP = 5;
/**
 * What a card adds to the level, whatever its type, its level, the run it was answered in or today's focus: those move its
 * review points, which are another count. Remembering on a later day pays more than writing, and most after a month.
 */
export const CARD_XP = {
  /** A new card, and the most that writing adds in one life day. */
  write: 2,
  writeDayMax: 20,
  /** Right on the day it was written: nothing was kept yet. */
  sameDay: 1,
  /** Right on a later day, and right after `longDays` or more without seeing it. */
  kept: 3,
  keptLong: 4,
  longDays: 30,
  /** Right after a miss, until the card is steady again. The miss itself adds nothing. */
  again: 1,
} as const;
/** The share of a card's review points that counts on a row from before CARD_XP: those days keep the XP they had. */
export const OLD_CARD_SHARE = 0.5;
/** The most XP cards can add in one life day, written and remembered together. */
export const CARD_DAY_MAX = 60;
/** Every this many levels: a free emblem to pick, and a new sky. */
export const LEVELS_PER_PICK = 5;

const real = (n: number) => (Number.isFinite(n) ? n : 0);

/**
 * One life day of the ledger: its TRACK XP, and its cards (REVIEW and IDEA_CREATE; never FORGET). `cards` is the review
 * points of the rows with no price of their own; `written` and `recalled` are the prices on the others.
 */
export interface LevelDay {
  track: number;
  cards: number;
  written?: number;
  recalled?: number;
}

export function dayXp(track: number, oldPoints: number, written = 0, recalled = 0): number {
  const cards = Math.max(0, real(oldPoints)) * OLD_CARD_SHARE + Math.min(CARD_XP.writeDayMax, Math.max(0, real(written))) + Math.max(0, real(recalled));
  return Math.max(0, real(track)) + Math.min(CARD_DAY_MAX, cards);
}

/** A card row's own price, as its receipt keeps it (level-server.ts sums it). */
export const cardPaid = (levelXp: number): { receipt: Receipt } => ({ receipt: { v: "card-pay/1", levelXp } as unknown as Receipt });

/**
 * What a right answer given at `now` adds. `share`: what it earns of its review points (xp.ts payShareOf), under 1 while
 * the card recovers from a miss. `lastDay`: the last life day before this one it was answered on, null when it never was,
 * and undefined when that was not read: then the month is not claimed.
 */
export function recallXpOf({ share, writtenAt, lastDay, now }: { share: number; writtenAt: Date; lastDay: DayKey | null | undefined; now: Date }): number {
  if (share < 1) return CARD_XP.again;
  const today = todayKey(now);
  const written = dayKeyOf(writtenAt);
  // Written at 03:50 and asked at 04:10 is one sitting, not a memory kept overnight.
  if (written >= today || now.getTime() - writtenAt.getTime() < SAME_SITTING_MS) return CARD_XP.sameDay;
  return lastDay !== undefined && daysBetween(lastDay ?? written, today) >= CARD_XP.longDays ? CARD_XP.keptLong : CARD_XP.kept;
}

export function totalXp(days: readonly LevelDay[]): number {
  return days.reduce((sum, d) => sum + dayXp(d.track, d.cards, d.written, d.recalled), 0);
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

/** What these answers added to the level, at the price the server stored with each: a miss adds nothing. */
export function cardXpOf(results: readonly CardResult[]): number {
  return results.reduce((sum, { result: { correct, outcome } }) => sum + (correct && outcome.outcome === "advanced" ? outcome.levelXp : 0), 0);
}

/** How much more cards can add today: `track` is what else the day's level XP is made of. */
export function cardRoomOf(level: Pick<LevelView, "today">, track: number): number {
  return Math.max(0, CARD_DAY_MAX - (level.today === undefined ? 0 : Math.max(0, level.today - Math.max(0, track))));
}
