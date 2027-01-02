/**
 * One person lives a whole goal: its year planned, then each month planned from how the last one went, on the system as it is.
 * Before each next month it waits for <dir>/lived-<no>.json (the March format of year-goal-exam.ts), written by whoever plays the person.
 * Six steps a month are really written; the days after them are the same month's practice. Paid: the same stop as year-goal-lab.ts.
 *   npx tsx scripts/year-goal-life.ts <sealed.json> <set> <start day> <dir>
 */
import "./_no-model";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
import { spentUsd, SPEND_CAP_USD } from "./_year-spend";
import { FROZEN, promptHash } from "./_year-prompts";
import { fakeModel } from "./_year-fake";
import { file, frameAndYear, lab, monthAndSteps, one, secondReader, pacedOf, periodsOf, save, type LabRun } from "./year-goal-lab";
import type { LabGoal } from "./_year-goals-visible";
import type { March } from "./year-goal-exam";

async function main() {
  const [, , path, set, start, dir] = process.argv;
  if (readFileSync(FROZEN, "utf8").trim() !== promptHash()) throw new Error("The prompts are not the frozen ones.");
  if (process.env.FAKE) {
    lab.dir = process.env.FAKE;
    lab.fake = fakeModel({ kind: "SKILL" }).ask;
  }
  const s = JSON.parse(readFileSync(path, "utf8"))[set][0];
  const g: LabGoal = { id: s.id, days: s.days, says: s.person, input: { slot: 0, words: s.words, reason: s.reason, level: s.level, limits: s.limits, hoursPerWeek: s.hoursPerWeek, daysPerWeek: s.days.length, weekdays: s.days, answers: [] } };
  const open = (tag: string, from: string, more: Partial<LabRun> = {}): LabRun => (existsSync(file(tag, g.id)) ? (JSON.parse(readFileSync(file(tag, g.id), "utf8")) as LabRun) : { id: g.id, tag, start: from, calls: [], input: g.input, ...more });
  const first = open("life-0", start);
  delete first.stopped;
  await frameAndYear(first, g);
  save(first);
  if (!first.year || !first.months || !first.frame) throw new Error(`no year: ${first.stopped}`);
  const { months, frame } = first;
  const p = pacedOf(g, frame.kind);
  const minutes = Y.minutesOf(first.input.hoursPerWeek, g.days.length);
  let year = first.year;
  const c: P.YearContext & { months: P.PastMonth[]; steps: P.PastStep[] } = { input: first.input, frame, months: [], steps: [] };
  const had: string[] = [];
  for (const [at, m] of months.entries()) {
    const run = open(`life-${m.no}`, m.from, { input: first.input, frame });
    run.months = months.slice(at);
    const periods = periodsOf(months, p, at);
    if (!run.year) {
      if (at > 0 && m.quarter !== months[at - 1].quarter) {
        const drafted = await one(run, P.REQUEST.quarter(c, year, periods, minutes), (raw) => P.readYear(raw, frame, periods, first.input));
        run.year = await secondReader(run, c, drafted, periods, minutes);
      } else run.year = { quarters: year.quarters.filter((q) => q.quarter >= m.quarter), months: year.months.filter((x) => x.no >= m.no) };
    }
    year = run.year;
    save(run);
    if (!run.steps) await monthAndSteps(run, g, at === 0 ? undefined : { c: structuredClone(c), own: [], had: [...had] });
    save(run);
    const days = Y.practiceDays(m, p);
    writeFileSync(`${dir}/plan-${m.no}.json`, JSON.stringify({ no: m.no, days: days.length, minutes, frame: { result: frame.result, proof: frame.proof, hardPart: frame.hardPart }, quarter: year.quarters[0], aim: year.months[0], month: run.month, steps: run.steps }, null, 1));
    console.log(`month ${m.no}: ${days.length} days of ${minutes} min, ${run.steps!.length} steps, US$${spentUsd().toFixed(3)} of ${SPEND_CAP_USD}`);
    if (at === months.length - 1) break;
    const told = `${dir}/lived-${m.no}.json`;
    for (let i = 0; !existsSync(told); i++) {
      if (i > 360) throw new Error("nobody said how the month went");
      await new Promise((r) => setTimeout(r, 2500));
    }
    await new Promise((r) => setTimeout(r, 1500));
    const lived = JSON.parse(readFileSync(told, "utf8")) as March;
    if (lived.steps.length < run.steps!.length) throw new Error(`month ${m.no} was told with other steps`);
    c.months.push({ no: m.no, title: run.month!.title, proof: run.month!.proof, state: lived.passed ? "PASSED" : "NOT_YET", figure: lived.figure });
    c.steps.push(...run.steps!.map((x, i) => ({ n: c.steps.length + i + 1, title: x.title, do: x.do, ...lived.steps[i] })));
    had.push(...run.month!.topics.map((t) => t.name));
  }
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message.slice(0, 600) : e);
  process.exit(1);
});
