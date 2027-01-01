/**
 * The Android app's API (docs/mobile-api.md), the pure half: the endpoint list, the token check, the reply shape,
 * the input checks, the per-instance replay cache, and how each web core's answer becomes the app's JSON. No
 * database, no request scope: src/lib/mobile-api-server.ts runs the routes on top of it with its cores injected
 * (src/lib/mobile-api-cores.ts binds the real ones), and scripts/mobile-api-check.ts holds every rule here.
 *
 * Nothing in this file decides a rule, a price or a grade. It reads the same pure functions the web pages and the
 * web sheet read (today-board buildBoard and board-ui's lanes, review-facts questTargetOf, review-model's queue order
 * and retry rule, capture-ui's toast, idea-edit contentOfAddState), so the phone and the browser say the same thing.
 *
 * Relative imports on purpose: the check runs it under tsx.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { QuestionType } from "@prisma/client";
import { labelLeaks } from "./idea-label";
import { addDays, type DayKey } from "./life-day";
import { buildBoard, partDone, shortDate, weekdayName, type Board, type BoardData, type BoardRow } from "./today-board";
import { boardClearOf, madeUpLineOf, makeUpViewOf, recordByLabel, rowAccentOf, splitTodayLane, yesterdaySheetOf } from "../components/today/board-ui";
import { launchRefusal } from "./duty-plan";
import type { OwedCard } from "./duty-view";
import type { MakeUpResult } from "../app/actions/duty";
import { dailyQuestsOf } from "./daily-quests";
import { auditWeekLabel, type WeekAudit } from "./week-audit";
import type { NextWeekView } from "./week-calibration";
import { DECAY_TOP, type AuditDecaying } from "./audit-decay";
import { fmtXp } from "../components/today/format";
import { weighInDueOf } from "../components/today/due-elsewhere";
import type { WeightView } from "./weight";
import type { CardBack } from "../app/actions/review";
import { KNEE_CAP, KNEE_CAP_AT_RAW, KNEE_FULL_RATE, KNEE_SCALE, TIMING_FACTOR, TRACK_LABEL } from "./life-grade";
import { questTargetOf } from "./review-facts";
import { daysUntilDue, isDue } from "./due";
import { ideaStatusOf } from "./forgetting";
import { displayQuestion } from "./idea-display";
import { decodeListQuestion, decodeNumericQuestion, decodeOrderQuestion, encodeIdeaContent, type IdeaContent } from "./idea-payload";
import { VARIANTS_MAX, VARIANT_MAX_CHARS, promptOfQuestion, variantsAllowed } from "./idea-variants";
import { segmentMath } from "./latex";
import { returnsAfterMiss, sessionOrder, type Answered } from "../components/workspace/review-model";
import { SCHEDULED_GONE, agendaOf, type ScheduledView } from "./scheduled-tasks";
import { goalTaskOf, practiceNow } from "./goal-day";
import { YEAR_HREF, yearTaskOf } from "./year-goal";
import { goalHref } from "./goal-view";
import { isRowId } from "./customers";
import { WORK_BOARD_GONE } from "./work-boards";
import { XP_BASE } from "./xp";
import { ADD_FORMATS, EMPTY_ADD_CONTENT, type AddContentState, type AddFormat } from "./idea-handoff";
import { EDIT_ROWS_MAX, EDIT_TEXT_MAX, cleanEditContent, contentOfAddState } from "./idea-edit";
import { toastCopy } from "../components/capture/capture-ui";
import { CAPTURE_MODE_START } from "../components/capture/events";
import { cleanWeightUndo, mayBeWeighIn } from "../components/capture/weight-capture";
import { aimCaptureOf } from "../components/capture/aim-capture";
import { MAX_CAPTURE_CHARS, parseCapture } from "./capture-parse";
import { PLACE_VISIT_GONE } from "./places-mobile";
import type { CelebrationEvent } from "./celebration-types";
import type { Completion } from "./tasks";
import type { ReviewOutcome } from "./srs";
import type { CapturedItem, CapturedWeight } from "../app/actions/capture";
import type { SubmitReviewResult } from "../app/actions/review";
import type { SubmitIdeaResult } from "../app/actions/ideas";
import type { ReviewDay } from "../app/review/review-data";
import type { MomentumView } from "./momentum-server";
import { SPRINT, type MainQuest, type MainQuestStudy } from "./main-quest";
import { studyMainQuestActionOf } from "../components/today/main-quest-card";
import { geminiWordsOf } from "../components/roadmap/roadmap-copy";
import type { CapitalPanel, CapitalReading, StatusPanel } from "./status-panel";
import type { AvatarTargetView } from "./avatar";
import { skillTickOf, type SkillView } from "./competency";
import { checkConditionsOf, type ConditionItem } from "./skill-decay";
import { streakMultText, streakTickText, type StreakView } from "./streak-mult";
import type { FatigueRead } from "./review-fatigue";
import type { CreditsWallet } from "./credits";
import {
  COOLDOWN_MAX,
  COOLDOWN_MIN,
  MALL_BUYING,
  MALL_CATEGORIES,
  MALL_CATEGORY_EXAMPLES,
  MALL_CATEGORY_LABEL,
  MALL_FREE,
  MALL_HONOUR,
  MALL_ONLY_YOURS,
  MALL_UNDO_MINUTES,
  PRICE_MAX,
  PRICE_MIN,
  PURCHASE_FAILED,
  PURCHASE_GONE,
  REWARDS_MAX,
  REWARD_GONE,
  REWARD_NOTE_MAX,
  REWARD_TITLE_MAX,
  boughtLine,
  goodDayLine,
  isMallCategory,
  mallWalletLines,
  undoneLine,
  type BuyState,
  type PurchaseView,
  type RewardInput,
  type RewardView,
} from "./mall";
import type { MallView } from "./mall-server";
import { PAGES_QTY_MAX, TIMER_GONE, pagesLabelOf, timerMinutesOf, type TickProofInput, type TimerView } from "./proof";
import {
  HC_EXTERNAL_ID_RE,
  HC_FUTURE_SLACK_MS,
  HC_ORIGIN_RE,
  HC_WALKS_MAX,
  HC_WALK_KINDS,
  HC_WEIGHTS_MAX,
  isHcRecordKind,
  isHcWalkKind,
  type HcBatch,
  type HcSession,
  type HcUnread,
  type HcWalk,
  type HcWalkKind,
  type HcWeight,
  type IngestSummary,
} from "./health-ingest";
import { SET_KINDS, SET_LIMITS, isSetKind, movementByKey, type SetKind } from "./training-library";
import { ghostLineOf, repeatDraftsOf, restAfterOf, setLineOf, setTextOf, userLiftMovementOf, type LiftMovement, type SetDraft } from "./training";
import type { LiftView, LoggedSet, RawLogSetInput, UserMovementView } from "./training-server";

// ── The endpoints ───────────────────────────────────────────────────────────

export const MOBILE_API_BASE = "/api/mobile/v1";

export type MobileMethod = "GET" | "POST";

/** Every route the app calls, as docs/mobile-api.md's Endpoints table lists it (the check compares the three). */
export const MOBILE_ENDPOINTS: readonly { method: MobileMethod; path: string }[] = [
  { method: "GET", path: "/check" },
  { method: "POST", path: "/tasks/complete" },
  { method: "POST", path: "/tasks/undo" },
  { method: "POST", path: "/tasks/start" },
  { method: "POST", path: "/tasks/stop" },
  { method: "POST", path: "/tasks/makeup" },
  { method: "POST", path: "/work/done" },
  { method: "POST", path: "/work/reopen" },
  { method: "GET", path: "/review/queue" },
  { method: "POST", path: "/review/answer" },
  { method: "POST", path: "/log" },
  { method: "POST", path: "/log/undo" },
  { method: "GET", path: "/ideas/meta" },
  { method: "POST", path: "/ideas" },
  { method: "GET", path: "/quests" },
  { method: "GET", path: "/status" },
  { method: "GET", path: "/mall" },
  { method: "POST", path: "/mall/rewards" },
  { method: "POST", path: "/mall/buy" },
  { method: "POST", path: "/mall/undo" },
  { method: "POST", path: "/exercise" },
  { method: "POST", path: "/checkin" },
  { method: "POST", path: "/checkin/undo" },
  { method: "POST", path: "/quote" },
  { method: "POST", path: "/lift/set" },
  { method: "GET", path: "/places" },
  { method: "GET", path: "/places/visit" },
  { method: "POST", path: "/places/save" },
  { method: "POST", path: "/places/favourite" },
  { method: "POST", path: "/places/delete" },
  { method: "POST", path: "/places/photo" },
  { method: "GET", path: "/places/image" },
];

// ── The token ───────────────────────────────────────────────────────────────

/** The server's env name for the app's token. Unset (or blank): the routes are open, as the web app is. */
export const MOBILE_TOKEN_ENV = "MOBILE_API_TOKEN";

export const AUTH_LINE = "This app's token doesn't match the server's. Check it in the app's settings.";

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/** Constant-time: both sides are hashed to 32 bytes first, so neither the length nor a prefix leaks through timing. */
export function sameToken(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

/** The request may run: no token is set, or it sends `Authorization: Bearer <token>` (the scheme in any case). */
export function mobileAuthorized(headers: Headers, token: string | null | undefined): boolean {
  const expected = (token ?? "").trim();
  if (!expected) return true;
  const m = /^bearer\s+(.+)$/i.exec((headers.get("authorization") ?? "").trim());
  if (!m) return false;
  return sameToken(m[1].trim(), expected);
}

// ── The reply ───────────────────────────────────────────────────────────────

/** `recorded`: a repeat of a review answer the server already recorded (handleReviewAnswer); the app moves on. */
export type MobileCode = "auth" | "bad" | "gone" | "conflict" | "recorded" | "server";

export const CODE_STATUS: Readonly<Record<MobileCode, number>> = { auth: 401, bad: 400, gone: 404, conflict: 409, recorded: 409, server: 500 };

/** What a handler answers before it becomes a Response (and what the replay cache keeps). */
export interface Reply {
  status: number;
  body: unknown;
}

export const okReply = (data: unknown): Reply => ({ status: 200, body: { ok: true, data } });

export const failReply = (code: MobileCode, error: string): Reply => ({ status: CODE_STATUS[code], body: { ok: false, error, code } });

/** Every reply, success or failure: never cached by anything between the server and the app. */
export const NO_STORE: Readonly<Record<string, string>> = { "Cache-Control": "no-store" };

export function responseOf(reply: Reply): Response {
  return Response.json(reply.body, { status: reply.status, headers: { ...NO_STORE } });
}

export const SERVER_LINE = "Something went wrong on the server. Try again.";

/** Thrown by the input checks below; the route answers 400 with its line. */
export class BadInput extends Error {
  constructor(line: string) {
    super(line);
    this.name = "BadInput";
  }
}

export function bad(line: string): never {
  throw new BadInput(line);
}

/**
 * A core's refusal as the app's failure: `gone` for a row that no longer exists (or the core's own 'gone' code),
 * `server` for the cores' "couldn't save" lines (a thrown error inside the web action's own wrapper), and
 * `conflict` for every other refusal (a rule said no: too late to undo, not due, archived …). The line is the
 * core's own, shown as is.
 */
/** duty.ts makeUpCore's and acceptLossCore's line for a debt that isn't there (mobile-api-check holds the two the same). */
export const MAKEUP_GONE = "That debt no longer exists.";
/** P22 review: an undo naming a make-up that isn't there (duty.ts undoMakeUpCore). */
export const MAKEUP_UNDO_GONE = "That make-up no longer exists.";
/** Health phase 2: training-server LIFT_COPY.NO_LIFT and ENTRY_GONE, a set's lift or movement that isn't there (mobile-api-check holds them the same). */
export const LIFT_GONE = "That lift is no longer here.";
export const LIFT_ENTRY_GONE = "That movement is no longer in this lift.";

export const GONE_LINES: ReadonlySet<string> = new Set([
  "That task no longer exists.",
  "That tick no longer exists.",
  SCHEDULED_GONE,
  WORK_BOARD_GONE,
  "That capture is gone.",
  // The Mall (blueprint P19): a reward archived, or a purchase that isn't there.
  REWARD_GONE,
  PURCHASE_GONE,
  // Proof of work (blueprint P23): a timer that isn't there (or a tick naming one already counted).
  TIMER_GONE,
  // Duty (blueprint P22): a make-up or an Accept the loss naming a debt that isn't there (duty.ts makeUpCore, acceptLossCore),
  // or an undo naming a make-up that isn't there (undoMakeUpCore).
  MAKEUP_GONE,
  MAKEUP_UNDO_GONE,
  // Health phase 2: a set sent for a lift or a movement that isn't there (training-server logSetCore).
  LIFT_GONE,
  LIFT_ENTRY_GONE,
  // Places: a visit deleted since (places-server).
  PLACE_VISIT_GONE,
]);

export const SERVER_LINES: ReadonlySet<string> = new Set([
  // actions/tasks.ts and actions/scheduled-tasks.ts run(): a thrown core.
  "Couldn't save that. Try again.",
  // actions/capture.ts SAVE_FAILED and undoWeightCapture's catch.
  "Couldn't save it. Your line is kept — try again.",
  "Couldn't undo the weigh-in. Try again, or change it on Body.",
  // mall-server.ts: a purchase or an undo that threw (never a refusal).
  PURCHASE_FAILED,
]);

export function refusalReply(error: string, code?: string | null): Reply {
  if (code === "gone" || GONE_LINES.has(error)) return failReply("gone", error);
  // The database couldn't be reached (capture.ts CaptureErrorCode): the line was kept, not refused, so it is sent again.
  if (code === "unavailable" || SERVER_LINES.has(error)) return failReply("server", error);
  return failReply("conflict", error);
}

// ── The input ───────────────────────────────────────────────────────────────

/** A body's size, at most (the largest is a new idea: a few fields of EDIT_TEXT_MAX and lists of EDIT_ROWS_MAX). */
export const MAX_BODY_CHARS = 256 * 1024;

export const NOT_JSON = "The request body isn't valid JSON.";
export const TOO_BIG = "The request is too large.";

/** The body as a JSON object, or BadInput. */
export async function jsonBodyOf(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_CHARS * 4) bad(TOO_BIG);
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    bad(NOT_JSON);
  }
  if (raw.length > MAX_BODY_CHARS) bad(TOO_BIG);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    bad(NOT_JSON);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) bad("The request body must be a JSON object.");
  return parsed as Record<string, unknown>;
}

/** A field the route doesn't know is refused, so a misspelt key never passes as "absent". */
export function onlyKeys(body: Record<string, unknown>, allowed: readonly string[]): void {
  for (const k of Object.keys(body)) if (!allowed.includes(k)) bad(`Unknown field: ${k}.`);
}

/** The same for a query string. */
export function onlyParams(url: URL, allowed: readonly string[]): void {
  for (const k of url.searchParams.keys()) if (!allowed.includes(k)) bad(`Unknown query parameter: ${k}.`);
}

/** An optional field may be left out or sent as null: both mean absent. */
export const absent = (v: unknown): boolean => v === undefined || v === null;

