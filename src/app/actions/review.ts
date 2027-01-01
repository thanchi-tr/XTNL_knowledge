"use server";

import { after } from "next/server";
import type { ReviewAnswer } from "@/lib/verification";
import { gradeReview } from "@/lib/answer-judge";
import type { MeaningVerdict } from "@/lib/meaning-match";
import { applyReviewResult, lapsedJustNow, readForgotten, readReviewIdea, reviewDedupeKey, undoMissCore, type ReviewOutcome } from "@/lib/srs";
import { loadProgression, loadProgressionFresh } from "@/lib/skill-effects";
import { loadNightlyRuns } from "@/lib/nightly-runs";
import { prisma } from "@/lib/prisma";
import { isDbUnavailable } from "@/lib/db-unavailable";
import { displayAnswer } from "@/lib/idea-display";
import { daysUntilDue, isDue } from "@/lib/due";
import { dayKeyOf, todayKey, type DayKey } from "@/lib/life-day";
import { EASE_DEFAULT, MASTERY_LEVEL, cleanRecallsTo, comboIsCapped, comboMultiplier, ideaIntervalDays } from "@/lib/xp";
import { historyOf, lastSeenBefore, questTargetOf, trueFactOf, type MissOutcome, type TrueFact } from "@/lib/review-facts";
import { captureSnapshot, detectCelebrations } from "@/lib/celebrations";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { labelOf } from "@/lib/idea-label";
import { getCurrentUserId } from "@/lib/user";
import { recordCardsForReview } from "@/lib/roadmap-readings";
import { questDoneWith, readIdeaHistory, readReviewDay } from "@/app/review/review-data";
import { returnsOf } from "@/app/review/next-return";
import { backLinesOf, backNotesOf, backWhyOf, type BackOfCard } from "@/components/workspace/card-back";

export interface SubmitReviewInput {
  ideaId: string;
  userAnswer: ReviewAnswer;
  /**
   * Consecutive correct answers in the current session, before this one.
   *
   * Client-supplied, which is a knowing exception to the server-authority
   * rule below: there is no server-side session record to derive a combo
   * from, and adding one purely to harden a scoring multiplier is not worth
   * the schema. `comboMultiplier` clamps it to the modified cap, so the
   * worst a forged value buys is what a genuine full run would have earned
   * anyway. Grading itself remains entirely server-side.
   */
  combo?: number;
  /**
   * This one answer's key: the Android app's clientId (mobile-api-server.ts handleReviewAnswer), or the web runner's
   * (reviewCard), so a retried send lands once on any server instance (srs.ts reviewDedupeKey).
   */
  answerKey?: string;
  /**
   * The reader rated the recall after seeing the answer. It replaces the grader's verdict and nothing else: the same
   * pay, level and due date, but never a combo bonus. Refused for a multiple choice, which the app checks itself.
   */
  self?: "got" | "not-yet";
  /** Refuse a card that is neither due nor waiting for today's retry, before anything is written. */
  guardDue?: true;
  /** When the answer was given (epoch ms), for one sent late: it is judged at that moment, up to ANSWER_AGE_MAX_MS ago. */
  at?: number;
}

/** The oldest an answer sent late may say it is. */
const ANSWER_AGE_MAX_MS = 7 * 86_400_000;

/** The moment an answer is judged at: when it was given, held to the last week and never ahead of the server's clock. */
function answeredAt(at: number | undefined, clock: Date): Date {
  if (typeof at !== "number" || !Number.isFinite(at)) return clock;
  return new Date(Math.min(clock.getTime(), Math.max(clock.getTime() - ANSWER_AGE_MAX_MS, at)));
}

/** The card isn't due (it was answered already, or moved): nothing was written. */
class NotDueError extends Error {
  code = "NOT_DUE";
}

/** This answer's key is already on the ledger: nothing was written. It carries the ledger's own duplicate code, so every caller reads a repeat the same way. */
class RecordedError extends Error {
  code = "P2002";
}

/** The combo as the runner prints it: the multiplier paid on this card, and the next one. */
export interface ComboPaid {
  /** Consecutive correct answers before this card, as sent. */
  before: number;
  /** The multiplier this card was paid at (reviewPayout's; 1 on a miss, which pays nothing). */
  multiplier: number;
  /** The modified ceiling (COMBO_CEILING, MOMENTUM, FATIGUED). */
  cap: number;
  /** True when this card was paid at the ceiling. */
  capped: boolean;
  /** The run after this answer (server-decided, COMBO_ANCHOR-aware). */
  next: number;
  /** What the next card pays if it is correct. */
  nextMultiplier: number;
}

