/**
 * The level's read (server only): the ledger's days since life began to count, one grouped query. level.ts holds the rule.
 *
 *   readLevelXp(userId, now?)   the total XP, uncached: the before and after snapshots of a write read this one
 *   loadLevel(userId, now?)     LevelView for the screens with the day's own part, cached a day on 'activity' (every
 *                               ledger write clears it)
 */
import { cached } from "./cache";
import { keyOfDateColumn, todayKey } from "./life-day";
import { isLaunched, lifeLaunchDay } from "./life-economy";
import { dayXp, levelOf, totalXp, type LevelDay } from "./level";
import { prisma } from "./prisma";
import type { LevelView } from "./reward-types";

/**
 * TRACK rows are tasks, walks, chests, milestones and their undos. Of the DOMAIN rows only answers and new cards count:
 * a card you forgot (FORGET) costs its own level, never yours. A row written since level.ts CARD_XP carries its own price
 * in its receipt; one from before has none, and is counted by its points for ever.
 */
async function readXp(userId: string, now: Date): Promise<{ xp: number; today: number }> {
  const launch = lifeLaunchDay();
  const today = todayKey(now);
  if (!launch || !isLaunched(today, launch)) return { xp: 0, today: 0 };
  const days = await prisma.$queryRaw<(LevelDay & { day: Date })[]>`
    SELECT "day",
           COALESCE(SUM("xp") FILTER (WHERE "sink" = 'TRACK'), 0)::float8 AS "track",
           COALESCE(SUM("xp") FILTER (WHERE "sink" = 'DOMAIN' AND "source" IN ('REVIEW', 'IDEA_CREATE') AND ("receipt"->>'levelXp') IS NULL), 0)::float8 AS "cards",
           COALESCE(SUM(("receipt"->>'levelXp')::float8) FILTER (WHERE "sink" = 'DOMAIN' AND "source" = 'IDEA_CREATE'), 0)::float8 AS "written",
           COALESCE(SUM(("receipt"->>'levelXp')::float8) FILTER (WHERE "sink" = 'DOMAIN' AND "source" = 'REVIEW'), 0)::float8 AS "recalled"
    FROM "ActivityEvent"
    WHERE "userId" = ${userId} AND "day" >= ${launch}::date AND "sink" IN ('TRACK', 'DOMAIN')
    GROUP BY "day"
  `;
  const own = days.find((d) => keyOfDateColumn(d.day) === today);
  return { xp: totalXp(days), today: own ? dayXp(own.track, own.cards, own.written, own.recalled) : 0 };
}

export async function readLevelXp(userId: string, now: Date = new Date()): Promise<number> {
  return (await readXp(userId, now)).xp;
}

export async function loadLevel(userId: string, now: Date = new Date()): Promise<LevelView> {
  const { xp, today } = await cached(`level:${userId}:${todayKey(now)}`, ["activity"], () => readXp(userId, now));
  return levelOf(xp, today);
}
