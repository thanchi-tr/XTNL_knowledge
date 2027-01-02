/**
 * The year's goals, the part code decides (src/lib/year-goal.ts): the calendar, a proof's day, the line of steps, what a
 * body may take on, what has the day, keys, pay and the words of a message. Pure. The calendar is held against one worked
 * out here another way, by walking real dates, for every day of two years.
 *   npx tsx scripts/year-goal-check.ts
 */
import "./_no-model";
import { readFileSync, readdirSync } from "node:fs";
import * as Y from "../src/lib/year-goal";
import * as P from "../src/lib/year-goal-plan";
import { timesFor } from "../src/components/year/year-draft";
import { readForm } from "../src/lib/year-goal-server";
import { askedOf, inputOf, needsOf, periodRow, timesOf, trainedOf } from "../src/lib/year-goal-view";
import { FROZEN, promptHash } from "./_year-prompts";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = "") => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)?.slice(0, 600)}`}`);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);
const throws = (run: () => unknown): boolean => {
  try {
    run();
    return false;
  } catch {
    return true;
  }
};
const ALL = [1, 2, 3, 4, 5, 6, 7];
const goal = (o: Partial<Y.Paced> = {}): Y.Paced => ({ slot: 0, kind: "KNOW", days: ALL, away: [], ...o });
const MAIN = goal();
const SIDE = goal({ slot: 1, days: [1] });

// ── Another calendar: real dates, one by one ──
const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
const DAY = 86_400_000;
function walk(year: number, start: string, slot: number, days: number[]): string {
  const buckets: { m: number; all: string[]; practice: string[] }[] = [];
  let carry: { all: string[]; practice: string[] } = { all: [], practice: [] };
  let cur = { all: [] as string[], practice: [] as string[] };
  for (let t = Date.parse(start); t <= Date.UTC(year, 11, 31); t += DAY) {
    const d = new Date(t);
    cur.all.push(iso(t));
    if (days.includes(((d.getUTCDay() + 6) % 7) + 1)) cur.practice.push(iso(t));
    const end = new Date(t + DAY).getUTCMonth() !== d.getUTCMonth();
    // The days of a December before the year only ever lead into its January.
    if (!end || d.getUTCFullYear() < year) continue;
    const before = cur.practice.slice(0, slot === 0 ? -2 : -1).length;
    if (buckets.length === 0 && d.getUTCMonth() < 11 && (cur.all.length < 10 || before < 3)) carry = cur;
    else {
      buckets.push({ m: d.getUTCMonth() + 1, ...cur });
      carry = { all: [], practice: [] };
    }
    cur = { all: [...carry.all], practice: [...carry.practice] };
  }
  const q = (m: number) => Math.floor((m - 1) / 3) + 1;
  const firstQ = q(buckets[0].m);
  const hasWhole = buckets.some((b) => q(b.m) === firstQ && b.all.includes(`${year}-${String(b.m).padStart(2, "0")}-01`));
  return buckets
    .map((b) => {
      const moved = !hasWhole && firstQ < 4 && q(b.m) === firstQ;
      return `${b.m}/${moved ? firstQ + 1 : q(b.m)}/${b.m === 12 ? "YEAR" : !moved && b.m % 3 === 0 ? "QUARTER" : "MONTH"} ${b.all[0]}..${b.all[b.all.length - 1]}`;
    })
    .join("; ");
}
const mine = (ms: Y.MonthSpan[]): string => ms.map((m) => `${m.no}/${m.quarter}/${m.closes} ${m.from}..${m.to}`).join("; ");
{
  let n = 0;
  const bad: string[] = [];
  let covered = 0;
  for (const year of [2027, 2028])
    for (const [slot, days] of [[0, ALL], [0, [1, 2, 4, 6]], [1, [1]], [2, [3, 7]]] as [number, number[]][])
      for (let t = Date.UTC(year - 1, 11, 2); t < Date.UTC(year, 11, 2); t += DAY) {
        const ms = Y.makeMonths(year, iso(t), goal({ slot, days }));
        n++;
        if (mine(ms) !== walk(year, iso(t), slot, days)) bad.push(`${year} ${iso(t)} ${slot} ${days}: ${mine(ms)} / ${walk(year, iso(t), slot, days)}`);
        // No day is in none or in two.
        if (ms[0].from === iso(t) && ms[ms.length - 1].to === `${year}-12-31` && ms.every((m, i) => i === 0 || Date.parse(m.from) - Date.parse(ms[i - 1].to) === DAY)) covered++;
      }
  check(`every start day of 2027 and 2028, four ways of practising (${n}): the same months as a walk through the dates`, n > 2900 && bad.length === 0, bad.slice(0, 3));
  eq("…and every day from the start to 31 December is in exactly one month", covered, n);
}
eq("set up on 2 January: twelve months from the 3rd", [Y.yearFor("2027-01-02", () => false), Y.makeMonths(2027, "2027-01-03", MAIN).length], [{ year: 2027, start: "2027-01-03" }, 12]);
eq("from 1 December a goal is next year's: from tomorrow in an empty place, from 1 January in a taken one", [Y.yearFor("2027-11-30", () => true), Y.yearFor("2027-12-01", () => false), Y.yearFor("2027-12-31", (y) => y === 2027)], [{ year: 2027, start: "2027-12-01" }, { year: 2028, start: "2027-12-02" }, { year: 2028, start: "2028-01-01" }]);
eq("a goal from 2 December runs its first month to 31 January", mine(Y.makeMonths(2028, "2027-12-02", MAIN)).split("; ")[0], "1/1/MONTH 2027-12-02..2028-01-31");
{
  const ms = Y.makeMonths(2027, "2027-09-20", MAIN);
  eq("20 September: September stands on its own but its quarter is the next one, with one year proof at the end", mine(ms), "9/4/MONTH 2027-09-20..2027-09-30; 10/4/MONTH 2027-10-01..2027-10-31; 11/4/MONTH 2027-11-01..2027-11-30; 12/4/YEAR 2027-12-01..2027-12-31");
  eq("…that quarter runs from the start", Y.quarterSpan(ms, 4), { from: "2027-09-20", to: "2027-12-31" });
  eq("a quarter the goal doesn't have", Y.quarterSpan(ms, 1), null);
  eq("a day before, a day in, a day after", ["2027-09-19", "2027-10-31", "2028-01-01"].map((d) => Y.monthOn(ms, d)?.no ?? null), [null, 10, null]);
}

// ── The proof's day ──
const JAN = { from: "2027-01-03", to: "2027-01-31" };
const FEB = { from: "2027-02-01", to: "2027-02-28" };
const MAR = { from: "2027-03-01", to: "2027-03-31" };
const APR = { from: "2027-04-01", to: "2027-04-30" };
eq("the main goal's on the second-to-last day, a side goal's on its last", [Y.proofDayOf(JAN, MAIN), Y.proofDayOf(JAN, SIDE)], ["2027-01-30", "2027-01-25"]);
eq("one day to practise on: that day; none: no proof", [Y.proofDayOf({ from: "2027-03-29", to: "2027-03-30" }, goal({ days: [2] })), Y.proofDayOf(MAR, goal({ away: [MAR] }))], ["2027-03-30", null]);
eq("away at the month's end brings it forward", Y.proofDayOf(MAR, goal({ away: [{ from: "2027-03-25", to: "2027-04-05" }] })), "2027-03-23");
eq("a head start of 10% of 31 days is three days sooner, of 1% none", [Y.proofDayOf(MAR, MAIN, 0.1), Y.proofDayOf(MAR, MAIN, 0.01)], ["2027-03-27", "2027-03-30"]);
const opens = (tries: Y.Tried[], from: string, n: number, g = MAIN, m = MAR, next: Y.Span | null = APR) => Array.from({ length: n }, (_, i) => iso(Date.parse(from) + i * DAY)).filter((d) => Y.proofOpens(m, next, g, tries, d)).map((d) => d.slice(5));
const no = (day: string): Y.Tried => ({ day, passed: false });
eq("untried: its day, the day left, and one day of the next month", opens([], "2027-03-25", 14), ["03-30", "03-31", "04-01"]);
eq("not yet: once more on the month's last day, never carried", opens([no("2027-03-30")], "2027-03-25", 14), ["03-31"]);
eq("two tries and it is over", opens([no("2027-03-30"), no("2027-03-31")], "2027-03-25", 14), []);
eq("…not yet on the last day: over", opens([no("2027-03-31")], "2027-03-31", 9), []);
eq("a body isn't tried twice", opens([no("2027-03-30")], "2027-03-25", 14, goal({ kind: "BODY" })), []);
eq("passed: over", opens([{ day: "2027-03-30", passed: true }], "2027-03-25", 14), []);
eq("a side goal's Monday, then the next month's first Monday", opens([], "2027-03-20", 30, SIDE), ["03-29", "04-05"]);
eq("December's isn't carried into a year that has no such goal", opens([], "2027-12-25", 20, MAIN, { from: "2027-12-01", to: "2027-12-31" }, null), ["12-30", "12-31"]);
eq("a month wholly away has nothing to carry", opens([], "2027-03-25", 14, goal({ away: [MAR] })), []);
const plans = (tries: (d: string) => Y.Tried[], g = MAIN) => ["03-28", "03-29", "03-30", "03-31", "04-01"].filter((d) => Y.planNext(MAR, APR, g, tries(`2027-${d}`), `2027-${d}`));
eq("April is written once March's proof is known…", plans((d) => (d > "2027-03-30" ? [{ day: "2027-03-30", passed: true }] : [])), ["03-31", "04-01"]);
eq("…on the turn when it isn't", plans(() => []), ["04-01"]);
eq("…after a not yet only when no try is left", plans((d) => (d > "2027-03-30" ? [no("2027-03-30")] : [])), ["04-01"]);
eq("…passed early in the month: still not before the last days, when the real figures are in", plans(() => [{ day: "2027-03-10", passed: true }]), ["03-30", "03-31", "04-01"]);

