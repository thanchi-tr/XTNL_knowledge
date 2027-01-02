/**
 * The year's goals as the user sets them: one main and two side goals a year (year-goal.ts has the rules).
 *
 *   createYearGoal(…)    the user's own words in a free place; Gemini then asks or frames it (year-goal-work.ts)
 *   answerYearGoal(…)    the answers to its questions
 *   chooseYearGoal(…)    it is too big for the year: this year's part, or all of it anyway, and the time it gets
 *   confirmYearGoal(…)   "Start my year": its months are made, its days begin tomorrow, and the older main goal and roadmap
 *                        leave the day, kept as they are
 *   changeYearGoal(…)    days and hours at once; its words or its proof, and what is still to come is planned again
 *   setAway(…)           days off: nothing is asked and nothing is late
 *   putAway(…)           its place is free again; bringBack(…) while it still is
 *   loadYear(…)          every goal of the year as the pages show it
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { invalidate } from "./cache";
import { addDays, daysBetween, todayKey, type DayKey } from "./life-day";
import * as Y from "./year-goal";
import { isMissingYearTable, lockGoal, proofNote, syncYearGoal, YEAR_GONE, type YearResult } from "./year-goal-day";
import { awayNow, servedOn } from "./year-goal-line";
import { isPlanned, refigured, type Frame } from "./year-goal-plan";
import { GOAL_NEEDS_PEOPLE } from "./goal-own";
import { needsPeople } from "./mind-support";
import { chooseAnew, dayGone, goneBy, lookAt, longDays, roadFor, roadOf, type Choice, type Road } from "./year-goal-size";
import { answersOf, askedOf, fullOf, LEFT_OUT, offerTaken, timesOf, awayOf, frameOf, questionsOf, spanOf, startOf, timeIn, yearOf as yearFrom, type GoalRow, type MonthRow } from "./year-goal-view";

const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const TX = { maxWait: 10_000, timeout: 20_000 } as const;
const NOT_SAVED = "That didn't save. Try again.";
async function saving<T>(what: string, work: () => Promise<YearResult<T>>): Promise<YearResult<T>> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { ok: false, error: PLACE_TAKEN };
    if (!isMissingYearTable(err)) console.error(`year goals: ${what} was not saved.`, err);
    return { ok: false, error: NOT_SAVED };
  } finally {
    invalidate("life", "progress");
  }
}

// ── What the user types ─────────────────────────────────────────────────────

export const WORDS_MAX = 600;
export const LINE_MAX = 400;
export const HOURS = { least: 0.5, most: 40 } as const;
/** Days off in one go, in days. */
export const AWAY_MOST = 92;
const UNKNOWN = "I don't know.";
export const PLACE_TAKEN = "That place has a goal already. Put it away first.";
export interface YearForm { slot: number; words: string; reason: string; level: string; limits: string; hoursPerWeek: number; days: number[]; /** Minutes by weekday, where the days differ. */ times?: Y.DayTimes | null }
const text = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[^\S\n]+/g, " ").trim() : "").slice(0, n);
const daysFrom = (v: unknown): number[] => [...new Set((Array.isArray(v) ? v : []).filter((d): d is number => Number.isInteger(d) && d >= 1 && d <= 7))].sort((a, b) => a - b);
const TIMES_WRONG = `Say how long you have on each day you chose, between 10 minutes and ${Y.LONGEST_SITTING / 60} hours.`;
/** Each chosen day's own minutes; null when none were given, or they are what the week's hours come to anyway. An error when a day has none: dropped in silence, a Saturday would become an evening. */
function timesFrom(v: unknown, days: readonly number[], hoursPerWeek: number | null): { times: Y.DayTimes | null } | { error: string } {
  // More than two hours a day without a word on each: they are as long as the week's hours make them, and none is lost.
  if (!v || typeof v !== "object") return { times: hoursPerWeek === null ? null : longDays(hoursPerWeek, days) };
  const own = days.map((d) => Math.round(Number((v as Record<string, unknown>)[d]) / 5) * 5);
  if (own.some((n) => !Number.isFinite(n) || n < 10 || n > Y.LONGEST_SITTING)) return { error: TIMES_WRONG };
  if (!own.length || (hoursPerWeek !== null && own.every((n) => n === Y.minutesOf(hoursPerWeek, days.length)))) return { times: null };
  return { times: Object.fromEntries(days.map((d, i) => [d, own[i]])) };
}
const timesRow = (times: Y.DayTimes | null): { q: string; a: string }[] => (times ? [{ q: Y.TIMES_ASKED, a: Y.timesWords(times) }] : []);
const hoursFrom = (v: unknown): number | null => (typeof v === "number" && v >= HOURS.least && v <= HOURS.most ? Math.round(v * 2) / 2 : null);
export function readForm(raw: unknown): YearResult<YearForm> {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const f = { slot: r.slot, words: text(r.words, WORDS_MAX), reason: text(r.reason, LINE_MAX), level: text(r.level, LINE_MAX), limits: text(r.limits, LINE_MAX), hoursPerWeek: hoursFrom(r.hoursPerWeek), days: daysFrom(r.days) };
  if (!Y.isSlot(f.slot)) return { ok: false, error: NOT_SAVED };
  if (f.words.length < 3) return { ok: false, error: "Say what should be true by the end of the year." };
  if (f.hoursPerWeek === null) return { ok: false, error: `Between ${HOURS.least} and ${HOURS.most} hours a week.` };
  if (f.days.length === 0) return { ok: false, error: "Choose at least one day." };
  const t = timesFrom(r.times, f.days, f.hoursPerWeek);
  if ("error" in t) return { ok: false, error: t.error };
  return { ok: true, value: { ...f, slot: f.slot, hoursPerWeek: f.hoursPerWeek, times: t.times } };
}

