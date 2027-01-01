/**
 * The opening screen's list, as pure rules (scripts/now-check.ts runs them): what is asked today, one thing at a time.
 *
 *   itemsOf(input)            everything today still asks for, in order: a work job whose time has come, the check-in,
 *                             the weigh-in, yesterday's open rows, the cards, what is late, the main goal, then the rest as the board has it (musts, planned, work, habits)
 *   queueOf(items, put)       the same without what was put off or skipped, and what was put off, kept apart
 *   stopped(put, queue)       everything still asked put off at once: "Stop for today"
 *   tomorrowWay(item)         what "Tomorrow" does with one thing put off, and what it is said to do before and after
 *   endOfferOf(…)             the one thing the finished screen may still offer; goalOfferOf(…) its words for a goal
 *   threeLeft(…)              the last open one of the day's three; threeName(…) what it is called here, threeWay(…) where it starts
 *   threeNow(…)               the day's three with what was tapped since the page was read; chestLineOf(…) the line at the top that counts them
 *   goalAheadOf(…)            the goal's practice ticked here that the page's figures do not have yet, for the day's end
 *   doneLineOf(…)             the line under Done: what this tap is about to bring; closesThree(…) whether it is the chest
 *   cardXpOf / cardRoomOf     what the cards answered here added to the level, and how much of that today still takes
 *   chestReady(…)             whether today's chest waits; welcomeDays(…) the days missed, for the first screen after them
 *   sealLines(evs, shown)     what the day brought that waited for its end, a line each, without what is shown beside it
 *   startsOf(…)               what was never begun, offered in place of that on a day with nothing in it
 *   sinceLine(…)              "Yesterday: low and tired. Today: calm.", and nothing on a hard day
 *   roseLine / cardMovesOf    what the cards rated here did to their levels: one card's line, and the whole of it
 *   progressOf(…)             done today against everything today asked for, the same after a reload
 *   parsePut / putText        what was put off or skipped today, as one short cookie (nothing about it is stored elsewhere),
 *                             with what was put away for a week (putAway, awayUntil), which outlives the day
 *
 * The rows come from the board itself (today-board buildBoard), so this never decides what is due.
 */
import { isDoneStatus, moveBlockOf, type Board, type BoardData, type BoardRow } from "@/lib/today-board";
import type { ScheduledView } from "@/lib/scheduled-tasks";
import { addDays, dayKeyOf, daysBetween, type DayKey } from "@/lib/life-day";
import { rowAccentOf, runKeptOf, splitTodayLane } from "@/components/today/board-ui";
import { MIN_PRACTICE, goalTaskOf, isGoalTaskKey, practiceMinutesOf } from "@/lib/goal-day";
import { needsPeople } from "@/lib/mind-support";
import { HARD_CHECK, HARD_DAY } from "@/lib/hard-day";
import { WELCOME_AFTER } from "@/lib/lighter";
import { GOALS_PATH, goalHref, type MainGoalView } from "@/lib/goal-view";
import { mainPracticeOf } from "@/lib/goal-words";
import { NOTHING_AHEAD, type GoalAhead } from "@/lib/goal-end";
import { answersWanted, planNote } from "@/lib/note-card";
import { dateOf, dayOf, many, spanOf } from "@/lib/now-box";
import { ideaMovesOf, movesLineOf, type CardResult, type IdeaMove } from "@/components/workspace/review-model";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import type { DaysView } from "@/lib/reward-types";
import type { CelebrationEvent } from "@/lib/celebration-types";

export type DueWork = ScheduledView & { boardName: string };
export type Tone = "late" | "must" | "habit" | "plain";

export type NowItem = { id: string; title: string; minutes: number; tone: Tone; note: string } & (
  | { kind: "mood" | "weigh" | "cards" }
  | { kind: "yesterday"; rows: BoardRow[] }
  | { kind: "task" | "ideas"; row: BoardRow }
  | { kind: "work"; work: DueWork }
);
export type TaskItem = Extract<NowItem, { row: BoardRow }>;

export const MOOD_MIN = 0.2;
export const WEIGH_MIN = 0.3;
const YESTERDAY_MIN = 0.3;
/** 20 seconds a card, as the rest of the app counts it. */
export const CARD_MIN = 1 / 3;
const WORK_MIN = 10;

