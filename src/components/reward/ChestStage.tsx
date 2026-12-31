"use client";

/**
 * Today's chest, on a screen of its own: closed, then open with what it held. What is inside was settled before the tap
 * and is only shown here.
 *
 *   <ChestStage chest trim open={() => openChest({ refresh: true })} onNext onLater/>
 *   of="yesterday"   the one the app opened at the day's end; `open` answers with chest.yesterday's receipt
 *   name             that one's, when it is an earlier day's: "Wednesday's chest" (reward-words chestDayWords)
 *
 * The tap: the lid strains and light leaks from under it until the answer is here (600 ms at least). Then it swings up,
 * what was inside rises out of it as a solid thing, its amount counts up large, and the XP flies to the level bar. Next
 * can be used from the moment it opens. Under Calm and Still, and for a chest that was opened before (`duplicate`), it is
 * simply open. The large pictures of the lid are fetched as the screen shows; until they are here the small ones stand in.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { announce, barEnd, chime, haptic, sound } from "@/lib/celebrate";
import { EASE, burst, center, expectLanding, fly, motionLevel, play } from "@/lib/motion";
import type { CelebrationEvent } from "@/lib/celebration-types";
import type { ChestReceipt } from "@/lib/momentum";
import type { ChestView } from "@/lib/momentum-server";
import { ackShown, presentAll } from "@/components/celebrate/stage";
import { FLAME_PATH } from "@/components/glyph/paths/flame";
import { ChestArt, FRAMES, PrizeArt, chestLook, chestSheet, prizeSrc, setFrame } from "./ChestArt";
import { Stage, type StageProps } from "./Stage";
import { playSmall } from "./moments";
import { chestHero, chestLines, chestOddsWords, chestTier, giftWords, type ChestLine } from "./reward-words";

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
const STRAIN = 260;
/** The lid's way up. */
const LID = 640;
/** The prize leaves the box once there is room for it. */
const RISE = 230;
const COUNT = 620;
const ROCKS_MIN = 600;
const FLIES = 1150;
const FOCUS = 1500;

export function FlameLook({ id, size = 22 }: { id: string; size?: number }) {
  return (
    <svg className="rw-flame" data-look={id} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={FLAME_PATH} fill="currentColor" />
    </svg>
  );
}

/** What a line is, as a solid thing. */
function LineArt({ line, size }: { line: ChestLine; size?: number }) {
  if (line.kind === "trim") return <ChestArt size={size} trim={line.id} className="rw-solid" />;
  return <PrizeArt kind={line.kind === "flame" ? line.id : line.kind} size={size} />;
}

/** The large pictures of this look are fetched and ready to turn. */
function useSheet(trim: string | null): boolean {
  const [ready, setReady] = useState<string | null>(null);
  const src = chestSheet(trim);
  useEffect(() => {
    let here = true;
    for (const p of ["xp", "mp"]) new Image().src = prizeSrc(p);
    const img = new Image();
    img.src = src;
    img.decode().then(
      () => here && setReady(src),
      () => undefined
    );
    return () => {
      here = false;
    };
  }, [src]);
  return ready === src;
}