/** The year a new goal is for: a place is taken in a year by a goal of it that was started and not put away. */
export async function yearOf(userId: string, slot: number, today: DayKey): Promise<{ year: number; start: DayKey }> {
  const y = Number(today.slice(0, 4));
  const held = await prisma.yearGoal.count({ where: { userId, slot, year: y, state: { in: ["LIVE", "CLOSED"] } } });
  return Y.yearFor(today, () => held > 0);
}

export async function createYearGoal(userId: string, raw: unknown, now = new Date()): Promise<YearResult<{ id: string }>> {
  const f = readForm(raw);
  if (!f.ok) return f;
  if (needsPeople([f.value.words, f.value.reason, f.value.level, f.value.limits].join("\n"))) return { ok: false, error: GOAL_NEEDS_PEOPLE };
  return saving("a new goal", async () => {
    const { year } = await yearOf(userId, f.value.slot, todayKey(now));
    if (await prisma.yearGoal.count({ where: { userId, year, slot: f.value.slot, state: { in: ["LIVE", "CLOSED"] } } })) return { ok: false, error: PLACE_TAKEN };
    // A place has one draft, whichever year it was begun in.
    const had = await prisma.yearGoal.findFirst({ where: { userId, slot: f.value.slot, state: "DRAFT" }, orderBy: { createdAt: "desc" } });
    // Sent twice: the same goal, when every line of it is the same.
    const { times, ...lines } = f.value;
    const answers = timesRow(times ?? null);
    const same = had && had.year === year && ["SIZE", "FRAME", "CHOOSE"].includes(had.phase) && (["words", "reason", "level", "limits", "hoursPerWeek"] as const).every((k) => had[k] === f.value[k]) && had.days.join() === f.value.days.join() && JSON.stringify(timesOf(had)) === JSON.stringify(times ?? null);
    if (same) return { ok: true, value: { id: had.id } };
    // A draft is written over: nothing has been planned on it.
    if (had) {
      // The same wish in the same words keeps what was asked and answered of it; where nothing it was counted from changed, the count as well.
      // "on guitar" and "on piano" are other wishes: an answer stays only with the very words it was given to.
      const line = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const kept = line(had.words) === line(f.value.words) && line(had.level) === line(f.value.level) ? askedOf(had).filter((x) => x.a !== UNKNOWN) : [];
      const counted = (["words", "reason", "level", "limits"] as const).every((k) => had[k] === f.value[k]) ? roadOf(had) : null;
      const next = { ...had, ...lines, year, answers: [...answers, ...kept] };
      const data = counted ? afterCount(next, counted, null, now) : { phase: "SIZE", frame: Prisma.DbNull };
      const { count } = await prisma.yearGoal.updateMany({ where: { id: had.id, state: "DRAFT" }, data: { ...lines, year, answers: json(next.answers), questions: Prisma.DbNull, ...data, rev: { increment: 1 } } });
      return count ? { ok: true, value: { id: had.id } } : { ok: false, error: PLACE_TAKEN };
    }
    const row = await prisma.yearGoal.create({ data: { userId, year, ...lines, answers, phase: "SIZE" }, select: { id: true } });
    return { ok: true, value: { id: row.id } };
  });
}

