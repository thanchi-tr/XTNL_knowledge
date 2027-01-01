/**
 * A lighter day, and what was left over after days away, as pure rules (scripts/now-check.ts runs them). The figures are
 * lib/lighter.ts's; the screens are NowLighter.tsx; what is sent is use-now-tasks sort.
 *
 *   lighterOf(asked, …)      what stays today and what goes, and the practice that stays in its small form
 *   lighterTitle, keepNote   the question, and the line under each thing that stays
 *   lightAsks(put), …        whether a check-up's question still waits for its answer, in the day's own cookie
 *   lighterBack(…)           the list as it was, for the Undo
 *   leftoversOf(…)           what earlier days left on today's list
 *   leftPlanOf(…)            what each of them is set to, where it goes, and what is sent for it
 *   leftDaysOf(days, put)    how many days were missed, while the sorting after "Welcome back" still waits
 *
 * What one thing does when it leaves today is now-model's tomorrowWay, for both of these and for "Tomorrow" alike.
 */
import { LEFT_KEPT, LEFT_PER_DAY, LEFT_SHOWN, LIGHT_FROM, LIGHT_KEEP, WELCOME_AFTER, hasOwner } from "@/lib/lighter";
import { AWAY_BACK_DAYS } from "@/lib/days";
import { MIN_PRACTICE, goalWorkOf } from "@/lib/goal-day";
import { addDays, dayKeyOf, daysBetween, weekdayOf, type DayKey } from "@/lib/life-day";
import { completesItself } from "@/lib/life-types";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import { dateOf, many, spanOf } from "@/lib/now-box";
import { parseRule } from "@/lib/recurrence";
import { yearTaskOf } from "@/lib/year-goal";
import type { DaysView } from "@/lib/reward-types";
import { moveBlockOf, partDone, type Board, type BoardRow } from "@/lib/today-board";
import { HARD_CHECK, HARD_DAY, askedAgain, isHardDay, skipped, tomorrowWay, type DueWork, type NowItem, type Put, type TaskItem } from "./now-model";

// ── A lighter day ─────────────────────────────────────────────────────────

/** In the day's cookie: it is on; it was asked and the list was kept; a hard check-up here asks it, and has no answer yet. */
export const LIGHT = "light";
export const LIGHT_NO = "light-x";
export const LIGHT_ASKS = "light-q";
export const isLight = (p: Put): boolean => p.skip.includes(LIGHT);
export const lightAnswered = (p: Put): boolean => p.skip.some((x) => x === LIGHT || x === LIGHT_NO);
/** It may be asked by itself: not twice, and not under people to talk to after something typed. */
export const lightMay = (p: Put): boolean => !lightAnswered(p) && !p.skip.includes(HARD_DAY);
/** The check-up that asks still stands, and was not answered: on any page of today, a reload or Back among them. */
export const lightAsks = (p: Put): boolean => p.skip.includes(LIGHT_ASKS) && p.skip.includes(HARD_CHECK) && lightMay(p);

type Slot = QuestView["slot"];
export type LightThree = readonly Pick<QuestView, "slot" | "quest" | "done">[];

const isPractice = (row: BoardRow): boolean => goalWorkOf(row.template.captureKey)?.practice === true;
/** A practice that has a small form, and nothing of it done yet. */
const hasSmall = (i: NowItem): i is TaskItem => i.kind === "task" && isPractice(i.row) && !!i.row.template.mvv && i.row.lane !== "yesterday" && !partDone(i.row);
export const smallPractice = (items: readonly NowItem[]): string | null => items.find(hasSmall)?.id ?? null;

/**
 * Which of the day's three this row can close, as the server picks them (momentum-server planOptions, bodyOptions,
 * taskOptions): one whose own task left the day gives way to what is still on it. Null: none of them.
 */
