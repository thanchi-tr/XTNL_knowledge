/**
 * The head start (src/lib/head-start.ts): what was reached makes a goal close to it ask for a little less practice and pay
 * a little more. Pure; what the database does with it is in goal-day-rehearse.ts.
 *
 *   npx tsx scripts/head-start-check.ts
 */
import { readFileSync } from "node:fs";
import type { CollectFacts, TopicId } from "../src/lib/collection-types";
import { payAfter, practiceMinutes, sessionOf, testEarned, withHead } from "../src/lib/goal-day";
import { HEAD_NEXT, goalMomentOf, headWords, paidIn } from "../src/lib/goal-words";
import { goalViewOf, type GoalView } from "../src/lib/goal-view";
import { ownPlanOf } from "../src/lib/goal-own";
import { HEAD_MOST, headOf, headOfGoal, headShare, headsByTopic, reachedOf } from "../src/lib/head-start";
import { kinOf, kinOfTopic } from "../src/lib/topic-kin";
import { RANK_AT, TOPIC_IDS } from "../src/lib/topics";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const D = "2027-01-20";
const NO_CHOICES = { goals: new Map(), fields: new Map() };
const goal = (id: string, words: string, o: Partial<CollectFacts["goals"][number]> = {}): CollectFacts["goals"][number] => ({ id, fieldId: null, goal: words, field: null, family: null, theme: null, own: null, main: false, marks: {}, ...o });
const facts = (o: Partial<CollectFacts>): CollectFacts => ({ tasks: [], cards: [], sessions: [], goals: [], places: { n: 0, deeds: 0, days: null }, backs: [], checks: [], quotes: [], ...o });
const practice = (id: string, deeds: number): CollectFacts["tasks"][number] => ({ title: "Practise", category: "STUDY", key: `gl:${id}:0-0:p`, n: 1, deeds, minutes: deeds * 10, days: null });

// ── How much ──
eq("nothing behind you, nothing off; then 4, 6.5, 8, 8.5, 9%, each one less than the one before", [0, 1, 2, 3, 4, 5].map(headShare), [0, 0.04, 0.065, 0.08, 0.085, 0.09]);
check("never more than 10%, however much was done", [10, 100, 1e6].every((n) => headShare(n) === HEAD_MOST) && HEAD_MOST === 0.1);
check("related counts the same both ways, a topic is all of itself, and nothing under 20% counts", TOPIC_IDS.every((a) => TOPIC_IDS.every((b) => kinOf(a, b) === kinOf(b, a) && (a === b && a !== "path" ? kinOf(a, b) === 1 : kinOf(a, b) === 0 || (kinOf(a, b) >= 0.2 && kinOf(a, b) <= 0.8)))));
check("a goal of no known topic is related to nothing, another such goal neither", TOPIC_IDS.every((a) => kinOf("path", a) === 0) && kinOfTopic("path").length === 0);
eq("running: sport first, then strength, then places; music stands alone", [kinOfTopic("running").map((k) => `${k.id} ${k.kin}`), kinOfTopic("music")], [["sport 0.45", "strength 0.3", "places 0.2"], []]);
check("no pair is written twice", new Set(readFileSync("src/lib/topic-kin.ts", "utf8").match(/\["\w+", "\w+"\]/g)!.map((p) => p.match(/\w+/g)!.sort().join())).size === 29);

// ── The user's own example: two languages, then a third ──
const PASSED = { finished: true, marks: { "0.0": { passedAt: "2026-12-01" }, "0.1": { passedAt: "2027-01-02" } } };
const paid = (id: string) => `ms:goal.${id}.0.1`;
const LANG = [goal("es", "Speak Spanish", PASSED), goal("fr", "Speak French", PASSED), goal("it", "Speak Italian"), goal("run", "Run 5 km")];
const langs = facts({ goals: LANG });
const of = (id: string, ids: string[], f = langs) => headOfGoal(id, f, D, new Set(ids.map(paid)), NO_CHOICES);
eq("the first language has none, the second 4%, the third 6.5%", [of("es", []), of("fr", ["es"])?.share, of("it", ["es", "fr"])?.share], [null, 0.04, 0.065]);
eq("it says what gives it", headWords(of("it", ["es", "fr"])!), "6.5% more XP: you reached “Speak Spanish” and you reached “Speak French”.");
eq("…and the practices it takes off", [1, 2].map((fewer) => headWords({ share: 0.06, why: ["you know Music"], fewer })), ["1 practice fewer and 6% more XP: you know Music.", "2 practices fewer and 6% more XP: you know Music."]);
eq("a language does nothing for a run, and a goal nothing for itself", [of("run", ["es", "fr"]), of("es", ["es"])], [null, null]);
const reached = (o: Partial<CollectFacts["goals"][number]>, ...keys: string[]) => reachedOf({ goals: [goal("es", "Speak Spanish", { ...PASSED, ...o })] }, new Set([...keys, null]), NO_CHOICES).length;
eq("reached: finished, and its last step paid, as the goal or once as a step", [reached({}, paid("es")), reached({}, "cp:goal.es.0.1")], [1, 1]);
eq("…not when it is taken back, or passed too early to be paid, or only an earlier step was paid, or another goal", [reached({ finished: false }, paid("es")), reached({}), reached({}, "cp:goal.es.0.0"), reached({}, paid("esp"), "ms:LINEAGE")], [0, 0, 0, 0]);
eq("…a last step already known asks for the one before it", [reached({ marks: { ...PASSED.marks, "0.1": { passedAt: "2027-01-02", skipped: true } } }, "cp:goal.es.0.0"), reached({ marks: { "0.0": { passedAt: "2027-01-02", skipped: true } } }, "cp:goal.es.0.0")], [1, 0]);