/** Where a counted goal goes from here: to its frame, or first to the person, when it is too big and nothing was chosen. */
function afterCount(g: GoalRow, was: Road, choice: Choice, now: Date): { phase: string; frame: Prisma.InputJsonValue } {
  const [from, year] = [startOf(g, todayKey(now)), yearFrom(g, todayKey(now))];
  const road = roadFor(was.size, timeIn(g), from, year, choice);
  return { phase: lookAt(was.size, timeIn(g), from, year).verdict === "BIG" && road.choice === null ? "CHOOSE" : "FRAME", frame: json({ road }) };
}
export interface YearChoice { /** AGAIN: back to the choice, from the goal as it was framed. */ choice?: unknown; hoursPerWeek?: unknown; days?: unknown; times?: unknown }
/** The time is changed in the same go, and worked out by code: nothing is counted again. */
export async function chooseYearGoal(userId: string, id: string, c: YearChoice, now = new Date()): Promise<YearResult> {
  const again = c.choice === "AGAIN";
  if (!again && c.choice !== "PART" && c.choice !== "ALL") return { ok: false, error: NOT_SAVED };
  return saving("the choice", () =>
    prisma.$transaction(async (tx): Promise<YearResult> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId, state: "DRAFT" } });
      const was = g && roadOf(g);
      if (!g || !was) return { ok: false, error: YEAR_GONE };
      if (again) {
        if (g.phase === "CONFIRM") await tx.yearGoal.update({ where: { id }, data: { phase: "CHOOSE", frame: json({ road: { ...was, choice: null, part: null } }), rev: { increment: 1 } } });
        return { ok: true, value: null };
      }
      // Sent twice: it is chosen.
      if (g.phase !== "CHOOSE") return { ok: true, value: null };
      const days = c.days === undefined ? g.days : daysFrom(c.days);
      const hours = c.hoursPerWeek === undefined ? g.hoursPerWeek : hoursFrom(c.hoursPerWeek);
      if (days.length === 0) return { ok: false, error: "Choose at least one day." };
      if (hours === null) return { ok: false, error: `Between ${HOURS.least} and ${HOURS.most} hours a week.` };
      const given = c.times === undefined && days.join() === g.days.join() && hours === g.hoursPerWeek ? { times: timesOf(g) } : timesFrom(c.times, days, hours);
      if ("error" in given) return { ok: false, error: given.error };
      const next = { ...g, days, hoursPerWeek: hours, answers: [...timesRow(given.times), ...askedOf(g)] as Prisma.JsonValue };
      const { phase, frame } = afterCount(next, was, c.choice as Choice, now);
      await tx.yearGoal.update({ where: { id }, data: { days, hoursPerWeek: hours, answers: json(next.answers), phase, frame, questions: Prisma.DbNull, rev: { increment: 1 } } });
      return { ok: true, value: null };
    }, TX)
  );
}

