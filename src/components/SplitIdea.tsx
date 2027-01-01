"use client";

/**
 * /add › Split an idea: type it as it comes, and it is broken into review cards while you type. The rules run here in
 * the page (src/lib/idea-split.ts): no language model, no network, nothing to wait for.
 *
 *   Each card is in the format that fits its sentence. Tap a word to hide it or show it again; change the format; Edit
 *   the words; or drop the card. What was changed stays while the text goes on changing (carryEdits).
 *   Save sends the finished cards in one go. A card you have already comes back marked, to save anyway or drop. One
 *   that still needs an answer, and words no card came from, stay here.
 *   The text and the changes are kept on this device until then (idea-split-draft.ts).
 *   A text about wanting to die or self-harm (mind-support.ts) shows people to talk to, and no cards until they are
 *   asked for: nothing is saved by a key, and the words stay in the box.
 *   Alt+Enter saves (shortcuts.ts 'idea-create'); a plain Enter in a small box never does.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CollectionLabel } from "@prisma/client";
import { saveIdeaCards } from "@/app/actions/ideas";
import { useKeyboardInset, wordsOf, type AddFormField } from "@/components/AddIdeaForm";
import { broughtWords, playBrought } from "@/components/card-reward";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { useAutocorrect } from "@/components/useAutocorrect";
import { WordHintBar, useWordComplete } from "@/components/WordComplete";
import { Amount } from "@/components/ui/Amount";
import { Button, buttonClass } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Segmented } from "@/components/ui/Tabs";
import { formatNumber } from "@/components/ui/format";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { announce, mark, signedFigure } from "@/lib/celebrate";
import { contentOfAddState } from "@/lib/idea-edit";
import { ADD_AUTOSAVE_DEBOUNCE_MS, clearSheetDraftIf, takeIdeaHandoff, type AddContentState } from "@/lib/idea-handoff";
import { SPLIT_FORMATS, SPLIT_MAX_CARDS, clozeWords, draftOf, editOf, formatCard, headOn, isSplitFormat, missingOf, retype, savedState, toggleBlank, type SplitEdit, type SplitFormat, type SplitRow } from "@/lib/idea-split";
import { joinDraft, readSplitDraft, withHandoff, writeSplitDraft, type SplitDraft } from "@/lib/idea-split-draft";
import { needsPeople } from "@/lib/mind-support";
import { reach } from "@/lib/reach";
import { displayShortAnswer } from "@/lib/short-answer";
import { MODAL_OPEN_SELECTOR, ariaKeysOf, isKey, shortcutOf } from "@/lib/shortcuts";
import type { Relation } from "@/lib/novelty";
import type { WordModelWire } from "@/lib/word-model";
import "@/components/library/study.css";
import "@/components/AddIdeaForm.css";
import "@/components/SplitIdea.css";

const SAVE_KEY = shortcutOf("idea-create").keys[0];

const FORMAT_NAME: Record<SplitFormat, string> = {
  CLOZE: "Fill the blank",
  SHORT: "Question",
  NUMERIC: "Number",
  LIST: "List",
  ORDER: "Steps in order",
  FORMULA: "Formula",
};
const COLLECTIONS: { value: CollectionLabel; label: string }[] = [
  { value: "BOOK", label: "Book" },
  { value: "ACTIONABLE", label: "Actionable" },
  { value: "PROPOSAL", label: "Proposal" },
];
/** What a card you have says next to this one, when it isn't the same thing. */
const DIFFERS: Partial<Record<Relation, string>> = {
  CONFLICT: "Your card says something else",
  OPPOSITE: "Your card says the opposite",
  EXTENDS: "This adds to a card you have",
  CLOSE: "Close to a card you have",
};
/** `said` is the card it was said of: changed since, the card is judged again. */
type Stop = { said: string } & ({ ideaId: string; label: string; relation: Relation; answer: string } | { message: string });
const sayOf = (r: SplitRow) => JSON.stringify(contentOfAddState(savedState(r)));

const EMPTY: SplitDraft = { text: "", edits: [], sheetText: null };

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `card-${Date.now().toString(36)}-${Math.round(performance.now() * 1000).toString(36)}`);

interface Props {
  fields: AddFormField[];
  vocabulary: WordModelWire | null;
  /** The note opened with ?draft, in the user's words. Saving its cards files it. */
  noteText?: string;
  draftId?: string;
  /** The note in the address, even one filed since: what this device kept for it is shown. */
  keptId?: string;
  focus?: { fieldId: string; fieldName: string; multiplier: number } | null;
  initialFieldId?: string | null;
  initialDomainId?: string | null;
  day: string;
}

