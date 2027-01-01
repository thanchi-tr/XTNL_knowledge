"use client";

/** Small treats: the ones a chest held, with "Took it" to tick, and the user's own, which a chest can hold later. */
import { useRef, useState } from "react";
import { announce } from "@/lib/celebrate";
import type { CollectionView, TreatView } from "@/lib/collection-types";
import { needsPeople } from "@/lib/mind-support";
import { People } from "@/components/mind/People";
import "@/components/mind/people.css";
import { dateWords } from "./collection-words";
import { SAVE_FAILED, type CollectionActions } from "./actions";
import { More } from "./More";

/** A UUID v4, on plain http in the house too: randomUUID is there on a secure page alone. */
function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

const TITLE_MIN = 2;
const TITLE_MAX = 60;

function Treat({ treat, onTook }: { treat: TreatView; onTook: CollectionActions["tookTreat"] }) {
  const [said, setSaid] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = said ?? treat.taken;
  async function flip() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await onTook(treat.day, !on).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSaid(res.value.on);
  }
  return (
    <li className="co-line" data-done={on ? "" : undefined}>
      <span className="co-line-t">
        <b>{treat.title}</b>
        <small>{dateWords(treat.day)}</small>
        {error && (
          <span className="rw-err" role="alert">
            {error}
          </span>
        )}
      </span>
      <button type="button" className="co-act" aria-pressed={on} aria-label={`Took it: ${treat.title}`} aria-disabled={busy || undefined} onClick={() => void flip()}>
        Took it
      </button>
    </li>
  );
}

export function Treats({ treats, own, actions }: { treats: readonly TreatView[]; own: CollectionView["own"]; actions: Pick<CollectionActions, "tookTreat" | "addTreat" | "removeTreat"> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Added or removed here, until the page comes back with it. */
  const [added, setAdded] = useState<readonly { id: string; title: string }[]>([]);
  const [gone, setGone] = useState<readonly string[]>([]);
  const id = useRef<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const mine = [...own, ...added.filter((a) => !own.some((o) => o.id === a.id))].filter((o) => !gone.includes(o.id));
  const title = text.trim().replace(/\s+/g, " ");

  async function add() {
    if (busy || title.length < TITLE_MIN) return;
    setBusy(true);
    setError(null);
    // One id for one treat: a retry after a lost answer adds it once.
    const key = (id.current ??= newId());
    const res = await actions.addTreat(key, title).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    id.current = null;
    setAdded((a) => [...a, { id: res.value.id, title }]);
    setText("");
    announce(`${title}, added`);
  }
  async function remove(one: { id: string; title: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await actions.removeTreat(one.id).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setGone((g) => [...g, one.id]);
    announce(`${one.title}, removed`);
    // Its row went, and the focus with it.
    field.current?.focus({ preventScroll: true });
  }
  return (
    <>
      {treats.length > 0 && (
        <More all={treats} of="treats">
          {(some) => (
            <ul className="co-lines">
              {some.map((t) => (
                <Treat key={t.day} treat={t} onTook={actions.tookTreat} />
              ))}
            </ul>
          )}
        </More>
      )}
      <h3 className="co-h3">Your own</h3>
      <p className="co-meta">A chest can hold one of these.</p>
      <form
        className="co-add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input ref={field} aria-label="Something you would enjoy" placeholder="Something you would enjoy" value={text} maxLength={TITLE_MAX} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="co-act" disabled={title.length < TITLE_MIN} aria-disabled={busy || undefined}>
          Add
        </button>
      </form>
      {/* Words about wanting to die or self-harm: people first, and what was typed stays. */}
      {needsPeople(text) && <People />}
      {error && (
        <p className="rw-err" role="alert">
          {error}
        </p>
      )}
      {mine.length > 0 && (
        <ul className="co-lines">
          {mine.map((o) => (
            <li key={o.id} className="co-line">
              <span className="co-line-t">
                <b>{o.title}</b>
              </span>
              <button type="button" className="co-act" data-quiet="" aria-label={`Remove ${o.title}`} aria-disabled={busy || undefined} onClick={() => void remove(o)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
