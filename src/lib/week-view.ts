/**
 * "Your week" (/today/week): one week in days, what was done, the goal's move, how it felt, and one question. Pure and
 * client-importable: week-view-server.ts reads the rows, components/home/YourWeek.tsx draws the view.
 *
 *   weekViewOf(input)            the whole view
 *   weekNoteText(raw)            what a note is kept as, or null when it is not text
 *   noteWeeksOf(today)           the two Mondays whose note can be written
 *   weekHref(monday)             the page, open on that week: what Now and the bell link to
 *   askedWeekOf(raw, today)      the week an address asks for
 *   passedStepsOf(goal, …)       the main goal's steps passed in these days
 *
 * What was not done is never said: a figure of nothing has no row, and a comparison is there only when this week holds
 * as much or more, over the same weekdays. How a day felt is shown and never counted or compared (mind.ts). A hard week
 * asks for nothing: no medal, no comparison and no offer.
 */
import { activeDaysOf, goalMinutesOf, hoursLabel, weekCountsOf, type GrowthFacts, type WeekCounts } from "./growth";
import { YEAR_HREF } from "./year-goal";
import type { YearBrief } from "./year-goal-page";
import { goalHref, isOneStep, marksOf, parseKey, planOf, type MainGoal, type MainGoalView } from "./goal-view";
import { addDays, dayKeyOf, weekStartKeyOf, weekdayOf, type DayKey } from "./life-day";
import { areaOf, type MindDay, type MindView, type MoodArea } from "./mind";
import type { WeekDays } from "./reward-types";
import { dayMonthLabel, reviewedWeek, weekdayLong } from "./rituals";

export const WEEK_PATH = "/today/week";
export const WEEK_NOTE_MAX = 280;
export const weekNoteKey = (weekKey: string): string => `week-note:${weekKey}`;

/** The page on the week that starts on `monday`: a link that names its week still opens that one after the week has turned. */
export const weekHref = (monday: DayKey): string => `${WEEK_PATH}?w=${monday}`;
/** 'this', 'last' or one of their Mondays, as the address says it. Null, the page's own pick: nothing said, or an older week. */
export function askedWeekOf(raw: unknown, today: DayKey): "this" | "last" | null {
  const [mine, before] = noteWeeksOf(today);
  return raw === "this" || raw === mine ? "this" : raw === "last" || raw === before ? "last" : null;
}

export type WeekFactKey = "practice" | "tasks" | "reviews" | "cards" | "workouts" | "places" | "checks";
export interface WeekFact {
  key: WeekFactKey;
  text: string;
  /** "40 min more than by Friday last week": only when it is as much or more. */
  versus: string | null;
}
export interface WeekGoal {
  name: string;
  href: string;
  /** In minutes of practice, or a year's goal in steps of its month. Null when the step has no practice time, or none is done yet. */
  bar: { before: number; week: number; of: number } | null;
  line: string;
  passed: string[];
}
export interface WeekView {
  which: "this" | "last";
  monday: DayKey;
  sunday: DayKey;
  today: DayKey;
  /** "28 Dec to 3 Jan" */
  span: string;
  /** Nothing at all yet, only check-ups, nothing this week, or something done. */
  state: "empty" | "checks" | "open" | "some";
  hard: boolean;
  /** This week, the days before it or today is hard: no medal, no comparison and no offer. */
  quiet: boolean;
  sentence: string;
  days: WeekDays | null;
  facts: WeekFact[];
  goal: WeekGoal | null;
  /** Only when something was done and no goal is under way. */
  askGoal: boolean;
  /** There is or was a goal, so "yet" would be wrong. */
  goalBefore: boolean;
  felt: { days: MindDay[]; line: string } | null;
  question: string | null;
  note: string | null;
  /** This week only: what was written a week ago. */
  noteBefore: string | null;
  /** The guided run is open today (Saturday to Wednesday). */
  plan: boolean;
  /** Last week holds anything at all: the tabs are drawn. */
  hasLast: boolean;
  /** A part of it could not be read, and is left out. */
  failed: boolean;
  /** This week waits to be looked back at, and Now offers it: seeing it here ends that (components/home/WeekLooked.tsx). */
  waits: boolean;
}

