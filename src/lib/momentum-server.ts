/**
 * Momentum, the server half (docs/life-plan/momentum.md; lane C of §G.1). Server only: it reads
 * and writes the ledger. Every rule is pure in src/lib/momentum.ts (L0); this module reads the
 * facts, applies those rules and writes the decision rows. The seeded roll is momentum-roll.ts.
 *
 *   Loaders (never write; inert values before launch)
 *     loadMomentum(userId, day?, deps?)       → MomentumView: Today's three with done state, the
 *                                               chest, the run and freezes, the days (days.ts), the
 *                                               skill points and the perks on offer, the chain chip,
 *                                               the flame skin. {live: false} before launch.
 *     loadLifeTree(userId, deps?)             → LifeTreeView: /skills/life (points, perks, respec).
 *     loadNudgeFacts(userId, now?, deps?)     → NudgeFacts: the evening push's facts (§F).
 *   Writers (each checks momentumLive first and writes nothing before launch)
 *     ensureQuestSet(userId, day, deps?)      → QuestSet | null: write-once 'quests:<day>' (quests-2 with a
 *                                               calibrated week's sizes, blueprint P32; else quests-1). Not
 *                                               before there is anything to do; a main goal set later the
 *                                               same day takes an untouched Mind lock by itself.
 *     swapQuestCore(userId, slot, deps?)      → a swap row 'quests:<day>:swap:<SLOT>:<n>'.
 *     openChestCore(userId, deps & {day?})    → one $transaction: lifeLockOp, the chest-pool guard,
 *                                               the CHEST row and its LIFE_CHEST mint.
 *     settleMomentum(userId, today?, opts?)   → auto-opens past ready chests, pays milestones and
 *                                               checkpoints (writes on read: lifeWritesEnabled() or
 *                                               force), inside the snapshot → write → detect pattern.
 *                                               With `collect` also what was won by doing (settleCollect).
 *     commitGoalPay(userId, fact, deps?)      → a goal's milestone paid (goal-pay.ts), once by its key.
 *     markAwayCore(userId, days, deps?)       → a REPAIR row 'away:<day>' per missed day set aside.
 *     buyPerkCore(userId, code, deps?)        → lifeLockOp + a PERK/RESPEC count guard + the PERK row.
 *     respecCore(userId, deps?)               → once per 30 life days: the RESPEC row.
 *     setFlameSkinCore · setNudgeCore         → UserPrefs.flameSkin / UserPrefs.nudge (fail soft).
 *   Moments
 *     momentsAround(userId, cause, write, changed, deps?) → the captureSnapshot → write →
 *                                               detectCelebrations pattern (celebrations.ts:9-16).
 *
 * House rules kept here (momentum.md §0):
 *   - The ledger is the truth: the run, the freeze bank, quest completion, the chest's readiness,
 *     the chain, Life Skill Points and perk ownership are folds on read. Every write is an
 *     append-only ActivityEvent with a unique dedupe key (§D.2), or a mint through
 *     mastery.ts mintLifeMasteryOps. No interactive transaction: batch $transaction arrays only.
 *   - Work is kept apart: every quest candidate is a personal Board template (PERSONAL_BOARD; a
 *     row carrying a work board id is dropped again), and every other fact is a ledger row, which
 *     a work tick never writes.
 *   - Roadmap rows (RoadmapMilestone, RoadmapItem, RoadmapReading, RoadmapQuestWeek, Roadmap) are
 *     read only. The milestone and checkpoint pay lives here, so no roadmap-* module gains a
 *     ledger writer (balance-horizon 3g).
 *   - Writes on read (settleMomentum, and the nudge's quest set) need lifeWritesEnabled(), as the
 *     week judge does: dev and prod share one database. A user's own action (open a chest, swap,
 *     learn, respec) writes wherever momentum is live, as a tick does.
 *
 * Everything reads through a MomentumStore (prismaMomentumStore by default) so
 * scripts/momentum-server-check.ts pins the money paths against an in-memory ledger.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { invalidate } from "./cache";
import { activityData, activityOp, invalidateActivity, isDuplicateActivity } from "./activity";
import { lifeMintData, mintLifeMasteryOps, type LifeMint } from "./mastery";
import { checkedOn } from "./checked-day";
import { LIFE_TZ, addDays, dateColumn, dayEndOf, dayKeyOf, daysBetween, keyOfDateColumn, todayKey, weekStartKeyOf, type DayKey } from "./life-day";
import { dueCutoff } from "./due";
import { DAY_MINUTES, EXERCISE_KINDS, isExerciseKind, paidCountedEffortOf, sessionRefusalOf } from "./exercise";
import { reviewsOn } from "./recall-score";
import { MINT_DETAIL_SEP, ROADMAP_MP_WINDOWS, effortWeightOfB, lifeWritesEnabled, parseMintDetail, round2, type MomentumMpReason } from "./life-economy";
import { estEff, isTrack, roundTo } from "./life-grade";
import { exerciseMinutesCount } from "./proof";
import { isStaleGuard } from "./life-tracks-server";
import { lifeLockOp, loadTodayBoard } from "./tasks";
import { buildBoard, planCompletion, withMoments, type BoardRow, type DayLedger } from "./today-board";
import { PERSONAL_BOARD, PERSONAL_SCOPE } from "./work-boards";
import { isMissingRoadmapTable, type AddQuestSpec, type CheckpointQuestSpec } from "./roadmap-types";
import { momentumRoll } from "./momentum-roll";
import {
  AWAY_KEY_PREFIX,
  BRANCHES,
  COSMETICS,
  FIRST_CHEST,
  GOAL_LINEAGE,
  MOMENTUM,
  MOMENTUM_NUDGE,
  MOMENTUM_STREAK_SOURCES,
  QUEST,
  QUEST_PICK_ORDER,
  SUMMIT_CHEST_U1,
  PERKS,
  autoSwapNo,
  awayRowKey,
  bodyMoveMinutes,
  boostRowKey,
  branchOfRow,
  chainMult,
  chainLinksOfDay,
  chestDrop,
  chestKey,
  chestMintKey,
  chestOdds,
  chestPayout,
  apart,
  chestNeed,
  chestRowKey,
  chestTrackOf,
  checkpointMintKey,
  checkpointRowKey,
  cosmeticAt,
  cosmeticById,
  countedBranchXp,
  flameSkinOf,
  gotKey,
  inNudgeWindow,
  isChestReceipt,
  isQuestSet,
  isQuestSwap,
  learnCheck,
  lifeModsOf,
  lspOf,
  lspThreshold,
  milestoneMintKey,
  milestoneRowKey,
  momentumLaunchDay,
  momentumLive,
  nextRespecDay,
  nudgeOn,
  ownNameOf,
  ownedCosmeticIndexes,
  ownedPerksOf,
  perkOf,
  perkRowKey,
  questIdentity,
  questLabelOf,
  questSetKey,
  questSwapKey,
  questTieKey,
  questsInForce,
  rankTaskQuests,
  respecAllowed,
  respecEpochOf,
  respecRowKey,
  sinceRareOf,
  spentIn,
  stepKey,
  summitChestMintKey,
  summitChestRollKey,
  summitChestRowKey,
  swapsAllowed,
  taskQuestScore,
  type Branch,
  type ChestDrop,
  type ChestReceipt,
  type LifeMods,
  type MomentumFold,
  type Perk,
  type PerkCode,
  type Quest,
  type QuestSet,
  type QuestSizes,
  type QuestSlot,
  type QuestSwap,
} from "./momentum";
import { completesItself, type ActivityInput, type Receipt, type Track } from "./life-types";
import { restTokenFold, restTokenInputsOf, restTokenSpendFrom } from "./rest-tokens";
import { dutyLaunchDay } from "./duty-economy";
import { heldDaysOf, type RestRow } from "./duty-rule";
import { isMissingRestDayTable } from "./rest-rules";
import { GOAL_TASK_PREFIX, goalTaskKey, goalTaskOf, goalWorkOf } from "./goal-day";
import { YEAR_TASK_PREFIX, yearTaskOf } from "./year-goal";
import { AWAY_BACK_DAYS, lastWeekGold, smallStart, weekAt, weekOf, type DaysInput } from "./days";
import { levelOf } from "./level";
import { loadLevel, readLevelXp } from "./level-server";
import type { ChestGift, DaysView, GoalPay, PerkOffer, PointsView, WeekDays } from "./reward-types";
import { readQuestSizes } from "./week-calibration-server";
import type { CelebrationEvent, ProgressSnapshot } from "./celebration-types";
import { ALWAYS_SAID, NO_TALLY, boostDue, chestShow, claimable, collectView, goldWeeksOf, keepsakeDraft, lookOf, stepShow, stepsDue, tallyOf, wonOf, findState, wishTopics, type Won } from "./collection";
import type { ChestShow, Claim, CollectFacts, CollectView, Tally } from "./collection-types";
import { readCollectFacts, readGoalFacts } from "./collect-server";
import { drawFind, drawOther } from "./finds";
import type { CelebrationDraft } from "./celebration-detect";

// ════════════════════════════════════════════════════════════════════════════
// Results, views and constants
// ════════════════════════════════════════════════════════════════════════════

/** Every core answers this way and never throws for a refusal (a failed database still throws; actions catch it). */
export type MomentumResult<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): MomentumResult<T> => ({ ok: true, value });
const fail = <T>(error: string): MomentumResult<T> => ({ ok: false, error });

/** The refusal every writer gives before MOMENTUM_LAUNCH_DAY (and always while it is null). */
export const MOMENTUM_NOT_LIVE = "This hasn't started yet.";
/** A guard found the ledger changed between the read and the write: nothing was written. */
export const MOMENTUM_STALE = "Something changed; try again.";

/** The Momentum sheet's grid: the last 35 life days (5 × 7). Also how far back a ready chest is auto-opened. */
export const MOMENTUM_GRID_DAYS = 35;
/** The snapshot scope momentum's moments are captured with (lane D adds the momentum parts to it). */
export const MOMENT_SCOPE = "settle" as const;

const BRANCH_NAME: Readonly<Record<Branch, string>> = { DISCIPLINE: "Discipline", PATHFINDER: "Pathfinder", VITALITY: "Vitality" };
/** Any done status: a task done at its minimum closes its own lock too. */
const ANY_DONE: ReadonlySet<string> = new Set(["DONE", "DONE_LATE", "DONE_MVV", "MADE_UP"]);
/** Far enough ahead that every stored row is at or before it. */
const END_OF_TIME = new Date(8.64e15);
/** Instance sources a chain link can come from (§A.4/§A.5): a tap, Again, record-yesterday, the step tick that completes it. */
const LINK_SOURCES: ReadonlySet<string> = new Set(["manual", "record-yesterday", "auto:steps"]);
const CHECKPOINT_LOG_PREFIX = "SELF|CHECKPOINT|";
const CHECKPOINT_LOG_RE = /^SELF\|CHECKPOINT\|i:([^|]+)\|n:/;
const HELD_AT_START = "HELD_AT_START";

/** One quest as Today's strip and the Quest sheet show it. */
export interface QuestView {
  slot: QuestSlot;
  quest: Quest;
  /** momentum.ts questIdentity: the quest-done moment's key part and the swap's "already shown" key. */
  identity: string;
  /** Derived from that day's rows on every read (an undone tick reopens it). */
  done: boolean;
  /** Swaps left today for this slot (0 once done). */
  swapsLeft: number;
}

export type ChestState = "locked" | "ready" | "opened";

/** `gift`: today's chest is not rolled, or the opened one was not: the first ever, or the first after a gold week. */
export interface ChestView extends ChestGift {
  state: ChestState;
  /** Quests done of `of` (3), and how many of them open it. */
  done: number;
  of: number;
  need: number;
  /** The opened chest's receipt (state 'opened'). */
  receipt: ChestReceipt | null;
  /** Where its XP goes: the TASK quest's track, or CRAFT for 'Finish any 2 tasks'. */
  track: Track;
  /** Chests opened since the last RARE (Summit chests neither count nor reset it). */
  sinceRare: number;
  /** Chests until the guaranteed RARE (1 = the next one). */
  pityIn: number;
  /** Fair winds: the weight points moved to RARE (0 or 4). */
  rareBonus: number;
  /** The published odds, in percent, with today's Fair winds. */
  odds: ReturnType<typeof chestOdds>;
  /**
   * With Warm-up, while the chest is still closed: whether today's ten minutes are in, so it holds two finds whatever its
   * tier. Absent: no Warm-up, the first chest of all, one already open, or the counts were not read.
   */
  moved?: boolean;
  /**
   * The newest earlier day's chest that settleMomentum opened today (receipt.auto), with the day it belongs to: yesterday,
   * or longer ago when the app was not opened in between. The screens reveal it once.
   */
  yesterday: { day: DayKey; receipt: ChestReceipt; show?: ChestShow } | null;
  /** What the opened chest holds to keep, ready to draw. Absent or null: nothing, or not read. */
  show?: ChestShow | null;
}

/** A day of the Momentum sheet's grid. 'open': today with nothing yet; 'before': before the launch day; 'rest': a declared rest, sick or vacation day (blueprint P21: held with no token). */
export type RunMark = "active" | "held" | "rest" | "missed" | "open" | "before";

export interface RunView {
  /** The run: consecutive momentum days ending today, or yesterday while today is still empty. */
  current: number;
  longest: number;
  /** Freezes banked now, and the most that can be held (2, 3 with Spare flame). */
  bank: number;
  freezeMax: number;
  /** Momentum days to a rest day: 10, 7 with Steady hand. */
  freezeEvery: number;
  /** Momentum days until the next earned freeze. */
  nextFreezeIn: number;
  earned: number;
  used: number;
  heldInRun: number;
  /** Yesterday was bridged by a freeze (the flame's small ❄, the bell's quiet notice). */
  heldYesterday: boolean;
  /** Today already has a momentum action. */
  todayKept: boolean;
  /** run ≥ 2 and nothing that keeps it is done today (the bell from 18:00 and the 20:00 push read this). */
  atRisk: boolean;
  /** The last MOMENTUM_GRID_DAYS days, oldest first. */
  grid: { day: DayKey; mark: RunMark }[];
}

/** The chain chip ("Chain 2 · keep it within 45 min"): shown only while a chain can still be extended. */
export interface ChainView {
  /** The latest qualifying completion's link count (0: a chain of one, waiting for its first link). */
  links: number;
  /** Its multiplier, and what the next link pays. */
  mult: number;
  nextMult: number;
  /** ISO: the latest qualifying completion, and the latest instant the next may start to link. */
  lastAt: string;
  until: string;
  windowMin: number;
}

/** One branch's skill points. The pool is one, a point a level: a branch has what the other two have not spent. */
export interface BranchPoints {
  /** The level less the points spent in the other branches; spent on this branch's perks; and what is left of the pool. */
  earned: number;
  spent: number;
  available: number;
  /** The branch's own XP by the old weekly caps, a record only: it earns no point any more. */
  countedXp: number;
  nextAt: number;
  /** This life week: counted so far, against the weekly cap. */
  weekCounted: number;
  weekCap: number;
}

export type MomentumView =
  | { live: false; day: DayKey }
  | {
      live: true;
      day: DayKey;
      /** The three; none while there is nothing to do yet (no task, no habit, no main goal, no deed today). */
      quests: QuestView[];
      /** false: no 'quests:<day>' row yet, so these are a live preview (settleMomentum freezes them). */
      frozen: boolean;
      /** This server writes nothing on read (lifeWritesEnabled false): a preview stays a preview. */
      writesOff: boolean;
      /** Quests done of quests.length. */
      done: number;
      /** Tasks done in full today, as 'Finish any n tasks' counts them: never one at its minimum. */
      fullTasks: number;
      chest: ChestView;
      run: RunView;
      /** The day number, this week's dots and its medal. */
      days: DaysView;
      /** Last week's dots and medal, by the same rules. */
      lastWeekDays: WeekDays;
      /** One pool, a point a level. */
      points: PointsView;
      /** At most one perk a branch, all of them affordable and open; empty when there is nothing to choose. */
      perkOffer: PerkOffer[];
      chain: ChainView | null;
      /** The perks owned now. */
      perks: PerkCode[];
      /** UserPrefs.flameSkin when it is an owned FLAME, else null (the default flame). */
      flameSkin: string | null;
      /** The chest art's trim: the latest TRIM won, else null. */
      trim: string | null;
      /** Every cosmetic owned (COSMETICS ids), for the flame-skin picker. */
      cosmetics: string[];
      /** The collection's part. Absent: not asked for (MomentumDeps.collect). Null: the counts could not be read. */
      collect?: CollectView | null;
    };

export type PerkState = "owned" | "learnable" | "locked";

export interface PerkView {
  perk: Perk;
  state: PerkState;
  /** Why it is locked ("Spend 2 in Discipline first", "3 more points"), else null. */
  reason: string | null;
  /** What is missing (points spent in the branch, or available points). */
  need: number;
}

export type LifeTreeView =
  | { live: false; today: DayKey }
  | {
      live: true;
      today: DayKey;
      branches: Record<Branch, BranchPoints & { perks: PerkView[] }>;
      owned: PerkCode[];
      /** The number of RESPEC rows: a new PERK row is keyed 'perk:<code>:<epoch>'. */
      epoch: number;
      respec: { allowed: boolean; lastDay: DayKey | null; nextDay: DayKey | null; daysLeft: number; reason: string | null };
    };

export interface NudgeFacts {
  live: boolean;
  day: DayKey;
  /** The life-local hour (LIFE_TZ) of `now`, and whether it is inside the push window [20:00, 22:00). */
  localHour: number;
  inWindow: boolean;
  /** UserPrefs.nudge is not 'off' (read fail soft: a missing column reads as on). */
  nudgeOn: boolean;
  /** Something is done today: a deed, or a run or a lift that counts for its day. */
  actionDone: boolean;
  /** A check-up today: the day is answered. Only whether there is one is read (checked-day.ts). */
  checked: boolean;
  /** A 'nudge:<day>' claim already exists. */
  claimed: boolean;
  /** MOMENTUM_NUDGE.STOP_AFTER reminders went out since the last deed or check-up: no more until there is one. */
  unanswered: boolean;
  /** There is something to do: a deed was ever done, or the day has its three. False on an account not begun. */
  begun: boolean;
  /** All of the above in favour, and the nudge on (the window is checked separately). */
  due: boolean;
  /** The first thing of the user's own still open: the main goal's practice, then a task, a body's, a plan's. Null with none, or when not due. */
  quest: Quest | null;
}

export interface ChestOpenResult {
  day: DayKey;
  receipt: ChestReceipt;
  /** XP paid to `track` (chest XP plus any MP the full pool turned into XP) and MP minted. */
  xp: number;
  mp: number;
  track: Track;
  /** Opened before (a double tap, another device): the stored chest. */
  duplicate: boolean;
  /** What it holds to keep, ready to draw. */
  show?: ChestShow;
}

export interface SwapResult {
  slot: QuestSlot;
  quest: Quest;
  /** The swap's number today for this slot (1, 2). */
  n: number;
  swapsLeft: number;
}

export interface PerkBuyResult {
  code: PerkCode;
  perk: Perk;
  epoch: number;
  owned: PerkCode[];
  /** LSP left in the perk's branch. */
  available: number;
  /** Learned before (a double tap): nothing new was written. */
  duplicate: boolean;
}

export interface RespecResult {
  day: DayKey;
  /** The RESPEC row's epoch: the count of RESPEC rows including this one. */
  epoch: number;
  /** Points returned, and the perks forgotten. */
  refunded: number;
  forgotten: PerkCode[];
  nextDay: DayKey;
}

export interface SettleResult {
  live: boolean;
  /** Any row was written by this run. */
  wrote: boolean;
  /** Today's quest set was written by this run. */
  questSet: boolean;
  /** Past days whose ready chest this run opened (receipt.auto). */
  chests: DayKey[];
  /** Milestone lineages and checkpoint item lineages this run paid. */
  milestones: string[];
  checkpoints: string[];
  /** What detectCelebrations returned (persisted T2/T3s and the run's T1s). */
  celebrations: CelebrationEvent[];
}

// ════════════════════════════════════════════════════════════════════════════
// The store: every read and write this module makes
// ════════════════════════════════════════════════════════════════════════════

/** An ActivityEvent row as momentum reads it. */
export interface LedgerRow {
  id: string;
  day: DayKey;
  occurredAt: Date;
  source: string;
  sink: string;
  track: string | null;
  templateId: string | null;
  sourceId: string | null;
  xp: number;
  rawXp: number | null;
  qty: number | null;
  countsForStreak: boolean;
  receipt: unknown;
  detail: string | null;
  dedupeKey: string | null;
}

export interface EventQuery {
  sources: readonly string[];
  /** Inclusive life days; either may be open. */
  from?: DayKey | null;
  to?: DayKey | null;
  /** Any of these dedupe-key prefixes. */
  keyPrefixes?: readonly string[];
}

