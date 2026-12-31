"use client";

/**
 * One habit's last five weeks: its name with its rhythm, a square a day (Monday first, this week last), and what they
 * come to in a line. A tap or an arrow key names the day under the grid, with "Record yesterday" where that still can
 * be. One tab stop, as the year's grid has. Read-only.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { addDays, type DayKey } from "@/lib/life-day";
import { RECORD_YESTERDAY_HREF } from "@/lib/shortcuts";
import { TASK_ICONS } from "@/lib/task-style";
import { bestLineOf, dayDetailOf, dayShortLabel, dayStateWord, targetLineOf, weeksLineOf, type HabitYearCard } from "@/lib/habit-history";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

/** The arrow keys, Home and End over the days that have a square; null when the key does not move. */
export function moveInWeeks(i: number, key: string, has: (i: number) => boolean, count: number): number | null {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[key];
  if (step !== undefined) return i + step >= 0 && i + step < count && has(i + step) ? i + step : null;
  if (key !== "Home" && key !== "End") return null;
  const row = Array.from({ length: 7 }, (_, k) => i - (i % 7) + k).filter(has);
  return (key === "Home" ? row[0] : row[row.length - 1]) ?? null;
}

export function HabitWeeks({ card, today }: { card: HabitYearCard; today: DayKey }) {
  const uid = useId();
  const { days } = card.weeks;
  const has = (i: number) => days[i]?.code != null;
  const last = days.reduce((at, d, i) => (d.code != null ? i : at), -1);
  const [focus, setFocus] = useState(last);
  const [named, setNamed] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const at = has(focus) ? focus : last;
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.focus({ preventScroll: true });
  }, [at]);

  const day = at >= 0 ? days[at] : null;
  const target = targetLineOf(card);
  const best = bestLineOf(card.longest, card.unit);
  const weeks = Array.from({ length: days.length / 7 }, (_, r) => days.slice(r * 7, r * 7 + 7));
  // Weeks before it began are left out: a new habit is one short row, not four blank ones over it.
  const from = Math.max(0, weeks.findIndex((w) => w.some((d) => d.code != null)));
  const rows = weeks.slice(from);
  return (
    <article className="hh-week-card" data-hue={card.hue} aria-labelledby={`${uid}-h`}>
      <header className="hh-week-head">
        <span className="hh-glyph" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path d={TASK_ICONS[card.icon ?? "check"]} />
          </svg>
        </span>
        <h2 id={`${uid}-h`} className="hh-week-name">
          {card.title} <span className="hh-week-rule">{card.rule}</span>
        </h2>
      </header>
      <div className="hh-week-letters" aria-hidden="true">
        {LETTERS.map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
      <div
        ref={gridRef}
        role="grid"
        className="hh-week-grid"
        aria-label={`${card.title}, the last ${weeks.length} weeks: a square a day`}
        aria-describedby={`${uid}-s`}
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
          if (!el) return;
          setFocus(Number(el.dataset.i));
          setNamed(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setNamed(true);
            return;
          }
          const j = moveInWeeks(at, e.key, has, days.length);
          if (j == null) return;
          e.preventDefault();
          moved.current = true;
          setFocus(j);
          setNamed(true);
        }}
      >
        {rows.map((week, r) => (
          <div key={r} role="row" className="hh-week-row">
            {week.map((d, c) => {
              const i = (from + r) * 7 + c;
              if (d.code == null) return <div key={c} role="gridcell" className="hh-week-sq" data-pad="" aria-hidden="true" />;
              return (
                <div
                  key={c}
                  role="gridcell"
                  className="hh-week-sq"
                  data-i={i}
                  data-s={d.code}
                  data-today={d.day === today ? "" : undefined}
                  aria-selected={named && i === at}
                  tabIndex={i === at ? 0 : -1}
                  aria-label={`${dayShortLabel(d.day)}: ${dayStateWord(d.code, card.notes[d.day], d.day, today)}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      {named && day?.code != null && (
        <div className="hh-week-day">
          <p className="t-meta" aria-live="polite">
            {dayShortLabel(day.day)}. {dayDetailOf(day.code, card.notes[day.day], day.day, today, card.mvv)}
          </p>
          {day.day === addDays(today, -1) && day.code === "o" && (
            <Link className="hh-pop-link" href={RECORD_YESTERDAY_HREF}>
              Record yesterday
            </Link>
          )}
        </div>
      )}
      <p id={`${uid}-s`} className="hh-week-line">
        {card.startDay > today ? `Starts ${dayShortLabel(card.startDay)}` : weeksLineOf(card.weeks)}
      </p>
      {(target || best) && (
        <p className="t-meta hh-week-more">
          {target && <span className="hh-keep">{target}</span>}
          {best && <span className="hh-keep">{best}</span>}
        </p>
      )}
    </article>
  );
}
