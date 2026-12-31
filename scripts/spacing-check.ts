/**
 * Spacing (2026-10-14): per-idea ease on the Ebbinghaus curve, one lapse a day, relearning, and the review session
 * that asks a missed card again at its end.
 *
 *   1. The curve (forgetting.ts): R(t) = e^(−t/S), S = I ÷ ln(1/0.9), I = baseline(level) × ease; the n-th level goes
 *      at I·(ln(0.9 − 0.075n)/ln 0.9 − 1) past due (the first at about 0.83·I).
 *   2. The interval (xp.ts): the ladder is the baseline, the idea's ease scales it (× [0.75, 1.25) at levels 5–8, as
 *      before); at ease 1 it is bit for bit the old ladder. The confirm and relearn intervals read the ease.
 *   3. Ease updates: a clean recall × 1.02 (more when late: × min(1.2, √(e/I))), the day's lapse × 0.85, held to
 *      [0.6, 1.8]; a relearn changes nothing. The gain is calibrated to the 90% target.
 *   4. One lapse a day (srs.ts missKindOf): the first miss of a life day is the lapse; a retry the same day changes
 *      nothing; two lapsed cycles in a row cost a level; a right retry relearns (level held, back soon).
 *   5. A card's life, simulated with srs.ts's own pure writes (passPlanOf, strikeDataOf, degradeDataOf, wardDataOf).
 *   6. "I was right" puts the card back exactly (the miss row's receipt: missStateOf → undoStateOf).
 *   7. The session (review-model.ts): a miss returns at the end up to 3 times (never in an encounter), the counter is
 *      honest about returns, the recap counts relearned cards, and no session sentence says wrong or fail.
 *   8. Wiring: srs.ts, the actions, the runner, the panel, the recap, the loaders and the library line.
 *   9. Pacing: the eased walk to mastery stays within 30% of the baseline ladder.
 *
 * Pure (fixtures and source pins; no database): `npx tsx scripts/spacing-check.ts`.
 */
