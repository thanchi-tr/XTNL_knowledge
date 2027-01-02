/**
 * The year's goals in the day: each goal's one step for today, or its proof, as an ordinary task on Today.
 *
 *   syncYearDay(…)      makes every goal's rows and its task say what today asks for (year-goal-line.ts lineOf decides). Safe to
 *                       run at any time and by any number at once: pages, ticks and both nightly runs all do. It reads first
 *                       and writes nothing when nothing changed
 *   afterYearTick(…)    a goal's task was ticked, undone, skipped or put away: the same, when the task is one of these
 *   answerProof(…)      "passed" or "not yet": the only way a proof is completed. Passed pays once for ever
 *   sayStep(…)          how a done step went, and what was recorded: what comes next is written from it
 *   anotherStep(…)      "give me another": once a day, and only for a step that hasn't been paid
 *   nextStepNow(…)      one more step today after the first is done: once a day
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { invalidate } from "./cache";
import type { CelebrationDraft } from "./celebration-detect";
import type { CelebrationEvent } from "./celebration-types";
import { keepMoments } from "./celebrations";
import { TEST_MINUTES, MIN_PRACTICE } from "./goal-day";
import type { GoalPay } from "./reward-types";
import { payLine } from "./goal-words";
import { payTry } from "./goal-pay";
import { headShares, loadHeads } from "./head-start-server";
import { dateColumn, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import type { ParsedCapture, Track } from "./life-types";
import { commitGoalPay, momentsAround } from "./momentum-server";
import { completeInstanceCore, createTemplateCore } from "./tasks";
import { checkpointRowKey, milestoneRowKey } from "./momentum";
import * as Y from "./year-goal";
import { anotherOn, TOO_HARD, awayNow, keysOf, lineOf, servedOn, type Line, type LineFacts, type Tick, type Want } from "./year-goal-line";
import { canHurt, earlyOn, frameOf, monthAim, pacedOf, pastStep, SAIDS, spanOf, stepOf, timesOf, triedOf, type GoalRow, type MonthRow, type Said, type StepRow } from "./year-goal-view";
import { achesIn, fillsItsTime, overfull, type StepDraft } from "./year-goal-plan";
import { othersOf, recentSteps, tooLong } from "./year-goal-work";

export type YearResult<T = null> = { ok: true; value: T } | { ok: false; error: string };
export const YEAR_GONE = "That goal isn't there any more. Reload the page.";
export const YEAR_STALE = "Today's step has changed since. Reload the page.";
export const isMissingYearTable = (err: unknown): boolean => err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2021" || err.code === "P2022");
type Db = Prisma.TransactionClient;

// ── Reading ─────────────────────────────────────────────────────────────────

const TASK = { id: true, captureKey: true, archivedAt: true, completedAt: true, dueDay: true, planDay: true, deferUntil: true, instances: { select: { status: true, day: true }, orderBy: { day: "desc" as const }, take: 3 } } as const;
type TaskRow = Prisma.TaskTemplateGetPayload<{ select: typeof TASK }>;
const DONE = new Set(["DONE", "DONE_LATE", "MADE_UP"]);
const tickOf = (t: TaskRow): Tick => {
  const done = t.instances.find((i) => DONE.has(i.status) || i.status === "DONE_MVV");
  const key = t.captureKey!;
  if (done) return { key, state: done.status === "DONE_MVV" ? "SMALL" : "DONE", day: keyOfDateColumn(done.day) };
  return { key, state: !t.archivedAt ? "OPEN" : t.dueDay ? "GONE" : "TAKEN", day: null, at: t.archivedAt ? null : dayOf(t) };
};

/** How long steps just written wait for the one who reads them over: longer, and Google is not answering. */
const READ_OVER_MS = 10 * 60_000;
/** The batches written a moment ago that nobody has read over yet: none of them is put before the person. */
async function unjudged(db: Db, goalId: string, now: Date): Promise<number[]> {
  const done = await db.yearWork.findMany({ where: { goalId, call: { in: ["STEPS", "CHECK"] }, doneAt: { gt: new Date(now.getTime() - READ_OVER_MS), lte: now } }, select: { call: true, period: true } });
  const read = new Set(done.filter((w) => w.call === "CHECK").map((w) => w.period));
  return done.filter((w) => w.call === "STEPS" && !read.has(w.period)).map((w) => Number(w.period.slice(1)));
}