/** One group of branch XP (§B.1): Σ xp of TRACK rows by day, source and template. */
export interface BranchXpRow {
  day: DayKey;
  source: string;
  templateId: string | null;
  xp: number;
  /** The template's category (TASK and UNDO rows), else null. */
  category: string | null;
  /** The template is a roadmap practice or step (RoadmapItem.templateId). */
  roadmapTemplate: boolean;
}

/** What a day's quests are judged on (all derived from that life day's rows). */
export interface DayFacts {
  day: DayKey;
  /** Templates done that day, at the minimum too. A goal's passed test makes its practice one: nothing is left to practise. */
  doneTemplates: ReadonlySet<string>;
  /** EXERCISE templates a logged walk completed that day (instance source auto:workout). */
  walkLinked: ReadonlySet<string>;
  /** Each live WORKOUT row's session minutes, each live EXERCISE TASK row's receipt minutes, and any other session's own. */
  moveMinutes: readonly number[];
  /** Live FULL TASK rows (K = 1), and the template of each. */
  fullTasks: number;
  fullTemplates?: readonly string[];
  reviews: number;
  /** New cards that count for the day: one the app made of an older note does not. */
  ideas: number;
  /** The Domains of the ideas created that day. */
  ideaDomains: readonly string[];
  /** Checkpoint item lineages with a SELF log that day. */
  checkpoints: ReadonlySet<string>;
  /** Qualifying completions (chain links), any order: when, and the task's est_eff. */
  links: readonly { at: Date; estEff: number }[];
}

/** A personal Board template that could be a quest, priced at rawBefore 0. */
export interface QuestCandidate {
  templateId: string;
  title: string;
  track: Track;
  kind: string;
  category: string;
  intrinsic: boolean;
  autoMetric: string | null;
  inbox: boolean;
  /** The board lane its row for the day sits in. */
  lane: "must" | "today" | "anytime";
  /** Its row is open (not done, skipped or locked). */
  open: boolean;
  dueKind: string | null;
  dueDay: DayKey | null;
  recurring: boolean;
  /** priceTask(projected, rawBefore 0).raw. */
  raw: number;
  /** A work tab's template: never a candidate. Absent on the personal Board. */
  boardId?: string | null;
  /** The main goal's practice (goal-day.ts, captureKey 'gl:…:p'): the day's plan before any other. Absent: not one. */
  goalPractice?: true;
}

export interface PlanPractice {
  templateId: string;
  roadmapId: string;
  /** The goal's seat (Roadmap.slot; 99 when unseated). */
  seat: number;
  ord: number;
  role: "PRACTICE" | "STEP";
}

export interface PlanCheckpoint {
  itemLineageId: string;
  roadmapId: string;
  seat: number;
  ord: number;
  label: string;
  /** Today is inside its window and no log of it landed in the window yet. */
  open: boolean;
}

export interface PlanAdd {
  roadmapId: string;
  seat: number;
  ord: number;
  domainIds: string[];
  domainLabel: string;
  /** Today is inside its window and its count is not yet met. */
  open: boolean;
}

export interface PlanFacts {
  hasRoadmap: boolean;
  practices: PlanPractice[];
  checkpoints: PlanCheckpoint[];
  adds: PlanAdd[];
}

/** Everything the three slots are picked from, for one life day. */
export interface QuestSources {
  day: DayKey;
  candidates: QuestCandidate[];
  /** BODY's effort minutes so far this life week. */
  weekEffortMinutes: number;
  reviewsDue: number;
  /** The cards due could not be counted: 0 above says nothing. */
  dueUnread?: true;
  plan: PlanFacts;
  /** Nothing to do yet: no live task or habit and no main goal. With no deed today either, no set is written. */
  bare?: true;
  /** Small to begin with (days.ts smallStart): the fallbacks ask QUEST.SMALL, over a calibration's sizes too. */
  small?: true;
  /**
   * Blueprint P32 (D36): the week's calibrated sizes (week-calibration-server readQuestSizes), the set then written as
   * quests-2. Absent while no calibration is in force (AUDIT_LAUNCH_DAY off, or fewer than two frozen audits): the
   * sizes are QUEST's and the set is quests-1, exactly as before.
   */
  sizes?: QuestSizes;
}

export interface MilestoneFact {
  lineageId: string;
  roadmapId: string;
  title: string;
  track: Track;
  reachedDay: DayKey;
  startedDay: DayKey | null;
  /** Held when you began (HELD_AT_START): it never pays. */
  held: boolean;
  /** A year goal's own pay (year-goal.ts proofPay), in the place of the usual one and outside its monthly window: a year has few. */
  pay?: { xp: number; mp: number };
}

export interface CheckpointFact {
  itemLineageId: string;
  roadmapId: string;
  label: string;
  track: Track;
  /** The item's first SELF log, ever. */
  firstLogDay: DayKey;
  /** The earliest Start of a milestone holding the item, or null when none was started. */
  startedDay: DayKey | null;
  /** As in MilestoneFact. */
  pay?: { xp: number; mp: number };
}

export interface RoadmapPayFacts {
  milestones: MilestoneFact[];
  checkpoints: CheckpointFact[];
}

export interface MomentumPrefs {
  nudge: string | null;
  flameSkin: string | null;
}

/** A guard the write's transaction re-checks after the lock (a deliberate division by zero when it fails). */
export type MomentumGuard =
  /** The count of rows of these sources is still `count` (a perk buy, a respec). */
  | { kind: "rows"; sources: readonly string[]; count: number }
  /** Σ MP of the reason's paying mints dated [from, to] is still `sum` (the chest pool). */
  | { kind: "mintSum"; reason: MomentumMpReason; from: DayKey; to: DayKey; sum: number }
  /** The reason's paying mints dated [from, to] still number `paying` (a rolling window). */
  | { kind: "mintPaying"; reason: MomentumMpReason; from: DayKey; to: DayKey; paying: number };

/** One transaction: [lifeLockOp?, ...guards, ...events, ...mints (mintLifeMasteryOps)]. */
export interface MomentumWrite {
  lock: boolean;
  guards: MomentumGuard[];
  events: ActivityInput[];
  mints: LifeMint[];
}

export interface MomentumStore {
  events(userId: string, q: EventQuery): Promise<LedgerRow[]>;
  /** Net momentum units per life day in [from, to] (momentumUnitsOf summed). */
  units(userId: string, from: DayKey, to: DayKey): Promise<Map<DayKey, number>>;
  branchXp(userId: string, from: DayKey): Promise<BranchXpRow[]>;
  dayFacts(userId: string, days: readonly DayKey[]): Promise<Map<DayKey, DayFacts>>;
  /** The personal Board's candidates and the roadmap's plan facts for `day` (work tabs are never read). */
  questSources(userId: string, day: DayKey, now: Date): Promise<QuestSources>;
  roadmapPay(userId: string, from: DayKey): Promise<RoadmapPayFacts>;
  /** The one level (level-server.ts); `fresh` skips its cache, for a write. Absent: 0. */
  level?(userId: string, now: Date, fresh: boolean): Promise<number>;
  /** A roadmap is active: three perks do something only then. */
  hasRoadmap?(userId: string): Promise<boolean>;
  /** The main goal's practice came to be, or its goal became the main one, at or after `since` (never a body's: BODY takes that). */
  goalSince?(userId: string, since: Date): Promise<boolean>;
  /**
   * The slots whose lock may no longer be closable, asked cheaply before the board is read again: never too few. Its task was
   * changed after `since`, put away or skipped, its cards are gone, its roadmap moved on; or a task of `first`, which a
   * lock was about before the app changed it, is back. Absent: none.
   */
  suspects?(userId: string, day: DayKey, now: Date, since: Date, inForce: readonly Quest[], first: readonly Quest[]): Promise<ReadonlySet<QuestSlot>>;
  /**
   * Blueprint P21: RestDay rows dated [from, to] (duty-rule heldDaysOf decides which hold the run). Absent: no rest
   * day is read (a store with no RestDay table, or the checks' in-memory ledger).
   */
  restDays?(userId: string, from: DayKey, to: DayKey): Promise<RestRow[]>;
  /** The days with a run, a ride, a swim or a lift that counts for its day (movesDay). Absent: none. */
  movedDays?(userId: string, from: DayKey, to: DayKey): Promise<ReadonlySet<DayKey>>;
  /** Whether any day in [from, to] has a check-up: never what it said. Absent: none. */
  checkedIn?(userId: string, from: DayKey, to: DayKey): Promise<boolean>;
  /** What was done, counted per thing for the collection. Null: it could not be read. Absent: no chest holds a find. */
  collectFacts?(userId: string, today: DayKey): Promise<CollectFacts | null>;
  /** The goals alone, for the object a paid step gives (commitGoalPay). Absent, or a throw: it is paid, and settlement gives it. */
  goalFacts?(userId: string): Promise<CollectFacts["goals"]>;
  /** Writes each claim once, ever, and answers the ids that were new. Absent: nothing is won by doing. */
  claim?(userId: string, claims: readonly Claim[], now: Date): Promise<string[]>;
  /** Fail soft: null when the row or the columns are missing. */
  prefs(userId: string): Promise<MomentumPrefs | null>;
  savePrefs(userId: string, patch: Partial<MomentumPrefs>): Promise<void>;
  /** Throws P2002 on a replayed dedupe key and a stale guard's division by zero; writes nothing then. */
  commit(userId: string, write: MomentumWrite): Promise<void>;
}

/** The captureSnapshot → write → detectCelebrations pair (celebrations.ts by default; checks pass their own or false). */
export interface MomentsDeps {
  capture: (userId: string, now: Date) => Promise<unknown>;
  detect: (before: unknown, after: unknown, now: Date, cause: string) => Promise<CelebrationEvent[]>;
  /** Stores a moment no snapshot sees: something won by doing. Absent: it is won without a word. */
  keep?: (userId: string, drafts: readonly CelebrationDraft[], now: Date) => Promise<CelebrationEvent[]>;
}

export interface MomentumDeps {
  now?: Date;
  store?: MomentumStore;
  /** momentum-roll.ts momentumRoll by default. */
  roll?: (key: string) => number;
  /** Writes on read allowed (default lifeWritesEnabled()). */
  writesOn?: boolean;
  moments?: MomentsDeps | false;
  /** The launch day in force (default momentum.ts momentumLaunchDay()); the checks pass their own, null included. */
  launchDay?: DayKey | null;
  /**
   * The collection is asked for (Now, Today and You; never the phone): loadMomentum fills `collect` and the finds' `show`, and
   * settleMomentum writes what was won by doing. A chest opened late still gets its find without it.
   */
  collect?: boolean;
}

export interface Ctx {
  now: Date;
  launch: DayKey | null;
  store: MomentumStore;
  roll: (key: string) => number;
  writesOn: boolean;
  moments: MomentsDeps | false;
}

export function ctxOf(deps: MomentumDeps = {}): Ctx {
  return {
    now: deps.now ?? new Date(),
    launch: deps.launchDay === undefined ? momentumLaunchDay() : deps.launchDay,
    store: deps.store ?? prismaMomentumStore,
    roll: deps.roll ?? ((key: string) => momentumRoll(key)),
    writesOn: deps.writesOn ?? lifeWritesEnabled(),
    moments: deps.moments === undefined ? defaultMoments : deps.moments,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// Pure helpers (exported for the check)
// ════════════════════════════════════════════════════════════════════════════

const isUndoKey = (key: string | null | undefined): boolean => typeof key === "string" && key.startsWith("undo:");
const mintReasonOf = (row: { detail: string | null }): string => parseMintDetail(row.detail).reason;
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** The last instant of a life day (a perk bought then is owned that day). */
const lastInstantOf = (day: DayKey): Date => new Date(dayEndOf(day).getTime() - 1);
const asReceipt = (x: unknown): Receipt => x as Receipt;
const trackOr = (t: unknown, fallback: Track): Track => (isTrack(t) ? t : fallback);

/** The quest set, its swaps and the quests in force on `day`, from QUEST_SET rows. */
export function questRowsOf(rows: readonly Pick<LedgerRow, "source" | "day" | "receipt">[], day: DayKey): { set: QuestSet | null; swaps: QuestSwap[]; inForce: Quest[] } {
  const own = rows.filter((r) => r.source === "QUEST_SET" && r.day === day).map((r) => r.receipt);
  const set = own.find((x): x is QuestSet => isQuestSet(x) && x.day === day) ?? null;
  const swaps = own.filter((x): x is QuestSwap => isQuestSwap(x) && x.day === day);
  return { set, swaps, inForce: set ? questsInForce(set, swaps) : [] };
}

export function emptyDayFacts(day: DayKey): DayFacts {
  return { day, doneTemplates: new Set(), walkLinked: new Set(), moveMinutes: [], fullTasks: 0, reviews: 0, ideas: 0, ideaDomains: [], checkpoints: new Set(), links: [] };
}

/** Is a quest done on its day (§A.1's "Done when" column)? Derived on every read. */
export function questDone(q: Quest, f: DayFacts | null | undefined): boolean {
  if (!f) return false;
  switch (q.kind) {
    case "TEMPLATE":
      return f.doneTemplates.has(q.templateId) || (q.slot === "BODY" && f.walkLinked.has(q.templateId));
    case "CHECKPOINT":
      return f.checkpoints.has(q.itemLineageId);
    case "ADD":
      return f.ideaDomains.some((d) => q.domainIds.includes(d));
    case "REVIEWS":
      return f.reviews >= q.count;
    case "IDEA":
      return f.ideas >= 1;
    case "MOVE":
      return f.moveMinutes.some((m) => m >= q.minutes);
    case "ANY":
      return f.fullTasks - (q.not ? (f.fullTemplates ?? []).filter((id) => q.not!.includes(id)).length : 0) >= q.count;
  }
}

/** The K factor of a TASK receipt (1 = a full completion). */
function kOf(receipt: unknown): number {
  const f = (receipt as Receipt | null)?.factors?.find((x) => x.key === "K");
  return typeof f?.value === "number" ? f.value : Number.NaN;
}

/** The B factor of a paying receipt (5, 10, 20, 35), or NaN. */
function bOf(receipt: unknown): number {
  const f = (receipt as Receipt | null)?.factors?.find((x) => x.key === "B");
  return typeof f?.value === "number" ? f.value : Number.NaN;
}

const minutesOfReceipt = (receipt: unknown): number => {
  const m = Number((receipt as Receipt | null)?.minutes);
  return Number.isFinite(m) ? m : Number.NaN;
};

/**
 * BODY's effort minutes over a week's rows (life-weeks' rule): Σ receipt minutes ×
 * effortWeightOfB(B) over live EXERCISE TASK rows and live WORKOUT rows. A row some
 * 'undo:<id>' reverses is not live, nor is the reversal itself. Proof of work (blueprint
 * P23, D20; forward only): an EXERCISE TASK row priced from PROOF_LAUNCH_DAY counts its
 * minutes only when they were reported (proof.ts exerciseMinutesCount); older rows as before.
 */
export function weekEffortOf(rows: readonly { id: string; source: string; dedupeKey: string | null; receipt: unknown; category: string | null }[]): number {
  const undone = new Set(rows.filter((r) => isUndoKey(r.dedupeKey)).map((r) => (r.dedupeKey as string).slice(5)));
  let effort = 0;
  for (const r of rows) {
    if (undone.has(r.id) || isUndoKey(r.dedupeKey)) continue;
    if (r.source === "TASK" && r.category !== "EXERCISE") continue;
    if (r.source !== "TASK" && r.source !== "WORKOUT") continue;
    if (r.source === "TASK" && !exerciseMinutesCount(r.receipt as Receipt | null)) continue;
    // A session that topped up a tick counts only the minutes that tick did not.
    const counted = r.source === "WORKOUT" ? paidCountedEffortOf(r.receipt) : null;
    const minutes = minutesOfReceipt(r.receipt);
    if (counted != null) effort += counted;
    else if (Number.isFinite(minutes) && minutes > 0) effort += minutes * effortWeightOfB(bOf(r.receipt));
  }
  return Math.round(effort);
}

/** A practice of the main goal: an older goal's always is, and a step of the year's when it is that goal's. */
const mainWork = (key: string | null | undefined, mainYear: string | null): boolean => goalWorkOf(key)?.practice === true && (yearTaskOf(key) === null || yearTaskOf(key)?.goalId === mainYear);
/** The year's main goal under way, by id. None when there is none or it can't be read. */
const mainYearOf = (userId: string, day: DayKey): Promise<string | null> =>
  prisma.yearGoal.findFirst({ where: { userId, slot: 0, state: "LIVE", fromDay: { lte: day }, toDay: { gte: day } }, select: { id: true } }).then((g) => g?.id ?? null, () => null);

/**
 * The personal Board's rows for `day` as quest candidates, each priced at rawBefore 0
 * (planCompletion with no momentum: priceTask(projected, rawBefore 0).raw). Yesterday's rows
 * are not candidates; a template keeps its first row. A row carrying a work board id is dropped, and
 * so is a side quest's (blueprint P31, D35: it asks nothing of the day, so it is never Today's quest).
 */
export function questCandidatesOf(rows: readonly BoardRow[], ledger: DayLedger, day: DayKey, mainYear: string | null = null): QuestCandidate[] {
  const out: QuestCandidate[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.day !== day || (r.lane !== "must" && r.lane !== "today" && r.lane !== "anytime")) continue;
    const t = r.template;
    const boardId = (t as { boardId?: string | null }).boardId ?? null;
    if (boardId != null || r.side || seen.has(t.id)) continue;
    seen.add(t.id);
    let raw = 0;
    try {
      raw = planCompletion({ template: t, day, today: day, slot: r.slot, ledger: { ...ledger, rawBefore: 0 }, streakDays: r.streakDays }).receipt.raw;
    } catch {
      raw = Number(r.projection?.raw) || 0;
    }
    out.push({
      templateId: t.id,
      title: t.title,
      track: t.track,
      kind: t.kind,
      category: t.category,
      intrinsic: t.intrinsic,
      autoMetric: t.autoMetric,
      inbox: t.inbox,
      lane: r.lane,
      open: r.state === "open",
      dueKind: t.dueKind,
      dueDay: t.dueDay,
      recurring: t.recurrence != null,
      raw,
      ...(mainWork(t.captureKey, mainYear) ? { goalPractice: true as const } : {}),
    });
  }
  return out;
}

const personalOpen = (c: QuestCandidate): boolean => c.boardId == null && c.open;
const bySeat = (a: { seat: number; ord: number }, b: { seat: number; ord: number }): number => a.seat - b.seat || a.ord - b.ord;

const GOAL_WHY = "Today's practice for your main goal";

/**
 * Every PLAN option: the main goal's practice first (it is on no roadmap, so its roadmapId is empty; an exercise one is
 * left to BODY, which it fills better than "Move 20 min" would), then §A.1's order: practices, steps, checkpoints, ADD,
 * reviews (≥ 1 due), then one idea.
 */
function planOptions(src: QuestSources): Quest[] {
  const out: Quest[] = [];
  const open = new Map(src.candidates.filter(personalOpen).map((c) => [c.templateId, c]));
  for (const c of open.values()) {
    if (!c.goalPractice || c.lane === "anytime" || c.category === "EXERCISE") continue;
    out.push({ slot: "PLAN", kind: "TEMPLATE", role: "PRACTICE", templateId: c.templateId, roadmapId: "", title: c.title, why: GOAL_WHY });
  }
  for (const role of ["PRACTICE", "STEP"] as const) {
    for (const p of src.plan.practices.filter((x) => x.role === role).sort((a, b) => bySeat(a, b) || a.templateId.localeCompare(b.templateId))) {
      const c = open.get(p.templateId);
      // A practice must be expected today (a met TARGET waits in Anytime); a step is open on any lane.
      if (!c || (role === "PRACTICE" && c.lane === "anytime")) continue;
      out.push(
        role === "PRACTICE"
          ? { slot: "PLAN", kind: "TEMPLATE", role, templateId: c.templateId, roadmapId: p.roadmapId, title: `Plan practice · ${c.title}`, why: "Today's practice on your roadmap" }
          : { slot: "PLAN", kind: "TEMPLATE", role, templateId: c.templateId, roadmapId: p.roadmapId, title: `Plan step · ${c.title}`, why: "The next step on your roadmap" }
      );
    }
  }
  for (const k of [...src.plan.checkpoints].filter((x) => x.open).sort(bySeat)) {
    out.push({ slot: "PLAN", kind: "CHECKPOINT", itemLineageId: k.itemLineageId, roadmapId: k.roadmapId, label: k.label, title: `Take the checkpoint · ${k.label}`, why: "Due this week on your roadmap" });
  }
  for (const a of [...src.plan.adds].filter((x) => x.open).sort(bySeat)) {
    out.push({ slot: "PLAN", kind: "ADD", domainIds: [...a.domainIds], domainLabel: a.domainLabel, title: `Add 1 card to ${a.domainLabel}`, why: "On your roadmap this week" });
  }
  if (src.reviewsDue >= 1) {
    const count = Math.min(QUEST.REVIEWS_MAX, Math.floor(src.reviewsDue));
    out.push({ slot: "PLAN", kind: "REVIEWS", count, title: `Review ${plural(count, "card")}`, why: `${plural(Math.floor(src.reviewsDue), "card")} due` });
  }
  out.push({ slot: "PLAN", kind: "IDEA", title: "Capture one idea", why: "Nothing else is planned today" });
  const seen = new Set<string>();
  return out.filter((q) => (seen.has(questIdentity(q)) ? false : (seen.add(questIdentity(q)), true)));
}

/** The words a calibrated size adds to its quest's why (blueprint P32), only when it is not the standard one. */
const SIZED_NOTE = " · sized from last week's audit";
const SMALL_WHY = "Small to begin with.";

/**
 * Every BODY option: a due EXERCISE template (not #play; the main goal's practice first), then Move 20 (or 10 once the week's 150 is met). A calibrated
 * week (P32) moves 10, 20 or 30 instead, never over 10 once the 150 is met.
 */
function bodyOptions(src: QuestSources): Quest[] {
  const out: Quest[] = [];
  for (const c of [...src.candidates].sort((a, b) => Number(!!b.goalPractice) - Number(!!a.goalPractice))) {
    if (!personalOpen(c) || c.lane === "anytime" || c.category !== "EXERCISE" || c.intrinsic) continue;
    out.push({ slot: "BODY", kind: "TEMPLATE", templateId: c.templateId, title: c.title, why: c.goalPractice ? GOAL_WHY : "Your exercise today" });
  }
  if (src.small) {
    out.push({ slot: "BODY", kind: "MOVE", minutes: QUEST.SMALL.MOVE, title: `Move ${QUEST.SMALL.MOVE} min`, why: SMALL_WHY });
    return out;
  }
  const minutes = bodyMoveMinutes(src.weekEffortMinutes, src.sizes?.move);
  const sized = src.sizes != null && minutes !== bodyMoveMinutes(src.weekEffortMinutes) ? SIZED_NOTE : "";
  out.push({ slot: "BODY", kind: "MOVE", minutes, title: `Move ${minutes} min`, why: `${Math.round(src.weekEffortMinutes)} of 150 effort min this week${sized}` });
  return out;
}

/** Every TASK option: the due candidates best first (rankTaskQuests), then 'Finish any 2 tasks' (2 or 3 in a calibrated week, P32). */
function taskOptions(src: QuestSources, tie: (templateId: string) => number): Quest[] {
  const cands = src.candidates
    .filter(
      (c) =>
        personalOpen(c) &&
        (c.kind === "TASK" || c.kind === "HABIT") &&
        c.lane !== "anytime" &&
        !c.inbox &&
        !c.intrinsic &&
        !completesItself(c.autoMetric) &&
        c.category !== "EXERCISE" &&
        (c.recurring || (c.dueDay != null && c.dueDay <= src.day))
    )
    .map((c) => ({
      ...c,
      compulsory: c.lane === "must",
      deadlineDue: c.dueKind === "DEADLINE" && c.dueDay != null && c.dueDay <= src.day,
      tie: tie(c.templateId),
    }));
  const out: Quest[] = rankTaskQuests(cands).map(
    (c): Quest => ({
      slot: "TASK",
      kind: "TEMPLATE",
      templateId: c.templateId,
      track: c.track,
      raw: roundTo(c.raw, 1),
      score: roundTo(taskQuestScore(c.raw, c), 2),
      title: c.title,
      why: c.compulsory ? "Your biggest must today" : "Your biggest due task",
    })
  );
  const any = src.small ? QUEST.SMALL.ANY : (src.sizes?.any ?? QUEST.ANY_TASKS);
  out.push({ slot: "TASK", kind: "ANY", count: any, title: `Finish any ${plural(any, "task")}`, why: src.small ? SMALL_WHY : `Nothing big is due today${any !== QUEST.ANY_TASKS ? SIZED_NOTE : ""}` });
  return out;
}

function optionsOf(slot: QuestSlot, src: QuestSources, tie: (templateId: string) => number): Quest[] {
  return slot === "PLAN" ? planOptions(src) : slot === "BODY" ? bodyOptions(src) : taskOptions(src, tie);
}

/** Today's three (§A.1): PLAN, then BODY, then TASK, so no template fills two slots. */
export function pickQuests(src: QuestSources, tie: (templateId: string) => number): Quest[] {
  const taken = new Set<string>();
  const out: Quest[] = [];
  for (const slot of QUEST_PICK_ORDER) {
    const q = optionsOf(slot, src, tie).find((x) => !(x.kind === "TEMPLATE" && taken.has(x.templateId)));
    if (!q) continue;
    out.push(q);
    if (q.kind === "TEMPLATE") taken.add(q.templateId);
  }
  return out;
}

/** A swap's replacement: the slot's next option in the same order, skipping every quest shown today and the other slots' templates. */
export function nextQuestFor(slot: QuestSlot, src: QuestSources, tie: (templateId: string) => number, shown: ReadonlySet<string>, taken: ReadonlySet<string>): Quest | null {
  return optionsOf(slot, src, tie).find((q) => !shown.has(questIdentity(q)) && !(q.kind === "TEMPLATE" && taken.has(q.templateId))) ?? null;
}

/** Its task is on the personal Board of the day and open, whatever lane it is in. */
const isOpen = (src: QuestSources, templateId: string): boolean => src.candidates.some((c) => c.templateId === templateId && personalOpen(c));

/**
 * An open lock that nothing done today can close any more. A task lock when its task left the day: put away (a goal's
 * practice once its step is marked or the goal changed), skipped, put off, moved. A checkpoint or 'Add 1 card' the roadmap no
 * longer asks. 'Review n cards' with fewer than that left. A card, minutes and 'any n tasks' can always be done.
 */
export function lockStuck(q: Quest, src: QuestSources, f: DayFacts): boolean {
  if (questDone(q, f)) return false;
  switch (q.kind) {
    case "TEMPLATE":
      return !isOpen(src, q.templateId);
    case "CHECKPOINT":
      return !src.plan.checkpoints.some((k) => k.itemLineageId === q.itemLineageId && k.open);
    case "ADD":
      return !src.plan.adds.some((a) => a.open && a.domainIds.some((d) => q.domainIds.includes(d)));
    case "REVIEWS":
      return !src.dueUnread && f.reviews + src.reviewsDue < q.count;
    case "IDEA":
    case "MOVE":
    case "ANY":
      return false;
  }
}

/** Part of what it asks is done today: a change now would throw that away. */
const begun = (q: Quest, f: DayFacts): boolean => (q.kind === "REVIEWS" ? f.reviews > 0 : q.kind === "ANY" ? f.fullTasks > 0 : q.kind === "MOVE" ? f.moveMinutes.some((m) => m > 0) : false);

/**
 * What takes an open lock's place, or null when it stays. `first`: what it was about before the app changed it; its task
 * back on the board takes the lock back while nothing is done for the new one yet; done after all, always. A stuck one gives way to the slot's next option, one not
 * shown today when there is one; the cards there were are enough for 'Review n cards'.
 */
export function lockInstead(q: Quest, first: Quest | null, src: QuestSources, f: DayFacts, tie: (templateId: string) => number, shown: ReadonlySet<string>, taken: ReadonlySet<string>): Quest | null {
  if (questDone(q, f)) return null;
  if (first?.kind === "TEMPLATE" && questIdentity(first) !== questIdentity(q) && !taken.has(first.templateId) && (questDone(first, f) || (!begun(q, f) && isOpen(src, first.templateId)))) return first;
  if (!lockStuck(q, src, f)) return null;
  const left = f.reviews + src.reviewsDue;
  if (q.kind === "REVIEWS" && left > 0) return { ...q, count: left, title: `Review ${plural(left, "card")}` };
  return nextQuestFor(q.slot, src, tie, shown, taken) ?? nextQuestFor(q.slot, src, tie, new Set([questIdentity(q)]), taken);
}

// ── The ledger fold ───────────────────────────────────────────────────────

/** The rows the run, the chest and the tree fold over (all dated on or after the launch day). */
export interface MomentumLedger {
  launch: DayKey;
  units: Map<DayKey, number>;
  /** CHEST rows, oldest first. */
  chests: LedgerRow[];
  /** PERK and RESPEC rows. */
  perkRows: LedgerRow[];
  /** MILESTONE and CHECKPOINT rows (their keys say what is paid). */
  paid: LedgerRow[];
  /** Sundays of kept BODY weeks (WEEK rows with qty > 0). */
  bodyKept: Set<DayKey>;
  /** MP_MINT rows of LIFE_CHEST, LIFE_MILESTONE and LIFE_CHECKPOINT. */
  mints: LedgerRow[];
  /**
   * Blueprint P21 (D19, one Rest Token bank): the FREEZE_USE days (settlement's step 3 or 'Use a freeze': each is
   * that day's one token) and the valid rest, sick and vacation days (held with no token). Absent: none, as before
   * Duty writes any.
   */
  spent?: ReadonlySet<DayKey>;
  rest?: ReadonlySet<DayKey>;
  /** The days set aside as ill or away: they are in `rest` too, so the run holds and no rest day is spent on them. */
  away?: ReadonlySet<DayKey>;
  /** The days a run or a lift counts for (movesDay). They are days done (daysInputOf) whether they were paid or not: one Health Connect brought in has no row. */
  moved?: ReadonlySet<DayKey>;
  /** COLLECT rows (what was won, picked, set and taken) and BOOST rows. Absent: not read. */
  collect?: LedgerRow[];
  boosts?: LedgerRow[];
}

const byDayThenTime = (a: LedgerRow, b: LedgerRow): number => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));

