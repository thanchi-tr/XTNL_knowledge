/**
 * Every name given to `cached()` belongs to one place in the code. Two reads sharing a name hand each other their
 * values: on 2026-12-28 the Rules page broke whenever settlement had run first, because both used `dutyCursor:<user>`,
 * one for a row and one for a day. Pure: reads the source only.
 *
 * Run: npx tsx scripts/cache-keys-check.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `: ${detail}` : ""}`);
  }
}

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** The names a source text passes to cached(), with each `${…}` as '*'. */
function keysOf(source: string): string[] {
  return [...source.matchAll(/\bcached(?:<[^(]*>)?\(\s*(`[^`]*`|"[^"]*")/g)].map((m) => m[1].slice(1, -1).replace(/\$\{[^}]*\}/g, "*"));
}

check("the reader sees both quotings", keysOf('cached("a", []) + cached<X>(\n `b:${id}`, [])').join() === "a,b:*");

const at = new Map<string, string[]>();
for (const f of files(join(ROOT, "src"))) for (const k of keysOf(readFileSync(f, "utf8"))) at.set(k, [...(at.get(k) ?? []), f.slice(ROOT.length + 1)]);
check("the source's names are found", at.size >= 60, String(at.size));
for (const [key, where] of at) check(`'${key}' has one owner`, where.length === 1, where.join(" and "));

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
check("enrolled: life:suite runs this", (pkg.scripts["life:suite"] ?? "").includes("tsx scripts/cache-keys-check.ts"));

console.log(`\ncache-keys-check: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
