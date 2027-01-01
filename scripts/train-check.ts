/**
 * Pure checks for Train › Body weight (src/components/train): the copy
 * (neutral words, the trend first, 'calibrating', no invented dates, no
 * praise and no shame), the card rendered for fixture views (empty,
 * calibrating, on track, away, reached, pounds, stale) with fake actions, the
 * progress bar's attributes, the chart's name and its hidden table, the goal
 * sheet's start sentence and what its Save sends (a re-read figure is not a
 * new target, a passed by-date is not prefilled), the 12 px floor, 40/44 px targets and 16 px inputs
 * in train.css, no motion, nothing paid, and no class named like a Tailwind
 * utility. No DB, no browser, no server.
 *
 * Run: npx tsx scripts/train-check.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "tailwindcss";
import { KG_PER_LB, MIN_READINGS_FOR_RATE, type WeightView } from "../src/lib/weight";
import {
  FAR_COPY,
  MINUS,
  byDatePassedNote,
  byDatePrefill,
  calibratingSentence,
  changeSentence,
  dayLabel,
  figure,
  goalSaveInput,
  latestLine,
  logLabel,
  parseFigure,
  progressPercent,
  progressText,
  projectionSentence,
  rateSentence,
  recentReadings,
  shortDay,
  startSentence,
  weightChartGeometry,
} from "../src/components/train/weight-copy";
import { FIXTURE_TODAY, WEIGHT_FIXTURES, type WeightFixtureName } from "../src/components/train/fixtures";
import { EMPTY_COPY, WeightCard } from "../src/components/train/WeightCard";
import { useLastGood } from "../src/components/train/last-good";
import { GoalFields } from "../src/components/train/GoalForm";
import { WeightForm } from "../src/components/train/WeightForm";
import { elementOf, elementWhere, mountHooks, onDevice } from "./_hooks";
import { addDays } from "../src/lib/life-day";
import { wasReplaced, type WeightActions } from "../src/components/train/types";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const T = FIXTURE_TODAY;
let goalPassedHtml = "";
const calib = { kind: "calibrating", readings: 3, need: MIN_READINGS_FOR_RATE } as const;

// ── copy: neutral words, in the user's unit ─────────────────────────────────
eq("copy: down 0.4 kg in 7 days", changeSentence(-0.4, "kg"), "down 0.4 kg in 7 days");
eq("copy: up 0.2 kg in 7 days", changeSentence(0.2, "kg"), "up 0.2 kg in 7 days");
eq("copy: a change under 0.05 reads steady", changeSentence(0.03, "kg"), "steady over 7 days");
eq("copy: the change in lb (−1 kg → down 2.2 lb)", changeSentence(-1, "lb"), "down 2.2 lb in 7 days");
eq("copy: no change, no sentence", changeSentence(null, "kg"), null);
eq("copy: the weekly rate with a true minus, two decimals", rateSentence({ kind: "rate", kgPerWeek: -0.35 }, "kg"), `${MINUS}0.35 kg a week`);
eq("copy: a gain is signed +", rateSentence({ kind: "rate", kgPerWeek: 0.2 }, "kg"), "+0.20 kg a week");
eq("copy: a rate under FLAT reads steady", rateSentence({ kind: "rate", kgPerWeek: 0.01 }, "kg"), "steady (under 0.05 kg a week)");
eq("copy: no rate while calibrating", rateSentence(calib, "kg"), null);
eq("copy: calibrating says how many of how many", calibratingSentence(calib), "A pace needs 5 weigh-ins in the last 4 weeks. You have 3.");
eq("copy: shortDay", [shortDay("2026-12-12", T), shortDay("2027-01-03", T)], ["12 Dec", "3 Jan 2027"]);
eq("copy: dayLabel", [dayLabel(T, T), dayLabel("2026-09-30", T), dayLabel("2026-09-28", T), dayLabel("2026-08-12", T)], ["Today", "Yesterday", "Mon 28 Sep", "12 Aug"]);
eq("copy: figure in lb", figure(72.4, "lb"), (72.4 / KG_PER_LB).toFixed(1));

// ── projection: never invents a date ───────────────────────────────────────
const proj = (p: WeightView["projection"], targetDay: string | null = "2026-12-31", rate: WeightView["rate"] = { kind: "rate", kgPerWeek: -0.35 }) => projectionSentence(p, rate, targetDay, T);
eq("projection: a date on track", proj({ kind: "date", day: "2026-12-12", weeks: 10, onTrackForTargetDay: true }), "At this pace: about 12 Dec (on track for 31 Dec)");
eq("projection: a date later than the by-date, said plainly", proj({ kind: "date", day: "2027-02-01", weeks: 18, onTrackForTargetDay: false }), "At this pace: about 1 Feb 2027 (later than 31 Dec)");
eq("projection: a date without a by-date", proj({ kind: "date", day: "2026-12-12", weeks: 10, onTrackForTargetDay: null }, null), "At this pace: about 12 Dec");
eq("projection: calibrating", proj({ kind: "none", why: "calibrating" }, null, calib), "A pace needs 5 weigh-ins in the last 4 weeks. You have 3.");
eq("projection: flat", proj({ kind: "none", why: "flat" }), "The trend is flat");
eq("projection: more than 104 weeks out says so, not 'flat'", proj({ kind: "none", why: "far" }), "More than two years away at this pace");
check("projection: the far copy is the exported one", FAR_COPY === "More than two years away at this pace");
eq("projection: away", proj({ kind: "none", why: "away" }), "The trend is moving away from the target");
eq("projection: reached", proj({ kind: "none", why: "reached" }), "Target reached");
eq("projection: no target, no sentence", proj({ kind: "none", why: "no-target" }), null);

// ── input: the figure typed in the unit ────────────────────────────────────
{
  const a = parseFigure("72,4", "kg");
  check("parse: a decimal comma is accepted", a.ok && a.kg === 72.4 && a.value === 72.4, JSON.stringify(a));
  const b = parseFigure("160", "lb");
  check("parse: lb converts to kg (160 lb → 72.57 kg)", b.ok && b.kg === 72.57, JSON.stringify(b));
  const c = parseFigure("724", "kg");
  check("parse: a typo out of range is refused with the range", !c.ok && /20 and 400 kg/.test(c.error), JSON.stringify(c));
  const d = parseFigure("72.4kg", "kg");
  check("parse: letters are refused", !d.ok);
  check("parse: empty is refused", !parseFigure("  ", "kg").ok);
  const e = parseFigure("10", "lb");
  check("parse: the lb range is said in lb", !e.ok && /45 and 881 lb/.test(e.error), JSON.stringify(e));
}
// One word on a form with one field; the day is named when it is not a first weigh-in for today.
eq("log label: Save / Update today / Save for yesterday / Update yesterday", [logLabel(false, false, false), logLabel(true, false, false), logLabel(true, true, false), logLabel(false, true, true)], [
  "Save",
  "Update today",
  "Save for yesterday",
  "Update yesterday",
]);
check("actions: replaced is read only when it is true", wasReplaced({ replaced: true }) && !wasReplaced({ replaced: "yes" }) && !wasReplaced(null) && !wasReplaced(undefined));

// ── progress and the goal's start ──────────────────────────────────────────
eq("progress: clamped and rounded", [progressPercent(0.404), progressPercent(1.3), progressPercent(-0.2), progressPercent(null)], [40, 100, 0, null]);
eq("progress: spoken from start to target", progressText(WEIGHT_FIXTURES.onTrack.view), "40% of the way from 75.2 kg to 70.0 kg");
{
  const base = WEIGHT_FIXTURES.onTrack.view;
  const noGoal: WeightView = { ...base, trendKg: 72.4, goal: { unit: "kg", targetKg: null, targetDay: null, startKg: null, startDay: null } };
  eq("goal: a new target is measured from today's trend", startSentence(noGoal, true), "Progress is measured from today's trend, 72.4 kg.");
  eq("goal: an unchanged target keeps its start", startSentence(base, false), "Progress stays measured from 75.2 kg (20 Aug).");
  eq("goal: no weigh-ins yet", startSentence(WEIGHT_FIXTURES.empty.view, true), "Progress is measured from your first weigh-in.");
  eq("goal: the start in lb", startSentence({ ...noGoal, unit: "lb", goal: { ...noGoal.goal, unit: "lb" } }, true), `Progress is measured from today's trend, ${(72.4 / KG_PER_LB).toFixed(1)} lb.`);
}

// ── the goal sheet's Save: what it sends ───────────────────────────────────
{
  const base = WEIGHT_FIXTURES.onTrack.view;
  const lbGoal: WeightView = { ...base, unit: "lb", goal: { ...base.goal, unit: "lb", targetKg: 70 } };
  const save = (view: WeightView, text: string, date: string, dateEdited = false) => goalSaveInput({ text, date, dateEdited, view, today: T });
  eq("goal save: 70 kg prefilled as '154.3' lb, only the by-date edited: no targetKg, the start stays", save(lbGoal, figure(70, "lb"), "2027-01-31", true), {
    ok: true,
    input: { unit: "lb", targetDay: "2027-01-31" },
    value: 154.3,
  });
  const kg25: WeightView = { ...base, goal: { ...base.goal, targetKg: 70.25 } };
  eq("goal save: 70.25 kg prefilled as '70.3', saved untouched: no targetKg", save(kg25, figure(70.25, "kg"), "2026-12-31"), { ok: true, input: { unit: "kg", targetDay: "2026-12-31" }, value: 70.3 });
  eq("goal save: '70' is the prefilled '70.0' (compared in the unit)", save(base, "70", "2026-12-31"), { ok: true, input: { unit: "kg", targetDay: "2026-12-31" }, value: 70 });
  eq("goal save: a changed figure sends the target in kg", save(base, "68,5", "2026-12-31"), { ok: true, input: { unit: "kg", targetKg: 68.5, targetDay: "2026-12-31" }, value: 68.5 });
  const lbNew = save(lbGoal, "150", "");
  check("goal save: a changed lb figure converts (150 lb → 68.04 kg)", lbNew.ok && lbNew.input.targetKg === 68.04, JSON.stringify(lbNew));
  const none: WeightView = { ...base, goal: { unit: "kg", targetKg: null, targetDay: null, startKg: null, startDay: null } };
  eq("goal save: a first target is always sent", save(none, "72", ""), { ok: true, input: { unit: "kg", targetKg: 72, targetDay: null }, value: 72 });
  check("goal save: a by-date today or earlier is refused", !save(base, "70", T, true).ok && !save(base, "70", "2026-09-01", true).ok);

  const passed: WeightView = { ...base, goal: { ...base.goal, targetDay: "2026-08-31" } };
  eq("by-date: a passed one is not prefilled; a future one is", [byDatePrefill("2026-08-31", T), byDatePrefill(T, T), byDatePrefill("2026-12-31", T)], ["", "", "2026-12-31"]);
  eq("by-date: the passed note names the day", byDatePassedNote("2026-08-31", T), "The by-date 31 Aug has passed. Pick a new one, or save to keep it.");
  eq("by-date: no note for a future by-date or none", [byDatePassedNote("2026-12-31", T), byDatePassedNote(null, T)], [null, null]);
  eq("goal save: a passed by-date left alone is not sent (no 'Pick a date after today' wall)", save(passed, "68", ""), { ok: true, input: { unit: "kg", targetKg: 68 }, value: 68 });
  eq("goal save: a passed by-date replaced by a new one is sent", save(passed, "70", "2026-11-30", true), { ok: true, input: { unit: "kg", targetDay: "2026-11-30" }, value: 70 });
  eq("goal save: a passed by-date cleared on purpose is sent as null", save(passed, "70", "", true), { ok: true, input: { unit: "kg", targetDay: null }, value: 70 });
  const g = renderToStaticMarkup(createElement(GoalFields, { view: passed, today: T, actions: { logWeight: async () => ({ ok: true as const }), deleteWeight: async () => ({ ok: true as const }), setWeightGoal: async () => ({ ok: true as const }) }, onDone: () => {} }));
  check("goal sheet: a passed by-date shows empty, with the note tied to the field", /type="date" min="2026-10-02" aria-describedby="([^"]+)-p" value=""\/><p id="\1-p"/.test(g) && g.includes(">The by-date 31 Aug has passed. "), g);
  const src = read("src/components/train/GoalForm.tsx");
  check("goal sheet: Save sends goalSaveInput's input, never a bare targetKg", /goalSaveInput\(\{ text, date, dateEdited, view, today \}\)/.test(src) && /setWeightGoal\(s\.input, REFRESH\)/.test(src) && !/targetKg: p\.kg/.test(src));
  check("goal sheet: the by-date is prefilled only while it is after today", /useState<string>\(byDatePrefill\(view\.goal\.targetDay, today\)\)/.test(src));
  goalPassedHtml = g;
}

// ── chart geometry ──────────────────────────────────────────────────────────
{
  check("chart: nothing to draw without weigh-ins", weightChartGeometry([], "kg", null) === null);
  const g = weightChartGeometry(WEIGHT_FIXTURES.calibrating.view.series, "kg", 70);
  check("chart: three weigh-ins span at least 14 days, not the whole width at once", g != null && g.days >= 14 && g.dots.length === 3, JSON.stringify(g && { days: g.days, dots: g.dots.length }));
  check("chart: the target line sits inside the plot", g != null && g.target != null && g.target.y >= 10 && g.target.y <= 140);
  const full = weightChartGeometry(WEIGHT_FIXTURES.onTrack.view.series, "kg", 70)!;
  check("chart: dots and the trend stay inside the viewBox", full.dots.every((d) => d.x >= 0 && d.x <= 320 && d.y >= 0 && d.y <= 150));
  check("chart: the summary names the unit, the count, the trend and the target", /in kg: \d+ weigh-ins, trend [\d.]+ to [\d.]+, target 70\.0/.test(full.summary), full.summary);
  eq("history: the last 14 weigh-ins, newest first", recentReadings(WEIGHT_FIXTURES.onTrack.view.series).length, 14);
  const r = recentReadings(WEIGHT_FIXTURES.onTrack.view.series);
  check("history: newest first", r[0].day > r[13].day);
}

// ── the card, rendered for each fixture ────────────────────────────────────
const calls: string[] = [];
const FAKE: WeightActions = {
  logWeight: async (i) => {
    calls.push(`log ${i.value}`);
    return { ok: true, value: { replaced: false } };
  },
  deleteWeight: async (d) => {
    calls.push(`del ${d}`);
    return { ok: true };
  },
  setWeightGoal: async () => {
    calls.push("goal");
    return { ok: true };
  },
};
const decode = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const html: Record<WeightFixtureName, string> = {} as Record<WeightFixtureName, string>;
for (const k of Object.keys(WEIGHT_FIXTURES) as WeightFixtureName[]) {
  html[k] = renderToStaticMarkup(createElement(WeightCard, { view: WEIGHT_FIXTURES[k].view, today: T, actions: FAKE }));
}
const text = (k: WeightFixtureName) => textOf(html[k]);
{
  // A read that failed is never "nothing logged".
  const h = renderToStaticMarkup(createElement(WeightCard, { view: { ...WEIGHT_FIXTURES.empty.view, failed: true }, today: T, actions: FAKE }));
  const said = textOf(h);
  check(
    "failed: the card says the weigh-ins couldn't load and are kept, never 'No weigh-ins yet', with no form (its unit isn't known), no target and no history",
    said.includes("Couldn't load your weigh-ins. What you logged is kept.") && !said.includes(EMPTY_COPY) && !/<form|<input|Set a target|wt-hist/.test(h),
    said
  );
  // A card on screen keeps its last read over a failed one: the hook, drawn once with each view in turn.
  type V = { n: number; failed?: boolean };
  const Turns = ({ views }: { views: V[] }) => {
    const [i, setI] = useState(0);
    const shown = useLastGood<V>(views[i]);
    if (i < views.length - 1) setI(i + 1);
    return createElement("b", null, String(shown.n));
  };
  const lastOf = (...views: V[]) => renderToStaticMarkup(createElement(Turns, { views })).replace(/<[^>]+>/g, "");
  eq("a failed read keeps what loaded before it; the next good one takes over; with none loaded it is the failed view", [lastOf({ n: 1 }, { n: 2, failed: true }), lastOf({ n: 1 }, { n: 2, failed: true }, { n: 3 }), lastOf({ n: 1 }, { n: 3 }), lastOf({ n: 2, failed: true })].join(), "1,3,3,2");
  const src = read("src/components/train/WeightCard.tsx");
  check("the weight card draws that last read (today's weigh-in looked up for the day it is now), and says it may be out of date", /const good = useLastGood\(given\);/.test(src) && /loggedToday: good\.series\.some\(\(p\) => p\.day === today && p\.kg != null\)/.test(src) && /\{given\.failed && <LoadFailed what="weigh-ins" behind retry=\{watchDay\} \/>\}/.test(src));
}
const attrs = (h: string, re: RegExp) => [...h.matchAll(re)].map((m) => m[1]);

{
  const k = "empty";
  check("empty: one line that says what one weigh-in starts", text(k).includes(EMPTY_COPY) && EMPTY_COPY === "Log your weight once to start the line.", text(k));
  check("empty: no chart, no progress bar, no history", !/role="img"/.test(html[k]) && !/role="progressbar"/.test(html[k]) && !/wt-list/.test(html[k]));
  check("empty: the field and Save, and nothing else to do yet (a target comes with the first weigh-in)", !/Set a target/.test(html[k]) && />Save<\/button>/.test(html[k]));
  check("empty: no trend number is invented", !/t-numeral-l/.test(html[k]));
}
{
  const k = "calibrating";
  check("calibrating: leads with the last weigh-in in one line, the trend after it", /<p class="wt-last t-num">Yesterday 72\.6 kg · trend [\d.]+<\/p>/.test(html[k]));
  check("calibrating: the latest weigh-in and its day ('Yesterday 72.6 · trend …')", /Yesterday 72\.6 kg · trend [\d.]+/.test(text(k)), text(k));
  check("calibrating: says calibrating, never a date", text(k).includes("A pace needs 5 weigh-ins in the last 4 weeks. You have 3.") && !text(k).includes("At this pace"));
  check("calibrating: no weekly rate while calibrating", !/a week/.test(text(k)));
  check("calibrating: 'Save' (nothing logged today)", />Save<\/button>/.test(html[k]) && !text(k).includes("Update today"));
  eq("calibrating: the hidden table has the 3 weigh-ins", (html[k].match(/<tr><th scope="row">/g) ?? []).length, 3);
}
{
  const k = "onTrack";
  const h = html[k];
  check("on track: the target and its by-date", /Target <b class="t-num">70\.0 kg<\/b> by 31 Dec/.test(h), text(k));
  check("on track: the projection sentence", text(k).includes("At this pace: about 12 Dec (on track for 31 Dec)"));
  check("on track: the weekly rate", text(k).includes(`Weekly rate: ${MINUS}0.35 kg a week`));
  const bar = /<div class="meter wt-progress"([^>]*)>/.exec(h)?.[1] ?? "";
  check("on track: role=progressbar with min, max, now and a spoken value", /role="progressbar"/.test(bar) && /aria-valuemin="0"/.test(bar) && /aria-valuemax="100"/.test(bar) && /aria-valuenow="40"/.test(bar) && /aria-valuetext="40% of the way from 75.2 kg to 70.0 kg"/.test(bar) && /aria-label="Progress to target"/.test(bar), bar);
  check("on track: the change over 7 days in words", /(down|up) [\d.]+ kg in 7 days|steady over 7 days/.test(text(k)));
  check("on track: 'Update today' once today has a weigh-in", text(k).includes("Update today"));
  const label = /<svg viewBox="0 0 320 150" role="img" aria-label="([^"]+)"/.exec(h)?.[1] ?? "";
  check("chart: role=img with a summary name", /^Weight since .+ in kg: \d+ weigh-ins, trend [\d.]+ to [\d.]+, target 70\.0\./.test(decode(label)), label);
  check("chart: a visually hidden table of the last 14", /<table class="sr-only"><caption>Last 14 weigh-ins, in kg<\/caption>/.test(h) && (h.match(/<tr><th scope="row">/g) ?? []).length === 14);
  check("chart: weigh-ins are dots, the trend a solid line, the target dashed (shape, not hue)", /<circle [^>]*r="2.4"/.test(h) && /<polyline [^>]*stroke="var\(--ink-0\)"/.test(h) && /<line [^>]*stroke-dasharray="6 5"/.test(h));
  check("chart: a legend names dot, line and dashes", /Weigh-in/.test(text(k)) && /Trend/.test(text(k)) && /Target/.test(text(k)));
  check("chart: no SVG text (its labels are 12 px HTML)", !/<text[\s>]/.test(h));
  check("chart: nothing animates (reduced motion has nothing to stop)", !/<animate|class="[^"]*\b(fx-|sweep|stamp)/.test(h));
  {
    const n = WEIGHT_FIXTURES.onTrack.view.series.filter((p) => p.kg != null).length;
    check(`history: every weigh-in the page holds (${n}), folded under 'All weigh-ins', each with its Delete`, n > 14 && /<details class="wt-ex-more wt-all"><summary[^>]*>All weigh-ins<\/summary>/.test(h) && (h.match(/class="wt-del"/g) ?? []).length === n && (h.match(/<li class="wt-item">/g) ?? []).length === n);
  }
  check("history: Delete names the weigh-in it deletes", /aria-label="Delete the weigh-in for Today, [\d.]+ kg"/.test(h));
}
{
  const k = "away";
  check("away: the trend is moving away", text(k).includes("The trend is moving away from the target") && !text(k).includes("At this pace"));
  check("away: the rate is signed +", text(k).includes("Weekly rate: +0.20 kg a week"));
  check("away: no by-date when none was set", /Target <b class="t-num">70\.0 kg<\/b><\/p>/.test(html[k]));
  check("away: the bar reads 0, not negative", /aria-valuenow="0"/.test(html[k]));
}
{
  const k = "reached";
  check("reached: 'Target reached', said once and plainly", (text(k).match(/Target reached/g) ?? []).length === 1);
  check("reached: the bar is full", /aria-valuenow="100"/.test(html[k]));
}
{
  const k = "lb";
  const v = WEIGHT_FIXTURES.lb.view;
  check("lb: the trend in pounds", html[k].includes(` lb · trend ${figure(v.trendKg!, "lb")}</p>`));
  check("lb: the rate in pounds", text(k).includes(`Weekly rate: ${MINUS}${(1.3 / KG_PER_LB).toFixed(2)} lb a week`));
  check("lb: the unit button says lb and offers kg", /aria-label="Unit: lb. Switch to kg"[^>]*>lb</.test(html[k]));
  check("lb: the fast-loss note is shown as given", text(k).includes(v.fastLossNote!));
  check("lb: no target, no bar, no dashed line, a quiet 'Set a target'", !/role="progressbar"/.test(html[k]) && !/stroke-dasharray="6 5"/.test(html[k]) && text(k).includes("Set a target"));
  check("lb: the history and table in pounds", /<caption>Last 14 weigh-ins, in lb<\/caption>/.test(html[k]));
  check("lb: latest line in pounds", text(k).includes(latestLine(v, T)!));
}
{
  const k = "stale";
  const v = WEIGHT_FIXTURES.stale.view;
  check("stale: the view is stale with no 7-day change", v.stale && v.change7Kg === null);
  eq("stale: the latest line leads with the last weigh-in and names no trend", latestLine(v, T), "Last weigh-in 2 Aug · 79.5 kg");
  check("stale: the card leads with 'Last weigh-in 2 Aug'", text(k).trimStart().startsWith("Weight Last weigh-in 2 Aug · 79.5 kg"), text(k).slice(0, 80));
  check("stale: no trend figure is shown as today's", !/t-numeral-l/.test(html[k]) && !/· trend /.test(text(k)));
  check("stale: no 'steady over 7 days' or 'in 7 days'", !/over 7 days|in 7 days/.test(text(k)), text(k));
  check("stale: calibrating, no date (no weigh-ins in the last 4 weeks)", text(k).includes("A pace needs 5 weigh-ins in the last 4 weeks. You have 0.") && !text(k).includes("At this pace"));
  eq("stale: a fresh view's line is unchanged", latestLine({ ...v, stale: false }, T), `2 Aug ${figure(v.latest!.kg, "kg")} kg · trend ${figure(v.trendKg!, "kg")}`);
}
{
  // Short history: three weigh-ins over four days are not a week's change.
  const k = "calibrating";
  check("short history: no 7-day change on the card", WEIGHT_FIXTURES.calibrating.view.change7Kg === null && !/over 7 days|in 7 days/.test(text(k)), text(k));
  check("short history: still leads with the trend (a weigh-in yesterday is recent)", / · trend [\d.]+<\/p>/.test(html[k]) && !WEIGHT_FIXTURES.calibrating.view.stale);
}
{
  // The log form, on every state.
  for (const k of Object.keys(html) as WeightFixtureName[]) {
    const input = /<input id="[^"]+" class="wt-input t-num"([^>]*)>/.exec(html[k])?.[1] ?? "";
    if (!(/inputMode="decimal"/i.test(input) && /type="text"/.test(input))) check(`form (${k}): the figure input is decimal`, false, input);
  }
  check("form: one decimal input on every state", Object.values(html).every((h) => /class="wt-input t-num"[^>]*inputMode="decimal"/i.test(h)));
  check("form: the label names the field", Object.values(html).every((h) => /<label id="[^"]+" for="[^"]+" class="wt-label">Today&#x27;s weight<\/label>/.test(h)));
  check("form: a 'Yesterday' toggle (aria-pressed)", Object.values(html).every((h) => /<button type="button" class="chip btn-chip" aria-pressed="false">Yesterday<\/button>/.test(h)));
  check("form: the log button is a 44 px primary submit", Object.values(html).every((h) => /<button type="submit" class="btn btn-primary wt-log">/.test(h)));
}
{
  // The goal sheet's body.
  const g = renderToStaticMarkup(createElement(GoalFields, { view: WEIGHT_FIXTURES.onTrack.view, today: T, actions: FAKE, onDone: () => {} }));
  const gt = textOf(g);
  check("goal: the target is prefilled in the unit", /value="70.0"/.test(g));
  check("goal: an optional by-date (date input, after today)", /type="date" min="2026-10-02" value="2026-12-31"/.test(g) && gt.includes("By (optional)"));
  check("goal: says what progress is measured from", gt.includes("Progress stays measured from 75.2 kg (20 Aug)."), gt);
  check("goal: Save and Clear target", /type="submit" class="btn btn-primary">Save</.test(g) && gt.includes("Clear target"));
  const fresh = renderToStaticMarkup(createElement(GoalFields, { view: WEIGHT_FIXTURES.lb.view, today: T, actions: FAKE, onDone: () => {} }));
  check("goal: a new target names today's trend, and offers no Clear", textOf(fresh).includes(`Progress is measured from today's trend, ${figure(WEIGHT_FIXTURES.lb.view.trendKg!, "lb")} lb.`) && !textOf(fresh).includes("Clear target"));
  html.empty += g + fresh + goalPassedHtml; // the goal sheet's words go through the honesty sweep below too
}

// ── honesty: no praise, no shame, nothing paid ─────────────────────────────
{
  const PRAISE = /\b(great|good job|well done|amazing|awesome|congrat\w*|proud|nice work|keep it up|crushing|fantastic|excellent|bravo|nailed|you did it|on fire)\b/i;
  const SHAME = /\b(bad|lazy|failed|failure|cheat\w*|guilt\w*|ashamed|disappoint\w*|should have|overweight|obese)\b/i;
  const PAID = /\b(XP|MP|pts|streak|reward|earned|bonus)\b/;
  for (const k of Object.keys(html) as WeightFixtureName[]) {
    const t = text(k);
    check(`honest (${k}): no praise words`, !PRAISE.test(t), PRAISE.exec(t)?.[0]);
    check(`honest (${k}): no shaming words`, !SHAME.test(t), SHAME.exec(t)?.[0]);
    check(`honest (${k}): nothing paid (no XP, MP, streak)`, !PAID.test(t), PAID.exec(t)?.[0]);
    check(`honest (${k}): no exclamation marks`, !t.includes("!"));
  }
  const src = readdirSync(join(ROOT, "src/components/train")).filter((f) => /\.tsx?$/.test(f)).map((f) => read(`src/components/train/${f}`)).join("\n");
  check("honest: the card marks the paid XP (T0) and presents only server-returned Seals", trainMoments().ok, trainMoments().why);
  check("honest: the card may import @/lib/celebrate and momentum.ts display helpers only (no xp, streak, life-grade, life-economy, rewards, mastery, tasks, a roll or a server value)", trainImports(src).ok, trainImports(src).why);
  check("honest: --owed (debt) never colours a weight", !/--owed/.test(read("src/components/train/train.css")) && !/--owed/.test(src));
}

// ── train.css: layer order, 12 px floor, targets, 16 px inputs, no motion ──
const CSS_RAW = read("src/components/train/train.css");
const CSS = CSS_RAW.replace(/\/\*[\s\S]*?\*\//g, "");
{
  check("css: train.css starts with the layer order", CSS_RAW.split(/\r?\n/)[0].trim() === "@layer theme, base, components, art, effects, utilities;");
  check("css: everything sits in @layer components", /@layer components\s*\{/.test(CSS));
  const sizes = [
    ...[...CSS.matchAll(/font-size\s*:\s*([\d.]+)(px|rem)/g)].map((m) => Number(m[1]) * (m[2] === "rem" ? 16 : 1)),
    ...[...CSS.matchAll(/font\s*:\s*(?:[\w-]+\s+)*?([\d.]+)px/g)].map((m) => Number(m[1])),
  ];
  check(`css: every font size is 12 px or more (${sizes.length} sizes)`, sizes.length > 0 && sizes.every((s) => s >= 12), sizes.join(", "));
  const rule = (sel: string) => new RegExp(`(?:^|\\}|\\s)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(CSS)?.[1] ?? "";
  const px = (body: string, prop: string) => Number(new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([\\d.]+)px`).exec(body)?.[1] ?? 0);
  const fontPx = (body: string) => Number(/font\s*:\s*(?:[\w-]+\s+)*?([\d.]+)px/.exec(body)?.[1] ?? /font-size\s*:\s*([\d.]+)px/.exec(body)?.[1] ?? 0);
  check("css: Delete is a 40 px target", px(rule(".wt-del"), "min-height") >= 40 && px(rule(".wt-del"), "min-width") >= 40);
  check("css: the unit switch is at least 44 px", /\.wt-unit-btn \{\s*flex: none; min-width: 56px; min-height: 48px;/.test(CSS));
  check("css: 'Log weight' is 44 px", px(rule(".wt-log"), "min-height") >= 44);
  check("css: the target's Change and the sheet's buttons are 44 px", px(rule(".wt-target-h .btn"), "min-height") >= 44 && px(rule(".wt-goal-actions .btn"), "min-height") >= 44);
  check("css: inputs are 44 px tall and 16 px at every width (phones included)", px(rule(".wt-input"), "min-height") >= 44 && fontPx(rule(".wt-input")) >= 16, rule(".wt-input"));
  check("css: history rows hold a 40 px target", px(rule(".wt-item"), "min-height") >= 40);
  check("css: no transition, animation, keyframes or !important (nothing moves)", !/transition|animation|@keyframes|!important/.test(CSS));
  check("css: focus is visible on every own control", [".wt-input:focus-visible", ".wt-unit-btn:focus-visible", ".wt-del:focus-visible"].every((s) => /outline:\s*2px/.test(rule(s))));
}

// ── the page and the routes ────────────────────────────────────────────────
{
  const page = read("src/app/train/page.tsx");
  check("page: imports train.css", /import "@\/components\/train\/train\.css"/.test(page));
  check("page: reads loadWeightView for the current user", /loadWeightView\(userId, now\)/.test(page) && /getCurrentUserId\(\)/.test(page));
  check("page: passes the three server actions", /actions=\{\{ logWeight, deleteWeight, setWeightGoal \}\}/.test(page) && /from "@\/app\/actions\/weight"/.test(page));
  // The three sections: Body › This week is the health log, weight then this week's walks (the Exercise card's own
  // totals, from loadExerciseView), with "Log a walk" to Body › Exercise; the words-only placeholder is gone.
  check(
    // Exercise leads: it is what most visits are for, and its week is a line, never a table of zeros.
    "page: exercise first (last entry, the week, one 'Log exercise' to /train/exercise), then the weight with its own form; no placeholder",
    page.indexOf("<SessionWeekSummary") > 0 &&
      page.indexOf("<SessionWeekSummary") < page.indexOf("<WeightCard") &&
      /const \[view, done\] = await Promise\.all\(\[loadWeightView\(userId, now\), loadExerciseView\(userId, now\)\]\);/.test(page) &&
      /<Button variant="primary" className="wt-log" href="\/train\/exercise" icon="train">\s*Log exercise\s*<\/Button>/.test(page) &&
      !/health sync|What will be here|coming with|wt-ex-week/.test(page)
  );
  {
    const one = WEIGHT_FIXTURES.calibrating.view;
    const last = one.series.filter((p) => p.kg != null).slice(-1)[0];
    const first = renderToStaticMarkup(createElement(WeightCard, { view: { ...one, series: [last], latest: { ...one.latest!, day: last.day, kg: last.kg as number } }, today: T, actions: FAKE }));
    check("the chart starts with the second weigh-in: with one there is its line, no trend and no chart", !/<svg viewBox="0 0 320 150"/.test(first) && !/trend/.test(textOf(first)) && /<svg viewBox="0 0 320 150"/.test(html.calibrating), textOf(first));
  }
  check("page: never statically cached (the life day turns at 04:00)", /export const dynamic = "force-dynamic"/.test(page));
  const audit = read("scripts/ui-audit.mjs");
  check("audit: /train and /dev/style/train are audited", /"\/train"/.test(audit) && /"\/dev\/style\/train"/.test(audit));
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("package: train-check runs in ui:check", /tsx scripts\/train-check\.ts/.test(pkg.scripts["ui:suite"]));
  check("package: weight-check and weight-capture-check run in life:check", /scripts\/weight-check\.ts/.test(pkg.scripts["life:suite"]) && /scripts\/weight-capture-check\.ts/.test(pkg.scripts["life:suite"]));
}

// ── :313 / :314 (momentum.md §G.3): what a train card may say about pay ─────

function stripCode(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/**
 * The T0 mark is the server's paid XP and nothing else; the only queued moments are the action's own celebrations,
 * T2/T3 only; before launch (no pay in the answer) the card says only what was saved. No train card chimes
 * or celebrates, and none but ExerciseCard marks or enqueues.
 */