// ── The line ──
const fill = (today: string, tries: Y.Tried[] = [], g = MAIN, m: Y.Span = JAN) => Y.daysToFill(m, g, tries, today).length;
eq("January from the 4th: 26 days before the proof and the one after it", fill("2027-01-04"), 27);
eq("on the proof's day one is left; after a not yet the last day is the proof's again", [fill("2027-01-31", [{ day: "2027-01-30", passed: true }]), fill("2027-01-31", [no("2027-01-30")])], [1, 0]);
eq("a batch: six, never more than the days left, none while three wait", [Y.batchOf(MAIN, 27, 0, 0), Y.batchOf(MAIN, 27, 1, 2), Y.batchOf(MAIN, 27, 1, 3), Y.batchOf(MAIN, 4, 1, 1), Y.batchOf(MAIN, 2, 1, 1), Y.batchOf(MAIN, 0, 0, 0)], [6, 6, 0, 2, 0, 0]);
eq("a side goal is filled later, so its steps know more", [Y.batchOf(SIDE, 9, 1, 2), Y.batchOf(SIDE, 9, 1, 1)], [0, 6]);
{
  // A whole month with a batch whenever one is due: no day without a step, no step left over.
  const dry: string[] = [];
  let left = 0;
  for (const g of [MAIN, SIDE, goal({ days: [1, 2, 4, 6], kind: "BODY" }), goal({ slot: 2, days: [3, 7] })])
    for (const m of [JAN, FEB, MAR, APR]) {
      let waiting = 0;
      for (const d of Y.practiceDays(m, g)) {
        const tries: Y.Tried[] = d > (Y.proofDayOf(m, g) ?? "") ? [{ day: Y.proofDayOf(m, g)!, passed: true }] : [];
        waiting += Y.batchOf(g, Y.daysToFill(m, g, tries, d).length, 0, waiting);
        if (d === Y.proofDayOf(m, g)) continue;
        if (waiting === 0) dry.push(d);
        else waiting--;
      }
      left += waiting;
    }
  eq("four goals over four months: no chosen day runs dry and nothing is left over", [dry, left], [[], 0]);
}
{
  const PARTS = ["a", "b", "c"];
  const by = Y.practiceDays(MAR, MAIN).map((d) => Y.partOn(MAR, MAIN, PARTS, d));
  eq("a month's parts: equal shares in order, a later part's every third day joined with those before, the last share all", by.map((x) => (x === Y.PART_ALL ? "*" : x.replace("joined: ", "").replaceAll(" + ", ""))).join(" "), "a a a a a a a a b b ab b b ab b b c c abc c c abc c c * * * * * * *");
  eq("only the goal's very first day tries the proof", [Y.partOn(MAR, MAIN, PARTS, "2027-03-01", true), Y.partOn(MAR, MAIN, PARTS, "2027-03-02", true)], [Y.PART_FIRST, "a"]);
  eq("a body's parts take turns", Y.practiceDays(MAR, goal({ kind: "BODY", days: [1, 3, 6] })).slice(0, 4).map((d) => Y.partOn(MAR, goal({ kind: "BODY", days: [1, 3, 6] }), PARTS, d)), ["a", "b", "c", "a"]);
}
eq("minutes: 7 h over 7 days, 1 h over 3, and never under 10 or over 120", [Y.minutesOf(7, 7), Y.minutesOf(1, 3), Y.minutesOf(0.5, 7), Y.minutesOf(20, 2)], [60, 20, 10, 120]);
eq("days to start with: main every day, a body four", [Y.proposeDays(0, "KNOW", 7, [], []), Y.proposeDays(0, "BODY", 4, [], [])], [ALL, [1, 2, 4, 6]]);
{
  const a = Y.proposeDays(1, "KNOW", 2, [1, 2, 3, 4], []);
  const b = Y.proposeDays(2, "KNOW", 2, [1, 2, 3, 4], a);
  check("side goals: as many days as their hours need, free of the main goal first", a.length === 3 && a.join() === "5,6,7" && b.length === 3, [a, b]);
  const c = Y.proposeDays(1, "KNOW", 2, ALL, []);
  const d = Y.proposeDays(2, "KNOW", 2, ALL, c);
  check("…and of each other when the main goal has every day, spread over the week", c.every((x) => !d.includes(x)) && c.every((x, i) => i === 0 || x - c[i - 1] > 1), [c, d]);
}

