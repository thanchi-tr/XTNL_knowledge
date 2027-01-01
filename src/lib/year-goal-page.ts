/**
 * What the pages show of the year's goals, worked out from the rows. Pure; the types are all a screen imports.
 *
 *   todayOf(line, today)   what one goal asks for today, in parts, for Now and the year page
 *   cardOf(line, …)        one goal for the year page: today, this month, this quarter, the others, and how it is set
 *   draftOf(goal)          one still being set up
 */
import type { DayKey } from "./life-day";
import * as Y from "./year-goal";
import { awayNow, nextPractice, servedOn, type Line } from "./year-goal-line";
import type { Question } from "./year-goal-plan";
import { awayOf, frameOf, fullOf, monthAim, monthRowOn, pacedOf, quartersOf, questionsOf, refusalOf, spanOf, stepOf, triedOf, type Extra, type GoalRow, type MonthRow, type MonthState, type Said, type StepRow } from "./year-goal-view";

export interface YearToday {
  goalId: string;
  slot: number;
  /** The goal's name, and this month's. */
  goal: string;
  month: string;
  /** Its task's captureKey: the row on Now is found by it. */
  key: string;
  day: DayKey;
  kind: "step" | "proof";
  /** The step's number, or the proof's month. */
  n: number;
  title: string;
  do: string;
  rightWhen: string;
  because: string;
  tip: string;
  /** Why this one and not the next of the plan; null for an ordinary one. */
  extra: string | null;
  /** "Last time: 74 bpm, too hard" */
  last: string | null;
  measure: string;
  body: boolean;
}
export interface Ask { goalId: string; n: number; title: string; measure: string; body: boolean }
export interface AimView { title: string; result: string; proof: string; because: string }
export type PartState = "done" | "now" | "later" | "missed";
export interface MonthView extends AimView { no: number; name: string; state: PartState; /** What came of its proof. */ outcome: string | null }
export interface QuarterView extends AimView { quarter: number; state: PartState; months: MonthView[] }
export interface GoalCard {
  id: string;
  slot: number;
  year: number;
  state: "LIVE" | "CLOSED";
  name: string;
  words: string;
  result: string;
  because: string;
  proof: string;
  hardPart: string;
  watch: string[];
  body: boolean;
  from: DayKey;
  to: DayKey;
  days: number[];
  hoursPerWeek: number;
  limits: string;
  away: Y.Span | null;
  muted: boolean;
  hideWords: boolean;
  hurt: boolean;
  today: YearToday | null;
  /** Nothing today: when the next step is. */
  next: DayKey | null;
  /** Done today, and another waits that may be taken now. */
  more: boolean;
  ask: Ask | null;
  month: (MonthView & { bottleneck: string; parts: string[]; proofDay: DayKey | null; cards: number }) | null;
  quarters: QuarterView[];
  stepsDone: number;
  monthsPassed: number;
  /** Something is still to be written before the first step can come. */
  planning: "YEAR" | "MONTH" | "STEPS" | null;
}
export interface DraftCard {
  id: string;
  slot: number;
  year: number;
  phase: "FRAME" | "ASK" | "CONFIRM" | "REFUSED";
  words: string;
  reason: string;
  level: string;
  limits: string;
  hoursPerWeek: number;
  days: number[];
  questions: Question[];
  refusal: string;
  frame: { name: string; result: string; because: string; proof: string; hardPart: string; changed: string; watch: string[]; body: boolean } | null;
}

const EXTRA_WORDS: Record<Extra, string> = {
  FIRST: "An easy first one while your month is being planned.",
  OFF: "An easy one after your days off.",
  HURT: "An easy one while something hurts.",
  LIMIT: "An easy one: more would be too much for your body this week.",
  AGAIN: "You did this one well before. Once more today.",
  SPARE: "One that always helps this month.",
};
export const SAID_WORDS: Record<Said, string> = { EASY: "too easy", RIGHT: "about right", HARD: "too hard", HURT: "it hurt" };

/** The last done step that something was said of. */
function lastOf(steps: readonly StepRow[], month: number): string | null {
  const s = [...steps].reverse().find((x) => x.state === "DONE" && x.monthNo === month && (x.recorded || (x.said && x.said !== "RIGHT")));
  if (!s) return null;
  return `Last time: ${[s.recorded, s.said && s.said !== "RIGHT" ? SAID_WORDS[s.said as Said] : ""].filter(Boolean).join(", ")}`;
}