export const taskId = (row: Pick<BoardRow, "template" | "lane">) => `${row.lane === "yesterday" ? "y" : "t"}:${row.template.id}`;
/** Yesterday's open rows are asked together, as one thing. */
export const YESTERDAY_ID = "yesterday";
/** What comes back up when a tick is undone: one of yesterday's rows is in the list of them, unless it was picked on its own. */
export const broughtBack = (id: string, pickedByHand: ReadonlySet<string>): string => (id.startsWith("y:") && !pickedByHand.has(id) ? YESTERDAY_ID : id);

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The quiet line over a task: what kind it is, how long, and why today. */
export function noteOf(row: BoardRow, today: DayKey): string {
  const accent = rowAccentOf(row);
  const run = accent === "habit" ? runKeptOf(row) : null;
  const parts = [isGoalTaskKey(row.template.captureKey) ? "Your goal" : accent === "must" ? "Must" : accent === "habit" ? "Habit" : "Task", spanOf(row.estMinutes)];
  if (row.lane === "yesterday") parts.push("from yesterday");
  else if (row.late && row.template.dueDay) {
    const n = daysBetween(row.template.dueDay, today);
    parts.push(n > 0 ? `${many(n, "day")} late` : "late");
  } else if (row.dueLabel) parts.push(row.dueLabel);
  else if (row.progress && !row.auto) parts.push(row.progress.label);
  else if (run && !run.startsWith("streak")) parts.push(run);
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
  /** Yesterday's rows, recordable until the day turns. */
  yesterday?: readonly BoardRow[];
  nowMs: number;
  /** The year's goals in their order, by their tasks' keys: the main one comes first. */
  first?: readonly string[];
}

/** Whether a row of today is asked here at all: open, and not one that rests or is a side quest. */
const asked = (r: BoardRow) => r.state === "open" && !r.heldToday && !r.side;

export function itemsOf({ board, askMood, askWeigh, cards, work, picked, yesterday = [], nowMs, first: keys = [] }: ItemsInput): NowItem[] {
  const { planned, habits } = splitTodayLane(board.todayRows);
  const row = (r: BoardRow) => taskItem(r, board.today);
  const jobs = work.map((w) => workItem(w, board.today, nowMs));
  const rest: NowItem[] = [...board.must.filter(asked).map(row), ...planned.filter(asked).map(row), ...jobs, ...habits.filter(asked).map(row)];
  // A study task that waits on new ideas completes itself: the box is how it is done. One that waits on reviews is the cards.
  const ideas = [...board.must, ...board.todayRows]
    .filter((r) => r.state === "locked" && r.template.autoMetric === "IDEAS")
    .map((r): NowItem => ({ id: taskId(r), kind: "ideas", title: r.template.title, minutes: 2, tone: rowAccentOf(r) ?? "plain", note: r.progress ? cap(r.progress.label) : "Completes itself", row: r }));
  const first: NowItem[] = [];
  if (askMood) first.push({ id: "mood", kind: "mood", title: "How do you feel right now?", minutes: MOOD_MIN, tone: "plain", note: "Check-up, four taps" });
  if (askWeigh) first.push({ id: "weigh", kind: "weigh", title: "What do you weigh today?", minutes: WEIGH_MIN, tone: "plain", note: "Weigh-in" });
  // Early: it can be answered only until the day turns, and it is no use behind a full list.
  const open = yesterday.filter((r) => r.state === "open" && !r.heldToday && !picked.some((p) => taskId(p) === taskId(r)));
  if (open.length > 0) first.push({ id: YESTERDAY_ID, kind: "yesterday", title: "Did you do any of these yesterday?", minutes: YESTERDAY_MIN, tone: "plain", note: "Yesterday, until 4 am", rows: open });
  if (cards > 0) first.push({ id: "cards", kind: "cards", title: `${many(cards, "card")} to review`, minutes: cards * CARD_MIN, tone: "plain", note: spanOf(cards * CARD_MIN) });
  // A call set for 10:00 is why the reminder rang: it can't wait behind the cards.
  const rang = jobs.filter((i) => i.kind === "work" && !i.work.allDay && i.tone === "late" && dayKeyOf(new Date(i.work.dueAt)) === board.today);
  const late = rest.filter((i) => i.tone === "late" && !rang.includes(i));
  // The main goal comes before the other tasks: it is what the day is for.
  const [goal, others] = [true, false].map((g) => rest.filter((i) => i.tone !== "late" && (i.kind === "task" && isGoalTaskKey(i.row.template.captureKey)) === g));
  const place = (i: NowItem): number => { const at = i.kind === "task" ? keys.indexOf(i.row.template.captureKey ?? "") : -1; return at < 0 ? keys.length : at; };
  goal.sort((a, b) => place(a) - place(b));
  return [...picked.filter((r) => r.state === "open").map(row), ...rang, ...first, ...late, ...goal, ...others, ...ideas];
}

/** What a thing is called in a list, where the question over it doesn't fit. */
export const listName = (i: NowItem): string => (i.kind === "mood" ? "Check in" : i.kind === "weigh" ? "Weigh-in" : i.kind === "yesterday" ? "What you did yesterday" : i.title);

// ── Put off, and skipped ──────────────────────────────────────────────────

