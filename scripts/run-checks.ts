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
 *     spawned separately here, in its own process.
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
 * Usage:  tsx scripts/run-checks.ts <life|ui|all> [--only <substring>] [--verbose]
 */
import { spawnSync } from "node:child_process";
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

const checks = only ? suite.filter((c) => c.name.includes(only)) : suite;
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

const width = Math.max(...checks.map((c) => c.name.length));
let totalPassed = 0;
let totalFailed = 0;
const broken: { name: string; detail: string }[] = [];
const started = Date.now();

for (const c of checks) {
  const t0 = Date.now();
  // One at a time, each in its own process: this is what the `&&` chain could
  // not survive. `--import tsx` rather than the `tsx` shim, so there is no
  // extra shell between this and the check.
  const run = spawnSync(process.execPath, ["--import", "tsx", c.script, ...c.args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: process.env,
  });
  const out = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const t = tally(out);
  // A check that printed no tally at all and exited non-zero did not run to
  // its own end: that is a crash, not a failed assertion, and reads differently.
  const crashed = run.status !== 0 && t === null;
  const ok = run.status === 0 && (t === null || t.failed === 0);

  if (t) {
    totalPassed += t.passed;
    totalFailed += t.failed;
  }

  const count = t ? (t.passed > 0 ? `${t.passed - t.failed}/${t.passed}` : `${t.failed} failed`) : "—";
  console.log(`${(ok ? "ok" : crashed ? "CRASH" : "FAIL").padEnd(6)}${c.name.padEnd(width)}  ${count.padStart(12)}  ${secs.padStart(5)}s`);

  if (!ok) {
    const fails = out.split(/\r?\n/).filter((l) => /^\s*(FAIL\b|✗)/.test(l));
    broken.push({ name: c.name, detail: fails.length > 0 ? fails.join("\n") : out.split(/\r?\n/).slice(-20).join("\n") });
    if (crashed) totalFailed += 1;
  }
  if (verbose) console.log(out);
}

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
