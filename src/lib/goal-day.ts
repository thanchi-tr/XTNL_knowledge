/**
 * The main goal in the day: which tasks of a goal plan stand on Today. Pure and client-importable
 * (goal-day-server.ts writes them, scripts/goal-day-check.ts runs these rules).
 *
 *   sessionOf(…)        how long one practice is and how often: its hours spread over the milestone's own weeks, or what
 *                       the user said, for a goal of their own steps (goal-own.ts)
 *   wantedOf(…)         the tasks a goal wants on Today now: the practice, then its test too once it is earned
 *   milestoneTasks(…)   what any milestone's practice and test are as tasks; rhythmStart(…) when a changed rhythm begins
 *   goalTaskKey(…)      the task's captureKey, 'gl:<goal>:<stage>-<milestone>:<p|t|n>'; goalTaskOf(key) reads it back
 *   practiceMinutesOf(…) the minutes one tick of a practice counts as, on every page that adds them up
 *   payAfter(…)         the minutes of practice after which passing a milestone pays (goal-pay.ts); lastOf(…) it is the goal's last
 *   notYetDay(…)        the day a test comes back that was tried and not passed
 *   practiceNow(…)      a practice written week by week, cut to the week you are in: one that was practised, not only waited for
 */
import { HOURS_DEFAULT, rhythmWords, type GoalView, type HeadStart, type MilestoneView, type OwnPlan } from "./goal-view";
import { isBody, type GoalFamily } from "./goal-plan";
import { addDays, daysBetween, type DayKey } from "./life-day";
import type { Track } from "./life-types";
import { yearTaskOf } from "./year-goal";

/** p: the practice, done again and again. t: the milestone's test. n: the next stage waits to be planned. */
export type GoalTaskKind = "p" | "t" | "n";
export interface GoalTaskRef {
  goalId: string;
  /** The milestone, as goal-view markKey writes it ("0.2"); for "n" the stage, with milestone 0. */
  milestone: string;
  kind: GoalTaskKind;
}
export const GOAL_TASK_PREFIX = "gl:";
export const goalTaskKey = (goalId: string, milestone: string, kind: GoalTaskKind): string => `${GOAL_TASK_PREFIX}${goalId}:${milestone.replace(".", "-")}:${kind}`;
export function goalTaskOf(captureKey: string | null | undefined): GoalTaskRef | null {
  const m = typeof captureKey === "string" ? /^gl:([A-Za-z0-9_]{1,40}):(\d{1,2})-(\d{1,2}):([ptn])$/.exec(captureKey) : null;
  return m ? { goalId: m[1], milestone: `${m[2]}.${m[3]}`, kind: m[4] as GoalTaskKind } : null;
}
/** A task of a goal of either kind, the year's ("yg:", year-goal.ts) too: whose it is, and whether it is practice (not a test, a proof or planning). */
export function goalWorkOf(captureKey: string | null | undefined): { goalId: string; practice: boolean } | null {
  const year = yearTaskOf(captureKey);
  if (year) return { goalId: year.goalId, practice: year.kind === "step" };
  const ref = goalTaskOf(captureKey);
  return ref && { goalId: ref.goalId, practice: ref.kind === "p" };
}
/** Any goal's own task: made by the app, so never sized or renamed by it. */
export const isGoalTaskKey = (captureKey: string | null | undefined): boolean => goalWorkOf(captureKey) !== null;

/** One practice is never shorter or longer than this, in minutes. */
export const SESSION_MIN = 10;
export const SESSION_MAX = 60;
export const TEST_MINUTES = 30;
/** The small version of a practice, for a hard day: it counts as this many minutes, whatever the tick recorded. */
export const MIN_PRACTICE = 5;
const PLAN_MINUTES = 5;

