/**
 * The review runner's pure half: what the combo label says, what the chain
 * shows, the queue order, the session tally, the recap's receipt and rows.
 * No React, no DOM, no clock, no Math.random — the runner, the /dev/style
 * fixtures and scripts/review-check.ts all run this same code.
 *
 * Relative imports on purpose: the checks run it under tsx.
 */
import type { QuestionType } from "@prisma/client";
import type { SubmitReviewResult } from "../../app/actions/review";
import type { CelebrationEvent } from "../../lib/celebration-types";
import { addDays, daysBetween, type DayKey } from "../../lib/life-day";
import { seededRandom } from "../../lib/motion";
import { comboIsCapped, comboMultiplier, COMBO_CAP } from "../../lib/xp";
import { dropText, strikeText, type SessionCardFact } from "../../lib/review-facts";
import type { FirstTry } from "../../lib/recall-score";
import { medalOf } from "../../lib/days";
import { cardRoomOf, cardXpOf, levelOf } from "../../lib/level";
import type { DaysView, LevelView } from "../../lib/reward-types";

/** One card in the run: the Idea's question side only. The answer never reaches the browser before grading. */
export interface RunCard {
  id: string;
  level: number;
  questionType: QuestionType;
  /** The stored question payload (JSON for MULTI, LIST, ORDER …). */
  question: string;
  /** displayQuestion(): a readable preview. */
  preview: string;
  /** Its label, 2 to 4 words (idea-label.ts cueOf). Null when it would give the answer away, absent where none was read. */
  label?: string | null;
  /** A MULTI card's retrieval question (Idea.atomicPrompt), when it has one. */
  prompt: string | null;
  domainName: string;
  /** Its topic's name holds the answer, so it isn't shown before it (idea-label.ts labelLeaks). */
  topicLeaks?: boolean;
  /** The card's Domain (roadmap ruling N14: the hub's focus reviews one topic's cards). Absent in fixtures made before it. */
  domainId?: string;
  /** Revision 5, lane 9 (contracts ruling 67): the Domain carries the Gemini mark (geminiNamedOf); absent or false: none. */
  domainGeminiNamed?: boolean;
  fieldName: string;
  /** Life day it was last reviewed (from the ledger), or null. */
  lastSeenDay: string | null;
  overdue: boolean;
  /** Life days past its due day (0 on the day), for the session's order. */
  overdueDays?: number;
  /** Missed earlier today and asked again: a return in this session, or a card an earlier session left. */
  retry?: boolean;
}

/** What a card asks: a multiple choice its prompt, anything else its preview. */
const askedBy = (card: Pick<RunCard, "questionType" | "prompt" | "preview">) => (card.questionType === "MULTI" && card.prompt ? card.prompt : card.preview);

/** How the recap names a card: by its label, else by its question. */
export function cardTitle(card: Pick<RunCard, "questionType" | "prompt" | "preview" | "label">): string {
  return card.label || askedBy(card);
}

/** A recap row's name, with the question for its quiet line when the name is a label. */
const namedRow = (card: RunCard): { title: string; ask?: string } => (card.label ? { title: card.label, ask: askedBy(card) } : { title: askedBy(card) });

// ── The combo ─────────────────────────────────────────────────────────────

export interface ComboView {
  /** The figure after "Combo". */
  count: number;
  /** The multiplier the label prints: xp.ts comboMultiplier, the one the payout uses. */
  multiplier: number;
  /** "×1.15" */
  text: string;
  /** "on this card" before answering, "next card" after, "capped" at the ceiling. */
  when: "on this card" | "next card" | "capped";
  /** Diamonds in the chain: the modified ceiling, at most 20 (0 when the combo pays nothing extra). */
  chain: number;
  /** Diamonds lit. */
  lit: number;
}

export const CHAIN_MAX = 20;

/**
 * The combo label. Before an answer it is what THIS card pays if correct
 * (the count so far → comboMultiplier); after an answer it is what the NEXT
 * card pays. `cap` is the modified ceiling, so a MOMENTUM boon or a
 * FATIGUED debuff moves the label exactly as it moves the payout.
 */
export function comboView(count: number, cap: number = COMBO_CAP, phase: "ask" | "answered" = "ask"): ComboView {
  const c = Math.max(0, Math.floor(count));
  const multiplier = comboMultiplier(c, cap);
  const chain = Math.max(0, Math.min(CHAIN_MAX, Math.floor(cap)));
  return {
    count: c,
    multiplier,
    text: `×${multiplier.toFixed(2)}`,
    when: comboIsCapped(c, cap) ? "capped" : phase === "ask" ? "on this card" : "next card",
    chain,
    lit: Math.min(c, chain),
  };
}

// ── The queue ─────────────────────────────────────────────────────────────

/**
 * A deterministic shuffle: the same seed (the life day and the scope) gives
 * the same order on the server render and in the browser, so a reload of
 * ?view=run hydrates without a mismatch. Order is not a reward, but nothing
 * in the runner reaches for Math.random either.
 */
