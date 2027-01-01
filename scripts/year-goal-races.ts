/**
 * What a whole year rarely meets, one at a time, on the same throwaway Postgres as year-goal-rehearse.ts: two runs at once, a
 * goal changed while the model writes, a hold that ran out, a message sent twice or refused, two devices, two goals, hidden
 * words, the hours a send may run in, the secret, the daily stop on money, a proof answered by two fingers.
 *   npx tsx scripts/year-goal-races.ts
 */
import { randomUUID } from "node:crypto";
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/year?connection_limit=10&options=-c%20synchronous_commit%3Doff";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";
process.env.GOOGLE_API_KEY = "";
process.env.ROADMAP_CHECK = "1";
const USER = `races-${randomUUID()}`;
process.env.DEFAULT_USER_ID = USER;

let bad = 0;
let checks = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { checks++; if (!cond) bad++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` | got ${JSON.stringify(got)?.slice(0, 700)}`}`); };
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), got);

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (db !== "year") throw new Error("not the throwaway database");
  const S = await import("../src/lib/year-goal-server");
  const D = await import("../src/lib/year-goal-day");
  const N = await import("../src/lib/year-goal-send");
  const W = await import("../src/lib/year-goal-work");
  const R = await import("../src/lib/year-goal-read");
  const T = await import("../src/lib/tasks");
  const { fakeModel } = await import("./_year-fake");
  const users: string[] = [];
  /** 2 January 2027 in Sydney is eleven hours ahead. */
  const at = (day: string, h: number, m = 0) => new Date(Date.parse(`${day}T00:00:00Z`) + (h - 11) * 3_600_000 + m * 60_000);
  const world = (user = `races-${randomUUID()}`) => {
    users.push(user);
    const fake = fakeModel({ kind: "SKILL" });
    const w = { user, fake, clock: at("2027-01-02", 20), deps: { ask: fake.ask, now: () => w.clock, later: () => undefined } };
    const run = (id: string) => W.advanceGoal(user, id, { until: new Date(w.clock.getTime() + 1_800_000) }, w.deps);
    const begin = async (slot: number, to = "start") => {
      const made = await S.createYearGoal(user, { slot, words: `The whole thing ${slot} by the end of the year`, reason: "", level: "a beginner", limits: "", hoursPerWeek: 5, days: [1, 2, 3, 4, 5, 6, 7] }, w.clock);
      if (!made.ok) throw new Error(made.error);
      await run(made.value.id);
      if (to === "start") {
        const c = await S.confirmYearGoal(user, made.value.id, {}, w.clock);
        if (!c.ok) throw new Error(c.error);
      }
      return made.value.id;
    };
    return Object.assign(w, { run, begin });
  };
  const count = (xs: readonly string[]) => Object.fromEntries([...new Set(xs)].sort().map((x) => [x, xs.filter((y) => y === x).length]));

  try {
    // ── Two runs at once ──
    {
      const w = world();
      const id = await w.begin(0);
      w.fake.calls.length = 0;
      w.fake.delay = () => 40;
      const two = async () => { for (let i = 0; i < 8; i++) { await Promise.all([w.run(id), w.run(id), w.run(id)]); await new Promise((r) => setTimeout(r, 20)); } };
      await two();
      const asked = count(w.fake.calls.map((c) => c.call));
      const twice = Object.entries(count(w.fake.calls.map((c) => `${c.call}|${c.prompt}`))).filter(([, n]) => n > 1);
      eq("three runs at once ask for nothing twice", twice.map(([k, n]) => `${k.slice(0, 12)} ${n}`), []);
      ok("…and the year, the month and its steps are there; its cards wait for its first day", asked.YEAR === 1 && asked.MONTH === 1 && asked.STEPS === 1 && !asked.CARDS, asked);
      const steps = await prisma.yearStep.findMany({ where: { goalId: id, extra: null }, orderBy: { n: "asc" } });
      ok("the steps are one batch", steps.length === 6, steps.length);
    }

    // ── The goal is changed while the model writes ──
    {
      const w = world();
      const id = await w.begin(0);
      w.fake.during = async (call) => {
        if (call !== "STEPS") return;
        w.fake.during = null;
        const r = await S.changeYearGoal(w.user, id, { result: "You do another thing altogether" }, w.clock);
        if (!r.ok) throw new Error(r.error);
      };
      await W.advanceGoal(w.user, id, { until: new Date(w.clock.getTime() + 1_800_000), max: 4 }, w.deps);
      const g = await prisma.yearGoal.findUniqueOrThrow({ where: { id } });
      const old = await prisma.yearStep.findMany({ where: { goalId: id, extra: null, rev: 1 } });
      eq("steps written for the goal as it was are not saved", [g.rev, old.filter((s) => s.state !== "DROPPED").length], [2, 0]);
      await w.run(id);
      const fresh = await prisma.yearStep.findMany({ where: { goalId: id, extra: null, rev: 2 } });
      ok("…and its own come after", fresh.length > 0, fresh.length);
    }

    // ── A hold that ran out: another run took the work over ──
    {
      const w = world();
      const id = await w.begin(0);
      let over = false;
      w.fake.during = async (call) => {
        if (call !== "STEPS" || over) return;
        over = true;
        await prisma.yearWork.updateMany({ where: { goalId: id, call: "STEPS" }, data: { leaseUntil: new Date(w.clock.getTime() - 1000) } });
        await w.run(id);
      };
      await w.run(id);
      const steps = await prisma.yearStep.findMany({ where: { goalId: id, extra: null } });
      const errors = await prisma.yearWork.findMany({ where: { goalId: id, error: { not: null } } });
      eq("the late one saves nothing, and nothing is left in error", [over, steps.length, errors.map((e) => e.error)], [true, 6, []]);
    }

    // ── The daily stop ──
    {
      const w = world();
      const id = await w.begin(0);
      await prisma.yearCall.create({ data: { userId: w.user, goalId: id, call: "TEST", usd: W.YEAR_LIMITS.usdADay, at: w.clock } });
      w.fake.calls.length = 0;
      const r = await w.run(id);
      eq("at the day's limit no call is made", [r.stopped, w.fake.calls.length], ["LIMIT", 0]);
      w.clock = at("2027-01-03", 20);
      await w.run(id);
      ok("…the next day it goes on", w.fake.calls.length > 0);
    }

    // ── Sending ──
    {
      const w = world(USER);
      const main = await w.begin(0);
      const side = await w.begin(1);
      for (const id of [main, side]) await w.run(id);
      const dev = (id: string) => ({ id, endpoint: id, p256dh: "x", auth: "x" });
      const out: { to: string; title: string; body: string; ttl: number }[] = [];
      let say: "SENT" | "FAILED" = "SENT";
      const push = (...ids: string[]) => ({ devices: ids.map(dev), send: async (d: { id: string }, p: { title: string; body: string }, ttl: number) => { out.push({ to: d.id, title: p.title, body: p.body, ttl }); return say; } });
      const day = (d: string) => { w.clock = at(d, 7, 5); return N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 140_000), now: w.clock }, w.deps); };
      await day("2027-01-03");
      say = "FAILED";
      await N.sendMorning(w.user, w.clock, push("phone"));
      const failed = out.splice(0).length;
      say = "SENT";
      await Promise.all([N.sendMorning(w.user, w.clock, push("phone")), N.sendMorning(w.user, w.clock, push("phone")), N.sendMorning(w.user, w.clock, push("phone"))]);
      const first = out.splice(0);
      eq("one that wasn't taken goes again; three sends at once are one a goal", [failed, first.length], [2, 2]);
      const names = await prisma.yearGoal.findMany({ where: { userId: w.user }, orderBy: { slot: "asc" } });
      const nameOf = (i: number) => (names[i].frame as { name: string }).name;
      ok("the first morning says the year, the quarter, the month and the step, each with its why", first.every((m) => (m.body.match(/\nWhy: \S/g) ?? []).length === 4 && ["This month:", "This quarter:", "This year:"].every((x) => m.body.includes(x))), first.map((m) => m.body));
      ok("…and waits a week for a phone that is off", first.every((m) => m.ttl >= 6 * 86_400), first.map((m) => m.ttl));
      await N.sendMorning(w.user, at("2027-01-03", 9, 5), push("phone", "laptop"));
      const late = out.splice(0);
      eq("a device turned on later gets today's, and the first gets nothing again", [...new Set(late.map((m) => m.to))], ["laptop"]);
      await day("2027-01-04");
      await N.sendMorning(w.user, w.clock, push("phone"));
      const second = out.splice(0);
      ok("the next day: the step and its why alone, to be seen today", second.length === 2 && second.every((m) => (m.body.match(/\nWhy: \S/g) ?? []).length === 1 && m.ttl <= 16 * 3600), second);
      const slots = (await prisma.yearNote.findMany({ where: { userId: w.user, level: "DAY", period: "2027-01-04" } })).map((n) => [n.goalId === main ? "main" : "side", n.title]);
      eq("the main goal's comes last, so it lies on top", second[1].title, slots.find(([k]) => k === "main")![1]);
      await prisma.yearGoal.update({ where: { id: main }, data: { hideWords: true } });
      await prisma.yearGoal.update({ where: { id: side }, data: { muted: true } });
      await day("2027-01-05");
      await N.sendMorning(w.user, w.clock, push("phone"));
      const hidden = out.splice(0);
      ok("hidden words say nothing of the goal, and one turned off sends none", hidden.length === 1 && !hidden[0].body.includes(nameOf(0)) && !/Why/.test(hidden[0].body), hidden);
      // The route: its hours, its secret and the place it runs.
      const env = { NODE_ENV: "production", VERCEL_ENV: "production" };
      const call = async (h: number, m: number, e: object, auth?: string) => {
        await prisma.yearNote.deleteMany({ where: { userId: w.user } });
        w.clock = at("2027-01-06", h, m);
        const r = await N.handleSend(new Request("http://x/api/cron/goals/send", auth ? { headers: { authorization: auth } } : {}), { ...w.deps, env: { ...env, ...e }, push: push("phone") });
        return [r.status, await r.text(), out.splice(0).length];
      };
      eq("it sends from 7 to before 11, and answers the same whatever it did", [await call(6, 59, {}), await call(7, 0, {}), await call(10, 59, {}), await call(11, 0, {})], [[204, "", 0], [204, "", 1], [204, "", 1], [204, "", 0]]);
      eq("with a secret set it is asked for; a preview sends nothing", [await call(8, 0, { CRON_SECRET: "s3" }), await call(8, 0, { CRON_SECRET: "s3" }, "Bearer no"), await call(8, 0, { CRON_SECRET: "s3" }, "Bearer s3"), await call(8, 0, { VERCEL_ENV: "preview" })].map((x) => x[2]), [0, 0, 1, 0]);

      // What the pages that only mention the goals say.
      const b = await R.yearBriefs(w.user, w.clock);
      ok("You, Today and the week name both, the main first, with the month", b.length === 2 && b[0].slot === 0 && b.every((x) => x.name && x.month && x.month.title && x.month.of > 0), b);
      const today = await R.loadYearToday(w.user, w.clock);
      ok("Now has both, each with its why", today.stands && today.today.length === 2 && today.today[0].slot === 0 && today.today.every((t) => t.because && t.do && t.title), today.today);
    }

    // ── A proof answered by two fingers ──
    {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      w.clock = at("2027-01-30", 19);
      await D.syncYearDay(w.user, w.clock);
      const t = await prisma.taskTemplate.findFirst({ where: { userId: w.user, captureKey: { startsWith: `yg:${id}:m` }, archivedAt: null } });
      const ticked = t && (await T.completeInstanceCore(w.user, t.id, { now: w.clock }));
      ok("a tick can't pass it", ticked !== null && !ticked.ok, ticked);
      const a = await Promise.all([1, 2, 3].map(() => D.answerProof(w.user, id, m.no, { passed: true, figure: "9" }, w.clock)));
      const pays = await prisma.activityEvent.findMany({ where: { userId: w.user, source: { in: ["CHECKPOINT", "MILESTONE"] } } });
      eq("it stood on its day, was passed, and is paid once", [t !== null, a.some((x) => x.ok), pays.length], [true, true, 1]);
    }
  } finally {
    await prisma.yearGoal.deleteMany({ where: { userId: { in: users } } });
    await prisma.yearCall.deleteMany({ where: { userId: { in: users } } });
    for (const t of ["taskInstance", "taskTemplate", "activityEvent", "lifeSettings", "celebrationEvent"] as const) await (prisma[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId: { in: users } } }).catch((e: unknown) => console.warn(t, String(e).slice(0, 120)));
    await prisma.$disconnect();
  }
  console.log(`year-goal-races: ${checks - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
}
void main();