export interface WeekInput {
  today: DayKey;
  /** As the address asks for it; absent, the week that has something to say. */
  which?: "this" | "last" | null;
  /** Null: not read. `total`: every day with something done, this week's too. */
  days: { this: WeekDays; last: WeekDays; total: number } | null;
  facts: GrowthFacts | null;
  /** Null: not read. */
  goal: { view: MainGoalView; plan: GoalPlanRow | null } | null;
  /** The year's main goal, in the other's place while one stands. */
  year?: YearBrief | null;
  mind: Pick<MindView, "month" | "hardStretch"> | null;
  notes: { this: string | null; last: string | null };
  /** The week under review (rituals.ts reviewedWeek) has its marker: it was looked back at. */
  looked?: boolean;
  /** Something typed today asked for people to talk to (hard-day.ts): nothing is offered. */
  hardToday?: boolean;
  /** A read failed. */
  failed?: boolean;
}

/** The main goal's own row: its steps' names and when each was passed. */
export interface GoalPlanRow {
  plan: unknown;
  marks: unknown;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const list = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

// ── The note ──────────────────────────────────────────────────────────────

/** What is kept: the words as typed, their ends trimmed. Null: not text at all. */
export const weekNoteText = (raw: unknown): string | null => (typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim().slice(0, WEEK_NOTE_MAX).trim() : null);

/** This week's Monday and last week's: only their notes can be written. */
export function noteWeeksOf(today: DayKey): [DayKey, DayKey] {
  const monday = weekStartKeyOf(today);
  return [monday, addDays(monday, -7)];
}

// ── How it felt ───────────────────────────────────────────────────────────

const AREA_WORDS: Readonly<Record<MoodArea, string>> = { calm: "calm", excited: "excited", tense: "tense", low: "low", middle: "neutral" };
const AREAS: readonly MoodArea[] = ["calm", "excited", "middle", "tense", "low"];
/** With fewer checked days no line is drawn from them. */
const FELT_LINE_DAYS = 3;
/** One area on this share of the days names the week. */
const MOSTLY = 0.6;

/** The area of a day: its check-ups' middle, on both axes. */
export function dayAreaOf(d: MindDay): MoodArea {
  const mean = (xs: readonly number[]) => xs.reduce((n, x) => n + x, 0) / Math.max(1, xs.length);
  return areaOf(mean(d.checks.map((c) => c.valence)), mean(d.checks.map((c) => c.energy)));
}

export function feltLineOf(days: readonly MindDay[]): string {
  if (days.length < FELT_LINE_DAYS) return "";
  const n = new Map<MoodArea, number>();
  for (const d of days) n.set(dayAreaOf(d), (n.get(dayAreaOf(d)) ?? 0) + 1);
  const areas = AREAS.filter((a) => n.has(a)).sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0));
  if ((n.get(areas[0]) ?? 0) >= days.length * MOSTLY - 1e-9) return `Mostly ${AREA_WORDS[areas[0]]}.`;
  return `A mix of ${list(areas.map((a) => AREA_WORDS[a]))} days.`;
}

/** Last week was hard: three hard days in it, or more than half of at least three checked ones. */
export const hardWeekOf = (days: readonly MindDay[]): boolean => {
  const hard = days.filter((d) => d.hard).length;
  return hard >= 3 || (days.length >= 3 && hard > days.length / 2);
};

// ── What was done ─────────────────────────────────────────────────────────

const anyDone = (c: WeekCounts): boolean => c.tasks + c.minutes + c.reviews + c.cards + c.milestones + c.sessions + c.places > 0;