/** `answers`: one for each question, in order; one left empty is said to be so, and never asked again. */
export async function answerYearGoal(userId: string, id: string, answers: unknown): Promise<YearResult> {
  const said = (Array.isArray(answers) ? answers : []).map((a) => text(a, LINE_MAX));
  if (needsPeople(said.join("\n"))) return { ok: false, error: GOAL_NEEDS_PEOPLE };
  return saving("the answers", () =>
    prisma.$transaction(async (tx): Promise<YearResult> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId, state: "DRAFT" } });
      if (!g) return { ok: false, error: YEAR_GONE };
      if (g.phase !== "ASK") return { ok: true, value: null };
      const given = questionsOf(g).map((q, i) => ({ q: q.text, a: said[i] || UNKNOWN }));
      await tx.yearGoal.update({ where: { id }, data: { answers: json([...answersOf(g), ...given]), questions: Prisma.DbNull, phase: roadOf(g) ? "FRAME" : "SIZE" } });
      return { ok: true, value: null };
    }, TX)
  );
}

// ── Its frame, and starting ─────────────────────────────────────────────────

export interface FrameEdit { result?: unknown; because?: unknown; proof?: unknown; name?: unknown; /** The needs left out, by number from 1. */ leave?: unknown; /** False: nothing small beside the steps. */ early?: unknown }
/** The user's own hand on a line of it. Null: a line can't be empty. */
function edited(f: Frame, e: FrameEdit): Frame | null {
  const flat = (s: string): string => s.replace(/\s+/g, " ").trim();
  // The same words with other spaces are the same line: a plain edit never plans the year again.
  const line = (v: unknown, was: string, n: number): string => { if (v === undefined) return was; const t = flat(typeof v === "string" ? v : "").slice(0, n).trim(); return t === flat(was) ? was : t; };
  const out = { ...f, result: line(e.result, f.result, Y.RESULT_MAX), because: line(e.because, f.because, Y.WHY_MAX), proof: line(e.proof, f.proof, Y.PROOF_MAX), name: line(e.name, f.name, 40) };
  const leave = Array.isArray(e.leave) && f.needs?.length ? new Set(e.leave.filter((n): n is number => Number.isInteger(n))) : null;
  if (leave) out.needs = f.needs!.map((n, k) => (n.have === "YES" ? n : { ...n, out: leave.has(k + 1) ? n.out || LEFT_OUT : "" }));
  if (e.early === false) delete out.early;
  if (leave && !out.needs!.some(isPlanned)) return null;
  if (out.result !== f.result && out.road) out.road = { ...out.road, edited: true };
  return out.result && out.because && out.proof && out.name ? refigured(out, f) : null;
}
/** The same words the first form stops at are stopped here. */
const needsHelp = (f: Frame, limits = ""): boolean => needsPeople([f.result, f.because, f.proof, f.name, limits].join("\n"));
const EMPTY_LINE = "Every line needs words: the result, why it matters and how you show it.";

