"use client";

/**
 * A goal in the user's own words and steps, started at once: what, the steps to it, what is done each time, how long and
 * how often (goal-own.ts reads it). Only the first is asked for; the rest is optional or already picked. What is typed is
 * kept on this device under `keep` (useTyped.ts) until it is saved or cancelled.
 */
import { useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { OwnGoalInput } from "@/app/actions/goals";
import { cleanOwn, goalAfter, OWN_MINUTES, OWN_MINUTES_DEFAULT, OWN_RHYTHMS, ownRhythmOf, PRACTICE_MAX, STEP_MAX, STEPS_MAX } from "@/lib/goal-own";
import { GOAL_MAX } from "@/lib/goal-view";
import { needsPeople } from "@/lib/mind-support";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useTyped } from "./useTyped";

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
  /** What the goal says already. */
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
  const typed = useTyped(keep, { goal: "", steps: "", practice: "", minutes: String(OWN_MINUTES_DEFAULT), often: "", ...initial });
  const d: OwnGoalInput = { goal: typed.v.goal ?? "", steps: typed.v.steps ?? "", practice: typed.v.practice ?? "", minutes: typed.v.minutes ?? "", often: typed.v.often ?? "" };
  // Until one is picked, how often follows what is typed.
  const usual = ownRhythmOf(d.goal, d.practice);
  const often = d.often || usual;
  const heavy = useMemo(() => needsPeople([d.goal, d.steps, d.practice].join("\n")), [d.goal, d.steps, d.practice]);
  const after = heavy ? null : goalAfter(d.goal, d.steps);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The second of two quick taps comes before the button is drawn as busy. Saved, it stays on: the page is leaving.
  const sent = useRef(false);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const set = (k: keyof OwnGoalInput) => (e: { target: { value: string } }) => typed.set(k, e.target.value);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sent.current || heavy) return;
    const read = cleanOwn(d);
    if (!read.ok) {
      setError(read.error);
      if (d.goal.trim().length < 3) box.current?.focus();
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

  const question = (
    <label className={large ? undefined : "gl-label"} htmlFor={`${id}-g`}>
      What do you want to be able to do?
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
        {large ? <h2 className="gl-lead">{question}</h2> : question}
        <textarea ref={box} id={`${id}-g`} className="input" rows={2} maxLength={GOAL_MAX} value={d.goal} onChange={set("goal")} placeholder="Run 5 km without stopping" />
      </div>
      {heavy && <People />}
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
      <Chips label="How long each time" name={`${id}-m`} value={d.minutes} options={OWN_MINUTES.map((m) => ({ value: String(m), label: `${m} min` }))} onPick={(v) => typed.set("minutes", v)} />
      <Chips label="How often" name={`${id}-o`} value={often} options={OWN_RHYTHMS} onPick={(v) => typed.set("often", v)}>
        {!d.often && usual === "EVERY:2" && <p className="gl-meta">Your body needs a day between.</p>}
      </Chips>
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