export interface Session {
  minutes: number;
  recurrence: "DAILY" | "EVERY:2";
}
/** Only what it reads: a goal with no `own` was planned. */
type Priced = Pick<GoalView, "size"> & { own?: OwnPlan | null };
/** A practice every day, so it becomes a habit; every other day when it is the body's, which needs the rest. */
export function sessionOf(goal: Priced & Pick<GoalView, "pace">, m: Pick<MilestoneView, "hours" | "practice">): Session {
  if (goal.own) return { minutes: goal.own.minutes, recurrence: goal.own.recurrence };
  const body = goal.size !== null && isBody(goal.size);
  const pace = goal.pace && goal.pace > 0 ? goal.pace : HOURS_DEFAULT;
  const days = Math.max(1, (m.hours / pace) * 7) / (body ? 2 : 1);
  const minutes = Math.round((m.practice.hours * 60) / days / 5) * 5;
  return { minutes: Math.min(SESSION_MAX, Math.max(SESSION_MIN, minutes)), recurrence: body ? "EVERY:2" : "DAILY" };
}
/** "20 min every day". */
export const sessionWords = (s: Session): string => rhythmWords(s);

/**
 * The minutes one done tick of a practice counts as. The small version is always MIN_PRACTICE: the price of a tick is
 * never under half its estimate, so what it recorded says more than was done. No minutes recorded: its estimate.
 */
export const practiceMinutesOf = (t: { status: string; minutes: number | null; estMinutes: number }): number => (t.status === "DONE_MVV" ? MIN_PRACTICE : t.minutes !== null && t.minutes > 0 ? t.minutes : t.estMinutes);

/** The minutes of practice a milestone asks for, less the head start. */
export const practiceMinutes = (m: Pick<MilestoneView, "practice" | "less">): number => Math.ceil(m.practice.hours * 60 - 1e-9) - (m.less?.minutes ?? 0);
/** `most` whole practices over steps of `times` each: one a step from the first on, then round again. Each step keeps one. */
function spread(times: readonly number[], most: number): number[] {
  const off = times.map(() => 0);
  let left = most;
  for (let gave = true; left > 0 && gave; ) {
    gave = false;
    for (let i = 0; i < times.length && left > 0; i++) {
      if (off[i] >= times[i] - 1) continue;
      off[i]++;
      left--;
      gave = true;
    }
  }
  return off;
}
/**
 * The goal with its head start. Practice comes in whole times, so a few percent off the minutes of each step would save
 * none of them: the share is of all the practices of a stage, rounded to whole ones and given to its steps from the first
 * on. So a larger share never makes a step longer, and a stage planned later changes nothing before it. A small share of a
 * short goal rounds to none, and then only the XP says it: a weakly related topic must not save as much as a close one. How
 * long a practice is, and the test, stay.
 */
export function withHead(g: GoalView, head: HeadStart | null | undefined): GoalView {
  if (!head) return g;
  let fewer = 0;
  const stages = g.stages.map((s) => {
    const steps = s.milestones ?? [];
    const times = steps.map((m) => (m.skipped ? 0 : Math.ceil(practiceMinutes({ practice: m.practice }) / sessionOf(g, m).minutes)));
    const off = spread(times, Math.round(head.share * times.reduce((n, x) => n + x, 0) + 1e-9));
    return {
      ...s,
      milestones:
        s.milestones?.map((m, i) => {
          if (off[i] === 0) return m;
          if (m.state !== "done") fewer += off[i];
          return { ...m, less: { times: off[i], minutes: off[i] * sessionOf(g, m).minutes } };
        }) ?? null,
    };
  });
  return { ...g, head: { ...head, fewer }, stages };
}

/** The hours are in, and every card it has is learned: nothing is left but the test. */
export function testEarned(m: Pick<MilestoneView, "practice" | "less" | "added" | "learned">, practised: number): boolean {
  return practised >= practiceMinutes(m) && m.learned >= m.added;
}

/** A milestone passed with less than an hour of practice, or less than half of what it asks, pays nothing extra. */
const PAY_MIN = 60;
export const payAfter = (asked: number): number => Math.max(Math.ceil(asked / 2), Math.min(PAY_MIN, asked));

/** Every other milestone is done and no stage waits to be planned: passing this one finishes the goal. */
export const lastOf = (g: Pick<GoalView, "stages">, key: string): boolean => g.stages.length > 0 && g.stages.every((s) => s.milestones !== null && s.milestones.every((m) => m.key === key || m.state === "done"));

