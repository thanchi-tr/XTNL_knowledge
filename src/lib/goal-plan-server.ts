/**
 * Goal plans: reads, writes and the Gemini steps (server only; goal-plan.ts has the prompts and readers, goal-view.ts
 * the stored shape, goal-own.ts a plan of the user's own steps, which needs no call at all). One step is one model call: runGoalStep moves the plan on by one phase, addCardsStep turns one
 * milestone into ideas. The page asks for the next step until nothing is left to do, so no request is long and a page
 * that was closed carries on where it stopped.
 *
 * A row's `busyUntil` is the lock: a step claims it, and writes only while the claim is still its own. Every call is
 * recorded before it is sent (GoalPlanCall), so a crash still counts towards the day's limit.
 * Nothing here pays points: these cards were not written by the user. Their reviews pay as any other's.
 */
import { Prisma, type CollectionLabel } from "@prisma/client";
import { ThinkingLevel, type Schema } from "@google/genai";
import { after } from "next/server";
import { prisma } from "./prisma";
import { invalidate } from "./cache";
import { geminiClientOrNull, withModelTimeout } from "./gemini";
import { inferComposition } from "./attribute-inference";
import { assignIdeaAttribution } from "./attribute-assignment";
import { ATTRIBUTES } from "./attributes";
import { estimateDifficulty } from "./difficulty";
import { repairEmbeddings } from "./idea-filing";
import { recalculateLeveling } from "./leveling";
import { addDays, dayStartOf, todayKey } from "./life-day";
import { escapeShortAnswer } from "./short-answer";
import { loadModifiers } from "./skill-effects";
import { XP_BASE, graceEndsAt } from "./xp";
import * as G from "./goal-plan";
import { withHead } from "./goal-day";
import { loadHeads } from "./head-start-server";
import { cleanOwn, GOAL_NEEDS_PEOPLE, ownPlanOf, sameOwn } from "./goal-own";
import { needsPeople } from "./mind-support";
import {
  GOAL_CALLS_PER_DAY,
  GOAL_MAX,
  GOAL_PHASES,
  cleanInput,
  duesOf,
  fieldNameOf,
  goalViewOf,
  isRunning,
  markKey,
  marksOf,
  parseKey,
  planOf,
  usdOf,
  type GoalPhase,
  type GoalRow,
  type GoalView,
  type Marks,
  type StoredPlan,
} from "./goal-view";

export type GoalResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

export const GOALS_NOT_READY = "Goals aren't set up on this server yet.";
export const GOAL_GONE = "That goal is no longer here.";
export const GOAL_BUSY = "This goal is already being planned.";
export const NO_GEMINI = "Planning needs Gemini, and this server has no key for it.";
export const CALLS_SPENT = `The ${GOAL_CALLS_PER_DAY} planning calls for that day are used up. From the next day, try again.`;
export const GEMINI_DOWN = "Gemini didn't answer. Try again in a minute.";
export const REFUSED = "Gemini's answer didn't hold together twice. Try again.";
const SAVE_FAILED = "Couldn't save that. Try again.";

/** Longest a call may take; the route's maxDuration leaves room to save after it. */
export const CALL_TIMEOUT_MS = 100_000;
const BUSY_MS = CALL_TIMEOUT_MS + 20_000;

export interface GoalRequest {
  step: string;
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  seed: number;
}
export type GoalReply = { ok: true; raw: unknown; usd: number } | { ok: false; error: string; usd: number | null };
export interface GoalDeps {
  call?: (r: GoalRequest) => Promise<GoalReply>;
  now?: () => Date;
  /** Work for after the response; the checks run it in place. */
  later?: (work: () => Promise<void>) => void;
}

