"use client";

/**
 * The review cards on the opening screen: the review page's own rules (review-model: a batch of 15, a miss comes back
 * four cards later), its own saving (use-grade-outbox: held four seconds for Undo, then sent and sent again until it
 * lands) and its own per-tab memory (seen-today), so the two pages never ask the same card twice. The batch is fixed
 * when it starts: a page read again under it changes nothing on screen.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { loadBacks, reviewCard, type CardBack, type SubmitReviewResult } from "@/app/actions/review";
import { useStreak } from "@/components/StreakProvider";
import { announce, chime, enqueue, mark } from "@/lib/celebrate";
import { addDays, type DayKey } from "@/lib/life-day";
import type { NowCards } from "@/lib/now-server";
import type { SelfGrade } from "@/components/workspace/grade-outbox";
import {
  RETRY_GAP,
  afterRecorded,
  comebackOf,
  wentTo,
  leftToRetry,
  lineAfter,
  lineOf,
  markOf,
  missesOf,
  answeredOf,
  celebrationRoute,
  leadWith,
  withoutCards,
  type CardResult,
  type Comeback,
  type Mark,
  type RunCard,
  type RunLine,
} from "@/components/workspace/review-model";
import { addSeen, dropSeen, leaveToRetry, retryOn, seenOn, setReturn, useSeen } from "@/components/workspace/seen-today";
import { gradesLanded, rateCard, releaseGrades, undoGrade, useGradeOutbox } from "@/components/workspace/use-grade-outbox";
import { playSmall } from "@/components/reward/moments";
import { cardMovesOf, cardXpOf, roseLine, type CardMoves } from "./now-model";

interface Run extends RunLine {
  index: number;
  marks: Mark[];
  /** The line as it was before the last rating, for Undo. */
  before: { key: string; line: RunLine } | null;
}

/** A multiple choice is checked by the server; everything else is rated by the reader. */
export type CardPhase =
  | { kind: "ask" }
  | { kind: "back" }
  | { kind: "pending"; picked: string }
  | { kind: "answered"; picked: string; result: SubmitReviewResult }
  | { kind: "error"; picked: string };

export const newKey = (): string =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

const lineIn = ({ queue, spares, waiting }: RunLine): RunLine => ({ queue, spares, waiting });
/** What this page can ask: less what this tab has answered, a card it missed and left as another try. */
function stockOf(cards: NowCards, today: DayKey): { due: RunCard[]; retries: RunCard[] } {
  const seen = seenOn(today);
  const again = retryOn(today);
  const retries = new Map([...cards.retries, ...cards.due.filter((c) => again.has(c.id))].map((c) => [c.id, { ...c, retry: true }]));
  return { due: cards.due.filter((c) => !seen.has(c.id) && !retries.has(c.id)), retries: [...retries.values()].filter((c) => !seen.has(c.id)) };
}
const rightIn = (marks: readonly Mark[]) => marks.filter((m) => m.correct && !m.unsure).length;
const runOf = (line: RunLine): Run => ({ ...line, index: 0, marks: [], before: null });
/** A tap this soon after the answer came up is the second half of a double tap. */
const ARM_MS = 220;

export interface NowCardsView {
  card: RunCard | null;
  phase: CardPhase;
  back: CardBack | null;
  backFailed: boolean;
  /** Where "Not yet" would send it, and whether it was missed already today. */
  comeback: Comeback;
  again: boolean;
  /** This card's place, and the batch's size. */
  at: number;
  of: number;
  left: number;
  /** Rated since the page opened, every batch of it. */
  done: number;
  right: number;
  /** What the ones saved added to the level, in XP, before the day's limit for cards. Another try of a card pays nothing. */
  paid: number;
  /** What those did to their levels, every batch of it. */
  moves: CardMoves | null;
  /** Due and not in this batch. */
  more: number;
  /** Missed, with no other cards left to space another try. */
  retry: number;
  show: () => void;
  /** The rating's key; null when the tap was not taken (too soon, or the answer isn't here yet). */
  rate: (self: SelfGrade) => string | null;
  pick: (option: string) => void;
  next: () => void;
  reload: () => void;
  /** Starts another batch; false when this page holds no more to ask (it was asked for again). */
  start: () => boolean;
  /** The rating that can still be taken back. */
  held: string | null;
  undo: () => void;
  /** Nothing is waiting to be sent. */
  settled: boolean;
  stalled: boolean;
}

