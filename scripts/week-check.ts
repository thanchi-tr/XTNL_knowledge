/**
 * "Your week" (/today/week): `npm run week:check`. No database, no network, no model.
 *
 *   §1 which week, and the sentence at its top, the first that is true
 *   §2 what was done: only what is there, and compared only when it is as much or more, over the same weekdays
 *   §3 the goal's line, its bar and its steps
 *   §4 how it felt, and a hard week, which asks for nothing
 *   §5 the question and the note: one row a week, no XP, never a line for people to talk to
 *   §6 the page, rendered: its order, the empty page's one line and one button, and the words it never uses
 *   §7 the page's own reads, the guided run before Duty, and where what was felt never goes
 *
 * Usage:  npx tsx scripts/week-check.ts
 */
import "./_no-model";
import { readFileSync } from "node:fs";
import Module from "node:module";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addDays, todayKey, weekKeyOf, weekStartKeyOf, type DayKey } from "../src/lib/life-day";
import { needsPeople } from "../src/lib/mind-support";
import { monthOf } from "../src/lib/mind";
import { reviewedWeek, weekNoteEventInput, weekReviewNotice } from "../src/lib/rituals";
import { HARD_QUESTION_NOTE, WEEK_NOTE_MAX, askedWeekOf, feltLineOf, hardWeekOf, noteWeeksOf, passedStepsOf, weekHref, weekNoteKey, weekNoteText, weekViewOf, type WeekInput, type WeekView } from "../src/lib/week-view";
import { WEEK_CASES, WEEK_TODAY, check as felt, factsOf, goalRow, inputOf, mainGoal, noonOf, practice, tick, weekDaysOf } from "../src/app/dev/style/today/week-fixtures";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail.slice(0, 700)}`}`);
}
const eq = (name: string, got: unknown, want: unknown): void => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const MON = weekStartKeyOf(WEEK_TODAY);
const at = (i: number): DayKey => addDays(MON, i);
const NONE = "mmmmmmm";
const view = (over: Partial<WeekInput> = {}): WeekView => weekViewOf(inputOf(over));
const days = (mine: string, before = NONE, total = 3) => ({ this: weekDaysOf(MON, mine), last: weekDaysOf(at(-7), before), total });
const ticksOn = (...ds: number[]) => ds.map((d) => tick(at(d)));
const factOf = (v: WeekView, key: string) => v.facts.find((f) => f.key === key);
const goalOn = (over: Parameters<typeof mainGoal>[0] = {}, row = goalRow(null)) => ({ view: { main: mainGoal(over), ready: 0, any: true }, plan: row });

