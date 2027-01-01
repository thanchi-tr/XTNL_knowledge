/**
 * What the reward screens read, and nothing else: one level, the days, the points and the offers. Types only, so the
 * server parts (level-server.ts, momentum-server.ts, free-emblems.ts, goal-pay.ts) and the screens (components/reward)
 * meet here. A missed day never takes any of it away.
 */
import type { FindShow } from "./collection-types";
import type { DayKey } from "./life-day";
import type { PerkCode } from "./momentum";

/** Everything done, as one number: level n starts at 5n² XP (level.ts). */
export interface LevelView {
  xp: number;
  level: number;
  /** 0 to 1, from this level's start to the next one's. */
  progress: number;
  startXp: number;
  nextXp: number;
  /** How much of `xp` the current life day brought (level.ts dayXp). Absent when it was not read. */
  today?: number;
}

/** A day of the week: done, covered by a rest day, set aside as away, open (today, nothing yet), missed, or still ahead. */
export type DotState = "done" | "rest" | "away" | "open" | "missed" | "ahead";
export type Medal = "bronze" | "silver" | "gold";

export interface DaysView {
  /** "Day 12": the days with something done. It only goes up. */
  total: number;
  todayDone: boolean;
  /** Monday first, seven of them. */
  dots: { day: DayKey; state: DotState }[];
  /** Done and rest days of this week. */
  count: number;
  /** Null when the week has fewer than three free days: no medal then. */
  need: Record<Medal, number> | null;
  medal: Medal | null;
  /** Days missed since the last deed, oldest first, at most 14: the gap "Welcome back" speaks of. Empty once today has a deed. */
  missedBefore: DayKey[];
  /** Every missed day of the last 14 that can still be set aside as ill or away, oldest first, whatever was done since. */
  canSetAside: DayKey[];
  /** They are already set aside as away. */
  awayToday: boolean;
  /** Yesterday is one of the days set aside: it is not asked about again. */
  awayYesterday?: boolean;
}

/** One week's part of it: last week's, say, for its own page. */
export type WeekDays = Pick<DaysView, "dots" | "count" | "need" | "medal">;

/** One pool: a level gives one point. */
export interface PointsView {
  total: number;
  spent: number;
  left: number;
}
export interface PerkOffer {
  code: PerkCode;
  name: string;
  effect: string;
  cost: number;
}
export interface EmblemOffer {
  code: string;
  name: string;
  says: string;
  /** The lower tier it takes the place of. */
  replaces: string | null;
  /** An object in place of an emblem (level-gift.ts): `code` is its id, and this is how it is drawn. */
  show?: FindShow;
}
/** Fixed in advance, not rolled: the first chest ever, and the first one after a gold week. */
export interface ChestGift {
  gift: "first" | "gold" | null;
}
/** What a milestone passed paid. xp 0 and early: passed before the time was put in, so no extra pay. */
export interface GoalPay {
  xp: number;
  mp: number;
  early: boolean;
  /** The object it gave, ready to draw. Absent: nothing is left to give, or it comes with the next settlement. */
  find?: FindShow;
}