/** The perks owned at `at`: the PERK rows after the latest RESPEC (momentum.ts ownedPerksOf). */
export function perksAt(perkRows: readonly LedgerRow[], at: Date): Set<PerkCode> {
  return ownedPerksOf(
    perkRows.map((r) => ({ source: r.source, detail: r.detail, occurredAt: r.occurredAt })),
    at
  );
}

/**
 * The run through `through` (§A.3): foldMomentum with the chest freezes, Recovery, Spare flame and Steady hand as owned on
 * each day. Blueprint P21: through rest-tokens.ts, the one Rest Token bank, so the FREEZE_USE rows and rest days count
 * exactly as settlement counts them (without either it is the same fold as before).
 */
export function runOf(L: MomentumLedger, through: DayKey): MomentumFold {
  return restTokenFold(restTokenInputsOf({ launch: L.launch, through, units: L.units, chests: L.chests, perkRows: L.perkRows, bodyKept: L.bodyKept, spent: L.spent, rest: L.rest }), through);
}

function chestReceiptsOf(L: Pick<MomentumLedger, "chests">): { row: LedgerRow; r: ChestReceipt }[] {
  return [...L.chests].sort(byDayThenTime).flatMap((row) => (isChestReceipt(row.receipt) ? [{ row, r: row.receipt }] : []));
}

/** Everything found and won so far. */
export const wonIn = (L: Pick<MomentumLedger, "chests" | "collect">): Won => wonOf(chestReceiptsOf(L).map(({ row, r }) => ({ day: row.day, receipt: r })), L.collect ?? []);

/** What was done, by topic. `facts` null: it could not be read, and a chest then still holds something. */
export interface Counted {
  facts: CollectFacts | null;
  tally: Tally;
}
/** With the user's own topics in it. Undefined in, undefined out: nobody counts here. */
export const countedOf = (facts: CollectFacts | null | undefined, won: Won, today: DayKey): Counted | undefined =>
  facts === undefined ? undefined : { facts, tally: facts ? tallyOf(facts, today, won.topics) : NO_TALLY };
/** What the chest of `day` holds to keep, ready to draw; `L` with that chest in it. */
const showIn = (L: MomentumLedger, day: DayKey, receipt: ChestReceipt, c: Counted, today: DayKey): ChestShow => chestShow(day, receipt, wonIn(L), c.facts, c.facts ? c.tally : null, today);

/** Chests opened since the last RARE (sinceRareOf over the stored receipts). */
export function sinceRareIn(L: MomentumLedger): number {
  return sinceRareOf(chestReceiptsOf(L).map((x) => ({ tier: x.r.tier, summit: !!x.r.summit, gift: x.r.gift })));
}

/** The days with something done: a deed in the ledger, or a session that counts for its day. */
export function doneDaysOf(L: Pick<MomentumLedger, "launch" | "units" | "moved">, today: DayKey): Set<DayKey> {
  const active = new Set<DayKey>();
  for (const [d, n] of L.units) if (n > 0 && d >= L.launch && d <= today) active.add(d);
  for (const d of L.moved ?? []) if (d >= L.launch && d <= today) active.add(d);
  return active;
}

/** What days.ts reads, from the ledger and its own fold through `today`. */
export function daysInputOf(L: MomentumLedger, today: DayKey, fold: MomentumFold): DaysInput {
  const away = L.away ?? new Set<DayKey>();
  const active = doneDaysOf(L, today);
  return { today, active, held: new Set([...fold.heldDays, ...fold.coveredDays]), away, declared: new Set(fold.restDays.filter((d) => !away.has(d))) };
}

/** `day`'s chest is not rolled: no chest was ever opened, or none was opened yet in the week after a gold one. */
export function chestGiftOf(L: MomentumLedger, day: DayKey, fold: MomentumFold): ChestGift["gift"] {
  if (L.chests.length === 0) return "first";
  const monday = weekStartKeyOf(day);
  if (chestReceiptsOf(L).some((x) => !x.r.summit && weekStartKeyOf(x.row.day) === monday)) return null;
  return lastWeekGold(daysInputOf(L, day, fold)) ? "gold" : null;
}

/** Σ MP of a reason's paying mints dated [from, to]. */
function mintSum(L: MomentumLedger, reason: MomentumMpReason, from: DayKey, to: DayKey): number {
  let s = 0;
  for (const m of L.mints) if (mintReasonOf(m) === reason && (m.qty ?? 0) > 0 && m.day >= from && m.day <= to) s += m.qty ?? 0;
  return round2(s);
}

/** A reason's paying mints dated [from, to]. */
function mintPaying(L: MomentumLedger, reason: MomentumMpReason, from: DayKey, to: DayKey): number {
  return L.mints.filter((m) => mintReasonOf(m) === reason && (m.qty ?? 0) > 0 && m.day >= from && m.day <= to).length;
}

/** The row an ActivityInput becomes, for the fold within one run (after its commit). */
function rowOfInput(e: ActivityInput, now: Date): LedgerRow {
  const occurredAt = e.occurredAt ?? now;
  return {
    id: `local:${e.dedupeKey ?? occurredAt.getTime()}`,
    day: e.day ?? todayKey(occurredAt),
    occurredAt,
    source: e.source,
    sink: e.sink ?? "NONE",
    track: e.track ?? null,
    templateId: e.templateId ?? null,
    sourceId: e.sourceId ?? null,
    xp: e.xp ?? 0,
    rawXp: e.rawXp ?? null,
    qty: e.qty ?? null,
    countsForStreak: !!e.countsForStreak,
    receipt: e.receipt ?? null,
    detail: e.detail ?? null,
    dedupeKey: e.dedupeKey ?? null,
  };
}

/** Adds a committed write's rows to the ledger, so the next plan of the same run sees them. */
function absorb(L: MomentumLedger, userId: string, w: MomentumWrite, now: Date): void {
  for (const e of w.events) {
    const row = rowOfInput(e, now);
    if (e.source === "CHEST") L.chests.push(row);
    else if (e.source === "PERK" || e.source === "RESPEC") L.perkRows.push(row);
    else if (e.source === "MILESTONE" || e.source === "CHECKPOINT") {
      L.paid.push(row);
      if (e.countsForStreak) L.units.set(row.day, (L.units.get(row.day) ?? 0) + 1);
    } else if (e.source === "COLLECT") (L.collect ??= []).push(row);
    else if (e.source === "BOOST") (L.boosts ??= []).push(row);
  }
  for (const m of w.mints) L.mints.push(rowOfInput(lifeMintData(userId, m).event, now));
}

/** The one pool: a point a level. A level an undo took back leaves the perks owned; the next choice then waits. */
export function pointsOf(owned: ReadonlySet<string>, level: number): PointsView {
  const spent = BRANCHES.reduce((n, b) => n + spentIn(b, owned), 0);
  return { total: level, spent, left: Math.max(0, level - spent) };
}

/** They do something only with an active roadmap. */
const ROADMAP_PERKS: ReadonlySet<PerkCode> = new Set<PerkCode>(["P_SURVEY", "P_RATIONS", "P_CAMP"]);
/** They pay on a logged walk or session. Only a walk has a best that pays, so Pacer needs one. */
const SESSION_PERKS: ReadonlySet<PerkCode> = new Set<PerkCode>(["V_STRIDE", "V_BREATH", "V_SPARK", "V_ENDURE", "V_PEAK"]);

/** What the user has that a perk needs. What could not be read is not there: an offer never guesses. */
export interface PerkNeeds {
  /** A roadmap is active. */
  roadmap: boolean;
  /** A walk was logged, ever; a walk or any other session was. */
  walked: boolean;
  trained: boolean;
  /** Shelves with something done for them and an object still to come (collection.ts wishTopics): Scout picks among them. */
  shelves: number;
}
export const NO_NEEDS: PerkNeeds = { roadmap: false, walked: false, trained: false, shelves: 0 };
const worksFor = (code: PerkCode, has: PerkNeeds): boolean => (ROADMAP_PERKS.has(code) ? has.roadmap : code === "V_PACER" ? has.walked : SESSION_PERKS.has(code) ? has.trained : code === "P_SCOUT" ? has.shelves >= 2 : true);

/** The cheapest perk of each branch that can be taken now, in PERKS' order. One that would do nothing for this user is not offered: the Life perks page still has it. */
export function perkOfferOf(owned: ReadonlySet<string>, level: number, has: PerkNeeds): PerkOffer[] {
  if (pointsOf(owned, level).left === 0) return [];
  const earned = Object.fromEntries(BRANCHES.map((b) => [b, level - BRANCHES.reduce((n, x) => n + (x === b ? 0 : spentIn(x, owned)), 0)])) as Record<Branch, number>;
  return BRANCHES.flatMap((b) => PERKS.filter((p) => p.branch === b && worksFor(p.code, has) && learnCheck(p.code, owned, earned).ok).sort((x, y) => x.cost - y.cost).slice(0, 1)).map((p) => ({ code: p.code, name: p.name, effect: p.effect, cost: p.cost,
  }));
}

/** Each branch's points out of the one pool (`level`), and its own XP by week for the record. */
export function branchPointsOf(rows: readonly BranchXpRow[], today: DayKey, owned: ReadonlySet<string>, level: number): Record<Branch, BranchPoints> {
  const weeks: Record<Branch, Map<DayKey, number>> = { DISCIPLINE: new Map(), PATHFINDER: new Map(), VITALITY: new Map() };
  for (const r of rows) {
    // An UNDO counts for the branch of the row it undoes: a task's (it carries the template) or a walk's.
    const source = r.source === "UNDO" ? (r.templateId ? "TASK" : "WORKOUT") : r.source;
    const branch = branchOfRow({ source, category: r.category, roadmapTemplate: r.roadmapTemplate });
    if (!branch || !Number.isFinite(r.xp)) continue;
    const monday = weekStartKeyOf(r.day);
    weeks[branch].set(monday, (weeks[branch].get(monday) ?? 0) + r.xp);
  }
  const thisWeek = weekStartKeyOf(today);
  const pool = pointsOf(owned, level);
  const out = {} as Record<Branch, BranchPoints>;
  for (const b of BRANCHES) {
    const countedXp = roundTo(countedBranchXp(b, weeks[b].values()), 1);
    const spent = spentIn(b, owned);
    const cap = MOMENTUM.LSP_WEEK_XP_CAP[b];
    out[b] = {
      earned: Math.max(0, pool.total - (pool.spent - spent)),
      spent,
      available: pool.left,
      countedXp,
      nextAt: lspThreshold(b, lspOf(b, countedXp) + 1),
      weekCounted: roundTo(Math.min(cap, Math.max(0, weeks[b].get(thisWeek) ?? 0)), 1),
      weekCap: cap,
    };
  }
  return out;
}

const earnedOf = (points: Record<Branch, BranchPoints>): Record<Branch, number> => ({
  DISCIPLINE: points.DISCIPLINE.earned,
  PATHFINDER: points.PATHFINDER.earned,
  VITALITY: points.VITALITY.earned,
});

/** One perk's state on the Life tab: owned, learnable, or locked with its reason in words. */
export function perkViewOf(perk: Perk, owned: ReadonlySet<string>, earned: Readonly<Record<Branch, number>>): PerkView {
  const chk = learnCheck(perk.code, owned, earned);
  if (chk.ok) return { perk, state: "learnable", reason: null, need: 0 };
  if (chk.reason === "OWNED") return { perk, state: "owned", reason: null, need: 0 };
  if (chk.reason === "TIER") {
    const spent = spentIn(perk.branch, owned);
    return { perk, state: "locked", reason: `Spend ${chk.need}${spent > 0 ? " more" : ""} in ${BRANCH_NAME[perk.branch]} first`, need: chk.need };
  }
  return { perk, state: "locked", reason: `${chk.need} more ${chk.need === 1 ? "point" : "points"}`, need: chk.need };
}