export interface Put {
  /** Put off for later today, in the order it was. A work job as "s:" waits only until its time comes, as "w:" until it is asked for. */
  later: readonly string[];
  /** Left out for today: a check-in, a weigh-in, the cards after a batch, a chest or a choice kept for later. And HARD_DAY. */
  skip: readonly string[];
  /** Offers put away for some days, each with the day it may come back: "goal@2027-01-08". Absent with none. */
  away?: readonly string[];
}
export const NOTHING_PUT: Put = { later: [], skip: [] };
/** Something typed today asked for people to talk to, here or on another page: no light, no chest by itself and nothing to pick until tomorrow. Only that, never the words. */
export { HARD_CHECK, HARD_DAY, PUT_COOKIE } from "@/lib/hard-day";
/** The same mark from a check-up: its Undo takes this one back, never one that came from something typed. */
const HARD: readonly string[] = [HARD_DAY, HARD_CHECK];
export const isHardDay = (p: Put): boolean => p.skip.some((x) => HARD.includes(x));
/** The list as it was, for the Undo of "Stop for today": what the day has been marked with since, and what was put away, stay. */
export const listBack = (was: Put, now: Put): Put => ({ ...now, later: was.later, skip: [...new Set([...was.skip, ...now.skip.filter((x) => HARD.includes(x))])] });
const PUT_MAX = 60;
const ID = /^(?:mood|weigh|yesterday|cards|chest|chest-y|welcome|left|light(?:-[xq])?|hard(?:-c)?|(?:emblem|perk):\d{1,4}|pick:\d{4}-\d{2}-\d{2}|[tyws]:[A-Za-z0-9_-]{1,64})$/;
/** What the end offers and can put away: a first goal and a first place for AWAY_DAYS, the week to look back at until it closes. */
const AWAYS = ["goal", "place", "review"] as const;
export type Away = (typeof AWAYS)[number];
const AWAY = new RegExp(`^(${AWAYS.join("|")})@(\\d{4}-\\d\\d-\\d\\d)$`);
export const AWAY_DAYS = 7;

export function putText(day: DayKey, put: Put): string {
  return [day, put.later.slice(-PUT_MAX).join(","), put.skip.slice(-PUT_MAX).join(","), ...(put.away?.length ? [put.away.join(",")] : [])].join("|");
}
export function parsePut(raw: string | null | undefined, day: DayKey): Put {
  const [d, later = "", skip = "", gone = ""] = (raw ?? "").split("|");
  // Past the day it was written on, only this part still holds.
  const away = [...new Set(gone.split(","))].filter((x) => (AWAY.exec(x)?.[2] ?? "") > day).slice(0, AWAYS.length);
  const kept = away.length > 0 ? { away } : {};
  if (d !== day) return away.length > 0 ? { ...NOTHING_PUT, ...kept } : NOTHING_PUT;
  const ids = (s: string) => [...new Set(s.split(",").filter((x) => ID.test(x)))].slice(0, PUT_MAX);
  return { later: ids(later), skip: ids(skip), ...kept };
}
/** The day it may come back, while it is put away. */
export const awayUntil = (p: Put, what: Away): DayKey | null => p.away?.map((x) => AWAY.exec(x)).find((m) => m?.[1] === what)?.[2] ?? null;
/** Put away until that day, or with null taken back. */
export const awayTill = (p: Put, what: Away, day: DayKey | null): Put => ({ ...p, away: [...(p.away ?? []).filter((x) => !x.startsWith(`${what}@`)), ...(day === null ? [] : [`${what}@${day}`])] });
/** Put away from today on, or with `today` null taken back. */
export const putAway = (p: Put, what: Away, today: DayKey | null): Put => awayTill(p, what, today === null ? null : addDays(today, AWAY_DAYS));
/** A job's one id, however it was put off. */
const bareId = (id: string) => id.replace(/^s:/, "w:");
const without = (ids: readonly string[], gone: readonly string[]) => ids.filter((x) => !gone.some((g) => bareId(g) === bareId(x)));
export const putOff = (p: Put, id: string): Put => ({ ...p, later: [...without(p.later, [id]), id] });
export const skipped = (p: Put, id: string): Put => ({ ...p, later: without(p.later, [id]), skip: [...without(p.skip, [id]), id] });
/** Asked again: neither put off nor skipped. */
export const askedAgain = (p: Put, ids: readonly string[]): Put => ({ ...p, later: without(p.later, ids), skip: without(p.skip, ids) });
/** How a job with a time still to come is put off: until then. */
export const untilItsTime = (w: { id: string }) => `s:${w.id}`;
/** How a thing is put off: a call set for 3 pm that is put off in the morning still comes up at 3. */
export const laterId = (i: NowItem): string => (i.kind === "work" && !i.work.allDay && i.tone !== "late" ? untilItsTime(i.work) : i.id);
/** "Stop for today": everything still asked is put off, behind what already was. Nothing is sent. */
export const stopped = (p: Put, queue: readonly NowItem[]): Put => queue.reduce((x, i) => putOff(x, laterId(i)), p);

export function queueOf(items: readonly NowItem[], put: Put): { queue: NowItem[]; waiting: NowItem[] } {
  const left = items.filter((i) => !put.skip.includes(i.id));
  const waiting = put.later.flatMap((id) => left.find((i) => i.id === bareId(id) && !(id !== i.id && i.tone === "late")) ?? []);
  const queue = left.filter((i) => !waiting.includes(i));
  return { queue, waiting };
}

// ── "Tomorrow", for everything put off ────────────────────────────────────