// ═══ §1 ═══════════════════════════════════════════════════════════════════
function which() {
  console.log("── §1 Which week, and its sentence");
  eq("an account with nothing: one sentence, no tabs", [view({ days: days("mmmmo..", NONE, 0) })].map((v) => [v.state, v.sentence, v.hasLast]), [["empty", "Nothing here yet. One small thing starts your week.", false]]);
  const checks = (n: number) => view({ days: days("mmmmo..", NONE, 0), mind: { month: monthOf([3, 2].slice(0, n).map((d) => felt(at(d), 2, 2)), WEEK_TODAY), hardStretch: false } });
  eq("only check-ups: how many days, 'day' and 'days'", [checks(1), checks(2)].map((v) => [v.state, v.sentence]), [["checks", "You checked in on 1 day this week."], ["checks", "You checked in on 2 days this week."]]);
  eq("nothing yet, but earlier days exist", [view({ days: days("mmmmo..", NONE, 9) })].map((v) => [v.state, v.sentence]), [["open", "This week is still open."]]);
  eq("this week: one day, four days, every day", [days("mmmdo.."), days("ddmdd.."), { this: weekDaysOf(MON, "ddddddd"), last: weekDaysOf(at(-7), NONE), total: 9 }].map((d) => view({ days: d }).sentence), ["You did something on 1 day so far.", "You did something on 4 days so far.", "Something done every day."]);
  eq("last week: no 'so far'", view({ which: "last", days: days("ddmdo..", "ddmddmm") }).sentence, "You did something on 4 days.");
  eq("a day covered by a rest day is no day done", view({ days: days("drddo..") }).sentence, "You did something on 3 days so far.");

  const on = (today: DayKey, mine: string, before: string, ask: WeekInput["which"] = null) => weekViewOf(inputOf({ today, which: ask, days: days(mine, before) })).which;
  eq("Monday to Wednesday with nothing done: last week, when it has something", [on(at(0), "o......", "ddmmmmm"), on(at(2), "mmo....", "ddmmmmm"), on(at(3), "mmmo...", "ddmmmmm"), on(at(1), "do.....", "ddmmmmm"), on(at(0), "o......", NONE)], ["last", "last", "this", "this", "this"]);
  eq("the address wins, and a last week with nothing in it cannot be asked for", [on(at(0), "o......", "ddmmmmm", "this"), on(at(4), "ddmdo..", "ddmmmmm", "last"), on(at(4), "ddmdo..", NONE, "last")], ["this", "last", "this"]);
  // A link that names its week (Now's offer, the bell): on Monday with a task done today the page's own pick is this week.
  const link = (monday: DayKey, today: DayKey, over: Partial<WeekInput> = {}) => {
    const v = weekViewOf(inputOf({ today, which: askedWeekOf(new URLSearchParams(weekHref(monday).split("?")[1]).get("w"), today), days: days("d......", "ddddd.."), ...over }));
    return [v.monday, v.sentence];
  };
  const offered = (d: DayKey) => reviewedWeek(d)!.monday;
  eq("'Look back at your week' opens the week it speaks of, Saturday to Wednesday, whatever was done today", [0, 1, 2].map((i) => link(offered(at(i)), at(i))), [0, 1, 2].map(() => [at(-7), "You did something on 5 days."]));
  eq("... this one on Saturday and Sunday", [5, 6].map((i) => link(offered(at(i)), at(i), { days: days("ddddd..", "ddddddd") })[0]), [MON, MON]);
  eq("... also a last week of check-ups alone, which was a page that sent people back to Now", link(at(-7), at(0), { days: days("d......", NONE), mind: { month: monthOf([-7, -6, -5].map((d) => felt(at(d), 2, 2)), at(0)), hardStretch: false } }), [at(-7), "You checked in on 3 days last week."]);
  eq("... and one left open over the turn of the week still opens its own", [askedWeekOf(MON, at(6)), askedWeekOf(MON, at(7))], ["this", "last"]);
  eq("an address that names no week of the two is the page's own pick", ["2026-09-07", "week", ["last", "this"], undefined, null].map((w) => askedWeekOf(w, WEEK_TODAY)), [null, null, null, null, null]);
  eq("the bell's row opens the week it speaks of", weekReviewNotice(reviewedWeek(at(1))!).href, weekHref(at(-7)));

  const waits = (i: number, over: Partial<WeekInput> = {}) => weekViewOf(inputOf({ today: at(i), days: days("ddddddd", "ddddddd"), ...over })).waits;
  eq("a week on screen is looked back at while it is under review, and only that one", [[5, "this"], [6, "this"], [5, "last"], [7, "last"], [9, "last"], [7, "this"], [3, "this"], [4, "last"]].map(([i, which]) => weekViewOf(inputOf({ today: at(i as number), which: which as "this" | "last", days: { this: weekDaysOf(weekStartKeyOf(at(i as number)), "ddddddd"), last: weekDaysOf(addDays(weekStartKeyOf(at(i as number)), -7), "ddddddd"), total: 14 } })).waits), [true, true, false, true, true, false, false, false]);
  eq("... also a hard one with nothing done and no question; not one looked at already, nor one that did not load, nor an empty one", [waits(5, { days: days("mmmmmo.", NONE, 0), mind: { month: monthOf([0, 1, 2, 3].map((d) => felt(at(d), -4, -2)), at(5)), hardStretch: true } }), waits(5, { looked: true }), waits(5, { failed: true }), waits(5, { days: days("mmmmmo.", NONE, 0) })], [true, false, false, false]);
  eq("the span", [view().span, weekViewOf(inputOf({ today: "2027-01-01", days: { this: weekDaysOf("2026-12-28", "ddddo.."), last: weekDaysOf("2026-12-21", NONE), total: 4 } })).span], ["12 Oct to 18 Oct", "28 Dec to 3 Jan"]);
}