export function useNowCards({ today, cards, failed, lead, say, onRose, onChanged, onEnd }: { today: DayKey; cards: NowCards; /** The page has no cards because reading them failed. */ failed: boolean; /** The card to ask first: the one just fixed. */ lead: string | null; say: (text: string) => void; /** A saved rating raised its card's level. */ onRose: (key: string, line: string) => void; onChanged: () => void; /** The batch is behind you: how many cards it had, and how many were right the first time. */ onEnd: (batch: { right: number; of: number }) => void }): NowCardsView {
  const seen = useSeen(today);
  const tomorrow = addDays(today, 1);
  const { streak: combo, recordResult } = useStreak();
  const [run, setRun] = useState<Run>(() => {
    const { due, retries } = stockOf(cards, today);
    return runOf(leadWith(lineOf(due, retries), lead));
  });
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  // Left in the middle of a batch: the missed cards it still owed another try can be asked again today.
  useEffect(() => () => leaveToRetry(today, leftToRetry(runRef.current).map((c) => c.id)), [today]);
  const [phase, setPhase] = useState<CardPhase>({ kind: "ask" });
  // A page read again. Before the first answer the batch is made anew (the card on screen stays first); after it, only
  // cards that were done elsewhere meanwhile leave what is still to come.
  const [had, setHad] = useState(cards);
  if (had !== cards) {
    setHad(cards);
    if (failed) {
      // Nothing was read: what is here stays.
    } else if (run.queue.length === 0 || (run.marks.length === 0 && phase.kind === "ask")) {
      const { due, retries } = stockOf(cards, today);
      const at = run.queue[run.index]?.id;
      setRun(runOf(leadWith(lineOf([...due.filter((c) => c.id === at), ...due.filter((c) => c.id !== at)], retries), at ?? lead)));
    } else if (cards.dueTotal <= cards.due.length) {
      const keep = new Set([...cards.due, ...cards.retries].map((c) => c.id).concat(run.marks.map((m) => m.cardId)));
      const gone = (c: RunCard) => !keep.has(c.id);
      setRun({ ...run, ...withoutCards(run, run.index + 1, gone), before: run.before && { ...run.before, line: withoutCards(run.before.line, run.index, gone) } });
    }
  }
  const [kept, setKept] = useState<RunCard[]>([]);
  /** The batches before this one. */
  const [behind, setBehind] = useState({ done: 0, right: 0 });
  /** What each saved answer did, by its key, every batch of it; and how many the server had nothing to do for. */
  const [results, setResults] = useState<ReadonlyMap<string, CardResult>>(new Map());
  const [unchanged, setUnchanged] = useState(0);
  const rated = useRef(new Map<string, RunCard>());
  const [backs, setBacks] = useState<{ byId: ReadonlyMap<string, CardBack>; missing: ReadonlySet<string>; failed: boolean }>({ byId: new Map(), missing: new Set(), failed: false });
  const shownAt = useRef(0);
  const ratedAt = useRef("");
  const attempt = useRef<{ at: number; key: string } | null>(null);
  const busy = useRef(false);

  const card = run.queue[run.index] ?? null;

  /** Cards that are answered or gone elsewhere leave the batch, the one on screen included. */
  const drop = (ids: ReadonlySet<string>) => {
    setRun((r) => ({ ...r, ...withoutCards(r, r.index, (c) => ids.has(c.id)) }));
    setPhase({ kind: "ask" });
  };

  const outbox = useGradeOutbox({
    onSaved: (grade, value) => {
      setReturn(today, grade.ideaId, value.nextDueDay);
      for (const ev of value.celebrations) if (celebrationRoute(ev) === "enqueue") enqueue(ev);
      playSmall(value.celebrations);
      if (value.streakSecured) chime({ kind: "day-kept", id: `day-kept:${today}`, text: "Today is kept." });
      // One an earlier page left is not among the answers counted here.
      const its = rated.current.get(grade.key);
      if (!its) return;
      const result: CardResult = { card: its, result: value, answer: "" };
      setResults((prev) => new Map(prev).set(grade.key, result));
      const rose = roseLine(result);
      if (rose) onRose(grade.key, rose);
    },
    onRefused: (grade) => {
      if (rated.current.has(grade.key)) setUnchanged((n) => n + 1);
      addSeen(today, [grade.ideaId]);
      say("That card wasn't due any more, so nothing changed");
      onChanged();
    },
    onLeft: (grades) => {
      const last = new Map(grades.map((g) => [g.ideaId, g.self]));
      const ids = [...last.keys()];
      addSeen(today, ids);
      leaveToRetry(today, ids.filter((id) => last.get(id) === "not-yet"));
      drop(new Set(ids));
      onChanged();
    },
  });

  // The answers, before the first is asked for: a page's server actions run one at a time.
  const wanted = backs.failed
    ? ""
    : [...new Set([...run.queue.slice(run.index), ...run.spares.slice(0, RETRY_GAP)].filter((c) => c.questionType !== "MULTI").map((c) => c.id))]
        .filter((id) => !backs.byId.has(id) && !backs.missing.has(id))
        .slice(0, 60)
        .join(" ");
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const ids = wanted.split(" ");
    void loadBacks(ids)
      .catch(() => ({ ok: false as const }))
      .then((res) => {
        if (!live) return;
        if (!res.ok) return setBacks((b) => ({ ...b, failed: true }));
        const found = new Map(res.backs.map((b) => [b.ideaId, b]));
        const gone = new Set(ids.filter((id) => !found.has(id)));
        setBacks((b) => ({ byId: new Map([...b.byId, ...found]), missing: new Set([...b.missing, ...gone]), failed: false }));
        // Deleted since the page was read: there is nothing to ask. A card on screen keeps its place.
        if (gone.size > 0) setRun((r) => ({ ...r, ...withoutCards(r, r.index, (c) => gone.has(c.id)) }));
      });
    return () => {
      live = false;
    };
  }, [wanted]);

  /** One answer behind: the next card, or the end of the batch. */
  function advance(next: Run) {
    setPhase({ kind: "ask" });
    setRun(next);
    if (next.index < next.queue.length) return;
    const left = leftToRetry(next);
    setKept(left);
    leaveToRetry(today, left.map((c) => c.id));
    // Another try of a card counts once, as it went at first; a batch of nothing but those counts them.
    const firsts = next.marks.filter((m) => !m.retry);
    const counted = firsts.length > 0 ? firsts : next.marks;
    onEnd({ right: rightIn(counted), of: counted.length });
    onChanged();
  }

  function show() {
    if (!card || phase.kind !== "ask" || card.questionType === "MULTI") return;
    shownAt.current = performance.now();
    setPhase({ kind: "back" });
  }

  function rate(self: SelfGrade): string | null {
    if (!card || phase.kind !== "back" || !backs.byId.has(card.id) || performance.now() - shownAt.current < ARM_MS) return null;
    const at = `${run.index}:${run.marks.length}:${card.id}`;
    if (ratedAt.current === at) return null;
    ratedAt.current = at;
    const key = newKey();
    const correct = self === "got";
    if (correct) void mark({ kind: "correct", id: `rated:${key}`, text: "Got it." });
    else {
      const to = comebackOf(run, run.marks, card.id);
      announce(`Not yet. ${to === "again" ? "It comes back in a few cards." : to === "later" ? "You can try it again at the end." : "It comes back tomorrow."}`);
    }
    const marks = [...run.marks, markOf(card, correct, key)];
    const back = backs.byId.get(card.id);
    rated.current.set(key, { ...card, label: card.label ?? back?.label });
    addSeen(today, [card.id]);
    setReturn(today, card.id, correct ? ((card.retry ? back?.againDay : back?.gotDay) ?? null) : tomorrow);
    // Held even on the last card: the next thing is on screen by then, and Undo is still there.
    rateCard({ key, ideaId: card.id, self }, { hold: true });
    advance({ ...run, ...lineAfter(run, marks, card, { correct }), marks, before: { key, line: lineIn(run) }, index: run.index + 1 });
    return key;
  }

  function undo() {
    const { held } = outbox;
    if (!held) return;
    undoGrade();
    const last = run.marks[run.marks.length - 1];
    if (!last || last.key !== held.key) return;
    if (last.retry) leaveToRetry(today, [held.ideaId]);
    else if (missesOf(answeredOf(run.marks.slice(0, -1)), held.ideaId) === 0) dropSeen(today, held.ideaId);
    ratedAt.current = "";
    shownAt.current = 0;
    setKept([]);
    setRun({ ...run, ...(run.before?.key === last.key ? run.before.line : {}), before: null, marks: run.marks.slice(0, -1), index: run.index - 1 });
    setPhase({ kind: "back" });
    announce("Undone. Rate it again.");
  }

  /** A multiple choice, checked by the server under one key however often it is sent. */
  async function pick(picked: string) {
    if (!card || busy.current || (phase.kind !== "ask" && phase.kind !== "error")) return;
    busy.current = true;
    releaseGrades();
    const key = attempt.current?.at === run.index ? attempt.current.key : newKey();
    attempt.current = { at: run.index, key };
    setPhase({ kind: "pending", picked });
    try {
      if (!(await gradesLanded(card.id))) throw new Error("unavailable");
      const reply = await reviewCard({ ideaId: card.id, answerKey: key, userAnswer: picked, combo });
      if (!reply.ok && reply.code === "unavailable") throw new Error("unavailable");
      addSeen(today, [card.id]);
      attempt.current = null;
      if (!reply.ok) {
        // Saved by a try whose reply was lost, or done on another device: on to the next one.
        const after = afterRecorded(run, run.marks, card, key, reply.code === "recorded" ? reply.passed : undefined, false);
        advance({ ...run, ...after, before: null, index: run.index + 1 });
        return;
      }
      const result = reply.value;
      recordResult(result.combo.next);
      setReturn(today, card.id, result.nextDueDay);
      for (const ev of result.celebrations) if (celebrationRoute(ev) === "enqueue") enqueue(ev);
      playSmall(result.celebrations);
      if (result.correct) void mark({ kind: "correct", id: `rated:${key}`, text: "Right." });
      else announce(`Not this time. The answer is ${result.expected}.`);
      setResults((prev) => new Map(prev).set(key, { card, result, answer: picked }));
      const marks = [...run.marks, markOf(card, result.correct, key)];
      setRun({ ...run, ...lineAfter(run, marks, card, { correct: result.correct, level: result.outcome.outcome === "degraded" ? result.outcome.newLevel : card.level }), marks, before: null });
      setPhase({ kind: "answered", picked, result });
    } catch {
      setPhase({ kind: "error", picked });
    } finally {
      busy.current = false;
    }
  }

  const inRun = useMemo(() => new Set(run.queue.map((c) => c.id)), [run.queue]);
  const spare = cards.due.filter((c) => !seen.has(c.id) && !inRun.has(c.id));
  const more = Math.max(0, cards.dueTotal - cards.due.filter((c) => seen.has(c.id) || inRun.has(c.id)).length);

  function start(): boolean {
    if (run.index < run.queue.length) return true;
    if (spare.length === 0 && kept.length === 0) {
      onChanged();
      return false;
    }
    releaseGrades();
    setBehind({ done: behind.done + run.marks.length, right: behind.right + rightIn(run.marks) });
    setRun(runOf(spare.length > 0 ? lineOf(spare, kept) : { queue: [...kept], spares: [], waiting: [] }));
    setKept([]);
    setPhase({ kind: "ask" });
    return true;
  }

  const paid = useMemo(() => cardXpOf([...results.values()]), [results]);
  // While a checked answer is being read, its mark is in already but its card is still the one on screen.
  const reading = phase.kind === "answered" ? 1 : 0;
  const settled = outbox.waiting === 0 && !outbox.held;
  const done = behind.done + run.marks.length - reading;
  const moves = useMemo(() => cardMovesOf({ results: [...results.values()], today, done, unchanged, saving: !settled }), [results, today, done, unchanged, settled]);
  return {
    card,
    phase,
    back: card ? (backs.byId.get(card.id) ?? null) : null,
    backFailed: backs.failed,
    // Answered: its mark is in, so where it went is read off the line itself.
    comeback: !card ? "tomorrow" : phase.kind === "answered" ? wentTo(run, run.index, card.id) : comebackOf(run, run.marks, card.id),
    again: card ? (card.retry ?? false) || missesOf(answeredOf(run.marks), card.id) > 0 : false,
    at: run.index + 1,
    of: run.queue.length,
    left: Math.max(0, run.queue.length - run.index),
    done,
    right: behind.right + rightIn(run.marks),
    paid,
    moves,
    more,
    retry: kept.length,
    show,
    rate,
    pick: (o) => void pick(o),
    next: () => {
      if (phase.kind === "answered") advance({ ...run, index: run.index + 1 });
    },
    reload: () => setBacks((b) => ({ ...b, failed: false })),
    start,
    held: outbox.held?.key ?? null,
    undo,
    settled,
    stalled: outbox.stalled,
  };
}
