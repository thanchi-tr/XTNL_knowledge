"use client";

/**
 * Asks for the pieces of a goal's plan that are due until none is (POST /api/year/run), refreshing the page after each.
 * What another tab or the nightly run has in hand is waited for a while; then the page says that it goes on by itself.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Ran } from "@/lib/year-goal-read";

const WAIT_MS = 5000;
const WAITS = 24;
/** A piece that can't be made is not asked for again from here. */
const FAILS = 3;
export type RunState = "idle" | "running" | "later";

export function useYearRunner(goalId: string | null): { state: RunState; error: string | null; again: () => void } {
  const router = useRouter();
  const [state, setState] = useState<RunState>(goalId ? "running" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    if (!goalId) return;
    // Each run is its own: one left by another goal ends at its next answer, and holds up nothing.
    let alive = true;
    const run = async () => {
      setState("running");
      setError(null);
      let waits = 0;
      let fails = 0;
      let end: { state: RunState; error: string | null } = { state: "idle", error: null };
      while (alive) {
        const r = await fetch("/api/year/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ goalId }) })
          .then((res) => res.json() as Promise<Ran>)
          .catch((): Ran => ({ ok: false, more: false, wait: true, error: "The connection dropped." }));
        if (!alive) break;
        router.refresh();
        fails = r.error && !r.more ? fails + 1 : 0;
        if (!r.more && !r.wait) {
          end = { state: r.error ? "later" : "idle", error: r.error ?? null };
          break;
        }
        if (r.wait && (++waits > WAITS || fails >= FAILS)) {
          end = { state: "later", error: null };
          break;
        }
        if (r.wait) await new Promise((done) => setTimeout(done, WAIT_MS));
      }
      if (alive) {
        setState(end.state);
        setError(end.error);
      }
    };
    // After the commit's other effects: a remount in development starts it once.
    const t = setTimeout(() => void run(), 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [goalId, router, turn]);

  return {
    state: goalId ? state : "idle",
    error,
    again: useCallback(() => {
      setState("running");
      setError(null);
      setTurn((n) => n + 1);
    }, []),
  };
}
