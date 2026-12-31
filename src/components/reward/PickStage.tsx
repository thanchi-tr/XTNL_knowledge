"use client";

/**
 * One thing out of up to three, for good: a free emblem or a perk. A tap on a row asks once more ("Take it"), because it
 * can't be taken back; the others step back meanwhile. Taken, its coin fills and it says that it is on.
 *
 *   <PickStage kind="emblem" level={5} offers onPick={(code) => pickFreeEmblem(code, { refresh: true })} onKeep/>
 *   onDone   on from the one just taken (onKeep when absent)
 */
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { announce, haptic, sound } from "@/lib/celebrate";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { EASE, play } from "@/lib/motion";
import { perkOf } from "@/lib/momentum";
import type { EmblemOffer, PerkOffer } from "@/lib/reward-types";
import { ackShown, presentAll } from "@/components/celebrate/stage";
import { Icon, Sigil } from "@/components/ui/Icon";
import { Stage, type StageProps } from "./Stage";

const EmblemArt = dynamic(() => import("@/components/celebrate/EmblemArt"), { ssr: false });

type Offers = { kind: "emblem"; offers: readonly EmblemOffer[] } | { kind: "perk"; offers: readonly PerkOffer[] };
export type PickStageProps = StageProps &
  Offers & {
    level?: number;
    onPick: (code: string) => Promise<{ ok: true; value?: { note?: string | null; duplicate?: boolean; celebrations?: CelebrationEvent[] } } | { ok: false; error: string }>;
    onKeep: () => void;
    onDone?: () => void;
  };

export const PICK_FAILED = "Couldn't reach the server. It keeps until you try again.";
export const pickTitle = (kind: "emblem" | "perk"): string => (kind === "emblem" ? "Pick an emblem" : "Pick a perk");
const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

function Coin({ kind, code, size = 48 }: { kind: "emblem" | "perk"; code: string; size?: number }) {
  const branch = kind === "perk" ? perkOf(code)?.branch : null;
  return (
    <span className="rw-coin" data-branch={branch ?? undefined} style={{ width: size, height: size }} aria-hidden="true">
      {kind === "emblem" ? <EmblemArt code={code} size={size} lit /> : branch === "PATHFINDER" ? <Icon name="flag" size={size / 2} /> : <Sigil track={branch === "VITALITY" ? "body" : "duty"} size={size / 2} />}
    </span>
  );
}

export function PickStage({ kind, offers, level, onPick, onKeep, onDone = onKeep, stage, heading }: PickStageProps) {
  const rows = (offers as readonly (EmblemOffer | PerkOffer)[]).map((o) => ("says" in o ? { code: o.code as string, name: o.name, says: o.says, end: o.replaces ? `Takes the place of ${o.replaces}` : null } : { code: o.code as string, name: o.name, says: o.effect, end: points(o.cost) }));
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The row that was taken: the offers the page brings next are other ones. */
  const [taken, setTaken] = useState<{ code: string; name: string; says: string; note: string | null } | null>(null);
  const own = useRef<HTMLDivElement | null>(null);
  const at = stage ?? own;
  const coin = useRef<HTMLDivElement | null>(null);

  async function take(code: string) {
    const row = rows.find((r) => r.code === code);
    if (!row || busy) return;
    setBusy(true);
    setError(null);
    const res = await onPick(code).catch(() => ({ ok: false as const, error: PICK_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setTaken({ code, name: row.name, says: row.says, note: res.value?.note ?? null });
    // Its own moment is this screen: only a louder one goes on to the queue.
    const evs = res.value?.celebrations ?? [];
    ackShown(evs.filter((e) => e.kind === "perk"));
    presentAll(evs.filter((e) => e.kind !== "perk"));
    announce(`${row.name} is yours. ${row.says}`);
    if (res.value?.duplicate) return;
    sound("chime");
    haptic("chime");
  }
  useEffect(() => {
    if (!taken) return;
    at.current?.focus({ preventScroll: true });
    void play(coin.current, [{ transform: "scale(.7)", opacity: 0.2 }, { transform: "scale(1)", opacity: 1 }], { duration: 400, easing: EASE.stamp, fill: "backwards" });
  }, [taken, at]);

  const note = level ? `Level ${level}` : kind === "emblem" ? "Your level gives you one" : "Your level gives you a point";
  if (taken)
    return (
      <Stage
        stage={at}
        heading={heading}
        note="Yours for good"
        title={taken.name}
        acts={
          <button type="button" className="rw-act yes" onClick={onDone}>
            Next
          </button>
        }
      >
        <div className="rw-took" ref={coin}>
          <Coin kind={kind} code={taken.code} size={96} />
        </div>
        <p className="rw-sub">{taken.says}</p>
        <p className="rw-note">{taken.note ? `${taken.note}. Put it on in Emblems.` : "It is on now."}</p>
      </Stage>
    );
  return (
    <Stage
      stage={at}
      heading={heading}
      note={note}
      title={pickTitle(kind)}
      acts={
        <button type="button" className="rw-text rw-keep" onClick={onKeep} disabled={busy}>
          Keep it for later
        </button>
      }
    >
      <ul className="rw-picks" data-chosen={chosen === null ? undefined : ""}>
        {rows.map((r) => (
          <li key={r.code} data-on={chosen === r.code ? "" : undefined}>
            <button type="button" className="rw-pick" aria-expanded={chosen === r.code} disabled={busy} onClick={() => setChosen((c) => (c === r.code ? null : r.code))}>
              <Coin kind={kind} code={r.code} />
              <span>
                <b>{r.name}</b>
                <span>{r.says}</span>
                {r.end && <small>{r.end}</small>}
              </span>
            </button>
            {chosen === r.code && (
              <button type="button" className="rw-act yes rw-take" onClick={() => void take(r.code)} disabled={busy}>
                {busy ? "Taking it" : "Take it"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="rw-err" role="alert">
          {error}
        </p>
      )}
    </Stage>
  );
}
