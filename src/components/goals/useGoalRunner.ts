"use client";

/**
 * Asks for a goal's next planning step until none is left (POST /api/goals/run), refreshing the page after each. A
 * step another tab (or a page that was closed) is still running is waited for, not started twice.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { StepResult } from "@/lib/goal-plan-server";

const WAIT_MS = 4000;
const OFFLINE = "The connection dropped. Try again.";

export interface GoalRunner {
  running: boolean;
  /** It was asked to plan since the page opened. Stays on: a step's answer comes before the page that shows it. */
  began: boolean;
  error: string | null;
  /** Plans on; with a key, makes that milestone's cards. Answers how many cards were added, or null when it stopped. */
  run: (cards?: string) => Promise<number | null>;
}

export function useGoalRunner(goalId: string, auto: boolean): GoalRunner {
  const router = useRouter();
  const [running, setRunning] = useState(auto);
  const [began, setBegan] = useState(auto);
  const [error, setError] = useState<string | null>(null);
  const on = useRef(false);
  const alive = useRef(true);

  const run = useCallback(
    async (cards?: string): Promise<number | null> => {
      if (on.current) return null;
      on.current = true;
      let added: number | null = null;
      let stopped: string | null = null;
      for (;;) {
        const r = await fetch("/api/goals/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goalId, cards }) })
          .then((res) => res.json() as Promise<StepResult>)
          .catch((): StepResult => ({ ok: false, error: OFFLINE }));
        if (!alive.current) break;
        if (!r.ok && r.busy) {
          await new Promise((done) => setTimeout(done, WAIT_MS));
          if (!alive.current) break;
          continue;
        }
        router.refresh();
        if (!r.ok) {
          stopped = r.error;
          break;
        }
        if (r.added !== undefined) added = r.added;
        if (!r.more) break;
      }
      on.current = false;
      if (alive.current) {
        setRunning(false);
        setError(stopped);
      }
      return stopped === null ? added : null;
    },
    [goalId, router]
  );

  useEffect(() => {
    alive.current = true;
    // After the commit's other effects: a remount in development starts it once.
    const t = auto ? setTimeout(() => void run(), 0) : undefined;
    return () => {
      alive.current = false;
      clearTimeout(t);
    };
  }, [auto, run]);

  return {
    running,
    began,
    error,
    run: (cards) => {
      setBegan(true);
      setRunning(true);
      setError(null);
      return run(cards);
    },
  };
}
