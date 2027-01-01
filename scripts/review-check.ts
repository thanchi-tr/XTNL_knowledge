/**
 * The review lane's checks (redesign L2). Pure: no database, no network.
 *
 *   npx tsx scripts/review-check.ts
 *
 * What it proves:
 *   1. The ±12% reward roll is gone and nothing's expected value moved: the
 *      old roll's mean is re-derived (exactly 1.0) and the new factor is 1.
 *   2. The payout is bit-for-bit the old formula, now in named parts, and the
 *      combo label the runner prints equals the multiplier paid, cap
 *      modifiers included (COMBO_CEILING, MOMENTUM, FATIGUED).
 *   3. True facts: every branch of review-facts.ts, deterministic.
 *   4. The quest: the hub's target is exactly the Today board's, capped at 15.
 *   5. Bosses: "need 7 of 9" agrees with the resolver's verdict for every
 *      tier and score; the bar only drops on a correct answer; boons are
 *      chosen (never drawn) and a claim outlives its window.
 *   6. The session receipt equals what was credited; the runner's model is
 *      deterministic; the fixtures pass the honesty rule.
 *   7. Source rules: the M1 ledger writes in srs.ts are intact, one read wave
 *      before the write, no AFFIRMATIONS / Strong roll / VARIANCE_*, no
 *      Math.random or framer-motion in the review route, layered CSS.
 *   8. The review fixes (F2): scoped snapshots, in-run Seals marked seen (one
 *      Seal implementation, L3's SealCard), one "Today kept" per run, the dock
 *      guard, one loadout strip (L4's), ink errors, titled truncation, and no
 *      class name in the lane that Tailwind also emits as a utility.
 *   9. Review fatigue (blueprint P30, D26; scripts/review-fatigue-check.ts holds
 *      the rule): the day's check runs after every landed answer's row, ahead of
 *      the study tasks and never in the answer's read wave; the hub's Fatigue
 *      breaker card follows the effects card, only with the page's prop, adds no
 *      penalty tone, and the fixtures show it at rest and in effect.
 *
 *  10. Reveal and rate (second brain, 2026-12-27): the session's order and its
 *      15 cards; the grade outbox (held, released, undone, sent in order,
 *      retried, reloaded); what a rating pays; the answer side leaves the
 *      server only through loadBacks or a result; the day under "Got it" is
 *      the day the write sets, or no day at all.
 *
 * Importing bosses.ts constructs a PrismaClient but never queries it.
 */
import "./_no-model";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import {
  COMBO_CAP,
  COMBO_STEP,
  MASTERY_LEVEL,
  REVIEW_LEVEL_BONUS,
  REVIEW_XP_BASE,
  comboIsCapped,
  comboMultiplier,
  reviewLevelBase,
  reviewPayout,
  reviewReward,
  rollRewardVariance,
} from "../src/lib/xp";
import {
  REVIEW_QUEST_CARDS,
  historyOf,
  minutesFor,
  questStateOf,
  questTargetOf,
  reviewMarkOf,
  sessionFactsOf,
  shortDay,
  strikeText,
  trueFactOf,
  type FactInput,
  type HistoryEntry,
  type SessionCardFact,
} from "../src/lib/review-facts";
import { questOf } from "../src/lib/today-board";
import { QUEST_CARDS_FROM, REVIEWS_SQL, firstTryOf, recallAfter, recallMonthLine, recallScoreOf, recallTodayLine, reviewsOn, type RecallRow } from "../src/lib/recall-score";
import {
  BOSS_BOON_CLAIM_HOURS,
  boonClaimUntil,
  bossBatchSize,
  bossNeedCorrect,
  bossRequiredAccuracy,
  bossSpoilsReason,
  bossWins,
  claimsVictory,
} from "../src/lib/bosses";
import { BOON_KINDS, BOON_META } from "../src/lib/boon-meta";
import { DEBUFF_KINDS, DEBUFF_META } from "../src/lib/debuff-meta";
import { honestyProblem, makeEvent, type CelebrationEvent } from "../src/lib/celebration-types";
import {
  CHAIN_MAX,
  bossView,
  headlineOf,
  ideaMovesOf,
  leadWith,
  leftToRetry,
  lineAfter,
  lineOf,
  movesLineOf,
  newCardsOf,
  nextDueOf,
  verdictNoteOf,
  VERDICT_KEPT,
  sessionFirstTry,
  comebackOf,
  cardTitle,
  celebrationRoute,
  comboView,
  dayAfterOf,
  formulaOf,
  daysWithToday,
  levelAfter,
  sessionPayOf,
  levelRowsOf,
  questNow,
  receiptOf,
  segmentsOf,
  seededOrder,
  sessionCardFacts,
  tallyOf,
  answerTextOf,
  answeredOf,
  gotLineOf,
  notYetLineOf,
  optionsShown,
  overrideLineOf,
  questShown,
  readyOf,
  sessionOrder,
  sessionTallyOf,
  SESSION_CARDS,
  SESSION_RETURNS_MAX,
  clearedHere,
  unshownOf,
  voidLineOf,
  voidMark,
  withoutCards,
  type CardResult,
  type LevelBefore,
  type Mark,
  type RunCard,
} from "../src/components/workspace/review-model";
import { EMPTY_OUTBOX, HOLD_MS, RETRY_MS, heldOf, nextToSend, outboxReduce, parseOutbox, waitingOf, type OutboxState } from "../src/components/workspace/grade-outbox";
import { backLinesOf, backNotesOf, backWhyOf } from "../src/components/workspace/card-back";
import { addSeen, dropSeen, figuresOn, freshest, keepFigures, leaveToRetry, retryOn, returnsOn, seenOn, setReturn } from "../src/components/workspace/seen-today";
import { returnsOf, type ReturnIdea } from "../src/app/review/next-return";
import { degradeDataOf, passPlanOf, strikeDataOf } from "../src/lib/srs";
import { forgetDedupeKey } from "../src/lib/forgetting";
import { addDays, dayKeyOf, todayKey } from "../src/lib/life-day";
import { CARD_DAY_MAX, levelOf } from "../src/lib/level";
import type { DaysView } from "../src/lib/reward-types";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { elementOf, mountHooks } from "./_hooks";
import { TYPED_MISS, reviewFixtures } from "../src/app/dev/style/review/fixtures";
import { displayAnswer } from "../src/lib/idea-display";
import { verifyAnswer } from "../src/lib/verification";
import { GET as workspaceRedirect } from "../src/app/workspace/route";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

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
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── 1. The roll is gone; its expected value was exactly 1.0 ────────────────
{
  // The retired roll, verbatim: mean of two uniforms on [0.88, 1.12], rounded to 0.001.
  const oldRoll = (u1: number, u2: number) => {
    const centred = (u1 + u2) / 2;
    const factor = 0.88 + (1.12 - 0.88) * centred;
    return Math.round(factor * 1000) / 1000;
  };
  const N = 1000;
  let sum = 0;
  let pairs = 0;
  let pairOk = true;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const u1 = (i + 0.5) / N;
      const u2 = (j + 0.5) / N;
      const f = oldRoll(u1, u2);
      sum += f;
      // Mirror symmetry: (u1, u2) and (1−u1, 1−u2) sum to 2.000 (±0.001 at a rounding tie).
      if (Math.abs(f + oldRoll(1 - u1, 1 - u2) - 2) > 0.0010001) pairOk = false;
      pairs++;
    }
  }
  const mean = sum / pairs;
  check("variance: the retired roll was symmetric about 1.0 (every mirrored pair sums to 2)", pairOk);
  check("variance: the retired roll's expected value is 1.0 (10⁶-point midpoint integral)", Math.abs(mean - 1) < 1e-6, mean.toFixed(9));
  check("variance: rollRewardVariance() now returns exactly 1 — the same expected value, with no spread", rollRewardVariance().factor === 1);
  // Old expected payout = reward × E[factor] = reward × 1.0 = the new payout, for every card.
  const r = reviewReward(7, 4, COMBO_CAP, 1.2);
  check("variance: E[old payout] equals the new payout for a sample card", Math.abs(r * mean - r) < 1e-5 * r);
}

// ── 2. The payout: bit-exact, in parts; the combo label is the multiplier paid ─
{
  const oldReward = (L: number, c: number, cap: number, y: number) => {
    const levelFactor = 1 + REVIEW_LEVEL_BONUS * (Math.max(1, L) - 1);
    const comboFactor = 1 + COMBO_STEP * Math.min(Math.max(0, c), cap);
    return REVIEW_XP_BASE * levelFactor * comboFactor * y;
  };
  let exact = true;
  let parts = true;
  let where = "";
  const caps = [0, 2, 5, COMBO_CAP, 13, 18, 20];
  const yields = [0.6, 0.72, 0.75, 1, 1.08, 1.18, 1.25, 1.5];
  for (let L = 0; L <= 21; L++) {
    for (const c of [-3, 0, 1, 2, 2.5, 3, 9, 10, 11, 17, 18, 30]) {
      for (const cap of caps) {
        for (const y of yields) {
          const a = oldReward(L, c, cap, y);
          const b = reviewReward(L, c, cap, y);
          const p = reviewPayout(L, c, cap, y, 0);
          const pm = reviewPayout(L, c, cap, y, 25);
          if (a !== b || p.review !== a) {
            exact = false;
            where = `L${L} c${c} cap${cap} y${y}: ${a} vs ${b}`;
          }
          if (p.base !== reviewLevelBase(L) || p.comboMultiplier !== comboMultiplier(c, cap) || p.total !== p.review || pm.total !== pm.review + 25) parts = false;
        }
      }
    }
  }
  check("payout: reviewReward is bit-for-bit the pre-redesign formula (22 levels × 12 combos × 7 caps × 8 yields)", exact, where);
  check("payout: reviewPayout's parts multiply to exactly what is paid; the mastery lump is added, never multiplied", parts);

  let label = true;
  let labelWhere = "";
  for (const cap of [0, 5, COMBO_CAP, 13, 18, 20, 25]) {
    for (let c = 0; c <= 30; c++) {
      const v = comboView(c, cap, "ask");
      const paid = reviewPayout(6, c, cap, 1.2).comboMultiplier;
      const after = comboView(c + 1, cap, "answered");
      const ok =
        v.multiplier === paid &&
        v.text === `×${paid.toFixed(2)}` &&
        (v.when === "capped") === comboIsCapped(c, cap) &&
        (comboIsCapped(c, cap) || v.when === "on this card") &&
        after.multiplier === comboMultiplier(c + 1, cap) &&
        (after.when === "capped" || after.when === "next card") &&
        v.chain === Math.min(CHAIN_MAX, cap) &&
        v.lit <= v.chain;
      if (!ok) {
        label = false;
        labelWhere = `cap ${cap} combo ${c}`;
      }
    }
  }
  check("combo label: the multiplier printed equals the one paid, for every cap modifier (FATIGUED 5, default 10, MOMENTUM 18 …)", label, labelWhere);
  check("combo label: combo 3 reads ×1.15 on this card, then ×1.20 next card", comboView(3).text === "×1.15" && comboView(3).when === "on this card" && comboView(4, COMBO_CAP, "answered").text === "×1.20" && comboView(4, COMBO_CAP, "answered").when === "next card");
  check("combo label: 'capped' at the ceiling (10 by default)", comboView(10).when === "capped" && comboView(12).text === "×1.50" && comboView(9).when === "on this card");
  check("combo label: FATIGUED to a 0 ceiling pays ×1.00 and draws no chain", comboView(4, 0).multiplier === 1 && comboView(4, 0).chain === 0);
}