/** Milestones to pay now (§A.8): one per lineage, reached on or after launch, started on or before the reach, never held at start, not paid. */
export function milestonesToPay(facts: readonly MilestoneFact[], paidKeys: ReadonlySet<string>, launch: DayKey, today: DayKey): MilestoneFact[] {
  const byLineage = new Map<string, MilestoneFact>();
  for (const m of facts) {
    if (m.held || m.startedDay == null || m.startedDay > m.reachedDay || m.reachedDay < launch || m.reachedDay > today) continue;
    if (paidKeys.has(milestoneRowKey(m.lineageId))) continue;
    const cur = byLineage.get(m.lineageId);
    if (!cur || m.reachedDay < cur.reachedDay) byLineage.set(m.lineageId, m);
  }
  return [...byLineage.values()].sort((a, b) => (a.reachedDay < b.reachedDay ? -1 : a.reachedDay > b.reachedDay ? 1 : a.lineageId.localeCompare(b.lineageId)));
}

/** Checkpoints to pay now (§A.8): the item's first log, on or after launch, of a milestone started by then, not paid. */
export function checkpointsToPay(facts: readonly CheckpointFact[], paidKeys: ReadonlySet<string>, launch: DayKey, today: DayKey): CheckpointFact[] {
  return facts
    .filter((c) => c.firstLogDay >= launch && c.firstLogDay <= today && c.startedDay != null && c.startedDay <= c.firstLogDay && !paidKeys.has(checkpointRowKey(c.itemLineageId)))
    .sort((a, b) => (a.firstLogDay < b.firstLogDay ? -1 : a.firstLogDay > b.firstLogDay ? 1 : a.itemLineageId.localeCompare(b.itemLineageId)));
}

// ── Plans: the rows a write is made of ────────────────────────────────────

function chestDetail(r: ChestReceipt): string {
  const what = r.tier === "RARE" ? `RARE · ${r.item ?? ""}` : r.tier;
  const parts = [what];
  if (r.xp > 0) parts.push(`+${r.xp} XP`);
  if (r.mp > 0) parts.push(`+${r.mp} MP`);
  if (r.freeze) parts.push("+1 rest day");
  if (r.cosmetic) parts.push(cosmeticById(r.cosmetic)?.name ?? r.cosmetic);
  if (r.find) parts.push(`Find: ${r.find.k}`);
  if (r.choice) parts.push("Find: one of two");
  if (r.auto) parts.push("auto");
  return parts.join(" · ");
}

interface ChestPlanInput {
  userId: string;
  /** The chest's life day: its rows are dated it. */
  day: DayKey;
  now: Date;
  L: MomentumLedger;
  /** The quests in force that day (a daily chest), for its track and Fair winds. */
  inForce: readonly Quest[];
  auto: boolean;
  roll: (key: string) => number;
  /** A Summit chest (§A.8): u1 forced RARE, keyed by the milestone. */
  summit?: { lineageId: string; track: Track } | null;
  /** What was done, for the find. Absent: no find. */
  counted?: Counted;
}

/**
 * What a daily chest holds to keep, by what its own day was (finds.ts). `two`: it holds two, and the user takes one.
 * `scout`: the shelf that was picked for it comes first. Empty when nothing is left to find: the chest then holds its amount alone.
 */
function findsOf(p: ChestPlanInput, c: Counted, two: boolean, scout: boolean): Pick<ChestReceipt, "u3" | "u4" | "u5" | "find" | "choice"> {
  const s = findState(p.day, wonIn(p.L), (p.L.boosts ?? []).flatMap((b) => b.dedupeKey ?? []), c.tally, c.facts, scout);
  const u3 = p.roll(chestKey(p.userId, p.day, 3));
  const u4 = p.roll(chestKey(p.userId, p.day, 4));
  const find = drawFind(s, u3, u4);
  if (!find) return {};
  if (!two) return { u3, u4, find };
  const u5 = p.roll(chestKey(p.userId, p.day, 5));
  const other = drawOther(s, find, u5);
  return other ? { u3, u4, u5, choice: [find, other] } : { u3, u4, u5, find };
}

/**
 * A chest's rows: the CHEST row and, when the drop has MP, its LIFE_CHEST mint trimmed to the chest pool, guarded on that
 * pool. A gift (chestGiftOf) is not rolled, and is guarded on the count of chests too, so two at once give one; so is a find,
 * or two devices could draw the same object.
 */
export function planChest(p: ChestPlanInput): { write: MomentumWrite; receipt: ChestReceipt; track: Track } {
  const at = new Date(Math.min(p.now.getTime(), lastInstantOf(p.day).getTime()));
  const mods = lifeModsOf(perksAt(p.L.perkRows, at));
  const run = runOf(p.L, p.day);
  const owned = ownedCosmeticIndexes(chestReceiptsOf(p.L).map((x) => x.r.cosmetic));
  const sinceRare = sinceRareIn(p.L);
  const summit = p.summit ?? null;
  const gift = summit ? null : chestGiftOf(p.L, p.day, run);
  const u1 = summit || gift ? SUMMIT_CHEST_U1 : p.roll(chestKey(p.userId, p.day, 1));
  const u2 = gift === "first" ? 0 : summit ? p.roll(summitChestRollKey(p.userId, summit.lineageId)) : p.roll(chestKey(p.userId, p.day, 2));
  const drop: ChestDrop =
    gift === "first"
      ? { tier: "RARE", item: "COSMETIC", xp: FIRST_CHEST.xp, mp: FIRST_CHEST.mp, freeze: false, cosmetic: cosmeticById(FIRST_CHEST.flame)?.index ?? null, pity: false }
      : chestDrop(u1, u2, {
          // A Summit chest or a gift is RARE by its u1, never by pity, and neither counts nor resets the pity count.
          sinceRare: summit || gift ? 0 : sinceRare,
          freezeBankFull: run.bank >= mods.freezeMax,
          owned,
          rareBonus: !summit ? mods.windsRareBonus : 0,
          pityAfter: mods.pityAfter,
        });
  const monday = weekStartKeyOf(p.day);
  const sunday = addDays(monday, 6);
  const used = mintSum(p.L, "LIFE_CHEST", monday, sunday);
  const pay = chestPayout(drop, used, MOMENTUM.CHEST_POOL_CAP);
  const track = summit ? summit.track : chestTrackOf(p.inForce.find((q) => q.slot === "TASK"));
  // Two in a rare one, and with Warm-up in any one of a day moved before it was opened. The first chest has its own.
  const two = gift !== "first" && (drop.tier === "RARE" || (mods.moveTwo && p.counted?.tally.moved.has(p.day) === true));
  const found = summit || !p.counted ? {} : findsOf(p, p.counted, two, mods.shelfWish);
  const receipt: ChestReceipt = {
    v: "chest-1",
    u1,
    u2,
    tier: drop.tier,
    item: drop.item,
    xp: roundTo(pay.xp, 2),
    mp: round2(pay.mp),
    freeze: drop.freeze,
    cosmetic: cosmeticAt(drop.cosmetic)?.id ?? null,
    pity: drop.pity,
    sinceRare: summit ? 0 : sinceRare,
    ...(pay.overflowMp > 0 ? { overflowMp: round2(pay.overflowMp) } : {}),
    ...(p.auto ? { auto: true } : {}),
    ...(summit ? { summit: true } : {}),
    ...(gift ? { gift } : {}),
    ...found,
  };
  const key = summit ? summitChestRowKey(summit.lineageId) : chestRowKey(p.day);
  const event: ActivityInput = {
    source: "CHEST",
    sink: receipt.xp > 0 ? "TRACK" : "NONE",
    track,
    day: p.day,
    occurredAt: p.now,
    xp: receipt.xp,
    rawXp: null,
    qty: null,
    countsForStreak: false,
    receipt: asReceipt(receipt),
    detail: chestDetail(receipt),
    dedupeKey: key,
  };
  const mints: LifeMint[] =
    drop.mp > 0
      ? [
          {
            reason: "LIFE_CHEST",
            delta: receipt.mp,
            why: pay.overflowMp > 0 ? `chest pool full · ${round2(pay.overflowMp)} MP paid as ${roundTo(pay.overflowMp * MOMENTUM.CHEST_MP_OVERFLOW_XP, 2)} XP` : null,
            dedupeKey: summit ? summitChestMintKey(summit.lineageId) : chestMintKey(p.day),
            day: p.day,
            track,
            now: p.now,
          },
        ]
      : [];
  const guards: MomentumGuard[] = [{ kind: "mintSum", reason: "LIFE_CHEST", from: monday, to: sunday, sum: used }];
  if (gift || found.find || found.choice) guards.push(chestGuard(p.L));
  if (found.find || found.choice) guards.push(collectGuard(p.L));
  return {
    write: { lock: true, guards, events: [event], mints },
    receipt,
    track,
  };
}

/** A roadmap mint within its rolling window (§A.8): 50 / 12 MP while fewer than 2 paid in (day − 30, day], else a 0 decision row. */
function windowMint(L: MomentumLedger, reason: "LIFE_MILESTONE" | "LIFE_CHECKPOINT", day: DayKey, key: string, track: Track, now: Date, own?: number): { mint: LifeMint; guard: MomentumGuard; paid: number } {
  const rule = ROADMAP_MP_WINDOWS[reason];
  const from = addDays(day, -(rule.windowDays - 1));
  const paying = mintPaying(L, reason, from, day);
  const pays = own !== undefined || paying < rule.maxPaying;
  const what = reason === "LIFE_MILESTONE" ? "milestones" : "checkpoints";
  return {
    mint: { reason, delta: pays ? (own ?? rule.mp) : 0, why: pays ? null : `${paying} ${what} paid in the last ${rule.windowDays} days`, dedupeKey: key, day, track, now },
    guard: { kind: "mintPaying", reason, from, to: day, paying },
    paid: pays ? (own ?? rule.mp) : 0,
  };
}

/** A milestone's rows: the MILESTONE row (outside the knee), its LIFE_MILESTONE mint and, with Summit chest, a rare chest. */
export function planMilestone(userId: string, m: MilestoneFact, L: MomentumLedger, now: Date, roll: (key: string) => number): MomentumWrite {
  const at = new Date(Math.min(now.getTime(), lastInstantOf(m.reachedDay).getTime()));
  const mods = lifeModsOf(perksAt(L.perkRows, at));
  const event: ActivityInput = {
    source: "MILESTONE",
    sink: "TRACK",
    track: m.track,
    day: m.reachedDay,
    occurredAt: now,
    sourceId: m.roadmapId,
    xp: m.pay?.xp ?? mods.milestoneXp,
    rawXp: null,
    // A goal's last one is paid as it is passed, a deed of its day; a roadmap's is written later, by settlement.
    countsForStreak: m.lineageId.startsWith(GOAL_LINEAGE),
    detail: m.title,
    dedupeKey: milestoneRowKey(m.lineageId),
  };
  const mp = windowMint(L, "LIFE_MILESTONE", m.reachedDay, milestoneMintKey(m.lineageId), m.track, now, m.pay?.mp);
  const write: MomentumWrite = { lock: true, guards: [mp.guard], events: [event], mints: [mp.mint] };
  if (mods.summitChest) {
    const chest = planChest({ userId, day: m.reachedDay, now, L, inForce: [], auto: false, roll, summit: { lineageId: m.lineageId, track: m.track } });
    write.guards.push(...chest.write.guards);
    write.events.push(...chest.write.events);
    write.mints.push(...chest.write.mints);
  }
  return write;
}

/** A checkpoint's rows: the CHECKPOINT row (an action: it counts for the run) and its LIFE_CHECKPOINT mint. */
export function planCheckpoint(c: CheckpointFact, L: MomentumLedger, now: Date): MomentumWrite {
  const at = new Date(Math.min(now.getTime(), lastInstantOf(c.firstLogDay).getTime()));
  const mods = lifeModsOf(perksAt(L.perkRows, at));
  const event: ActivityInput = {
    source: "CHECKPOINT",
    sink: "TRACK",
    track: c.track,
    day: c.firstLogDay,
    occurredAt: now,
    sourceId: c.roadmapId,
    xp: c.pay?.xp ?? mods.checkpointXp,
    rawXp: null,
    countsForStreak: true,
    detail: c.label,
    dedupeKey: checkpointRowKey(c.itemLineageId),
  };
  const mp = windowMint(L, "LIFE_CHECKPOINT", c.firstLogDay, checkpointMintKey(c.itemLineageId), c.track, now, c.pay?.mp);
  return { lock: true, guards: [mp.guard], events: [event], mints: [mp.mint] };
}

// ════════════════════════════════════════════════════════════════════════════
// Reads shared by the cores
// ════════════════════════════════════════════════════════════════════════════

const MOMENTUM_MINT_PREFIXES = ["mp:LIFE_CHEST:", "mp:LIFE_MILESTONE:", "mp:LIFE_CHECKPOINT:"];

/** The days set aside as ill or away (markAwayCore), among REPAIR rows: settlement's repairs carry another key. */
export function awayDaysOf(rows: readonly Pick<LedgerRow, "source" | "day" | "dedupeKey">[]): Set<DayKey> {
  return new Set(rows.filter((r) => r.source === "REPAIR" && r.dedupeKey?.startsWith(AWAY_KEY_PREFIX)).map((r) => r.day));
}

/** Every day that holds the run with no token: the declared rest days, and the days set aside as away (Duty on or off). */
export async function readRestHeld(store: MomentumStore, userId: string, launch: DayKey, through: DayKey): Promise<Set<DayKey>> {
  const [declared, rows] = await Promise.all([readDeclaredRest(store, userId, launch, through), store.events(userId, { sources: ["REPAIR"], from: launch, to: through, keyPrefixes: [AWAY_KEY_PREFIX] })]);
  return new Set([...declared, ...awayDaysOf(rows)]);
}

/**
 * Blueprint P21 (D19): the rest days that hold the run with no token: RestDay rows from the Duty launch day (they
 * exist only from it), through duty-rule heldDaysOf, as settlement and the streak read them. None without a Duty
 * launch day or a store that reads them.
 */
async function readDeclaredRest(store: MomentumStore, userId: string, launch: DayKey, through: DayKey): Promise<Set<DayKey>> {
  const from = restTokenSpendFrom(launch, dutyLaunchDay());
  if (from == null || !store.restDays) return new Set();
  if (from > through) return new Set();
  return heldDaysOf(await store.restDays(userId, from, through), from, through);
}

/**
 * The FREEZE_USE days the bank counts (P21 review): from the Duty launch day only (rest-tokens restTokenSpendFrom), so
 * with Duty off no row changes the run, the bank, 'bank full' or the nudge, whatever a stray writer left.
 */
export function spentDaysOf(rows: readonly Pick<LedgerRow, "source" | "day">[], launch: DayKey): Set<DayKey> {
  const from = restTokenSpendFrom(launch, dutyLaunchDay());
  return new Set(from == null ? [] : rows.filter((r) => r.source === "FREEZE_USE" && r.day >= from).map((r) => r.day));
}

/** What was done, for the collection. Undefined: this store doesn't count. Null: it could not be read. Never throws. */
export async function readCounts(ctx: Ctx, userId: string, today: DayKey): Promise<CollectFacts | null | undefined> {
  if (!ctx.store.collectFacts) return undefined;
  try {
    return await ctx.store.collectFacts(userId, today);
  } catch (err) {
    console.error("[momentum] the collection's counts were not read", err);
    return null;
  }
}

/** The fold's rows from the launch day through `through`, in one wave. */
export async function readLedger(ctx: Ctx, userId: string, launch: DayKey, through: DayKey): Promise<MomentumLedger> {
  const [units, rows, weeks, mints, rest, moved] = await Promise.all([
    ctx.store.units(userId, launch, through),
    // FREEZE_USE (blueprint P21): each is its day's one Rest Token, so the run and the bank read settlement's spends.
    // REPAIR: the days set aside as away. COLLECT and BOOST: the collection's, which no fold counts.
    ctx.store.events(userId, { sources: ["CHEST", "PERK", "RESPEC", "MILESTONE", "CHECKPOINT", "FREEZE_USE", "REPAIR", "COLLECT", "BOOST"], from: launch }),
    ctx.store.events(userId, { sources: ["WEEK"], from: launch, to: through, keyPrefixes: ["week:BODY:"] }),
    ctx.store.events(userId, { sources: ["MP_MINT"], from: addDays(launch, -40), keyPrefixes: MOMENTUM_MINT_PREFIXES }),
    readDeclaredRest(ctx.store, userId, launch, through),
    ctx.store.movedDays?.(userId, launch, through) ?? new Set<DayKey>(),
  ]);
  const away = awayDaysOf(rows);
  return {
    launch,
    units,
    chests: rows.filter((r) => r.source === "CHEST").sort(byDayThenTime),
    perkRows: rows.filter((r) => r.source === "PERK" || r.source === "RESPEC"),
    paid: rows.filter((r) => r.source === "MILESTONE" || r.source === "CHECKPOINT"),
    bodyKept: new Set(weeks.filter((w) => (w.qty ?? 0) > 0).map((w) => w.day)),
    mints,
    spent: spentDaysOf(rows, launch),
    rest: away.size > 0 ? new Set([...rest, ...away]) : rest,
    away,
    moved,
    collect: rows.filter((r) => r.source === "COLLECT"),
    boosts: rows.filter((r) => r.source === "BOOST"),
  };
}

async function readQuestRows(ctx: Ctx, userId: string, day: DayKey) {
  const rows = await ctx.store.events(userId, { sources: ["QUEST_SET"], from: day, to: day });
  /** `setAt`: when the three were fixed. */
  return { ...questRowsOf(rows, day), setAt: rows.find((r) => r.dedupeKey === questSetKey(day))?.occurredAt ?? null };
}

/** What the three are picked from now, small on a day that begins small; `hold`: nothing to do yet, so nothing is picked. */
async function readSources(ctx: Ctx, userId: string, day: DayKey, units?: ReadonlyMap<DayKey, number>): Promise<{ sources: QuestSources; hold: boolean }> {
  const [sources, byDay] = await Promise.all([ctx.store.questSources(userId, day, ctx.now), units ?? ctx.store.units(userId, ctx.launch as DayKey, day)]);
  const active = new Set<DayKey>();
  for (const [d, n] of byDay) if (n > 0) active.add(d);
  return { sources: smallStart(active, day) ? { ...sources, small: true } : sources, hold: sources.bare === true && !active.has(day) };
}

const tieOf = (ctx: Ctx, userId: string, day: DayKey) => {
  const memo = new Map<string, number>();
  return (templateId: string): number => {
    let u = memo.get(templateId);
    if (u == null) {
      u = ctx.roll(questTieKey(userId, day, templateId));
      memo.set(templateId, u);
    }
    return u;
  };
};

const questSetEvent = (set: QuestSet, now: Date): ActivityInput => ({
  source: "QUEST_SET",
  sink: "NONE",
  day: set.day,
  occurredAt: now,
  xp: 0,
  countsForStreak: false,
  receipt: asReceipt(set),
  detail: set.quests.map((q) => q.title).join(" · "),
  dedupeKey: questSetKey(set.day),
});

const questSwapEvent = (swap: QuestSwap, now: Date): ActivityInput => ({
  source: "QUEST_SET",
  sink: "NONE",
  day: swap.day,
  occurredAt: now,
  xp: 0,
  countsForStreak: false,
  receipt: asReceipt(swap),
  detail: `swap ${swap.slot} ${swap.n} · ${swap.quest.title}`,
  dedupeKey: questSwapKey(swap.day, swap.slot, swap.n),
});

/** The user's own swaps of a slot: the app's is not one. */
const swapsUsed = (swaps: readonly QuestSwap[], slot: QuestSlot): number => swaps.filter((s) => s.slot === slot && !s.auto).length;

// ════════════════════════════════════════════════════════════════════════════
// Today's three
// ════════════════════════════════════════════════════════════════════════════

/**
 * The day's quest set, write-once ('quests:<day>', sink NONE, receipt QuestSet): the stored one
 * when it exists, else the three picked now (§A.1) and written. Two at once write one row: the
 * loser's P2002 is swallowed and the stored set returned. A set is only ever picked on its own
 * day (a past day without one has no chest). Null before launch, and for a past day with none.
 * In a calibrated week (blueprint P32, D36: its sources carry the sizes) the set is quests-2 and
 * records them; otherwise quests-1, exactly as before. Null too while there is nothing to do yet
 * (readSources hold): the first habit, goal or deed of the day lets the next read write it.
 */
