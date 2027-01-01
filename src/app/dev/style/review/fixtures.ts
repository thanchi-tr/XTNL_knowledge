/**
 * /dev/style/review fixtures (L2). Server-side only: imported by the gated
 * page, never by a client component.
 *
 * The rows are made up; every figure derived from them is not. Payouts come
 * from xp.ts reviewPayout, mastery from mastery.ts, true facts from
 * review-facts.ts, boss deals from bosses.ts — the same functions the live
 * runner is paid and described by — so the fixtures cannot show a number
 * the real formulas would not produce. No real page ever shows these.
 */
import type { SubmitReviewResult } from "@/app/actions/review";
import type { BossResolution, BossState } from "@/lib/bosses";
import { BOSS_UNLOCK_LEVEL, bossBatchSize, bossFor, bossMasteryReward, bossNeedCorrect, bossRequiredAccuracy, boonClaimUntil } from "@/lib/bosses";
import { BOON_KINDS, BOON_META } from "@/lib/boon-meta";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { CARD_XP } from "@/lib/level";
import { addDays, type DayKey } from "@/lib/life-day";
import { medallionMaterial } from "@/lib/materials";
import { IDEA_MASTERY_POINTS, comboMasteryBonus, reviewMasteryFraction } from "@/lib/mastery";
import { historyOf, trueFactOf, type HistoryRow } from "@/lib/review-facts";
import type { RecallScore } from "@/lib/recall-score";
import { COMBO_CAP, EASE_DEFAULT, MASTERY_BONUS, MASTERY_LEVEL, comboMultiplier, domainLevelProgress, riseEase, easeAfterLapse, ideaIntervalDays, heldIntervalDays, reviewPayout, riseLine, riseStep } from "@/lib/xp";
import { formatAmount, formatNumber } from "@/components/ui/format";
import { answerTextOf, type CardResult, type RunCard } from "@/components/workspace/review-model";
import { backLinesOf, backNotesOf, backWhyOf, type BackOfCard } from "@/components/workspace/card-back";
import { displayAnswer } from "@/lib/idea-display";
import type { RecentIdea, ReviewEffects } from "@/components/workspace/ReviewHub";
import type { StripSlot } from "@/components/skills/LoadoutStrip";
import { SKILL_POOL } from "@/lib/skill-pool";
import { DEBUFF_META } from "@/lib/debuff-meta";
import { FATIGUE_ANSWERS, FATIGUE_KIND, FATIGUE_MAGNITUDE, fatigueUntilOf, type FatigueSummary } from "@/lib/review-fatigue";

export const FX_TODAY: DayKey = "2026-10-01";
const NOW = new Date("2026-10-01T08:41:00+10:00");
const YIELD = 1.2;

export const FX_CARDS: RunCard[] = [
  { id: "fx-1", level: 1, questionType: "SHORT", question: "Expected value of a fair die", preview: "Expected value of a fair die", prompt: null, label: "Fair die average", domainName: "Probability", fieldName: "Statistics", lastSeenDay: "2026-09-30", overdue: false },
  { id: "fx-2", level: 4, questionType: "SHORT", question: "Bayes' rule, the basic form", preview: "Bayes' rule, the basic form", prompt: null, domainName: "Probability", fieldName: "Statistics", lastSeenDay: "2026-09-24", overdue: false },
  { id: "fx-3", level: 2, questionType: "NUMERIC", question: JSON.stringify({ prompt: "Median of 3, 8, 10, 15", unit: null }), preview: "Median of 3, 8, 10, 15", prompt: null, label: "Median of four", domainName: "Descriptive statistics", fieldName: "Statistics", lastSeenDay: "2026-09-29", overdue: false },
  {
    id: "fx-4",
    level: 6,
    questionType: "MULTI",
    question: JSON.stringify(["1/2", "63/256", "5/10", "1/1024"]),
    preview: "1/2 · 63/256 · 5/10 · 1/1024",
    prompt: "A fair coin is tossed 10 times. What is the probability of exactly 5 heads?",
    domainName: "Combinatorics",
    fieldName: "Statistics",
    lastSeenDay: "2026-08-28",
    overdue: false,
  },
  {
    id: "fx-5",
    level: 9,
    questionType: "MULTI",
    question: JSON.stringify(["P(B | A) · P(A) / P(B)", "P(A) · P(B)", "P(A ∩ B) / P(A)", "P(B | A) / P(A)"]),
    preview: "P(B | A) · P(A) / P(B) · P(A) · P(B) · …",
    prompt: "Which expression gives P(A | B)?",
    domainName: "Probability",
    fieldName: "Statistics",
    lastSeenDay: "2026-09-19",
    overdue: false,
  },
  {
    id: "fx-6",
    level: 3,
    questionType: "MULTI",
    question: JSON.stringify(["Mean", "Median", "Midrange", "Mode, always"]),
    preview: "Mean · Median · Midrange · Mode, always",
    prompt: "Under strong right skew, which measure of centre is least pulled by the tail?",
    domainName: "Descriptive statistics",
    fieldName: "Statistics",
    lastSeenDay: "2026-09-25",
    overdue: false,
  },
];

