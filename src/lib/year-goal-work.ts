/**
 * Gemini's work for the year's goals: what is due next for a goal, who is doing it, what it may cost, and saving it.
 *
 *   nextWork(…)      the one piece that is due now, from what is stored: nobody asks for it, and nothing is asked for twice
 *   advanceGoal(…)   does pieces until none is due, the time is up or a limit is reached. Any number may run at once (a page,
 *                    both nightly runs): a piece has one holder (YearWork.lease), and a save that lost its hold, or whose
 *                    goal the user changed meanwhile (rev), saves nothing
 *
 * Every call is written down at the most it could cost before it is sent (YearCall): the limits hold however many run.
 * Nothing here decides a day or puts anything on it: year-goal-day.ts does, and it never waits for this.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { invalidate } from "./cache";
import { geminiClientOrNull } from "./gemini";
import { readCards, retryNote, type CardDraft, type Read } from "./goal-plan";
import { settleCards, writeCards, type NewIdea } from "./goal-plan-server";
import { recalculateLeveling } from "./leveling";
import { addDays, dayStartOf, daysBetween, todayKey, type DayKey } from "./life-day";
import { loadModifiers } from "./skill-effects";
import * as Y from "./year-goal";
import * as P from "./year-goal-plan";
import { askYear, FIRST_SEED, type YearReply } from "./year-goal-model";
import { servedOn } from "./year-goal-line";
import { roadFor, roadOf } from "./year-goal-size";
import { aimAhead, besideOf, answersOf, askedOf, trainedOf, bodyLoads, lookOf, startOf, timeIn, yearOf, draftsOf, frameOf, fullOf, inputOf, monthAim, pacedOf, pastMonth, pastStep, periodRow, quartersOf, spanOf, stepOf, triedOf, type GoalRow, type MonthPlan, type MonthRow, type StepRow } from "./year-goal-view";

// ── Limits ──────────────────────────────────────────────────────────────────

export const YEAR_LIMITS = { callsADay: 60, usdADay: 1.2, usdAYear: 12, /** Daily steps stop here, so quarters, months and cards still come. */ stepsUsdAYear: 9 } as const;
const USD_IN = 1.5;
const USD_OUT = 7.5;
export const usdOf = (tokensIn: number, tokensOut: number): number => (tokensIn * USD_IN + tokensOut * USD_OUT) / 1e6;
/** Three characters a token is more tokens than English takes. */
const mostOf = (r: P.YearRequest, note: string): number => usdOf(Math.ceil((r.prompt.length + note.length + JSON.stringify(r.schema).length + 4000) / 3), r.maxTokens);
const LEASE_MS = 5 * 60_000;
/** After the first try, which is asked again at once, and then ever later. */
const BACKOFF_MIN = [0, 15, 60, 240, 720, 1440];
export const backoffMs = (tries: number): number => BACKOFF_MIN[Math.min(tries, BACKOFF_MIN.length) - 1] * 60_000;
/** After this many calls in a row with no answer: it is tried again within hours for as long as it takes. */
const MISS_MIN = [15, 60, 240, 360];
export const missMs = (misses: number): number => MISS_MIN[Math.min(Math.max(misses, 1), MISS_MIN.length) - 1] * 60_000;
/** No answer, and by the question's own doing: it took too long, or this one question is turned down. Not a server or a limit that turns everything down. */
export const ownMiss = (error: string | null): boolean => error !== null && (/timed? ?out|no answer/i.test(error) || /"code":\s*400\b/.test(error)) && !/api key/i.test(error);
/** A piece that failed this often no longer holds up what comes after it. */
const GIVE_WAY = 3;
/** And after this often it is not asked again. */
const ENOUGH = 5;
/** The count of a goal's size is asked for so often. */
const SIZE_TRIES = 2;
const STEPS_A_DAY = 3;
const FIRST_BATCHES = 3;
const REWRITE_DAYS = 7;

export interface YearDeps {
  ask?: (r: P.YearRequest, note: string, seed: number) => Promise<YearReply>;
  now?: () => Date;
  /** Work for after a save that nothing waits for. */
  later?: (work: () => Promise<void>) => void;
}
const NO_KEY: YearReply = { ok: false, raw: null, error: "Gemini isn't set up", used: { tokensIn: 0, tokensOut: 0 } };
const askGemini = async (r: P.YearRequest, note: string, seed: number): Promise<YearReply> => {
  const client = process.env.ROADMAP_CHECK === "1" ? null : geminiClientOrNull();
  return client ? askYear(client, r, note, seed) : NO_KEY;
};

// ── What is known of a goal ─────────────────────────────────────────────────

