/**
 * A year goal's rows read into what the rest of the app works with: the database keeps days as text and the model's words
 * as JSON, and nothing here trusts either. Pure and client-importable.
 */
import { yearFor, inSpan, makeMonths, minutesOn, monthOn, practiceDays, timesIn, TIMES_ASKED, type DayTimes, proofDayOf, sessionUnit, type Aim, type Load, type MonthSpan, type Paced, type Span, type StepText, type Tried, type YearKind, YEAR_KINDS } from "./year-goal";
import { homeless, isPlanned, type Cover } from "./year-goal-plan";
import { lookAt, partOf, roadOf, type Look, type Range, type Road, type Time } from "./year-goal-size";
import type { AimDraft, Frame, MonthFull, PastMonth, PastStep, PeriodRow, Question, StepDraft, YearDraft, YearInput } from "./year-goal-plan";
import type { DayKey } from "./life-day";

export type YearState = "DRAFT" | "LIVE" | "CLOSED" | "AWAY";
/** SIZE: it is being counted. CHOOSE: too big for the year, and the user says what this one takes on. */
export type YearPhase = "SIZE" | "CHOOSE" | "FRAME" | "ASK" | "CONFIRM" | "REFUSED" | "LIVE";
export type MonthState = "PLANNED" | "OPEN" | "PASSED" | "NOT_YET" | "UNTESTED";
export type StepState = "WAITING" | "OPEN" | "DONE" | "SKIPPED" | "DROPPED";
export const SAIDS = ["EASY", "RIGHT", "HARD", "HURT"] as const;
export type Said = (typeof SAIDS)[number];
/** The second small version of a step closes it, as too hard. */
export const SMALL_ENDS = 2;
export type Extra = "FIRST" | "OFF" | "HURT" | "LIMIT" | "AGAIN" | "SPARE";

