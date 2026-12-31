/**
 * Whether a day has a check-up: the day alone, never a value (server only). It stands on its own, so the evening
 * reminder can ask without anything of the check-up's own code coming along (mind.ts: a record, never a reward).
 */
import { prisma } from "./prisma";
import { dateColumn, type DayKey } from "./life-day";

/** The table is not there yet: nobody has checked in. */
const isMissing = (err: unknown): boolean => /\b(P2021|42P01)\b|does not exist/i.test(`${(err as { code?: unknown } | null)?.code ?? ""} ${err instanceof Error ? err.message : String(err)}`);

/** With `to`, on any day from `day` through it. */
export async function checkedOn(userId: string, day: DayKey, to: DayKey = day): Promise<boolean> {
  try {
    return (await prisma.moodCheck.findFirst({ where: { userId, day: { gte: dateColumn(day), lte: dateColumn(to) } }, select: { id: true } })) !== null;
  } catch (err) {
    if (!isMissing(err)) throw err;
    return false;
  }
}