export interface WorkRow { call: string; period: string; rev: number; lease: string | null; leaseUntil: Date | null; tries: number; misses: number; error: string | null; nextAt: Date | null; doneAt: Date | null; note: string }
export interface YearFacts {
  goal: GoalRow;
  months: MonthRow[];
  steps: StepRow[];
  /** Done steps from before those, while something of the goal is still to be chosen: the one that chose it may be among them. */
  older?: StepRow[];
  work: WorkRow[];
  /** Sessions done by every BODY goal of the year, this one's apart: two hard days never meet. */
  others: Y.Load[];
  /** How much sooner each month's proof comes, by the head start. */
  share: number;
  /** How it may spend what the year has left for steps; not given: freely. */
  purse?: Y.Purse;
}
/** The last steps are all that anything asks of a year's: a body's last month, the month's own line, what the writer is told. */
const STEPS_READ = 90;
export const recentSteps = (goalId: string, db: Prisma.TransactionClient = prisma): Promise<StepRow[]> => db.yearStep.findMany({ where: { goalId }, orderBy: { n: "desc" }, take: STEPS_READ }).then((rows) => rows.reverse());
/** Sessions of the user's other goals of the body: two hard days never meet, whichever goal asks. */
export async function othersOf(db: Prisma.TransactionClient, userId: string, goalId: string, today: DayKey): Promise<Y.Load[]> {
  const since = addDays(today, -2);
  const goals = await db.yearGoal.findMany({
    where: { userId, id: { not: goalId }, state: { in: ["LIVE", "CLOSED"] }, toDay: { gte: since } },
    include: { months: { where: { toDay: { gte: addDays(since, -31) }, fromDay: { lte: today } } }, steps: { where: { state: "DONE", doneDay: { gte: since } } } },
  });
  return goals.flatMap((g) => bodyLoads(g, g.months, g.steps)).filter((l) => l.day >= since);
}
/** A call is begun only when its dearest answer and its reader's fit: the last of the money can't be used. */
const UNUSABLE_USD = 0.2;
/** Goals of a year to come, set up in December: what they cost is not this year's steps' money. */
const nextYears = async (db: Prisma.TransactionClient, userId: string, year: string): Promise<string[]> => (await db.yearGoal.findMany({ where: { userId, year: { gt: Number(year) } }, select: { id: true } })).map((g) => g.id);
/** What is left for steps this year, and what every goal that is on will still ask of it. */
async function purseFor(goal: GoalRow, today: DayKey): Promise<Y.Purse> {
  const year = today.slice(0, 4);
  const ahead = await nextYears(prisma, goal.userId, year);
  const later = (id: string): boolean => ahead.includes(id);
  const [spent, all] = await Promise.all([
    prisma.yearCall.aggregate({ where: { userId: goal.userId, at: { gte: dayStartOf(`${year}-01-01`) }, goalId: { notIn: ahead } }, _sum: { usd: true } }),
    prisma.yearGoal.findMany({ where: { userId: goal.userId, state: "LIVE", toDay: { gte: today } }, select: { id: true, slot: true, year: true, frame: true, days: true, away: true, answers: true, fromDay: true, toDay: true } }),
  ]);
  // Next year's goals, set up in December, take nothing from this one's.
  const goals = all.filter((g) => later(g.id) === later(goal.id));
  const ids = { in: goals.map((g) => g.id) };
  const [paid, steps] = await Promise.all([
    prisma.yearCall.groupBy({ by: ["goalId"], where: { goalId: ids, call: { in: ["STEPS", "CHECK"] } }, _sum: { usd: true } }),
    prisma.yearStep.groupBy({ by: ["goalId", "state"], where: { goalId: ids, extra: null, state: { not: "DROPPED" } }, _count: { _all: true } }),
  ]);
  const costs = goals.flatMap((g) => {
    const mine = steps.filter((s) => s.goalId === g.id);
    const written = mine.find((s) => s.state === "WAITING")?._count._all ?? 0;
    const kind = frameOf(g)?.kind;
    const to = [g.toDay ?? today, `${year}-12-31`].sort()[0];
    const from = [g.fromDay ?? today, today].sort()[1];
    return kind && from <= to ? [{ id: g.id, slot: g.slot, kind, perWeek: g.days.length, days: Y.practiceDays({ from, to }, pacedOf(g as unknown as GoalRow)).length - written, paid: paid.find((x) => x.goalId === g.id)?._sum.usd ?? 0, kept: mine.reduce((a, s) => a + s._count._all, 0), months: 12 - Number(from.slice(5, 7)) }] : [];
  });
  const mine = costs.find((c) => c.id === goal.id);
  return mine ? Y.purseOf(YEAR_LIMITS.stepsUsdAYear - UNUSABLE_USD - (later(goal.id) ? 0 : (spent._sum.usd ?? 0)), mine, costs.filter((c) => c !== mine)) : Y.FULL_PURSE;
}
export async function loadFacts(userId: string, goalId: string, share = 0, today: DayKey = todayKey()): Promise<YearFacts | null> {
  const goal = await prisma.yearGoal.findFirst({ where: { id: goalId, userId } });
  if (!goal) return null;
  const [months, steps, work, others, purse] = await Promise.all([
    prisma.yearMonth.findMany({ where: { goalId }, orderBy: { no: "asc" } }),
    recentSteps(goalId),
    prisma.yearWork.findMany({ where: { goalId, rev: goal.rev } }),
    frameOf(goal)?.kind === "BODY" ? othersOf(prisma, userId, goalId, today) : [],
    goal.state === "LIVE" ? purseFor(goal, today) : Y.FULL_PURSE,
  ]);
  const open = frameOf(goal)?.material.some((m) => !m.known) && steps.length === STEPS_READ;
  const older = open ? await prisma.yearStep.findMany({ where: { goalId, state: "DONE", n: { lt: steps[0].n } }, orderBy: { n: "asc" } }) : [];
  return { goal, months, steps, older, work, others, share, purse };
}

// ── What is due ─────────────────────────────────────────────────────────────

export interface Work {
  call: P.YearCall;
  period: string;
  month?: number;
  /** STEPS: how many, the days they are for, and whether they take the place of those waiting. */
  days?: DayKey[];
  /** STEPS: the numbers of the steps sent back whose places are filled, one for each day. */
  gaps?: number[];
  replace?: boolean;
  /** MONTH: the model was asked often enough; its draft will do. */
  plain?: boolean;
}
/**
 * The day each of these steps will really be served on: one kept for a weekday has the next of those, the others the first
 * that come. And the days they leave. A day much longer than the shortest is left for a step of its own: with one weekday
 * missed, an evening's step would else stand on the long Saturday.
 */
