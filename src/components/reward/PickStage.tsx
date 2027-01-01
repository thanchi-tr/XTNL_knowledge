"use client";

/**
 * One thing out of up to three, for good: a level's gift (PickGift draws it) or a perk. A tap on a row asks once more ("Take
 * it"), because it can't be taken back; the others step back meanwhile. Taken, its coin fills and it says that it is on.
 *
 *   <PickStage kind="emblem" level={5} offers onPick={(code) => pickFreeEmblem(code, { refresh: true })} onKeep/>
 *   onDone   on from the one just taken (onKeep when absent)
 */
import { useEffect, useRef, useState } from "react";
import { announce, haptic, sound } from "@/lib/celebrate";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { EASE, play } from "@/lib/motion";
import { perkOf } from "@/lib/momentum";
import type { EmblemOffer, PerkOffer } from "@/lib/reward-types";
import { ackShown, presentAll } from "@/components/celebrate/stage";
import { Icon, Sigil } from "@/components/ui/Icon";
import { PickGift, type GiftTaken } from "./PickGift";
import { Stage, type StageProps } from "./Stage";
import { PICK_FAILED } from "./reward-words";

type Offers = { kind: "emblem"; offers: readonly EmblemOffer[] } | { kind: "perk"; offers: readonly PerkOffer[] };
export type PickStageProps = StageProps &
  Offers & {
    level?: number;
    onPick: (code: string) => Promise<{ ok: true; value?: GiftTaken & { celebrations?: CelebrationEvent[] } } | { ok: false; error: string }>;
    onKeep: () => void;
    onDone?: () => void;
  };

export { PICK_FAILED };
export const pickTitle = (kind: "emblem" | "perk"): string => (kind === "emblem" ? "Pick an emblem" : "Pick a perk");
const points = (n: number) => `${n} ${n === 1 ? "point" : "points"}`;

function Coin({ code, size = 48 }: { code: string; size?: number }) {
  const branch = perkOf(code)?.branch;
  return (
    <span className="rw-coin" data-branch={branch ?? undefined} style={{ width: size, height: size }} aria-hidden="true">
      {branch === "PATHFINDER" ? <Icon name="flag" size={size / 2} /> : <Sigil track={branch === "VITALITY" ? "body" : "duty"} size={size / 2} />}
    </span>
  );
}

export function PickStage({ kind, offers, ...rest }: PickStageProps) {
  return kind === "emblem" ? <PickGift offers={offers} {...rest} /> : <PickPerk offers={offers} {...rest} />;
}

function PickPerk({ offers, level, onPick, onKeep, onDone = onKeep, stage, heading }: Omit<PickStageProps, "kind" | "offers"> & { offers: readonly PerkOffer[] }) {
  const rows = offers.map((o) => ({ code: o.code as string, name: o.name, says: o.effect, end: points(o.cost) }));
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The row that was taken: the offers the page brings next are other ones. */
  const [taken, setTaken] = useState<{ code: string; name: string; says: string } | null>(null);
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
    setTaken({ code, name: row.name, says: row.says });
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

  const note = level ? `Level ${level}` : "Your level gives you a point";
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
          <Coin code={taken.code} size={96} />
        </div>
        <p className="rw-sub">{taken.says}</p>
        <p className="rw-note">It is on now.</p>
      </Stage>
    );
  return (
    <Stage
      stage={at}
      heading={heading}
      note={note}
      title={pickTitle("perk")}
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
              <Coin code={r.code} />
              <span>
                <b>{r.name}</b>
                <span>{r.says}</span>
                <small>{r.end}</small>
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
