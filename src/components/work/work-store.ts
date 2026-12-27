"use client";

/**
 * The Office workspace's shared client state (2026-10-20): what the work frame's header knows (the tab, its search
 * index) and the ONE scheduled task sheet it hosts. The header (WorkHeader.tsx, in the work layout, so it stays while
 * the pages under it change) publishes the context; the Agenda, a customer's page and the New menu open the sheet with
 * openScheduledSheet (Phase 2: prefilled too: the Agenda's "Schedule follow-up", a collection's "Add a task").
 * The sheet belongs to the frame: it closes when the page under it changes and is forgotten when the frame goes
 * (clearScheduledSheet), so it never opens by itself on the next visit. holdWork counts the open sheets, so the frame's
 * clock waits while something is being typed.
 * A tiny external store (useSyncExternalStore), like shell-store.
 */
import { useSyncExternalStore } from "react";
import type { WorkIndex } from "@/lib/customer-search";
import { defaultWhenOf, whenInputOf, type Channel, type ScheduledView } from "@/lib/scheduled-tasks";

/** The tab as the frame knows it. */
export interface WorkFrameBoard {
  id: string;
  name: string;
  crmOn: boolean;
  ordersOn: boolean;
  /** The follow-up alert's days (crm.ts; null: off). */
  followUpDays: number | null;
}

export interface WorkContext {
  board: WorkFrameBoard | null;
  /** The search index the frame loaded with the workspace; null when its read failed (the search falls back to the server). */
  index: WorkIndex | null;
}

/** One opening of the sheet: the task it edits (null: a new one) and the customer a new one starts with. */
export interface SheetRequest {
  /** Bumped on every opening: the sheet's form remounts from it. */
  key: number;
  open: boolean;
  task: ScheduledView | null;
  customerId: string | null;
  /** The When field's start (a datetime-local value on the user's clock), read when the sheet was opened. */
  when: string;
  /** A new task's start (Phase 2): its title, its channel, its customer as the picker shows them, its collection. */
  title?: string;
  channel?: Channel;
  customer?: { id: string; number: string; name: string } | null;
  collection?: { id: string; name: string } | null;
}

interface State {
  ctx: WorkContext;
  sheet: SheetRequest | null;
  /** How many work sheets are open now. */
  holds: number;
}

let state: State = { ctx: { board: null, index: null }, sheet: null, holds: 0 };
const listeners = new Set<() => void>();
let seq = 0;

function emit(next: State) {
  state = next;
  for (const l of listeners) l();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const SERVER: State = { ctx: { board: null, index: null }, sheet: null, holds: 0 };

/** The header publishes the tab and its index (on mount, and whenever the frame re-renders with new ones). */
export function setWorkContext(ctx: WorkContext): void {
  if (state.ctx.board === ctx.board && state.ctx.index === ctx.index) return;
  emit({ ...state, ctx });
}

export function useWorkContext(): WorkContext {
  return useSyncExternalStore(subscribe, () => state.ctx, () => SERVER.ctx);
}

/** What a new task can start from (a follow-up, a collection): the sheet's fields, prefilled. */
export interface SheetPrefill {
  customerId?: string | null;
  customer?: { id: string; number: string; name: string } | null;
  collection?: { id: string; name: string } | null;
  title?: string;
  /** A datetime-local value on the user's clock. */
  when?: string;
  channel?: Channel;
}

/** Opens the scheduled task sheet (from a tap): a new task (optionally prefilled: a customer, a title…), or `task` to edit. */
export function openScheduledSheet(req: { task?: ScheduledView | null } & SheetPrefill = {}): void {
  seq += 1;
  const task = req.task ?? null;
  const customerId = task?.customer?.id ?? req.customer?.id ?? req.customerId ?? null;
  emit({
    ...state,
    sheet: {
      key: seq,
      open: true,
      task,
      customerId,
      when: task ? whenInputOf(task.dueAt) : (req.when ?? defaultWhenOf(new Date())),
      ...(task ? {} : { title: req.title, channel: req.channel, customer: req.customer ?? null, collection: req.collection ?? null }),
    },
  });
}

/** Closes it (its data stays, so it slides away before the next opening replaces it). */
export function closeScheduledSheet(): void {
  if (!state.sheet?.open) return;
  emit({ ...state, sheet: { ...state.sheet, open: false } });
}

/** Forgets it: the frame that drew it has gone. */
export function clearScheduledSheet(): void {
  if (state.sheet) emit({ ...state, sheet: null });
}

/** A work sheet is open: the frame's clock waits. Answers the release. */
export function holdWork(): () => void {
  emit({ ...state, holds: state.holds + 1 });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    emit({ ...state, holds: Math.max(0, state.holds - 1) });
  };
}

/** A work sheet is open somewhere under the frame. */
export function useWorkHold(): boolean {
  return useSyncExternalStore(subscribe, () => state.holds > 0, () => false);
}

export function useScheduledSheet(): SheetRequest | null {
  return useSyncExternalStore(subscribe, () => state.sheet, () => SERVER.sheet);
}
