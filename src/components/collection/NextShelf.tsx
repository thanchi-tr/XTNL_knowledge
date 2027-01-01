"use client";

/**
 * "Next object from: Music" on the collection's page, for who owns Scout: once a week the shelf of the next object is picked.
 * Until it has come the pick can change; after that this is a line that says when the next one is made. With fewer than two
 * shelves to pick from there is no list, and it says so.
 *
 *   <NextShelf wish={view.wish} setWish={actions.setWish}/>
 */
import { useState } from "react";
import { announce } from "@/lib/celebrate";
import type { CollectionView, TopicId } from "@/lib/collection-types";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { SAVE_FAILED, type CollectionActions } from "./actions";
import { WISH_AFTER, wishLine } from "./collection-words";

export function NextShelf({ wish, setWish }: { wish: NonNullable<CollectionView["wish"]>; setWish: CollectionActions["setWish"] }) {
  const [open, setOpen] = useState(false);
  /** Saved here, until the page comes back with it. */
  const [saved, setSaved] = useState<{ id: TopicId; name: string } | null>(null);
  const [busy, setBusy] = useState<TopicId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = saved ?? wish.topic;
  const line = wishLine(saved ? { ...wish, topic: saved, tomorrow: true } : wish);

  async function pick(id: TopicId) {
    if (busy) return;
    if (id === now?.id) return setOpen(false);
    setBusy(id);
    setError(null);
    const res = await setWish(id).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setSaved({ id: res.value.topic, name: res.value.name });
    setOpen(false);
    announce(`Next object from ${res.value.name}. ${WISH_AFTER}`);
  }
  if (wish.came || wish.topics.length < 2) return <p className="co-meta">{line}</p>;
  return (
    <div className="co-next">
      <button type="button" className="co-topic" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>
          Next object from: <b>{now?.name ?? "any shelf"}</b>
        </span>
        <Icon name="chev" size={16} />
      </button>
      {line && <p className="co-meta">{line}</p>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Next object from" description={`Once a week. ${WISH_AFTER}`}>
        {error && (
          <p className="rw-err" role="alert">
            {error}
          </p>
        )}
        <ul className="co-topics">
          {wish.topics.map((t) => (
            <li key={t.id}>
              <button type="button" aria-pressed={t.id === now?.id} aria-disabled={busy !== null || undefined} onClick={() => void pick(t.id)}>
                {t.name}
                {busy === t.id ? <small>Saving</small> : t.id === now?.id && <Icon name="check" size={20} />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
