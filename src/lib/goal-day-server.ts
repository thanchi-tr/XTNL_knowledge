/**
 * The main goal in the day: its practice as a task on Today, and its test once that is earned (goal-day.ts has the rules).
 *
 *   setMainGoalCore     one goal becomes the main one, or none is
 *   syncGoalDay         makes Today hold exactly the tasks the main goal wants now: adds what is missing, archives what is
 *                       over. Safe to run again at any time; each task is one row for good, by its captureKey
 *   afterGoalTick       a goal task was ticked or its tick undone: a passed test moves the milestone, then the sync
 *   loadGoalDay         how far the practice is, for the goal's page; mainGoalName which goal is the main one
 *
 * The tasks are ordinary templates made by createTemplateCore, so XP, streaks, Undo and the phone treat them as any other.
 * No model is called.
 */
import { prisma } from "./prisma";
import { goalSaveFailed, GOAL_GONE, isMissingGoalTable, levelsOf, markMilestoneCore, type GoalResult } from "./goal-plan-server";
import { goalViewOf, type GoalView } from "./goal-view";
import { GOAL_TASK_PREFIX, goalTaskKey, goalTaskOf, milestoneNow, sessionOf, wantedOf, type GoalDay, type GoalTask } from "./goal-day";
import { invalidate } from "./cache";
import { addDays, dateColumn, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import type { ParsedCapture } from "./life-types";
import { nextDue, parseRule } from "./recurrence";
import { archiveCore, createTemplateCore, unarchiveCore } from "./tasks";
import { isDoneStatus } from "./today-board";

const TASK = { id: true, captureKey: true, archivedAt: true, completedAt: true, estMinutes: true, recurrence: true, startDay: true, dueDay: true, planDay: true } as const;
type TaskRow = { id: string; captureKey: string | null; archivedAt: Date | null; completedAt: Date | null; estMinutes: number; recurrence: string | null; startDay: Date; dueDay: Date | null; planDay: Date | null };

const tasksOf = (userId: string, prefix: string = GOAL_TASK_PREFIX): Promise<TaskRow[]> =>
  prisma.taskTemplate.findMany({ where: { userId, captureKey: { startsWith: prefix } }, select: TASK });

/** The minutes recorded on one practice (a tick with none recorded counts its estimate), and the last day it was done. */
async function practisedOf(userId: string, task: TaskRow | undefined): Promise<{ minutes: number; last: DayKey | null }> {
  if (!task) return { minutes: 0, last: null };
  const done = (await prisma.taskInstance.findMany({ where: { userId, templateId: task.id }, orderBy: { day: "asc" }, select: { status: true, minutes: true, day: true } })).filter((i) => isDoneStatus(i.status));
  return { minutes: done.reduce((n, i) => n + (i.minutes ?? task.estMinutes), 0), last: done.length > 0 ? keyOfDateColumn(done[done.length - 1].day) : null };
}

const captureOf = (t: GoalTask, day: DayKey): ParsedCapture => ({
  title: t.title,
  mode: "TASK",
  kind: t.recurrence ? "HABIT" : "TASK",
  recurrence: t.recurrence,
  dueDay: t.recurrence ? null : day,
  dueKind: t.recurrence ? null : "PLANNED",
  estMinutes: t.minutes,
  compulsory: false,
  compulsoryWarning: null,
  inbox: false,
  horizon: null,
  track: t.track,
  intrinsic: false,
  mvv: null,
  autoMetric: null,
  autoTarget: null,
  doneNow: false,
  parentHint: null,
  answer: null,
  tokens: [],
});

/**
 * `restore`: a practice that was put away comes back. True when the user acts on the goal itself; false after a tick, so
 * one taken off Today by hand stays off. A test or a plan task the goal wants always comes back, ticked or not: its
 * milestone is still open, so an earlier tick was taken back (the tick and its XP stay as history).
 */
export async function syncGoalDay(userId: string, opts: { restore: boolean; now?: Date }): Promise<void> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const [row, rows] = await Promise.all([prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } }), tasksOf(userId)]);
  let wanted: GoalTask[] = [];
  if (row) {
    const view = goalViewOf(row, await levelsOf([row]), now);
    const m = milestoneNow(view);
    const practice = m ? rows.find((r) => r.captureKey === goalTaskKey(view.id, m.key, "p")) : undefined;
    wanted = wantedOf(view, (await practisedOf(userId, practice)).minutes);
  }
  const over = rows.filter((r) => !r.archivedAt && !r.completedAt && !wanted.some((w) => w.key === r.captureKey));
  for (const r of over) await archiveCore(userId, r.id, now);
  const missing = wanted.filter((w) => !rows.some((r) => r.captureKey === w.key));
  const again = wanted.flatMap((w) => rows.filter((r) => r.captureKey === w.key && w.kind !== "p" && (r.archivedAt || r.completedAt)));
  if (row && missing.length + again.length > 0) {
    // This goal was worked on today already: what comes next starts tomorrow.
    const own = rows.filter((r) => r.captureKey?.startsWith(`${GOAL_TASK_PREFIX}${row.id}:`)).map((r) => r.id);
    const kept = own.length > 0 ? await prisma.taskInstance.findMany({ where: { userId, templateId: { in: own }, day: dateColumn(today) }, select: { status: true } }) : [];
    const from = kept.some((i) => isDoneStatus(i.status)) ? addDays(today, 1) : today;
    if (again.length > 0) {
      await prisma.taskTemplate.updateMany({ where: { userId, id: { in: again.map((r) => r.id) } }, data: { completedAt: null, archivedAt: null, planDay: null, dueKind: "PLANNED", dueDay: dateColumn(from) } });
      invalidate("life", "activity");
    }
    for (const w of missing) await createTemplateCore(userId, captureOf(w, from), { rawText: w.title, captureSource: "form", captureKey: w.key, now, link: { note: w.note, sizeAs: w.sizeAs, startDay: w.recurrence ? from : today } });
  }
  if (!opts.restore) return;
  for (const w of wanted) {
    const r = rows.find((x) => x.captureKey === w.key);
    if (w.kind === "p" && r?.archivedAt) await unarchiveCore(userId, r.id, now);
  }
}