export const FX_ANSWERS: Record<string, string> = {
  "fx-1": "3.5",
  "fx-2": "P(A|B) = P(B|A) P(A) / P(B)",
  "fx-3": "9",
  "fx-4": "63/256",
  "fx-5": "P(B | A) · P(A) / P(B)",
  "fx-6": "Median",
};

/** Reveal and rate: four cards as loadBacks would send them (a short one, a long one with two added notes, a cloze, an order). */
interface RecallFixture {
  card: RunCard;
  stored: string;
  why: string | null;
  notes: { payload: string; createdAt: Date }[];
  gotDay: DayKey | null;
  gotAbout: number | null;
}

const recallCard = (id: string, questionType: RunCard["questionType"], question: string, preview: string, domainName: string): RunCard => ({
  id, level: 3, questionType, question, preview, prompt: null, domainName, fieldName: "Health", lastSeenDay: "2026-09-26", overdue: false,
});

const RECALL: RecallFixture[] = [
  {
    card: recallCard("fx-r1", "SHORT", "Why does a short walk after a meal lower blood sugar?", "Why does a short walk after a meal lower blood sugar?", "Metabolism"),
    stored: "Working muscles pull sugar out of the blood, and they barely need insulin to do it.",
    why: null,
    notes: [],
    gotDay: "2026-10-09",
    gotAbout: null,
  },
  {
    card: recallCard("fx-r2", "SHORT", "What makes a habit survive a bad week?", "What makes a habit survive a bad week?", "Behaviour"),
    stored:
      "A version so small it still counts on the worst day.\nThe streak you protect is showing up, not the amount. Ten minutes on a bad day keeps the cue, the place and the time alive, so the full version has somewhere to return to.",
    why: "What decays first is the cue, not the skill: miss the cue twice and the habit has to be started again.",
    notes: [
      { payload: "Worked in September: shoes by the door, and the rule was only to step outside.", createdAt: new Date("2026-09-21T19:10:00+10:00") },
      { payload: "Same idea as a minimum effective dose in training.", createdAt: new Date("2026-08-30T08:00:00+10:00") },
    ],
    gotDay: null,
    gotAbout: 18,
  },
  {
    card: recallCard("fx-r3", "CLOZE", "Insulin moves glucose out of the [1] and into the [2].", "Insulin moves glucose out of the [1] and into the [2].", "Metabolism"),
    stored: JSON.stringify(["blood", "cells"]),
    why: null,
    notes: [],
    gotDay: "2026-10-02",
    gotAbout: null,
  },
  {
    card: recallCard("fx-r4", "ORDER", JSON.stringify({ prompt: "What happens to a muscle after training, in order?", items: ["Growth", "Damage", "Repair"] }), "What happens to a muscle after training, in order? (3 steps)", "Training"),
    stored: JSON.stringify(["Damage", "Repair", "Growth"]),
    why: null,
    notes: [],
    gotDay: "2026-10-05",
    gotAbout: null,
  },
];

function backFixture(r: RecallFixture): BackOfCard {
  const side = backLinesOf(r.card.questionType, r.card.question, r.stored);
  return {
    ideaId: r.card.id,
    ...side,
    why: backWhyOf(r.why, side.lines),
    notes: backNotesOf(r.notes, side.lines),
    gotDay: r.gotDay,
    gotAbout: r.gotAbout,
    againDay: "2026-10-03",
    from: { day: "2026-08-14", note: r.card.questionType === "SHORT" },
  };
}

interface Dom {
  id: string;
  name: string;
  level: number;
  points: number;
}

