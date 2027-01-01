/**
 * What there is to pick on You, and whether You was opened since it came: the small dot on "See all" (components/now)
 * goes once it was, and a new level brings it back once. Only two numbers are kept, in a cookie of their own. Another
 * device, or no cookies, shows the dot once more. Pure but for the two that touch the cookie.
 *
 *   picksKeyOf(perk, gift)   "12:10": the points the level gave while a perk can be had, and the level of the gift that waits
 *   picksNew(key, seen)      something in `key` that was not there when You was last opened
 */
import { LEVELS_PER_PICK, picksOf } from "./level";

export const PICKS_COOKIE = "xtnl_picks";
const KEPT_S = 365 * 86_400;

/** `perks` and `gifts`: whether there is one on offer. What is not on offer counts 0, so it is new again when it comes. */
export const picksKeyOf = (h: { perks: boolean; points: number; gifts: boolean; level: number }): string => `${h.perks ? h.points : 0}:${h.gifts ? picksOf(h.level) * LEVELS_PER_PICK : 0}`;

const two = (key: string | null | undefined): [number, number] => {
  const m = /^(\d{1,4}):(\d{1,4})$/.exec(key ?? "");
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};
export function picksNew(key: string, seen: string | null | undefined): boolean {
  const [now, was] = [two(key), two(seen)];
  return now[0] > was[0] || now[1] > was[1];
}

export const readPicks = (): string | null => document.cookie.split("; ").find((c) => c.startsWith(`${PICKS_COOKIE}=`))?.slice(PICKS_COOKIE.length + 1) ?? null;
/** For every path, as the day's own cookie is (hard-day.ts): You writes it, Now reads it. */
export function writePicks(key: string): void {
  try {
    document.cookie = `${PICKS_COOKIE}=${key}; path=/; max-age=${KEPT_S}; samesite=lax`;
  } catch {
    // No cookies: the dot shows again.
  }
}