/** What passing the milestone under way pays, as its page says beforehand. */
export interface GoalPays {
  xp: number;
  /** 0 when two were already paid in MP this month. */
  mp: number;
  /** The practice it still waits for, in minutes; 0 once enough is in. */
  after: number;
}

export interface GoalTask {
  key: string;
  kind: GoalTaskKind;
  title: string;
  note: string;
  minutes: number;
  recurrence: Session["recurrence"] | null;
  track: Track;
  /** The words it is shared out among the attributes as, and priced as unless `priceAs` says: a milestone's name would be read as a chore or an art. */
  sizeAs: string;
  /** The same time pays the same for every goal that is not the body's, which has its own price. */
  priceAs?: string;
}
/** When a test you did not pass comes back: in three days, in four when it is the body's, which needs the rest. */
export const notYetDay = (t: { track: string }, today: DayKey): DayKey => addDays(today, t.track === "BODY" ? 4 : 3);

const SIZE_AS: Record<GoalFamily, string> = { KNOW: "study", LANGUAGE: "practise a language", PERFORM: "practise a skill", BUILD: "practise a skill" };
const OWN_AS: Record<OwnPlan["as"], string> = { BODY: "workout", STUDY: "study", SKILL: "practise a skill" };
const sizeAsOf = (g: Priced): string => (g.own ? OWN_AS[g.own.as] : g.size ? (isBody(g.size) ? "workout" : SIZE_AS[g.size.family]) : "study");
const isBodys = (g: Priced): boolean => (g.own ? g.own.as === "BODY" : g.size !== null && isBody(g.size));
export const trackOf = (g: Priced): Track => (isBodys(g) ? "BODY" : "CRAFT");
const PRICE_AS = "study";
const lines = (...parts: string[]): string => parts.filter(Boolean).join("\n");

export const milestoneNow = (g: Pick<GoalView, "stages">): MilestoneView | null => g.stages.flatMap((s) => s.milestones ?? []).find((m) => m.state === "now") ?? null;

/** What a milestone's practice and its test are as tasks. */
export function milestoneTasks(g: GoalView, m: MilestoneView): { practice: GoalTask; test: GoalTask } {
  const as = { track: trackOf(g), sizeAs: sizeAsOf(g), ...(isBodys(g) ? {} : { priceAs: PRICE_AS }) };
  return {
    practice: { key: goalTaskKey(g.id, m.key, "p"), kind: "p", title: `Practise: ${m.name}`, note: lines(m.practice.task, m.practice.check && `Right when: ${m.practice.check}`), ...as, ...sessionOf(g, m) },
    test: { key: goalTaskKey(g.id, m.key, "t"), kind: "t", title: `Pass the test: ${m.name}`, note: lines(m.test.task, m.test.pass && `Passed: ${m.test.pass}`), minutes: TEST_MINUTES, recurrence: null, ...as },
  };
}

/** `practised`: the minutes recorded on the current milestone's practice. A goal still being planned, put away or done wants nothing. */
export function wantedOf(g: GoalView, practised: number): GoalTask[] {
  if (g.archived || g.finished || g.phase !== "READY") return [];
  if (g.nextStage !== null) {
    const n = g.nextStage + 1;
    return [{ key: goalTaskKey(g.id, `${g.nextStage}.0`, "n"), kind: "n", title: `Plan stage ${n}: ${g.stages[g.nextStage].name}`, note: `Stage ${n - 1} is done. Open the goal and tap Plan stage ${n}.`, minutes: PLAN_MINUTES, recurrence: null, track: trackOf(g), sizeAs: sizeAsOf(g) }];
  }
  const m = milestoneNow(g);
  if (!m) return [];
  const { practice, test } = milestoneTasks(g, m);
  return testEarned(m, practised) ? [practice, test] : [practice];
}

/**
 * The first day of a practice whose rhythm changes. Every day: from today, or the days it rested would read as missed.
 * Every other day: the days already kept stay kept, and today is one of its days.
 */
