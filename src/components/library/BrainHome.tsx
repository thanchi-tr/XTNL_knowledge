"use client";

/**
 * The Brain home (/library with nothing searched or filtered), under the search field:
 *
 *   DueToday      "3 due today" and Start (/review?view=run), or one quiet line when nothing is due
 *   AnswersWanted how many questions wait for your answer, and the oldest with its Add an answer; nothing when none does
 *   Recent        the newest thoughts and cards, merged; a note carries its one action, [Make a card] or [Add an answer]
 *   Connected     one pair of your own cards that read close: Link them, or Not related (kept on this device)
 *   Fields        plain rows: name, how many due, how many ideas, its level once it has risen; the empty ones wait
 *                 behind "All n fields", unless a goal owns them
 *   Collections   the same for Book, Actionable and Proposal, once two of them hold ideas: a tap lists its ideas
 *
 * With nothing in it at all, the home is the search field and FirstCard.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { linkIdeas, loadConnections, type Connection } from "@/app/actions/brain";
import { Button } from "@/components/ui/Button";
import { focusFirstNew, useFocusNext } from "./focus";
import { NoteAction, needsYou, noteKindWords } from "./NoteList";
import { noteLabelOf } from "@/lib/idea-label";
import type { CollectionSummary } from "./field-model";
import { COLLECTION_NAME, askLine, ideaHeadline, levelText, nextDayWords, plural, recentOf, whenWords, type BrainNote, type LibraryField, type LibraryIdea } from "./library-model";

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

/** A question kept without its answer is never asked, so it is named here until it has one. `waiting`: oldest first. */
export function AnswersWanted({ waiting, now, onAll }: { waiting: readonly BrainNote[]; now: number; onAll: () => void }) {
  const note = waiting[0];
  if (!note) return null;
  return (
    <section className="br-sec" aria-labelledby="br-answers">
      <h2 className="br-h" id="br-answers">
        {waiting.length === 1 ? (
          "1 question needs an answer"
        ) : (
          <Button variant="quiet" className="br-more" onClick={onAll}>
            {plural(waiting.length, "question")} need an answer
          </Button>
        )}
      </h2>
      <ul className="br-list">
        <li className="br-item">
          <Link href={`/library/${note.id}`} prefetch={false} className="br-row">
            <span className="br-t">{note.text}</span>
            <span className="t-meta">Note, {whenWords(note.createdAt, now)}</span>
          </Link>
          <NoteAction note={note} />
        </li>
      </ul>
    </section>
  );
}

/** `above`: the note already shown over this list. */
export function Recent({ notes, ideas, now, above = null, onAllNotes }: { notes: readonly BrainNote[]; ideas: readonly LibraryIdea[]; now: number; above?: string | null; onAllNotes: () => void }) {
  const items = recentOf(notes.filter((n) => n.id !== above), ideas);
  if (items.length === 0) return null;
  const notesShown = items.filter((i) => i.kind === "note").length + (above ? 1 : 0);
  return (
    <section className="br-sec" aria-labelledby="br-recent">
      <h2 className="br-h" id="br-recent">
        Recent
      </h2>
      <ul className="br-list">
        {items.map((it) => {
          const id = it.kind === "note" ? it.note.id : it.idea.id;
          const label = it.kind === "note" ? noteLabelOf(it.note.text) : ideaHeadline(it.idea);
          const under = it.kind === "note" ? label && it.note.text : askLine(it.idea);
          return (
            <li key={id} className="br-item">
              <Link href={`/library/${id}`} prefetch={false} className="br-row">
                <span className="br-t">{label ?? (it.kind === "note" && it.note.text)}</span>
                {under && <span className="br-ask">{under}</span>}
                <span className="t-meta">
                  {it.kind === "note" ? noteKindWords(it.note) : it.idea.fieldName}, {whenWords(it.at, now)}
                </span>
              </Link>
              {it.kind === "note" && needsYou(it.note) && <NoteAction note={it.note} />}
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
  const [declined, setDeclined] = useState(false);
  const focusNext = useFocusNext();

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

  if (declined)
    return (
      <p className="br-nodue" role="status" tabIndex={-1} data-focus="conn-done">
        Kept apart.
      </p>
    );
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
    focusNext(ok === on ? "conn-undo" : "conn-link");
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
        setDeclined(true);
        focusNext("conn-done");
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
              {i.ask && <span className="br-ask">{i.ask}</span>}
            </Link>
          </li>
        ))}
      </ul>
      <div className="br-acts">
        {state === "linked" ? (
          <Button variant="quiet" data-focus="conn-undo" onClick={onUndo}>
            Undo
          </Button>
        ) : (
          <>
            <Button variant="quiet" className="br-yes" data-focus="conn-link" onClick={onLink} disabled={state === "saving"}>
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

// ─── Fields ─────────────────────────────────────────────────────────────────

const FIELDS_CAP = 8;
/** Up to this many Fields, all are shown: there is no crowd to cut. */
const FIELDS_FEW = 3;
/** Every Field starts at L1, so it says nothing until one has risen. */
const risen = (level: number): boolean => level > 1;

/** A tap opens the Field's pop-up (FieldSheet): its level and record, "Filter the list" and "Open the Field". */
export function Fields({ fields, counts, onOpen }: { fields: readonly LibraryField[]; counts: ReadonlyMap<string, { ideas: number; due: number }>; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  if (fields.length === 0) return null;
  const main = fields.length <= FIELDS_FEW ? fields : fields.filter((f) => f.goal || (counts.get(f.id)?.ideas ?? 0) > 0);
  // The rest come after those already on screen, where the button was. One more than the cap is shown rather than
  // hidden behind a button of the same height.
  const shown = all ? [...main, ...fields.filter((f) => !main.includes(f))] : main.length <= FIELDS_CAP + 1 ? main : main.slice(0, FIELDS_CAP);
  return (
    <section className="br-sec" aria-labelledby="br-fields">
      <h2 className="br-h" id="br-fields">
        Fields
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
                  {risen(f.level) && <span>{levelText(f.level)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length < fields.length && (
        <Button variant="quiet" className="br-more" onClick={(e) => {
          focusFirstNew(e);
          setAll(true);
        }}>
          All {fields.length} fields
        </Button>
      )}
    </section>
  );
}

/** Only the collections that hold an idea; with one, it would be every idea again (All ideas has them). */
export function Collections({ rows, onOpen }: { rows: readonly CollectionSummary[]; onOpen: (label: CollectionSummary["label"]) => void }) {
  const held = rows.filter((c) => c.ideas > 0);
  if (held.length < 2) return null;
  return (
    <section className="br-sec" aria-labelledby="br-collections">
      <h2 className="br-h" id="br-collections">
        Collections
      </h2>
      <ul className="br-list">
        {held.map((c) => (
          <li key={c.label}>
            <button type="button" className="br-topic" onClick={() => onOpen(c.label)}>
              <span>{COLLECTION_NAME[c.label]}</span>
              <span className="t-meta num">
                <span>{plural(c.ideas, "idea")}</span>
                {risen(c.level) && <span>{levelText(c.level)}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
