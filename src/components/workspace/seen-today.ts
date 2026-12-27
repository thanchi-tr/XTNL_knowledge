"use client";

/**
 * The ideas answered on this life day in this tab, kept outside the page: Back into Review shows the page as it was
 * loaded, its due list from before those answers, and none of them may be asked again. A reload reads a fresh list.
 * A missed card a session left waiting is not among them: it is kept apart, to be asked as a retry and not as due.
 */
import { useSyncExternalStore } from "react";
import type { DayKey } from "@/lib/life-day";

const NONE: ReadonlySet<string> = new Set();
interface Today {
  day: DayKey;
  ids: ReadonlySet<string>;
  /** Missed today and left to retry. */
  retry: ReadonlySet<string>;
}
let now: Today | null = null;
const listeners = new Set<() => void>();

export const seenOn = (day: DayKey): ReadonlySet<string> => (now?.day === day ? now.ids : NONE);
export const retryOn = (day: DayKey): ReadonlySet<string> => (now?.day === day ? now.retry : NONE);
const without = (had: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> => (ids.some((id) => had.has(id)) ? new Set([...had].filter((x) => !ids.includes(x))) : had);
const withAll = (had: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> => (ids.some((id) => !had.has(id)) ? new Set([...had, ...ids]) : had);

function put(day: DayKey, ids: ReadonlySet<string>, retry: ReadonlySet<string>): void {
  if (ids === seenOn(day) && retry === retryOn(day)) return;
  now = { day, ids, retry };
  for (const l of listeners) l();
}

export function addSeen(day: DayKey, ids: readonly string[]): void {
  put(day, withAll(seenOn(day), ids), without(retryOn(day), ids));
}

/** Undo: its only answer was taken back, so it can be asked again. */
export function dropSeen(day: DayKey, id: string): void {
  put(day, without(seenOn(day), [id]), retryOn(day));
}

/** A run ended with these still to retry: they can be asked again today. */
export function leaveToRetry(day: DayKey, ids: readonly string[]): void {
  put(day, without(seenOn(day), ids), withAll(retryOn(day), ids));
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSeen(day: DayKey): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => seenOn(day), () => NONE);
}

export function useToRetry(day: DayKey): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => retryOn(day), () => NONE);
}
