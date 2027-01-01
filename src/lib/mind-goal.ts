/**
 * Whether there is a main goal to ask about, and where its page is (server only): the check-in's goal question is worded
 * for it, or for someone with none (quotes.ts HEADING_QUESTION), and the Mind page's line about the goal can lead there.
 * One read of its id, never the goal's words, and none of the goal pages' code: that reaches the ledger, and Mind never
 * does. When it can't be read the usual question is asked, and nothing leads anywhere.
 */
import { prisma } from "./prisma";

export async function mainGoalPath(userId: string): Promise<{ set: boolean; href: string | null }> {
  try {
    const year = await prisma.yearGoal.findFirst({ where: { userId, state: "LIVE", slot: 0 }, select: { id: true } }).catch(() => null);
    if (year) return { set: true, href: "/library/goals" };
    const row = await prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null }, orderBy: { mainAt: "desc" }, select: { id: true } });
    return { set: row !== null, href: row ? `/library/goals/${row.id}` : null };
  } catch {
    return { set: true, href: null };
  }
}
