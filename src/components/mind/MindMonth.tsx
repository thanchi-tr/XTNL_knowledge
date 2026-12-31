"use client";

/**
 * "How you've been" on Body › Mind: the last MONTH_DAYS in one calm picture, one sentence, and the day picked in words
 * with the quote it got (words and picking: src/lib/mind-month.ts). Nothing is worked out between days: no line joins
 * them, a day with no check-up is blank, and every mark is the same ink, so no value is coloured as better.
 *
 *   picture   from PICTURE_FROM checked days: each day's mood as a capsule from its lowest to its highest, then life and
 *             the goal as bars in five heights, each row only once it was answered. Decoration to a screen reader: the
 *             panel says the picked day, and "All check-ups" under it says every value. A tap picks the nearest checked day
 *   Earlier   and Later step through the checked days, for a thumb and for the keyboard
 *   panel     always there, the latest day first: when, how it felt, what else was answered, Delete, and the quote
 *
 * The picked day is the card's, so a new check-in brings the panel back to it. Laid out at 344 first; from a 1000 px
 * column the panel stands beside the picture (mind.css).
 */
import { useId, useRef, type CSSProperties, type MouseEvent } from "react";
import Link from "next/link";
import { addDays, type DayKey } from "@/lib/life-day";
import { AXIS_WORDS, GRID_MAX, GRID_MIN, MONTH_DAYS, dayLabelOf, type MindDay } from "@/lib/mind";
import { PICTURE_FROM, checkLinesOf, columnOf, daySaidOf, nearestDayOf, type MonthLine } from "@/lib/mind-month";
import type { QuoteLine } from "@/lib/quotes";
import { Button } from "@/components/ui/Button";
import { DeleteCheck, useCheckDelete } from "./CheckDelete";
import type { MindActions } from "./types";

const at = (vars: Record<string, number>) => vars as CSSProperties;
/** A mood's place down the band, 0 at the top (pleasant) to 1. */
const down = (v: number) => (GRID_MAX - v) / (GRID_MAX - GRID_MIN);

export function MindMonth({
  month,
  today,
  line,
  goalHref,
  hasGoal,
  quotes,
  picked,
  onPick,
  deleteCheck,
  onGone,
  focusAway,
}: {
  /** The checked days, oldest first; at least one. */
  month: readonly MindDay[];
  today: DayKey;
  line: MonthLine | null;
  /** The main goal's page, beside a line about the goal. */
  goalHref: string | null;
  hasGoal: boolean;
  quotes: Readonly<Record<DayKey, QuoteLine>>;
  /** The day the panel shows; null or a day that is gone: the latest. */
  picked: DayKey | null;
  onPick: (day: DayKey) => void;
  deleteCheck: MindActions["deleteCheck"];
  onGone: (id: string) => void;
  /** The last day went with its check-in, and this with it: the focus goes back to the page. */
  focusAway: () => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement | null>(null);
  const del = useCheckDelete({ deleteCheck, onGone, focus: () => (panel.current ? panel.current.focus({ preventScroll: true }) : focusAway()) });
  const found = month.findIndex((d) => d.day === picked);
  const i = found < 0 ? month.length - 1 : found;
  const day = month[i];
  const drawn = month.length >= PICTURE_FROM;
  const quote = quotes[day.day];
  const said = daySaidOf(day.day);
  const lines = day.checks.map((c) => ({ id: c.id, ...checkLinesOf(c, hasGoal) }));
  const one = lines.length === 1;
  const step = (by: number) => {
    const to = month[i + by];
    if (to) onPick(to.day);
  };

  function tap(e: MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const to = box.width > 0 ? nearestDayOf(month, today, Math.floor(((e.clientX - box.left) / box.width) * MONTH_DAYS)) : null;
    if (to) onPick(to);
  }

  const bars = (key: "life" | "goal", name: string) =>
    month.some((d) => d[key] !== null) && (
      <>
        <p className="mind-pic-w">{name}</p>
        <div className="mind-pic-band">
          {month.map((d) => {
            const v = d[key];
            return v === null ? null : <i key={d.day} className="mind-pic-bar" style={at({ "--d": columnOf(d.day, today), "--v": v + 1 })} />;
          })}
        </div>
      </>
    );

  return (
    <section className="card pad-l mind-card" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="mind-month-h">
        How you&apos;ve been
      </h2>
      {line && (
        <div>
          <p className="mind-month-line">{line.text}</p>
          {line.goal && goalHref && (
            <Link className="mind-quotes" href={goalHref}>
              Open your goal
            </Link>
          )}
        </div>
      )}
      <div className="mind-month">
        {drawn && (
          <div className="mind-pic" aria-hidden="true" onClick={tap}>
            <i className="mind-pic-day" style={at({ "--d": columnOf(day.day, today) })} />
            <p className="mind-pic-w">{AXIS_WORDS.valence.high}</p>
            <div className="mind-pic-band mind-pic-mood">
              {month.map((d) => (
                <i key={d.day} className="mind-pic-cap" style={at({ "--d": columnOf(d.day, today), "--t": down(d.high), "--b": down(d.low) })} />
              ))}
            </div>
            <p className="mind-pic-w">{AXIS_WORDS.valence.low}</p>
            {bars("life", "Life")}
            {bars("goal", hasGoal ? "Your goal" : "Where you're heading")}
            <p className="mind-pic-axis">
              <span>{dayLabelOf(addDays(today, -(MONTH_DAYS - 1))).replace(/^\S+ /, "")}</span>
              <span>Today</span>
            </p>
          </div>
        )}
        <div className="mind-month-side">
          {month.length > 1 && (
            <div className="mind-month-nav">
              {/* aria-disabled, not disabled: the one just tapped keeps the focus at the last day. */}
              <Button variant="secondary" aria-disabled={i === 0} onClick={() => step(-1)}>
                Earlier
              </Button>
              <Button variant="secondary" aria-disabled={i === month.length - 1} onClick={() => step(1)}>
                Later
              </Button>
            </div>
          )}
          <div ref={panel} tabIndex={-1} className="mind-day" data-quotes={month.some((d) => quotes[d.day]) ? "" : undefined} aria-live="polite">
            <h3 className="mind-day-h t-num">{one ? `${said}, ${lines[0].time}` : said}</h3>
            {lines.map((l) => (
              <div key={l.id} className="mind-day-check">
                <div className="mind-day-said">
                  {!one && <p className="mind-day-time t-num">{l.time}</p>}
                  <p className="mind-day-feel">{l.feel}</p>
                  {l.rest && <p className="mind-day-rest">{l.rest}</p>}
                  {del.error?.id === l.id && (
                    <p role="alert" className="t-error">
                      {del.error.text}
                    </p>
                  )}
                </div>
                <DeleteCheck of={del} id={l.id} when={`${said}, ${l.time}`} />
              </div>
            ))}
            {quote && (
              <figure className="mind-day-quote">
                <blockquote>{quote.text}</blockquote>
                {quote.author && <figcaption>{quote.author}</figcaption>}
              </figure>
            )}
          </div>
          <p className="sr-only" role="status">
            {del.said}
          </p>
        </div>
      </div>
    </section>
  );
}
