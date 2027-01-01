"use client";

/**
 * The finished screen, which is the day's reward: the goal it was for, what the day came to in light, the level and the week, what the chest
 * held to keep, then the day's quote and what was done. On an account where something basic was never begun,
 * and nothing was done today, it is a start instead (now-model startsOf): a goal in one field (GoalStart.tsx), and a few
 * smaller rows, each the first of its kind.
 * What it still offers under that is the screen's own (NowScreen), handed in as `children`.
 */
import { useId, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import type { EndGoalShow } from "@/lib/goal-end";
import type { FindShow, FreshView } from "@/lib/collection-types";
import { STARTERS } from "@/lib/starters";
import { many } from "@/lib/now-box";
import { Icon } from "@/components/ui/Icon";
import { GoalStart, type GoalStartProps } from "./GoalStart";
import { MovesRow, type AllRow } from "./NowAll";
import type { NowItem, Start } from "./now-model";
import { DayWon, EndFind, EndFresh, EndGoal, EndLight, EndReward, type DayReward } from "./NowRewards";
import { Waits, settled } from "./pieces";

/** The day's quote as it stays here: its words and who said them. */
export interface EndQuote {
  text: string;
  author: string | null;
}

export interface NowEndProps {
  stage: RefObject<HTMLDivElement | null>;
  title: string;
  /** What the day paid; empty for nothing. */
  earned: string;
  /** Null before the first XP of all, and on the start of an account. */
  reward: DayReward | null;
  /** What today's chest held to keep; null for nothing, and on a hard day. */
  find?: FindShow | null;
  /** What was won today without a chest; empty on a hard day. */
  fresh?: readonly FreshView[];
  quote: EndQuote | null;
  /** Never begun, in order; empty on an ordinary day. */
  starts: readonly Start[];
  /** What the question for a goal needs, when that is the first of them. */
  ask?: GoalStartProps & { turn: number };
  /** How today is after yesterday, in words; null with nothing to set beside it, and on a hard day. */
  since?: string | null;
  /** Opens the box with a line in it. */
  onLine: (line: string) => void;
  /** Opens the box for a card. */
  onLearn: () => void;
  /** Runs a tap only once this screen has been up a moment: the last screen's button was where a row is now. */
  armed: (fn: () => void) => void;
  /** Musts put off and still open. */
  staying: readonly NowItem[];
  onPick: (id: string) => void;
  log: readonly AllRow[];
  /** The main goal as today leaves it; null with none, and on a hard day without it. */
  goal: EndGoalShow | null;
  /** A hard day: the goal's bar has no colour and does not move. */
  quiet?: boolean;
  /** How near today's chest is, while it is still closed. */
  chest?: ReactNode;
  nextDay: string;
  children: ReactNode;
}

export function NowEnd({ stage, title, earned, reward, find = null, fresh = [], quote, starts, ask, since, onLine, onLearn, armed, staying, onPick, log, goal, quiet = false, chest, nextDay, children }: NowEndProps) {
  const begin = starts.length > 0;
  /** The amount is the day's headline, but on a hard day, which is not about amounts. */
  const big = earned !== "" && !begin && !reward?.plain;
  const asks = ask !== undefined && starts.includes("goal");
  const said = since && <p className="nw-since">{since}</p>;
  return (
    <>
      <div className="nw-scroll">
        {reward && !begin && <EndLight />}
        <div className={begin ? "nw-item nw-start" : "nw-item nw-end"} ref={stage} tabIndex={-1}>
          {asks ? (
            said
          ) : goal && !begin ? (
            <>
              <div data-won={big ? "" : undefined}>
                <h1>{title}</h1>
              </div>
              <EndGoal show={goal} quiet={quiet} />
              {(earned || said) && (
                <div>
                  {big ? <DayWon words={earned} small /> : earned && <p className="nw-earned">{earned}</p>}
                  {said}
                </div>
              )}
            </>
          ) : (
            <div data-won={big ? "" : undefined}>
              <h1>{begin ? "Start with one small thing" : title}</h1>
              {big ? <DayWon words={earned} /> : earned && !begin && <p className="nw-earned">{earned}</p>}
              {said}
            </div>
          )}
          {reward && !begin && <EndReward {...reward} />}
          {chest}
          {fresh.length > 0 && !begin && <EndFresh won={fresh} />}
          {find && !begin && <EndFind show={find} quoted={quote !== null} />}
          {quote && (
            <figure className="nw-quote">
              <blockquote>{quote.text}</blockquote>
              {quote.author && <figcaption>{quote.author}</figcaption>}
            </figure>
          )}
          {asks && ask && <GoalStart key={ask.turn} onStart={ask.onStart} onHard={ask.onHard} people={ask.people} />}
          {begin && <Starts starts={starts} onLine={onLine} onLearn={onLearn} armed={armed} />}
          {staying.length > 0 && (
            <div>
              <p className="nw-sub">
                {many(staying.length, "must")} {staying.length === 1 ? "is" : "are"} still open
              </p>
              <Waits items={staying} onPick={onPick} />
            </div>
          )}
          {log.length > LOG_OPEN ? (
            <details className="nw-moves nw-what">
              <summary className="nw-row">
                <span className="nw-row-t">What you did</span>
                <span className="nw-row-e">{log.length}</span>
                <Icon name="chev" size={16} />
              </summary>
              <Log rows={log} />
            </details>
          ) : (
            log.length > 0 && <Log rows={log} />
          )}
          {nextDay && <p className="nw-next">Tomorrow: {nextDay}</p>}
        </div>
      </div>
      <div className="nw-acts">{children}</div>
    </>
  );
}

/** Past this many the day's list is folded: the screen is what they came to. */
const LOG_OPEN = 4;

const Log = ({ rows }: { rows: readonly AllRow[] }) => (
  <ul className="nw-log" aria-label="Done today">
    {rows.map((l) => (
      <Logged key={l.id} row={l} />
    ))}
  </ul>
);

/** One thing done today; one with a page of its own is the way to it. */
function Logged({ row }: { row: AllRow }) {
  if (row.moves)
    return (
      <li className="nw-log-more">
        <MovesRow name={row.name} end={row.end} moves={row.moves} />
      </li>
    );
  const words = (
    <>
      <span>{row.name}</span>
      <span>{row.end}</span>
    </>
  );
  return row.href ? (
    <li className="nw-log-to">
      <Link href={row.href} prefetch={false}>
        {words}
        <Icon name="chev" size={16} />
      </Link>
    </li>
  ) : (
    <li>{words}</li>
  );
}

/** A name and what it means, as every other row of this screen says them. */
const words = (name: string, sub: string) => (
  <>
    <span className="nw-row-w">
      <span className="nw-row-t">{name}</span>
      <span className="nw-row-s">{sub}</span>
    </span>
    <Icon name="chev" size={16} />
  </>
);

/** What a first habit can be. "Practise" is none of them: what is practised is the goal, asked for over these rows. */
const HABITS = STARTERS.filter((s) => s.name !== "Practise");

function Starts({ starts, onLine, onLearn, armed }: Pick<NowEndProps, "starts" | "onLine" | "onLearn" | "armed">) {
  const id = useId();
  /** The habits themselves, one tap in. */
  const [habits, setHabits] = useState(false);
  const row: Record<Exclude<Start, "goal">, ReactNode> = {
    habit: (
      <>
        <button type="button" className="nw-row nw-turn" aria-expanded={habits} aria-controls={habits ? id : undefined} onClick={() => armed(() => setHabits((on) => !on))}>
          {words("One small habit", "Walk, read or stretch")}
        </button>
        {habits && (
          <ul className="nw-habits" id={id}>
            {HABITS.map((s) => (
              <li key={s.name}>
                <button type="button" className="nw-row" aria-haspopup="dialog" onClick={() => onLine(s.line)}>
                  {words(s.name, s.sub)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </>
    ),
    card: (
      <button type="button" className="nw-row" aria-haspopup="dialog" onClick={() => armed(onLearn)}>
        {words("Write down one thing you learned", "It comes back before you forget it")}
      </button>
    ),
    place: (
      <Link className="nw-row" href="/places/new" prefetch={false} onClick={(e) => !settled(armed) && e.preventDefault()}>
        {words("Save a place you like", "Photo, stars, a few words")}
      </Link>
    ),
  };
  const small = starts.filter((s) => s !== "goal");
  if (small.length === 0) return null;
  return (
    <div className="nw-small">
      {starts.includes("goal") && <h2 id={`${id}-h`}>Or start smaller</h2>}
      <ul className="nw-starts" aria-labelledby={starts.includes("goal") ? `${id}-h` : undefined}>
        {small.map((s) => (
          <li key={s}>{row[s]}</li>
        ))}
      </ul>
    </div>
  );
}
