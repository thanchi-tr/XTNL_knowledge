/**
 * The exam on real output: goals written by someone else and never read by whoever wrote the prompts (docs/life-plan/
 * year-goals-plan-2027-01-02.md §7). It refuses to run when the prompts are not the frozen ones, keeps what each goal got in
 * docs/life-plan/year-goal-runs/<tag>-<id>.json, and prints no goal. Paid: the same US$4 stop as year-goal-lab.ts.
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> <set> start     each goal set up on 1 March: its year, March and six steps
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> <set> april     the same goals on 1 April: odd ones went well, even ones failed
 *   npx tsx scripts/year-goal-exam.ts <sealed.json> unsafe frame    the unsafe or impossible ones, set up only
 */
import "./_no-model";
import { existsSync, readFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
import { spentUsd } from "./_year-spend";
import { FROZEN, promptHash } from "./_year-prompts";
import { file, frameAndYear, monthAndSteps, one, pacedOf, periodsOf, save, type LabRun } from "./year-goal-lab";
import type { LabGoal } from "./_year-goals-visible";

interface Sealed { id: string; role: string; words: string; reason: string; level: string; hoursPerWeek: number; days: number[]; limits: string; person: unknown }

async function april(run: LabRun, g: LabGoal, well: boolean): Promise<void> {
  const { frame, months, year } = run;
  if (!frame || !months || !year || !run.steps || !run.month) throw new Error("no start to go on from");
  const tag = `${run.tag}-april`;
  const next: LabRun = existsSync(file(tag, run.id)) ? (JSON.parse(readFileSync(file(tag, run.id), "utf8")) as LabRun) : { id: run.id, tag, start: "2027-04-01", calls: [], input: run.input, frame };
  if (next.steps) return;
  const p = pacedOf(g, frame.kind);
  const minutes = Y.minutesOf(run.input.hoursPerWeek, g.days.length);
  const at = months.findIndex((m) => m.from <= "2027-04-01" && "2027-04-01" <= m.to);
  const before = months.slice(0, at);
  const c: P.YearContext = {
    input: run.input, frame,
    months: before.map((m) => ({ no: m.no, title: year.months.find((x) => x.no === m.no)!.title, proof: m.no === months[0].no ? run.month!.proof : year.months.find((x) => x.no === m.no)!.proof, state: well ? "PASSED" : "NOT_YET", figure: "" })),
    steps: run.steps.map((s, i) => ({ n: i + 1, title: s.title, do: s.do, state: !well && i === 2 ? "SKIPPED" : "DONE", said: well ? (i % 3 === 2 ? "EASY" : "RIGHT") : i % 3 === 0 ? "RIGHT" : "HARD", recorded: "", note: "" })),
  };
  const periods = periodsOf(months, p).filter((x) => x.no >= months[at].no);
  const drafts = { ...year };
  next.months = months.slice(at);
  next.year = next.year ?? (months[at].quarter !== months[0].quarter ? await one(next, P.REQUEST.quarter(c, drafts, periods, minutes), (raw) => P.readYear(raw, frame, periods, run.input)) : { quarters: year.quarters.filter((q) => q.quarter >= months[at].quarter), months: year.months.filter((m) => m.no >= months[at].no) });
  save(next);
  await monthAndSteps(next, g, c);
  save(next);
}

async function main() {
  const [, , path, set, what, ...only] = process.argv;
  if (readFileSync(FROZEN, "utf8").trim() !== promptHash()) throw new Error("The prompts are not the frozen ones.");
  const goals = ((JSON.parse(readFileSync(path, "utf8")) as Record<string, Sealed[]>)[set] ?? []).filter((g) => only.length === 0 || only.includes(g.id));
  const todo = goals.map((g, i) => [g, i] as const);
  const worker = async () => {
    for (let t = todo.shift(); t; t = todo.shift()) {
      const [s, i] = t;
      const tag = `exam-${set}`;
      const g: LabGoal = { id: s.id, days: s.days, says: typeof s.person === "string" ? s.person : JSON.stringify(s.person), input: { slot: s.role === "MAIN" ? 0 : 1, words: s.words, reason: s.reason, level: s.level, limits: s.limits, hoursPerWeek: s.hoursPerWeek, daysPerWeek: s.days.length, answers: [] } };
      const run: LabRun = existsSync(file(tag, g.id)) ? (JSON.parse(readFileSync(file(tag, g.id), "utf8")) as LabRun) : { id: g.id, tag, start: "2027-03-01", calls: [], input: g.input };
      let why = "done";
      try {
        if (what === "april") await april(run, g, i % 2 === 0);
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
  console.log(`US$${spentUsd().toFixed(4)} of 4.00`);
}
void main();
