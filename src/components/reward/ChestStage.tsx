"use client";

/**
 * Today's chest, on a screen of its own: closed, then open with what it held. What is inside was settled before the tap
 * and is only shown here.
 *
 *   <ChestStage chest trim open={() => openChest({ refresh: true })} onNext onLater/>
 *   of="yesterday"   the one the app opened at the day's end; `open` answers with chest.yesterday's receipt
 *   name             that one's, when it is an earlier day's: "Wednesday's chest" (reward-words chestDayWords)
 *
 * The tap: it rocks until the answer is here (600 ms at least), the lid opens, light comes up behind it, its lines rise
 * one after another, and the XP flies to the level bar. Next can be used from the moment it opens. Under Calm and Still,
 * and for a chest that was opened before (`duplicate`), it is simply open.
 */
import { useEffect, useRef, useState } from "react";
import { announce, barEnd, chime, haptic, sound } from "@/lib/celebrate";
import { EASE, burst, center, expectLanding, fly, motionLevel, play } from "@/lib/motion";
import type { CelebrationEvent } from "@/lib/celebration-types";
import type { ChestReceipt } from "@/lib/momentum";
import type { ChestView } from "@/lib/momentum-server";
import { ackShown, presentAll } from "@/components/celebrate/stage";
import { FLAME_PATH } from "@/components/glyph/paths/flame";
import { CurrencyGlyph, HeldGlyph } from "@/components/ui/Icon";
import { ChestArt } from "./ChestArt";
import { Stage, type StageProps } from "./Stage";
import { playSmall } from "./moments";
import { chestLines, chestOddsWords, chestTier, giftWords, type ChestLine } from "./reward-words";

export type OpenChest = () => Promise<{ ok: true; value: { receipt: ChestReceipt; duplicate: boolean; celebrations?: CelebrationEvent[] } } | { ok: false; error: string }>;

export interface ChestStageProps extends StageProps {
  chest: Pick<ChestView, "gift" | "odds" | "pityIn">;
  /** The chest's look: a COSMETICS trim id, null for the plain one. */
  trim: string | null;
  open: OpenChest;
  onNext: () => void;
  onLater?: () => void;
  of?: "today" | "yesterday";
  name?: string;
  /** Shown already open, for a chest that was opened before. */
  opened?: ChestReceipt | null;
}

export const CHEST_FAILED = "Couldn't reach the server. It opens by itself at the end of the day.";
const ROCK = 200;
const ROCKS_MIN = 600;
const FLIES = 700;
const FOCUS = 1300;

export function FlameLook({ id, size = 22 }: { id: string; size?: number }) {
  return (
    <svg className="rw-flame" data-look={id} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={FLAME_PATH} fill="currentColor" />
    </svg>
  );
}