function trainMoments(): { ok: boolean; why: string } {
  const why: string[] = [];
  for (const f of readdirSync(join(ROOT, "src/components/train")).filter((n) => /\.tsx?$/.test(n))) {
    const code = stripCode(read(`src/components/train/${f}`));
    if (/\b(chime|celebrate)\(/.test(code)) why.push(`${f} chimes or celebrates`);
    const marks = code.match(/\bmark\(/g)?.length ?? 0;
    const enqueues = code.match(/\benqueue\(/g)?.length ?? 0;
    if (f !== "ExerciseCard.tsx") {
      if (marks || enqueues) why.push(`${f} marks or enqueues`);
      continue;
    }
    // The walk's mark, and markPay's for every other kind and a finished lift: each the server's paid XP.
    if (marks !== 2 || !/if \(pay\?\.kind === "PAID" && pay\.xp > 0\) void mark\(\{[^\n]*amount: \{ kind: "xp", value: pay\.xp \}/.test(code) || !/if \(pay\.kind === "PAID" && pay\.xp > 0\) \{\s*void mark\(\{[\s\S]*?amount: \{ kind: "xp", value: pay\.xp \}/.test(code)) why.push("one of ExerciseCard's two marks is not the server's paid XP");
    if (enqueues !== 2 || (code.match(/for \(const ev of res\.value\.celebrations \?\? \[\]\) if \(ev\.tier >= 2\) enqueue\(ev\);/g)?.length ?? 0) !== 2 || !/for \(const ev of res\.value\.celebrations \?\? \[\]\) if \(ev\.tier >= 2\) enqueue\(ev\);/.test(code)) why.push("ExerciseCard enqueues something other than the action's T2/T3 celebrations");
    if (!/const pay = res\.value\.pay;/.test(code) || !/const line = sessionSavedLineOf\(asSessionView\(res\.value\)\);\s*if \(!pay\) \{\s*announce\(line\);\s*return \{ ok: true, line \};/.test(code)) {
      why.push("ExerciseCard: without the server's pay it no longer says exactly the record's line");
    }
  }
  return { ok: why.length === 0, why: why.join("; ") };
}

/** Imports: no economy, ledger or server value; from celebrate only announce, mark and enqueue; from momentum.ts only display helpers. */
function trainImports(src: string): { ok: boolean; why: string } {
  const why: string[] = [];
  const banned = /@\/lib\/(xp|streak|life-grade|life-economy|rewards|celebrations|mastery|tasks|today-board|momentum-roll|momentum-server)\b/.exec(src);
  if (banned) why.push(`imports ${banned[0]}`);
  for (const m of src.matchAll(/import \{([^}]*)\} from "@\/lib\/celebrate"/g)) {
    const extra = m[1].split(",").map((s) => s.trim()).filter((n) => n && !["announce", "mark", "enqueue"].includes(n));
    if (extra.length) why.push(`from celebrate: ${extra.join(", ")}`);
  }
  if (/import \{[^}]*\} from "@\/lib\/[\w-]*-server"/.test(src)) why.push("a server module imported as a value (types only)");
  for (const m of src.matchAll(/import (?:type )?\{([^}]*)\} from "@\/lib\/momentum"/g)) {
    const gate = m[1].split(",").map((s) => s.trim()).filter((n) => /^(momentumLive|momentumLaunchDay|lifeMpModel\w*|walkSessionRaw|sessionRaw|exerciseDayRaw|critOf|chestDrop|chestPayout|foldMomentum|lifeModsOf|learnCheck)$/.test(n));
    if (gate.length) why.push(`from momentum.ts, not a display helper: ${gate.join(", ")}`);
  }
  return { ok: why.length === 0, why: why.join("; ") };
}

// ── Tailwind: no class the card writes is a generated utility ──────────────
async function tailwindCollisions() {
  const twDir = join(ROOT, "node_modules/tailwindcss");
  const tw = await compile(read("src/app/globals.css"), {
    base: join(ROOT, "src/app"),
    loadStylesheet: async (id: string, base: string) => {
      if (id === "tailwindcss") return { path: join(twDir, "index.css"), base: twDir, content: readFileSync(join(twDir, "index.css"), "utf8") };
      if (base.startsWith(twDir)) {
        const p = join(base, id);
        return { path: p, base: twDir, content: readFileSync(p, "utf8") };
      }
      return { path: join(base, id), base, content: "" };
    },
  });
  // Kit classes (styles/*.css) are shell-check's to police; sr-only is Tailwind's own, used as one.
  const KIT = new Set<string>(["sr-only"]);
  for (const f of readdirSync(join(ROOT, "src/app/styles")).filter((n) => n.endsWith(".css"))) {
    for (const m of read(`src/app/styles/${f}`).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) KIT.add(m[1]);
  }
  const names = new Set<string>();
  for (const m of CSS.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) names.add(m[1]);
  for (const h of Object.values(html)) for (const c of attrs(h, /class="([^"]+)"/g)) for (const n of c.split(/\s+/)) if (n && !KIT.has(n)) names.add(n);
  const has = (css: string, n: string) => css.includes(`.${n} {`);
  const before = tw.build([]);
  const after = tw.build([...names]);
  const hits = [...names].filter((n) => has(after, n) && !has(before, n));
  check(`tailwind: no train class is a generated utility (${names.size} names)`, hits.length === 0, hits.join(", "));
  check("tailwind: the probe really compiles utilities (block is one)", has(tw.build(["block"]), "block"));
  const own = [...names].filter((n) => !KIT.has(n));
  check("tailwind: every class the card adds is namespaced wt-*", own.every((n) => n.startsWith("wt-")), own.filter((n) => !n.startsWith("wt-")).join(", "));
}

/** The page's own form on a stand-in device: a figure stays the day's it was typed for. */
async function keptWeightChecks() {
  const sent: { value: number; day?: string }[] = [];
  const actions: WeightActions = { ...FAKE, logWeight: async (i) => (sent.push({ value: i.value, day: i.day }), { ok: true, value: { replaced: false } }) };
  const view = WEIGHT_FIXTURES.empty.view;
  await onDevice(async (store) => {
    Object.assign(document, { createElement: () => ({ setAttribute() {}, isConnected: true }), body: { appendChild() {} } });
    const open = (today = T, clock = today) => {
      const props = (day: typeof T) => ({ view, today: day, actions, keep: true, clock: () => clock });
      const m = mountHooks(WeightForm as (p: Parameters<typeof WeightForm>[0]) => unknown, props(today), () => null);
      const input = () => elementWhere(m.tree(), (e) => e.type === "input")!.props as { value: string; onChange: (e: unknown) => void };
      return {
        m,
        text: () => input().value,
        type: (value: string) => input().onChange({ target: { value } }),
        label: () => textOf(renderToStaticMarkup(elementWhere(m.tree(), (e) => e.type === "label")!)).trim(),
        kept: () => elementOf(m.tree(), "KeptLine") !== null,
        turn: (day: typeof T) => m.render(props(day)),
        save: async () => {
          (m.tree() as { props: { onSubmit: (e: unknown) => void } }).props.onSubmit({ preventDefault() {} });
          await new Promise((r) => setTimeout(r, 5));
        },
      };
    };
    const a = open();
    a.type("81.4");
    a.m.unmount();
    const same = open();
    eq("kept: a figure typed today is back as today's", [same.text(), same.label(), same.kept()], ["81.4", "Today's weight", true]);
    same.m.unmount();
    const next = open(addDays(T, 1));
    eq("kept: typed yesterday, it is back as yesterday's", [next.text(), next.label(), next.kept()], ["81.4", "Yesterday's weight", true]);
    next.type("");
    next.type("80");
    eq("kept: emptied by hand and typed again, it is new, for the same day", [next.text(), next.label(), next.kept()], ["80", "Yesterday's weight", false]);
    next.type("81.4");
    next.m.unmount();
    const later = open(addDays(T, 3));
    eq("kept: one from days ago is never today's: the field is empty, and it is gone from the device", [later.text(), later.label(), later.kept(), store.size], ["", "Today's weight", false, 0]);
    later.type("82");
    await later.save();
    eq("kept: …and what is typed then is today's", sent, [{ value: 82 }]);
    later.m.unmount();
    // The page left open past 04:00 with a figure in it.
    const night = open();
    night.type("81.4");
    night.turn(addDays(T, 1));
    const turned = [night.text(), night.label()];
    await night.save();
    eq("a page that moves on to the next day leaves the figure on the day it was typed for", [turned, sent.at(-1)], [["81.4", "Yesterday's weight"], { value: 81.4, day: T }]);
    // ...and one typed in the morning, before that page has caught up, is this morning's, whether it is one day behind or more.
    for (const late of [1, 2]) {
      const morning = open(T, addDays(T, late));
      morning.type("8");
      morning.type("81.2");
      const before = [morning.text(), morning.label()];
      morning.turn(addDays(T, late));
      const after = [morning.text(), morning.label()];
      await morning.save();
      eq(`typed on a page left open ${late} night${late === 1 ? "" : "s"}, a figure is today's and is never wiped`, [before, after, sent.at(-1)], [["81.2", "Today's weight"], ["81.2", "Today's weight"], { value: 81.2 }]);
      morning.m.unmount();
    }
    night.m.unmount();
  });
}

(async () => {
  try {
    await keptWeightChecks();
  } catch (e) {
    check("kept: the form's checks run", false, String(e instanceof Error ? e.stack : e));
  }
  try {
    await tailwindCollisions();
  } catch (e) {
    check("tailwind: the collision probe runs", false, String(e));
  }
  check("fakes: rendering called no action", calls.length === 0, calls.join(", "));
  console.log(`\ntrain-check: ${passed} passed, ${failed} failed (${relative(ROOT, __filename)})`);
  process.exit(failed ? 1 : 0);
})();
