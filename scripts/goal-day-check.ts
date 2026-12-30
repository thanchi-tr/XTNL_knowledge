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
import type { GoalView, MilestoneView } from "../src/lib/goal-view";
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

// ── on Now ──
const row = (id: string, captureKey: string | null) => ({ lane: "today", state: "open", late: false, estMinutes: 10, template: { id, title: id, captureKey, recurrence: captureKey ? "DAILY" : null, compulsory: false }, streakDays: 0 });
const board = { today: "2026-12-31", must: [], todayRows: [row("post", null), row("goal", key)] };
const items = itemsOf({ board: board as never, askMood: false, askWeigh: false, cards: 3, work: [], picked: [], nowMs: 0 });
eq("Now: after the cards, before the other tasks, and named", [items.map((i) => i.title), items[1].note], [["3 cards to review", "goal", "post"], "Your goal, 10 min"]);

// ── pins ──
const server = read("src/lib/goal-day-server.ts");
check("no model is called, nothing is deleted", !/gemini|callGemini|applySizing|\.delete/i.test(server));
check("a ticked test passes its milestone, its Undo takes that back", /t\.completedAt \? "passed" : "undo"/.test(server));
const tasks = read("src/app/actions/tasks.ts");
check("every tick and Undo tells the goal, before the page is read again", (tasks.match(/await afterGoalTick\(/g) ?? []).length === 4);
check("…and never fails the tick", /export async function afterGoalTick[\s\S]*?try \{[\s\S]*?catch/.test(server));
const goals = read("src/app/actions/goals.ts");
check("marking a milestone, putting a goal away and picking the main one bring Today in line", (goals.match(/syncGoalDaySafely\(|setMainGoalCore\(/g) ?? []).length === 3);
check("no model sizes a goal's task: not on the board, not by Resize, not by the job", [read("src/lib/tasks.ts"), read("src/lib/life-sizing.ts"), read("src/components/today/TaskDrawer.tsx")].every((s) => /isGoalTaskKey\(/.test(s)) && (read("src/lib/tasks.ts").match(/isGoalTaskKey\(/g) ?? []).length === 2);
const sql = read("prisma/migrations/20270107000000_goal_main/migration.sql").replace(/--.*$/gm, "");
check("the migration adds one nullable column and one index, one main goal a user", /ADD COLUMN "mainAt" TIMESTAMPTZ\(3\);/.test(sql) && /CREATE UNIQUE INDEX[^;]*\("userId"\) WHERE "mainAt" IS NOT NULL;/.test(sql) && !/\b(DROP|DELETE|UPDATE|TRUNCATE|NOT NULL DEFAULT)\b/.test(sql) && (sql.match(/;/g) ?? []).length === 4);
check("a goal put away is no longer the main one", /archived \? \{ mainAt: null \} : \{\}/.test(read("src/lib/goal-plan-server.ts")));

console.log(`\ngoal-day-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