/** Never reaches Gemini from a check (ROADMAP_CHECK=1). */
export async function callGemini(r: GoalRequest): Promise<GoalReply> {
  const client = process.env.ROADMAP_CHECK === "1" ? null : geminiClientOrNull();
  if (!client) return { ok: false, error: NO_GEMINI, usd: 0 };
  const res = await withModelTimeout(
    client.models.generateContent({
      model: G.GOAL_PLAN_MODEL,
      contents: [{ role: "user", parts: [{ text: r.prompt }] }],
      config: {
        systemInstruction: G.GOAL_PLAN_SYSTEM,
        responseMimeType: "application/json",
        responseSchema: r.schema as Schema,
        seed: r.seed,
        maxOutputTokens: r.maxTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
    CALL_TIMEOUT_MS
  );
  if (!res.ok) {
    console.warn(`goal plan: ${r.step} failed: ${res.error.slice(0, 200)}`);
    return { ok: false, error: GEMINI_DOWN, usd: null };
  }
  const u = res.value.usageMetadata;
  const usd = usdOf(u?.promptTokenCount ?? 0, (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0), new Date());
  const text = (res.value.candidates?.[0]?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  try {
    return { ok: true, raw: JSON.parse(text), usd };
  } catch {
    // Cut off or not JSON: read as an empty reply, which the reader refuses and asks for again.
    return { ok: true, raw: null, usd };
  }
}

export function isMissingGoalTable(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2021" || err.code === "P2022");
}
export function goalSaveFailed(what: string, err: unknown): { ok: false; error: string } {
  if (isMissingGoalTable(err)) return { ok: false, error: GOALS_NOT_READY };
  console.error(`goal plan: ${what} failed.`, err);
  return { ok: false, error: SAVE_FAILED };
}
const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
type Answer = { q: string; a: string };
const ANSWERS_MAX = 9;
const answersOf = (row: { answers: unknown }): Answer[] => (Array.isArray(row.answers) ? (row.answers as Answer[]) : []);
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

// ── Reads ───────────────────────────────────────────────────────────────────

export async function levelsOf(rows: readonly { marks: unknown }[]): Promise<Map<string, number>> {
  const ids = rows.flatMap((r) => Object.values(marksOf(r)).flatMap((m) => m.cards ?? []));
  if (ids.length === 0) return new Map();
  const ideas = await prisma.idea.findMany({ where: { id: { in: ids } }, select: { id: true, level: true } });
  return new Map(ideas.map((i) => [i.id, i.level]));
}

export type GoalsRead = { state: "ready"; goals: GoalView[] } | { state: "missing" } | { state: "failed" };

/** Every goal, newest first, the archived ones last. */
export async function loadGoals(userId: string, now = new Date()): Promise<GoalsRead> {
  try {
    const rows = await prisma.goalPlan.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 100 });
    const levels = await levelsOf(rows);
    const goals = rows.map((r) => goalViewOf(r, levels, now));
    return { state: "ready", goals: [...goals.filter((g) => g.main), ...goals.filter((g) => !g.archived && !g.main), ...goals.filter((g) => g.archived)] };
  } catch (err) {
    if (isMissingGoalTable(err)) return { state: "missing" };
    console.error("goal plan: the list failed to load.", err);
    return { state: "failed" };
  }
}

export type GoalRead = { state: "ready"; goal: GoalView; usd: number } | { state: "missing" } | { state: "failed" } | { state: "gone" };
export async function loadGoal(userId: string, id: string, now = new Date()): Promise<GoalRead> {
  if (!isId(id)) return { state: "gone" };
  try {
    const [row, spent, heads] = await Promise.all([
      prisma.goalPlan.findFirst({ where: { id, userId } }),
      prisma.goalPlanCall.aggregate({ where: { goalId: id, userId }, _sum: { usd: true } }),
      loadHeads(userId, now),
    ]);
    if (!row) return { state: "gone" };
    return { state: "ready", goal: withHead(goalViewOf(row, await levelsOf([row]), now), heads?.starts.get(id)), usd: spent._sum.usd ?? 0 };
  } catch (err) {
    if (isMissingGoalTable(err)) return { state: "missing" };
    console.error("goal plan: a goal failed to load.", err);
    return { state: "failed" };
  }
}

// ── What the user does ──────────────────────────────────────────────────────

/** Whether any of what the user typed about a goal asks for people to talk to: then it is no goal, and goes nowhere. */
const heavy = (g: { goal: string; level: string }, answers: readonly Answer[] = []): boolean => needsPeople([g.goal, g.level, ...answers.map((x) => x.a)].join("\n"));

export async function createGoalCore(userId: string, raw: unknown): Promise<GoalResult<{ id: string }>> {
  const input = cleanInput(raw);
  if (!input.ok) return input;
  if (heavy(input.value)) return { ok: false, error: GOAL_NEEDS_PEOPLE };
  try {
    const row = await prisma.goalPlan.create({ data: { userId, ...input.value, fieldName: fieldNameOf(input.value.goal) }, select: { id: true } });
    return { ok: true, value: row };
  } catch (err) {
    return goalSaveFailed("a new goal", err);
  }
}

/** The same words sent again within this are the save whose answer was lost, or a second tap: one goal, not two. */
const SAME_OWN_MS = 10 * 60_000;

/** A goal of the user's own steps: READY as it is saved. */
export async function createOwnGoalCore(userId: string, raw: unknown, now = new Date()): Promise<GoalResult<{ id: string }>> {
  const input = cleanOwn(raw);
  if (!input.ok) return input;
  const { goal } = input.value;
  const plan = ownPlanOf(input.value);
  try {
    const lately = await prisma.goalPlan.findMany({ where: { userId, goal, phase: "READY", archivedAt: null, createdAt: { gte: new Date(now.getTime() - SAME_OWN_MS) } }, select: { id: true, plan: true } });
    const same = lately.find((r) => sameOwn(planOf(r), plan));
    if (same) return { ok: true, value: { id: same.id } };
    const row = await prisma.goalPlan.create({ data: { userId, goal, phase: "READY", plan: json(plan), fieldName: fieldNameOf(goal) }, select: { id: true } });
    return { ok: true, value: row };
  } catch (err) {
    return goalSaveFailed("a new goal", err);
  }
}

/**
 * A goal that is not planned yet, or whose planning stopped, gets the user's own steps instead. Only before its first
 * stage stands. A planning step still running holds `busyUntil` as its claim: with that gone its late answer is dropped,
 * and the page's next request finds READY and stops.
 */
export async function ownStepsCore(userId: string, id: string, raw: unknown): Promise<GoalResult<{ id: string }>> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  const input = cleanOwn(raw);
  if (!input.ok) return input;
  const { goal } = input.value;
  const plan = ownPlanOf(input.value);
  try {
    const { count } = await prisma.goalPlan.updateMany({
      where: { id, userId, archivedAt: null, stage: 0, phase: { in: GOAL_PHASES.filter((p) => p !== "READY") } },
      // The hours and weeks were for a plan by the week; these steps go by practices.
      data: { goal, fieldName: fieldNameOf(goal), hoursPerWeek: null, weeks: null, answers: Prisma.DbNull, plan: json(plan), phase: "READY", error: null, busyUntil: null },
    });
    if (count) return { ok: true, value: { id } };
    // Saved before, and only its answer was lost.
    const row = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null } });
    return row && sameOwn(planOf(row), plan) ? { ok: true, value: { id } } : { ok: false, error: GOAL_GONE };
  } catch (err) {
    return goalSaveFailed("a goal's own steps", err);
  }
}