export async function confirmYearGoal(userId: string, id: string, e: FrameEdit = {}, now = new Date()): Promise<YearResult> {
  const today = todayKey(now);
  const r = await saving("the start of a goal", () =>
    prisma.$transaction(async (tx): Promise<YearResult<{ started: boolean }>> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId } });
      if (g?.state === "LIVE") return { ok: true, value: { started: false } };
      const was = g && g.state === "DRAFT" && g.phase === "CONFIRM" ? frameOf(g) : null;
      if (!g || !was) return { ok: false, error: YEAR_GONE };
      const frame = edited(was, e);
      if (!frame) return { ok: false, error: EMPTY_LINE };
      if (needsHelp(frame)) return { ok: false, error: GOAL_NEEDS_PEOPLE };
      // A draft left lying is for the year a goal set up today is for.
      const held = await tx.yearGoal.findMany({ where: { userId, slot: g.slot, state: { in: ["LIVE", "CLOSED"] } }, select: { year: true } });
      const { year } = Y.yearFor(today, (y) => held.some((h) => h.year === y));
      if (held.some((h) => h.year === year)) return { ok: false, error: PLACE_TAKEN };
      const road = roadOf(g);
      if (road) {
        // A draft that lay a while, or is for another year now: what has stopped fitting is chosen once more, and the person is told
        // why. Anything else starts as it was framed.
        const moved = { ...g, year } as GoalRow;
        const from = startOf(moved, today);
        // …unless they wrote the year's end themselves just now: what they typed is never thrown away.
        const gone = dayGone(road, lookAt(road.size, timeIn(moved), from, year));
        if (!(road.year === year && frame.road?.edited && !gone) && chooseAnew(road, timeIn(moved), from, year)) {
          // Anything else they typed is for a year that will be framed anew: said, and left standing in the form.
          if (JSON.stringify(frame) !== JSON.stringify(was)) return { ok: false, error: road.year === year && gone ? "The day this was for has passed. Choose again first, or change your words." : road.year === year ? "Less of the year is left than when this was counted. Choose again first, or write a smaller result." : `This is a goal for ${year} now. Choose again first.` };
          const again = roadFor(road.size, timeIn(moved), from, year, null);
          await tx.yearGoal.update({ where: { id }, data: { year, phase: "CHOOSE", frame: json({ road: again, moved: road.year !== year ? "YEAR" : gone ? "DAY" : "LESS" }), questions: Prisma.DbNull, rev: { increment: 1 } } });
          return { ok: true, value: { started: false } };
        }
        if (road.year !== year) frame.road = { ...roadFor(road.size, timeIn(moved), from, year, road.choice), ...(frame.road?.edited ? { edited: true as const } : {}) };
      }
      const before = held.some((h) => h.year === year - 1);
      // It starts when it is started, not when it was written; next year's goal waits for that year when this one's place is in use.
      const tomorrow = addDays(today, 1);
      const first = `${year}-01-01`;
      const start = tomorrow < first && before ? first : tomorrow;
      const months = Y.makeMonths(year, start, { slot: g.slot, kind: frame.kind, days: g.days });
      if (months.length === 0) return { ok: false, error: "This year is over. Write the goal for the new one." };
      await tx.yearGoal.update({ where: { id }, data: { state: "LIVE", phase: "LIVE", year, frame: json(frame), fieldName: frame.name, fromDay: start, toDay: months[months.length - 1].to } });
      await tx.yearMonth.createMany({ data: months.map((m) => ({ goalId: id, no: m.no, quarter: m.quarter, closes: m.closes, fromDay: m.from, toDay: m.to, draft: {} })), skipDuplicates: true });
      // One goal system has the day: what stood there before is kept, and out of it.
      await tx.goalPlan.updateMany({ where: { userId, mainAt: { not: null } }, data: { mainAt: null } });
      return { ok: true, value: { started: true } };
    }, TX)
  );
  return r.ok ? { ok: true, value: null } : r;
}

// ── Changing it ─────────────────────────────────────────────────────────────

