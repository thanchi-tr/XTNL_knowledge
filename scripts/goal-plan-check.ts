/**
 * Goals (the user's request of 2026-12-28: type a goal, get milestones that are evenly spread, each needing the one
 * before, with a test and cards): src/lib/goal-plan.ts, goal-view.ts, goal-plan-server.ts, the route, the pages.
 *
 *   §1 real plans     thirteen recorded Gemini plans (docs/life-plan/goal-prompt-runs) read again: hours add up, no topic
 *                     needs a later one, every milestone has cards, a practice and a test, no text ends inside a word;
 *   §2 rules          due dates, field names, input limits, what a call costs, week lines, readable();
 *   §3 the server     on an in-memory client: the whole run from a typed goal to saved cards, the retry, the lock, the
 *                     daily limit, a goal reworded mid-step, undo, the next stage, cards never added twice; a goal in
 *                     the user's own steps, made with no call, once, and over a plan that isn't made; the first main goal;
 *   §4 guards         no points paid, no Gemini from a check, the route's origin check, the migration, the pages' states,
 *                     floors (44 px, 12 px, 16 px), the nav, enrolment.
 *
 * No database and no model: every Prisma call goes to the stub below.   npx tsx scripts/goal-plan-check.ts
 */
process.env.ROADMAP_CHECK = "1";
process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
process.env.DIRECT_URL = process.env.DATABASE_URL;
import "./_no-model";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../src/lib/goal-plan";
import * as V from "../src/lib/goal-view";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail.slice(0, 600)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

// ── §1 ──────────────────────────────────────────────────────────────────────
const RUNS = "docs/life-plan/goal-prompt-runs";
const raw = (round: string, goal: string, step: string): unknown => JSON.parse(read(`${RUNS}/${round}/${goal}-${step}.raw.json`));
/** A reply as the server reads it: the first try strict, the second lenient. */
function twice<T>(f: (last: boolean) => G.Read<T>): T {
  const a = f(false);
  const b = a.ok ? a : f(true);
  if (!b.ok) throw new Error(b.error);
  return b.value;
}
interface Replay { size: G.SizeReply; ladder: G.LadderReply; cards: G.CardDraft[]; cardsOf: G.MilestoneDraft }
function replay(round: string, goal: string): Replay {
  const size = twice(() => G.readSize(raw(round, goal, "size")));
  const { hours } = G.stageHoursOf(size.sizeHours);
  const budget = G.budgetOf(hours[0], size.family, size.execution);
  const outline = twice((l) => G.readOutline(raw(round, goal, "outline"), G.topicsOf(budget), l));
  const draft = twice((l) => G.readLadder(raw(round, goal, "ladder"), budget, size.family, { firstTopic: 1, last: l, outline, level: "" }));
  const ladder = twice((l) => G.readLinks(raw(round, goal, "links"), draft, [], l));
  // The recorded cards are the middle milestone's.
  const cardsOf = ladder.milestones[Math.floor(ladder.milestones.length / 2)];
  const cards = twice((l) => G.readCards(raw(round, goal, "cards"), cardsOf, size.family, l));
  return { size, ladder, cards, cardsOf };
}
function plans() {
  console.log("— real plans");
  for (const round of ["r12", "r13"]) {
    for (const f of readdirSync(join(ROOT, RUNS, round)).filter((n) => n.endsWith("-size.raw.json"))) {
      const goal = f.replace("-size.raw.json", "");
      const name = `${round} ${goal}`;
      let r: Replay;
      try {
        r = replay(round, goal);
      } catch (e) {
        check(`${name}: reads`, false, (e as Error).message);
        continue;
      }
      const ms = r.ladder.milestones;
      const stage = G.stageHoursOf(r.size.sizeHours).hours[0];
      const sum = ms.reduce((a, m) => a + m.hours, 0);
      check(`${name}: the milestones' hours are the stage's (${stage})`, Math.abs(sum - stage) < 0.01, String(sum));
      const hrs = ms.map((m) => m.hours);
      check(`${name}: evenly spread (the longest at most 1.5 times the shortest)`, Math.max(...hrs) <= 1.5 * Math.min(...hrs), hrs.join(", "));
      const cards = ms.map((m) => m.cards);
      check(`${name}: no milestone holds most of the cards (at most 60 percent of an even share over)`, ms.length === 1 || Math.max(...cards) <= (1.6 * cards.reduce((a, b) => a + b, 0)) / ms.length, cards.join(", "));
      const seen = new Set<string>();
      const bad: string[] = [];
      for (const m of ms) for (const t of m.topics) {
        for (const n of t.needs) if (!seen.has(n.id)) bad.push(`${t.name} needs ${n.id}`);
        seen.add(t.id);
      }
      check(`${name}: nothing needs a later topic`, bad.length === 0, bad.join("; "));
      check(`${name}: every milestone after the first builds on an earlier one`, ms.slice(1).every((m) => m.buildsOn.length > 0), ms.map((m) => m.buildsOn.length).join(", "));
      check(`${name}: every milestone has topics, a practice and a test with a pass mark`, ms.every((m) => m.topics.length > 0 && m.topics.every((t) => t.items.length > 0) && !!m.practice.task && !!m.test.task && !!m.test.pass));
      const src = JSON.stringify(raw(round, goal, "ladder")).replace(/\\[nrt]/g, " ").replace(/\s+/g, " ");
      const cut = ms.flatMap((m) => [m.practice.task, m.test.task, m.practice.check]).filter((t) => {
        const at = src.indexOf(JSON.stringify(t).slice(1, -1));
        return at >= 0 && /[a-z]$/i.test(t) && /[a-z]/i.test(src[at + JSON.stringify(t).length - 2] ?? "");
      });
      check(`${name}: no practice or test is cut inside a word`, cut.length === 0, cut.join(" | "));
      const ids = new Set(r.cardsOf.topics.map((t) => t.id));
      check(`${name}: the cards belong to the milestone's topics, each with a short label`, r.cards.length > 0 && r.cards.every((c) => ids.has(c.topicId) && c.tag.split(" ").length <= 5 && !!c.q && !!c.a));
    }
  }
}