/** A goal as it stands, with the tasks that say something about it and any that still stand open. */
async function readLine(db: Db, goal: GoalRow, today: DayKey, others: Y.Load[], share: number, now: Date): Promise<{ f: LineFacts; tasks: TaskRow[] }> {
  const months: MonthRow[] = await db.yearMonth.findMany({ where: { goalId: goal.id }, orderBy: { no: "asc" } });
  const steps: StepRow[] = await recentSteps(goal.id, db);
  const held = steps.some((s) => s.state === "WAITING") ? await unjudged(db, goal.id, now) : [];
  const f = { goal, months, steps, others, share, held };
  const tasks = await db.taskTemplate.findMany({
    where: { userId: goal.userId, captureKey: { startsWith: `${Y.YEAR_TASK_PREFIX}${goal.id}:` }, OR: [{ captureKey: { in: keysOf(f, today) } }, { archivedAt: null, completedAt: null }] },
    select: TASK,
  });
  return { f, tasks };
}

// ── The task ────────────────────────────────────────────────────────────────

const SIZE_AS: Record<Y.YearKind, string> = { KNOW: "study", LANGUAGE: "practise a language", SKILL: "practise a skill", BUILD: "practise a skill", LIFE: "practise a skill", BODY: "workout" };
export const trackOfKind = (k: Y.YearKind): Track => (k === "BODY" ? "BODY" : "CRAFT");
const lines = (...parts: string[]): string => parts.map((p) => p.trim()).filter(Boolean).join("\n");

/** What a step says on Today and on the phone: the goal and its month first, and why it matters last. */
export function stepNote(goal: GoalRow, month: MonthRow | null, s: StepDraft, extra: string | null, beside = ""): string {
  const from = [frameOf(goal)?.name ?? "", month ? (monthAim(month)?.title ?? "") : ""].filter(Boolean).join(" · ");
  return lines(from, s.do, s.rightWhen && `Right when: ${s.rightWhen}`, `Why: ${s.because}`, s.tip && `Tip: ${s.tip}`, extra === "AGAIN" ? "You did this one before. Once more today." : "", beside);
}
export function proofNote(goal: GoalRow, month: MonthRow): string {
  const a = monthAim(month);
  return lines([frameOf(goal)?.name ?? "", a?.title ?? ""].filter(Boolean).join(" · "), a?.proof ?? "", a ? `Why: ${a.because}` : "");
}

/** A step as its task tells it on the day it stands on: with the week's small thing on that one day. */
function noteOn(goal: GoalRow, months: readonly MonthRow[], steps: readonly StepRow[], w: Extract<Want, { kind: "step" }>, share: number): string {
  const draft = stepOf(w.step);
  const small = servedOn({ steps, months }, w.day) ? null : earlyOn(goal, months, w.day, share);
  return draft ? stepNote(goal, months.find((m) => m.no === w.step.monthNo) ?? null, draft, w.step.extra, small ? `Also today, ${small.minutes} minutes: ${small.do}` : "") : "";
}
async function makeTask(goal: GoalRow, months: readonly MonthRow[], steps: readonly StepRow[], w: Want, now: Date, share: number): Promise<void> {
  const kind = frameOf(goal)?.kind ?? "KNOW";
  const draft = w.kind === "step" ? stepOf(w.step) : null;
  const title = w.kind === "step" ? (draft?.title ?? "Today's step") : `Show it: ${monthAim(w.month)?.title ?? "this month's proof"}`;
  const note = w.kind === "step" ? noteOn(goal, months, steps, w, share) : proofNote(goal, w.month);
  const parsed: ParsedCapture = {
    title, mode: "TASK", kind: "TASK", recurrence: null, dueDay: w.day, dueKind: "PLANNED",
    estMinutes: w.kind === "step" ? w.step.minutes : Math.max(TEST_MINUTES, Math.min(120, Y.minutesOn({ hoursPerWeek: goal.hoursPerWeek, days: goal.days, times: timesOf(goal) }, w.day))),
    compulsory: false, compulsoryWarning: null, inbox: false, horizon: null, track: trackOfKind(kind), intrinsic: false,
    mvv: w.kind === "step" ? `${MIN_PRACTICE} minutes of it` : null,
    autoMetric: null, autoTarget: null, doneNow: false, parentHint: null, answer: null, tokens: [],
  };
  await createTemplateCore(goal.userId, parsed, { rawText: title, captureSource: "form", captureKey: w.key, now, link: { note, sizeAs: SIZE_AS[kind], ...(kind === "BODY" ? {} : { priceAs: "study" }), startDay: todayKey(now) } });
}

