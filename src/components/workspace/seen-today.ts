"use client";

/**
 * The ideas answered on this life day in this tab, kept outside the page: Back into Review shows the page as it was
 * loaded, its due list from before those answers, and none of them may be asked again. A reload reads a fresh list.
 * A missed card a session left waiting is not among them: it is kept apart, to be asked as a retry and not as due.
 * With each goes the day it comes back, so "Next: 7 tomorrow" counts the cards just answered too, and beside them the
 * day's figures as the answers here left them: a page shown again by Back still holds those from before the session.
 */
import { useSyncExternalStore } from "react";
import type { DayKey } from "@/lib/life-day";
import type { RecallScore } from "@/lib/recall-score";
import type { DaysView } from "@/lib/reward-types";
import type { LevelBefore } from "./review-model";

const NONE: ReadonlySet<string> = new Set();
/** The day an answered idea comes back; null while that isn't known. */
export type Returns = ReadonlyMap<string, DayKey | null>;
const NO_RETURNS: Returns = new Map();
/** The day's quest and recall, and the page they stand beside: when the server read it (WorkspaceView loadedAt). */
export interface Figures {
  page: number;
  quest: { done: number; target: number };
  recall: RecallScore | null;
  /** The one level, and the days with something done; null where the read failed. */
  level: LevelBefore | null;
  days: DaysView | null;
}
interface Today {
  day: DayKey;
  ids: ReadonlySet<string>;
  /** Missed today and left to retry. */
  retry: ReadonlySet<string>;
  returns: Returns;
  figures: Figures | null;
}
let now: Today | null = null;
const listeners = new Set<() => void>();

export const seenOn = (day: DayKey): ReadonlySet<string> => (now?.day === day ? now.ids : NONE);
export const retryOn = (day: DayKey): ReadonlySet<string> => (now?.day === day ? now.retry : NONE);
export const returnsOn = (day: DayKey): Returns => (now?.day === day ? now.returns : NO_RETURNS);
export const figuresOn = (day: DayKey): Figures | null => (now?.day === day ? now.figures : null);
/** What this tab left stands until a page read after it brings its own; the same page shown again is still behind. */
export const freshest = (kept: Figures | null, page: Figures): Figures => (kept && kept.page >= page.page ? kept : page);
const without = (had: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> => (ids.some((id) => had.has(id)) ? new Set([...had].filter((x) => !ids.includes(x))) : had);
const withAll = (had: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> => (ids.some((id) => !had.has(id)) ? new Set([...had, ...ids]) : had);

function put(day: DayKey, ids: ReadonlySet<string>, retry: ReadonlySet<string>, returns: Returns = returnsOn(day), figures: Figures | null = figuresOn(day)): void {
  // A page from a day that is over can't take the place of today's answers.
  if (now && day < now.day) return;
  if (ids === seenOn(day) && retry === retryOn(day) && returns === returnsOn(day) && figures === figuresOn(day)) return;
  now = { day, ids, retry, returns, figures };
  for (const l of listeners) l();
}

export function addSeen(day: DayKey, ids: readonly string[]): void {
  put(day, withAll(seenOn(day), ids), without(retryOn(day), ids));
}

/** Undo: its only answer was taken back, so it can be asked again. */
export function dropSeen(day: DayKey, id: string): void {
  const returns = new Map(returnsOn(day));
  put(day, without(seenOn(day), [id]), retryOn(day), returns.delete(id) ? returns : returnsOn(day));
}

/** A run ended with these still to retry: they can be asked again today. */
export function leaveToRetry(day: DayKey, ids: readonly string[]): void {
  put(day, without(seenOn(day), ids), withAll(retryOn(day), ids));
}

/** When an answered idea comes back, as far as this tab knows. */
export function setReturn(day: DayKey, id: string, when: DayKey | null): void {
  const had = returnsOn(day);
  if (had.has(id) && had.get(id) === when) return;
  put(day, seenOn(day), retryOn(day), new Map(had).set(id, when));
}

/** The figures a run leaves. */
export function keepFigures(day: DayKey, figures: Figures): void {
  put(day, seenOn(day), retryOn(day), returnsOn(day), figures);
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

export function useReturns(day: DayKey): Returns {
  return useSyncExternalStore(subscribe, () => returnsOn(day), () => NO_RETURNS);
}

export function useFigures(day: DayKey): Figures | null {
  return useSyncExternalStore(subscribe, () => figuresOn(day), () => null);
}
