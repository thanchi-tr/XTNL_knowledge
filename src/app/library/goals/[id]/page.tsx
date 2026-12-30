import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/goals/goals.css";
import { GOALS_NOT_READY, loadGoal } from "@/lib/goal-plan-server";
import { loadGoalDay, mainGoalName } from "@/lib/goal-day-server";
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
  return (
    <div className="page gl-page">
      {read.state === "ready" ? <GoalPage key={read.goal.id} goal={read.goal} usd={read.usd} day={day} main={main} /> : <p className="gl-text">{read.state === "missing" ? GOALS_NOT_READY : "This goal didn't load. Reload to try again."}</p>}
    </div>
  );
}
