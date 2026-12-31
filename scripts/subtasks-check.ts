/**
 * Steps (subtasks, migration life_subtasks): the pay rule (subtasks.ts stepPayOf), the price with a step share
 * (life-grade priceTask's K), the tick set, the board's rows, the components rendered, the wiring of the tick and
 * the drawer's editor, and the migration (new tables only). No task gets steps at capture.
 *
 * No database, no clock, no model: the server's part runs the real cores on scripts/_today-db.ts, in memory.
 *
 *   npx tsx scripts/subtasks-check.ts
 *
 * scripts/_no-model.ts comes first: the board's modules reach the roadmap's, and no check may reach a model.
 */
import "./_no-model";
import { insert, resetTodayDb, todayDb } from "./_today-db";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STEPS_MAX, cleanStepTitle, isPartPaid, nextTicks, paidByStepsOf, paidShareOf, partPaidRefusal, restShareOf, stepPayOf, stepsAllowed, stepsLine, wholeTickReceipt } from "../src/lib/subtasks";
import { removeSubtaskCore } from "../src/lib/subtasks-server";
import { checkTasksOf } from "../src/lib/mobile-api";
import { completeInstanceCore, loadTodayBoard, loadWorkBoardData, rescheduleCore, clarifyInboxCore, skipCore, stepTickCore, undoCompletionCore } from "../src/lib/tasks";
import { invalidateAll } from "../src/lib/cache";
import { dateColumn, addDays, type DayKey } from "../src/lib/life-day";
import { priceTask, stepShareOf } from "../src/lib/life-grade";
import { buildBoard, partDone, planCompletion, type BoardData, type BoardRow } from "../src/lib/today-board";
import type { PriceInput } from "../src/lib/life-types";
import { fixtureBoardData } from "../src/app/dev/style/today/fixtures";
import { StepsList } from "../src/components/today/StepsList";
import { StepsEditor } from "../src/components/today/StepsEditor";
import { TaskDrawer } from "../src/components/today/TaskDrawer";
import { closeItemsOf } from "../src/components/today/board-ui";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else {
    failed++;
    console.log(`  ✗ ${name}${detail ? `  — ${detail}` : ""}`);
  }
}
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");

// ── The pay rule ──────────────────────────────────────────────────────────
{
  check("rule: nothing ticked pays nothing", stepPayOf({ compulsory: false, done: 0, total: 3 }).kind === "none");
  const part = stepPayOf({ compulsory: false, done: 2, total: 5 });
  check("rule: a task pays the share of its steps ticked (partial XP)", part.kind === "pay" && part.steps.done === 2 && part.steps.total === 5);
  check("rule: a must pays nothing for a part", stepPayOf({ compulsory: true, done: 4, total: 5 }).kind === "none");
  const mustAll = stepPayOf({ compulsory: true, done: 5, total: 5 });
  check("rule: a must pays in full once every step is done", mustAll.kind === "pay" && mustAll.steps.done === 5);
  check("rule: counts are clamped (more ticked than steps reads as all)", (() => { const p = stepPayOf({ compulsory: false, done: 9, total: 3 }); return p.kind === "pay" && p.steps.done === 3; })());
  check("rule: no steps pays nothing through steps", stepPayOf({ compulsory: false, done: 0, total: 0 }).kind === "none");
  check("words: '2 of 5 steps', '1 of 1 step'", stepsLine(2, 5) === "2 of 5 steps" && stepsLine(1, 1) === "1 of 1 step");
}

// ── The price: K is the share on a full completion ─────────────────────────
{
  const base: PriceInput = { band: "STANDARD", bandOverride: 0, machineMinutes: 30, estMinutes: 30, timing: "ON_TIME", recurring: false, streakDays: 0, repeatN: 1, introBefore: 0, mode: "FULL" };
  const full = priceTask(base, { rawBefore: 0 }, "DUTY");
  const two5 = priceTask({ ...base, steps: { done: 2, total: 5 } }, { rawBefore: 0 }, "DUTY");
  const all = priceTask({ ...base, steps: { done: 5, total: 5 } }, { rawBefore: 0 }, "DUTY");
  const k = (r: typeof full) => r.factors.find((f) => f.key === "K");
  check("price: 2 of 5 steps pays K 0.4 of the full price", k(two5)?.value === 0.4 && Math.abs(two5.raw - Math.round(full.raw * 0.4 * 10) / 10) <= 0.1, `${two5.raw} vs ${full.raw}`);
  check("price: the receipt names the share ('2 of 5 steps') and carries it (steps)", k(two5)?.label === "2 of 5 steps" && two5.steps?.done === 2 && two5.steps?.total === 5);
  check("price: every step done pays the full price, K 1", all.raw === full.raw && k(all)?.value === 1 && k(all)?.label === "full" && all.steps?.done === 5);
  check("price: no steps leaves the receipt exactly as before (no steps key)", JSON.stringify(full) === JSON.stringify(priceTask({ ...base, steps: null }, { rawBefore: 0 }, "DUTY")) && !("steps" in full));
  const mvv = priceTask({ ...base, mode: "MVV", steps: { done: 1, total: 4 } }, { rawBefore: 0 }, "DUTY");
  check("price: a minimum completion ignores steps (its own K 0.3)", k(mvv)?.value === 0.3 && !("steps" in mvv));
  check("price: a share never pays more than the full price", two5.raw <= full.raw && all.raw <= full.raw);
  check("price: a bad share is no share", stepShareOf({ done: 3, total: 2 }) === null && stepShareOf({ done: 1, total: 0 }) === null && stepShareOf({ done: 0.5, total: 2 }) === null && stepShareOf({ done: 1, total: 51 }) === null);
  check("price: the knee applies to a share as to any raw", priceTask({ ...base, steps: { done: 2, total: 5 } }, { rawBefore: 150 }, "DUTY").xp < two5.xp);
}