// ── Making it so ────────────────────────────────────────────────────────────

const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const dayOf = (t: TaskRow): DayKey | null => { const d = t.planDay ?? t.dueDay; return d ? keyOfDateColumn(d) : null; };
/** The day a task is moved to, or null to leave it: one the user moved to a day still to come stays there. */
function moveTo(t: TaskRow, w: Want, before: LineFacts, today: DayKey): DayKey | null {
  if (t.archivedAt || t.completedAt) return null;
  const at = dayOf(t);
  const ours = w.kind === "step" ? before.steps.find((s) => s.n === w.step.n)?.openDay : before.months.find((m) => m.no === w.month.no)?.openDay;
  return at === w.day || (at !== null && at >= today && at !== ours) ? null : w.day;
}
/** `renote`: its task stands on the right day already, moved there by hand, with the other day's note. */
interface Todo { line: Line; stray: string[]; move: { id: string; day: DayKey } | null; renote: string | null; make: boolean }
function todoOf(f: LineFacts, tasks: readonly TaskRow[], today: DayKey, now: Date, floor: boolean): Todo {
  const line = lineOf(f, tasks.map(tickOf), today, now, floor);
  const mine = line.want && tasks.find((t) => t.captureKey === line.want!.key);
  const day = mine && line.want ? moveTo(mine, line.want, f, today) : null;
  const w = line.want;
  const renote = mine && !day && !mine.archivedAt && !mine.completedAt && w?.kind === "step" && dayOf(mine) === w.day && f.steps.some((s) => s.n === w.step.n && s.openDay !== null && s.openDay !== w.day) ? mine.id : null;
  return { line, stray: tasks.filter((t) => !t.archivedAt && !t.completedAt && t.captureKey !== line.want?.key).map((t) => t.id), move: mine && day ? { id: mine.id, day } : null, renote, make: line.want !== null && !mine };
}
const idle = (t: Todo): boolean => !t.line.changed.goal && t.line.changed.months.length + t.line.changed.steps.length === 0 && !t.line.made && t.stray.length === 0 && !t.move && !t.renote && !t.make;