export function rhythmStart(to: Session["recurrence"], start: DayKey, today: DayKey): DayKey {
  if (start >= today) return start;
  return to === "DAILY" ? today : addDays(start, daysBetween(start, today) % 2);
}

/** The practices that make a week, by how often it is asked for: fewer than fall in one, so a missed day costs nothing. */
export const PER_WEEK: Record<string, number> = { DAILY: 5, "EVERY:2": 3 };

/** What was practised so far. `days` absent (it was not read) or a rhythm of the user's own: the weeks go by the calendar. */
export interface Practised {
  /** Days it was done before today (BoardTemplate.practiceDays). */
  days: number | undefined;
  recurrence: string | null;
  /** Done today already: the line about what is left is not said. */
  doneToday?: boolean;
}

/**
 * "Week 1: … Week 2 to 3: … Right when: …" on the day it is done: only the week you are in. A week is over when seven
 * days have passed since the practice started and enough of them were practised, so a gap never makes the next one harder.
 * What follows the last week's own sentence ("Progress only when…") holds in every week and always shows. Any other note
 * is kept whole.
 */
export function practiceNow(note: string, startDay: DayKey, today: DayKey, done?: Practised): string {
  const [task, ...rest] = note.split("\n");
  const parts = task.split(/\s+(?=Week \d+[^.:]{0,24}:)/);
  const weeks = parts.flatMap((p) => {
    const m = /^Week (\d+)(?:\s*(?:to|and|-|–)\s*(\d+))?[^.:]{0,24}:/.exec(p);
    return m ? [{ from: Number(m[1]), text: p }] : [];
  });
  if (weeks.length < 2) return note;
  const passed = Math.floor(Math.max(0, daysBetween(startDay, today)) / 7);
  const per = done?.days === undefined ? undefined : PER_WEEK[done.recurrence ?? ""];
  const on = per === undefined ? passed : Math.min(passed, Math.floor(done!.days! / per));
  const at = weeks[0].from + on;
  const last = weeks[weeks.length - 1];
  const [, dose, always] = /^(.*?[.!?])\s+(?=[A-Z])(.*)$/.exec(last.text) ?? [null, last.text, ""];
  const here = weeks.filter((w) => w.from <= at).pop() ?? weeks[0];
  const left = per !== undefined && on < passed && here !== last && !done!.doneToday ? per * (on + 1) - done!.days! : 0;
  const held = left > 0 ? `You are on week ${at}. It moves on after ${left} more ${left === 1 ? "session" : "sessions"}.` : "";
  return lines(...parts.filter((p) => !weeks.some((w) => w.text === p)), here === last ? dose : here.text, always, ...rest, held);
}

/** What the goal's page says about its place in the day. */
export interface GoalDay {
  /** Minutes practised on the current milestone. */
  practised: number;
  /** Null when no milestone is under way. */
  session: Session | null;
  /** The day its practice next stands on Today (this day or a later one); null when it is not in the day. */
  practice: DayKey | null;
  /** The same for its test. */
  test: DayKey | null;
  /** The test is earned but not on Today yet. */
  testOwed: boolean;
  /** Null when passing it pays nothing more: it was paid before, or it could not be read. */
  pays: GoalPays | null;
  /** What trying its test pays today when it is not passed (goal-pay.ts tryXpOf). Absent: nothing, or the test is not due. */
  tryXp?: number;
  /** It was paid before (goal-pay.ts paidBefore), so passing it again pays nothing. */
  paidBefore?: true;
  today: DayKey;
}

/** "is on Today" · "comes tomorrow" · "comes on Friday" · "comes on 14 January". */
export function comesWords(day: DayKey, today: DayKey): string {
  const n = daysBetween(today, day);
  if (n <= 0) return "is on Today";
  if (n === 1) return "comes tomorrow";
  return `comes on ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...(n < 7 ? { weekday: "long" } : { day: "numeric", month: "long" }) }).format(new Date(`${day}T00:00:00Z`))}`;
}
