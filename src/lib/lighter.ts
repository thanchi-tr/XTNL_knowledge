/**
 * The figures of a lighter day and of coming back after days away, in one place: the opening screen's rules
 * (components/now/now-lighter.ts), its server side (sort-day-server.ts) and the rules page all read them here.
 */
import type { DayKey } from "./life-day";

/** A lighter day keeps this many of the day's own things: two of the day's three open its chest. */
export const LIGHT_KEEP = 2;
/** It is offered from this many things to take off the list. With fewer there is nothing to lighten. */
export const LIGHT_FROM = 2;

/** This many days missed, and nothing done yet today: the first screen says that nothing is gone. */
export const WELCOME_AFTER = 2;

/** From this many things left over they are sorted together. One is only asked in its turn. */
export const LEFT_MIN = 2;
/** Of those this many are on Keep when the screen opens, the others on Move. */
export const LEFT_KEPT = 2;
/** What is moved is spread out, this many a day, so the pile doesn't just land on tomorrow. */
export const LEFT_PER_DAY = 2;
/** One screen of them. */
export const LEFT_SHOWN = 12;
/** A dropped task is listed on the opening screen for this many days, with a button that brings it back. */
export const DROPPED_DAYS = 7;
export interface DroppedTask {
  id: string;
  title: string;
  /** The life day it was dropped on. */
  day: DayKey;
}

/** A goal's own task, or a roadmap's: its goal puts it on the list and takes it off, so it is never sorted or brought back by hand. */
export const hasOwner = (captureKey: string | null | undefined): boolean => /^(?:gl|rm|yg):/.test(captureKey ?? "");

/** At most this many things in one go: far over a day's list, and still one short request. */
export const SORT_MAX = 100;
