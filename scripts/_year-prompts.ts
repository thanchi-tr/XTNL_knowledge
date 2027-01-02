/**
 * One hash of every prompt the year's goals send, built from two recorded goals: the exam on real output is only worth
 * something while what ships is what was examined. year-goal-check.ts compares it with FROZEN.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
import type { Size } from "../src/lib/year-goal-size";
import type { LabRun } from "./year-goal-lab";

export const FROZEN = "docs/life-plan/year-goal-runs/prompts.sha256";
export function promptHash(): string {
  const h = createHash("sha256").update(P.YEAR_SYSTEM);
  for (const id of ["guitar", "run"]) {
    const r = JSON.parse(readFileSync(`docs/life-plan/year-goal-runs/r3-${id}.json`, "utf8")) as Required<LabRun>;
    // Recorded before a month had its method: a word of our own stands there.
    for (const m of [r.month, r.ask.month]) m.method ??= "Slowly, then with the change alone.";
    const paced: Y.Paced = { slot: r.input.slot, kind: r.frame.kind, days: [1, 3, 6], away: [] };
    const rows: P.PeriodRow[] = r.months.map((m) => ({ ...m, steps: Y.practiceDays(m, paced).length }));
    const past: P.YearContext = {
      input: r.input, frame: r.frame, knows: ["Chords"], sessions: ["Sat 9 Jan: 10 km, long"],
      months: [{ no: 1, title: r.month.title, proof: r.month.proof, state: "NOT_YET", figure: "4 of 14" }],
      steps: r.steps.map((s, i) => ({ n: i + 1, title: s.title, do: s.do, state: "DONE" as const, said: "HARD" as const, recorded: "74 bpm", note: "" })),
    };
    // A goal as it is framed now: with all that it takes, and days of their own length.
    r.frame.needs = [{ name: "The songs", weight: 50, have: "NO", out: "" }, { name: "Changes", weight: 30, have: "PART", out: "" }, { name: "Tuning", weight: 10, have: "YES", out: "" }, { name: "Solos", weight: 10, have: "NO", out: "No hours left" }];
    Object.assign(r.input, { from: "2027-01-04", year: 2027, times: { 1: 30, 3: 30, 6: 90 } });
    Object.assign(past, { owed: [2], had: [1], moved: ["month 1: the last verse"] });
    r.year.months.forEach((m, k) => { m.covers = [{ need: 1 + (k % 2), share: 100 }]; });
    const fresh: P.YearContext = { input: r.input, frame: r.frame, months: [], steps: [] };
    const size: Size = { parts: [{ name: "The songs", hours: { low: 40, high: 80 } }, { name: "Changes", hours: { low: 20, high: 50 } }, { name: "Solos", hours: { low: 90, high: 200 } }], total: { low: 160, high: 340 }, by: "HOURS", weeks: { low: 0, high: 0 }, limit: "You have no teacher.", day: null, stages: [{ result: "You play two songs for friends.", uses: "songs", hours: { low: 50, high: 90 }, weeks: { low: 0, high: 0 }, parts: [1, 2] }], end: "You play a whole evening." };
    const dated = (month: number, date: number): Size => ({ ...size, day: { words: "my day", month, date } });
    const habit: Size = { ...size, by: "HABIT", like: "HABIT", weeks: { low: 8, high: 12 }, stages: [] } as Size;
    h.update(JSON.stringify(P.REQUEST.frame({ ...r.input, hoursPerWeek: 30, daysPerWeek: 5, weekdays: [1, 2, 3, 4, 5], times: { 1: 240, 2: 240, 3: 240, 4: 240, 5: 240 } })));
    for (const road of [{ size, part: null, all: false }, { size, part: null, all: true }, { size, part: size.stages[0], all: false }, { size: dated(9, 18), part: size.stages[0], all: false }, { size: dated(12, 19), part: size.stages[0], all: false }, { size: dated(12, 19), part: null, all: true }, { size: habit, part: null, all: false }]) {
      const input = { ...r.input, road };
      const sore: P.YearContext = { ...past, input, steps: past.steps.map((s) => ({ ...s, recorded: "my wrist ached after 40 minutes" })) };
      const gaps: P.StepsAsk = { ...r.ask, gaps: true, standing: [{ title: "One", do: "Play it.", day: "Mon 11 Jan" }] };
      for (const q of [P.REQUEST.size(input), P.REQUEST.frame(input), P.REQUEST.year(input, r.frame, rows, 40, sore), P.REQUEST.plan(sore, r.year, rows, 40), P.REQUEST.steps(sore, gaps), P.REQUEST.check(sore, gaps, r.steps)]) h.update(JSON.stringify(q));
    }
    for (const c of [fresh, past]) {
      const ask: P.MonthAsk = { draft: r.year.months[1], quarter: r.year.quarters[0], period: rows[1], minutes: 40, had: ["Chords"], reach: 7.5 };
      const reqs = [
        P.REQUEST.frame(r.input), P.REQUEST.frame({ ...r.input, answers: [{ q: "Which songs?", a: "Two" }] }), P.REQUEST.year(r.input, r.frame, rows, 40, c), P.REQUEST.quarter(c, r.year, rows.slice(3), 40), P.REQUEST.plan(c, r.year, rows, 40),
        P.REQUEST.month(c, ask), P.REQUEST.facts(r.frame.name, r.month.topics, r.month.method, c === past ? ["Anchor finger: stays down"] : []), P.REQUEST.steps(c, r.ask), P.REQUEST.steps(c, { ...r.ask, rehearse: true }), P.REQUEST.check(c, r.ask, r.steps), P.REQUEST.cards(c, r.month),
      ];
      for (const q of reqs) h.update(JSON.stringify(q));
    }
  }
  return h.digest("hex");
}
if (/_year-prompts\.ts$/.test(process.argv[1] ?? "")) console.log(promptHash());
