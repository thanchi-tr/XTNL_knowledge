"use client";

/** Brain › Goals: a new goal, and every goal with where it stands. */
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createGoal } from "@/app/actions/goals";
import { goalHref, isRunning, type GoalView } from "@/lib/goal-view";
import { Button } from "@/components/ui/Button";
import { GoalForm } from "./GoalForm";

/** "Milestone 2 of 6: Sustain a steady pace". */
export function standingOf(g: GoalView): string {
  if (g.archived) return "Put away";
  if (g.finished) return "Done";
  if (isRunning(g.phase)) return g.error ? "Stopped while planning" : g.busy || g.size ? "Being planned" : "Open it to plan it";
  if (g.phase === "ASK") return "Needs an answer from you";
  if (g.phase === "CONFIRM") return "Check the outline to start";
  if (g.nextStage !== null) return `Stage ${g.nextStage + 1} of ${g.stages.length} is ready to plan`;
  const si = g.stages.findIndex((s) => s.state === "now");
  const ms = g.stages[si]?.milestones ?? [];
  const mi = ms.findIndex((m) => m.state === "now");
  if (mi < 0) return "";
  return `${g.stages.length > 1 ? `Stage ${si + 1} of ${g.stages.length}, milestone` : "Milestone"} ${mi + 1} of ${ms.length}: ${ms[mi].name}`;
}

export function GoalsHome({ goals, canPlan }: { goals: GoalView[]; canPlan: boolean }) {
  const router = useRouter();
  const [opening, startOpening] = useTransition();
  const [open, setOpen] = useState(goals.every((g) => g.archived));
  const [away, setAway] = useState(false);
  const live = goals.filter((g) => !g.archived);
  const archived = goals.filter((g) => g.archived);
  const rows = (list: GoalView[]) => (
    <ul className="gl-list">
      {list.map((g) => (
        <li key={g.id}>
          <Link className="gl-row" href={goalHref(g.id)} prefetch={false}>
            <b>{g.goal}</b>
            <span className="gl-meta">{standingOf(g)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {!canPlan ? (
        <p className="gl-text">Planning a goal needs Gemini, and this server has no key for it.</p>
      ) : open ? (
        <section aria-labelledby="gl-new">
          <h2 className="gl-lead" id="gl-new">
            New goal
          </h2>
          <p className="gl-text" style={{ margin: "6px 0 20px" }}>
            You get milestones of equal length, each built on the one before, with cards for every topic.
          </p>
          <GoalForm
            submitLabel="Plan it"
            busy={opening}
            onSubmit={async (d) => {
              const r = await createGoal(d);
              if (!r.ok) return r.error;
              startOpening(() => router.push(goalHref(r.value.id)));
              return null;
            }}
            onCancel={live.length > 0 ? () => setOpen(false) : undefined}
          />
        </section>
      ) : (
        <Button variant="primary" size="lg" icon="plus" onClick={() => setOpen(true)}>
          New goal
        </Button>
      )}
      {live.length > 0 && (
        <section aria-labelledby="gl-live">
          <h2 className="gl-h" id="gl-live">
            Your goals
          </h2>
          {rows(live)}
        </section>
      )}
      {archived.length > 0 && (
        <section>
          {away ? (
            <>
              <h2 className="gl-h">Put away</h2>
              {rows(archived)}
            </>
          ) : (
            <Button variant="quiet" onClick={() => setAway(true)}>
              {archived.length} put away
            </Button>
          )}
        </section>
      )}
    </>
  );
}
