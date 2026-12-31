/**
 * "This month" on You: what was really done, counted (pure; growth-server.ts reads the rows, GrowthLines draws them).
 *
 *   growthSpanOf(today)       this month so far, and last month up to the same day of the month
 *   growthOf(facts, today)    the lines, each with last month's figure when last month has one
 *
 * Every day here is a life day (04:00, life-day.ts). A thing undone or skipped is never counted, a task of a work tab
 * neither. Counts only: no score, no arrow, no judgement.
 */
import { goalTaskOf } from "./goal-day";
import type { Mark } from "./goal-view";
import { dayKeyOf, type DayKey } from "./life-day";
import { firstTryOf, RECALL_MIN, type RecallRow } from "./recall-score";
import { foldStreakDays } from "./streak-curve";
import { daysInMonth, DONE_MARK_STATUSES, monthKeyOf, shiftMonth } from "./task-style";

export interface GrowthSpan {
  from: DayKey;
  to: DayKey;
  lastFrom: DayKey;
  lastTo: DayKey;
  /** Today's day of the month is past last month's end (29 to 31), so all of last month is counted. */
  lastWhole: boolean;
}

export function growthSpanOf(today: DayKey): GrowthSpan {
  const last = shiftMonth(monthKeyOf(today), -1);
  const day = Number(today.slice(8));
  const end = daysInMonth(last);
  return {
    from: `${monthKeyOf(today)}-01`,
    to: today,
    lastFrom: `${last}-01`,
    lastTo: `${last}-${String(Math.min(day, end)).padStart(2, "0")}`,
    lastWhole: day > end,
  };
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
}

export type GrowthKey = "days" | "time" | "reviews" | "cards" | "milestones" | "sessions" | "places";
export interface GrowthLine {
  key: GrowthKey;
  text: string;
  /** "last month 5", or null while last month has nothing to show. */
  last: string | null;
}
export interface GrowthView {
  /** Empty: nothing recorded this month yet. */
  lines: GrowthLine[];
  /** How last month was counted, while a line shows it. */
  note: string | null;
}

export const NOTHING_YET = "Nothing recorded this month yet. Your first tick or card starts it.";

interface Counts {
  days: number;
  minutes: number;
  /** A tick with no minutes recorded counted at its task's estimate, as the goal's page and Skills count it. */
  estimated: boolean;
  reviews: number;
  right: number;
  cards: number;
  milestones: number;
  sessions: number;
  places: number;
}

/** When a tick was done, or null when it is not done (undone, skipped, missed, excused). */
const doneOn = (t: GrowthTick): DayKey | null => (!DONE_MARK_STATUSES.has(t.status) ? null : t.madeUp && t.completedAt ? dayKeyOf(t.completedAt) : t.day);
const isPractice = (t: GrowthTick): boolean => t.feedsSkill || goalTaskOf(t.template.captureKey)?.kind === "p";

/** The day a milestone was passed; one marked as already known was not passed by a test. */
function passedOn(m: Mark): DayKey | null {
  if (!m.passedAt || m.skipped) return null;
  const at = new Date(m.passedAt);
  return Number.isNaN(at.getTime()) ? null : dayKeyOf(at);
}

function countsOf(f: GrowthFacts, from: DayKey, to: DayKey): Counts {
  const within = (d: DayKey | null): d is DayKey => d !== null && d >= from && d <= to;
  const active = [...foldStreakDays(f.ledger).active].filter(within);
  const ticks = f.ticks.flatMap((t) => {
    const day = doneOn(t);
    return within(day) ? [{ t, day }] : [];
  });
  const reviews = [...firstTryOf(f.ledger)].filter(([day]) => within(day));
  const cards = f.cards.map((at) => dayKeyOf(at)).filter(within);
  const passed = f.marks.map(passedOn).filter(within);
  const sessions = f.sessions.filter(within);
  const visits = f.visits.filter((v) => within(v.day));
  let minutes = 0;
  let estimated = false;
  for (const { t } of ticks) {
    if (!isPractice(t)) continue;
    const noted = t.minutes !== null && t.minutes > 0;
    if (!noted) estimated = true;
    minutes += noted ? t.minutes! : Math.max(0, (t.status === "DONE_MVV" ? t.template.mvvMinutes : null) ?? t.template.estMinutes);
  }
  return {
    days: new Set([...active, ...ticks.map((x) => x.day), ...reviews.map(([day]) => day), ...cards, ...passed, ...sessions]).size,
    minutes,
    estimated,
    reviews: reviews.reduce((n, [, d]) => n + d.cards, 0),
    right: reviews.reduce((n, [, d]) => n + d.right, 0),
    cards: cards.length,
    milestones: passed.length,
    sessions: sessions.length,
    places: new Set(visits.map((v) => v.placeKey)).size,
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
const timeLabel = (c: Counts): string => `${c.estimated ? "about " : ""}${hoursLabel(c.minutes)}`;

function reviewsLine(c: Counts): string {
  const base = plural(c.reviews, "card review");
  return c.reviews >= RECALL_MIN ? `${base}, ${Math.round((c.right / c.reviews) * 100)}% right first time` : base;
}

export function growthOf(facts: GrowthFacts, today: DayKey): GrowthView {
  const span = growthSpanOf(today);
  const now = countsOf(facts, span.from, span.to);
  const was = countsOf(facts, span.lastFrom, span.lastTo);
  const any = (c: Counts): boolean => c.days + c.places > 0;
  if (!any(now)) return { lines: [], note: null };
  const compare = any(was);
  const all: { key: GrowthKey; n: number; before: number; text: string; last: string; extra?: true }[] = [
    { key: "days", n: now.days, before: was.days, text: `${plural(now.days, "day")} with something done`, last: String(was.days) },
    { key: "time", n: now.minutes, before: was.minutes, text: `${timeLabel(now).replace(/^a/, "A")} practised`, last: timeLabel(was) },
    { key: "reviews", n: now.reviews, before: was.reviews, text: reviewsLine(now), last: String(was.reviews) },
    { key: "cards", n: now.cards, before: was.cards, text: plural(now.cards, "new card"), last: String(was.cards) },
    { key: "milestones", n: now.milestones, before: was.milestones, text: `${plural(now.milestones, "milestone")} passed`, last: String(was.milestones) },
    // Only while there are some: neither is something a month has to have.
    { key: "sessions", n: now.sessions, before: was.sessions, text: plural(now.sessions, "exercise session"), last: String(was.sessions), extra: true },
    { key: "places", n: now.places, before: was.places, text: `${plural(now.places, "place")} visited`, last: String(was.places), extra: true },
  ];
  const lines = all.filter((l) => l.n > 0 || (!l.extra && l.before > 0)).map((l): GrowthLine => ({ key: l.key, text: l.text, last: compare ? `last month ${l.last}` : null }));
  return { lines, note: !compare ? null : span.lastWhole ? "Last month was shorter, so all of it is counted." : "Last month is counted up to the same day." };
}
