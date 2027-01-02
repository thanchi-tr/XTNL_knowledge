/**
 * What a goal's rows should say today, from what they say and what was ticked. One function, and it is a fixed point: fed
 * its own answer it changes nothing, so pages, ticks and both nightly runs may all call it, in any order, as often as they like.
 *
 * A step is OPEN while it stands on a day. It goes back to WAITING when the day is taken from it, and each time it is put
 * on a day it gets a new try, so a task that was finished or taken off is never brought back to life. Nothing is punished:
 * what was missed is simply next.
 *
 * Pure: no Prisma, no clock.
 */
import { addDays, type DayKey } from "./life-day";
import * as Y from "./year-goal";
import { slotMinutes, type Frame, type StepDraft } from "./year-goal-plan";
import { aimAhead, awayOf, frameOf, fullOf, bodyLoads, monthAim, monthRowOn, pacedOf, pastStep, SMALL_ENDS, spanOf, stepOf, triedOf, type Extra, type GoalRow, type MonthRow, type StepRow } from "./year-goal-view";

/** A task as the board has it: TAKEN was archived by us (its day was cleared with it), GONE by the user's own hand. */
export interface Tick {
  key: string;
  state: "OPEN" | "DONE" | "SMALL" | "GONE" | "TAKEN";
  /** DONE and SMALL: the day it counts for. */
  day: DayKey | null;
  /** OPEN: the day it stands on, which the user may have moved. */
  at?: DayKey | null;
}
export interface LineFacts {
  goal: GoalRow;
  months: MonthRow[];
  steps: StepRow[];
  others: Y.Load[];
  share: number;
  /** Batches nobody has read over yet: their steps are not opened. */
  held?: readonly number[];
}
export type NewStep = Pick<StepRow, "n" | "monthNo" | "rev" | "minutes" | "state" | "extra" | "taskTry" | "openDay"> & { body: StepDraft };
/** The one task of the goal that may stand, and the day it stands on. */
export type Want = { key: string; day: DayKey } & ({ kind: "step"; step: StepRow | NewStep } | { kind: "proof"; month: MonthRow });
export interface Line {
  goal: GoalRow;
  months: MonthRow[];
  steps: StepRow[];
  made: NewStep | null;
  want: Want | null;
  /** Steps are written, and wait to be read over. */
  held: boolean;
  /** How much sooner each month's proof comes. */
  share: number;
  /** Ids of the rows that differ from what was read. */
  changed: { goal: boolean; months: string[]; steps: string[] };
}

/** Something of the goal was done on the day, if only the small version: the day is served. */
export const servedOn = (f: { steps: readonly StepRow[]; months: readonly MonthRow[] }, day: DayKey): boolean => f.steps.some((s) => s.doneDay === day) || f.months.some((m) => triedOf(m).some((t) => t.day === day));
/** The next day the goal asks for something, from `from` on. Null: none is left in its year. */
export function nextPractice(goal: Y.Paced, from: DayKey, last: DayKey): DayKey | null {
  for (let d = from; d <= last; d = addDays(d, 1)) if (Y.isPracticeDay(goal, d)) return d;
  return null;
}
/** The keys whose tasks say something a line needs to know. */
export function keysOf(f: Pick<LineFacts, "goal" | "months" | "steps">, today: DayKey): string[] {
  const since = addDays(today, -1);
  return [
    ...f.steps.filter((s) => s.taskTry > 0 && (s.state === "OPEN" || (s.doneDay !== null && s.doneDay >= since))).map((s) => Y.stepKey(f.goal.id, s.n, s.taskTry)),
    ...f.months.filter((m) => m.taskTry > 0 && (m.state === "OPEN" || m.state === "PLANNED" || triedOf(m).some((t) => t.day >= since))).map((m) => Y.proofKey(f.goal.id, m.no, m.taskTry)),
  ];
}

const CLOSED_STATES = new Set(["PASSED", "NOT_YET", "UNTESTED"]);

