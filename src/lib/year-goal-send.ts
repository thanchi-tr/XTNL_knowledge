/**
 * What the year's goals send, and when: each morning one message a goal, with today's step and why it matters, and with it
 * the month's, the quarter's and the year's goal on the first morning each can go. Nothing leaves without its why: the
 * message can't be composed (year-goal.ts morningNote) and its row can't be written (CHECK YearNote_because_check).
 *
 *   writeMorning(…)   what is to be sent today, written down once for each level and period: the app shows it, sent or not
 *   sendMorning(…)    sends to each device what it hasn't had. Two runs at once send once: a device's message is taken, under
 *                     the goal's lock, before it goes, and given back when the push service says no
 *   sendYear(…)       the main goal's year, at the tap that turns the mornings on
 *   prepareYear(…)    the nightly run: the model's work, then today's rows
 *   handlePrepare · handleSend   the two cron routes: an empty 204 always, so neither says anything to a stranger
 */
import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { dayStartOf, todayKey, type DayKey } from "./life-day";
import { prismaPushStore, sendToSubscriptions, type PushSubscriptionRow, type SendOptions } from "./push-server";
import { settlementWritesEnabled } from "./settlement";
import { getCurrentUserId } from "./user";
import * as Y from "./year-goal";
import { isMissingYearTable, lockGoal, payWhatIsOwed, syncYearGoal, yearShares, type Shares } from "./year-goal-day";
import { awayNow, servedOn, type Line } from "./year-goal-line";
import { earlyOn, frameOf, monthAim, monthRowOn, quartersOf, stepOf } from "./year-goal-view";
import { advanceGoal, type YearDeps } from "./year-goal-work";

export const LEVELS = ["DAY", "MONTH", "QUARTER", "YEAR"] as const;
export type Level = (typeof LEVELS)[number];
type NoteRow = Prisma.YearNoteGetPayload<object>;
const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

/** Hours of the Sydney day in which a morning's message may leave. */
export const SEND_HOURS = { from: 7, to: 11 } as const;
/** A period's goal is kept for a phone that is off this long; a day's only until the evening. */
const PERIOD_TTL = 7 * 24 * 3600;
const DAY_ENDS_HOUR = 22;
/** A send cut off after it was taken: taken again after this. */
const TAKEN_MS = 5 * 60_000;
const hourOf = (now: Date, day: DayKey): number => 4 + (now.getTime() - dayStartOf(day).getTime()) / 3_600_000;

const PROOF_TODAY = "Today: show what you can do";
export interface Due { level: Level; period: string; title: string; body: string; because: string }
/** What a goal has to say today. Pure: from the line as it stands. */
export function dueOf(l: Line, today: DayKey): Due[] {
  const { goal, months, steps, want } = l;
  const frame = frameOf(goal);
  if (goal.state !== "LIVE" || !frame || !goal.fromDay || today < goal.fromDay || awayNow(goal, today)) return [];
  const out: Due[] = [];
  if (want?.day === today && !servedOn({ steps, months }, today)) {
    if (want.kind === "step") {
      const s = stepOf(want.step);
      const small = earlyOn(goal, months, today, l.share);
      if (s) out.push({ level: "DAY", period: today, title: s.title, body: [s.do, s.rightWhen && `Right when: ${s.rightWhen}`, small && `Also today, ${small.minutes} minutes: ${small.do}`].filter(Boolean).join("\n"), because: s.because });
    } else {
      const a = monthAim(want.month);
      if (a) out.push({ level: "DAY", period: today, title: PROOF_TODAY, body: `${a.proof}\nThen open the app and say how it went.`, because: a.because });
    }
  }
  const month = monthRowOn(months, today);
  const aim = month && monthAim(month);
  if (month && aim) out.push({ level: "MONTH", period: `M${month.no}`, title: aim.title, body: aim.result, because: aim.because });
  const q = month && quartersOf(goal).find((x) => x.quarter === month.quarter);
  if (q) out.push({ level: "QUARTER", period: `Q${q.quarter}`, title: q.title, body: q.result, because: q.because });
  out.push(yearDue(goal.year, frame));
  return out;
}
const yearDue = (year: number, f: { name: string; result: string; because: string }): Due => ({ level: "YEAR", period: String(year), title: `${f.name}: your goal for ${year}`.slice(0, Y.TITLE_MAX), body: f.result, because: f.because });