export async function ensureQuestSet(userId: string, day: DayKey, deps: MomentumDeps = {}): Promise<QuestSet | null> {
  const ctx = ctxOf(deps);
  if (!momentumLive(day, ctx.launch)) return null;
  const existing = await readQuestRows(ctx, userId, day);
  const onDay = day === todayKey(ctx.now);
  if (existing.set) {
    if (onDay) await renewLocks(ctx, userId, day, existing);
    return existing.set;
  }
  if (!onDay) return null;
  const { sources, hold } = await readSources(ctx, userId, day);
  if (hold) return null;
  const set: QuestSet = sources.sizes
    ? { v: "quests-2", day, quests: pickQuests(sources, tieOf(ctx, userId, day)), sizes: sources.sizes }
    : { v: "quests-1", day, quests: pickQuests(sources, tieOf(ctx, userId, day)) };
  try {
    await ctx.store.commit(userId, { lock: false, guards: [], events: [questSetEvent(set, ctx.now)], mints: [] });
    return set;
  } catch (err) {
    if (!isDuplicateActivity(err)) throw err;
    return (await readQuestRows(ctx, userId, day)).set ?? set;
  }
}

type QuestRows = Awaited<ReturnType<typeof readQuestRows>>;

/** What the app itself changes in today's three once they are fixed. True when it wrote. Never throws. */
const renewLocks = async (ctx: Ctx, userId: string, day: DayKey, rows: QuestRows): Promise<boolean> => (await swapInGoal(ctx, userId, day, rows)) || (await swapStuck(ctx, userId, day, rows));

/** What a slot was about before the app changed it: the user's latest swap, else the set's own. */
const firstOf = (rows: QuestRows, slot: QuestSlot): Quest | null =>
  rows.swaps.filter((s) => s.slot === slot && !s.auto).sort((a, b) => b.n - a.n)[0]?.quest ?? rows.set?.quests.find((q) => q.slot === slot) ?? null;

/**
 * A lock the day can no longer close gives way by itself (lockInstead), so the chest can always still be opened. It uses
 * none of the user's swaps. One small read a day page (store.suspects); the board is read only when that finds something.
 */
async function swapStuck(ctx: Ctx, userId: string, day: DayKey, rows: QuestRows): Promise<boolean> {
  if (!rows.setAt || !ctx.store.suspects) return false;
  try {
    const first = new Map(rows.inForce.map((q) => [q.slot, firstOf(rows, q.slot)]));
    const back = rows.inForce.flatMap((q) => {
      const was = first.get(q.slot);
      return was?.kind === "TEMPLATE" && questIdentity(was) !== questIdentity(q) ? [was] : [];
    });
    const slots = await ctx.store.suspects(userId, day, ctx.now, rows.setAt, rows.inForce, back);
    if (slots.size === 0) return false;
    const facts = (await ctx.store.dayFacts(userId, [day])).get(day) ?? emptyDayFacts(day);
    const open = rows.inForce.filter((q) => slots.has(q.slot) && !questDone(q, facts));
    if (open.length === 0) return false;
    const { sources } = await readSources(ctx, userId, day);
    const shown = new Set([...(rows.set?.quests ?? []), ...rows.swaps.map((s) => s.quest)].map(questIdentity));
    const now = new Map(rows.inForce.map((q) => [q.slot, q]));
    const events: ActivityInput[] = [];
    for (const q of open) {
      const taken = new Set([...now.values()].flatMap((x) => (x.slot !== q.slot && x.kind === "TEMPLATE" ? [x.templateId] : [])));
      const quest = lockInstead(q, first.get(q.slot) ?? null, sources, facts, tieOf(ctx, userId, day), shown, taken);
      if (!quest) continue;
      now.set(q.slot, quest);
      events.push(questSwapEvent({ v: "quest-swap-1", day, slot: q.slot, n: autoSwapNo(rows.swaps, q.slot), quest, auto: true }, ctx.now));
    }
    if (events.length === 0) return false;
    await ctx.store.commit(userId, { lock: false, guards: [], events, mints: [] });
    return true;
  } catch (err) {
    if (!isDuplicateActivity(err)) console.error("[momentum] a lock that can't be closed any more was not changed", err);
    return false;
  }
}

/**
 * A main goal set after today's three were fixed takes the Mind's place by itself while nothing was done for it: an auto
 * swap row, which uses none of the user's swaps and gives way to one by hand. One small read a day page, and only
 * while a Mind lock is open. True when it wrote. Never throws: the three stand as they were.
 */
async function swapInGoal(ctx: Ctx, userId: string, day: DayKey, rows: QuestRows): Promise<boolean> {
  const cur = rows.inForce.find((q) => q.slot === "PLAN");
  if (!cur || !rows.setAt || questLabelOf(cur) !== "Mind" || rows.swaps.some((s) => s.slot === "PLAN" && !s.auto) || !ctx.store.goalSince) return false;
  try {
    if (!(await ctx.store.goalSince(userId, rows.setAt))) return false;
    const [facts, { sources }] = await Promise.all([ctx.store.dayFacts(userId, [day]), readSources(ctx, userId, day)]);
    const today = facts.get(day) ?? emptyDayFacts(day);
    if (questDone(cur, today) || (cur.kind === "REVIEWS" && today.reviews > 0)) return false;
    const taken = new Set(rows.inForce.flatMap((q) => (q.kind === "TEMPLATE" ? [q.templateId] : [])));
    const quest = planOptions(sources).find((q) => q.slot === "PLAN" && q.kind === "TEMPLATE" && q.roadmapId === "" && !taken.has(q.templateId));
    if (!quest) return false;
    await ctx.store.commit(userId, { lock: false, guards: [], events: [questSwapEvent({ v: "quest-swap-1", day, slot: "PLAN", n: autoSwapNo(rows.swaps, "PLAN"), quest, auto: true }, ctx.now)], mints: [] });
    return true;
  } catch (err) {
    if (!isDuplicateActivity(err)) console.error("[momentum] the new main goal didn't take its place in today's three", err);
    return false;
  }
}

/**
 * Swaps one of today's quests (§A.1): the TASK quest once a day (twice with Second look), the
 * PLAN quest once with Scout, never BODY, never a done quest. The replacement is the slot's next
 * option in the same order, skipping every quest already shown today; it is written as
 * 'quests:<day>:swap:<SLOT>:<n>' (the latest n wins), so two taps write one.
 */
export async function swapQuestCore(userId: string, slot: QuestSlot, deps: MomentumDeps = {}): Promise<MomentumResult<SwapResult>> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  if (slot !== "PLAN" && slot !== "BODY" && slot !== "TASK") return fail("Pick one to swap.");
  const set = await ensureQuestSet(userId, today, deps);
  if (!set) return fail("Today's three aren't set yet.");
  const [rows, factsMap, perkRows] = await Promise.all([
    readQuestRows(ctx, userId, today),
    ctx.store.dayFacts(userId, [today]),
    ctx.store.events(userId, { sources: ["PERK", "RESPEC"] }),
  ]);
  const cur = rows.inForce.find((q) => q.slot === slot);
  if (!cur) return fail("There is nothing there to swap.");
  if (questDone(cur, factsMap.get(today))) return fail("That one is done already.");
  const mods = lifeModsOf(perksAt(perkRows, ctx.now));
  const allowed = swapsAllowed(slot, mods);
  const used = swapsUsed(rows.swaps, slot);
  if (allowed === 0) return fail(slot === "PLAN" ? "The Scout perk lets you swap this one." : "The Body one can't be swapped.");
  if (used >= allowed) return fail(`No swaps left today (${plural(allowed, "swap")} a day).`);
  const { sources } = await readSources(ctx, userId, today);
  const shown = new Set([...(rows.set?.quests ?? []), ...rows.swaps.map((s) => s.quest)].map(questIdentity));
  const taken = new Set(rows.inForce.filter((q) => q.slot !== slot).flatMap((q) => (q.kind === "TEMPLATE" ? [q.templateId] : [])));
  const next = nextQuestFor(slot, sources, tieOf(ctx, userId, today), shown, taken);
  if (!next) return fail("Nothing else to swap in today.");
  const n = used + 1;
  const swap: QuestSwap = { v: "quest-swap-1", day: today, slot, n, quest: next };
  try {
    await ctx.store.commit(userId, { lock: false, guards: [], events: [questSwapEvent(swap, ctx.now)], mints: [] });
  } catch (err) {
    if (!isDuplicateActivity(err)) throw err;
    // Another device swapped first: answer with what is now in force.
    const again = await readQuestRows(ctx, userId, today);
    const stored = again.swaps.find((s) => s.slot === slot && s.n === n);
    if (!stored) return fail(MOMENTUM_STALE);
    return ok({ slot, quest: stored.quest, n, swapsLeft: Math.max(0, allowed - n) });
  }
  return ok({ slot, quest: next, n, swapsLeft: Math.max(0, allowed - n) });
}

// ════════════════════════════════════════════════════════════════════════════
// The chest
// ════════════════════════════════════════════════════════════════════════════

function storedChest(row: LedgerRow, day: DayKey): ChestOpenResult | null {
  if (!isChestReceipt(row.receipt)) return null;
  const r = row.receipt;
  return { day, receipt: r, xp: r.xp, mp: r.mp, track: trackOr(row.track, "CRAFT"), duplicate: true };
}

/** The first chest's flame is put on at once, unless another was chosen. Fails soft: it can still be picked by hand. */
async function wearFirstFlame(ctx: Ctx, userId: string, r: ChestReceipt): Promise<void> {
  if (r.gift !== "first") return;
  try {
    if ((await ctx.store.prefs(userId))?.flameSkin == null) await ctx.store.savePrefs(userId, { flameSkin: r.cosmetic });
  } catch (err) {
    console.error("[momentum] the first chest's flame wasn't put on", err);
  }
}

/** Opens a ready chest of `day` (shared by the tap and the auto-open). A stored chest comes back as a duplicate. */
async function openChestOn(ctx: Ctx, userId: string, day: DayKey, auto: boolean): Promise<MomentumResult<ChestOpenResult>> {
  const launch = ctx.launch as DayKey;
  const today = todayKey(ctx.now);
  for (let attempt = 0; attempt < 2; attempt++) {
    const [rows, factsMap, L, counts] = await Promise.all([readQuestRows(ctx, userId, day), ctx.store.dayFacts(userId, [day]), readLedger(ctx, userId, launch, day), readCounts(ctx, userId, today)]);
    // Counts that could not be read leave a chest with a find all the same: its receipt is written once, and for good.
    const counted = countedOf(counts, wonIn(L), today);
    const shown = (res: ChestOpenResult): ChestOpenResult => (counted ? { ...res, show: showIn(L, day, res.receipt, counted, today) } : res);
    const stored = L.chests.find((r) => r.dedupeKey === chestRowKey(day));
    if (stored) {
      const res = storedChest(stored, day);
      return res ? ok(shown(res)) : fail("That chest is already open.");
    }
    if (!rows.set || rows.inForce.length === 0) return fail("There were no three things that day, so there is no chest.");
    const facts = factsMap.get(day) ?? emptyDayFacts(day);
    const done = rows.inForce.filter((q) => questDone(q, facts)).length;
    const need = chestNeed(day, rows.inForce.length);
    if (done < need) return fail(`${done} of ${need} done for the chest.`);
    const plan = planChest({ userId, day, now: ctx.now, L, inForce: rows.inForce, auto, roll: ctx.roll, counted });
    try {
      await ctx.store.commit(userId, plan.write);
      absorb(L, userId, plan.write, ctx.now);
      await wearFirstFlame(ctx, userId, plan.receipt);
      return ok(shown({ day, receipt: plan.receipt, xp: plan.receipt.xp, mp: plan.receipt.mp, track: plan.track, duplicate: false }));
    } catch (err) {
      if (isDuplicateActivity(err) || isStaleGuard(err)) {
        // A double tap or another device: the stored chest wins. A stale chest pool: decide again once.
        const again = (await ctx.store.events(userId, { sources: ["CHEST"], from: day, to: day })).find((r) => r.dedupeKey === chestRowKey(day));
        const res = again ? storedChest(again, day) : null;
        if (again && res) {
          L.chests.push(again);
          return ok(shown(res));
        }
        if (isStaleGuard(err) && attempt === 0) continue;
        return fail(MOMENTUM_STALE);
      }
      throw err;
    }
  }
  return fail(MOMENTUM_STALE);
}

/**
 * Opens today's chest (§A.2) when enough of its three are done (chestNeed): one $transaction of lifeLockOp, the
 * chest-pool guard, the CHEST row ('chest:<day>') and, when the drop has MP, its LIFE_CHEST mint
 * trimmed to the pool ('mp:LIFE_CHEST:<day>'). A double tap returns the stored chest. `day` may be
 * yesterday (still inside the record window) for a chest not yet auto-opened.
 */
export async function openChestCore(userId: string, deps: MomentumDeps & { day?: DayKey } = {}): Promise<MomentumResult<ChestOpenResult>> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  const day = deps.day ?? today;
  if (day !== today && day !== addDays(today, -1)) return fail("Only today's or yesterday's chest can be opened.");
  if (!momentumLive(day, ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  if (day === today) await ensureQuestSet(userId, today, deps);
  return openChestOn(ctx, userId, day, false);
}

// ════════════════════════════════════════════════════════════════════════════
// settleMomentum: the lazy writes on read
// ════════════════════════════════════════════════════════════════════════════

export interface SettleOptions extends MomentumDeps {
  /** Write even where writes on read are off (a script's --apply). Never before the launch day. */
  force?: boolean;
}

/** Past days already found not ready, by '<user>:<day>' (a day before yesterday can no longer change). */
const notReadyFinal = new Set<string>();
/** In-flight settles, one per user and day, and one that collects: two renders share one run. */
const settling = new Map<string, Promise<SettleResult>>();

const NOTHING = (live: boolean): SettleResult => ({ live, wrote: false, questSet: false, chests: [], milestones: [], checkpoints: [], celebrations: [] });

/**
 * The lazy, idempotent momentum writes on read (Today, /you, Train › Exercise, /skills/life):
 *   1. today's quest set (ensureQuestSet);
 *   2. each past day's ready chest (the last MOMENTUM_GRID_DAYS days), opened dated that day with
 *      receipt.auto, oldest first so the pity count reads in order;
 *   3. each reached milestone (MILESTONE row, LIFE_MILESTONE mint, a Summit chest with the perk)
 *      and each checkpoint taken (CHECKPOINT row, LIFE_CHECKPOINT mint), never one held when you
 *      began, at most 2 paying per rolling 30 days each (beyond: a 0-MP decision row).
 *   4. with `collect`, the boosts earned and what was won by doing (settleCollect). Without it a run reads the collection's
 *      counts only when a past day may have a chest to open: the phone settles on every tick and never waits for them.
 * Steps 2 and 3 run inside the captureSnapshot → write → detectCelebrations pattern (scope
 * MOMENT_SCOPE, cause 'settle'), so lane D's detectors persist their moments and the page shows
 * them. Writes need momentumLive(today) and lifeWritesEnabled() (or force). Each write is its own
 * guarded transaction; a P2002 or a stale guard means another run got there first: this run stops
 * and the next render re-reads. Single flight per user. Never throws.
 */
export function settleMomentum(userId: string, today?: DayKey, opts: SettleOptions = {}): Promise<SettleResult> {
  const ctx = ctxOf(opts);
  const day = today ?? todayKey(ctx.now);
  const live = momentumLive(day, ctx.launch);
  if (!live || !(ctx.writesOn || opts.force === true)) return Promise.resolve(NOTHING(live));
  // A run that collects does all the other does, so it serves both; the other way round something won would wait.
  const collecting = `${userId}:${day}:collect`;
  const key = opts.collect === true ? collecting : `${userId}:${day}`;
  const running = settling.get(collecting) ?? settling.get(key);
  if (running) return running;
  const run = settleRun(ctx, userId, day, opts)
    .catch((err): SettleResult => {
      console.error("[momentum] settle failed", err);
      return NOTHING(true);
    })
    .finally(() => settling.delete(key));
  settling.set(key, run);
  return run;
}

type SettleItem = { day: DayKey; order: number; kind: "chest"; chestDay: DayKey } | { day: DayKey; order: number; kind: "checkpoint"; fact: CheckpointFact } | { day: DayKey; order: number; kind: "milestone"; fact: MilestoneFact };

async function settleRun(ctx: Ctx, userId: string, today: DayKey, opts: SettleOptions): Promise<SettleResult> {
  const launch = ctx.launch as DayKey;
  const out = NOTHING(true);
  const stored = await readQuestRows(ctx, userId, today);
  if (stored.set) out.wrote = await renewLocks(ctx, userId, today, stored);
  else out.questSet = out.wrote = (await ensureQuestSet(userId, today, { ...opts, now: ctx.now })) != null;

  const from = launch > addDays(today, -MOMENTUM_GRID_DAYS) ? launch : addDays(today, -MOMENTUM_GRID_DAYS);
  const yesterday = addDays(today, -1);
  const [setRows, L, pay, early] = await Promise.all([
    from <= yesterday ? ctx.store.events(userId, { sources: ["QUEST_SET"], from, to: yesterday, keyPrefixes: ["quests:"] }) : Promise.resolve([]),
    readLedger(ctx, userId, launch, today),
    ctx.store.roadmapPay(userId, launch).catch((err: unknown): RoadmapPayFacts => {
      if (!isMissingRoadmapTable(err)) console.error("[momentum] roadmap pay facts failed; none paid this run", err);
      return { milestones: [], checkpoints: [] };
    }),
    opts.collect ? readCounts(ctx, userId, today) : undefined,
  ]);

  // Past days with a quest set and no chest, not already found unready for good.
  const opened = new Set(L.chests.map((r) => r.dedupeKey));
  const candidateDays = [...new Set(setRows.filter((r) => r.dedupeKey === questSetKey(r.day)).map((r) => r.day))]
    .filter((d) => d < today && !opened.has(chestRowKey(d)) && !notReadyFinal.has(`${userId}:${d}`))
    .sort();
  const [factsMap, counts] =
    candidateDays.length > 0 ? await Promise.all([ctx.store.dayFacts(userId, candidateDays), opts.collect ? early : readCounts(ctx, userId, today)]) : [new Map<DayKey, DayFacts>(), early];
  const counted = countedOf(counts, wonIn(L), today);
  const items: SettleItem[] = [];
  for (const d of candidateDays) {
    const q = questRowsOf(setRows, d);
    const f = factsMap.get(d) ?? emptyDayFacts(d);
    const ready = q.set != null && q.inForce.length > 0 && q.inForce.filter((x) => questDone(x, f)).length >= chestNeed(d, q.inForce.length);
    // A find follows what was done. Counts that could not be read: the chest waits for the next run, though not past the days a screen still shows it.
    if (ready && counts === null && d >= addDays(today, -AWAY_BACK_DAYS)) continue;
    if (ready) items.push({ day: d, order: 0, kind: "chest", chestDay: d });
    else if (d < yesterday) notReadyFinal.add(`${userId}:${d}`);
  }
  const paidKeys = new Set(L.paid.map((r) => r.dedupeKey ?? ""));
  for (const c of checkpointsToPay(pay.checkpoints, paidKeys, launch, today)) items.push({ day: c.firstLogDay, order: 1, kind: "checkpoint", fact: c });
  for (const m of milestonesToPay(pay.milestones, paidKeys, launch, today)) items.push({ day: m.reachedDay, order: 2, kind: "milestone", fact: m });
  if (items.length > 0) {
    items.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.order - b.order));

    const write = async (): Promise<MomentumResult<{ count: number }>> => {
      let count = 0;
      for (const item of items) {
        try {
          if (item.kind === "chest") {
            const rows = questRowsOf(setRows, item.chestDay);
            const plan = planChest({ userId, day: item.chestDay, now: ctx.now, L, inForce: rows.inForce, auto: true, roll: ctx.roll, counted });
            await ctx.store.commit(userId, plan.write);
            absorb(L, userId, plan.write, ctx.now);
            await wearFirstFlame(ctx, userId, plan.receipt);
            out.chests.push(item.chestDay);
          } else if (item.kind === "checkpoint") {
            const w = planCheckpoint(item.fact, L, ctx.now);
            await ctx.store.commit(userId, w);
            absorb(L, userId, w, ctx.now);
            out.checkpoints.push(item.fact.itemLineageId);
          } else {
            const w = planMilestone(userId, item.fact, L, ctx.now, ctx.roll);
            await ctx.store.commit(userId, w);
            absorb(L, userId, w, ctx.now);
            out.milestones.push(item.fact.lineageId);
          }
          count += 1;
        } catch (err) {
          if (isDuplicateActivity(err) || isStaleGuard(err)) break;
          throw err;
        }
      }
      if (count > 0) invalidate("progress", "life", "activity");
      return ok({ count });
    };
    const res = await momentsAround(userId, "settle", write, (v) => v.count > 0, { ...opts, now: ctx.now, moments: ctx.moments, store: ctx.store });
    if (res.ok) {
      out.celebrations = res.value.celebrations;
      out.wrote = out.wrote || res.value.count > 0;
    }
  }
  if (opts.collect && counted) await settleCollect(ctx, userId, today, L, counted, opts, out);
  return out;
}

