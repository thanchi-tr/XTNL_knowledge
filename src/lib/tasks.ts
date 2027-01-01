import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { cached, invalidate } from "./cache";
import { dueCutoff } from "./due";
import { activityOp, isDuplicateActivity, recordActivity } from "./activity";
import {
  addDays,
  dateColumn,
  dayKeyOf,
  dayStartOf,
  keyOfDateColumn,
  monthKeyOf,
  todayKey,
  weekStartKeyOf,
  type DayKey,
} from "./life-day";
import {
  CAPTURE_BATCH_MAX,
  CAPTURE_UNDO_MS,
  completesItself,
  type ActivitySource,
  type AutoMetric,
  type Band,
  type BoardPlace,
  type CaptureSource,
  type Category,
  type DueKind,
  type GradeSource,
  type Horizon,
  type InstanceSource,
  type InstanceStatus,
  type KrMetric,
  type ParsedCapture,
  type Receipt,
  type Sink,
  type StepShare,
  type TaskKind,
  type Track,
} from "./life-types";
import type { Attribute } from "@prisma/client";
import { SIZING_PENDING_MS, isGradeFrozen, normTitleOf, sizeLexically, titleMatchesKey } from "./life-lexicon";
import {
  EST_MINUTES_MAX,
  SIZING_MAX_ATTEMPTS,
  clampBandOverride,
  estEff,
  isTrack,
  receiptCritOf,
  selfRatingOpen,
  selfRatingOpensOn,
  toBand,
} from "./life-grade";
import { AWAY_KEY_PREFIX, critKey, momentumLaunchDay, momentumLive } from "./momentum";
import { momentumRoll } from "./momentum-roll";
import { loadNotes } from "./brain-server";
import { wantsAnswer } from "./note-card";
import { cleanCaptureKey, isNoteLine, matchParentGoal, parseCapture, type CaptureSpan } from "./capture-parse";
import { saveFailureOf } from "./db-unavailable";
import type { GoalProgressRow } from "./goals";
import { captureShapeOf } from "./capture-shape";
import { doneNowAsksTick, doneNowMatchOf, doneNowRefusalOf, doneNowTickOf, type DoneNowTick, type TickedRow } from "./done-now";
import type { CelebrationEvent } from "./celebration-types";
import { MUST_CAP_LINE, mustCapOf, mustNoteOf, restoredMustNoteOf, type MustNote } from "./daily-quests";
import { SIDE_CAP_LINE, SIDE_KEY_PREFIX, SIDE_OPEN_MAX, isSideDetectorKey, isSideQuestKey, sideExpiredOn, sideTagKeyOf, type SideNote } from "./side-quests";
import { occursOn } from "./recurrence";
import { statedGoalMp } from "./life-economy";
import { MAKEUP_RESTORE_EVERY_DAYS, dutyLaunchDay, freezeUseKey, isDutyLaunched, newLifeSettingsData } from "./duty-economy";
import { HELD_SOURCES } from "./streak-curve";
import { heldDaysOf, parsePendingChange, withNext, withoutNext, type DutyTemplate, type PendingNext, type RestRow } from "./duty-rule";
import {
  MAKE_UP_UNDO_ELSEWHERE,
  dutyBoardOf,
  isSettledDayFor,
  needsSettledGuard,
  planClarifyRule,
  planRuleEdit,
  settledTickMessage,
  settledUndoMessage,
  tickRefusalOf,
  yesterdayMustsOf,
  type DutyBoardFacts,
  type OwedRow,
  type RuleEdit,
  type RuleEditPlan,
  type RuleRow,
  type RuleWrite,
} from "./duty-plan";
import { DUTY_READ_AHEAD_DAYS, DUTY_READ_BACK_DAYS, withOwedProof, type DutyBoard, type MustCover, type SettledFact } from "./duty-view";
import { REVIEWS_SQL } from "./recall-score";
import { readRestTokenSummary } from "./rest-tokens-server";
import { isMissingRestDayTable } from "./rest-rules";
import { loadRoadmapGoalSeries } from "./roadmap-readings";
import { loadTaskStyles } from "./task-style-server";
import { isMissingSubtaskTable, loadSubtasks } from "./subtasks-server";
import { STEPS_NOT_READY, isPartPaid, nextTicks, paidByStepsOf, paidShareOf, partPaidRefusal, restShareOf, stepPayOf, stepsAllowed, wholeTickReceipt } from "./subtasks";
import { GOAL_TASK_PREFIX, goalTaskOf, goalWorkOf, isGoalTaskKey } from "./goal-day";
import { yearTaskOf } from "./year-goal";
import { headShares, loadHeads, type Heads } from "./head-start-server";
import { isMissingRoadmapTable, isRoadmapCaptureKey, isSupersededRow, type PositionRow } from "./roadmap-types";
import { PERSONAL_BOARD, WORK_CLARIFY_REFUSAL, WORK_NO_SIZE, workClarifyAllowed, workKindRefusalOf, type BoardScope } from "./work-boards";
import { templateDecisionsOf, untilLabelOf, type TemplateDecisions } from "./task-decisions";
import {
  PROOF_MINUTES_REFUSAL,
  TIMER_GONE,
  TIMER_OTHER_DAY,
  groupMinutesOf,
  groupTimerOf,
  pagesGated,
  pagesQtyOf,
  pagesRefusalOf,
  pagesTargetOf,
  proofGated,
  proofRefusalOf,
  segmentsWith,
  sessionForTick,
  tickPagesOf,
  tickWallOf,
  timerBelongsTo,
  timerGroupsOf,
  type ProofFacts,
  type ProofKind,
  type SessionRow,
  type TickProofInput,
} from "./proof";
import { closeSessionOps, countSessionOps, loadBoardProof, readCompletionProof, type CompletionProof } from "./task-sessions-server";
import { loadStreakFacts } from "./streak-mult-server";
import type { BoardStreak } from "./streak-mult";
import {
  DEADLINE_LOOKAHEAD_DAYS,
  EpochSet,
  HISTORY_DAYS,
  PLACE_DONE_TODAY,
  boardStreakOptionsOf,
  STUDY_METRICS,
  UNDO_WINDOW_MS,
  buildBoard,
  canUndo,
  completionBlockOf,
  describeTemplate,
  goalMetricOf,
  goalProgressQty,
  groupKeyOf,
  horizonFor,
  isDoneStatus,
  lastDoneOf,
  linkedTickPlanOf,
  momentumFactsOf,
  moveBlockOf,
  paidIntroOf,
  placeOf,
  placementOf,
  planAutoCompletions,
  planCompletion,
  planStreakOf,
  roadmapGoalIdsOf,
  ruleOf,
  shortDate,
  statsFor,
  streakDaysFor,
  taskEventInput,
  timingOf,
  undoEventInput,
  weekdayName,
  type BoardData,
  type BoardInstance,
  type BoardMomentum,
  type BoardTemplate,
  type DayLedger,
  type InboxChoice,
  type LedgerCompletion,
  type MomentumFacts,
  type PaidRecord,
  type PlanMomentum,
  type TemplateStats,
} from "./today-board";

export type { InboxChoice } from "./today-board";

/**
 * The task engine's server side: capture, completion, undo, skip, and the
 * Today board's one read wave.
 *
 * ── Shape of every write ─────────────────────────────────
 * One read wave (independent reads issued together), then one
 * `$transaction([...])` array: the instance, its ledger row and the template
 * touch-ups commit or fail together. There is no interactive transaction —
 * each round trip costs 160-800 ms here, and an array needs none of them to
 * be sequential. Idempotency comes from unique keys rather than from reading
 * first: a TASK row's dedupe key is `task:<tpl>:<day>:<slot>:<attempt>`, the
 * instance is unique on (template, day, slot), and a P2002 on either means
 * the tick is already recorded, so the stored receipt is returned. A double
 * tap therefore writes one row.
 *
 * ── Concurrent completions ───────────────────────────────
 * A price reads the day's ledger (the knee base, repeat decay, the INTRO
 * count), so two completions priced against the same read would both pay
 * as if first — N parallel ticks could pay N full prices past the knee's
 * 300 a day. Each completion's array therefore opens with a per-user
 * advisory lock (transaction-scoped: it releases at commit) and a guard
 * that fails the transaction, by a division by zero, if the day's knee rows
 * are not the ones the price was read against (or a one-off was completed
 * meanwhile). A failed guard re-reads and re-prices, a few times at most.
 * Completions are therefore serial per player, each priced against every
 * one before it, and the day always totals g(ΣR) — still one array, still
 * no interactive transaction.
 *
 * ── Prices ───────────────────────────────────────────────
 * Every completion is priced by `planCompletion` in today-board.ts against
 * the day's ledger as read in the same wave, which is the same function and
 * the same inputs the board used to print the row's '≈ N XP'. Past rows are
 * never repriced; an undo is a new, negating row.
 *
 * ── Instances are lazy ───────────────────────────────────
 * Nothing here pre-creates an expected occurrence. A TaskInstance exists
 * only once someone acts on it (a tick, a skip) or, from M2, once
 * settlement judges it. What is due is a pure function of the rule and the
 * day (recurrence.ts), evaluated on read.
 */

export type LifeResult<T> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): LifeResult<T> => ({ ok: true, value });
const fail = <T>(error: string): LifeResult<T> => ({ ok: false, error });

// ── Rows ──────────────────────────────────────────────────────────────────

const TEMPLATE_SELECT = {
  id: true,
  title: true,
  normTitle: true,
  kind: true,
  inbox: true,
  recurrence: true,
  startDay: true,
  dueDay: true,
  dueKind: true,
  planDay: true,
  horizon: true,
  parentId: true,
  krMetric: true,
  krTarget: true,
  krUnit: true,
  compulsory: true,
  compulsoryOnRest: true,
  pendingChange: true,
  intrinsic: true,
  mvv: true,
  mvvMinutes: true,
  autoMetric: true,
  autoTarget: true,
  track: true,
  category: true,
  band: true,
  lexicalBand: true,
  aiBand: true,
  bandOverride: true,
  bandOverrideAt: true,
  estMinutes: true,
  machineMinutes: true,
  composition: true,
  gradeSource: true,
  gradeConfidence: true,
  gradeBasis: true,
  gradeModel: true,
  gradePromptVersion: true,
  gradeAttempts: true,
  gradeFrozenAt: true,
  note: true,
  completedAt: true,
  archivedAt: true,
  createdAt: true,
  sortOrder: true,
  goalMp: true,
  closedScore: true,
  // Roadmap (F16 seam 3): a roadmap goal is 'rm:<milestoneId>', its practices and steps 'rm:<id>:p<i>' / ':s<i>'.
  captureKey: true,
  // Work tabs (2026-10-12): null on the personal Board; a work task's ticks take the game-free path (completeWorkCore).
  boardId: true,
  // Defer (2026-10-13, task-decisions.ts): off the board until this instant; a past value reads as none.
  deferUntil: true,
} satisfies Prisma.TaskTemplateSelect;

/** What every template read selects. Exported for duty.ts (the make-up's pricing read). */
export { TEMPLATE_SELECT };

export type TemplateRow = Prisma.TaskTemplateGetPayload<{ select: typeof TEMPLATE_SELECT }>;

const INSTANCE_SELECT = {
  id: true,
  templateId: true,
  day: true,
  slot: true,
  status: true,
  source: true,
  xpPaid: true,
  repaired: true,
} satisfies Prisma.TaskInstanceSelect;

type InstanceRow = Prisma.TaskInstanceGetPayload<{ select: typeof INSTANCE_SELECT }>;

const asBand = (s: string | null | undefined): Band => toBand(s);
const asTrack = (s: string | null | undefined): Track => (isTrack(s) ? s : "DUTY");
const keyOrNull = (d: Date | null): DayKey | null => (d ? keyOfDateColumn(d) : null);

/** The strongest attribute in a stored composition, for the row's colour dot. */
function topAttributeOf(composition: Prisma.JsonValue): Attribute | null {
  if (!composition || typeof composition !== "object" || Array.isArray(composition)) return null;
  let best: Attribute | null = null;
  let weight = 0;
  for (const [attribute, w] of Object.entries(composition)) {
    if (typeof w === "number" && w > weight) {
      best = attribute as Attribute;
      weight = w;
    }
  }
  return best;
}

export function toBoardTemplate(r: TemplateRow, now: Date): BoardTemplate {
  const age = now.getTime() - r.createdAt.getTime();
  const gradeFrozen = isGradeFrozen(r, now);
  return {
    id: r.id,
    title: r.title,
    normTitle: r.normTitle,
    kind: r.kind as TaskKind,
    inbox: r.inbox,
    recurrence: r.recurrence,
    startDay: keyOfDateColumn(r.startDay),
    dueDay: keyOrNull(r.dueDay),
    dueKind: (r.dueKind as DueKind | null) ?? null,
    planDay: keyOrNull(r.planDay),
    horizon: (r.horizon as Horizon | null) ?? null,
    parentId: r.parentId,
    krMetric: (r.krMetric as KrMetric | null) ?? null,
    krTarget: r.krTarget,
    krUnit: r.krUnit,
    compulsory: r.compulsory,
    // M2: 'Even on rest days' (the drawer's pill; ruleOn reads it per day).
    compulsoryOnRest: r.compulsoryOnRest,
    intrinsic: r.intrinsic,
    mvv: r.mvv,
    autoMetric: (r.autoMetric as AutoMetric | null) ?? null,
    autoTarget: r.autoTarget,
    track: asTrack(r.track),
    category: r.category as Category,
    band: asBand(r.band),
    lexicalBand: asBand(r.lexicalBand),
    aiBand: r.aiBand ? asBand(r.aiBand) : null,
    bandOverride: r.bandOverride,
    bandOverrideAt: r.bandOverrideAt?.toISOString() ?? null,
    gradeFrozenAt: r.gradeFrozenAt?.toISOString() ?? null,
    estMinutes: r.estMinutes,
    machineMinutes: r.machineMinutes,
    gradeSource: r.gradeSource as GradeSource,
    gradeConfidence: r.gradeConfidence,
    gradeBasis: r.gradeBasis,
    gradeModel: r.gradeModel,
    gradePromptVersion: r.gradePromptVersion,
    gradeAttempts: r.gradeAttempts,
    gradeFrozen,
    // life-lexicon.ts's 'sizing…': a lexical grade minutes old whose one AI
    // call has not landed yet. A renamed title is never sized, so never pending,
    // and neither is a plan-born task ('rm:…'): no model sizes one (decision 50),
    // nor a work tab's task (work-boards.ts: work is never sized).
    sizing:
      r.boardId == null &&
      r.gradeSource === "LEXICAL" &&
      !isRoadmapCaptureKey(r.captureKey) &&
      !isGoalTaskKey(r.captureKey) &&
      // Nor a side quest a detector wrote (P31: 'side:<detector>:…'); a '#side' line is sized like any capture.
      !isSideDetectorKey(r.captureKey) &&
      !gradeFrozen &&
      r.bandOverride === 0 &&
      r.gradeAttempts === 0 &&
      age >= 0 &&
      age <= SIZING_PENDING_MS &&
      titleMatchesKey(r),
    topAttribute: topAttributeOf(r.composition),
    note: r.note,
    completedAt: r.completedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    sortOrder: r.sortOrder,
    goalMp: r.goalMp,
    closedScore: r.closedScore,
    // M2: the rule over time (duty-rule.ts ruleOn reads it per day).
    pendingChange: parsePendingChange(r.pendingChange),
    // Roadmap (F16 seam 3): the capture key, so the board can tell a roadmap row ('rm:…') from the rest.
    captureKey: r.captureKey,
    // Defer (task-decisions.ts): only while it is still ahead of the read; once passed it is just a task again.
    deferUntil: r.deferUntil && r.deferUntil.getTime() > now.getTime() ? r.deferUntil.toISOString() : null,
  };
}

/** A template row as duty-rule.ts reads its rule (ruleOn, expectedOn, mustsDueOn), with what a miss is priced from (P21 review: the freeze state's 'would owe'). */
function dutyTemplateOf(r: TemplateRow): DutyTemplate & { id: string; band: string; bandOverride: number; estMinutes: number; machineMinutes: number } {
  return {
    id: r.id,
    band: r.band,
    bandOverride: r.bandOverride,
    estMinutes: r.estMinutes,
    machineMinutes: r.machineMinutes,
    kind: r.kind,
    recurrence: r.recurrence,
    startDay: keyOfDateColumn(r.startDay),
    dueDay: keyOrNull(r.dueDay),
    dueKind: r.dueKind,
    compulsory: r.compulsory,
    compulsoryOnRest: r.compulsoryOnRest,
    inbox: r.inbox,
    archivedDay: r.archivedAt ? dayKeyOf(r.archivedAt) : null,
    pendingChange: r.pendingChange,
  };
}

function toBoardInstance(i: InstanceRow): BoardInstance {
  return {
    id: i.id,
    templateId: i.templateId,
    day: keyOfDateColumn(i.day),
    slot: i.slot,
    status: i.status as InstanceStatus,
    source: i.source as InstanceSource,
    xpPaid: i.xpPaid,
    // M2: a make-up inside the restore window ('12 days · repaired').
    repaired: i.repaired,
  };
}

// ── The day's ledger, in two queries ──────────────────────────────────────

export interface TaskEventRow {
  id: string;
  day: Date;
  source: string;
  sink: string;
  track: string | null;
  templateId: string | null;
  sourceId: string | null;
  xp: number;
  rawXp: number | null;
  occurredAt: Date;
  dedupeKey: string | null;
  receipt: Prisma.JsonValue;
  normTitle: string | null;
  title: string | null;
  band: string | null;
  bandOverride: number | null;
  /** The template's minutes (est_eff = min(est, 2 × machine)): momentum's chain window reads them on a live day. */
  estMinutes?: number | null;
  machineMinutes?: number | null;
}

export interface DayTotalRow {
  day: Date;
  source: string;
  sink: string;
  n: number;
  /** On a REVIEW group: the day's reviews as the quest counts them (recall-score.ts). Absent: n. */
  reviews?: number;
  /** Rows of this group carrying a rawXp: the knee rows beyond TASK and UNDO. */
  nraw: number;
  xp: number;
  raw: number;
  qty: number | null;
  /** M2: the group's net streak units (streak.ts's CASE: countsForStreak +1, UNDO −1), for the freeze state. */
  units: number;
}

const daysSql = (days: DayKey[]) => Prisma.join(days.map((d) => Prisma.sql`${d}::date`));

/**
 * The day's TASK and UNDO rows, each joined to its template's normTitle,
 * band and minutes: what repeat decay (D), the INTRO count (V) and, on a
 * momentum day, the chain's window read, and what an undo negates.
 */
export function readDayTaskEvents(userId: string, days: DayKey[]): Promise<TaskEventRow[]> {
  return prisma.$queryRaw<TaskEventRow[]>`
    SELECT e."id", e."day", e."source", e."sink", e."track", e."templateId", e."sourceId",
           e."xp", e."rawXp", e."occurredAt", e."dedupeKey", e."receipt",
           t."normTitle", t."title", t."band", t."bandOverride", t."estMinutes", t."machineMinutes"
    FROM "ActivityEvent" e
    LEFT JOIN "TaskTemplate" t ON t."id" = e."templateId"
    WHERE e."userId" = ${userId} AND e."day" IN (${daysSql(days)}) AND e."source" IN ('TASK', 'UNDO')
    ORDER BY e."occurredAt" ASC, e."id" ASC
  `;
}

/** Per day, source and sink: count, Σ xp, Σ rawXp and the DAY_OPEN qty. The knee base, the tiles and the quest read these. */
export function readDayTotals(userId: string, days: DayKey[]): Promise<DayTotalRow[]> {
  return prisma.$queryRaw<DayTotalRow[]>`
    SELECT "day", "source", "sink",
           COUNT(*)::int AS n,
           (${Prisma.raw(REVIEWS_SQL)} FILTER (WHERE "source" = 'REVIEW'))::int AS reviews,
           COUNT("rawXp")::int AS nraw,
           COALESCE(SUM("xp"), 0)::float8 AS xp,
           COALESCE(SUM("rawXp"), 0)::float8 AS raw,
           MAX("qty")::float8 AS qty,
           COALESCE(SUM(CASE WHEN "countsForStreak" THEN 1 WHEN "source" = 'UNDO' THEN -1 ELSE 0 END), 0)::int AS units
    FROM "ActivityEvent"
    WHERE "userId" = ${userId} AND "day" IN (${daysSql(days)})
    GROUP BY "day", "source", "sink"
    ORDER BY "day", "source", "sink"
  `;
}

/**
 * How many rows a day's price reads: every TASK and UNDO row (repeat decay,
 * the INTRO count) and any other row carrying a rawXp (the knee base). The
 * ledger is append-only, so an unchanged count is an unchanged ledger — the
 * completion guard compares against this.
 */
export function kneeRowsOf(day: DayKey, totals: readonly DayTotalRow[]): number {
  return totals
    .filter((r) => keyOfDateColumn(r.day) === day)
    .reduce((s, r) => s + (r.source === "TASK" || r.source === "UNDO" ? r.n : r.nraw), 0);
}

/** Ids of TASK rows an UNDO has negated ('undo:<eventId>'). */
function undoneIds(events: readonly Pick<TaskEventRow, "source" | "dedupeKey">[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.source === "UNDO" && e.dedupeKey?.startsWith("undo:")) out.add(e.dedupeKey.slice(5));
  }
  return out;
}

/**
 * A live TASK row's momentum facts (today-board LedgerMomentum): only a row
 * that rolled qualified (its receipt carries X), so only those chain, count
 * toward a crit's k and toward the 3-a-day cap.
 */
function ledgerMomentumOf(e: TaskEventRow): LedgerCompletion["momentum"] {
  const crit = receiptCritOf(e.receipt);
  if (!crit) return undefined;
  const paidMinutes = (e.receipt as { minutes?: unknown } | null)?.minutes;
  const fallback = typeof paidMinutes === "number" && Number.isFinite(paidMinutes) ? paidMinutes : 30;
  const est = e.estMinutes != null && e.machineMinutes != null ? estEff(e.estMinutes, e.machineMinutes) : fallback;
  return { at: e.occurredAt.toISOString(), estEff: est, crit: crit.crit };
}

/**
 * One day's ledger from the wave's totals and TASK/UNDO rows. On a day
 * momentum is live (momentumLive(day, launchDay)), each qualifying completion
 * also carries its momentum facts; on any other day the ledger is exactly
 * what it always was.
 */
export function ledgerOf(day: DayKey, totals: readonly DayTotalRow[], events: readonly TaskEventRow[], launchDay: DayKey | null = momentumLaunchDay()): DayLedger {
  const tot = totals.filter((r) => keyOfDateColumn(r.day) === day);
  const evs = events.filter((e) => keyOfDateColumn(e.day) === day);
  const undone = undoneIds(evs);
  const live = momentumLive(day, launchDay);
  const completions: LedgerCompletion[] = evs
    .filter((e) => e.source === "TASK" && !undone.has(e.id))
    .map((e) => {
      // The band the row was *paid* as, from its own receipt (paidIntroOf):
      // a later self-rating of its template cannot take it out of today's
      // INTRO count.
      const template = e.band != null ? { band: asBand(e.band), bandOverride: e.bandOverride ?? 0 } : null;
      const momentum = live ? ledgerMomentumOf(e) : undefined;
      return {
        eventId: e.id,
        templateId: e.templateId,
        groupKey: e.normTitle != null ? groupKeyOf({ normTitle: e.normTitle, title: e.title ?? "" }) : `tpl:${e.templateId ?? e.id}`,
        intro: paidIntroOf(e.receipt, template),
        raw: e.rawXp ?? 0,
        xp: e.xp,
        sink: e.sink as Sink,
        ...(momentum ? { momentum } : {}),
      };
    });
  const sum = (pick: (r: DayTotalRow) => number, where: (r: DayTotalRow) => boolean = () => true) =>
    tot.filter(where).reduce((s, r) => s + pick(r), 0);
  const dayOpen = tot.find((r) => r.source === "DAY_OPEN");
  return {
    day,
    rawBefore: sum((r) => r.raw),
    lifeXp: sum((r) => r.xp, (r) => r.sink === "TRACK"),
    completions,
    reviews: sum((r) => r.reviews ?? r.n, (r) => r.source === "REVIEW"),
    reviewXp: sum((r) => r.xp, (r) => r.source === "REVIEW"),
    ideas: sum((r) => r.n, (r) => r.source === "IDEA_CREATE"),
    dayOpenQty: dayOpen?.qty ?? null,
  };
}

/** The TASK row that paid each instance, latest first wins. */
function paidOf(events: readonly TaskEventRow[]): Record<string, PaidRecord> {
  const undone = undoneIds(events);
  const out: Record<string, PaidRecord> = {};
  for (const e of events) {
    if (e.source !== "TASK" || !e.sourceId) continue;
    out[e.sourceId] = {
      eventId: e.id,
      instanceId: e.sourceId,
      receipt: (e.receipt as unknown as Receipt | null) ?? null,
      occurredAt: e.occurredAt.toISOString(),
      xp: e.xp,
      undone: undone.has(e.id),
    };
  }
  return out;
}

// ── Momentum's read (momentum.md §A.1, §A.5, §B.3) ────────────────────────

/**
 * One query, made only on a day momentum is live (the callers gate it on
 * momentumLive): every PERK and RESPEC row (a few dozen at most) and
 * today's QUEST_SET rows (the frozen set and its swaps).
 */
async function readMomentumFacts(userId: string, today: DayKey, now: Date): Promise<MomentumFacts> {
  const rows = await prisma.activityEvent.findMany({
    where: { userId, OR: [{ source: { in: ["PERK", "RESPEC"] } }, { source: "QUEST_SET", day: dateColumn(today) }] },
    select: { source: true, detail: true, occurredAt: true, receipt: true },
  });
  return momentumFactsOf(rows, today, now);
}

const withHeads = <T extends object>(f: T, h: Heads | null): T & { heads?: Record<string, number> } => {
  const heads = headShares(h);
  return heads ? { ...f, heads } : f;
};

/**
 * A completion's momentum context (today-board PlanMomentum) on the server:
 * the facts read in its wave, the tick's own instant, and the sealed roll
 * (momentum-roll momentumRoll over critKey), which is what makes X a server
 * decision that the board never projects.
 */
function planMomentumOf(userId: string, facts: MomentumFacts | null | undefined, now: Date): PlanMomentum | null {
  const launchDay = momentumLaunchDay();
  if (!facts || launchDay == null) return null;
  return {
    launchDay,
    perks: facts.perks,
    frogTemplateId: facts.frogTemplateId,
    ...(facts.heads ? { heads: facts.heads } : {}),
    at: now,
    roll: (day, normTitle, k) => momentumRoll(critKey(userId, day, normTitle, k)),
  };
}

// ── In-process memos that a reset must clear ──────────────────────────────

let memoEpochSeq = 0;
/** Long enough to outlive any process: only invalidateAll() (a reset) drops it. */
const MEMO_EPOCH_TTL_MS = 365 * 86_400_000;

/**
 * An epoch that changes whenever the whole cache is dropped — the resets
 * and re-attribution call invalidateAll(). It is cached with no tags, so an
 * ordinary write never touches it. The memos below are keyed to it, so a
 * reset that deletes DAY_OPEN rows or study completions also forgets that
 * this process wrote them.
 */
function memoEpoch(): Promise<number> {
  return cached("lifeMemoEpoch", [], async () => ++memoEpochSeq, MEMO_EPOCH_TTL_MS);
}

// ── The board read ────────────────────────────────────────────────────────

type BoardCore = Omit<BoardData, "dueNow">;

/** The board core's one read: the board itself, its Duty part (BoardData.duty, M2) and yesterday's open musts (TodayCounts). */
interface BoardCoreRead {
  core: BoardCore;
  duty: DutyBoard;
  yesterdayMusts: number;
}

/** The settlement rows a YesterdaySettled notice reads (duty-view.ts SettledFact). */
const SETTLED_SOURCES = ["DEBT", "FREEZE_EARN", "FREEZE_USE", "FULL_DAY", "REPAIR"];
const FREEZE_SOURCES = ["FREEZE_EARN", "FREEZE_USE"];

