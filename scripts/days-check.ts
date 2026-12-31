/**
 * The days (src/lib/days.ts; the reward system, 3.4 and 3.5): the week's seven dots, its medal, the day number, the days
 * missed since the last deed, and when the day's three begin small. Pure: no database, no clock.
 *
 *   npx tsx scripts/days-check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { lastWeekGold, medalOf, needOf, smallStart, weekOf, type DaysInput } from "../src/lib/days";
import { addDays, type DayKey } from "../src/lib/life-day";
import { foldMomentum, momentumDays, momentumUnitsOf } from "../src/lib/momentum";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail !== "" ? ` — ${JSON.stringify(detail)}` : ""}`);
}
const j = JSON.stringify;

/** Monday 2 November 2026; d(0) is that Monday, d(-7) the one before. */
const MON: DayKey = "2026-11-02";
const d = (n: number) => addDays(MON, n);
const days = (...ns: number[]) => new Set(ns.map(d));
const input = (today: number, active: number[], o: Partial<DaysInput> = {}): DaysInput => ({ today: d(today), active: days(...active), held: new Set(), away: new Set(), ...o });
const states = (p: DaysInput) => weekOf(p).dots.map((x) => x.state).join();
/** An account that has been going for a while. */
const BEFORE = [-30, -20, -10];

check("a whole week asks 3, 5 and 6 days", j(needOf(7)) === j({ bronze: 3, silver: 5, gold: 6 }));
check("4 free days ask 2, 3 and 4; 3 ask 2, 3 and 3; fewer have no medal", j(needOf(4)) === j({ bronze: 2, silver: 3, gold: 4 }) && j(needOf(3)) === j({ bronze: 2, silver: 3, gold: 3 }) && needOf(2) === null);
check("no need goes up when a day is taken away, and gold never asks more than the free days", [7, 6, 5, 4].every((n) => (["bronze", "silver", "gold"] as const).every((m) => needOf(n - 1)![m] <= needOf(n)![m] && needOf(n)![m] <= n)));
check("the medals at 2, 3, 5 and 6 days", [2, 3, 4, 5, 6, 7].map((n) => medalOf(n, needOf(7))).join() === ",bronze,bronze,silver,gold,gold" && medalOf(7, null) === null);