interface Saved {
  count: number;
  /** "+5 XP · Level 1": what they added to the level. */
  brought: string;
  points: number;
  focus: { multiplier: number } | null;
  place: { fieldName: string; domainName: string; made: boolean } | null;
  /** The card to open when it was just one. */
  ideaId: string | null;
}

export function SplitIdea({ fields, vocabulary, noteText = "", draftId, keptId, focus = null, initialFieldId = null, initialDomainId = null, day }: Props) {
  const ids = { text: useId(), field: useId(), domain: useId() };
  const router = useRouter();
  // Plain state, not a transition: React would hold a tap on another page until the save had answered.
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<SplitDraft>(() => ({ ...EMPTY, text: noteText }));
  const { text, edits } = draft;
  /** The note these cards will file; none once it is filed. */
  const [noteId, setNoteId] = useState(draftId);
  const [fieldId, setFieldId] = useState(initialFieldId ?? "");
  const [domainId, setDomainId] = useState((initialFieldId && initialDomainId) || "");
  const [collection, setCollection] = useState<CollectionLabel>("BOOK");
  const [editing, setEditing] = useState<string | null>(null);
  /** Rows the last save stopped, and why. */
  const [stopped, setStopped] = useState<Record<string, Stop>>({});
  /** The card removed last, as it was, for Undo. */
  const [removed, setRemoved] = useState<{ id: string; had: SplitEdit | null; at: number } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [back, setBack] = useState(false);
  const [loaded, setLoaded] = useState(false);
  /** The cards were asked for, though the text needs people to talk to. */
  const [asked, setAsked] = useState(false);

  const box = useRef<HTMLTextAreaElement | null>(null);
  const form = useRef<HTMLFormElement | null>(null);
  const saveButton = useRef<HTMLButtonElement | null>(null);
  /** The id each row is saved under: the same one when a save is sent again, so nothing is saved twice. */
  const sentAs = useRef(new Map<string, string>());
  const latest = useRef<{ draft: SplitDraft; keptId: string | undefined; dirty: boolean }>({ draft: EMPTY, keptId, dirty: false });
  const mounted = useRef(true);
  const inset = useKeyboardInset();
  useDayTurn(day, pending);

  const view = useMemo(() => draftOf(text, edits), [text, edits]);
  const { rows, left, beyond } = view;
  const ready = rows.filter((r) => missingOf(r.state) === null);
  const stopOf = (r: SplitRow): Stop | null => (stopped[r.id]?.said === sayOf(r) ? stopped[r.id] : null);
  const held = ready.filter((r) => {
    const s = stopOf(r);
    return s !== null && "ideaId" in s;
  });
  const heavy = useMemo(() => needsPeople(text), [text]);
  // Written into a card, it is asked about too; the card was made by hand, so it can still be saved.
  const people = useMemo(() => heavy || edits.some((e) => e.state !== null && needsPeople(wordsOf(e.state))), [heavy, edits]);
  const waits = heavy && !asked;
  const going = waits ? [] : ready.filter((r) => !held.includes(r)).slice(0, SPLIT_MAX_CARDS);
  const dropped = edits.filter((e) => e.state === null && e.at !== null);

  // ── Kept on this device ────────────────────────────────────────────────
  const flush = useCallback(() => {
    const l = latest.current;
    if (!l.dirty) return;
    l.dirty = false;
    writeSplitDraft(l.draft, l.keptId);
  }, []);
  const change = useCallback((next: (d: SplitDraft) => SplitDraft) => {
    setDraft((d) => {
      const n = next(d);
      if (n.place && !n.edits.some((e) => e.at === null)) n.place = null;
      latest.current.draft = n;
      latest.current.dirty = true;
      return n;
    });
  }, []);

  /** The address the box was last filled for: a note's id, or null; undefined before the first time. */
  const filledFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (filledFor.current === (keptId ?? null)) return;
    const first = filledFor.current === undefined;
    if (!first) flush();
    // Typed on a slow phone before the page was ready: kept, on a line of its own.
    const early = first ? (box.current?.value ?? "") : "";
    filledFor.current = keptId ?? null;
    const kept = readSplitDraft(keptId);
    const sheet = keptId ? null : takeIdeaHandoff();
    let start = sheet ? withHandoff(kept, sheet) : (kept ?? { ...EMPTY, text: noteText });
    const typed = early.trim() && early !== noteText && early !== start.text;
    if (typed) start = !kept && !sheet ? { ...start, text: early } : joinDraft(start, { text: early, edits: [] });
    latest.current = { draft: start, keptId, dirty: Boolean(typed) };
    // The sheet's line is handed over once: kept here from now on.
    if (sheet) writeSplitDraft(start);
    setDraft(start);
    setNoteId(draftId);
    setStopped({});
    setRemoved(null);
    setSaved(null);
    setError(null);
    setEditing(null);
    setBack(Boolean(kept) && !sheet);
    setAsked(false);
    setLoaded(true);
    requestAnimationFrame(() => {
      // "Add an answer": straight into it.
      const asks = keptId ? form.current?.querySelectorAll<HTMLElement>(".sp-card") : null;
      const answer = asks?.length === 1 ? asks[0].querySelector<HTMLElement>(".sp-answer") : null;
      if (answer) {
        answer.focus({ preventScroll: true });
        answer.scrollIntoView({ block: "center" });
        return;
      }
      const el = box.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    });
  }, [keptId, draftId, noteText, flush]);

  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(flush, ADD_AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, loaded, flush]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const onHidden = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
      flush();
    };
  }, [flush]);

  // ── Typing ─────────────────────────────────────────────────────────────
  const setText = useCallback(
    (next: string) => {
      setSaved(null);
      setError(null);
      setRemoved(null);
      // Asked for of other words.
      if (!needsPeople(next)) setAsked(false);
      change((d) => ({ ...d, text: next, edits: retype(d.edits, d.text, next) }));
    },
    [change]
  );
  const autocorrect = useAutocorrect(setText);
  const { registerField, suggestions, accept, bind, visible, flush: flushWords } = useWordComplete(vocabulary, { mayFlush: () => !pending });

  // ── The cards ──────────────────────────────────────────────────────────
  function put(row: SplitRow, state: AddContentState | null, bare = row.bare) {
    // The save under way was sent with these words: they change again once it has answered.
    if (pending) return;
    change((d) => {
      // A row whose sentence is gone is only this edit: dropped, it is over.
      if (!state && row.at === null) return { ...d, edits: d.edits.filter((e) => e.id !== row.id) };
      // In its own place: a card must not move while it is typed in.
      const next = editOf({ ...row, bare }, state);
      return { ...d, edits: d.edits.some((e) => e.id === row.id) ? d.edits.map((e) => (e.id === row.id ? next : e)) : [...d.edits, next] };
    });
    unstop(row.id);
    setSaved(null);
    setRemoved(null);
  }
  const unstop = (id: string) =>
    setStopped((s) => {
      if (!(id in s)) return s;
      const { [id]: _gone, ...rest } = s;
      void _gone;
      return rest;
    });

  function drop(row: SplitRow) {
    if (pending) return;
    const at = rows.findIndex((r) => r.id === row.id);
    const next = rows[at + 1] ?? rows[at - 1];
    const was = edits.findIndex((e) => e.id === row.id);
    put(row, null);
    setRemoved({ id: row.id, had: edits[was] ?? null, at: was });
    if (editing === row.id) setEditing(null);
    announce("Card removed");
    // The button under the finger is gone: on to the next card's, else back to the text.
    requestAnimationFrame(() => (next ? form.current?.querySelector<HTMLElement>(`[data-drop="${next.id}"]`) : box.current)?.focus({ preventScroll: true }));
  }

  /** The last one removed, or with no card left, all of them. */
  function bringBack() {
    if (pending) return;
    change((d) => {
      if (!removed) return { ...d, edits: d.edits.filter((e) => e.state !== null) };
      const edits = d.edits.filter((e) => e.id !== removed.id);
      if (removed.had) edits.splice(removed.at, 0, removed.had);
      return { ...d, edits };
    });
    setRemoved(null);
    announce("Card back");
    box.current?.focus({ preventScroll: true });
  }

  // ── Save ───────────────────────────────────────────────────────────────
  function save(which: readonly SplitRow[], anyway = false) {
    if (pending || which.length === 0) return;
    setError(null);
    setSaved(null);
    setRemoved(null);
    const from = keptId;
    flush();
    // What an earlier save left behind goes where the rest of its idea went.
    const beside = !fieldId && draft.place && which.every((r) => r.at === null) ? draft.place : null;
    // The first card of a note is the note: it keeps its id, so its link keeps working.
    const taken = new Set(sentAs.current.values());
    const cards = which.map((r) => {
      const has = sentAs.current.get(r.id);
      const id = has ?? (noteId && !taken.has(noteId) ? noteId : newId());
      taken.add(id);
      sentAs.current.set(r.id, id);
      return { id, content: contentOfAddState(savedState(r))!, anyway };
    });
    const rowOf = new Map(which.map((r, i) => [cards[i].id, r]));
    setPending(true);
    void (async () => {
      const res = await reach(
        () => saveIdeaCards({ cards, fieldId: fieldId || beside?.fieldId || undefined, domainId: (fieldId ? domainId : beside?.domainId) || undefined, draftId: noteId, topic: view.topic, collectionLabel: collection }),
        "Couldn't reach the server. Your cards are still here. Try again."
      ).finally(() => setPending(false));
      // The page may be on something else by now: another note, or gone.
      const here = () => mounted.current && filledFor.current === (from ?? null);
      if ("ok" in res || res.status === "error") {
        if (!here()) return;
        if (!("ok" in res) && beside) {
          change((d) => ({ ...d, place: null }));
          setError("The Topic the others went to is gone. Save again to have a place found.");
        } else setError("ok" in res ? res.error : res.message);
        return;
      }
      const done = new Set<string>();
      const stops: typeof stopped = {};
      let first: string | null = null;
      for (const c of res.cards) {
        const row = rowOf.get(c.id);
        if (!row) continue;
        if (c.status === "saved") {
          done.add(row.id);
          first ??= c.ideaId;
          sentAs.current.delete(row.id);
        } else stops[row.id] = { said: sayOf(row), ...(c.status === "owned" ? { ideaId: c.ideaId, label: c.label, relation: c.relation, answer: c.answer } : { message: c.message }) };
      }
      // The note's id can have gone to another card than the one that asked for it: that one gets its own next time.
      const used = new Set(res.cards.flatMap((c) => (c.status === "saved" ? [c.ideaId] : [])));
      for (const [row, id] of sentAs.current) if (used.has(id)) sentAs.current.delete(row);
      if (here()) setStopped((s) => ({ ...Object.fromEntries(Object.entries(s).filter(([id]) => !done.has(id))), ...stops }));
      if (done.size === 0) {
        if (!here()) return;
        announce("Nothing saved yet. Look at the cards marked.");
        const first = which.find((r) => r.id in stops);
        if (first) requestAnimationFrame(() => form.current?.querySelector(`[data-card="${first.id}"]`)?.scrollIntoView({ block: "center" }));
        return;
      }
      // What was saved leaves the box; every other card stands by itself from here, and the words no card came from stay.
      const rest = rows.filter((r) => !done.has(r.id)).map((r): SplitEdit => ({ ...editOf(r, r.state), at: null }));
      const next: SplitDraft = { text: [...left, beyond].filter(Boolean).join("\n\n"), edits: rest, sheetText: null, place: rest.length > 0 && res.place ? { fieldId: res.place.fieldId, domainId: res.place.domainId } : null };
      const n = `${done.size} card${done.size === 1 ? "" : "s"}`;
      const brought = broughtWords(res);
      const told = `${n} saved${res.place ? ` in ${res.place.domainName}` : ""}, ${[brought, `${signedFigure(res.points)} review points`].filter(Boolean).join(", ")}`;
      // Before the line is said, which names the new level too.
      playBrought(res, people);
      if (draft.sheetText) clearSheetDraftIf(draft.sheetText);
      if (!here()) {
        // Left and changed since: what is there now is newer, and a card saved already is only marked as one you have.
        const now = readSplitDraft(from);
        if (!now || (now.text === draft.text && JSON.stringify(now.edits) === JSON.stringify(draft.edits))) writeSplitDraft(next, from);
        announce(told);
        return;
      }
      // The note is filed: what is left here is no longer it.
      if (from) writeSplitDraft(EMPTY, from);
      // An idea left unfinished before the note was opened comes back, above whatever the note left.
      const other = from ? readSplitDraft() : null;
      const merged = other ? { ...joinDraft(other, next), place: next.place } : next;
      writeSplitDraft(merged);
      latest.current = { draft: merged, keptId: undefined, dirty: false };
      setDraft(merged);
      setNoteId(undefined);
      setEditing(null);
      setBack(Boolean(other));
      autocorrect.clearRecent();
      setSaved({ count: done.size, brought, points: res.points, focus: res.focus, place: res.place, ideaId: done.size === 1 ? first : null });
      announce(told);
      requestAnimationFrame(() => {
        // Already in the next card's answer: left there.
        if (!document.activeElement?.closest(".sp-card")) {
          window.scrollTo({ top: 0 });
          box.current?.focus({ preventScroll: true });
        }
        void mark({ kind: "idea-created", id: `ideas:${first ?? ""}`, text: `${n} saved`, amount: { kind: "pts", value: res.points }, from: saveButton.current, say: false });
      });
      flushWords();
      // A router call straight after an awaited action can be lost, so it waits a turn.
      setTimeout(() => {
        if (!here()) return;
        if (from) {
          filledFor.current = null;
          router.replace("/add", { scroll: false });
        } else router.refresh();
      }, 0);
    })();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!isKey(e.nativeEvent, SAVE_KEY) || e.repeat || document.querySelector(MODAL_OPEN_SELECTOR)) return;
    e.preventDefault();
    save(going);
  }

  const field = fields.find((f) => f.id === fieldId);
  const unready = rows.length - ready.length;
  const place = field ? (field.domains.find((d) => d.id === domainId)?.name ?? field.name) : null;

  return (
    <form
      ref={form}
      className="cf add-form sp"
      data-kb={inset > 0 ? "" : undefined}
      style={{ "--kb": `${inset}px` } as React.CSSProperties}
      onKeyDown={onKeyDown}
      onSubmit={(e) => e.preventDefault()}
    >
      {saved && (
        <div className="cf-done">
          <span className="cf-ok" aria-hidden="true">
            <Icon name="check" />
          </span>
          <div className="cf-done-t">
            <p>
              {saved.count} card{saved.count === 1 ? "" : "s"} saved
            </p>
            <p className="t-meta">
              {saved.brought && `${saved.brought} · `}
              <Amount kind="pts" value={saved.points} />
              {saved.focus && ` (focus ×${formatNumber(saved.focus.multiplier, 2)})`}
              {saved.place && ` · ${saved.place.fieldName} › ${saved.place.domainName}${saved.place.made ? " (new)" : ""}`} · due now
            </p>
          </div>
          <Button variant="quiet" href={saved.ideaId ? `/library/${saved.ideaId}` : "/library"}>
            Open
          </Button>
        </div>
      )}
      {back && (
        <div className="cf-done">
          <p className="cf-done-t t-meta" role="status">
            Your unfinished idea is back
          </p>
          <Button
            variant="quiet"
            onClick={() => {
              change(() => ({ ...EMPTY, text: noteId ? noteText : "" }));
              setStopped({});
              setRemoved(null);
              setEditing(null);
              setBack(false);
              box.current?.focus();
            }}
          >
            {noteId ? "Use the note" : "Clear"}
          </Button>
        </div>
      )}

      <div>
        <div className="cf-head">
          <label htmlFor={ids.text}>Your idea</label>
          <WordHintBar suggestions={suggestions} onPick={accept} visible={visible} />
        </div>
        <textarea
          id={ids.text}
          ref={box}
          className="st-input sp-box"
          rows={4}
          value={text}
          readOnly={pending}
          placeholder="Type or paste it as it comes. It turns into cards below."
          onChange={(e) => setText(e.target.value)}
          {...bind}
          onKeyUp={(e) => {
            autocorrect.onKeyUp(e);
            bind.onKeyUp();
          }}
          onFocus={(e) => {
            registerField(e.currentTarget);
            bind.onFocus();
          }}
        />
        {autocorrect.recent.length > 0 && (
          <p className="t-meta sp-under" aria-live="polite">
            Fixed {autocorrect.recent.map((c) => `${c.from} → ${c.to}`).join(", ")}. Ctrl+Z undoes it.
          </p>
        )}
        {noteId && <p className="t-meta sp-under">Saving files your note.</p>}
        {beyond && <p className="t-meta sp-under">That is a lot at once. The first part is below; the rest comes up after you save it.</p>}
      </div>

      {people && <People />}
      {waits && (
        <div className="cf-acts">
          <Button
            variant="secondary"
            onClick={() => {
              setAsked(true);
              announce("The cards are below");
            }}
          >
            Make cards of it
          </Button>
        </div>
      )}

      {!waits && (removed || (rows.length === 0 && dropped.length > 0)) && (
        <div className="cf-done">
          <p className="cf-done-t t-meta">{removed ? "Card removed" : dropped.length === 1 ? "You removed this card" : `You removed these ${dropped.length} cards`}</p>
          <Button variant="quiet" disabled={pending} onClick={bringBack}>
            {removed ? "Undo" : "Bring back"}
          </Button>
        </div>
      )}
      {!waits && rows.length > 0 && (
        <section aria-label="Cards">
          <div className="sp-top">
            <h2>
              {rows.length} card{rows.length === 1 ? "" : "s"}
            </h2>
            {rows.some((r) => r.state.type === "CLOZE" && r.id !== editing) && <p className="t-meta">Tap a word to hide or show it.</p>}
          </div>
          <ol className="sp-list">
            {rows.map((r, i) => (
              <CardRow
                key={r.id}
                row={r}
                n={i + 1}
                open={editing === r.id}
                stop={stopOf(r)}
                busy={pending}
                onOpen={(open) => setEditing(open ? r.id : null)}
                onChange={(s, bare) => put(r, s, bare)}
                onDrop={() => drop(r)}
                onAnyway={() => save([r], true)}
              />
            ))}
          </ol>
        </section>
      )}
      {!waits && left.length > 0 && <p className="t-meta sp-under">No card from: {left.join(" · ")}</p>}

      <details className="cf-more" open={Boolean(initialFieldId) || undefined}>
        <summary>
          Where it goes <Icon name="chev" />
          <span className="cf-aside">{place ?? (fields.length === 0 ? "General" : "Found for you")}</span>
        </summary>
        <div className="cf-more-body">
          <div>
            {/* With no Field yet there is nothing to choose: the first card makes General. */}
            {fields.length > 0 && (
              <div className="cf-two">
                <div>
                  <label className="cf-label" htmlFor={ids.field}>
                    Field
                  </label>
                  <div className="cf-select">
                    <select
                      id={ids.field}
                      className="st-input"
                      value={fieldId}
                      onChange={(e) => {
                        setFieldId(e.target.value);
                        setDomainId("");
                      }}
                    >
                      <option value="">Find it</option>
                      {fields.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <Icon name="chev" />
                  </div>
                </div>
                <div>
                  <label className="cf-label" htmlFor={ids.domain}>
                    Topic
                  </label>
                  <div className="cf-select">
                    <select id={ids.domain} className="st-input" value={domainId} disabled={!field} onChange={(e) => setDomainId(e.target.value)}>
                      <option value="">Find it</option>
                      {field?.domains.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <Icon name="chev" />
                  </div>
                </div>
              </div>
            )}
            <p className="t-meta">
              {fields.length === 0
                ? "Your first cards go to a field called General. You can sort them later."
                : focus
                  ? `Today's focus, ${focus.fieldName}, pays ×${formatNumber(focus.multiplier, 2)} review points.`
                  : "The cards of one idea stay together in one Topic."}
            </p>
          </div>
          <div>
            <h3>Collection</h3>
            <Segmented value={collection} options={COLLECTIONS} onChange={setCollection} label="Collection" />
          </div>
        </div>
      </details>

      <div className="add-sticky cf-bar">
        {error && (
          <p className="st-error" role="alert">
            {error}
          </p>
        )}
        {!waits && held.length > 0 && <p className="t-meta">{held.length === 1 ? "1 card is like one you have. Save it anyway or drop it." : `${held.length} cards are like ones you have. Save them anyway or drop them.`}</p>}
        {waits && <p className="t-meta">{PEOPLE_KEPT}</p>}
        {!waits && unready > 0 && <p className="t-meta">{unready === 1 ? "1 card still needs something. It stays here." : `${unready} cards still need something. They stay here.`}</p>}
        {!waits && (
          <button
            ref={saveButton}
            type="button"
            onClick={() => save(going)}
            className={buttonClass("primary", "lg", false, "cf-create")}
            disabled={pending || going.length === 0}
            aria-keyshortcuts={ariaKeysOf("idea-create")}
            // Focus stays in the text, so the phone's keyboard is still up for the next idea.
            onMouseDown={(e) => e.preventDefault()}
          >
            {pending ? "Saving…" : going.length === 0 ? "Save" : `Save ${going.length} card${going.length === 1 ? "" : "s"}`}
            <span className="kbd" aria-hidden="true">
              {SAVE_KEY}
            </span>
          </button>
        )}
      </div>
    </form>
  );
}

function CardRow({
  row,
  n,
  open,
  stop,
  busy,
  onOpen,
  onChange,
  onDrop,
  onAnyway,
}: {
  row: SplitRow;
  n: number;
  open: boolean;
  stop: Stop | null;
  busy: boolean;
  onOpen: (open: boolean) => void;
  onChange: (s: AddContentState, bare?: boolean) => void;
  onDrop: () => void;
  onAnyway: () => void;
}) {
  const s = row.state;
  const missing = missingOf(s);
  const under = headOn({ ...row, bare: false });
  const root = useRef<HTMLLIElement | null>(null);
  // Only the answer is missing: it is asked for right here, no Edit needed.
  const ask = !open && s.type === "SHORT" && s.shortQuestion.trim() !== "" && s.shortAnswer.trim() === "";
  const [asking, setAsking] = useState(ask);
  if (ask && !asking) setAsking(true);
  const answering = asking && !open && s.type === "SHORT";
  const differs = stop && "ideaId" in stop ? DIFFERS[stop.relation] : undefined;
  return (
    <li ref={root} className="sp-card" data-card={row.id} data-missing={missing ? "" : undefined}>
      <div className="sp-row">
        <div className="sp-kind">
          <select aria-label={`Card ${n}: kind of question`} value={isSplitFormat(s.type) ? s.type : "SHORT"} onChange={(e) => {
              const next = formatCard(row, s, e.target.value as SplitFormat);
              onChange(next);
              // Its own boxes, when the new kind needs something the old one didn't have. A question asks for its answer right here.
              if (missingOf(next) && next.type !== "SHORT" && next.type !== "CLOZE") onOpen(true);
            }}
          >
            {SPLIT_FORMATS.map((f) => (
              <option key={f} value={f}>
                {FORMAT_NAME[f]}
              </option>
            ))}
          </select>
          <Icon name="chev" />
        </div>
        <Button
          variant="quiet"
          aria-expanded={open}
          aria-label={open ? `Card ${n}: done editing` : `Edit card ${n}`}
          onClick={() => {
            onOpen(!open);
            setAsking(false);
            if (!open) requestAnimationFrame(() => root.current?.querySelector<HTMLElement>("textarea, .sp-edit input")?.focus());
          }}
        >
          {open ? "Done" : "Edit"}
        </Button>
        <Button variant="quiet" className="cf-x" data-drop={row.id} aria-label={`Remove card ${n}`} onClick={onDrop}>
          <Icon name="x" />
        </Button>
      </div>

      {open ? (
        <>
          <CardEditor s={s} busy={busy} onChange={onChange} />
          {under && (
            <div className="sp-head">
              <p className="t-meta">{row.bare ? `Heading left out: ${under}` : `In front: ${under}`}</p>
              <Button variant="quiet" disabled={busy} onClick={() => onChange(s, !row.bare)}>
                {row.bare ? "Put it back" : "Leave it out"}
              </Button>
            </div>
          )}
        </>
      ) : (
        <CardFace s={s} head={headOn(row)} onChange={onChange} hideAnswer={answering} />
      )}
      {answering && (
        <textarea
          className="st-input sp-answer"
          rows={1}
          aria-label={`Card ${n}: answer`}
          placeholder="Your answer"
          readOnly={busy}
          value={s.shortAnswer}
          onChange={(e) => onChange({ ...s, shortAnswer: e.target.value })}
        />
      )}
      {missing && !answering && <p className="t-meta sp-need">{missing}</p>}

      {stop && ("message" in stop ? (
        <p className="st-error" role="alert">
          {stop.message}
        </p>
      ) : (
        <div className="sp-own">
          <p className="t-meta" role="status">
            {differs ?? "You already have this"}:{" "}
            <Link className="link" href={`/library/${stop.ideaId}`}>
              {stop.label}
            </Link>
            {differs && stop.answer && ` (${stop.answer.length > 120 ? `${stop.answer.slice(0, 120)}…` : stop.answer})`}
          </p>
          <div className="cf-acts">
            {differs ? (
              <>
                <Button variant="secondary" disabled={busy} onClick={onAnyway}>
                  Save it too
                </Button>
                <Button variant="quiet" disabled={busy} onClick={onDrop}>
                  Drop it
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" disabled={busy} onClick={onDrop}>
                  Drop it
                </Button>
                <Button variant="quiet" disabled={busy} onClick={onAnyway}>
                  Save anyway
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
    </li>
  );
}

/** The card as a review will hold it, answer in view. */
function CardFace({ s, head, onChange, hideAnswer }: { s: AddContentState; head: string; onChange: (s: AddContentState) => void; hideAnswer: boolean }) {
  const front = head ? `${head}: ` : "";
  const items = (list: readonly string[]) => list.map((x) => x.trim()).filter(Boolean);
  switch (s.type) {
    case "CLOZE":
      return (
        <p className="sp-cloze">
          {front}
          {clozeWords(s.clozeText).map((w, i, all) => (
            <span key={i}>
              {w.blank !== null && all[i - 1]?.blank === w.blank ? <span className="sp-gap">{w.lead}</span> : w.lead}
              <span className={/^\S/.test(w.tail) && w.text.length <= 24 ? "sp-nb" : undefined}>
                <button
                  type="button"
                  className="sp-w"
                  aria-pressed={w.blank !== null}
                  data-from={w.blank !== null && all[i - 1]?.blank !== w.blank ? "" : undefined}
                  data-to={w.blank !== null && all[i + 1]?.blank !== w.blank ? "" : undefined}
                  onClick={() => onChange({ ...s, clozeText: toggleBlank(s.clozeText, i) })}
                >
                  {w.text}
                </button>
                {/^\S*/.exec(w.tail)![0]}
              </span>
              {w.tail.replace(/^\S+/, "")}
            </span>
          ))}
        </p>
      );
    case "SHORT":
      return (
        <>
          <p className="sp-q">{front}{s.shortQuestion || "No question yet"}</p>
          {!hideAnswer && s.shortAnswer.trim() && <p className="sp-a">{displayShortAnswer(s.shortAnswer)}</p>}
        </>
      );
    case "NUMERIC":
      return (
        <>
          <p className="sp-q">{front}{s.numericPrompt || "No question yet"}</p>
          <p className="sp-a">
            {[s.numericValue, s.numericUnit].filter(Boolean).join(" ")}
            {Number(s.numericTolerance) > 0 && <span className="sp-tol"> give or take {s.numericTolerance}</span>}
          </p>
        </>
      );
    case "FORMULA":
      return (
        <>
          <p className="sp-q">{front}{s.formulaQuestion || "No question yet"}</p>
          <p className="sp-a num">{s.formulaAnswer}</p>
        </>
      );
    default: {
      const ordered = s.type === "ORDER";
      const List = ordered ? "ol" : "ul";
      return (
        <>
          <p className="sp-q">{front}{(ordered ? s.orderPrompt : s.listPrompt) || "No question yet"}</p>
          <List className="sp-a sp-items">
            {items(ordered ? s.orderItems : s.listItems).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </List>
        </>
      );
    }
  }
}

function CardEditor({ s, busy, onChange }: { s: AddContentState; busy: boolean; onChange: (s: AddContentState) => void }) {
  const id = useId();
  const area = (key: "shortQuestion" | "shortAnswer" | "clozeText" | "numericPrompt" | "listPrompt" | "orderPrompt" | "formulaQuestion", label: string, hint?: string) => (
    <div>
      <label className="cf-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <textarea id={`${id}-${key}`} className="st-input" rows={1} readOnly={busy} value={s[key]} aria-describedby={hint ? `${id}-${key}-h` : undefined} onChange={(e) => onChange({ ...s, [key]: e.target.value })} />
      {hint && (
        <p className="t-meta sp-under" id={`${id}-${key}-h`}>
          {hint}
        </p>
      )}
    </div>
  );
  const line = (key: "numericValue" | "numericUnit" | "numericTolerance" | "formulaAnswer", label: string, decimal = false) => (
    <div>
      <label className="cf-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input id={`${id}-${key}`} type="text" readOnly={busy} enterKeyHint="done" inputMode={decimal ? "decimal" : undefined} className={key === "formulaAnswer" ? "st-input num" : "st-input"} value={s[key]} onChange={(e) => onChange({ ...s, [key]: e.target.value })} />
    </div>
  );
  /** Items as lines: Enter makes the next one, and moving a line moves the step. */
  const lines = (key: "listItems" | "orderItems", label: string) => (
    <div>
      <label className="cf-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <textarea
        id={`${id}-${key}`}
        className="st-input"
        rows={3}
        readOnly={busy}
        value={s[key].join("\n")}
        onChange={(e) => {
          const next = e.target.value.split("\n");
          while (next.length < 2) next.push("");
          onChange({ ...s, [key]: next });
        }}
      />
    </div>
  );
  return (
    <div className="sp-edit">
      {s.type === "CLOZE" && area("clozeText", "Sentence", "The words in {{ }} are hidden.")}
      {s.type === "SHORT" && (
        <>
          {area("shortQuestion", "Question")}
          {area("shortAnswer", "Answer")}
        </>
      )}
      {s.type === "NUMERIC" && (
        <>
          {area("numericPrompt", "Question")}
          <div className="cf-three">
            {line("numericValue", "Number", true)}
            {line("numericUnit", "Unit")}
            {line("numericTolerance", "Give or take", true)}
          </div>
        </>
      )}
      {s.type === "LIST" && (
        <>
          {area("listPrompt", "Question")}
          {lines("listItems", "Items, one on each line")}
        </>
      )}
      {s.type === "ORDER" && (
        <>
          {area("orderPrompt", "Question")}
          {lines("orderItems", "Steps in order, one on each line")}
        </>
      )}
      {s.type === "FORMULA" && (
        <>
          {area("formulaQuestion", "Question")}
          {line("formulaAnswer", "Formula")}
        </>
      )}
    </div>
  );
}
