"use client";

/**
 * A goal in the user's own words and steps, started at once: what, the steps to it, what is done each time, how long and
 * how often (goal-own.ts reads it). Only the first is asked for; the rest is optional or already picked, and on a new goal
 * folded into a row each until it is tapped. What is typed is kept on this device under `keep` (useTyped.ts) until it is
 * saved or cancelled. The opening screen asks for a goal with the same choices (now/GoalStart.tsx).
 */
import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { OwnGoalInput } from "@/app/actions/goals";
import { cleanOwn, goalAfter, OWN_MINUTES, OWN_MINUTES_DEFAULT, OWN_RHYTHMS, ownRhythmOf, PRACTICE_MAX, STEP_MAX, STEPS_MAX } from "@/lib/goal-own";
import { GOAL_MAX, rhythmWords, type OwnPlan } from "@/lib/goal-view";
import { needsPeople } from "@/lib/mind-support";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useTyped, type Typed } from "./useTyped";

/** What is typed about a new goal is one draft, on the goals page and on the opening screen. */
export const OWN_KEY = "xtnl:goal:own";
export const OWN_START: Typed = { goal: "", steps: "", practice: "", minutes: String(OWN_MINUTES_DEFAULT), often: "" };
export const GOAL_QUESTION = "What do you want to be able to do?";
/** How many steps are written, whatever stands between them. */
/** Where the draft keeps what Now's goal question left out of a goal (now/GoalStart.tsx). */
export const outKey = (k: "steps" | "practice"): string => `${k}Out`;
export const stepsWritten = (steps: string): number => steps.split("\n").filter((s) => s.trim()).length;

export function OwnGoalForm({
  initial,
  keep,
  large = false,
  submitLabel = "Start today",
  stepsHint,
  onSubmit,
  onPlan,
  onCancel,
}: {
  /** What the goal says already: then every part is open, as there is something to change. */
  initial?: Partial<OwnGoalInput>;
  /** The storage key of what is typed here. */
  keep: string;
  /** The question is the page's own title. */
  large?: boolean;
  submitLabel?: string;
  /** Said under the steps. */
  stepsHint?: string;
  /** Null when it was saved; otherwise what to say. */
  onSubmit: (d: OwnGoalInput) => Promise<string | null>;
  /** The other way, with the goal as it stands in the box. Absent: there is none. */
  onPlan?: (goal: string) => void;
  onCancel?: () => void;
}) {
  const id = useId();
  const typed = useTyped(keep, { ...OWN_START, ...initial });
  const d: OwnGoalInput = { goal: typed.v.goal ?? "", steps: typed.v.steps ?? "", practice: typed.v.practice ?? "", minutes: typed.v.minutes ?? "", often: typed.v.often ?? "" };
  // Until one is picked, how often follows what is typed.
  const usual = ownRhythmOf(d.goal, d.practice);
  const often = d.often || usual;
  const heavy = useMemo(() => needsPeople([d.goal, d.steps, d.practice].join("\n")), [d.goal, d.steps, d.practice]);
  const after = heavy ? null : goalAfter(d.goal, d.steps);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folds = initial === undefined;
  const [paceOpen, setPaceOpen] = useState(false);
  /** Null until it is tapped: then steps that came back with the draft are in sight by themselves. */
  const [stepsOpen, setStepsOpen] = useState<boolean | null>(null);
  const written = stepsWritten(d.steps);
  const stepsShown = !folds || (stepsOpen ?? (written > 0 || d.practice.trim() !== ""));
  // The second of two quick taps comes before the button is drawn as busy. Saved, it stays on: the page is leaving.
  const sent = useRef(false);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const set = (k: keyof OwnGoalInput) => (e: { target: { value: string } }) => {
    typed.set(k, e.target.value);
    // Emptied, they stay open under the hand that is typing.
    if (k !== "goal") setStepsOpen(true);
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sent.current || heavy) return;
    const read = cleanOwn(d);
    if (!read.ok) {
      setError(read.error);
      if (d.goal.trim().length < 3) box.current?.focus();
      // What it is about may be folded away.
      else if (written > 0 || d.practice.trim()) setStepsOpen(true);
      return;
    }
    sent.current = true;
    setSaving(true);
    setError(null);
    const said = await onSubmit(d).catch(() => "Couldn't reach the server. What you typed is still here. Try again.");
    if (said === null) {
      typed.clear();
      return;
    }
    sent.current = false;
    setSaving(false);
    setError(said);
  }

  const steps = (
    <>
      <div className="gl-field">
        <label className="gl-label" htmlFor={`${id}-s`}>
          Steps, one on each line <span>Optional</span>
        </label>
        <textarea id={`${id}-s`} className="input" rows={3} maxLength={STEPS_MAX * (STEP_MAX + 1)} value={d.steps} onChange={set("steps")} placeholder={"Run 1 km\nRun 3 km"} aria-describedby={`${after ? `${id}-a ` : ""}${stepsHint ? `${id}-h` : ""}`.trim() || undefined} />
        {after && (
          <p className="gl-meta" id={`${id}-a`}>
            Then the goal itself: {after}
          </p>
        )}
        {stepsHint && (
          <p className="gl-meta" id={`${id}-h`}>
            {stepsHint}
          </p>
        )}
      </div>
      <div className="gl-field">
        <label className="gl-label" htmlFor={`${id}-p`}>
          What will you do each time? <span>Optional</span>
        </label>
        <textarea id={`${id}-p`} className="input" rows={2} maxLength={PRACTICE_MAX} value={d.practice} onChange={set("practice")} placeholder="Run slowly, walk when I need to" />
      </div>
    </>
  );
  const pace = <Pace id={id} minutes={d.minutes} often={often} rest={!d.often && usual === "EVERY:2"} onMinutes={(v) => typed.set("minutes", v)} onOften={(v) => typed.set("often", v)} />;
  const question = (
    <label className={large ? undefined : "gl-label"} htmlFor={`${id}-g`}>
      {GOAL_QUESTION}
    </label>
  );
  return (
    <form className="gl-form" onSubmit={(e) => void submit(e)} noValidate tabIndex={-1} data-focus="goal-own" aria-label="Your goal, in your own steps">
      {typed.back && (
        <p className="gl-meta" role="status">
          What you typed before is back. It isn&apos;t saved yet.
        </p>
      )}
      <div className="gl-field" style={large ? { gap: 16 } : undefined}>
        {large ? <h2 className="gl-lead gl-ask">{question}</h2> : question}
        <textarea ref={box} id={`${id}-g`} className="input" rows={2} maxLength={GOAL_MAX} value={d.goal} onChange={set("goal")} placeholder="Run 5 km without stopping" />
      </div>
      {heavy && <People />}
      {(["steps", "practice"] as const).map((k) => {
        const left = typed.v[outKey(k)] ?? "";
        if (left === "" || d[k].trim() !== "") return null;
        return (
          <p key={k} className="gl-meta">
            {k === "steps" ? "Your steps were left out." : "What you do each time was left out."}{" "}
            <Button
              variant="quiet"
              onClick={() => {
                typed.set(k, left);
                typed.set(outKey(k), "");
              }}
            >
              Put back
            </Button>
          </p>
        );
      })}
      {folds ? (
        <div className="gl-folds">
          <Fold name={paceLine(d.minutes, often)} act="Change" open={paceOpen} onOpen={setPaceOpen}>
            {pace}
          </Fold>
          <Fold name={written > 0 ? `${written} ${written === 1 ? "step" : "steps"}` : d.practice.trim() ? "What you do each time" : "Add steps"} act={written > 0 || d.practice.trim() ? "Change" : undefined} open={stepsShown} onOpen={setStepsOpen}>
            {steps}
          </Fold>
        </div>
      ) : (
        <>
          {steps}
          {pace}
        </>
      )}
      {error && (
        <p className="gl-err" role="alert">
          {error}
        </p>
      )}
      {heavy && <p className="gl-meta">{PEOPLE_KEPT}</p>}
      <div className="gl-acts">
        {!heavy && (
          <Button type="submit" variant="primary" size="lg" disabled={saving}>
            {saving ? "Saving" : submitLabel}
          </Button>
        )}
        {onCancel && (
          <Button
            variant="quiet"
            disabled={saving}
            onClick={() => {
              typed.clear();
              onCancel();
            }}
          >
            Cancel
          </Button>
        )}
      </div>
      {onPlan && !heavy && (
        <div className="gl-part">
          <div className="gl-acts" style={{ marginLeft: -12 }}>
            <Button variant="quiet" disabled={saving} data-focus="goal-plan-it" onClick={() => onPlan(d.goal.trim())}>
              Plan it for me
            </Button>
          </div>
          <p className="gl-meta">Takes a few minutes. You check it before it starts.</p>
        </div>
      )}
    </form>
  );
}