/** A row id (a cuid): what the web actions and pages accept (customers.ts isRowId). */
export function idOf(v: unknown, field: string): string {
  if (!isRowId(v)) bad(`${field} is missing or isn't an id.`);
  return v;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The write's optional clientId: a UUID (any case; kept lowercase), or null when none was sent. */
export function clientIdOf(v: unknown): string | null {
  if (absent(v)) return null;
  if (typeof v !== "string" || !UUID_RE.test(v)) bad("clientId must be a UUID.");
  return v.toLowerCase();
}

export function boolOf(v: unknown, field: string): boolean | undefined {
  if (absent(v)) return undefined;
  if (typeof v !== "boolean") bad(`${field} must be true or false.`);
  return v;
}

export function intOf(v: unknown, field: string, min: number, max: number, fallback: number): number {
  if (absent(v)) return fallback;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) bad(`${field} must be a whole number from ${min} to ${max}.`);
  return v;
}

/** A required string, trimmed for the emptiness test only (the value goes on as sent), at most `max` characters. */
export function textOf(v: unknown, field: string, max: number): string {
  if (typeof v !== "string" || !v.trim()) bad(`${field} is missing.`);
  if (v.length > max) bad(`${field} is too long (at most ${max} characters).`);
  return v;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day key: the shape, and a date that exists (2026-02-30 doesn't). */
export function isDayKey(v: unknown): v is DayKey {
  return typeof v === "string" && DAY_RE.test(v) && addDays(v, 0) === v;
}

/** /tasks/complete's day: 'today', 'yesterday' or a day key (the core books only today or yesterday by its own clock). */
export function tickDayOf(v: unknown): "today" | "yesterday" | DayKey | undefined {
  if (absent(v)) return undefined;
  if (v === "today" || v === "yesterday" || isDayKey(v)) return v;
  return bad("day must be 'today', 'yesterday' or a YYYY-MM-DD day.");
}

/** /tasks/complete's minutes (blueprint P7's phone minutes, P23): 1 to 480, whole. The core counts them through the drawer's clamp. */
export const TICK_MINUTES_MIN = 1;
export const TICK_MINUTES_MAX = 480;

export function tickMinutesOf(v: unknown): number | undefined {
  if (absent(v)) return undefined;
  if (typeof v !== "number" || !Number.isInteger(v) || v < TICK_MINUTES_MIN || v > TICK_MINUTES_MAX) {
    bad(`minutes must be a whole number from ${TICK_MINUTES_MIN} to ${TICK_MINUTES_MAX}.`);
  }
  return v;
}

/**
 * /tasks/complete's proof (blueprint P24, D21): a reading task's pages, { "kind": "PAGES", "qty": 30 }, whole pages from
 * 1 to PAGES_QTY_MAX; nothing else on it. Left out or null: absent. The core reads it only for a pages task while proof
 * of work is in force (recorded, never priced).
 */
export function tickProofInputOf(v: unknown): TickProofInput | undefined {
  if (absent(v)) return undefined;
  if (typeof v !== "object" || Array.isArray(v)) bad("proof must be an object: { kind: 'PAGES', qty }.");
  const o = v as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "kind" && k !== "qty")) bad("proof takes only kind and qty.");
  if (o.kind !== "PAGES") bad("proof.kind must be 'PAGES'.");
  const qty = o.qty;
  if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > PAGES_QTY_MAX) bad(`proof.qty must be a whole number of pages from 1 to ${PAGES_QTY_MAX}.`);
  return { kind: "PAGES", qty };
}

/** An optional row id (left out or null: absent), else idOf's check. */
export function optionalIdOf(v: unknown, field: string): string | undefined {
  return absent(v) ? undefined : idOf(v, field);
}

// ── Replays (a retried write returns the first result) ──────────────────────

/** How long a write's result is kept for its clientId. */
export const REPLAY_TTL_MS = 10 * 60_000;
/** Results kept at most (oldest out first). */
export const REPLAY_MAX = 500;

export const REPLAY_MISMATCH_LINE = "That clientId was already used for a different request.";

/** JSON with every object's keys sorted, so the same body always reads the same. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** What a body asks, without its clientId: a retry with the same id and a different body is refused, never replayed. */
export function fingerprintOf(route: string, body: Record<string, unknown>): string {
  const rest = Object.fromEntries(Object.entries(body).filter(([k]) => k !== "clientId"));
  return createHash("sha256").update(`${route}\n${stableJson(rest)}`, "utf8").digest("hex");
}

export const REPLAY_MISMATCH: unique symbol = Symbol("replay-mismatch");

/**
 * Best effort, per server instance: the first successful (2xx) result of a write is kept for REPLAY_TTL_MS under its
 * key, and a second request with the key gets it back without running the core again; one still running is joined,
 * never run twice. A failure is not kept (a retry runs again). Across instances the cores' own guards hold: a tick is
 * paid once (completeTask's `duplicate`), a capture is saved once per captureKey, a review answer lands once per
 * clientId (its REVIEW row's dedupeKey), Done and Reopen are idempotent.
 */
export class ReplayCache {
  private readonly done = new Map<string, { at: number; fingerprint: string; reply: Reply }>();
  private readonly running = new Map<string, { fingerprint: string; promise: Promise<Reply> }>();

  constructor(
    private readonly ttlMs: number = REPLAY_TTL_MS,
    private readonly max: number = REPLAY_MAX,
    private readonly clock: () => number = Date.now
  ) {}

  get size(): number {
    return this.done.size;
  }

  private prune(now: number): void {
    for (const [k, e] of this.done) {
      if (now - e.at < this.ttlMs) break;
      this.done.delete(k);
    }
    while (this.done.size > this.max) {
      const oldest = this.done.keys().next().value;
      if (oldest === undefined) break;
      this.done.delete(oldest);
    }
  }

  async run(key: string, fingerprint: string, fn: () => Promise<Reply>): Promise<Reply | typeof REPLAY_MISMATCH> {
    const now = this.clock();
    this.prune(now);
    const hit = this.done.get(key);
    if (hit && now - hit.at < this.ttlMs) return hit.fingerprint === fingerprint ? hit.reply : REPLAY_MISMATCH;
    const pending = this.running.get(key);
    if (pending) return pending.fingerprint === fingerprint ? pending.promise : REPLAY_MISMATCH;
    const promise = fn()
      .then((reply) => {
        if (reply.status >= 200 && reply.status < 300) {
          this.done.delete(key);
          this.done.set(key, { at: this.clock(), fingerprint, reply });
          this.prune(this.clock());
        }
        return reply;
      })
      .finally(() => {
        this.running.delete(key);
      });
    this.running.set(key, { fingerprint, promise });
    return promise;
  }
}

// ── Celebrations ────────────────────────────────────────────────────────────

/** L3's moments as the app shows them: the tier, the kind and the title (the web's Seal and Ascension headline). */
export function celebrationsOf(events: readonly CelebrationEvent[] | null | undefined): { tier: number; kind: string; title: string }[] {
  return (events ?? []).map((e) => ({ tier: e.tier, kind: e.kind, title: e.facts.title }));
}

const round1 = (x: number): number => {
  const v = Math.round(x * 10) / 10;
  return Object.is(v, -0) ? 0 : v;
};

// ── GET /check ──────────────────────────────────────────────────────────────

export type MobileLane = "MUST" | "HABIT" | "TASK";
export type MobileTaskStatus = "OPEN" | "DONE" | "DONE_MVV" | "SKIPPED" | "HELD" | "LOCKED";

export interface MobileTask {
  templateId: string;
  title: string;
  lane: MobileLane;
  status: MobileTaskStatus;
  minutes: number;
  mvv: string | null;
  icon: string | null;
  dueLabel: string | null;
  xpHint: number | null;
  /**
   * Proof of work (blueprint P23): a full tick of this row needs its minutes or its timer (BoardRow.proof: proof in
   * force, a proof task). False on every row while PROOF_LAUNCH_DAY is null.
   */
  proof: boolean;
  /** The row's open timer (running, or stopped and not yet counted); null with none, and always while proof is off. */
  timer: MobileTimer | null;
  /**
   * Pages proof (blueprint P24): a reading task's full tick reports its pages (BoardRow.pages), at least `target` when it
   * has one (null: the pages are optional). Null on every other row, and on every row while PROOF_LAUNCH_DAY is null.
   */
  pages: { target: number | null } | null;
  /**
   * Side quests (blueprint P31, D35): the row is a side quest (BoardRow.side), and `expiresDay` the life day it expires
   * after; its dueLabel says so ('Side quest · expires Fri'). Both absent on every other row, so it reads as before.
   */
  side?: true;
  expiresDay?: DayKey;
  /**
   * The main goal's own task (goal-day.ts): its practice, its milestone's test, or its next stage to plan (on the web).
   * `note` says what to do, a practice written week by week cut to the week that has come; `path` is the goal's page. Absent on every other row.
   */
  goal?: { kind: "practice" | "test" | "plan"; note: string; path: string };
}

/**
 * A task's timer as the app reads it (proof.ts TimerView): its latest segment, the life day it started on (a running
 * one from yesterday ran across 04:00, and its tick asks first), and the minutes its earlier segments ran (stopped,
 * then resumed). Its minutes are `priorMinutes` plus the latest segment's start to its stop (or now).
 */
export interface MobileTimer {
  sessionId: string;
  templateId: string;
  day: DayKey;
  startedAt: string;
  endedAt: string | null;
  running: boolean;
  priorMinutes: number;
}

export function timerOf(v: TimerView): MobileTimer {
  return { sessionId: v.sessionId, templateId: v.templateId, day: v.day, startedAt: v.startedAt, endedAt: v.endedAt, running: v.running, priorMinutes: v.priorMinutes };
}

/** /tasks/start's line. */
export const TIMER_STARTED_LINE = "Timer started. Tick the task when you stop: the time it ran counts.";

/** /tasks/stop's line: the minutes it ran, waiting for the tick. */
export function timerStoppedLineOf(v: TimerView): string {
  const m = timerMinutesOf(v, Date.parse(v.endedAt ?? v.startedAt));
  return `Timer stopped at ${m} min. Tick the task to count them.`;
}

/** 'Wed 21 Oct'. */
export function dayLabelOf(day: DayKey): string {
  return `${weekdayName(day)} ${shortDate(day)}`;
}

/**
 * A row's state in the app's words: done (DONE_MVV at the minimum), skipped, held by today's rest day, locked (a study
 * task waiting on its reviews: its tick is the reviews'), else open.
 */
export function taskStatusOf(r: Pick<BoardRow, "state" | "minimum" | "heldToday">): MobileTaskStatus {
  if (r.state === "done") return r.minimum ? "DONE_MVV" : "DONE";
  if (r.state === "skipped") return "SKIPPED";
  if (r.heldToday) return "HELD";
  if (r.state === "locked") return "LOCKED";
  return "OPEN";
}

const isDone = (s: MobileTaskStatus) => s === "DONE" || s === "DONE_MVV";

const GOAL_KINDS = { p: "practice", t: "test", n: "plan" } as const;
function goalPartOf(t: BoardRow["template"], today: DayKey, doneToday: boolean): Pick<MobileTask, "goal"> {
  // A goal of the year: its step is ticked here; its proof is answered on the web, so the app opens it ("plan").
  const year = yearTaskOf(t.captureKey);
  if (year) return { goal: { kind: year.kind === "proof" ? "plan" : "practice", note: t.note ?? "", path: YEAR_HREF } };
  const ref = goalTaskOf(t.captureKey);
  if (!ref) return {};
  const note = practiceNow(t.note ?? "", t.startDay, today, { days: t.practiceDays, recurrence: t.recurrence, doneToday });
  return { goal: { kind: GOAL_KINDS[ref.kind], note, path: goalHref(ref.goalId) } };
}

/** One board row as the app reads it, in `lane`: Today's (checkTasksOf) and the Yesterday lane's (checkYesterdayOf, P7). */
function mobileTaskOf(r: BoardRow, lane: MobileLane, data: Pick<BoardData, "styles" | "today">): MobileTask {
  const status = taskStatusOf(r);
  return {
    templateId: r.template.id,
    title: r.template.title,
    lane,
    status,
    minutes: r.estMinutes,
    // Never offered once its steps paid a part of it: the server refuses it then, as the web hides it.
    mvv: partDone(r) ? null : (r.template.mvv ?? null),
    icon: data.styles?.[r.template.id]?.icon ?? null,
    dueLabel: r.dueLabel,
    xpHint: isDone(status) ? (r.paid ? round1(r.paid.xp) : null) : round1(r.projection.xp),
    proof: !!r.proof,
    timer: r.proof?.timer ? timerOf(r.proof.timer) : null,
    pages: r.pages ? { target: r.pages.target } : null,
    // Side quests (P31): only on a side quest's row.
    ...(r.side ? { side: true as const, expiresDay: r.side.expiresDay } : {}),
    ...goalPartOf(r.template, data.today, isDone(status)),
  };
}

/**
 * The personal board's three lanes as the web board draws them, Must, Planned (TASK) and Habits (board-ui
 * splitTodayLane: anything with a rule), each in the board's own order; every row not done first, then the done
 * ones (the web's Done today). The summary is the board's own: `open` its counts (musts + due: open or locked, not
 * held), `done` the rows done today in those lanes, `allDone` board-ui boardClearOf (clear, with one done).
 */
export function checkTasksOf(board: Pick<Board, "must" | "todayRows" | "clear" | "counts">, data: Pick<BoardData, "styles" | "today">): {
  tasks: MobileTask[];
  tasksSummary: { open: number; done: number; allDone: boolean };
} {
  const { planned, habits } = splitTodayLane(board.todayRows);
  const lanes: [MobileLane, readonly BoardRow[]][] = [
    ["MUST", board.must],
    ["TASK", planned],
    ["HABIT", habits],
  ];
  const rows = lanes.flatMap(([lane, rs]) => rs.map((r) => mobileTaskOf(r, lane, data)));
  const done = rows.filter((t) => isDone(t.status)).length;
  return {
    tasks: [...rows.filter((t) => !isDone(t.status)), ...rows.filter((t) => isDone(t.status))],
    tasksSummary: { open: board.counts.musts + board.counts.due, done, allDone: boardClearOf({ clear: board.clear, done }) },
  };
}

/**
 * The Yesterday lane (blueprint P7, decision D34): the web's Record yesterday sheet, its first list (Board.yesterdayRows:
 * what was due yesterday and is still recordable, and what was recorded for it this morning, so its tick can be undone),
 * in the board's order, every row not done first. A row's `lane` is its colour code (board-ui rowAccentOf: a must, a
 * habit, else a one-off); its `xpHint` is what a tick for yesterday pays now, priced against yesterday's ledger at T 1.00
 * (the record window's promise: a deadline due yesterday is on time there, late on today's row). `open` is the web's
 * "Yesterday: n to record" (rows open or locked). `line` is the sheet's own description (yesterdaySheetOf: "Anything you
 * tick pays at the full rate, record by 04:00 tomorrow."): the day's activity (yesterdayActive) moves only the sheet's
 * honesty line and its rest token offer, neither of which is sent.
 * Settling, the rest token and the sheet's "Something else you did yesterday?" list stay on the web. Empty `tasks` (and
 * `open` 0) when nothing is left to record, and once yesterday is settled or a rest token covers it.
 */
export function checkYesterdayOf(board: Pick<Board, "yesterday" | "yesterdayRows">, data: Pick<BoardData, "styles" | "today" | "duty">, nowMs: number) {
  const rows = board.yesterdayRows.map((r) => {
    const accent = rowAccentOf(r);
    return mobileTaskOf(r, accent === "must" ? "MUST" : accent === "habit" ? "HABIT" : "TASK", data);
  });
  const recordBy = recordByLabel(data.today, nowMs);
  const sheet = yesterdaySheetOf({ yesterday: board.yesterday, recordBy, duty: data.duty, yesterdayActive: false });
  return {
    day: board.yesterday,
    dayLabel: dayLabelOf(board.yesterday),
    line: sheet.description,
    open: board.yesterdayRows.filter((r) => r.state === "open" || r.state === "locked").length,
    tasks: [...rows.filter((t) => !isDone(t.status)), ...rows.filter((t) => isDone(t.status))],
  };
}