import "./_no-model";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CLEAN_PAIR_FROM,
  EASE_CLEAN_GAIN,
  EASE_DEFAULT,
  EASE_ON_TIME_MAX,
  EASE_REBUILT,
  EASE_MAX,
  EASE_MIN,
  MASTERY_LEVEL,
  MAX_LEVEL,
  RELEARN_INTERVAL_SHARE,
  baseIntervalDays,
  clampEase,
  cleanRecallOnTime,
  easeAfterLapse,
  easeText,
  ideaIntervalDays,
  lapseStabilityDays,
  lateRatioOf,
  nextIntervalDays,
  heldIntervalDays,
  payShareOf,
  recallGain,
  riseBaseIntervalDays,
  riseEase,
  riseIntervalDays,
  riseLine,
  riseStep,
  type RiseKind,
} from "../src/lib/xp";
import { DESIGN_RETENTION, daysToForget, intervalOf, levelsForgotten, retrievability, stabilityOf } from "../src/lib/forgetting";
import {
  cleanStateBefore,
  degradeDataOf,
  missKindOf,
  missReceiptOf,
  missStateData,
  missStateOf,
  passPlanOf,
  strikeDataOf,
  undoStateOf,
  wardDataOf,
  type MissReceipt,
} from "../src/lib/srs";
import { dateColumn, dayStartOf, keyOfDateColumn, todayKey } from "../src/lib/life-day";
import { relearnedHeadline, trueFactOf, type FactInput, type MissOutcome } from "../src/lib/review-facts";
import {
  SESSION_RETURNS_MAX,
  backTomorrowOf,
  comebackOf,
  returnsAfterMiss,
  headlineOf,
  leftToRetry,
  lineAfter,
  lineOf,
  markOf,
  RETRY_GAP,
  missLineOf,
  progressOf,
  recapLineOf,
  relearnedOf,
  tallyOf,
  type CardResult,
  type Mark,
  type RunLine,
  type RunCard,
} from "../src/components/workspace/review-model";
import { outlookLines, spacingLine } from "../src/components/library/library-model";
import { reviewFixtures } from "../src/app/dev/style/review/fixtures";
import type { SubmitReviewResult } from "../src/app/actions/review";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? `  (${detail})` : ""}`);
  }
}
const ROOT = join(__dirname, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");
/** Source without comments, so a pin never matches prose. */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const DAY = 86_400_000;
const LEVELS = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1);
const EASES = [0.6, 0.72, 0.85, 1, 1.3, 1.62, 1.8];

/** Math.random pinned to `v` while `fn` runs (the 5–8 jitter), so a schedule reads a known draw. */
function withRandom<T>(v: number, fn: () => T): T {
  const r = Math.random;
  Math.random = () => v;
  try {
    return fn();
  } finally {
    Math.random = r;
  }
}

// ── 1. The Ebbinghaus curve ─────────────────────────────────────────────────
{
  check(
    "curve: R(t) = e^(−t/S) with S = I ÷ ln(1/0.9), I = baseline(level) × ease: 90% on the due day at every level and ease",
    LEVELS.every((L) => EASES.every((e) => near(intervalOf(L, e), baseIntervalDays(L) * e) && near(stabilityOf(L, e) * Math.log(1 / 0.9), intervalOf(L, e)) && near(retrievability(intervalOf(L, e), stabilityOf(L, e)), DESIGN_RETENTION)))
  );
  check("curve: R(2I) = 0.81, R(3I) = 0.729; e^(−t/S) exactly", near(retrievability(2 * intervalOf(7), stabilityOf(7)), 0.81) && near(retrievability(3 * intervalOf(7, 1.3), stabilityOf(7, 1.3)), 0.729) && near(retrievability(5, 10), Math.exp(-0.5)));
  const k = (n: number) => Math.log(0.9 - 0.075 * n) / Math.log(0.9) - 1;
  check(
    "curve: the first level goes about 0.83·I past due, the second 1.73·I, the third 2.73·I (never inside the grace)",
    near(k(1), 0.8258, 1e-4) && near(k(2), 1.7305, 1e-4) && near(k(3), 2.7305, 1e-4) && [9, 12, 15].every((L) => EASES.every((e) => near(daysToForget(L, 1, 0, e)!, Math.max(L - 1, k(1) * baseIntervalDays(L) * clampEase(e)), 1e-6)))
  );
  check("curve: a card's ease moves its forgetting with its spacing (L10: tighter forgets sooner, wider later)", daysToForget(10, 1, 0, 0.6)! < daysToForget(10, 1)! && daysToForget(10, 1)! < daysToForget(10, 1, 0, 1.8)! && levelsForgotten(10, 70, 0, 0.6) >= 1 && levelsForgotten(10, 70, 0, 1.8) === 0);
}

// ── 2. The interval: baseline × ease ────────────────────────────────────────
{
  check(
    "interval: round(baseline(level) × ease) at every level and ease (no jitter)",
    LEVELS.every((L) => EASES.every((e) => ideaIntervalDays(L, e, { jitter: false }) === Math.round(baseIntervalDays(L) * e)))
  );
  check("interval: the ease is held to [one day at the top level, 4] (anything not finite reads 1)", ideaIntervalDays(12, 5, { jitter: false }) === Math.round(160 * EASE_MAX) && ideaIntervalDays(12, 0, { jitter: false }) === 1 && clampEase(Number.NaN) === 1 && clampEase(null) === 1 && near(EASE_MIN * baseIntervalDays(MAX_LEVEL), 1) && EASE_MAX === 4);
  // Bit for bit the old ladder at ease 1: the same floats in the same order.
  const oldNext = (level: number, m: number, r: number) => {
    const c = Math.min(MAX_LEVEL, Math.max(1, level));
    const base = baseIntervalDays(c);
    return c >= 5 && c <= 8 ? Math.round(base * (0.75 + r * 0.5) * m) : Math.round(base * m);
  };
  let same = true;
  for (const r of [0, 0.123, 0.5, 0.999]) for (const m of [1, 1.25, 1.5]) for (const L of [0, ...LEVELS, 21]) if (withRandom(r, () => nextIntervalDays(L, m)) !== oldNext(L, m, r)) same = false;
  check("interval: at ease 1, nextIntervalDays is bit for bit the old ladder (every draw, INTERVAL_DILATION 1–1.5)", same);
  check(
    "interval: levels 5–8 keep their ±25% draw, around the eased interval; other levels never draw",
    [5, 6, 7, 8].every((L) => withRandom(0, () => ideaIntervalDays(L, 1.3)) === Math.round(baseIntervalDays(L) * 1.3 * 0.75) && withRandom(0.999999, () => ideaIntervalDays(L, 1.3)) <= Math.round(baseIntervalDays(L) * 1.3 * 1.25)) &&
      [1, 4, 9, 12, 20].every((L) => withRandom(0, () => ideaIntervalDays(L, 1.3)) === Math.round(baseIntervalDays(L) * 1.3))
  );
  check(
    "interval: a held level (confirm, relearned, recover, late, top) comes back after its own eased interval, never drawn, at least a day",
    LEVELS.every((L) => EASES.every((e) => heldIntervalDays(L, 1.5, e) === Math.max(1, Math.round(baseIntervalDays(L) * e * 1.5)))) && heldIntervalDays(3, 1, 0.01) === 1 &&
      riseBaseIntervalDays(riseStep(9, 0, false), 1, 1.3) === heldIntervalDays(9, 1, 1.3) &&
      riseBaseIntervalDays(riseStep(9, 1, false), 1, 1.3) === Math.round(baseIntervalDays(10) * 1.3) &&
      riseBaseIntervalDays(riseStep(MAX_LEVEL, 0, false), 1, 1.3) === Math.round(baseIntervalDays(MAX_LEVEL) * 1.3) &&
      withRandom(0.5, () => riseIntervalDays(riseStep(5, 0, false), 1, 1.3)) === Math.round(baseIntervalDays(6) * 1.3) &&
      withRandom(0, () => riseIntervalDays(riseStep(6, 0, true), 1, 0.2)) === heldIntervalDays(6, 1, 0.2)
  );
}

// ── 3. Ease updates ─────────────────────────────────────────────────────────
{
  const up = (L: number) => riseStep(L, 1, false);
  const S = (L: number, e: number) => baseIntervalDays(L) * e;
  check("ease: a clean recall on its day widens it × 1.02, up to 1.8", EASE_CLEAN_GAIN === 1.02 && near(riseEase(up(5), 1), 1.02) && near(riseEase(up(5), 1.3), 1.326) && riseEase(up(5), 1.79) === EASE_ON_TIME_MAX && EASE_ON_TIME_MAX === 1.8 && riseEase(up(5), 1.8) === 1.8);
  check(
    "gain: 1 on the day (or early), about 2 at twice the interval, about 3.9 at four times, never past 16.5",
    recallGain(1) === 1 && recallGain(0.4) === 1 && recallGain(Number.NaN) === 1 && near(recallGain(2), 2, 0.02) && near(recallGain(4), 3.87, 0.06) && recallGain(1e6) < 16.6 && lateRatioOf(10, 5) === 1.5 && lateRatioOf(10, -3) === 1 && lateRatioOf(0, 5) === 1
  );
  check(
    "late: the longer an idea was remembered, the longer it is left; a rise never schedules less than on its day, nor any clean recall less than its last interval",
    LEVELS.filter((L) => L < MAX_LEVEL).every((L) => [0.8, 1, 1.5, 2.5, 4].every((e) => {
      const next = [1, 1.5, 2, 4, 8].map((r) => S(L + 1, riseEase(up(L), e, r)));
      return next.every((d, i) => d >= S(L, e) - 1e-9 && (i === 0 || d >= next[i - 1] - 1e-9));
    })) && [8, 12, 20].every((L) => [1, 1.5, 4].every((r) => S(L, riseEase(riseStep(L, 0, false), 1, r)) >= S(L, 1)))
  );
  check("late: L4 (7 days) recalled 56 days on comes back in about 45, not 12", Math.abs(heldIntervalDays(5, 1, riseEase(up(4), 1, 8)) - 45) <= 1);
  check("ease: spacing won by a late recall eases back a tenth a rise until 1.8", near(riseEase(up(5), 3), 2.7) && riseEase(up(5), 1.9) === 1.8 && near(riseEase(riseStep(9, 0, false), 3), 3));
  check(
    "lapse: memory falls to a few days at any level: L1–L4 1, 1, 1, 2; L7 3; L12 7; L16 12; L20 20; never longer than it was",
    [[1, 1], [2, 1], [3, 1], [4, 2], [7, 3], [12, 7], [16, 12], [20, 20]].every(([L, d]) => heldIntervalDays(L, 1, easeAfterLapse(L, 1)) === d) && LEVELS.every((L) => EASES.every((e) => lapseStabilityDays(S(L, e)) <= Math.max(1, S(L, e)))) && near(easeAfterLapse(12, 1, 11) * baseIntervalDays(11), easeAfterLapse(12, 1) * baseIntervalDays(12))
  );
  check("ease: a relearn changes nothing more (riseEase)", riseEase(riseStep(5, 0, true), 0.85) === 0.85 && riseEase(riseStep(5, 0, true), 0.85, 9) === 0.85);
  const rebuild = (L: number) => {
    let e = easeAfterLapse(L, 1);
    const days = [heldIntervalDays(L, 1, e)];
    for (let s = riseStep(L, 1, false, { ease: e }); s.kind === "recover" && days.length < 12; s = riseStep(L, 1, false, { ease: e })) {
      if (s.levelAfter !== L || s.cleanStreak !== 0) return [];
      e = riseEase(s, e);
      days.push(heldIntervalDays(L, 1, e));
    }
    return e >= EASE_REBUILT && e <= 1 ? days : [];
  };
  check(
    "rebuild: after a miss each clean recall triples the interval, holds the level and never passes its own: L4 2, 5; L7 3, 10, 26; L12 7, 22, 65, 160",
    eq(rebuild(4), [2, 5]) && eq(rebuild(7), [3, 10, 26]) && eq(rebuild(12), [7, 22, 65, 160]) && LEVELS.every((L) => rebuild(L).length > 0 && rebuild(L).length <= 6),
    JSON.stringify([4, 7, 12, 20].map(rebuild))
  );
  check("pay: a relearn and a rebuild earn 0.3 of the price, everything else all of it", payShareOf("relearned") === 0.3 && payShareOf("recover") === 0.3 && (["up", "confirm", "late", "top"] as const).every((k) => payShareOf(k) === 1));
  check("ease: the library prints it to one decimal ('1.3×'), clamped", easeText(1.32) === "1.3×" && easeText(0.85) === "0.9×" && easeText(1) === "1.0×" && easeText(9) === "4.0×");
}

// ── 4. One lapse a day ──────────────────────────────────────────────────────
const T0 = new Date("2026-10-14T01:00:00Z"); // 12:00 in Sydney, life day 2026-10-14
const at = (base: Date, days: number, minutes = 0) => new Date(base.getTime() + days * DAY + minutes * 60_000);
{
  const today = todayKey(T0);
  // Due yesterday, its grace three days on (an L5's, written with its due date: the 72 h floor of D23 changes nothing here).
  const fresh = { level: 5, lapseDay: null, failedAttempts: 0, dueDate: at(T0, -1), cycleMissed: false, graceEndsAt: at(T0, 3) };
  check("lapse: a retry minutes after a miss stays one when 04:00 falls between them; six hours later it is a new miss", missKindOf({ ...fresh, cycleMissed: true, lapseDay: dateColumn(todayKey(at(T0, -1))), failedAttempts: 1, dueDate: at(T0, 1, -10) }, T0, 2) === "retry" && missKindOf({ ...fresh, cycleMissed: true, lapseDay: dateColumn(todayKey(at(T0, -1))), failedAttempts: 1, dueDate: at(T0, 1, -361) }, T0, 2) === "degrade");
  check("lapse: the first miss of a life day is the lapse", missKindOf(fresh, T0, 2) === "lapse");
  check("lapse: a miss on a card that already lapsed today is a retry (nothing changes)", missKindOf({ ...fresh, lapseDay: dateColumn(today), failedAttempts: 1 }, at(T0, 0, 20), 2) === "retry");
  check("lapse: a lapse yesterday does not make today's miss a retry", missKindOf({ ...fresh, lapseDay: dateColumn(todayKey(at(T0, -1))) }, T0, 2) === "lapse");
  check("lapse: the second lapsed cycle in a row degrades (STRIKE_LIMIT 2); STRIKE_TOLERANCE raises it", missKindOf({ ...fresh, failedAttempts: 1 }, T0, 2) === "degrade" && missKindOf({ ...fresh, failedAttempts: 1 }, T0, 3) === "lapse");
  check("lapse: a lapse past the grace degrades at once, as before", missKindOf({ ...fresh, dueDate: at(T0, -5), graceEndsAt: at(T0, -1) }, T0, 2) === "degrade");
  // The life day starts at 04:00: a 03:30 retry belongs to the evening before, a 04:30 miss to the new day.
  const late = dayStartOf("2026-10-15");
  const lapsedEvening = { ...fresh, lapseDay: dateColumn("2026-10-14"), failedAttempts: 1 };
  check("lapse: the life day (04:00) decides 'today': 03:30 is still yesterday's retry, 04:30 is a new day's lapse", missKindOf(lapsedEvening, at(late, 0, -30), 3) === "retry" && missKindOf(lapsedEvening, at(late, 0, 30), 3) === "lapse");
}

// ── 5. A card's life, with srs.ts's own writes ─────────────────────────────
type Card = { level: number; cleanStreak: number; cycleMissed: boolean; ease: number; failedAttempts: number; dueDate: Date; graceEndsAt: Date | null; lapseDay: Date | null };
type Step = { kind: RiseKind | "strike" | "degraded" | "shielded" | "retry"; card: Card };
/** One answer, written as applyReviewResult writes it (wiring pins in 8 hold srs.ts to this shape). */
function answer(c: Card, correct: boolean, now: Date, o: { strikeLimit?: number; ward?: boolean; m?: number; grace?: number } = {}): Step {
  const m = o.m ?? 1;
  const g = o.grace ?? 0;
  if (correct) {
    const p = withRandom(0.5, () => passPlanOf(c, now, m, g));
    return { kind: p.step.kind, card: { ...c, ...p.data } };
  }
  const kind = missKindOf(c, now, o.strikeLimit ?? 2);
  if (kind === "retry") return { kind, card: c };
  if (kind === "lapse") return { kind: "strike", card: { ...c, ...strikeDataOf(c, now) } };
  if (o.ward) return { kind: "shielded", card: { ...c, ...wardDataOf(c, now) } };
  return { kind: "degraded", card: { ...c, ...degradeDataOf(c, now, g) } };
}
const card = (level: number, over: Partial<Card> = {}): Card => ({ level, cleanStreak: 0, cycleMissed: false, ease: 1, failedAttempts: 0, dueDate: T0, graceEndsAt: at(T0, level - 1), lapseDay: null, ...over });
const daysFrom = (now: Date, d: Date) => Math.round((d.getTime() - now.getTime()) / DAY);
{
  // A session: L5 missed, asked again twice (missed), then right on its third try.
  const s1 = answer(card(5), false, T0);
  check(
    "life: the day's lapse: strike 1, the cycle missed, a few days' memory, the day recorded, the streak broken, due tomorrow",
    s1.kind === "strike" && s1.card.failedAttempts === 1 && s1.card.cycleMissed && s1.card.ease === easeAfterLapse(5, 1) && keyOfDateColumn(s1.card.lapseDay!) === todayKey(T0) && s1.card.cleanStreak === 0 && daysFrom(T0, s1.card.dueDate) === 1 && s1.card.level === 5,
    JSON.stringify(s1)
  );
  const s2 = answer(s1.card, false, at(T0, 0, 8));
  const s3 = answer(s2.card, false, at(T0, 0, 12));
  check("life: a retry the same day adds no strike and changes nothing (twice)", s2.kind === "retry" && s3.kind === "retry" && eq(s3.card, s1.card));
  const now4 = at(T0, 0, 15);
  const s4 = answer(s3.card, true, now4);
  check(
    "life: right on the retry relearns it: level held, ease kept, a new cycle, the lapsed cycle kept, back in 2 days at L5",
    s4.kind === "relearned" && s4.card.level === 5 && s4.card.ease === s1.card.ease && !s4.card.cycleMissed && s4.card.failedAttempts === 1 && s4.card.cleanStreak === 0 && daysFrom(now4, s4.card.dueDate) === 2,
    JSON.stringify(s4)
  );
  // Its next due days: clean recalls rebuild the spacing at the level it holds, then it rises again.
  const s5 = answer(s4.card, true, s4.card.dueDate);
  const s6 = answer(s5.card, true, s5.card.dueDate);
  const s7 = answer(s6.card, true, s6.card.dueDate);
  check("life: then clean recalls rebuild it (strikes cleared, L5 held, 7 then 12 days) and the next one rises", s5.kind === "recover" && s5.card.level === 5 && s5.card.failedAttempts === 0 && daysFrom(s4.card.dueDate, s5.card.dueDate) === 7 && s6.kind === "recover" && daysFrom(s5.card.dueDate, s6.card.dueDate) === 12 && s7.kind === "up" && s7.card.level === 6, JSON.stringify([s5, s6, s7]));

  // Two lapsed cycles in a row cost a level; the relearn in between does not clear them.
  const a1 = answer(card(5), false, T0);
  const a2 = answer(a1.card, true, at(T0, 0, 10));
  const a3 = answer(a2.card, false, a2.card.dueDate);
  check(
    "life: two lapsed cycles in a row (a relearn between) degrade: level − 1, strikes cleared, the cycle still missed, never under a day",
    a2.kind === "relearned" && a3.kind === "degraded" && a3.card.level === 4 && a3.card.failedAttempts === 0 && a3.card.cycleMissed && near(a3.card.ease * baseIntervalDays(4), 1) && daysFrom(a2.card.dueDate, a3.card.dueDate) === 1,
    JSON.stringify(a3)
  );
  const a4 = answer(a3.card, true, at(a2.card.dueDate, 0, 10));
  check("life: right after the degrade relearns it at the lower level", a4.kind === "relearned" && a4.card.level === 4 && !a4.card.cycleMissed);
  // A clean recall between two lapses clears them: the second is a strike again.
  const b1 = answer(card(5), false, T0);
  const b2 = answer(b1.card, true, at(T0, 0, 10));
  const b3 = answer(b2.card, true, b2.card.dueDate);
  const b4 = answer(b3.card, false, b3.card.dueDate);
  check("life: a clean recall between two lapses clears the count: the second lapse is strike 1, not a degrade", b3.kind === "recover" && b4.kind === "strike" && b4.card.failedAttempts === 1 && b4.card.level === 5);
  // A session left before a right retry: due tomorrow, and tomorrow's right answer relearns (the cycle is still missed).
  const c1 = answer(card(7), false, T0);
  const c2 = answer(c1.card, true, c1.card.dueDate);
  const c2wrong = answer(c1.card, false, c1.card.dueDate);
  check("life: missed again before it was ever relearned, its memory is not marked down twice", near(c2wrong.card.ease * baseIntervalDays(6), c1.card.ease * baseIntervalDays(7)));
  check("life: a session left before the retry is safe: due tomorrow; then right relearns, wrong is the second lapse", daysFrom(T0, c1.card.dueDate) === 1 && c2.kind === "relearned" && c2.card.level === 7 && c2wrong.kind === "degraded" && c2wrong.card.level === 6);
  // STRIKE_TOLERANCE, the grace, a ward.
  const d1 = answer(answer(answer(card(5), false, T0, { strikeLimit: 3 }).card, true, at(T0, 0, 5)).card, false, at(T0, 3), { strikeLimit: 3 });
  check("life: with an extra strike the second lapsed cycle is strike 2, not a degrade", d1.kind === "strike" && d1.card.failedAttempts === 2 && d1.card.level === 5);
  // Due six days ago, an L6's 5-day grace over yesterday (a grace end before its own due day would read at the 72 h floor).
  const pastGrace = answer(card(6, { dueDate: at(T0, -6), graceEndsAt: at(T0, -1) }), false, T0);
  check("life: a lapse past the grace degrades at once", pastGrace.kind === "degraded" && pastGrace.card.level === 5);
  const warded = answer(answer(answer(card(9), false, T0).card, true, at(T0, 0, 5)).card, false, at(T0, 5), { ward: true });
  check("life: a ward holds the level; the lapse still tightens the spacing and misses the cycle", warded.kind === "shielded" && warded.card.level === 9 && warded.card.failedAttempts === 0 && warded.card.cycleMissed && warded.card.ease < easeAfterLapse(9, 1));
  // The ease over a card's life: never outside its bounds.
  let e = card(3);
  let ok = true;
  for (let i = 0; i < 60; i++) {
    const now = e.dueDate;
    e = answer(e, i % 5 !== 4, now).card;
    if (e.cycleMissed) e = answer(e, true, at(now, 0, 10)).card;
    if (!(e.ease >= EASE_MIN && e.ease <= EASE_MAX)) ok = false;
  }
  check("life: over 60 due days (a lapse every fifth) the ease stays in its bounds", ok, String(e.ease));
  // Late: an L5 recalled 20 days past its 12: 32 ÷ 12 of its interval.
  const lateUp = answer(card(5, { dueDate: at(T0, -20) }), true, T0);
  const onTime = answer(card(5), true, T0);
  check("life: a late clean recall is left longer than one on its day; on time earns the gain alone", lateUp.kind === "up" && near(lateUp.card.ease, riseEase(riseStep(5, 0, false), 1, 32 / 12)) && lateUp.card.ease > 1.4 && near(onTime.card.ease, 1.02));
  // Late enough that the nightly job took levels: given back (restoredLevelOf), and it rises no further this time.
  const held = (c: Card) => withRandom(0.5, () => passPlanOf(c, T0, 1, 0, true));
  const h5 = held(card(5, { dueDate: at(T0, -20) }));
  const h9 = held(card(9, { dueDate: at(T0, -80) }));
  const h9b = held(card(9, { cleanStreak: 1, dueDate: at(T0, -80) }));
  check("life: when levels had been taken it holds its level and still earns the longer interval; from L8 it counts as the first of the two", h5.step.kind === "late" && h5.data.level === 5 && h5.intervalDays > 12 && h9.step.kind === "late" && h9.data.cleanStreak === 1 && h9b.data.cleanStreak === 1 && h9b.data.level === 9);
}

// ── 6. "I was right" puts the card back exactly ─────────────────────────────
{
  const exact = (before: Card, after: Card, outcome: string, qty: number | null) => {
    const receipt: MissReceipt = { v: "review-miss/1", before: missStateOf(before) };
    // The row is stored as JSON: read it back as the database returns it.
    const stored = JSON.parse(JSON.stringify(receipt)) as unknown;
    const back = undoStateOf(outcome, after.failedAttempts, qty, stored);
    return { back, restored: back ? ({ ...after, ...back } as Card) : after };
  };
  const strip = (c: Card) => ({ ...c, dueDate: c.dueDate.toISOString(), graceEndsAt: c.graceEndsAt?.toISOString() ?? null, lapseDay: c.lapseDay ? keyOfDateColumn(c.lapseDay) : null });
  const before = card(9, { cleanStreak: 1, ease: 1.21, lapseDay: dateColumn(todayKey(at(T0, -30))) });
  const struck = answer(before, false, T0);
  const u1 = exact(before, struck.card, "strike", before.cleanStreak);
  check("undo: a strike is put back exactly (ease, cycle, lapse day, strikes, streak, due date, grace end)", eq(strip(u1.restored), strip(before)), JSON.stringify({ restored: strip(u1.restored), before: strip(before) }));
  const passAfter = withRandom(0.5, () => passPlanOf(u1.restored, T0, 1, 0));
  const passOriginal = withRandom(0.5, () => passPlanOf(before, T0, 1, 0));
  check("undo: the pass after it is the pass the right answer would have been (L9 1 of 2 → L10, ease × 1.02)", eq(passAfter.data, passOriginal.data) && passAfter.step.kind === "up" && passAfter.data.level === 10);
  const before2 = card(6, { failedAttempts: 1, ease: 0.85, lapseDay: dateColumn(todayKey(at(T0, -4))) });
  const degraded = answer(before2, false, T0);
  const u2 = exact(before2, degraded.card, "degraded", 0);
  check("undo: a degrade's state is put back exactly (its level and points come back separately, as before)", degraded.kind === "degraded" && eq(strip({ ...u2.restored, level: before2.level }), strip(before2)));
  const before3 = card(9);
  const shielded = answer(answer(answer(before3, false, T0).card, true, at(T0, 0, 5)).card, false, at(T0, 5), { ward: true });
  check("undo: a ward's save is put back to the state before that miss", eq(strip(exact(answer(answer(before3, false, T0).card, true, at(T0, 0, 5)).card, shielded.card, "shielded", 0).restored), strip(answer(answer(before3, false, T0).card, true, at(T0, 0, 5)).card)));
  const relearnTarget = answer(before, false, T0).card;
  check("undo: a retry changed nothing, so nothing is put back (the pass that follows relearns, as a right retry does)", undoStateOf("retry", 1, null, null) === null && answer(relearnTarget, true, at(T0, 0, 3)).kind === "relearned");
  check(
    "undo: a row from before the receipt falls back to its qty (cleanStateBefore), the cycle missed exactly when a strike remains",
    eq(undoStateOf("strike", 1, 1, null), { ...cleanStateBefore("strike", 1, 1), cycleMissed: false }) && eq(undoStateOf("degraded", 0, null, { v: "other" }), { failedAttempts: 1, cleanStreak: 0, cycleMissed: true }) && missReceiptOf({ v: "review-miss/1", before: { ease: "x" } }) === null && missReceiptOf(null) === null
  );
  check("undo: the receipt round-trips (missStateOf → missStateData)", eq(strip({ ...before, ...missStateData(missStateOf(before)) }), strip(before)));
}

// ── 7. The session ──────────────────────────────────────────────────────────
const fx = reviewFixtures();
const runCard = (id: string, level = 3): RunCard => ({ ...fx.cards[0], id, level, preview: `Card ${id}`, prompt: null, questionType: "SHORT" });
/** A result of the given kind, borrowed from the fixtures (the outcomes the session reads). */
function resultOf(kind: "pass" | "relearn" | "strike" | "retry" | "degraded"): SubmitReviewResult {
  const pass = fx.results[0].result;
  const relearn = fx.results[6].result;
  const miss = fx.results[5].result;
  if (kind === "pass") return pass;
  if (kind === "relearn") return relearn;
  if (kind === "strike") return miss;
  if (kind === "retry") return { ...miss, outcome: { outcome: "retry", level: 3, nextCombo: 0, nextDue: miss.outcome.nextDue } };
  return { ...miss, outcome: { outcome: "degraded", previousLevel: 3, newLevel: 2, pointsTaken: 2, nextCombo: 0, nextDue: miss.outcome.nextDue } };
}
{
  // One card missed four times, among six: it returns behind the others after the first three misses, not the fourth.
  const [a, b, d, e, g, h] = ["a", "b", "d", "e", "g", "h"].map((id) => runCard(id));
  const spares = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"].map((id) => runCard(id));
  const ids = (cards: readonly RunCard[]) => cards.map((c) => c.id).join("");
  let line: RunLine = lineOf([a, b, d, e, g, h, ...spares], [], 6);
  let marks: Mark[] = [];
  const results: CardResult[] = [];
  /** Plays the next card on the line; every answer of the others is a pass. */
  const play = (kind: Parameters<typeof resultOf>[0], boss = false) => {
    const c = line.queue[marks.length];
    const result = resultOf(kind);
    results.push({ card: c, result, answer: "x" });
    marks = [...marks, markOf(c, result.correct, `k${marks.length}`)];
    line = lineAfter(line, marks, c, { correct: result.correct, level: result.outcome.outcome === "degraded" ? result.outcome.newLevel : c.level, boss });
  };
  play("strike");
  check("session: a miss puts the card at the end, behind the five still to come, with no card pulled in", ids(line.queue) === "abdegha" && line.queue[6].retry === true && line.spares.length === 8 && line.waiting.length === 0);
  check("session: the counter: 'Card 1 of 6 · 1 to retry' while asking the first pass", progressOf(line.queue, 0).label === "Card 1 of 6 · 1 to retry" && progressOf(line.queue, 5).label === "Card 6 of 6 · 1 to retry");
  for (let i = 0; i < 5; i++) play("pass");
  check("session: on a return it reads 'Retry 1 of 1'", progressOf(line.queue, 6).label === "Retry 1 of 1" && progressOf(line.queue, 6).retrying);
  play("retry");
  check("session: a retry missed with nothing left ahead waits for the recap: no more cards come in for it", RETRY_GAP === 4 && ids(line.queue) === "abdegha" && line.spares.length === 8 && ids(line.waiting) === "a" && ids(leftToRetry({ ...line, marks })) === "a");
  check(
    "session: the recap: all but the missed card recalled first time, 1 back tomorrow (with what the next miss would cost), none relearned",
    eq([tallyOf(results).firstTry, tallyOf(results).cards, tallyOf(results).relearned, tallyOf(results).notYet], [5, 6, 0, 1]) &&
      backTomorrowOf(results)[0]?.line === "Missed once. Miss it again next time and it drops to level 2." &&
      recapLineOf(tallyOf(results)) === "1 back tomorrow.",
    JSON.stringify([tallyOf(results), backTomorrowOf(results)])
  );
  // No four others anywhere: it isn't asked at once. It waits for the recap's "Retry 1 now".
  const start = (due: RunCard[], retries: RunCard[] = [], size?: number) => {
    line = lineOf(due, retries, size);
    marks = [];
    results.length = 0;
  };
  // A first miss near the end: four due cards not asked yet come in before its retry.
  start([a, b, ...spares.slice(0, 5)], [], 2);
  play("strike");
  check(`session: a first miss with too little left ahead pulls in ${RETRY_GAP - 1} due cards`, ids(line.queue) === "abs1s2s3a" && ids(line.spares) === "s4s5");
  const misses3 = Array.from({ length: SESSION_RETURNS_MAX + 1 }, (_, k) => k).map((k) => returnsAfterMiss(Array.from({ length: k + 1 }, () => ({ card: a, result: { correct: false } })) as never, "a", false));
  check(`session: a card returns at most ${SESSION_RETURNS_MAX} times`, SESSION_RETURNS_MAX === 3 && eq(misses3, [true, true, true, false]));
  start([a, b, ...spares.slice(0, 2)], [], 2);
  check("session: 'Not yet' says so before it is tapped", comebackOf(line, [], "a") === "later" && comebackOf(lineOf([a, b, d, e, g], []), [], "a") === "again" && comebackOf(lineOf([a, b, d, e, g], []), [], "a", true) === "tomorrow");
  play("strike");
  check("session: with too few cards left for the gap none is pulled in, and the missed card waits", ids(line.queue) === "ab" && ids(line.spares) === "s1s2" && ids(line.waiting) === "a" && ids(leftToRetry({ ...line, marks })) === "a");
  // A right retry relearns: no more returns; the recap counts it relearned, not missed.
  start([a, b, d, e, g]);
  play("strike");
  for (let i = 0; i < 4; i++) play("pass");
  play("relearn");
  check("session: a right retry ends the card's returns", line.queue.length === 6 && leftToRetry({ ...line, marks }).length === 0);
  const t = tallyOf(results);
  check(
    "session: the recap counts '1 relearned', never failures; Relearned lists it with when it comes back",
    t.firstTry === 4 && t.relearned === 1 && t.notYet === 0 && recapLineOf(t) === "1 relearned." && backTomorrowOf(results).length === 0 && relearnedOf(results)[0]?.line === "Level 3 held · back tomorrow",
    JSON.stringify(relearnedOf(results))
  );
  // Cards missed earlier today, loaded with the page.
  const missed = [{ ...runCard("m"), retry: true }, { ...runCard("n"), retry: true }];
  check("session: earlier misses come after the due cards; after fewer than four of those they wait; alone they are asked", ids(lineOf([a, b, d, e], missed).queue) === "abdemn" && ids(lineOf([a, b], missed).waiting) === "mn" && ids(lineOf([], missed).queue) === "mn" && progressOf(missed, 1).label === "Retry 2 of 2");
  // An encounter never re-queues; a pass never re-queues; a degrade returns at its new level.
  start([a, b, d, e, g]);
  play("strike", true);
  check("session: an encounter (boss run) asks each card once: a miss is not queued again, and is left to retry after it", line.queue.length === 5 && line.waiting.length === 0 && ids(leftToRetry({ ...line, marks }, true)) === "a");
  start([a, b, d, e, g]);
  play("pass");
  const passed = line.queue.length;
  start([a, b, d, e, g]);
  const before = line;
  play("degraded");
  check("session: a right answer never re-queues; a degraded card returns at its new level", passed === 5 && line.queue[5].id === "a" && line.queue[5].level === 2);
  check("session: an answer leaves the line before it untouched, so Undo and 'I was right' can put it back", ids(before.queue) === "abdeg" && before.waiting.length === 0);
  check("session: the counter on a run with no returns is the plain 'Card k of N'", progressOf([a, b], 1).label === "Card 2 of 2" && progressOf([a, b], 1).toRetry === 0);
  // The wording.
  check(
    "wording: a miss says the answer is below and when it comes back (the end of this session; tomorrow; an encounter's once)",
    missLineOf({ back: "again", boss: false }) === "The answer is below — it comes back at the end of this session." &&
      missLineOf({ back: "tomorrow", boss: false }) === "The answer is below — back tomorrow." &&
      missLineOf({ back: "tomorrow", boss: true }) === "The answer is below. An encounter asks each card once, so it comes back tomorrow."
  );
  const base: FactInput = { correct: false, today: "2026-10-14", history: [], addedDay: "2026-09-01", levelBefore: 5, levelAfter: 5, failedAttemptsBefore: 0, mastered: false, overdueDays: 0, intervalDays: 1 };
  const misses: MissOutcome[] = [{ kind: "strike", strike: 1, limit: 2, ease: { before: 1, after: 0.85 } }, { kind: "degraded", levelBefore: 6, levelAfter: 5 }, { kind: "shielded", skillName: "Ward", level: 5 }, { kind: "retry" }];
  const facts = misses.map((m) => trueFactOf({ ...base, miss: m }));
  check("wording: every miss is 'Not yet'; a retry says it changes nothing", facts.every((f) => f.headline === "Not yet") && facts[3].detail === "Counted once a day: this try changes nothing" && facts[0].detail === "Missed once. Miss it again next time and it drops to level 4");
  const relearned = trueFactOf({ ...base, correct: true, relearned: true, intervalDays: 1, usualIntervalDays: 10 });
  check(
    "wording: a right retry is 'Relearned — back tomorrow' (or the computed day), its level held, sooner than usual",
    relearned.kind === "relearned" && relearned.headline === "Relearned — back tomorrow" && relearned.detail === "Level 5 held · sooner than its usual 10 days" && relearnedHeadline(4) === "Relearned — back in 4 days"
  );
  const FAIL_WORDS = /\b(fail|fails|failed|failing|failure|wrong|incorrect)\b/i;
  const generated = [
    ...facts.flatMap((f) => [f.headline, f.detail]),
    relearned.headline,
    relearned.detail,
    ...(["again", "later", "tomorrow"] as const).flatMap((back) => [true, false].map((boss) => missLineOf({ back, boss }))),
    ...(["up", "confirm", "relearned", "top"] as const).map((k) => riseLine(k === "relearned" ? riseStep(9, 0, true) : k === "top" ? riseStep(MAX_LEVEL, 0, false) : k === "confirm" ? riseStep(9, 0, false) : riseStep(3, 0, false))),
    recapLineOf({ relearned: 2, notYet: 1 }) ?? "",
    ...backTomorrowOf(results).map((b) => b.line),
    ...relearnedOf(results).map((b) => b.line),
  ];
  check("wording: no generated session sentence says wrong or fail", generated.every((s) => !FAIL_WORDS.test(s)), generated.filter((s) => FAIL_WORDS.test(s)).join(" | "));
  // Every string the session's files print (literals and JSX text; class names excluded).
  const files = ["src/components/workspace/ReviewRunner.tsx", "src/components/workspace/ResultPanel.tsx", "src/components/workspace/SessionComplete.tsx", "src/components/workspace/review-model.ts", "src/lib/review-facts.ts"];
  const offenders: string[] = [];
  for (const f of files) {
    const src = code(read(f)).replace(/className=("[^"]*"|\{[^}]*\})/g, "");
    // String literals, template literals, and JSX text (anything between a tag or an expression and the next).
    const texts = [...src.matchAll(/"([^"\n]*)"|`([^`]*)`|[>}]([^<>{}]+)[<{]/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? "");
    for (const t of texts) if (FAIL_WORDS.test(t)) offenders.push(`${f}: ${t.trim()}`);
  }
  check("wording: no string in the runner, the panel, the recap, the session model or the facts says wrong or fail", offenders.length === 0, offenders.join(" | "));
  check("wording: 'Not this time' is gone from the session", files.every((f) => !/Not this time/.test(code(read(f)))));
}