function walk(days: readonly DayKey[], p: Y.Paced, taken: readonly StepRow[]): { on: Map<number, DayKey>; rest: DayKey[] } {
  const rest = [...days];
  const on = new Map<number, DayKey>();
  const loose: StepRow[] = [];
  for (const s of taken) {
    const wd = s.extra ? null : stepOf(s)?.on;
    const k = wd && p.days.includes(wd) ? rest.findIndex((d) => Y.weekday(d) === wd) : -1;
    if (k >= 0) on.set(s.n, rest.splice(k, 1)[0]);
    else loose.push(s);
  }
  const shortest = Math.min(...p.days.map((d) => p.times?.[d] ?? Infinity));
  const wide = (d: DayKey): boolean => (p.times?.[Y.weekday(d)] ?? 0) >= shortest * Y.WIDE;
  for (const s of loose) {
    // What stands today stands; one made for a weekday that is no longer theirs may have any.
    const k = s.state === "OPEN" || s.extra || stepOf(s)?.on ? 0 : rest.findIndex((d) => !wide(d));
    if (k >= 0 && rest[k]) on.set(s.n, rest.splice(k, 1)[0]);
  }
  return { on, rest };
}
const daysLeft = (f: YearFacts, m: MonthRow, today: DayKey): DayKey[] => Y.daysToFill(spanOf(m), pacedOf(f.goal), triedOf(m), servedOn(f, today) ? addDays(today, 1) : today, f.share);
/** A day that waits and is longer than an aching wrist should have: written for a well one. */
export function tooLong(goal: GoalRow, steps: readonly StepRow[], aches: readonly string[]): boolean {
  const p = pacedOf(goal);
  return p.kind !== "BODY" && aches.length > 0 && steps.some((s) => { const d = stepOf(s)?.day; return s.state === "WAITING" && !s.extra && d !== undefined && s.minutes > P.sparedMinutes(Y.minutesOn({ hoursPerWeek: goal.hoursPerWeek, days: p.days, times: p.times }, d), aches); });
}
/** What a day must have lost, and how near it must be, to be written again for a wrist that is well: each time is paid for. */
const LOST_MIN = 45;
const NEAR_DAYS = 2;
/** A long day still short for a wrist that is well again. */
function tooShort(goal: GoalRow, steps: readonly StepRow[], aches: readonly string[], today: DayKey): boolean {
  const p = pacedOf(goal);
  return p.kind !== "BODY" && aches.length === 0 && steps.some((s) => {
    const d = stepOf(s)?.day;
    const full = d ? Y.minutesOn({ hoursPerWeek: goal.hoursPerWeek, days: p.days, times: p.times }, d) : 0;
    return d !== undefined && stepOf(s)?.short === undefined && d <= addDays(today, NEAR_DAYS) && s.state === "WAITING" && !s.extra && full - s.minutes >= LOST_MIN && s.minutes === P.sparedMinutes(full, ["it ached"]);
  });
}
/** Written for days or hours that are no longer the goal's, or for more than gets done in them: that is no matter of taste, whatever the money. */
function misfit(f: YearFacts, waiting: readonly StepRow[]): boolean {
  const p = pacedOf(f.goal);
  const past = f.steps.flatMap((s) => pastStep(s) ?? []);
  const room = (d: DayKey): number => P.slotMinutes(Y.minutesOn({ hoursPerWeek: f.goal.hoursPerWeek, days: p.days, times: p.times }, d), p.kind, past).minutes;
  if (p.kind === "BODY") {
    const { unit, start } = Y.sessionUnit(frameOf(f.goal)!);
    const own = bodyLoads(f.goal, f.months, f.steps);
    const first = waiting.find((s) => !s.extra && stepOf(s)?.load && stepOf(s)?.day);
    const s = first && stepOf(first);
    if (s && !Y.fits(s.load!, Y.bodyLimit(own, [...own, ...f.others], s.day!, unit, start, p.days.length, f.goal.hurtAt !== null))) return true;
  }
  return waiting.some((s) => { const d = stepOf(s)?.day; return !s.extra && d !== undefined && (!p.days.includes(Y.weekday(d)) || s.minutes > room(d)); });
}
/** The steps a month wants written now. */
export function stepsDue(f: YearFacts, m: MonthRow, today: DayKey): Pick<Work, "days" | "replace"> | null {
  const p = pacedOf(f.goal);
  const days = daysLeft(f, m, today);
  const mine = f.steps.filter((s) => s.monthNo === m.no);
  const open = mine.filter((s) => s.state === "OPEN");
  // One of code's own was for its day only.
  const waiting = mine.filter((s) => s.state === "WAITING" && !s.extra);
  const left = (taken: readonly StepRow[]): DayKey[] => walk(days, p, taken).rest;
  // A long day still written for a well wrist doesn't wait its week to be made shorter.
  const fresh = !f.goal.rewroteDay || daysBetween(f.goal.rewroteDay, today) >= REWRITE_DAYS;
  const aches = P.achesIn(f.steps.flatMap((s) => pastStep(s) ?? []));
  // It is the state that asks for it, not the word: one typed while this batch was being written is heard as well.
  if (waiting.length > 0 && ((f.goal.staleAt && fresh && (misfit(f, waiting) || (!f.purse?.plain && waiting.length > Y.refillAt(f.goal.slot)))) || tooLong(f.goal, waiting, aches) || tooShort(f.goal, waiting, aches, today))) {
    const to = left(open).slice(0, Y.BATCH_MOST);
    return to.length ? { days: to, replace: true } : null;
  }
  const { on, rest } = walk(days, p, [...open, ...waiting]);
  // Only those that come before the first free day keep it waiting: three steps for the evenings after it are no work for this Saturday.
  const soon = waiting.filter((s) => (on.get(s.n) ?? "9") < (rest[0] ?? "")).length;
  const to = rest.slice(0, Y.batchOf(p, rest.length + open.length + soon, open.length, soon));
  return to.length ? { days: to, replace: false } : null;
}

/**
 * Whether a batch is worth its money now, while there is too little for all: each costs the same, for six days or for one,
 * so the last days of a month wait for the next one's first. A month with nothing of its own yet goes before the others.
 */
function worth(f: YearFacts, m: MonthRow, days: number, since: number): boolean {
  const none = !f.steps.some((s) => s.monthNo === m.no && !s.extra && s.state !== "DROPPED");
  if (none && f.purse!.monthly) return days >= Y.WORTH_WRITING || Y.practiceDays(spanOf(m), pacedOf(f.goal)).length <= Y.WORTH_WRITING;
  return since >= f.purse!.every && days >= (none ? Math.min(Y.WORTH_WRITING, Y.practiceDays(spanOf(m), pacedOf(f.goal)).length) : Y.BATCH_MOST);
}
/** A step the person had swapped for another that day (year-goal-day.ts anotherStep): its day has had its step. */
const ANOTHER = "another on ";
const isRefused = (s: StepRow): boolean => s.state === "DROPPED" && s.note.startsWith(REFUSED);
/** The steps of a day that were sent back, each one in the place of the last. */
const sentBackOn = (f: YearFacts, no: number, day: string | undefined): StepRow[] => (day ? f.steps.filter((s) => isRefused(s) && s.rev === f.goal.rev && s.monthNo === no && stepOf(s)?.day === day) : []);
/**
 * The places of steps that were sent back and have none in their stead, while their day is to come: they are written
 * again there. At the end of the line they came too late for the steps that use them, and a long Saturday got a short
 * evening's work (the artist's second run, 2027-01-02). After the third time the day goes without.
 */
export function gapsIn(f: YearFacts, m: MonthRow, from: DayKey): { day: DayKey; n: number }[] {
  const no = m.no;
  // A day the person took off, or that has the proof by now, is no gap.
  const days = new Set(Y.daysToFill(spanOf(m), pacedOf(f.goal), triedOf(m), from, f.share));
  const dayOf = (s: StepRow): string | undefined => stepOf(s)?.day;
  const filled = new Set(f.steps.filter((s) => (s.state !== "DROPPED" || s.note.startsWith(ANOTHER)) && !s.extra && s.monthNo === no).map(dayOf));
  const open = [...new Set(f.steps.filter(isRefused).map(dayOf))].filter((d): d is string => d !== undefined && days.has(d) && !filled.has(d)).sort();
  return open.flatMap((day) => {
    const back = sentBackOn(f, no, day);
    // The place is the lowest number: each one sent back before has moved out of it.
    return back.length > 0 && back.length <= P.SENT_BACK_MOST ? [{ day, n: Math.min(...back.map((s) => s.n)) }] : [];
  }).slice(0, Y.BATCH_MOST);
}

