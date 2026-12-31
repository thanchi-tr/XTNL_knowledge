"use client";

/**
 * Brain › Goals. The main goal leads the page: where it stands, how far its practice is and what comes next. Then the
 * other goals, a new one, and the finished and put away ones folded at the bottom. With no goal under way, the form of a
 * goal in the user's own steps is the page.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createGoal, createOwnGoal } from "@/app/actions/goals";
import { milestoneNow, sessionOf } from "@/lib/goal-day";
import { goalHref, isReady, standingOf, type GoalView, type MainGoal, type MainGoalView } from "@/lib/goal-view";
import { comesNext, practiceLine, practisedShare, practisedWords } from "@/lib/goal-words";
import { Button } from "@/components/ui/Button";
import { Meter } from "@/components/ui/Meter";
import { useFocusNext } from "@/components/library/focus";
import { GoalForm } from "./GoalForm";
import { OWN_KEY, OwnGoalForm } from "./OwnGoalForm";
import { forgetTyped, writeTyped } from "./useTyped";

const PLAN_KEY = "xtnl:goal:new";

export function GoalsHome({
  goals,
  canPlan,
  main,
  elsewhere,
}: {
  goals: GoalView[];
  canPlan: boolean;
  /** Null when it didn't load: its goal then leads with what the list knows. */
  main: MainGoalView | null;
  /** There are goals of the other kind, added on a Tasks page and kept on Today. */
  elsewhere: boolean;
}) {
  const live = goals.filter((g) => !g.archived && !g.finished);
  const [open, setOpen] = useState(false);
  const focusNext = useFocusNext();
  const lead = live.find((g) => g.main) ?? null;
  const others = live.filter((g) => g !== lead);
  const figures = lead && main?.main?.id === lead.id ? main.main : null;
  const begin = live.length === 0;
  const adding = (
    <NewGoal
      canPlan={canPlan}
      // The new goal is in the list by now, until its page or Now comes.
      onSaved={() => setOpen(false)}
      onClose={
        begin
          ? undefined
          : () => {
              setOpen(false);
              focusNext("goal-new");
            }
      }
    />
  );
  return (
    <>
      {begin && adding}
      {lead && <Lead goal={lead} figures={figures} />}
      {others.length > 0 && (
        <section aria-labelledby="gl-live">
          <h2 className="gl-h" id="gl-live">
            {lead ? "Other goals" : "Your goals"}
          </h2>
          <Rows list={others} />
          {!lead && others.some(isReady) && <p className="gl-meta">None of these is in your day yet. Open one and tap Make it my main goal.</p>}
        </section>
      )}
      {!begin &&
        (open ? (
          adding
        ) : (
          <div className="gl-acts">
            <Button
              variant="secondary"
              icon="plus"
              data-focus="goal-new"
              onClick={() => {
                setOpen(true);
                focusNext("goal-own");
              }}
            >
              Add a goal
            </Button>
          </div>
        ))}
      <div className="gl-ends">
        <Folded label="finished" title="Finished" list={goals.filter((g) => !g.archived && g.finished)} />
        <Folded label="put away" title="Put away" list={goals.filter((g) => g.archived)} />
      </div>
      {elsewhere && (
        <p className="gl-meta">
          Goals you added on a Tasks page are on{" "}
          <Link href="/today" className="link">
            Today
          </Link>
          .
        </p>
      )}
    </>
  );
}

/** The main goal, large. */
function Lead({ goal, figures: f }: { goal: GoalView; figures: MainGoal | null }) {
  const m = milestoneNow(goal);
  const next = f && comesNext(f, m && sessionOf(goal, m).minutes);
  const share = f && practisedShare(f);
  const open = goalHref(goal.id);
  return (
    <section className="gl-main" aria-labelledby="gl-main">
      <div className="gl-part">
        <p className="gl-h">Your main goal</p>
        <h2 className="gl-big" id="gl-main">
          <Link href={open} prefetch={false}>
            {goal.goal}
          </Link>
        </h2>
        <p className="gl-text">{standingOf(goal)}</p>
      </div>
      {f?.milestone && (
        <div className="gl-part">
          {share !== null && <Meter value={share} label="Practised" valueText={practisedWords(f) ?? "Hours done"} />}
          <p className="gl-meta">{practiceLine(f)}</p>
        </div>
      )}
      {next && <p className="gl-text">{next.text}</p>}
      <div className="gl-acts">
        <Button variant="primary" size="lg" href={next?.link.href ?? open} prefetch={false}>
          {next?.link.label ?? "Open the goal"}
        </Button>
        {next && next.link.href !== open && (
          <Button variant="quiet" href={open} prefetch={false}>
            Open the goal
          </Button>
        )}
      </div>
    </section>
  );
}

/** A goal in the user's own steps, and where the app can plan, the way to have it planned: the goal typed so far goes along. */
function NewGoal({ canPlan, onSaved, onClose }: { canPlan: boolean; onSaved: () => void; onClose?: () => void }) {
  const router = useRouter();
  /** The goal to plan; null while it is written by hand. */
  const [plan, setPlan] = useState<string | null>(null);
  const focusNext = useFocusNext();
  // Straight after a server action a push can be lost to the refresh it brings.
  const go = (href: string) => {
    onSaved();
    setTimeout(() => router.push(href), 0);
  };
  return (
    <section aria-label="New goal">
      {/* Kept while the other form is open, so coming back finds it as it was. */}
      <div hidden={plan !== null}>
        <OwnGoalForm
          keep={OWN_KEY}
          large
          submitLabel="Start"
          onSubmit={async (d) => {
            const r = await createOwnGoal(d);
            if (!r.ok) return r.error;
            // In the day already: its practice is what stands on Now. With another main goal, its page offers to swap.
            go(r.value.main ? "/now" : goalHref(r.value.id));
            return null;
          }}
          onPlan={
            canPlan
              ? (goal) => {
                  if (goal) forgetTyped(PLAN_KEY, "goal");
                  setPlan(goal);
                  focusNext("goal-form");
                }
              : undefined
          }
          onCancel={onClose}
        />
      </div>
      {plan !== null && (
        <>
          <h2 className="gl-lead" style={{ marginBottom: 20 }}>
            Plan it for me
          </h2>
          <GoalForm
            initial={{ goal: plan }}
            keep={PLAN_KEY}
            submitLabel="Plan it"
            onSubmit={async (d) => {
              const r = await createGoal(d);
              if (!r.ok) return r.error;
              writeTyped(OWN_KEY, {}, {});
              go(`${goalHref(r.value.id)}?plan=1`);
              return null;
            }}
            onCancel={() => {
              setPlan(null);
              focusNext("goal-plan-it");
            }}
          />
        </>
      )}
    </section>
  );
}

function Rows({ list }: { list: GoalView[] }) {
  return (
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
}

/** "2 finished", and the goals once it is tapped. */
function Folded({ label, title, list }: { label: string; title: string; list: GoalView[] }) {
  const [open, setOpen] = useState(false);
  const focusNext = useFocusNext();
  if (list.length === 0) return null;
  return open ? (
    <section>
      <h2 className="gl-h" tabIndex={-1} data-focus={`goal-${title}`}>
        {title}
      </h2>
      <Rows list={list} />
    </section>
  ) : (
    <Button
      variant="quiet"
      onClick={() => {
        setOpen(true);
        focusNext(`goal-${title}`);
      }}
    >
      {list.length} {label}
    </Button>
  );
}
