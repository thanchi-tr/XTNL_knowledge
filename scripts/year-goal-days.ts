/**
 * Whole years of a goal's days, lived one by one through the app's own rules (year-goal-line.ts), with few written steps or
 * none: what a person reads on the days nobody wrote one for. Pure: no AI, no database. What the second review of 2027-01-03
 * found that no single day shows: sessions that grew to fourteen hours or shrank to half a kilometre, one text for weeks,
 * a step that hurt brought back, boards ordered twice.
 *   npx tsx scripts/year-goal-days.ts [1/3]     a part of the many years of a body, to run side by side (never an even number: every second life is of one sort); none: all of them
 */
import "./_no-model";
import { addDays } from "../src/lib/life-day";
import * as Y from "../src/lib/year-goal";
import { makeMonths, minutesOn, type Load } from "../src/lib/year-goal";
import { anotherOn, lineOf, TOO_HARD, type Tick } from "../src/lib/year-goal-line";
import { aimAhead, bodyLoads, monthAim, pacedOf, spanOf, stepOf, type GoalRow, type MonthRow, type StepRow } from "../src/lib/year-goal-view";

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = "") => { if (ok) passed++; else failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)?.slice(0, 700)}`}`); };

type Said = "RIGHT" | "HARD" | "EASY" | "HURT" | null;
interface Life {
  kind: string; days: number[]; hours: number; unit?: string; from?: number | null; to?: number | null; figures?: (no: number) => number | null;
  /** Months in which six steps of its own are written, and how many of them. */
  own?: Record<number, number>;
  say?: (title: string, day: string, extra: string | null) => Said;
  /** Left open: "ran out of time". */
  open?: (title: string) => boolean;
  others?: (day: string) => Load[];
  until?: string;
}
interface Day { day: string; what: string; title: string; text: string; amount: number | null; unit: string; minutes: number }