/** Each level of each period once for a version of the goal: a second run finds them there. */
export async function writeMorning(userId: string, l: Line, today: DayKey): Promise<void> {
  const due = dueOf(l, today);
  // The day's own may change until it is sent: another step was asked for, the proof took its place, or it is done already.
  const day = due.find((d) => d.level === "DAY");
  // What was done today stays in the list of what came; sendGoal doesn't send it.
  if (!day && !servedOn(l, today)) await prisma.yearNote.deleteMany({ where: { goalId: l.goal.id, level: "DAY", period: today, sentAt: null } });
  if (due.length === 0) return;
  if (day) await prisma.yearNote.updateMany({ where: { goalId: l.goal.id, level: "DAY", period: today, sentAt: null }, data: { title: day.title, body: day.body, because: day.because } });
  await prisma.yearNote.createMany({ data: due.map((d) => ({ userId, goalId: l.goal.id, rev: l.goal.rev, dueDay: today, ...d })), skipDuplicates: true });
}

// ── Sending ─────────────────────────────────────────────────────────────────

type Accepted = Record<string, string>;
const acceptedOf = (n: { accepted: unknown }): Accepted => (n.accepted && typeof n.accepted === "object" && !Array.isArray(n.accepted) ? (n.accepted as Accepted) : {});
/** A device has it, or is being sent it now. */
const has = (n: NoteRow, device: string, now: Date): boolean => {
  const at = acceptedOf(n)[device];
  return at !== undefined && (!at.startsWith(">") || now.getTime() - Date.parse(at.slice(1)) < TAKEN_MS);
};

/** The one message a goal sends a device for these rows, in the order they are read. */
export function composeOf(goal: { slot: number; hideWords: boolean }, name: string, month: string, rows: readonly Pick<NoteRow, "level" | "title" | "body" | "because">[]): { title: string; body: string } | null {
  const of = (level: Level): Y.Aim | null => { const r = rows.find((x) => x.level === level); return r ? { title: r.title, result: r.body, because: r.because } : null; };
  const day = rows.find((r) => r.level === "DAY");
  const note = Y.morningNote({ theme: name, month, step: day ? { title: day.title, do: day.body, rightWhen: "", because: day.because } : null, newMonth: of("MONTH"), newQuarter: of("QUARTER"), newYear: of("YEAR") });
  return note && goal.hideWords ? Y.hiddenNote(goal.slot) : note;
}

export interface SendDeps {
  send?: (sub: PushSubscriptionRow, p: { title: string; body: string; tag: string; url: string }, ttlSeconds: number) => Promise<"SENT" | "GONE" | "FAILED">;
  /** The devices, when they are not the ones saved. */
  devices?: PushSubscriptionRow[];
  push?: SendOptions;
}
const bySendServer = (push: SendOptions = {}): NonNullable<SendDeps["send"]> => async (sub, p, ttlSeconds) => {
  const r = await sendToSubscriptions([sub], { ...p, bodyMax: Y.NOTE_MAX }, { ...push, ttlSeconds });
  return r.sent ? "SENT" : r.removed ? "GONE" : "FAILED";
};