/** The second reading of a plan has the period of the first with this after it. */
const AGAIN = "b";
type Status = "DONE" | "WAIT" | "READY";
/** The one piece that is due now; "WAIT" when what is due is being done or was tried a moment ago; null when nothing is. */
export function nextWork(f: YearFacts, now: Date): Work | "WAIT" | null {
  const today = todayKey(now);
  const g = f.goal;
  // `tries`: its own failures, an answer that never ends among them; a server that answers nobody is not one.
  const at = (call: P.YearCall, period: string): { status: Status; tries: number } => {
    const w = f.work.find((x) => x.call === call && x.period === period);
    const held = (w?.leaseUntil && w.leaseUntil > now) || (w?.nextAt && w.nextAt > now);
    return { status: w?.doneAt ? "DONE" : held ? "WAIT" : "READY", tries: (w?.tries ?? 0) + (w && ownMiss(w.error) ? w.misses : 0) };
  };
  let waits = false;
  const take = (w: Work): Work | null => {
    const s = at(w.call, w.period).status;
    if (s === "WAIT") waits = true;
    return s === "READY" ? w : null;
  };
  const end = (): "WAIT" | null => (waits ? "WAIT" : null);
  if (g.state === "DRAFT") {
    if (g.phase !== "FRAME" && g.phase !== "SIZE") return null;
    if (g.phase === "SIZE") {
      // Asked twice with nothing to show for it, the goal is framed without: no count holds it up.
      const z = f.work.find((x) => x.call === "SIZE" && x.period === `Z${answersOf(g).length}`);
      const spent = !z?.doneAt && at("SIZE", `Z${answersOf(g).length}`).tries >= SIZE_TRIES && !(z?.leaseUntil && z.leaseUntil > now);
      if (!spent) return take({ call: "SIZE", period: `Z${answersOf(g).length}` }) ?? end();
    }
    return take({ call: "FRAME", period: `F${answersOf(g).length}` }) ?? end();
  }
  if (g.state !== "LIVE" || !g.toDay || today > g.toDay || f.months.length === 0) return null;
  if (quartersOf(g).length === 0) return take({ call: "YEAR", period: "Y" }) ?? end();
  // Nothing is built on a plan before its second reader is through, or has failed twice. Google not answering holds the month up as well.
  const unread = (period: string, month?: number): Work | "WAIT" | null => {
    const s = at("PLAN", period);
    // Read again after its changes, three times in all: what was mended can break something else.
    if (s.status === "DONE" && !period.endsWith(AGAIN + AGAIN) && !(f.purse?.once && period.startsWith("Q"))) return unread(period + AGAIN, month);
    return s.status === "DONE" || s.tries >= GIVE_WAY - 1 ? null : (take({ call: "PLAN", period, ...(month ? { month } : {}) }) ?? "WAIT");
  };
  if (at("YEAR", "Y").status === "DONE" && !f.months.some((m) => fullOf(m))) {
    const w = unread("Y");
    if (w) return w;
  }

  const i = Math.max(0, f.months.findIndex((m) => m.toDay >= today));
  const cur = f.months[i];
  const next = f.months[i + 1];
  const p = pacedOf(g);
  const first = f.months[0].quarter;
  const due = [cur, ...(next && Y.planNext(spanOf(cur), spanOf(next), p, triedOf(cur), today, f.share) ? [next] : [])];
  for (const m of due) {
    const q = at("QUARTER", `Q${m.quarter}`);
    const opens = m.quarter !== first && f.months.find((x) => x.quarter === m.quarter) === m;
    if (opens && !fullOf(m) && q.status !== "DONE") {
      const w = take({ call: "QUARTER", period: `Q${m.quarter}`, month: m.no });
      if (w) return w;
      if (q.tries < GIVE_WAY) continue;
    }
    if (opens && !fullOf(m) && q.status === "DONE") {
      const w = unread(`Q${m.quarter}`, m.no);
      if (w === "WAIT") continue;
      if (w) return w;
    }
    const full = fullOf(m);
    if (!full) {
      const w = take({ call: "MONTH", period: `M${m.no}`, month: m.no, plain: at("MONTH", `M${m.no}`).tries >= ENOUGH });
      if (w) return w;
      continue;
    }
    if (!full.checked && at("FACTS", `M${m.no}`).tries < GIVE_WAY + 2) {
      const w = take({ call: "FACTS", period: `M${m.no}`, month: m.no });
      if (w) return w;
    }
    // Written a few at a time, so each batch knows how the last one went.
    const batches = f.work.filter((x) => x.call === "STEPS");
    const todays = batches.filter((x) => x.doneAt && todayKey(x.doneAt) === today).length;
    const last = batches.filter((x) => x.doneAt).map((x) => Number(x.period.slice(1))).sort((a, b) => b - a)[0];
    // The batch may be for next month: it is judged against its own month's proof.
    const batch = last ? f.steps.find((s) => inBatch(s, last) && s.state === "WAITING" && !s.extra) : undefined;
    if (last && batch && at("CHECK", `S${last}`).status !== "DONE" && at("CHECK", `S${last}`).tries < GIVE_WAY) {
      const w = take({ call: "CHECK", period: `S${last}`, month: batch.monthNo });
      if (w) return w;
    }
    // What was sent back comes first, in its own place; a plan that is written anew now has no places to keep. One that has to wait its week has.
    const due = todays < STEPS_A_DAY ? stepsDue(f, m, today) : null;
    // When the year's money is short the batches come further apart, so that there are some in December. The first ones don't wait.
    const wrote = batches.flatMap((x) => (x.doneAt ? [todayKey(x.doneAt)] : [])).sort();
    const line = due && !due.replace && f.purse?.every && wrote.length >= FIRST_BATCHES && !worth(f, m, due.days!.length, daysBetween(wrote[wrote.length - 1], today)) ? null : due;
    const open = todays < STEPS_A_DAY && !line?.replace ? gapsIn(f, m, servedOn(f, today) ? addDays(today, 1) : today) : [];
    // One step alone costs as much to write and read as six.
    const gaps = f.purse?.plain && open.length < Y.WORTH_WRITING - 1 ? [] : open;
    const s = gaps.length ? { days: gaps.map((x) => x.day), gaps: gaps.map((x) => x.n), replace: false } : line;
    // One batch at a time, whatever number it began at: a step of code's own put in meanwhile moves the number on.
    const writing = batches.some((x) => !x.doneAt && ((x.leaseUntil && x.leaseUntil > now) || (x.nextAt && x.nextAt > now)));
    if (s && writing) waits = true;
    else if (s) {
      const w = take({ call: "STEPS", period: `S${(f.steps[f.steps.length - 1]?.n ?? 0) + 1}`, month: m.no, ...s });
      if (w) return w;
    }
    if (full.checked && full.topics.length > 0 && !m.cardsAt && today >= m.fromDay && at("CARDS", `M${m.no}`).tries < ENOUGH) {
      const w = take({ call: "CARDS", period: `M${m.no}`, month: m.no });
      if (w) return w;
    }
  }
  return end();
}

// ── What each call is told, and how it is read ──────────────────────────────

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (d: DayKey): string => `${DAY_NAMES[Y.weekday(d) - 1]} ${Number(d.slice(8))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1]}`;

