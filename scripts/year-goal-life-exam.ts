/**
 * The exam at the end of a lived goal, worked out: hours by skill (two readers), practice kept with a slow skill loss, facts by the app's own
 * Ebbinghaus curve on its own revision dates. The method was written down before the plan existed (docs/life-plan/year-goal-artist-trial-2027-01-02.md).
 *   npx tsx scripts/year-goal-life-exam.ts <readers.json> <exam.json> <run dir>
 */
import "./_no-model";
import { readdirSync, readFileSync } from "node:fs";
import { intervalOf, retrievability, stabilityOf } from "../src/lib/forgetting";
import { riseStep } from "../src/lib/xp";

const [, , readersAt, examAt, dir] = process.argv;
interface Reader { months: { no: number; minutes: { skill: string; share: number }[]; feedback: number }[]; facts: { no: number; how: string; month: number }[] }
const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const readers: Reader[] = json(readersAt).readers;
const exam = json(examAt);
// The months that were lived. An exam of a year's own part says in `target` how many hours each skill takes to get there; without it, to a junior's job.
const NOS = readdirSync(dir).flatMap((f) => /^plan-(\d+)\.json$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
const plan = Object.fromEntries(NOS.map((n) => [n, json(`${dir}/plan-${n}.json`)]));
const LAST = Date.UTC(2027, 11, 31);
const day = (no: number, d: number) => (LAST - Date.UTC(2027, no - 1, d)) / 86_400_000;
const JUNIOR: Record<string, number> = exam.target ?? { construction: 375, perspective: 250, gesture: 200, anatomy: 400, value: 225, colour: 225, composition: 225, line: 200, software: 250, character: 375, props_env: 375, layout: 100, brief: 80, portfolio: 120 };
// …and in `brought` what the person had of each before: without it, this artist's.
const BROUGHT: Record<string, number> = exam.brought ?? { line: 12, character: 12, anatomy: 6, construction: 6, colour: 6, software: 9, perspective: 6, gesture: 3 };
if (!exam.target || !exam.brought) console.log(`NOTE: ${examAt} has no ${[!exam.target && "target", !exam.brought && "brought"].filter(Boolean).join(" and no ")}: the 2D artist's stand for it, and mean nothing for anyone else.`);
const TASK = 0.85;

/** A card learned on `age` days before the exam, revised on every due date; a miss is relearned and comes back in a day. */
function cardAtExam(age: number): number {
  let sum = 0;
  let seconds = 0;
  const runs = 3000;
  for (let r = 0; r < runs; r++) {
    let left = age, level = 1, streak = 0;
    for (;;) {
      const gap = Math.max(1, Math.round(intervalOf(level)));
      if (gap > left) break;
      left -= gap;
      seconds += 20;
      if (Math.random() < retrievability(gap, stabilityOf(level))) { const s = riseStep(level, streak, false); level = s.levelAfter; streak = s.cleanStreak; }
      else { level = Math.max(1, level - 1); streak = 0; seconds += 20; }
    }
    sum += retrievability(left, stabilityOf(level));
  }
  return sum / runs + (cardAtExam.seconds = seconds / runs, 0);
}
cardAtExam.seconds = 0;

// Each day at its own length; a run from before days had theirs, at the one they all had.
const planned = NOS.map((n) => plan[n].hours ?? (plan[n].days * plan[n].minutes) / 60);
const real = NOS.map((n) => plan[n].hours ?? (plan[n].days * 120) / 60);
let revise = 0, cards = 0;
for (const n of NOS) for (const t of plan[n].month.topics) { const c = t.items.length + 2; cardAtExam(day(n, 12)); cards += c; revise += (c * cardAtExam.seconds) / 3600; }
console.log(`practice ${planned.reduce((a, b) => a + b, 0)} h planned, ${real.reduce((a, b) => a + b, 0)} h by the hours they said; revision of ${cards} cards ${revise.toFixed(1)} h`);

for (const [name, scale, half, k] of [["low", 1.33, 6.5, 1], ["centre", 1, 9, 0.8], ["high", 0.67, 13, 0.6]] as const) {
  const totals = readers.map((r) => {
    const share: Record<string, number> = {};
    for (const s of Object.keys(JUNIOR)) {
      const H = JUNIOR[s] * scale, T = H / 2;
      const hours = (BROUGHT[s] ?? 0) + r.months.reduce((a, m) => a + (m.minutes.find((x) => x.skill === s)?.share ?? 0) * planned[NOS.indexOf(m.no)] * TASK * m.feedback * Math.pow(0.5, day(m.no, 15) / 30.4 / half), 0);
      share[s] = Math.min(1, (1 - Math.exp(-hours / T)) / (1 - Math.exp(-2)));
    }
    const b = exam.partB.map((t: { skills: Record<string, number> }) => Object.entries(t.skills).reduce((a, [s, m]) => a + m * (0.1 + 0.7 * Math.pow(share[s] ?? 0, k)), 0));
    const a = exam.partA.map((q: { no: number }) => {
      const f = r.facts.find((x) => x.no === q.no);
      const base = 0.1;
      if (!f || f.how === "NEVER") return base;
      if (f.how === "BEFORE") return 0.8;
      const held = f.how === "STEP" ? Math.exp(-day(f.month, 15) / 30) : f.month ? cardAtExam(day(f.month, 12)) : 0.5;
      return Math.max(base, f.how === "PARTLY" ? held / 2 : held);
    });
    const sum = (x: number[]) => x.reduce((p, q) => p + q, 0);
    return { a: sum(a), b: sum(b), each: b.map((x: number) => x.toFixed(1)).join(" "), share };
  });
  for (const t of totals) console.log(`${name}: part A ${t.a.toFixed(1)}/30, part B ${t.b.toFixed(1)}/70 (${t.each}), total ${(t.a + t.b).toFixed(1)}`);
  if (name === "centre") for (const s of Object.keys(JUNIOR)) console.log(`  ${s.padEnd(13)} hours ${readers.map((r) => r.months.reduce((a, m) => a + (m.minutes.find((x) => x.skill === s)?.share ?? 0) * planned[NOS.indexOf(m.no)], 0).toFixed(0)).join("/")}  way to junior ${totals.map((t) => `${Math.round(100 * t.share[s])}%`).join("/")}`);
}
console.log(`trains nothing the exam asks for: ${readers.map((r) => r.months.reduce((a, m) => a + Math.max(0, 1 - m.minutes.reduce((x, y) => x + y.share, 0)) * planned[NOS.indexOf(m.no)], 0).toFixed(0)).join("/")} h`);
console.log(`a card from July is recalled on the day at ${Math.round(100 * cardAtExam(day(7, 12)))}%, from December at ${Math.round(100 * cardAtExam(day(12, 12)))}%`);