export interface YearChange extends FrameEdit { /** Minutes by weekday; null when every day is the same. */ times?: unknown; days?: unknown; hoursPerWeek?: unknown; limits?: unknown; muted?: unknown; hideWords?: unknown }
export async function changeYearGoal(userId: string, id: string, c: YearChange, now = new Date()): Promise<YearResult> {
  const today = todayKey(now);
  const days = c.days === undefined ? null : daysFrom(c.days);
  const hours = c.hoursPerWeek === undefined ? undefined : hoursFrom(c.hoursPerWeek);
  if (days?.length === 0) return { ok: false, error: "Choose at least one day." };
  if (hours === null) return { ok: false, error: `Between ${HOURS.least} and ${HOURS.most} hours a week.` };
  const r = await saving("a change", () =>
    prisma.$transaction(async (tx): Promise<YearResult> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId, state: "LIVE" } });
      const was = g && frameOf(g);
      if (!g || !was) return { ok: false, error: YEAR_GONE };
      const frame = edited(was, c);
      if (!frame) return { ok: false, error: EMPTY_LINE };
      const limits = c.limits === undefined ? g.limits : text(c.limits, LINE_MAX);
      if (needsHelp(frame, limits)) return { ok: false, error: GOAL_NEEDS_PEOPLE };
      const nowDays = days ?? g.days;
      const nowHours = hours ?? g.hoursPerWeek;
      const given = c.times === undefined ? null : timesFrom(c.times, nowDays, nowHours);
      if (given && "error" in given) return { ok: false, error: given.error };
      const outs = (f: Frame): string => JSON.stringify((f.needs ?? []).map((n) => n.out !== ""));
      // What it takes is part of the aim: one thing more or less to train is another plan.
      const aim = outs(frame) !== outs(was) || frame.result !== was.result || frame.proof !== was.proof || limits !== g.limits;
      const cards = frame.result !== was.result || frame.proof !== was.proof ? { cardsAt: null, cardIds: [] } : {};
      // Times given for other days or other hours are those no more.
      const moved = (days !== null && days.join() !== g.days.join()) || (hours !== undefined && hours !== g.hoursPerWeek);
      const times = given ? given.times : moved ? longDays(nowHours, nowDays) : timesOf(g);
      const retimed = JSON.stringify(times) !== JSON.stringify(timesOf(g));
      const pace = retimed || (days !== null && days.join() !== g.days.join()) || (hours !== undefined && hours !== g.hoursPerWeek);
      if (pace && frame.road && g.fromDay && today > g.fromDay) frame.road = { ...frame.road, done: { hours: goneBy(frame.road, timeIn(g), g.fromDay, today), to: today } };
      await tx.yearGoal.update({
        where: { id },
        data: {
          frame: json(frame), limits, fieldName: g.fieldName ?? frame.name,
          ...(days ? { days } : {}), ...(hours !== undefined ? { hoursPerWeek: hours } : {}),
          ...(typeof c.muted === "boolean" ? { muted: c.muted } : {}), ...(typeof c.hideWords === "boolean" ? { hideWords: c.hideWords } : {}),
          ...(retimed ? { answers: json([...timesRow(times), ...askedOf(g)]) } : {}),
          ...(pace ? { staleAt: now } : {}),
          // Another aim is another plan: what is under way for the old one doesn't save, and what is to come is made again.
          ...(aim ? { rev: { increment: 1 }, quarters: Prisma.DbNull, staleAt: null } : {}),
        },
      });
      if (aim) {
        await tx.yearMonth.updateMany({ where: { goalId: id, toDay: { gte: today }, state: { in: ["PLANNED", "OPEN"] } }, data: { full: Prisma.DbNull, draft: {}, ...cards } });
        await tx.yearStep.updateMany({ where: { goalId: id, state: "WAITING" }, data: { state: "DROPPED", note: "the goal was changed" } });
      }
      return { ok: true, value: null };
    }, TX)
  );
  if (r.ok) await syncYearGoal(userId, id, now).catch((err) => console.error("year goals: Today was not brought in line with a change.", err));
  return r;
}

/** Other words for what nobody can meet: taken into every proof ahead that has the old ones, or put aside. The plan stays as it is. */
export async function answerOffer(userId: string, id: string, no: number, take: boolean): Promise<YearResult> {
  return saving("the words of a proof", () =>
    prisma.$transaction(async (tx): Promise<YearResult> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId, state: "LIVE" } });
      const months = g ? await tx.yearMonth.findMany({ where: { goalId: id }, orderBy: { no: "asc" } }) : [];
      const m = months.find((x) => x.no === no);
      const full = m && fullOf(m);
      if (!g || !m || !full) return { ok: false, error: YEAR_GONE };
      // Answered already, here or on the phone.
      if (!full.offer) return { ok: true, value: null };
      if (take) {
        const to = offerTaken(g, months, no, full.offer);
        await tx.yearGoal.update({ where: { id }, data: { frame: json(to.frame), quarters: json(to.quarters) } });
        // What is being planned this minute was asked for with the old words: it is asked for again.
        await tx.yearWork.updateMany({ where: { goalId: id, doneAt: null, leaseUntil: { not: null }, call: { in: ["YEAR", "QUARTER", "PLAN", "MONTH"] } }, data: { lease: null, leaseUntil: null, tries: { decrement: 1 } } });
        // A test that stands on Today already says the new ones too.
        for (const x of months.filter((y) => y.taskTry > 0)) {
          const now = to.months.find((y) => y.id === x.id);
          if (now) await tx.taskTemplate.updateMany({ where: { userId, captureKey: Y.proofKey(id, x.no, x.taskTry), archivedAt: null, completedAt: null }, data: { note: proofNote(g, { ...x, full: now.full, draft: now.draft } as MonthRow) } });
        }
        for (const x of to.months) await tx.yearMonth.update({ where: { id: x.id }, data: { ...(x.full ? { full: json(x.full) } : {}), ...(x.draft ? { draft: json(x.draft) } : {}) } });
      }
      const now = await tx.yearMonth.findUniqueOrThrow({ where: { id: m.id }, select: { full: true } });
      const rest = { ...fullOf(now)! };
      delete rest.offer;
      await tx.yearMonth.update({ where: { id: m.id }, data: { full: json(rest) } });
      return { ok: true, value: null };
    }, TX)
  );
}