// ═══ §2 ═══════════════════════════════════════════════════════════════════
function done() {
  console.log("\n── §2 What was done");
  const one = view({ facts: factsOf({ ticks: [practice(at(1), 200), tick(at(0))], cards: [noonOf(at(1))], sessions: [at(2)], visits: [{ day: at(0), placeKey: "p" }], checks: [at(0)] }) });
  eq("one of each: every word in the singular, in this order, first week without a comparison", one.facts.map((f) => [f.text, f.versus]), [["3 h 20 min of practice", null], ["1 task done", null], ["1 new card", null], ["1 workout", null], ["1 place", null], ["1 check-up", null]]);
  eq("a goal's practice is time, not a task", factOf(view({ facts: factsOf({ ticks: [practice(at(1), 30)] }) }), "tasks"), undefined);
  eq("practice at its task's estimate says so", factOf(view({ facts: factsOf({ ticks: [practice(at(1), null)] }) }), "practice")?.text, "About 40 min of practice");
  check("a figure of nothing has no row", !JSON.stringify(view({ facts: factsOf({ ticks: ticksOn(0) }) }).facts).includes("0 "));

  const versus = (now: number[], before: number[], today = WEEK_TODAY, ask: WeekInput["which"] = null, mine = "ddmdo..") =>
    weekViewOf(inputOf({ today, which: ask, days: days(mine, "ddddddd"), facts: factsOf({ ticks: ticksOn(...now, ...before) }) })).facts[0]?.versus;
  eq("more, the same and fewer: fewer says nothing", [versus([0, 1, 3], [-7]), versus([0, 1], [-7, -6]), versus([0], [-7, -6])], ["2 more than by Friday last week", "Same as by Friday last week", null]);
  eq("only the same weekdays: last Saturday's three are not held against a Friday", versus([0, 1], [-7, -2, -2, -2]), "1 more than by Friday last week");
  eq("on a Sunday, and last week: whole weeks", [versus([0, 1], [-7], at(6), null, "ddmmmmo"), versus([0], [-7, -6, -14], WEEK_TODAY, "last")], ["1 more than last week", "1 more than the week before"]);
  eq("nothing at all by that weekday last week: no comparison", versus([0, 1], [-2]), null);
  const minutes = view({ days: days("ddmdo..", "ddddddd"), facts: factsOf({ ticks: [practice(at(0), 100), practice(at(-7), 60)] }) });
  eq("minutes in hours and minutes", factOf(minutes, "practice")?.versus, "40 min more than by Friday last week");
  const checked = view({ facts: factsOf({ ticks: ticksOn(0, -7), checks: [at(0), at(1), at(-7)] }) });
  eq("check-ups are never compared", factOf(checked, "checks"), { key: "checks", text: "2 check-ups", versus: null });

  const jan = weekViewOf(inputOf({ today: "2027-01-01", days: { this: weekDaysOf("2026-12-28", "ddddo.."), last: weekDaysOf("2026-12-21", "ddddddd"), total: 11 }, facts: factsOf({ ticks: ["2026-12-31", "2027-01-01", "2026-12-25", "2026-12-26"].map((d) => tick(d)) }) }));
  eq("a week across 1 January counts both years' days, and is compared up to Friday", [jan.facts[0].text, jan.facts[0].versus], ["2 tasks done", "1 more than by Friday last week"]);
}

// ═══ §3 ═══════════════════════════════════════════════════════════════════
function goal() {
  console.log("\n── §3 The goal");
  const g = (over: Parameters<typeof mainGoal>[0], ticks: ReturnType<typeof practice>[], more: Partial<WeekInput> = {}, row = goalRow(null)) => view({ goal: goalOn(over, row), facts: factsOf({ ticks: [tick(at(0)), ...ticks] }), ...more }).goal;
  eq("practised this week: how much, and where it stands", g({}, [practice(at(0), 100), practice(at(1), 60)]), { name: "Run 5 km without stopping", href: "/library/goals/g1", passed: [], bar: { before: 60, week: 160, of: 360 }, line: "2 h 40 min this week. 3 h 40 min of 6 h." });
  eq("another step's practice is not this one's", g({}, [practice(at(0), 40, "0.0")])?.bar, { before: 220, week: 0, of: 360 });
  eq("none this week: where it stands, and no figure of nothing", g({}, [])?.line, "3 h 40 min of 6 h so far.");
  eq("last week: 'now' says the total is today's", g({}, [practice(at(-7), 60)], { which: "last", days: days("ddmdo..", "ddmmmmm") })?.line, "1 h last week. 3 h 40 min of 6 h now.");
  eq("all in", g({ practised: 400 }, [practice(at(0), 60)])?.line, "1 h this week. All 6 h of practice are in.");
  eq("nothing practised yet, or a step without practice: its standing, no bar", [g({ practised: 0 }, []), g({ needed: 0 }, [])].map((x) => [x?.bar, x?.line]), [[null, "Milestone 2 of 3: Run 3 km."], [null, "Milestone 2 of 3: Run 3 km."]]);
  eq("a milestone passed this week is said by its name", g({}, [], {}, goalRow(noonOf(at(2)).toISOString()))?.passed, ["You passed milestone 1: Run 1 km."]);
  const own = { ...goalRow(noonOf(at(2)).toISOString()) };
  own.plan = { ...(own.plan as object), own: { minutes: 30, recurrence: "FREQ=DAILY" } };
  eq("in the user's own steps it is a step", passedStepsOf(own, at(0), at(4)), ["You passed step 1: Run 1 km."]);
  eq("one passed before these days is not", passedStepsOf(goalRow(noonOf(at(-3)).toISOString()), at(0), at(4)), []);
  const none = view({ facts: factsOf({ ticks: ticksOn(0) }) });
  eq("no goal and something done: asked once; with nothing done, not", [none.goal, none.askGoal, none.goalBefore, view({ days: days("mmmmo..") }).askGoal], [null, true, false, false]);
  eq("goals unread: nothing about them", [view({ goal: null, facts: factsOf({ ticks: ticksOn(0) }) })].map((v) => [v.goal, v.askGoal]), [[null, false]]);
}

