/**
 * What was done, counted per thing, for the collection (collection.ts has the rules): one statement, one row, one JSON. The
 * database is far away, so this is one round trip, and it goes beside reads a page makes anyway. Server only, reads only.
 *
 *   readCollectFacts(userId, today)   CollectFacts, kept in the process for the usual seconds; null when it can't be read
 *   readGoalFacts(userId)             the goals alone, for the row "Topic: Music" on a goal's or a field's page
 *   collectFactsSql · collectFactsOf  the statement and its answer, for scripts/collection-measure.ts and the checks
 *
 * Nothing is stored. An undo, a renamed task or a deleted card is right on the next read.
 *
 * Kept apart on purpose: this file imports no Places, no Mind and no quotes module, and takes only what a shelf counts. Of a
 * check-up it reads the day and nothing it said. Of a place its name, its day and whether it was liked; of a photo its id,
 * never its bytes. Of a quote its key. None of it pays anything.
 */
import { Prisma } from "@prisma/client";
import { TALLY_DAYS } from "./collection";
import type { CollectFacts } from "./collection-types";
import { cached } from "./cache";
import { BACK_AFTER } from "./finds";
import { MIN_PRACTICE } from "./goal-day";
import { addDays, dayKeyOf, type DayKey } from "./life-day";
import { prisma } from "./prisma";
import { DONE_MARK_STATUSES } from "./task-style";

/** A task: one deed for each of these minutes of its size, at most TASK_MOST. Practice and moving: one for each TIMED_DEED, at most TIMED_MOST minutes a time. */
const TASK_DEED = 20;
const TASK_MOST = 4;
const TIMED_DEED = 10;
const TIMED_MOST = 180;
/** A place not seen before; another visit is one. */
const PLACE_NEW = 3;
/** Enough to look back on for years: one comes at most every few chests. */
const BACKS_MOST = 200;

type Sql = Prisma.Sql;
const dayText = (col: Sql): Sql => Prisma.sql`to_char(${col}, 'YYYY-MM-DD')`;
const list = (rows: Sql): Sql => Prisma.sql`(SELECT COALESCE(json_agg(x), '[]'::json) FROM (${rows}) x)`;

/** A goal's practice: 'gl:<goal>:…:p', or a step of a year's goal, 'yg:<goal>:<n>:<try>' (a proof's has an m before its number). */
const isPractice = Prisma.sql`(t."captureKey" LIKE 'gl:%:p' OR t."captureKey" ~ '^yg:[^:]+:[0-9]+:')`;
/**
 * The user's own tasks that were done. A tick the app made for a session, for cards or for ideas is left out, and so is one a
 * session made: the session or the cards count. A goal's practice is the exception: it stays in with its minutes and its day
 * but no deed, so a run that was the practice is practice, and is not counted twice.
 */
const tasksSql = (userId: string, today: DayKey, from: DayKey): Sql => Prisma.sql`
  SELECT MIN(a."title") AS "title", a."category", a."key", SUM(a."n")::int AS "n", SUM(a."deeds")::int AS "deeds", SUM(a."minutes")::int AS "minutes",
         json_object_agg(${dayText(Prisma.sql`a."day"`)}, a."deeds") FILTER (WHERE a."day" >= ${from}::date) AS "days"
  FROM (
    SELECT t."normTitle" AS "norm", t."category" AS "category", CASE WHEN t."captureKey" LIKE 'gl:%' OR t."captureKey" LIKE 'yg:%' THEN t."captureKey" END AS "key", i."day" AS "day",
           MIN(t."title") AS "title",
           SUM(CASE WHEN v."counts" THEN 1 ELSE 0 END)::int AS "n",
           SUM(v."minutes")::int AS "minutes",
           SUM(CASE WHEN NOT v."counts" THEN 0
                    WHEN v."timed" THEN GREATEST(1, LEAST(v."minutes", ${TIMED_MOST}::int) / ${TIMED_DEED}::int)
                    ELSE GREATEST(1, LEAST(${TASK_MOST}::int, v."size" / ${TASK_DEED}::int)) END)::int AS "deeds"
    FROM "TaskInstance" i
    JOIN "TaskTemplate" t ON t."id" = i."templateId"
    CROSS JOIN LATERAL (
      SELECT CASE WHEN i."status" = 'DONE_MVV' THEN ${MIN_PRACTICE}::int WHEN i."minutes" > 0 THEN i."minutes" ELSE t."estMinutes" END AS "minutes",
             CASE WHEN i."status" = 'DONE_MVV' THEN ${MIN_PRACTICE}::int ELSE t."estMinutes" END AS "size",
             (t."category" = 'EXERCISE' OR COALESCE(${isPractice}, false)) AS "timed",
             (i."source" <> 'auto:workout' AND i."workoutId" IS NULL) AS "counts"
    ) v
    WHERE i."userId" = ${userId} AND i."day" <= ${today}::date AND t."boardId" IS NULL
      AND i."status" IN (${Prisma.join([...DONE_MARK_STATUSES])})
      AND i."source" NOT IN ('auto:reviews', 'auto:ideas', 'auto:steps')
      AND (v."counts" OR ${isPractice})
    GROUP BY 1, 2, 3, 4
  ) a
  GROUP BY a."norm", a."category", a."key"`;

