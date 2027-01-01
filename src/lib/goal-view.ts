/**
 * A goal plan as it is stored and as it is shown (goal-plan.ts makes its content). Pure and client-importable.
 *
 *   StoredPlan, Marks          the two JSON columns
 *   goalViewOf(row, levels)    everything the page draws: stages, milestones with their weeks, what is done, what is next
 *   duesOf(cards, hours, …)    when each new card first comes up: a milestone's cards are spread over its own weeks
 *   usdOf(tokens, at)          what a call cost
 *   fieldNameOf(goal)          the topic its cards are kept under, from the user's words
 *   standingOf(goal)           where it stands, in one line; placeOf its milestone's number
 *   OwnPlan                    a goal written in the user's own steps (goal-own.ts): no model planned it, its parts are
 *                              called steps, and with none written the goal itself is its one step (isOneStep)
 *   MainGoalView, GoalTick     the main goal on the other pages, and what one tick did for it
 */
import { dayKeyOf, type DayKey } from "./life-day";
import type { GoalPays } from "./goal-day";
import type { GoalPay } from "./reward-types";
import { paceOf, timeOf, weeksOf, type GoalFamily, type GoalTheme, type LadderReply, type MilestoneDraft, type Outline, type SizeReply, type StageDraft, type TimeLine } from "./goal-plan";

export const GOALS_PATH = "/library/goals";
export const goalHref = (id: string): string => `${GOALS_PATH}/${id}`;

export const GOAL_MAX = 300;
export const LEVEL_MAX = 600;
export const HOURS_MAX = 80;
export const WEEKS_MAX = 520;
/** Gemini calls a day, all goals together: about five whole plans. */
export const GOAL_CALLS_PER_DAY = 40;
/** Pacing when no hours were given. */
export const HOURS_DEFAULT = 5;
/** A card counts as learned from this level: recalled on at least two separate days. */
export const LEARNED_LEVEL = 3;

export const GOAL_PHASES = ["SIZE", "ASK", "CONFIRM", "STAGES", "OUTLINE", "LADDER", "LINKS", "READY"] as const;
export type GoalPhase = (typeof GOAL_PHASES)[number];
/** The phases a model call moves on; the others wait for the user. */
export const RUNNING: readonly GoalPhase[] = ["SIZE", "STAGES", "OUTLINE", "LADDER", "LINKS"];
export const isRunning = (p: string): boolean => (RUNNING as readonly string[]).includes(p);

/** How a goal of the user's own steps is practised: as long and as often as they said. */
export interface OwnPlan {
  minutes: number;
  recurrence: "DAILY" | "EVERY:2";
  /** What a practice counts as: the body's work, study, or any other skill. */
  as: "BODY" | "STUDY" | "SKILL";
}
export interface StoredPlan {
  /** Only on a goal of the user's own steps, which has no `size`: nobody estimated it. */
  own?: OwnPlan;
  size?: SizeReply;
  stages?: (StageDraft & { hours: number })[];
  unplanned?: number;
  /** One for each stage already planned, in order. */
  ladders?: LadderReply[];
  /** The stage being planned: its outline, then its milestones before they are linked. */
  outline?: Outline;
  draft?: LadderReply;
  /** A refused first try: the second is told why. `step` is a phase or "CARDS:<key>". */
  retry?: { step: string; error: string };
}

export interface Mark {
  /** Ids of the ideas its cards became. */
  cards?: string[];
  addedAt?: string;
  passedAt?: string;
  /** Marked as already known: no cards, no test. */
  skipped?: boolean;
}
export type Marks = Record<string, Mark>;
export const markKey = (stage: number, milestone: number): string => `${stage}.${milestone}`;
export function parseKey(key: unknown): { stage: number; milestone: number } | null {
  const m = typeof key === "string" ? /^(\d{1,2})\.(\d{1,2})$/.exec(key) : null;
  return m ? { stage: Number(m[1]), milestone: Number(m[2]) } : null;
}

export interface GoalRow {
  id: string;
  goal: string;
  level: string;
  hoursPerWeek: number | null;
  weeks: number | null;
  phase: string;
  stage: number;
  plan: unknown;
  marks: unknown;
  fieldName: string | null;
  fieldId: string | null;
  busyUntil: Date | null;
  error: string | null;
  archivedAt: Date | null;
  mainAt: Date | null;
}

const rec = <T>(v: unknown): T => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as T;
export const planOf = (row: { plan: unknown }): StoredPlan => rec<StoredPlan>(row.plan);
export const marksOf = (row: { marks: unknown }): Marks => rec<Marks>(row.marks);

