import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import "@/components/goals/goals.css";
import { hasGeminiKey } from "@/lib/gemini";
import { GOALS_NOT_READY, loadGoal, loadGoals } from "@/lib/goal-plan-server";
import { loadGoalDay, mainGoalName, syncGoalDaySafely } from "@/lib/goal-day-server";
import { isReady } from "@/lib/goal-view";
import { getCurrentUserId } from "@/lib/user";
import { GoalPage } from "@/components/goals/GoalPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Goal" };

export default async function OneGoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = getCurrentUserId();
  const [read, main] = await Promise.all([loadGoal(userId, id), mainGoalName(userId)]);
  if (read.state === "gone") notFound();
  const day = read.state === "ready" ? await loadGoalDay(userId, read.goal).catch(() => null) : null;
  // The test was earned by the last card learned in a review, where no goal task was ticked: it goes on Today now.
  if (day?.testOwed) after(() => syncGoalDaySafely(userId, { restore: false }));
  // A reached goal, and no other goal in the day: the ones that could be next.
  const next = read.state === "ready" && read.goal.finished && !main ? await loadGoals(userId) : null;
  const others = next?.state === "ready" ? next.goals.filter((g) => g.id !== id && isReady(g)).map((g) => ({ id: g.id, goal: g.goal })) : null;
  return (
    <div className="page gl-page">
      {read.state === "ready" ? <GoalPage key={read.goal.id} goal={read.goal} usd={read.usd} day={day} main={main} others={others} canPlan={hasGeminiKey()} /> : <p className="gl-text">{read.state === "missing" ? GOALS_NOT_READY : "This goal didn't load. Reload to try again."}</p>}
    </div>
  );
}