/** The COLLECT row of what a paid step gave: the object, and its finish. */
const stepEvent = (d: { step: string; id: string; f: number }, day: DayKey, now: Date): ActivityInput => ({ source: "COLLECT", sink: "NONE", day, occurredAt: now, xp: 0, qty: d.f, countsForStreak: false, detail: d.id, dedupeKey: stepKey(d.step) });
/** No other row of the collection came in between, and no chest: two that give at once never give the same object. */
const collectGuard = (L: MomentumLedger): MomentumGuard => ({ kind: "rows", sources: ["COLLECT"], count: L.collect?.length ?? 0 });
const chestGuard = (L: MomentumLedger): MomentumGuard => ({ kind: "rows", sources: ["CHEST"], count: L.chests.length });

/**
 * What was won without a chest: the object of each paid step that has none yet, each boost whose day came, then every claim that holds and has no row (collection.ts). The
 * rarest of them has one moment, but not in a run that has a bigger one already; its row is written all the same, and the
 * day's end names it. The three rarest woods are always said. Fails soft: whatever was not written is written next time.
 */
async function settleCollect(ctx: Ctx, userId: string, today: DayKey, L: MomentumLedger, c: Counted, opts: SettleOptions, out: SettleResult): Promise<void> {
  if (!ctx.store.claim) return;
  try {
    for (const d of c.facts ? stepsDue(L.paid.flatMap((r) => r.dedupeKey ?? []), wonIn(L), c.facts.goals) : []) {
      const w: MomentumWrite = { lock: true, guards: [collectGuard(L), chestGuard(L)], events: [stepEvent(d, today, ctx.now)], mints: [] };
      try {
        await ctx.store.commit(userId, w);
      } catch (err) {
        if (isDuplicateActivity(err) || isStaleGuard(err)) break;
        throw err;
      }
      absorb(L, userId, w, ctx.now);
      out.wrote = true;
    }
    const won = wonIn(L);
    const due = c.facts ? boostDue(won, L.boosts ?? [], c.tally, today) : [];
    if (due.length > 0) {
      const pay = async (): Promise<MomentumResult<{ count: number }>> => {
        let count = 0;
        for (const b of due) {
          const event: ActivityInput = {
            source: "BOOST",
            sink: "TRACK",
            track: trackOr(L.chests.find((r) => r.dedupeKey === chestRowKey(b.chestDay))?.track, "CRAFT"),
            day: b.day,
            occurredAt: ctx.now,
            xp: b.xp,
            rawXp: null,
            countsForStreak: false,
            detail: "Boost",
            dedupeKey: boostRowKey(b.chestDay),
          };
          // The count keeps two runs at once inside the week's limit.
          const w: MomentumWrite = { lock: true, guards: [{ kind: "rows", sources: ["BOOST"], count: L.boosts?.length ?? 0 }], events: [event], mints: [] };
          try {
            await ctx.store.commit(userId, w);
          } catch (err) {
            if (isDuplicateActivity(err) || isStaleGuard(err)) break;
            throw err;
          }
          absorb(L, userId, w, ctx.now);
          count += 1;
        }
        return ok({ count });
      };
      // Its XP can reach a level, which only a snapshot sees.
      const res = await momentsAround(userId, "settle", pay, (v) => v.count > 0, { ...opts, now: ctx.now, moments: ctx.moments, store: ctx.store });
      if (res.ok && res.value.count > 0) {
        out.wrote = true;
        out.celebrations = [...out.celebrations, ...res.value.celebrations];
      }
    }

    const days = daysInputOf(L, today, runOf(L, today));
    const claims = claimable({
      today,
      launch: L.launch,
      tally: c.facts ? c.tally : null,
      days,
      total: weekOf(days).total,
      goldWeeks: goldWeeksOf(days),
      paid: L.paid.flatMap((r) => r.dedupeKey ?? []),
      won,
    });
    if (claims.length === 0) return;
    const fresh = new Set(await ctx.store.claim(userId, claims, ctx.now));
    if (fresh.size === 0) return;
    out.wrote = true;
    const draft = keepsakeDraft(claims.filter((x) => fresh.has(x.id)));
    if (!draft || ctx.moments === false || !ctx.moments.keep) return;
    if (ALWAYS_SAID.has(draft.dedupeKey) || !out.celebrations.some((e) => e.tier >= 2)) out.celebrations = [...out.celebrations, ...(await ctx.moments.keep(userId, [draft], ctx.now))];
  } catch (err) {
    console.error("[momentum] what was won by doing was not all written", err);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// A goal's milestone, and the days set aside
// ════════════════════════════════════════════════════════════════════════════

/** What commitGoalPay answers: the stored pay and `duplicate` when it was paid before. */
export type GoalPaid = GoalPay & { duplicate: boolean };

/**
 * Pays a goal's milestone (goal-pay.ts says when): a CheckpointFact as a checkpoint, a MilestoneFact, for the goal's last
 * one, as a milestone. The same rows, perks, monthly MP window and guards as a roadmap's, once ever by the fact's lineage
 * id. A user's own action, so it writes wherever momentum is live. Null before the launch day, or when another write kept
 * getting in between (nothing was written: safe to run again). In the same write the step gives its object (collection.ts
 * stepsDue): never one without the other. Left out when the goal can't be read, and after two tries: settlement brings it.
 */
export async function commitGoalPay(userId: string, fact: CheckpointFact | MilestoneFact, deps: MomentumDeps = {}): Promise<GoalPaid | null> {
  const ctx = ctxOf(deps);
  const last = "lineageId" in fact;
  const day = last ? fact.reachedDay : fact.firstLogDay;
  if (!momentumLive(day, ctx.launch)) return null;
  const key = last ? milestoneRowKey(fact.lineageId) : checkpointRowKey(fact.itemLineageId);
  const mintKey = last ? milestoneMintKey(fact.lineageId) : checkpointMintKey(fact.itemLineageId);
  for (let attempt = 0; attempt < 3; attempt++) {
    const L = await readLedger(ctx, userId, ctx.launch as DayKey, day);
    const paid = L.paid.find((r) => r.dedupeKey === key);
    if (paid) return { xp: paid.xp, mp: L.mints.find((m) => m.dedupeKey === mintKey)?.qty ?? 0, early: false, duplicate: true };
    const w = last ? planMilestone(userId, fact, L, ctx.now, ctx.roll) : planCheckpoint(fact, L, ctx.now);
    const gives = attempt < 2 ? stepsDue([key], wonIn(L), (await ctx.store.goalFacts?.(userId).catch(() => null)) ?? [])[0] : undefined;
    if (gives) {
      w.events.push(stepEvent(gives, day, ctx.now));
      w.guards.push(collectGuard(L), chestGuard(L));
    }
    try {
      await ctx.store.commit(userId, w);
      const pay = { xp: w.events[0].xp ?? 0, mp: w.mints[0].delta, early: false, duplicate: false };
      if (!gives) return pay;
      absorb(L, userId, w, ctx.now);
      const find = stepShow(wonIn(L), gives.step);
      return find ? { ...pay, find } : pay;
    } catch (err) {
      if (!isDuplicateActivity(err) && !isStaleGuard(err)) throw err;
    }
  }
  return null;
}

export interface AwayResult {
  /** The days set aside now, oldest first; none was new when `duplicate`. */
  days: DayKey[];
  duplicate: boolean;
}

/**
 * "I was ill or away": one REPAIR row 'away:<day>' for each missed day, at most AWAY_BACK_DAYS back. The day then needs no
 * rest day, holds the run and lowers its week's medals. A day with a deed counts by itself, so it is left out; today, a
 * later day or an older one refuses the whole call.
 */
export async function markAwayCore(userId: string, days: readonly DayKey[], deps: MomentumDeps = {}): Promise<MomentumResult<AwayResult>> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  const asked = [...new Set(days)].sort();
  if (asked.length === 0) return fail("Pick a day.");
  const oldest = addDays(today, -AWAY_BACK_DAYS);
  if (asked.some((d) => d >= today || d < oldest || !momentumLive(d, ctx.launch))) return fail(`Only the last ${AWAY_BACK_DAYS} days, before today, can be set aside.`);
  for (let attempt = 0; attempt < 2; attempt++) {
    const [units, rows] = await Promise.all([
      ctx.store.units(userId, asked[0], asked[asked.length - 1]),
      ctx.store.events(userId, { sources: ["REPAIR"], from: asked[0], to: asked[asked.length - 1], keyPrefixes: [AWAY_KEY_PREFIX] }),
    ]);
    const missed = asked.filter((d) => (units.get(d) ?? 0) <= 0);
    if (missed.length === 0) return fail("Something was done on that day, so it counts already.");
    const stored = awayDaysOf(rows);
    const fresh = missed.filter((d) => !stored.has(d));
    if (fresh.length === 0) return ok({ days: missed, duplicate: true });
    const events = fresh.map((day): ActivityInput => ({ source: "REPAIR", sink: "NONE", day, occurredAt: ctx.now, xp: 0, countsForStreak: false, detail: "ill or away", dedupeKey: awayRowKey(day) }));
    try {
      await ctx.store.commit(userId, { lock: true, guards: [], events, mints: [] });
      return ok({ days: missed, duplicate: false });
    } catch (err) {
      if (!isDuplicateActivity(err)) throw err;
    }
  }
  return fail(MOMENTUM_STALE);
}

// ════════════════════════════════════════════════════════════════════════════
// The Life skill tree: learn and respec
// ════════════════════════════════════════════════════════════════════════════

/** `fresh`: the level is read again, not from its cache, for a buy. */
async function readTree(ctx: Ctx, userId: string, launch: DayKey, today: DayKey, fresh: boolean) {
  const [perkRows, branchRows, level] = await Promise.all([
    ctx.store.events(userId, { sources: ["PERK", "RESPEC"] }),
    ctx.store.branchXp(userId, launch),
    ctx.store.level?.(userId, ctx.now, fresh) ?? 0,
  ]);
  const owned = perksAt(perkRows, ctx.now);
  return { perkRows, owned, points: branchPointsOf(branchRows, today, owned, level) };
}

/**
 * Learns a perk (§B.4): refused when unknown, owned, its tier gate is not met or the pool has
 * too few points. One $transaction: lifeLockOp, a guard that the PERK + RESPEC count is still the
 * one read, and the PERK row (sink NONE, qty = cost, detail = code, 'perk:<code>:<epoch>'). A buy
 * racing another (a stale count) is refused, unless it was this very perk (a double tap).
 */
export async function buyPerkCore(userId: string, code: string, deps: MomentumDeps = {}): Promise<MomentumResult<PerkBuyResult>> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  const perk = perkOf(code);
  if (!perk) return fail("That perk doesn't exist.");
  const t = await readTree(ctx, userId, ctx.launch as DayKey, today, true);
  const epoch = respecEpochOf(t.perkRows);
  const chk = learnCheck(perk.code, t.owned, earnedOf(t.points));
  if (!chk.ok) {
    if (chk.reason === "OWNED") return ok({ code: perk.code, perk, epoch, owned: [...t.owned].sort(), available: t.points[perk.branch].available, duplicate: true });
    return fail(`${perkViewOf(perk, t.owned, earnedOf(t.points)).reason}.`);
  }
  const event: ActivityInput = {
    source: "PERK",
    sink: "NONE",
    day: today,
    occurredAt: ctx.now,
    xp: 0,
    qty: perk.cost,
    countsForStreak: false,
    detail: perk.code,
    dedupeKey: perkRowKey(perk.code, epoch),
  };
  try {
    await ctx.store.commit(userId, { lock: true, guards: [{ kind: "rows", sources: ["PERK", "RESPEC"], count: t.perkRows.length }], events: [event], mints: [] });
  } catch (err) {
    if (!isDuplicateActivity(err) && !isStaleGuard(err)) throw err;
    const again = await ctx.store.events(userId, { sources: ["PERK", "RESPEC"] });
    const owned = perksAt(again, END_OF_TIME);
    if (owned.has(perk.code) && again.some((r) => r.dedupeKey === perkRowKey(perk.code, epoch))) {
      return ok({ code: perk.code, perk, epoch, owned: [...owned].sort(), available: Math.max(0, t.points[perk.branch].earned - spentIn(perk.branch, owned)), duplicate: true });
    }
    return fail(MOMENTUM_STALE);
  }
  const owned = new Set([...t.owned, perk.code]);
  return ok({ code: perk.code, perk, epoch, owned: [...owned].sort(), available: Math.max(0, t.points[perk.branch].earned - spentIn(perk.branch, owned)), duplicate: false });
}

/** The latest RESPEC row's day, or null. */
function lastRespecDayOf(perkRows: readonly LedgerRow[]): DayKey | null {
  let last: DayKey | null = null;
  for (const r of perkRows) if (r.source === "RESPEC" && (last == null || r.day > last)) last = r.day;
  return last;
}

/**
 * Forgets every perk at once (§B.4): free, once per 30 life days ('respec:<day>'). Owned perks
 * are then the PERK rows after it, so every point comes back and can be re-learned at once.
 * Same transaction shape as a buy: lifeLockOp and the PERK + RESPEC count guard.
 */
export async function respecCore(userId: string, deps: MomentumDeps = {}): Promise<MomentumResult<RespecResult>> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  const perkRows = await ctx.store.events(userId, { sources: ["PERK", "RESPEC"] });
  const owned = perksAt(perkRows, ctx.now);
  const last = lastRespecDayOf(perkRows);
  if (!respecAllowed(last, today)) {
    const next = nextRespecDay(last) as DayKey;
    return fail(`Next respec in ${plural(Math.max(1, daysBetween(today, next)), "day")}.`);
  }
  if (owned.size === 0) return fail("No perks to respec.");
  const refunded = [...owned].reduce((s, c) => s + (perkOf(c)?.cost ?? 0), 0);
  const event: ActivityInput = {
    source: "RESPEC",
    sink: "NONE",
    day: today,
    occurredAt: ctx.now,
    xp: 0,
    qty: refunded,
    countsForStreak: false,
    detail: `${plural(owned.size, "perk")} · ${plural(refunded, "point")} back`,
    dedupeKey: respecRowKey(today),
  };
  try {
    await ctx.store.commit(userId, { lock: true, guards: [{ kind: "rows", sources: ["PERK", "RESPEC"], count: perkRows.length }], events: [event], mints: [] });
  } catch (err) {
    if (!isDuplicateActivity(err) && !isStaleGuard(err)) throw err;
    return fail(isDuplicateActivity(err) ? "Already respecced today." : MOMENTUM_STALE);
  }
  return ok({ day: today, epoch: respecEpochOf(perkRows) + 1, refunded, forgotten: [...owned].sort(), nextDay: nextRespecDay(today) as DayKey });
}

// ════════════════════════════════════════════════════════════════════════════
// Preferences: the flame skin and the evening nudge
// ════════════════════════════════════════════════════════════════════════════