/** One goal to one device. Answers whether a message went. `only`: these levels alone. */
async function sendGoal(userId: string, goalId: string, device: PushSubscriptionRow, now: Date, deps: SendDeps, only?: readonly Level[]): Promise<boolean> {
  const today = todayKey(now);
  const taken = await prisma.$transaction(async (tx) => {
    await lockGoal(tx, goalId);
    const goal = await tx.yearGoal.findFirst({ where: { id: goalId, userId, state: "LIVE", muted: false } });
    const frame = goal && frameOf(goal);
    if (!goal || !frame || (!only && awayNow(goal, today))) return null;
    const months = await tx.yearMonth.findMany({ where: { goalId } });
    const month = monthRowOn(months, today);
    const steps = await tx.yearStep.findMany({ where: { goalId, OR: [{ doneDay: today }, { state: "OPEN", openDay: today }] } });
    const served = servedOn({ steps, months }, today);
    // One device may have had a step that was swapped since, or taken off: another isn't sent it an hour later.
    const stands = (n: NoteRow): boolean => n.period === today && !served && (n.title === PROOF_TODAY ? months.some((m) => m.openDay === today) : steps.some((s) => s.state === "OPEN" && stepOf(s)?.title === n.title));
    // A period's own, until it has gone to some device; then only what is new today, so a device added later isn't flooded.
    const periods = [String(goal.year), ...(month ? [`M${month.no}`, `Q${month.quarter}`] : [])];
    const all = await tx.yearNote.findMany({ where: { goalId, rev: goal.rev, OR: [{ dueDay: today }, { sentAt: null, level: { not: "DAY" }, period: { in: periods } }] } });
    const rows = all.filter((n) => !has(n, device.id, now) && (!only || only.includes(n.level as Level)) && (n.level !== "DAY" || stands(n)));
    const note = composeOf(goal, frame.name, (month && monthAim(month)?.title) ?? "", rows);
    if (!note) return null;
    for (const n of rows) await tx.yearNote.update({ where: { id: n.id }, data: { accepted: json({ ...acceptedOf(n), [device.id]: `>${now.toISOString()}` }) } });
    return { note, rows, slot: goal.slot };
  });
  if (!taken) return false;
  const untilEvening = Math.max(600, Math.round((DAY_ENDS_HOUR - hourOf(now, today)) * 3600));
  const ttl = taken.rows.some((n) => n.level !== "DAY") ? PERIOD_TTL : untilEvening;
  let went: "SENT" | "GONE" | "FAILED" = "FAILED";
  try {
    went = await (deps.send ?? bySendServer(deps.push))(device, { ...taken.note, tag: `year-${taken.slot}-${today}`, url: "/now" }, ttl);
  } catch (err) {
    console.error("year goals: a message was not sent.", err);
  }
  await prisma.$transaction(async (tx) => {
    await lockGoal(tx, goalId);
    for (const n of await tx.yearNote.findMany({ where: { id: { in: taken.rows.map((r) => r.id) } } })) {
      const a = { ...acceptedOf(n) };
      if (went === "SENT") a[device.id] = now.toISOString();
      else delete a[device.id];
      await tx.yearNote.update({ where: { id: n.id }, data: { accepted: json(a), ...(went === "SENT" && !n.sentAt ? { sentAt: now } : {}) } });
    }
  });
  return went === "SENT";
}

/** The side goals first and the main goal last, so it lies on top. */
export async function sendMorning(userId: string, now = new Date(), deps: SendDeps = {}): Promise<number> {
  const devices = deps.devices ?? (await prismaPushStore.listFor(userId));
  if (devices.length === 0) return 0;
  const goals = await prisma.yearGoal.findMany({ where: { userId, state: "LIVE", muted: false }, orderBy: { slot: "desc" }, select: { id: true } });
  let sent = 0;
  for (const g of goals) for (const d of devices) if (await sendGoal(userId, g.id, d, now, deps)) sent++;
  return sent;
}

/** "Send it to this phone each morning": the main goal's year at once, with its why. */
export async function sendYear(userId: string, now = new Date(), deps: SendDeps = {}): Promise<number> {
  const today = todayKey(now);
  const goal = await prisma.yearGoal.findFirst({ where: { userId, state: "LIVE", slot: 0, toDay: { gte: today } }, orderBy: { year: "asc" } });
  const frame = goal && frameOf(goal);
  if (!goal || !frame) return 0;
  await prisma.yearNote.createMany({ data: [{ userId, goalId: goal.id, rev: goal.rev, dueDay: today, ...yearDue(goal.year, frame) }], skipDuplicates: true });
  let sent = 0;
  for (const d of deps.devices ?? (await prismaPushStore.listFor(userId))) if (await sendGoal(userId, goal.id, d, now, deps, ["YEAR"])) sent++;
  return sent;
}

