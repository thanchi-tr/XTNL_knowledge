"use client";

/**
 * The one box behind +: a line is read as it is typed (lib/now-box, rules only), the preview says what saving it will do,
 * and Enter does it. Nothing is saved before that. What is typed stays until it is saved: closing the box, a lost
 * connection, a reload all keep it.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { findAnything, type Found } from "@/app/actions/now";
import { bareTask, canBeGoal, canBeMood, dayOf, kindOf, many, readBox, spanOf, NO_EDITS, TRIES, type BoxContext, type BoxEdits, type BoxKind, type Reading } from "@/lib/now-box";
import { shiftReverted, type CaptureSpan } from "@/lib/capture-parse";
import { PASS_WORDS, noExactLine, type SearchPass } from "@/lib/brain-search";
import { needsPeople } from "@/lib/mind-support";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { newKeys, saveBox, type Saved, type SaveKeys, type SaveWith } from "./now-saves";

const DRAFT_KEY = "xtnl:now:draft";
const LABEL = "Write, do or find anything";
/** The same box, opened to write a card. */
export const LEARN_TITLE = "What did you learn today?";
/** Offered only when the line reads as one: what they need is in its words. */
const SPECIAL: Partial<Record<BoxKind, string>> = { tick: "Tick off", weight: "Weight", lift: "Training", walk: "Training", mood: "Mood", place: "Place" };
const FIND_WAIT_MS = 250;
const FOUND_AS: Readonly<Record<Found["kind"], string>> = { card: "Card", note: "Note", task: "Task", goal: "Goal", place: "Place" };
const DAYS = [
  ["Today", " today"],
  ["Tomorrow", " tomorrow"],
  ["Every day", " every day"],
] as const;

/** What the box holds: the words, and what was changed about their reading (answers, cards left out). */
export interface Draft {
  text: string;
  edits: BoxEdits;
}
export const NO_DRAFT: Draft = { text: "", edits: NO_EDITS };
export const readDraft = (): Draft => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    const { text, answers, drop, saved } = (raw ?? {}) as Record<string, unknown>;
    if (typeof text !== "string") return NO_DRAFT;
    const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    const pairs = answers && typeof answers === "object" ? Object.entries(answers).filter((e): e is [string, string] => typeof e[1] === "string") : [];
    return { text, edits: { cut: [], drop: words(drop), saved: words(saved), answers: Object.fromEntries(pairs) } };
  } catch {
    return NO_DRAFT;
  }
};
export const keepDraft = ({ text, edits: { answers, drop, saved } }: Draft) => {
  try {
    if (text.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ text, answers, drop, saved }));
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Private browsing: the text is kept while the page is open.
  }
};

/** The keys of a save that hasn't been answered, next to the words it was for. */
const KEYS_KEY = `${DRAFT_KEY}:keys`;
type HeldKeys = { of: string; keys: SaveKeys };
function keepKeys(held: HeldKeys | null) {
  try {
    if (held) localStorage.setItem(KEYS_KEY, JSON.stringify({ of: held.of, nonce: held.keys.nonce, parts: [...held.keys.parts] }));
    else localStorage.removeItem(KEYS_KEY);
  } catch {
    // Private browsing: they are kept while the page is open.
  }
}
/** `of`'s keys: the ones a save of the same words was tried with, or new ones. */
function keysFor(of: string, was: HeldKeys | null): HeldKeys {
  let parts = was?.keys.parts;
  let nonce = was?.of === of ? was.keys.nonce : undefined;
  if (!was) {
    try {
      const raw = JSON.parse(localStorage.getItem(KEYS_KEY) ?? "null") as { of?: unknown; nonce?: unknown; parts?: unknown } | null;
      const pairs = Array.isArray(raw?.parts) ? raw.parts.filter((p): p is [string, string] => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "string")) : [];
      parts = new Map(pairs);
      if (raw?.of === of && typeof raw.nonce === "string") nonce = raw.nonce;
    } catch {
      parts = undefined;
    }
  }
  const held: HeldKeys = { of, keys: newKeys(() => keepKeys(held), parts, nonce) };
  return held;
}

