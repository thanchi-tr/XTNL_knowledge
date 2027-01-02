/**
 * The year's goals on a real build, over HTTP, with a stand-in for the model on this computer: the gate, the work a page asks
 * for, the pages, the two nightly routes, and real notifications through the browser's own push service to a browser here.
 * LOCAL ONLY: the throwaway database "year", a made-up user, its own ports. It takes away what it made. Run `npx next build` first.
 *   npx tsx scripts/year-goal-e2e.ts [--no-push]
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stubYear } from "./_year-stub";

const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/year";
const USER = `e2e-year-${randomUUID()}`;
Object.assign(process.env, { DATABASE_URL: LOCAL, DIRECT_URL: LOCAL, DEFAULT_USER_ID: USER, GEMINI_API_KEY: "", ROADMAP_CHECK: "1" });
const ROOT = join(__dirname, "..");
const PORT = 3227;
const STUB = 3198;
let bad = 0;
let good = 0;
const check = (name: string, ok: boolean, got?: unknown) => { if (ok) good++; else bad++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || got === undefined ? "" : ` | ${JSON.stringify(got)?.slice(0, 700)}`}`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sydney = (d: Date) => Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(d));

async function main() {
  if (!existsSync(join(ROOT, ".next/BUILD_ID"))) throw new Error("Run npx next build first");
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (db !== "year") throw new Error("not the throwaway database");
  const S = await import("../src/lib/year-goal-server");
  const { createLogin, signOutEverywhere } = await import("../src/lib/login-server");
  const logs: string[] = [];
  const stub = await stubYear(STUB, 30);
  let server: ChildProcess | null = null;
  let chrome: ChildProcess | null = null;
  const at = `http://localhost:${PORT}`;
  const start = async (aheadMs: number) => {
    server?.kill();
    await sleep(300);
    server = spawn(process.execPath, ["--require", join(__dirname, "_clock.cjs"), join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)], {
      cwd: ROOT, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production", ROADMAP_CHECK: "", GEMINI_API_KEY: "stub", GOOGLE_GEMINI_BASE_URL: `http://127.0.0.1:${STUB}`, CRON_SECRET: "", VERCEL_ENV: "", MOBILE_API_TOKEN: "", VAPID_PRIVATE_KEY: "", XTNL_TEST_CLOCK_MS: String(aheadMs) },
    });
    for (const s of [server.stdout!, server.stderr!]) s.on("data", (d) => logs.push(String(d)));
    for (let i = 0; i < 80; i++) { if (await fetch(`${at}/icon.svg`).then((r) => r.ok, () => false)) return; await sleep(250); }
    throw new Error("the build didn't start");
  };
  try {
    await prisma.siteLogin.deleteMany({}).catch(() => undefined);
    const word = randomUUID();
    const signed = await createLogin(word, word);
    if (!signed.ok) throw new Error(signed.error);
    const cookie = `xtnl-login=${signed.token}`;
    await start(0);
    const ask = (path: string, o: RequestInit & { in?: boolean } = {}) => fetch(at + path, { redirect: "manual", ...o, headers: { ...(o.in === false ? {} : { cookie }), ...(o.headers as object) } });
    const work = async (goalId: string) => (await (await ask("/api/year/run", { method: "POST", body: JSON.stringify({ goalId }), headers: { "content-type": "application/json", origin: at } })).json()) as { ok: boolean; more: boolean; wait: boolean };

    // ── The gate ──
    const out = await Promise.all([ask("/api/year/run", { in: false, method: "POST", body: "{}", headers: { origin: at } }), ask("/library/goals", { in: false }), ask("/library/goals/older", { in: false }), ask("/api/cron/goals/prepare", { in: false }), ask("/api/cron/goals/send", { in: false })]);
    check("signed out: the work is refused, the pages ask for the login, the two nightly routes answer nothing", JSON.stringify(out.map((r) => r.status)) === "[401,307,307,204,204]", out.map((r) => r.status));
    check("another site can't ask for work", (await ask("/api/year/run", { method: "POST", body: "{}", headers: { origin: "https://evil.example" } })).status === 403);
    check("nothing that isn't a goal is asked about", (await ask("/api/year/run", { method: "POST", body: "{}", headers: { origin: at } })).status === 400);

    // ── A goal, as the page does it ──
    const now = new Date();
    const made = await S.createYearGoal(USER, { slot: 0, words: "be a calmer father", reason: "I don't want my son to be scared of me", level: "I shout most evenings", limits: "", hoursPerWeek: 3.5, days: [1, 2, 3, 4, 5, 6, 7] }, now);
    if (!made.ok) throw new Error(made.error);
    const id = made.value.id;
    // How big it is comes first, then the goal itself: asked for until nothing is due, as the page does.
    const settle = async () => { let n = 0; while (n < 6 && (await work(id)).more) n++; };
    await settle();
    const answered = await S.answerYearGoal(USER, id, ["One son, 6. Bedtime."]);
    if (!answered.ok) throw new Error(answered.error);
    await settle();
    const c = await S.confirmYearGoal(USER, id, {}, now);
    check("set up over the route: questions, then a goal to start", c.ok, c);
    let runs = 0;
    for (; runs < 12; runs++) { const r = await work(id); if (!r.more) break; }
    const [months, steps] = await Promise.all([prisma.yearMonth.findMany({ where: { goalId: id } }), prisma.yearStep.findMany({ where: { goalId: id } })]);
    check("the route plans the year, the month and its first steps", months.length >= 11 && months.every((m) => (m.draft as { because?: string }).because) && steps.length >= 1, [runs, months.length, steps.length]);
    const pages = await Promise.all(["/library/goals", "/now", "/you", "/today", "/today/week", "/settings", "/library/goals/older"].map(async (p) => { const r = await ask(p); return [p, r.status, (await r.text()).includes("calmly")] as const; }));
    check("every page that shows it opens, and the year page, You and Today name the goal", pages.every(([, s]) => s === 200) && pages.filter(([p]) => ["/library/goals", "/you", "/today"].includes(p)).every(([, , has]) => has), pages);

    if (process.argv.includes("--no-push")) return;
    // ── Real notifications ──
    const port = 9800 + (process.pid % 100);
    chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "year-"))}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
    let page: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 60 && !page; i++) { page = await fetch(`http://127.0.0.1:${port}/json`).then(async (r) => ((await r.json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === "page"), () => undefined); if (!page) await sleep(250); }
    const talk = async (url: string) => {
      const ws = new WebSocket(url);
      await new Promise((r) => (ws.onopen = r));
      let n = 0;
      const waits = new Map<number, (v: { result?: { value?: unknown } }) => void>();
      ws.onmessage = (m) => { const d = JSON.parse(String(m.data)) as { id?: number; result: never }; if (d.id) { waits.get(d.id)?.(d.result); waits.delete(d.id); } };
      const cdp = (method: string, params: object = {}) => new Promise<{ result?: { value?: unknown } }>((r) => { waits.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
      return { cdp, js: async (e: string) => (await cdp("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true, userGesture: true })).result?.value };
    };
    const { cdp, js } = await talk(page!.webSocketDebuggerUrl);
    await cdp("Browser.grantPermissions", { origin: at, permissions: ["notifications"] });
    await cdp("Network.setCookie", { name: "xtnl-login", value: signed.token, url: at, httpOnly: true });
    await cdp("Page.navigate", { url: `${at}/library/goals` });
    const until = async (e: string, s = 25) => { for (let i = 0; i < s * 4; i++) { const v = await js(e); if (v) return v; await sleep(250); } return null; };
    const button = "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Send it to this device')";
    check("the year page offers to send it to this device", (await until(`!!${button}`)) === true);
    // A browser without a screen keeps no notification, so what the app's own worker asks it to show is read there.
    await js("navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>1)");
    let worker: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 40 && !worker; i++) { worker = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[]).find((t) => t.type === "service_worker"); if (!worker) await sleep(250); }
    const sw = await talk(worker!.webSocketDebuggerUrl);
    await sw.js("self.got=[];self.registration.showNotification=async(title,o)=>{self.got.push({title,body:o.body,tag:o.tag})};1");
    const arrived = async (many: number, s = 60) => { for (let i = 0; i < s * 4; i++) { const l = (await sw.js("self.got")) as { title: string; body: string }[] | undefined; if ((l?.length ?? 0) >= many) return l!; await sleep(250); } return ((await sw.js("self.got")) ?? []) as { title: string; body: string }[]; };
    await js(`${button}.click()`);
    const first = await arrived(1);
    check("the tap sends the goal at once: a real notification with the year and its why", first.length === 1 && /\nWhy: \S/.test(first[0].body) && /This year: /.test(first[0].body), [first, logs.join("").slice(-400)]);
    // The next morning in Sydney, ten past seven. The build prepares it with its clock there; the message itself leaves from
    // here, since a push service refuses one signed a day ahead of its own clock.
    const ahead = ((): number => { let t = Date.now() + 86_400_000 - (Date.now() % 3_600_000) + 600_000; while (sydney(new Date(t)) !== 7) t += 3_600_000; return t - Date.now(); })();
    await start(ahead);
    const prepared = (await ask("/api/cron/goals/prepare", { in: false })).status;
    const wrote = await prisma.yearNote.count({ where: { userId: USER, level: "DAY" } });
    const N = await import("../src/lib/year-goal-send");
    const morning = new Date(Date.now() + ahead);
    await Promise.all([N.sendMorning(USER, morning), N.sendMorning(USER, morning)]);
    await arrived(2);
    await sleep(2500);
    const all = (await arrived(2, 1)).slice(1);
    const whys = all[0]?.body.match(/\nWhy: \S/g)?.length ?? 0;
    check("the next morning the step comes, with its why, and the new month and quarter with theirs; once, though two runs sent it", prepared === 204 && wrote === 1 && all.length === 1 && whys === 3, [prepared, wrote, all, logs.join("").slice(-300)]);
    const notes = await prisma.yearNote.findMany({ where: { userId: USER } });
    check("…and it is written down as sent", notes.length === 4 && notes.every((x) => x.sentAt !== null), notes.map((x) => [x.level, x.sentAt]));
    const held = await prisma.pushSubscription.count({ where: { userId: USER } });
    await signOutEverywhere();
    check("signed out everywhere, no device gets the goals any more", held === 1 && (await prisma.pushSubscription.count({ where: { userId: USER } })) === 0, held);
    if (all[0]) console.log(`\n${all[0].title}\n${all[0].body}\n`);
  } finally {
    for (const p of [chrome, server] as (ChildProcess | null)[]) p?.kill();
    stub.close();
    await prisma.yearGoal.deleteMany({ where: { userId: USER } });
    await prisma.yearCall.deleteMany({ where: { userId: USER } });
    for (const t of ["taskInstance", "taskTemplate", "activityEvent", "lifeSettings", "celebrationEvent", "pushSubscription"] as const) await (prisma[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId: USER } }).catch((e: unknown) => console.warn(t, String(e).slice(0, 120)));
    await prisma.siteLogin.deleteMany({}).catch(() => undefined);
    await prisma.$disconnect();
  }
}
main().then(() => { console.log(`year-goal-e2e: ${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0); }, (err) => { console.error(err); process.exit(1); });