// ── What a body may take on ──
const run = (day: string, amount: number, effort: Y.Effort = "EASY", unit: Y.LoadUnit = "km"): Y.Load => ({ day, amount, effort, unit });
const lim = (own: Y.Load[], day: string, o: { all?: Y.Load[]; start?: number | null; hurt?: boolean; unit?: Y.LoadUnit } = {}) => Y.bodyLimit(own, o.all ?? own, day, o.unit ?? "km", o.start ?? null, 4, o.hurt ?? false);
const WEEKS = [run("2027-01-04", 5), run("2027-01-06", 5), run("2027-01-09", 10, "LONG"), run("2027-01-11", 5), run("2027-01-13", 6), run("2027-01-16", 9, "LONG")];
eq("after weeks of 20 km, longest 10: 11 in one go and 22 in the week", lim(WEEKS, "2027-01-18"), { most: 11, week: 22, hard: true, easyOnly: null, small: 3 });
eq("what this week has had comes off", lim([...WEEKS, run("2027-01-18", 8)], "2027-01-20").week, 14);
eq("no hard one the day after a hard one, of any goal", [lim(WEEKS, "2027-01-17").hard, lim(WEEKS, "2027-01-19", { all: [...WEEKS, run("2027-01-18", 30, "HARD", "min")] }).hard], [false, false]);
eq("after eight days off only an easy one; seven is a normal week", [lim(WEEKS, "2027-01-24").easyOnly, lim(WEEKS, "2027-01-23").easyOnly], ["OFF", null]);
eq("hurt: only easy, whatever else", lim(WEEKS, "2027-01-18", { hurt: true }).easyOnly, "HURT");
eq("a month ill: half of the last week, not none and not all", lim(WEEKS, "2027-02-15"), { most: 4.9, week: 11, hard: true, easyOnly: "OFF", small: 1.3 });
eq("never done: no more than the best they said, and a week of less than their best each day", lim([], "2027-01-18", { start: 3 }), { most: 3, week: 7.9, hard: true, easyOnly: null, small: 0.9 });
eq("…for two weeks; then it grows", [lim([run("2027-01-18", 2)], "2027-01-31", { start: 3 }).most, lim([run("2027-01-18", 2)], "2027-02-01", { start: 3 }).most], [3, 3.3]);
{
  // The exam of 2027-01-02: 17 km done once, the knees flared, the month's proof is 6 km. 18.7 km were asked for in the first week.
  const days = ["2027-03-02", "2027-03-04", "2027-03-06", "2027-03-07", "2027-03-09", "2027-03-11", "2027-03-13", "2027-03-14"];
  const of = (aim: number | null) => Y.sessionsFor(days, [], [], "km", 17, 4, days, aim, false).map((s) => s.amount);
  eq("a proof below the best ever done: no session is longer than the proof", Math.max(...of(6)), 6);
  eq("…and with no figure to go by, none is longer than that best", of(null).every((x) => x <= 17), true);
  const efforts = (ds: string[], own: Y.Load[] = []) => Y.sessionsFor(ds, own, [], "km", 17, 4, ds, 20, false).map((s) => s.effort);
  eq("the first four weeks of a body are easy and long, never hard; after them one a week is", [efforts(days).includes("HARD"), efforts(["2027-04-06", "2027-04-08", "2027-04-10", "2027-04-11"], days.map((day) => ({ day, amount: 10, unit: "km", effort: "EASY" }))).filter((e) => e === "HARD").length], [false, 1]);
  const onDay = (d: string, mine: number[] = [2, 6, 7]) => Y.onItsDay([{ k: "call", on: 7 }, { k: "free", on: null }], d, (s) => s.on, mine)?.k ?? null;
  eq("a step of the Sunday call waits for Sunday and the next goes first; a weekday no longer mine binds nothing; nothing else left: none", [onDay("2027-03-06"), onDay("2027-03-07"), onDay("2027-03-06", [2, 6]), Y.onItsDay([{ on: 7 }], "2027-03-06", (s) => s.on, [6, 7])], ["free", "call", "call", null]);
  eq("…and on its day it goes before one left over from the week", Y.onItsDay([{ k: "left", on: null }, { k: "long", on: 6 }], "2027-03-06", (s) => s.on, [2, 4, 6])?.k, "long");
  eq("a time to bring down is no longest session", [Y.sessionUnit({ unit: "min", startFigure: 30, yearFigure: 25 }).down, Y.sessionUnit({ unit: "km", startFigure: 5, yearFigure: 10 }).down], [true, false]);
}
eq("nothing known: only an easy one", [Y.fits({ amount: 3, effort: "EASY" }, lim([], "2027-01-18")), Y.fits({ amount: 3, effort: "HARD" }, lim([], "2027-01-18"))], [true, false]);
eq("another unit doesn't count as this one", lim([run("2027-01-16", 500, "EASY", "reps")], "2027-01-18", { start: 3 }).most, 3);
eq("a lift's week is its heaviest, not its sum", lim([run("2027-01-11", 100, "HARD", "kg"), run("2027-01-14", 100, "HARD", "kg")], "2027-01-18", { unit: "kg" }), { most: 110, week: 110, hard: true, easyOnly: null });
eq("fits: at the most, over it, hard beside hard", [Y.fits({ amount: 11, effort: "LONG" }, lim(WEEKS, "2027-01-18")), Y.fits({ amount: 11.1, effort: "EASY" }, lim(WEEKS, "2027-01-18")), Y.fits({ amount: 5, effort: "HARD" }, lim(WEEKS, "2027-01-17"))], [true, false, false]);
{
  // Twenty weeks at the most allowed each time: never more than a tenth a week over the best before it.
  const s: Y.Load[] = [run("2027-01-04", 5), run("2027-01-06", 5)];
  const totals: number[] = [];
  for (let w = 0; w < 20; w++) {
    const monday = iso(Date.parse("2027-01-11") + w * 7 * DAY);
    for (const off of [0, 2, 5]) {
      const d = iso(Date.parse(monday) + off * DAY);
      const l = lim(s, d);
      const amount = Math.min(l.most!, l.week!);
      if (amount > 0) s.push(run(d, amount));
    }
    totals.push(s.filter((x) => x.day >= monday).reduce((a, x) => a + x.amount, 0));
  }
  check("twenty weeks at the limit never jump", totals.every((t, i) => t <= Math.max(1.1 * (totals[i - 1] ?? 10), (totals[i - 1] ?? 10) + 0.5) + 0.06), totals);
}
{
  const week = [run("2027-01-04", 5), run("2027-01-07", 5), run("2027-01-09", 10, "LONG")];
  eq("how far by a day: a tenth a week, one week in hand; nothing known, nothing said", [Y.reachBy(week, "2027-01-11", "2027-01-31", "km", null, 3), Y.reachBy(week, "2027-01-11", "2027-01-16", "km", null, 3), Y.reachBy([], "2027-01-11", "2027-01-31", "km", null, 3)], [12.1, 11, null]);
  const light = [...week, run("2027-01-12", 4), run("2027-01-19", 4), run("2027-01-26", 4)];
  eq("three light weeks don't lower what the fourth back showed, five do", [lim(light, "2027-02-01").most, lim([...light, run("2027-02-02", 4)], "2027-02-08").most], [11, 4.4]);
  const e = Y.easyStep("Run", "km", 12, "OFF");
  eq("the easy step: 70% of the last, one dose in the title and the text, with its why", [e.title, e.do, e.amount], ["Easy run, 8.4 km", "8.4 km, easy from start to end.", 8.4]);
  check("…hurt: when to see someone; never an empty why", Y.easyStep("Run", "min", 30, "HURT").do.includes("doctor") && (["OFF", "HURT", "LIMIT"] as const).every((w) => Y.easyStep("Run", "min", null, w).because.length > 20 && Y.easyStep("Run", "min", null, w).because.length <= Y.WHY_MAX));
}
eq("a body's proof: trained and within reach; ill, hurt, or too far", [Y.bodyProofFits(WEEKS, "2027-01-18", 11, lim(WEEKS, "2027-01-18")), Y.bodyProofFits(WEEKS, "2027-02-15", 5, lim(WEEKS, "2027-02-15")), Y.bodyProofFits(WEEKS, "2027-01-18", 11, lim(WEEKS, "2027-01-18", { hurt: true })), Y.bodyProofFits(WEEKS, "2027-01-18", 14, lim(WEEKS, "2027-01-18"))], [true, false, false, false]);

// ── What has the day: all 128 cases have one answer, and the right one ──
{
  const B = [true, false];
  let n = 0;
  const bad: unknown[] = [];
  for (const away of B) for (const practiceDay of B) for (const guard of B) for (const proof of B) for (const proofFits of B) for (const step of B) for (const stepFits of B) {
    n++;
    const h = Y.holderOf({ away, practiceDay, guard, proof, proofFits, step, stepFits });
    const want = away ? "AWAY" : !practiceDay ? "REST" : guard ? "EASY" : proof && proofFits ? "PROOF" : !step ? "FLOOR" : stepFits ? "STEP" : "EASY";
    if (h !== want) bad.push([away, practiceDay, guard, proof, proofFits, step, stepFits, h]);
  }
  check(`what has the day, all ${n} cases: a guard before a proof, a proof before a step, never nothing on a chosen day`, n === 128 && bad.length === 0, bad);
}

// ── Keys and pay ──
eq("a step's key and a proof's read back", [Y.yearTaskOf(Y.stepKey("g1", 12, 2)), Y.yearTaskOf(Y.proofKey("g1", 3, 1))], [{ goalId: "g1", kind: "step", n: 12, try: 2 }, { goalId: "g1", kind: "proof", no: 3, try: 1 }]);
eq("anything else isn't one", ["gl:g1:0-0:p", "yg:g1:m3", "yg:g1:x:1", "yg::1:1", "yg:g1:1:1:1", "", null, undefined].map(Y.yearTaskOf), Array(8).fill(null));
check("a proof's pay has one key whatever the try", Y.proofPayKey("g1", 3) === "goal.g1.m3");
eq("pay: one amount for what it closes, a side goal half", [Y.proofPay("MONTH", 0), Y.proofPay("QUARTER", 0), Y.proofPay("YEAR", 0), Y.proofPay("YEAR", 2)], [{ xp: 80, mp: 12 }, { xp: 250, mp: 50 }, { xp: 600, mp: 150 }, { xp: 300, mp: 60 }]);

