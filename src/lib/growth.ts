/**
 * "Last 30 days" on You: what was really done, counted (pure; growth-server.ts reads the rows, GrowthLines draws them).
 *
 *   growthSpanOf(today)       the last GROWTH_DAYS days with today, and as many before them
 *   growthOf(facts, today)    the lines, each with the figure of the days before when those have any
 *
 *   weekCountsOf(facts, …)    the same counts for any days within the window: "Your week" (week-view.ts)
 *   activeDaysOf(facts, …)    the days with a record of something done
 *
 * Every day here is a life day (04:00, life-day.ts). A thing undone or skipped is never counted, a task of a work tab
 * neither. Counts only: no score, no arrow, no judgement. A day checked in is said on its own line and compared with
 * nothing: it is a record (mind.ts), and nobody has to keep it up. How many days had something done is not a line here:
 * that is the day number (days.ts), and one page shows one of them.
 */
import { goalWorkOf, goalTaskOf, practiceMinutesOf } from "./goal-day";
import type { Mark } from "./goal-view";
import { addDays, dayKeyOf, type DayKey } from "./life-day";
import { firstTryOf, RECALL_MIN, type RecallRow } from "./recall-score";
import { foldStreakDays } from "./streak-curve";
import { DONE_MARK_STATUSES } from "./task-style";

/** The window, and the one before it: rolling, so the first of a month starts nothing over. */
export const GROWTH_DAYS = 30;

export interface GrowthSpan {
  from: DayKey;
  to: DayKey;
  lastFrom: DayKey;
  lastTo: DayKey;
}

export function growthSpanOf(today: DayKey): GrowthSpan {
  return { from: addDays(today, 1 - GROWTH_DAYS), to: today, lastFrom: addDays(today, 1 - 2 * GROWTH_DAYS), lastTo: addDays(today, -GROWTH_DAYS) };
}

/** One task instance, of any status. */
export interface GrowthTick {
  day: DayKey;
  status: string;
  /** A make-up is kept on the day it was missed; it was done on the day of completedAt. */
  madeUp: boolean;
  completedAt: Date | null;
  minutes: number | null;
  template: { captureKey: string | null; estMinutes: number; mvvMinutes: number | null };
  /** Its task counts toward a skill (the task's own, or its roadmap's). */
  feedsSkill: boolean;
}

export interface GrowthFacts {
  /** The ledger rows that count for a day, their UNDOs, the reviews, and the misses later counted as right. */
  ledger: readonly (RecallRow & { countsForStreak: boolean })[];
  ticks: readonly GrowthTick[];
  /** When each card still there was added. */
  cards: readonly Date[];
  /** Every milestone mark of every goal. */
  marks: readonly Mark[];
  /** Each finished exercise session's day. */
  sessions: readonly DayKey[];
  visits: readonly { day: DayKey; placeKey: string }[];
  /** The days with a check-in: the day only, never what was felt. */
  checks: readonly DayKey[];
}

export type GrowthKey = "tasks" | "time" | "reviews" | "cards" | "milestones" | "sessions" | "places" | "checks";
export interface GrowthLine {
  key: GrowthKey;
  text: string;
  /** "5 before", or null while the days before have nothing to show. */
  last: string | null;
}
export interface GrowthView {
  /** Empty: nothing recorded in these days. */
  lines: GrowthLine[];
  /** What "before" means, while a line says it. */
  note: string | null;
}

export const GROWTH_TITLE = `Last ${GROWTH_DAYS} days`;
export const NOTHING_YET = "Nothing yet. A check-in, a done task or a card starts it.";

/** What a stretch of days holds. */
export interface WeekCounts {
  /** Tasks done, a goal's practice left out: that is time. */
  tasks: number;
  minutes: number;
  /** A tick with no minutes recorded counted at its task's estimate, as Skills counts it. A goal's practice is counted by its page's own rule. */
  estimated: boolean;
  reviews: number;
  right: number;
  cards: number;
  milestones: number;
  sessions: number;
  places: number;
  checks: number;
}

/** When a tick was done, or null when it is not done (undone, skipped, missed, excused). */
const doneOn = (t: GrowthTick): DayKey | null => (!DONE_MARK_STATUSES.has(t.status) ? null : t.madeUp && t.completedAt ? dayKeyOf(t.completedAt) : t.day);

/** The minutes a tick was practice for, or null when its task is none; `guess` when they are the task's estimate. */
function practiceOf(t: GrowthTick): { minutes: number; guess: boolean } | null {
  const { estMinutes, mvvMinutes, captureKey } = t.template;
  const small = t.status === "DONE_MVV";
  const noted = t.minutes !== null && t.minutes > 0;
  // A goal's practice: the rule its own page counts it by. The small version is a set number of minutes, so no guess.
  if (goalWorkOf(captureKey)?.practice) return { minutes: practiceMinutesOf({ status: t.status, minutes: t.minutes, estMinutes }), guess: !noted && !small };
  if (!t.feedsSkill) return null;
  return { minutes: noted ? t.minutes! : Math.max(0, (small ? mvvMinutes : null) ?? estMinutes), guess: !noted };
}

/** The day a milestone was passed; one marked as already known was not passed by a test. */
function passedOn(m: Mark): DayKey | null {
  if (!m.passedAt || m.skipped) return null;
  const at = new Date(m.passedAt);
  return Number.isNaN(at.getTime()) ? null : dayKeyOf(at);
}

