/**
 * The main goal in the day: its practice as a task on Today, and its test once that is earned (goal-day.ts has the rules).
 *
 *   setMainGoalCore     one goal becomes the main one, or none is
 *   syncGoalDay         makes Today hold exactly the tasks the main goal wants now: adds what is missing, archives what is
 *                       over. Safe to run again at any time; each task is one row for good, by its captureKey
 *   afterGoalTick       a goal task was ticked or its tick undone: a passed test moves the milestone, then the sync. It
 *                       answers with where the goal stands now and the moment a passed test plays
 *   passMilestone       "I passed the test" on the goal's page: its standing test is ticked, so it pays as it does on Today
 *   untickTest          "Not done after all" there: that tick is undone with its XP, while it still can be
 *   loadMainGoal        the main goal for /now, /today and /you: where it stands, how far its practice is, what comes next
 *   loadGoalDay         how far the practice is, for the goal's page; mainGoalName which goal is the main one
 *
 * The tasks are ordinary templates made by createTemplateCore, so XP, streaks, Undo and the phone treat them as any other.
 * No model is called.
 */
import { prisma } from "./prisma";
import { goalSaveFailed, GOAL_GONE, isMissingGoalTable, levelsOf, markMilestoneCore, type GoalResult } from "./goal-plan-server";
import { captureSnapshot, detectCelebrations, hideMoment, keepMoments } from "./celebrations";
import type { CelebrationEvent } from "./celebration-types";
import { goalViewOf, isReady, placeOf, standingOf, type GoalPassed, type GoalTick, type GoalView, type MainGoal, type MainGoalView } from "./goal-view";
import { GOAL_TASK_PREFIX, goalTaskKey, goalTaskOf, milestoneNow, practiceMinutes, sessionOf, testEarned, wantedOf, type GoalDay, type GoalTask } from "./goal-day";
import { goalMomentKey, goalMomentOf } from "./goal-words";
import { invalidate } from "./cache";
import { addDays, dateColumn, dayKeyOf, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import type { ParsedCapture } from "./life-types";
import { nextDue, parseRule } from "./recurrence";
import { archiveCore, completeInstanceCore, createTemplateCore, unarchiveCore, undoCompletionCore } from "./tasks";
import { isDoneStatus, withMoments } from "./today-board";

const TASK = { id: true, captureKey: true, archivedAt: true, completedAt: true, estMinutes: true, recurrence: true, startDay: true, dueDay: true, planDay: true, deferUntil: true } as const;
type TaskRow = { id: string; captureKey: string | null; archivedAt: Date | null; completedAt: Date | null; estMinutes: number; recurrence: string | null; startDay: Date; dueDay: Date | null; planDay: Date | null; deferUntil: Date | null };

const tasksOf = (userId: string, prefix: string = GOAL_TASK_PREFIX): Promise<TaskRow[]> =>
  prisma.taskTemplate.findMany({ where: { userId, captureKey: { startsWith: prefix } }, select: TASK });

/** `minutes` recorded on one practice, the `last` day it was done, and whether today was `skipped` (Skip, or a defer). */
interface PractisedSoFar {
  minutes: number;
  last: DayKey | null;
  skipped: boolean;
}
const NOT_PRACTISED: PractisedSoFar = { minutes: 0, last: null, skipped: false };

/** What was practised on one practice; a tick with no minutes recorded counts its estimate. */
async function practisedOf(userId: string, task: TaskRow | undefined, now: Date): Promise<PractisedSoFar> {
  if (!task) return NOT_PRACTISED;
  const today = todayKey(now);
  const all = await prisma.taskInstance.findMany({ where: { userId, templateId: task.id }, orderBy: { day: "asc" }, select: { status: true, minutes: true, day: true, slot: true } });
  const done = all.filter((i) => isDoneStatus(i.status));
  return {
    minutes: done.reduce((n, i) => n + (i.minutes ?? task.estMinutes), 0),
    last: done.length > 0 ? keyOfDateColumn(done[done.length - 1].day) : null,
    skipped: all.some((i) => i.slot === 0 && i.status === "SKIPPED" && keyOfDateColumn(i.day) === today),
  };
}

/**
 * The day a standing task next asks to be done. A practice done or skipped today is not asked for again today, and
 * nothing deferred is asked for before the day it comes back.
 */
export function nextDayOf(r: Pick<TaskRow, "recurrence" | "startDay" | "dueDay" | "planDay" | "deferUntil">, now: Date, p: Pick<PractisedSoFar, "last" | "skipped">): DayKey | null {
  const today = todayKey(now);
  const back = r.deferUntil && r.deferUntil > now ? dayKeyOf(r.deferUntil) : today;
  const later = (a: DayKey, b: DayKey) => (a > b ? a : b);
  const rule = parseRule(r.recurrence);
  if (rule) return nextDue(rule, keyOfDateColumn(r.startDay), later(back, p.last === today || p.skipped ? addDays(today, 1) : today), p.last);
  return later(back, keyOfDateColumn(r.planDay ?? r.dueDay ?? r.startDay));
}

/** An archived test this sync took off itself: it clears the day of what it archives, a test put away by hand keeps its own. */
export const takenOffBySync = (r: Pick<TaskRow, "archivedAt" | "completedAt" | "dueDay">): boolean => r.archivedAt !== null && r.completedAt === null && r.dueDay === null;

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
 * milestone is still open, so an earlier tick was taken back (one too old to undo stays as history, with its XP). A test
 * put away by hand waits for the next tick or action on the goal: no page load runs this for it (`testOwed`).
 *
 * Returns the main goal as it was read, with the days its practice and test stand on now; null with no main goal.
 */
export async function syncGoalDay(userId: string, opts: { restore: boolean; now?: Date }): Promise<SyncedGoal | null> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const [row, rows] = await Promise.all([prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } }), tasksOf(userId)]);
  let wanted: GoalTask[] = [];
  let view: GoalView | null = null;
  let practised = NOT_PRACTISED;
  if (row) {
    view = goalViewOf(row, await levelsOf([row]), now);
    const m = milestoneNow(view);
    const practice = m ? rows.find((r) => r.captureKey === goalTaskKey(row.id, m.key, "p")) : undefined;
    practised = await practisedOf(userId, practice, now);
    wanted = wantedOf(view, practised.minutes);
  }
  const over = rows.filter((r) => !r.archivedAt && !r.completedAt && !wanted.some((w) => w.key === r.captureKey));
  for (const r of over) await archiveCore(userId, r.id, now);
  // Marked as taken off by this run, not by hand (takenOffBySync).
  const tests = over.filter((r) => goalTaskOf(r.captureKey)?.kind === "t").map((r) => r.id);
  if (tests.length > 0) await prisma.taskTemplate.updateMany({ where: { userId, id: { in: tests }, archivedAt: { not: null } }, data: { dueDay: null, planDay: null } });
  const missing = wanted.filter((w) => !rows.some((r) => r.captureKey === w.key));
  const again = wanted.flatMap((w) => rows.filter((r) => r.captureKey === w.key && w.kind !== "p" && (r.archivedAt || r.completedAt)));
  // The first day of what this run puts on Today.
  let from = today;
  if (row && missing.length + again.length > 0) {
    // This goal was worked on today already: what comes next starts tomorrow.
    const own = rows.filter((r) => r.captureKey?.startsWith(`${GOAL_TASK_PREFIX}${row.id}:`)).map((r) => r.id);
    const kept = own.length > 0 ? await prisma.taskInstance.findMany({ where: { userId, templateId: { in: own }, day: dateColumn(today) }, select: { status: true } }) : [];
    from = kept.some((i) => isDoneStatus(i.status)) ? addDays(today, 1) : today;
    if (again.length > 0) {
      await prisma.taskTemplate.updateMany({ where: { userId, id: { in: again.map((r) => r.id) } }, data: { completedAt: null, archivedAt: null, planDay: null, deferUntil: null, dueKind: "PLANNED", dueDay: dateColumn(from) } });
      invalidate("life", "activity");
    }
    for (const w of missing) await createTemplateCore(userId, captureOf(w, from), { rawText: w.title, captureSource: "form", captureKey: w.key, now, link: { note: w.note, sizeAs: w.sizeAs, startDay: w.recurrence ? from : today } });
  }
  if (opts.restore) {
    for (const w of wanted) {
      const r = rows.find((x) => x.captureKey === w.key);
      if (w.kind === "p" && r?.archivedAt) await unarchiveCore(userId, r.id, now);
    }
  }
  if (!view) return null;
  const dayOf = (kind: GoalTask["kind"]): DayKey | null => {
    const w = wanted.find((x) => x.kind === kind);
    const r = w && rows.find((x) => x.captureKey === w.key);
    if (!w) return null;
    if (!r || again.includes(r)) return from;
    return r.archivedAt && !opts.restore ? null : nextDayOf(r, now, practised);
  };
  return { view, practised: practised.minutes, practice: dayOf("p"), test: dayOf("t"), today };
}