/** "more than …", whole weeks or up to the same weekday. */
function thanWords(which: "this" | "last", today: DayKey): string {
  if (which === "last") return "the week before";
  return weekdayOf(today) === 7 ? "last week" : `by ${weekdayLong(today)} last week`;
}

function versusOf(now: number, before: number, than: string, words: (n: number) => string): string | null {
  const more = Math.round(now) - Math.round(before);
  if (more < 0) return null;
  return more === 0 ? `Same as ${than}` : `${words(more)} more than ${than}`;
}

function factsOf(now: WeekCounts, before: WeekCounts | null, than: string, checkUps: number): WeekFact[] {
  const about = (c: WeekCounts) => (c.estimated ? "about " : "");
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const count = (n: number) => String(n);
  const row = (key: WeekFactKey, n: number, was: number, text: string, words: (n: number) => string = count): WeekFact[] => (n > 0 ? [{ key, text, versus: before && versusOf(n, was, than, words) }] : []);
  const b = before ?? now;
  return [
    ...row("practice", now.minutes, b.minutes, cap(`${about(now)}${hoursLabel(now.minutes)} of practice`), (n) => cap(`${now.estimated || b.estimated ? "about " : ""}${hoursLabel(n)}`)),
    ...row("tasks", now.tasks, b.tasks, `${plural(now.tasks, "task")} done`),
    ...row("reviews", now.reviews, b.reviews, `${plural(now.reviews, "card")} reviewed`),
    ...row("cards", now.cards, b.cards, plural(now.cards, "new card")),
    ...row("workouts", now.sessions, b.sessions, plural(now.sessions, "workout")),
    ...row("places", now.places, b.places, plural(now.places, "place")),
    // A check-up is a record: never compared, so nobody has one to keep up.
    ...(checkUps > 0 ? [{ key: "checks" as const, text: plural(checkUps, "check-up"), versus: null }] : []),
  ];
}

// ── The goal ──────────────────────────────────────────────────────────────

/** Its steps passed in these days, in order. A step marked as already known was not passed. */
export function passedStepsOf(goal: GoalPlanRow | null, from: DayKey, to: DayKey): string[] {
  if (!goal) return [];
  const plan = planOf(goal);
  const known = (plan.ladders ?? []).reduce((n, l) => n + l.milestones.length, 0);
  if (isOneStep({ own: plan.own, milestonesKnown: known })) return [];
  return Object.entries(marksOf(goal))
    .flatMap(([key, m]) => {
      const at = parseKey(key);
      const when = m.passedAt && !m.skipped ? new Date(m.passedAt) : null;
      if (!at || !when || Number.isNaN(when.getTime())) return [];
      const day = dayKeyOf(when);
      const name = plan.ladders?.[at.stage]?.milestones[at.milestone]?.name;
      return name && day >= from && day <= to ? [{ at, name }] : [];
    })
    .sort((a, b) => a.at.stage - b.at.stage || a.at.milestone - b.at.milestone)
    .map(({ at, name }) => `You passed ${plan.own ? "step" : "milestone"} ${at.milestone + 1}: ${name}.`);
}

function goalOf(main: MainGoal, row: GoalPlanRow | null, facts: GrowthFacts | null, which: "this" | "last", from: DayKey, to: DayKey): WeekGoal {
  const passed = passedStepsOf(row, from, to);
  const base = { name: main.goal, href: goalHref(main.id), passed };
  if (main.finished) return { ...base, bar: null, line: "You reached it." };
  const { practised, needed, milestone } = main;
  if (!milestone || needed <= 0 || practised <= 0) return { ...base, bar: null, line: main.standing ? `${main.standing.replace(/\.$/, "")}.` : "" };
  const week = facts ? Math.min(practised, goalMinutesOf(facts, main.id, from, to, milestone.key)) : 0;
  const all = practised >= needed;
  const stands = all ? `All ${hoursLabel(needed)} of practice are in.` : `${hoursLabel(practised)} of ${hoursLabel(needed)}`;
  const line = week <= 0 ? (all ? stands : `${stands} so far.`) : `${hoursLabel(week)} ${which === "this" ? "this week" : "last week"}. ${all ? stands : `${stands}${which === "this" ? "" : " now"}.`}`;
  return { ...base, bar: { before: Math.max(0, practised - week), week, of: needed }, line };
}

