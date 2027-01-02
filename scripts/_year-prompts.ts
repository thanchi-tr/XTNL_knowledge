/**
 * One hash of every prompt the year's goals send, built from two recorded goals: the exam on real output is only worth
 * something while what ships is what was examined. year-goal-check.ts compares it with FROZEN.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import * as Y from "../src/lib/year-goal";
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
    const fresh: P.YearContext = { input: r.input, frame: r.frame, months: [], steps: [] };
    for (const c of [fresh, past]) {
      const ask: P.MonthAsk = { draft: r.year.months[1], quarter: r.year.quarters[0], period: rows[1], minutes: 40, had: ["Chords"], reach: 7.5 };
      const reqs = [
        P.REQUEST.frame(r.input), P.REQUEST.frame({ ...r.input, answers: [{ q: "Which songs?", a: "Two" }] }), P.REQUEST.year(r.input, r.frame, rows, 40), P.REQUEST.quarter(c, r.year, rows.slice(3), 40), P.REQUEST.plan(c, r.year, rows, 40),
        P.REQUEST.month(c, ask), P.REQUEST.facts(r.frame.name, r.month.topics), P.REQUEST.steps(c, r.ask), P.REQUEST.steps(c, { ...r.ask, rehearse: true }), P.REQUEST.check(c, r.ask, r.steps), P.REQUEST.cards(c, r.month),
      ];
      for (const q of reqs) h.update(JSON.stringify(q));
    }
  }
  return h.digest("hex");
}
if (/_year-prompts\.ts$/.test(process.argv[1] ?? "")) console.log(promptHash());