export interface SubmitReviewResult {
  correct: boolean;
  outcome: ReviewOutcome;
  /** The stored answer, readable — returned only after grading, so it is earned, never leaked. */
  expected: string;
  /** The Idea's own premise (its "why"), when it has one. */
  explanation: string | null;
  /** Set when the wording missed and the meaning check decided (answer-judge.ts): its verdict and one-line reason. */
  judged: MeaningVerdict | null;
  combo: ComboPaid;
  /** The one true sentence for this recall (review-facts.ts). */
  trueFact: TrueFact;
  /**
   * Today's review quest after this answer: reviews today (this one
   * included) and the capped target, or null before the day's first open
   * fixed it (the runner then keeps the hub's target).
   */
  quest: { done: number; target: number | null };
  /** True when this answer was the day's first deed (it keeps the day). A miss counts: showing up is the streak. */
  streakSecured: boolean;
  /** Life day of the next review, for "One clean recall on 9 Oct masters it". */
  nextDueDay: DayKey;
  /** L3's detectors' events for this answer (T1 in place, T2 into the run's recap, T3 after the run). */
  celebrations: CelebrationEvent[];
}

/** The true fact's miss, from the server's outcome: the day's lapse (with how it moved the spacing) or a retry. */
function missOf(outcome: ReviewOutcome): MissOutcome | undefined {
  switch (outcome.outcome) {
    case "strike":
      return { kind: "strike", strike: outcome.failedAttempts, limit: outcome.strikeLimit, ease: outcome.ease };
    case "degraded":
      return { kind: "degraded", levelBefore: outcome.previousLevel, levelAfter: outcome.newLevel, ease: outcome.ease };
    case "shielded":
      return { kind: "shielded", skillName: outcome.skillName, level: outcome.level, ease: outcome.ease };
    case "retry":
      return { kind: "retry" };
    default:
      return undefined;
  }
}

/** A relearn's facts: relearned, and the interval its level would usually schedule at its ease (to say "sooner"). */
function relearnOf(outcome: ReviewOutcome, intervalMultiplier: number): { relearned: boolean; usualIntervalDays: number | null } {
  if (outcome.outcome !== "advanced" || outcome.rise.kind !== "relearned") return { relearned: false, usualIntervalDays: null };
  return { relearned: true, usualIntervalDays: ideaIntervalDays(outcome.newLevel, EASE_DEFAULT, { multiplier: intervalMultiplier, jitter: false }) };
}

/**
 * Server-authoritative review submission: grades `userAnswer` against the
 * stored answer via VerificationService, then runs the result through the
 * SRS state machine (reward/strike/degradation). The client never sees the
 * correct answer before grading and never grades — spec section "Server
 * Authority." The answer comes back only in the result.
 *
 * One read wave before the write: the Idea with its Domain and Field (one
 * joined query), fresh progression, this Idea's ledger history, today's
 * ledger counts, L3's before-snapshot, the nightly runs and this answer's own
 * key, all together. A key already on the ledger stops here, whatever the day:
 * the card changed once for it (srs.ts applyReviewResult holds two sends at
 * once to the same rule). Grading needs the
 * Idea and nothing else, so it waits for nothing extra.
 */