interface SyncedGoal {
  view: GoalView;
  practised: number;
  practice: DayKey | null;
  test: DayKey | null;
  today: DayKey;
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

/** What a goal task's tick did: where its goal stands now, and what plays. */
export interface AfterGoalTick {
  goal: GoalTick | null;
  celebrations: CelebrationEvent[];
}

/** The figures of the milestone under way, after a tick of `kind` on `ref`; null when they are not that milestone's. */
function tickOf(ref: { goalId: string; milestone: string; kind: "p" | "t" }, s: SyncedGoal, passed: boolean): GoalTick | null {
  const g = s.view;
  const here = placeOf(g);
  const at = placeOf(g, ref.milestone);
  if (g.id !== ref.goalId || !at) return null;
  if (ref.kind === "p" && here?.m.key !== ref.milestone) return null;
  const done: GoalPassed | null = passed
    ? {
        milestone: { n: at.n, of: at.of, name: at.m.name },
        stage: at.stage,
        next: here ? { name: here.m.name, practice: s.practice, cards: here.m.planned, added: here.m.hasCards } : null,
        planStage: g.nextStage === null ? null : g.nextStage + 1,
        finished: g.finished,
      }
    : null;
  return {
    id: g.id,
    goal: g.goal,
    kind: ref.kind,
    practised: s.practised,
    needed: here ? practiceMinutes(here.m) : 0,
    cardsLeft: here ? here.m.added - here.m.learned : 0,
    testReady: here !== null && testEarned(here.m, s.practised),
    testDay: s.test,
    today: s.today,
    passed: done,
  };
}

/**
 * After a tick or its Undo. Reads one row for any other task and answers null. A ticked test is a passed milestone and
 * a moment; its Undo takes both back. Never throws: the tick stands whatever happens here.
 */
export async function afterGoalTick(userId: string, templateId: string, now = new Date()): Promise<AfterGoalTick | null> {
  const celebrations: CelebrationEvent[] = [];
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId, captureKey: { startsWith: GOAL_TASK_PREFIX } }, select: { captureKey: true, completedAt: true } });
    const ref = goalTaskOf(t?.captureKey);
    if (!t || !ref) return null;
    let passed = false;
    if (ref.kind === "t") {
      const r = await markMilestoneCore(userId, ref.goalId, ref.milestone, t.completedAt ? "passed" : "undo", now);
      passed = r.ok && t.completedAt !== null;
      if (!r.ok) console.warn(`goal day: a ticked test did not move its milestone: ${r.error}`);
      else celebrations.push(...(await goalStepMoments(userId, ref.goalId, ref.milestone, passed, now)));
    }
    const synced = await syncGoalDay(userId, { restore: ref.kind === "t", now });
    const kind = ref.kind;
    return { goal: synced && kind !== "n" ? tickOf({ ...ref, kind }, synced, passed) : null, celebrations };
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: a tick did not reach its goal.", err);
    return celebrations.length > 0 ? { goal: null, celebrations } : null;
  }
}

