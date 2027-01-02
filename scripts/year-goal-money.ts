/**
 * What a year of goals costs, and whether its steps last to December: a main goal and its side goals under one user, every
 * night of the year on a real Postgres, with answers as long as the real model's were in the exams (2027-01-02). Free: no
 * model is called. LOCAL ONLY: it refuses any database but "year" in the rehearsal container.
 *
 *   npx tsx scripts/year-goal-money.ts [alone|week|daily|runner]     none: all of them, side by side (about two minutes; one alone takes one)
 */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/year?connection_limit=6&options=-c%20synchronous_commit%3Doff";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";
process.env.GOOGLE_API_KEY = "";
process.env.ROADMAP_CHECK = "1";

interface G { slot: number; kind: string; days: number[]; hours: number }
const SIDES: G[] = [{ slot: 1, kind: "LANGUAGE", days: [1, 3, 5], hours: 2 }, { slot: 2, kind: "SKILL", days: [2, 4], hours: 2 }];
const RUNNER: G = { slot: 1, kind: "BODY", days: [1, 3, 6], hours: 3 };
/** `main`: the least share of the main goal's days with a step of its own; `side`: the same for the side goals together. */
const CASES: Record<string, { goals: G[]; main: number; side: number }> = {
  alone: { goals: [{ slot: 0, kind: "KNOW", days: [1, 2, 3, 4, 5, 6, 7], hours: 7 }], main: 0.8, side: 0 },
  week: { goals: [{ slot: 0, kind: "KNOW", days: [1, 2, 3, 6], hours: 6 }, ...SIDES], main: 0.45, side: 0.22 },
  daily: { goals: [{ slot: 0, kind: "KNOW", days: [1, 2, 3, 4, 5, 6, 7], hours: 7 }, ...SIDES], main: 0.22, side: 0.22 },
  runner: { goals: [{ slot: 0, kind: "KNOW", days: [1, 2, 3, 4, 5, 6, 7], hours: 7 }, RUNNER, { slot: 2, kind: "LANGUAGE", days: [2, 5], hours: 2 }], main: 0.19, side: 0.22 },
};
/** Tokens of an answer, the mean of the recorded ones: the manager's for the main goal, everybody else's for a side goal. PLAN is read three times whenever a reading changes something, as it was in every real run; the stand-in changes nothing, so its one reading has all three, but for the quarters the app has read once. */
const MAIN = { FRAME: 5766, SIZE: 3571, YEAR: 8234, QUARTER: 4434, PLAN: 3 * 9651, MONTH: 4586, FACTS: 2906, STEPS: 6154, CHECK: 7126 };
const SIDE = { FRAME: 1011, SIZE: 3736, YEAR: 5797, QUARTER: 5836, PLAN: 3 * 9362, MONTH: 2808, FACTS: 1059, STEPS: 4715, CHECK: 3421 };