export type MilestoneState = "done" | "now" | "later";
export interface MilestoneView {
  key: string;
  name: string;
  hours: number;
  /** "Week 1 to 3"; null when there is no pace to count by. */
  weeks: string | null;
  topics: { id: string; name: string; hours: number; items: { name: string; fact: string }[]; needs: { topic: string; item: string }[] }[];
  /** The earlier topics it uses, by name. */
  buildsOn: string[];
  practice: MilestoneDraft["practice"];
  test: MilestoneDraft["test"];
  /** Cards it will get, then cards it has (deleted ones drop out). */
  planned: number;
  added: number;
  learned: number;
  hasCards: boolean;
  skipped: boolean;
  state: MilestoneState;
  /** The practices the head start takes off it, and their minutes (goal-day.ts withHead); absent: none. */
  less?: { times: number; minutes: number };
}
/** What was reached before makes this goal a little easier (head-start.ts): 0.04 is 4% more XP for its practice and about 4% fewer practices. */
export interface HeadStart {
  share: number;
  /** "you reached “Speak Spanish”", "you know Music": the strongest first, two at most. */
  why: string[];
  /** The whole practices it takes off: of the steps still to pass, or of the step under way on a MainGoal. Absent before withHead. */
  fewer?: number;
}
export interface StageView {
  name: string;
  hours: number;
  weeks: string | null;
  /** Earlier stages it uses, by number and what it takes from each. */
  uses: { stage: number; what: string }[];
  teaches: string[];
  state: MilestoneState;
  /** Null until this stage's milestones are planned. */
  milestones: MilestoneView[] | null;
}
export interface GoalView {
  id: string;
  goal: string;
  level: string;
  hoursPerWeek: number | null;
  weeks: number | null;
  /** The hours a week it is laid out on: the user's, or fewer when a body has to grow into it (goal-plan.ts paceOf). */
  pace: number | null;
  phase: GoalPhase;
  busy: boolean;
  error: string | null;
  archived: boolean;
  /** The one goal whose practice is on Today (goal-day.ts). */
  main: boolean;
  fieldName: string;
  fieldId: string | null;
  size: SizeReply | null;
  /** The user's own steps; null for a goal that was planned for them. */
  own: OwnPlan | null;
  time: TimeLine | null;
  stages: StageView[];
  unplanned: number;
  /** Which stage is being planned now, or can be planned next; null when neither. */
  planning: number | null;
  nextStage: number | null;
  milestonesDone: number;
  milestonesKnown: number;
  finished: boolean;
  /** Absent: none, or it was not asked for (goal-day.ts withHead). */
  head?: HeadStart;
}

/** A milestone passed today: its place in its stage, and its name. */
export interface PassedToday {
  n: number;
  of: number;
  stage: { n: number; of: number };
  name: string;
}
/** Where the main goal stands, for the pages that show it outside its own page (goal-day-server.ts loadMainGoal; the words: goal-words.ts). */
export interface MainGoal {
  id: string;
  /** In the user's own words. */
  goal: string;
  /** Written in the user's own steps: how long and how often. Absent or null for a planned goal, whose parts are milestones. */
  own?: Pick<OwnPlan, "minutes" | "recurrence"> | null;
  /** standingOf: "Milestone 2 of 3: Hold a dead hang", "Stage 2 of 3 is ready to plan", "Done". */
  standing: string;
  /** The milestone under way: its number and how many its stage has. Null when none is (finished, still being planned, the next stage waits). */
  milestone: { key: string; name: string; n: number; of: number } | null;
  /** The stage it is in, of all of them; a goal with one stage has { n: 1, of: 1 }. */
  stage: { n: number; of: number };
  /** Milestones passed by their test, those marked as already known, and all that are planned so far. */
  passed: number;
  known: number;
  planned: number;
  /** Minutes practised on this milestone, and the minutes it asks for (0: none, so there is no meter to show). */
  practised: number;
  needed: number;
  /** This milestone's cards: added so far, learned of those, and how many it has to add. */
  cards: { added: number; learned: number; planned: number };
  /** The hours are in and the cards learned: the test is what is left. */
  earned: boolean;
  /** The day its practice and its test next stand on Today; null when they do not. */
  practice: DayKey | null;
  test: DayKey | null;
  /** The practice was done today. */
  practisedToday: boolean;
  /** Minutes of one practice. Absent with none under way. */
  each?: number;
  /** Of `practised`, those done today. */
  todayMinutes?: number;
  /** The last one passed today by its test (passedTodayOf); absent: none. */
  passedToday?: PassedToday;
  /** The test is earned and does not stand on Today (its last card was learned in a review), and was not put away by hand: the page syncs after its response. */
  testOwed: boolean;
  /** What passing the milestone under way pays (goal-words.ts payBeforeLine). Absent or null: nothing more, or it is not known. */
  pays?: GoalPays | null;
  /** What trying its test pays today when it is not passed. Absent: nothing, or the test is not due. */
  tryXp?: number;
  /** The names just before and just after the milestone under way, for a short road (components/goals/GoalRoad.tsx). */
  near?: { before: string | null; after: string | null };
  /** Already taken off `needed`; `fewer` is of the milestone under way. */
  head?: HeadStart;
  today: DayKey;
  finished: boolean;
}
/** The main goal, or with none, whether another could be it. A failed read is null in place of this, never "no goals". */
export interface MainGoalView {
  main: MainGoal | null;
  /** Planned, unfinished goals that could be the main one. Counted only with no main goal or a finished one, else 0. */
  ready: number;
  /** There is a goal at all: planned or not, finished or put away. */
  any: boolean;
  /** With no main goal: a finished one stands, so the next one is still to be set. Absent otherwise. */
  reached?: true;
}

