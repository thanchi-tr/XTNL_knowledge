"use client";

/**
 * What the day earned, on the opening screen: a batch of cards behind you, the first screen after days away, and the
 * part of the finished screen that is the reward itself. The chest and the choices are components/reward's own.
 */
import type { RefObject } from "react";
import Link from "next/link";
import { COLLECTION_PATH } from "@/components/shell/nav";
import { ChestArt, PrizeArt } from "@/components/reward/ChestArt";
import { FindArt } from "@/components/reward/FindArt";
import { DayLine, WeekDots } from "@/components/reward/WeekDots";
import { LevelBar } from "@/components/reward/LevelBar";
import { quoteOf } from "@/components/reward/reward-words";
import { Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import type { FindShow, FreshView } from "@/lib/collection-types";
import type { EndGoalShow } from "@/lib/goal-end";
import { goalHref } from "@/lib/goal-view";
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

/** "+46 XP", as large as the day deserves, with the thing itself beside it. `small`: the goal stands over it, and is read first. */
export function DayWon({ words, small = false }: { words: string; small?: boolean }) {
  const [amount, unit] = words.split(" ");
  return (
    <p className="nw-won" data-small={small ? "" : undefined}>
      <PrizeArt kind="xp" size={small ? 40 : 58} />
      <span className="rw-won">
        {amount} <small>{unit}</small>
      </span>
    </p>
  );
}

/** The goal the day was for, over what it paid: its name, its step, the bar with today's piece, one line. `quiet`: a hard day, with no colour and no movement. */
export function EndGoal({ show, quiet }: { show: EndGoalShow; quiet: boolean }) {
  const { bar } = show;
  return (
    <Link className="nw-far nw-goal-end" href={show.href ?? goalHref(show.id)} prefetch={false} data-quiet={quiet ? "" : undefined}>
      <p className="nw-far-g">{show.name}</p>
      {show.step && <p className="nw-note nw-far-g">{show.step}</p>}
      {/* The line under it says the same in words. */}
      {bar && <div aria-hidden="true"><Meter value={bar.before} gain={bar.now > bar.before ? { value: bar.now, from: quiet ? null : bar.before, kind: "xp" } : undefined} thin label="Practised" valueText={show.line} /></div>}
      <p className="nw-note nw-far-g">{show.line}</p>
    </Link>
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

const FRESH_SHOWN = 1;
/** What was won today by doing, with its picture: the rarest alone, and how many more wait in the collection. */
export function EndFresh({ won }: { won: readonly FreshView[] }) {
  // XP that came on top stands in no collection: beside a thing won it is a line of its own.
  const things = won.filter((x) => !x.id.startsWith("boost"));
  const extra = things.length > 0 ? won.filter((x) => x.id.startsWith("boost")) : [];
  const shown = (things.length > 0 ? things : won).slice(0, FRESH_SHOWN);
  const more = things.length - FRESH_SHOWN;
  return (
    <ul className="nw-fresh" aria-label="Won today">
      {shown.map((x) => (
        <li key={x.id}>
          <Link className="nw-found" href={COLLECTION_PATH} prefetch={false}>
            {x.wood ? <ChestArt trim={x.wood} size={72} /> : <span className="rw-solid nw-fresh-art" style={{ backgroundImage: `url(${x.art})` }} aria-hidden="true" />}
            <span className="nw-row-w">
              <span className="nw-row-t">{x.title}</span>
              <span className="nw-row-s">{x.sub}</span>
            </span>
            <Icon name="chev" size={16} />
          </Link>
        </li>
      ))}
      {more > 0 && <li className="nw-fresh-more">And {more} more in your collection</li>}
      {extra.map((x) => (
        <li key={x.id} className="nw-fresh-more">
          {x.title}. {x.sub}
        </li>
      ))}
    </ul>
  );
}

/**
 * What today's chest held to keep, and the way to where it stands. A quote is set as the day's quote when the check-up
 * brought none (`quoted`); beside one it is a row like any other, so the screen never ends on two.
 */
export function EndFind({ show, quoted }: { show: FindShow; quoted: boolean }) {
  if (show.k === "line" && !quoted)
    return (
      <figure className="nw-quote">
        <blockquote>{quoteOf(show)}</blockquote>
        {show.author && <figcaption>{show.author}</figcaption>}
      </figure>
    );
  const under = show.sub ?? (show.k === "boost" || show.k === "treat" ? show.text : null);
  return (
    <Link className="nw-found" href={COLLECTION_PATH} prefetch={false}>
      <FindArt show={show} size={72} />
      <span className="nw-row-w">
        <span className="nw-row-t">{show.title}</span>
        {under && <span className="nw-row-s">{under}</span>}
      </span>
      <Icon name="chev" size={16} />
    </Link>
  );
}