// ── The message ──
const AIM = (x: string): Y.Aim => ({ title: `${x} title`, result: `${x} result`, because: `${x} why` });
const STEP = { title: "Step title", do: "Do this.", rightWhen: "It holds.", because: "Step why." };
eq("a day's message: whose it is, what, right when, why", Y.morningNote({ theme: "Spanish", month: "Order a meal", step: STEP }), { title: "Step title", body: "Spanish · Order a meal\n\nDo this.\nRight when: It holds.\nWhy: Step why." });
eq("a quarter's first morning: the day first, then the month and the quarter, each with its why", Y.morningNote({ theme: "Spanish", month: "M", step: STEP, newMonth: AIM("m"), newQuarter: AIM("q") })!.body, "Spanish · M\n\nDo this.\nRight when: It holds.\nWhy: Step why.\n\nThis month: m result\nWhy: m why\n\nThis quarter: q result\nWhy: q why");
eq("a period with no step that day still goes", Y.morningNote({ theme: "Spanish", month: "", step: null, newYear: AIM("y") }), { title: "y title", body: "Spanish\n\nThis year: y result\nWhy: y why" });
eq("nothing to send: nothing", Y.morningNote({ theme: "Spanish", month: "M", step: null }), null);
check("nothing goes without its why, on any level", throws(() => Y.morningNote({ theme: "S", month: "M", step: { ...STEP, because: " " } })) && (["newMonth", "newQuarter", "newYear"] as const).every((k) => throws(() => Y.morningNote({ theme: "S", month: "M", step: STEP, [k]: { ...AIM("x"), because: "" } }))));
{
  const w = (n: number) => "w".repeat(n);
  const big = { title: w(Y.TITLE_MAX), result: w(Y.RESULT_MAX), because: w(Y.WHY_MAX) };
  const n = Y.morningNote({ theme: w(40), month: w(Y.TITLE_MAX), step: { title: w(60), do: w(Y.DO_MAX), rightWhen: w(Y.RIGHT_MAX), because: w(Y.WHY_MAX) }, newMonth: big, newQuarter: big, newYear: big })!;
  check("everything at its longest fits whole, and in what a push may carry", n.body.length <= Y.NOTE_MAX && Buffer.byteLength(JSON.stringify(n)) < 3500 && !n.body.includes("…"), n.body.length);
  check("a title too long is refused, never cut", throws(() => Y.morningNote({ theme: "S", month: "M", step: { ...STEP, title: w(61) } })));
}
check("hidden: no word of the goal", !/spanish/i.test(JSON.stringify(Y.hiddenNote(0))) && Y.hiddenNote(0).title !== Y.hiddenNote(1).title);

// ── Who reads the older goals ──
// goalTaskOf knows only 'gl:' and GoalPlan only the older goals, so a file that asks them sees nothing of the year's. Each
// of these was looked at and does the same for the year's, or is about the older ones alone. A new one: look, then add it.
const OLDER = ["app/actions/reset.ts", "app/actions/taxonomy.ts", "app/actions/year.ts", "app/now/page.tsx", "components/now/NowScreen.tsx", "components/now/now-lighter.ts", "components/now/now-model.ts", "components/now/use-now-tasks.ts", "components/today/TaskDrawer.tsx", "lib/collect-server.ts", "lib/field-create.ts", "lib/goal-day-server.ts", "lib/goal-day.ts", "lib/goal-plan-server.ts", "lib/goal-words.ts", "lib/growth-server.ts", "lib/growth.ts", "lib/mind-goal.ts", "lib/mobile-api.ts", "lib/momentum-server.ts", "lib/now-server.ts", "lib/tasks.ts", "lib/week-view-server.ts", "lib/year-goal-read.ts", "lib/year-goal-server.ts"];
const readers = (readdirSync("src", { recursive: true }) as string[]).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.tsx?$/.test(f) && /goalTaskOf\b|GOAL_TASK_PREFIX|'gl:|(prisma|tx)\.goalPlan\b/.test(readFileSync(`src/${f}`, "utf8"))).sort();
eq("no file reads the older goals without being known to", readers.filter((f) => !OLDER.includes(f)), []);

