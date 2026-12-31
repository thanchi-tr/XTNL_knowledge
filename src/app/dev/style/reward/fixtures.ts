/** Made-up levels, weeks and chests for /dev/style/reward and scripts/now-check.ts. Nothing here is read or written anywhere. */
import { FIRST_CHEST, PERKS, chestOdds, type ChestReceipt } from "@/lib/momentum";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import { emblemOffer } from "@/lib/free-emblems";
import { addDays, type DayKey } from "@/lib/life-day";
import type { DaysView, DotState, EmblemOffer, Medal, PerkOffer } from "@/lib/reward-types";

export const REWARD_FIXTURE_STATES = [
  "bar",
  "week",
  "looks",
  "skies",
  "chest-first",
  "chest-ready",
  "chest-common",
  "chest-rare",
  "chest-full",
  "chest-yesterday",
  "chest-fails",
  "pick-emblem",
  "pick-perk",
  "end",
  "end-full",
  "end-hard-day",
  "end-first-day",
  "start",
  "cards-done",
  "welcome",
] as const;
export type RewardFixtureState = (typeof REWARD_FIXTURE_STATES)[number];
export const isRewardFixtureState = (v: unknown): v is RewardFixtureState => (REWARD_FIXTURE_STATES as readonly unknown[]).includes(v);

const MONDAY: DayKey = "2026-12-28";
const LETTER: Record<string, DotState> = { d: "done", r: "rest", a: "away", o: "open", m: "missed", ".": "ahead" };
/** A week as seven letters: d done, r rest, a away, o open (today), m missed, "." ahead. */
export function daysOf(week: string, over: Partial<DaysView> = {}): DaysView {
  const states = [...week].map((c) => LETTER[c]);
  const count = states.filter((s) => s === "done" || s === "rest").length;
  const need = { bronze: 3, silver: 5, gold: 7 };
  const medal = (["gold", "silver", "bronze"] as Medal[]).find((m) => count >= need[m]) ?? null;
  return { total: 12, todayDone: !week.includes("o"), dots: states.map((state, i) => ({ day: addDays(MONDAY, i), state })), count, need, medal, missedBefore: [], canSetAside: [], awayToday: false, ...over };
}

export function receiptOf(over: Partial<ChestReceipt> = {}): ChestReceipt {
  return { v: "chest-1", u1: 0.3, u2: 0.6, tier: "COMMON", item: null, xp: 20, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 1, ...over };
}
export const RECEIPTS = {
  first: receiptOf({ tier: "RARE", item: "COSMETIC", xp: FIRST_CHEST.xp, mp: FIRST_CHEST.mp, cosmetic: FIRST_CHEST.flame, gift: "first" }),
  common: receiptOf(),
  uncommon: receiptOf({ tier: "UNCOMMON", xp: 0, mp: 8 }),
  rest: receiptOf({ tier: "RARE", item: "FREEZE", xp: 0, freeze: true }),
  full: receiptOf({ tier: "RARE", item: "FREEZE", xp: 0, mp: 8 }),
  look: receiptOf({ tier: "RARE", item: "COSMETIC", xp: 0, cosmetic: "trim-star" }),
} as const;

export function chestOf(over: Partial<ChestView> = {}): ChestView {
  return { state: "ready", done: 3, of: 3, receipt: null, track: "CRAFT", sinceRare: 2, pityIn: 8, rareBonus: 0, odds: chestOdds(), yesterday: null, gift: null, ...over };
}

export const THREE: QuestView[] = [
  { slot: "PLAN", identity: "PLAN:REVIEWS", quest: { slot: "PLAN", kind: "REVIEWS", count: 10, title: "Review 10 cards" }, done: true, swapsLeft: 0 },
  { slot: "BODY", identity: "BODY:MOVE:20", quest: { slot: "BODY", kind: "MOVE", minutes: 20, title: "Move for 20 minutes" }, done: true, swapsLeft: 0 },
  { slot: "TASK", identity: "TASK:ANY", quest: { slot: "TASK", kind: "ANY", count: 2, title: "Finish any 2 tasks" }, done: false, swapsLeft: 0 },
];

export const EMBLEMS: EmblemOffer[] = emblemOffer({ ownedCodes: [] });
export const PERK_OFFERS: PerkOffer[] = ["D_LUCK", "P_PRACTICE", "V_STRIDE"].flatMap((c) => {
  const p = PERKS.find((x) => x.code === c);
  return p ? [{ code: p.code, name: p.name, effect: p.effect, cost: p.cost }] : [];
});
