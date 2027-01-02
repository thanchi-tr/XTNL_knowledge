/**
 * The stop on paid test calls (scripts/_year-spend.ts), on a throwaway file: twenty processes at once, a kill between
 * holding and settling, a broken file. No model. Its twin, the same race with the lock left out, has to go over.
 *   npx tsx scripts/year-spend-check.ts
 */
import { spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { costOf, reserveUsd, settleUsd, spentUsd, startSpend, SPEND_CAP_USD } from "./_year-spend";

const [, , child, file, lock] = process.argv;
if (child === "child") {
  try {
    const go = Number(process.argv[5]);
    while (Date.now() < go) { /* all at the same moment */ }
    reserveUsd("race", 0.02, file, 4, lock === "lock");
    process.exit(0);
  } catch {
    process.exit(3);
  }
}

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : ` — ${JSON.stringify(got)}`}`);
};
const throws = (run: () => unknown): boolean => {
  try {
    run();
    return false;
  } catch {
    return true;
  }
};

async function race(dir: string, name: string, lock: boolean): Promise<{ made: number; spent: number }> {
  const f = join(dir, name);
  startSpend(f);
  settleUsd(reserveUsd("before", 3.9, f), 3.9, f);
  const go = Date.now() + 6000;
  const codes = await Promise.all(
    Array.from({ length: 20 }, () => new Promise<number>((res) => spawn(process.execPath, ["--import", "tsx", __filename, "child", f, lock ? "lock" : "none", String(go)], { stdio: "ignore" }).on("exit", (c) => res(c ?? 9))))
  );
  return { made: codes.filter((c) => c === 0).length, spent: spentUsd(f) };
}

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "year-spend-"));
  try {
    const f = join(dir, "a.jsonl");
    check("no file: no call", throws(() => reserveUsd("x", 0.01, f)) && throws(() => spentUsd(f)));
    startSpend(f);
    check("it is not started twice", throws(() => startSpend(f)));
    const id = reserveUsd("x", 1, f);
    check("a call is counted at its most before it is sent", spentUsd(f) === 1);
    settleUsd(id, 0.02, f);
    check("…and at its cost once it has answered", Math.abs(spentUsd(f) - 0.02) < 1e-9);
    reserveUsd("never answered", 2, f);
    check("one that never answered stays at its most", Math.abs(spentUsd(f) - 2.02) < 1e-9);
    check("the cap is a wall: just under goes, just over doesn't, and a refused one costs nothing", throws(() => reserveUsd("x", SPEND_CAP_USD - 2.01, f)) && Math.abs(spentUsd(f) - 2.02) < 1e-9 && !throws(() => reserveUsd("x", SPEND_CAP_USD - 2.021, f)) && throws(() => reserveUsd("x", 0.01, f)));
    check("a call for nothing is a mistake", throws(() => reserveUsd("x", 0, f)) && throws(() => reserveUsd("x", NaN, f)));
    const g = join(dir, "b.jsonl");
    startSpend(g);
    appendFileSync(g, "{half a li");
    check("a broken line stops everything", throws(() => reserveUsd("x", 0.01, g)));
    writeFileSync(g, "");
    check("an emptied file stops everything", throws(() => reserveUsd("x", 0.01, g)));
    writeFileSync(g, JSON.stringify({ id: "a", kind: "settle", usd: 0, at: "" }) + "\n");
    check("a settling of nothing stops everything", throws(() => reserveUsd("x", 0.01, g)));
    check("a million in and a million out cost what Google lists", costOf(1e6, 0) === 1.5 && costOf(0, 1e6) === 7.5);
    const h = join(dir, "c.jsonl");
    startSpend(h);
    const open = reserveUsd("no usage", 0.0001, h);
    check("an answer that says nothing of its use stays at its most", throws(() => settleUsd(open, 0, h)) && throws(() => settleUsd(open, NaN, h)));
    const [held, twin] = await Promise.all([race(dir, "race.jsonl", true), race(dir, "twin.jsonl", false)]);
    check("twenty at once with room for five: five go", held.made === 5 && Math.abs(held.spent - 4) < 1e-6, held);
    check("the twin without the lock goes over, so the race is a real one", twin.spent > 4 + 1e-6, twin);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`year-spend-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