/** The same for the year's main goal: its month's steps, this week's brighter. */
function yearWeekOf(g: YearBrief, which: "this" | "last", from: DayKey, to: DayKey): WeekGoal {
  const week = g.steps.filter((d) => d >= from && d <= to).length;
  const passed = g.passed.filter((m) => m.day >= from && m.day <= to).map((m) => `You passed the month's test: ${m.title}.`);
  const m = g.month;
  const line = `${week > 0 ? `${plural(week, "step")} ${which === "this" ? "this week" : "last week"}.` : ""}${m ? ` ${m.done} of ${m.of} done this month.` : ""}`.trim();
  return { name: g.name, href: YEAR_HREF, bar: m && m.done > 0 ? { before: Math.max(0, m.done - week), week: Math.min(week, m.done), of: m.of } : null, line, passed };
}

// ── The whole view ────────────────────────────────────────────────────────

/** Under this many minutes on the goal in a week, the question is about its practice. */
const LITTLE_PRACTICE = 60;

const doneOf = (d: WeekDays | null | undefined): number => d?.dots.filter((x) => x.state === "done").length ?? 0;

export function weekViewOf(p: WeekInput): WeekView {
  const { today, facts } = p;
  const thisMonday = weekStartKeyOf(today);
  const lastMonday = addDays(thisMonday, -7);
  const lastSunday = addDays(thisMonday, -1);
  const month = p.mind?.month ?? [];
  const feltIn = (from: DayKey, to: DayKey) => month.filter((d) => d.day >= from && d.day <= to);
  /** Days done: the dots' own number, so the sentence and the picture agree. The rows count only when no dots were read. */
  const daysDone = (which: "this" | "last"): number => (p.days ? doneOf(p.days[which]) : facts ? (which === "this" ? activeDaysOf(facts, thisMonday, today) : activeDaysOf(facts, lastMonday, lastSunday)).size : 0);

  const countsThis = facts && weekCountsOf(facts, thisMonday, today);
  const countsLast = facts && weekCountsOf(facts, lastMonday, lastSunday);
  const somethingOf = (which: "this" | "last"): boolean => daysDone(which) > 0 || Boolean((which === "this" ? countsThis : countsLast) && anyDone((which === "this" ? countsThis : countsLast) as WeekCounts));
  const doneThis = somethingOf("this");
  const doneLast = somethingOf("last");
  const hasLast = doneLast || feltIn(lastMonday, lastSunday).length > 0 || p.notes.last !== null;
  const which: "this" | "last" = !hasLast ? "this" : (p.which ?? (weekdayOf(today) <= 3 && !doneThis && doneLast ? "last" : "this"));

  const monday = which === "this" ? thisMonday : lastMonday;
  const sunday = addDays(monday, 6);
  const to = which === "this" ? today : sunday;
  const done = which === "this" ? doneThis : doneLast;
  const felt = feltIn(monday, to);
  // A stretch can lie in the days before this week: what is asked stays small, but the week itself isn't called hard for it.
  const stretch = which === "this" && p.mind?.hardStretch === true;
  const hard = which === "this" ? stretch && felt.some((d) => d.hard) : hardWeekOf(felt);
  const quiet = hard || stretch || p.hardToday === true || month.some((d) => d.day === today && d.hard);
  const n = daysDone(which);
  const earlier = (p.days?.total ?? 0) > doneOf(p.days?.this) || hasLast || (facts !== null && activeDaysOf(facts, addDays(today, -60), addDays(monday, -1)).size > 0);
  const failed = p.failed === true;
  const state: WeekView["state"] = done ? "some" : felt.length > 0 ? "checks" : earlier || failed ? "open" : "empty";

  const counts = which === "this" ? countsThis : countsLast;
  // The same weekdays of the week before, so half a week is never held against a whole one.
  const beforeFrom = addDays(monday, -7);
  const before = facts && weekCountsOf(facts, beforeFrom, addDays(to, -7));
  const compare = before !== null && !quiet && anyDone(before);
  const rows = counts && done ? factsOf(counts, compare ? before : null, thanWords(which, today), felt.length > 0 ? felt.reduce((s, d) => s + d.checks.length, 0) : counts.checks) : [];

  const main = p.goal?.view.main ?? null;
  const passedNow = passedStepsOf(p.goal?.plan ?? null, monday, to).length > 0;
  const year = p.year ?? null;
  const goal = year ? (done ? yearWeekOf(year, which, monday, to) : null) : main && done && (!main.finished || passedNow) ? goalOf(main, p.goal?.plan ?? null, facts, which, monday, to) : null;
  const underWay = main !== null && !main.finished;
  const littlePractice = year ? !quiet && !year.steps.some((d) => d >= monday && d <= to) : underWay && !quiet && facts !== null && goalMinutesOf(facts, main.id, monday, to) < LITTLE_PRACTICE;

  return {
    which,
    monday,
    sunday,
    today,
    span: `${dayMonthLabel(monday)} to ${dayMonthLabel(sunday)}`,
    state,
    hard,
    quiet,
    sentence: sentenceOf({ which, state, hard, n, places: counts?.places ?? 0, checked: felt.length, unread: failed && p.days === null && facts === null }),
    days: p.days && doneOf(p.days[which]) > 0 ? p.days[which] : null,
    facts: rows,
    goal,
    askGoal: done && !quiet && p.goal !== null && !underWay && year === null && goal === null,
    goalBefore: p.goal?.view.any === true,
    felt: felt.length > 0 ? { days: felt, line: feltLineOf(felt) } : null,
    question: done ? questionOf(which, hard, littlePractice) : null,
    note: which === "this" ? p.notes.this : p.notes.last,
    noteBefore: which === "this" && state !== "empty" ? p.notes.last : null,
    plan: reviewedWeek(today) !== null,
    hasLast,
    failed,
    waits: !failed && p.looked !== true && state !== "empty" && reviewedWeek(today)?.monday === monday,
  };
}

