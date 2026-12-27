"use client";

/**
 * A work sheet's form state that survives a reload, the phone's Back and a failed save (work-draft.ts keeps it), and
 * the line over the form that says so. Every sheet of the workspace holds its fields in useWorkDraft: a parent remounts
 * a sheet each time it opens, so the fields start from the saved values, or from what was typed over them last time.
 *
 *   discard()     once a save is confirmed, and on Cancel: the draft goes, and this opening keeps no more
 *   startAgain()  the note's button: the fields go back to how the sheet started
 *   rowId()       the id of the row a new thing's save adds: one for the opening, so a second try after a lost answer
 *                 never adds it twice (work-once.ts). A restored draft saved as it was keeps the id it was tried with;
 *                 changed, or started again, it is another row
 *
 * While its sheet is open the frame's clock waits (work-store useWorkHold), so no refresh lands under the typing.
 */
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/Button";
import { newRowId } from "@/lib/work-once";
import { draftRowId, dropDraft, pruneDrafts, readDraft, same, writeDraft, type DraftRules } from "./work-draft";
import { holdWork } from "./work-store";

export const DRAFT_NOTE = "This is what you typed last time. Save it, or start again.";

export interface WorkDraft<T> {
  v: T;
  setV: Dispatch<SetStateAction<T>>;
  /** The values this opening started from, before any draft. */
  start: T;
  /** The fields hold a draft from before. */
  restored: boolean;
  startAgain: () => void;
  discard: () => void;
  /** For the save of a new row, from the tap (never while drawing). */
  rowId: () => string;
}

/** `name` says which sheet and record it is (null: nothing is kept). It, `initial` and `rules` are read once, on opening. */
export function useWorkDraft<T extends object>(name: string | null | undefined, initial: T, open: boolean, rules?: DraftRules<T>): WorkDraft<T> {
  const [key] = useState(name);
  const [start] = useState(initial);
  const [r] = useState(rules);
  const [kept] = useState<{ value: T; row: string | null } | null>(() => {
    if (!key || typeof window === "undefined") return null;
    try {
      pruneDrafts(window.localStorage, Date.now());
      const value = readDraft(window.localStorage, key, initial, Date.now(), rules);
      return value && { value, row: draftRowId(window.localStorage, key) };
    } catch {
      return null;
    }
  });
  const [v, setV] = useState<T>(kept?.value ?? start);
  const [restored, setRestored] = useState(kept !== null);
  const over = useRef(false);
  const row = useRef<string | null>(null);

  useEffect(() => {
    if (!key || !open || over.current) return;
    try {
      writeDraft(window.localStorage, key, start, v, Date.now(), r, row.current ?? (kept && same(v, kept.value) ? kept.row : null));
    } catch {
      /* storage blocked */
    }
  }, [key, open, start, v, r, kept]);

  useEffect(() => (open ? holdWork() : undefined), [open]);

  function drop() {
    setRestored(false);
    if (!key) return;
    try {
      dropDraft(window.localStorage, key);
    } catch {
      /* storage blocked */
    }
  }
  return {
    v,
    setV,
    start,
    restored,
    startAgain: () => {
      row.current = null;
      setV(start);
      drop();
    },
    discard: () => {
      over.current = true;
      drop();
    },
    rowId: () => {
      if (!row.current) {
        row.current = (restored && kept && same(v, kept.value) && kept.row) || newRowId();
        try {
          if (key) writeDraft(window.localStorage, key, start, v, Date.now(), r, row.current);
        } catch {
          /* storage blocked: the id still holds while the sheet is open */
        }
      }
      return row.current;
    },
  };
}

/** The note over a form that holds a draft, with "Start again" (the first field then takes the focus). */
export function DraftNote({ show, onAgain, disabled }: { show: boolean; onAgain: () => void; disabled?: boolean }) {
  if (!show) return null;
  return (
    <div className="wk-draft" role="status">
      <p>{DRAFT_NOTE}</p>
      <Button
        type="button"
        variant="quiet"
        disabled={disabled}
        onClick={(e) => {
          const form = e.currentTarget.closest("form");
          (form?.querySelector<HTMLElement>("[data-autofocus]") ?? form?.querySelector<HTMLElement>("input, textarea, select"))?.focus();
          onAgain();
        }}
      >
        Start again
      </Button>
    </div>
  );
}
