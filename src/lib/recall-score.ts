/**
 * The day's score, and what the review quest counts (pure; docs/second-brain/review-rework-2026-12-28.md section 3).
 *
 * Score: first-try recall. Per life day and card, the first REVIEW row decides, so no retry and no second look can
 * raise it. The schedule asks a card when recall is about 90%, so 30 days of it say whether the spacing fits.
 *
 * Quest: distinct cards, not answers, so missing one card three times is one card done. Every reader of the day's
 * reviews counts through this file (REVIEWS_SQL, or reviewsOn over rows). Review fatigue still counts answers.
 */
import { DESIGN_RETENTION } from "./forgetting";
import { addDays, type DayKey } from "./life-day";

// ── What the quest counts ─────────────────────────────────────────────────

/** From this life day the quest counts cards. Earlier days keep their count of answers: nothing already judged moves. */
export const QUEST_CARDS_FROM: DayKey = "2026-12-28";

/** The day's reviews over "ActivityEvent" REVIEW rows, as raw SQL (reviewsOn, for a grouped read). */
export const REVIEWS_SQL = `COUNT(DISTINCT CASE WHEN "day" < DATE '${QUEST_CARDS_FROM}' THEN "id" ELSE "sourceId" END)`;

/** The day's reviews from its REVIEW rows counted per card: distinct cards, or answers before QUEST_CARDS_FROM. */
export function reviewsOn(day: DayKey, perCard: readonly { sourceId: string | null; answers: number }[]): number {
  if (day < QUEST_CARDS_FROM) return perCard.reduce((n, r) => n + r.answers, 0);
  return new Set(perCard.flatMap((r) => (r.sourceId ? [r.sourceId] : []))).size;
}

// ── First-try recall ──────────────────────────────────────────────────────

/** A ledger row as the score reads it: REVIEW rows, and the ADJUST row "I was right" writes for a miss. */
export interface RecallRow {
  id: string;
  source: string;
  /** The card. */
  sourceId: string | null;
  day: DayKey;
  occurredAt: Date;
  detail: string | null;
  dedupeKey: string | null;
}

/** Cards right on their first answer, of the cards answered. */
export interface FirstTry {
  right: number;
  cards: number;
}

export interface RecallScore {
  today: FirstTry;
  /** The last RECALL_DAYS life days, today included. */
  month: FirstTry;
}

export const RECALL_DAYS = 30;
/** Fewer first answers than this say nothing about the spacing. */
export const RECALL_MIN = 30;
/** srs.ts undoMissCore's key: "review-override:<the miss's row id>". */
export const OVERRIDE_KEY = "review-override:";

/** Each life day's first tries. A miss later counted as right ("I was right") was the checker's, so it is right. */
export function firstTryOf(rows: readonly RecallRow[]): Map<DayKey, FirstTry> {
  const overridden = new Set(rows.flatMap((r) => (r.dedupeKey?.startsWith(OVERRIDE_KEY) ? [r.dedupeKey.slice(OVERRIDE_KEY.length)] : [])));
  const first = new Map<string, RecallRow>();
  for (const r of rows) {
    if (r.source !== "REVIEW" || !r.sourceId) continue;
    const key = `${r.day}:${r.sourceId}`;
    const had = first.get(key);
    if (!had || r.occurredAt.getTime() < had.occurredAt.getTime()) first.set(key, r);
  }
  const out = new Map<DayKey, FirstTry>();
  for (const r of first.values()) {
    const d = out.get(r.day) ?? { right: 0, cards: 0 };
    const right = (r.detail ?? "").startsWith("advanced") || overridden.has(r.id);
    out.set(r.day, { right: d.right + (right ? 1 : 0), cards: d.cards + 1 });
  }
  return out;
}

export function recallScoreOf(rows: readonly RecallRow[], today: DayKey): RecallScore {
  const days = firstTryOf(rows);
  const from = addDays(today, 1 - RECALL_DAYS);
  const month = { right: 0, cards: 0 };
  for (const [day, d] of days) {
    if (day < from || day > today) continue;
    month.right += d.right;
    month.cards += d.cards;
  }
  return { today: days.get(today) ?? { right: 0, cards: 0 }, month };
}

/** The score with a session's first answers added (a retry's card was counted when it was missed). */
export function recallAfter(start: RecallScore, session: FirstTry): RecallScore {
  const add = (a: FirstTry): FirstTry => ({ right: a.right + session.right, cards: a.cards + session.cards });
  return { today: add(start.today), month: add(start.month) };
}

/** "Recall today 13 of 15", or null before the day's first answer. */
export function recallTodayLine(s: RecallScore): string | null {
  return s.today.cards > 0 ? `Recall today ${s.today.right} of ${s.today.cards}` : null;
}

/** "Last 30 days 88%, aim 90%", or null while there are too few answers to say. */
export function recallMonthLine(s: RecallScore): string | null {
  if (s.month.cards < RECALL_MIN) return null;
  return `Last ${RECALL_DAYS} days ${Math.round((s.month.right / s.month.cards) * 100)}%, aim ${Math.round(DESIGN_RETENTION * 100)}%`;
}