/**
 * The moment of a passed milestone (`passed`), stored once under its own key, or the end of one that was taken back.
 * Passed twice, it plays once (celebrations.ts keepMoments). Never throws.
 */
export async function goalStepMoments(userId: string, goalId: string, key: string, passed: boolean, now = new Date()): Promise<CelebrationEvent[]> {
  try {
    if (!passed) {
      await hideMoment(userId, goalMomentKey(goalId, key));
      return [];
    }
    const [row, practice] = await Promise.all([
      prisma.goalPlan.findFirst({ where: { id: goalId, userId } }),
      prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "p") }, select: TASK }),
    ]);
    if (!row) return [];
    const [levels, practised] = await Promise.all([levelsOf([row]), practisedOf(userId, practice ?? undefined, now)]);
    const draft = goalMomentOf(goalViewOf(row, levels, now), key, practised.minutes);
    return draft ? await keepMoments(userId, [draft], now) : [];
  } catch (err) {
    console.error("goal day: a passed milestone has no moment.", err);
    return [];
  }
}

/**
 * "I passed the test" on the goal's page while that test stands on Today: the task is ticked, so it pays there what it
 * pays on Today, and the tick moves the milestone. Null when there is no such task or it could not be ticked or did not
 * move the milestone: the caller marks it then. Null too when an earlier tick of it stands (untickTest came too late):
 * one milestone is not paid twice from here. Never throws.
 */