const DOMAINS: Record<string, Dom> = {
  Probability: { id: "fx-prob", name: "Probability", level: 6, points: 2380 },
  Combinatorics: { id: "fx-comb", name: "Combinatorics", level: 4, points: 1100 },
  "Descriptive statistics": { id: "fx-desc", name: "Descriptive statistics", level: 5, points: 1180 },
};

function history(rows: [DayKey, string, string | null][]): HistoryRow[] {
  return rows.map(([day, source, detail]) => ({ day, source, detail }));
}

/**
 * A passed review, priced and described by the real functions. `relearn`: a right retry after the day's lapse (the
 * card at its lapsed ease, level held, back in a few days).
 */
function pass(card: RunCard, combo: number, hist: HistoryRow[], opts: { domainLevelAfter?: number; interval: number; relearn?: { ease: number } } = { interval: 1 }): SubmitReviewResult {
  const d = DOMAINS[card.domainName];
  const relearn = opts.relearn ?? null;
  const newLevel = relearn ? card.level : card.level + 1;
  const mastered = newLevel === MASTERY_LEVEL;
  const payout = reviewPayout(card.level, combo, COMBO_CAP, YIELD, mastered ? MASTERY_BONUS : 0);
  const after = d.points + payout.total;
  const domainAfter = opts.domainLevelAfter ?? d.level;
  d.points = after;
  const levelBefore = d.level;
  d.level = domainAfter;
  const nextDue = new Date(NOW.getTime() + opts.interval * 86_400_000);
  return {
    correct: true,
    outcome: {
      outcome: "advanced",
      previousLevel: card.level,
      newLevel,
      domainLeveledUp: domainAfter > levelBefore,
      newDomainLevel: domainAfter,
      pointsAwarded: payout.total,
      levelXp: relearn ? CARD_XP.again : CARD_XP.kept,
      pointsRefunded: 0,
      payout,
      mastered,
      // The style fixture's passes are clean rises (a clean recall already in hand from L8 up), or a relearn: xp.ts riseStep.
      rise: (() => {
        const step = riseStep(card.level, 1, relearn != null);
        const before = relearn ? relearn.ease : EASE_DEFAULT;
        return {
          kind: step.kind,
          clean: step.clean,
          cleanStreak: step.cleanStreak,
          cleanNeeded: step.cleanNeeded,
          nextLevel: newLevel + 1,
          line: riseLine(step, relearn ? before : riseEase(step, before)),
          ease: { before, after: relearn ? before : riseEase(step, before) },
        };
      })(),
      masteryMinted: reviewMasteryFraction(card.level) * comboMasteryBonus(combo) + (mastered ? IDEA_MASTERY_POINTS : 0),
      domain: {
        id: d.id,
        name: d.name,
        level: { before: levelBefore, after: domainAfter },
        totalPoints: { before: after - payout.total, after },
        progress: { before: domainLevelProgress(after - payout.total), after: domainLevelProgress(after) },
      },
      field: { id: "fx-stat", name: "Statistics", level: { before: 3, after: 3 } },
      intervalDays: opts.interval,
      nextDue: nextDue.toISOString(),
      nextCombo: combo + 1,
    },
    expected: FX_ANSWERS[card.id],
    explanation: null,
    judged: null,
    combo: { before: combo, multiplier: payout.comboMultiplier, cap: COMBO_CAP, capped: combo >= COMBO_CAP, next: combo + 1, nextMultiplier: comboMultiplier(combo + 1) },
    trueFact: trueFactOf({
      correct: true,
      today: FX_TODAY,
      history: historyOf(hist, "2026-03-14"),
      addedDay: "2026-03-14",
      levelBefore: card.level,
      levelAfter: newLevel,
      failedAttemptsBefore: relearn ? 1 : 0,
      mastered,
      overdueDays: 0,
      intervalDays: opts.interval,
      relearned: relearn != null,
      usualIntervalDays: relearn ? ideaIntervalDays(card.level, EASE_DEFAULT, { jitter: false }) : null,
    }),
    quest: { done: 0, target: 15 },
    streakSecured: false,
    nextDueDay: addDays(FX_TODAY, opts.interval),
    celebrations: [],
  };
}