export interface GoalRow {
  id: string; userId: string; year: number; slot: number; words: string; reason: string; level: string; limits: string; hoursPerWeek: number; days: number[];
  answers: unknown; questions: unknown; phase: string; state: string; frame: unknown; quarters: unknown; fieldName: string | null; fieldId: string | null;
  fromDay: string | null; toDay: string | null; rev: number; away: unknown; staleAt: Date | null; rewroteDay: string | null; hurtAt: Date | null; hideWords: boolean; muted: boolean; createdAt: Date;
}
export interface MonthRow {
  id: string; goalId: string; no: number; quarter: number; closes: string; fromDay: string; toDay: string; draft: unknown; full: unknown; state: string; tries: unknown; taskTry: number; openDay: string | null; cardIds: string[]; cardsAt: Date | null;
}
export interface StepRow {
  id: string; goalId: string; n: number; monthNo: number; rev: number; body: unknown; minutes: number; state: string; extra: string | null; taskTry: number; openDay: string | null; doneDay: string | null; small: number; said: string | null; recorded: string; note: string;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const answersOf = (g: { answers: unknown }): { q: string; a: string }[] => arr(g.answers).map((x) => ({ q: str(rec(x).q), a: str(rec(x).a) })).filter((x) => x.q && x.a);
/** What the user answered to the app's own questions: the time of each day is kept beside them and is none of those. */
export const askedOf = (g: { answers: unknown }): { q: string; a: string }[] => answersOf(g).filter((x) => x.q !== TIMES_ASKED);
/** Minutes by weekday, where the user said that their days differ. */
export const timesOf = (g: { answers: unknown }): DayTimes | null => timesIn(answersOf(g).find((x) => x.q === TIMES_ASKED)?.a ?? "");
/** The year a goal that hasn't started would be for if it did today: in December, the next one. */
export const yearOf = (g: GoalRow, today?: DayKey): number => (g.fromDay || !today ? g.year : Math.max(g.year, yearFor(today, () => false).year));
/** The first day of a goal: its own once it is started, before that the day after this one, or its year's first. */
export const startOf = (g: GoalRow, today?: DayKey): DayKey => { const next = new Date((today ? Date.parse(`${today}T00:00:00Z`) : g.createdAt.getTime()) + 86_400_000).toISOString().slice(0, 10); return g.fromDay ?? (next.startsWith(`${yearOf(g, today)}-`) ? next : `${yearOf(g, today)}-01-01`); };
export const questionsOf = (g: { questions: unknown }): Question[] => arr(g.questions).map((x) => ({ text: str(rec(x).text), options: arr(rec(x).options).map(str).filter(Boolean) })).filter((x) => x.text);
/** REFUSED keeps its reason where the questions would be. */
export const refusalOf = (g: { questions: unknown }): string => str(rec(g.questions).why);
export const awayOf = (g: { away: unknown }): Span[] => arr(g.away).map((x) => ({ from: str(rec(x).from), to: str(rec(x).to) })).filter((x) => x.from && x.to >= x.from);
export function frameOf(g: { frame: unknown }): Frame | null {
  const f = rec(g.frame);
  return YEAR_KINDS.includes(f.kind as YearKind) && str(f.result) && str(f.because) ? (g.frame as Frame) : null;
}
const plain = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();
/** As the person left it: a part they ticked back in is this year's after all, and a result they wrote is what it ends with. */
const roadIn = (g: GoalRow): YearInput["road"] => { const r = roadOf(g); return r && roadOn(r, frameOf(g)); };
/** What a call is told of it: once the goal is framed, this year's part ends with the framed result and has the parts taken back in. */
export function roadOn(r: Road, f: Pick<Frame, "needs" | "result"> | null): YearInput["road"] {
  const part = partOf(r);
  const planned = new Set((f?.needs ?? []).filter(isPlanned).map((n) => plain(n.name)));
  const held = new Set((f?.needs ?? []).filter(isPlanned).flatMap((n) => n.from ?? []));
  const back = part?.parts.length ? r.size.parts.flatMap((p, k) => (planned.has(plain(p.name)) || held.has(k + 1) ? [k + 1] : [])) : [];
  return { ...(r.own ? { own: true as const } : {}), size: r.size, part: part && f ? { ...part, result: f.result, parts: [...new Set([...part.parts, ...back])].sort((a, b) => a - b) } : part, all: r.choice === "ALL" };
}
/** What is done with a hand, a voice or two eyes for hours can hurt as well: all but how one lives. */
export const canHurt = (k: Frame["kind"] | undefined): boolean => k !== undefined && k !== "LIFE";
export const timeIn = (g: GoalRow): Time => ({ hoursPerWeek: g.hoursPerWeek, days: g.days, times: timesOf(g) });
/** How the goal's size stands against the time it has, from its first day on. Null for one that was never counted. */
export function lookOf(g: GoalRow, today?: DayKey): Look | null {
  const r = roadOf(g);
  return r && lookAt(r.size, timeIn(g), startOf(g, today), yearOf(g, today));
}
/** `today`: for a goal that hasn't started, whose first day is the one after it. */
export const inputOf = (g: GoalRow, today?: DayKey): YearInput => ({ road: roadIn(g), slot: g.slot, words: g.words, reason: g.reason, level: g.level, limits: g.limits, hoursPerWeek: g.hoursPerWeek, daysPerWeek: g.days.length, weekdays: g.days, answers: askedOf(g), times: timesOf(g), from: startOf(g, today), year: yearOf(g, today), ...(today ? { today } : {}) });
export const pacedOf = (g: GoalRow): Paced => ({ slot: g.slot, kind: frameOf(g)?.kind ?? "KNOW", days: g.days, away: awayOf(g), hoursPerWeek: g.hoursPerWeek, times: timesOf(g) });
export const spanOf = (m: Pick<MonthRow, "no" | "quarter" | "closes" | "fromDay" | "toDay">): MonthSpan => ({ no: m.no, quarter: m.quarter, closes: m.closes as MonthSpan["closes"], from: m.fromDay, to: m.toDay });

const coversOf = (v: unknown): Cover[] => arr(v).flatMap((x) => { const [need, share] = [num(rec(x).need), num(rec(x).share)]; return need && share ? [{ need, share }] : []; });
export function aimOf(v: unknown): AimDraft | null {
  const r = rec(v);
  return str(r.result) && str(r.because) && str(r.title) ? { title: str(r.title), result: str(r.result), proof: str(r.proof), because: str(r.because), figure: num(r.figure), ...(Array.isArray(r.covers) ? { covers: coversOf(r.covers) } : {}) } : null;
}
export type QuarterAim = AimDraft & { quarter: number };
export const quartersOf = (g: { quarters: unknown }): QuarterAim[] => arr(g.quarters).flatMap((x) => { const a = aimOf(x); const q = num(rec(x).quarter); return a && q ? [{ ...a, quarter: q }] : []; });
/** `checked`: its facts have been looked over, so they may become cards. */
export type MonthPlan = MonthFull & { checked?: boolean };
export const fullOf = (m: { full: unknown }): MonthPlan | null => (aimOf(m.full) && Array.isArray(rec(m.full).parts) ? (m.full as MonthPlan) : null);
/** What a month asks for: as planned in full, else as first drafted. */
export const monthAim = (m: { full: unknown; draft: unknown }): AimDraft | null => fullOf(m) ?? aimOf(m.draft);
export type Try = Tried & { figure: string };
export const triedOf = (m: { tries: unknown }): Try[] => arr(m.tries).map((x) => ({ day: str(rec(x).day), passed: rec(x).passed === true, figure: str(rec(x).figure) })).filter((x) => x.day);
export function stepOf(s: { body: unknown }): StepDraft | null {
  const b = rec(s.body);
  return str(b.title) && str(b.do) && str(b.because) ? (s.body as StepDraft) : null;
}

/** Sessions a body really did: a small version is none. */
/** What a body's proofs took out of it: as hard as any session, though they are no step. Unknown figures count little, never nothing. */
function proofLoads(goal: { frame: unknown }, months: readonly MonthRow[]): Load[] {
  const frame = frameOf(goal as GoalRow);
  if (frame?.kind !== "BODY") return [];
  const { unit } = sessionUnit(frame);
  const same = unit === frame.unit.trim().toLowerCase();
  return months.flatMap((m) => triedOf(m).map((t): Load => {
    const aim = monthAim(m)?.figure ?? null;
    const said = Number(t.figure.match(/\d+(?:[.,]\d+)?/)?.[0].replace(",", ".") ?? NaN);
    const own = Number.isFinite(said) && aim !== null && said <= aim * 1.5 ? said : aim === null ? 0 : t.passed ? aim : aim / 2;
    return { day: t.day, unit, effort: "HARD", amount: same ? own : 0 };
  }));
}
/** All a body did for a goal, its proofs among it. */
export const bodyLoads = (goal: { frame: unknown }, months: readonly MonthRow[], steps: readonly StepRow[]): Load[] => [...loadsOf(steps), ...proofLoads(goal, months)].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
const loadsOf = (steps: readonly StepRow[]): Load[] => steps.flatMap((s) => { const l = stepOf(s)?.load; return s.state === "DONE" && s.doneDay && l && s.small < SMALL_ENDS ? [{ day: s.doneDay, ...l }] : []; });

export function pastStep(s: StepRow): PastStep | null {
  const b = stepOf(s);
  if (!b || (s.state !== "DONE" && s.state !== "SKIPPED")) return null;
  return { n: s.n, title: b.title, do: b.do, state: s.state, said: SAIDS.find((x) => x === s.said) ?? null, recorded: s.recorded, note: [s.small >= SMALL_ENDS ? "only five minutes of it, twice" : "", s.note].filter(Boolean).join("; ") };
}
export function pastMonth(m: MonthRow): PastMonth | null {
  const a = monthAim(m);
  if (!a || (m.state !== "PASSED" && m.state !== "NOT_YET" && m.state !== "UNTESTED")) return null;
  const t = triedOf(m);
  return { no: m.no, title: a.title, proof: a.proof, state: m.state, figure: t[t.length - 1]?.figure ?? "" };
}
export const draftsOf = (g: GoalRow, months: readonly MonthRow[]): YearDraft => ({ quarters: quartersOf(g), months: months.flatMap((m) => { const a = monthAim(m); return a ? [{ ...a, no: m.no }] : []; }) });
export function periodRow(m: MonthSpan, goal: Paced, share = 0): PeriodRow {
  const proof = proofDayOf(m, goal, share);
  const days = practiceDays(m, goal).filter((d) => proof !== null && d < proof);
  const hours = goal.times && goal.hoursPerWeek ? { hours: Math.round(days.reduce((a, d) => a + minutesOn({ hoursPerWeek: goal.hoursPerWeek!, days: goal.days, times: goal.times }, d), 0) / 60) } : {};
  return { ...m, steps: days.length, ...hours };
}
type Planned = Pick<MonthRow, "no" | "draft" | "full">;
/**
 * The needs that got hours in the months before `no`, those whose month went by without them and that none ahead has, and
 * what those months moved to later. `worked`: whether anything was done in a month; one spent away trained nothing.
 */
export function trainedOf(frame: Frame, months: readonly Planned[], no: number, worked: (no: number) => boolean = () => true): { had: number[]; owed: number[]; moved: string[] } {
  if (!frame.needs?.length) return { had: [], owed: [], moved: [] };
  const of = (x: unknown): number[] => coversOf(rec(x).covers).map((c) => c.need);
  const before = months.filter((m) => m.no < no);
  const had = [...new Set(before.filter((m) => worked(m.no)).flatMap((m) => of(fullOf(m) ? m.full : null)))];
  const moved = before.slice(-3).flatMap((m) => { const p = fullOf(m)?.pushed; return p ? [`month ${m.no}: ${p}`] : []; });
  const ahead = new Set(months.filter((m) => m.no >= no).flatMap((m) => of(m.draft)));
  return { had, moved, owed: [...new Set(before.flatMap((m) => [...of(m.draft), ...of(m.full)]))].filter((n) => !had.includes(n) && !ahead.has(n) && isPlanned(frame.needs![n - 1] ?? { have: "YES", out: "", name: "", weight: 0 })) };
}
/** What the goal takes, and where the year has it: the months by number; none and no reason is a need nothing was planned for yet. */
const moreOf = (f: Frame, n: NonNullable<Frame["needs"]>[number]): Pick<NeedView, "more" | "less"> => {
  const part = f.road && !f.road.edited ? partOf(f.road) : null;
  const sumOf = (ks: readonly number[]): Range => ks.flatMap((k) => f.road!.size.parts[k - 1]?.hours ?? []).reduce((a, x) => ({ low: a.low + x.low, high: a.high + x.high }), { low: 0, high: 0 });
  // Its share of this year's part, which takes less than its parts do in full.
  const own = (n.from ?? []).filter((k) => part?.parts.includes(k));
  const [mine, all] = own.length ? [sumOf(own), sumOf(part!.parts)] : [];
  const less = mine && all!.high > 0 ? { less: { low: (part!.hours.low * mine.low) / Math.max(1, all!.low), high: (part!.hours.high * mine.high) / all!.high } } : {};
  const extra = part?.parts.length ? (n.from ?? []).filter((k) => !part.parts.includes(k)) : [];
  return { ...less, ...(extra.length ? { more: sumOf(extra) } : {}) };
};
export interface NeedView { name: string; months: number[]; have: boolean; out: string; /** Left out on purpose, by the planner or the user. */ left: boolean; /** Hours of its parts that this year's part doesn't have. */ more?: Range; /** Hours of this year's part that are its own. */ less?: Range }
export function needsOf(frame: Frame, months: readonly Planned[]): NeedView[] {
  const drafted = months.some((m) => coversOf(rec(m.draft).covers).length > 0);
  const lost = new Set(drafted ? homeless(frame, months.map((m) => ({ covers: coversOf(rec(fullOf(m) ? m.full : m.draft).covers) }))) : []);
  return (frame.needs ?? []).map((n, k) => ({
    ...moreOf(frame, n), name: n.name, have: n.have === "YES", left: n.have !== "YES" && n.out !== "", out: n.out || (lost.has(k + 1) ? "no month has it yet" : ""),
    months: months.flatMap((m) => (coversOf(rec(fullOf(m) ? m.full : m.draft).covers).some((c) => c.need === k + 1) ? [m.no] : [])),
  }));
}
/** The proof the steps lead to: the month's own, or, once that is passed, the next one in the list that isn't. */
export function aimAhead(months: readonly MonthRow[], no: number): { aim: string; month: MonthRow | null } {
  for (const m of months.filter((x) => x.no >= no).sort((a, b) => a.no - b.no)) {
    const a = monthAim(m);
    if (a?.proof && m.state !== "PASSED") return { aim: a.proof, month: m };
  }
  return { aim: "Do the year's proof again, as well as the day you passed it.", month: null };
}
export const asAim = (a: AimDraft): Aim => ({ title: a.title, result: a.result, because: a.because });
export const textOf = (s: StepDraft): StepText => ({ title: s.title, do: s.do, rightWhen: s.rightWhen, because: s.because, tip: s.tip });
export const monthRowOn = (months: readonly MonthRow[], day: DayKey): MonthRow | null => months.find((m) => inSpan({ from: m.fromDay, to: m.toDay }, day)) ?? null;
export { makeMonths, monthOn };
