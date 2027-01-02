/**
 * What the pages show of the year's goals, worked out from the rows. Pure; the types are all a screen imports.
 *
 *   todayOf(line, today)   what one goal asks for today, in parts, for Now and the year page
 *   cardOf(line, …)        one goal for the year page: today, this month, this quarter, the others, and how it is set
 *   draftOf(goal)          one still being set up
 */
import type { DayKey } from "./life-day";
import type { EndGoalShow } from "./goal-end";
import type { PassedWords } from "./goal-words";
import type { GoalPay } from "./reward-types";
import { shortDate } from "./today-board";
import * as Y from "./year-goal";
import { awayNow, nextPractice, servedOn, type Line } from "./year-goal-line";
import { achesIn, earlyIn, fillsItsTime, type Frame, type Offer, type Question } from "./year-goal-plan";
import { chooseAnew, roadLines, roadOf, dayNote, sizeLine, type Look, type Road, type RoadLine, type Size } from "./year-goal-size";
import { awayOf, canHurt, earlyOn, offerOn, offerPlace, frameOf, fullOf, lookOf, pastStep, startOf, timeIn, yearOf, monthAim, monthRowOn, needsOf, timesOf, type NeedView, pacedOf, quartersOf, questionsOf, refusalOf, spanOf, stepOf, triedOf, type Extra, type GoalRow, type MonthRow, type MonthState, type Said, type StepRow } from "./year-goal-view";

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
  /** A few minutes of something kept for a later year, on this one day of the week. */
  beside: { minutes: number; do: string } | null;
  /** The last one was not got through: what to do about it. */
  unfinished: string | null;
  /** "Not all of it" can be said of it. */
  fills: boolean;
  measure: string;
  hurts: boolean;
  /** Its sending is turned off, under Change. */
  muted: boolean;
}
export interface EarlyView { what: string; do: string; /** The need it belongs to, by number: ticked into this year, that has months of its own. */ need: number | null }
export interface Ask { goalId: string; n: number; title: string; measure: string; /** "It hurt" can be said of it. */ hurts: boolean; /** "Not all of it" can be said of it. */ fills: boolean }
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
  /** All that the goal takes, and the months that have it. */
  needs: NeedView[];
  /** The small thing of a later year that goes beside its steps. */
  early: EarlyView | null;
  body: boolean;
  from: DayKey;
  to: DayKey;
  days: number[];
  hoursPerWeek: number;
  /** Minutes by weekday, where the days differ. */
  times: Y.DayTimes | null;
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
  month: (MonthView & { bottleneck: string; parts: string[]; /** Planned for it once and moved on. */ pushed: string; /** Words of a proof ahead that my record shows can't be met, and others for them. */ offer: (Offer & { /** Whose test it is about. */ of: string }) | null; proofDay: DayKey | null; cards: number }) | null;
  quarters: QuarterView[];
  stepsDone: number;
  monthsPassed: number;
  /** This year's part, the years after it and the end; empty for a goal that is whole. */
  road: RoadLine[];
  /** Its size, for a change of the time it gets. */
  sizing: Road | null;
  /** Something is still to be written before the first step can come. */
  planning: "YEAR" | "MONTH" | "STEPS" | null;
}
export interface DraftCard {
  id: string;
  slot: number;
  year: number;
  phase: "SIZE" | "CHOOSE" | "FRAME" | "ASK" | "CONFIRM" | "REFUSED";
  words: string;
  reason: string;
  level: string;
  limits: string;
  hoursPerWeek: number;
  days: number[];
  questions: Question[];
  refusal: string;
  frame: { name: string; result: string; because: string; proof: string; hardPart: string; changed: string; watch: string[]; body: boolean; needs: NeedView[]; /** Started small this year, out of what is kept for later. */ early: EarlyView | null } | null;
  /** Minutes by weekday, where the days differ. */
  times: Y.DayTimes | null;
  /** CHOOSE: what was counted, for the screen to hold against the time it has. */
  size: { size: Size; from: DayKey; year: number; /** It was chosen before and has to be once more: for another YEAR, or with LESS of this one left. */ moved: "YEAR" | "LESS" | "DAY" | null } | null;
  /** CONFIRM: what there is to say of its size, whether that can be chosen again, and where this year's part leads. */
  sized: string[];
  /** …and what it is held against while parts are ticked. */
  sizing: Road | null;
  look: Look | null;
  chosen: boolean;
  road: RoadLine[];
}

