"use server";

/**
 * The year's goals: what the user sets, answers and says (year-goal-server.ts and year-goal-day.ts do the work). None of
 * them calls Gemini: that is POST /api/year/run and the nightly run. Each refreshes the open page with its answer.
 */
import { refresh } from "next/cache";
import { syncGoalDaySafely } from "@/lib/goal-day-server";
import { pauseRoadmapCore } from "@/lib/roadmap-server";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import { anotherStep, answerProof, clearHurt, nextStepNow, sayStep, yearStands, type AnotherWhy, type ProofAnswer, type YearResult } from "@/lib/year-goal-day";
import { sendYear } from "@/lib/year-goal-send";
import { answerOffer, answerYearGoal, bringBack, changeYearGoal, chooseYearGoal, confirmYearGoal, createYearGoal, putAway, setAway, type FrameEdit, type YearChange, type YearChoice, type YearForm } from "@/lib/year-goal-server";

const LOST: { ok: false; error: string } = { ok: false, error: "That didn't save. Try again." };
async function run<T>(what: string, work: (userId: string) => Promise<YearResult<T>>): Promise<YearResult<T>> {
  try {
    const r = await work(getCurrentUserId());
    if (r.ok) refresh();
    return r;
  } catch (err) {
    console.error(`year goals: ${what} failed.`, err);
    return LOST;
  }
}
const isId = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const isNo = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) < 10_000;
const on = <T>(id: unknown, what: string, work: (userId: string, id: string) => Promise<YearResult<T>>): Promise<YearResult<T>> => (isId(id) ? run(what, (userId) => work(userId, id)) : Promise.resolve(LOST));

export async function createYear(form: YearForm): Promise<YearResult<{ id: string }>> {
  return run("a new goal", (userId) => createYearGoal(userId, form));
}
export async function answerYear(id: string, answers: string[]): Promise<YearResult> {
  return on(id, "the answers", (userId, goal) => answerYearGoal(userId, goal, answers));
}
/** A goal too big for the year: this year's part or all of it, with the time it gets; AGAIN goes back to that choice. */
export async function chooseYear(id: string, choice: YearChoice): Promise<YearResult> {
  return on(id, "the choice", (userId, goal) => chooseYearGoal(userId, goal, choice && typeof choice === "object" ? choice : {}));
}
/** "Start my year". An older plan that had the day is paused, kept as it is. */
export async function startYear(id: string, edit: FrameEdit): Promise<YearResult> {
  return on(id, "the start", async (userId, goal) => {
    const r = await confirmYearGoal(userId, goal, edit && typeof edit === "object" ? edit : {});
    if (r.ok) await yearHasTheDay(userId);
    return r;
  });
}
/** One goal system has the day: the older main goal and the roadmap leave it, kept as they are. */
async function yearHasTheDay(userId: string): Promise<void> {
  if (!(await yearStands(userId))) return;
  try {
    await prisma.goalPlan.updateMany({ where: { userId, mainAt: { not: null } }, data: { mainAt: null } });
    await syncGoalDaySafely(userId, { restore: false });
    for (const m of await prisma.roadmap.findMany({ where: { userId, status: "ACTIVE" }, select: { id: true } })) {
      const paused = await pauseRoadmapCore(userId, m.id, { aftercare: "ARCHIVE", reason: "Your year's goals have the day now." }, new Date());
      if (!paused.ok) console.warn(`year goals: a roadmap was not paused: ${paused.error}`);
    }
  } catch (err) {
    console.error("year goals: what had the day before was not taken off it.", err);
  }
}
export async function changeYear(id: string, change: YearChange): Promise<YearResult> {
  return on(id, "a change", (userId, goal) => changeYearGoal(userId, goal, change && typeof change === "object" ? change : {}));
}
/** Days off, both days in them; `to` null: none any more. */
export async function awayYear(id: string, from: string | null, to: string | null): Promise<YearResult> {
  return on(id, "days off", (userId, goal) => setAway(userId, goal, typeof to === "string" ? to : null, new Date(), typeof from === "string" ? from : undefined));
}
export async function putYearAway(id: string): Promise<YearResult> {
  return on(id, "putting a goal away", (userId, goal) => putAway(userId, goal));
}
export async function bringYearBack(id: string): Promise<YearResult> {
  return on(id, "bringing a goal back", async (userId, goal) => {
    const r = await bringBack(userId, goal);
    if (r.ok) await yearHasTheDay(userId);
    return r;
  });
}
/** How the month's proof went. */
export async function proofYear(id: string, no: number, answer: { passed: boolean; figure?: string }): Promise<YearResult<ProofAnswer>> {
  return isNo(no) ? on(id, "a proof", (userId, goal) => answerProof(userId, goal, no, { passed: answer?.passed === true, figure: answer?.figure })) : LOST;
}
/** Other words for what a proof asks that nobody can meet: taken, or left. */
export async function offerYear(id: string, no: number, take: boolean): Promise<YearResult> {
  return isNo(no) ? on(id, "the words of a proof", (userId, goal) => answerOffer(userId, goal, no, take === true)) : LOST;
}
/** How a step went. Either may be left out. */
export async function sayYear(id: string, n: number, a: { said?: string; recorded?: string; open?: boolean }): Promise<YearResult> {
  return isNo(n) ? on(id, "how a step went", (userId, goal) => sayStep(userId, goal, n, { said: a?.said, recorded: a?.recorded, open: a?.open === true })) : LOST;
}
export async function anotherYear(id: string, n: number, why: AnotherWhy): Promise<YearResult> {
  return isNo(n) ? on(id, "another step", (userId, goal) => anotherStep(userId, goal, n, why === "EASY" || why === "HARD" ? why : "OTHER")) : LOST;
}
export async function nextYearStep(id: string): Promise<YearResult> {
  return on(id, "the next step", (userId, goal) => nextStepNow(userId, goal));
}
export async function clearYearHurt(id: string): Promise<YearResult> {
  return on(id, "that it stopped hurting", (userId, goal) => clearHurt(userId, goal));
}
/** Right after a phone asked for the mornings: the main goal's year, with its why. Answers how many devices took it. */
export async function sendYearNow(): Promise<YearResult<{ sent: number }>> {
  return run("the first message", async (userId) => ({ ok: true, value: { sent: await sendYear(userId) } }));
}
