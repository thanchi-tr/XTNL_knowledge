"use client";

/**
 * The chips' strip. It scrolls sideways, and every path is its own page, so each one drew the strip from the start again:
 * the open path's chip is brought into sight before the page is painted. Only the strip moves, never the page.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";

interface Span {
  left: number;
  width: number;
}

/** Where the strip scrolls to: nowhere when the chip is already in full view, else with the chip in the middle. */
export function stripScrollFor(strip: Span & { scroll: number }, chip: Span): number {
  const start = chip.left - strip.left;
  if (start >= 0 && start + chip.width <= strip.width) return strip.scroll;
  return Math.max(0, Math.round(strip.scroll + start + chip.width / 2 - strip.width / 2));
}

export function PathStrip({ current, children }: { current: string; children: ReactNode }) {
  const strip = useRef<HTMLUListElement | null>(null);
  useLayoutEffect(() => {
    const el = strip.current;
    const chip = el?.querySelector('[aria-current="page"]');
    if (!el || !chip) return;
    const s = el.getBoundingClientRect();
    el.scrollLeft = stripScrollFor({ left: s.left, width: s.width, scroll: el.scrollLeft }, chip.getBoundingClientRect());
  }, [current]);
  return (
    <ul ref={strip} className="pathchips">
      {children}
    </ul>
  );
}
