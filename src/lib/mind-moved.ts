/**
 * The life days with a session of movement in the last MONTH_DAYS (server only): "How you've been" sets the mood of the
 * days someone moved beside the others (mind-month.ts). The days and nothing about them, and none of the exercise pages'
 * code: that reaches the ledger, and Mind never does. When they can't be read the page just doesn't say it. As everywhere
 * else, an import that was deleted (kept as a DELETED row) and a lift still open (started, not ended) are no session.
 */
import { prisma } from "./prisma";
import { addDays, dateColumn, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import { MONTH_DAYS } from "./mind";

export async function loadMovedDays(userId: string, now: Date = new Date()): Promise<DayKey[]> {
  try {
    const today = todayKey(now);
    const rows = await prisma.exerciseSession.findMany({
      distinct: ["day"],
      select: { day: true },
      where: {
        userId,
        day: { gte: dateColumn(addDays(today, -(MONTH_DAYS - 1))), lte: dateColumn(today) },
        kind: { not: "DELETED" },
        OR: [{ startedAt: null }, { endedAt: { not: null } }],
      },
    });
    return rows.map((r) => keyOfDateColumn(r.day));
  } catch {
    return [];
  }
}