/**
 * The daily quests (lib/daily-quests.ts dailyQuestsOf, decisions D14 and D15): the Must lane's own count and strip, as
 * Today draws them. `kept` of `total` (the minimum counts 1), `full` every quest kept, `cap` MUSTS_PER_DAY_MAX,
 * `minimum` kept at the minimum version, `over` musts past the cap today; `quests` one 1/0 cell per quest, in order.
 */
export function checkDailyOf(board: Pick<Board, "must" | "deferred">) {
  const d = dailyQuestsOf(board);
  return {
    kept: d.kept,
    total: d.total,
    full: d.full,
    cap: d.cap,
    minimum: d.minimum,
    over: d.over,
    quests: d.quests.map((q) => ({ templateId: q.templateId, title: q.title, kept: q.kept, minimum: q.minimum })),
  };
}

/**
 * The weekly audit (lib/week-audit.ts; blueprint 5.2a and 5.2b, decisions D12, D15, D16, D17 and D38), as /today/week's
 * Week audit card states it; null while AUDIT_LAUNCH_DAY is not in force or no audited week is open. `rate` is the
 * daily quests' `kept` of `due` as a whole percent (rounded down, so it reads `target` or more exactly when the target
 * is met; null with none due); `minimum` kept at the minimum (each counts 1), `skipped` and `held` left out of the rate,
 * `open` due and still recordable (in `due`), `short` more kept that would reach `target` (85, shown only on the
 * audit: D17). `status` provisional (read live), frozen (the copy as of `asOfDay` 04:00) or final (from the week's
 * judge day); `calibrating` the first two audited weeks (the target shown, not applied). `decaying` (P12; blueprint
 * 5.2c) is "Decaying this week": its count and its first DECAY_TOP lines (checkDecayingOf); null when not read.
 * `side` (P31; blueprint 2.5) is the week's side quests, offered and done, never in the rate: present only when the
 * week had one, so every other week reads exactly as before.
 */
export function checkWeekOf(a: WeekAudit | null) {
  if (!a) return null;
  return {
    weekKey: a.weekKey,
    label: auditWeekLabel(a.monday),
    rate: a.rate,
    kept: a.daily.kept,
    due: a.daily.due,
    minimum: a.daily.minimum,
    skipped: a.daily.skipped,
    held: a.daily.held,
    open: a.daily.open,
    short: a.short,
    target: a.target,
    status: a.status,
    calibrating: a.calibrating,
    asOfDay: a.asOfDay,
    decaying: checkDecayingOf(a.decaying),
    ...(a.side ? { side: { done: a.side.done, offered: a.side.offered } } : {}),
  };
}

/**
 * Next week's calibration (lib/week-calibration.ts; blueprint 5.2d, plan P32, decision D36), as the web's Next week card
 * states it: the week it is for, Today's three sizes and why (automatic), the capacity's reading when it changes nothing,
 * and each suggestion with its basis, its state (open, accepted or gone) and what stands. Read only: Accept and Keep
 * stay on the web. Null with no calibration in force (always while AUDIT_LAUNCH_DAY is off, and until two audits are
 * frozen); /check then leaves the key out, so the reply is as before. No rate and no target (D17: the audit's alone).
 */
export function checkCalibrationOf(v: NextWeekView | null) {
  if (!v) return null;
  return {
    weekKey: v.weekKey,
    label: v.label,
    sizes: { move: v.sizes.move, any: v.sizes.any, line: v.sizes.line, basis: v.sizes.basis },
    capacityNote: v.capacityNote,
    changes: v.items.map((i) => ({ id: i.id, kind: i.kind, title: i.title, basis: i.basis, state: i.state, line: i.line })),
  };
}

/**
 * The audit's "Decaying this week" for the phone (audit-decay.ts): `count` everything found decaying, `top` the
 * block's first DECAY_TOP lines in its order ({kind, title, detail}; the web's line links to its fix), `unread` the
 * sources that could not be read. Null when the block was not read.
 */
export function checkDecayingOf(d: AuditDecaying | null) {
  if (!d) return null;
  return { count: d.count, top: d.lines.slice(0, DECAY_TOP).map((l) => ({ kind: l.kind, title: l.title, detail: l.detail })), unread: d.unread };
}

/** Whether the personal board is clear after a write, read the way /check reads it. */
export function boardAllDoneOf(data: BoardData, nowMs: number): boolean {
  const board = buildBoard(data, [], nowMs);
  return checkTasksOf(board, data).tasksSummary.allDone;
}

/** The Field tree as the review hub reads it (queries.ts loadFieldTree): only what the app's reads need. */
export interface ReviewTreeIdea {
  id: string;
  level: number;
  questionType: QuestionType;
  question: string;
  atomicPrompt: string | null;
  /** Read here only to keep it out of the topic shown over the question. */
  answer?: string;
  dueDate: Date;
  /** Idea.ease, its own spacing (the fading read's curve); absent reads as the baseline. */
  ease?: number | null;
}
export interface ReviewTreeDomain {
  id: string;
  name: string;
  ideas: readonly ReviewTreeIdea[];
}
export interface ReviewTreeField {
  id: string;
  name: string;
  domains: readonly ReviewTreeDomain[];
}

/**
 * The review hub's figures (src/app/review/page.tsx): due is every idea isDue now (its totalDue), doneToday today's
 * reviews (the quest's done: distinct cards, recall-score.ts), target questTargetOf(dayOpenQty, reviews, due) (the quest's target), nextDueAt the
 * soonest idea not due yet (what an empty queue says to come back for).
 */
export function reviewHubOf(fields: readonly ReviewTreeField[], now: Date, day: Pick<ReviewDay, "reviews" | "dayOpenQty">): { due: number; doneToday: number; target: number; nextDueAt: string | null } {
  let due = 0;
  let next: Date | null = null;
  for (const f of fields)
    for (const d of f.domains)
      for (const i of d.ideas) {
        if (isDue(i.dueDate, now)) due += 1;
        else if (!next || i.dueDate.getTime() < next.getTime()) next = i.dueDate;
      }
  return { due, doneToday: day.reviews, target: questTargetOf(day.dayOpenQty, day.reviews, due), nextDueAt: next ? next.toISOString() : null };
}

/**
 * Review fatigue (blueprint 3.3b; P30, decision D26), `fatigued` on /check's `review` and on /review/queue: absent while
 * FATIGUE_LAUNCH_DAY is not in force (the read is undefined, nothing read), so both replies read exactly as before; null
 * with none in effect (or when the read failed); else `{until}`, when the FATIGUED row in effect lifts. It is applied
 * once a life day when the day's answers reach 200 (review-fatigue FATIGUE_ANSWERS): the combo ceiling × 0.5 for 18 h.
 */
export function fatiguedKeyOf(read: FatigueRead): { fatigued?: { until: string } | null } {
  if (read === undefined) return {};
  return { fatigued: read ? { until: read.until.toISOString() } : null };
}

/**
 * Condition decay (blueprint 3.1b; P28, decisions D24 and D24b), /check's `skills`: every attribute and live skill whose
 * condition is under CHECK_CONDITION_BELOW (0.9), the lowest first, each `{kind, name, condition, idleDays}`: kind
 * 'attribute' (named as on the Status card: Body, Knowledge, Craft, Duty, Care) or 'skill' (its own name), condition
 * 0.5..1 to 3 decimals, idleDays the idle life days behind it (rest, sick, vacation and rest-token days never count).
 * Empty while DECAY_LAUNCH_DAY is not in force (nothing is read), when the read failed, and with nothing under 0.9. A
 * condition never moves a level, XP or hours: it is a reading the phone shows ("Body 82% · 12 days idle").
 */
export function checkSkillsOf(items: readonly ConditionItem[] | null) {
  return checkConditionsOf(items);
}

/**
 * The ideas past their grace (blueprint 3.1a, decision D23), as the bell's "12 ideas fading" line counts them: each
 * idea's forgetting.ts status (ideaStatusOf, at the GRACE_EXTENSION days in force) fading or forgetting. Nothing
 * fades within 3 days of falling due (xp.ts GRACE_FLOOR_DAYS, the 72 h floor). `ideas` counts both, `forgetting`
 * those already losing levels, `domains` the Domains they sit in, most first (then by name), each with its count.
 * None past grace: 0, 0 and [].
 */
export function checkFadingOf(fields: readonly ReviewTreeField[], now: Date, graceExtraDays: number) {
  let ideas = 0;
  let forgetting = 0;
  const domains: { id: string; name: string; ideas: number }[] = [];
  for (const f of fields)
    for (const d of f.domains) {
      let n = 0;
      for (const i of d.ideas) {
        const status = ideaStatusOf(i, now, graceExtraDays);
        if (status !== "fading" && status !== "forgetting") continue;
        n += 1;
        if (status === "forgetting") forgetting += 1;
      }
      if (n > 0) domains.push({ id: d.id, name: d.name, ideas: n });
      ideas += n;
    }
  domains.sort((a, b) => b.ideas - a.ideas || a.name.localeCompare(b.name));
  return { ideas, forgetting, domains };
}

/** A scheduled task across the work tabs, with its tab's name (scheduled-tasks-server loadDueWorkTasks). */
export type DueWorkTask = ScheduledView & { boardName: string };

/** The work list's length, at most. */
export const WORK_MAX = 30;

/**
 * The open scheduled tasks overdue or due today, in the Agenda's own sections and order (scheduled-tasks agendaOf:
 * Overdue, then Today, soonest first, an all-day task before the timed ones of its day), at most WORK_MAX.
 */
export function workItemsOf(rows: readonly DueWorkTask[], now: Date) {
  const agenda = agendaOf(rows, now);
  const item = (r: DueWorkTask, overdue: boolean) => ({
    id: r.id,
    boardId: r.boardId,
    boardName: r.boardName,
    title: r.title,
    dueAt: r.dueAt,
    allDay: r.allDay,
    channel: r.channel,
    overdue,
    collection: r.collection?.name ?? null,
    customer: r.customer ? { id: r.customer.id, name: r.customer.name, number: r.customer.number, phone: r.customer.phone } : null,
  });
  return [...agenda.overdue.map((r) => item(r, true)), ...agenda.today.map((r) => item(r, false))].slice(0, WORK_MAX);
}

/** The character level as the shell shows it (shell-data loadShellData), or null when it isn't known. */
export function levelOf(shell: { character: { level: number | null; progress: number | null; title: string | null } } | null): { level: number; title: string; progress: number } | null {
  const c = shell?.character;
  if (!c || c.level == null) return null;
  return { level: c.level, title: c.title ?? "", progress: c.progress ?? 0 };
}

/**
 * The daily streak (streak.ts getDailyStreak): its run, whether today already counts, and the one Rest Token bank
 * (blueprint P21; decision D19: the momentum freezes). `restTokens` is the bank, null while it is not live; `freezes`
 * is the same number (0 then), so an app built before P21 reads the bank too (it read M2's balance, always 0).
 * Blueprint P29 (D25): `multiplier`, the streak multiplier (Board.streak: the judged Full days in a row and m(d)), only
 * while it is in force; absent otherwise, so the object is exactly as before while STREAK_LAUNCH_DAY is off.
 */
export function streakOf(
  s: { current: number; last7Days: readonly boolean[]; bankedFreezes: number; restTokens?: number | null } | null,
  mult?: StreakView | null
): { days: number; keptToday: boolean; freezes: number; restTokens: number | null; multiplier?: MobileStreakMultiplier } | null {
  if (!s) return null;
  const restTokens = s.restTokens ?? null;
  const base = { days: s.current, keptToday: s.last7Days[s.last7Days.length - 1] === true, freezes: restTokens ?? s.bankedFreezes, restTokens };
  return mult ? { ...base, multiplier: streakMultiplierOf(mult) } : base;
}

/**
 * /check's `streak.multiplier` (blueprint P29; D25): `value` is m(d) to two places (what the tick line prints), `fullDays`
 * the judged Full days in a row (d; `floor` true when the run reached the read's window, so it is at least that), and
 * `line` Today's chip in its words ('Streak ×1.16 · day 3').
 */
export interface MobileStreakMultiplier {
  value: number;
  fullDays: number;
  floor: boolean;
  line: string;
}

export function streakMultiplierOf(v: StreakView): MobileStreakMultiplier {
  return { value: Number(streakMultText(v.mult).slice(1)), fullDays: v.days, floor: v.floor, line: v.text };
}

/**
 * /check's `credits` (blueprint P16; D27 to D29): the wallet's balance and what today earned, whole credits. Null
 * while credits are off (CREDITS_LAUNCH_DAY, null until the user's go: the wallet is hidden) and when it couldn't be
 * read.
 */
export function checkCreditsOf(w: CreditsWallet | null): { balance: number; today: number } | null {
  if (!w || !w.live) return null;
  return { balance: w.balance, today: w.today };
}

/**
 * A write's `credits` (a tick, an answer, a log): the wallet after it, read fresh once the write committed (`balance`
 * and `today`, as /check's: what the phone's chip shows, set from them, never by adding deltas), and `delta`, what was
 * earned across it: the wallet's earned after the write less its earned before it (an answer that completes the review
 * quest is +10, a tick that finishes nothing 0; a purchase or its undo never counts in it). The two reads are either
 * side of the write, not inside its lock, so another write that lands between them (a second tick from the phone, a
 * tick on the web) counts in `delta` too: it is the change across this write, never a receipt of it, and the app names
 * it on the write's own line only when no other write of its own overlapped. Null while credits are off, or when either
 * read failed: never a guessed figure.
 */
export function writeCreditsOf(before: CreditsWallet | null, after: CreditsWallet | null): { delta: number; balance: number; today: number } | null {
  if (!before || !after || !before.live || !after.live) return null;
  return { delta: after.earned - before.earned, balance: after.balance, today: after.today };
}

// ── Duty: the owed cards and POST /tasks/makeup (blueprint P22; decision D18) ─

/**
 * One open debt as the phone shows it (blueprint 2.3 and 3.2b, P22; decision D18): the web's MakeUpCard in its words
 * (board-ui makeUpViewOf: `when`, its one line `text`, the window line `window`), from the board's own owed card
 * (duty-plan owedCardOf, re-priced against today's ledger by buildBoard). `debt` is what is owed, life XP and positive
 * (the card prints '−4.2 owed'); a miss owes min(20, B × E), at most 3 open per task and 100 in all. `makeUpXp` is what a
 * make-up pays now: always at `rate` (life-grade TIMING_FACTOR.MAKE_UP, ×0.85) with C 1.00, and it repays the whole
 * debt; within the two days (`restoresToday`, through `restoreBy`) it also counts the day as kept and brings back the
 * streak (`restoresStreak`, in the rule's own unit). `canAcceptLoss`: Accept the loss is offered (Settings › Days on the
 * web, and the debt 14 days old). `proof`: once proof of work is in force, what its make-up brings (the minute chips,
 * a reading must's page chips and day target), as its tick does; null while it is one tap.
 */
export interface MobileOwed {
  instanceId: string;
  templateId: string;
  title: string;
  archived: boolean;
  day: DayKey;
  dayLabel: string;
  debt: number;
  restoreBy: DayKey;
  restoresToday: boolean;
  restoresStreak: number | null;
  rate: number;
  makeUpXp: number;
  minimum: { label: string; xp: number } | null;
  studyLinked: boolean;
  canAcceptLoss: boolean;
  proof: { minutes: number[] | null; pages: { target: number | null; chips: number[] } | null } | null;
  when: string;
  text: string;
  window: string;
}

