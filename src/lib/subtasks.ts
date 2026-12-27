/**
 * A task's or habit's steps (subtasks): the pure rules. Shared by the server (src/lib/subtasks-server.ts, the tick in
 * src/lib/tasks.ts stepTickCore) and the board.
 *
 *   - No task has steps until the user adds them in its drawer (Edit → Steps). Capture never makes one.
 *   - Ticking steps pays a share of the task's own price: done ÷ total, through the K factor of its one TASK row
 *     (life-grade priceTask), re-priced each time the share changes. Every step done pays the whole price.
 *   - A compulsory task (a must) pays nothing for a part: only once every step is done, and then in full.
 *   - Once a task was paid by a whole tick (Done, its minimum, a make-up), its steps are a checklist only. So is one a
 *     whole tick finished after an earlier day's steps paid a part of it (wholeTickReceipt).
 *   - A task its steps paid a part of is never done at its minimum: only the rest is left (partPaidRefusal).
 *   - A habit's steps start again each day. A one-off is one piece of work: a step ticked on an earlier day stays
 *     ticked, and what that day paid for it is never paid again (restShareOf).
 */
import { completesItself, type Receipt, type StepShare } from "./life-types";

/** At most this many steps on one task. */
export const STEPS_MAX = 12;
/** A step's title, at most. */
export const STEP_TITLE_MAX = 80;

export const STEPS_NOT_READY = "Steps need a one-time database update first.";

export interface Subtask {
  id: string;
  title: string;
  ord: number;
}

/** A template's steps and which of them are ticked on the board's day. */
export interface SubtaskDay {
  items: Subtask[];
  /** The ids ticked on the day, or for a one-off on any day up to it (only ids among `items`). */
  done: string[];
  /** A one-off's: the share of its price other days already paid through its steps (0 to 1). Absent: none. */
  before?: number;
}

/** What a set of ticked steps pays: nothing, or its share of the price. */
export type StepPay = { kind: "none" } | { kind: "pay"; steps: StepShare };

/**
 * The rule. Nothing ticked pays nothing; a must pays only when every step is done (then in full); anything else pays
 * the share ticked, less what other days already paid for a one-off (`before`).
 */
export function stepPayOf(p: { compulsory: boolean; done: number; total: number; before?: number }): StepPay {
  const total = Math.max(0, Math.floor(p.total));
  const done = Math.max(0, Math.min(total, Math.floor(p.done)));
  if (total === 0 || done === 0) return { kind: "none" };
  if (p.compulsory && done < total) return { kind: "none" };
  if (!p.before || p.before <= 0) return { kind: "pay", steps: { done, total } };
  const steps = restShareOf({ done, total, before: p.before });
  return steps ? { kind: "pay", steps } : { kind: "none" };
}

/** A share's parts, at most (life-grade stepShareOf takes no more). */
const SHARE_PARTS_MAX = 50;
/** Rounding noise in a sum of thirds. */
const SHARE_EPS = 1e-6;

/**
 * What is left to pay of a one-off with `done` of `total` steps ticked when other days already paid `before` of it:
 * whole steps of its list, so all its days together never pay more than its price. Every step done pays all that is
 * left, even when steps were added or removed since (then the nearest fraction that is not more). Null: nothing is
 * due now. Every step done always has a share (0 of the steps at worst), so the task can close.
 */
export function restShareOf(p: { done: number; total: number; before: number }): StepShare | null {
  const { done, total } = p;
  if (total <= 0) return null;
  const all = done >= total;
  const left = Math.min(1, done / total) - Math.max(0, p.before);
  if (left <= SHARE_EPS) return all ? { done: 0, total } : null;
  const whole = Math.floor(left * total + SHARE_EPS);
  if (!all || Math.abs(left * total - whole) <= SHARE_EPS * total) return whole > 0 ? { done: whole, total } : null;
  let best: StepShare = { done: 0, total };
  for (let parts = 1; parts <= SHARE_PARTS_MAX; parts++) {
    const n = Math.floor(left * parts + SHARE_EPS);
    if (n / parts > best.done / best.total + SHARE_EPS) best = { done: n, total: parts };
  }
  return best;
}