// ── §2 ──────────────────────────────────────────────────────────────────────
function rules() {
  console.log("— rules");
  const d = V.duesOf(36, 15, 8);
  check("dues: start today, never go back, spread inside the milestone's own weeks", d.length === 36 && d[0] === 0 && d.every((x, i) => i === 0 || x >= d[i - 1]) && d[35] <= Math.round((15 / 8) * 7), d.join(","));
  check("dues: at least 3 a day even over a long milestone", V.duesOf(9, 200, 1)[8] === 2);
  eq("dues: no cards, no days", V.duesOf(0, 10, 5), []);
  const w = (b: number, h: number, before: number, pace: number) => G.milestoneWeeks({ milestones: b, hours: h, practice: 1, topics: 3, methods: 1 }, before, pace).map((x) => [x.first, x.last]);
  eq("weeks: one milestone's end where the next one's start, and a later stage carries on", [w(3, 15, 0, 7), w(3, 15, 45, 4), w(4, 7.5, 0, 40)], [[[1, 3], [4, 5], [6, 7]], [[13, 15], [16, 19], [20, 23]], [[1, 1], [1, 1], [1, 1], [1, 1]]]);
  const run = { family: "PERFORM", theme: "Health and body" } as const;
  eq("pace: a body is never planned on more than 4 hours a week, a subject on what the user has", [G.paceOf(run, 10), G.paceOf(run, 2), G.paceOf(run, null), G.paceOf({ family: "KNOW", theme: "Money" }, 10), G.paceOf({ family: "PERFORM", theme: "Arts and music" }, 10), G.paceOf({ family: "KNOW", theme: "Money" }, null)], [4, 2, 4, 10, 10, null]);
  const o = (last: boolean) => G.readOutline({ steps: [], topics: ["Revenue", "Net margin", "Cash flow", "Gross margin", "Working capital"] }, 5, last, ["revenue"]);
  const [o1, o2] = [o(false), o(true)];
  check("a topic an earlier stage taught: refused once, then left out", !o1.ok && o1.error.includes("Revenue") && o2.ok && o2.value.topics.length === 4);
  const topic = (id: string, name: string, items: string[], facts: string[]) => ({ id, name, kind: "TERM" as const, hours: 1, items, facts, cards: items.length + 1, needs: [] });
  const mile = (topics: G.Topic[]): G.MilestoneDraft => ({ name: "m", hours: 5, topics, practice: { hours: 1, task: "p", check: "" }, test: { task: "t", pass: "" }, cards: 0, buildsOn: [] });
  const lad: G.LadderReply = { skipped: [], milestones: [mile([topic("T1", "Tuning", ["String check", "Yeast in the cold"], ["Fretted at five it matches the next open string", "Stops at 4 degrees"])]), mile([topic("T2", "Time", ["Quarter past"], ["e un quarto"])])] };
  const L = G.readLinks({ topics: [{ id: "T1", takesIn: [] }, { id: "T2 Time", takesIn: [{ topic: "T1", item: 1, usedBy: 1, without: "wrong pitch", canStill: false }] }], gaps: [{ topic: "T2", items: [{ name: "venti", fact: "twenty" }, { name: "trenta", fact: "thirty" }] }], wrongFacts: [{ topic: "T1", item: 1, onlySometimes: true, fact: "The third string is matched at fret four" }, { topic: "T1", item: 2, onlySometimes: false, fact: "It slows" }] }, lad);
  check("links: an exception is added to its rule; a correction that loses the figure is not taken", L.ok && L.value.milestones[0].topics[0].facts[0] === "Fretted at five it matches the next open string. The third string is matched at fret four" && L.value.milestones[0].topics[0].facts[1] === "Stops at 4 degrees", JSON.stringify(L).slice(0, 400));
  check("links: a missing set comes in whole, one card each, before what uses it; an id written with its name still counts", L.ok && L.value.milestones[1].topics[0].items.join() === "venti,trenta,Quarter past" && L.value.milestones[1].buildsOn.join() === "T1");
  eq("cost: the listed price doubles on 1 January 2027", [V.usdOf(1e6, 1e6, new Date("2026-12-31T23:59:59Z")), V.usdOf(1e6, 1e6, new Date("2027-01-01T00:00:00Z"))], [4.5, 9]);
  const names = ["I want to learn Italian", "Do 10 strict pull-ups in a row", "x", "a", "to the", "Become a hedge fund manager, starting from zero"].map(V.fieldNameOf);
  check("field names: never empty, at most 36 characters", names.every((n) => n.length > 0 && n.length <= 36), names.join(" | "));
  eq("readable: ends on the last whole sentence that fits", G.readable("One two three. Four five six. Seven eight nine.", 32), "One two three. Four five six.");
  eq("readable: with no sentence end, on a whole word", G.readable("alpha beta gamma delta", 13), "alpha beta");
  eq("readable: short text is left alone", G.readable("  Do  it. ", 50), "Do it.");
  const bad = [{ goal: "ab" }, { goal: "x".repeat(301) }, { goal: "Learn chess", hoursPerWeek: "0" }, { goal: "Learn chess", hoursPerWeek: "2.5" }, { goal: "Learn chess", weeks: "999" }, { goal: "Learn chess", level: "y".repeat(601) }, null];
  check("input: too short, too long, zero, half and too many are refused with a reason", bad.every((b) => { const r = V.cleanInput(b); return !r.ok && r.error.length > 5; }));
  eq("input: blanks are null, spaces are folded", V.cleanInput({ goal: "  Learn   chess ", level: "", hoursPerWeek: "", weeks: "" }), { ok: true, value: { goal: "Learn chess", level: "", hoursPerWeek: null, weeks: null } });
  eq("keys: only stage.milestone", ["0.1", "12.3", "0", "a.b", "0.1.2", 3].map((k) => V.parseKey(k) !== null), [true, true, false, false, false, false]);
}