function sentenceOf(p: { which: "this" | "last"; state: WeekView["state"]; hard: boolean; n: number; places: number; checked: number; unread: boolean }): string {
  const last = p.which === "last";
  if (p.unread) return "Couldn't load this week.";
  if (p.hard) return last ? "A hard week. What you did is enough." : "A hard week. Nothing more is asked of it.";
  if (p.state === "empty") return "Nothing here yet. One small thing starts your week.";
  if (p.state === "checks") return `You checked in on ${plural(p.checked, "day")} ${last ? "last" : "this"} week.`;
  if (p.state === "open") return "This week is still open.";
  if (p.n >= 7) return "Something done every day.";
  if (p.n > 0) return `You did something on ${plural(p.n, "day")}${last ? "" : " so far"}.`;
  // A visit, or a walk too short to count for its day: something, on no day of the seven.
  return p.places > 0 ? `You went to ${plural(p.places, "place")} ${last ? "last" : "this"} week.` : `You made a start ${last ? "last" : "this"} week.`;
}

export const HARD_QUESTION_NOTE = "Only if you want to.";
/** The week after the one shown: seen from inside last week, that is this one. */
function questionOf(which: "this" | "last", hard: boolean, littlePractice: boolean): string {
  const next = which === "this" ? "next" : "this";
  if (hard) return `What would make ${next} week a little easier?`;
  return littlePractice ? `What one thing would make practice easier ${next} week?` : "What went well that you want again?";
}
