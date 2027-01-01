/**
 * A lighter day, and what was left over after days away: what each keeps and moves (components/now/now-lighter.ts), and the
 * one write under both with its one Undo (src/lib/sort-day-server.ts), over tables held in memory. No database.
 * Run from the repo root:
 *
 *   npx tsx scripts/sort-day-check.ts
 */
import "./_no-model";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { AWAY_BACK_DAYS } from "../src/lib/days";
import { MIN_PRACTICE } from "../src/lib/goal-day";
import { addDays, dateColumn, dayStartOf, todayKey, type DayKey } from "../src/lib/life-day";
import { DROPPED_DAYS, LEFT_KEPT, LEFT_PER_DAY, LEFT_SHOWN, LIGHT_FROM, LIGHT_KEEP, SORT_MAX, hasOwner } from "../src/lib/lighter";
import { DROP_ONE_OFFS, SORT_DAY_OVER, SORT_TOO_MANY, SORT_TWICE, cleanSortInput, cleanUndoInput, loadDropped, sortDayCore, undoSortDayCore, type SortDayInput, type SortDayOutcome, type UndoSortInput } from "../src/lib/sort-day-server";
import { unskipCore } from "../src/lib/tasks";
import type { BoardRow } from "../src/lib/today-board";
import { LIGHT, LIGHT_ASKS, LIGHT_NO, canLighten, droppedLine, keepNote, leftDaysOf, leftLead, leftPlanOf, leftSaid, leftTitle, leftoversOf, lightAsks, lightMay, lightUnasked, lighterBack, lighterOf, lighterSaid, lighterTitle, spreadDays, type LightThree } from "../src/components/now/now-lighter";
import { HARD_CHECK, HARD_DAY, NOTHING_PUT, afterTomorrow, parsePut, putText, skipped, tomorrowLine, tomorrowWay, type DueWork, type NowItem } from "../src/components/now/now-model";

