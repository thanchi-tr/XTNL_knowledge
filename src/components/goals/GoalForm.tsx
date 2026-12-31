"use client";

/**
 * The goal in the user's words: what, what they already know, hours a week, and a deadline if there is one. What is typed
 * is kept on this device under `keep` (useTyped.ts) until it is saved or cancelled.
 */
import { useId, useMemo, useState, type FormEvent } from "react";
import { GOAL_MAX, HOURS_MAX, LEVEL_MAX, WEEKS_MAX } from "@/lib/goal-view";
import { needsPeople } from "@/lib/mind-support";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useTyped } from "./useTyped";

export interface GoalDraft {
  goal: string;
  level: string;
  hoursPerWeek: string;
  weeks: string;
}

export function GoalForm({
  initial,
  keep,
  submitLabel,
  onSubmit,
  onCancel,
  busy = false,
}: {
  initial?: Partial<GoalDraft>;
  /** The storage key of what is typed here. */
  keep: string;
  submitLabel: string;
  /** Null when it was saved; otherwise what to say. */
  onSubmit: (d: GoalDraft) => Promise<string | null>;
  onCancel?: () => void;
  /** Saved, and the next page is on its way. */
  busy?: boolean;
}) {
  const id = useId();
  const typed = useTyped(keep, { goal: "", level: "", hoursPerWeek: "5", weeks: "", ...initial });
  const d: GoalDraft = { goal: typed.v.goal ?? "", level: typed.v.level ?? "", hoursPerWeek: typed.v.hoursPerWeek ?? "", weeks: typed.v.weeks ?? "" };
  const heavy = useMemo(() => needsPeople(`${d.goal}\n${d.level}`), [d.goal, d.level]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof GoalDraft) => (e: { target: { value: string } }) => typed.set(k, e.target.value);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || busy || heavy) return;
    setSaving(true);
    setError(null);
    const said = await onSubmit(d).catch(() => "Couldn't reach the server. What you typed is still here. Try again.");
    if (said === null) typed.clear();
    setSaving(false);
    setError(said);
  }

  return (
    <form className="gl-form" onSubmit={(e) => void submit(e)} noValidate tabIndex={-1} data-focus="goal-form" aria-label="Your goal">
      {typed.back && (
        <p className="gl-meta" role="status">
          What you typed before is back. It isn&apos;t saved yet.
        </p>
      )}
      <div className="gl-field">
        <label className="gl-label" htmlFor={`${id}-g`}>
          What do you want to be able to do?
        </label>
        <textarea id={`${id}-g`} className="input" rows={2} maxLength={GOAL_MAX} value={d.goal} onChange={set("goal")} placeholder="Run 10 km without stopping" />
      </div>
      {heavy && <People />}
      <div className="gl-field">
        <label className="gl-label" htmlFor={`${id}-l`}>
          What do you already know? <span>Optional</span>
        </label>
        <textarea id={`${id}-l`} className="input" rows={2} maxLength={LEVEL_MAX} value={d.level} onChange={set("level")} placeholder="I can jog for 5 minutes" />
      </div>
      <div className="gl-two">
        <div className="gl-field">
          <label className="gl-label" htmlFor={`${id}-h`}>
            Hours a week
          </label>
          <input id={`${id}-h`} className="input" type="number" inputMode="numeric" min={1} max={HOURS_MAX} value={d.hoursPerWeek} onChange={set("hoursPerWeek")} />
        </div>
        <div className="gl-field">
          <label className="gl-label" htmlFor={`${id}-w`}>
            Weeks you have <span>Optional</span>
          </label>
          <input id={`${id}-w`} className="input" type="number" inputMode="numeric" min={1} max={WEEKS_MAX} value={d.weeks} onChange={set("weeks")} />
        </div>
      </div>
      {error && (
        <p className="gl-err" role="alert">
          {error}
        </p>
      )}
      {heavy && <p className="gl-meta">{PEOPLE_KEPT}</p>}
      <div className="gl-acts">
        {!heavy && (
          <Button type="submit" variant="primary" size="lg" disabled={saving || busy || d.goal.trim().length < 3}>
            {saving || busy ? "Saving" : submitLabel}
          </Button>
        )}
        {onCancel && (
          <Button variant="quiet" onClick={() => {
              typed.clear();
              onCancel();
            }} disabled={saving || busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