/**
 *   move   goes to tomorrow            skip   a habit, skipped for today
 *   stay   a must: can't be moved      back   yesterday's, or from Anytime: put back where it was
 *   leave  left out for today: a check-in, a weigh-in, the cards, a habit part done
 */
export type TomorrowWay = "move" | "skip" | "stay" | "back" | "leave";
export function tomorrowWay(i: NowItem, today: DayKey): TomorrowWay {
  if (i.kind === "work") return "move";
  if (i.kind === "yesterday") return "back";
  if (i.kind !== "task") return "leave";
  if (i.row.lane === "yesterday" || i.row.lane === "anytime") return "back";
  if (moveBlockOf(i.row.template, addDays(today, 1), today)) return "stay";
  if (!i.row.template.recurrence) return "move";
  return i.row.steps?.partial ? "leave" : "skip";
}

/** What was put off once "Tomorrow" is tapped: a must stays put off, or it would be asked again at once. */
export function afterTomorrow(p: Put, waiting: readonly NowItem[], today: DayKey): Put {
  const gone = waiting.filter((i) => tomorrowWay(i, today) !== "stay");
  const out = gone.filter((i) => tomorrowWay(i, today) === "leave").map((i) => i.id);
  // Yesterday's can't wait for tomorrow: it is not asked again today, and its rows stay under "See all".
  if (gone.some((i) => i.kind === "yesterday" || (i.kind === "task" && i.row.lane === "yesterday"))) out.push(YESTERDAY_ID);
  return out.reduce(skipped, askedAgain(p, gone.map((i) => i.id)));
}

/** What "Tomorrow" will do, said before it is tapped: a skip can't be taken back. Only what applies. */
export function tomorrowLine(waiting: readonly NowItem[], today: DayKey): string {
  const has = (way: TomorrowWay, kind?: NowItem["kind"]) => waiting.some((i) => tomorrowWay(i, today) === way && (!kind || i.kind === kind));
  const moves = [has("move", "task") && "one-off tasks", has("move", "work") && "work"].filter(Boolean).join(" and ");
  return [
    moves && `${cap(moves)} ${moves === "work" ? "moves" : "move"} to tomorrow.`,
    has("skip") && "Habits are skipped for today, and that costs nothing.",
    has("stay") && "Musts stay.",
    has("leave", "cards") && "Cards stay due.",
  ]
    .filter(Boolean)
    .join(" ");
}

/** What it did, on one short line. Nothing that only went back is said to have moved. */
export function tomorrowSaid(waiting: readonly NowItem[], today: DayKey): string {
  const n = (way: TomorrowWay) => waiting.filter((i) => tomorrowWay(i, today) === way).length;
  const stay = n("stay");
  const out = n("skip") + n("leave");
  if (stay > 0) return `${many(stay, "must")} ${stay === 1 ? "stays" : "stay"}. The rest is ${n("move") > 0 ? "for tomorrow" : out > 0 ? "skipped" : "left for today"}`;
  if (n("move") > 0) return n("skip") > 0 ? "Tasks moved to tomorrow, habits skipped" : "Moved to tomorrow";
  return out > 0 ? "Skipped for today" : "Left for today";
}

// ── What a tap brings ─────────────────────────────────────────────────────

// The end of a review counts them the same way.
export { cardRoomOf, cardXpOf } from "@/lib/level";

/** Today's chest is there to be opened. */
export const chestReady = (chest: Pick<ChestView, "state"> | null | undefined): boolean => chest?.state === "ready";

/**
 * This row's tick closes what the chest still needs of the day's three (`need` of them). `tasksDone`: the tasks done in full today, for "any two tasks", which a
 * `minimum` is none of. What only the server can tell (minutes moved, cards reviewed) is never promised.
 */
export function closesThree(three: readonly Pick<QuestView, "quest" | "done">[], row: Pick<BoardRow, "template" | "lane">, tasksDone: number, minimum = false, need = three.length): boolean {
  const left = need - three.filter((q) => q.done).length;
  if (left <= 0 || row.lane === "yesterday") return false;
  const closed = three.filter(({ quest: q, done }) => !done && (q.kind === "TEMPLATE" ? q.templateId === row.template.id : q.kind === "ANY" && !minimum && !q.not?.includes(row.template.id) && tasksDone + 1 >= q.count));
  return closed.length >= left;
}
/** Done in full: not the minimum, and paid by itself. A habit a logged walk ticked is not one of "any two tasks". */
export const doneInFull = (rows: readonly Pick<BoardRow, "state" | "minimum" | "paid">[]): number => rows.filter((r) => r.state === "done" && !r.minimum && (r.paid?.xp ?? 0) > 0).length;

/** The rows "any two tasks" is counted over. Yesterday's are another day's. */
export const rowsOf = (b: Pick<Board, "must" | "todayRows" | "anytime">): BoardRow[] => [...b.must, ...b.todayRows, ...b.anytime];

/**
 * The day's three as this screen has them: `was` the rows as the page was read, `is` with what was tapped since. A tick and
 * its Undo count at once. What only the server can tell (cards, minutes, a new card, a checkpoint) keeps its last word, and
 * so does a task that has no row here any more. `tasksDone`: as closesThree counts them.
 */
