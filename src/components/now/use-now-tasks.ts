"use client";

/**
 * The board under the opening screen: what a tap changes shows at once (today-board applyOps, as TodayBoard does), is
 * sent, and is held until a page that has it arrives. A write that fails puts its row back and says why.
 */
import { startTransition, useMemo, useRef, useState } from "react";
import { completeTask, rescheduleTask, skipTask, sortDay, tickStep, unarchiveTask, undoCompletion, undoMoveTask, undoSortDay, type TaskActionResult } from "@/app/actions/tasks";
import { triedTest, undoTriedTest } from "@/app/actions/goals";
import { doneScheduledTask, reopenScheduledTask, snoozeScheduledTask, unsnoozeScheduledTask } from "@/app/actions/scheduled-tasks";
import { mark } from "@/lib/celebrate";
import { addDays, type DayKey } from "@/lib/life-day";
import { goalTaskOf } from "@/lib/goal-day";
import { UNDO_WINDOW_MS, applyOps, buildBoard, reflected, type Board, type BoardData, type BoardOp, type BoardRow } from "@/lib/today-board";
import { receiptCritOf } from "@/lib/life-grade";
import type { Receipt } from "@/lib/life-types";
import { goalTickLine, passedWords, triedWords, type PassedWords } from "@/lib/goal-words";
import { DUR } from "@/lib/motion";
import { many, spanOf } from "@/lib/now-box";
import type { GoalTick } from "@/lib/goal-view";
import { reach } from "@/lib/reach";
import { presentAll } from "@/components/celebrate/stage";
import { playSmall } from "@/components/reward/moments";
import { paidXp } from "@/components/reward/reward-words";
import { tellTasksChanged } from "@/components/work/tasks-changed";
import { noUndo, taskId, weekdayName, type DueWork, type Undoable } from "./now-model";
import { newKey } from "./use-now-cards";

const REFRESH = { refresh: true } as const;

/** A tick that paid more, in words: "Double". */
function luckOf(receipt: Receipt | null | undefined): string | null {
  const crit = receipt ? receiptCritOf(receipt) : null;
  return !crit?.crit ? null : crit.mult === 2 ? "Double" : crit.mult === 3 ? "Triple" : `${crit.mult % 1 === 0 ? crit.mult : crit.mult.toFixed(1)} times as much`;
}

/** What the line says after a tick: what it paid, and how far the goal is when it was the main goal's. */
export function toldOf(title: string, xp: number, luck: string | null, goal: GoalTick | null): string {
  const paid = [luck, paidXp(xp)].filter(Boolean).join(", ");
  if (goal?.passed) return ["Test passed", paid].filter(Boolean).join(", ");
  if (goal && goal.practised < goal.needed) return `${paid || "Practised"}. ${spanOf(goal.practised)} of ${spanOf(goal.needed)}`;
  return goal ? goalTickLine(goal, paid || null) : paid || `${title}, done`;
}

export interface TasksIn {
  data: BoardData;
  work: readonly DueWork[];
  /** Jobs the page knows as finished today. */
  workDone: readonly { id: string; title: string }[];
  /** The board's clock (server time), moved on by the screen. */
  clock: number;
  say: (text: string) => void;
  addUndo: (u: Undoable) => void;
  serverNow: () => number;
  /** A tick answered, by its id: the words for the test it passed or that was tried, or null. `back`: it wasn't saved, and this is what is open again. */
  onAnswered: (id: string, passed: PassedWords | null, back: string | null) => void;
}

export interface NowTasks {
  board: Board;
  work: DueWork[];
  /** Work jobs finished today, those the page doesn't have yet included. */
  workKept: { id: string; title: string }[];
  /** A write is on its way. */
  busy: boolean;
  /** `joined`: its Undo belongs to something else that was saved with it, so it is handed back and not listed. */
  /** `from`: the box of the button that was tapped, for the check that flies from it. */
  tick: (row: BoardRow, opts?: { mvv?: boolean; minutes?: number | null; joined?: boolean; from?: DOMRect | null }) => Undoable;
  step: (row: BoardRow, stepId: string, done: boolean) => void;
  /** A row's steps as tapped, before the page has them. */
  stepsDone: (row: BoardRow) => ReadonlySet<string>;
  /** `said`: what the line says of it, in place of "Moved to …". */
  move: (row: BoardRow, to: DayKey, name: string, said?: string) => void;
  /** A goal's test that was tried and did not pass: it comes back in a few days. Answered as a tick is, by the id this gives. */
  tried: (row: BoardRow) => string | null;
  skip: (row: BoardRow) => void;
  /** One planned for a later day, brought to today. */
  today: (templateId: string, title: string) => void;
  workDone: (w: DueWork) => void;
  /** `said`: what the line says of it, in place of a list of its own. */
  workLater: (w: DueWork, preset: string, said: string) => void;
  /**
   * Many things in one go, in one write with one Undo, which is handed back and not listed. What is refused is back on the
   * list, and said. `onLost`: none of it was saved.
   */
  sort: (s: Sorting, u: { what: string; undone: string; until: number; onLost: () => void }) => Undoable;
  /** A dropped one-off, back where it was. */
  bringBack: (templateId: string, title: string) => void;
}

