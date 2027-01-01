"use client";

/**
 * One of two finds, after a rare chest. Both stand side by side, large; a tap on one brings it forward and says what it is,
 * and "Take it" asks once more, because it can't be taken back. Keep it for later leaves both waiting: nothing here ends.
 *
 *   <PickFind choice onPick={(day, which) => pickFind(day, which, { refresh: true })} onKeep onDone/>
 *   onDone   on from the one just taken (onKeep when absent)
 *
 * A screen of its own beside PickStage, which is typed to emblems and perks: the same frame, confirm and failure.
 */
import { useEffect, useRef, useState } from "react";
import type { DayKey } from "@/lib/life-day";
import type { ChoiceShow, CollectResult, FindShow, PickFindValue } from "@/lib/collection-types";
import { announce, haptic, sound } from "@/lib/celebrate";
import { quietDay } from "@/lib/hard-day";
import { EASE, motionLevel, play } from "@/lib/motion";
import { FindArt, FindWords, type KeepLine } from "./FindArt";
import { PICK_FAILED } from "./PickStage";
import { Stage, type StageProps } from "./Stage";
import { findLines } from "./reward-words";

export type PickFindProps = StageProps & {
  choice: ChoiceShow;
  onPick: (day: DayKey, which: 0 | 1) => Promise<CollectResult<PickFindValue>>;
  onKeep: () => void;
  onDone?: () => void;
  onKeepLine?: KeepLine;
};

export const PICK_FIND_TITLE = "Pick one of two";
const BOTH = [0, 1] as const;
/** Under its picture: a quote is long, and is read once it is tapped. */
const shortName = (show: FindShow) => (show.k === "line" ? "A quote" : show.title);
const shortSub = (show: FindShow) => (show.k === "line" ? show.author : show.sub);

export function PickFind({ choice, onPick, onKeep, onDone = onKeep, onKeepLine, stage, heading }: PickFindProps) {
  const [chosen, setChosen] = useState<0 | 1 | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the server says was taken: on a second device, the one that was taken first. */
  const [taken, setTaken] = useState<PickFindValue | null>(null);
  const own = useRef<HTMLDivElement | null>(null);
  const at = stage ?? own;
  const piece = useRef<HTMLDivElement | null>(null);

  async function take() {
    if (chosen === null || busy) return;
    setBusy(true);
    setError(null);
    const res = await onPick(choice.day, chosen).catch(() => ({ ok: false as const, error: PICK_FAILED }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setTaken(res.value);
    announce(["Yours", ...findLines(res.value.find)].join(". "));
    if (res.value.duplicate || quietDay()) return;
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
        title={taken.duplicate ? "You picked this one before" : "Yours"}
        acts={
          <button type="button" className="rw-act yes" onClick={onDone}>
            Next
          </button>
        }
      >
        <div className="rw-yours" ref={piece}>
          <FindArt show={taken.find} glow />
        </div>
        <FindWords show={taken.find} onKeepLine={onKeepLine} />
      </Stage>
    );
  return (
    <Stage
      stage={at}
      heading={heading}
      className="rw-pickfind"
      note="From your chest"
      title={PICK_FIND_TITLE}
      acts={
        <>
          {/* With the buttons, which stay in view in a sheet: below the fold it would be said to no one. */}
          {error && (
            <p className="rw-err" role="alert">
              {error}
            </p>
          )}
          {/* There from the start, so nothing moves under the finger that picks. */}
          <button type="button" className="rw-act yes" onClick={() => void take()} aria-disabled={chosen === null || busy || undefined}>
            {busy ? "Taking it" : "Take it"}
          </button>
          <button type="button" className="rw-text rw-keep" onClick={onKeep} disabled={busy}>
            Keep it for later
          </button>
        </>
      }
    >
      <ul className="rw-two" data-chosen={chosen === null ? undefined : ""}>
        {BOTH.map((i) => {
          const show = choice.two[i];
          return (
            <li key={i}>
              <button type="button" className="rw-one" aria-pressed={chosen === i} disabled={busy} onClick={() => setChosen((c) => (c === i ? null : i))}>
                <FindArt show={show} glow={chosen === i} />
                <b>{shortName(show)}</b>
                {shortSub(show) && <small>{shortSub(show)}</small>}
              </button>
            </li>
          );
        })}
      </ul>
      {/* As high empty as with a fact in it: a tap moves nothing. */}
      <div className="rw-two-say" role="status">
        {chosen === null ? <p className="rw-fact">The other one can still come later.</p> : <p className={choice.two[chosen].k === "line" ? "rw-quote" : "rw-fact"}>{choice.two[chosen].text ?? choice.two[chosen].title}</p>}
      </div>
    </Stage>
  );
}