/** Before anything is planned past its size: the goal reworded, or Gemini's questions answered. It is sized again. */
export async function reviseGoalCore(userId: string, id: string, raw: unknown, answers: unknown): Promise<GoalResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  const input = cleanInput(raw);
  if (!input.ok) return input;
  const said = (Array.isArray(answers) ? answers : [])
    .map((x) => ({ q: typeof x?.q === "string" ? x.q.trim().slice(0, 300) : "", a: typeof x?.a === "string" ? x.a.trim().slice(0, 300) : "" }))
    .filter((x) => x.q && x.a)
    .slice(0, 6);
  if (heavy(input.value, said)) return { ok: false, error: GOAL_NEEDS_PEOPLE };
  try {
    const row = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null, phase: { in: ["SIZE", "ASK", "CONFIRM"] } } });
    if (!row) return { ok: false, error: GOAL_GONE };
    const v = input.value;
    const same = v.goal === row.goal;
    if (same && v.level === row.level && said.length === 0 && row.phase === "CONFIRM") {
      // Only the time changed: its size stands, and the weeks are counted from it.
      await prisma.goalPlan.updateMany({ where: { id, userId, phase: "CONFIRM" }, data: { hoursPerWeek: v.hoursPerWeek, weeks: v.weeks } });
      return { ok: true, value: null };
    }
    // What was answered stays answered, unless the goal is now another one.
    const kept = same ? answersOf(row).filter((x) => !said.some((y) => y.q === x.q)) : [];
    const all = [...kept, ...said].slice(-ANSWERS_MAX);
    const { count } = await prisma.goalPlan.updateMany({
      where: { id, userId, archivedAt: null, phase: { in: ["SIZE", "ASK", "CONFIRM"] } },
      data: { ...v, fieldName: fieldNameOf(v.goal), answers: all.length ? json(all) : Prisma.DbNull, phase: "SIZE", plan: {}, error: null, busyUntil: null },
    });
    return count ? { ok: true, value: null } : { ok: false, error: GOAL_GONE };
  } catch (err) {
    return goalSaveFailed("a changed goal", err);
  }
}

