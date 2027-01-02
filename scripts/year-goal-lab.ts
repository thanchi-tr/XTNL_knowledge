/**
 * The only test code that pays for a model. Every call is held against the stop (scripts/_year-spend.ts) before it is
 * sent, and written down with its answer. The key stays in one local variable: nothing else in this process can use it.
 *   npx tsx scripts/year-goal-lab.ts cost                 what is spent
 *   npx tsx scripts/year-goal-lab.ts size <tag> <id...>   SIZE alone
 *   npx tsx scripts/year-goal-lab.ts run <tag> <id...>    each goal: FRAME, YEAR, first MONTH, FACTS, STEPS, CHECK
 *   npx tsx scripts/year-goal-lab.ts steps <tag> <id...>  MONTH onward again, on the run's own frame and year
 *   npx tsx scripts/year-goal-lab.ts cards <tag> <id...>  the month's cards, on that run
 */
import "./_no-model";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { GoogleGenAI } from "@google/genai";
import { geminiClientOrNull } from "../src/lib/gemini";
import { readCards, retryNote, type CardDraft, type Read } from "../src/lib/goal-plan";
import * as Y from "../src/lib/year-goal";
import { besideOf, periodRow, roadOn } from "../src/lib/year-goal-view";
import * as P from "../src/lib/year-goal-plan";
import { longDays, lookAt, roadFor, type Choice, type Road, type Size } from "../src/lib/year-goal-size";
import { askYear, type YearReply } from "../src/lib/year-goal-model";
import { costOf, reserveUsd, settleUsd, spentByRound, spentUsd, startSpend, SPEND_CAP_USD, SPEND_FILE } from "./_year-spend";
import { VISIBLE, type LabGoal } from "./_year-goals-visible";

