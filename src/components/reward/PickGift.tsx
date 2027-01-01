"use client";

/**
 * A level's gift: one of two or three, all of them certain. The objects stand side by side, large, as a chest shows its
 * finds; a guard for the cards, or a third object, lies across under them. A tap brings one forward and says what it is,
 * and "Take it" asks once more, because it can't be taken back. Nothing here ends: kept for later, it waits.
 *
 *   <PickGift level={5} offers onPick={(code) => pickFreeEmblem(code, { refresh: true })} onKeep onDone/>
 *
 * PickStage draws it for kind "emblem", so every place that offers a level's pick has it.
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { announce, haptic, sound } from "@/lib/celebrate";
import type { FindShow } from "@/lib/collection-types";
import { quietDay } from "@/lib/hard-day";
import { EASE, motionLevel, play } from "@/lib/motion";
import type { EmblemOffer } from "@/lib/reward-types";
import { FindArt, FindWords } from "./FindArt";
import { Stage, type StageProps } from "./Stage";
import { PICK_FAILED, findLines, findUnder, giftTitle } from "./reward-words";

const EmblemArt = dynamic(() => import("@/components/celebrate/EmblemArt"), { ssr: false });

/** What the server says was taken. */
export interface GiftTaken {
  name?: string;
  says?: string;
  note?: string | null;
  duplicate?: boolean;
  show?: FindShow;
}
export type PickGiftProps = StageProps & {
  level?: number;
  offers: readonly EmblemOffer[];
  onPick: (code: string) => Promise<{ ok: true; value?: GiftTaken } | { ok: false; error: string }>;
  onKeep: () => void;
  onDone?: () => void;
};

const Guard = ({ code, size }: { code: string; size: number }) => (
  <span className="rw-coin rw-guard" style={{ width: size, height: size }} aria-hidden="true">
    <EmblemArt code={code} size={size} lit />
  </span>
);

export function PickGift({ level, offers, onPick, onKeep, onDone = onKeep, stage, heading }: PickGiftProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The one that was taken: the offers the page brings next are other ones. */
  const [taken, setTaken] = useState<{ code: string; name: string; says: string; note: string | null; duplicate: boolean; show: FindShow | null } | null>(null);
  const own = useRef<HTMLDivElement | null>(null);
  const at = stage ?? own;
  const piece = useRef<HTMLDivElement | null>(null);
  const one = offers.find((o) => o.code === chosen) ?? null;

  async function take() {
    if (!one || busy) return;
    setBusy(true);
    setError(null);
    const res = await onPick(one.code).catch(() => ({ ok: false as const, error: PICK_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    const v = res.value ?? {};
    const got = { code: one.code, name: v.name ?? one.name, says: v.says ?? one.says, note: v.note ?? null, duplicate: v.duplicate === true, show: v.show ?? one.show ?? null };
    setTaken(got);
    announce(["Yours", ...(got.show ? findLines(got.show) : [got.name, got.says])].join(". "));
    if (got.duplicate || quietDay()) return;
    sound("chime");
    haptic("chime");
  }
  useEffect(() => {
    if (!taken) return;
    at.current?.focus({ preventScroll: true });
    if (motionLevel() === "full") void play(piece.current, [{ transform: "scale(.72)", opacity: 0.2 }, { transform: "scale(1)", opacity: 1 }], { duration: 480, easing: EASE.stamp, fill: "backwards" });
  }, [taken, at]);

  if (taken)
    return (
      <Stage
        stage={at}
        heading={heading}
        className="rw-chest-stage rw-opened rw-pickfind"
        note={null}
        title={taken.duplicate ? "You picked this one before" : "Yours for good"}
        acts={
          <button type="button" className="rw-act yes" onClick={onDone}>
            Next
          </button>
        }
      >
        <div className="rw-yours" ref={piece}>
          {taken.show ? <FindArt show={taken.show} glow /> : <Guard code={taken.code} size={160} />}
        </div>
        {taken.show ? (
          <FindWords show={taken.show} />
        ) : (
          <div className="rw-found">
            <p className="rw-found-name">{taken.name}</p>
            <p className="rw-fact">{taken.says}</p>
          </div>
        )}
        <p className="rw-note rw-gift-end">{taken.show ? "It is in your collection now." : taken.note ? `${taken.note}. Put it on in Emblems.` : "It is on now."}</p>
      </Stage>
    );
  return (
    <Stage
      stage={at}
      heading={heading}
      className="rw-pickfind"
      note={offers.length === 1 ? "Yours to keep" : "Pick one, yours to keep"}
      title={giftTitle(level)}
      acts={
        <>
          {/* With the buttons, which stay in view in a sheet: below the fold it would be said to no one. */}
          {error && (
            <p className="rw-err" role="alert">
              {error}
            </p>
          )}
          {/* There from the start, so nothing moves under the finger that picks. */}
          <button type="button" className="rw-act yes" onClick={() => void take()} aria-disabled={one === null || busy || undefined}>
            {busy ? "Taking it" : "Take it"}
          </button>
          <button type="button" className="rw-text rw-keep" onClick={onKeep} disabled={busy}>
            Keep it for later
          </button>
        </>
      }
    >
      <ul className="rw-two rw-gifts" data-chosen={one === null ? undefined : ""} data-n={offers.length}>
        {offers.map((o, i) => (
          <li key={o.code}>
            <button type="button" className="rw-one" aria-pressed={chosen === o.code} disabled={busy} onClick={() => setChosen((c) => (c === o.code ? null : o.code))}>
              {o.show ? <FindArt show={o.show} glow={chosen === o.code} /> : <Guard code={o.code} size={i === 2 ? 64 : 112} />}
              <span className="rw-gift-t">
                <b>{o.name}</b>
                <small>{o.show ? o.show.sub : "For your cards"}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {/* As high empty as with a fact in it: a tap moves nothing. */}
      <div className="rw-two-say" role="status">
        {one === null ? (
          <p className="rw-fact">{offers.length === 1 ? "Tap it to see what it is." : "The others can still come later."}</p>
        ) : (
          <>
            <p className="rw-fact">{one.says}</p>
            {one.replaces ? <p className="rw-found-sub">Takes the place of {one.replaces}</p> : one.show && findUnder({ ...one.show, sub: null }) && <p className="rw-found-sub">{findUnder({ ...one.show, sub: null })}</p>}
          </>
        )}
      </div>
    </Stage>
  );
}