/** A make-up's rate: the timing factor every make-up pays at (T 0.85), within its two days or after them. */
export const MAKEUP_RATE = TIMING_FACTOR.MAKE_UP;

/**
 * /check's `owed` (P22): every open debt on the board (Board.owed, oldest first: the web's OwedSummary order), each in
 * its MakeUpCard's words. Empty with none. Debts show whenever they exist (M2 decision 2), Duty live or not; the phone
 * offers their actions only while `dutyOn`.
 */
export function checkOwedOf(board: Pick<Board, "owed" | "today">): MobileOwed[] {
  return board.owed.map((card: OwedCard): MobileOwed => {
    const v = makeUpViewOf(card, board.today);
    return {
      instanceId: card.instanceId,
      templateId: card.templateId,
      title: card.title,
      archived: card.archived,
      day: card.day,
      dayLabel: dayLabelOf(card.day),
      debt: round1(card.debtXp),
      restoreBy: card.restoreBy,
      restoresToday: card.restoresToday,
      restoresStreak: card.restoresStreak,
      rate: MAKEUP_RATE,
      makeUpXp: round1(card.makeUpXp),
      minimum: v.minimum ? { label: v.minimum.label, xp: round1(v.minimum.price) } : null,
      studyLinked: card.studyLinked,
      canAcceptLoss: card.canWriteOff,
      proof: card.proof
        ? { minutes: card.proof.minutes ? [...card.proof.minutes] : null, pages: card.proof.pages ? { target: card.proof.pages.target, chips: [...card.proof.pages.chips] } : null }
        : null,
      when: v.when,
      text: v.text,
      window: v.window,
    };
  });
}

/** POST /tasks/makeup's fields besides clientId (required). */
export const MAKEUP_KEYS = ["instanceId", "action", "minutes", "sessionId", "proof"] as const;

/** `makeup` in full (×0.85), its `minimum` version, `accept` the loss, or `undo` a make-up (P22 review: its ten minutes, as the web card's Undo). */
export type MakeUpAction = "makeup" | "minimum" | "accept" | "undo";
export const MAKEUP_ACTIONS: readonly MakeUpAction[] = ["makeup", "minimum", "accept", "undo"];

export const MAKEUP_NEEDS_CLIENT_ID = "clientId is required for a make-up: send the same one on every retry.";
export const MAKEUP_PROOF_FULL_ONLY = "minutes, sessionId and proof go with a full make-up only (action 'makeup').";

/** Why the phone's make-up is refused while Duty is not live (DUTY_LAUNCH_DAY): the web's own launch line, and where else. */
export function makeUpDutyOffLine(launchDay: DayKey | null): string {
  return `${launchRefusal(launchDay)} Until then, make it up on the web app.`;
}

export interface MakeUpRequest {
  instanceId: string;
  action: MakeUpAction;
  minutes?: number;
  sessionId?: string;
  proof?: TickProofInput;
  clientId: string;
}

/**
 * POST /tasks/makeup's body: the debt (`instanceId`, an open debt's instance), the `action` (`makeup` when left out),
 * and for a full make-up only its proof, as a tick's (`minutes` 1 to 480, a timer it names, a reading must's pages).
 * The clientId is required: it keys the replay, so a retry lands once (the cores' own repeat answers hold across
 * instances).
 */
export function makeUpRequestOf(body: Record<string, unknown>): MakeUpRequest {
  const instanceId = idOf(body.instanceId, "instanceId");
  const raw = absent(body.action) ? "makeup" : body.action;
  if (typeof raw !== "string" || !(MAKEUP_ACTIONS as readonly string[]).includes(raw)) bad("action must be 'makeup', 'minimum', 'accept' or 'undo'.");
  const action = raw as MakeUpAction;
  const minutes = tickMinutesOf(body.minutes);
  const sessionId = optionalIdOf(body.sessionId, "sessionId");
  const proof = tickProofInputOf(body.proof);
  if (action !== "makeup" && (minutes !== undefined || sessionId !== undefined || proof !== undefined)) bad(MAKEUP_PROOF_FULL_ONLY);
  const clientId = clientIdOf(body.clientId);
  if (!clientId) bad(MAKEUP_NEEDS_CLIENT_ID);
  return {
    instanceId,
    action,
    ...(minutes !== undefined ? { minutes } : {}),
    ...(sessionId !== undefined ? { sessionId } : {}),
    ...(proof !== undefined ? { proof } : {}),
    clientId,
  };
}

/** A repeat of a make-up already recorded (a double tap, a second device, another instance): nothing is paid twice. */
export const MAKEUP_REPEAT_LINE = "Already made up. Nothing is paid twice.";

/** An undone make-up's line (P22 review): the web's own (TodayBoard undoOwed), the debt open again. */
export const MAKEUP_UNDONE_LINE = "Make-up undone. It is owed again; nothing else changed.";

/** A make-up's line: the web card's resolved words (board-ui madeUpLineOf), and what is still owed, never a reproach. */
export function makeUpLineOf(v: Pick<MakeUpResult, "xp" | "debtXp" | "restored" | "status" | "owedLeft" | "clearedLast" | "duplicate">): string {
  if (v.duplicate) return MAKEUP_REPEAT_LINE;
  const left = v.clearedLast ? "Nothing is owed." : `${v.owedLeft} still owed.`;
  return `${madeUpLineOf(v)} ${left}`;
}

/** Accept the loss's line: the web's own (TodayBoard acceptLossOwed): the miss stays on the ledger, nothing more is owed. */
export function acceptLossLineOf(debtXp: number): string {
  return `Its −${fmtXp(debtXp)} stays in Duty XP; nothing more is owed.`;
}

/** A make-up's or a minimum's reply fields from its result (the action's own figures; `xp` the TASK row's, one decimal). */
export function makeUpReplyOf(action: Exclude<MakeUpAction, "accept">, v: MakeUpResult) {
  return {
    instanceId: v.instanceId,
    action,
    status: v.status,
    restored: v.restored,
    xp: round1(v.xp),
    debt: round1(v.debtXp),
    owedLeft: v.owedLeft,
    clearedLast: v.clearedLast,
    undoUntil: v.undoUntil,
    duplicate: !!v.duplicate,
    line: makeUpLineOf(v),
  };
}

/**
 * An undo's reply fields (P22 review): the debt open again (MISSED, its debt back), the make-up's XP taken back (`xp`,
 * ≤ 0), no undo of an undo; `owedLeft` from the board read after it (null when it failed).
 */
export function undoMakeUpReplyOf(v: { instanceId: string; debtXp: number; xp: number }, owed: readonly MobileOwed[] | null) {
  return {
    instanceId: v.instanceId,
    action: "undo" as const,
    status: "MISSED" as const,
    restored: false,
    xp: round1(v.xp),
    debt: round1(v.debtXp),
    owedLeft: owed ? owed.length : null,
    clearedLast: false,
    undoUntil: null,
    duplicate: false,
    line: MAKEUP_UNDONE_LINE,
  };
}

/** Accept the loss's reply fields: written off (WRITTEN_OFF), nothing paid or restored, no undo; `owedLeft` from the board read after it (null when it failed). */
export function acceptLossReplyOf(v: { instanceId: string; debtXp: number }, owed: readonly MobileOwed[] | null) {
  return {
    instanceId: v.instanceId,
    action: "accept" as const,
    status: "WRITTEN_OFF" as const,
    restored: false,
    xp: 0,
    debt: round1(v.debtXp),
    owedLeft: owed ? owed.length : null,
    clearedLast: owed ? owed.length === 0 : null,
    undoUntil: null,
    duplicate: false,
    line: acceptLossLineOf(v.debtXp),
  };
}

// ── GET /quests ─────────────────────────────────────────────────────────────

/**
 * The main quest as the phone shows it (blueprint 2.1 and 2.2; decisions D11 and D12), from lib/main-quest's model, the
 * one Today's Main quest card reads: its words, its milestone and one line, and `startOnWeb` (Start lives on the web
 * and is offered only while ROADMAP_GOALS_LIVE is on, so it is false while the switch is off). Read only: the app has
 * no Start and no plan edit. The milestone's title keeps its provenance (contracts §22.11): `titleNote` is Gemini's
 * words for a Gemini title ("Gemini suggestion · not checked"; null for the user's or the app's) and `titleStruck` its
 * NUMBER spans, struck through as the web strikes them, never rewritten. Ruling N28: `study` is the planned TOPICS
 * layer's one action while it is locked or Start is off (Today's card carries the same): the topic, its cards at level 6
 * of the floor ("n of 8"), its cards due, the web's line ("Study <topic> · 3 of 8 · 4 due", or "Add an idea to <topic>"
 * with none due) and the web link it goes to (the Domain's review run, or the add flow placed in its Domain); on a locked
 * layer (ruling N27 as the review round reads it) the lock's first unmet parent, the hero's own "Add n cards to <parent>"
 * to the add flow placed in that Domain; null otherwise.
 */
export function questsMainOf(q: MainQuest) {
  const m = q.milestone;
  const study = q.study && q.state === "PLANNED" ? questsStudyOf(q.study) : null;
  return {
    state: q.state,
    title: q.title,
    line: q.line,
    milestone: m
      ? { ord: m.ord, of: m.of, title: m.title, titleNote: geminiWordsOf(m.titleClass), titleStruck: m.titleStruck, status: m.status, percent: m.percent, dueDay: m.dueDay }
      : null,
    startOnWeb: q.startable,
    suggest: q.suggest,
    study,
  };
}

/** Ruling N28: the study as the phone shows it: the web card's words and link (studyMainQuestActionOf), beside its counts. */
export function questsStudyOf(s: MainQuestStudy) {
  const a = studyMainQuestActionOf(s);
  return { name: s.name, domainId: s.domainId, cards: s.cards, floor: s.floor, due: s.due, layer: s.layer, geminiNamed: s.geminiNamed, line: a.label, webHref: a.href };
}

/**
 * This week's sprint, when the main quest's started milestone has one: its count, when the numbers are from (`live`
 * while the week runs, `provisional` on its Sunday: "provisional · final Wed 04:00"; never a verdict, D12) and its rows,
 * each with its count line and, for a practice or a step, the Today task a tick goes to (POST /tasks/complete).
 */
export function questsSprintOf(q: MainQuest) {
  const s = q.sprint;
  if (!s) return null;
  return {
    label: SPRINT,
    milestoneOrd: s.milestoneOrd,
    weekStart: s.weekStart,
    weekEnd: s.weekEnd,
    state: s.state,
    done: s.done,
    total: s.total,
    status: s.share.status,
    line: s.share.line,
    rows: s.rows.map((r) => ({ kind: r.kind, label: r.label, countLine: r.countLine, count: r.count, progress: r.progress, unit: r.unit, done: r.done, templateId: r.templateId })),
  };
}

/**
 * Today's three (momentum's daily set, the web's MomentumCard pips), read only: each quest's slot, its words, whether
 * it is done (derived from the day's own rows, so an undone tick reopens it) and, for a task quest, the template a tick
 * goes to (POST /tasks/complete). Null before momentum's launch or when it couldn't be read.
 */
export function questsThreeOf(m: MomentumView | null) {
  if (!m || !m.live) return null;
  return {
    done: m.done,
    total: m.quests.length,
    frozen: m.frozen,
    chest: m.chest.state,
    quests: m.quests.map((v) => ({ slot: v.slot, title: v.quest.title, done: v.done, templateId: v.quest.kind === "TEMPLATE" ? v.quest.templateId : null })),
  };
}

// ── GET /status ─────────────────────────────────────────────────────────────

/** A meter's share to 3 decimals: the phone draws it, never sums it. */
const share3 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;

/**
 * The five attributes as the phone shows them (blueprint 1.1; P1, decisions D1 and D2), from status-panel.ts
 * statusPanelOf, the model the /you Status card draws, so the phone and the browser say the same levels: each row's
 * key, the blueprint's word (`attribute`) and the track's own name (`name`: Body, Knowledge, Craft, Duty, Care), its
 * level, its meter now and banked last week (0..1, 3 decimals), its depth cap and kept streak (null for Intellect),
 * whether XP waits at the cap, its last ≤ 8 judged weeks (oldest first; none for Intellect), its line, and what fills
 * its meter (`xp` life XP, `pts` review points). Intellect stands alone until life counts. P5: `skills`, how many live
 * skills the attribute has (the card's "2 skills"; 0 with none, or when the skills couldn't be read).
 */
export function statusAttributesOf(panel: StatusPanel) {
  return panel.rows.map((r) => ({
    key: r.key,
    attribute: r.attribute,
    name: r.name,
    level: r.level,
    progress: share3(r.progress),
    banked: share3(r.banked),
    cap: r.cap,
    atCap: r.atCap,
    keptStreak: r.keptStreak,
    weeks: r.weeks,
    line: r.line,
    unit: r.unit,
    skills: r.skills,
  }));
}

/**
 * Capital, a reading only (D1): AUD won this month (whole cents, and the web's own "$12,400"), the deals won, its line
 * and the months before, then the whole window newest first. No level and no XP. Null when no deal was won in the
 * window (the web shows no Capital row then) or when the deals couldn't be read.
 */
export function statusCapitalOf(c: CapitalPanel | null) {
  if (!c) return null;
  const month = (m: CapitalReading) => ({ month: m.month, label: m.label, wonCents: m.wonCents, won: m.won, deals: m.deals });
  return { ...month(c), line: c.line, history: c.history, months: c.months.map(month) };
}

/**
 * The avatar targets as the phone shows them (blueprint 1.2; P4, decisions D3 and D4), avatar.ts's own views, in the
 * card's order: each its `attribute` (the five, or CAPITAL), label, metric, unit and direction, the baseline and its
 * day, the target and its day, the value now and its day, where the value comes from (`COMPUTED` measured by the app,
 * `SELF` logged by the user, `WEIGHT` Train's trend), the share of the way (0..1, 3 decimals), the pace and the web's
 * own line. Null when the targets couldn't be read (the app shows none, never a stale "0%"). A target pays nothing.
 */
export function statusTargetsOf(targets: readonly AvatarTargetView[] | null) {
  if (!targets) return null;
  return targets.map((t) => ({
    id: t.id,
    attribute: t.attribute,
    label: t.label,
    metric: t.metric,
    unit: t.unit,
    direction: t.direction,
    baseline: t.baseline,
    baselineDay: t.baselineDay,
    target: t.target,
    targetDay: t.targetDay,
    current: t.current,
    currentDay: t.currentDay,
    source: t.source,
    share: t.share == null ? null : share3(t.share),
    pace: t.pace,
    line: t.line,
  }));
}

/**
 * The skills as the phone shows them (blueprint 1.5; P5, decisions D7, D8 and D9), competency.ts's own views, by hours
 * (most first): each its id, name, attribute (one of the five) and kind (`PRACTICE`, or `EXERCISE`: walks count too),
 * an Intellect skill's Field, its hours (2 decimals) and tier (1–4) with the tier's bounds in hours, the share through
 * the tier (0..1, 3 decimals) and the hours to the next (null in Tier 4), the web's own hours line ("≈ 42 h (task
 * estimates, not timed)") and tier line, and what feeds it (ticks, the ones counted at the task's estimate, walks,
 * templates). Null when the skills couldn't be read (the app shows none); an empty list with none. A skill pays nothing.
 */