async function write(tx: Db, t: Todo, now: Date): Promise<void> {
  const { goal, months, steps, changed, made } = t.line;
  if (changed.goal) await tx.yearGoal.update({ where: { id: goal.id }, data: { state: goal.state, staleAt: goal.staleAt, ...(goal.state === "CLOSED" ? { closedAt: now } : {}) } });
  for (const m of months.filter((x) => changed.months.includes(x.id))) await tx.yearMonth.update({ where: { id: m.id }, data: { state: m.state, taskTry: m.taskTry, openDay: m.openDay } });
  // What gives up its place first: one step is open at most, and the database holds to it.
  const of = steps.filter((x) => changed.steps.includes(x.id)).sort((a, b) => Number(a.state === "OPEN") - Number(b.state === "OPEN"));
  for (const s of of) await tx.yearStep.update({ where: { id: s.id }, data: { state: s.state, taskTry: s.taskTry, openDay: s.openDay, doneDay: s.doneDay, small: s.small, said: s.said, note: s.note, ...(s.state === "OPEN" && s.doneDay === null ? { body: json(s.body) } : {}) } });
  if (made) await tx.yearStep.create({ data: { goalId: goal.id, n: made.n, monthNo: made.monthNo, rev: made.rev, minutes: made.minutes, state: made.state, extra: made.extra, taskTry: made.taskTry, openDay: made.openDay, body: json(made.body) } });
  // Their day is cleared with them: taken off by this, not by hand (tickOf).
  if (t.stray.length) await tx.taskTemplate.updateMany({ where: { id: { in: t.stray }, archivedAt: null, completedAt: null }, data: { archivedAt: now, dueDay: null, planDay: null } });
  if (t.move) await tx.taskTemplate.updateMany({ where: { id: t.move.id, archivedAt: null, completedAt: null }, data: { dueDay: dateColumn(t.move.day), planDay: null, dueKind: "PLANNED", ...(t.line.want?.kind === "step" ? { note: noteOn(goal, months, steps, t.line.want, t.line.share) } : {}) } });
  if (t.renote && t.line.want?.kind === "step") await tx.taskTemplate.updateMany({ where: { id: t.renote, archivedAt: null, completedAt: null }, data: { note: noteOn(goal, months, steps, t.line.want, t.line.share) } });
}
export const lockGoal = (tx: Db, goalId: string): Promise<unknown> => tx.$queryRaw`SELECT id FROM "YearGoal" WHERE id = ${goalId} FOR UPDATE`;
const TX = { maxWait: 10_000, timeout: 20_000 } as const;

/** How much sooner each goal's proofs come (head-start.ts), by goal id. */
export type Shares = Readonly<Record<string, number>>;
export async function yearShares(userId: string, now: Date): Promise<Shares> {
  return headShares(await loadHeads(userId, now).catch(() => null)) ?? {};
}

/** `share`: read here when it isn't given, so a tap and the page it was made on never see two different days for a proof. */
export async function syncYearGoal(userId: string, goalId: string, now = new Date(), share?: number, { floor = true }: { floor?: boolean } = {}): Promise<Line | null> {
  const today = todayKey(now);
  const head = share ?? (await yearShares(userId, now))[goalId] ?? 0;
  const read = async (db: Db): Promise<{ f: LineFacts; tasks: TaskRow[] } | null> => {
    const goal = await db.yearGoal.findFirst({ where: { id: goalId, userId } });
    return goal ? readLine(db, goal, today, frameOf(goal)?.kind === "BODY" ? await othersOf(db, userId, goalId, today) : [], head, now) : null;
  };
  const first = await read(prisma);
  if (!first) return null;
  let todo = todoOf(first.f, first.tasks, today, now, floor);
  if (idle(todo)) return todo.line;
  todo = await prisma.$transaction(async (tx) => {
    await lockGoal(tx, goalId);
    const again = (await read(tx))!;
    const t = todoOf(again.f, again.tasks, today, now, floor);
    await write(tx, t, now);
    return t;
  }, TX);
  const w = todo.line.want;
  if (todo.make && w) {
    await makeTask(todo.line.goal, todo.line.months, todo.line.steps, w, now, todo.line.share);
    // Another run may have moved on while this task was being made: then it stands for nothing.
    const still = w.kind === "step" ? await prisma.yearStep.count({ where: { goalId, n: w.step.n, state: "OPEN", taskTry: w.step.taskTry } }) : await prisma.yearMonth.count({ where: { goalId, no: w.month.no, state: "OPEN", taskTry: w.month.taskTry } });
    if (!still) await prisma.taskTemplate.updateMany({ where: { userId, captureKey: w.key, archivedAt: null, completedAt: null }, data: { archivedAt: now, dueDay: null, planDay: null } });
  }
  invalidate("life", "activity");
  return todo.line;
}

