/**
 * One person lives a whole goal: its year planned, then each month planned from how the last one went, on the system as it is.
 * Before each next month it waits for <dir>/lived-<no>.json (the March format of year-goal-exam.ts), written by whoever plays the person.
 * Six steps a month are really written; the days after them are the same month's practice. Paid: the same stop as year-goal-lab.ts.
 * With BATCHES=4 the month goes on as in the app: up to so many batches of six, each after the person said how the days before it went
 * (<dir>/plan-<no>-<batch>.json, then lived-<no>-<batch>.json), as long as the later months' money is safe.
 * It stops after the count (<dir>/road.json) until <dir>/exam.json is there: the exam is of this year's end, and written before the plan.
 * LIFE names the run: a name that has files already is gone on with, so the same person again takes another (LIFE=life2).
 *   npx tsx scripts/year-goal-life.ts <sealed.json> <set> <start day> <dir>
 */
import "./_no-model";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
import { spentUsd, SPEND_CAP_USD } from "./_year-spend";
import { FROZEN, promptHash } from "./_year-prompts";
import { fakeModel } from "./_year-fake";
import { file, frameAndYear, lab, monthAndSteps, one, secondReader, pacedOf, periodsOf, save, sizeOnly, withTimes, type LabRun } from "./year-goal-lab";
import type { LabGoal } from "./_year-goals-visible";
import { earlyOn, trainedOf, type GoalRow } from "../src/lib/year-goal-view";
import { chosenOf } from "../src/lib/year-goal-work";
import type { March } from "./year-goal-exam";

