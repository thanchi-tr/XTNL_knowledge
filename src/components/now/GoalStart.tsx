"use client";

/**
 * The question an account with no goal starts with: one field, how it is practised (picked already, one tap to change) and
 * the button that puts it in the day. The draft is the goals page's own (OwnGoalForm.tsx), so what is typed here is there
 * too, and what is written there (steps, and what is done each time) is saved from here, in sight and with a way to leave it out. Saved, this screen goes and the first practice takes its place.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import type { OwnGoalInput } from "@/app/actions/goals";
import { cleanOwn, ownRhythmOf } from "@/lib/goal-own";
import { GOALS_PATH, GOAL_MAX } from "@/lib/goal-view";
import { HARD_WAIT_MS } from "@/lib/hard-day";
import { needsPeople } from "@/lib/mind-support";
import { Fold, GOAL_QUESTION, OWN_KEY, OWN_START, Pace, outKey, paceLine, stepsWritten } from "@/components/goals/OwnGoalForm";
import { useTyped } from "@/components/goals/useTyped";

export const EMPTY_GOAL = "Write your goal first.";

export interface GoalStartProps {
  /** Null when it was saved; otherwise what to say. */
  onStart: (goal: OwnGoalInput) => Promise<string | null>;
  /** What is typed asks for people to talk to: the day is a quiet one. */
  onHard: () => void;
  /** The people to talk to. */
  people: ReactNode;
}

export function GoalStart({ onStart, onHard, people }: GoalStartProps) {
  const id = useId();
  const typed = useTyped(OWN_KEY, OWN_START);
  const d: OwnGoalInput = { goal: typed.v.goal ?? "", steps: typed.v.steps ?? "", practice: typed.v.practice ?? "", minutes: typed.v.minutes ?? "", often: typed.v.often ?? "" };
  const usual = ownRhythmOf(d.goal, d.practice);
  const often = d.often || usual;
  const steps = stepsWritten(d.steps);
  const heavy = needsPeople([d.goal, d.steps, d.practice].join("\n"));
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The second of two quick taps comes before the button is drawn as busy. Saved, it stays on: the screen is leaving.
  const sent = useRef(false);
  const field = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!heavy) return;
    const t = window.setTimeout(onHard, HARD_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [heavy, onHard]);

  // What was sent is what is saved.
  const pick = (k: "minutes" | "often", v: string) => {
    if (!sent.current) typed.set(k, v);
  };

  /** What was left out of this goal is kept in the same draft (OwnGoalForm shows it too), for one tap to put it back. */
  const out = { steps: typed.v[outKey("steps")] ?? "", practice: typed.v[outKey("practice")] ?? "" };
  const along = (k: "steps" | "practice", says: string, what: string) => {
    const on = d[k].trim() !== "";
    if (!on && !out[k]) return null;
    return (
      <p className="nw-note nw-with">
        <span>{on ? says : "Left out"}</span>
        <button
          type="button"
          className="nw-text"
          aria-label={`${on ? "Leave out" : "Put back"} ${what}`}
          onClick={() => {
            if (sent.current) return;
            typed.set(outKey(k), on ? d[k] : "");
            typed.set(k, on ? "" : out[k]);
          }}
        >
          {on ? "Leave out" : "Put back"}
        </button>
      </p>
    );
  };

  async function start(e: FormEvent) {
    e.preventDefault();
    if (sent.current || heavy) return;
    const read = cleanOwn(d);
    if (!read.ok) {
      setError(d.goal.trim() ? read.error : EMPTY_GOAL);
      field.current?.focus();
      return;
    }
    sent.current = true;
    setSaving(true);
    setError(null);
    const said = await onStart({ ...d, often }).catch(() => "Couldn't save that. Try again.");
    if (said === null) {
      typed.clear();
      return;
    }
    sent.current = false;
    setSaving(false);
    setError(said);
  }

  return (
    <form className="nw-ask" onSubmit={(e) => void start(e)} noValidate>
      <h1>
        <label htmlFor={`${id}-g`}>{GOAL_QUESTION}</label>
      </h1>
      <input
        ref={field}
        id={`${id}-g`}
        className="nw-goal"
        type="text"
        maxLength={GOAL_MAX}
        autoComplete="off"
        enterKeyHint="go"
        placeholder="Run 5 km"
        value={d.goal}
        readOnly={saving}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        onChange={(e) => {
          typed.set("goal", e.target.value);
          setError(null);
        }}
      />
      {error && (
        <p className="nw-err" role="alert" id={`${id}-e`}>
          {error}
        </p>
      )}
      {heavy ? (
        <>
          {people}
          <p className="nw-note">Nothing is saved or sent. Your words stay here.</p>
          {/* What asks for them is not in this field, and this screen doesn't show it. */}
          {!needsPeople(d.goal) && (
            <Link className="nw-text" href={GOALS_PATH} prefetch={false}>
              See what you wrote before
            </Link>
          )}
        </>
      ) : (
        <>
          <Fold name={paceLine(d.minutes, often)} act="Change" open={open} onOpen={setOpen}>
            <Pace id={id} minutes={d.minutes} often={often} rest={!d.often && usual === "EVERY:2"} onMinutes={(v) => pick("minutes", v)} onOften={(v) => pick("often", v)} />
          </Fold>
          {along("steps", `With the ${steps === 1 ? "step" : `${steps} steps`} you wrote`, "your steps")}
          {along("practice", `Each time: ${d.practice.trim()}`, "what you do each time")}
          {/* Never `disabled`: that would drop the focus, and a save that fails has to find it where it was. */}
          <button type="submit" className="nw-act yes" aria-disabled={saving || undefined} aria-busy={saving || undefined}>
            {saving ? "Saving" : "Start today"}
          </button>
        </>
      )}
    </form>
  );
}
