/**
 * A passed milestone of a goal pays, once and for ever (spec: 40 XP and 12 MP, the goal's last one 120 and 50).
 *
 *   payMilestone(…)     pays it, or says it was passed too early for that (goal-day.ts payAfter). Null when nothing is due:
 *                       paid before, already known, or momentum has not started
 *   loadPayFacts(…)     one cached read, and goalPaysOf(…) what passing the milestone under way would pay by it, for the pages
 *                       that say so beforehand; paidBefore(…) that it was paid already
 *
 * The rows are the roadmap's own (momentum-server.ts commitGoalPay), under a lineage no roadmap has. Taking a milestone
 * back leaves them, and a second pass finds them. Which of the two it is can change with the goal's steps, so both keys
 * are looked for.
 */
import { cached } from "./cache";

import { lastOf, milestoneNow, payAfter, practiceMinutes, trackOf, type GoalPays } from "./goal-day";
import { placeOf, type GoalView } from "./goal-view";
import { addDays, todayKey, type DayKey } from "./life-day";
import { momentumMintKey, ROADMAP_MP_WINDOWS } from "./life-economy";
import { checkpointRowKey, GOAL_LINEAGE, lifeModsOf, milestoneRowKey, momentumLaunchDay, momentumLive } from "./momentum";
import { commitGoalPay, perksAt, prismaMomentumStore, type CheckpointFact, type MilestoneFact, type MomentumDeps } from "./momentum-server";
import type { GoalPay } from "./reward-types";

export const goalLineage = (goalId: string, key: string): string => `${GOAL_LINEAGE}${goalId}.${key}`;
const rowKeysOf = (lineage: string): string[] => [checkpointRowKey(lineage), milestoneRowKey(lineage)];
const LABEL_MAX = 200;

/** A milestone just passed: its goal as it reads after the mark, and the minutes practised on it. */
export interface PassedStep {
  goal: GoalView;
  key: string;
  practised: number;
}

/** The fact its rows are made of: a milestone when the goal is finished by it, else a checkpoint. */
export function goalFactOf(p: PassedStep, name: string, day: DayKey): CheckpointFact | MilestoneFact {
  const lineage = goalLineage(p.goal.id, p.key);
  const both = { roadmapId: p.goal.id, track: trackOf(p.goal), startedDay: day };
  return p.goal.finished
    ? { ...both, lineageId: lineage, title: p.goal.goal.slice(0, LABEL_MAX), reachedDay: day, held: false }
    : { ...both, itemLineageId: lineage, label: name.slice(0, LABEL_MAX), firstLogDay: day };
}

/** Null or a throw when the rows could not be written: the pass stands, and passing it again pays. */
export async function payMilestone(userId: string, p: PassedStep, now = new Date(), deps: MomentumDeps = {}): Promise<GoalPay | null> {
  const today = todayKey(now);
  const at = placeOf(p.goal, p.key);
  if (!at || at.m.state !== "done" || at.m.skipped || !momentumLive(today, deps.launchDay === undefined ? momentumLaunchDay() : deps.launchDay)) return null;
  const keys = rowKeysOf(goalLineage(p.goal.id, p.key));
  const rows = await (deps.store ?? prismaMomentumStore).events(userId, { sources: ["CHECKPOINT", "MILESTONE"], keyPrefixes: keys });
  if (rows.some((r) => keys.includes(r.dedupeKey ?? ""))) return null;
  if (p.practised < payAfter(practiceMinutes(at.m))) return { xp: 0, mp: 0, early: true };
  const paid = await commitGoalPay(userId, goalFactOf(p, at.m.name, today), { ...deps, now });
  // Another tab paid it in the same moment: that one says so.
  return paid && !paid.duplicate ? { xp: paid.xp, mp: paid.mp, early: false } : null;
}


// ── Said beforehand ─────────────────────────────────────────────────────────

type MpReason = keyof typeof ROADMAP_MP_WINDOWS;
export interface PayFacts {
  /** The ledger keys of the milestones paid so far. */
  paid: string[];
  xp: Record<MpReason, number>;
  mp: Record<MpReason, number>;
}

/** One read for every goal, kept until the ledger changes. */
const readPayFacts = (userId: string, now: Date): Promise<PayFacts> => {
  const today = todayKey(now);
  return cached(`goalPays:${userId}:${today}`, ["activity", "progress"], async () => {
    const rows = await prismaMomentumStore.events(userId, {
      sources: ["PERK", "RESPEC", "CHECKPOINT", "MILESTONE", "MP_MINT"],
      keyPrefixes: ["perk:", "respec:", ...rowKeysOf(GOAL_LINEAGE), momentumMintKey("LIFE_CHECKPOINT", ""), momentumMintKey("LIFE_MILESTONE", "")],
    });
    const mods = lifeModsOf(perksAt(rows.filter((r) => r.source === "PERK" || r.source === "RESPEC"), now));
    const mpOf = (reason: MpReason): number => {
      const w = ROADMAP_MP_WINDOWS[reason];
      const from = addDays(today, -(w.windowDays - 1));
      return rows.filter((r) => r.source === "MP_MINT" && r.dedupeKey?.startsWith(momentumMintKey(reason, "")) && (r.qty ?? 0) > 0 && r.day >= from && r.day <= today).length < w.maxPaying ? w.mp : 0;
    };
    return {
      paid: rows.flatMap((r) => (r.source === "CHECKPOINT" || r.source === "MILESTONE" ? [r.dedupeKey ?? ""] : [])),
      xp: { LIFE_CHECKPOINT: mods.checkpointXp, LIFE_MILESTONE: mods.milestoneXp },
      mp: { LIFE_CHECKPOINT: mpOf("LIFE_CHECKPOINT"), LIFE_MILESTONE: mpOf("LIFE_MILESTONE") },
    };
  });
};

/** Null before momentum starts, and when it could not be read. Never throws. */
export async function loadPayFacts(userId: string, now = new Date()): Promise<PayFacts | null> {
  if (!momentumLive(todayKey(now))) return null;
  try {
    return await readPayFacts(userId, now);
  } catch (err) {
    console.error("goal pay: what a milestone pays was not read.", err);
    return null;
  }
}

/** The milestone under way was passed and paid once, then taken back, its words changed since or not: a place pays once. */
export function paidBefore(g: Pick<GoalView, "id" | "stages">, f: PayFacts | null): boolean {
  const m = milestoneNow(g);
  return m !== null && f !== null && rowKeysOf(goalLineage(g.id, m.key)).some((k) => f.paid.includes(k));
}

/** Null with no milestone under way, for one that was paid before, and without the facts. */
export function goalPaysOf(g: Pick<GoalView, "id" | "stages">, practised: number, f: PayFacts | null): GoalPays | null {
  const m = milestoneNow(g);
  if (!m || !f || paidBefore(g, f)) return null;
  const reason: MpReason = lastOf(g, m.key) ? "LIFE_MILESTONE" : "LIFE_CHECKPOINT";
  const after = payAfter(practiceMinutes(m));
  return { xp: f.xp[reason], mp: f.mp[reason], after: practised >= after ? 0 : after };
}