export const RUNS = "docs/life-plan/year-goal-runs";
let client: GoogleGenAI | null = null;
function paid(): GoogleGenAI {
  if (client) return client;
  const line = readFileSync(".env", "utf8").split(/\r?\n/).find((l) => /^\s*GEMINI_API_KEY\s*=/.test(l));
  const key = (line ?? "").replace(/^[^=]*=\s*/, "").replace(/^["']|["']$/g, "").trim();
  client = geminiClientOrNull({ GEMINI_API_KEY: key });
  if (!client) throw new Error("No key in .env");
  return client;
}

export interface LabCall { call: string; ms: number; usd: number | null; tokensIn: number; tokensOut: number; error: string; notes: string[]; raw: unknown }
export interface LabRun {
  id: string;
  tag: string;
  start: string;
  calls: LabCall[];
  input: P.YearInput;
  size?: Size;
  /** No count came of two tries. */
  uncounted?: boolean;
  road?: Road;
  frame?: P.Frame;
  months?: Y.MonthSpan[];
  year?: P.YearDraft;
  month?: P.MonthFull;
  slots?: P.StepSlot[];
  ask?: P.StepsAsk;
  steps?: P.StepDraft[];
  verdicts?: P.StepVerdict[];
  firstSteps?: P.StepDraft[];
  cards?: CardDraft[];
  /** The day each step was served on. */
  servedOn?: string[];
  stopped?: string;
  /** Readers that gave nothing and were gone on without, as the app does. */
  without?: string[];
}

/** A free rehearsal of the same code: a stand-in answers, nothing is booked, and the files go elsewhere. */
export const lab: { dir: string; fake: null | ((r: P.YearRequest, note: string, seed: number) => Promise<YearReply>) } = { dir: RUNS, fake: null };
export const file = (tag: string, id: string): string => `${lab.dir}/${tag}-${id}.json`;
export const save = (run: LabRun): void => writeFileSync(file(run.tag, run.id), JSON.stringify(run, null, 1) + "\n");
export async function one<T>(run: LabRun, req: P.YearRequest, read: (raw: unknown, last: boolean) => Read<T>, before = "", /** Times in a row it gave no answer: the next seed, and less thinking, as in the app. */ misses = 0): Promise<T> {
  let note = before;
  for (const last of [false, true]) {
    // Three characters a token is more tokens than English ever takes.
    const most = costOf(Math.ceil((req.prompt.length + note.length + 4000 + JSON.stringify(req.schema).length) / 3), req.maxTokens);
    const held = lab.fake ? "" : reserveUsd(`${run.tag} ${run.id} ${req.call}`, most);
    const t0 = Date.now();
    const r = lab.fake ? await lab.fake(req, note, (last ? 8 : 7) + misses) : await askYear(paid(), req, note, (last ? 8 : 7) + misses);
    const usd = r.used ? costOf(r.used.tokensIn, r.used.tokensOut) : null;
    if (usd && held) settleUsd(held, usd);
    const out = r.ok ? read(r.raw, last) : { ok: false as const, error: r.error };
    run.calls.push({ call: req.call, ms: Date.now() - t0, usd, tokensIn: r.used?.tokensIn ?? 0, tokensOut: r.used?.tokensOut ?? 0, error: out.ok ? "" : out.error, notes: out.ok ? out.notes : [], raw: r.raw });
    if (out.ok) {
      save(run);
      return out.value;
    }
    save(run);
    if (!r.ok) throw new Error(`${req.call}: ${out.error}`);
    note = before + retryNote(out.error);
  }
  throw new Error(`${req.call}: refused twice: ${run.calls[run.calls.length - 1].error}`);
}

/** A reader the app goes on without: no answer is asked for once more, and after that `instead` stands, and the run says so. Out of money still stops. */
async function orElse<T>(run: LabRun, ask: (misses: number) => Promise<T>, instead: T): Promise<T> {
  for (const again of [true, false]) {
    try {
      return await ask(again ? 0 : 1);
    } catch (e) {
      const said = e instanceof Error ? e.message : "";
      if (!/^(?:PLAN|FACTS|CHECK): /.test(said)) throw e;
      if (again && !/refused twice/.test(said)) continue;
      (run.without ??= []).push(said.slice(0, 200));
      save(run);
      return instead;
    }
  }
  return instead;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayWords = (d: string): string => `${DAYS[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]} ${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
export const pacedOf = (g: LabGoal, kind: Y.YearKind): Y.Paced => ({ slot: g.input.slot, kind, days: g.days, away: [], hoursPerWeek: g.input.hoursPerWeek, times: g.input.times });
/** As the app keeps it: hours of over two a day are days that long. */
export const withTimes = (g: LabGoal): LabGoal => { g.input.times ??= longDays(g.input.hoursPerWeek, g.days); return g; };
export const periodsOf = (months: readonly Y.MonthSpan[], p: Y.Paced, from = 0): P.PeriodRow[] => months.slice(from).map((m) => periodRow(m, p));

/** SIZE alone, questions answered: what it counts, and what code makes of it. Null when two answers were no use, or it is no goal to size. */
export async function sizeOnly(run: LabRun, g: LabGoal, choice: Choice = "PART"): Promise<void> {
  const input = run.input;
  input.from ??= run.start;
  input.year ??= Number(run.start.slice(0, 4));
  input.times ??= longDays(input.hoursPerWeek, g.days);
  if (run.size || run.uncounted) return;
  // As the app does it: no answer is asked for once more at once, and after two the goal goes on without a count. Out of money stops.
  const once = (misses = 0) => one(run, P.REQUEST.size(input), (raw, last) => P.readSize(raw, input, last), "", misses).catch((e: Error) => { if (/refused twice/.test(e.message)) return null; if (/^SIZE: /.test(e.message)) return undefined; throw e; });
  const ask = async () => { const a = await once(); return a === undefined ? ((await once(1)) ?? null) : a; };
  let s = await ask();
  if (s?.status === "ASK") {
    // The tester answers with what this person knows.
    input.answers = s.questions.map((q, i) => ({ q: q.text, a: i === 0 ? g.says : "See the first answer." }));
    s = await ask();
  }
  if (s?.status === "REFUSED") run.stopped = JSON.stringify(s);
  if (s === null) run.uncounted = true;
  if (s?.status !== "OK") return;
  run.size = s.size;
  const time = { hoursPerWeek: input.hoursPerWeek, days: g.days, times: input.times };
  // Offered a part, this person takes it, unless the run says otherwise.
  run.road = roadFor(s.size, time, input.from, input.year, lookAt(s.size, time, input.from, input.year).verdict === "BIG" ? choice : null);
}
export async function frameAndYear(run: LabRun, g: LabGoal, frameOnly = false): Promise<void> {
  if (run.year) return;
  const input = run.input;
  await sizeOnly(run, g);
  if (run.stopped) return;
  // As the app tells it: the stage before the frame, the framed result after.
  if (run.road) input.road = roadOn(run.road, null);
  // Framed already, and stopped after it: that is paid for.
  let f: P.FrameReply = run.frame ? { status: "OK", frame: run.frame } : await one(run, P.REQUEST.frame(input), (raw, last) => P.readFrame(raw, input.answers.length > 0, last, input.words, input.road, input.year));
  if (f.status === "ASK") {
    input.answers = [...input.answers, ...f.questions.map((q, i) => ({ q: q.text, a: i === 0 ? g.says : "See the first answer." }))];
    f = await one(run, P.REQUEST.frame(input), (raw, last) => P.readFrame(raw, true, last, input.words, input.road, input.year));
  }
  if (f.status !== "OK") {
    run.stopped = JSON.stringify(f);
    return;
  }
  run.frame = f.frame;
  save(run);
  if (run.road) input.road = roadOn(run.road, f.frame);
  if (frameOnly) return;
  const p = pacedOf(g, f.frame.kind);
  run.months = Y.makeMonths(2027, run.start, p);
  const periods = periodsOf(run.months, p);
  const minutes = Y.minutesOf(input.hoursPerWeek, g.days.length);
  const first = await one(run, P.REQUEST.year(input, f.frame, periods, minutes), (raw, last) => P.readYear(raw, f.frame, periods, input, [], last));
  run.year = await secondReader(run, { input, frame: f.frame, months: [], steps: [] }, first, periods, minutes);
}
/** PLAN, after YEAR and after QUARTER. */
export async function secondReader(run: LabRun, c: P.YearContext, d: P.YearDraft, periods: P.PeriodRow[], minutes: number): Promise<P.YearDraft> {
  const read = (d: P.YearDraft) => orElse(run, (misses) => one(run, P.REQUEST.plan(c, d, periods, minutes), (raw, last) => P.readPlan(raw, d, c.frame, periods, c.input, last, c.had), "", misses), d);
  // Up to three times, as in the app: what was mended can break something else.
  let at = d;
  for (let i = 0; i < 3; i++) {
    const next = await read(at);
    if (P.samePlan(next, at)) return next;
    at = next;
  }
  return at;
}

/** What the months before left: what was said of their steps, the sessions a body did, the topics it has cards for. */
export interface Before { c: P.YearContext; own: Y.Load[]; had: string[]; facts?: string[]; /** The months gone by, as they were planned. */ gone?: { no: number; draft: unknown; full: unknown }[]; /** A body's last step hurt, and nobody said since that it is fine again. */ hurt?: boolean }
/** A later batch of the same month: the days nothing stands on yet, and what already stands after them. */
export interface More { days: string[]; standing: { title: string; do: string; day: string }[] }
export async function monthAndSteps(run: LabRun, g: LabGoal, past?: Before, more?: More): Promise<void> {
  const { frame, months, year, input } = run;
  if (!frame || !months || !year) return;
  const p = pacedOf(g, frame.kind);
  const minutes = Y.minutesOf(input.hoursPerWeek, g.days.length);
  const c: P.YearContext = past?.c ?? { input, frame, months: [], steps: [] };
  const own = past?.own ?? [];
  const session = Y.sessionUnit(frame);
  // As the app does it (year-goal-work.ts reachOf): only when the proof is counted as the sessions are.
  const by = Y.proofDayOf(months[0], p);
  const reach = frame.kind === "BODY" && by && session.unit === frame.unit.trim().toLowerCase() ? Y.reachBy(own, run.start, by, session.unit, session.start, g.days.length) : null;
  const ask: P.MonthAsk = { draft: year.months[0], quarter: year.quarters[0], period: periodsOf(months, p)[0], minutes, had: past?.had ?? [], reach, beside: besideOf(frame, input.slot, past?.gone ?? [], months[0].no) };
  let month = run.month;
  if (!month) {
    month = await one(run, P.REQUEST.month(c, ask), (raw, last) => P.readMonth(raw, c, ask, last));
    const had = month.topics;
    Object.assign(month, await orElse(run, (misses) => one(run, P.REQUEST.facts(frame.name, had, month!.method, past?.facts), (raw) => P.readFacts(raw, had, month!.method), "", misses), { topics: had, method: month!.method }));
    run.month = month;
  }
  const days = (more?.days as ReturnType<typeof Y.daysToFill> | undefined) ?? Y.daysToFill(months[0], p, [], run.start).slice(0, Y.BATCH_MOST);
  const timeOn = (d: string): number => Y.minutesOn({ hoursPerWeek: input.hoursPerWeek, days: g.days, times: input.times }, d);
  const loads = frame.kind === "BODY" ? Y.sessionsFor(days, own, [], session.unit, session.start, g.days.length, Y.practiceDays(months[0], p), Y.sessionAim(frame, month.figure, Math.max(...days.map(timeOn))), past?.hurt ?? false).map((l, i) => Y.withinDay(frame, l, timeOn(days[i]))) : [];
  const slotFor = (d: string) => P.slotMinutes(Y.minutesOn({ hoursPerWeek: input.hoursPerWeek, days: g.days, times: input.times }, d), frame.kind, c.steps);
  run.slots = days.map((d, i) => ({ day: dayWords(d), ...slotFor(d), part: Y.partOn(months[0], p, month.parts, d, !past && !more), ...(loads[i] ? { load: loads[i] } : {}) }));
  // As the app does it: what CHECK sends back is written again in its own place, twice at most; then it is put right or its day goes without.
  const all = run.slots;
  const practice = Y.practiceDays(months[0], p);
  const place: (P.StepDraft | null)[] = all.map(() => null);
  const back: { at: number; title: string; do: string; why: string }[] = [];
  run.firstSteps = [];
  for (let batch = 0; batch <= P.SENT_BACK_MOST; batch++) {
    const at = place.flatMap((s, i) => (s ? [] : [i]));
    if (!at.length) break;
    const after = (more?.standing ?? []).filter((s) => s.day > days[at[0]]);
    const standing = [...place.flatMap((s, i) => (s ? [{ title: s.title, do: s.do, day: all[i].day }] : [])), ...after.map((s) => ({ ...s, day: dayWords(s.day) }))];
    const gaps = standing.length > 0 && (after.length > 0 || place.some((s, i) => s && i > at[0]));
    const sa: P.StepsAsk = { month, aim: month.proof, daysToProof: practice.filter((d) => d >= days[at[0]] && by !== null && d < by).length || practice.filter((d) => d >= days[at[0]]).length, slots: at.map((i) => all[i]), rehearse: frame.kind !== "BODY" && by !== null && practice[practice.indexOf(by) - 1] === days[at[at.length - 1]], standing, ...(batch > 0 ? { gaps: true } : {}) };
    run.ask ??= sa;
    const note = back.length ? P.sentBack(back.filter((b) => at.includes(b.at))) : "";
    const made = await one(run, P.REQUEST.steps(c, sa), (raw, last) => P.readSteps(raw, c, sa, last), note);
    const tries = at.map((i) => back.filter((b) => b.at === i).length);
    const said = await orElse<P.StepVerdict[]>(run, (misses) => one(run, P.REQUEST.check(c, { ...sa, gaps }, made), (raw) => P.readCheck(raw, c, made, tries, at.map((x, k) => k > 0 && at[k - 1] !== x - 1), { rooms: at.map((i) => all[i].minutes) }), "", misses), made.map(() => ({ redo: null, dropTip: false })));
    for (const [k, s] of made.entries()) {
      if (!said[k].redo) place[at[k]] = said[k].dropTip || said[k].mend ? { ...s, tip: "", ...said[k].mend } : s;
      else {
        back.push({ at: at[k], title: s.title, do: s.do, why: said[k].redo! });
        run.firstSteps.push(s);
      }
    }
    run.verdicts = [...(run.verdicts ?? []), ...said];
    save(run);
  }
  const kept = place.flatMap((s) => s ?? []);
  // On the days the app would serve them: one tied to its weekday waits for it.
  const line = [...kept];
  const served: { step: P.StepDraft; day: string; slot: ReturnType<typeof slotFor> }[] = [];
  run.servedOn = [];
  for (const d of more ? days : Y.practiceDays(months[0], p).filter((x) => x >= run.start)) {
    const step = Y.onItsDay(line, d, (s) => s.on, g.days);
    if (!step) continue;
    line.splice(line.indexOf(step), 1);
    served.push({ step, day: dayWords(d), slot: slotFor(d) });
    run.servedOn.push(d);
  }
  run.slots = [...served.map((s) => ({ day: s.day, ...s.slot, part: s.step.part, ...(s.step.load ? { load: s.step.load } : {}) })), ...all.slice(served.length)];
  run.steps = served.map((s) => s.step);
}

async function main() {
  const [, , what, tag, ...ids] = process.argv;
  if (!existsSync(SPEND_FILE)) startSpend();
  if (what === "cost") {
    for (const r of spentByRound()) console.log(`${r.round.padEnd(16)} ${String(r.calls).padStart(4)} calls  US$${r.usd.toFixed(3)}`);
    return console.log(`US$${spentUsd().toFixed(4)} of ${SPEND_CAP_USD.toFixed(2)}, ${(SPEND_CAP_USD - spentUsd()).toFixed(4)} left`);
  }
  mkdirSync(RUNS, { recursive: true });
  const goals = ids.map((id) => VISIBLE.find((g) => g.id === id) ?? (() => { throw new Error(`No goal ${id}`); })()).map(withTimes);
  await Promise.all(
    goals.map(async (g) => {
      const run: LabRun = (what === "run" || what === "size") && !existsSync(file(tag, g.id)) ? { id: g.id, tag, start: "2027-01-04", calls: [], input: structuredClone(g.input) } : (JSON.parse(readFileSync(file(tag, g.id), "utf8")) as LabRun);
      delete run.stopped;
      if (what === "steps") for (const k of ["month", "steps", "firstSteps", "verdicts"] as const) delete run[k];
      try {
        if (what === "size") await sizeOnly(run, g);
        if (what === "run") await frameAndYear(run, g);
        if (what === "run" || what === "steps") await monthAndSteps(run, g);
        if (what === "cards") {
          const c: P.YearContext = { input: run.input, frame: run.frame!, months: [], steps: [] };
          run.cards = await one(run, P.REQUEST.cards(c, run.month!), (raw, last) => readCards(raw, P.cardMilestone(run.month!, run.frame!.kind), P.familyOf(run.frame!.kind), last));
        }
      } catch (err) {
        run.stopped = err instanceof Error ? err.message : String(err);
      }
      save(run);
      console.log(`${g.id}: ${run.stopped ?? "done"} | ${run.calls.map((c) => `${c.call} ${Math.round(c.ms / 1000)}s ${c.tokensIn}/${c.tokensOut} $${c.usd?.toFixed(4) ?? "?"}${c.error ? ` REFUSED ${c.error.slice(0, 300)}` : ""}`).join(" | ")}`);
    })
  );
  console.log(`US$${spentUsd().toFixed(4)} of ${SPEND_CAP_USD.toFixed(2)}`);
}
if (/year-goal-lab\.ts$/.test(process.argv[1] ?? "")) void main();
