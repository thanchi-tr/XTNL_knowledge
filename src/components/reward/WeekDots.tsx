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
import { useEffect, useRef } from "react";
import { EASE, play } from "@/lib/motion";
import type { DaysView, Medal } from "@/lib/reward-types";
import { PrizeArt } from "./ChestArt";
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

export function DayLine({ days, plain = false, animate = false, large = false }: { days: DaysView; plain?: boolean; animate?: boolean; /** The medal as the coin it is, the words beside it. */ large?: boolean }) {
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
    <p className="rw-day" data-large={large && days.medal && !plain ? "" : undefined}>
      {days.medal && !plain && (
        <span ref={medal} className="rw-day-m">
          <MedalGlyph medal={days.medal} size={large ? 52 : 20} />
        </span>
      )}
      <span>
        <b>{words.week ? `${words.day}.` : words.day}</b>
        {words.week && ` ${words.week}`}
      </span>
    </p>
  );
}

/** The week's medal: a struck coin in its own metal. */
export function MedalGlyph({ medal, size = 20 }: { medal: Medal; size?: number }) {
  return <PrizeArt kind={`medal-${medal}`} size={size} className="rw-medal" />;
}