/** The main goal at the day's end: this month, how many of its steps are behind it, and what comes next. */
export interface YearEnd { name: string; month: string; done: number; today: number; of: number; next: DayKey | null; passedToday: boolean }
export function endOf(l: Line, today: DayKey, share: number): YearEnd | null {
  const { goal, months, steps } = l;
  const frame = frameOf(goal);
  const m = monthRowOn(months, today);
  const aim = m && monthAim(m);
  if (!frame || !m || !aim || !goal.toDay) return null;
  const mine = steps.filter((s) => s.state === "DONE" && s.monthNo === m.no);
  const proof = Y.proofDayOf(spanOf(m), pacedOf(goal), share);
  const days = Y.practiceDays(spanOf(m), pacedOf(goal)).filter((d) => proof === null || d < proof).length;
  return {
    name: frame.result, month: aim.title, done: mine.length, today: mine.filter((s) => s.doneDay === today).length, of: Math.max(days, mine.length, 1),
    next: nextPractice(pacedOf(goal), nextDay(today), goal.toDay), passedToday: triedOf(m).some((t) => t.passed && t.day === today),
  };
}

/** One goal in a few words, for the pages that only mention it: You, Today and Your week. */
export interface YearBrief {
  slot: number;
  name: string;
  /** This month's aim; null while it is being planned. `done` of `of` steps. */
  month: { title: string; done: number; of: number; passed: boolean } | null;
  monthsPassed: number;
  /** The days a step was done on, one for each step, and the months passed with their day. */
  steps: DayKey[];
  passed: { day: DayKey; title: string }[];
  next: DayKey | null;
}
export function briefOf(goal: GoalRow, months: readonly MonthRow[], done: readonly { monthNo: number; doneDay: string | null }[], today: DayKey): YearBrief | null {
  const frame = frameOf(goal);
  if (!frame || !goal.toDay) return null;
  const m = monthRowOn(months, today);
  const aim = m && monthAim(m);
  const mine = m ? done.filter((s) => s.monthNo === m.no).length : 0;
  const passed = months.flatMap((x) => triedOf(x).filter((t) => t.passed).map((t) => ({ day: t.day, title: monthAim(x)?.title ?? "" })));
  const from = done.some((s) => s.doneDay === today) ? nextDay(today) : today;
  return {
    slot: goal.slot, name: frame.result,
    month: m && aim ? { title: aim.title, done: mine, of: Math.max(Y.practiceDays(spanOf(m), pacedOf(goal)).length - 1, mine, 1), passed: m.state === "PASSED" } : null,
    monthsPassed: months.filter((x) => x.state === "PASSED").length, steps: done.flatMap((s) => (s.doneDay ? [s.doneDay] : [])), passed,
    next: nextPractice(pacedOf(goal), from, goal.toDay),
  };
}

/** As the day's end shows a goal (goal-end.ts). A hard day shows only what was done. */
export function yearEndOf(e: YearEnd | null, hard: boolean): EndGoalShow | null {
  if (!e || (hard && e.today === 0)) return null;
  const line = e.passedToday ? "This month's test is passed." : `${e.today > 0 ? `${e.done} of ${e.of} steps of this month done.` : `${e.of - e.done} steps of this month to go.`}${hard || !e.next ? "" : ` The next comes ${shortDate(e.next)}.`}`;
  return { id: "", href: Y.YEAR_HREF, name: e.name, step: `This month: ${e.month}`, bar: { before: (e.done - e.today) / e.of, now: e.done / e.of }, line };
}
/** What the screen says once a proof was answered. */
export function yearProofWords(y: YearToday, a: { passed: boolean; pay: GoalPay | null; xp: number }): PassedWords {
  const link = { label: "See your year", href: Y.YEAR_HREF };
  if (a.passed) return { title: y.month ? `You did it: ${y.month}` : "You did it", lines: ["The next month is written from what you can do now."], link, ...(a.pay ? { pay: a.pay } : {}), ...(a.xp > 0 ? { earned: `+${a.xp} XP` } : {}) };
  return { title: "Not yet", lines: ["You know now where it breaks. What comes next starts there."], link, ...(a.xp > 0 ? { earned: `+${a.xp} XP for trying` } : {}) };
}