// ── §3 ──────────────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = { goalPlan: [], goalPlanCall: [], idea: [], field: [], domain: [], taskTemplate: [], taskInstance: [] };
let seq = 0;
function hit(row: Row, where: Row = {}): boolean {
  return Object.entries(where).every(([k, w]) => {
    if (k === "OR") return (w as Row[]).some((x) => hit(row, x));
    const v = row[k] ?? null;
    if (w === null || typeof w !== "object") return v === w;
    if (w instanceof Date) return v instanceof Date && v.getTime() === w.getTime();
    const o = w as Row;
    if ("in" in o) return (o.in as unknown[]).includes(v);
    if ("lt" in o) return v instanceof Date && v < (o.lt as Date);
    if ("gt" in o) return typeof v === "number" && v > (o.gt as number);
    if ("gte" in o) return v instanceof Date && v >= (o.gte as Date);
    if ("not" in o) return v !== o.not;
    if ("startsWith" in o) return String(v).startsWith(String(o.startsWith));
    if ("equals" in o) return String(v).toLowerCase() === String(o.equals).toLowerCase();
    throw new Error(`stub: ${k}`);
  });
}
const copy = (r: Row | undefined): Row | null => (r ? { ...r } : null);
const model = (name: string, defaults: () => Row) => {
  const add = (data: Row): Row => {
    const r = { ...defaults(), ...data, id: `${name}_${++seq}` };
    tables[name].push(r);
    return { ...r };
  };
  const find = async (a: { where?: Row } = {}) => copy(tables[name].find((r) => hit(r, a.where)));
  return {
    create: async (a: { data: Row }) => add(a.data),
    createManyAndReturn: async (a: { data: Row[] }) => a.data.map(add),
    findFirst: find,
    findUnique: find,
    findMany: async (a: { where?: Row } = {}) => tables[name].filter((r) => hit(r, a.where)).map((r) => ({ ...r })),
    count: async (a: { where?: Row } = {}) => tables[name].filter((r) => hit(r, a.where)).length,
    aggregate: async (a: { where?: Row }) => ({ _sum: { usd: tables[name].filter((r) => hit(r, a.where)).reduce((s, r) => s + ((r.usd as number) ?? 0), 0) } }),
    updateMany: async (a: { where?: Row; data: Row }) => {
      const rows = tables[name].filter((r) => hit(r, a.where));
      for (const r of rows) Object.assign(r, Object.fromEntries(Object.entries(a.data).filter(([, v]) => v !== undefined)));
      return { count: rows.length };
    },
    update: async (a: { where: Row; data: Row }) => {
      const r = tables[name].find((x) => hit(x, a.where))!;
      return Object.assign(r, a.data);
    },
  };
};