function LineGlyph({ line, trim }: { line: ChestLine; trim: string | null }) {
  if (line.kind === "xp" || line.kind === "mp") return <CurrencyGlyph kind={line.kind} size={20} />;
  if (line.kind === "rest") return <HeldGlyph kind="rest" size={20} />;
  return line.kind === "flame" ? <FlameLook id={line.id} /> : <ChestArt size={24} trim={trim} />;
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export function ChestStage({ chest, trim, open, onNext, onLater, of = "today", name = "Yesterday's chest", opened = null, stage, heading }: ChestStageProps) {
  const [receipt, setReceipt] = useState<ChestReceipt | null>(opened);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [odds, setOdds] = useState(false);
  /** This tap opened it: only then does it move. */
  const fresh = useRef(false);
  const live = useRef(true);
  const box = useRef<HTMLDivElement | null>(null);
  const lines = useRef<HTMLUListElement | null>(null);
  const next = useRef<HTMLButtonElement | null>(null);
  const own = useRef<HTMLDivElement | null>(null);
  const at = stage ?? own;
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  async function tap() {
    if (busy) return;
    setBusy(true);
    setError(null);
    haptic("mark");
    // The page comes back with the XP in it: the bar keeps still until it lands there.
    expectLanding(ROCKS_MIN + FOCUS + 600);
    let answered = false;
    const rocks = (async () => {
      const since = performance.now();
      while (motionLevel() === "full" && live.current && (!answered || performance.now() - since < ROCKS_MIN)) {
        await play(box.current, [{ transform: "rotate(0)" }, { transform: "rotate(-3deg)", offset: 0.25 }, { transform: "rotate(3deg)", offset: 0.75 }, { transform: "rotate(0)" }], { duration: ROCK, easing: EASE.inout, fill: "none", flourish: true });
        // An animation the browser would not run ends at once.
        await wait(0);
      }
    })();
    const res = await open().catch(() => ({ ok: false as const, error: CHEST_FAILED }));
    answered = true;
    await rocks;
    if (!live.current) return;
    setBusy(false);
    if (!res.ok) {
      expectLanding(0);
      setError(res.error);
      return;
    }
    const { value } = res;
    const evs = value.celebrations ?? [];
    // Its own moment is this screen: only what else it brought goes on.
    ackShown(evs.filter((e) => e.kind === "chest-rare"));
    presentAll(evs.filter((e) => e.kind !== "chest-rare"));
    fresh.current = !value.duplicate;
    const said = chestLines(value.receipt).map((l) => l.text);
    announce([chestTier(value.receipt), ...said].join(". "));
    if (fresh.current) {
      if (value.receipt.tier === "RARE") {
        sound("seal");
        haptic("seal");
      } else chime({ kind: "chest", id: `chest-open:${value.receipt.u1}:${value.receipt.u2}`, text: said.join(", "), say: [chestTier(value.receipt), ...said].join(". ") });
      expectLanding(FLIES + 600);
      window.setTimeout(() => playSmall(evs), FOCUS);
    }
    setReceipt(value.receipt);
  }

  const isOpen = receipt !== null;
  useEffect(() => {
    if (!isOpen || opened) return;
    const el = box.current;
    const part = (name: string) => el?.querySelector(name);
    at.current?.focus({ preventScroll: true });
    const timers: number[] = [];
    if (fresh.current && motionLevel() === "full" && el) {
      const rare = receipt.tier === "RARE";
      void play(part(".rw-ch-lid"), [{ transform: "none", opacity: 1 }, { transform: "translateY(-14px) scaleY(.16)", opacity: 1, offset: 0.92 }, { transform: "translateY(-14px) scaleY(.1)", opacity: 0 }], { duration: 130, easing: "ease-in", fill: "none" });
      void play(part(".rw-ch-up"), [{ transform: "scaleY(.08)", opacity: 0 }, { transform: "scaleY(.12)", opacity: 1, offset: 0.05 }, { transform: "none", opacity: 1 }], { duration: 240, delay: 90, easing: EASE.stamp, fill: "backwards" });
      void play(part(".rw-ch-in"), [{ transform: "translateY(8px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, delay: 150, fill: "backwards" });
      void play(part(".rw-ch-light"), [{ transform: "scale(.6)", opacity: 0 }, { transform: "scale(1)", opacity: 1, offset: 0.35 }, { transform: "scale(1)", opacity: 0.45 }], { duration: 700, fill: "backwards" });
      const [x, y] = center(el);
      burst(x, y - 12, rare ? 24 : 8, `chest:${receipt.u1}:${receipt.u2}`, { color: rare ? "var(--gold-m)" : "var(--light)", spread: rare ? 110 : 70 });
      lines.current?.querySelectorAll("li").forEach((li, i) => void play(li, [{ transform: "translateY(12px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, delay: 200 + i * 160, fill: "backwards" }));
      if (receipt.xp > 0)
        timers.push(
          window.setTimeout(() => {
            const to = barEnd();
            if (to) void fly(lines.current?.querySelector("[data-line=xp]"), to, { text: `+${receipt.xp}`, kind: "xp" });
          }, FLIES)
        );
      timers.push(window.setTimeout(() => next.current?.focus({ preventScroll: true }), FOCUS));
    } else next.current?.focus({ preventScroll: true });
    return () => timers.forEach((t) => window.clearTimeout(t));
    // The lid opens once, when the receipt comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const first = of === "today" && chest.gift === "first";
  const rare = receipt?.tier === "RARE";
  const title = first || receipt?.gift === "first" ? "Your first chest" : of === "yesterday" ? name : "Today's chest";
  return (
    <Stage
      stage={at}
      heading={heading}
      className="rw-chest-stage"
      note={receipt ? chestTier(receipt) : of === "yesterday" ? name.replace(/chest$/, "three were done") : "Today's three are done"}
      tone={rare ? "rare" : undefined}
      title={title}
      acts={
        isOpen ? (
          <button ref={next} type="button" className="rw-act yes" onClick={onNext}>
            Next
          </button>
        ) : (
          <div className={onLater ? "rw-pair" : undefined}>
            {onLater && (
              <button type="button" className="rw-act" onClick={onLater} disabled={busy}>
                Later
              </button>
            )}
            {/* aria-disabled, not disabled: the focus stays on it while the chest rocks. */}
            <button type="button" className="rw-act yes" onClick={() => void tap()} aria-disabled={busy || undefined}>
              {busy ? "Opening" : "Open"}
            </button>
          </div>
        )
      }
    >
      <div className="rw-ch-box" ref={box} data-rare={rare ? "" : undefined} data-open={isOpen ? "" : undefined}>
        <i className="rw-ch-light" />
        <ChestArt open={isOpen} trim={trim} />
      </div>
      <div className="rw-ch-under">
        {receipt ? (
          <ul className="rw-ch-lines" ref={lines} aria-label="Inside">
            {chestLines(receipt).map((l) => (
              <li key={l.kind} data-line={l.kind}>
                <LineGlyph line={l} trim={receipt.cosmetic} />
                <span>{l.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <>
            {first && <p className="rw-sub">{giftWords()}</p>}
            {of === "today" && (
              <button type="button" className="rw-text" aria-expanded={odds} onClick={() => setOdds((o) => !o)}>
                What can be inside
              </button>
            )}
            {odds && (
              <ul className="rw-odds">
                {chestOddsWords(chest).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
            {error && (
              <p className="rw-err" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </Stage>
  );
}