/** What a tick of the main goal's own task did for the goal: completeTask's `value.goal` (null for any other task). */
export interface GoalTick {
  id: string;
  goal: string;
  /** A goal of the user's own steps. */
  own?: boolean;
  /** p: a practice of the milestone under way. t: a test. */
  kind: "p" | "t";
  /** Of the milestone under way after the tick: after a passed test, the next one's. */
  practised: number;
  needed: number;
  cardsLeft: number;
  testReady: boolean;
  testDay: DayKey | null;
  today: DayKey;
  /** The test this tick passed, and what comes now; null for a practice. */
  passed: GoalPassed | null;
}
export interface GoalPassed {
  milestone: { n: number; of: number; name: string };
  stage: { n: number; of: number };
  /** The milestone that is under way now, its practice's first day, and its cards: how many it has to add, and whether they are in. */
  next: { name: string; practice: DayKey | null; cards: number; added: boolean } | null;
  /** The stage is done and the next one waits to be planned: its number. */
  planStage: number | null;
  finished: boolean;
  /** What passing it paid; null when it was paid before, or could not be. */
  pay: GoalPay | null;
}

/** "20 min every day". */
export const rhythmWords = (s: Pick<OwnPlan, "minutes" | "recurrence">): string => `${s.minutes} min ${s.recurrence === "DAILY" ? "every day" : "every other day"}`;
/** A goal of the user's own with no steps written: "Step 1 of 1" and its name again would say nothing, so its rhythm is said. */
export const isOneStep = (g: { own?: unknown; milestonesKnown: number }): boolean => Boolean(g.own) && g.milestonesKnown === 1;

/** "Milestone 2 of 6: Sustain a steady pace", "Step 2 of 3: Run 3 km", "20 min every day". */
export function standingOf(g: GoalView): string {
  if (g.archived) return "Put away";
  if (g.finished) return "Done";
  if (isRunning(g.phase)) return g.error ? "Stopped while planning" : g.busy || g.size ? "Being planned" : "Open it to add its steps";
  if (g.phase === "ASK") return "Needs an answer from you";
  if (g.phase === "CONFIRM") return "Check the outline to start";
  if (g.nextStage !== null) return `Stage ${g.nextStage + 1} of ${g.stages.length} is ready to plan`;
  const at = placeOf(g);
  if (g.own && at) return isOneStep(g) ? rhythmWords(g.own) : `Step ${at.n} of ${at.of}: ${at.m.name}`;
  return at ? `${g.stages.length > 1 ? `Stage ${at.stage.n} of ${g.stages.length}, milestone` : "Milestone"} ${at.n} of ${at.of}: ${at.m.name}` : "";
}

/** Where a milestone stands: its number and how many its stage has. No key: the one under way. */
export function placeOf(g: Pick<GoalView, "stages">, key?: string): { m: MilestoneView; n: number; of: number; stage: { n: number; of: number } } | null {
  for (const [s, st] of g.stages.entries()) {
    const list = st.milestones ?? [];
    const i = list.findIndex((m) => (key === undefined ? m.state === "now" : m.key === key));
    if (i >= 0) return { m: list[i], n: i + 1, of: list.length, stage: { n: s + 1, of: g.stages.length } };
  }
  return null;
}

/** The last milestone passed on `today` by its test, for the day's end; one marked as already known is none. */
export function passedTodayOf(g: Pick<GoalView, "stages">, marks: Marks, today: DayKey): PassedToday | null {
  const [last] = Object.entries(marks)
    .filter(([, m]) => m.passedAt !== undefined && !m.skipped && dayKeyOf(new Date(m.passedAt)) === today)
    .sort(([, a], [, b]) => b.passedAt!.localeCompare(a.passedAt!));
  const at = last && placeOf(g, last[0]);
  return at ? { n: at.n, of: at.of, stage: at.stage, name: at.m.name } : null;
}

