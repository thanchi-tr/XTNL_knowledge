"use client";

/** The strip over Today's lanes (MomentumCard.tsx) in the states a day has, on made-up figures. Its buttons do nothing here. */
import "@/components/reward/reward.css";
import "@/components/today/momentum.css";
import { MomentumCard, type LiveMomentum, type MomentumCardActions } from "@/components/today/MomentumCard";
import { levelOf } from "@/lib/level";
import { FIND_ODDS, THREE, chestOf, daysOf } from "../reward/fixtures";

const nothing = async () => ({ ok: false as const, error: "Nothing is saved on this page." });
const ACTIONS: MomentumCardActions = { openChest: nothing, swapQuest: nothing, setFlameSkin: nothing, markAway: nothing, pickFind: nothing, keepLine: nothing };
const TODAY = "2026-12-31";
const RUN: LiveMomentum["run"] = { current: 5, longest: 12, bank: 1, freezeMax: 2, freezeEvery: 10, nextFreezeIn: 4, earned: 2, used: 1, heldInRun: 1, heldYesterday: false, todayKept: true, atRisk: false, grid: [] };

const view = (over: Partial<LiveMomentum> = {}): LiveMomentum => ({
  live: true,
  day: TODAY,
  quests: THREE,
  frozen: true,
  writesOff: false,
  done: 2,
  fullTasks: 2,
  chest: chestOf({ state: "locked", done: 1 }),
  run: RUN,
  days: daysOf("ddrd..."),
  lastWeekDays: daysOf("ddrddad"),
  points: { total: 5, spent: 5, left: 0 },
  perkOffer: [],
  chain: null,
  perks: [],
  flameSkin: null,
  trim: null,
  cosmetics: [],
  collect: { odds: FIND_ODDS, lastFind: null, choice: null, boost: null, fresh: [], objects: 14, topics: 5 },
  ...over,
});

export function StripFixtures() {
  const day = (key: string, title: string, v: LiveMomentum, xp: number) => (
    <div key={key} data-strip={key}>
      <p className="t-eyebrow">{title}</p>
      <div className="strip">
        <MomentumCard view={v} actions={ACTIONS} level={levelOf(xp)} settled={false} />
      </div>
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 32, marginBottom: 40 }}>
      {day("two", "Two of the three done", view(), 165)}
      {day("ready", "The chest is ready", view({ quests: THREE.map((q) => ({ ...q, done: true })), chest: chestOf() }), 165)}
      {day("morning", "Nothing done yet today", view({ quests: THREE.map((q) => ({ ...q, done: false })), chest: chestOf({ state: "locked", done: 0 }), days: daysOf("ddro...") }), 1234)}
      {day("first", "Before the first deed", view({ quests: THREE.map((q) => ({ ...q, done: false })), chest: chestOf({ state: "locked", done: 0, gift: "first" }), days: daysOf("...o...", { total: 0, count: 0, medal: null }) }), 0)}
    </div>
  );
}