{
  const v = weekOf(input(3, [...BEFORE, 0, 1]));
  check("Monday first, seven dots: done, missed, open today, ahead", states(input(3, [...BEFORE, 0, 1])) === "done,done,missed,open,ahead,ahead,ahead" && v.dots[0].day === MON && v.dots[6].day === d(6));
  check("Day 5: every day with a deed, this week or not", v.total === 5 && !v.todayDone && v.count === 2 && v.medal === null);
  const today = weekOf(input(3, [...BEFORE, 0, 1, 3]));
  check("today's first deed fills its dot, adds a day and brings the medal at once", today.total === 6 && today.todayDone && today.dots[3].state === "done" && today.medal === "bronze");
}
{
  const p = input(6, [...BEFORE, 0, 1, 3, 4, 5], { held: days(2) });
  check("a day a rest day covered counts for the week, not for the day number", states(p) === "done,done,rest,done,done,done,open" && weekOf(p).count === 6 && weekOf(p).medal === "gold" && weekOf(p).total === 8);
}
{
  const v = weekOf(input(4, [3, 4]));
  check("a first deed on a Thursday leaves 4 free days: two of them are bronze", j(v.need) === j({ bronze: 2, silver: 3, gold: 4 }) && v.medal === "bronze");
  check("a first deed on a Saturday: no medal that week", weekOf(input(6, [5, 6])).need === null);
  const none = weekOf(input(0, []));
  check("no deed yet: Day 0, nothing missed", none.total === 0 && none.missedBefore.length === 0 && !none.awayToday);
}
{
  const p = input(6, [...BEFORE, 4, 5], { away: days(0, 1, 2) });
  const v = weekOf(p);
  check("away days lower what the week asks: 4 free, 2 done is bronze", states(p) === "away,away,away,missed,done,done,open" && j(v.need) === j({ bronze: 2, silver: 3, gold: 4 }) && v.medal === "bronze");
  check("a deed on a day set aside wins", states(input(6, [...BEFORE, 1], { away: days(0, 1) })).startsWith("away,done,"));
  check("away is never a rest day too, even when one had covered it", states(input(6, [...BEFORE, 1], { away: days(0), held: days(0) })).startsWith("away,"));
}
{
  const v = weekOf(input(3, [...BEFORE, -1]));
  check("missed since the last deed, oldest first; today is not one", j(v.missedBefore) === j([d(0), d(1), d(2)]) && !v.awayToday);
  check("rest days don't hide them", weekOf(input(3, [...BEFORE, -1], { held: days(0) })).missedBefore.length === 3);
  // Finding 40: what was missed can still be set aside after the first thing done on return.
  const back = weekOf(input(6, [...BEFORE, 0, 1, 6]));
  const ill = days(2, 3, 4, 5);
  const asked = weekOf(input(6, [...BEFORE, 0, 1, 6], { away: ill }));
  check("a deed today leaves every missed day of the last 14 to set aside", back.missedBefore.length === 0 && j(back.canSetAside.slice(-4)) === j([...ill]) && back.canSetAside[0] === d(-8) && !back.canSetAside.includes(d(-10)) && back.medal === "bronze");
  check("set aside, they are no longer asked about, and the week is gold", asked.medal === "gold" && !asked.canSetAside.some((x) => ill.has(x)));
  check("today, a day with a deed, a rest day and any day before the first deed are never among them", j(weekOf(input(6, [0, 5], { held: days(1), declared: days(2) })).canSetAside) === j([d(3), d(4)]) && weekOf(input(3, [])).canSetAside.length === 0);
  check("a deed today ends it", weekOf(input(3, [...BEFORE, -1, 3])).missedBefore.length === 0);
  check("at most 14, the latest ones", j(weekOf(input(30, [0])).missedBefore) === j(Array.from({ length: 14 }, (_, i) => d(16 + i))));
  check("awayToday once all of them are set aside", weekOf(input(3, [-1], { away: days(0, 1, 2) })).awayToday && !weekOf(input(3, [-1], { away: days(0, 1) })).awayToday);
  check("a rest day declared beforehand was never missed", weekOf(input(3, [-1], { declared: days(0, 1) })).missedBefore.join() === d(2) && states(input(3, [-1], { declared: days(0) })).startsWith("rest,missed,"));
}
{
  const gold = [-7, -6, -5, -4, -3, -2];
  check("last week gold, whatever this one is", lastWeekGold(input(2, [-30, ...gold])) && !lastWeekGold(input(2, [-30, ...gold.slice(1)])) && lastWeekGold(input(0, [-30, ...gold.slice(1)], { held: days(-7) })));
}
{
  // The day number and the dot under undo: units, as the ledger sums them.
  const active = (rows: { source: string; countsForStreak: boolean }[]) => new Set(rows.reduce((n, r) => n + momentumUnitsOf(r), 0) > 0 ? [d(2)] : []);
  const row = (source: string) => ({ source, countsForStreak: source !== "UNDO" });
  const on = (...sources: string[]) => weekOf({ ...input(2, []), active: new Set([d(0), ...active(sources.map(row))]) }).total;
  check("undoing today's only deed takes the day back; with another one it stands; ticking again brings it back", on("TASK") === 2 && on("TASK", "UNDO") === 1 && on("TASK", "REVIEW", "UNDO") === 2 && on("TASK", "UNDO", "TASK") === 2);
}
{
  // The real fold: ten days in a row earn a rest day, and a missed one is covered by it.
  const act = days(0, 1, 2, 3, 4, 6);
  const fold = foldMomentum(momentumDays(d(6), MON), d(6), (x) => act.has(x), () => 0, () => 2, { startBank: 1 });
  const v = weekOf({ today: d(6), active: act, held: new Set(fold.heldDays), away: new Set() });
  check("a missed Saturday covered by a rest day: six of seven, gold", v.dots[5].state === "rest" && v.count === 7 && v.medal === "gold" && fold.current === 6);
}
{
  const run = (n: number) => days(...Array.from({ length: n }, (_, i) => i));
  check("small on the first 7 days with a deed, today's among them", [0, 1, 6].every((n) => smallStart(run(n), d(n))) && !smallStart(run(7), d(7)) && smallStart(new Set([...run(6), d(6)]), d(6)));
  const long = (...missed: number[]) => new Set(Array.from({ length: 40 }, (_, i) => i).filter((i) => !missed.includes(i)).map(d));
  check("small on the first two days after two missed ones, not the third", smallStart(new Set([...long()].filter((x) => x < d(20))), d(22)) && smallStart(long(20, 21), d(22)) && smallStart(long(20, 21), d(23)) && !smallStart(long(20, 21), d(24)));
  check("one missed day changes nothing", !smallStart(long(21), d(22)) && !smallStart(long(21), d(23)));
}
{
  const src = readFileSync(join(__dirname, "..", "src", "lib", "days.ts"), "utf8");
  check("days.ts holds no clock and no database", !/new Date\(|Date\.now|prisma/i.test(src));
  const pkg = readFileSync(join(__dirname, "..", "package.json"), "utf8");
  check("life:check runs this check", /tsx scripts\/days-check\.ts/.test(pkg));
}

console.log(`\ndays-check: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