function slotOf(row: BoardRow, today: DayKey, three: LightThree, mainYear: string | null): Slot | null {
  const t = row.template;
  if (row.lane === "anytime" || row.lane === "yesterday") return null;
  const own = three.find((q) => q.quest.kind === "TEMPLATE" && q.quest.templateId === t.id);
  if (own) return own.slot;
  if (t.category === "EXERCISE") {
    const body = three.find((q) => q.slot === "BODY")?.quest;
    return t.intrinsic || (body?.kind === "MOVE" && row.estMinutes < body.minutes) ? null : "BODY";
  }
  const year = yearTaskOf(t.captureKey);
  if (isPractice(row) && (year === null || year.goalId === mainYear)) return "PLAN";
  const due = t.recurrence !== null || (t.dueDay !== null && t.dueDay <= today);
  return due && !t.inbox && !t.intrinsic && !completesItself(t.autoMetric) && (t.kind === "TASK" || t.kind === "HABIT") ? "TASK" : null;
}

/** It can't wait: nothing moves it, it would be late tomorrow, or someone is called at a time today. */
function staysToday(i: NowItem, today: DayKey): boolean {
  if (i.kind === "work") return !i.work.allDay && dayKeyOf(new Date(i.work.dueAt)) === today;
  if (i.kind !== "task") return false;
  return tomorrowWay(i, today) === "stay" || (i.row.template.dueKind === "DEADLINE" && i.row.template.dueDay === today);
}

/** A habit of so many days a week that misses its week when it is left out today: a kind one to keep. */
function lastChance(row: BoardRow, today: DayKey): boolean {
  const rule = parseRule(row.template.recurrence);
  return rule?.kind === "TARGET" && rule.per === "W" && row.progress !== null && rule.n - row.progress.done >= 8 - weekdayOf(today) && rule.n > row.progress.done;
}

export interface Lighter {
  keep: NowItem[];
  rest: NowItem[];
  /** The practice kept, by its id: it is asked in its small form. */
  small: string | null;
}
/**
 * What a lighter day keeps of everything still asked: what can't wait, then LIGHT_KEEP of the day's own things, or as many as the
 * chest still needs. The practice of the main goal goes first, in its small form, then the shortest, each closing another one
 * of the day's three where one can. Never a test, cards or new ideas. Work jobs never count as one of them: they open
 * no chest. The check-up is neither kept nor put away. `chest` null: it could not be read. `mainYear`: the year's main goal,
 * whose step alone closes the plan's; a side goal's is a task like another.
 */
export function lighterOf(asked: readonly NowItem[], today: DayKey, chest: Pick<ChestView, "state" | "need" | "done"> | null, three: LightThree = [], mainYear: string | null = null): Lighter {
  const list = asked.filter((i) => i.kind !== "mood");
  const kept = new Set(list.filter((i) => staysToday(i, today)));
  const own = () => [...kept].flatMap((i) => (i.kind === "task" ? [i.row] : []));
  const want = chest === null ? 1 : chest.state === "locked" ? Math.min(LIGHT_KEEP, Math.max(0, chest.need - chest.done)) : 0;
  const closed = new Set<Slot>(three.filter((q) => q.done).map((q) => q.slot));
  for (const row of own()) {
    const slot = slotOf(row, today, three, mainYear);
    if (slot) closed.add(slot);
  }
  while (own().length < want) {
    const can = list.filter((i): i is TaskItem => i.kind === "task" && !kept.has(i) && (i.row.lane === "must" || i.row.lane === "today") && (isPractice(i.row) || goalWorkOf(i.row.template.captureKey) === null));
    const rank = (i: TaskItem) => {
      const slot = slotOf(i.row, today, three, mainYear);
      return [slot !== null && !closed.has(slot) ? 0 : 1, isPractice(i.row) ? 0 : 1, lastChance(i.row, today) ? 0 : 1, i.minutes];
    };
    const [next] = can.map((i) => ({ i, r: rank(i) })).sort((a, b) => a.r.map((x, n) => x - b.r[n]).find((d) => d !== 0) ?? 0);
    if (!next) break;
    kept.add(next.i);
    const slot = slotOf(next.i.row, today, three, mainYear);
    if (slot) closed.add(slot);
  }
  const keep = list.filter((i) => kept.has(i));
  return { keep, rest: list.filter((i) => !kept.has(i)), small: smallPractice(keep) };
}
/** With less than this to take off, nothing is asked. */
export const canLighten = (l: Pick<Lighter, "rest">): boolean => l.rest.length >= LIGHT_FROM;

