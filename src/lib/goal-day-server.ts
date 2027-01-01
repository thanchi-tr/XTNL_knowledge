/**
 * The main goal in the day: its practice as a task on Today, and its test once that is earned (goal-day.ts has the rules).
 *
 *   setMainGoalCore     one goal becomes the main one, or none is
 *   claimMainGoal       a goal that is planned or written becomes the main one when no other is: never in place of one
 *   startOwnGoal        a goal of the user's own steps (goal-own.ts), new or in place of a plan that isn't made, and claimed
 *   changeOwnStepsCore  such a goal changed once it has started: its words, the steps still to come, how long and how often
 *   syncGoalDay         makes Today hold exactly the tasks the main goal wants now: adds what is missing, archives what is
 *                       over. Safe to run again at any time; each task is one row for good, by its captureKey
 *   afterGoalTick       a goal task was ticked or its tick undone: a passed test moves the milestone, then the sync. It
 *                       answers with where the goal stands now and the moment a passed test plays
 *   passStep            the moment of a passed milestone, with what it pays (goal-pay.ts); goalStepMoments for the page
 *   passMilestone       "I passed the test" on the goal's page: its standing test is ticked, so it pays as it does on Today
 *   untickTest          "Not done after all" there: that tick is undone with its XP, while it still can be
 *   loadMainGoal        the main goal for /now, /today and /you: where it stands, how far its practice is, what comes next
 *   loadGoalDay         how far the practice is, for the goal's page; mainGoalName which goal is the main one
 *
 * The tasks are ordinary templates made by createTemplateCore, so XP, streaks, Undo and the phone treat them as any other.
 * No model is called.
 */
