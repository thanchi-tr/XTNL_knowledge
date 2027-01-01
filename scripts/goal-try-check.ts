/**
 * An honest try of a step's test (2027-01): what it pays and when (src/lib/goal-pay.ts), how it moves the test and is taken
 * back (goal-try-server.ts, run on a stand-in for the database), its words, and where a page offers it. No database, no clock.
 *
 *   npx tsx scripts/goal-try-check.ts
 */
process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
process.env.DIRECT_URL = process.env.DATABASE_URL;
import "./_no-model";
import { readFileSync } from "node:fs";
import { Prisma } from "@prisma/client";
import { activityData } from "../src/lib/activity";
import { goalTaskKey } from "../src/lib/goal-day";
import type { GoalView, MilestoneView } from "../src/lib/goal-view";
import { tryBeforeLine, triedWords } from "../src/lib/goal-words";
import { addDays, dateColumn, type DayKey } from "../src/lib/life-day";
import { priceTask } from "../src/lib/life-grade";
import type { ActivityInput } from "../src/lib/life-types";
import { prisma } from "../src/lib/prisma";
import { MOMENTUM, tryRowKey } from "../src/lib/momentum";
import type { EventQuery, LedgerRow, MomentumDeps, MomentumStore, MomentumWrite } from "../src/lib/momentum-server";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail === "" ? "" : ` — ${(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const ID = "cmy625o230000carsrlh9gcuh";
const TWO = "cmy625o230000carsrlh9gcu2";
const KEY = "0.1";
/** Friday 1 January 2027, noon in Sydney. */
const NOW = new Date("2027-01-01T01:00:00Z");
const T0: DayKey = "2027-01-01";
const at = (days: number) => new Date(NOW.getTime() + days * 86_400_000);

// ── the stand-in: the tasks, their practised days and one ledger for both ways of writing ──
type Row = Record<string, unknown>;
const tasks: Row[] = [];
const done: Row[] = [];
let rows: LedgerRow[] = [];
/** The next move of a task fails, as a lost connection does. */
let down = false;
const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a instanceof Date && b !== null && typeof b === "object" && "gte" in b ? a >= (b as { gte: Date }).gte : a === b);
const fits = (r: Row, where: Row) => Object.entries(where).every(([k, v]) => v === undefined || same(r[k] ?? null, v));
const write = (where: Row, data: Row) => {
  if (down) throw new Error("no connection");
  const hit = tasks.filter((t) => fits(t, where));
  for (const t of hit) Object.assign(t, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
  return { count: hit.length };
};
const DB = {
  taskTemplate: {
    findFirst: async (q: { where: Row }) => {
      const t = tasks.find((x) => fits(x, q.where));
      return t ? { ...t } : null;
    },
    update: async (q: { where: Row; data: Row }) => write(q.where, q.data),
    updateMany: async (q: { where: Row; data: Row }) => write(q.where, q.data),
  },
  taskInstance: { findMany: async (q: { where: Row }) => done.filter((d) => fits(d, q.where)) },
  activityEvent: {
    findFirst: async (q: { where: Row }) => rows.find((r) => fits({ ...r, userId: "u" } as unknown as Row, q.where)) ?? null,
    deleteMany: async (q: { where: Row }) => {
      const was = rows.length;
      rows = rows.filter((r) => !fits({ ...r, userId: "u" } as unknown as Row, q.where));
      return { count: was - rows.length };
    },
  },
};
for (const [name, value] of Object.entries(DB)) Object.defineProperty(prisma, name, { value, configurable: true });
/** What one write needs of a store, its keys unique as in the database. */
const store = {
  async events(_u: string, q: EventQuery) {
    return rows.filter((r) => q.sources.includes(r.source as never)).map((r) => ({ ...r }));
  },
  async commit(userId: string, w: MomentumWrite) {
    await new Promise((r) => setTimeout(r, 1));
    for (const e of w.events as ActivityInput[]) {
      if (rows.some((r) => r.dedupeKey === e.dedupeKey)) throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "fake" });
      const d = activityData(userId, e);
      rows.push({ id: `r${rows.length}`, day: (d.day as Date).toISOString().slice(0, 10), occurredAt: d.occurredAt as Date, source: d.source, sink: d.sink ?? "NONE", track: d.track ?? null, templateId: null, sourceId: d.sourceId ?? null, xp: Number(d.xp ?? 0), rawXp: null, qty: d.qty ?? null, countsForStreak: Boolean(d.countsForStreak), receipt: null, detail: d.detail ?? null, dedupeKey: d.dedupeKey ?? null });
    }
  },
};
const deps: MomentumDeps = { store: store as unknown as MomentumStore, launchDay: "2026-10-12", moments: false };

const task = (goal: string, kind: "p" | "t", over: Row = {}): Row => ({
  id: `${goal}-${kind}`, userId: "u", captureKey: goalTaskKey(goal, KEY, kind), archivedAt: null, completedAt: null, estMinutes: 20, recurrence: kind === "p" ? "DAILY" : null, startDay: dateColumn(addDays(T0, -30)),
  dueDay: kind === "t" ? dateColumn(T0) : null, dueKind: kind === "t" ? "PLANNED" : null, planDay: null, deferUntil: null, track: "CRAFT", compulsory: false, kind: "TASK", inbox: false, ...over,
});
const practise = (goal: string, day: DayKey, minutes: number) => done.push({ userId: "u", templateId: `${goal}-p`, status: "DONE", minutes, day: dateColumn(day), slot: 0 });
const reset = (over: Row = {}) => {
  tasks.length = done.length = 0;
  rows = [];
  tasks.push(task(ID, "p"), task(ID, "t", over), task(TWO, "p"), task(TWO, "t"));
  practise(ID, addDays(T0, -1), 40);
  practise(TWO, addDays(T0, -1), 40);
};
const due = (goal = ID) => (tasks.find((t) => t.id === `${goal}-t`)!.dueDay as Date).toISOString().slice(0, 10);

async function rules() {
  const { payTry, tryPays, tryXpOf } = await import("../src/lib/goal-pay");
  const { sizePricedAs } = await import("../src/lib/tasks");
  const row = (day: DayKey, goalId = ID, key = KEY, qty = 40) => ({ dedupeKey: tryRowKey(day), sourceId: goalId, detail: key, qty });
  const t = { goalId: ID, key: KEY, practised: 40 };
  eq("the first try pays; a second one that day never does, whatever the goal", [tryPays(t, [], T0), tryPays(t, [row(T0, TWO)], T0), tryPays(t, [row(addDays(T0, -3), TWO)], T0)], [true, false, true]);
  eq("the same step pays again only after more practice; another step is its own", [tryPays(t, [row(addDays(T0, -3))], T0), tryPays({ ...t, practised: 41 }, [row(addDays(T0, -3))], T0), tryPays(t, [row(addDays(T0, -3), ID, "0.0", 400)], T0)], [false, true, true]);
  // A try must never be the better deal than the practice, or than passing.
  const size = sizePricedAs("practise a skill", "study", { tagTrack: "CRAFT", minutes: 20 });
  const tick = (recurring: boolean) => priceTask({ band: size.band, bandOverride: 0, machineMinutes: size.machineMinutes, estMinutes: 20, minutes: null, timing: "ON_TIME", recurring, streakDays: 0, repeatN: 1, introBefore: 0, mode: "FULL" }, { rawBefore: 0 }, "CRAFT").raw;
  check("a try pays less than 20 minutes of practice, than the test's own tick and than any step", MOMENTUM.TRY_XP < tick(true) && MOMENTUM.TRY_XP < tick(false) && MOMENTUM.TRY_XP < MOMENTUM.CHECKPOINT_XP && MOMENTUM.TRY_XP > 0, [tick(true), tick(false)]);

  reset();
  eq("before the launch day it pays and writes nothing", [await payTry("u", t, "CRAFT", NOW, { ...deps, launchDay: null }), rows.length], [0, 0]);
  eq("paid: the XP of the rule", await payTry("u", t, "CRAFT", NOW, deps), MOMENTUM.TRY_XP);
  const r = rows[0];
  // The level, the day's XP on Now and the week each add the rows of a track; the days and the run count the deeds.
  eq("its row is XP of the goal's track, outside the day's limit, and a deed of its day", [r.source, r.sink, r.track, r.xp, r.rawXp, r.countsForStreak, r.day, r.sourceId, r.detail, r.qty, r.dedupeKey], ["TRY", "TRACK", "CRAFT", MOMENTUM.TRY_XP, null, true, T0, ID, KEY, 40, `try:${T0}`]);
  reset();
  const both = await Promise.all([payTry("u", t, "CRAFT", NOW, deps), payTry("u", { ...t, goalId: TWO }, "CRAFT", NOW, deps)]);
  eq("two at once: one pays", [both.filter((x) => x > 0).length, rows.length], [1, 1]);

  const view = { id: ID, stages: [{ name: "One", state: "now", milestones: [{ key: KEY, name: "Hang", hours: 4, state: "now" } as MilestoneView] }] } as unknown as GoalView;
  const facts = { paid: [], xp: {} as never, mp: {} as never };
  eq("said beforehand only when it would pay, and never on a guess", [tryXpOf(view, 40, { ...facts, tries: [] }, T0), tryXpOf(view, 40, { ...facts, tries: [row(T0, TWO)] }, T0), tryXpOf(view, 40, facts, T0), tryXpOf(view, 40, null, T0)], [MOMENTUM.TRY_XP, 0, 0, 0]);
}

async function server() {
  const { triedTestCore, undoTriedTestCore } = await import("../src/lib/goal-try-server");
  const tried = (goal = ID, now = NOW, d = deps) => triedTestCore("u", goal, KEY, now, d);

  reset();
  const a = await tried();
  eq("tried: it pays, and the test comes back in three days", a.ok && [a.value.xp, a.value.day, a.value.today, due()], [MOMENTUM.TRY_XP, addDays(T0, 3), T0, addDays(T0, 3)]);
  const again = await tried();
  eq("sent twice: the same answer, one row, one move", again.ok && [again.value.xp, again.value.day, rows.length, due()], [MOMENTUM.TRY_XP, addDays(T0, 3), 1, addDays(T0, 3)]);
  check("the practice is not touched", tasks.find((t) => t.id === `${ID}-p`)!.dueDay === null);
  const other = await tried(TWO);
  eq("another goal's test that day moves and pays nothing", other.ok && [other.value.xp, other.value.undo.paidOn, rows.length, due(TWO)], [0, null, 1, addDays(T0, 3)]);

  // Undo, and its second tap.
  const undo = a.ok ? a.value.undo : (null as never);
  eq("undo: the test is back on today and its XP is gone", [await undoTriedTestCore("u", ID, KEY, undo, NOW), due(), rows.length], [{ ok: true, value: null }, T0, 0]);
  eq("…and again: nothing more happens", [await undoTriedTestCore("u", ID, KEY, undo, NOW), due(), rows.length], [{ ok: true, value: null }, T0, 0]);
  const once = await tried();
  eq("…and it can be tried again, paid once", [once.ok && once.value.xp, rows.length], [MOMENTUM.TRY_XP, 1]);

  // Three days later.
  const later = await tried(ID, at(3));
  eq("no new practice since: it moves and pays nothing", later.ok && [later.value.xp, later.value.day, rows.length], [0, addDays(T0, 6), 1]);
  practise(ID, addDays(T0, 4), 20);
  const more = await tried(ID, at(6));
  eq("after more practice it pays again", more.ok && [more.value.xp, rows.length, rows[1]?.qty], [MOMENTUM.TRY_XP, 2, 60]);

  // Moved back to today by hand and tried again, hours later.
  reset();
  await tried();
  tasks.find((t) => t.id === `${ID}-t`)!.dueDay = dateColumn(T0);
  const second = await tried(ID, new Date(NOW.getTime() + 3 * 3_600_000));
  eq("a second try that day says it paid nothing, and its Undo leaves the first one's XP", [second.ok && [second.value.xp, second.value.undo.paidOn], second.ok && (await undoTriedTestCore("u", ID, KEY, second.value.undo, NOW)).ok, rows.length], [[0, null], true, 1]);

  reset();
  const [x, y] = await Promise.all([tried(), tried()]);
  check("two tabs at once: paid once, moved once, and both say the same", x.ok && y.ok && rows.length === 1 && due() === addDays(T0, 3) && x.value.xp === MOMENTUM.TRY_XP && y.value.xp === MOMENTUM.TRY_XP && x.value.undo.paidOn === T0 && y.value.undo.paidOn === T0, [x, y, rows.length]);

  reset({ track: "BODY" });
  const body = await tried();
  eq("the body gets four days, and the XP is its own", body.ok && [body.value.day, rows[0]?.track], [addDays(T0, 4), "BODY"]);

  reset({ dueDay: dateColumn(addDays(T0, 2)) });
  const early = await tried();
  eq("a test that is not due yet stays where it is and pays nothing", early.ok && [early.value.xp, early.value.day, rows.length, due()], [0, addDays(T0, 2), 0, addDays(T0, 2)]);

  reset({ dueDay: dateColumn(addDays(T0, -4)) });
  const late = await tried();
  eq("one from some days ago counts from today, and undo puts it where it stood", [late.ok && late.value.day, late.ok && (await undoTriedTestCore("u", ID, KEY, late.value.undo, NOW)).ok, due()], [addDays(T0, 3), true, addDays(T0, -4)]);

  reset({ completedAt: NOW });
  const gone = await tried();
  eq("a test passed or put away in another tab: it says so and pays nothing", [gone, rows.length], [{ ok: false, error: "This test is not on your list any more." }, 0]);

  reset();
  // rescheduleCore reads the task again: put away in between, the move is refused.
  const find = DB.taskTemplate as { findFirst: (q: { where: Row }) => Promise<unknown> };
  const real = find.findFirst;
  find.findFirst = async (q) => (q.where.id ? null : real(q));
  const refused = await tried();
  find.findFirst = real;
  eq("a move that is refused takes the XP back", [refused.ok, rows.length, due()], [false, 0, T0]);

  reset();
  const loud = console.error;
  console.error = () => undefined;
  const broken = await tried(ID, NOW, { ...deps, store: { ...store, commit: async () => { throw new Error("no connection"); } } as unknown as MomentumStore });
  eq("XP that could not be written: nothing moved, and it can be sent again", [broken.ok, rows.length, due()], [false, 0, T0]);
  down = true;
  const cut = await tried();
  down = false;
  console.error = loud;
  const retry = await tried();
  eq("a lost connection between the two: sent again, it moves and is paid once", [cut.ok, retry.ok && retry.value.day, retry.ok && retry.value.xp, rows.length, due()], [false, addDays(T0, 3), MOMENTUM.TRY_XP, 1, addDays(T0, 3)]);
}

function words() {
  const w = triedWords({ goalId: ID, day: "2027-01-05", today: "2027-01-02", xp: MOMENTUM.TRY_XP });
  eq("the small screen: no shame, what it paid, when it comes back", [w.title, w.earned, w.lines, w.link.href], ["Not yet, and that is fine", `+${MOMENTUM.TRY_XP} XP for trying`, ["The test comes back on Tuesday. Practise until then."], `/library/goals/${ID}`]);
  const none = triedWords({ goalId: ID, day: "2027-01-05", today: "2027-01-02", xp: 0 });
  check("one that paid nothing says the same and no figure", none.earned === undefined && none.title === w.title && none.lines[0] === w.lines[0] && !JSON.stringify(none).includes("XP"));
  eq("before it: the figure, or nothing", [tryBeforeLine(MOMENTUM.TRY_XP), tryBeforeLine(0), tryBeforeLine(undefined)], [`Trying pays ${MOMENTUM.TRY_XP} XP, even if you don't pass yet.`, null, null]);
  const page = read("src/app/today/rules/page.tsx");
  check("the rules page prints the figure from its constant", page.includes("MOMENTUM.TRY_XP") && !/\+15 XP/.test(page));
  check("no screen has the figure written in it", ["src/lib/goal-words.ts", "src/components/now/NowScreen.tsx", "src/components/now/use-now-tasks.ts", "src/components/goals/GoalPage.tsx"].every((f) => !/\b15\b/.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "").match(/.*(?:try|tried).*/gi)?.join("\n") ?? "")));
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("enrolled: ui:suite runs this", pkg.scripts["ui:suite"].includes("tsx scripts/goal-try-check.ts") && pkg.scripts["goals:try:check"] === "tsx scripts/goal-try-check.ts");
}

(async () => {
  await rules();
  await server();
  words();
  console.log(`\ngoal-try-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
