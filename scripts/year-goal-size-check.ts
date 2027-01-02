/**
 * How big a goal is against the time it has (src/lib/year-goal-size.ts), how the count is read, what every later prompt is
 * told of this year's part, and how a step that was sent back gets its place again. Pure. The cut-off is held against the
 * 29 goals three estimators sized on 2027-01-02 (docs/life-plan/goal-size-design-2027-01-02.md), with the calendar walked here anew.
 *   npx tsx scripts/year-goal-size-check.ts
 */
import "./_no-model";
import * as P from "../src/lib/year-goal-plan";
import * as Z from "../src/lib/year-goal-size";
import { gapsIn, jobOf, nextWork, stepsAskOf, stepsDue, type WorkRow, type YearFacts } from "../src/lib/year-goal-work";
import { besideOf, earlyOn, inputOf, lookOf, offerOn, offerPlace, offerTaken, needsOf, pacedOf, roadOn, type GoalRow, type MonthRow, type StepRow } from "../src/lib/year-goal-view";
import { proofDayOf, purseOf, FULL_PURSE, TIMES_ASKED, timesWords, type Costs } from "../src/lib/year-goal";
import { outWords } from "../src/components/year/year-draft";
import { tickedOf } from "../src/components/year/YearSetup";
import { NEEDS, needsFor, sizeAnswer } from "./_year-fake";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)?.slice(0, 700)}`}`); };
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const ALL = [1, 2, 3, 4, 5, 6, 7];
const none = { low: 0, high: 0 };
const size = (o: Partial<Z.Size> = {}): Z.Size => ({ parts: [{ name: "Figures", hours: { low: 50, high: 200 } }, { name: "Light", hours: { low: 50, high: 200 } }], total: { low: 100, high: 400 }, by: "HOURS", weeks: none, limit: "", day: null, stages: [], end: "The end.", ...o });
const exactly = (h: number, more: Partial<Z.Size> = {}): Z.Size => size({ parts: [{ name: "All", hours: { low: h, high: h } }], total: { low: h, high: h }, ...more });
const stage = (h: number, parts: number[] = [1], more: Partial<Z.Stage> = {}): Z.Stage => ({ result: `At ${h} hours.`, uses: "x", hours: { low: h, high: h }, weeks: none, parts, ...more });

// ── The time there is ──
{
  // 2027: 1 January is a Friday. Mondays and Saturdays from 1 July to 31 December, counted here by dates.
  let want = 0;
  for (let d = Date.UTC(2027, 6, 1); d <= Date.UTC(2027, 11, 31); d += 86_400_000) { const w = new Date(d).getUTCDay(); want += w === 1 ? 90 : w === 6 ? 210 : 0; }
  eq("hours are those of the real days, each as long as it is", Z.hoursBetween({ hoursPerWeek: 5, days: [1, 6], times: { 1: 90, 6: 210 } }, "2027-07-01", "2027-12-31"), want / 60);
  eq("no day, no hours", Z.hoursBetween({ hoursPerWeek: 5, days: [1] }, "2027-07-06", "2027-07-06"), 0);
  eq("eight hours on two days are four each, not two", [Z.longDays(8, [6, 7]), Z.longDays(10, [6]), Z.longDays(8, [1, 3, 4, 6]), Z.longDays(8, [])], [{ 6: 240, 7: 240 }, { 6: 240 }, null, null]);
  const day = (words: string, month: number, date: number | null) => size({ day: { words, month, date } });
  eq("the person's own day: in this year, its month's middle when no date was said, none that is over", [Z.ownDayOf(day("18 Sept", 9, 18), "2027-03-01", 2027), Z.ownDayOf(day("the September exam", 9, null), "2027-03-01", 2027), Z.ownDayOf(day("the September exam", 9, null), "2027-09-16", 2027), Z.ownDayOf(day("the September exam", 9, null), "2027-09-30", 2027), Z.ownDayOf(day("in March", 3, 1), "2027-04-01", 2027), Z.ownDayOf(day("end of Feb", 2, 31), "2027-01-04", 2027)], ["2027-09-18", "2027-09-15", "2027-09-30", null, null, "2027-02-28"]);
}

// ── The cut-off, on 29 goals ──
{
  // id, first day, hours a week, own day, three counts of the hours, by a habit. The three were made blind to each other.
  type G = [number, string, number, [number, number | null] | null, number[], boolean?];
  const GOALS: G[] = [
    [1, "01-04", 2, null, [90, 70, 80]], [2, "01-04", 3.5, null, [90, 40, 50], true], [3, "01-04", 4, null, [125, 120, 125]], [4, "01-04", 7, null, [260, 220, 260]], [5, "03-01", 1, null, [1800, 1200, 1400]], [6, "03-01", 2, null, [220, 110, 150]],
    [7, "03-01", 10, [9, null], [700, 450, 460]], [8, "03-01", 5, null, [370, 225, 290]], [9, "03-01", 8, null, [390, 380, 360]], [10, "03-01", 1.5, null, [50, 50, 50]], [11, "03-01", 2, null, [70, 65, 70]], [12, "03-01", 3, [9, 18], [320, 180, 220]],
    [13, "03-01", 6, [10, null], [600, 400, 450]], [14, "03-01", 7, null, [250, 310, 310]], [15, "04-01", 4, null, [130, 110, 130]], [16, "03-01", 2, null, [95, 100, 90], true], [17, "04-01", 6, [7, 31], [130, 130, 130]], [18, "03-01", 3, null, [100, 80, 90]],
    [19, "03-01", 2.5, [9, 11], [85, 65, 85]], [20, "03-01", 5, null, [90, 55, 55]], [21, "03-01", 2, null, [230, 150, 220]], [22, "03-01", 3, null, [60, 60, 60]], [23, "03-01", 6, [8, 28], [125, 120, 110]], [24, "04-01", 4.5, [10, 16], [160, 160, 145]],
    [25, "04-01", 4, [11, 27], [260, 175, 175]], [26, "04-01", 2, null, [65, 60, 55]], [27, "03-01", 1.5, null, [70, 60, 65], true], [28, "03-01", 5, [10, 10], [185, 170, 180]], [29, "07-01", 8, null, [1400, 1500, 1200]],
  ];
  const mid = (x: number[]): number => [...x].sort((a, b) => a - b)[1];
  // On as many days as give whole fives of minutes: rounding is no part of what is tried here.
  const time = (h: number): Z.Time => { const n = [5, 4, 3, 2, 1, 6, 7].find((x) => (h * 60) / x <= 240 && Number.isInteger((h * 12) / x))!; const days = ALL.slice(0, n); return { hoursPerWeek: h, days, times: Object.fromEntries(days.map((d) => [d, (h * 60) / n])) }; };
  const big = GOALS.filter(([, from, h, own, n, habit]) => Z.lookAt(exactly(mid(n), { by: habit ? "HABIT" : "HOURS", day: own && { words: "x", month: own[0], date: own[1] } }), time(h), `2027-${from}`, 2027).verdict === "BIG").map((g) => g[0]);
  eq("too big: the eight most of the estimators called so and hours decide, and no other", big, [5, 6, 7, 8, 12, 13, 21, 29]);
}

