/**
 * The site's login (src/lib/login.ts, src/proxy.ts): the rules run as they are, and the gate covers every route there is.
 * No database, no server. scripts/login-e2e.ts attacks a real build.
 *   npx tsx scripts/login-check.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as L from "../src/lib/login";
import { loginHtml } from "../src/lib/login-page";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : ` — ${JSON.stringify(got)}`}`);
};
const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const walk = (dir: string): string[] => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

const ENV = { NODE_ENV: "production", DATABASE_URL: "postgresql://someone:something@localhost:5432/x", DEFAULT_USER_ID: "u" };
const key = L.signingKeyOf(ENV)!;
const NOW = Date.parse("2027-01-02T12:00:00Z");
const H = 3_600_000;
const epoch = L.newEpoch();

async function main() {
  // ── the key ──
  check("the gate stands in production, and elsewhere only when asked", L.loginEnforced(ENV) && !L.loginEnforced({ NODE_ENV: "development" }) && L.loginEnforced({ NODE_ENV: "development", XTNL_LOGIN: "1" }));
  check("no secret, or no user: no key, so nothing is let in", L.signingKeyOf({ ...ENV, DATABASE_URL: "" }) === null && L.signingKeyOf({ ...ENV, DATABASE_URL: undefined }) === null && L.signingKeyOf({ ...ENV, DEFAULT_USER_ID: " " }) === null);
  check("another database or another user is another key", !key.equals(L.signingKeyOf({ ...ENV, DATABASE_URL: `${ENV.DATABASE_URL}y` })!) && !key.equals(L.signingKeyOf({ ...ENV, DEFAULT_USER_ID: "v" })!));

  // ── the cookie ──
  const token = L.makeToken(key, epoch, NOW);
  check("a cookie reads back", JSON.stringify(L.readToken(key, token, NOW + H)) === JSON.stringify({ at: NOW, epoch }));
  const other = L.signingKeyOf({ ...ENV, DATABASE_URL: `${ENV.DATABASE_URL}y` })!;
  const p = token.split(".");
  const bad: [string, string | undefined][] = [
    ["none", undefined],
    ["empty", ""],
    ["another server's", L.makeToken(other, epoch, NOW)],
    ["a later time put in", [p[0], (NOW + 9 * H).toString(36), p[2], p[3]].join(".")],
    ["another epoch put in", [p[0], p[1], L.newEpoch(), p[3]].join(".")],
    ["its signature cut", token.slice(0, -1)],
    ["its signature empty", `${p[0]}.${p[1]}.${p[2]}.`],
    ["one part more", `${token}.x`],
    ["a phone key", L.makePhoneKey(key, epoch)],
    ["from tomorrow", L.makeToken(key, epoch, NOW + 24 * H)],
    ["not used for 181 days", L.makeToken(key, epoch, NOW - 181 * 24 * H)],
  ];
  for (const [what, t] of bad) check(`refused: a cookie that is ${what}`, L.readToken(key, t, NOW) === null);
  const all = [...token].every((_, i) => L.readToken(key, token.slice(0, i) + (token[i] === "A" ? "B" : "A") + token.slice(i + 1), NOW) === null || i === token.length - 1);
  check("refused: a cookie with any one letter changed", all);
  check("over https the cookie is bound to this host and to https, and no script can read it", L.cookieNameOf(true).startsWith("__Host-") && JSON.stringify(L.cookieOptionsOf(true)) === JSON.stringify({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 15552000 }));

  // ── the phone's key ──
  const pk = L.makePhoneKey(key, epoch);
  check("a phone key reads back, the scheme in any case", L.readPhoneKey(key, `Bearer ${pk}`) === epoch && L.readPhoneKey(key, `bearer ${pk}`) === epoch);
  check("refused: another server's, none, a cookie, one letter changed", [L.makePhoneKey(other, epoch), "", token, pk.slice(0, -2) + (pk.at(-2) === "A" ? "B" : "A") + pk.at(-1)].every((k) => L.readPhoneKey(key, `Bearer ${k}`) === null) && L.readPhoneKey(key, pk) === null && L.readPhoneKey(key, null) === null);

  // ── the gate ──
  const ask = (path: string, o: Partial<L.GateAsk> = {}) => L.gateOf({ method: "GET", path, action: false, token: null, phone: null, ownMobileToken: false, now: NOW, ...o });
  const files = walk("src/app");
  const segs = (f: string) => "/" + f.replace(/^src\/app\//, "").split("/").slice(0, -1).filter((s) => !/^\(.*\)$/.test(s)).map((s) => s.replace(/^\[\[?(\.\.\.)?\w+\]?\]$/, "abc")).join("/");
  const pages = files.filter((f) => /\/page\.tsx$/.test(f)).map(segs);
  const routes = files.filter((f) => /\/route\.tsx?$/.test(f)).map(segs);
  check("there are pages and routes to cover", pages.length > 20 && routes.length > 40, [pages.length, routes.length]);
  check("signed out, every page goes to the login", pages.every((x) => ask(x) === "LOGIN"), pages.filter((x) => ask(x) !== "LOGIN"));
  const open = ["/login", "/login/renew", "/api/assetlinks", "/api/health", ...L.OWN_SECRET];
  check("signed out, every route but the login, the asset link, the health answer and the schedulers' is refused", routes.filter((x) => !["LOGIN", "DENY"].includes(ask(x))).sort().join() === open.sort().join(), routes.filter((x) => !["LOGIN", "DENY"].includes(ask(x))));
  check("signed out, nothing can be posted but the password and a scheduler's call", [...pages, ...routes].filter((x) => ask(x, { method: "POST" }) !== "DENY").sort().join() === ["/login", ...L.OWN_SECRET].sort().join(), [...pages, ...routes].filter((x) => ask(x, { method: "POST" }) !== "DENY"));
  check("…nor put, patched or deleted at all", ["PUT", "PATCH", "DELETE", "OPTIONS", "TRACE", "QUERY"].every((method) => [...pages, ...routes, ...L.PUBLIC_READS].every((x) => ask(x, { method }) === "DENY")));
  const everywhere = [...pages, ...routes, ...L.PUBLIC_READS];
  check("a Server Action is never public, whatever address it is sent to and with whatever key", everywhere.every((x) => ask(x, { method: "POST", action: true }) === "DENY" && ask(x, { action: true }) === "DENY" && ask(x, { method: "POST", action: true, phone: epoch, ownMobileToken: true }) === "DENY"));
  check("an address that isn't there, or is written oddly, is refused too", ["/nothing", "/LOGIN", "/login/", "/login/x", "/%6cogin", "//login", "/now.rsc", "/_next/image", "/_next/data/x/now.json", "/api", "/api/mobile", "/icon.svg/x", "/.env"].every((x) => ["LOGIN", "DENY"].includes(ask(x))));
  const fresh = { at: NOW - L.FRESH_MS + 1, epoch };
  const stale = { at: NOW - L.FRESH_MS, epoch };
  check("signed in, within the hour: in", ["/now", "/places/photo/abc", "/api/celebrations"].every((x) => ask(x, { token: fresh }) === "PASS") && ask("/now", { method: "POST", action: true, token: fresh }) === "PASS");
  check("…after it, asked about first", ask("/now", { token: stale }) === "CONFIRM" && ask("/now", { method: "POST", action: true, token: stale }) === "CONFIRM");
  const mobile = routes.filter((x) => x.startsWith(L.MOBILE_PREFIX));
  check("the phone's routes want its key: a browser's cookie is not one", mobile.length > 20 && mobile.every((x) => ask(x) === "DENY" && ask(x, { token: fresh }) === "DENY" && ask(x, { phone: epoch }) === "PHONE" && ask(x, { method: "POST", phone: epoch }) === "PHONE"));
  check("the phone's key opens nothing else", [...pages, ...routes].filter((x) => !mobile.includes(x) && !open.includes(x)).every((x) => ["LOGIN", "DENY"].includes(ask(x, { phone: epoch }))));
  check("with the server's own MOBILE_API_TOKEN they open, as before", mobile.every((x) => ask(x, { ownMobileToken: true }) === "PASS"));
  check("…only when the request carries it: unset, blank, missing or another is no", L.bearerIs("Bearer abc", "abc") && L.bearerIs("bearer  abc ", " abc ") && ![["Bearer abc", ""], ["Bearer abc", undefined], ["Bearer ", ""], ["Bearer ", " "], [null, "abc"], ["abc", "abc"], ["Bearer abd", "abc"], ["Bearer abcd", "abc"]].some(([h, t]) => L.bearerIs(h, t)));
  check("health says only whether the database answers", /\{ ok(: [^,}]+)? \}/.test(read("src/app/api/health/route.ts")));

  const proxy = read("src/proxy.ts");
  const matcher = /matcher: \["(.+?)"\]/.exec(proxy)?.[1] ?? "";
  check("the gate runs on every address but the build's own files", matcher === "/((?!_next/static/).*)", matcher);
  check("the build's page for a missing address is made without the user's data", /async function load\(\) \{\n(\s*\/\/.*\n)*\s*if \(process\.env\.NEXT_PHASE === "phase-production-build"\) return null;/.test(read("src/components/shell/ShellDataSlot.tsx")));
  check("a login that can't be asked about lets nobody in", (proxy.match(/NextResponse\.next\(\)/g) ?? []).length === 5 && /if \(res\.kind === "UNKNOWN"\) return unsure\(\);/.test(proxy) && /if \(res\.kind !== "YES"\) return/.test(proxy));
  check("the gate itself reads no database", !/prisma|login-server/.test(proxy) && !/prisma|login-server/.test(read("src/lib/login.ts").replace(/\/\*[\s\S]*?\*\//g, "")));
  check("there is no second gate file to be read instead", !walk("src").some((f) => /^src\/middleware\./.test(f)) && !readdirSync(ROOT).some((f) => /^(proxy|middleware)\./.test(f)));
  for (const r of L.OWN_SECRET) check(`${r} checks a secret of its own`, /runReminderDispatch\(request\)|runLifeCron\(|degradeCronRefusal\(|handle(Prepare|Send)\(request/.test(read(`src/app${r}/route.ts`)));
  const crons = (JSON.parse(read("vercel.json")) as { crons: { path: string }[] }).crons.map((c) => c.path);
  check("every scheduled route gets past the gate: it has no login to show", crons.length >= 8 && crons.every((p) => L.OWN_SECRET.includes(p) && ask(p) === "PASS"), crons.filter((p) => !L.OWN_SECRET.includes(p)));
  const publicFiles = readdirSync(join(ROOT, "public"), { withFileTypes: true }).filter((d) => d.isFile()).map((d) => `/${d.name}`);
  check("every public file is either on the list or behind the login", publicFiles.every((f) => ask(f) === (L.PUBLIC_READS.includes(f) ? "PASS" : "LOGIN")));
  const actions = read("src/app/actions/login.ts");
  const bodies = actions.split("export async function ").slice(1);
  check("each Settings › Login action asks the database first", bodies.length === 4 && bodies.every((b) => /return signedIn\(/.test(b)) && /if \(!\(await currentLogin\(/.test(actions));

  // ── where to go after ──
  const goes: [unknown, string][] = [
    ["/today", "/today"],
    ["/review?view=run", "/review?view=run"],
    ["/places/abc", "/places/abc"],
    ...["", null, 5, "today", "//evil.example", "/\\evil.example", "/\t/evil.example", "https://evil.example", "/..//evil.example", "javascript:alert(1)", "/login", "/login?next=/login", "/api/mobile/v1/status", "/", `/${"a".repeat(1001)}`].map((x): [unknown, string] => [x, "/now"]),
  ];
  for (const [raw, want] of goes) check(`after signing in, ${JSON.stringify(raw)?.slice(0, 40)} goes to ${want}`, L.nextPathOf(raw) === want, L.nextPathOf(raw));

  // ── the password ──
  const no = ["", "short", "123456789", "aaaaaaaaaaaaaa", "password12", "qwerty12345", "x".repeat(201), undefined, 5];
  for (const x of no) check(`too weak: ${JSON.stringify(x)?.slice(0, 20)}`, L.passwordProblem(x) !== null);
  check("a few words will do; the two must match", L.passwordProblem("green tree on a hill") === null && L.passwordProblem("green tree on a hill", "green tree on a hill") === null && /match/.test(L.passwordProblem("green tree on a hill", "green tree on a hilL")!));
  const hash = await L.hashPassword("green tree on a hill");
  check("the password is never in what is stored, and its salt is its own", hash.startsWith("scrypt$32768$8$1$") && !hash.includes("green") && (await L.hashPassword("green tree on a hill")) !== hash);
  check("right, wrong, and nothing at all", (await L.checkPassword("green tree on a hill", hash)) && !(await L.checkPassword("green tree on a hilL", hash)) && !(await L.checkPassword("", hash)) && !(await L.checkPassword(undefined, hash)) && !(await L.checkPassword("x", "junk")));

  // ── the limit ──
  let tries: unknown = {};
  const a = L.addressKey("203.0.113.9");
  let let_in = 0;
  for (let i = 0; i < 20; i++) {
    const r = L.reserveTry(tries, a, NOW + i * 1000);
    if (r.ok) {
      let_in++;
      tries = r.tries;
    }
  }
  check("one address has eight tries in a quarter of an hour", let_in === L.TRY_LIMIT, let_in);
  const wait = L.reserveTry(tries, a, NOW + 60_000);
  check("…is told how long to wait", !wait.ok && L.waitLine(wait.waitMs) === "Too many tries. Wait 14 minutes, then try again.", wait);
  check("…and may try again after it", L.reserveTry(tries, a, NOW + L.TRY_WINDOW_MS).ok);
  check("another address isn't held up by it", L.reserveTry(tries, L.addressKey("198.51.100.4"), NOW).ok);
  check("the right password clears that address", !(a in L.clearTries(tries, a, NOW + 20_000)));
  let many: unknown = {};
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const r = L.reserveTry(many, L.addressKey(`10.0.${i >> 8}.${i & 255}`), NOW + i);
    if (r.ok) {
      n++;
      many = r.tries;
    }
  }
  check("many addresses together run out too, and what is kept stays small", n === L.ALL_LIMIT && Object.keys(many as object).length <= 102, [n, Object.keys(many as object).length]);
  check("one home's IPv6 addresses are one address; an address is never kept as it is", L.addressKey("2001:db8:1:2:aaaa::1") === L.addressKey("2001:db8:1:2:bbbb::9") && L.addressKey("2001:db8:1:3::1") !== L.addressKey("2001:db8:1:2::1") && !a.includes("203"));
  const filled = { all: { n: L.ALL_LIMIT, at: NOW } };
  check("strangers using them all up don't stop a signed-in browser changing its password", !L.reserveTry(filled, a, NOW).ok && L.reserveTry(filled, a, NOW, true).ok && !L.reserveTry(tries, a, NOW + 60_000, true).ok);
  check("a broken record of tries is no tries, never a way past", L.reserveTry("junk", a, NOW).ok && L.reserveTry(null, a, NOW).ok && L.reserveTry([1], a, NOW).ok);

  // ── the page ──
  const html = loginHtml({ kind: "ENTER", next: '/library?q="><script>x</script>', error: "<b>no</b>" }, "N");
  check("what is put in the page can't become part of it", !html.includes("<script>x") && !html.includes("<b>no") && (html.match(/<script/g) ?? []).length === 1);
  check("it is a plain form, with no address but this site's", /<form method="post" action="\/login">/.test(html) && !/https?:\/\//.test(html));
  check("the first visit asks twice, later ones once", (loginHtml({ kind: "CREATE", next: "/now" }, "N").match(/type="password" required/g) ?? []).length === 2 && (html.match(/type="password" required/g) ?? []).length === 1);
  check("the login's page takes nothing from the app", !/@\/components|layout|getCurrentUserId/.test((read("src/app/login/route.ts") + read("src/lib/login-page.ts")).replace(/\/\*[\s\S]*?\*\//g, "")));

  const sql = read("prisma/migrations/20270110000000_site_login/migration.sql").replace(/--.*$/gm, "");
  check("the migration only adds its own table, closed to Supabase's public API", !/DROP|DELETE|TRUNCATE|UPDATE /i.test(sql) && (sql.match(/CREATE TABLE/g) ?? []).length === 1 && /ALTER TABLE "public"\."SiteLogin" ENABLE ROW LEVEL SECURITY/.test(sql) && !/CREATE POLICY/.test(sql) && (sql.match(/"public"\."(\w+)"/g) ?? []).every((t) => t === '"public"."SiteLogin"'));
  check("the suite runs this", read("package.json").includes("tsx scripts/login-check.ts"));

  console.log(`login-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main();