/** `until`: the last day off; null ends it now. */
export async function setAway(userId: string, id: string, until: DayKey | null, now = new Date(), from?: DayKey): Promise<YearResult> {
  const today = todayKey(now);
  const r = await saving("days off", () =>
    prisma.$transaction(async (tx): Promise<YearResult> => {
      await lockGoal(tx, id);
      const g = await tx.yearGoal.findFirst({ where: { id, userId, state: "LIVE" } });
      if (!g || !g.toDay) return { ok: false, error: YEAR_GONE };
      // What is over of the days off stays: months gone by are read with them.
      const past = awayOf(g).flatMap((a) => (a.from >= today ? [] : [{ from: a.from, to: a.to < today ? a.to : addDays(today, -1) }]));
      if (until === null) {
        await tx.yearGoal.update({ where: { id }, data: { away: json(past) } });
        return { ok: true, value: null };
      }
      const begins = from && from > today ? from : today;
      if (![begins, until].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || until < begins || begins > g.toDay || daysBetween(begins, until) > AWAY_MOST) return { ok: false, error: "Days off are at most three months, and the last one isn't before the first." };
      const [steps, months] = await Promise.all([tx.yearStep.findMany({ where: { goalId: id, doneDay: today } }), tx.yearMonth.findMany({ where: { goalId: id } })]);
      // Today's is done already: it stays, and the days off begin tomorrow.
      const first = begins === today && servedOn({ steps, months }, today) && until > today ? addDays(today, 1) : begins;
      await tx.yearGoal.update({ where: { id }, data: { away: json([...past, { from: first, to: until }]) } });
      return { ok: true, value: null };
    }, TX)
  );
  if (r.ok) await syncYearGoal(userId, id, now).catch((err) => console.error("year goals: Today was not brought in line with days off.", err));
  return r;
}

export async function putAway(userId: string, id: string, now = new Date()): Promise<YearResult> {
  const r = await saving("putting a goal away", async () => {
    const { count } = await prisma.yearGoal.updateMany({ where: { id, userId, state: { in: ["DRAFT", "LIVE"] } }, data: { state: "AWAY", closedAt: now } });
    return count ? { ok: true, value: null } : { ok: false, error: YEAR_GONE };
  });
  if (r.ok) await syncYearGoal(userId, id, now).catch((err) => console.error("year goals: Today was not brought in line.", err));
  return r;
}
export async function bringBack(userId: string, id: string, now = new Date()): Promise<YearResult> {
  const r = await saving("bringing a goal back", async () => {
    const g = await prisma.yearGoal.findFirst({ where: { id, userId, state: "AWAY" } });
    if (!g || (g.toDay !== null && g.toDay < todayKey(now))) return { ok: false, error: YEAR_GONE };
    // The place's own index refuses it when another goal has it (P2002).
    await prisma.yearGoal.update({ where: { id }, data: { state: g.phase === "LIVE" ? "LIVE" : "DRAFT", closedAt: null } });
    return { ok: true, value: null };
  });
  if (r.ok) await syncYearGoal(userId, id, now).catch((err) => console.error("year goals: Today was not brought in line.", err));
  return r;
}

export const isAwayOn = (g: GoalRow, day: DayKey): boolean => awayNow(g, day) !== null;
export { spanOf };