// ── 3. True facts ────────────────────────────────────────────────────────
{
  const base: FactInput = {
    correct: true,
    today: "2026-10-01",
    history: [],
    addedDay: "2026-03-14",
    levelBefore: 6,
    levelAfter: 7,
    failedAttemptsBefore: 0,
    mastered: false,
    overdueDays: 0,
    intervalDays: 26,
  };
  const h = (rows: [string, HistoryEntry["mark"]][]): HistoryEntry[] => rows.map(([day, mark]) => ({ day, mark }));

  const gap = trueFactOf({ ...base, history: h([["2026-03-14", "added"], ["2026-05-02", "pass"], ["2026-05-20", "pass"], ["2026-08-28", "pass"]]) });
  check("facts: a gap reads 'Recalled after 34 days' with the real next interval", gap.kind === "gap" && gap.headline === "Recalled after 34 days" && gap.detail === "Next review in 26 days" && gap.gapDays === 34 && !gap.longestGap, JSON.stringify(gap));

  const longest = trueFactOf({ ...base, history: h([["2026-09-01", "added"], ["2026-09-02", "pass"], ["2026-09-06", "pass"]]) });
  check("facts: the longest gap yet is called out only when it beats every earlier gap", longest.longestGap && longest.detail.startsWith("Longest gap yet for this idea"), longest.detail);

  const cleared = trueFactOf({ ...base, levelBefore: 9, levelAfter: 10, history: h([["2026-08-01", "pass"], ["2026-09-19", "miss"]]) });
  check("facts: a pass after a miss is 'First recall after a miss' and names the miss's day", cleared.kind === "clean-after-miss" && cleared.detail.startsWith("The miss on 19 Sep is cleared") && cleared.clearedMissDay === "2026-09-19", cleared.detail);

  const late = trueFactOf({ ...base, overdueDays: 3, history: h([["2026-08-01", "pass"]]) });
  check("facts: a late card recalled is 'Remembered, 3 days late'", late.kind === "late" && late.headline === "Remembered, 3 days late" && late.detail.startsWith("Recalled after 61 days"), late.detail);
  const lateHeld = trueFactOf({ ...base, levelAfter: 6, rise: "late", overdueDays: 40, intervalDays: 14, history: h([["2026-08-01", "pass"]]) });
  check("facts: a late card whose level only came back says the level held", lateHeld.kind === "late" && lateHeld.headline === "Remembered, 40 days late. Level held" && lateHeld.detail === "Level 6 · recalled after 61 days · next review in 14 days", JSON.stringify(lateHeld));
  check("facts: with the days unknown it doesn't make one up", trueFactOf({ ...base, levelAfter: 6, rise: "late" }).headline === "Remembered late. Level held");
  const recover = trueFactOf({ ...base, levelAfter: 6, rise: "recover", intervalDays: 9, history: h([["2026-08-01", "pass"], ["2026-09-19", "miss"]]) });
  check("facts: a clean recall while the spacing grows back says so", recover.kind === "recover" && recover.headline === "Right again. Its spacing is growing back" && recover.detail === "Level 6 held · next review in 9 days", JSON.stringify(recover));

  const mastered = trueFactOf({ ...base, levelBefore: 11, levelAfter: 12, mastered: true, intervalDays: 160, history: h([["2026-06-01", "pass"]]) });
  check("facts: mastery wins over everything else", mastered.kind === "mastered" && mastered.headline === `Mastered · level ${MASTERY_LEVEL} of ${MASTERY_LEVEL}`, mastered.headline);

  // 2026-10-13 (idea leveling): from L8 up a level needs two clean recalls in a row, so "one" only when one is in hand.
  const near = trueFactOf({ ...base, levelBefore: 11, levelAfter: 11, cleanToMastery: 1, history: h([["2026-09-01", "pass"]]) });
  check("facts: level 11 with a clean recall in hand says 'one clean recall from mastery'", near.detail.toLowerCase().includes("one clean recall from mastery"), near.detail);
  const notNear = trueFactOf({ ...base, levelBefore: 10, levelAfter: 11, history: h([["2026-09-01", "pass"]]) });
  check("facts: level 11 reached just now (two clean recalls to go) does not say 'one'", !notNear.detail.toLowerCase().includes("one clean recall") && notNear.cleanToMastery === 2, notNear.detail);

  const first = trueFactOf({ ...base, levelBefore: 1, levelAfter: 2, addedDay: "2026-09-28", intervalDays: 2 });
  check("facts: a first recall with no ledger history says when it was added", first.kind === "first" && first.headline === "First recall" && first.detail === "Added 3 days ago · next review in 2 days", first.detail);

  const lvl = trueFactOf({ ...base, levelBefore: 5, levelAfter: 6, addedDay: null });
  check("facts: with no history and no add day it says only what is known", lvl.kind === "level" && lvl.headline === "Level 5 → 6" && lvl.gapDays === null);

  // 2026-10-14 (one lapse a day): a miss is "Not yet"; when it comes back is the runner's line (review-model
  // missLineOf, scripts/spacing-check.ts), so the fact says only what the day's lapse changed.
  const strike = trueFactOf({ ...base, correct: false, intervalDays: 1, miss: { kind: "strike", strike: 1, limit: 3 } });
  check("facts: a strike waits and says what the next misses would cost", strike.headline === "Not yet" && strike.detail === "Missed once. Miss it 2 more times in a row and it drops to level 5", strike.detail);
  const last = trueFactOf({ ...base, correct: false, intervalDays: 1, miss: { kind: "strike", strike: 1, limit: 2 } });
  check("facts: one miss from a drop says so in plain words; level 1 has nothing to lose", last.detail === "Missed once. Miss it again next time and it drops to level 5" && strikeText(1, 2, 1) === "Missed once. It stays at level 1", last.detail);
  const degraded = trueFactOf({ ...base, correct: false, miss: { kind: "degraded", levelBefore: 6, levelAfter: 5 } });
  check("facts: a degradation says exactly what it costs", degraded.kind === "degraded" && degraded.headline === "Not yet" && degraded.detail.startsWith("Dropped from level 6 to 5.") && degraded.detail.includes("gives back the 3.4 points that level earned"), degraded.detail);
  const shielded = trueFactOf({ ...base, correct: false, miss: { kind: "shielded", skillName: "Ward of Patience", level: 6 } });
  check("facts: a ward save is a held beat, naming the ward", shielded.kind === "shielded" && shielded.detail.includes("Ward of Patience held level 6"));
  check("facts: deterministic (same history, same sentence)", eq(trueFactOf({ ...base, history: h([["2026-08-28", "pass"]]) }), trueFactOf({ ...base, history: h([["2026-08-28", "pass"]]) })));

  check(
    "facts: ledger details map to pass/miss (srs.ts writes and the backfill)",
    reviewMarkOf("advanced") === "pass" &&
      reviewMarkOf("advanced · mastered") === "pass" &&
      reviewMarkOf("strike") === "miss" &&
      reviewMarkOf("degraded") === "miss" &&
      reviewMarkOf("shielded") === "miss" &&
      reviewMarkOf("retry · L5") === "miss" &&
      reviewMarkOf("backfill: passed review") === "pass" &&
      reviewMarkOf(null) === "pass"
  );
  const hist = historyOf(
    [
      { source: "REVIEW", detail: "advanced", day: "2026-05-02" },
      { source: "IDEA_CREATE", detail: null, day: "2026-03-14" },
      { source: "REVIEW", detail: "strike", day: "2026-09-19" },
    ],
    "2026-03-20"
  );
  check("facts: historyOf orders by day and takes the ledger's own add day", eq(hist, [
    { day: "2026-03-14", mark: "added" },
    { day: "2026-05-02", mark: "pass" },
    { day: "2026-09-19", mark: "miss" },
  ]));
  check("facts: shortDay is pure calendar text", shortDay("2026-09-19") === "19 Sep" && shortDay("2026-01-02") === "2 Jan");

  const card = (title: string, fact: FactInput, next: string | null): SessionCardFact => ({
    title,
    correct: fact.correct,
    fact: trueFactOf(fact),
    levelAfter: fact.levelAfter,
    nextDueDay: next,
    mastered: fact.mastered,
  });
  const lines = sessionFactsOf([
    card("Coin tosses", { ...base, history: h([["2026-08-28", "pass"]]) }, "2026-10-27"),
    card("Bayes' rule", { ...base, levelBefore: 11, levelAfter: 11, cleanToMastery: 1, history: h([["2026-09-19", "miss"]]) }, "2026-10-09"),
    card("Mode vs median", { ...base, correct: false, miss: { kind: "strike", strike: 1, limit: 2 } }, "2026-10-02"),
  ]);
  check(
    "facts: the recap's true facts come from this session only, in a fixed order, at most four",
    lines.length <= 4 &&
      lines[0].before === "Longest gap recalled: " &&
      lines[0].strong === "34 days" &&
      lines.some((l) => l.strong === "Bayes' rule" && l.after.includes("One clean recall on 9 Oct masters it")) &&
      lines.some((l) => l.strong === "1 earlier miss"),
    JSON.stringify(lines)
  );
  check("facts: a session with nothing notable states nothing", sessionFactsOf([]).length === 0);
}

// ── 4. The quest ─────────────────────────────────────────────────────────
{
  let parity = true;
  let where = "";
  for (const d of [null, 0, 5, 14, 15, 16, 17, 40]) {
    for (let r = 0; r <= 20; r++) {
      for (const due of [0, 1, 9, 15, 30]) {
        const m1 = questOf({ dayOpenQty: d, reviews: r, dueNow: due, reviewXp: 0 });
        if (questTargetOf(d, r, due) !== Math.min(REVIEW_QUEST_CARDS, m1.target)) {
          parity = false;
          where = `dayOpen ${d} reviews ${r} due ${due}`;
        }
      }
    }
  }
  check("quest: the hub's target is exactly the Today board's (today-board questOf), capped at 15", parity, where);
  check("quest: 17 due at day open is a 15-card quest; a 9-card morning stays 9", questTargetOf(17, 0, 17) === 15 && questTargetOf(9, 0, 9) === 9 && REVIEW_QUEST_CARDS === 15);
  check("quest: cleared at the target, never at 0 of 0", questStateOf(15, 15).cleared && !questStateOf(14, 15).cleared && !questStateOf(0, 0).cleared);
  check("quest: 'about N minutes' at twenty seconds a card", minutesFor(17) === 6 && minutesFor(1) === 1 && minutesFor(0) === 1);
}