export function threeNow<T extends Pick<QuestView, "quest" | "done">>(three: readonly T[], was: readonly BoardRow[], is: readonly BoardRow[], tasksDone: number): T[] {
  const row = (rows: readonly BoardRow[], id: string) => rows.filter((r) => r.template.id === id);
  const kept = (rows: readonly BoardRow[], id: string) => row(rows, id).some((r) => r.state === "done");
  return three.map((v) => {
    const { quest: q } = v;
    let { done } = v;
    if (q.kind === "TEMPLATE") done = kept(is, q.templateId) || (v.done && !(kept(was, q.templateId) && row(is, q.templateId).length > 0));
    else if (q.kind === "ANY") {
      // On a small day the goal's own practice is not also the one other task.
      const full = (rows: readonly BoardRow[]) => doneInFull(rows.filter((r) => !q.not?.includes(r.template.id)));
      const [before, now] = [full(was), full(is)];
      done = (!q.not ? tasksDone : v.done ? now : now - before) >= q.count || (v.done && now >= before);
    }
    return done === v.done ? v : { ...v, done };
  });
}

export interface ChestLineView {
  state: "locked" | "ready" | "opened";
  /** Of the `need` that open it, never more than that. */
  done: number;
  need: number;
  /** What would bring it nearer; null when it is not locked, or what is done waits for its answer. */
  next: string | null;
}
/** Before the name of what counts next; a narrow phone has the name alone. */
export const CHEST_NEXT = "Next: ";
/**
 * The line under "3 left" at the top. `three`: as threeNow has them. `row`: the task on screen, `minimum` when its button is
 * the small version; `cards`: the cards are. `can`: whether one of them has a way from here. Null while there is nothing to count.
 */
export function chestLineOf(h: { three: readonly Pick<QuestView, "quest" | "done">[]; chest: Pick<ChestView, "state" | "need"> | null; tasksDone: number; row: Pick<BoardRow, "template" | "lane"> | null; minimum?: boolean; cards: boolean; can?: (q: QuestView["quest"]) => boolean }): ChestLineView | null {
  const { three, chest, tasksDone, row } = h;
  if (!chest || three.length === 0) return null;
  const count = three.filter((q) => q.done).length;
  const at = { done: Math.min(count, chest.need), need: chest.need };
  if (chest.state === "opened") return { ...at, state: "opened", next: null };
  // One taken back on its way to the server: the chest is not there to be opened any more.
  if (chest.state === "ready" && count >= chest.need) return { ...at, state: "ready", next: null };
  const next = (): string | null => {
    if (count >= chest.need) return null;
    if (row && closesThree(three, row, tasksDone, h.minimum, count + 1)) return "This one counts";
    if (h.cards && three.some((q) => !q.done && q.quest.kind === "REVIEWS")) return "These cards count";
    const q = shortestOf(three.filter((q) => h.can?.(q.quest) ?? true), tasksDone);
    return q && `${CHEST_NEXT}${"role" in q.quest && q.quest.role === "PRACTICE" ? "Practise" : threeName(q.quest, tasksDone)}`;
  };
  return { ...at, state: "locked", next: next() };
}

/** What one full tick of a practice counts as. */
export const minutesOf = (row: Pick<BoardRow, "template">): number => practiceMinutesOf({ status: "DONE", minutes: null, estMinutes: row.template.estMinutes });
/** The main goal's own rows done here that `instances`, the page as it was read, does not have: nothing is counted twice once it does. */
export function goalAheadOf(rows: readonly BoardRow[], instances: BoardData["instances"], view: MainGoalView | null, today: DayKey): GoalAhead {
  return rows.reduce((sum, r) => {
    if (r.state !== "done" || instances.some((i) => i.templateId === r.template.id && i.day === r.day && isDoneStatus(i.status))) return sum;
    const ref = goalTaskOf(r.template.captureKey);
    if (ref?.kind === "t" && ref.goalId === view?.main?.id && ref.milestone === view.main.milestone?.key) return { ...sum, tested: true };
    if (!mainPracticeOf(view, r.template.captureKey)) return sum;
    const minutes = r.minimum ? MIN_PRACTICE : minutesOf(r);
    return { ...sum, minutes: sum.minutes + minutes, today: sum.today + (r.day === today ? minutes : 0) };
  }, NOTHING_AHEAD);
}

/** The first that is true. Never an amount: what it pays is said once it is paid. */
export function doneLineOf(p: { test: boolean; chest: boolean; level: number; levelAfter: number }): string | null {
  return p.test ? "Then your test" : p.chest ? "Opens the chest" : p.levelAfter > p.level ? `Level ${p.levelAfter}` : null;
}

/** Two days or more missed, and nothing done yet today: the first screen says that nothing is gone. */
export { WELCOME_AFTER };
export const welcomeDays = (days: DaysView | null, put: Put): DayKey[] | null => (days && days.total > 0 && !days.todayDone && days.missedBefore.length >= WELCOME_AFTER && !put.skip.includes("welcome") ? days.missedBefore : null);