export function statusSkillsOf(skills: readonly SkillView[] | null) {
  if (!skills) return null;
  return skills.map((s) => ({
    id: s.id,
    name: s.name,
    attribute: s.attribute,
    kind: s.kind,
    fieldName: s.fieldName,
    hours: s.hours,
    tier: s.tier,
    tierFrom: s.tierFrom,
    tierTo: s.tierTo,
    progress: share3(s.progress),
    toNext: s.toNext,
    line: s.line,
    tierLine: s.tierLine,
    ticks: s.ticks,
    estimated: s.estimated,
    walks: s.walks,
    templates: s.templates,
  }));
}

// ── GET /mall, POST /mall/rewards ───────────────────────────────────────────

/**
 * A reward as the phone shows it (blueprint 4.3; P18, decision D30), mall.ts's own view: its id, title, category (key
 * and label), price (whole credits) and the web's "120 cr", the hint ("≈ 2 good days", or "calibrating"), its note,
 * and its cooldown (days, and the web's "at most once every 7 days"; null with none). A reward pays nothing. P19:
 * `buy`, whether it can be bought now (`can`) or the line saying why not (`why`), as the page's Buy reads it
 * (mall.ts buyStateOf; the server checks it all again at the buy). An archived reward, or one read without its state,
 * can't be bought.
 */
export function mallRewardOf(r: RewardView, buy?: BuyState | null) {
  return {
    id: r.id,
    title: r.title,
    category: r.category,
    categoryLabel: r.categoryLabel,
    price: r.price,
    priceLine: r.priceLine,
    hint: r.hint,
    note: r.note,
    cooldownDays: r.cooldownDays,
    cooldownLine: r.cooldownLine,
    buy: buy ? { can: buy.can, why: buy.why } : { can: false, why: r.archivedAt != null ? REWARD_GONE : null },
  };
}

/**
 * A purchase as the phone lists it (blueprint 4.4; P19, decision D31), mall.ts's own view: its id (what POST
 * /mall/undo names), the reward's id and title as bought, its price (whole credits, the receipt's) and "120 cr", its
 * life day, the instant and Sydney's "21:05", whether it was undone, and until when it can be undone (an ISO instant,
 * ten minutes after the buy; null once undone or past it), with the web's line.
 */
export function mallPurchaseOf(p: PurchaseView) {
  return {
    id: p.id,
    rewardId: p.rewardId,
    title: p.title,
    price: p.price,
    priceLine: p.priceLine,
    day: p.day,
    occurredAt: p.occurredAt,
    at: p.at,
    refunded: p.refunded,
    undoUntil: p.undoUntilMs == null ? null : new Date(p.undoUntilMs).toISOString(),
    line: p.line,
  };
}

/**
 * GET /mall's data (You › Mall's own read, mall-server loadMall): the credits (as /check's: null while credits are off
 * or unread) and the header's line, the good day the hints divide by (null while they calibrate) and its line, the
 * categories in the page's order, the live rewards (by category, each in the user's order, each with its Buy state:
 * P19), the archived ones (newest first, with their archivedAt), the latest purchases (P19: newest first, each with its
 * undo window), the limits the Add form keeps (and the undo's minutes), the honour notes, and whether writes are on and
 * the table is there. Only what the user lists is here: no starter reward is ever sent.
 */
export function mallOf(view: MallView) {
  const w = mallWalletLines(view.wallet);
  return {
    credits: checkCreditsOf(view.wallet),
    creditsLine: w.line,
    goodDay: view.goodDay.calibrating ? null : { credits: view.goodDay.credits, days: view.goodDay.days, earningDays: view.goodDay.earningDays },
    hintLine: view.wallet ? goodDayLine(view.goodDay, view.wallet.live) : null,
    categories: MALL_CATEGORIES.map((key) => ({ key, label: MALL_CATEGORY_LABEL[key], examples: MALL_CATEGORY_EXAMPLES[key] })),
    rewards: view.groups.flatMap((g) => g.rewards.map((r) => mallRewardOf(r, view.buy[r.id] ?? null))),
    archived: view.archived.map((r) => ({ ...mallRewardOf(r), archivedAt: r.archivedAt })),
    purchases: view.purchases.map(mallPurchaseOf),
    limits: { titleMax: REWARD_TITLE_MAX, noteMax: REWARD_NOTE_MAX, priceMin: PRICE_MIN, priceMax: PRICE_MAX, cooldownMin: COOLDOWN_MIN, cooldownMax: COOLDOWN_MAX, rewardsMax: REWARDS_MAX, undoMinutes: MALL_UNDO_MINUTES },
    notes: { honour: MALL_HONOUR, free: MALL_FREE, onlyYours: MALL_ONLY_YOURS, buying: MALL_BUYING },
    writesOn: view.writesOn,
    ready: view.ready,
  };
}

/** POST /mall/rewards' fields (and clientId). */
export const MALL_REWARD_KEYS = ["title", "category", "price", "note", "cooldownDays"] as const;

/**
 * POST /mall/rewards' body as the Add form's fields: a title (at most REWARD_TITLE_MAX characters), a category key, a
 * whole price, an optional note (at most REWARD_NOTE_MAX) and an optional whole cooldown. A mistyped field is `bad`;
 * the rules (the price's range, #play, sleep and rest days, one live reward a title) are the core's, refused as
 * `conflict` with its own line.
 */
export function mallRewardRequestOf(body: Record<string, unknown>): RewardInput {
  const title = textOf(body.title, "title", REWARD_TITLE_MAX);
  if (!isMallCategory(body.category)) bad(`category must be one of ${MALL_CATEGORIES.join(", ")}.`);
  const price = body.price;
  if (typeof price !== "number" || !Number.isInteger(price)) bad("price must be a whole number of credits.");
  const note = body.note;
  if (!absent(note) && (typeof note !== "string" || note.length > REWARD_NOTE_MAX)) bad(`note must be text of at most ${REWARD_NOTE_MAX} characters.`);
  const cooldown = body.cooldownDays;
  if (!absent(cooldown) && (typeof cooldown !== "number" || !Number.isInteger(cooldown))) bad("cooldownDays must be a whole number of days.");
  return { title, category: body.category as string, price: price as number, note: absent(note) ? null : (note as string), cooldownDays: absent(cooldown) ? null : (cooldown as number) };
}

/** POST /mall/buy's fields (and clientId, which a purchase requires). */
export const MALL_BUY_KEYS = ["rewardId"] as const;
/** POST /mall/undo's fields (and clientId). */
export const MALL_UNDO_KEYS = ["purchaseId"] as const;

export const BUY_NEEDS_CLIENT_ID = "clientId is required for a purchase: send the same one on every retry.";

/**
 * POST /mall/buy's body (blueprint P19): the reward's id and the purchase's clientId (a UUID). The clientId is required
 * here, not optional as on other writes: it is the purchase's row key ('buy:<clientId>'), so a resend lands once on any
 * server instance.
 */
export function mallBuyRequestOf(body: Record<string, unknown>): { rewardId: string; clientId: string } {
  const rewardId = idOf(body.rewardId, "rewardId");
  const clientId = clientIdOf(body.clientId);
  if (!clientId) bad(BUY_NEEDS_CLIENT_ID);
  return { rewardId, clientId: clientId as string };
}

/** POST /mall/undo's body: the purchase's id (GET /mall's `purchases[].id`, or the buy's `purchase.id`). */
export function mallUndoRequestOf(body: Record<string, unknown>): { purchaseId: string } {
  return { purchaseId: idOf(body.purchaseId, "purchaseId") };
}

/** A purchase's line on the phone: "Takeaway night bought for 120 cr · 1,120 cr left.", or a repeat's. */
export function mallBuyLineOf(v: { purchase: Pick<PurchaseView, "title" | "price">; balance: number; duplicate: boolean }): string {
  return v.duplicate ? `${v.purchase.title} was already bought. Nothing is spent twice.` : boughtLine(v.purchase.title, v.purchase.price, v.balance);
}

/** An undo's line: "Takeaway night undone: 120 cr back.", or a repeat's. */
export function mallUndoLineOf(v: { title: string; price: number; duplicate: boolean }): string {
  return v.duplicate ? `${v.title} was already undone.` : undoneLine(v.title, v.price);
}

// ── POST /exercise (Health Connect: walks, hikes, workouts and weight; P27, D21) ─

/** POST /exercise's fields (and clientId). */
export const EXERCISE_KEYS = ["since", "walks", "weights"] as const;
const HC_WALK_KEYS = ["externalId", "kind", "start", "end", "distanceKm", "climbM", "origin"] as const;
/** D21: a session of another kind in `walks`: no climb (a run's incline is never guessed from one), a variant and a sport's name. */
const HC_SESSION_KEYS = ["externalId", "kind", "start", "end", "distanceKm", "origin", "variant", "label"] as const;
/** A kind as the phone writes one (upper case, as exercise.ts EXERCISE_KINDS are); a variant as ExerciseSession_variant_check takes it. */
const HC_KIND_SHAPE = /^[A-Z][A-Z_]{0,23}$/;
const HC_WEIGHT_KEYS = ["externalId", "at", "kg"] as const;

/** An ISO instant ('2026-10-21T07:30:00Z' or with an offset), or BadInput. */
function instantOf(v: unknown, field: string): Date {
  if (typeof v !== "string" || v.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) bad(`${field} must be an ISO instant.`);
  const at = new Date(v as string);
  if (!Number.isFinite(at.getTime())) bad(`${field} must be an ISO instant.`);
  return at;
}

function numberOf(v: unknown, field: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) bad(`${field} must be a number of 0 or more.`);
  return v as number;
}

function listOf(v: unknown, field: string, max: number): Record<string, unknown>[] {
  if (absent(v)) return [];
  if (!Array.isArray(v)) bad(`${field} must be a list.`);
  const list = v as unknown[];
  if (list.length > max) bad(`${field} takes at most ${max} at a time.`);
  return list.map((x, i) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) bad(`${field}[${i}] must be an object.`);
    return x as Record<string, unknown>;
  });
}

function externalIdOf(v: unknown, field: string): string {
  if (typeof v !== "string" || !HC_EXTERNAL_ID_RE.test(v)) bad(`${field} must be a Health Connect record id.`);
  return v as string;
}

/**
 * D21: a session of a record kind in `walks` (a run, a ride, a swim, a row, an elliptical, HIIT or circuit session, a
 * game, yoga, mobility or a lift): its instants as a walk's, its distance only when sent (a kind with none needs
 * none), its variant in the shape ExerciseSession_variant_check takes, a sport's name of 1 to 40 characters. Whether
 * the variant is the kind's own, and every range, is the core's (cleanSessionInput): a value it refuses skips the item.
 */
function hcSessionOf(o: Record<string, unknown>, f: string, latest: number): HcSession {
  onlyKeys(o, HC_SESSION_KEYS);
  const start = instantOf(o.start, `${f}.start`);
  const end = instantOf(o.end, `${f}.end`);
  if (end.getTime() <= start.getTime()) bad(`${f}.end must be after its start.`);
  if (start.getTime() > latest) bad(`${f}.start is in the future.`);
  const origin = o.origin;
  if (!absent(origin) && (typeof origin !== "string" || !HC_ORIGIN_RE.test(origin))) bad(`${f}.origin must be an app's package name.`);
  const variant = o.variant;
  if (!absent(variant) && (typeof variant !== "string" || !HC_KIND_SHAPE.test(variant))) bad(`${f}.variant must be a variant's key, such as 'TREADMILL'.`);
  const label = o.label;
  if (!absent(label) && (typeof label !== "string" || label.trim() === "" || [...label].length > 40)) bad(`${f}.label must be a name of 1 to 40 characters.`);
  return {
    externalId: externalIdOf(o.externalId, `${f}.externalId`),
    kind: o.kind as HcSession["kind"],
    variant: absent(variant) ? null : (variant as string),
    label: absent(label) ? null : (label as string),
    start,
    end,
    distanceKm: absent(o.distanceKm) ? null : numberOf(o.distanceKm, `${f}.distanceKm`),
    origin: absent(origin) ? null : (origin as string),
  };
}

/**
 * POST /exercise's body (blueprint P27, D22; D21): `since`, when the sync was switched on (a walk that started before
 * it is the backfill, a record only); up to HC_WALKS_MAX exercise sessions in `walks` (walking and hiking ones, and,
 * from the phone's 2.21, every record kind: hcSessionOf) and HC_WEIGHTS_MAX weigh-ins, each with its Health Connect
 * record id. The shape is checked here (a wrong one is 400); a kind in the shape of one that this server doesn't read
 * is skipped and counted (`unread`), never guessed; a value a core refuses (a walk with no distance, a weight out of
 * range) skips that item with the core's own line, and the rest lands.
 */
export function exerciseRequestOf(body: Record<string, unknown>, now: Date): HcBatch {
  const since = instantOf(body.since, "since");
  const latest = now.getTime() + HC_FUTURE_SLACK_MS;
  const sessions: HcSession[] = [];
  const unread: HcUnread[] = [];
  const walks: HcWalk[] = listOf(body.walks, "walks", HC_WALKS_MAX).flatMap((o, i): HcWalk[] => {
    const f = `walks[${i}]`;
    if (isHcRecordKind(o.kind)) {
      sessions.push(hcSessionOf(o, f, latest));
      return [];
    }
    if (typeof o.kind === "string" && !isHcWalkKind(o.kind) && HC_KIND_SHAPE.test(o.kind)) {
      onlyKeys(o, [...HC_SESSION_KEYS, "climbM"]);
      unread.push({ externalId: externalIdOf(o.externalId, `${f}.externalId`), kind: o.kind });
      return [];
    }
    onlyKeys(o, HC_WALK_KEYS);
    const kind = o.kind;
    if (typeof kind !== "string" || !(HC_WALK_KINDS as readonly string[]).includes(kind)) bad(`${f}.kind must be a kind of exercise in capitals, such as 'WALK' or 'RUN'.`);
    const start = instantOf(o.start, `${f}.start`);
    const end = instantOf(o.end, `${f}.end`);
    if (end.getTime() <= start.getTime()) bad(`${f}.end must be after its start.`);
    if (start.getTime() > latest) bad(`${f}.start is in the future.`);
    const origin = o.origin;
    if (!absent(origin) && (typeof origin !== "string" || !HC_ORIGIN_RE.test(origin))) bad(`${f}.origin must be an app's package name.`);
    return [
      {
        externalId: externalIdOf(o.externalId, `${f}.externalId`),
        kind: kind as HcWalkKind,
        start,
        end,
        distanceKm: numberOf(o.distanceKm, `${f}.distanceKm`),
        climbM: absent(o.climbM) ? null : numberOf(o.climbM, `${f}.climbM`),
        origin: absent(origin) ? null : (origin as string),
      },
    ];
  });
  const weights: HcWeight[] = listOf(body.weights, "weights", HC_WEIGHTS_MAX).map((o, i) => {
    onlyKeys(o, HC_WEIGHT_KEYS);
    const f = `weights[${i}]`;
    const at = instantOf(o.at, `${f}.at`);
    if (at.getTime() > latest) bad(`${f}.at is in the future.`);
    return { externalId: externalIdOf(o.externalId, `${f}.externalId`), at, kg: numberOf(o.kg, `${f}.kg`) };
  });
  return { since, walks, sessions, unread, weights };
}