async function server() {
  console.log("— the server");
  const { prisma } = await import("../src/lib/prisma");
  const S = await import("../src/lib/goal-plan-server");
  const db: Record<string, unknown> = {
    goalPlan: model("goalPlan", () => ({ phase: "SIZE", stage: 0, plan: {}, marks: {}, answers: null, busyUntil: null, error: null, archivedAt: null, fieldId: null, fieldName: null, mainAt: null, level: "", hoursPerWeek: null, weeks: null, createdAt: new Date(clock) })),
    goalPlanCall: model("goalPlanCall", () => ({ ok: false, usd: null })),
    idea: model("idea", () => ({})),
    field: model("field", () => ({})),
    domain: model("domain", () => ({})),
    $queryRaw: async () => [],
  };
  db.$transaction = async (work: unknown) => {
    // A failed transaction leaves nothing behind.
    const before = JSON.stringify(Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])));
    if (typeof work !== "function") return Promise.all(work as Promise<unknown>[]);
    try {
      return await (work as (tx: unknown) => Promise<unknown>)(db);
    } catch (e) {
      for (const [k, n] of Object.entries(JSON.parse(before) as Record<string, number>)) tables[k].length = n;
      throw e;
    }
  };
  for (const [k, v] of Object.entries(db)) Object.defineProperty(prisma, k, { value: v, configurable: true });
  const U = "u";
  let clock = new Date("2026-12-28T01:00:00Z").getTime();
  const now = () => new Date((clock += 1000));
  const calls: string[] = [];
  const from = (round: string, goal: string) => async (r: { step: string; seed: number }) => {
    calls.push(`${r.step}:${r.seed}`);
    return { ok: true as const, usd: 0.01, raw: raw(round, goal, r.step.split(":")[0].toLowerCase()) };
  };
  // One whole run kept from the finished server code: ten pull-ups, its first milestone's cards included.
  const whole = async (r: { step: string; seed: number }) => {
    calls.push(`${r.step}:${r.seed}`);
    const f = readdirSync(join(ROOT, RUNS, "app")).find((x) => x.includes(`-${r.step.replace(/\W/g, "_")}-`))!;
    return { ok: true as const, usd: 0.01, raw: (JSON.parse(read(`${RUNS}/app/${f}`)) as { raw: unknown }).raw };
  };
  const later = () => undefined;
  const start = async (goal: string) => {
    const m = await S.createGoalCore(U, { goal, level: "", hoursPerWeek: "6", weeks: "" });
    if (!m.ok) throw new Error(m.error);
    return m.value.id;
  };
  const row = (id: string) => tables.goalPlan.find((r) => r.id === id)!;
  const view = async (id: string) => {
    const g = await S.loadGoal(U, id);
    if (g.state !== "ready") throw new Error(g.state);
    return g.goal;
  };
  const drive = async (id: string, call: NonNullable<Parameters<typeof S.runGoalStep>[2]>["call"]) => {
    for (let i = 0; i < 14; i++) {
      const r = await S.runGoalStep(U, id, { call, now });
      if (!r.ok || !r.more) return r;
    }
    return { ok: false as const, error: "never finished" };
  };

  // One goal, start to cards.
  const call = whole;
  const id = await start("Do 10 strict pull-ups in a row");
  eq("a typed goal: one call, then it waits for the user", [await drive(id, call), row(id).phase, calls.length], [{ ok: true, more: false }, "CONFIRM", 1]);
  eq("…a second step while it waits calls nothing", [await S.runGoalStep(U, id, { call, now }), calls.length], [{ ok: true, more: false }, 1]);
  eq("…no name, no plan", (await S.confirmGoalCore(U, id, "  ")).ok, false);
  await S.confirmGoalCore(U, id, "Pull-ups");
  const end = await drive(id, call);
  let g = await view(id);
  check("…confirmed: planned to READY, the first milestone is now and the rest later", end.ok && g.phase === "READY" && g.stages[0].milestones!.map((m) => m.state).join() === ["now", ...g.stages[0].milestones!.slice(1).map(() => "later")].join(), JSON.stringify([end, g.phase]));
  check("…every call is on record with its cost", tables.goalPlanCall.length === calls.length && tables.goalPlanCall.every((c) => c.usd === 0.01));
  eq("…a later milestone's cards are refused", (await S.addCardsStep(U, id, "0.1", { call, now, later })).ok, false);
  let add = await S.addCardsStep(U, id, "0.0", { call, now, later });
  if (add.ok && add.more) add = await S.addCardsStep(U, id, "0.0", { call, now, later });
  const n = tables.idea.length;
  check("…its cards are saved", add.ok && !add.more && add.added === n && n > 5, JSON.stringify(add));
  check("…each card: level 1, short answer, a label, no points, a due date from today on", tables.idea.every((i) => i.level === 1 && i.questionType === "SHORT" && !!i.title && i.yieldPoints === 0 && i.dueDate instanceof Date));
  g = await view(id);
  eq("…one Field with the user's name, one Domain for each topic", [tables.field.map((f) => f.name), tables.domain.length], [["Pull-ups"], g.stages[0].milestones![0].topics.length]);
  const again = await S.addCardsStep(U, id, "0.0", { call, now, later });
  eq("…asked again, no second set", [again, tables.idea.length], [{ ok: true, more: false }, n]);

  // Marks.
  eq("marks: a later milestone can't be passed first", (await S.markMilestoneCore(U, id, "0.1", "passed")).ok, false);
  await S.markMilestoneCore(U, id, "0.0", "passed");
  g = await view(id);
  eq("marks: passed, and the next one opens", g.stages[0].milestones!.slice(0, 2).map((m) => m.state), ["done", "now"]);
  await S.markMilestoneCore(U, id, "0.1", "known");
  eq("marks: the earlier one can't be taken back first", (await S.markMilestoneCore(U, id, "0.0", "undo")).ok, false);
  await S.markMilestoneCore(U, id, "0.1", "undo");
  await S.markMilestoneCore(U, id, "0.0", "undo");
  g = await view(id);
  eq("marks: taken back, its cards kept", [g.stages[0].milestones![0].state, g.stages[0].milestones![0].added], ["now", n]);
  for (const m of g.stages[0].milestones!) await S.markMilestoneCore(U, id, m.key, "known");
  g = await view(id);
  eq("marks: all passed", g.stages.length === 1 ? g.finished : g.nextStage, g.stages.length === 1 ? true : 1);

  // A refused reply.
  const id2 = await start("Learn chess openings");
  const seeds: string[] = [];
  const nothing = async (r: { step: string; seed: number; prompt: string }) => {
    seeds.push(`${r.seed}${r.prompt.includes(G.retryNote("no abilities or no final task")) ? "+why" : ""}`);
    return { ok: true as const, usd: 0.01, raw: { status: "OK" } };
  };
  const two = await drive(id2, nothing);
  check("a refused reply: asked once more with another seed and the reason, then it stops with words", !two.ok && two.error === S.REFUSED && seeds.length === 2 && seeds[0] === "11" && seeds[1] === "12+why", JSON.stringify([two, seeds]));
  check("…the goal keeps its place and says why", row(id2).phase === "SIZE" && row(id2).error === S.REFUSED && row(id2).busyUntil === null);
  const down = await S.runGoalStep(U, id2, { call: async () => ({ ok: false, error: S.GEMINI_DOWN, usd: null }), now });
  eq("no answer from Gemini: said so, and the lock is given back", [down, row(id2).busyUntil], [{ ok: false, error: S.GEMINI_DOWN }, null]);

  // Two at once, and a goal reworded while a step runs.
  let inside: unknown = null;
  await S.runGoalStep(U, id2, {
    now,
    call: async (r) => {
      inside = await S.runGoalStep(U, id2, { call, now });
      return from("r12", "stoic")(r);
    },
  });
  eq("two tabs: the second waits, it does not call", inside, { ok: false, error: S.GOAL_BUSY, busy: true });
  const id3 = await start("Learn Rome");
  const mid = await S.runGoalStep(U, id3, {
    now,
    call: async (r) => {
      await S.reviseGoalCore(U, id3, { goal: "Learn about the Roman Republic", level: "", hoursPerWeek: "", weeks: "" }, []);
      return from("r12", "stoic")(r);
    },
  });
  eq("reworded mid-step: the old answer is dropped and the new words are read next", [mid, row(id3).phase, row(id3).goal], [{ ok: true, more: true }, "SIZE", "Learn about the Roman Republic"]);
  row(id3).busyUntil = new Date(clock - 1);
  eq("a lock left by a crash runs out", (await S.runGoalStep(U, id3, { call: from("r12", "stoic"), now })).ok, true);
  const more: number[] = [];
  row(id2).phase = "SIZE";
  row(id2).plan = {};
  await drive(id2, async (r) => (more.push(r.seed), { ok: true, usd: 0, raw: { status: "OK" } }));
  check("trying again never sends a seed that was refused", more.length === 2 && more[0] > 12 && more[1] === more[0] + 1, more.join());
  const threw = await S.runGoalStep(U, id2, { now, call: async () => { throw new Error("x"); } });
  check("a step that throws answers in words and gives the lock back", (threw.ok || threw.error.length > 0) && row(id2).busyUntil === null, JSON.stringify(threw));

  // Answers, hours and picking one goal of several.
  const id5 = await start("Pass the maths exam");
  const exam = { status: "ASK", lines: [{ text: "Which exam?", options: ["A", "B"] }], theme: "Maths and science", family: "KNOW" };
  await S.runGoalStep(U, id5, { now, call: async () => ({ ok: true, usd: 0, raw: exam }) });
  const said = { goal: "Pass the maths exam", level: "", hoursPerWeek: "6", weeks: "" };
  await S.reviseGoalCore(U, id5, said, [{ q: "Which exam?", a: "A" }]);
  await S.reviseGoalCore(U, id5, said, [{ q: "Which country?", a: "Here" }]);
  eq("answers: a second round keeps the first", (row(id5).answers as { a: string }[]).map((x) => x.a), ["A", "Here"]);
  await drive(id5, whole);
  const spent = calls.length;
  await S.reviseGoalCore(U, id5, { ...said, hoursPerWeek: "2" }, []);
  eq("only the hours changed: no new sizing, the answers kept", [row(id5).phase, row(id5).hoursPerWeek, (row(id5).answers as unknown[]).length, calls.length - spent], ["CONFIRM", 2, 2, 0]);
  await S.reviseGoalCore(U, id5, { ...said, goal: "Learn to juggle" }, []);
  eq("another goal: read again, without the old answers", [row(id5).phase, Array.isArray(row(id5).answers)], ["SIZE", false]);
  await S.runGoalStep(U, id5, { now, call: async () => ({ ok: true, usd: 0, raw: { ...exam, status: "SPLIT", lines: ["Learn Italian", "Play chess", "Play guitar"].map((text) => ({ text, options: [] })) } }) });
  const had = tables.goalPlan.length;
  await S.pickGoalCore(U, id5, 1);
  eq("several goals in one: the picked one is planned, the others are kept as goals", [row(id5).goal, row(id5).phase, tables.goalPlan.slice(had).map((r) => r.goal)], ["Play chess", "SIZE", ["Learn Italian", "Play guitar"]]);
  eq("…a second tap changes nothing", [(await S.pickGoalCore(U, id5, 0)).ok, tables.goalPlan.length], [false, had + 2]);

  // A milestone's cards: written while it is marked known, deleted, and plain text in an answer.
  const id6 = await start("Do ten pull-ups");
  await drive(id6, whole);
  await S.confirmGoalCore(U, id6, "Bars");
  await drive(id6, whole);
  const was = tables.idea.length;
  const known = await S.addCardsStep(U, id6, "0.0", { now, later, call: async (r) => { await S.markMilestoneCore(U, id6, "0.0", "known"); return whole(r); } });
  eq("marked as known while its cards are written: none are saved", [known, tables.idea.length - was, row(id6).busyUntil], [{ ok: true, more: false }, 0, null]);
  await S.markMilestoneCore(U, id6, "0.0", "undo");
  const bars = async (r: { step: string; seed: number }) => {
    const x = await whole(r);
    const t = JSON.parse(JSON.stringify(x.raw)) as { topics: { itemCards: { a: string }[] }[] };
    t.topics[0].itemCards[0].a = "|v| is the length";
    return { ...x, raw: t };
  };
  await S.addCardsStep(U, id6, "0.0", { now, later, call: bars });
  check("an answer with bars is plain text, not a key word", tables.idea.some((i) => i.answer === "\\|v\\| is the length"));
  tables.idea.length = was;
  eq("its cards deleted: the milestone can have them again", (await view(id6)).stages[0].milestones![0].hasCards, false);
  const refill = await S.addCardsStep(U, id6, "0.0", { now, later, call: whole });
  check("…and gets them", refill.ok && (refill.added ?? 0) > 5, JSON.stringify(refill));
  await S.markMilestoneCore(U, id6, "0.0", "passed");
  await S.addCardsStep(U, id6, "0.1", { now, later, call: async () => ({ ok: false, error: S.GEMINI_DOWN, usd: null }) });
  eq("cards that failed leave no error on a plan that is fine", row(id6).error, null);

  // A goal in the user's own steps: no call, one row, and a way out of a plan that isn't made.
  const D = await import("../src/lib/goal-day-server");
  const paid = calls.length;
  const form = { goal: "Run 5 km", steps: "Run 1 km\nRun 5 km", practice: "Run slowly", minutes: "20", often: "" };
  const own = await S.createOwnGoalCore(U, form, now());
  if (!own.ok) throw new Error(own.error);
  g = await view(own.value.id);
  eq("own steps: planned as it is saved, for no call", [g.phase, g.stages[0].milestones!.map((m) => `${m.name}: ${m.state}`), g.own, calls.length - paid], ["READY", ["Run 1 km: now", "Run 5 km: later"], { minutes: 20, recurrence: "EVERY:2", as: "BODY" }, 0]);
  const goals = tables.goalPlan.length;
  eq("own steps: sent again, the same goal answers; with other steps it is another", [await S.createOwnGoalCore(U, form, now()).then((r) => r.ok && r.value.id), (await S.createOwnGoalCore(U, { ...form, steps: "" }, now())).ok, tables.goalPlan.length - goals], [own.value.id, true, 1]);
  row(own.value.id).archivedAt = new Date(clock);
  eq("own steps: put away, the same words make a new one", [(await S.createOwnGoalCore(U, form, now())).ok, tables.goalPlan.length - goals], [true, 2]);
  row(own.value.id).archivedAt = null;
  eq("own steps: a refused form saves nothing", [(await S.createOwnGoalCore(U, { ...form, goal: "x" }, now())).ok, tables.goalPlan.length - goals], [false, 2]);
  eq("own steps: the planner has nothing to do on it, and writes no cards", [await S.runGoalStep(U, own.value.id, { call: whole, now }), (await S.addCardsStep(U, own.value.id, "0.0", { call: whole, now, later })).ok, calls.length - paid], [{ ok: true, more: false }, false, 0]);
  eq("own steps: a later one can't be passed first, said as a step", await S.markMilestoneCore(U, own.value.id, "0.1", "passed"), { ok: false, error: "Finish the step before it first." });
  // A goal about wanting to die is refused before anything is saved, counted or sent.
  const stands = [tables.goalPlan.length, tables.goalPlanCall.length, calls.length];
  const { GOAL_NEEDS_PEOPLE } = await import("../src/lib/goal-own");
  const no = { ok: false, error: GOAL_NEEDS_PEOPLE };
  eq("wanting to die is no goal: not planned, not in the user's own steps, wherever it is typed", [await S.createGoalCore(U, { goal: "kill myself", level: "", hoursPerWeek: "", weeks: "" }), await S.createGoalCore(U, { goal: "Feel better", level: "I want to die", hoursPerWeek: "", weeks: "" }), await S.createOwnGoalCore(U, { ...form, goal: "kill myself" }, now()), await S.createOwnGoalCore(U, { ...form, practice: "I want to die" }, now())], [no, no, no, no]);
  const heavy = await start("Feel better");
  row(heavy).goal = "kill myself";
  const first = await S.runGoalStep(U, heavy, { call, now });
  row(heavy).goal = "Feel better";
  row(heavy).answers = [{ q: "What is hard?", a: "I want to die" }];
  row(heavy).busyUntil = null;
  eq("… one that is there already is never sent, for its words or for an answer", [first, await S.runGoalStep(U, heavy, { call, now }), (await S.reviseGoalCore(U, heavy, { goal: "Feel better", level: "", hoursPerWeek: "", weeks: "" }, [{ q: "What is hard?", a: "I want to die" }]))], [no, no, no]);
  tables.goalPlan = tables.goalPlan.filter((r) => r.id !== heavy);
  eq("… and nothing was saved, counted or called for", [tables.goalPlan.length, tables.goalPlanCall.length, calls.length], stands);
  // `any`: whether a goal was ever begun.
  const begun = async (...rows: Row[]) => {
    const kept = tables.goalPlan;
    tables.goalPlan = rows.map((r, i) => ({ ...row(own.value.id), id: `any${i}`, userId: "w", mainAt: null, archivedAt: null, ...r }));
    try { return (await D.loadMainGoal("w"))?.any; } finally { tables.goalPlan = kept; }
  };
  const gone = new Date(clock);
  eq("a goal put away before it had any steps was never begun; one with steps, or not put away, was", [await begun(), await begun({ phase: "SIZE", stage: 0, plan: {}, archivedAt: gone }), await begun({ archivedAt: gone }), await begun({ phase: "OUTLINE", stage: 1, archivedAt: gone }), await begun({ phase: "SIZE", stage: 0, plan: {} })], [false, false, true, true, true]);
  const id7 = await start("Run 10 km");
  let took: unknown = null;
  const late = await S.runGoalStep(U, id7, { now, call: async (r) => { took = await S.ownStepsCore(U, id7, { ...form, goal: "Run 10 km without stopping" }); return from("r12", "stoic")(r); } });
  eq("own steps over a plan being read: they stand, and the late answer is dropped", [took, late, row(id7).phase, row(id7).goal, row(id7).hoursPerWeek, V.planOf(row(id7) as never).size ?? null], [{ ok: true, value: { id: id7 } }, { ok: true, more: true }, "READY", "Run 10 km without stopping", null, null]);
  eq("…and the next request stops there", await S.runGoalStep(U, id7, { call: whole, now }), { ok: true, more: false });
  eq("…sent again after a lost answer, the same steps are saved and others are refused", [(await S.ownStepsCore(U, id7, { ...form, goal: "Run 10 km without stopping" })).ok, (await S.ownStepsCore(U, id7, { ...form, minutes: "60" })).ok], [true, false]);
  eq("…a goal with its plan made keeps it", (await S.ownStepsCore(U, id6, form)).ok, false);

  // Changed once it has started: the words, the steps to come, the tasks that stand for them.
  for (const t of ["taskTemplate", "taskInstance"]) Object.defineProperty(prisma, t, { value: (db[t] = model(t, () => ({}))), configurable: true });
  const swim = await S.createOwnGoalCore(U, { goal: "Swmi 400 m", steps: "Swim 50 m\nSwim 100 m", practice: "Slowly", minutes: "20", often: "DAILY" }, now());
  if (!swim.ok) throw new Error(swim.error);
  const sid = swim.value.id;
  Object.assign(row(sid), { mainAt: new Date(clock), marks: { "0.0": { passedAt: "x" } } });
  const O = await import("../src/lib/goal-own");
  const { dateColumn, addDays, keyOfDateColumn, todayKey } = await import("../src/lib/life-day");
  const day0 = todayKey(new Date(clock));
  const task = (tail: string, over: Row = {}): Row => {
    const t = { id: `t${++seq}`, userId: U, captureKey: `gl:${sid}:${tail}`, title: "old", note: "Slowly", estMinutes: 20, recurrence: "DAILY", startDay: dateColumn(addDays(day0, -3)), dueDay: null, planDay: null, deferUntil: null, archivedAt: null, completedAt: null, gradeFrozenAt: null, track: "CRAFT", ...over };
    tables.taskTemplate.push(t);
    return t;
  };
  const doneTask = task("0-0:p", { archivedAt: new Date(clock) });
  const live = task("0-1:p", { gradeFrozenAt: new Date(clock) });
  const fresh = task("0-2:p", { archivedAt: new Date(clock) });
  const opened = O.ownFormOf(await view(sid))!;
  eq("change: the form as it opens", opened, { goal: "Swmi 400 m", steps: "Swim 50 m\nSwim 100 m", practice: "Slowly", minutes: "20", often: "DAILY" });
  const marksWere = JSON.stringify(row(sid).marks);
  const edit = { ...opened, goal: "Swim 400 m", steps: "Swim 50 m\nSwim 150 m\nSwim 200 m", practice: "Breathe out", minutes: "10", often: "EVERY:2" };
  eq("change: saved", await D.changeOwnStepsCore(U, sid, edit, opened, now()), { ok: true, value: null });
  g = await view(sid);
  eq("change: … renamed, its done step and marks as they were, still in the day", [g.goal, g.fieldName, g.main, g.stages[0].milestones!.map((m) => `${m.name}: ${m.state}`), JSON.stringify(row(sid).marks) === marksWere], ["Swim 400 m", V.fieldNameOf("Swim 400 m"), true, ["Swim 50 m: done", "Swim 150 m: now", "Swim 200 m: later", "Swim 400 m: later"], true]);
  const told = (t: Row) => [t.title, t.note, t.estMinutes, t.recurrence, keyOfDateColumn(t.startDay as Date), t.track];
  eq("change: … the standing practice says so and keeps its price; one put away does too; a done step's does not", [told(live), told(fresh), told(doneTask)], [["Practise: Swim 150 m", "Breathe out", 10, "EVERY:2", addDays(day0, -2), "CRAFT"], ["Practise: Swim 200 m", "Breathe out", 10, "EVERY:2", addDays(day0, -2), "BODY"], ["old", "Slowly", 20, "DAILY", addDays(day0, -3), "CRAFT"]]);
  eq("change: … no task was added or taken away", [tables.taskTemplate.length, live.archivedAt, fresh.archivedAt !== null], [3, null, true]);
  eq("change: sent again after a lost answer it is saved; from a second tab's old form it is refused, and nothing is written over", [await D.changeOwnStepsCore(U, sid, edit, opened, now()), await D.changeOwnStepsCore(U, sid, { ...opened, minutes: "60" }, opened, now()), (await view(sid)).goal, live.estMinutes], [{ ok: true, value: null }, { ok: false, error: D.CHANGED_ELSEWHERE }, "Swim 400 m", 10]);
  const nowForm = O.ownFormOf(await view(sid))!;
  eq("change: a done step can't be reworded, and nothing is saved then", [(await D.changeOwnStepsCore(U, sid, { ...nowForm, steps: "Swim 60 m\nSwim 200 m" }, nowForm, now())).ok, O.ownFormOf(await view(sid))], [false, nowForm]);
  await S.markMilestoneCore(U, sid, "0.1", "passed", now());
  eq("change: a step done in another tab meanwhile stays done", [(await D.changeOwnStepsCore(U, sid, { ...nowForm, steps: "Swim 50 m\nSwim 150 m" }, nowForm, now())).ok, (await view(sid)).stages[0].milestones!.map((m) => `${m.name}: ${m.state}`)], [true, ["Swim 50 m: done", "Swim 150 m: done", "Swim 400 m: now"]]);
  await S.markMilestoneCore(U, sid, "0.2", "passed", now());
  const endForm = O.ownFormOf(await view(sid))!;
  eq("change: not once it is reached, put away, planned by the app, or gone", [await D.changeOwnStepsCore(U, sid, { ...endForm, minutes: "30" }, endForm, now()), await S.archiveGoalCore(U, sid, true).then(() => D.changeOwnStepsCore(U, sid, edit, endForm, now())), await D.changeOwnStepsCore(U, id6, edit, endForm, now()), await D.changeOwnStepsCore(U, "none", edit, null, now())].map((r) => (r.ok ? "" : r.error)), [D.ALL_STEPS_DONE, S.GOAL_GONE, S.GOAL_GONE, S.GOAL_GONE]);

  // The first main goal.
  const mains = () => tables.goalPlan.filter((r) => r.mainAt !== null).map((r) => r.id);
  for (const r of tables.goalPlan) r.mainAt = null;
  await D.claimMainGoal(U, own.value.id, now());
  eq("no main goal: the new one is it", mains(), [own.value.id]);
  eq("one that stands is never replaced", [await D.claimMainGoal(U, id7, now()), mains()], [false, [own.value.id]]);
  row(own.value.id).marks = { "0.0": { passedAt: "x" }, "0.1": { passedAt: "x" } };
  await D.claimMainGoal(U, id7, now());
  eq("…once it is finished, the next one takes its place", mains(), [id7]);
  const readMain = (db.goalPlan as { findFirst: unknown }).findFirst;
  row(id7).mainAt = null;
  (db.goalPlan as { findFirst: unknown }).findFirst = async () => { throw new Error("down"); };
  const blind = await D.claimMainGoal(U, id7, now());
  (db.goalPlan as { findFirst: unknown }).findFirst = readMain;
  eq("…and when it can't be read, nothing is changed", [blind, mains()], [false, []]);

  // Many stages, and the day's limit.
  const id4 = await start("Become a hedge fund manager");
  await drive(id4, from("r12", "hedge"));
  await S.confirmGoalCore(U, id4, "Hedge funds");
  await drive(id4, from("r12", "hedge"));
  g = await view(id4);
  check("a huge goal: more stages, only the first one planned in detail", g.stages.length > 3 && g.stages[0].milestones !== null && g.stages.slice(1).every((s) => s.milestones === null) && g.nextStage === null, String(g.stages.length));
  eq("…the next stage waits for this one", (await S.openStageCore(U, id4)).ok, false);
  for (const m of g.stages[0].milestones!) await S.markMilestoneCore(U, id4, m.key, "known");
  eq("…then opens", [(await S.openStageCore(U, id4)).ok, row(id4).phase, row(id4).stage], [true, "OUTLINE", 1]);
  while (tables.goalPlanCall.length < V.GOAL_CALLS_PER_DAY) tables.goalPlanCall.push({ id: `x${++seq}`, userId: U, goalId: id4, at: new Date(clock), usd: 0 });
  const before = calls.length;
  eq("the day's limit: no more calls, said in words", [await S.runGoalStep(U, id4, { call, now }), calls.length - before], [{ ok: false, error: S.CALLS_SPENT }, 0]);
  eq("put away and back", [(await S.archiveGoalCore(U, id4, true)).ok, (await S.runGoalStep(U, id4, { call, now })).ok, (await S.archiveGoalCore(U, id4, false)).ok], [true, false, true]);
  eq("someone else's goal is not there", [(await S.loadGoal("other", id)).state, (await S.loadGoal(U, "no such id!")).state], ["gone", "gone"]);
  eq("a check never reaches Gemini", await S.callGemini({ step: "SIZE", prompt: "x", schema: {}, maxTokens: 1, seed: 1 }), { ok: false, error: S.NO_GEMINI, usd: 0 });
}