/** The same, for a save that already stands: a failure is logged and the next change puts it right. */
export async function syncGoalDaySafely(userId: string, opts: { restore: boolean; now?: Date }): Promise<boolean> {
  try {
    await syncGoalDay(userId, opts);
    return true;
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: Today was not brought in line with the main goal.", err);
    return false;
  }
}

/** `on` false: no goal is the main one any more. A goal put away or gone is refused. */
export async function setMainGoalCore(userId: string, id: string, on: boolean, now = new Date()): Promise<GoalResult> {
  try {
    const found = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null }, select: { id: true } });
    if (!found) return { ok: false, error: GOAL_GONE };
    await prisma.$transaction([
      prisma.goalPlan.updateMany({ where: { userId, mainAt: { not: null }, ...(on ? { id: { not: id } } : { id }) }, data: { mainAt: null } }),
      ...(on ? [prisma.goalPlan.updateMany({ where: { id, userId, archivedAt: null }, data: { mainAt: now } })] : []),
    ]);
  } catch (err) {
    return goalSaveFailed("the main goal", err);
  }
  return (await syncGoalDaySafely(userId, { restore: true, now })) ? { ok: true, value: null } : { ok: false, error: "Saved, but Today is not up to date yet. Tap it once more." };
}

/**
 * After a tick or its Undo. Reads one row for any other task. A ticked test is a passed milestone; its Undo takes that
 * back. Never throws: the tick stands whatever happens here.
 */
export async function afterGoalTick(userId: string, templateId: string, now = new Date()): Promise<void> {
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId, captureKey: { startsWith: GOAL_TASK_PREFIX } }, select: { captureKey: true, completedAt: true } });
    const ref = goalTaskOf(t?.captureKey);
    if (!t || !ref) return;
    if (ref.kind === "t") {
      const r = await markMilestoneCore(userId, ref.goalId, ref.milestone, t.completedAt ? "passed" : "undo", now);
      if (!r.ok) console.warn(`goal day: a ticked test did not move its milestone: ${r.error}`);
    }
    await syncGoalDay(userId, { restore: ref.kind === "t", now });
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: a tick did not reach its goal.", err);
  }
}

export async function loadGoalDay(userId: string, g: GoalView, now = new Date()): Promise<GoalDay> {
  const today = todayKey(now);
  const m = milestoneNow(g);
  const rows = await tasksOf(userId, `${GOAL_TASK_PREFIX}${g.id}:`);
  const of = (key: string) => rows.find((r) => r.captureKey === key);
  const practice = m ? of(goalTaskKey(g.id, m.key, "p")) : undefined;
  const { minutes: practised, last } = await practisedOf(userId, practice);
  const later = (d: DayKey) => (d > today ? d : today);
  // The day a standing task next asks to be done; a practice done today is not asked for again today.
  const next = (r: TaskRow | undefined): DayKey | null => {
    if (!r || r.archivedAt || r.completedAt) return null;
    const rule = parseRule(r.recurrence);
    if (!rule) return later(keyOfDateColumn(r.planDay ?? r.dueDay ?? r.startDay));
    return nextDue(rule, keyOfDateColumn(r.startDay), last === today ? addDays(today, 1) : today, last);
  };
  const wanted = wantedOf(g, practised);
  const dayOf = (kind: GoalTask["kind"]) => wanted.filter((w) => w.kind === kind).map((w) => next(of(w.key)))[0] ?? null;
  return { practised, session: m ? sessionOf(g, m) : null, practice: dayOf("p"), test: dayOf("t"), today };
}

/** The main goal in the user's words, or null. Never throws. */
export async function mainGoalName(userId: string): Promise<string | null> {
  const row = await prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null }, select: { goal: true } }).catch(() => null);
  return row?.goal ?? null;
}