/** One of the goals Gemini suggests instead. When it was several goals in one, the others become goals of their own, planned when opened. */
export async function pickGoalCore(userId: string, id: string, index: unknown): Promise<GoalResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  try {
    return await prisma.$transaction(async (tx): Promise<GoalResult> => {
      await tx.$queryRaw`SELECT id FROM "GoalPlan" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.goalPlan.findFirst({ where: { id, userId, archivedAt: null, phase: "ASK" } });
      const size = row ? planOf(row).size : undefined;
      const lines = (size?.lines ?? []).map((l) => l.text.slice(0, GOAL_MAX));
      if (!row || !size || size.status === "ASK" || typeof index !== "number" || !lines[index]) return { ok: false, error: GOAL_GONE };
      const own = { level: row.level, hoursPerWeek: row.hoursPerWeek, weeks: row.weeks };
      if (size.status === "SPLIT") for (const goal of lines.filter((_, i) => i !== index)) await tx.goalPlan.create({ data: { userId, goal, ...own, fieldName: fieldNameOf(goal) } });
      await tx.goalPlan.update({ where: { id }, data: { goal: lines[index], fieldName: fieldNameOf(lines[index]), answers: Prisma.DbNull, phase: "SIZE", plan: {}, error: null, busyUntil: null } });
      return { ok: true, value: null };
    });
  } catch (err) {
    return goalSaveFailed("a picked goal", err);
  }
}

/** The size is right: plan it. `fieldName` is where its cards will be kept. */
export async function confirmGoalCore(userId: string, id: string, fieldName: unknown): Promise<GoalResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  const name = typeof fieldName === "string" ? fieldName.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  if (!name) return { ok: false, error: "Give the topic a name." };
  try {
    const row = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null, phase: "CONFIRM" } });
    if (!row) return { ok: false, error: GOAL_GONE };
    const plan = planOf(row);
    if (!plan.size) return { ok: false, error: GOAL_GONE };
    const { hours, unplanned } = G.stageHoursOf(plan.size.sizeHours);
    // One stage needs no call to name it: it is the goal.
    const one = hours.length === 1;
    const next: StoredPlan = { size: plan.size, unplanned, ...(one ? { stages: [{ name: row.goal, teaches: [], reaches: [], uses: [], hours: hours[0] }] } : {}) };
    await prisma.goalPlan.updateMany({ where: { id, userId, phase: "CONFIRM" }, data: { fieldName: name, plan: json(next), phase: one ? "OUTLINE" : "STAGES", stage: 0, error: null } });
    return { ok: true, value: null };
  } catch (err) {
    return goalSaveFailed("a confirmed goal", err);
  }
}

/** The next stage's milestones, once the stages before it are done. */
export async function openStageCore(userId: string, id: string): Promise<GoalResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  try {
    const row = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null } });
    if (!row) return { ok: false, error: GOAL_GONE };
    const next = goalViewOf(row, new Map(), new Date()).nextStage;
    if (next === null) return { ok: false, error: "Finish this stage first." };
    await prisma.goalPlan.updateMany({ where: { id, userId, phase: "READY" }, data: { phase: "OUTLINE", stage: next, error: null } });
    return { ok: true, value: null };
  } catch (err) {
    return goalSaveFailed("the next stage", err);
  }
}

/** Edits the marks under a lock on the row, so a tick and a step that adds cards never lose each other. */
async function editMarks(tx: Prisma.TransactionClient, userId: string, id: string, edit: (marks: Marks, row: GoalRow) => Marks | string): Promise<GoalResult> {
  await tx.$queryRaw`SELECT id FROM "GoalPlan" WHERE id = ${id} FOR UPDATE`;
  const row = await tx.goalPlan.findFirst({ where: { id, userId, archivedAt: null } });
  if (!row) return { ok: false, error: GOAL_GONE };
  const next = edit(marksOf(row), row);
  if (typeof next === "string") return { ok: false, error: next };
  await tx.goalPlan.update({ where: { id }, data: { marks: json(next) } });
  return { ok: true, value: null };
}

/** A milestone's test passed (or its content already known), or that taken back. Only the current one, or the last one done. */
export async function markMilestoneCore(userId: string, id: string, key: unknown, what: "passed" | "known" | "undo", now = new Date()): Promise<GoalResult> {
  const at = parseKey(key);
  if (!isId(id) || !at || typeof key !== "string") return { ok: false, error: GOAL_GONE };
  try {
    const out = await prisma.$transaction((tx) =>
      editMarks(tx, userId, id, (marks, row) => {
        const all = goalViewOf(row, new Map(), now).stages.flatMap((s) => s.milestones ?? []);
        const i = all.findIndex((m) => m.key === key);
        if (i < 0) return GOAL_GONE;
        const own = marks[key] ?? {};
        const part = planOf(row).own ? "step" : "milestone";
        if (what === "undo") {
          if (all[i].state !== "done") return marks;
          if (all[i + 1]?.state === "done") return `Take back the later ${part} first.`;
          const { passedAt: _p, skipped: _s, ...rest } = own;
          void _p;
          void _s;
          return { ...marks, [key]: rest };
        }
        if (all[i].state === "done") return marks;
        if (all[i].state !== "now") return `Finish the ${part} before it first.`;
        return { ...marks, [key]: { ...own, passedAt: now.toISOString(), ...(what === "known" ? { skipped: true } : {}) } };
      })
    );
    // "This month" on You counts milestones passed.
    if (out.ok) invalidate("activity");
    return out;
  } catch (err) {
    return goalSaveFailed("a milestone's mark", err);
  }
}

/** Out of the list and back. Its cards stay in review either way. */
export async function archiveGoalCore(userId: string, id: string, archived: boolean, now = new Date()): Promise<GoalResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  try {
    const { count } = await prisma.goalPlan.updateMany({ where: { id, userId }, data: { archivedAt: archived ? now : null, ...(archived ? { mainAt: null } : {}) } });
    return count ? { ok: true, value: null } : { ok: false, error: GOAL_GONE };
  } catch (err) {
    return goalSaveFailed("archiving a goal", err);
  }
}

// ── The Gemini steps ────────────────────────────────────────────────────────

export type StepResult =
  /** `more`: ask for the next step now. */
  | { ok: true; more: boolean; added?: number }
  | { ok: false; error: string; busy?: boolean };

/** The first try of a step; each one after it has the next, so trying again never repeats a refused answer. */
const SEED = 11;

interface Claim {
  row: Prisma.GoalPlanGetPayload<object>;
  until: Date;
}
async function claim(userId: string, id: string, now: Date): Promise<Claim | StepResult> {
  const until = new Date(now.getTime() + BUSY_MS);
  const { count } = await prisma.goalPlan.updateMany({ where: { id, userId, archivedAt: null, OR: [{ busyUntil: null }, { busyUntil: { lt: now } }] }, data: { busyUntil: until } });
  const row = await prisma.goalPlan.findFirst({ where: { id, userId, archivedAt: null } });
  if (!row) return { ok: false, error: GOAL_GONE };
  return count ? { row, until } : { ok: false, error: GOAL_BUSY, busy: true };
}

/** One recorded call and its reading. The second try is told what was wrong with the first. */
async function ask<T>(
  userId: string,
  c: Claim,
  step: string,
  req: Omit<GoalRequest, "seed" | "step">,
  read: (raw: unknown, last: boolean) => G.Read<T>,
  deps: GoalDeps,
  now: Date
): Promise<{ kind: "value"; value: T } | { kind: "again"; error: string } | { kind: "stop"; error: string }> {
  // Every call goes through here. A goal saved before its form asked is not sent either.
  if (heavy(c.row, answersOf(c.row))) return { kind: "stop", error: GOAL_NEEDS_PEOPLE };
  const today = await prisma.goalPlanCall.count({ where: { userId, at: { gte: dayStartOf(todayKey(now)) } } });
  if (today >= GOAL_CALLS_PER_DAY) return { kind: "stop", error: CALLS_SPENT };
  const retry = planOf(c.row).retry;
  const second = retry?.step === step;
  const tried = await prisma.goalPlanCall.count({ where: { userId, goalId: c.row.id, step } });
  const { id: callId } = await prisma.goalPlanCall.create({ data: { userId, goalId: c.row.id, step, at: now }, select: { id: true } });
  const reply = await (deps.call ?? callGemini)({ ...req, step, prompt: req.prompt + (second ? G.retryNote(retry.error) : ""), seed: SEED + tried });
  const out = reply.ok ? read(reply.raw, second) : null;
  await prisma.goalPlanCall.update({ where: { id: callId }, data: { ok: out?.ok === true, usd: reply.usd } });
  if (!reply.ok) return { kind: "stop", error: reply.error };
  if (out?.ok) return { kind: "value", value: out.value };
  const why = out && !out.ok ? out.error : "no answer";
  console.warn(`goal plan: ${step} was refused (${second ? "second" : "first"} try): ${why.slice(0, 300)}`);
  return second ? { kind: "stop", error: REFUSED } : { kind: "again", error: why };
}

const inputOf = (row: Claim["row"]): G.GoalInput => ({
  goal: row.goal,
  level: row.level,
  hoursPerWeek: row.hoursPerWeek,
  weeks: row.weeks,
  answers: answersOf(row).length ? answersOf(row) : undefined,
});

/** One phase of the plan. `more` is true while the next phase is Gemini's too. */
export async function runGoalStep(userId: string, id: string, deps: GoalDeps = {}): Promise<StepResult> {
  if (!isId(id)) return { ok: false, error: GOAL_GONE };
  const now = (deps.now ?? (() => new Date()))();
  let held: Claim | null = null;
  try {
    const c = await claim(userId, id, now);
    if (!("row" in c)) return c;
    held = c;
    const { row } = c;
    const phase = row.phase as GoalPhase;
    const plan = planOf(row);
    const { size, stages = [], ladders = [] } = plan;
    const save = async (data: { plan?: StoredPlan; phase?: GoalPhase; error?: string | null; fieldName?: string }): Promise<boolean> => {
      const { count } = await prisma.goalPlan.updateMany({
        where: { id, userId, busyUntil: c.until },
        data: { ...(data.plan ? { plan: json(data.plan) } : {}), ...(data.phase ? { phase: data.phase } : {}), ...(data.fieldName ? { fieldName: data.fieldName } : {}), error: data.error ?? null, busyUntil: null },
      });
      held = null;
      return count > 0;
    };
    if (!isRunning(phase)) {
      await save({ error: row.error });
      return { ok: true, more: false };
    }
    /** Asks, then saves what `planned` makes of the answer; a refusal keeps the plan as it was. */
    const step = async <T>(req: Omit<GoalRequest, "seed" | "step">, read: (raw: unknown, last: boolean) => G.Read<T>, planned: (v: T) => { plan: StoredPlan; phase: GoalPhase; fieldName?: string }): Promise<StepResult> => {
      const res = await ask(userId, c, phase, req, read, deps, now);
      if (res.kind === "value") {
        const next = planned(res.value);
        // Not saved: the goal was reworded or put away meanwhile. The next step reads it as it is now.
        return (await save(next)) ? { ok: true, more: isRunning(next.phase) } : { ok: true, more: true };
      }
      if (res.kind === "again") {
        await save({ plan: { ...plan, retry: { step: phase, error: res.error } } });
        return { ok: true, more: true };
      }
      await save({ plan: { ...plan, retry: undefined }, error: res.error });
      return { ok: false, error: res.error };
    };

    const input = inputOf(row);
    if (phase === "SIZE") {
      return await step({ prompt: G.sizePrompt(input), schema: G.SIZE_SCHEMA, maxTokens: 3000 }, (raw) => G.readSize(raw), (v) => ({ plan: { size: v }, phase: v.status === "OK" ? "CONFIRM" : "ASK", fieldName: v.subject }));
    }
    if (!size) throw new Error("a plan past SIZE has no size");
    if (phase === "STAGES") {
      const { hours, unplanned } = G.stageHoursOf(size.sizeHours);
      return await step(
        { prompt: G.stagesPrompt(input, size, hours, unplanned), schema: G.stagesSchema(hours.length), maxTokens: 16000 },
        (raw, last) => G.readStages(raw, hours.length, size.mustDo, last),
        (v) => ({ plan: { size, unplanned, stages: v.map((s, i) => ({ ...s, hours: hours[i] })) }, phase: "OUTLINE" })
      );
    }
    const stage = row.stage;
    if (!stages[stage]) throw new Error("the stage to plan is not in the plan");
    const known = ladders.flatMap((l) => l.milestones.flatMap((m) => m.topics));
    const budget = G.budgetOf(stages[stage].hours, size.family, size.execution);
    const names = known.map((t) => t.name);
    const pace = G.isBody(size) ? G.paceOf(size, input.hoursPerWeek) : null;
    const weeks = pace ? G.milestoneWeeks(budget, stages.slice(0, stage).reduce((a, s) => a + s.hours, 0), pace) : undefined;
    const ctx = { input, size, stages, stage, known: names, weeks };
    const base: StoredPlan = { size, stages, unplanned: plan.unplanned, ladders };
    if (phase === "OUTLINE") {
      const n = G.topicsOf(budget);
      return await step({ prompt: G.outlinePrompt(ctx, n), schema: G.outlineSchema(n), maxTokens: 16000 }, (raw, last) => G.readOutline(raw, n, last, names), (v) => ({ plan: { ...base, outline: v }, phase: "LADDER" }));
    }
    const { outline, draft } = plan;
    if (phase === "LADDER") {
      if (!outline) throw new Error("a ladder without its outline");
      const firstTopic = 1 + known.reduce((a, t) => Math.max(a, Number(t.id.slice(1)) || 0), 0);
      return await step(
        { prompt: G.ladderPrompt({ ...ctx, budget, outline }), schema: G.ladderSchema(budget), maxTokens: 30000 },
        (raw, last) => G.readLadder(raw, budget, size.family, { firstTopic, last, outline, level: input.level, known: names, weeks }),
        (v) => ({ plan: { ...base, outline, draft: v }, phase: "LINKS" })
      );
    }
    if (!draft) throw new Error("links without their milestones");
    return await step(
      { prompt: G.linksPrompt({ input, ladder: draft, known }), schema: G.LINKS_SCHEMA, maxTokens: 20000 },
      (raw, last) => G.readLinks(raw, draft, known, last),
      (v) => ({ plan: { ...base, ladders: [...ladders.slice(0, stage), v] }, phase: "READY" })
    );
  } catch (err) {
    return goalSaveFailed("a planning step", err);
  } finally {
    await release(held);
  }
}

/** A step that threw gives its claim back, so the next tap is not told to wait. */
async function release(held: Claim | null): Promise<void> {
  if (!held) return;
  await prisma.goalPlan.updateMany({ where: { id: held.row.id, busyUntil: held.until }, data: { busyUntil: null } }).catch(() => undefined);
}

/** What is done for new cards once they stand: none of it can lose them. */
export async function settleCards(ideas: readonly NewIdea[]): Promise<void> {
  for (const i of ideas) await assignIdeaAttribution(i.id, i.domainId, `${i.question}\n${i.answer}`, "SHORT").catch(() => undefined);
  await repairEmbeddings(ideas.length);
}

/** Cards that put something into practice are Actionable; the rest is what a book would say. */
const labelOf = (c: G.CardDraft): CollectionLabel => (c.kind === "FACT" || c.kind === "WHY" ? "BOOK" : "ACTIONABLE");

/** The cards of the current milestone, written by Gemini and saved as ideas: one topic of the plan, one Domain. */
export async function addCardsStep(userId: string, id: string, key: unknown, deps: GoalDeps = {}): Promise<StepResult> {
  const at = parseKey(key);
  if (!isId(id) || !at) return { ok: false, error: GOAL_GONE };
  const now = (deps.now ?? (() => new Date()))();
  const mark = markKey(at.stage, at.milestone);
  let held: Claim | null = null;
  try {
    const c = await claim(userId, id, now);
    if (!("row" in c)) return c;
    held = c;
    const plan = planOf(c.row);
    const milestone = plan.ladders?.[at.stage]?.milestones[at.milestone];
    // Cards the user has deleted since don't count, so a milestone emptied by hand or by a reset can be filled again.
    const view = goalViewOf(c.row, await levelsOf([c.row]), now).stages[at.stage]?.milestones?.[at.milestone];
    const size = plan.size;
    if (!milestone || !view || !size) return { ok: false, error: GOAL_GONE };
    if (view.hasCards) return { ok: true, more: false };
    if (view.state !== "now") return { ok: false, error: "Finish the milestone before it first." };
    const step = `CARDS:${mark}`;
    const res = await ask(
      userId,
      c,
      step,
      { prompt: G.cardsPrompt({ input: inputOf(c.row), size, milestone }), schema: G.cardsSchema(size.family, milestone.topics.length), maxTokens: 20000 },
      (raw, last) => G.readCards(raw, milestone, size.family, last),
      deps,
      now
    );
    if (res.kind !== "value") {
      const again = res.kind === "again";
      await prisma.goalPlan.updateMany({ where: { id, busyUntil: c.until }, data: { plan: json({ ...plan, retry: again ? { step, error: res.error } : undefined }), error: null, busyUntil: null } });
      held = null;
      return again ? { ok: true, more: true } : { ok: false, error: res.error };
    }
    const saved = await saveCards(userId, c, plan, mark, milestone, res.value, now);
    if (!saved.ok) return saved;
    held = null;
    const { ideas } = saved.value;
    // One read of the whole Field, so one of its Domains is enough. The nightly job recomputes it anyway.
    if (ideas[0]) await recalculateLeveling(ideas[0].domainId).catch((err) => console.error("goal plan: the levels were not recomputed (the cards are saved).", err));
    // Marked as known while they were being written: none were saved.
    if (ideas.length === 0) return { ok: true, more: false };
    (deps.later ?? after)(() => settleCards(ideas));
    return { ok: true, more: false, added: ideas.length };
  } catch (err) {
    return goalSaveFailed("adding cards", err);
  } finally {
    await release(held);
  }
}

export interface NewIdea { id: string; domainId: string; question: string; answer: string }

/**
 * A set of cards written into the library: one topic of the plan, one Domain, in the goal's own Field. `cards` and `dues` go
 * together, in learning order. The year's goals (year-goal-work.ts) write theirs through here too.
 */
export async function writeCards(
  tx: Prisma.TransactionClient,
  to: { fieldId: string | null; name: string; topics: readonly { id: string; name: string }[]; cards: readonly G.CardDraft[]; dues: readonly number[]; graceExtraDays: number; now: Date }
): Promise<{ fieldId: string; ideas: NewIdea[] }> {
  const today = todayKey(to.now);
  const found =
    (to.fieldId ? await tx.field.findUnique({ where: { id: to.fieldId }, select: { id: true } }) : null) ??
    (await tx.field.findFirst({ where: { name: { equals: to.name, mode: "insensitive" } }, select: { id: true } }));
  const { composition } = inferComposition({ text: to.name });
  const field = found ?? (await tx.field.create({ data: { name: to.name, level: 0, attributes: { create: ATTRIBUTES.map((attribute) => ({ attribute, weight: composition[attribute] })) } }, select: { id: true } }));
  const domains = new Map<string, string>();
  for (const t of to.topics) {
    const has = await tx.domain.findFirst({ where: { fieldId: field.id, name: { equals: t.name, mode: "insensitive" } }, select: { id: true } });
    domains.set(t.id, (has ?? (await tx.domain.create({ data: { name: t.name, fieldId: field.id }, select: { id: true } }))).id);
  }
  const ideas: NewIdea[] = await tx.idea.createManyAndReturn({
    data: to.cards.map((card, i) => {
      const dueDate = to.dues[i] === 0 ? to.now : dayStartOf(addDays(today, to.dues[i]));
      // |v| and [a, b] mean something in a short answer; Gemini's are plain text.
      const answer = escapeShortAnswer(card.a);
      return {
        domainId: domains.get(card.topicId)!,
        collectionLabel: labelOf(card),
        level: 1,
        basePoints: XP_BASE.SHORT,
        yieldPoints: 0,
        question: card.q,
        questionType: "SHORT" as const,
        answer,
        title: card.tag,
        tags: [],
        difficulty: estimateDifficulty("SHORT", card.q, answer).score,
        dueDate,
        graceEndsAt: graceEndsAt(dueDate, 1, to.graceExtraDays),
      };
    }),
    select: { id: true, domainId: true, question: true, answer: true },
  });
  return { fieldId: field.id, ideas };
}

async function saveCards(userId: string, c: Claim, plan: StoredPlan, key: string, m: G.MilestoneDraft, cards: readonly G.CardDraft[], now: Date): Promise<GoalResult<{ ideas: NewIdea[] }>> {
  // The cards are paid for by now: a bonus that can't be read is no bonus, never a lost set.
  const graceExtraDays = await loadModifiers(userId).then((m) => m.graceExtraDays, () => 0);
  const name = c.row.fieldName ?? fieldNameOf(c.row.goal);
  // By topic in learning order, so the first days bring the first topic.
  const order = new Map(m.topics.map((t, i) => [t.id, i]));
  const sorted = [...cards].sort((a, b) => (order.get(a.topicId) ?? 0) - (order.get(b.topicId) ?? 0));
  const dues = duesOf(sorted.length, m.hours, plan.size ? G.paceOf(plan.size, c.row.hoursPerWeek) : c.row.hoursPerWeek);
  const today = todayKey(now);
  const out = await prisma.$transaction(
    async (tx): Promise<GoalResult<{ ideas: NewIdea[] }>> => {
      await tx.$queryRaw`SELECT id FROM "GoalPlan" WHERE id = ${c.row.id} FOR UPDATE`;
      const row = await tx.goalPlan.findFirst({ where: { id: c.row.id, userId, archivedAt: null, busyUntil: c.until } });
      if (!row) return { ok: false, error: GOAL_GONE };
      const own = marksOf(row)[key];
      if (own?.skipped) {
        await tx.goalPlan.update({ where: { id: row.id }, data: { plan: json({ ...plan, retry: undefined }), error: null, busyUntil: null } });
        return { ok: true, value: { ideas: [] } };
      }
      const { fieldId, ideas } = await writeCards(tx, { fieldId: row.fieldId, name, topics: m.topics, cards: sorted, dues, graceExtraDays, now });
      const marks = marksOf(row);
      await tx.goalPlan.update({
        where: { id: row.id },
        data: {
          fieldId,
          marks: json({ ...marks, [key]: { ...marks[key], cards: ideas.map((x) => x.id), addedAt: now.toISOString() } }),
          plan: json({ ...plan, retry: undefined }),
          error: null,
          busyUntil: null,
        },
      });
      return { ok: true, value: { ideas } };
    },
    { maxWait: 10_000, timeout: 30_000 }
  );
  if (out.ok) invalidate("fields", "ideas");
  return out;
}