/** Every goal of the year that is on. One that fails doesn't hold up the others. */
export async function syncYearDay(userId: string, now = new Date(), given?: Shares): Promise<Line[]> {
  let goals: { id: string }[];
  try {
    goals = await prisma.yearGoal.findMany({ where: { userId, state: "LIVE" }, orderBy: [{ year: "asc" }, { slot: "asc" }], select: { id: true } });
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: not read.", err);
    return [];
  }
  if (goals.length === 0) return [];
  const shares = given ?? (await yearShares(userId, now));
  const out: Line[] = [];
  for (const g of goals) {
    try {
      const l = await syncYearGoal(userId, g.id, now, shares[g.id] ?? 0);
      if (l) out.push(l);
    } catch (err) {
      console.error("year goals: a goal was not brought in line with today.", err);
    }
  }
  return out;
}

/** What a tick did to its goal: the step that was ticked, so "how did it go" can be asked of it. */
export interface YearTick { goalId: string; n: number; measure: string; hurts: boolean; done: boolean }
export async function afterYearTick(userId: string, templateId: string, now = new Date()): Promise<YearTick | null> {
  try {
    const t = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: { captureKey: true } });
    const ref = Y.yearTaskOf(t?.captureKey);
    if (!ref) return null;
    const line = await syncYearGoal(userId, ref.goalId, now);
    if (!line || ref.kind !== "step") return null;
    const s = line.steps.find((x) => x.n === ref.n);
    return s ? { goalId: ref.goalId, n: ref.n, measure: measureOf(line.months, s.monthNo), hurts: canHurt(frameOf(line.goal)?.kind), done: s.state === "DONE" } : null;
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: a tick did not reach its goal.", err);
    return null;
  }
}
const measureOf = (months: readonly MonthRow[], no: number): string => { const f = months.find((m) => m.no === no)?.full as { measure?: unknown } | null | undefined; return typeof f?.measure === "string" ? f.measure : ""; };

// ── The proof ───────────────────────────────────────────────────────────────

export const FIGURE_MAX = 80;
const clip = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
export interface ProofAnswer { passed: boolean; pay: GoalPay | null; xp: number; celebrations: CelebrationEvent[] }

export async function answerProof(userId: string, goalId: string, no: number, a: { passed: boolean; figure?: unknown }, now = new Date()): Promise<YearResult<ProofAnswer>> {
  const today = todayKey(now);
  const figure = clip(a.figure, FIGURE_MAX);
  const line = await syncYearGoal(userId, goalId, now);
  if (!line) return { ok: false, error: YEAR_GONE };
  const stood = line.want?.kind === "proof" && line.want.month.no === no ? line.want.key : null;
  const done = await prisma.$transaction(async (tx): Promise<YearResult<{ month: MonthRow; goal: GoalRow; again: boolean }>> => {
    await lockGoal(tx, goalId);
    const goal = await tx.yearGoal.findFirst({ where: { id: goalId, userId } });
    const month = await tx.yearMonth.findUnique({ where: { goalId_no: { goalId, no } } });
    if (!goal || !month) return { ok: false, error: YEAR_GONE };
    const tries = triedOf(month);
    // Sent twice, or from a second tab: the first answer stands.
    const same = tries.find((t) => t.day === today);
    if (same && same.passed === a.passed) return { ok: true, value: { month, goal, again: true } };
    if (goal.state !== "LIVE" || same || month.state === "PASSED" || !stood) return { ok: false, error: YEAR_STALE };
    await tx.yearMonth.update({ where: { id: month.id }, data: { tries: json([...tries, { day: today, passed: a.passed, figure }]), ...(a.passed ? { state: "PASSED" } : {}) } });
    // The steps that wait were for this proof.
    if (a.passed) await tx.yearStep.updateMany({ where: { goalId, monthNo: no, state: { in: ["WAITING", "OPEN"] } }, data: { state: "DROPPED", openDay: null, note: "the proof was passed" } });
    return { ok: true, value: { month, goal, again: false } };
  }, TX);
  if (!done.ok) return done;
  const { month, goal } = done.value;
  const kind = frameOf(goal)?.kind ?? "KNOW";
  const key = stood ?? Y.proofKey(goalId, no, month.taskTry);
  const out: ProofAnswer = { passed: a.passed, pay: null, xp: 0, celebrations: [] };
  if (a.passed) {
    const task = await prisma.taskTemplate.findFirst({ where: { userId, captureKey: key, completedAt: null, archivedAt: null }, select: { id: true } });
    if (task) {
      const tick = await completeInstanceCore(userId, task.id, { now, yearProof: true });
      if (tick.ok) out.xp = tick.value.receipt.xp;
      else console.warn(`year goals: a passed proof's task was not ticked: ${tick.error}`);
    }
    Object.assign(out, await payProof(userId, goal, month, trackOfKind(kind), now));
  } else {
    try {
      out.xp = await payTry(userId, { goalId, key: `m${no}.${month.taskTry}`, practised: 0 }, trackOfKind(kind), now);
    } catch (err) {
      console.error("year goals: a try was not paid.", err);
    }
  }
  await syncYearGoal(userId, goalId, now).catch((err) => console.error("year goals: Today was not brought in line after a proof.", err));
  return { ok: true, value: out };
}

