"use client";

/**
 * The Brain home (/library with nothing searched or filtered), under the search field:
 *
 *   DueToday      "3 due today" and Start (/review?view=run), or one quiet line when nothing is due
 *   Recent        the newest thoughts and cards, merged; a note that waits for you carries its one action
 *   Connected     one pair of your own cards that read close: Link them, or Not related (kept on this device)
 *   Topics        the Fields as plain rows: name, how many ideas, how many due
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { linkIdeas, loadConnections, type Connection } from "@/app/actions/brain";
import { Button } from "@/components/ui/Button";
import { NoteAction, needsYou } from "./NoteList";
import { ideaHeadline, nextDayWords, plural, recentOf, whenWords, type BrainNote, type LibraryField, type LibraryIdea } from "./library-model";

export function DueToday({ due, nextAt, now }: { due: number; nextAt: number | null; now: number }) {
  if (due === 0) return <p className="br-nodue">Nothing due.{nextAt !== null && ` Next: ${nextDayWords(nextAt, now)}`}</p>;
  return (
    <section className="br-due" aria-label="Review">
      <h2>
        <b className="num">{due.toLocaleString("en-GB")}</b> due today
      </h2>
      <Button variant="primary" size="lg" href="/review?view=run">
        Start
      </Button>
    </section>
  );
}

/** With no Field at all a note has nowhere to file itself, so it would wait without a word: say so, with the way on. */
export function FirstTopic() {
  return (
    <section className="br-due" aria-label="Your first topic">
      <p className="br-nodue">Notes turn into cards once you have a topic to file them under.</p>
      <Button variant="primary" size="lg" href="/structure">
        Add a topic
      </Button>
    </section>
  );
}

export function Recent({ notes, ideas, now, onAllNotes }: { notes: readonly BrainNote[]; ideas: readonly LibraryIdea[]; now: number; onAllNotes: () => void }) {
  const items = recentOf(notes, ideas);
  if (items.length === 0) return <p className="br-nodue">Nothing here yet. Capture any thought with +.</p>;
  const notesShown = items.filter((i) => i.kind === "note").length;
  return (
    <section className="br-sec" aria-labelledby="br-recent">
      <h2 className="br-h" id="br-recent">
        Recent
      </h2>
      <ul className="br-list">
        {items.map((it) => {
          const id = it.kind === "note" ? it.note.id : it.idea.id;
          return (
            <li key={id} className="br-item">
              <Link href={`/library/${id}`} prefetch={false} className="br-row">
                <span className="br-t">{it.kind === "note" ? it.note.text : ideaHeadline(it.idea)}</span>
                <span className="t-meta">
                  {it.kind === "note" ? "Note" : it.idea.fieldName}, {whenWords(it.at, now)}
                </span>
              </Link>
              {it.kind === "note" && needsYou(it.note, now) && <NoteAction note={it.note} />}
            </li>
          );
        })}
      </ul>
      {notes.length > notesShown && (
        <Button variant="quiet" className="br-more" onClick={onAllNotes}>
          All {plural(notes.length, "note")}
        </Button>
      )}
    </section>
  );
}

// ─── Connected? ─────────────────────────────────────────────────────────────

const TURNED_DOWN_KEY = "xtnl:not-related";
const TURNED_DOWN_MAX = 300;
export const pairKey = (c: Connection) => [c.a.id, c.b.id].sort().join(":");

function turnedDown(): string[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(TURNED_DOWN_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function turnDown(key: string) {
  try {
    window.localStorage.setItem(TURNED_DOWN_KEY, JSON.stringify([...turnedDown().filter((k) => k !== key), key].slice(-TURNED_DOWN_MAX)));
  } catch {
    // No storage: it is only not asked again on this visit.
  }
}

/** Asked for once the page is up; nothing shows while it loads, when there is none, or when it fails. */
export function Connected() {
  const [pair, setPair] = useState<Connection | null>(null);
  const [state, setState] = useState<"ask" | "saving" | "linked">("ask");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadConnections()
      .then((res) => {
        if (cancelled || !res.ok) return;
        const no = new Set(turnedDown());
        setPair(res.pairs.find((p) => !no.has(pairKey(p))) ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!pair) return null;

  async function link(on: boolean) {
    if (!pair) return;
    setError(null);
    setState("saving");
    const ok = await linkIdeas(pair.a.id, pair.b.id, on).then(
      (r) => r.ok,
      () => false
    );
    setState(ok === on ? "linked" : "ask");
    if (!ok) setError(on ? "Couldn't link them. Try again." : "Couldn't undo that. Try again.");
  }

  return (
    <ConnectionView
      pair={pair}
      state={state}
      error={error}
      onLink={() => void link(true)}
      onUndo={() => void link(false)}
      onNo={() => {
        turnDown(pairKey(pair));
        setPair(null);
      }}
    />
  );
}

export function ConnectionView({
  pair,
  state,
  error,
  onLink,
  onUndo,
  onNo,
}: {
  pair: Connection;
  state: "ask" | "saving" | "linked";
  error: string | null;
  onLink: () => void;
  onUndo: () => void;
  onNo: () => void;
}) {
  return (
    <section className="br-conn" aria-label="Suggested connection">
      <h2 className="br-h">{state === "linked" ? "Linked" : "Connected?"}</h2>
      <ul>
        {[pair.a, pair.b].map((i) => (
          <li key={i.id}>
            <Link href={`/library/${i.id}`} prefetch={false}>
              {i.title}
            </Link>
          </li>
        ))}
      </ul>
      <div className="br-acts">
        {state === "linked" ? (
          <Button variant="quiet" onClick={onUndo}>
            Undo
          </Button>
        ) : (
          <>
            <Button variant="quiet" className="br-yes" onClick={onLink} disabled={state === "saving"}>
              Link them
            </Button>
            <Button variant="quiet" onClick={onNo} disabled={state === "saving"}>
              Not related
            </Button>
          </>
        )}
      </div>
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

// ─── Topics ─────────────────────────────────────────────────────────────────

const TOPICS_CAP = 8;

/** A tap opens the topic's pop-up (FieldSheet): its level and record, "Filter the list" and "Open the Field". */
export function Topics({ fields, counts, onOpen }: { fields: readonly LibraryField[]; counts: ReadonlyMap<string, { ideas: number; due: number }>; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  if (fields.length === 0) return null;
  // One more than the cap is shown rather than hidden behind a button of the same height.
  const shown = all || fields.length <= TOPICS_CAP + 1 ? fields : fields.slice(0, TOPICS_CAP);
  return (
    <section className="br-sec" aria-labelledby="br-topics">
      <h2 className="br-h" id="br-topics">
        Topics
      </h2>
      <ul className="br-list">
        {shown.map((f) => {
          const c = counts.get(f.id) ?? { ideas: 0, due: 0 };
          return (
            <li key={f.id}>
              <button type="button" className="br-topic" aria-haspopup="dialog" onClick={() => onOpen(f.id)}>
                <span>{f.name}</span>
                <span className="t-meta num">
                  {c.due > 0 && <b>{c.due.toLocaleString("en-GB")} due</b>}
                  <span>{plural(c.ideas, "idea")}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length < fields.length && (
        <Button variant="quiet" className="br-more" onClick={() => setAll(true)}>
          All {fields.length} topics
        </Button>
      )}
    </section>
  );
}