/** `floor` false: a day nothing is written for yet stays so, since the writer is about to be asked. */
export function lineOf(f: LineFacts, ticks: readonly Tick[], today: DayKey, now: Date, floor = true): Line {
  const goal: GoalRow = { ...f.goal };
  const months = f.months.map((m) => ({ ...m }));
  const steps = f.steps.map((s) => ({ ...s })).sort((a, b) => a.n - b.n);
  const out = (want: Want | null, made: NewStep | null = null): Line => {
    const differs = <T extends object>(a: T, b: T): boolean => (Object.keys(a) as (keyof T)[]).some((k) => a[k] !== b[k]);
    return {
      goal, months, steps, made, want, share: f.share,
      held: steps.some((s) => s.state === "WAITING" && (f.held ?? []).includes(stepOf(s)?.batch ?? -1)),
      changed: { goal: differs(goal, f.goal), months: months.filter((m) => differs(m, f.months.find((x) => x.id === m.id)!)).map((m) => m.id), steps: steps.filter((s) => differs(s, f.steps.find((x) => x.id === s.id)!)).map((s) => s.id) },
    };
  };
  const frame = frameOf(goal);
  if (goal.state !== "LIVE" || !frame || !goal.toDay || months.length === 0) return out(null);
  const p = pacedOf(goal);
  const tickOf = (key: string): Tick | undefined => ticks.find((t) => t.key === key);
  const wait = (s: StepRow): void => void Object.assign(s, { state: "WAITING", openDay: null });
  const drop = (s: StepRow, note: string): void => void Object.assign(s, { state: "DROPPED", openDay: null, note: s.note || note });

  let back: StepRow | null = null;
  /** What was open makes room: one of the plan waits for another day, one of code's own was for its day only. */
  const aside = (s: StepRow, note: string): void => (s.extra ? drop(s, note) : wait(s));

  // ── What was ticked, and what was taken back ──
  for (const s of steps) {
    const t = s.taskTry > 0 ? tickOf(Y.stepKey(goal.id, s.n, s.taskTry)) : undefined;
    if (s.state === "OPEN" && t) {
      if (t.state === "DONE") Object.assign(s, { state: "DONE", doneDay: t.day, openDay: null });
      else if (t.state === "SMALL") {
        s.small += 1;
        s.doneDay = t.day;
        if (s.small >= SMALL_ENDS) {
          Object.assign(s, { state: "DONE", said: s.said ?? "HARD", openDay: null });
          goal.staleAt = now;
        } else wait(s);
      } else if (t.state === "GONE") Object.assign(s, { state: "SKIPPED", openDay: null, note: s.note || skippedOn(s.openDay && s.openDay < today ? s.openDay : today) });
      else if (t.state === "TAKEN") wait(s);
    } else if (s.state === "SKIPPED" && t?.state === "OPEN") {
      // Taken off by hand and brought back by hand: it stands again.
      const later = steps.find((x) => x.state === "OPEN");
      if (later) aside(later, "another was brought back");
      Object.assign(s, { state: "OPEN", openDay: today, note: "" });
      back = s;
    } else if (t?.state === "OPEN" && s.doneDay !== null && (s.state === "DONE" || s.state === "WAITING")) {
      // Its tick was undone: it is open again, and what was opened after it waits.
      const later = steps.find((x) => x.state === "OPEN");
      const small = s.small > 0 && (s.state === "WAITING" || s.small >= SMALL_ENDS);
      if (later) wait(later);
      Object.assign(s, { state: "OPEN", doneDay: null, openDay: today, small: small ? s.small - 1 : s.small, ...(small && s.said === "HARD" ? { said: null } : {}) });
      // "Ran out of time" was said of a go that is taken back.
      const b = stepOf(s);
      if (b?.open) { const whole = { ...b }; delete whole.open; s.body = whole; }
    }
  }

  // ── What is over ──
  if (today > goal.toDay) {
    goal.state = "CLOSED";
    for (const s of steps) if (s.state === "OPEN" || s.state === "WAITING") drop(s, "the year ended");
  }
  for (const [i, m] of months.entries()) {
    if (CLOSED_STATES.has(m.state)) continue;
    const tries = triedOf(m);
    if (today < m.fromDay) continue;
    const next = months[i + 1] ? spanOf(months[i + 1]) : null;
    m.state = tries.some((t) => t.passed) ? "PASSED" : today > m.toDay && Y.proofSettled(spanOf(m), next, p, tries, today, f.share) ? (tries.length > 0 ? "NOT_YET" : "UNTESTED") : "OPEN";
  }
  const cur = monthRowOn(months, today);
  if (goal.state !== "LIVE" || !cur) return out(null);
  for (const s of steps) if ((s.state === "OPEN" || s.state === "WAITING") && s.monthNo < cur.no) drop(s, "its month ended");

  // ── What has the day ──
  const i = months.indexOf(cur);
  const served = servedOn({ steps, months }, today);
  const isOpen = steps.find((s) => s.state === "OPEN") ?? null;
  // The user's own choice for today stands: what they took off by hand isn't replaced until the next day.
  const refused = steps.some((s) => s.state === "SKIPPED" && s.taskTry > 0 && tickOf(Y.stepKey(goal.id, s.n, s.taskTry))?.state === "GONE" && s.note === skippedOn(today));
  for (const s of steps) if (s.state === "SKIPPED" && !s.note) s.note = skippedOn(today);
  const skippedNow = refused || steps.some((s) => s.state === "SKIPPED" && s.note === skippedOn(today));
  const on: DayKey | null = served || skippedNow ? nextPractice(p, addDays(today, 1), goal.toDay) : nextPractice(p, today, goal.toDay);
  // A day to come: an open step keeps standing, on the day it will be asked for, so it is never overdue.
  if (on !== today) {
    // "Do the next one now": the day has been served, and the user asked for more.
    // One brought back by hand wasn't asked for that way, and a body gets one session a day.
    if (served && !skippedNow && isOpen?.openDay === today && !(frame.kind === "BODY" && isOpen === back)) return out({ kind: "step", key: Y.stepKey(goal.id, isOpen.n, isOpen.taskTry), day: today, step: isOpen });
    if (isOpen && !isOpen.extra && on !== null) isOpen.openDay = on;
    if (isOpen && !isOpen.extra && on !== null) return out({ kind: "step", key: Y.stepKey(goal.id, isOpen.n, isOpen.taskTry), day: on, step: isOpen });
    if (isOpen) aside(isOpen, "its day passed");
    // A proof the user moved to a day the goal doesn't ask for stands there: not in days off, nor while something hurts.
    const rests = awayNow(goal, today) !== null || (frame.kind === "BODY" && goal.hurtAt !== null);
    for (const m of months) {
      const t = !served && !rests && monthAim(m)?.proof && m.state === "OPEN" && m.taskTry > 0 ? tickOf(Y.proofKey(goal.id, m.no, m.taskTry)) : undefined;
      if (t?.state === "OPEN" && t.at && t.at >= today && !awayNow(goal, t.at)) return out({ kind: "proof", key: t.key, day: t.at, month: m });
    }
    return out(null);
  }

  const body = frame.kind === "BODY";
  const own = body ? bodyLoads(goal, months, steps) : [];
  const hurt = goal.hurtAt !== null;
  const isHeld = (s: StepRow): boolean => !s.extra && (f.held ?? []).includes(stepOf(s)?.batch ?? -1);
  const line = steps.filter((s) => s.monthNo === cur.no && (s.state === "OPEN" || (s.state === "WAITING" && !isHeld(s))) && !s.extra && stepOf(s));
  const first = Y.onItsDay(line, today, (s) => stepOf(s)?.on, p.days);
  const session = Y.sessionUnit(frame);
  const unit = (first && stepOf(first)?.load?.unit) ?? session.unit;
  const limit = body ? Y.bodyLimit(own, [...own, ...f.others], today, unit, unit === session.unit ? session.start : null, p.days.length, hurt) : null;
  const proving = [months[i - 1], cur].find((m) => m && Y.proofOpens(spanOf(m), months[months.indexOf(m) + 1] ? spanOf(months[months.indexOf(m) + 1]) : null, p, triedOf(m), today, f.share)) ?? null;
  const proofTick = proving && proving.taskTry > 0 ? tickOf(Y.proofKey(goal.id, proving.no, proving.taskTry)) : undefined;
  const load = first && stepOf(first)?.load;
  const holder = Y.holderOf({
    away: false,
    practiceDay: true,
    guard: body && limit!.easyOnly !== null,
    proof: proving !== null && Boolean(monthAim(proving)?.proof),
    proofFits: !body || Y.bodyProofFits(own, today, Y.sessionFigure(frame, monthAim(proving ?? cur)?.figure ?? null), limit!),
    step: first !== null,
    stepFits: !load || Y.fits(load, limit!),
  });
  const stands = (s: StepRow): Want => ({ kind: "step", key: Y.stepKey(goal.id, s.n, s.taskTry), day: today, step: s });

  if (holder === "PROOF" && proving) {
    // Taken off by hand: not today.
    if (proofTick?.state === "GONE" && proving.openDay === today) return out(null);
    if (isOpen) aside(isOpen, "the proof took its day");
    if (proving.taskTry === 0 || (proofTick && proofTick.state !== "OPEN")) proving.taskTry += 1;
    proving.openDay = today;
    return out({ kind: "proof", key: Y.proofKey(goal.id, proving.no, proving.taskTry), day: today, month: proving });
  }
  if (holder === "STEP" && first) {
    if (isOpen && isOpen !== first) aside(isOpen, "its day passed");
    if (first.state !== "OPEN") Object.assign(first, { state: "OPEN", taskTry: first.taskTry + 1 });
    first.openDay = today;
    return out(stands(first));
  }

  // ── A day no written step may have: code's own ──
  if (holder === "FLOOR" && (!floor || steps.some((s) => s.state === "WAITING" && s.monthNo === cur.no && isHeld(s))) && !isOpen) return out(null);
  const why: Extra = holder === "EASY" ? (limit!.easyOnly ?? "LIMIT") : "SPARE";
  if (isOpen?.extra && isOpen.openDay === today && (holder === "FLOOR" ? ["SPARE", "AGAIN", "FIRST"].includes(isOpen.extra) : isOpen.extra === why)) return out(stands(isOpen));
  if (isOpen) aside(isOpen, "its day passed");
  if (why === "LIMIT") goal.staleAt = goal.staleAt ?? now;
  const timeOn = (d: DayKey): number => Y.minutesOn({ hoursPerWeek: goal.hoursPerWeek, days: p.days, times: p.times }, d);
  const what = frame.activity || frame.name;
  const session1 = (): { s: Omit<Y.Load, "day">; back: boolean } | null => {
    const on = Y.practiceDays(spanOf(cur), p);
    const test = cur.state === "PASSED" ? null : Y.proofDayOf(spanOf(cur), p, f.share);
    const x = Y.sessionsFor([today], own, f.others, unit, unit === session.unit ? session.start : null, p.days.length, on, Y.sessionAim(frame, monthAim(cur)?.figure ?? null, Math.max(...on.map(timeOn))), hurt, test)[0];
    if (!x) return null;
    const s = Y.withinDay(frame, x, timeOn(today));
    // "Another: it's too hard": the same one again is no answer to that.
    const was = steps.findLast((o) => o.state === "DROPPED" && o.note === `${anotherOn(today)}: ${TOO_HARD}`);
    const had = was && stepOf(was)?.load;
    return { s: had && had.unit === s.unit ? { unit: s.unit, effort: "EASY", amount: Math.min(s.amount, Math.round(had.amount * Y.EASY_SHARE * 10) / 10) } : s, back: limit?.back !== undefined };
  };
  const easy = Y.easyFrom(own, unit, why === "SPARE" ? "LIMIT" : (why as "OFF" | "HURT" | "LIMIT"));
  const given = why === "SPARE" ? floorStep(frame, cur, months, steps, own, unit, session1, today) : { extra: why, body: { ...Y.easyStep(what, unit, easy.last, why as "OFF" | "HURT" | "LIMIT", why === "HURT" ? easy.real : null), part: "easy" } };
  const made: NewStep = { n: (steps.at(-1)?.n ?? 0) + 1, monthNo: cur.no, rev: goal.rev, minutes: slotMinutes(Y.minutesOn({ hoursPerWeek: goal.hoursPerWeek, days: p.days, times: p.times }, today), frame.kind, steps.flatMap((s) => pastStep(s) ?? [])).minutes, state: "OPEN", extra: given.extra, taskTry: 1, openDay: today, body: withLoad(given.body) };
  return out({ kind: "step", key: Y.stepKey(goal.id, made.n, 1), day: today, step: made }, made);
}
/** Said of a step the person had swapped for another (year-goal-day.ts anotherStep). */
export const anotherOn = (day: DayKey): string => `another on ${day}`;
export const TOO_HARD = "too hard";
const skippedOn = (day: DayKey): string => `taken off on ${day}`;

