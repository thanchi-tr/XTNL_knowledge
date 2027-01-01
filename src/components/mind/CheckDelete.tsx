"use client";

/**
 * Deleting one check-in, wherever it is said back (Body › Mind's list and the day's panel): the first tap asks, the
 * second deletes, and leaving the button takes the question back. One that didn't go is said by its own row.
 *
 *   useCheckDelete({ deleteCheck, onGone, focus })   the state of the row being asked about, and what a tap does
 *   DeleteCheck({ of, id, when })                    its button; `when` is said, so each one has its own name
 */
import { useState, useTransition } from "react";
import { unmarkHardCheck } from "@/lib/hard-day";
import { REFRESH, type MindActions } from "./types";

export function useCheckDelete({ deleteCheck, onGone, focus }: { deleteCheck: MindActions["deleteCheck"]; onGone: (id: string) => void; /** The row takes the focus with it: put it somewhere near. */ focus: () => void }) {
  const [armed, setArmed] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [said, setSaid] = useState("");
  const [pending, startTransition] = useTransition();

  function tap(id: string, when: string) {
    if (armed !== id) {
      setArmed(id);
      setError(null);
      return;
    }
    startTransition(async () => {
      try {
        const res = await deleteCheck(id, REFRESH);
        setArmed(null);
        if (!res.ok) {
          setError({ id, text: res.error });
          return;
        }
        unmarkHardCheck(id);
        onGone(id);
        setSaid(`Deleted the check-up of ${when}.`);
        requestAnimationFrame(() => {
          if (!document.activeElement || document.activeElement === document.body) focus();
        });
      } catch {
        setArmed(null);
        setError({ id, text: "Couldn't reach the server. Try again." });
      }
    });
  }
  return { armed, error, said, pending, tap, leave: (id: string) => setArmed((a) => (a === id ? null : a)) };
}

export function DeleteCheck({ of, id, when }: { of: ReturnType<typeof useCheckDelete>; id: string; when: string }) {
  const isArmed = of.armed === id;
  return (
    <button
      type="button"
      className={isArmed ? "mind-del mind-armed" : "mind-del"}
      onClick={() => of.tap(id, when)}
      onBlur={() => of.leave(id)}
      disabled={of.pending}
      aria-label={isArmed ? `Delete? Tap again to delete the check-up of ${when}` : `Delete the check-up of ${when}`}
    >
      {isArmed ? "Delete?" : "Delete"}
    </button>
  );
}