/** Cards answered or written, one a card and day however often it was asked. A card deleted since has no topic any more. */
const cardsSql = (userId: string, today: DayKey, from: DayKey): Sql => Prisma.sql`
  SELECT c."domain", c."field", c."fieldId", c."gone", SUM(c."n")::int AS "n",
         json_object_agg(${dayText(Prisma.sql`c."day"`)}, c."n") FILTER (WHERE c."day" >= ${from}::date) AS "days"
  FROM (
    SELECT d."name" AS "domain", f."name" AS "field", f."id" AS "fieldId", (i."id" IS NULL) AS "gone", e."day" AS "day", COUNT(*)::int AS "n"
    FROM (
      SELECT DISTINCT "sourceId", "day" FROM "ActivityEvent"
      WHERE "userId" = ${userId} AND "source" IN ('REVIEW', 'IDEA_CREATE') AND "day" <= ${today}::date AND "sourceId" IS NOT NULL
        AND ("source" = 'REVIEW' OR "countsForStreak")
    ) e
    LEFT JOIN "Idea" i ON i."id" = e."sourceId"
    LEFT JOIN "Domain" d ON d."id" = i."domainId"
    LEFT JOIN "Field" f ON f."id" = d."fieldId"
    GROUP BY 1, 2, 3, 4, 5
  ) c
  GROUP BY c."domain", c."field", c."fieldId", c."gone"`;

/**
 * Finished sessions, with the goal whose practice they were: the one they are linked to, or, as an import never is, the one
 * whose exercise was ticked that day. It only keeps a goal from helping itself (head-start.ts). A lift still open is the logger's. A day with under ten minutes in all is not among the days: it is no day moved.
 */
const sessionsSql = (userId: string, today: DayKey, from: DayKey): Sql => Prisma.sql`
  SELECT s."kind", s."goal", SUM(s."n")::int AS "n", SUM(s."deeds")::int AS "deeds",
         json_object_agg(${dayText(Prisma.sql`s."day"`)}, s."deeds") FILTER (WHERE s."day" >= ${from}::date AND s."minutes" >= ${TIMED_DEED}::int) AS "days"
  FROM (
    SELECT e."kind", e."day", COALESCE(p."goal", q."goal") AS "goal", COUNT(*)::int AS "n", SUM(SUM(e."durationMin")) OVER (PARTITION BY e."kind", e."day") AS "minutes",
           SUM(GREATEST(1, FLOOR(LEAST(e."durationMin", ${TIMED_MOST}::int) / ${TIMED_DEED}::int)))::int AS "deeds"
    FROM "ExerciseSession" e
    LEFT JOIN (
      SELECT i."workoutId" AS "id", MIN(split_part(t."captureKey", ':', 2)) AS "goal"
      FROM "TaskInstance" i JOIN "TaskTemplate" t ON t."id" = i."templateId"
      WHERE i."userId" = ${userId} AND i."workoutId" IS NOT NULL AND ${isPractice}
      GROUP BY i."workoutId"
    ) p ON p."id" = e."id"
    LEFT JOIN (
      SELECT i."day", MIN(split_part(t."captureKey", ':', 2)) AS "goal"
      FROM "TaskInstance" i JOIN "TaskTemplate" t ON t."id" = i."templateId"
      WHERE i."userId" = ${userId} AND t."category" = 'EXERCISE' AND ${isPractice} AND i."status" IN (${Prisma.join([...DONE_MARK_STATUSES])})
      GROUP BY i."day"
    ) q ON q."day" = e."day"
    WHERE e."userId" = ${userId} AND e."day" <= ${today}::date AND e."kind" <> 'DELETED' AND e."durationMin" > 0
      AND NOT (e."kind" = 'LIFT' AND e."startedAt" IS NOT NULL AND e."endedAt" IS NULL)
    GROUP BY e."kind", e."day", COALESCE(p."goal", q."goal")
  ) s
  GROUP BY s."kind", s."goal"`;

