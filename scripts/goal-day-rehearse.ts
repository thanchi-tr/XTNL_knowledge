/**
 * The main goal in the day, end to end on a real Postgres: a planned goal, then one in the user's own steps from the form
 * to the day it is finished, what each milestone pays, and which goal is made the main one by itself. LOCAL ONLY: it refuses any database but the throwaway copy
 * "brain" in the rehearsal container, makes its own goal, and takes away what it made. No model.
 *
 *   npx tsx scripts/goal-day-rehearse.ts
 */
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";

let bad = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

/** What a step paid, without the object that came with it: which one it is depends on what the account already has. */
function bare(pay: { find?: unknown } | null | undefined) {
  if (!pay) return pay;
  const { find, ...rest } = pay;
  eq("pay: an object of the goal's own topic comes with it", typeof (find as { title?: unknown } | undefined)?.title, "string");
  return rest;
}

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (name !== "brain") throw new Error("not the throwaway database");
  const { getCurrentUserId } = await import("../src/lib/user");
  const S = await import("../src/lib/goal-day-server");
  const P = await import("../src/lib/goal-plan-server");
  const T = await import("../src/lib/tasks");
  const X = await import("../src/lib/task-decisions-server");
  const { addDays, todayKey, keyOfDateColumn } = await import("../src/lib/life-day");
  const { parseCapture } = await import("../src/lib/capture-parse");
  const W = await import("../src/lib/goal-words");
  const { MIN_PRACTICE } = await import("../src/lib/goal-day");
  const { goalLineage, loadPayFacts } = await import("../src/lib/goal-pay");
  const U = getCurrentUserId();
  const today = todayKey(new Date());
  const milestone = (n: string) => ({ name: n, topics: [], buildsOn: [], hours: 2, cards: 0, practice: { hours: 0.5, task: `Do ${n}.`, check: "It is clean." }, test: { task: `Show ${n}.`, pass: "Once" } });
  const stage = (n: string) => ({ name: n, hours: 4, teaches: ["x"], reaches: [], uses: [] });
  const size = { status: "OK", family: "BUILD", theme: "Practical skills", sizeHours: 8, lines: [] };
  const plan = { size, stages: [stage("One"), stage("Two")], ladders: [{ milestones: [milestone("A"), milestone("B")] }] };
  const was = await prisma.goalPlan.findFirst({ where: { userId: U, mainAt: { not: null } } });
  const goal = await prisma.goalPlan.create({ data: { userId: U, goal: "Rehearsal goal", hoursPerWeek: 7, phase: "READY", plan } });
  const other = await prisma.goalPlan.create({ data: { userId: U, goal: "Rehearsal other", hoursPerWeek: 7, phase: "READY", plan } });
  const ids = [goal.id, other.id];
  /** The ledger rows of a goal's pay, as "SOURCE amount key", and the moments kept for them. */
  const payRows = async (id: string) => (await prisma.activityEvent.findMany({ where: { userId: U, dedupeKey: { contains: `:goal.${id}.` } }, })).map((r) => `${r.source} ${r.source === "MP_MINT" ? r.qty : r.xp} ${r.dedupeKey!.split(":").pop()!.slice(`goal.${id}.`.length)}`).sort();
  const momentsOf = async (id: string) => (await prisma.celebrationEvent.findMany({ where: { userId: U, dedupeKey: { contains: id } }, orderBy: { createdAt: "asc" } })).map((c) => c.dedupeKey);
  /** What a milestone pays in this copy: its perks, and the MP left this month, count. */
  const pays = await loadPayFacts(U);
  if (!pays) throw new Error("momentum has not started here, so nothing is paid");
  const paid = { xp: pays.xp.LIFE_CHECKPOINT, mp: pays.mp.LIFE_CHECKPOINT, early: false };
  const lastPay = { xp: pays.xp.LIFE_MILESTONE, mp: pays.mp.LIFE_MILESTONE, early: false };
  const startedAt = new Date();
  const notes: string[] = [];
  const live = async (id = goal.id) =>
    (await prisma.taskTemplate.findMany({ where: { userId: U, captureKey: { startsWith: `gl:${id}:` }, archivedAt: null, completedAt: null }, orderBy: { captureKey: "asc" } })).map((t) => `${t.captureKey!.split(":").slice(2).join(":")} ${t.recurrence ? keyOfDateColumn(t.startDay) : keyOfDateColumn(t.dueDay!)}`);
  const idOf = async (tail: string) => (await prisma.taskTemplate.findFirstOrThrow({ where: { userId: U, captureKey: `gl:${goal.id}:${tail}` } })).id;
  const view = async () => {
    const r = await P.loadGoal(U, goal.id);
    if (r.state !== "ready") throw new Error(r.state);
    return r.goal;
  };
  const states = async () => (await view()).stages.flatMap((s) => s.milestones ?? []).map((m) => m.state).join();
  try {
    eq("made main: its practice is on Today from today", [await S.setMainGoalCore(U, goal.id, true), await live()], [{ ok: true, value: null }, [`0-0:p ${today}`]]);
    await S.syncGoalDay(U, { restore: true });
    eq("…run again, nothing doubles", await live(), [`0-0:p ${today}`]);
    await Promise.all([S.setMainGoalCore(U, other.id, true), S.setMainGoalCore(U, other.id, true)]);
    eq("another goal takes its place: one main goal, one practice", [(await live()).length, (await live(other.id)).length, await prisma.goalPlan.count({ where: { userId: U, mainAt: { not: null } } })], [0, 1, 1]);
    await S.setMainGoalCore(U, goal.id, true);
    eq("…and back: the same row returns", [await live(), (await live(other.id)).length], [[`0-0:p ${today}`], 0]);

    // The practice is half an hour: one tick with 30 minutes earns the test.
    const p = await idOf("0-0:p");
    const tick = await T.completeInstanceCore(U, p, { minutes: 30 });
    if (!tick.ok) throw new Error(tick.error);
    eq("a practice tick pays XP", tick.value.receipt !== null && Number((tick.value.receipt as { xp?: number }).xp ?? 1) > 0, true);
    await S.afterGoalTick(U, p);
    eq("the hours are in: the test comes tomorrow", await live(), [`0-0:p ${today}`, `0-0:t ${addDays(today, 1)}`]);
    eq("…the page knows", await S.loadGoalDay(U, await view()), { practised: 30, session: { minutes: 15, recurrence: "DAILY" }, practice: addDays(today, 1), test: addDays(today, 1), testOwed: false, pays: { xp: paid.xp, mp: paid.mp, after: 0 }, today });
    const back = await T.undoCompletionCore(U, tick.value.instanceId);
    if (!back.ok) throw new Error(back.error);
    await S.afterGoalTick(U, p);
    eq("the tick taken back: the test goes", await live(), [`0-0:p ${today}`]);
    const retick = await T.completeInstanceCore(U, p, { minutes: 30 });
    if (!retick.ok) throw new Error(retick.error);
    await S.afterGoalTick(U, p);
    eq("…and ticked again it is back", await live(), [`0-0:p ${today}`, `0-0:t ${addDays(today, 1)}`]);
    // "Not yet" on the opening screen is a move: the practice goes on, and doesn't pull the test back.
    const notYet = await T.rescheduleCore(U, await idOf("0-0:t"), addDays(today, 3));
    if (!notYet.ok) throw new Error(notYet.error);
    await S.afterGoalTick(U, p);
    eq("a test not passed yet keeps its new day after a practice tick", await live(), [`0-0:p ${today}`, `0-0:t ${addDays(today, 3)}`]);
    await T.archiveCore(U, p);
    await S.syncGoalDay(U, { restore: false });
    eq("a practice taken off by hand stays off after a tick", (await live()).length, 1);
    await S.setMainGoalCore(U, goal.id, true);
    eq("…and comes back when asked", (await live()).length, 2);

    const t = await idOf("0-0:t");
    const pass = await T.completeInstanceCore(U, t, {});
    if (!pass.ok) throw new Error(pass.error);
    const passedNow = await S.afterGoalTick(U, t);
    const paidRows = await payRows(goal.id);
    eq("pay: the half hour it asks for is in, so it is paid: one checkpoint, one mint", [bare(passedNow?.goal?.passed?.pay), paidRows], [paid, [`CHECKPOINT ${paid.xp} 0.0`, `MP_MINT ${paid.mp} 0.0`]]);
    eq("pay: …one moment for it, the goal's own, which says so", [passedNow?.celebrations.filter((c) => ["checkpoint", "milestone"].includes(c.kind)).length, passedNow && W.paidIn(passedNow.celebrations), await momentsOf(goal.id)], [1, W.payLine(paid), [`goal-step:${goal.id}:0.0`]]);
    eq("the test ticked: the milestone is passed, the next practice starts tomorrow", [await states(), await live()], ["done,now", [`0-1:p ${addDays(today, 1)}`]]);
    eq("the practice done today stays in what was done", (await T.loadTodayBoard(U, today)).templates.filter((x) => x.id === p).map((x) => [x.recurrence, x.completedAt !== null]), [[null, true]]);
    await P.markMilestoneCore(U, goal.id, "0.0", "undo");
    await S.syncGoalDay(U, { restore: true });
    eq("taken back on the page: the test stands again, tomorrow", [await states(), await live()], ["now,later", [`0-0:p ${today}`, `0-0:t ${addDays(today, 1)}`]]);
    await prisma.taskTemplate.update({ where: { id: t }, data: { completedAt: new Date() } });
    await S.afterGoalTick(U, t);
    const undo = await T.undoCompletionCore(U, pass.value.instanceId);
    if (!undo.ok) throw new Error(undo.error);
    await S.afterGoalTick(U, t);
    eq("undone: the milestone is open again with its practice and test", [await states(), (await live()).map((x) => x.split(" ")[0])], ["now,later", ["0-0:p", "0-0:t"]]);

    // "I passed the test" on the goal's page, then "Not done after all" (actions/goals.ts markMilestone, in its order).
    const names = async () => (await live()).map((x) => x.split(" ")[0]);
    const xpOf = async () => Math.round(((await prisma.activityEvent.aggregate({ where: { userId: U, templateId: t }, _sum: { xp: true } }))._sum.xp ?? 0) * 100) / 100;
    const takeBack = async (now = new Date()) => {
      const r = await P.markMilestoneCore(U, goal.id, "0.0", "undo");
      if (!r.ok) throw new Error(r.error);
      await S.untickTest(U, goal.id, "0.0", now);
      await S.syncGoalDay(U, { restore: true });
    };
    eq("nothing is paid for the test so far", await xpOf(), 0);
    eq("passed on the page: its test is ticked and pays", [(await S.passMilestone(U, goal.id, "0.0")) !== null, await states(), (await xpOf()) > 0], [true, "done,now", true]);
    await takeBack();
    eq("…taken back: no XP and no tick are left, and the test stands", [await states(), await names(), await xpOf(), await prisma.taskInstance.count({ where: { templateId: t, status: { startsWith: "DONE" } } })], ["now,later", ["0-0:p", "0-0:t"], 0, 0]);
    const passedAgain = await S.passMilestone(U, goal.id, "0.0");
    eq("passed again", passedAgain !== null, true);
    eq("pay: taken back and passed again, it is not paid twice, and what it paid was not taken", [passedAgain?.pay, await payRows(goal.id), (await S.loadGoalDay(U, await view())).pays?.xp], [null, paidRows, paid.xp]);
    const once = await xpOf();
    await takeBack(new Date(Date.now() + 11 * 60_000));
    eq("…taken back too late to undo: open again, its XP stays", [await states(), await names(), once > 0, (await xpOf()) === once], ["now,later", ["0-0:p", "0-0:t"], true, true]);
    eq("…and passed once more it is only marked, not ticked", await S.passMilestone(U, goal.id, "0.0"), null);
    await P.markMilestoneCore(U, goal.id, "0.0", "passed");
    await S.syncGoalDay(U, { restore: true });
    eq("…so nothing is paid a second time", [await states(), (await xpOf()) === once], ["done,now", true]);
    await takeBack();
    eq("pay: the page promises nothing for one that was paid", (await S.loadGoalDay(U, await view())).pays, null);

    // A page load runs the sync only for a test that is owed (today, now and the goal's page).
    const pageLoad = async () => {
      const owed = (await S.loadMainGoal(U))?.main?.testOwed ?? null;
      if (owed) await S.syncGoalDay(U, { restore: false });
      return owed;
    };
    await T.archiveCore(U, t);
    eq("a test archived by hand stays away through a page load", [await pageLoad(), await names(), await pageLoad(), await names()], [false, ["0-0:p"], false, ["0-0:p"]]);
    await S.syncGoalDay(U, { restore: true });
    eq("…and comes back when the goal is acted on", await names(), ["0-0:p", "0-0:t"]);
    const unpractise = await T.undoCompletionCore(U, retick.value.instanceId);
    if (!unpractise.ok) throw new Error(unpractise.error);
    await S.afterGoalTick(U, p);
    eq("the hours taken back: the sync takes the test off, and it is not owed", [await pageLoad(), await names()], [false, ["0-0:p"]]);

    // A practice put off is not said to be on Today.
    eq("the practice is on Today", (await S.loadGoalDay(U, await view())).practice, today);
    const put = await X.deferCore(U, p, { reason: "Rehearsal", until: new Date(Date.now() + 2 * 86_400_000).toISOString() });
    if (!put.ok) throw new Error(put.error);
    eq("deferred two days: it is not on Today, it comes on that day", [(await S.loadGoalDay(U, await view())).practice, (await S.loadMainGoal(U))?.main?.practice], [addDays(today, 2), addDays(today, 2)]);
    const unput = await X.undoDecisionCore(U, put.value.decisionId);
    if (!unput.ok) throw new Error(unput.error);
    eq("…the defer undone: on Today again", (await S.loadGoalDay(U, await view())).practice, today);

    // Earned again with no sync after it, as a review's last card does it.
    const third = await T.completeInstanceCore(U, p, { minutes: 30 });
    if (!third.ok) throw new Error(third.error);
    eq("a test the sync took off comes back on a page load", [await pageLoad(), await names(), await pageLoad()], [true, ["0-0:p", "0-0:t"], false]);

    // The Inbox sheet: a note reads as the Brain reads it, by the words as typed.
    for (const rawText of ["difference between npv and irr ?", "bonds fall when rates rise ?"]) {
      const line = await T.createTemplateCore(U, parseCapture(rawText, { today }), { rawText, captureSource: "quick" });
      notes.push(line.id);
      const sent = await T.clarifyInboxCore(U, line.id, "idea");
      if (!sent.ok) throw new Error(sent.error);
    }
    const listed = (await T.loadTodayBoard(U, today)).templates;
    eq("the board says which notes wait for an answer", notes.map((id) => listed.find((x) => x.id === id)?.needsAnswer ?? null), [true, null]);

    // The goal's own page.
    await P.markMilestoneCore(U, goal.id, "0.0", "passed");
    await S.syncGoalDay(U, { restore: true });
    eq("passed on the page: the same", (await live()).map((x) => x.split(" ")[0]), ["0-1:p"]);
    await P.markMilestoneCore(U, goal.id, "0.1", "known");
    await S.syncGoalDay(U, { restore: true });
    eq("the stage done: Today asks to plan the next one", (await live()).map((x) => x.split(" ")[0]), ["1-0:n"]);
    eq("…which planning ticks off, not a tap", (await T.completeInstanceCore(U, await idOf("1-0:n"), {})).ok, false);
    await prisma.goalPlan.update({ where: { id: goal.id }, data: { plan: { ...plan, ladders: [...plan.ladders, { milestones: [milestone("C")] }] } } });
    await S.syncGoalDay(U, { restore: false });
    eq("planned: its first practice", (await live()).map((x) => x.split(" ")[0]), ["1-0:p"]);
    await P.archiveGoalCore(U, goal.id, true);
    await S.syncGoalDay(U, { restore: false });
    eq("put away: nothing of it on Today, and it is not the main goal", [await live(), (await prisma.goalPlan.findUniqueOrThrow({ where: { id: goal.id } })).mainAt], [[], null]);
    eq("a goal put away can't be the main one", (await S.setMainGoalCore(U, goal.id, true)).ok, false);
    const free = await prisma.taskTemplate.findFirst({ where: { userId: U, captureKey: null, archivedAt: null } });
    if (free) await S.afterGoalTick(U, free.id);
    eq("any other task's tick touches nothing", (await live()).length, 0);

    // A goal in the user's own steps, from the form to the day it is finished.
    await prisma.goalPlan.updateMany({ where: { userId: U, mainAt: { not: null } }, data: { mainAt: null } });
    const form = { goal: `Rehearsal own ${Date.now()}`, steps: "Rehearse the start", practice: "Slowly", minutes: "10", often: "DAILY" };
    const own = await S.startOwnGoal(U, form);
    if (!own.ok) throw new Error(own.error);
    const oid = own.value.id;
    ids.push(oid);
    const taskOf = (tail: string) => prisma.taskTemplate.findFirstOrThrow({ where: { userId: U, captureKey: `gl:${oid}:${tail}` } });
    const mainNow = async () => (await S.loadMainGoal(U))?.main ?? null;
    eq("own steps: started, it is the main goal and its practice is on Today", [own.value.main, await live(oid)], [true, [`0-0:p ${today}`]]);
    const again = await S.startOwnGoal(U, form);
    eq("…sent twice, it is one goal with one practice", [again.ok && again.value.id, (await live(oid)).length], [oid, 1]);
    const op = await taskOf("0-0:p");
    eq("…practised as it was written, with a small version", [op.title, op.note, op.estMinutes, op.recurrence, op.mvv], ["Practise: Rehearse the start", "Slowly", 10, "DAILY", `${MIN_PRACTICE} minutes of it`]);
    const first = await mainNow();
    eq("…where it stands, on every page", [first?.standing, first?.own, first?.needed, first?.practised, first && W.placeWords(first), first && W.comesNext(first, 10)?.text], ["Step 1 of 2: Rehearse the start", { minutes: 10, recurrence: "DAILY" }, 100, 0, "Step 1 of 2", "10 min of practice is on your list today."]);
    // "Change the steps", from the form the goal's page fills in.
    const O = await import("../src/lib/goal-own");
    const ownForm = async () => {
      const r = await P.loadGoal(U, oid);
      const f = r.state === "ready" ? O.ownFormOf(r.goal) : null;
      if (!f) throw new Error("no form");
      return f;
    };
    const began = await ownForm();
    const says = async () => { const x = await taskOf("0-0:p"); return [x.id === op.id, x.title, x.note, x.estMinutes, x.recurrence]; };
    eq("change: the form says what the goal says", began, { ...form, steps: "Rehearse the start" });
    const tab = await Promise.all([S.changeOwnStepsCore(U, oid, { ...began, steps: "Rehearse a bit\nRehearse more", practice: "Loudly", minutes: "20", often: "EVERY:2" }, began), S.changeOwnStepsCore(U, oid, { ...began, minutes: "60" }, began)]);
    const afterTabs = await ownForm();
    eq("change: two tabs at once: one is saved, the other is told, and the task says what the goal says", [tab.filter((r) => r.ok).length, tab.flatMap((r) => (r.ok ? [] : [r.error])), (await says())[3], (await live(oid)).length], [1, [S.CHANGED_ELSEWHERE], Number(afterTabs.minutes), 1]);
    const renamed = { ...afterTabs, goal: `${form.goal} again`, steps: "Rehearse a bit\nRehearse more", practice: "Loudly", minutes: "20", often: "EVERY:2" };
    eq("change: renamed, with other steps: the same practice on Today, in the new words", [(await S.changeOwnStepsCore(U, oid, renamed, afterTabs)).ok, await says(), await live(oid), (await mainNow())?.goal, (await mainNow())?.standing], [true, [true, "Practise: Rehearse a bit", "Loudly", 20, "EVERY:2"], [`0-0:p ${today}`], renamed.goal, "Step 1 of 3: Rehearse a bit"]);
    await P.markMilestoneCore(U, oid, "0.0", "passed");
    await S.syncGoalDay(U, { restore: true });
    const later = await ownForm();
    eq("change: a done step keeps its name and mark", [(await S.changeOwnStepsCore(U, oid, { ...later, steps: "Rehearse something else" }, later)).ok, (await S.changeOwnStepsCore(U, oid, { ...later, steps: "Rehearse a bit\nRehearse slowly" }, later)).ok, (await live(oid)).map((x) => x.split(" ")[0]), (await taskOf("0-1:p")).title, (await taskOf("0-0:p")).title, (await mainNow())?.standing], [false, true, ["0-1:p"], "Practise: Rehearse slowly", "Practise: Rehearse a bit", "Step 2 of 3: Rehearse slowly"]);
    const spelled = async (last: string) => [(await S.changeOwnStepsCore(U, oid, { ...later, steps: `Rehearse a bit\n${last}` }, await ownForm())).ok, (await mainNow())?.standing];
    eq("change: a last step one word short of the goal has the goal after it; in the goal's own words it is the goal", [await spelled(form.goal), await spelled(later.goal.toUpperCase())], [[true, `Step 2 of 3: ${form.goal}`], [true, `Step 2 of 2: ${later.goal.toUpperCase()}`]]);
    // Back to how it began, for what follows.
    await P.markMilestoneCore(U, oid, "0.0", "undo");
    eq("change: … and back again", [(await S.changeOwnStepsCore(U, oid, began, await ownForm())).ok, await ownForm(), await says()], [true, began, [true, "Practise: Rehearse the start", "Slowly", 10, "DAILY"]]);
    // The second step's practice has not begun in what follows.
    await prisma.taskTemplate.deleteMany({ where: { userId: U, captureKey: `gl:${oid}:0-1:p` } });
    await S.syncGoalDay(U, { restore: true });
    eq("change: … with its one practice on Today", await live(oid), [`0-0:p ${today}`]);
    const small = await T.completeInstanceCore(U, op.id, { mvv: true });
    if (!small.ok) throw new Error(small.error);
    eq("…the small version counts five minutes, whatever it recorded", [small.value.status, (await S.afterGoalTick(U, op.id))?.goal?.practised], ["DONE_MVV", MIN_PRACTICE]);
    const unsmall = await T.undoCompletionCore(U, small.value.instanceId);
    if (!unsmall.ok) throw new Error(unsmall.error);
    await prisma.taskInstance.createMany({ data: Array.from({ length: 9 }, (_, i) => ({ userId: U, templateId: op.id, day: new Date(`${addDays(today, -i - 1)}T00:00:00Z`), status: "DONE", minutes: 10 })) });
    const tenth = await T.completeInstanceCore(U, op.id, {});
    if (!tenth.ok) throw new Error(tenth.error);
    const told = (await S.afterGoalTick(U, op.id))?.goal ?? null;
    eq("…after ten practices the test comes tomorrow", [told?.own, told?.practised, told?.testReady, told?.testDay, await live(oid)], [true, 100, true, addDays(today, 1), [`0-0:p ${today}`, `0-0:t ${addDays(today, 1)}`]]);
    const ot = await taskOf("0-0:t");
    const did = await T.completeInstanceCore(U, ot.id, {});
    if (!did.ok) throw new Error(did.error);
    const step = await S.afterGoalTick(U, ot.id);
    eq("pay: 100 minutes of 100: paid", [step?.goal?.passed?.pay?.xp, step?.goal?.passed?.pay?.early], [paid.xp, false]);
    eq("…ticked, the step is done and the next one's practice starts tomorrow", [step?.goal && W.passedWords(step.goal)?.title, step?.celebrations.slice(0, 1).map((c) => c.facts.title), await live(oid)], ["Step 1 of 2 done", ["Rehearse the start"], [`0-1:p ${addDays(today, 1)}`]]);
    // "I can do this now", before its hours are in: no test stands, so it is only marked (actions/goals.ts markMilestone).
    eq("…the last step done early, on the goal's page", [await S.passMilestone(U, oid, "0.1"), (await P.markMilestoneCore(U, oid, "0.1", "passed")).ok], [null, true]);
    const tooEarly = await S.passStep(U, oid, "0.1");
    eq("pay: passed with no practice: done, but no extra pay and no row for it", [tooEarly.pay, W.paidIn(tooEarly.celebrations), (await payRows(oid)).filter((r) => r.endsWith(" 0.1"))], [{ xp: 0, mp: 0, early: true }, "Passed early, so no extra pay.", []]);
    await S.syncGoalDay(U, { restore: true });
    const end = await mainNow();
    eq("…the goal is reached, and nothing of it is on Today", [end?.finished, end?.standing, end && W.passedCountWords(end), await live(oid)], [true, "Done", "2 of 2 steps done.", []]);

    // …taken back, practised and done again: the goal's last step pays as the goal, once, from two tabs at once.
    await P.markMilestoneCore(U, oid, "0.1", "undo");
    await S.goalStepMoments(U, oid, "0.1", false);
    await S.syncGoalDay(U, { restore: true });
    const lastPractice = (await taskOf("0-1:p")).id;
    await prisma.taskInstance.createMany({ data: Array.from({ length: 6 }, (_, i) => ({ userId: U, templateId: lastPractice, day: new Date(`${addDays(today, -i - 1)}T00:00:00Z`), status: "DONE", minutes: 10 })) });
    await P.markMilestoneCore(U, oid, "0.1", "passed");
    const ends = await Promise.all([S.passStep(U, oid, "0.1"), S.passStep(U, oid, "0.1")]);
    eq("pay: the last step pays as the goal, once", [ends.flatMap((e) => (e.pay ? [bare(e.pay)] : [])), (await payRows(oid)).filter((r) => r.endsWith(" 0.1"))], [[lastPay], [`MILESTONE ${lastPay.xp} 0.1`, `MP_MINT ${lastPay.mp} 0.1`]]);
    eq("pay: …no roadmap moment is kept for it", (await momentsOf(oid)).filter((k) => !k.startsWith("goal-step:")), []);
    await S.syncGoalDay(U, { restore: true });

    // The head start: a goal reached makes the next one of its topic ask for less and pay more, on the board and by the tick.
    const C = await import("../src/lib/collection-server");
    const TB = await import("../src/lib/today-board");
    const second = await S.startOwnGoal(U, { ...form, goal: "Rehearsal second", steps: "", minutes: "20", often: "DAILY" });
    if (!second.ok) throw new Error(second.error);
    const nid = second.value.id;
    ids.push(nid);
    const asks = async () => { const g = (await mainNow())!; return [g.needed, g.head?.why ?? null]; };
    const [whole] = (await asks()) as [number, unknown];
    for (const id of [oid, nid]) if (!(await C.setTopicCore(U, { of: "goal", id }, "language")).ok) throw new Error("topic");
    const [less, why] = (await asks()) as [number, string[] | null];
    const share = (await mainNow())!.head!.share;
    eq("head start: the next goal of the topic asks for a whole practice less, and says why", [less === whole - 20, share >= 0.04 && share <= 0.1, why?.includes(`you reached “${(await prisma.goalPlan.findUniqueOrThrow({ where: { id: oid } })).goal}”`)], [true, true, true]);
    const board = await T.loadTodayBoard(U, today);
    const nt = board.templates.find((t) => t.captureKey === `gl:${nid}:0-0:p`)!;
    eq("…the board prices it with it", [board.momentum?.heads?.[nid], TB.projectionMomentumOf(board, nt, board.ledger.today)?.heads?.[nid]], [share, share]);
    const nextTick = await T.completeInstanceCore(U, nt.id, {});
    if (!nextTick.ok) throw new Error(nextTick.error);
    const fs = (nextTick.value.receipt as unknown as { factors: { key: string; label: string; value: number }[] }).factors;
    eq("…and the tick pays it", fs.filter((x) => x.key === "S" && x.label.includes("Head start")).length, 1);
    eq("…the tick's own line counts to the same end as the page", [(await S.afterGoalTick(U, nt.id))?.goal?.needed, (await S.loadGoalDay(U, await P.loadGoal(U, nid).then((r) => (r.state === "ready" ? r.goal : Promise.reject(new Error(r.state)))))).practised], [less, 20]);
    // A run that was its practice carries its name, so it gives its own goal nothing.
    const { readCollectFacts } = await import("../src/lib/collect-server");
    const { invalidateAll } = await import("../src/lib/cache");
    const runs = await Promise.all([0, 1].map(() => prisma.exerciseSession.create({ data: { kind: "RUN", userId: U, day: new Date(`${today}T00:00:00Z`), durationMin: 30, distanceKm: 4 } })));
    const link = (workoutId: string | null) => prisma.taskInstance.update({ where: { id: nextTick.value.instanceId }, data: { workoutId } });
    await link(runs[0].id);
    invalidateAll();
    const ran = (await readCollectFacts(U, today))?.sessions.filter((x) => x.kind === "RUN") ?? [];
    await link(null);
    const was = (await prisma.taskTemplate.findUniqueOrThrow({ where: { id: nt.id } })).category;
    await prisma.taskTemplate.update({ where: { id: nt.id }, data: { category: "EXERCISE" } });
    invalidateAll();
    const unlinked = (await readCollectFacts(U, today))?.sessions.filter((x) => x.kind === "RUN") ?? [];
    await prisma.taskTemplate.update({ where: { id: nt.id }, data: { category: was } });
    await prisma.exerciseSession.deleteMany({ where: { id: { in: runs.map((r) => r.id) } } });
    invalidateAll();
    eq("…a run that was its practice is known as its own, another run is nobody's", [ran.find((x) => x.goal === nid)?.deeds, (ran.find((x) => !x.goal)?.deeds ?? 0) >= 3], [3, true]);
    eq("…and so is an unlinked run on a day its exercise was ticked", unlinked.find((x) => x.goal === nid)?.deeds, 6);
    const unnext = await T.undoCompletionCore(U, nextTick.value.instanceId);
    if (!unnext.ok) throw new Error(unnext.error);
    // Taken back, the reached goal gives nothing until it is done again.
    await P.markMilestoneCore(U, oid, "0.1", "undo");
    eq("…the reached goal taken back gives none", (await asks())[0], whole);
    await P.markMilestoneCore(U, oid, "0.1", "passed");
    eq("…and passed again, it does", (await asks())[0], less);
    await S.setMainGoalCore(U, nid, false);
    await S.setMainGoalCore(U, oid, true);

    // Which goal is the main one, by itself.
    const typed = await P.createGoalCore(U, { goal: "Rehearsal typed", level: "", hoursPerWeek: "5", weeks: "" });
    if (!typed.ok) throw new Error(typed.error);
    ids.push(typed.value.id);
    const planned = await prisma.goalPlan.create({ data: { userId: U, goal: "Rehearsal planned", hoursPerWeek: 7, phase: "CONFIRM", plan: { size: { ...size, sizeHours: 4 } } } });
    ids.push(planned.id);
    const mains = async () => (await prisma.goalPlan.findMany({ where: { userId: U, mainAt: { not: null } } })).map((r) => r.id);
    eq("a finished main goal gives its place to the next one confirmed", [(await P.confirmGoalCore(U, planned.id, "Rehearsal")).ok, await S.claimMainGoal(U, planned.id), await mains(), await live(planned.id)], [true, true, [planned.id], []]);
    await prisma.goalPlan.update({ where: { id: planned.id }, data: { phase: "READY", plan: { size, stages: [stage("One")], ladders: [{ milestones: [milestone("A")] }] } } });
    await S.syncGoalDay(U, { restore: false });
    eq("…and once its plan is made its practice is on Today", await live(planned.id), [`0-0:p ${today}`]);
    const beside = await S.startOwnGoal(U, { ...form, goal: "Rehearsal typed", steps: "", minutes: "20" }, typed.value.id);
    eq("a goal typed and never planned gets its own steps, and leaves the main goal where it is", [beside, await mains(), (await live(typed.value.id)).length, (await P.loadGoal(U, typed.value.id).then((r) => (r.state === "ready" ? [r.goal.phase, r.goal.hoursPerWeek] : r.state)))], [{ ok: true, value: { id: typed.value.id, main: false } }, [planned.id], 0, ["READY", null]]);
  } finally {
    const mine = { userId: U, OR: ids.map((id) => ({ captureKey: { startsWith: `gl:${id}:` } })) };
    const made = (await prisma.taskTemplate.findMany({ where: mine, select: { id: true } })).map((x) => x.id);
    await prisma.activityEvent.deleteMany({ where: { userId: U, templateId: { in: made } } });
    // The pay of these goals, its MP, and the levels it caused.
    await prisma.activityEvent.deleteMany({ where: { userId: U, source: "COLLECT", dedupeKey: { in: ids.map((id) => `topic:goal:${id}`) } } });
    const lineages = ids.map((id) => goalLineage(id, ""));
    await prisma.activityEvent.deleteMany({ where: { userId: U, OR: lineages.flatMap((l) => ["cp:", "ms:", "mp:LIFE_CHECKPOINT:", "mp:LIFE_MILESTONE:"].map((k) => ({ dedupeKey: { startsWith: `${k}${l}` } }))) } });
    await prisma.masteryLedgerEntry.deleteMany({ where: { userId: U, reason: { in: ["LIFE_CHECKPOINT", "LIFE_MILESTONE"] }, createdAt: { gte: startedAt } } });
    await prisma.celebrationEvent.deleteMany({ where: { userId: U, createdAt: { gte: startedAt } } });
    await prisma.taskDecision.deleteMany({ where: { userId: U, templateId: { in: made } } });
    await prisma.taskInstance.deleteMany({ where: { templateId: { in: made } } });
    await prisma.taskTemplate.deleteMany({ where: { id: { in: [...made, ...notes] } } });
    await prisma.celebrationEvent.deleteMany({ where: { userId: U, OR: ids.map((id) => ({ dedupeKey: { startsWith: `goal-step:${id}:` } })) } });
    await prisma.goalPlan.deleteMany({ where: { id: { in: ids } } });
    if (was) await S.setMainGoalCore(U, was.id, true);
    await prisma.$disconnect();
  }
  console.log(bad ? `\n${bad} failed` : "\nall ok");
  process.exit(bad ? 1 : 0);
}
void main();