/** Once for ever, whichever try passed it and however often this runs. */
export async function payProof(userId: string, goal: GoalRow, month: MonthRow, track: Track, now: Date): Promise<{ pay: GoalPay | null; celebrations: CelebrationEvent[] }> {
  const today = todayKey(now);
  const aim = monthAim(month);
  const closes = month.closes as Y.MonthSpan["closes"];
  const lineage = Y.proofPayKey(goal.id, month.no);
  const both = { roadmapId: goal.id, track, startedDay: today, pay: Y.proofPay(closes, goal.slot) };
  try {
    const write = () => commitGoalPay(userId, closes === "YEAR" ? { ...both, lineageId: lineage, title: frameOf(goal)?.result ?? goal.words, reachedDay: today, held: false } : { ...both, itemLineageId: lineage, label: aim?.title ?? "", firstLogDay: today }, { now });
    const around = await momentsAround(userId, "passed milestone", async () => ({ ok: true, value: { paid: await write() } }), (v) => v.paid !== null && !v.paid.duplicate, { now });
    const paid = around.ok ? around.value.paid : null;
    // Said on the month itself too: a reset of the life side takes the ledger's rows, and must not have it paid again.
    if (paid) await prisma.yearMonth.update({ where: { id: month.id }, data: { tries: json(triedOf(await prisma.yearMonth.findUniqueOrThrow({ where: { id: month.id }, select: { tries: true } })).map((t) => (t.passed ? { ...t, paid: true } : t))) } });
    const pay = paid && !paid.duplicate ? { xp: paid.xp, mp: paid.mp, early: false, ...(paid.find ? { find: paid.find } : {}) } : null;
    return { pay, celebrations: [...(await keepMoments(userId, [momentOf(goal, month, pay)], now)), ...(around.ok ? around.value.celebrations : [])] };
  } catch (err) {
    console.error("year goals: a passed proof was not paid.", err);
    return { pay: null, celebrations: [] };
  }
}
/** Passed proofs that have no pay yet: the run that should have paid them was cut off. */
export async function payWhatIsOwed(userId: string, now = new Date()): Promise<number> {
  const passed = (await prisma.yearMonth.findMany({ where: { state: "PASSED", goal: { userId } }, include: { goal: true } })).filter((m) => !(Array.isArray(m.tries) && m.tries.some((t) => (t as { paid?: unknown } | null)?.paid === true)));
  if (passed.length === 0) return 0;
  const keys = passed.map((m) => (m.closes === "YEAR" ? milestoneRowKey : checkpointRowKey)(Y.proofPayKey(m.goalId, m.no)));
  const paid = new Set((await prisma.activityEvent.findMany({ where: { userId, dedupeKey: { in: keys } }, select: { dedupeKey: true } })).map((r) => r.dedupeKey));
  let n = 0;
  for (const [i, m] of passed.entries()) if (!paid.has(keys[i]) && (await payProof(userId, m.goal, m, trackOfKind(frameOf(m.goal)?.kind ?? "KNOW"), now)).pay) n++;
  return n;
}
const QUARTER_WORDS = ["", "First", "Second", "Third", "Fourth"];
function momentOf(goal: GoalRow, month: MonthRow, pay: GoalPay | null): CelebrationDraft {
  const a = monthAim(month);
  const frame = frameOf(goal);
  const year = month.closes === "YEAR";
  const what = year ? "Goal reached" : month.closes === "QUARTER" ? `${QUARTER_WORDS[month.quarter]} quarter done` : "Month passed";
  const paid = payLine(pay);
  return {
    kind: "milestone",
    tier: 3,
    dedupeKey: `goal-step:${goal.id}:m${month.no}`,
    facts: { eyebrow: what, kicker: what, title: year ? (frame?.result ?? goal.words) : (a?.title ?? ""), epithet: frame?.name ?? "", lines: [a?.result ?? "", ...(paid ? [paid] : [])].filter(Boolean), numeral: { from: month.no - 1, to: month.no }, material: "gold", cause: "You showed it for real.", href: Y.YEAR_HREF },
    what: [],
    claims: [],
  };
}

