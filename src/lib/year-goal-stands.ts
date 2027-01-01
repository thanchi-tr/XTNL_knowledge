/** Whether a goal of the year stands: one small read for the shell, which every page waits for. False when it can't be read. */
import { prisma } from "./prisma";

export async function yearStands(userId: string): Promise<boolean> {
  return (await prisma.yearGoal.findFirst({ where: { userId, state: "LIVE" }, select: { id: true } }).catch(() => null)) !== null;
}
