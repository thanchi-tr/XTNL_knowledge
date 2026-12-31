/**
 * A server file can't call a function that lives in a "use client" file: the build passes and the page fails when it is
 * opened. This walks every page, layout and route from the server side and names each call like that. No model, no database.
 *
 *   npx tsx scripts/client-calls-check.ts
 */
import "./_no-model";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

const SRC = resolve("src");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const fileOf = (from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
};
const parsed = new Map<string, { sf: ts.SourceFile; client: boolean }>();
const parse = (file: string) => {
  let at = parsed.get(file);
  if (!at) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.ES2022, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const first = sf.statements[0];
    at = { sf, client: first !== undefined && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client" };
    parsed.set(file, at);
  }
  return at;
};

/** Every use of a client file's export in this server file that isn't a component's tag or a prop's value. */
export function callsIn(sf: ts.SourceFile, isClient: (spec: string) => boolean): string[] {
  const names = new Map<string, string>();
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !ts.isStringLiteral(s.moduleSpecifier) || s.importClause?.isTypeOnly || !isClient(s.moduleSpecifier.text)) continue;
    const by = s.importClause?.namedBindings;
    if (s.importClause?.name) names.set(s.importClause.name.text, s.moduleSpecifier.text);
    if (by && ts.isNamespaceImport(by)) names.set(by.name.text, s.moduleSpecifier.text);
    if (by && ts.isNamedImports(by)) for (const e of by.elements) if (!e.isTypeOnly) names.set(e.name.text, s.moduleSpecifier.text);
  }
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    // Called, read from ("WORDS.title", "LIST[0]") or spread: each is only a reference on the server.
    const used = ts.isCallExpression(n) || ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n) || ts.isSpreadElement(n) || ts.isTemplateSpan(n) ? n.expression : null;
    const tag = n.parent !== undefined && (ts.isJsxOpeningElement(n.parent) || ts.isJsxSelfClosingElement(n.parent) || ts.isJsxClosingElement(n.parent));
    if (used && !tag && ts.isIdentifier(used) && names.has(used.text)) out.push(`${used.text} from ${names.get(used.text)}, line ${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

let failed = 0;
const check = (name: string, ok: boolean, why = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !why ? "" : ` | ${why}`}`);
};

const sample = (code: string) => callsIn(ts.createSourceFile("s.tsx", code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX), (s) => s === "./client").length;
check("a call, a read and a spread are found", sample(`import { f, WORDS, LIST } from "./client"; f(); WORDS.a; [...LIST];`) === 3);
check("a component, a prop and a type are not", sample(`import { Box, onTap, type T } from "./client"; const x = <Box a={onTap} />; const y: T = 1;`) === 0);
check("a file of the server's own is not", sample(`import { f } from "./server"; f();`) === 0);

const entries = walk(join(SRC, "app")).filter((f) => /[\\/](?:page|layout|template|loading|not-found|default|route)\.tsx?$/.test(f));
const seen = new Set<string>();
const found: string[] = [];
const queue = [...entries];
while (queue.length > 0) {
  const file = queue.pop()!;
  if (seen.has(file)) continue;
  seen.add(file);
  const { sf, client } = parse(file);
  if (client) continue;
  for (const c of callsIn(sf, (spec) => ((to) => to !== null && parse(to).client)(fileOf(file, spec)))) found.push(`${relative(SRC, file)}: ${c}`);
  for (const s of sf.statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    if (ts.isImportDeclaration(s) && s.importClause?.isTypeOnly) continue;
    const to = fileOf(file, s.moduleSpecifier.text);
    if (to && /\.tsx?$/.test(to)) queue.push(to);
  }
}
check("the walk reached the app", entries.length > 30 && seen.size > 200, `${entries.length} pages, ${seen.size} files`);
check("no server file calls into a client file", found.length === 0, found.join("; "));
if (failed > 0) process.exit(1);
console.log(`client-calls-check: all pass (${seen.size} files)`);
