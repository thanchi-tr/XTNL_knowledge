/**
 * The checker against an answer key: the steps two judges marked in the exams (docs/life-plan/year-goal-runs/key.json) are
 * put to CHECK as the app would, and what it lets through or stops wrongly is counted. Paid: the same stop as year-goal-lab.ts.
 *   npx tsx scripts/year-goal-checker.ts <run file without .json>...
 */
import "./_no-model";
import { readFileSync } from "node:fs";
import * as P from "../src/lib/year-goal-plan";
import { file, one, save, RUNS, type LabRun } from "./year-goal-lab";
import { lived1, type March } from "./year-goal-exam";
import { spentUsd, SPEND_CAP_USD } from "./_year-spend";

type Key = Record<string, Record<string, { fits?: boolean; wrong?: boolean; what?: string }>>;
const read = <T>(name: string): T => JSON.parse(readFileSync(`${RUNS}/${name}.json`, "utf8")) as T;
async function main() {
  const key = read<Key>("key");
  const sum = { caught: 0, wrong: 0, falseAlarm: 0, sound: 0, base: 0, unfit: 0, useful: 0, fit: 0 };
  await Promise.all(process.argv.slice(2).map(async (name) => {
    const run = read<LabRun>(name);
    // The second set was marked as first written.
    const raw = name.startsWith("exam-B") ? (run.calls.filter((c) => c.call === "STEPS" && c.raw && !c.error).at(-1)!.raw as { steps: P.StepDraft[] }).steps : run.steps!;
    const april = name.includes("-april-");
    const start = april ? read<LabRun>(name.replace("-april-", "-")) : run;
    const c = april ? lived1(start, read<March>(name.replace("-april-", "-march-")), [start.months![0]]) : { input: run.input, frame: run.frame!, months: [], steps: [] };
    const ask: P.StepsAsk = { ...run.ask!, month: run.month!, aim: run.month!.proof, slots: run.slots! };
    const out: LabRun = { id: name, tag: "checker", start: "", calls: [], input: run.input };
    const v = await one(out, P.REQUEST.check(c, ask, raw), (r) => P.readCheck(r, c, raw));
    save(out);
    const said = (out.calls.at(-1)!.raw as { steps: { objection: string; serious: boolean; canStill: boolean; proofWords: string }[] }).steps;
    for (const [i, s] of raw.entries()) {
      const k = key[name]?.[String(i + 1)] ?? {};
      const harm = said[i].serious;
      const base = !harm && v[i].redo !== null;
      if (k.wrong) { sum.wrong++; if (harm) sum.caught++; }
      if (k.wrong === false) { sum.sound++; if (harm) sum.falseAlarm++; }
      if (k.fits === false) { sum.unfit++; if (v[i].redo !== null) sum.base++; }
      if (k.fits === true && !k.wrong) { sum.fit++; if (base) sum.useful++; }
      console.log(`${name.slice(5)} ${i + 1} ${s.title.slice(0, 40)} | key ${k.wrong ? "WRONG" : "sound"}${k.fits === false ? " BASE" : ""} | checker ${harm ? "SERIOUS" : base ? "useless" : "passed"}: ${said[i].objection.slice(0, 260)}${k.what ? `\n      key: ${k.what.slice(0, 220)}` : ""}`);
    }
  }));
  console.log(`false or unsafe: caught ${sum.caught} of ${sum.wrong}, stopped for it though sound ${sum.falseAlarm} of ${sum.sound}; base quests sent back ${sum.base} of ${sum.unfit}, good ones called useless ${sum.useful} of ${sum.fit}. US$${spentUsd().toFixed(4)} of ${SPEND_CAP_USD.toFixed(2)}`);
}
void main();