type Loose = Y.StepText & { part: string } & ({ load: StepDraft["load"] } | { amount: number; unit: Y.LoadUnit; effort: Y.Effort });
const withLoad = (b: Loose): StepDraft => ({ title: b.title, do: b.do, rightWhen: b.rightWhen, because: b.because, tip: b.tip, part: b.part, load: "load" in b ? b.load : { amount: b.amount, unit: b.unit, effort: b.effort } });

/** How many of the steps that went well take turns. */
const GOOD_MOST = 6;
const GOOD_LEAST = 3;
/**
 * Never an empty chosen day: one that went well once more, this month's before older ones, and the month's spare, in turn;
 * else the proof as you are. Where steps are written for every third day only, one text ten days running is no practice.
 */
function floorStep(frame: Pick<Frame, "kind" | "activity" | "name" | "proof">, cur: MonthRow, months: readonly MonthRow[], steps: readonly StepRow[], own: readonly Y.Load[], unit: Y.LoadUnit, session: () => { s: Omit<Y.Load, "day">; back: boolean } | null, today: DayKey): { extra: Extra; body: Loose } {
  const next = frame.kind === "BODY" && own.length ? session() : null;
  if (next) return { extra: "SPARE", body: { ...Y.holdStep(frame.activity || frame.name, next.s, own, today, next.back), part: "easy" } };
  if (frame.kind === "BODY") return { extra: own.length ? "SPARE" : "FIRST", body: { ...Y.easyStep(frame.activity || frame.name, unit, own.filter((o) => o.unit === unit).at(-1)?.amount ?? null, own.length ? "LIMIT" : "FIRST"), part: "easy" } };
  const done = steps.filter((s) => s.state === "DONE");
  const words = (s: StepRow): string => stepOf(s)?.do ?? "";
  // What is done once more is its text: the last word said of it counts, whichever day it was said on.
  const newest = new Map(done.map((s) => [words(s), s]));
  const pool = (fit: (s: StepRow) => boolean): StepDraft[] => {
    const all = [...newest.values()].filter((s) => s.extra !== "SPARE" && s.extra !== "FIRST" && !stepOf(s)?.open && s.said !== "HURT" && s.said !== "EASY" && fit(s));
    const rows = [...all.filter((s) => s.monthNo === cur.no).reverse(), ...all.filter((s) => s.monthNo !== cur.no).reverse()].flatMap((s) => stepOf(s) ?? []);
    const alone = rows.filter((s) => !/\blast (?:step|one)\b/i.test(s.do));
    return (alone.length ? alone : rows).slice(0, GOOD_MOST);
  };
  const right = (s: StepRow): boolean => done.some((x) => x.said === "RIGHT" && words(x) === words(s));
  // A thing that is made is made once: the boards are not ordered a second time.
  // Few went well, or nobody said: those nobody spoke of, then the hard ones, or it is one text for weeks.
  const well = pool(right);
  const good = frame.kind === "BUILD" ? [] : well.length >= GOOD_LEAST ? well : [...new Map([...well, ...pool((s) => !s.said), ...pool(() => true)].map((b) => [b.do, b])).values()].slice(0, GOOD_MOST);
  // Nothing is planned yet: the year's own proof. Once it is, the next one that isn't passed.
  const planned = months.some((m) => m.no >= cur.no && monthAim(m)?.proof);
  const aim = planned ? aimAhead(months, cur.no).aim : frame.proof;
  const spare = fullOf(cur)?.spare;
  const turns: { extra: Extra; body: Loose }[] = done.length === 0 ? [] : [
    ...good.map((g) => ({ extra: "AGAIN" as const, body: g })),
    ...(spare?.do && spare.because ? [{ extra: "SPARE" as const, body: { ...spare, part: "spare", load: null } }] : []),
    ...(frame.kind === "BUILD" ? [{ extra: "SPARE" as const, body: { part: "spare", load: null, title: "Go on with what you are making", do: `Take it up where you left it. What you show next: ${aim} Do the next thing it still lacks, and write down what comes after that.`, rightWhen: "Something stands that was not there before.", because: "What is not finished by the day of the proof can't be shown.", tip: "" } }] : []),
  ];
  // The one that was longest ago.
  if (turns.length) {
    const last = (t: { body: Loose }): number => Math.max(-1, ...steps.filter((s) => (s.extra || s.state === "DONE") && words(s) === t.body.do).map((s) => s.n));
    return turns.reduce((a, t) => (last(t) < last(a) ? t : a));
  }
  return {
    extra: "FIRST",
    body: {
      part: Y.PART_FIRST,
      load: null,
      title: planned ? "Try this month's proof as you are" : "Try the year's proof as you are",
      do: `${aim} Try it once, as far as it goes today, and write down where it breaks.`,
      rightWhen: "You can name the first place it broke.",
      because: "The steps after this start at the place it breaks, not at the beginning.",
      tip: "",
    },
  };
}
/** Days off the goal is in now, or null. */
export const awayNow = (goal: GoalRow, today: DayKey): Y.Span | null => awayOf(goal).find((a) => Y.inSpan(a, today)) ?? null;