async function readBoardCore(userId: string, today: DayKey, now: Date): Promise<BoardCoreRead> {
  const yesterday = addDays(today, -1);
  // M2 reads. Open debts are read whatever the launch says (a rollback of
  // DUTY_LAUNCH_DAY must never strand a debt card, decision 2); the rest,
  // the freezes and the settled facts only once Duty has a launch day.
  const launchDay = dutyLaunchDay();
  const dutyOn = launchDay != null;
  const restoreFrom = dayStartOf(addDays(today, -(MAKEUP_RESTORE_EVERY_DAYS - 1)));
  // Momentum (lane A): the perks and today's frog, read only once momentum is live today (BoardData.momentum).
  const momentumOn = momentumLive(today);
  const [settings, templateRows, instanceRows, totals, events, goalQtyRows, debtRows, restRows, dutyRows, momentumFacts, decisions, restTokens, streak, heads] = await Promise.all([
    prisma.lifeSettings.findUnique({
      where: { userId },
      select: { dailyCapacityMin: true, capacitySetAt: true, settledThroughDay: true, epochDay: true, debtWriteOff: true },
    }),
    prisma.taskTemplate.findMany({
      where: {
        userId,
        archivedAt: null,
        // The personal Board only (work tabs read loadWorkBoardData; work is never in the game's reads).
        ...PERSONAL_BOARD,
        // Open work, anything finished since yesterday began (so it can be
        // seen ticked and undone), and every goal's children for its rollup.
        OR: [{ completedAt: null }, { completedAt: { gte: dayStartOf(yesterday) } }, { parentId: { not: null } }],
      },
      select: TEMPLATE_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    }),
    prisma.taskInstance.findMany({
      where: { userId, day: { gte: dateColumn(addDays(today, -HISTORY_DAYS)) }, template: PERSONAL_BOARD },
      select: INSTANCE_SELECT,
    }),
    // The day before yesterday too: the freeze state reads its streak units (M2).
    readDayTotals(userId, [addDays(today, -2), yesterday, today]),
    readDayTaskEvents(userId, [yesterday, today]),
    // By goal and life day: goalProgress measures as of min(today, due day).
    prisma.activityEvent.groupBy({
      by: ["templateId", "day"],
      where: { userId, source: "GOAL_PROGRESS" },
      _sum: { qty: true },
    }),
    // M2, one query: every open debt with its template, archived ones
    // included (F12's owed cards), and the restores spent in (today − 7,
    // today] — one per template (MAKEUP_RESTORE_EVERY_DAYS).
    prisma.taskInstance.findMany({
      where: { userId, template: PERSONAL_BOARD, OR: [{ debtOpen: true }, { repaired: true, completedAt: { gte: restoreFrom } }] },
      select: {
        id: true,
        templateId: true,
        day: true,
        slot: true,
        debtXp: true,
        debtOpen: true,
        repaired: true,
        completedAt: true,
        template: { select: TEMPLATE_SELECT },
      },
      orderBy: [{ day: "asc" }, { slot: "asc" }],
    }),
    // A launch day set before the life_duty migration is applied (F20's
    // order broken) reads no rest rather than failing the board.
    dutyOn
      ? prisma.restDay
          .findMany({
            where: { userId, day: { gte: dateColumn(addDays(today, -DUTY_READ_BACK_DAYS)), lte: dateColumn(addDays(today, DUTY_READ_AHEAD_DAYS)) } },
            select: { day: true, kind: true, declaredAt: true, cancelledAt: true },
          })
          .catch((err: unknown) => {
            if (!isMissingRestDayTable(err)) throw err;
            console.error("Today board: the RestDay table is missing (apply life_duty); reading no rest.");
            return [];
          })
      : Promise.resolve([]),
    // M2, one query: every freeze and repair row (the freeze days the habit
    // reads hold, the repair hint the latest; a few a month at most) and the
    // settlement rows of the last settled days. The balance is the Rest Token
    // bank's (blueprint P21, below).
    dutyOn
      ? prisma.activityEvent
          .findMany({
            where: {
              userId,
              OR: [
                { source: { in: FREEZE_SOURCES } },
                { source: "REPAIR" },
                { source: { in: SETTLED_SOURCES }, day: { gte: dateColumn(addDays(today, -4)), lte: dateColumn(yesterday) } },
              ],
            },
            select: { source: true, day: true, xp: true, qty: true, templateId: true, dedupeKey: true },
          })
          // A day set aside as away holds the run, but no Full day repaired it.
          .then((rows) => rows.filter((r) => !(r.source === "REPAIR" && r.dedupeKey?.startsWith(AWAY_KEY_PREFIX))))
      : Promise.resolve([]),
    momentumOn ? readMomentumFacts(userId, today, now) : Promise.resolve(null),
    // Defer and abort (task-decisions.ts): each open task's defers and its latest decision (fails soft: none).
    readBoardDecisions(userId, null),
    // Blueprint P21 (D19): the one Rest Token bank (momentum's freezes), once Duty has a launch day; a failed read
    // shows none banked rather than failing the board.
    dutyOn
      ? readRestTokenSummary(prisma, userId, today).catch((err: unknown) => {
          console.error("Today board: the rest token bank couldn't be read; showing none banked.", err);
          return null;
        })
      : Promise.resolve(null),
    // Blueprint P29 (D25): the streak multiplier's judged Full days, null at once (no read) while it is not in force; a
    // failed read projects without it (the tick reads its own and says so if that fails too).
    loadStreakFacts(prisma, userId, today).catch((err: unknown) => {
      console.error("Today board: the Full-day streak couldn't be read; projecting without the multiplier.", err);
      return null;
    }),
    // The head start of each goal (head-start.ts): its practice is priced with it, here and by the tick.
    momentumOn ? loadHeads(userId, now) : Promise.resolve(null),
  ]);

  const templates = [...templateRows, ...(await goalPracticesDone(userId, today, templateRows, instanceRows))].map((r) => toBoardTemplate(r, now));
  const instances = instanceRows.map(toBoardInstance);
  const byTpl = new Map<string, BoardInstance[]>();
  for (const i of instances) {
    const list = byTpl.get(i.templateId);
    if (list) list.push(i);
    else byTpl.set(i.templateId, [i]);
  }
  const ledgerToday = ledgerOf(today, totals, events);

  // ── Duty (M2): BoardData.duty and yesterday's open musts ──
  const cursor = settings?.settledThroughDay ? keyOfDateColumn(settings.settledThroughDay) : null;
  const settledFrom = addDays(today, -4);
  const settledRows = dutyRows.filter((r) => {
    const d = keyOfDateColumn(r.day);
    return SETTLED_SOURCES.includes(r.source) && d >= settledFrom && d <= yesterday;
  });
  // Net streak units and held days from the day totals (streak.ts's CASE and HELD_SOURCES).
  const heldSources = new Set<string>(HELD_SOURCES);
  const units: Record<DayKey, number> = {};
  const heldByLedger = new Set<DayKey>();
  for (const r of totals) {
    const d = keyOfDateColumn(r.day);
    units[d] = (units[d] ?? 0) + (r.units ?? 0);
    if (heldSources.has(r.source) && r.n > 0) heldByLedger.add(d);
  }
  const facts: DutyBoardFacts = {
    today,
    launchDay,
    cursor,
    epochDay: settings?.epochDay ? keyOfDateColumn(settings.epochDay) : null,
    debtWriteOff: !!settings?.debtWriteOff,
    owed: debtRows
      .filter((o) => o.debtOpen)
      .map(
        (o): OwedRow => ({
          instanceId: o.id,
          day: keyOfDateColumn(o.day),
          slot: o.slot,
          debtXp: o.debtXp,
          template: { ...toBoardTemplate(o.template, now), archived: !!o.template.archivedAt, mvvMinutes: o.template.mvvMinutes },
        })
      ),
    instances: instanceRows.map((i) => ({ templateId: i.templateId, day: keyOfDateColumn(i.day), status: i.status, repaired: i.repaired })),
    repairedRecently: new Set(debtRows.filter((r) => r.repaired && r.completedAt && r.completedAt >= restoreFrom).map((r) => r.templateId)),
    ledger: ledgerToday,
    restRows: restRows.map((r): RestRow => ({ day: keyOfDateColumn(r.day), kind: r.kind, declaredAt: r.declaredAt, cancelledAt: r.cancelledAt })),
    restTokens,
    units,
    heldByLedger,
    freezeUsedYesterday: settledRows.some((r) => r.source === "FREEZE_USE" && keyOfDateColumn(r.day) === yesterday),
    templates: templateRows.map(dutyTemplateOf),
    lastRepairDay: dutyRows.reduce<DayKey | null>((last, r) => {
      if (r.source !== "REPAIR") return last;
      const d = keyOfDateColumn(r.day);
      return last == null || d > last ? d : last;
    }, null),
    settledRows: settledRows.map(
      (r): SettledFact => ({
        source: r.source as ActivitySource,
        day: keyOfDateColumn(r.day),
        xp: r.xp,
        qty: r.qty,
        templateId: r.templateId,
        dedupeKey: r.dedupeKey,
      })
    ),
  };
  const duty = dutyBoardOf(facts);
  const yesterdayMusts = yesterdayMustsOf({ ...facts, instances });

  // The habit reads take the cursor and the held days once Duty is live
  // (decision 15): an unsettled day reads pending, a held day held, so no
  // row shows a break settlement has not judged (today-board
  // boardStreakOptionsOf; before launch, M1/M5 exactly).
  const streakCtx = {
    live: duty.live,
    cursor,
    restDays: heldDaysOf(facts.restRows, addDays(today, -DUTY_READ_BACK_DAYS), today),
    freezeDays: new Set(dutyRows.filter((r) => r.source === "FREEZE_USE").map((r) => keyOfDateColumn(r.day))),
  };
  const stats: Record<string, TemplateStats> = {};
  for (const t of templates) {
    const rule = ruleOf(t);
    if (rule) stats[t.id] = statsFor(t, rule, byTpl.get(t.id) ?? [], today, boardStreakOptionsOf(t, streakCtx));
  }

  // The browser needs only the current period's instances (TARGET progress
  // reads the month or week, the lanes read today and yesterday); history
  // stays on the server, already folded into `stats`.
  const monthStart = `${monthKeyOf(today)}-01`;
  const weekStart = weekStartKeyOf(today);
  const recentFrom = [monthStart, weekStart, yesterday].sort()[0];

  const { goalQty, goalDays } = goalProgressOf(goalQtyRows, templates);
  const launch = momentumLaunchDay();
  const momentum: BoardMomentum | null =
    momentumFacts && launch != null ? withHeads({ launchDay: launch, perks: momentumFacts.perks, frogTemplateId: momentumFacts.frogTemplateId, asOf: now.toISOString() }, heads) : null;

  const core: BoardCore = {
    today,
    yesterday,
    capacityMin: settings?.dailyCapacityMin ?? 240,
    capacitySet: !!settings?.capacitySetAt,
    templates,
    instances: instances.filter((i) => i.day >= recentFrom),
    stats,
    ledger: { today: ledgerToday, yesterday: ledgerOf(yesterday, totals, events) },
    paid: paidOf(events),
    goalQty,
    goalDays,
    ...(momentum ? { momentum } : {}),
    decisions,
    // Blueprint P29: only while the multiplier is in force today, so the board is exactly as before without it.
    ...(streak ? { streak } : {}),
  };
  return { core, duty, yesterdayMusts };
}

/**
 * BoardData.decisions for one board (task-decisions.ts): per open template, its defers not undone
 * ("Deferred n×") and its latest decision not undone (the Must lane's "Deferred to … · reason",
 * the Undo). The personal Board (boardId null) or one work tab. One query; a failure reads as
 * none rather than failing the board (the hidden tasks still hide: that is deferUntil's).
 */