export function seededOrder<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const rand = seededRandom(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A session is the quest's size (review-facts REVIEW_QUEST_CARDS). */
export const SESSION_CARDS = 15;
/** Of a session's cards, at most this many are level-1 cards while older ones wait. */
const SESSION_NEW = 3;

/**
 * The order a review runs in, web and phone: batches of `size`, each up to size-3 of the highest levels (then the
 * longest overdue) and up to 3 level-1 cards, either filled from the other when short; each batch shuffled by the seed.
 */
export function sessionOrder<T extends { id: string; level: number; overdueDays?: number }>(cards: readonly T[], seed: string, size: number = SESSION_CARDS): T[] {
  const n = Math.max(1, Math.floor(size));
  const late = (c: T) => c.overdueDays ?? 0;
  const byId = (a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const old = cards.filter((c) => c.level > 1).sort((a, b) => b.level - a.level || late(b) - late(a) || byId(a, b));
  const fresh = cards.filter((c) => c.level <= 1).sort((a, b) => late(b) - late(a) || byId(a, b));
  const out: T[] = [];
  for (let k = 0; old.length + fresh.length > 0; k++) {
    const wantFresh = Math.min(SESSION_NEW, n);
    const batch = old.splice(0, n - Math.min(wantFresh, fresh.length));
    batch.push(...fresh.splice(0, n - batch.length));
    out.push(...seededOrder(batch, `${seed}:${k}`));
  }
  return out;
}

/** The label above the hub's Start: this session's cards, and how many more wait behind it. */
export function readyOf(due: number): { ready: number; later: number } {
  const ready = Math.min(SESSION_CARDS, Math.max(0, due));
  return { ready, later: Math.max(0, due - ready) };
}

/** A multiple choice's options as the web shows them: shuffled by the card and the life day, so a place is never learnt. */
export function optionsShown(options: readonly string[], cardId: string, day: DayKey): string[] {
  return seededOrder(options, `${cardId}:${day}`);
}

// ── A session ─────────────────────────────────────────────────────────────

/** One answer as the runner counts it, at once: a rating (before its reply) or a checked answer. One per position asked. */
export interface Mark {
  cardId: string;
  correct: boolean;
  /** The answer's key on the ledger (its rating or its checked answer). */
  key: string;
  /** The card was asked as a retry, so today's counts already hold it. */
  retry?: boolean;
  /** It had been saved before, so which way it went is not known here: it counts as answered, not as recalled. */
  unsure?: boolean;
  /** Always with `unsure`: the server changed nothing for it, because the card is no longer due or its idea is gone. */
  void?: "not-due" | "gone";
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14 December": a note's day, with its year once that isn't this one. */
export function plainDay(day: DayKey, today: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  return `${d} ${month}${y === Number(today.slice(0, 4)) ? "" : ` ${y}`}`;
}

/** The line under "Got it": the day the card's own schedule gives, else about how long, else nothing. */
export function gotLineOf(day: DayKey | null, about: number | null, today: DayKey): string | null {
  if (day) {
    const n = daysBetween(today, day);
    if (n <= 0) return "Back today";
    if (n === 1) return "Back tomorrow";
    const [y, m, d] = day.split("-").map(Number);
    if (n > 330) return `Back ${d} ${MONTHS[m - 1]} ${y}`;
    return `Back ${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
  }
  if (about == null) return null;
  if (about <= 1) return "Back tomorrow";
  return about < 14 ? `In about ${about} days` : `In about ${Math.round(about / 7)} weeks`;
}

/** The soonest cards that aren't due yet, as the page read them: how many days away, and how many land then. */
export interface NextDue {
  days: number;
  count: number;
}

/**
 * The hub's and the recap's "Next: 7 tomorrow", with the cards answered since the page was loaded. `page` leaves out the
 * cards still to retry; `retries` are those (due tomorrow, their first miss set that) and `due` the page's due cards.
 * Null when nothing is scheduled, or when a card's day isn't known yet: then no figure is given rather than a wrong one.
 */
export function nextDueOf(p: {
  page: NextDue | null;
  retries: readonly { id: string }[];
  due: readonly { id: string }[];
  answered: (id: string) => boolean;
  returns: ReadonlyMap<string, DayKey | null>;
  today: DayKey;
}): { label: string; count: number } | null {
  const tomorrow = addDays(p.today, 1);
  const back = [
    ...p.retries.map((c) => (p.returns.has(c.id) ? (p.returns.get(c.id) ?? null) : tomorrow)),
    ...p.due.filter((c) => p.answered(c.id)).map((c) => p.returns.get(c.id) ?? null),
  ];
  const known = back.filter((d) => d !== null);
  if (known.length < back.length) return null;
  const all: NextDue[] = [...known.map((d) => ({ days: Math.max(1, daysBetween(p.today, d)), count: 1 })), ...(p.page ? [p.page] : [])];
  if (all.length === 0) return null;
  const days = Math.min(...all.map((n) => n.days));
  return { label: days === 1 ? "tomorrow" : `in ${days} days`, count: all.reduce((n, x) => n + (x.days === days ? x.count : 0), 0) };
}

/** What resolveBossAttempt (lib/bosses.ts) answers once an encounter has its verdict: it is on cooldown, or resolved. */
export const VERDICT_KEPT: readonly string[] = ["This boss is still on cooldown.", "This encounter has already been resolved."];

/** The line for a verdict that was refused. Sent again after a lost reply, one of VERDICT_KEPT means the first one landed. */
export function verdictNoteOf(error: string, again: boolean): string {
  return again && VERDICT_KEPT.includes(error) ? "The verdict was already saved. Go back to Review to see it." : error;
}

/** The line under "Not yet". */
export function notYetLineOf(back: Comeback): string {
  return back === "again" ? "Again at the end" : back === "later" ? "Retry at the end" : "Back tomorrow";
}

/** What the queue and the progress read of an answer: a CardResult, or a mark. */
export interface Answered {
  card: { id: string };
  result: { correct: boolean };
}

/** Marks in the shape the queue rules read. */
export function answeredOf(marks: readonly Mark[]): Answered[] {
  return marks.map((m) => ({ card: { id: m.cardId }, result: { correct: m.correct } }));
}

export interface CardResult {
  card: RunCard;
  result: SubmitReviewResult;
  /** What the player answered, readable ("Mean", "a, b, c"). */
  answer: string;
}

export interface Tally {
  /** Answers given (a card asked again counts again). */
  answered: number;
  /** Right answers (a relearn counts). */
  correct: number;
  /** Distinct cards answered for the first time today (a retry's card was counted when it was missed). */
  cards: number;
  /** Of them, right the first time. */
  firstTry: number;
  /** Cards missed, then right on a retry this session (relearned: level held, back soon). */
  relearned: number;
  /** Cards still not right at the end of the session. */
  notYet: number;
  /** What this session moved the review points by: paid, given back, less taken (the exact sum). Never summed with life XP. */
  pts: number;
  /** Mastery points minted this session. */
  mp: number;
  /** The longest run reached this session. */
  bestCombo: number;
}

/** What an answer moved the points by: what it paid, what came back with its levels, less what a lost level took. */
export function netPointsOf(o: SubmitReviewResult["outcome"]): number {
  if (o.outcome === "advanced") return o.pointsAwarded + o.pointsRefunded;
  return o.outcome === "degraded" ? -o.pointsTaken : 0;
}

/** Each card's first and last answer, counted: a retry is never a first try. */
function countsOf(answers: readonly { id: string; correct: boolean; retry?: boolean }[]): Pick<Tally, "answered" | "correct" | "cards" | "firstTry" | "relearned" | "notYet"> {
  const first = new Map<string, "right" | "missed" | "retry">();
  const last = new Map<string, boolean>();
  for (const a of answers) {
    if (!first.has(a.id)) first.set(a.id, a.retry ? "retry" : a.correct ? "right" : "missed");
    last.set(a.id, a.correct);
  }
  const ids = [...first.keys()];
  return {
    answered: answers.length,
    correct: answers.filter((a) => a.correct).length,
    cards: ids.filter((id) => first.get(id) !== "retry").length,
    firstTry: ids.filter((id) => first.get(id) === "right").length,
    relearned: ids.filter((id) => first.get(id) !== "right" && last.get(id)).length,
    notYet: ids.filter((id) => !last.get(id)).length,
  };
}

export function tallyOf(results: readonly CardResult[]): Tally {
  return {
    ...countsOf(results.map((r) => ({ id: r.card.id, correct: r.result.correct, retry: r.card.retry }))),
    pts: results.reduce((n, r) => n + netPointsOf(r.result.outcome), 0),
    mp: results.reduce((n, r) => n + (r.result.outcome.outcome === "advanced" ? r.result.outcome.masteryMinted : 0), 0),
    bestCombo: results.reduce((n, r) => Math.max(n, r.result.combo.next), 0),
  };
}

// ── Asking again (docs/second-brain/review-rework-2026-12-28.md section 4) ─────

/**
 * How many times a missed card comes back in a session: after each of its first SESSION_RETURNS_MAX misses it is asked
 * again; the miss after the last return is "back tomorrow". So a card is asked at most four times.
 * Only the first miss of a life day counts (srs.ts: a lapse); a retry changes nothing, a right retry relearns it.
 * Encounters (boss runs) ask each card once and never re-queue: their verdict counts each card one answer.
 */
export const SESSION_RETURNS_MAX = 3;

/** Other cards between a miss and its retry, so the answer just read isn't what is recalled. */
export const RETRY_GAP = 4;

/** What a session still has to ask. */
export interface RunLine {
  /** Every position, asked and to come. */
  queue: readonly RunCard[];
  /** Due cards of the same scope behind the session: they space a retry when the queue runs short. */
  spares: readonly RunCard[];
  /** Missed cards that found no gap: never asked by themselves. The end screen offers them. */
  waiting: readonly RunCard[];
}

/** A session's line: its cards, then the retries an earlier session left. Alone, they are what was asked for. */
export function lineOf(due: readonly RunCard[], retries: readonly RunCard[], size: number = SESSION_CARDS): RunLine {
  const main = due.slice(0, size);
  const fits = main.length === 0 || main.length >= RETRY_GAP;
  return { queue: fits ? [...main, ...retries] : main, spares: due.slice(size), waiting: fits ? [] : retries };
}

/**
 * A line with one of its cards asked first: the one just fixed, on the way back from its editor (fix-card.ts). A card
 * the line doesn't hold (answered already, or no longer due) changes nothing.
 */
export function leadWith(line: RunLine, id: string | null): RunLine {
  const card = id === null ? undefined : [...line.queue, ...line.spares, ...line.waiting].find((c) => c.id === id);
  if (!card) return line;
  const rest = withoutCards(line, 0, (c) => c.id === id);
  return { ...rest, queue: [card, ...rest.queue] };
}

/** This session's misses on one card so far. */
export function missesOf(results: readonly Answered[], cardId: string): number {
  return results.reduce((n, r) => n + (r.card.id === cardId && !r.result.correct ? 1 : 0), 0);
}

/** Whether a card just missed (its miss already in `results`) has another try left. */
export function returnsAfterMiss(results: readonly Answered[], cardId: string, boss: boolean): boolean {
  return !boss && missesOf(results, cardId) <= SESSION_RETURNS_MAX;
}

/** Where a missed card goes: again in this session, later by choice (no gap left for it), or tomorrow. */
export type Comeback = "again" | "later" | "tomorrow";

/** Where the card on screen goes if it is missed now (`marks` don't hold that miss yet). */
export function comebackOf(line: RunLine, marks: readonly Mark[], cardId: string, boss = false): Comeback {
  if (boss || missesOf(answeredOf(marks), cardId) >= SESSION_RETURNS_MAX) return "tomorrow";
  const spares = line.queue[marks.length]?.retry ? 0 : line.spares.length;
  return line.queue.length - marks.length - 1 + spares >= RETRY_GAP ? "again" : "later";
}

/** Where the card at `index`, just missed, went. */
export function wentTo(line: RunLine, index: number, cardId: string): Comeback {
  if (line.queue.slice(index + 1).some((c) => c.id === cardId)) return "again";
  return line.waiting.some((c) => c.id === cardId) ? "later" : "tomorrow";
}

/**
 * The line after an answer (`marks` already hold it, one per position asked). A miss with a try left goes to the end,
 * behind at least RETRY_GAP other cards, spares filling what is missing (for a first miss only, so a hard card can't keep
 * lengthening the session); without enough of them it waits. `level` is
 * where the server left it (a lost level lowers it). To take an answer back, the caller keeps the line from before it.
 */
export function lineAfter(line: RunLine, marks: readonly Mark[], card: RunCard, p: { correct: boolean; level?: number; boss?: boolean }): RunLine {
  const { queue, spares, waiting } = line;
  if (p.correct || !returnsAfterMiss(answeredOf(marks), card.id, p.boss ?? false)) return { queue, spares, waiting };
  const back: RunCard = { ...card, level: p.level ?? card.level, retry: true };
  const need = Math.max(0, RETRY_GAP - (queue.length - marks.length));
  if (need > (card.retry ? 0 : spares.length)) return { queue, spares, waiting: [...waiting, back] };
  return { queue: [...queue, ...spares.slice(0, need), back], spares: spares.slice(need), waiting };
}

/** The mark an answer leaves. */
export function markOf(card: RunCard, correct: boolean, key: string): Mark {
  return { cardId: card.id, correct, key, ...(card.retry ? { retry: true } : {}) };
}

/**
 * An answer the server had already saved, by a reply that never came back: `passed` is how it was saved, undefined when
 * that isn't known. A saved miss comes back like any other (never in an encounter).
 */
export function afterRecorded(line: RunLine, marks: readonly Mark[], card: RunCard, key: string, passed: boolean | undefined, boss: boolean): RunLine & { marks: Mark[] } {
  const next: Mark[] = [...marks, { ...markOf(card, passed ?? true, key), ...(passed === undefined ? { unsure: true } : {}) }];
  return { ...lineAfter(line, next, card, { correct: passed ?? true, boss }), marks: next };
}

/** A mark whose answer the server refused: the card was asked, and nothing about it changed. */
export function voidMark(mark: Mark, why: "not-due" | "gone"): Mark {
  return { ...mark, unsure: true, void: why };
}

/** A line without some of the cards from position `from` on; what is before it has been asked, or is on screen. */
export function withoutCards(line: RunLine, from: number, out: (card: RunCard) => boolean): RunLine {
  const stay = (c: RunCard) => !out(c);
  return { queue: line.queue.filter((c, i) => i < from || stay(c)), spares: line.spares.filter(stay), waiting: line.waiting.filter(stay) };
}

/** The missed cards a run leaves behind, to be retried today: those waiting, and the returns it hasn't asked. */
export function leftToRetry(run: RunLine & { marks: readonly Mark[] }, boss = false): RunCard[] {
  if (!boss) return [...run.queue.slice(run.marks.length).filter((c) => c.retry), ...run.waiting];
  const missed = new Set(run.marks.filter((m) => !m.correct).map((m) => m.cardId));
  return run.queue.filter((c) => missed.has(c.id)).map((c) => ({ ...c, retry: true }));
}

/** An encounter's verdict reads the marks, so an answer whose reply was lost still counts; one not known counts as asked, not as right. */
export function encounterTallyOf(marks: readonly Mark[]): { answered: number; correct: number } {
  return { answered: marks.length, correct: marks.filter((m) => m.correct && !m.unsure).length };
}

export interface RunProgress {
  /** "Card 7 of 12 · 2 to retry", or "Retry 1 of 2" while asking again. */
  label: string;
  /** Distinct cards in the run. */
  cards: number;
  /** Returns still ahead of the current card. */
  toRetry: number;
  /** The current card is a return. */
  retrying: boolean;
}

/**
 * The runner's counter, honest about returns: "Card k of N" counts distinct cards, "· r to retry" the returns still
 * ahead; on a return it reads "Retry j of R" (R counts every return queued so far).
 */
export function progressOf(queue: readonly Pick<RunCard, "id" | "retry">[], index: number): RunProgress {
  const i = Math.max(0, Math.min(index, queue.length - 1));
  const returns = queue.flatMap((c, k) => (c.retry ? [k] : []));
  const asked = (cards: readonly Pick<RunCard, "id" | "retry">[]) => new Set(cards.flatMap((c) => (c.retry ? [] : [c.id]))).size;
  const cards = asked(queue);
  const toRetry = returns.filter((k) => k > i).length;
  if (returns.includes(i)) return { label: `Retry ${returns.indexOf(i) + 1} of ${returns.length}`, cards, toRetry, retrying: true };
  return { label: `Card ${asked(queue.slice(0, i + 1))} of ${cards}${toRetry > 0 ? ` · ${toRetry} to retry` : ""}`, cards, toRetry, retrying: false };
}

/** The result panel's line on a miss (never "wrong" or "fail"): when the card comes back. */
export function missLineOf(p: { back: Comeback; boss: boolean }): string {
  if (p.back === "again") return "The answer is below — it comes back at the end of this session.";
  if (p.back === "later") return "The answer is below — you can retry it at the end, or it comes back tomorrow.";
  if (p.boss) return "The answer is below. An encounter asks each card once, so it comes back tomorrow.";
  return "The answer is below — back tomorrow.";
}

export type SegmentMark = "on" | "miss" | "cur" | "off";

/** The progress strip: answered cards on (hatched when missed), the current one outlined. */
export function segmentsOf(results: readonly Pick<Answered, "result">[], length: number, index: number): SegmentMark[] {
  return Array.from({ length }, (_, i) => {
    if (i < results.length) return results[i].result.correct ? "on" : "miss";
    return i === index ? "cur" : "off";
  });
}

/** "need 7 of 9 · 3 so far", and the bar: it drops only on a correct answer. */
export function bossView(hits: number, need: number, total: number): { text: string; remaining: number } {
  const h = Math.max(0, hits);
  return {
    text: `need ${need} of ${total} · ${h} so far`,
    remaining: need > 0 ? Math.max(0, 1 - h / need) : 0,
  };
}

// ── The quest in the runner ───────────────────────────────────────────────

export interface QuestView {
  done: number;
  target: number;
  cleared: boolean;
}

/** The cards a session added to today's counts: distinct, and never a retry's. */
export function newCardsOf(marks: readonly Pick<Mark, "cardId" | "retry">[]): number {
  return new Set(marks.flatMap((m) => (m.retry ? [] : [m.cardId]))).size;
}

/**
 * The quest after this session's answers, in distinct cards (recall-score.ts). The server's figure (the last result)
 * wins when it has one; before that, the hub's figure plus the cards answered here.
 */
export function questNow(start: { done: number; target: number }, results: readonly CardResult[]): QuestView {
  const last = results[results.length - 1]?.result.quest;
  const done = last ? last.done : start.done;
  const target = last?.target ?? start.target;
  return { done, target, cleared: target > 0 && done >= target };
}

/** The quest while ratings are still on their way: never behind the cards answered here. */
export function questShown(start: { done: number; target: number }, results: readonly CardResult[], marks: readonly Mark[]): QuestView {
  const q = questNow(start, results);
  const done = Math.max(q.done, start.done + newCardsOf(marks));
  return { ...q, done, cleared: q.target > 0 && done >= q.target };
}

/**
 * Whether this session cleared the quest. Beside an answer that changed nothing, the page's own start was behind (those
 * cards were done elsewhere), so only the server's count after each answer can tell.
 */
export function clearedHere(before: QuestView, after: QuestView, results: readonly CardResult[], marks: readonly Mark[]): boolean {
  if (!after.cleared || before.cleared) return false;
  if (!marks.some((m) => m.void)) return true;
  const first = results[0]?.result.quest.done;
  return first !== undefined && first <= after.target && questNow(before, results).cleared;
}

// ── The recap ─────────────────────────────────────────────────────────────

/** The session's tally with its recall counts read from the marks, so an answer still saving is counted too. */
export function sessionTallyOf(results: readonly CardResult[], marks: readonly Mark[]): Tally {
  return { ...tallyOf(results), ...countsOf(marks.filter((m) => !m.unsure).map((m) => ({ id: m.cardId, correct: m.correct, retry: m.retry }))) };
}

/** This session's part of the day's score: its first tries. */
export function sessionFirstTry(marks: readonly Mark[]): FirstTry {
  const t = sessionTallyOf([], marks);
  return { right: t.firstTry, cards: t.cards };
}

/** Answers saved by a reply that was lost: their points and levels are on the ledger and in no result here. */
export function unshownOf(marks: readonly Mark[], results: readonly CardResult[], waiting: number): number {
  return Math.max(0, marks.filter((m) => !m.void).length - results.length - waiting);
}

/** What the recap says of the answers that changed nothing; null when there are none. */
export function voidLineOf(marks: readonly Pick<Mark, "void">[]): string | null {
  const n = (why: Mark["void"]) => marks.filter((m) => m.void === why).length;
  const say = (k: number, one: string, many: string) => (k > 0 ? `${k} answer${k === 1 ? "" : "s"} changed nothing: ${k === 1 ? one : many}.` : null);
  const due = say(n("not-due"), "that card is no longer due", "those cards are no longer due");
  const gone = say(n("gone"), "that idea was deleted", "those ideas were deleted");
  return [due && `${due} You may have reviewed ${n("not-due") === 1 ? "it" : "them"} on another device.`, gone].filter(Boolean).join(" ") || null;
}

/** "12 of 15 recalled", or "2 of 2 relearned" for a session of retries. With no answer known, no figure. */
export function headlineOf(t: Pick<Tally, "cards" | "firstTry" | "relearned" | "notYet">): string {
  if (t.cards + t.relearned + t.notYet === 0) return "Session done";
  return t.cards === 0 && t.relearned + t.notYet > 0 ? `${t.relearned} of ${t.relearned + t.notYet} relearned` : `${t.cards} ${t.cards === 1 ? "card" : "cards"}. ${t.firstTry} right.`;
}

/** Levels the nightly job had taken that right answers gave back this session (srs.ts restored). */
export function levelsRestoredOf(results: readonly CardResult[]): number {
  return results.reduce((n, r) => n + (r.result.outcome.outcome === "advanced" ? (r.result.outcome.restored ?? 0) : 0), 0);
}

export interface ReceiptRow {
  id: string;
  title: string;
  correct: boolean;
  base: number | null;
  combo: number | null;
  yield: number | null;
  /** The share of the price it earned: under 1 while a missed card is relearned or its spacing grows back. */
  share: number;
  masteryBonus: number;
  /** Points that came back with the levels it gave back, or went with the level it lost. */
  refunded: number;
  taken: number;
  /** What it moved the points by. */
  net: number;
}

export interface SessionReceipt {
  rows: ReceiptRow[];
  /** The exact net of the rows. */
  total: number;
  /** One yield multiplier for every paid card (printed once, in the footer), or null when it varied. */
  yieldAll: number | null;
  /** True when the rows, rounded to 0.1, do not add up to the rounded total (the note says so). */
  rounding: boolean;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

export function receiptOf(results: readonly CardResult[]): SessionReceipt {
  const rows: ReceiptRow[] = results.map((r, i) => {
    const o = r.result.outcome;
    const adv = o.outcome === "advanced" ? o : null;
    return {
      id: `${r.card.id}:${i}`,
      title: cardTitle(r.card),
      correct: r.result.correct,
      base: adv ? adv.payout.base : null,
      combo: adv ? adv.payout.comboMultiplier : null,
      yield: adv ? adv.payout.yieldMultiplier : null,
      share: adv ? adv.payout.share : 1,
      masteryBonus: adv ? adv.payout.masteryBonus : 0,
      refunded: adv ? adv.pointsRefunded : 0,
      taken: o.outcome === "degraded" ? o.pointsTaken : 0,
      net: netPointsOf(o),
    };
  });
  const total = rows.reduce((s, r) => s + r.net, 0);
  const yields = [...new Set(rows.filter((r) => r.yield != null).map((r) => Number((r.yield as number).toFixed(4))))];
  const rounding = round1(rows.reduce((s, r) => s + round1(r.net), 0)) !== round1(total);
  return { rows, total, yieldAll: yields.length === 1 ? yields[0] : null, rounding };
}

/** The per-card facts the recap's "True facts" read (review-facts.ts sessionFactsOf). */
export function sessionCardFacts(results: readonly CardResult[]): SessionCardFact[] {
  return results.map((r) => {
    const o = r.result.outcome;
    return {
      title: cardTitle(r.card),
      correct: r.result.correct,
      fact: r.result.trueFact,
      levelAfter: o.outcome === "advanced" ? o.newLevel : o.outcome === "degraded" ? o.newLevel : r.card.level,
      nextDueDay: r.result.nextDueDay,
      mastered: o.outcome === "advanced" && o.mastered,
    };
  });
}

/** Each card's answers this session, in order (first ask, then its returns). */
function byCard(results: readonly CardResult[]): Map<string, CardResult[]> {
  const out = new Map<string, CardResult[]>();
  for (const r of results) (out.get(r.card.id) ?? out.set(r.card.id, []).get(r.card.id)!).push(r);
  return out;
}

/** Cards still not right at the end of the session: they come back tomorrow (with what the day's first miss did). */
export function backTomorrowOf(results: readonly CardResult[]): { id: string; title: string; ask?: string; line: string }[] {
  const out: { id: string; title: string; ask?: string; line: string }[] = [];
  for (const [id, rs] of byCard(results)) {
    if (rs[rs.length - 1].result.correct || !rs.some((r) => !r.result.correct)) continue;
    // The day's lapse is the answer that changed something; a retry changed nothing.
    const o = (rs.find((r) => !r.result.correct && r.result.outcome.outcome !== "retry") ?? rs[0]).result.outcome;
    const line =
      o.outcome === "strike"
        ? `${strikeText(o.failedAttempts, o.strikeLimit, rs[0].card.level)}.`
        : o.outcome === "degraded"
          ? `${dropText(o.previousLevel, o.newLevel)}.`
          : o.outcome === "shielded"
            ? `${o.skillName} held level ${o.level}.`
            : "Back tomorrow.";
    out.push({ id, ...namedRow(rs[0].card), line });
  }
  return out;
}

/**
 * The recap's line under its headline: "2 relearned · 1 back tomorrow" (cards missed, then right on a retry; cards
 * still not right at the end), or null when every card was right the first time. Never a count of "failures".
 */
export function recapLineOf(t: Pick<Tally, "relearned" | "notYet">): string | null {
  const parts = [t.relearned > 0 ? `${t.relearned} relearned` : null, t.notYet > 0 ? `${t.notYet} back tomorrow` : null].filter(Boolean);
  return parts.length > 0 ? `${parts.join(" · ")}.` : null;
}

/** Cards missed, then right on a retry this session: relearned (level held), with when each comes back. */
export function relearnedOf(results: readonly CardResult[]): { id: string; title: string; ask?: string; line: string }[] {
  const out: { id: string; title: string; ask?: string; line: string }[] = [];
  for (const [id, rs] of byCard(results)) {
    const end = rs[rs.length - 1];
    if ((rs[0].result.correct && !rs[0].card.retry) || !end.result.correct) continue;
    const o = end.result.outcome;
    const days = o.outcome === "advanced" ? o.intervalDays : 1;
    out.push({ id, ...namedRow(rs[0].card), line: `Level ${o.outcome === "advanced" ? o.newLevel : end.card.level} held · back ${days === 1 ? "tomorrow" : `in ${days} days`}` });
  }
  return out;
}

/** One idea's move this session. */
export interface IdeaMove {
  id: string;
  title: string;
  /** The question, when `title` is a label. */
  ask?: string;
  move: "up" | "held" | "down";
  /** "Level 6 to 7 · back Fri 8 Jan" */
  line: string;
}

/** Every idea answered (and saved), with its level before and after and the day it returns; those that moved first. */
export function ideaMovesOf(results: readonly CardResult[], today: DayKey): IdeaMove[] {
  const out: IdeaMove[] = [];
  for (const [id, rs] of byCard(results)) {
    const was = rs[0].result.outcome;
    const end = rs[rs.length - 1];
    const is = end.result.outcome;
    const from = was.outcome === "advanced" || was.outcome === "degraded" ? was.previousLevel : rs[0].card.level;
    const to = is.outcome === "advanced" || is.outcome === "degraded" ? is.newLevel : is.outcome === "strike" ? end.card.level : is.level;
    const level = to === from ? `Level ${to} held` : `Level ${from} to ${to}`;
    const back = gotLineOf(end.result.nextDueDay, null, today);
    out.push({ id, ...namedRow(rs[0].card), move: to > from ? "up" : to < from ? "down" : "held", line: back ? `${level} · ${back[0].toLowerCase()}${back.slice(1)}` : level });
  }
  const rank = { up: 0, down: 1, held: 2 };
  return out.sort((a, b) => rank[a.move] - rank[b.move]);
}

/** "12 ideas went up, 2 held, 1 went down", or null with nothing saved. */
export function movesLineOf(moves: readonly Pick<IdeaMove, "move">[]): string | null {
  const n = (m: IdeaMove["move"]) => moves.filter((x) => x.move === m).length;
  const parts = [
    { n: n("up"), text: "went up" },
    { n: n("held"), text: "held" },
    { n: n("down"), text: "went down" },
  ].filter((p) => p.n > 0);
  return parts.length > 0 ? parts.map((p, i) => `${p.n}${i === 0 ? ` idea${p.n === 1 ? "" : "s"}` : ""} ${p.text}`).join(", ") : null;
}

/** A domain level the server reported, as a recap row, unless one of L3's Seals already covers it. */
export interface LevelRow {
  key: string;
  label: string;
  detail: string;
  level: number;
}

export function levelRowsOf(results: readonly CardResult[], merged: readonly CelebrationEvent[]): LevelRow[] {
  const covered = (prefix: string) => merged.some((e) => (e.dedupeKey ?? "").startsWith(prefix));
  type Move = { name: string; from: number; to: number };
  const domains = new Map<string, Move>();
  const fields = new Map<string, Move>();
  const note = (map: Map<string, Move>, id: string, name: string, from: number, to: number) => {
    if (to <= from) return;
    map.set(id, { name, from: map.get(id)?.from ?? from, to });
  };
  for (const r of results) {
    const o = r.result.outcome;
    if (o.outcome !== "advanced") continue;
    note(domains, o.domain.id, o.domain.name, o.domain.level.before, o.domain.level.after);
    note(fields, o.field.id, o.field.name, o.field.level.before, o.field.level.after);
  }
  const rows: LevelRow[] = [];
  for (const [id, m] of domains) {
    if (covered(`domain:${id}:`)) continue;
    rows.push({ key: `domain:${id}`, label: `${m.name} reached level ${m.to}`, detail: `Topic · level ${m.from} → ${m.to}`, level: m.to });
  }
  for (const [id, m] of fields) {
    if (covered(`field:${id}:`)) continue;
    rows.push({ key: `field:${id}`, label: `${m.name} field reached level ${m.to}`, detail: `Field · level ${m.from} → ${m.to}`, level: m.to });
  }
  return rows;
}

/** The T2 events this card brought, for the in-panel Seal (L3's detectors; none until L3 lands). */
export function sealsOf(result: SubmitReviewResult | null): CelebrationEvent[] {
  return (result?.celebrations ?? []).filter((e) => e.tier === 2);
}

/**
 * Where an answer's (or a verdict's) event goes. T2 and T3 go to the queue (a
 * T2 merges into the open run, a T3 waits for it to close). T0 and T1 are
 * ignored: the run already plays its own in place — the runner chimes "Today
 * kept" from `streakSecured` and the recap chimes the quest and the fields —
 * so chiming the detector's copy too would play the same beat twice.
 */
export function celebrationRoute(ev: Pick<CelebrationEvent, "tier">): "enqueue" | "ignore" {
  return ev.tier >= 2 ? "enqueue" : "ignore";
}

/** The session had the day's first deed in it: the server's word, on the answer that was it. */
export function firstDeedIn(results: readonly CardResult[]): boolean {
  return results.some((r) => r.result.streakSecured || r.result.celebrations.some((e) => e.kind === "day-kept"));
}

/** The days with today's deed in them, before the page has it: the number Now and Today print, never a count of our own. */
export function daysWithToday(days: DaysView): DaysView {
  if (days.todayDone || !days.dots.some((d) => d.state === "open")) return days;
  const count = days.count + 1;
  return { ...days, total: days.total + 1, todayDone: true, count, medal: medalOf(count, days.need), dots: days.dots.map((d) => (d.state === "open" ? { ...d, state: "done" as const } : d)) };
}

/** The recap's "Day 12" and its week: only when this session was the day's first deed, and the days were read. */
export function dayAfterOf(results: readonly CardResult[], before: DaysView | null): DaysView | null {
  return before && !before.todayDone && firstDeedIn(results) ? daysWithToday(before) : null;
}

/** The one level as it stood before a session, and the XP the day has from everything but cards. */
export interface LevelBefore {
  view: LevelView;
  track: number;
}

/** What a session added to the level, and whether the day's most from cards was reached with it. */
export function sessionPayOf(results: readonly CardResult[], before: LevelBefore | null): { xp: number; full: boolean } | null {
  if (!before) return null;
  const earned = cardXpOf(results);
  const room = cardRoomOf(before.view, before.track);
  return { xp: Math.min(earned, room), full: earned > 0 && earned >= room - 1e-6 };
}

/** The level after a session, for the next one of the same page. */
export function levelAfter(before: LevelBefore | null, results: readonly CardResult[]): LevelBefore | null {
  const pay = sessionPayOf(results, before);
  if (!before || !pay || pay.xp <= 0) return before;
  return { ...before, view: levelOf(before.view.xp + pay.xp, (before.view.today ?? 0) + pay.xp) };
}

const f2 = (v: number) => v.toFixed(2);

/** "2.36 base × 1.15 combo × 1.20 yield + 25.00 mastery = 29.07": every factor that was paid, nothing else. */
export function formulaOf(p: { base: number; comboMultiplier: number; yieldMultiplier: number; share?: number; masteryBonus: number; total: number }): string {
  const parts = [`${f2(p.base)} base`, `× ${f2(p.comboMultiplier)} combo`];
  if (Math.abs(p.yieldMultiplier - 1) > 1e-9) parts.push(`× ${f2(p.yieldMultiplier)} yield`);
  if (p.share != null && p.share < 1) parts.push(`× ${f2(p.share)} after a miss`);
  if (p.masteryBonus > 0) parts.push(`+ ${f2(p.masteryBonus)} mastery`);
  return `${parts.join(" ")} = ${f2(p.total)}`;
}

/** Normalises for comparing a MULTI option with the returned answer (verifyMulti is exact equality). */
export function sameOption(a: string, b: string): boolean {
  return a === b;
}

/**
 * The line above "I was right" (ResultPanel), per format: what its checker can read wrong. A formula is checked by
 * value at sample points (formula-equivalence: any equal form already passes), so a miss is notation it can't read or
 * a different value; a number is read as a plain number (1/2 or 50% is not one); the worded formats compare words.
 */
export function overrideLineOf(questionType: string): string {
  if (questionType === "FORMULA") return "Same formula in a notation the checker can't read? It compares values, so you can count it as right.";
  if (questionType === "NUMERIC") return "Same number written another way, like 1/2 or 50%? The checker reads a plain number, so you can count it as right.";
  return "Same meaning in other words? The checker compares words, so you can count it as right.";
}

/**
 * What the player answered, readable beside "The answer" (idea-display displayAnswer): a cloze's blanks numbered and
 * spaced as that line numbers them ("[1] median  [2] long tail"), so each blank lines up with its own (a swapped pair
 * or a blank holding a comma reads as such before "I was right"); every other format as answerText.
 */
export function answerTextOf(questionType: string, answer: string | string[] | Record<string, string>): string {
  if (questionType === "CLOZE" && Array.isArray(answer)) return answer.map((blank, i) => `[${i + 1}] ${blank}`).join("  ");
  return answerText(answer);
}

/** A readable form of what the player answered. */
export function answerText(answer: string | string[] | Record<string, string>): string {
  if (typeof answer === "string") return answer;
  if (Array.isArray(answer)) return answer.join(", ");
  return Object.entries(answer)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}
