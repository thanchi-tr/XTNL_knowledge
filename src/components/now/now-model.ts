/**
 * The opening screen's list, as pure rules (scripts/now-check.ts runs them): what is asked today, one thing at a time.
 *
 *   itemsOf(input)            everything today still asks for, in order: a work job whose time has come, the check-in,
 *                             the weigh-in, the cards, what is late, the main goal, then the rest as the board has it (musts, planned, work, habits)
 *   queueOf(items, put)       the same without what was put off or skipped, and what was put off, kept apart
 *   progressOf(…)             the bar: done today against everything today asked for, the same after a reload
 *   parsePut / putText        what was put off or skipped today, as one short cookie (nothing about it is stored elsewhere)
 *
 * The rows come from the board itself (today-board buildBoard), so this never decides what is due.
 */
import type { Board, BoardRow } from "@/lib/today-board";
import type { ScheduledView } from "@/lib/scheduled-tasks";
import { addDays, dayKeyOf, daysBetween, type DayKey } from "@/lib/life-day";
import { rowAccentOf, splitTodayLane } from "@/components/today/board-ui";
import { isGoalTaskKey } from "@/lib/goal-day";
import { dateOf, dayOf, many, spanOf } from "@/lib/now-box";

export type DueWork = ScheduledView & { boardName: string };
export type Tone = "late" | "must" | "habit" | "plain";

export type NowItem = { id: string; title: string; minutes: number; tone: Tone; note: string } & (
  | { kind: "mood" | "weigh" | "cards" }
  | { kind: "task" | "ideas"; row: BoardRow }
  | { kind: "work"; work: DueWork }
);
export type TaskItem = Extract<NowItem, { row: BoardRow }>;

export const MOOD_MIN = 0.2;
export const WEIGH_MIN = 0.3;
/** 20 seconds a card, as the rest of the app counts it. */
export const CARD_MIN = 1 / 3;
const WORK_MIN = 10;

export const taskId = (row: Pick<BoardRow, "template" | "lane">) => `${row.lane === "yesterday" ? "y" : "t"}:${row.template.id}`;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The quiet line over a task: what kind it is, how long, and why today. */
export function noteOf(row: BoardRow, today: DayKey): string {
  const accent = rowAccentOf(row);
  const parts = [isGoalTaskKey(row.template.captureKey) ? "Your goal" : accent === "must" ? "Must" : accent === "habit" ? "Habit" : "Task", spanOf(row.estMinutes)];
  if (row.lane === "yesterday") parts.push("from yesterday");
  else if (row.late && row.template.dueDay) {
    const n = daysBetween(row.template.dueDay, today);
    parts.push(n > 0 ? `${many(n, "day")} late` : "late");
  } else if (row.dueLabel) parts.push(row.dueLabel);
  else if (row.progress && !row.auto) parts.push(row.progress.label);
  else if (accent === "habit" && row.streakDays > 1) parts.push(`${row.streakDays} days in a row`);
  return parts.join(", ");
}

export function taskItem(row: BoardRow, today: DayKey): TaskItem {
  const late = row.late || row.lane === "yesterday";
  return { id: taskId(row), kind: "task", title: row.template.title, minutes: row.estMinutes, tone: late ? "late" : (rowAccentOf(row) ?? "plain"), note: noteOf(row, today), row };
}

export function workItem(w: DueWork, today: DayKey, nowMs: number): NowItem {
  const at = Date.parse(w.dueAt);
  const day = dayKeyOf(new Date(at));
  const late = w.allDay ? day < today : at < nowMs;
  const time = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", minute: "2-digit" }).format(new Date(at)).toLowerCase();
  const when = day < today ? `${many(daysBetween(day, today), "day")} late` : w.allDay ? "today" : late ? `late, ${time}` : time;
  return { id: `w:${w.id}`, kind: "work", title: w.title, minutes: WORK_MIN, tone: late ? "late" : "plain", note: [w.boardName, w.customer?.name, when].filter(Boolean).join(", "), work: w };
}

export interface ItemsInput {
  board: Pick<Board, "today" | "must" | "todayRows">;
  askMood: boolean;
  askWeigh: boolean;
  /** Cards left in this batch. */
  cards: number;
  work: readonly DueWork[];
  /** Rows not asked today that were picked by hand (from Anytime, or yesterday's), first. */
  picked: readonly BoardRow[];
  nowMs: number;
}

