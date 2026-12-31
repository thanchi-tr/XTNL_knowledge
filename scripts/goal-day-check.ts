/**
 * The main goal in the day (2026-12-31, step 1 of the app vision): src/lib/goal-day.ts, goal-day-server.ts and where they
 * are used. Rules on a real recorded plan, then source pins. No database, no model.
 *
 *   npx tsx scripts/goal-day-check.ts     (end to end on the local copy: scripts/goal-day-rehearse.ts)
 */
process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
process.env.DIRECT_URL = process.env.DATABASE_URL;
import "./_no-model";
import { readFileSync } from "node:fs";
import * as D from "../src/lib/goal-day";
import { nextDayOf, takenOffBySync } from "../src/lib/goal-day-server";
import type { GoalTick, GoalView, MainGoal, MainGoalView, MilestoneView } from "../src/lib/goal-view";
import { goalViewOf, standingOf } from "../src/lib/goal-view";
import * as W from "../src/lib/goal-words";
import { honestyProblem } from "../src/lib/celebration-types";
import { draftToEvent } from "../src/lib/celebration-detect";
import { defaultSecondary } from "../src/components/celebrate/AscensionCurtain";
import { cleanCaptureKey } from "../src/lib/capture-parse";
import { sizeLexically } from "../src/lib/life-lexicon";
import { itemsOf } from "../src/components/now/now-model";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail.slice(0, 500)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

const ID = "cmy625o230000carsrlh9gcuh";
const m = (over: Partial<MilestoneView> = {}): MilestoneView =>
  ({ key: "0.1", name: "Hold a dead hang", hours: 15, practice: { hours: 9, task: "Hang.", check: "Shoulders low." }, test: { task: "Hang for 60 seconds.", pass: "60 seconds, once" }, added: 0, learned: 0, hasCards: false, state: "now", ...over }) as MilestoneView;
const g = (ms: MilestoneView[] = [m()], over: object = {}): GoalView =>
  ({ id: ID, goal: "Ten pull-ups", pace: 3, phase: "READY", archived: false, finished: false, nextStage: null, size: { family: "PERFORM", theme: "Sport and games" }, stages: [{ name: "One", state: "now", milestones: ms }], ...over }) as unknown as GoalView;
const KNOW = { size: { family: "KNOW", theme: "Humanities" }, pace: 5 };

// ── keys ──
const key = D.goalTaskKey(ID, "12.11", "p");
eq("a key reads back", D.goalTaskOf(key), { goalId: ID, milestone: "12.11", kind: "p" });
eq("…and is a capture key the store accepts", cleanCaptureKey(key), key);
check("no other key is a goal's", [null, undefined, "", "rm:ms-2:p0", "side:tag:x", "gl:x", `gl:${ID}:0-1:z`].every((k) => !D.isGoalTaskKey(k)));

// ── how long, how often ──
eq("a body rests: every other day, 9 hours over 5 weeks", D.sessionOf(g(), m()), { minutes: 30, recurrence: "EVERY:2" });
eq("anything else is daily", D.sessionOf(g([m()], KNOW), m()), { minutes: 25, recurrence: "DAILY" });
eq("a small practice still takes ten minutes", D.sessionOf(g([m()], KNOW), m({ practice: { hours: 1.5, task: "", check: "" } })).minutes, D.SESSION_MIN);
eq("a big one is never over an hour", D.sessionOf(g([m()], { ...KNOW, pace: 40 }), m()).minutes, D.SESSION_MAX);
eq("no hours a week given: the default pace", D.sessionOf(g([m()], { ...KNOW, pace: null }), m()).minutes, 25);

