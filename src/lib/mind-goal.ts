/**
 * Whether there is a main goal to ask about (server only): the check-in's goal question is worded for it, or for someone
 * with none (quotes.ts HEADING_QUESTION). One count, never the goal's words, and none of the goal pages' code: that
 * reaches the ledger, and Mind never does. When it can't be read the usual question is asked.
 */
import { prisma } from "./prisma";

export async function hasMainGoal(userId: string): Promise<boolean> {
  try {
    return (await prisma.goalPlan.count({ where: { userId, mainAt: { not: null }, archivedAt: null } })) > 0;
  } catch {
    return true;
  }
}