// ── §4 ──────────────────────────────────────────────────────────────────────
async function guards() {
  console.log("— guards");
  const server = read("src/lib/goal-plan-server.ts");
  check("a planned card pays no points: no ledger, no credits, no streak", !/recordActivity|credit|streak/i.test(server.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "")) && /yieldPoints: 0/.test(server));
  const route = read("src/app/api/goals/run/route.ts");
  check("the route: same site only, long enough for one call", /sameSite\(request, false\)/.test(route) && /maxDuration = 180/.test(route));
  const sql = read("prisma/migrations/20270106000000_goal_plans/migration.sql");
  const body = sql.replace(/--.*$/gm, "");
  check("the migration only adds (two tables, their checks and indexes), in one transaction", /BEGIN;[\s\S]*COMMIT;/.test(body) && !/\b(DROP|DELETE|TRUNCATE|UPDATE|INSERT)\b/i.test(body) && (body.match(/CREATE TABLE/g) ?? []).length === 2 && [...body.matchAll(/ALTER TABLE "public"\."(\w+)"/g)].every((m) => m[1] === "GoalPlan"));
  check("…and names its own database", /xvlkujmtdcpaoxdftgpl/.test(sql) && /never XTNL_thesis/.test(sql));
  check("…its limits are the app's", sql.includes(`BETWEEN 1 AND ${V.GOAL_MAX}`) && sql.includes(`<= ${V.LEVEL_MAX}`) && sql.includes(`BETWEEN 1 AND ${V.HOURS_MAX}`) && sql.includes(`BETWEEN 1 AND ${V.WEEKS_MAX}`) && V.GOAL_PHASES.every((p) => sql.includes(`'${p}'`)));
  for (const p of ["src/app/library/goals/older/page.tsx", "src/app/library/goals/[id]/page.tsx"]) check(`${p}: a title, no <main>, words for a missing table`, /export const metadata/.test(read(p)) && !/<main\b/.test(read(p)) && /GOALS_NOT_READY/.test(read(p)));
  check("the pages have a skeleton", existsSync(join(ROOT, "src/app/library/goals/loading.tsx")));
  const css = read("src/components/goals/goals.css");
  const px = [...css.matchAll(/font: \d+ (\d+)px/g)].map((m) => Number(m[1]));
  check("text is 12 px or more, and every class is gl-*", px.length > 5 && Math.min(...px) >= 12 && [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^\s*\.([a-z][\w-]*)/gm)].every((m) => m[1].startsWith("gl-") || m[1] === "page"));
  check("what is tapped is 44 px or more", ["gl-opt", "gl-chip", "gl-row", "gl-fold > summary", "gl-topic > summary"].every((c) => { const m = new RegExp(`\\.${c}(?: \\{|\\s*\\{)[^}]*min-height: (\\d+)px`).exec(css); return m !== null && Number(m[1]) >= 44; }));
  check("colours come from tokens", !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
  const nav = await import("../src/components/shell/nav");
  eq("nav: Goals sits in Brain after Review; a goal's page lights it", [nav.sectionById("ideas").subs.map((s) => s.label).slice(0, 3), nav.activeSub("/library/goals/abc"), nav.sectionOf("/library/goals/abc"), nav.titleFor("/library/goals").title, nav.titleFor("/library/goals/abc").title], [["Brain", "Review", "Goals"], "/library/goals", "ideas", "Goals", "Goal"]);
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("ui:check runs this check; goals:plan:check runs it alone", pkg.scripts["ui:suite"].includes("tsx scripts/library-check.ts && tsx scripts/goal-plan-check.ts && ") && pkg.scripts["goals:plan:check"] === "tsx scripts/goal-plan-check.ts");
}

(async () => {
  const [w, e] = [console.warn, console.error];
  try {
    plans();
    rules();
    console.warn = () => undefined; console.error = (...a: unknown[]) => void (process.env.DEBUG && w("ERR", ...a));
    await server();
  } catch (err) {
    check("the checks run", false, String((err as Error).stack ?? err));
  } finally {
    console.warn = w;
    console.error = e;
  }
  await guards();
  console.log(`\ngoal-plan-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
