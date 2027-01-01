/**
 * Many things of today's list sorted in one go, with one Undo (the opening screen's lighter day, and what was left over
 * after days away):
 *
 *   sortDayCore      moves one-offs to a later day, skips habits for today, drops one-offs, puts work jobs off to tomorrow
 *   undoSortDayCore  each of them back exactly where it stood
 *
 * Nothing here has a rule of its own: every row goes through the core its own button uses, so a must is refused, a deadline
 * keeps its day and a skip holds the streak as anywhere else. One row that fails stops no other; it is named in `failed`.
 * Both are safe to send twice. The day comes with the call: after 04:00 "tomorrow" would be another day, so it is refused.
 */
import { addDays, dateColumn, keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import { prisma } from "./prisma";
import { DROPPED_DAYS, LEFT_SHOWN, SORT_MAX, hasOwner, type DroppedTask } from "./lighter";
import { snoozeScheduledCore, unsnoozeScheduledCore } from "./scheduled-tasks-server";
import { abortCore, undoDecisionCore } from "./task-decisions-server";
import { rescheduleCore, skipCore, undoMoveCore, unskipCore, type LifeResult, type MoveStood } from "./tasks";

export interface SortDayInput {
  /** The life day on screen. */
  day: DayKey;
  /** One-offs, each to a day after this one. */
  moves: readonly { id: string; to: DayKey }[];
  /** Habits left out for today. */
  skips: readonly string[];
  /** One-offs that leave the list. */
  drops: readonly string[];
  /** Work jobs (ScheduledTask) put off to tomorrow. */
  work: readonly string[];
}
export interface SortFailure {
  id: string;
  error: string;
}
export interface SortDayOutcome {
  moved: string[];
  /** Only what this call skipped: what was skipped before stays so after an Undo. */
  skipped: string[];
  dropped: { id: string; decisionId: string }[];
  /** `from`: when it is due now, which its Undo compares. */
  work: { id: string; from: string }[];
  failed: SortFailure[];
}

export interface UndoSortInput {
  day: DayKey;
  /** `was`: where it stood, as the board showed it. */
  moves: readonly { id: string; was: MoveStood; to: DayKey }[];
  skips: readonly string[];
  drops: readonly { id: string; decisionId: string }[];
  work: readonly { id: string; from: string; dueAt: string; allDay: boolean }[];
}
export interface UndoSortOutcome {
  back: string[];
  failed: SortFailure[];
}

export const SORT_DAY_OVER = "A new day has started. Open the page again.";
export const SORT_TOO_MANY = `At most ${SORT_MAX} at a time.`;
export const SORT_TWICE = "Each thing can go only one way.";
export const DROP_ONE_OFFS = "Only a one-off task can be dropped here.";

const ok = <T>(value: T): LifeResult<T> => ({ ok: true, value });
const fail = <T>(error: string): LifeResult<T> => ({ ok: false, error });

/** A few at a time: each is its own rows, and the connections are shared. */
const AT_ONCE = 5;
async function each<T extends { id: string }>(items: readonly T[], failed: SortFailure[], run: (item: T) => Promise<string | null>): Promise<void> {
  for (let i = 0; i < items.length; i += AT_ONCE) {
    const batch = items.slice(i, i + AT_ONCE);
    const why = await Promise.all(
      batch.map((item) =>
        run(item).catch((err: unknown) => {
          console.error("[sort day] one row failed", err);
          return "Couldn't save that. Try again.";
        })
      )
    );
    why.forEach((error, n) => error !== null && failed.push({ id: batch[n].id, error }));
  }
}

const refused = (day: DayKey, ids: readonly string[], now: Date): string | null =>
  day !== todayKey(now) ? SORT_DAY_OVER : ids.length > SORT_MAX ? SORT_TOO_MANY : new Set(ids).size !== ids.length ? SORT_TWICE : null;
const idsOf = (rows: readonly { id: string }[]) => rows.map((r) => r.id);
const asRows = (ids: readonly string[]) => ids.map((id) => ({ id }));

export async function sortDayCore(userId: string, input: SortDayInput, now: Date = new Date()): Promise<LifeResult<SortDayOutcome>> {
  const { day, moves, skips, drops, work } = input;
  const no = refused(day, [...idsOf(moves), ...skips, ...drops, ...work], now);
  if (no) return fail(no);
  const [skippedBefore, dropRows, dropped] = await Promise.all([
    skips.length ? prisma.taskInstance.findMany({ where: { userId, templateId: { in: [...skips] }, day: dateColumn(day), status: "SKIPPED" }, select: { templateId: true } }) : [],
    drops.length ? prisma.taskTemplate.findMany({ where: { userId, id: { in: [...drops] } }, select: { id: true, recurrence: true, compulsory: true, archivedAt: true } }) : [],
    // Sent a second time (its answer never came): the decision the first one wrote is the one to undo.
    drops.length ? prisma.taskDecision.findMany({ where: { userId, templateId: { in: [...drops] }, kind: "ABORT", scope: "SERIES", undoneAt: null, day: dateColumn(day) }, select: { id: true, templateId: true } }) : [],
  ]);
  const before = new Set(skippedBefore.map((r) => r.templateId));
  const out: SortDayOutcome = { moved: [], skipped: [], dropped: [], work: [], failed: [] };

  await each(moves, out.failed, async ({ id, to }) => {
    if (to <= day) return "Pick a later day.";
    const res = await rescheduleCore(userId, id, to, now);
    if (!res.ok) return res.error;
    out.moved.push(id);
    return null;
  });
  await each(asRows(skips), out.failed, async ({ id }) => {
    if (before.has(id)) return null;
    const res = await skipCore(userId, id, now);
    if (!res.ok) return res.error;
    out.skipped.push(id);
    return null;
  });
  await each(asRows(drops), out.failed, async ({ id }) => {
    const row = dropRows.find((r) => r.id === id);
    if (!row) return "That task no longer exists.";
    // A habit dropped would end for good, and a must is never dropped from a list of leftovers.
    if (row.recurrence || row.compulsory) return DROP_ONE_OFFS;
    if (row.archivedAt) {
      const was = dropped.find((d) => d.templateId === id);
      if (was) out.dropped.push({ id, decisionId: was.id });
      return null;
    }
    const res = await abortCore(userId, id, { scope: "SERIES", reasonTag: "NOT_NEEDED" }, now);
    if (!res.ok) return res.error;
    out.dropped.push({ id, decisionId: res.value.decisionId });
    return null;
  });
  await each(asRows(work), out.failed, async ({ id }) => {
    const res = await snoozeScheduledCore(userId, id, "tomorrow", now);
    if (!res.ok) return res.error;
    out.work.push({ id, from: res.value.dueAt });
    return null;
  });
  return ok(out);
}

export async function undoSortDayCore(userId: string, input: UndoSortInput, now: Date = new Date()): Promise<LifeResult<UndoSortOutcome>> {
  const { day, moves, skips, drops, work } = input;
  const no = refused(day, [...idsOf(moves), ...skips, ...idsOf(drops), ...idsOf(work)], now);
  if (no) return fail(no);
  const out: UndoSortOutcome = { back: [], failed: [] };
  const back = (id: string): null => {
    out.back.push(id);
    return null;
  };
  await each(moves, out.failed, async ({ id, was, to }) => {
    const res = await undoMoveCore(userId, id, was, now, to);
    return res.ok || (await standsAt(userId, id, was)) ? back(id) : res.error;
  });
  await each(asRows(skips), out.failed, async ({ id }) => {
    const res = await unskipCore(userId, id, day);
    return res.ok ? back(id) : res.error;
  });
  await each(drops, out.failed, async ({ id, decisionId }) => {
    const res = await undoDecisionCore(userId, decisionId, now);
    return res.ok ? back(id) : res.error;
  });
  await each(work, out.failed, async ({ id, from, dueAt, allDay }) => {
    const res = await unsnoozeScheduledCore(userId, id, { from, dueAt, allDay }, undefined, now);
    if (res.ok) return back(id);
    // An Undo sent twice: the first one has put it back already.
    const row = await prisma.scheduledTask.findFirst({ where: { id, userId }, select: { dueAt: true, allDay: true } });
    return row && row.dueAt.toISOString() === dueAt && row.allDay === allDay ? back(id) : res.error;
  });
  return ok(out);
}

/** An Undo sent twice: the task is where it was already. */
async function standsAt(userId: string, id: string, was: MoveStood): Promise<boolean> {
  const row = await prisma.taskTemplate.findFirst({ where: { id, userId, archivedAt: null, completedAt: null }, select: { dueDay: true, dueKind: true, planDay: true } });
  const at = (d: DayKey | null) => (d === null ? null : dateColumn(d).getTime());
  return row !== null && (row.dueDay?.getTime() ?? null) === at(was.dueDay) && row.dueKind === was.dueKind && (row.planDay?.getTime() ?? null) === at(was.planDay);
}

/** One-offs dropped in the last DROPPED_DAYS and still gone, newest first. Not a goal's own or a roadmap's: those come back with it. */
export async function loadDropped(userId: string, day: DayKey): Promise<DroppedTask[]> {
  const rows = await prisma.taskDecision.findMany({
    where: { userId, kind: "ABORT", scope: "SERIES", undoneAt: null, day: { gt: dateColumn(addDays(day, -DROPPED_DAYS)) }, template: { archivedAt: { not: null }, completedAt: null, boardId: null } },
    orderBy: { createdAt: "desc" },
    take: SORT_MAX,
    select: { templateId: true, day: true, template: { select: { title: true, recurrence: true, captureKey: true } } },
  });
  const seen = new Set<string>();
  return rows.flatMap((r) => {
    if (r.template.recurrence || hasOwner(r.template.captureKey) || seen.has(r.templateId)) return [];
    seen.add(r.templateId);
    return [{ id: r.templateId, title: r.template.title, day: keyOfDateColumn(r.day) }];
  }).slice(0, LEFT_SHOWN);
}

// ── What the browser sent ─────────────────────────────────────────────────

const isId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 64;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (x: unknown): x is DayKey => typeof x === "string" && DAY_RE.test(x);
const dayOr = (x: unknown): DayKey | null => (isDay(x) ? x : null);
const objects = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((v): v is Record<string, unknown> => typeof v === "object" && v !== null) : []);
const ids = (x: unknown): string[] => (Array.isArray(x) ? x.filter(isId) : []);

