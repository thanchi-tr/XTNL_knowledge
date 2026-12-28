"use client";

/**
 * /library/<id> while the id is still a note: the whole thought as it was written, when it was kept, what happens to it
 * next, and what you can do with it. Let go archives the row (clarifyInbox's drop); its words stay in the database.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clarifyInbox } from "@/app/actions/tasks";
import { planNote } from "@/lib/note-card";
import { dayKeyOf } from "@/lib/life-day";
import { Button } from "@/components/ui/Button";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { NoteAction, noteStanding } from "./NoteList";
import { useFocusNext } from "./focus";
import { LONG_TEXT, shortDate, type BrainNote } from "./library-model";

export function NotePage({ note, now }: { note: BrainNote; now: number }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const plan = planNote(note.text);
  const focusNext = useFocusNext();
  useDayTurn(dayKeyOf(new Date(now)), armed || pending);

  function letGo() {
    setError(null);
    start(async () => {
      try {
        const res = await clarifyInbox(note.id, "drop");
        if (res.ok) router.replace("/library");
        else setError(res.error);
      } catch {
        setError("Couldn't reach the server. The note is kept; try again.");
      }
    });
  }

  return (
    <article className="idea-page">
      <p className="idea-say" data-long={note.text.length > LONG_TEXT ? "1" : undefined}>
        {note.text}
      </p>
      <p className="t-meta">
        Kept {shortDate(note.createdAt, now)}. {noteStanding(note)}
      </p>
      <div className="idea-acts">
        <NoteAction note={note} variant="primary" />
        {/* Adding an answer already opens the card form. */}
        {!note.needsAnswer && !(plan.kind === "wait" && plan.why === "question") && (
          <Button variant="secondary" href={`/add?draft=${encodeURIComponent(note.id)}`}>
            Edit as a card
          </Button>
        )}
        {armed ? (
          <>
            <Button variant="danger" onClick={letGo} disabled={pending}>
              {pending ? "Letting go…" : "Let it go"}
            </Button>
            <Button
              variant="quiet"
              data-focus="note-keep"
              onClick={() => {
                setArmed(false);
                focusNext("note-drop");
              }}
              disabled={pending}
            >
              Keep it
            </Button>
          </>
        ) : (
          <Button
            variant="quiet"
            data-focus="note-drop"
            onClick={() => {
              setArmed(true);
              focusNext("note-keep");
            }}
          >
            Let go
          </Button>
        )}
      </div>
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
    </article>
  );
}