/** The reply's counts, as the core summed them (health-ingest.ts IngestSummary), and its line. */
export function exerciseReplyOf(s: IngestSummary & { line: string }) {
  return {
    walks: { ...s.walks, xp: round1(s.walks.xp) },
    sessions: { ...s.sessions },
    weights: { ...s.weights },
    refused: s.refused.map((r) => ({ kind: r.kind, externalId: r.externalId, error: r.error })),
    line: s.line,
  };
}

// ── /check's check-in (health phase 2; D1, D2, D9) ──────────────────────────

/**
 * What /check reads of Mind (mind-mobile-cores loadCheckinRead narrows Mind's view to it): the switch in force (live),
 * the view read (ready), the pause, today's count and the last check-in's instant. Never a value.
 */
export interface MobileCheckinRead {
  live: boolean;
  ready: boolean;
  paused: boolean;
  todayCount: number;
  lastAt: string | null;
}

/**
 * /check's `checkin` (always sent): `live` while the check-in can be drawn (MIND_LAUNCH_DAY in force and Mind's view
 * read; false before the launch, before the migration and on a failed read, as Today then draws no Check in row),
 * `paused` while the user paused check-ins on the web, today's count and the last instant. Counts only, copied key by
 * key: no value, word or tag ever reaches /check (a cached /check can move between phones). With the row not live:
 * zero and none.
 */
export function checkCheckinOf(r: MobileCheckinRead | null) {
  if (!r || !r.live || !r.ready) return { live: false, lastAt: null, todayCount: 0, paused: false };
  return { live: true, lastAt: typeof r.lastAt === "string" ? r.lastAt : null, todayCount: Math.max(0, Math.floor(r.todayCount) || 0), paused: r.paused === true };
}

/**
 * /check's `weigh` (always sent): whether today's weigh-in is asked for, by the web's own rule (weighInDueOf: none today,
 * with a history or a goal), the unit it is shown in, the last reading and what the figure starts at. Null when it
 * couldn't be read: nothing is asked.
 */
export function checkWeighOf(v: WeightView | null) {
  if (!v || v.failed) return null;
  const last = v.latest?.kg ?? null;
  return { ask: weighInDueOf(v), done: v.loggedToday, unit: v.unit, lastKg: last, startKg: last ?? v.goal.targetKg ?? null };
}

// ── /check's lift and POST /lift/set (health phase 2; D12, D14-D19) ─────────

/** Where the lift's Keep, Fix and Finish live: Train › Exercise on the web (Lift mode). */
export const LIFT_WEB_HREF = "/train/exercise";

/** POST /lift/set's fields (and clientId, which it requires). */
export const LIFT_SET_KEYS = ["sessionId", "entryId", "ord", "kind", "weightKg", "reps", "rir", "toFailure", "amrap", "durationSec", "distanceM", "restSec", "doneAt"] as const;

export const LIFT_NEEDS_CLIENT_ID = "clientId is required here (a UUID): it is the set's key, so a resend saves it once.";

/** After a big jump's own words (training.ts bigJumpLineOf less its "Keep it?"): the set stands, and the question is the web's. */
export const LIFT_JUMP_NOTE = "Saved as a record. It counts as a new best only once kept on the web's Finish summary; if the number is wrong, fix it on the web.";

/** A movement by key: the library's, else the user's own (archived too, for old sets), as training-server resolverOf reads them. */
export function liftResolverOf(movements: readonly UserMovementView[]): (key: string) => LiftMovement | null {
  const own = new Map<string, LiftMovement>(movements.map((m) => [m.key, userLiftMovementOf(m.key, m)]));
  return (key) => movementByKey(key) ?? own.get(key) ?? null;
}

/** The set to do next (/check's `lift.next`): where it lands, what it copies, and its words. */
export interface MobileLiftNext {
  entryId: string;
  movementKey: string;
  name: string;
  /** The place the set takes (the movement's next): POST /lift/set left without `ord` takes it there. */
  ord: number;
  kind: SetKind;
  /** Kilograms as stored (a bodyweight movement's signed added load); null: none to copy (a hold, or no last lift). */
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  amrap: boolean;
  /** The unit the words are in (kg are stored). */
  unit: LiftView["unit"];
  /** The figures are the last lift's set (one tap sends them as they are); false: nothing to copy, the app asks for them. */
  fromLast: boolean;
  /** '60 kg × 8', '24 kg per dumbbell × 10', 'hold 1:05' (training.ts setTextOf); null with nothing to copy. */
  setText: string | null;
  /** The logger's grey line under the fields: 'last 60 × 8' (training.ts ghostLineOf); null with nothing to copy. */
  ghostLine: string | null;
}

/** A movement with no set yet and no last lift: one empty working row, as the web logger shows it. */
const EMPTY_ROW: SetDraft = { ord: 1, kind: "WORKING", chainOf: null, weightKg: null, reps: null, durationSec: null, distanceM: null, amrap: false };

/**
 * The set to do next, by the web logger's own prefill (lift-model initialDraftsOf): each movement's rows still to do
 * are its last finished lift's sets past the ones logged today (training.ts repeatDraftsOf: kinds and chains as they
 * were, no outcomes), or one empty working row for a movement with no set and no last lift. The next is the movement
 * being worked's (the one with the newest set) while it has a row left, else the first movement in the lift's order
 * with one; null when every movement's rows are done ("+ Set" and Finish stay with the user). A movement whose key no
 * longer resolves is passed over (the server would refuse its set).
 */
export function liftNextOf(view: Pick<LiftView, "open" | "history" | "movements" | "unit">): MobileLiftNext | null {
  const open = view.open;
  if (!open) return null;
  const resolve = liftResolverOf(view.movements);
  const plans = [...open.entries]
    .sort((a, b) => a.ord - b.ord)
    .flatMap((e) => {
      const m = resolve(e.movementKey);
      if (!m) return [];
      const last = view.history[e.movementKey]?.last?.sets ?? [];
      const fromLast = last.length > 0;
      const row = fromLast ? repeatDraftsOf(last)[e.sets.length] : e.sets.length === 0 ? EMPTY_ROW : undefined;
      return row ? [{ e, m, row, fromLast }] : [];
    });
  if (plans.length === 0) return null;
  const newest = open.entries
    .flatMap((e) => e.sets.map((s) => ({ entryId: e.id, at: Date.parse(s.doneAt) })))
    .filter((s) => Number.isFinite(s.at))
    .sort((a, b) => b.at - a.at)[0];
  const { e, m, row, fromLast } = plans.find((p) => p.e.id === newest?.entryId) ?? plans[0];
  return {
    entryId: e.id,
    movementKey: e.movementKey,
    name: m.name,
    ord: e.sets.reduce((n, s) => Math.max(n, s.ord), 0) + 1,
    kind: row.kind,
    weightKg: row.weightKg,
    reps: row.reps,
    durationSec: row.durationSec,
    distanceM: row.distanceM,
    amrap: row.amrap,
    unit: view.unit,
    fromLast,
    setText: fromLast ? setTextOf(row, m, view.unit) : null,
    ghostLine: fromLast ? ghostLineOf({ from: "LAST_SESSION", fromOrd: row.ord, draft: row }, m, view.unit) : null,
  };
}

/**
 * /check's `lift` (present only while a lift is open, read by Train › Exercise's own loadLiftView) and POST /lift/set's
 * `lift` after the set: the open lift's id, name and start, and the set to do next (null when every row is done).
 * Null with no lift open, before the strength_sets migration and on a failed read.
 */
export function checkLiftOf(view: LiftView | null) {
  if (!view || !view.ready || !view.open) return null;
  return { sessionId: view.open.id, label: view.open.label, startedAt: view.open.startedAt, next: liftNextOf(view) };
}

/** A whole number of at least `min`, or absent (left out or null), else BadInput naming the field only. */
function wholeOf(v: unknown, field: string, min: number, what: string): number | undefined {
  if (absent(v)) return undefined;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min) bad(`${field} must be ${what}, or left out.`);
  return v as number;
}

/**
 * POST /lift/set's body (health phase 2; the phone's SET), its shape only (a wrong one is 400): the lift and the
 * movement (row ids), the set's own time `doneAt` (ISO; the core keeps it inside the lift's start and now), the
 * clientId (required: the set's key), and the set itself as the web row's ✓ sends it, every field optional: `ord`
 * (left out: the movement's next place, under its lock), `kind` (WORKING when left out), `weightKg` (kilograms as
 * stored; a bodyweight movement's signed added load), `reps`, `rir` (0 to 5, 5 is "4+"), `toFailure`, `amrap`,
 * `durationSec` and `distanceM` (a hold, a carry) and `restSec` (the rest the timer gave before it). The bounds are the
 * core's (training.ts cleanSetInput): a figure out of range is refused there, in its own words (409).
 */