/** How many days running asked for the very same thing. */
const same = (xs: readonly string[]): number => { let [most, now] = [0, 0]; xs.forEach((x, i) => { now = i && xs[i - 1] === x ? now + 1 : 1; most = Math.max(most, now); }); return most; };
let bad = 0;
let checks = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { checks++; if (!cond) bad++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` | got ${JSON.stringify(got)?.slice(0, 900)}`}`); };

async function one(name: string) {
  const c = CASES[name];
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (db !== "year") throw new Error("not the throwaway database");
  const S = await import("../src/lib/year-goal-server");
  const D = await import("../src/lib/year-goal-day");
  const N = await import("../src/lib/year-goal-send");
  const W = await import("../src/lib/year-goal-work");
  const T = await import("../src/lib/tasks");
  const { addDays, weekdayOf } = await import("../src/lib/life-day");
  const { fakeModel } = await import("./_year-fake");
  // What another limit would buy, without setting it: LIMIT=12 or "12,15" (for steps, for all).
  if (process.env.LIMIT) { const [a, b] = process.env.LIMIT.split(",").map(Number); Object.assign(W.YEAR_LIMITS, { stepsUsdAYear: a, usdAYear: b ?? Math.max(12, a) }); }
  const user = `money-${name}-${randomUUID()}`;
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  // As often as the real reader said so of the manager's steps: three in ten wrong, nearly always with its correction (44 of 46); one in twelve dull.
  let told = 0;
  const word = (k: number): string => Array.from({ length: 3 }, (_, i) => "bcdfghjklmnpqrstvw"[Math.floor(k / 18 ** i) % 18] + "aeiou"[(k + i) % 5]).join("");
  const judge = () => { const x = rnd(); const w = word(++told); return x < 0.28 ? { objection: "Not so.", serious: true, falseIn: "STEP", danger: x < 0.03, mend: `Do the ${w} piece once, then the ${word(told + 900)} one, and say where you stopped.`, mendRight: `You can say where in the ${w} you stopped.`, mendWhy: `With the ${w} unknown the proof breaks there again.` } : x < 0.3 ? { objection: "Not so.", serious: true, falseIn: "STEP" } : x < 0.38 ? { canStill: true } : {}; };
  const at = (day: string, h: number): Date => new Date(Date.parse(`${day}T00:00:00Z`) + (h - 10) * 3_600_000);
  let clock = at("2027-01-02", 20);
  const ids: { id: string; g: G; fake: ReturnType<typeof fakeModel>; out: typeof MAIN }[] = [];
  const open = new Map<string, { own: number; code: number; none: number; last: string; months: Record<string, [number, number]>; /** What each day asked, in order. */ asked: string[]; km: number[]; proofs: number }>();
  try {
    for (const g of c.goals) {
      const out = { ...(g.slot === 0 ? MAIN : SIDE) };
      const fake = fakeModel({ kind: g.kind, ...(g.kind === "BODY" ? { unit: "km", start: 5, end: 21 } : {}), judge, out });
      const made = await S.createYearGoal(user, { slot: g.slot, words: `Do the whole thing ${g.slot} by the end of the year`, reason: "", level: "a beginner", limits: "", hoursPerWeek: g.hours, days: g.days }, clock);
      if (!made.ok) throw new Error(made.error);
      const id = made.value.id;
      const deps = { ask: fake.ask, now: () => clock, later: (w: () => Promise<void>) => void w().catch(() => undefined) };
      await W.advanceGoal(user, id, { until: new Date(clock.getTime() + 1_800_000) }, deps);
      const conf = await S.confirmYearGoal(user, id, {}, clock);
      if (!conf.ok) throw new Error(conf.error);
      await W.advanceGoal(user, id, { until: new Date(clock.getTime() + 1_800_000) }, deps);
      ids.push({ id, g, fake, out });
      open.set(id, { own: 0, code: 0, none: 0, last: "", months: {}, asked: [], km: [], proofs: 0 });
      // Each goal is set up on an evening of its own, as its money a day asks.
      clock = at(addDays("2027-01-02", ids.length), 20);
    }
    // One stand-in answers for all: which goal asks is told by its id in the facts, so the night is run goal by goal.
    for (let day = addDays("2027-01-02", ids.length); day <= (process.env.YEAR_TO ?? "2027-12-31"); day = addDays(day, 1)) {
      for (const h of [5.3, 6.3]) {
        clock = at(day, h);
        for (const x of ids) {
          const deps = { ask: x.fake.ask, now: () => clock };
          // A quarter's plan comes at its turn: read three times, or once when money is short.
          if (h < 6 && /-(03-(29|3.)|06-(29|30)|09-(29|30)|04-0[1-3]|07-0[1-3]|10-0[1-3])$/.test(day)) x.out.PLAN = (x.g.slot === 0 ? MAIN : SIDE).PLAN / ((await W.loadFacts(user, x.id, 0, day))!.purse?.once ? 3 : 1);
          await W.advanceGoal(user, x.id, { until: new Date(clock.getTime() + 140_000) }, deps);
          const did = await D.syncYearGoal(user, x.id, clock, 0);
          void did;
          if (process.env.MONEY_TRACE && h < 6) {
            const f = (await W.loadFacts(user, x.id, 0, day))!;
            console.log(day, x.g.slot, (await prisma.yearCall.aggregate({ where: { userId: user }, _sum: { usd: true } }))._sum.usd?.toFixed(2), JSON.stringify(f.purse), JSON.stringify(W.nextWork(f, clock))?.slice(0, 120), `waiting ${f.steps.filter((s) => s.state === "WAITING").length}`, f.work.filter((w) => !w.doneAt).map((w) => `${w.call} ${w.period} ${w.tries} ${w.error}`).join("; ").slice(0, 200), `calls ${x.fake.calls.slice(-4).map((q) => q.call).join(",")}`);
          }
        }
      }
      void N;
      clock = at(day, 19);
      for (const x of ids) {
        if (!x.g.days.includes(weekdayOf(day))) continue;
        const r = open.get(x.id)!;
        const step = await prisma.yearStep.findFirst({ where: { goalId: x.id, state: "OPEN" } });
        const task = await prisma.taskTemplate.findFirst({ where: { userId: user, captureKey: { startsWith: `yg:${x.id}` }, archivedAt: null, completedAt: null } });
        const month = (r.months[day.slice(5, 7)] ??= [0, 0]);
        if (!task) { r.none++; continue; }
        if (!step) {
          const no = Number(/:m(\d+):/.exec(task.captureKey!)?.[1] ?? 0);
          if (no) r.proofs++;
          if (no) await D.answerProof(user, x.id, no, { passed: true, figure: "7" }, clock);
          continue;
        }
        month[1]++;
        const text = step.body as unknown as { title: string; do: string; load: { amount: number } | null };
        r.asked.push(text.do);
        if (text.load) r.km.push(text.load.amount);
        if (step.extra) r.code++; else { r.own++; month[0]++; r.last = day; }
        const tick = await T.completeInstanceCore(user, task.id, { now: clock });
        if (!tick.ok) continue;
        const a = await D.afterYearTick(user, task.id, clock);
        const said = rnd();
        if (a?.done) await D.sayStep(user, x.id, a.n, { said: said < 0.3 ? "RIGHT" : said < 0.9 ? "HARD" : "EASY", recorded: "7 of 10" }, clock);
      }
    }
    const calls = await prisma.yearCall.findMany({ where: { userId: user } });
    const usd = calls.reduce((a, x) => a + x.usd, 0);
    for (const x of ids) {
      const r = open.get(x.id)!;
      const mine = calls.filter((q) => q.goalId === x.id);
      if (r.km.length) console.log(`     its kilometres: ${r.km.join(" ")}; ${r.proofs} tests tried`);
      if (process.env.MONEY_TRACE) console.log(`     writings by how many steps: ${JSON.stringify(x.fake.calls.filter((q) => q.call === "STEPS").reduce<Record<string, number>>((a, q) => { const k = `${/SENT BACK/.test(q.note ?? "") || /sent these back/.test(q.note ?? "") ? "again " : ""}${(q.prompt.match(/^\d+\. \w{3} \d+ \w{3}, \d+ minutes/gm) ?? []).length}`; a[k] = (a[k] ?? 0) + 1; return a; }, {}))}`);
      console.log(`     ${name} ${x.g.slot === 0 ? "main" : "side"} ${x.g.kind} ${x.g.days.length} days a week: ${r.own} days with a step of its own, ${r.code} once more, ${r.none} with none; last own ${r.last}; longest run of one text ${same(r.asked)}; US$${mine.reduce((a, q) => a + q.usd, 0).toFixed(2)} (${mine.filter((q) => q.call === "STEPS").length} writings); by month ${Object.keys(r.months).sort().map((k) => `${k} ${r.months[k][0]}/${r.months[k][1]}`).join(" ")}`);
    }
    console.log(`     ${name}: US$${usd.toFixed(2)} in the year`);
    ok(`${name}: the year stays inside its money`, usd <= W.YEAR_LIMITS.usdAYear, usd);
    const share = (k: boolean) => { const rs = ids.filter((x) => (x.g.slot === 0) === k).map((x) => open.get(x.id)!); const all = rs.reduce((a, r) => a + r.own + r.code, 0); return all ? rs.reduce((a, r) => a + r.own, 0) / all : 1; };
    ok(`${name}: the main goal has steps of its own on enough of its days`, share(true) >= c.main, share(true));
    ok(`${name}: and the side goals`, share(false) >= c.side, share(false));
    ok(`${name}: the main goal has them in December too, and a side goal in the last quarter`, ids.every((x) => open.get(x.id)!.last >= (x.g.slot === 0 ? "2027-12-01" : "2027-10-01")), ids.map((x) => open.get(x.id)!.last));
    ok(`${name}: never the same words three days running`, ids.every((x) => x.g.kind === "BODY" || same(open.get(x.id)!.asked) < 3), ids.map((x) => same(open.get(x.id)!.asked)));
    ok(`${name}: the main goal's every month has something of its own`, Object.values(open.get(ids[0].id)!.months).every(([own]) => own > 0), open.get(ids[0].id)!.months);
    for (const x of ids.filter((y) => y.g.kind === "BODY")) {
      const { km, proofs } = open.get(x.id)!;
      const top = (xs: number[]): number => Math.max(...xs);
      ok(`${name}: a body never falls back for want of money, and gets further`, km.every((_, i) => i < 12 || top(km.slice(i - 5, i + 1)) >= 0.7 * top(km.slice(i - 11, i - 5))) && top(km.slice(-15)) > 1.5 * top(km.slice(0, 6)), km);
      ok(`${name}: and its tests are tried`, proofs >= 6, proofs);
    }
    ok(`${name}: no day is empty`, ids.every((x) => open.get(x.id)!.none === 0), ids.map((x) => open.get(x.id)!.none));
  } finally {
    await prisma.yearGoal.deleteMany({ where: { userId: user } });
    await prisma.yearCall.deleteMany({ where: { userId: user } });
    for (const t of ["taskInstance", "taskTemplate", "activityEvent", "lifeSettings", "celebrationEvent"] as const) await (prisma[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId: user } }).catch((e: unknown) => console.warn(t, String(e).slice(0, 120)));
    await prisma.$disconnect();
  }
}

async function main() {
  const name = process.argv[2];
  if (name) {
    await one(name);
    console.log(`year-goal-money ${name}: ${checks - bad} passed, ${bad} failed`);
    process.exit(bad ? 1 : 0);
  }
  const outs = await Promise.all(Object.keys(CASES).map((k) => new Promise<number>((done) => { let out = ""; const p = spawn(process.execPath, [...process.execArgv, process.argv[1], k], { stdio: ["ignore", "pipe", "pipe"] }); p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); p.on("close", (code) => { console.log(out.trimEnd()); done(code ?? 1); }); })));
  process.exit(outs.some((x) => x !== 0) ? 1 : 0);
}
void main();