/** Whether a row of today is asked here at all: open, and not one that rests or is a side quest. */
const asked = (r: BoardRow) => r.state === "open" && !r.heldToday && !r.side;

export function itemsOf({ board, askMood, askWeigh, cards, work, picked, nowMs }: ItemsInput): NowItem[] {
  const { planned, habits } = splitTodayLane(board.todayRows);
  const row = (r: BoardRow) => taskItem(r, board.today);
  const jobs = work.map((w) => workItem(w, board.today, nowMs));
  const rest: NowItem[] = [...board.must.filter(asked).map(row), ...planned.filter(asked).map(row), ...jobs, ...habits.filter(asked).map(row)];
  // A study task that waits on new ideas completes itself: the box is how it is done. One that waits on reviews is the cards.
  const ideas = [...board.must, ...board.todayRows]
    .filter((r) => r.state === "locked" && r.template.autoMetric === "IDEAS")
    .map((r): NowItem => ({ id: taskId(r), kind: "ideas", title: r.template.title, minutes: 2, tone: rowAccentOf(r) ?? "plain", note: r.progress ? cap(r.progress.label) : "Completes itself", row: r }));
  const first: NowItem[] = [];
  if (askMood) first.push({ id: "mood", kind: "mood", title: "How do you feel right now?", minutes: MOOD_MIN, tone: "plain", note: "Check in, 5 seconds" });
  if (askWeigh) first.push({ id: "weigh", kind: "weigh", title: "What do you weigh today?", minutes: WEIGH_MIN, tone: "plain", note: "Weigh-in" });
  if (cards > 0) first.push({ id: "cards", kind: "cards", title: `${many(cards, "card")} to review`, minutes: cards * CARD_MIN, tone: "plain", note: spanOf(cards * CARD_MIN) });
  // A call set for 10:00 is why the reminder rang: it can't wait behind the cards.
  const rang = jobs.filter((i) => i.kind === "work" && !i.work.allDay && i.tone === "late" && dayKeyOf(new Date(i.work.dueAt)) === board.today);
  const late = rest.filter((i) => i.tone === "late" && !rang.includes(i));
  // The main goal comes before the other tasks: it is what the day is for.
  const [goal, others] = [true, false].map((g) => rest.filter((i) => i.tone !== "late" && (i.kind === "task" && isGoalTaskKey(i.row.template.captureKey)) === g));
  return [...picked.filter((r) => r.state === "open").map(row), ...rang, ...first, ...late, ...goal, ...others, ...ideas];
}

// ── Put off, and skipped ──────────────────────────────────────────────────

export interface Put {
  /** Put off for later today, in the order it was. A work job as "s:" waits only until its time comes, as "w:" until it is asked for. */
  later: readonly string[];
  /** Left out for today: a check-in, a weigh-in, the cards after a batch. */
  skip: readonly string[];
}
export const NOTHING_PUT: Put = { later: [], skip: [] };
export const PUT_COOKIE = "xtnl_now";
const PUT_MAX = 60;
const ID = /^(?:mood|weigh|cards|[tyws]:[A-Za-z0-9_-]{1,64})$/;

export function putText(day: DayKey, put: Put): string {
  return [day, put.later.slice(-PUT_MAX).join(","), put.skip.slice(-PUT_MAX).join(",")].join("|");
}
export function parsePut(raw: string | null | undefined, day: DayKey): Put {
  const [d, later = "", skip = ""] = (raw ?? "").split("|");
  if (d !== day) return NOTHING_PUT;
  const ids = (s: string) => [...new Set(s.split(",").filter((x) => ID.test(x)))].slice(0, PUT_MAX);
  return { later: ids(later), skip: ids(skip) };
}
/** A job's one id, however it was put off. */
const bareId = (id: string) => id.replace(/^s:/, "w:");
const without = (ids: readonly string[], gone: readonly string[]) => ids.filter((x) => !gone.some((g) => bareId(g) === bareId(x)));
export const putOff = (p: Put, id: string): Put => ({ ...p, later: [...without(p.later, [id]), id] });
export const skipped = (p: Put, id: string): Put => ({ later: without(p.later, [id]), skip: [...without(p.skip, [id]), id] });
/** Asked again: neither put off nor skipped. */
export const askedAgain = (p: Put, ids: readonly string[]): Put => ({ later: without(p.later, ids), skip: without(p.skip, ids) });
/** How a job with a time still to come is put off: until then. */
export const untilItsTime = (w: { id: string }) => `s:${w.id}`;