import { prisma } from "./prisma";
import { Prisma } from "@prisma/client";
import { createOwnGoalCore, goalSaveFailed, GOAL_GONE, isMissingGoalTable, levelsOf, markMilestoneCore, ownStepsCore, type GoalResult } from "./goal-plan-server";
import { captureSnapshot, detectCelebrations, hideMoment, keepMoments } from "./celebrations";
import type { CelebrationDraft } from "./celebration-detect";
import type { CelebrationEvent } from "./celebration-types";
import { fieldNameOf, goalViewOf, isReady, marksOf, passedTodayOf, placeOf, planOf, standingOf, type GoalPassed, type GoalTick, type GoalView, type MainGoal, type MainGoalView, type Marks } from "./goal-view";
import { GOAL_TASK_PREFIX, goalTaskKey, goalTaskOf, milestoneNow, milestoneTasks, MIN_PRACTICE, practiceMinutes, practiceMinutesOf, rhythmStart, sessionOf, testEarned, wantedOf, withHead, type GoalDay, type GoalTask } from "./goal-day";
import { changedOwn, cleanOwn, ownFormOf, sameOwn, type OwnForm } from "./goal-own";
import { goalPaysOf, loadPayFacts, paidBefore, payMilestone, tryXpOf } from "./goal-pay";
import { goalMomentKey, goalMomentOf } from "./goal-words";
import { momentsAround } from "./momentum-server";
import { loadHeads } from "./head-start-server";
import type { GoalPay } from "./reward-types";
import { invalidate } from "./cache";
import { addDays, dateColumn, dayKeyOf, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import type { ParsedCapture } from "./life-types";
import { nextDue, parseRule } from "./recurrence";
import { archiveCore, completeInstanceCore, createTemplateCore, sizePricedAs, unarchiveCore, undoCompletionCore } from "./tasks";
import { isDoneStatus, withMoments } from "./today-board";
import { afterYearTick, isMissingYearTable, yearStands, type YearTick } from "./year-goal-day";

export const TASK = { id: true, captureKey: true, archivedAt: true, completedAt: true, estMinutes: true, recurrence: true, startDay: true, dueDay: true, planDay: true, deferUntil: true } as const;
type TaskRow = { id: string; captureKey: string | null; archivedAt: Date | null; completedAt: Date | null; estMinutes: number; recurrence: string | null; startDay: Date; dueDay: Date | null; planDay: Date | null; deferUntil: Date | null };

const tasksOf = (userId: string, prefix: string = GOAL_TASK_PREFIX): Promise<TaskRow[]> =>
  prisma.taskTemplate.findMany({ where: { userId, captureKey: { startsWith: prefix } }, select: TASK });

/** `minutes` recorded on one practice and, of those, `now`: today's; the `last` day it was done, and whether today was `skipped` (Skip, or a defer). */
interface PractisedSoFar {
  minutes: number;
  now: number;
  last: DayKey | null;
  skipped: boolean;
}
const NOT_PRACTISED: PractisedSoFar = { minutes: 0, now: 0, last: null, skipped: false };

/** What was practised on one practice (goal-day.ts practiceMinutesOf: what each tick counts as). */
export async function practisedOf(userId: string, task: TaskRow | undefined, now: Date): Promise<PractisedSoFar> {
  if (!task) return NOT_PRACTISED;
  const today = todayKey(now);
  const all = await prisma.taskInstance.findMany({ where: { userId, templateId: task.id }, orderBy: { day: "asc" }, select: { status: true, minutes: true, day: true, slot: true } });
  return practisedIn(all, task.estMinutes, today);
}
/** The same from its rows, oldest first. */
export function practisedIn(all: readonly { status: string; minutes: number | null; day: Date; slot: number }[], estMinutes: number, today: DayKey): PractisedSoFar {
  const done = all.filter((i) => isDoneStatus(i.status));
  const sum = (of: typeof done) => of.reduce((n, i) => n + practiceMinutesOf({ ...i, estMinutes }), 0);
  return {
    minutes: sum(done),
    now: sum(done.filter((i) => keyOfDateColumn(i.day) === today)),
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
  // The small version for a hard day: it counts as that many minutes, and keeps the days in a row.
  mvv: t.kind === "p" ? `${MIN_PRACTICE} minutes of it` : null,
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
  const [row, rows, heads] = await Promise.all([prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } }), tasksOf(userId), loadHeads(userId, now)]);
  let wanted: GoalTask[] = [];
  let view: GoalView | null = null;
  let practised = NOT_PRACTISED;
  if (row) {
    view = withHead(goalViewOf(row, await levelsOf([row]), now), heads?.starts.get(row.id));
    const m = milestoneNow(view);
    const practice = m ? rows.find((r) => r.captureKey === goalTaskKey(row.id, m.key, "p")) : undefined;
    practised = await practisedOf(userId, practice, now);
    wanted = wantedOf(view, practised.minutes);
  }
  // With the head start unread more is asked for than it should be: a test that stands already is left standing.
  const at = view && milestoneNow(view);
  const unsure = view && at ? goalTaskKey(view.id, at.key, "t") : null;
  const over = rows.filter((r) => !r.archivedAt && !r.completedAt && !wanted.some((w) => w.key === r.captureKey) && !(heads === null && r.captureKey === unsure));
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
    for (const w of missing) await createTemplateCore(userId, captureOf(w, from), { rawText: w.title, captureSource: "form", captureKey: w.key, now, link: { note: w.note, sizeAs: w.sizeAs, priceAs: w.priceAs, startDay: w.recurrence ? from : today } });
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
/** One goal system has the day at a time. */
export const YEAR_HAS_THE_DAY = "Your year's goals have the day now. Put them away first, or make this one of them.";
export async function setMainGoalCore(userId: string, id: string, on: boolean, now = new Date()): Promise<GoalResult> {
  try {
    const found = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null }, select: { id: true } });
    if (!found) return { ok: false, error: GOAL_GONE };
    if (on && (await yearStands(userId))) return { ok: false, error: YEAR_HAS_THE_DAY };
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
 * This goal becomes the main one when no unfinished goal is: at confirm, and for a goal of the user's own steps. It reads
 * the main goal itself and changes nothing when it can't, so a failed read never costs the user the goal they chose; two
 * claims at once leave the first (the partial unique index). True when it is the main one and Today is in line. Never
 * throws: what was saved before it stands.
 */