/** The day's lapse (a first miss): strike 1 of 2, the spacing tightened (xp.ts easeAfterLapse). */
function miss(card: RunCard, combo: number, hist: HistoryRow[], shown: { expected: string; explanation: string } | null = null): SubmitReviewResult {
  const ease = { before: EASE_DEFAULT, after: easeAfterLapse(card.level, EASE_DEFAULT) };
  return {
    correct: false,
    outcome: { outcome: "strike", failedAttempts: 1, strikeLimit: 2, nextCombo: 0, nextDue: new Date(NOW.getTime() + 86_400_000).toISOString(), ease },
    expected: shown?.expected ?? FX_ANSWERS[card.id],
    explanation:
      shown?.explanation ??
      "The median depends only on rank order, so the long tail moves it by at most a position. The mode is not defined for continuous data without binning.",
    judged: null,
    combo: { before: combo, multiplier: 1, cap: COMBO_CAP, capped: false, next: 0, nextMultiplier: 1 },
    trueFact: trueFactOf({
      correct: false,
      today: FX_TODAY,
      history: historyOf(hist, "2026-09-02"),
      addedDay: "2026-09-02",
      levelBefore: card.level,
      levelAfter: card.level,
      failedAttemptsBefore: 0,
      mastered: false,
      overdueDays: 0,
      intervalDays: 1,
      miss: { kind: "strike", strike: 1, limit: 2, ease },
    }),
    quest: { done: 0, target: 15 },
    streakSecured: false,
    nextDueDay: addDays(FX_TODAY, 1),
    celebrations: [],
  };
}

export interface ReviewFixtureData {
  cards: RunCard[];
  /** The reveal-and-rate run (?state=front, back, undo) and its answer sides. */
  recall: { cards: RunCard[]; backs: BackOfCard[] };
  /** The run's queue: the six cards, then card 6 again (missed, it comes back at the end: review-model lineAfter). */
  queue: RunCard[];
  /** Six first answers (card 6 missed), then card 6's right retry (relearned). */
  results: CardResult[];
  /** The Seal L3's detectors would return for card 5 (Probability → level 7). */
  seal: CelebrationEvent;
  questStart: { done: number; target: number };
  /** The day's score before the run: 8 of 9 today, 88% over 30 days. */
  recallStart: RecallScore;
  bosses: BossState[];
  boss: { fieldId: string; name: string; need: number; total: number };
  bossVictory: Exclude<BossResolution, { outcome: "rejected" }>;
  effects: ReviewEffects;
  /** The fatigue breaker (blueprint P30) as the hub shows it once FATIGUE_LAUNCH_DAY is in force: 142 answers today, none in effect. */
  fatigue: FatigueSummary;
  /** The same card once the day's answers reached FATIGUE_ANSWERS: Fatigued in effect (its row also among the penalties). */
  fatigued: { fatigue: FatigueSummary; penalty: ReviewEffects["penalties"][number] };
  recent: RecentIdea[];
}

/**
 * Card 6 as a typed format for the miss states (miss-cloze, miss-math): its stored answer and a right answer the real
 * checker rejects (review-check runs verifyAnswer on both: a word it can't match, a notation it can't read), shown as
 * the runner (answerTextOf) and the server (displayAnswer) show them, so the result panel offers "I was right".
 */
export const TYPED_MISS: Record<"CLOZE" | "FORMULA", { card: Partial<RunCard>; stored: string; given: string | string[]; explanation: string }> = {
  CLOZE: {
    card: { questionType: "CLOZE", question: "Under strong right skew the [1] is the centre least pulled by the [2].", preview: "Under strong right skew the [1] is the centre least pulled by the [2].", prompt: null },
    stored: JSON.stringify(["median", "long tail"]),
    given: ["middle value", "tail"],
    explanation: "The median depends only on rank order, so the long tail moves it by at most a position.",
  },
  FORMULA: {
    card: { questionType: "FORMULA", question: "Var(X + Y), X and Y independent", preview: "Var(X + Y), X and Y independent", prompt: null },
    stored: "Var(X) + Var(Y)",
    given: "sigma_X^2 + sigma_Y^2",
    explanation: "Independence makes the covariance term zero, so the variances add.",
  },
};