export const SEALS_SHOWN = 3;
/** A level first, then the newest: up to three, each once. `shown`: what has a picture of its own beside them (EndFresh). */
export function sealLines(evs: readonly Pick<CelebrationEvent, "kind" | "facts">[], shown: readonly string[] = []): string[] {
  const level = (e: Pick<CelebrationEvent, "kind">) => Number(e.kind === "character-level");
  const words = evs.filter((e) => e.kind !== "keepsake").reverse().sort((a, b) => level(b) - level(a)).map((e) => (e.kind === "habit-rung" ? e.facts.title.replace(/ is ([A-Z])/, (w) => w.toLowerCase()) : e.facts.title));
  // The same thing is often in both: its moment waited, and the collection shows it.
  const fresh = [...new Set(evs.filter((e) => e.kind === "keepsake" && !shown.includes(e.facts.title)).map((e) => `New: ${e.facts.title}`))];
  const first = [...new Set(words)].slice(0, SEALS_SHOWN - Number(fresh.length > 0));
  return [...first, ...fresh].slice(0, SEALS_SHOWN);
}

// ── The finished screen ───────────────────────────────────────────────────

/** What the cards rated since the page opened did: "9 ideas went up, 4 held, 2 went down", and each of them. */
export interface CardMoves {
  line: string;
  ideas: IdeaMove[];
}
/**
 * `done`: the answers given; `unchanged`: those the server had nothing to do for. The last answer lands a few seconds after
 * the batch is over, so until then it says "Saving"; one whose reply was lost is counted as not shown. Null with nothing to say.
 */
export function cardMovesOf(p: { results: readonly CardResult[]; today: DayKey; done: number; unchanged: number; saving: boolean }): CardMoves | null {
  const ideas = ideaMovesOf(p.results, p.today);
  const missing = Math.max(0, p.done - p.unchanged - p.results.length);
  if (missing > 0 && p.saving) return { line: "Saving", ideas };
  const line = movesLineOf(ideas);
  return line === null ? null : { line: missing > 0 ? `${line}, ${missing} not shown` : line, ideas };
}
const LABEL_FITS = 26;
/** A level gained, on one line of a phone; null when the answer raised none. */
export function roseLine(r: CardResult): string | null {
  const o = r.result.outcome;
  if (o.outcome !== "advanced" || o.newLevel <= o.previousLevel) return null;
  const { label } = r.card;
  return `${label && label.length <= LABEL_FITS ? `${label}:` : "That card went from"} level ${o.previousLevel} to ${o.newLevel}`;
}

/** The last card of a batch is rated and other things come next: how it went, on the status line. */
export const cardsDoneLine = (b: { right: number; of: number }): string => `Cards done, ${b.right} of ${b.of} right`;

/** The first day it can't be looked back at any more (rituals.ts reviewedWeek): put away, it stays so until then. */
export const weekOverOf = (monday: DayKey): DayKey => addDays(monday, 10);
export const REVIEW_NAME = "Look back at your week";
export const REVIEW_SUB = "Two minutes";

export type EndOffer = "goal" | "question" | "three" | "review" | "learn" | "spare";
/**
 * After "Try again" and "Keep going", one thing at most: a goal to set or to finish setting up, a question that waits for
 * its answer, the last of the day's three, the week to look back at (days to do it in, and gone once it was opened), a card
 * while none was written today, then a first place or one more task. That last one is rare by now, on a day with a new card in it; the tasks it would name are under See all
 * on every day. While something is left over only the week is offered.
 */
export function endOfferOf(h: { failed: boolean; cardsMore: number; /** Musts put off and still open. */ open: number; /** People to talk to, or a hard check-up: nothing is offered. */ hard?: boolean; review: boolean; goal: boolean; question: boolean; three: boolean; learn: boolean; spare: boolean }): EndOffer | null {
  if (h.hard) return null;
  if (h.failed || h.cardsMore > 0 || h.open > 0) return h.review ? "review" : null;
  return h.goal ? "goal" : h.question ? "question" : h.three ? "three" : h.review ? "review" : h.learn ? "learn" : h.spare ? "spare" : null;
}

