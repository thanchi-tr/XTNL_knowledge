/**
 * rituals-check: M2 lane E (docs/life-plan/m2-refit.md F13, F14, F15) on
 * fixed cases. Pure: no database, no server, no clock (every instant is
 * built from a Sydney wall time), no model.
 *
 *   §1 reviewedWeek on each weekday, at 03:59 and 04:00 on Saturday, Monday
 *      and Thursday, and across the 2026-10-04 and 2027-04-04 DST switches;
 *      the marker key uses it; when the review is offered; how it ends.
 *   §2 the week's facts: 'settled through' labelling, a day counted only
 *      when duty-economy settledFor holds (nothing past the cursor or before
 *      the first judged day, even with a launch cursor set ahead of the
 *      launch), made up counts as kept late, excused and the minimum as held
 *      (a late minimum by dueDay + 2 too), TARGET units once the week is
 *      settled and only when a must on both its Monday and Sunday, held per
 *      day under that day's rule, Duty XP 'of which −12.5 debt', and never a
 *      verdict for an unjudged week (the week card shows a held track as
 *      Held).
 *   §3 the reflection and the review marker: REFLECTION, sink NONE, xp 0,
 *      countsForStreak false; the note and mood rules; the day it may be for.
 *   §4 capture: the Must chip's stake ('≈ −' + debtFor live, 'stakes from
 *      Mon 12 Oct' before) and the '?' + '!' note.
 *   §5 copy: the pre-launch notice, the lag line, step 5's days and the rest
 *      cap, the tour's Today step once Duty is live, and source guards on
 *      the pages and actions this lane wires.
 *   §6 blueprint P10 (decision D13): the review runs without Duty. The plan
 *      (four steps before DUTY_LAUNCH_DAY, Owed and rest days hidden, step
 *      1 without settled facts), fixed step numbers under the unchanged
 *      progress key, the runner's 'n of 4' (rendered), the inert switch,
 *      and source guards on the page, the runner and the marker's action.
 *      §1's Saturday to Wednesday windows are unchanged.
 *   §7 blueprint P15 (decisions D11, D12): the main quest's Sprint step, last
 *      (steps 1–5 keep their numbers, the end is 7), only when the sprint has
 *      something to show (sprintStepOf: never on an always-empty page while
 *      no milestone has started); the reviewed week's share (this week's live
 *      count on Saturday and Sunday, "provisional · final Wed 04:00" until the
 *      chain writes it, then the written figures; a held week says so), no
 *      verdict before Wednesday 04:00, the step rendered (SprintStepBody: a
 *      Gemini milestone title keeps its chip and struck numbers), and source
 *      guards on the read-only step, the page's reads and its one predicate.
 *
 *   npx tsx scripts/rituals-check.ts
 */
import "./_no-model";
import Module from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { addDays, todayKey, zonedToInstant, type DayKey } from "../src/lib/life-day";
import {
  MAKEUP_RESTORE_DAYS,
  REST_PER_WEEK,
  WEEK_REVIEW_DETAIL,
  isDutyLaunched,
  reflectionKey,
  settledFor,
  weekReviewKey,
  type RestKind,
} from "../src/lib/duty-economy";
import type { RestRow } from "../src/lib/duty-rule";
import { debtFor } from "../src/lib/life-grade";
import { sizeLexically } from "../src/lib/life-lexicon";
import { parseCapture } from "../src/lib/capture-parse";
import { countsForStreakOf } from "../src/lib/streak-curve";
import {
  DAY_EDGE,
  MOOD_MAX,
  MOOD_MIN,
  REFLECTION_NOTE_MAX,
  REVIEW_BEFORE_LIFE_TEXT,
  REVIEW_LAST_STEP,
  REVIEW_STEPS,
  dayMonthLabel,
  dutyPhaseOf,
  dutySettledLine,
  dutyStandingOf,
  dutyXpLine,
  formatDebt,
  isMood,
  mustTallyLine,
  nextWeekDays,
  normaliseReflectionNote,
  owedFromLine,
  parseReviewStep,
  preLaunchNotice,
  reflectionDayAllowed,
  reflectionEventInput,
  reflectionNonce,
  restRefusalOf,
  reviewEndOf,
  reviewPendingText,
  reviewPlanOf,
  reviewStepIn,
  reviewedWeek,
  stakesFromLine,
  weekFactsOf,
  weekReviewEventInput,
  weekReviewOffered,
  weekReviewProgressKey,
  weekdayDateLabel,
  type WeekFactsInput,
  type WeekFactsInstance,
  type WeekFactsRow,
  type WeekFactsTemplate,
} from "../src/lib/rituals";
import { INBOX_MUST_NOTE, inboxMustNote, mustStakeLabel } from "../src/components/capture/capture-ui";
import {
  NO_SPRINT_LINE,
  SPRINT_FINAL_AT,
  SPRINT_HELD_LINE,
  SPRINT_STEP_NOTE,
  readsPastSprints,
  sprintReviewLine,
  sprintReviewOf,
  sprintShareOf,
  sprintStepOf,
  type MainQuest,
  type Sprint,
} from "../src/lib/main-quest";
import { isQuestWeekFinal } from "../src/lib/roadmap-types";
import { TODAY_COPY, TODAY_DUTY_COPY, copyText, tourSteps } from "../src/components/tour/tour-steps";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
/** Source without comments, so a guard never trips on prose. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const TZ = "Australia/Sydney";
/** A Sydney wall time as an instant ('2026-10-17', 3, 59). */
function at(day: DayKey, h: number, m = 0): Date {
  const [y, mo, d] = day.split("-").map(Number);
  return new Date(zonedToInstant(y, mo, d, h, TZ).getTime() + m * 60_000);
}
const reviewAt = (day: DayKey, h: number, m = 0) => reviewedWeek(todayKey(at(day, h, m), TZ))?.weekKey ?? null;

// ── §1 The reviewed week (decision 26) ─────────────────────────────────────
console.log("── §1 reviewedWeek");
{
  // Week of Mon 5 Oct 2026 is 2026-W41; of Mon 12 Oct, 2026-W42.
  const byDay: [DayKey, string, string | null][] = [
    ["2026-10-12", "Monday", "2026-W41"],
    ["2026-10-13", "Tuesday", "2026-W41"],
    ["2026-10-14", "Wednesday", "2026-W41"],
    ["2026-10-15", "Thursday", null],
    ["2026-10-16", "Friday", null],
    ["2026-10-17", "Saturday", "2026-W42"],
    ["2026-10-18", "Sunday", "2026-W42"],
  ];
  for (const [day, name, want] of byDay) eq(`${name} ${day} reviews ${want ?? "nothing"}`, reviewedWeek(day)?.weekKey ?? null, want);
  const sat = reviewedWeek("2026-10-17")!;
  eq("Saturday: the week holding today, Mon 12 – Sun 18 Oct, judged Wed 21 Oct", [sat.monday, sat.sunday, sat.judgeDay], ["2026-10-12", "2026-10-18", "2026-10-21"]);
  const mon = reviewedWeek("2026-10-12")!;
  eq("Monday: the week just ended, Mon 5 – Sun 11 Oct, judged Wed 14 Oct", [mon.monday, mon.sunday, mon.judgeDay], ["2026-10-05", "2026-10-11", "2026-10-14"]);

  eq("Saturday 03:59 is still Friday: nothing under review", reviewAt("2026-10-17", 3, 59), null);
  eq("Saturday 04:00: the week holding it", reviewAt("2026-10-17", 4), "2026-W42");
  eq("Monday 03:59 is still Sunday: the week holding Sunday", reviewAt("2026-10-19", 3, 59), "2026-W42");
  eq("Monday 04:00: the week just ended, the same week (the marker survives the Monday edge)", reviewAt("2026-10-19", 4), "2026-W42");
  eq("Thursday 03:59 is still Wednesday: the week before", reviewAt("2026-10-15", 3, 59), "2026-W41");
  eq("Thursday 04:00: the window has closed", reviewAt("2026-10-15", 4), null);
  // DST began Sun 4 Oct 2026 at 02:00 AEST (to 03:00 AEDT); it ends Sun 4 Apr 2027 at 03:00 AEDT (to 02:00 AEST).
  eq("DST start: Sun 4 Oct 03:59 AEDT is still Saturday 3 Oct (2026-W40)", [todayKey(at("2026-10-04", 3, 59), TZ), reviewAt("2026-10-04", 3, 59)], ["2026-10-03", "2026-W40"]);
  eq("DST start: Sun 4 Oct 04:00 is Sunday, the same week", [todayKey(at("2026-10-04", 4), TZ), reviewAt("2026-10-04", 4)], ["2026-10-04", "2026-W40"]);
  eq("DST start: Mon 5 Oct 03:59 and 04:00 both review 2026-W40", [reviewAt("2026-10-05", 3, 59), reviewAt("2026-10-05", 4)], ["2026-W40", "2026-W40"]);
  eq("DST end: Sun 4 Apr 2027 03:59 AEST is still Saturday; 04:00 is Sunday; both 2027-W13", [todayKey(at("2027-04-04", 3, 59), TZ), todayKey(at("2027-04-04", 4), TZ), reviewAt("2027-04-04", 3, 59), reviewAt("2027-04-04", 4)], ["2027-04-03", "2027-04-04", "2027-W13", "2027-W13"]);
  eq("DST end: Thu 8 Apr 2027 04:00 closes the window", reviewAt("2027-04-08", 4), null);

  // The marker uses reviewedWeek, whatever day of its window the review is done on.
  const marks = ["2026-10-17", "2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21"].map((d) => weekReviewEventInput({ weekKey: reviewedWeek(d)!.weekKey, day: d, now: at(d, 9) }).dedupeKey);
  eq("marker: Sat to Wed of one window write one key, 'week-review:2026-W42'", [...new Set(marks)], [weekReviewKey("2026-W42")]);
  eq("marker: the key is lane 0's builder", weekReviewKey("2026-W42"), "week-review:2026-W42");

  check("offered: live, in the window, unmarked", weekReviewOffered("2026-10-17", true, false));
  check("offered: never once marked, never before launch, never Thursday or Friday", !weekReviewOffered("2026-10-17", true, true) && !weekReviewOffered("2026-10-17", false, false) && !weekReviewOffered("2026-10-15", true, false) && !weekReviewOffered("2026-10-16", true, false));
  eq("end: not judged → no verdict, when it is judged", reviewEndOf(sat, false), { kind: "pending", text: "The week of 12 Oct is judged Wednesday; its card will show on Today" });
  eq("end: the spec's own example (week of 5 Oct)", reviewPendingText(mon), "The week of 5 Oct is judged Wednesday; its card will show on Today");
  eq("end: judged → the week card", reviewEndOf(mon, true), { kind: "card" });
  eq("progress: a step is kept per week", weekReviewProgressKey("2026-W42"), "week-review:2026-W42:step");
  eq("progress: stored steps clamp to 1..6; anything unreadable is 1", ["3", "0", "9", "x", null, "2.5"].map((r) => parseReviewStep(r)), [3, 1, REVIEW_LAST_STEP, 1, 1, 1]);
}