let passed = 0;
let failed = 0;
const j = (x: unknown) => JSON.stringify(x);
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : `\n     ${typeof got === "string" ? got : j(got)}`}`);
}
const same = (name: string, got: unknown, want: unknown) => check(name, j(got) === j(want), `got ${j(got)}\n     want ${j(want)}`);

const USER = "u1";
const NOW = new Date("2026-12-31T22:00:00Z");
const TODAY = todayKey(NOW);
const back = (n: number): DayKey => addDays(TODAY, -n);

// ── §1 What a lighter day keeps ───────────────────────────────────────────
type T = { id: string; min?: number; must?: boolean; habit?: string; due?: DayKey | null; deadline?: boolean; goal?: "p" | "t"; category?: string; done?: number; carried?: DayKey | null; lane?: BoardRow["lane"]; intrinsic?: boolean; key?: string; held?: boolean; side?: boolean; late?: boolean };
const row = (t: T): BoardRow => {
  const due = t.habit ? null : (t.due ?? TODAY);
  return {
    key: t.id,
    day: TODAY,
    template: { id: t.id, title: t.id, kind: t.habit ? "HABIT" : "TASK", compulsory: !!t.must, recurrence: t.habit ?? null, dueDay: due, dueKind: t.habit ? null : t.deadline ? "DEADLINE" : "PLANNED", planDay: null, completedAt: null, archivedAt: null, autoMetric: null, inbox: false, intrinsic: !!t.intrinsic, category: t.category ?? "GENERAL", captureKey: t.key ?? (t.goal ? `gl:cm0goal000000000000000001:1-2:${t.goal}` : null), mvv: t.goal === "p" ? "5 min" : null },
    lane: t.lane ?? (t.must ? "must" : "today"),
    state: "open",
    late: t.late ?? (!!t.deadline && due !== null && due < TODAY),
    carriedFrom: t.carried ?? null,
    dueLabel: t.carried ? "from Mon" : null,
    estMinutes: t.min ?? 10,
    progress: t.done === undefined ? null : { done: t.done, target: 3, met: false, label: "" },
    heldToday: t.held,
    side: t.side,
    subtasks: [],
  } as unknown as BoardRow;
};
const item = (t: T): NowItem => ({ kind: "task", id: `t:${t.id}`, row: row(t), title: t.id, note: "", tone: null, minutes: t.min ?? 10 }) as unknown as NowItem;
const plain = (kind: "mood" | "weigh" | "cards"): NowItem => ({ kind, id: kind, title: kind, note: "", tone: null, minutes: 1, ...(kind === "cards" ? { n: 12 } : {}) }) as unknown as NowItem;
const job = (id: string, dueAt: string, allDay = false): DueWork => ({ id, title: id, dueAt, allDay, boardName: "Acme", customer: null }) as never;
const workItem = (w: DueWork): NowItem => ({ kind: "work", id: `w:${w.id}`, work: w, title: w.title, note: "", tone: null, minutes: 10 }) as unknown as NowItem;
const LOCKED = { state: "locked" as const, need: 2, done: 0 };
const kept = (list: NowItem[], chest: Parameters<typeof lighterOf>[2] = LOCKED, three: LightThree = []) => lighterOf(list, TODAY, chest, three).keep.map((i) => i.id);

const p = item({ id: "p", goal: "p", min: 20 });
const a = item({ id: "a", min: 30 });
const b = item({ id: "b", min: 5 });
const h = item({ id: "h", habit: "DAILY", min: 8 });
const gym = item({ id: "gym", habit: "DAILY", category: "EXERCISE", min: 2 });
const day = [plain("mood"), plain("weigh"), plain("cards"), a, p, h, b, gym];
const light = lighterOf(day, TODAY, LOCKED);
same("the goal's practice stays, small, with the shortest that closes another of the three", [light.keep.map((i) => i.id), light.small], [["t:p", "t:gym"], "t:p"]);
same("the rest goes, in its order, the cards and the weigh-in with it; the check-up is in neither", light.rest.map((i) => i.id), ["weigh", "cards", "t:a", "t:h", "t:b"]);
same("one already closed isn't asked for again", kept(day, { ...LOCKED, done: 1 }, [{ slot: "PLAN", done: true, quest: { kind: "IDEA" } as never }]), ["t:gym"]);
same("with no chest to read one stays, and with a chest earned none has to", [kept(day, null), kept(day, { ...LOCKED, state: "ready" }), kept(day, { ...LOCKED, state: "opened" })], [["t:p"], [], []]);
same("a walk shorter than the day's ten minutes closes nothing, so it isn't picked for that", kept([a, b, gym, p], LOCKED, [{ slot: "BODY", done: false, quest: { kind: "MOVE", minutes: 10 } as never }]), ["t:b", "t:p"]);
const year = (id: string, goal: string, min: number): NowItem => { const i = item({ id, min }) as unknown as { row: { template: { captureKey: string } } }; i.row.template.captureKey = `yg:${goal}:3:1`; return i as unknown as NowItem; };
same("a side goal's step closes no more than a task does, the year's main goal's step closes the plan", [
  lighterOf([a, year("side", "side1", 20), gym], TODAY, { ...LOCKED, need: 1 }, [{ slot: "PLAN", done: false, quest: { kind: "REVIEW" } as never }, { slot: "TASK", done: true, quest: { kind: "IDEA" } as never }], "main1").keep.map((i) => i.id)[0],
  lighterOf([a, year("main", "main1", 20), gym], TODAY, { ...LOCKED, need: 1 }, [{ slot: "PLAN", done: false, quest: { kind: "REVIEW" } as never }, { slot: "TASK", done: true, quest: { kind: "IDEA" } as never }], "main1").keep.map((i) => i.id)[0],
], ["t:gym", "t:main"]);
const must = item({ id: "must", must: true, deadline: true });
const due = item({ id: "due", deadline: true });
const late = item({ id: "late", deadline: true, due: back(2) });
const at = workItem(job("at", "2027-01-01T03:00:00Z"));
const any = workItem(job("any", "2027-01-01T03:00:00Z", true));
same("what can't wait stays too: a must, what is due today, a job with its time", kept([late, must, due, at, any, a]), ["t:must", "t:due", "w:at"]);
same("a job never counts as one of the two", kept([at, a, b]), ["w:at", "t:a", "t:b"]);
const weekly = (done: number) => kept([item({ id: "week", habit: "TARGET:3/W", min: 40, done }), item({ id: "short", habit: "DAILY", min: 5 })], { ...LOCKED, need: 1 });
same("a habit that would miss its week without today goes before a shorter one, and only then", [weekly(0), weekly(1)], [["t:week"], ["t:short"]]);
same("a test, cards and something for any day are never picked", kept([item({ id: "test", goal: "t", min: 1 }), plain("cards"), item({ id: "anytime", lane: "anytime", min: 1 })]), []);
same("with less than two to take off it isn't offered", [canLighten(lighterOf([a, b], TODAY, LOCKED)), canLighten(lighterOf([a, b, h], TODAY, LOCKED)), canLighten(lighterOf([a, b, h, p], TODAY, LOCKED)), LIGHT_FROM, LIGHT_KEEP], [false, false, true, 2, 2]);
same("its question", [0, 1, 2, 3].map(lighterTitle), ["Leave the rest for tomorrow?", "Keep one thing for today?", "Keep two things for today?", "Keep these 3 for today?"]);
same("its line, and what is said of each that stays", [lighterSaid(2), lighterSaid(0), keepNote(p, TODAY, "t:p"), keepNote(must, TODAY, null), keepNote(at, TODAY, null)], ["A lighter day. 2 left", "A lighter day. The rest can wait", `${MIN_PRACTICE} min of it is enough`, "Must, 10 min, due today", "Acme, 2:00 pm"]);
check("what becomes of the rest is in the words of Tomorrow", tomorrowLine(light.rest, TODAY).length > 0, tomorrowLine(light.rest, TODAY));
check("nothing in them sounds like a debt", ![lighterTitle(2), lighterSaid(2), ...day.concat(late, due).map((i) => keepNote(i, TODAY, "t:p")), tomorrowLine(light.rest, TODAY), leftTitle(5), leftLead(3)].some((w) => /lost|miss|fail|late|overdue|behind|!/i.test(w)));

// The cookie.
const asks = [LIGHT_ASKS, HARD_CHECK].reduce(skipped, NOTHING_PUT);
same("its marks live in the day's cookie, and end with the day", [parsePut(putText(TODAY, asks), TODAY).skip, parsePut(putText(TODAY, [LIGHT, LIGHT_NO, "left"].reduce(skipped, NOTHING_PUT)), TODAY).skip, parsePut(putText(TODAY, asks), addDays(TODAY, 1)).skip], [[LIGHT_ASKS, HARD_CHECK], [LIGHT, LIGHT_NO, "left"], []]);
same("a check-up's question waits for an answer, over a reload; not twice, not without its check-up, not under something typed", [lightAsks(asks), lightAsks(skipped(asks, LIGHT)), lightAsks(skipped(asks, LIGHT_NO)), lightAsks(skipped(NOTHING_PUT, LIGHT_ASKS)), lightAsks(skipped(asks, HARD_DAY)), lightMay(NOTHING_PUT), lightMay(skipped(NOTHING_PUT, LIGHT_NO))], [true, false, false, false, false, true, false]);
same("a check-up taken back takes the question with it, and leaves a lighter day as it is", [lightUnasked([LIGHT_ASKS, LIGHT_NO].reduce(skipped, NOTHING_PUT)).skip, lightUnasked(skipped(asks, LIGHT)).skip.includes(LIGHT)], [[], true]);
const wasPut = { ...skipped(NOTHING_PUT, "weigh"), later: ["t:a"] };
const didPut = skipped(afterTomorrow(wasPut, light.rest, TODAY), LIGHT);
const undone = lighterBack(wasPut, didPut, skipped(didPut, HARD_CHECK));
same("its Undo gives the list back as it was, with what the day was marked with since, and doesn't ask again", [undone.later, [...undone.skip].sort(), lightMay(undone)], [["t:a"], [HARD_CHECK, LIGHT_NO, "weigh"].sort(), false]);

// ── §2 What was left over ─────────────────────────────────────────────────
const rows = {
  must: [row({ id: "tax", must: true, deadline: true, due: back(3) })],
  todayRows: [
    row({ id: "old", due: back(5), carried: back(5) }),
    row({ id: "bill", deadline: true, due: back(1) }),
    row({ id: "new", due: back(1), carried: back(1) }),
    row({ id: "fresh" }),
    row({ id: "habit", habit: "DAILY" }),
    row({ id: "goal", goal: "p", due: back(2), carried: back(2) }),
    row({ id: "road", key: "rm:abc:p1", due: back(2), carried: back(2) }),
    row({ id: "sidequest", side: true, carried: back(2) }),
    row({ id: "held", held: true, carried: back(2) }),
  ],
};
const jobs = [job("call", `${back(3)}T01:00:00Z`), job("now", "2027-01-01T01:00:00Z")];
const things = leftoversOf(rows, jobs, TODAY);
same("left over: one-offs and jobs of earlier days, what has its own day first, then the newest; no habit, no goal's own", things.map((t) => t.id), ["t:tax", "t:bill", "t:new", "t:old", "w:call"]);
same("a must and a job are never dropped, and nothing is offered that its own rules refuse", things.map((t) => t.can.join()), ["keep", "keep,move,drop", "keep,move,drop", "keep,move,drop", "keep,move"]);
const plan = leftPlanOf(things, {}, TODAY);
same("the first two are set to keep and the others to move, never to drop", [plan.rows.map((r) => r.pick), plan.kept, LEFT_KEPT], [["keep", "keep", "move", "move", "move"], 2, 2]);
same("the moved are spread out, two a day; a job goes to tomorrow", [plan.moves.map((m) => m.to), plan.work.length, spreadDays(5, TODAY), LEFT_PER_DAY], [[addDays(TODAY, 1), addDays(TODAY, 1)], 1, [1, 1, 2, 2, 3].map((n) => addDays(TODAY, n)), 2]);
const mine = leftPlanOf(things, { "t:tax": "drop", "t:bill": "drop", "t:new": "keep", "t:old": "move", "w:call": "drop" }, TODAY);
same("what was tapped counts, and what can't be isn't done", [mine.rows.map((r) => r.pick), mine.drops.map((r) => r.template.id), leftSaid(mine)], [["keep", "drop", "keep", "move", "move"], ["bill"], "2 kept, 2 moved, 1 dropped"]);
const many = Array.from({ length: LEFT_SHOWN + 3 }, (_, i) => row({ id: `m${i}`, due: back(1), carried: back(1) }));
const lots = leftPlanOf(leftoversOf({ must: [], todayRows: many }, [], TODAY), {}, TODAY);
same("past one screen of them the others stay where they are", [lots.rows.length, lots.more, lots.moves.length], [LEFT_SHOWN, 3, LEFT_SHOWN - LEFT_KEPT]);
same("its words", [leftLead(3), leftLead(AWAY_BACK_DAYS), leftLead(null), leftTitle(5), leftSaid({ kept: 3, moves: [], work: [], drops: [] })], ["You were away 3 days", "You were away 14 days or more", "Left over", "5 things are left over. What still matters?", "3 kept"]);
const gone = { total: 4, todayDone: false, missedBefore: [back(2), back(1)] } as never;
const welcomed = skipped(NOTHING_PUT, "welcome");
same("it waits over a reload once Welcome back is behind you; not before, not twice, not on a hard day", [leftDaysOf(gone, welcomed), leftDaysOf(gone, NOTHING_PUT), leftDaysOf(gone, skipped(welcomed, "left")), leftDaysOf(gone, skipped(welcomed, HARD_CHECK)), leftDaysOf({ ...(gone as object), todayDone: true } as never, welcomed), leftDaysOf(null, welcomed)], [2, null, null, null, null, null]);
same("a dropped one says when", [0, 1, 4].map((n) => droppedLine(back(n), TODAY).replace(/ (?:on )?\w{3} \d+ \w{3}$/, " D")), ["Dropped today", "Dropped yesterday", "Dropped D"]);
same("a goal's own task and a roadmap's belong to it; a captured one is the user's", [hasOwner("gl:x"), hasOwner("rm:x"), hasOwner("cap:1"), hasOwner(null)], [true, true, false, false]);

// ── §3 The one write, and its one Undo ────────────────────────────────────
type Row = Record<string, unknown>;
const t0 = new Date("2026-12-01T00:00:00Z");
const template = (id: string, o: Row = {}): Row => ({
  id, userId: USER, title: id, kind: "TASK", recurrence: null, compulsory: false, compulsoryOnRest: false, inbox: false, startDay: dateColumn(back(9)), dueDay: dateColumn(back(1)), dueKind: "PLANNED", planDay: null, deferUntil: null,
  completedAt: null, archivedAt: null, pendingChange: null, createdAt: t0, updatedAt: t0, captureKey: null, krMetric: null, boardId: null, mvv: null, ...o,
});
interface Db {
  taskTemplate: Row[];
  taskInstance: Row[];
  taskDecision: Row[];
  scheduledTask: Row[];
}
let db: Db = { taskTemplate: [], taskInstance: [], taskDecision: [], scheduledTask: [] };
/** Names of rows whose next write throws, as a lost connection does. */
let broken = new Set<string>();
const num = (v: unknown) => (v instanceof Date ? v.getTime() : v);
const fits = (r: Row, where: Row | undefined): boolean =>
  Object.entries(where ?? {}).every(([k, want]) => {
    if (want === undefined) return true;
    if (k === "template") return fits(db.taskTemplate.find((t) => t.id === r.templateId) ?? {}, want as Row);
    if (k === "templateId_day_slot") return fits(r, want as Row);
    const v = num(r[k] ?? null);
    if (want === null || typeof want !== "object" || want instanceof Date) return v === num(want);
    return Object.entries(want as Row).every(([op, x]) => {
      if (op === "in") return (x as unknown[]).includes(v);
      if (op === "not") return v !== num(x);
      if (op === "equals") return x === Prisma.AnyNull ? v === null : j(v) === j(x);
      const [l, m] = [v as number, num(x) as number];
      return op === "gt" ? l > m : op === "gte" ? l >= m : op === "lt" ? l < m : op === "lte" ? l <= m : false;
    });
  });
const put = (r: Row, data: Row) => {
  if (broken.has(String(r.id))) throw new Error("the connection went away");
  for (const [k, v] of Object.entries(data)) if (v !== undefined) r[k] = v === Prisma.DbNull ? null : v;
  r.updatedAt = NOW;
};
const table = (name: keyof Db) => {
  const all = (q: { where?: Row } = {}) => db[name].filter((r) => fits(r, q.where));
  const shaped = (r: Row) => ({ ...r, ...(name === "taskDecision" ? { template: db.taskTemplate.find((t) => t.id === r.templateId) } : {}) });
  const create = async ({ data }: { data: Row }) => {
    db[name].push({ id: `new${db[name].length}`, slot: 0, undoneAt: null, createdAt: NOW, updatedAt: NOW, ...data });
  };
  return {
    findMany: async (q: { where?: Row }) => all(q).map(shaped),
    findFirst: async (q: { where?: Row }) => all(q).map(shaped)[0] ?? null,
    findUnique: async (q: { where?: Row }) => all(q).map(shaped)[0] ?? null,
    count: async (q: { where?: Row }) => all(q).length,
    create,
    update: async (q: { where: Row; data: Row }) => put(all(q)[0], q.data),
    updateMany: async (q: { where: Row; data: Row }) => {
      const hit = all(q);
      for (const r of hit) put(r, q.data);
      return { count: hit.length };
    },
    upsert: async (q: { where: Row; create: Row; update: Row }) => {
      const [hit] = all(q);
      if (hit) put(hit, q.update);
      else await create({ data: q.create });
    },
  };
};
const stub = (name: string, value: unknown) => Object.defineProperty(prisma, name, { value, configurable: true });
for (const name of ["taskTemplate", "taskInstance", "taskDecision", "scheduledTask"] as const) stub(name, table(name));
stub("$executeRaw", async () => 1);
stub("$transaction", async (ops: Promise<unknown>[]) => Promise.all(ops));

const fresh = (): Db => ({
  taskTemplate: [
    template("plan1"),
    template("bill", { dueKind: "DEADLINE", planDay: null }),
    template("drop1"),
    template("drop2", { captureKey: "cap:7" }),
    template("habit1", { kind: "HABIT", recurrence: "DAILY", dueDay: null, dueKind: null }),
    template("habit2", { kind: "HABIT", recurrence: "DAILY", dueDay: null, dueKind: null }),
    template("must1", { compulsory: true, recurrence: "DAILY", dueDay: null, dueKind: null }),
    template("mustone", { compulsory: true }),
  ],
  taskInstance: [
    { id: "i0", userId: USER, templateId: "habit1", day: dateColumn(back(1)), slot: 0, status: "DONE", completedAt: t0, xpPaid: 5, minutes: 10, updatedAt: t0, createdAt: t0 },
    { id: "i1", userId: USER, templateId: "habit2", day: dateColumn(TODAY), slot: 0, status: "SKIPPED", completedAt: null, xpPaid: 0, minutes: null, updatedAt: t0, createdAt: t0 },
    { id: "i2", userId: USER, templateId: "habit1", day: dateColumn(back(2)), slot: 0, status: "SKIPPED", completedAt: null, xpPaid: 0, minutes: null, updatedAt: t0, createdAt: t0 },
  ],
  taskDecision: [],
  scheduledTask: [{ id: "cjob00000000000000000001", userId: USER, boardId: "cboard000000000000000001", board: { id: "cboard000000000000000001", userId: USER, name: "Acme", archivedAt: null, crmOn: true }, customer: null, customerId: null, title: "Call", dueAt: new Date(`${back(1)}T01:00:00Z`), allDay: true, remindSentAt: null, doneAt: null, archivedAt: null }],
});
const JOB = "cjob00000000000000000001";
const skips = (r: Row) => [r.templateId, r.day, r.status];
/** Every column that says something, and not when it was written. */
const state = () => j([db.taskTemplate.map((r) => ({ ...r, updatedAt: 0 })), db.taskInstance.filter((r) => r.status !== "UNDONE").map(skips), db.scheduledTask.map((r) => [r.id, r.dueAt, r.allDay, r.archivedAt])]);
const input: SortDayInput = { day: TODAY, moves: [{ id: "plan1", to: addDays(TODAY, 1) }, { id: "bill", to: addDays(TODAY, 2) }], skips: ["habit1", "habit2"], drops: ["drop1", "drop2"], work: [JOB] };
const undoOf = (v: SortDayOutcome): UndoSortInput => ({
  day: TODAY,
  moves: input.moves.filter((m) => v.moved.includes(m.id)).map((m) => ({ ...m, was: { dueDay: back(1), dueKind: m.id === "bill" ? "DEADLINE" : "PLANNED", planDay: null } })),
  skips: v.skipped,
  drops: v.dropped,
  work: v.work.map((w) => ({ ...w, dueAt: `${back(1)}T01:00:00.000Z`, allDay: true })),
});
const find = (id: string) => db.taskTemplate.find((t) => t.id === id)!;
const skippedToday = () => db.taskInstance.filter((i) => i.status === "SKIPPED" && num(i.day) === num(dateColumn(TODAY))).map((i) => i.templateId);

async function server() {
  db = fresh();
  const before = state();
  const first = await sortDayCore(USER, input, NOW);
  const v = first.ok ? first.value : null;
  same("one write does all four, each in its own way, and names what it did", v && [v.moved, v.skipped, v.dropped.map((d) => d.id), v.work.map((w) => w.id), v.failed], [["plan1", "bill"], ["habit1"], ["drop1", "drop2"], [JOB], []]);
  same("a one-off is planned for its day, a deadline keeps its own and waits", [find("plan1").dueDay, find("bill").dueDay, find("bill").planDay], [dateColumn(addDays(TODAY, 1)), dateColumn(back(1)), dateColumn(addDays(TODAY, 2))]);
  check("a dropped one leaves the list and keeps its row, with why", find("drop1").archivedAt !== null && db.taskDecision.length === 2 && db.taskDecision.every((d) => d.reasonTag === "NOT_NEEDED"), db.taskDecision);
  same("what was dropped can be found again for a week", [(await loadDropped(USER, TODAY)).map((d) => d.id).sort(), (await loadDropped(USER, addDays(TODAY, DROPPED_DAYS - 1))).length, (await loadDropped(USER, addDays(TODAY, DROPPED_DAYS))).length], [["drop1", "drop2"], 2, 0]);

  const mid = state();
  const again = await sortDayCore(USER, input, NOW);
  const w = again.ok ? again.value : null;
  same("sent twice, nothing changes, no second decision is written, and its Undo still reaches the first", [state() === mid, db.taskDecision.length, w?.dropped, w?.failed], [true, 2, v?.dropped, []]);

  const undo = await undoSortDayCore(USER, undoOf(v!), NOW);
  same("its Undo puts every row back exactly", [undo.ok && undo.value.failed, undo.ok && undo.value.back.length, state() === before], [[], 6, true]);
  same("...and leaves skipped what was skipped before it", skippedToday(), ["habit2"]);
  const twice = await undoSortDayCore(USER, undoOf(v!), NOW);
  same("an Undo sent twice says the same", [twice.ok && twice.value.failed, twice.ok && twice.value.back.length, state() === before], [[], 6, true]);
  same("nothing is found again once it is back", (await loadDropped(USER, TODAY)).length, 0);

  // What can't be, and what broke on the way.
  db = fresh();
  broken = new Set(["bill"]);
  const error = console.error;
  console.error = () => undefined;
  const part = await sortDayCore(USER, { ...input, skips: ["habit1", "must1"], drops: ["habit2", "mustone", "drop1", "nobody"] }, NOW);
  console.error = error;
  broken = new Set();
  const o = part.ok ? part.value : null;
  same("one that fails stops no other, and each says why", o && [o.moved, o.skipped, o.dropped.map((d) => d.id), o.failed.map((f) => f.id).sort()], [["plan1"], ["habit1"], ["drop1"], ["bill", "habit2", "must1", "mustone", "nobody"]]);
  same("a habit or a must is never dropped from a list", o?.failed.filter((f) => ["habit2", "mustone"].includes(f.id)).map((f) => f.error), [DROP_ONE_OFFS, DROP_ONE_OFFS]);
  const halfBack = await undoSortDayCore(USER, undoOf(o!), NOW);
  same("the Undo of half of it gives that half back", [halfBack.ok && halfBack.value.failed, state() === (() => { const is = db; db = fresh(); const s = state(); db = is; return s; })()], [[], true]);

  // Changed elsewhere in between: it stays as it is now.
  db = fresh();
  const other = await sortDayCore(USER, { ...input, skips: [], drops: [], work: [] }, NOW);
  find("plan1").dueDay = dateColumn(addDays(TODAY, 4));
  const stays = await undoSortDayCore(USER, undoOf(other.ok ? other.value : ({} as SortDayOutcome)), NOW);
  same("one that was changed since stays where it is, and is named", stays.ok && [stays.value.back, stays.value.failed.map((f) => f.id)], [["bill"], ["plan1"]]);

  // The wrong day, too many, twice the same.
  db = fresh();
  const untouched = state();
  const turned = new Date(dayStartOf(addDays(TODAY, 1)).getTime() + 1000);
  const errs = [await sortDayCore(USER, input, turned), await undoSortDayCore(USER, undoOf(v!), turned), await sortDayCore(USER, { ...input, skips: ["plan1"] }, NOW), await sortDayCore(USER, { ...input, moves: [], drops: [], work: [], skips: Array.from({ length: SORT_MAX + 1 }, (_, i) => `x${i}`) }, NOW)].map((r) => (r.ok ? "" : r.error));
  same("after the day has turned nothing of it is written; nor for a thing named twice, or for too many", [errs, state() === untouched], [[SORT_DAY_OVER, SORT_DAY_OVER, SORT_TWICE, SORT_TOO_MANY], true]);
  const past = await sortDayCore(USER, { ...input, moves: [{ id: "plan1", to: TODAY }], skips: [], drops: [], work: [] }, NOW);
  same("nothing is moved to today or before it", past.ok && past.value.failed.map((f) => f.id), ["plan1"]);

  // Another user's rows.
  db = fresh();
  const theirs = await sortDayCore("u2", input, NOW);
  same("someone else's rows are not found", [theirs.ok && theirs.value.failed.length, state() === untouched], [7, true]);

  // unskipCore alone.
  db = fresh();
  db.taskInstance.push({ id: "i3", userId: USER, templateId: "must1", day: dateColumn(TODAY), slot: 0, status: "DONE", completedAt: NOW, xpPaid: 9, minutes: 5 });
  for (const id of ["habit1", "habit2", "habit2", "must1"]) await unskipCore(USER, id, TODAY);
  same("unskip opens today's skipped one only: an earlier day's and a done one stay", db.taskInstance.map((i) => i.status), ["DONE", "UNDONE", "SKIPPED", "DONE"]);

  // What the browser sends is cleaned.
  const messy = { day: TODAY, moves: [{ id: "a", to: "tomorrow" }, { id: "b", to: addDays(TODAY, 1) }, null], skips: ["x", 4, ""], drops: "all", work: undefined };
  same("only ids and real days go through, and no day is no request", [cleanSortInput(messy), cleanSortInput({ moves: [] }), cleanUndoInput(null)], [{ day: TODAY, moves: [{ id: "b", to: addDays(TODAY, 1) }], skips: ["x"], drops: [], work: [] }, null, null]);
  check("every way the rest can go is one the write knows, or the cookie", day.concat(at, any, must).every((i) => ["move", "skip", "stay", "back", "leave"].includes(tomorrowWay(i, TODAY))));
}

void server()
  .catch((err) => check("the write's checks ran", false, err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .then(() => {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
