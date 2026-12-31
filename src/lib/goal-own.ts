/**
 * A goal in the user's own steps, with no model: what they typed becomes a finished plan of one stage, whose steps are
 * practised and then done once for real. Pure and client-importable (scripts/goal-day-check.ts runs it).
 *
 *   ownTrackOf(goal, …)   what a practice of it is: the body's, study, or another skill (the words' own rules)
 *   cleanOwn(raw)         the form read: the goal, its steps, what is done each time, how long and how often
 *   goalAfter(goal, …)    the goal as the step after the typed ones, or null when the last of them is the goal
 *   ownPlanOf(goal)       the plan it is stored as (goal-view.ts StoredPlan), READY from the start
 *   sameOwn(a, b)         the same goal sent twice (a lost reply, a double tap)
 *   ownFormOf(goal)       a goal's plan as the form holds it, to change it
 *   changedOwn(goal, …)   its plan with what the form says now: the steps that are done stay as they were
 */
import { PER_WEEK } from "./goal-day";
import { GOAL_MAX, type GoalView, type OwnPlan, type StoredPlan } from "./goal-view";
import { sizeLexically } from "./life-lexicon";
import { needsPeople, PEOPLE_TITLE } from "./mind-support";

export const OWN_MINUTES = [10, 20, 30, 45, 60] as const;
export const OWN_MINUTES_DEFAULT = 20;
export const OWN_RHYTHMS: readonly { value: OwnPlan["recurrence"]; label: string }[] = [
  { value: "DAILY", label: "Every day" },
  { value: "EVERY:2", label: "Every other day" },
];
export const STEPS_MAX = 12;
export const STEP_MAX = 120;
export const PRACTICE_MAX = 500;
/** Weeks of practice before a step is tried for real: nobody can say how long a step takes, and one can be done early at any time. */
const WEEKS_A_STEP = 2;
const WEEKS_WITH_NO_STEPS = 4;
const TEST_TASK = "Do it once, for real.";

/** Never "other": a goal's practice is always worth something, so what no rule knows is a skill. */
export function ownTrackOf(goal: string, practice: string): OwnPlan["as"] {
  const { category } = sizeLexically(`${goal} ${practice}`);
  return category === "EXERCISE" ? "BODY" : category === "STUDY" ? "STUDY" : "SKILL";
}
/** How often until the user picks: a body needs the day between (goal-day.ts sessionOf). */
export const ownRhythmOf = (goal: string, practice: string): OwnPlan["recurrence"] => (ownTrackOf(goal, practice) === "BODY" ? "EVERY:2" : "DAILY");

export interface OwnGoal {
  goal: string;
  steps: string[];
  practice: string;
  minutes: number;
  recurrence: OwnPlan["recurrence"];
}

const fold = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** "- Run 1 km" and "1. Run 1 km" are the step without its mark; "1 km" keeps its number. */
const stepOf = (line: string): string => fold(line).replace(/^(?:(?:[-*•]|\d{1,2}[.)])\s+)+/, "");

/** A line about wanting to die or self-harm is no goal: it is not saved, planned or sent (mind-support.ts). */
export const GOAL_NEEDS_PEOPLE = `${PEOPLE_TITLE} Nothing is saved or sent. What you typed is still here.`;

const SMALL = new Set(["a", "an", "the", "to", "of"]);
const KM = /^(?:k|kms?|kilomet(?:re|er)s?)$/;
/** The words of a line, in one spelling: small letters, "push-ups" as "pushups", "5km" and "5 kilometres" as "5 km". */
const wordsIn = (line: string): string =>
  line
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/(?<=\p{L})[-‐‑](?=\p{L})/gu, "")
    .replace(/(?<=\p{N})[-‐‑](?=\p{L})/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.,;:!?"'“”()]+|[.,;:!?"'“”()]+$/g, ""))
    .filter((w) => w && !SMALL.has(w))
    .flatMap((w) => /^(\p{N}+(?:[.,]\p{N}+)*)(\p{L}+)$/u.exec(w)?.slice(1) ?? [w])
    .map((w, i, all) => (KM.test(w) && /^\p{N}/u.test(all[i - 1] ?? "") ? "km" : w))
    .join(" ") || line;

const stepsIn = (typed: unknown): string[] => (typeof typed === "string" ? typed.split("\n") : []).map(stepOf).filter(Boolean);
/**
 * The last step is the goal only in the goal's own words: any other word, or one left out, can make it a smaller thing
 * ("a half marathon", "Run 5 km" for "without stopping"), and "goal reached" would be said too soon.
 */
export function goalAfter(goal: unknown, steps: unknown): string | null {
  const [whole, last] = [fold(goal), stepsIn(steps).pop()];
  return !whole || last === undefined || wordsIn(last) === wordsIn(whole) ? null : whole;
}

export function cleanOwn(raw: unknown): { ok: true; value: OwnGoal } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const goal = fold(r.goal);
  const practice = fold(r.practice);
  const typed = stepsIn(r.steps);
  if (needsPeople([goal, ...typed, practice].join("\n"))) return { ok: false, error: GOAL_NEEDS_PEOPLE };
  if (goal.length < 3) return { ok: false, error: "Say what you want to be able to do." };
  if (goal.length > GOAL_MAX) return { ok: false, error: `Keep the goal under ${GOAL_MAX} characters.` };
  const after = goalAfter(r.goal, r.steps);
  const steps = after ? [...typed, after] : typed.length === 1 ? [] : typed;
  if (typed.length > STEPS_MAX) return { ok: false, error: `Keep it to ${STEPS_MAX} steps. You wrote ${typed.length}.` };
  if (typed.some((s) => s.length > STEP_MAX)) return { ok: false, error: `Keep each step under ${STEP_MAX} characters.` };
  if (practice.length > PRACTICE_MAX) return { ok: false, error: `Keep what you do each time under ${PRACTICE_MAX} characters.` };
  const minutes = OWN_MINUTES.find((m) => m === Number(r.minutes)) ?? OWN_MINUTES_DEFAULT;
  const recurrence = OWN_RHYTHMS.find((x) => x.value === r.often)?.value ?? ownRhythmOf(goal, practice);
  return { ok: true, value: { goal, steps, practice, minutes, recurrence } };
}