// ── What comes of it ──
const TIME = { hoursPerWeek: 8, days: [1, 3, 4, 6], times: { 1: 90, 3: 90, 4: 90, 6: 210 } };
{
  const year = (h: number, more: Partial<Z.Size> = {}, from = "2027-01-01") => Z.lookAt(exactly(h, more), TIME, from, 2027);
  const has = year(1).hours;
  eq("fits up to the hours there are, tight up to 1.3 times, then too big", [has * 0.99, has * 1.01, has * 1.29, has * 1.31].map((h) => year(h).verdict), ["FITS", "TIGHT", "TIGHT", "BIG"]);
  eq("a habit is never too big, and nothing is said of hours", [year(9999, { by: "HABIT" }).verdict, Z.sizeLine(Z.roadFor(exactly(9999, { by: "HABIT" }), TIME, "2027-01-01", 2027, null), year(9999, { by: "HABIT" }))], ["FITS", ""]);
  const walk = year(50, { by: "BODY", weeks: { low: 30, high: 40 } }, "2027-08-01");
  check("a body's weeks decide where they are the longer", walk.verdict === "BIG" && walk.byWeeks && year(50, { by: "BODY", weeks: { low: 10, high: 12 } }, "2027-08-01").verdict === "FITS" && !year(900, { by: "BODY", weeks: { low: 10, high: 12 } }, "2027-08-01").byWeeks, walk);
  eq("half of the sum and half of the count of the whole", Z.neededOf(size({ total: { low: 400, high: 1600 } })), { low: 200, high: 800 });
  eq("a count with no total, or no parts' hours, is the other one", [Z.neededOf(size({ total: none })), Z.neededOf({ parts: [], total: { low: 5, high: 9 } })], [{ low: 100, high: 400 }, { low: 5, high: 9 }]);
  const four = [stage(40), stage(120), stage(360), stage(900)];
  const artist = Z.lookAt(exactly(1900, { stages: four }), TIME, "2027-07-01", 2027);
  eq("the year's part is the furthest stage that its hours hold", [artist.part, artist.short, artist.far, Z.yearsWords(artist)], [1, false, false, "about 5 years"]);
  eq("…the next one with twice the time", Z.lookAt(exactly(1900, { stages: four }), { ...TIME, hoursPerWeek: 16, times: { 1: 180, 3: 180, 4: 180, 6: 240 } }, "2027-07-01", 2027).part, 2);
  const slow = Z.lookAt(exactly(1900, { stages: four }), { hoursPerWeek: 0.5, days: [7], times: null }, "2027-11-20", 2027);
  eq("not even the first: it says so, and no year is named past five", [slow.part, slow.short, slow.far, Z.yearsWords(slow)], [0, true, true, "more than 5 years"]);
  eq("from October to November it may wait for a whole year, when it fits one", [year(300, {}, "2027-11-20").waits, year(300, {}, "2027-06-01").waits, year(900, {}, "2027-11-20").waits, year(300, { day: { words: "x", month: 12, date: 20 } }, "2027-11-20").waits], [true, false, false, false]);
  const road = Z.roadFor(exactly(1900, { stages: four }), TIME, "2027-07-01", 2027, "PART");
  eq("the years after it, a line each, and the end", Z.roadLines(road, TIME, "2027-07-01").map((r) => [r.when, r.what]), [["2027, this year", "At 120 hours."], ["2028", "At 360 hours."], ["2029", "At 900 hours."], ["In the end", "The end."]].map((x, k) => (k === 2 ? [String(2027 + Math.ceil((900 - artist.hours) / Z.hoursBetween(TIME, "2028-01-01", "2028-12-31"))), x[1]] : x)));
  eq("nothing chosen or all of it: no road", [Z.roadLines({ ...road, choice: "ALL", part: null }, TIME, "2027-07-01"), Z.roadLines(Z.roadFor(exactly(20, { stages: four }), TIME, "2027-07-01", 2027, "PART"), TIME, "2027-07-01")], [[], []]);
  eq("with no stage there is no part to take", Z.roadFor(exactly(1900), TIME, "2027-07-01", 2027, "PART").choice, "ALL");
  eq("rounded as far as anyone can know it", [7, 43, 187, 1434].map(Z.roundHours), [7, 45, 190, 1400]);
  check("tight and all of it are said, in hours, with its day", /tight.*roughly.*before your day, 18 September/.test(Z.sizeLine(Z.roadFor(exactly(260, { day: { words: "x", month: 9, date: 18 } }), TIME, "2027-03-01", 2027, null), Z.lookAt(exactly(260, { day: { words: "x", month: 9, date: 18 } }), TIME, "2027-03-01", 2027))) && /You take all of it/.test(Z.sizeLine({ ...road, choice: "ALL" }, artist)) && Z.sizeLine(road, artist) === "", Z.sizeLine({ ...road, choice: "ALL" }, artist));
  const own = { day: { words: "x", month: 9, date: 18 } };
  const speech = Z.lookAt(exactly(250, { ...own, stages: [stage(50), stage(130)] }), { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-03-01", 2027);
  eq("with a day of their own nothing of it is put into a later year", [speech.verdict, speech.part, Z.roadLines(Z.roadFor(exactly(250, { ...own, stages: [stage(50), stage(130)] }), { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-03-01", 2027, "PART"), { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-03-01")], ["BIG", 0, []]);
  const body = exactly(500, { by: "BODY", weeks: { low: 200, high: 240 }, stages: [stage(50, [1], { weeks: { low: 20, high: 30 } }), stage(190, [1], { weeks: { low: 120, high: 150 } })] });
  eq("a later stage that the calendar holds back stands in the year the calendar gives it", Z.roadLines(Z.roadFor(body, { hoursPerWeek: 6, days: [1, 3, 5] }, "2027-03-01", 2027, "PART"), { hoursPerWeek: 6, days: [1, 3, 5] }, "2027-03-01").map((r) => r.when), ["2027, this year", "2029", "In the end"]);
  eq("months are said as months, and no year past five", [Z.yearsWords({ years: { low: 0.5, high: 0.7 }, far: false }), Z.yearsWords({ years: { low: 1, high: 9.6 }, far: false }), Z.yearsWords({ years: { low: 2.6, high: 4.4 }, far: false }), Z.yearsWords(Z.lookAt(exactly(200, { day: { words: "x", month: 4, date: 1 } }), { hoursPerWeek: 7, days: [1, 2, 3, 4, 5] }, "2027-01-03", 2027))], ["about 6 to 8 months", "1 year at the least, and perhaps more than 5", "about 3 to 4 years", "about 6 months"]);
  const early = Z.lookAt(exactly(200, { by: "BODY", day: { words: "x", month: 2, date: 14 }, stages: [stage(20, [1], { weeks: { low: 10, high: 10 } })] }), { hoursPerWeek: 7, days: [1, 2, 3, 4, 5] }, "2027-01-03", 2027);
  eq("a part that the calendar is too short for asks for no more hours", [early.short, early.shortByWeeks, slow.shortByWeeks], [true, true, false]);
  check("a month of their own is said as a month", Z.untilWords({ until: "2027-09-14", own: true, dated: false }) === "before your day in September");
  // A draft that lay a while
  const four8 = { hoursPerWeek: 8, days: [1, 2, 3, 4] };
  const lay = (h: number, from: string, choice: Z.Choice = null, more: Partial<Z.Size> = {}, later = "2027-10-01", year = 2027) => Z.chooseAnew(Z.roadFor(exactly(h, more), four8, from, 2027, choice), four8, later, year);
  eq("what fitted in March and no longer does in October is chosen; what still does, or was taken whole knowing, is not", [lay(200, "2027-03-01"), lay(60, "2027-03-01"), lay(900, "2027-03-01", "ALL"), lay(900, "2027-03-01", "PART", { stages: [stage(50), stage(300)] }), lay(900, "2027-03-01", "PART", { stages: [stage(50), stage(300)] }, "2027-03-20")], [true, false, false, true, false]);
  eq("in another year what no longer fits is chosen, what does is not", [lay(900, "2027-03-01", null, {}, "2028-01-02", 2028), lay(200, "2027-03-01", null, {}, "2028-01-02", 2028), lay(900, "2027-03-01", "PART", { stages: [stage(50), stage(300)] }, "2028-01-02", 2028)], [true, false, true]);
  eq("a day later nothing is asked twice, even at the edge", (() => { const h = Z.hoursBetween(four8, "2027-03-01", "2027-12-31") * 1.299; return [Z.lookAt(exactly(h), four8, "2027-03-01", 2027).verdict, Z.lookAt(exactly(h), four8, "2027-03-09", 2027).verdict, lay(h, "2027-03-01", null, {}, "2027-03-09")]; })(), ["TIGHT", "BIG", false]);
  const weeksOf = { by: "BODY" as const, stages: [stage(15, [1], { weeks: { low: 4, high: 6 } }), stage(42, [1], { weeks: { low: 28, high: 34 } })], weeks: { low: 100, high: 120 } };
  const six = { hoursPerWeek: 6, days: [1, 2, 3, 4] };
  eq("a part whose weeks are no longer there is chosen again", [Z.roadFor(exactly(500, weeksOf), six, "2027-03-02", 2027, "PART").part, ...["2027-03-20", "2027-09-02"].map((d) => Z.chooseAnew(Z.roadFor(exactly(500, weeksOf), six, "2027-03-02", 2027, "PART"), six, d, 2027))], [1, false, true]);
  const two = { hoursPerWeek: 2, days: [1, 3] };
  const first = (from: string) => Z.roadFor(exactly(900, { stages: [stage(50), stage(300)] }), two, from, 2027, "PART");
  eq("the first part, too: asked once when it has become too much, and not again when it was taken so", [first("2027-01-04").short, Z.chooseAnew(first("2027-01-04"), two, "2027-10-01", 2027), first("2027-10-01").short, Z.chooseAnew(first("2027-10-01"), two, "2027-10-01", 2027), Z.chooseAnew(first("2027-10-01"), two, "2027-11-20", 2027)], [undefined, true, true, false, false]);
  check("…and the page says so before it is started", /^Even this year's part takes roughly 50 hours, and you have about/.test(Z.sizeLine(first("2027-01-04"), Z.lookAt(first("2027-01-04").size, two, "2027-10-01", 2027))) && Z.sizeLine(first("2027-01-04"), Z.lookAt(first("2027-01-04").size, two, "2027-01-04", 2027)) === "");
  const speak = Z.roadFor(exactly(250, { ...own, stages: [stage(50), stage(130)] }), { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-03-01", 2027, "PART");
  const over = (d: string) => [Z.chooseAnew(speak, { hoursPerWeek: 3, days: [1, 3, 5] }, d, 2027), /has passed/.test(Z.sizeLine(speak, Z.lookAt(speak.size, { hoursPerWeek: 3, days: [1, 3, 5] }, d, 2027))), Z.roadLines(speak, { hoursPerWeek: 3, days: [1, 3, 5] }, d).length];
  eq("a day that went by while the draft lay is said, asked once, and leads to no later year", [over("2027-03-05"), over("2027-09-21"), Z.chooseAnew(Z.roadFor(speak.size, { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-09-21", 2027, "ALL"), { hoursPerWeek: 3, days: [1, 3, 5] }, "2027-09-22", 2027)], [[false, false, 0], [true, true, 0], false]);
  eq("the same date a year on is another day: it is said and chosen", [Z.chooseAnew(speak, { hoursPerWeek: 3, days: [1, 3, 5] }, "2028-01-02", 2028), Z.chooseAnew({ ...speak, choice: "ALL", part: null }, { hoursPerWeek: 3, days: [1, 3, 5] }, "2028-01-02", 2028), /^This is a goal for 2028 now, and the day it was for is in 2027/.test(Z.sizeLine(speak, Z.lookAt(speak.size, { hoursPerWeek: 3, days: [1, 3, 5] }, "2028-01-02", 2028)))], [true, true, true]);
  const five = { hoursPerWeek: 5, days: [1, 2, 3, 4, 5] };
  eq("what a whole year holds is never bigger than one year", [["2027-07-01", 243], ["2027-10-15", 243], ["2027-10-15", 900]].map(([d, h]) => { const l = Z.lookAt(exactly(h as number), five, d as string, 2027); return [l.verdict, l.aYear, l.waits]; }), [["BIG", true, false], ["BIG", true, true], ["BIG", false, false]]);
  eq("one week is a week", [Z.weeksWords({ low: 1, high: 1 }), Z.weeksWords({ low: 1, high: 3 })], ["1 week", "1 to 3 weeks"]);
  check("nobody is told that they took all of it when they never chose", !/You take all/.test(Z.sizeLine(Z.roadFor(exactly(300), four8, "2027-03-01", 2027, null), Z.lookAt(exactly(300), four8, "2027-10-01", 2027))));
  const sept = { ...Z.roadFor(exactly(80, own), { hoursPerWeek: 4, days: [1, 3] }, "2027-04-01", 2027, null) };
  check("fewer hours are held against the person's own day, not the year's end", Z.shortBy(sept, { hoursPerWeek: 4, days: [1, 3] }, { hoursPerWeek: 2, days: [1] }, "2027-04-01", "2027-05-01", "2027-12-31") !== null);
  const twice = { ...Z.roadFor(exactly(200), { hoursPerWeek: 3, days: [1, 3] }, "2027-01-03", 2027, null), done: { hours: 117, to: "2027-10-01" } };
  check("each stretch counts with the hours it had", Math.abs(Z.goneBy(twice, { hoursPerWeek: 10, days: [1, 3, 5] }, "2027-01-03", "2027-11-01") - 117 - Z.hoursBetween({ hoursPerWeek: 10, days: [1, 3, 5] }, "2027-10-01", "2027-10-31")) < 0.01 && Z.shortBy(twice, { hoursPerWeek: 10, days: [1, 3, 5] }, { hoursPerWeek: 2, days: [1] }, "2027-01-03", "2027-11-01", "2027-12-31") !== null);
  check("a result of the person's own has no hours to be short of", Z.shortBy({ ...twice, edited: true }, { hoursPerWeek: 10, days: [1, 3, 5] }, { hoursPerWeek: 2, days: [1] }, "2027-01-03", "2027-11-01", "2027-12-31") === null);
  const less = (hoursPerWeek: number) => Z.shortBy(road, TIME, { hoursPerWeek, days: [1, 3], times: null }, "2027-07-01", "2027-09-01", "2027-12-31");
  check("less time for the same aim is said, more is not, and none for a goal with no count", less(1) !== null && less(40) === null && Z.shortBy(null, TIME, TIME, "2027-07-01", "2027-09-01", "2027-12-31") === null && Z.shortBy(road, TIME, TIME, "2027-07-01", "2027-07-01", "2027-12-31") === null, [less(1), less(40)]);
}

// ── What is asked, and read back ──
const input: P.YearInput = { slot: 0, words: "I want to draw characters for games and sing on 18 September", reason: "my brother makes games", level: "stiff bodies", limits: "not on Sundays", hoursPerWeek: 8, daysPerWeek: 4, weekdays: [1, 3, 4, 6], answers: [], times: TIME.times, from: "2027-07-01", year: 2027 };
{
  const p = P.REQUEST.size(input).prompt;
  check("the count is asked for without a word of the time there is", !/8 hours a week|210 minutes|Saturday|2027|31 December|hours in all/.test(p) && p.includes(input.words) && p.includes(input.limits), p.match(/.{40}(?:8 hours a week|210 minutes|Saturday|2027|31 December|hours in all).{40}/)?.[0]);
  const month = (words: string, day: string, n: number): number | null => { const r = P.readSize({ ...sizeAnswer(6, "the whole"), day, month: n, date: 12 }, { ...input, words: `the whole ${words}` }); return r.ok && r.value.status === "OK" ? (r.value.size.day?.month ?? null) : null; };
  eq("a marathon is no day in March, nor Maya's birthday one in May", [month("the marathon on 12 October", "the marathon on 12 October", 10), month("Maya's birthday on 12 October", "Maya's birthday on 12 October", 10), month("at the market in November", "at the market in November", 11), month("on 12 October", "on 12 October", 9), month("by Christmas", "by Christmas", 12)], [10, 10, 11, 10, 12]);
  // A day said some other way: found by the calendar, and the count is told nothing of today.
  const dayOf = (words: string, day: string, n = 0, date = 0, from = "2027-01-03", last = true) => { const r = P.readSize({ ...sizeAnswer(6, "the whole"), day, month: n, date }, { ...input, from, year: 2027, words: `the whole ${words}` }, last); return !r.ok ? r.error : r.value.status === "OK" ? (r.value.size.day ? [r.value.size.day.month, r.value.size.day.date, r.value.size.day.year ?? 2027] : (r.value.size.undated ?? null)) : null; };
  eq("in six weeks, at Easter, in three months and next month are days", [dayOf("in six weeks", "in six weeks"), dayOf("in six weeks", "in six weeks", 9, 1), dayOf("at Easter", "at Easter"), dayOf("at Easter", "at Easter", 0, 0, "2027-05-01"), dayOf("in three months", "in three months"), dayOf("next month", "next month"), dayOf("in 2 months' time", "in 2 months", 0, 0, "2027-11-20")], [[2, 14, 2027], [2, 14, 2027], [3, 28, 2027], [4, 16, 2028], [4, 3, 2027], [2, null, 2027], [1, 20, 2028]]);
  const inDecember = (words: string, today: string) => { const r = P.readSize({ ...sizeAnswer(6, "the whole"), day: words, month: 0, date: 0 }, { ...input, today, from: "2028-01-01", year: 2028, words: `the whole ${words}` }, true); return r.ok && r.value.status === "OK" ? [r.value.size.day?.month, r.value.size.day?.date, r.value.size.day?.year ?? 2028] : null; };
  eq("…counted from the day it was said on, not from the goal's first", [inDecember("in six weeks", "2027-12-10"), inDecember("next month", "2027-12-10"), inDecember("in three weeks", "2027-12-05"), inDecember("in one month", "2027-12-31")], [[1, 21, 2028], [1, null, 2028], [12, 26, 2027], [1, 31, 2028]]);
  eq("half a year, a couple of months, half an hour a day and Christmas", [dayOf("in half a year", "in half a year"), dayOf("in a couple of months", "in a couple of months"), dayOf("at Christmas", "at Christmas")], [[7, 3, 2027], [3, 3, 2027], [12, 25, 2027]]);
  const gran = P.readSize({ ...sizeAnswer(6, "the whole"), soon: "she is 91" }, { ...input, words: "the whole with my gran, she is 91" }, true);
  const granRoad = gran.ok && gran.value.status === "OK" ? { ...Z.roadFor(gran.value.size, { hoursPerWeek: 2, days: [1, 3] }, "2027-01-04", 2027, "PART") } : null;
  check("for someone who can't wait nothing is left for a later year", granRoad?.size.soon === "she is 91" && granRoad.part !== null && Z.roadLines(granRoad, { hoursPerWeek: 2, days: [1, 3] }, "2027-01-04").length === 0 && !/later year/.test(P.REQUEST.frame({ ...input, road: roadOn(granRoad, null) }).prompt.split("status")[0]), granRoad);
  eq("one in another year is none of this one's, and one that is over is the next", [dayOf("in June 2028", "in June", 6), dayOf("in June 2028", "in June 2028", 6), dayOf("on 20 March", "on 20 March", 3, 20, "2027-10-15"), dayOf("in June next year", "in June next year", 6), dayOf("on 18 September 2027", "on 18 September", 9, 18)], [[6, null, 2028], [6, null, 2028], [3, 20, 2028], [6, null, 2028], [9, 18, 2027]]);
  check("…it is asked for when the count forgets it, in this year only, and a week's rhythm is no day", /in six weeks/.test(String(dayOf("in six weeks", "", 0, 0, "2027-01-03", false))) && dayOf("in June 2028", "", 0, 0, "2027-01-03", false) === null && dayOf("practising twice in a week", "", 0, 0, "2027-01-03", false) === null, [dayOf("in six weeks", "", 0, 0, "2027-01-03", false), dayOf("in June 2028", "", 0, 0, "2027-01-03", false), dayOf("practising twice in a week", "", 0, 0, "2027-01-03", false)]);
  eq("a figure beside a day is no year of it, and a year gone by is another day's", [dayOf("Row at the regatta in May, 2000 m in under 7 minutes", "in May", 5), dayOf("Pass the JLPT N3 in July with 2000 words", "in July", 7), dayOf("earn it in June, 2000 dollars", "in June", 6), dayOf("I ran the marathon in October 2024 in 4:40 and want to run it again in October", "in October", 10), dayOf("I failed the exam in June 2026. Pass it on the second try in June", "in June", 6), dayOf("ready on 18 September, 2028", "on 18 September", 9, 18), dayOf("In May 2026 I fell. In May 2027 I run", "In May", 5)].map((x) => (x as unknown[])[2]), [2027, 2027, 2027, 2027, 2027, 2028, 2027]);
  eq("a feast keeps what stands around it, and its own year", [dayOf("at Greek Easter", "at Greek Easter", 5, 2), dayOf("at Orthodox Easter", "at Orthodox Easter"), dayOf("two weeks before Christmas", "two weeks before Christmas", 12, 11), dayOf("the weekend after Easter", "the weekend after Easter", 4, 3), dayOf("on the first Sunday of next month", "on the first Sunday of next month", 2, 7), dayOf("the Friday before Easter", "the Friday before Easter", 3, 26), dayOf("on Christmas Eve", "on Christmas Eve"), dayOf("at Christmas 2028", "at Christmas 2028"), dayOf("at Christmas next year", "at Christmas"), dayOf("at Easter next year", "at Easter next year"), dayOf("before Easter", "before Easter", 4, 1)], [[5, 2, 2027], [5, 2, 2027], [12, 11, 2027], [4, 3, 2027], [2, 7, 2027], [3, 26, 2027], [12, 24, 2027], [12, 25, 2028], [12, 25, 2028], [4, 16, 2028], [3, 28, 2027]]);
  const june = exactly(180, { day: { words: "in June 2028", month: 6, date: null, year: 2028 } });
  const now = Z.lookAt(june, { hoursPerWeek: 5, days: [1, 2, 3, 4, 5] }, "2027-01-04", 2027);
  check("…so the hours go to 31 December, and the person is told of both", now.until === "2027-12-31" && !now.own && now.verdict === "FITS" && /June 2028 comes after this year/.test(Z.dayNote(june, now)) && Z.lookAt(june, { hoursPerWeek: 5, days: [1, 2, 3, 4, 5] }, "2028-01-01", 2028).own, [now.until, Z.dayNote(june, now)]);
  check("a day nobody can find is said to be none", dayOf("at the end of term", "at the end of term") === "at the end of term" && /has no month/.test(String(dayOf("at the end of term", "at the end of term", 0, 0, "2027-01-03", false))) && /not its month/.test(Z.dayNote({ by: "HOURS", day: null, undated: "at the end of term" }, now)));
  const ends = (words: string, from = "2027-02-15") => Z.ownDayOf({ day: { words, month: 3, date: null } }, from, 2027);
  eq("the end of a month is its last day, its beginning an early one", [ends("at the end of March"), ends("late March"), ends("in early March"), ends("in March"), ends("in March", "2027-03-20")], ["2027-03-31", "2027-03-31", "2027-03-05", "2027-03-15", "2027-03-31"]);
  const wed = (from: string, stages: Z.Stage[], total: number) => Z.roadLines({ ...Z.roadFor(exactly(total, { stages, day: { words: "in March 2028", month: 3, date: null, year: 2028 } }), { hoursPerWeek: 1.5, days: [1, 3, 5] }, from, 2027, "PART"), choice: "PART", part: 0 }, { hoursPerWeek: 1.5, days: [1, 3, 5] }, from).map((x) => x.when);
  eq("for a day in a later year nothing comes after that day", [wed("2027-03-04", [stage(40), stage(300)], 600), wed("2027-03-04", [stage(40), stage(70)], 600), wed("2027-03-04", [stage(40), stage(65)], 78)], [[], ["2027, this year", "2028"], ["2027, this year", "2028", "On your day"]]);
  const march = exactly(180, { day: { words: "20 March", month: 3, date: 20, year: 2028 } });
  const wait = (s: Z.Size) => Z.lookAt(s, { hoursPerWeek: 5, days: [1, 2, 3, 4, 5] }, "2027-10-15", 2027).waits;
  eq("nobody is sent to wait for a year that their day cuts short", [wait(march), wait(exactly(180))], [false, true]);
  const all = (h: number) => { const s = exactly(h); return Z.sizeLine({ ...Z.roadFor(s, TIME, "2027-01-01", 2027, "ALL") }, Z.lookAt(s, TIME, "2027-01-01", 2027)); };
  const has = Z.lookAt(exactly(1), TIME, "2027-01-01", 2027).hours;
  check("just over is a good way, far over is a start", /good way/.test(all(has * 1.4)) && /a start on each part/.test(all(has * 4)), [all(has * 1.4), all(has * 4)]);
  const habit = P.readSize({ ...sizeAnswer(1), by: "HABIT", like: "HABIT", parts: [{ name: "Notice", low: 0, high: 0 }, { name: "Say", low: 0, high: 0 }], total: { low: 0, high: 0 }, weeks: { low: 8, high: 12 } }, { ...input, words: "stop shouting" });
  check("a habit has parts and weeks, and no hours are asked of it", habit.ok && habit.value.status === "OK" && habit.value.size.parts.length === 2 && /takes: 8 to 12 weeks/.test(P.REQUEST.frame({ ...input, road: { size: habit.value.size, part: null, all: false } }).prompt), habit);
  const good: Record<string, unknown> = { ...sizeAnswer(6, "draw characters for games"), day: "18 September", month: 9, date: 18 };
  const read = (more: object, last = false, i = input) => P.readSize({ ...good, ...more }, i, last);
  const said = (more: object): string => { const r = read(more); return r.ok ? "" : r.error; };
  const at = read({});
  check("a good count is read", at.ok && at.value.status === "OK" && at.value.size.parts.length === 4 && at.value.size.stages.length === 2 && at.value.size.day?.month === 9 && at.value.size.day.date === 18, at);
  eq("what is wrong with a count is said", [said({ parts: [] }), said({ total: { low: 900, high: 1900 } }), said({ like: "TRADE", parts: good.parts as object[], total: { low: 20, high: 40 } }), said({ stages: [] }), said({ stages: [{ ...(good.stages as object[])[0], low: 110, high: 150 }] }), said({ stages: [{ ...(good.stages as object[])[0], uses: "paint horses" }] }), said({ stages: [{ ...(good.stages as object[])[0], parts: [] }] }), said({ day: "3 October" }), said({ day: "" }), said({ end: "" })].map((e) => /parts has 0/.test(e) ? 1 : /the parts come to/.test(e) ? 2 : /stages is empty/.test(e) ? 4 : /first stage takes about/.test(e) ? 5 : /not in my words/.test(e) ? 6 : /none of the parts/.test(e) ? 7 : /I never said/.test(e) ? 8 : /I named "18 September"/.test(e) ? 9 : /end is empty/.test(e) ? 10 : e), [1, 2, 2, 4, 5, 6, 7, 8, 9, 10]);
  check("a count far outside what such a thing takes is looked at twice", /takes 500 to 10000/.test(said({ like: "TRADE", parts: [{ name: "A", low: 20, high: 40 }, { name: "B", low: 20, high: 40 }], total: { low: 40, high: 80 } })) && said({ like: "SKILL" }) === "", said({ like: "SKILL" }));
  check("…and the second answer is taken as it is, its own faults left out", (() => { const r = read({ total: { low: 0, high: 0 }, stages: [], day: "3 October", end: "", like: "TRADE" }, true); return r.ok && r.value.status === "OK" && r.value.size.day === null && r.value.size.end === input.words && r.value.size.total.high === 240; })());
  check("with no parts there is no count, the second time either", !read({ parts: [] }, true).ok);
  const odd = read({ parts: [{ name: "", low: 1, high: 2 }, ...(good.parts as object[])], stages: [{ ...(good.stages as object[])[0], parts: [1, 2, 5, 9] }] });
  check("a part that can't be read leaves the others their stages", odd.ok && odd.value.status === "OK" && odd.value.size.stages[0].parts.join() === "1,4", odd);
  const back = read({ parts: (good.parts as { name: string; low: number; high: number }[]).map((x) => ({ ...x, low: x.high, high: x.low })) });
  check("low and high the wrong way round are turned", back.ok && back.value.status === "OK" && back.value.size.parts.every((x) => x.hours.low < x.hours.high));
  const limit = (text: string) => { const r = read({ limit: text }, false, { ...input, limits: "$5,000 saved" }); return r.ok && r.value.status === "OK" ? r.value.size.limit : "?"; };
  eq("money in the limit is the person's own or the line goes", [limit("you have $5,000 and it costs more"), limit("it costs $90,000")], ["You have $5,000 and it costs more", ""]);
  const ask = { status: "ASK", questions: [{ text: "Which characters?", options: [] }], why: "" };
  check("it may ask once, and after that it counts", P.readSize(ask, input).ok && !P.readSize(ask, { ...input, answers: [{ q: "a", a: "b" }] }).ok);
  const no = P.readSize({ status: "REFUSED", why: "That would hurt you." }, input);
  check("what can't be made safe is refused before it is counted", no.ok && no.value.status === "REFUSED");
}

// ── This year's part in every prompt ──
const SIZE: Z.Size = { ...size(), parts: ["Figures", "Hands", "Composition", "Clients"].map((name) => ({ name, hours: { low: 100, high: 300 } })), total: { low: 400, high: 1200 }, stages: [stage(150, [1, 2], { result: "You have one finished character in colour." })] };
const part = { size: SIZE, part: SIZE.stages[0], all: false };
const frameRaw = (needs: object[], more: object = {}) => ({
  status: "OK", questions: [], why: "", kind: "SKILL", theme: "Other", name: "Draw", activity: "", hardPart: "You stop at the hands.", result: "You have one finished character in colour and sang on 18 September.", because: "Your brother can use it.", proof: "Open the finished character in colour and name its parts.",
  asked: [{ mine: "one finished character", shown: "the finished character in colour" }], unit: "", startFigure: null, yearFigure: null, changed: "", material: [{ name: "The character", toChoose: false }], watch: [], limits: [], needs, ...more,
});
{
  const frame = P.readFrame(frameRaw([{ name: "Figures", weight: 60, have: "NO", out: "", from: [1] }, { name: "Hands", weight: 30, have: "NO", out: "", from: [2] }, { name: "Colour", weight: 10, have: "NO", out: "", from: [] }]), false, false, input.words, part);
  check("a frame for this year's part is read", frame.ok && frame.value.status === "OK", frame);
  if (!frame.ok || frame.value.status !== "OK") throw new Error("no frame");
  const f = frame.value.frame;
  eq("what is for later stands in it by name, and is none of this year's", f.needs!.map((n) => [n.name, n.out]), [["Figures", ""], ["Hands", ""], ["Colour", ""], ["Composition", Z.LATER], ["Clients", Z.LATER]]);
  const i = { ...input, road: part };
  const c: P.YearContext = { input: i, frame: f, months: [], steps: [] };
  const rows: P.PeriodRow[] = [10, 11, 12].map((m) => ({ no: m, quarter: 4, from: `2027-${m}-01`, to: `2027-${m}-28`, closes: m === 12 ? "YEAR" : "MONTH", steps: 10 }));
  const aim = { title: "T", result: "R", proof: "P", because: "B", figure: null };
  const d: P.YearDraft = { quarters: [{ quarter: 4, ...aim }], months: rows.map((r) => ({ no: r.no, ...aim })) };
  const month = { ...aim, bottleneck: "b", method: "m", parts: ["a", "b"], measure: "?", topics: [], spare: { title: "t", do: "d", rightWhen: "r", because: "b", tip: "" } };
  const ask: P.StepsAsk = { month, aim: "P", daysToProof: 5, slots: [{ day: "Mon 4 Oct", minutes: 90, part: "a" }], rehearse: false };
  const all = { frame: P.REQUEST.frame(i), year: P.REQUEST.year(i, f, rows, 60), quarter: P.REQUEST.quarter(c, d, rows, 60), plan: P.REQUEST.plan(c, d, rows, 60), month: P.REQUEST.month(c, { draft: d.months[0], quarter: d.quarters[0], period: rows[0], minutes: 60, had: [] }), steps: P.REQUEST.steps(c, ask), check: P.REQUEST.check(c, ask, [{ title: "t", do: "d", rightWhen: "r", because: "b", tip: "", part: "a", load: null }]) };
  eq("no prompt of a split goal says that the whole must be true by December", Object.entries(all).filter(([, r]) => r.prompt.includes(`31 December: ${input.words}`) || !r.prompt.includes("What this year ends with: You have one finished character in colour.") || !/not in this one: I want to draw characters/.test(r.prompt) || !r.prompt.includes("Kept for later years: no step, no proof and no part of a month is for it: Composition, Clients")).map(([k]) => k), []);
  check("its frame is for the part, and no longer for every thing that was asked for", !all.frame.prompt.includes("result keeps every part of what I asked for") && all.frame.prompt.includes("1. Figures; 2. Hands") && !all.frame.prompt.includes("3. Composition") && /counted before by number: 1\. Figures; 2\. Hands\n/.test(all.frame.prompt));
  check("a day of their own goes into the limits", P.REQUEST.frame({ ...i, road: { ...part, size: { ...SIZE, day: { words: "18 September", month: 9, date: 18 } } } }).prompt.includes("It is done on my own day, and that day goes into limits"));
  const thing = "What I asked to have in the end";
  check("a part's proof opens what the year ends with, never what is kept for later", !all.frame.prompt.includes(thing) && all.frame.prompt.includes("never in those of what is kept for later") && P.REQUEST.frame(input).prompt.includes(thing));
  const onDay = (month: number, date: number): boolean[] => { const p = P.REQUEST.frame({ ...i, road: { ...part, size: { ...SIZE, day: { words: "my day", month, date } } } }).prompt; return [p.includes("once more, with less help"), p.includes("That day is the year's proof")]; };
  const whole12 = (month: number) => P.REQUEST.frame({ ...i, road: { size: { ...SIZE, day: { words: "my day", month, date: 12 } }, part: null, all: false } }).prompt.includes("That day is the year's proof");
  eq("…for a goal taken whole as well", [whole12(12), whole12(9)], [true, false]);
  eq("a day in December is the proof itself, with no second one after it", [onDay(9, 18), onDay(12, 1), onDay(12, 19)], [[true, false], [false, true], [false, true]]);
  const dayOf = P.REQUEST.year({ ...i, road: { ...part, size: { ...SIZE, day: { words: "18 September", month: 9, date: 18 } } } }, f, rows, 60).prompt;
  check("their own day is never said to be in a later year", dayOf.includes("its day is in this year") && !dayOf.includes("in a later year and not in this one") && all.year.prompt.includes("in a later year and not in this one"));
  check("more than four hours a day is never told as planned", /30 hours a week on 5 days .*at most 4 hours a day are planned.*about 1040/.test(P.REQUEST.frame({ ...input, hoursPerWeek: 30, daysPerWeek: 5, weekdays: [1, 2, 3, 4, 5], times: Z.longDays(30, [1, 2, 3, 4, 5]), from: "2027-01-01" }).prompt), P.REQUEST.frame({ ...input, hoursPerWeek: 30, daysPerWeek: 5, weekdays: [1, 2, 3, 4, 5], times: Z.longDays(30, [1, 2, 3, 4, 5]), from: "2027-01-01" }).prompt.match(/^Time:.*$/m)?.[0]);
  const whole = P.REQUEST.frame({ ...input, road: { size: SIZE, part: null, all: true } }).prompt;
  check("taken whole against its size, FRAME is told that the person knows", whole.includes(`31 December: ${input.words}`) && whole.includes("chose to take all of it on") && whole.includes("4. Clients, 100 to 300 hours") && whole.includes("result keeps every part of what I asked for"));
  const plain = P.REQUEST.frame(input);
  check("with no count it is asked as before", !plain.prompt.includes("counted before") && !JSON.stringify(plain.schema).includes('"from"') && JSON.stringify(P.REQUEST.frame(i).schema).includes('"from"'));
  const whole4 = { size: SIZE, part: null, all: false };
  const three = [1, 2, 4].map((k) => ({ name: SIZE.parts[k - 1].name, weight: 30, have: "NO", out: "", from: [k] }));
  const miss = P.readFrame(frameRaw(three), false, false, input.words, whole4);
  check("a skill that was counted and is in no need is sent back by name", !miss.ok && /3\. Composition/.test(miss.error), miss);
  const kept = P.readFrame(frameRaw(three), false, true, input.words, whole4);
  check("…and left out again, the person is told of it", kept.ok && kept.value.status === "OK" && kept.value.frame.needs!.some((n) => n.name === "Composition" && n.out === Z.UNSAID), kept);
  const named = P.readFrame(frameRaw([...three, { name: "Composition", weight: 5, have: "NO", out: "", from: [] }]), false, true, input.words, whole4);
  check("one that is there under its own name isn't there twice", named.ok && named.value.status === "OK" && named.value.frame.needs!.length === 4);
  const many = P.readFrame(frameRaw([...Array.from({ length: 14 }, (_, k) => ({ name: `Skill ${"abcdefghijklmn"[k]}`, weight: 5, have: "NO", out: "", from: k < 3 ? [k + 1] : [] })), { name: "Selling", weight: 5, have: "NO", out: "", from: [4] }]), false, true, input.words, whole4);
  check("a part held only by a need too many to keep is named as well", many.ok && many.value.status === "OK" && many.value.frame.needs!.some((n) => n.name === SIZE.parts[3].name && n.out === Z.UNSAID), many);
  const other = P.readFrame(frameRaw([1, 2, 3].map((k) => ({ name: ["Figures", "Hands", "Arranging a picture"][k - 1], weight: 30, have: "NO", out: "", from: [k] })), { result: "You have one finished character in colour, on 18 September." }), false, true, input.words, part);
  const names = other.ok && other.value.status === "OK" ? other.value.frame : null;
  check("a number it was never shown counts for nothing: what was put off is still named, and isn't this year's", names !== null && names.needs!.some((n) => n.name === "Composition" && n.out === Z.LATER) && !names.needs!.find((n) => n.name === "Arranging a picture")!.from!.length && roadOn({ size: SIZE, choice: "PART", part: 0, year: 2027 }, names)!.part!.parts.join() === "1,2", names?.needs);
  // From the answer to the words on the screen: nothing here is filled in by hand.
  const seen = needsOf({ ...names!, road: { size: SIZE, choice: "PART", part: 0, year: 2027 } }, []);
  const at = (name: string): number => seen.findIndex((n) => n.name === name) + 1;
  const off = seen.flatMap((n, k) => (n.left ? [k + 1] : []));
  const r27: Z.Road = { size: SIZE, choice: "PART", part: 0, year: 2027 };
  const there = { until: "2027-12-31", own: false, dated: false };
  const say = (leave: number[]) => Z.tickedLine(r27, tickedOf(seen, leave), there, 160);
  check("ticking what was put off is said with its hours, straight from what was read", say(off) === "" && /roughly \d+ to \d+ hours/.test(say(off.filter((n) => n !== at("Composition")))), [off, say(off), say(off.filter((n) => n !== at("Composition")))]);
  const swapped = [...off.filter((n) => n !== at("Composition")), at("Figures"), at("Hands")];
  check("…and unticking this year's own takes its hours off again", Z.tickedLine(r27, tickedOf(seen, swapped), there, 210) === "" && Z.tickedLine(r27, tickedOf(seen, swapped.slice(0, -2)), there, 210) !== "", [Z.tickedLine(r27, tickedOf(seen, swapped), there, 210), Z.tickedLine(r27, tickedOf(seen, swapped.slice(0, -2)), there, 210)]);
  const bunch = P.readFrame(frameRaw([...[1, 2].map((k) => ({ name: SIZE.parts[k - 1].name, weight: 40, have: "NO", out: "", from: [k] })), { name: "Finishing", weight: 20, have: "NO", out: "no hours left", from: [3, 4] }]), false, false, input.words, { size: SIZE, part: null, all: true });
  check("what is left out under one name is named one by one", bunch.ok && bunch.value.status === "OK" && bunch.value.frame.needs!.some((n) => n.name === "Finishing: composition, clients" && n.out === "no hours left"), bunch);
  const fixed = P.readFrame(frameRaw([1, 2].map((k) => ({ name: ["Figures", "Hands"][k - 1], weight: 30, have: "NO", out: "", from: [k] })), { result: "You have one finished character in colour, on 18 September." }), false, true, input.words, { ...part, own: true, size: { ...SIZE, day: { words: "18 September", month: 9, date: 18 } } });
  const overDay = P.readFrame(frameRaw([1, 2].map((k) => ({ name: ["Figures", "Hands"][k - 1], weight: 30, have: "NO", out: "", from: [k] })), { result: "You have one finished character in colour, on 18 September." }), false, true, input.words, { ...part, size: { ...SIZE, day: { words: "18 September", month: 9, date: 18 } } });
  check("…but for one that is over already it is, as the card said", overDay.ok && overDay.value.status === "OK" && overDay.value.frame.needs!.some((n) => n.name === "Composition" && n.out === Z.LATER) && roadOn(Z.roadFor(exactly(20, { day: { words: "x", month: 9, date: 18 } }), TIME, "2027-03-01", 2027, null), null)!.own === true && roadOn(Z.roadFor(exactly(20, { day: { words: "x", month: 9, date: 18 } }), TIME, "2027-10-01", 2027, null), null)!.own === undefined, overDay);
  check("for a day that comes once nothing is kept for a later year", fixed.ok && fixed.value.status === "OK" && fixed.value.frame.needs!.some((n) => n.name === "Composition" && n.out === Z.PAST_DAY) && !fixed.value.frame.needs!.some((n) => n.out === Z.LATER) && outWords(Z.PAST_DAY) === "Left out: more than fits before your day", fixed);
  eq("why a part is left out, as it is read", [outWords(Z.LATER), outWords(Z.UNSAID).slice(0, 8), outWords("No hours"), outWords("you left it out")], ["Kept for a later year", "Left out", "Left out: no hours", "You left it out"]);
  const yes = [{ name: "Figures", weight: 50, have: "NO", out: "", from: [1] }, { name: "Hands", weight: 30, have: "YES", out: "", from: [2] }, { name: "Rest", weight: 20, have: "NO", out: "", from: [3, 4] }];
  const mine = P.readFrame(frameRaw(yes), false, false, input.words, whole4);
  const halved = P.readFrame(frameRaw(yes), false, true, input.words, whole4);
  check("a skill counted as still to learn is none the person has", !mine.ok && /"Hands" is YES/.test(mine.error) && halved.ok && halved.value.status === "OK" && halved.value.frame.needs!.find((n) => n.name === "Hands")!.have === "PART", [mine, halved]);
  const one = [{ name: "Drawing", weight: 100, have: "NO", out: "", from: [1, 2, 3, 4] }];
  const wide = P.readFrame(frameRaw(one), false, false, input.words, whole4);
  const told = P.readFrame(frameRaw(one), false, true, input.words, whole4);
  check("one name over all of them is sent back, and the second time says which they are", !wide.ok && /"Drawing" holds 4/.test(wide.error) && told.ok && told.value.status === "OK" && told.value.frame.needs!.some((n) => /^Drawing: figures, hands/.test(n.name)), [wide, told]);
  const part12 = { ...whole4, part: { ...stage(60), parts: [1, 2] } };
  const two = [{ name: "Figures", weight: 50, have: "NO", out: "", from: [1] }, { name: "Hands", weight: 30, have: "NO", out: "", from: [2] }];
  const back4 = (have: string) => { const r = P.readFrame(frameRaw([...two, { name: whole4.size.parts[3].name, weight: 20, have, out: "", from: [] }]), false, true, input.words, part12); const n = r.ok && r.value.status === "OK" ? r.value.frame.needs!.filter((x) => x.name === whole4.size.parts[3].name) : []; return n.map((x) => [x.have, x.out]); };
  eq("what was put off comes back neither trained nor as known, named without its number", [back4("NO"), back4("YES")], [[["NO", Z.LATER]], [["PART", Z.LATER]]]);
  const put: Z.Road = { ...Z.roadFor(exactly(560, { stages: [stage(85)] }), TIME, "2027-10-01", 2027, "PART") };
  const held = Z.lookAt(put.size, TIME, "2027-10-01", 2027);
  check("ticked on top of this year's part, its hours are said", put.part === 0 && Z.tickedLine(put, [], held, held.hours) === "" && /With what you ticked, this year takes roughly/.test(Z.tickedLine(put, [{ low: 200, high: 300 }], held, held.hours)) && Z.tickedLine(put, [{ low: 2, high: 4 }], held, held.hours) === "", [held.hours, Z.tickedLine(put, [{ low: 200, high: 300 }], held, held.hours)]);
  const unnamed = P.readFrame(frameRaw([{ name: "A", weight: 1, have: "NO", out: "", from: [1] }, { name: "B", weight: 1, have: "NO", out: "", from: [2] }, { name: "C", weight: 1, have: "NO", out: "", from: [] }], { result: "You have one finished character in colour." }), false, false, input.words, part);
  check("a day of the person's own may not vanish from a part either", !unnamed.ok && /18 September/.test(unnamed.error), unnamed);
  eq("the stand-in gives each counted part its need", (needsFor(P.REQUEST.frame({ ...input, road: whole4 }).prompt) as { from: number[] }[]).map((n) => n.from), [[1], [2], [3], [4]]);
}

// ── Something aches ──
{
  const step = (recorded: string, state: P.PastStep["state"] = "DONE"): P.PastStep => ({ n: 1, title: "t", do: "d", state, said: null, recorded, note: "" });
  const aches = (...r: string[]) => P.achesIn(r.map((x) => step(x))).length;
  eq("an ache is known by its words", ["wrist sore after 40 minutes", "My back was aching", "pain in my left knee", "hand cramped up", "had a headache", "fingers went numb", "sore throat at the end", "Saturday: 9 of 12, wrist hurts again", "stopped because my wrist hurt", "Stopped when my hand cramped", "stopped early because wrist hurt", "not finished because wrist hurts", "my back hurts", "lower back ached", "back sore after 40 minutes", "tendonitis again", "no colour done, and my wrist aches", "wrist pain not gone", "my wrist pain is not gone yet", "wrist pain hasn't gone away", "wrist pain hasn’t gone away", "the ache in my wrist is not better now", "wrist hurts and no longer bends", "hand cramped and my focus was gone", "Sore back after an hour", "aching back, stopped at 90 minutes", "after two hours back sore", "8 of 10, back sore", "stopped early, back was hurting", "2 pages, back aching", "no pain and my wrist hurts", "no headache and wrist hurts", "pain gone, then wrist sore again", "my wrist is bothering me again", "wrist stiff and tight", "wrist inflamed", "elbow flared up", "wrist tender when I rotate it", "carpal tunnel acting up", "knuckles sore", "fingertips sore from the strings", "pinched nerve in my neck", "my hand is stiff", "my shoulders are tight", "my back is stiff", "my neck is so stiff", "my wrist is quite tight", "shoulder stiff", "knee flared up", "wrist soreness after 40 min", "wrist strain, had to stop", "the soreness in my wrist is back", "fingers went stiff after an hour", "wrist is playing up", "pulled my shoulder", "tweaked my wrist on the long one", "tired eyes by the end", "my eyes got very dry", "voice went hoarse after 30 min", "hand fatigue after the second page", "painting for 2 hours made my wrist hurt", "drew the pose twice, wrist sore", "neck discomfort all through", "My wrist hurts after writing 40 sentences", "my hand cramped after writing 40 sentences", "Throat sore after reading the phrases aloud", "Hands hurt after inking the character", "Hand sore from the pose drawings", "Hand cramped after writing 40 sentences", "wrote 40 characters in Chinese, hand sore", "read two chapters, neck aching", "did the vocab, my eyes hurt", "Had pins and needles in my fingers after an hour", "carpal tunnel is back", "Needed ice on my wrist afterwards", "wrist felt a bit off so I cut it short", "fingertips raw from the strings", "the tendon in my forearm is complaining",
    "read about 30 pages and got a headache", "read about 40 pages with a headache", "reading on the phone hurts my eyes", "read on the sofa and neck is sore", "wrote words for 30 min and hand hurts", "wrote out the vocab for an hour, now hand hurts", "learned words for weather, got a headache", "vocab for 40 min, neck and shoulders ache", "lesson on barre chords then wrist hurt", "the figure was hard and wrist hurts", "the model had long hair and hand aches from it", "my wrist is weak today", "my shoulder was a bit off", "forearm got tired and sore", "elbow felt weak on the last set", "the character was fun but my hand hurts", "learned the words for food, my throat hurts", "practised the song in Spanish, throat sore"].map((x) => aches(x)), Array(96).fill(1));
  eq("…and what only sounds like one is none", ["the bodies still look stiff", "painted the hand in 3 tones", "no pain in the wrist", "wrist didn't hurt", "my wrist, no ache today", "11 of 14 right", "the back wall is too dark", "without any pain in my knee", "went back to the sore spot in bar 12", "went back over the painful bit", "it was painful to play it back", "it hurts to listen back", "the ache in my wrist has gone", "wrist pain is gone", "my wrist stopped hurting", "back to the painful bar", "wrist felt fine, no ache or pain", "no pain or tingling in my wrist", "no wrist pain or hand cramps", "no aches or sore fingers", "wrist pain-free", "wrist hurt last week but fine now", "the pain in my thumb has stopped", "the pain in front of my knee has gone", "zero pain in wrist", "wrist better, barely any pain", "head study, cramped composition", "the eyes hurt the likeness", "my drawing was stiff", "the lamb leg was tender", "figure's hand too tight to the edge", "the hands bothering me, they look like mittens", "the head is bothering me, too big", "feet still bothering me, redo", "nostrils flared, head good", "my hands are stiff, no gesture", "painted the sore thumb pose, came out well", "the arm in the drawing looks numb and lifeless", "learned the words for pain, head, stomach", "practised my head hurts in Spanish", "the character has a swollen foot", "voice recorded twice, all clear", "pulled the arm back in the pose", "eyes done, both even", "Learnt the words for headache, fever and sore throat", "Read the chapter on back pain in the physiology book", "eye of the needle painful to thread, hem done", "no pins and needles today", "wrote an essay on chest pain", "the head is too big and it hurts the pose",
    "left shoulder is off, rest ok", "the shoulder is a bit off", "elbow is off, knees good", "knee was off in 3 of 10", "ankle is off again", "arms good, shoulders are weak", "neck is still weak, face better", "forearm is weak, hand good", "words for pain, ache and fever, 18 of 20", "read about migraines and sleep", "the knight has a painful arm, colour next"].map((x) => aches(x)), Array(61).fill(0));
  const tapped = (recorded: string) => P.achesIn([{ ...step(recorded), said: "HURT" }]);
  eq("a tap with the month's figure in the box is told as a tap", [tapped("14 of 20"), tapped(""), tapped("thumb hurts")], [['after "t": it hurt (14 of 20)'], ['after "t": it hurt'], ["thumb hurts"]]);
  eq("it is over after three steps without a word of it", [aches("wrist sore", "ok", "ok"), aches("wrist sore", "ok", "ok", "ok"), aches("wrist sore", "wrist sore")], [1, 0, 1]);
  eq("a long sitting is made shorter for it, a short one stays", [[210, 1], [120, 1], [90, 1], [45, 1], [210, 0], [240, 1]].map(([m, n]) => P.sparedMinutes(m, n ? ["x"] : [])), [120, 80, 90, 45, 210, 120]);
  const c: P.YearContext = { input, frame: { kind: "SKILL", result: "r", proof: "p", hardPart: "", unit: "", startFigure: null, yearFigure: null, needs: [], limits: [], material: [] } as unknown as P.Frame, months: [], steps: [step("wrist sore after 40 minutes")] };
  const month = { title: "", result: "", proof: "", figure: null, bottleneck: "", method: "", measure: "", parts: [] };
  const ask: P.StepsAsk = { month, aim: "P", daysToProof: 5, slots: [{ day: "Sat 9 Oct", minutes: 120, part: "a" }], rehearse: false };
  check("a body is told by its own rules, and of no day made shorter", !P.REQUEST.steps({ ...c, frame: { ...c.frame, kind: "BODY" } }, ask).prompt.includes("It did ache lately"));
  check("the writer and the checker are told of it", P.REQUEST.steps(c, ask).prompt.includes("It did ache lately") && P.REQUEST.check(c, ask, []).prompt.includes("What ached in the last of them: wrist sore after 40 minutes"));
}

// ── A step that was sent back ──
{
  const f = { kind: "SKILL", result: "r", proof: "p", hardPart: "", unit: "", startFigure: null, yearFigure: null, needs: [], limits: [], material: [] } as unknown as P.Frame;
  const c: P.YearContext = { input, frame: f, months: [], steps: [] };
  const s = (text: string): P.StepDraft => ({ title: "t", do: text, rightWhen: "r", because: "b", tip: "a tip", part: "a", load: null });
  const fine = { objection: "", serious: false, falseIn: "NONE", mend: "", mendRight: "", mendWhy: "", proofWords: "the proof", mine: "my place", needs: 0, canStill: false, already: 0 };
  const wrong = { ...fine, objection: "No room was drawn.", serious: true, falseIn: "STEP", mend: "Draw the room first, one wall and a floor, then the bed in it.", mendRight: "The bed stands on the floor.", mendWhy: "With no floor the bed floats in the proof." };
  const unsafe = { ...wrong, danger: true };
  const put = { do: wrong.mend, rightWhen: wrong.mendRight, because: wrong.mendWhy };
  const read = (rows: object[], steps: string[], back: number[] = [], gaps = false, kind = "SKILL") => { const r = P.readCheck({ steps: rows }, { ...c, frame: { ...f, kind } as P.Frame }, steps.map(s), back, gaps); return r.ok ? r.value : []; };
  const readOf = (rows: object[], steps: string[], apart: boolean[]) => { const r = P.readCheck({ steps: rows }, c, steps.map(s), [], apart); return r.ok ? r.value.map((v) => v.redo !== null) : []; };
  eq("a step that takes up what the last one made goes with it, though the checker didn't say so", read([unsafe, fine, fine], ["Draw it.", "Take the drawing from the last step and ink it.", "Draw a cup."]).map((v) => v.redo !== null), [true, true, false]);
  eq("…but not when it says what to do without", read([unsafe, fine], ["Draw it.", "Open the room from the last step (if missing, block a corner)."]).map((v) => v.redo !== null), [true, false]);
  eq("…in a place filled again too, but for the one that has another's before it", readOf([unsafe, fine, fine], ["Draw it.", "Ink the drawing from the last step.", "Colour the drawing from the last step."], [false, false, true]), [true, true, false]);
  eq("…nor when the last step is another's", read([unsafe, fine], ["Draw it.", "Ink the drawing from the last step."], [], true).map((v) => v.redo !== null), [true, false]);
  eq("sent back twice, it is put right the third time and its tip goes", read([wrong], ["Draw it."], [2]), [{ redo: null, dropTip: true, mend: put }]);
  eq("what is only wrong is put right at once, and what starts from it stays", read([wrong, fine], ["Draw it.", "Ink the drawing from the last step."]), [{ redo: null, dropTip: true, mend: put }, { redo: null, dropTip: false }]);
  eq("what could do harm is written again first", read([unsafe], ["Draw it."])[0].redo, "not true or not safe: No room was drawn.");
  {
    const dull = { ...fine, canStill: true };
    const at = (rows: object[], back: number[] = [], more: P.CheckMore = {}) => { const r = P.readCheck({ steps: rows }, c, rows.map((_, i) => s(`Draw cup ${i}.`)), back, false, more); return r.ok ? r.value.map((v) => v.redo !== null) : []; };
    eq("what is dull goes back once, never twice, never when money is short, and not when a later one starts from it", [at([dull]), at([dull], [1]), at([dull], [], { plain: true }), at([dull, { ...fine, needs: 1 }])], [[true], [false], [false], [false, false]]);
    eq("…and four of a batch at the most", at(Array(6).fill(dull)).filter(Boolean).length, 4);
  }
  {
    const put1 = (more: object, o: P.CheckMore = { rooms: [60, 60] }, steps = ["Draw the cup on the table.", "Draw the lamp by the bed."], ctx: Partial<P.YearContext> = {}) => { const r = P.readCheck({ steps: steps.map((_, i) => (i ? fine : { ...wrong, ...more })) }, { ...c, ...ctx }, steps.map(s), [], false, o); return r.ok ? (r.value[0].redo ? "REDO" : r.value[0].mend!) : r.error; };
    const minutes = (m: number) => { const x = put1({ mendMinutes: m }); return typeof x === "string" ? x : (x.minutes ?? null); };
    eq("a correction keeps to its day: too long goes back, a little over is cut, none said is none", [minutes(120), minutes(64), minutes(55), minutes(0)], ["REDO", 60, 55, null]);
    eq("…and ten minutes of an hour are no step", minutes(10), "REDO");
    {
      const short = (m: number, step: number) => { const r = P.readCheck({ steps: [{ ...wrong, mendMinutes: m }] }, { ...c, frame: { ...f, kind: "KNOW" } }, [{ ...s("Value two firms."), minutes: step }], [], false, { rooms: [120] }); return r.ok ? (r.value[0].redo ? "REDO" : (r.value[0].mend!.minutes ?? null)) : r.error; };
      eq("it is measured by the step it mends, not by a day that was longer", [short(55, 70), short(10, 70), short(65, 120), short(10, 120)], [55, "REDO", 65, "REDO"]);
      const did = (open: boolean) => { const r = P.readCheck({ steps: [{ ...fine, already: 1 }] }, { ...c, steps: [{ n: 1, title: "t", do: "Ten questions.", state: "DONE", said: "RIGHT", recorded: "6 of 10", note: "", ...(open ? { open } : {}) }] }, [s("Do the four that are left.")], [], false); return r.ok ? r.value[0].redo !== null : r.error; };
      eq("a step not got through shows nothing, a finished one does", [did(true), did(false)], [false, true]);
      const told = (kind: P.Frame["kind"], rehearse: boolean) => { const month = { title: "", result: "", proof: "", figure: null, bottleneck: "", method: "", measure: "", parts: [] }; return P.REQUEST.check({ ...c, frame: { ...f, kind } }, { month, aim: "P", daysToProof: 0, slots: [], rehearse }, [{ ...s("x"), minutes: 30 }, { ...s("y"), minutes: 25 }]).prompt; };
      check("the reader is told the minutes it has to keep to, of a habit too, and to fill them only where they are for work", told("LIFE", false).includes("(30 minutes)") && !told("LIFE", false).includes("still fills most") && told("KNOW", false).includes("still fills most"));
      eq("the last run before the proof is marked, and only that one", [told("KNOW", true), told("KNOW", false)].map((x) => x.split("the last run before the proof: short").length - 1), [1, 0]);
    }
    const title = (t: string) => { const x = put1({ mendTitle: t }); return typeof x === "string" ? x : (x.title ?? null); };
    eq("its title goes with it, cut at a word when too long, and never with a weekday", [title("Draw the room first"), (title(`Draw ${"the whole room ".repeat(8)}`) ?? "").length <= 60, title("Draw the room on Monday")], ["Draw the room first", true, null]);
    eq("one that is another step's work, or the faulty step itself, is none", [put1({ mend: "Draw the lamp by the bed." }), put1({ mend: "Draw the cup on the table.", mendRight: "r", mendWhy: "b" }), put1({}, { rooms: [60, 60] }, undefined, { steps: [{ n: 1, title: "t", do: wrong.mend, state: "DONE", said: "RIGHT", recorded: "", note: "" }] })], ["REDO", "REDO", "REDO"]);
    eq("nor one that works on what isn't chosen yet", put1({}, { rooms: [60, 60] }, undefined, { frame: { ...f, material: [{ name: "The bed", known: false }] } as unknown as P.Frame }), "REDO");
    eq("a danger counts though the reader forgot to call it serious", read([{ ...wrong, serious: false, danger: true }], ["Draw it."])[0].redo !== null, true);
    const p1 = (kind: P.YearContext["frame"]["kind"]) => { const ctx = { ...c, frame: { ...f, kind } }; const month = { title: "", result: "", proof: "", figure: null, bottleneck: "", method: "", measure: "", parts: [] }; const ask: P.StepsAsk = { month, aim: "P", daysToProof: 5, slots: [{ day: "Sat 9 Oct", minutes: 120, part: "a" }], rehearse: false }; return [P.REQUEST.steps(ctx, ask).prompt.includes("asks me to choose or judge"), P.REQUEST.check(ctx, ask, [s("x")]).prompt.includes("nothing said of how it is made")]; };
    eq("how to judge is asked for where there is something to judge, never of a body or a habit", (["KNOW", "SKILL", "BUILD", "BODY", "LIFE"] as const).map(p1), [[true, true], [true, true], [true, true], [false, false], [false, false]]);
  }
  eq("…with both lines that speak of it, or not at all", [read([{ ...wrong, mendRight: "" }], ["x"], [2])[0].redo !== null, read([{ ...wrong, mendWhy: "" }], ["x"], [2])[0].redo !== null], [true, true]);
  eq("…nor when it says so with a don't, and the third time the words alone hold nothing back", [...["Take the drawing from the last step. If you don't have it, draw one.", "Take it from the last step; if you haven't got it, draw one.", "Check the answer of the last one."].map((x) => read([unsafe, fine], ["Draw it.", x])[1].redo), read([unsafe, fine], ["Draw it.", "Ink the drawing from the last step."], [0, 2])[1].redo], [null, null, null, null]);
  eq("…a plain one stays, one with no safe way goes, and so does a body's", [read([{ ...fine, canStill: true }], ["x"], [2])[0].redo, read([{ ...wrong, mend: "" }], ["x"], [2])[0].redo !== null, read([{ ...wrong, mend: "On Monday draw the room with one wall and a floor." }], ["x"], [2])[0].redo !== null, read([wrong], ["x"], [2], false, "BODY")[0].redo !== null, read([unsafe], ["x"], [1])[0].redo !== null], [null, true, true, true, true]);

  const row = (n: number, day: string, state: string, note = "", more: Partial<StepRow> = {}): StepRow => ({ id: `s${n}`, goalId: "g", n, monthNo: 10, rev: 1, body: { ...s("do it"), day, batch: 1 }, minutes: 90, state, extra: null, taskTry: 0, openDay: null, doneDay: null, small: 0, said: null, recorded: "", note, ...more });
  const facts = (steps: StepRow[], work: Partial<WorkRow>[] = [], goal: object = {}): YearFacts => ({ goal: { id: "g", rev: 1, state: "LIVE", slot: 0, staleAt: null, answers: [], rewroteDay: null, days: [1, 2, 3, 4, 5, 6, 7], away: [], hoursPerWeek: 7, frame: { kind: "SKILL", result: "r", because: "b", material: [] }, ...goal } as unknown as GoalRow, months: [], steps, work: work as WorkRow[], others: [], share: 0 });
  const no = "refused: no room";
  const OCT = { id: "m10", goalId: "g", no: 10, quarter: 4, closes: "MONTH", fromDay: "2027-10-01", toDay: "2027-10-31", tries: [], state: "OPEN" } as unknown as MonthRow;
  const gaps = (steps: StepRow[], from = "2027-10-04") => gapsIn(facts(steps), OCT, from).map((g) => [g.day, g.n]);
  eq("a step sent back leaves its place open, in order, until it is filled or its day is over", [
    gaps([row(1, "2027-10-04", "WAITING"), row(2, "2027-10-09", "DROPPED", no), row(3, "2027-10-06", "DROPPED", no)]),
    gaps([row(1, "2027-10-09", "WAITING"), row(7, "2027-10-09", "DROPPED", no)]),
    gaps([row(2, "2027-10-02", "DROPPED", no)]), gaps([row(2, "2027-10-09", "DROPPED", "written anew")]), gaps([row(2, "2027-10-09", "DROPPED", no, { rev: 2 })]), gaps([row(2, "2027-10-09", "DROPPED", no, { monthNo: 9 })]),
  ], [[["2027-10-06", 3], ["2027-10-09", 2]], [], [], [], [], []]);
  eq("the place is the lowest number, and after the third time it stays empty", [gaps([row(2, "2027-10-09", "DROPPED", no), row(8, "2027-10-09", "DROPPED", no)]), gaps([row(2, "2027-10-09", "DROPPED", no), row(8, "2027-10-09", "DROPPED", no), row(9, "2027-10-09", "DROPPED", no)])], [[["2027-10-09", 2]], []]);
  check("a step from before days were kept opens none", gapsIn(facts([{ ...row(2, "2027-10-09", "DROPPED", no), body: s("do it") }]), OCT, "2027-10-04").length === 0);

  eq("a day the person no longer has is no gap, nor one whose step they had swapped", [gapsIn(facts([row(2, "2027-10-06", "DROPPED", no)], [], { days: [1, 2, 4, 5, 6] }), OCT, "2027-10-04").length, gaps([row(2, "2027-10-04", "DROPPED", no), row(3, "2027-10-04", "DROPPED", "another on 2027-10-04: too hard")]).length], [0, 0]);

  // ── What is written next ──
  const times = { 1: 60, 2: 60, 3: 60, 4: 60, 5: 60, 6: 210 };
  const six = { days: [1, 2, 3, 4, 5, 6], answers: [{ q: TIMES_ASKED, a: timesWords(times) }], hoursPerWeek: 8.5 };
  const on = (n: number, d: string, more: Partial<StepRow> = {}): StepRow => { const r = row(n, d, "WAITING", "", { minutes: 210, ...more }); return { ...r, body: { ...(r.body as object), on: 6 } as unknown as StepRow["body"] }; };
  const next = stepsDue(facts([row(1, "2027-10-06", "DONE", "", { doneDay: "2027-10-06" }), row(2, "2027-10-08", "WAITING", "", { minutes: 60 }), on(3, "2027-10-09")], [], six), OCT, "2027-10-07");
  check("a Saturday that has its step gets no second one when a day before it stayed empty", next?.replace === false && !next.days!.includes("2027-10-09") && next.days![0] === "2027-10-08", next);
  const sore = (recorded: string, more: object = {}) => stepsDue(facts([row(1, "2027-10-04", "DONE", "", { doneDay: "2027-10-04", recorded }), row(2, "2027-10-05", "WAITING", "", { minutes: 60 }), on(3, "2027-10-09")], [], { ...six, staleAt: new Date("2027-10-04T08:00:00Z"), rewroteDay: "2027-10-02", ...more }), OCT, "2027-10-05")?.replace ?? false;
  eq("a long day written for a well wrist is written anew at once, though the line was a moment ago; nothing else is", [sore("stopped because my wrist hurt"), sore("went fine"), sore("stopped because my wrist hurt", { frame: { kind: "BODY", result: "r", because: "b", material: [] } })], [true, false, false]);

  // A word said while the line was just written anew: it waits its week, the empty place doesn't.
  const month = { title: "t", result: "r", because: "b", proof: "p", figure: null, parts: ["a", "b"], bottleneck: "b", method: "m", measure: "?", topics: [], spare: s("x"), checked: true };
  const Q = [{ quarter: 4, title: "t", result: "r", because: "b", proof: "p", figure: null }];
  const live = (steps: StepRow[], goal: object = {}): YearFacts => ({ ...facts(steps, [{ call: "YEAR", period: "Y", doneAt: new Date("2027-09-30T00:00:00Z") }], { toDay: "2027-12-31", fromDay: "2027-10-01", quarters: Q, frame: { ...f, because: "b" }, year: 2027, words: "w", reason: "", level: "", limits: "", createdAt: new Date("2027-09-30T00:00:00Z"), ...six, ...goal }), months: [{ ...OCT, full: month, draft: month, cardsAt: new Date() } as unknown as MonthRow] });
  const held = [row(1, "2027-10-04", "DONE", "", { doneDay: "2027-10-04" }), row(2, "2027-10-05", "WAITING"), row(3, "2027-10-07", "DROPPED", no), row(4, "2027-10-08", "WAITING"), row(5, "2027-10-11", "WAITING"), row(6, "2027-10-12", "WAITING")];
  const evening = new Date("2027-10-04T09:00:00Z");
  const asked = (rewroteDay: string | null) => { const w = nextWork(live(held, { staleAt: new Date("2027-10-04T08:00:00Z"), rewroteDay }), evening); return w && w !== "WAIT" ? [w.call, w.replace, w.gaps ?? null, w.days?.[0]] : w; };
  eq("an empty place is filled though a word waits its week; a line that is due is written anew whole", [asked("2027-10-03"), asked("2027-09-20")], [["STEPS", false, [3], "2027-10-07"], ["STEPS", true, null, "2027-10-05"]]);
  // A missed Saturday keeps its weekday, and the new ones go on both sides of it.
  const both = [row(1, "2027-10-11", "DONE", "", { doneDay: "2027-10-11" }), on(2, "2027-10-09", {}), row(3, "2027-10-12", "WAITING", "", { minutes: 60 })];
  const world = live(both);
  const askOf = (days: string[]) => stepsAskOf(world, world.goal.frame as never, { call: "STEPS", period: "S4", month: 10, days, replace: false }, "2027-10-11")!;
  const [round, after] = [askOf(["2027-10-13", "2027-10-14", "2027-10-18"]), askOf(["2027-10-18", "2027-10-19"])];
  eq("a step that comes only after the new ones is never told as done before them, and has the day it will have", [round.gaps, round.standing!.map((x) => x.day), after.gaps ?? false], [true, ["Sat 16 Oct", "Tue 12 Oct"], false]);
  const batch = ["2027-10-13", "2027-10-14", "2027-10-18"].map((d, k) => { const r = row(4 + k, d, "WAITING"); return { ...r, body: { ...(r.body as object), batch: 4 } as unknown as StepRow["body"] }; });
  const reads = jobOf(live([...both, ...batch]), { call: "CHECK", period: "S4", month: 10 }, new Date("2027-10-11T09:00:00Z")) as { req: P.YearRequest };
  check("…and so is the checker", /Steps that stand already, each on its day: [^]*Sat 16 Oct/.test(reads.req.prompt) && /1\. Wed 13 Oct, /.test(reads.req.prompt), reads.req.prompt.match(/Steps that stand.*/)?.[0]);

  // The word comes while the next days are being written: no word is left, only the long day.
  const typed = (recorded: string) => stepsDue(facts([row(1, "2027-10-06", "DONE", "", { doneDay: "2027-10-06", recorded }), row(2, "2027-10-07", "WAITING", "", { minutes: 60 }), on(3, "2027-10-09")], [], { ...six, staleAt: null, rewroteDay: "2027-10-05" }), OCT, "2027-10-06")?.replace ?? false;
  eq("an ache typed while the long day was being written is heard", [typed("wrist sore after 40 minutes"), typed("went fine")], [true, false]);
  const short = (n: number, d: string) => row(n, d, "WAITING", "", { minutes: 60 });
  const slid = stepsDue(facts([row(1, "2027-10-13", "DONE", "", { doneDay: "2027-10-13" }), short(2, "2027-10-14"), short(3, "2027-10-15")], [], six), OCT, "2027-10-15");
  check("with Thursday missed, the long Saturday gets a step of its own and not Friday's hour", slid?.days![0] === "2027-10-16" && !slid.days!.includes("2027-10-18"), slid);
  // The evenings after it have theirs already: the free Saturday is written for all the same.
  const eves = ["2027-10-18", "2027-10-19", "2027-10-20", "2027-10-21"].map((d, k) => short(2 + k, d));
  const missed = (d: string) => stepsDue(facts([row(1, "2027-10-16", "DONE", "", { doneDay: "2027-10-16" }), ...eves], [], six), OCT, d)?.days?.[0] ?? null;
  eq("four evenings missed, the long Saturday ahead still gets its own; with none missed nothing is written early", [missed("2027-10-22"), missed("2027-10-17")], ["2027-10-23", null]);
  const even = stepsDue(facts([row(1, "2027-10-13", "DONE", "", { doneDay: "2027-10-13" }), short(2, "2027-10-14"), short(3, "2027-10-15")], [], { days: [1, 2, 3, 4, 5, 6], hoursPerWeek: 6 }), OCT, "2027-10-15");
  check("where every day is the same they move up as before", even?.days![0] === "2027-10-18", even);

  // ── The count comes first, and never holds a goal up ──
  const now = new Date("2027-07-01T02:00:00Z");
  const due = (phase: string, work: Partial<WorkRow>[] = []) => { const w = nextWork(facts([], work, { state: "DRAFT", phase }), now); return w && w !== "WAIT" ? `${w.call} ${w.period}` : w; };
  const z = (o: Partial<WorkRow>): Partial<WorkRow> => ({ call: "SIZE", period: "Z0", tries: 0, misses: 0, error: null, doneAt: null, nextAt: null, lease: null, leaseUntil: null, ...o });
  const later = new Date(now.getTime() + 60_000);
  eq("counted, then framed; an older draft is framed at once; one to be chosen asks nothing", [due("SIZE"), due("FRAME"), due("CHOOSE"), due("ASK")], ["SIZE Z0", "FRAME F0", null, null]);
  eq("refused once it is asked again; twice, or with no answer twice, the goal is framed without", [due("SIZE", [z({ tries: 1 })]), due("SIZE", [z({ tries: 2, nextAt: later })]), due("SIZE", [z({ misses: 2, error: "timed out", nextAt: later })]), due("SIZE", [z({ misses: 3, error: "503 overloaded", nextAt: later })]), due("SIZE", [z({ tries: 2, leaseUntil: later })])], ["SIZE Z0", "FRAME F0", "FRAME F0", "WAIT", "WAIT"]);
}

// ── The five faults of the manager's half year ──
{
  const past = (open: string, more: Partial<P.PastStep> = {}): P.PastStep[] => [...open].map((x, n) => ({ n, title: "t", do: "d", state: "DONE", said: "HARD", recorded: "", note: "", ...(x === "x" ? { open: true } : {}), ...more }) as P.PastStep);
  eq("the days hold too much after two of four not got through, and no longer once two were", ["", "x", ".x", "xx", "x..x", "xx..", "x.x.", "xxxx..", "...."].map((x) => P.overfull(past(x))), [false, false, false, true, true, false, true, false, false]);
  eq("too hard is another thing", P.overfull(past("....", { said: "HARD" })), false);
  eq("then a day has seven tenths of its time, never under half an hour, and a short one stays", [120, 60, 45, 40, 30].map((m) => P.slotMinutes(m, "KNOW", past("xx"))), [{ minutes: 85, short: "TIME" }, { minutes: 40, short: "TIME" }, { minutes: 30, short: "TIME" }, { minutes: 30, short: "TIME" }, { minutes: 30 }]);
  eq("a body's session and a habit's minutes are never cut for it", [P.slotMinutes(120, "BODY", past("xx")), P.slotMinutes(120, "LIFE", past("xx"))], [{ minutes: 120 }, { minutes: 120 }]);
  eq("an ache comes first, and nothing is taken off twice", P.slotMinutes(120, "SKILL", past("xx", { recorded: "my wrist hurts" })), { minutes: 80 });

  // ── The year's money ──
  const g = (slot: number, days: number, perWeek: number, more: Partial<Costs> = {}): Costs => ({ slot, kind: "KNOW", days, perWeek, months: 11, ...more });
  const main = g(0, 360, 7);
  const sides = [g(1, 150, 3), g(2, 100, 2)];
  eq("with plenty nothing is held back", purseOf(100, main, sides), FULL_PURSE);
  check("short of money batches come further apart, a side goal's more than the main one's", (() => { const [a, b] = [purseOf(9, main, sides), purseOf(9, sides[0], [main, sides[1]])]; return a.plain && b.plain && a.every > 6 && b.every > a.every; })(), [purseOf(9, main, sides), purseOf(9, sides[0], [main, sides[1]])]);
  check("of two goals alike the side one waits twice as long or more", (() => { const [a, b] = [g(0, 200, 4), g(1, 200, 4)]; const [x, y] = [purseOf(7, a, [b]), purseOf(7, b, [a])]; return y.every >= 2 * x.every && y.every < 60; })());
  check("the plans of the months to come are set aside first", purseOf(9, { ...main, months: 11 }, sides).every > purseOf(9, { ...main, months: 0 }, sides).every, [purseOf(9, { ...main, months: 11 }, sides), purseOf(9, { ...main, months: 0 }, sides)]);
  check("none left is a wait, never a crash or a day that never comes", [0, -3].every((x) => { const p = purseOf(x, main, sides); return p.plain && p.every > 0 && p.every <= 60; }));
  check("steps that cost more than thought are seen", purseOf(12, { ...main, paid: 3, kept: 40 }, []).every > purseOf(12, { ...main, paid: 0.9, kept: 40 }, []).every);
  check("less money never means more often", (() => { let last = 61; for (let x = 0; x <= 40; x += 0.5) { const p = purseOf(x, main, sides); if (p.every > last) return false; last = p.every; } return true; })());
  eq("a goal alone at its very end wants no money", purseOf(0.5, g(0, 0, 7, { months: 0 }), []), FULL_PURSE);

  const s0 = () => ({ title: "Work the line", do: "Take the line slowly, three times.", rightWhen: "It came out whole.", because: "You stop there.", tip: "" });

  // ── Something small for a later year ──
  const early = (part: string, more: object = {}, needs = [{ name: "Figures", weight: 60, have: "NO", out: "", from: [1] }, { name: "Hands", weight: 30, have: "NO", out: "", from: [2] }, { name: "Colour", weight: 10, have: "NO", out: "", from: [] }]) => { const r = P.readFrame(frameRaw(needs, { early: { part, what: "one dated guess", do: "Write which of two sketches a stranger will like more, and ask one.", lost: "a year of guesses proved right or wrong", ...more } }), false, false, input.words, part_); if (!r.ok) check("the frame is read", false, r); return r.ok && r.value.status === "OK" ? r.value.frame : null; };
  const part_ = part;
  eq("one thing of those kept for later may be begun small", [P.earlyIn(early("Composition")!)?.part, early("Figures")?.early, early("Nothing known")?.early, early("Composition", { lost: "" })?.early, early("Composition", { do: "" })?.early], [3, undefined, undefined, undefined, undefined]);
  {
    const f = early("Composition")!;
    eq("ticked into this year it is no longer small", P.earlyIn({ ...f, needs: f.needs!.map((n) => ({ ...n, out: "" })) }), null);
    const goal = { slot: 0, frame: f, fromDay: "2027-01-02", toDay: "2027-12-31", days: [1, 3, 6], hoursPerWeek: 5, answers: [], away: [], state: "LIVE", quarters: [] } as unknown as GoalRow;
    const on = (more: object, from = "2027-03-01", n = 28) => Array.from({ length: n }, (_, k) => new Date(Date.parse(from) + k * 86_400_000).toISOString().slice(0, 10)).filter((d) => earlyOn({ ...goal, ...more } as GoalRow, [], d));
    eq("once a week, on its last day where all are as long", on({}), ["2027-03-06", "2027-03-13", "2027-03-20", "2027-03-27"]);
    eq("short days have it too, for five minutes; a body has none, nor one who said no", [on({ hoursPerWeek: 2 }).length, earlyOn({ ...goal, hoursPerWeek: 2 }, [], "2027-03-06")?.minutes, earlyOn(goal, [], "2027-03-06")?.minutes, on({ frame: { ...f, kind: "BODY" } }), on({ frame: { ...f, early: undefined } })], [4, 5, 10, [], []]);
    eq("not before the goal begins, nor after its end", [on({ fromDay: "2027-03-15" }), on({ toDay: "2027-03-14" })], [["2027-03-20", "2027-03-27"], ["2027-03-06", "2027-03-13"]]);
    check("every fourth week the last few are looked back at", ["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30", "2027-02-20"].map((d) => earlyOn(goal, [], d)!.do.includes("look back")).join() === "false,false,true,false,true", ["2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30", "2027-02-20"].map((d) => earlyOn(goal, [], d)!.do));
    {
      // The Saturday of the week is the day of the month's own test: that week has it on its Wednesday.
      const March = (toDay: string) => ({ id: "m3", goalId: "g", no: 3, quarter: 1, closes: "MONTH", fromDay: "2027-03-01", toDay, tries: [], taskTry: 0, state: "OPEN", draft: {}, full: null }) as unknown as MonthRow;
      const end = Array.from({ length: 12 }, (_, k) => `2027-03-${20 + k}`).find((d) => proofDayOf({ no: 3, from: "2027-03-01", to: d, closes: "MONTH", quarter: 1 } as never, pacedOf(goal)) === "2027-03-20")!;
      eq("never on the day of a test", Array.from({ length: 7 }, (_, k) => `2027-03-${15 + k}`).filter((d) => earlyOn(goal, [March(end)], d)), ["2027-03-17"]);
    }
    eq("nothing with money in it, or a signature, is begun that way", ["Buy one share of a firm a week and keep the note.", "Put $5 on the one you think will win each week.", "Sign one client a week to a small paid piece.", "Each Saturday buy one share of the firm you like best.", "Put 2% of your savings into the firm you like best.", "Ask one client a week to sign for a small piece."].map((x) => early("Composition", { do: x })?.early), Array(6).fill(undefined));
    {
      const orders = ["You will buy one share of the firm you like best, and write why.", "Purchase one share of a firm.", "Put twenty dollars into the firm you like.", "Deposit 50 into your trading account.", "Move 50 AUD into the fund you chose.", "Spend 10 on one share and note why.", "Trade one firm in your account.", "Open a position in one firm.", "Lend a small sum to a friend.", "Donate a small sum each week.", "Add one share of it to your account.", "Order one share of the firm.", "Choose the firm you would buy and buy it.", "Once a week, sell one thing you made.", "Ask a friend to buy one share for you.", "Put $5 on the one you think will win.", "Pick one firm, buy one share, and write why."];
      eq("an order to spend is one in any common words", orders.filter((x) => !P.asksForMoney(x)), []);
      const fine = ["Put 3 seeds in a small pot, water them, and write the date.", "Place 2 cuttings in water and note the first root.", "Check each leaf for any sign of pests and write down what you see.", "Pay close attention to one leaf for five minutes.", "Sign the same four sentences about your day on camera.", "Write which firm you would buy, hold or sell today, and why.", "Guess whether oil will stand above $80 at the end of the month.", "Write which of two firms you'd buy today.", "Write down whether you would rather buy or sell it.", "Spend ten minutes on one leaf and draw it.", "Guess who will sign the next trade deal, and when.", "Order the notes of the week by date.", "Write one dated guess of next month's share price, such as $41.", "Record one minute of the same song.", "Write what you would be willing to pay for one firm."];
      eq("what only speaks of money, or not at all, is none", fine.filter((x) => P.asksForMoney(x)), []);
    }
    eq("a guess about money is only a guess", ["Write down one firm you would buy today, one reason, and the day you look again.", "Write one dated guess: will its sales grow by more than 5% by the next report?", "Write one dated guess, and the sign that would prove you wrong.", "Write one dated guess of what the firm will pay out this year, and why."].map((x) => Boolean(early("Composition", { do: x })?.early)), [true, true, true, true]);
    eq("a week off has none", on({ away: [{ from: "2027-03-08", to: "2027-03-14" }] }, "2027-03-08", 7), []);
    const month = (no: number, full: object | null) => ({ no, draft: {}, full: full && { result: "r", proof: "p", because: "b", figure: null, parts: [], ...full } }) as never;
    eq("a month has cards for one thing kept for later, each in its turn", [1, 2, 3].map((no) => besideOf(f, 0, [month(1, { title: "a" }), month(2, { title: "b" }), month(3, null)], no)), ["Composition", "Clients", "Composition"]);
    eq("not for a side goal, a body, or what they took out themselves", [besideOf(f, 1, [], 1), besideOf({ ...f, kind: "BODY" }, 0, [], 1), besideOf({ ...f, needs: f.needs!.map((n) => ({ ...n, out: n.out && "you left it out" })) }, 0, [], 1)], [null, null, null]);
    eq("nor beside a day of their own, or where someone can't wait", [{ own: { no: 3, date: 1 } }, { size: { ...part_!.size, soon: "my baby comes in May" } }, { size: { ...part_!.size, day: { words: "x", month: 9, date: 1 } } }].map((x) => besideOf({ ...f, road: { ...part_, ...x } as never }, 0, [], 1)), [null, null, null]);
  }

  // ── What the app asks for and what comes back ──
  {
    const f = { ...early("Composition")!, kind: "SKILL" as const };
    const base = { title: "Hold the line", result: "You can hold it.", because: "The quarter's test breaks there without it.", proof: "Show the margin in the annual report once.", figure: null };
    const full = { ...base, bottleneck: "b", method: "m", parts: ["a", "b"], measure: "?", topics: [], covers: [], pushed: "", spare: s0(), checked: true };
    const mrow = (no: number, more: object) => ({ id: `m${no}`, goalId: "g", no, quarter: 1, closes: "MONTH", fromDay: `2027-0${no}-01`, toDay: `2027-0${no}-28`, tries: [], taskTry: 0, openDay: null, state: no === 1 ? "OPEN" : "PLANNED", draft: base, full: null, cardIds: [], cardsAt: null, ...more }) as unknown as MonthRow;
    const facts = (months: MonthRow[], steps: StepRow[] = [], more: Partial<YearFacts> = {}): YearFacts => ({ goal: { id: "g", rev: 1, state: "LIVE", phase: "LIVE", slot: 0, staleAt: null, hurtAt: null, answers: [], rewroteDay: null, days: [1, 3, 6], away: [], hoursPerWeek: 5, frame: f, year: 2027, fromDay: "2027-01-02", toDay: "2027-12-31", words: "w", reason: "", level: "", limits: "", muted: false, hideWords: false, createdAt: new Date("2027-01-02T00:00:00Z"), quarters: [{ quarter: 1, title: "t", result: "r", because: "b", proof: "Name the margin in the annual report.", figure: null }] } as unknown as GoalRow, months, steps, work: [{ call: "YEAR", period: "Y", doneAt: new Date("2027-01-02T00:00:00Z") }] as WorkRow[], others: [], share: 0, ...more });
    const monthOf = (no: number, months: MonthRow[]) => jobOf(facts(months), { call: "MONTH", period: `M${no}`, month: no }, new Date(`2027-0${no}-02T02:00:00Z`)) as { req: P.YearRequest; read: (raw: unknown, last: boolean) => unknown };
    const [jan, feb] = [monthOf(1, [mrow(1, {}), mrow(2, {})]), monthOf(2, [mrow(1, { full, state: "PASSED" }), mrow(2, {})])];
    eq("the app asks a month for cards on something kept for later, another one the month after", [jan, feb].map((j) => j.req.prompt.match(/\nbeside: one topic more, of 4 or 5 items, from "([^"]+)"/)?.[1]), ["Composition", "Clients"]);
    const items = (w: string) => [0, 1, 2, 3].map((i) => ({ name: `${w} ${i}`, fact: `It is said before the ${w} of number ${i}.` }));
    const raw = (cannot: object, more: object = {}) => ({ ...base, bottleneck: "You stop at the margin, for your eyes leave it too early.", method: "Slow work on it, then whole runs, then cold ones with someone watching.", parts: ["Hold the start", "Cross the middle", "Close the end"], trains: ["1", "2", "1, 2"], covers: [{ need: 1, share: 60 }, { need: 2, share: 40 }], pushed: "", measure: "How many?", topics: [{ name: "Margins", kind: "TERM", items: items("line") }], beside: { name: "Arrangement", kind: "TERM", items: items("balance") }, spare: { title: "Work the hard place", do: "Take the hardest line of the report slowly, three times over.", rightWhen: "The third went better than the first.", because: "You stop there in the test.", tip: "" }, cannot, ...more });
    const good = { words: "the margin in the annual report", instead: "the margin I work out from the annual report", said: "no margin is given in it", why: "NOT_THERE" };
    const c: P.YearContext = { input, frame: { ...f, proof: "Show the margin in the annual report, 20 words without help, in ten minutes, with no pain." }, months: [], steps: [{ n: 1, title: "t", do: "d", state: "DONE", said: "RIGHT", recorded: "no margin is given in it", note: "" }] };
    const ask: P.MonthAsk = { draft: { no: 1, ...base, covers: [] } as never, quarter: { quarter: 1, ...base, proof: `${"Name the margin in the annual report. ".repeat(1)}`.trim() } as never, period: { no: 1, from: "2027-01-02", to: "2027-01-31", closes: "MONTH", quarter: 1, days: 12 } as never, minutes: 100, had: [], beside: "Composition" } as never;
    const read = (cannot: object) => { const r = P.readMonth(raw(cannot), c, ask, true); if (!r.ok) check("a poor offer never costs the month", false, r); return r.ok ? (r.value.offer?.instead ?? null) : "REFUSED"; };
    const got = P.readMonth(raw(good), c, ask, true);
    eq("the topic for later is read and marked as such", got.ok && got.value.topics.map((t) => [t.name, t.beside ?? false]), [["Margins", false], ["Arrangement", true]]);
    eq("other words are offered only where it isn't there, by their own record, in a test that says so", [read(good), read({ ...good, why: "TOO_HARD" }), read({ ...good, why: undefined }), read({ ...good, said: "the book has none at all" }), read({ ...good, words: "the margin in the weekly report" }), read({ ...good, instead: good.words })], [good.instead, null, null, null, null, null]);
    eq("…never another figure, in digits or in words, nor help, time or pain", [["20 words", "10 words"], ["ten minutes", "a while"], ["20 words without help", "20 words with my notes"], ["with no pain", "as well as it goes"]].map(([words, instead]) => read({ ...good, words, instead })), [null, null, null, null]);
    eq("…nor what it takes to do it cold, in one go or before others", ["from memory", "by heart", "without notes", "without stopping", "without a stop", "with no mistakes", "at full speed", "in one go", "in front of two people"].map((w) => { const x = P.readMonth(raw({ ...good, words: `the margin ${w}`, instead: "the margin in two people's own way" }), { ...c, frame: { ...c.frame, proof: `Show the margin ${w}.` } }, ask, true); return x.ok ? (x.value.offer ?? null) : x.error; }), Array(9).fill(null));
    {
      const timed = (words: string, instead: string) => { const x = P.readMonth(raw({ ...good, words, instead }), { ...c, frame: { ...c.frame, proof: `Show ${words}.` } }, ask, true); return x.ok ? Boolean(x.value.offer) : x.error; };
      eq("…but a time limit that stays takes nothing from it", [timed("the margin by region in two hours", "the margin of the whole firm in two hours"), timed("the margin by region in two hours", "the margin of the whole firm"), timed("the margin by region in two hours", "the margin of the whole firm in three hours"), timed("what the firm paid each time", "what the firm paid in the years its report names"), timed("the live price of both firms", "the last price of both firms"), timed("the margin without help", "the margin with help")], [true, false, false, true, true, false]);
      eq("…the whole limit, with what hangs on it, and in other common words", [["the margin in an hour", "the sum in an hour and a half"], ["the margin in two hours", "the sum in two hours or longer"], ["the margin in 45 minutes", "the sum in 45 minutes or as long as it takes"], ["the margin in at most 45 minutes", "the sum in at most 45 minutes"], ["the margin in no more than two hours", "the sum in no more than two hours"]].map(([w, i]) => timed(w, i)), [false, false, false, true, true]);
      eq("…nor is who helps, the first try, or how often let go in other words", [["it without Kate translating", "it with Kate translating"], ["the margin on your own", "the margin with the book open"], ["the margin by yourself", "the margin with a friend"], ["the margin cold", "the margin once you have looked"], ["the margin twice in a row", "the margin once"], ["twenty margins", "fifteen margins"]].map(([w, i]) => timed(w, i)), Array(6).fill(false));
    }
    eq("…and every place it stands in is changed", P.withOffer("Say the page. Then close the page.", { words: "the page", instead: "the leaf", said: "x" }), "Say the leaf. Then close the leaf.");
    const long = P.readMonth(raw({ ...good, instead: "the margin I work out " + "so ".repeat(50) + "on" }), { ...c, frame: { ...c.frame, proof: `Show the margin in the annual report ${"and more of it ".repeat(21)}.` } }, ask, true);
    eq("…nor a test longer than there is room for", long.ok && (long.value.offer ?? null), null);

    // ── How often steps are written while money is short ──
    const WED = "2027-01-20";
    const made = (n: number) => Array.from({ length: n }, (_, k) => ({ call: "STEPS", period: `S${k + 1}`, doneAt: new Date(`2027-01-${String(4 + k * 3).padStart(2, "0")}T02:00:00Z`) }));
    const read1 = (n: number) => Array.from({ length: n }, (_, k) => ({ call: "CHECK", period: `S${k + 1}`, doneAt: new Date(`2027-01-${String(4 + k * 3).padStart(2, "0")}T02:10:00Z`) }));
    const did = (n: number, more: object = {}): StepRow => ({ id: `s${n}`, goalId: "g", n, monthNo: 1, rev: 1, body: { ...s0(), part: "a", load: null, day: "2027-01-04", batch: 1 }, minutes: 100, state: "DONE", extra: null, taskTry: 1, openDay: null, doneDay: "2027-01-18", small: 0, said: "RIGHT", recorded: "", note: "", ...more }) as unknown as StepRow;
    const next = (day: string, batches: number, purse: object, steps: StepRow[] = [did(30)], wide: object = {}) => { const fx = facts([mrow(1, { full, cardsAt: new Date(), toDay: "2027-02-28" })], steps, { purse: purse as never, work: [{ call: "YEAR", period: "Y", doneAt: new Date("2027-01-02T00:00:00Z") }, ...made(batches), ...read1(batches)] as WorkRow[] }); Object.assign(fx.goal, { days: ALL, ...wide }); const w = nextWork(fx, new Date(`${day}T02:00:00Z`)); return w && w !== "WAIT" ? w.call : w; };
    const tight = { plain: true, every: 10, monthly: true, once: true };
    eq("the first ones don't wait, then each waits its days", [next("2027-01-11", 2, tight), next("2027-01-19", 3, tight), next(WED, 3, tight), next("2027-01-11", 3, FULL_PURSE)], ["STEPS", null, "STEPS", "STEPS"]);
    {
      const feb = mrow(2, { full, cardsAt: new Date(), state: "OPEN" });
      const small = (n: number) => did(n, { monthNo: 2, state: "WAITING", extra: "AGAIN", small: 1, doneDay: null });
      const due = (steps: StepRow[]) => stepsDue({ ...facts([mrow(1, { full, state: "PASSED" }), feb], steps), goal: { ...facts([]).goal, slot: 1 } } as YearFacts, feb, "2027-02-08")?.days?.length ?? 0;
      eq("two 'five minutes of it' of code's own steps hold no new ones back", [due([did(30)]), due([did(30), small(31), small(32)])], [6, 6]);
    }
    eq("a month with nothing of its own yet has its first ones at once, while there is enough for every month", [next("2027-01-11", 3, tight, [did(30, { monthNo: 0 })]), next("2027-01-11", 3, { ...tight, monthly: false }, [did(30, { monthNo: 0 })])], ["STEPS", null]);
  }

  // ── A test nobody can pass ──
  {
    const o = { words: "the margin in the annual report", instead: "the margin I work out from the annual report", said: "no margin is given in it" };
    const row = (no: number, quarter: number, state: string, full: object | null, proof: string) => ({ id: `m${no}`, no, quarter, state, full: full && { title: "t", result: "r", because: "b", figure: null, parts: [], ...full, proof }, draft: { title: "t", result: "r", because: "b", figure: null, proof } }) as unknown as MonthRow;
    const goal = { frame: { proof: "Show the margin in the annual report." }, quarters: [{ quarter: 1, proof: "Name the margin in the annual report." }, { quarter: 2, proof: "Name the margin in the annual report twice." }] } as unknown as GoalRow;
    const rows = [row(3, 1, "PASSED", {}, "Say the margin in the annual report."), row(4, 2, "OPEN", { offer: o }, "Draw a line."), row(5, 2, "AHEAD", null, "Say the margin in the annual report.")];
    eq("the offer stands while its words do", [offerOn(goal, rows, rows[1])?.instead, offerOn({ frame: { proof: "x" }, quarters: [] } as unknown as GoalRow, [rows[1]], rows[1])], [o.instead, null]);
    {
      const last = [row(3, 1, "PASSED", { offer: o }, "Say the margin in the annual report."), row(4, 2, "OPEN", {}, "Draw a line.")];
      const q1 = { ...goal, frame: { proof: "Draw a cat." } } as unknown as GoalRow;
      eq("once its test is passed the offer is over, unless the year's own still has the words, and then it says so", [offerOn(q1, last, last[0]), offerOn({ ...goal, frame: { kind: "KNOW", result: "r", because: "b", proof: "Show the margin in the annual report." }, quarters: [(goal.quarters as object[])[0]] } as unknown as GoalRow, last, last[0])?.instead, offerPlace(goal, last, last[0], o)], [null, o.instead, "The test at the end of the year says"]);
      eq("…and with the last month passed nothing is left to change", offerOn(goal, [{ ...last[0], no: 12, quarter: 4 }], { ...last[0], no: 12, quarter: 4 }), null);
    }
    const to = offerTaken(goal, rows, 4, o);
    eq("taken, every proof ahead has the new words, and what is over stays as it was", [(to.frame as { proof: string }).proof, (to.quarters as { proof: string }[]).map((q) => q.proof), to.months.map((m) => [m.id, (m.draft as { proof: string }).proof])], ["Show the margin I work out from the annual report.", ["Name the margin in the annual report.", "Name the margin I work out from the annual report twice."], [["m4", "Draw a line."], ["m5", "Say the margin I work out from the annual report."]]]);
  }
}

// ── A goal's rows ──
{
  const g = { slot: 0, year: 2027, words: "w", reason: "", level: "", limits: "", hoursPerWeek: 8, days: [1, 3, 4, 6], answers: [], frame: null, fromDay: null, createdAt: new Date("2027-07-01T00:00:00Z") } as unknown as GoalRow;
  eq("a goal from before has no count, and is told of none", [lookOf(g, "2027-07-01"), inputOf(g, "2027-07-01").road], [null, null]);
  const road = Z.roadFor(exactly(1900, { stages: [stage(40), stage(120)] }), TIME, "2027-07-02", 2027, "PART");
  const has = { ...g, frame: { road } } as GoalRow;
  check("one with a count has its part in every input", inputOf(has, "2027-07-01").road?.part?.result === "At 120 hours." && lookOf(has, "2027-07-01")?.verdict === "BIG");
  const five = { ...exactly(1900, { stages: [stage(40), stage(120, [1])] }), parts: [{ name: "Figures", hours: { low: 950, high: 950 } }, { name: "Composition", hours: { low: 950, high: 950 } }] };
  const framed = (out: string, result = "At 120 hours.") => inputOf({ ...g, frame: { kind: "SKILL", result, because: "b", material: [], road: Z.roadFor(five, TIME, "2027-07-02", 2027, "PART"), needs: [{ name: "Figures", weight: 50, have: "NO", out: "" }, { name: "Composition", weight: 50, have: "NO", out }] } } as unknown as GoalRow, "2027-07-01").road;
  eq("a part ticked back in is this year's, and a result they wrote is what it ends with", [framed(Z.LATER)?.part?.parts, framed("")?.part?.parts, framed("", "I draw half a cat.")?.part?.result], [[1], [1, 2], "I draw half a cat."]);
  {
    const frame = { kind: "SKILL", result: "Framed.", because: "b", proof: "p", hardPart: "", unit: "", startFigure: null, yearFigure: null, limits: [], material: [], road, needs: [{ name: "Figures", weight: 100, have: "NO", out: "" }] } as unknown as P.Frame;
    const of = (f: P.Frame, i: P.YearInput) => P.REQUEST.year(i, f, [], 60).prompt;
    const app = inputOf({ ...g, frame } as unknown as GoalRow, "2027-07-01");
    check("the paid trial tells what the app tells: the framed end of this year", of(frame, app) === of(frame, { ...app, road: roadOn(road, frame) }) && of(frame, app).includes("What this year ends with: Framed."));
  }
  eq("rubbish where the count would be is none", [{ road: 3 }, { road: { size: {} } }, { road: { size: { parts: [], stages: [], end: "x" }, year: 2027 } }].map((frame) => Z.roadOf({ frame })), [null, null, null]);
  check("needs the stand-in gives are as many as it always gave", NEEDS.length === 4);
}

console.log(`year-goal-size-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
