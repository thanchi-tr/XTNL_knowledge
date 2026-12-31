"use client";

/**
 * The week's one question and its answer. What is typed is kept on this device until the server has it (useKeptDraft):
 * a failed save, a reload or another page loses nothing. A line for people to talk to shows them, and is not saved.
 * The question follows the week (week-view.ts questionOf) and is not kept with the answer, so once there is one it stands
 * under plain words, never under a question it didn't answer.
 */
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveWeekNote } from "@/app/actions/rituals";
import { announce } from "@/lib/celebrate";
import { needsPeople } from "@/lib/mind-support";
import { reach } from "@/lib/reach";
import { WEEK_NOTE_MAX } from "@/lib/week-view";
import { People } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { ActionError } from "./ActionError";
import { isText, useKeptDraft } from "./useKeptDraft";

export function WeekNote({ monday, draftKey, question, hint, note, save: write = saveWeekNote }: { monday: string; draftKey: string; question: string; hint: string | null; note: string | null; save?: typeof saveWeekNote }) {
  const [saved, setSaved] = useState(note ?? "");
  const draft = useKeptDraft(draftKey, "", isText);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const field = useRef<HTMLTextAreaElement | null>(null);
  const edit = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  const typed = draft.value;
  const changed = typed.trim() !== saved.trim();
  const open = saved === "" || editing || (typed !== "" && changed);
  const asked = saved === "" ? question : "What you wrote";
  const asks = saved === "" ? hint : null;
  const heavy = open && needsPeople(typed);
  const over = typed.trim().length - WEEK_NOTE_MAX;
  // An emptied field takes a saved note away; on a new one there is nothing to save yet.
  const canSave = open && changed && !heavy && (typed.trim() !== "" || editing);

  // Where the focus goes once the field or the saved words are drawn: a button that was tapped is gone by then.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (edit.current ?? field.current)?.focus();
  }, [open, saved]);

  const change = () => {
    moved.current = true;
    setEditing(true);
    setError(null);
    draft.set(saved);
  };
  const leave = () => {
    moved.current = true;
    setEditing(false);
    setError(null);
    draft.clear();
  };
  const save = () => {
    if (busy || !canSave || over > 0) return;
    setError(null);
    start(async () => {
      const res = await reach(() => write(monday, typed, { refresh: true }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      moved.current = true;
      setSaved(res.value.text);
      setEditing(false);
      draft.clear();
      announce(res.value.text ? "Saved." : "Taken away.");
    });
  };

  if (!open) {
    return (
      <div className="wk-write">
        <h3>{asked}</h3>
        <p className="wk-write-t">{saved}</p>
        <button ref={edit} type="button" className="wk-quiet" onClick={change}>
          Edit
        </button>
      </div>
    );
  }
  return (
    <form
      className="wk-write"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label htmlFor={id}>{asked}</label>
      {asks && <p id={`${id}-hint`}>{asks}</p>}
      <textarea ref={field} id={id} rows={3} value={typed} readOnly={busy} aria-describedby={asks ? `${id}-hint` : undefined} onChange={(e) => draft.set(e.target.value)} />
      {draft.kept && canSave && !busy && <p>Your words from before. They aren&apos;t saved yet.</p>}
      {heavy && <People />}
      {over > 0 && !heavy && <p role="status">{over === 1 ? "1 letter too many. Shorten it a little." : `${over} letters too many. Shorten it a little.`}</p>}
      {error && <ActionError>{error}</ActionError>}
      {!heavy && (canSave || busy || saved !== "") && (
        <div className="wk-acts">
          {(canSave || busy) && (
            <Button type="submit" variant="primary" size="lg" aria-disabled={busy || over > 0 || undefined}>
              {busy ? "Saving…" : "Save"}
            </Button>
          )}
          {saved !== "" && !busy && (
            <button type="button" className="wk-quiet" onClick={leave}>
              Keep it as it was
            </button>
          )}
        </div>
      )}
    </form>
  );
}
