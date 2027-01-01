/**
 * The head start of every goal (head-start.ts), from the counts the collection reads and the ledger's rows.
 *
 *   loadHeads(userId, now)   by goal id, kept in the process for the usual seconds. Empty before momentum starts; null when
 *                            it could not be read: the caller then asks for the whole practice, and takes nothing away
 */
import { cached } from "./cache";
import { wonOf } from "./collection";
import { readCollectFacts } from "./collect-server";
import type { HeadStart } from "./goal-view";
import { headOfGoal } from "./head-start";
import { topicOfGoal } from "./topics";
import { keyOfDateColumn, todayKey } from "./life-day";
import { GOAL_LINEAGE, checkpointRowKey, milestoneRowKey, momentumLive } from "./momentum";
import { prisma } from "./prisma";

export interface Heads {
  /** By goal id; a goal with none is not in it. */
  starts: ReadonlyMap<string, HeadStart>;
  /** The goals of a known topic: once reached they help the next one. */
  helps: ReadonlySet<string>;
}
const NONE: Heads = { starts: new Map(), helps: new Set() };

export async function loadHeads(userId: string, now = new Date()): Promise<Heads | null> {
  const today = todayKey(now);
  if (!momentumLive(today)) return NONE;
  try {
    return await cached(`heads:${userId}:${today}`, ["activity", "life", "ideas", "fields", "exercise", "places", "progress"], async () => {
      const [facts, rows] = await Promise.all([
        readCollectFacts(userId, today),
        prisma.activityEvent.findMany({
          where: { userId, OR: [{ source: { in: ["MILESTONE", "CHECKPOINT"] }, OR: [{ dedupeKey: { startsWith: milestoneRowKey(GOAL_LINEAGE) } }, { dedupeKey: { startsWith: checkpointRowKey(GOAL_LINEAGE) } }] }, { source: "COLLECT", dedupeKey: { startsWith: "topic:" } }] },
          select: { source: true, dedupeKey: true, detail: true, day: true, occurredAt: true, qty: true, receipt: true },
        }),
      ]);
      // Thrown, so it is not kept.
      if (!facts) throw new Error("no counts");
      const keys = new Set(rows.map((r) => r.dedupeKey));
      const choices = wonOf([], rows.filter((r) => r.source === "COLLECT").map((r) => ({ ...r, day: keyOfDateColumn(r.day) }))).topics;
      const starts = new Map(facts.goals.flatMap((g) => {
        const head = headOfGoal(g.id, facts, today, keys, choices);
        return head ? [[g.id, head] as const] : [];
      }));
      return { starts, helps: new Set(facts.goals.filter((g) => topicOfGoal(g, choices) !== "path").map((g) => g.id)) };
    });
  } catch (err) {
    console.error(`[head start] not read (${err instanceof Error ? err.name : "unknown"}).`);
    return null;
  }
}
/** By goal id, as a price reads it; null when none has one. */
export const headShares = (h: Heads | null): Record<string, number> | null => (h && h.starts.size > 0 ? Object.fromEntries([...h.starts].map(([id, x]) => [id, x.share])) : null);