export async function submitReview(input: SubmitReviewInput): Promise<SubmitReviewResult> {
  const userId = getCurrentUserId();
  const clock = new Date();
  const now = answeredAt(input.at, clock);
  const today = todayKey(now);
  const combo = input.combo ?? 0;

  const [idea, progression, historyRows, day, before, forgotten, runs, recorded] = await Promise.all([
    readReviewIdea(input.ideaId),
    loadProgressionFresh(userId, now),
    readIdeaHistory(userId, input.ideaId),
    readReviewDay(userId, today),
    // L3's snapshot is decoration on this path: if it fails, the review still lands.
    // Scoped (levels, mastered, streak: 4 queries), the same scope before and after.
    captureSnapshot(userId, { scope: "review" }).catch(() => null),
    readForgotten(userId, input.ideaId),
    loadNightlyRuns(userId),
    input.answerKey ? recordedAnswer(input.answerKey) : null,
  ]);
  if (recorded) throw new RecordedError(idea.id);

  if (input.self && idea.questionType === "MULTI") throw new Error("Choose an option.");
  if (input.guardDue) {
    if (!isDue(idea.dueDate, now) && !(idea.cycleMissed && lapsedJustNow(idea, now))) throw new NotDueError(idea.id);
  }

  // The rules, then for a plain SHORT miss the in-house meaning check (answer-judge.ts).
  const { correct, judged } = gradeReview({ questionType: idea.questionType, answer: idea.answer, answerCaseSensitive: idea.answerCaseSensitive, given: input.userAnswer });
  const passed = input.self ? input.self === "got" : correct;
  // A self-rated answer is paid at combo x1.00 and leaves the run's combo as it was sent.
  const paidCombo = input.self ? 0 : combo;
  const outcome = await applyReviewResult(idea.id, passed, now, paidCombo, { idea, progression, forgotten, runs, lastDay: lastSeenBefore(historyRows, today) }, input.answerKey);

  // After the write (and its leveling), so the diff sees it. Never fails the answer: the points are already in.
  const celebrations: CelebrationEvent[] = before
    ? await captureSnapshot(userId, { scope: "review" })
        .then((afterSnap) => detectCelebrations(before, afterSnap, { cause: "review", now }))
        .catch(() => [])
    : [];

  const cap = progression.modifiers.comboCap;
  const advanced = outcome.outcome === "advanced" ? outcome : null;
  const levelAfter = advanced ? advanced.newLevel : outcome.outcome === "degraded" ? outcome.newLevel : idea.level;
  // A review that moved the card's level records the roadmap's reading at once (roadmap.md F10, F16
  // seam 7), after the answer is sent. The writer is a no-op unless a started milestone or the aim
  // counts this Domain at a level the move crossed, writes only where writes are on, and never fails
  // the answer: its points are already in. The writer logs its own failures and never throws; anything
  // that escapes it anyway is logged here, never swallowed without a trace.
  if (levelAfter !== idea.level) {
    after(() =>
      recordCardsForReview(userId, idea.id, idea.domainId, idea.level, levelAfter, { now }).catch((err: unknown) => {
        console.error("roadmap: the review's reading was not recorded:", err);
      })
    );
  }
  const nextCombo = input.self ? combo : outcome.nextCombo;
  const trueFact = trueFactOf({
    correct: passed,
    today,
    history: historyOf(historyRows, dayKeyOf(idea.createdAt)),
    addedDay: dayKeyOf(idea.createdAt),
    levelBefore: advanced?.previousLevel ?? idea.level,
    levelAfter,
    failedAttemptsBefore: idea.failedAttempts,
    mastered: advanced?.mastered ?? false,
    overdueDays: Math.max(0, -daysUntilDue(idea.dueDate, now)),
    intervalDays: advanced ? advanced.intervalDays : 1,
    ...relearnOf(outcome, progression.modifiers.intervalMultiplier),
    rise: advanced?.rise.kind,
    // Clean recalls still to mastery: a pass keeps its streak (outcome.rise), a miss breaks it.
    cleanToMastery: cleanRecallsTo(levelAfter, advanced ? advanced.rise.cleanStreak : 0, MASTERY_LEVEL),
    miss: missOf(outcome),
  });

  return {
    correct: passed,
    outcome,
    expected: displayAnswer(idea.questionType, idea.answer),
    explanation: idea.corePremise?.trim() || null,
    judged: input.self ? null : judged,
    combo: {
      before: combo,
      multiplier: advanced ? advanced.payout.comboMultiplier : 1,
      cap,
      capped: advanced ? comboIsCapped(paidCombo, cap) : false,
      next: nextCombo,
      nextMultiplier: comboMultiplier(nextCombo, cap),
    },
    trueFact,
    // This answer's row is either in (with the card's own write) or on its
    // way (a retry, in after()); either way it is one more review today.
    quest: { done: questDoneWith(day, idea.id), target: day.dayOpenQty == null ? null : questTargetOf(day.dayOpenQty, 0, 0) },
    streakSecured: day.streakUnits <= 0,
    nextDueDay: dayKeyOf(new Date(outcome.nextDue)),
    celebrations,
  };
}

export interface OverrideReviewInput {
  ideaId: string;
  /** The run's combo before the card that was missed (the miss broke it; counting the answer as right restores it). */
  combo?: number;
}

/**
 * "I was right": the reviewer overrides the checker on a miss on a typed answer (srs.ts OVERRIDE_TYPES: SHORT, LIST
 * and CLOZE, whose checker matches words, so a right meaning in other words can read as wrong; FORMULA and NUMERIC,
 * whose checker matches form and value, so an equal form, a rounding or a unit can read as wrong). The miss is taken back on the server's own record (srs.ts
 * undoMissCore: the idea's latest review must be that miss, within 10 minutes, never overridden before; a lost level
 * and its points come back), then the answer is recorded as a pass, paid as any pass is at the level it was given.
 * Returns the same result a right answer returns, so the runner shows it in the miss's place. A repeat after a lost
 * reply is refused with `counted`: it is right on the record already.
 */
