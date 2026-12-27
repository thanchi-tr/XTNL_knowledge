"use client";

/**
 * Thoughts kept as notes: a row each (its label, its words, what happens to it next, and the one thing it needs from you), the
 * newest few first and the rest behind "Show all". The Library's search shows the matching ones, and /library?view=notes
 * every one.
 *
 *   NoteAction    [Make a card] (makeCardFromNote) or [Add an answer] (/add?draft=<id>); nothing for a link or a single word
 *   noteStanding  what happens to it next: note-card's words, or that it stopped and needs your answer
 *   needsYou      whether a note waits for that tap: a question always, a statement only when it hasn't filed itself
 */
import { useState, useTransition } from "react";
import Link from "next/link";
import { makeCardFromNote } from "@/app/actions/notes";
import { NOTE_FILING_LIVE, noteStateLine, planNote } from "@/lib/note-card";
import { noteLabelOf } from "@/lib/idea-label";
import { snippetOf } from "@/lib/brain-search";
import { foldText } from "@/lib/fold-text";
import { Button } from "@/components/ui/Button";
import { Snippet } from "./Snippet";
import { focusFirstNew, useFocusNext } from "./focus";
import { whenWords, type BrainNote } from "./library-model";

/** Past this, a statement that is still a note did not file itself (no model, or it stopped): offer the tap. */
const FILES_WITHIN_MS = 24 * 3_600_000;

export function needsYou(note: BrainNote, now: number): boolean {
  const plan = planNote(note.text);
  if (plan.kind === "card") return !NOTE_FILING_LIVE || note.stuck === true || now - note.createdAt > FILES_WITHIN_MS;
  return plan.why === "question";
}

/** What a note is in a mixed list: on its way to a card, or just kept. */
export function noteKindWords(note: BrainNote): string {
  return NOTE_FILING_LIVE && !note.stuck && planNote(note.text).kind === "card" ? "Waiting to become a card" : "Note";
}

/** What a note's row and its page say happens next. One that stopped filing itself waits for you, whatever its words look like. */
export function noteStanding(note: BrainNote): string {
  return note.stuck ? "Needs your answer" : noteStateLine(note.text);
}

type Made = { kind: "card" | "attached"; ideaId: string };

/** What a finished tap says. */
export const MADE_COPY: Readonly<Record<Made["kind"], string>> = {
  card: "Card made. Due now.",
  attached: "Added to a card you already have.",
};

export function NoteAction({ note, variant = "quiet" }: { note: BrainNote; variant?: "quiet" | "primary" }) {
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const plan = planNote(note.text);
  const focusNext = useFocusNext();

  function make() {
    setError(null);
    start(async () => {
      try {
        const res = await makeCardFromNote(note.id);
        if (res.ok) {
          setMade(res.value);
          focusNext(`made-${note.id}`);
        } else setError(res.error);
      } catch {
        setError("Couldn't reach the server. The note is kept; try again.");
      }
    });
  }

  if (made) {
    return (
      <p className="br-made" role="status" tabIndex={-1} data-focus={`made-${note.id}`}>
        {MADE_COPY[made.kind]}{" "}
        <Link className="link" href={`/library/${made.ideaId}`}>
          Open
        </Link>
      </p>
    );
  }
  if (plan.kind === "wait" || note.stuck) {
    return note.stuck || (plan.kind === "wait" && plan.why === "question") ? (
      <Button variant={variant} href={`/add?draft=${encodeURIComponent(note.id)}`}>
        Add an answer
      </Button>
    ) : null;
  }
  return (
    <>
      <Button variant={variant} onClick={make} disabled={pending}>
        {pending ? "Making a card…" : "Make a card"}
      </Button>
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function NoteRow({ note, now, words }: { note: BrainNote; now: number; words: readonly string[] }) {
  // The first lines are on screen already: say where the match was only when it is further in.
  const top = foldText(note.text.slice(0, 120));
  const snippet = words.some((w) => !top.includes(w)) ? snippetOf(note.text, words.filter((w) => !top.includes(w))) : null;
  const when = whenWords(note.createdAt, now);
  const label = noteLabelOf(note.text);
  return (
    <li className="br-note">
      <Link href={`/library/${note.id}`} prefetch={false} className="br-row">
        {label && <span className="br-t">{label}</span>}
        <span className={label ? "br-ask br-t3" : "br-t br-t3"}>{note.text}</span>
        {snippet && <Snippet parts={snippet} />}
        <span className="t-meta">
          {when.charAt(0).toUpperCase() + when.slice(1)} · {noteStanding(note)}
        </span>
      </Link>
      <NoteAction note={note} />
    </li>
  );
}

export function NoteList({
  notes,
  now,
  words = [],
  cap = 3,
  heading = true,
}: {
  notes: readonly BrainNote[];
  now: number;
  /** The search's words, to say where each match is. */
  words?: readonly string[];
  /** Rows before "Show all". */
  cap?: number;
  heading?: boolean;
}) {
  const [all, setAll] = useState(false);
  if (notes.length === 0) return null;
  const shown = all ? notes : notes.slice(0, cap);
  return (
    <section className="br-sec" aria-label={`Notes, ${notes.length}`}>
      {heading && <h2 className="br-h">Notes · {notes.length.toLocaleString("en-GB")}</h2>}
      <ul className="br-list">
        {shown.map((n) => (
          <NoteRow key={n.id} note={n} now={now} words={words} />
        ))}
      </ul>
      {shown.length < notes.length && (
        <Button variant="quiet" className="br-more" onClick={(e) => {
          focusFirstNew(e);
          setAll(true);
        }}>
          Show all {notes.length.toLocaleString("en-GB")}
        </Button>
      )}
    </section>
  );
}