const EXTRA_WORDS: Record<Extra, string> = {
  FIRST: "An easy first one while your month is being planned.",
  OFF: "An easy one after your days off.",
  HURT: "An easy one while something hurts.",
  LIMIT: "An easy one: more would be too much for your body this week.",
  AGAIN: "You did this one before. Once more today.",
  SPARE: "One that always helps this month.",
};
export const SAID_WORDS: Record<Said, string> = { EASY: "too easy", RIGHT: "about right", HARD: "too hard", HURT: "it hurt" };

/** The last done step that something was said of. */
function lastOf(steps: readonly StepRow[], month: number): string | null {
  const s = [...steps].reverse().find((x) => x.state === "DONE" && x.monthNo === month && (x.recorded || (x.said && x.said !== "RIGHT")));
  if (!s) return null;
  return `Last time: ${[s.recorded, s.said && s.said !== "RIGHT" ? SAID_WORDS[s.said as Said] : ""].filter(Boolean).join(", ")}`;
}

/** A step made for a short day on a long one, with another waiting: the one meant for it was sent back, or the days moved. Never while something aches, or for a body. */
const ROOM = 1.5;
/** The step "do the next one now" would open: one kept for another weekday is not taken out of turn. */
const nextOn = (steps: readonly StepRow[], month: number | undefined, today: DayKey, days: readonly number[]): StepRow | null =>
  Y.onItsDay(steps.filter((s) => s.monthNo === month && !s.extra && (s.state === "WAITING" || s.state === "OPEN") && s.doneDay !== today), today, (s) => stepOf(s)?.on, days);