// ── After a step ────────────────────────────────────────────────────────────

export async function sayStep(userId: string, goalId: string, n: number, a: { said?: unknown; recorded?: unknown; open?: unknown }, now = new Date()): Promise<YearResult> {
  const said: Said | null = SAIDS.find((s) => s === a.said) ?? null;
  const recorded = clip(a.recorded, FIGURE_MAX);
  return prisma.$transaction(async (tx): Promise<YearResult> => {
    await lockGoal(tx, goalId);
    const goal = await tx.yearGoal.findFirst({ where: { id: goalId, userId } });
    const step = await tx.yearStep.findUnique({ where: { goalId_n: { goalId, n } } });
    if (!goal || !step) return { ok: false, error: YEAR_GONE };
    if (step.doneDay === null) return { ok: false, error: YEAR_STALE };
    const kind = frameOf(goal)?.kind;
    const body = stepOf(step);
    // "Not all of it" is kept with the step: what comes next has less in it once that is said twice.
    const left = a.open === true && body !== null && kind !== undefined && fillsItsTime(kind) && !body.open;
    const before = left ? (await recentSteps(goalId, tx)).flatMap((s) => pastStep(s) ?? []) : [];
    const tooMuch = left && !overfull(before) && overfull(before.map((s) => (s.n === n ? { ...s, open: true } : s)));
    await tx.yearStep.update({ where: { id: step.id }, data: { ...(said ? { said } : {}), ...(a.recorded === undefined ? {} : { recorded }), ...(left ? { body: json({ ...body, open: true }) } : {}) } });
    // Only a word that says the plan is off writes the waiting steps again; a figure is read by the next ones anyway.
    // So does a wrist that aches, told for the first time of this step, when a day that waits is too long for it. The next ones hear of it anyway.
    const sore = (words: string): boolean => achesIn([{ n, title: "", do: "", state: "DONE", said: null, recorded: words, note: "" }]).length > 0;
    const aches = a.recorded !== undefined && kind !== "BODY" && kind !== undefined && sore(recorded) && !sore(step.recorded) && tooLong(goal, await recentSteps(goalId, tx), [recorded]);
    const off = (said !== null && said !== "RIGHT" && said !== step.said) || aches || tooMuch;
    if (off || (said === "HURT" && kind === "BODY")) await tx.yearGoal.update({ where: { id: goalId }, data: { ...(off ? { staleAt: now } : {}), ...(said === "HURT" && kind === "BODY" ? { hurtAt: now } : {}) } });
    return { ok: true, value: null };
  }, TX);
}
export async function clearHurt(userId: string, goalId: string, now = new Date()): Promise<YearResult> {
  const { count } = await prisma.yearGoal.updateMany({ where: { id: goalId, userId, hurtAt: { not: null } }, data: { hurtAt: null, staleAt: now } });
  await syncYearGoal(userId, goalId, now);
  return count ? { ok: true, value: null } : { ok: false, error: YEAR_STALE };
}