/** Each row with where it goes: to another day, left out for today, off the list, or a job to tomorrow. */
export interface Sorting {
  moves: readonly { row: BoardRow; to: DayKey }[];
  skips: readonly BoardRow[];
  drops: readonly BoardRow[];
  work: readonly DueWork[];
}

type Pending = { op: BoardOp; settled: boolean };

export function useNowTasks({ data, work, workDone: workDoneAtRead, clock, say, addUndo, serverNow, onAnswered }: TasksIn): NowTasks {
  const [pending, setPending] = useState<Pending[]>([]);
  const [steps, setSteps] = useState<Record<string, { done: boolean; settled: boolean }>>({});
  const [away, setAway] = useState<Record<string, boolean>>({});
  /** Jobs finished (true) or opened again (false) here. */
  const [kept, setKept] = useState<Record<string, { title: string; done: boolean }>>({});
  const [flying, setFlying] = useState(0);
  const seq = useRef(0);

  // A page read again brings what was sent: what it shows, and what had landed before it, is held no longer.
  const [had, setHad] = useState({ data, work });
  if (had.data !== data || had.work !== work) {
    setHad({ data, work });
    setPending((prev) => prev.filter((p) => !p.settled && !(p.op.kind !== "undo" && reflected(data, p.op))));
    setSteps((prev) => Object.fromEntries(Object.entries(prev).filter(([, s]) => !s.settled)));
    setAway((prev) => Object.fromEntries(Object.entries(prev).filter(([id, settled]) => !settled && work.some((w) => w.id === id))));
  }

  const board = useMemo(() => buildBoard(applyOps(data, pending.map((p) => p.op)), [], clock), [data, pending, clock]);

  /** Sends one write inside a transition, so its answer's page arrives with it. */
  function send<T>(call: () => Promise<TaskActionResult<T>>): Promise<TaskActionResult<T>> {
    setFlying((n) => n + 1);
    return new Promise((resolve) => {
      startTransition(async () => {
        const res = await reach(call);
        setFlying((n) => n - 1);
        resolve(res as TaskActionResult<T>);
      });
    });
  }

  const opId = () => `now:${++seq.current}`;
  const add = (op: BoardOp) => setPending((prev) => [...prev, { op, settled: false }]);
  const remove = (id: string) => setPending((prev) => prev.filter((p) => p.op.id !== id));
  /** Landed: held until the page that has it, unless it is already on screen. */
  const settle = (id: string, patch?: Partial<BoardOp>) =>
    setPending((prev) => prev.map((p) => (p.op.id === id ? { op: { ...p.op, ...patch } as BoardOp, settled: true } : p)));

  function tick(row: BoardRow, opts: { mvv?: boolean; minutes?: number | null; joined?: boolean; from?: DOMRect | null } = {}): Undoable {
    const op: BoardOp = { id: opId(), kind: "complete", templateId: row.template.id, day: row.day, slot: row.slot, minutes: opts.minutes ?? null, mvv: opts.mvv, at: new Date(serverNow()).toISOString() };
    add(op);
    const title = row.template.title;
    void mark({ kind: "tick", id: `tick:${row.key}:${row.slot}:${op.id}`, text: `Done: ${title}`, fromRect: opts.from });
    // What it is expected to pay, as its check lands; the answer's own words take its place.
    let answered = false;
    const expected = opts.mvv || goalTaskOf(row.template.captureKey) ? "" : paidXp(row.projection?.xp ?? 0);
    if (expected && opts.from) window.setTimeout(() => !answered && say(expected), DUR.slow);
    // Steps that are paid one by one are finished together; a checklist, or none, is one tick.
    const viaSteps = !!row.steps && !row.steps.checklist && !opts.mvv && row.lane !== "yesterday" && !row.proof && !row.pages;
    const landed = viaSteps
      ? send(() => tickStep(row.template.id, null, true, REFRESH))
      : send(() => completeTask(row.template.id, { day: row.day, minutes: opts.minutes ?? null, mvv: opts.mvv }, REFRESH));
    const done = landed.then((res) => {
      answered = true;
      if (!res.ok) {
        remove(op.id);
        onAnswered(op.id, null, taskId(row));
        say(res.error);
        return null;
      }
      const v = res.value;
      settle(op.id, { ...(v.instanceId ? { instanceId: v.instanceId } : {}), ...(v.receipt ? { receipt: v.receipt } : {}) } as Partial<BoardOp>);
      presentAll(v.celebrations);
      playSmall(v.celebrations);
      const luck = luckOf(v.receipt);
      if (luck) void mark({ kind: "crit", id: `crit:${row.key}:${op.id}`, text: luck, say: false });
      onAnswered(op.id, v.goal && passedWords(v.goal), null);
      say(toldOf(title, v.receipt?.xp ?? 0, luck, v.goal));
      return v.instanceId ?? null;
    });
    const undoable: Undoable = {
      id: op.id,
      what: title,
      brings: taskId(row),
      until: serverNow() + UNDO_WINDOW_MS,
      run: async () => {
        const instanceId = await done;
        // Joined to a lift that was saved: this part never was, and the rest still has to be taken back.
        if (!instanceId) return opts.joined ? null : "That wasn't saved, so there's nothing to undo.";
        const back: BoardOp = { id: opId(), kind: "undo", instanceId };
        add(back);
        const res = await send(() => undoCompletion(instanceId, REFRESH));
        if (res.ok) settle(back.id);
        else remove(back.id);
        return res.ok ? null : res.error;
      },
    };
    if (!opts.joined) addUndo(undoable);
    return undoable;
  }

  const stepKey = (row: BoardRow, stepId: string) => `${row.template.id}:${stepId}`;
  function stepsDone(row: BoardRow): ReadonlySet<string> {
    const out = new Set(row.steps?.done ?? []);
    for (const s of row.steps?.items ?? []) {
      const tapped = steps[stepKey(row, s.id)];
      if (tapped?.done) out.add(s.id);
      else if (tapped) out.delete(s.id);
    }
    return out;
  }
  function step(row: BoardRow, stepId: string, done: boolean) {
    const key = stepKey(row, stepId);
    setSteps((prev) => ({ ...prev, [key]: { done, settled: false } }));
    // A tap on it takes it back: Undo must not reach past it.
    addUndo(noUndo(newKey()));
    void send(() => tickStep(row.template.id, stepId, done, REFRESH)).then((res) => {
      setSteps((prev) => {
        if (res.ok) return { ...prev, [key]: { done, settled: true } };
        const rest = { ...prev };
        delete rest[key];
        return rest;
      });
      if (!res.ok) return say(res.error);
      presentAll(res.value.celebrations);
      playSmall(res.value.celebrations);
      const { instanceId, full, goal, delta } = res.value;
      if (goal && full && done) say(toldOf(row.template.title, delta, null, goal));
      else if (delta > 0) say(paidXp(delta));
      if (full && instanceId)
        addUndo({ id: newKey(), what: row.template.title, brings: taskId(row), until: serverNow() + UNDO_WINDOW_MS, run: () => send(() => undoCompletion(instanceId, REFRESH)).then((r) => (r.ok ? null : r.error)) });
    });
  }

  function move(row: BoardRow, to: DayKey, name: string, said = `Moved to ${name}`) {
    const t = row.template;
    const was = { dueDay: t.dueDay, dueKind: t.dueKind, planDay: t.planDay ?? null };
    const op: BoardOp = { id: opId(), kind: "hide", templateId: t.id };
    add(op);
    const done = send(() => rescheduleTask(t.id, to === addDays(data.today, 1) ? "tomorrow" : to, REFRESH)).then((res) => {
      if (res.ok) settle(op.id);
      else {
        remove(op.id);
        say(res.error);
      }
      return res.ok;
    });
    say(said);
    addUndo({
      id: op.id,
      what: `${t.title}, moved to ${name}`,
      brings: taskId(row),
      until: serverNow() + UNDO_WINDOW_MS,
      run: async () => {
        if (!(await done)) return "That wasn't moved, so there's nothing to undo.";
        const res = await send(() => undoMoveTask(t.id, was, REFRESH, to));
        if (res.ok) remove(op.id);
        return res.ok ? null : res.error;
      },
    });
  }

  function tried(row: BoardRow): string | null {
    const ref = goalTaskOf(row.template.captureKey);
    if (!ref) return null;
    const op: BoardOp = { id: opId(), kind: "hide", templateId: row.template.id };
    add(op);
    const done = send(() => triedTest(ref.goalId, ref.milestone)).then((res) => {
      if (!res.ok) {
        remove(op.id);
        onAnswered(op.id, null, taskId(row));
        say(res.error);
        return null;
      }
      settle(op.id);
      presentAll(res.value.celebrations);
      playSmall(res.value.celebrations);
      onAnswered(op.id, triedWords(res.value), null);
      say(`Moved to ${weekdayName(res.value.day, res.value.today)}`);
      return res.value.undo;
    });
    addUndo({
      id: op.id,
      what: `${row.template.title}, not yet`,
      brings: taskId(row),
      until: serverNow() + UNDO_WINDOW_MS,
      run: async () => {
        const undo = await done;
        if (!undo) return "That wasn't saved, so there's nothing to undo.";
        const res = await send(() => undoTriedTest(ref.goalId, ref.milestone, undo));
        if (res.ok) remove(op.id);
        return res.ok ? null : res.error;
      },
    });
    return op.id;
  }

  function skip(row: BoardRow) {
    const op: BoardOp = { id: opId(), kind: "skip", templateId: row.template.id, day: row.day };
    add(op);
    addUndo(noUndo(op.id));
    say("Skipped today. That costs nothing");
    void send(() => skipTask(row.template.id, REFRESH)).then((res) => {
      if (res.ok) settle(op.id);
      else {
        remove(op.id);
        say(res.error);
      }
    });
  }

  function bringToday(templateId: string, title: string) {
    addUndo(noUndo(newKey()));
    say(`Moving ${title} to today`);
    void send(() => rescheduleTask(templateId, data.today, REFRESH)).then((res) => say(res.ok ? "Moved to today" : res.error));
  }

  function workDone(w: DueWork) {
    setAway((prev) => ({ ...prev, [w.id]: false }));
    void mark({ kind: "tick", id: `work:${w.id}:${opId()}`, text: `Done: ${w.title}` });
    const done = send(() => doneScheduledTask(w.id, null, REFRESH)).then((res) => {
      if (res.ok) {
        setAway((prev) => ({ ...prev, [w.id]: true }));
        setKept((prev) => ({ ...prev, [w.id]: { title: w.title, done: true } }));
        tellTasksChanged();
        say(`${w.title}, done`);
        return res.value;
      }
      bringBack(w.id);
      say(res.error);
      return null;
    });
    addUndo({
      id: opId(),
      what: w.title,
      brings: `w:${w.id}`,
      until: serverNow() + UNDO_WINDOW_MS,
      run: async () => {
        const v = await done;
        if (!v) return "That wasn't saved, so there's nothing to undo.";
        const res = await send(() => reopenScheduledTask(w.id, v.interactionId, REFRESH));
        if (!res.ok) return res.error;
        bringBack(w.id);
        setKept((prev) => ({ ...prev, [w.id]: { title: w.title, done: false } }));
        tellTasksChanged();
        return null;
      },
    });
  }
  function workLater(w: DueWork, preset: string, said: string) {
    setAway((prev) => ({ ...prev, [w.id]: false }));
    say(said);
    const done = send(() => snoozeScheduledTask(w.id, preset, REFRESH)).then((res) => {
      if (res.ok) {
        setAway((prev) => ({ ...prev, [w.id]: true }));
        tellTasksChanged();
        return res.value.dueAt;
      }
      bringBack(w.id);
      say(res.error);
      return null;
    });
    addUndo({
      id: opId(),
      what: `${w.title}, moved`,
      brings: `w:${w.id}`,
      until: serverNow() + UNDO_WINDOW_MS,
      run: async () => {
        const from = await done;
        if (!from) return "That wasn't moved, so there's nothing to undo.";
        const res = await send(() => unsnoozeScheduledTask(w.id, { from, dueAt: w.dueAt, allDay: w.allDay }, REFRESH));
        if (!res.ok) return res.error;
        bringBack(w.id);
        tellTasksChanged();
        return null;
      },
    });
  }
  const bringBack = (id: string) =>
    setAway((prev) => {
      const rest = { ...prev };
      delete rest[id];
      return rest;
    });

  function sort(s: Sorting, u: { what: string; undone: string; until: number; onLost: () => void }): Undoable {
    const ids = { day: data.today, moves: s.moves.map((m) => ({ id: m.row.template.id, to: m.to })), skips: s.skips.map((r) => r.template.id), drops: s.drops.map((r) => r.template.id), work: s.work.map((w) => w.id) };
    const opOf = new Map<string, string>();
    const held: BoardOp[] = [
      ...[...s.moves.map((m) => m.row), ...s.drops].map((r): BoardOp => ({ id: opId(), kind: "hide", templateId: r.template.id })),
      ...s.skips.map((r): BoardOp => ({ id: opId(), kind: "skip", templateId: r.template.id, day: r.day })),
    ];
    for (const op of held) if (op.kind === "hide" || op.kind === "skip") opOf.set(op.templateId, op.id);
    const some = held.length + s.work.length > 0;
    setPending((prev) => [...prev, ...held.map((op) => ({ op, settled: false }))]);
    setAway((prev) => ({ ...prev, ...Object.fromEntries(ids.work.map((id) => [id, false])) }));
    const release = (gone: readonly string[]) => {
      const ops = new Set(gone.flatMap((id) => opOf.get(id) ?? []));
      setPending((prev) => prev.filter((p) => !ops.has(p.op.id)));
      for (const id of gone) if (ids.work.includes(id)) bringBack(id);
    };
    const landed = !some
      ? Promise.resolve(null)
      : send(() => sortDay(ids, REFRESH)).then((res) => {
          if (!res.ok) {
            release([...opOf.keys(), ...ids.work]);
            u.onLost();
            say(res.error);
            return null;
          }
          const failed = res.value.failed.map((f) => f.id);
          release(failed);
          for (const op of held) if (!("templateId" in op && failed.includes(op.templateId))) settle(op.id);
          setAway((prev) => ({ ...prev, ...Object.fromEntries(ids.work.filter((id) => !failed.includes(id)).map((id) => [id, true])) }));
          if (ids.work.length > 0) tellTasksChanged();
          if (failed.length > 0) say(`${many(failed.length, "thing")} couldn't be moved`);
          return res.value;
        });
    let stuck = 0;
    return {
      id: opId(),
      what: u.what,
      undone: () => (stuck > 0 ? `${many(stuck, "thing")} couldn't be brought back` : u.undone),
      until: u.until,
      run: async () => {
        if (!some) return null;
        const v = await landed;
        if (!v) return "That wasn't saved, so there's nothing to undo.";
        // Only what this call changed: what was refused never moved, and what was skipped before stays so.
        const back = {
          day: data.today,
          moves: s.moves.filter((m) => v.moved.includes(m.row.template.id)).map(({ row: { template: t }, to }) => ({ id: t.id, was: { dueDay: t.dueDay, dueKind: t.dueKind, planDay: t.planDay ?? null }, to })),
          skips: v.skipped,
          drops: v.dropped,
          work: v.work.flatMap(({ id, from }) => s.work.filter((w) => w.id === id).map((w) => ({ id, from, dueAt: w.dueAt, allDay: w.allDay }))),
        };
        if (back.moves.length + back.skips.length + back.drops.length + back.work.length === 0) return null;
        const res = await send(() => undoSortDay(back, REFRESH));
        if (!res.ok) return res.error;
        stuck = res.value.failed.length;
        release(res.value.back);
        if (back.work.length > 0) tellTasksChanged();
        return null;
      },
    };
  }

  function bringDropped(templateId: string, title: string) {
    addUndo(noUndo(newKey()));
    say(`Bringing ${title} back`);
    void send(() => unarchiveTask(templateId, REFRESH)).then((res) => say(res.ok ? "Back on your list" : res.error));
  }

  const workKept = [...workDoneAtRead.filter((w) => kept[w.id]?.done !== false), ...Object.entries(kept).flatMap(([id, k]) => (k.done && !workDoneAtRead.some((w) => w.id === id) ? [{ id, title: k.title }] : []))];
  return { board, workKept, work: work.filter((w) => !(w.id in away)), busy: flying > 0, tick, step, stepsDone, move, tried, skip, today: bringToday, workDone, workLater, sort, bringBack: bringDropped };
}