// ── what stands on Today ──
const kinds = (v: GoalView, min: number) => D.wantedOf(v, min).map((w) => w.kind).join();
eq("the practice from the start", kinds(g(), 0), "p");
eq("the hours in, no cards: the test joins it", kinds(g(), 540), "p,t");
eq("one minute short: not yet", kinds(g(), 539), "p");
eq("cards still to learn: not yet", kinds(g([m({ added: 10, learned: 9, hasCards: true })]), 600), "p");
eq("cards learned: the test", kinds(g([m({ added: 10, learned: 10, hasCards: true })]), 600), "p,t");
eq("the next stage waits to be planned: one task says so", D.wantedOf(g([m({ state: "done" })], { nextStage: 1, stages: [{ name: "One" }, { name: "Two", milestones: null }] }), 0).map((w) => [w.key, w.title, w.recurrence]), [[`gl:${ID}:1-0:n`, "Plan stage 2: Two", null]]);
for (const [why, over] of [["put away", { archived: true }], ["finished", { finished: true }], ["still being planned", { phase: "LADDER" }], ["being read", { phase: "SIZE", stages: [] }]] as const) eq(`a goal ${why} asks for nothing`, kinds(g([m()], over), 999), "");
const [p, t] = D.wantedOf(g(), 540);
eq("the practice in words", [p.title, p.note], ["Practise: Hold a dead hang", "Hang.\nRight when: Shoulders low."]);
eq("the test in words", [t.title, t.note], ["Pass the test: Hold a dead hang", "Hang for 60 seconds.\nPassed: 60 seconds, once"]);
eq("priced as what it is, not by the milestone's name", (["workout", "study", "practise a language", "practise a skill"] as const).map((s) => sizeLexically(s, { tagTrack: null, minutes: 30 } as never).category), ["EXERCISE", "STUDY", "STUDY", "CREATIVE"]);
eq("…body is a workout, knowledge is study", [p.sizeAs, p.track, D.wantedOf(g([m()], KNOW), 0)[0].sizeAs, D.wantedOf(g([m()], KNOW), 0)[0].track], ["workout", "BODY", "study", "CRAFT"]);