export function todayOf(l: Line, today: DayKey): YearToday | null {
  const { goal, months, steps, want } = l;
  const frame = frameOf(goal);
  if (!frame || !want || want.day > today) return null;
  const month = want.kind === "proof" ? want.month : (months.find((m) => m.no === want.step.monthNo) ?? null);
  const base = { goalId: goal.id, slot: goal.slot, goal: frame.name, month: month ? (monthAim(month)?.title ?? "") : "", key: want.key, day: want.day, measure: month ? (fullOf(month)?.measure ?? "") : "", body: frame.kind === "BODY" };
  if (want.kind === "proof") {
    const a = monthAim(want.month);
    return a && { ...base, kind: "proof", n: want.month.no, title: "Show what you can do", do: a.proof, rightWhen: "", because: a.because, tip: "", extra: triedOf(want.month).length > 0 ? "Once more: last time it was not yet." : null, last: null };
  }
  const s = stepOf(want.step);
  return s && { ...base, kind: "step", n: want.step.n, title: s.title, do: s.do, rightWhen: s.rightWhen, because: s.because, tip: s.tip, extra: want.step.extra ? (EXTRA_WORDS[want.step.extra as Extra] ?? null) : null, last: lastOf(steps, want.step.monthNo) };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "March", or "January and February" for a joined one. */
export function monthName(m: Pick<MonthRow, "fromDay" | "toDay">): string {
  const [a, b] = [Number(m.fromDay.slice(5, 7)), Number(m.toDay.slice(5, 7))];
  return a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]} and ${MONTHS[b - 1]}`;
}
const OUTCOME: Partial<Record<MonthState, string>> = { PASSED: "Passed", NOT_YET: "Not yet", UNTESTED: "Not tried" };
const stateOf = (from: DayKey, to: DayKey, today: DayKey, passed: boolean): PartState => (passed ? "done" : today > to ? "missed" : today >= from ? "now" : "later");
function monthViewOf(m: MonthRow, today: DayKey): MonthView | null {
  const a = monthAim(m);
  if (!a) return null;
  const t = triedOf(m);
  const figure = t[t.length - 1]?.figure;
  const said = OUTCOME[m.state as MonthState] ?? (t.length > 0 ? "Not yet" : null);
  return { no: m.no, name: monthName(m), title: a.title, result: a.result, proof: a.proof, because: a.because, state: stateOf(m.fromDay, m.toDay, today, m.state === "PASSED"), outcome: said && [said, figure].filter(Boolean).join(": ") };
}

/** `counts`: of all its steps, since the line holds the last ones only. */
export function cardOf(l: Line, today: DayKey, share: number, counts: { done: number }): GoalCard | null {
  const { goal, months, steps } = l;
  const frame = frameOf(goal);
  if (!frame || !goal.fromDay || !goal.toDay) return null;
  const on = today < goal.fromDay ? (months[0] ?? null) : monthRowOn(months, today);
  const mv = on && monthViewOf(on, today);
  const full = on && fullOf(on);
  const now = todayOf(l, today);
  const served = servedOn({ steps, months }, today);
  const doneToday = steps.filter((s) => s.doneDay === today);
  const asked = doneToday.find((s) => s.state === "DONE" && !s.said && !s.recorded);
  const away = awayNow(goal, today) ?? awayOf(goal).find((a) => a.from > today) ?? null;
  const quarters = quartersOf(goal).map((q): QuarterView => {
    const mine = months.filter((m) => m.quarter === q.quarter);
    const last = mine[mine.length - 1];
    return { quarter: q.quarter, title: q.title, result: q.result, proof: q.proof, because: q.because, state: last ? stateOf(mine[0].fromDay, last.toDay, today, last.state === "PASSED") : "later", months: mine.flatMap((m) => monthViewOf(m, today) ?? []) };
  });
  const waits = steps.some((s) => s.state === "WAITING" || (s.state === "OPEN" && !s.extra));
  return {
    id: goal.id, slot: goal.slot, year: goal.year, state: goal.state === "LIVE" ? "LIVE" : "CLOSED",
    name: frame.name, words: goal.words, result: frame.result, because: frame.because, proof: frame.proof, hardPart: frame.hardPart, watch: frame.watch, body: frame.kind === "BODY",
    from: goal.fromDay, to: goal.toDay, days: goal.days, hoursPerWeek: goal.hoursPerWeek, limits: goal.limits,
    away, muted: goal.muted, hideWords: goal.hideWords, hurt: goal.hurtAt !== null,
    today: now,
    next: now ? null : nextPractice(pacedOf(goal), served ? nextDay(today) : today < goal.fromDay ? goal.fromDay : today, goal.toDay),
    more: frame.kind !== "BODY" && served && doneToday.length === 1 && !now && !awayNow(goal, today) && steps.some((s) => s.monthNo === on?.no && !s.extra && (s.state === "WAITING" || s.state === "OPEN") && s.doneDay !== today),
    ask: asked ? { goalId: goal.id, n: asked.n, title: stepOf(asked)?.title ?? "", measure: (on && fullOf(on)?.measure) || "", body: frame.kind === "BODY" } : null,
    month: mv && on ? { ...mv, bottleneck: full?.bottleneck ?? "", parts: full?.parts ?? [], proofDay: on.state === "PASSED" ? null : Y.proofDayOf(spanOf(on), pacedOf(goal), share), cards: on.cardIds.length } : null,
    quarters, stepsDone: counts.done, monthsPassed: months.filter((m) => m.state === "PASSED").length,
    planning: goal.state !== "LIVE" ? null : quarters.length === 0 ? "YEAR" : !full ? "MONTH" : !waits && counts.done === 0 ? "STEPS" : null,
  };
}
const nextDay = (d: DayKey): DayKey => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function draftOf(g: GoalRow): DraftCard {
  const f = frameOf(g);
  const phase = g.phase === "ASK" || g.phase === "CONFIRM" || g.phase === "REFUSED" ? g.phase : "FRAME";
  return {
    id: g.id, slot: g.slot, year: g.year, phase, words: g.words, reason: g.reason, level: g.level, limits: g.limits, hoursPerWeek: g.hoursPerWeek, days: g.days,
    questions: phase === "ASK" ? questionsOf(g) : [], refusal: phase === "REFUSED" ? refusalOf(g) : "",
    frame: f && phase === "CONFIRM" ? { name: f.name, result: f.result, because: f.because, proof: f.proof, hardPart: f.hardPart, changed: f.changed, watch: f.watch, body: f.kind === "BODY" } : null,
  };
}
