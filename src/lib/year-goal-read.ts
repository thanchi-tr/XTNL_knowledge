/**
 * The year's goals for the pages: everything they show in one call, and the model's work that a page may start.
 *
 *   yearShares(…)     how much sooner each goal's proofs come (the head start), by goal id; none when it can't be read
 *   loadYearToday(…)  Today brought in line first, then what each goal asks for: Now's read. Null before the tables exist
 *   yearBriefs(…)     the same goals in a few words, for the pages that only mention them; it writes nothing
 *   loadYear(…)       the year page
 *   runYearGoal(…)    one piece of the model's work (/api/year/run); workAfter(…) the same, after a page was shown
 */
import { prisma } from "./prisma";
import { hasGeminiKey } from "./gemini";
import { todayKey, type DayKey } from "./life-day";
import { vapidFor } from "./push-server";
import { settlementWritesEnabled } from "./settlement";
import * as Y from "./year-goal";
import { isMissingYearTable, syncYearDay, syncYearGoal, yearShares } from "./year-goal-day";
import type { Line } from "./year-goal-line";
import { briefOf, cardOf, draftOf, endOf, todayOf, type DraftCard, type GoalCard, type YearBrief, type YearEnd, type YearToday } from "./year-goal-page";
import { prepareYear } from "./year-goal-send";
import { frameOf } from "./year-goal-view";
import { advanceGoal, type Advanced } from "./year-goal-work";

export { yearShares };

export interface YearDayView {
  /** A goal of the year stands: the older goals ask for nothing now. */
  stands: boolean;
  /** What the main goal is, in its own words; null without one. */
  main: string | null;
  today: YearToday[];
  /** The main goal at the day's end; null without one. */
  end: YearEnd | null;
  /** One is being set up. */
  draft: boolean;
  /** The year a main goal set now is for, and the first place that is free: none when all three are taken. */
  year: number;
  open: { slot: number; year: number } | null;
  /** The key messages are sent with, while a goal is to be sent each morning; else null. */
  pushKey: string | null;
}
const NO_YEAR = (now: Date): YearDayView => ({ stands: false, main: null, today: [], end: null, draft: false, year: Number(todayKey(now).slice(0, 4)), open: null, pushKey: null });
export async function loadYearToday(userId: string, now = new Date()): Promise<YearDayView> {
  const today = todayKey(now);
  try {
    const shares = await yearShares(userId, now);
    const lines = await syncYearDay(userId, now, shares);
    const rows = await prisma.yearGoal.findMany({ where: { userId, state: { not: "AWAY" } }, select: { slot: true, year: true, state: true } });
    const main = lines.find((l) => l.goal.slot === 0);
    const key = lines.some((l) => !l.goal.muted) ? await vapidFor() : null;
    const places = Y.SLOTS.map((slot) => ({ slot, year: Y.yearFor(today, (y) => rows.some((r) => r.slot === slot && r.year === y)).year }));
    return {
      stands: lines.length > 0, main: (main && frameOf(main.goal)?.result) ?? null,
      today: lines.flatMap((l) => todayOf(l, today) ?? []).sort((a, b) => a.slot - b.slot),
      end: main ? endOf(main, today, shares[main.goal.id] ?? 0) : null,
      draft: rows.some((r) => r.state === "DRAFT"), year: places[0].year,
      open: places.find((p) => !rows.some((r) => r.slot === p.slot && (r.state === "DRAFT" || r.year === p.year))) ?? null,
      pushKey: key?.publicKey ?? null,
    };
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: today was not read.", err);
    return NO_YEAR(now);
  }
}

/** The goals under way, the main one first. None before the tables exist or when they can't be read. */
export async function yearBriefs(userId: string, now = new Date()): Promise<YearBrief[]> {
  const today = todayKey(now);
  try {
    const rows = await prisma.yearGoal.findMany({
      where: { userId, state: "LIVE", toDay: { gte: today } },
      orderBy: [{ slot: "asc" }, { year: "asc" }],
      include: { months: { orderBy: { no: "asc" } }, steps: { where: { state: "DONE" }, select: { monthNo: true, doneDay: true } } },
    });
    // One for each place: in December next year's goal may be set beside this year's.
    return rows.filter((g, i) => rows.findIndex((x) => x.slot === g.slot) === i).flatMap((g) => briefOf(g, g.months, g.steps, today) ?? []);
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: they were not read.", err);
    return [];
  }
}

export interface SentView { id: string; slot: number; goal: string; level: string; day: DayKey; title: string; body: string; because: string }
export interface YearPlace {
  slot: number;
  /** The year a goal set here now would be for. */
  year: number;
  live: GoalCard | null;
  /** Next year's, set in December while this year's is still on. */
  next: GoalCard | null;
  draft: DraftCard | null;
  /** A new goal may be written here. */
  open: boolean;
  /** Days to start with, for the user to change. */
  days: number[];
}
export interface YearPageView {
  today: DayKey;
  places: YearPlace[];
  closed: { id: string; year: number; slot: number; name: string; result: string; passed: number; months: number; reached: boolean }[];
  put: { id: string; slot: number; year: number; name: string; free: boolean }[];
  sent: SentView[];
  /** Goals of the kind before these. */
  older: number;
  canPlan: boolean;
  pushKey: string | null;
}