/** Every goal there is, archived ones too: what was done for them was done. Of its plan only what says what it is, and the names of the milestones passed. */
const goalsSql = (userId: string): Sql => Prisma.sql`
  SELECT a.* FROM (
  SELECT g."id", g."fieldId", g."goal", g."fieldName" AS "field",
         g."plan"->'size'->>'family' AS "family", g."plan"->'size'->>'theme' AS "theme", g."plan"->'own'->>'as' AS "own",
         (g."mainAt" IS NOT NULL AND g."archivedAt" IS NULL) AS "main",
         EXISTS (SELECT 1 FROM "TaskTemplate" p WHERE p."userId" = g."userId" AND p."captureKey" LIKE 'gl:' || g."id" || ':%:p' AND p."archivedAt" IS NULL AND p."completedAt" IS NULL) AS "ready",
         CASE WHEN g."phase" = 'READY' AND jsonb_typeof(g."plan"->'stages') = 'array' THEN
           jsonb_array_length(g."plan"->'stages') > 0 AND NOT EXISTS (
             SELECT 1 FROM generate_series(0, jsonb_array_length(g."plan"->'stages') - 1) s
             CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(g."plan"->'ladders'->s->'milestones') = 'array' THEN jsonb_array_length(g."plan"->'ladders'->s->'milestones') ELSE 0 END AS "n") l
             WHERE l."n" = 0 OR EXISTS (SELECT 1 FROM generate_series(0, l."n" - 1) k WHERE g."marks"->(s || '.' || k)->>'passedAt' IS NULL))
         ELSE false END AS "finished", m."marks", m."names", false AS "year", NULL::text AS "last", g."createdAt" AS "at"
  FROM "GoalPlan" g
  LEFT JOIN LATERAL (
    SELECT jsonb_object_agg(k."key", jsonb_build_object('passedAt', k."value"->'passedAt', 'skipped', k."value"->'skipped')) AS "marks",
           jsonb_object_agg(k."key", g."plan" #>> ARRAY['ladders', split_part(k."key", '.', 1), 'milestones', split_part(k."key", '.', 2), 'name']) AS "names"
    FROM jsonb_each(CASE WHEN jsonb_typeof(g."marks") = 'object' THEN g."marks" ELSE '{}'::jsonb END) AS k("key", "value")
    WHERE k."value"->>'passedAt' IS NOT NULL
  ) m ON true
  WHERE g."userId" = ${userId}
  UNION ALL
  -- The year's goals (year-goal.ts): a month passed is a step of it, and it is reached when its year's proof is.
  SELECT y."id", y."fieldId", COALESCE(y."frame"->>'name', y."words"), y."fieldName",
         CASE y."frame"->>'kind' WHEN 'LANGUAGE' THEN 'LANGUAGE' WHEN 'SKILL' THEN 'PERFORM' WHEN 'BODY' THEN 'PERFORM' WHEN 'BUILD' THEN 'BUILD' ELSE 'KNOW' END,
         y."frame"->>'theme', CASE WHEN y."frame"->>'kind' = 'BODY' THEN 'BODY' END,
         (y."slot" = 0 AND y."state" = 'LIVE'),
         EXISTS (SELECT 1 FROM "TaskTemplate" p WHERE p."userId" = y."userId" AND p."captureKey" LIKE 'yg:' || y."id" || ':%' AND p."archivedAt" IS NULL AND p."completedAt" IS NULL),
         COALESCE(k."finished", false), k."marks", k."names", true, k."last", y."createdAt"
  FROM "YearGoal" y
  LEFT JOIN LATERAL (
    SELECT bool_or(o."closes" = 'YEAR') AS "finished", MAX(CASE WHEN o."closes" = 'YEAR' THEN 'm' || o."no" END) AS "last",
           jsonb_object_agg('m' || o."no", jsonb_build_object('passedAt', (SELECT MAX(r->>'day') || 'T12:00:00+11:00' FROM jsonb_array_elements(o."tries") r WHERE r->>'passed' = 'true'))) AS "marks",
           jsonb_object_agg('m' || o."no", COALESCE(o."full"->>'title', o."draft"->>'title')) AS "names"
    FROM "YearMonth" o WHERE o."goalId" = y."id" AND o."state" = 'PASSED'
  ) k ON true
  WHERE y."userId" = ${userId} AND y."frame" IS NOT NULL
  ) a
  ORDER BY a."at", a."id"`;