async function main() {
  const [, , path, set, start, dir] = process.argv;
  if (!process.env.FAKE && readFileSync(FROZEN, "utf8").trim() !== promptHash()) throw new Error("The prompts are not the frozen ones.");
  if (process.env.FAKE) {
    lab.dir = process.env.FAKE;
    lab.fake = fakeModel({ kind: "SKILL", cannot: (p) => (p.includes("the book names no such rule") ? { words: "from start to end", instead: "as far as the book goes", said: "the book names no such rule", why: "NOT_THERE" } : { words: "", instead: "", said: "", why: "NONE" }) }).ask;
  }
  const s = JSON.parse(readFileSync(path, "utf8"))[set][0];
  const g: LabGoal = withTimes({ id: s.id, days: s.days, says: s.person, input: { slot: 0, words: s.words, reason: s.reason, level: s.level, limits: s.limits, hoursPerWeek: s.hoursPerWeek, daysPerWeek: s.days.length, weekdays: s.days, times: s.times ?? null, answers: [] } });
  const load = (tag: string, from: string, more: Partial<LabRun> = {}): LabRun => (existsSync(file(tag, g.id)) ? (JSON.parse(readFileSync(file(tag, g.id), "utf8")) as LabRun) : { id: g.id, tag, start: from, calls: [], input: g.input, ...more });
  const named = process.env.LIFE ?? "life";
  const first = load(`${named}-0`, start);
  delete first.stopped;
  // The exam is written for what this year is to end with, by someone who has seen no plan: it stops here until that exam is there.
  await sizeOnly(first, g);
  save(first);
  writeFileSync(`${dir}/road.json`, JSON.stringify({ road: first.road ?? null, uncounted: first.uncounted ?? false }, null, 1) + "\n");
  if (!existsSync(`${dir}/exam.json`)) return console.log(`counted; write ${dir}/exam.json for the year's own end, then run it again. US$${spentUsd().toFixed(3)} of ${SPEND_CAP_USD}`);
  await frameAndYear(first, g, true);
  save(first);
  // A body's next sessions follow from those it really did, and nobody tells this tool of them: year-goal-exam.ts april does.
  if (first.frame?.kind === "BODY") throw new Error("this tool lives no BODY goal: its sessions would start from nothing every month");
  await frameAndYear(first, g);
  save(first);
  if (!first.year || !first.months || !first.frame) throw new Error(`no year: ${first.stopped}`);
  const { months, frame } = first;
  const p = pacedOf(g, frame.kind);
  const minutes = Y.minutesOf(first.input.hoursPerWeek, g.days.length);
  let year = first.year;
  const c: P.YearContext & { months: P.PastMonth[]; steps: P.PastStep[] } = { input: first.input, frame, months: [], steps: [] };
  const had: string[] = [];
  const facts: string[] = [];
  const batches = Number(process.env.BATCHES ?? 1);
  const waitFor = async (told: string): Promise<March> => {
    for (let i = 0; !existsSync(told); i++) {
      if (i > 720) throw new Error(`nobody said how it went: ${told}`);
      await new Promise((r) => setTimeout(r, process.env.FAKE ? 50 : 2500));
    }
    await new Promise((r) => setTimeout(r, process.env.FAKE ? 10 : 1500));
    return JSON.parse(readFileSync(told, "utf8")) as March;
  };
  const gone: { no: number; draft: unknown; full: unknown }[] = [];
  /** The week's small thing of a later year, on the day it has. */
  const smallOn = (d: string) => { const x = earlyOn({ frame, slot: 0, days: g.days, hoursPerWeek: first.input.hoursPerWeek, answers: g.input.times ? [{ q: Y.TIMES_ASKED, a: Y.timesWords(g.input.times) }] : [], away: [], fromDay: months[0].from, toDay: months[months.length - 1].to } as unknown as GoalRow, months.map((m) => ({ no: m.no, quarter: m.quarter, closes: m.closes, fromDay: m.from, toDay: m.to }) as never), d); return x ? { beside: `${x.minutes} minutes: ${x.do}` } : {}; };
  /** Other words for what no source gives: theirs to take, as on the page, in every test ahead and this month's own. */
  const taken = (run: LabRun, yes: boolean | undefined): void => {
    const offer = run.month?.offer;
    if (!offer || yes === undefined) return;
    if (yes) {
      const put = <T extends { proof: string }>(x: T): T => ({ ...x, proof: P.withOffer(x.proof, offer) });
      year = { quarters: year.quarters.map(put), months: year.months.map(put) };
      run.year = year;
      run.month = put(run.month!);
      frame.proof = P.withOffer(frame.proof, offer);
      save(first);
      // A later part of a month has a frame of its own: what a step chose is in it.
      if (c.frame !== frame) c.frame = { ...c.frame, proof: frame.proof };
    }
    delete run.month!.offer;
    save(run);
  };
  for (const [at, m] of months.entries()) {
    const run = load(`${named}-${m.no}`, m.from, { input: first.input, frame });
    run.months = months.slice(at);
    // As the app tells it: what a step chose is known from then on.
    c.frame = chosenOf(frame, c.steps);
    Object.assign(c, trainedOf(frame, [...gone, ...year.months.filter((x) => x.no >= m.no).map((x) => ({ no: x.no, draft: x, full: null }))], m.no));
    const periods = periodsOf(months, p, at);
    if (!run.year) {
      if (at > 0 && m.quarter !== months[at - 1].quarter) {
        const drafted = await one(run, P.REQUEST.quarter(c, year, periods, minutes), (raw, last) => P.readYear(raw, frame, periods, first.input, c.had, last));
        run.year = await secondReader(run, c, drafted, periods, minutes);
      } else run.year = { quarters: year.quarters.filter((q) => q.quarter >= m.quarter), months: year.months.filter((x) => x.no >= m.no) };
    }
    year = run.year;
    save(run);
    Object.assign(c, trainedOf(frame, [...gone, ...year.months.map((x) => ({ no: x.no, draft: x, full: null }))], m.no));
    if (!run.steps) await monthAndSteps(run, g, at === 0 ? undefined : { c: structuredClone(c), own: [], had: [...had], facts: [...facts], gone: [...gone] });
    save(run);
    const days = Y.practiceDays(m, p);
    const tell = (x: P.StepDraft[], said: March["steps"], slots: readonly P.StepSlot[] = []) => c.steps.push(...x.map((s, i) => ({ n: c.steps.length + i + 1, title: s.title, do: s.do, ...(slots[i] ? { minutes: slots[i].minutes } : {}), ...said[i] })));
    if (batches > 1) {
      const fill = Y.daysToFill(m, p, [], m.from);
      const line = run.steps!.map((step, i) => ({ step, day: run.servedOn![i], slot: run.slots![i] }));
      const all = [...line];
      const said: March["steps"] = [];
      let closed = false;
      for (let b = 1; ; b++) {
        const open = fill.filter((d) => !all.some((x) => x.day === d));
        // What the months after this one need, as really seen: each its month, its facts and one batch; October a quarter read over as well.
        const later = months.length - 1 - at;
        const safe = 0.46 * later + (months.slice(at + 1).some((x, i) => x.quarter !== months[at + i].quarter) ? 0.38 : 0) + 0.12;
        const canPay = () => existsSync(file(`${named}-${m.no}-${b + 1}`, g.id)) && !!load(`${named}-${m.no}-${b + 1}`, m.from).steps ? true : SPEND_CAP_USD - spentUsd() - 0.36 >= safe;
        // Said once, it stands: whoever plays the person may be waiting for the next part already.
        const toldBefore = `${dir}/plan-${m.no}-${b}.json`;
        const more = !closed && open.length > 0 && b < batches && (existsSync(toldBefore) ? !(JSON.parse(readFileSync(toldBefore, "utf8")) as { last: boolean }).last : canPay());
        line.sort((x, y) => (x.day < y.day ? -1 : 1));
        const now = more ? line.filter((x) => x.day < open[0]) : [...line];
        line.splice(0, now.length);
        const name = `${m.no}-${b}`;
        writeFileSync(`${dir}/plan-${name}.json`, JSON.stringify({ no: m.no, batch: b, last: !more, days: days.length, road: first.road ?? null, frame: { result: frame.result, proof: frame.proof, hardPart: frame.hardPart, changed: frame.changed, needs: frame.needs, early: P.earlyIn(frame) }, quarter: year.quarters[0], aim: year.months[0], month: run.month, steps: now.map((x) => ({ day: x.slot.day, minutes: x.slot.minutes, ...x.step, ...smallOn(x.day) })), daysNotWritten: more ? [] : open }, null, 1));
        console.log(`month ${m.no} batch ${b}: ${now.length} steps told, ${open.length} days open, US$${spentUsd().toFixed(3)} of ${SPEND_CAP_USD}`);
        const heard = await waitFor(`${dir}/lived-${name}.json`);
        if (heard.steps.length !== now.length) throw new Error(`${name} was told with other steps`);
        tell(now.map((x) => x.step), heard.steps, now.map((x) => x.slot));
        said.push(...heard.steps.map((s, i) => ({ ...s, day: now[i].day })));
        taken(run, heard.offer);
        if (!more) {
          all.sort((x, y) => (x.day < y.day ? -1 : 1));
          run.steps = all.map((x) => x.step);
          run.slots = all.map((x) => x.slot);
          run.servedOn = all.map((x) => x.day);
          writeFileSync(`${dir}/lived-${m.no}.json`, JSON.stringify({ passed: heard.passed, figure: heard.figure, steps: said }, null, 1));
          break;
        }
        if (!canPay()) {
          closed = true;
          continue;
        }
        const next = load(`${named}-${m.no}-${b + 1}`, open[0], { input: first.input });
        if (!next.steps) {
          Object.assign(next, { frame: chosenOf(frame, c.steps), months: run.months, year: run.year, month: run.month });
          c.frame = next.frame!;
          await monthAndSteps(next, g, { c: structuredClone(c), own: [], had: [...had], facts: [...facts], gone: [...gone] }, { days: open.slice(0, Y.BATCH_MOST), standing: line.map((x) => ({ title: x.step.title, do: x.step.do, day: x.day })) });
          save(next);
        }
        const got = next.steps!.map((step, i) => ({ step, day: next.servedOn![i], slot: next.slots![i] }));
        line.push(...got);
        all.push(...got);
      }
    }
    writeFileSync(`${dir}/plan-${m.no}.json`, JSON.stringify({ no: m.no, days: days.length, minutes, /* The days that were written are as long as they were written: shorter while something ached. */ hours: days.reduce((a, d, i) => a + (run.slots?.[i]?.minutes ?? Y.minutesOn({ hoursPerWeek: first.input.hoursPerWeek, days: g.days, times: first.input.times }, d)), 0) / 60, slots: run.slots, road: first.road ?? null, frame: { result: frame.result, proof: frame.proof, hardPart: frame.hardPart, changed: frame.changed, needs: frame.needs, early: P.earlyIn(frame) }, quarter: year.quarters[0], aim: year.months[0], month: run.month, steps: run.steps!.map((x, i) => ({ ...x, ...(run.servedOn?.[i] ? smallOn(run.servedOn[i]) : {}) })) }, null, 1));
    console.log(`month ${m.no}: ${days.length} days of ${minutes} min, ${run.steps!.length} steps, US$${spentUsd().toFixed(3)} of ${SPEND_CAP_USD}`);
    if (at === months.length - 1) break;
    const lived = await waitFor(`${dir}/lived-${m.no}.json`);
    if (lived.steps.length < run.steps!.length) throw new Error(`month ${m.no} was told with other steps`);
    taken(run, lived.offer);
    c.months.push({ no: m.no, title: run.month!.title, proof: run.month!.proof, state: lived.passed ? "PASSED" : "NOT_YET", figure: lived.figure });
    if (batches === 1) tell(run.steps!, lived.steps, run.slots);
    had.push(...run.month!.topics.map((t) => t.name));
    facts.push(...run.month!.topics.flatMap((t) => t.items.map((x) => `${x.name}: ${x.fact}`)));
    gone.push({ no: m.no, draft: year.months[0], full: run.month });
  }
}
void main().catch((e) => {
  console.error(e instanceof Error ? e.message.slice(0, 600) : e);
  process.exit(1);
});
