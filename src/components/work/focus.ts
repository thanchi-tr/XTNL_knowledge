"use client";

/**
 * Where the focus goes in the Office workspace when the control that had it goes away, and how a refusal is brought to
 * the tap (the sheets are taller than a phone):
 *
 *   focusSoon(id)          a swap in place (a picked customer's × back to the field, "Archive…" to its confirm)
 *   revealProblem(formId)  after a refused save: the first field that is wrong takes the focus, else the line that says
 *                          why scrolls into view
 *   useKeepPlace(busy)     a list whose rows move when acted on: the row's control gets the focus back, or, once the row
 *                          has gone, its neighbour does (else the page). Only when nothing else has taken it.
 */
import { useCallback, useEffect, useRef } from "react";

/** How many frames to wait for the element to be drawn. */
const FRAMES = 20;

function onceDrawn(find: () => HTMLElement | null, then: (el: HTMLElement) => void, left = FRAMES): void {
  window.requestAnimationFrame(() => {
    const el = find();
    if (el) then(el);
    else if (left > 0) onceDrawn(find, then, left - 1);
  });
}

export function focusSoon(id: string): void {
  onceDrawn(
    () => {
      const el = document.getElementById(id);
      return el && !el.matches(":disabled") ? el : null;
    },
    (el) => el.focus()
  );
}

export function revealProblem(formId: string): void {
  onceDrawn(
    () => document.getElementById(formId)?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]') ?? null,
    () => {
      const form = document.getElementById(formId);
      const field = form?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)');
      if (field) field.focus();
      else form?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: "nearest" });
    }
  );
}

interface Place {
  el: HTMLElement;
  row: HTMLElement;
  near: HTMLElement[];
}

const firstControl = (row: HTMLElement) => row.querySelector<HTMLElement>("button:not(:disabled), a[href]");

export function useKeepPlace(busy: boolean): () => void {
  const place = useRef<Place | null>(null);
  // After every draw: rows move with the refreshed page, not with this hook's own state.
  useEffect(() => {
    const p = place.current;
    if (!p || busy) return;
    const active = document.activeElement;
    if (active && active !== document.body) {
      if (active !== p.el) place.current = null;
      return;
    }
    if (p.el.isConnected && !p.el.matches(":disabled")) {
      p.el.focus({ preventScroll: true });
      return;
    }
    place.current = null;
    const row = p.row.isConnected ? p.row : p.near.find((r) => r.isConnected);
    const to = (row && firstControl(row)) ?? document.getElementById("main");
    to?.focus({ preventScroll: true });
  });
  /** Call it from the tap, before the row changes. */
  return useCallback(() => {
    const el = document.activeElement;
    const row = el instanceof HTMLElement ? el.closest<HTMLElement>("li") : null;
    if (!(el instanceof HTMLElement) || !row) return;
    const near = [row.nextElementSibling, row.previousElementSibling].filter((x): x is HTMLElement => x instanceof HTMLElement);
    place.current = { el, row, near };
  }, []);
}