export function liftSetRequestOf(body: Record<string, unknown>): RawLogSetInput & { sessionId: string; entryId: string; clientId: string; doneAt: string } {
  const sessionId = idOf(body.sessionId, "sessionId");
  const entryId = idOf(body.entryId, "entryId");
  const clientId = clientIdOf(body.clientId);
  if (!clientId) bad(LIFT_NEEDS_CLIENT_ID);
  const doneAt = instantOf(body.doneAt, "doneAt").toISOString();
  const kind = body.kind;
  if (!absent(kind) && !isSetKind(kind)) bad(`kind must be ${SET_KINDS.map((k) => `'${k}'`).join(", ")}, or left out.`);
  const weightKg = body.weightKg;
  if (!absent(weightKg) && (typeof weightKg !== "number" || !Number.isFinite(weightKg))) bad("weightKg must be a number of kilograms, or left out.");
  const distanceM = body.distanceM;
  if (!absent(distanceM) && (typeof distanceM !== "number" || !Number.isFinite(distanceM) || distanceM < 0)) bad("distanceM must be a number of metres, or left out.");
  const rir = body.rir;
  if (!absent(rir) && (typeof rir !== "number" || !Number.isInteger(rir) || rir < 0 || rir > SET_LIMITS.RIR_MAX)) bad(`rir must be a whole number from 0 to ${SET_LIMITS.RIR_MAX} (${SET_LIMITS.RIR_MAX} is 4+), or left out.`);
  const ord = wholeOf(body.ord, "ord", 1, "a set number of 1 or more");
  const reps = wholeOf(body.reps, "reps", 0, "a whole number of reps");
  const durationSec = wholeOf(body.durationSec, "durationSec", 0, "a whole number of seconds");
  const restSec = wholeOf(body.restSec, "restSec", 0, "a whole number of seconds");
  const toFailure = boolOf(body.toFailure, "toFailure");
  const amrap = boolOf(body.amrap, "amrap");
  return {
    sessionId,
    entryId,
    clientId,
    doneAt,
    ...(ord !== undefined ? { ord } : {}),
    ...(!absent(kind) ? { kind } : {}),
    ...(!absent(weightKg) ? { weightKg } : {}),
    ...(reps !== undefined ? { reps } : {}),
    ...(!absent(rir) ? { rir } : {}),
    ...(toFailure !== undefined ? { toFailure } : {}),
    ...(amrap !== undefined ? { amrap } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(!absent(distanceM) ? { distanceM } : {}),
    ...(restSec !== undefined ? { restSec } : {}),
  };
}

/** The big jump on the phone: the core's own words less "Keep it?", then what stands (LIFT_JUMP_NOTE). */
export function liftJumpLineOf(jumpLine: string): string {
  const head = jumpLine.replace(/\s*Keep it\?\s*$/, "");
  return `${head} ${LIFT_JUMP_NOTE}`;
}

/**
 * POST /lift/set's answer: the set as stored, `duplicate` for a resend the core had already saved (nothing written),
 * `restSec` the rest timer after it (0: none), `line` in the web row's words ("Bench press: logged 60 kg × 8 · RIR
 * 2."), `jump` only when the set asks the big-jump question (plain words and the web link: Keep, Confirm and Fix stay
 * on the web), and `lift`, the lift after the set as /check's `lift` reads it (null when it is no longer open or the read
 * after failed: the app reads /check again). The core books the rest as if nothing followed; when the lift's next set is
 * this set's own drop or rest-pause (the same movement, the very next place), the rest is the web logger's before it
 * (training.ts restAfterOf: none before a drop, 20 s before a rest-pause), so the phone's timer is the web's.
 */
export function liftSetReplyOf(v: LoggedSet, view: LiftView | null) {
  const s = v.set;
  const entry = view?.open?.entries.find((e) => e.id === s.entryId) ?? null;
  const m = entry && view ? liftResolverOf(view.movements)(entry.movementKey) : null;
  const lift = checkLiftOf(view);
  const next = lift?.next ?? null;
  const chained = m && next && next.entryId === s.entryId && next.ord === s.ord + 1 && (next.kind === "DROP" || next.kind === "MINI");
  const line = m && view ? `${m.name}: ${v.replay ? "already logged" : "logged"} ${setLineOf(s, m, view.unit)}.` : v.replay ? "That set was already logged." : "Set logged.";
  return {
    set: {
      id: s.id,
      entryId: s.entryId,
      ord: s.ord,
      kind: s.kind,
      chainOf: s.chainOf,
      weightKg: s.weightKg,
      reps: s.reps,
      rir: s.rir,
      toFailure: s.toFailure,
      amrap: s.amrap,
      durationSec: s.durationSec,
      distanceM: s.distanceM,
      doneAt: s.doneAt,
    },
    duplicate: v.replay,
    restSec: chained ? restAfterOf(s.kind, next.kind, m) : v.restSec,
    line,
    ...(v.jump && v.jumpLine ? { jump: { line: liftJumpLineOf(v.jumpLine), webHref: LIFT_WEB_HREF } } : {}),
    lift,
  };
}

// ── POST /tasks/complete ────────────────────────────────────────────────────

/**
 * The tick's skill (P5): the skill the template feeds, as it stands after the tick (its name, hours and tier, and its
 * hours line), and `tierUp` when this tick played its tier's Seal (a competency-tier moment among the tick's own
 * celebrations: a tier re-reached never plays twice). Null when the template feeds no skill or it couldn't be read.
 */
export function tickCompetencyOf(skill: SkillView | null, celebrations: readonly Pick<CelebrationEvent, "kind" | "dedupeKey">[] | null | undefined) {
  const v = skillTickOf(
    skill,
    (celebrations ?? []).filter((e) => e.kind === "competency-tier").map((e) => e.dedupeKey)
  );
  return v ? { id: v.id, name: v.name, hoursAfter: v.hoursAfter, tier: v.tier, tierUp: v.tierUp, line: v.line } : null;
}

/**
 * The tick's line: what it paid and to which track ('+8.3 XP · Body'), with '· minimum' for the minimum version and
 * '· yesterday' for a forgotten tick; a repeat says it was already recorded (the web board's own notice). Once the
 * streak multiplier is in force (P29) a full tick above ×1.00 adds its C: '+12.0 XP · Craft · streak ×1.16'.
 */
export function tickLineOf(c: Pick<Completion, "duplicate" | "receipt" | "status" | "day">, today: DayKey): string {
  if (c.duplicate) return "Already recorded. Nothing is paid twice.";
  const parts = [`+${fmtXp(c.receipt.xp)} XP`, TRACK_LABEL[c.receipt.track] ?? c.receipt.track];
  // Proof of work (P23): a proof task's tick says the minutes it counted ('· 45 min'); no other tick changes.
  if (c.receipt.proof?.gated && c.status !== "DONE_MVV") parts.push(`${Math.round(c.receipt.minutes)} min`);
  // Pages proof (P24): a reading task's tick says its pages ('· 30 pages').
  if (c.receipt.proof?.pages != null) parts.push(pagesLabelOf(c.receipt.proof.pages));
  // The streak multiplier (P29): a 'life-4' tick above ×1.00 says its C ('· streak ×1.16'); no other tick changes.
  const streak = streakTickText(c.receipt);
  if (streak) parts.push(streak);
  if (c.status === "DONE_MVV") parts.push("minimum");
  if (c.day !== today) parts.push("yesterday");
  return parts.join(" · ");
}

export function tickXpOf(c: Pick<Completion, "receipt">): number {
  return round1(c.receipt.xp);
}

/**
 * The knee note (blueprint P7, 3.3a; decision D26): from here the day's raw total is past the knee's half rate, the
 * rules page's "half rate at 200 raw" (KNEE_FULL_RATE + KNEE_SCALE, its KNEE_HALF_RATE_AT).
 */
export const KNEE_NOTE_FROM_RAW = KNEE_FULL_RATE + KNEE_SCALE;

/**
 * The tick's `knee`: only once the day it booked on is past KNEE_NOTE_FROM_RAW raw (its receipt's kneeBefore + raw, the
 * day's ΣR after it), else null (the key is left out, so every other tick reads as before); never on a repeat (it paid
 * nothing). `day` is that life day (a tick for yesterday reads yesterday's knee), `raw` the day's raw total after the
 * tick, `rate` the knee's slope there (kneeG′: KNEE_SCALE ÷ (KNEE_SCALE + R − KNEE_FULL_RATE), 2 decimals rounded down,
 * so "or less" is true; 0 at the cap), `capped` once the day's pay has stopped (R at KNEE_CAP_AT_RAW). It reads the
 * receipt only: it never changes a price, and it is no penalty (the knee is the fatigue breaker every life XP shares).
 */
export function tickKneeOf(c: Pick<Completion, "duplicate" | "receipt" | "day">, today: DayKey): { day: DayKey; raw: number; rate: number; capped: boolean; line: string } | null {
  if (c.duplicate) return null;
  const r = Math.max(0, c.receipt.kneeBefore) + Math.max(0, c.receipt.raw);
  if (!(r > KNEE_NOTE_FROM_RAW)) return null;
  const capped = r >= KNEE_CAP_AT_RAW;
  const rate = capped ? 0 : Math.floor((KNEE_SCALE / (KNEE_SCALE + r - KNEE_FULL_RATE)) * 100) / 100;
  const when = c.day === today ? "today" : "yesterday";
  return {
    day: c.day,
    raw: round1(r),
    rate,
    capped,
    line: capped
      ? `Fatigue breaker: ${when} reached the day's cap of ${KNEE_CAP} XP. Ticks still count; they add no more XP ${when === "today" ? "today" : "to yesterday"}.`
      : `Fatigue breaker: past ${KNEE_NOTE_FROM_RAW} raw ${when}, so a tick now pays ×${rate.toFixed(2)} or less. The day stops at ${KNEE_CAP} XP.`,
  };
}

export function undoXpOf(xp: number): number {
  return round1(xp);
}

// ── GET /review/queue ───────────────────────────────────────────────────────

/** The runner's "All fields" scope (components/workspace/SessionSummary.tsx ALL_FIELDS): the seed's second half. */
export const RUN_ALL_FIELDS = "ALL";

export const QUEUE_LIMIT_DEFAULT = 20;
export const QUEUE_LIMIT_MAX = 50;

export type AppType = "SHORT" | "CLOZE" | "NUMERIC" | "MCQ" | "LIST" | "ORDER" | "FORMULA";

/** The app's name for a format: MULTI is MCQ; DIAGRAM has none (the app can't draw one). */
export function appTypeOf(t: QuestionType | AddFormat): AppType | null {
  if (t === "MULTI") return "MCQ";
  if (t === "DIAGRAM") return null;
  return t;
}

/** The add form's format for an app type, or null. */
export function formatOfAppType(t: unknown): AddFormat | null {
  if (t === "MCQ") return "MULTI";
  return typeof t === "string" && t !== "MULTI" && (ADD_FORMATS as readonly string[]).includes(t) ? (t as AddFormat) : null;
}

/** A due card as the hub builds it (src/app/review/page.tsx): the question side only, never the answer. */
export interface QueueCard {
  id: string;
  level: number;
  questionType: QuestionType;
  question: string;
  preview: string;
  /** A MULTI card's retrieval question (Idea.atomicPrompt), else null. */
  prompt: string | null;
  domainName: string;
  fieldName: string;
  /** Life days past its due day, for the session's order. */
  overdueDays?: number;
}

/** Every due card in the hub's order (Field, then Domain by name, then due date), before the run orders them. */
export function dueCardsOf(fields: readonly ReviewTreeField[], now: Date): QueueCard[] {
  return fields.flatMap((field) =>
    field.domains.flatMap((domain) =>
      domain.ideas
        .filter((idea) => isDue(idea.dueDate, now))
        .map((idea) => ({
          id: idea.id,
          level: idea.level,
          questionType: idea.questionType,
          question: idea.question,
          preview: displayQuestion(idea.questionType, idea.question),
          prompt: idea.questionType === "MULTI" ? idea.atomicPrompt?.trim() || null : null,
          // A topic named with the answer in it stays off the question.
          domainName: idea.answer !== undefined && labelLeaks(domain.name, { ...idea, answer: idea.answer, prompt: idea.atomicPrompt }) ? "" : domain.name,
          fieldName: field.name,
          overdueDays: Math.max(0, -daysUntilDue(idea.dueDate, now)),
        }))
    )
  );
}

/** The run's order on the web (WorkspaceView newRun): sessionOrder over every due card, seeded by the life day and the scope. */
export function runOrderOf<T extends { id: string; level: number; overdueDays?: number }>(cards: readonly T[], today: DayKey): T[] {
  return sessionOrder(cards, `${today}:${RUN_ALL_FIELDS}`);
}

/**
 * A prompt's math for the app's KaTeX: the web renders `$…$` (inline) and `$$…$$` (block) spans (latex.ts
 * segmentMath, MathText) and only on FORMULA cards; here each span is rewritten as `\(…\)` or `\[…\]` and the rest
 * left verbatim. `hasMath` is false when there is no span.
 */
export function mathPromptOf(text: string): { prompt: string; hasMath: boolean } {
  if (!text.includes("$")) return { prompt: text, hasMath: false };
  const segments = segmentMath(text);
  const hasMath = segments.some((s) => s.latex !== undefined);
  return { prompt: segments.map((s) => (s.latex === undefined ? s.text : s.display ? `\\[${s.latex}\\]` : `\\(${s.latex}\\)`)).join(""), hasMath };
}

/** A MULTI card's options, in the stored order the runner shows (SessionCard multiOptionsOf: strings only). */
export function mcqOptionsOf(question: string): string[] {
  try {
    const parsed: unknown = JSON.parse(question);
    return Array.isArray(parsed) ? parsed.filter((o): o is string => typeof o === "string") : [];
  } catch {
    return [];
  }
}

/** A cloze's blanks: its `[1]`, `[2]` markers, which the runner turns into inputs (FormatAnswer splitOnBlanks). */
export function clozeBlanksOf(question: string): number {
  return (question.match(/\[\d+\]/g) ?? []).length;
}

export interface MobileCard {
  ideaId: string;
  type: AppType;
  prompt: string;
  promptHasMath: boolean;
  options: string[] | null;
  listCount: number | null;
  orderItems: string[] | null;
  blanks: number | null;
  unit: string | null;
  level: number;
  field: string | null;
  domain: string | null;
}

/**
 * A card as the runner shows it (SessionCard questionText): a multiple choice its retrieval question (or "Choose the
 * correct answer") and its options as stored; a formula its wording with math; a cloze the blanked sentence; a list,
 * an order or a number their prompt (with the count, the stored scramble or the unit); a short answer its wording.
 */
export function mobileCardOf(c: AppCard): MobileCard {
  const base = { ideaId: c.id, level: c.level, field: c.fieldName || null, domain: c.domainName || null, options: null, listCount: null, orderItems: null, blanks: null, unit: null, promptHasMath: false };
  switch (c.questionType) {
    case "MULTI":
      return { ...base, type: "MCQ", prompt: c.prompt ?? "Choose the correct answer", options: mcqOptionsOf(c.question) };
    case "FORMULA": {
      const m = mathPromptOf(c.preview);
      return { ...base, type: "FORMULA", prompt: m.prompt, promptHasMath: m.hasMath };
    }
    case "CLOZE":
      return { ...base, type: "CLOZE", prompt: c.question, blanks: clozeBlanksOf(c.question) };
    case "LIST":
      return { ...base, type: "LIST", prompt: promptOfQuestion("LIST", c.question), listCount: decodeListQuestion(c.question).count };
    case "ORDER":
      return { ...base, type: "ORDER", prompt: promptOfQuestion("ORDER", c.question), orderItems: decodeOrderQuestion(c.question).items };
    case "NUMERIC":
      return { ...base, type: "NUMERIC", prompt: promptOfQuestion("NUMERIC", c.question), unit: decodeNumericQuestion(c.question).unit ?? null };
    case "SHORT":
      return { ...base, type: "SHORT", prompt: c.preview };
  }
}

/** A card's answer as the app shows it on a tap. */
export interface MobileBack {
  /** The answer: one line, or a line per item or step. */
  lines: string[];
  list: "none" | "bullets" | "numbered";
  /** The lines hold math, as \\( … \\) and \\[ … \\]. */
  hasMath: boolean;
  why: string | null;
  /** What was noted on the card since, newest first, at most three. */
  notes: string[];
}

/** The web's own answer side (actions/review loadBacks), less what only the web's card page needs. */
export function mobileBackOf(b: CardBack): MobileBack {
  const lines = b.math ? b.lines.map(mathPromptOf) : null;
  return {
    lines: lines ? lines.map((l) => l.prompt) : [...b.lines],
    list: b.list,
    hasMath: lines?.some((l) => l.hasMath) ?? false,
    why: b.why,
    notes: b.notes.slice(0, 3).map((n) => n.text),
  };
}

/** A card the app can show: every format but DIAGRAM. */
export type AppCard = QueueCard & { questionType: Exclude<QuestionType, "DIAGRAM"> };

export function isAppCard(c: QueueCard): c is AppCard {
  return c.questionType !== "DIAGRAM";
}

// ── POST /review/answer ─────────────────────────────────────────────────────

/** An answer at most this long (a field), and a list at most this many items. */
export const ANSWER_MAX_CHARS = EDIT_TEXT_MAX;
export const ANSWER_MAX_ITEMS = EDIT_ROWS_MAX;
/** A card's misses this session the app may report, at most. */
export const SESSION_MISSES_MAX = 100;
/** The combo the app may send, at most (comboMultiplier clamps it to the modified cap anyway). */
export const COMBO_MAX = 10_000;

/**
 * The answer in the shape submitReview takes: a string (SHORT, NUMERIC, FORMULA, MCQ) or a string array (LIST,
 * ORDER, and CLOZE's blanks in order). Like the runner, nothing empty is sent: a blank string or any empty item is
 * refused. Values go on as sent (the grader normalises).
 */
export function answerOf(v: unknown): string | string[] {
  if (typeof v === "string") return textOf(v, "answer", ANSWER_MAX_CHARS);
  if (Array.isArray(v)) {
    if (v.length === 0 || v.length > ANSWER_MAX_ITEMS) bad(`answer must have 1 to ${ANSWER_MAX_ITEMS} items.`);
    return v.map((x, i) => textOf(x, `answer[${i}]`, ANSWER_MAX_CHARS));
  }
  return bad("answer must be a string, or an array of strings for a list, an order or a cloze.");
}

export const SELF_NEEDS_CLIENT_ID = "clientId is required with self (a UUID): it is the rating's key, so a resend counts once.";

/** The reader's own rating, or undefined for an answer to check. Never both, and never without its key. */
export function selfOf(body: Record<string, unknown>): "got" | "not-yet" | undefined {
  if (absent(body.self)) return undefined;
  if (body.self !== "got" && body.self !== "not-yet") bad("self must be 'got' or 'not-yet', or left out.");
  if (!absent(body.answer)) bad("Send answer or self, not both.");
  if (absent(body.clientId)) bad(SELF_NEEDS_CLIENT_ID);
  return body.self as "got" | "not-yet";
}

/** When an answer was given (ISO), as epoch ms; undefined when it was given now. submitReview holds it to the last week. */
export function answeredAtOf(v: unknown): number | undefined {
  if (absent(v)) return undefined;
  const ms = typeof v === "string" && v.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? Date.parse(v) : NaN;
  if (!Number.isFinite(ms)) bad("at must be an ISO instant: when the answer was given.");
  return ms;
}

/**
 * Whether a missed card comes back at the end of the app's session: the web runner's rule (review-model.ts
 * queueAfterAnswer → returnsAfterMiss: up to SESSION_RETURNS_MAX misses a session, never in an encounter), from the
 * misses the app counted on this card before this answer.
 */
export function retryOf(ideaId: string, correct: boolean, sessionMisses: number): boolean {
  if (correct) return false;
  const misses = Array.from({ length: sessionMisses + 1 }, () => ({ card: { id: ideaId }, result: { correct: false } })) satisfies Answered[];
  return returnsAfterMiss(misses, ideaId, false);
}

/** The card's level before and after, from the outcome (a strike leaves it where it was: `levelNow`, read beside it). */
export function levelsOf(o: ReviewOutcome, levelNow: number | null): { levelFrom: number | null; levelTo: number | null } {
  switch (o.outcome) {
    case "advanced":
    case "degraded":
      return { levelFrom: o.previousLevel, levelTo: o.newLevel };
    case "shielded":
    case "retry":
      return { levelFrom: o.level, levelTo: o.level };
    case "strike":
      return { levelFrom: levelNow, levelTo: levelNow };
  }
}

/** A repeat of an answer already recorded for its clientId (409 `recorded`): nothing was written or paid again. */
export const REVIEW_RECORDED_LINE = "That answer is already recorded. Nothing is paid twice.";

export function reviewAnswerOf(r: SubmitReviewResult, p: { ideaId: string; sessionMisses: number; levelNow: number | null }) {
  const advanced = r.outcome.outcome === "advanced" ? r.outcome : null;
  return {
    correct: r.correct,
    expected: r.expected,
    explanation: r.explanation,
    judged: r.judged ? { correct: r.judged.correct, reason: r.judged.reason } : null,
    xp: advanced ? advanced.pointsAwarded : 0,
    comboNext: r.combo.next,
    multiplier: r.combo.multiplier,
    ...levelsOf(r.outcome, p.levelNow),
    nextDueDay: r.nextDueDay,
    retry: retryOf(p.ideaId, r.correct, p.sessionMisses),
    trueFact: r.trueFact.headline,
    quest: { done: r.quest.done, target: r.quest.target },
    streakSecured: r.streakSecured,
    celebrations: celebrationsOf(r.celebrations),
  };
}

// ── POST /log ───────────────────────────────────────────────────────────────

export type LogSection = "task" | "weight" | "idea";
export const LOG_SECTIONS: readonly LogSection[] = ["task", "weight", "idea"];

export const LOG_NOT_A_WEIGHT = "That isn't a weight. Type a number, like 72.4 or 160 lb.";
export const LOG_AIM = "An aim is set on the roadmap, in the web app.";
export const LOG_TOO_LONG = `Keep the line to ${MAX_CAPTURE_CHARS} characters.`;

export function sectionOf(v: unknown): LogSection {
  if (typeof v === "string" && (LOG_SECTIONS as readonly string[]).includes(v)) return v as LogSection;
  return bad("section must be 'task', 'weight' or 'idea'.");
}

/**
 * The line the capture sheet would send for this section: a section starts the line with its mode's words
 * (events.ts CAPTURE_MODE_START: 'idea: ' for Ideas, 'weight ' for Body; a task starts empty), unless the text
 * already reads that way. A weight section takes a weigh-in only (weight-capture mayBeWeighIn): anything else is
 * refused rather than saved as a task. An aim line opens the aim form on the web, so it is refused here.
 */
export function logLineOf(text: string, section: LogSection, today: DayKey): string {
  let line = text;
  if (section === "idea" && parseCapture(text, { today }).mode !== "IDEA") line = `${CAPTURE_MODE_START.idea}${text}`;
  if (section === "weight") {
    const prefixed = `${CAPTURE_MODE_START.body}${text}`;
    if (mayBeWeighIn(text, [], today)) line = text;
    else if (mayBeWeighIn(prefixed, [], today)) line = prefixed;
    else bad(LOG_NOT_A_WEIGHT);
  }
  if (line.length > MAX_CAPTURE_CHARS) bad(LOG_TOO_LONG);
  if (aimCaptureOf(line)) bad(LOG_AIM);
  return line;
}

/** A capture key from the app's clientId: the sheet's per-line nonce, so a retried line is found, not saved twice. */
export function captureKeyOf(clientId: string | null): string | undefined {
  return clientId ? `mobile:${clientId}` : undefined;
}

/** A weigh-in's Undo travels as an opaque id: its CapturedWeight, which the server checks again (cleanWeightUndo) before trusting. */
export const WEIGHT_TOKEN_PREFIX = "w1.";
export const WEIGHT_TOKEN_MAX = 1024;

export function weightUndoTokenOf(w: CapturedWeight): string {
  return `${WEIGHT_TOKEN_PREFIX}${Buffer.from(JSON.stringify(w), "utf8").toString("base64url")}`;
}

export function weightOfUndoToken(token: unknown): CapturedWeight | null {
  if (typeof token !== "string" || token.length > WEIGHT_TOKEN_MAX || !token.startsWith(WEIGHT_TOKEN_PREFIX)) return null;
  try {
    return cleanWeightUndo(JSON.parse(Buffer.from(token.slice(WEIGHT_TOKEN_PREFIX.length), "base64url").toString("utf8")));
  } catch {
    return null;
  }
}

export type LogKind = "task" | "goal" | "weight" | "idea-draft";
export type UndoKind = "task" | "weight" | "draft";
export const UNDO_KINDS: readonly UndoKind[] = ["task", "weight", "draft"];

/**
 * What a saved line answers: its kind, the capture's id and title, the sheet's toast as one line (capture-ui
 * toastCopy: "Added. Gym legs → Today · ≈ 8.3"; a Must with no day says "Added (not a Must)"), and its Undo — none
 * for a weigh-in that isn't undoable (it wrote nothing, or replaced a reading the server didn't see), as the sheet
 * offers none (CaptureToast, JustAdded, QuickCapture check weight.undoable). Blueprint P6 (D33): a done-now line that
 * ticked the row it names ("Ticked. Gym (Habits) · +8.3") wrote no capture, so it has no Undo here either: a capture's
 * Undo would take back the row itself. Its tick is undone on the web board, as a tick made elsewhere is.
 */
export function logResultOf(item: CapturedItem, line: string, today: DayKey) {
  const notMust = !item.weight && !item.ticked && !!parseCapture(line, { today }).compulsoryWarning;
  const copy = toastCopy(item, { notMust });
  const kind: LogKind = item.weight ? "weight" : item.kind === "IDEA_DRAFT" ? "idea-draft" : item.kind === "GOAL" ? "goal" : "task";
  const undo: { kind: UndoKind; id: string } | null = item.weight
    ? item.weight.undoable
      ? { kind: "weight", id: weightUndoTokenOf(item.weight) }
      : null
    : item.ticked
      ? null
      : { kind: item.kind === "IDEA_DRAFT" ? "draft" : "task", id: item.id };
  return { kind, id: item.id, title: item.title, line: copy.body ? `${copy.head}. ${copy.body}` : copy.head, undo };
}

// ── GET /ideas/meta and POST /ideas ─────────────────────────────────────────

/** The format cards' words (components/AddIdeaForm.tsx TYPE_META; the check pins them to the form's source). */
export const IDEA_FORMAT_META: Readonly<Record<AddFormat, { label: string; hint: string }>> = {
  SHORT: { label: "Short", hint: "Free text, graded on similarity" },
  CLOZE: { label: "Cloze", hint: "Wrap answers in {{…}} to blank them" },
  NUMERIC: { label: "Numeric", hint: "A value, graded within a tolerance" },
  MULTI: { label: "Multiple choice", hint: "Pick the one right option" },
  LIST: { label: "List", hint: "Name every item; order ignored" },
  ORDER: { label: "Order", hint: "Arrange the steps in sequence" },
  FORMULA: { label: "Formula", hint: "Proved by algebraic equivalence" },
};

export type IdeaCollection = "BOOK" | "ACTIONABLE" | "PROPOSAL";

/** The form's collections (components/AddIdeaForm.tsx COLLECTIONS), the first its default. */
export const IDEA_COLLECTIONS: readonly { value: IdeaCollection; label: string }[] = [
  { value: "BOOK", label: "Book" },
  { value: "ACTIONABLE", label: "Actionable" },
  { value: "PROPOSAL", label: "Proposal" },
];

/** The seven formats in the form's order (ADD_FORMATS), with their base review points (xp.ts XP_BASE, as the cards show). */
export function ideasMetaOf() {
  return {
    formats: ADD_FORMATS.map((t) => ({ type: appTypeOf(t) as AppType, label: IDEA_FORMAT_META[t].label, points: XP_BASE[t], help: IDEA_FORMAT_META[t].hint })),
    collections: IDEA_COLLECTIONS.map((c) => ({ ...c })),
  };
}

/** The body keys /ideas takes, and which formats use each content key. */
export const IDEA_KEYS = ["type", "question", "answer", "options", "listItems", "orderItems", "unit", "tolerance", "caseSensitive", "variants", "collection", "draftId", "clientId", "anyway"] as const;

const FORMAT_KEYS: Readonly<Record<AddFormat, readonly string[]>> = {
  SHORT: ["question", "answer", "caseSensitive"],
  CLOZE: ["question"],
  NUMERIC: ["question", "answer", "tolerance", "unit"],
  MULTI: ["options", "answer"],
  LIST: ["question", "listItems"],
  ORDER: ["question", "orderItems"],
  FORMULA: ["question", "answer"],
};

/**
 * The keys only some formats use: one on another format is refused. `question` and `answer` are every format's
 * (the contract's general pair): a format with no place for one ignores it (CLOZE, LIST and ORDER their `answer`,
 * the blanks and the items being the answer; MCQ its `question`, the options being the card).
 */
const CONTENT_KEYS = ["options", "listItems", "orderItems", "unit", "tolerance", "caseSensitive"];

export const IDEA_TOO_LONG = "That's too long to save.";
export const IDEA_INCOMPLETE = "Fill in every field this format needs.";

const optText = (v: unknown, field: string): string => {
  if (absent(v)) return "";
  if (typeof v !== "string") bad(`${field} must be text.`);
  if (v.length > EDIT_TEXT_MAX) bad(IDEA_TOO_LONG);
  return v;
};

/** A number field as the form holds it: text (a number sent as JSON is written the way the form would show it). */
const optNumberText = (v: unknown, field: string): string => {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) bad(`${field} must be a number.`);
    return String(v);
  }
  return optText(v, field);
};