function live(l: Life): { days: Day[]; proofs: string[]; own: Load[] } {
  const frame = { kind: l.kind, name: "It", activity: l.kind === "BODY" ? "run" : "", result: "r", because: "b", proof: "Show it once.", unit: l.unit ?? "", startFigure: l.from ?? null, yearFigure: l.to ?? null, needs: [], limits: [], material: [] };
  let goal = { id: "g", userId: "u", year: 2027, slot: 0, words: "w", reason: "", level: "", limits: "", hoursPerWeek: l.hours, days: l.days, answers: [], questions: [], phase: "LIVE", state: "LIVE", frame, quarters: [], fieldName: null, fieldId: null, fromDay: "2027-01-02", toDay: "2027-12-31", rev: 1, away: [], staleAt: null, rewroteDay: null, hurtAt: null, hideWords: false, muted: false, createdAt: new Date("2027-01-01T00:00:00Z") } as unknown as GoalRow;
  let months = makeMonths(2027, "2027-01-02", pacedOf(goal)).map((m) => { const a = { title: `M${m.no}`, result: "r", because: "b", proof: `Show part ${m.no}.`, figure: l.figures ? l.figures(m.no) : l.from != null && l.to != null ? l.from + ((l.to - l.from) * m.no) / 12 : null }; return { id: `m${m.no}`, goalId: "g", no: m.no, quarter: m.quarter, closes: m.closes, fromDay: m.from, toDay: m.to, draft: a, full: { ...a, parts: ["a", "b", "c"], spare: { title: "Spare", do: "The spare of the month.", rightWhen: "r", because: "b", tip: "" } }, state: "PLANNED", tries: [], taskTry: 0, openDay: null, cardIds: [], cardsAt: null } as unknown as MonthRow; });
  let steps: StepRow[] = [];
  const ticks: Tick[] = [];
  const days: Day[] = [];
  const proofs: string[] = [];
  for (let d = "2027-01-02"; d <= (l.until ?? "2027-12-31"); d = addDays(d, 1)) {
    const now = new Date(`${d}T00:00:00Z`);
    const m = months.find((x) => x.fromDay <= d && d <= x.toDay)!;
    if (d === m.fromDay) for (let i = 0; i < (l.own?.[m.no] ?? 0); i++) { const n = (steps.at(-1)?.n ?? 0) + 1; steps.push({ id: `s${n}`, goalId: "g", n, monthNo: m.no, rev: 1, body: { title: `Step ${n}`, do: `Do the work of number ${n}.`, rightWhen: "r", because: "b", tip: "", part: "a", load: null, batch: 1 }, minutes: 60, state: "WAITING", extra: null, taskTry: 0, openDay: null, doneDay: null, small: 0, said: null, recorded: "", note: "" } as unknown as StepRow); }
    const walk = () => { const r = lineOf({ goal, months, steps, others: l.others?.(d) ?? [], share: 1 }, ticks, d, now); goal = r.goal; months = r.months; steps = r.steps; if (r.made) steps.push({ ...r.made, id: `s${r.made.n}`, goalId: "g", doneDay: null, small: 0, said: null, recorded: "", note: "" } as unknown as StepRow); return r; };
    const r = walk();
    if (!r.want || r.want.day !== d) continue;
    ticks.push({ key: r.want.key, state: "DONE", day: d });
    if (r.want.kind === "proof") {
      const no = r.want.month.no;
      proofs.push(d);
      months = months.map((x) => (x.no === no ? { ...x, tries: [{ day: d, passed: true, figure: "" }] } : x));
      continue;
    }
    const n = r.want.step.n;
    const s = steps.find((x) => x.n === n)!;
    const b = stepOf(s)!;
    const said = l.say ? l.say(b.title, d, s.extra) : "RIGHT";
    days.push({ day: d, what: s.extra ?? "OWN", title: b.title, text: b.do, amount: b.load?.amount ?? null, unit: b.load?.unit ?? "", minutes: minutesOn({ hoursPerWeek: l.hours, days: l.days, times: pacedOf(goal).times }, d) });
    steps = steps.map((x) => (x.n === n ? { ...x, said, ...(l.open?.(b.title) ? { body: { ...(x.body as object), open: true } } : {}) } as StepRow : x));
  }
  return { days, proofs, own: days.flatMap((x) => (x.amount === null ? [] : [{ day: x.day, amount: x.amount, unit: x.unit, effort: "EASY" } as Load])) };
}
const top = (x: { days: Day[] }, from: number, to = from): number => Math.max(...x.days.filter((d) => Number(d.day.slice(5, 7)) >= from && Number(d.day.slice(5, 7)) <= to).map((d) => d.amount ?? 0));
/** But for the very first, which is small on purpose: nobody knows yet what the body can do. */
const low = (x: { days: Day[] }, from: number, to = from): number => Math.min(...x.days.slice(1).filter((d) => Number(d.day.slice(5, 7)) >= from && Number(d.day.slice(5, 7)) <= to).map((d) => d.amount ?? Infinity));
/** The longest run of days with one text. */
const same = (days: readonly Day[]): number => { let most = 0; let run = 0; for (const [i, d] of days.entries()) { run = i && days[i - 1].text === d.text ? run + 1 : 1; most = Math.max(most, run); } return most; };

