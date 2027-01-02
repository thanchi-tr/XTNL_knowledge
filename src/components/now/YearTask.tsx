"use client";

/**
 * A step of one of the year's goals, as the opening screen asks for it: what to do, when it is right, and why it is here.
 * Or the month's proof, answered "I passed" or "I tried it: not yet". Then, after a step, how it went (HowWasIt.tsx).
 */
import { useState } from "react";
import Link from "next/link";
import { MIN_PRACTICE } from "@/lib/goal-day";
import { YEAR_HREF } from "@/lib/year-goal";
import type { YearToday } from "@/lib/year-goal-page";
import { MorningsLine } from "@/components/year/Mornings";
import { HowWasIt, useRecorded, type Told } from "@/components/year/HowWasIt";
import { useTwice } from "@/components/year/useTwice";
import { lower, STEP_BY_AI } from "@/components/year/year-draft";
import { Item, Pair, TextButton, type FrameProps } from "./NowItem";

export type Another = "EASY" | "HARD" | "OTHER";
const placeWords = (y: YearToday): string => (y.slot === 0 ? "Your main goal" : `Side goal, ${y.goal}`);
const OTHERS: [Another, string][] = [["EASY", "It's too easy"], ["HARD", "It's too hard"], ["OTHER", "It doesn't fit today"]];

export function YearTask({ of: y, minutes, small, busy, yesLine, onDone, onLater, onProof, onAnother, pushKey, ...frame }: FrameProps & {
  of: YearToday;
  /** "30 min" */
  minutes: string;
  /** Asked for in five minutes first: the goal felt stuck, or the day is a light one. */
  small: boolean;
  busy: boolean;
  yesLine: string | null;
  onDone: (opts?: { mvv?: boolean }) => void;
  onLater: () => void;
  onProof: (passed: boolean, figure: string) => void;
  onAnother: (why: Another) => void;
  /** While it is to be sent each morning. */
  pushKey: string | null;
}) {
  const [asks, setAsks] = useState(false);
  const [figure, setFigure] = useState("");
  // It stands where "Just 5 min" is on other days, and can't be taken back.
  const notYet = useTwice(() => onProof(false, figure));
  const open = (
    <Link className="nw-text" href={YEAR_HREF} prefetch={false}>
      Your year
    </Link>
  );
  const why = (
    <p className="nw-sub">
      <b>Why</b> {y.because}
    </p>
  );
  if (y.kind === "proof")
    return (
      <Item
        {...frame}
        note={`${placeWords(y)}, this month's test`}
        tone="plain"
        title={y.title}
        body={
          <>
            {y.extra && <p className="nw-sub">{y.extra}</p>}
            {why}
            <p className="nw-sub">{y.do}</p>
            <label className="nw-year-f">
              <span>{y.measure || "What did you get to?"} Optional</span>
              <input className="input" maxLength={80} autoComplete="off" value={figure} onChange={(e) => setFigure(e.target.value)} />
            </label>
          </>
        }
        extra={
          <>
            {open}
            <TextButton onClick={() => !busy && notYet.tap()}>{notYet.sure ? "Sure? Not yet" : "I tried it: not yet"}</TextButton>
          </>
        }
      >
        {/* Left is Later here too, as on every step: an answer that can't be taken back never lies under that thumb. */}
        <Pair no="Later" yes="I passed" off={busy} onNo={onLater} onYes={() => onProof(true, figure)} />
      </Item>
    );
  return (
    <Item
      {...frame}
      note={`${placeWords(y)}, ${small ? `${MIN_PRACTICE} min` : minutes}`}
      tone="plain"
      title={y.title}
      body={
        <>
          {small && <p className="nw-sub">{MIN_PRACTICE} minutes is enough today. It counts.</p>}
          {y.extra && <p className="nw-sub">{y.extra}</p>}
          {y.unfinished && !small && <p className="nw-sub">{y.unfinished}</p>}
          {why}
          <p className="nw-sub">{y.do}</p>
          {y.rightWhen && (
            <p className="nw-sub">
              <b>It&apos;s right when</b> {lower(y.rightWhen)}
            </p>
          )}
          {y.tip && (
            <p className="nw-sub">
              <b>Tip</b> {y.tip}
            </p>
          )}
          {y.beside && !small && (
            <p className="nw-sub">
              <b>Also, {y.beside.minutes} minutes:</b> {y.beside.do}
            </p>
          )}
          {y.last && <p className="nw-note">{y.last}</p>}
          {y.month && <p className="nw-note">This month: {y.month}</p>}
          <p className="nw-note">{STEP_BY_AI}</p>
          <MorningsLine pushKey={pushKey} />
          {asks && (
            <div className="nw-year-o" role="group" aria-label="Why another one?">
              {OTHERS.map(([k, words]) => (
                <button key={k} type="button" className="gl-opt" disabled={busy} onClick={() => onAnother(k)}>
                  {words}
                </button>
              ))}
            </div>
          )}
        </>
      }
      extra={
        <>
          {open}
          {small ? <TextButton onClick={() => onDone()}>I did all of it</TextButton> : <TextButton onClick={() => onDone({ mvv: true })}>Just {MIN_PRACTICE} min</TextButton>}
          {!asks && <TextButton onClick={() => setAsks(true)}>Another</TextButton>}
        </>
      }
    >
      <Pair no="Later" yes={small ? `Done, ${MIN_PRACTICE} min` : "Done"} off={busy} onNo={onLater} onYes={() => onDone(small ? { mvv: true } : undefined)} yesLine={yesLine} />
    </Item>
  );
}

export function YearHow({ of: y, was, onTell, ...frame }: FrameProps & { of: YearToday; /** What was said and didn't save. */ was?: Told; /** Nothing: left out. */ onTell: (t: Told | null) => void }) {
  const [recorded, setRecorded] = useRecorded(was?.recorded);
  const [open, setOpen] = useState(was?.open ?? false);
  const told: Told = { ...(recorded.trim() ? { recorded } : {}), ...(open ? { open } : {}) };
  const any = Object.keys(told).length > 0;
  return (
    <Item {...frame} note={`Done: ${y.title}`} tone="plain" title="How was it?" body={<><p className="nw-sub">What comes next follows your answer.</p><HowWasIt of={y} busy={false} recorded={recorded} onRecorded={setRecorded} open={open} onOpen={setOpen} onTell={onTell} /></>}>
      <div className="nw-pair nw-one">
        <button type="button" className="nw-act" onClick={() => onTell(any ? told : null)}>
          {any ? "Just keep this" : "Skip"}
        </button>
      </div>
    </Item>
  );
}
