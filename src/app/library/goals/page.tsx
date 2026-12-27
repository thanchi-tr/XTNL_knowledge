import type { Metadata } from "next";
import "@/components/goals/goals.css";
import { hasGeminiKey } from "@/lib/gemini";
import { GOALS_NOT_READY, loadGoals } from "@/lib/goal-plan-server";
import { getCurrentUserId } from "@/lib/user";
import { GoalsHome } from "@/components/goals/GoalsHome";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Goals" };

/** Brain › Goals: type a goal, get milestones and cards (goal-plan.ts). A read only. */
export default async function GoalsPage() {
  const read = await loadGoals(getCurrentUserId());
  return (
    <div className="page gl-page">
      {read.state === "ready" ? <GoalsHome goals={read.goals} canPlan={hasGeminiKey()} /> : <p className="gl-text">{read.state === "missing" ? GOALS_NOT_READY : "Your goals didn't load. Reload to try again."}</p>}
    </div>
  );
}