/** A goal that can be the main one: planned, not finished, not put away. */
export const isReady = (g: Pick<GoalView, "phase" | "finished" | "archived">): boolean => g.phase === "READY" && !g.finished && !g.archived;

const weekSpan = (from: number, to: number, hoursPerWeek: number | null): string | null => {
  if (!hoursPerWeek) return null;
  const { first: a, last: b } = weeksOf(from, to, hoursPerWeek);
  return a === b ? `Week ${a}` : `Week ${a} to ${b}`;
};

/** `levels`: the level of each idea the goal's cards became; an idea that is gone has none. */
export function goalViewOf(row: GoalRow, levels: ReadonlyMap<string, number>, now: Date): GoalView {
  const plan = planOf(row);
  const marks = marksOf(row);
  const pace = plan.size ? paceOf(plan.size, row.hoursPerWeek) : row.hoursPerWeek;
  const ladders = plan.ladders ?? [];
  const nameOf = new Map(ladders.flatMap((l) => l.milestones.flatMap((m) => m.topics.map((t) => [t.id, t.name] as const))));
  const doneAt = (s: number, m: number): boolean => marks[markKey(s, m)]?.passedAt !== undefined;
  let started = 0;
  let open = true;
  let done = 0;
  const stages: StageView[] = (plan.stages ?? []).map((st, s) => {
    const from = started;
    let at = started;
    started += st.hours;
    const ladder = ladders[s];
    const milestones = ladder
      ? ladder.milestones.map((m, k): MilestoneView => {
          const mark = marks[markKey(s, k)] ?? {};
          const passed = doneAt(s, k);
          const state: MilestoneState = passed ? "done" : open ? "now" : "later";
          if (passed) done++;
          else open = false;
          const kept = (mark.cards ?? []).filter((id) => levels.has(id));
          const start = at;
          at += m.hours;
          return {
            key: markKey(s, k),
            name: m.name,
            hours: m.hours,
            weeks: weekSpan(start, at, pace),
            topics: m.topics.map((t) => ({
              id: t.id,
              name: t.name,
              hours: t.hours,
              items: t.items.map((x, i) => ({ name: x, fact: t.facts[i] ?? "" })),
              needs: t.needs.map((n) => ({ topic: nameOf.get(n.id) ?? n.id, item: n.item })),
            })),
            buildsOn: m.buildsOn.map((id) => nameOf.get(id) ?? id),
            practice: m.practice,
            test: m.test,
            planned: m.cards,
            added: kept.length,
            learned: kept.filter((id) => (levels.get(id) ?? 0) >= LEARNED_LEVEL).length,
            hasCards: kept.length > 0,
            skipped: mark.skipped === true,
            state,
          };
        })
      : null;
    const all = milestones !== null && milestones.every((m) => m.state === "done");
    const state: MilestoneState = all ? "done" : milestones?.some((m) => m.state === "now") || (milestones === null && open) ? "now" : "later";
    if (!all) open = false;
    return { name: st.name, hours: st.hours, weeks: weekSpan(from, started, pace), uses: st.uses.map((u) => ({ stage: u.stage + 1, what: u.what })), teaches: st.teaches, state, milestones };
  });
  const phase = GOAL_PHASES.find((p) => p === row.phase) ?? "SIZE";
  const planning = phase === "OUTLINE" || phase === "LADDER" || phase === "LINKS" ? row.stage : null;
  const next = stages.findIndex((s) => s.milestones === null);
  return {
    id: row.id,
    goal: row.goal,
    level: row.level,
    hoursPerWeek: row.hoursPerWeek,
    weeks: row.weeks,
    pace,
    phase,
    busy: row.busyUntil !== null && row.busyUntil.getTime() > now.getTime(),
    error: row.error,
    archived: row.archivedAt !== null,
    main: row.mainAt != null && row.archivedAt === null,
    fieldName: row.fieldName ?? fieldNameOf(row.goal),
    fieldId: row.fieldId,
    size: plan.size ?? null,
    own: plan.own ?? null,
    time: plan.size?.status === "OK" ? timeOf(plan.size.sizeHours, pace, row.weeks) : null,
    stages,
    unplanned: plan.unplanned ?? 0,
    planning,
    nextStage: phase === "READY" && next > 0 && stages[next].state === "now" ? next : null,
    milestonesDone: done,
    milestonesKnown: stages.reduce((a, s) => a + (s.milestones?.length ?? 0), 0),
    finished: phase === "READY" && stages.length > 0 && stages.every((s) => s.state === "done"),
  };
}