// ── The plan and the stored receipt ─────────────────────────────────────────
{
  const data = fixtureBoardData();
  const t = data.templates.find((x) => x.id === "groceries")!;
  const plan = planCompletion({ template: t, day: data.today, today: data.today, slot: 0, ledger: data.ledger.today, streakDays: 0, steps: { done: 1, total: 2 } });
  check("plan: planCompletion passes the share to the price (K 0.5)", plan.receipt.factors.find((f) => f.key === "K")?.value === 0.5 && plan.status === "DONE");
  check("receipt: a step-paid receipt is told apart (paidByStepsOf); a whole tick's is not", paidByStepsOf(plan.receipt)?.done === 1 && paidByStepsOf(planCompletion({ template: t, day: data.today, today: data.today, slot: 0, ledger: data.ledger.today, streakDays: 0 }).receipt) === null && paidByStepsOf(null) === null);
}

// ── Ticks, titles, who can have steps ───────────────────────────────────────
{
  const ids = ["a", "b", "c"];
  check("ticks: one on", [...nextTicks(ids, new Set(["a"]), { stepId: "b", done: true })].sort().join() === "a,b");
  check("ticks: one off", [...nextTicks(ids, new Set(["a", "b"]), { stepId: "a", done: false })].join() === "b");
  check("ticks: all on (the row's tick, the drawer's Done)", nextTicks(ids, new Set(), { stepId: null, done: true }).size === 3);
  check("ticks: a removed step's tick no longer counts", [...nextTicks(["a"], new Set(["a", "gone"]), { stepId: "a", done: true })].join() === "a");
  check("titles: trimmed and folded; empty is none; capped", cleanStepTitle("  buy   milk ") === "buy milk" && cleanStepTitle("   ") === null && (cleanStepTitle("x".repeat(200))?.length ?? 0) === 80 && cleanStepTitle(3) === null);
  check("who: tasks and habits, never goals, idea drafts or study tasks", stepsAllowed({ kind: "TASK", autoMetric: null }) && stepsAllowed({ kind: "HABIT", autoMetric: null }) && !stepsAllowed({ kind: "GOAL", autoMetric: null }) && !stepsAllowed({ kind: "IDEA_DRAFT", autoMetric: null }) && !stepsAllowed({ kind: "HABIT", autoMetric: "REVIEWS" }));
  check("cap: twelve steps at most", STEPS_MAX === 12);
}

// ── The board ───────────────────────────────────────────────────────────────
{
  const data = fixtureBoardData();
  const rowOf = (d: BoardData, id: string): BoardRow | undefined => {
    const b = buildBoard(d);
    return [...b.must, ...b.todayRows, ...b.anytime, ...b.yesterdayRows].find((r) => r.template.id === id && r.day === d.today);
  };
  check("board: no steps until some are added (no data.subtasks, no row.steps)", data.subtasks === undefined && (rowOf(data, "groceries")?.steps ?? null) === null);
  const withSteps: BoardData = { ...data, subtasks: { groceries: { items: [{ id: "s1", title: "Milk", ord: 0 }, { id: "s2", title: "Bread", ord: 1 }], done: ["s1"] } } };
  const r = rowOf(withSteps, "groceries");
  check("board: today's row carries its steps and today's ticks", r?.steps?.items.length === 2 && r.steps.done.join() === "s1" && r.steps.partial === false && r.steps.checklist === false);
}

