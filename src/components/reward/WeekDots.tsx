"use client";

/**
 * The week as seven dots, Monday first, and the line under it. Done is a full dot, a rest day half of one, a day set
 * aside a dash, today a ring until something is done. A missed day and one still ahead are the same small point: a gap
 * is never red and never named.
 *
 *   <WeekDots days={days} animate/>   `animate`: the dots fill one after another as it shows, once (Full only)
 *   <DayLine days={days} plain?/>     "Day 12" and the week's medal; `plain`: the day's number alone
 *   <MedalGlyph medal="silver"/>
 */
import { useEffect, useId, useRef } from "react";
import { EASE, play } from "@/lib/motion";
import type { DaysView, Medal } from "@/lib/reward-types";
import { DAY_NAMES, dayWords, weekWords } from "./reward-words";

const EACH = 40;
const FILL = 200;

export function WeekDots({ days, animate = false }: { days: DaysView; animate?: boolean }) {
  const box = useRef<HTMLDivElement | null>(null);
  const played = useRef(false);
  useEffect(() => {
    if (!animate || played.current) return;
    played.current = true;
    box.current?.querySelectorAll("[data-fill]").forEach((el, i) => void play(el, [{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: FILL, delay: 200 + i * EACH, easing: EASE.stamp, fill: "backwards" }));
  }, [animate]);
  const today = days.dots.findIndex((d) => d.state === "ahead");
  const at = today === -1 ? 6 : today - 1;
  return (
    <div className="rw-week" ref={box} role="img" aria-label={weekWords(days)}>
      {days.dots.map((d, i) => (
        <span key={d.day} data-state={d.state} data-today={i === at ? "" : undefined}>
          <b>{DAY_NAMES[i][0]}</b>
          <i data-fill={d.state === "done" || d.state === "rest" ? "" : undefined} />
        </span>
      ))}
    </div>
  );
}

export function DayLine({ days, plain = false, animate = false }: { days: DaysView; plain?: boolean; animate?: boolean }) {
  const medal = useRef<HTMLSpanElement | null>(null);
  const played = useRef(false);
  useEffect(() => {
    if (!animate || played.current) return;
    played.current = true;
    // Last of all: after the seven dots.
    void play(medal.current, [{ transform: "translateY(-8px) scale(1.3)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 240, delay: 200 + 7 * EACH + FILL, easing: EASE.stamp, fill: "backwards" });
  }, [animate]);
  const words = dayWords(days, plain);
  if (!words) return null;
  return (
    <p className="rw-day">
      {days.medal && !plain && (
        <span ref={medal} className="rw-day-m">
          <MedalGlyph medal={days.medal} />
        </span>
      )}
      <b>{words.week ? `${words.day}.` : words.day}</b>
      {words.week && ` ${words.week}`}
    </p>
  );
}

/** A coin on two short ribbons, in its own metal. */
export function MedalGlyph({ medal, size = 20 }: { medal: Medal; size?: number }) {
  const id = useId();
  return (
    <svg className="rw-medal" data-medal={medal} viewBox="0 0 20 20" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--mt-a)" />
          <stop offset=".5" stopColor="var(--mt-m)" />
          <stop offset="1" stopColor="var(--mt-b)" />
        </linearGradient>
      </defs>
      <path d="M5.4 .8h3.4l2 5.4H7.6zM14.6 .8h-3.4l-2 5.4h3.2z" fill="var(--mt-b)" />
      <circle cx="10" cy="12.4" r="6.8" fill={`url(#${id})`} />
      <circle cx="10" cy="12.4" r="4.7" fill="none" stroke="var(--mt-b)" strokeOpacity=".55" strokeWidth=".9" />
      <path d="M10 9.6l.86 1.8 1.96.26-1.43 1.37.36 1.95L10 14.03l-1.75.95.36-1.95-1.43-1.37 1.96-.26z" fill="var(--mt-b)" />
    </svg>
  );
}
