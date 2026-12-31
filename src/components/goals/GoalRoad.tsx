"use client";

/**
 * The road to a goal, drawn: one stop for each step or milestone on a line, and the goal itself at the end under a flag.
 *   done      filled, with a check
 *   now       a ring that fills with its own progress
 *   to come   small and quiet
 * More than seven stops fold the far ones behind "Show all". Everything the drawing says is also in the text of its stop.
 * `inside` is what a stop opens to; a stop without it is only read.
 *
 *   <GoalRoad stops={…} goal="Run 5 km" share={0.4}/>       the goal's own page (its styles: goals.css)
 *   <ShortRoad goal={main}/>                                three stops, for a page that only names the goal (You)
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import type { MainGoal, MilestoneState } from "@/lib/goal-view";
import { practisedShare } from "@/lib/goal-words";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";

export interface RoadStop {
  key: string;
  name: string;
  state: MilestoneState;
  /** Under the name: its state in words, how long it takes. */
  under?: string;
  inside?: ReactNode;
  /** The stage it is in, said once above the first stop of it that shows. */
  stage?: { title: string; under?: string };
}

export interface RoadProps {
  stops: readonly RoadStop[];
  /** The goal in the user's own words, at the end; null when the road goes on past what is shown. */
  goal: string | null;
  /** The last stop is the goal (a goal in the user's own steps), so it is not said twice. */
  lastIsGoal?: boolean;
  /** What stands under the goal. */
  goalUnder?: string;
  /** How far the stop under way is, 0 to 1. */
  share?: number;
  /** The id of its heading. */
  labelledBy?: string;
  /** Its name when no heading has it. */
  label?: string;
}

/** Longer than this, the far stops fold. */
export const ROAD_MAX = 7;
const NEAR = 2;

export interface RoadPart {
  from: number;
  to: number;
  /** Folded away: a line says how many there are. */
  folded: boolean;
}
/** The stops of `n` that show with the one at `at` under way: it and two on each side, five in all. One alone is never folded away. `max`: how many show whole. */
export function roadParts(n: number, at: number, all = false, max = ROAD_MAX): RoadPart[] {
  if (all || n <= max) return n > 0 ? [{ from: 0, to: n - 1, folded: false }] : [];
  let from = Math.max(0, Math.min(at - NEAR, n - 1 - 2 * NEAR));
  let to = Math.min(n - 1, from + 2 * NEAR);
  if (from === 1) from = 0;
  if (to === n - 2) to = n - 1;
  return [...(from > 0 ? [{ from: 0, to: from - 1, folded: true }] : []), { from, to, folded: false }, ...(to < n - 1 ? [{ from: to + 1, to: n - 1, folded: true }] : [])];
}

/** The stop before the one under way, that one, and the next; the goal itself when nothing is left between. The next stage's milestones are planned when it is reached: until then the stage is the next stop. */
export function shortRoad(g: MainGoal): RoadProps {
  const at = g.milestone;
  const near = g.near;
  const stop = (name: string | null | undefined, state: MilestoneState): RoadStop[] => (name ? [{ key: state, name, state, under: state === "now" ? "You are here" : state === "done" ? "Done" : "Next" }] : []);
  const more = !near?.after && g.stage.n < g.stage.of;
  const stops = [...stop(near?.before, "done"), ...stop(at?.name, "now"), ...stop(more ? `Stage ${g.stage.n + 1}` : near?.after, "later")];
  const end = !near?.after && !more;
  return { stops, goal: end ? g.goal : null, lastIsGoal: Boolean(end && g.own), share: practisedShare(g) ?? 0, label: "Where you are on the road" };
}

/** shortRoad for a server page: it can't call a function of this file (client-calls-check). */
export const ShortRoad = ({ goal }: { goal: MainGoal }) => <GoalRoad {...shortRoad(goal)} />;

export function GoalRoad({ stops, goal, lastIsGoal = false, goalUnder, share = 0, labelledBy, label }: RoadProps) {
  const [all, setAll] = useState(false);
  const flagged = goal !== null && lastIsGoal ? stops[stops.length - 1] : undefined;
  const list = flagged ? stops.slice(0, -1) : stops;
  const now = list.findIndex((s) => s.state === "now");
  const at = now >= 0 ? now : list.filter((s) => s.state === "done").length;
  const long = stops.length > ROAD_MAX;
  // A long road whose last stop is the goal has one stop fewer to fold: seven of them still do.
  const parts = roadParts(list.length, at, all || !long, flagged ? ROAD_MAX - 1 : ROAD_MAX);
  const reached = stops.length > 0 && stops.every((s) => s.state === "done");
  let stage: string | undefined;
  return (
    <>
      <ol className="gl-road" aria-labelledby={labelledBy} aria-label={labelledBy ? undefined : label}>
        {parts.flatMap((p) =>
          p.folded
            ? [
                <li key={`f${p.from}`} className="gl-stop gl-far" data-s={list[p.to].state === "done" ? "done" : "later"}>
                  <span className="gl-node" aria-hidden="true" />
                  <p className="gl-meta">{p.to < at ? `${p.to - p.from + 1} before, done` : `${p.to - p.from + 1} more to come`}</p>
                </li>,
              ]
            : list.slice(p.from, p.to + 1).map((s) => {
                const head = s.stage && s.stage.title !== stage ? s.stage : null;
                stage = s.stage?.title;
                return <Stop key={s.key} s={s} head={head} share={share} />;
              })
        )}
        {goal !== null && <Stop s={{ key: "goal", state: reached ? "done" : flagged ? flagged.state : "later", under: goalUnder, ...(flagged ? { under: flagged.under, inside: flagged.inside } : {}), name: goal }} head={null} share={share} flag />}
      </ol>
      {long && (
        <Button variant="quiet" className="gl-all" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${stops.length}`}
        </Button>
      )}
    </>
  );
}

function Stop({ s, head, share, flag = false }: { s: RoadStop; head: RoadStop["stage"] | null; share: number; flag?: boolean }) {
  const text = (
    <span className="gl-said">
      <span className="gl-t">{s.name}</span>
      {s.under && <span className="gl-meta">{s.under}</span>}
    </span>
  );
  return (
    <li className={flag ? "gl-stop gl-flag" : "gl-stop"} data-s={s.state} aria-current={s.state === "now" ? "step" : undefined}>
      {head && (
        <div className="gl-head">
          <p className="gl-h">{head.title}</p>
          {head.under && <p className="gl-meta">{head.under}</p>}
        </div>
      )}
      <span className="gl-node" aria-hidden="true" style={s.state === "now" ? ({ "--v": Math.max(0, Math.min(1, share)) } as CSSProperties) : undefined}>
        {flag ? <Icon name="flag" /> : s.state === "done" ? <Icon name="check" /> : null}
      </span>
      {s.inside ? (
        <details className="gl-fold">
          <summary>
            {text}
            <Icon name="chev" />
          </summary>
          <div className="gl-in">{s.inside}</div>
        </details>
      ) : (
        <div className="gl-plain">{text}</div>
      )}
    </li>
  );
}