function roomFor(l: Line, step: Extract<Line["want"], { kind: "step" }>["step"], today: DayKey): boolean {
  const p = pacedOf(l.goal);
  return p.kind !== "BODY" && p.kind !== "LIFE" && Y.minutesOn({ hoursPerWeek: l.goal.hoursPerWeek, days: p.days, times: p.times }, today) >= step.minutes * ROOM && stepOf(step)?.short === undefined && achesIn(l.steps.flatMap((s) => pastStep(s) ?? [])).length === 0
    && !l.steps.some((s) => s.doneDay === today) && nextOn(l.steps.filter((s) => s.n !== step.n), step.monthNo, today, l.goal.days) !== null;
}
export function todayOf(l: Line, today: DayKey): YearToday | null {
  const { goal, months, steps, want } = l;
  const frame = frameOf(goal);
  if (!frame || !want || want.day > today) return null;
  const month = want.kind === "proof" ? want.month : (months.find((m) => m.no === want.step.monthNo) ?? null);
  const base = { goalId: goal.id, slot: goal.slot, goal: frame.name, month: month ? (monthAim(month)?.title ?? "") : "", key: want.key, day: want.day, measure: month ? (fullOf(month)?.measure ?? "") : "", hurts: canHurt(frame.kind), fills: fillsItsTime(frame.kind), beside: null, unfinished: null, muted: goal.muted };
  if (want.kind === "proof") {
    const a = monthAim(want.month);
    return a && { ...base, kind: "proof", n: want.month.no, title: "Show what you can do", do: a.proof, rightWhen: "", because: a.because, tip: "", extra: triedOf(want.month).length > 0 ? "Once more: last time it was not yet." : null, last: null };
  }
  const s = stepOf(want.step);
  const left = fillsItsTime(frame.kind) ? steps.filter((x) => x.state === "DONE").sort((a, b) => (a.doneDay ?? "").localeCompare(b.doneDay ?? "")).at(-1) : undefined;
  const open = left && left.monthNo === want.step.monthNo && stepOf(left)?.open ? stepOf(left) : null;
  const small = servedOn({ steps, months }, today) ? null : earlyOn(goal, months, today, l.share);
  return s && { ...base, beside: small && { minutes: small.minutes, do: small.do }, unfinished: open && !want.step.extra ? `You didn't get through "${open.title}". If this one needs it, finish that first, and do as much of this as fits.` : null, kind: "step", n: want.step.n, title: s.title, do: s.do, rightWhen: s.rightWhen, because: s.because, tip: s.tip, extra: want.step.extra ? (EXTRA_WORDS[want.step.extra as Extra] ?? null) : !open && roomFor(l, want.step, today) ? "Your day is longer than this step. When it's done there is time for the next one." : null, last: lastOf(steps, want.step.monthNo) };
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
  const offer = on && goal.state === "LIVE" ? offerOn(goal, months, on) : null;
  const waits = steps.some((s) => s.state === "WAITING" || (s.state === "OPEN" && !s.extra));
  return {
    id: goal.id, slot: goal.slot, year: goal.year, state: goal.state === "LIVE" ? "LIVE" : "CLOSED",
    name: frame.name, words: goal.words, result: frame.result, because: frame.because, proof: frame.proof, hardPart: frame.hardPart, watch: frame.watch, needs: needsOf(frame, months), body: frame.kind === "BODY", early: goal.state === "LIVE" ? earlyOf(frame) : null,
    from: goal.fromDay, to: goal.toDay, days: goal.days, hoursPerWeek: goal.hoursPerWeek, times: timesOf(goal), limits: goal.limits,
    away, muted: goal.muted, hideWords: goal.hideWords, hurt: goal.hurtAt !== null,
    today: now,
    next: now ? null : nextPractice(pacedOf(goal), served ? nextDay(today) : today < goal.fromDay ? goal.fromDay : today, goal.toDay),
    more: frame.kind !== "BODY" && served && doneToday.length === 1 && !now && !awayNow(goal, today) && nextOn(steps, on?.no, today, goal.days) !== null,
    ask: asked ? { goalId: goal.id, n: asked.n, title: stepOf(asked)?.title ?? "", measure: (on && fullOf(on)?.measure) || "", hurts: canHurt(frame.kind), fills: fillsItsTime(frame.kind) } : null,
    month: mv && on ? { ...mv, bottleneck: full?.bottleneck ?? "", parts: full?.parts ?? [], pushed: full?.pushed ?? "", offer: offer && { ...offer, of: offerPlace(goal, months, on, offer) }, proofDay: on.state === "PASSED" ? null : Y.proofDayOf(spanOf(on), pacedOf(goal), share), cards: on.cardIds.length } : null,
    road: roadOn(goal, goal.fromDay), sizing: roadOf(goal),
    quarters, stepsDone: counts.done, monthsPassed: months.filter((m) => m.state === "PASSED").length,
    planning: goal.state !== "LIVE" ? null : quarters.length === 0 ? "YEAR" : !full ? "MONTH" : (!waits || (l.held && !now)) && counts.done === 0 ? "STEPS" : null,
  };
}
const nextDay = (d: DayKey): DayKey => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const roadOn = (g: GoalRow, from: DayKey): RoadLine[] => { const r = roadOf(g); return r ? roadLines(r, timeIn(g), from) : []; };
const earlyOf = (f: Frame): EarlyView | null => {
  const e = earlyIn(f);
  const need = (f.needs ?? []).findIndex((n) => n.from?.includes(e?.part ?? 0)) + 1;
  return e && { what: e.what, do: e.do, need: need || null };
};
const PHASES = ["SIZE", "CHOOSE", "ASK", "CONFIRM", "REFUSED"] as const;
export function draftOf(g: GoalRow, today?: DayKey): DraftCard {
  const f = frameOf(g);
  const road = roadOf(g);
  const look = lookOf(g, today);
  const from = startOf(g, today);
  const phase = PHASES.find((x) => x === g.phase && (x !== "CHOOSE" || road)) ?? "FRAME";
  return {
    id: g.id, slot: g.slot, year: g.year, phase, words: g.words, reason: g.reason, level: g.level, limits: g.limits, hoursPerWeek: g.hoursPerWeek, days: g.days,
    questions: phase === "ASK" ? questionsOf(g) : [], refusal: phase === "REFUSED" ? refusalOf(g) : "",
    frame: f && phase === "CONFIRM" ? { name: f.name, result: f.result, because: f.because, proof: f.proof, hardPart: f.hardPart, changed: f.changed, watch: f.watch, body: f.kind === "BODY", needs: needsOf(f, []), early: earlyOf(f) } : null,
    times: timesOf(g),
    size: phase === "CHOOSE" && road ? { size: road.size, from, year: yearOf(g, today), moved: (["YEAR", "LESS", "DAY"] as const).find((x) => x === (g.frame as { moved?: unknown } | null)?.moved) ?? null } : null,
    sized: phase === "CONFIRM" && road && look ? [dayNote(road.size, look), sizeLine(road, look), road.size.by === "MONEY" || road.size.by === "OTHERS" ? road.size.limit : ""].filter(Boolean) : [],
    sizing: phase === "CONFIRM" ? road : null, look: phase === "CONFIRM" ? look : null,
    chosen: phase === "CONFIRM" && road !== null && (road.choice !== null || look?.verdict === "BIG" || chooseAnew(road, timeIn(g), from, yearOf(g, today))),
    road: phase === "CONFIRM" ? roadOn(g, from) : [],
  };
}