// ── A body ──
for (const [name, l] of Object.entries<Partial<Life>>({
  "5 km from 30 to 24 minutes": { unit: "min", from: 30, to: 24 },
  "90 to 80 kg": { unit: "kg", from: 90, to: 80 },
  "a 400 m from 90 to 75 seconds": { unit: "sec", from: 90, to: 75 },
  "no figure at all": {},
  "minutes, and no figure of them": { unit: "min" },
  "20 to 100 press-ups, counted in nothing we know": { unit: "press-ups", from: 20, to: 100 },
})) {
  const y = live({ kind: "BODY", days: [1, 3, 6], hours: 3, ...l });
  check(`${name}: no session longer than its day, and none that withers`, y.days.every((d) => d.amount !== null && (d.unit !== "min" || d.amount <= d.minutes)) && low(y, 7, 12) >= 15, [top(y, 1), top(y, 6), top(y, 12), low(y, 7, 12)]);
  check(`${name}: a test every month from the first`, y.proofs.length === 12 && y.proofs[0] < "2027-02-15", y.proofs);
}
{
  const km = live({ kind: "BODY", days: [1, 3, 6], hours: 4, unit: "km", from: 5, to: 15 });
  check("a runner of three days gets to the distance, and its tests open", top(km, 11, 12) >= 14 && top(km, 12) <= 16.6 && km.proofs.length >= 11, [top(km, 1), top(km, 6), top(km, 12), km.proofs.length]);
  const sunday = live({ kind: "BODY", days: [7], hours: 2, unit: "km", from: 10, to: 14 });
  check("a runner of Sundays only grows too", low(sunday, 1, 12) >= 6 && top(sunday, 10, 12) >= 13 && sunday.proofs.length >= 9, [low(sunday, 1, 12), top(sunday, 3), top(sunday, 12), sunday.proofs.length]);
  const hard = (d: string): Load[] => Array.from({ length: 40 }, (_, i) => addDays(d, 1 - i)).filter((x) => [1, 3, 6].includes(((new Date(`${x}T00:00:00Z`).getUTCDay() + 6) % 7) + 1)).map((day) => ({ day, amount: 8, unit: "km", effort: "HARD" }) as Load);
  const beside = live({ kind: "BODY", days: [2, 4, 7], hours: 3, unit: "km", from: 10, to: 14, others: hard });
  check("between another goal's hard days it stays easy, and holds", low(beside, 1, 12) >= 3 && low(beside, 10, 12) >= low(beside, 3, 4) - 0.01, [low(beside, 1), low(beside, 4), low(beside, 12), beside.proofs.length]);
}

