"use client";

/**
 * What the day earned, on the opening screen: a batch of cards behind you, the first screen after days away, and the
 * part of the finished screen that is the reward itself. The chest and the choices are components/reward's own.
 */
import type { RefObject } from "react";
import { PrizeArt } from "@/components/reward/ChestArt";
import { DayLine, WeekDots } from "@/components/reward/WeekDots";
import { LevelBar } from "@/components/reward/LevelBar";
import { many } from "@/lib/now-box";
import type { DaysView, LevelView } from "@/lib/reward-types";

type Stage = RefObject<HTMLDivElement | null>;

/** The last card of a batch of three or more is behind you. */
export function CardsDone({ stage, right, of, onNext }: { stage: Stage; right: number; of: number; onNext: () => void }) {
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item nw-big" ref={stage} tabIndex={-1}>
          <p className="nw-note">Cards</p>
          <h1>{many(of, "card")}</h1>
          {right > 0 && <p className="nw-sub">{right === of ? "All right the first time" : `${right} right the first time`}</p>}
        </div>
      </div>
      <div className="nw-acts">
        <button type="button" className="nw-act yes" onClick={onNext}>
          Next
        </button>
      </div>
    </>
  );
}

/** `level` null: there is none yet. `set`: the days are set aside. `onAway` null: they were already. */
export function Welcome({ stage, total, level, set, busy, onAway, onStart }: { stage: Stage; total: number; level: number | null; set: boolean; busy: boolean; onAway: (() => void) | null; onStart: () => void }) {
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item nw-big" ref={stage} tabIndex={-1}>
          <h1>Welcome back</h1>
          <p className="nw-sub">
            Day {total} is still yours{level ? `, and so is level ${level}` : ""}.
          </p>
          <p className="nw-sub" role="status">
            {set ? "Those days are set aside. They count against nothing." : "Start with something small."}
          </p>
        </div>
      </div>
      <div className="nw-acts">
        {!set && onAway && (
          <button type="button" className="nw-act" onClick={onAway} disabled={busy}>
            {busy ? "Saving" : "I was ill or away"}
          </button>
        )}
        <button type="button" className="nw-act yes" onClick={onStart}>
          Start
        </button>
      </div>
    </>
  );
}

export interface DayReward {
  level: LevelView;
  xp: number;
  /** The XP the bar at the top still showed when this screen took its place. */
  from: number;
  days: DaysView | null;
  /** A hard day: its number alone, no medal and nothing asked for. */
  plain: boolean;
  /** What waited for the day's end, a line each. */
  seals: readonly string[];
  /** "Last week paid 36 MP", on the day it is judged. */
  lastWeek: string | null;
}

/** "+46 XP", as large as the day deserves, with the thing itself beside it. */
export function DayWon({ words }: { words: string }) {
  const [amount, unit] = words.split(" ");
  return (
    <p className="nw-won">
      <PrizeArt kind="xp" size={58} />
      <span className="rw-won">
        {amount} <small>{unit}</small>
      </span>
    </p>
  );
}

/** Warm light from behind the amount, up the top of the screen; the sky you stand under is on You, where it has room. */
export const EndLight = () => <div className="nw-sky" aria-hidden="true" />;

export function EndReward({ level, xp, from, days, plain, seals, lastWeek }: DayReward) {
  const counted = days !== null && days.total > 0;
  return (
    <div className="nw-reward">
      <LevelBar view={level} xp={xp} from={from} quiet={plain} />
      {counted && <WeekDots days={days} animate />}
      {counted && <DayLine days={days} plain={plain} animate large />}
      {(seals.length > 0 || lastWeek) && (
        <ul className="nw-seals" aria-label="Today brought">
          {seals.map((s) => (
            <li key={s}>{s}</li>
          ))}
          {lastWeek && <li data-tone="plain">{lastWeek}</li>}
        </ul>
      )}
    </div>
  );
}