/** Sets UserPrefs.flameSkin to an owned FLAME cosmetic (null: the default flame). */
export async function setFlameSkinCore(userId: string, id: string | null, deps: MomentumDeps = {}): Promise<MomentumResult<{ flameSkin: string | null }>> {
  const ctx = ctxOf(deps);
  if (!momentumLive(todayKey(ctx.now), ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  if (id != null) {
    const c = cosmeticById(id);
    if (!c || c.kind !== "FLAME") return fail("That isn't a flame.");
    const chests = await ctx.store.events(userId, { sources: ["CHEST"] });
    const owned = ownedCosmeticIndexes(chests.flatMap((r) => (isChestReceipt(r.receipt) ? [r.receipt.cosmetic] : [])));
    if (!owned.has(c.index)) return fail("Win that flame from a chest first.");
  }
  await ctx.store.savePrefs(userId, { flameSkin: id });
  return ok({ flameSkin: id });
}

/** Sets UserPrefs.nudge ('on' | 'off'): the evening momentum push (§E.7). */
export async function setNudgeCore(userId: string, on: boolean, deps: MomentumDeps = {}): Promise<MomentumResult<{ nudge: "on" | "off" }>> {
  const ctx = ctxOf(deps);
  if (!momentumLive(todayKey(ctx.now), ctx.launch)) return fail(MOMENTUM_NOT_LIVE);
  const nudge = on ? "on" : "off";
  await ctx.store.savePrefs(userId, { nudge });
  return ok({ nudge });
}

// ════════════════════════════════════════════════════════════════════════════
// Loaders
// ════════════════════════════════════════════════════════════════════════════

function runViewOf(fold: MomentumFold, L: MomentumLedger, today: DayKey, { freezeMax, freezeEvery }: LifeMods): RunView {
  // Blueprint P21: a token spent with no run to bridge (coveredDays) is held on the grid too; only heldDays kept a run.
  const held = new Set([...fold.heldDays, ...fold.coveredDays]);
  const rested = new Set(fold.restDays);
  const todayKept = (L.units.get(today) ?? 0) > 0;
  const grid: RunView["grid"] = [];
  for (let i = MOMENTUM_GRID_DAYS - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const mark: RunMark = d < L.launch ? "before" : (L.units.get(d) ?? 0) > 0 ? "active" : held.has(d) ? "held" : rested.has(d) ? "rest" : d === today ? "open" : "missed";
    grid.push({ day: d, mark });
  }
  return {
    current: fold.current,
    longest: fold.longest,
    bank: fold.bank,
    freezeMax,
    freezeEvery,
    nextFreezeIn: Math.max(1, freezeEvery - fold.since),
    earned: fold.earned,
    used: fold.used,
    heldInRun: fold.heldInRun,
    heldYesterday: fold.heldDays.includes(addDays(today, -1)),
    todayKept,
    atRisk: fold.current >= MOMENTUM_NUDGE.MIN_RUN && !todayKept,
    grid,
  };
}

function chainViewOf(facts: DayFacts | undefined, mods: LifeMods, now: Date): ChainView | null {
  if (!facts || facts.links.length === 0) return null;
  const rows = [...facts.links].sort((a, b) => a.at.getTime() - b.at.getTime());
  const links = chainLinksOfDay(rows.map((r) => ({ occurredAt: r.at, estEff: r.estEff })), mods.chainWindowMin);
  const lastAt = rows[rows.length - 1].at;
  const until = new Date(lastAt.getTime() + mods.chainWindowMin * 60_000);
  if (now.getTime() > until.getTime()) return null;
  const n = links[links.length - 1] ?? 0;
  return { links: n, mult: chainMult(n, mods.chainCap), nextMult: chainMult(n + 1, mods.chainCap), lastAt: lastAt.toISOString(), until: until.toISOString(), windowMin: mods.chainWindowMin };
}

/**
 * Everything Today's Momentum card, its sheets and the chest sheet show, for `day` (default
 * today). Reads only: before settleMomentum has frozen the day's set it shows a live preview
 * (frozen false). {live: false} before launch, so the UI renders nothing.
 */
export async function loadMomentum(userId: string, day?: DayKey, deps: MomentumDeps = {}): Promise<MomentumView> {
  const ctx = ctxOf(deps);
  const today = day ?? todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return { live: false, day: today };
  const launch = ctx.launch as DayKey;
  const yesterday = addDays(today, -1);
  const [rows, factsMap, L, level, prefs, counts] = await Promise.all([
    readQuestRows(ctx, userId, today),
    ctx.store.dayFacts(userId, [today]),
    readLedger(ctx, userId, launch, today),
    ctx.store.level?.(userId, ctx.now, false) ?? 0,
    ctx.store.prefs(userId).catch(() => null),
    deps.collect ? readCounts(ctx, userId, today) : undefined,
  ]);
  let inForce = rows.inForce;
  let swaps = rows.swaps;
  const frozen = rows.set != null;
  if (!frozen) {
    const { sources, hold } = await readSources(ctx, userId, today, L.units);
    inForce = hold ? [] : apart(today, pickQuests(sources, tieOf(ctx, userId, today)));
    swaps = [];
  }
  const facts = factsMap.get(today) ?? emptyDayFacts(today);
  const owned = perksAt(L.perkRows, ctx.now);
  const mods = lifeModsOf(owned);
  const quests: QuestView[] = inForce.map((q) => {
    const done = questDone(q, facts);
    return { slot: q.slot, quest: q, identity: questIdentity(q), done, swapsLeft: done || !frozen ? 0 : Math.max(0, swapsAllowed(q.slot, mods) - swapsUsed(swaps, q.slot)) };
  });
  const done = quests.filter((q) => q.done).length;
  const chestRow = L.chests.find((r) => r.dedupeKey === chestRowKey(today));
  const rareBonus = mods.windsRareBonus;
  const sinceRare = sinceRareIn(L);
  const fold = runOf(L, today);
  const daysIn = daysInputOf(L, today, fold);
  const opened = chestRow && isChestReceipt(chestRow.receipt) ? chestRow.receipt : null;
  // The newest first: L.chests is oldest first.
  const yRow = [...L.chests].reverse().find((r) => r.day <= yesterday && r.day >= addDays(today, -AWAY_BACK_DAYS) && r.dedupeKey === chestRowKey(r.day) && isChestReceipt(r.receipt) && r.receipt.auto && dayKeyOf(r.occurredAt) === today);
  const won = wonIn(L);
  const counted = countedOf(counts, won, today);
  const showOn = (d: DayKey, r: ChestReceipt) => (counted ? { show: showIn(L, d, r, counted, today) } : {});
  const gift = chestRow ? (opened?.gift ?? null) : chestGiftOf(L, today, fold);
  const chest: ChestView = {
    state: chestRow ? "opened" : frozen && quests.length > 0 && done >= chestNeed(today, quests.length) ? "ready" : "locked",
    done,
    of: quests.length,
    need: chestNeed(today, quests.length),
    receipt: opened,
    gift,
    track: chestTrackOf(inForce.find((q) => q.slot === "TASK")),
    sinceRare,
    pityIn: Math.max(1, mods.pityAfter - sinceRare),
    rareBonus,
    odds: chestOdds(rareBonus),
    ...(mods.moveTwo && !chestRow && gift !== "first" && counted?.facts ? { moved: counted.tally.moved.has(today) } : {}),
    yesterday: yRow && isChestReceipt(yRow.receipt) ? { day: yRow.day, receipt: yRow.receipt, ...showOn(yRow.day, yRow.receipt) } : null,
    ...(opened ? showOn(today, opened) : {}),
  };
  const receipts = chestReceiptsOf(L);
  const ownedCos = ownedCosmeticIndexes(receipts.map((x) => x.r.cosmetic));
  // Whether a roadmap is active is read only when it would change what is on offer.
  const needs: PerkNeeds = counted?.facts ? { roadmap: false, walked: counted.facts.sessions.some((x) => x.kind === "WALK" && x.n > 0), trained: counted.facts.sessions.some((x) => x.n > 0), shelves: wishTopics(won, counted.tally).length } : NO_NEEDS;
  let perkOffer = perkOfferOf(owned, level, needs);
  const withRoadmap = perkOfferOf(owned, level, { ...needs, roadmap: true });
  if (ctx.store.hasRoadmap && JSON.stringify(perkOffer) !== JSON.stringify(withRoadmap) && (await ctx.store.hasRoadmap(userId))) perkOffer = withRoadmap;
  return {
    live: true,
    day: today,
    quests,
    frozen,
    writesOff: !ctx.writesOn,
    done,
    fullTasks: facts.fullTasks,
    chest,
    run: runViewOf(fold, L, today, mods),
    days: weekOf(daysIn),
    lastWeekDays: weekAt(daysIn, addDays(weekStartKeyOf(today), -7)),
    points: pointsOf(owned, level),
    perkOffer,
    chain: chainViewOf(facts, mods, ctx.now),
    perks: [...owned].sort(),
    flameSkin: flameSkinOf(prefs?.flameSkin ?? null, ownedCos),
    trim: lookOf(won),
    cosmetics: COSMETICS.filter((c) => ownedCos.has(c.index)).map((c) => c.id),
    ...(deps.collect ? { collect: counted?.facts ? collectView({ today, w: won, t: counted.tally, f: counted.facts, boosts: L.boosts ?? [], scout: mods.shelfWish }) : null } : {}),
  };
}

/** The Life tab (/skills/life, §B.5): each branch's points and its nine perks, and the respec state. */
export async function loadLifeTree(userId: string, deps: MomentumDeps = {}): Promise<LifeTreeView> {
  const ctx = ctxOf(deps);
  const today = todayKey(ctx.now);
  if (!momentumLive(today, ctx.launch)) return { live: false, today };
  const t = await readTree(ctx, userId, ctx.launch as DayKey, today, false);
  const earned = earnedOf(t.points);
  const branches = {} as Record<Branch, BranchPoints & { perks: PerkView[] }>;
  for (const b of BRANCHES) {
    branches[b] = { ...t.points[b], perks: PERKS.filter((p) => p.branch === b).sort((x, y) => x.tier - y.tier).map((p) => perkViewOf(p, t.owned, earned)) };
  }
  const last = lastRespecDayOf(t.perkRows);
  const nextDay = nextRespecDay(last);
  const allowed = respecAllowed(last, today) && t.owned.size > 0;
  return {
    live: true,
    today,
    branches,
    owned: [...t.owned].sort(),
    epoch: respecEpochOf(t.perkRows),
    respec: {
      allowed,
      lastDay: last,
      nextDay,
      daysLeft: nextDay && nextDay > today ? daysBetween(today, nextDay) : 0,
      reason: allowed ? null : t.owned.size === 0 ? "No perks learned yet" : `Next respec in ${plural(nextDay ? daysBetween(today, nextDay) : 0, "day")}`,
    },
  };
}

/** The life-local hour of an instant (0–23). */
export function localHourOf(now: Date, tz: string = LIFE_TZ): number {
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  return Number.isFinite(h) ? h % 24 : 0;
}

/** What is the user's own comes first in the reminder, the main goal's practice before all of it. */
function nudgeQuestOf(inForce: readonly Quest[], facts: DayFacts): Quest | null {
  const open = inForce.filter((q) => ownNameOf(q) !== null && !questDone(q, facts));
  const rank = (q: Quest) => (q.why === GOAL_WHY ? 0 : ["TASK", "BODY", "PLAN"].indexOf(q.slot) + 1);
  return [...open].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/**
 * The evening reminder's facts for one user, for the push (reminders-server.ts) and the bell (notifications.ts). It is
 * due on a day with nothing done and no check-up, once there is something to do, and never a STOP_AFTER+1st time in a
 * row without an answer. The claims are the 'nudge:<day>' rows. Only when it is due are the three read: with no set yet
 * one is written through ensureQuestSet where writes on read are on (opts.write overrides), else they are previewed.
 */
export async function loadNudgeFacts(userId: string, now: Date = new Date(), deps: MomentumDeps & { write?: boolean } = {}): Promise<NudgeFacts> {
  const ctx = ctxOf({ ...deps, now });
  const day = todayKey(now);
  const localHour = localHourOf(now);
  const base: NudgeFacts = { live: false, day, localHour, inWindow: inNudgeWindow(localHour), nudgeOn: true, actionDone: false, checked: false, claimed: false, unanswered: false, begun: false, due: false, quest: null };
  if (!momentumLive(day, ctx.launch)) return base;
  const launch = ctx.launch as DayKey;
  const [prefs, L, claims, checked, rows] = await Promise.all([
    ctx.store.prefs(userId).catch(() => null),
    readLedger(ctx, userId, launch, day),
    ctx.store.events(userId, { sources: ["NUDGE"], from: launch, to: day }),
    ctx.store.checkedIn?.(userId, day, day) ?? false,
    readQuestRows(ctx, userId, day),
  ]);
  const done = [...doneDaysOf(L, day)].sort();
  // The reminders since the last day something was done, newest first; a check-up since the oldest of the last few answers them too.
  const since = claims.map((c) => c.day).filter((d) => d < day && d > (done.at(-1) ?? "")).sort().reverse();
  const oldest = since[MOMENTUM_NUDGE.STOP_AFTER - 1];
  const facts: NudgeFacts = {
    ...base,
    live: true,
    nudgeOn: nudgeOn(prefs?.nudge ?? null),
    actionDone: done.at(-1) === day,
    checked,
    claimed: claims.some((c) => c.day === day),
    unanswered: oldest !== undefined && !((await ctx.store.checkedIn?.(userId, oldest, day)) ?? false),
    begun: done.length > 0 || rows.inForce.length > 0,
  };
  if (!facts.nudgeOn || facts.actionDone || facts.checked || facts.claimed || facts.unanswered) return facts;
  let inForce = rows.inForce;
  if (inForce.length === 0) {
    const set = (deps.write ?? ctx.writesOn) ? await ensureQuestSet(userId, day, { ...deps, now }) : null;
    if (set) inForce = (await readQuestRows(ctx, userId, day)).inForce;
    else {
      const { sources, hold } = await readSources(ctx, userId, day, L.units);
      inForce = hold ? [] : pickQuests(sources, tieOf(ctx, userId, day));
    }
    facts.begun ||= inForce.length > 0;
  }
  facts.due = facts.begun;
  if (!facts.due) return facts;
  const dayFacts = (await ctx.store.dayFacts(userId, [day])).get(day) ?? emptyDayFacts(day);
  facts.quest = nudgeQuestOf(inForce, dayFacts);
  return facts;
}

// ════════════════════════════════════════════════════════════════════════════
// Moments: captureSnapshot → write → detectCelebrations
// ════════════════════════════════════════════════════════════════════════════

/** celebrations.ts, loaded on first use (a dynamic import keeps snapshot.ts free to read momentum rows without a cycle). */
const defaultMoments: MomentsDeps = {
  capture: async (userId, now) => {
    const { captureSnapshot } = await import("./celebrations");
    return captureSnapshot(userId, { scope: MOMENT_SCOPE, now: new Date(now.getTime()) });
  },
  detect: async (before, after, now, cause) => {
    const { detectCelebrations } = await import("./celebrations");
    return detectCelebrations(before as ProgressSnapshot, after as ProgressSnapshot, { cause, now });
  },
  keep: async (userId, drafts, now) => {
    const { keepMoments } = await import("./celebrations");
    return keepMoments(userId, drafts, now);
  },
};

/**
 * Runs a momentum write inside the moments pattern (celebrations.ts:9-16): a MOMENT_SCOPE snapshot
 * before, the write, one after (only when `changed`), detectCelebrations({cause}). The moments
 * persist as pending, so a page that renders after the write shows them. Never throws for the
 * snapshot or the detect; the write's own result is returned with the moments added.
 */
export async function momentsAround<T>(
  userId: string,
  cause: string,
  write: () => Promise<MomentumResult<T>>,
  changed: (value: T) => boolean,
  deps: MomentumDeps = {}
): Promise<MomentumResult<T & { celebrations: CelebrationEvent[] }>> {
  const moments = deps.moments === undefined ? defaultMoments : deps.moments;
  if (moments === false) {
    const res = await write();
    return res.ok ? { ok: true, value: { ...res.value, celebrations: [] } } : res;
  }
  return withMoments({
    snapshot: () => moments.capture(userId, new Date()),
    detect: (before, after) => moments.detect(before, after, new Date(), cause),
    write,
    changed,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// The Prisma store
// ════════════════════════════════════════════════════════════════════════════

const ROW_SELECT = {
  id: true,
  day: true,
  occurredAt: true,
  source: true,
  sink: true,
  track: true,
  templateId: true,
  sourceId: true,
  xp: true,
  rawXp: true,
  qty: true,
  countsForStreak: true,
  receipt: true,
  detail: true,
  dedupeKey: true,
} as const;

type RowRaw = Prisma.ActivityEventGetPayload<{ select: typeof ROW_SELECT }>;

const rowOf = (r: RowRaw): LedgerRow => ({ ...r, day: keyOfDateColumn(r.day), receipt: r.receipt as unknown });

function dayRange(from?: DayKey | null, to?: DayKey | null): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return { ...(from ? { gte: dateColumn(from) } : {}), ...(to ? { lte: dateColumn(to) } : {}) };
}

function guardSql(userId: string, g: MomentumGuard): Prisma.Sql {
  if (g.kind === "rows") {
    return Prisma.sql`SELECT 1 / (CASE WHEN (SELECT COUNT(*) FROM "ActivityEvent" WHERE "userId" = ${userId} AND "source" IN (${Prisma.join([...g.sources])})) = ${g.count}::int THEN 1 ELSE 0 END)`;
  }
  const scope = Prisma.sql`FROM "ActivityEvent" WHERE "userId" = ${userId} AND "source" = 'MP_MINT' AND "qty" > 0
      AND split_part("detail", ${MINT_DETAIL_SEP}, 1) = ${g.reason} AND "day" >= ${g.from}::date AND "day" <= ${g.to}::date`;
  if (g.kind === "mintSum") {
    return Prisma.sql`SELECT 1 / (CASE WHEN ROUND(COALESCE((SELECT SUM("qty") ${scope}), 0)::numeric, 2) = ROUND(${g.sum}::numeric, 2) THEN 1 ELSE 0 END)`;
  }
  return Prisma.sql`SELECT 1 / (CASE WHEN (SELECT COUNT(*) ${scope}) = ${g.paying}::int THEN 1 ELSE 0 END)`;
}

/** Under this a session is no day done, as the BODY quest asks at least this many minutes. */
export const MOVED_DAY_MIN = DAY_MINUTES;
const SESSION_FACTS = { day: true, kind: true, durationMin: true, distanceKm: true, angleDeg: true, variant: true, poolM: true, avgWatts: true, startedAt: true, endedAt: true } as const;
type SessionFacts = { kind: string; durationMin: number; startedAt: Date | null; endedAt: Date | null } & Omit<Parameters<typeof sessionRefusalOf>[0], "kind" | "durationMin">;

/** A finished session that is no walk and holds up: it moved the body. A walk counts by its WORKOUT row, and a lift still open is the logger's. */
export const sessionMoves = (r: SessionFacts): boolean =>
  isExerciseKind(r.kind) && r.kind !== "WALK" && !(r.kind === "LIFT" && r.startedAt !== null && r.endedAt === null) && sessionRefusalOf({ ...r, kind: r.kind }) === null;

/** ... for long enough to make its day a day done. */
export const movesDay = (r: SessionFacts): boolean => r.durationMin >= MOVED_DAY_MIN && sessionMoves(r);

/**
 * The days' facts (DayFacts) from the ledger, the board's instances and the checkpoint logs: reads only (the default
 * store's dayFacts). Exported for credits-server.ts (blueprint P16), whose fold counts Today's three done through
 * questDone over these, so a quest reads done in the wallet exactly when it reads done on Today.
 */
export async function readDayFacts(userId: string, days: readonly DayKey[]): Promise<Map<DayKey, DayFacts>> {
  const out = new Map<DayKey, DayFacts>();
  if (days.length === 0) return out;
  const cols = days.map(dateColumn);
  const [events, reviews, instances, logs, records] = await Promise.all([
    prisma.activityEvent.findMany({
      where: { userId, day: { in: cols }, source: { in: ["TASK", "UNDO", "WORKOUT", "IDEA_CREATE"] } },
      select: { id: true, day: true, source: true, sink: true, templateId: true, sourceId: true, occurredAt: true, countsForStreak: true, receipt: true, dedupeKey: true },
    }),
    prisma.activityEvent.groupBy({ by: ["day", "sourceId"], where: { userId, day: { in: cols }, source: "REVIEW" }, _count: { _all: true } }),
    prisma.taskInstance.findMany({ where: { userId, day: { in: cols }, template: PERSONAL_BOARD }, select: { id: true, templateId: true, day: true, status: true, source: true, template: { select: { captureKey: true } } } }),
    prisma.roadmapReading
      .findMany({ where: { userId, source: "SELF", measureKey: { startsWith: CHECKPOINT_LOG_PREFIX }, day: { in: cols } }, select: { measureKey: true, day: true } })
      .catch((err: unknown) => {
        if (!isMissingRoadmapTable(err)) throw err;
        return [] as { measureKey: string; day: Date }[];
      }),
    // A session that is no walk moves the body whether it was paid or not: 'Move n min' takes it. A walk counts by its WORKOUT row. Minutes are never added up, so a paid one is not counted twice.
    prisma.exerciseSession
      .findMany({
        where: { userId, day: { in: cols }, kind: { in: EXERCISE_KINDS.filter((k) => k !== "WALK") } },
        select: SESSION_FACTS,
      })
      .catch((err: unknown) => {
        console.error("[momentum] exercise records unreadable; only walks and tasks move the body", err);
        return [];
      }),
  ]);
  const templateIds = [...new Set(events.filter((e) => e.source === "TASK" && e.templateId).map((e) => e.templateId as string))];
  const sessionIds = [...new Set(events.filter((e) => e.source === "WORKOUT" && e.sourceId).map((e) => e.sourceId as string))];
  const ideaIds = [...new Set(events.filter((e) => e.source === "IDEA_CREATE" && e.sourceId).map((e) => e.sourceId as string))];
  const [templates, sessions, ideas] = await Promise.all([
    templateIds.length ? prisma.taskTemplate.findMany({ where: { id: { in: templateIds } }, select: { id: true, category: true, estMinutes: true, machineMinutes: true } }) : Promise.resolve([]),
    sessionIds.length
      ? prisma.exerciseSession.findMany({ where: { userId, id: { in: sessionIds } }, select: { id: true, durationMin: true } }).catch((err: unknown) => {
          console.error("[momentum] exercise sessions unreadable; walks read from their receipts", err);
          return [] as { id: string; durationMin: number }[];
        })
      : Promise.resolve([]),
    ideaIds.length ? prisma.idea.findMany({ where: { id: { in: ideaIds } }, select: { id: true, domainId: true } }) : Promise.resolve([]),
  ]);
  const tpl = new Map(templates.map((t) => [t.id, t]));
  const sessionMin = new Map(sessions.map((s) => [s.id, s.durationMin]));
  const domainOf = new Map(ideas.map((i) => [i.id, i.domainId]));
  const instOf = new Map(instances.map((i) => [i.id, i]));
  // A goal's test passed: its practice is put away with it, and the lock it was is done.
  const passed = instances.flatMap((i) => {
    const ref = ANY_DONE.has(i.status) ? goalTaskOf(i.template?.captureKey) : null;
    return ref?.kind === "t" ? [{ day: keyOfDateColumn(i.day), key: goalTaskKey(ref.goalId, ref.milestone, "p") }] : [];
  });
  const practices = passed.length ? await prisma.taskTemplate.findMany({ where: { userId, captureKey: { in: passed.map((p) => p.key) } }, select: { id: true, captureKey: true } }) : [];
  const undone = new Set(events.filter((e) => isUndoKey(e.dedupeKey)).map((e) => (e.dedupeKey as string).slice(5)));
  for (const day of days) {
    const evs = events.filter((e) => keyOfDateColumn(e.day) === day && !isUndoKey(e.dedupeKey) && !undone.has(e.id));
    const insts = instances.filter((i) => keyOfDateColumn(i.day) === day);
    const moveMinutes: number[] = records.flatMap((r) => (keyOfDateColumn(r.day) === day && sessionMoves(r) ? [Math.min(MOMENTUM.EX_SESSION_MINUTES_CAP, r.durationMin)] : []));
    let fullTasks = 0;
    const fullTemplates: string[] = [];
    const links: { at: Date; estEff: number }[] = [];
    for (const e of evs) {
      if (e.source === "WORKOUT") {
        const m = sessionMin.get(e.sourceId ?? "") ?? minutesOfReceipt(e.receipt);
        if (Number.isFinite(m)) moveMinutes.push(Math.min(MOMENTUM.EX_SESSION_MINUTES_CAP, m));
        continue;
      }
      if (e.source !== "TASK") continue;
      const t = e.templateId ? tpl.get(e.templateId) : undefined;
      // Proof of work (P23, forward only): from PROOF_LAUNCH_DAY an EXERCISE tick moves only with its minutes reported.
      if (t?.category === "EXERCISE" && exerciseMinutesCount(e.receipt as Receipt | null)) {
        const m = minutesOfReceipt(e.receipt);
        if (Number.isFinite(m)) moveMinutes.push(m);
      }
      const full = e.sink === "TRACK" && kOf(e.receipt) >= 1 - 1e-9;
      if (!full) continue;
      fullTasks += 1;
      if (e.templateId) fullTemplates.push(e.templateId);
      const inst = e.sourceId ? instOf.get(e.sourceId) : undefined;
      if (t && inst && LINK_SOURCES.has(inst.source)) links.push({ at: e.occurredAt, estEff: estEff(t.estMinutes, t.machineMinutes) });
    }
    const ideaRows = evs.filter((e) => e.source === "IDEA_CREATE");
    out.set(day, {
      day,
      doneTemplates: new Set([...insts.filter((i) => ANY_DONE.has(i.status)).map((i) => i.templateId), ...practices.filter((t) => passed.some((p) => p.day === day && p.key === t.captureKey)).map((t) => t.id)]),
      walkLinked: new Set(insts.filter((i) => i.source === "auto:workout" && ANY_DONE.has(i.status)).map((i) => i.templateId)),
      moveMinutes,
      fullTasks,
      fullTemplates,
      reviews: reviewsOn(
        day,
        reviews.filter((r) => keyOfDateColumn(r.day) === day).map((r) => ({ sourceId: r.sourceId, answers: r._count._all }))
      ),
      ideas: ideaRows.filter((e) => e.countsForStreak).length,
      ideaDomains: ideaRows.flatMap((e) => {
        const d = domainOf.get(e.sourceId ?? "");
        return d ? [d] : [];
      }),
      checkpoints: new Set(
        logs.filter((l) => keyOfDateColumn(l.day) === day).flatMap((l) => {
          const m = CHECKPOINT_LOG_RE.exec(l.measureKey);
          return m ? [m[1]] : [];
        })
      ),
      links,
    });
  }
  return out;
}

const EMPTY_PLAN: PlanFacts = { hasRoadmap: false, practices: [], checkpoints: [], adds: [] };

/** The PLAN slot's roadmap facts: practices and steps of STARTED milestones of ACTIVE roadmaps, and this week's open CHECKPOINT and ADD quests. */
async function readPlanFacts(userId: string, day: DayKey): Promise<PlanFacts> {
  const roadmaps = await prisma.roadmap.findMany({ where: { userId, status: "ACTIVE" }, select: { id: true, slot: true } });
  if (roadmaps.length === 0) return EMPTY_PLAN;
  const ids = roadmaps.map((r) => r.id);
  const seatOf = new Map(roadmaps.map((r) => [r.id, r.slot ?? 99]));
  const monday = weekStartKeyOf(day);
  const [milestones, weeks, logs, ideaRows] = await Promise.all([
    prisma.roadmapMilestone.findMany({
      where: { roadmapId: { in: ids }, status: "STARTED" },
      select: { roadmapId: true, items: { where: { kind: { in: ["PRACTICE", "STEP"] }, templateId: { not: null }, decision: { not: "REMOVED" } }, select: { kind: true, ord: true, templateId: true } } },
    }),
    prisma.roadmapQuestWeek.findMany({ where: { userId, roadmapId: { in: ids }, weekStart: dateColumn(monday), state: "OPEN" }, select: { roadmapId: true, quests: true } }),
    prisma.roadmapReading.findMany({
      where: { userId, source: "SELF", measureKey: { startsWith: CHECKPOINT_LOG_PREFIX }, day: { gte: dateColumn(monday), lte: dateColumn(day) } },
      select: { measureKey: true, day: true },
    }),
    prisma.activityEvent.findMany({ where: { userId, source: "IDEA_CREATE", day: { gte: dateColumn(monday), lte: dateColumn(day) } }, select: { sourceId: true, day: true } }),
  ]);
  const practices: PlanPractice[] = milestones.flatMap((m) =>
    m.items.flatMap((i) => (i.templateId ? [{ templateId: i.templateId, roadmapId: m.roadmapId, seat: seatOf.get(m.roadmapId) ?? 99, ord: i.ord, role: i.kind === "STEP" ? ("STEP" as const) : ("PRACTICE" as const) }] : []))
  );
  const specs = weeks.flatMap((w) => (Array.isArray(w.quests) ? (w.quests as unknown as { kind?: string }[]) : []).map((q) => ({ roadmapId: w.roadmapId, q })));
  const cps = specs.filter((s) => s.q.kind === "CHECKPOINT").map((s) => ({ roadmapId: s.roadmapId, q: s.q as unknown as CheckpointQuestSpec }));
  const adds = specs.filter((s) => s.q.kind === "ADD").map((s) => ({ roadmapId: s.roadmapId, q: s.q as unknown as AddQuestSpec }));
  const logDays = new Map<string, DayKey[]>();
  for (const l of logs) {
    const m = CHECKPOINT_LOG_RE.exec(l.measureKey);
    if (m) logDays.set(m[1], [...(logDays.get(m[1]) ?? []), keyOfDateColumn(l.day)]);
  }
  const domainIds = [...new Set(adds.flatMap((a) => a.q.domainIds ?? []))];
  const ideaIds = [...new Set(ideaRows.flatMap((r) => (r.sourceId ? [r.sourceId] : [])))];
  const [domains, ideas] = await Promise.all([
    domainIds.length ? prisma.domain.findMany({ where: { id: { in: domainIds } }, select: { id: true, name: true } }) : Promise.resolve([]),
    ideaIds.length && domainIds.length ? prisma.idea.findMany({ where: { id: { in: ideaIds }, domainId: { in: domainIds } }, select: { id: true, domainId: true } }) : Promise.resolve([]),
  ]);
  const nameOf = new Map(domains.map((d) => [d.id, d.name]));
  const domainOfIdea = new Map(ideas.map((i) => [i.id, i.domainId]));
  const ideaDays = ideaRows.flatMap((r) => {
    const d = domainOfIdea.get(r.sourceId ?? "");
    return d ? [{ domainId: d, day: keyOfDateColumn(r.day) }] : [];
  });
  return {
    hasRoadmap: true,
    practices,
    checkpoints: cps.map(({ roadmapId, q }) => ({
      itemLineageId: q.itemLineageId,
      roadmapId,
      seat: seatOf.get(roadmapId) ?? 99,
      ord: q.ord,
      label: q.label,
      open: q.from <= day && day <= q.to && !(logDays.get(q.itemLineageId) ?? []).some((d) => d >= q.from && d <= day),
    })),
    adds: adds.map(({ roadmapId, q }) => {
      const ids2 = q.domainIds ?? [];
      const names = ids2.map((id) => nameOf.get(id)).filter((n): n is string => !!n);
      const added = ideaDays.filter((x) => ids2.includes(x.domainId) && x.day >= q.from && x.day <= day).length;
      return {
        roadmapId,
        seat: seatOf.get(roadmapId) ?? 99,
        ord: q.ord,
        domainIds: [...ids2],
        domainLabel: names.length === 0 ? "your roadmap" : names.length <= 2 ? names.join(" or ") : `${names[0]} or ${plural(names.length - 1, "other")}`,
        // A Domain deleted since takes no card.
        open: names.length > 0 && q.from <= day && day <= q.to && added < (Number(q.count) || 1),
      };
    }),
  };
}

/** A habit or an open task anywhere on the personal Board (one not due today is on no lane), or a main goal. */
async function hasSomethingToDo(userId: string): Promise<boolean> {
  const [task, goal, year] = await Promise.all([
    prisma.taskTemplate.findFirst({ where: { userId, archivedAt: null, kind: { in: ["TASK", "HABIT"] }, OR: [{ recurrence: { not: null } }, { completedAt: null }], ...PERSONAL_BOARD }, select: { id: true } }),
    prisma.goalPlan.findFirst({ where: { userId, mainAt: { not: null }, archivedAt: null }, select: { id: true } }),
    prisma.yearGoal.findFirst({ where: { userId, state: "LIVE" }, select: { id: true } }).catch(() => null),
  ]);
  return task !== null || goal !== null || year !== null;
}

/** The default store: Prisma, the personal Board (loadTodayBoard with PERSONAL_SCOPE) and the roadmap tables, read only. */
export const prismaMomentumStore: MomentumStore = {
  async events(userId, q) {
    const day = dayRange(q.from, q.to);
    const rows = await prisma.activityEvent.findMany({
      where: {
        userId,
        source: { in: [...q.sources] },
        ...(day ? { day } : {}),
        ...(q.keyPrefixes && q.keyPrefixes.length > 0 ? { OR: q.keyPrefixes.map((p) => ({ dedupeKey: { startsWith: p } })) } : {}),
      },
      select: ROW_SELECT,
      orderBy: [{ day: "asc" }, { occurredAt: "asc" }, { id: "asc" }],
    });
    return rows.map(rowOf);
  },

  async units(userId, from, to) {
    const rows = await prisma.$queryRaw<{ day: Date; units: number }[]>`
      SELECT "day",
             COALESCE(SUM(CASE WHEN "countsForStreak" AND "source" IN (${Prisma.join([...MOMENTUM_STREAK_SOURCES])}) THEN 1 WHEN "source" = 'UNDO' THEN -1 ELSE 0 END), 0)::int AS units
      FROM "ActivityEvent"
      WHERE "userId" = ${userId} AND "day" >= ${from}::date AND "day" <= ${to}::date AND "source" IN (${Prisma.join([...MOMENTUM_STREAK_SOURCES, "UNDO"])})
      GROUP BY "day"
    `;
    return new Map(rows.map((r) => [keyOfDateColumn(r.day), Number(r.units)]));
  },

  async branchXp(userId, from) {
    const [rows, roadmapTemplates] = await Promise.all([
      prisma.$queryRaw<{ day: Date; source: string; templateId: string | null; xp: number; category: string | null }[]>`
        SELECT e."day", e."source", e."templateId", COALESCE(SUM(e."xp"), 0)::float8 AS xp, MAX(t."category") AS category
        FROM "ActivityEvent" e
        LEFT JOIN "TaskTemplate" t ON t."id" = e."templateId"
        WHERE e."userId" = ${userId} AND e."sink" = 'TRACK' AND e."day" >= ${from}::date
          AND e."source" IN ('TASK', 'UNDO', 'WORKOUT', 'PR', 'MILESTONE', 'CHECKPOINT', 'PLAN_WEEK')
        GROUP BY e."day", e."source", e."templateId"
      `,
      prisma.$queryRaw<{ templateId: string }[]>`
        SELECT DISTINCT i."templateId"
        FROM "RoadmapItem" i
        JOIN "RoadmapMilestone" m ON m."id" = i."milestoneId"
        JOIN "Roadmap" r ON r."id" = m."roadmapId"
        WHERE r."userId" = ${userId} AND i."templateId" IS NOT NULL AND i."kind" IN ('PRACTICE', 'STEP')
      `.catch((err: unknown) => {
        if (!isMissingRoadmapTable(err)) throw err;
        return [] as { templateId: string }[];
      }),
    ]);
    const roadmap = new Set(roadmapTemplates.map((r) => r.templateId));
    return rows.map((r) => ({
      day: keyOfDateColumn(r.day),
      source: r.source,
      templateId: r.templateId,
      xp: Number(r.xp),
      category: r.category,
      roadmapTemplate: !!r.templateId && roadmap.has(r.templateId),
    }));
  },

  dayFacts: readDayFacts,
  checkedIn: checkedOn,

  async restDays(userId, from, to) {
    const rows = await prisma.restDay
      .findMany({ where: { userId, day: { gte: dateColumn(from), lte: dateColumn(to) } }, select: { day: true, kind: true, declaredAt: true, cancelledAt: true } })
      .catch((err: unknown) => {
        // A Duty launch day set before life_duty is applied reads no rest (rest-rules isMissingRestDayTable), as the board does.
        if (!isMissingRestDayTable(err)) throw err;
        return [] as { day: Date; kind: string; declaredAt: Date; cancelledAt: Date | null }[];
      });
    return rows.map((r) => ({ day: keyOfDateColumn(r.day), kind: r.kind, declaredAt: r.declaredAt, cancelledAt: r.cancelledAt }));
  },

  async movedDays(userId, from, to) {
    const rows = await prisma.exerciseSession
      .findMany({ where: { userId, day: { gte: dateColumn(from), lte: dateColumn(to) }, kind: { in: EXERCISE_KINDS.filter((k) => k !== "WALK") }, durationMin: { gte: MOVED_DAY_MIN } }, select: SESSION_FACTS })
      .catch((err: unknown) => {
        console.error("[momentum] exercise records unreadable; only what the ledger holds makes a day", err);
        return [];
      });
    return new Set(rows.filter(movesDay).map((r) => keyOfDateColumn(r.day)));
  },

  async questSources(userId, day, now) {
    const monday = weekStartKeyOf(day);
    // P32: the week's calibrated sizes, null at once (no read) while no calibration can be in force.
    const [data, effortRows, plan, sizes] = await Promise.all([
      loadTodayBoard(userId, day, now, PERSONAL_SCOPE),
      prisma.activityEvent.findMany({
        where: { userId, track: "BODY", day: { gte: dateColumn(monday), lte: dateColumn(day) }, source: { in: ["TASK", "UNDO", "WORKOUT"] } },
        select: { id: true, source: true, templateId: true, receipt: true, dedupeKey: true },
      }),
      readPlanFacts(userId, day).catch((err: unknown) => {
        if (!isMissingRoadmapTable(err)) console.error("[momentum] the roadmap's plan facts failed; the plan quest falls back", err);
        return EMPTY_PLAN;
      }),
      readQuestSizes(userId, day, now),
    ]);
    const tplIds = [...new Set(effortRows.flatMap((r) => (r.source === "TASK" && r.templateId ? [r.templateId] : [])))];
    const cats = tplIds.length ? await prisma.taskTemplate.findMany({ where: { id: { in: tplIds } }, select: { id: true, category: true } }) : [];
    const catOf = new Map(cats.map((c) => [c.id, c.category]));
    // On the read's own clock: a task deferred until later is off the board, so never a quest (task-decisions.ts).
    const board = buildBoard(data, [], now.getTime());
    const candidates = questCandidatesOf([...board.must, ...board.todayRows, ...board.anytime], data.ledger.today, day, await mainYearOf(userId, day));
    return {
      day,
      candidates,
      ...(candidates.length === 0 && !(await hasSomethingToDo(userId)) ? { bare: true as const } : {}),
      weekEffortMinutes: weekEffortOf(effortRows.map((r) => ({ ...r, receipt: r.receipt as unknown, category: r.templateId ? (catOf.get(r.templateId) ?? null) : null }))),
      reviewsDue: data.dueNow ?? 0,
      ...(data.dueNow === null ? { dueUnread: true as const } : {}),
      plan,
      ...(sizes ? { sizes } : {}),
    };
  },

  async level(userId, now, fresh) {
    return fresh ? levelOf(await readLevelXp(userId, now)).level : (await loadLevel(userId)).level;
  },

  async hasRoadmap(userId) {
    try {
      return (await prisma.roadmap.findFirst({ where: { userId, status: "ACTIVE" }, select: { id: true } })) !== null;
    } catch (err) {
      if (!isMissingRoadmapTable(err)) throw err;
      return false;
    }
  },

  async goalSince(userId, since) {
    // A step of the year's main goal was put on the day since.
    const began = await prisma.taskTemplate.findMany({ where: { userId, captureKey: { startsWith: YEAR_TASK_PREFIX }, createdAt: { gte: since }, archivedAt: null, category: { not: "EXERCISE" } }, select: { captureKey: true } });
    const main = began.length > 0 ? await mainYearOf(userId, todayKey(since)) : null;
    if (began.some((b) => mainWork(b.captureKey, main))) return true;
    const t = await prisma.taskTemplate.findFirst({
      where: { userId, captureKey: { startsWith: GOAL_TASK_PREFIX, endsWith: ":p" }, archivedAt: null, completedAt: null, category: { not: "EXERCISE" } },
      select: { captureKey: true, createdAt: true },
    });
    if (!t) return false;
    if (t.createdAt >= since) return true;
    const goalId = goalTaskOf(t.captureKey)?.goalId;
    return goalId !== undefined && (await prisma.goalPlan.findFirst({ where: { id: goalId, userId, mainAt: { gte: since } }, select: { id: true } })) !== null;
  },

  async suspects(userId, day, now, since, inForce, first) {
    const idsOf = (qs: readonly Quest[]) => qs.flatMap((q) => (q.kind === "TEMPLATE" ? [q.templateId] : []));
    const ids = [...idsOf(inForce), ...idsOf(first)];
    const cards = inForce.some((q) => q.kind === "REVIEWS");
    const onRoadmap = inForce.some((q) => q.kind === "CHECKPOINT" || q.kind === "ADD");
    const [templates, skipped, due, asked, plan] = await Promise.all([
      ids.length ? prisma.taskTemplate.findMany({ where: { userId, id: { in: ids }, archivedAt: null }, select: { id: true, updatedAt: true } }) : [],
      ids.length ? prisma.taskInstance.findMany({ where: { userId, templateId: { in: ids }, day: dateColumn(day), status: "SKIPPED" }, select: { templateId: true } }) : [],
      cards ? prisma.idea.count({ where: { isArchived: false, dueDate: { lte: dueCutoff(now) } } }) : 0,
      cards ? prisma.activityEvent.groupBy({ by: ["sourceId"], where: { userId, day: dateColumn(day), source: "REVIEW" }, _count: { _all: true } }) : [],
      onRoadmap ? readPlanFacts(userId, day) : EMPTY_PLAN,
    ]);
    const there = new Map(templates.map((t) => [t.id, t.updatedAt]));
    const off = (id: string): boolean => !there.has(id) || skipped.some((s) => s.templateId === id);
    const answered = reviewsOn(day, asked.map((r) => ({ sourceId: r.sourceId, answers: r._count._all })));
    const maybe = (q: Quest): boolean => {
      if (q.kind === "TEMPLATE") return off(q.templateId) || there.get(q.templateId)! >= since;
      if (q.kind === "REVIEWS") return answered + due < q.count;
      if (q.kind === "CHECKPOINT") return !plan.checkpoints.some((k) => k.itemLineageId === q.itemLineageId && k.open);
      return q.kind === "ADD" && !plan.adds.some((a) => a.open && a.domainIds.some((d) => q.domainIds.includes(d)));
    };
    return new Set([...inForce.filter(maybe), ...first.filter((q) => q.kind === "TEMPLATE" && !off(q.templateId))].map((q) => q.slot));
  },

  async roadmapPay(userId, from) {
    const [milestones, items, logs] = await Promise.all([
      prisma.roadmapMilestone.findMany({
        where: { roadmap: { userId }, reachedDay: { gte: dateColumn(from) } },
        select: { lineageId: true, roadmapId: true, title: true, reachedDay: true, startedDay: true, feasibility: true, roadmap: { select: { track: true } } },
      }),
      prisma.roadmapItem.findMany({
        where: { kind: "CHECKPOINT", milestone: { roadmap: { userId } } },
        select: { lineageId: true, label: true, createdAt: true, milestone: { select: { roadmapId: true, startedDay: true, roadmap: { select: { track: true } } } } },
      }),
      prisma.roadmapReading.findMany({ where: { userId, source: "SELF", measureKey: { startsWith: CHECKPOINT_LOG_PREFIX } }, select: { measureKey: true, day: true } }),
    ]);
    const firstLog = new Map<string, DayKey>();
    for (const l of logs) {
      const m = CHECKPOINT_LOG_RE.exec(l.measureKey);
      if (!m) continue;
      const d = keyOfDateColumn(l.day);
      const cur = firstLog.get(m[1]);
      if (!cur || d < cur) firstLog.set(m[1], d);
    }
    const byItem = new Map<string, CheckpointFact>();
    for (const i of [...items].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
      const logged = firstLog.get(i.lineageId);
      if (!logged) continue;
      const started = i.milestone.startedDay ? keyOfDateColumn(i.milestone.startedDay) : null;
      const cur = byItem.get(i.lineageId);
      byItem.set(i.lineageId, {
        itemLineageId: i.lineageId,
        roadmapId: i.milestone.roadmapId,
        label: i.label,
        track: trackOr(i.milestone.roadmap.track, "CRAFT"),
        firstLogDay: logged,
        startedDay: cur?.startedDay != null && (started == null || cur.startedDay < started) ? cur.startedDay : (started ?? cur?.startedDay ?? null),
      });
    }
    return {
      milestones: milestones.flatMap((m) => {
        if (!m.reachedDay) return [];
        const notes = (m.feasibility as { notes?: unknown } | null)?.notes;
        return [
          {
            lineageId: m.lineageId,
            roadmapId: m.roadmapId,
            title: m.title,
            track: trackOr(m.roadmap.track, "CRAFT"),
            reachedDay: keyOfDateColumn(m.reachedDay),
            startedDay: m.startedDay ? keyOfDateColumn(m.startedDay) : null,
            held: Array.isArray(notes) && notes.includes(HELD_AT_START),
          },
        ];
      }),
      checkpoints: [...byItem.values()],
    };
  },

  collectFacts: readCollectFacts,
  goalFacts: readGoalFacts,

  async claim(userId, claims, now) {
    if (claims.length === 0) return [];
    const data = claims.map((c) => activityData(userId, { source: "COLLECT", sink: "NONE", day: c.day, occurredAt: now, xp: 0, qty: c.qty, countsForStreak: false, detail: c.title, dedupeKey: gotKey(c.id) }) as Prisma.ActivityEventCreateManyInput);
    try {
      const rows = await prisma.activityEvent.createManyAndReturn({ data, skipDuplicates: true, select: { dedupeKey: true } });
      const fresh = new Set(rows.map((r) => r.dedupeKey));
      return claims.filter((c) => fresh.has(gotKey(c.id))).map((c) => c.id);
    } finally {
      invalidate("activity");
    }
  },

  async prefs(userId) {
    try {
      return await prisma.userPrefs.findUnique({ where: { userId }, select: { nudge: true, flameSkin: true } });
    } catch (err) {
      // Before the momentum migration the columns are missing: read as never chosen.
      console.error("[momentum] UserPrefs.nudge/flameSkin unreadable; reading the defaults", err);
      return null;
    }
  },

  async savePrefs(userId, patch) {
    const data: { nudge?: string | null; flameSkin?: string | null } = {};
    if (patch.nudge !== undefined) data.nudge = patch.nudge;
    if (patch.flameSkin !== undefined) data.flameSkin = patch.flameSkin;
    await prisma.userPrefs.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  },

  async commit(userId, w) {
    const ops: Prisma.PrismaPromise<unknown>[] = [];
    if (w.lock) ops.push(lifeLockOp(userId));
    for (const g of w.guards) ops.push(prisma.$executeRaw(guardSql(userId, g)));
    for (const e of w.events) ops.push(activityOp(userId, e));
    for (const m of w.mints) ops.push(...mintLifeMasteryOps(userId, m));
    try {
      await prisma.$transaction(ops);
    } finally {
      invalidateActivity(...w.events, ...w.mints.map(() => ({ source: "MP_MINT" as const, sink: "NONE" as const })));
      if (w.mints.length > 0) invalidate("progress", "life", "activity");
    }
  },
};
