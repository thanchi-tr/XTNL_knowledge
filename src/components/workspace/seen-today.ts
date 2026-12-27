"use client";

/**
 * The ideas answered on this life day in this tab, kept outside the page: Back into Review shows the page as it was
 * loaded, its due list from before those answers, and none of them may be asked again. A reload reads a fresh list.
 */
import { useSyncExternalStore } from "react";
import type { DayKey } from "@/lib/life-day";

const NONE: ReadonlySet<string> = new Set();
let seen: { day: DayKey; ids: ReadonlySet<string> } | null = null;
const listeners = new Set<() => void>();

export function seenOn(day: DayKey): ReadonlySet<string> {
  return seen?.day === day ? seen.ids : NONE;
}

function put(day: DayKey, ids: ReadonlySet<string>): void {
  seen = { day, ids };
  for (const l of listeners) l();
}

export function addSeen(day: DayKey, ids: readonly string[]): void {
  const had = seenOn(day);
  if (ids.some((id) => !had.has(id))) put(day, new Set([...had, ...ids]));
}

/** Undo: its only answer was taken back, so it can be asked again. */
export function dropSeen(day: DayKey, id: string): void {
  const had = seenOn(day);
  if (had.has(id)) put(day, new Set([...had].filter((x) => x !== id)));
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSeen(day: DayKey): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => seenOn(day), () => NONE);
}