export function cleanSortInput(raw: unknown): SortDayInput | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isDay(r.day)) return null;
  return { day: r.day, moves: objects(r.moves).flatMap((m) => (isId(m.id) && isDay(m.to) ? [{ id: m.id, to: m.to }] : [])), skips: ids(r.skips), drops: ids(r.drops), work: ids(r.work) };
}

export function cleanUndoInput(raw: unknown): UndoSortInput | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (!isDay(r.day)) return null;
  return {
    day: r.day,
    moves: objects(r.moves).flatMap((m) => {
      const was = (m.was ?? null) as Record<string, unknown> | null;
      if (!isId(m.id) || !isDay(m.to) || typeof was !== "object" || was === null) return [];
      const dueKind = was.dueKind === "DEADLINE" || was.dueKind === "PLANNED" ? was.dueKind : null;
      return [{ id: m.id, to: m.to, was: { dueDay: dayOr(was.dueDay), dueKind, planDay: dayOr(was.planDay) } }];
    }),
    skips: ids(r.skips),
    drops: objects(r.drops).flatMap((d) => (isId(d.id) && isId(d.decisionId) ? [{ id: d.id, decisionId: d.decisionId }] : [])),
    work: objects(r.work).flatMap((w) => (isId(w.id) && typeof w.from === "string" && typeof w.dueAt === "string" && typeof w.allDay === "boolean" ? [{ id: w.id, from: w.from, dueAt: w.dueAt, allDay: w.allDay }] : [])),
  };
}