export const WHYS = ["EASY", "HARD", "OTHER"] as const;
export type AnotherWhy = (typeof WHYS)[number];
const WHY_WORDS: Record<AnotherWhy, string> = { EASY: "too easy", HARD: TOO_HARD, OTHER: "it doesn't fit my day" };
export const ONE_ANOTHER = "One other step a day. This one stays, or take five minutes of it.";
export async function anotherStep(userId: string, goalId: string, n: number, why: AnotherWhy, now = new Date()): Promise<YearResult> {
  const today = todayKey(now);
  const r = await prisma.$transaction(async (tx): Promise<YearResult> => {
    await lockGoal(tx, goalId);
    const goal = await tx.yearGoal.findFirst({ where: { id: goalId, userId, state: "LIVE" } });
    if (!goal) return { ok: false, error: YEAR_GONE };
    const steps = await recentSteps(goalId, tx);
    if (steps.some((s) => s.note.startsWith(anotherOn(today)))) return { ok: false, error: ONE_ANOTHER };
    const step = steps.find((s) => s.n === n);
    if (!step || step.state !== "OPEN" || step.openDay !== today || steps.some((s) => s.doneDay === today)) return { ok: false, error: YEAR_STALE };
    if (step.extra === "HURT" || step.extra === "OFF") return { ok: false, error: "This one is easy on purpose, until your body is ready again." };
    await tx.yearStep.update({ where: { id: step.id }, data: { state: "DROPPED", openDay: null, note: `${anotherOn(today)}: ${WHY_WORDS[why]}` } });
    if (why !== "OTHER") await tx.yearGoal.update({ where: { id: goalId }, data: { staleAt: now } });
    return { ok: true, value: null };
  }, TX);
  if (r.ok) await syncYearGoal(userId, goalId, now);
  return r;
}

export async function nextStepNow(userId: string, goalId: string, now = new Date()): Promise<YearResult> {
  const today = todayKey(now);
  const r = await prisma.$transaction(async (tx): Promise<YearResult> => {
    await lockGoal(tx, goalId);
    const goal = await tx.yearGoal.findFirst({ where: { id: goalId, userId, state: "LIVE" } });
    const frame = goal && frameOf(goal);
    if (!goal || !frame) return { ok: false, error: YEAR_GONE };
    const steps = await recentSteps(goalId, tx);
    const months = await tx.yearMonth.findMany({ where: { goalId }, orderBy: { no: "asc" } });
    if (frame.kind === "BODY") return { ok: false, error: "One session a day. Your body gets better on the rest." };
    if (awayNow(goal, today)) return { ok: false, error: YEAR_STALE };
    const open = steps.find((s) => s.state === "OPEN");
    if (open?.openDay === today) return { ok: true, value: null };
    const month = months.find((m) => Y.inSpan(spanOf(m), today));
    const next = month && Y.onItsDay(steps.filter((s) => s.monthNo === month.no && (s.state === "WAITING" || s.state === "OPEN") && !s.extra && s.doneDay !== today), today, (s) => stepOf(s)?.on, goal.days);
    if (!servedOn({ steps, months }, today) || steps.filter((s) => s.doneDay === today).length !== 1 || !next) return { ok: false, error: "Nothing more waits for today." };
    if (open && open !== next) await tx.yearStep.update({ where: { id: open.id }, data: { state: "WAITING", openDay: null } });
    await tx.yearStep.update({ where: { id: next.id }, data: { state: "OPEN", openDay: today, ...(next.state === "WAITING" ? { taskTry: next.taskTry + 1 } : {}) } });
    return { ok: true, value: null };
  }, TX);
  if (r.ok) await syncYearGoal(userId, goalId, now);
  return r;
}
export const practisesOn = (goal: GoalRow, day: DayKey): boolean => Y.isPracticeDay(pacedOf(goal), day);

/** Whether any goal of the year stands: then the older goals and the roadmap stay out of the day. Cheap, and false when it can't be read. */
export async function yearStands(userId: string): Promise<boolean> {
  try {
    return (await prisma.yearGoal.count({ where: { userId, state: "LIVE" } })) > 0;
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: not read.", err);
    return false;
  }
}