async function readBoardDecisions(userId: string, boardId: string | null): Promise<Record<string, TemplateDecisions>> {
  try {
    const rows = await prisma.taskDecision.findMany({
      where: { userId, undoneAt: null, template: { archivedAt: null, boardId } },
      select: { id: true, templateId: true, kind: true, scope: true, reason: true, reasonTag: true, day: true, untilAt: true, compulsory: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    return templateDecisionsOf(rows.map((r) => ({ ...r, day: keyOfDateColumn(r.day) })));
  } catch (err) {
    console.error("Today board: the task decisions failed to load; reading none.", err);
    return {};
  }
}

/**
 * Σ GOAL_PROGRESS per goal (goalQty, every goal) and per open goal per life
 * day (goalDays: only goals on the board, so a closed goal's history is not
 * sent), from one groupBy over (templateId, day).
 */
function goalProgressOf(
  rows: readonly { templateId: string | null; day: Date; _sum: { qty: number | null } }[],
  templates: readonly BoardTemplate[]
): { goalQty: Record<string, number>; goalDays: Record<string, GoalProgressRow[]> } {
  const open = new Set(templates.filter((t) => t.kind === "GOAL" && t.closedScore == null).map((t) => t.id));
  const goalQty: Record<string, number> = {};
  const goalDays: Record<string, GoalProgressRow[]> = {};
  for (const r of rows) {
    if (!r.templateId) continue;
    const qty = r._sum.qty ?? 0;
    goalQty[r.templateId] = (goalQty[r.templateId] ?? 0) + qty;
    if (open.has(r.templateId)) (goalDays[r.templateId] ??= []).push({ day: keyOfDateColumn(r.day), qty });
  }
  for (const list of Object.values(goalDays)) list.sort((a, b) => a.day.localeCompare(b.day));
  return { goalQty, goalDays };
}

function loadBoardCore(userId: string, day: DayKey, now: Date): Promise<BoardCoreRead> {
  return cached(`boardCore:${userId}:${day}`, ["life", "activity"], () => readBoardCore(userId, day, now));
}

function countDue(now: Date): Promise<number> {
  // `dueCutoff`, as the review queue and the nav button use it, so the quest
  // and the queue it opens agree about what is due.
  return prisma.idea.count({ where: { isArchived: false, dueDate: { lte: dueCutoff(now) } } });
}

/**
 * The review queue's size for a life day. dueCutoff is fixed for the whole
 * day, so one cached count per day serves the board, the nav and the bell;
 * reviews and new Ideas invalidate it.
 */
function loadDueNow(day: DayKey, now: Date): Promise<number> {
  return cached(`lifeDueNow:${day}`, ["ideas", "activity"], () => countDue(now));
}

/**
 * Everything the Today board is built from, for one life day: templates,
 * recent instances, per-habit history folded into stats, the day's ledger
 * and the review queue's size. Cached per day under the life, activity and
 * ideas tags, since a review changes the quest and a tick changes the rest,
 * and under 'roadmap' for the open roadmap goals' stored series.
 */
export async function loadTodayBoard(userId: string, day: DayKey, now: Date = new Date(), board: BoardScope = null): Promise<BoardData> {
  // A work tab (work-boards.ts): its own game-free read. The personal Board (null) reads as it always has.
  if (board !== null) return loadWorkBoardData(userId, board, day, now);
  return cached(`today:${userId}:${day}`, ["life", "activity", "ideas", "roadmap"], async () => {
    // Each task's icon and colour (fails soft: none before the life_exercise_style migration).
    // Each task's steps and today's ticked ones (fails soft: none before the life_subtasks migration).
    // Proof of work (P23): the proof kinds and the open timers, read only while it is in force today (null otherwise).
    const [found, dueNow, styles, subtasks, proof] = await Promise.all([
      loadBoardCore(userId, day, now),
      loadDueNow(day, now),
      loadTaskStyles(userId),
      loadSubtasks(userId, day),
      loadBoardProof(userId, day),
    ]);
    // The main goal's practice (goal-day.ts practiceNow): the days it was done, for the week its note is on. And the
    // notes that wait for an answer, for the Inbox sheet.
    const [practised, asking] = await Promise.all([withPracticeDays(userId, found.core.templates, day), notesAsking(userId, found.core.templates)]);
    const read = { ...found, core: { ...found.core, templates: practised.map((t) => (asking.has(t.id) ? { ...t, needsAnswer: true as const } : t)) } };
    // M2: BoardData.duty (duty-view.ts DutyBoard), read in the same wave.
    // Roadmap (F16 seam 3): BoardData.roadmapGoals, the stored series of the open ROADMAP goals.
    const roadmapGoals = await loadBoardRoadmapGoals(userId, read.core.templates, day);
    if (!proof) return { ...read.core, dueNow, duty: read.duty, roadmapGoals, styles, subtasks };
    const templates = withProofKinds(read.core.templates, proof.kinds);
    // Blueprint P20: an owed card's make-up brings its minutes or pages as the task's own tick does (duty-view owedProofOf).
    const duty = read.duty ? withOwedProof(read.duty, proof.kinds, proof.proof.launchDay, day, read.core.ledger.today) : read.duty;
    return { ...read.core, templates, dueNow, duty, roadmapGoals, styles, subtasks, proof: proof.proof };
  });
}

/**
 * The board's templates with the main goal's practice counted (BoardTemplate.practiceDays): the days before `day` it was
 * done. One small query, only when such a practice stands; a failed one leaves the count out.
 */
async function withPracticeDays(userId: string, templates: BoardTemplate[], day: DayKey): Promise<BoardTemplate[]> {
  const ids = templates.filter((t) => !t.completedAt && goalTaskOf(t.captureKey)?.kind === "p").map((t) => t.id);
  if (ids.length === 0) return templates;
  try {
    const rows = await prisma.taskInstance.findMany({ where: { userId, templateId: { in: ids }, day: { lt: dateColumn(day) } }, select: { templateId: true, day: true, status: true } });
    const done = rows.filter((i) => isDoneStatus(i.status));
    return templates.map((t) => (ids.includes(t.id) ? { ...t, practiceDays: new Set(done.filter((i) => i.templateId === t.id).map((i) => keyOfDateColumn(i.day))).size } : t));
  } catch (err) {
    console.error("Today board: the goal practice's days failed to load; its note goes by the calendar.", err);
    return templates;
  }
}

/**
 * The board's notes that wait for the user's own answer (BoardTemplate.needsAnswer), as the Brain reads them: from the
 * words as typed, which a row's title may have lost. Read only when a note stands; a failed read names none.
 */
async function notesAsking(userId: string, templates: readonly BoardTemplate[]): Promise<ReadonlySet<string>> {
  if (!templates.some((t) => t.kind === "IDEA_DRAFT")) return new Set();
  return new Set((await loadNotes(userId)).filter(wantsAnswer).map((n) => n.id));
}

/** The board's templates with their proof kinds (P23): only those carrying one change; the rest are the same objects. */
function withProofKinds(templates: readonly BoardTemplate[], kinds: Readonly<Record<string, ProofKind>>): BoardTemplate[] {
  return templates.map((t) => (kinds[t.id] ? { ...t, proof: kinds[t.id] } : t));
}

/**
 * BoardData.roadmapGoals (roadmap.md F16 seam 3): the open ROADMAP goals'
 * stored series, with ord and of ("Roadmap · milestone 2 of 3"), the zero
 * reason and the reset note (roadmap-readings loadRoadmapGoalSeries). One
 * query, and only when such a goal is open (today-board roadmapGoalIdsOf;
 * none while ROADMAP_GOALS_LIVE is off), so every other board pays nothing.
 * A missing table (life_roadmap not applied) or any other failure reads as
 * none, never as a failed board: the goal then reads "not measured yet",
 * since a ROADMAP goal's g comes from stored readings only.
 */
async function loadBoardRoadmapGoals(userId: string, templates: readonly BoardTemplate[], day: DayKey): Promise<NonNullable<BoardData["roadmapGoals"]>> {
  const ids = roadmapGoalIdsOf(templates);
  if (ids.length === 0) return {};
  try {
    return await loadRoadmapGoalSeries(userId, ids, day);
  } catch (err) {
    if (!isMissingRoadmapTable(err)) console.error("Today board: the roadmap goals' series failed to load; they read as not measured.", err);
    return {};
  }
}

export interface TodayCounts {
  /** Compulsory items due today still open. */
  musts: number;
  /** Everything else due today still open. */
  due: number;
  inbox: number;
  /**
   * M2: compulsory occurrences due yesterday still open (duty-plan.ts
   * yesterdayMustsOf): 0 before launch, once yesterday is settled, before
   * the first Duty day, or when a freeze covers it; on a rest day only the
   * 'Even on rest days' musts.
   */
  yesterdayMusts: number;
  /** P21 review (D19): what a Rest Token does for them (BoardData.duty.freezes.musts), for the bell's line; null: they are owed. */
  yesterdayCover: MustCover | null;
}

/**
 * The nav's and the bell's counts: the board's own, built from the same data
 * with its Duty part (M2), so they agree with the board row for row — a
 * debited one-off has only its make-up card (decision 18; the Owed notice
 * counts it), and a row today's rest holds is not open (nothing is owed on
 * it). Without `duty` buildBoard is the pre-M2 board, so the part must be
 * passed.
 */
export function todayCountsOf(data: BoardData): Omit<TodayCounts, "yesterdayMusts" | "yesterdayCover"> {
  return buildBoard(data).counts;
}

/**
 * The nav's 'Today N' and the bell's lines: open musts, open due todos, the
 * inbox. Reads the same core and the same due count as the board, so a
 * study task the board shows met (the queue is clear) is not counted open
 * here, and a tick that clears the board clears the button.
 */
export async function loadTodayCounts(userId: string, now: Date = new Date()): Promise<TodayCounts> {
  const day = todayKey(now);
  return cached(`todayCount:${userId}:${day}`, ["life", "activity", "ideas"], async () => {
    const [read, dueNow] = await Promise.all([loadBoardCore(userId, day, now), loadDueNow(day, now)]);
    return { ...todayCountsOf({ ...read.core, dueNow, duty: read.duty }), yesterdayMusts: read.yesterdayMusts, yesterdayCover: read.duty.freezes.musts ?? null };
  });
}

// ── Capture ───────────────────────────────────────────────────────────────

export interface CreatedTask {
  id: string;
  title: string;
  /** What one completion at the estimate would pay now, priced against today's real ledger (or what the done-now tick paid). */
  projectedXp: number;
  describe: string;
  /** A done-now capture ('x run 30m') was ticked, and projectedXp is what it paid. */
  completed: boolean;
  /** Why a done-now capture was saved but not ticked; null otherwise. */
  doneNowError: string | null;
  /** This capture key was already saved (a retried send): the row returned is the one written the first time. */
  duplicate: boolean;
  /** Work tabs (work-boards.ts): the work board the row is on; null or absent on the personal Board. */
  boardId?: string | null;
  /**
   * Where it went, in the board's own lane names: today-board placeOf over
   * the inserted row (and the done-now tick, when one went through), the
   * same rule buildBoard files it by.
   */
  where: BoardPlace;
  /**
   * Daily quests (daily-quests.ts, decision D14): a must past the cap of five on one of its days was saved as an
   * ordinary task (`capped`, MUST_CAP_LINE), or it is the 4th or 5th due that day (the warning). Absent otherwise,
   * and on a retried send (the first send's save stands).
   */
  mustNote?: MustNote;
  /**
   * Side quests (side-quests.ts, blueprint P31, D35): a '#side' line saved as an ordinary task because SIDE_OPEN_MAX
   * side quests were open (SIDE_CAP_LINE). Absent otherwise, and on a retried send.
   */
  sideNote?: SideNote;
  /**
   * Blueprint P6 (D33): the done-now line ticked the row it names (tickNamedRowCore) instead of saving a new one: `id`
   * is that row's, `completed` and `projectedXp` the tick's, and this says the lane it was ticked from and the tick
   * (done-now.ts TickedRow). Absent on every other save.
   */
  ticked?: TickedRow;
  /**
   * P6 review: L3's moments that tick crossed (a streak milestone, a habit rung, a finished goal), when the caller ran
   * it through the snapshot pair (tickNamedRowCore `around`): stored unseen like the board's tick's, for the sheet to
   * present. Absent otherwise.
   */
  celebrations?: CelebrationEvent[];
}

const TITLE_MAX = 200;
const RAW_MAX = 1000;
/** A note's own words, whole: its cap, the prefix and room to spare. */
const NOTE_RAW_MAX = 4200;

/** The captured line as it is stored: a note is kept whole. */
export function storedRawText(rawText: string, kind: TaskKind): string {
  return rawText.slice(0, kind === "IDEA_DRAFT" ? NOTE_RAW_MAX : RAW_MAX);
}

/**
 * An inbox line sent to Ideas becomes a note titled with every word that was
 * typed: the task parser may have taken some ('… on friday?'). The idea
 * prefix and the closing ' ?' mark go; without a raw line the title stays.
 */
export function noteTitleOf(rawText: string | null, title: string): string {
  const raw = (rawText ?? "").trim();
  const words = (isNoteLine(raw) ? raw.slice(raw.indexOf(":") + 1) : raw)
    .replace(/\s+\?\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TITLE_MAX);
  return words || title;
}
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The open goals a '^name' may attach to — the one list both the capture
 * chip (actions/capture.ts loadCaptureVocabulary) and the server's own link
 * (createTemplateCore) read, so the chip's pick is what lands.
 */
export function loadOpenGoals(userId: string): Promise<{ id: string; title: string }[]> {
  return cached(`captureGoals:${userId}`, ["life"], () =>
    prisma.taskTemplate.findMany({
      where: { userId, kind: "GOAL", archivedAt: null, completedAt: null, closedScore: null, ...PERSONAL_BOARD },
      select: { id: true, title: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  );
}

/** The empty line's 'Recent' chips: how far back they read, and how many. */
export const RECENT_CAPTURE_DAYS = 30;
export const RECENT_CAPTURE_MAX = 8;

/**
 * The distinct lines of `rows` (newest first), at most `max`. Two lines
 * are the same when they differ only in case and spacing; the newest
 * spelling is kept, trimmed but otherwise as typed, so tapping the chip
 * re-parses exactly the line that was saved. Pure.
 */
export function recentCaptureLines(rows: readonly { rawText: string | null }[], max: number = RECENT_CAPTURE_MAX): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of rows) {
    if (out.length >= max) break;
    const text = (r.rawText ?? "").trim();
    const key = text.replace(/\s+/g, " ").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

/**
 * The player's last quick captures of tasks and habits (capture.md
 * 'Suggestions from your own tasks'): the distinct lines of the last
 * RECENT_CAPTURE_DAYS, newest first, at most RECENT_CAPTURE_MAX. A line
 * taken back (Undo, or replaced by an Edit, both of which archive it) is
 * left out: it is the misread one. Cached under 'life', which every
 * capture clears.
 */
export function loadRecentCaptures(userId: string, now: Date = new Date()): Promise<string[]> {
  return cached(`captureRecent:${userId}:${todayKey(now)}`, ["life"], async () => {
    const rows = await prisma.taskTemplate.findMany({
      where: {
        userId,
        captureSource: "quick",
        kind: { in: ["TASK", "HABIT"] },
        archivedAt: null,
        ...PERSONAL_BOARD,
        createdAt: { gte: new Date(now.getTime() - RECENT_CAPTURE_DAYS * 86_400_000) },
      },
      select: { rawText: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      // Room for repeats: the same line captured daily still leaves seven others.
      take: RECENT_CAPTURE_MAX * 6,
    });
    return recentCaptureLines(rows);
  });
}

/** The sheet's duplicate note reads at most this many open titles. */
export const ACTIVE_TITLES_MAX = 300;

/** An open template's title and where it sits, for the sheet's quiet 'Already on your board' note. */
export interface ActiveTitle {
  id: string;
  /** normTitleOf(title), of the title as it reads now: the sheet matches on equality only. */
  normTitle: string;
  title: string;
  where: BoardPlace;
  /** Blueprint P6 (D33): what it offers a done-now line (done-now.ts doneNowTickOf: open today, ticked today already), or null. */
  tick: DoneNowTick | null;
}

/**
 * Open templates (not archived, not completed), newest first, at most
 * `max`, each with its place on the board — placementOf over the board's
 * own read, so the note names the lane the board shows it in. A side quest
 * past its expiry (P31) is gone at no cost, so it is never 'on your board'
 * and takes no place in the count. Each says what it offers a done-now
 * line (P6: doneNowTickOf, a deferral read at `nowMs`), so the sheet's chip
 * and the server's tick read one list. A one-off ticked today stays listed
 * (P6 review: its completedAt is set, but it sits in Done today, so the board
 * still shows it): a resent done-now line that ticked it finds its tick
 * standing ('done': "Already ticked", nothing written or paid), never a gap
 * that a second one-off would fill. One done earlier is gone, as before. Pure.
 */
export function activeTitlesOf(
  core: Pick<BoardData, "today" | "yesterday" | "templates" | "instances" | "stats">,
  max: number = ACTIVE_TITLES_MAX,
  nowMs?: number | null
): ActiveTitle[] {
  const byTpl = new Map<string, BoardInstance[]>();
  for (const i of core.instances) {
    const list = byTpl.get(i.templateId);
    if (list) list.push(i);
    else byTpl.set(i.templateId, [i]);
  }
  const placeOfTpl = (t: BoardTemplate) =>
    placementOf(t, { today: core.today, yesterday: core.yesterday, instances: byTpl.get(t.id) ?? [], lastDone: core.stats[t.id]?.lastDone ?? null }).place;
  const doneToday = (p: BoardPlace) => p.lane === PLACE_DONE_TODAY.lane && p.label === PLACE_DONE_TODAY.label;
  return core.templates
    .filter((t) => !sideExpiredOn(t, core.today) && (!t.completedAt || doneToday(placeOfTpl(t))))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
    .slice(0, Math.max(0, max))
    .map((t) => {
      const where = placeOfTpl(t);
      return { id: t.id, normTitle: normTitleOf(t.title), title: t.title, where, tick: doneNowTickOf(t, where, nowMs) };
    });
}

/** The open titles for today's board, read from the board's own cached wave. */
export async function loadActiveTitles(userId: string, now: Date = new Date()): Promise<ActiveTitle[]> {
  return activeTitlesOf((await loadBoardCore(userId, todayKey(now), now)).core);
}

/**
 * Writes a capture as one template with its lexical grade. One INSERT (the
 * day's ledger and the settings row are read alongside it, not after); the
 * AI sizing is the caller's `after(() => applySizing(id))`.
 *
 * `parsed` is the server's own parse of `rawText` — the authority. Its
 * numbers are clamped anyway. `captureKey`, the sheet's per-line nonce,
 * makes a retried send idempotent: the second insert hits the unique key
 * and the first row comes back. A done-now capture ('x run 30m') is
 * completed here too, so the result's XP is what was paid; if that tick
 * fails, the template is still returned (with the reason), never reported
 * as a failed save that a retry would duplicate. A retried done-now line
 * whose row was saved on an earlier life day is not ticked today
 * (resentTickBlock): its work belongs to the day it was captured.
 *
 * An idea draft keeps its answer ('idea: Q :: A') as its note, whole: the
 * title is the question. How a line is stored (its kind, days, Must, inbox
 * and note) is capture-shape.ts captureShapeOf, which the sheet can import.
 *
 * `link` (roadmap Start only; docs/life-plan/roadmap.md decision 14, F16
 * seam 5): structure instead of text. An explicit `parentId` replaces the
 * '^name' match, and `goal` replaces captureGoalFields' metric, target, unit
 * and stated MP; the horizon still comes from horizonFor (linkedGoalFields,
 * linkedParentOf). A ROADMAP goal must come out MID, or nothing is written.
 */
export async function createTemplateCore(
  userId: string,
  parsed: ParsedCapture,
  opts: {
    rawText: string;
    captureSource: CaptureSource;
    captureKey?: string | null;
    now?: Date;
    link?: CaptureLink;
    boardId?: BoardScope;
    trigger?: SideTrigger;
    /** The line's reverted spans, as the sheet sent them: a work tab's '#side' line is read again with them (P31). */
    reverted?: readonly CaptureSpan[];
  }
): Promise<CreatedTask> {
  const w = await insertCapture(userId, parsed, opts);
  if (!wantsDoneNowTick(parsed, w.t)) return w.created;
  return tickUnlessResent(userId, w);
}

/**
 * A roadmap Start's structure for one capture (roadmap lane 0 type; lane G
 * wires it, F16 seam 5): an explicit parent goal replaces the '^name' match,
 * and the goal override replaces captureGoalFields' metric and MP (the
 * horizon still comes from horizonFor).
 */
export interface CaptureLink {
  parentId?: string;
  goal?: { krMetric: KrMetric; krTarget: number | null; krUnit: string | null; goalMp: number };
  /** A goal plan's task (goal-day-server.ts): its note as given, the plain words it is sized as (its title names a milestone), the words only its price goes by, and the first day it asks for. */
  note?: string;
  sizeAs?: string;
  priceAs?: string;
  startDay?: DayKey;
}

/** `words` sized as they are, with the band and minutes `priceAs` has when it is given: the two parts of a grade that make its price. */
export function sizePricedAs(words: string, priceAs: string | undefined, hints: Parameters<typeof sizeLexically>[1]): ReturnType<typeof sizeLexically> {
  const own = sizeLexically(words, hints);
  if (!priceAs) return own;
  const { band, durationBand, machineMinutes, basis } = sizeLexically(priceAs, hints);
  return { ...own, band, durationBand, machineMinutes, basis };
}

/**
 * The parent a linked capture names outright (F16 seam 5), or null when the
 * '^name' match decides as before. A goal never takes a parent (the same rule
 * as the '^name' match), so a link's parentId on a goal capture is ignored.
 * Pure; capture-server-check holds it.
 */
export function linkedParentOf(kind: TaskKind, link: CaptureLink | null | undefined): string | null {
  const id = link?.parentId?.trim();
  return id && kind !== "GOAL" ? id : null;
}

/**
 * A goal capture's columns with a roadmap link's override applied (F16 seam
 * 5): the link's krMetric, krTarget, krUnit and goalMp replace what
 * captureGoalFields read from the title (so a milestone named 'read 12
 * books' is still measured by its roadmap, never as MANUAL), while the
 * horizon stays horizonFor's. Any other kind, or no `goal`, is unchanged.
 * Throws, before anything is written, on a stated MP that is not a finite
 * number ≥ 0, on a ROADMAP goal whose horizon is not MID (a roadmap
 * milestone is always a Mid goal: decision 8, F15), or on a ROADMAP goal
 * stating anything but 0 or statedGoalMp('MID') (the roadmap adds no MP
 * reason, cap or limit; balance-horizon 3e). Pure.
 */
export function linkedGoalFields(kind: TaskKind, base: CaptureGoalFields, link: CaptureLink | null | undefined): CaptureGoalFields {
  const g = link?.goal;
  if (kind !== "GOAL" || !g) return base;
  if (typeof g.goalMp !== "number" || !Number.isFinite(g.goalMp) || g.goalMp < 0) throw new Error("A linked goal needs a stated MP of 0 or more.");
  if (g.krTarget != null && !Number.isFinite(g.krTarget)) throw new Error("A linked goal's target must be a number.");
  if (g.krMetric === "ROADMAP" && base.horizon !== "MID") throw new Error("A roadmap milestone is a Mid goal: tag it Mid, with its due day more than 30 days away.");
  if (g.krMetric === "ROADMAP" && g.goalMp !== 0 && g.goalMp !== statedGoalMp("MID")) {
    throw new Error(`A roadmap milestone states ${statedGoalMp("MID")} MP or nothing.`);
  }
  return { horizon: base.horizon, krMetric: g.krMetric, krTarget: g.krTarget, krUnit: g.krUnit, goalMp: g.goalMp };
}

/** What insertCapture wrote, and what a later done-now tick needs from it. */
interface InsertedCapture {
  created: CreatedTask;
  t: BoardTemplate;
  instances: BoardInstance[];
  minutes: number | null;
  today: DayKey;
  now: Date;
}

/** The columns a standing must is counted by (daily-quests.ts mustCapOf, through its questSlotsOn). */
const MUST_RULE_SELECT = {
  id: true,
  kind: true,
  recurrence: true,
  startDay: true,
  dueDay: true,
  dueKind: true,
  compulsory: true,
  compulsoryOnRest: true,
  inbox: true,
  pendingChange: true,
} satisfies Prisma.TaskTemplateSelect;

/**
 * The musts that can still fall due (mustCapOf's `existing`): the personal Board's live TASK and HABIT templates
 * flagged compulsory (a pending 'Not a must' still counts until its day: ruleOn reads it), never an inbox item, and
 * never `except` (the row an edit replaces). One indexed read, run only for a line that would be a must.
 */
async function loadStandingMusts(userId: string, except?: string | null): Promise<(DutyTemplate & { id: string })[]> {
  const rows = await prisma.taskTemplate.findMany({
    where: { userId, ...PERSONAL_BOARD, compulsory: true, inbox: false, archivedAt: null, kind: { in: ["TASK", "HABIT"] }, ...(except ? { id: { not: except } } : {}) },
    select: MUST_RULE_SELECT,
  });
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    recurrence: r.recurrence,
    startDay: keyOfDateColumn(r.startDay),
    dueDay: keyOrNull(r.dueDay),
    dueKind: r.dueKind,
    compulsory: r.compulsory,
    compulsoryOnRest: r.compulsoryOnRest,
    inbox: r.inbox,
    archivedDay: null,
    pendingChange: r.pendingChange,
  }));
}

/**
 * A side quest a detector writes (side-quests-server.ts; blueprint P31): its key ('side:<detector>:<scope>:<week>',
 * written as given: the week's key makes the write idempotent), why it was offered (the template's note) and what it
 * is sized as (a neutral word when its title names another task, so it is priced as the small task it is).
 */
export interface SideTrigger {
  key: string;
  note: string;
  sizeAs: string;
}

/**
 * Side quests open now (side-quests.ts sideOpenOn: a side key, not done, not archived, not expired), the detectors'
 * and the '#side' lines' together; `except` is the row an edit replaces. One indexed read, run only for a side line.
 */
export async function countOpenSideQuests(userId: string, today: DayKey, except?: string | null): Promise<number> {
  return prisma.taskTemplate.count({
    where: {
      userId,
      ...PERSONAL_BOARD,
      captureKey: { startsWith: SIDE_KEY_PREFIX },
      archivedAt: null,
      completedAt: null,
      dueDay: { gte: dateColumn(today) },
      ...(except ? { id: { not: except } } : {}),
    },
  });
}

/**
 * The key a line is stored under (side quests, blueprint P31): a '#side' line's is 'side:tag:<the line's key>' (a
 * fresh random one when it has none), so the board reads it as a side quest; any other line keeps its own key, but
 * never one that would read as a side quest's. Pure but for the random key; recaptureCore looks an edit's earlier
 * send up under both.
 */
export function storedCaptureKeyOf(key: string | null, side: boolean): string | null {
  if (side) return sideTagKeyOf(key ?? globalThis.crypto.randomUUID());
  return key && isSideQuestKey(key) ? null : key;
}

/** The keys a '#side' line's earlier send may be stored under (sideStoreOf's lookup): its own, and 'side:tag:' + it. */
export function sideSendKeysOf(key: string): string[] {
  return [storedCaptureKeyOf(key, false), sideTagKeyOf(key)].filter((k): k is string => k != null);
}

/**
 * How a '#side' line is stored (side quests, blueprint P31, D35): under the key its first send took when there is one
 * (`earlier`: a lost answer then Retry, or the phone's queue replaying it, finds that row again whichever way the cap
 * went then, so the insert meets its unique key and returns it: never a second row under the other key); else as a
 * side quest under 'side:tag:<key>' while fewer than SIDE_OPEN_MAX are open; else as an ordinary task under its own
 * key, `capped`. Pure but for storedCaptureKeyOf's random key; capture-server-check holds it.
 */
export function sideStoreOf(key: string | null, earlier: string | null, open: number): { captureKey: string | null; capped: boolean } {
  if (earlier != null) return { captureKey: earlier, capped: !isSideQuestKey(earlier) };
  const capped = open >= SIDE_OPEN_MAX;
  return { captureKey: storedCaptureKeyOf(key, !capped), capped };
}

/**
 * createTemplateCore's write without the done-now tick: one INSERT (or the
 * row a retried key already wrote), priced against today's real ledger and
 * placed on the board. recaptureCore ticks only after the line it replaces
 * has been taken back.
 *
 * Daily quests (decision D14): a line that would be a must is counted
 * against the cap first (mustCapOf over loadStandingMusts, the replaced row
 * of an edit, `replacing`, left out). Past the cap on any of its days it is
 * saved as an ordinary task, with MUST_CAP_LINE; from the 4th it carries the
 * warning. Nothing already a must changes. A work tab's must has no Duty and
 * is not counted, nor is an inbox must (it is counted when it is clarified).
 *
 * Side quests (blueprint P31, D35): a '#side' line on the personal Board is a
 * side quest (capture-shape's one-off with an expiry, never a must) under its
 * 'side:tag:' key while fewer than SIDE_OPEN_MAX are open; past that it is
 * saved as an ordinary task (its named day kept as a deadline, never a must),
 * with SIDE_CAP_LINE. A resent '#side' line finds its first send's row under
 * either key (sideStoreOf), never a second one. On a work tab the tag is not
 * taken: the line is read again as that tab's sheet reads it (capture-parse
 * `work`), so its Must, Inbox mark and day stand as typed. A detector's
 * `trigger` writes its own key, note and size; nothing else changes for any
 * other line.
 */
async function insertCapture(
  userId: string,
  given: ParsedCapture,
  opts: {
    rawText: string;
    captureSource: CaptureSource;
    captureKey?: string | null;
    now?: Date;
    link?: CaptureLink;
    boardId?: BoardScope;
    replacing?: string | null;
    trigger?: SideTrigger;
    reverted?: readonly CaptureSpan[];
  }
): Promise<InsertedCapture> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  // A work tab (work-boards.ts): tasks and habits only, never linked to a goal, never a study task (the action refuses
  // a goal or an idea draft first, with WORK_KIND_REFUSAL; this is the backstop). The personal Board: null, as before.
  const boardId = opts.boardId ?? null;
  // Side quests (P31): '#side' is never taken on a work tab. The line is read again as that tab's sheet reads it, so
  // the Must, the Inbox mark and the day it names stand as typed (the parse gives them up only for a side quest).
  const parsed: ParsedCapture = boardId && given.side ? parseCapture(opts.rawText, { today, reverted: opts.reverted ? [...opts.reverted] : undefined, work: true }) : given;
  const title = parsed.title.trim().replace(/\s+/g, " ").slice(0, TITLE_MAX);
  if (!title) throw new Error("Nothing to add: the line has no title left once its tokens are read.");

  // Side quests (P31): a '#side' line is one only on the personal Board, and only while a slot is free. A resent line
  // (a lost answer then Retry, the phone's queue) first finds the row its first send wrote, under either key.
  const sideAsked = !!parsed.side && !boardId && !opts.trigger;
  const lineKey = cleanCaptureKey(opts.captureKey);
  let sideCapped = false;
  let captureKey: string | null;
  if (opts.trigger) captureKey = opts.trigger.key;
  else if (sideAsked) {
    const earlier = lineKey ? await prisma.taskTemplate.findFirst({ where: { userId, captureKey: { in: sideSendKeysOf(lineKey) } }, select: { captureKey: true } }) : null;
    const store = sideStoreOf(lineKey, earlier?.captureKey ?? null, earlier ? 0 : await countOpenSideQuests(userId, today, opts.replacing));
    captureKey = store.captureKey;
    sideCapped = store.capped;
  } else captureKey = storedCaptureKeyOf(lineKey, false);
  const shaped: ParsedCapture = parsed.side && !(sideAsked && !sideCapped) ? { ...parsed, side: false } : parsed;

  const typed = typeof parsed.estMinutes === "number" && Number.isFinite(parsed.estMinutes) ? parsed.estMinutes : null;
  const sizing = sizePricedAs(opts.trigger?.sizeAs ?? opts.link?.sizeAs ?? title, opts.link?.priceAs, { tagTrack: parsed.track, minutes: typed });
  const machineMinutes = Math.max(1, Math.round(sizing.machineMinutes));
  const estMinutes = typed != null ? Math.max(1, Math.min(EST_MINUTES_MAX, Math.round(typed))) : machineMinutes;

  const { kind, recurrence, startDay: shapeStart, dueDay, dueKind, compulsory: asMust, inbox, note: shapeNote } = captureShapeOf(shaped, today);
  const startDay = opts.link?.startDay ?? shapeStart;
  const note = opts.trigger ? opts.trigger.note.slice(0, RAW_MAX) : (opts.link?.note ?? shapeNote);
  const workRefusal = boardId ? workKindRefusalOf(kind) : null;
  if (workRefusal) throw new Error(workRefusal);

  // Daily quests (D14): a sixth must on any of its days is saved as an ordinary task, and says so.
  const cap =
    asMust && !inbox && !boardId
      ? mustCapOf(
          await loadStandingMusts(userId, opts.replacing),
          { kind, recurrence, startDay, dueDay, dueKind, compulsory: true, compulsoryOnRest: false, inbox, archivedDay: null },
          today
        )
      : null;
  const compulsory = asMust && !cap?.capped;

  // A roadmap Start (F16 seam 5) names its parent goal and the goal's measure outright; checked before the write.
  const goal = linkedGoalFields(kind, captureGoalFields(kind, title, parsed.horizon, dueDay, today), opts.link);
  // '^name': the same matcher and the same list the chip previewed, unless the link named the parent. Never on a work tab.
  let parentId: string | null = boardId ? null : linkedParentOf(kind, opts.link);
  if (!boardId && !parentId && parsed.parentHint && kind !== "GOAL") parentId = matchParentGoal(parsed.parentHint, await loadOpenGoals(userId))?.id ?? null;

  // A study task completes itself from reviews (the game's): never on a work tab. A reading task ('30 pages', P24) is
  // PAGES with its day's target: written for such a line only, it is ticked by hand like any task (its pages are asked
  // for once PROOF_LAUNCH_DAY is in force).
  const autoMetric = parsed.autoMetric && kind !== "GOAL" && !boardId ? parsed.autoMetric : null;
  const autoTarget =
    autoMetric && parsed.autoTarget != null && Number.isFinite(parsed.autoTarget)
      ? Math.max(1, Math.min(500, Math.round(parsed.autoTarget)))
      : null;

  const data: Prisma.TaskTemplateUncheckedCreateInput = {
    userId,
    title,
    normTitle: normTitleOf(title),
    rawText: storedRawText(opts.rawText, kind),
    note,
    kind,
    inbox,
    recurrence,
    startDay: dateColumn(startDay),
    dueDay: dueDay ? dateColumn(dueDay) : null,
    dueKind,
    horizon: goal.horizon,
    parentId,
    krMetric: goal.krMetric,
    krTarget: goal.krTarget,
    krUnit: goal.krUnit,
    goalMp: goal.goalMp,
    compulsory,
    intrinsic: parsed.intrinsic,
    mvv: parsed.mvv ? parsed.mvv.slice(0, 120) : null,
    autoMetric,
    autoTarget,
    track: parsed.track ?? sizing.track,
    trackSource: parsed.track ? "TAG" : "CATEGORY",
    category: sizing.category,
    band: sizing.band,
    lexicalBand: sizing.band,
    estMinutes,
    machineMinutes,
    minutesSource: typed != null ? "USER" : "LEXICAL",
    composition: sizing.composition as Prisma.InputJsonValue,
    gradeSource: "LEXICAL",
    gradeConfidence: Math.max(0, Math.min(1, sizing.confidence)),
    gradeBasis: sizing.basis.slice(0, 200),
    // Proof of work (P23, D20): '#proof' opts a task or a habit in (never a goal, an idea draft or a work tab's task). The
    // column is written only for such a line, so every other capture is exactly as before; the gate itself waits for
    // PROOF_LAUNCH_DAY.
    ...(parsed.proof && !boardId && (kind === "TASK" || kind === "HABIT") ? { proof: "MINUTES" } : {}),
    captureSource: opts.captureSource,
    captureKey,
    boardId,
  };

  const insert = prisma.taskTemplate
    .create({ data, select: TEMPLATE_SELECT })
    .then((row) => ({ row, duplicate: false }))
    .catch(async (err: unknown) => {
      // The same line sent twice (a lost response, then Retry): return the first.
      if (captureKey && isDuplicateActivity(err)) {
        const row = await prisma.taskTemplate.findFirst({ where: { userId, captureKey }, select: TEMPLATE_SELECT });
        if (row) return { row, duplicate: true };
      }
      throw err;
    });

  // One wave: the insert, today's ledger (so the toast's price is today's
  // real price, not an empty day's), and whether LifeSettings exists yet.
  const [{ row, duplicate }, totals, events, settings] = await Promise.all([
    insert,
    readDayTotals(userId, [today]),
    readDayTaskEvents(userId, [today]),
    prisma.lifeSettings.findUnique({ where: { userId }, select: { id: true } }),
  ]);
  if (!settings) {
    // The first capture ever, or the first after a reset: rare, so one more
    // round trip. A failure costs only the epoch day, never the capture.
    try {
      await prisma.lifeSettings.upsert({ where: { userId }, create: { userId, ...newLifeSettingsData(today) }, update: {} });
    } catch (err) {
      console.error("LifeSettings not created:", err);
    }
  }
  invalidate("life", "activity");

  // A new row has no instances yet. A retried send's row may have been
  // ticked since (here, or on the board), so its place reads them.
  const instances = duplicate ? await readCapturedInstances(userId, row.id, today) : [];
  // A retried send's row is the first send's: its count then is what stands, so this one says nothing of the cap.
  return capturedOf(row, {
    duplicate,
    instances,
    totals,
    events,
    minutes: typed,
    today,
    now,
    mustNote: duplicate ? null : mustNoteOf(cap),
    sideNote: duplicate || !sideCapped ? null : { capped: true, line: SIDE_CAP_LINE },
  });
}

/** A goal capture's own columns; all null for any other kind. */
export interface CaptureGoalFields {
  horizon: Horizon | null;
  krMetric: KrMetric | null;
  krTarget: number | null;
  krUnit: string | null;
  /** The MP the goal states, frozen at creation (M5): statedGoalMp(horizon), so Short 1, Mid 6, Long 20. */
  goalMp: number | null;
}

/**
 * What a captured goal stores beside its title (m5-refit F15): its horizon
 * (a tag may lower it, never raise it past its deadline: horizonFor), how it
 * is measured (goalMetricOf: 'read 12 books' counts itself) and goalMp =
 * statedGoalMp(horizon), stated once here and never recomputed (a later
 * reschedule moves only the due day). Pure: insertCapture spreads it into
 * the INSERT, and scripts/board-check.ts holds it.
 */
export function captureGoalFields(kind: TaskKind, title: string, tag: Horizon | null | undefined, dueDay: DayKey | null, today: DayKey): CaptureGoalFields {
  if (kind !== "GOAL") return { horizon: null, krMetric: null, krTarget: null, krUnit: null, goalMp: null };
  const horizon = horizonFor(tag ?? null, dueDay, today);
  return { horizon, ...goalMetricOf(title), goalMp: statedGoalMp(horizon) };
}

/** A capture's row as the toast reports it: priced against today's real ledger, placed with its instances. */
function capturedOf(
  row: TemplateRow,
  a: {
    duplicate: boolean;
    instances: BoardInstance[];
    totals: readonly DayTotalRow[];
    events: readonly TaskEventRow[];
    minutes: number | null;
    today: DayKey;
    now: Date;
    /** The daily quests' note for this save (insertCapture), if any. */
    mustNote?: MustNote | null;
    /** The side quests' note for this save (insertCapture): a '#side' line past the cap, if any. */
    sideNote?: SideNote | null;
  }
): InsertedCapture {
  const t = toBoardTemplate(row, a.now);
  const created: CreatedTask = {
    id: row.id,
    title: row.title,
    // A work task pays no XP (work-boards.ts): its line says no price.
    projectedXp: row.boardId ? 0 : planCompletion({ template: t, day: a.today, today: a.today, slot: 0, ledger: ledgerOf(a.today, a.totals, a.events), streakDays: 0 }).receipt.xp,
    describe: describeTemplate(t, a.today),
    completed: false,
    doneNowError: null,
    duplicate: a.duplicate,
    ...(row.boardId ? { boardId: row.boardId } : {}),
    where: placeOf(t, a.today, a.instances),
    ...(a.mustNote ? { mustNote: a.mustNote } : {}),
    ...(a.sideNote ? { sideNote: a.sideNote } : {}),
  };
  return { created, t, instances: a.instances, minutes: a.minutes, today: a.today, now: a.now };
}

/**
 * The row an edit's earlier send already wrote (recaptureCore's 'find'),
 * reported as a retried save is: priced against today's ledger, placed with
 * its instances. Nothing is written. Null when it no longer exists.
 */
async function readCaptured(userId: string, id: string, now: Date): Promise<InsertedCapture | null> {
  const today = todayKey(now);
  const [row, totals, events, instances] = await Promise.all([
    prisma.taskTemplate.findFirst({ where: { id, userId }, select: TEMPLATE_SELECT }),
    readDayTotals(userId, [today]),
    readDayTaskEvents(userId, [today]),
    readCapturedInstances(userId, id, today),
  ]);
  return row ? capturedOf(row, { duplicate: true, instances, totals, events, minutes: null, today, now }) : null;
}

/** A done-now line ('x run 30m') is ticked as it is saved; a goal or an idea draft never is. */
function wantsDoneNowTick(parsed: Pick<ParsedCapture, "doneNow">, t: Pick<BoardTemplate, "kind">): boolean {
  return parsed.doneNow && tickableKind(t);
}

/** Only a task or a habit is ticked: a goal pays through its steps, and an idea draft is filed, not done. */
function tickableKind(t: Pick<BoardTemplate, "kind">): boolean {
  return t.kind !== "GOAL" && t.kind !== "IDEA_DRAFT";
}

/** "Wed 30 Sep": the day a resent line was first saved, as its note names it. */
const savedDayLabel = (day: DayKey) => `${weekdayName(day)} ${shortDate(day)}`;

/**
 * Why a resent done-now line is not ticked now, or null when it may be. A
 * line resent (a lost response, a queued retry) on the life day its row was
 * saved is ticked as before: completeInstanceCore returns the first tick's
 * receipt, so nothing is paid twice. A row saved on an EARLIER life day is
 * never ticked today: its work was done that day, and booking it now would
 * pay it on the wrong day (or, if that day's tick landed, a second time).
 * The note says which: ticked that day, or still to tick on Today. Pure.
 */
export function resentTickBlock(p: {
  duplicate: boolean;
  /** The row's createdAt (the first send's), as a Date or its ISO string. */
  createdAt: Date | string;
  today: DayKey;
  instances: readonly Pick<BoardInstance, "day" | "status">[];
}): string | null {
  if (!p.duplicate) return null;
  const saved = dayKeyOf(new Date(p.createdAt));
  if (saved >= p.today) return null;
  return p.instances.some((i) => i.day === saved && isDoneStatus(i.status))
    ? `Saved and ticked on ${savedDayLabel(saved)}.`
    : `Saved on ${savedDayLabel(saved)}; tick it on Today.`;
}

/** The done-now tick, unless the row is a resend saved on an earlier life day (resentTickBlock). */
async function tickUnlessResent(userId: string, w: InsertedCapture): Promise<CreatedTask> {
  const block = resentTickBlock({ duplicate: w.created.duplicate, createdAt: w.t.createdAt, today: w.today, instances: w.instances });
  return block ? { ...w.created, doneNowError: block } : tickCaptured(userId, w.created, w.t, w);
}

/** A captured row's instances, for its place: its whole (short) life is enough. */
async function readCapturedInstances(userId: string, templateId: string, today: DayKey): Promise<BoardInstance[]> {
  const rows = await prisma.taskInstance.findMany({
    where: { userId, templateId, day: { gte: dateColumn(addDays(today, -HISTORY_DAYS)) } },
    select: INSTANCE_SELECT,
  });
  return rows.map(toBoardInstance);
}

/** A task as its tick just left it (it was read before): a one-off is closed, so its place reads 'Done today'. */
function tickedNow(t: BoardTemplate, now: Date): BoardTemplate {
  return ruleOf(t) || t.completedAt ? t : { ...t, completedAt: now.toISOString() };
}

/**
 * Ticks a done-now capture, so the result's XP is what the tick paid and its
 * place is where the ticked row now sits ('Done today'). A refused or failed
 * tick keeps the saved row and says why: never a failed save that a retry
 * would duplicate.
 */
async function tickCaptured(
  userId: string,
  created: CreatedTask,
  t: BoardTemplate,
  a: { minutes: number | null; today: DayKey; now: Date; instances: readonly BoardInstance[] }
): Promise<CreatedTask> {
  try {
    // Pages proof (P24): a done-now reading line ('x read 30 pages') names its pages, so its tick reports them.
    const target = t.autoMetric === "PAGES" ? pagesTargetOf(t) : null;
    const done = await completeInstanceCore(userId, t.id, { day: "today", minutes: a.minutes, now: a.now, ...(target != null ? { proof: { kind: "PAGES", qty: target } } : {}) });
    if (!done.ok) return { ...created, doneNowError: done.error };
    const v = done.value;
    const ticked: BoardInstance = { id: v.instanceId, templateId: t.id, day: v.day, slot: v.slot, status: v.status, source: v.source, xpPaid: v.receipt.xp };
    return {
      ...created,
      projectedXp: v.receipt.xp,
      completed: true,
      where: placeOf(tickedNow(t, a.now), a.today, [...a.instances.filter((i) => i.id !== ticked.id), ticked]),
    };
  } catch (err) {
    console.error("Done-now tick failed after capture:", err);
    return { ...created, doneNowError: "Saved, but the tick didn't go through. Tick it on Today." };
  }
}

// ── A done-now line ticks the row it names (blueprint P6, D33) ────────────

/** What tickNamedRowCore reads and writes: the seams capture-server-check stubs (namedTickDeps binds them to a user). */
export interface NamedTickDeps {
  /** A row is stored under this capture key already: an earlier send of the line saved one, so the line is that row's. */
  keyTaken: (captureKey: string) => Promise<boolean>;
  /** Today's personal Board: the board's read (to place and describe the ticked row) and its open titles (activeTitlesOf). */
  board: () => Promise<{ core: Pick<BoardData, "today" | "yesterday" | "templates" | "instances" | "stats">; active: readonly ActiveTitle[] }>;
  /** The board's own tick of today (completeInstanceCore), with the line's minutes. */
  complete: (templateId: string, minutes: number | null) => Promise<LifeResult<Completion>>;
}

/**
 * Wraps the named row's tick (P6 review): the capture actions pass L3's snapshot pair around it (the board's own
 * aroundTick: scope 'tick' on that row, changed unless it was a repeat), so a Seal or an Ascension the tick crosses is
 * detected and stored unseen as the board's tick's is, and comes back with it as `celebrations`.
 */
export type NamedTickAround = (
  templateId: string,
  tick: () => Promise<LifeResult<Completion>>
) => Promise<LifeResult<Completion & { celebrations?: CelebrationEvent[] }>>;

function namedTickDeps(userId: string, now: Date): NamedTickDeps {
  return {
    keyTaken: async (captureKey) => (await prisma.taskTemplate.findFirst({ where: { userId, captureKey }, select: { id: true } })) !== null,
    board: async () => {
      const read = await loadBoardCore(userId, todayKey(now), now);
      return { core: read.core, active: activeTitlesOf(read.core, ACTIVE_TITLES_MAX, now.getTime()) };
    },
    complete: (templateId, minutes) => completeInstanceCore(userId, templateId, { day: "today", minutes, now }),
  };
}

/**
 * A done-now line ('x gym 45m') that names a row on today's personal Board ticks that row through the board's own
 * tick (completeInstanceCore: Duty's refusals, the proof gate, the minutes clamp), with the line's typed minutes, and
 * writes no template (blueprint P6, D33: the silent duplicate this fixes). done-now.ts holds which lines and which
 * rows: the sheet's chip reads the same rule over the same list. Null when it does not apply, and the line is saved as
 * before (createTemplateCore): a line that is not a plain done-now task line, a work tab's (`boardId`), one the user
 * turned back into a new task (`asNew`), one whose key already has a row (its first send saved one: the insert's
 * retry finds it), or no row by that title.
 *
 * A row ticked today already answers with its standing tick (`ticked.earlier`, completed false): nothing is written
 * or paid again, so a resend (a lost answer, the phone's queue replaying its clientId) writes once. A one-off is that
 * row too once ticked (activeTitlesOf keeps it while it is in Done today). A refused tick is refused here, with the
 * board's reason after the row it names (doneNowRefusalOf), and nothing is written: the sheet keeps the line to fix,
 * never a second row beside the one the user meant. `around` (the capture actions' L3 pair) wraps the tick itself.
 */
export async function tickNamedRowCore(
  userId: string,
  parsed: ParsedCapture,
  opts: { captureKey?: string | null; boardId?: BoardScope; asNew?: boolean; now?: Date; around?: NamedTickAround },
  deps?: NamedTickDeps
): Promise<LifeResult<CreatedTask> | null> {
  if (opts.boardId || opts.asNew || !doneNowAsksTick(parsed)) return null;
  const now = opts.now ?? new Date();
  const d = deps ?? namedTickDeps(userId, now);
  // The board's own read first (cached while Today is open), so a line that names no row costs no round trip here.
  const { core, active } = await d.board();
  const match = doneNowMatchOf(parsed, normTitleOf(parsed.title), active);
  const t = match ? core.templates.find((x) => x.id === match.id) : undefined;
  if (!match || !t) return null;
  const key = storedCaptureKeyOf(cleanCaptureKey(opts.captureKey), false);
  if (key && (await d.keyTaken(key))) return null;
  const typed = typeof parsed.estMinutes === "number" && Number.isFinite(parsed.estMinutes) ? parsed.estMinutes : null;
  const tick = () => d.complete(t.id, typed);
  const done = opts.around ? await opts.around(t.id, tick) : await tick();
  if (!done.ok) return fail(doneNowRefusalOf(t.title, match.where.label, done.error, PROOF_MINUTES_REFUSAL));
  const v: Completion & { celebrations?: CelebrationEvent[] } = done.value;
  const inst: BoardInstance = { id: v.instanceId, templateId: t.id, day: v.day, slot: v.slot, status: v.status, source: v.source, xpPaid: v.receipt.xp };
  const instances = [...core.instances.filter((i) => i.templateId === t.id && i.id !== inst.id), inst];
  return ok({
    id: t.id,
    title: t.title,
    projectedXp: v.receipt.xp,
    describe: describeTemplate(t, core.today),
    completed: !v.duplicate,
    doneNowError: null,
    duplicate: false,
    where: placeOf(tickedNow(t, now), core.today, instances, core.stats[t.id]?.lastDone ?? null),
    ticked: { from: match.where.label, instanceId: v.instanceId, ...(v.duplicate ? { earlier: true as const } : {}) },
    ...(v.celebrations && v.celebrations.length > 0 ? { celebrations: v.celebrations } : {}),
  });
}

// ── Completion ────────────────────────────────────────────────────────────

export interface CompleteOptions {
  /**
   * The life day to book: 'today', 'yesterday', or the row's own DayKey
   * (what the board sends, so a board left open across 04:00 cannot book a
   * tick on the wrong day). Checked against the server's clock: only today,
   * or yesterday inside the record window.
   */
  day?: "today" | "yesterday" | DayKey;
  minutes?: number | null;
  mvv?: boolean;
  now?: Date;
  /**
   * Proof of work (blueprint P23): the timer (TaskSession id) this tick counts. Absent: the template's own timer of
   * that day not yet counted, if any. Read only while PROOF_LAUNCH_DAY is in force.
   */
  sessionId?: string | null;
  /**
   * Pages proof (blueprint P24): a reading task's pages ({ kind: 'PAGES', qty }). Read only while PROOF_LAUNCH_DAY is
   * in force, and only for a pages task; recorded on the instance and the receipt, never priced.
   */
  proof?: TickProofInput | null;
  /** Said by answerProof alone: the one way a year goal's proof is completed. */
  yearProof?: boolean;
}

export interface Completion {
  instanceId: string;
  templateId: string;
  eventId: string | null;
  day: DayKey;
  slot: number;
  receipt: Receipt;
  status: InstanceStatus;
  source: InstanceSource;
  occurredAt: string;
  /** True when this was already recorded (a double tap) and the stored receipt came back. */
  duplicate: boolean;
}

const SLOT_MAX = 20;
/** Tries a completion makes when another lands under it. Each retry re-reads and re-prices. */
const SETTLE_ATTEMPTS = 3;

/** The server's day for a request: today, yesterday, or null for a day it will not book. */
function resolveDay(day: CompleteOptions["day"], today: DayKey): DayKey | null {
  const yesterday = addDays(today, -1);
  if (day === undefined || day === "today") return today;
  if (day === "yesterday") return yesterday;
  return day === today || day === yesterday ? day : null;
}

interface CompletionRead {
  t: BoardTemplate;
  history: BoardInstance[];
  events: TaskEventRow[];
  ledger: DayLedger;
  /** The day's knee rows as read (kneeRowsOf): what the guard holds the write to. */
  kneeRows: number;
  /**
   * M2: LifeSettings.settledThroughDay and .epochDay as read. A day on or
   * before the cursor and on or after the first Duty day takes no tick
   * (decision 25, duty-economy settledFor).
   */
  settledThrough?: DayKey | null;
  epochDay?: DayKey | null;
  /** M2: the template has an open debt. A one-off with one is made up from its card only (decision 18). */
  debited?: boolean;
  /** M2: a FREEZE_USE covers the day (yesterday only): nothing more is recorded on it (decision 12). */
  frozen?: boolean;
  /** Momentum (lane A): the perks and today's frog, read only when momentum is live on the completion's day. Absent: no momentum. */
  momentum?: MomentumFacts | null;
  /**
   * Defer and abort (task-decisions.ts): a record of yesterday for a must deferred or aborted on
   * that day (a TaskDecision not undone): the day counts as not kept, so it takes no record.
   */
  decidedNotKept?: boolean;
  /**
   * Proof of work (blueprint P23; task-sessions-server readCompletionProof): the template's proof kind, its previous
   * tick and its timers not yet counted, read only while proof is in force on the completion's day. Absent: no proof.
   */
  proof?: CompletionProof | null;
  /**
   * The streak multiplier (blueprint P29; streak-mult-server loadStreakFacts): the judged Full days in a row, read only
   * while it is in force today, the same rows the board projected from. Absent: no multiplier.
   */
  streak?: BoardStreak | null;
}

/**
 * The one read wave a completion needs: the template, its history, the
 * day's ledger, the settlement cursor and epoch, any open debt, and — for a
 * record of yesterday — whether a freeze covers it. On a day momentum is
 * live, also the perks owned and today's frog (readMomentumFacts), in the
 * same wave; on any other day nothing more is read.
 */
async function readForCompletion(
  userId: string,
  templateId: string,
  today: DayKey,
  day: DayKey,
  now: Date
): Promise<(CompletionRead & { row: TemplateRow }) | null> {
  const found = prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: TEMPLATE_SELECT }).then((r) => r);
  const [row, instances, totals, events, settings, debts, frozen, momentum, decided, proof, streak, heads] = await Promise.all([
    found,
    prisma.taskInstance.findMany({
      where: { templateId, userId, day: { gte: dateColumn(addDays(today, -HISTORY_DAYS)) } },
      select: INSTANCE_SELECT,
    }),
    readDayTotals(userId, [day]),
    readDayTaskEvents(userId, [day]),
    prisma.lifeSettings.findUnique({ where: { userId }, select: { settledThroughDay: true, epochDay: true } }),
    prisma.taskInstance.count({ where: { templateId, userId, debtOpen: true } }),
    day < today
      ? prisma.activityEvent.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: freezeUseKey(day) } }, select: { id: true } })
      : Promise.resolve(null),
    momentumLive(day) ? readMomentumFacts(userId, today, now) : Promise.resolve(null),
    // A record of yesterday only: was the must deferred or aborted on that day (task-decisions.ts)?
    day < today
      ? prisma.taskDecision.findFirst({ where: { userId, templateId, day: dateColumn(day), undoneAt: null, compulsory: true }, select: { id: true } })
      : Promise.resolve(null),
    // Proof of work (P23): null, with no read, while it is not in force on `day`.
    readCompletionProof(userId, templateId, day),
    // The streak multiplier (P29): null, with no read, while it is not in force today.
    loadStreakFacts(prisma, userId, today),
    // The head start, for a goal's practice alone: asked for as soon as the row says it is one.
    momentumLive(day) ? found.then((r) => (goalWorkOf(r?.captureKey)?.practice ? loadHeads(userId, now) : null)) : Promise.resolve(null),
  ]);
  if (!row) return null;
  return {
    row,
    t: toBoardTemplate(row, now),
    history: instances.map(toBoardInstance),
    events,
    ledger: ledgerOf(day, totals, events),
    kneeRows: kneeRowsOf(day, totals),
    settledThrough: settings?.settledThroughDay ? keyOfDateColumn(settings.settledThroughDay) : null,
    epochDay: settings?.epochDay ? keyOfDateColumn(settings.epochDay) : null,
    debited: debts > 0,
    frozen: !!frozen,
    ...(momentum ? { momentum: withHeads(momentum, heads) } : {}),
    decidedNotKept: !!decided,
    ...(proof ? { proof } : {}),
    ...(streak ? { streak } : {}),
  };
}