// ── What the second exam found in real answers (2027-01-02) ──
{
  const raw = { status: "OK", kind: "LANGUAGE", theme: "Other", name: "A speech", activity: "", hardPart: "You stop at the first word you forget.", result: "You gave your speech without notes.", because: "You are no longer silent at the table.", unit: "", startFigure: null, yearFigure: null, changed: "", material: [{ name: "The speech", toChoose: false }], watch: [], limits: [], needs: [["The words", 40], ["The voice", 30], ["Standing there", 30]].map(([name, weight]) => ({ name, weight, have: "NO", out: "" })), asked: [{ mine: "give a speech", shown: "Give the whole speech once" }] };
  const of = (proof: string, last = false) => { const r = P.readFrame({ ...raw, proof, asked: [{ mine: "give a speech", shown: proof }] }, true, last); return r.ok ? "ok" : r.error; };
  check("the year's test can't be dated before December: it is sent back with the day named", ["On 18 September in Chennai, give the speech.", "Give it on September 18 at the party.", "Give it in early June, whole.", "Sit the paper on the 3rd of May."].every((p) => /put that day/.test(of(p))), of("On 18 September in Chennai, give the speech."));
  eq("…December, no date, and words that only look like months go through", ["Give it on 30 December, whole.", "Give it whole, with no notes.", "You may stop once. March on the spot while you say it.", "Give it in Maryland."].map((p) => of(p)), ["ok", "ok", "ok", "ok"]);
  const low = P.readFrame({ ...raw, asked: [{ mine: "give a speech", shown: "Give it whole" }], proof: "Give it whole.", hardPart: "stopping at the first word", watch: ["they clap"] }, true);
  eq("a line that began small begins as a sentence", low.ok && low.value.status === "OK" && [low.value.frame.hardPart, low.value.frame.watch], ["Stopping at the first word", ["They clap"]]);
  eq("…and the second time the words are taken as they are", of("On 18 September in Chennai, give the speech.", true), "ok");
  const f = { ...raw, needs: undefined, proof: "Give the whole speech once with no notes.", kind: "LANGUAGE" } as unknown as P.Frame;
  const input: P.YearInput = { slot: 0, words: "give a speech", reason: "", level: "", limits: "I start work at 5.30", hoursPerWeek: 3, daysPerWeek: 3, answers: [{ q: "When do you finish?", a: "At 3.30 each day" }] };
  const aim = (n: number, more: object = {}) => ({ title: `Say part ${n}`, result: `You can say part ${n} aloud to anyone.`, proof: `Record part ${n} once with at most ${n} stops.`, because: `Without part ${n} the speech stops halfway.`, figure: null, ...more });
  const periods: P.PeriodRow[] = [{ no: 11, quarter: 4, from: "2027-11-01", to: "2027-11-30", closes: "MONTH", steps: 9 }, { no: 12, quarter: 4, from: "2027-12-01", to: "2027-12-31", closes: "YEAR", steps: 9 }];
  const year = (more: object) => { const r = P.readYear({ quarters: [aim(1)], months: [aim(2, more), aim(3)] }, f, periods, input); return r.ok ? "ok" : r.error; };
  {
    const said = (mine: string, more: object = {}, last = false) => { const r = P.readFrame({ ...raw, proof: "Give the whole speech once with no notes.", ...more }, true, last, mine); return r.ok ? "ok" : r.error; };
    eq("a day the person named can't vanish from the goal without a word", [/I named a day/.test(said("sing at the concert on 11 September")), said("sing at the concert on 11 September", { result: "You sang at the concert on 11 September and can still do it." }), said("sing at the concert on 11 Sept", { changed: "The September concert is a step on the way." }), said("sing at the concert on 11 September", {}, true), said("I may sing well")], [true, "ok", "ok", "ok", "ok"]);
  }
  eq("a month whose result is its own test again is sent back", [year({}), /its proof again/.test(year({ result: "Record part 2 once with at most 2 stops." }))], ["ok", true]);
  {
    // From 17 km once done to 18, by way of 6: a month of 10 before a quarter of 14 is on the way, one of 15 is past it.
    const km = { ...f, unit: "km", startFigure: 17, yearFigure: 18 };
    const rows: P.PeriodRow[] = [{ no: 5, quarter: 2, from: "2027-05-01", to: "2027-05-31", closes: "MONTH", steps: 9 }, { no: 6, quarter: 2, from: "2027-06-01", to: "2027-06-30", closes: "QUARTER", steps: 9 }, { no: 12, quarter: 4, from: "2027-12-01", to: "2027-12-31", closes: "YEAR", steps: 9 }];
    const plan = (x: number, g = km) => { const r = P.readYear({ quarters: [aim(1, { figure: 14 }), aim(4, { figure: 18 })], months: [aim(5, { figure: x }), aim(6, { figure: 14 }), aim(12, { figure: 18 })] }, g, rows, input); return r.ok ? "ok" : r.error; };
    eq("who begins again below their best isn't taken for going down", [plan(10), /past its quarter's 14/.test(plan(15)), /past its quarter's 14/.test(plan(10, { ...km, startFigure: 30, yearFigure: 12 }))], ["ok", true, true]);
    // The second reader: what it writes again is taken in, held to the same rules, and never costs the plan that stood.
    const first = P.readYear({ quarters: [aim(1, { figure: 14 }), aim(4, { figure: 18 })], months: [aim(5, { figure: 10 }), aim(6, { figure: 14 }), aim(12, { figure: 18 })] }, km, rows, input);
    if (!first.ok) throw new Error(first.error);
    const second = (changes: unknown, last = false) => P.readPlan({ months: [], whole: ["M5 comes too early"], changes }, first.value, km, rows, input, last);
    const mended = second([{ what: "M5", ...aim(7, { figure: 12 }) }]);
    eq("a month written again is taken in and the rest stands", mended.ok && mended.value.months.map((m) => m.title), ["Say part 7", "Say part 1", "Say part 12"].map((x, k) => (k === 1 ? first.value.months[1].title : x)));
    eq("…a change that breaks the rules is sent back, and the second time the plan stays as it was", [second([{ what: "M5", ...aim(7, { figure: 17 }) }]).ok, (() => { const r = second([{ what: "M5", ...aim(7, { figure: 17 }) }], true); return r.ok && r.value === first.value; })()], [false, true]);
    eq("…as is one of a month there isn't, and no list at all", [second([{ what: "M8", ...aim(7) }]).ok, second(undefined).ok, second([]).ok], [false, false, true]);
    const named = (changes: unknown, last = false) => P.readPlan({ months: [{ no: 5, hours: "", unshown: "", before: "", breaks: "It asks for June's work" }, { no: 6, hours: "", unshown: "", before: "", breaks: "" }], whole: [], changes }, first.value, km, rows, input, last);
    eq("…a month it would not sign and leaves as it is comes back to it; written again, or its quarter, or the second time, it is taken", [/would not sign month 5/.test(((r) => (r.ok ? "" : r.error))(named([]))), named([{ what: "M5", ...aim(7, { figure: 12 }) }]).ok, named([], true).ok], [true, true, true]);
    eq("…the year's own proof can't be changed by it", (() => { const r = second([{ what: "Q4", ...aim(9, { figure: 18 }) }]); return r.ok && [r.value.quarters[1].proof, r.value.months[2].proof]; })(), [km.proof, km.proof]);
    const peak = (x: number) => { const r = P.readYear({ quarters: [aim(1, { figure: 14 }), aim(3, { figure: 12 }), aim(4, { figure: 18 })], months: [aim(6, { figure: 14 }), aim(7, { figure: x }), aim(9, { figure: 12 }), aim(12, { figure: 18 })] }, km, [rows[1], { ...rows[0], no: 7, quarter: 3 }, { ...rows[1], no: 9, quarter: 3 }, rows[2]], input); return r.ok ? "ok" : r.error; };
    // August's own day above September's end of the quarter, as the exam's e-one had it.
    const own = (proof: string, x: number) => { const r = P.readYear({ quarters: [aim(1, { figure: 12 }), aim(3, { figure: 14 }), aim(4, { figure: 18 })], months: [aim(6, { figure: 12 }), { ...aim(8, { figure: x }), proof }, aim(9, { figure: 14 }), aim(12, { figure: 18 })] }, km, [rows[1], { ...rows[0], no: 8, quarter: 3, from: "2027-08-01", to: "2027-08-31" }, { ...rows[1], no: 9, quarter: 3 }, rows[2]], input); return r.ok ? "ok" : r.error; };
    eq("the month of my own day may ask for more than its quarter's end; the sum of two days is sent back, and a month with no day of its own stays below", [own("Run the loop with my son on Sat 28 and Sun 29 August, no stop on the climbs.", 18), /never the sum of several days/.test(own("Run the loop with my son on Sat 28 and Sun 29 August, no stop on the climbs.", 36)), /past its quarter's 14/.test(own("Run the long loop once without a stop on the climbs.", 18)), /past its quarter's 14/.test(own("Run the long loop once, as on 3 June, with no stop.", 18))], ["ok", true, true, true]);
    eq("a trip in the middle of the year may ask for more than the quarter's end after it, never for more than the year", [peak(16), /past its year's 18/.test(peak(19))], ["ok", true]);
  }
  const batch = P.readSteps({ steps: [{ because: "You stop at the second line there.", do: "Say the second line twelve times aloud, then the first two together.", rightWhen: "Both lines came out whole twice.", tip: "Judges only care about how loud you are.", title: "Join the first two lines" }] }, { input, frame: f, months: [], steps: [] }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 3, slots: [{ day: "Mon", minutes: 30, part: "p" }], rehearse: false });
  eq("a tip that says there is no other way is left out, and its step stays", [batch.ok, batch.ok && batch.value[0].tip], [true, ""]);
  const told = P.REQUEST.check({ input, frame: { ...f, limits: ["Nothing after 8.30"] }, months: [], steps: [] }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 3, slots: [], rehearse: false }, [{ title: "t", do: "d", rightWhen: "r", because: "b", tip: "", part: "p", load: null }]).prompt;
  const onDay = (text: string, limits = "") => { const r = P.readSteps({ steps: [{ because: "You stop at the second line there.", do: text, rightWhen: "Both lines came out whole twice.", tip: "", title: "Join the first two lines" }] }, { input: { ...input, limits }, frame: f, months: [], steps: [] }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 3, slots: [{ day: "Fri 5 Mar", minutes: 20, part: "p" }], rehearse: false }); return r.ok ? "ok" : r.error; };
  const saving = (proof: string, figure: number) => { const r = P.readYear({ quarters: [aim(4, { figure: 6000 })], months: [{ ...aim(5, { figure }), proof }, aim(12, { figure: 6000 })] }, { ...f, kind: "LIFE", unit: "AUD saved", startFigure: 1100, yearFigure: 6000, proof: "Open the bank app once: $6,000 stands in the savings account." }, [{ no: 5, quarter: 4, from: "2027-05-01", to: "2027-05-31", closes: "MONTH", steps: 9 }, { no: 12, quarter: 4, from: "2027-12-01", to: "2027-12-31", closes: "YEAR", steps: 9 }], { ...input, words: "save $6,000, I have $1,100" }); return r.ok ? "ok" : r.error; };
  eq("a sum on the way to mine may be said by its month, a made-up one not", [saving("Open the bank app once: $2,100 stands in the savings account.", 2100), /isn't mine \(450\)/.test(saving("Raise the price to $450 and tell every regular of it once.", 2100))], ["ok", true]);
  const tied = (on: string, limits = "") => { const r = P.readSteps({ steps: [{ because: "You stop at the second line there.", do: "Say the second line twelve times aloud, then the first two together.", rightWhen: "Both lines came out whole twice.", tip: "", title: "Join the first two lines", on }] }, { input: { ...input, limits }, frame: f, months: [], steps: [] }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 3, slots: [{ day: "Fri 5 Mar", minutes: 20, part: "p" }], rehearse: false }); return r.ok ? r.value[0].on ?? null : r.error; };
  eq("a step is tied to a weekday only when the person spoke of it", [tied("Sunday", "we call every sunday at four"), tied("Sunday"), tied("")], [7, null, null]);
  eq("a step names no weekday, since it moves when one is missed; a day the person spoke of may stay", [/names Sunday/.test(onDay("On Sunday say the second line twelve times aloud, then the first two together.")), onDay("Say the second line twelve times aloud, then the first two together."), onDay("Before Monday choir say the second line twelve times aloud.", "choir on monday nights")], [true, "ok", "ok"]);
  const verdict = (more: object) => { const r = P.readCheck({ steps: [{ objection: "", serious: false, falseIn: "NONE", proofWords: "the speech", mine: "the word I stop at", canStill: false, already: 0, ...more }] }, { input, frame: f, months: [], steps: [] }, [{ title: "t", do: "d", rightWhen: "r", because: "b", tip: "", part: "p", load: null }]); return r.ok ? r.value[0].redo : r.error; };
  eq("a step a coach could give anyone is sent back, one made for me stays", [verdict({}), /anyone with this goal/.test(String(verdict({ mine: "" })))], [null, true]);
  const three = P.readCheck({ steps: [{ serious: true, objection: "No hall was named.", falseIn: "STEP" }, { needs: 1 }, { needs: 2 }, { needs: 0 }, { needs: 9 }].map((m) => ({ objection: "", serious: false, falseIn: "NONE", proofWords: "the speech", mine: "the word I stop at", canStill: false, already: 0, ...m })) }, { input, frame: f, months: [], steps: [] }, Array.from({ length: 5 }, () => ({ title: "t", do: "d", rightWhen: "r", because: "b", tip: "", part: "p", load: null })));
  eq("a step that uses what a refused one was to make goes with it, and so does the one that uses that; the others stay", three.ok && three.value.map((v) => v.redo !== null), [true, true, true, false, false]);
  check("the planner is told which weekdays are mine", P.REQUEST.frame({ ...input, daysPerWeek: 2, weekdays: [7, 2] }).prompt.includes("(Tuesday, Sunday, no other)"));
  check("who judges the steps knows what the person said, so their own facts aren't called made up", ["5.30", "At 3.30 each day", "Nothing after 8.30"].every((x) => told.includes(x)));
}