// ── A body that aches, skips, swaps and gets well: the same rules, with written weeks and without ──
interface Body { days: number[]; unit: string; from: number; to: number; written?: boolean; ache?: [string, string]; skip?: (day: string) => boolean; swap?: boolean; until?: string }
interface Sess { day: string; what: string; amount: number; effort: string; minutes: number; swappedFor?: number }
function train(l: Body): { s: Sess[]; proofs: { day: string; figure: number }[] } {
  const frame = { kind: "BODY", name: "It", activity: "run", result: "r", because: "b", proof: "Show it once.", unit: l.unit, startFigure: l.from, yearFigure: l.to, needs: [], limits: [], material: [] };
  let goal = { id: "g", userId: "u", year: 2027, slot: 0, words: "w", reason: "", level: "", limits: "", hoursPerWeek: l.days.length * 2, days: l.days, answers: [], questions: [], phase: "LIVE", state: "LIVE", frame, quarters: [], fromDay: "2027-01-02", toDay: "2027-12-31", rev: 1, away: [], staleAt: null, rewroteDay: null, hurtAt: null, createdAt: new Date("2027-01-01T00:00:00Z") } as unknown as GoalRow;
  const p = pacedOf(goal);
  let months = makeMonths(2027, "2027-01-02", p).map((m) => { const a = { title: `M${m.no}`, result: "r", because: "b", proof: `Show part ${m.no}.`, figure: l.from + ((l.to - l.from) * m.no) / 12 }; return { id: `m${m.no}`, goalId: "g", no: m.no, quarter: m.quarter, closes: m.closes, fromDay: m.from, toDay: m.to, draft: a, full: { ...a, parts: ["a", "b", "c"] }, state: "PLANNED", tries: [], taskTry: 0, openDay: null } as unknown as MonthRow; });
  let steps: StepRow[] = [];
  const ticks: Tick[] = [];
  const s: Sess[] = [];
  const proofs: { day: string; figure: number }[] = [];
  const put = (o: object) => { const n = (steps.at(-1)?.n ?? 0) + 1; steps.push({ id: `s${n}`, goalId: "g", n, rev: 1, minutes: 60, state: "WAITING", extra: null, taskTry: 0, openDay: null, doneDay: null, small: 0, said: null, recorded: "", note: "", ...o } as unknown as StepRow); };
  for (let d = "2027-01-02"; d <= (l.until ?? "2027-12-31"); d = addDays(d, 1)) {
    const now = new Date(`${d}T00:00:00Z`);
    const m = months.find((x) => x.fromDay <= d && d <= x.toDay)!;
    const hurts = l.ache !== undefined && l.ache[0] <= d && d <= l.ache[1];
    // Well again: what was written before is written anew, as the app has it.
    if (goal.hurtAt && !hurts) steps = steps.map((x) => (x.state === "WAITING" ? { ...x, state: "DROPPED" } : x) as StepRow);
    goal = { ...goal, hurtAt: hurts ? (goal.hurtAt ?? now) : null };
    if (l.written && !hurts && !steps.some((x) => x.state === "WAITING" || (x.state === "OPEN" && !x.extra))) {
      const practice = Y.practiceDays(spanOf(m), p);
      const test = Y.proofDayOf(spanOf(m), p, 0);
      const on = practice.filter((x) => x >= d && x < (test ?? "9")).slice(0, 6);
      const ahead = aimAhead(months, m.no).month;
      if (on.length) Y.sessionsFor(on, bodyLoads(goal, months, steps), [], l.unit as Y.LoadUnit, l.from, l.days.length, practice, Y.sessionAim(frame, (ahead && monthAim(ahead)?.figure) ?? null, 120), false, test)
        .forEach((x, i) => put({ monthNo: m.no, body: { title: Y.bodyTitle("run", x), do: `W ${x.amount}`, rightWhen: "r", because: "b", tip: "", part: "a", load: x, batch: 1, day: on[i] } }));
    }
    const walk = () => { const r = lineOf({ goal, months, steps, others: [], share: 0 }, ticks, d, now); goal = r.goal; months = r.months; steps = r.steps; if (r.made) put({ ...r.made }); return r.want; };
    let want = walk();
    if (!want || want.day !== d) continue;
    let was: number | undefined;
    if (l.swap && want.kind === "step" && want.step.extra === "SPARE") {
      const n = want.step.n;
      was = stepOf(steps.find((x) => x.n === n)!)!.load!.amount;
      steps = steps.map((x) => (x.n === n ? { ...x, state: "DROPPED", openDay: null, note: `${anotherOn(d)}: ${TOO_HARD}` } : x) as StepRow);
      want = walk();
      if (!want || want.day !== d) continue;
    }
    if (want.kind === "proof") {
      const { id } = want.month;
      proofs.push({ day: d, figure: monthAim(want.month)!.figure! });
      ticks.push({ key: want.key, state: "DONE", day: d });
      months = months.map((x) => (x.id === id ? { ...x, tries: [{ day: d, passed: true, figure: "" }] } : x));
      steps = steps.map((x) => (x.state === "WAITING" ? { ...x, state: "DROPPED" } : x) as StepRow);
      walk();
      continue;
    }
    const b = stepOf(steps.find((x) => x.n === (want as { step: { n: number } }).step.n)!)!;
    if (l.skip?.(d)) { ticks.push({ key: want.key, state: "GONE", day: null }); walk(); continue; }
    s.push({ day: d, what: want.step.extra ?? "OWN", amount: b.load!.amount, effort: b.load!.effort, minutes: 120, ...(was === undefined ? {} : { swappedFor: was }) });
    ticks.push({ key: want.key, state: "DONE", day: d });
    walk();
  }
  return { s, proofs };
}
{
  const hash = (t: string): number => { let x = 2166136261; for (const c of t) x = Math.imul(x ^ c.charCodeAt(0), 16777619); x = Math.imul(x ^ (x >>> 13), 0x5bd1e995); return ((x ^ (x >>> 15)) >>> 0) / 2 ** 32; };
  const WEEKS = [[1, 2, 3, 4, 5, 6, 7], [1, 2, 4, 6, 7], [1, 2, 4, 6], [1, 3, 6], [3, 7], [7]];
  const UNITS = [{ unit: "km", from: 5, to: 15 }, { unit: "km", from: 10, to: 21 }, { unit: "min", from: 20, to: 60 }, { unit: "kg", from: 60, to: 80 }, { unit: "reps", from: 5, to: 20 }];
  const ACHES: [string, string][] = [["2027-06-07", "2027-06-09"], ["2027-06-07", "2027-06-27"], ["2027-06-07", "2027-07-18"]];
  const bad: Record<string, string[]> = { zero: [], bigDayBeforeTest: [], twoHard: [], tiny: [], backTooSoon: [], backTooSlow: [], jump: [], wither: [] };
  const [part, of] = (process.argv[2] ?? "1/1").split("/").map(Number);
  let at = 0;
  let lives = 0;
  const size = (x: readonly Sess[]): number => Math.max(0, ...x.map((y) => y.amount));
  for (const days of WEEKS) for (const u of UNITS) for (const written of [true, false]) for (const [k, ache] of [undefined, ...ACHES].entries()) {
    const set = u.unit === "kg" || u.unit === "reps";
    if (++at % of !== part % of) continue;
    const r = train({ days, ...u, written, ache, skip: k % 2 ? undefined : (d) => hash(`${k}${d}`) < 0.12, until: ache ? "2027-09-15" : "2027-12-31" });
    lives++;
    const name = `${days.join("")} ${u.unit} ${u.from} ${written ? "written" : "own"} ${ache?.[1].slice(5) ?? "-"}`;
    const say = (to: string, x: string) => void bad[to].push(`${name}: ${x}`);
    for (const [i, x] of r.s.entries()) {
      const near = r.s.slice(0, i).filter((y) => y.day >= addDays(x.day, -28) && y.what !== "HURT");
      if (x.amount <= 0) say("zero", x.day);
      if (x.effort !== "EASY" && r.proofs.some((t) => t.day === addDays(x.day, 1))) say("bigDayBeforeTest", x.day);
      if (x.effort !== "EASY" && r.s.some((y) => y.effort !== "EASY" && y.day === addDays(x.day, 1))) say("twoHard", x.day);
      if (x.effort !== "EASY" && !set && near.length > 3 && x.amount < 0.45 * size(near)) say("tiny", `${x.day} ${x.effort} ${x.amount} of ${size(near)}`);
    }
    if (!ache) continue;
    const before = size(r.s.filter((x) => x.day < ache[0] && x.day >= addDays(ache[0], -28)));
    const inIt = r.s.filter((x) => x.what === "HURT");
    // The app knows of the ache by the sessions made small for it.
    const end = inIt.at(-1)?.day ?? ache[1];
    const first = r.s.filter((x) => x.day > ache[1] && x.day <= addDays(end, 7));
    if (inIt.length && inIt.at(-1)!.day >= addDays(ache[1], -3)) {
      if (first.some((x) => x.effort !== "EASY" || x.amount > before * 0.75 + 1) || r.proofs.some((t) => t.day > ache[1] && t.day <= addDays(end, 7))) say("backTooSoon", JSON.stringify([before, first.map((x) => `${x.effort[0]}${x.amount}`), r.proofs.filter((t) => t.day > ache[1]).slice(0, 1)]));
      const length = (Date.parse(ache[1]) - Date.parse(ache[0])) / 864e5 + 1;
      const later = r.s.filter((x) => x.day > addDays(ache[1], Math.max(7, length)) && x.day <= addDays(ache[1], Math.max(7, length) + 21));
      if (later.length && size(later) < 0.6 * before) say("backTooSlow", `${before} then ${size(later)}`);
    }
    if (inIt.length > 4 && inIt.at(-1)!.amount < before * 0.1) say("wither", `${before} to ${inIt.at(-1)!.amount}`);
  }
  for (const [k, words] of Object.entries({
    zero: "no session of nothing", bigDayBeforeTest: "never a long or hard one the day before the test", twoHard: "never two hard days running", tiny: "none called long or hard that is less than half of the longest",
    backTooSoon: "after an ache the first week is easy, smaller than before it, and has no test", backTooSlow: "…and in as long as it hurt, and three weeks, it is well on its way back", wither: "while it hurts it doesn't shrink to nothing",
  })) check(`${lives} years of a body: ${words}`, bad[k].length === 0, [bad[k].length, ...bad[k].slice(0, 4)]);
  for (const u of UNITS) {
    const r = train({ days: [1, 3, 6], ...u, swap: true, until: "2027-06-30" });
    check(`"another: it's too hard" gives an easier one (${u.unit})`, r.s.some((x) => x.swappedFor !== undefined) && r.s.every((x) => x.swappedFor === undefined || (x.effort === "EASY" && x.amount < x.swappedFor)), r.s.filter((x) => x.swappedFor !== undefined).slice(0, 5));
  }
}