/** Runs `step` with 0 to 1 over `ms`, a frame at a time; what it returns stops it. */
function over(ms: number, step: (t: number) => void): () => void {
  let id = 0;
  const from = performance.now();
  const tick = () => {
    const t = Math.min(1, (performance.now() - from) / ms);
    step(t);
    if (t < 1) id = requestAnimationFrame(tick);
  };
  id = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(id);
}
const eased = (t: number) => 1 - (1 - t) ** 3;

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
  const big = useSheet(trim);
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
      if (motionLevel() === "full") box.current?.setAttribute("data-strain", "");
      for (let n = 0; motionLevel() === "full" && live.current && (!answered || performance.now() - since < ROCKS_MIN); n++) {
        // The lid lifts by a hair, and more of the light gets out each time.
        const art = box.current?.querySelector<HTMLElement>(".rw-chest");
        setFrame(art, n === 0 ? 1 : n % 2 ? 2 : 1);
        await play(art, [{ transform: "none" }, { transform: "translateY(-2px) rotate(-.7deg)", offset: 0.3 }, { transform: "translateY(-1px) rotate(.7deg)", offset: 0.7 }, { transform: "none" }], { duration: STRAIN, easing: EASE.inout, fill: "none", flourish: true });
        // An animation the browser would not run ends at once.
        await wait(0);
      }
    })();
    const res = await open().catch(() => ({ ok: false as const, error: CHEST_FAILED }));
    answered = true;
    await rocks;
    if (!live.current) return;
    setBusy(false);
    box.current?.removeAttribute("data-strain");
    if (!res.ok) {
      expectLanding(0);
      setFrame(box.current?.querySelector<HTMLElement>(".rw-chest"), 0);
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
    const stops: (() => void)[] = [];
    if (fresh.current && motionLevel() === "full" && el) {
      const rare = receipt.tier === "RARE";
      const art = part(".rw-chest") as HTMLElement | null;
      if (big) {
        setFrame(art, 2);
        stops.push(over(LID, (t) => setFrame(art, 2 + Math.round(eased(t) * (FRAMES - 3)))));
      }
      void play(part(".rw-ch-light"), [{ transform: "scale(.9)", opacity: 0.5 }, { transform: "scale(1.12)", opacity: 1, offset: 0.4 }, { transform: "scale(1)", opacity: 0.62 }], { duration: 1100, fill: "backwards" });
      void play(part(".rw-prize"), [{ transform: "translateY(78%) scale(.3) rotate(-14deg)", opacity: 0 }, { transform: "translateY(40%) scale(.6) rotate(-8deg)", opacity: 1, offset: 0.25 }, { transform: "translateY(-7%) scale(1.06) rotate(2deg)", opacity: 1, offset: 0.72 }, { transform: "none", opacity: 1 }], { duration: 820, delay: RISE, easing: EASE.out, fill: "backwards" });
      void play(part(".rw-ch-rays"), [{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: RISE + 250, fill: "backwards" });
      timers.push(
        window.setTimeout(() => {
          const [x, y] = center(el);
          burst(x, y - 30, rare ? 28 : 12, `chest:${receipt.u1}:${receipt.u2}`, { color: rare ? "var(--gold-m)" : "var(--light)", spread: rare ? 150 : 100 });
        }, RISE + 330)
      );
      lines.current?.querySelectorAll("li").forEach((li, i) => void play(li, [{ transform: "translateY(16px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, delay: RISE + 260 + i * 150, easing: EASE.out, fill: "backwards" }));
      const n = lines.current?.querySelector<HTMLElement>("[data-n]");
      const to = Number(n?.dataset.n ?? 0);
      if (n && Number.isInteger(to)) {
        n.textContent = "0";
        timers.push(window.setTimeout(() => stops.push(over(COUNT, (t) => (n.textContent = String(Math.round(eased(t) * to))))), RISE + 300));
      }
      if (receipt.xp > 0)
        timers.push(
          window.setTimeout(() => {
            const to = barEnd();
            if (to) void fly(lines.current?.querySelector("[data-line=xp]"), to, { text: `+${receipt.xp}`, kind: "xp" });
          }, FLIES)
        );
      timers.push(window.setTimeout(() => next.current?.focus({ preventScroll: true }), FOCUS));
    } else next.current?.focus({ preventScroll: true });
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      stops.forEach((stop) => stop());
    };
    // The lid opens once, when the receipt comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const first = of === "today" && chest.gift === "first";
  const rare = receipt?.tier === "RARE";
  const { hero, rest: beside } = chestHero(receipt ? chestLines(receipt) : []);
  const title = first || receipt?.gift === "first" ? "Your first chest" : of === "yesterday" ? name : "Today's chest";
  return (
    <Stage
      stage={at}
      heading={heading}
      className={isOpen ? "rw-chest-stage rw-opened" : "rw-chest-stage"}
      note={receipt ? (rare ? chestTier(receipt) : null) : of === "yesterday" ? name.replace(/chest$/, "three were done") : "Today's three are done"}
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
      <div className="rw-ch-box" ref={box} data-look={chestLook(trim)} data-rare={rare ? "" : undefined} data-open={isOpen ? "" : undefined}>
        <i className="rw-ch-light" />
        {rare && <i className="rw-ch-rays" />}
        <i className="rw-ch-floor" />
        <ChestArt open={isOpen} trim={trim} big={big} />
        {hero && (
          <span className="rw-prize" data-kind={hero.kind}>
            <LineArt line={hero} />
          </span>
        )}
      </div>
      <div className="rw-ch-under">
        {receipt ? (
          <ul className="rw-ch-lines" ref={lines} aria-label="Inside">
            {hero && (
              <li data-line={hero.kind} data-hero="">
                {"n" in hero ? (
                  <>
                    <span className="sr-only">{hero.text}</span>
                    <span className="rw-won" aria-hidden="true">
                      +<b data-n={hero.n}>{hero.n}</b>
                      <small>{hero.kind.toUpperCase()}</small>
                    </span>
                    {hero.why && (
                      <span className="rw-why" aria-hidden="true">
                        {hero.why}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="rw-won-name">{hero.text}</span>
                )}
              </li>
            )}
            {beside.map((l, i) => (
              <li key={l.kind} data-line={l.kind} style={{ "--i": i } as CSSProperties}>
                <LineArt line={l} size={26} />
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
