/**
 * The check-suite runner.
 *
 * `life:check` and `ui:check` used to be the suites themselves: sixty-one and
 * twenty-five `tsx` invocations chained with `&&` in one shell. That had two
 * faults, and the second is why this file exists at all.
 *
 *  1. It was not runnable. The chain crashed Node on Windows partway through —
 *     `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), src\win\async.c`
 *     — and `npm run ui:check` exited 127 having reported nothing. Every
 *     script passes on its own, so the chain was the entire fault. Each is
 *     spawned separately here, in its own process, several at a time.
 *
 *  2. `&&` stops at the first failure, so one broken check hid every check
 *     after it. In the crashing run that was sixteen of twenty-five, never
 *     executed and never missed. A run now always visits all of them and
 *     reports every failure together.
 *
 * The suites stay declarative in package.json, under `life:suite` and
 * `ui:suite`, because twenty-nine check scripts assert their own enrollment
 * and ordering against those strings ("ui:check runs this right after
 * crm-check"). Moving the list into this file would have silently voided all
 * of them, so the list stays where they already look and this parses it.
 *
 * A run is also readable now. The suites emit some twelve thousand PASS lines
 * between them, which is the same as emitting none; here each script is one
 * line and only failures print their detail.
 *
 * Usage:  tsx scripts/run-checks.ts <life|ui|all> [--only <substring>] [--skip <substring>] [--jobs <n>] [--verbose]
 */
import { spawn } from "node:child_process";
import { cpus } from "node:os";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

interface Check {
  name: string;
  script: string;
  args: string[];
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
};

/** One `tsx scripts/x-check.ts [--flags]` step of a suite string. */
function parseSuite(key: string): Check[] {
  const chain = pkg.scripts[key];
  if (!chain) throw new Error(`package.json has no "${key}" script`);
  return chain.split("&&").map((step) => {
    const parts = step.trim().split(/\s+/);
    if (parts[0] !== "tsx" || !parts[1]?.startsWith("scripts/")) {
      throw new Error(`"${key}" step is not a tsx check: ${step.trim()}`);
    }
    const script = parts[1];
    return { name: script.slice("scripts/".length, -".ts".length), script, args: parts.slice(2) };
  });
}

const life = parseSuite("life:suite");
const ui = parseSuite("ui:suite");
const SUITES: Record<string, Check[]> = { life, ui, all: [...life, ...ui] };

const argv = process.argv.slice(2);
const suiteName = argv.find((a) => !a.startsWith("--")) ?? "all";
const only = argv.includes("--only") ? argv[argv.indexOf("--only") + 1] : null;
const verbose = argv.includes("--verbose");

const suite = SUITES[suiteName];
if (!suite) {
  console.error(`Unknown suite "${suiteName}". Expected one of: ${Object.keys(SUITES).join(", ")}`);
  process.exit(2);
}

const skip = argv.includes("--skip") ? argv[argv.indexOf("--skip") + 1] : null;
const checks = suite.filter((c) => (!only || c.name.includes(only)) && (!skip || !c.name.includes(skip)));
if (checks.length === 0) {
  console.error(`No check in "${suiteName}" matches --only ${only}`);
  process.exit(2);
}

/**
 * The tally a check prints at the end. Two shapes are in use — "N passed, M
 * failed" and ingest-budget-check's "<name>: N failed" / "all passed" — and a
 * runner that knew only the first reported the second as a crash.
 */
function tally(out: string): { passed: number; failed: number } | null {
  const both = [...out.matchAll(/(\d[\d,]*) passed, (\d[\d,]*) (?:failed|FAILED)/g)];
  if (both.length > 0) {
    const m = both[both.length - 1];
    return { passed: Number(m[1].replace(/,/g, "")), failed: Number(m[2].replace(/,/g, "")) };
  }
  if (/:\s*all passed\s*$/m.test(out)) return { passed: 0, failed: 0 };
  const failedOnly = [...out.matchAll(/:\s*(\d+) failed\s*$/gm)];
  if (failedOnly.length > 0) {
    return { passed: 0, failed: Number(failedOnly[failedOnly.length - 1][1]) };
  }
  return null;
}

/**
 * Checks that time themselves against a wall-clock budget. They run alone,
 * after the rest: sharing the machine would measure the neighbours.
 */
const ALONE = new Set(["roadmap-hostile-check"]);

const jobsArg = argv.includes("--jobs") ? Number(argv[argv.indexOf("--jobs") + 1]) : NaN;
/** At most half the cores, and never more than 6: enough to be quick, not enough to starve the machine. */
const JOBS = Number.isInteger(jobsArg) && jobsArg > 0 ? jobsArg : Math.max(1, Math.min(6, Math.floor(cpus().length / 2)));

const width = Math.max(...checks.map((c) => c.name.length));
let totalPassed = 0;
let totalFailed = 0;
const broken: { name: string; detail: string }[] = [];
const started = Date.now();

/** One check in its own process (never a shell chain), with everything it printed. */
function spawnCheck(c: Check): Promise<{ status: number | null; out: string; ms: number }> {
  const t0 = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", c.script, ...c.args], { cwd: ROOT, env: process.env });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (d: Buffer) => chunks.push(d));
    child.stderr.on("data", (d: Buffer) => chunks.push(d));
    child.on("error", (err) => resolve({ status: 1, out: String(err), ms: Date.now() - t0 }));
    child.on("close", (status) => resolve({ status, out: Buffer.concat(chunks).toString("utf8"), ms: Date.now() - t0 }));
  });
}

async function runCheck(c: Check): Promise<void> {
  const { status, out, ms } = await spawnCheck(c);
  const t = tally(out);
  // A check that printed no tally at all and exited non-zero did not run to
  // its own end: that is a crash, not a failed assertion, and reads differently.
  const crashed = status !== 0 && t === null;
  const ok = status === 0 && (t === null || t.failed === 0);
  if (t) {
    totalPassed += t.passed;
    totalFailed += t.failed;
  }
  const count = t ? (t.passed > 0 ? `${t.passed}/${t.passed + t.failed}` : `${t.failed} failed`) : "—";
  console.log(`${(ok ? "ok" : crashed ? "CRASH" : "FAIL").padEnd(6)}${c.name.padEnd(width)}  ${count.padStart(12)}  ${(ms / 1000).toFixed(1).padStart(5)}s`);
  if (!ok) {
    const fails = out.split(/\r?\n/).filter((l) => /^\s*(FAIL\b|✗)/.test(l));
    broken.push({ name: c.name, detail: fails.length > 0 ? fails.join("\n") : out.split(/\r?\n/).slice(-20).join("\n") });
    if (crashed) totalFailed += 1;
  }
  if (verbose) console.log(out);
}

async function main(): Promise<void> {
  const shared = checks.filter((c) => !ALONE.has(c.name));
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(JOBS, shared.length) }, async () => {
      while (next < shared.length) await runCheck(shared[next++]);
    })
  );
  for (const c of checks.filter((k) => ALONE.has(k.name))) await runCheck(c);

  const elapsed = ((Date.now() - started) / 1000).toFixed(0);

  if (broken.length > 0) {
    console.log("");
    for (const b of broken) {
      console.log(`-- ${b.name} ${"-".repeat(Math.max(0, 58 - b.name.length))}`);
      console.log(b.detail);
      console.log("");
    }
  }

  console.log(
    `${checks.length - broken.length}/${checks.length} checks passed - ` +
      `${totalPassed.toLocaleString("en-GB")} assertions - ${totalFailed} failed - ${elapsed}s`
  );
  process.exit(broken.length > 0 ? 1 : 0);
}

void main();
