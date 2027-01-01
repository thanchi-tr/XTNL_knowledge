"use client";

/**
 * "Shelf: Music" on a goal's or a field's page: which shelf its finds come from. The words of its name say so by themselves;
 * where they got it wrong, a tap opens the list of all of them and one more tap saves it.
 *
 *   <TopicRow row={row} setTopic={(target, topic) => setTopic(target, topic, { refresh: true })}/>
 */
import { useState } from "react";
import { announce } from "@/lib/celebrate";
import type { TopicId, TopicRowView } from "@/lib/collection-types";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { SAVE_FAILED, type SetTopic } from "./actions";

export function TopicRow({ row, setTopic }: { row: TopicRowView; setTopic: SetTopic }) {
  const [open, setOpen] = useState(false);
  /** Saved here, until the page comes back with it. */
  const [saved, setSaved] = useState<{ topic: TopicId; name: string } | null>(null);
  const [busy, setBusy] = useState<TopicId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = saved ?? row;

  async function pick(topic: TopicId) {
    if (busy) return;
    if (topic === now.topic) return setOpen(false);
    setBusy(topic);
    setError(null);
    const res = await setTopic({ of: row.of, id: row.id }, topic).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(null);
    if (!res.ok) return setError(res.error);
    setSaved({ topic: res.value.topic, name: res.value.name });
    setOpen(false);
    announce(`Shelf: ${res.value.name}`);
  }
  return (
    <>
      <button type="button" className="co-topic" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span>
          Shelf: <b>{now.name}</b>
        </span>
        <Icon name="chev" size={16} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Shelf" description={`What you do for this ${row.of} counts on this shelf of your collection.`}>
        {error && (
          <p className="rw-err" role="alert">
            {error}
          </p>
        )}
        <ul className="co-topics">
          {row.all.map((t) => (
            <li key={t.id}>
              <button type="button" aria-pressed={t.id === now.topic} aria-disabled={busy !== null || undefined} onClick={() => void pick(t.id)}>
                {t.name}
                {busy === t.id ? <small>Saving</small> : t.id === now.topic && <Icon name="check" size={20} />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
