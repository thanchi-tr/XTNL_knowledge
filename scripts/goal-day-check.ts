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
import { nextDayOf, practisedIn, takenOffBySync } from "../src/lib/goal-day-server";
import type { GoalTick, GoalView, MainGoal, MainGoalView, MilestoneView } from "../src/lib/goal-view";
import { goalViewOf, isReady, passedTodayOf, planOf, standingOf } from "../src/lib/goal-view";
import * as O from "../src/lib/goal-own";
import * as W from "../src/lib/goal-words";
import { NOTHING_AHEAD, endGoalOf, practicesOf } from "../src/lib/goal-end";
import { honestyProblem } from "../src/lib/celebration-types";
import { draftToEvent } from "../src/lib/celebration-detect";
import { defaultSecondary } from "../src/components/celebrate/AscensionCurtain";
import { cleanCaptureKey } from "../src/lib/capture-parse";
import { sizeLexically } from "../src/lib/life-lexicon";
import { itemsOf } from "../src/components/now/now-model";
import * as Pay from "../src/lib/goal-pay";
import { GoalRoad, ROAD_MAX, roadParts, shortRoad } from "../src/components/goals/GoalRoad";
import { Prisma } from "@prisma/client";
import { addDays } from "../src/lib/life-day";
import { activityData } from "../src/lib/activity";
import type { ActivityInput } from "../src/lib/life-types";
import { parseMintDetail } from "../src/lib/life-economy";
import { lifeMintData } from "../src/lib/mastery";
import type { EventQuery, LedgerRow, MomentumStore, MomentumWrite } from "../src/lib/momentum-server";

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
const LANG = g([m()], { ...KNOW, size: { family: "LANGUAGE", theme: "Languages" } });
const SKILLED = g([m()], { ...KNOW, size: { family: "PERFORM", theme: "Performing arts" } });
eq("the same time is priced the same for every goal but the body's, practice and test; its attributes stay its own", [g([m()], KNOW), LANG, SKILLED, g()].map((v) => D.wantedOf(v, 540).map((w) => [w.sizeAs, w.priceAs ?? null])), [[["study", "study"], ["study", "study"]], [["practise a language", "study"], ["practise a language", "study"]], [["practise a skill", "study"], ["practise a skill", "study"]], [["workout", null], ["workout", null]]]);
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
const pass = (over: object = {}) => W.passedWords(tick({ kind: "t", passed: { milestone: { n: 2, of: 3, name: "Hang" }, stage: { n: 1, of: 1 }, next: { name: "Pull", practice: T1, cards: 24, added: false }, planStage: null, finished: false, pay: null, ...over } }));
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

// ── what it pays, in words ──
const paid80 = { xp: 80, mp: 12, early: false };
eq("paid: the XP and the MP; no MP left this month: the XP alone; too early: said; paid before: nothing", [paid80, { xp: 80, mp: 0, early: false }, { xp: 0, mp: 0, early: true }, null].map(W.payLine), ["+80 XP, +12 MP", "+80 XP", "Passed early, so no extra pay.", null]);
eq("said beforehand, with the practice it waits for", [{ xp: 80, mp: 12, after: 0 }, { xp: 250, mp: 50, after: 90 }, { xp: 80, mp: 0, after: 0 }, null, undefined].map(W.payBeforeLine), ["Passing pays 80 XP and 12 MP.", "Passing pays 250 XP and 50 MP, after 1 h 30 min of practice.", "Passing pays 80 XP.", null, null]);
eq("the passed test's words carry it", [pass({ pay: paid80 })?.pay, "pay" in pass()!], [paid80, false]);
const paidMoment = W.goalMomentOf(three, "0.1", 360, paid80)!;
eq("…and the moment's lines end with it", [paidMoment.facts.lines, W.goalMomentOf(three, "0.0", 0, { xp: 0, mp: 0, early: true })?.facts.lines], [["2 of 3 milestones passed", "6 h practised, 12 cards learned", "+80 XP, +12 MP"], ["1 of 3 milestones passed", "Passed early, so no extra pay."]]);
eq("…where the goal's page reads it", [W.paidIn([draftToEvent(paidMoment, "x")]), W.paidIn([draftToEvent(moment, "x")]), W.paidIn([])], ["+80 XP, +12 MP", null, null]);
eq("paid after half of the time, and an hour of it, or all of it when it asks for less", [540, 100, 60, 30, 0].map(D.payAfter), [270, 60, 60, 30, 0]);
eq("the last one is the one that finishes the goal, never before the next stage is planned", [D.lastOf(three, "0.2"), D.lastOf(g([m({ key: "0.0" }), m({ key: "0.1", state: "later" })]), "0.0"), D.lastOf(g([m()], { stages: [{ milestones: [m()] }, { milestones: null }] }), "0.1")], [true, false, false]);
const FACTS: Pay.PayFacts = { paid: [], xp: { LIFE_CHECKPOINT: 80, LIFE_MILESTONE: 250 }, mp: { LIFE_CHECKPOINT: 12, LIFE_MILESTONE: 0 } };
const open3 = g([done("Hang", 0), m(), m({ key: "0.2", state: "later" })]);
eq("the page's figures: this milestone, the last one, one paid before, and with nothing read", [Pay.goalPaysOf(open3, 0, FACTS), Pay.goalPaysOf(open3, 270, FACTS), Pay.goalPaysOf(three, 540, FACTS), Pay.goalPaysOf(open3, 540, { ...FACTS, paid: [`cp:goal.${ID}.0.1`] }), Pay.goalPaysOf(open3, 540, { ...FACTS, paid: [`ms:goal.${ID}.0.1`] }), Pay.goalPaysOf(open3, 540, null)], [{ xp: 80, mp: 12, after: 270 }, { xp: 80, mp: 12, after: 0 }, { xp: 250, mp: 0, after: 0 }, null, null, null]);

// ── where it stands, one wording for every page ──
const stored = goalViewOf({ id: ID, goal: "Ten pull-ups", level: "", hoursPerWeek: 3, weeks: null, phase: "READY", stage: 0, plan: { stages: [{ name: "One", hours: 9, teaches: [], reaches: [], uses: [] }], ladders: [{ milestones: [m({ name: "Hang" }), m({ name: "Pull" })].map((x) => ({ ...x, topics: [], buildsOn: [], cards: 0 })) }] }, marks: { "0.0": { passedAt: "2026-12-30T00:00:00Z" } }, fieldName: null, fieldId: null, busyUntil: null, error: null, archivedAt: null, mainAt: new Date() }, new Map(), new Date());
eq("the milestone under way, by number and name", standingOf(stored), "Milestone 2 of 2: Pull");