/** What was to be chosen and has been, in a step that was done: known from then on, with what was noted of it. */
export function chosenOf(frame: P.Frame, steps: readonly P.PastStep[]): P.Frame {
  const plain = (s: string): string => s.toLowerCase().replace(/\s+/g, " ");
  if (frame.material.every((m) => m.known)) return frame;
  return {
    ...frame,
    material: frame.material.map((m) => {
      const by = m.known ? undefined : steps.find((s) => s.state === "DONE" && plain(s.do).includes(plain(m.name)) && /\b(?:choose|pick|decide|name)\b/i.test(s.do));
      return by ? { name: by.recorded ? `${m.name} (${by.recorded})` : m.name, known: true } : m;
    }),
  };
}
/** Whether anything was done in a month: its proof was tried or a step of it done. One older than the steps read counts as worked in. */
const workedIn = (f: YearFacts, no: number): boolean => {
  const state = f.months.find((m) => m.no === no)?.state;
  return state === "PASSED" || state === "NOT_YET" || f.steps.some((s) => s.monthNo === no && s.state === "DONE") || (f.steps.length > 0 && no < Math.min(...f.steps.map((s) => s.monthNo)));
};
/** `no`: the month that is planned or trained now. */
export function contextOf(f: YearFacts, frame: P.Frame, no?: number): P.YearContext {
  const steps = f.steps.flatMap((s) => pastStep(s) ?? []);
  return { input: inputOf(f.goal), frame: chosenOf(frame, [...(f.older ?? []).flatMap((s) => pastStep(s) ?? []), ...steps]), months: f.months.flatMap((m) => pastMonth(m) ?? []), steps, ...(no ? trainedOf(frame, f.months, no, (x) => workedIn(f, x)) : {}) };
}
/** How far a body may safely be by the month's proof, when that proof is counted as its sessions are. */
function reachOf(f: YearFacts, frame: P.Frame, row: MonthRow, today: DayKey): number | null {
  const { unit, start } = Y.sessionUnit(frame);
  const p = pacedOf(f.goal);
  const by = Y.proofDayOf(spanOf(row), p, f.share);
  if (frame.kind !== "BODY" || unit !== frame.unit.trim().toLowerCase() || !by) return null;
  return Y.reachBy(bodyLoads(f.goal, f.months, f.steps), today, by, unit, start, p.days.length);
}
/** Of this batch. One from before steps knew theirs has every step from its first number on. */
const inBatch = (s: StepRow, from: number): boolean => { const b = stepOf(s)?.batch; return b === undefined ? s.n >= from : b === from; };
/** What a batch is asked for: its days, their parts and, for a body, the sessions code gives them. */
export function stepsAskOf(f: YearFacts, frame: P.Frame, w: Work, today: DayKey): P.StepsAsk | null {
  const row = f.months.find((m) => m.no === w.month);
  const full = row && fullOf(row);
  if (!row || !full || !w.days?.length) return null;
  const p = pacedOf(f.goal);
  const span = spanOf(row);
  const days = w.days;
  const veryFirst = f.steps.length === 0 && row.no === f.months[0].no;
  const proof = Y.proofDayOf(span, p, f.share);
  const ahead = aimAhead(f.months, row.no);
  const past = f.steps.flatMap((s) => pastStep(s) ?? []);
  const again = (w.gaps ?? []).map((n) => { const s = f.steps.find((x) => x.n === n); return s ? stepOf(s) : null; });
  const practice = Y.practiceDays(span, p);
  const { unit, start } = Y.sessionUnit(frame);
  const timeOn = (d: DayKey): number => Y.minutesOn({ hoursPerWeek: f.goal.hoursPerWeek, days: p.days, times: p.times }, d);
  // Those that stand before these days count as done by then.
  const waiting = f.steps.filter((s) => (s.state === "OPEN" || s.state === "WAITING") && !s.extra && s.monthNo === row.no);
  // …but for one that keeps its weekday and comes after them: then every one is told with the day it will really have.
  const at = walk(daysLeft(f, row, today).filter((d) => !days.includes(d)), p, waiting).on;
  const between = Boolean(w.gaps) || (!w.replace && waiting.some((s) => (at.get(s.n) ?? "") > days[0]));
  const before = practice.filter((d) => d < days[0]).slice(-waiting.length || practice.length);
  const own = [...bodyLoads(f.goal, f.months, f.steps), ...(w.replace ? [] : waiting.flatMap((s, i) => { const l = stepOf(s)?.load; return l && before[i] ? [{ day: before[i], ...l }] : []; }))];
  const loads = frame.kind === "BODY" && !w.gaps ? Y.sessionsFor(days, own, f.others, unit, start, p.days.length, practice, Y.sessionAim(frame, (ahead.month && monthAim(ahead.month)?.figure) ?? null, Math.max(...practice.map(timeOn))), f.goal.hurtAt !== null, proof).map((l, i) => Y.withinDay(frame, l, timeOn(days[i]))) : [];
  return {
    month: full,
    aim: ahead.aim,
    daysToProof: practice.filter((d) => d >= days[0] && proof !== null && d < proof).length || practice.filter((d) => d >= days[0]).length,
    slots: days.map((d, i) => ({ day: dayWords(d), ...P.slotMinutes(Y.minutesOn({ hoursPerWeek: f.goal.hoursPerWeek, days: p.days, times: p.times }, d), frame.kind, past), part: again[i]?.part ?? Y.partOn(span, p, full.parts, d, veryFirst), ...(again[i]?.load ?? loads[i] ? { load: again[i]?.load ?? loads[i] } : {}) })),
    standing: w.replace ? [] : waiting.flatMap((s) => standing(s, at.get(s.n))),
    ...(between ? { gaps: true } : {}),
    rehearse: frame.kind !== "BODY" && proof !== null && practice[practice.indexOf(proof) - 1] === days[days.length - 1],
  };
}

/** `on`: the day it will have; else the one it was written for. */
const standing = (s: StepRow, on?: DayKey): { title: string; do: string; day?: string }[] => { const b = stepOf(s); const d = on ?? b?.day; return b ? [{ title: b.title, do: b.do, ...(d ? { day: dayWords(d) } : {}) }] : []; };

type Save = (tx: Prisma.TransactionClient, now: Date) => Promise<(() => Promise<void>) | void>;
interface Job<T> {
  req: P.YearRequest;
  read: (raw: unknown, last: boolean) => Read<T>;
  /** Told with the question, beside a refusal: what came back from CHECK. */
  note?: string;
  save: (value: T) => Save;
}
const job = <T>(j: Job<T>): Job<unknown> => j as unknown as Job<unknown>;
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

