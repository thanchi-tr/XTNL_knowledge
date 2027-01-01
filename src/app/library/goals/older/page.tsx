import type { Metadata } from "next";
import "@/components/goals/goals.css";
import { after } from "next/server";
import { hasGeminiKey } from "@/lib/gemini";
import { loadMainGoal, syncGoalDaySafely } from "@/lib/goal-day-server";
import { GOALS_NOT_READY, loadGoals } from "@/lib/goal-plan-server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { PERSONAL_BOARD } from "@/lib/work-boards";
import { GoalsHome } from "@/components/goals/GoalsHome";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Earlier goals" };

/** An open goal of the board's own kind, added on a Tasks page: it is on Today, not in this list. A roadmap's milestones are not that. */
const boardGoal = (userId: string): Promise<boolean> =>
  prisma.taskTemplate
    .findFirst({ where: { userId, ...PERSONAL_BOARD, kind: "GOAL", archivedAt: null, completedAt: null, closedScore: null, OR: [{ krMetric: null }, { krMetric: { not: "ROADMAP" } }] }, select: { id: true } })
    .then((g) => g !== null, () => false);

/** Goals from before the year plan (/library/goals): each keeps its page, its milestones and its cards. */
export default async function OlderGoalsPage() {
  const userId = getCurrentUserId();
  const [read, main, elsewhere] = await Promise.all([loadGoals(userId), loadMainGoal(userId), boardGoal(userId)]);
  // The test was earned by the last card learned in a review, where no goal task was ticked: it goes on Today now.
  if (main?.main?.testOwed) after(() => syncGoalDaySafely(userId, { restore: false }));
  return (
    <div className="page gl-page">
      {read.state === "ready" ? <GoalsHome goals={read.goals} canPlan={hasGeminiKey()} main={main} elsewhere={elsewhere} /> : <p className="gl-text">{read.state === "missing" ? GOALS_NOT_READY : "Your goals didn't load. Reload to try again."}</p>}
    </div>
  );
}