export async function claimMainGoal(userId: string, id: string, now = new Date()): Promise<boolean> {
  try {
    if (await yearStands(userId)) return false;
    const row = await prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } });
    if (row && row.id !== id) {
      if (!goalViewOf(row, new Map(), now).finished) return false;
      await prisma.$transaction([
        prisma.goalPlan.updateMany({ where: { id: row.id, userId }, data: { mainAt: null } }),
        prisma.goalPlan.updateMany({ where: { id, userId, archivedAt: null }, data: { mainAt: now } }),
      ]);
    } else if (!row) await prisma.goalPlan.updateMany({ where: { id, userId, archivedAt: null }, data: { mainAt: now } });
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") && !isMissingGoalTable(err)) console.error("goal day: a new goal was not made the main one.", err);
    return false;
  }
  return syncGoalDaySafely(userId, { restore: true, now });
}

/**
 * "Start today": the goal is saved in the user's own steps, over goal `id` when it is one that has no plan yet, and
 * claimed. `main`: its practice is in the day. The goal stands either way, so trying again never makes a second one.
 */
export async function startOwnGoal(userId: string, input: unknown, id: string | null = null, now = new Date()): Promise<GoalResult<{ id: string; main: boolean }>> {
  const r = id === null ? await createOwnGoalCore(userId, input, now) : await ownStepsCore(userId, id, input);
  if (!r.ok) return r;
  return { ok: true, value: { id: r.value.id, main: await claimMainGoal(userId, r.value.id, now) } };
}

export const CHANGED_ELSEWHERE = "This goal was changed somewhere else. Reload the page: what you typed is kept.";
export const ALL_STEPS_DONE = "Every step is done. Take the last one back to change the steps.";
/** What createTemplateCore keeps of a title. */
const TASK_TITLE_MAX = 200;

/**
 * "Change the steps" on a goal of the user's own that has started. `was`: the form as it opened, so a save from another
 * tab is never written over. Marks go by a step's place: what is done stays first (goal-own.ts changedOwn), and minutes
 * already practised stay with the step under way. The tasks of the open steps change with it, in the same transaction:
 * the sync only adds and removes.
 */