export function jobOf(f: YearFacts, w: Work, at: Date): Job<unknown> | { plain: Save } | null {
  const g = f.goal;
  const input = inputOf(g, todayKey(at));
  if (w.call === "SIZE")
    return job<P.SizeReply>({
      req: P.REQUEST.size(input),
      read: (raw, last) => P.readSize(raw, input, last),
      save: (v) => async (tx, now) => {
        const data = (): Prisma.YearGoalUpdateInput => {
          if (v.status === "ASK") return { phase: "ASK", questions: json(v.questions) };
          if (v.status === "REFUSED") return { phase: "REFUSED", questions: json({ why: v.why }) };
          const today = todayKey(now);
          const counted = { ...g, frame: { road: roadFor(v.size, timeIn(g), startOf(g, today), yearOf(g, today), null) } };
          return { phase: lookOf(counted, today)?.verdict === "BIG" ? "CHOOSE" : "FRAME", frame: json(counted.frame), questions: Prisma.DbNull };
        };
        await tx.yearGoal.update({ where: { id: g.id }, data: data() });
      },
    });
  if (w.call === "FRAME") {
    const road = roadOf(g);
    const asked = askedOf(g).length > 0;
    return job<P.FrameReply>({
      req: P.REQUEST.frame(input),
      read: (raw, last) => P.readFrame(raw, asked, last, g.words, input.road, input.year),
      save: (v) => async (tx) => {
        const data: Prisma.YearGoalUpdateInput =
          v.status === "OK" ? { phase: "CONFIRM", frame: json({ ...v.frame, ...(road ? { road } : {}) }), questions: Prisma.DbNull, fieldName: v.frame.name }
          : v.status === "ASK" ? { phase: "ASK", questions: json(v.questions) }
          : { phase: "REFUSED", questions: json({ why: v.why }) };
        await tx.yearGoal.update({ where: { id: g.id }, data });
      },
    });
  }
  const frame = frameOf(g);
  if (!frame) return null;
  const p = pacedOf(g);
  const minutes = Y.minutesOf(g.hoursPerWeek, p.days.length);
  const periods = f.months.map((m) => periodRow(spanOf(m), p, f.share));
  // A year planned again begins at the month it is in: what the ones before trained is known.
  const c = contextOf(f, frame, w.month ?? (w.period.startsWith("Y") ? f.months.find((m) => m.toDay >= todayKey(at))?.no : undefined));
  const row = f.months.find((m) => m.no === w.month);
  if (w.call === "YEAR" || w.call === "QUARTER" || w.call === "PLAN") {
    // Asked again after a change, a year starts where it is now.
    const left = w.period.startsWith("Y") ? periods.filter((x) => x.to >= todayKey(at)) : periods.filter((x) => x.no >= (w.month ?? 1));
    const save = (v: P.YearDraft): Save => async (tx) => {
      const kept = quartersOf(g).filter((q) => !v.quarters.some((x) => x.quarter === q.quarter));
      await tx.yearGoal.update({ where: { id: g.id }, data: { quarters: json([...kept, ...v.quarters].sort((a, b) => a.quarter - b.quarter)) } });
      for (const m of v.months) await tx.yearMonth.updateMany({ where: { goalId: g.id, no: m.no }, data: { draft: json(m) } });
    };
    if (w.call === "PLAN") {
      const all = draftsOf(g, f.months);
      const d: P.YearDraft = { quarters: all.quarters.filter((q) => left.some((x) => x.quarter === q.quarter)), months: all.months.filter((m) => left.some((x) => x.no === m.no)) };
      if (d.months.length !== left.length) return null;
      return job<P.YearDraft>({ req: P.REQUEST.plan(c, d, left, minutes), read: (raw, last) => P.readPlan(raw, d, frame, left, input, last, c.had), save: (v) => async (tx, now) => {
        // Nothing changed: another reading would be the same question over again.
        if (P.samePlan(v, d)) await tx.yearWork.createMany({ data: [AGAIN, AGAIN + AGAIN].map((a) => ({ goalId: g.id, call: w.call, period: w.period + a, rev: g.rev, doneAt: now })), skipDuplicates: true });
        await save(v)(tx, now);
      } });
    }
    return job<P.YearDraft>({
      req: w.call === "YEAR" ? P.REQUEST.year(input, frame, left, minutes, c) : P.REQUEST.quarter(c, draftsOf(g, f.months), left, minutes),
      read: (raw, last) => P.readYear(raw, frame, left, input, c.had, last),
      save,
    });
  }
  if (!row) return null;
  const full = fullOf(row);
  if (w.call === "MONTH") {
    const draft = monthAim(row);
    const quarter = quartersOf(g).find((q) => q.quarter === row.quarter);
    if (!draft || !quarter) return null;
    if (w.plain) return { plain: async (tx) => { await tx.yearMonth.update({ where: { id: row.id }, data: { full: json({ ...P.plainMonth(draft, frame), checked: true } satisfies MonthPlan) } }); } };
    const ask: P.MonthAsk = { draft, quarter, period: periodRow(spanOf(row), p, f.share), minutes, reach: reachOf(f, frame, row, todayKey(at)), beside: besideOf(frame, g.slot, f.months, row.no), had: f.months.flatMap((m) => (m.no < row.no ? (fullOf(m)?.topics ?? []).map((t) => t.name) : [])) };
    return job<P.MonthFull>({ req: P.REQUEST.month(c, ask), read: (raw, last) => P.readMonth(raw, c, ask, last), save: (v) => async (tx) => { await tx.yearMonth.update({ where: { id: row.id }, data: { full: json(v) } }); } });
  }
  if (!full) return null;
  if (w.call === "FACTS")
    return job<{ topics: P.MonthTopic[]; method: string }>({
      req: P.REQUEST.facts(frame.name, full.topics, full.method, f.months.flatMap((m) => (m.no < row.no ? (fullOf(m)?.topics ?? []).flatMap((t) => t.items.map((x) => `${x.name}: ${x.fact}`)) : []))),
      read: (raw) => P.readFacts(raw, full.topics, full.method),
      save: (v) => async (tx) => { await tx.yearMonth.update({ where: { id: row.id }, data: { full: json({ ...(fullOf(await tx.yearMonth.findUniqueOrThrow({ where: { id: row.id }, select: { full: true } })) ?? full), ...v, checked: true } satisfies MonthPlan) } }); },
    });
  if (w.call === "STEPS") {
    const a = stepsAskOf(f, frame, w, todayKey(at));
    if (!a) return null;
    const from = Number(w.period.slice(1));
    const refused = w.gaps ? w.days!.flatMap((d) => sentBackOn(f, row.no, d)) : f.steps.filter(isRefused).slice(-P.BATCH_MOST);
    return job<P.StepDraft[]>({
      req: P.REQUEST.steps(c, a),
      read: (raw, last) => P.readSteps(raw, c, a, last),
      note: refused.length ? P.sentBack(refused.map((s) => ({ title: stepOf(s)?.title ?? "", do: stepOf(s)?.do ?? "", why: s.note.slice(REFUSED.length) }))) : "",
      save: (v) => async (tx, now) => {
        // Another run wrote these days while this one was asking.
        if (!w.replace && !w.gaps && (await tx.yearStep.count({ where: { goalId: g.id, monthNo: row.no, state: "WAITING", extra: null, n: { gte: from } } })) > 0) return;
        if (w.replace) await tx.yearStep.updateMany({ where: { goalId: g.id, state: "WAITING" }, data: { state: "DROPPED", note: "written anew" } });
        // The places of what was sent back before go with them: a new line has its own.
        if (w.replace) await tx.yearStep.updateMany({ where: { goalId: g.id, state: "DROPPED", note: { startsWith: REFUSED } }, data: { note: "written anew" } });
        // A step of code's own may have been put in meanwhile: no number is used twice.
        const last = await tx.yearStep.aggregate({ where: { goalId: g.id }, _max: { n: true } });
        const n = Math.max(from, (last._max.n ?? 0) + 1);
        const made = v.map((s, i) => ({ goalId: g.id, n: n + i, monthNo: row.no, rev: g.rev, body: json({ ...s, day: w.days![i], batch: from, ...(a.slots[i]?.short ? { short: a.slots[i].short } : {}) }), minutes: a.slots[i]?.minutes ?? minutes }));
        // In the place of the one sent back: that one is kept under a new number, and the new one has its.
        const at = w.gaps ? await tx.yearStep.findMany({ where: { goalId: g.id, n: { in: w.gaps }, state: "DROPPED" }, select: { id: true, n: true, taskTry: true } }) : [];
        for (const [i, s] of made.entries()) {
          const was = at.find((x) => x.n === w.gaps?.[i]);
          if (w.gaps && !was) continue;
          if (was) await tx.yearStep.update({ where: { id: was.id }, data: { n: s.n } });
          await tx.yearStep.create({ data: was ? { ...s, n: was.n, taskTry: was.taskTry } : s });
        }
        // Only what this batch was told of is answered by it: a word said meanwhile asks for another.
        if (w.replace) await tx.yearGoal.updateMany({ where: { id: g.id }, data: { rewroteDay: todayKey(now) } });
        // One step put back into its place answers for that place alone.
        if (g.staleAt && !w.gaps) await tx.yearGoal.updateMany({ where: { id: g.id, staleAt: g.staleAt }, data: { staleAt: null } });
      },
    });
  }
  if (w.call === "CHECK") {
    const from = Number(w.period.slice(1));
    const batch = f.steps.filter((s) => inBatch(s, from) && s.state === "WAITING" && !s.extra && stepOf(s));
    const drafts = batch.map((s) => stepOf(s)!);
    if (!batch.length) return null;
    // Steps written into gaps have others after them: then every one is told with its day.
    const beside = f.steps.filter((s) => !batch.includes(s) && !s.extra && (s.state === "OPEN" || s.state === "WAITING"));
    const mine = [...beside, ...batch].filter((s) => s.monthNo === row.no).sort((x, y) => x.n - y.n);
    const on = walk(daysLeft(f, row, todayKey(at)), p, mine).on;
    const dayOn = (s: StepRow): DayKey | undefined => on.get(s.n) ?? stepOf(s)?.day;
    const gaps = beside.some((s) => s.n > batch[0].n || (on.get(s.n) ?? "") > (dayOn(batch[0]) ?? "9"));
    const apart = batch.map((s, i) => { const [a, b] = [i > 0 ? (dayOn(batch[i - 1]) ?? "") : "", dayOn(s) ?? ""]; return i > 0 && (a > b || beside.some((x) => x.monthNo === row.no && (dayOn(x) ?? "") > a && (dayOn(x) ?? "") < b)); });
    const proof = Y.proofDayOf(spanOf(row), p, f.share);
    const practice = Y.practiceDays(spanOf(row), p);
    const eve = proof ? practice[practice.indexOf(proof) - 1] : undefined;
    const ask: P.StepsAsk = { month: full, aim: aimAhead(f.months, row.no).aim, daysToProof: 0, rehearse: frame.kind !== "BODY" && eve !== undefined && dayOn(batch[batch.length - 1]) === eve, standing: beside.flatMap((s) => standing(s, on.get(s.n))), ...(gaps ? { gaps } : {}), slots: gaps ? batch.map((s, i) => ({ day: dayOn(s) ? dayWords(dayOn(s)!) : "", minutes: s.minutes, part: drafts[i].part })) : [] };
    return job<P.StepVerdict[]>({
      req: P.REQUEST.check(c, ask, drafts),
      read: (raw) => P.readCheck(raw, c, drafts, drafts.map((d) => sentBackOn(f, row.no, d.day).length), apart, { rooms: batch.map((s) => s.minutes), plain: f.purse?.plain, own: [ask.aim, full.result, full.proof].join(" ") }),
      save: (v) => async (tx) => {
        for (const [i, x] of v.entries()) {
          if (x.redo) await tx.yearStep.updateMany({ where: { id: batch[i].id, state: "WAITING" }, data: { state: "DROPPED", note: `${REFUSED}${x.redo}`.slice(0, 400) } });
          else if (x.dropTip || x.mend) await tx.yearStep.updateMany({ where: { id: batch[i].id, state: "WAITING" }, data: { body: json({ ...drafts[i], tip: "", ...x.mend }) } });
        }
      },
    });
  }
  const m = P.cardMilestone(full, frame.kind);
  return job<CardDraft[]>({
    req: P.REQUEST.cards(c, full),
    read: (raw, last) => readCards(raw, m, P.familyOf(frame.kind), last),
    save: (cards) => async (tx, now) => {
      const order = new Map(m.topics.map((t, i) => [t.id, i]));
      const sorted = [...cards].sort((a, b) => (order.get(a.topicId) ?? 0) - (order.get(b.topicId) ?? 0));
      const today = todayKey(now);
      const proof = Y.proofDayOf(spanOf(row), p, f.share) ?? row.toDay;
      const span = Math.max(1, daysBetween(today, proof) - 3);
      const graceExtraDays = await loadModifiers(g.userId).then((x) => x.graceExtraDays, () => 0);
      const { fieldId, ideas } = await writeCards(tx, { fieldId: g.fieldId, name: g.fieldName ?? frame.name, topics: m.topics, cards: sorted, dues: sorted.map((_, i) => Math.floor((i * span) / sorted.length)), graceExtraDays, now });
      await tx.yearGoal.update({ where: { id: g.id }, data: { fieldId } });
      await tx.yearMonth.update({ where: { id: row.id }, data: { cardIds: ideas.map((x) => x.id), cardsAt: now } });
      return () => afterCards(ideas);
    },
  });
}
const REFUSED = "refused: ";
async function afterCards(ideas: readonly NewIdea[]): Promise<void> {
  invalidate("fields", "ideas");
  if (ideas[0]) await recalculateLeveling(ideas[0].domainId).catch((err) => console.error("year goals: the levels were not recomputed (the cards are saved).", err));
  await settleCards(ideas);
}

