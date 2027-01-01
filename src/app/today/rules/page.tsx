import "./rules.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { DAY_START_HOUR, addDays, keyOfDateColumn, todayKey, type DayKey } from "@/lib/life-day";
import { cached } from "@/lib/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";
import {
  AKRASIA_DAYS,
  MAKEUP_RESTORE_DAYS,
  MAKEUP_RESTORE_EVERY_DAYS,
  REPAIR_EVERY_DAYS,
  REST_PER_WEEK,
  SETTLE_LAG_DAYS,
  SICK_EVERY_DAYS,
  TYPO_GRACE_MIN,
  VACATION_BUDGET_SPAN_DAYS,
  VACATION_DAYS_PER_365,
  VACATION_MAX_DAYS,
  VACATION_MIN_DAYS,
  WRITE_OFF_MIN_DAYS,
  dutyLaunchDay,
} from "@/lib/duty-economy";
import { dutyPhaseOf, dutySettledLine, preLaunchNotice } from "@/lib/rituals";
import { CREDIT_KIND_LABEL, CREDIT_UNIT, creditModelOn, creditRows, creditsLaunchDay, type CreditModel } from "@/lib/credits";
import { MALL_UNDO_MINUTES } from "@/lib/mall";
import { proofLaunchDay, proofOn, proofRuleLines } from "@/lib/proof";
import { conditionRuleLines, decayFromOf, decayLaunchDay, decayOn } from "@/lib/skill-decay";
import { streakFromOf, streakLaunchDay, streakLive as streakInForce, streakMultText, streakRuleLines } from "@/lib/streak-mult";
import { fatigueLaunchDay, fatigueOn, fatigueRuleLines } from "@/lib/review-fatigue";
import { SIDE_OPEN_MAX, sideQuestsLaunchDay, sideQuestsOn, sideRuleLines } from "@/lib/side-quests";
import { auditLaunchDay, isAuditLaunched } from "@/lib/week-audit";
import { calibrationRuleLines } from "@/lib/week-calibration";
import { REST_TOKENS_PER_DAY, REST_TOKENS_WORD } from "@/lib/rest-tokens";
import {
  BODY_EFFORT_MINUTES,
  CAPPED_REASONS,
  DUTY_FALLBACK_COMPLETIONS,
  DUTY_MIN_OCCURRENCES,
  EFFORT_CATEGORY,
  EFFORT_WEIGHT,
  GOAL_DEPTH,
  GOAL_DEPTH_CAP,
  GOAL_RULES,
  HELD_WEEK_REST_DAYS,
  KEPT_MIN_DAYS,
  KEPT_MIN_RAW,
  LIFE_MP,
  LIFE_MP_REASON_LABEL,
  LIFE_MP_WEEK_CAP,
  MOMENTUM_MP_REASON_LABEL,
  TRACK_CURVE_BASE,
  TRACK_CURVE_EXPONENT,
  TRACK_DEPTH_GRACE,
  TRACK_DEPTH_WEEK_COEF,
  TRACK_LEVEL_STEP,
  TRACK_SHARE_CAP,
  WEEK_JUDGE_LAG_DAYS,
  WEEK_JUDGE_MAX_WEEKS,
  depthCap,
  isLaunched,
  keptFloorsOf,
  lifeLaunchDay,
  trackCurveOn,
  trackDepth,
  xpForLevel,
  type LifeMintReason,
  type LifeMpModel,
} from "@/lib/life-economy";
import { keptWeekBonusPercent } from "@/lib/life-tracks";
import { BREADTH_EXPONENT, DEPTH_FIRST_SHARE, EASE_DEFAULT, GRACE_FLOOR_DAYS, MAX_LEVEL, RELEARN_PAY_SHARE, fieldLevel, HELD_BY_IDEAS } from "@/lib/xp";
import { DESIGN_DECAY, DESIGN_RETENTION, FORGET_BAND, stabilityOf } from "@/lib/forgetting";
import { CARD_DAY_MAX, CARD_XP, LEVELS_PER_PICK, LEVEL_XP, levelStart } from "@/lib/level";
import { SKY_LADDER } from "@/lib/sky";
import { AWAY_BACK_DAYS, needOf, smallStart } from "@/lib/days";
import { MIN_PRACTICE } from "@/lib/goal-day";
import { DROPPED_DAYS, LEFT_KEPT, LEFT_MIN, LEFT_PER_DAY, LIGHT_FROM, LIGHT_KEEP, WELCOME_AFTER } from "@/lib/lighter";
import { BACK_AFTER, BOOST_GAP, BOOST_XP, FIND_WEIGHTS, MAIN_WEIGHT, NEAR_FROM, NEAR_SHARE, NEAR_SHARE_FULL, RECENT_DAYS, TREATS_OPEN } from "@/lib/finds";
import { BOOSTS_A_WEEK, WOODS } from "@/lib/collection";
import { HEAD_DEEDS, HEAD_MOST, headShare } from "@/lib/head-start";
import { kinOf, kinOfTopic } from "@/lib/topic-kin";
import { DOING_AT, SHELF_SIZE, TOPIC_IDS, topicName } from "@/lib/topics";
import { deedWords } from "@/components/collection/collection-words";
import { COLLECTION_PATH } from "@/components/shell/nav";
import { longDayLabel, mpFigure } from "@/components/home/sheet-math";
import { CurrencyGlyph } from "@/components/ui/Icon";
import { SectionHeader } from "@/components/ui/Tabs";
import { FULL_DAY_MP, QUEST_CAP } from "@/lib/full-day";
import { MASTERY_DECAY_RULE } from "@/lib/mastery";
import {
  BAND_BASE,
  BAND_META,
  BAND_MINUTE_CAPS,
  BAND_OVERRIDE_COOLDOWN_DAYS,
  BAND_OVERRIDE_MAX,
  BAND_OVERRIDE_MIN,
  CONSISTENCY_CAP,
  CONSISTENCY_CAP_DAYS,
  STREAK_MULT_BASE,
  STREAK_MULT_CAP,
  STREAK_MULT_CAP_DAYS,
  streakMult,
  DEBT_CAP,
  DEBT_OPEN_PER_TEMPLATE,
  DEBT_OPEN_TOTAL_CAP,
  DECAY_GROUP_DICE,
  EFFORT_CAP,
  EFFORT_FLOOR,
  EFFORT_HALF_MINUTES,
  EST_EFF_MACHINE_MULTIPLE,
  EST_MINUTES_MAX,
  EST_MINUTES_MIN,
  FORMULA_VERSION,
  INTRO_FREE_BEFORE,
  INTRO_VOLUME_LAMBDA,
  KNEE_CAP,
  KNEE_CAP_AT_RAW,
  KNEE_FULL_RATE,
  KNEE_SCALE,
  LIFE_PAY_MODE_FACTOR,
  PAY_MODE_FACTOR,
  RAW_WORST_CASE,
  RECORD_WINDOW_DAYS,
  REPEAT_DECAY_LAMBDA,
  REPORTED_MAX_SHARE,
  REPORTED_MINUTES_MAX,
  REPORTED_MIN_SHARE,
  SIZING_AI_COMPOSITION_SHARE,
  SIZING_BASIS_CHARS,
  SIZING_CONFIDENCE_BASE,
  SIZING_CONFIDENCE_LEXICAL_SHARE,
  SIZING_DAILY_CAP,
  SIZING_LOCK_CONFIDENCE,
  SIZING_MAX_ATTEMPTS,
  SIZING_WINDOW_HOURS,
  TIMING_FACTOR,
  TRACK_LABEL,
  UNDO_WINDOW_MINUTES,
  consistencyFactor,
  debtFor,
  describeReceipt,
  effortFactor,
  introVolumeFactor,
  kneeG,
  priceTask,
  repeatFactor,
} from "@/lib/life-grade";
import { CATEGORY_LABEL, CATEGORY_TRACK, DURATION_BAND_MINUTES, LIFE_RULE_COUNT } from "@/lib/life-lexicon";
import { HABIT_ALPHA, HABIT_RUNGS } from "@/lib/habit";
import { SIZING_PROMPT_VERSION, TASK_SIZING_MODEL } from "@/lib/gemini";
import { BANDS, CATEGORIES, DURATION_BANDS, TRACKS, type LifePayMode, type PayMode, type PriceInput, type Timing } from "@/lib/life-types";
import {
  BRANCHES,
  COSMETICS,
  EX_PAY_BACK_DAYS,
  EX_SESSION_MIN_MINUTES,
  FIRST_CHEST,
  MOMENTUM,
  MOMENTUM_NUDGE,
  MOMENTUM_START_FREEZES,
  PERKS,
  CHEST_NEED,
  QUEST,
  RAW_WORST_CASE_MOMENTUM,
  RUN_MILESTONES,
  TIER_GATE,
  WARM_MINUTES,
  chainMult,
  chestOdds,
  lifeModsOf,
  lifeMpModelOn,
  momentumLaunchDay,
  momentumLive,
  type Branch,
  type PerkCode,
} from "@/lib/momentum";
import { SESSION_REFUSE, splitLabel } from "@/lib/exercise";
import {
  ADHERENCE_FLOOR,
  ADHERENCE_MIN_BAND,
  ADHERENCE_MIN_JUDGED,
  ADHERENCE_MIN_MINUTES,
  AIM_DEPTHS,
  AIM_RANKS,
  CALIBRATION_WEEKS,
  CARDS_PER_OUTLINE_LINE,
  CARD_WRITE_MIN,
  CLEARANCE_SERIES_DAYS,
  CLEARANCE_WINDOW_DAYS,
  COVER_FLOOR_CARDS,
  COVER_MAX,
  COVER_MIN,
  COVER_SHARE,
  C_PRIOR,
  DECLARED_FACTOR,
  DEPTH_DEFAULT,
  DEPTH_DOMAINS_MAX,
  FIRST_RANK_MAX_DAYS,
  KEEP_SHARE,
  LEVEL_WEIGHT,
  LONG_GAP_LEVEL,
  MAX_MILESTONES,
  MILESTONE_MAX_DAYS,
  MILESTONE_MIN_DAYS,
  MIN_INCREMENT_CARDS_FLOOR,
  NON_RECALL_TYPES,
  OFF_DAY_CLEAR_SHARE,
  OVER_PACE_FACTOR,
  PACE_SHARE,
  PARAGON_MIN_MILESTONES,
  PASS_SHARE_MIN_REVIEWS,
  PASS_SHARE_WINDOW_DAYS,
  PRACTICE_BUDGET_SHARE,
  PRACTICE_PAY_FLOOR_MIN,
  PRACTICE_PAY_SHARE,
  P_LONG_CAP,
  P_PRIOR,
  RAMP_ALLOWANCE,
  RAMP_FLOOR_MIN,
  RANK_NEW_DAYS,
  RANK_TOP,
  REACH_CONFIRM_DAYS,
  REACH_STRIKE_LIMIT,
  RETRY_ENTRY_DAYS,
  REVIEW_SECONDS,
  RHO_MIN_DAYS,
  RHO_PRIOR,
  ROADMAP_DRAFTS_PER_DAY,
  ROADMAP_GEMINI_LIVE,
  ROADMAP_REUSE_DAYS,
  SCHEDULE_BOUND_SHARE,
  SPAN_MAX_DAYS,
  SPAN_MIN_DAYS,
  STAGE_KEYS,
  STAGE_LEVEL,
  STAGE_NAMES,
  STAGE_PRACTICE_BAND_MIN,
  STAGE_RANK,
  START_MIN_DAYS_TO_DUE,
  TIME_FITS_MAX,
  TIME_TIGHT_MAX,
  TOP_LEVEL,
  TRACK_PARAGON_MIN_DAYS,
  TRACK_STAGE_SHARES,
  WEEK_QUESTS_PER_WEEK_MAX,
  WEEK_QUEST_ADD_MIN_CAP,
  WEEK_QUEST_CATCHUP_FACTOR,
  WEEK_QUEST_CHECKPOINT_FROM,
  WEEK_QUEST_FINAL_LAG_DAYS,
  WEEK_QUEST_PARTS_TODAY,
  WEEK_QUEST_ROWS_TODAY,
  WRITE_MARGIN,
  aimRankName,
  domainName,
  floorBase,
  interval,
  practiceBandMinutes,
  rankIndexAt,
  rankIndexForStage,
  retryReadDaysOf,
  stageLabelOf,
  topRankIndexOf,
  type ProficiencyParts,
} from "@/lib/roadmap-types";
import { proficiencyOf } from "@/lib/roadmap-proficiency";
import { PRODUCTION_KINDS, RETRIEVAL_KINDS, catalogLabelOf, type PracticeKind } from "@/lib/roadmap-catalog";
import {
  AIM_AWAY_DAYS,
  AIM_BACKOFF_FRESH_DAYS,
  AIM_DONE_SHOW_DAYS,
  AIM_DRAFT_SHOWS_MAX,
  AIM_LATER_DAYS,
  AIM_START_DAILY_DAYS,
  AIM_STEP_SNOOZE_DAYS,
} from "@/lib/roadmap-invite";
import { MOVED_DAY_MIN } from "@/lib/momentum-server";
import { TYPE_NAME } from "@/components/library/library-model";

export const metadata: Metadata = { title: "How it works" };

/**
 * Every number on the page comes from the modules that pay. Its only read
 * is Duty's settlement cursor, once Duty is live, for 'Duty is settled
 * through <day>' when settlement lags. The shell around it reads on every
 * route too (the loadout bar and the notices): rendered statically, those
 * would be baked in at build time and read the database during the build,
 * so this page renders per request like every other.
 */
export const dynamic = "force-dynamic";

/**
 * The published rules of life XP. Every constant is imported from the code
 * that prices and sizes tasks, and every example below is priced live by
 * the same `priceTask` the server pays with — so this page cannot describe
 * a rule the app does not apply, or a number it does not pay.
 */

const f2 = (n: number) => n.toFixed(2);
const f1 = (n: number) => n.toFixed(1);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

function Card({ title, sub, children, wide = false, id }: { title: string; sub?: string; children: ReactNode; wide?: boolean; id?: string }) {
  return (
    <section className={`card rules-card${wide ? " wide" : ""}`} id={id}>
      <h2 className="rules-h">{title}</h2>
      {sub && <p className="t-meta">{sub}</p>}
      <div className="rules-body">{children}</div>
    </section>
  );
}

function Formula({ children }: { children: ReactNode }) {
  return <p className="t-mono rules-formula">{children}</p>;
}

