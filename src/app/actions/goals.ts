"use server";

/**
 * The goal pages' saves (goal-plan-server.ts does the work and never throws). None of them calls Gemini: the planning
 * steps are POST /api/goals/run. Each that changes the open page refreshes it in the same response.
 */
import { refresh } from "next/cache";
import type { CelebrationEvent } from "@/lib/celebration-types";
import type { GoalPay } from "@/lib/reward-types";
import { changeOwnStepsCore, claimMainGoal, goalStepMoments, passMilestone, passStep, setMainGoalCore, startOwnGoal, syncGoalDaySafely, untickTest } from "@/lib/goal-day-server";
import { archiveGoalCore, confirmGoalCore, createGoalCore, markMilestoneCore, openStageCore, pickGoalCore, reviseGoalCore, type GoalResult } from "@/lib/goal-plan-server";
import { triedTestCore, undoTriedTestCore, type TriedTest, type TriedUndo } from "@/lib/goal-try-server";
import { getCurrentUserId } from "@/lib/user";

const shown = <T>(r: GoalResult<T>): GoalResult<T> => {
  if (r.ok) refresh();
  return r;
};

export async function createGoal(input: { goal: string; level: string; hoursPerWeek: string; weeks: string }): Promise<GoalResult<{ id: string }>> {
  return shown(await createGoalCore(getCurrentUserId(), input));
}
/** What the form of the user's own steps holds (goal-own.ts cleanOwn reads it): the steps one on each line, `often` "" until it is picked. */
export interface OwnGoalInput {
  goal: string;
  steps: string;
  practice: string;
  minutes: string;
  often: string;
}
/** `main`: no other goal was the main one, so its practice is in the day now. */
export async function createOwnGoal(input: OwnGoalInput): Promise<GoalResult<{ id: string; main: boolean }>> {
  return shown(await startOwnGoal(getCurrentUserId(), input));
}
/** The same for a goal with no plan yet: its steps are the user's own, and nothing plans it. */
export async function writeOwnSteps(id: string, input: OwnGoalInput): Promise<GoalResult<{ id: string; main: boolean }>> {
  return shown(await startOwnGoal(getCurrentUserId(), input, String(id)));
}
/** A started goal of the user's own, changed. `was`: the form as it opened. */
export async function changeOwnSteps(id: string, input: OwnGoalInput, was: OwnGoalInput): Promise<GoalResult> {
  return shown(await changeOwnStepsCore(getCurrentUserId(), String(id), input, was));
}
export async function reviseGoal(id: string, input: { goal: string; level: string; hoursPerWeek: string; weeks: string }, answers: { q: string; a: string }[] = []): Promise<GoalResult> {
  return shown(await reviseGoalCore(getCurrentUserId(), id, input, answers));
}
export async function pickGoal(id: string, index: number): Promise<GoalResult> {
  return shown(await pickGoalCore(getCurrentUserId(), id, index));
}
/** With no other main goal it is the main one from here: its practice joins the day once the plan is made. */
export async function confirmGoal(id: string, fieldName: string): Promise<GoalResult> {
  const userId = getCurrentUserId();
  const r = await confirmGoalCore(userId, id, fieldName);
  if (r.ok) await claimMainGoal(userId, id);
  return shown(r);
}
export async function openStage(id: string): Promise<GoalResult> {
  return shown(await openStageCore(getCurrentUserId(), id));
}
/**
 * A milestone passed, already known, or that taken back. One whose test stands on Today is passed by ticking that test,
 * so it pays the same from here as from there; taken back, that tick is undone too. `celebrations`: the moments the page plays, none for "known".
 * `pay`: what the milestone paid; `tick`: the XP its test's tick paid beside that.
 */
export async function markMilestone(id: string, key: string, what: "passed" | "known" | "undo"): Promise<GoalResult<{ celebrations: CelebrationEvent[]; pay?: GoalPay | null; tick?: number }>> {
  const userId = getCurrentUserId();
  const mark = what === "undo" || what === "known" ? what : "passed";
  const ticked = mark === "passed" ? await passMilestone(userId, id, key) : null;
  if (ticked) return shown({ ok: true, value: ticked });
  const r = await markMilestoneCore(userId, id, key, mark);
  if (!r.ok) return r;
  // After the mark, which can be refused: the XP must not go while the milestone stays passed.
  if (mark === "undo") await untickTest(userId, id, key);
  await syncGoalDaySafely(userId, { restore: true });
  if (mark === "passed") return shown({ ok: true, value: await passStep(userId, id, key) });
  return shown({ ok: true, value: { celebrations: mark === "undo" ? await goalStepMoments(userId, id, key, false) : [] } });
}
/** "Not yet": a step's test was tried and did not pass. It comes back in a few days, and the try pays a little (goal-pay.ts tryPays). */
export async function triedTest(id: string, key: string): Promise<GoalResult<TriedTest>> {
  return shown(await triedTestCore(getCurrentUserId(), String(id), String(key)));
}
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** `undo`: as triedTest answered it. */
export async function undoTriedTest(id: string, key: string, undo: TriedUndo): Promise<GoalResult> {
  const dayOf = (x: unknown) => (typeof x === "string" && DAY_KEY.test(x) ? x : null);
  const to = dayOf(undo?.to);
  if (!undo?.was || to === null) return { ok: false, error: "Nothing to undo." };
  const { was } = undo;
  const stood = { dueDay: dayOf(was.dueDay), dueKind: was.dueKind === "DEADLINE" || was.dueKind === "PLANNED" ? was.dueKind : null, planDay: dayOf(was.planDay) };
  return shown(await undoTriedTestCore(getCurrentUserId(), String(id), String(key), { was: stood, to, paidOn: dayOf(undo.paidOn) }));
}
/** The one goal whose practice is on Today, or no longer that. */
export async function setMainGoal(id: string, on: boolean): Promise<GoalResult> {
  return shown(await setMainGoalCore(getCurrentUserId(), id, on === true));
}
export async function archiveGoal(id: string, archived: boolean): Promise<GoalResult> {
  const userId = getCurrentUserId();
  const r = await archiveGoalCore(userId, id, archived === true);
  if (r.ok) await syncGoalDaySafely(userId, { restore: false });
  return shown(r);
}