/** How much of the longer one the two share at their ends, 0 to 1. */
function alike(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let p = 0;
  while (p < max && a[p] === b[p]) p++;
  let s = 0;
  while (s < max - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return (p + s) / Math.max(a.length, b.length, 1);
}
/** A question whose words were touched up keeps the answer typed under it; another question does not get it. */
function carryAnswer(was: Reading | null, now: Reading | null, edits: BoxEdits): BoxEdits {
  if (was?.kind !== "card" || now?.kind !== "card") return edits;
  const gone = was.cards.filter((c) => !now.cards.some((n) => n.key === c.key));
  const come = now.cards.filter((c) => !was.cards.some((w) => w.key === c.key));
  if (gone.length !== 1 || come.length !== 1 || !edits.answers[gone[0].key] || come[0].content || alike(gone[0].question, come[0].question) < 0.6) return edits;
  const { [gone[0].key]: answer, ...rest } = edits.answers;
  return { ...edits, answers: { ...rest, [come[0].key]: answer } };
}

export interface NowBoxProps {
  open: boolean;
  /** Opened for a card: Card is picked, and it asks for one, until the box is emptied. */
  learn: boolean;
  onLearnOver: () => void;
  onClose: () => void;
  /** What the box holds; the screen owns it, so its + can show there is something in it. */
  draft: Draft;
  onDraft: (draft: Draft) => void;
  ctx: BoxContext;
  /** People to talk to, for a line about wanting to die or self-harm (mind-support.ts). */
  people: ReactNode;
  /** What a save needs from the screen (now-saves), without the keys, which are the text's own. */
  tools: Omit<SaveWith, "keys" | "anyway">;
  /** False when nothing may be sent now (the day has ended). */
  ready: () => boolean;
  /** `more`: part of it stays in the box, which stays open. */
  onSaved: (reading: Reading, saved: Extract<Saved, { ok: true }>, more: boolean) => void;
  /** A save that failed after the box was closed. */
  onFailed: (error: string) => void;
  /** Bring a found task to the front; false when it isn't on this screen (then its page opens). */
  canFront: (taskId: string) => boolean;
  onFront: (taskId: string) => void;
}

export function NowBox({ open, learn, onLearnOver, onClose, draft, onDraft, ctx, people, tools, ready, onSaved, onFailed, canFront, onFront }: NowBoxProps) {
  const id = useId();
  const { text, edits } = draft;
  const area = useRef<HTMLTextAreaElement | null>(null);
  /** The kind that was tapped; "read": the line's own, whatever the box was opened for. */
  const [forced, setForced] = useState<BoxKind | "read" | null>(null);
  /** Card was tapped with the people to talk to on the screen. */
  const [sure, setSure] = useState(false);
  // Opened for a card, or no longer: what was tapped before is not about this line.
  const [learnt, setLearnt] = useState(learn);
  if (learnt !== learn) {
    setLearnt(learn);
    setForced(null);
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ text: string; owned?: boolean } | null>(null);
  /** Said over what a save left in the box. */
  const [stays, setStays] = useState<string | null>(null);
  const keys = useRef<HeldKeys | null>(null);
  const busy = useRef(false);
  const openNow = useRef(open);
  useEffect(() => {
    openNow.current = open;
  }, [open]);

  const typed = text.trim();
  const auto = useMemo(() => (open && typed ? kindOf(typed, ctx) : null), [open, typed, ctx]);
  // Shown whatever kind is picked, and before anything is saved. Opened for a card or not, such a line is none by itself.
  const heavy = useMemo(() => open && needsPeople(typed), [open, typed]);
  const pick = forced === "read" ? null : (forced ?? (learn && !heavy ? "card" : null));
  const kind = auto && (pick ?? auto);
  const reading = useMemo(() => (kind ? readBox(typed, kind, ctx, edits) : null), [kind, typed, ctx, edits]);
  const talk = heavy || (reading?.kind === "card" && reading.cards.some((c) => needsPeople(c.answer)));
  // With them on the screen, a card is saved only once Card is tapped: one picked before that was picked for other words.
  if (sure && !talk) setSure(false);
  const waits = talk && !sure && reading?.kind === "card";
  const find = useFound(open && reading?.kind === "find" ? reading.q : "");

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text, open]);

  const put = (next: Draft) => {
    onDraft(next);
    keepDraft(next);
  };
  const setEdits = (next: BoxEdits) => put({ text, edits: next });
  /** What is typed from here on is another save, whatever it says. */
  function dropKeys() {
    keys.current = null;
    keepKeys(null);
  }
  function write(next: string) {
    const t = next.trim();
    setError(null);
    setStays(null);
    if (!t) {
      setForced(null);
      onLearnOver();
      dropKeys();
      put(NO_DRAFT);
      return;
    }
    // A kind picked before the line said this was picked for another line.
    if (!heavy && needsPeople(t)) setForced(null);
    // Words turned back into text stay so while the typing goes on around them.
    const cut = edits.cut.length > 0 ? shiftReverted(bareTask(text), bareTask(next), [...edits.cut]) : [];
    const answered = Object.keys(edits.answers).length > 0;
    const now = answered ? readBox(t, pick ?? kindOf(t, ctx), ctx, edits) : null;
    put({ text: next, edits: { ...(answered ? carryAnswer(reading, now, edits) : edits), cut } });
  }
  const empty = () => write("");
  const focus = () => area.current?.focus({ preventScroll: true });

  async function save(anyway = false) {
    if (!reading || reading.bad || waits || busy.current || !ready()) return;
    busy.current = true;
    setSaving(true);
    setError(null);
    // The same words sent again are the same save: its keys are made once for them.
    const of = `${reading.kind}\n${typed}`;
    if (keys.current?.of !== of) keys.current = keysFor(of, keys.current);
    keepKeys(keys.current);
    const saved = await saveBox(reading, { ...tools, keys: keys.current.keys, anyway }).catch((): Saved => ({ ok: false, error: "Couldn't save that. Try again." }));
    busy.current = false;
    setSaving(false);
    if (saved.ok) {
      const rest = (saved.rest ?? ("rest" in reading ? reading.rest : "")).trim();
      if (saved.held) {
        // What was saved leaves the preview; what is here already waits for a word about it.
        const { held } = saved;
        const kept = reading.kind === "card" ? reading.cards.map((c) => c.key).filter((k) => !held.includes(k)) : [];
        setEdits({ ...edits, saved: [...edits.saved, ...kept] });
        setError({ text: held.length === 1 ? "You have this card already" : "You have these cards already", owned: true });
      } else if (rest) {
        dropKeys();
        write(rest);
        setStays(saved.said ? `${saved.said}. This is still to save` : "This is still to save");
        if (saved.note) setError({ text: saved.note });
      } else empty();
      onSaved(reading, saved, saved.held !== undefined || rest !== "");
      return;
    }
    setError({ text: saved.error, owned: saved.owned });
    if (!openNow.current) onFailed(saved.error);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void save();
  }

  const own = auto && SPECIAL[auto] ? auto : auto && canBeMood(typed) ? "mood" : null;
  // Four at most in the row: a line with a kind of its own is no goal.
  const goal = kind === "goal" || (own === null && auto !== "find" && canBeGoal(typed));
  const kinds: [BoxKind, string][] = [...(own ? [[own, SPECIAL[own]] as [BoxKind, string]] : []), ["card", "Card"], ["task", "Task"], ...(goal ? [["goal", "Goal"] as [BoxKind, string]] : []), ["find", "Find"]];
  const asks = learn ? LEARN_TITLE : LABEL;

  return (
    <Sheet open={open} onClose={onClose} title={asks} className="nw-box" id="nw-box">
      <div className="nw-box-in">
        <div className="nw-read">
          {stays && (
            <p className="nw-will" role="status">
              {stays}
            </p>
          )}
          {talk && people}
          {learn && !talk && <p className={reading ? "nw-will" : "nw-read-t nw-asks"}>{LEARN_TITLE}</p>}
          {!reading && !learn && (
            <>
              {/* A photo can't be typed. */}
              <Link className="nw-row nw-box-place" href="/places/new" prefetch={false}>
                <span className="nw-row-t">Check in at a place, with a photo</span>
                <Icon name="chev" size={16} />
              </Link>
              <p className="nw-will">Tap one to try it</p>
              <div className="nw-chips">
                {TRIES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="nw-chip"
                    onClick={() => {
                      write(t);
                      focus();
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </>
          )}
          {reading && reading.kind !== "find" && (
            <>
              <p className="nw-will" data-tone={reading.tone} role="status">
                {waits && !reading.bad ? "Nothing is saved or sent. Tap Card to save it as a card" : reading.will}
              </p>
              {reading.title && <p className="nw-read-t">{reading.title}</p>}
              {reading.more && <p className="nw-read-m">{reading.more}</p>}
            </>
          )}
          {reading?.kind === "task" && <TaskChips reading={reading} cut={edits.cut} onCut={(cut) => setEdits({ ...edits, cut })} onAdd={(w) => write(`${text.trimEnd()}${w}`)} today={ctx.today} />}
          {reading?.kind === "card" && <Cards reading={reading} edits={edits} onEdits={setEdits} onKey={onKey} />}
          {reading?.kind === "find" && <Results q={reading.q} will={reading.will} find={find} canFront={canFront} onFront={(id) => {
            empty();
            onFront(id);
          }} />}
        </div>
        {error && (
          <p className="nw-err" role="alert">
            {error.text}
            {error.owned && (
              <button type="button" className="nw-text" onClick={() => void save(true)}>
                Save anyway
              </button>
            )}
          </p>
        )}
        {reading && (
          <div className="nw-kinds" role="group" aria-label="What this is">
            {kinds.map(([k, name]) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setForced(SPECIAL[k] && k === auto ? "read" : k);
                  setSure(talk && k === "card");
                  setError(null);
                  focus();
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="nw-field">
          <textarea
            ref={area}
            id={id}
            className="nw-input"
            data-autofocus=""
            rows={1}
            aria-label={asks}
            placeholder={learn ? "Type it as it comes" : LABEL}
            enterKeyHint="done"
            value={text}
            readOnly={saving}
            onChange={(e) => write(e.target.value)}
            onKeyDown={onKey}
          />
          {text && !saving && (
            <button
              type="button"
              className="nw-clear"
              aria-label="Clear"
              onClick={() => {
                empty();
                focus();
              }}
            >
              <Icon name="x" size={18} />
            </button>
          )}
          {reading && !reading.bad && !waits && (
            <button type="button" className="nw-send" aria-label={saving ? "Saving" : "Save"} aria-busy={saving} disabled={saving} onClick={() => void save()}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 18V4M5 10l6-6 6 6" />
              </svg>
            </button>
          )}
        </div>
        {saving && (
          <p className="sr-only" role="status">
            Saving
          </p>
        )}
      </div>
    </Sheet>
  );
}

function TaskChips({ reading, cut, onCut, onAdd, today }: { reading: Extract<Reading, { kind: "task" }>; cut: readonly CaptureSpan[]; onCut: (cut: CaptureSpan[]) => void; onAdd: (words: string) => void; today: string }) {
  if (reading.parsed.length > 1)
    return (
      <ul className="nw-many">
        {reading.parsed.map((p, i) => (
          <li key={i}>
            <span>{p.title}</span>
            <small>{[p.doneNow ? "Done" : p.recurrence ? "Habit" : p.dueDay ? dayOf(p.dueDay, today) : "Anytime", p.estMinutes ? spanOf(p.estMinutes) : null].filter(Boolean).join(", ")}</small>
          </li>
        ))}
      </ul>
    );
  const p = reading.parsed[0];
  if (!p || reading.bad || reading.lines[0].text.startsWith("x ")) return null;
  const words = p.tokens.map((t) => ({ t, name: t.field === "compulsory" ? "Must" : t.label.replace(/^~/, "").replace(/ 20\d\d$/, "") }));
  const addDay = !p.dueDay && !p.recurrence && !p.doneNow && cut.length === 0;
  if (words.length === 0 && !addDay) return null;
  return (
    <div className="nw-chips">
      {words.map(({ t, name }) => (
        <button key={`${t.start}:${t.end}`} type="button" className="nw-chip on" aria-label={`${name}. Keep it as words instead`} onClick={() => onCut([...cut, { start: t.start, end: t.end }])}>
          {name}
          <Icon name="x" size={14} />
        </button>
      ))}
      {addDay &&
        DAYS.map(([name, w]) => (
          <button key={name} type="button" className="nw-chip" onClick={() => onAdd(w)}>
            + {name}
          </button>
        ))}
    </div>
  );
}

function Cards({ reading, edits, onEdits, onKey }: { reading: Extract<Reading, { kind: "card" }>; edits: BoxEdits; onEdits: (e: BoxEdits) => void; onKey: (e: KeyboardEvent) => void }) {
  const { cards, gone, left } = reading;
  return (
    <>
      <ul className="nw-cards">
        {cards.map((c) => {
          const asks = !c.content || edits.answers[c.key] !== undefined;
          return (
            <li key={c.key}>
              <div>
                <small>{c.type}</small>
                <p className={cards.length + gone === 1 ? "nw-read-t" : undefined}>{c.question}</p>
                {asks ? (
                  <input
                    className="nw-input nw-ans"
                    aria-label={`The answer to: ${c.question}`}
                    placeholder="Add the answer, or leave it for later"
                    value={edits.answers[c.key] ?? ""}
                    onChange={(e) => onEdits({ ...edits, answers: { ...edits.answers, [c.key]: e.target.value } })}
                    onKeyDown={onKey}
                  />
                ) : (
                  <p className="a">{c.answer}</p>
                )}
              </div>
              {cards.length + gone > 1 && (
                <button type="button" className="nw-clear" aria-label={`Leave out: ${c.question}`} onClick={() => onEdits({ ...edits, drop: [...edits.drop, c.key] })}>
                  <Icon name="x" size={16} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {gone > 0 && (
        <button type="button" className="nw-text" onClick={() => onEdits({ ...edits, drop: [] })}>
          Bring back {many(gone, "card")}
        </button>
      )}
      {left.length > 0 && <p className="nw-read-m">No card from: {left.join(", ")}</p>}
    </>
  );
}

type Find = { q: string; found: Found[]; more: number; pass: SearchPass } | { q: string; failed: true } | null;

/** The answer to the last words typed, a moment after the typing stops. */
function useFound(q: string): Find {
  const [state, setState] = useState<Find>(null);
  useEffect(() => {
    if (q.length < 2) return;
    let live = true;
    const t = window.setTimeout(() => {
      void findAnything(q)
        .catch(() => ({ ok: false as const }))
        .then((res) => {
          if (live) setState(res.ok ? { q, found: res.found, more: res.more, pass: res.pass } : { q, failed: true });
        });
    }, FIND_WAIT_MS);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q]);
  return state;
}

function Results({ q, will, find, canFront, onFront }: { q: string; will: string; find: Find; canFront: (id: string) => boolean; onFront: (id: string) => void }) {
  if (will) return <p className="nw-will">{will}</p>;
  if (!find) return <p className="nw-will">Looking…</p>;
  if ("failed" in find)
    return (
      <p className="nw-will" role="alert">
        Couldn&apos;t look that up. Check the connection and type it again.
      </p>
    );
  const count = find.found.length + find.more;
  return (
    <>
      <p className="nw-will" role="status">
        {find.q !== q ? "Looking…" : count === 0 ? `Nothing about “${q}” yet` : find.pass === "exact" ? many(count, "result") : `${noExactLine(q)} ${PASS_WORDS[find.pass]}:`}
      </p>
      <ul className="nw-cards">
        {find.found.map((f) => (
          <li key={`${f.kind}:${f.id}`}>
            <FoundRow f={f} front={f.kind === "task" && canFront(f.id) ? () => onFront(f.id) : null} />
          </li>
        ))}
      </ul>
      {find.more > 0 && (
        <Link className="nw-text" href={`/library?q=${encodeURIComponent(q)}`} prefetch={false}>
          {many(find.more, "more result")} in the Brain
        </Link>
      )}
    </>
  );
}

function FoundRow({ f, front }: { f: Found; front: (() => void) | null }) {
  const words = (
    <>
      <small>{FOUND_AS[f.kind]}</small>
      <p>{f.title}</p>
      {f.more && <p className="a">{f.more}</p>}
    </>
  );
  if (front)
    return (
      <button type="button" className="nw-hit" onClick={front}>
        {words}
        <span className="nw-now">Do it now</span>
      </button>
    );
  return f.href ? (
    <Link className="nw-hit" href={f.href} prefetch={false}>
      {words}
    </Link>
  ) : (
    <div className="nw-hit">{words}</div>
  );
}