export function reviewFixtures(missType: "CLOZE" | "FORMULA" | null = null): ReviewFixtureData {
  // Reset the running domain totals so every render computes the same figures.
  DOMAINS.Probability = { id: "fx-prob", name: "Probability", level: 6, points: 2380 };
  DOMAINS.Combinatorics = { id: "fx-comb", name: "Combinatorics", level: 4, points: 1100 };
  DOMAINS["Descriptive statistics"] = { id: "fx-desc", name: "Descriptive statistics", level: 5, points: 1180 };

  const typed = missType ? TYPED_MISS[missType] : null;
  const [c1, c2, c3, c4, c5, c6base] = FX_CARDS;
  const c6: RunCard = typed ? { ...c6base, ...typed.card } : c6base;
  const r1 = pass(c1, 0, history([["2026-09-30", "REVIEW", "advanced"]]), { interval: 2 });
  const r2 = pass(c2, 1, history([["2026-09-17", "REVIEW", "advanced"], ["2026-09-24", "REVIEW", "advanced"]]), { interval: 12 });
  const r3 = pass(c3, 2, history([["2026-09-27", "REVIEW", "advanced"], ["2026-09-29", "REVIEW", "advanced"]]), { interval: 4 });
  const r4 = pass(
    c4,
    3,
    history([
      ["2026-05-02", "REVIEW", "advanced"],
      ["2026-05-20", "REVIEW", "advanced"],
      ["2026-08-28", "REVIEW", "advanced"],
    ]),
    { interval: 26 }
  );
  const r5 = pass(
    c5,
    4,
    history([
      ["2026-08-01", "REVIEW", "advanced"],
      ["2026-09-19", "REVIEW", "strike"],
    ]),
    { domainLevelAfter: 7, interval: 50 }
  );
  const r6 = miss(c6, 5, history([["2026-09-25", "REVIEW", "advanced"]]), typed && missType && { expected: displayAnswer(missType, typed.stored), explanation: typed.explanation });
  // Card 6 comes back at the end and is right: relearned at its lapsed ease, level held, back in a few days.
  const lapsedEase = easeAfterLapse(c6.level, EASE_DEFAULT);
  const r7 = pass(c6, 0, history([["2026-09-25", "REVIEW", "advanced"], [FX_TODAY, "REVIEW", "strike · L3"]]), {
    interval: heldIntervalDays(c6.level, 1, lapsedEase),
    relearn: { ease: lapsedEase },
  });

  const adv5 = r5.outcome.outcome === "advanced" ? r5.outcome : null;
  const seal: CelebrationEvent = {
    id: "fx-seal:domain:fx-prob:7",
    tier: 2,
    kind: "domain-level",
    dedupeKey: "domain:fx-prob:7",
    facts: {
      eyebrow: "Domain level",
      title: "Probability reached level 7",
      lines: ["Statistics field stays at level 3."],
      numeral: { from: 6, to: 7 },
      material: medallionMaterial(7),
      amounts: adv5 ? [{ kind: "pts", value: adv5.pointsAwarded, label: "review pts this card" }] : undefined,
    },
    what: adv5
      ? [
          { label: "Points this card", value: formatAmount(adv5.pointsAwarded) },
          { label: "Next level", value: `8 at ${formatNumber(Math.pow(7 * 8, 2), 0)} points` },
        ]
      : [],
  };
  r5.celebrations = [seal];

  let done = 9;
  const queue: RunCard[] = [c1, c2, c3, c4, c5, c6, { ...c6, retry: true }];
  const results: CardResult[] = [r1, r2, r3, r4, r5, r6, r7].map((result, i) => {
    if (!queue[i].retry) done += 1;
    result.quest = { done, target: 15 };
    return { card: queue[i], result, answer: i === 5 ? (typed && missType ? answerTextOf(missType, typed.given) : "Mean") : FX_ANSWERS[queue[i].id] };
  });
  results[0].result.streakSecured = true;

  const tier = 5;
  const total = bossBatchSize(tier);
  const fieldId = "fx-linalg";
  const victoryAt = NOW;
  const bosses: BossState[] = [
    {
      fieldId,
      fieldName: "Linear Algebra",
      fieldLevel: 9,
      tier,
      victories: 4,
      archetype: bossFor(fieldId, tier),
      batchSize: total,
      requiredAccuracy: bossRequiredAccuracy(tier),
      needCorrect: bossNeedCorrect(tier, total),
      masteryReward: bossMasteryReward(tier),
      dueCount: 11,
      availability: { status: "ready" },
      pendingBoon: null,
    },
    {
      fieldId: "fx-econ",
      fieldName: "Economics",
      fieldLevel: 6,
      tier: 2,
      victories: 1,
      archetype: bossFor("fx-econ", 2),
      batchSize: bossBatchSize(2),
      requiredAccuracy: bossRequiredAccuracy(2),
      needCorrect: bossNeedCorrect(2, bossBatchSize(2)),
      masteryReward: bossMasteryReward(2),
      dueCount: 3,
      availability: { status: "insufficient_material", have: 3, need: bossBatchSize(2) },
      pendingBoon: null,
    },
    {
      fieldId: "fx-phil",
      fieldName: "Philosophy",
      fieldLevel: 2,
      tier: 1,
      victories: 0,
      archetype: bossFor("fx-phil", 1),
      batchSize: bossBatchSize(1),
      requiredAccuracy: bossRequiredAccuracy(1),
      needCorrect: bossNeedCorrect(1, bossBatchSize(1)),
      masteryReward: bossMasteryReward(1),
      dueCount: 1,
      availability: { status: "locked", levelsNeeded: BOSS_UNLOCK_LEVEL - 2 },
      pendingBoon: null,
    },
  ];

  const correct = bossNeedCorrect(tier, total);
  const bossVictory: Exclude<BossResolution, { outcome: "rejected" }> = {
    outcome: "victory",
    accuracy: correct / total,
    required: bossRequiredAccuracy(tier),
    correct,
    total,
    needCorrect: correct,
    masteryAwarded: bossMasteryReward(tier),
    newTier: tier + 1,
    defeated: bossFor(fieldId, tier),
    nextBoss: bossFor(fieldId, tier + 1),
    cooldownUntil: new Date(NOW.getTime() + 72 * 3_600_000),
    boon: { choices: [...BOON_KINDS], victoryAt, claimUntil: boonClaimUntil(victoryAt) },
  };

  return {
    cards: [c1, c2, c3, c4, c5, c6],
    recall: { cards: RECALL.map((r) => r.card), backs: RECALL.map(backFixture) },
    queue,
    results,
    seal,
    questStart: { done: 9, target: 15 },
    recallStart: { today: { right: 8, cards: 9 }, month: { right: 264, cards: 300 } },
    bosses,
    boss: { fieldId, name: bossFor(fieldId, tier).name, need: bossNeedCorrect(tier, total), total },
    bossVictory,
    effects: {
      lines: ["Review yield +20%"],
      boons: [BOON_KINDS[0]].map((k) => ({ kind: k, label: BOON_META[k].label, effect: BOON_META[k].effectText(BOON_META[k].magnitude), until: new Date(NOW.getTime() + 20 * 3_600_000) })),
      penalties: [
        {
          kind: "STAGNATION",
          label: "Stagnation",
          effect: "−8% points per review",
          clears: "Lifts after a week; add new ideas to the field so the next week's quota is met.",
          until: new Date(NOW.getTime() + 4 * 86_400_000),
        },
      ],
    },
    fatigue: { answers: 142, until: null },
    fatigued: {
      fatigue: { answers: FATIGUE_ANSWERS + 14, until: fatigueUntilOf(new Date(NOW.getTime() - 40 * 60_000)) },
      penalty: {
        kind: FATIGUE_KIND,
        label: DEBUFF_META[FATIGUE_KIND].label,
        effect: DEBUFF_META[FATIGUE_KIND].effectText(FATIGUE_MAGNITUDE),
        clears: DEBUFF_META[FATIGUE_KIND].clears,
        until: fatigueUntilOf(new Date(NOW.getTime() - 40 * 60_000)),
      },
    },
    recent: [
      { id: "fx-4", title: "Coin toss counts", ask: "What is the chance of exactly k heads in n tosses?", domainName: "Combinatorics", nextLabel: "next in 26 days", level: 7, mastered: false },
      { id: "fx-9", title: "Law of large numbers", ask: "What does the average of many draws settle on?", domainName: "Probability", nextLabel: "next in 160 days", level: 12, mastered: true },
    ],
  };
}

/**
 * The hub's loadout strip (L4's LoadoutStrip): 7 of 10 slots filled, one
 * dormant. Separate from reviewFixtures() because a Skill never crosses into
 * the client half; the gated page renders the strip on the server.
 */
export function reviewFixtureStrip(): StripSlot[] {
  return Array.from({ length: 10 }, (_, slot) => ({ slot, skill: slot < 7 ? (SKILL_POOL[slot * 97] ?? null) : null, active: slot !== 3 }));
}
