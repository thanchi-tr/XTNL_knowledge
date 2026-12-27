"use client";

/** The goal in the user's words: what, what they already know, hours a week, and a deadline if there is one. */
import { useId, useState, type FormEvent } from "react";
import { GOAL_MAX, HOURS_MAX, LEVEL_MAX, WEEKS_MAX } from "@/lib/goal-view";
import { Button } from "@/components/ui/Button";

export interface GoalDraft {
  goal: string;
  level: string;
  hoursPerWeek: string;
  weeks: string;
}

export function GoalForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  busy = false,
}: {
  initial?: Partial<GoalDraft>;
  submitLabel: string;
  /** Null when it was saved; otherwise what to say. */
  onSubmit: (d: GoalDraft) => Promise<string | null>;
  onCancel?: () => void;
  /** Saved, and the next page is on its way. */
  busy?: boolean;
}) {
  const id = useId();
  const [d, setD] = useState<GoalDraft>({ goal: "", level: "", hoursPerWeek: "5", weeks: "", ...initial });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof GoalDraft) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || busy) return;
    setSaving(true);
    setError(null);
    const said = await onSubmit(d).catch(() => "Couldn't save that. Try again.");
    setSaving(false);
    setError(said);
  }

  return (
    <form className="gl-form" onSubmit={(e) => void submit(e)} noValidate>
      <div className="gl-field">
        <label className="gl-label" htmlFor={`${id}-g`}>
          What do you want to be able to do?
        </label>
        <textarea id={`${id}-g`} className="input" rows={2} maxLength={GOAL_MAX} value={d.goal} onChange={set("goal")} placeholder="Run 10 km without stopping" />
      </div>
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
      <div className="gl-acts">
        <Button type="submit" variant="primary" size="lg" disabled={saving || busy || d.goal.trim().length < 3}>
          {saving || busy ? "Saving" : submitLabel}
        </Button>
        {onCancel && (
          <Button variant="quiet" onClick={onCancel} disabled={saving || busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