const optRows = (v: unknown, field: string): string[] => {
  if (absent(v)) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) bad(`${field} must be a list of text.`);
  if (v.length > EDIT_ROWS_MAX || v.some((x: string) => x.length > EDIT_TEXT_MAX)) bad(IDEA_TOO_LONG);
  return [...(v as string[])];
};

/** The content the add form's fields hold, as cleanEditContent reads it: for its reason when the fields aren't complete. */
function rawContentOf(s: AddContentState): Record<string, unknown> {
  switch (s.type) {
    case "SHORT":
      return { type: "SHORT", question: s.shortQuestion, answer: s.shortAnswer, caseSensitive: s.shortCaseSensitive };
    case "FORMULA":
      return { type: "FORMULA", question: s.formulaQuestion, answer: s.formulaAnswer };
    case "CLOZE":
      return { type: "CLOZE", text: s.clozeText };
    case "LIST":
      return { type: "LIST", prompt: s.listPrompt, items: s.listItems };
    case "ORDER":
      return { type: "ORDER", prompt: s.orderPrompt, items: s.orderItems };
    case "NUMERIC":
      return { type: "NUMERIC", prompt: s.numericPrompt, value: Number.parseFloat(s.numericValue), tolerance: Number.parseFloat(s.numericTolerance || "0"), unit: s.numericUnit };
    case "MULTI":
      return { type: "MULTI", options: s.options, correct: s.options[s.correctIndex] ?? "" };
  }
}

export interface IdeaRequest {
  /** The add form's fields, filled from the body. */
  state: AddContentState;
  /** contentOfAddState(state): exactly what the form would send to submitIdea. */
  content: IdeaContent;
  collection: IdeaCollection;
  variants: string[] | undefined;
  draftId: string | undefined;
}

/**
 * The body as the add form's fields (idea-handoff AddContentState), then the form's own content rule
 * (idea-edit contentOfAddState) — so the idea is exactly the one the form would file. Per format:
 *   SHORT    question, answer, caseSensitive?          CLOZE    question (with {{…}} around each blank)
 *   NUMERIC  question, answer (the value), tolerance? (default 0), unit?
 *   MCQ      options, answer (the right option's text)  LIST     question, listItems    ORDER question, orderItems (true order)
 *   FORMULA  question, answer (mathjs or LaTeX)
 * A format-specific field on another format is refused (CONTENT_KEYS); `question` or `answer` where the format has
 * no place for it is ignored. Incomplete fields answer the editor's reason (cleanEditContent).
 */
export function ideaRequestOf(body: Record<string, unknown>): IdeaRequest {
  onlyKeys(body, IDEA_KEYS);
  const type = formatOfAppType(body.type);
  if (!type) bad("type must be one of SHORT, CLOZE, NUMERIC, MCQ, LIST, ORDER or FORMULA.");
  const used = FORMAT_KEYS[type];
  for (const k of CONTENT_KEYS) if (!used.includes(k) && !absent(body[k])) bad(`${k} isn't used by a ${appTypeOf(type)} idea.`);

  const s: AddContentState = { ...EMPTY_ADD_CONTENT, type, listItems: ["", ""], orderItems: ["", ""], options: ["", ""], variants: [] };
  const question = optText(body.question, "question");
  const answer = type === "NUMERIC" ? optNumberText(body.answer, "answer") : optText(body.answer, "answer");
  switch (type) {
    case "SHORT":
      s.shortQuestion = question;
      s.shortAnswer = answer;
      s.shortCaseSensitive = boolOf(body.caseSensitive, "caseSensitive") === true;
      break;
    case "FORMULA":
      s.formulaQuestion = question;
      s.formulaAnswer = answer;
      break;
    case "CLOZE":
      s.clozeText = question;
      break;
    case "LIST":
      s.listPrompt = question;
      s.listItems = optRows(body.listItems, "listItems");
      break;
    case "ORDER":
      s.orderPrompt = question;
      s.orderItems = optRows(body.orderItems, "orderItems");
      break;
    case "NUMERIC":
      s.numericPrompt = question;
      s.numericValue = answer;
      s.numericTolerance = absent(body.tolerance) ? "0" : optNumberText(body.tolerance, "tolerance");
      s.numericUnit = optText(body.unit, "unit");
      break;
    case "MULTI": {
      s.options = optRows(body.options, "options");
      // The form always has a right option marked; the app names it by its text (the form's correctIndex is its row).
      const right = answer.trim();
      if (!right) bad("Mark which option is right: send its text as answer.");
      const at = s.options.findIndex((o) => o.trim() === right);
      if (at < 0) bad("answer must be one of the options.");
      s.correctIndex = at;
      break;
    }
  }
  const content = contentOfAddState(s);
  if (!content) {
    const why = cleanEditContent(rawContentOf(s));
    bad(why.ok ? IDEA_INCOMPLETE : why.error);
  }

  let variants: string[] | undefined;
  if (!absent(body.variants)) {
    if (!variantsAllowed(type)) bad(`variants aren't used by a ${appTypeOf(type)} idea.`);
    if (!Array.isArray(body.variants) || !body.variants.every((v) => typeof v === "string")) bad("variants must be a list of text.");
    if (body.variants.length > VARIANTS_MAX || body.variants.some((v: string) => v.length > VARIANT_MAX_CHARS)) bad(`At most ${VARIANTS_MAX} other wordings, each at most ${VARIANT_MAX_CHARS} characters.`);
    variants = [...(body.variants as string[])];
  }
  let collection: IdeaCollection = "BOOK";
  if (!absent(body.collection)) {
    const c = IDEA_COLLECTIONS.find((x) => x.value === body.collection);
    if (!c) bad("collection must be BOOK, ACTIONABLE or PROPOSAL.");
    collection = c.value;
  }
  const draftId = absent(body.draftId) ? undefined : idOf(body.draftId, "draftId");
  return { state: s, content, collection, variants, draftId };
}

/** A filed idea's placement in the form's own words (AddIdeaForm's created banner). */
function placementOf(res: Extract<SubmitIdeaResult, { status: "created" }>): string {
  if (res.classification === "NOVELTY") return `Opened a new topic, ${res.domainName}, in ${res.fieldName}.`;
  if (res.classification === "MANUAL") return `Filed in ${res.domainName}, as you chose.`;
  return `Filed beside its neighbours in ${res.domainName} (${res.fieldName}).`;
}

export const IDEA_MERGED_LINE = "You already have this one. It was folded into the existing idea, which gains an endorsement. Nothing new was created, so nothing is paid.";
export const IDEA_DUPLICATE_LINE = "Something close is already here, so nothing was saved. Link it or enrich it from Write a card on the web.";

/**
 * submitIdea's answer for the app: created (filed, paid `points` review points), merged (folded into the idea it
 * matched: nothing created, nothing paid) or duplicate (the form's "Something close is already here": nothing written;
 * the web offers Link or Enrich). `ideaId` is the new idea, or the existing one it matched.
 */
export function ideaResultOf(res: Exclude<SubmitIdeaResult, { status: "error" }>, content: IdeaContent) {
  const stored = encodeIdeaContent(content);
  const own = displayQuestion(stored.questionType, stored.question);
  if (res.status === "created") {
    return {
      status: "created" as const,
      ideaId: res.ideaId,
      title: res.decision.node_data?.title?.trim() || own,
      field: res.fieldName,
      domain: res.domainName,
      points: res.points,
      line: res.variants?.error ? `${placementOf(res)} ${res.variants.error}` : placementOf(res),
    };
  }
  const id = res.status === "merged" ? res.targetIdeaId : res.matchedIdeaId;
  const match = res.decision.verdict.match && res.decision.verdict.match.id === id ? res.decision.verdict.match : null;
  return {
    status: res.status === "merged" ? ("merged" as const) : ("duplicate" as const),
    ideaId: id,
    title: match?.title?.trim() || match?.prompt || own,
    field: match?.fieldName ?? null,
    domain: match?.domainName ?? null,
    points: 0,
    line: res.status === "merged" ? IDEA_MERGED_LINE : IDEA_DUPLICATE_LINE,
  };
}