// ── Doing it ────────────────────────────────────────────────────────────────

const dbNow = (deps: YearDeps): Date => (deps.now ?? (() => new Date()))();

/** The piece is this run's for five minutes, or somebody else's. */
async function claim(goalId: string, rev: number, w: Work, now: Date): Promise<{ lease: string; tries: number; misses: number; slow: boolean; note: string } | null> {
  const key = { goalId_call_period_rev: { goalId, call: w.call, period: w.period, rev } };
  await prisma.yearWork.createMany({ data: [{ goalId, call: w.call, period: w.period, rev }], skipDuplicates: true });
  const lease = randomUUID();
  const { count } = await prisma.yearWork.updateMany({
    where: { goalId, call: w.call, period: w.period, rev, doneAt: null, AND: [{ OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }, { OR: [{ nextAt: null }, { nextAt: { lte: now } }] }] },
    data: { lease, leaseUntil: new Date(now.getTime() + LEASE_MS), tries: { increment: 1 } },
  });
  if (!count) return null;
  const row = await prisma.yearWork.findUniqueOrThrow({ where: key });
  return { lease, tries: row.tries, misses: row.misses, slow: row.misses > 0 && ownMiss(row.error), note: row.note };
}

/** Writes a call down at the most it could cost, or answers which limit it would pass. */
export async function reserveCall(userId: string, goalId: string, call: string, usd: number, now: Date): Promise<{ id: string } | { limit: string }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`year-calls:${userId}`}))`;
    const today = todayKey(now);
    const sum = (from: Date) => tx.yearCall.aggregate({ where: { userId, at: { gte: from } }, _sum: { usd: true }, _count: { _all: true } });
    const [day, year] = [await sum(dayStartOf(today)), await sum(dayStartOf(`${today.slice(0, 4)}-01-01`))];
    const spent = year._sum.usd ?? 0;
    const steps = call === "STEPS" || call === "CHECK";
    const later = steps ? await nextYears(tx, userId, today.slice(0, 4)) : [];
    const mine = later.length ? ((await tx.yearCall.aggregate({ where: { userId, at: { gte: dayStartOf(`${today.slice(0, 4)}-01-01`) }, goalId: { notIn: later } }, _sum: { usd: true } }))._sum.usd ?? 0) : spent;
    if (day._count._all >= YEAR_LIMITS.callsADay) return { limit: "calls a day" };
    if ((day._sum.usd ?? 0) + usd > YEAR_LIMITS.usdADay) return { limit: "money a day" };
    // Steps nobody reads over are not begun: the reader's call has to fit as well.
    if (spent + usd > YEAR_LIMITS.usdAYear || (steps && !later.includes(goalId) && mine + usd * (call === "STEPS" ? 2 : 1) > YEAR_LIMITS.stepsUsdAYear)) return { limit: "money a year" };
    return tx.yearCall.create({ data: { userId, goalId, call, usd, at: now }, select: { id: true } });
  });
}

export type Advanced = { did: number; stopped: "NOTHING" | "WAIT" | "TIME" | "LIMIT" | "GONE"; error?: string };
/** `until`: no call is begun after it. `max`: at most this many pieces. */
export async function advanceGoal(userId: string, goalId: string, opts: { until: Date; max?: number; share?: number }, deps: YearDeps = {}): Promise<Advanced> {
  let did = 0;
  let error: string | undefined;
  for (;;) {
    const now = dbNow(deps);
    if (now >= opts.until || did >= (opts.max ?? 12)) return { did, stopped: "TIME", error };
    const f = await loadFacts(userId, goalId, opts.share, todayKey(dbNow(deps)));
    if (!f) return { did, stopped: "GONE" };
    const w = nextWork(f, now);
    // Still waiting after an earlier run's failure: what that one was told holds.
    if (w === null || w === "WAIT") return { did, stopped: w ?? "NOTHING", error: error ?? (w !== null && f.work.some((x) => !x.doneAt && x.leaseUntil && x.leaseUntil > now) ? null : w && f.work.find((x) => !x.doneAt && x.nextAt && x.nextAt > now)?.error) ?? undefined };
    const held = await claim(goalId, f.goal.rev, w, now);
    // Somebody took it between the read and now: what is due is read again, and it says WAIT.
    if (!held) { did++; continue; }
    const j = jobOf(f, w, now);
    const mine = { goalId, call: w.call, period: w.period, rev: f.goal.rev, lease: held.lease };
    const letGo = (data: Prisma.YearWorkUpdateManyMutationInput) => prisma.yearWork.updateMany({ where: mine, data: { lease: null, leaseUntil: null, ...data } });
    if (!j) {
      // Nothing to ask: what it was for is gone.
      await letGo({ doneAt: now });
      continue;
    }
    if ("plain" in j) {
      await saveWork(mine, j.plain, now);
      continue;
    }
    const note = (j.note ?? "") + (held.note ? retryNote(held.note) : "");
    const call = await reserveCall(userId, goalId, w.call, mostOf(j.req, note), now);
    if ("limit" in call) {
      await letGo({ tries: { decrement: 1 }, nextAt: new Date(now.getTime() + 60 * 60_000), error: `limit: ${call.limit}` });
      return { did, stopped: "LIMIT", error: call.limit };
    }
    let reply: YearReply;
    try {
      reply = await (deps.ask ?? askGemini)(j.req, note, FIRST_SEED + held.tries - 1 + (held.slow ? held.misses : 0));
    } catch (err) {
      reply = { ok: false, raw: null, error: err instanceof Error ? err.message : "no answer", used: null };
    }
    did++;
    // None at all is no fault of the piece's: it keeps its tries, and is asked for again within hours.
    if (!reply.ok) {
      const misses = held.misses + 1;
      await prisma.yearCall.update({ where: { id: call.id }, data: { ok: false, ...(reply.used ? { usd: usdOf(reply.used.tokensIn, reply.used.tokensOut), ...reply.used } : {}) } });
      console.warn(`year goals: ${w.call} ${w.period} had no answer (${misses} in a row): ${reply.error.slice(0, 300)}`);
      // The count comes before everything, with the person waiting: one that took too long is asked for again at once.
      const soon = w.call === "SIZE" && misses < SIZE_TRIES && ownMiss(reply.error);
      await letGo({ tries: { decrement: 1 }, misses, nextAt: new Date(dbNow(deps).getTime() + (soon ? 0 : missMs(misses))), error: reply.error.slice(0, 300) });
      if (w.call === "SIZE" && ownMiss(reply.error)) continue;
      return { did, stopped: "WAIT", error: reply.error };
    }
    const out = j.read(reply.raw, held.tries >= 2);
    await prisma.yearCall.update({ where: { id: call.id }, data: { ok: out.ok, ...(reply.used ? { usd: usdOf(reply.used.tokensIn, reply.used.tokensOut), tokensIn: reply.used.tokensIn, tokensOut: reply.used.tokensOut } : {}) } });
    const then = dbNow(deps);
    if (!out.ok) {
      error = out.error;
      console.warn(`year goals: ${w.call} ${w.period} was refused (try ${held.tries}): ${error.slice(0, 300)}`);
      // Asked again at once, told why; then later and later.
      await letGo({ nextAt: new Date(then.getTime() + backoffMs(held.tries)), misses: 0, note: error.slice(0, 1500), error: error.slice(0, 300) });
      continue;
    }
    let after: (() => Promise<void>) | void;
    try {
      after = await saveWork(mine, j.save(out.value), then);
      error = undefined;
    } catch (err) {
      // Paid for and not saved: once more, later.
      console.error(`year goals: ${w.call} ${w.period} was not saved.`, err);
      await letGo({ nextAt: new Date(then.getTime() + backoffMs(held.tries + 1)), error: "not saved" }).catch(() => undefined);
      return { did, stopped: "WAIT", error: "not saved" };
    }
    // Waited for: a host may stop this process as soon as it has answered.
    if (after) await (deps.later ? deps.later(after) : after().catch((err) => console.error("year goals: the work after a save failed (it is saved).", err)));
  }
}

/** Saves what was made, if it is still this run's and the goal still as it was. */
async function saveWork(mine: { goalId: string; call: string; period: string; rev: number; lease: string }, save: Save, now: Date): Promise<(() => Promise<void>) | void> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "YearGoal" WHERE id = ${mine.goalId} FOR UPDATE`;
      const goal = await tx.yearGoal.findUnique({ where: { id: mine.goalId }, select: { rev: true, state: true } });
      // Put away or changed meanwhile: nothing is saved, and the piece is due again when the goal is back.
      const on = goal !== null && goal.rev === mine.rev && (goal.state === "LIVE" || goal.state === "DRAFT");
      const { count } = await tx.yearWork.updateMany({ where: { ...mine, doneAt: null }, data: on ? { doneAt: now, lease: null, leaseUntil: null, note: "", error: null } : { lease: null, leaseUntil: null } });
      if (!count || !on) return;
      return save(tx, now);
    },
    { maxWait: 10_000, timeout: 30_000 }
  );
}