export async function overrideReview(input: OverrideReviewInput): Promise<{ ok: true; value: SubmitReviewResult } | { ok: false; error: string; counted?: true }> {
  const userId = getCurrentUserId();
  const now = new Date();
  const today = todayKey(now);
  const combo = input.combo ?? 0;
  try {
    const undone = await undoMissCore(userId, input.ideaId, now);
    if (!undone.ok) return undone;

    // The before snapshot is read once the miss is taken back, so a level given back is not a new one.
    const [idea, progression, historyRows, day, forgotten, before] = await Promise.all([
      readReviewIdea(input.ideaId),
      loadProgressionFresh(userId, now),
      readIdeaHistory(userId, input.ideaId),
      readReviewDay(userId, today),
      readForgotten(userId, input.ideaId),
      captureSnapshot(userId, { scope: "review" }).catch(() => null),
    ]);
    const outcome = await applyReviewResult(idea.id, true, now, combo, { idea, progression, forgotten, lastDay: lastSeenBefore(historyRows, today) });
    const celebrations: CelebrationEvent[] = before
      ? await captureSnapshot(userId, { scope: "review" })
          .then((afterSnap) => detectCelebrations(before, afterSnap, { cause: "review", now }))
          .catch(() => [])
      : [];
    const advanced = outcome.outcome === "advanced" ? outcome : null;
    const levelAfter = advanced ? advanced.newLevel : idea.level;
    if (levelAfter !== idea.level) {
      after(() =>
        recordCardsForReview(userId, idea.id, idea.domainId, idea.level, levelAfter, { now }).catch((err: unknown) => {
          console.error("roadmap: the override's reading was not recorded:", err);
        })
      );
    }
    const cap = progression.modifiers.comboCap;
    return {
      ok: true,
      value: {
        correct: true,
        outcome,
        expected: displayAnswer(idea.questionType, idea.answer),
        explanation: idea.corePremise?.trim() || null,
        judged: null,
        combo: {
          before: combo,
          multiplier: advanced ? advanced.payout.comboMultiplier : 1,
          cap,
          capped: advanced ? comboIsCapped(combo, cap) : false,
          next: outcome.nextCombo,
          nextMultiplier: comboMultiplier(outcome.nextCombo, cap),
        },
        trueFact: trueFactOf({
          correct: true,
          today,
          history: historyOf(historyRows, dayKeyOf(idea.createdAt)),
          addedDay: dayKeyOf(idea.createdAt),
          levelBefore: advanced?.previousLevel ?? idea.level,
          levelAfter,
          failedAttemptsBefore: idea.failedAttempts,
          mastered: advanced?.mastered ?? false,
          overdueDays: 0,
          intervalDays: advanced ? advanced.intervalDays : 1,
          ...relearnOf(outcome, progression.modifiers.intervalMultiplier),
          rise: advanced?.rise.kind,
          cleanToMastery: cleanRecallsTo(levelAfter, advanced ? advanced.rise.cleanStreak : 0, MASTERY_LEVEL),
        }),
        // The miss already counted as today's review; the override is the same answer, not another.
        quest: { done: day.reviews, target: day.dayOpenQty == null ? null : questTargetOf(day.dayOpenQty, 0, 0) },
        streakSecured: false,
        nextDueDay: dayKeyOf(new Date(outcome.nextDue)),
        celebrations,
      },
    };
  } catch (err) {
    console.error("overrideReview failed:", err);
    return { ok: false, error: "Couldn't count it as right. Try again." };
  }
}

/** One card's answer side, for "Tap anywhere for the answer" (card-back.ts). */
export type CardBack = BackOfCard;

const BACKS_MAX = 60;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The answer side of the cards a review is about to ask, in one read wave: the one way an answer leaves the server
 * before a result does. A multiple choice is never in it (the app checks that one). Throws nothing.
 */
