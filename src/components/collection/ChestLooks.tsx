"use client";

/**
 * The chest: the look in use, large, and every other in a row that scrolls in its own box. A tap brings one up with its name
 * and how it is won; one that is yours can be used from there. One still to come is its flat shape.
 */
import { useEffect, useRef, useState } from "react";
import { announce } from "@/lib/celebrate";
import type { WoodView } from "@/lib/collection-types";
import { ChestArt, chestLook, chestSmall } from "@/components/reward/ChestArt";
import { useSheet } from "@/components/reward/ChestStage";
import { SAVE_FAILED, type CollectionActions } from "./actions";

const trimOf = (id: string) => (id === "plain" ? null : id);
const Flat = ({ id, size }: { id: string; size?: number }) => <span className="co-chest-flat" style={{ maskImage: `url(${chestSmall(trimOf(id))})`, width: size, height: size }} aria-hidden="true" />;

export function ChestLooks({ looks, onWear }: { looks: readonly WoodView[]; onWear: CollectionActions["wearChest"] }) {
  /** The last answer of the server, until the page comes back with it. */
  const [worn, setWorn] = useState<string | null>(null);
  const inUse = worn ?? looks.find((l) => l.on)?.id ?? "plain";
  const [tapped, setTapped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Yours first, each part in the order it came. */
  const row = [...looks.filter((l) => l.have), ...looks.filter((l) => !l.have)];
  const strip = useRef<HTMLUListElement | null>(null);
  // The row begins at the one in use, not at the plain one.
  useEffect(() => {
    const el = strip.current;
    const at = el?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement;
    if (el && at) el.scrollLeft = at.offsetLeft - (el.clientWidth - at.offsetWidth) / 2;
  }, []);
  const seen = looks.find((l) => l.id === (tapped ?? inUse)) ?? looks[0];
  // The small picture stands in until the large one is here, or for good without a connection.
  const big = useSheet(trimOf(seen?.id ?? "plain"));
  if (!seen) return null;
  const on = seen.id === inUse;

  async function wear() {
    if (busy || on || !seen.have) return;
    setBusy(true);
    setError(null);
    const res = await onWear(trimOf(seen.id)).catch(() => ({ ok: false as const, error: SAVE_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setWorn(res.value.look ?? "plain");
    announce(`${seen.name} is in use`);
  }
  return (
    <div className="co-looks">
      <div className="co-look rw-ch-box" data-look={chestLook(trimOf(seen.id))} data-gone={seen.have ? undefined : ""}>
        {seen.have && <i className="rw-ch-light" />}
        {seen.have && <i className="rw-ch-floor" />}
        {seen.have ? <ChestArt key={seen.id} trim={trimOf(seen.id)} big={big} /> : <Flat id={seen.id} />}
      </div>
      <div className="co-look-say" role="status">
        <p className="co-look-name">{seen.name}</p>
        <p className="co-meta">{seen.how}</p>
      </div>
      <div className="co-look-act">
        {seen.have && (
          <button type="button" className="co-act" aria-disabled={on || busy || undefined} onClick={() => void wear()}>
            {on ? "In use" : busy ? "Changing" : "Use it"}
          </button>
        )}
      </div>
      {error && (
        <p className="rw-err" role="alert">
          {error}
        </p>
      )}
      <ul className="co-strip" ref={strip} aria-label="Every chest">
        {row.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              aria-pressed={l.id === seen.id}
              aria-label={`${l.name}. ${l.id === inUse ? "In use" : l.have ? "Yours" : `Not here yet. ${l.how}`}`}
              onClick={() => {
                setTapped(l.id);
                setError(null);
              }}
            >
              {l.have ? <ChestArt trim={trimOf(l.id)} size={72} /> : <Flat id={l.id} size={72} />}
            </button>
            {l.id === inUse && <i className="co-dot" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