/** "20 min, every day", for what is picked now. */
export const paceLine = (minutes: string, often: string): string => rhythmWords({ minutes: Number(minutes) || OWN_MINUTES_DEFAULT, recurrence: often as OwnPlan["recurrence"] }).replace(" min ", " min, ");

/** How long each time and how often. `rest`: nobody picked every other day, the goal is the body's. */
export function Pace({ id, minutes, often, rest, onMinutes, onOften }: { id: string; minutes: string; often: string; rest: boolean; onMinutes: (v: string) => void; onOften: (v: string) => void }) {
  return (
    <>
      <Chips label="How long each time" name={`${id}-m`} value={minutes} options={OWN_MINUTES.map((m) => ({ value: String(m), label: `${m} min` }))} onPick={onMinutes} />
      <Chips label="How often" name={`${id}-o`} value={often} options={OWN_RHYTHMS} onPick={onOften}>
        {rest && <p className="gl-meta">Your body needs a day between.</p>}
      </Chips>
    </>
  );
}

/** A part of the form behind one row: what it holds now, and what a tap does. The row stays, with the focus on it. */
export function Fold({ name, act, open, onOpen, children }: { name: string; act?: string; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <button type="button" className="gl-turn" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => onOpen(!open)}>
        <span>{name}</span>
        {(open || act) && <span>{open ? "Close" : act}</span>}
      </button>
      {open && (
        <div className="gl-inside" id={id}>
          {children}
        </div>
      )}
    </div>
  );
}

/** One of a few: real radio buttons, so the arrow keys move between them and a screen reader says which is on. */
function Chips({ label, name, value, options, onPick, children }: { label: string; name: string; value: string; options: readonly { value: string; label: string }[]; onPick: (v: string) => void; children?: ReactNode }) {
  return (
    <div className="gl-field" role="radiogroup" aria-labelledby={`${name}-h`}>
      <p className="gl-label" id={`${name}-h`}>
        {label}
      </p>
      <div className="gl-opts">
        {options.map((o) => (
          <label key={o.value} className="gl-chip">
            <input type="radio" className="sr-only" name={name} value={o.value} checked={o.value === value} onChange={() => onPick(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      {children}
    </div>
  );
}