/** The shortest of those still open; null with none. */
function shortestOf<T extends Pick<QuestView, "done" | "quest">>(three: readonly T[], tasksDone: number): T | null {
  const long = ({ quest: q }: T): number => (q.kind === "IDEA" || q.kind === "ADD" ? 0 : q.kind === "ANY" ? (tasksDone + 1 >= q.count ? 1 : 4) : q.kind === "MOVE" ? 3 : 2);
  return three.filter((q) => !q.done).sort((a, b) => long(a) - long(b))[0] ?? null;
}
/** The one thing between the day and its chest, the shortest of those that would do; null while two are still needed, or none. */
export function threeLeft<T extends Pick<QuestView, "done" | "quest">>(three: readonly T[], need = three.length, tasksDone = 0): T | null {
  if (three.length < 2 || need - three.filter((q) => q.done).length !== 1) return null;
  return shortestOf(three, tasksDone);
}
/** Said over it: that one more opens the chest only when one more does. `tasksDone`: as closesThree counts them. */
export const threeLead = (q: QuestView["quest"], tasksDone: number): string => (q.kind === "ANY" && tasksDone + 1 < q.count ? `${q.count - tasksDone} more tasks open the chest` : "This opens the chest");
/** Where one of them starts from this screen: a page, something in the list, a task from "Anytime", or the box. */
export type ThreeWay = { href: string } | { bring: string } | { pick: BoardRow } | { open: "cards" | "learn" | "box" };
/** Every kind has one; null only for a task that is gone from the day. `anytime`: the open ones, the first of them the next to do. */
export function threeWay(q: QuestView["quest"], day: { asked: readonly NowItem[]; anytime: readonly BoardRow[]; cardsMore: number }): ThreeWay | null {
  const tasks = day.asked.filter((i): i is Extract<NowItem, { kind: "task" | "ideas" }> => i.kind === "task" || i.kind === "ideas");
  switch (q.kind) {
    case "TEMPLATE": {
      const item = tasks.find((i) => i.row.template.id === q.templateId);
      const row = day.anytime.find((r) => r.template.id === q.templateId);
      return item ? { bring: item.id } : row ? { pick: row } : null;
    }
    case "REVIEWS":
      return day.asked.some((i) => i.kind === "cards") ? { bring: "cards" } : day.cardsMore > 0 ? { open: "cards" } : { href: "/review" };
    case "MOVE":
      return { href: "/train/exercise" };
    case "ANY":
      return tasks.length > 0 ? { bring: tasks[0].id } : day.anytime.length > 0 ? { pick: day.anytime[0] } : { open: "box" };
    case "CHECKPOINT":
      return { href: "/library" };
    case "IDEA":
    case "ADD":
      return { open: "learn" };
  }
}
/** What one of the three is called on this screen. The day's own row keeps the title it was stored with. `tasksDone`: where it is offered, "any 2 tasks" with one of them done is one more. */
export const threeName = (q: QuestView["quest"], tasksDone = 0): string => (q.kind === "IDEA" ? "Write down one thing" : q.kind === "ANY" && tasksDone > 0 && tasksDone + 1 >= q.count ? "Do one more task" : q.title);

export interface GoalOffer {
  lead: string;
  name: string;
  href: string;
  /** There is none at all: it can be put away for a week. */
  first?: true;
}
/**
 * A goal that does nothing for the day yet: the main one is reached, or was before a next one was taken back, one could be the main one, one has no steps
 * (`unplanned`, its id), or there is none. Null while a main goal is under way, and when they could not be read.
 */
export function goalOfferOf(view: MainGoalView | null, unplanned: string | null): GoalOffer | null {
  if (!view || (view.main && !view.main.finished)) return null;
  if (view.main) return { lead: "You reached your goal", name: view.ready > 0 ? "Choose your next goal" : "Set your next goal", href: goalHref(view.main.id) };
  if (view.ready > 0) return { lead: "Its practice joins your day", name: "Choose your main goal", href: GOALS_PATH };
  if (unplanned !== null) return { lead: "It isn't in your day yet", name: "Finish setting up your goal", href: goalHref(unplanned) };
  if (view.reached) return { lead: "You reached your goal", name: "Set your next goal", href: GOALS_PATH };
  return view.any ? null : { lead: "What is all this for?", name: "Set a goal", href: GOALS_PATH, first: true };
}

export type Start = "goal" | "habit" | "card" | "place";
/**
 * The start of an account: what was never begun, in the order it is offered. "goal" is the question the screen asks, the
 * others are rows under it. Each leaves for good once it has been begun, and nothing is offered on a day with something
 * done in it, nor on one that was put away ("Tomorrow", a habit skipped). A place alone makes no start: it is what a good
 * day offers last (endOfferOf). What could not be read is left out, never said to be missing.
 */
export function startsOf(h: {
  /** The list ended with nothing over: no more cards, no must still open, no failed read, and no goal to finish setting up. */
  clear: boolean;
  /** Something was done today. A check-in and a weigh-in don't count. */
  did: boolean;
  putAway: boolean;
  /** No goal is asked for now: it was put away for a week, or the day is hard. The small rows stay. */
  noGoal?: boolean;
  goals: Pick<MainGoalView, "any"> | null;
  /** A task of the user's own that repeats; a goal's practice is none. */
  repeats: boolean;
  cards: number;
  /** Null when it could not be read. */
  visited: boolean | null;
}): Start[] {
  if (!h.clear || h.did || h.putAway) return [];
  const never: Record<Start, boolean> = { goal: h.goals?.any === false && !h.noGoal, habit: !h.repeats, card: h.cards === 0, place: h.visited === false };
  return never.goal || never.habit || never.card ? (Object.keys(never) as Start[]).filter((k) => never[k]) : [];
}