// ── §2 The week's facts (F14 step 1) ───────────────────────────────────────
console.log("\n── §2 The week as far as it is settled");
{
  const week = reviewedWeek("2026-10-17")!; // Mon 12 – Sun 18 Oct
  const tpl = (id: string, over: Partial<WeekFactsTemplate>): WeekFactsTemplate => ({
    id,
    title: id,
    kind: "HABIT",
    recurrence: "DAILY",
    startDay: "2026-10-01",
    dueDay: null,
    dueKind: null,
    compulsory: true,
    compulsoryOnRest: false,
    inbox: false,
    archivedDay: null,
    pendingChange: null,
    ...over,
  });
  const templates: WeekFactsTemplate[] = [
    tpl("meds", {}),
    tpl("gym", { recurrence: "DOW:1,3,5" }),
    tpl("rent", { kind: "TASK", recurrence: null, dueDay: "2026-10-14", dueKind: "DEADLINE" }),
    tpl("report", { kind: "TASK", recurrence: null, dueDay: "2026-10-13", dueKind: "DEADLINE" }),
    tpl("inbox-must", { inbox: true }),
    tpl("habit", { compulsory: false }),
    tpl("target", { recurrence: "TARGET:3/W" }),
  ];
  const inst = (templateId: string, day: DayKey, status: string, slot = 0, repaired = false): WeekFactsInstance => ({ templateId, day, slot, status, repaired });
  const instances: WeekFactsInstance[] = [
    inst("meds", "2026-10-12", "DONE"),
    inst("meds", "2026-10-13", "DONE_LATE", 0, true), // made up inside the window: kept late
    inst("meds", "2026-10-14", "MADE_UP"), // made up late: still kept late in the review
    inst("meds", "2026-10-15", "EXCUSED"), // a rest day: held
    inst("meds", "2026-10-16", "MISSED"),
    inst("meds", "2026-10-17", "MISSED"), // after a Friday cursor: never counted
    inst("meds", "2026-10-18", "DONE"),
    inst("gym", "2026-10-12", "DONE_MVV"), // the minimum: held
    inst("gym", "2026-10-14", "DONE"),
    // gym on Fri 16: nothing recorded on a settled day reads missed
    inst("rent", "2026-10-15", "DONE_LATE"), // due Wed, done Thu: late, inside dueDay + 2
    inst("report", "2026-10-12", "DONE"), // due Tue, done Mon: kept
    inst("target", "2026-10-13", "DONE"),
    inst("target", "2026-10-15", "DONE"),
    inst("target", "2026-10-18", "MADE_UP", 1), // the unit short, made up late
    inst("habit", "2026-10-16", "MISSED"), // not a must: never counted
  ];
  const row = (day: DayKey, source: string, over: Partial<WeekFactsRow> = {}): WeekFactsRow => ({ day, source, sink: "NONE", track: null, xp: 0, countsForStreak: false, ...over });
  const rows: WeekFactsRow[] = [
    row("2026-10-12", "TASK", { sink: "TRACK", track: "DUTY", xp: 4.7, countsForStreak: true }),
    row("2026-10-13", "TASK", { sink: "TRACK", track: "DUTY", xp: 3.5, countsForStreak: true }),
    row("2026-10-14", "TASK", { sink: "TRACK", track: "DUTY", xp: 5, countsForStreak: true }),
    row("2026-10-14", "UNDO", { sink: "TRACK", track: "DUTY", xp: -5 }), // ticked and undone: not a day shown up
    row("2026-10-14", "DEBT_REPAID", { sink: "TRACK", track: "DUTY", xp: 4.2 }),
    row("2026-10-16", "TASK", { sink: "TRACK", track: "CRAFT", xp: 10, countsForStreak: true }),
    row("2026-10-16", "DEBT", { sink: "TRACK", track: "DUTY", xp: -4.2 }),
    row("2026-10-16", "DEBT", { sink: "TRACK", track: "DUTY", xp: -8.3 }),
    row("2026-10-17", "DEBT", { sink: "TRACK", track: "DUTY", xp: -4.2 }), // after a Friday cursor
  ];
  const restRows: RestRow[] = [
    { day: "2026-10-15", kind: "REST", declaredAt: at("2026-10-14", 20), cancelledAt: null },
    { day: "2026-10-16", kind: "REST", declaredAt: at("2026-10-16", 9), cancelledAt: null }, // declared after its day started: ignored
  ];
  const base: WeekFactsInput = { week, cursor: "2026-10-16", firstDutyDay: "2026-10-12", templates, instances, rows, restRows };

  const f = weekFactsOf(base);
  eq("settled through Fri: the label, the span and five days", [f.label, f.from, f.through, f.complete, f.days], ["settled through Fri", "2026-10-12", "2026-10-16", false, 5]);
  eq("days: Mon, Tue and Fri shown up (Wed's tick was undone); Thu held by a rest declared the day before; Fri's late rest ignored", [f.shownUp, f.held, f.freezesUsed], [3, 1, 0]);
  eq("musts: made up counts as kept late, excused and the minimum as held, nothing past the cursor", f.musts, { kept: 3, late: 3, held: 2, missed: 2, total: 10, pct: 75 });
  eq("musts: in words", mustTallyLine(f.musts), "6 of 8 musts kept (3 late) · 2 held · 2 missed · 75%");
  eq("Duty XP: Σ Duty rows in the span (Craft ignored, Saturday's debt not yet), of which debt", [f.dutyXp, f.debtXp, dutyXpLine(f)], [-0.1, -12.5, "Duty XP −0.1 · of which −12.5 debt"]);
  eq("Duty XP: no debt, no 'of which'", dutyXpLine({ dutyXp: 34.2, debtXp: 0 }), "Duty XP +34.2");

  const whole = weekFactsOf({ ...base, cursor: "2026-10-18" });
  eq("settled through Sun: complete, seven days", [whole.label, whole.complete, whole.days], ["settled through Sun", true, 7]);
  eq("complete: Sat's miss and Sun's tick count; the weekly TARGET counts its units (2 kept, the made-up unit late)", whole.musts, { kept: 6, late: 4, held: 2, missed: 3, total: 15, pct: 77 });
  eq("complete: the inbox must and the non-compulsory habit are never musts", whole.musts.total, 15);
  const later = weekFactsOf({ ...base, cursor: "2026-10-25" });
  eq("a cursor past Sunday counts the week only", [later.through, later.days, later.musts.total], ["2026-10-18", 7, 15]);

  const none = weekFactsOf({ ...base, cursor: null });
  eq("no cursor: nothing settled, nothing counted", [none.label, none.through, none.days, none.musts.total, none.dutyXp], ["nothing settled yet", null, 0, 0, 0]);
  const early = weekFactsOf({ ...base, cursor: "2026-10-11" });
  eq("cursor before the Monday: nothing settled yet", [early.label, early.through], ["nothing settled yet", null]);
  const before = weekFactsOf({ ...base, cursor: "2026-10-25", firstDutyDay: "2026-10-19" });
  eq("a week before the first judged day: before Duty started, nothing counted", [before.label, before.through, before.musts.total], ["before Duty started", null, 0]);
  const noLaunch = weekFactsOf({ ...base, firstDutyDay: null });
  eq("no launch day: nothing counted", [noLaunch.through, noLaunch.musts.total], [null, 0]);
  const midWeek = weekFactsOf({ ...base, firstDutyDay: "2026-10-14" });
  eq("an epoch mid-week: Mon and Tue are never counted", [midWeek.from, midWeek.days, midWeek.musts.total, midWeek.shownUp], ["2026-10-14", 3, 6, 1]);
  const midWhole = weekFactsOf({ ...base, firstDutyDay: "2026-10-14", cursor: "2026-10-18" });
  eq("an epoch mid-week: Wed to Sun only, and the weekly TARGET is not judged on part of a week", midWhole.musts, { kept: 2, late: 2, held: 1, missed: 3, total: 8, pct: 57 });

  const freeze = weekFactsOf({ ...base, rows: [...rows, row("2026-10-16", "FREEZE_USE")], cursor: "2026-10-16" });
  eq("a freeze used is counted (Fri is active anyway, so not held)", [freeze.freezesUsed, freeze.held], [1, 1]);
  const lateDeadline = weekFactsOf({ ...base, instances: [...instances.filter((i) => i.templateId !== "rent"), inst("rent", "2026-10-14", "MISSED"), inst("rent", "2026-10-17", "DONE_LATE")] });
  check("a deadline done after dueDay + 2 is not late: the MISSED on its day stands", lateDeadline.musts.missed === 3 && lateDeadline.musts.late === 2, JSON.stringify(lateDeadline.musts));
  const madeUpDeadline = weekFactsOf({ ...base, instances: [...instances.filter((i) => i.templateId !== "rent"), inst("rent", "2026-10-14", "MADE_UP")] });
  check("a debited deadline made up from its card counts kept late", madeUpDeadline.musts.late === 3 && madeUpDeadline.musts.missed === 2, JSON.stringify(madeUpDeadline.musts));
  const undone = weekFactsOf({ ...base, instances: [...instances, inst("gym", "2026-10-16", "UNDONE")] });
  check("an UNDONE row reads as absent (Fri's gym stays missed)", undone.musts.missed === 2, JSON.stringify(undone.musts));

  // The one settled-day rule (duty-economy settledFor; the lead's review blocker): a day is counted
  // exactly when settledFor(day, cursor, firstDutyDay) holds, whatever the cursor and the floor.
  {
    const weekDays: DayKey[] = Array.from({ length: 7 }, (_, i) => addDays(week.monday, i));
    const cursors: (DayKey | null)[] = [null, "2026-10-04", "2026-10-11", "2026-10-12", "2026-10-14", "2026-10-18", "2026-10-25"];
    const floors: (DayKey | null)[] = ["2026-10-05", "2026-10-12", "2026-10-14", "2026-10-19"];
    const bad: string[] = [];
    for (const cursor of cursors) {
      for (const floor of floors) {
        const ff = weekFactsOf({ ...base, cursor, firstDutyDay: floor });
        const want = weekDays.filter((d) => settledFor(d, cursor, floor));
        const through = ff.through;
        const got = through == null ? [] : weekDays.filter((d) => d >= ff.from && d <= through);
        if (JSON.stringify(got) !== JSON.stringify(want) || ff.days !== want.length) bad.push(`${cursor}/${floor}: got ${got.join(",")}, want ${want.join(",")}`);
      }
    }
    check(`settledFor: the counted days are exactly settledFor's, over ${cursors.length * floors.length} cursor/floor pairs`, bad.length === 0, bad.join("; "));
    // The launch script may set the cursor to firstDutyDay − 1 before the launch: no day before the launch reads settled.
    const launchWeek = reviewedWeek("2026-10-10")!; // Sat 10 Oct: the week of 5 Oct, before a Mon 12 Oct launch
    const ahead = weekFactsOf({ ...base, week: launchWeek, cursor: "2026-10-11", firstDutyDay: "2026-10-12" });
    eq("a launch cursor set ahead (Sun 11 Oct) settles no pre-launch day: the week of 5 Oct is before Duty started", [ahead.label, ahead.through, ahead.days, ahead.musts.total], ["before Duty started", null, 0, 0]);
    const launchMon = weekFactsOf({ ...base, cursor: "2026-10-11", firstDutyDay: "2026-10-12" });
    eq("on the launch week with the cursor at launch − 1: nothing settled yet", [launchMon.label, launchMon.through, launchMon.days], ["nothing settled yet", null, 0]);
  }

  // A deadline one-off's minimum done late (decision 18: 'whichever path recorded it'): held by dueDay + 2, as
  // the judge's HOLDS and settlement (which charges nothing for a DONE_MVV) read it; later, missed.
  {
    const only = (extra: WeekFactsInstance[]) => weekFactsOf({ ...base, cursor: "2026-10-18", instances: [...instances.filter((i) => i.templateId !== "rent"), ...extra] });
    const onTime = whole.musts;
    const mvvThu = only([inst("rent", "2026-10-15", "DONE_MVV")]).musts;
    const mvvFri = only([inst("rent", "2026-10-16", "DONE_MVV")]).musts;
    const mvvSat = only([inst("rent", "2026-10-17", "DONE_MVV")]).musts;
    eq("late minimum: due Wed, its minimum on Thu (due + 1) is held", [mvvThu.held - onTime.held, mvvThu.late - onTime.late, mvvThu.missed - onTime.missed], [1, -1, 0]);
    eq("late minimum: on Fri (due + 2) still held", [mvvFri.held - onTime.held, mvvFri.missed - onTime.missed], [1, 0]);
    eq("late minimum: on Sat (due + 3) it no longer counts: missed", [mvvSat.held - onTime.held, mvvSat.missed - onTime.missed], [0, 1]);
  }

  // Weekly TARGET musts read the judge's rule: a must on both Monday and Sunday (decision 16), held per day.
  {
    const gymT = (over: Partial<WeekFactsTemplate>) => tpl("gymT", { recurrence: "TARGET:3/W", ...over });
    const one = (t: WeekFactsTemplate, extra: WeekFactsInstance[], rest: RestRow[] = []) =>
      weekFactsOf({ week, cursor: "2026-10-18", firstDutyDay: "2026-10-12", templates: [t], instances: extra, rows: [], restRows: rest });
    const strengthened = one(gymT({ pendingChange: { v: 1, prior: [{ throughDay: "2026-10-14", compulsory: false }] } }), [inst("gymT", "2026-10-17", "DONE")]);
    eq("TARGET strengthened mid-week (not a must on Monday): not judged that week, never retroactive", strengthened.musts.total, 0);
    const weakened = one(gymT({ compulsory: false, pendingChange: { v: 1, prior: [{ throughDay: "2026-10-16", compulsory: true }] } }), [inst("gymT", "2026-10-17", "DONE")]);
    eq("TARGET weakened before Sunday (no longer a must on Sunday): not judged", weakened.musts.total, 0);
    const steady = one(gymT({}), [inst("gymT", "2026-10-17", "DONE")]);
    eq("TARGET a must all week: 3 units, 1 kept, 2 missed", [steady.musts.kept, steady.musts.held, steady.musts.missed], [1, 0, 2]);
    const restMonTue: RestRow[] = [
      { day: "2026-10-12", kind: "REST", declaredAt: at("2026-10-11", 20), cancelledAt: null },
      { day: "2026-10-13", kind: "REST", declaredAt: at("2026-10-11", 20), cancelledAt: null },
    ];
    const onRestFromWed = one(gymT({ compulsoryOnRest: true, pendingChange: { v: 1, prior: [{ throughDay: "2026-10-13", compulsoryOnRest: false }] } }), [inst("gymT", "2026-10-16", "DONE")], restMonTue);
    eq("TARGET: rest on Mon and Tue, 'Even on rest days' only from Wed: both rest days hold (1 kept, 2 held, none missed)", [onRestFromWed.musts.kept, onRestFromWed.musts.held, onRestFromWed.musts.missed], [1, 2, 0]);
    const onRestAllWeek = one(gymT({ compulsoryOnRest: true }), [inst("gymT", "2026-10-16", "DONE")], restMonTue);
    eq("TARGET 'Even on rest days' all week: rest days hold nothing (1 kept, 2 missed)", [onRestAllWeek.musts.kept, onRestAllWeek.musts.held, onRestAllWeek.musts.missed], [1, 0, 2]);
  }

  // A held day with no instance (settlement writes EXCUSED there; the fallback agrees with the judge's): held,
  // except for an 'Even on rest days' must, which a rest day never holds.
  {
    const restThu: RestRow[] = [{ day: "2026-10-15", kind: "REST", declaredAt: at("2026-10-14", 20), cancelledAt: null }];
    const daily = (over: Partial<WeekFactsTemplate>) =>
      weekFactsOf({ week, cursor: "2026-10-15", firstDutyDay: "2026-10-12", templates: [tpl("pills", over)], instances: [], rows: [], restRows: restThu }).musts;
    eq("held fallback: a daily must on a rest day with nothing recorded is held (Mon–Wed missed)", [daily({}).held, daily({}).missed], [1, 3]);
    eq("held fallback: an 'Even on rest days' must is not held by rest", [daily({ compulsoryOnRest: true }).held, daily({ compulsoryOnRest: true }).missed], [0, 4]);
    const frozen = weekFactsOf({ week, cursor: "2026-10-15", firstDutyDay: "2026-10-12", templates: [tpl("pills", { compulsoryOnRest: true })], instances: [], rows: [row("2026-10-15", "FREEZE_USE")], restRows: restThu });
    eq("held fallback: a freeze holds even an 'Even on rest days' must", [frozen.musts.held, frozen.musts.missed], [1, 3]);
    const missedOnRest = weekFactsOf({ week, cursor: "2026-10-15", firstDutyDay: "2026-10-12", templates: [tpl("pills", {})], instances: [inst("pills", "2026-10-15", "MISSED")], rows: [], restRows: restThu });
    eq("held fallback: a recorded MISSED is never turned into held", [missedOnRest.musts.held, missedOnRest.musts.missed], [0, 4]);
  }

  // Never a verdict: the facts carry no kept/not-kept mark, and the page shows none for an unjudged week.
  check("no verdict: WeekFacts has no kept, held or verdict field", !["kept", "held_week", "verdict", "mark"].some((k) => k in f) && !/Not kept|"Kept"/.test(JSON.stringify(f)));
  const page = code(read("src/app/today/week/page.tsx"));
  const stepOne = page.slice(page.indexOf("function StepOne("), page.indexOf("function weekCardOf("));
  check("no verdict: step 1 renders no Kept/Not kept chip of its own (only the judged week's card)", stepOne.length > 200 && !/<Chip\b/.test(stepOne) && !/"(Kept|Not kept)"/.test(stepOne) && /<LastWeekCard week=\{lastWeek\}/.test(stepOne));
  // P10 re-pin: before life counts (a rehearsal override only) the end promises no card: REVIEW_BEFORE_LIFE_TEXT.
  check(
    "no verdict: the run ends on the week card only when the judge has written every track of that week",
    /ledger && life\.judgedWeeks\.includes\(review\.weekKey\) \? weekCardOf\(ledger, review\) : null/.test(page) &&
      /end=\{card \? \{ kind: "card", card \} : \{ kind: "pending", text: isLaunched\(today\) \? reviewPendingText\(review\) : REVIEW_BEFORE_LIFE_TEXT \}\}/.test(page)
  );
  check("settled-through labelling: step 1's eyebrow is the facts' label", /The week of \{dayMonthLabel\(w\.monday\)\} · \{facts\.label\}/.test(stepOne));
  check("week card: a held track is passed through as held (weekMarkOf), never dropped", /kept: r\.kept, held: r\.held \}/.test(page));
  const runner = code(read("src/components/today/m2/WeekRunner.tsx"));
  check(
    "week card: a held track renders a Held chip (tone held, with its hatch) and the heading adds '· n held', never 'not kept'",
    /!t\.kept && t\.held \? \(\s*<Chip key=\{t\.name\} tone="held" held="rest"/.test(runner) && /tracks kept\$\{held > 0 \? ` · \$\{held\} held` : ""\}/.test(runner)
  );
  check("last week: the heading adds '· n held' when a track's week was held", /\{held > 0 && ` · \$\{held\} held`\}/.test(page));

  eq("standing: '31 in a row · Established'", dutyStandingOf({ streak: { kept: 31, days: 31, held: 0, unit: "occurrence", lastKept: "2026-10-16" }, strength: 0.7 }), "31 in a row · Established");
  eq("standing: weeks, with held", dutyStandingOf({ streak: { kept: 4, days: 28, held: 1, unit: "week", lastKept: null }, strength: 0.3 }), "4 weeks in a row, 1 held · Forming");
}