// ═══ §4 ═══════════════════════════════════════════════════════════════════
function mood() {
  console.log("\n── §4 How it felt, and a hard week");
  const month = (...xs: [number, number, number][]) => monthOf(xs.map(([d, v, e]) => felt(at(d), v, e)), WEEK_TODAY);
  eq("one area on most days names the week", feltLineOf(month([0, 2, -2], [1, 2, -2], [2, 2, -2], [3, -2, 2])), "Mostly calm.");
  eq("else a mix, most days first", feltLineOf(month([0, 2, -2], [1, 2, -2], [2, -2, 2], [3, -2, 2], [4, 2, 2])), "A mix of calm, tense and excited days.");
  eq("one or two checked days: no line", [feltLineOf(month([0, 2, -2])), feltLineOf(month([0, 2, -2], [1, 2, -2]))], ["", ""]);
  const low = month([0, -4, -2], [1, -4, -2], [2, -4, -2]);
  eq("a hard last week: three hard days, or more than half of three checked", [hardWeekOf(low), hardWeekOf(month([0, -4, 0], [1, -4, 0], [2, 2, 2])), hardWeekOf(month([0, -4, 0], [1, -4, 0])), hardWeekOf(month([0, -4, 0], [1, 2, 2], [2, 2, 2]))], [true, true, false, false]);

  const rich = factsOf({ ticks: ticksOn(0, 0, -7) });
  const hard = view({ days: days("ddddo..", "ddddddd"), facts: rich, goal: { view: { main: null, ready: 0, any: false }, plan: null }, mind: { month: low, hardStretch: true } });
  eq("a hard week: its sentence, what was done, no comparison, no goal asked for", [hard.sentence, hard.facts[0].text, hard.facts.every((f) => f.versus === null), hard.askGoal, hard.quiet], ["A hard week. Nothing more is asked of it.", "2 tasks done", true, false, true]);
  eq("... and an easy question, only if they want to", [hard.question, HARD_QUESTION_NOTE], ["What would make next week a little easier?", "Only if you want to."]);
  const last = view({ which: "last", days: days("ddmdo..", "dddmmmm"), facts: rich, mind: { month: monthOf([-7, -6, -5].map((d) => felt(at(d), -4, -2)), WEEK_TODAY), hardStretch: false } });
  eq("a hard last week", [last.sentence, last.quiet, last.question], ["A hard week. What you did is enough.", true, "What would make this week a little easier?"]);
  const today = view({ facts: rich, mind: { month: monthOf([felt(WEEK_TODAY, -4, -2)], WEEK_TODAY), hardStretch: false } });
  eq("one hard day, today: the sentence stays, and nothing is compared or asked for", [today.hard, today.quiet, today.askGoal, today.facts.every((f) => f.versus === null)], [false, true, false, true]);
  // A hard weekend, then a good Monday: the days of last week still keep what is asked small, but this week is not called hard.
  const after = weekViewOf(inputOf({ today: at(0), which: "this", days: days("d......", "ddddddd"), facts: factsOf({ ticks: ticksOn(0, -7) }), goal: goalOn(), mind: { month: monthOf([[-3, -4], [-2, -4], [-1, -4], [0, 4]].map(([d, v]) => felt(at(d), v, 0)), at(0)), hardStretch: true } }));
  eq("a hard weekend before it: this week says what was done, and still asks for nothing", [after.hard, after.quiet, after.sentence, after.question, after.facts.every((f) => f.versus === null)], [false, true, "You did something on 1 day so far.", "What went well that you want again?", true]);
  const typed = view({ facts: rich, hardToday: true });
  eq("a line for people to talk to, typed today on any page: nothing compared or asked for, and the week isn't called hard", [typed.hard, typed.quiet, typed.askGoal, typed.facts.every((f) => f.versus === null)], [false, true, false, true]);
  check("check-ups off or missing: no part about them", view({ mind: null }).felt === null);
}