// ── the week it is ──
const weekly = "Three days a week. Week 6: 3 sets of 5. Week 7: 3 sets of 6. Week 8 to 9: 4 sets of 6.\nRight when: slow.";
const on = (day: string) => D.practiceNow(weekly, "2026-12-30", day);
eq("the first week", on("2026-12-30"), "Three days a week.\nWeek 6: 3 sets of 5.\nRight when: slow.");
eq("…until its seventh day", on("2027-01-05"), on("2026-12-30"));
eq("the second week", on("2027-01-06").split("\n")[1], "Week 7: 3 sets of 6.");
eq("a span of weeks, and after the last one", [on("2027-01-20").split("\n")[1], on("2027-06-01").split("\n")[1]], ["Week 8 to 9: 4 sets of 6.", "Week 8 to 9: 4 sets of 6."]);
const tail = "Hang. Week 1: 3 sets of 5. Week 2: 4 sets of 1.5 min. Progress only when all sets are clean. End with a stretch.";
eq("what follows the last week's sentence holds in every week", ["2026-12-30", "2027-01-06"].map((d) => D.practiceNow(tail, "2026-12-30", d)), ["Hang.\nWeek 1: 3 sets of 5.\nProgress only when all sets are clean. End with a stretch.", "Hang.\nWeek 2: 4 sets of 1.5 min.\nProgress only when all sets are clean. End with a stretch."]);
eq("the page's words for the day", ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-14"].map((d) => D.comesWords(d, "2026-12-30")), ["is on Today", "comes tomorrow", "comes on Friday", "comes on 14 January"]);
eq("any other note is whole", D.practiceNow("Swap chords.\nRight when: clean.", "2026-12-30", "2027-03-01"), "Swap chords.\nRight when: clean.");

// ── a week moves on when it was practised ──
const did = (day: string, days: number | undefined, recurrence: string | null = "EVERY:2", doneToday = false) => D.practiceNow(weekly, "2026-12-30", day, { days, recurrence, doneToday });
eq("three missed weeks stay on the first one, and say what moves it on", did("2027-01-20", 1).split("\n"), ["Three days a week.", "Week 6: 3 sets of 5.", "Right when: slow.", "You are on week 6. It moves on after 2 more sessions."]);
eq("…one short of it", did("2027-01-20", 2).split("\n").pop(), "You are on week 6. It moves on after 1 more session.");
eq("a kept schedule reads as the calendar does, every other day", ["2026-12-30", "2027-01-05", "2027-01-07", "2027-01-13"].map((d, i) => did(d, [0, 3, 4, 7][i])), ["2026-12-30", "2027-01-05", "2027-01-07", "2027-01-13"].map(on));
eq("…and daily", ["2027-01-05", "2027-01-06", "2027-01-13"].map((d, i) => did(d, [6, 7, 14][i], "DAILY")), ["2027-01-05", "2027-01-06", "2027-01-13"].map(on));
eq("one missed day a week costs nothing", [did("2027-01-06", 3), did("2027-01-13", 6), did("2027-01-06", 5, "DAILY")], [on("2027-01-06"), on("2027-01-13"), on("2027-01-06")]);
eq("more sessions than days never skip ahead", did("2027-01-01", 9), on("2027-01-01"));
eq("not counted, or a rhythm of the user's own: by the calendar", [did("2027-01-20", undefined), did("2027-01-20", 0, "WEEKLY:MO")], [on("2027-01-20"), on("2027-01-20")]);
eq("done today: nothing is said of what is left", did("2027-01-20", 1, "EVERY:2", true).split("\n").length, 3);
eq("on the last week there is nothing to move on to", did("2027-06-01", 6), on("2027-06-01"));
eq("a note with no weeks says nothing of them", D.practiceNow("Swap chords.", "2026-12-30", "2027-03-01", { days: 0, recurrence: "DAILY" }), "Swap chords.");

// ── the words for how far it is ──
const T0 = "2026-12-31";
const T1 = "2027-01-01";
const fig = (over: Partial<MainGoal> = {}) => ({ practised: 80, needed: 360, cards: { added: 0, learned: 0, planned: 24 }, test: null, today: T0, earned: false, ...over });
const learning = { added: 12, learned: 8, planned: 12 };
eq("time in words", [0, 45, 60, 80, 360].map(W.spanOf), ["0 min", "45 min", "1 h", "1 h 20 min", "6 h"]);
eq("under the practice, before it is done", [W.practiceLine(fig()), W.practiceLine(fig({ cards: learning })), W.practiceLine(fig({ practised: 380, cards: learning })), W.practiceLine(fig({ practised: 380, test: T1 })), W.practiceLine(fig({ practised: 380 })), W.practiceLine(fig({ practised: 0, needed: 0, test: T0 }))], [
  "1 h 20 min of 6 h practised. Then the test.",
  "1 h 20 min of 6 h practised, 8 of 12 cards learned.",
  "Hours done. 4 cards still to learn before the test.",
  "Hours done. The test comes tomorrow.",
  "Hours done. The test comes next.",
  "The test is on Today.",
]);
const tick = (over: Partial<GoalTick> = {}): GoalTick => ({ id: ID, goal: "Ten pull-ups", kind: "p", practised: 100, needed: 360, cardsLeft: 0, testReady: false, testDay: null, today: T0, passed: null, ...over });
eq("after a practice", [W.goalTickWords(tick(), "+8 XP"), W.goalTickWords(tick(), null), W.goalTickWords(tick({ practised: 380, cardsLeft: 1 }), "+8 XP"), W.goalTickWords(tick({ practised: 360, testReady: true, testDay: T1 }), "+8 XP"), W.goalTickWords(tick({ practised: 380, testReady: true, testDay: T0 }), null), W.goalTickWords(tick({ practised: 10, needed: 0, testReady: true, testDay: T1 }), "+3 XP")], [
  "Practised, 1 h 40 min of 6 h, +8 XP",
  "Practised, 1 h 40 min of 6 h",
  "Hours done, +8 XP. 1 card still to learn before the test",
  "Hours done, +8 XP. The test is on your list from tomorrow",
  "Hours done. The test is on your list today",
  "Practised, +3 XP. The test is on your list from tomorrow",
]);
const pass = (over: object = {}) => W.passedWords(tick({ kind: "t", passed: { milestone: { n: 2, of: 3, name: "Hang" }, stage: { n: 1, of: 1 }, next: { name: "Pull", practice: T1, cards: 24, added: false }, planStage: null, finished: false, ...over } }));
eq("a passed test: what is next, and that its cards are not in", pass(), { title: "Milestone 2 of 3 passed", lines: ["Next: Pull. Its practice starts tomorrow.", "Its 24 cards are not added yet."], link: { label: "Open the goal", href: `/library/goals/${ID}` } });
eq("…with its cards in, and no practice in the day", pass({ next: { name: "Pull", practice: null, cards: 24, added: true } })?.lines, ["Next: Pull."]);
eq("…the stage done", pass({ stage: { n: 1, of: 3 }, next: null, planStage: 2 }), { title: "Stage 1 of 3 done", lines: ["Next: plan stage 2."], link: { label: "Open the goal", href: `/library/goals/${ID}` } });
eq("…the goal reached", [pass({ next: null, finished: true })?.title, pass({ next: null, finished: true })?.link], ["Goal reached: Ten pull-ups", { label: "Choose the next one", href: "/library/goals" }]);
eq("a practice passes nothing", W.passedWords(tick()), null);
eq("milestones passed, and the known ones apart", [W.passedCountWords({ passed: 1, known: 0, planned: 3, stage: { n: 1, of: 1 } }), W.passedCountWords({ passed: 1, known: 1, planned: 3, stage: { n: 1, of: 3 } })], ["1 of 3 milestones passed.", "1 of 3 milestones passed so far. 1 already known."]);
const viewOf = (over: object = {}): MainGoalView => ({ main: { id: ID, milestone: { key: "0.1", name: "Hang", n: 2, of: 3 }, ...over } as MainGoal, ready: 0, any: true });
eq("the line stands only under the practice of the milestone the main goal is on", [W.mainPracticeOf(viewOf(), key), W.mainPracticeOf(viewOf(), D.goalTaskKey(ID, "0.1", "p"))?.id, W.mainPracticeOf(viewOf(), D.goalTaskKey(ID, "0.1", "t")), W.mainPracticeOf(viewOf(), null), W.mainPracticeOf(null, key)], [null, ID, null, null, null]);

// ── a passed milestone is a moment ──
const done = (name: string, i: number, over: Partial<MilestoneView> = {}) => m({ key: `0.${i}`, name, state: "done", ...over });
const three = g([done("Hang", 0), done("Pull", 1, { added: 12, learned: 12 }), m({ key: "0.2", name: "Ten" })]);
const moment = W.goalMomentOf(three, "0.1", 360)!;
eq("the moment: the milestone by name, the goal in the user's words, what it took", [moment.kind, moment.tier, moment.dedupeKey, moment.facts.kicker, moment.facts.title, moment.facts.epithet, moment.facts.lines, moment.facts.numeral, moment.facts.href], ["milestone", 3, `goal-step:${ID}:0.1`, "Milestone passed", "Pull", "Ten pull-ups", ["2 of 3 milestones passed", "6 h practised, 12 cards learned"], { from: 1, to: 2 }, `/library/goals/${ID}`]);
eq("…with nothing practised or learned it says neither", W.goalMomentOf(three, "0.0", 0)?.facts.lines, ["1 of 3 milestones passed"]);
eq("…with a known one before it, only its number", W.goalMomentOf(g([done("Hang", 0, { skipped: true }), done("Pull", 1), m({ key: "0.2" })]), "0.1", 0)?.facts.lines, ["Milestone 2 of 3"]);
const reached = W.goalMomentOf(g([done("Hang", 0), done("Pull", 1)], { finished: true }), "0.1", 60)!;
eq("the last one is the goal itself", [reached.facts.kicker, reached.facts.title, reached.facts.epithet], ["Goal reached", "Ten pull-ups", "Pull"]);
eq("honest: a number and its cause, and no XP or MP claimed", [moment, reached].map((d) => [honestyProblem(draftToEvent(d, "x")), d.facts.amounts ?? null, d.facts.grants ?? null]), [[null, null, null], [null, null, null]]);
eq("no moment for one still open, already known, or not there", [W.goalMomentOf(three, "0.2", 0), W.goalMomentOf(g([done("Hang", 0, { skipped: true })]), "0.0", 0), W.goalMomentOf(three, "4.4", 0)], [null, null, null]);
eq("its second button goes to the goal; a roadmap milestone's to the roadmap", [defaultSecondary({ kind: "milestone", facts: moment.facts }), defaultSecondary({ kind: "milestone", facts: { eyebrow: "", title: "", href: "/you/roadmap?goal=1" } })?.label], [{ label: "See the goal", href: `/library/goals/${ID}` }, "See the roadmap"]);

// ── where it stands, one wording for every page ──
const stored = goalViewOf({ id: ID, goal: "Ten pull-ups", level: "", hoursPerWeek: 3, weeks: null, phase: "READY", stage: 0, plan: { stages: [{ name: "One", hours: 9, teaches: [], reaches: [], uses: [] }], ladders: [{ milestones: [m({ name: "Hang" }), m({ name: "Pull" })].map((x) => ({ ...x, topics: [], buildsOn: [], cards: 0 })) }] }, marks: { "0.0": { passedAt: "2026-12-30T00:00:00Z" } }, fieldName: null, fieldId: null, busyUntil: null, error: null, archivedAt: null, mainAt: new Date() }, new Map(), new Date());
eq("the milestone under way, by number and name", standingOf(stored), "Milestone 2 of 2: Pull");

// ── on Now ──
const row = (id: string, captureKey: string | null) => ({ lane: "today", state: "open", late: false, estMinutes: 10, template: { id, title: id, captureKey, recurrence: captureKey ? "DAILY" : null, compulsory: false }, streakDays: 0 });
const board = { today: "2026-12-31", must: [], todayRows: [row("post", null), row("goal", key)] };
const items = itemsOf({ board: board as never, askMood: false, askWeigh: false, cards: 3, work: [], picked: [], nowMs: 0 });
eq("Now: after the cards, before the other tasks, and named", [items.map((i) => i.title), items[1].note], [["3 cards to review", "goal", "post"], "Your goal, 10 min"]);

// ── the day a task next stands on Today ──
const NOON = new Date("2026-12-31T01:00:00Z"); // noon in Sydney on 31 December
const col = (d: string) => new Date(`${d}T00:00:00Z`);
const stands = (over: object = {}) => ({ recurrence: "DAILY" as string | null, startDay: col("2026-12-30"), dueDay: null as Date | null, planDay: null as Date | null, deferUntil: null as Date | null, ...over });
const open = { last: null, skipped: false };
const THU = new Date("2027-01-06T22:00:00Z"); // 09:00 on Thursday 7 January
eq("a practice is on Today; done or skipped today it comes tomorrow", [nextDayOf(stands(), NOON, open), nextDayOf(stands(), NOON, { last: T0, skipped: false }), nextDayOf(stands(), NOON, { last: "2026-12-30", skipped: true })], [T0, T1, T1]);
eq("…deferred it is not on Today: it comes on its return day, or the first day its rule falls on after it", [nextDayOf(stands({ deferUntil: THU }), NOON, { last: null, skipped: true }), nextDayOf(stands({ recurrence: "EVERY:2", deferUntil: THU }), NOON, open)], ["2027-01-07", "2027-01-07"]);
eq("…and a rule that rests on that day waits for its own", nextDayOf(stands({ recurrence: "EVERY:2", startDay: col(T0), deferUntil: THU }), NOON, open), "2027-01-08");
eq("a defer that has passed, or ends later today, hides no day", [nextDayOf(stands({ deferUntil: new Date("2026-12-30T22:00:00Z") }), NOON, open), nextDayOf(stands({ deferUntil: new Date("2026-12-31T09:00:00Z") }), NOON, open)], [T0, T0]);
eq("a test: its own day, never one gone by, and its return day when deferred", [stands({ recurrence: null, dueDay: col("2027-01-02") }), stands({ recurrence: null, dueDay: col("2026-12-30") }), stands({ recurrence: null, dueDay: col(T0), planDay: col("2027-01-01"), deferUntil: THU })].map((r) => nextDayOf(r, NOON, open)), ["2027-01-02", T0, "2027-01-07"]);
eq("an archived test is the sync's own only with no day left on it; by hand, ticked or standing it is not", [[NOON, null, null], [NOON, null, col(T0)], [NOON, NOON, null], [null, null, null]].map(([archivedAt, completedAt, dueDay]) => takenOffBySync({ archivedAt, completedAt, dueDay })), [true, false, false, false]);

// ── pins ──
const server = read("src/lib/goal-day-server.ts");
check("a test put away by hand is not owed, so no page load puts it back; the sync marks the ones it takes off", /const testOwed = g\.main && test !== undefined && \(!its \|\| takenOffBySync\(its\)\);/.test(server) && /archivedAt: \{ not: null \} \}, data: \{ dueDay: null, planDay: null \} \}\);/.test(server));
check("every read of the next day knows of a skip and a defer", (server.match(/nextDayOf\(r, now, (practised|p)\)/g) ?? []).length === 2 && /deferUntil: true \} as const/.test(server));
check("no model is called, nothing is deleted", !/gemini|callGemini|applySizing|\.delete/i.test(server));
check("a ticked test passes its milestone, its Undo takes that back", /t\.completedAt \? "passed" : "undo"/.test(server));
const tasks = read("src/app/actions/tasks.ts");
check("every tick and Undo tells the goal, before the page is read again", (tasks.match(/await afterGoalTick\(/g) ?? []).length === 4);
check("…and a tick answers with where the goal stands and its moment, after the tick's own", (tasks.match(/return withGoal\(res, await afterGoalTick\(userId, templateId\)\);/g) ?? []).length === 3 && /celebrations: \[\.\.\.res\.value\.celebrations, \.\.\.\(after\?\.celebrations \?\? \[\]\)\], goal: after\?\.goal \?\? null/.test(tasks));
check("…and never fails the tick", /export async function afterGoalTick[\s\S]*?try \{[\s\S]*?catch/.test(server));
const goals = read("src/app/actions/goals.ts");
check("marking a milestone, putting a goal away and picking the main one bring Today in line", (goals.match(/syncGoalDaySafely\(|setMainGoalCore\(/g) ?? []).length === 3);
check("no model sizes a goal's task: not on the board, not by Resize, not by the job", [read("src/lib/tasks.ts"), read("src/lib/life-sizing.ts"), read("src/components/today/TaskDrawer.tsx")].every((s) => /isGoalTaskKey\(/.test(s)) && (read("src/lib/tasks.ts").match(/isGoalTaskKey\(/g) ?? []).length === 2);
check("passed on the goal's page while its test stands on Today: the test is ticked, and only a mark is the way when it can't be", /const ticked = mark === "passed" \? await passMilestone\(userId, id, key\) : null;\s*if \(ticked\) return shown/.test(goals) && /completeInstanceCore\(userId, t\.id/.test(server) && /return after\?\.goal\?\.passed \? \{ celebrations \} : null;/.test(server));
check("taken back on the page: the tick that passed it is undone, after the mark (which can be refused) and before the sync", /if \(!r\.ok\) return r;\s*\/\/[^\n]*\s*if \(mark === "undo"\) await untickTest\(userId, id, key\);\s*await syncGoalDaySafely/.test(goals) && /if \(tick\) await undoCompletionCore\(userId, tick, now\);/.test(server));
check("…and a tick that could not be undone is not paid a second time", /if \(!t \|\| \(await doneTickOf\(userId, t\.id\)\)\) return null;/.test(server));
check("a milestone marked as known has no moment", /mark === "known" \? \[\] : await goalStepMoments/.test(goals));
const kept = read("src/lib/celebrations.ts");
check("an undone pass is hidden, not deleted, and passed again it does not play twice", /await hideMoment\(userId, goalMomentKey\(goalId, key\)\)/.test(server) && /data: \{ mergedInto: UNDONE \}/.test(kept) && /mergedInto: UNDONE \}, data: \{ mergedInto: null/.test(kept) && /return await persistDrafts\(prismaStore/.test(kept) && !/celebrationEvent\.delete/.test(kept));
check("Today, Now and the goal's page put an earned test on Today after their response", ["src/app/today/page.tsx", "src/app/now/page.tsx", "src/app/library/goals/[id]/page.tsx"].every((f) => /testOwed\) after\(\(\) => syncGoalDaySafely\(userId, \{ restore: false \}\)\);/.test(read(f))));
check("a reached goal is not named by the check-up", /goalViewOf\(row, new Map\(\), new Date\(\)\)\.finished \? row\.goal : null/.test(server));
check("all callers count what was practised", ["src/components/today/TaskDrawer.tsx", "src/components/now/NowScreen.tsx", "src/lib/mobile-api.ts"].every((f) => /practiceNow\([^\n]*days: t\.practiceDays, recurrence: t\.recurrence/.test(read(f))));
eq("the same on one line of a phone", [W.goalTickLine(tick(), "+8 XP"), W.goalTickLine(tick({ practised: 380, cardsLeft: 6 }), "+8 XP"), W.goalTickLine(tick({ practised: 360, testReady: true, testDay: T1 }), "+8 XP"), W.goalTickLine(tick({ practised: 380, testReady: true, testDay: T0 }), null)], [
  "Practised, 1 h 40 min of 6 h, +8 XP",
  "Hours done. 6 cards left to learn, +8 XP",
  "Hours done. The test comes tomorrow, +8 XP",
  "Hours done. The test is on your list",
]);
eq("where the goal stands, in a few words", [W.placeWords({ milestone: { key: "1.2", name: "Hang", n: 2, of: 3 }, stage: { n: 1, of: 1 } }), W.placeWords({ milestone: { key: "1.2", name: "Hang", n: 2, of: 4 }, stage: { n: 1, of: 2 } }), W.placeWords({ milestone: null, stage: { n: 1, of: 1 } })], ["Milestone 2 of 3", "Stage 1, milestone 2 of 4", ""]);
eq("the finished day's line, only when it was practised today", [W.goalTodayWords({ practised: 100, needed: 360, practisedToday: true }), W.goalTodayWords({ practised: 380, needed: 360, practisedToday: true }), W.goalTodayWords({ practised: 100, needed: 360, practisedToday: false }), W.goalTodayWords({ practised: 100, needed: 0, practisedToday: true })], ["Your goal: 1 h 40 min of 6 h practised", "Your goal: hours done", null, null]);
check("Today says what a tick did for the goal, in the same words, and its drawer has the goal", (read("src/components/today/TodayBoard.tsx").match(/sayGoal\(v\.goal, /g) ?? []).length === 3 && /pages=\{[^\n]*\}\s*mainGoal=\{mainGoal\}/.test(read("src/components/today/TodayBoard.tsx")));
check("a milestone marked by hand counts in This month at once", /if \(out\.ok\) invalidate\("activity"\);/.test(read("src/lib/goal-plan-server.ts")));
const sql = read("prisma/migrations/20270107000000_goal_main/migration.sql").replace(/--.*$/gm, "");
check("the migration adds one nullable column and one index, one main goal a user", /ADD COLUMN "mainAt" TIMESTAMPTZ\(3\);/.test(sql) && /CREATE UNIQUE INDEX[^;]*\("userId"\) WHERE "mainAt" IS NOT NULL;/.test(sql) && !/\b(DROP|DELETE|UPDATE|TRUNCATE|NOT NULL DEFAULT)\b/.test(sql) && (sql.match(/;/g) ?? []).length === 4);
check("a goal put away is no longer the main one", /archived \? \{ mainAt: null \} : \{\}/.test(read("src/lib/goal-plan-server.ts")));

console.log(`\ngoal-day-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