// ── The runs ────────────────────────────────────────────────────────────────

/**
 * Everything a morning needs, for every goal that is on: its pay if any is owed, its line, the model's work, the line again
 * (what was written may take the place of code's own step) and today's rows. One goal's failure is not another's.
 */
export async function prepareYear(userId: string, opts: { until: Date; now?: Date; shares?: Shares; write?: boolean }, deps: YearDeps = {}): Promise<void> {
  const clock = (): Date => (deps.now ?? (() => new Date()))();
  const now = opts.now ?? clock();
  let goals: { id: string; slot: number }[];
  try {
    goals = await prisma.yearGoal.findMany({ where: { userId, state: "LIVE" }, orderBy: { slot: "asc" }, select: { id: true, slot: true } });
  } catch (err) {
    if (!isMissingYearTable(err)) console.error("year goals: not read.", err);
    return;
  }
  if (goals.length === 0) return;
  await payWhatIsOwed(userId, now).catch((err) => console.error("year goals: what is owed was not paid.", err));
  const shares = opts.shares ?? (await yearShares(userId, now));
  // What nothing waits for comes last: a host may stop a run before it is through.
  const after: (() => Promise<void>)[] = [];
  const later = deps.later ?? ((work: () => Promise<void>) => void after.push(work));
  await Promise.all(
    goals.map(async (g) => {
      const share = shares[g.id] ?? 0;
      try {
        await syncYearGoal(userId, g.id, now, share, { floor: false });
        await advanceGoal(userId, g.id, { until: opts.until, share }, { ...deps, later });
      } catch (err) {
        console.error("year goals: a goal's work was not done.", err);
      }
      try {
        const l = await syncYearGoal(userId, g.id, clock(), share);
        if (l && opts.write !== false) await writeMorning(userId, l, todayKey(clock()));
      } catch (err) {
        console.error("year goals: a goal's morning was not written.", err);
      }
    })
  );
  await allOf(after);
}

async function allOf(works: readonly (() => Promise<void>)[]): Promise<void> {
  for (const work of works) await work().catch((err) => console.error("year goals: the work after a save failed (it is saved).", err));
}

/** As long as a function may run here, less the time to save what was asked last. */
const RUN_MS = 140_000;
export interface CronDeps extends YearDeps { env?: Record<string, string | undefined>; push?: SendDeps; shares?: (userId: string, now: Date) => Promise<Shares> }
const nothing = (): Response => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
/** Asked for only when it is set; and only the live site does anything. */
function mayRun(request: Request | NextRequest, env: Record<string, string | undefined>): boolean {
  const secret = (env.CRON_SECRET ?? "").trim();
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return false;
  return settlementWritesEnabled(env);
}
export async function handlePrepare(request: Request, deps: CronDeps = {}): Promise<Response> {
  if (!mayRun(request, deps.env ?? process.env)) return nothing();
  const now = (deps.now ?? (() => new Date()))();
  const userId = getCurrentUserId();
  await prepareYear(userId, { now, until: new Date(now.getTime() + RUN_MS), shares: await deps.shares?.(userId, now) }, deps);
  return nothing();
}
export async function handleSend(request: Request, deps: CronDeps = {}): Promise<Response> {
  if (!mayRun(request, deps.env ?? process.env)) return nothing();
  const now = (deps.now ?? (() => new Date()))();
  const hour = hourOf(now, todayKey(now));
  if (hour < SEND_HOURS.from || hour >= SEND_HOURS.to) return nothing();
  const userId = getCurrentUserId();
  // What is missing is prepared first; what is ready goes at once, before anything that can wait.
  const after: (() => Promise<void>)[] = [];
  await prepareYear(userId, { now, until: new Date(now.getTime() + RUN_MS / 2), shares: await deps.shares?.(userId, now) }, { later: (work) => void after.push(work), ...deps });
  await sendMorning(userId, now, deps.push);
  await allOf(after);
  return nothing();
}