// ── What was done, without a goal reached ──
const deeds = (n: number): Partial<Record<TopicId, number>> => ({ music: n });
eq("120 and 300 things done in a topic count one each, fewer count none", [119, 120, 299, 300, 9000].map((n) => headOf("music", deeds(n), [])?.share ?? 0), [0, 0.04, 0.04, 0.065, 0.065]);
check("…they are its last two ranks", RANK_AT[4] === 120 && RANK_AT[5] === 300);
const from = (topic: TopicId, other: TopicId) => headOf(topic, { [other]: 120 }, []);
eq("the closer the topic, the more: itself, 45, 30 and 20% related, and not", (["running", "sport", "strength", "places", "music"] as const).map((t) => from("running", t)?.share ?? 0), [0.04, 0.02, 0.015, 0.01, 0]);
eq("it says how closely", [from("sport", "running")?.why, headOf("sport", {}, [{ id: "r", goal: "Run 5 km", topic: "running" }])?.why, from("sport", "sport")?.why], [["you know Running and walking, 45% related"], ["you reached “Run 5 km”, 45% related"], ["you know Sport"]]);
check("for every pair of topics a closer one never gives less, and one that is not related gives nothing", TOPIC_IDS.every((a) => TOPIC_IDS.every((b) => TOPIC_IDS.every((c) => kinOf(a, b) < kinOf(a, c) || (from(a, b)?.share ?? 0) >= (from(a, c)?.share ?? 0)) && (kinOf(a, b) > 0) === (from(a, b) !== null))));
const own = facts({ goals: [goal("g", "Learn guitar", { fieldId: "f", main: true }), goal("h", "Learn piano")], tasks: [practice("g", 400)], cards: [{ domain: "Music", field: "Guitar", fieldId: "f", gone: false, n: 5000, days: null }] });
eq("a goal's own practice and cards never make it easier; they do the next one", [of("g", [], own), of("h", [], own)?.share], [null, 0.065]);
const runs = (mine: string | null) => facts({ goals: [goal("r5", "Run 5 km"), goal("r10", "Run 10 km")], sessions: [{ kind: "RUN", goal: mine, n: 40, deeds: 120, days: null }] });
eq("…nor do the runs that were its practice; other runs do, and they help the next goal", [of("r5", [], runs("r5")), of("r10", [], runs("r5"))?.share, of("r5", [], runs(null))?.share], [null, 0.04, 0.04]);
eq("the shelves say the same of a new goal", [headsByTopic(langs, { deeds: {} }, [paid("es")], NO_CHOICES).language, headsByTopic(langs, { deeds: {} }, [paid("es")], NO_CHOICES).strength], [0.04, undefined]);
check("nothing a chest gave is ever asked for", !/wonOf|from "\.\/finds"/.test(readFileSync("src/lib/head-start.ts", "utf8")));