/** The share of a task its live step-paid TASK rows paid (each row's receipt; a row an UNDO negated pays nothing). */
export function paidShareOf(rows: readonly { id: string; source: string; dedupeKey: string | null; receipt: unknown }[]): number {
  const undone = new Set(rows.flatMap((r) => (r.source === "UNDO" && r.dedupeKey?.startsWith("undo:") ? [r.dedupeKey.slice(5)] : [])));
  let share = 0;
  for (const r of rows) {
    const s = r.source === "TASK" && !undone.has(r.id) ? shareOf(r.receipt) : null;
    if (s && s.total > 0) share += s.done / s.total;
  }
  return Math.min(1, share);
}

/**
 * Whether a tick its steps paid left the task unfinished: a habit with steps still open, or a one-off not closed. A
 * one-off's last day may pay a share too (the rest of it), so its receipt alone can't say.
 */
export function isPartPaid(t: { recurring: boolean; completed: boolean }, steps: StepShare | null): boolean {
  return !!steps && (t.recurring ? steps.done < steps.total : !t.completed);
}

/** Why a task its steps paid a part of can't be done at its minimum, in the board's own words. */
export function partPaidRefusal(title: string): string {
  return `Part of ${title} is paid already: tick its other steps.`;
}

/** "2 of 5 steps". */
export function stepsLine(done: number, total: number): string {
  return `${done} of ${total} step${total === 1 ? "" : "s"}`;
}

/** A must's note under its steps. */
export const MUST_STEPS_NOTE = "A must pays only when every step is done.";
/** A task's note under its steps. */
export const PART_STEPS_NOTE = "Each step you tick pays its share of the task.";

/** A step's title as typed: trimmed, inner whitespace folded, at most STEP_TITLE_MAX; null when empty. */
export function cleanStepTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim().slice(0, STEP_TITLE_MAX).trim();
  return t.length > 0 ? t : null;
}

/**
 * Which tasks can have steps: tasks and habits, never a goal, an idea draft or a study task (reviews complete it). A
 * pages task (blueprint P24) is ticked by hand, so it can (while proof is in force its steps are a checklist).
 */
export function stepsAllowed(t: { kind: string; autoMetric: string | null }): boolean {
  return (t.kind === "TASK" || t.kind === "HABIT") && !completesItself(t.autoMetric);
}

/** The next tick set: one step on or off, or every step on (null id, done) or off (null id, not done). */
export function nextTicks(ids: readonly string[], ticked: ReadonlySet<string>, change: { stepId: string | null; done: boolean }): Set<string> {
  const valid = new Set(ids);
  const out = new Set([...ticked].filter((id) => valid.has(id)));
  if (change.stepId === null) return change.done ? new Set(ids) : new Set();
  if (!valid.has(change.stepId)) return out;
  if (change.done) out.add(change.stepId);
  else out.delete(change.stepId);
  return out;
}

/** A stored receipt's step share, and whether a whole tick paid it. */
function shareOf(receipt: unknown): (StepShare & { whole: boolean }) | null {
  if (!receipt || typeof receipt !== "object") return null;
  const s = (receipt as { steps?: unknown }).steps;
  if (!s || typeof s !== "object") return null;
  const { done, total, whole } = s as { done?: unknown; total?: unknown; whole?: unknown };
  return typeof done === "number" && typeof total === "number" ? { done, total, whole: whole === true } : null;
}

/** Whether a stored receipt was paid through steps (so it is re-priced as they change). A whole tick's never was. */
export function paidByStepsOf(receipt: unknown): StepShare | null {
  const s = shareOf(receipt);
  return s && !s.whole ? { done: s.done, total: s.total } : null;
}

/**
 * A whole tick's receipt. One that paid only what earlier days' steps left holds a share too, so it is marked whole:
 * the payment stands whatever its steps do later. Any other whole tick's receipt holds no share and is unchanged.
 */
export function wholeTickReceipt(receipt: Receipt): Receipt {
  return receipt.steps ? { ...receipt, steps: { ...receipt.steps, whole: true } as StepShare } : receipt;
}