/** A small two-row table of inputs and what they give. Scrolls sideways on its own, never the page. */
function Samples({ head, rows }: { head: [string, string]; rows: [string, string][] }) {
  return (
    <div className="rules-scroll">
      <table className="rules-table">
        <tbody>
          <tr>
            <th scope="row" className="t-eyebrow">
              {head[0]}
            </th>
            {rows.map(([k]) => (
              <td key={k} className="num ink-2">
                {k}
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className="t-eyebrow">
              {head[1]}
            </th>
            {rows.map(([k, v]) => (
              <td key={k} className="num">
                {v}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * Where the knee pays half rate. Past the full rate g′(R) = KNEE_SCALE ÷ (KNEE_SCALE + R − KNEE_FULL_RATE), which is
 * ½ at R = KNEE_FULL_RATE + KNEE_SCALE (scripts/you-check.ts reads kneeG's own slope there).
 */
const KNEE_HALF_RATE_AT = KNEE_FULL_RATE + KNEE_SCALE;

/**
 * The blueprint's band of daily decay (its 3.1a): λ from 0.005 to 0.02 a day. A published reference, not a rule
 * the app applies; which levels it covers is read from the forgetting curve (decayBandLevels).
 */
const DECAY_BAND = { lo: 0.005, hi: 0.02 } as const;

/**
 * The ladder's levels whose daily decay falls inside DECAY_BAND at the baseline ease: λ = 1 ÷ S, the curve's own
 * stability (forgetting.ts stabilityOf), which is DESIGN_DECAY ÷ the interval. Null when none does.
 */
function decayBandLevels(): { from: number; to: number } | null {
  const levels: number[] = [];
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const lambda = 1 / stabilityOf(level, EASE_DEFAULT);
    if (lambda >= DECAY_BAND.lo && lambda <= DECAY_BAND.hi) levels.push(level);
  }
  return levels.length > 0 ? { from: levels[0], to: levels[levels.length - 1] } : null;
}

/**
 * The ground rules (docs/life-plan/blueprint-plan-2026-10-22.md P0; blueprint 4.1, 3.3a, 3.1a and 4.5), one
 * line each: XP is never spent, the knee is the fatigue breaker, forgetting's daily decay, and where chance
 * lives; P4 (blueprint 1.2) adds that avatar targets pay nothing, and P5 (blueprint 1.5, D9) that skills pay
 * nothing. Every number is read from the code that applies it (scripts/you-check.ts holds that none is typed by
 * hand), scripts/credits-check.ts holds the first line in the code, and scripts/status-check.ts the last two. P16: the
 * first line says whether credits count yet (CREDITS_LAUNCH_DAY: until the user's go they are built and not counted).
 */
function GroundRules({ momentumOn }: { momentumOn: boolean }) {
  const band = decayBandLevels();
  // Credits (P16): counted once the model is in force today; never while CREDITS_LAUNCH_DAY is null.
  const creditsCount = creditModelOn(todayKey()) != null;
  return (
    <Card id="ground-rules" title="Ground rules" sub="Spending, fatigue, forgetting, chance, targets and skills" wide>
      <ul className="rules-bullets">
        <li>
          XP is never spent; the Mall spends credits only. Nothing costs XP: emblems cost MP.{" "}
          {creditsCount
            ? `Credits are counted from your own rows (Credits, below). The Mall lists the rewards you price; a purchase burns exactly its price, never more than you have, and can be undone for ${MALL_UNDO_MINUTES} minutes.`
            : "Credits are built but not counted yet: they start at none on the day they are switched on. The Mall lists the rewards you price; nothing can be bought until credits count."}
        </li>
        <li>
          Fatigue breaker: full rate to {KNEE_FULL_RATE} raw a day, half rate at {KNEE_HALF_RATE_AT} raw, and the day
          stops at {KNEE_CAP} XP.{" "}
          {momentumOn
            ? "It is the daily knee (below) on what tasks, walks and workouts pay; the chest, personal bests and the roadmap's pay sit outside it, limited by their counts."
            : "It is the daily knee (below), shared by all life XP."}
        </li>
        <li>
          Daily decay = {DESIGN_DECAY.toFixed(3)} / interval; {DECAY_BAND.lo}–{DECAY_BAND.hi} is{" "}
          {band ? `L${band.from}–L${band.to}` : "no level"}. A card&apos;s recall falls as e^(−decay × (interval + days
          past due)), so it is {pct(DESIGN_RETENTION)} on the day it falls due; past its grace it loses a level for every{" "}
          {f1(FORGET_BAND * 100)}{" "}percentage points of recall below that. The grace is never under{" "}
          {GRACE_FLOOR_DAYS} days, so nothing fades or forgets within {GRACE_FLOOR_DAYS * 24}{" "}hours of falling due. Only
          days the nightly job ran count, and a right answer with no miss before it gives back every level the job took, but
          the card then holds its level instead of rising. The interval is the card&apos;s own (its level&apos;s, times its ease); the levels above are read at ease{" "}
          {EASE_DEFAULT}.
        </li>
        <li>
          Chance is limited to the chest and crits.{" "}
          {momentumOn
            ? "They are the only rolls that decide a payout, each sealed to the row it paid (Days, chests and perks, below). Other draws never set a price: they pick a card's wording, a boss's cards, a tie between task quests of equal score, the spread of a mid-level card's next review, and the points a typed formula is tested at."
            : "Neither is in force yet, so nothing that pays is random. Other draws never set a price: they pick a card's wording, a boss's cards, the spread of a mid-level card's next review, and the points a typed formula is tested at."}
        </li>
        <li>
          Avatar targets pay nothing: a target and its readings are a record of the desired self, never XP, MP or a
          level, and a number you log yourself is labelled self-reported.
        </li>
        <li>
          Skills pay nothing: a skill&apos;s hours are read from the minutes of the ticks linked to it, and a tier-up is a
          Seal, never XP, MP or a level.
        </li>
        {/* It names the Mall's tab, which is there only while credits count. */}
        {creditsCount && (
          <li>
            The Mall prices only the rewards you list (You › Mall), and none is listed for you. Play, rest days and sleep are
            never priced: a reward named for #play, sleep or a rest day is refused.
          </li>
        )}
      </ul>
    </Card>
  );
}

/**
 * Proof of work (blueprint 2.6; P23, decision D20): deep work counts its time. Its lines are proof.ts proofRuleLines
 * (every figure read from the code that applies it), rendered only once proof is in force (PROOF_LAUNCH_DAY), so before
 * the user's go this page shows no Proof card at all.
 */
function ProofRules({ launchDay }: { launchDay: DayKey }) {
  return (
    <Card id="proof" title="Proof of work: deep work counts its time" sub={`In force since ${longDayLabel(launchDay)}; nothing before it is judged again`} wide>
      <ul className="rules-bullets">
        {proofRuleLines().map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * The streak multiplier (blueprint 3.2a; P29, decision D25): Full days in a row raise C on every full tick. Its lines are
 * streak-mult.ts streakRuleLines (every figure read from the code that applies it), rendered only once the multiplier is
 * in force (STREAK_LAUNCH_DAY, with Duty live), so before the user's go this page shows no Streak card at all.
 */
function StreakRules({ launchDay }: { launchDay: DayKey }) {
  return (
    <Card id="streak" title="Streak: Full days in a row raise C" sub={`In force since ${longDayLabel(launchDay)}; a receipt before it is never repriced`} wide>
      <ul className="rules-bullets">
        {streakRuleLines().map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Review fatigue (blueprint 3.3b; P30, decision D26): the cognitive breaker, Fatigued once a day's answers reach 200. Its
 * lines are review-fatigue.ts fatigueRuleLines (every figure read from the code that applies it), rendered only once it
 * is in force (FATIGUE_LAUNCH_DAY), so before the user's go this page shows no Fatigue card at all.
 */
function FatigueRules({ launchDay }: { launchDay: DayKey }) {
  return (
    <Card id="fatigue" title="Fatigue: a long day of reviews" sub={`In force since ${longDayLabel(launchDay)}; no sleep rule, no penalty for a quiet day`} wide>
      <ul className="rules-bullets">
        {fatigueRuleLines().map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Side quests (blueprint 2.5; P31, decision D35): '#side' marks a one-off that expires at no cost, never a must, out of
 * the audit's rate. The '#side' line works without SIDE_QUESTS_LAUNCH_DAY, so the card is always here; its line on the
 * weekly audit's lane only while the audit is in force, and its line on the app's own detectors only once they run
 * (side-quests.ts sideRuleLines, every figure read from the code that applies it).
 */
function SideQuestRules({ detectors, audit }: { detectors: boolean; audit: boolean }) {
  return (
    <Card id="side-quests" title="Side quests: optional, and gone at no cost" sub={`At most ${SIDE_OPEN_MAX} open; never a must, never debt`} wide>
      <ul className="rules-bullets">
        {sideRuleLines({ detectors, audit }).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Next week's calibration (blueprint 5.2d; P32, decision D36): automatic for Today's three sizes and the capacity
 * suggestion, one tap for a must eased or a habit stepped up, never a price. Its lines are week-calibration.ts
 * calibrationRuleLines (every figure read from the code that applies it), rendered only once the weekly audit is in
 * force (AUDIT_LAUNCH_DAY: no copy, so no calibration, before it), so before the user's go this page shows no card.
 */
function CalibrationRules() {
  return (
    <Card id="calibration" title="Next week: calibrated from the audit" sub="Sizes by themselves; habits and musts only on your tap" wide>
      <ul className="rules-bullets">
        {calibrationRuleLines().map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Condition (blueprint 3.1b; P28, decisions D24 and D24b): an idle attribute or skill loses condition, never history.
 * Its lines are skill-decay.ts conditionRuleLines (every figure read from the code that applies it), rendered only once
 * condition decay is in force (the later of DECAY_LAUNCH_DAY and DUTY_LAUNCH_DAY, decayFromOf), so before the user's go
 * this page shows no Condition card at all.
 */
function DecayRules({ launchDay }: { launchDay: DayKey }) {
  return (
    <Card id="condition" title="Condition: idle is shown, never erased" sub={`In force since ${longDayLabel(launchDay)}; no day before it is idle`} wide>
      <ul className="rules-bullets">
        {conditionRuleLines().map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Credits (blueprint 4.1 and 4.2; P16, decisions D27 to D29): the published income table, read from credits.ts (the
 * model in force today, creditRows: every figure the model's or MP's own window), what the balance is, and what
 * credits never do. Rendered only once credits count (creditModelOn), so before CREDITS_LAUNCH_DAY this page shows no
 * Credits card at all; the Ground rules line says they are not counted yet. P17 (D28): it also says the capital
 * dividend stopped on the same day and the banked capital is kept, never converted.
 */
function CreditsRules({ launchDay, model }: { launchDay: DayKey; model: CreditModel }) {
  return (
    <Card id="credits" title="Credits: earned by doing" sub={`Counted since ${longDayLabel(launchDay)}, from none; nothing before it is counted`} wide>
      <Formula>balance = earned − bought + refunded</Formula>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            {creditRows(model).map((r) => (
              <tr key={r.kind}>
                <td className="b">{CREDIT_KIND_LABEL[r.kind]}</td>
                <td className="num">
                  {r.amount} {CREDIT_UNIT}
                </td>
                <td className="ink-2">{r.per}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="rules-bullets">
        <li>
          Credits are counted again from your own rows each time they are shown, and nothing about them is stored: an undo
          takes a quest&apos;s credits back, and a week counts once it is judged. Each line is priced by the table in force
          on its own day, so a later table never reprices a day already counted.
        </li>
        <li>
          XP is never spent or converted, and credits never become XP, MP or a level. Penalties never touch them: a missed
          must, a debt or a forgotten card costs what it always has, never a credit.
        </li>
        <li>No chance: every amount above is fixed. The chest and crits stay the only rolls, and the chest&apos;s credits are its fixed {model.threeOfThree}.</li>
        <li>
          Credits replaced the capital dividend: it stopped the day they started, and dividend still waiting to be claimed
          that day stopped with it. The capital you had banked is kept as it was on You › Stats, read only, and is never
          converted into credits.
        </li>
        <li>
          The Mall (You › Mall) lists the rewards you price, and only those: none is listed for you, and play, rest days
          and sleep are never priced. A purchase is permission now: Buy, then Confirm, burns exactly the price, never more
          than your balance (there is no overdraft and no credit line), and it can be undone for {MALL_UNDO_MINUTES}{" "}minutes.
          Like the rest of the Mall, it runs on honour: the app can&apos;t lock anything you do, so a purchase is a promise
          you keep.
        </li>
        <li>
          A balance goes below zero one way only: an undone quest takes back credits a purchase had already spent. It
          shows as it is (&ldquo;earn it back&rdquo;), nothing is charged for it, and buying waits until you are back at
          zero. No penalty ever takes credits.
        </li>
      </ul>
    </Card>
  );
}

const TIMING_WORDS: Record<Timing, string> = {
  ON_TIME: "On time: by a deadline, undated, any day of a planned task (planned days are never late), or yesterday recorded today",
  LATE: "After a deadline",
  MAKE_UP: "Making up a missed occurrence",
};

const MODE_WORDS: Record<LifePayMode, string> = {
  FULL: "An ordinary completion. Compulsory tasks pay the same: the flag raises the stakes, not the reward.",
  MVV: "The task's minimum version ('min: 10 pushups'). No streak bonus.",
  PLAY: "#play: logged and kept in the streak, never paid, so something done for its own sake is not turned into a job.",
  STUDY: "Study-linked ('review 20', 'add 3 ideas'): the reviews and ideas already paid, so the task pays nothing on top.",
  SESSION: "Paid by the walk: an exercise task a logged walk completed. The walk already paid (Walks and workouts, below), so the task pays nothing on top; it still keeps the run.",
};

const WEEKDAY_AFTER_SUNDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * What each life MP reason pays, in words built from the constants. Once
 * Duty is live a Full day is recorded by settlement and paid by the week
 * judge after the kept tracks (decision 6); before, the row says where its
 * payment comes from.
 */
function mpRows(dutyLive: boolean, model: LifeMpModel): { reason: LifeMintReason; amount: number; per: string; note?: string }[] {
  // Before momentum's launch, today's constants exactly; from it, the model in force (momentum.md §A.10).
  const mp = model.momentum ? model.mp : LIFE_MP;
  const ironLungs = lifeModsOf(new Set<PerkCode>(["V_IRON"])).bodyKeptMp;
  return [
    model.momentum
      ? { reason: "LIFE_WEEK_KEPT", amount: mp.WEEK_KEPT, per: "dated the week's Sunday, paid once the week is judged", note: `${TRACK_LABEL.BODY} +${ironLungs} with Iron lungs` }
      : { reason: "LIFE_WEEK_KEPT", amount: mp.WEEK_KEPT, per: "dated the week's Sunday, paid once the week is judged" },
    { reason: "GOAL_SHORT", amount: GOAL_RULES.SHORT.stated, per: "at 100%" },
    { reason: "GOAL_MID", amount: GOAL_RULES.MID.stated, per: "× progress" },
    { reason: "GOAL_LONG", amount: GOAL_RULES.LONG.stated, per: "× progress" },
    ...(model.momentum ? [{ reason: "LIFE_PLAN_WEEK" as const, amount: model.mp.PLAN_WEEK, per: "per kept plan week, after the kept tracks" }] : []),
    dutyLive
      ? { reason: "LIFE_FULL_DAY", amount: mp.FULL_DAY, per: "up to this per Full day", note: "paid when the week is judged, after the kept tracks" }
      : { reason: "LIFE_FULL_DAY", amount: mp.FULL_DAY, per: "per Full day", note: "pays from daily settlement" },
  ];
}

/** Every life MP reason's name (today's five and momentum's four). */
const MP_REASON_LABEL: Record<LifeMintReason, string> = { ...LIFE_MP_REASON_LABEL, ...MOMENTUM_MP_REASON_LABEL };

/** How the reasons that share the weekly cap read in a sentence. */
const CAPPED_WORDS: Record<LifeMintReason, string> = {
  LIFE_WEEK_KEPT: "kept weeks",
  GOAL_SHORT: "Short goals",
  LIFE_FULL_DAY: "Full days",
  GOAL_MID: "Mid goals",
  GOAL_LONG: "Long goals",
  LIFE_PLAN_WEEK: "kept plan weeks",
  LIFE_CHEST: "chests",
  LIFE_MILESTONE: "milestones",
  LIFE_CHECKPOINT: "checkpoints",
};

/** The level used to illustrate the XP scale. */
const SAMPLE_LEVEL = 10;
/** The first level, whose XP the POWER curve's copy also names (blueprint P3). */
const FIRST_LEVEL = 1;

/** A whole number of kept weeks after which the bonus stops growing. */
function bonusFullAt(): number {
  const most = keptWeekBonusPercent(10_000);
  let n = 1;
  while (keptWeekBonusPercent(n) < most - 1e-9) n++;
  return n;
}

/**
 * Tracks and kept weeks: every number below is read from life-economy.ts
 * and life-tracks.ts (scripts/you-check.ts holds that no figure in this
 * card is typed by hand). The level formula is the track curve in force
 * today (blueprint P3): ⌊√XP / 7⌋ until TRACK_CURVE_LAUNCH_DAY, Base·L^1.5
 * a level from it.
 */
function TracksRules() {
  const launchDay = lifeLaunchDay();
  const today = todayKey();
  const dutyLive = dutyPhaseOf(today, dutyLaunchDay()) === "live";
  const inForce = isLaunched(today, launchDay);
  const edge = `${String(DAY_START_HOUR).padStart(2, "0")}:00`;
  const judgeDay = WEEKDAY_AFTER_SUNDAY[WEEK_JUDGE_LAG_DAYS % WEEKDAY_AFTER_SUNDAY.length];
  const year = Math.floor(365 / 7);
  const fullAt = bonusFullAt();
  const pct = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB");
  // The life-MP model in force today: today's constants before momentum's launch, momentum.md §A.10 from it.
  const model = lifeMpModelOn(today);
  const cappedReasons: readonly LifeMintReason[] = model.momentum ? model.cappedReasons : CAPPED_REASONS;
  const weekCap = model.momentum ? model.weekCap : LIFE_MP_WEEK_CAP;
  const capped = cappedReasons.map((r) => CAPPED_WORDS[r]);
  // The track curve in force today (blueprint P3): SQUARE until TRACK_CURVE_LAUNCH_DAY, and always while it is null.
  const curve = trackCurveOn(today);
  const power = curve === "POWER";
  return (
    <Card
      title="Tracks and kept weeks"
      sub={inForce && launchDay ? `In force since ${longDayLabel(launchDay)}` : "Not yet in force: no week is judged and nothing here is paid yet"}
      wide
    >
      {power ? (
        <>
          <Formula>
            level L costs {TRACK_CURVE_BASE} · L^{TRACK_CURVE_EXPONENT} more XP
          </Formula>
          <Formula>
            level = min(L reached, {TRACK_DEPTH_GRACE} + ⌊depth⌋)
          </Formula>
        </>
      ) : (
        <Formula>
          level = min(⌊√XP / {TRACK_LEVEL_STEP}⌋, {TRACK_DEPTH_GRACE} + ⌊depth⌋)
        </Formula>
      )}
      <Formula>
        depth = {TRACK_DEPTH_WEEK_COEF} · √(kept weeks) + goal depth
      </Formula>
      <p>
        {TRACK_LABEL.BODY}, {TRACK_LABEL.DUTY}, {TRACK_LABEL.CRAFT} and {TRACK_LABEL.CARE}{" "}each start with no XP and no level;
        a track&apos;s XP is the life XP its tasks paid. Level {SAMPLE_LEVEL} needs {xpForLevel(SAMPLE_LEVEL, curve).toLocaleString("en-GB")} XP
        {power ? (
          <>
            {" "}
            in all, level {FIRST_LEVEL} needs {xpForLevel(FIRST_LEVEL, curve).toLocaleString("en-GB")} (each level costs more than the one before)
          </>
        ) : null}
        , and a year of kept
        weeks ({year}) allows level {depthCap(trackDepth(year))}. XP past the cap is banked, never lost: it counts the
        moment a kept week raises the cap. A paid Mid goal adds {GOAL_DEPTH.MID} depth to its track and a paid Long goal{" "}
        {GOAL_DEPTH.LONG}, at most {GOAL_DEPTH_CAP} per track.
      </p>
      <ul className="rules-bullets">
        <li>
          {TRACK_LABEL.CRAFT} and {TRACK_LABEL.CARE} keep their week with completions on at least {KEPT_MIN_DAYS} days and at
          least {KEPT_MIN_RAW} raw XP.
        </li>
        <li>
          {TRACK_LABEL.BODY} needs the same, plus {BODY_EFFORT_MINUTES} effort minutes from {CATEGORY_LABEL[EFFORT_CATEGORY]}{" "}
          tasks, walks and workouts. A task&apos;s minutes ×{" "}
          {EFFORT_WEIGHT.STANDARD} at {BAND_META.STANDARD.label}, × {EFFORT_WEIGHT.DEMANDING} at {BAND_META.DEMANDING.label} or{" "}
          {BAND_META.SEVERE.label}, × {EFFORT_WEIGHT.INTRO} at {BAND_META.INTRO.label}. A walk&apos;s or a workout&apos;s × {MOMENTUM.EX_EFFORT_WEIGHT.MODERATE} when Moderate, ×{" "}
          {MOMENTUM.EX_EFFORT_WEIGHT.VIGOROUS} when Vigorous. A gym session earns XP but adds no effort minutes of its own.
        </li>
        <li>
          {TRACK_LABEL.DUTY}: any missed must breaks the week. With {DUTY_MIN_OCCURRENCES} or more musts due that week,{" "}
          {KEPT_MIN_RAW} raw XP is all it needs, on any number of days; with fewer, it needs {DUTY_FALLBACK_COMPLETIONS}{" "}
          {TRACK_LABEL.DUTY} completions on {KEPT_MIN_DAYS} days and {KEPT_MIN_RAW} raw XP. A must done at its minimum holds;
          #play and study tasks never count.
        </li>
      </ul>
      <p>
        A week runs Monday to Sunday and is judged from {judgeDay} {edge} after its Sunday, so a Sunday ticked the next day
        still counts. A judged week is final. Up to {WEEK_JUDGE_MAX_WEEKS} weeks are judged at a time, oldest first.
      </p>
      <p>
        A run of kept weeks lifts the track&apos;s share of its traits: +{pct(keptWeekBonusPercent(1))}% after one, and
        +{pct(keptWeekBonusPercent(fullAt))}% (the most) from {fullAt}{" "}in a row. Streak amplifiers never touch it. A
        track&apos;s tasks shift which traits it feeds, but its share of any one trait is at most its starting share
        or {TRACK_SHARE_CAP}%, whichever is more.
      </p>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            {mpRows(dutyLive, model).map((r) => (
              <tr key={r.reason}>
                <td className="b">{MP_REASON_LABEL[r.reason]}</td>
                <td className="num">
                  <span className="cur">
                    <CurrencyGlyph kind="mp" />
                    {mpFigure(r.amount)}
                    <span className="sr-only"> MP</span>
                  </span>
                </td>
                <td className="ink-2">
                  {r.per}
                  {r.note ? ` · ${r.note}` : ""}
                  {(cappedReasons as readonly string[]).includes(r.reason) ? " · weekly cap" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        At most {weekCap} MP a life week from {capped.slice(0, -1).join(", ")} and {capped[capped.length - 1]}{" "}
        together: Short goals take their share first, then kept tracks, {model.momentum ? "then kept plan weeks, " : ""}then Full days.
      </p>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            <tr>
              <th scope="col" className="t-eyebrow">
                Goal
              </th>
              <th scope="col" className="t-eyebrow">
                States
              </th>
              <th scope="col" className="t-eyebrow">
                Pays
              </th>
              <th scope="col" className="t-eyebrow">
                Set at least
              </th>
              <th scope="col" className="t-eyebrow">
                Paying at most
              </th>
              <th scope="col" className="t-eyebrow">
                Depth
              </th>
            </tr>
            {Object.values(GOAL_RULES).map((g) => (
              <tr key={g.horizon}>
                <td className="b">{g.name}</td>
                <td className="num">
                  <span className="cur">
                    <CurrencyGlyph kind="mp" />
                    {mpFigure(g.stated)}
                    <span className="sr-only"> MP</span>
                  </span>
                </td>
                <td className="ink-1">{g.binary ? "when finished" : `× progress, from ${pct(g.bar * 100)}%`}</td>
                <td className="num">
                  {g.minLifetimeDays} {g.minLifetimeDays === 1 ? "day" : "days"}
                </td>
                <td className="ink-1">
                  {g.maxPaying} {g.window === "LIFE_WEEK" ? "a life week" : `in ${g.windowDays} days`}
                </td>
                <td className="num">+{g.depth}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        {MASTERY_DECAY_RULE} A goal states its MP when it is set, and that figure never changes. Closing is final: a goal closed below its bar
        pays nothing. A goal past its due day is carried, never owed, until you reschedule or close it. Goal depth is capped
        at {GOAL_DEPTH_CAP} per track. Goals never pay XP.
      </p>
    </Card>
  );
}

// ─── The rewards in eight lines, and the level ──────────────────────────────

/** One line for each thing the screens show, in their words. level-check holds the figures to the code that pays. */
const REWARD_LINES: readonly (readonly [name: string, line: string])[] = [
  ["Level", "Tasks, walks, workouts, cards and milestones add XP. XP fills your level, and a level is never lost for a missed day."],
  ["Chest", "Two of three things open the day's chest: your goal, your body, one task."],
  ["Week medal", "3 days with something done is bronze, 5 silver, 6 gold."],
  ["Skill points", "Each level gives one skill point. Spend it on a perk."],
  ["MP", "MP buys emblems. It comes from chests, kept weeks, milestones and cards you master."],
  ["Goal progress", "Practise the hours, learn the cards, then take the test."],
  ["Day number", "The days with something done. It only goes up."],
  ["Rest day", "A rest day covers a missed day by itself, so your week still counts it. You get one for every 10 days (7 with Steady hand), and hold two."],
];
const LEVEL_SAMPLES = [1, 2, 3, 5, 10, 20, 30];
/** How many days with something done it takes until the day's three are full size: counted off the rule itself (days.ts). */
const FIRST_DAYS = (() => {
  const done = new Set<DayKey>();
  const today = "2026-01-31";
  while (smallStart(done, today)) done.add(addDays(today, -1 - done.size));
  return done.size;
})();

function RewardRules() {
  return (
    <>
      <Card id="rewards" title="What you earn" sub="Each thing the screens show, in a line" wide>
        <ul className="rules-bullets">
          {REWARD_LINES.map(([name, line]) => (
            <li key={name}>
              <b className="ink-0">{name}.</b> {line}
            </li>
          ))}
        </ul>
        {/* What is different while an account is new, in one place. */}
        <p>
          <b className="ink-0">Your first days ask for less.</b> Until {FIRST_DAYS} days have something done, two of the three can be
          small: Move {QUEST.SMALL.MOVE} min, and any {QUEST.SMALL.ANY}{" "}task. Your first week counts from the day you begin, so
          its medal can ask for fewer days. Your first chest is set, not drawn, and you start with {MOMENTUM_START_FREEZES} rest day.
        </p>
      </Card>

      <Card title="Your level" sub="One number for everything you do" wide>
        <Formula>level n starts at {LEVEL_XP} · n² XP</Formula>
        <Samples head={["level", "XP"]} rows={LEVEL_SAMPLES.map((n) => [String(n), levelStart(n).toLocaleString("en-GB")])} />
        <ul className="rules-bullets">
          <li>
            Tasks, habits, practice, walks, workouts, milestones and chests add their XP in full. A card you remember adds {CARD_XP.kept}{" "}
            XP, or {CARD_XP.keptLong} when you had not seen it for {CARD_XP.longDays} days. A new card adds {CARD_XP.write}, at
            most {CARD_XP.writeDayMax} a day. A card adds {CARD_XP.sameDay} on the day you wrote it, and {CARD_XP.again}{" "}
            while it recovers from a miss. Cards add at most {CARD_DAY_MAX} XP a day.
          </li>
          <li>XP from before this rule stays as it was.</li>
          <li>
            Each day is summed on its own and is never below zero, so a slipped card or a debt takes nothing from another
            day. Beyond that, your level goes down only when you undo something or reset your data.
          </li>
          <li>
            Every {LEVELS_PER_PICK} levels bring a gift, and a new sky, up to the last one at level{" "}
            {(SKY_LADDER.length - 1) * LEVELS_PER_PICK}. Of a gift you pick one thing for good: an object of one of the two
            shelves you did most for, or an emblem that guards your cards. With no card to guard yet, it is one of three
            objects. It waits until there is something to choose. Your title and your crest follow your level.
          </li>
        </ul>
      </Card>
    </>
  );
}

// ─── Field levels ───────────────────────────────────────────────────────────

/** Domain levels for the Field samples: the inputs are examples, every result is xp.ts fieldLevel's. */
const FIELD_LEVEL_SAMPLES: readonly (readonly number[])[] = [[8], [8, 2], [5, 5, 5, 5], Array.from({ length: 30 }, () => 1)];

/** "30 × 1" for a long run of one level, "5, 5, 5, 5" otherwise. */
function levelsLabel(levels: readonly number[]): string {
  return levels.length > 4 && levels.every((l) => l === levels[0]) ? `${levels.length} × ${levels[0]}` : levels.join(", ");
}

/** Field levels, depth first: the numbers and every sample are xp.ts's. */
function LevelsRules() {
  const share = DEPTH_FIRST_SHARE;
  const many = FIELD_LEVEL_SAMPLES[FIELD_LEVEL_SAMPLES.length - 1];
  return (
    <Card title="Field levels" sub="Depth first: your best counts fully, the next half, the next a quarter" wide>
      <Formula>
        Field level = ⌊best Topic + {share} × next + {share * share} × next + …⌋
      </Formula>
      <p>
        A Topic&apos;s level is the lowest of three: what its points reach, how deep its best idea has gone, and the level of
        its {HELD_BY_IDEAS}th-best idea. With fewer than {HELD_BY_IDEAS} ideas it stays at level 1, and with none it is level 0.
        Once {HELD_BY_IDEAS} ideas are mastered, only points and depth decide.
      </p>
      <p>
        A Field&apos;s level comes from its Topics, best first: your best Topic counts fully, the next half, the next a
        quarter, and so on. A Field always stays below twice its best Topic, so its level says how deep you have gone, and
        each extra Topic adds less than the one before: {many.length} Topics at level {many[0]} make a Field of level{" "}
        {fieldLevel([...many])}.
      </p>
      <Samples head={["Topics", "Field"]} rows={FIELD_LEVEL_SAMPLES.map((d) => [levelsLabel(d), String(fieldLevel([...d]))])} />
      <p>
        Traits still count breadth: each Field gives them ⌊Σ Topic level^{BREADTH_EXPONENT}⌋ over all its Topics, so
        working many Topics opens emblems at the same pace as before.
      </p>
    </Card>
  );
}

// ─── Momentum (docs/life-plan/momentum.md; shown only once it is live) ───────────────

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const pctOf = (share: number) => `${Number((share * 100).toFixed(1))}%`;
const pctFig = (n: number) => `${Number(n.toFixed(1))}%`;
const BRANCH_WORD: Record<Branch, string> = { DISCIPLINE: "Discipline", PATHFINDER: "Pathfinder", VITALITY: "Vitality" };
const BRANCH_FOR: Record<Branch, string> = {
  DISCIPLINE: "tasks, chains and rest days",
  PATHFINDER: "goals and roadmaps",
  VITALITY: "walks and exercise",
};
const TIER_WORD: Record<1 | 2 | 3 | 4, string> = { 1: "Tier I", 2: "Tier II", 3: "Tier III", 4: "Capstone" };
/** One perk's mods, to publish what a perk changes from the code that applies it. */
const withPerk = (code: PerkCode) => lifeModsOf(new Set<PerkCode>([code]));

/**
 * The one bank of rest days (blueprint P21; decision D19): the momentum freezes under their published name. Every
 * number is momentum.ts's, rest-tokens.ts's or duty-economy's; what a token does for musts is said only once Duty is
 * live (before, it says when that starts, if a day is set).
 */
function RestTokenRules({ duty }: { duty: { live: boolean; launchDay: DayKey | null } }) {
  const spare = withPerk("D_SPARE").freezeMax;
  return (
    <Card id="rest-tokens" title={`${REST_TOKENS_WORD}: one bank`} sub="Each covers one missed day; the same number everywhere" wide>
      <ul className="rules-bullets">
        <li>
          You start with {MOMENTUM_START_FREEZES} and earn one for every {MOMENTUM.FREEZE_EVERY}{" "}days with something done
          ({withPerk("D_STEADY").freezeEvery} with Steady hand). A rare chest, or a kept Body week with Recovery, adds one. You
          hold at most {MOMENTUM.FREEZE_MAX} ({spare} with Spare flame). They are never bought.
        </li>
        <li>
          A missed day uses at most {REST_TOKENS_PER_DAY}, by itself, while your days in a row are alive: they hold, and the
          week still counts that day. It adds nothing to the day number.
        </li>
        {duty.live ? (
          <li>
            A settled day with a must still open that would owe a debt uses one too, whether or not you did other things
            that day, while the rest day is still free: your days in a row come first, so one already covering a later empty
            day stays there and those musts are owed. It excuses every must that day, and nothing is owed. Today&apos;s
            Record yesterday can use one by hand for a day with nothing on it.
          </li>
        ) : (
          <li>
            Once Duty starts{duty.launchDay ? ` (${longDayLabel(duty.launchDay)})` : ""}, a rest day may also excuse a
            day&apos;s missed musts, one a day. Until then nothing is owed, so it only covers a missed day.
          </li>
        )}
        <li>
          The minimum version, make-ups and rest days work as before: a minimum keeps a must, a make-up repays a debt, and a
          declared rest, sick or vacation day holds your days in a row and uses none of these.
        </li>
      </ul>
    </Card>
  );
}

/**
 * Momentum's published rules (momentum.md §A–§B): the days and their rest days, Today's three and the chest
 * (its odds from chestOdds, the one function the server's drop table publishes), crits and chains, walks,
 * the roadmap's pay and Life perks (the Life tree; D6). Every number is read from momentum.ts and the modules that
 * pay; nothing below is typed by hand. Rendered only once momentum is live (momentumLive), so before
 * MOMENTUM_LAUNCH_DAY this page is exactly what it was.
 */
/**
 * What a chest holds beside its amount, and what is won by doing: the chances by the weights the draw itself uses, each
 * chest and each threshold from the lists that win them.
 */
function FindRules() {
  const { object, objectNew, line, treat, back, boost } = FIND_WEIGHTS;
  const all = object + line + treat + back + boost;
  const share = (w: number) => pctOf(w / all);
  const finds: readonly { name: string; w: number; what: ReactNode }[] = [
    { name: "An object", w: object, what: <>for one of {TOPIC_IDS.length} shelves, a topic each, with {SHELF_SIZE} on it</> },
    { name: "A quote", w: line, what: <>to keep, so it comes back after a check-up it fits</> },
    { name: "A treat", w: treat, what: <>small, or one of your own; while {TREATS_OPEN} are not taken yet, no more come</> },
    { name: "A look back", w: back, what: <>a place you liked or a step you passed, at least {BACK_AFTER} days ago</> },
    { name: "A boost", w: boost, what: <>+{BOOST_XP} XP from the next day on, with your next practice or the next time you move for ten minutes</> },
  ];
  return (
    <Card id="collection" title="Something to keep" sub="What a chest holds beside its amount, and what is won by doing" wide>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            <tr>
              <th scope="col" className="t-eyebrow">
                Find
              </th>
              <th scope="col" className="t-eyebrow">
                Chance
              </th>
              <th scope="col" className="t-eyebrow">
                What it is
              </th>
            </tr>
            {finds.map((f) => (
              <tr key={f.name}>
                <td className="b">{f.name}</td>
                <td className="num">{share(f.w)}</td>
                <td className="ink-1">{f.what}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="rules-bullets">
        <li>
          These are the chances when all five can come. One that can&apos;t is left out and the others share its part; the chest
          itself shows the chances of that day. Only an object comes twice running while anything else is left. A boost comes at
          least {BOOST_GAP}{" "}chests after the last, and at most {BOOSTS_A_WEEK} are paid a week.
        </li>
        <li>
          Your first find is an object, for sure. A rare chest holds two finds and you pick one, except your first chest. With
          Warm-up, any chest after your first does too, when you moved {WARM_MINUTES}{" "}minutes that day before you opened it. The
          other can still come later.
        </li>
        <li>
          An object is of a topic you did that day, your main goal&apos;s × {MAIN_WEIGHT}, else of the last {RECENT_DAYS} days,
          else of any you ever did. With none of its objects left to find, one you have comes again in polished stone, and after
          that in gold. From chest {NEAR_FROM} on, at most {pctOf(NEAR_SHARE)} of objects are of a topic close to
          yours, and {pctOf(NEAR_SHARE_FULL)} once your own have only finishes left. With only
          topics left that you never did, an object weighs {objectNew}{" "}in place of {object}. With Scout you pick the topic of your
          next object once a week, in your collection: it counts from the next day&apos;s chest and until a chest has held one.
        </li>
        <li>
          {DOING_AT.length} objects of each topic are won by doing, at {DOING_AT.join(", ")} things done in it.{" "}
          {deedWords("places")}
        </li>
        <li>
          The head start: what you reached makes the next related goal easier, as a third language comes easier after two. A
          goal reached with its practice done counts one, and so do {HEAD_DEEDS.join(" and ")}{" "}
          things done in a topic, times how closely that topic is related to the goal&apos;s, as listed below. One of the same topic adds {pctOf(headShare(1))}{" "}
          to the XP of the goal&apos;s practice and takes about as much off the practice, in whole times and from
          its first step on; one of a topic {pctOf(kinOf("running", "sport"))} related, as running and sport are, adds {pctOf(headShare(kinOf("running", "sport")))}. Two of the same topic add {pctOf(headShare(2))}, three {pctOf(headShare(3))}, never more than{" "}
          {pctOf(HEAD_MOST)}. The test stays the same.
        </li>
        <li>
          What you have stays, whatever you undo, rename or delete. But for the boost no object, coin or chest pays XP, MP or a
          day. All of it is in <Link href={COLLECTION_PATH}>your collection</Link>.
        </li>
      </ul>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            <tr>
              <th scope="col" className="t-eyebrow">
                Chest
              </th>
              <th scope="col" className="t-eyebrow">
                Won with
              </th>
            </tr>
            {WOODS.map((w) => (
              <tr key={w.id}>
                <td className="b">{w.name}</td>
                <td className="ink-1">{w.how}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rules-scroll">
        <table className="rules-table">
          <tbody>
            <tr>
              <th scope="col" className="t-eyebrow">
                Topic
              </th>
              <th scope="col" className="t-eyebrow">
                Related, for the head start
              </th>
            </tr>
            {TOPIC_IDS.filter((id) => id !== "path").map((id) => (
              <tr key={id}>
                <td className="b">{topicName(id)}</td>
                <td className="ink-1">{kinOfTopic(id).map((k) => `${topicName(k.id)} ${pctOf(k.kin)}`).join(", ") || "Only itself"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function MomentumRules({ launchDay, duty }: { launchDay: DayKey; duty: { live: boolean; launchDay: DayKey | null } }) {
  const C = MOMENTUM.CHEST;
  const odds = chestOdds();
  const winds = chestOdds(withPerk("P_WINDS").windsRareBonus);
  const D = lifeModsOf(new Set<PerkCode>());
  const tiers = ([1, 2, 3, 4] as const).map((t) => ({ t, cost: PERKS.find((p) => p.tier === t)?.cost ?? 0, gate: TIER_GATE[t] }));
  const flames = COSMETICS.filter((c) => c.kind === "FLAME").length;
  const trims = COSMETICS.length - flames;
  const longChain = withPerk("D_CHAIN").chainCap;
  const week = needOf(7)!;
  const firstFlame = COSMETICS.find((c) => c.id === FIRST_CHEST.flame)?.name;
  return (
    <>
      <Card id="momentum" title="Days with something done" sub={`In force since ${longDayLabel(launchDay)}`} wide>
        <ul className="rules-bullets">
          <li>
            A day counts with any task of your own ticked (the minimum and #play count), a walk of {MOMENTUM.EX_STREAK_MIN}{" "}
            minutes or more, a card answered, a new card, a checkpoint taken, or a milestone of your goal that pays. An undo takes
            its tick back. A work tab is never part of it, and neither is a card the app files from an older note. A
            run, ride, swim or gym session of {MOVED_DAY_MIN}{" "}minutes or more counts too.
          </li>
          <li>
            The day number is every such day since {longDayLabel(launchDay)}. A missed day takes nothing from it.
          </li>
          <li>
            A week&apos;s medal counts its days with something done and its rest days: {week.bronze} is bronze, {week.silver}{" "}
            silver, {week.gold}{" "}gold. The days before your first one are left out, and so are days set aside as ill or away, up
            to {AWAY_BACK_DAYS}{" "}days back. The week then asks for fewer, and with fewer than three days left it has no medal.
          </li>
          <li>
            Days in a row end today, or yesterday while today is still empty. A <a href="#rest-tokens">rest day</a>{" "}covers a
            missed day between them by itself; the day it covers doesn&apos;t count. Recording yesterday before today ends gives
            that rest day back.
          </li>
          <li>{RUN_MILESTONES.join(", ")} days in a row is a Seal, once ever each.</li>
          <li>
            On a day with nothing done and no check-up yet, the bell names one small thing from{" "}
            {hh(MOMENTUM_NUDGE.BELL_FROM_HOUR)}. From {hh(MOMENTUM_NUDGE.PUSH_FROM_HOUR)} one push may follow, at most one a day
            and never after {hh(MOMENTUM_NUDGE.PUSH_UNTIL_HOUR)}. After {MOMENTUM_NUDGE.STOP_AFTER} in a row without an answer it
            stops until you do something or check in. Turn it off in Settings › Notifications.
          </li>
        </ul>
      </Card>

      <RestTokenRules duty={duty} />

      <Card title="Today's three and the chest" sub="Three named actions, picked once a day from your own due list" wide>
        <ul className="rules-bullets">
          <li>
            Goal: your main goal&apos;s practice, or today&apos;s roadmap practice, step or checkpoint, or else this week&apos;s card to add, reviews (at most{" "}
            {QUEST.REVIEWS_MAX}) or one idea. The last three show as Mind. A practice that is exercise is your Body one instead.
          </li>
          <li>
            Body: an exercise task due today, else Move {QUEST.MOVE_MINUTES} min ({QUEST.MOVE_EASY_MINUTES}{" "}once the
            week&apos;s {BODY_EFFORT_MINUTES} effort minutes are met). One walk, run, ride, swim or gym
            session of that length is enough, or an exercise task.
          </li>
          <li>
            Task: your biggest due task by its price, × {QUEST.COMPULSORY_MULT} for a must and × {QUEST.DEADLINE_MULT} when its
            deadline is today or past; with none, any {QUEST.ANY_TASKS} tasks done in full. It can be swapped {D.taskSwaps}× a day
            ({withPerk("D_SWAP").taskSwaps}× with Second look); the first of the three {withPerk("P_SCOUT").planSwaps}× with Scout.
          </li>
          <li>
            In your first {FIRST_DAYS} days with something done, and the first two days back after two or more missed days, these are
            smaller: Move {QUEST.SMALL.MOVE} min, and any {QUEST.SMALL.ANY}{" "}task that is not itself one of the three.
          </li>
          <li>
            Nothing is asked until there is a task, a habit or a goal, or something is done. A task done at its minimum closes its
            own of the three, but is not one of the any {QUEST.ANY_TASKS}, and neither is #play. One that can no longer be done, as when
            its task is put away, gives way to another by itself.
          </li>
          <li>
            Any {CHEST_NEED}{" "}of them open the day&apos;s chest. Missing it costs nothing, and a chest left unopened opens by itself once the day
            is over. The opening screen shows how many are done. A task counts as you tick it; cards, minutes and a new card
            count once they are saved. On a hard day the line is not there.
          </li>
        </ul>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Chest
                </th>
                <th scope="col" className="t-eyebrow">
                  Chance
                </th>
                <th scope="col" className="t-eyebrow">
                  Holds
                </th>
              </tr>
              <tr>
                <td className="b">Common</td>
                <td className="num">{pctFig(odds.common)}</td>
                <td className="ink-1">+{C.COMMON.xp} XP</td>
              </tr>
              <tr>
                <td className="b">Uncommon</td>
                <td className="num">{pctFig(odds.uncommon)}</td>
                <td className="ink-1">+{C.UNCOMMON.mp} MP</td>
              </tr>
              <tr>
                <td className="b">Rare · rest day</td>
                <td className="num">{pctFig(odds.freeze)}</td>
                <td className="ink-1">a rest day; when you hold all you can, +{C.DUPLICATE_MP} MP</td>
              </tr>
              <tr>
                <td className="b">Rare · hoard</td>
                <td className="num">{pctFig(odds.hoard)}</td>
                <td className="ink-1">
                  +{C.HOARD.xp} XP and +{C.HOARD.mp} MP
                </td>
              </tr>
              <tr>
                <td className="b">Rare · look</td>
                <td className="num">{pctFig(odds.cosmetic)}</td>
                <td className="ink-1">
                  one of {flames} flame skins and {trims}{" "}chest trims you don&apos;t own; with all owned, +{C.DUPLICATE_MP} MP
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          <li>
            Your first chest is set: {FIRST_CHEST.xp} XP, {FIRST_CHEST.mp} MP and the {firstFlame} flame. The first chest after a gold
            week is a rare one. Neither counts toward the line below.
          </li>
          <li>
            A rare at least every {C.PITY_AFTER} chests. With Fair winds it is at least every{" "}
            {withPerk("P_WINDS").pityAfter}, and a rare is {pctFig(winds.rare)} instead of {pctFig(odds.rare)} (the points come from Common).
          </li>
          <li>
            At most {MOMENTUM.CHEST_POOL_CAP} MP a life week come from chests; beyond that each MP pays{" "}
            {MOMENTUM.CHEST_MP_OVERFLOW_XP}{" "}XP, so a chest is never empty. A chest&apos;s XP goes to the track of
            that day&apos;s task and to your level.
          </li>
          <li>
            Every chance here is a sealed roll: a keyed hash of your account, the day and the item, stored on the row it paid.
            Opening again, undoing and ticking again, or another device gives the same result.
          </li>
        </ul>
      </Card>

      <Card title="A lighter day, and coming back" sub="Two screens on Now that make the list shorter" wide>
        <ul className="rules-bullets">
          <li>
            A lighter day keeps what can&apos;t wait and {LIGHT_KEEP}{" "}things of your own, or fewer when the chest needs fewer: your
            main goal&apos;s practice first, {MIN_PRACTICE}{" "}min of it, then the shortest. The rest goes where Tomorrow sends it. It is asked after a
            hard check-up, and is under See all on any day with {LIGHT_FROM}{" "}things or more to take off.
          </li>
          <li>
            A habit left out for the day is skipped, so its streak holds. The day still counts with one thing done. What it keeps
            counts for the chest where it can, and may not be enough to open it.
          </li>
          <li>
            After {WELCOME_AFTER}{" "}days or more away, {LEFT_MIN}{" "}or more things left over are sorted together: the first {LEFT_KEPT}{" "}are
            set to stay and the others to move, {LEFT_PER_DAY}{" "}a day from tomorrow. Nothing is set to be dropped. A dropped one can be
            brought back from See all for {DROPPED_DAYS}{" "}days.
          </li>
          <li>Each of the two has one Undo for all of it.</li>
        </ul>
      </Card>

      <FindRules />

      <Card title="Doubles and chains" sub="A tick that pays double, and a nudge to start the next thing" wide>
        <Formula>raw = B × E × T × C × D × V × K × S × M × X</Formula>
        <ul className="rules-bullets">
          <li>
            S: your perks that apply to the tick: Steady hand × {withPerk("D_STEADY").taskFullMult}, Deep work ×{" "}
            {withPerk("D_DEEP").deepMult} on Demanding and Severe, Frog eater × {withPerk("D_FROG").frogMult}{" "}on the one task
            named in today&apos;s three, Practice makes × {withPerk("P_PRACTICE").practiceMult} on goal and roadmap practice, and the head start on
            the practice of a goal that has one.
          </li>
          <li>
            M, the chain: a full tick links to the one before when it was started within {MOMENTUM.CHAIN_WINDOW_MIN} minutes of
            finishing it ({withPerk("D_LINK").chainWindowMin} with Quick link) and not sooner than{" "}
            {pctOf(MOMENTUM.CHAIN_MIN_SHARE)} of its own estimate, so ticking a batch at once never links. Each link adds {MOMENTUM.CHAIN_STEP} to M, for
            up to {MOMENTUM.CHAIN_CAP} links (× {f2(chainMult(MOMENTUM.CHAIN_CAP))}; {longChain} links, ×{" "}
            {f2(chainMult(longChain, longChain))}, with Long chain).
          </li>
          <li>
            X, the double: a full, paying tick of your own (a manual tick, Again, the step that finishes it, or yesterday
            recorded) doubles {pctOf(MOMENTUM.CRIT_P)} of the time ({pctOf(withPerk("D_LUCK").critP)} with Lucky strike) and pays
            × {MOMENTUM.CRIT_MULT} (× {withPerk("D_MASS").critMult} with Critical mass), at most {MOMENTUM.CRIT_DAY_MAX} a day.
            Never the minimum, #play, a study task, a make-up, an automatic tick or a work tab. The roll is sealed per task per
            day, so undoing and ticking again gives the same answer.
          </li>
          <li>
            A row&apos;s ≈ includes S and M, never X: a double is announced when it lands, and its receipt shows the sealed roll.
            Everything stays inside the daily knee; the most one completion can now be priced at is{" "}
            <span className="t-mono">{f1(RAW_WORST_CASE_MOMENTUM)}</span>.
          </li>
        </ul>
      </Card>

      <Card title="Walks and workouts" sub="Body XP from what you log, through one curve a day">
        <Formula>
          X(W) = {MOMENTUM.EX_A} · (1 − e^(−W / {MOMENTUM.EX_H})), W = the day&apos;s weighted minutes, at most {MOMENTUM.EX_DAY_W_CAP}
        </Formula>
        <ul className="rules-bullets">
          <li>
            A walk&apos;s intensity comes from its pace and slope (the ACSM walking equation): Light, under{" "}
            {MOMENTUM.EX_MET_MODERATE} MET, counts × {MOMENTUM.EX_PAY_WEIGHT.LIGHT} ({withPerk("V_WARM").lightWeight} with Warm-up);
            Moderate × {MOMENTUM.EX_PAY_WEIGHT.MODERATE}; Vigorous, from {MOMENTUM.EX_MET_VIGOROUS} MET, ×{" "}
            {MOMENTUM.EX_PAY_WEIGHT.VIGOROUS}. At most {MOMENTUM.EX_SESSION_MINUTES_CAP} minutes a session.
          </li>
          <li>
            A run, a ride, a swim or a row is judged by its speed or its watts. The gym, yoga, a sport and the rest have a set
            value each, and the gym&apos;s is Moderate. How hard it felt, your heart rate and the weight on the bar never change it.
          </li>
          <li>
            The curve is the day&apos;s and sits inside the daily knee, so two sessions pay exactly what one session of
            both would. One under {EX_SESSION_MIN_MINUTES} minutes pays nothing. Nor does a walk faster than{" "}
            {MOMENTUM.EX_SPEED_REFUSE_KMH} km/h, a run slower than {SESSION_REFUSE.RUN_MIN_KMH} or faster than{" "}
            {SESSION_REFUSE.RUN_MAX_KMH} km/h, a ride faster than {SESSION_REFUSE.CYCLE_MAX_KMH} km/h, a swim faster than{" "}
            {splitLabel(SESSION_REFUSE.SWIM_MIN_SEC_PER_100, 100)}, or a row faster than{" "}
            {splitLabel(SESSION_REFUSE.ROW_MIN_SEC_PER_500, 500)}. A session pays on its own day or up to {EX_PAY_BACK_DAYS} day
            back; older ones are only recorded.
          </li>
          <li>
            Walks earn XP when Health Connect brings them in. Any other workout from there is only recorded. To earn its XP, log
            it here, then delete the one from Health Connect. It won&apos;t come back.
          </li>
          <li>
            A walk that counts as an exercise task completes it, and the task pays nothing on top (K: paid by the walk). Any
            other session that counts as a task ticks it at the task&apos;s own price, then adds what it is worth above that. A
            walking best pays {MOMENTUM.PR_XP} XP ({withPerk("V_PACER").prXp} with Pacer), once a measure a life week, after{" "}
            {MOMENTUM.PR_MIN_PRIOR_SESSIONS} paid walks. No other best pays.
          </li>
        </ul>
      </Card>

      <Card title="What goals and the roadmap pay" sub="Outside the daily knee; counts limit it, not the knee">
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <td className="b">Goal finished, or a roadmap milestone reached</td>
                <td className="num">+{MOMENTUM.MILESTONE_XP} XP</td>
                <td className="num">
                  <span className="cur">
                    <CurrencyGlyph kind="mp" />
                    {mpFigure(MOMENTUM.MILESTONE_MP)}
                    <span className="sr-only"> MP</span>
                  </span>
                </td>
              </tr>
              <tr>
                <td className="b">Goal milestone passed, or a checkpoint taken</td>
                <td className="num">+{MOMENTUM.CHECKPOINT_XP} XP</td>
                <td className="num">
                  <span className="cur">
                    <CurrencyGlyph kind="mp" />
                    {mpFigure(MOMENTUM.CHECKPOINT_MP)}
                    <span className="sr-only"> MP</span>
                  </span>
                </td>
              </tr>
              <tr>
                <td className="b">A step&apos;s test tried, not passed yet</td>
                <td className="num">+{MOMENTUM.TRY_XP} XP</td>
                <td className="num">No MP</td>
              </tr>
              <tr>
                <td className="b">Plan week kept</td>
                <td className="num">+{MOMENTUM.PLAN_WEEK_XP} XP</td>
                <td className="num">
                  <span className="cur">
                    <CurrencyGlyph kind="mp" />
                    {mpFigure(MOMENTUM.PLAN_WEEK_MP)}
                    <span className="sr-only"> MP</span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          <li>
            Milestone and checkpoint MP: at most {MOMENTUM.ROADMAP_MP_WINDOW_MAX} paying in any {MOMENTUM.ROADMAP_MP_WINDOW_DAYS}{" "}
            days each. A plan week&apos;s MP shares the weekly cap, after the kept tracks.
          </li>
          <li>
            A goal&apos;s milestone pays once, and only after half the practice it asks for (at least an hour when it asks for
            more than that). Passed sooner, it is done and pays nothing extra.
          </li>
          <li>
            Each step of a goal that pays also gives an object of the goal&apos;s topic: a new one while there is one to find,
            then one you have in polished stone, then in gold.
          </li>
          <li>
            You tried the test of a step and did not pass yet: {MOMENTUM.TRY_XP} XP, once a day, and again after more practice.
          </li>
          <li>
            A roadmap milestone held when you began never pays. A checkpoint pays for taking it, never for its score. A plan week is
            kept when every one of its week quests is done ({pctOf(withPerk("P_CAMP").planKeepShare)} with Forward camp).
          </li>
        </ul>
      </Card>

      <Card id="life-tree" title="Life perks" sub="One skill point a level, for any of the three groups" wide>
        <Formula>skill points = your level − the points you spent</Formula>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Group
                </th>
                <th scope="col" className="t-eyebrow">
                  Perks for
                </th>
              </tr>
              {BRANCHES.map((b) => (
                <tr key={b}>
                  <td className="b">{BRANCH_WORD[b]}</td>
                  <td className="ink-1">{BRANCH_FOR[b]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          {tiers.map((x) => (
            <li key={x.t}>
              {TIER_WORD[x.t]}: {x.cost} {x.cost === 1 ? "point" : "points"} a perk, {x.gate > 0 ? `once ${x.gate} are spent in that group` : "open from the start"}.
            </li>
          ))}
          <li>
            A missed day never takes a point. A respec is free once every {MOMENTUM.RESPEC_EVERY_DAYS}{" "}days and gives every point back at
            once. Each perk&apos;s effect is in exact numbers on the Life tab, and the caps above hold whatever you learn.
          </li>
        </ul>
      </Card>
    </>
  );
}

/**
 * The week quests' pay line (you-check holds both): before momentum's launch, what it always said; from it
 * (momentum.md §A.8, §G.3), a single week quest still pays nothing, a fully kept plan week pays, and one
 * plan quest a day sits in Today's three.
 */
function WeekQuestPayLine({ live }: { live: boolean }) {
  if (!live) return <li>Week quests pay nothing, add nothing to Today&apos;s counts or the bell, never read red, and never link to Review.</li>;
  return (
    <li>
      A single week quest pays nothing. A fully kept plan week pays {MOMENTUM.PLAN_WEEK_XP} XP and{" "}
      {mpFigure(MOMENTUM.PLAN_WEEK_MP)}{" "}MP (What goals and the roadmap pay, above). One plan quest a day is on Today, in Today&apos;s
      three; week quests add nothing to Today&apos;s counts or the bell, never read red, and never link to Review.
    </li>
  );
}

// ─── Roadmap (roadmap.md F16 seam 12; revision 4: roadmap-rev4.md F-R4-8 to F-R4-13) ───

/** What each week quest kind asks and what checks it (F14, F-R4-14): the row's first words, never "Quest n of N". */
const WEEK_QUEST_KIND_ROWS: { row: string; asks: string; by: string }[] = [
  { row: "Bring … cards to level …+", asks: "the milestone's cards brought to its level, in parts by Domain", by: "tested by your reviews" },
  { row: "Add … cards", asks: "new cards filed in its Domains, in parts by Domain", by: "counted by the app; it doesn't judge them" },
  { row: "Practice · … sessions", asks: "each of its practices' planned sessions", by: "from your ticks" },
  { row: "Step: …", asks: "its next one-off step", by: "you ticked it" },
  { row: "Checkpoint: … · log your score", asks: "its checkpoint, near the window's end", by: "you logged it · doesn't move your progress" },
];

/** 1/3 for a share that is one part in n. */
const oneIn = (share: number) => `1/${Math.round(1 / share)}`;

/** A share to one decimal at most: 60%, 62.5%. */
const sharePct = (n: number) => `${Number((n * 100).toFixed(1))}%`;

/** "a, b and c". */
function listWords(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/**
 * The shares Proficiency's own formula (roadmap-proficiency.ts proficiencyOf)
 * gives a plan with these parts, read off a one-of-each basis: the table
 * below can't drift from what the roadmap computes (a Field Area without
 * practice reads cards 80% / stages 20%).
 */
function proficiencySharesOf(withCards: boolean, withPractice: boolean): ProficiencyParts {
  return proficiencyOf({
    basis: {
      basisVersion: 1,
      cards: withCards ? [{ measureKey: "rules|cards", domainIds: [], level: TOP_LEVEL, target: 1 }] : [],
      practice: withPractice ? [{ itemLineageId: "rules|practice", planned: 1 }] : [],
      scheduled: 1,
    },
    cardLevels: {},
    kept: {},
    reached: 0,
    reachedOnTicks: false,
  }).shares;
}

const PROFICIENCY_PARTS = ["cards", "practice", "milestones"] as const;
/** The parts' names on the page: the third is the stages part (ProficiencyParts.milestones in code). */
const PROFICIENCY_PART_WORD: Record<(typeof PROFICIENCY_PARTS)[number], string> = { cards: "cards", practice: "practice", milestones: "stages" };

/** Every part; a Field Area without practice; a track Area (practice, no cards). Short labels: the table fits 344 px. */
const PROFICIENCY_SHARE_ROWS: { label: string; shares: ProficiencyParts }[] = [
  { label: "All three", shares: proficiencySharesOf(true, true) },
  { label: "No practice", shares: proficiencySharesOf(true, false) },
  { label: "No cards", shares: proficiencySharesOf(false, true) },
];

/** The depth everything below is worked at: Mastered, the default (AIM_DEPTHS, DEPTH_DEFAULT). */
const DEFAULT_DEPTH = AIM_DEPTHS[DEPTH_DEFAULT];

/**
 * The stages a depth plan climbs (F-R4-10, F-R4-12): each gate's name and
 * level, the fewest days a new card needs to reach it at base spacing, the
 * Aim rank reaching it inside the plan gives, and the floor of Proficiency's
 * cards part there (LEVEL_WEIGHT(ℓ) ÷ LEVEL_WEIGHT(depth)). The level-11 gate
 * between Fluent and Mastered (BETWEEN) is the usual one, and keeps your rank.
 */
const STAGE_ROWS: { name: string; level: number; days: number; rank: string; floor: number }[] = [
  ...STAGE_KEYS.map((k) => ({ k, level: STAGE_LEVEL[k], name: STAGE_NAMES[k] })),
  { k: "BETWEEN" as const, level: DEFAULT_DEPTH - 1, name: stageLabelOf("BETWEEN", DEFAULT_DEPTH - 1) ?? "" },
]
  .sort((a, b) => a.level - b.level)
  .map((s) => {
    const index = rankIndexForStage(s.k, s.level, DEFAULT_DEPTH);
    return {
      name: s.name,
      level: s.level,
      days: floorBase(s.level),
      rank: s.k === "BETWEEN" ? "keeps your rank" : index == null ? "" : aimRankName(index),
      floor: LEVEL_WEIGHT(s.level) / LEVEL_WEIGHT(DEFAULT_DEPTH),
    };
  });

/** A catalog practice type's name, read from its code template (roadmap-catalog): "Recall drills", "Explain it in your own words". */
const KIND_FILL = { track: "FIELD" as const, domains: [domainName({ id: "rules", name: "your Domains" })] };
const kindName = (key: PracticeKind): string => String(catalogLabelOf(key, KIND_FILL)).replace(/: your Domains$/, "");

/** The card types a depth plan doesn't count (NON_RECALL_TYPES), by their library names. */
const NOT_COUNTED = NON_RECALL_TYPES.map((t) => TYPE_NAME[t].toLowerCase());

/** A level's review gap at base spacing, to the nearest 5 days ("about 110 days"), as the copy rounds it. */
const gapAbout = (level: number) => Math.round(interval(level) / 5) * 5;

/** Minutes of a practice band ("D45" → 45). */
const bandMinutes = (stage: "RETAINED" | "FLUENT") => {
  const band = STAGE_PRACTICE_BAND_MIN[stage];
  return band ? practiceBandMinutes(band) : null;
};

/**
 * The roadmap's published rules: an aim and its stages, the depth (high
 * mastery, measured), the realism checks, practice by stage, what a milestone
 * pays, week quests, Proficiency, the Aim rank, and the suggestions to set an
 * aim. Every number is read from roadmap-types.ts (the frozen contract the
 * planner, the week quests, Proficiency and the Aim rank compute with),
 * roadmap-invite.ts, roadmap-catalog.ts or life-economy.ts, and every table
 * is worked out by the same helpers, so the page cannot publish a rule the
 * roadmap does not apply. They are policy, not facts. scripts/you-check.ts
 * holds that no figure here is typed by hand, that week quests are never a
 * bare "quest", and that the Proficiency and Aim rank cards keep their words
 * apart from mastery and pay.
 */
function RoadmapRules({ edge, judgeDay, momentumOn = false }: { edge: string; judgeDay: string; momentumOn?: boolean }) {
  const mid = GOAL_RULES.MID;
  const levels = Array.from({ length: TOP_LEVEL }, (_, i) => i + 1);
  // A life track's plan ranks its stages by place (F-R4-12): the k-th kept stage gives the Aim rank at place k.
  const tracks = Array.from({ length: TRACK_STAGE_SHARES.length }, (_, i) => i + 1).map((n) => ({
    n,
    gives: Array.from({ length: n }, (_, j) => aimRankName(rankIndexAt(j + 1))),
    top: topRankIndexOf(n),
  }));
  const fluent = AIM_DEPTHS.FLUENT;
  const retained = AIM_DEPTHS.RETAINED;
  // A first part counting toward the depth's own stage (contracts §15.4): the Aim rank of the stage before it, never the depth's.
  const partAtDepth = aimRankName(rankIndexForStage("PART", DEFAULT_DEPTH, DEFAULT_DEPTH) ?? 0);
  const last = gapAbout(DEFAULT_DEPTH - 1);
  // How far back the clean-entry read looks at the depth's level (lane 0's window, contracts §16.1: the time a card can sit
  // at the level, its interval and grace, plus the miss before its entering pass), at base spacing and no grace extension.
  const cleanWindow = retryReadDaysOf(DEFAULT_DEPTH);
  const longGap = interval(LONG_GAP_LEVEL);
  const retrieval = listWords(RETRIEVAL_KINDS.map(kindName));
  const production = listWords(PRODUCTION_KINDS.filter((k) => k !== "TIMED_PRACTICE").map(kindName));
  const fromRetained = bandMinutes("RETAINED");
  const fromFluent = bandMinutes("FLUENT");
  return (
    <>
      <Card title="Aims and milestones" sub="Policy, not facts: how the app plans toward an aim" wide>
        <p>
          An aim is set in your own words, with the hours a week you give it, and is never rewritten. An aim that grows a
          Field is planned to a depth (below); one that grows a life track is practice only. Its date is the app&apos;s
          realistic date unless you choose one, from {SPAN_MIN_DAYS} to {SPAN_MAX_DAYS.toLocaleString("en-GB")}{" "}days ahead. A depth the app
          can&apos;t reach within {SPAN_MAX_DAYS.toLocaleString("en-GB")} days at your pace is refused, with what to narrow: fewer Domains,
          more cards a week, or a lower depth.
        </p>
        <p>
          Gemini writes no word of a plan. When it drafts, it returns only keys from lists the app owns: which of your other
          Domains the aim may need, which line of your outline goes in which milestone, and which practice, step and
          checkpoint types from the app&apos;s list. The app writes every name and instruction and sets every number, date,
          level and target; each of Gemini&apos;s choices is labelled and can be changed in one tap, and a Domain it adds needs
          your confirm. A reply that breaks the format is rejected whole, and the plan from your numbers is written in its
          place. {ROADMAP_GEMINI_LIVE ? "" : "Gemini drafting is off until a test of its replies passes. "}At most{" "}
          {ROADMAP_DRAFTS_PER_DAY} Gemini drafts a day, a failed one included; the same request within {ROADMAP_REUSE_DAYS}{" "}
          days reuses the last one, and a reused draft doesn&apos;t count. Without Gemini the plan is built from your
          numbers or written by you, with the same checks.
        </p>
        <p>
          The plan climbs stages. Each stage&apos;s milestone asks every Domain the aim needs to bring its cards to the
          stage&apos;s level, and the last stage is the depth. Each is dated from the review schedule at your pace (below)
          and ends on the Sunday on or after that day.
        </p>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Stage
                </th>
                <th scope="col" className="t-eyebrow">
                  Level
                </th>
                <th scope="col" className="t-eyebrow">
                  Days, every review passed
                </th>
                <th scope="col" className="t-eyebrow">
                  Reaching it gives
                </th>
                <th scope="col" className="t-eyebrow">
                  Cards part there
                </th>
              </tr>
              {STAGE_ROWS.map((s) => (
                <tr key={s.name}>
                  <td className="b">{s.name}</td>
                  <td className="num">{s.level}+</td>
                  <td className="num">{s.days}</td>
                  <td className="ink-1">{s.rank}</td>
                  <td className="num">{sharePct(s.floor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="t-meta">
          Days, every review passed: the fewest a new card needs to reach the level at base review spacing; a loadout
          that stretches spacing stretches them too. Cards part there: Proficiency&apos;s cards part with every card
          just at that level, on a plan at level {DEFAULT_DEPTH}, so early stages read low.
        </p>
        <ul className="rules-bullets">
          <li>
            Two stages under {MILESTONE_MIN_DAYS} days apart merge into the higher one, and a stage with fewer than{" "}
            {MIN_INCREMENT_CARDS_FLOOR}{" "}cards left to raise joins the next; the depth&apos;s own stage is never merged away. A
            stage over {MILESTONE_MAX_DAYS} days long gains a gate at the odd level in between ({stageLabelOf("BETWEEN", DEFAULT_DEPTH - 1)}
            {" "}is the usual one), which keeps your rank.
          </li>
          <li>
            When the first stage is more than {FIRST_RANK_MAX_DAYS} days away, a first part comes before it (such as{" "}
            {stageLabelOf("PART", STAGE_LEVEL.FAMILIAR)}), on the Sunday on or after day {FIRST_RANK_MAX_DAYS} or halfway to it, whichever
            comes first, asking the cards your pace can be expected to bring to that level by then. So the first Aim rank comes
            within about {Math.round(FIRST_RANK_MAX_DAYS / 7)} weeks.
          </li>
          <li>
            At most {MAX_MILESTONES}{" "}milestones. A stage you already hold when you begin shows &quot;Held when you began&quot;
            and is skipped. A plan with nothing left to do is refused: the depth already held in its Domains, or under{" "}
            {SPAN_MIN_DAYS} days from done.
          </li>
          <li>
            A life track&apos;s aim has no depth: its stages are shares of the practice planned to its date (
            {TRACK_STAGE_SHARES.map(pct).join(", ")}), from your ticks.
          </li>
          <li>
            A plan made before plans aimed at a depth can&apos;t start a milestone, and any wording from an earlier Gemini draft is
            hidden. Start again at a depth carries its aim, Area and Domains into a new plan.
          </li>
        </ul>
        <p>
          A milestone&apos;s progress is the lowest of its parts, read from stored readings: each Domain&apos;s cards at its
          level (tested by your reviews), the sessions you ticked and the steps you did. With no reading it is not
          measured, and nothing is invented in its place.
        </p>
      </Card>

      <Card title="Depth: high mastery, measured" sub="What the last stage means, and what counts toward it" wide>
        <p>
          A Field aim is planned to a depth: {STAGE_NAMES.MASTERED} (level {DEFAULT_DEPTH}) unless you choose{" "}
          {STAGE_NAMES.FLUENT} (level {fluent}) or {STAGE_NAMES.RETAINED} (level {retained}). A lower depth is your choice, and
          it stays on the plan for good. The app doesn&apos;t lower the depth to fit a date: it moves the date instead.
        </p>
        <ol className="rules-list">
          <li>
            Depth: every Domain the aim needs holds its count of cards at the depth&apos;s level. At level {DEFAULT_DEPTH} each
            counted card passed its level-{DEFAULT_DEPTH - 1} review, about {last} days after the one before (longer with your
            interval settings), at the first try. Tested by your reviews.
          </li>
          <li>
            Coverage: each Domain counts on its own, the lowest of them, never a total. Its count is the app&apos;s policy or
            yours, and a count below the policy is shown on the plan for good.
          </li>
          <li>
            Practice kept: the plan&apos;s practice at {pct(KEEP_SHARE)} of its planned sessions overall, with practice that
            uses what you know kept from {STAGE_NAMES.FLUENT} on. From your ticks.
          </li>
          <li>
            A standard you set: a checkpoint with your own bar, on the last milestone or at your exam, logged at or above the
            bar. You logged it.
          </li>
          <li>Held: the depth counts as reached once it has held {REACH_CONFIRM_DAYS} days.</li>
        </ol>
        <p>
          The cards that count are every card type except {listWords(NOT_COUNTED)}: recognising an answer isn&apos;t
          recalling it, and the plan shows how many it leaves out. A card at exactly the depth&apos;s level counts only when
          it got there on a first-try pass. A miss is retried the next day without losing the level; a card whose pass into
          the level comes right after a miss (a strike, a miss where a skill held the level, or the miss that dropped it from that level)
          counts after its next review. On reviews logged before the app recorded the level, that miss counts only within{" "}
          {RETRY_ENTRY_DAYS}{" "}days of the pass. To find that miss, the app reads a card&apos;s reviews back {cleanWindow} days at
          level {DEFAULT_DEPTH}: the longest a card can stay there, with the miss before it (more with a loadout that stretches
          spacing or grace). A card a skill kept at its level past its grace can stay longer, and its entry then reads as a
          first try.
        </p>
        <Formula>
          cards a Domain needs = max({COVER_FLOOR_CARDS}, ⌈{COVER_SHARE} × its cards that count now⌉, {CARDS_PER_OUTLINE_LINE} × its outline lines)
        </Formula>
        <ul className="rules-bullets">
          <li>
            An outline line belongs to the Domain you tie it to (the app suggests one by its words; Gemini never chooses it).
            Lines tied to no Domain are shared evenly between the Domains, and listed.
          </li>
          <li>
            You can type a Domain&apos;s count, from {COVER_MIN} to {COVER_MAX}. One below the app&apos;s is your choice, shown
            for good, and while it stands the top rank on the plan is {aimRankName(RANK_TOP - 1)}. With no outline the plan
            says &quot;coverage unchecked: no outline&quot; for good.
          </li>
          <li>
            New cards to write: ⌈{WRITE_MARGIN} × the count⌉ less the cards that count now, a spare of {pct(WRITE_MARGIN - 1)}{" "}
            because some cards lag. A plan holds at most {DEPTH_DOMAINS_MAX} Domains.
          </li>
        </ul>
        <p>
          The floor of {COVER_FLOOR_CARDS} cards and the {pct(COVER_SHARE)}{" "}share are the app&apos;s policy, not facts about a
          subject: change a count if you know better. The app tests whether you hold the cards you wrote; whether they cover
          everything your aim needs is yours to judge, and your outline and your standard are the outside checks.
        </p>
      </Card>

      <Card title="Is the plan realistic?" sub="Keep the depth, move the date: what the app checks, and what it can't" wide>
        <Formula>stage day = the first day every Domain&apos;s expected cards at the stage&apos;s level reach its count</Formula>
        <ul className="rules-bullets">
          <li>
            Expected reach follows the app&apos;s review rules: a miss costs a day, {REACH_STRIKE_LIMIT} in a row cost a level,
            and a card overdue past its grace drops a level. A due review is done on its day as often as you clear your due
            queue, and missed days bunch together as they do in your history.
          </li>
          <li>
            It uses your pass rate over {PASS_SHARE_WINDOW_DAYS}{" "}days (it reads high: a lapse by neglect isn&apos;t logged); for
            reviews at level {LONG_GAP_LEVEL} and above, gaps of {longGap} days and more, at most {pct(P_LONG_CAP)}, the
            app&apos;s policy, since none of your reviews has tested gaps that long yet; the share of your due queue you clear,
            over {CLEARANCE_WINDOW_DAYS} days; and how missed days bunch, over your last {CLEARANCE_SERIES_DAYS} days (a day
            that clears under {pct(OFF_DAY_CLEAR_SHARE)} of its queue counts as missed).
          </li>
          <li>
            Until each is measured the app assumes it, and says so: a pass rate of {pct(P_PRIOR)} until{" "}
            {PASS_SHARE_MIN_REVIEWS} reviews, clearing {pct(C_PRIOR)} of the queue until {CLEARANCE_WINDOW_DAYS} days, a
            missed day followed by another {pct(RHO_PRIOR)} of the time until {RHO_MIN_DAYS}{" "}days, and a pace you typed until yours is measured. A date that rests
            on an assumption reads &quot;estimate&quot;, names it, and is offered a re-date once it is measured; it is never
            the best case. The best case, every review passing, is shown on its own line.
          </li>
          <li>
            How hard is the share of your usual writing pace the plan counts on: Light {pct(PACE_SHARE.LIGHT)}, Steady{" "}
            {pct(PACE_SHARE.STEADY)}, Push {pct(PACE_SHARE.PUSH)}. It moves dates, never the depth.
          </li>
          <li>
            &quot;When realistic&quot;, the default, dates the plan itself. A date you choose reads Fits (on or after the realistic date),
            Tight (it needs your full usual pace), Over (up to {OVER_PACE_FACTOR}{" "}× your usual pace: it needs your &quot;keep my
            date&quot; switch and shows for good) or Impossible (before the earliest the depth can be reached even at{" "}
            {OVER_PACE_FACTOR} × your pace: refused). The offers are the realistic date, keeping yours, or a lower depth, and
            none is taken by itself; the plan also says which stage it reaches by your date. A date the app set is never
            called your choice.
          </li>
          <li>
            An exam with a date is a waypoint inside the plan, not its end: the depth stays, the exam sits in the stage that
            holds its day with mock tests before it, its score is the plan&apos;s standard, and the plan says which stage it
            reaches by then.
          </li>
          <li>
            When most of the wait comes after the last card is written ({pct(SCHEDULE_BOUND_SHARE)} or more of the{" "}
            {floorBase(DEFAULT_DEPTH)} days a new card needs to reach level {DEFAULT_DEPTH}), the plan says the date is set by
            the review schedule, not your hours.
          </li>
        </ul>
        <Formula>available = min(your hours × A, ramp cap), over the days not held</Formula>
        <ul className="rules-bullets">
          <li>
            A is how often you keep recurring tasks of {BAND_META[ADHERENCE_MIN_BAND].label} or harder and{" "}
            {ADHERENCE_MIN_MINUTES} minutes or more, never below {ADHERENCE_FLOOR}. Until {ADHERENCE_MIN_JUDGED} of them are
            judged it is {DECLARED_FACTOR}, and the time check reads Unverified.
          </li>
          <li>
            Once {CALIBRATION_WEEKS} weeks of your tracked time are measured, a plan may add at most max({RAMP_FLOOR_MIN} min,{" "}
            {pct(RAMP_ALLOWANCE)} of your median tracked week) on top of it: the ramp cap.
          </li>
          <li>
            App-tracked time, worst calendar week: up to {pct(TIME_FITS_MAX)} of the time available Fits, up to{" "}
            {pct(TIME_TIGHT_MAX)} is Tight, more is Over. A review counts {REVIEW_SECONDS} s and a new card {CARD_WRITE_MIN}{" "}
            min (assumed: neither is timed); practices get {pct(PRACTICE_BUDGET_SHARE)}{" "}of the time left. It counts only what
            the app tracks: reviews, new cards and the plan&apos;s practices. Time to study the material elsewhere isn&apos;t
            estimated.
          </li>
          <li>
            With your own &quot;hours this usually takes&quot; figure and its source, the date is no earlier than your hours
            reach it. Without one the aim reads &quot;Aim not checked&quot;.
          </li>
        </ul>
      </Card>

      <Card title="Practice that builds the depth" sub="From the app's list of practice types, yours to change">
        <ul className="rules-bullets">
          <li>
            At {STAGE_NAMES.FOUNDATION} and {STAGE_NAMES.FAMILIAR} a stage holds at least one practice that makes you recall:{" "}
            {retrieval}.
          </li>
          <li>
            From {STAGE_NAMES.RETAINED} on it holds at least one that uses what you know: {production}, or timed practice on an
            exam aim.
          </li>
          <li>
            When a stage lacks one, the app adds it, labelled &quot;added by the app&quot;, if practices are allowed and a slot
            is free. You may swap it for another type from the list.
          </li>
          <li>
            Sessions are at least {fromRetained} minutes from {STAGE_NAMES.RETAINED} and {fromFluent} from{" "}
            {STAGE_NAMES.FLUENT}. When a session that long doesn&apos;t fit, writing slows first (a later date) before the time
            check reads Over.
          </li>
          <li>
            Effort is never sized by a model: it is the practice type and its minutes, the app&apos;s or yours. With practices
            switched off there is no practice from {STAGE_NAMES.FLUENT} on, so the top rank on the plan is{" "}
            {aimRankName(RANK_TOP - 1)}.
          </li>
        </ul>
      </Card>

      <Card title="What a milestone pays" sub="Only through the Mid goal rules above">
        <p>
          Starting a milestone makes it a {mid.name} goal on Today. It states{" "}
          <span className="cur">
            <CurrencyGlyph kind="mp" />
            {mpFigure(mid.stated)}
            <span className="sr-only"> MP</span>
          </span>{" "}
          × progress from {pct(mid.bar)} only when the practices it adds plan at least {PRACTICE_PAY_FLOOR_MIN} minutes a
          week, those minutes are at least {oneIn(PRACTICE_PAY_SHARE)} of its planned tracked minutes, and the milestone has
          never paid before. Otherwise it pays nothing and says why: knowledge is paid by reviews, so a milestone of cards
          alone pays nothing.
        </p>
        <ul className="rules-bullets">
          <li>
            The Mid limits apply as to any goal: at most {mid.maxPaying} paying in {mid.windowDays} days, shared with your
            own goals, and only once it is {mid.minLifetimeDays} days old.
          </li>
          <li>Start needs at least {START_MIN_DAYS_TO_DUE}{" "}days to the milestone&apos;s due day.</li>
          <li>
            Once started, its due day is its goal&apos;s: a Reschedule on Today moves it, and progress, pay and reach are
            all judged on that one day.
          </li>
          <li>
            When it would pay only because of a practice the app added, its Start sheet says so: switch that practice off and
            it pays nothing.
          </li>
          <li>
            A milestone pays once. Started again after a drop, it is still the same milestone: once the copy starts, the
            dropped goal is never measured again and pays nothing, and if the dropped goal was brought back and paid first,
            the copy pays nothing and names the day it paid.
          </li>
          <li>Progress comes from your records alone; no button adds to it. The aim itself pays nothing.</li>
        </ul>
      </Card>

      <Card title="This week's sprint (not the daily review quest)" sub="The week quests of the milestone you started: this week's actions" wide>
        <p>
          The daily review quest above is unchanged. Week quests slice the milestone you started into this life week, Monday{" "}
          {edge} to Monday {edge}. Each is checked from the app&apos;s own records: none has a checkbox, and none pays.
        </p>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Row
                </th>
                <th scope="col" className="t-eyebrow">
                  Asks for
                </th>
                <th scope="col" className="t-eyebrow">
                  Checked by
                </th>
              </tr>
              {WEEK_QUEST_KIND_ROWS.map((r) => (
                <tr key={r.row}>
                  <td className="b">{r.row}</td>
                  <td className="ink-1">{r.asks}</td>
                  <td className="ink-2">{r.by}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          <li>
            Bring and Add split by Domain: each Domain is its own part with its own count, and a Domain already at its count
            has none. Only the cards that count are counted ({listWords(NOT_COUNTED)}{" "}isn&apos;t), and on the depth&apos;s last
            stage a card that reached the level on a retry counts after its next review. Today shows the first{" "}
            {WEEK_QUEST_PARTS_TODAY} parts of a row; the roadmap page shows all of them.
          </li>
          <li>
            Each count is the gap left ÷ the weeks left. Bring asks at most what can be expected to reach the level this week
            at the pass rates and clearance stored when the milestone started. A card that was due anyway counts: passing its
            review is the step.
          </li>
          <li>
            Add asks what the Domain&apos;s count still needs (with its spare), at most max({WEEK_QUEST_ADD_MIN_CAP}, ⌈
            {WEEK_QUEST_CATCHUP_FACTOR}{" "}× the new cards a week the plan needed there at Start⌉), so missed weeks never pile up
            (the catch-up cap), and at most what the week&apos;s time holds at {CARD_WRITE_MIN}{" "}min a card after practices,
            reviews and your other Fields&apos; weekly quotas, shared between the Domains (the capacity cap). A card added in
            the aim&apos;s own Field counts toward that Field&apos;s weekly quota too.
          </li>
          <li>
            Sessions ask for the plan&apos;s own count, and missed ones never carry into the next week. A step shows once the
            window passes its share, and always in the milestone&apos;s last week; the checkpoint once{" "}
            {pct(WEEK_QUEST_CHECKPOINT_FROM)} of the window has passed, and its score never moves progress.
          </li>
          <li>
            A week holds at most {WEEK_QUESTS_PER_WEEK_MAX}{" "}week quests (a row&apos;s parts are not week quests), and Today shows{" "}
            {WEEK_QUEST_ROWS_TODAY} before the rest. The set is fixed just after Monday {edge} and never changes mid-week; its
            results are written from the {judgeDay} {edge} after its Sunday ({WEEK_QUEST_FINAL_LAG_DAYS} days on), once late
            ticks and make-ups are in.
          </li>
          <WeekQuestPayLine live={momentumOn} />
        </ul>
      </Card>

      <Card title="Proficiency" sub="One figure per aim: what you hold now, measured, so it can fall">
        <Formula>Proficiency = Σ share × part, over the parts present</Formula>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Parts present
                </th>
                {PROFICIENCY_PARTS.map((k) => (
                  <th key={k} scope="col" className="t-eyebrow">
                    {PROFICIENCY_PART_WORD[k]}
                  </th>
                ))}
              </tr>
              {PROFICIENCY_SHARE_ROWS.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="t-eyebrow">
                    {r.label}
                  </th>
                  {PROFICIENCY_PARTS.map((k) => {
                    const share = r.shares[k];
                    return (
                      <td key={k} className={share == null ? "num ink-2" : "num"}>
                        {share == null ? "—" : sharePct(share)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          <li>
            Cards, tested by your reviews: for each Domain&apos;s count n at the depth&apos;s level L, its n best cards that
            count give Σ weight(min(level, L)) ÷ (n × weight(L)). A card above L counts as L; a missing card counts nothing;
            a card that reached L on a retry weighs as the level below until its next pass. So it reads {pct(1)} only when the
            depth is held.
          </li>
          <li>Practice, from your ticks: Σ min(kept, planned) ÷ Σ planned, practice by practice.</li>
          <li>
            Stages: reached ÷ scheduled. A stage held when you began counts as reached, and a first part counts as a stage.
            A reach that rests on ticks counts once it has held {REACH_CONFIRM_DAYS} days.
          </li>
          <li>
            A plan without practice (a Field Area with no practices), or without cards (a track Area), renormalises the
            shares over the parts it has, as the table shows.
          </li>
        </ul>
        <p>
          It always names what it is measured toward, &quot;Proficiency toward {STAGE_NAMES.FLUENT} (level {fluent})&quot;, so a
          figure after a lower depth never reads as more. A level&apos;s weight is the days of review spacing a card has come
          through to reach it, at base spacing. A card just written, or passed once, weighs nothing, so writing cards alone
          moves nothing.
        </p>
        <Samples head={["level", "weight"]} rows={levels.map((l) => [String(l), String(LEVEL_WEIGHT(l))])} />
        <p>
          It shows as a whole percentage, rounded down, from the day&apos;s stored reading. A slipped card lowers it the same
          day. A re-plan, a lower depth or a changed count changes it as a change of plan, shown with the figure before it,
          never as a gain or a loss. It pays nothing and sets no goal&apos;s progress.
        </p>
      </Card>

      <Card title="Aim rank" sub="A record of the stages you reached: kept for good, and it pays nothing">
        <p className="ink-0">{AIM_RANKS.join(" → ")}</p>
        <p>
          Every aim starts at {aimRankName(0)}. Each stage you reach inside the plan gives the Aim rank in the stages table;
          a gate in between keeps your rank, and a first part gives its stage&apos;s Aim rank early, so the stage itself then
          keeps your rank. A first part before the depth&apos;s own stage gives the Aim rank of the stage before it instead (
          {partAtDepth} on a plan at level {DEFAULT_DEPTH}): its count can be met before the depth is held, so the
          depth&apos;s Aim rank comes only with the depth. A stage you already held when you began gives no Aim rank.
        </p>
        <p>
          {aimRankName(RANK_TOP)} comes with the aim reached on a plan at level {DEFAULT_DEPTH}: its last stage reached and
          held, every Domain it needs at level {DEFAULT_DEPTH}{" "}on the same day&apos;s readings, the plan&apos;s practice kept
          at {pct(KEEP_SHARE)} overall and the practice that uses what you know kept from {STAGE_NAMES.FLUENT}{" "}on, and your
          standard logged at or above its bar. A stage closed short on the way doesn&apos;t block it. A lower depth tops out
          at its own stage&apos;s Aim rank, so the top rank on this plan is {aimRankName(STAGE_RANK.FLUENT)} at level {fluent}{" "}
          and {aimRankName(STAGE_RANK.RETAINED)} at level {retained}. With no standard, a Domain below the app&apos;s count,
          or no such practice from {STAGE_NAMES.FLUENT} on, the top rank on this plan is {aimRankName(RANK_TOP - 1)}.
        </p>
        <p>
          A life track&apos;s aim has no levels, so its stages give the Aim rank by place: the k-th stage you reach gives the
          one at place k, and {aimRankName(RANK_TOP)} needs a standard, {PARAGON_MIN_MILESTONES} or more stages and at least{" "}
          {TRACK_PARAGON_MIN_DAYS} days.
        </p>
        <div className="rules-scroll">
          <table className="rules-table">
            <tbody>
              <tr>
                <th scope="col" className="t-eyebrow">
                  Life track stages
                </th>
                <th scope="col" className="t-eyebrow">
                  Each one reached gives
                </th>
                <th scope="col" className="t-eyebrow">
                  Top rank on this plan
                </th>
              </tr>
              {tracks.map((p) => (
                <tr key={p.n}>
                  <td className="num">{p.n}</td>
                  <td className="ink-1">{p.gives.join(" · ")}</td>
                  <td className="ink-1">
                    {aimRankName(p.top)}
                    {p.top === RANK_TOP ? `, with the aim, a standard and ${TRACK_PARAGON_MIN_DAYS} days` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="rules-bullets">
          <li>A reach that rests on ticks counts once it has held {REACH_CONFIRM_DAYS} days, so an undone tick leaves nothing behind.</li>
          <li>A re-plan never raises a milestone&apos;s Aim rank, and moving milestones to Later never lifts the others.</li>
          <li>
            A milestone dropped and started again keeps its place and counts once: a plan&apos;s milestones are counted by
            place, never by row, so starting one again never adds a milestone to the plan or lifts the top rank on this
            plan.
          </li>
          <li>
            The rank is kept for good: a slipped card lowers Proficiency, never the Aim rank, and a lower depth keeps every Aim
            rank given so far. A new Aim rank is marked on the Aim card for {RANK_NEW_DAYS} days.
          </li>
          <li>It is not a title, and it pays nothing.</li>
        </ul>
      </Card>

      <Card title="Suggestions to set an aim" sub="An invitation, never a count">
        <ul className="rules-bullets">
          <li>
            With no aim set, You asks for one in place. Today mentions it in one quiet line on a fresh start: the life
            week&apos;s Monday, the first of the month, or your first day back after more than {AIM_AWAY_DAYS} days away. After{" "}
            {AIM_BACKOFF_FRESH_DAYS} of those with no answer, only on the first of the month. Within {AIM_DONE_SHOW_DAYS}{" "}days
            of an aim&apos;s end it reads &quot;Your last aim is done&quot;. Capture offers to make a long goal you type your
            aim.
          </li>
          <li>
            Not now on You folds its card to one line for {AIM_LATER_DAYS}{" "}days, and Today&apos;s line and capture&apos;s offer
            stay quiet meanwhile. Not now on Today&apos;s line, or that one line&apos;s ×, hides all of them for{" "}
            {AIM_LATER_DAYS}{" "}days from then. None of them is a no: the switch in Settings stays on. Don&apos;t suggest this, or
            the switch in Settings, is the lasting no: it is stored with your settings, so it holds on every device, and
            Settings can turn it back on. Either way your last aim&apos;s Aim rank stays on You, with nothing that asks.
          </li>
          <li>
            Your own waiting steps have their own line: a draft waiting for your check shows on at most {AIM_DRAFT_SHOWS_MAX}{" "}
            days, and a milestone ready to start daily for {AIM_START_DAILY_DAYS} days, then on fresh starts. Not now hides
            either for {AIM_STEP_SNOOZE_DAYS}{" "}days; the switch doesn&apos;t govern them.
          </li>
          <li>None of these is counted, read red, reaches the bell, plays a sound or pays anything.</li>
        </ul>
      </Card>
    </>
  );
}

const EXAMPLE_BASE: PriceInput = {
  band: "STANDARD",
  bandOverride: 0,
  machineMinutes: 30,
  estMinutes: 30,
  minutes: null,
  timing: "ON_TIME",
  recurring: false,
  streakDays: 0,
  repeatN: 1,
  introBefore: 0,
  mode: "FULL",
};

/** The worked examples, priced live. They are the same cases scripts/life-grade-check.ts holds to fixed values. */
const EXAMPLES: { name: string; input: Partial<PriceInput>; rawBefore?: number }[] = [
  { name: "File tax return — Demanding, estimated 120 min, done in 150, on time", input: { band: "DEMANDING", machineMinutes: 120, estMinutes: 120, minutes: 150 } },
  { name: "Dishes — daily, Intro, 15 min, on a 30-day streak", input: { band: "INTRO", machineMinutes: 15, estMinutes: 15, recurring: true, streakDays: 30 } },
  { name: "Call mum — Standard, 20 min, the second call today", input: { band: "STANDARD", machineMinutes: 20, estMinutes: 20, repeatN: 2 } },
  { name: "Stretch 15m — its minimum version", input: { band: "STANDARD", machineMinutes: 30, estMinutes: 15, recurring: true, streakDays: 20, mode: "MVV" } },
  { name: "Take out bins — the 7th routine task today", input: { band: "INTRO", machineMinutes: 5, estMinutes: 5, introBefore: 6 } },
  { name: "A 30-minute Standard task after 90 raw already today", input: {}, rawBefore: 90 },
];

/** Duty's examples, priced live by the functions that charge and pay (scripts/duty-check.ts holds the same goldens). */
const DUTY_EXAMPLES: { name: string; task: Pick<PriceInput, "band" | "machineMinutes" | "estMinutes">; mode: PayMode }[] = [
  { name: "Dishes — daily, Intro, 15 min", task: { band: "INTRO", machineMinutes: 15, estMinutes: 15 }, mode: "FULL" },
  { name: "Stretch 15m — its minimum version", task: { band: "STANDARD", machineMinutes: 30, estMinutes: 15 }, mode: "MVV" },
  { name: "Write a thesis chapter — Severe, 240 min", task: { band: "SEVERE", machineMinutes: 240, estMinutes: 240 }, mode: "FULL" },
];

/** LifeSettings.settledThroughDay, cached with the life tags settlement invalidates. Null on any failure: the line is then simply absent. */
async function loadDutyCursor(userId: string): Promise<DayKey | null> {
  try {
    return await cached(`rules:dutyCursor:${userId}`, ["life", "activity"], async () => {
      const row = await prisma.lifeSettings.findUnique({ where: { userId }, select: { settledThroughDay: true } });
      return row?.settledThroughDay ? keyOfDateColumn(row.settledThroughDay) : null;
    });
  } catch {
    return null;
  }
}

/**
 * Duty (m2-refit.md): the compulsory contract, its forgiveness and the
 * akrasia horizon. In force from the launch day only; every number is read
 * from duty-economy.ts and life-grade.ts, and every example is priced live.
 * `streakLive` (blueprint P29): with the streak multiplier in force a missed
 * must also ends the Full-day streak, the C every full tick pays, so the
 * bullet says so; before then it reads exactly as before.
 */
function DutyRules({ edge, streakLive = false }: { edge: string; streakLive?: boolean }) {
  // Two rest days, the example the judge's own check holds (character-check §5).
  const floors = keptFloorsOf(2);
  const makeUp = (t: (typeof DUTY_EXAMPLES)[number]) =>
    priceTask({ ...EXAMPLE_BASE, ...t.task, recurring: true, timing: "MAKE_UP", streakDays: 0, mode: t.mode }, { rawBefore: 0 }, "DUTY");
  return (
    <>
      <Card title="Duty: musts, debt and make-ups" sub="A must kept pays as any task; a must missed is owed" wide>
        <Formula>
          debt = min({DEBT_CAP}, B × E(estimate))
        </Formula>
        <ul className="rules-bullets">
          <li>
            A day is settled at {edge}, {SETTLE_LAG_DAYS} days after it began, once the whole next day has been there to record
            it. A must still open then is owed: its debt is Duty XP taken away, dated the missed day. It never grows, and has no streak, repeat
            or knee factor. At most {DEBT_OPEN_PER_TEMPLATE} debts stay open per task and {DEBT_OPEN_TOTAL_CAP} XP in total;
            past that a miss is recorded with no debt.
          </li>
          <li>
            Making it up repays the debt in full and pays the task at × {f2(TIMING_FACTOR.MAKE_UP)}, with no streak bonus; its
            minimum version pays × {f2(PAY_MODE_FACTOR.MVV)} on top. Made up within {MAKEUP_RESTORE_DAYS} days of the missed
            day, its streak comes back, once per {MAKEUP_RESTORE_EVERY_DAYS} days per task; later, the debt is repaid and the
            streak stays broken. A make-up can be undone for {UNDO_WINDOW_MINUTES} minutes on the same day.
          </li>
          <li>
            A deadline task done late counts as kept when it is done within {MAKEUP_RESTORE_DAYS} days of its due day. Once its
            due day is settled with it open, it is made up from its card.
          </li>
          {streakLive ? (
            <li>
              A missed must breaks its own streak, the Full-day streak (C back to {streakMultText(1)} on every full tick) and the
              Duty week. It never breaks the daily streak on a day you did other things. Settling a day locks it: nothing on it can
              be ticked or undone after.
            </li>
          ) : (
            <li>
              A missed must breaks its own streak, its consistency bonus and the Duty week. It never breaks the daily streak on a
              day you did other things. Settling a day locks it: nothing on it can be ticked or undone after.
            </li>
          )}
          <li>An Inbox item is never owed until it is clarified. A study must met by the day&apos;s reviews is never owed.</li>
          <li>
            With Accept a loss on (Settings › Days), a debt {WRITE_OFF_MIN_DAYS} days old or more can be written off. The miss
            stays on the ledger.
          </li>
        </ul>
        <ul className="rules-examples">
          {DUTY_EXAMPLES.map((ex) => {
            const debt = debtFor({ ...ex.task, bandOverride: 0 });
            const r = makeUp(ex);
            return (
              <li key={ex.name}>
                <p className="ink-0">{ex.name}</p>
                <p className="t-mono ink-2">
                  missed owes <b className="ink-0">−{f1(debt)}</b> · made up {ex.mode === "MVV" ? "at its minimum " : ""}pays{" "}
                  <b className="ink-0">{f1(r.xp)}</b> ({describeReceipt(r)})
                </p>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Rest and repair" sub="Held days owe nothing and hold every streak">
        <p>
          Your <a href="#rest-tokens">{REST_TOKENS_WORD.toLowerCase()}</a>{" "}cover a day, at most{" "}
          {REST_TOKENS_PER_DAY}{" "}a day. A settled day uses one by itself when your days in a row would end without it, or when a must
          that would owe is still open and it isn&apos;t already covering a later day; it excuses every
          must that day. None is used on a declared rest, sick or vacation day. On Today, an unsettled yesterday with nothing on it
          can use one by hand.
        </p>
        <ul className="rules-bullets">
          <li>Rest: declared before the day starts, at most {REST_PER_WEEK} a week.</li>
          <li>Sick: declared the same day, once per {SICK_EVERY_DAYS} days.</li>
          <li>
            Vacation: {VACATION_MIN_DAYS} to {VACATION_MAX_DAYS} days in a row, from tomorrow, at most {VACATION_DAYS_PER_365} days
            in any {VACATION_BUDGET_SPAN_DAYS}. A cancelled day is given back.
          </li>
          <li>A must marked Even on rest days stays owed on rest, sick and vacation days; none of the above is used on those days, so do it or make it up.</li>
          <li>A Full day straight after a broken day repairs it, once every {REPAIR_EVERY_DAYS} days.</li>
        </ul>
        <p>
          Rest, sick and vacation days pro-rate a week&apos;s floors by the days left: with {floors.restDays} of them a track
          needs {floors.days} days and {f1(floors.raw)} raw XP, {TRACK_LABEL.BODY} {f1(floors.effortMinutes)} effort minutes and{" "}
          {TRACK_LABEL.DUTY}&apos;s fallback {floors.dutyCompletions} completions. A week whose pro-rated floors are not met is
          held, not missed, when {HELD_WEEK_REST_DAYS} or more of its days were rest: it bridges the kept-week streak and pays
          nothing. Days covered that way never pro-rate.
        </p>
      </Card>

      <Card title="Changing a must" sub={`Easier takes ${AKRASIA_DAYS} days; stronger is immediate`}>
        <p>
          Making a must easier (no longer a must, Even on rest days off, or archiving or dropping it) takes effect{" "}
          {AKRASIA_DAYS} days later; until then every day is judged as before. Within {TYPO_GRACE_MIN}{" "}minutes of capturing
          it, any change is immediate; after that a must can&apos;t go back to being an idea until it is no longer a must, and
          a deadline must is never put off past its day. Making it stronger, or cancelling a pending change, is immediate
          from today and never reaches back.
        </p>
      </Card>
    </>
  );
}

export default async function RulesPage() {
  const effortSamples = [5, 10, 15, 20, 30, 60, 120, 240];
  const streakSamples = [0, 7, 14, 30, CONSISTENCY_CAP_DAYS];
  const kneeSamples = [50, 100, 150, 200, 300, 500, Math.round(KNEE_CAP_AT_RAW)];
  // The curve's coefficient, read back from the curve itself (C at one day is 1 + rate / 100).
  const streakRate = Math.round((consistencyFactor(1) - 1) * 1000) / 10;
  const edge = `${String(DAY_START_HOUR).padStart(2, "0")}:00`;
  // Duty (decisions 1, 5, 30): the pre-Duty rules until its launch day, an honest notice while it is
  // ahead, and its rules in force from it, with 'settled through' when settlement lags.
  const today = todayKey();
  const dutyLaunch = dutyLaunchDay();
  const dutyLive = dutyPhaseOf(today, dutyLaunch) === "live";
  const stakesAhead = preLaunchNotice(today, dutyLaunch);
  // Momentum (momentum.md): its cards, SESSION in K, S·M·X in the price, only once it is live; before, nothing here changes.
  const momentumLaunch = momentumLaunchDay();
  const momentumOn = momentumLive(today, momentumLaunch);
  // Credits (blueprint P16): their card only once they count; before CREDITS_LAUNCH_DAY nothing here changes but the
  // Ground rules line, which says they are not counted yet.
  const creditsLaunch = creditsLaunchDay();
  const creditsModel = creditModelOn(today, creditsLaunch);
  // Proof of work (blueprint P23): its card only once it is in force; before PROOF_LAUNCH_DAY nothing here changes.
  const proofLaunch = proofLaunchDay();
  const proofLive = proofLaunch != null && proofOn(today, proofLaunch);
  // Condition decay (blueprint P28): its card only once it is in force, from the later of DECAY_LAUNCH_DAY and Duty's
  // launch (decayFromOf: rest, sick and vacation days are held only once Duty is live); before then nothing here changes.
  const decayLaunch = decayFromOf(decayLaunchDay(), dutyLaunch);
  const decayLive = decayLaunch != null && decayOn(today, decayLaunch);
  // The streak multiplier (blueprint P29): its card and its C only once it is in force; before then nothing here changes.
  const streakFrom = streakFromOf(streakLaunchDay(), dutyLaunch);
  const streakLive = streakFrom != null && streakInForce(today, streakFrom);
  // Review fatigue (blueprint P30): its card only once it is in force; before FATIGUE_LAUNCH_DAY nothing here changes.
  const fatigueLaunch = fatigueLaunchDay();
  const fatigueLive = fatigueLaunch != null && fatigueOn(today, fatigueLaunch);
  // Side quests (blueprint P31): the '#side' card is always here; its detectors' line only once SIDE_QUESTS_LAUNCH_DAY is in force.
  const sideDetectors = sideQuestsOn(today, sideQuestsLaunchDay());
  // Next week's calibration (blueprint P32): its card only once the weekly audit is in force; before then nothing here changes.
  const calibrationLive = isAuditLaunched(today, auditLaunchDay());
  const settledLine = dutyLive ? dutySettledLine(await loadDutyCursor(getCurrentUserId()), today) : null;

  return (
    <div className="page today-rules cq-main">
      <div className="rules-intro">
        {momentumOn ? (
          <p className="t-body">
            How a day is judged, and how a task is sized once and priced every time. Every number here is read from the code
            that pays, and every example is priced by it as the page loads. Two things are chance, both published below and
            sealed to the row they pay: a double and the daily chest. A row&apos;s ≈ never includes a double; everything else it
            says is what a tick pays.
          </p>
        ) : (
          <p className="t-body">
            How a day is judged, and how a task is sized once and priced every time. Every number here is read from the code
            that pays, and every example is priced by it as the page loads. Nothing is random: what a row says is what a tick
            pays.
          </p>
        )}
        <p className="t-mono ink-2">
          formula {FORMULA_VERSION} · sizing prompt v{SIZING_PROMPT_VERSION}
        </p>
        {stakesAhead && (
          <p className="t-body">
            {stakesAhead}. Until then nothing is owed; rest and vacation for days from then can already be declared.
          </p>
        )}
        {settledLine && <p className="t-meta">{settledLine}. Later days are settled as soon as it catches up.</p>}
      </div>

      <div className="rules-grid">
        <RewardRules />

        <Card title="How a day is judged" sub="What keeps the streak and what makes a Full day" wide>
          <ol className="rules-list">
            <li>
              A life day runs from {edge} to {edge}. Any tick or any review keeps the day streak; an empty day ends it only
              once the whole next day has passed.
              {dutyLive && " A rest, sick or vacation day, a used rest day and a repaired day hold it instead."}
            </li>
            <li>
              Yesterday stays open until today ends: anything done yesterday can be ticked today at the full rate. A tick can
              be undone for {UNDO_WINDOW_MINUTES} minutes on the same day, and the undo nets to zero, streak included.
            </li>
            <li>
              Review points and XP are two counts. Review points raise the card&apos;s Topic. XP raises your level, and each
              card adds a set amount of it. A study task (&apos;review 20&apos;) is paid by the reviews, never twice.
            </li>
            <li>
              A card you rate yourself pays as a checked one does: Got it pays its level&apos;s full base in review points, at your yield,
              and moves its level and date the same. The XP is the same. Only answers the app checks build the combo and earn
              its bonus of review points; a rating neither grows it nor breaks it. Not yet costs exactly what a checked miss costs, and leaves the combo alone.
            </li>
            <li>
              A missed card comes back much sooner: the next day at low levels, within about a month at the highest. Until its spacing has grown back it holds its
              level, and each right answer pays {pct(RELEARN_PAY_SHARE)} of its review points, and {CARD_XP.again} XP.
            </li>
            {dutyLive ? (
              <>
                <li>
                  A Full day is every must due that day done or excused (the minimum counts), the review quest met (as many
                  cards answered as the day opened with due, up to {QUEST_CAP}; with no day-open record, {QUEST_CAP} cards), and one
                  life deed. Settlement records it; up to +{FULL_DAY_MP} MP is paid when the week is judged, after the kept
                  tracks.
                </li>
                <li>
                  Each day is settled at {edge}, {SETTLE_LAG_DAYS} days after it began: a must still open then is owed (Duty,
                  below). Record yesterday on Today can settle yesterday early; that locks it.
                </li>
              </>
            ) : (
              <>
                <li>
                  A Full day is every must done or excused (the minimum counts), the review quest met (as many cards answered as the
                  day opened with due, up to {QUEST_CAP}; nothing due counts as met), and one life deed. Today counts it now;
                  up to +{FULL_DAY_MP} MP for it arrives with daily settlement.
                </li>
                <li>
                  Not yet in force (they arrive with daily settlement): rest, sick and vacation days that hold the streak,
                  banked freezes, owed musts and their make-ups, and a Full day repairing the broken day before it once a week.
                </li>
              </>
            )}
          </ol>
        </Card>

        <GroundRules momentumOn={momentumOn} />

        {proofLive && proofLaunch && <ProofRules launchDay={proofLaunch} />}

        {decayLive && decayLaunch && <DecayRules launchDay={decayLaunch} />}

        {streakLive && streakFrom && <StreakRules launchDay={streakFrom} />}

        {fatigueLive && fatigueLaunch && <FatigueRules launchDay={fatigueLaunch} />}

        {/* The audit's lane line only while the weekly audit is in force: the calibration card's own switch. */}
        <SideQuestRules detectors={sideDetectors} audit={calibrationLive} />

        {calibrationLive && <CalibrationRules />}

        <Card title="The price" sub="One formula, the same in the browser and on the server" wide>
          <Formula>raw = B × E × T × C × D × V × K</Formula>
          <Formula>paid = g(R_before + raw) − g(R_before)</Formula>
          {streakLive ? (
            <p>
              A price is rounded to 0.1. Under the daily knee it is exactly what is paid. The most one completion can be priced
              at is <span className="t-mono">{f1(RAW_WORST_CASE)}</span>: Severe {BAND_BASE.SEVERE} × effort {f2(EFFORT_CAP)} ×
              streak {f2(STREAK_MULT_CAP)}, whatever is typed or claimed.
            </p>
          ) : (
            <p>
              A price is rounded to 0.1. Under the daily knee it is exactly what is paid. The most one completion can be priced
              at is <span className="t-mono">{f1(RAW_WORST_CASE)}</span>: Severe {BAND_BASE.SEVERE} × effort {f2(EFFORT_CAP)} ×
              consistency {f2(CONSISTENCY_CAP)}, whatever is typed or claimed.
            </p>
          )}
          {momentumOn && (
            <p>
              With momentum a price also takes S, M and X (Doubles and chains, below), and the most one completion can be priced at
              is <span className="t-mono">{f1(RAW_WORST_CASE_MOMENTUM)}</span>.
            </p>
          )}
        </Card>

        <Card title="B · Band" sub="Demand per minute and the barrier to start — never length">
          <div className="rules-scroll">
            <table className="rules-table">
              <tbody>
                {BANDS.map((b) => (
                  <tr key={b}>
                    <td className="b">{BAND_META[b].label}</td>
                    <td className="num">{BAND_BASE[b]}</td>
                    <td className="ink-2">{BAND_META[b].blurb}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            A self-rating moves the band {signed(BAND_OVERRIDE_MIN)} to {signed(BAND_OVERRIDE_MAX)}{" "}steps — never above the
            machine&apos;s band + {BAND_OVERRIDE_MAX}, never below Intro. It changes future completions only, is printed
            &apos;self-rated&apos; on every receipt, and after the first completion can change once per{" "}
            {BAND_OVERRIDE_COOLDOWN_DAYS} days.
          </p>
        </Card>

        <Card title="E · Effort" sub="Minutes, with diminishing returns">
          <Formula>
            E(m) = min({f1(EFFORT_CAP)}, {f1(EFFORT_FLOOR)} + m / (m + {EFFORT_HALF_MINUTES}))
          </Formula>
          <Samples head={["min", "E"]} rows={effortSamples.map((m) => [String(m), f2(effortFactor(m))])} />
          <p>
            A typed estimate counts between {EST_MINUTES_MIN} and {EST_MINUTES_MAX} minutes, and never as more than{" "}
            {EST_EFF_MACHINE_MULTIPLE}× the minutes the task was sized at. Reported minutes count between {REPORTED_MIN_SHARE}×
            and {REPORTED_MAX_SHARE}× that, and never above {REPORTED_MINUTES_MAX}. Nothing reported counts the estimate.
          </p>
        </Card>

        <Card title="T · Timing" sub="There is no early bonus">
          <div className="rules-scroll">
            <table className="rules-table">
              <tbody>
                {(Object.keys(TIMING_FACTOR) as Timing[]).map((t) => (
                  <tr key={t}>
                    <td className="num w">{f2(TIMING_FACTOR[t])}</td>
                    <td className="ink-1">{TIMING_WORDS[t]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            {RECORD_WINDOW_DAYS === 1
              ? "Yesterday stays open until today ends: anything done yesterday can be ticked today at full rate."
              : `The last ${RECORD_WINDOW_DAYS} days stay open: anything done in them can be ticked at full rate.`}{" "}
            A tick can be undone for {UNDO_WINDOW_MINUTES} minutes, on the same day.
          </p>
        </Card>

        {streakLive ? (
          <Card title="C · Streak" sub="Every full tick, one-offs included; Full days in a row">
            <Formula>
              C = min({f2(STREAK_MULT_CAP)}, {f2(STREAK_MULT_BASE)}^d)
            </Formula>
            <Samples head={["Full days", "C"]} rows={[0, 1, 2, 3, STREAK_MULT_CAP_DAYS].map((d) => [String(d), f2(streakMult(d))])} />
            <p>
              d is the judged Full days in a row before the tick&apos;s day. The cap, {f2(STREAK_MULT_CAP)}, is reached on day{" "}
              {STREAK_MULT_CAP_DAYS}. The minimum version and a make-up use {streakMultText(1)}.
            </p>
          </Card>
        ) : (
          <Card title="C · Consistency" sub="Recurring tasks only; the same curve as Field streaks">
            <Formula>
              C = 1 + min({Math.round((CONSISTENCY_CAP - 1) * 100)}, {streakRate} · √days) / 100
            </Formula>
            <Samples head={["days", "C"]} rows={streakSamples.map((d) => [String(d), f2(consistencyFactor(d))])} />
            <p>
              Days are kept occurrences in a row, converted to days: a Mon · Thu habit kept 10 times is 35 days. A target habit
              counts kept weeks × 7. The cap, {f2(CONSISTENCY_CAP)}, is reached at {CONSISTENCY_CAP_DAYS} days. The minimum
              version and one-off tasks use 1.00.
            </p>
          </Card>
        )}

        <Card title="D · Repeats" sub="The same task again today pays less each time">
          <Formula>
            D = e^(−{REPEAT_DECAY_LAMBDA} · (n − 1))
          </Formula>
          <Samples head={["nth today", "D"]} rows={[1, 2, 3, 4, 5].map((n) => [String(n), f2(repeatFactor(n))])} />
          <p>
            n counts today&apos;s completions of the same task, and of any task whose title is nearly the same words (similarity
            ≥ {DECAY_GROUP_DICE}), so one chore split into five copies decays like one chore done five times.
          </p>
        </Card>

        <Card title="V · Routine volume" sub="Intro tasks only">
          <Formula>
            V = e^(−{INTRO_VOLUME_LAMBDA} · max(0, k − {INTRO_FREE_BEFORE}))
          </Formula>
          <Samples head={["routine #", "V"]} rows={[6, 7, 8, 10, 15].map((n) => [String(n), f2(introVolumeFactor(n - 1))])} />
          <p>
            k is the Intro tasks already done today, so the first {INTRO_FREE_BEFORE + 1} pay in full. It keeps a day of trivial
            ticks from outpaying one piece of real work.
          </p>
        </Card>

        <Card title="K · Kind" sub="How a completion is paid">
          <div className="rules-scroll">
            <table className="rules-table">
              <tbody>
                {(Object.keys(momentumOn ? LIFE_PAY_MODE_FACTOR : PAY_MODE_FACTOR) as LifePayMode[]).map((m) => (
                  <tr key={m}>
                    <td className="num w">{f2(LIFE_PAY_MODE_FACTOR[m])}</td>
                    <td className="ink-1">{MODE_WORDS[m]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="The daily knee"
          sub={momentumOn ? "What tasks, walks and workouts pay; shown on receipts, never as a bar" : "Shared by all life XP; shown on receipts, never as a bar"}
          wide
        >
          <Formula>
            g(R) = R up to {KNEE_FULL_RATE}; then {KNEE_FULL_RATE} + {KNEE_SCALE} · ln(1 + (R − {KNEE_FULL_RATE}) / {KNEE_SCALE}); at most{" "}
            {KNEE_CAP}
          </Formula>
          <Samples head={["raw today", "paid today"]} rows={kneeSamples.map((r) => [String(r), f1(kneeG(r))])} />
          <p>
            R_before is the raw total already earned today, so a day always pays g(ΣR) in whatever order its tasks are done.
            The day stops growing at {KNEE_CAP} (about {Math.round(KNEE_CAP_AT_RAW)} raw), which is also the most a forged day
            could pay. Two completions landing at the same instant can leave the day a little off g(ΣR); that drift is not
            corrected yet.
          </p>
        </Card>

        <Card title="Worked examples" sub="Priced now by the function that pays" wide>
          <ul className="rules-examples">
            {EXAMPLES.map((ex) => {
              // The streak multiplier (P29), once in force: each example's streak read as its Full days in a row (C = m(d)).
              const r = streakLive
                ? priceTask({ ...EXAMPLE_BASE, ...ex.input }, { rawBefore: ex.rawBefore ?? 0 }, "DUTY", null, null, { days: ex.input.streakDays ?? 0 })
                : priceTask({ ...EXAMPLE_BASE, ...ex.input }, { rawBefore: ex.rawBefore ?? 0 }, "DUTY");
              return (
                <li key={ex.name}>
                  <p className="ink-0">{ex.name}</p>
                  <p className="t-mono ink-2">
                    {describeReceipt(r)} · pays <b className="ink-0">{f1(r.xp)}</b>
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card title="Sizing" sub="The AI sizes a task once; the formula prices it every time">
          <p>
            A capture is written at once with a lexical grade from {LIFE_RULE_COUNT} word rules (confidence = score / (score +
            5)). Within {SIZING_WINDOW_HOURS} hours the model ({TASK_SIZING_MODEL}, prompt v{SIZING_PROMPT_VERSION}) may refine
            it once. It only chooses a category, a band, a duration and up to three traits; this code turns those into
            numbers.
          </p>
          <ul className="rules-bullets">
            <li>An answer outside the allowed choices keeps the lexical value.</li>
            <li>
              When the lexical grade is at least {pct(SIZING_LOCK_CONFIDENCE)} sure and the model is two or more bands away, the
              band moves one step.
            </li>
            {BAND_MINUTE_CAPS.map((c) => (
              <li key={c.maxMinutes}>
                A task of {c.maxMinutes} minutes or less is at most {BAND_META[c.maxBand].label}.
              </li>
            ))}
            <li>
              Traits blend {pct(SIZING_AI_COMPOSITION_SHARE)} model, {pct(1 - SIZING_AI_COMPOSITION_SHARE)} lexical.
              Confidence is {f1(SIZING_CONFIDENCE_BASE)} + {f1(SIZING_CONFIDENCE_LEXICAL_SHARE)}{" "}× the lexical confidence; the
              model&apos;s reason is kept, up to {SIZING_BASIS_CHARS} characters.
            </li>
            <li>A task with the same words as one already sized copies that grade instead of asking again.</li>
            <li>
              At most {SIZING_DAILY_CAP}{" "}model sizings a day. A failed one keeps the lexical grade and reads &apos;AI
              unavailable&apos;; Resize can ask again while it has made fewer than {SIZING_MAX_ATTEMPTS} attempts.
            </li>
            <li>The grade freezes at the first completion or after {SIZING_WINDOW_HOURS} hours, and is never raised by failing.</li>
          </ul>
        </Card>

        <Card title="Durations and tracks" sub="What each choice means in numbers">
          <Samples head={["band", "minutes"]} rows={DURATION_BANDS.map((d) => [d, String(DURATION_BAND_MINUTES[d])])} />
          <div className="rules-scroll">
            <table className="rules-table">
              <tbody>
                {TRACKS.map((track) => (
                  <tr key={track}>
                    <td className="b w">{TRACK_LABEL[track]}</td>
                    <td className="ink-1">
                      {CATEGORIES.filter((c) => CATEGORY_TRACK[c] === track)
                        .map((c) => CATEGORY_LABEL[c])
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="t-meta">A #body, #duty, #craft or #care tag sets the track instead.</p>
        </Card>

        <Card title="Habit strength" sub="Rises when kept, falls when missed, never resets">
          <Formula>
            kept: S = S · {(1 - HABIT_ALPHA).toFixed(3)} + {HABIT_ALPHA} · missed: S = S · {(1 - HABIT_ALPHA).toFixed(3)}
          </Formula>
          <p>
            The minimum version, a skip and an excused day leave it unchanged, and today and yesterday are never judged while
            they can still be ticked.
          </p>
          <Samples head={["rung", "from"]} rows={HABIT_RUNGS.map((r) => [r.rung, f2(r.from)])} />
        </Card>

        <TracksRules />

        <LevelsRules />

        {dutyLive ? (
          <DutyRules edge={edge} streakLive={streakLive} />
        ) : (
          <Card title="Not yet in force" sub="Arrives with compulsory duties; nothing is charged today">
            <p>
              A missed compulsory occurrence will owe min({DEBT_CAP}, B × E(estimate)) — no streak, repeat or knee — and never
              grows. At most {DEBT_OPEN_PER_TEMPLATE} open per task and {DEBT_OPEN_TOTAL_CAP} in total; past that a miss is
              recorded with no debt. Making it up repays it in full.
            </p>
            <p>
              <Link href="/today" className="link">
                Back to Today
              </Link>
            </p>
          </Card>
        )}
      </div>

      {momentumOn && momentumLaunch && (
        <section aria-labelledby="rules-momentum" style={{ marginTop: 28 }}>
          <SectionHeader id="rules-momentum" title="Days, chests and perks" aside="chance, stakes and Life perks · read from the code that pays" />
          <div className="rules-grid">
            <MomentumRules launchDay={momentumLaunch} duty={{ live: dutyLive, launchDay: dutyLaunch }} />
          </div>
        </section>
      )}

      {creditsModel && creditsLaunch && (
        <section aria-labelledby="rules-credits" style={{ marginTop: 28 }}>
          <SectionHeader id="rules-credits" title="Credits" aside="earned by doing, spent in the Mall · read from the code that counts" />
          <div className="rules-grid">
            <CreditsRules launchDay={creditsLaunch} model={creditsModel} />
          </div>
        </section>
      )}

      <section aria-labelledby="rules-roadmap" style={{ marginTop: 28 }}>
        <SectionHeader id="rules-roadmap" title="Roadmap" aside="policy, not facts · read from the code that plans" />
        <div className="rules-grid">
          <RoadmapRules edge={edge} judgeDay={WEEKDAY_AFTER_SUNDAY[WEEK_QUEST_FINAL_LAG_DAYS % WEEKDAY_AFTER_SUNDAY.length]} momentumOn={momentumOn} />
        </div>
      </section>
    </div>
  );
}