/** A must deferred or aborted on a day counts as not kept that day: no record of it (task-decisions.ts). */
export const DECIDED_NOT_KEPT = "You deferred or aborted this must that day, so the day counts as not kept.";

/** A tick on a task that is deferred now: refused until it is back (task-decisions.ts; a past deferUntil reads as none). */
function deferredRefusalOf(t: BoardTemplate, now: Date): string | null {
  return t.deferUntil ? `Deferred until ${untilLabelOf(t.deferUntil, now)}: it comes back then.` : null;
}

/** Duty's refusal of a tick from a completion read (duty-plan tickRefusalOf): settled, frozen, or a debited one-off. */
function tickRefusalFor(read: CompletionRead, day: DayKey, today: DayKey, rule: boolean): string | null {
  return tickRefusalOf({
    day,
    today,
    launchDay: dutyLaunchDay(),
    cursor: read.settledThrough,
    epochDay: read.epochDay,
    oneOff: !rule,
    debited: !!read.debited,
    frozen: !!read.frozen,
  });
}

function storedCompletion(ev: { id: string; sourceId: string | null; receipt: Prisma.JsonValue; occurredAt: Date }, inst: { id: string; status: string; source: string }, t: BoardTemplate, day: DayKey, slot: number): Completion {
  return {
    instanceId: ev.sourceId ?? inst.id,
    templateId: t.id,
    eventId: ev.id,
    day,
    slot,
    receipt: ev.receipt as unknown as Receipt,
    status: inst.status as InstanceStatus,
    source: inst.source as InstanceSource,
    occurredAt: ev.occurredAt.toISOString(),
    duplicate: true,
  };
}

/** What the latest done slot on a day paid, as a duplicate result; null when nothing on that day is done. */
function doneOnDay(read: CompletionRead, day: DayKey): LifeResult<Completion> | null {
  const done = read.history.filter((i) => i.day === day && isDoneStatus(i.status)).sort((a, b) => b.slot - a.slot)[0];
  if (!done) return null;
  const undone = undoneIds(read.events);
  const ev = [...read.events].reverse().find((e) => e.source === "TASK" && e.sourceId === done.id && !undone.has(e.id));
  return ev ? ok(storedCompletion(ev, done, read.t, day, done.slot)) : fail("Already done.");
}

/**
 * Serialises a player's completions: transaction-scoped, released at commit
 * or rollback. Settlement, the make-up actions, freeze spends and rest
 * declarations take the same lock (M2).
 */
