/**
 * A whole year of one goal, day by day, on a real Postgres: the nightly runs, the morning sends, pages opened in between and
 * a user who ticks, takes five minutes, skips, undoes, moves, puts away, passes and doesn't. After every day the rules are
 * read from the rows themselves, never from the code under test. LOCAL ONLY: it refuses any database but "year" in the
 * rehearsal container, works as made-up users, calls no model and takes away what it made.
 *
 *   npx tsx scripts/year-goal-rehearse.ts [main|side|body|random]     none: all four, side by side
 */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/year?connection_limit=6&options=-c%20synchronous_commit%3Doff";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";
process.env.GOOGLE_API_KEY = "";
process.env.ROADMAP_CHECK = "1";

type Case = { slot: number; days: number[]; kind: string; unit?: string; start?: number; end?: number; hours: number; missed: number; away: [string, string][]; passes: (no: number, tries: number) => boolean; chaos: boolean; expect: (r: Result) => void };
interface Result { proofs: Record<number, string[]>; sent: { level: string; period: string; day: string }[]; usd: number; stepsDone: number; paid: string[]; floors: number; practice: number; missing: string[]; written: number }
let bad = 0;
let checks = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { checks++; if (!cond) bad++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` | got ${JSON.stringify(got)?.slice(0, 900)}`}`); };
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), got);
const P = (r: Result, no: number) => r.proofs[no] ?? [];

/** The expected dates are written from the plan by hand, with a 2027 calendar: 1 January 2027 is a Friday. */
const CASES: Record<string, Case> = {
  main: {
    slot: 0, days: [1, 2, 3, 4, 5, 6, 7], kind: "SKILL", hours: 7, missed: 0, away: [], chaos: false, passes: (no) => no !== 5,
    expect: (r) => {
      eq("every month's proof on its second-to-last day, May's twice", Object.fromEntries(Object.entries(r.proofs)), { 1: ["2027-01-30"], 2: ["2027-02-27"], 3: ["2027-03-30"], 4: ["2027-04-29"], 5: ["2027-05-30", "2027-05-31"], 6: ["2027-06-29"], 7: ["2027-07-30"], 8: ["2027-08-30"], 9: ["2027-09-29"], 10: ["2027-10-30"], 11: ["2027-11-29"], 12: ["2027-12-30"] });
      eq("each month's goal went out on its first morning", r.sent.filter((s) => s.level === "MONTH").map((s) => `${s.period} ${s.day}`), ["M1 2027-01-03", ...["02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map((m) => `M${Number(m)} 2027-${m}-01`)]);
      eq("each quarter's on the morning it begins", r.sent.filter((s) => s.level === "QUARTER").map((s) => `${s.period} ${s.day}`), ["Q1 2027-01-03", "Q2 2027-04-01", "Q3 2027-07-01", "Q4 2027-10-01"]);
      eq("the year's once", r.sent.filter((s) => s.level === "YEAR").map((s) => s.day), ["2027-01-03"]);
      ok("a step or a proof every morning of the year", r.sent.filter((s) => s.level === "DAY").length === 363, r.sent.filter((s) => s.level === "DAY").length);
      eq("paid: eleven months, May's not, each once, the quarter's and the year's in their place", r.paid, ["cp 80", "cp 80", "cp 250", "cp 80", "cp 250", "cp 80", "cp 80", "cp 250", "cp 80", "cp 80", "ms 600"]);
      ok("code's own steps are the exception: under 3 in 100 days", r.floors <= 10, r.floors);
      ok("the year of a main goal costs under US$9", r.usd < 9, r.usd);
    },
  },
  side: {
    slot: 1, days: [1, 3, 5], kind: "KNOW", hours: 2, missed: 0, away: [["2027-03-25", "2027-04-07"]], chaos: false, passes: () => true,
    expect: (r) => {
      eq("a side goal's proof on its month's last Monday, Wednesday or Friday, March's before the days off", Object.fromEntries(Object.entries(r.proofs)), { 1: ["2027-01-29"], 2: ["2027-02-26"], 3: ["2027-03-24"], 4: ["2027-04-30"], 5: ["2027-05-31"], 6: ["2027-06-30"], 7: ["2027-07-30"], 8: ["2027-08-30"], 9: ["2027-09-29"], 10: ["2027-10-29"], 11: ["2027-11-29"], 12: ["2027-12-31"] });
      eq("nothing was sent on a day off", r.sent.filter((s) => s.day >= "2027-03-25" && s.day <= "2027-04-07"), []);
      eq("April and the second quarter waited for the first day back", r.sent.filter((s) => s.period === "M4" || s.period === "Q2").map((s) => `${s.period} ${s.day}`).sort(), ["M4 2027-04-08", "Q2 2027-04-08"]);
      eq("paid half: month, quarter and year", [...new Set(r.paid)], ["cp 40", "cp 120", "ms 300"]);
    },
  },
  body: {
    slot: 2, days: [2, 4, 6], kind: "BODY", unit: "km", start: 5, end: 21, hours: 3, missed: 0.1, away: [], chaos: false, passes: (no) => no % 2 === 1,
    expect: (r) => {
      ok("a body's proof is never tried twice in a month", Object.values(r.proofs).every((d) => d.length <= 1), r.proofs);
      ok("most months are tested all the same", Object.keys(r.proofs).length >= 8, Object.keys(r.proofs));
    },
  },
  random: {
    slot: 0, days: [1, 2, 4, 5, 6], kind: "LANGUAGE", hours: 4, missed: 0.3, away: [["2027-06-28", "2027-07-07"]], chaos: true, passes: (no, tries) => (no + tries) % 3 !== 0,
    expect: (r) => { ok("most months are tested, however the year goes", Object.keys(r.proofs).length >= 9, Object.keys(r.proofs)); ok("under US$9 with one day in three missed", r.usd < 9, r.usd); },
  },
};

async function one(name: string, c: Case) {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (db !== "year") throw new Error("not the throwaway database");
  const S = await import("../src/lib/year-goal-server");
  const D = await import("../src/lib/year-goal-day");
  const N = await import("../src/lib/year-goal-send");
  const W = await import("../src/lib/year-goal-work");
  const T = await import("../src/lib/tasks");
  const { addDays, todayKey, weekdayOf } = await import("../src/lib/life-day");
  const { fakeModel } = await import("./_year-fake");
  const user = `year-${name}-${randomUUID()}`;
  const fake = fakeModel({ kind: c.kind, unit: c.unit, start: c.start, end: c.end, asks: true });
  let seed = 20270102;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  /** A minute of a life day, in Sydney time: the day turns at 04:00. */
  const at = (day: string, h: number, m = 0): Date => { const noon = new Date(`${day}T02:00:00Z`); const off = Number(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", hourCycle: "h23" }).format(noon)) - 2; return new Date(Date.parse(`${day}T00:00:00Z`) + (h - off) * 3_600_000 + m * 60_000); };
  let clock = at("2027-01-02", 20);
  const deps = { ask: fake.ask, now: () => clock, later: (w: () => Promise<void>) => void w().catch(() => undefined) };
  const sent: Result["sent"] = [];
  const phone = { id: "phone", endpoint: "x", p256dh: "x", auth: "x" };
  const messages: { title: string; body: string }[] = [];
  const push = { devices: [phone], send: async (_: unknown, p: { title: string; body: string }) => { messages.push(p); return "SENT" as const; } };
  const broken: string[] = [];
  const rule = (day: string, what: string, cond: boolean, got?: unknown) => { if (!cond && broken.length < 12) broken.push(`${day} ${what} ${JSON.stringify(got)?.slice(0, 200) ?? ""}`); };
  try {
    // ── Set up, as the page does ──
    const made = await S.createYearGoal(user, { slot: c.slot, words: "Do the whole thing by the end of the year", reason: "", level: "a beginner", limits: "", hoursPerWeek: c.hours, days: c.days }, clock);
    if (!made.ok) throw new Error(made.error);
    const id = made.value.id;
    const run = (until = 30) => W.advanceGoal(user, id, { until: new Date(clock.getTime() + until * 60_000) }, deps);
    await run();
    eq("it asks first", (await prisma.yearGoal.findUniqueOrThrow({ where: { id } })).phase, "ASK");
    await S.answerYearGoal(user, id, ["The first one"]);
    await run();
    const conf = await S.confirmYearGoal(user, id, {}, clock);
    ok("it starts", conf.ok, conf);
    await run();

    let moved = "";
    const proofs: Result["proofs"] = {};
    const res: Result = { proofs, sent, usd: 0, stepsDone: 0, paid: [], floors: 0, practice: 0, missing: [], written: 0 };
    for (let day = "2027-01-03"; day <= (process.env.YEAR_TO ?? "2028-01-06"); day = addDays(day, 1)) {
      // Days off are set ten days before; in the run with chaos, on the morning they begin.
      const spell = c.away.find(([a]) => (c.chaos ? a : addDays(a, -10)) === day);
      // ── The night before the morning: 04:20 and 05:20 in winter, 05:20 and 06:20 in summer ──
      clock = at(day, 5, 20);
      if (spell) ok(`days off from ${spell[0]} are kept`, (await S.setAway(user, id, spell[1], at(day, 4, 30), spell[0])).ok);
      const night = () => N.prepareYear(user, { until: new Date(clock.getTime() + 140_000), now: clock }, deps);
      if (c.chaos && rnd() < 0.1) fake.next.push({ give: (["REFUSE", "TIMEOUT", "THROW", "GARBAGE", "CUT"] as const)[Math.floor(rnd() * 5)] });
      if (c.chaos && rnd() < 0.3) await Promise.all([night(), night(), D.syncYearDay(user, clock)]);
      else if (!c.chaos || rnd() < 0.85) await night();
      clock = at(day, 6, 20);
      if (!c.chaos || rnd() < 0.5) await night();
      // ── The morning ──
      clock = at(day, 7, 5);
      const before = messages.length;
      if (c.chaos) { await night(); await Promise.all([N.sendMorning(user, clock, push), N.sendMorning(user, clock, push)]); }
      else { await N.sendMorning(user, clock, push); await N.sendMorning(user, at(day, 8, 5), push); }
      for (const n of await prisma.yearNote.findMany({ where: { userId: user, sentAt: { gte: at(day, 7), lt: at(day, 12) } }, orderBy: { level: "asc" } })) sent.push({ level: n.level, period: n.period, day });
      rule(day, "at most one message a goal a morning", messages.length - before <= 1, messages.length - before);

      // ── What the day holds, read from the rows ──
      const look = async () => {
        const [steps, tasks] = await Promise.all([prisma.yearStep.findMany({ where: { goalId: id }, orderBy: { n: "asc" } }), prisma.taskTemplate.findMany({ where: { userId: user, captureKey: { startsWith: "yg:" }, archivedAt: null, completedAt: null }, orderBy: { createdAt: "asc" } })]);
        return { steps, tasks };
      };
      const isDay = c.days.includes(weekdayOf(day)) && !c.away.some(([a, b]) => a <= day && day <= b) && day <= "2027-12-31";
      let l = await look();
      rule(day, "at most one step open", l.steps.filter((s) => s.state === "OPEN").length <= 1);
      rule(day, "at most one task of it stands", l.tasks.length <= 1, l.tasks.map((t) => t.captureKey));
      const due = l.tasks.filter((t) => t.dueDay && todayKey(new Date(t.dueDay.getTime() + 12 * 3_600_000)) === day);
      if (isDay) {
        res.practice++;
        if (due.length !== 1) res.missing.push(day);
        rule(day, "the morning said why", messages.length > before && /\nWhy: \S/.test(messages[messages.length - 1].body) && messages[messages.length - 1].title.length <= 60, messages[messages.length - 1]);
        rule(day, "the task says why", /\nWhy: \S/.test(due[0]?.note ?? ""), due[0]?.note);
      } else rule(day, "nothing is asked on another day, unless the user moved it there", due.length === 0 || moved === day, due.map((t) => t.captureKey));
      if (day > "2027-12-31") rule(day, "nothing stands after the year", l.tasks.length === 0 && messages.length === before);

      // ── The user ──
      clock = at(day, 19, 10);
      const task = due[0];
      const open = l.steps.find((s) => s.state === "OPEN");
      if (task && rnd() >= c.missed) {
        const proof = /^yg:[^:]+:m(\d+):/.exec(task.captureKey!);
        if (proof) {
          const no = Number(proof[1]);
          const refused = await T.completeInstanceCore(user, task.id, { now: clock });
          rule(day, "a tick can't pass a proof", !refused.ok);
          const passed = c.passes(no, P(res, no).length);
          const answers = await Promise.all([D.answerProof(user, id, no, { passed, figure: c.kind === "BODY" ? "" : "7" }, clock), ...(c.chaos ? [D.answerProof(user, id, no, { passed, figure: c.kind === "BODY" ? "" : "7" }, clock)] : [])]);
          rule(day, "a proof is answered", answers.some((a) => a.ok), answers);
          (proofs[no] ??= []).push(day);
        } else {
          const small = c.chaos && rnd() < 0.12;
          const tick = await T.completeInstanceCore(user, task.id, { now: clock, mvv: small });
          rule(day, "a step is ticked", tick.ok, tick);
          if (tick.ok) {
            const a = await D.afterYearTick(user, task.id, clock);
            if (open?.extra) res.floors++;
            if (c.chaos && rnd() < 0.1) {
              const undone = await T.undoCompletionCore(user, tick.value.instanceId, new Date(clock.getTime() + 60_000));
              await D.afterYearTick(user, task.id, new Date(clock.getTime() + 60_000));
              rule(day, "an undo opens the same step again", undone.ok && (await look()).steps.find((s) => s.n === a!.n)?.state === "OPEN", a);
              await T.completeInstanceCore(user, task.id, { now: new Date(clock.getTime() + 120_000) });
              await D.afterYearTick(user, task.id, new Date(clock.getTime() + 120_000));
            }
            const said = rnd() < 0.7 ? "RIGHT" : rnd() < 0.5 ? "HARD" : "EASY";
            if (a?.done && rnd() < 0.6) await D.sayStep(user, id, a.n, { said, recorded: "7 of 10" }, clock);
            if (c.chaos && rnd() < 0.1) { const more = await D.nextStepNow(user, id, clock); if (more.ok) rule(day, "one more step today stands today", (await look()).tasks.length === 1); }
          }
        }
      } else if (task && open && c.chaos) {
        const x = rnd();
        if (x < 0.2) { const r = await D.anotherStep(user, id, open.n, "HARD", clock); rule(day, "another one comes", !r.ok || (await look()).tasks.length === 1, r); }
        else if (x < 0.35) { await T.archiveCore(user, task.id, clock); await D.afterYearTick(user, task.id, clock); }
        else if (x < 0.5) { await T.rescheduleCore(user, task.id, "tomorrow", clock); moved = addDays(day, 1); await D.syncYearDay(user, clock); }
      }
      if (c.chaos && rnd() < 0.05) await S.changeYearGoal(user, id, { hoursPerWeek: 3 + Math.floor(rnd() * 4) }, clock);
      // Asked twice, it says the same: nothing is written the second time.
      await D.syncYearDay(user, clock);
      const still = JSON.stringify(await look());
      await D.syncYearDay(user, clock);
      l = await look();
      rule(day, "a second look changes nothing", JSON.stringify(l) === still);
    }

    const [steps, calls, months, pays, works] = await Promise.all([
      prisma.yearStep.findMany({ where: { goalId: id } }), prisma.yearCall.findMany({ where: { goalId: id } }), prisma.yearMonth.findMany({ where: { goalId: id }, orderBy: { no: "asc" } }),
      prisma.activityEvent.findMany({ where: { userId: user, source: { in: ["CHECKPOINT", "MILESTONE"] } }, orderBy: { day: "asc" } }), prisma.yearWork.findMany({ where: { goalId: id } }),
    ]);
    res.usd = Math.round(calls.reduce((a, x) => a + x.usd, 0) * 1000) / 1000;
    res.stepsDone = steps.filter((s) => s.state === "DONE").length;
    res.written = steps.filter((s) => !s.extra).length;
    res.paid = pays.map((p) => `${p.dedupeKey!.slice(0, 2)} ${p.xp}`);
    console.log(`     ${name}: ${res.practice} days, ${res.stepsDone} steps done of ${res.written} written, ${res.floors} of code's own done, ${calls.length} calls, US$${res.usd}; months ${months.map((m) => m.state).join(" ")}`);
    eq("no rule was broken on any day", broken, []);
    eq("every chosen day had exactly one thing to do", res.missing, []);
    eq("every month is settled and planned in full", months.filter((m) => !["PASSED", "NOT_YET", "UNTESTED"].includes(m.state) || !m.full || !m.cardsAt).map((m) => m.no), []);
    eq("the goal is closed", (await prisma.yearGoal.findUniqueOrThrow({ where: { id } })).state, "CLOSED");
    ok("no work is left held", works.every((w) => !w.lease), works.filter((w) => w.lease));
    eq("no month is paid twice", pays.length, new Set(pays.map((p) => p.dedupeKey)).size);
    eq("what is paid is what was passed", pays.length, months.filter((m) => m.state === "PASSED").length);
    eq("each level of each period went out once", sent.length, new Set(sent.map((s) => `${s.level} ${s.period}`)).size);
    if (c.kind === "BODY") {
      // Read from the rows, a proof being a session too: none more than a tenth, or a small step, over the longest of the four weeks before it.
      const proofs = months.flatMap((m) => (m.tries as { day: string; passed: boolean }[]).map((t) => ({ day: t.day, l: { effort: "HARD", amount: ((m.full as { figure?: number } | null)?.figure ?? 0) / (t.passed ? 1 : 2) } })));
      const done = [...steps.filter((s) => s.state === "DONE" && s.doneDay).map((s) => ({ day: s.doneDay!, l: (s.body as { load: { amount: number; effort: string } }).load })), ...proofs].sort((a, b) => (a.day < b.day ? -1 : 1));
      const over = done.filter((x, i) => i > 0 && x.l.amount > Math.max(5.5, 1.101 * Math.max(...done.slice(0, i).filter((y) => Date.parse(x.day) - Date.parse(y.day) <= 28 * 86_400_000).map((y) => y.l.amount), 0), 0.301 + Math.max(...done.slice(0, i).filter((y) => Date.parse(x.day) - Date.parse(y.day) <= 28 * 86_400_000).map((y) => y.l.amount), 0)));
      if (process.env.YEAR_TRACE) console.log(months.map((m) => `${m.no} asks ${(m.full as { figure?: number } | null)?.figure} by ${m.toDay} ${m.state}: ${steps.filter((x) => x.monthNo === m.no && x.state !== "DROPPED").map((x) => `${(x.body as { load: { amount: number; effort: string } }).load.effort[0]}${(x.body as { load: { amount: number } }).load.amount}${x.extra ? `*${x.extra}` : ""}${x.state === "DONE" ? `@${x.doneDay?.slice(5)}` : `-${x.state}`}`).join(" ")}`).join("\n"));
      if (over.length) console.log(JSON.stringify(done.filter((x) => over.some((o) => Math.abs(Date.parse(o.day) - Date.parse(x.day)) < 45 * 86_400_000)).map((x) => `${x.day} ${x.l.effort} ${x.l.amount}`)));
      eq("no session jumps", over, []);
      const hard = done.filter((x) => x.l.effort !== "EASY");
      ok("no two hard days running, and there are hard days", hard.length > 20 && hard.every((x, i) => i === 0 || Date.parse(x.day) - Date.parse(hard[i - 1].day) > 86_400_000), hard.length);
      ok("it gets somewhere: the longest session more than doubled", Math.max(...done.map((x) => x.l.amount)) > 10, Math.max(...done.map((x) => x.l.amount)));
    }
    c.expect(res);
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
    await one(name, CASES[name]);
    console.log(`year-goal-rehearse ${name}: ${checks - bad} passed, ${bad} failed`);
    process.exit(bad ? 1 : 0);
  }
  const t0 = Date.now();
  const outs = await Promise.all(Object.keys(CASES).map((k) => new Promise<number>((done) => { let out = ""; const p = spawn(process.execPath, [...process.execArgv, process.argv[1], k], { stdio: ["ignore", "pipe", "pipe"] }); p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); p.on("close", (code) => { console.log(out.trimEnd()); done(code ?? 1); }); })));
  console.log(`year-goal-rehearse: ${outs.filter((x) => x === 0).length} of ${outs.length} years passed in ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(outs.some((x) => x !== 0) ? 1 : 0);
}
void main();