// ── 8. Wiring ───────────────────────────────────────────────────────────────
{
  const srs = code(read("src/lib/srs.ts"));
  const apply = srs.slice(srs.indexOf("export async function applyReviewResult"), srs.indexOf("export const OVERRIDE_WINDOW_MS"));
  const retryBlock = apply.slice(apply.indexOf('if (kind === "retry") {'), apply.indexOf('const missReceipt: MissReceipt = { v: "review-miss/1"'));
  check(
    "srs: a miss is classified by missKindOf; a retry only touches the card, for the encounter's count (its row still lands, 'retry · L5', no receipt)",
    /const kind = missKindOf\(idea, now, strikeLimit, runs \?\? \[\], modifiers\.graceExtraDays\);/.test(apply) &&
      retryBlock.length > 0 &&
      (retryBlock.match(/prisma\.idea\.update/g) ?? []).length === 1 && /data: \{ updatedAt: new Date\(\) \}/.test(retryBlock) &&
      /lateOutcome = `retry · L\$\{idea\.level\}`;/.test(retryBlock) &&
      /return \{ outcome: "retry", level: idea\.level, nextCombo, nextDue: idea\.dueDate\.toISOString\(\) \};/.test(retryBlock)
  );
  check(
    "srs: the lapse keeps the state before it in the row's receipt, then writes strikeDataOf and the row together (a degrade or a ward write degradeDataOf / wardDataOf)",
    /const missReceipt: MissReceipt = \{ v: "review-miss\/1", before: missStateOf\(idea\) \};\s*const missRow: MissRowOf = [^\n]*receipt: missReceipt as unknown as Receipt, \.\.\.keyed \}\);\s*if \(kind === "lapse"\) \{/.test(apply) &&
      /const data = strikeDataOf\(idea, now\);\s*await prisma\.\$transaction\(\[prisma\.idea\.update\(\{ where: \{ id: ideaId \}, data \}\), missRow\("strike"\)\]\);/.test(apply)
  );
  check("srs: the right answer writes passPlanOf (the rise, the ease, the interval, a new cycle)", /const plan = passPlanOf\(idea, now, modifiers\.intervalMultiplier, modifiers\.graceExtraDays, held > stored\.level\);/.test(apply) && /data: plan\.data/.test(apply) && /ease: \{ before: clampEase\(idea\.ease\), after: ease \},/.test(apply));
  check("srs: the undo reads the receipt; the nightly job reads the ease and the nights it ran, and keeps the missed cycle", /undoStateOf\(outcome, idea\.failedAttempts, row\.qty, row\.receipt\)/.test(srs) && /levelsForgotten\(anchor, reachableDays\(idea\.dueDate, now, runs\), graceExtra, idea\.ease\)/.test(srs) && !/cycleMissed/.test(srs.slice(srs.indexOf("export async function degradeOverdueIdeas"))));
  check(
    "srs: a right answer is planned at the level it proves held (restoredLevelOf); a miss at the stored one",
    /const held = correct \? restoredLevelOf\(stored, forgotten\) : stored\.level;\s*const idea = held === stored\.level \? stored : \{ \.\.\.stored, level: held \};/.test(apply) && apply.indexOf("restoredLevelOf(") < apply.indexOf("passPlanOf(")
  );
  const action = code(read("src/app/actions/review.ts"));
  check("action: the miss and the relearn reach the true fact (missOf, relearnOf) in submit and override", (action.match(/miss: missOf\(outcome\)/g) ?? []).length === 1 && (action.match(/\.\.\.relearnOf\(outcome, progression\.modifiers\.intervalMultiplier\)/g) ?? []).length === 2);
  const view = code(read("src/components/workspace/WorkspaceView.tsx"));
  check("view: an answer queues a miss again (never in an encounter); 'I was right' puts the line from before it back", /const line = lineAfter\(cur, marks, card, \{ correct: result\.correct, level, boss: cur\.boss != null \}\);\s*return \{ \.\.\.cur, \.\.\.line, before: \{ key, line: lineIn\(cur\) \}/.test(view) && (view.match(/cur\.before\?\.line|cur\.before\.line/g) ?? []).length === 2);
  const runner = code(read("src/components/workspace/ReviewRunner.tsx"));
  check("runner: the counter is progressOf; a miss's line is missLineOf (where it went read from the line)", /const progress = progressOf\(queue, index\);/.test(runner) && /missLineOf\(\{ back: went, boss: boss != null \}\)/.test(runner) && /missLine=\{missLine\}/.test(runner) && !/Card \{cardNo\} of/.test(runner));
  const panel = code(read("src/components/workspace/ResultPanel.tsx"));
  check("panel: a miss shows when it comes back, then what the lapse changed", /data-miss-line=""/.test(panel) && /data-miss-fact=""/.test(panel));
  const recap = code(read("src/components/workspace/SessionComplete.tsx"));
  check("recap: the headline counts first-try recalls; the relearned line and section", /headlineOf\(tally\)/.test(recap) && headlineOf({ cards: 15, firstTry: 13, relearned: 1, notYet: 1 }) === "13 of 15 recalled" && /recapLineOf\(tally\)/.test(recap) && /relearnedOf\(results\)/.test(recap) && /<SectionHeader title="Relearned" \/>/.test(recap));
  check(
    "loaders: the Library, the idea page, the bell and the levels read the ease (and the missed cycle where the outlook says 'held')",
    /ease: idea\.ease, cycleMissed: idea\.cycleMissed/.test(read("src/lib/field-insight.ts")) &&
      /ease: row\.ease, cycleMissed: row\.cycleMissed/.test(read("src/app/library/[id]/page.tsx")) &&
      /ease: true, cycleMissed: true/.test(read("src/lib/notifications.ts")) &&
      /select: \{ level: true, dueDate: true, ease: true \}/.test(read("src/lib/leveling.ts"))
  );
  const lib = code(read("src/components/library/library-model.ts"));
  check("library: the outlook ends with the spacing line", /out\.push\(spacingLine\(o\.ease\)\);/.test(lib) && spacingLine(1.3) === "Spacing 1.3× — you recall this one well" && spacingLine(0.7) === "Spacing 0.7× — this one is tricky");
  const nine = { isArchived: false, level: 9, dueAt: T0.getTime() + 5 * DAY, outlook: { level: 9, mastered: false, nextLevel: 10, cleanNeeded: 2 as const, cleanDone: 0, heldByMiss: false, ease: 1.32, dueInDays: 5, status: "fresh" as const, fadingFrom: at(T0, 13).toISOString(), nextLossAt: at(T0, 60).toISOString(), retention: 1, recall: 0.95 } };
  check("library: an eased idea's outlook prints 'Spacing 1.3×'", outlookLines(nine, T0.getTime()).includes("Spacing 1.3× — you recall this one well"));
  check("fixtures: /dev/style/review reaches the retry and the relearn (?state=retry, ?state=relearned)", /"retry", "relearned"/.test(read("src/app/dev/style/review/states.ts")) && /"retry", "relearned"/.test(read("scripts/ui-audit.mjs")) && fx.queue.length === fx.cards.length + 1 && fx.results[6].result.outcome.outcome === "advanced" && fx.results[6].result.trueFact.kind === "relearned");
}

// ── 9. Pacing: the eased walk to mastery ────────────────────────────────────
{
  const walk = (eased: boolean) => {
    let level = 1;
    let streak = 0;
    let ease = EASE_DEFAULT;
    let days = 0;
    while (level < MASTERY_LEVEL) {
      const r = cleanRecallOnTime(level, streak, ease);
      days += eased ? r.intervalDays : riseBaseIntervalDays(r.step);
      level = r.step.levelAfter;
      streak = r.step.cleanStreak;
      ease = eased ? r.ease : EASE_DEFAULT;
    }
    return { days, ease };
  };
  const base = walk(false);
  const eased = walk(true);
  check("pacing: a perfectly kept idea reaches mastery within 30% of the baseline ladder (its ease grows by 1.02 a recall)", eased.days > base.days && eased.days <= base.days * 1.3, `${eased.days} days (ease ${eased.ease.toFixed(3)}) vs ${base.days} on the ladder`);
  console.log(`  (a clean walk to mastery: ${eased.days} days at a growing ease, ending at ${eased.ease.toFixed(2)}×; ${base.days} on the baseline ladder)`);
}

console.log(`\nspacing-check: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