export async function passMilestone(userId: string, goalId: string, key: string, now = new Date()): Promise<{ celebrations: CelebrationEvent[] } | null> {
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "t"), archivedAt: null, completedAt: null }, select: { id: true } });
    if (!t || (await doneTickOf(userId, t.id))) return null;
    const snap = { scope: "tick" as const, templateIds: [t.id] };
    const ticked = await withMoments({
      snapshot: () => captureSnapshot(userId, snap),
      detect: (before, after) => detectCelebrations(before, after, { cause: "tick" }),
      write: () => completeInstanceCore(userId, t.id, { now }),
      changed: (v) => !v.duplicate,
    });
    if (!ticked.ok) return null;
    const after = await afterGoalTick(userId, t.id, now);
    const celebrations = [...ticked.value.celebrations, ...(after?.celebrations ?? [])];
    return after?.goal?.passed ? { celebrations } : null;
  } catch (err) {
    console.error("goal day: a test was not ticked from the goal's page; its milestone is only marked.", err);
    return null;
  }
}

/** The latest tick of a goal's test that was not undone. */
async function doneTickOf(userId: string, templateId: string): Promise<string | null> {
  const all = await prisma.taskInstance.findMany({ where: { userId, templateId }, orderBy: [{ day: "desc" }, { slot: "desc" }], select: { id: true, status: true } });
  return all.find((i) => isDoneStatus(i.status))?.id ?? null;
}

/**
 * "Not done after all" on the goal's page, once the milestone is open again and before the sync: the tick that passed it
 * is undone, so its XP goes and the test stands on its own day. Past the undo window the tick stays, with its XP. Never
 * throws: the milestone is taken back either way.
 */
export async function untickTest(userId: string, goalId: string, key: string, now = new Date()): Promise<void> {
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "t"), completedAt: { not: null } }, select: { id: true } });
    const tick = t && (await doneTickOf(userId, t.id));
    if (tick) await undoCompletionCore(userId, tick, now);
  } catch (err) {
    console.error("goal day: a milestone was taken back, but its test's tick was not undone.", err);
  }
}