export async function loadBacks(ids: string[]): Promise<{ ok: true; backs: CardBack[] } | { ok: false }> {
  const wanted = Array.isArray(ids) ? [...new Set(ids)].filter((id) => typeof id === "string" && ID.test(id)).slice(0, BACKS_MAX) : [];
  if (wanted.length === 0) return { ok: true, backs: [] };
  try {
    const userId = getCurrentUserId();
    const now = new Date();
    const [ideas, forgets, notes, progression, runs] = await Promise.all([
      prisma.idea.findMany({
        where: { id: { in: wanted }, questionType: { not: "MULTI" } },
        select: {
          id: true, title: true, atomicPrompt: true, questionType: true, question: true, answer: true, corePremise: true, createdAt: true,
          level: true, cleanStreak: true, cycleMissed: true, ease: true, failedAttempts: true, dueDate: true, lapseDay: true, graceEndsAt: true,
          enrichments: { select: { payload: true, createdAt: true } },
        },
      }),
      prisma.activityEvent.findMany({ where: { userId, source: "FORGET", sourceId: { in: wanted } }, select: { sourceId: true, dedupeKey: true } }),
      // A card that began as a note keeps the note's id.
      prisma.taskTemplate.findMany({ where: { id: { in: wanted }, userId }, select: { id: true } }),
      loadProgression(userId),
      loadNightlyRuns(userId),
    ]);
    const isNote = new Set(notes.map((n) => n.id));
    return {
      ok: true,
      backs: ideas.map((idea) => {
        const side = backLinesOf(idea.questionType, idea.question, idea.answer);
        const forgotten = forgets.filter((f) => f.sourceId === idea.id).map((f) => f.dedupeKey ?? "");
        return {
          ideaId: idea.id,
          label: labelOf({ ...idea, prompt: idea.atomicPrompt }),
          ...side,
          why: backWhyOf(idea.corePremise, side.lines),
          notes: backNotesOf(idea.enrichments, side.lines),
          ...returnsOf(idea, forgotten, now, progression.modifiers, runs),
          from: { day: dayKeyOf(idea.createdAt), note: isNote.has(idea.id) },
        };
      }),
    };
  } catch (err) {
    console.error("loadBacks failed:", err);
    return { ok: false };
  }
}

export type ReviewCardReply =
  | { ok: true; value: SubmitReviewResult }
  /** `passed` comes with "recorded": what the row saved for this key was, a pass or a miss (absent when it can't be told). */
  | { ok: false; code: "recorded" | "not-due" | "gone" | "unavailable"; passed?: boolean };

const KEY = /^[A-Za-z0-9:_-]{4,64}$/;

/**
 * One answer from the web runner, checked or self-rated, that may be sent again until a reply comes back: its key
 * changes the card once, ever, and a card that isn't due is left alone. A self-rating's key starts "self:", so its ledger
 * row reads "review:self:<uuid>" and the share of rated answers can be read later. Never throws.
 */
export async function reviewCard(input: { ideaId: string; answerKey: string; combo?: number; at?: number; userAnswer?: ReviewAnswer; self?: "got" | "not-yet" }): Promise<ReviewCardReply> {
  const self = input.self === "got" || input.self === "not-yet" ? input.self : undefined;
  const answerKey = self ? `self:${input.answerKey}` : input.answerKey;
  if (typeof input.answerKey !== "string" || !KEY.test(answerKey)) return { ok: false, code: "gone" };
  const savedReply = async (): Promise<ReviewCardReply | null> => {
    const row = await recordedAnswer(answerKey);
    return row && { ok: false, code: "recorded", ...row };
  };
  try {
    const value = await submitReview({ ideaId: input.ideaId, userAnswer: input.userAnswer ?? "", combo: input.combo, answerKey, guardDue: true, ...(input.at === undefined ? {} : { at: input.at }), ...(self ? { self } : {}) });
    // A miss sent twice at once can come back as the day's retry, or a pass as not due: the first one's row is in by then.
    if (value.outcome.outcome === "retry") return (await savedReply()) ?? { ok: true, value };
    return { ok: true, value };
  } catch (err) {
    if (err instanceof NotDueError) return (await savedReply()) ?? { ok: false, code: "not-due" };
    const code = (err as { code?: unknown } | null)?.code;
    if (code === "P2025") return { ok: false, code: "gone" };
    const repeat = code === "P2002" ? await savedReply() : null;
    if (repeat) return repeat;
    if (!isDbUnavailable(err)) console.error("reviewCard failed:", err);
    return { ok: false, code: "unavailable" };
  }
}

/** The row this answer's key already saved, as a pass or a miss; null when there is none, or it can't be read (the answer is then kept and sent again). */
async function recordedAnswer(answerKey: string): Promise<{ passed?: boolean } | null> {
  const userId = getCurrentUserId();
  return prisma.activityEvent
    .findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: reviewDedupeKey(answerKey) } }, select: { detail: true } })
    .then((row) => {
      if (!row) return null;
      const outcome = /^(advanced|strike|degraded|shielded|retry)\b/.exec(row.detail ?? "")?.[1];
      return outcome ? { passed: outcome === "advanced" } : {};
    })
    .catch(() => null);
}
