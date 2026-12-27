"use client";

/**
 * Where the keyboard goes when the control it was on disappears. Without this it falls to the page, and a screen reader
 * starts again from the top.
 *
 *   useFocusNext()   call it with a name before the change; the element marked data-focus={name} takes focus once it is there
 *   keepFocus(e)     a row's own Remove (or an Add that reached its limit): focus stays in the group of rows
 *   focusFirstNew(e) a list's "Show all": focus goes to the first row it added, where the button was
 */
import { useCallback, useEffect, useRef } from "react";

export function useFocusNext(): (name: string) => void {
  const next = useRef<string | null>(null);
  // Every commit: the change it waits for may come after a save, and a button that is still busy can't take focus.
  useEffect(() => {
    if (next.current === null) return;
    const el = [...document.querySelectorAll<HTMLElement>("[data-focus]")].find((x) => x.dataset.focus === next.current);
    if (!el || el.matches(":disabled")) return;
    next.current = null;
    el.focus();
  });
  return useCallback((name: string) => {
    next.current = name;
  }, []);
}

export function keepFocus(e: { currentTarget: HTMLElement }): void {
  const group = e.currentTarget.closest("fieldset");
  requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const el = group?.querySelector<HTMLElement>("[data-add]") ?? [...(group?.querySelectorAll<HTMLElement>("input") ?? [])].pop();
    el?.focus();
  });
}

export function focusFirstNew(e: { currentTarget: HTMLElement }): void {
  const list = e.currentTarget.parentElement;
  const rows = () => list?.querySelectorAll<HTMLElement>("li a, li button") ?? [];
  const before = rows().length;
  requestAnimationFrame(() => rows()[before]?.focus());
}
