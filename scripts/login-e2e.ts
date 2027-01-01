/**
 * The login against a real build: every page, route, photo and action tried without it, then the whole way in and out.
 * LOCAL ONLY: the throwaway database "brain" in the rehearsal container, a made-up user, and its own port. It takes away
 * what it made. Run `npx next build` first.
 *   npx tsx scripts/login-e2e.ts
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as L from "../src/lib/login";

const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
const NOWHERE = "postgresql://postgres:rehearsal@localhost:1/brain?connect_timeout=2";
const USER = `rehearse-login-${randomUUID()}`;
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.DEFAULT_USER_ID = USER;
const ROOT = join(__dirname, "..");
let bad = 0;
let good = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (ok) good++;
  else bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || got === undefined ? "" : ` | ${JSON.stringify(got).slice(0, 700)}`}`);
};

async function serve(port: number, env: Record<string, string>): Promise<{ child: ChildProcess; at: string }> {
  const child = spawn(process.execPath, [join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: "production", GEMINI_API_KEY: "", CRON_SECRET: "", REMINDER_DISPATCH_SECRET: "", MOBILE_API_TOKEN: "", VAPID_PRIVATE_KEY: "", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const at = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${at}/icon.svg`).then((r) => r.ok, () => false)) return { child, at };
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("the build didn't start");
}

async function main() {
  if (!existsSync(join(ROOT, ".next/BUILD_ID"))) throw new Error("Run npx next build first");
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (name !== "brain") throw new Error("not the throwaway database");
  const servers: ChildProcess[] = [];
  try {
    const { child, at } = await serve(3217, {});
    servers.push(child);
    const key = L.signingKeyOf({ DATABASE_URL: LOCAL, DEFAULT_USER_ID: USER })!;
    const ask = (path: string, init: RequestInit & { cookie?: string } = {}) => fetch(at + path, { redirect: "manual", ...init, headers: { ...(init.cookie ? { cookie: `xtnl-login=${init.cookie}` } : {}), ...(init.headers as Record<string, string>) } });
    const form = (fields: Record<string, string>, headers: Record<string, string> = {}) => ask("/login", { method: "POST", body: new URLSearchParams(fields), headers: { origin: at, ...headers } });

    // 1. Every address in the build, with no login at all.
    const paths = Object.keys(JSON.parse(readFileSync(join(ROOT, ".next/server/app-paths-manifest.json"), "utf8")) as Record<string, string>)
      .map((k) => k.replace(/\/(page|route)$/, "").replace(/\/\([^)]*\)/g, "").replace(/\[\[?(\.\.\.)?\w+\]?\]/g, "abc") || "/")
      .filter((p) => p !== "/_not-found" && p !== "/_global-error");
    const publicFiles = readdirSync(join(ROOT, "public"), { withFileTypes: true }).filter((d) => d.isFile()).map((d) => `/${d.name}`);
    const actionIds = Object.keys((JSON.parse(readFileSync(join(ROOT, ".next/server/server-reference-manifest.json"), "utf8")) as { node: Record<string, unknown> }).node);
    check("there is a build to try", paths.length > 70 && actionIds.length > 100, [paths.length, actionIds.length]);
    // next.config.ts forwards these to their new names before the gate; the new names are held.
    const RENAMED = new Set(["/workspace", "/taxonomy"]);
    const mayRead = new Set<string>(L.PUBLIC_READS);
    const open: string[] = [];
    const chunk = async <T,>(list: readonly T[], run: (x: T) => Promise<void>) => {
      for (let i = 0; i < list.length; i += 12) await Promise.all(list.slice(i, i + 12).map(run));
    };
    await chunk([...new Set([...paths, ...publicFiles, "/", "/nothing-here", "/now?x=1", "/workspace", "/chest/nope", "/chest/v1/nope.webp", "/api/mobile/nope"])], async (p) => {
      const r = await ask(p);
      const to = r.headers.get("location") ?? "";
      const held = r.status === 401 || (r.status === 307 && (/\/login(\?|$)/.test(to) || p === "/")) || (r.status === 308 && RENAMED.has(p)) || (L.OWN_SECRET.includes(p) && [401, 503].includes(r.status)) || (p.startsWith("/api/cron/goals/") && r.status === 204 && (await r.text()) === "");
      if (!held && !mayRead.has(p)) open.push(`${p} ${r.status} ${to}`);
    });
    check(`signed out, all ${paths.length} addresses and every public file are held or on the short list`, open.length === 0, open);
    const ran: string[] = [];
    await chunk([...paths, ...publicFiles], async (p) => {
      if (p === "/login") return;
      const r = await ask(p, { method: "POST", body: "{}", headers: { "content-type": "application/json", origin: at } });
      if (r.status !== 401 && !(r.status === 308 && RENAMED.has(p)) && !(L.OWN_SECRET.includes(p) && [405, 503].includes(r.status))) ran.push(`${p} ${r.status}`);
    });
    check("…and nothing can be posted to any of them", ran.length === 0, ran);

    // 2. A Server Action, sent where the login is open.
    const acted: string[] = [];
    await chunk(actionIds, async (id) => {
      for (const p of ["/login", "/sw.js", "/chest/nope", "/api/health"]) {
        const r = await ask(p, { method: "POST", body: "[]", headers: { "next-action": id, "content-type": "text/plain;charset=UTF-8", origin: at } });
        if (r.status !== 401) acted.push(`${id} ${p} ${r.status}`);
      }
    });
    check(`none of the ${actionIds.length} actions runs through an open address`, acted.length === 0, acted.slice(0, 5));
    const lost = await ask("/now", { method: "POST", body: "[]", headers: { "next-action": actionIds[0], origin: at } });
    check("…and the page that sent it gets the words to show", lost.headers.get("content-type") === "text/plain" && /signed out/.test(await lost.text()), lost.headers.get("content-type"));
    const missing = readFileSync(join(ROOT, ".next/server/pages/404.html"), "utf8");
    check("the build's page for a missing address holds nothing of the user's", missing.includes("ShellDataBridge") && /\\"data\\":null/.test(missing) && !/\\"badges\\"|\\"owed\\"|\\"asks\\"/.test(missing));
    const nowhere = await fetch(`${at}/_next/static/nope.js`).then((r) => r.text());
    check("…and neither does a missing build file", !/badges|owed|asks/.test(nowhere));
    const body = new FormData();
    body.set(`$ACTION_ID_${actionIds[0]}`, "");
    const plain = await ask("/login", { method: "POST", body, headers: { origin: at } });
    check("…nor as a plain form", !(plain.headers.get("content-type") ?? "").includes("component") && ![200, 303].includes(plain.status), plain.status);

    // 3. Ways round a gate.
    for (const [what, headers] of [
      ["the framework's own inner header", { "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy" }],
      ["a router's request", { rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" }],
      ["an address in another header", { "x-original-url": "/login", "x-rewrite-url": "/login", "x-forwarded-uri": "/login", "x-invoke-path": "/login", "x-matched-path": "/login" }],
      ["a made-up cookie", { cookie: "xtnl-login=w1.x.y.z; __Host-xtnl-login=1" }],
    ] as [string, Record<string, string>][]) {
      const r = await ask("/today", { headers });
      check(`held: ${what}`, r.status === 307 && /\/login/.test(r.headers.get("location") ?? ""), [r.status, r.headers.get("location")]);
    }
    for (const p of ["/now.rsc", "/today.segments/_tree.segment.rsc", "/_next/static/../../now", "/_next/static/%2e%2e/%2e%2e/now", "/login/..%2fnow", "/login%2f..%2fnow", "/;/now", "/_next/image?url=%2Fplaces%2Fphoto%2Fabc&w=64&q=75"]) {
      const r = await ask(p);
      const text = await r.text();
      check(`held: ${p}`, r.status !== 200 && !/self\.__next_f|\$L/.test(text), [r.status, text.slice(0, 80)]);
    }

    // 4. The first visit sets the password.
    const first = await ask("/login?next=/today");
    const html = await first.text();
    check("the first visit asks for a new password, and shows nothing of the app's", first.status === 200 && /Choose a password/.test(html) && !/_next\/static|self\.__next_f/.test(html) && /default-src 'none'/.test(first.headers.get("content-security-policy") ?? ""));
    check("a short one is refused", (await form({ first: "1", password: "short", again: "short", next: "/today" })).status === 400);
    check("two that differ are refused", (await form({ first: "1", password: "green tree on a hill", again: "green tree", next: "/today" })).status === 400);
    check("another site can't set it", (await form({ first: "1", password: "green tree on a hill", again: "green tree on a hill" }, { origin: "https://evil.example" })).status === 403 && (await prisma.siteLogin.count({ where: { userId: USER } })) === 0);
    const both = await Promise.all(["green tree on a hill", "another long password"].map((w) => form({ first: "1", password: w, again: w, next: "/today" })));
    const won = both.findIndex((r) => r.status === 303);
    check("two at once: one is set, the other is told to sign in", both.filter((r) => r.status === 303).length === 1 && both.filter((r) => r.status === 409).length === 1, both.map((r) => r.status));
    const password = ["green tree on a hill", "another long password"][won];
    const jar = (r: Response) => /xtnl-login=([^;]*)/.exec(r.headers.getSetCookie().join("\n"))?.[1] ?? "";
    const cookie = jar(both[won]);
    check("it signs you in and takes you where you were going", both[won].headers.get("location") === "/today" && L.readToken(key, cookie, Date.now()) !== null && /HttpOnly/i.test(both[won].headers.getSetCookie()[0]) && /SameSite=lax/i.test(both[won].headers.getSetCookie()[0]));
    check("nobody can set it a second time", (await form({ first: "1", password: "a third long password", again: "a third long password" })).status === 409);

    // 5. Signed in.
    for (const p of ["/now", "/today", "/settings", "/api/celebrations", "/api/scheduled/due", "/api/health"]) {
      const r = await ask(p, { cookie });
      check(`signed in: ${p} opens`, r.status === 200, r.status);
    }
    const settings = await (await ask("/settings", { cookie })).text();
    check("Settings has the login's section", /Sign out here/.test(settings) && /Make a key/.test(settings));
    check("the login's page sends you on", (await ask("/login?next=/places", { cookie })).headers.get("location") === "/places");
    const older = L.makeToken(key, L.readToken(key, cookie, Date.now())!.epoch, Date.now() - 3 * 3_600_000);
    const renewed = await ask("/now", { cookie: older });
    const again = jar(renewed);
    check("after an hour it is asked about and renewed, and the page still opens", renewed.status === 200 && Date.now() - (L.readToken(key, again, Date.now())?.at ?? 0) < 60_000, renewed.status);
    const back = await ask("/login?next=/places", { cookie: older });
    check("the login's page renews it too, so it can't be sent back and forth", back.headers.get("location") === "/places" && Date.now() - (L.readToken(key, jar(back), Date.now())?.at ?? 0) < 60_000);
    const gone = L.makeToken(key, L.newEpoch(), Date.now() - 2 * 3_600_000);
    const out = await ask("/now", { cookie: gone });
    check("a browser signed out elsewhere is out, and its cookie cleared", out.status === 307 && jar(out) === "" && /Max-Age=0/i.test(out.headers.getSetCookie().join()), [out.status, out.headers.getSetCookie()]);
    check("…its saves too", (await ask("/api/celebrations", { method: "POST", cookie: gone, body: "{}", headers: { "content-type": "application/json" } })).status === 401);

    // 6. The phone.
    const phone = (k: string | null) => ask("/api/mobile/v1/status", { headers: k ? { authorization: `Bearer ${k}` } : {} });
    const none = await phone(null);
    check("the phone with no key: refused, in the words the app reads", none.status === 401 && ((await none.json()) as { code?: string }).code === "auth");
    check("a browser's cookie doesn't open the phone's routes", (await ask("/api/mobile/v1/check", { cookie })).status === 401);
    const S = await import("../src/lib/login-server");
    const k1 = await S.makePhone();
    check("a key made in Settings opens them", (await phone(k1)).status === 200);
    check("…and nothing else", (await ask("/now", { headers: { authorization: `Bearer ${k1}` } })).status === 307);
    const k2 = await S.makePhone();
    check("a new key works at once", (await phone(k2)).status === 200);
    check("a made-up key doesn't", (await phone(L.makePhoneKey(L.signingKeyOf({ DATABASE_URL: NOWHERE, DEFAULT_USER_ID: USER })!, L.newEpoch()))).status === 401);

    // 7. Wrong passwords, all at once.
    const wrong = await Promise.all(Array.from({ length: 14 }, (_, i) => form({ password: `wrong one number ${i}`, next: "/now" }, { "x-forwarded-for": "203.0.113.7" })));
    const count = (s: number) => wrong.filter((r) => r.status === s).length;
    check("fourteen wrong tries at once: eight are looked at, the rest must wait", count(401) === 8 && count(429) === 6, wrong.map((r) => r.status));
    check("…even the right one, from there", (await form({ password }, { "x-forwarded-for": "203.0.113.7" })).status === 429);
    const right = await form({ password, next: "//evil.example" }, { "x-forwarded-for": "198.51.100.5" });
    check("…but not from anywhere else, and only to this site", right.status === 303 && right.headers.get("location") === "/now", [right.status, right.headers.get("location")]);
    const row = await prisma.siteLogin.findUniqueOrThrow({ where: { userId: USER } });
    check("what is stored holds no password and no address", !JSON.stringify(row).includes(password) && !JSON.stringify(row).includes("203.0.113.7"));

    // 8. Changing it, and signing out everywhere.
    check("the current password is asked for", !(await S.changePassword("not the one at all", "blue boat by the pier", "blue boat by the pier", "192.0.2.1")).ok);
    const device = (n: string) => prisma.pushSubscription.create({ data: { userId: USER, endpoint: `https://fcm.googleapis.com/fcm/send/${USER}-${n}`, p256dh: "x", auth: "x" } });
    const [here] = [await device("here"), await device("tablet")];
    const changed = await S.changePassword(password, "blue boat by the pier", "blue boat by the pier", "192.0.2.1", new Date(), here.endpoint);
    check("…and only this browser still gets messages", JSON.stringify((await prisma.pushSubscription.findMany({ where: { userId: USER } })).map((x) => x.id)) === JSON.stringify([here.id]));
    check("changing it signs the others out and keeps this one", changed.ok && !(await S.stands({ epoch: L.readToken(key, cookie, Date.now())!.epoch })) && (await S.stands({ epoch: L.readToken(key, changed.token, Date.now())!.epoch })) && (await form({ password }, { "x-forwarded-for": "192.0.2.2" })).status === 401);
    await S.signOutEverywhere();
    const left = await prisma.siteLogin.findUniqueOrThrow({ where: { userId: USER } });
    check("everywhere: this one, and the phone", (await prisma.pushSubscription.count({ where: { userId: USER } })) === 0 && changed.ok && !(await S.stands({ epoch: L.readToken(key, changed.token, Date.now())!.epoch })) && left.phoneEpoch === null && !(await S.stands({ phone: L.readPhoneKey(key, `Bearer ${k2}`)! })));

    // 9. With the database out of reach.
    const down = await serve(3218, { DATABASE_URL: NOWHERE, DIRECT_URL: NOWHERE });
    servers.push(down.child);
    const k = L.signingKeyOf({ DATABASE_URL: NOWHERE, DEFAULT_USER_ID: USER })!;
    const at2 = (p: string, c?: string) => fetch(down.at + p, { redirect: "manual", headers: c ? { cookie: `xtnl-login=${c}` } : {} });
    const page = await at2("/login");
    check("the login says so, and never offers a new password", page.status === 503 && /reach your data/.test(await page.text()));
    check("signed out is still out", (await at2("/now")).status === 307);
    check("the error screen still learns that the database is the trouble", (await at2("/api/health")).status === 503);
    const old = L.makeToken(k, L.newEpoch(), Date.now() - 5 * 3_600_000);
    const sent = await at2("/now", old);
    check("a browser that can't be asked about isn't let in, and keeps its cookie", sent.status === 307 && /\/login/.test(sent.headers.get("location") ?? "") && sent.headers.getSetCookie().length === 0, [sent.status, sent.headers.getSetCookie()]);
    check("…and is told, not sent round in circles", (await at2("/login", old)).status === 503 && (await at2("/api/celebrations", old)).status === 503);
    const unasked = await fetch(`${down.at}/api/mobile/v1/status`, { headers: { authorization: `Bearer ${L.makePhoneKey(k, L.newEpoch())}` } });
    check("nor is a phone's key: the app keeps what it has and tries later", unasked.status === 503 && ((await unasked.json()) as { code?: string }).code === "server");

    // 10. With the server's own token for the phone.
    const own = await serve(3219, { MOBILE_API_TOKEN: "made-up-token" });
    servers.push(own.child);
    const at3 = (p: string, h: Record<string, string> = {}, init: RequestInit = {}) => fetch(own.at + p, { redirect: "manual", ...init, headers: h });
    const fields = new FormData();
    fields.set(`$ACTION_ID_${actionIds[0]}`, "");
    check("its token opens the phone's routes, another or none doesn't, not even a missing address", (await at3("/api/mobile/v1/status", { authorization: "Bearer made-up-token" })).status === 200 && (await at3("/api/mobile/v1/status")).status === 401 && (await at3("/api/mobile/nope")).status === 401 && (await at3("/api/mobile/nope", { authorization: "Bearer made-up-tokem" })).status === 401 && (await at3("/api/mobile/nope", {}, { method: "POST", body: fields })).status === 401);
  } finally {
    for (const c of servers) c.kill();
    const tables = await prisma.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'userId'`;
    for (let round = 0; round < 3; round++) for (const { t } of tables) await prisma.$executeRawUnsafe(`DELETE FROM "public"."${t}" WHERE "userId" = $1`, USER).catch(() => 0);
    await prisma.$disconnect();
  }
  console.log(bad ? `${bad} FAILED, ${good} ok` : `all ok (${good})`);
  process.exit(bad ? 1 : 0);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