/** The first due day of each of `cards` new cards, in days from today: even over the milestone's own weeks, never under 3 a day. */
export function duesOf(cards: number, milestoneHours: number, hoursPerWeek: number | null): number[] {
  const days = Math.max(1, Math.round((milestoneHours / (hoursPerWeek && hoursPerWeek > 0 ? hoursPerWeek : HOURS_DEFAULT)) * 7));
  // The last fifth of the time is for recall and the test, not for new cards.
  const perDay = Math.max(3, cards / Math.max(1, Math.floor(days * 0.8)));
  return Array.from({ length: Math.max(0, cards) }, (_, i) => Math.floor(i / perDay + 1e-9));
}
/** "about 3 new a day". */
export function paceWords(cards: number, milestoneHours: number, hoursPerWeek: number | null): string {
  const dues = duesOf(cards, milestoneHours, hoursPerWeek);
  return `about ${Math.max(1, Math.round(cards / ((dues[dues.length - 1] ?? 0) + 1)))} new a day`;
}

/** gemini-3.8-flash, US$ a million tokens; the listed price doubles on 1 January 2027. */
export function usdOf(tokensIn: number, tokensOut: number, at: Date): number {
  const x = at.getTime() >= Date.UTC(2027, 0, 1) ? 2 : 1;
  return ((tokensIn * 0.75 + tokensOut * 3.75) * x) / 1e6;
}

const OPENING = /^(please\s+)?((i\s+(want|would like|need|wish)\s+to|i'd like to|my goal is to|how to|to)\s+)?((learn|study|master|understand|know|become|be|get|be able to|speak|play|do)\s+)?((how\s+)?to\s+)?((be|become|speak|play|do|make|understand|know|master)\s+)?((a|an|the|my|about)\s+)?/i;
export function fieldNameOf(goal: string): string {
  const line = goal.replace(/\s+/g, " ").trim();
  const rest = line.replace(OPENING, "").split(/[.,;:(]|\s(?:so that|so i|in order|by the|within|without|before)\s/i)[0].trim() || line;
  let out = "";
  for (const w of rest.split(" ")) {
    if (out && `${out} ${w}`.length > 36) break;
    out = out ? `${out} ${w}` : w.slice(0, 36);
  }
  out = out.replace(/\s+(and|or|of|in|on|to|the|a|an|for|with|from|at)$/i, "");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

const FAMILY_WORDS: Record<Exclude<GoalFamily, "LANGUAGE">, string> = { KNOW: "Knowledge", PERFORM: "Something you do live", BUILD: "Something you make" };
/** "Sport and games · Something you do live". */
export const kindLine = (s: { theme: GoalTheme; family: GoalFamily }): string => s.family === "LANGUAGE" ? s.theme : `${s.theme} · ${FAMILY_WORDS[s.family]}`;

/** What the page says while a step runs. */
export const STEP_WORDS: Record<GoalPhase, string> = {
  SIZE: "Sizing up the goal",
  ASK: "",
  CONFIRM: "",
  STAGES: "Naming the stages",
  OUTLINE: "Walking through the task to find its topics",
  LADDER: "Building the milestones",
  LINKS: "Checking what each topic needs first",
  READY: "",
};

export function cleanInput(raw: unknown): { ok: true; value: { goal: string; level: string; hoursPerWeek: number | null; weeks: number | null } } | { ok: false; error: string } {
  const r = rec<Record<string, unknown>>(raw);
  const line = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const whole = (v: unknown, max: number): number | null | undefined => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= max ? n : undefined;
  };
  const goal = line(r.goal);
  const level = line(r.level);
  const hoursPerWeek = whole(r.hoursPerWeek, HOURS_MAX);
  const weeks = whole(r.weeks, WEEKS_MAX);
  if (goal.length < 3) return { ok: false, error: "Say what you want to learn or be able to do." };
  if (goal.length > GOAL_MAX) return { ok: false, error: `Keep the goal under ${GOAL_MAX} characters.` };
  if (level.length > LEVEL_MAX) return { ok: false, error: `Keep what you know under ${LEVEL_MAX} characters.` };
  if (hoursPerWeek === undefined) return { ok: false, error: `Hours a week is a whole number from 1 to ${HOURS_MAX}.` };
  if (weeks === undefined) return { ok: false, error: `Weeks is a whole number from 1 to ${WEEKS_MAX}.` };
  return { ok: true, value: { goal, level, hoursPerWeek, weeks } };
}