// ── §3 Reflection and the review marker (F13, F14) ─────────────────────────
console.log("\n── §3 Reflection");
{
  const now = at("2026-10-14", 21, 30);
  const r = reflectionEventInput({ day: "2026-10-14", note: "  Long day.\nGood run. ", mood: 4, nonce: "abc123", now });
  eq("reflection: REFLECTION, sink NONE, xp 0, rawXp null, never for the streak", [r.source, r.sink, r.xp, r.rawXp, r.countsForStreak, r.track], ["REFLECTION", "NONE", 0, null, false, null]);
  eq("reflection: the mood is qty, the note one line in detail, the key 'reflection:<d>:<nonce>'", [r.qty, r.detail, r.dedupeKey, r.day], [4, "Long day. Good run.", reflectionKey("2026-10-14", "abc123"), "2026-10-14"]);
  check("reflection: the ledger writer agrees it never counts for the streak", countsForStreakOf("REFLECTION", true) === false && countsForStreakOf(r.source, r.countsForStreak) === false);
  eq("reflection: no mood and no note store nulls", [reflectionEventInput({ day: "2026-10-14", note: "   ", mood: null, nonce: "n1", now }).qty, reflectionEventInput({ day: "2026-10-14", note: "   ", mood: null, nonce: "n1", now }).detail], [null, null]);
  eq("reflection: an out-of-range mood is dropped, never clamped into a grade", reflectionEventInput({ day: "2026-10-14", note: "x", mood: 9, nonce: "n2", now }).qty, null);
  eq("mood: 1 to 5, whole", [MOOD_MIN, MOOD_MAX, [0, 1, 3, 5, 6, 2.5, Number.NaN].map(isMood)], [1, 5, [false, true, true, true, false, false, false]]);
  eq("note: cut to its maximum", normaliseReflectionNote("a".repeat(REFLECTION_NOTE_MAX + 40)).length, REFLECTION_NOTE_MAX);
  eq("note: a non-string is empty", normaliseReflectionNote(42), "");
  eq("day: today, or yesterday (a sheet opened before 04:00), never older or later", ["2026-10-14", "2026-10-13", "2026-10-12", "2026-10-15"].map((d) => reflectionDayAllowed(d, "2026-10-14")), [true, true, false, false]);
  eq("nonce: the caller's op id, else the instant in base 36 (never random)", [reflectionNonce(now, "op-123456"), reflectionNonce(now, "bad id!"), reflectionNonce(now)], ["op-123456", now.getTime().toString(36), now.getTime().toString(36)]);
  check("later save supersedes: two saves are two rows with two keys (append-only)", reflectionEventInput({ day: "2026-10-14", note: "a", mood: 3, nonce: reflectionNonce(now), now }).dedupeKey !== reflectionEventInput({ day: "2026-10-14", note: "b", mood: 3, nonce: reflectionNonce(new Date(now.getTime() + 1000)), now }).dedupeKey);
  const m = weekReviewEventInput({ weekKey: "2026-W42", day: "2026-10-17", now });
  eq("marker: REFLECTION 'week review', sink NONE, xp 0, never for the streak, dated the day it was done", [m.source, m.sink, m.xp, m.countsForStreak, m.detail, m.day, m.dedupeKey], ["REFLECTION", "NONE", 0, false, WEEK_REVIEW_DETAIL, "2026-10-17", "week-review:2026-W42"]);

  const actions = read("src/app/actions/rituals.ts");
  const body = code(actions);
  check("actions: 'use server' first, and only async functions are exported", /^"use server";/.test(actions) && !/export (const|let|function(?!\s*\*)|class)\b(?! async)/.test(body.replace(/export async function/g, "")));
  check("actions: saveReflection writes reflectionEventInput through the idempotent recordActivity, for today or yesterday only", /recordActivity\(userId, input\)/.test(body) && /reflectionEventInput\(\{/.test(body) && /reflectionDayAllowed\(day, todayKey\(now\)\)/.test(body));
  // P10 re-pin (decision D13): the marker is written with or without Duty; Thursday and Friday still refuse.
  check(
    "actions: markWeekReviewed keys reviewedWeek(today) on the server, with or without Duty, none on Thursday or Friday",
    !/isDutyLaunched/.test(body) && /const week = reviewedWeek\(today\);\s*if \(!week\) return \{ ok: false/.test(body) && /weekReviewEventInput\(\{ weekKey: week\.weekKey, day: today, now \}\)/.test(body)
  );
  check(
    "actions: setDebtWriteOff only delegates to lane C's one action (actions/duty.ts; its core spreads newLifeSettingsData) and writes nothing itself",
    /import \{ setDebtWriteOff as setDebtWriteOffAction[^}]*\} from "\.\/duty";/.test(body) &&
      /export async function setDebtWriteOff\(on: boolean, opts\?: DutyActionOptions\): Promise<DutyActionResult<\{ debtWriteOff: boolean \}>> \{\s*return setDebtWriteOffAction\(on, opts\);\s*\}/.test(body) &&
      !/prisma\./.test(body)
  );
  const dutyActions = code(read("src/app/actions/duty.ts"));
  check("actions: the one writer is actions/duty.ts setDebtWriteOff → setDebtWriteOffCore", /export async function setDebtWriteOff\(on: boolean[\s\S]*?setDebtWriteOffCore\(userId, on\)/.test(dutyActions));
}

// ── §4 Capture: the Must chip's stake and the Inbox must (decisions 29, 31) ─
console.log("\n── §4 Capture");
{
  const TODAY = "2026-10-14";
  const LAUNCH = "2026-10-12";
  const line = "wash dishes daily !";
  const parsed = parseCapture(line, { today: TODAY });
  const sizing = sizeLexically(parsed.title, { tagTrack: parsed.track, minutes: parsed.estMinutes });
  const grade = { band: sizing.band, machineMinutes: sizing.machineMinutes, estMinutes: parsed.estMinutes ?? sizing.machineMinutes };
  const debt = debtFor({ ...grade, bandOverride: 0 });
  check("fixture: 'wash dishes daily !' is a scheduled must, Intro 15 min (the dishes golden 4.2)", parsed.compulsory && !parsed.inbox && sizing.band === "INTRO" && grade.estMinutes === 15 && debt === 4.2, `${parsed.compulsory} ${sizing.band} ${grade.estMinutes} ${debt}`);
  eq("live: 'Must · ≈ −' + debtFor + ' if missed'", mustStakeLabel(parsed, grade, { today: TODAY, launchDay: LAUNCH }), `Must · ≈ −${formatDebt(debt)} if missed`);
  eq("live: the dishes chip reads 'Must · ≈ −4.2 if missed'", mustStakeLabel(parsed, grade, { today: TODAY, launchDay: LAUNCH }), "Must · ≈ −4.2 if missed");
  const severe = { band: "SEVERE" as const, machineMinutes: 240, estMinutes: 240 };
  eq("live: the cap shows as 20, not 48.6", mustStakeLabel(parsed, severe, { today: TODAY, launchDay: LAUNCH }), "Must · ≈ −20 if missed");
  eq("before launch with the day set: 'Must · stakes from Mon 12 Oct'", mustStakeLabel(parsed, grade, { today: "2026-10-05", launchDay: LAUNCH }), "Must · stakes from Mon 12 Oct");
  eq("no launch day: the chip keeps its own label", mustStakeLabel(parsed, grade, { today: TODAY, launchDay: null }), null);
  eq("live but not yet priced: the chip keeps its own label", mustStakeLabel(parsed, null, { today: TODAY, launchDay: LAUNCH }), null);
  const noDay = parseCapture("call the bank !", { today: TODAY });
  eq("a must with no day to be judged on states no stake", [noDay.compulsoryWarning !== null, mustStakeLabel(noDay, grade, { today: TODAY, launchDay: LAUNCH })], [true, null]);
  const inboxMust = parseCapture("renew passport daily !?", { today: TODAY });
  eq("'!' and '?': bound for the Inbox, no stake, and the note 'A must once you clarify it'", [inboxMust.inbox, mustStakeLabel(inboxMust, grade, { today: TODAY, launchDay: LAUNCH }), inboxMustNote(inboxMust)], [true, null, INBOX_MUST_NOTE]);
  eq("the note's words", INBOX_MUST_NOTE, "A must once you clarify it");
  eq("'?' alone: no note", inboxMustNote(parseCapture("renew passport?", { today: TODAY })), null);
  eq("'!' alone: no note", inboxMustNote(parsed), null);
  const chips = code(read("src/components/capture/CaptureChips.tsx"));
  check("CaptureChips: the compulsory chip's label is the stake when there is one", /let label = t\.field === "compulsory" && stake \? stake : t\.label;/.test(chips) && /mustStakeLabel\(/.test(chips));
  check("CaptureChips: the Inbox-must note renders under the chips", /inboxMustNote\(parsed\)/.test(chips) && /\{inboxMust && \(/.test(chips));
  check("CaptureChips: the default context reads the code's launch day (dutyLaunchDay) and today", /duty \?\? \{ today: todayKey\(\), launchDay: dutyLaunchDay\(\) \}/.test(chips));
}

// ── §5 Copy and source guards ──────────────────────────────────────────────
console.log("\n── §5 Copy and wiring");
{
  eq("pre-launch: 'Musts carry stakes from Mon 12 Oct' while the day is ahead", preLaunchNotice("2026-10-05", "2026-10-12"), "Musts carry stakes from Mon 12 Oct");
  eq("pre-launch: nothing on or after the day, nothing without one", [preLaunchNotice("2026-10-12", "2026-10-12"), preLaunchNotice("2026-10-05", null)], [null, null]);
  eq("phase: off, announced, live", [dutyPhaseOf("2026-10-05", null), dutyPhaseOf("2026-10-05", "2026-10-12"), dutyPhaseOf("2026-10-12", "2026-10-12")], ["off", "announced", "live"]);
  eq("stakes line", stakesFromLine("2026-10-19"), "Musts carry stakes from Mon 19 Oct");
  eq("lag: 'Duty is settled through …' only when more than 3 days behind today − 2", [dutySettledLine("2026-10-09", "2026-10-14"), dutySettledLine("2026-10-08", "2026-10-14"), dutySettledLine(null, "2026-10-14")], [null, "Duty is settled through Thu 8 Oct", null]);
  eq("owed from: a must open on Tue is owed from Thu 04:00", owedFromLine("2026-10-13"), `Thu ${DAY_EDGE}`);
  eq("labels", [weekdayDateLabel("2026-10-12"), dayMonthLabel("2026-10-05"), formatDebt(12.5), formatDebt(-4.25), formatDebt(20)], ["Mon 12 Oct", "5 Oct", "12.5", "4.3", "20"]);

  const sat = reviewedWeek("2026-10-17")!;
  eq("next week (Saturday): the coming Monday to Sunday", nextWeekDays(sat, "2026-10-17", "2026-10-12"), ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"]);
  const mon = reviewedWeek("2026-10-13")!;
  eq("next week (Tuesday): the rest of this week, from tomorrow", nextWeekDays(mon, "2026-10-13", "2026-10-12"), ["2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
  eq("next week: never a day before the launch day, none without one", [nextWeekDays(sat, "2026-10-17", "2026-10-22").length, nextWeekDays(sat, "2026-10-17", null).length], [4, 0]);
  const declared = new Map<DayKey, RestKind>([
    ["2026-10-19", "REST"],
    ["2026-10-21", "REST"],
    ["2026-10-24", "VACATION"],
    ["2026-10-13", "REST"],
  ]);
  check(`rest cap: a third REST in a life week is refused (${REST_PER_WEEK} a week)`, restRefusalOf("2026-10-23", declared) === `${REST_PER_WEEK} rest days already that week`);
  check("rest cap: re-declaring a day already rest is not counted against itself, and another week's rest does not count", restRefusalOf("2026-10-19", new Map([["2026-10-19", "REST"], ["2026-10-13", "REST"], ["2026-10-14", "REST"]])) === null);
  check("rest cap: vacation days are not REST", restRefusalOf("2026-10-26", new Map([["2026-10-27", "VACATION"], ["2026-10-28", "VACATION"]])) === null);

  // The tour's Today step once Duty is live (F15): within the 160-character budget, the stake and the way back.
  const liveToday = copyText(tourSteps({ keyboard: true, dutyLive: true }).find((s) => s.id === "tasks")!.body);
  check("tour: live Tasks step ≤ 160 characters and says what a miss costs and how it comes back", liveToday.length <= 160 && liveToday === TODAY_DUTY_COPY && /A must you miss is owed; make it up within two days and its streak comes back\./.test(liveToday), `${liveToday.length}: ${liveToday}`);
  check("tour: 'two days' is MAKEUP_RESTORE_DAYS", MAKEUP_RESTORE_DAYS === 2);
  check("tour: before Duty the Tasks step (the board's) is unchanged", copyText(tourSteps({ keyboard: true }).find((s) => s.id === "tasks")!.body) === TODAY_COPY && TODAY_COPY.startsWith("Must, Planned and Habits. Ticking a task pays life XP"));
  check("tour: still seven steps either way", tourSteps({ keyboard: true, dutyLive: true }).length === 7 && tourSteps({ keyboard: false, dutyLive: true }).length === 7);

  const rules = code(read("src/app/today/rules/page.tsx"));
  // Re-pinned for blueprint P29: the Duty cards also take whether the streak multiplier is in force (the missed-must line names it).
  check("rules: Duty's cards only once live; the old 'Not yet in force' card before", /\{dutyLive \? \(\s*<DutyRules edge=\{edge\} streakLive=\{streakLive\} \/>\s*\) : \(\s*<Card title="Not yet in force"/.test(rules));
  check("rules: the pre-launch notice and the lag line", /preLaunchNotice\(today, dutyLaunch\)/.test(rules) && /dutySettledLine\(await loadDutyCursor\(getCurrentUserId\(\)\), today\)/.test(rules));
  check("rules: the Full-day row reads 'paid when the week is judged' once live", /paid when the week is judged, after the kept tracks/.test(rules) && /pays from daily settlement/.test(rules));
  const dutyCard = rules.slice(rules.indexOf("function DutyRules("), rules.indexOf("export default async function RulesPage"));
  let text = "";
  let depth = 0;
  for (const ch of dutyCard.slice(dutyCard.indexOf("return ("))) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0) text += ch;
  }
  const typed = [...text.matchAll(/\d+/g)].map((x) => x[0]);
  check("rules: Duty's cards type no number by hand (every figure from duty-economy and life-grade)", dutyCard.length > 1000 && typed.length === 0, typed.join(", "));
  check("rules: no promise of a knee reconcile (deferred)", !/KNEE_RECONCILE_TOLERANCE/.test(rules) && /that drift is not\s+corrected yet/.test(rules));
  check(
    "rules: the pre-launch Full day no longer offers 'the queue clear' (decision 7: the day-open target, up to the cap)",
    !/queue\s+clear/.test(rules) && /as many cards answered as the\s+day opened with due, up to \{QUEST_CAP\}; nothing due counts as met/.test(rules)
  );
  check(
    "rules: 'Changing a must' names only weakenings an action makes (no 'sending it back to the Inbox')",
    !/sending it back to the Inbox/.test(rules) && /no longer a must, Even on rest days off, or archiving or dropping it/.test(rules)
  );

  const week = code(read("src/app/today/week/page.tsx"));
  check("week: after() runs the one maintenance chain (settle, then judge)", /after\(async \(\) => \{\s*await maybeMaintainLife\(userId\);/.test(week) && !/maybeJudgeWeeks/.test(week));
  // P10 re-pins (decision D13): the run and its card no longer wait for Duty; the placeholder is gone.
  check("week: the runner whenever a week is under review, at ?view=run, with or without Duty", /const review = reviewedWeek\(today\);/.test(week) && /if \(review && \(await searchParams\)\.view === "run"\)/.test(week) && !/dutyLive \? reviewedWeek/.test(week));
  // Re-pinned for the P15 review: the card also names the Sprint step, on the same `sprint` as the step list.
  check("week: the review card with or without Duty; no 'arrives with daily settlement' placeholder", /<ReviewCard week=\{review\} marked=\{marked\} dutyLive=\{dutyLive\} sprint=\{sprint != null\} \/>/.test(week) && !/arrives with daily settlement/.test(week) && !/weekReviewPromise/.test(week));
  check("week: RestDay is read with a fallback (the table ships with Duty's migration)", /Promise\.resolve\(\)\s*\.then\(\(\) =>\s*prisma\.restDay\.findMany\([\s\S]*?\.catch\(\(\) => \[\]\)/.test(week));
  const you = code(read("src/app/you/page.tsx"));
  check("you: after() runs the snapshot, then the maintenance chain", /recordTodaySnapshot\(\);[\s\S]{0,40}finally \{\s*await maybeMaintainLife\(userId\)/.test(you));
  const review = code(read("src/components/home/WeekReview.tsx"));
  check("runner: progress per viewer in localStorage, every access in try/catch", (review.match(/try \{\s*(const raw = )?window\.localStorage\./g) ?? []).length === 2 && /useSyncExternalStore\(/.test(review));
  check("runner: the done marker is written once, on reaching the end", /if \(s === REVIEW_LAST_STEP && !marked\)/.test(review) && (review.match(/markWeekReviewed\(\)/g) ?? []).length === 1);
  check("runner: the owed step reads the board's frozen DutyBoard.owed", /data\.duty\?\.owed \?\? \[\]/.test(review));
  const settings = code(read("src/components/settings/SettingsView.tsx"));
  check("settings: Accept a loss is live from the launch day, wired to setDebtWriteOff; standing rest weekdays stay 'Not yet'", /<AcceptLossRow checked=\{on\} onChange=\{change\}/.test(settings) && /setDebtWriteOff\(next, \{ refresh: true \}\)/.test(settings) && /name="Rest weekdays"\s*when="Not yet"/.test(settings));
  check("settings: setDebtWriteOff is imported from actions/duty (one action, one answer shape)", /import \{ setDebtWriteOff \} from "@\/app\/actions\/duty";/.test(settings) && !/@\/app\/actions\/rituals/.test(settings));
  check(
    "runner: Accept the loss resolves the card as MakeUpCard's 'written-off' (quiet, the miss stays), never as 'repaid'",
    /acceptLoss\(card\.instanceId, REFRESH\), \(\) => wroteOff\(card\)/.test(review) &&
      /function wroteOff\(card: OwedCard\) \{\s*setResolved\(\(r\) => \(\{ \.\.\.r, \[card\.instanceId\]: \{ card, state: "written-off"/.test(review) &&
      !/state: "repaid", line: "Written off/.test(review)
  );
}

// ── §6 Blueprint P10: the review runs without Duty (decision D13) ─────────
async function withoutDuty() {
  console.log("\n── §6 The review without Duty");
  const names = (steps: readonly { n: number; name: string }[]) => steps.map((s) => `${s.n} ${s.name}`);
  // Re-pinned for blueprint P15: the main quest's Sprint step came last, so steps 1–5 kept their numbers; the end is 7.
  eq("steps: six, numbered 1 to 6, the end after them (P15's Sprint last, so 1–5 keep their numbers)", [names(REVIEW_STEPS), REVIEW_LAST_STEP], [["1 The week", "2 Inbox", "3 Goals", "4 Owed", "5 Next week", "6 Sprint"], 7]);
  eq("steps: only Owed is Duty's; only Sprint is the main quest's", [REVIEW_STEPS.filter((s) => s.duty).map((s) => s.name), REVIEW_STEPS.filter((s) => s.quest).map((s) => s.name)], [["Owed"], ["Sprint"]]);
  const live = reviewPlanOf(true);
  const before = reviewPlanOf(false);
  eq("plan, Duty live: all five, settled facts, rest days", [live.steps.map((s) => s.n), live.settledFacts, live.restDays], [[1, 2, 3, 4, 5], true, true]);
  eq("plan, before Duty: the week, inbox, goals and next week; no settled facts, no rest days", [before.steps.map((s) => s.n), before.settledFacts, before.restDays], [[1, 2, 3, 5], false, false]);
  check("plan: a step keeps its own number and name either way", before.steps.every((s) => REVIEW_STEPS[s.n - 1] === s));

  const walk = (dutyLive: boolean) => {
    const plan = reviewPlanOf(dutyLive);
    const out = [reviewStepIn(plan, 1)];
    while (out[out.length - 1] < REVIEW_LAST_STEP && out.length < 10) out.push(reviewStepIn(plan, out[out.length - 1] + 1));
    return out;
  };
  eq("Next and Skip, before Duty (no main quest): 1 → 2 → 3 → 5 → the end (Owed and Sprint never show)", walk(false), [1, 2, 3, 5, 7]);
  eq("Next and Skip, Duty live (no main quest): 1 → 2 → 3 → 4 → 5 → the end", walk(true), [1, 2, 3, 4, 5, 7]);
  eq("clamped either way: 0, 9, 2.5, NaN", [0, 9, 2.5, Number.NaN].map((n) => [reviewStepIn(before, n), reviewStepIn(live, n)]), [[1, 1], [7, 7], [1, 1], [1, 1]]);
  eq(
    "the progress key is unchanged; a stored Owed step reads as Next week before Duty and as Owed once live",
    [weekReviewProgressKey("2026-W42"), reviewStepIn(before, parseReviewStep("4")), reviewStepIn(live, parseReviewStep("4")), reviewStepIn(before, parseReviewStep("5"))],
    ["week-review:2026-W42:step", 5, 4, 5]
  );

  // The launch day injected (null as today's code has it, so a later flip needs no re-pin here; duty-check pins the constant).
  const today = "2026-10-24";
  eq("switch null: Duty is not live, and the run is the four-step plan with Owed absent", [isDutyLaunched(today, null), reviewPlanOf(isDutyLaunched(today, null)).steps.map((s) => s.n)], [false, [1, 2, 3, 5]]);
  eq("a launch day: all five from it, four before it", [reviewPlanOf(isDutyLaunched(today, "2026-10-19")).steps.length, reviewPlanOf(isDutyLaunched(today, "2026-10-26")).steps.length], [5, 4]);
  eq("window: the run opens Saturday to Wednesday without Duty, as before (§1)", [reviewedWeek(today)?.weekKey ?? null, reviewedWeek("2026-10-22")], ["2026-W43", null]);
  eq("end before life counts: no card promised", REVIEW_BEFORE_LIFE_TEXT, "Weeks are judged once life counts");

  // The runner, rendered: the progress counts only the steps that run (WeekRunner imports today.css; Node can't load CSS).
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  const { WeekRunner } = await import("../src/components/today/m2/WeekRunner");
  const runner = (step: number, steps?: readonly { n: number; name: string }[]) =>
    renderToStaticMarkup(createElement(WeekRunner, { step, steps, focus: false, exitHref: "/today", onNext: () => {}, onSkip: () => {} } as Parameters<typeof WeekRunner>[0], "x"));
  const segsOf = (html: string) => (/<div class="segs tall"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1].match(/<i\b/g) ?? []).length;
  const two = runner(2, before.steps);
  check("runner, before Duty: step 2 reads '2 of 4', its label names it, four segments", two.includes(">2 of 4<") && two.includes('aria-label="Step 2 of 4: Inbox"') && segsOf(two) === 4, two.slice(0, 400));
  const fifth = runner(5, before.steps);
  check("runner, before Duty: Next week is '4 of 4' and its button is Finish", fifth.includes(">4 of 4<") && fifth.includes('aria-label="Step 4 of 4: Next week"') && />Finish</.test(fifth));
  const end = runner(6, before.steps);
  check("runner, before Duty: the end reads Done, with no Skip", end.includes(">Done<") && end.includes('aria-label="Weekly review done"') && !/>Skip</.test(end));
  const owed = runner(4);
  check("runner, default (every step, /dev/style): Owed is '4 of 6', six segments", owed.includes(">4 of 6<") && owed.includes('aria-label="Step 4 of 6: Owed"') && segsOf(owed) === 6);
  check("runner, Duty live: Finish only on Next week", />Next</.test(runner(4, live.steps)) && />Finish</.test(runner(5, live.steps)));

  // Source guards: the page, the runner's wiring and the action.
  const page = code(read("src/app/today/week/page.tsx"));
  check("page: the plan is reviewPlanOf(dutyLive)", /const plan = reviewPlanOf\(dutyLive\);/.test(page));
  check(
    "page: before Duty the run reads only its done marker (readReview, Duty's facts, only with settled facts)",
    /plan\.settledFacts \? readReview\(userId, review\) : null/.test(page) && /plan\.settledFacts \? false : readMarked\(userId, review\)/.test(page) && /marked=\{read \? read\.marked : markedBefore\}/.test(page)
  );
  check("page: rest days are offered only with the plan's rest days", /if \(read && plan\.restDays\) \{/.test(page) && /restNote=\{restNote\}/.test(page));
  check("page: the runner is told whether Duty is live", /dutyLive=\{dutyLive\}\s*stepOne=/.test(page));
  const stepOne = page.slice(page.indexOf("function StepOne("), page.indexOf("function DutyStandings("));
  const noFacts = stepOne.slice(stepOne.indexOf("if (!facts) {"), stepOne.indexOf("const head ="));
  check(
    "step 1 before Duty: no settled figure (no musts tally, days or Duty XP), no chip; each must's streak and the last judged week",
    noFacts.length > 100 && !/mustTallyLine|dutyXpLine|shownUp|freezesUsed|<Chip\b/.test(noFacts) && /<DutyStandings duties=\{duties\} live=\{live\} \/>/.test(noFacts) && /\{lastWeek && <LastWeekCard week=\{lastWeek\} today=\{today\} \/>\}/.test(noFacts)
  );
  // While Duty is off the musts are the daily quests (D14; Today's lane says so): the review names them so, not "duties".
  const standings = page.slice(page.indexOf("function DutyStandings("), page.indexOf("function DutyStandings(") + 900);
  check(
    "step 1 names the musts as Today does: 'Each daily quest, as of today' before Duty, 'Each duty' only once it is live; the steps list says 'each daily quest's streak'",
    /aria-label=\{live \? "Each duty's streak" : "Each daily quest's streak"\}/.test(standings) &&
      /\{live \? "Each duty, as of today" : "Each daily quest, as of today"\}/.test(standings) &&
      /audit=\{audit\} today=\{today\} live=\{dutyLive\} \/>\}/.test(page) &&
      /"The last judged week, kept or not per track with the reason; each daily quest's streak\."/.test(page) &&
      !/each duty's streak/.test(page)
  );
  // Re-pinned for the P15 review: the Sprint row only when the main quest's sprint has something to show (sprintStepOf).
  check(
    "steps list: built from the plan, so before Duty there is no Owed row, and with no sprint to show no Sprint row (P15)",
    /const steps = reviewPlanOf\(live, sprint\)\.steps;/.test(page) && /\$\{STEP_COUNT\[steps\.length\]\} steps, each skippable/.test(page) && /<StepsList live=\{dutyLive\} sprint=\{sprint != null\} \/>/.test(page)
  );
  const review = code(read("src/components/home/WeekReview.tsx"));
  check("runner wiring: the step shown and every move go through reviewStepIn (Owed skipped before Duty)", /const step = reviewStepIn\(plan, chosen \?\? stored \?\? 1\);/.test(review) && /const s = reviewStepIn\(plan, next\);/.test(review) && /steps=\{plan\.steps\}/.test(review));
  check("runner wiring: step 5's rest days only with the plan's rest days; the capacity always", /\{!plan\.restDays \? null : props\.rest\.length > 0 \? \(/.test(review) && /<CapacityPanel/.test(review));
  // The inbox step runs for everyone now (D13), so it says what the daily quests' cap did, as Today does (D14).
  check(
    "inbox step: a must clarified past the cap says it is an ordinary task now, near it the warning (mustNoticeOf, Today's words); Drop's Undo says how many a must brought back makes",
    /\(v\) => \{\s*if \(choice === "drop"\)[^\n]*\n\s*if \(v\.mustNote\) setNotice\(mustNoticeOf\(title, v\.mustNote\)\);/.test(review) &&
      /if \(v\.mustNote\) setNotice\(restoredNoticeOf\(d\.title, v\.mustNote\)\);/.test(review) &&
      /\{notice && \(/.test(review)
  );
}

// ── §7 Blueprint P15: the main quest's Sprint step (D11, D12) ─────────────
function sprintStep() {
  console.log("\n── §7 The Sprint step (P15)");
  const names = (steps: readonly { n: number; name: string }[]) => steps.map((s) => `${s.n} ${s.name}`);
  const beforeQ = reviewPlanOf(false, true);
  const liveQ = reviewPlanOf(true, true);
  eq(
    "plan with a sprint to show: Sprint runs after Next week, before Duty and once it is live; plan.sprint says so; none without one",
    [names(beforeQ.steps), names(liveQ.steps), beforeQ.sprint, reviewPlanOf(false).sprint, reviewPlanOf(true).steps.some((s) => s.quest)],
    [["1 The week", "2 Inbox", "3 Goals", "5 Next week", "6 Sprint"], ["1 The week", "2 Inbox", "3 Goals", "4 Owed", "5 Next week", "6 Sprint"], true, false, false]
  );
  const walk = (plan: ReturnType<typeof reviewPlanOf>) => {
    const out = [reviewStepIn(plan, 1)];
    while (out[out.length - 1] < REVIEW_LAST_STEP && out.length < 10) out.push(reviewStepIn(plan, out[out.length - 1] + 1));
    return out;
  };
  eq(
    "Next and Skip with a sprint to show: 1 → 2 → 3 → 5 → 6 → the end (before Duty); a stored Sprint step reads as the end without one",
    [walk(beforeQ), reviewStepIn(reviewPlanOf(false), parseReviewStep("6")), reviewStepIn(beforeQ, parseReviewStep("6"))],
    [[1, 2, 3, 5, 6, 7], 7, 6]
  );

  // The reviewed week's share (lib/main-quest sprintReviewOf): this week's live count on Saturday and Sunday, the stored line otherwise.
  const MON = "2026-10-19" as DayKey;
  const current = { weekStart: MON, state: "OPEN" as const, share: sprintShareOf(MON, 3, 5, "2026-10-25") };
  eq(
    "Sunday: the week under way, its live count 'provisional · final Wed 04:00' (never a verdict)",
    sprintReviewOf(MON, "2026-10-25", current as never, []),
    { weekStart: MON, label: "Week of 19 Oct", share: { status: "provisional", done: 3, total: 5, line: "provisional · final Wed 04:00" }, held: false }
  );
  eq("Saturday: the same week, still live (no words after the count)", sprintShareOf(MON, 2, 5, "2026-10-24"), { status: "live", done: 2, total: 5, line: null });
  const pastUnsettled = { weekStart: MON, settled: false, done: 0, total: 0 };
  const pastSettled = { weekStart: MON, settled: true, done: 4, total: 5 };
  eq(
    "Monday and Tuesday: the week just ended reads 'provisional · final Wed 04:00' with no figure (its results are not written); Wednesday on, the written figures, 'final'",
    [sprintReviewOf(MON, "2026-10-26", null, [pastUnsettled]).share, sprintReviewOf(MON, "2026-10-27", null, [pastUnsettled]).share, sprintReviewOf(MON, "2026-10-28", null, [pastSettled]).share],
    [
      { status: "provisional", done: null, total: null, line: "provisional · final Wed 04:00" },
      { status: "provisional", done: null, total: null, line: "provisional · final Wed 04:00" },
      { status: "final", done: 4, total: 5, line: "final" },
    ]
  );
  eq(
    "Wednesday before the chain has written it: 'still settling', no figure; no sprint that week: no share",
    [sprintReviewOf(MON, "2026-10-28", null, [pastUnsettled]).share?.line, sprintReviewOf(MON, "2026-10-28", null, []).share],
    ["still settling", null]
  );
  check(
    "no verdict before Wednesday 04:00: the finaliser writes a week only once isQuestWeekFinal(its end, today), Wednesday for a Sunday; a live count is never 'final'",
    !isQuestWeekFinal("2026-10-25", "2026-10-25") &&
      !isQuestWeekFinal("2026-10-25", "2026-10-27") &&
      isQuestWeekFinal("2026-10-25", "2026-10-28") &&
      SPRINT_FINAL_AT === "Wed 04:00" &&
      ["2026-10-19", "2026-10-25", "2026-10-27", "2026-10-28", "2026-11-02"].every((d) => sprintShareOf(MON, 5, 5, d as DayKey).status !== "final") &&
      /return isQuestWeekFinal\(to, today\) \? \[\{ row, set, win, closedDay, to \}\] : \[\];/.test(code(read("src/lib/roadmap-quests-server.ts")))
  );
  const mq = code(read("src/lib/main-quest.ts"));
  check("lib/main-quest writes nothing and reads nothing (no Prisma, no server import, no clock)", !/prisma|-server"|new Date\(|Date\.now|Math\.random/.test(mq));

  // The P15 review: the step runs only when it has something to show (sprintStepOf), one predicate for the run, the step
  // list and the card. While ROADMAP_GOALS_LIVE is off no milestone starts, so a planned quest never grows an empty step.
  const quest = (over: Partial<MainQuest>): MainQuest => ({
    state: "ACTIVE",
    roadmapId: "rm1",
    title: "Trade for a living",
    href: "/you/roadmap",
    milestone: { id: "ms2", ord: 2, of: 6, title: "Familiar with the basics", titleClass: null, titleStruck: [], status: "STARTED", percent: 42, dueDay: "2026-11-08" },
    line: "42% of the way · due Sun 8 Nov",
    startable: false,
    suggest: true,
    sprint: null,
    ...over,
  });
  const sprintOfState = (state: "OPEN" | "HELD" | "PAST_DUE", weekStart: DayKey = MON): Sprint => ({
    milestoneId: "ms2",
    milestoneOrd: 2,
    weekStart,
    weekEnd: addDays(weekStart, 6),
    state,
    done: 1,
    total: state === "OPEN" ? 3 : 0,
    rows: [],
    share: sprintShareOf(weekStart, 1, state === "OPEN" ? 3 : 0, "2026-10-24"),
  });
  const planned = quest({ state: "PLANNED", line: "Milestone 1 is planned.", milestone: { ...quest({}).milestone!, id: "ms1", ord: 1, status: "PLANNED", percent: null } });
  eq(
    "step runs only with something to show: none for no quest, a planned quest with no sprint yet (the switch off: every review today), a draft, or a past-due week with no stored line",
    [
      sprintStepOf(quest({ state: "NONE", roadmapId: null, milestone: null }), MON, "2026-10-24", []),
      sprintStepOf(planned, MON, "2026-10-24", []),
      sprintStepOf(planned, MON, "2026-10-26", []),
      sprintStepOf(quest({ state: "DRAFT", milestone: null }), MON, "2026-10-24", []),
      sprintStepOf(quest({ state: "PAST_DUE", sprint: sprintOfState("PAST_DUE") }), MON, "2026-10-24", []),
    ],
    [null, null, null, null, null]
  );
  const open = sprintStepOf(quest({ sprint: sprintOfState("OPEN") }), MON, "2026-10-24", []);
  const held = sprintStepOf(quest({ sprint: sprintOfState("HELD") }), MON, "2026-10-24", []);
  const lastWeek = sprintStepOf(planned, MON, "2026-10-26", [pastUnsettled]);
  const thisOnly = sprintStepOf(quest({ sprint: sprintOfState("OPEN", "2026-10-26") }), MON, "2026-10-27", []);
  eq(
    "…and it runs for this week's sprint under way, a held week ('held this week', never 'no sprint'), a reviewed week with a stored line (a planned next milestone after a reached one), or this week's sprint when the reviewed week had none ('No sprint for this quest that week.')",
    [open && sprintReviewLine(open.reviewed), held && sprintReviewLine(held.reviewed), held?.reviewed.held, lastWeek && sprintReviewLine(lastWeek.reviewed), thisOnly && sprintReviewLine(thisOnly.reviewed)],
    ["1 of 3 done", SPRINT_HELD_LINE, true, "provisional · final Wed 04:00", NO_SPRINT_LINE]
  );
  eq(
    "the line's words: the written figures and 'final'; a held week; no sprint names the quest (another goal's sprint is not this one's)",
    [sprintReviewLine({ weekStart: MON, label: "Week of 19 Oct", share: { status: "final", done: 4, total: 5, line: "final" }, held: false }), SPRINT_HELD_LINE, NO_SPRINT_LINE],
    ["4 of 5 done · final", "held this week", "No sprint for this quest that week."]
  );
  eq(
    "past sprints are read only for a goal that may have run one (not none, a draft or an older plan)",
    [quest({}), planned, quest({ state: "PAUSED" }), quest({ state: "DONE" }), quest({ state: "NONE", roadmapId: null }), quest({ state: "DRAFT" }), quest({ state: "LEGACY" })].map(readsPastSprints),
    [true, true, true, true, false, false, false]
  );

  // The runner and the page.
  const review = code(read("src/components/home/WeekReview.tsx"));
  const page = code(read("src/app/today/week/page.tsx"));
  const body = code(read("src/components/home/SprintStepBody.tsx"));
  check(
    "runner: the plan is reviewPlanOf(dutyLive, sprint != null): the Sprint step runs only when sprintStepOf found something to show",
    /const plan = useMemo\(\(\) => reviewPlanOf\(dutyLive, sprint != null\), \[dutyLive, sprint\]\);/.test(review)
  );
  const at = review.indexOf("} else if (step === 6 && sprint) {");
  const six = at < 0 ? "" : review.slice(at, review.indexOf("} else {", at));
  check(
    "runner: step 6 is SprintStepBody, read only (no write, no tick, no Start): the quest, its milestone (MilestoneTitle: the title's chip and struck numbers), the reviewed week's line, this week's rows with their count lines, the note, one link to its roadmap",
    /<SprintStepBody sprint=\{sprint\} eyebrow=\{WEEK_STEPS\[5\]\} \/>/.test(six) &&
      !/act\(|completeTask|startMilestone|Start milestone|onClick/.test(six + body) &&
      !/useState|useEffect|"use client"/.test(body) &&
      /<h1>\{quest\.title \?\? MAIN_QUEST\}<\/h1>/.test(body) &&
      /<MilestoneTitle m=\{\{ head: milestoneHeadOf\(m\), title: m\.title\.trim\(\) \? m\.title : "", titleClass: m\.titleClass, titleStruck: m\.titleStruck \}\} \/>/.test(body) &&
      /<span>\{sprintReviewLine\(reviewed\)\}<\/span>/.test(body) &&
      /\{r\.countLine\}/.test(body) &&
      /\{r\.done && <Chip tone="kept">Done<\/Chip>\}/.test(body) &&
      /\{SPRINT_STEP_NOTE\}/.test(body) &&
      /<Button variant="secondary" href=\{quest\.href\}>\s*Open roadmap\s*<\/Button>/.test(body)
  );
  check(
    "page: one read for the step (the main quest's card, its own week, its past sprints only when it may have run one), sprintStepOf over it, and the run, the step list and the card all key on it",
    /const card = await loadMainQuestCard\(userId, now\)\.catch\(\(\) => null\);/.test(page) &&
      /const quest = mainQuestOf\(card, await loadMainQuestWeek\(userId, now, card\)\.catch\(\(\) => null\), today\);/.test(page) &&
      /const past = readsPastSprints\(quest\) \? await loadPastWeeks\(userId, quest\.roadmapId, today\)\.catch\(\(\) => \[\]\) : \[\];/.test(page) &&
      /return sprintStepOf\(quest, review\?\.monday \?\? weekStartKeyOf\(today\), today, past\);/.test(page) &&
      // Re-pinned for blueprint P32: the run's wave also reads next week's calibration (step 5's Next week card).
      /const \[read, markedBefore, data, audit, sprint(?:, calibrated)?\] = await Promise\.all\(\[/.test(page) &&
      /const \[marked, decisionRows, audit, sprint\] = await Promise\.all\(\[/.test(page) &&
      /sprint=\{sprint\}/.test(page) &&
      /<StepsList live=\{dutyLive\} sprint=\{sprint != null\} \/>/.test(page) &&
      /<ReviewCard week=\{review\} marked=\{marked\} dutyLive=\{dutyLive\} sprint=\{sprint != null\} \/>/.test(page) &&
      !/loadAimCard\b|quest\.state !== "NONE"/.test(page)
  );
  check(
    "page: the card's words name only the steps that run, counted from the plan (the Sprint only with the step)",
    /if \(sprint\) parts\.push\("your main quest's sprint"\);/.test(page) && /const count = STEP_COUNT\[reviewPlanOf\(dutyLive, sprint\)\.steps\.length\];/.test(page) && /`\$\{count\} short steps, each skippable: /.test(page)
  );
  check("page: the Duty plan the reads use is unchanged (reviewPlanOf(dutyLive) for the settled facts and rest days)", /const plan = reviewPlanOf\(dutyLive\);/.test(page));
}

/** The Sprint step rendered (SprintStepBody, after the runner's CSS stub): the reviewed week's line, the rows, a Gemini title's chip. */
async function sprintStepRendered() {
  const { SprintStepBody } = await import("../src/components/home/SprintStepBody");
  const MON = "2026-10-19" as DayKey;
  const share = sprintShareOf(MON, 1, 2, "2026-10-25");
  const step = {
    quest: {
      state: "ACTIVE" as const,
      roadmapId: "rm1",
      title: "Trade for a living",
      href: "/you/roadmap",
      milestone: { id: "ms2", ord: 2, of: 6, title: "Backtest 20 setups", titleClass: "DRAFT" as const, titleStruck: [[9, 11]] as [number, number][], status: "STARTED" as const, percent: 42, dueDay: "2026-11-08" },
      line: "42% of the way · due Sun 8 Nov",
      startable: false,
      suggest: true,
      sprint: {
        milestoneId: "ms2",
        milestoneOrd: 2,
        weekStart: MON,
        weekEnd: addDays(MON, 6),
        state: "OPEN" as const,
        done: 1,
        total: 2,
        rows: [
          { kind: "RAISE" as const, label: "Bring 3 cards to level 6+", count: 3, progress: 3, unit: "card" as const, done: true, countLine: "3 of 3 cards · done", templateId: null },
          { kind: "PRACTICE" as const, label: "Backtest · 3 sessions × 30 min", count: 3, progress: 1, unit: "session" as const, done: false, countLine: "1 of 3 sessions", templateId: "hab1" },
        ],
        share,
      },
    },
    reviewed: sprintReviewOf(MON, "2026-10-25", null, []),
  };
  step.reviewed = { ...step.reviewed, share, held: false };
  const html = renderToStaticMarkup(createElement(SprintStepBody, { sprint: step, eyebrow: "Sprint" })).replace(/<!-- -->/g, "");
  check(
    "the Sprint step, rendered: the quest, 'Milestone 2 of 6 · Backtest <s>20</s> setups' with Gemini's chip, the reviewed week 'provisional · final Wed 04:00', the rows with their count lines (Done only where the server says), the note, one link and nothing to press",
    html.includes("<h1>Trade for a living</h1>") &&
      html.includes('<p class="t-meta">Milestone 2 of 6 · Backtest <s>20</s> setups <span class="rm-pv rm-pv-draft mq-pv">Gemini suggestion · not checked</span></p>') &&
      html.includes("<b>Week of 19 Oct</b><span>1 of 2 done · provisional · final Wed 04:00</span>") &&
      html.includes("<b>Backtest · 3 sessions × 30 min</b><span>1 of 3 sessions</span>") &&
      (html.match(/>Done</g) ?? []).length === 1 &&
      html.includes(SPRINT_STEP_NOTE.replace(/'/g, "&#x27;")) &&
      (html.match(/<a\b/g) ?? []).length === 1 &&
      !/<button\b|<input\b/.test(html) &&
      !/\b(missed|failed|verdict)\b|owed|danger/i.test(html.replace(SPRINT_STEP_NOTE.replace(/'/g, "&#x27;"), "")),
    html.slice(0, 400)
  );
}

void withoutDuty()
  .then(async () => {
    sprintStep();
    await sprintStepRendered();
  })
  .then(
  () => {
    console.log(`\nrituals-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
