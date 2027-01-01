/**
 * The rows "Last 30 days" on You are counted from (server only; growth.ts counts them). Reads only.
 *
 *   readGrowthFacts(userId, now?)   → GrowthFacts   the rows of the last 60 days, cached; "Your week" counts them too
 *   loadGrowth(userId, now?)        → GrowthView    those rows as You's lines
 *
 * It throws when a read fails, and the page then shows no counts: a figure with a part missing would be a wrong one. A
 * table its migration has not reached yet reads as none. Only what is still there counts: a deleted card stays as an
 * archived row, and a deleted or doubled import as a DELETED one.
 *
 * Of a check-in only its day is read, never a value, and nothing of Mind's code is imported: Mind stays apart from
 * everything that counts or pays.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { cached } from "./cache";
import { isMissingSkillSchema, prismaSkillReads } from "./competency-server";
import { MAKE_UP_SOURCE } from "./duty-economy";
import { isExerciseKind } from "./exercise";
import { isMissingExerciseTable, isMissingSessionColumns } from "./exercise-server";
import { isMissingGoalTable } from "./goal-plan-server";
import { marksOf } from "./goal-view";
import { isMissingYearTable } from "./year-goal-day";
import { triedOf } from "./year-goal-view";
import { growthOf, growthSpanOf, type GrowthFacts, type GrowthView } from "./growth";
import { dateColumn, dayEndOf, dayStartOf, keyOfDateColumn, todayKey } from "./life-day";
import { isMissingPlacesTable } from "./places-server";
import { OVERRIDE_KEY } from "./recall-score";
import { DONE_MARK_STATUSES } from "./task-style";
import { PERSONAL_BOARD } from "./work-boards";

/** A table that is not there yet reads as no rows; any other failure is thrown on. */
const noneWhen =
  (missing: (err: unknown) => boolean) =>
  (err: unknown): never[] => {
    if (!missing(err)) throw err;
    return [];
  };

/** The check-in table is not there yet (its migration has not reached this database). */
export function isMissingCheckTable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2021") return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /\b(P2021|42P01)\b|(relation|table) [`"][^`"]*MoodCheck[`"]? does not exist/i.test(message);
}

export function readGrowthFacts(userId: string, now: Date = new Date()): Promise<GrowthFacts> {
  const today = todayKey(now);
  return cached(`growth:${userId}:${today}`, ["activity", "life", "ideas", "exercise", "places", "mind"], async () => {
    const { lastFrom } = growthSpanOf(today);
    const day = { gte: dateColumn(lastFrom), lte: dateColumn(today) };
    const [ledger, ticks, fed, ideas, goals, months, sessions, visits, checks] = await Promise.all([
      prisma.activityEvent.findMany({
        where: { userId, day, OR: [{ countsForStreak: true }, { source: { in: ["UNDO", "REVIEW"] } }, { source: "ADJUST", dedupeKey: { startsWith: OVERRIDE_KEY } }] },
        select: { id: true, source: true, sourceId: true, day: true, occurredAt: true, detail: true, dedupeKey: true, countsForStreak: true },
      }),
      prisma.taskInstance.findMany({
        where: { userId, day, status: { in: [...DONE_MARK_STATUSES] }, template: PERSONAL_BOARD },
        select: { day: true, status: true, source: true, completedAt: true, minutes: true, templateId: true, template: { select: { captureKey: true, estMinutes: true, mvvMinutes: true } } },
      }),
      prismaSkillReads.templates(userId).catch(noneWhen(isMissingSkillSchema)),
      prisma.idea.findMany({ where: { isArchived: false, createdAt: { gte: dayStartOf(lastFrom), lt: dayEndOf(today) } }, select: { createdAt: true } }),
      prisma.goalPlan.findMany({ where: { userId }, select: { marks: true } }).catch(noneWhen(isMissingGoalTable)),
      prisma.yearMonth.findMany({ where: { state: "PASSED", goal: { userId } }, select: { state: true, tries: true } }).catch(noneWhen(isMissingYearTable)),
      prisma.exerciseSession.findMany({ where: { userId, day }, select: { day: true, kind: true, startedAt: true, endedAt: true } }).catch(noneWhen((err) => isMissingExerciseTable(err) || isMissingSessionColumns(err))),
      prisma.locationCheckin.findMany({ where: { userId, day }, select: { day: true, placeKey: true } }).catch(noneWhen(isMissingPlacesTable)),
      prisma.moodCheck.findMany({ where: { userId, day }, distinct: ["day"], select: { day: true } }).catch(noneWhen(isMissingCheckTable)),
    ]);
    const skillTasks = new Set(fed.map((t) => t.id));
    return {
      ledger: ledger.map((r) => ({ ...r, day: keyOfDateColumn(r.day) })),
      ticks: ticks.map((t) => ({ day: keyOfDateColumn(t.day), status: t.status, madeUp: t.source === MAKE_UP_SOURCE, completedAt: t.completedAt, minutes: t.minutes, template: t.template, feedsSkill: skillTasks.has(t.templateId) })),
      cards: ideas.map((i) => i.createdAt),
      marks: [
        ...goals.flatMap((g) => Object.values(marksOf(g))),
        // A month of a year's goal is a milestone too: passed on the day its proof was.
        ...months.flatMap((m) => triedOf(m).filter((t) => t.passed).map((t) => ({ passedAt: dayStartOf(t.day).toISOString() }))),
      ],
      // As the exercise list counts them (exercise-server.ts): a DELETED import is no session, nor is a lift still open.
      sessions: sessions.filter((s) => isExerciseKind(s.kind) && !(s.kind === "LIFT" && s.startedAt !== null && s.endedAt === null)).map((s) => keyOfDateColumn(s.day)),
      visits: visits.map((v) => ({ day: keyOfDateColumn(v.day), placeKey: v.placeKey })),
      checks: checks.map((c) => keyOfDateColumn(c.day)),
    };
  });
}

export async function loadGrowth(userId: string, now: Date = new Date()): Promise<GrowthView> {
  return growthOf(await readGrowthFacts(userId, now), todayKey(now));
}