// ── What is learnt or made ──
const know: Life = { kind: "KNOW", days: [1, 2, 3, 4, 5, 6, 7], hours: 7, own: { 1: 6 }, until: "2027-02-27" };
for (const [name, say] of [["nobody said how it went", () => null], ["all were hard", () => "HARD"], ["all went well", () => "RIGHT"]] as [string, () => Said][]) {
  const y = live({ ...know, say });
  check(`${name}: never one text two days running, and more than three of them`, same(y.days) === 1 && new Set(y.days.filter((d) => d.what !== "OWN").map((d) => d.text)).size >= 4, [same(y.days), y.days.slice(6, 20).map((d) => d.title)]);
}
{
  const one = live({ ...know, say: (t) => (t === "Step 1" ? "RIGHT" : null) });
  check("one that went well doesn't hide those nobody spoke of", new Set(one.days.filter((d) => d.what === "AGAIN").map((d) => d.title)).size >= 4, one.days.slice(6, 16).map((d) => d.title));
  const side = live({ kind: "KNOW", days: [1, 3, 5], hours: 3, own: { 1: 6 }, until: "2027-03-31" });
  const feb = side.days.filter((d) => d.day.slice(5, 7) === "02");
  check("a month with none of its own takes all that went well before it in turn", new Set(feb.map((d) => d.title)).size >= 7 && same(side.days) === 1, feb.map((d) => d.title));
  for (const bad of ["HURT", "EASY"] as const) {
    const y = live({ ...know, say: (t, _d, extra) => (t === "Step 3" && extra ? bad : "RIGHT") });
    check(`one said ${bad} when it came again never comes a third time`, y.days.filter((d) => d.title === "Step 3").length === 2, y.days.filter((d) => d.title === "Step 3").map((d) => d.day));
  }
  const open = live({ ...know, open: (t) => t === "Step 2" });
  check("one not got through is no step done well", open.days.filter((d) => d.title === "Step 2").length === 1, open.days.filter((d) => d.title === "Step 2"));
  const made = live({ ...know, kind: "BUILD" });
  check("what is made is made once: no step of it comes again, and the days between have two things in turn", made.days.every((d) => d.what !== "AGAIN") && same(made.days) === 1, made.days.slice(6, 14).map((d) => d.title));
  check("…and what comes next to show is named", made.days.some((d) => d.text.includes("What you show next: Show part 2.")), made.days.slice(6, 9).map((d) => d.text));
}

console.log(`year-goal-days: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