const placesSql = (userId: string, today: DayKey, from: DayKey): Sql => Prisma.sql`(
  SELECT json_build_object('n', COALESCE(SUM(p."fresh"), 0)::int, 'deeds', COALESCE(SUM(p."deeds"), 0)::int,
                           'days', json_object_agg(${dayText(Prisma.sql`p."day"`)}, p."deeds") FILTER (WHERE p."day" >= ${from}::date))
  FROM (
    SELECT v."day", SUM(v."fresh")::int AS "fresh", SUM(CASE WHEN v."fresh" = 1 THEN ${PLACE_NEW}::int ELSE 1 END)::int AS "deeds"
    FROM (
      SELECT "day", CASE WHEN ROW_NUMBER() OVER (PARTITION BY "placeKey" ORDER BY "visitedAt", "id") = 1 THEN 1 ELSE 0 END AS "fresh"
      FROM "LocationCheckin" WHERE "userId" = ${userId} AND "day" <= ${today}::date
    ) v
    GROUP BY v."day"
  ) p)`;

/** The places liked, each by its first liked visit: a favourite gone to every week is one thing to look back on, not fifty. */
const backsSql = (userId: string, today: DayKey): Sql => Prisma.sql`
  SELECT b."id", b."placeName" AS "name", ${dayText(Prisma.sql`b."day"`)} AS "day",
         (SELECT p."id" FROM "LocationPhoto" p WHERE p."checkinId" = b."id" AND p."kind" = 'thumb' ORDER BY p."ord" LIMIT 1) AS "photo"
  FROM (
    SELECT DISTINCT ON (c."placeKey") c."id", c."placeName", c."day"
    FROM "LocationCheckin" c
    CROSS JOIN LATERAL (
      SELECT AVG(r."stars") AS "mean"
      FROM (VALUES (c."service"), (c."food"), (c."premises"), (c."parking"), (c."view"), (c."calm"), (c."access"), (c."worth")) AS r("stars")
    ) q
    WHERE c."userId" = ${userId} AND c."day" <= ${addDays(today, -BACK_AFTER)}::date AND (c."favourite" OR q."mean" >= 4)
    ORDER BY c."placeKey", c."visitedAt", c."id"
  ) b
  ORDER BY b."day", b."id"
  LIMIT ${BACKS_MOST}::int`;

/** The statement: one row with one column, "f". */
export function collectFactsSql(userId: string, today: DayKey): Sql {
  // A day more than is counted back: the oldest chest settlement still opens is of that day.
  const from = addDays(today, -TALLY_DAYS);
  return Prisma.sql`
SELECT json_build_object(
  'tasks', ${list(tasksSql(userId, today, from))},
  'cards', ${list(cardsSql(userId, today, from))},
  'sessions', ${list(sessionsSql(userId, today, from))},
  'goals', ${list(goalsSql(userId))},
  'places', ${placesSql(userId, today, from)},
  'backs', ${list(backsSql(userId, today))},
  'checks', (SELECT COALESCE(json_agg(x."day" ORDER BY x."day"), '[]'::json)
             FROM (SELECT DISTINCT ${dayText(Prisma.sql`"day"`)} AS "day" FROM "MoodCheck" WHERE "userId" = ${userId} AND "day" <= ${today}::date) x),
  'quotes', ${list(Prisma.sql`SELECT "key", "kept", ("hiddenAt" IS NOT NULL) AS "hidden", "seenAt" AS "seen" FROM "Quote" WHERE "userId" = ${userId}`)}
) AS "f"`;
}

/** The column as it comes back. */
export type CollectRaw = Omit<CollectFacts, "quotes"> & { quotes: readonly { key: string; kept: boolean; hidden: boolean; seen: string | null }[] };
export function collectFactsOf(raw: CollectRaw): CollectFacts {
  return {
    ...raw,
    // A moment, not a day: the life day begins at 04:00, which only life-day.ts knows.
    quotes: raw.quotes.map(({ seen, ...q }) => ({ ...q, seenDay: seen === null ? null : dayKeyOf(new Date(seen)) })),
  };
}

/** By its code or its name alone: a database's message can quote the values it was given. */
const tagOf = (err: unknown): string => (err instanceof Prisma.PrismaClientKnownRequestError ? err.code : err instanceof Error ? err.name : "unknown");

/** Null when it can't be read, and that is not kept: the next read asks again. */
export async function readCollectFacts(userId: string, today: DayKey): Promise<CollectFacts | null> {
  try {
    return await cached(`collect:${userId}:${today}`, ["activity", "life", "ideas", "fields", "exercise", "places", "mind", "quotes"], async () => {
      const rows = await prisma.$queryRaw<{ f: CollectRaw }[]>(collectFactsSql(userId, today));
      return collectFactsOf(rows[0].f);
    });
  } catch (err) {
    console.error(`[collection] what was done could not be read (${tagOf(err)}).`);
    return null;
  }
}

/** Throws when it can't be read. */
export async function readGoalFacts(userId: string): Promise<CollectFacts["goals"]> {
  return prisma.$queryRaw<CollectFacts["goals"][number][]>(goalsSql(userId));
}