export async function changeOwnStepsCore(userId: string, id: string, raw: unknown, was: unknown, now = new Date()): Promise<GoalResult> {
  const input = cleanOwn(raw);
  if (!input.ok) return input;
  const to = input.value;
  const began = (was && typeof was === "object" ? was : {}) as Partial<Record<keyof OwnForm, unknown>>;
  try {
    const out = await prisma.$transaction(async (tx): Promise<GoalResult> => {
      await tx.$queryRaw`SELECT id FROM "GoalPlan" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.goalPlan.findFirst({ where: { id, userId, archivedAt: null, phase: "READY" } });
      const view = row && goalViewOf(row, new Map(), now);
      const stands = view && ownFormOf(view);
      if (!row || !view || !stands) return { ok: false, error: GOAL_GONE };
      if (view.finished) return { ok: false, error: ALL_STEPS_DONE };
      const next = changedOwn(view, planOf(row), to);
      // Saved before, and only its answer was lost.
      if (next.ok && to.goal === row.goal && sameOwn(next.value, planOf(row))) return { ok: true, value: null };
      if ((Object.keys(stands) as (keyof OwnForm)[]).some((k) => began[k] !== stands[k])) return { ok: false, error: CHANGED_ELSEWHERE };
      if (!next.ok) return next;
      const changed = { goal: to.goal, plan: JSON.parse(JSON.stringify(next.value)) as Prisma.InputJsonObject };
      await tx.goalPlan.update({ where: { id }, data: { ...changed, fieldName: fieldNameOf(to.goal) } });
      await retellTasks(tx, goalViewOf({ ...row, ...changed }, new Map(), now), userId, now);
      return { ok: true, value: null };
    });
    if (!out.ok) return out;
  } catch (err) {
    return goalSaveFailed("a goal's changed steps", err);
  }
  invalidate("life", "activity");
  // Fewer or more minutes are asked for now, so the test may be earned, or no longer.
  await syncGoalDaySafely(userId, { restore: false, now });
  return { ok: true, value: null };
}

/** The tasks a goal's open steps have already, in Today or put away, say what the goal says now. */
async function retellTasks(tx: Prisma.TransactionClient, g: GoalView, userId: string, now: Date): Promise<void> {
  const rows = await tx.taskTemplate.findMany({ where: { userId, captureKey: { startsWith: `${GOAL_TASK_PREFIX}${g.id}:` } }, select: TASK });
  const open = g.stages.flatMap((s) => s.milestones ?? []).filter((m) => m.state !== "done");
  for (const t of open.flatMap((m) => Object.values(milestoneTasks(g, m)))) {
    const r = rows.find((x) => x.captureKey === t.key);
    if (!r) continue;
    const start = t.recurrence && t.recurrence !== r.recurrence ? { startDay: dateColumn(rhythmStart(t.recurrence, keyOfDateColumn(r.startDay), todayKey(now))) } : {};
    await tx.taskTemplate.updateMany({ where: { id: r.id, userId }, data: { title: t.title.slice(0, TASK_TITLE_MAX), note: t.note, estMinutes: t.minutes, recurrence: t.recurrence, ...start } });
    // What it is worth is frozen by its first tick; until then it is priced as what the goal is now.
    const s = sizePricedAs(t.sizeAs, t.priceAs, { tagTrack: t.track, minutes: t.minutes });
    await tx.taskTemplate.updateMany({
      where: { id: r.id, userId, gradeFrozenAt: null },
      data: { track: s.track, category: s.category, band: s.band, lexicalBand: s.band, machineMinutes: s.machineMinutes, composition: s.composition as Prisma.InputJsonValue, gradeConfidence: s.confidence, gradeBasis: s.basis.slice(0, 200) },
    });
  }
}

/** What a goal task's tick did: where its goal stands now, and what plays. */
export interface AfterGoalTick {
  goal: GoalTick | null;
  /** A step of one of the year's goals, when that is what was ticked: what is asked about it next. */
  year?: YearTick;
  celebrations: CelebrationEvent[];
}

/** The figures of the milestone under way, after a tick of `kind` on `ref`; null when they are not that milestone's. */
function tickOf(ref: { goalId: string; milestone: string; kind: "p" | "t" }, s: SyncedGoal, passed: boolean, pay: GoalPay | null): GoalTick | null {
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
        pay,
      }
    : null;
  return {
    id: g.id,
    goal: g.goal,
    own: g.own !== null,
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
    const year = await afterYearTick(userId, templateId, now);
    if (year) return { goal: null, celebrations, year };
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: a tick did not reach its goal.", err);
  }
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId, captureKey: { startsWith: GOAL_TASK_PREFIX } }, select: { captureKey: true, completedAt: true } });
    const ref = goalTaskOf(t?.captureKey);
    if (!t || !ref) return null;
    let passed = false;
    let pay: GoalPay | null = null;
    if (ref.kind === "t") {
      const r = await markMilestoneCore(userId, ref.goalId, ref.milestone, t.completedAt ? "passed" : "undo", now);
      passed = r.ok && t.completedAt !== null;
      if (!r.ok) console.warn(`goal day: a ticked test did not move its milestone: ${r.error}`);
      else if (passed) {
        const step = await passStep(userId, ref.goalId, ref.milestone, now);
        pay = step.pay;
        celebrations.push(...step.celebrations);
      } else await goalStepMoments(userId, ref.goalId, ref.milestone, false, now);
    }
    const synced = await syncGoalDay(userId, { restore: ref.kind === "t", now });
    const kind = ref.kind;
    return { goal: synced && kind !== "n" ? tickOf({ ...ref, kind }, synced, passed, pay) : null, celebrations };
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: a tick did not reach its goal.", err);
    return celebrations.length > 0 ? { goal: null, celebrations } : null;
  }
}

/** The end of a moment whose milestone was taken back, or, `passed`, passStep's moments. What it paid stays paid. Never throws. */
export async function goalStepMoments(userId: string, goalId: string, key: string, passed: boolean, now = new Date()): Promise<CelebrationEvent[]> {
  if (passed) return (await passStep(userId, goalId, key, now)).celebrations;
  await hideMoment(userId, goalMomentKey(goalId, key));
  // And those of the same place under other words (ownWords).
  const others = await prisma.celebrationEvent.findMany({ where: { userId, dedupeKey: { startsWith: `${goalMomentKey(goalId, key)}:` } }, select: { dedupeKey: true } }).catch(() => []);
  for (const m of others) await hideMoment(userId, m.dedupeKey);
  return [];
}

/**
 * A milestone just passed: it is paid (goal-pay.ts), then its moment is stored once under its own key, saying what it
 * paid, with whatever the pay moved after it (a level). Passed twice, it is paid once and plays once (celebrations.ts
 * keepMoments). Never throws: the pass stands, and one that could not be paid is paid when it is passed again.
 */
export async function passStep(userId: string, goalId: string, key: string, now = new Date()): Promise<{ pay: GoalPay | null; celebrations: CelebrationEvent[] }> {
  try {
    const [row, practice, heads] = await Promise.all([
      prisma.goalPlan.findFirst({ where: { id: goalId, userId } }),
      prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "p") }, select: TASK }),
      loadHeads(userId, now),
    ]);
    if (!row) return { pay: null, celebrations: [] };
    const [levels, practised] = await Promise.all([levelsOf([row]), practisedOf(userId, practice ?? undefined, now)]);
    const goal = withHead(goalViewOf(row, levels, now), heads?.starts.get(row.id));
    const paid = await payWithMoments(userId, { goal, key, practised: practised.minutes }, now);
    const draft = goalMomentOf(goal, key, practised.minutes, paid.pay, heads?.helps.has(goalId));
    if (draft) await ownWords(userId, goalId, key, draft);
    return { pay: paid.pay, celebrations: [...(draft ? await keepMoments(userId, [draft], now) : []), ...paid.celebrations] };
  } catch (err) {
    console.error("goal day: a passed milestone has no moment.", err);
    return { pay: null, celebrations: [] };
  }
}

/**
 * A step taken back and written anew is another step at the same place: its moment is its own and plays, though the
 * place was paid once and pays no more. The same words again keep the one key, which plays once. Changes `draft`.
 */
async function ownWords(userId: string, goalId: string, key: string, draft: CelebrationDraft): Promise<void> {
  const had = await prisma.celebrationEvent.findFirst({ where: { userId, dedupeKey: draft.dedupeKey }, select: { facts: true } }).catch(() => null);
  const title = (had?.facts as { title?: unknown } | null | undefined)?.title;
  if (typeof title === "string" && title !== draft.facts.title) draft.dedupeKey = goalMomentKey(goalId, key, draft.facts.title);
}

async function payWithMoments(userId: string, p: Parameters<typeof payMilestone>[1], now: Date): Promise<{ pay: GoalPay | null; celebrations: CelebrationEvent[] }> {
  try {
    const r = await momentsAround(userId, p.goal.own ? "finished step" : "passed milestone", async () => ({ ok: true, value: { pay: await payMilestone(userId, p, now) } }), (v) => (v.pay?.xp ?? 0) > 0, { now });
    return r.ok ? r.value : { pay: null, celebrations: [] };
  } catch (err) {
    console.error("goal day: a passed milestone was not paid; passing it again pays it.", err);
    return { pay: null, celebrations: [] };
  }
}

/**
 * "I passed the test" on the goal's page while that test stands on Today: the task is ticked, so it pays there what it
 * pays on Today, and the tick moves the milestone. Null when there is no such task or it could not be ticked or did not
 * move the milestone: the caller marks it then. Null too when an earlier tick of it stands (untickTest came too late):
 * one milestone is not paid twice from here. `tick`: the XP the test's own tick paid. Never throws.
 */
export async function passMilestone(userId: string, goalId: string, key: string, now = new Date()): Promise<{ celebrations: CelebrationEvent[]; pay: GoalPay | null; tick: number } | null> {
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
    return after?.goal?.passed ? { celebrations, pay: after.goal.passed.pay, tick: ticked.value.receipt?.xp ?? 0 } : null;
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
async function readGoalDay(userId: string, g: GoalView, now: Date): Promise<{ day: GoalDay; last: DayKey | null; now: number }> {
  const today = todayKey(now);
  const m = milestoneNow(g);
  const [rows, facts] = await Promise.all([tasksOf(userId, `${GOAL_TASK_PREFIX}${g.id}:`), loadPayFacts(userId, now)]);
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
  const testDay = dayOf("t");
  const tryXp = testDay !== null && testDay <= today ? tryXpOf(g, practised, facts, today) : 0;
  return { day: { practised, session: m ? sessionOf(g, m) : null, practice: dayOf("p"), test: testDay, testOwed, pays: goalPaysOf(g, practised, facts), ...(tryXp > 0 ? { tryXp } : {}), ...(paidBefore(g, facts) ? { paidBefore: true as const } : {}), today }, last, now: p.now };
}

export async function loadGoalDay(userId: string, g: GoalView, now = new Date()): Promise<GoalDay> {
  return (await readGoalDay(userId, g, now)).day;
}

/**
 * The main goal for the pages outside its own (/now, /today, /you), read once a page. Null when it could not be read:
 * the page then says nothing of it. When a test is owed (`testOwed`), Today, Now and the goal's own page run
 * syncGoalDaySafely (restore: false) after their response. Never throws, and calls no model. `any` leaves out a goal put
 * away before it had any steps (Now's box undone does that): it was never begun.
 */
export async function loadMainGoal(userId: string, now = new Date()): Promise<MainGoalView | null> {
  try {
    const [row, heads] = await Promise.all([prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null } }), loadHeads(userId, now)]);
    const view = row ? withHead(goalViewOf(row, await levelsOf([row]), now), heads?.starts.get(row.id)) : null;
    const main = row && view ? await mainGoalOf(userId, view, now, marksOf(row)) : null;
    if (main && !main.finished) return { main, ready: 0, any: true };
    const rest = await prisma.goalPlan.findMany({ where: { userId, ...(row ? { id: { not: row.id } } : {}), OR: [{ archivedAt: null }, { phase: "READY" }, { stage: { gt: 0 } }] }, orderBy: { createdAt: "desc" }, take: 100 });
    const views = rest.map((r) => goalViewOf(r, new Map(), now));
    return { main, ready: views.filter(isReady).length, any: main !== null || rest.length > 0, ...(main === null && views.some((g) => g.finished && !g.archived) ? { reached: true as const } : {}) };
  } catch (err) {
    if (!isMissingGoalTable(err)) console.error("goal day: the main goal failed to load.", err);
    return null;
  }
}

/** The names on either side of the milestone `key`. */
function nearOf(all: readonly { key: string; name: string }[], key: string | undefined): { before: string | null; after: string | null } {
  const i = all.findIndex((m) => m.key === key);
  return i < 0 ? { before: null, after: null } : { before: all[i - 1]?.name ?? null, after: all[i + 1]?.name ?? null };
}

async function mainGoalOf(userId: string, g: GoalView, now: Date, marks: Marks): Promise<MainGoal> {
  const { day, last, now: todayMinutes } = await readGoalDay(userId, g, now);
  const passedToday = passedTodayOf(g, marks, day.today);
  const at = placeOf(g);
  const all = g.stages.flatMap((s) => s.milestones ?? []);
  const known = all.filter((m) => m.skipped && m.state === "done").length;
  const si = g.stages.findIndex((s) => s.state === "now");
  return {
    id: g.id,
    goal: g.goal,
    own: g.own && { minutes: g.own.minutes, recurrence: g.own.recurrence },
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
    ...(day.session ? { each: day.session.minutes } : {}),
    todayMinutes,
    ...(passedToday ? { passedToday } : {}),
    testOwed: day.testOwed,
    pays: day.pays,
    ...(day.tryXp ? { tryXp: day.tryXp } : {}),
    near: nearOf(all, at?.m.key),
    ...(g.head ? { head: { ...g.head, fewer: at?.m.less?.times ?? 0 } } : {}),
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