const SENT_MOST = 60;
/** Null when the tables aren't there yet, or nothing could be read. */
export async function loadYear(userId: string, now = new Date()): Promise<YearPageView | null> {
  const today = todayKey(now);
  try {
    const shares = await yearShares(userId, now);
    const lines = await syncYearDay(userId, now, shares);
    const [rows, notes, done, older, key] = await Promise.all([
      prisma.yearGoal.findMany({ where: { userId }, orderBy: [{ year: "desc" }, { slot: "asc" }], include: { months: { select: { state: true, closes: true } } } }),
      prisma.yearNote.findMany({ where: { userId, dueDay: { lte: today } }, orderBy: [{ dueDay: "desc" }, { createdAt: "desc" }], take: SENT_MOST, include: { goal: { select: { slot: true, frame: true } } } }),
      prisma.yearStep.groupBy({ by: ["goalId"], where: { goal: { userId }, state: "DONE" }, _count: true }),
      prisma.goalPlan.count({ where: { userId } }).catch(() => 0),
      vapidFor(),
    ]);
    const counts = new Map(done.map((d) => [d.goalId, d._count]));
    const card = (l: Line): GoalCard | null => cardOf(l, today, shares[l.goal.id] ?? 0, { done: counts.get(l.goal.id) ?? 0 });
    const taken = (slot: number, year: number): boolean => rows.some((r) => r.slot === slot && r.year === year && r.state !== "AWAY");
    const daysOf = (slot: number): number[] => lines.find((l) => l.goal.slot === slot)?.goal.days ?? rows.find((r) => r.slot === slot && r.state === "DRAFT")?.days ?? [];
    return {
      today,
      places: Y.SLOTS.map((slot) => {
        const mine = lines.filter((l) => l.goal.slot === slot);
        const { year } = Y.yearFor(today, (y) => taken(slot, y));
        const draft = rows.find((r) => r.slot === slot && r.state === "DRAFT");
        const on = mine.find((l) => l.goal.toDay !== null && l.goal.toDay >= today) ?? mine[0];
        const after = mine.find((l) => l !== on && l.goal.fromDay !== null && l.goal.fromDay > today);
        return {
          slot, year,
          live: on ? card(on) : null, next: after ? card(after) : null,
          draft: draft ? draftOf(draft, today) : null,
          open: !draft && !taken(slot, year),
          days: Y.proposeDays(slot, null, slot === 0 ? 7 : 2, slot === 0 ? [] : daysOf(0), slot === 0 ? [] : daysOf(slot === 1 ? 2 : 1)),
        };
      }),
      closed: rows.filter((r) => r.state === "CLOSED").map((r) => ({ id: r.id, year: r.year, slot: r.slot, name: frameOf(r)?.name ?? r.words, result: frameOf(r)?.result ?? r.words, passed: r.months.filter((m) => m.state === "PASSED").length, months: r.months.length, reached: r.months.some((m) => m.closes === "YEAR" && m.state === "PASSED") })),
      put: rows.filter((r) => r.state === "AWAY" && r.toDay !== null && r.toDay >= today).map((r) => ({ id: r.id, slot: r.slot, year: r.year, name: frameOf(r)?.name ?? r.words, free: !taken(r.slot, r.year) })),
      sent: notes.map((n) => ({ id: n.id, slot: n.goal.slot, goal: frameOf(n.goal)?.name ?? "", level: n.level, day: n.dueDay, title: n.title, body: n.body, because: n.because })),
      older, canPlan: hasGeminiKey(), pushKey: key?.publicKey ?? null,
    };
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: the page was not read.", err);
    return null;
  }
}

/** Time for one call at its longest and its save, in a route that may run 300 s. */
const ONE_MS = 120_000;
export interface Ran { ok: boolean; /** More is due: ask again. */ more: boolean; /** What is due is being done elsewhere, or was tried a moment ago. */ wait: boolean; error?: string }
const AT_CAP = "Google has stopped answering: your Google project is at its monthly spending cap. Raise it in Google AI Studio, or wait for the new month. The plan goes on by itself then.";
/** What the page is told: whether to ask again, and words for the two stops the user can do something about. What a server said stays in its log. */
export function ranOf(r: Advanced): Ran {
  // The user's own cap at Google: nothing here can raise it, and asking again every few seconds would be no use.
  if (r.stopped === "WAIT" && /spending cap/i.test(r.error ?? "")) return { ok: true, more: false, wait: false, error: AT_CAP };
  // It failed and is tried again within hours: nothing for a page to wait for.
  if (r.stopped === "WAIT" && r.error) return { ok: true, more: false, wait: false, error: "It didn't work this time. It is tried again by itself, and nothing is lost." };
  return { ok: r.stopped !== "GONE", more: r.stopped === "TIME", wait: r.stopped === "WAIT", ...(r.stopped === "LIMIT" ? { error: "That's all the planning for today. It goes on tomorrow." } : {}) };
}
export async function runYearGoal(userId: string, goalId: string, now = new Date()): Promise<Ran> {
  if (!hasGeminiKey()) return { ok: false, more: false, wait: false, error: "Planning isn't set up on this server." };
  try {
    const share = (await yearShares(userId, now))[goalId] ?? 0;
    const r = await advanceGoal(userId, goalId, { until: new Date(now.getTime() + ONE_MS), max: 1, share });
    await syncYearGoal(userId, goalId, new Date(), share, { floor: false });
    return ranOf(r);
  } catch (err) {
    console.error("year goals: a piece of the plan was not made.", err);
    return { ok: false, more: false, wait: true, error: "not made" };
  }
}
/** After a page was shown: what the nightly run would do, on the live site only, so a host that runs no schedule still gets its plan. */
export async function workAfter(userId: string, now = new Date()): Promise<void> {
  if (!hasGeminiKey() || !settlementWritesEnabled(process.env)) return;
  await prepareYear(userId, { now, until: new Date(now.getTime() + ONE_MS), shares: await yearShares(userId, now) }).catch((err) => console.error("year goals: the work after a page failed.", err));
}