// ═══ §5 ═══════════════════════════════════════════════════════════════════
async function note() {
  console.log("\n── §5 The question and the note");
  const q = (ticks: ReturnType<typeof practice>[], goalView = goalOn(), ask: WeekInput["which"] = null) => view({ which: ask, days: days("ddmdo..", "ddmmmmm"), goal: goalView, facts: factsOf({ ticks: [tick(at(0)), ...ticks] }) }).question;
  eq("a goal and under an hour on it: about its practice; an hour or more, or no goal: what went well", [q([practice(at(0), 59)]), q([practice(at(0), 60)]), q([], { view: { main: null, ready: 0, any: false }, plan: null } as never), q([], goalOn(), "last")], ["What one thing would make practice easier next week?", "What went well that you want again?", "What went well that you want again?", "What one thing would make practice easier this week?"]);
  eq("nothing done: no question", [view({ days: days("mmmmo..") }).question, view({ days: days("mmmmo..", NONE, 0) }).question], [null, null]);
  eq("last week's words are shown this week only", [view({ days: days("ddmdo..", "ddmmmmm"), notes: { this: null, last: "Shoes by the door." } }), view({ which: "last", days: days("ddmdo..", "ddmmmmm"), notes: { this: null, last: "Shoes by the door." } })].map((v) => [v.note, v.noteBefore]), [[null, "Shoes by the door."], ["Shoes by the door.", null]]);
  eq("the key is the ISO week's, on both sides of 1 January", ["2026-12-28", "2027-01-01", "2027-01-04"].map((d) => weekNoteKey(weekKeyOf(d))), ["week-note:2026-W53", "week-note:2026-W53", "week-note:2027-W01"]);
  eq("what is kept: the words, ends trimmed, at most 280", [weekNoteText("  a\r\nb  "), weekNoteText("x".repeat(400))?.length, weekNoteText(3)], ["a\nb", WEEK_NOTE_MAX, null]);
  const row = weekNoteEventInput({ key: "week-note:2026-W42", text: "Shoes by the door.", day: WEEK_TODAY, now: noonOf(WEEK_TODAY) });
  eq("the row: no XP, no sink, no streak, no figure of any kind", [row.source, row.sink, row.xp, row.rawXp, row.qty, row.countsForStreak, row.day, row.detail, row.dedupeKey], ["REFLECTION", "NONE", 0, null, null, false, WEEK_TODAY, "Shoes by the door.", "week-note:2026-W42"]);

  // The action, against a ledger in memory: no query leaves this process.
  process.env.DEFAULT_USER_ID = "week-check";
  const { prisma } = await import("../src/lib/prisma");
  const { Prisma } = await import("@prisma/client");
  type Row = { dedupeKey: string; detail: string | null; xp: unknown; source: string };
  const rows = new Map<string, Row>();
  let down = false;
  const guard = () => {
    if (down) throw new Error("db down");
  };
  Object.assign(prisma.activityEvent as unknown as Record<string, unknown>, {
    upsert: async (a: { where: { userId_dedupeKey: { dedupeKey: string } }; create: Row; update: Partial<Row> }) => {
      guard();
      const key = a.where.userId_dedupeKey.dedupeKey;
      rows.set(key, rows.has(key) ? { ...rows.get(key)!, ...a.update } : a.create);
    },
    deleteMany: async (a: { where: { userId: string; dedupeKey: string } }) => (guard(), rows.delete(a.where.dedupeKey)),
    create: async (a: { data: Row }) => {
      guard();
      if (rows.has(a.data.dedupeKey)) throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "6" });
      rows.set(a.data.dedupeKey, a.data);
      return a.data;
    },
    findUnique: async (a: { where: { userId_dedupeKey: { dedupeKey: string } } }) => rows.get(a.where.userId_dedupeKey.dedupeKey) ?? null,
  });
  const { saveWeekNote } = await import("../src/app/actions/rituals");
  const today = todayKey();
  const [mine, before] = noteWeeksOf(today);
  const notes = () => [...rows.values()].filter((r) => r.dedupeKey.startsWith("week-note:"));
  const first = await saveWeekNote(mine, "  One  ");
  const again = await saveWeekNote(mine, "Two");
  eq("saved, then changed: one row, its last words, no XP", [first, again.ok, notes().map((r) => [r.dedupeKey, r.detail, Number(r.xp), r.source])], [{ ok: true, value: { text: "One" } }, true, [[weekNoteKey(weekKeyOf(mine)), "Two", 0, "REFLECTION"]]]);
  await Promise.all([saveWeekNote(before, "a"), saveWeekNote(before, "a")]);
  check("two taps at once: still one row a week", notes().length === 2);
  const review = reviewedWeek(today);
  check("the week under review is looked back at with it, once", [...rows.keys()].filter((k) => k.startsWith("week-review:")).length === (review ? 1 : 0), [...rows.keys()].join());
  const old = await Promise.all([saveWeekNote(addDays(mine, -14), "x"), saveWeekNote(addDays(mine, 7), "x"), saveWeekNote(addDays(mine, 1), "x"), saveWeekNote("nonsense", "x"), saveWeekNote(mine, "x".repeat(WEEK_NOTE_MAX + 1)), saveWeekNote(mine, 7 as never)]);
  check("another week, a day that is no Monday, too long, not text: refused, nothing written", old.every((r) => !r.ok) && notes().length === 2, JSON.stringify(old));
  const heavy = "I want to die";
  const refused = await saveWeekNote(mine, heavy);
  check("a line for people to talk to is not kept", needsPeople(heavy) && !refused.ok && !JSON.stringify([...rows.values()]).includes("die"));
  await saveWeekNote(mine, "   ");
  check("an emptied note is taken away", notes().length === 1 && notes()[0].dedupeKey === weekNoteKey(weekKeyOf(before)));
  down = true;
  const err = console.error;
  const logged: unknown[] = [];
  console.error = (...a: unknown[]) => void logged.push(a);
  const lost = await saveWeekNote(mine, "Shoes by the door.").finally(() => void (console.error = err));
  check("a save that fails says so, and its words are in no log", !lost.ok && logged.length > 0 && !JSON.stringify(logged.map(String)).includes("Shoes"));

  down = false;

  // A visit to the week under review, on a day it is under review: the clock is set, today may be a Thursday.
  const { markWeekLooked } = await import("../src/app/actions/rituals");
  const Clock = Date;
  const on = async <T,>(day: DayKey, run: () => Promise<T>): Promise<T> => {
    const now = noonOf(day).getTime();
    globalThis.Date = class extends Clock {
      constructor(...a: unknown[]) {
        super(...((a.length ? a : [now]) as [number]));
      }
      static now() {
        return now;
      }
    } as DateConstructor;
    return run().finally(() => void (globalThis.Date = Clock));
  };
  const markers = () => [...rows.values()].filter((r) => r.dedupeKey.startsWith("week-review:")).map((r) => [r.dedupeKey, Number(r.xp), r.source]);
  rows.clear();
  const saw = [await on(at(7), () => markWeekLooked(at(7))), await on(at(3), () => markWeekLooked(MON)), await on(at(3), () => markWeekLooked(at(-7)))];
  eq("another week than the one under review, or none under review: nothing is written", [saw.every((r) => r.ok && !r.value.looked), markers()], [true, []]);
  const seen = [await on(at(5), () => markWeekLooked(MON)), await on(at(8), () => markWeekLooked(MON))];
  eq("the week under review on screen: its one marker, the one Now and the bell read; a second visit writes no other", [seen.every((r) => r.ok && r.value.looked), markers()], [true, [["week-review:2026-W42", 0, "REFLECTION"]]]);
  const looked = code("src/components/home/WeekLooked.tsx");
  check("... said once the page is drawn and visible, never by the server while it reads (a prefetch reads it too), and Now is read again after it", /useEffect\(\(\) => \{[\s\S]*document\.visibilityState !== "visible"[\s\S]*reach\(\(\) => markWeekLooked\(monday, \{ refresh: true \}\)\)/.test(looked) && /return null;/.test(looked));

  const box = code("src/components/home/WeekNote.tsx");
  // Without the refresh the browser's Back shows the page as it was before the save: the field empty, the words looking gone.
  check("a saved note is there after Back: the save asks for the pages to be read again", /run\("saveWeekNote", opts, async/.test(code("src/app/actions/rituals.ts")) && /write\(monday, typed, \{ refresh: true \}\)/.test(box));
  check("the field: kept on this device by its week, sent through reach, cleared only after a save that went through", /useKeptDraft\(draftKey, "", isText\)/.test(box) && /await reach\(\(\) => write\(monday, typed, \{ refresh: true \}\)\);\s*if \(!res\.ok\) \{\s*setError\(res\.error\);\s*return;\s*\}/.test(box) && box.indexOf("draft.clear();\n      announce") > box.indexOf("if (!res.ok)"));
  check("the field: a line for people to talk to shows them, and Save goes", /const heavy = open && needsPeople\(typed\);/.test(box) && /const canSave = open && changed && !heavy/.test(box) && /\{heavy && <People \/>\}/.test(box) && /\{!heavy && \(canSave/.test(box));
}

// ═══ §6 ═══════════════════════════════════════════════════════════════════
const NEVER = /streak|\blost\b|\bfail|broken|broke\b|missed|overdue|must\b|owed|duty|deferred|aborted|audit|track|!|;|—|sprint|settle/i;
async function page() {
  console.log("\n── §6 The page, rendered");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const { YourWeek, WeekStep, WeekLoadingShape } = await import("../src/components/home/YourWeek");
  const { WeekRunner } = await import("../src/components/today/m2/WeekRunner");
  const draw = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} as never }, el)).replace(/<!-- -->/g, "");
  const html = (v: WeekView) => draw(createElement(YourWeek, { view: v }));
  const words = (h: string) => h.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').split("\n").map((s) => s.trim()).filter(Boolean);
  const drawn = WEEK_CASES.map((c) => ({ name: c.name, v: weekViewOf(c.input), h: html(weekViewOf(c.input)) }));
  const by = (name: string) => drawn.find((d) => d.name === name)!;

  const empty = by("a new account");
  eq("a new account: one line and one button, and nothing else", [words(empty.h), (empty.h.match(/<(a|button)\b/g) ?? []).length], [["Nothing here yet. One small thing starts your week.", "Go to Now"], 1]);
  const full = by("a full week, a goal under way, last week's note").h;
  const order = ["This week</a>", "12 Oct to 18 Oct", "<h2", "What you did", "Last week you wrote:", "<textarea", "Your goal", "How you felt", "How a week is counted"].map((w) => full.indexOf(w));
  check("a full week: every part once, what is written first, then the goal, how it felt and the two links", order.every((n, i) => n > (i ? order[i - 1] : -1)), order.join());
  const planOn = (today: DayKey) => /href="\/today\/week\?view=run">([^<]*)</.exec(html(weekViewOf({ ...WEEK_CASES[0].input, today })))?.[1] ?? null;
  eq("the guided run is offered Saturday to Wednesday only, by the week it plans", [at(5), at(6), at(7), at(9), at(10), at(4)].map(planOn), ["Plan next week", "Plan next week", "Plan this week", "Plan this week", null, null]);
  const css = read("src/components/home/your-week.css");
  const place = ["top", "did", "goal", "felt", "ask", "links"].map((k) => Number(new RegExp(`\\.wk-${k} \\{ order: (\\d)`).exec(css)?.[1]));
  eq("on a phone: the sentence, what was done, the goal, how it felt, the question, the links", place, [1, 2, 3, 4, 5, 6]);
  check("the tabs are links, the one open said to be; none without a last week", /aria-current="page"[^>]*>This week</.test(full) && !by("no goal yet").h.includes("Last week</a>"));
  check("a medal is named beside the dots", /Silver week|Bronze week|Gold week/.test(full));
  const hard = by("a hard week").h;
  check("a hard week: the dots alone, no medal, no comparison, no plan; the question says only if you want to", hard.includes("rw-week") && !/ week<\/p>/.test(hard) && !/more than|Same as|Plan next week/.test(hard) && hard.includes(HARD_QUESTION_NOTE));
  const still = by("a hard week with nothing done").h;
  check("a hard week with nothing done: its sentence and how it felt, no button, no other link", words(still).includes("How you felt") && !/btn|wk-links|textarea|wk-did/.test(still) && (still.match(/<a\b/g) ?? []).length === 1, words(still).join(" | "));
  const checks = by("only check-ups").h;
  check("only check-ups: one small thing to pick", checks.includes(">Pick one small thing</a>") && !checks.includes("<textarea"));
  check("nothing yet this week: Go to Now", by("nothing yet this week").h.includes(">Go to Now</a>"));
  check("no goal yet: one line with the way to one", /No goal yet\. <a[^>]*href="\/library\/goals"[^>]*>Set one<\/a>/.test(by("no goal yet").h));
  const part = by("a part that could not be read").h;
  check("a part that could not be read says so once, with a way to try again; the rest stands", (part.match(/Couldn&#x27;t load this\./g) ?? []).length === 1 && part.includes(">Try again</button>") && part.includes("You did something on"));
  check("how it felt: seven columns, a mark only on a checked day, and the same in words", (full.match(/<b>[MTWFS]<\/b>/g) ?? []).length >= 7 && (full.match(/<i style="top:/g) ?? []).length === 4 && /Monday: calm\. |Mon: calm\. /.test(full), full.match(/sr-only">[^<]*calm[^<]*/)?.[0] ?? "");
  const saved = html({ ...weekViewOf(WEEK_CASES[1].input) });
  // The question follows the week, and the row keeps only the words: they never stand under a question they didn't answer.
  const answered = (minutes: number) => weekViewOf(inputOf({ facts: factsOf({ ticks: [tick(at(0)), practice(at(0), minutes)] }), goal: goalOn(), notes: { this: "Shoes by the door.", last: null } }));
  eq("a saved answer stands under plain words, not under the question of the day", [30, 90].map((m) => [answered(m).question, words(html(answered(m))).filter((w) => w === answered(m).question || w === "What you wrote")]), [["What one thing would make practice easier next week?", ["What you wrote"]], ["What went well that you want again?", ["What you wrote"]]]);
  const quiet = html({ ...weekViewOf(WEEK_CASES[0].input), quiet: true });
  check("a quiet week offers no plan and no medal, though it isn't called hard", !quiet.includes("view=run") && !/ week<\/p>/.test(quiet));
  check("a saved note is shown as text with a quiet Edit", saved.includes("Shoes by the door.") && saved.includes(">Edit</button>") && !saved.includes("<textarea"));

  const said = drawn.flatMap((d) => words(d.h).filter((w) => NEVER.test(w)).map((w) => `${d.name}: ${w}`));
  check("the words the page never uses, in every state", said.length === 0, said.join(" | "));
  const zero = drawn.flatMap((d) => words(d.h).filter((w) => /(^|\s)0 /.test(w)));
  check("no figure of nothing in any state", zero.length === 0, zero.join(" | "));
  const step = draw(createElement(WeekStep, { view: weekViewOf(WEEK_CASES[0].input) }));
  check("the guided run's first step: the same sentence and facts", words(step).join("|").includes(weekViewOf(WEEK_CASES[0].input).sentence) && step.includes("What you did") && step.includes("<h1>"));
  const end = draw(createElement(WeekRunner, { step: 7, focus: false, exitHref: "/today/week", doneLabel: "Done", onNext: () => {}, onSkip: () => {} } as never, createElement("h1", null, "That's your week.")));
  check("... and its end: 'That's your week.' with Done, back to the page", />Done<\/a>/.test(end) && end.includes('href="/today/week"'), end.slice(-400));
  check("loading: the page's shape, said once to a reader", draw(createElement(WeekLoadingShape)).includes("Loading your week"));

  const small = [...css.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  check("type: nothing under 12px, the field 16px", Math.min(...small) >= 12 && /\.wk-write textarea \{[^}]*font: 400 16px/.test(css), String(Math.min(...small)));
  check("targets: tabs, links, Edit and the goal are 44 high", ["wk-tabs > a", "wk-links > a", "wk-quiet", "wk-goal-n", "wk-nogoal > a"].every((s) => new RegExp(`\\.${s.replace(/[>]/g, "\\>")} \\{[^}]*min-height: 44px`).test(css)));
  check("look: the page's own tokens, no colour typed by hand, nothing moves", !/#[0-9a-f]{3,8}\b|rgba?\(|transition|animation/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
}

// ═══ §7 ═══════════════════════════════════════════════════════════════════
function wiring() {
  console.log("\n── §7 The page's reads, and what stays out");
  const src = code("src/app/today/week/page.tsx");
  const cut = src.slice(src.indexOf("export default async function"));
  const early = cut.slice(0, cut.indexOf("const life = "));
  check("before Duty the page is Your week alone: it returns before the judge, the audit, the decisions and the steps", /const hardToday = parsePut\([^\n]*\.skip\.includes\(HARD_DAY\);\s*if \(\(!dutyLive \|\| named !== null\) && !running\) \{\s*const view = await loadWeekView\(userId, named, now, hardToday\)/.test(early) && !/loadLifeTracks|loadWeekAudit|readWeekDecisions|StepsList/.test(early) && early.includes("maybeMaintainLife(userId)"), early.slice(0, 500));
  check("the run before Duty: its first step and its end are its own", /stepOne=\{own \? <WeekStep view=\{own\} looked=\{own\.waits && <WeekLooked monday=\{own\.monday\} \/>\} \/> : <StepOne/.test(src) && /end=\{own \? \{ kind: "own" \}/.test(src) && /That&apos;s your week\./.test(code("src/components/home/WeekReview.tsx")));
  check("the title says Your week", /title: "Your week"/.test(src) && !/title: "Weekly review"/.test(src));
  const notice = weekReviewNotice({ monday: "2026-10-12", sunday: "2026-10-18", weekKey: "2026-W42" } as Parameters<typeof weekReviewNotice>[0]);
  check("the bell's row: 'Look back at your week', and no word the page never uses", notice.title === "Look back at your week" && !NEVER.test(`${notice.title} ${notice.detail}`), `${notice.title} | ${notice.detail}`);
  check("... and is there only for a week with enough in it", /weekWorthLooking\(/.test(code("src/lib/notifications.ts")));

  check("the page says it was looked back at only while that week waits", /\{view\.waits && <WeekLooked monday=\{view\.monday\} \/>\}/.test(src) && /const named = askedWeekOf\(asked\.w, today\);/.test(src));

  const server = code("src/lib/week-view-server.ts");
  check("reads only: nothing is written while the page is read", !/\.(create|update|upsert|delete)(Many)?\(|recordActivity/.test(server));
  check("what was felt reaches no log: only what failed, and why", [...server.matchAll(/console\.\w+\(([^\n]*)\)/g)].every((m) => !/mind|felt|mood|valence|notes/.test(m[1])));
  const action = code("src/app/actions/rituals.ts");
  const fn = action.slice(action.indexOf("export async function saveWeekNote"), action.indexOf("export async function setDebtWriteOff"));
  check("the note's row takes nothing from a check-up", fn.length > 400 && !/mind-server|felt|valence|energy|qty/.test(fn) && !/loadMind|MoodCheck/.test(action));
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("package: week:check, in the life suite right after days-check; the tour's check is gone with the tour", pkg.scripts["week:check"] === "tsx scripts/week-check.ts" && pkg.scripts["life:suite"].includes("tsx scripts/days-check.ts && tsx scripts/week-check.ts && ") && !JSON.stringify(pkg.scripts).includes("tour-check"));
}

async function main() {
  which();
  done();
  goal();
  mood();
  await note();
  await page();
  wiring();
  console.log(`\nweek-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
void main();