export function queueOf(items: readonly NowItem[], put: Put): { queue: NowItem[]; waiting: NowItem[] } {
  const left = items.filter((i) => !put.skip.includes(i.id));
  const waiting = put.later.flatMap((id) => left.find((i) => i.id === bareId(id) && !(id !== i.id && i.tone === "late")) ?? []);
  const queue = left.filter((i) => !waiting.includes(i));
  return { queue, waiting };
}

/** The thing on screen stays there whatever lands around it, until it is done, moved or put off. */
export const currentOf = (queue: readonly NowItem[], id: string | null): NowItem | null => queue.find((i) => i.id === id) ?? queue[0] ?? null;

// ── The line and the bar over it ──────────────────────────────────────────

export function leftOf(items: readonly NowItem[], cards: number): { n: number; minutes: number } {
  return { n: items.reduce((n, i) => n + (i.kind === "cards" ? cards : 1), 0), minutes: items.reduce((m, i) => m + i.minutes, 0) };
}

export interface ProgressInput {
  /** Work jobs finished today: the board doesn't hold them. */
  workDone: number;
  board: Pick<Board, "must" | "todayRows">;
  /** Everything still asked for, put off or not. */
  left: readonly NowItem[];
  moodDone: boolean;
  weighDone: boolean;
  /** Cards answered in this batch, and cards in it. */
  cards: { done: number; of: number; before: boolean };
}

export interface Progress {
  done: number;
  of: number;
  /** How much of the batch of cards is behind you, while it is under way. */
  part: number;
}

export function progressOf({ board, workDone, left, moodDone, weighDone, cards }: ProgressInput): Progress {
  const kept = [...board.must, ...board.todayRows].filter((r) => r.state === "done").length;
  const under = left.some((i) => i.kind === "cards");
  const done = kept + workDone + Number(moodDone) + Number(weighDone) + Number(!under && (cards.done > 0 || cards.before));
  return { done, of: done + left.length, part: under && cards.of > 0 ? cards.done / cards.of : 0 };
}

/** Past this many the bar is one piece: its pieces would be thinner than the gaps between them. */
export const SEGMENTS_MAX = 16;

// ── Another day ───────────────────────────────────────────────────────────

/** The days "Another day" offers: tomorrow, then every other day of the week ahead. */
export function daysOffered(today: DayKey, blocked: (day: DayKey) => string | null): { day: DayKey; name: string; sub: string }[] {
  return [1, 2, 4, 6].flatMap((n) => {
    const day = addDays(today, n);
    if (blocked(day)) return [];
    const name = dayOf(day, today);
    return [{ day, name: n === 1 ? name : (LONG[name.slice(0, 3)] ?? name), sub: dateOf(day, today) }];
  });
}
const LONG: Readonly<Record<string, string>> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

// ── Undo ──────────────────────────────────────────────────────────────────

export interface Undoable {
  id: string;
  /** What Undo takes back, for its accessible name and for the line after it: "Undone: Wash the dishes". */
  what: string;
  /** Until when (ms). */
  until: number;
  /** The thing it puts back on the list: it comes up again, so what was undone is in front of you. */
  brings?: string;
  /** Said instead of "Undone: …", when a part of it stays. */
  undone?: string;
  /** Null when it is taken back; else why not. */
  run: () => Promise<string | null>;
}
/** Something that can't be taken back. What came before it is out of reach: Undo never reaches past the last thing done. */
export const noUndo = (id: string): Undoable => ({ id, what: "", until: 0, run: async () => null });
export const UNDO_KEPT = 12;
/** One more done. Two in a row that can't be taken back are one. */
export function withUndo(stack: readonly Undoable[], u: Undoable): Undoable[] {
  const rest = stack.filter((x) => x.id !== u.id);
  return (u.until === 0 && rest.at(-1)?.until === 0 ? rest : [...rest, u]).slice(-UNDO_KEPT);
}
/** The last thing done, while it can still be taken back. Never an older one: the button says only "Undo". */
export function undoOf(stack: readonly Undoable[], nowMs: number): Undoable | null {
  const last = stack.at(-1);
  return last && last.until > nowMs ? last : null;
}