/**
 * One stage with every step in it, all planned, so nothing is left to ask a model for; no cards and no topics. No `size`:
 * nobody estimated this goal. A step's hours are its weeks at fewer practices than fall in one, so a missed day costs nothing.
 */
export function ownPlanOf(g: OwnGoal): StoredPlan {
  const names = g.steps.length > 0 ? g.steps : [g.goal];
  const weeks = g.steps.length > 0 ? WEEKS_A_STEP : WEEKS_WITH_NO_STEPS;
  const hours = (g.minutes * PER_WEEK[g.recurrence] * weeks) / 60;
  return {
    own: { minutes: g.minutes, recurrence: g.recurrence, as: ownTrackOf(g.goal, g.practice) },
    unplanned: 0,
    stages: [{ name: g.goal, teaches: [], reaches: [], uses: [], hours: hours * names.length }],
    ladders: [
      {
        skipped: [],
        milestones: names.map((name) => ({ name, hours, topics: [], cards: 0, buildsOn: [], practice: { hours, task: g.practice, check: "" }, test: { task: TEST_TASK, pass: "" } })),
      },
    ],
  };
}

const wordsOf = (p: StoredPlan): string => JSON.stringify([p.own?.minutes, p.own?.recurrence, p.ladders?.[0]?.milestones.map((m) => [m.name, m.practice.task])]);
export const sameOwn = (a: StoredPlan, b: StoredPlan): boolean => a.own !== undefined && b.own !== undefined && wordsOf(a) === wordsOf(b);

/** Everything the form holds, as text. */
export type OwnForm = Record<"goal" | "steps" | "practice" | "minutes" | "often", string>;

/** The goal itself is not listed: cleanOwn puts it last again, in the words it has then. Null for a goal that was planned. */
export function ownFormOf(g: Pick<GoalView, "goal" | "own" | "stages">): OwnForm | null {
  const list = g.stages[0]?.milestones ?? [];
  const last = list[list.length - 1];
  if (!g.own || !last) return null;
  const steps = (last.name === g.goal ? list.slice(0, -1) : list).map((m) => m.name).join("\n");
  // The last one's: a step that is done keeps the practice it was done with.
  return { goal: g.goal, steps, practice: last.practice.task, minutes: String(g.own.minutes), often: g.own.recurrence };
}

/** Marks and task keys go by a step's place, so what is done has to stay first, under the same names. */
export function changedOwn(g: Pick<GoalView, "stages">, was: StoredPlan, to: OwnGoal): { ok: true; value: StoredPlan } | { ok: false; error: string } {
  const next = ownPlanOf(to);
  const steps = next.ladders![0].milestones;
  const done = (g.stages[0]?.milestones ?? []).flatMap((m, i) => (m.state === "done" ? [{ i, name: m.name }] : []));
  const moved = done.find((d) => steps[d.i]?.name !== d.name);
  if (moved) return { ok: false, error: `Step ${moved.i + 1} is done, so it stays as step ${moved.i + 1}: “${moved.name}”.` };
  if (steps.length <= done.length) return { ok: false, error: "You have done every one of these steps. Add one that is still to come, or keep the goal as it was." };
  for (const d of done) steps[d.i] = was.ladders![0].milestones[d.i];
  next.stages![0].hours = steps.reduce((n, m) => n + m.hours, 0);
  return { ok: true, value: next };
}