/** How far a goal's practice is, and where its tasks stand. */
async function readGoalDay(userId: string, g: GoalView, now: Date): Promise<{ day: GoalDay; last: DayKey | null }> {
  const today = todayKey(now);
  const m = milestoneNow(g);
  const rows = await tasksOf(userId, `${GOAL_TASK_PREFIX}${g.id}:`);
  const of = (key: string) => rows.find((r) => r.captureKey === key);
  const p = await practisedOf(userId, m ? of(goalTaskKey(g.id, m.key, "p")) : undefined, now);
  const { minutes: practised, last } = p;
  const wanted = wantedOf(g, practised);
  const dayOf = (kind: GoalTask["kind"]): DayKey | null => {
    const w = wanted.find((x) => x.kind === kind);
    const r = w && of(w.key);
    return r && !r.archivedAt && !r.completedAt ? nextDayOf(r, now, p) : null;
  };
  const test = wanted.find((w) => w.kind === "t");
  const its = test && of(test.key);
  // A ticked one is on its way to passing the milestone, and one put away by hand stays away: nothing is owed for them.
  const testOwed = g.main && test !== undefined && (!its || takenOffBySync(its));
  return { day: { practised, session: m ? sessionOf(g, m) : null, practice: dayOf("p"), test: dayOf("t"), testOwed, today }, last };
}

export async function loadGoalDay(userId: string, g: GoalView, now = new Date()): Promise<GoalDay> {
  return (await readGoalDay(userId, g, now)).day;
}

/**
 * The main goal for the pages outside its own (/now, /today, /you), read once a page. Null when it could not be read:
 * the page then says nothing of it. When a test is owed (`testOwed`), Today, Now and the goal's own page run
 * syncGoalDaySafely (restore: false) after their response. Never throws, and calls no model.
 */
export async function loadMainGoal(userId: string, now = new Date()): Promise<MainGoalView | null> {
  try {
    const row = await prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } });
    const view = row ? goalViewOf(row, await levelsOf([row]), now) : null;
    const main = view ? await mainGoalOf(userId, view, now) : null;
    if (main && !main.finished) return { main, ready: 0, any: true };
    const rest = await prisma.goalPlan.findMany({ where: { userId, ...(row ? { id: { not: row.id } } : {}) }, orderBy: { createdAt: "desc" }, take: 100 });
    return { main, ready: rest.filter((r) => isReady(goalViewOf(r, new Map(), now))).length, any: main !== null || rest.length > 0 };
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: the main goal failed to load.", err);
    return null;
  }
}

async function mainGoalOf(userId: string, g: GoalView, now: Date): Promise<MainGoal> {
  const { day, last } = await readGoalDay(userId, g, now);
  const at = placeOf(g);
  const all = g.stages.flatMap((s) => s.milestones ?? []);
  const known = all.filter((m) => m.skipped && m.state === "done").length;
  const si = g.stages.findIndex((s) => s.state === "now");
  return {
    id: g.id,
    goal: g.goal,
    standing: standingOf(g),
    milestone: at && { key: at.m.key, name: at.m.name, n: at.n, of: at.of },
    stage: { n: (si < 0 ? Math.max(0, g.stages.length - 1) : si) + 1, of: Math.max(1, g.stages.length) },
    passed: g.milestonesDone - known,
    known,
    planned: g.milestonesKnown,
    practised: day.practised,
    needed: at ? practiceMinutes(at.m) : 0,
    cards: at ? { added: at.m.added, learned: at.m.learned, planned: at.m.planned } : { added: 0, learned: 0, planned: 0 },
    earned: at !== null && testEarned(at.m, day.practised),
    practice: day.practice,
    test: day.test,
    practisedToday: last === day.today,
    testOwed: day.testOwed,
    today: day.today,
    finished: g.finished,
  };
}

/** The main goal in the user's words, or null: with none, and once it is reached. Never throws. */
export async function mainGoalName(userId: string): Promise<string | null> {
  try {
    const row = await prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } });
    return row && !goalViewOf(row, new Map(), new Date()).finished ? row.goal : null;
  } catch {
    return null;
  }
}