export function lifeLockOp(userId: string) {
  return prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`life-complete:${userId}`}::text))`;
}

export interface FreshnessGuardOptions {
  /** A make-up (M2): its instance must still be MISSED with its debt open. */
  openDebtInstanceId?: string;
  /** A record of yesterday (M2, decision 12): no FREEZE_USE may have landed on `day` ('freeze-use:<day>'). */
  notFrozen?: boolean;
}

/**
 * The freshness guard's SQL (freshnessGuardOp): division by zero unless the
 * day's knee rows are still `kneeRows`; for a one-off, unless it is still
 * open and (M2, decision 18) carries no open debt — settlement charged it
 * between the read and the write, so the retry's re-read answers 'Make it
 * up from its card'; for a make-up, unless its instance is still owed; and
 * for a record of yesterday, unless no freeze has covered the day since.
 */
export function freshnessGuardSql(
  userId: string,
  day: DayKey,
  kneeRows: number,
  oneOffTemplateId: string | null,
  opts: FreshnessGuardOptions = {}
): Prisma.Sql {
  const stillOpen = oneOffTemplateId
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "TaskTemplate" WHERE "id" = ${oneOffTemplateId} AND "completedAt" IS NULL)
      AND NOT EXISTS (SELECT 1 FROM "TaskInstance" WHERE "templateId" = ${oneOffTemplateId} AND "debtOpen")`
    : Prisma.empty;
  const stillOwed = opts.openDebtInstanceId
    ? Prisma.sql`AND EXISTS (SELECT 1 FROM "TaskInstance" WHERE "id" = ${opts.openDebtInstanceId} AND "status" = 'MISSED' AND "debtOpen")`
    : Prisma.empty;
  const notFrozen = opts.notFrozen
    ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "ActivityEvent" WHERE "userId" = ${userId} AND "dedupeKey" = ${freezeUseKey(day)})`
    : Prisma.empty;
  return Prisma.sql`
    SELECT 1 / (CASE WHEN
      (SELECT COUNT(*) FROM "ActivityEvent"
        WHERE "userId" = ${userId} AND "day" = ${day}::date
          AND ("source" IN ('TASK', 'UNDO') OR "rawXp" IS NOT NULL)) = ${kneeRows}::int
      ${stillOpen}
      ${stillOwed}
      ${notFrozen}
    THEN 1 ELSE 0 END)
  `;
}

/**
 * Fails the transaction (division by zero) unless the day's knee rows are
 * still the `kneeRows` the price was read against — and, for a one-off,
 * unless it is still open and not debited; for a make-up (M2), unless its
 * instance is still MISSED with its debt open; for a record of yesterday,
 * unless no freeze covers it. Runs after the lock, as its own statement, so
 * it reads everything committed before this transaction got its turn.
 */
export function freshnessGuardOp(
  userId: string,
  day: DayKey,
  kneeRows: number,
  oneOffTemplateId: string | null,
  opts: FreshnessGuardOptions = {}
) {
  return prisma.$executeRaw(freshnessGuardSql(userId, day, kneeRows, oneOffTemplateId, opts));
}

/**
 * The settled-day guard's SQL (settledDayGuardOp): 22003 when `day` is
 * settled by the one rule, duty-economy settledFor — on or before the
 * cursor and, once a launch day is set, on or after GREATEST(launch,
 * epochDay), the first Duty day. The launch script may set the cursor to
 * firstDutyDay − 1 days before the launch; the floor keeps every pre-launch
 * day open. Without a launch day (a rollback) the cursor alone locks.
 */
export function settledDayGuardSql(userId: string, day: DayKey, launchDay: DayKey | null = dutyLaunchDay()): Prisma.Sql {
  const floor = launchDay ? Prisma.sql`AND ${day}::date >= GREATEST(${launchDay}::date, "epochDay")` : Prisma.empty;
  return Prisma.sql`
    SELECT (CASE WHEN EXISTS (
      SELECT 1 FROM "LifeSettings" WHERE "userId" = ${userId} AND "settledThroughDay" >= ${day}::date ${floor}
    ) THEN 40000 ELSE 1 END)::smallint
  `;
}

/**
 * M2 (decision 25): fails the transaction with SQLSTATE 22003 (a smallint
 * cast overflow) when settlement has already judged `day`. A separate
 * statement after the lock, and a different error from the freshness
 * guard's 22012, so it is never retried: isSettledDay maps it straight to
 * the settled message. Today can never be settled except across 04:00 (an
 * early settle reaches yesterday at most), so ticks and undos dated today
 * carry it only near the day's end (duty-plan needsSettledGuard); a
 * yesterday record, an undo of one and a freeze spend always do.
 */
export function settledDayGuardOp(userId: string, day: DayKey, launchDay: DayKey | null = dutyLaunchDay()) {
  return prisma.$executeRaw(settledDayGuardSql(userId, day, launchDay));
}

function sqlStateOf(err: unknown): string {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const meta = (err.meta ?? {}) as Record<string, unknown>;
    return String(meta.code ?? "");
  }
  return "";
}

/** The freshness guard's failure (22012): someone else's completion landed between this one's read and its write. Retried. */
export function isStaleRead(err: unknown): boolean {
  if (sqlStateOf(err) === "22012") return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /division by zero|22012/i.test(message);
}

/** The settled-day guard's failure (22003): the day was settled first. Never retried. */
export function isSettledDay(err: unknown): boolean {
  if (sqlStateOf(err) === "22003") return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /smallint out of range|22003/i.test(message);
}

type SettleArgs = {
  day: DayKey;
  today: DayKey;
  slot: number;
  minutes?: number | null;
  mvv?: boolean;
  now: Date;
  auto?: boolean;
  countsForStreak?: boolean;
  detail?: string | null;
  /** Momentum §A.6 (completeLinkedCore): the walk that completes the task; prices as SESSION and is stored on the instance. */
  workoutId?: string;
  /**
   * health-2026-10-27.md D12, D13 (completeLinkedCore with asTick): the record session (a run, a swim, a game) this
   * tick counts. Stored on the instance as its workoutId, so the same session never ticks twice; the tick itself is
   * a plain one (never SESSION), priced at the habit's own price.
   */
  countedBy?: string;
  /** Proof of work (P23): the timer this tick names (CompleteOptions.sessionId). */
  sessionId?: string | null;
  /** Pages proof (P24): the pages this tick reports (CompleteOptions.proof's). */
  pages?: number | null;
};

/**
 * What a tick prices with under proof of work (P23): the template with its proof kind, the minutes, the timer it
 * counts (its segments) and the row's timers it closes counting nothing (a report took their place).
 */
interface TickProof {
  template: BoardTemplate;
  minutes: number | null | undefined;
  segments: SessionRow[];
  closes: string[];
  facts: ProofFacts | null;
  /** Pages proof (P24): a pages task's tick in force, and the pages it records on its instance (null: none). */
  pagesOn: boolean;
  pages: number | null;
}

/**
 * Proof of work for one tick (blueprint P23, D20), from the read (CompletionRead.proof, present only while proof is
 * in force on its day): a proof template's full tick needs minutes, reported or from its timer (the one named, else
 * its own of that day not yet counted, every segment), else it is refused (proof.ts PROOF_MINUTES_REFUSAL). The count
 * is bounded by the clock (proof.ts tickWallOf): a timer by the minutes it ran; a report by the time since the task's
 * previous tick that same life day, live (an Again; never a record of yesterday or another day's tick, H9). A named
 * timer must be this row's (timerBelongsTo: today's timer never counts for yesterday). A manual tick that reports its
 * minutes closes the row's timers counting nothing, so none is left running or picked up later. The minimum version,
 * #play, a study task, an automatic or a walk's completion are never gated. Without the read: the tick exactly as before.
 * Pages proof (P24, D21): a pages task's full tick reports its pages, at least its day's target when it has one
 * (pagesRefusalOf); they are recorded on the instance and the receipt, never priced.
 */
function tickProofOf(read: CompletionRead, a: SettleArgs): LifeResult<TickProof> {
  const p = read.proof;
  if (!p) return ok({ template: read.t, minutes: a.minutes, segments: [], closes: [], facts: null, pagesOn: false, pages: null });
  const template: BoardTemplate = p.kind ? { ...read.t, proof: p.kind } : read.t;
  const gated = proofGated(template, a.day, p.launchDay);
  const plain = !a.auto && !a.workoutId && !a.mvv;
  const reported = typeof a.minutes === "number" && Number.isFinite(a.minutes) && a.minutes > 0 ? a.minutes : null;
  // The row's timers (proof.ts timerBelongsTo): today's, and one still running from yesterday; a record's, its day's stopped one.
  const mine = timerGroupsOf(p.sessions.filter((s) => s.templateId === template.id)).filter((g) => timerBelongsTo(groupTimerOf(g), a.day, a.today));
  let segments: SessionRow[] = [];
  if (a.sessionId && plain) {
    const named = p.sessions.find((s) => s.id === a.sessionId && s.templateId === template.id) ?? null;
    if (!named) return fail(TIMER_GONE);
    if (!mine.some((g) => g.some((s) => s.id === named.id))) return fail(TIMER_OTHER_DAY);
    if (reported == null) segments = segmentsWith(p.sessions, named, a.day === a.today ? p.prevTickAt : null);
  } else if (plain && reported == null) {
    const latest = sessionForTick(p.sessions, { templateId: template.id, day: a.day, prevTickAt: p.prevTickAt });
    if (latest) segments = segmentsWith(p.sessions, latest, p.prevTickAt);
  }
  const timed = segments.length > 0 ? groupMinutesOf(segments, a.now) : 0;
  const fromTimer = reported == null && timed >= 1;
  const minutes = reported ?? (fromTimer ? timed : null);
  const pays = !template.intrinsic && !(template.autoMetric && STUDY_METRICS.has(template.autoMetric));
  const refusal = proofRefusalOf({ gated, mvv: a.mvv, auto: a.auto || !!a.workoutId, pays, minutes });
  if (refusal) return fail(refusal);
  // Pages proof (P24): a full tick of a pages task brings its pages (the minimum version and an automatic one bring none).
  const pagesOn = pagesGated(template, a.day, p.launchDay);
  const pages = pagesOn && plain ? pagesQtyOf(a.pages) : null;
  const pagesRefusal = pagesRefusalOf({ gated: pagesOn, target: pagesTargetOf(template), mvv: a.mvv, auto: a.auto || !!a.workoutId, pays, pages });
  if (pagesRefusal) return fail(pagesRefusal);
  const wall = gated && minutes != null ? tickWallOf({ timed: fromTimer ? timed : null, prevTickAt: p.prevTickAt, day: a.day, today: a.today, now: a.now }) : null;
  const counted = fromTimer ? segments : [];
  // A manual tick (a report, or the minimum) closes the row's other timers counting nothing: the tick took their place.
  const closes = !a.auto && !a.workoutId ? mine.flat().filter((s) => !counted.some((c) => c.id === s.id)).map((s) => s.id) : [];
  const latest = counted[counted.length - 1] ?? null;
  return ok({
    template,
    minutes: plain ? (minutes ?? a.minutes) : a.minutes,
    segments: counted,
    closes,
    facts: { launchDay: p.launchDay, wall, session: latest?.id ?? null, ...(pagesOn ? { pages } : {}) },
    pagesOn,
    pages,
  });
}

const RETRY = Symbol("retry");

/**
 * Prices and writes one completion from an already-read wave: the lock,
 * the freshness guard, the instance upsert, the TASK row and the template
 * touch-ups (freeze the grade; mark a one-off complete) in one array.
 * Returns RETRY when the guard found the day moved under it.
 */
async function settleOnce(userId: string, read: CompletionRead, a: SettleArgs): Promise<LifeResult<Completion> | typeof RETRY> {
  const { t, history, events, ledger } = read;
  const existing = history.find((i) => i.day === a.day && i.slot === a.slot) ?? null;
  const undone = undoneIds(events);

  if (existing && isDoneStatus(existing.status)) {
    // Already done: a second tap returns what the first one paid.
    const ev = [...events].reverse().find((e) => e.source === "TASK" && e.sourceId === existing.id && !undone.has(e.id));
    if (ev) return ok(storedCompletion(ev, existing, t, a.day, a.slot));
    return fail("Already done.");
  }

  const rule = ruleOf(t);
  // A one-off is done once, whichever day it was booked on.
  if (!rule && t.completedAt) return fail("Already done.");
  // M2: a settled day takes no tick (decision 25), a frozen yesterday no record
  // (decision 12), and a debited one-off is made up from its card (decision 18).
  const refusal = tickRefusalFor(read, a.day, a.today, !!rule);
  if (refusal) return fail(refusal);

  // Proof of work (P23): read only while it is in force on a.day; a proof template's full tick needs its minutes or timer.
  const tp = tickProofOf(read, a);
  if (!tp.ok) return fail(tp.error);
  const proof = tp.value;

  const streakDays = rule && !a.auto ? streakDaysFor(t, rule, history, a.day) : 0;
  // A one-off whose steps paid a part of it on another day: this tick pays the rest, never the whole price again.
  const before = rule ? 0 : await stepsPaidElsewhere(userId, t.id, a.day, history);
  // Nor its minimum on top of that part.
  if (a.mvv && t.mvv && before > 0) return fail(partPaidRefusal(t.title));
  // Momentum (lane A): only when its facts were read, i.e. momentum is live on a.day; planCompletion holds the gate too.
  const momentum = planMomentumOf(userId, read.momentum, a.now);
  const priced = planCompletion({
    template: proof.template,
    day: a.day,
    today: a.today,
    slot: a.slot,
    minutes: proof.minutes,
    mvv: a.mvv,
    ledger,
    streakDays,
    auto: a.auto,
    ...(before > 0 ? { steps: restShareOf({ done: 1, total: 1, before }), finishes: true } : {}),
    ...(momentum ? { momentum } : {}),
    ...(a.workoutId ? { session: true } : {}),
    ...(proof.facts ? { proof: proof.facts } : {}),
    // The streak multiplier (P29): the run read in this wave, for the completion's day (planCompletion holds the gate).
    ...(read.streak ? { streak: planStreakOf({ streak: read.streak, today: a.today }, a.day) } : {}),
  });
  // It stays a whole tick: a step ticked or unticked later never re-prices it (stepTickOnce).
  const plan = { ...priced, receipt: wholeTickReceipt(priced.receipt) };

  // Each undo of this slot bumps the attempt, so re-completing writes a new
  // row under a new key rather than colliding with the one that was undone.
  const attempt = existing ? events.filter((e) => e.source === "UNDO" && e.sourceId === existing.id).length : 0;
  const instanceId = existing?.id ?? newId();
  const event = taskEventInput(plan, {
    templateId: t.id,
    track: t.track,
    instanceId,
    day: a.day,
    slot: a.slot,
    attempt,
    now: a.now,
    countsForStreak: a.countsForStreak,
    detail: a.detail,
  });
  const minutes = Math.round(plan.receipt.minutes) || null;
  const dayCol = dateColumn(a.day);
  // Pages proof (P24, migration 20270102000000_proof_qty): only a pages task's tick in force writes the two columns (a
  // re-tick of an undone slot clears what the first wrote when it brings none); every other tick's row is as before.
  const pagesCols = proof.pagesOn ? (proof.pages != null ? { proofKind: "PAGES", proofQty: proof.pages } : { proofKind: null, proofQty: null }) : null;

  const ops: Prisma.PrismaPromise<unknown>[] = [
    lifeLockOp(userId),
    // M2 (decision 25): its own statement, 22003, never retried. A tick dated
    // today carries it only near 04:00, the one time today can be settled.
    ...(needsSettledGuard(a.day, a.today, a.now) ? [settledDayGuardOp(userId, a.day)] : []),
    freshnessGuardOp(userId, a.day, read.kneeRows, rule ? null : t.id, { notFrozen: a.day < a.today }),
    prisma.taskInstance.upsert({
      where: { templateId_day_slot: { templateId: t.id, day: dayCol, slot: a.slot } },
      create: {
        id: instanceId,
        userId,
        templateId: t.id,
        day: dayCol,
        slot: a.slot,
        status: plan.status,
        source: plan.source,
        completedAt: a.now,
        minutes,
        xpPaid: plan.receipt.xp,
        ...(a.workoutId ? { workoutId: a.workoutId } : a.countedBy ? { workoutId: a.countedBy } : {}),
        ...(pagesCols?.proofKind ? pagesCols : {}),
      },
      update: {
        status: plan.status,
        source: plan.source,
        completedAt: a.now,
        minutes,
        xpPaid: plan.receipt.xp,
        // A tick by hand over an undone one names no session: the one it named before has nothing to do with it.
        workoutId: a.workoutId ?? a.countedBy ?? null,
        ...(pagesCols ?? {}),
      },
    }),
    activityOp(userId, event),
    // The grade freezes at the first completion: from here on neither the AI
    // nor a resize can change what this task is worth.
    prisma.taskTemplate.updateMany({ where: { id: t.id, gradeFrozenAt: null }, data: { gradeFrozenAt: a.now } }),
  ];
  // The TASK row: after the lock, the guards (the settled one only when carried) and the instance.
  const EVENT_AT = ops.length - 2;
  if (!rule) {
    ops.push(prisma.taskTemplate.updateMany({ where: { id: t.id, completedAt: null }, data: { completedAt: a.now } }));
  }
  // Proof of work (P23): the timer this tick counted is counted once (each segment's share set, stopped if it still
  // ran); the row's timers a report took the place of are closed counting nothing.
  if (proof.segments.length > 0) ops.push(...countSessionOps(userId, proof.segments, plan.receipt.minutes, a.now));
  if (proof.closes.length > 0) ops.push(...closeSessionOps(userId, proof.closes, a.now));

  try {
    const results = await prisma.$transaction(ops);
    const created = results[EVENT_AT] as { id: string };
    return ok({
      instanceId,
      templateId: t.id,
      eventId: created.id,
      day: a.day,
      slot: a.slot,
      receipt: plan.receipt,
      status: plan.status,
      source: plan.source,
      occurredAt: a.now.toISOString(),
      duplicate: false,
    });
  } catch (err) {
    if (isSettledDay(err)) return fail(settledTickMessage(a.day));
    if (isStaleRead(err)) return RETRY;
    if (!isDuplicateActivity(err)) throw err;
    // Another request recorded this tick first (a second device, a retried
    // action). Whatever it stored is the answer.
    const [ev, inst] = await Promise.all([
      prisma.activityEvent.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey: event.dedupeKey! } } }),
      prisma.taskInstance.findUnique({ where: { templateId_day_slot: { templateId: t.id, day: dayCol, slot: a.slot } }, select: INSTANCE_SELECT }),
    ]);
    if (ev && inst) return ok(storedCompletion(ev, inst, t, a.day, a.slot));
    return fail("That tick is already being recorded.");
  } finally {
    invalidate("life", "activity");
  }
}

/**
 * settleOnce, re-read and re-priced when another completion lands between
 * the read and the write (the freshness guard), a few times at most.
 */
async function settleCompletion(
  userId: string,
  read: CompletionRead,
  a: SettleArgs,
  reread: () => Promise<CompletionRead | null>
): Promise<LifeResult<Completion>> {
  let current = read;
  for (let attempt = 1; ; attempt++) {
    const res = await settleOnce(userId, current, a);
    if (res !== RETRY) return res;
    if (attempt >= SETTLE_ATTEMPTS) return fail("Another tick was being recorded at the same moment. Try again.");
    const next = await reread();
    if (!next) return fail("That task no longer exists.");
    current = next;
  }
}

/**
 * A main goal's practice leaves the board when its test is passed. One done today stays in what was done until the day
 * turns, read as a one-off that is finished. Asked only when a done row's task is not on the board.
 */
async function goalPracticesDone(userId: string, today: DayKey, onBoard: readonly { id: string }[], rows: readonly { templateId: string; day: Date; status: string }[]): Promise<TemplateRow[]> {
  const here = new Set(onBoard.map((t) => t.id));
  const ids = rows.filter((i) => isDoneStatus(i.status) && !here.has(i.templateId) && keyOfDateColumn(i.day) === today).map((i) => i.templateId);
  if (ids.length === 0) return [];
  const gone = await prisma.taskTemplate.findMany({ where: { userId, id: { in: ids }, captureKey: { startsWith: GOAL_TASK_PREFIX }, archivedAt: { not: null } }, select: TEMPLATE_SELECT });
  return gone.map((r) => ({ ...r, recurrence: null, dueDay: dateColumn(today), planDay: null, completedAt: r.archivedAt }));
}

/** A main goal's "Plan stage N" (goal-day.ts) is done by planning the stage, which takes it off the board. */
const GOAL_PLAN_FIRST = "Open the goal and plan the stage. That takes this off your day.";
/** A year goal's proof is answered, not ticked: passed or not yet, with its figure (year-goal-day.ts answerProof). */
export const YEAR_PROOF_FIRST = "Open the goal and say how the proof went: passed, or not yet.";
/** What was said of a proof closed its month and was paid: it isn't taken back with a tick. */
export const YEAR_PROOF_STANDS = "That was your month's test. Your answer stands.";
function completableReason(t: BoardTemplate, row: TemplateRow, proof = false): string | null {
  if (row.archivedAt) return "That task is archived.";
  if (t.kind === "GOAL") return "Goals move through their steps, not a tick.";
  if (t.kind === "IDEA_DRAFT") return "An idea draft is finished on the Add page.";
  if (goalTaskOf(row.captureKey)?.kind === "n") return GOAL_PLAN_FIRST;
  if (!proof && yearTaskOf(row.captureKey)?.kind === "proof") return YEAR_PROOF_FIRST;
  return null;
}

/**
 * Completes a task on today or yesterday (the day is checked against the
 * server's clock, never taken on trust), at its estimate or at reported
 * minutes, in full or as its minimum version. Pays exactly the price the
 * board projected against the same ledger. Idempotent on a double tap.
 *
 * Only what the board offers is accepted (completionBlockOf, the board's
 * own lane rule): a repeating task on a day it is due, yesterday only for
 * what was due yesterday. The slot is the server's: the first completion
 * of the day is slot 0, and a day already done returns what it paid —
 * another slot is 'Again' (againCore), which requires a first one.
 */
export async function completeInstanceCore(userId: string, templateId: string, opts: CompleteOptions = {}): Promise<LifeResult<Completion>> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const day = resolveDay(opts.day, today);
  if (!day) return fail("The board is out of date: that day can no longer be recorded. Refresh and try again.");

  const load = () => readForCompletion(userId, templateId, today, day, now);
  const read = await load();
  if (!read) return fail("That task no longer exists.");
  const { t, row } = read;
  const reason = completableReason(t, row, opts.yearProof) ?? deferredRefusalOf(t, now);
  if (reason) return fail(reason);

  // A work tab's task (work-boards.ts): recorded, never paid. No ledger row, no Duty, no price (completeWorkCore).
  if (row.boardId) return completeWorkCore(userId, read, { day, today, slot: null, minutes: opts.minutes, mvv: opts.mvv, now });
  if (read.decidedNotKept) return fail(DECIDED_NOT_KEPT);

  // Its steps paid a part of it already: its minimum is off (settleOnce holds the same for a part another day paid).
  if (opts.mvv && t.mvv && (day === today || !ruleOf(t)) && partPaidOn(read, day)) return fail(partPaidRefusal(t.title));

  // Its steps paid a part of it today and it still stands open: this tick finishes them, as the board's own does (the
  // phone sends every tick here).
  if (day === today && !opts.mvv && partPaidOn(read, today)) {
    const rest = await stepTickCore(userId, templateId, { stepId: null, done: true }, now);
    if (!rest.ok) return rest;
    if (rest.value.instanceId && rest.value.receipt) {
      return ok({
        instanceId: rest.value.instanceId,
        templateId: t.id,
        eventId: null,
        day,
        slot: 0,
        receipt: rest.value.receipt,
        status: timingOf(t, day) === "LATE" ? "DONE_LATE" : "DONE",
        source: "manual",
        occurredAt: now.toISOString(),
        duplicate: false,
      });
    }
  }

  // Done on that day already (a double tap, a retry): the first tick's receipt.
  const repeat = doneOnDay(read, day);
  if (repeat) return repeat;

  const rule = ruleOf(t);
  // M2, up front from the read: a settled day is closed to ticks and records
  // (decision 25, settledFor: never a day before the first Duty day), a
  // frozen yesterday to records (decision 12), and a one-off with an open
  // debt has only its make-up card (decision 18). settleOnce holds all three
  // again at write time, and the guards in its array after the lock.
  const refusal = tickRefusalFor(read, day, today, !!rule);
  if (refusal) return fail(refusal);

  const block = completionBlockOf({
    t,
    rule,
    day,
    today,
    lastDone: lastDoneOf(read.history),
    onDay: read.history.filter((i) => i.day === day),
  });
  if (block) return fail(block);

  // A study task completes itself; a manual tick is accepted only once its
  // target is met (and then pays 0, like the auto-completion would).
  if (t.autoMetric && STUDY_METRICS.has(t.autoMetric)) {
    if (day !== today) return fail("A study task only completes on its own day.");
    const needsDue = t.autoMetric !== "IDEAS";
    const dueNow = needsDue ? await loadDueNow(today, now) : null;
    const plans = planAutoCompletions({
      templates: [t],
      today,
      counts: { reviews: read.ledger.reviews, ideas: read.ledger.ideas, dueNow },
      doneToday: new Set(),
      lastDone: {},
    });
    if (plans.length === 0) return fail("This completes itself when your reviews reach the target.");
    return settleCompletion(
      userId,
      read,
      { day, today, slot: 0, now, auto: true, countsForStreak: plans[0].state.worked, detail: plans[0].state.label },
      load
    );
  }

  return settleCompletion(userId, read, { day, today, slot: 0, minutes: opts.minutes, mvv: opts.mvv, now, sessionId: opts.sessionId, pages: tickPagesOf(opts.proof) }, load);
}

/** 'Again': the same habit once more today, in the next slot. Repeat decay prices it lower. */
export async function againCore(userId: string, templateId: string, opts: CompleteOptions = {}): Promise<LifeResult<Completion>> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const load = () => readForCompletion(userId, templateId, today, today, now);
  const read = await load();
  if (!read) return fail("That task no longer exists.");
  const reason = completableReason(read.t, read.row) ?? deferredRefusalOf(read.t, now);
  if (reason) return fail(reason);
  if (!ruleOf(read.t)) return fail("Again is for repeating tasks.");
  // A pages task (P24) is ticked by hand, so it takes an Again like any habit; every other metric completes itself.
  if (completesItself(read.t.autoMetric)) return fail("A study task completes once a day.");
  const onDay = read.history.filter((i) => i.day === today);
  if (!onDay.some((i) => isDoneStatus(i.status))) return fail("Do it once first.");
  const slot = Math.max(...onDay.map((i) => i.slot)) + 1;
  if (slot > SLOT_MAX) return fail("That's plenty for one day.");
  if (read.row.boardId) return completeWorkCore(userId, read, { day: today, today, slot, minutes: opts.minutes, mvv: opts.mvv, now });
  return settleCompletion(userId, read, { day: today, today, slot, minutes: opts.minutes, mvv: opts.mvv, now, sessionId: opts.sessionId, pages: tickPagesOf(opts.proof) }, load);
}

// ── A walk that completes an exercise task (momentum.md §A.6) ─────────────

/** Tries completeLinkedCore makes when its write finds the day already ticked under it (a second device, a retried call). */
const LINK_ATTEMPTS = 2;

/**
 * 'One payment for one walk' (momentum.md §A.6), for the walk's writer (lane
 * B, exercise-server): completes `day`'s instance of a personal EXERCISE
 * template as source 'auto:workout', the instance carrying `workoutId`, with
 * a TASK row of pay mode SESSION (K 0, 'paid by the walk', sink NONE,
 * countsForStreak true), so the walk is the one payment. Written like a tick:
 * one array behind the completions' lock and the freshness guard
 * (settleCompletion), and only what the board would accept
 * (completionBlockOf, Duty's refusals). `minutes` is the walk's, as reported
 * minutes; `at` is the write's instant, `day` today or yesterday by it.
 *
 * Idempotent. When the template is already done on `day`, nothing new is
 * written: the same walk again answers tickedRaw null, as the first call
 * did; any other tick answers the raw the day's live TASK rows of the
 * template paid, and the walk tops itself up by max(0, raw − tickedRaw).
 * Refused ({ok: false}): a work tab's task, a template that is not EXERCISE
 * (or is a goal, an idea draft or study-linked), or a day momentum is not
 * live on (linkedTickPlanOf).
 *
 * `asTick` (health-2026-10-27.md D12, D13: a record kind's session, a run, a
 * swim, a game, never a walk) writes the tick a manual tick of the habit
 * would: the plain path (no workoutId, so never SESSION; the habit's own
 * price, its proof rules with the session's minutes as the report, its
 * streak unit), with the manual tick's own refusals too (an archived, goal,
 * idea-draft or deferred template, a must decided not kept). The instance
 * carries the session (countedBy), so the same session again answers
 * tickedRaw null and writes nothing; any other tick that day answers its raw
 * and nothing is written (the session itself then pays what it is worth above
 * that tick: exercise-server.ts paySession).
 * Without it, the walk's tick exactly as above.
 */
export async function completeLinkedCore(input: {
  userId: string;
  templateId: string;
  day: DayKey;
  workoutId: string;
  minutes: number;
  at: Date;
  /** A record session's link: the habit's own tick, never SESSION (see above). */
  asTick?: boolean;
}): Promise<{ ok: true; instanceId: string; tickedRaw: number | null } | { ok: false; error: string }> {
  const { userId, templateId, workoutId, at } = input;
  const today = todayKey(at);
  const day = resolveDay(input.day, today);
  if (!day) return { ok: false, error: "A walk completes a task only today or yesterday." };
  const load = () => readForCompletion(userId, templateId, today, day, at);

  for (let attempt = 1; ; attempt++) {
    const read = await load();
    if (!read) return { ok: false, error: "That task no longer exists." };
    const { t, row } = read;
    if (row.archivedAt) return { ok: false, error: "That task is archived." };
    if (yearTaskOf(row.captureKey)?.kind === "proof") return { ok: false, error: YEAR_PROOF_FIRST };

    // The day's done instances of the template, with the walk each carries and the raw its live TASK rows paid.
    const doneOnTheDay = read.history.filter((i) => i.day === day && isDoneStatus(i.status));
    const walks =
      doneOnTheDay.length > 0 && !row.boardId
        ? await prisma.taskInstance.findMany({ where: { userId, id: { in: doneOnTheDay.map((i) => i.id) } }, select: { id: true, workoutId: true } })
        : [];
    const undone = undoneIds(read.events);
    const plan = linkedTickPlanOf({
      template: { kind: t.kind, category: t.category, boardId: row.boardId, autoMetric: t.autoMetric },
      live: momentumLive(day),
      workoutId,
      done: doneOnTheDay.map((i) => {
        const paid = read.events.filter((e) => e.source === "TASK" && e.sourceId === i.id && !undone.has(e.id));
        return {
          instanceId: i.id,
          slot: i.slot,
          workoutId: walks.find((w) => w.id === i.id)?.workoutId ?? null,
          raw: paid.length > 0 ? paid.reduce((s, e) => s + (e.rawXp ?? 0), 0) : null,
        };
      }),
    });
    if (plan.kind === "refuse") return { ok: false, error: plan.error };
    if (plan.kind === "ticked") return { ok: true, instanceId: plan.instanceId, tickedRaw: plan.tickedRaw };
    // Another write landed first (a duplicate answer): read again, and answer from the tick that stands.
    if (attempt > LINK_ATTEMPTS) return { ok: false, error: "Another tick was being recorded at the same moment. Try again." };

    const rule = ruleOf(t);
    const refusal = tickRefusalFor(read, day, today, !!rule);
    if (refusal) return { ok: false, error: refusal };
    const block = completionBlockOf({ t, rule, day, today, lastDone: lastDoneOf(read.history), onDay: read.history.filter((i) => i.day === day) });
    if (block) return { ok: false, error: block };
    // A record session's tick is a manual tick: the manual tick's own refusals hold for it too (completeInstanceCore).
    if (input.asTick) {
      const manual = completableReason(t, row) ?? deferredRefusalOf(t, at) ?? (read.decidedNotKept ? DECIDED_NOT_KEPT : null);
      if (manual) return { ok: false, error: manual };
    }

    const minutes = Number.isFinite(input.minutes) && input.minutes > 0 ? input.minutes : null;
    const res = await settleCompletion(
      userId,
      read,
      input.asTick
        ? { day, today, slot: 0, minutes, now: at, countedBy: workoutId }
        : { day, today, slot: 0, minutes, now: at, countsForStreak: true, detail: "completed by a walk", workoutId },
      load
    );
    if (!res.ok) return { ok: false, error: res.error };
    if (!res.value.duplicate) return { ok: true, instanceId: res.value.instanceId, tickedRaw: null };
  }
}

// ── Steps (subtasks) ──────────────────────────────────────────────────────

/** A step tick's result: the steps ticked, and what the task's one TASK row pays now. */
export interface StepTick {
  templateId: string;
  /** The step ids ticked today, after the change. */
  done: string[];
  total: number;
  /** What the task pays now (0 when nothing is paid). */
  xp: number;
  /** The change in what the task pays (after − before). */
  delta: number;
  /** Every step done and paid in full. */
  full: boolean;
  /** The paying row, when one stands. */
  instanceId: string | null;
  receipt: Receipt | null;
}

/**
 * A one-off's ledger rows on days other than `day`. Asked only when another day has a done row of it, so an ordinary
 * tick reads nothing more.
 */
async function paidElsewhere(userId: string, templateId: string, day: DayKey, history: readonly BoardInstance[]) {
  if (!history.some((i) => i.day !== day && isDoneStatus(i.status))) return [];
  return prisma.activityEvent.findMany({
    where: { userId, templateId, source: { in: ["TASK", "UNDO"] }, day: { not: dateColumn(day) } },
    select: { id: true, source: true, dedupeKey: true, occurredAt: true, receipt: true },
  });
}

/** The share of a one-off's price that days other than `day` paid through its steps. */
async function stepsPaidElsewhere(userId: string, templateId: string, day: DayKey, history: readonly BoardInstance[]): Promise<number> {
  return paidShareOf(await paidElsewhere(userId, templateId, day, history));
}

/** Whether the one done row of the task on `day` is a part its steps paid, with the task still open. */
function partPaidOn(read: CompletionRead, day: DayKey): boolean {
  const done = read.history.filter((i) => i.day === day && isDoneStatus(i.status));
  if (done.length !== 1 || done[0].slot !== 0) return false;
  const undone = undoneIds(read.events);
  const ev = [...read.events].reverse().find((e) => e.source === "TASK" && e.sourceId === done[0].id && !undone.has(e.id));
  return isPartPaid({ recurring: !!ruleOf(read.t), completed: !!read.t.completedAt }, paidByStepsOf(ev?.receipt ?? null));
}

/** The day's ledger without one of its TASK rows: the base a re-price is read against. */
function ledgerWithout(ledger: DayLedger, ev: { id: string; xp: number; rawXp: number | null; sink: string }): DayLedger {
  return {
    ...ledger,
    rawBefore: Math.max(0, ledger.rawBefore - (ev.rawXp ?? 0)),
    lifeXp: ev.sink === "TRACK" ? ledger.lifeXp - ev.xp : ledger.lifeXp,
    completions: ledger.completions.filter((c) => c.eventId !== ev.id),
  };
}

/**
 * Ticks one of a task's steps today (or every step: `stepId` null), and re-prices what the task pays
 * (src/lib/subtasks.ts stepPayOf): the share ticked, through the task's one TASK row on slot 0. A change undoes the
 * row that stood (an UNDO that negates it exactly) and writes the new one under the next attempt's key, in the same
 * transaction as the ticks, the instance and the guards a completion takes, so the day's ledger always nets to what
 * the task pays now. Nothing ticked, or a must not finished, pays nothing (the instance reads UNDONE). A task already
 * paid by a whole tick (Done, its minimum, a make-up) keeps that payment: its steps are only a checklist then.
 *
 * A one-off's ticks stay from day to day, and today pays only the share its earlier days have not (restShareOf). A step
 * ticked on an earlier day can be unticked, but what that day paid stands, so ticking it again pays nothing twice.
 */
export async function stepTickCore(
  userId: string,
  templateId: string,
  change: { stepId: string | null; done: boolean },
  now: Date = new Date()
): Promise<LifeResult<StepTick>> {
  const today = todayKey(now);
  const day = today;
  const load = () => readForCompletion(userId, templateId, today, day, now);
  for (let attempt = 1; ; attempt++) {
    const read = await load();
    if (!read) return fail("That task no longer exists.");
    const res = await stepTickOnce(userId, read, change, day, today, now);
    if (res !== RETRY) return res;
    if (attempt >= SETTLE_ATTEMPTS) return fail("Another tick was being recorded at the same moment. Try again.");
  }
}

async function stepTickOnce(
  userId: string,
  read: CompletionRead & { row: TemplateRow },
  change: { stepId: string | null; done: boolean },
  day: DayKey,
  today: DayKey,
  now: Date
): Promise<LifeResult<StepTick> | typeof RETRY> {
  // A work tab's task: its steps are recorded and finish it, and nothing is paid (workStepTick).
  if (read.row.boardId) return workStepTick(userId, read, change, day, today, now);
  const { t, row, history, events } = read;
  const reason = completableReason(t, row);
  if (reason) return fail(reason);
  if (!stepsAllowed(t)) return fail("This task can't have steps.");
  const dayCol = dateColumn(day);
  const rule = ruleOf(t);
  // A habit's ticks are its day's; a one-off's stay until it is done.
  const tickDays = rule ? dayCol : { lte: dayCol };

  let steps: { id: string }[];
  let ticks: { subtaskId: string }[];
  let elsewhere: Awaited<ReturnType<typeof paidElsewhere>>;
  try {
    [steps, ticks, elsewhere] = await Promise.all([
      prisma.taskSubtask.findMany({ where: { userId, templateId: t.id, archivedAt: null }, orderBy: [{ ord: "asc" }, { createdAt: "asc" }], select: { id: true } }),
      prisma.taskSubtaskTick.findMany({ where: { userId, templateId: t.id, day: tickDays }, select: { subtaskId: true } }),
      rule ? [] : paidElsewhere(userId, t.id, day, history),
    ]);
  } catch (err) {
    if (isMissingSubtaskTable(err)) return fail(STEPS_NOT_READY);
    throw err;
  }
  if (steps.length === 0) return fail("This task has no steps.");
  const paidBefore = paidShareOf(elsewhere);
  const ids = steps.map((s) => s.id);
  if (change.stepId !== null && !ids.includes(change.stepId)) return fail("That step is no longer here.");
  const before = new Set(ticks.map((x) => x.subtaskId).filter((id) => ids.includes(id)));
  const after = nextTicks(ids, before, change);
  const added = [...after].filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !after.has(id));
  const all = after.size === ids.length;

  const refusal = tickRefusalFor(read, day, today, !!rule);
  if (refusal) return fail(refusal);

  // The row that pays slot 0 today, if any, and whether steps paid it (then it is re-priced) or a whole tick did.
  const inst = history.find((i) => i.day === day && i.slot === 0) ?? null;
  const undone = undoneIds(events);
  const live = inst ? ([...events].reverse().find((e) => e.source === "TASK" && e.sourceId === inst.id && !undone.has(e.id)) ?? null) : null;
  const liveSteps = live ? paidByStepsOf(live.receipt) : null;
  const wholeTick = !!inst && isDoneStatus(inst.status) && !liveSteps;
  // Or a whole tick recorded for another day closed the one-off (yesterday's, after a part today).
  const undoneElsewhere = undoneIds(elsewhere);
  const closedElsewhere =
    !!t.completedAt &&
    elsewhere.some((e) => e.source === "TASK" && !undoneElsewhere.has(e.id) && !paidByStepsOf(e.receipt) && e.occurredAt.getTime() >= Date.parse(t.completedAt!));

  const tickOps = (): Prisma.PrismaPromise<unknown>[] => [
    ...(removed.length > 0 ? [prisma.taskSubtaskTick.deleteMany({ where: { userId, templateId: t.id, day: tickDays, subtaskId: { in: removed } } })] : []),
    ...(added.length > 0 ? [prisma.taskSubtaskTick.createMany({ data: added.map((subtaskId) => ({ userId, templateId: t.id, subtaskId, day: dayCol })), skipDuplicates: true })] : []),
  ];
  const result = (xp: number, delta: number, full: boolean, instanceId: string | null, receipt: Receipt | null): StepTick => ({
    templateId: t.id,
    done: ids.filter((id) => after.has(id)),
    total: ids.length,
    xp,
    delta: Math.round(delta * 1000) / 1000,
    full,
    instanceId,
    receipt,
  });
  const write = async (ops: Prisma.PrismaPromise<unknown>[]): Promise<LifeResult<StepTick> | typeof RETRY | null> => {
    try {
      await prisma.$transaction(ops);
      return null;
    } catch (err) {
      if (isSettledDay(err)) return fail(settledTickMessage(day));
      if (isStaleRead(err)) return RETRY;
      if (isMissingSubtaskTable(err)) return fail(STEPS_NOT_READY);
      if (isDuplicateActivity(err)) return RETRY;
      throw err;
    } finally {
      invalidate("life", "activity");
    }
  };

  // Paid by a whole tick: the ticks are a checklist, the payment stands.
  if (wholeTick || closedElsewhere) {
    const ops = tickOps();
    if (ops.length > 0) {
      const failed = await write(ops);
      if (failed) return failed;
    }
    const standing = inst && isDoneStatus(inst.status) ? inst : null;
    return ok(result(standing?.xpPaid ?? live?.xp ?? 0, 0, true, standing?.id ?? null, (live?.receipt as unknown as Receipt) ?? null));
  }

  // Proof of work (P23): a proof task is paid by its whole tick with its minutes, never through its steps; until then
  // its steps are a checklist (a share a step paid before the launch stands as it is). Pages proof (P24): so is a
  // reading task, paid by its whole tick with its pages.
  if (read.proof && (proofGated(read.proof.kind ? { ...t, proof: read.proof.kind } : t, day, read.proof.launchDay) || pagesGated(t, day, read.proof.launchDay))) {
    const ops = tickOps();
    if (ops.length > 0) {
      const failed = await write(ops);
      if (failed) return failed;
    }
    return ok(result(live?.xp ?? 0, 0, false, live ? inst!.id : null, (live?.receipt as unknown as Receipt) ?? null));
  }

  const pay = stepPayOf({ compulsory: t.compulsory, done: after.size, total: ids.length, before: paidBefore });
  const sameShare = pay.kind === "pay" && liveSteps && liveSteps.done === pay.steps.done && liveSteps.total === pay.steps.total;
  // Nothing to re-price: the share is the one already paid, or nothing was paid and nothing will be.
  if (sameShare || (pay.kind === "none" && !live)) {
    const ops = tickOps();
    if (ops.length > 0) {
      const failed = await write(ops);
      if (failed) return failed;
    }
    const xp = live?.xp ?? 0;
    return ok(result(xp, 0, pay.kind === "pay" && all, live ? inst!.id : null, (live?.receipt as unknown as Receipt) ?? null));
  }

  // The first payment on the day must be one the board offers (due today, a one-off still open).
  if (!live) {
    const block = completionBlockOf({ t, rule, day, today, lastDone: lastDoneOf(history), onDay: history.filter((i) => i.day === day) });
    if (block) return fail(block);
  }

  const ledger = live ? ledgerWithout(read.ledger, live) : read.ledger;
  // Momentum (lane A): S on any paid share; M and X once the steps complete the task (momentumReachOf). Live days only.
  const momentum = planMomentumOf(userId, read.momentum, now);
  const plan =
    pay.kind === "pay"
      ? planCompletion({
          template: t,
          day,
          today,
          slot: 0,
          ledger,
          streakDays: rule ? streakDaysFor(t, rule, history, day) : 0,
          steps: pay.steps,
          ...(all ? { finishes: true } : {}),
          ...(momentum ? { momentum } : {}),
          // Proof of work (P23): an EXERCISE task's step share records that no minutes came (a proof task never gets here).
          ...(read.proof ? { proof: { launchDay: read.proof.launchDay } } : {}),
          // The streak multiplier (P29): a step share is a full tick, so it takes C = m(d) as the whole tick would.
          ...(read.streak ? { streak: planStreakOf({ streak: read.streak, today }, day) } : {}),
        })
      : null;
  const full = pay.kind === "pay" && all;
  const undoCount = inst ? events.filter((e) => e.source === "UNDO" && e.sourceId === inst.id).length : 0;
  const instanceId = inst?.id ?? newId();
  // A one-off this task's own steps finished is closed; one they no longer finish opens again.
  const oneOffOpen = !rule && !t.completedAt;

  const ops: Prisma.PrismaPromise<unknown>[] = [
    lifeLockOp(userId),
    ...(needsSettledGuard(day, today, now) ? [settledDayGuardOp(userId, day)] : []),
    freshnessGuardOp(userId, day, read.kneeRows, oneOffOpen ? t.id : null),
    ...tickOps(),
  ];
  if (live) {
    ops.push(
      activityOp(
        userId,
        undoEventInput(
          { id: live.id, day: keyOfDateColumn(live.day), sink: live.sink as Sink, track: live.track ? asTrack(live.track) : null, templateId: live.templateId, sourceId: live.sourceId, xp: live.xp, rawXp: live.rawXp },
          now
        )
      )
    );
  }
  if (plan) {
    const minutes = Math.round(plan.receipt.minutes) || null;
    ops.push(
      prisma.taskInstance.upsert({
        where: { templateId_day_slot: { templateId: t.id, day: dayCol, slot: 0 } },
        create: { id: instanceId, userId, templateId: t.id, day: dayCol, slot: 0, status: plan.status, source: plan.source, completedAt: now, minutes, xpPaid: plan.receipt.xp },
        update: { status: plan.status, source: plan.source, completedAt: now, minutes, xpPaid: plan.receipt.xp, workoutId: null },
      }),
      activityOp(
        userId,
        taskEventInput(plan, { templateId: t.id, track: t.track, instanceId, day, slot: 0, attempt: undoCount + (live ? 1 : 0), now })
      ),
      prisma.taskTemplate.updateMany({ where: { id: t.id, gradeFrozenAt: null }, data: { gradeFrozenAt: now } })
    );
    if (!rule) {
      ops.push(
        full
          ? prisma.taskTemplate.updateMany({ where: { id: t.id, completedAt: null }, data: { completedAt: now } })
          : prisma.taskTemplate.updateMany({ where: { id: t.id }, data: { completedAt: null } })
      );
    }
  } else if (inst) {
    ops.push(prisma.taskInstance.update({ where: { id: inst.id }, data: { status: "UNDONE", xpPaid: 0, completedAt: null, minutes: null } }));
    if (!rule) ops.push(prisma.taskTemplate.updateMany({ where: { id: t.id }, data: { completedAt: null } }));
  }

  const failed = await write(ops);
  if (failed) return failed;
  const xp = plan?.receipt.xp ?? 0;
  return ok(result(xp, xp - (live?.xp ?? 0), full, plan ? instanceId : null, plan?.receipt ?? null));
}

// ── Undo ──────────────────────────────────────────────────────────────────

/**
 * Undoes a tick within ten minutes on the same life day by appending an
 * UNDO row that negates it exactly (xp, rawXp, and −1 streak unit), so the
 * day nets to zero. The instance reads UNDONE and is reused if ticked again.
 * The grade stays frozen: a tick is what freezes it, and undoing one is not
 * a way to re-size. Takes the completions' lock, so a tick priced at the
 * same moment re-reads the lowered knee base rather than the old one.
 *
 * M2: a tick whose day settlement has since judged stands (decision 25:
 * refused from the read, and by the settled-day guard at write time), and a
 * make-up is undone by undoMakeUpCore (its repayment is reversed too), so it
 * is answered with MAKE_UP_UNDO_ELSEWHERE for the action to route.
 *
 * The result names the tick's template, so the action's after() can hand it
 * to the roadmap's practice writer (F16 seam 6) without another read.
 */
export async function undoCompletionCore(
  userId: string,
  instanceId: string,
  now: Date = new Date()
): Promise<LifeResult<{ instanceId: string; xp: number; templateId: string }>> {
  const [inst, events, settings] = await Promise.all([
    prisma.taskInstance.findFirst({
      where: { id: instanceId, userId },
      select: { id: true, templateId: true, day: true, status: true, source: true, completedAt: true, template: { select: { recurrence: true, boardId: true, captureKey: true } } },
    }),
    prisma.activityEvent.findMany({
      where: { userId, sourceId: instanceId, source: { in: ["TASK", "UNDO"] } },
      orderBy: { occurredAt: "desc" },
      select: { id: true, day: true, source: true, sink: true, track: true, templateId: true, sourceId: true, xp: true, rawXp: true, occurredAt: true, dedupeKey: true, receipt: true },
    }),
    prisma.lifeSettings.findUnique({ where: { userId }, select: { settledThroughDay: true, epochDay: true } }),
  ]);
  if (!inst) return fail("That tick no longer exists.");
  // A work tab's tick (work-boards.ts): no ledger row to negate; the instance goes back to open (undoWorkCore).
  if (inst.template.boardId) return undoWorkCore(userId, inst, now);
  if (!isDoneStatus(inst.status)) return ok({ instanceId, xp: 0, templateId: inst.templateId });
  if (inst.source === "auto:workout") return fail("Your walk completed this one; it can't be undone.");
  if (yearTaskOf(inst.template.captureKey)?.kind === "proof") return fail(YEAR_PROOF_STANDS);
  if (inst.source.startsWith("auto:")) return fail("Your reviews completed this one; it can't be undone.");
  if (inst.source === "make-up") return fail(MAKE_UP_UNDO_ELSEWHERE);
  const instDay = keyOfDateColumn(inst.day);
  const settled = isSettledDayFor(instDay, {
    cursor: settings?.settledThroughDay ? keyOfDateColumn(settings.settledThroughDay) : null,
    epochDay: settings?.epochDay ? keyOfDateColumn(settings.epochDay) : null,
    launchDay: dutyLaunchDay(),
  });
  if (settled) return fail(settledUndoMessage(instDay));

  const undone = new Set(events.filter((e) => e.source === "UNDO" && e.dedupeKey?.startsWith("undo:")).map((e) => e.dedupeKey!.slice(5)));
  const ev = events.find((e) => e.source === "TASK" && !undone.has(e.id));
  if (!ev) return ok({ instanceId, xp: 0, templateId: inst.templateId });
  if (!canUndo(ev.occurredAt, now)) {
    return fail(`Too late to undo: a tick can be undone for ${UNDO_WINDOW_MS / 60_000} minutes, on the same day.`);
  }

  const ops: Prisma.PrismaPromise<unknown>[] = [
    lifeLockOp(userId),
    ...(needsSettledGuard(instDay, todayKey(now), now) ? [settledDayGuardOp(userId, instDay)] : []),
    activityOp(
      userId,
      undoEventInput(
        {
          id: ev.id,
          day: keyOfDateColumn(ev.day),
          sink: ev.sink as Sink,
          track: ev.track ? asTrack(ev.track) : null,
          templateId: ev.templateId,
          sourceId: ev.sourceId,
          xp: ev.xp,
          rawXp: ev.rawXp,
        },
        now
      )
    ),
    prisma.taskInstance.update({ where: { id: inst.id }, data: { status: "UNDONE", xpPaid: 0, completedAt: null, minutes: null } }),
  ];
  if (!inst.template.recurrence) {
    ops.push(prisma.taskTemplate.updateMany({ where: { id: inst.templateId }, data: { completedAt: null } }));
  }
  // A tick its steps paid (stepTickCore): undoing it clears that day's ticked steps too, so the list matches the pay.
  if (paidByStepsOf(ev.receipt)) {
    ops.push(prisma.taskSubtaskTick.deleteMany({ where: { userId, templateId: inst.templateId, day: inst.day } }));
  }
  try {
    await prisma.$transaction(ops);
  } catch (err) {
    // Settled between the read and the write: the tick stands.
    if (isSettledDay(err)) return fail(settledUndoMessage(instDay));
    // Undone already (a double tap on Undo): the first one's row stands.
    if (!isDuplicateActivity(err)) throw err;
  } finally {
    invalidate("life", "activity");
  }
  return ok({ instanceId, xp: -ev.xp, templateId: inst.templateId });
}

/**
 * The template an instance belongs to, or null. One indexed read, for the
 * one path whose result does not name it: a make-up's Undo, routed to
 * duty.ts undoMakeUpCore, whose after() still hands the template to the
 * roadmap's practice writer (F16 seam 6).
 */
export async function templateIdOfInstance(userId: string, instanceId: string): Promise<string | null> {
  const row = await prisma.taskInstance.findFirst({ where: { id: instanceId, userId }, select: { templateId: true } });
  return row?.templateId ?? null;
}

// ── Skip, reschedule, archive ─────────────────────────────────────────────

/**
 * Skips today's occurrence of a repeating task: 0 XP, and its per-duty
 * streak holds rather than breaks. A compulsory task can't be skipped —
 * that is what its minimum version is for.
 */
export async function skipCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<null>> {
  const today = todayKey(now);
  const [row, existing] = await Promise.all([
    prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: { recurrence: true, compulsory: true, archivedAt: true, mvv: true } }),
    prisma.taskInstance.findUnique({
      where: { templateId_day_slot: { templateId, day: dateColumn(today), slot: 0 } },
      select: { status: true, userId: true },
    }),
  ]);
  if (!row || row.archivedAt) return fail("That task no longer exists.");
  if (!row.recurrence) return fail("Only a repeating task can be skipped. Move a one-off to tomorrow instead.");
  if (row.compulsory) {
    return fail(row.mvv ? "A compulsory task can't be skipped. Do its minimum version instead." : "A compulsory task can't be skipped.");
  }
  if (existing && existing.userId !== userId) return fail("That task no longer exists.");
  if (existing && isDoneStatus(existing.status)) return fail("Already ticked today. Undo the tick first, or untick its steps.");
  if (existing?.status === "SKIPPED") return ok(null);

  await prisma.taskInstance.upsert({
    where: { templateId_day_slot: { templateId, day: dateColumn(today), slot: 0 } },
    create: { userId, templateId, day: dateColumn(today), slot: 0, status: "SKIPPED", source: "manual", xpPaid: 0 },
    update: { status: "SKIPPED", completedAt: null, xpPaid: 0, minutes: null },
  });
  invalidate("life", "activity");
  return ok(null);
}

/**
 * The Undo of a skip: that day's SKIPPED occurrence is open again, as undoing a decision leaves one (UNDONE). A day done
 * since stays done, and one that isn't skipped stays as it is: safe to send twice.
 */
export async function unskipCore(userId: string, templateId: string, day: DayKey): Promise<LifeResult<null>> {
  await prisma.taskInstance.updateMany({
    where: { userId, templateId, day: dateColumn(day), slot: 0, status: "SKIPPED" },
    data: { status: "UNDONE" },
  });
  invalidate("life", "activity");
  return ok(null);
}

/**
 * A deadline's planDay when it is moved to `target`: the day it was put off to, or today when its own day is still too
 * far off to be on today's list by itself (placementOf reads both). Moved to today and near its day, it needs none.
 */
function deadlinePlanOf(dueDay: DayKey, target: DayKey, today: DayKey): Date | null {
  return target > today || dueDay > addDays(today, DEADLINE_LOOKAHEAD_DAYS) ? dateColumn(target) : null;
}

/**
 * Moves a one-off to another day. An undated or planned one is re-planned
 * (dueDay = the day, PLANNED). A deadline is only *put off*: planDay takes
 * it off the board until that day while dueDay stays its real deadline, so
 * it is still late after it and still pays the late factor — 'Tomorrow'
 * can neither pull a deadline in nor shed lateness. A compulsory deadline
 * is never put off past its own day (moveBlockOf). 'Tomorrow' on a
 * repeating task skips today instead. Moved to today ('Move to today' on a
 * task planned later, or deferred), it is back on the board at once. The
 * Undo of 'Tomorrow' is undoMoveCore.
 */
export async function rescheduleCore(userId: string, templateId: string, to: "tomorrow" | DayKey, now: Date = new Date()): Promise<LifeResult<{ dueDay: DayKey } | null>> {
  const today = todayKey(now);
  const row = await prisma.taskTemplate.findFirst({
    where: { id: templateId, userId },
    select: { recurrence: true, compulsory: true, dueDay: true, dueKind: true, completedAt: true, archivedAt: true, kind: true, captureKey: true },
  });
  if (!row || row.archivedAt) return fail("That task no longer exists.");
  if (row.recurrence) {
    if (to !== "tomorrow") return fail("A repeating task follows its rule; skip today instead.");
    return skipCore(userId, templateId, now);
  }
  const target = to === "tomorrow" ? addDays(today, 1) : to;
  if (!KEY_RE.test(target)) return fail("Pick today or a later day.");
  // A side quest (P31) never moves past its expiry: it would only be gone on the day it came back.
  const block = moveBlockOf(
    {
      recurrence: null,
      compulsory: row.compulsory,
      dueKind: (row.dueKind as DueKind | null) ?? null,
      dueDay: keyOrNull(row.dueDay),
      completedAt: row.completedAt?.toISOString() ?? null,
      captureKey: row.captureKey,
    },
    target,
    today
  );
  if (block) return fail(block);
  const asTask = row.kind === "IDEA_DRAFT" ? "TASK" : undefined;
  // Moved to today, it is on the board today: a defer's return time no longer hides it (its decision row stays).
  const back = target === today ? { deferUntil: null } : {};
  if (row.dueKind === "DEADLINE" && row.dueDay) {
    await prisma.taskTemplate.update({
      where: { id: templateId },
      data: { planDay: deadlinePlanOf(keyOfDateColumn(row.dueDay), target, today), inbox: false, kind: asTask, ...back },
    });
    invalidate("life", "activity");
    return ok({ dueDay: keyOfDateColumn(row.dueDay) });
  }
  await prisma.taskTemplate.update({
    where: { id: templateId },
    data: { dueDay: dateColumn(target), dueKind: "PLANNED", planDay: null, inbox: false, kind: asTask, ...back },
  });
  invalidate("life", "activity");
  return ok({ dueDay: target });
}

/** Where a one-off stood before 'Tomorrow' moved it (the row the board showed): what its Undo puts back. */
export interface MoveStood {
  dueDay: DayKey | null;
  dueKind: DueKind | null;
  planDay: DayKey | null;
}

/** 'Tomorrow' can't be undone: the task no longer stands where that tap left it. */
export const MOVE_UNDO_CHANGED = "That task has changed since, so it stays where it is.";

/**
 * What the Undo of 'Tomorrow' writes, pure. rescheduleCore overwrites dueDay
 * and dueKind of anything that is not a deadline, so the days it stood on
 * come back from the board that made the move (`was`), and only onto a row
 * that still stands exactly where the move left it: a deadline put off to
 * tomorrow, or a one-off planned for tomorrow. A deadline's own day is never
 * taken from `was`, and `was` can't make one: the undo is no way to set or
 * shed a deadline. Every day it puts back is today or earlier, since the
 * task was on today's board.
 */
export function planUndoMove(row: MoveStood, was: MoveStood, today: DayKey, to: DayKey = addDays(today, 1)): { ok: true; data: MoveStood } | { ok: false; error: string } {
  const refuse = { ok: false as const, error: MOVE_UNDO_CHANGED };
  if (to <= today) return refuse;
  const shown = (d: DayKey | null): DayKey | null => (d && KEY_RE.test(d) && d <= today ? d : null);
  if (row.dueKind === "DEADLINE" && row.dueDay) {
    if (row.planDay !== to || was.dueKind !== "DEADLINE" || was.dueDay !== row.dueDay) return refuse;
    return { ok: true, data: { dueDay: row.dueDay, dueKind: "DEADLINE", planDay: shown(was.planDay) } };
  }
  if (row.dueDay !== to || row.planDay || was.dueKind === "DEADLINE") return refuse;
  if (was.dueDay && !shown(was.dueDay)) return refuse;
  return { ok: true, data: { dueDay: was.dueDay, dueKind: was.dueDay ? "PLANNED" : null, planDay: shown(was.planDay) } };
}

/** The Undo of 'Tomorrow', or of another day (`to`), on a one-off (planUndoMove), compare-and-set on the days it read. */
export async function undoMoveCore(userId: string, templateId: string, was: MoveStood, now: Date = new Date(), to?: DayKey): Promise<LifeResult<null>> {
  const row = await prisma.taskTemplate.findFirst({
    where: { id: templateId, userId, archivedAt: null, completedAt: null, recurrence: null, inbox: false },
    select: { dueDay: true, dueKind: true, planDay: true },
  });
  if (!row) return fail(MOVE_UNDO_CHANGED);
  const plan = planUndoMove({ dueDay: keyOrNull(row.dueDay), dueKind: (row.dueKind as DueKind | null) ?? null, planDay: keyOrNull(row.planDay) }, was, todayKey(now), to);
  if (!plan.ok) return fail(plan.error);
  const { dueDay, dueKind, planDay } = plan.data;
  const res = await prisma.taskTemplate.updateMany({
    where: { id: templateId, userId, archivedAt: null, completedAt: null, dueDay: row.dueDay, dueKind: row.dueKind, planDay: row.planDay },
    data: { dueDay: dueDay ? dateColumn(dueDay) : null, dueKind, planDay: planDay ? dateColumn(planDay) : null },
  });
  if (res.count === 0) return fail(MOVE_UNDO_CHANGED);
  invalidate("life", "activity");
  return ok(null);
}

// ── The rule over time: the akrasia horizon (M2 F3) ───────────────────────

/** The columns a rule edit reads, and compares again when it writes. */
const RULE_SELECT = {
  id: true,
  compulsory: true,
  compulsoryOnRest: true,
  inbox: true,
  kind: true,
  recurrence: true,
  startDay: true,
  dueDay: true,
  dueKind: true,
  archivedAt: true,
  createdAt: true,
  pendingChange: true,
  /** Read, never compared (ruleWhere): an unarchive's roadmap check keys on it (unarchiveCore). */
  krMetric: true,
  /** Read, never compared: a work tab's task (work-boards.ts) has no Duty, so its rule edits are always immediate. */
  boardId: true,
} satisfies Prisma.TaskTemplateSelect;

type RuleReadRow = Prisma.TaskTemplateGetPayload<{ select: typeof RULE_SELECT }>;

function ruleRowOf(r: RuleReadRow): RuleRow {
  return {
    compulsory: r.compulsory,
    compulsoryOnRest: r.compulsoryOnRest,
    inbox: r.inbox,
    kind: r.kind,
    recurrence: r.recurrence,
    startDay: keyOfDateColumn(r.startDay),
    dueDay: keyOrNull(r.dueDay),
    dueKind: r.dueKind,
    archivedAt: r.archivedAt,
    createdAt: r.createdAt,
    pendingChange: r.pendingChange,
  };
}

/**
 * Compare-and-set: the row as it was read, on every column a rule edit
 * reads. Settlement's housekeeping (applying a `next`, pruning a prior
 * segment) rewrites these columns too, so an edit read before it lands
 * matches nothing and is planned again rather than writing over it.
 */
function ruleWhere(userId: string, r: RuleReadRow): Prisma.TaskTemplateWhereInput {
  return {
    id: r.id,
    userId,
    compulsory: r.compulsory,
    compulsoryOnRest: r.compulsoryOnRest,
    inbox: r.inbox,
    archivedAt: r.archivedAt,
    pendingChange: r.pendingChange == null ? { equals: Prisma.AnyNull } : { equals: r.pendingChange as Prisma.InputJsonValue },
  };
}

/** A RuleWrite as Prisma columns (a cleared pendingChange is Prisma.DbNull). */
function ruleData(w: RuleWrite): Prisma.TaskTemplateUpdateManyMutationInput {
  const data: Prisma.TaskTemplateUpdateManyMutationInput = {};
  if (w.compulsory !== undefined) data.compulsory = w.compulsory;
  if (w.compulsoryOnRest !== undefined) data.compulsoryOnRest = w.compulsoryOnRest;
  if (w.archivedAt !== undefined) data.archivedAt = w.archivedAt;
  if (w.pendingChange !== undefined) data.pendingChange = w.pendingChange == null ? Prisma.DbNull : (w.pendingChange as unknown as Prisma.InputJsonValue);
  if (w.pendingChangeAt !== undefined) data.pendingChangeAt = w.pendingChangeAt;
  return data;
}

/** When a rule edit takes effect (actions/duty.ts RuleChangeResult). */
export interface RuleChangeOutcome {
  templateId: string;
  effect: "immediate" | "deferred";
  /** The day a deferred change takes effect; null when immediate. */
  effectiveDay: DayKey | null;
}

const RULE_EDIT_ATTEMPTS = 3;

/**
 * A safety pause's write (roadmap contracts §19, the lead's ruling 2), pure:
 * the template archived at `at` whatever its rule — a must included, once
 * Duty is live and past its typo grace. It is the one exception to the
 * akrasia horizon (duty-rule.ts classifyChange): the user said the activity
 * itself is one to avoid (the roadmap's "Activities to avoid"), so its task
 * leaves Today now rather than in AKRASIA_DAYS. It is a pause, not a
 * weakening of the commitment, so nothing of the must's rule is rewritten:
 * `compulsory` and every prior segment stand, every day before the pause
 * keeps its rule and its debts (settlement reads them as before), and from
 * the pause day on nothing is expected (the archive day, as for any
 * archive). A pending archive the user asked for earlier is folded in (the
 * template is archived now, so `next` loses its `archive`); any other
 * pending change stays. The Undo is unarchive's, as for any archive (never
 * retroactive). Already archived: nothing to write.
 */
export function planSafetyPause(row: RuleRow, at: Date): RuleEditPlan {
  if (row.archivedAt) return { effect: "immediate", effectiveDay: null, write: null };
  const write: RuleWrite = { archivedAt: at };
  const change = parsePendingChange(row.pendingChange);
  const next = change?.next;
  if (change && next?.archive) {
    const rest: PendingNext = { effectiveDay: next.effectiveDay };
    if (next.compulsory === false) rest.compulsory = false;
    if (next.compulsoryOnRest === false) rest.compulsoryOnRest = false;
    const left = rest.compulsory === false || rest.compulsoryOnRest === false ? withNext(change, rest) : withoutNext(change);
    write.pendingChange = left;
    if (!left?.next) write.pendingChangeAt = null;
  }
  return { effect: "immediate", effectiveDay: null, write };
}

/** The edits applyRuleEdit writes: duty-plan's RuleEdit, and the roadmap's safety pause (planSafetyPause). */
type AppliedRuleEdit = RuleEdit | { kind: "safety-pause" };

/**
 * Reads the template, plans the edit (duty-plan.ts planRuleEdit: the
 * classifier, one pending change per template, prior segments for a
 * strengthening; a safety pause: planSafetyPause) and writes it
 * compare-and-set; a row that moved under it is read and planned again, a
 * few times at most. `refusalOf` (optional) reads more about the row it read
 * and may refuse the edit before any write (unarchiveCore's roadmap check).
 */
async function applyRuleEdit(
  userId: string,
  templateId: string,
  edit: AppliedRuleEdit,
  now: Date,
  refusalOf?: (row: RuleReadRow) => Promise<string | null>
): Promise<LifeResult<RuleChangeOutcome>> {
  const today = todayKey(now);
  const launched = isDutyLaunched(today);
  for (let attempt = 1; attempt <= RULE_EDIT_ATTEMPTS; attempt++) {
    const row = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: RULE_SELECT });
    if (!row) return fail("That task no longer exists.");
    if (row.archivedAt && (edit.kind === "unflag" || edit.kind === "rest" || edit.kind === "cancel" || edit.kind === "flag")) return fail("That task is archived.");
    const refusal = refusalOf ? await refusalOf(row) : null;
    if (refusal) return fail(refusal);
    // A work tab's task has no Duty (work-boards.ts): planned as before launch, so every change is immediate.
    const plan = edit.kind === "safety-pause" ? ok(planSafetyPause(ruleRowOf(row), now)) : planRuleEdit(ruleRowOf(row), edit, { today, now, launched: launched && !row.boardId });
    if (!plan.ok) return fail(plan.error);
    const out: RuleChangeOutcome = { templateId, effect: plan.value.effect, effectiveDay: plan.value.effectiveDay };
    if (!plan.value.write) return ok(out);
    const res = await prisma.taskTemplate.updateMany({ where: ruleWhere(userId, row), data: ruleData(plan.value.write) });
    if (res.count > 0) {
      invalidate("life", "activity");
      return ok(out);
    }
  }
  return fail("Something changed at the same moment. Try again.");
}

/**
 * Archives a template. Never deletes: its instances and ledger rows are
 * history, and debts (M2) outlive it. M2 (F3, decision 17): archiving a must
 * once Duty is live, past its 60-minute typo grace, is a weakening — it is
 * deferred to today + 7 as a pending archive (archivedAt is NOT set early;
 * settlement writes it), and the answer says so. Anything else archives at
 * once, at `now` (or at `opts.archivedAt`, the link an edit leaves). The one
 * exception to the deferral is a safety pause (pauseForSafetyCore).
 */
export async function archiveCore(
  userId: string,
  templateId: string,
  now: Date = new Date(),
  opts: { archivedAt?: Date } = {}
): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "archive", at: opts.archivedAt ?? now }, now);
}

/**
 * Pauses a template at once for safety (roadmap contracts §19, the lead's
 * ruling 2: safety overrides the akrasia horizon): planSafetyPause through
 * the same compare-and-set write as every rule edit, so a must leaves Today
 * now too, its earlier days' rule and debts untouched. Its one caller is the
 * roadmap (roadmap-server RoadmapIo.pauseTemplate): a started practice's or
 * step's Today task of a kind the user said to avoid. Never a delete; the
 * Today task's own unarchive is its Undo. Always `effect: "immediate"`.
 */
export async function pauseForSafetyCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "safety-pause" }, now);
}

/**
 * Brings an archived template back, history and streak intact (archiving
 * never deleted anything). The undo for Archive and for the inbox's Drop: it
 * also cancels a pending archive. A strengthening, so never retroactive: a
 * must's archived days stay unowed (duty-plan.ts planRuleEdit).
 *
 * A roadmap milestone's goal (krMetric ROADMAP; roadmap.md F15, F22): the
 * unarchive undoes the milestone's DROPPED, but never into a second open
 * milestone, so it is refused (roadmapUnarchiveRefusalOf) when its "Start
 * again" copy has started (that copy replaced it: one goal per lineage
 * pays), or while another milestone of the roadmap is under way (Start is
 * one milestone at a time). Only an archived ROADMAP goal pays the extra
 * read; a missing roadmap table reads as no roadmap.
 *
 * Daily quests (decision D14): a must brought back stays a must, never
 * demoted, and its answer carries the count (restoredMustNote).
 */
export async function unarchiveCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<UnarchiveOutcome>> {
  // The row as the edit read it, before its write: whether it was a must actually archived (not a pending archive cancelled).
  const seen: { row: RuleReadRow | null } = { row: null };
  const res = await applyRuleEdit(userId, templateId, { kind: "unarchive" }, now, async (row) => {
    seen.row = row;
    return row.archivedAt && row.krMetric === "ROADMAP" ? roadmapUnarchiveRefusalOf(await loadRoadmapUnarchiveFacts(userId, templateId)) : null;
  });
  if (!res.ok) return res;
  const mustNote = await restoredMustNote(userId, seen.row, now);
  return ok(mustNote ? { mustNote } : {});
}

/** What an unarchive answers: a must brought back near or past the cap says so (daily-quests restoredMustNoteOf). */
export interface UnarchiveOutcome {
  mustNote?: MustNote;
}

/**
 * Daily quests (D14): a must brought back (Archive's or Drop's Undo, a Restore, a pause's Undo, an abort's Undo) is
 * never demoted, but it is counted (mustCapOf over the musts standing now, itself left out) and says so: the 4th and
 * 5th warn, past the cap "6 of 5 daily quests, over the cap". Only a must that was archived (a cancelled pending archive
 * never left), on the personal Board, out of the inbox; one indexed read, run only then. A failed count says nothing:
 * the unarchive already stands.
 */
async function restoredMustNote(userId: string, row: RuleReadRow | null, now: Date): Promise<MustNote | null> {
  if (!row || !row.archivedAt || !row.compulsory || row.boardId || row.inbox || (row.kind !== "TASK" && row.kind !== "HABIT")) return null;
  const today = todayKey(now);
  try {
    const cap = mustCapOf(
      await loadStandingMusts(userId, row.id),
      {
        kind: row.kind,
        recurrence: row.recurrence,
        startDay: keyOfDateColumn(row.startDay),
        dueDay: keyOrNull(row.dueDay),
        dueKind: row.dueKind,
        compulsory: true,
        compulsoryOnRest: row.compulsoryOnRest,
        inbox: false,
        archivedDay: null,
      },
      today
    );
    return restoredMustNoteOf(cap, today);
  } catch (err) {
    console.error("Unarchive: the daily quests' count failed to read; the must is back without its note.", err);
    return null;
  }
}

// ── Unarchive of a roadmap milestone's goal (roadmap.md F15, F22) ─────────

/** Unarchive's answer when the milestone's "Start again" copy has started: the copy replaced this goal (roadmap-types isSupersededRow). */
export const ROADMAP_UNARCHIVE_REPLACED = "This milestone was started again: its newer goal replaced this one.";
/** Unarchive's answer while another milestone of the same roadmap is under way: Start is one milestone at a time. */
export const ROADMAP_UNARCHIVE_OTHER_LIVE = "Another milestone of this roadmap is under way. Close or drop it first.";

/** A roadmap milestone row as unarchive reads it: the position columns and its goal. */
export type UnarchiveMilestoneRow = PositionRow & { goalId: string | null };

/** What unarchive reads about the milestone a ROADMAP goal belongs to. */
export interface RoadmapUnarchiveFacts {
  /** The milestone whose goal is being unarchived. */
  row: UnarchiveMilestoneRow;
  /** Its roadmap's status: only an ACTIVE roadmap starts or measures a milestone. */
  roadmapStatus: string;
  /** Every milestone row of that roadmap (the row itself included). */
  rows: readonly UnarchiveMilestoneRow[];
  /** The goal ids among `rows` that are open: neither closed nor archived. */
  openGoalIds: ReadonlySet<string>;
}

/**
 * Why a ROADMAP goal must stay archived, or null when unarchiving it is
 * fine (pure; capture-server-check holds it):
 *   - its milestone is superseded (isSupersededRow: a newer STARTING or
 *     STARTED row of its lineage, its "Start again" copy once started). The
 *     copy replaced it; reopening it would let two goals of one lineage pay
 *     (review Lens 1, lineage paid twice). A copy still PLANNED supersedes
 *     nothing, so an Undo right after Drop still works;
 *   - its roadmap is ACTIVE and another milestone (not superseded) is
 *     STARTING, or STARTED with an open goal: Start's own rule
 *     (STARTED_ELSEWHERE), so quests and readings never see two open
 *     milestones.
 * No facts (not a roadmap goal's milestone, or no roadmap table): null.
 */
export function roadmapUnarchiveRefusalOf(facts: RoadmapUnarchiveFacts | null): string | null {
  if (!facts) return null;
  if (isSupersededRow(facts.row, facts.rows)) return ROADMAP_UNARCHIVE_REPLACED;
  if (facts.roadmapStatus !== "ACTIVE") return null;
  const live = facts.rows.some(
    (m) =>
      m.id !== facts.row.id &&
      (m.status === "STARTING" || (m.status === "STARTED" && m.goalId != null && facts.openGoalIds.has(m.goalId))) &&
      !isSupersededRow(m, facts.rows)
  );
  return live ? ROADMAP_UNARCHIVE_OTHER_LIVE : null;
}

/**
 * The facts roadmapUnarchiveRefusalOf decides from: the goal's milestone
 * with every row of its roadmap (one query), then which of the other STARTED
 * rows' goals are open (one more, only when it can change the answer: the
 * row is not already replaced, the roadmap is ACTIVE and another row is
 * STARTED). Null when the goal has no milestone or the roadmap tables are
 * missing (life_roadmap not applied); any other failure throws, so the
 * action answers "Couldn't save that" and the goal stays archived.
 */
async function loadRoadmapUnarchiveFacts(userId: string, goalId: string): Promise<RoadmapUnarchiveFacts | null> {
  const POSITION = { id: true, lineageId: true, version: true, status: true, rankIndex: true, createdAt: true, goalId: true } as const;
  try {
    const m = await prisma.roadmapMilestone.findFirst({
      where: { goalId, roadmap: { userId } },
      select: { ...POSITION, roadmap: { select: { status: true, milestones: { select: POSITION } } } },
    });
    if (!m) return null;
    const { roadmap, ...row } = m;
    const others =
      roadmap.status === "ACTIVE" && !isSupersededRow(row, roadmap.milestones)
        ? roadmap.milestones.flatMap((r) => (r.id !== row.id && r.status === "STARTED" && r.goalId ? [r.goalId] : []))
        : [];
    const open = others.length
      ? await prisma.taskTemplate.findMany({ where: { userId, id: { in: others }, archivedAt: null, closedScore: null }, select: { id: true } })
      : [];
    return { row, roadmapStatus: roadmap.status, rows: roadmap.milestones, openGoalIds: new Set(open.map((t) => t.id)) };
  } catch (err) {
    if (isMissingRoadmapTable(err)) return null;
    throw err;
  }
}

/** 'Not a must' (the drawer, F3): deferred 7 days once launched and past the 60-minute typo grace. */
export function setCompulsoryCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "unflag" }, now);
}

/**
 * A habit made a must (blueprint P32, D36: the calibration's step-up; its one caller is week-calibration-server
 * acceptCalibrationCore): a strengthening, so immediate from today and never retroactive (duty-plan 'flag': a prior
 * segment through yesterday). The personal Board's task or habit only, and never past the daily quests' cap (D14):
 * one that would be a 6th on some day is refused with MUST_CAP_LINE (mustCapOf over loadStandingMusts, itself left out).
 */
export function setMustCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "flag" }, now, async (row) => {
    if (row.boardId) return "A work tab's task stays out of the calibration.";
    if (row.compulsory || row.inbox || (row.kind !== "TASK" && row.kind !== "HABIT")) return null;
    const candidate = {
      kind: row.kind,
      recurrence: row.recurrence,
      startDay: keyOfDateColumn(row.startDay),
      dueDay: keyOrNull(row.dueDay),
      dueKind: row.dueKind,
      compulsory: true,
      compulsoryOnRest: row.compulsoryOnRest,
      inbox: false,
      archivedDay: null,
    };
    return mustCapOf(await loadStandingMusts(userId, row.id), candidate, todayKey(now)).capped ? MUST_CAP_LINE : null;
  });
}

/** 'Even on rest days' (the drawer, F3; musts only): on is immediate from today and never retroactive; off is deferred. */
export function setCompulsoryOnRestCore(userId: string, templateId: string, on: boolean, now: Date = new Date()): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "rest", on }, now);
}

/** 'Keep it': cancels a pending weakening, at once (a strengthening). */
export function cancelPendingChangeCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<RuleChangeOutcome>> {
  return applyRuleEdit(userId, templateId, { kind: "cancel" }, now);
}

/**
 * How an edit marks the line it replaced. There is no column for it
 * (capture.md: no schema change), so recaptureCore archives the old row at
 * the new row's own createdAt, to the millisecond: a row created at exactly
 * an archived row's archivedAt is what replaced it. An Undo or an Archive
 * stamps the server's clock instead, which lands on another row's insert
 * time only by a same-millisecond accident. Edits of edits (X → Y → Z) are
 * followed this many hops.
 */
export const REPLACEMENT_HOPS = 5;

/**
 * The line that replaced an archived capture and still stands, following
 * edits of edits up to REPLACEMENT_HOPS; null when the row was taken back
 * (an Undo, an Archive) or is not archived, or when everything it became is
 * gone too. `replacementOf` finds the row created at exactly an archived
 * row's archivedAt: tasks.ts reads it from the database, the checks stub it.
 */
export async function standingReplacement(
  row: { id: string; archivedAt: Date | null },
  replacementOf: (archived: { id: string; archivedAt: Date }) => Promise<{ id: string; archivedAt: Date | null } | null>
): Promise<string | null> {
  if (!row.archivedAt) return null;
  let cur = { id: row.id, archivedAt: row.archivedAt };
  for (let hop = 0; hop < REPLACEMENT_HOPS; hop++) {
    const next = await replacementOf(cur);
    if (!next) return null;
    if (!next.archivedAt) return next.id;
    cur = { id: next.id, archivedAt: next.archivedAt };
  }
  return null;
}

/** standingReplacement's lookup for one player: the row inserted at exactly that archivedAt. */
function replacementIn(userId: string) {
  return (archived: { id: string; archivedAt: Date }) =>
    prisma.taskTemplate.findFirst({
      where: { userId, createdAt: archived.archivedAt, id: { not: archived.id } },
      select: { id: true, archivedAt: true },
    });
}

export const UNDO_CAPTURE_GONE = "That capture no longer exists.";
export const UNDO_CAPTURE_TOO_LATE = "Too late to undo the capture. Archive it from Today instead.";
export const UNDO_CAPTURE_REPLACED = "Your edit replaced that line. Undo the new one instead.";
/** The note was filed since: the card is what stands now (idea-filing.ts filedNote). */
export const UNDO_CAPTURE_FILED = {
  card: "It is a card now. Archive it in Brain.",
  attached: "It was added to a card you already have.",
} as const;

/** Undo's answer. `code: 'gone'` (actions/capture.ts CaptureErrorCode) when the capture is missing or an edit replaced it. */
export type UndoCaptureResult = { ok: true; value: null } | { ok: false; error: string; code?: "gone" };

export type UndoCapturePlan = { ok: true; steps: ("untick" | "archive")[] } | { ok: false; error: string; code?: "gone" };

/**
 * What the capture toast's Undo does. Pure; undoCaptureCore follows it.
 *
 * - A missing row is 'gone'.
 * - An archived row is a repeat (a double tap, a retry after a lost answer):
 *   a no-op ok, since what Undo promised is already true. Unless an edit
 *   replaced it and the replacement still stands (`replacedBy`): then
 *   'Removed' would be false, as the edited line is still on the board, so
 *   it is refused as 'gone' with a sentence that says what happened. The
 *   same for a note that became a card, or part of one (`filed`).
 * - Past CAPTURE_UNDO_MS it is too late (exactly ten minutes is still in).
 * - Otherwise the row's ticks are netted to zero, then it is archived.
 */
export function planUndoCapture(p: { createdAt: Date | null; archivedAt: Date | null; now: Date; replacedBy?: string | null; filed?: keyof typeof UNDO_CAPTURE_FILED | null }): UndoCapturePlan {
  if (!p.createdAt) return { ok: false, error: UNDO_CAPTURE_GONE, code: "gone" };
  if (p.archivedAt && p.filed) return { ok: false, error: UNDO_CAPTURE_FILED[p.filed], code: "gone" };
  if (p.archivedAt) return p.replacedBy ? { ok: false, error: UNDO_CAPTURE_REPLACED, code: "gone" } : { ok: true, steps: [] };
  if (p.now.getTime() - p.createdAt.getTime() > CAPTURE_UNDO_MS) return { ok: false, error: UNDO_CAPTURE_TOO_LATE };
  return { ok: true, steps: ["untick", "archive"] };
}

/**
 * The capture toast's Undo: within ten minutes (CAPTURE_UNDO_MS, the window
 * the sheet's Undo and Edit are offered for), takes a capture back, as
 * planUndoCapture decides. A done-now capture's tick is undone first, so the
 * XP nets to zero, then the template is archived. An already-archived
 * capture is ok, so a repeat is a no-op, unless an edit replaced it or the
 * note became a card: that is reported, not passed off as removed. `opts.archivedAt` is recaptureCore's:
 * the new row's createdAt, the link standingReplacement follows.
 */
export async function undoCaptureCore(
  userId: string,
  templateId: string,
  now: Date = new Date(),
  opts: { archivedAt?: Date } = {}
): Promise<UndoCaptureResult> {
  const [row, instances] = await Promise.all([
    prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: { createdAt: true, archivedAt: true, kind: true } }),
    prisma.taskInstance.findMany({ where: { templateId, userId }, select: { id: true, status: true } }),
  ]);
  const replacedBy = row?.archivedAt ? await standingReplacement({ id: templateId, archivedAt: row.archivedAt }, replacementIn(userId)) : null;
  const filed = row?.archivedAt && row.kind === "IDEA_DRAFT" ? await (await import("./idea-filing")).filedNote(templateId) : null;
  const plan = planUndoCapture({ createdAt: row?.createdAt ?? null, archivedAt: row?.archivedAt ?? null, now, replacedBy, filed: filed?.status });
  if (!plan.ok) return plan;
  if (plan.steps.length === 0) return ok(null);
  for (const i of instances) {
    if (!isDoneStatus(i.status)) continue;
    const undone = await undoCompletionCore(userId, i.id, now);
    if (!undone.ok) return { ok: false, error: undone.error };
  }
  // A capture taken back is ten minutes old at most: inside the typo grace, so this archives at once.
  const archived = await archiveCore(userId, templateId, now, { archivedAt: opts.archivedAt ?? now });
  return archived.ok ? ok(null) : { ok: false, error: archived.error };
}

// ── Edit a line just saved (capture.md 'Edit a line you just saved') ──────

/**
 * One step of an edit, in the order recaptureCore takes them:
 *   find       (a resend only) return the row this edit's first send wrote: no write, no tick
 *   create     write the new line
 *   undo-old   take the old line back: its ticks net to zero, it is archived
 *   tick-new   tick the new line, when it is done-now
 *   keep-tick  tick the new line because the old row was ticked on Today: the edit keeps the completion
 */
export type RecaptureStep = "find" | "create" | "undo-old" | "tick-new" | "keep-tick";

export type RecapturePlan = { ok: true; steps: RecaptureStep[] } | { ok: false; code?: "gone" | "too-late"; error: string };

export const RECAPTURE_GONE = "That capture is gone.";
export const RECAPTURE_TOO_LATE = "Too late to edit the line. Change it on Today.";
export const RECAPTURE_SAME_KEY = "That edit was sent as the line it replaces, so nothing changed. Try again.";
export const RECAPTURE_OLD_STANDS =
  "Not ticked: the old line still stands, so the work would count twice. Archive it on Today, then tick this one.";
/** A kept completion that could not be made again on the new line (a goal, a refused tick): the old tick is gone with the old line. */
export const RECAPTURE_TICK_TAKEN_BACK = "The old line's tick was taken back.";
/** A resent done-now edit whose row has no tick today: nothing is ticked on a resend. */
export const RESENT_NOT_TICKED = "Saved by an earlier send, not ticked. Tick it on Today.";

/**
 * The steps an edit of a captured line takes. Pure; recaptureCore follows it.
 *
 * - The old row must exist for this player ('gone') and be at most
 *   CAPTURE_UNDO_MS old ('too-late' past it; exactly ten minutes is still
 *   in, as for the toast's Undo).
 * - An old row already archived was taken by something: this same edit's
 *   earlier send (a lost response, a reload), an earlier edit, an Undo or
 *   an Archive. Only the first left a row under this edit's captureKey
 *   (`keyRowId`), so only then is it a resend: its row comes back as it
 *   stands ('find': no second row, no second tick), in the window or past
 *   it. With no row under the key it is 'gone', never a second row beside
 *   an earlier edit's.
 * - An edit sent under the old line's own key would take back the very row
 *   it writes: refused, and nothing changes.
 * - The new line is written FIRST, so whatever fails after it costs the old
 *   row's removal (reported as oldKept), never the new words.
 * - A tick comes LAST, once the old row's ticks are netted out, so an edit
 *   pays what the line typed right the first time would have (no repeat
 *   decay against its own old tick, the knee base back where it was), and
 *   an old line that could not be taken back never leaves the same work
 *   paid twice. The new line is ticked when it is done-now ('tick-new'), or
 *   when the old row was ticked on Today and its own line was not done-now
 *   ('keep-tick': the edit keeps the completion, priced fresh). An old
 *   done-now line ('x run 30m') edited without its 'x' is not ticked: the
 *   'x' is what the edit took out.
 */
export function planRecapture(p: {
  oldCreatedAt: Date | null;
  oldArchived: boolean;
  now: Date;
  /** The new line is done-now. */
  doneNow?: boolean;
  /** The old row's id, to recognise a key that names it. */
  oldId?: string;
  /** The row already saved under this edit's captureKey (an earlier send of this same edit), or null. */
  keyRowId?: string | null;
  /** The old row has a tick standing, whatever made it. */
  oldTicked?: boolean;
  /** The old row's own line (its rawText, re-parsed: lineIsDoneNow) was done-now. */
  oldDoneNow?: boolean;
}): RecapturePlan {
  if (!p.oldCreatedAt) return { ok: false, code: "gone", error: RECAPTURE_GONE };
  if (p.keyRowId && p.keyRowId === p.oldId) return { ok: false, error: RECAPTURE_SAME_KEY };
  if (p.oldArchived) return p.keyRowId ? { ok: true, steps: ["find"] } : { ok: false, code: "gone", error: RECAPTURE_GONE };
  if (p.now.getTime() - p.oldCreatedAt.getTime() > CAPTURE_UNDO_MS) return { ok: false, code: "too-late", error: RECAPTURE_TOO_LATE };
  const tick: RecaptureStep[] = p.doneNow ? ["tick-new"] : p.oldTicked && !p.oldDoneNow ? ["keep-tick"] : [];
  return { ok: true, steps: ["create", "undo-old", ...tick] };
}

/**
 * Whether a stored capture line reads as done-now ('x run 30m', 'done the
 * dishes'), by the parser's own deterministic rule. The edit reads the old
 * row's rawText through it. Pure.
 */
export function lineIsDoneNow(rawText: string | null | undefined, today: DayKey): boolean {
  return typeof rawText === "string" && rawText.trim() !== "" && parseCapture(rawText, { today }).doneNow;
}

/**
 * What a resent edit reports for the row its first send wrote, without
 * writing or ticking anything: the tick standing on it today (completed,
 * projectedXp = what that tick paid), or, for a done-now line with none,
 * why it is not ticked. Pure.
 */
export function resentEditOf(
  created: CreatedTask,
  a: {
    /** The line is done-now and its kind can be ticked. */
    doneNow: boolean;
    createdAt: Date | string;
    today: DayKey;
    instances: readonly Pick<BoardInstance, "day" | "slot" | "status" | "xpPaid">[];
  }
): CreatedTask {
  const done = a.instances.filter((i) => i.day === a.today && isDoneStatus(i.status)).sort((x, y) => x.slot - y.slot)[0];
  if (done) return { ...created, completed: true, projectedXp: done.xpPaid };
  if (!a.doneNow) return created;
  return { ...created, doneNowError: resentTickBlock({ duplicate: true, createdAt: a.createdAt, today: a.today, instances: a.instances }) ?? RESENT_NOT_TICKED };
}

/**
 * The tick facts a saved line reports (actions/capture.ts itemOf): whether
 * a tick went through with it, so projectedXp is what it paid, and why a
 * tick it owed was not made. createTemplateCore ticks only a done-now line;
 * recaptureCore also an edit that keeps the old row's tick from Today, so
 * the facts are the result's, not re-derived from the new line's 'x'. Pure.
 */
export function tickFactsOf(created: Pick<CreatedTask, "completed" | "doneNowError">): { doneNow: boolean; doneNowError: string | null } {
  return { doneNow: created.completed, doneNowError: created.doneNowError };
}

export type RecaptureResult =
  | { ok: true; value: CreatedTask & { replacedId: string; oldKept: boolean } }
  | { ok: false; error: string; code?: "gone" | "too-late" };

/**
 * Replaces a line captured under ten minutes ago with its edited text
 * (`parsed` is the server's own parse of `rawText`), following
 * planRecapture over one read wave: the old row (its age, whether it is
 * archived, its own line, its ticks) and the row this edit's captureKey
 * already wrote. Idempotent under that key: a resend returns the row its
 * first send wrote (resentEditOf), never a second row or a second tick, and
 * never takes the old one back twice. The old row is archived at the new
 * row's createdAt, the link Undo follows (standingReplacement).
 *
 * `oldKept` is true when the new line was saved but the old one could not
 * be taken back (its tick no longer undoable, say); a done-now line is then
 * left unticked, with the reason. A tick made here, done-now or kept from
 * the old row's tick on Today, is in the result (completed, and projectedXp
 * is what it paid); when it could not be made, doneNowError says why.
 */
export async function recaptureCore(
  userId: string,
  oldId: string,
  parsed: ParsedCapture,
  opts: { rawText: string; captureKey?: string | null; captureSource?: CaptureSource; now?: Date; reverted?: readonly CaptureSpan[] }
): Promise<RecaptureResult> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const captureKey = cleanCaptureKey(opts.captureKey);
  const validOld = typeof oldId === "string" && oldId.length > 0 && oldId.length <= 64;
  const [old, oldTicks, keyRow] = await Promise.all([
    validOld
      ? prisma.taskTemplate.findFirst({ where: { id: oldId, userId }, select: { createdAt: true, archivedAt: true, rawText: true, boardId: true } })
      : null,
    validOld ? prisma.taskInstance.findMany({ where: { templateId: oldId, userId }, select: { status: true } }) : [],
    // Side quests (P31): an earlier send of a '#side' edit wrote its row under 'side:tag:<key>' (storedCaptureKeyOf).
    captureKey ? prisma.taskTemplate.findFirst({ where: { userId, captureKey: { in: [captureKey, sideTagKeyOf(captureKey)] } }, select: { id: true } }) : null,
  ]);
  const plan = planRecapture({
    oldCreatedAt: old?.createdAt ?? null,
    oldArchived: !!old?.archivedAt,
    now,
    doneNow: parsed.doneNow,
    oldId,
    keyRowId: keyRow?.id ?? null,
    oldTicked: oldTicks.some((i) => isDoneStatus(i.status)),
    oldDoneNow: old ? lineIsDoneNow(old.rawText, today) : false,
  });
  if (!plan.ok) return plan.code ? { ok: false, error: plan.error, code: plan.code } : { ok: false, error: plan.error };

  if (plan.steps[0] === "find") {
    const found = keyRow ? await readCaptured(userId, keyRow.id, now) : null;
    if (!found) return { ok: false, error: RECAPTURE_GONE, code: "gone" };
    const resent = resentEditOf(found.created, {
      doneNow: wantsDoneNowTick(parsed, found.t),
      createdAt: found.t.createdAt,
      today: found.today,
      instances: found.instances,
    });
    return ok({ ...resent, replacedId: oldId, oldKept: false });
  }

  // An edit stays on its line's board (work-boards.ts): a work line's edit is a work line, tasks and habits only.
  const boardId = old?.boardId ?? null;
  const workRefusal = boardId ? workKindRefusalOf(captureShapeOf(parsed, today).kind) : null;
  if (workRefusal) return { ok: false, error: workRefusal };
  // The line it replaces is left out of the daily quests' count: an edit of a must is not a new one.
  const w = await insertCapture(userId, parsed, { rawText: opts.rawText, captureSource: opts.captureSource ?? "quick", captureKey, now, replacing: oldId, boardId, reverted: opts.reverted });
  // Sent under the old line's own key (a race past the plan's check), the 'new' row IS the old one: taking it back would lose the line.
  if (w.created.id === oldId) return { ok: false, error: RECAPTURE_SAME_KEY };

  let oldKept = false;
  try {
    const undone = await undoCaptureCore(userId, oldId, now, { archivedAt: new Date(w.t.createdAt) });
    if (!undone.ok) {
      oldKept = true;
      console.warn("Recapture kept the old line:", undone.error);
    }
  } catch (err) {
    console.error("Recapture could not take back the old line:", err);
    oldKept = true;
  }

  let created = w.created;
  if (plan.steps.includes("tick-new") && wantsDoneNowTick(parsed, w.t)) {
    created = oldKept ? { ...created, doneNowError: RECAPTURE_OLD_STANDS } : await tickUnlessResent(userId, w);
  } else if (plan.steps.includes("keep-tick") && !oldKept) {
    // The old row's tick on Today was netted out with it; the edit keeps the
    // completion on the new row, priced fresh. (Kept old line: its tick stands.)
    const kept = tickableKind(w.t) ? await tickUnlessResent(userId, w) : created;
    created = kept.completed
      ? kept
      : { ...kept, doneNowError: kept.doneNowError ? `${RECAPTURE_TICK_TAKEN_BACK} ${kept.doneNowError}` : RECAPTURE_TICK_TAKEN_BACK };
  }
  return ok({ ...created, replacedId: oldId, oldKept });
}

// ── A pasted list (capture.md 'Paste a list') ─────────────────────────────

/** One pasted line as the batch hands it to the saver: its own validated key, the rest still to sanitize. */
export interface CaptureBatchLine {
  text: unknown;
  reverted: unknown;
  captureKey: string;
  /** The work tab the line was captured on (work-boards.ts), unchecked: the saver checks it. Absent: the personal Board. */
  board?: unknown;
  /** P6: the line was turned back into a new task, so it never ticks the row it names (only `true` counts). */
  asNew?: boolean;
}

/** A failure's `code`: 'unavailable' (the database could not be reached; the sheet keeps the line and sends it again). */
export type CaptureBatchOutcome<I> = { ok: true; item: I } | { ok: false; captureKey: string; error: string; code?: "unavailable" };

export const BATCH_TOO_MANY = `Only ${CAPTURE_BATCH_MAX} lines can be added at once. This one is kept: add it again.`;
export const BATCH_NO_KEY = "This line was sent without its save key, so a retry could add it twice. It is kept: add it again.";
export const BATCH_SAME_KEY = "This line was sent with another line's save key. It is kept: add it again.";
export const BATCH_THREW = "Couldn't save it. Your line is kept — try again.";

/**
 * Saves a pasted list one line at a time, in order, and answers for every
 * line in the order sent. Each line is all-or-nothing on its own: `save`
 * writes it under its captureKey (so a retry finds what an earlier send
 * wrote), and a refusal or a throw fails only that line, with its key, so
 * the sheet keeps it. A line past CAPTURE_BATCH_MAX, without a valid key,
 * or reusing an earlier line's key is refused before anything is written:
 * a shared key would make the second line come back as the first.
 */
export async function runCaptureBatch<I>(
  lines: unknown,
  save: (line: CaptureBatchLine) => Promise<{ ok: true; value: I } | { ok: false; error: string; code?: string }>
): Promise<CaptureBatchOutcome<I>[]> {
  const list: unknown[] = Array.isArray(lines) ? lines : [];
  const seen = new Set<string>();
  const out: CaptureBatchOutcome<I>[] = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i] && typeof list[i] === "object" ? (list[i] as Record<string, unknown>) : {};
    const key = cleanCaptureKey(raw.captureKey);
    const sentKey = key ?? (typeof raw.captureKey === "string" ? raw.captureKey.slice(0, 64) : "");
    const refuse = (error: string) => out.push({ ok: false, captureKey: sentKey, error });
    if (i >= CAPTURE_BATCH_MAX) refuse(BATCH_TOO_MANY);
    else if (!key) refuse(BATCH_NO_KEY);
    else if (seen.has(key)) refuse(BATCH_SAME_KEY);
    else {
      seen.add(key);
      try {
        const res = await save({ text: raw.text, reverted: raw.reverted, captureKey: key, ...(raw.board != null ? { board: raw.board } : {}), ...(raw.asNew === true ? { asNew: true } : {}) });
        out.push(res.ok ? { ok: true, item: res.value } : { ok: false, captureKey: key, error: res.error, ...(res.code === "unavailable" ? { code: res.code } : {}) });
      } catch (err) {
        console.error("Pasted line not saved:", err);
        out.push({ ...saveFailureOf(err, BATCH_THREW), captureKey: key });
      }
    }
  }
  return out;
}


/**
 * One-tap clarify for an inbox item. 'idea' keeps it in the inbox as a note
 * and hands back its Library page. A deadline the item
 * was captured with ('pay rent by fri?') is kept through every choice:
 * 'Today' or 'Tomorrow' only plans when to do it (planDay), and 'Anytime'
 * never drops it — clarifying is not a way to shed a deadline.
 */
export async function clarifyInboxCore(
  userId: string,
  templateId: string,
  choice: InboxChoice,
  parentId: string | null = null,
  now: Date = new Date()
): Promise<LifeResult<ClarifyOutcome>> {
  const today = todayKey(now);
  // A drop is an archive, and archiveCore decides it (M2: deferred on a must).
  if (choice === "drop") {
    const dropped = await archiveCore(userId, templateId, now);
    if (!dropped.ok) return fail(dropped.error === "That task no longer exists." ? "That item no longer exists." : dropped.error);
    return ok({ href: null, effect: dropped.value.effect, effectiveDay: dropped.value.effectiveDay });
  }
  const row = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId, archivedAt: null }, select: RULE_SELECT });
  if (!row) return fail("That item no longer exists.");
  // A work tab's inbox (work-boards.ts): Today, Tomorrow, Anytime or Drop; never a goal's step or an idea draft.
  if (row.boardId && !workClarifyAllowed(choice)) return fail(WORK_CLARIFY_REFUSAL);
  const asTask = row.kind === "IDEA_DRAFT" ? "TASK" : undefined;
  const deadline = row.dueKind === "DEADLINE" && !!row.dueDay;
  // M2 (F3, decisions 17 and 31): the classifier on a must. A must leaving
  // the inbox is owed from today, never before (a prior segment rides on the
  // same update); a scheduled must sent back to the inbox as an idea waits
  // out the akrasia horizon, so it is refused with the way out. A work tab's must has no Duty: as before launch.
  const duty = planClarifyRule(ruleRowOf(row), choice, { today, now, launched: isDutyLaunched(today) && !row.boardId });
  if (!duty.ok) return fail(duty.error);
  const pendingChange =
    duty.value.pendingChange === undefined
      ? {}
      : { pendingChange: duty.value.pendingChange == null ? Prisma.DbNull : (duty.value.pendingChange as unknown as Prisma.InputJsonValue) };
  // Daily quests (D14): an inbox must becomes owed as it leaves the inbox, so it is counted now. Past the cap on any
  // of its days it leaves as an ordinary task (written with the clarify), and the outcome says so; from the 4th it warns.
  const mustCap =
    row.compulsory && !row.boardId && choice !== "idea"
      ? mustCapOf(
          await loadStandingMusts(userId, templateId),
          {
            kind: asTask ?? row.kind,
            recurrence: row.recurrence,
            startDay: keyOfDateColumn(row.startDay),
            dueDay: deadline ? keyOrNull(row.dueDay) : null,
            dueKind: deadline ? "DEADLINE" : null,
            compulsory: true,
            compulsoryOnRest: row.compulsoryOnRest,
            inbox: false,
            archivedDay: null,
          },
          today
        )
      : null;
  const mustNote = mustNoteOf(mustCap);
  const capWrite = mustCap?.capped ? { compulsory: false } : {};

  switch (choice) {
    case "today":
    case "tomorrow": {
      const day = choice === "today" ? today : addDays(today, 1);
      // Putting a deadline off to tomorrow: a must is never put off past its own day (moveBlockOf, as rescheduleCore).
      if (choice === "tomorrow" && !row.recurrence && deadline) {
        const block = moveBlockOf({ recurrence: null, compulsory: row.compulsory, dueKind: "DEADLINE", dueDay: keyOrNull(row.dueDay), completedAt: null }, day, today);
        if (block) return fail(block);
      }
      await prisma.taskTemplate.update({
        where: { id: templateId },
        data: row.recurrence
          ? { inbox: false, kind: asTask, ...pendingChange, ...capWrite }
          : deadline
            ? { inbox: false, kind: asTask, planDay: deadlinePlanOf(keyOfDateColumn(row.dueDay!), day, today), ...pendingChange, ...capWrite }
            : { inbox: false, kind: asTask, dueDay: dateColumn(day), dueKind: "PLANNED", planDay: null, ...pendingChange, ...capWrite },
      });
      break;
    }
    case "anytime":
      await prisma.taskTemplate.update({
        where: { id: templateId },
        data: deadline
          ? { inbox: false, kind: asTask, planDay: null, ...pendingChange, ...capWrite }
          : { inbox: false, kind: asTask, dueDay: null, dueKind: null, planDay: null, ...pendingChange, ...capWrite },
      });
      break;
    case "goal": {
      if (!parentId) return fail("Pick a goal.");
      const goal = await prisma.taskTemplate.findFirst({ where: { id: parentId, userId, kind: "GOAL", archivedAt: null, closedScore: null }, select: { id: true } });
      if (!goal) return fail("That goal is closed or no longer exists.");
      await prisma.taskTemplate.update({ where: { id: templateId }, data: { inbox: false, kind: asTask, parentId: goal.id, ...pendingChange, ...capWrite } });
      break;
    }
    case "idea": {
      // The note keeps every word that was typed, the ones the task parser took included. A renamed line keeps its new title.
      const line = await prisma.taskTemplate.findFirst({ where: { id: templateId, userId }, select: { rawText: true, title: true, normTitle: true } });
      const title = line && normTitleOf(line.title) === line.normTitle ? noteTitleOf(line.rawText, line.title) : null;
      await prisma.taskTemplate.update({ where: { id: templateId }, data: { kind: "IDEA_DRAFT", inbox: true, ...(title ? { title, normTitle: normTitleOf(title) } : {}) } });
      invalidate("life", "activity");
      return ok({ href: `/library/${encodeURIComponent(templateId)}`, effect: "immediate", effectiveDay: null });
    }
    default:
      return fail("Unknown choice.");
  }
  invalidate("life", "activity");
  return ok({ href: null, effect: "immediate", effectiveDay: null, ...(mustNote ? { mustNote } : {}) });
}

/** What a clarify did: where to go next (a note's Library page), and whether a drop was deferred (M2: a must's archive waits 7 days). */
export interface ClarifyOutcome {
  href: string | null;
  effect: "immediate" | "deferred";
  effectiveDay: DayKey | null;
  /** Daily quests (D14): an inbox must that left the inbox past the cap (now an ordinary task), or near it. */
  mustNote?: MustNote;
}

/**
 * Renames a task. The normTitle (its repeat-decay and grade-copy key) and
 * its grade stay: a new name is not a new task. A title renamed away from
 * its key is never sized by the AI and never lends its grade to another
 * capture (life-lexicon.ts titleMatchesKey, pickCopySource), so a rename
 * cannot file a grade made for other words under this one's key.
 */
export async function renameCore(userId: string, templateId: string, title: string): Promise<LifeResult<{ title: string }>> {
  const clean = title.trim().replace(/\s+/g, " ").slice(0, TITLE_MAX);
  if (!clean) return fail("A task needs a title.");
  const res = await prisma.taskTemplate.updateMany({ where: { id: templateId, userId, archivedAt: null }, data: { title: clean } });
  if (res.count === 0) return fail("That task no longer exists.");
  invalidate("life", "activity");
  return ok({ title: clean });
}

// ── Goals ─────────────────────────────────────────────────────────────────

const GOAL_OP_RE = /^[A-Za-z0-9:_-]{4,64}$/;

/** What '+1' on a roadmap milestone's goal answers (F16 seam 5): its g comes from stored readings, never from taps. */
export const ROADMAP_GOAL_PROGRESS_REFUSAL = "This goal is measured from your records.";

/** Why a goal takes no '+1', or null when it does. A ROADMAP goal never does. Pure; capture-server-check holds it. */
export function goalProgressRefusalOf(goal: { krMetric: string | null }): string | null {
  return goal.krMetric === "ROADMAP" ? ROADMAP_GOAL_PROGRESS_REFUSAL : null;
}

/**
 * '+1' on a goal measured by hand: a GOAL_PROGRESS row with its qty. Counts
 * for the day's streak (it is real work); pays nothing until M5. Progress
 * only goes up: a negative 'correction' would keep a streak alive on zero
 * net progress, so a wrong tap is undone instead (undoGoalProgressCore). `opId`, one per tap, makes
 * a tap that reaches the server twice count once ('goal:<tpl>:<opId>').
 * A roadmap milestone's goal (krMetric ROADMAP) is refused before any
 * write: it is measured from its readings (goalProgressRefusalOf).
 */
export async function goalProgressCore(
  userId: string,
  templateId: string,
  qty: number = 1,
  now: Date = new Date(),
  opId: string | null = null
): Promise<LifeResult<{ qty: number }>> {
  const n = goalProgressQty(qty);
  if (n === null) return fail(Number.isFinite(qty) && qty < 0 ? "Progress can only be added." : "Nothing to add.");
  // A closed goal (M5) takes no more progress: its close measured it for good.
  const goal = await prisma.taskTemplate.findFirst({
    where: { id: templateId, userId, kind: "GOAL", archivedAt: null, closedScore: null },
    select: { id: true, krMetric: true },
  });
  if (!goal) return fail("That goal is closed or no longer exists.");
  const refusal = goalProgressRefusalOf(goal);
  if (refusal) return fail(refusal);
  const key = opId && GOAL_OP_RE.test(opId) ? `goal:${templateId}:${opId}` : null;
  const row = await recordActivity(userId, {
    source: "GOAL_PROGRESS",
    sink: "NONE",
    occurredAt: now,
    templateId,
    sourceId: templateId,
    qty: n,
    countsForStreak: true,
    dedupeKey: key,
  });
  invalidate("life", "activity");
  return ok({ qty: row.qty ?? n });
}

export const GOAL_UNDO_LATE = `Too late to undo: a +1 can be taken back for ${UNDO_WINDOW_MS / 60_000} minutes, on the same day.`;
export const GOAL_UNDO_CLOSED = "That goal is closed, so its count stands.";

/**
 * Whether a '+1' can still be taken back, pure: the goal still open (its
 * close measured it for good) and the +1 inside the tick's own undo window
 * (canUndo: ten minutes, the same life day). No row is a repeat (a double
 * tap on Undo) or a +1 that never landed: nothing to write, and what Undo
 * promised is already true.
 */
export function planUndoGoalProgress(p: { goalOpen: boolean; at: Date | null; now: Date }): { ok: true; remove: boolean } | { ok: false; error: string } {
  if (!p.at) return { ok: true, remove: false };
  if (!p.goalOpen) return { ok: false, error: GOAL_UNDO_CLOSED };
  return canUndo(p.at, p.now) ? { ok: true, remove: true } : { ok: false, error: GOAL_UNDO_LATE };
}

/**
 * The Undo of one '+1': the GOAL_PROGRESS row that tap wrote (its own
 * dedupeKey) is deleted, so the count, the day's activity and the streak read
 * as if it had never been tapped. Never a negative row: that would keep a
 * streak alive on zero net progress (goalProgressCore).
 */
export async function undoGoalProgressCore(userId: string, templateId: string, opId: string, now: Date = new Date()): Promise<LifeResult<null>> {
  if (!GOAL_OP_RE.test(opId)) return fail("Nothing to undo.");
  const dedupeKey = `goal:${templateId}:${opId}`;
  const [goal, row] = await Promise.all([
    prisma.taskTemplate.findFirst({ where: { id: templateId, userId, kind: "GOAL", archivedAt: null, closedScore: null }, select: { id: true } }),
    prisma.activityEvent.findFirst({ where: { userId, source: "GOAL_PROGRESS", templateId, dedupeKey }, select: { id: true, occurredAt: true } }),
  ]);
  const plan = planUndoGoalProgress({ goalOpen: goal !== null, at: row?.occurredAt ?? null, now });
  if (!plan.ok) return fail(plan.error);
  if (!plan.remove || !row) return ok(null);
  await prisma.activityEvent.deleteMany({ where: { id: row.id, userId, source: "GOAL_PROGRESS", templateId, dedupeKey } });
  invalidate("life", "activity");
  return ok(null);
}

// ── Settings ──────────────────────────────────────────────────────────────

const CAPACITY_MIN = 30;
const CAPACITY_MAX = 16 * 60;

/**
 * The player's own daily capacity, in minutes. Until this is set the Today
 * tile's figure is only the default (capacitySet false) and may not warn.
 */
export async function setDailyCapacityCore(userId: string, minutes: number, now: Date = new Date()): Promise<LifeResult<{ minutes: number }>> {
  if (!Number.isFinite(minutes)) return fail("Pick a number of minutes.");
  const m = Math.max(CAPACITY_MIN, Math.min(CAPACITY_MAX, Math.round(minutes / 5) * 5));
  await prisma.lifeSettings.upsert({
    where: { userId },
    create: { userId, ...newLifeSettingsData(todayKey(now)), dailyCapacityMin: m, capacitySetAt: now },
    update: { dailyCapacityMin: m, capacitySetAt: now },
  });
  invalidate("life", "activity");
  return ok({ minutes: m });
}

// ── Self-rating ───────────────────────────────────────────────────────────

/**
 * Sets the self-rating (life-grade.ts's clamp): the effective band never
 * above the machine band + 1, never below INTRO. It affects future
 * completions only, prints 'self-rated' on every receipt, and after the
 * first completion can change at most once per seven life days. The first
 * completion is when the grade froze, since a tick is the only thing that
 * writes `gradeFrozenAt`.
 */
export async function setBandOverrideCore(userId: string, templateId: string, override: number, now: Date = new Date()): Promise<LifeResult<{ bandOverride: number }>> {
  const row = await prisma.taskTemplate.findFirst({
    where: { id: templateId, userId, archivedAt: null },
    select: { band: true, bandOverride: true, bandOverrideAt: true, gradeFrozenAt: true, boardId: true },
  });
  if (!row) return fail("That task no longer exists.");
  if (row.boardId) return fail(WORK_NO_SIZE);
  const clamped = clampBandOverride(asBand(row.band), override);
  if (clamped === row.bandOverride) return ok({ bandOverride: clamped });
  const rating = { firstCompletedAt: row.gradeFrozenAt, bandOverrideAt: row.bandOverrideAt };
  if (!selfRatingOpen(rating, now)) {
    const opensOn = selfRatingOpensOn(rating);
    return fail(opensOn ? `The size can change again from ${weekdayName(opensOn)} ${shortDate(opensOn)}.` : "The size can't change yet.");
  }
  await prisma.taskTemplate.update({ where: { id: templateId }, data: { bandOverride: clamped, bandOverrideAt: now } });
  invalidate("life", "activity");
  return ok({ bandOverride: clamped });
}

/** resizableCore's refusal for a plan-born task (contracts §16.4): its size is the plan's, never a model's. */
export const PLAN_BORN_RESIZE_REFUSAL = "A plan-born task's size comes from its practice.";

/**
 * Whether a template may still be re-sized by the AI: paid work, not
 * plan-born, not frozen, not renamed, and its one retry unused. A plan-born
 * task (roadmap Start, captureKey 'rm:…') is never re-sized: no model sizes
 * or explains one (roadmap decision 50), so Resize never reaches the model.
 */
export async function resizableCore(userId: string, templateId: string, now: Date = new Date()): Promise<LifeResult<null>> {
  const row = await prisma.taskTemplate.findFirst({
    where: { id: templateId, userId, archivedAt: null },
    select: { gradeFrozenAt: true, createdAt: true, gradeAttempts: true, kind: true, title: true, normTitle: true, captureKey: true, boardId: true },
  });
  if (!row) return fail("That task no longer exists.");
  if (row.boardId) return fail(WORK_NO_SIZE);
  if (row.kind === "GOAL" || row.kind === "IDEA_DRAFT") return fail("Goals and idea drafts aren't sized; only tasks are.");
  if (isRoadmapCaptureKey(row.captureKey) || isGoalTaskKey(row.captureKey)) return fail(PLAN_BORN_RESIZE_REFUSAL);
  if (isGradeFrozen(row, now)) {
    return fail("The size is frozen: it was completed, or captured over a day ago. Self-rate it instead.");
  }
  if (!titleMatchesKey(row)) return fail("A renamed task keeps its size. Self-rate it instead.");
  if (row.gradeAttempts >= SIZING_MAX_ATTEMPTS) return fail("It has already been re-sized once.");
  return ok(null);
}

// ── The revision loop ─────────────────────────────────────────────────────

/** Life days whose DAY_OPEN this process has already written, so a page render writes at most once a day. Forgotten on a reset. */
const dayOpened = new EpochSet();

/**
 * The first render of /today or /review in a life day records how many
 * cards were due: the quest's fixed target for the day. Call it inside
 * `after()`. Sink NONE, never counts for the streak (opening the app is not
 * work), and idempotent on 'dayopen:<day>'.
 */
export async function recordDayOpen(userId: string, dueCount: number, now: Date = new Date()): Promise<void> {
  const day = todayKey(now);
  const key = `${userId}:${day}`;
  const epoch = await memoEpoch();
  if (dayOpened.has(epoch, key)) return;
  dayOpened.add(epoch, key);
  try {
    await recordActivity(userId, {
      source: "DAY_OPEN",
      sink: "NONE",
      occurredAt: now,
      day,
      qty: Math.max(0, Math.round(dueCount)),
      countsForStreak: false,
      dedupeKey: `dayopen:${day}`,
    });
  } catch (err) {
    dayOpened.delete(epoch, key);
    console.error("DAY_OPEN not recorded:", err);
  }
}

/** Study tasks this process has seen recorded as done, by 'templateId:day'. Forgotten on a reset. */
const autoDoneToday = new EpochSet();

/** Whether a study task could be due today, judged from the template alone (no instances needed). */
function mayBeDueToday(t: BoardTemplate, today: DayKey): boolean {
  if (t.startDay > today) return false;
  const rule = ruleOf(t);
  if (!rule) return !t.completedAt && !(t.dueKind === "PLANNED" && t.dueDay !== null && t.dueDay > today) && !(t.planDay && t.planDay > today);
  return rule.kind === "AFTER" || rule.kind === "TARGET" || occursOn(rule, t.startDay, today);
}

/** Templates that complete themselves from study, cached so the review path pays nothing when there are none. */
function loadAutoTemplates(userId: string, now: Date): Promise<BoardTemplate[]> {
  return cached(`autoTasks:${userId}`, ["life"], async () => {
    const rows = await prisma.taskTemplate.findMany({
      where: { userId, archivedAt: null, autoMetric: { in: [...STUDY_METRICS] }, ...PERSONAL_BOARD },
      select: TEMPLATE_SELECT,
    });
    return rows.map((r) => toBoardTemplate(r, now));
  });
}

/**
 * Completes today's study-linked tasks whose target today's activity has
 * met ('review 20 daily', 'add 3 ideas by fri', 'review due'). Each writes a
 * DONE instance (source auto:reviews / auto:ideas) and a 0-XP TASK row with
 * sink NONE — the reviews already paid, through the Domain. Runs in the
 * review path's after() and after a /today render; a no-op, with no query,
 * when no such task exists. Returns how many it completed.
 */
export async function autoCompleteStudyTasks(userId: string, now: Date = new Date()): Promise<number> {
  const today = todayKey(now);
  const epoch = await memoEpoch();
  // Every review lands here, so the common cases must cost nothing: no study
  // tasks at all, none scheduled today, or all of today's already recorded.
  const autos = (await loadAutoTemplates(userId, now)).filter((t) => !autoDoneToday.has(epoch, `${t.id}:${today}`) && mayBeDueToday(t, today));
  if (autos.length === 0) return 0;

  const ids = autos.map((a) => a.id);
  const needsDue = autos.some((a) => a.autoMetric !== "IDEAS");
  const [instances, totals, events, dueNow, lastDoneRows, debtRows] = await Promise.all([
    prisma.taskInstance.findMany({ where: { userId, templateId: { in: ids }, day: dateColumn(today) }, select: INSTANCE_SELECT }),
    readDayTotals(userId, [today]),
    readDayTaskEvents(userId, [today]),
    needsDue ? loadDueNow(today, now) : Promise.resolve(null),
    prisma.taskInstance.groupBy({
      by: ["templateId"],
      // MADE_UP (M2) reads done on the board, as today-board DONE_STATUSES does.
      where: { userId, templateId: { in: ids }, status: { in: ["DONE", "DONE_LATE", "DONE_MVV", "MADE_UP"] } },
      _max: { day: true },
    }),
    // M2 (decision 18): a debited one-off is made up from its card, never auto-completed beside it.
    prisma.taskInstance.findMany({ where: { userId, templateId: { in: ids }, debtOpen: true }, select: { templateId: true } }),
  ]);
  const debited = new Set(debtRows.map((r) => r.templateId));

  const ledger = ledgerOf(today, totals, events);
  const kneeRows = kneeRowsOf(today, totals);
  const history = instances.map(toBoardInstance);
  const doneToday = new Set(history.filter((i) => isDoneStatus(i.status)).map((i) => i.templateId));
  for (const id of doneToday) autoDoneToday.add(epoch, `${id}:${today}`);
  const lastDone: Record<string, DayKey | null> = {};
  for (const r of lastDoneRows) lastDone[r.templateId] = r._max.day ? keyOfDateColumn(r._max.day) : null;

  const plans = planAutoCompletions({
    templates: autos,
    today,
    counts: { reviews: ledger.reviews, ideas: ledger.ideas, dueNow },
    doneToday,
    lastDone,
  });

  let completed = 0;
  for (const p of plans) {
    if (debited.has(p.template.id) && !ruleOf(p.template)) {
      // Nothing to auto-complete today: its card is the one path (and the memo spares the next review the read).
      autoDoneToday.add(epoch, `${p.template.id}:${today}`);
      continue;
    }
    const read: CompletionRead = {
      t: p.template,
      history: history.filter((i) => i.templateId === p.template.id),
      events,
      ledger,
      kneeRows,
      debited: debited.has(p.template.id),
    };
    try {
      const res = await settleCompletion(
        userId,
        read,
        { day: today, today, slot: 0, now, auto: true, countsForStreak: p.state.worked, detail: p.state.label },
        // An earlier study task in this loop moved the day's rows: re-read this one fresh.
        () => readForCompletion(userId, p.template.id, today, today, now)
      );
      if (res.ok) autoDoneToday.add(epoch, `${p.template.id}:${today}`);
      if (res.ok && !res.value.duplicate) completed += 1;
    } catch (err) {
      console.error("Study task not auto-completed:", err);
    }
  }
  return completed;
}

// ── Work tabs (work-boards.ts) ─────────────────────────────────────────────
//
// A work tab's tasks use the board's own lanes and rules (placementOf,
// completionBlockOf, the recurrence rules, steps, archive), but they are
// kept out of the game: a tick writes its TaskInstance (DONE, xpPaid 0) and
// nothing else — no ActivityEvent, so no life XP, no streak unit, no knee,
// no track, no week, no Full day — and no Duty (no settled-day lock, no
// debt, no deferred rule edit). Every life-economy reader of TaskTemplate or
// TaskInstance reads the personal Board only (PERSONAL_BOARD).

/** A work tick's receipt: nothing priced, nothing paid. `steps`: finished by its steps (a checklist that closed it). */
export function workReceiptOf(track: Track, minutes: number | null, steps?: StepShare | null): Receipt {
  return { v: "work-0", factors: [], minutes: minutes ?? 0, raw: 0, kneeBefore: 0, xp: 0, track, ...(steps ? { steps } : {}) };
}

/** A day with nothing in its ledger: what a work board's lanes price against (they show no price). */
export function emptyLedgerOf(day: DayKey): DayLedger {
  return { day, rawBefore: 0, lifeXp: 0, completions: [], reviews: 0, reviewXp: 0, ideas: 0, dayOpenQty: null };
}

/** The share a work instance finished by its steps reports (paidByStepsOf reads it as whole: done = total). */
const WORK_STEPS_DONE: StepShare = { done: 1, total: 1 };

/** A work instance as the board's paid record reads it: its time, for 'Done 08:05' and the undo window. */
export interface WorkInstanceRow {
  id: string;
  templateId: string;
  status: string;
  source: string;
  minutes?: number | null;
  completedAt: Date | string | null;
}

/**
 * A work board's done instances as BoardData.paid (pure): one record per done
 * instance, 0 XP, its completedAt as the tick's time (TaskRow's 'Done 08:05'
 * and canUndo's ten minutes), a step-finished one marked as paid by its steps.
 */
export function workPaidOf(rows: readonly WorkInstanceRow[], trackOf: (templateId: string) => Track, fallbackAt: string): Record<string, PaidRecord> {
  const out: Record<string, PaidRecord> = {};
  for (const r of rows) {
    if (!isDoneStatus(r.status)) continue;
    const at = r.completedAt ? new Date(r.completedAt).toISOString() : fallbackAt;
    out[r.id] = {
      eventId: `work:${r.id}`,
      instanceId: r.id,
      receipt: workReceiptOf(trackOf(r.templateId), r.minutes ?? null, r.source === "auto:steps" ? WORK_STEPS_DONE : null),
      occurredAt: at,
      xp: 0,
      undone: false,
    };
  }
  return out;
}

const WORK_INSTANCE_SELECT = { ...INSTANCE_SELECT, completedAt: true, minutes: true } satisfies Prisma.TaskInstanceSelect;

/**
 * A work board's BoardData for one life day: its open templates (and those
 * finished since yesterday began, so a tick can be seen and undone), their
 * recent instances folded into stats, today's steps and styles — and an
 * empty ledger, no Duty, no goals, no study queue: nothing of the game.
 * Cached per board and day under 'life' and 'activity' (every task write
 * clears them).
 */
export function loadWorkBoardData(userId: string, boardId: string, day: DayKey, now: Date = new Date()): Promise<BoardData> {
  return cached(`work:${userId}:${boardId}:${day}`, ["life", "activity"], async () => {
    const yesterday = addDays(day, -1);
    const [templateRows, instanceRows, styles, subtasks, decisions] = await Promise.all([
      prisma.taskTemplate.findMany({
        where: { userId, boardId, archivedAt: null, OR: [{ completedAt: null }, { completedAt: { gte: dayStartOf(yesterday) } }] },
        select: TEMPLATE_SELECT,
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      prisma.taskInstance.findMany({
        where: { userId, day: { gte: dateColumn(addDays(day, -HISTORY_DAYS)) }, template: { boardId } },
        select: WORK_INSTANCE_SELECT,
      }),
      loadTaskStyles(userId),
      loadSubtasks(userId, day),
      // Defer and abort work there too, with nothing of the game (task-decisions.ts).
      readBoardDecisions(userId, boardId),
    ]);
    const templates = templateRows.map((r) => toBoardTemplate(r, now));
    const instances = instanceRows.map(toBoardInstance);
    const byTpl = new Map<string, BoardInstance[]>();
    for (const i of instances) {
      const list = byTpl.get(i.templateId);
      if (list) list.push(i);
      else byTpl.set(i.templateId, [i]);
    }
    // Each habit's own streak and strength, from its own instances: no settlement cursor, no rest, no freeze (no Duty).
    const stats: Record<string, TemplateStats> = {};
    for (const t of templates) {
      const rule = ruleOf(t);
      if (rule) stats[t.id] = statsFor(t, rule, byTpl.get(t.id) ?? [], day);
    }
    const recentFrom = [`${monthKeyOf(day)}-01`, weekStartKeyOf(day), yesterday].sort()[0];
    const trackOf = new Map(templates.map((t) => [t.id, t.track]));
    return {
      today: day,
      yesterday,
      capacityMin: 0,
      capacitySet: false,
      templates,
      instances: instances.filter((i) => i.day >= recentFrom),
      stats,
      ledger: { today: emptyLedgerOf(day), yesterday: emptyLedgerOf(yesterday) },
      paid: workPaidOf(instanceRows, (id) => trackOf.get(id) ?? "DUTY", now.toISOString()),
      goalQty: {},
      goalDays: {},
      dueNow: null,
      styles,
      subtasks,
      roadmapGoals: {},
      decisions,
    };
  });
}

/** Minutes a work tick records: what was reported (clamped), else the estimate. */
function workMinutesOf(t: Pick<BoardTemplate, "estMinutes">, minutes: number | null | undefined): number {
  const m = sanitizeWorkMinutes(minutes);
  return m ?? Math.max(1, Math.round(t.estMinutes));
}

function sanitizeWorkMinutes(m: unknown): number | null {
  if (typeof m !== "number" || !Number.isFinite(m) || m <= 0) return null;
  return Math.max(1, Math.min(EST_MINUTES_MAX, Math.round(m)));
}

/**
 * A work task's tick (completeInstanceCore and againCore route here): the
 * board's own rules decide whether it may be ticked (completionBlockOf, a
 * one-off done once, today or yesterday only), then one TaskInstance is
 * written DONE (or DONE_MVV) with xpPaid 0 and, for a one-off, the template
 * closed — in one array, and nothing else: no ActivityEvent, no lock, no
 * guard, no settled-day check (work has no Duty). `slot` null: the day's first
 * tick (a day already done returns that tick, a double tap writes one row).
 */
async function completeWorkCore(
  userId: string,
  read: CompletionRead & { row: TemplateRow },
  a: { day: DayKey; today: DayKey; slot: number | null; minutes?: number | null; mvv?: boolean; now: Date }
): Promise<LifeResult<Completion>> {
  const { t, history } = read;
  const rule = ruleOf(t);
  const onDay = history.filter((i) => i.day === a.day);
  if (a.slot === null) {
    const done = onDay.filter((i) => isDoneStatus(i.status)).sort((x, y) => y.slot - x.slot)[0];
    if (done) {
      return ok({
        instanceId: done.id,
        templateId: t.id,
        eventId: null,
        day: a.day,
        slot: done.slot,
        receipt: workReceiptOf(t.track, null),
        status: done.status,
        source: done.source,
        occurredAt: a.now.toISOString(),
        duplicate: true,
      });
    }
    if (!rule && t.completedAt) return fail("Already done.");
    const block = completionBlockOf({ t, rule, day: a.day, today: a.today, lastDone: lastDoneOf(history), onDay });
    if (block) return fail(block);
  }
  const slot = a.slot ?? 0;
  const existing = onDay.find((i) => i.slot === slot) ?? null;
  const status: InstanceStatus = a.mvv && t.mvv ? "DONE_MVV" : "DONE";
  const source: InstanceSource = a.day < a.today ? "record-yesterday" : "manual";
  const minutes = workMinutesOf(t, a.minutes);
  const instanceId = existing?.id ?? newId();
  const dayCol = dateColumn(a.day);
  const ops: Prisma.PrismaPromise<unknown>[] = [
    prisma.taskInstance.upsert({
      where: { templateId_day_slot: { templateId: t.id, day: dayCol, slot } },
      create: { id: instanceId, userId, templateId: t.id, day: dayCol, slot, status, source, completedAt: a.now, minutes, xpPaid: 0 },
      update: { status, source, completedAt: a.now, minutes, xpPaid: 0 },
    }),
  ];
  if (!rule) ops.push(prisma.taskTemplate.updateMany({ where: { id: t.id, completedAt: null }, data: { completedAt: a.now } }));
  try {
    await prisma.$transaction(ops);
  } finally {
    invalidate("life", "activity");
  }
  return ok({
    instanceId,
    templateId: t.id,
    eventId: null,
    day: a.day,
    slot,
    receipt: workReceiptOf(t.track, minutes),
    status,
    source,
    occurredAt: a.now.toISOString(),
    duplicate: false,
  });
}

/**
 * Undoes a work tick inside the same ten minutes on the same life day as a
 * personal one (canUndo, so the board's Undo means the same thing): the
 * instance reads UNDONE again, a one-off reopens, and a tick its steps made
 * clears that day's ticked steps. No ledger row exists to negate.
 */
async function undoWorkCore(
  userId: string,
  inst: { id: string; templateId: string; day: Date; status: string; source: string; completedAt: Date | null; template: { recurrence: string | null } },
  now: Date
): Promise<LifeResult<{ instanceId: string; xp: number; templateId: string }>> {
  if (!isDoneStatus(inst.status)) return ok({ instanceId: inst.id, xp: 0, templateId: inst.templateId });
  const at = inst.completedAt ?? now;
  if (!canUndo(at, now)) return fail(`Too late to undo: a tick can be undone for ${UNDO_WINDOW_MS / 60_000} minutes, on the same day.`);
  const ops: Prisma.PrismaPromise<unknown>[] = [
    prisma.taskInstance.update({ where: { id: inst.id }, data: { status: "UNDONE", xpPaid: 0, completedAt: null, minutes: null } }),
  ];
  if (!inst.template.recurrence) ops.push(prisma.taskTemplate.updateMany({ where: { id: inst.templateId }, data: { completedAt: null } }));
  if (inst.source === "auto:steps") ops.push(prisma.taskSubtaskTick.deleteMany({ where: { userId, templateId: inst.templateId, day: inst.day } }));
  try {
    await prisma.$transaction(ops);
  } finally {
    invalidate("life", "activity");
  }
  return ok({ instanceId: inst.id, xp: 0, templateId: inst.templateId });
}

/**
 * A work task's steps (stepTickOnce routes here): the ticks are written; the
 * last step finishes the task (an instance DONE by its steps, source
 * auto:steps, 0 XP) and taking one back reopens it. A task ticked whole
 * keeps its tick: its steps are a checklist then. Nothing is paid either way.
 */
async function workStepTick(
  userId: string,
  read: CompletionRead & { row: TemplateRow },
  change: { stepId: string | null; done: boolean },
  day: DayKey,
  today: DayKey,
  now: Date
): Promise<LifeResult<StepTick>> {
  const { t, row, history } = read;
  const reason = completableReason(t, row);
  if (reason) return fail(reason);
  if (!stepsAllowed(t)) return fail("This task can't have steps.");
  const dayCol = dateColumn(day);
  const rule = ruleOf(t);
  // As on the personal Board: a repeating task's ticks are its day's, a one-off's stay until it is done.
  const tickDays = rule ? dayCol : { lte: dayCol };
  let steps: { id: string }[];
  let ticks: { subtaskId: string }[];
  try {
    [steps, ticks] = await Promise.all([
      prisma.taskSubtask.findMany({ where: { userId, templateId: t.id, archivedAt: null }, orderBy: [{ ord: "asc" }, { createdAt: "asc" }], select: { id: true } }),
      prisma.taskSubtaskTick.findMany({ where: { userId, templateId: t.id, day: tickDays }, select: { subtaskId: true } }),
    ]);
  } catch (err) {
    if (isMissingSubtaskTable(err)) return fail(STEPS_NOT_READY);
    throw err;
  }
  if (steps.length === 0) return fail("This task has no steps.");
  const ids = steps.map((s) => s.id);
  if (change.stepId !== null && !ids.includes(change.stepId)) return fail("That step is no longer here.");
  const before = new Set(ticks.map((x) => x.subtaskId).filter((id) => ids.includes(id)));
  const after = nextTicks(ids, before, change);
  const added = [...after].filter((id) => !before.has(id));
  const removed = [...before].filter((id) => !after.has(id));
  const inst = history.find((i) => i.day === day && i.slot === 0) ?? null;
  const doneBySteps = !!inst && isDoneStatus(inst.status) && inst.source === "auto:steps";
  const wholeTick = !!inst && isDoneStatus(inst.status) && !doneBySteps;
  const full = after.size === ids.length;

  const ops: Prisma.PrismaPromise<unknown>[] = [
    ...(removed.length > 0 ? [prisma.taskSubtaskTick.deleteMany({ where: { userId, templateId: t.id, day: tickDays, subtaskId: { in: removed } } })] : []),
    ...(added.length > 0 ? [prisma.taskSubtaskTick.createMany({ data: added.map((subtaskId) => ({ userId, templateId: t.id, subtaskId, day: dayCol })), skipDuplicates: true })] : []),
  ];
  let instanceId: string | null = wholeTick || doneBySteps ? inst!.id : null;
  if (!wholeTick && full && !doneBySteps) {
    // The last step finishes it, on a day the board offers (due today, a one-off still open).
    if (!rule && t.completedAt) return fail("Already done.");
    const block = completionBlockOf({ t, rule, day, today, lastDone: lastDoneOf(history), onDay: history.filter((i) => i.day === day) });
    if (block) return fail(block);
    instanceId = inst?.id ?? newId();
    const minutes = workMinutesOf(t, null);
    ops.push(
      prisma.taskInstance.upsert({
        where: { templateId_day_slot: { templateId: t.id, day: dayCol, slot: 0 } },
        create: { id: instanceId, userId, templateId: t.id, day: dayCol, slot: 0, status: "DONE", source: "auto:steps", completedAt: now, minutes, xpPaid: 0 },
        update: { status: "DONE", source: "auto:steps", completedAt: now, minutes, xpPaid: 0 },
      })
    );
    if (!rule) ops.push(prisma.taskTemplate.updateMany({ where: { id: t.id, completedAt: null }, data: { completedAt: now } }));
  } else if (!full && doneBySteps) {
    // A step taken back reopens what its steps had finished.
    ops.push(prisma.taskInstance.update({ where: { id: inst!.id }, data: { status: "UNDONE", xpPaid: 0, completedAt: null, minutes: null } }));
    if (!rule) ops.push(prisma.taskTemplate.updateMany({ where: { id: t.id }, data: { completedAt: null } }));
    instanceId = null;
  }
  if (ops.length > 0) {
    try {
      await prisma.$transaction(ops);
    } catch (err) {
      if (isMissingSubtaskTable(err)) return fail(STEPS_NOT_READY);
      throw err;
    } finally {
      invalidate("life", "activity");
    }
  }
  const finished = wholeTick || full;
  return ok({
    templateId: t.id,
    done: ids.filter((id) => after.has(id)),
    total: ids.length,
    xp: 0,
    delta: 0,
    full: finished,
    instanceId,
    receipt: instanceId ? workReceiptOf(t.track, null, wholeTick ? null : WORK_STEPS_DONE) : null,
  });
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}