// ── 4b. The day's score and the quest's distinct cards (review-rework-2026-12-28.md section 3) ──
{
  const row = (id: string, day: string, sourceId: string, detail: string | null): RecallRow => ({ id, day, source: "REVIEW", sourceId, occurredAt: new Date(Number(id) || 0), detail, dedupeKey: null });
  const over = (id: string, day: string, of: string): RecallRow => ({ id, day, source: "ADJUST", sourceId: "x", occurredAt: new Date(9), detail: null, dedupeKey: `review-override:${of}` });
  const rows = [
    row("1", "2026-12-28", "a", "advanced · L4"),
    row("2", "2026-12-28", "b", "strike · L6"),
    row("3", "2026-12-28", "b", "advanced · L6"),
    row("4", "2026-12-28", "c", "strike · L2"),
    row("5", "2026-12-28", "c", "advanced · L3"),
    over("6", "2026-12-28", "4"),
    row("7", "2026-12-27", "a", "strike · L4"),
  ];
  const byDay = firstTryOf(rows);
  check("score: a card's first answer of the day decides; a right retry doesn't, an 'I was right' does", eq(byDay.get("2026-12-28"), { right: 2, cards: 3 }) && eq(byDay.get("2026-12-27"), { right: 0, cards: 1 }), JSON.stringify([...byDay]));
  const s = recallScoreOf(rows, "2026-12-28");
  check("score: 'Recall today 2 of 3'; the 30 days stay unsaid under 30 first answers", recallTodayLine(s) === "Recall today 2 of 3" && recallMonthLine(s) === null);
  const many = recallScoreOf(Array.from({ length: 50 }, (_, i) => row(`m${i}`, "2026-12-20", `c${i}`, i < 44 ? "advanced · L4" : "strike · L4")), "2026-12-28");
  check("score: 'Last 30 days 88%, aim 90%'; no line for a day with no answer", recallMonthLine(many) === "Last 30 days 88%, aim 90%" && recallTodayLine(many) === null);
  check("score: a session's answers move both figures with no read", eq(recallAfter(s, { right: 1, cards: 2 }).today, { right: 3, cards: 5 }));
  const per = [{ sourceId: "a", answers: 1 }, { sourceId: "b", answers: 3 }];
  check("quest: distinct cards from the day the rule began, answers before it (a settled day is never judged again)", reviewsOn(QUEST_CARDS_FROM, per) === 2 && reviewsOn("2026-12-27", per) === 4 && REVIEWS_SQL.includes(QUEST_CARDS_FROM));
  const readers = ["src/lib/tasks.ts", "src/lib/settlement.ts"].map((f) => /Prisma\.raw\(REVIEWS_SQL\)/.test(code(read(f))));
  const counts = ["src/lib/momentum-server.ts", "src/app/review/review-data.ts"].map((f) => /reviewsOn\(/.test(code(read(f))));
  check("quest: every reader counts by the one rule", [...readers, ...counts].every(Boolean));
}

// ── 5. Bosses ────────────────────────────────────────────────────────────
{
  let agree = true;
  let where = "";
  for (let tier = 1; tier <= 40; tier++) {
    for (let total = 1; total <= 20; total++) {
      const need = bossNeedCorrect(tier, total);
      for (let c = 0; c <= total; c++) {
        // The resolver: `if (accuracy < required)` → defeat.
        const resolverWins = !(c / total < bossRequiredAccuracy(tier));
        if ((c >= need) !== resolverWins || bossWins(tier, c, total) !== resolverWins) {
          agree = false;
          where = `tier ${tier} total ${total} correct ${c}`;
        }
      }
    }
  }
  check("boss: 'need N' agrees with the resolver's verdict for every tier (1–40), size and score", agree, where);
  let ceilAgrees = true;
  for (let tier = 1; tier <= 40; tier++) for (let total = 1; total <= 20; total++) if (bossNeedCorrect(tier, total) !== Math.ceil(bossRequiredAccuracy(tier) * total)) ceilAgrees = false;
  check("boss: today's curve gives the same need as ceil(required × total) everywhere (tier 1, 10 cards: 7)", ceilAgrees && bossNeedCorrect(1, 10) === 7);
  const t5 = bossBatchSize(5);
  check("boss: tier 5 is 9 cards, need 8 (80%)", t5 === 9 && bossNeedCorrect(5, t5) === 8);
  const v = bossView(3, 7, 9);
  check("boss: the bar reads 'need 7 of 9 · 3 so far' and holds 4/7", v.text === "need 7 of 9 · 3 so far" && Math.abs(v.remaining - 4 / 7) < 1e-12);
  // The bar is a function of correct answers only: a miss leaves it where it was.
  const seq = [true, false, true, false, false, true];
  let hits = 0;
  let moves = true;
  let prev = bossView(0, 7, 9).remaining;
  for (const ok of seq) {
    if (ok) hits++;
    const now = bossView(hits, 7, 9).remaining;
    if (ok ? !(now < prev) : now !== prev) moves = false;
    prev = now;
  }
  check("boss: the bar drops only on a correct answer", moves);
  check("boss: a boon claim outlives its window (every boon lasts ≥ BOSS_BOON_CLAIM_HOURS)", BOON_KINDS.every((k) => BOON_META[k].durationHours >= BOSS_BOON_CLAIM_HOURS));
  const vAt = new Date("2026-10-01T00:00:00Z");
  check("boss: claimUntil is the victory plus the window", boonClaimUntil(vAt).getTime() - vAt.getTime() === BOSS_BOON_CLAIM_HOURS * 3_600_000);
  check(
    "boss: one claim per victory (exact reason; a legacy drawn boon after the victory also counts)",
    claimsVictory({ reason: bossSpoilsReason("f1", vAt), createdAt: vAt }, "f1", vAt) &&
      !claimsVictory({ reason: bossSpoilsReason("f2", vAt), createdAt: vAt }, "f1", vAt) &&
      claimsVictory({ reason: "BOSS_SPOILS", createdAt: new Date(vAt.getTime() + 1000) }, "f1", vAt) &&
      !claimsVictory({ reason: "BOSS_SPOILS", createdAt: new Date(vAt.getTime() - 1000) }, "f1", vAt)
  );
  const bossesSrc = code(read("src/lib/bosses.ts"));
  const boonsSrc = code(read("src/lib/boons.ts"));
  check("boss: boons are chosen, never drawn (no drawBoon, no Math.random in boons.ts)", !/drawBoon/.test(bossesSrc + boonsSrc) && !/Math\.random/.test(boonsSrc));
  check("boss: the victory grants no boon by itself; claimBossBoon does, once", !/grantBoon\(userId,\s*drawBoon/.test(bossesSrc) && /export async function claimBossBoon/.test(bossesSrc));
  check("debuffs: every penalty says how it clears", DEBUFF_KINDS.every((k) => DEBUFF_META[k].clears.length > 10));
}

// ── 6. The model, the receipt and the fixtures ──────────────────────────────
{
  const fx = reviewFixtures();
  const results: CardResult[] = fx.results;
  const credited = results.reduce((s, r) => s + (r.result.outcome.outcome === "advanced" ? r.result.outcome.pointsAwarded : 0), 0);
  const rc = receiptOf(results);
  check("receipt: the session total is exactly what was credited", rc.total === credited && tallyOf(results).pts === credited);
  check("receipt: a miss pays 0.0 and says so", rc.rows.filter((r) => !r.correct).every((r) => r.net === 0 && r.combo === null));
  check("receipt: one yield on every paid card is printed once", rc.yieldAll === 1.2);
  // A lost level takes points and restored levels give them back: the total is the net, below zero when it is.
  const missed = results.find((r) => !r.result.correct)!;
  const passed = results.find((r) => r.result.outcome.outcome === "advanced")!;
  const drop: CardResult = { ...missed, result: { ...missed.result, outcome: { outcome: "degraded", previousLevel: 6, newLevel: 5, pointsTaken: 3.4, nextCombo: 0, nextDue: missed.result.outcome.nextDue } } };
  const back: CardResult = { ...passed, result: { ...passed.result, outcome: { ...passed.result.outcome, pointsRefunded: 5 } as CardResult["result"]["outcome"] } };
  check("receipt: the net counts what a lost level took and what restored levels gave back", receiptOf([drop]).total === -3.4 && tallyOf([drop]).pts === -3.4 && Math.abs(receiptOf([back]).total - receiptOf([passed]).total - 5) < 1e-9 && receiptOf([back, drop]).total === tallyOf([back, drop]).pts);
  const moves = ideaMovesOf(results, "2026-10-01");
  check("recap: 'n ideas went up, n held' from first level to last, one row an idea", moves.length === new Set(results.map((r) => r.card.id)).size && movesLineOf([...ideaMovesOf([drop], "2026-10-01"), ...ideaMovesOf([passed], "2026-10-01")]) === "1 idea went up, 1 went down" && ideaMovesOf([drop], "2026-10-01")[0].line.startsWith("Level 6 to 5 · back ") && movesLineOf([]) === null, movesLineOf(moves) ?? "");
  check("recap: the line counts its three groups", movesLineOf([...Array<{ move: "up" }>(12).fill({ move: "up" }), { move: "held" }, { move: "held" }, { move: "down" }]) === "12 ideas went up, 2 held, 1 went down");
  let formulas = true;
  for (const r of results) {
    const o = r.result.outcome;
    if (o.outcome !== "advanced") continue;
    const f = formulaOf(o.payout);
    const product = o.payout.base * o.payout.comboMultiplier * o.payout.yieldMultiplier * o.payout.share + o.payout.masteryBonus;
    if (!f.endsWith(`= ${o.payout.total.toFixed(2)}`) || Math.abs(product - o.pointsAwarded) > 1e-9) formulas = false;
  }
  check("result: every printed formula ends in the exact amount paid", formulas);
  check("result: the formula names only the factors that were paid", formulaOf(reviewPayout(3, 2, 10, 1)) === "2.72 base × 1.10 combo = 2.99");
  // The fixture run (2026-10-14): six cards, card 6 missed and asked again at the end, then right (relearned).
  const t = tallyOf(results);
  check("tally: best combo and correct count (a retry is an answer; a relearned card is not a first-try recall)", t.correct === 6 && t.bestCombo === 5 && t.answered === 7 && t.cards === 6 && t.firstTry === 5 && t.relearned === 1 && t.notYet === 0, JSON.stringify(t));
  check("segments: answered on/miss, current outlined", eq(segmentsOf(results.slice(0, 2), 5, 2), ["on", "on", "cur", "off", "off"]) && segmentsOf(results, 7, 7)[5] === "miss" && segmentsOf(results, 7, 7)[6] === "on");
  check("quest in the runner: the server's figure wins once there is one (the retried card counted once)", questNow({ done: 9, target: 15 }, []).done === 9 && questNow({ done: 9, target: 15 }, results).done === 15 && questNow({ done: 9, target: 15 }, results).cleared);
  check("recap: a Seal L3 returned covers its level row; without one the plain fact shows", levelRowsOf(results, [fx.seal]).every((r) => !r.key.startsWith("domain:fx-prob")) && levelRowsOf(results, []).some((r) => r.key === "domain:fx-prob"));
  check("recap: a card is named by its label; without one a multiple choice by its question, the rest by their preview", cardTitle(fx.cards[0]) === "Fair die average" && cardTitle(fx.cards[3]).startsWith("A fair coin") && cardTitle(fx.cards[1]) === fx.cards[1].preview);
  check("recap: a row named by its label carries the question on its quiet line", ideaMovesOf(results, "2026-10-01").every((m) => m.ask === (fx.cards.find((c) => c.id === m.id)?.label ? fx.cards.find((c) => c.id === m.id)?.preview : undefined)));
  check("recap: session facts read the run's own results", sessionCardFacts(results).length === results.length);
  check("fixtures: the fixture Seal passes the honesty rule", honestyProblem(fx.seal) === null, String(honestyProblem(fx.seal)));

  const items = Array.from({ length: 12 }, (_, i) => i);
  const a = seededOrder(items, "2026-10-01:ALL");
  const b = seededOrder(items, "2026-10-01:ALL");
  const c = seededOrder(items, "2026-10-02:ALL");
  check("queue: the order is seeded (same day and scope, same order; server and browser agree)", eq(a, b) && !eq(a, c) && [...a].sort((x, y) => x - y).every((v, i) => v === i));
}

// ── 7. Source rules ──────────────────────────────────────────────────────
{
  const walk = (d: string, out: string[] = []) => {
    for (const f of readdirSync(join(ROOT, d))) {
      const p = join(d, f);
      if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
      else out.push(p.replace(/\\/g, "/"));
    }
    return out;
  };
  const src = walk("src").filter((f) => /\.(ts|tsx)$/.test(f));
  const hits = (re: RegExp) => src.filter((f) => re.test(code(read(f)))).map((f) => relative(ROOT, join(ROOT, f)));
  check("honesty: no AFFIRMATIONS anywhere in src", hits(/AFFIRMATIONS/).length === 0, hits(/AFFIRMATIONS/).join(", "));
  check("honesty: no 'Strong roll', no VARIANCE_*, no RewardBand anywhere in src", hits(/Strong roll|VARIANCE_|RewardBand|rewardBand/).length === 0, hits(/Strong roll|VARIANCE_|RewardBand|rewardBand/).join(", "));

  const srs = code(read("src/lib/srs.ts"));
  const apply = srs.slice(srs.indexOf("export async function applyReviewResult"), srs.indexOf("export async function degradeOverdueIdeas"));
  check("srs: the review path never calls the roll", !/rollRewardVariance\s*\(/.test(srs));
  check("srs: a pass writes its REVIEW row (sink DOMAIN, xp = the credit) inside the points transaction", /ops\.push\(activityOp\(userId, review\)\)/.test(apply) && /reviewEvent\(ideaId, now, pointsAwarded/.test(apply) && /await prisma\.\$transaction\(ops\)/.test(apply) && /source: "REVIEW", sink: "DOMAIN"/.test(srs));
  // 2026-10-13 (idea leveling): the miss row's qty keeps the clean streak it broke, for "I was right" (undoMissCore).
  // 2026-10-14: and its receipt keeps the state before the miss, for an exact "I was right".
  // 2026-10-21 (mobile API): an answer keyed by the app's clientId carries its key on the row (...keyed: srs.ts reviewDedupeKey).
  // 2026-12-27: the row is written with the card, so one key changes a card once (forgetting-check runs it); a retry's stays in after().
  check(
    "srs: a miss writes its xp-0 REVIEW row in the card's own transaction; a retry, which changes nothing, in after()",
    /const missRow: MissRowOf = \(outcome\) => activityOp\(userId, \{ \.\.\.reviewEvent\(ideaId, now, 0, `\$\{outcome\} · L\$\{idea\.level\}`\), qty: brokenStreak, receipt: missReceipt as unknown as Receipt, \.\.\.keyed \}\);/.test(apply) &&
      ["strike", "degraded", "shielded"].every((o) => new RegExp(`prisma\\.\\$transaction\\(\\[prisma\\.idea\\.update\\([^\\n]*, missRow\\("${o}"\\)`).test(srs)) &&
      /after\(async \(\) => \{\s*if \(lateOutcome\) \{\s*await recordActivity\(userId, \{ \.\.\.reviewEvent\(ideaId, now, 0, lateOutcome\), qty: brokenStreak, \.\.\.keyed \}\);/.test(apply)
  );
  check("srs: field activity and study tasks still follow every landed review", /recordFieldActivity\(userId, domainBefore\.fieldId, now\)/.test(apply) && /autoCompleteStudyTasks\(userId, now\)/.test(apply));
  check("srs: mastery is minted in the same transaction (fraction always, lump on mastery)", /ops\.push\(mintReviewFractionOp\(/.test(apply) && /ops\.push\(mintIdeaMasteryOp\(/.test(apply));
  // after() callbacks run once the answer is sent; their awaits are not on the answer's path.
  const beforeWrite = apply.slice(0, apply.indexOf("await prisma.$transaction(ops)")).replace(/after\(async \(\) => \{[\s\S]*?\n {2}\}\);/g, "");
  check("srs: one read wave before the write, bar one count on the answer that masters a card (the Idea+Domain+Field join and progression, together)", (beforeWrite.replace("mastered && (await prisma.masteryLedgerEntry.count(", "").match(/await /g) ?? []).length === 1 && /Promise\.all\(\[\s*readReviewIdea\(ideaId\)/.test(beforeWrite) && /relationLoadStrategy: "join"/.test(srs) && !/domain\.findUniqueOrThrow/.test(srs));
  const action = code(read("src/app/actions/review.ts"));
  const submit = action.slice(action.indexOf("export async function submitReview"));
  const toApply = submit.slice(0, submit.indexOf("await applyReviewResult("));
  check("action: one read wave before grading and the write (a single Promise.all)", (toApply.match(/await /g) ?? []).length === 1 && /await Promise\.all\(\[/.test(toApply));
  // Grading is synchronous and in house (rules, then meaning-match.ts): no model call on the answer's path.
  // Re-worded 2026-12-27: gradeReview still runs for every answer; a self-rating only replaces its verdict, and the
  // answer side leaves the server only through loadBacks (section 10) or a result.
  check("action: grading stays on the server (a self-rating replaces its verdict, nothing else); a result's answer returns only after it", /= gradeReview\(\{ questionType: idea\.questionType, answer: idea\.answer, answerCaseSensitive: idea\.answerCaseSensitive, given: input\.userAnswer \}\)/.test(submit) && submit.indexOf("gradeReview(") < submit.indexOf("expected:"));
  check("action: L3's detectCelebrations runs after the write and cannot fail the answer", /detectCelebrations\(before, afterSnap/.test(submit) && /\.catch\(\(\) => \[\]\)/.test(submit));

  // "I was right" (overrideReview): the reviewer overrides the checker on a typed miss (SHORT, LIST, CLOZE, FORMULA,
  // NUMERIC: the user's ask, 2026-10-27, "allow math, fill in the gap question can be over mark by I was correct (same
  // as short answer)"), on the server's record. MULTI and ORDER are picked, not typed, so a miss there stands; DIAGRAM
  // labels are typed but stay out by choice (the ask named math and fill the blanks).
  const undo = srs.slice(srs.indexOf("export async function undoMissCore"), srs.indexOf("export async function degradeOverdueIdeas"));
  check(
    "override: the typed formats only (SHORT, LIST, CLOZE, FORMULA, NUMERIC; never MULTI, ORDER or DIAGRAM), within 10 minutes of the miss",
    /OVERRIDE_TYPES: readonly string\[\] = \["SHORT", "LIST", "CLOZE", "FORMULA", "NUMERIC"\]/.test(srs) &&
      !/OVERRIDE_TYPES: readonly string\[\] = \[[^\]]*"(MULTI|ORDER|DIAGRAM)"/.test(srs) &&
      /OVERRIDE_WINDOW_MS = 10 \* 60_000/.test(srs) &&
      /if \(!OVERRIDE_TYPES\.includes\(idea\.questionType\)\) return \{ ok: false, error: "Only a typed answer \(short, list, fill the blanks, formula or number\) can be counted as right by hand\." \};/.test(srs)
  );
  check(
    "override: the miss is read from the idea's own latest REVIEW row (xp 0, its outcome and level), never from the client",
    /source: "REVIEW", sourceId: ideaId \}, orderBy: \{ occurredAt: "desc" \}/.test(undo) && /r\.xp === 0 \? \/\^\(strike\|degraded\|shielded\|retry\) · L\(\\d\+\)\//.test(undo)
  );
  check("override: once per miss (an ADJUST row keyed review-override:<row>); again only if its pass never landed", /dedupeKey: `review-override:\$\{row\.id\}`/.test(undo) && /if \(!isDuplicateActivity\(err\)\) throw err;/.test(undo) && /return passed > 0 \? \{ ok: false, error: "Already counted as right\.", counted: true \} : \{ ok: true, levelBefore \};/.test(undo));
  check(
    "override: asked again after a lost reply, it says the answer is counted already (this idea's latest row is a pass, behind an override in the last 10 minutes)",
    /row\?\.detail\?\.startsWith\("advanced"\) \? await prisma\.activityEvent\.count\(\{ where: \{ userId, source: "ADJUST", sourceId: ideaId, detail: \{ startsWith: "override ·" \}, occurredAt: \{ gte: since \} \} \}\) : 0;/.test(undo) &&
      /counted > 0 \? \{ ok: false, error: "Already counted as right\.", counted: true \}/.test(undo)
  );
  check("override: a degradation is undone: its level and the points it took come back", /ops\.push\(prisma\.idea\.update\(\{ where: \{ id: ideaId \}, data: \{ level: levelBefore \} \}\)\)/.test(undo) && /const refund = levelLossPoints\(levelBefore\);/.test(undo));
  const over = action.slice(action.indexOf("export async function overrideReview"));
  check("override: the action takes the miss back first, then records the answer as a pass", over.indexOf("undoMissCore(userId, input.ideaId, now)") > 0 && over.indexOf("undoMissCore(") < over.indexOf("applyReviewResult(idea.id, true, now, combo"));
  const panelSrc = code(read("src/components/workspace/ResultPanel.tsx"));
  check(
    "override: the result panel offers 'I was right' on the server's formats exactly (OVERRIDABLE = OVERRIDE_TYPES), never on a choice, an order or a diagram",
    /OVERRIDABLE: ReadonlySet<string> = new Set\(\["SHORT", "LIST", "CLOZE", "FORMULA", "NUMERIC"\]\)/.test(panelSrc) && /\{onOverride && OVERRIDABLE\.has\(card\.questionType\) && \(/.test(panelSrc)
  );
  // The line above the button says what each format's checker can read wrong (the review round: a formula is checked by
  // value, so any equal form already passes; a number is read as a plain number; the worded formats compare words).
  check(
    "override: the line per format: a formula 'a notation the checker can't read … compares values', a number '1/2 or 50% … a plain number', a worded answer (SHORT, LIST, CLOZE) 'compares words'",
    overrideLineOf("FORMULA") === "Same formula in a notation the checker can't read? It compares values, so you can count it as right." &&
      overrideLineOf("NUMERIC") === "Same number written another way, like 1/2 or 50%? The checker reads a plain number, so you can count it as right." &&
      ["SHORT", "LIST", "CLOZE"].every((t) => overrideLineOf(t) === "Same meaning in other words? The checker compares words, so you can count it as right.") &&
      /<p className="t-meta">\{overrideLineOf\(card\.questionType\)\}<\/p>/.test(panelSrc)
  );
  // A cloze answer reads blank by blank, numbered as "The answer" is (displayAnswer), so a swapped pair shows as swapped.
  check(
    "override: 'You answered' on a cloze numbers its blanks as 'The answer' does ([1] …  [2] …), so a swapped pair or a blank with a comma reads as such; every other format reads as before",
    answerTextOf("CLOZE", ["long tail", "median"]) === "[1] long tail  [2] median" &&
      displayAnswer("CLOZE", JSON.stringify(["median", "long tail"])) === "[1] median  [2] long tail" &&
      answerTextOf("CLOZE", ["Paris, France", "Seine"]) === "[1] Paris, France  [2] Seine" &&
      answerTextOf("LIST", ["a", "b"]) === "a, b" &&
      answerTextOf("SHORT", "x") === "x" &&
      /onSubmit=\{\(a\) => onAnswer\(a, answerTextOf\(card\.questionType, a\)\)\}/.test(code(read("src/components/workspace/SessionCard.tsx")))
  );
  // /dev/style/review reaches a typed miss for each kind (miss-cloze, miss-math), so the button can be seen at 344 px;
  // each is a right answer the real checker rejects (verifyAnswer: false), shown as the runner and the server show it.
  const typedMiss = (["CLOZE", "FORMULA"] as const).map((t) => reviewFixtures(t).results[5]);
  check(
    "override: the fixtures' miss-cloze and miss-math states miss card 6 as a CLOZE and a FORMULA the real checker rejects (verifyAnswer false on their given and stored answers), shown numbered and as displayAnswer shows it; the plain miss stays a choice",
    typedMiss[0].card.questionType === "CLOZE" &&
      typedMiss[1].card.questionType === "FORMULA" &&
      !typedMiss.some((r) => r.result.correct) &&
      verifyAnswer("CLOZE", TYPED_MISS.CLOZE.given, TYPED_MISS.CLOZE.stored) === false &&
      verifyAnswer("FORMULA", TYPED_MISS.FORMULA.given, TYPED_MISS.FORMULA.stored) === false &&
      typedMiss[0].result.expected === "[1] median  [2] long tail" &&
      typedMiss[0].answer === "[1] middle value  [2] tail" &&
      typedMiss[1].result.expected === "Var(X) + Var(Y)" &&
      reviewFixtures().results[5].card.questionType === "MULTI" &&
      /"miss", "miss-cloze", "miss-math"/.test(read("src/app/dev/style/review/states.ts")) &&
      /"miss", "miss-cloze", "miss-math"/.test(read("scripts/ui-audit.mjs")),
    JSON.stringify(typedMiss.map((r) => [r.card.questionType, r.answer, r.result.expected]))
  );

  const route = [...walk("src/components/workspace"), ...walk("src/app/review")];
  const withRandom = route.filter((f) => /\.(ts|tsx)$/.test(f) && /Math\.random/.test(code(read(f))));
  check("route: no Math.random in the review route (order is seeded; payouts are fixed)", withRandom.length === 0, withRandom.join(", "));
  const withFramer = route.filter((f) => /\.(ts|tsx)$/.test(f) && /from "framer-motion"/.test(read(f)));
  check("route: framer-motion is not imported by the review route", withFramer.length === 0, withFramer.join(", "));
  const page = code(read("src/app/review/page.tsx"));
  check("route: the day number and the level are Now's own, read once in the page's wave, a failed read leaving them out; days in a row are not read", /loadMomentum\(userId, today, \{ now \}\)\.catch\(\(\) => null\),\s*loadLevel\(userId, now\)\.catch\(\(\) => null\),/.test(page) && !/getDailyStreak|dayStreak/.test(page));
  check("route: the aim line speaks only to someone with a roadmap now or before", /const hadRoadmap = aimStep !== null && \(aimStep\.open !== null \|\| aimStep\.lastClosedDay !== null/.test(page) && /const aimLine = !hadRoadmap \? null : todayAimLineOf\(\{/.test(page));
  const cardMap = page.slice(page.indexOf(".map((idea) => ({"), page.indexOf("overdue: daysUntilDue"));
  check("route: the page never hands an answer to the client (question side only)", cardMap.length > 0 && !/\banswer\b/.test(cardMap) && !/corePremise/.test(page));
  const css = read("src/components/workspace/review.css");
  check("css: review.css starts with the layer order and lives in @layer components", css.split(/\r?\n/)[0].trim() === "@layer theme, base, components, art, effects, utilities;" && /@layer components \{/.test(css));
  check("css: review.css has no keyframes, no animation and no !important (motion goes through the gateway)", !/@keyframes|animation\s*:|!important/.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
  const transitions = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
  const allowed = /^(transform|opacity|visibility|background-color|border-color)\b/;
  check("css: review.css transitions only transform, opacity and colour", transitions.every((t) => t.split(/,(?![^(]*\))/).every((p) => allowed.test(p.trim()))), transitions.join(" | "));
}

// ── 8. The review fixes (F2) ────────────────────────────────────────────────
{
  // Snapshots: scoped (4 queries, not ~10), the same scope before and after.
  const action = code(read("src/app/actions/review.ts"));
  const boss = code(read("src/app/actions/bosses.ts"));
  const calls = (src: string) => [...src.matchAll(/captureSnapshot\(([^)]*)\)/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
  check("snapshot: every review snapshot takes { scope: \"review\" }: an answer's two and an override's two", eq(calls(action), Array.from({ length: 4 }, () => 'userId, { scope: "review" }')), calls(action).join(" | "));
  const overrideSrc = action.slice(action.indexOf("export async function overrideReview"));
  check("override: a level it reaches is read and answered, as an answer's is", /detectCelebrations\(before, [^\n]*cause: "review"/.test(overrideSrc) && /\bcelebrations\b/.test(overrideSrc.slice(overrideSrc.indexOf("detectCelebrations("))));
  check("snapshot: both boss snapshots take { scope: \"boss\" }", eq(calls(boss), ['userId, { scope: "boss" }', 'userId, { scope: "boss" }']), calls(boss).join(" | "));

  // In-run Seals: one implementation (L3's SealCard, which marks itself seen), and the recap marks the merged ones seen.
  const panel = code(read("src/components/workspace/ResultPanel.tsx"));
  const recap = code(read("src/components/workspace/SessionComplete.tsx"));
  const view = code(read("src/components/workspace/WorkspaceView.tsx"));
  const sealCard = code(read("src/components/celebrate/SealCard.tsx"));
  check("seal: RunSeal (a second Seal implementation that never marked seen) is gone", !existsSync(join(ROOT, "src/components/workspace/RunSeal.tsx")) && !/RunSeal/.test(panel + recap + view));
  check("seal: the result panel renders L3's <SealCard inline announce/>, which acks on mount", /<SealCard ev=\{ev\} inline announce \/>/.test(panel) && /if \(inline\) ackShown\(\[ev\]\)/.test(sealCard));
  check(
    "seal: the in-panel Seal still sounds, buzzes and speaks once per id (merged Seals skip the presenter); the panel adds no second copy",
    /if \(inline && announce && animate && firstAnnouncement\(ev\.id\)\) \{\s*sound\("seal"\);\s*haptic\("seal"\);/.test(sealCard) && !/\bsound\(|\bhaptic\(/.test(panel)
  );
  check("seal: the recap marks the run's merged Seals seen when it mounts", /ackShown\(merged\)/.test(recap) && /import \{ ackShown \} from "@\/components\/celebrate\/stage"/.test(recap));
  const finish = view.slice(view.indexOf("function finish("), view.indexOf("function next("));
  check("seal: closing the run marks its merged Seals seen (backstop)", /const merged = closeRun\(\);\s*ackShown\(merged\);/.test(finish));
  check("seal: recap rows use the Seal's own face (a diamond for a rung, PR for a record)", /medalFace\(ev\)/.test(recap));
  // The fixtures now render the real acking SealCard: a fixture id must never look like a server row id.
  check("seal: the /dev/style/review Seal can never be acked against the account (its id is not a row id)", !/^[a-z0-9]{8,40}$/i.test(reviewFixtures().seal.id), reviewFixtures().seal.id);

  // One "Today kept" per run: the detector's T1 is not chimed again.
  const t2 = makeEvent("domain-level", "row1", { eyebrow: "Domain", title: "Probability reached level 7", numeral: { from: 6, to: 7 } });
  const t1 = makeEvent("day-kept", "t1:day:2026-10-01", { eyebrow: "Day kept", title: "Day 24 kept", numeral: { from: 23, to: 24 } });
  const t3 = makeEvent("title", "row3", { eyebrow: "Title", title: "Adept", numeral: { from: 9, to: 10 } });
  check(
    "t1: a detector's day-kept T1 is ignored (the runner owns the chime); T2 and T3 are queued",
    celebrationRoute(t1) === "ignore" && celebrationRoute(t2) === "enqueue" && celebrationRoute(t3) === "enqueue"
  );
  check(
    "t1: of the returned T1 the review page plays a new level only (an answer, an override and the boss verdict all go through queueMoments)",
    !/\bchime\(/.test(view) && !/ev\.tier === 1/.test(view) && (view.match(/celebrationRoute\(ev\) === "enqueue"/g) ?? []).length === 1 && /playSmall\(celebrations\.filter\(\(ev\) => ev\.kind === "level-up"\)\)/.test(view) && (view.match(/queueMoments\(/g) ?? []).length >= 3
  );
  const fx = reviewFixtures();
  const withT1 = (i: number, evs: CelebrationEvent[]): CardResult => ({ ...fx.results[i], result: { ...fx.results[i].result, streakSecured: i === 0, celebrations: evs } });
  // The day's number is the one Now and Today print (MomentumView.days), never the detector's days in a row.
  const week = (over: Partial<DaysView> = {}): DaysView => ({ total: 11, todayDone: false, dots: (["done", "missed", "done", "open", "ahead", "ahead", "ahead"] as const).map((state, i) => ({ day: addDays("2026-09-28", i), state })), count: 2, need: { bronze: 3, silver: 5, gold: 6 }, medal: null, missedBefore: [], canSetAside: [], awayToday: false, ...over });
  const day12 = dayAfterOf([withT1(0, [t1])], week());
  check(
    "day: the first deed of the day makes Day 11 Day 12, today's dot done and the medal it reaches, whatever the detector counted",
    day12?.total === 12 && day12.todayDone && day12.count === 3 && day12.medal === "bronze" && day12.dots[3].state === "done" && eq(daysWithToday(week({ todayDone: true })), week({ todayDone: true }))
  );
  const later = { ...fx.results[1], result: { ...fx.results[1].result, streakSecured: false, celebrations: [] } };
  check(
    "day: no day on the recap when the day already had a deed (a run can be one), when this session was not the first, or when it couldn't be read",
    dayAfterOf([withT1(0, [])], week({ todayDone: true })) === null && dayAfterOf([later], week()) === null && dayAfterOf([withT1(0, [])], null) === null
  );
  // What a session pays: the price the server kept with each right answer, as far as the day still takes cards.
  const won = fx.results.filter((r) => r.result.correct && r.result.outcome.outcome === "advanced");
  const paid = won.reduce((n, r) => n + (r.result.outcome.outcome === "advanced" ? r.result.outcome.levelXp : 0), 0);
  const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 1e-9;
  const pay = (cardsToday: number, results: readonly CardResult[] = fx.results) => sessionPayOf(results, { view: levelOf(210, 20 + cardsToday), track: 20 });
  check("pay: the stored price of each right answer, not its review points, and nothing for a miss", paid > 0 && near(pay(0)?.xp, paid) && pay(0)?.full === false && pay(0, [later].filter((r) => !r.result.correct))?.xp === 0, String(paid));
  check("pay: near the day's 60 it gives only the room left, at 60 nothing, and says so both times", near(pay(CARD_DAY_MAX - paid / 2)?.xp, paid / 2) && pay(CARD_DAY_MAX - paid / 2)?.full === true && pay(CARD_DAY_MAX)?.xp === 0 && pay(CARD_DAY_MAX)?.full === true && sessionPayOf(fx.results, null) === null);
  // As the server counts it: the price on every REVIEW row, one got right after a miss in the same session included.
  const relearned = { ...fx.results.find((r) => r.result.correct && r.result.outcome.outcome === "advanced")! };
  relearned.card = { ...relearned.card, retry: true };
  check("pay: a missed card got right at the end of the session, or in a session of retries alone, counts what it was paid", near(pay(0, [relearned])?.xp, (relearned.result.outcome.outcome === "advanced" ? relearned.result.outcome.levelXp : 0)) && (pay(0, [relearned])?.xp ?? 0) > 0);
  const afterOne = levelAfter({ view: levelOf(210, 20), track: 20 }, fx.results);
  check("pay: the next session on the same page starts where this one ended, with less room", near(afterOne?.view.xp, 210 + paid) && near(afterOne?.view.today, 20 + paid) && afterOne?.track === 20);

  // The dock guard: a key aimed at a toast or a Seal in the shared dock never skips a result.
  const runner = code(read("src/components/workspace/ReviewRunner.tsx"));
  check("keys: the runner ignores keys from the capture sheet and the toast/Seal dock", /target\.closest\("\[data-capture-ui\], \.dock"\)/.test(runner));

  // One loadout strip: L4's, rendered on the server and handed to the hub.
  const hub = code(read("src/components/workspace/ReviewHub.tsx"));
  const page = code(read("src/app/review/page.tsx"));
  const clientFiles = readdirSync(join(ROOT, "src/components/workspace"))
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => `src/components/workspace/${f}`);
  check("strip: the hub has no loadout strip of its own", !/function LoadoutStrip/.test(hub) && !/rv-strip/.test(read("src/components/workspace/review.css")));
  check(
    "strip: the page renders L4's LoadoutStrip from the progression it already read",
    /import \{ LoadoutStrip \} from "@\/components\/skills\/LoadoutStrip"/.test(page) && /<LoadoutStrip slots=\{progression\.loadout\.map\(/.test(page) && /loadoutStrip=\{loadoutStrip\}/.test(page)
  );
  check("strip: no client component in the review route imports it (that module reaches Prisma)", clientFiles.every((f) => !/from "@\/components\/skills\/LoadoutStrip"/.test(code(read(f)))));
  check("effects: boons (held) and penalties (owed) sit in one 'In effect on a review' card", /In effect on a review/.test(hub) && (hub.match(/tone="owed"/g) ?? []).length === 1 && /<Chip tone="held" icon="star">/.test(hub));

  // Errors are ink, never --owed (which reports debt only).
  const css = read("src/components/workspace/review.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const alertRule = css.match(/\.rv-alert \{[^}]*\}/)?.[0] ?? "";
  check("errors: .rv-alert is ink at weight 600, with no --owed", alertRule.length > 0 && !/--owed/.test(alertRule) && /color: var\(--ink-0\)/.test(alertRule) && /font: 600/.test(alertRule));
  check("seal: the in-panel Seal's wrapper is a grid, so the card is a block box whatever its modifier class computes to", /\.rv-seal \{[^}]*display: grid/.test(css));

  // /workspace: a real HTTP redirect before any render (a page-level redirect() under the root
  // loading.tsx can stream as a meta refresh instead).
  const hop = workspaceRedirect(new Request("http://app.test/workspace?view=run"));
  check(
    "redirect: /workspace is a route handler answering 308 → /review, query kept, with no page beside it",
    hop.status === 308 && hop.headers.get("location") === "http://app.test/review?view=run" && !existsSync(join(ROOT, "src/app/workspace/page.tsx")),
    `${hop.status} ${hop.headers.get("location")}`
  );

  // Truncated titles carry their full text.
  check("truncation: every ellipsised idea title carries a title attribute", /<b title=\{i\.title\}>/.test(hub) && /<b title=\{b\.title\}>/.test(recap) && /<td title=\{r\.title\}>/.test(recap));

  // Buttons: the lane's full-width actions (Start review, Check answer, Next card, Back to Today) are <Button block>.
  // A bare `block` class is Tailwind's display:block utility, which stacked the icon over the label.
  const laneTsx = laneFiles().filter((f) => /\.tsx$/.test(f));
  const blockProp = laneTsx.filter((f) => /<Button\b[^>]*\sblock[\s>]/.test(code(read(f))));
  const button = code(read("src/components/ui/Button.tsx"));
  check(
    "buttons: <Button block> renders .btn-block, never Tailwind's .block",
    blockProp.length >= 5 && /block && "btn-block"/.test(button) && !/block && "block"/.test(button),
    blockProp.join(", ")
  );
}

// ── 9. Review fatigue (P30) ─────────────────────────────────────────────────
{
  const srs = code(read("src/lib/srs.ts"));
  const apply = srs.slice(srs.indexOf("export async function applyReviewResult"), srs.indexOf("export async function degradeOverdueIdeas"));
  const late = apply.slice(apply.indexOf("after(async () => {\n    if (lateOutcome)"));
  check(
    "fatigue (P30): the day's check runs in the after() that writes a miss's row, after it and before the study tasks, for every landed answer",
    late.indexOf("await recordActivity(") < late.indexOf("await applyReviewFatigue(prisma, userId, now)") &&
      late.indexOf("await applyReviewFatigue(prisma, userId, now)") < late.indexOf("autoCompleteStudyTasks(userId, now)") &&
      /if \(landed\) \{\s*await applyReviewFatigue\(prisma, userId, now\)\.catch\(/.test(late)
  );
  const hub = code(read("src/components/workspace/ReviewHub.tsx"));
  const view = code(read("src/components/workspace/WorkspaceView.tsx"));
  const fixtures = code(read("src/app/dev/style/review/ReviewFixtures.tsx"));
  const fx = reviewFixtures();
  check(
    "fatigue (P30): the hub's Fatigue breaker card follows the effects card, only with the page's prop, and adds no penalty tone (one tone=\"owed\")",
    /export function FatigueNote\(\{ fatigue \}: \{ fatigue: FatigueSummary \}\)/.test(hub) &&
      /<EffectsCard effects=\{effects\} \/>\s*\{fatigue && <FatigueNote fatigue=\{fatigue\} \/>\}/.test(view) &&
      (hub.match(/tone="owed"/g) ?? []).length === 1
  );
  check(
    "fatigue (P30): /dev/style/review shows the card at rest (142 answers) and in effect (its FATIGUED row among the penalties)",
    /<FatigueNote fatigue=\{data\.fatigue\} \/>/.test(fixtures) && /<FatigueNote fatigue=\{data\.fatigued\.fatigue\} \/>/.test(fixtures) && fx.fatigue.answers === 142 && fx.fatigue.until === null && fx.fatigued.fatigue.until !== null && fx.fatigued.penalty.kind === "FATIGUED"
  );
}

// ── 10. Reveal and rate (2026-12-27) ────────────────────────────────────────
{
  // The session's order.
  const card = (id: string, level: number, overdueDays = 0) => ({ id, level, overdueDays });
  const old = Array.from({ length: 20 }, (_, i) => card(`o${String(i).padStart(2, "0")}`, 2 + (i % 7), i));
  const fresh = Array.from({ length: 9 }, (_, i) => card(`n${i}`, 1, i));
  const all = [...fresh, ...old];
  const order = sessionOrder(all, "2026-12-27:ALL");
  const batch = (k: number) => order.slice(k * SESSION_CARDS, (k + 1) * SESSION_CARDS);
  const ones = (cards: { level: number }[]) => cards.filter((c) => c.level === 1).length;
  check("session: 15 cards, the quest's size", SESSION_CARDS === 15 && SESSION_CARDS === REVIEW_QUEST_CARDS);
  check("session order: the same day gives the same order, another day another", eq(order, sessionOrder([...all].reverse(), "2026-12-27:ALL")) && !eq(order, sessionOrder(all, "2026-12-28:ALL")));
  check("session order: every card once", order.length === all.length && new Set(order.map((c) => c.id)).size === all.length);
  check("session order: the first session is 12 older cards and 3 level-1 cards", ones(batch(0)) === 3 && batch(0).length === 15);
  const top12 = [...old].sort((a, b) => b.level - a.level || b.overdueDays - a.overdueDays || (a.id < b.id ? -1 : 1)).slice(0, 12);
  check("session order: its older cards are the highest levels, then the longest overdue", eq(batch(0).filter((c) => c.level > 1).map((c) => c.id).sort(), top12.map((c) => c.id).sort()));
  check("session order: either side fills in when the other is short", ones(batch(1)) === 6 && batch(1).length === 14 && sessionOrder(fresh, "x").length === 9 && sessionOrder(old, "x").length === 20 && ones(sessionOrder([...old.slice(0, 2), ...fresh], "x").slice(0, 11)) === 9);
  check("hub: '15 ready' and what waits behind it, never the backlog's size first", eq(readyOf(55), { ready: 15, later: 40 }) && eq(readyOf(4), { ready: 4, later: 0 }) && eq(readyOf(0), { ready: 0, later: 0 }));

  // The grade outbox.
  const grade = (key: string, ideaId = key, self: "got" | "not-yet" = "got") => ({ key, ideaId, self });
  const rate = (s: OutboxState, key: string, now = 0, hold = true, ideaId = key) => outboxReduce(s, { type: "rate", grade: grade(key, ideaId), now, hold });
  let s = rate(EMPTY_OUTBOX, "a", 1000);
  check("outbox: a rating is held, and nothing is sent while it is", heldOf(s)?.key === "a" && nextToSend(s, 1000) === null && waitingOf(s) === 0 && HOLD_MS === 4000);
  check("outbox: Undo drops the held rating, with nothing sent", outboxReduce(s, { type: "undo" }).items.length === 0);
  s = rate(s, "b", 2000);
  check("outbox: the next rating lets the last one go", heldOf(s)?.key === "b" && nextToSend(s, 2000)?.key === "a" && outboxReduce(s, { type: "undo" }).items.map((g) => g.key).join() === "a");
  s = outboxReduce(s, { type: "release" });
  check("outbox: the timer, a page hide or the run's end lets the held one go; the last card is never held", heldOf(s) === null && waitingOf(s) === 2 && heldOf(rate(EMPTY_OUTBOX, "z", 0, false)) === null);
  const a1 = outboxReduce(s, { type: "unavailable", key: "a", now: 0 });
  const a2 = outboxReduce(a1, { type: "unavailable", key: "a", now: 0 });
  const a3 = outboxReduce(a2, { type: "unavailable", key: "a", now: 0 });
  const a4 = outboxReduce(a3, { type: "unavailable", key: "a", now: 0 });
  check("outbox: no reply waits 2 s, 10 s, then every 60 s, and keeps the rating", eq(RETRY_MS, [2000, 10_000, 60_000]) && eq([a1, a2, a3, a4].map((x) => x.waitUntil), [2000, 10_000, 60_000, 60_000]) && a4.items.length === 2);
  check("outbox: sent in order, not before the wait is over, and at once when back online", nextToSend(a1, 1999) === null && nextToSend(a1, 2000)?.key === "a" && nextToSend(outboxReduce(a4, { type: "wake" }), 0) !== null);
  check("outbox: one that keeps being refused steps behind the others, and never past the same idea's own", nextToSend(a3, 60_000)?.key === "b" && nextToSend({ ...a3, items: a3.items.map((g) => ({ ...g, ideaId: "same" })) }, 60_000)?.key === "a");
  const done = outboxReduce(a2, { type: "settled", key: "a" });
  check("outbox: a reply (saved, saved before, not due or gone) takes it out and ends the wait", eq(done.items.map((g) => g.key), ["b"]) && done.waitUntil === 0 && done.fails === 0);
  const back = outboxReduce(EMPTY_OUTBOX, { type: "load", items: parseOutbox(JSON.stringify([...rate(EMPTY_OUTBOX, "k1").items, { bad: 1 }, null])) });
  check("outbox: a reload sends what was left, the held one too; a broken store reads as empty", eq(back.items.map((g) => [g.key, g.held]), [["k1", false]]) && nextToSend(back, 0)?.key === "k1" && parseOutbox("{").length === 0 && parseOutbox(null).length === 0);
  const hook = code(read("src/components/workspace/use-grade-outbox.ts"));
  check(
    "outbox: every other code leaves it silently, and only 'unavailable' (or no reply) is kept",
    /!reply\.ok && reply\.code === "unavailable" \? \{ type: "unavailable"/.test(hook) && /: \{ type: "settled", key: g\.key \}/.test(hook) && /addEventListener\("pagehide", releaseGrades\)/.test(hook) && /addEventListener\("online", wake\)/.test(hook)
  );

  // The run's marks.
  const fx = reviewFixtures();
  const c = fx.recall.cards[0];
  const m = (correct: boolean, i: number, cardId = c.id): Mark => ({ cardId, correct, key: `k${i}` });
  const misses = Array.from({ length: SESSION_RETURNS_MAX + 1 }, (_, i) => m(false, i));
  const others = Array.from({ length: 8 }, (_, i) => ({ ...c, id: `o${i}` }));
  const after = (marks: Mark[], correct: boolean) => lineAfter(lineOf([c, ...others], []), marks, c, { correct }).queue.length - 9;
  check("rating: Not yet brings the card back at the end, up to three times; Got it never", after(misses.slice(0, 1), false) === 1 && after(misses, false) === 0 && after([m(true, 0)], true) === 0);
  const wide = lineOf([c, ...others], []);
  check("rating: the button says which ('Again at the end', 'Retry at the end' with no gap for it, then 'Back tomorrow')", comebackOf(wide, [], c.id) === "again" && comebackOf(wide, misses.slice(0, 2), c.id) === "again" && comebackOf(wide, misses.slice(0, 3), c.id) === "tomorrow" && comebackOf(lineOf([c], []), [], c.id) === "later" && notYetLineOf("again") === "Again at the end" && notYetLineOf("later") === "Retry at the end" && notYetLineOf("tomorrow") === "Back tomorrow");
  const ws = code(read("src/components/workspace/WorkspaceView.tsx"));
  check("undo: taking a Not yet back restores the line from before it, spares included", /\.\.\.\(cur\.before\?\.key === m\.key \? cur\.before\.line : \{\}\), before: null/.test(ws));
  check("retry: what a run leaves unasked can be asked again today, on every way out (recap, hub, another page)", (ws.match(/leaveRetries\((today, r|at\.today, runRef\.current)\);/g) ?? []).length === 3 && leftToRetry({ ...lineAfter(lineOf([c], []), [m(false, 0)], c, { correct: false }), marks: [m(false, 0)] }).length === 1);
  check("retry: the recap offers it as a choice, and says the cards otherwise come back tomorrow", /Retry \{retryCount\} now/.test(read("src/components/workspace/SessionComplete.tsx")) && /they come back tomorrow/.test(read("src/components/workspace/SessionComplete.tsx")));
  const t = sessionTallyOf([], [m(true, 0, "x"), m(false, 1, "y"), m(true, 2, "y"), { ...m(true, 3, "z"), unsure: true }]);
  check("recap: the counts read the marks, so a rating still saving is counted; one saved before is not claimed", t.cards === 2 && t.firstTry === 1 && t.relearned === 1 && t.notYet === 0);
  check("quest: never behind the cards answered here", questShown({ done: 3, target: 15 }, [], [m(true, 0), m(true, 1, "y")]).done === 5 && answeredOf([m(true, 0)])[0].card.id === c.id);

  const redo = [m(false, 0), { ...m(true, 1), retry: true }];
  check("quest: a card counts once, however often it is asked; a retry of an earlier miss adds none", newCardsOf(redo) === 1 && newCardsOf(redo.slice(1)) === 0 && questShown({ done: 3, target: 15 }, [], redo).done === 4);
  const redone = sessionTallyOf([], redo.slice(1));
  check("recap: a session of retries reads as relearned, never as first tries", redone.cards === 0 && headlineOf(redone) === "1 of 1 relearned" && headlineOf(t) === "2 cards. 1 right." && eq(sessionFirstTry(redo), { right: 0, cards: 1 }));
  check("outbox: a rating goes out with the time it was given", /at: g\.at/.test(hook));

  // Multiple choice: the same options, in the day's own order.
  const opts = ["a", "b", "c", "d", "e"];
  const shown = optionsShown(opts, "idea1", "2026-12-27");
  check("options: the same set, stable for the card and the day, moved by either", eq([...shown].sort(), opts) && eq(shown, optionsShown(opts, "idea1", "2026-12-27")) && ["2026-12-28", "2026-12-29", "2026-12-30"].some((d) => !eq(shown, optionsShown(opts, "idea1", d))));
  const runner = code(read("src/components/workspace/ReviewRunner.tsx"));
  const session = code(read("src/components/workspace/SessionCard.tsx"));
  check("options: the buttons and the number keys read the one order", /optionsShown\(multiOptionsOf\(card\), card\.id, today\)/.test(runner) && /optionsShown\(multiOptionsOf\(card\), card\.id, today\)/.test(session));

  // The answer side.
  check("back: a plain answer keeps its line breaks; a cloze, an order and a list are lines; one line is not a list", backLinesOf("SHORT", "q", "one\ntwo").lines[0].includes("\n") && eq(backLinesOf("CLOZE", "[1] [2]", '["a","b"]'), { lines: ["a", "b"], list: "numbered", math: false }) && backLinesOf("LIST", "{}", '["a","b"]').list === "bullets" && backLinesOf("CLOZE", "[1]", '["a"]').list === "none" && backLinesOf("FORMULA", "q", "$x$").math);
  check("back: a number carries its unit; a diagram's labels follow its markers", backLinesOf("NUMERIC", '{"prompt":"p","unit":"kg"}', '{"value":9,"tolerance":0}').lines[0] === "9 kg" && eq(backLinesOf("DIAGRAM", '{"image":"","hotspots":[{"id":"h2"},{"id":"h1"}]}', '{"h1":"one","h2":"two"}').lines, ["two", "one"]));
  const at = (d: string) => new Date(`${d}T10:00:00+10:00`);
  check("back: the why and the notes never repeat the answer; notes are newest first", backWhyOf("The  Answer.", ["the answer"]) === null && backWhyOf("Because.", ["x"]) === "Because." && eq(backNotesOf([{ payload: "old", createdAt: at("2026-09-01") }, { payload: "x.", createdAt: at("2026-09-02") }, { payload: "new", createdAt: at("2026-09-03") }], ["X"]).map((n) => n.text), ["new", "old"]));

  // When it comes back: srs.ts's own plan, never a guess.
  const now = at("2026-12-27");
  const rules = { intervalMultiplier: 1, graceExtraDays: 0, extraStrikes: 0 };
  const idea = (over: Partial<ReturnIdea> = {}): ReturnIdea => ({ id: "i1", level: 2, cleanStreak: 0, cycleMissed: false, ease: 1, failedAttempts: 0, dueDate: at("2026-12-27"), lapseDay: null, graceEndsAt: null, ...over });
  let exact = true;
  for (const level of [1, 2, 3, 8, 9, 10, 11, 12]) {
    const i = idea({ level, cleanStreak: level >= 8 ? 1 : 0 });
    if (returnsOf(i, [], now, rules).gotDay !== dayKeyOf(passPlanOf(i, now, 1, 0).dueDate)) exact = false;
  }
  check("return: outside the spread levels, the day under Got it is the day the write sets", exact);
  const spread = [4, 5, 6].map((level) => returnsOf(idea({ level }), [], now, rules));
  check("return: a rise to level 5, 6 or 7 is spread when written, so no day is promised, only about how long", spread.every((r) => r.gotDay === null && r.gotAbout !== null && r.gotAbout > 0));
  const lapsed = idea({ level: 3 });
  const relearnt = passPlanOf({ ...lapsed, ...strikeDataOf(lapsed, now) }, now, 1, 0);
  check("return: after a Not yet, the relearn's own day", returnsOf(lapsed, [], now, rules).againDay === dayKeyOf(relearnt.dueDate));
  const edge = idea({ level: 9, failedAttempts: 1 });
  const low = dayKeyOf(passPlanOf({ ...edge, ...degradeDataOf(edge, now, 0) }, now, 1, 0).dueDate);
  const again = returnsOf(edge, [], now, rules).againDay;
  check("return: a Not yet that may cost a level or spend a ward gives a day only when both agree", again === null || again === low);
  check("return: a Not yet is judged with the emblem's extra day of grace, as the write judges it", /missKindOf\(idea, now, [^;]*, runs, rules\.graceExtraDays\);/.test(code(read("src/app/review/next-return.ts"))) && /missKindOf\(idea, now, [^;]*, modifiers\.graceExtraDays\);/.test(code(read("src/lib/srs.ts"))));
  const fell = idea({ level: 1, dueDate: at("2026-10-20") });
  const keys = [3, 2].map((l) => forgetDedupeKey(fell.id, fell.dueDate, l));
  check("return: levels the nightly job took come back first and rise no further, as the write gives them back", returnsOf(fell, keys, now, rules).gotDay === dayKeyOf(passPlanOf({ ...fell, level: 3 }, now, 1, 0, true).dueDate));
  check("return: its words", gotLineOf("2026-12-28", null, "2026-12-27") === "Back tomorrow" && gotLineOf("2027-01-08", null, "2026-12-27") === "Back Fri 8 Jan" && gotLineOf(null, 18, "2026-12-27") === "In about 3 weeks" && gotLineOf(null, 12, "2026-12-27") === "In about 12 days" && gotLineOf(null, null, "2026-12-27") === null && gotLineOf("2028-02-01", null, "2026-12-27") === "Back 1 Feb 2028");

  // What a rating pays, and what the server refuses.
  const action = code(read("src/app/actions/review.ts"));
  const submit = action.slice(action.indexOf("export async function submitReview"), action.indexOf("export interface OverrideReviewInput"));
  const p = reviewPayout(5, 0, COMBO_CAP, 1.2);
  check("self: Got it pays the level's base at your yield with combo x1.00", p.comboMultiplier === 1 && Math.abs(p.total - p.base * 1.2) < 1e-9 && /const paidCombo = input\.self \? 0 : combo;/.test(submit) && /applyReviewResult\(idea\.id, passed, now, paidCombo,/.test(submit));
  check("self: neither rating moves the combo (it comes back as it was sent)", /const nextCombo = input\.self \? combo : outcome\.nextCombo;/.test(submit) && /next: nextCombo,/.test(submit));
  check("self: the rating replaces the verdict and nothing else, and is refused for a multiple choice before any write", /const passed = input\.self \? input\.self === "got" : correct;/.test(submit) && submit.indexOf('throw new Error("Choose an option.")') > 0 && submit.indexOf('throw new Error("Choose an option.")') < submit.indexOf("applyReviewResult("));
  check("due: a card that is neither due nor waiting for today's retry is refused before any write", /if \(!isDue\(idea\.dueDate, now\) && !\(idea\.cycleMissed && lapsedJustNow\(idea, now\)\)\) throw new NotDueError\(idea\.id\);/.test(submit) && submit.indexOf("NotDueError(") < submit.indexOf("applyReviewResult("));
  const rc = action.slice(action.indexOf("export async function reviewCard"));
  check("reviewCard: always guards the due date, keys a rating 'self:<uuid>', and names what a repeat found", /guardDue: true/.test(rc) && /self \? `self:\$\{input\.answerKey\}` : input\.answerKey/.test(rc) && /code: "not-due"/.test(rc) && /code: "gone"/.test(rc) && (rc.match(/await savedReply\(\)/g) ?? []).length === 3 && /code: "unavailable"/.test(rc));
  const lb = action.slice(action.indexOf("export async function loadBacks"), action.indexOf("export type ReviewCardReply"));
  check("loadBacks: never a multiple choice, at most 60 ids, one read wave, throws nothing", /questionType: \{ not: "MULTI" \}/.test(lb) && /BACKS_MAX = 60/.test(action) && (lb.match(/await /g) ?? []).length === 1 && /return \{ ok: false \};/.test(lb));
  check("answers: only loadBacks and the two results read an answer to send it", (action.match(/idea\.answer\b/g) ?? []).length === 4);

  // Where a rating is offered.
  const view = code(read("src/components/workspace/WorkspaceView.tsx"));
  check("encounters stay checked: no reveal-and-rate wiring, and no answer side is read for one", /run\.boss\s*\? null\s*: \{\s*scope: [^\n]*\s*backs: backs\.byId/.test(view) && /mode === "run" && run && !run\.boss && !backs\.failed/.test(view) && /const rated = recall != null && card != null && card\.questionType !== "MULTI"/.test(runner));
  check("runner: no combo, quest or points while a card is asked", !/rv-combo|rv-tally|Quest \{|comboView/.test(runner));
  check("runner: a double tap can neither rate a fresh answer nor open a fresh card (220 ms)", /const ARM_MS = 220;/.test(runner) && (runner.match(/settled\(\)/g) ?? []).length === 3);
  check("view: one tap in: ?view=run opens a run even while the hub is on screen", /if \(!wasIn && view === "run" && mode === "hub"\)/.test(view));
  const recall = code(read("src/components/workspace/RecallCard.tsx"));
  check("recall: the whole page shows the answer, a real button says so, and the answer region takes focus", /Tap anywhere for the answer/.test(recall) && /role="region" aria-label="Answer" tabIndex=\{-1\}/.test(recall) && /answerRef\.current\?\.focus\(\{ preventScroll: true \}\)/.test(recall));
  check("recall: beside where the card came from, one quiet link opens its editor and comes back here", /<Link className="rv-from" href=\{fixHref\(card\.id, "review", scope\)\} prefetch=\{false\}>\s*\{FIX_LABEL\}/.test(recall));
  {
    const mk = (id: string, o: Partial<RunCard> = {}) => ({ id, level: 3, questionType: "SHORT", question: id, preview: id, prompt: null, domainName: "D", domainId: "d", fieldName: "F", lastSeenDay: null, overdue: false, ...o }) as RunCard;
    const line = { queue: ["a", "b", "c"].map((id) => mk(id)), spares: [mk("s")], waiting: [mk("w", { retry: true })] };
    const ids = (id: string | null) => {
      const l = leadWith(line, id);
      return [l.queue, l.spares, l.waiting].map((x) => x.map((c) => c.id).join(""));
    };
    check("fix: the card just fixed is asked first, once, wherever it stood; one answered or gone changes nothing", eq([ids("c"), ids("s"), ids("w"), ids("gone"), ids(null)], [["cab", "s", "w"], ["sabc", "", "w"], ["wabc", "s", ""], ["abc", "s", "w"], ["abc", "s", "w"]]));
    check("fix: a run opened with ?card= starts with it", /leadWith\(next, leadCardOf\(params\.get\(LEAD_PARAM\)\)\)/.test(view));
    check("fix: the hub's own way into such a run leaves the card out of the address too", /enter\(next, withoutLead\(window\.location\.search\), true\);/.test(view));
  }
  const forms = code(read("src/components/workspace/FormatAnswer.tsx"));
  check("order: a sequence is kept by place, so a repeated step can be finished", /const \[chosen, setChosen\] = useState<number\[\]>\(\[\]\);/.test(forms) && !/sequence\.includes/.test(forms));
  check("fixtures: /dev/style/review reaches the question, the answer and a held Undo", /"front", "back", "undo"/.test(read("src/app/dev/style/review/states.ts")) && /"front", "back", "undo"/.test(read("scripts/ui-audit.mjs")) && fx.recall.backs[1].notes.length === 2);
}

// ── 11. Leaving, returning, a lost connection and a new day (review round 1, 2026-12-28) ──
{
  const view = code(read("src/components/workspace/WorkspaceView.tsx"));
  const part = (from: string, to: string) => view.slice(view.indexOf(`function ${from}(`), view.indexOf(`function ${to}(`));

  // Back to Review.
  const enter = part("enter", "start");
  check(
    "leave: only a run that added a history entry is left with Back; one that took the recap's place keeps what it had",
    /if \(replace\) window\.history\.replaceState\(null, "", query\);\s*else \{\s*window\.history\.pushState\(null, "", query\);\s*pushedRef\.current = true;\s*\}/.test(enter) && (enter.match(/pushedRef\.current = true/g) ?? []).length === 1,
    enter
  );
  check("leave: with nothing of Review's behind it, the X shows the hub in place", /if \(pushedRef\.current\) \{\s*window\.history\.back\(\);\s*return;\s*\}\s*window\.history\.replaceState\(null, "", pathname\);\s*toHub\(\);/.test(part("backToHub", "claimBoon")));

  // A new day.
  check("new day: the hub refreshes itself once its day is over; a run, a recap and an offline page hold it", /useDayTurn\(today, mode !== "hub" \|\| !online\);/.test(view));
  const guarded = ["start", "startNext", "startRetry", "reviewTopic", "challenge"].filter((f) => !new RegExp(`function ${f}\\([^)]*\\) \\{\\s*if \\((?:pendingBoss \\|\\| )?dayOver\\(\\)\\) return`).test(view));
  check("new day: every way to start a run asks first whether the page's day is over", guarded.length === 0 && /next\.queue\.length > 0 && !dayOver\(\)/.test(view) && /const stale = runRef\.current != null && dayOver\(\);/.test(view), guarded.join(", "));
  const over = part("dayOver", "toHub");
  check("new day: it asks for the new day and says so, once per day, so a wrong clock can't block a review", /if \(now <= today \|\| \(askedDayRef\.current === now && !refreshing\)\) return false;/.test(over) && /refresh\(\);/.test(over) && /A new day started at 04:00/.test(over));

  // A refresh without a server.
  const refresher = code(read("src/components/workspace/use-refresh.ts"));
  check(
    "offline: leaving a session never refreshes blindly; the refresh waits for the ratings to be saved and for the server to answer",
    /useRefresh\(\(mode === "hub" \|\| \(mode === "run" && run\?\.behind === true\)\) && outbox\.waiting === 0\)/.test(view) && !/router\.refresh\(\)/.test(part("toHub", "enter")) && /refresh\(\);/.test(part("toHub", "enter")) && (refresher.match(/router\.refresh\(\)/g) ?? []).length === 1 && /if \(!live \|\| !up\) return;\s*setWanted\(false\);\s*start\(\(\) => router\.refresh\(\)\);/.test(refresher)
  );
  check("offline: it looks again when the network or the page comes back, and every 30 s", /addEventListener\("online", onLook\)/.test(refresher) && /addEventListener\("visibilitychange", onLook\)/.test(refresher) && /setInterval\(onLook, REFRESH_LOOK_MS\)/.test(refresher) && /REFRESH_LOOK_MS = 30_000/.test(refresher) && existsSync(join(ROOT, "public/sw.js")));

  // "Next: 7 tomorrow".
  const T = "2026-12-28";
  const ids = (...x: string[]) => x.map((id) => ({ id }));
  const next = (o: Partial<Parameters<typeof nextDueOf>[0]>) => nextDueOf({ page: null, retries: [], due: [], answered: () => true, returns: new Map(), today: T, ...o });
  check("next: two missed cards come back before what the page had scheduled", eq(next({ page: { days: 3, count: 5 }, due: ids("a", "b"), returns: new Map([["a", "2026-12-29"], ["b", "2026-12-29"]]) }), { label: "tomorrow", count: 2 }));
  check("next: they are added to what was already due that day; a later one is not", eq(next({ page: { days: 1, count: 5 }, due: ids("a", "b", "c"), returns: new Map([["a", "2026-12-29"], ["b", "2026-12-29"], ["c", "2026-12-30"]]) }), { label: "tomorrow", count: 7 }));
  check("next: a level 1 card answered right comes back in 2 days", eq(next({ due: ids("a"), returns: new Map([["a", "2026-12-30"]]) }), { label: "in 2 days", count: 1 }));
  check("next: a card still to retry is due tomorrow until it is relearned", eq(next({ retries: ids("r") }), { label: "tomorrow", count: 1 }) && eq(next({ page: { days: 4, count: 1 }, retries: ids("r"), returns: new Map([["r", "2026-12-31"]]) }), { label: "in 3 days", count: 1 }));
  check("next: a day not known yet gives no figure, and an unanswered card or one off the list is left out", next({ page: { days: 1, count: 5 }, due: ids("a"), returns: new Map([["a", null]]) }) === null && next({ page: { days: 1, count: 5 }, due: ids("a") }) === null && eq(next({ page: { days: 1, count: 5 }, due: ids("a"), answered: () => false, returns: new Map([["z", "2026-12-29"]]) }), { label: "tomorrow", count: 5 }) && next({}) === null);
  setReturn(T, "a", "2026-12-29");
  addSeen(T, ["a"]);
  leaveToRetry(T, ["a"]);
  const kept = returnsOn(T).get("a");
  setReturn(T, "b", "2026-12-30");
  addSeen(T, ["b"]);
  dropSeen(T, "b");
  check("next: the return days outlive the page, Undo takes one out, and another day starts empty", kept === "2026-12-29" && !returnsOn(T).has("b") && !seenOn(T).has("b") && returnsOn("2026-12-29").size === 0);
  const page = code(read("src/app/review/page.tsx"));
  check("next: the hub and the recap both read it, and the page leaves the cards to retry to it", (view.match(/upcoming=\{nextDue\}/g) ?? []).length === 2 && /!isDue\(idea\.dueDate, now\) && !retrying\.has\(idea\.id\)/.test(page) && /scheduledCount=\{notYetDue\.length \+ retries\.length\}/.test(page));
  check("next: every answer path says when its card comes back", (view.match(/setReturn\(today, /g) ?? []).length === 8 && /setReturn\(today, card\.id, result\.nextDueDay\);/.test(view) && /setReturn\(today, grade\.ideaId, value\.nextDueDay\);/.test(view));
  check("hub: 'No ideas yet' is never said of cards just answered", /scheduledCount=\{scheduledCount \+ cardsIn\(fields, ALL_FIELDS\)\.filter\(\(c\) => seenIds\.has\(c\.id\) && !toRetryIds\.has\(c\.id\)\)\.length\}/.test(view));

  // "I was right", Try again, and the verdict.
  const runner = code(read("src/components/workspace/ReviewRunner.tsx"));
  const panel = code(read("src/components/workspace/ResultPanel.tsx"));
  check("override: nothing moves on while it is on its way, by button or by key", /if \(override\?\.busy\) return;\s*setOverride\(null\);/.test(part("next", "requestExit")) && /onClick=\{onNext\} disabled=\{overriding\}>/.test(panel) && /aria-disabled=\{overriding \|\| undefined\}/.test(panel));
  check("try again: the answer that got no reply is sent again, under its own key", /attemptRef\.current = \{ at, key, sent: \{ answer: userAnswer, display, picked \} \};/.test(view) && /answer\(sent\.answer, sent\.display, sent\.picked\)/.test(part("resend", "passOver")) && /onClick=\{onResend \?\? onRetry\}/.test(runner) && /onResend=\{resend\}/.test(view) && /if \(showing\) onRetry\(\);/.test(runner));
  check("try again: it takes the focus, and steps aside once the answer is changed", /if \(phase\.kind === "error"\) againRef\.current\?\.focus\(\);/.test(runner) && /onInput=\{\(\) => \{\s*if \(phase\.kind === "error"\) onRetry\(\);/.test(runner));
  const judge = part("judge", "wrapUp");
  const bosses = read("src/lib/bosses.ts");
  check("verdict: one with no reply can be sent again, from the same marks, one at a time; one refused can't", /"unreached" in res/.test(judge) && /verdict: unsent \? "unsent" : null/.test(judge) && /if \(!boss \|\| judgingRef\.current\) return;/.test(judge) && /onClick=\{\(\) => judge\(run, true\)\}/.test(view));
  check("verdict: sent twice, it is said to be saved, in the server's own two refusals; any other is passed on", VERDICT_KEPT.length === 2 && VERDICT_KEPT.every((w) => bosses.includes(`why: "${w}"`) && /already saved/.test(verdictNoteOf(w, true)) && verdictNoteOf(w, false) === w) && verdictNoteOf("Other.", true) === "Other.");
  check("encounter: a late reply never opens a run on another page, or over one already going", /if \(!mountedRef\.current\) return;/.test(part("challenge", "setPhase")) && /if \(runRef\.current\) return;/.test(part("challenge", "setPhase")));

  // The recap's focus, and what leaving says.
  const recap = code(read("src/components/workspace/SessionComplete.tsx"));
  check("recap: its result takes the focus, with no ring", /headRef\.current\?\.focus\(\{ preventScroll: true \}\)/.test(recap) && /<h1 id="rv-rc-h" ref=\{headRef\} tabIndex=\{-1\}>/.test(recap) && /\.rv-rc-hero h1 \{ outline: 0;/.test(read("src/components/workspace/review.css")));
  check("leave: a miss or an unsaved answer is never called saved and paid", !/saved and paid/.test(view) && /outbox\.stalled \? ` \$\{waitingLine\(outbox\.waiting\)\}` : ""/.test(view));
}

// ── 12. A page that fell behind (review round 2, 2026-12-28) ────────────────
/**
 * The real WorkspaceView, its hooks run by scripts/_hooks.ts, over a stand-in server, browser and router: `due` is what a
 * read finds, so a test can do cards on another device. Every test uses cards of its own: what this tab answered is kept
 * for the day.
 */
async function workspaceChecks(): Promise<void> {
  const today = todayKey();
  const tomorrow = addDays(today, 1);
  const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

  // The server.
  let due: { id: string; field: string }[] = [];
  let doneToday = 0;
  let rightToday = 0;
  let reads = 0;
  const realNow = Date.now;
  let clock = realNow();
  let lostReply = false;
  const gone = new Set<string>();
  const saved = new Set<string>();
  const result = { ...reviewFixtures().results[0].result, celebrations: [], streakSecured: false, nextDueDay: addDays(today, 3) };
  const actions = {
    loadBacks: async (ids: string[]) => (await tick(0), { ok: true, backs: ids.filter((id) => !gone.has(id)).map((ideaId) => ({ ideaId, lines: ["a"], list: "none", math: false, why: null, notes: [], gotDay: addDays(today, 3), gotAbout: null, againDay: tomorrow, from: { day: today, note: true } })) }),
    reviewCard: async (g: { ideaId: string; answerKey: string; self?: string }) => {
      if (saved.has(g.answerKey)) return { ok: false, code: "recorded", passed: true };
      if (gone.has(g.ideaId)) return { ok: false, code: "gone" };
      if (!due.some((c) => c.id === g.ideaId)) return { ok: false, code: "not-due" };
      due = due.filter((c) => c.id !== g.ideaId);
      doneToday += 1;
      if (g.self === "got") rightToday += 1;
      saved.add(g.answerKey);
      if (lostReply) {
        lostReply = false;
        return { ok: false, code: "unavailable" };
      }
      return { ok: true, value: { ...result, correct: g.self === "got", quest: { done: doneToday, target: 15 } } };
    },
  };
  let daysNow: DaysView | null = null;
  const elsewhere = (ids: string[]) => {
    due = due.filter((c) => !ids.includes(c.id));
    doneToday += ids.length;
    rightToday += ids.length;
  };
  /** A read of the page. */
  const pageNow = () => {
    reads += 1;
    clock += 1;
    const asCard = (c: { id: string; field: string }): RunCard => ({ id: c.id, level: 3, questionType: "SHORT", question: "q", preview: "q", prompt: null, domainName: "D", domainId: "d", fieldName: c.field, lastSeenDay: null, overdue: false });
    const names = [...new Set(due.map((c) => c.field))];
    return {
      fields: names.map((name) => ({ id: `id-${name}`, name, cards: due.filter((c) => c.field === name).map(asCard) })),
      retries: [], totalDue: due.length, bosses: [], upcoming: null, scheduledCount: 9,
      quest: { done: doneToday, target: 15 },
      recall: { today: { right: rightToday, cards: doneToday }, month: { right: rightToday, cards: doneToday } },
      loadedAt: clock, today, days: daysNow, level: null, loadoutStrip: null, effects: { lines: [], boons: [], penalties: [] }, recent: [],
    };
  };
  type Page = ReturnType<typeof pageNow>;
  const daysOf = (todayDone: boolean): DaysView => ({ total: 11, todayDone, dots: Array.from({ length: 7 }, (_, i) => ({ day: addDays("2026-09-28", i), state: i < 3 || (todayDone && i === 3) ? ("done" as const) : i === 3 ? ("open" as const) : ("ahead" as const) })), count: todayDone ? 4 : 3, need: { bronze: 3, silver: 5, gold: 6 }, medal: null, missedBefore: [], canSetAside: [], awayToday: false });

  // The browser and the router.
  const g = globalThis as unknown as Record<string, unknown>;
  const had = ["window", "document"].map((k) => [k, g[k]] as const);
  const hadFetch = globalThis.fetch;
  const online = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let entries = [""];
  const box = new Map<string, string>();
  const storage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
  let shown: ReturnType<typeof mountHooks<Page>> | null = null;
  const win = Object.assign(new EventTarget(), {
    setTimeout, clearTimeout, setInterval, clearInterval, scrollTo: () => undefined, localStorage: storage, sessionStorage: storage,
    history: {
      pushState: (_: unknown, __: string, to: string) => { entries.push(to.startsWith("?") ? to : ""); shown?.again(); },
      replaceState: (_: unknown, __: string, to: string) => { entries[entries.length - 1] = to.startsWith("?") ? to : ""; shown?.again(); },
      back: () => void setTimeout(() => { entries.pop(); shown?.again(); }, 0),
    },
  });
  // Read afresh each time (Object.assign would keep the first address).
  Object.defineProperty(win, "location", { get: () => ({ search: entries[entries.length - 1], pathname: "/review", hash: "" }) });
  const bare = () => ({ style: {}, setAttribute: () => undefined, appendChild: () => undefined, classList: { add: () => undefined, remove: () => undefined }, dataset: {}, textContent: "" });
  const doc = Object.assign(new EventTarget(), { compatMode: "CSS1Compat", visibilityState: "visible", activeElement: null, body: bare(), documentElement: bare(), head: bare(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: bare });
  Object.assign(g, { window: win, document: doc });
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  globalThis.fetch = (async () => new Response(null)) as typeof fetch;
  const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const load = mod._load;
  mod._load = (request, ...rest) => (/app[\\/]actions[\\/]review(\.ts)?$|^@\/app\/actions\/review$/.test(request) ? { ...actions, overrideReview: async () => ({ ok: false, error: "x" }) } : /\.css$/.test(request) ? {} : load.call(mod, request, ...rest));
  try {
    const { WorkspaceView } = await import("../src/components/workspace/WorkspaceView");
    const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
    const { PathnameContext, SearchParamsContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
    const router = { refresh: () => void setTimeout(() => shown?.render(pageNow()), 1), push: () => undefined, replace: () => undefined };
    const contextOf = (ctx: unknown): unknown =>
      ctx === AppRouterContext ? router : ctx === PathnameContext ? "/review" : ctx === SearchParamsContext ? new URLSearchParams(entries[entries.length - 1]) : ((ctx as { _currentValue?: unknown })._currentValue ?? { streak: 0, best: 0, recordResult: () => undefined });
    const open = (page: Page, at = "") => {
      entries = ["", at];
      shown = mountHooks(WorkspaceView as unknown as (p: Page) => unknown, page, contextOf);
    };
    const leave = () => {
      shown?.unmount();
      shown = null;
    };
    const el = (name: string) => elementOf(shown?.tree(), name)?.props as Record<string, never> | undefined;
    const hub = () => el("SessionSummary") as unknown as { dueCount: number; quest: { done: number }; recall: { today: unknown } | null; selected: string; onStart: () => void; onSelect: (f: string) => void } | undefined;
    const run = () => el("ReviewRunner") as unknown as { queue: RunCard[]; index: number; marks: Mark[]; note: string | null; phase: { kind: string }; recall: { scope: unknown; failed: boolean; onShow: () => void; onRate: (s: string) => void; onReload: () => void } } | undefined;
    const recap = () => el("SessionComplete") as unknown as { marks: Mark[]; results: CardResult[]; waiting: number; recall: Parameters<typeof recallTodayLine>[0]; questAfter: { done: number }; onNext: () => void; retryCount: number } | undefined;
    const invites = () => JSON.stringify(shown?.tree(), (k, v) => (k.startsWith("_") ? undefined : v)).includes("day streak");
    const rate = async (self: "got" | "not-yet") => {
      run()!.recall.onShow();
      run()!.recall.onRate(self);
      await tick(1);
    };
    const finishRun = async () => {
      for (let i = 0; i < 40 && run()?.phase.kind === "ask"; i++) await rate("got");
      for (let i = 0; i < 100 && !recap(); i++) await tick();
    };
    const stock = (tag: string, n: number, field = "F") => Array.from({ length: n }, (_, i) => ({ id: `${tag}${String(i).padStart(2, "0")}`, field }));
    const day = (cards: typeof due) => {
      due = cards;
      doneToday = 0;
      rightToday = 0;
    };

    // Back to the hub from an idea opened on the recap.
    day(stock("back", 30));
    let page = pageNow();
    open(page);
    const invitesFirst = invites();
    hub()!.onStart();
    await finishRun();
    const first = recap() && [recap()!.marks.length, recallTodayLine(recap()!.recall)];
    leave();
    const before = reads;
    open(page, "?view=recap");
    const back = hub() && { done: hub()!.quest.done, recall: hub()!.recall?.today, due: hub()!.dueCount };
    const invitesAfter = invites();
    hub()!.onStart();
    await finishRun();
    const both = recap() && recallTodayLine(recap()!.recall);
    leave();
    check("back: the hub, and the session started from it at once, count what was answered before the page was left", eq([first, back, both], [[15, "Recall today 15 of 15"], { done: 15, recall: { right: 15, cards: 15 }, due: 15 }, "Recall today 30 of 30"]), JSON.stringify([first, back, both]));
    day(stock("read", 20));
    page = pageNow();
    open(page);
    hub()!.onStart();
    await tick();
    await rate("got");
    await rate("got");
    leave();
    await tick(20);
    open(page);
    const asIs = hub()!.quest.done;
    const wasRead = reads;
    await tick(30);
    const once = reads - wasRead;
    await tick(30);
    check("back: the hub says nothing of a run of days, before the first answer or after it", !invitesFirst && !invitesAfter, JSON.stringify([invitesFirst, invitesAfter]));
    check("back: a page from before the answers is read again, once", asIs === 2 && once === 1 && reads - wasRead === 1 && before > 0 && hub()!.quest.done === 2 && hub()!.dueCount === 18, JSON.stringify({ asIs, once, after: reads - wasRead, hub: hub()!.quest }));
    leave();
    const fresh = reads;
    open(pageNow());
    await tick(30);
    check("back: a page read after them is not read twice", reads - fresh === 1);
    leave();

    // The day's first deed: a run this morning was it, though no answer knows of the run.
    const firstDeed = (days: DaysView | null) => {
      day(stock("deed", 3));
      daysNow = days;
      open(pageNow());
      hub()!.onStart();
      const n = (el("ReviewRunner") as unknown as { dayIfFirst: number | null }).dayIfFirst;
      leave();
      daysNow = null;
      return n;
    };
    const told = [firstDeed(daysOf(false)), firstDeed(daysOf(true)), firstDeed(null)];
    check("day: the runner is told the day's number, 0 when the day already had a deed, null when the days weren't read", eq(told, [12, 0, null]), JSON.stringify(told));
    const { ReviewRunner } = await import("../src/components/workspace/ReviewRunner");
    const { getLog } = await import("../src/lib/celebrate");
    const heard: string[] = [];
    const plainElement = doc.createElement;
    g.HTMLElement ??= class {};
    doc.createElement = () => Object.defineProperty({ ...bare(), isConnected: true }, "textContent", { set: (t: string) => void (t && heard.push(t)), get: () => "", configurable: true });
    const fixtureRun = reviewFixtures();
    const firstRight = { ...fixtureRun.results[0], result: { ...fixtureRun.results[0].result, streakSecured: true } };
    const playedWith = async (dayIfFirst: number | null, on: string) => {
      const was = getLog().length;
      const m = mountHooks(ReviewRunner as (p: Parameters<typeof ReviewRunner>[0]) => unknown, { queue: [firstRight.card], spares: [], waiting: [], index: 0, marks: [], results: [firstRight], phase: { kind: "ask" }, today: on, boss: null, recall: null, autoAdvance: false, dayIfFirst, onAnswer: () => undefined, onNext: () => undefined, onRetry: () => undefined, onRequestExit: () => undefined }, contextOf);
      m.unmount();
      await tick(40);
      return [getLog().slice(was).filter((l) => l.kind === "day-kept").map((l) => l.text), heard.splice(0).filter((t) => /Day|Today|first/.test(t))];
    };
    const played = [await playedWith(12, "2026-03-01"), await playedWith(0, "2026-03-02"), await playedWith(null, "2026-03-03")];
    doc.createElement = plainElement;
    check("day: with a deed before it a review plays nothing and claims nothing; with the days unread it says only that today counts", eq(played, [[["Day 12"], ["Day 12. This review was the first thing you did today."]], [[], []], [["Today counts"], ["Today counts."]]]), JSON.stringify(played));

    // One Field's session.
    day([...stock("bio", 4, "Bio"), ...stock("law", 9, "Law")]);
    page = pageNow();
    open(page);
    hub()!.onSelect("Bio");
    hub()!.onStart();
    const address = entries[entries.length - 1];
    const asked = () => (run()?.queue ?? []).map((c) => c.fieldName);
    const chosen = asked();
    await tick();
    await rate("got");
    leave();
    open(page, address);
    const again = asked();
    leave();
    open(page, "?view=run&field=id-Gone");
    const none = [run() === undefined, hub()?.dueCount];
    leave();
    check("field: a session of one Field is that Field's after Back or a reload, and a Field with nothing due opens the hub", address === "?view=run&field=id-Bio" && eq(chosen, ["Bio", "Bio", "Bio", "Bio"]) && eq(again, ["Bio", "Bio", "Bio"]) && eq(none, [true, 12]), JSON.stringify([address, chosen, again, none]));

    // A card fixed in the middle of a Field's session.
    day([...stock("bix", 8, "Bix"), ...stock("lax", 9, "Lax")]);
    page = pageNow();
    open(page, "?view=run&field=id-Bix&card=bix05");
    const led = [run()?.queue[0]?.id, asked().every((f) => f === "Bix"), run()?.queue.length, run()?.recall.scope];
    await tick(10);
    const after = entries[entries.length - 1];
    await rate("not-yet");
    leave();
    open(page, after);
    const order2 = run()!.queue.map((c) => c.id);
    leave();
    open(page, "?view=run&domain=d");
    const topic = run()?.recall.scope;
    leave();
    check("fix: the way back asks that Field, the fixed card first, and Fix this card names the Field or topic again", eq(led, ["bix05", true, 8, { by: "field", id: "id-Bix" }]) && eq(topic, { by: "domain", id: "d" }), JSON.stringify([led, topic]));
    check("fix: the card leads once: it leaves the address, and marked Not yet it is not asked first again after a reload", after === "?view=run&field=id-Bix" && order2.length === 8 && order2[7] === "bix05", JSON.stringify([after, order2]));

    // Cards done on another device.
    day(stock("old", 15));
    page = pageNow();
    open(page);
    elsewhere(due.map((c) => c.id));
    const quiet = reads;
    const minutesOn = (n: number) => (Date.now = () => clock + n * 60_000);
    minutesOn(4);
    doc.dispatchEvent(new Event("visibilitychange"));
    await tick(20);
    const early = reads - quiet;
    minutesOn(6);
    doc.dispatchEvent(new Event("visibilitychange"));
    await tick(20);
    const late = [reads - quiet, hub()?.dueCount];
    minutesOn(1);
    win.dispatchEvent(new Event("focus"));
    await tick(20);
    Date.now = realNow;
    check("other device: the hub is read again when it comes back into view more than 5 minutes old, not sooner, not twice", early === 0 && eq(late, [1, 0]) && reads - quiet === 1, JSON.stringify({ early, late, after: reads - quiet }));
    leave();

    day(stock("busy", 15));
    page = pageNow();
    open(page);
    hub()!.onStart();
    await tick();
    const ids = run()!.queue.map((c) => c.id);
    elsewhere(ids.slice(0, 13));
    await rate("not-yet");
    const returned = run()!.queue.filter((c) => c.id === ids[0]).length;
    await rate("got");
    for (let i = 0; i < 20; i++) await tick();
    const left = { queue: run()?.queue.map((c) => c.id).slice(run()!.index), note: run()?.note, returned };
    check("other device: a refused answer's card isn't asked again, the page is read, and what is done elsewhere is left out of the run", eq(left.queue, [ids[2], ids[13], ids[14]]) && returned === 2 && /no longer due/.test(left.note ?? ""), JSON.stringify({ left, ids }));
    await finishRun();
    const end = recap()!;
    const tally = sessionTallyOf(end.results, end.marks);
    check("other device: the recap claims only what was saved", tally.cards === 2 && headlineOf(tally) === "2 cards. 2 right." && end.marks.filter((m) => m.void === "not-due").length === 3 && end.retryCount === 0 && unshownOf(end.marks, end.results, end.waiting) === 0, JSON.stringify(end.marks));
    leave();

    // A reply that was lost.
    day(stock("lost", 1));
    page = pageNow();
    open(page);
    hub()!.onStart();
    await tick();
    lostReply = true;
    await rate("got");
    doc.dispatchEvent(new Event("visibilitychange"));
    await finishRun();
    check("lost reply: the answer sent twice is saved once, counted as recalled, and said to be missing from the points", recap() !== undefined && headlineOf(sessionTallyOf(recap()!.results, recap()!.marks)) === "1 card. 1 right." && unshownOf(recap()!.marks, recap()!.results, recap()!.waiting) === 1 && doneToday === 1, JSON.stringify(recap()?.marks));
    leave();

    // A card deleted elsewhere.
    day(stock("del", 6));
    page = pageNow();
    open(page);
    hub()!.onStart();
    const order = run()!.queue.map((c) => c.id);
    for (const id of [order[0], order[4]]) gone.add(id);
    run()!.recall.onShow();
    await tick(10);
    check("deleted: a card with no answer side leaves the run, the one on screen too, and the next question takes its place", eq(run()!.queue.map((c) => c.id), [order[1], order[2], order[3], order[5]]) && run()!.phase.kind === "ask" && run()!.index === 0 && !run()!.recall.failed && run()!.note === "2 cards were changed or deleted, so they were left out.", JSON.stringify([run()!.phase, run()!.note, run()!.queue.length]));
    leave();
    day(stock("all", 2));
    page = pageNow();
    open(page);
    hub()!.onStart();
    for (const c of due) gone.add(c.id);
    due = [];
    await tick(40);
    check("deleted: with none left to ask, the hub comes back and is read again", run() === undefined && hub()?.dueCount === 0, JSON.stringify([run()?.phase, hub()?.dueCount]));
    leave();
  } finally {
    await tick(20);
    mod._load = load;
    Date.now = realNow;
    globalThis.fetch = hadFetch;
    for (const [k, v] of had) g[k] = v;
    if (online) Object.defineProperty(globalThis, "navigator", online);
  }
}

async function runChecks(): Promise<void> {
  await workspaceChecks();

  // The pure rules. After the runs: the days here are the real one and the next.
  const D = todayKey();
  const next = addDays(D, 1);
  const page = { page: 100, quest: { done: 0, target: 15 }, recall: null, level: null, days: null };
  const kept = { page: 100, quest: { done: 15, target: 15 }, recall: null, level: null, days: null };
  check("figures: a page shown again by Back takes what this tab left; a newer page brings its own", freshest(kept, page) === kept && freshest(kept, { ...page, page: 101 }).quest.done === 0 && freshest(null, page) === page);
  const fx = reviewFixtures();
  const card = (id: string, over: Partial<RunCard> = {}): RunCard => ({ id, level: 3, questionType: "SHORT", question: "q", preview: "q", prompt: null, domainName: "D", fieldName: "F", lastSeenDay: null, overdue: false, ...over });
  const line = { queue: ["a", "b", "c", "a"].map((id) => card(id)), spares: [card("a")], waiting: [card("d")] };
  const cut = withoutCards(line, 1, (c) => c.id === "a");
  check("cut: a card is left out of what is to come, never of what was asked", eq([cut.queue, cut.spares, cut.waiting].map((l) => l.map((c) => c.id)), [["a", "b", "c"], [], ["d"]]));
  const mark = (id: string, correct = true): Mark => ({ cardId: id, correct, key: `k-${id}` });
  const voids = [voidMark(mark("a"), "not-due"), voidMark(mark("b", false), "not-due")];
  const t = sessionTallyOf([], voids);
  check("refused: an answer that changed nothing is neither recalled nor missed, and the recap says so", t.cards === 0 && t.notYet === 0 && headlineOf(t) === "Session done" && voidLineOf(voids) === "2 answers changed nothing: those cards are no longer due. You may have reviewed them on another device." && voidLineOf([voidMark(mark("a"), "gone")]) === "1 answer changed nothing: that idea was deleted." && voidLineOf([mark("a")]) === null && !/wrong|fail/i.test(voidLineOf(voids)!));
  const q0 = { done: 0, target: 2, cleared: false };
  const q2 = { done: 2, target: 2, cleared: true };
  check("refused: the quest is not said to be cleared here by cards done elsewhere", !clearedHere(q0, q2, [], voids) && clearedHere(q0, q2, [], [mark("a"), mark("b")]) && !clearedHere(q2, q2, [], []));
  check("lost reply: the recap counts the answers whose points it can't show, not those still saving nor those refused", unshownOf([mark("a"), mark("b"), ...voids], fx.results.slice(0, 1), 0) === 1 && unshownOf([mark("a"), mark("b")], fx.results.slice(0, 1), 1) === 0 && unshownOf([mark("a")], fx.results.slice(0, 1), 0) === 0);

  // The recap as it is drawn.
  const { SessionComplete } = await import("../src/components/workspace/SessionComplete");
  const drawn = (marks: Mark[], results: readonly CardResult[], over: { level?: LevelBefore | null; days?: DaysView | null } = {}) =>
    renderToStaticMarkup(createElement(SessionComplete, { results, marks, waiting: 0, merged: [], recall: null, questBefore: q0, questAfter: q2, startedAt: 0, endedAt: 60_000, level: over.level ?? null, days: over.days ?? null, remainingDue: 0, upcoming: null, fieldsCleared: [], today: D, nextCount: 0, onNext: () => undefined, retryCount: 0, onRetry: () => undefined, onBackToReview: () => undefined }));
  const all = drawn(voids, []);
  const some = drawn([mark(fx.results[0].card.id), mark("b")], fx.results.slice(0, 1));
  const plain = drawn([mark(fx.results[0].card.id)], fx.results.slice(0, 1));
  check(
    "recap: refused answers and lost replies each get their line; neither shows without them",
    />Session done<\/h1>/.test(all) && /2 answers changed nothing/.test(all) && !/0 of 0/.test(all) && /review points · 1 answer not shown/.test(some) && /its points and level are not shown here/.test(some) && !/not shown|changed nothing/.test(plain)
  );

  const paid = drawn(fx.results.map((r) => mark(r.card.id)), fx.results, { level: { view: levelOf(210, 0), track: 0 }, days: { total: 12, todayDone: true, dots: Array.from({ length: 7 }, (_, i) => ({ day: addDays("2026-09-28", i), state: i < 4 ? ("done" as const) : ("ahead" as const) })), count: 4, need: { bronze: 3, silver: 5, gold: 6 }, medal: "bronze", missedBefore: [], canSetAside: [], awayToday: false } });
  const order = [/<h1 id="rv-rc-h" tabindex="-1">\d+ cards?\. \d+ right\.<\/h1>/i, /class="rv-rc-xp">\+\d+ XP</, /role="meter" aria-label="Level 6"/, /<b>Day 12<\/b>/, /class="rw-week"/, /<summary>Details/].map((re) => paid.search(re));
  check("recap: the cards, the XP with the one level, Day 12 with its week, then the rest and Details", order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])) && !/Life XP|streak| kept/.test(paid), JSON.stringify(order));
  const atMax = drawn(fx.results.map((r) => mark(r.card.id)), fx.results, { level: { view: levelOf(210, 60), track: 0 } });
  check("recap: past the day's most it says why no XP came, and shows none", atMax.includes("Cards have given today&#x27;s 60 XP. Reviews still keep your cards.") && !/rv-rc-xp|rw-lv|rw-week/.test(atMax) && !/rv-rc-xp|Cards have given/.test(plain));

  // The day kept outside the page.
  addSeen(next, ["a", "b"]);
  leaveToRetry(next, ["b"]);
  keepFigures(next, kept);
  leaveToRetry(D, ["z"]);
  addSeen(D, ["y"]);
  check("new day: a page from the day before can't wipe what was answered today", eq([[...seenOn(next)], [...retryOn(next)], figuresOn(next)?.quest.done, seenOn(D).size], [["a"], ["b"], 15, 0]));
}

function walkFiles(d: string, out: string[] = []): string[] {
  for (const f of readdirSync(join(ROOT, d))) {
    const p = join(d, f);
    if (statSync(join(ROOT, p)).isDirectory()) walkFiles(p, out);
    else out.push(p.replace(/\\/g, "/"));
  }
  return out;
}

function laneFiles(): string[] {
  return [...walkFiles("src/components/workspace"), ...walkFiles("src/app/review"), ...walkFiles("src/app/dev/style/review")];
}

/** Every class name the review lane writes: className strings, cx() arguments and review.css selectors. */
function laneClassNames(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (token: string, file: string) => {
    if (!/^[a-z][\w-]*$/i.test(token)) return;
    if (!out.has(token)) out.set(token, new Set());
    out.get(token)!.add(file);
  };
  const strings = (expr: string, file: string) => {
    for (const q of expr.matchAll(/"([^"]*)"|'([^']*)'|`([^`$]*)`/g)) (q[1] ?? q[2] ?? q[3] ?? "").split(/\s+/).forEach((t) => add(t, file));
  };
  for (const f of laneFiles()) {
    const src = read(f);
    if (f.endsWith(".css")) {
      for (const m of src.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-zA-Z][\w-]*)/g)) add(m[1], f);
      continue;
    }
    if (!/\.tsx?$/.test(f)) continue;
    const c = code(src);
    for (const m of c.matchAll(/className="([^"]*)"/g)) m[1].split(/\s+/).forEach((t) => add(t, f));
    for (const m of c.matchAll(/className=\{([^{}]*)\}/g)) strings(m[1], f);
    for (const m of c.matchAll(/\bcx\(([^()]*)\)/g)) strings(m[1], f);
  }
  return out;
}

type DesignSystem = { candidatesToCss(candidates: string[]): (string | null)[] };
type LoadDesignSystem = (
  css: string,
  opts: { base: string; loadStylesheet: (id: string, base: string) => Promise<{ path: string; base: string; content: string }> }
) => Promise<DesignSystem>;

/**
 * Tailwind v4 emits a utility for any class name it finds in the source, in
 * @layer utilities, which beats every kit rule. So a kit class named like a
 * utility (block, inline, ring, hidden, grow …) silently changes its element.
 * This asks Tailwind's own design system which of the lane's names it emits.
 */
async function tailwindCollisions(): Promise<{ hits: string[]; error: string | null }> {
  try {
    const req = createRequire(join(ROOT, "package.json"));
    const tw = req("tailwindcss") as { __unstable__loadDesignSystem: LoadDesignSystem };
    const twDir = dirname(req.resolve("tailwindcss/package.json"));
    const ds = await tw.__unstable__loadDesignSystem('@import "tailwindcss";', {
      base: ROOT,
      loadStylesheet: async (id) => {
        const p = id === "tailwindcss" ? join(twDir, "index.css") : join(twDir, id.replace(/^tailwindcss\//, ""));
        const file = p.endsWith(".css") ? p : `${p}.css`;
        return { path: file, base: dirname(file), content: readFileSync(file, "utf8") };
      },
    });
    const names = laneClassNames();
    // sr-only is used AS the utility (the same rule the kit would write).
    const list = [...names.keys()].filter((n) => n !== "sr-only");
    const out = ds.candidatesToCss(list);
    const known = ds.candidatesToCss(["block", "inline", "ring", "rv-panel"]);
    if (!known[0] || !known[1] || !known[2] || known[3]) return { hits: [], error: "the Tailwind probe does not recognise block/inline/ring" };
    return { hits: list.filter((_, i) => out[i]).map((n) => `${n} (${[...names.get(n)!].join(", ")})`), error: null };
  } catch (err) {
    return { hits: [], error: String(err) };
  }
}

void runChecks().then(tailwindCollisions).then(({ hits, error }) => {
  check("classes: no class name in the review lane is also a Tailwind utility (block, inline, ring, grow …)", error == null && hits.length === 0, error ?? hits.join("; "));
  const names = laneClassNames();
  check("classes: the scan sees the lane's names (rv-panel, rv-alert, rv-seal, rv-effect)", ["rv-panel", "rv-alert", "rv-seal", "rv-effect"].every((n) => names.has(n)) && names.size > 100, String(names.size));
  console.log(`\nreview-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
});