/** Today after yesterday, for the first line of the start and of the end. */
export interface FeltDay {
  day: DayKey;
  hard: boolean;
  /** Oldest first. */
  checks: readonly { valence: number; energy: number; word: string | null }[];
}
const AREA_WORD = { tense: "tense", excited: "excited", low: "low", calm: "calm", middle: "okay" } as const;
/**
 * "Yesterday: low and tired. Today: calm.": each day's last check-up, by its part of the grid and the word picked for it.
 * Null with either day hard or without one. `areaOf`: mind.ts's own, handed in (this file takes nothing from Mind).
 */
export function sinceLine(month: readonly FeltDay[], today: DayKey, areaOf: (valence: number, energy: number) => keyof typeof AREA_WORD): string | null {
  const said = (day: DayKey): string | null => {
    const d = month.find((x) => x.day === day);
    const last = d?.checks.at(-1);
    if (!d || d.hard || !last || (last.word && needsPeople(last.word))) return null;
    const area = AREA_WORD[areaOf(last.valence, last.energy)];
    const word = last.word?.trim().replace(/^\p{Lu}(?!\p{Lu})/u, (c) => c.toLowerCase());
    return word && word !== area ? `${area} and ${word}` : area;
  };
  const [was, is] = [said(addDays(today, -1)), said(today)];
  return was && is ? `Yesterday: ${was}. Today: ${is}.` : null;
}

/** `asks`: it is a question, not a few words that only name something. */
export interface OpenQuestion {
  id: string;
  text: string;
  day: DayKey;
  asks: boolean;
}
/** The oldest note that waits for the user's answer. One that only hasn't become a card yet, a link or a single word waits for nobody. */
export function openQuestionOf(notes: readonly { id: string; text: string; createdAt: number; needsAnswer?: boolean }[]): OpenQuestion | null {
  const n = answersWanted(notes)[0] ?? null;
  return n && { id: n.id, text: n.text.trim().split("\n")[0].slice(0, 200), day: dayKeyOf(new Date(n.createdAt)), asks: planNote(n.text).kind !== "words" };
}

/** "earlier today", "yesterday", "on Tuesday", "on Sat 3 Oct". */
export function whenAsked(day: DayKey, today: DayKey): string {
  const n = daysBetween(day, today);
  return n <= 0 ? "earlier today" : n === 1 ? "yesterday" : `on ${n < 7 ? weekdayName(day, today) : dateOf(day, today)}`;
}

/** What is to come first once it is in the list: a goal just begun is named before its practice has an id. */
export const goalFront = (goalId: string): string => `goal:${goalId}`;
export const frontOf = (queue: readonly NowItem[], front: string | null): string | null =>
  (front === null ? undefined : queue.find((i) => i.id === front || (i.kind === "task" && goalFront(goalTaskOf(i.row.template.captureKey)?.goalId ?? "") === front)))?.id ?? null;

/** The thing on screen stays there whatever lands around it, until it is done, moved or put off. */
export const currentOf = (queue: readonly NowItem[], id: string | null): NowItem | null => queue.find((i) => i.id === id) ?? queue[0] ?? null;

// ── The line at the top, and how far the day is ───────────────────────────

export function leftOf(items: readonly NowItem[], cards: number): { n: number; minutes: number } {
  return { n: items.reduce((n, i) => n + (i.kind === "cards" ? cards : 1), 0), minutes: items.reduce((m, i) => m + i.minutes, 0) };
}

/** Past an hour the time left is a wall, not a finish line: then only how many. Each thing still says its own. */
const TIME_SAID_MAX = 60;
export const leftLine = (left: { n: number; minutes: number }): string => `${left.n} left${left.minutes <= TIME_SAID_MAX ? `, about ${spanOf(left.minutes)}` : ""}`;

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

/** How much of today's list is behind you, 0 to 1: the light at the top of the screen. */
export const shareOf = ({ done, of, part }: Progress): number => (of > 0 ? Math.min(1, (done + part) / of) : 0);

// ── Another day ───────────────────────────────────────────────────────────

/** The days "Another day" offers: tomorrow, then every other day of the week ahead. */
export function daysOffered(today: DayKey, blocked: (day: DayKey) => string | null): { day: DayKey; name: string; sub: string }[] {
  return [1, 2, 4, 6].flatMap((n) => {
    const day = addDays(today, n);
    if (blocked(day)) return [];
    return [{ day, name: n === 1 ? dayOf(day, today) : weekdayName(day, today), sub: dateOf(day, today) }];
  });
}
const LONG: Readonly<Record<string, string>> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
export function weekdayName(day: DayKey, today: DayKey): string {
  const date = dateOf(day, today);
  return LONG[date.slice(0, 3)] ?? date;
}
export { notYetDay } from "@/lib/goal-day";

// ── Undo ──────────────────────────────────────────────────────────────────

export interface Undoable {
  id: string;
  /** What Undo takes back, for its accessible name and for the line after it: "Undone: Wash the dishes". */
  what: string;
  /** Until when (ms). */
  until: number;
  /** The thing it puts back on the list: it comes up again, so what was undone is in front of you. */
  brings?: string;
  /** Said instead of "Undone: …", when a part of it stays. A function is asked after `run`. */
  undone?: string | (() => string);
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
