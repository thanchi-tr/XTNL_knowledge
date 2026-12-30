/**
 * The main goal in the day: which tasks of a goal plan stand on Today. Pure and client-importable
 * (goal-day-server.ts writes them, scripts/goal-day-check.ts runs these rules).
 *
 *   sessionOf(…)        how long one practice is and how often: its hours spread over the milestone's own weeks
 *   wantedOf(…)         the tasks a goal wants on Today now: the practice, then its test too once it is earned
 *   goalTaskKey(…)      the task's captureKey, 'gl:<goal>:<stage>-<milestone>:<p|t|n>'; goalTaskOf(key) reads it back
 *   practiceNow(…)      a practice written week by week, cut to the week you are in
 */
import { HOURS_DEFAULT, type GoalView, type MilestoneView } from "./goal-view";
import { isBody, type GoalFamily } from "./goal-plan";
import { daysBetween, type DayKey } from "./life-day";
import type { Track } from "./life-types";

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
export const isGoalTaskKey = (captureKey: string | null | undefined): boolean => goalTaskOf(captureKey) !== null;

/** One practice is never shorter or longer than this, in minutes. */
export const SESSION_MIN = 10;
export const SESSION_MAX = 60;
export const TEST_MINUTES = 30;
const PLAN_MINUTES = 5;

export interface Session {
  minutes: number;
  recurrence: "DAILY" | "EVERY:2";
}
/** A practice every day, so it becomes a habit; every other day when it is the body's, which needs the rest. */
export function sessionOf(goal: Pick<GoalView, "pace" | "size">, m: Pick<MilestoneView, "hours" | "practice">): Session {
  const body = goal.size !== null && isBody(goal.size);
  const pace = goal.pace && goal.pace > 0 ? goal.pace : HOURS_DEFAULT;
  const days = Math.max(1, (m.hours / pace) * 7) / (body ? 2 : 1);
  const minutes = Math.round((m.practice.hours * 60) / days / 5) * 5;
  return { minutes: Math.min(SESSION_MAX, Math.max(SESSION_MIN, minutes)), recurrence: body ? "EVERY:2" : "DAILY" };
}
/** "20 min every day". */
export const sessionWords = (s: Session): string => `${s.minutes} min ${s.recurrence === "DAILY" ? "every day" : "every other day"}`;

/** The hours are in, and every card it has is learned: nothing is left but the test. */
export function testEarned(m: Pick<MilestoneView, "practice" | "added" | "learned">, practised: number): boolean {
  return practised >= m.practice.hours * 60 && m.learned >= m.added;
}

export interface GoalTask {
  key: string;
  kind: GoalTaskKind;
  title: string;
  note: string;
  minutes: number;
  recurrence: Session["recurrence"] | null;
  track: Track;
  /** The words it is priced and shared out among the attributes as: a milestone's name would be read as a chore or an art. */
  sizeAs: string;
}
const SIZE_AS: Record<GoalFamily, string> = { KNOW: "study", LANGUAGE: "practise a language", PERFORM: "practise a skill", BUILD: "practise a skill" };
const sizeAsOf = (g: Pick<GoalView, "size">): string => (g.size ? (isBody(g.size) ? "workout" : SIZE_AS[g.size.family]) : "study");
const trackOf = (g: Pick<GoalView, "size">): Track => (g.size && isBody(g.size) ? "BODY" : "CRAFT");
const lines = (...parts: string[]): string => parts.filter(Boolean).join("\n");

export const milestoneNow = (g: Pick<GoalView, "stages">): MilestoneView | null => g.stages.flatMap((s) => s.milestones ?? []).find((m) => m.state === "now") ?? null;

/** `practised`: the minutes recorded on the current milestone's practice. A goal still being planned, put away or done wants nothing. */
export function wantedOf(g: GoalView, practised: number): GoalTask[] {
  if (g.archived || g.finished || g.phase !== "READY") return [];
  const as = { track: trackOf(g), sizeAs: sizeAsOf(g) };
  if (g.nextStage !== null) {
    const n = g.nextStage + 1;
    return [{ key: goalTaskKey(g.id, `${g.nextStage}.0`, "n"), kind: "n", title: `Plan stage ${n}: ${g.stages[g.nextStage].name}`, note: `Stage ${n - 1} is done. Open the goal and tap Plan stage ${n}.`, minutes: PLAN_MINUTES, recurrence: null, ...as }];
  }
  const m = milestoneNow(g);
  if (!m) return [];
  const out: GoalTask[] = [
    { key: goalTaskKey(g.id, m.key, "p"), kind: "p", title: `Practise: ${m.name}`, note: lines(m.practice.task, m.practice.check && `Right when: ${m.practice.check}`), ...as, ...sessionOf(g, m) },
  ];
  if (testEarned(m, practised)) {
    out.push({ key: goalTaskKey(g.id, m.key, "t"), kind: "t", title: `Pass the test: ${m.name}`, note: lines(m.test.task, m.test.pass && `Passed: ${m.test.pass}`), minutes: TEST_MINUTES, recurrence: null, ...as });
  }
  return out;
}

/**
 * "Week 1: … Week 2 to 3: … Right when: …" on the day it is done: only the week that has come, counted from the day the
 * practice started. What follows the last week's own sentence ("Progress only when…") holds in every week and always
 * shows. Any other note is kept whole.
 */
export function practiceNow(note: string, startDay: DayKey, today: DayKey): string {
  const [task, ...rest] = note.split("\n");
  const parts = task.split(/\s+(?=Week \d+[^.:]{0,24}:)/);
  const weeks = parts.flatMap((p) => {
    const m = /^Week (\d+)(?:\s*(?:to|and|-|–)\s*(\d+))?[^.:]{0,24}:/.exec(p);
    return m ? [{ from: Number(m[1]), text: p }] : [];
  });
  if (weeks.length < 2) return note;
  const at = weeks[0].from + Math.floor(Math.max(0, daysBetween(startDay, today)) / 7);
  const last = weeks[weeks.length - 1];
  const [, dose, always] = /^(.*?[.!?])\s+(?=[A-Z])(.*)$/.exec(last.text) ?? [null, last.text, ""];
  const here = weeks.filter((w) => w.from <= at).pop() ?? weeks[0];
  return lines(...parts.filter((p) => !weeks.some((w) => w.text === p)), here === last ? dose : here.text, always, ...rest);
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
  today: DayKey;
}

/** "is on Today" · "comes tomorrow" · "comes on Friday" · "comes on 14 January". */
export function comesWords(day: DayKey, today: DayKey): string {
  const n = daysBetween(today, day);
  if (n <= 0) return "is on Today";
  if (n === 1) return "comes tomorrow";
  return `comes on ${new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...(n < 7 ? { weekday: "long" } : { day: "numeric", month: "long" }) }).format(new Date(`${day}T00:00:00Z`))}`;
}