// ── Components ──────────────────────────────────────────────────────────────
{
  const steps = { items: [{ id: "s1", title: "Milk", ord: 0 }, { id: "s2", title: "Bread", ord: 1 }], done: ["s1"], partial: true, checklist: false };
  const list = renderToStaticMarkup(createElement(StepsList, { steps, compulsory: false, paidXp: 4.5, busy: false, onStep: () => {} }));
  check("list: a checkbox per step, ticked as today", (list.match(/type="checkbox"/g) ?? []).length === 2 && (list.match(/checked=""/g) ?? []).length === 1 && list.includes("Milk") && list.includes("Bread"));
  check("list: says the share and what it paid so far", list.includes("1 of 2 steps") && list.includes("paid 5 XP so far") && list.includes("Each step you tick pays its share"));
  const sending = renderToStaticMarkup(createElement(StepsList, { steps, compulsory: false, paidXp: null, busy: false, writing: { s1: false, s2: true }, onStep: () => {} }));
  check(
    "list: a step on its way shows what it was just set to, counts so, says it is busy and is never greyed out",
    /aria-busy="true"><input type="checkbox" class="t-step-box"\/>/.test(sending) && /aria-busy="true"><input type="checkbox" class="t-step-box" checked=""\/>/.test(sending) && sending.includes("1 of 2 steps") && !sending.includes("disabled")
  );
  const must = renderToStaticMarkup(createElement(StepsList, { steps: { ...steps, partial: false }, compulsory: true, paidXp: null, busy: false, onStep: () => {} }));
  check("list: a must says it pays only when every step is done", must.includes("A must pays only when every step is done."));
  const none = { add: async () => ({ ok: false as const, error: "x" }), rename: async () => ({ ok: false as const, error: "x" }), remove: async () => ({ ok: false as const, error: "x" }) };
  const ed = renderToStaticMarkup(createElement(StepsEditor, { templateId: "t", items: [], compulsory: false, save: none }));
  check("editor: an empty list invites the first step (Add a step)", ed.includes("Break it into steps") && ed.includes('placeholder="Add a step"'));
  const ed2 = renderToStaticMarkup(createElement(StepsEditor, { templateId: "t", items: steps.items, compulsory: false, save: none }));
  check("editor: each step can be renamed and removed", (ed2.match(/aria-label="Step \d"/g) ?? []).length === 2 && (ed2.match(/aria-label="Remove step/g) ?? []).length === 2);
}

// ── Wiring ──────────────────────────────────────────────────────────────────
{
  const tasks = read("src/lib/tasks.ts");
  const core = /export async function stepTickCore[\s\S]*?\n\}\n\nasync function stepTickOnce[\s\S]*?\n\}\n/.exec(tasks)?.[0] ?? "";
  check("server: a re-price takes the completions' lock and the freshness guard, in one transaction", /lifeLockOp\(userId\)/.test(core) && /freshnessGuardOp\(userId, day, read\.kneeRows/.test(core) && /prisma\.\$transaction\(ops\)/.test(core));
  check("server: the row that stood is undone exactly (undoEventInput) before the new one is written", /if \(live\) \{\s*ops\.push\(\s*activityOp\(\s*userId,\s*undoEventInput\(/.test(core) && /attempt: undoCount \+ \(live \? 1 : 0\)/.test(core));
  check("server: priced against the day without the row it replaces (ledgerWithout)", /const ledger = live \? ledgerWithout\(read\.ledger, live\) : read\.ledger;/.test(core));
  check("server: the rule is stepPayOf with the template's compulsory flag", /stepPayOf\(\{ compulsory: t\.compulsory, done: after\.size, total: ids\.length, before: paidBefore \}\)/.test(core));
  check("server: a task paid by a whole tick keeps it; its steps are a checklist", /const wholeTick = !!inst && isDoneStatus\(inst\.status\) && !liveSteps;/.test(core));
  check("server: an undo of a step-paid tick clears that day's ticks", /if \(paidByStepsOf\(ev\.receipt\)\) \{\s*ops\.push\(prisma\.taskSubtaskTick\.deleteMany/.test(tasks));
  check("server: the board loads steps in its own wave, fail soft", /loadSubtasks\(userId, day\)/.test(tasks) && /isMissingSubtaskTable/.test(read("src/lib/subtasks-server.ts")));
  const creates = ["src/lib/tasks.ts", "src/app/actions/capture.ts", "src/lib/capture-parse.ts"].filter((f) => /taskSubtask\.create/.test(read(f)));
  check("capture: no task is made with steps (only the drawer's add creates one)", creates.length === 0 && /prisma\.taskSubtask\.create\(/.test(read("src/lib/subtasks-server.ts")), creates.join(","));
  const editor = read("src/components/today/StepsEditor.tsx");
  check(
    "editor: a write that never answers is said there and keeps what was typed (cleared only on success)",
    /const res = await reach\(call\);\s*if \(!res\.ok\) setError\(res\.error\);/.test(editor) && (editor.match(/setDraft\(""\)/g) ?? []).length === 1 && /runIt\(\(\) => save\.add\(templateId, title\), \(\) => setDraft\(""\)\)/.test(editor)
  );
  const drawer = read("src/components/today/TaskDrawer.tsx");
  check("drawer: the step editor shows only inside Edit", /\{editing && stepsAllowed\(t\) && row\.lane !== "yesterday" && \(\s*<StepsEditor/.test(drawer));
  const board = read("src/components/today/TodayBoard.tsx");
  // Re-pinned for P23: the row's own tick goes through tickRow (a proof row's minutes or timer; every other row exactly
  // complete(row, { minutes })), and a proof row never ticks through its steps: it is paid by its whole tick.
  // Re-pinned for P24: nor does a reading task (row.pages), and the tick carries the drawer's pages (null on every other
  // row, so complete(row, { minutes, pages }) is the old tick for them).
  check(
    "board: a row with steps ticks through them (every step), its steps one by one; a proof row (P23) or a reading task (P24) never through its steps",
    /onTick=\{\(from\) => \(viaSteps\(row\) \? tickSteps\(row, null, true, from\) : tickRow\(row, minutes, from\)\)\}/.test(board) &&
      /onStep=\{\(stepId, done, from\) => tickSteps\(row, stepId, done, from\)\}/.test(board) &&
      /const viaSteps = \(row: BoardRow\) => !!row\.steps && !row\.steps\.checklist && row\.state === "open" && !row\.proof && !row\.pages;/.test(board) &&
      /    complete\(row, \{ minutes, pages \}, from\);\n  \}/.test(board.replace(/\r\n/g, "\n"))
  );
  check(
    "board: the tapped steps are drawn from stepWrites until the answer, then taken over by the refreshed board, or go back on a failure",
    /setStepWrites\(unsettledSteps\)/.test(board) && /if \(kept\) steps\[s\] = \{ done, settled: true \};\s*else delete steps\[s\];/.test(board) && /\(\) => answered\(false\)/.test(board) && /tickBusy=\{!!wholeSteps\[row\.template\.id\]\}/.test(board)
  );
  const sql = read("prisma/migrations/20261210000000_life_subtasks/migration.sql").replace(/--.*$/gm, "");
  check("migration: two new tables only, no ALTER, DROP or foreign key", (sql.match(/CREATE TABLE/g) ?? []).length === 2 && !/\b(ALTER|DROP|REFERENCES)\b/.test(sql));
}

// ── A one-off over several days: the share left to pay ─────────────────────
{
  const at = (done: number, total: number, before: number) => { const s = restShareOf({ done, total, before }); return s ? `${s.done}/${s.total}` : "none"; };
  check("rest: 2 of 3 paid yesterday leaves 1 of 3", at(3, 3, 2 / 3) === "1/3" && at(2, 3, 2 / 3) === "none" && at(1, 3, 2 / 3) === "none");
  check("rest: a step added since: part way pays whole steps only, the end pays all that is left", at(3, 4, 2 / 3) === "none" && at(4, 4, 2 / 3) === "1/3" && at(2, 2, 2 / 3) === "1/3");
  let over = "";
  for (let a = 1; a <= STEPS_MAX; a++)
    for (let x = 1; x < a; x++)
      for (let b = 1; b <= STEPS_MAX; b++)
        for (let y = 1; y <= b; y++) {
          const s = restShareOf({ done: y, total: b, before: x / a });
          const sum = x / a + (s ? s.done / s.total : 0);
          if (sum > Math.max(x / a, y / b) + 1e-5) over ||= `${x}/${a} then ${y}/${b}: ${sum}`;
          if (y === b && (!s || sum < 0.97 || s.total > 50)) over ||= `${x}/${a} then all of ${b}: ${sum}`;
        }
  check("rest: over any two days a task never pays more than its price, and the last step always closes it", over === "", over);
  check("rest: with nothing paid before, the rule is exactly as it was", stepPayOf({ compulsory: false, done: 2, total: 5, before: 0 }).kind === "pay" && JSON.stringify(stepPayOf({ compulsory: false, done: 2, total: 5, before: 0 })) === JSON.stringify(stepPayOf({ compulsory: false, done: 2, total: 5 })));
  const row = (id: string, steps: unknown, source = "TASK", dedupeKey: string | null = null) => ({ id, source, dedupeKey, receipt: steps ? { steps } : null });
  check("rest: an undone row paid nothing", Math.abs(paidShareOf([row("a", { done: 1, total: 3 }), row("b", { done: 2, total: 3 }), row("u", null, "UNDO", "undo:a")]) - 2 / 3) < 1e-9);
  check("part: a one-off's last share still closes it; a habit is part done until every step is", !isPartPaid({ recurring: false, completed: true }, { done: 1, total: 3 }) && isPartPaid({ recurring: false, completed: false }, { done: 1, total: 3 }) && isPartPaid({ recurring: true, completed: false }, { done: 1, total: 3 }) && !isPartPaid({ recurring: true, completed: false }, { done: 3, total: 3 }));
}

// ── The real cores, in memory ───────────────────────────────────────────────
const U = "u1";
/** 13:00 in Sydney on D1, and on the days after. Before momentum's launch, so a price holds no chain and no luck. */
const D1 = "2026-10-05" as DayKey;
const D2 = addDays(D1, 1);
const D3 = addDays(D1, 2);
const noon = (day: DayKey, min = 0) => new Date(Date.parse(`${day}T02:00:00.000Z`) + min * 60_000);

function seed(over: Record<string, unknown> = {}, steps = ["s1", "s2", "s3"]): void {
  resetTodayDb();
  invalidateAll();
  insert("taskTemplate", {
    id: "t", userId: U, title: "Move house", normTitle: "move house", kind: "TASK", inbox: false, recurrence: null, startDay: dateColumn(addDays(D1, -9)),
    dueDay: dateColumn(D1), dueKind: "PLANNED", planDay: null, horizon: null, parentId: null, krMetric: null, krTarget: null, krUnit: null, compulsory: false,
    compulsoryOnRest: false, pendingChange: null, intrinsic: false, mvv: null, mvvMinutes: null, autoMetric: null, autoTarget: null, track: "DUTY", category: "HOME",
    band: "STANDARD", lexicalBand: "STANDARD", aiBand: null, bandOverride: 0, bandOverrideAt: null, estMinutes: 30, machineMinutes: 30, composition: {}, gradeSource: "LEXICAL",
    gradeConfidence: null, gradeBasis: null, gradeModel: null, gradePromptVersion: null, gradeAttempts: 0, gradeFrozenAt: null, note: null, completedAt: null, archivedAt: null,
    createdAt: noon(addDays(D1, -9)), sortOrder: 0, goalMp: null, closedScore: null, captureKey: null, boardId: null, deferUntil: null, rawText: null, ...over,
  });
  steps.forEach((id, ord) => insert("taskSubtask", { id, userId: U, templateId: "t", title: id, ord }));
}
const tpl = () => todayDb.taskTemplate[0];
const r2 = (n: number) => Math.round(n * 100) / 100;
/** What the ledger holds for the task: every TASK row and the UNDO rows that negate them. */
const paidRaw = (day?: DayKey) => r2(todayDb.activityEvent.filter((e) => !day || (e.day as Date).getTime() === dateColumn(day).getTime()).reduce((s, e) => s + ((e.rawXp as number | null) ?? 0), 0));
const tick = async (stepId: string | null, done: boolean, now: Date) => {
  const r = await stepTickCore(U, "t", { stepId, done }, now);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
/** The task on the board of `day`: where it is, its row, and Planned later's line. */
const boardOf = async (day: DayKey) => {
  invalidateAll();
  const b = buildBoard(await loadTodayBoard(U, day, noon(day, 30)));
  const lane = (["must", "todayRows", "yesterdayRows", "anytime"] as const).filter((k) => b[k].some((r) => r.template.id === "t"));
  const row = [...b.must, ...b.todayRows, ...b.anytime].find((r) => r.template.id === "t") ?? null;
  return { b, lanes: lane.join(","), row, later: b.laterRows.map((l) => l.label).join(",") };
};
/** The whole price of the task, ticked at once on D1. */
const wholePrice = async (over: Record<string, unknown> = {}) => {
  seed(over);
  await tick(null, true, noon(D1));
  return paidRaw();
};

const drawer = (row: BoardRow) => {
  const nothing = () => {};
  return renderToStaticMarkup(
    createElement(TaskDrawer, {
      row, now: noon(D2).getTime(), today: D2, minutes: null, onMinutes: nothing, projection: row.projection, minimumProjection: null, busy: false, working: null, noMonth: true,
      onDone: nothing, onMinimum: nothing, onSkip: nothing, onTomorrow: nothing, onAgain: nothing, onRename: nothing, onArchive: nothing, onOverride: nothing, onResize: nothing, onDefer: nothing,
    })
  );
};

async function serverChecks(): Promise<void> {
  // today-1: a one-off's steps stay ticked, and its days together pay its price once.
  const whole = await wholePrice();
  seed();
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D1, 1));
  const part = paidRaw();
  const night = await boardOf(D1);
  const next = await boardOf(D2);
  check("one-off: ticked steps are still ticked the next day, on the board the server sends", next.row?.steps?.done.join() === "s1,s2" && next.row.state === "open" && next.row.dueLabel === "from yesterday" && night.row?.steps?.partial === true, JSON.stringify(next.row?.steps));
  check("one-off: the next day's price is only what is left (1 of 3 steps)", Math.abs((next.row?.projection.raw ?? 0) - whole / 3) < 0.06 && !!next.row && partDone(next.row), `${next.row?.projection.raw} of ${whole}`);
  const last = await tick("s3", true, noon(D2));
  const after = await boardOf(D2);
  check("one-off: the last step on another day closes it, paying the rest: the days add up to one price", last.full && last.done.length === 3 && tpl().completedAt instanceof Date && Math.abs(part + paidRaw(D2) - whole) < 0.11 && Math.abs(paidRaw() - whole) < 0.11, `${part} + ${paidRaw(D2)} for ${whole}`);
  check("one-off: the board then shows it done, with nothing left of it", after.row?.state === "done" && after.row.steps?.partial === false && after.row.steps.done.length === 3);
  const undone = await undoCompletionCore(U, last.instanceId!, noon(D2, 2));
  const back = await boardOf(D2);
  check("one-off: its Undo takes back that day's step and pay only", undone.ok && paidRaw() === part && tpl().completedAt === null && back.row?.steps?.done.join() === "s1,s2" && back.row.state === "open");

  // A step of an earlier day can be unticked; what that day paid stands and is never paid again.
  const off = await tick("s1", false, noon(D2, 3));
  const kept = paidRaw();
  await tick("s1", true, noon(D2, 4));
  check("one-off: an earlier day's step unticks, and ticking it again pays nothing twice", off.done.join() === "s2" && kept === part && paidRaw() === part && todayDb.taskSubtaskTick.length === 2);
  await tick(null, true, noon(D2, 5));
  check("one-off: its own tick finishes the rest for the rest of the price", tpl().completedAt instanceof Date && Math.abs(paidRaw() - whole) < 0.11, `${paidRaw()} for ${whole}`);

  // Three days, a must, and a whole tick from elsewhere (the phone, the capture line).
  seed();
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D2));
  const third = await completeInstanceCore(U, "t", { day: "today", now: noon(D3) });
  check("one-off: a whole tick on a later day pays only what the steps left (three days, one price)", third.ok && !third.value.duplicate && Math.abs(paidRaw() - whole) < 0.16 && tpl().completedAt instanceof Date, `${paidRaw()} for ${whole}`);
  const mustWhole = await wholePrice({ compulsory: true });
  seed({ compulsory: true });
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D1, 1));
  const mustNext = await tick("s3", true, noon(D2));
  check("one-off: a must keeps its ticks too, and still pays only once, whole, at the end", mustNext.full && paidRaw() === mustWhole && paidRaw(D1) === 0);
  seed();
  await tick("s1", true, noon(D1));
  const phone = await completeInstanceCore(U, "t", { day: "today", now: noon(D1, 5) });
  const again = await completeInstanceCore(U, "t", { day: "today", now: noon(D1, 6) });
  check("one-off: a whole tick on the same day finishes a part-ticked task (the phone's tick), and a second one is a duplicate", phone.ok && !phone.value.duplicate && tpl().completedAt instanceof Date && paidRaw() === whole && again.ok && again.value.duplicate);

  // A whole tick stays one: its steps are a checklist, whichever day paid the first part.
  seed();
  await tick("s1", true, noon(D1));
  const wholeD2 = await completeInstanceCore(U, "t", { day: "today", now: noon(D2) });
  const closedRow = (await boardOf(D2)).row;
  const stood = () => tpl().completedAt instanceof Date && paidRaw() === whole;
  const lateOn = await tick("s2", true, noon(D2, 1));
  const onStood = stood();
  const lateOff = await tick("s1", false, noon(D2, 2));
  check("whole: after an earlier day's step, a whole tick is never re-priced or reopened by a step ticked or unticked later", wholeD2.ok && onStood && stood() && lateOn.delta === 0 && lateOff.delta === 0 && lateOff.done.join() === "s2", `${lateOn.delta}, ${paidRaw()} for ${whole}`);
  check("whole: the board reads its steps as a checklist, and its receipt still says the share it paid", closedRow?.state === "done" && closedRow.steps?.checklist === true && wholeD2.ok && wholeD2.value.receipt.steps?.done === 2 && wholeD2.value.receipt.steps.total === 3 && paidByStepsOf(wholeD2.value.receipt) === null);
  check("whole: what it paid still counts toward the price (paidShareOf), and a tick with no part before keeps its receipt as it was", wholeD2.ok && Math.abs(paidShareOf([{ id: "a", source: "TASK", dedupeKey: null, receipt: wholeD2.value.receipt }]) - 2 / 3) < 1e-9 && (() => { const r = { ...wholeD2.value.receipt, steps: undefined }; return wholeTickReceipt(r) === r; })());
  const wholeUndo = wholeD2.ok && (await undoCompletionCore(U, wholeD2.value.instanceId, noon(D2, 3)));
  check("whole: its Undo takes back only what it paid, leaves the ticks alone and opens the task again", !!wholeUndo && wholeUndo.ok && paidRaw() === paidRaw(D1) && tpl().completedAt === null && todayDb.taskSubtaskTick.length === 1);
  seed();
  await tick("s1", true, noon(D2));
  const recorded = await completeInstanceCore(U, "t", { day: "yesterday", now: noon(D2, 1) });
  const afterRecord = await tick("s2", true, noon(D2, 2));
  check("whole: one recorded for yesterday, after a part today, stands too", recorded.ok && !recorded.value.duplicate && stood() && afterRecord.delta === 0, `${paidRaw()} for ${whole}`);

  // Its minimum is off once its steps paid a part of it, on any day.
  const min = { mvv: "one box", mvvMinutes: 5 };
  const phoneRow = async (day: DayKey) => {
    invalidateAll();
    const data = await loadTodayBoard(U, day, noon(day, 30));
    return checkTasksOf(buildBoard(data), data).tasks.find((x) => x.templateId === "t") ?? null;
  };
  seed(min);
  const offered = await phoneRow(D1);
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D1, 1));
  const partRaw = paidRaw();
  const minNow = await completeInstanceCore(U, "t", { day: "today", mvv: true, now: noon(D1, 2) });
  const minNext = await completeInstanceCore(U, "t", { day: "today", mvv: true, now: noon(D2) });
  const minBack = await completeInstanceCore(U, "t", { day: "yesterday", mvv: true, now: noon(D2, 1) });
  check("minimum: refused in the board's words once its steps paid a part, that day, the next and for yesterday, and nothing is paid",
    [minNow, minNext, minBack].every((r) => !r.ok && r.error === partPaidRefusal("Move house")) && paidRaw() === partRaw && tpl().completedAt === null && read("src/components/today/TodayBoard.tsx").includes(partPaidRefusal("${title}")), JSON.stringify([minNow, minNext, minBack].map((r) => (r.ok ? r.value.status : r.error))));
  check("minimum: the phone's row leaves it out then, and offers it before", offered?.mvv === "one box" && (await phoneRow(D1))?.mvv === null && (await phoneRow(D2))?.mvv === null);
  seed(min);
  const minWhole = await completeInstanceCore(U, "t", { day: "today", mvv: true, now: noon(D1) });
  check("minimum: with no part paid it is done as before", minWhole.ok && minWhole.value.status === "DONE_MVV" && tpl().completedAt instanceof Date);

  // Every step removed after they paid a part: the price shown is what the tick pays.
  seed(min);
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D1, 1));
  for (const id of ["s1", "s2", "s3"]) await removeSubtaskCore(U, id);
  const bare = (await boardOf(D2)).row;
  const barePhone = await phoneRow(D2);
  const barePaid = await completeInstanceCore(U, "t", { day: "today", now: noon(D2) });
  check("removed: with every step gone, the row still shows only the rest, draws no steps, and its tick pays exactly that",
    !!bare && !bare.steps && barePaid.ok && bare.projection.raw === barePaid.value.receipt.raw && barePhone?.xpHint === bare.projection.xp && Math.abs(paidRaw() - whole) < 0.11, `${bare?.projection.raw} shown, ${barePaid.ok ? barePaid.value.receipt.raw : barePaid.error} paid`);
  check("removed: nor is its minimum offered then, on the board or the phone", !!bare && partDone(bare) && barePhone?.mvv === null);

  // A habit's steps still start again each day.
  seed({ kind: "HABIT", recurrence: "DAILY", dueDay: null, dueKind: null });
  await tick("s1", true, noon(D1));
  const habit = await boardOf(D2);
  const hab = await tick("s2", true, noon(D2));
  check("habit: its steps start again the next day, and that day pays its own share", habit.row?.steps?.done.length === 0 && habit.row.steps.before === undefined && hab.done.join() === "s2" && hab.receipt?.steps?.done === 1 && hab.receipt.steps.total === 3);

  // today-5: a part-ticked habit is never offered the skip the server refuses.
  const live = await boardOf(D2);
  const untouched = { ...live.row!, steps: { ...live.row!.steps!, partial: false, done: [] } };
  const offers = (r: BoardRow) => closeItemsOf({ must: [], todayRows: [r], today: D2, live: true }).length;
  check("habit: a part-ticked one offers no skip in its drawer (it says why) nor in Close the day; an untouched one does",
    !drawer(live.row!).includes(">Skip today") && !drawer(live.row!).includes(">Defer") && drawer(live.row!).includes("untick its steps first") && offers(live.row!) === 0 &&
      drawer(untouched).includes(">Skip today") && drawer(untouched).includes(">Defer") && !drawer(untouched).includes("untick its steps first") && offers(untouched) === 1);
  const skipped = await skipCore(U, "t", noon(D2, 1));
  check("habit: the server's refusal to skip a part-ticked one says how", !skipped.ok && skipped.error.includes("untick its steps"));

  // A work tab's one-off keeps its steps from day to day too.
  seed({ boardId: "w1" });
  await tick("s1", true, noon(D1));
  await tick("s2", true, noon(D1, 1));
  invalidateAll();
  const work = buildBoard(await loadWorkBoardData(U, "w1", D2, noon(D2)));
  const wrow = [...work.must, ...work.todayRows, ...work.anytime][0];
  await tick("s3", true, noon(D2));
  check("work: a one-off's steps stay ticked the next day, and the last one closes it, with no pay", wrow?.steps?.done.join() === "s1,s2" && tpl().completedAt instanceof Date && todayDb.activityEvent.length === 0);

  // today-2: 'Tomorrow' on a part-ticked one-off.
  for (const [name, over] of [["planned", {}], ["undated", { dueDay: null, dueKind: null }], ["deadline", { dueDay: dateColumn(D2), dueKind: "DEADLINE" }]] as const) {
    seed(over);
    await tick("s1", true, noon(D1));
    const moved = await rescheduleCore(U, "t", "tomorrow", noon(D1, 1));
    const now = await boardOf(D1);
    const then = await boardOf(D2);
    check(`tomorrow: a part-ticked ${name} one-off leaves today and comes back with its steps ticked`, moved.ok && now.lanes === "" && now.later.startsWith("tomorrow") && now.b.planned === 0 && then.lanes === "todayRows" && then.row?.steps?.done.join() === "s1", `${now.lanes} | ${now.later} | ${then.lanes}`);
  }
  seed({ dueDay: null, dueKind: null });
  await tick("s1", true, noon(D1));
  check("part: a part-ticked undated task stays in Anytime, not filed as done", (await boardOf(D1)).lanes === "anytime");
  seed({ dueDay: dateColumn(D1), dueKind: "DEADLINE" });
  await tick("s1", true, noon(D1));
  const lateDay = await boardOf(D2);
  check("part: a deadline part-ticked on its day is late the next day, never shown done in Record yesterday", lateDay.lanes === "todayRows" && lateDay.row?.late === true && !lateDay.row.recordYesterday, lateDay.lanes);

  seed({ dueDay: dateColumn(D1), dueKind: "DEADLINE" });
  const lanesBefore = (await boardOf(D2)).lanes;
  await tick("s1", true, noon(D2));
  const partToday = (await boardOf(D2)).lanes;
  check("part: yesterday's deadline part-ticked today is no longer offered in Record yesterday", lanesBefore.includes("yesterday") && !partToday.includes("yesterday") && partToday !== "", `${lanesBefore} | ${partToday}`);

  // today-4: 'Move to today' on a deadline days away.
  const far = addDays(D1, 6);
  seed({ dueDay: dateColumn(far), dueKind: "DEADLINE", planDay: dateColumn(D2) }, []);
  const before = await boardOf(D1);
  const toToday = await rescheduleCore(U, "t", D1, noon(D1));
  const there = await boardOf(D1);
  const carried = await boardOf(D2);
  check("today: a deadline six days away, moved to today, is on today's list, its own day unchanged", toToday.ok && before.lanes === "" && there.lanes === "todayRows" && there.row?.dueLabel === "by Sun" && !there.row.late && carried.lanes === "todayRows" && (tpl().dueDay as Date).getTime() === dateColumn(far).getTime(), `${before.lanes} → ${there.lanes} ${there.row?.dueLabel}`);
  seed({ dueDay: dateColumn(addDays(D1, -1)), dueKind: "DEADLINE", planDay: dateColumn(D2) }, []);
  await rescheduleCore(U, "t", D1, noon(D1));
  check("today: a near or late deadline moved to today still needs no planned day", tpl().planDay === null);
  seed({ dueDay: dateColumn(far), dueKind: "DEADLINE", inbox: true }, []);
  await clarifyInboxCore(U, "t", "today", null, noon(D1));
  check("inbox: 'Today' on a far deadline puts it on today's list", (await boardOf(D1)).lanes === "todayRows");
  seed({ dueDay: dateColumn(far), dueKind: "DEADLINE" }, []);
  check("today: a far deadline nobody moved stays in Anytime", (await boardOf(D1)).lanes === "anytime");
}

void serverChecks()
  .catch((err: unknown) => check("server: the cores ran", false, err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .then(() => {
    console.log(`\nsubtasks-check: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
