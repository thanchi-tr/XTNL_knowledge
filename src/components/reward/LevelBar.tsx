"use client";

/**
 * The level bar, the same everywhere: `5 ▬▬▬▬▬▬──── 6`. It holds still until its XP changes; then it grows from where it
 * was, once what is flying to it has landed (motion.ts landsIn). Past a level it fills, empties, grows to the rest, and
 * the number rolls: Full only, everywhere else the end values are simply there.
 *
 *   <LevelBar view={level} xp={optimistic}/>
 *   size="you"   the XP to the next level in words under it
 *   from         the XP it starts from when it first shows, for a bar that has just taken another one's place
 *   quiet        no light and no sparks (a hard day)
 *
 * With no XP at all it is an empty track with no numbers, in the same height. `data-bar-end` is where a done task lands.
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { burst, DUR, EASE, hashSeed, landsIn, motionLevel, play, roll, sparks } from "@/lib/motion";
import { levelOf } from "@/lib/level";
import type { LevelView } from "@/lib/reward-types";
import { barPercent, barWords, toGoWords } from "./reward-words";

const GROW = 280;
/** Two totals that differ by less are the same: the screen adds up what the server adds up in another order. */
const tenth = (xp: number) => Math.round(xp * 10);
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

const scaleOf = (el: Element): number => {
  const m = /^matrix\(([-\d.e]+)/.exec(getComputedStyle(el).transform);
  return m ? Number(m[1]) : 0;
};

export interface LevelBarProps {
  view: LevelView;
  /** The total as it is on this screen, before the page has it. */
  xp?: number;
  size?: "bar" | "you";
  from?: number;
  quiet?: boolean;
  className?: string;
}

export function LevelBar({ view, xp = view.xp, size = "bar", from, quiet = false, className }: LevelBarProps) {
  const now = xp === view.xp ? view : levelOf(xp);
  const fill = useRef<HTMLElement | null>(null);
  const light = useRef<HTMLElement | null>(null);
  const left = useRef<HTMLElement | null>(null);
  const right = useRef<HTMLElement | null>(null);
  const shown = useRef(from ?? now.xp);
  const moving = useRef(0);
  /** The total a level was gained from, until its moment has played: a corrected amount in between only times it again. */
  const due = useRef<number | null>(null);

  useBeforePaint(() => {
    const again = due.current !== null;
    const was = levelOf(due.current ?? shown.current);
    due.current = null;
    shown.current = now.xp;
    const [l, r] = [left.current, right.current];
    const number = (level: number) => {
      if (l) l.textContent = String(level);
      if (r) r.textContent = String(level + 1);
    };
    number(now.level);
    if ((!again && was.level === now.level && tenth(was.xp) === tenth(now.xp)) || motionLevel() !== "full" || !fill.current) return;
    const bar = fill.current;
    const id = ++moving.current;
    const start = bar.dataset.moving === "" ? scaleOf(bar) : was.progress;
    const up = now.level > was.level;
    const wait = Math.max(0, landsIn() - 40);
    const to = (v: number) => ({ transform: `scaleX(${v})` });
    const timers: number[] = [];
    bar.dataset.moving = "";
    const done = () => {
      if (moving.current === id) delete bar.dataset.moving;
    };
    if (now.level === was.level) {
      void play(bar, [to(start), to(now.progress)], { duration: GROW, delay: wait, fill: "backwards" }).then(done);
      return;
    }
    // One run through the end of the bar and on from its start; downwards, the same the other way.
    const [end, begin] = up ? [1, 0] : [0, 1];
    const run: Keyframe[] = [{ ...to(start), easing: EASE.inout }, { ...to(end), offset: 0.5 }, { ...to(begin), offset: 0.501, easing: EASE.out }, to(now.progress)];
    void play(bar, run, { duration: GROW * 2, delay: wait, easing: "linear", fill: "backwards" }).then(done);
    // The old number stands until the bar is full.
    number(was.level);
    if (up) due.current = was.xp;
    timers.push(
      window.setTimeout(() => {
        due.current = null;
        if (!up) return number(now.level);
        roll(r, String(now.level + 1));
        if (quiet) return roll(l, String(now.level));
        // The new number lands large and settles: the one moment the bar is allowed to be loud.
        if (l) {
          l.textContent = String(now.level);
          l.dataset.new = "";
          timers.push(window.setTimeout(() => delete l.dataset.new, 800));
        }
        void play(l, [{ transform: "translateY(-3px) scale(3.4)", opacity: 0, easing: EASE.out }, { transform: "translateY(-3px) scale(2.4)", opacity: 1, offset: 0.2 }, { transform: "translateY(-3px) scale(2.3)", opacity: 1, offset: 0.68, easing: EASE.inout }, { transform: "translateY(0) scale(1)", opacity: 1 }], { duration: 1200, easing: "linear", fill: "none", flourish: true });
        void play(bar.parentElement, [{ transform: "scaleY(1)", easing: EASE.out }, { transform: "scaleY(2.2)", offset: 0.25, easing: EASE.inout }, { transform: "scaleY(1)" }], { duration: 760, easing: "linear", fill: "none", flourish: true });
      }, wait + GROW)
    );
    if (up && !quiet)
      timers.push(
        window.setTimeout(() => {
          const end = right.current?.parentElement?.querySelector("[data-bar-end]")?.getBoundingClientRect();
          if (end && end.width > 0) sparks(end.right, end.top + end.height / 2, 14 + (hashSeed(`level:${now.level}`) % 5), `level:${now.level}`);
          const at = l?.getBoundingClientRect();
          if (at && at.width > 0) burst(at.left + at.width / 2, at.top + at.height / 2, 22, `number:${now.level}`, { color: "var(--xp)", spread: 90 });
          void play(light.current, [{ transform: "translateX(-100%)", opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { transform: "translateX(100%)", opacity: 0 }], { duration: 500, easing: EASE.inout, fill: "none", flourish: true });
        }, wait + GROW)
      );
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      if (l) delete l.dataset.new;
    };
    // What was on screen before is the refs'; only the total moves it.
  }, [tenth(now.xp), now.level]);

  const none = now.xp <= 0;
  return (
    <div className={["rw-lv", className].filter(Boolean).join(" ")} data-size={size} data-none={none ? "" : undefined} data-ledger-target="xp">
      <div
        className="rw-lv-row"
        {...(none ? { "aria-hidden": true } : { role: "meter", "aria-label": `Level ${now.level}`, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": barPercent(now), "aria-valuetext": barWords(now) })}
      >
        <b ref={left}>{now.level}</b>
        <span className="rw-lv-bar">
          <i ref={fill} style={{ transform: `scaleX(${now.progress})` }} />
          <i ref={light} className="rw-lv-light" />
          <i className="rw-lv-end" data-bar-end="" />
        </span>
        <span ref={right}>{now.level + 1}</span>
      </div>
      {size === "you" && !none && (
        <p className="rw-lv-go" aria-hidden="true">
          {toGoWords(now)}
        </p>
      )}
    </div>
  );
}

/** Its place before the level is known. */
export function LevelBarFrame() {
  return (
    <div className="rw-lv" data-none="" aria-hidden="true">
      <div className="rw-lv-row">
        <b>0</b>
        <span className="rw-lv-bar" />
        <span>1</span>
      </div>
    </div>
  );
}

export const BAR_MS = { land: DUR.slow, grow: GROW } as const;
