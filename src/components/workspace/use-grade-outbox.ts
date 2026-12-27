"use client";

/**
 * The grade outbox at work (grade-outbox.ts has the rules): localStorage, the 4-second hold, the retries and the
 * server. One per tab, so a rating keeps sending when the review page is left, and it is read synchronously, so a
 * double tap or a page hide never sees a stale one.
 */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { reviewCard, type SubmitReviewResult } from "@/app/actions/review";
import { EMPTY_OUTBOX, HOLD_MS, heldOf, landedOf, nextToSend, outboxReduce, parseOutbox, waitingOf, type Grade, type OutboxAction, type OutboxState } from "./grade-outbox";

export const GRADES_KEY = "xtnl:review:grades";

type Saved = (grade: Grade, value: SubmitReviewResult) => void;

let state: OutboxState = EMPTY_OUTBOX;
let sending = false;
let holdTimer = 0;
let retryTimer = 0;
let onSaved: Saved | null = null;
const mine = new Set<string>();
const listeners = new Set<() => void>();

function readStored(): Grade[] {
  try {
    return parseOutbox(window.localStorage.getItem(GRADES_KEY));
  } catch {
    return [];
  }
}

function store(): void {
  for (const g of state.items) mine.add(g.key);
  // Another tab's ratings stay as they are.
  const all = [...readStored().filter((g) => !mine.has(g.key)), ...state.items];
  try {
    if (all.length > 0) window.localStorage.setItem(GRADES_KEY, JSON.stringify(all));
    else window.localStorage.removeItem(GRADES_KEY);
  } catch {
    // No storage: the ratings still send, they just don't survive a reload.
  }
}

function dispatch(a: OutboxAction): void {
  const next = outboxReduce(state, a);
  if (next !== state) {
    state = next;
    store();
    for (const l of listeners) l();
  }
  pump();
}

function pump(): void {
  window.clearTimeout(retryTimer);
  if (sending) return;
  const now = Date.now();
  const g = nextToSend(state, now);
  if (!g) {
    if (waitingOf(state) > 0 && state.waitUntil > now) retryTimer = window.setTimeout(pump, state.waitUntil - now);
    return;
  }
  sending = true;
  // `at`: sent late or not, it is judged at the moment it was given. A store without one leaves that to the server.
  void reviewCard({ ideaId: g.ideaId, answerKey: g.key, self: g.self, ...(g.at > 0 ? { at: g.at } : {}) })
    .catch(() => ({ ok: false as const, code: "unavailable" as const }))
    .then((reply) => {
      sending = false;
      if (reply.ok) onSaved?.(g, reply.value);
      dispatch(!reply.ok && reply.code === "unavailable" ? { type: "unavailable", key: g.key, now: Date.now() } : { type: "settled", key: g.key });
    });
}

/** A rating: stored at once, then held for Undo unless it is the run's last. */
export function rateCard(grade: Pick<Grade, "key" | "ideaId" | "self">, opts: { hold: boolean }): void {
  window.clearTimeout(holdTimer);
  dispatch({ type: "rate", grade, now: Date.now(), hold: opts.hold });
  if (opts.hold) holdTimer = window.setTimeout(releaseGrades, HOLD_MS);
}

/** Lets the held rating go: the next rating, the run ending, or the page being left. */
export function releaseGrades(): void {
  window.clearTimeout(holdTimer);
  dispatch({ type: "release" });
}

/** Drops the held rating. Nothing was sent. */
export function undoGrade(): void {
  window.clearTimeout(holdTimer);
  dispatch({ type: "undo" });
}

const wake = () => dispatch({ type: "wake" });

/** Sends one idea's waiting ratings now and waits for them (landedOf); false when they can't be sent. */
export function gradesLanded(ideaId: string): Promise<boolean> {
  if (landedOf(state, ideaId) === true) return Promise.resolve(true);
  window.clearTimeout(holdTimer);
  dispatch({ type: "release" });
  wake();
  return new Promise((resolve) => {
    const look = () => {
      const landed = landedOf(state, ideaId);
      if (landed === null) return;
      listeners.delete(look);
      resolve(landed);
    };
    listeners.add(look);
    look();
  });
}

/** Sends what an earlier page left on this device; the ideas it holds. */
function resume(): Grade[] {
  const left = readStored().filter((g) => !mine.has(g.key));
  if (left.length > 0) dispatch({ type: "load", items: left });
  else pump();
  return [...state.items];
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export interface GradeOutbox {
  /** The newest rating while Undo can still drop it. */
  held: Grade | null;
  /** Ratings let go, not yet confirmed. */
  waiting: number;
  /** The last send got no usable reply. */
  stalled: boolean;
}

/** The outbox as this page sees it. `onLeft` gets the ratings an earlier page left, oldest first, once. */
export function useGradeOutbox(opts: { onSaved: Saved; onLeft: (grades: Grade[]) => void }): GradeOutbox {
  const s = useSyncExternalStore(subscribe, () => state, () => EMPTY_OUTBOX);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });
  useEffect(() => {
    const saved: Saved = (g, v) => optsRef.current.onSaved(g, v);
    onSaved = saved;
    const t = window.setTimeout(() => {
      const left = resume();
      if (left.length > 0) optsRef.current.onLeft(left);
    }, 0);
    const onVisible = () => (document.visibilityState === "hidden" ? releaseGrades() : wake());
    window.addEventListener("pagehide", releaseGrades);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("pagehide", releaseGrades);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
      if (onSaved === saved) onSaved = null;
      // Leaving the page is letting go.
      releaseGrades();
    };
  }, []);
  return { held: heldOf(s), waiting: waitingOf(s), stalled: s.fails > 0 && waitingOf(s) > 0 };
}