// ── a goal in the user's own steps ──
const typedOwn = { goal: "Run 5 km", steps: "- Run 1 km\n2. Run  3 km\n\nrun 5km", practice: "Run slowly", minutes: "20", often: "" };
const ownOf = (over: object = {}): O.OwnGoal => {
  const r = O.cleanOwn({ ...typedOwn, ...over });
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
eq("own: one step a line, without its dash or number; a figure in it stays", [ownOf().steps, ownOf({ steps: "1. 2. Run 1 km" }).steps[0]], [["Run 1 km", "Run 3 km", "run 5km"], "Run 1 km"]);
eq("own: a body rests a day until the user picks; anything else is every day", [ownOf().recurrence, ownOf({ often: "DAILY" }).recurrence, ownOf({ goal: "Learn Spanish", practice: "" }).recurrence, ownOf({ goal: "Hold a handstand", practice: "" }).recurrence], ["EVERY:2", "DAILY", "DAILY", "DAILY"]);
eq("own: what no rule knows is a skill, never 'other' or a duty", ["Run 5 km", "Do 10 pull-ups", "Learn Spanish", "Hold a handstand", "Lose 5 kg", "Be more patient"].map((x) => O.ownTrackOf(x, "")), ["BODY", "BODY", "STUDY", "SKILL", "SKILL", "SKILL"]);
eq("own: one step short of the goal has the goal after it; the goal typed as its own step is one step", [ownOf({ steps: "Run 1 km" }).steps, ownOf({ steps: "run 5 KM" }).steps, ownOf({ steps: " \n" }).steps], [["Run 1 km", "Run 5 km"], [], []]);
eq("own: two steps that fall short have the goal after them too", [ownOf({ steps: "Run 1 km\nRun 3 km" }).steps, ownOf({ goal: "Learn guitar", steps: "Learn chords" }).steps, ownOf({ goal: "Run 5 km without stopping", steps: "Run 3 km\nRun 5 km" }).steps], [["Run 1 km", "Run 3 km", "Run 5 km"], ["Learn chords", "Learn guitar"], ["Run 3 km", "Run 5 km", "Run 5 km without stopping"]]);
const lastOf = (goal: string, ...typed: string[]) => ownOf({ goal, steps: typed.join("\n") }).steps;
const SMALLER: [string, ...string[]][] = [["Run a marathon", "Run 10 km", "Run a half marathon"], ["Do a pull-up", "Hang", "Do a negative pull-up"], ["Write a book", "Write a chapter of the book"], ["Run a marathon", "Run a half marathon"], ["Do 10 push-ups", "Do 10 knee push-ups"], ["Hold a handstand", "Hold a handstand against a wall"], ["Play a song in front of people", "Play a song"], ["Run 5 km", "Run 5 km with walking breaks"], ["Run 5 km without stopping", "Run 3km"],
  // One word more, or one word less, is another thing.
  ["Do 5 push-ups", "Do 5 one-arm push-ups"], ["Do 10 push-ups", "Do 10 handstand push-ups"], ["Do 5 one-arm push-ups", "Do 5 push-ups"], ["Do 1 muscle-up", "Do 1 strict muscle-up"], ["Swim 1 km in the ocean", "Swim 1 km"], ["Read 12 books in French", "Read 12 books"], ["Cook 5 French dishes", "Cook 5 dishes"], ["Give a 10 minute talk in Spanish", "Give a 10 minute talk"], ["Run 5 km without walking", "Run 5 km walking"], ["Hold a 60 second handstand", "Hold 60 second"], ["Run 10 km", "10"], ["Run 5 km", "5 km"], ["Run 5 km without stopping", "Run 5 km"], ["Learn C++", "Learn C"], ["Run 5 km", "Run 5 miles"], ["Run 5.5 km", "Run 5 km"], ["Earn $5k", "Earn $5"]];
eq("own: a smaller last step is never taken for the goal, and no typed step is lost", SMALLER.map(([goal, ...typed]) => lastOf(goal, ...typed)), SMALLER.map(([goal, ...typed]) => [...typed, goal]));
const SAME = [["Run 5 km", "Run 5k"], ["Run 5km", "run 5 KM."], ["Run 5 kilometres", "Run 5 km"], ["Run 5 km", "Run 5 kilometers"], ["Do 10 pushups", "Do 10 push-ups"], ["Do 10 push\u2011ups", "do 10 pushups"], ["Run a marathon", "Run the marathon"], ["Hold a 60 second handstand", "Hold a 60-second handstand"], ["Don't smoke", "Don\u2019t smoke"], ["Learn C++", "learn c++"], ["日本語を話す", "日本語を話す"]];
eq("own: the goal in its own words, however they are spelled, is the goal: it stays as typed and is not added", SAME.map(([goal, last]) => [lastOf(goal, "A first step", last), O.goalAfter(goal, last)]), SAME.map(([, last]) => [["A first step", last.replace(/\s+/g, " ")], null]));
eq("own: the form says when the goal is added: under typed steps that fall short, and never with none", [O.goalAfter(" Run  5 km ", "Run 1 km\n\n"), O.goalAfter("Run 5 km", " \n"), O.goalAfter("", "Run 1 km"), O.goalAfter("Run 5 km without stopping", "Run 1 km\nRun 3 km")], ["Run 5 km", null, null, "Run 5 km without stopping"]);
eq("own: a line about wanting to die is no goal, wherever it is typed, and says who to talk to", [{ goal: "kill myself" }, { steps: "Run 1 km\nI want to die" }, { practice: "I want to die" }].map((o) => { const r = O.cleanOwn({ ...typedOwn, ...o }); return r.ok ? "" : r.error; }), Array(3).fill("You don't have to sort it alone. Nothing is saved or sent. What you typed is still here."));
eq("own: what is refused, in words", [{ goal: "ab" }, { goal: "x".repeat(301) }, { steps: Array(13).fill("a step").join("\n") }, { steps: `${"y".repeat(121)}\nb` }, { practice: "z".repeat(501) }].map((o) => { const r = O.cleanOwn({ ...typedOwn, ...o }); return r.ok ? "" : r.error; }), ["Say what you want to be able to do.", "Keep the goal under 300 characters.", "Keep it to 12 steps. You wrote 13.", "Keep each step under 120 characters.", "Keep what you do each time under 500 characters."]);
eq("own: a time or rhythm that is not offered is the usual one, and nothing at all is refused", [ownOf({ minutes: "7", often: "WEEKLY:MO" }).minutes, ownOf({ often: "WEEKLY:MO" }).recurrence, O.cleanOwn(null).ok], [20, "EVERY:2", false]);
const ownView = (over: object = {}, marks: object = {}, row: object = {}): GoalView =>
  goalViewOf({ id: ID, goal: ownOf(over).goal, level: "", hoursPerWeek: null, weeks: null, phase: "READY", stage: 0, plan: JSON.parse(JSON.stringify(O.ownPlanOf(ownOf(over)))), marks, fieldName: null, fieldId: null, busyUntil: null, error: null, archivedAt: null, mainAt: new Date(), ...row }, new Map(), new Date());
const steps = ownView();
const at1 = { passedAt: "2026-12-30T00:00:00Z" };
eq("own: planned from the start, with nothing to ask a model for", [isReady(steps), steps.nextStage, steps.planning, steps.size, planOf({ plan: O.ownPlanOf(ownOf()) }).size], [true, null, null, null, undefined]);
const [walk] = D.wantedOf(steps, 0);
eq("own: practised as long and as often as they said, and priced as what it is", [walk.title, walk.note, walk.minutes, walk.recurrence, walk.track, walk.sizeAs], ["Practise: Run 1 km", "Run slowly", 20, "EVERY:2", "BODY", "workout"]);
eq("own: … a study goal as study, a skill as a skill", [ownView({ goal: "Learn Spanish", practice: "", steps: "" }), ownView({ goal: "Hold a handstand", practice: "", steps: "" })].map((v) => D.wantedOf(v, 0)[0]).map((t) => [t.sizeAs, t.track, t.note]), [["study", "CRAFT", ""], ["practise a skill", "CRAFT", ""]]);
eq("own: two weeks a step at three a week, so 2 h; the test comes with the last minute", [D.practiceMinutes(D.milestoneNow(steps)!), kinds(steps, 119), kinds(steps, 120), D.wantedOf(steps, 120)[1].note], [120, "p", "p,t", "Do it once, for real."]);
eq("own: steps in a row, then done", [standingOf(steps), standingOf(ownView({}, { "0.0": at1 })), standingOf(ownView({}, { "0.0": at1, "0.1": at1, "0.2": at1 }))], ["Step 1 of 3: Run 1 km", "Step 2 of 3: Run 3 km", "Done"]);
const whole = ownView({ steps: "" });
eq("own: with no steps the goal is the one step, and its rhythm is said in place of 'of 1'", [standingOf(whole), D.practiceMinutes(D.milestoneNow(whole)!), D.wantedOf(whole, 0)[0].title], ["20 min every other day", 240, "Practise: Run 5 km"]);
eq("own: no hours no one can read, no week and no card on any step", steps.stages[0].milestones!.map((x) => [W.spanOf(D.practiceMinutes(x)), x.weeks, x.planned, x.topics.length]), Array(3).fill(["2 h", null, 0, 0]));
const ownMain = { minutes: 20, recurrence: "DAILY" as const };
eq("own: where it stands under a practice", [W.placeWords({ own: ownMain, milestone: { key: "0.1", name: "x", n: 2, of: 3 }, stage: { n: 1, of: 1 } }), W.placeWords({ own: ownMain, milestone: { key: "0.0", name: "x", n: 1, of: 1 }, stage: { n: 1, of: 1 } }), W.placeWords({ own: ownMain, milestone: null, stage: { n: 1, of: 1 } })], ["Step 2 of 3", "20 min every day", ""]);
eq("own: steps done, counted; its own only step is not counted", [3, 1].map((planned) => W.passedCountWords({ own: ownMain, passed: 1, known: 0, planned, stage: { n: 1, of: 1 } })), ["1 of 3 steps done.", ""]);
const ownPass = (n: number, of: number, finished: boolean) => W.passedWords(tick({ own: true, kind: "t", passed: { milestone: { n, of, name: "Run" }, stage: { n: 1, of: 1 }, next: finished ? null : { name: "Run 3 km", practice: T1, cards: 0, added: false }, planStage: null, finished, pay: null } }));
eq("own: a step done says so, with no cards to add, and the last one reaches the goal", [ownPass(1, 3, false), ownPass(3, 3, true), ownPass(1, 1, true)].map((x) => [x!.title, x!.lines]), [["Step 1 of 3 done", ["Next: Run 3 km. Its practice starts tomorrow."]], ["Goal reached: Ten pull-ups", ["Every step is done."]], ["Goal reached: Ten pull-ups", []]]);
const ownMoments = [W.goalMomentOf(ownView({}, { "0.0": at1 }), "0.0", 120)!, W.goalMomentOf(ownView({ steps: "" }, { "0.0": at1 }), "0.0", 240)!];
eq("own: the moment of a step, and of a goal with no steps, which is not named twice", ownMoments.map((x) => [x.facts.kicker, x.facts.title, x.facts.epithet, x.facts.lines, x.facts.cause]), [["Step done", "Run 1 km", "Run 5 km", ["1 of 3 steps done", "2 h practised"], "You did it for real."], ["Goal reached", "Run 5 km", "20 min every other day", ["4 h practised"], "You did it for real."]]);
eq("own: … honest as any other", ownMoments.map((d) => honestyProblem(draftToEvent(d, "x"))), [null, null]);
check("own: 'milestone' is said nowhere of it", ![standingOf(steps), standingOf(whole), JSON.stringify(ownMoments.map((x) => x.facts)), JSON.stringify([ownPass(1, 3, false), ownPass(1, 1, true)])].some((x) => /milestone/i.test(x)));
eq("own: the same words sent twice are one goal; another step is another goal", [O.sameOwn(O.ownPlanOf(ownOf()), JSON.parse(JSON.stringify(O.ownPlanOf(ownOf())))), O.sameOwn(O.ownPlanOf(ownOf()), O.ownPlanOf(ownOf({ steps: "Run 2 km\nRun 5 km" }))), O.sameOwn({}, {})], [true, false, false]);

// ── changing its steps ──
const formOf = (over: object = {}) => O.ownFormOf(ownView(over));
eq("change: the form says what the goal says, and saved untouched it is the same goal", [formOf(), O.sameOwn(O.ownPlanOf(ownOf(formOf()!)), O.ownPlanOf(ownOf()))], [{ goal: "Run 5 km", steps: "Run 1 km\nRun 3 km\nrun 5km", practice: "Run slowly", minutes: "20", often: "EVERY:2" }, true]);
eq("change: the goal is not listed as a step, so renamed it leaves no old name behind", [formOf({ goal: "Rnu 5 km", steps: "Jog 1 km" })?.steps, formOf({ steps: "" })?.steps, ownOf({ ...formOf({ goal: "Rnu 5 km", steps: "Jog 1 km" }), goal: "Run 5 km" }).steps], ["Jog 1 km", "", ["Jog 1 km", "Run 5 km"]]);
eq("change: a planned goal has no such form", O.ownFormOf(stored), null);
const changed = (over: object, marks: object = {}, from: object = {}) => O.changedOwn(ownView(from, marks), O.ownPlanOf(ownOf(from)), ownOf(over));
const became = changed({ steps: "Run 1 km\nRun 2 km\nRun 4 km", practice: "Run and walk", minutes: "10", often: "DAILY" }, { "0.0": at1 });
eq("change: a step that is done stays as it was done; the rest is new, and its hours follow", became.ok && [became.value.own, became.value.ladders![0].milestones.map((x) => [x.name, x.practice.task, D.practiceMinutes(x)])], [{ minutes: 10, recurrence: "DAILY", as: "BODY" }, [["Run 1 km", "Run slowly", 120], ["Run 2 km", "Run and walk", 100], ["Run 4 km", "Run and walk", 100], ["Run 5 km", "Run and walk", 100]]]);
eq("change: … the stage is as long as its steps", became.ok && Math.round(became.value.stages![0].hours * 60), 420);
eq("change: a done step moved, renamed or dropped is refused, and so is a plan with nothing left to do", [changed({ steps: "Run 2 km\nRun 1 km" }, { "0.0": at1 }), changed({ steps: "" }, { "0.0": at1 }), changed({ goal: "Run 3 km", steps: "Run 1 km\nRun 3 km" }, { "0.0": at1, "0.1": at1 })].map((r) => (r.ok ? "" : r.error)), ["Step 1 is done, so it stays as step 1: “Run 1 km”.", "Step 1 is done, so it stays as step 1: “Run 1 km”.", "You have done every one of these steps. Add one that is still to come, or keep the goal as it was."]);
eq("change: every day from today, so days of rest are not missed ones; every other day keeps the days kept and today", [D.rhythmStart("DAILY", "2026-12-20", T0), D.rhythmStart("EVERY:2", D.rhythmStart("DAILY", T0, T0), T0), D.rhythmStart("EVERY:2", "2026-12-20", "2026-12-23"), D.rhythmStart("EVERY:2", "2026-12-20", "2026-12-24"), D.rhythmStart("DAILY", T1, T0)], [T0, T0, "2026-12-21", "2026-12-20", T1]);

// ── the small version ──
eq("a small practice counts five minutes whatever the tick recorded; a full one what it recorded, or its estimate", [{ status: "DONE_MVV", minutes: 30, estMinutes: 60 }, { status: "DONE_MVV", minutes: null, estMinutes: 60 }, { status: "DONE", minutes: 25, estMinutes: 60 }, { status: "DONE", minutes: null, estMinutes: 60 }, { status: "DONE_LATE", minutes: 0, estMinutes: 60 }].map(D.practiceMinutesOf), [5, 5, 25, 60, 60]);

// ── what comes next, for the goals page ──
const mainOf = (over: Partial<MainGoal> = {}): MainGoal => ({ id: ID, goal: "Ten pull-ups", standing: "", milestone: { key: "0.0", name: "Hang", n: 1, of: 3 }, stage: { n: 1, of: 1 }, passed: 0, known: 0, planned: 3, practised: 0, needed: 360, cards: { added: 0, learned: 0, planned: 0 }, earned: false, practice: T0, test: null, practisedToday: false, testOwed: false, today: T0, finished: false, ...over });
const next = (over: Partial<MainGoal>) => { const n = W.comesNext(mainOf(over), 20); return n && [n.text, n.link.href]; };
const GOAL = `/library/goals/${ID}`;
eq("what comes next, and one way there", [next({}), next({ test: T0 }), next({ practice: T1, practisedToday: true }), next({ practice: "2027-01-02" }), next({ practice: T1, test: T1, earned: true, practisedToday: true }), next({ practice: T1, earned: true }), next({ practice: null }), next({ cards: { added: 0, learned: 0, planned: 12 } }), next({ milestone: null }), next({ finished: true })], [
  ["20 min of practice is on your list today.", "/now"],
  ["The test is on your list today.", "/now"],
  ["Practised today. The next practice comes tomorrow.", GOAL],
  ["The next practice comes on Saturday.", GOAL],
  ["Practised today. The test comes tomorrow.", GOAL],
  ["The test comes next.", GOAL],
  ["The practice is not in your day.", GOAL],
  ["20 min of practice is on your list today. Its 12 cards are not added yet.", "/now"],
  null,
  null,
]);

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
check("passed on the goal's page while its test stands on Today: the test is ticked, and only a mark is the way when it can't be", /const ticked = mark === "passed" \? await passMilestone\(userId, id, key\) : null;\s*if \(ticked\) return shown/.test(goals) && /completeInstanceCore\(userId, t\.id/.test(server) && /return after\?\.goal\?\.passed \? \{ celebrations, pay: after\.goal\.passed\.pay, tick: ticked\.value\.receipt\?\.xp \?\? 0 \} : null;/.test(server));
check("taken back on the page: the tick that passed it is undone, after the mark (which can be refused) and before the sync", /if \(!r\.ok\) return r;\s*\/\/[^\n]*\s*if \(mark === "undo"\) await untickTest\(userId, id, key\);\s*await syncGoalDaySafely/.test(goals) && /if \(tick\) await undoCompletionCore\(userId, tick, now\);/.test(server));
check("…and a tick that could not be undone is not paid a second time", /if \(!t \|\| \(await doneTickOf\(userId, t\.id\)\)\) return null;/.test(server));
check("…a pass is paid before its moment is made, which says so; taken back, only the moment goes", /const paid = await payWithMoments\(userId, \{ goal, key, practised: practised\.minutes \}, now\);\s*const draft = goalMomentOf\(goal, key, practised\.minutes, paid\.pay, heads\?\.helps\.has\(goalId\)\);/.test(server) && !/payMilestone|passStep/.test(/export async function untickTest[\s\S]*?\n\}/.exec(server)![0]));
check("one moment only: a snapshot never reads the pay's own rows, whichever tap takes it", /const rows = all\.filter\(\(r\) => !\[milestoneRowKey\(GOAL_LINEAGE\), checkpointRowKey\(GOAL_LINEAGE\)\]\.some\(\(k\) => r\.dedupeKey\?\.startsWith\(k\)\)\);/.test(read("src/lib/snapshot.ts")));
check("the price words reach the row, and a changed goal's open tasks", /priceAs: w\.priceAs/.test(server) && /sizePricedAs\(t\.sizeAs, t\.priceAs, /.test(server));
check("a milestone marked as known has no moment and no pay; one passed here says what it paid", /if \(mark === "passed"\) return shown\(\{ ok: true, value: await passStep\(userId, id, key\) \}\);\s*return shown\(\{ ok: true, value: \{ celebrations: mark === "undo" \? await goalStepMoments\(userId, id, key, false\) : \[\] \} \}\);/.test(goals));
eq("paid before: the milestone under way, whatever its words are now", [Pay.paidBefore(open3, { ...FACTS, paid: [`cp:goal.${ID}.0.1`] }), Pay.paidBefore(open3, FACTS), Pay.paidBefore(open3, null)], [true, false, false]);
check("a step written anew in a paid place has a moment of its own; the same words keep the one key", W.goalMomentKey(ID, "0.1", "Run 2 km") !== W.goalMomentKey(ID, "0.1", "Run 3 km") && W.goalMomentKey(ID, "0.1", "Run 2 km").startsWith(`${W.goalMomentKey(ID, "0.1")}:`) && /if \(draft\) await ownWords\(userId, goalId, key, draft\);/.test(server) && /title !== draft\.facts\.title\) draft\.dedupeKey = goalMomentKey\(goalId, key, draft\.facts\.title\)/.test(server) && /startsWith: `\$\{goalMomentKey\(goalId, key\)\}:`/.test(server));
const reset = read("src/app/actions/reset.ts");
check("a reset frees the level's own moments, so they play again from 0", /await freeLevelMoments\(userId, new Date\(\)\);/.test(reset) && ["level:%", "title:%", "band:%"].every((k) => reset.includes(k)));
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
// ── the day's end: the goal over what it paid (goal-end.ts) ──
const count = (needed: number, practised: number, each?: number) => { const c = practicesOf({ needed, practised, each }); return c && `${c.done} of ${c.of}`; };
eq("practices are counted by what is left, so a part of one is never called done", [count(160, 60, 20), count(160, 5, 20), count(90, 80, 20), count(360, 380, 20), count(160, 155, 20), count(160, 60), count(0, 0, 20)], ["3 of 8", "0 of 8", "4 of 5", "18 of 18", "7 of 8", null, null]);
{
  const headed = D.withHead(open3, { share: 0.1, why: ["you know Music"] });
  const [plain1, less1] = [D.milestoneNow(open3)!, D.milestoneNow(headed)!];
  const each = D.sessionOf(open3, plain1).minutes;
  eq("a head start takes its whole practices off the count", practicesOf({ needed: D.practiceMinutes(less1), practised: 0, each })!.of, practicesOf({ needed: D.practiceMinutes(plain1), practised: 0, each })!.of - (less1.less?.times ?? 0));
}
const E = { milestone: { key: "0.1", name: "Hang for 30 s", n: 2, of: 3 }, needed: 160, each: 20 };
const end = (over: Partial<MainGoal>, how: Parameters<typeof endGoalOf>[1] = {}) => endGoalOf(mainOf({ ...E, ...over }), how);
const ended = (over: Partial<MainGoal>, how: Parameters<typeof endGoalOf>[1] = {}) => { const e = end(over, how); return e && [e.step, e.bar && [e.bar.before, e.bar.now], e.line]; };
const M2 = "Milestone 2 of 3: Hang for 30 s";
const passedOne = { n: 1, of: 3, stage: { n: 1, of: 1 }, name: "Hang" };
eq("the day's end, under way: the step, the bar with today's piece, how many practices", [
  ended({ practised: 60, todayMinutes: 20, practisedToday: true }),
  ended({ practised: 60 }),
  ended({ practised: 45, todayMinutes: 5, practisedToday: true }),
  ended({ needed: 20, practised: 0 }),
  ended({ practised: 0 }),
  ended({ practised: 0, cards: { added: 12, learned: 6, planned: 12 } }),
  ended({ practised: 60, cards: { added: 12, learned: 8, planned: 12 } }),
  ended({ practised: 100, needed: 360, each: undefined }),
], [
  [M2, [0.25, 0.375], "3 of 8 practices done. Then the test."],
  [M2, [0.375, 0.375], "3 of 8 practices done. Then the test."],
  [M2, [0.25, 0.28125], "5 min today. 2 of 8 practices done. Then the test."],
  [M2, [0, 0], "One practice, then the test."],
  [M2, [0, 0], "8 practices, then the test."],
  [M2, [0, 0], "8 practices and 6 cards, then the test."],
  [M2, [0.375, 0.375], "3 of 8 practices done, 8 of 12 cards learned."],
  [M2, [100 / 360, 100 / 360], "1 h 40 min of 6 h practised. Then the test."],
]);
eq("…with the practice in: the cards that are left, or the test and its day; one practice is never \"all 1\"", [
  end({ practised: 160, cards: { added: 12, learned: 6, planned: 12 } })?.line,
  end({ practised: 160, test: T1 })?.line,
  end({ practised: 160, test: T0 })?.line,
  end({ practised: 160 })?.line,
  end({ practised: 20, needed: 20 })?.line,
  end({ practised: 160, each: undefined })?.line,
  ended({ needed: 0, cards: { added: 12, learned: 8, planned: 12 } }),
], ["All 8 practices done. 6 cards to learn, then the test.", "All 8 practices done. The test comes tomorrow.", "All 8 practices done. The test is on your list today.", "All 8 practices done. The test comes next.", "Practice done. The test comes next.", "Hours done. The test comes next.", [M2, [8 / 12, 8 / 12], "8 of 12 cards learned. Then the test."]]);
eq("…passed today, reached today, and a stage that waits", [
  ended({ passedToday: passedOne }),
  ended({ passedToday: passedOne, own: { minutes: 20, recurrence: "DAILY" } }),
  ended({ passedToday: { ...passedOne, n: 3, stage: { n: 1, of: 2 } }, milestone: null, standing: "Stage 2 of 2 is ready to plan" }),
  ended({ finished: true, milestone: null, passedToday: { ...passedOne, n: 3 } }),
  ended({ finished: true, milestone: null }),
  ended({ milestone: null, standing: "Stage 2 of 2 is ready to plan" }),
], [
  ["Milestone 1 of 3: Hang", [1, 1], "Passed today. Next: Hang for 30 s."],
  ["Step 1 of 3: Hang", [1, 1], "Done today. Next: Hang for 30 s."],
  ["Stage 1, milestone 3 of 3: Hang", [1, 1], "Passed today. Next: plan stage 2."],
  [null, [1, 1], "You reached it today."],
  null,
  [null, null, "Stage 2 of 2 is ready to plan."],
]);
eq("…a goal that is its own only step is not named twice", end({ own: { minutes: 20, recurrence: "DAILY" }, milestone: { key: "0.0", name: "Ten pull-ups", n: 1, of: 1 } })?.step, null);
eq("…on a hard day nothing unless it was done today, and then only what was done", [end({ practised: 60 }, { hard: true }), end({ milestone: null, standing: "Stage 2 of 2 is ready to plan" }, { hard: true }), end({ practised: 45, todayMinutes: 5, practisedToday: true }, { hard: true })?.line, end({ practised: 160, todayMinutes: 20, practisedToday: true, test: T1 }, { hard: true })?.line, end({ passedToday: passedOne }, { hard: true })?.line, end({ practised: 5, todayMinutes: 5 }, { hard: true })?.line], [null, null, "5 min today. 2 of 8 practices done.", "All 8 practices done.", "Passed today.", "5 min today."]);
eq("…what was ticked and is not on the page yet counts; its test ticked, nothing is said of what comes next", [ended({ practised: 40 }, { ahead: { minutes: 20, today: 20, tested: false } }), end({ practised: 40 }, { ahead: { ...NOTHING_AHEAD, minutes: 20 } })?.bar, end({ practised: 160 }, { ahead: { ...NOTHING_AHEAD, tested: true } })?.line], [[M2, [0.25, 0.375], "3 of 8 practices done. Then the test."], { before: 0.375, now: 0.375 }, "All 8 practices done."]);
eq("…a page of another day has no piece of today, and nothing passed today", [ended({ practised: 60, todayMinutes: 20, practisedToday: true, passedToday: passedOne }, { today: T1 }), end({ practised: 60, todayMinutes: 20, practisedToday: true }, { today: T1, hard: true })], [[M2, [0.375, 0.375], "3 of 8 practices done. Then the test."], null]);
check("…and no line says what was not done", ![{}, { practised: 60 }, { practised: 160 }, { needed: 0 }, { milestone: null, standing: "Stage 2 of 2 is ready to plan" }].some((o) => /missed|not today|only|lost|no practice/i.test(end(o)?.line ?? "")));
{
  const at = (d: string, status: string, minutes: number | null = null) => ({ status, minutes, day: new Date(`${d}T00:00:00Z`), slot: 0 });
  const p = practisedIn([at("2026-12-30", "DONE"), at(T0, "DONE_MVV", 30)], 20, T0);
  eq("today's minutes leave yesterday's out, and the small version is five", [p.minutes, p.now, p.last, practisedIn([at("2026-12-30", "DONE")], 20, T0).now, practisedIn([at(T0, "UNDONE")], 20, T0).now], [25, 5, T0, 0, 0]);
  const keys = ["0.0", "0.1"];
  const on = (a: object, b: object = {}) => passedTodayOf(open3, { [keys[0]]: a, [keys[1]]: b } as never, T0)?.n ?? null;
  const NOW = "2026-12-31T01:00:00.000Z";
  eq("passed today: by its test, in the life day, the last of them; never one marked as known, or passed before", [on({ passedAt: NOW }), on({ passedAt: NOW }, { passedAt: "2026-12-31T02:00:00.000Z" }), on({ passedAt: NOW, skipped: true }), on({ passedAt: "2026-12-30T16:59:00.000Z" }), on({ passedAt: "2026-12-30T17:01:00.000Z" }), on({})], [1, 2, null, null, 1, null]);
}
check("Today says what a tick did for the goal, in the same words, and its drawer has the goal", (read("src/components/today/TodayBoard.tsx").match(/sayGoal\(v\.goal, /g) ?? []).length === 3 && /pages=\{[^\n]*\}\s*mainGoal=\{mainGoal\}/.test(read("src/components/today/TodayBoard.tsx")));
check("a milestone marked by hand counts in This month at once", /if \(out\.ok\) invalidate\("activity"\);/.test(read("src/lib/goal-plan-server.ts")));
const sql = read("prisma/migrations/20270107000000_goal_main/migration.sql").replace(/--.*$/gm, "");
check("the migration adds one nullable column and one index, one main goal a user", /ADD COLUMN "mainAt" TIMESTAMPTZ\(3\);/.test(sql) && /CREATE UNIQUE INDEX[^;]*\("userId"\) WHERE "mainAt" IS NOT NULL;/.test(sql) && !/\b(DROP|DELETE|UPDATE|TRUNCATE|NOT NULL DEFAULT)\b/.test(sql) && (sql.match(/;/g) ?? []).length === 4);
check("change: under the row's lock, never over another tab's change, and its tasks in the same transaction", /changeOwnStepsCore[\s\S]*?\$transaction\([\s\S]*?FOR UPDATE[\s\S]*?began\[k\] !== stands\[k\][\s\S]*?tx\.goalPlan\.update\([\s\S]*?await retellTasks\(tx,/.test(server) && !/marks|mainAt|phase:/.test(/const changed = [\s\S]*?await retellTasks/.exec(server)![0]));
const goalPage = read("src/components/goals/GoalPage.tsx");
check("the road's styles: no motion of its own, and its marks stand in forced colours", !/animation|transition/.test(/the road \(GoalRoad[\s\S]*?what a passed milestone paid/.exec(read("src/components/goals/goals.css"))![0]) && /forced-colors: active/.test(read("src/components/goals/goals.css")));
check("a planning call that has just answered keeps its screen until the page it made is there", /goal\.phase === "SIZE" && !auto && !goal\.error && !runner\.began && !runner\.error;/.test(goalPage) && /run: \(cards\) => \{\s*setBegan\(true\);/.test(read("src/components/goals/useGoalRunner.ts")) && !/setBegan\(false\)/.test(read("src/components/goals/useGoalRunner.ts")));
check("change: saved over what the form opened with, and what is typed is kept until then", /const \[was\] = useState\(form\);/.test(goalPage) && /changeOwnSteps\(goal\.id, d, was\)/.test(goalPage) && /:change`\}/.test(goalPage));
check("a goal put away is no longer the main one", /archived \? \{ mainAt: null \} : \{\}/.test(read("src/lib/goal-plan-server.ts")));

check("the first goal claims the day only when no unfinished one is the main goal, and a failed read or a race changes nothing", /if \(!goalViewOf\(row, new Map\(\), now\)\.finished\) return false;/.test(server) && /err\.code === "P2002"\)[^\n]*\n\s*return false;/.test(server));
check("…at confirm, after the save, which stands whatever comes of it; and for a goal of the user's own", /if \(r\.ok\) await claimMainGoal\(userId, id\);\s*return shown\(r\);/.test(goals) && /main: await claimMainGoal\(userId, r\.value\.id, now\)/.test(server));
check("a practice has a small version and a test has none", /mvv: t\.kind === "p" \? `\$\{MIN_PRACTICE\} minutes of it` : null,/.test(server) && /practiceMinutesOf\(\{ \.\.\.i, estMinutes \}\)/.test(server) && /return practisedIn\(all, task\.estMinutes, today\);/.test(server));
check("the goals page puts an earned test on Today too", /testOwed\) after\(\(\) => syncGoalDaySafely\(userId, \{ restore: false \}\)\);/.test(read("src/app/library/goals/older/page.tsx")));

// ── the pay itself, on a ledger in memory ──
class Ledger {
  rows: LedgerRow[] = [];
  /** Answers one commit as another write getting in between would. */
  stale = 0;
  async events(_u: string, q: EventQuery): Promise<LedgerRow[]> {
    return this.rows.filter((r) => q.sources.includes(r.source) && (!q.from || r.day >= q.from) && (!q.to || r.day <= q.to) && (!q.keyPrefixes?.length || q.keyPrefixes.some((p) => r.dedupeKey?.startsWith(p))));
  }
  async units() {
    return new Map<string, number>();
  }
  async commit(userId: string, w: MomentumWrite): Promise<void> {
    if (this.stale-- > 0) throw new Error("division by zero");
    for (const x of w.guards) {
      if (x.kind !== "mintPaying") continue;
      const n = this.rows.filter((r) => r.source === "MP_MINT" && (r.qty ?? 0) > 0 && parseMintDetail(r.detail).reason === x.reason && r.day >= x.from && r.day <= x.to).length;
      if (n !== x.paying) throw new Error("division by zero");
    }
    const all: ActivityInput[] = [...w.events, ...w.mints.map((mint) => lifeMintData(userId, mint).event)];
    if (all.some((e) => this.rows.some((r) => r.dedupeKey === e.dedupeKey))) throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "fake" });
    for (const e of all) {
      const d = activityData(userId, e);
      this.rows.push({ id: `r${this.rows.length}`, day: (d.day as Date).toISOString().slice(0, 10), occurredAt: d.occurredAt as Date, source: d.source, sink: d.sink ?? "NONE", track: d.track ?? null, templateId: null, sourceId: d.sourceId ?? null, xp: Number(d.xp ?? 0), rawXp: null, qty: d.qty ?? null, countsForStreak: Boolean(d.countsForStreak), receipt: null, detail: d.detail ?? null, dedupeKey: d.dedupeKey ?? null });
    }
  }
}
async function pays() {
  const at = new Date("2026-12-31T01:00:00Z");
  const L = new Ledger();
  const payOf = (goal: GoalView, k: string, practised: number, store = L, now = at) => Pay.payMilestone("u", { goal, key: k, practised }, now, { store: store as unknown as MomentumStore, launchDay: "2026-10-12", moments: false });
  const first = g([done("Hang", 0), m({ key: "0.1", name: "Pull" })]);
  const both = g([done("Hang", 0), done("Pull", 1)], { finished: true });
  const keysOf = () => L.rows.map((r) => r.dedupeKey).join(" ");
  eq("pay: passed too early: no pay, no row", [await payOf(first, "0.0", 269), L.rows.length], [{ xp: 0, mp: 0, early: true }, 0]);
  eq("pay: …taken back, practised and passed again it is paid", await payOf(first, "0.0", 270), { xp: 80, mp: 12, early: false });
  const row1 = L.rows[0];
  eq("pay: its row says the milestone, counts for the day and belongs to the body", [row1.source, row1.sink, row1.track, row1.xp, row1.detail, row1.countsForStreak, row1.day, keysOf()], ["CHECKPOINT", "TRACK", "BODY", 80, "Hang", true, "2026-12-31", `cp:goal.${ID}.0.0 mp:LIFE_CHECKPOINT:goal.${ID}.0.0`]);
  eq("pay: paid once for ever: passed again, today or in a year, and never 'early' after it", [await payOf(first, "0.0", 540), await payOf(first, "0.0", 0), await payOf(first, "0.0", 540, L, new Date("2027-12-31T01:00:00Z")), L.rows.length], [null, null, null, 2]);
  eq("pay: the last one is the goal", [await payOf(both, "0.1", 540), L.rows[2].source, L.rows[2].detail], [{ xp: 250, mp: 50, early: false }, "MILESTONE", "Ten pull-ups"]);
  eq("pay: …the same milestone is not paid again when a step was added after it", await payOf(g([done("Hang", 0), done("Pull", 1), m({ key: "0.2" })]), "0.1", 540), null);
  eq("pay: …nor the first one when it is the last now", await payOf(g([done("Hang", 0)], { finished: true }), "0.0", 540), null);
  eq("pay: one still open, already known, or of a goal before momentum: nothing", [await payOf(first, "0.1", 540), await payOf(g([done("Hang", 0, { skipped: true })]), "0.0", 540, new Ledger()), await Pay.payMilestone("u", { goal: first, key: "0.0", practised: 540 }, at, { store: new Ledger() as unknown as MomentumStore, launchDay: null })], [null, null, null]);
  const five = g([0, 1, 2, 3].map((i) => done(`S${i}`, i)).concat(m({ key: "0.4" })));
  const W2 = new Ledger();
  const got: unknown[] = [];
  for (const i of [0, 1, 2]) got.push(await payOf(five, `0.${i}`, 540, W2));
  got.push(await payOf(five, "0.3", 540, W2, new Date("2027-01-31T01:00:00Z")));
  eq("pay: two in 30 days pay MP, a third only XP, and after 30 days MP again", got, [paid80, paid80, { xp: 80, mp: 0, early: false }, paid80]);
  const twice = new Ledger();
  const two = await Promise.all([payOf(first, "0.0", 540, twice), payOf(first, "0.0", 540, twice)]);
  eq("pay: two tabs at once: one pays, the other says nothing", [two.filter(Boolean).length, twice.rows.length], [1, 2]);
  const busy = new Ledger();
  busy.stale = 1;
  eq("pay: a write that got in between: it reads again and pays", await payOf(first, "0.0", 540, busy), paid80);
  const { sizePricedAs } = await import("../src/lib/tasks");
  const priced = (as: string, price?: string) => sizePricedAs(as, price, { tagTrack: "CRAFT", minutes: 20 });
  const [skill, study] = [priced("practise a skill", "study"), priced("study")];
  eq("price: a skill practised is priced as study is, its category and attributes its own", [[skill.band, skill.machineMinutes], skill.category, JSON.stringify(skill.composition) === JSON.stringify(priced("practise a skill").composition)], [[study.band, study.machineMinutes], "CREATIVE", true]);
  check("price: … which was half of it before", priced("practise a skill").band !== study.band);
}

// ── the pages ──
async function pages() {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const { SearchParamsContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
  const { GoalsHome } = await import("../src/components/goals/GoalsHome");
  const { GoalPage } = await import("../src/components/goals/GoalPage");
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const html = (el: ReturnType<typeof createElement>, qs = "") => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams(qs) as never }, el))).replace(/<!-- -->/g, "");
  const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
  const has = (h: string, parts: string[]) => parts.every((p, i) => h.includes(p) && (i === 0 || h.indexOf(p) > h.indexOf(parts[i - 1])));
  const home = (over: object) => html(createElement(GoalsHome, { goals: [], canPlan: false, main: null, elsewhere: false, ...over }));
  const none = home({});
  // Changed 2027-01: a new goal is one question and one button; how it is practised and its steps are a row each until tapped.
  check("home: with no goal the form is the page, its question first, and nothing is said of planning without a key", has(text(none), ["What do you want to be able to do?", "20 min, every day", "Change", "Add steps", "Start"]) && !/Gemini|Plan it for me|goal:|Tasks page|Steps, one on|How often|Start today/.test(none) && /<h2 class="gl-lead gl-ask"><label/.test(none), text(none));
  check("home: the two rows are buttons that say they are closed", (none.match(/<button type="button" class="gl-turn" aria-expanded="false">/g) ?? []).length === 2 && !/type="radio"|<textarea[^>]*>[\s\S]*<textarea/.test(none));
  const { OwnGoalForm: Own } = await import("../src/components/goals/OwnGoalForm");
  const { elementOf, elementWhere, mountHooks } = await import("./_hooks");
  const sentIn: Record<string, string>[] = [];
  const fresh = mountHooks(Own as unknown as (p: object) => unknown, { large: true, submitLabel: "Start", onSubmit: async (d: Record<string, string>) => (sentIn.push(d), null) }, (() => null) as never);
  type Row = { name: string; act?: string; open: boolean; onOpen: (on: boolean) => void; children: unknown };
  const folds = () => [/^\d+ min/, /step/].map((name) => elementWhere(fresh.tree(), (e) => typeof e.props.onOpen === "function" && name.test(String(e.props.name)))!.props as unknown as Row);
  const type = (id: string, value: string) => (elementWhere(fresh.tree(), (e) => String(e.props.id ?? "").endsWith(id))!.props.onChange as (e: unknown) => void)({ target: { value } });
  const closed = folds().map((f) => [f.name, f.act ?? null, f.open]);
  folds()[0].onOpen(true);
  folds()[1].onOpen(true);
  await new Promise((r) => setTimeout(r, 5));
  type("-g", "Run 5 km");
  type("-s", "Run 1 km\n\nRun 3 km");
  await new Promise((r) => setTimeout(r, 5));
  const written = folds().map((f) => [f.name, f.act ?? null, f.open]);
  const pace = renderToStaticMarkup(createElement("div", null, folds()[0].children as never));
  eq("home: each row says what it holds, and a goal of the body changes the first one by itself", [closed, written], [[["20 min, every day", "Change", false], ["Add steps", null, false]], [["20 min, every other day", "Change", true], ["2 steps", "Change", true]]]);
  // How long and how often are looked at once they are open.
  check("home: how long and how often are radio groups, one of each on", (pace.match(/role="radiogroup"/g) ?? []).length === 2 && (pace.match(/type="radio"/g) ?? []).length === 7 && (pace.match(/checked=""/g) ?? []).length === 2 && has(text(pace), ["How long each time", "How often", "Your body needs a day between."]));
  fresh.unmount();
  check("home: where the app can plan, the second way and what it takes", has(text(home({ canPlan: true })), ["Start", "Plan it for me", "Takes a few minutes. You check it before it starts."]));
  const other = (over: object) => ({ ...ownView({ goal: "Swim 400 m" }), id: "g2", main: false, ...over });
  const full = home({ goals: [steps, other({}), other({ id: "g3", goal: "Hold a plank", finished: true }), other({ id: "g4", goal: "Old goal", archived: true })], main: { main: mainOf({ goal: "Run 5 km", needed: 120, practised: 40, own: { minutes: 20, recurrence: "EVERY:2" } }), ready: 0, any: true }, elsewhere: true });
  check("home: the main goal leads large, with its meter in words and what comes next; then the others; the finished and put away ones folded", has(text(full), ["Your main goal", "Run 5 km", "Step 1 of 3: Run 1 km", "40 min of 2 h practised. Then the test.", "20 min of practice is on your list today.", "Go to Now", "Open the goal", "Other goals", "Swim 400 m", "Add a goal", "1 finished", "1 put away", "Goals you added on a Tasks page are on Today"]) && full.includes('role="meter"') && !full.includes("Hold a plank") && !full.includes("Old goal") && !full.includes("What do you want"), text(full));
  const lost = home({ goals: [steps] });
  check("home: when how far it is didn't load, the main goal still leads, with no figure", has(text(lost), ["Your main goal", "Run 5 km", "Step 1 of 3: Run 1 km", "Open the goal"]) && !lost.includes('role="meter"'), text(lost));
  check("home: only finished ones left: the form is the page again", has(text(home({ goals: [other({ finished: true })] })), ["What do you want to be able to do?", "1 finished"]));
  check("home: planned goals and no main one: how to choose it", text(home({ goals: [other({})] })).includes("None of these is in your day yet. Open one and tap Make it my main goal."));
  const day = (over: object = {}) => ({ practised: 40, session: { minutes: 20, recurrence: "EVERY:2" }, practice: T0, test: null, testOwed: false, today: T0, ...over });
  const page = (goal: GoalView, over: object = {}, qs = "") => text(html(createElement(GoalPage, { goal, usd: 0, day: day() as never, main: goal.goal, canPlan: true, ...over }), qs));
  const mine = page(steps);
  check("a goal of the user's own: its step, how far, the way to today's practice, what is done each time", has(mine, ["Run 5 km", "Step 1 of 3", "Run 1 km", "Your main goal, 20 min every other day", "40 min of 2 h practised.", "The practice is on Today.", "Go to Now", "Each time", "Run slowly", "as soon as you can do it", "I can do this now", "The whole road: 3 steps", "You are here · 2 h"]), mine);
  // ── the road ──
  const road = (goal: GoalView, over: object = {}) => {
    const h = html(createElement(GoalPage, { goal, usd: 0, day: day() as never, main: goal.goal, canPlan: true, ...over }));
    return h.slice(h.indexOf('<ol class="gl-road"'), h.indexOf("</ol>", h.indexOf('<ol class="gl-road"')) + 5);
  };
  const states = (h: string) => [...h.matchAll(/<li class="gl-stop([^"]*)" data-s="(\w+)"/g)].map((x) => `${x[2]}${x[1].includes("gl-flag") ? " flag" : ""}`);
  const r1 = road(ownView({}, { "0.0": at1 }), { day: day({ practised: 30 }) });
  eq("road: a stop for each step; the last is the goal, under the flag, in the user's own words and only once", [states(r1), (text(r1).match(/run 5 ?km/gi) ?? []).join()], [["done", "now", "later flag"], "Run 5 km"]);
  check("road: a list with its heading; the step you are on is the current one and its ring is as full as its practice", /<ol class="gl-road" aria-labelledby="gl-road">/.test(r1) && (r1.match(/aria-current="step"/g) ?? []).length === 1 && /data-s="now" aria-current="step"><span class="gl-node" aria-hidden="true" style="--v:0.25"/.test(r1), r1);
  check("road: what is drawn is also said, a done step opens to its way back, and the one open above does not open twice", has(text(r1), ["Run 1 km", "Done · 2 h", "Not done after all", "Run 3 km", "You are here · 2 h", "Run 5 km"]) && (r1.match(/<details/g) ?? []).length === 2);
  const r2 = road(stored);
  eq("road: a planned goal has its milestones, then the goal itself after them", [states(r2), has(text(r2), ["Hang", "Pull", "Ten pull-ups"])], [["done", "now", "later flag"], true]);
  const staged = { ...stored, stages: [stored.stages[0], { name: "Two", hours: 30, weeks: null, uses: [{ stage: 1, what: "grip" }], teaches: ["swing", "hold"], state: "later", milestones: null }] } as GoalView;
  const r3 = text(road(staged));
  check("road: stages: each named over its milestones, one not planned yet is a stop with what it teaches", has(r3, ["Stage 1: One", "Hang", "Pull", "Two", "Stage 2 · 30 hours", "Uses stage 1 (grip)", "swing, hold. Its milestones are planned when you reach it.", "Ten pull-ups"]), r3);
  const twelve = (at: number) => ownView({ steps: Array.from({ length: 11 }, (_, i) => `Step number ${i + 1}`).join("\n") }, Object.fromEntries(Array.from({ length: at }, (_, i) => [`0.${i}`, at1])));
  const long = road(twelve(5));
  check("road: over seven, the far ones fold and say how many they are; the goal always shows", has(text(long), ["3 before, done", "Step number 4", "Step number 5", "Step number 6", "Step number 7", "Step number 8", "3 more to come", "Run 5 km"]) && !text(long).includes("Step number 3") && page(twelve(5)).includes("Show all 12") && /aria-expanded="false"/.test(html(createElement(GoalPage, { goal: twelve(5), usd: 0, day: null, main: null }))), text(long));
  eq("road: which stops show: five round where you are, whole when it is short or asked for, and never one alone folded", [roadParts(ROAD_MAX, 3), roadParts(12, 0), roadParts(12, 3), roadParts(12, 11), roadParts(12, 5, true), roadParts(0, 0)].map((ps) => ps.map((p) => `${p.folded ? "~" : ""}${p.from}-${p.to}`).join(" ")), ["0-6", "0-4 ~5-11", "0-5 ~6-11", "~0-6 7-11", "0-11", ""]);
  const eight = road(ownView({ steps: Array.from({ length: 8 }, (_, i) => `Step number ${i + 1}`).join("\n") }));
  check("road: eight steps, the last one the goal: the far ones fold here too", has(text(eight), ["more to come"]) && !text(eight).includes("Step number 7"), text(eight));
  const short = (over: Partial<MainGoal>) => html(createElement(GoalRoad, shortRoad(mainOf({ practised: 180, ...over }))));
  const s1 = short({ milestone: { key: "0.1", name: "Pull", n: 2, of: 3 }, near: { before: "Hang", after: "Ten" } });
  const s2 = short({ milestone: { key: "0.2", name: "Ten", n: 3, of: 3 }, near: { before: "Pull", after: null } });
  eq("road, short: the stop before, the one under way, the next; with none after it, the goal", [[states(s1), text(s1).trim()], [states(s2), text(s2).trim()]], [[["done", "now", "later"], "Hang Done Pull You are here Ten Next"], [["done", "now", "later flag"], "Pull Done Ten You are here Ten pull-ups"]]);
  const s3 = short({ milestone: { key: "0.2", name: "Ten", n: 3, of: 3 }, near: { before: "Pull", after: null }, stage: { n: 1, of: 3 } });
  eq("road, short: the last milestone of a stage that is not the last: the next stage comes next, not the goal", [states(s3), text(s3).trim()], [["done", "now", "later"], "Pull Done Ten You are here Stage 2 Next"]);
  check("…named, with nothing to open", /<ol class="gl-road" aria-label="Where you are on the road">/.test(s1) && !/<details|<button/.test(s1) && /--v:0\.5/.test(s1));
  // ── what it pays ──
  const paysPage = (pays: object | null) => page(steps, { day: day({ pays }) });
  check("the goal's page says what passing pays under the step you are on, and nothing when it was paid before", has(paysPage({ xp: 80, mp: 12, after: 60 }), ["Step 1 of 3", "Run 1 km", "Passing pays 80 XP and 12 MP, after 1 h of practice.", "Your main goal"]) && !paysPage(null).includes("Passing pays"));
  check("…and one that was paid before says so", page(steps, { day: { ...day({ pays: null }), paidBefore: true } }).includes("This step was paid before, so passing it pays no extra."));
  const goalPage = read("src/components/goals/GoalPage.tsx");
  // ── its test, tried and not passed, and what a step gave (2027-01) ──
  const canTry = (over: object, main = true) => page({ ...steps, main } as GoalView, { day: day(over) }).includes("I tried, not yet");
  eq("a test can be tried and not passed from the day it is due, on the main goal alone", [canTry({ test: T0 }), canTry({ test: addDays(T0, -2) }), canTry({ test: addDays(T0, 1) }), canTry({ test: null }), canTry({ test: T0 }, false)], [true, true, false, false, false]);
  const ctx = ((c: unknown) => (c === AppRouterContext ? router : new URLSearchParams())) as never;
  // Where the keyboard goes: to what the try said, and after its Undo back to the button.
  const focused: string[] = [];
  const g = globalThis as { document?: unknown };
  const before = g.document;
  g.document = { querySelectorAll: () => ["goal-tried", "goal-try"].map((focus) => ({ dataset: { focus }, matches: () => false, focus: () => focused.push(focus) })) };
  const whole1 = mountHooks(GoalPage as unknown as (p: object) => unknown, { goal: steps, usd: 0, day: day({ test: T0 }), main: "Run 5 km", canPlan: true }, ctx);
  const ready = elementOf(whole1.tree(), "Ready")!;
  const shell = mountHooks(ready.type as (p: object) => unknown, ready.props, ctx);
  const onJust = (j: object) => (elementWhere(shell.tree(), (e) => typeof e.props.onJust === "function")!.props.onJust as (j: object) => void)(j);
  const section = (label: string) => elementWhere(shell.tree(), (e) => e.type === "section" && e.props["aria-label"] === label);
  onJust({ title: "Step 1 of 3 done", paid: ["Test, +20 XP", "+80 XP, +12 MP"], find: { k: "object", id: "running-boot", title: "Walking boot", sub: "For your Running and walking shelf, 1 of 8", art: "/chest/v2/running-boot.webp", text: null, material: null, crest: null } });
  const gave = section("Just passed");
  const gaveHtml = gave ? html(gave as never) : "";
  check("a passed step shows what it paid and the object it gave, with its picture and the way to its shelf", has(gaveHtml, ["Step 1 of 3 done", 'class="gl-find" href="/you/collection"', "/chest/v2/running-boot.webp", "Walking boot", "For your Running and walking shelf, 1 of 8"]) && !gaveHtml.includes("Undo"), gaveHtml);
  onJust({ title: "Not yet, and that is fine", paid: ["+15 XP for trying", "The test comes back on Tuesday. Practise until then."], undo: async () => ({ ok: true, value: null }) });
  const his = section("Your try");
  const undoTry = elementWhere(his, (e) => typeof e.props.onClick === "function" && e.props.children === "Undo");
  check("a try says what it paid and when the test comes back, with Undo", his !== null && has(text(html(his as never)), ["Not yet, and that is fine", "+15 XP for trying", "The test comes back on Tuesday. Practise until then.", "Undo"]) && section("Just passed") === null);
  (undoTry!.props.onClick as () => void)();
  await new Promise((r) => setTimeout(r, 20));
  check("…and once undone it is gone", section("Your try") === null);
  eq("…with the keyboard on what was said, then back on the button", focused, ["goal-tried", "goal-try"]);
  shell.unmount();
  whole1.unmount();
  g.document = before;
  check("on a hard day neither the object nor the try's figure is shown there", /if \(r\.ok && !quietDay\(\)\) find = r\.value\.pay\?\.find;/.test(goalPage) && /words\.earned && !quietDay\(\) \? \[words\.earned\] : \[\]/.test(goalPage));
  check("a pass on the goal's page plays its new level too, and says what the test's own tick paid", /presentAll\(r\.value\.celebrations\);\s*playSmall\(r\.value\.celebrations\);/.test(goalPage) && /r\.value\.tick \? `Test, \$\{paidXp\(r\.value\.tick\)\}`/.test(goalPage));
  const offers = (x: string) => x.includes("Change the steps");
  check("…its steps can be changed until the last is done; a planned goal's can't", offers(mine) && offers(page(whole)) && offers(page(ownView({}, { "0.0": at1 }))) && !offers(page(ownView({ steps: "" }, { "0.0": at1 }))) && !offers(page({ ...steps, archived: true })) && !offers(page(stored)));
  const { OwnGoalForm } = await import("../src/components/goals/OwnGoalForm");
  const filled = html(createElement(OwnGoalForm, { initial: formOf()!, keep: "k", submitLabel: "Save", stepsHint: "Your goal comes last by itself.", onSubmit: async () => null, onCancel() {} }));
  check("…the form is filled from the goal", has(filled, [">Run 5 km</textarea>", ">Run 1 km\nRun 3 km\nrun 5km</textarea>", "Your goal comes last by itself.", ">Run slowly</textarea>", "Save", "Cancel"]) && !filled.includes("Start today") && /checked="" value="20"/.test(filled) && /checked="" value="EVERY:2"/.test(filled), filled);
  const formWith = (over: object) => html(createElement(OwnGoalForm, { initial: { ...formOf()!, ...over }, submitLabel: "Start today", onPlan() {}, onSubmit: async () => null, onCancel() {} } as never));
  check("…under the steps, a quiet line says the goal comes after them, only when it will; the field is described by it", has(text(formWith({ steps: "Run 1 km\nRun 3 km" })), ["Run 3 km", "Then the goal itself: Run 5 km", "What will you do each time?"]) && /aria-describedby="[^"]+-a"/.test(formWith({ steps: "Run 1 km" })) && ![filled, formWith({ steps: "" })].some((h) => h.includes("Then the goal itself")));
  const example = [/placeholder="(Run 5 km[^"]*)"/.exec(none)?.[1], /placeholder="(Run 1 km[^"]*)"/.exec(formWith({}))?.[1]];
  eq("…and the form's own example reads well with it", [example, O.goalAfter(example[0], example[1])], [["Run 5 km without stopping", "Run 1 km\nRun 3 km"], "Run 5 km without stopping"]);
  const { GoalForm } = await import("../src/components/goals/GoalForm");
  const heavyForms = [formWith({ goal: "kill myself" }), formWith({ steps: "Run 1 km\nI want to die" }), formWith({ practice: "I want to die" }), html(createElement(GoalForm, { initial: { goal: "kill myself", level: "", hoursPerWeek: "", weeks: "" }, submitLabel: "Plan it", onSubmit: async () => null, onCancel() {} } as never))];
  check("a goal about wanting to die: people to talk to, no save and no plan, the words kept", heavyForms.every((h) => has(text(h), ["You don't have to sort it alone.", "Lifeline 13 11 14", "000 in an emergency", "A GP can help too", "Nothing is saved or sent. Your words stay here.", "Cancel"]) && !/type="submit"|Start today|Plan it/.test(h) && !h.includes("Then the goal itself")) && !text(formWith({})).includes("Lifeline"), text(heavyForms[3]));
  const one = page(whole);
  check("…with no steps: its practice, and no list of one", has(one, ["Run 5 km", "Your practice", "20 min every other day", "I can do this now"]) && !/whole road|Step 1|of 1/.test(one), one);
  check("…and no milestone, zero card, long fraction or empty part on either", [mine, one].every((x) => !/milestone|\b0 cards|cards|\d\.\d|Topics|Practise,|I know this/i.test(x)), `${mine} | ${one}`);
  const reached = page(ownView({ steps: "" }, { "0.0": at1 }));
  check("…reached: said once, and it can be taken back", has(reached, ["Goal reached", "You did what you set out to do.", "Not done after all"]) && !/whole road/.test(reached), reached);
  check("…beside another main goal: the tap that swaps them", page({ ...steps, main: false }, { main: "Ten pull-ups" }).includes("Puts its practice on Today, 20 min every other day, in place of"));
  const unplanned = goalViewOf({ id: ID, goal: "Run 5 km", level: "", hoursPerWeek: null, weeks: null, phase: "SIZE", stage: 0, plan: {}, marks: {}, fieldName: null, fieldId: null, busyUntil: null, error: null, archivedAt: null, mainAt: null }, new Map(), new Date());
  eq("a goal typed in + waits to be opened for its steps", standingOf(unplanned), "Open it to add its steps");
  check("…opened, it offers both ways and starts nothing by itself", has(page(unplanned), ["This goal has no steps yet.", "Start today", "Plan it for me"]) && !page(unplanned).includes("Reading your goal"), page(unplanned));
  check("…only the own way without a key", !page(unplanned, { canPlan: false }).includes("Plan it for me"));
  check("…asked to be planned, or being read in another tab, it is read", page(unplanned, {}, "plan=1").includes("Reading your goal") && page({ ...unplanned, busy: true }).includes("Reading your goal"));
  const stopped = (over: object) => page({ ...unplanned, error: "Gemini didn't answer.", ...over });
  check("planning stopped before a stage stands: the user's own steps are a way out; in a later stage they are not", stopped({}).includes("Use my own steps") && stopped({ phase: "LADDER", planning: 0 }).includes("Use my own steps") && !stopped({ phase: "LADDER", planning: 1 }).includes("Use my own steps"));
  const asked = page({ ...unplanned, phase: "ASK", size: { status: "HARD", lines: [{ text: "Learn how running works", options: [] }] } } as never);
  check("…and beside a question or a suggested goal", asked.includes("Use my own steps") && asked.includes("Reword the goal"), asked);
}

void pays()
  .catch((e) => check("the pay runs", false, String((e as Error).stack ?? e)))
  .then(pages)
  .catch((e) => check("the pages draw", false, String((e as Error).stack ?? e)))
  .then(finish);
function finish() {
  console.log(`\ngoal-day-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