const isPractice = (t: GrowthTick): boolean => goalWorkOf(t.template.captureKey)?.practice === true;

/** The minutes of a goal's practice done in these days; with a milestone's key ("0.1"), only that milestone's. */
export function goalMinutesOf(f: Pick<GrowthFacts, "ticks">, goalId: string, from: DayKey, to: DayKey, milestone?: string): number {
  let minutes = 0;
  for (const t of f.ticks) {
    const ref = goalTaskOf(t.template.captureKey);
    const day = doneOn(t);
    if (ref?.kind !== "p" || ref.goalId !== goalId || (milestone !== undefined && ref.milestone !== milestone) || day === null || day < from || day > to) continue;
    minutes += practiceOf(t)?.minutes ?? 0;
  }
  return minutes;
}

/** The days, of these, with something recorded as done. A check-in and a visit are records of another kind, and no such day. */
export function activeDaysOf(f: GrowthFacts, from: DayKey, to: DayKey): Set<DayKey> {
  const days = [...foldStreakDays(f.ledger).active, ...f.ticks.map(doneOn), ...[...firstTryOf(f.ledger)].map(([day]) => day), ...f.cards.map((at) => dayKeyOf(at)), ...f.marks.map(passedOn), ...f.sessions];
  return new Set(days.filter((d): d is DayKey => d !== null && d >= from && d <= to));
}

export function weekCountsOf(f: GrowthFacts, from: DayKey, to: DayKey): WeekCounts {
  const within = (d: DayKey | null): d is DayKey => d !== null && d >= from && d <= to;
  const ticks = f.ticks.filter((t) => within(doneOn(t)));
  const reviews = [...firstTryOf(f.ledger)].filter(([day]) => within(day));
  const cards = f.cards.map((at) => dayKeyOf(at)).filter(within);
  const passed = f.marks.map(passedOn).filter(within);
  const sessions = f.sessions.filter(within);
  const visits = f.visits.filter((v) => within(v.day));
  let minutes = 0;
  let estimated = false;
  for (const t of ticks) {
    const done = practiceOf(t);
    if (!done) continue;
    minutes += done.minutes;
    if (done.guess) estimated = true;
  }
  return {
    tasks: ticks.filter((t) => !isPractice(t)).length,
    minutes,
    estimated,
    reviews: reviews.reduce((n, [, d]) => n + d.cards, 0),
    right: reviews.reduce((n, [, d]) => n + d.right, 0),
    cards: cards.length,
    milestones: passed.length,
    sessions: sessions.length,
    places: new Set(visits.map((v) => v.placeKey)).size,
    checks: new Set(f.checks.filter(within)).size,
  };
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** "45 min", "14 h", "3 h 25 min". */
export function hoursLabel(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
/** With "about" while part of it is an estimate. */
const timeLabel = (c: WeekCounts): string => `${c.estimated ? "about " : ""}${hoursLabel(c.minutes)}`;

function reviewsLine(c: WeekCounts): string {
  const base = plural(c.reviews, "card review");
  return c.reviews >= RECALL_MIN ? `${base}, ${Math.round((c.right / c.reviews) * 100)}% right first time` : base;
}

export function growthOf(facts: GrowthFacts, today: DayKey): GrowthView {
  const span = growthSpanOf(today);
  const now = weekCountsOf(facts, span.from, span.to);
  const was = weekCountsOf(facts, span.lastFrom, span.lastTo);
  const any = (c: WeekCounts, from: DayKey, to: DayKey): boolean => c.places > 0 || activeDaysOf(facts, from, to).size > 0;
  const checks: GrowthLine[] = now.checks > 0 ? [{ key: "checks", text: `${plural(now.checks, "day")} checked in`, last: null }] : [];
  if (!any(now, span.from, span.to)) return { lines: checks, note: null };
  const compare = any(was, span.lastFrom, span.lastTo);
  const all: { key: GrowthKey; n: number; before: number; text: string; last: string; extra?: true }[] = [
    { key: "time", n: now.minutes, before: was.minutes, text: `${timeLabel(now).replace(/^a/, "A")} practised`, last: timeLabel(was) },
    // Extra: a goal's practice is time, so a month of nothing but that has none.
    { key: "tasks", n: now.tasks, before: was.tasks, text: `${plural(now.tasks, "task")} done`, last: String(was.tasks), extra: true },
    { key: "reviews", n: now.reviews, before: was.reviews, text: reviewsLine(now), last: String(was.reviews) },
    { key: "cards", n: now.cards, before: was.cards, text: plural(now.cards, "new card"), last: String(was.cards) },
    { key: "milestones", n: now.milestones, before: was.milestones, text: `${plural(now.milestones, "milestone")} passed`, last: String(was.milestones) },
    // Only while there are some: none is something anyone has to have.
    { key: "sessions", n: now.sessions, before: was.sessions, text: plural(now.sessions, "exercise session"), last: String(was.sessions), extra: true },
    { key: "places", n: now.places, before: was.places, text: `${plural(now.places, "place")} visited`, last: String(was.places), extra: true },
  ];
  const lines = all.filter((l) => l.n > 0 || (!l.extra && l.before > 0)).map((l): GrowthLine => ({ key: l.key, text: l.text, last: compare ? `${l.last} before` : null }));
  return { lines: [...lines, ...checks], note: compare ? `Before is the ${GROWTH_DAYS} days before these.` : null };
}
