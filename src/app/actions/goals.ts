"use server";

/**
 * The goal pages' saves (goal-plan-server.ts does the work and never throws). None of them calls Gemini: the planning
 * steps are POST /api/goals/run. Each that changes the open page refreshes it in the same response.
 */
import { refresh } from "next/cache";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { goalStepMoments, passMilestone, setMainGoalCore, syncGoalDaySafely, untickTest } from "@/lib/goal-day-server";
import { archiveGoalCore, confirmGoalCore, createGoalCore, markMilestoneCore, openStageCore, pickGoalCore, reviseGoalCore, type GoalResult } from "@/lib/goal-plan-server";
import { getCurrentUserId } from "@/lib/user";

const shown = <T>(r: GoalResult<T>): GoalResult<T> => {
  if (r.ok) refresh();
  return r;
};

export async function createGoal(input: { goal: string; level: string; hoursPerWeek: string; weeks: string }): Promise<GoalResult<{ id: string }>> {
  return shown(await createGoalCore(getCurrentUserId(), input));
}
export async function reviseGoal(id: string, input: { goal: string; level: string; hoursPerWeek: string; weeks: string }, answers: { q: string; a: string }[] = []): Promise<GoalResult> {
  return shown(await reviseGoalCore(getCurrentUserId(), id, input, answers));
}
export async function pickGoal(id: string, index: number): Promise<GoalResult> {
  return shown(await pickGoalCore(getCurrentUserId(), id, index));
}
export async function confirmGoal(id: string, fieldName: string): Promise<GoalResult> {
  return shown(await confirmGoalCore(getCurrentUserId(), id, fieldName));
}
export async function openStage(id: string): Promise<GoalResult> {
  return shown(await openStageCore(getCurrentUserId(), id));
}
/**
 * A milestone passed, already known, or that taken back. One whose test stands on Today is passed by ticking that test,
 * so it pays the same from here as from there; taken back, that tick is undone too. `celebrations`: the moments the page plays, none for "known".
 */
export async function markMilestone(id: string, key: string, what: "passed" | "known" | "undo"): Promise<GoalResult<{ celebrations: CelebrationEvent[] }>> {
  const userId = getCurrentUserId();
  const mark = what === "undo" || what === "known" ? what : "passed";
  const ticked = mark === "passed" ? await passMilestone(userId, id, key) : null;
  if (ticked) return shown({ ok: true, value: ticked });
  const r = await markMilestoneCore(userId, id, key, mark);
  if (!r.ok) return r;
  // After the mark, which can be refused: the XP must not go while the milestone stays passed.
  if (mark === "undo") await untickTest(userId, id, key);
  await syncGoalDaySafely(userId, { restore: true });
  return shown({ ok: true, value: { celebrations: mark === "known" ? [] : await goalStepMoments(userId, id, key, mark === "passed") } });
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