// ── What it does to a goal ──
const plan = { size: null, own: { as: "SKILL", minutes: 20, recurrence: "DAILY", practice: "" }, stages: [{ name: "All", hours: 12, teaches: [], reaches: [], uses: [] }], ladders: [{ milestones: [0, 1].map((n) => ({ name: `Step ${n}`, topics: [], buildsOn: [], hours: 6, cards: 0, practice: { hours: 6, task: "Play.", check: "" }, test: { task: "Play it.", pass: "" } })) }] };
const rowOf = (marks: object) => ({ id: "h", goal: "Learn piano", level: "", hoursPerWeek: null, weeks: null, phase: "READY", stage: 1, plan, marks, busyUntil: null, error: null, archivedAt: null, mainAt: new Date(0), fieldName: "Piano", fieldId: null }) as unknown as Parameters<typeof goalViewOf>[0];
const view = (marks: object = {}): GoalView => goalViewOf(rowOf(marks), new Map(), new Date("2027-01-20T02:00:00Z"));
const plain = view();
const eased = withHead(plain, { share: 0.06, why: ["you know Music"] });
const [was, is] = [plain, eased].map((g) => g.stages[0].milestones![0]);
const ticks = (m: NonNullable<GoalView["stages"][number]["milestones"]>[number]) => { let n = 0; while (!testEarned(m, n * 20)) n++; return n; };
eq("two steps of 18 practices at 6%, 2 of 36: one fewer each; a practice is as long as it was, and the test is the same", [ticks(was), ...eased.stages[0].milestones!.map(ticks), eased.head?.fewer, sessionOf(eased, is), is.test], [18, 17, 17, 2, sessionOf(plain, was), was.test]);
eq("the meter and the pay follow it", [practiceMinutes(is), payAfter(practiceMinutes(is))], [340, 170]);
// The user's own steps, as the app plans them: whole practices really go, whatever the rhythm, and never more than a slight part.
const mine = (steps: number, minutes: number, recurrence: "DAILY" | "EVERY:2", share: number, marks: object = {}) => {
  const p = ownPlanOf({ goal: "Learn piano", steps: Array.from({ length: steps }, (_, i) => `Step ${i + 1}`), minutes, recurrence, practice: "" });
  const g = goalViewOf({ ...rowOf(marks), plan: p } as never, new Map(), new Date("2027-01-20T02:00:00Z"));
  const count = (v: GoalView) => v.stages.flatMap((st) => st.milestones ?? []).reduce((n, m) => n + Math.ceil(practiceMinutes(m) / minutes), 0);
  const w = withHead(g, { share, why: ["x"] });
  return { all: count(g), off: count(g) - count(w), says: w.head!.fewer, asks: w.stages.flatMap((st) => st.milestones ?? []).map(practiceMinutes), least: Math.min(...w.stages.flatMap((st) => st.milestones ?? []).map(practiceMinutes)) };
};
const every = [1, 2, 3, 5].flatMap((n) => [5, 20, 45].flatMap((min) => (["DAILY", "EVERY:2"] as const).flatMap((r) => [0.02, 0.04, 0.06, 0.08, 0.09, 0.1].map((s) => ({ ...mine(n, min, r, s), s })))));
const fair = (x: (typeof every)[number]) => x.off === x.says && x.off === Math.round(x.s * x.all + 1e-9) && x.least > 0;
check("in the user's own steps the share of all the practices goes, in whole ones, as the page says", every.every(fair), every.find((x) => !fair(x)));
eq("…three steps of 10: none at 1% (only its XP), one at 2 and 4%, two at 6.5%, three at 10%", [0.01, 0.02, 0.04, 0.065, 0.1].map((s) => mine(3, 20, "DAILY", s).off), [0, 1, 1, 2, 3]);
const minutesOf = (steps: number, share: number) => mine(steps, 20, "DAILY", share).asks;
const SHARES = Array.from({ length: 21 }, (_, i) => i / 200);
check("a larger share never makes any step longer, nor does a step added at the end", [1, 2, 3, 5, 8, 12].every((n) => SHARES.every((s, i) => minutesOf(n, s).every((m, k) => (i === 0 || m <= minutesOf(n, SHARES[i - 1])[k]) && minutesOf(n + 1, s)[k] <= m))));
const planned = (stages: number, share: number) => {
  const ladder = { milestones: [4, 4, 11 / 3].map((h, n) => ({ name: `M ${n}`, topics: [], buildsOn: [], hours: h, cards: 0, practice: { hours: h, task: "Play.", check: "" }, test: { task: "Play it.", pass: "" } })) };
  const p = { ...plan, stages: Array.from({ length: 2 }, () => plan.stages[0]), ladders: Array.from({ length: stages }, () => ladder) };
  return withHead(goalViewOf({ ...rowOf({}), plan: p } as never, new Map(), new Date("2027-01-20T02:00:00Z")), { share, why: ["x"] }).stages.map((st) => (st.milestones ?? []).map(practiceMinutes));
};
check("a stage planned later changes nothing in the one before it", SHARES.every((s) => JSON.stringify(planned(1, s)[0]) === JSON.stringify(planned(2, s)[0])));
eq("…none is promised for a step already passed", mine(3, 20, "DAILY", 0.04, { "0.0": { passedAt: "2027-01-01" } }).says, 0);
check("with none, or unread, the goal is as it was", withHead(plain, null) === plain && withHead(plain, undefined) === plain);

// ── What a reached goal says ──
const done = withHead(view({ "0.0": { passedAt: "2027-01-01" }, "0.1": { passedAt: "2027-01-19" } }), null);
const moment = (early: boolean, helps = true) => goalMomentOf(done, "0.1", 360, { xp: early ? 0 : 120, mp: early ? 0 : 50, early }, helps)!;
check("a goal reached says what it does for the next one; its pay stays the last line", moment(false).facts.lines!.includes(HEAD_NEXT) && paidIn([{ dedupeKey: "goal-step:h:0.1", facts: moment(false).facts } as never]) !== null);
check("one passed too early to count does not, nor does a step", !moment(true).facts.lines!.includes(HEAD_NEXT) && !goalMomentOf(view({ "0.0": { passedAt: "2027-01-01" } }), "0.0", 360, { xp: 40, mp: 12, early: false }, true)!.facts.lines!.includes(HEAD_NEXT));
check("…nor a goal of no known topic: nothing is close to it", !moment(false, false).facts.lines!.includes(HEAD_NEXT));

console.log(`\nhead-start-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
