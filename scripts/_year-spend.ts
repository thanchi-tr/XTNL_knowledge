/**
 * The stop on paid test calls for the year's goals: the user gave A$7 (2027-01-02), held here to US$4.00 in all, so that tax can't take it over.
 * Later that day they gave one more round of at most A$5: US$2.85 more, on top of the US$3.98 that was spent by then.
 * And then another A$5 ("you can use another $5 AUD of credit"): US$2.85 more.
 * Then "lift the total credit to 25aud (api)": A$25 in all, what was spent before counted in, at the same US$0.57 a dollar.
 * Then a six-month trial of one 2D artist (2027-01-02, after being told it needs more): at most US$2.48 more.
 * And then the same artist once more after the fixes ("raising the total API limit to A$33", "yes, build the fixes and rerun"): US$18.80 in all.
 * And then a stock portfolio manager over six months ("yes, run the paid test, max A$8"): US$4.55 more, US$23.00 in all.
 * One append-only file, in one place whatever folder or process asks. A call is written down at the most it could cost
 * BEFORE it is sent, and brought down to its real cost after; one that never answered stays at its most, since it may have
 * been billed. No file, a line that can't be read, or a lock that won't come: no call.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

export const SPEND_CAP_USD = 23;
export const SPEND_FILE = "C:/Users/Thanc/OneDrive/Desktop/XTNL-idea/docs/life-plan/year-goal-runs/spend.jsonl";
/** US$ a million tokens from 1 January 2027, thinking counted as output (checked on Google's page, 2027-01-02). */
export const USD_IN = 1.5;
export const USD_OUT = 7.5;
export const costOf = (tokensIn: number, tokensOut: number): number => (tokensIn * USD_IN + tokensOut * USD_OUT) / 1e6;

interface Line {
  id: string;
  kind: "start" | "reserve" | "settle";
  usd: number;
  work?: string;
  at: string;
}
const wait = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function locked<T>(file: string, run: () => T, lock = true): T {
  const dir = `${file}.lock`;
  if (lock) {
    for (let i = 0; ; i++) {
      try {
        mkdirSync(dir);
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST" && (err as NodeJS.ErrnoException).code !== "EPERM") throw err;
        // A lock left by a killed process is never broken by guesswork: look, then remove it by hand.
        if (i > 600) throw new Error(`The spending file is locked (${dir}). No paid call is made.`);
        wait(25 + Math.floor(Math.random() * 25));
      }
    }
  }
  try {
    return run();
  } finally {
    if (lock) rmdirSync(dir);
  }
}

/** What is spent or held, in US$. Throws when the file isn't there or can't be read in full. */
export function spentUsd(file = SPEND_FILE): number {
  if (!existsSync(file)) throw new Error(`No spending file at ${file}. No paid call is made.`);
  const calls = new Map<string, number>();
  const lines = readFileSync(file, "utf8").split("\n").filter((l) => l.trim());
  if (lines.length === 0) throw new Error("The spending file is empty. No paid call is made.");
  for (const l of lines) {
    const x = JSON.parse(l) as Line;
    if (typeof x.id !== "string" || typeof x.usd !== "number" || !(x.usd >= 0)) throw new Error("A line of the spending file can't be read. No paid call is made.");
    if (x.kind === "settle" && !calls.has(x.id)) throw new Error("The spending file settles a call it never held. No paid call is made.");
    calls.set(x.id, x.usd);
  }
  return [...calls.values()].reduce((a, b) => a + b, 0);
}

/** What each round of tests cost, in the order they ran; the first word of a call's work is its round. */
export function spentByRound(file = SPEND_FILE): { round: string; calls: number; usd: number }[] {
  spentUsd(file);
  const calls = new Map<string, { round: string; usd: number }>();
  for (const l of readFileSync(file, "utf8").split("\n").filter((x) => x.trim())) {
    const x = JSON.parse(l) as Line;
    if (x.kind === "start") continue;
    calls.set(x.id, { round: calls.get(x.id)?.round ?? (x.work ?? "other").split(" ")[0], usd: x.usd });
  }
  const out = new Map<string, { round: string; calls: number; usd: number }>();
  for (const c of calls.values()) {
    const r = out.get(c.round) ?? { round: c.round, calls: 0, usd: 0 };
    out.set(c.round, { ...r, calls: r.calls + 1, usd: r.usd + c.usd });
  }
  return [...out.values()];
}

export function startSpend(file = SPEND_FILE, at = new Date()): void {
  if (existsSync(file)) throw new Error("The spending file is already there");
  appendFileSync(file, JSON.stringify({ id: "start", kind: "start", usd: 0, at: at.toISOString() } satisfies Line) + "\n");
}

/** Holds the most a call could cost, or throws when that would pass the cap. */
export function reserveUsd(work: string, most: number, file = SPEND_FILE, cap = SPEND_CAP_USD, lock = true): string {
  if (!(most > 0)) throw new Error("A call costs something");
  return locked(
    file,
    () => {
      const spent = spentUsd(file);
      if (spent + most > cap + 1e-9) throw new Error(`This call could bring the total to US$${(spent + most).toFixed(3)}, past US$${cap.toFixed(2)}. It is not made.`);
      if (!lock) wait(30);
      const id = randomUUID();
      appendFileSync(file, JSON.stringify({ id, kind: "reserve", usd: most, work, at: new Date().toISOString() } satisfies Line) + "\n");
      return id;
    },
    lock
  );
}

/** The real cost, once the answer is in. */
export function settleUsd(id: string, usd: number, file = SPEND_FILE): void {
  // An answer that doesn't say what it used stays at its most.
  if (!(usd > 0)) throw new Error("A call that answered cost something");
  locked(file, () => appendFileSync(file, JSON.stringify({ id, kind: "settle", usd, at: new Date().toISOString() } satisfies Line) + "\n"));
}