// ── All that a goal takes, and days of their own length (the artist's half year, 2027-01-02) ──
{
  const need = (name: string, weight: number, more: object = {}): P.Need => ({ name, weight, have: "NO", out: "", ...more });
  const needs = [need("Figures", 30), need("Light", 25), need("Colour", 20), need("Layout", 15), need("Briefs", 10), need("Oil paint", 5, { out: "No hours left" }), need("Old files", 5, { have: "YES" })];
  const raw = { status: "OK", kind: "BUILD", theme: "Other", name: "A portfolio", activity: "", hardPart: "You stop once the line is down.", result: "You have a portfolio someone pays for.", because: "You can leave the shop.", proof: "Open twelve finished pieces beside three hired artists' pages and count what a client would take.", unit: "", startFigure: null, yearFigure: null, changed: "", material: [{ name: "Pencil", toChoose: false }], watch: [], limits: [] };
  const mine = { mine: "a portfolio someone pays for", shown: "Open twelve finished pieces" };
  const frame = (more: object, last = false) => { const r = P.readFrame({ ...raw, needs, asked: [mine], ...more }, true, last); return r.ok ? "ok" : r.error; };
  eq("a goal without the list of what it takes is sent back; so is one that names a thing twice or has nothing to train", [frame({}), /needs has 2/.test(frame({ needs: needs.slice(0, 2) })), /twice/.test(frame({ needs: [...needs, need("light", 5)] })), /nothing to train/.test(frame({ needs: needs.map((n) => ({ ...n, have: "YES" })) }))], ["ok", true, true, true]);
  eq("too much left out is another goal; asked again it stands, and the person reads it", [/leaves out 50%/.test(frame({ needs: needs.map((n, k) => (k === 0 || k === 2 ? { ...n, out: "No hours" } : n)) })), frame({ needs: needs.map((n, k) => (k === 0 || k === 2 ? { ...n, out: "No hours" } : n)) }, true)], [true, "ok"]);
  eq("what I asked for is in the proof, or I am told where it went", [/does not show/.test(frame({ asked: [{ mine: "a portfolio", shown: "draw one cube from memory" }] })), /shown nowhere/.test(frame({ asked: [mine, { mine: "paid work", shown: "" }] })), frame({ asked: [mine, { mine: "paid work", shown: "" }], watch: ["Who hires you"] }), /asked is empty/.test(frame({ asked: [] }))], [true, true, "ok", true]);

  const f = { ...raw, needs } as unknown as P.Frame;
  const input: P.YearInput = { slot: 0, words: "be an artist", reason: "", level: "", limits: "", hoursPerWeek: 8, daysPerWeek: 4, weekdays: [1, 3, 4, 6], times: { 1: 90, 3: 90, 4: 90, 6: 210 }, from: "2027-10-01", answers: [] };
  const aim = (n: number, covers: unknown = [], more: object = {}) => ({ title: `Finish piece ${n}`, result: `You have piece ${n} done in colour.`, proof: `Open piece ${n} once beside a hired page and count ${n} gaps.`, because: `Without piece ${n} the set has a hole.`, figure: null, covers, ...more });
  const periods: P.PeriodRow[] = [10, 11, 12].map((no) => ({ no, quarter: 4, from: `2027-${no}-01`, to: `2027-${no}-30`, closes: no === 12 ? "YEAR" : "MONTH", steps: 15 } as P.PeriodRow));
  const share = (...x: [number, number][]) => x.map(([need, s]) => ({ need, share: s }));
  const good = [share([1, 50], [2, 50]), share([1, 30], [3, 40], [2, 30]), share([4, 40], [5, 30], [1, 30])];
  const plan = (covers: unknown[], had: number[] = [], last = false) => P.readYear({ quarters: [aim(4)], months: covers.map((c, k) => aim(10 + k, c)) }, f, periods, input, had, last);
  const said = (r: ReturnType<typeof plan>) => (r.ok ? "ok" : r.error);
  eq("every need has a month, or the plan is sent back with its name", [said(plan(good)), /need 5 \(Briefs\)/.test(said(plan([good[0], good[1], share([4, 60], [1, 40])]))), /month 11 has no covers/.test(said(plan([good[0], [], good[2]])))], ["ok", true, true]);
  eq("a need that had its hours in a month gone by asks for none", said(plan([good[0], good[1], share([4, 60], [1, 40])], [5])), "ok");
  check("the one thing I am stuck at can't have the year", /need 2 \(Light\) takes \d+%/.test(said(plan([share([2, 100]), share([2, 80], [1, 10], [3, 10]), share([2, 60], [4, 20], [5, 20])]))), said(plan([share([2, 100]), share([2, 80], [1, 10], [3, 10]), share([2, 60], [4, 20], [5, 20])])));
  const gap = plan([good[0], good[1], share([4, 60], [1, 40])], [], true);
  eq("the last time a plan with a gap stands, and the gap is known", [gap.ok, gap.ok && P.homeless(f, gap.value.months)], [true, [5]]);
  eq("covers are shares of the hours: what is no need, left out or mine already has none", P.readCovers(share([1, 30], [2, 30], [6, 20], [7, 20], [99, 5]), f), share([1, 50], [2, 50]));
  eq("a sliver is no month", P.homeless(f, [{ covers: share([1, 30], [2, 30], [3, 20], [4, 17], [5, 3]) }]), [5]);
  {
    const first = plan(good);
    if (!first.ok) throw new Error(first.error);
    const second = (what: string, more: object, last = false) => P.readPlan({ months: [], whole: ["x"], changes: [{ what, ...more }] }, first.value, f, periods, input, last);
    const kept = second("M12", aim(12, [], { title: "Lay out the set" }));
    eq("a month changed without a word on its hours keeps them", [kept.ok, kept.ok && kept.value.months[2].covers, kept.ok && P.samePlan(kept.value, first.value)], [true, good[2], false]);
    const lost = second("M12", aim(12, share([1, 100])));
    check("no change may take a need's last hours", !lost.ok && /need 4|need 5/.test(lost.error), lost);
  }
  {
    const month = (covers: unknown, pushed: string, ctx: Partial<P.YearContext> = {}, last = false) => P.readMonth({ ...aim(12), bottleneck: "The light is right and the colour is mud.", method: "One small study first, then the piece.", parts: ["Small colour studies", "The piece in full", "The page laid out"], trains: ["1, 3", "4", "5"], measure: "", topics: [{ name: "Colour", kind: "TERM", items: [{ name: "Hue", fact: "the name of a colour" }, { name: "Value", fact: "how light or dark it is" }] }], spare: { title: "Look at one page", do: "Open one hired page and name its three colours.", rightWhen: "Three names.", because: "Your pages stand beside it." }, covers, pushed }, { input, frame: f, months: [], steps: [], ...ctx }, { draft: { no: 12, ...aim(12, good[2]) } as P.MonthAsk["draft"], quarter: { quarter: 4, ...aim(4) } as P.MonthAsk["quarter"], period: periods[2], minutes: 120, had: [], reach: null }, last);
    const err = (r: ReturnType<typeof month>) => (r.ok ? [r.value.covers, r.value.pushed ?? ""] : r.error);
    check("what was planned for a month can't vanish without a word", /not in covers: Briefs/.test(String(err(month(share([4, 60], [1, 40]), "")))), err(month(share([4, 60], [1, 40]), "")));
    eq("…said, it may", err(month(share([4, 60], [1, 40]), "Briefs wait for January.")), [share([4, 60], [1, 40]), "Briefs wait for January."]);
    check("what was never trained gets hours in the next month", /gone by: Colour/.test(String(err(month(good[2], "", { owed: [3] })))), err(month(good[2], "", { owed: [3] })));
    eq("…and has them", err(month(share([4, 30], [5, 30], [1, 20], [3, 20]), "", { owed: [3] }))[0], share([4, 30], [5, 30], [1, 20], [3, 20]));
  }
  {
    const row = (no: number, d: unknown, full: unknown = null) => ({ no, draft: { ...aim(no), covers: d }, full: full ? { ...aim(no), bottleneck: "b", method: "m", parts: ["p"], measure: "", topics: [], spare: {}, covers: full } : null });
    const rows = [row(10, good[0], share([2, 100])), row(11, share([2, 50], [3, 50])), row(12, share([4, 50], [5, 50]))] as never;
    eq("what a failed month pushed out is owed by the ones after it", trainedOf(f, rows, 11), { had: [2], moved: [], owed: [1] });
    eq("the person sees each part with its months, and one that fell out as not planned", needsOf(f, rows).map((n) => [n.name, n.months.join(), n.out]), [["Figures", "", "no month has it yet"], ["Light", "10,11", ""], ["Colour", "11", ""], ["Layout", "12", ""], ["Briefs", "12", ""], ["Oil paint", "", "No hours left"], ["Old files", "", ""]]);
    eq("a goal from before the list shows none and owes none", [needsOf({ ...f, needs: undefined }, rows), trainedOf({ ...f, needs: undefined }, rows, 11)], [[], { had: [], owed: [], moved: [] }]);
  }
  {
    const topics: P.MonthTopic[] = [{ t: "Light", why: "w", items: [{ name: "Core", fact: "the darkest band", example: "" }, { name: "Cast", fact: "always soft", example: "" }] }] as never;
    const how = "Cast shadows are always soft. Draw the big shape first.";
    const req = P.REQUEST.facts("Art", topics, how, ["Cast: hard near the thing"]).prompt;
    check("the month's method is read like its facts, against what was learned before", req.includes("3. How it is done: Cast shadows are always soft.") && req.includes("4. How it is done: Draw the big shape first.") && req.includes("Cast: hard near the thing"));
    const r = P.readFacts({ wrong: [{ number: 3, right: "Cast shadows are hard near the thing and soften away from it" }] }, topics, how);
    eq("a wrong sentence of it is put right, the others stay as they were", r.ok && [r.value.method, r.value.topics.length], ["Cast shadows are hard near the thing and soften away from it. Draw the big shape first.", 1]);
  }
  {
    const does = ["Draw the cup from three sides, each with one light from the left, and darken only the core.", "Draw the cup from four sides, each with one light from the right, and darken only the core.", "Mix six greys from two blues and fill the swatch page, lightest at the top."];
    eq("the same drill in other words is a copy, another drill isn't", [P.nearCopy(does[0], does[1]), P.nearCopy(does[0], does[2]), P.nearCopy("", "")], [true, false, false]);
    const steps = (rows: { do: string; minutes?: number }[], day = "Sat 2 Oct", minutes = 210, kind = "BUILD", done: P.PastStep[] = []) => P.readSteps({ steps: rows.map((x, i) => ({ because: "Your pieces stop at the colour there.", rightWhen: "All of them are on the page.", tip: "", title: `Make page ${i + 1}`, ...x })) }, { input, frame: { ...f, kind } as P.Frame, months: [], steps: done }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 9, slots: rows.map(() => ({ day, minutes, part: "p" })), rehearse: false });
    const err = (r: ReturnType<typeof steps>) => (r.ok ? "ok" : r.error);
    eq("two alike in one batch are sent back, and one like a step already done", [/same work/.test(err(steps([{ do: does[0], minutes: 180 }, { do: does[1], minutes: 180 }]))), /same work/.test(err(steps([{ do: does[1], minutes: 180 }], "Sat 2 Oct", 210, "BUILD", [{ n: 1, title: "Cups", do: does[0], state: "DONE", said: "RIGHT", recorded: "", note: "" }]))), err(steps([{ do: does[0], minutes: 180 }, { do: does[2], minutes: 150 }]))], [true, true, "ok"]);
    {
      const again = (a: string, b: string) => { const c: P.YearContext = { input, frame: f, months: [], steps: [{ n: 1, title: "Cups", do: a, state: "DONE", said: "RIGHT", recorded: "", note: "" }] }; const r = P.readSteps({ steps: [{ because: "Your pieces stop at the colour there.", rightWhen: "All of them are on the page.", tip: "", title: "Make page 1", do: b, minutes: 180 }] }, c, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 9, slots: [{ day: "Sat 2 Oct", minutes: 210, part: "p" }], rehearse: false }, true); return r.ok; };
      eq("the last time a near-copy stays, so no day is left empty; the very same work never does", [again(does[0], does[1]), again(does[0], does[0])], [true, false]);
    }
    eq("a step is work for most of its day and never more than it; a life's act may be short", [/is 20 minutes of work/.test(err(steps([{ do: does[0], minutes: 20 }]))), /takes 260 minutes/.test(err(steps([{ do: does[0], minutes: 260 }]))), err(steps([{ do: does[0], minutes: 20 }], "Sat 2 Oct", 210, "LIFE")), err(steps([{ do: does[0] }]))], [true, true, "ok", "ok"]);
    const day = (d: string, m: number) => { const r = steps([{ do: does[0], minutes: m }], d, m); return r.ok && [r.value[0].on ?? null, r.value[0].minutes]; };
    eq("work made for the long day waits for it, a short day's goes anywhere", [day("Sat 2 Oct", 210), day("Mon 4 Oct", 90)], [[6, 210], [null, 90]]);
  }
  // The time of each day
  const times = { 1: 90, 3: 90, 4: 90, 6: 210 };
  eq("each day's time is kept in words and read back the same", [Y.timesIn(Y.timesWords(times)), Y.timesIn("whenever I can"), Y.timesIn("Sat 999 min")], [times, null, { 6: Y.LONGEST_SITTING }]);
  eq("a day has its own minutes, one not given the week's average", ["2027-07-03", "2027-07-05", "2027-07-06"].map((d) => Y.minutesOn({ hoursPerWeek: 8, days: [1, 3, 4, 6], times }, d)), [210, 90, 120]);
  const g = { answers: [{ q: Y.TIMES_ASKED, a: Y.timesWords(times) }, { q: "Which songs?", a: "Two" }] };
  eq("the times are no answer to a question of the planner's", [askedOf(g), timesOf(g), timesOf({ answers: [] })], [[{ q: "Which songs?", a: "Two" }], times, null]);
  const row = periodRow({ no: 7, quarter: 3, from: "2027-07-01", to: "2027-07-31", closes: "MONTH" }, { slot: 0, kind: "BUILD", days: [1, 3, 4, 6], away: [], hoursPerWeek: 8, times });
  check("a month's hours are its own days' hours, not the average times their number", row.hours !== undefined && Math.abs(row.hours - 8 * (row.steps / 4)) <= 3, row);
  check("the planner reads each day's minutes and the hours in all", ["Monday 90 minutes", "Saturday 210 minutes", "from 2027-10-01 to 31 December 2027: about 105 hours in all"].every((x) => P.REQUEST.frame(input).prompt.includes(x)), P.REQUEST.frame(input).prompt.match(/Time.*/)?.[0]);
  const form = (more: object) => { const r = readForm({ slot: 0, words: "be an artist", reason: "", level: "", limits: "", hoursPerWeek: 8, days: [1, 6], ...more }); return r.ok ? r.value.times ?? null : r.error; };
  eq("the form takes times for every chosen day; with none, eight hours on two days are four each", [form({ times: { 1: 90, 6: 210 } }), form({ times: null }), form({}), form({ times: { 1: 120, 6: 120 } }), form({ times: { 1: 180, 6: 180 }, hoursPerWeek: 6 })], [{ 1: 90, 6: 210 }, { 1: 240, 6: 240 }, { 1: 240, 6: 240 }, null, { 1: 180, 6: 180 }]);
  check("…and says so when a day has none, or more than one sitting holds, instead of dropping them all", [{ 1: 90 }, { 1: 90, 6: "x" }, { 1: 0, 6: 90 }, { 1: 90, 6: 360 }].every((t) => /how long you have on each day/.test(String(form({ times: t })))), form({ times: { 1: 90 } }));
  // What the review of 2027-01-02 found
  const time = (more: Partial<P.YearInput>) => P.REQUEST.frame({ ...input, ...more }).prompt.match(/^Time: .*$/m)?.[0] ?? "";
  check("a goal started in December is for the year after, and has its hours", /to 31 December 2028: about (?:4[3-6]\d) hours/.test(time({ from: "2027-12-02", year: 2028 })), time({ from: "2027-12-02", year: 2028 }));
  check("hours no day can hold aren't counted", /at most 2 hours a day are planned, .*about 5[012]\d hours/.test(time({ hoursPerWeek: 20, daysPerWeek: 5, times: null, from: "2027-01-04", year: 2027 })), time({ hoursPerWeek: 20, daysPerWeek: 5, times: null, from: "2027-01-04", year: 2027 }));
  {
    const n4 = [need("Scales", 40), need("Songs", 20), need("Ear", 20), need("Stage", 20)];
    const g4 = { ...f, needs: n4 } as P.Frame;
    const r = P.readYear({ quarters: [aim(4)], months: [share([1, 100]), share([1, 90], [2, 10]), share([1, 80], [3, 10], [4, 10])].map((c, k) => aim(10 + k, c)) }, g4, periods, input);
    check("the heaviest need can't have nearly all the year either", !r.ok && /need 1 \(Scales\) takes 90%/.test(r.error), r);
    const heavy = P.readYear({ quarters: [aim(4)], months: [share([1, 100]), share([1, 90], [2, 10]), share([1, 80], [3, 10], [4, 10])].map((c, k) => aim(10 + k, c)) }, g4, periods, input, [], true);
    if (!heavy.ok) throw new Error(heavy.error);
    const mend = P.readPlan({ months: [], whole: [], changes: [{ what: "M10", ...aim(10, [], { title: "Start at the break" }) }] }, heavy.value, g4, periods, input);
    eq("a mended month isn't thrown away for a fault the plan came with", [mend.ok, mend.ok && mend.value.months[0].title], [true, "Start at the break"]);
    check("…and the second reader is told of that fault", P.REQUEST.plan({ input, frame: g4, months: [], steps: [] }, heavy.value, periods, 120).prompt.includes("To put right: need 1 (Scales)"));
  }
  {
    const wide = { ...f, needs: Array.from({ length: 12 }, (_, i) => need(`Thing ${i}`, 8)) } as P.Frame;
    const text = (had?: number[]) => P.REQUEST.year(input, wide, periods.slice(1), 120, { had }).prompt;
    eq("with two months left each may hold as many needs as it takes", [text().includes("1 to 6 of them"), text([1, 2, 3, 4]).includes("1 to 4 of them"), text([1, 2]).includes("Had hours in months gone by: 1. Thing 0, 2. Thing 1")], [true, true, true]);
  }
  eq("a figure quoted from the proof is found in it, and not inside another", [frame({ proof: "You run 10 km without stopping once.", asked: [{ mine: "run", shown: "10 km" }] }), /does not show/.test(frame({ proof: "You run 110 km without stopping once.", asked: [{ mine: "run far", shown: "10 km" }] }))], ["ok", true]);
  {
    const r = P.readFrame({ ...raw, needs, asked: [mine, { mine: "teach a class", shown: "" }], watch: ["Who hires you"] }, true);
    check("what I asked for and the proof leaves out is said to me", r.ok && r.value.status === "OK" && r.value.frame.changed.includes("The proof does not show: teach a class."), r);
  }
  {
    const r = P.readFrame({ ...raw, needs, asked: [mine, { mine: "paint backgrounds", shown: "you paint a whole street" }] }, true, true);
    check("…also when the second answer claims it does", r.ok && r.value.status === "OK" && r.value.frame.changed.includes("The proof does not show: paint backgrounds."), r);
    const exam = P.readFrame({ ...raw, needs, asked: [mine, { mine: "pass the exam in June", shown: "" }], watch: ["Who hires you"] }, true, false, "pass the exam on 12 June and then draw for a living");
    check("…and code's own sentence doesn't stand for the day I named", !exam.ok && /I named a day/.test(exam.error), exam);
  }
  {
    const g = { slot: 0, year: 2027, words: "w", reason: "", level: "", limits: "", hoursPerWeek: 7, days: [1, 2], answers: [], fromDay: null, createdAt: new Date("2027-11-30T01:00:00Z") } as never;
    eq("a draft framed in December has next year's hours, one framed in September what is left of this year", [inputOf(g, "2027-12-02"), inputOf(g, "2027-09-01")].map((i) => [i.from, i.year]), [["2028-01-01", 2028], ["2027-09-02", 2027]]);
    eq("the only day moved to another keeps its time, and no day ticked forgets nothing", [timesFor("6:3.5", []), timesFor("6:3.5", [7]), timesFor("1:1,6:3.5", [1, 3, 6]), timesFor("", [1])], ["6:3.5", "7:3.5", "1:1,3:1,6:3.5", ""]);
  }
  eq("two needs that differ in brackets are two; the last time one named twice is one", [frame({ needs: [...needs, need("Light (at night)", 5)] }), frame({ needs: [...needs, need("light", 5)] }, true)], ["ok", "ok"]);
  {
    const row = (no: number, d: unknown, full: unknown = null) => ({ no, draft: { ...aim(no), covers: d }, full: full ? { ...aim(no), bottleneck: "b", method: "m", parts: ["p"], measure: "", topics: [], spare: {}, covers: full, pushed: "the market stall" } : null });
    const rows = [row(10, share([5, 100]), share([5, 100])), row(11, share([2, 100])), row(12, share([1, 100]))] as never;
    eq("a month spent away trained nothing: what it had is owed, and what it moved is told", [trainedOf(f, rows, 11, () => false), trainedOf(f, rows, 11).owed], [{ had: [], moved: ["month 10: the market stall"], owed: [5] }, []]);
  }
  {
    const m = (kind: string, minutes: number, has: number, o: { last?: boolean; rehearse?: boolean } = {}) => { const r = P.readSteps({ steps: [{ because: "Your pieces stop at the colour there.", rightWhen: "All of them are on the page.", tip: "", title: "Make one page", do: "Draw the cup from three sides, each with one light from the left.", minutes }] }, { input, frame: { ...f, kind } as P.Frame, months: [], steps: [] }, { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [] }, aim: "a", daysToProof: 1, slots: [{ day: "Sat 2 Oct", minutes: has, part: "p", ...(kind === "BODY" ? { load: { amount: 14, unit: "km", effort: "LONG" } } : {}) }] as P.StepSlot[], rehearse: o.rehearse ?? false }, o.last); return r.ok ? r.value[0].minutes : r.error; };
    eq("a body's long session may take longer than its day; the last day before the proof may be short; the last try stands, cut to its day", [m("BODY", 95, 60), m("BUILD", 60, 210, { rehearse: true }), m("BUILD", 300, 210, { last: true }), m("BUILD", 20, 210, { last: true })], [95, 60, 210, 20]);
  }
  {
    const ask: P.StepsAsk = { month: { title: "", result: "", proof: "", figure: null, bottleneck: "b", method: "", measure: "", parts: [], covers: share([3, 60], [5, 40]) }, aim: "a", daysToProof: 3, slots: [{ day: "Sat 2 Oct", minutes: 210, part: "p" }], rehearse: false };
    const c0 = { input, frame: f, months: [], steps: [] };
    check("who writes the steps and who judges them know what the month's hours go to", [P.REQUEST.steps(c0, ask), P.REQUEST.check(c0, ask, [])].every((q) => q.prompt.includes("This month's hours go to: Colour 60%, Briefs 40%")));
  }
}

// ── The prompts that were written down ──
check("the prompts are the frozen ones: after a change, take the exam again (year-goal-exam.ts), write down how it went (year-goals-plan-2027-01-02.md, Results) and the new hash", readFileSync(FROZEN, "utf8").trim() === promptHash());

console.log(`year-goal-check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
