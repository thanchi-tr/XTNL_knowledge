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
import { createRequire } from "node:module";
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
  leftToRetry,
  lineAfter,
  lineOf,
  movesLineOf,
  newCardsOf,
  sessionFirstTry,
  comebackOf,
  cardTitle,
  celebrationRoute,
  comboView,
  dayKeptOf,
  formulaOf,
  keptStreakOf,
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
  type CardResult,
  type Mark,
} from "../src/components/workspace/review-model";
import { EMPTY_OUTBOX, HOLD_MS, RETRY_MS, heldOf, nextToSend, outboxReduce, parseOutbox, waitingOf, type OutboxState } from "../src/components/workspace/grade-outbox";
import { backLinesOf, backNotesOf, backWhyOf } from "../src/components/workspace/card-back";
import { returnsOf, type ReturnIdea } from "../src/app/review/next-return";
import { degradeDataOf, passPlanOf, strikeDataOf } from "../src/lib/srs";
import { forgetDedupeKey } from "../src/lib/forgetting";
import { dayKeyOf } from "../src/lib/life-day";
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
  check("override: once per miss (an ADJUST row keyed review-override:<row>); again only if its pass never landed", /dedupeKey: `review-override:\$\{row\.id\}`/.test(undo) && /if \(!isDuplicateActivity\(err\)\) throw err;/.test(undo) && /return passed > 0 \? \{ ok: false, error: "Already counted as right\." \} : \{ ok: true, levelBefore \};/.test(undo));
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
  check("snapshot: both review snapshots take { scope: \"review\" }", eq(calls(action), ['userId, { scope: "review" }', 'userId, { scope: "review" }']), calls(action).join(" | "));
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
    "t1: the review page never chimes a returned T1 (answers and the boss verdict both route through celebrationRoute)",
    !/\bchime\(/.test(view) && !/ev\.tier === 1/.test(view) && (view.match(/celebrationRoute\(ev\) === "enqueue"/g) ?? []).length === 2
  );
  const fx = reviewFixtures();
  const withT1 = (i: number, evs: CelebrationEvent[]): CardResult => ({ ...fx.results[i], result: { ...fx.results[i].result, streakSecured: i === 0, celebrations: evs } });
  check(
    "t1: the streak printed is the detector's own figure when its T1 came back, else the hub's",
    keptStreakOf({ celebrations: [t1] }, 99) === 24 && keptStreakOf({ celebrations: [] }, 7) === 7 && keptStreakOf(null, null) === null
  );
  check(
    "t1: the recap's Day kept row shows once the session kept the day, with the detector's figure",
    eq(dayKeptOf([withT1(0, []), withT1(1, [t1])], 5), { streak: 24 }) &&
      eq(dayKeptOf([withT1(0, [])], 5), { streak: 5 }) &&
      dayKeptOf([{ ...fx.results[1], result: { ...fx.results[1].result, streakSecured: false, celebrations: [] } }], 5) === null
  );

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
  check("retry: what a run leaves unasked can be asked again today, on every way out (recap, hub, another page)", (ws.match(/leaveRetries\(today, (r|runRef\.current)\);/g) ?? []).length === 3 && leftToRetry({ ...lineAfter(lineOf([c], []), [m(false, 0)], c, { correct: false }), marks: [m(false, 0)] }).length === 1);
  check("retry: the recap offers it as a choice, and says the cards otherwise come back tomorrow", /Retry \{retryCount\} now/.test(read("src/components/workspace/SessionComplete.tsx")) && /they come back tomorrow/.test(read("src/components/workspace/SessionComplete.tsx")));
  const t = sessionTallyOf([], [m(true, 0, "x"), m(false, 1, "y"), m(true, 2, "y"), { ...m(true, 3, "z"), unsure: true }]);
  check("recap: the counts read the marks, so a rating still saving is counted; one saved before is not claimed", t.cards === 2 && t.firstTry === 1 && t.relearned === 1 && t.notYet === 0);
  check("quest: never behind the cards answered here", questShown({ done: 3, target: 15 }, [], [m(true, 0), m(true, 1, "y")]).done === 5 && answeredOf([m(true, 0)])[0].card.id === c.id);

  const redo = [m(false, 0), { ...m(true, 1), retry: true }];
  check("quest: a card counts once, however often it is asked; a retry of an earlier miss adds none", newCardsOf(redo) === 1 && newCardsOf(redo.slice(1)) === 0 && questShown({ done: 3, target: 15 }, [], redo).done === 4);
  const redone = sessionTallyOf([], redo.slice(1));
  check("recap: a session of retries reads as relearned, never as first tries", redone.cards === 0 && headlineOf(redone) === "1 of 1 relearned" && headlineOf(t) === "1 of 2 recalled" && eq(sessionFirstTry(redo), { right: 0, cards: 1 }));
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
  check("encounters stay checked: no reveal-and-rate wiring, and no answer side is read for one", /run\.boss\s*\? null\s*: \{\s*backs: backs\.byId/.test(view) && /mode === "run" && run && !run\.boss && !backs\.failed/.test(view) && /const rated = recall != null && card != null && card\.questionType !== "MULTI"/.test(runner));
  check("runner: no combo, quest or points while a card is asked", !/rv-combo|rv-tally|Quest \{|comboView/.test(runner));
  check("runner: a double tap can neither rate a fresh answer nor open a fresh card (220 ms)", /const ARM_MS = 220;/.test(runner) && (runner.match(/settled\(\)/g) ?? []).length === 3);
  check("view: one tap in: ?view=run opens a run even while the hub is on screen", /if \(!wasIn && view === "run" && mode === "hub"\)/.test(view));
  const recall = code(read("src/components/workspace/RecallCard.tsx"));
  check("recall: the whole page shows the answer, a real button says so, and the answer region takes focus", /Tap anywhere for the answer/.test(recall) && /role="region" aria-label="Answer" tabIndex=\{-1\}/.test(recall) && /answerRef\.current\?\.focus\(\{ preventScroll: true \}\)/.test(recall));
  const forms = code(read("src/components/workspace/FormatAnswer.tsx"));
  check("order: a sequence is kept by place, so a repeated step can be finished", /const \[chosen, setChosen\] = useState<number\[\]>\(\[\]\);/.test(forms) && !/sequence\.includes/.test(forms));
  check("fixtures: /dev/style/review reaches the question, the answer and a held Undo", /"front", "back", "undo"/.test(read("src/app/dev/style/review/states.ts")) && /"front", "back", "undo"/.test(read("scripts/ui-audit.mjs")) && fx.recall.backs[1].notes.length === 2);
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

void tailwindCollisions().then(({ hits, error }) => {
  check("classes: no class name in the review lane is also a Tailwind utility (block, inline, ring, grow …)", error == null && hits.length === 0, error ?? hits.join("; "));
  const names = laneClassNames();
  check("classes: the scan sees the lane's names (rv-panel, rv-alert, rv-seal, rv-effect)", ["rv-panel", "rv-alert", "rv-seal", "rv-effect"].every((n) => names.has(n)) && names.size > 100, String(names.size));
  console.log(`\nreview-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
});
