"use server";

/**
 * The goal pages' saves (goal-plan-server.ts does the work and never throws). None of them calls Gemini: the planning
 * steps are POST /api/goals/run. Each that changes the open page refreshes it in the same response.
 */
import { refresh } from "next/cache";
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
export async function markMilestone(id: string, key: string, what: "passed" | "known" | "undo"): Promise<GoalResult> {
  return shown(await markMilestoneCore(getCurrentUserId(), id, key, what === "undo" || what === "known" ? what : "passed"));
}
export async function archiveGoal(id: string, archived: boolean): Promise<GoalResult> {
  return shown(await archiveGoalCore(getCurrentUserId(), id, archived === true));
}