export const lighterTitle = (kept: number): string =>
  kept === 0 ? "Leave the rest for tomorrow?" : kept === 1 ? "Keep one thing for today?" : kept === 2 ? "Keep two things for today?" : `Keep these ${kept} for today?`;

/** Under a thing that stays: how long, and why it does. Never how late it is. */
export function keepNote(i: NowItem, today: DayKey, small: string | null): string {
  if (i.id === small) return `${MIN_PRACTICE} min of it is enough`;
  if (i.kind === "work") {
    const time = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", hour: "numeric", minute: "2-digit" }).format(new Date(i.work.dueAt)).toLowerCase();
    return [i.work.boardName, i.work.customer?.name, i.work.allDay ? null : time].filter(Boolean).join(", ");
  }
  const t = i.kind === "task" ? i.row.template : null;
  return [t?.compulsory ? "Must" : null, spanOf(i.minutes), t?.dueKind === "DEADLINE" && t.dueDay === today ? "due today" : null].filter(Boolean).join(", ");
}

export const lighterSaid = (left: number): string => (left > 0 ? `A lighter day. ${left} left` : "A lighter day. The rest can wait");

/** The list as it was before it was made lighter (`was`; `did` is what that left), with all that the day was marked with since. Not asked again. */
export function lighterBack(was: Put, did: Put, now: Put): Put {
  const since = now.skip.filter((x) => !did.skip.includes(x));
  const back = { ...now, later: was.later, skip: [...new Set([...was.skip, ...since])] };
  return isLight(was) ? back : skipped(back, LIGHT_NO);
}
/** A check-up taken back takes its question with it. What was made lighter stays so: its things did move. */
export const lightUnasked = (p: Put): Put => askedAgain(p, [LIGHT_ASKS, LIGHT_NO]);

// ── What was left over ────────────────────────────────────────────────────

/** In the day's cookie: it was sorted, or put away. It is a row of "See all" on any day. */
export const LEFT_ID = "left";

export type LeftChoice = "keep" | "move" | "drop";
export type LeftThing = { id: string; title: string; when: string; can: readonly LeftChoice[] } & ({ kind: "task"; row: BoardRow } | { kind: "work"; work: DueWork });
export type LeftPicks = Readonly<Record<string, LeftChoice>>;

/**
 * What earlier days left on today's list: one-offs planned before today or due before it, and work jobs of an earlier day.
 * Never a habit, a side quest, a goal's own task (its goal puts it there) or a roadmap's. The ones with a day of their own
 * first, oldest first, then the newest planned, then the work.
 */
export function leftoversOf(board: Pick<Board, "must" | "todayRows">, work: readonly DueWork[], today: DayKey): LeftThing[] {
  const rows = [...board.must, ...board.todayRows].filter(
    (r) => r.state === "open" && !r.heldToday && !r.side && !r.template.recurrence && (r.late || r.carriedFrom !== null) && !hasOwner(r.template.captureKey)
  );
  const late = rows.filter((r) => r.late).sort((a, b) => (a.template.dueDay ?? "").localeCompare(b.template.dueDay ?? ""));
  const planned = rows.filter((r) => !r.late).sort((a, b) => (b.carriedFrom ?? "").localeCompare(a.carriedFrom ?? ""));
  const task = (row: BoardRow): LeftThing => {
    const t = row.template;
    const can: LeftChoice[] = ["keep", ...(moveBlockOf(t, addDays(today, 1), today) ? [] : ["move" as const]), ...(t.compulsory ? [] : ["drop" as const])];
    return { id: `t:${t.id}`, kind: "task", row, title: t.title, when: row.late && t.dueDay ? `was due ${dateOf(t.dueDay, today)}` : (row.dueLabel ?? ""), can };
  };
  const job = (w: DueWork): LeftThing => ({ id: `w:${w.id}`, kind: "work", work: w, title: w.title, when: [w.boardName, w.customer?.name, `from ${dateOf(dayKeyOf(new Date(w.dueAt)), today)}`].filter(Boolean).join(", "), can: ["keep", "move"] });
  return [...late.map(task), ...planned.map(task), ...work.filter((w) => dayKeyOf(new Date(w.dueAt)) < today).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map(job)];
}

