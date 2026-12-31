/**
 * The main goal in the day, end to end on a real Postgres. LOCAL ONLY: it refuses any database but the throwaway copy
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
  const notes: string[] = [];
  const mine = { userId: U, OR: ids.map((id) => ({ captureKey: { startsWith: `gl:${id}:` } })) };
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
    eq("…the page knows", await S.loadGoalDay(U, await view()), { practised: 30, session: { minutes: 15, recurrence: "DAILY" }, practice: addDays(today, 1), test: addDays(today, 1), testOwed: false, today });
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
    await S.afterGoalTick(U, t);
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
    eq("passed again", (await S.passMilestone(U, goal.id, "0.0")) !== null, true);
    const once = await xpOf();
    await takeBack(new Date(Date.now() + 11 * 60_000));
    eq("…taken back too late to undo: open again, its XP stays", [await states(), await names(), once > 0, (await xpOf()) === once], ["now,later", ["0-0:p", "0-0:t"], true, true]);
    eq("…and passed once more it is only marked, not ticked", await S.passMilestone(U, goal.id, "0.0"), null);
    await P.markMilestoneCore(U, goal.id, "0.0", "passed");
    await S.syncGoalDay(U, { restore: true });
    eq("…so nothing is paid a second time", [await states(), (await xpOf()) === once], ["done,now", true]);
    await takeBack();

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
  } finally {
    const made = (await prisma.taskTemplate.findMany({ where: mine, select: { id: true } })).map((x) => x.id);
    await prisma.activityEvent.deleteMany({ where: { userId: U, templateId: { in: made } } });
    await prisma.taskDecision.deleteMany({ where: { userId: U, templateId: { in: made } } });
    await prisma.taskInstance.deleteMany({ where: { templateId: { in: made } } });
    await prisma.taskTemplate.deleteMany({ where: { id: { in: [...made, ...notes] } } });
    await prisma.goalPlan.deleteMany({ where: { id: { in: ids } } });
    if (was) await S.setMainGoalCore(U, was.id, true);
    await prisma.$disconnect();
  }
  console.log(bad ? `\n${bad} failed` : "\nall ok");
  process.exit(bad ? 1 : 0);
}
void main();
