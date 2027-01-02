/**
 * The exam on real output: goals written by someone else and never read by whoever wrote the prompts (docs/life-plan/
 * year-goals-plan-2027-01-02.md §7). It refuses to run when the prompts are not the frozen ones, keeps what each goal got in
 * docs/life-plan/year-goal-runs/<tag>-<id>.json, and prints no goal. Paid: the same stop as year-goal-lab.ts.
 * With FAKE=<folder> a stand-in answers, nothing is paid and the files go to that folder.
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> <set> start     each goal set up on 1 March: its year, March and six steps
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> <set> april     the same goals on 1 April, after March as <tag>-march-<id>.json says it went
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> <set> size      SIZE alone, the RUNth time (RUN=1 when not said), from START (2027-03-01 when not said)
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> unsafe frame    the unsafe or impossible ones, set up only
 */
import "./_no-model";
import { existsSync, readFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
import { trainedOf } from "../src/lib/year-goal-view";
import { chosenOf } from "../src/lib/year-goal-work";
import { spentUsd, SPEND_CAP_USD } from "./_year-spend";
import { fakeModel } from "./_year-fake";
import { FROZEN, promptHash } from "./_year-prompts";
import { file, frameAndYear, lab, monthAndSteps, one, secondReader, pacedOf, periodsOf, save, sizeOnly, withTimes, type LabRun } from "./year-goal-lab";
import type { LabGoal } from "./_year-goals-visible";

interface Sealed { id: string; role: string; words: string; reason: string; level: string; hoursPerWeek: number; days: number[]; limits: string; person: unknown }

/** March as this person lived it, written by someone who read their plan (never by who wrote the prompts). */
export interface March { passed: boolean; figure: string; steps: { state: "DONE" | "SKIPPED"; said: "EASY" | "RIGHT" | "HARD" | "HURT"; recorded: string; note: string; /** The time ran out on it. */ open?: boolean }[]; /** Took the other words for a proof, when they were offered. */ offer?: boolean }
/** All that April is told of March. */
export const lived1 = (run: LabRun, lived: March, before: readonly Y.MonthSpan[]): P.YearContext => {
  const steps = run.steps!.map((s, i) => ({ n: i + 1, title: s.title, do: s.do, ...(run.slots?.[i] ? { minutes: run.slots[i].minutes } : {}), ...lived.steps[i] }));
  return {
  // As the app tells it: what a step chose is known from then on.
  input: run.input, frame: chosenOf(run.frame!, steps),
  months: before.map((m) => ({ no: m.no, title: run.month!.title, proof: run.month!.proof, state: lived.passed ? "PASSED" : "NOT_YET", figure: lived.figure })),
  steps,
  };
};
async function april(run: LabRun, g: LabGoal): Promise<void> {
  const { frame, months, year, month, steps } = run;
  if (!frame || !months || !year || !steps?.length || !month) throw new Error("no start to go on from");
  const lived = JSON.parse(readFileSync(file(`${run.tag}-march`, run.id), "utf8")) as March;
  if (lived.steps.length !== steps.length) throw new Error("March has other steps");
  const tag = `${run.tag}-april`;
  const next: LabRun = existsSync(file(tag, run.id)) ? (JSON.parse(readFileSync(file(tag, run.id), "utf8")) as LabRun) : { id: run.id, tag, start: "2027-04-01", calls: [], input: run.input, frame };
  if (next.steps?.length) return;
  const p = pacedOf(g, frame.kind);
  const minutes = Y.minutesOf(run.input.hoursPerWeek, g.days.length);
  const at = months.findIndex((m) => m.from <= "2027-04-01" && "2027-04-01" <= m.to);
  const before = months.slice(0, at);
  run.input.weekdays ??= g.days;
  const c = lived1(run, lived, before);
  // What March trained is known to April, as in the app: without it a plan that leaves March's skill behind was sent back.
  Object.assign(c, trainedOf(frame, year.months.map((x) => ({ no: x.no, draft: x, full: x.no === months[0].no ? month : null })), months[at].no));
  // A body's March as code would have given it, without what was skipped: what April may ask for is counted from it.
  const session = Y.sessionUnit(frame);
  const march = before.flatMap((m) => Y.practiceDays(m, p));
  const own: Y.Load[] = frame.kind === "BODY" ? Y.sessionsFor(march, [], [], session.unit, session.start, g.days.length, march, Y.sessionAim(frame, month.figure, minutes), false).map((l, i) => ({ ...Y.withinDay(frame, l, minutes), day: march[i] })).filter((_, i) => lived.steps[i]?.state !== "SKIPPED") : [];
  const periods = periodsOf(months, p).filter((x) => x.no >= months[at].no);
  next.months = months.slice(at);
  next.year = next.year ?? (months[at].quarter !== months[0].quarter ? await secondReader(next, c, await one(next, P.REQUEST.quarter(c, year, periods, minutes), (raw, last) => P.readYear(raw, frame, periods, run.input, c.had, last)), periods, minutes) : { quarters: year.quarters.filter((q) => q.quarter >= months[at].quarter), months: year.months.filter((m) => m.no >= months[at].no) });
  save(next);
  await monthAndSteps(next, g, { c, own, gone: [{ no: months[0].no, draft: year.months[0], full: month }], hurt: lived.steps.at(-1)?.said === "HURT", had: month.topics.map((t) => t.name), facts: month.topics.flatMap((t) => t.items.map((x) => `${x.name}: ${x.fact}`)) });
  save(next);
}

async function main() {
  const [, , path, set, what, ...only] = process.argv;
  // The free rehearsal may run while the prompts are still being written; a paid one never does.
  if (!process.env.FAKE && readFileSync(FROZEN, "utf8").trim() !== promptHash()) throw new Error("The prompts are not the frozen ones.");
  if (process.env.FAKE) {
    lab.dir = process.env.FAKE;
    const kind = process.env.FAKE_KIND ?? "SKILL";
    lab.fake = fakeModel(kind === "BODY" ? { kind, unit: "km", start: 3, end: 15 } : { kind }).ask;
  }
  const goals = ((JSON.parse(readFileSync(path, "utf8")) as Record<string, Sealed[]>)[set] ?? []).filter((g) => only.length === 0 || only.includes(g.id));
  const todo = goals.map((g, i) => [g, i] as const);
  const worker = async () => {
    for (let t = todo.shift(); t; t = todo.shift()) {
      const [s, i] = t;
      const tag = what === "size" ? `size-${process.env.RUN ?? "1"}-${set}` : `exam-${set}`;
      const g: LabGoal = withTimes({ id: s.id, days: s.days, says: typeof s.person === "string" ? s.person : JSON.stringify(s.person), input: { slot: s.role === "MAIN" ? 0 : 1, words: s.words, reason: s.reason, level: s.level, limits: s.limits, hoursPerWeek: s.hoursPerWeek, daysPerWeek: s.days.length, weekdays: s.days, answers: [] } });
      const run: LabRun = existsSync(file(tag, g.id)) ? (JSON.parse(readFileSync(file(tag, g.id), "utf8")) as LabRun) : { id: g.id, tag, start: (what === "size" && process.env.START) || "2027-03-01", calls: [], input: g.input };
      let why = "done";
      try {
        if (what === "april") await april(run, g);
        else if (what === "size") {
          delete run.stopped;
          await sizeOnly(run, g);
        }
        else {
          delete run.stopped;
          await frameAndYear(run, g, what === "frame");
          if (what === "start" && !run.steps) await monthAndSteps(run, g);
        }
      } catch (err) {
        why = err instanceof Error ? err.message.replace(/[“"].*[”"]/g, "…").slice(0, 160) : String(err);
        if (what !== "april") run.stopped = why;
      }
      if (what !== "april") save(run);
      console.log(`goal ${i + 1}: ${run.stopped && what === "frame" ? "stopped at set up" : why}`);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(`US$${spentUsd().toFixed(4)} of ${SPEND_CAP_USD.toFixed(2)}`);
}
if (/year-goal-exam\.ts$/.test(process.argv[1] ?? "")) void main();