/** Where the moved ones go: LEFT_PER_DAY of them a day, from tomorrow on. */
export const spreadDays = (n: number, today: DayKey): DayKey[] => Array.from({ length: n }, (_, i) => addDays(today, 1 + Math.floor(i / LEFT_PER_DAY)));

/** What one is set to: picked by hand, else the first ones to keep and the others to move. Never to drop. */
export const leftPickOf = (thing: LeftThing, n: number, picks: LeftPicks): LeftChoice => {
  const pick = picks[thing.id];
  return pick && thing.can.includes(pick) ? pick : n < LEFT_KEPT || !thing.can.includes("move") ? "keep" : "move";
};

export interface LeftPlan {
  /** The ones on screen, each with what it is set to and the day it would go to. */
  rows: { thing: LeftThing; pick: LeftChoice; to: DayKey | null }[];
  /** Past one screen of them: they stay where they are. */
  more: number;
  moves: { row: BoardRow; to: DayKey }[];
  drops: BoardRow[];
  work: DueWork[];
  kept: number;
}
export function leftPlanOf(things: readonly LeftThing[], picks: LeftPicks, today: DayKey): LeftPlan {
  const shown = things.slice(0, LEFT_SHOWN).map((thing, n) => ({ thing, pick: leftPickOf(thing, n, picks) }));
  const days = spreadDays(shown.filter((x) => x.pick === "move" && x.thing.kind === "task").length, today);
  const moves: LeftPlan["moves"] = [];
  const rows = shown.map(({ thing, pick }) => {
    // A job goes to tomorrow with its reminder: nobody is kept waiting for days.
    if (pick !== "move" || thing.kind === "work") return { thing, pick, to: pick === "move" ? addDays(today, 1) : null };
    const to = days[moves.length];
    moves.push({ row: thing.row, to });
    return { thing, pick, to };
  });
  return {
    rows,
    more: things.length - shown.length,
    moves,
    drops: rows.flatMap((r) => (r.pick === "drop" && r.thing.kind === "task" ? [r.thing.row] : [])),
    work: rows.flatMap((r) => (r.pick === "move" && r.thing.kind === "work" ? [r.thing.work] : [])),
    kept: rows.filter((r) => r.pick === "keep").length,
  };
}

/** "2 kept, 3 moved, 1 dropped": only what applies. */
export function leftSaid(p: Pick<LeftPlan, "kept" | "moves" | "work" | "drops">): string {
  const moved = p.moves.length + p.work.length;
  return [p.kept > 0 && `${p.kept} kept`, moved > 0 && `${moved} moved`, p.drops.length > 0 && `${p.drops.length} dropped`].filter(Boolean).join(", ");
}

/** Over the question. `days` null: it was opened by hand. Further back than AWAY_BACK_DAYS nobody looked: then it is that many or more. */
export const leftLead = (days: number | null): string => (days === null ? "Left over" : `You were away ${many(days, "day")}${days >= AWAY_BACK_DAYS ? " or more" : ""}`);
export const leftTitle = (n: number): string => `${many(n, "thing")} ${n === 1 ? "is" : "are"} left over. What still matters?`;

/** How many days were missed, once "Welcome back" is behind you and what they left is not sorted yet. Null otherwise, and on a hard day. */
export const leftDaysOf = (days: DaysView | null, put: Put): number | null =>
  days && days.total > 0 && !days.todayDone && days.missedBefore.length >= WELCOME_AFTER && put.skip.includes("welcome") && !put.skip.includes(LEFT_ID) && !isHardDay(put) ? days.missedBefore.length : null;

/** Under its row in "See all". */
export const droppedLine = (day: DayKey, today: DayKey): string => (daysBetween(day, today) <= 0 ? "Dropped today" : daysBetween(day, today) === 1 ? "Dropped yesterday" : `Dropped ${dateOf(day, today)}`);
