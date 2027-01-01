/**
 * The collection's one statement (src/lib/collect-server.ts) on a local copy of the database: how long it takes, how big its
 * answer is, its plan, and what it counts. Reads only. LOCAL ONLY: it stops at any host but this computer, before anything
 * that could open a connection is loaded. Run by the lead alone; no check suite runs it.
 *
 *   DATABASE_URL=postgresql://…@localhost:55432/… npx tsx scripts/collection-measure.ts [userId] [YYYY-MM-DD]
 *
 * With --seed it first adds 30,000 card answers over 600 days and 8,000 done tasks for that user, measures, and rolls all of
 * it back: the size of some years of use. It needs at least one task in the copy.
 */
import type { PrismaClient } from "@prisma/client";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
function refuse(why: string): never {
  console.error(`collection-measure: ${why}`);
  process.exit(1);
}
// Read before any import below: loading the Prisma client fills an unset variable from .env, which is the live database.
const url = process.env.DATABASE_URL;
if (!url) refuse("set DATABASE_URL to a local database first.");
let host = "";
try {
  const u = new URL(url);
  // A host in the query would be used in place of the one that is checked.
  if (u.searchParams.has("host") || u.searchParams.has("hostaddr")) refuse("leave host out of the address's query.");
  host = u.hostname;
} catch {
  refuse("DATABASE_URL is not an address.");
}
if (!LOCAL.has(host)) refuse("DATABASE_URL is not on this computer.");
process.env.DIRECT_URL = url;

type Db = Pick<PrismaClient, "$queryRaw" | "$executeRaw">;
class RollBack extends Error {}

const seed = process.argv.includes("--seed");
const [userArg, dayArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));

async function main(): Promise<void> {
  const { Prisma } = await import("@prisma/client");
  const { prisma } = await import("../src/lib/prisma");
  const { collectFactsOf, collectFactsSql } = await import("../src/lib/collect-server");
  const { tallyOf } = await import("../src/lib/collection");
  const { todayKey } = await import("../src/lib/life-day");
  const userId = userArg ?? process.env.DEFAULT_USER_ID ?? refuse("give the user's id.");
  const today = dayArg ?? todayKey(new Date());

  const measure = async (db: Db): Promise<void> => {
    const sql = collectFactsSql(userId, today);
    const times: number[] = [];
    let raw: Parameters<typeof collectFactsOf>[0] | null = null;
    for (let i = 0; i < 6; i++) {
      const t0 = performance.now();
      raw = (await db.$queryRaw<{ f: Parameters<typeof collectFactsOf>[0] }[]>(sql))[0].f;
      times.push(performance.now() - t0);
    }
    const facts = collectFactsOf(raw!);
    console.log(`first ${times[0].toFixed(1)} ms, then ${times.slice(1).map((t) => t.toFixed(1)).join(", ")} ms (wanted: under 60)`);
    console.log(`answer ${(JSON.stringify(raw).length / 1024).toFixed(1)} KB: ${Object.entries(facts).map(([k, v]) => `${k} ${Array.isArray(v) ? v.length : "1"}`).join(", ")}`);
    const t0 = performance.now();
    const tally = tallyOf(facts, today);
    console.log(`tally in ${(performance.now() - t0).toFixed(1)} ms`);
    console.log("deeds", tally.deeds, "\nmain", tally.main, "\ntotals", tally.totals, "\ndays practised", tally.practised.size, "moved", tally.moved.size);
    const plan = await db.$queryRaw<{ "QUERY PLAN": string }[]>(Prisma.sql`EXPLAIN (ANALYZE, BUFFERS) ${sql}`);
    console.log(plan.map((r) => r["QUERY PLAN"]).join("\n"));
  };

  try {
    if (!seed) return await measure(prisma);
    await prisma
      .$transaction(
        async (tx) => {
          const cards = await tx.$executeRaw`
            WITH ideas AS (SELECT i."id", ROW_NUMBER() OVER (ORDER BY i."id") - 1 AS "at", COUNT(*) OVER () AS "all" FROM "Idea" i)
            INSERT INTO "ActivityEvent" ("id", "userId", "source", "sink", "day", "occurredAt", "xp", "countsForStreak", "sourceId", "dedupeKey")
            SELECT 'measure-' || g, ${userId}, 'REVIEW', 'DOMAIN', ${today}::date - (g % 600), now(), 1, true, COALESCE(i."id", 'gone-' || (g % 900)), 'measure:' || g
            FROM generate_series(1, 30000) g
            LEFT JOIN ideas i ON i."at" = g % i."all"`;
          const tasks = await tx.$executeRaw`
            INSERT INTO "TaskInstance" ("id", "userId", "templateId", "day", "slot", "status", "source", "minutes", "updatedAt")
            SELECT 'measure-' || g, ${userId}, (SELECT t."id" FROM "TaskTemplate" t WHERE t."userId" = ${userId} AND t."boardId" IS NULL ORDER BY t."id" LIMIT 1),
                   ${today}::date - (g % 600), 1000 + g, 'DONE', 'manual', 20, now()
            FROM generate_series(1, 8000) g`;
          await tx.$executeRaw`ANALYZE "ActivityEvent"`;
          await tx.$executeRaw`ANALYZE "TaskInstance"`;
          console.log(`added for this run only: ${cards} card answers, ${tasks} done tasks`);
          await measure(tx);
          throw new RollBack();
        },
        { maxWait: 10_000, timeout: 300_000 }
      )
      .catch((err) => {
        if (!(err instanceof RollBack)) throw err;
        console.log("rolled back: nothing was kept");
      });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
