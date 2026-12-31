"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { createPortal } from "react-dom";
import {
  createFromCapture,
  createManyFromCapture,
  loadCaptureVocabulary,
  recaptureFromCapture,
  undoWeightCapture,
  type CaptureAim,
  type CaptureErrorCode,
  type CaptureManyResult,
  type CaptureResult,
  type CapturedItem,
} from "@/app/actions/capture";
import { undoCapture, undoCompletion } from "@/app/actions/tasks";
import { MAX_CAPTURE_CHARS, MAX_NOTE_LINE_CHARS, NOTE_PREFIX, isCaptureHotkey, isNoteLine, parseCapture, shiftReverted, splitIdeaLine, type CaptureSpan } from "@/lib/capture-parse";
import { NOTE_MAX_CHARS } from "@/lib/note-card";
import { PEOPLE_TITLE, needsPeople } from "@/lib/mind-support";
import { markHardDay } from "@/lib/hard-day";
import { todayKey, type DayKey } from "@/lib/life-day";
import type { CaptureToken, ParsedCapture } from "@/lib/life-types";
import { normTitleOf } from "@/lib/life-lexicon";
import { mark } from "@/lib/celebrate";
import { presentAll } from "@/components/celebrate/stage";
import { playLevel } from "@/components/reward/moments";
import { MODAL_OPEN_SELECTOR } from "@/lib/shortcuts";
import { SHEET_DRAFT_CLEARED_EVENT, writeIdeaHandoff, type SheetDraftCleared } from "@/lib/idea-handoff";
import { writeAimHandoff } from "@/lib/roadmap-handoff";
import type { AimPrompt } from "@/lib/roadmap-invite";
import { AIM_MAX } from "@/lib/roadmap-types";
import { useWordComplete, WordHintBar } from "@/components/WordComplete";
import type { WordModelWire } from "@/lib/word-model";
import { useAutocorrect } from "@/components/useAutocorrect";
import { IconButton } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { dismissToast, getToasts, pushToast, subscribeToasts } from "@/components/ui/toast-store";
import { People } from "@/components/mind/People";
import "@/components/mind/people.css";
import { CaptureChips } from "./CaptureChips";
import { StatusLine, TOAST_MS, TOAST_SHORT_MS, dockToastOf, toastSentence, type Toast } from "./CaptureToast";
import { captureModeOf, workSectionOf } from "@/components/shell/nav";
import { workBoardIdOf } from "@/lib/work-boards";
import { proofLaunchDay, proofOn } from "@/lib/proof";
import { CAPTURE_EVENT, CAPTURED_EVENT, type CaptureRequest } from "./events";
import { InsertRow, SuggestRow, type Suggestion } from "./InsertRow";
import { JustAdded } from "./JustAdded";
import { PastePreview } from "./PastePreview";
import { useKeyboardInset, useMediaQuery } from "./capture-hooks";
import { PENDING_STALE_MS, mayRetryNow, queueDue, queueSettle, queueWake } from "./capture-queue";
import { addPending, dropPending, readDraft, readPending, readVocabCache, writeDraft, writeVocabCache } from "./capture-store";
import {
  ADD_TASK_LABEL,
  PEOPLE_NEXT,
  asTyped,
  CAPTURE_OPEN_HASH,
  EDIT_BUSY_NOTE,
  EDIT_GONE,
  EDIT_TOO_LATE,
  KEEP_NOTE_LABEL,
  KEY_HINT,
  LEGEND,
  MAKE_TASK_LABEL,
  NOTE_PLACEHOLDER,
  NOTE_SAVE_LABEL,
  NOT_STORED_NOTE,
  READS_AS_NOTE_LINE,
  TASK_TOO_LONG,
  WORK_LEGEND,
  WORK_TASK_TOO_LONG,
  POCKET_PLACEHOLDER,
  captureExampleOf,
  POCKET_WAIT_MS,
  TOUCH_HINT,
  TOUCH_NOTE_HINT,
  addedAnnouncement,
  addedReducer,
  tickedAnnouncement,
  dockToastChoice,
  applyInsert,
  caretContext,
  caretPrefix,
  caretWord,
  duplicateOf,
  canEditEntry,
  editFill,
  editRefusalNote,
  enterAction,
  goalInsertText,
  goalSuggestions,
  historyOnClose,
  historyOnOpen,
  historyOnPop,
  insertedNote,
  isUndoCaptureKey,
  keptAnnouncement,
  menuNote,
  mustFixInserts,
  mustGate,
  nextLineOf,
  nextPruneAt,
  noteLineOf,
  noteViewOf,
  openingLineOf,
  overCapNote,
  pendingDayNote,
  primaryAction,
  readCaptureFragment,
  readsAsNote,
  recentChips,
  replaceCaretWord,
  replacingOf,
  pasteTooLongNote,
  pastedTooLong,
  splitPastedLines,
  stampLine,
  submitAllowed,
  tagSuggestions,
  tickMatchOf,
  tickWantsRefresh,
  TICK_TAKEN_BACK,
  toInboxLine,
  undoGoneCopy,
  unsentLabel,
  unsentSavedCopy,
  vocabOnOpen,
  vocabPriceable,
  vocabRefreshDecision,
  vocabStale,
  VOCAB_FRESH_MS,
  VOCAB_IDLE_MS,
  VOCAB_REFRESH_DELAY_MS,
  WEIGHT_UNIT_EVENT,
  type AddedEntry,
  type CloseReason,
  type EnterSource,
  type Insert,
  type InsertMenu,
  type PendingLine,
  type ReplacingState,
  type VocabCache,
} from "./capture-ui";
import { pushEscapeLayer, trapTab } from "./layers";
import {
  AIM_LONG_GOAL_NOTE,
  MAKE_IT_AN_AIM,
  aimActionOf,
  aimCaptureOf,
  aimChipLabel,
  aimCounterOf,
  aimHandoffOf,
  aimPrefixSpan,
  aimPromptOnOpen,
  aimRewriteOf,
  isCaptureAim,
  isCaptureAimPrompt,
  isLongGoalLine,
  offersAim,
  type AimCapture,
} from "./aim-capture";
import type { WeightUnit } from "@/lib/weight";
import {
  WEIGHT_PRIMARY,
  WEIGHT_UNDO_UNAVAILABLE,
  WEIGH_IN_NOT_AN_EDIT,
  mayBeWeighIn,
  weighInOf,
  weighInOutOfRange,
  weightChipLabel,
  weightRangeBlocked,
  weightRangeNote,
  weightUndoneCopy,
} from "./weight-capture";

/**
 * The capture sheet, mounted once in the root layout: one large text, one
 * full-width button, one quiet line saying what a save does, and the last
 * thing saved with its Undo.
 *
 * It writes a task line or a note (`writing`). On the Ideas pages it starts
 * as a note: no prefix, nothing parsed, nothing asked; the line travels with
 * the parser's own 'idea: ' in front (capture-ui noteLineOf) and is kept
 * whole. Anywhere else a line that reads like a note (readsAsNote) is kept
 * as one by Enter, with 'Add as task' beside it, and any plain task offers
 * 'Keep as note'. One tap, never a question.
 *
 * The whole point is friction: on a desktop a task is one key, the line,
 * and Enter; on the phone it is the tab bar's +, the home-screen shortcut
 * (/today?capture=task), a '#capture=' link, the line, and the keyboard's
 * own action key. Nothing is required but the words. The line is read as
 * it is typed and shown back as quiet chips, and any chip that guessed
 * wrong is one tap from being plain text again. The grammar can be tapped
 * too: the row above the line adds a day, a schedule, a Must, an estimate,
 * a goal, the Inbox mark or the idea prefix.
 *
 * On a phone the keyboard's action key saves and STAYS (burst capture):
 * three lines cost one keyboard rise, and Add (or Done, on an empty line)
 * closes. Each saved line joins 'Added here' with Edit and Undo for ten
 * minutes; Edit refills the exact line that was sent and saves the change
 * over it (recaptureFromCapture). The toast names where every capture went
 * in the board's own words, and says so honestly when a tick did not go
 * through or a Must had no day.
 *
 * Saving never waits on the server. A line is written to local storage
 * first and forgotten only when the server confirms it; a lost or offline
 * send, or a database that could not be reached, is queued and retries on
 * its own for as long as it takes (capture-queue.ts), with the
 * line's nonce as the capture key, so a retry finds the row an earlier send
 * wrote instead of writing a second. A line only retries on its own on the
 * life day it was captured (the server reads 'tmr' and a done-now tick
 * against the day it arrives); another day's waits for a manual Retry (a note
 * has no day to misread and goes any day). A pasted list becomes one task per
 * line after a preview, or one note. While an edit of a
 * line is on its way, that line's Edit and Undo wait for it.
 *
 * The board's 'just added' flash plays behind the open sheet's scrim, so
 * while the sheet is open the last capture is held and announced to the
 * board (CAPTURED_EVENT) when it closes.
 *
 * On the Fold's cover screen the sheet is a column pinned to the top of
 * the keyboard: the text gives way first (it scrolls), then the region under
 * it (chips, unsent lines, a paste), so the button never leaves the thumb. Back closes the sheet on a phone (one hash-only
 * history entry). The sheet and its scrim are portalled to <body> (never
 * inside <main>, whose @container would trap a fixed layer), under one
 * [data-capture-ui] marker so the review card can tell a tap meant for the
 * sheet from one meant for it.
 *
 * A done-now line that names a row on today's Board ('x gym 45m' with a Gym
 * habit due: blueprint P6, D33) shows the chip 'Ticks: Gym (Habits)', and the
 * primary reads 'Tick it': the server ticks that row and saves nothing new.
 * One tap on the chip turns the line back into a new task (sent `asNew`, on
 * every retry too). Its 'Added here' row has no Edit, and its Undo takes the
 * tick back (undoCompletion), never the row.
 *
 * A weigh-in line ('weight 72.4', 'w 160 lb yesterday': weight-capture.ts)
 * is logged as that day's reading, never saved as a task: one chip, 'Log
 * weight', a toast with Undo and a View link to Train, no Edit, no board
 * flash and no celebration (a record, not a reward).
 *
 * An aim line ('aim: hold a conversation in Japanese': aim-capture.ts,
 * roadmap-rev4 F-R4-7) is never saved as a task: one chip, 'Aim → roadmap
 * form', and the primary (and Enter) reads 'Open the aim form'. It writes
 * the aim handoff (sessionStorage, never a URL) and navigates; the line
 * stays in the sheet until an intake that took its aim saves, and the form
 * then clears it (clearSheetDraftIf, the idea pattern; an open draft saved
 * without its 'Use it' keeps the line). Its chip keeps the line as text (a
 * task). A long goal with no roadmap open offers 'Make it an aim', which
 * rewrites its prefix to 'aim: ', while set-an-aim suggestions are on and
 * not snoozed (the vocabulary's aimPrompt is 'ASK': the user's "Don't
 * suggest this", the Settings switch and a 4-week "Not now" quiet it here
 * too, decision 34). The Goal ▾ menu's 'New aim' puts 'aim: ' in front of
 * the line once a load has said no roadmap is open (a tool the user opens,
 * so it reads the open roadmap only, never the prompt; not during an edit).
 * No key is added for any of them.
 *
 * A line about wanting to die or self-harm (mind-support.ts) shows people to
 * talk to in place of its chips, as Now's box does: Enter and the primary
 * save nothing, the words stay in the draft, and a tap on 'Keep as note' or
 * 'Add as task' saves them as they are typed (asTyped: no day, tick or goal).
 */

/** The dock key every capture toast shares: a new one replaces the last. */
const DOCK_KEY = "capture";
/** Auto-retried lines saved within this long are counted in one 'N unsent lines saved'. */
const UNSENT_SUMMARY_MS = 10_000;
const TITLE_MISSING = "Add a few words for the title — only dates and tags are left.";

const noopSubscribe = () => () => {};

/**
 * The line is a textarea so a long line wraps where it can be read, but Enter
 * never breaks it: a line break the key rule let through (a phone keyboard's
 * action key) submits the form instead, as a one-line input's Enter would.
 */
function onLineBreak(e: Event) {
  const type = (e as InputEvent).inputType;
  if (type !== "insertLineBreak" && type !== "insertParagraph") return;
  e.preventDefault();
  (e.target as HTMLTextAreaElement).form?.requestSubmit();
}

type Origin = "user" | "manual" | "auto" | "batch";

/** What the sheet is writing: a line ('auto': one that reads like a note is kept as one), a note, or a task the user asked for. */
type Writing = "auto" | "note" | "task";

interface Line {
  text: string;
  reverted: CaptureSpan[];
}

/** A line not confirmed yet: waiting to retry on its own, or failed for good (with the server's reason). */
interface Unsent extends PendingLine {
  state: "queued" | "failed";
  attempts: number;
  nextAt: number;
  error?: string;
  /** An edit refused as too late or gone: its row offers 'Save as new' instead of Retry. */
  code?: CaptureErrorCode;
}

/** Whether a line may be kept as a note instead: a plain task or habit on the personal Board, not an edit, an aim or a weigh-in. */
function mayBeNote(line: Line, read: ParsedCapture, ctx: { editing: boolean; work: boolean; day: DayKey; unit: WeightUnit }): boolean {
  if (ctx.editing || ctx.work || !line.text.trim()) return false;
  if ((read.kind !== "TASK" && read.kind !== "HABIT") || read.doneNow) return false;
  return aimCaptureOf(line.text, line.reverted) === null && weighInOf(line.text, line.reverted, ctx.day, ctx.unit) === null;
}

/** How large the words are drawn: large while there are few, reading size once there are many. */
function sizeOf(text: string): "l" | "m" | "s" {
  const lines = text.split("\n").length;
  if (text.length > 220 || lines > 5) return "s";
  return text.length > 90 || lines > 2 ? "m" : "l";
}

interface SheetVocab extends VocabCache {
  /** The ≈ price may be shown: the server's answer for today's life day, or a fresh cache of one. */
  priced: boolean;
  /** WordComplete's model: asked for at once by an idea line, and by the background refresh otherwise; null until a load brings it (the empty model when it could not be read). */
  words: WordModelWire | null;
  /**
   * Whether a roadmap is open (CaptureVocabulary.aim), from the last server
   * answer of this page load; never stored with the cached vocabulary, so
   * undefined (unknown) until a load brings it.
   */
  aim?: CaptureAim;
  /**
   * Whether set-an-aim suggestions may show (CaptureVocabulary.aimPrompt),
   * from a server answer: in memory only, like `aim`, and unknown again on an
   * opening once that answer is older than VOCAB_FRESH_MS (aimPromptOnOpen),
   * so a "no" tapped on /you or Today since is never contradicted.
   */
  aimPrompt?: AimPrompt;
}

interface Opening {
  id: number;
  openedAt: number;
  /** Lines sent in this opening. */
  sent: number;
  /** Titles confirmed for this opening, in the order they were added. */
  titles: string[];
  /** The capture ids behind `titles`, index for index: an edit of one replaces its title in place. */
  ids: string[];
  /** Edits sent in this opening of a line this opening already added: they change a row, they add none. */
  merged: number;
  failed: number;
  /** A save of this opening has settled. */
  saved: boolean;
  /** The background vocabulary refresh ran in this opening. */
  refreshed: boolean;
  /** P6 review: the list was read at once for a line that asks a tick (once an opening; the refresh after a save still runs). */
  tickRead?: boolean;
  /** The last capture this opening confirmed, for the dock's one-line toast on close. */
  last?: { id: string; notMust: boolean; update: boolean };
}

function randomSalt(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** A line stamped now, under a fresh nonce (for a line sent again as new). */
function stampNow(line: { text: string; reverted: CaptureSpan[] }, seq: number): PendingLine {
  return stampLine(line, seq, Date.now(), randomSalt());
}

/** The stored fields of a line, without the unsent row's own state. */
function pendingOf(line: PendingLine): PendingLine {
  return {
    text: line.text,
    reverted: line.reverted,
    nonce: line.nonce,
    at: line.at,
    ...(line.replaces ? { replaces: line.replaces } : {}),
    ...(line.day ? { day: line.day } : {}),
    ...(line.board ? { board: line.board } : {}),
    ...(line.asNew ? { asNew: true as const } : {}),
  };
}

/**
 * A line a previous page load never heard back about. Today's waits until it
 * is stale (it may still be in flight elsewhere), then retries on its own;
 * another day's goes to the failed list with its note and is never sent
 * automatically (capture-ui pendingDayNote).
 */
function restoredUnsent(p: PendingLine, today: DayKey): Unsent {
  const note = pendingDayNote(p, today);
  if (note) return { ...pendingOf(p), state: "failed", attempts: 0, nextAt: 0, error: note };
  return { ...pendingOf(p), state: "queued", attempts: 0, nextAt: p.at + PENDING_STALE_MS };
}

/** What a send's outcome does to the unsent list (capture-queue's schedule, plus the line itself). */
function settleUnsent(
  list: readonly Unsent[],
  line: PendingLine,
  outcome: "saved" | "refused" | "network",
  now: number,
  automatic: boolean,
  failure?: { error: string; code?: CaptureErrorCode }
): Unsent[] {
  const queued = list.filter((u) => u.state === "queued");
  const queue = queueSettle(queued, line.nonce, outcome, now, automatic);
  const rest = list.filter((u) => u.nonce !== line.nonce);
  const base = pendingOf(line);
  const q = queue.find((i) => i.nonce === line.nonce);
  if (q) return [...rest, { ...base, state: "queued", attempts: q.attempts, nextAt: q.nextAt }];
  if (outcome === "saved") return rest;
  return [...rest, { ...base, state: "failed", attempts: 0, nextAt: 0, error: failure?.error, ...(failure?.code ? { code: failure.code } : {}) }];
}

/**
 * dutyLaunchDay (M2, optional): the server's Duty launch day, for the Must
 * chip's stake. The browser sees only the code constant DUTY_LAUNCH_DAY; a
 * rehearsal server's XTNL_DUTY_LAUNCH_DAY reaches the chip only through this
 * prop, from a server component that has it (the root layout, with
 * dutyLaunchDay()). Absent: CaptureChips reads the constant itself, the same
 * value in production.
 */
export function QuickCapture({ dutyLaunchDay }: { dutyLaunchDay?: DayKey | null } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  // A work tab's page (/today/work/<id> and under it, work-boards.ts): its lines land on that tab's board. A board page
  // is the personal Board, or a work tab's Tasks (/today/work/<id>/tasks, the Office workspace's board, 2026-10-20);
  // on its Agenda, customers or orders the toast offers View instead.
  const workBoard = workBoardIdOf(pathname);
  const onToday = pathname === "/today" || (workBoard !== null && workSectionOf(pathname) === "tasks");
  /** The Train page shows the weight card: a weigh-in saved there refreshes it. */
  const onTrain = pathname === "/train";
  /** The Brain page lists the newest notes: one kept (or undone) there refreshes it. */
  const onLibrary = pathname === "/library";
  /** The opening screen holds today's list: an unsent line that lands there joins it. */
  const onNow = pathname === "/now";
  const isClient = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const [open, setOpen] = useState(false);
  const [day, setDay] = useState<DayKey>("");
  const [text, setText] = useState("");
  const [writing, setWriting] = useState<Writing>("auto");
  const [reverted, setReverted] = useState<CaptureSpan[]>([]);
  /** Chips tapped away, newest last, with the line as it was — Ctrl+Z brings one back while the line is unchanged. */
  const [revertHistory, setRevertHistory] = useState<{ span: CaptureSpan; text: string }[]>([]);
  const [caret, setCaret] = useState(0);
  const [vocab, setVocab] = useState<SheetVocab | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** A quiet note: 'Finish or clear the line first.', a link's text not used. */
  const [note, setNote] = useState<string | null>(null);
  // Lines a previous page load never heard back about are queued from the
  // first render (read once, on the client): a stale one goes at once, a
  // fresh one may still be in flight elsewhere, so it waits until it is stale.
  // A line from another life day is filed as failed instead (restoredUnsent).
  // Nothing renders from this before hydration ends (the portal waits for
  // the client), so the server's empty list never disagrees with it.
  const [unsent, setUnsent] = useState<Unsent[]>(() => {
    if (typeof window === "undefined") return [];
    const today = todayKey();
    return readPending().map((p) => restoredUnsent(p, today));
  });
  /** Edits in flight: nonce → the capture each replaces (with the unsent list, what locks Edit and Undo). */
  const [sendingEdits, setSendingEdits] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [toast, setToast] = useState<Toast | null>(null);
  const [toastHeld, setToastHeld] = useState(false);
  const [added, dispatchAdded] = useReducer(addedReducer, []);
  const [undoBusy, setUndoBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<{ oldId: string; title: string; norm: string } | null>(null);
  /** The text the Must gate last stopped on (block-once). */
  const [blocked, setBlocked] = useState<string | null>(null);
  /** P6: the title (normTitleOf) whose 'Ticks: …' chip was tapped: that line is saved as a new task, not a tick. */
  const [asNewNorm, setAsNewNorm] = useState<string | null>(null);
  const [menu, setMenu] = useState<InsertMenu | null>(null);
  const [feedsOpen, setFeedsOpen] = useState(false);
  /** A pasted list's preview; `asNew` (P6 review): the done-now lines turned back into new tasks, by index. */
  const [paste, setPaste] = useState<{ raw: string; lines: string[]; truncated: boolean; asNew?: boolean[] } | null>(null);
  /** 'Make it an aim' rewrote a long goal's line: the line before, and the line it made. The aim chip puts the goal back while the line is still that one. */
  const [aimRewrite, setAimRewrite] = useState<{ from: Line; to: string } | null>(null);
  const [coarse, setCoarse] = useState(false);
  const [pocket, setPocket] = useState(false);
  const [sentThisOpening, setSentThisOpening] = useState(0);
  const [live, setLive] = useState<{ key: number; text: string } | null>(null);
  const [, startTransition] = useTransition();

  const compact = useMediaQuery("(max-width: 599px)");
  const inset = useKeyboardInset(open);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLElement | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const restored = useRef(false);
  const seq = useRef(0);
  /** The line as it is right now, written by every edit (the save path reads it, never a stale render). */
  const lineRef = useRef<Line>({ text: "", reverted: [] });
  const writingRef = useRef<Writing>("auto");
  /** What an empty line goes back to: a note on the Ideas pages, a line elsewhere. */
  const baseWriting = useRef<"auto" | "note">("auto");
  /** False once this browser refused to store a line: a queued toast says so. */
  const storedRef = useRef(true);
  const pathRef = useRef(pathname);
  const openRef = useRef(false);
  const coarseRef = useRef(false);
  const onTodayRef = useRef(onToday);
  /** The work tab the sheet is open on (null: the personal Board): every line stamped now carries it. */
  const workBoardRef = useRef<string | null>(workBoard);
  const onTrainRef = useRef(onTrain);
  const onLibraryRef = useRef(onLibrary);
  const onNowRef = useRef(onNow);
  const insetRef = useRef(0);
  /** The toast this sheet has in the dock, and the state key it shows. */
  const dockRef = useRef<{ id: number; key: number } | null>(null);
  /** Lines on their way to the server: never sent twice at once. */
  const inFlight = useRef<Set<string>>(new Set());
  const unsentRef = useRef<Unsent[]>([]);
  const addedRef = useRef<AddedEntry[]>([]);
  const toastRef = useRef<Toast | null>(null);
  const vocabRef = useRef<SheetVocab | null>(null);
  const vocabLoading = useRef(false);
  const openingRef = useRef<Opening>({ id: 0, openedAt: 0, sent: 0, titles: [], ids: [], merged: 0, failed: 0, saved: false, refreshed: false });
  /** Which opening sent each line. */
  const openingOf = useRef<Map<string, number>>(new Map());
  /** Lines saved past the Must gate's second press: their toast says 'not a Must'. */
  const notMustRef = useRef<Set<string>>(new Set());
  const lastSubmitAt = useRef(0);
  const composingRef = useRef(false);
  const lastComposingEnterAt = useRef(0);
  const submitAfterComposition = useRef(false);
  const pushedRef = useRef(false);
  const pendingCaret = useRef<number | null>(null);
  const autoSaved = useRef({ count: 0, at: 0 });
  const pocketTimer = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);
  const showListRequest = useRef(false);
  const ideaModeRef = useRef(false);
  /** The line is an aim line (its button names the open roadmap), and the line wants to know whether a roadmap is open at all (an aim line or a long goal). */
  const aimLineRef = useRef(false);
  const aimWantedRef = useRef(false);
  /** A long goal: 'Make it an aim' also needs to know whether set-an-aim suggestions may show. */
  const aimPromptWantedRef = useRef(false);
  /** P6 review: the line asks a tick and the list is not today's and fresh: it is read again at once (tickWantsRefresh). */
  const tickRefreshRef = useRef(false);
  const menuRef = useRef<InsertMenu | null>(null);
  /** Captures an edit is on its way to replace (replacingOf), for handlers that run later. */
  const replacingRef = useRef<ReadonlyMap<string, string>>(new Map());
  /** The last capture confirmed while the sheet was open: the board flashes it once the sheet closes. */
  const heldCaptured = useRef<CapturedItem | null>(null);
  /** When the line last became empty (null while it has text): the refresh waits for a pause on a phone. */
  const emptySince = useRef<number | null>(null);
  // Handlers that callbacks, listeners, timers and the dock call later: always the latest (set after each render).
  const flushRef = useRef<(all: boolean) => void>(() => {});
  const considerRef = useRef<() => void>(() => {});

  // On a work tab '#side' is never taken (P31: the server reads the line the same way), so its chips say so.
  const onWork = workBoard !== null;
  const noteOn = writing === "note";
  const parsed = useMemo(() => {
    if (!open || !day) return null;
    if (noteOn) return parseCapture(text, { today: day, reverted, mode: "IDEA" });
    return parseCapture(text, { today: day, reverted, work: onWork });
  }, [open, day, text, reverted, onWork, noteOn]);
  const ideaMode = parsed?.mode === "IDEA";
  const heavy = useMemo(() => open && (paste ? paste.lines.some((l) => needsPeople(l)) : needsPeople(text)), [open, paste, text]);
  const heavyRef = useRef(false);
  useEffect(() => {
    heavyRef.current = heavy;
  }, [heavy]);
  /**
   * An 'aim: …' line (aim-capture aimCaptureOf), read before the parse: it
   * opens the aim form instead of saving. Never while an edit of a saved line
   * is open (an edit replaces a task row) or over a paste preview.
   */
  const aimCap = useMemo(() => (open && day && !noteOn && !editing && !paste ? aimCaptureOf(text, reverted) : null), [open, day, noteOn, editing, paste, text, reverted]);
  const longGoal = !aimCap && !editing && !paste && isLongGoalLine(parsed);
  // The Goal ▾ menu's 'New aim' shows only with no roadmap open (known), so an open Goal menu asks too.
  const aimWanted = !!aimCap || longGoal || (menu === "goal" && !editing);
  /**
   * P6 review: the 'Ticks: …' chip is offered only from a list that is today's and fresh (the ≈ price's own rule), and
   * the line whose chip was tapped is the one saved as a new task (asNewNorm, cleared with the line).
   */
  const tickFresh = !!vocab && vocab.day === day && vocab.priced;
  const asNewHere = asNewNorm !== null && !!parsed && asNewNorm === normTitleOf(parsed.title);
  // A pasted list's done-now lines preview their ticks from the same list, so it is read again for them too.
  const pasteAsksTick = useMemo(
    () => !!paste && !!day && !tickFresh && !onWork && paste.lines.some((l) => !pastedTooLong(l) && tickWantsRefresh(parseCapture(l, { today: day, work: onWork }), { fresh: false })),
    [paste, day, tickFresh, onWork]
  );
  const tickRefresh = open && !aimCap && (paste ? pasteAsksTick : tickWantsRefresh(parsed, { fresh: tickFresh, editing: !!editing, work: onWork, asNew: asNewHere }));
  /** A bare weigh-in number is read in the user's unit (from the vocabulary; 'kg' until it loads). The server reads it the same way. */
  const weightUnit: WeightUnit = vocab?.weightUnit ?? "kg";
  const weighIn = useMemo(() => (open && day && !noteOn ? weighInOf(text, reverted, day, weightUnit) : null), [open, day, noteOn, text, reverted, weightUnit]);
  const weightOut = useMemo(
    () => (open && day && !noteOn && !weighIn ? weighInOutOfRange(text, reverted, day, weightUnit) : null),
    [open, day, noteOn, text, reverted, weightUnit, weighIn]
  );
  // An edit queued, failed or in flight locks its capture's Edit and Undo (C1: never two rows).
  const replacing = useMemo(() => {
    const lines: { replaces?: string; state: ReplacingState }[] = unsent.map((u) => ({ replaces: u.replaces, state: u.state }));
    for (const oldId of sendingEdits.values()) lines.push({ replaces: oldId, state: "sending" });
    return replacingOf(lines);
  }, [unsent, sendingEdits]);

  useLayoutEffect(() => {
    onTodayRef.current = onToday;
    pathRef.current = pathname;
    workBoardRef.current = workBoard;
    onTrainRef.current = onTrain;
    onLibraryRef.current = onLibrary;
    onNowRef.current = onNow;
    insetRef.current = inset;
    unsentRef.current = unsent;
    addedRef.current = added;
    toastRef.current = toast;
    vocabRef.current = vocab;
    ideaModeRef.current = ideaMode;
    aimLineRef.current = !!aimCap;
    aimWantedRef.current = aimWanted;
    aimPromptWantedRef.current = longGoal;
    tickRefreshRef.current = tickRefresh;
    menuRef.current = menu;
    replacingRef.current = replacing;
  });

  // ── The line ────────────────────────────────────────────────────────────

  /** Set at once, like the line itself: a save reads it before the next render. */
  const chooseWriting = useCallback((next: Writing) => {
    writingRef.current = next;
    setWriting(next);
  }, []);

  const setLine = useCallback((next: string, spans: CaptureSpan[]) => {
    const wasEmpty = !lineRef.current.text.trim();
    lineRef.current = { text: next, reverted: spans };
    if (next.trim()) emptySince.current = null;
    else if (!wasEmpty || emptySince.current === null) emptySince.current = Date.now();
    // P6 review: the chip's 'a new task' was this line's choice, so it ends with the line (emptied, saved or replaced).
    if (!next.trim()) setAsNewNorm(null);
    // So was 'Make it a task'.
    if (!next.trim() && writingRef.current === "task") chooseWriting(baseWriting.current);
    setText(next);
    setReverted(spans);
  }, [chooseWriting]);

  /** The line as it is stored and sent: a note goes behind its prefix. */
  const wireLine = useCallback((): Line => {
    const line = lineRef.current;
    return writingRef.current === "note" && line.text.trim() ? noteLineOf(line) : line;
  }, []);

  const announce = useCallback((message: string) => {
    if (!message) return;
    setLive((cur) => ({ key: (cur?.key ?? 0) + 1, text: message }));
  }, []);

  /**
   * Every edit goes through here, so a reverted chip follows its words as the
   * line changes around them. The line is kept in NFC (the parser's Vietnamese
   * patterns are written in it), but never mid-composition: rewriting the
   * value under an IME breaks the word being composed. A task stays one line:
   * a line break that slips in (a keyboard that ignores the Enter rule)
   * becomes a space. A note keeps its line breaks.
   */
  const onLineChange = (input: string) => {
    const prev = lineRef.current;
    const auto = writingRef.current === "auto" && workBoardRef.current === null && !editing;
    const wasNote = auto && readsAsNote(prev.text);
    const keepsBreaks = writingRef.current === "note" || isNoteLine(input) || wasNote;
    const raw = !keepsBreaks && /[\r\n]/.test(input) ? input.replace(/\r?\n/g, " ") : input;
    const next = composingRef.current ? raw : raw.normalize("NFC");
    setLine(next, shiftReverted(prev.text, next, prev.reverted));
    setError(null);
    setNote(null);
    if (needsPeople(next)) {
      if (!needsPeople(prev.text)) announce(PEOPLE_TITLE);
    } else if (auto && !wasNote && readsAsNote(next)) announce(READS_AS_NOTE_LINE);
  };

  const autocorrect = useAutocorrect(onLineChange, true, "task");
  /**
   * Word completion on idea and task lines alike. Not over a paste, a
   * weigh-in or an aim line (no slot), and on a task line not while the
   * caret word is a '^goal' or '#tag' (their own suggestions), the line is
   * empty (Recent) or a ▾ menu is open: the strip takes the insert row's
   * slot only while it has a word to offer.
   */
  const wordsOn = open && !paste && !weighIn && !aimCap && (ideaMode || (menu === null && caretContext(text, caret) === null));
  /** The word choices are sent only between lines: no save in flight, and the line empty or the sheet closed (a save goes first). */
  const wordsMayFlush = useCallback(() => inFlight.current.size === 0 && (!openRef.current || !lineRef.current.text.trim()), []);
  const {
    registerField,
    suggestions: wordHints,
    accept: acceptWord,
    bind: completeBind,
    visible: hintsVisible,
    flush: flushWords,
  } = useWordComplete(vocab?.words ?? null, { enabled: wordsOn, mayFlush: wordsMayFlush });

  const setInput = useCallback(
    (el: HTMLTextAreaElement | null) => {
      inputRef.current?.removeEventListener("beforeinput", onLineBreak);
      inputRef.current = el;
      el?.addEventListener("beforeinput", onLineBreak);
      registerField(el);
    },
    [registerField]
  );

  /** The text grows with its words until the sheet is full (capture.css), then scrolls. */
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const top = el.scrollTop;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
    el.scrollTop = top;
  }, [text, open, compact, paste]);

  /** Focus back on the line; `caretAt` places the caret now, or once the new value is in the DOM. */
  const focusInput = useCallback((caretAt?: number) => {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (caretAt === undefined) return;
    if (el.value === lineRef.current.text) el.setSelectionRange(caretAt, caretAt);
    else pendingCaret.current = caretAt;
  }, []);

  // The caret goes where an insert or a fill asked, once the value is in the DOM.
  useLayoutEffect(() => {
    const at = pendingCaret.current;
    const el = inputRef.current;
    if (at === null || !el) return;
    pendingCaret.current = null;
    const c = Math.min(at, el.value.length);
    el.setSelectionRange(c, c);
  }, [text, open]);

  // Kept in local storage until the server confirms, so nothing typed is
  // lost to a closed tab. Not before the stored draft has been read back,
  // or the first render's empty line would overwrite it.
  useEffect(() => {
    if (!restored.current) return;
    writeDraft(writing === "note" && text.trim() ? noteLineOf({ text, reverted }) : { text, reverted });
  }, [text, reverted, writing]);

  // ── Toasts ──────────────────────────────────────────────────────────────

  /** A new toast starts its own clock, even if the pointer was resting on the old one. */
  const showToast = useCallback(
    (next: Toast, say?: string | false) => {
      setToastHeld(false);
      setToast(next);
      // The open sheet speaks through its live region (the dock has its own role=status).
      if (!openRef.current || say === false || next.kind === "working") return;
      announce(say ?? toastSentence(next, !onTodayRef.current));
    },
    [announce]
  );

  // ── Vocabulary: cached, refreshed in the background, never ahead of a save ──

  const loadVocab = useCallback((withWords: boolean) => {
    if (vocabLoading.current) return;
    vocabLoading.current = true;
    loadCaptureVocabulary(withWords ? { words: true } : undefined)
      .then((v) => {
        const cache: VocabCache = { day: v.day, goals: v.goals, recent: v.recent, rawBefore: v.rawBefore, active: v.active, ...(v.weightUnit ? { weightUnit: v.weightUnit } : {}), at: Date.now() };
        writeVocabCache(cache);
        // The open roadmap and the suggestions prompt ride only in memory (the stored cache never holds them): unknown when the server could not read them.
        const aim = isCaptureAim(v.aim) ? v.aim : undefined;
        const aimPrompt = isCaptureAimPrompt(v.aimPrompt) ? v.aimPrompt : undefined;
        setVocab((prev) => ({ ...cache, priced: true, words: withWords ? v.words : (prev?.words ?? null), aim, aimPrompt }));
      })
      .catch(() => {
        /* the sheet still captures; the chips say 'priced on save' */
      })
      .finally(() => {
        vocabLoading.current = false;
      });
  }, []);

  /**
   * Starts the background refresh when the scheduler allows (capture-ui
   * vocabRefreshDecision) — never while a save is in flight, because Next
   * runs a client's actions one at a time and the save would queue behind
   * it, and on an open phone sheet only once the line has been empty for a
   * pause (or on close). The player's words (WordComplete) come at once for
   * an idea line; for task lines they ride the refresh (no words yet counts
   * as stale), so they never go ahead of a save.
   */
  const considerVocab = useCallback(() => {
    if (inFlight.current.size > 0) return;
    const o = openingRef.current;
    const now = Date.now();
    const v = vocabRef.current;
    if (openRef.current && ideaModeRef.current && !v?.words) {
      o.refreshed = true;
      loadVocab(true);
      return;
    }
    // An aim line's button names the open roadmap: asked at once, as an idea
    // line's words are (an aim line saves nothing, so no save waits on it);
    // once per opening, so a read that failed is not asked again and again.
    if (openRef.current && aimLineRef.current && v?.aim === undefined && !o.refreshed) {
      o.refreshed = true;
      loadVocab(false);
      return;
    }
    // P6 review: a line that asks a tick over a list that is not today's and fresh: read at once, so its 'Ticks: …'
    // chip (or none) is the server's before Enter; once per opening, beside the refresh after a save (which still runs,
    // so a burst's next line reads the board after this one's tick).
    if (openRef.current && tickRefreshRef.current && !o.tickRead) {
      o.tickRead = true;
      loadVocab(false);
      return;
    }
    const since = emptySince.current;
    const decision = vocabRefreshDecision({
      now,
      openedAt: o.openedAt,
      savesInFlight: inFlight.current.size,
      savedThisOpening: o.saved,
      refreshedThisOpening: o.refreshed,
      // A long goal wants to know whether a roadmap is open and whether suggestions may show
      // ('Make it an aim'): until a load has said so, the vocabulary counts as stale, under the
      // same rules that keep saves first.
      stale: vocabStale(v, todayKey(), now) || (aimWantedRef.current && v?.aim === undefined) || (aimPromptWantedRef.current && v?.aimPrompt === undefined) || !v?.words,
      coarseOpen: openRef.current && coarseRef.current,
      lineEmpty: !lineRef.current.text.trim(),
      emptyForMs: since === null ? 0 : now - since,
    });
    if (decision === "start") {
      o.refreshed = true;
      loadVocab(!v?.words);
    } else if (decision === "wait" && openRef.current && coarseRef.current && since !== null) {
      // An empty line on a phone: ask again once the pause is long enough.
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(
        () => {
          idleTimer.current = null;
          considerRef.current();
        },
        Math.max(0, since + VOCAB_IDLE_MS - now) + 50
      );
    }
  }, [loadVocab]);

  // The unit was switched on Train (capture-store saveWeightUnit): bare weigh-in numbers read in it from now on, as the server reads them.
  useEffect(() => {
    const onUnit = (e: Event) => {
      const unit = (e as CustomEvent<unknown>).detail;
      if (unit !== "kg" && unit !== "lb") return;
      if (vocabRef.current) vocabRef.current = { ...vocabRef.current, weightUnit: unit };
      setVocab((v) => (v && v.weightUnit !== unit ? { ...v, weightUnit: unit } : v));
    };
    window.addEventListener(WEIGHT_UNIT_EVENT, onUnit);
    return () => window.removeEventListener(WEIGHT_UNIT_EVENT, onUnit);
  }, []);

  // An idea line asks for the words as soon as it is one (and again once a refresh in the way has landed).
  useEffect(() => {
    if (open && ideaMode && !vocab?.words) considerVocab();
  }, [open, ideaMode, vocab, considerVocab]);

  // P6 review: a line that asks a tick reads the list again at once when it is not today's and fresh.
  useEffect(() => {
    if (tickRefresh) considerVocab();
  }, [tickRefresh, considerVocab]);

  // An aim line or a long goal asks whether a roadmap is open (and a long goal whether suggestions may show), when no load has said so yet.
  useEffect(() => {
    if (open && ((aimWanted && vocab?.aim === undefined) || (longGoal && vocab?.aimPrompt === undefined))) considerVocab();
  }, [open, aimWanted, longGoal, vocab, considerVocab]);

  // An open phone sheet whose line has just emptied (or opened empty): the refresh may go once it stays empty.
  const lineEmpty = !text.trim();
  useEffect(() => {
    if (!open || !coarse || !lineEmpty) return;
    const since = emptySince.current ?? Date.now();
    const t = window.setTimeout(() => considerRef.current(), Math.max(0, since + VOCAB_IDLE_MS - Date.now()) + 50);
    return () => window.clearTimeout(t);
  }, [open, coarse, lineEmpty]);

  // ── Saving ──────────────────────────────────────────────────────────────

  /** 'Kept on this device': the line waits here and sends itself. `unavailable`: the server answered, its database did not. */
  const showQueued = (unavailable: boolean) => {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    showToast({ kind: "queued", key: ++seq.current, offline, unavailable, stored: storedRef.current });
  };

  /** What a send's answer does: the list, the queue, the toast, the board. */
  const settle = (line: PendingLine, origin: Origin, res: CaptureResult<CapturedItem> | null) => {
    const now = Date.now();
    const automatic = origin === "auto";
    const o = openingRef.current;
    const ofOpening = openingOf.current.get(line.nonce);
    const mine = ofOpening === o.id;
    if (mine) o.saved = true;
    const notMust = notMustRef.current.delete(line.nonce);

    if (res && res.ok) {
      const item = res.value;
      dropPending(line.nonce);
      openingOf.current.delete(line.nonce);
      setUnsent((list) => settleUnsent(list, line, "saved", now, automatic));
      const update = !!line.replaces;
      const entry: AddedEntry = { key: line.nonce, item, line: { text: line.text, reverted: line.reverted }, at: line.at };
      if (update && item.replacedId && !item.oldKept) dispatchAdded({ type: "replace", oldId: item.replacedId, entry });
      else if (!(automatic && item.duplicate)) dispatchAdded({ type: "add", entry });
      if (mine) {
        // An edit of a line this opening added changes that line: 'N added' counts rows, not sends.
        const at = update && item.replacedId ? o.ids.indexOf(item.replacedId) : -1;
        if (at >= 0) {
          o.titles[at] = item.title;
          o.ids[at] = item.id;
        } else {
          o.titles.push(item.title);
          o.ids.push(item.id);
        }
        o.last = { id: item.id, notMust, update };
      }
      if (automatic) {
        if (!item.duplicate) {
          const a = autoSaved.current;
          a.count = now - a.at > UNSENT_SUMMARY_MS ? 1 : a.count + 1;
          a.at = now;
          const copy = unsentSavedCopy(a.count);
          if (copy) showToast({ kind: "unsent-saved", key: ++seq.current, text: copy });
        }
      } else if (origin === "batch") {
        // The batch says 'N added' once, when every line has answered.
      } else if (!openRef.current && mine && o.sent - o.merged >= 2) {
        showToast({ kind: "summary", key: ++seq.current, titles: [...o.titles], failed: o.failed });
      } else {
        // The live region says 'Added <title> → <where>. N added.' for a line of this opening (a weigh-in says its own
        // toast); a tick of the row the line named (P6) says what it ticked.
        const say = mine && !update && !item.duplicate && !item.weight ? (item.ticked ? tickedAnnouncement(item) : item.kind === "IDEA_DRAFT" ? keptAnnouncement(item.title, o.titles.length) : addedAnnouncement(item.title, item.where.label, o.titles.length)) : undefined;
        showToast({ kind: "added", key: ++seq.current, item, notMust, update }, say);
      }
      // A weigh-in is a record, not a reward and not a board row: no mark, no flash.
      if (!item.weight) {
        // Tier 0: a capture saved. In place, no flight (a capture pays nothing yet); the toast says it.
        void mark({ kind: "capture", id: `capture:${item.id}`, text: item.ticked ? `Ticked ${item.title}` : `Captured ${item.title}`, say: false });
        // The board flashes where it went. Behind the open sheet's scrim the flash would be spent
        // unseen (and the page scrolled under the modal), so it waits for the sheet to close.
        if (openRef.current) heldCaptured.current = item;
        else window.dispatchEvent(new CustomEvent<CapturedItem>(CAPTURED_EVENT, { detail: item }));
      }
      // P6 review: the Seals and Ascensions a tick of the named row crossed play as the board's tick's do (its T1s are
      // in place there; the server stored the rest unseen, so one not played here plays from the pending queue).
      if (item.ticked && item.celebrations) {
        presentAll(item.celebrations);
        playLevel(item.celebrations);
      }
    } else if (res === null || res.code === "unavailable") {
      // The network, or a database out of reach, not a refusal: queued, and it retries on its own until it is saved.
      setUnsent((list) => settleUnsent(list, line, "network", now, automatic));
      if (!automatic && origin !== "batch") showQueued(res !== null);
    } else {
      // The server said no: the line waits in the failed list with its reason.
      const tooLate = !!line.replaces && (res.code === "too-late" || res.code === "gone");
      if (mine) o.failed += 1;
      setUnsent((list) => settleUnsent(list, line, "refused", now, automatic, { error: res.error, code: tooLate ? res.code : undefined }));
      if (!automatic && origin !== "batch") {
        if (tooLate) showToast({ kind: "too-late", key: ++seq.current, nonce: line.nonce, message: res.code === "gone" ? EDIT_GONE : EDIT_TOO_LATE });
        else showToast({ kind: "error", key: ++seq.current, head: "Didn't save", message: res.error });
      }
    }
    considerVocab();
  };

  const sendLine = (line: PendingLine, origin: Origin) => {
    if (!mayRetryNow(line.nonce, inFlight.current)) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      // Offline: queued for the 'online' event. Never 'Didn't save' for the network.
      setUnsent((list) => settleUnsent(list, line, "network", Date.now(), false));
      if (origin !== "auto") showQueued(false);
      return;
    }
    inFlight.current.add(line.nonce);
    const oldId = line.replaces;
    // An edit on its way locks the capture it replaces (Edit and Undo) until it settles.
    if (oldId) setSendingEdits((m) => new Map(m).set(line.nonce, oldId));
    if (origin === "user") showToast({ kind: "working", key: ++seq.current, message: line.replaces ? "Saving the change…" : "Saving…" });
    // Today refreshes for every line; Train only for a weigh-in (its weight card).
    const refreshPage = onTodayRef.current || (onTrainRef.current && mayBeWeighIn(line.text, line.reverted, todayKey())) || onLibraryRef.current || onNowRef.current;
    // The unit this sheet reads a bare weigh-in number in: the server refuses a line it showed as a weigh-in that the user's unit puts out of range.
    const weightUnit: WeightUnit = vocabRef.current?.weightUnit ?? "kg";
    startTransition(async () => {
      let res: CaptureResult<CapturedItem> | null;
      try {
        // The line's nonce is its capture key: a retry of a save whose answer
        // was lost finds the row it already wrote instead of writing a second.
        res = line.replaces
          ? await recaptureFromCapture(line.replaces, line.text, line.reverted, { refresh: refreshPage, captureKey: line.nonce })
          : await createFromCapture(line.text, line.reverted, { refresh: refreshPage, captureKey: line.nonce, board: line.board ?? null, weightUnit, asNew: line.asNew === true });
      } catch {
        res = null;
      }
      inFlight.current.delete(line.nonce);
      if (oldId) {
        setSendingEdits((m) => {
          if (!m.has(line.nonce)) return m;
          const next = new Map(m);
          next.delete(line.nonce);
          return next;
        });
      }
      settle(line, origin, res);
    });
  };

  /** A pasted list: one call, each line under its own nonce, answered line by line. */
  const sendBatch = (lines: PendingLine[]) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const now = Date.now();
      setUnsent((list) => lines.reduce((acc, l) => settleUnsent(acc, l, "network", now, false), list));
      showQueued(false);
      return;
    }
    for (const l of lines) inFlight.current.add(l.nonce);
    showToast({ kind: "working", key: ++seq.current, message: `Saving ${lines.length} lines…` });
    // As sendLine: Today refreshes for every list; Train when a line is a weigh-in (its weight card).
    const today = todayKey();
    const refreshPage = onTodayRef.current || (onTrainRef.current && lines.some((l) => mayBeWeighIn(l.text, l.reverted, today))) || onLibraryRef.current || onNowRef.current;
    const weightUnit: WeightUnit = vocabRef.current?.weightUnit ?? "kg";
    startTransition(async () => {
      let res: CaptureManyResult | null;
      try {
        res = await createManyFromCapture(
          lines.map((l) => ({ text: l.text, reverted: l.reverted, captureKey: l.nonce, ...(l.board ? { board: l.board } : {}), ...(l.asNew ? { asNew: true } : {}) })),
          { refresh: refreshPage, weightUnit }
        );
      } catch {
        res = null;
      }
      for (const l of lines) inFlight.current.delete(l.nonce);
      if (!res) {
        for (const l of lines) settle(l, "batch", null);
        showQueued(false);
        return;
      }
      const titles: string[] = [];
      const results = res.results;
      let failed = 0;
      lines.forEach((l, i) => {
        const r = results[i];
        if (r && r.ok) {
          titles.push(r.item.title);
          settle(l, "batch", { ok: true, value: r.item });
        } else if (r && r.code === "unavailable") {
          settle(l, "batch", { ok: false, error: r.error, code: r.code });
        } else {
          failed += 1;
          settle(l, "batch", { ok: false, error: r ? r.error : "No answer for this line. It's kept — retry it." });
        }
      });
      if (titles.length > 0) showToast({ kind: "summary", key: ++seq.current, titles, failed });
      else if (failed === 0) showQueued(true);
      else showToast({ kind: "error", key: ++seq.current, head: "Didn't save", message: `None of the ${lines.length} lines saved. They're kept in Capture.` });
    });
  };

  // ── Open and close ──────────────────────────────────────────────────────

  /**
   * The board's flash for the capture held while the sheet was open (not
   * for one undone meanwhile). After a phone's history.back(), which is
   * asynchronous and may restore the page's scroll, it waits for the
   * popstate so the board's own scroll to the row comes last.
   */
  const flashHeld = useCallback((item: CapturedItem, afterBack: boolean) => {
    if (addedRef.current.some((e) => e.item.id === item.id && e.removedAt !== undefined)) return;
    const fire = () => window.dispatchEvent(new CustomEvent<CapturedItem>(CAPTURED_EVENT, { detail: item }));
    if (!afterBack) {
      fire();
      return;
    }
    let fallback = 0;
    let fired = false;
    const go = () => {
      if (fired) return;
      fired = true;
      window.removeEventListener("popstate", go);
      window.clearTimeout(fallback);
      window.setTimeout(fire, 0);
    };
    window.addEventListener("popstate", go);
    fallback = window.setTimeout(go, 400);
  }, []);

  const closeSheet = useCallback(
    (reason: CloseReason) => {
      if (!openRef.current) return;
      // Closed before the two seconds People waits (use-hard-day.ts): the day is a quiet one all the same.
      if (heavyRef.current) markHardDay();
      openRef.current = false;
      setOpen(false);
      setMenu(null);
      setPaste(null);
      setBlocked(null);
      setAsNewNorm(null);
      setFeedsOpen(false);
      setPocket(false);
      setShowAll(false);
      setNote(null);
      if (pocketTimer.current !== null) {
        window.clearTimeout(pocketTimer.current);
        pocketTimer.current = null;
      }
      const o = openingRef.current;
      const choice = dockToastChoice(o.sent - o.merged);
      if (choice === "summary" && o.titles.length > 0) {
        // Two or more lines in this opening: the dock says 'N added' (Show reopens the list).
        showToast({ kind: "summary", key: ++seq.current, titles: [...o.titles], failed: o.failed });
      } else if (choice === "single" && o.last && !toastRef.current) {
        // One line: today's toast with Undo, even when the sheet's own status line has already timed out.
        const last = o.last;
        const live = addedRef.current.find((e) => e.item.id === last.id && e.removedAt === undefined);
        if (live) showToast({ kind: "added", key: ++seq.current, item: live.item, notMust: last.notMust, update: last.update });
      }
      const decision = historyOnClose({ reason, hash: window.location.hash, coarse: coarseRef.current, pushed: pushedRef.current });
      if (decision === "back" || reason === "back" || reason === "navigate") pushedRef.current = false;
      if (decision === "back") window.history.back();
      const held = heldCaptured.current;
      heldCaptured.current = null;
      if (held) flashHeld(held, decision === "back");
      const back = returnFocus.current;
      returnFocus.current = null;
      if (back && document.contains(back) && reason !== "navigate") back.focus({ preventScroll: true });
      // The refresh a phone held back while lines were going in may go now —
      // on the next task, so a save that closed the sheet (submit and
      // addPasted close first, then send) is in flight before it decides,
      // and the save never waits behind the refresh.
      window.setTimeout(() => considerRef.current(), 0);
    },
    [showToast, flashHeld]
  );

  /** Puts a sent line back in the sheet (Edit), a note as a note and anything else as the task it was; returns the caret's place. */
  const fillLine = useCallback(
    (line: Line): number => {
      const view = noteViewOf(line);
      setLine(view.text, view.reverted);
      setRevertHistory([]);
      chooseWriting(view.note ? "note" : "task");
      return view.text.length;
    },
    [setLine, chooseWriting]
  );

  const openSheet = useCallback(
    (request?: CaptureRequest & { source?: "link" | "shortcut"; edit?: AddedEntry }) => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && !active.closest("[data-capture-sheet]")) returnFocus.current = active;
      const wasOpen = openRef.current;
      const today = todayKey();
      setDay(today);
      setOpen(true);
      openRef.current = true;
      setError(null);

      if (!wasOpen) {
        const c = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
        coarseRef.current = c;
        setCoarse(c);
        const o = openingRef.current;
        openingRef.current = { id: o.id + 1, openedAt: Date.now(), sent: 0, titles: [], ids: [], merged: 0, failed: 0, saved: false, refreshed: false };
        setSentThisOpening(0);
        baseWriting.current = workBoardRef.current === null && (request?.mode ?? captureModeOf(pathRef.current)) === "idea" ? "note" : "auto";
        // Whether the ≈ may be shown is decided again: a vocabulary priced an hour ago reads 'priced on save' until the refresh.
        setVocab((v) => vocabOnOpen(v, today, Date.now()));
        // Its suggestions prompt, read over VOCAB_FRESH_MS ago, is unknown again ('Make it an aim' waits for the next load).
        setVocab((v) => aimPromptOnOpen(v, today, Date.now(), VOCAB_FRESH_MS));
        // A fresh opening starts with an empty status line: what an earlier
        // opening said has had its turn in the dock, and closing with nothing
        // added must not put it there again (dockToastChoice 0 → none).
        setToast(null);
        setToastHeld(false);
        lastSubmitAt.current = 0;
        // A phone's Back gesture closes the sheet: one hash-only entry, no Next navigation.
        if (historyOnOpen({ coarse: c, hash: window.location.hash, pushed: pushedRef.current }) === "push") {
          window.history.pushState(null, "", CAPTURE_OPEN_HASH);
          pushedRef.current = true;
        }
      }

      let next: Line = wireLine();
      if (!restored.current) {
        // First open on this page load: bring back an unsent draft, and the cached vocabulary.
        restored.current = true;
        const draft = readDraft();
        if (draft && !next.text) next = draft;
        if (!vocabRef.current) {
          const cache = readVocabCache();
          if (cache) {
            const v: SheetVocab = { ...cache, priced: vocabPriceable(cache, today, Date.now()), words: null };
            vocabRef.current = v;
            setVocab(v);
          }
        }
      }
      const opening = openingLineOf(next, request, wasOpen);
      next = opening.line;
      if (opening.note) setNote(opening.note);
      // A note is shown without its prefix (never on a work tab, which holds none).
      const view = workBoardRef.current === null ? noteViewOf(next) : { ...next, note: false };
      const kept: Writing = writingRef.current === "task" ? "task" : "auto";
      if (view.text !== lineRef.current.text) {
        setLine(view.text, view.reverted);
        setRevertHistory([]);
      }
      chooseWriting(view.note ? "note" : view.text.trim() ? kept : baseWriting.current);
      pendingCaret.current = view.text.length;

      if (request?.edit) {
        const fill = editFill(next.text, request.edit, Date.now(), replacingRef.current);
        if (fill.ok) {
          pendingCaret.current = fillLine(fill);
          setEditing({ oldId: request.edit.item.id, title: request.edit.item.title, norm: normTitleOf(request.edit.item.title) });
        } else {
          setNote(editRefusalNote(fill.reason, replacingRef.current.get(request.edit.item.id)));
        }
      }
      // The phone's refresh waits for the line to stay empty: this opening's pause starts now.
      if (!wasOpen) emptySince.current = lineRef.current.text.trim() ? null : Date.now();

      // The home-screen shortcut on a phone whose keyboard did not rise: say where to tap.
      if (request?.source === "shortcut" && coarseRef.current && !wasOpen) {
        if (pocketTimer.current !== null) window.clearTimeout(pocketTimer.current);
        pocketTimer.current = window.setTimeout(() => {
          pocketTimer.current = null;
          if (openRef.current && insetRef.current === 0) setPocket(true);
        }, POCKET_WAIT_MS);
      }

      // Unsent lines get another go whenever the sheet opens.
      flushRef.current(true);
      // The vocabulary: after the first save of this opening, or VOCAB_REFRESH_DELAY_MS from now.
      if (!wasOpen) window.setTimeout(() => considerRef.current(), VOCAB_REFRESH_DELAY_MS);
    },
    [setLine, chooseWriting, wireLine, fillLine]
  );

  // ── Retrying unsent lines ───────────────────────────────────────────────

  /**
   * Sends what is due (or every queued line, on a trigger). Silent; offline
   * does nothing until 'online'. A queued line from another life day is
   * never sent on its own: it moves to the failed list with its note.
   */
  const flush = (all: boolean) => {
    const today = todayKey();
    const otherDay = (u: Unsent) => u.state === "queued" && !inFlight.current.has(u.nonce) && pendingDayNote(u, today) !== null;
    if (unsentRef.current.some(otherDay)) {
      setUnsent((list) =>
        list.map((u): Unsent => {
          const note = otherDay(u) ? pendingDayNote(u, today) : null;
          return note ? { ...u, state: "failed", attempts: 0, nextAt: 0, error: note } : u;
        })
      );
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const list = unsentRef.current.filter((u) => !otherDay(u));
    const due = queueDue(
      list.filter((u) => u.state === "queued"),
      Date.now(),
      inFlight.current,
      all
    );
    for (const nonce of due) {
      const line = list.find((u) => u.nonce === nonce);
      if (line) sendLine(line, "auto");
    }
  };

  useLayoutEffect(() => {
    flushRef.current = flush;
    considerRef.current = considerVocab;
  });

  // 'online' and the tab becoming visible send every queued line again.
  useEffect(() => {
    const onOnline = () => flushRef.current(true);
    const onVisible = () => {
      if (document.visibilityState === "visible") flushRef.current(true);
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // One timer, for the earliest queued line.
  useEffect(() => {
    const wake = queueWake(
      unsent.filter((u) => u.state === "queued"),
      inFlight.current
    );
    if (wake === null) return;
    const t = window.setTimeout(() => flushRef.current(false), Math.max(0, wake - Date.now()));
    return () => window.clearTimeout(t);
  }, [unsent]);

  // The + button's dot and its sr text: lines waiting to save (queued or failed).
  const unsentCount = unsent.length;
  useEffect(() => {
    const root = document.documentElement;
    if (unsentCount > 0) root.dataset.captureUnsent = String(unsentCount);
    else delete root.dataset.captureUnsent;
  }, [unsentCount]);

  // 'Added here' rows leave at ten minutes (and an undone row after a few seconds).
  useEffect(() => {
    const at = nextPruneAt(added);
    if (at === null) return;
    const t = window.setTimeout(() => dispatchAdded({ type: "prune", now: Date.now() }), Math.max(0, at - Date.now()) + 50);
    return () => window.clearTimeout(t);
  }, [added]);

  // ── Opening paths ───────────────────────────────────────────────────────

  // The hotkey: 'c' (never while typing, with a dialog open or mid-review)
  // or Alt+N (Mac Option+N, though not inside a field, where it types ˜; from
  // any field, over a dialog and mid-review; never inside the sheet).
  // capture-parse isCaptureHotkey holds the rule; src/lib/shortcuts.ts lists
  // both, and the global <Shortcuts/> handler leaves them to this one. Like
  // the shell's '+', it starts the line in the section's mode (nav.ts
  // captureModeOf: an idea on Ideas, a weigh-in on Body, else a task).
  useEffect(() => {
    if (open) return;
    function onKey(e: KeyboardEvent) {
      const target = e.target instanceof Element ? e.target : null;
      const reviewing = document.querySelector("[data-review-session]") !== null;
      const modalOpen = document.querySelector(MODAL_OPEN_SELECTOR) !== null;
      if (!isCaptureHotkey(e, target, reviewing, modalOpen)) return;
      e.preventDefault();
      openSheet({ mode: captureModeOf(pathname) });
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, openSheet, pathname]);

  // Everything else asks by event: the tab bar's +, the rail and sidebar Capture, any page.
  useEffect(() => {
    function onRequest(e: Event) {
      openSheet((e as CustomEvent<CaptureRequest | undefined>).detail ?? undefined);
    }
    window.addEventListener(CAPTURE_EVENT, onRequest);
    return () => window.removeEventListener(CAPTURE_EVENT, onRequest);
  }, [openSheet]);

  // '?capture=task' or '?capture=idea' — the home-screen shortcut. Read from
  // window.location rather than useSearchParams, which would force the whole
  // shell into a Suspense boundary; checked again on every navigation.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("capture");
    if (want !== "task" && want !== "idea") return;
    // Deferred, and the address is only rewritten when it fires, so a
    // cancelled first run (Strict Mode mounts effects twice) leaves the
    // parameter for the second.
    const t = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      params.delete("capture");
      const rest = params.toString();
      // Dropped from the address so a reload does not open the sheet again.
      // `null` state, as the Next docs show: the router patches replaceState
      // and keeps its own history entry and search params in step.
      window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
      openSheet({ mode: want, source: "shortcut" });
    }, 0);
    return () => window.clearTimeout(t);
  }, [pathname, openSheet]);

  // '#capture=<text>' on any route (a browser keyword or a launcher bookmark):
  // fills an empty line and opens the sheet — it never saves. The fragment
  // never reaches a server log, and is dropped from the address at once. A
  // leftover '#capture-open' (a reload with the sheet open) is dropped too.
  useEffect(() => {
    const check = () => {
      const hash = window.location.hash;
      const strip = () => window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
      if (hash === CAPTURE_OPEN_HASH && !openRef.current) {
        strip();
        return;
      }
      const linked = readCaptureFragment(hash);
      if (linked === null) return;
      strip();
      openSheet({ text: linked, source: "link" });
    };
    const t = window.setTimeout(check, 0);
    window.addEventListener("hashchange", check);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", check);
    };
  }, [pathname, openSheet]);

  // Focus the line on open, caret at the end (or where a fill asked).
  useEffect(() => {
    if (!open) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const at = pendingCaret.current ?? el.value.length;
    pendingCaret.current = null;
    el.setSelectionRange(at, at);
    if (showListRequest.current) {
      showListRequest.current = false;
      listRef.current?.scrollIntoView({ block: "start" });
    }
  }, [open]);

  // Escape closes from anywhere in the sheet, not only the input — and only
  // the sheet: it is the top layer of the app's Escape stack, so a receipt
  // or the inbox open underneath stays open.
  // A ▾ menu open in the row is the sheet's own top layer: Escape closes it first.
  useEffect(() => {
    if (!open) return;
    return pushEscapeLayer(() => {
      if (menuRef.current) {
        setMenu(null);
        announce(menuNote(null));
        return;
      }
      closeSheet("escape");
    });
  }, [open, closeSheet, announce]);

  // Back (the phone's gesture) closes the sheet and stays on the page.
  useEffect(() => {
    if (!open) return;
    const onPop = () => {
      if (!openRef.current) return;
      if (historyOnPop({ open: true, hash: window.location.hash }) === "close") closeSheet("back");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open, closeSheet]);

  // /add created the idea this line was carried over for: the line goes.
  useEffect(() => {
    const onCleared = (e: Event) => {
      const detail = (e as CustomEvent<SheetDraftCleared | undefined>).detail;
      if (!detail || typeof detail.text !== "string") return;
      if (lineRef.current.text !== detail.text && wireLine().text !== detail.text) return;
      setLine("", []);
      setRevertHistory([]);
      setEditing(null);
    };
    window.addEventListener(SHEET_DRAFT_CLEARED_EVENT, onCleared);
    return () => window.removeEventListener(SHEET_DRAFT_CLEARED_EVENT, onCleared);
  }, [setLine, wireLine]);

  // ── Submitting ──────────────────────────────────────────────────────────

  /** A previewed paste: every line stamped and stored before one call sends them all. */
  const addPasted = () => {
    if (!paste || paste.lines.length === 0) return;
    const tooLong = pasteTooLongNote(paste.lines, workBoardRef.current !== null);
    if (tooLong) {
      announce(tooLong);
      return;
    }
    const now = Date.now();
    // P6 review: a done-now line its preview turned back into a new task goes `asNew`, on every retry too.
    const lines = paste.lines.map((t, i): PendingLine => {
      const stamped = stampLine({ text: t, reverted: [] }, ++seq.current, now, randomSalt(), null, workBoardRef.current);
      return paste.asNew?.[i] ? { ...stamped, asNew: true } : stamped;
    });
    storedRef.current = addPending(...lines);
    const o = openingRef.current;
    o.sent += lines.length;
    for (const l of lines) openingOf.current.set(l.nonce, o.id);
    setSentThisOpening(o.sent);
    setPaste(null);
    closeSheet("save");
    sendBatch(lines);
  };

  /**
   * An aim line's primary and Enter (roadmap-rev4 F-R4-7): the aim goes to the
   * intake form in sessionStorage (writeAimHandoff; the paths are fixed, so
   * nothing typed is ever in a URL), then the sheet closes and the page
   * changes. No capture action is called and nothing is stored as pending:
   * the line stays in the sheet's draft until an intake that took its aim
   * saves, and the form then clears it (clearSheetDraftIf; the words are
   * never lost to a save that didn't use them). An ACTIVE roadmap can't take a new
   * aim, so its page opens with no handoff. The open roadmap is asked again
   * next time: the user is on their way to change it.
   */
  const openAimForm = (capture: AimCapture, sheetText: string) => {
    const act = aimActionOf(vocabRef.current?.aim);
    if (act.handoff) writeAimHandoff(aimHandoffOf(capture, sheetText));
    setAimRewrite(null);
    setVocab((v) => (v && v.aim !== undefined ? { ...v, aim: undefined } : v));
    closeSheet("navigate");
    router.push(act.href);
  };

  /** One line goes: stored first, then the sheet clears (or closes) and it is sent. */
  const commitLine = (pending: PendingLine, stay: boolean, notMust: boolean) => {
    storedRef.current = addPending(pending);
    writeDraft(null);
    if (notMust) notMustRef.current.add(pending.nonce);
    const o = openingRef.current;
    o.sent += 1;
    if (editing && o.ids.includes(editing.oldId)) o.merged += 1;
    openingOf.current.set(pending.nonce, o.id);
    setSentThisOpening(o.sent);
    setLine("", []);
    // The Note chip was this line's choice: the next one starts as an empty line does here.
    chooseWriting(baseWriting.current);
    setRevertHistory([]);
    setError(null);
    setNote(storedRef.current ? null : NOT_STORED_NOTE);
    setBlocked(null);
    setAsNewNorm(null);
    setMenu(null);
    setPaste(null);
    setEditing(null);
    autocorrect.clearRecent();
    if (stay) focusInput();
    else closeSheet("save");
    sendLine(pending, "user");
    // The line's last word is finished; its word choices go once the save is through (WordComplete's gate).
    flushWords();
  };

  /** Keeps the words whole, as a note: nothing is parsed out of them, and no gate stops it. A note never lands on a work tab. */
  const saveNote = (line: Line, stay: boolean) => {
    const whole = noteLineOf(line);
    const over = whole.text.length - MAX_NOTE_LINE_CHARS;
    if (over > 0) {
      setError(`A note takes ${NOTE_MAX_CHARS.toLocaleString("en-US")} characters. Cut ${over}.`);
      return;
    }
    commitLine(stampLine(whole, ++seq.current, Date.now(), randomSalt(), editing?.oldId ?? null), stay, false);
  };

  /** Saves the line: closes, or stays for the next one. `inbox` sends it to the Inbox, `note` keeps it whole, `task` parses it though it reads like a note. */
  const submit = (source: EnterSource, stay: boolean, opts: { inbox?: boolean; note?: boolean; task?: boolean } = {}) => {
    const now = Date.now();
    if (!submitAllowed(lastSubmitAt.current, now)) return;
    if (paste) {
      if (paste.lines.some((l) => needsPeople(l))) {
        if (!opts.task) return;
        markHardDay();
      }
      lastSubmitAt.current = now;
      addPasted();
      return;
    }
    const line = lineRef.current;
    if (!line.text.trim() || !day) return;
    if (needsPeople(line.text)) {
      // Only a kind that was tapped saves it.
      if (!opts.note && !opts.task) return;
      markHardDay();
      lastSubmitAt.current = now;
      if (opts.note) {
        saveNote({ text: line.text, reverted: [] }, stay);
        return;
      }
      const plain = line.text.replace(/\s*\n\s*/g, " ").trim();
      if (plain.length > MAX_CAPTURE_CHARS) {
        setError(workBoardRef.current !== null ? WORK_TASK_TOO_LONG : TASK_TOO_LONG);
        return;
      }
      commitLine(stampLine(asTyped(plain), ++seq.current, now, randomSalt(), editing?.oldId ?? null, workBoardRef.current), stay, false);
      return;
    }
    lastSubmitAt.current = now;
    if (writingRef.current === "note") {
      saveNote(line, stay);
      return;
    }
    if (opts.note) {
      saveNote({ text: line.text, reverted: [] }, stay);
      return;
    }
    // An aim line opens the aim form: read before the parse, and nothing is saved as a task.
    const aimLine = editing ? null : aimCaptureOf(line.text, line.reverted);
    if (aimLine) {
      openAimForm(aimLine, line.text);
      return;
    }
    const read = parseCapture(line.text, { today: day, reverted: line.reverted, work: workBoardRef.current !== null });
    const unit: WeightUnit = vocabRef.current?.weightUnit ?? "kg";
    if (writingRef.current === "auto" && !opts.task && !opts.inbox && readsAsNote(line.text) && mayBeNote(line, read, { editing: !!editing, work: workBoardRef.current !== null, day, unit })) {
      saveNote({ text: line.text, reverted: [] }, stay);
      return;
    }
    const weighed = weighInOf(line.text, line.reverted, day, unit);
    // A weigh-in is not a task row, so it cannot replace one (the server refuses it too).
    if (weighed && editing) {
      setError(WEIGH_IN_NOT_AN_EDIT);
      return;
    }
    if (!weighed && !read.title) {
      setError(TITLE_MISSING);
      return;
    }
    const lineText = opts.inbox && !read.inbox ? toInboxLine(line.text) : line.text;
    if (read.mode !== "IDEA" && lineText.length > MAX_CAPTURE_CHARS) {
      setError(workBoardRef.current !== null ? WORK_TASK_TOO_LONG : TASK_TOO_LONG);
      return;
    }
    // P6: a line whose 'Ticks: …' chip was tapped goes as a new task, on every retry too. A line that ticks the row it
    // names takes no Must from the line, so the Must gate never stops it.
    const asNew = asNewNorm !== null && asNewNorm === normTitleOf(read.title);
    const v = vocabRef.current;
    const ticking = !weighed && !!v && tickMatchOf(read, v.active, { editing: !!editing, work: workBoardRef.current !== null, asNew, fresh: v.day === day && v.priced }) !== null;
    // Block-once: a Must with no day, or a weigh-in-shaped line whose number is
    // out of range (it would be a task), stops the first press and says why.
    let notMust = false;
    if (!opts.inbox && !weighed) {
      const out = weighInOutOfRange(line.text, line.reverted, day, unit);
      const gate = mustGate(blocked, line.text, (!!read.compulsoryWarning && !ticking) || out !== null);
      if (gate.action === "block") {
        setBlocked(gate.blocked);
        if (out) announce(weightRangeBlocked(out));
        focusInput();
        return;
      }
      notMust = gate.action === "save-not-must" && !!read.compulsoryWarning;
    }
    const stamped = stampLine({ text: lineText, reverted: line.reverted }, ++seq.current, now, randomSalt(), editing?.oldId ?? null, workBoardRef.current);
    const pending: PendingLine = asNew ? { ...stamped, asNew: true } : stamped;
    commitLine(pending, stay, notMust);
  };

  /** A pasted list kept as one note, line breaks and all, behind anything already written. Past the cap it goes in the sheet to be cut by hand. */
  const keepPasteAsNote = () => {
    if (!paste) return;
    const pasted = paste.raw.replace(/\r\n?/g, "\n").normalize("NFC").trim();
    const before = lineRef.current.text.trim();
    const whole = before ? `${before}\n${pasted}` : pasted;
    if (needsPeople(whole)) markHardDay();
    if (whole.length > NOTE_MAX_CHARS) {
      setPaste(null);
      setLine(whole.slice(0, NOTE_MAX_CHARS), []);
      chooseWriting("note");
      setNote(overCapNote(whole.length - NOTE_MAX_CHARS));
      focusInput();
      return;
    }
    saveNote({ text: whole, reverted: [] }, false);
  };

  /** Turns the sheet to a note with the words as they are (the Note chip), or back to a task line. Nothing is saved. */
  const startNote = () => {
    setMenu(null);
    setBlocked(null);
    setError(null);
    setLine(lineRef.current.text, []);
    chooseWriting("note");
    announce("It is kept as a note.");
    focusInput();
  };
  const makeItATask = () => {
    setError(null);
    setNote(null);
    setLine(lineRef.current.text.replace(/\s*\n\s*/g, " "), []);
    chooseWriting("task");
    announce("It is read as a task.");
    focusInput();
  };

  /** The primary button reads Done (an empty line after a burst, on a phone): the action key closes too. Never over a paste preview (its key adds the lines). */
  const primaryIsDone = () => !paste && primaryAction({ editing: !!editing, coarse, empty: !lineRef.current.text.trim(), sentThisOpening, parsed }).done;

  /** The action key on a Done line: closes, unless it is the same press that just saved the last line. */
  const closeFromKey = () => {
    const now = Date.now();
    if (!submitAllowed(lastSubmitAt.current, now)) return;
    lastSubmitAt.current = now;
    closeSheet("done");
  };

  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // A Telex commit on a desktop is not a submit.
    if (!coarse && Date.now() - lastComposingEnterAt.current < 150) return;
    const action = enterAction({ coarse, shift: false, composing: composingRef.current, source: "submit", done: primaryIsDone() });
    if (action === "wait-composition") {
      submitAfterComposition.current = true;
      return;
    }
    if (action === "ignore") return;
    if (action === "close") {
      closeFromKey();
      return;
    }
    submit("submit", action === "save-stay");
  };

  /** Escape with a ▾ menu open closes the menu, not the sheet. */
  const closeMenu = () => {
    setMenu(null);
    announce(menuNote(null));
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter") {
      const composing = e.nativeEvent.isComposing || composingRef.current;
      const action = enterAction({ coarse, shift: e.shiftKey, composing, source: "key", done: primaryIsDone() });
      if (action === "ignore") {
        lastComposingEnterAt.current = Date.now();
        return;
      }
      if (action === "wait-composition") {
        submitAfterComposition.current = true;
        return;
      }
      e.preventDefault();
      if (action === "close") {
        closeFromKey();
        return;
      }
      submit("key", action === "save-stay");
      return;
    }
    if (e.key === "Escape" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (menu) closeMenu();
      else closeSheet("escape");
      return;
    }
    // Tab accepts a word completion when there is one, and otherwise moves focus as it always does.
    completeBind.onKeyDown(e);
  };

  const onPrimary = () => {
    const p = primaryAction({ editing: !!editing, coarse, empty: !lineRef.current.text.trim(), sentThisOpening, parsed });
    if (p.done) {
      closeSheet("done");
      return;
    }
    submit("button", false);
  };

  // ── Edit, Undo, Retry ───────────────────────────────────────────────────

  /**
   * A row's action settled while the sheet is open on a phone: the line
   * takes focus back, so the next line of a burst needs no tap on it (the
   * sheet's mousedown rule already keeps it there for a tap).
   */
  const refocusLine = () => {
    if (openRef.current && coarseRef.current) focusInput();
  };

  const startEdit = (entry: AddedEntry) => {
    const fill = editFill(lineRef.current.text, entry, Date.now(), replacingRef.current);
    if (!fill.ok) {
      const msg = editRefusalNote(fill.reason, replacingRef.current.get(entry.item.id));
      setNote(msg);
      announce(msg);
      return;
    }
    const caretAt = fillLine(fill);
    setEditing({ oldId: entry.item.id, title: entry.item.title, norm: normTitleOf(entry.item.title) });
    setBlocked(null);
    setMenu(null);
    setPaste(null);
    setError(null);
    setNote(null);
    focusInput(caretAt);
  };

  const cancelEdit = () => {
    setEditing(null);
    setLine("", []);
    chooseWriting(baseWriting.current);
    setRevertHistory([]);
    setBlocked(null);
    focusInput(0);
  };

  /** Edit from the dock: open the sheet on that capture's line. */
  const editFromDock = (item: CapturedItem) => {
    const entry = addedRef.current.find((e) => e.item.id === item.id && e.removedAt === undefined);
    if (!entry) {
      openSheet();
      setNote(editRefusalNote("expired"));
      return;
    }
    openSheet({ edit: entry });
  };

  /**
   * Undo of a weigh-in (actions/capture.ts undoWeightCapture): a fresh
   * reading is deleted, a replacing one gives back the reading it replaced —
   * only while the day still holds this capture's value ('gone' otherwise).
   */
  const undoWeight = (item: CapturedItem) => {
    const weight = item.weight;
    if (!weight) return;
    if (!weight.undoable) {
      if (openRef.current) {
        setNote(WEIGHT_UNDO_UNAVAILABLE);
        announce(WEIGHT_UNDO_UNAVAILABLE);
      } else showToast({ kind: "error", key: ++seq.current, head: "Not undone", message: WEIGHT_UNDO_UNAVAILABLE });
      return;
    }
    setUndoBusy((s) => new Set(s).add(item.id));
    showToast({ kind: "working", key: ++seq.current, message: "Undoing…" });
    startTransition(async () => {
      let res: { ok: true; restoredKg: number | null } | { ok: false; error: string; gone: boolean };
      try {
        const r = await undoWeightCapture(weight, { refresh: onTodayRef.current || onTrainRef.current });
        res = r.ok ? { ok: true, restoredKg: r.value.restoredKg } : { ok: false, error: r.error, gone: r.code === "gone" };
      } catch {
        res = { ok: false, error: "Couldn't reach the server to undo.", gone: false };
      }
      setUndoBusy((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
      if (res.ok) {
        dispatchAdded({ type: "removed", id: item.id, now: Date.now() });
        const copy = weightUndoneCopy(weight, item.title, res.restoredKg);
        showToast({ kind: "removed", key: ++seq.current, title: copy.title, head: copy.head });
      } else if (res.gone) {
        // The day no longer holds this reading: its row goes, and nothing was written.
        dispatchAdded({ type: "drop", id: item.id });
        showToast({ kind: "error", key: ++seq.current, head: "Not undone", message: res.error });
      } else {
        showToast({ kind: "error", key: ++seq.current, head: "Didn't undo", message: res.error });
      }
      refocusLine();
    });
  };

  /**
   * Undo of a done-now line that ticked the row it names (P6): the tick is taken back (actions/tasks undoCompletion,
   * the board's own Undo, inside its ten minutes); the row stays where it was. One ticked earlier today wrote nothing.
   */
  const undoTick = (item: CapturedItem) => {
    const ticked = item.ticked;
    if (!ticked || ticked.earlier) return;
    setUndoBusy((s) => new Set(s).add(item.id));
    showToast({ kind: "working", key: ++seq.current, message: "Undoing…" });
    startTransition(async () => {
      let res: { ok: true } | { ok: false; error: string };
      try {
        const r = await undoCompletion(ticked.instanceId, { refresh: onTodayRef.current });
        res = r.ok ? { ok: true } : { ok: false, error: r.error };
      } catch {
        res = { ok: false, error: "Couldn't reach the server to undo." };
      }
      setUndoBusy((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
      if (res.ok) {
        if (heldCaptured.current?.id === item.id) heldCaptured.current = null;
        dispatchAdded({ type: "removed", id: item.id, now: Date.now() });
        showToast({ kind: "removed", key: ++seq.current, title: item.title, head: TICK_TAKEN_BACK });
      } else {
        showToast({ kind: "error", key: ++seq.current, head: "Didn't undo", message: res.error });
      }
      refocusLine();
    });
  };

  const undo = (item: CapturedItem) => {
    if (undoBusy.has(item.id)) return;
    if (item.weight) {
      undoWeight(item);
      return;
    }
    if (item.ticked) {
      undoTick(item);
      return;
    }
    // An edit of this line is on its way: an Undo now would leave its new row standing.
    const lock = replacingRef.current.get(item.id);
    if (lock) {
      if (openRef.current) {
        setNote(lock);
        announce(lock);
      } else showToast({ kind: "error", key: ++seq.current, head: "Not undone yet", message: lock });
      return;
    }
    setUndoBusy((s) => new Set(s).add(item.id));
    showToast({ kind: "working", key: ++seq.current, message: "Undoing…" });
    startTransition(async () => {
      let res: { ok: true } | { ok: false; error: string; gone: boolean };
      try {
        const r = await undoCapture(item.id, { refresh: onTodayRef.current });
        // 'gone': an edit had already replaced this row, so it is no longer the one on the board.
        res = r.ok ? { ok: true } : { ok: false, error: r.error, gone: r.code === "gone" };
      } catch {
        res = { ok: false, error: "Couldn't reach the server to undo.", gone: false };
      }
      setUndoBusy((s) => {
        const n = new Set(s);
        n.delete(item.id);
        return n;
      });
      // Taken back (or no longer on the board): the close must not flash it.
      if ((res.ok || res.gone) && heldCaptured.current?.id === item.id) heldCaptured.current = null;
      if (res.ok) {
        dispatchAdded({ type: "removed", id: item.id, now: Date.now() });
        showToast({ kind: "removed", key: ++seq.current, title: item.title });
        if (onLibraryRef.current) router.refresh();
      } else if (res.gone) {
        dispatchAdded({ type: "drop", id: item.id });
        const copy = undoGoneCopy(item.title, res.error);
        showToast({ kind: "error", key: ++seq.current, head: copy.head, message: copy.message });
      } else {
        showToast({ kind: "error", key: ++seq.current, head: "Didn't undo", message: res.error });
      }
      refocusLine();
    });
  };

  /** A manual Retry sends the line as it stands, today: another day's line is re-stamped for today first. */
  const retry = (u: Unsent) => {
    if (!mayRetryNow(u.nonce, inFlight.current)) return;
    const today = todayKey();
    const line: PendingLine = pendingDayNote(u, today) ? { ...pendingOf(u), day: today } : pendingOf(u);
    if (line.day !== u.day) addPending(line);
    sendLine(line, "manual");
    refocusLine();
  };
  /** Every line that waits for a tap goes again at once, each re-stamped for today as Retry does. */
  const retryable = unsent.filter((u) => u.state === "failed" && !u.code);
  const retryAll = () => retryable.forEach(retry);
  const dropUnsent = (u: Unsent) => {
    dropPending(u.nonce);
    setUnsent((list) => list.filter((x) => x.nonce !== u.nonce));
  };
  const dismiss = (u: Unsent) => {
    dropUnsent(u);
    refocusLine();
  };
  /**
   * Moves an unsent line back into an empty input, to fix before resending:
   * the chips redraw for today. An edit whose capture can still be edited
   * stays an edit of it; anything else goes as a new line.
   */
  const editUnsent = (u: Unsent) => {
    if (lineRef.current.text.trim()) {
      setNote(EDIT_BUSY_NOTE);
      return;
    }
    dropUnsent(u);
    const old = u.replaces ? addedRef.current.find((e) => e.item.id === u.replaces && canEditEntry(e, Date.now())) : undefined;
    const caretAt = fillLine(u);
    setEditing(old ? { oldId: old.item.id, title: old.item.title, norm: normTitleOf(old.item.title) } : null);
    focusInput(caretAt);
  };
  /** An edit that came too late: the same words, saved as a new line with a fresh nonce. */
  const saveAsNew = (nonce: string) => {
    const u = unsentRef.current.find((x) => x.nonce === nonce);
    if (!u) return;
    dropUnsent(u);
    const fresh: PendingLine = { ...stampNow({ text: u.text, reverted: u.reverted }, ++seq.current), ...(u.board ? { board: u.board } : {}) };
    addPending(fresh);
    sendLine(fresh, "manual");
    refocusLine();
  };

  // Handlers the dock's toast calls later, always the latest.
  const undoRef = useRef(undo);
  const openRefFn = useRef(openSheet);
  const editDockRef = useRef(editFromDock);
  const saveAsNewRef = useRef(saveAsNew);
  useLayoutEffect(() => {
    undoRef.current = undo;
    openRefFn.current = openSheet;
    editDockRef.current = editFromDock;
    saveAsNewRef.current = saveAsNew;
  });

  // Inside the open sheet the status line clears itself unless the pointer
  // or focus is on it. (In the dock, the dock keeps the time.)
  useEffect(() => {
    if (!open || !toast || toast.kind === "working" || toast.kind === "too-late" || toastHeld) return;
    const key = toast.key;
    const t = window.setTimeout(
      () => setToast((cur) => (cur && cur.key === key ? null : cur)),
      toast.kind === "removed" ? TOAST_SHORT_MS : TOAST_MS
    );
    return () => window.clearTimeout(t);
  }, [open, toast, toastHeld]);

  // The sheet is closed: the toast lives in the app's one dock (above the
  // tab bar on phones, bottom-right from 600). Pushed under one key, so a
  // new toast replaces the last; when the dock lets it go, so do we. While
  // an edit of the capture it names is on its way, it offers neither Edit
  // nor Undo and says why (pushed again when that changes).
  const dockLock = toast?.kind === "added" ? (replacing.get(toast.item.id) ?? null) : null;
  useEffect(() => {
    if (open || !toast) {
      const d = dockRef.current;
      if (d) {
        dockRef.current = null;
        dismissToast(d.id);
      }
      return;
    }
    const input = dockToastOf(
      toast,
      { offToday: !onTodayRef.current, lock: dockLock },
      {
        onUndo: (item) => undoRef.current(item),
        onEdit: (item) => editDockRef.current(item),
        onOpen: () => openRefFn.current(),
        onShow: () => {
          showListRequest.current = true;
          setShowAll(true);
          openRefFn.current();
        },
        onSaveAsNew: (nonce) => saveAsNewRef.current(nonce),
        onLink: () => {
          const d = dockRef.current;
          if (d) dismissToast(d.id);
        },
      }
    );
    const id = pushToast({ ...input, key: DOCK_KEY });
    dockRef.current = { id, key: toast.key };
  }, [open, toast, dockLock]);

  useEffect(
    () =>
      subscribeToasts(() => {
        const d = dockRef.current;
        if (!d || getToasts().some((t) => t.id === d.id)) return;
        dockRef.current = null;
        setToast((cur) => (cur && cur.key === d.key ? null : cur));
      }),
    []
  );

  // The keyboard path to Undo: Ctrl/Cmd+Z while an 'added' toast is showing
  // and the sheet is closed, from anywhere but a text field or a review
  // card. A capture made with 'c' and Enter can be taken back the same way.
  const undoTarget = !open && toast?.kind === "added" && !toast.update && (!toast.item.weight || toast.item.weight.undoable) && !toast.item.ticked?.earlier ? toast.item : null;
  useEffect(() => {
    if (!undoTarget) return;
    const item = undoTarget;
    function onKey(e: KeyboardEvent) {
      const target = e.target instanceof Element ? e.target : null;
      const reviewing = document.querySelector("[data-review-session]") !== null;
      if (!isUndoCaptureKey(e, target, reviewing)) return;
      e.preventDefault();
      undoRef.current(item);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoTarget]);

  // ── Chips and the insert row ────────────────────────────────────────────

  /** P6: the 'Ticks: …' chip, tapped: this title's line is saved as a new task, not a tick of the row it names. */
  const tickAsNew = () => {
    const title = parsed?.title ?? "";
    if (!title) return;
    setAsNewNorm(normTitleOf(title));
    announce("It will be added as a new task.");
    focusInput();
  };

  /** The weigh-in chip, tapped: the whole line stays text (a task), here and on the server (weight-capture revertedWholeLine). */
  const keepLineAsText = () => {
    const line = lineRef.current;
    const span = { start: 0, end: line.text.length };
    setLine(line.text, [...line.reverted, span]);
    setRevertHistory((h) => [...h, { span, text: line.text }].slice(-20));
    focusInput();
  };

  const revert = (token: CaptureToken) => {
    const span = { start: token.start, end: token.end };
    const line = lineRef.current;
    setLine(line.text, [...line.reverted, span]);
    setRevertHistory((h) => [...h, { span, text: line.text }].slice(-20));
    focusInput();
  };

  /**
   * The aim chip, tapped. Right after 'Make it an aim' (the line unchanged
   * since) it puts the goal line back as it was; otherwise the 'aim:' prefix
   * becomes text (a reverted span, Ctrl+Z brings it back) and the line reads
   * as a task, here and on the server.
   */
  const revertAim = () => {
    const line = lineRef.current;
    const rewrite = aimRewrite;
    setAimRewrite(null);
    if (rewrite && rewrite.to === line.text) {
      setLine(rewrite.from.text, rewrite.from.reverted);
      setRevertHistory([]);
      focusInput(rewrite.from.text.length);
      announce("Back to the goal line");
      return;
    }
    const span = aimPrefixSpan(line.text);
    if (!span) return;
    setLine(line.text, [...line.reverted, span]);
    setRevertHistory((h) => [...h, { span, text: line.text }].slice(-20));
    focusInput();
  };

  /** 'Make it an aim' under a long goal: its prefix becomes 'aim: ' in the line itself (aim-capture aimRewriteOf), so the change is seen and the aim chip undoes it. */
  const makeItAnAim = () => {
    if (!day) return;
    const line = lineRef.current;
    const read = parseCapture(line.text, { today: day, reverted: line.reverted });
    const res = aimRewriteOf(line.text, line.reverted, read);
    if (!res) return;
    setAimRewrite({ from: { text: line.text, reverted: line.reverted }, to: res.text });
    setLine(res.text, res.reverted);
    setRevertHistory([]);
    setError(null);
    setNote(null);
    setBlocked(null);
    setMenu(null);
    focusInput(res.caret);
    announce(`The line is an aim now. ${aimActionOf(vocabRef.current?.aim).label}, or tap the Aim chip to keep the goal.`);
  };

  /**
   * A chip's words land in the line (capture-ui applyInsert) and the top row
   * comes back; the caret goes to the end, or to the title's place on a line
   * with no title yet.
   */
  const insertIntoLine = (insert: Insert) => {
    if (!day) return;
    // The Note chip: the sheet writes a note, with no prefix to read past.
    if (insert.text === NOTE_PREFIX && workBoardRef.current === null) {
      startNote();
      return;
    }
    setMenu(null);
    const line = lineRef.current;
    const read = parseCapture(line.text, { today: day, reverted: line.reverted });
    const res = applyInsert(line.text, line.reverted, insert, read, { today: day });
    if (!res) {
      setNote("The line is full.");
      return;
    }
    setLine(res.text, res.reverted);
    setError(null);
    setNote(null);
    focusInput(res.caret);
    announce(insertedNote(insert));
  };

  /** A ▾ chip opened its menu, or the back chip closed it: said in the live region. */
  const onMenu = (next: InsertMenu | null) => {
    setMenu(next);
    announce(menuNote(next));
  };

  const pickReplacement = (replacement: string) => {
    const line = lineRef.current;
    const res = replaceCaretWord(line.text, line.reverted, caret, replacement);
    if (!res) return;
    setLine(res.text, res.reverted);
    focusInput(res.caret);
    announce(`Added “${replacement}” to the line`);
  };

  /**
   * A tap anywhere in the sheet but a text field keeps the line's focus (and
   * so the phone keyboard, which the pinned sheet sits on): buttons and links
   * still click, touch scrolling and keyboard use are untouched.
   */
  const onSheetMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const input = inputRef.current;
    if (!input || document.activeElement !== input) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    // A press on a scroll region's own scrollbar (a desktop pointer) is left to scroll.
    if (target instanceof HTMLElement && target.scrollHeight > target.clientHeight && e.nativeEvent.offsetX >= target.clientWidth) return;
    e.preventDefault();
  };

  const pickRecent = (recent: string) => {
    setLine(recent, []);
    setRevertHistory([]);
    focusInput(recent.length);
  };

  const onSheetKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // A modal keeps Tab inside itself. A word completion that took the Tab
    // (the input's own handler, which runs first) has already claimed it.
    if (e.key === "Tab") {
      trapTab(e, sheetRef.current);
      return;
    }
    // Ctrl+Z brings the last tapped chip back — but only while the line is
    // as it was, so it never fights the input's own undo of typing.
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      const last = revertHistory[revertHistory.length - 1];
      const line = lineRef.current;
      if (!last || last.text !== line.text) return;
      e.preventDefault();
      setLine(
        line.text,
        line.reverted.filter((s) => s.start !== last.span.start || s.end !== last.span.end)
      );
      setRevertHistory((h) => h.slice(0, -1));
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const raw = e.clipboardData?.getData("text/plain") ?? "";
    const line = lineRef.current.text;
    const prefixed = isNoteLine(line);
    const intoNote = writingRef.current === "note" || prefixed || (writingRef.current === "auto" && workBoardRef.current === null && readsAsNote(line));
    if (!editing && !intoNote) {
      const split = splitPastedLines(raw);
      if (split.lines.length >= 2) {
        e.preventDefault();
        setPaste({ ...split, raw });
        if (split.lines.some((l) => needsPeople(l))) announce(PEOPLE_TITLE);
        setMenu(null);
        return;
      }
    }
    // An ordinary paste at the caret, line breaks and all; what is past the cap is said, never cut in silence.
    const { selectionStart: from, selectionEnd: to } = e.currentTarget;
    const clean = raw.replace(/\r\n?/g, "\n").normalize("NFC");
    const room = Math.max(0, (prefixed ? MAX_NOTE_LINE_CHARS : NOTE_MAX_CHARS) - (line.length - (to - from)));
    if (clean.length <= room) return;
    e.preventDefault();
    onLineChange(line.slice(0, from) + clean.slice(0, room) + line.slice(to));
    pendingCaret.current = from + room;
    setNote(overCapNote(clean.length - room));
  };

  const onIdeaLink = () => {
    const t = wireLine().text;
    if (t.trim()) {
      // Carried to /add in sessionStorage (never the URL); the sheet keeps its
      // own line until /add has created the idea (SHEET_DRAFT_CLEARED_EVENT).
      const s = splitIdeaLine(t);
      writeIdeaHandoff({ question: s.question, answer: s.answer ?? "", sheetText: t });
    }
    closeSheet("navigate");
  };

  // ── Render ──────────────────────────────────────────────────────────────

  const unsentText = unsentLabel(unsentCount);
  if (!isClient) return null;

  let sheet: React.ReactNode = null;
  if (open && parsed && day) {
    const pinned = coarse || compact;
    const empty = !text.trim();
    const canSave = !empty && (!!parsed.title || !!weighIn);
    // An aim line saves nothing: its one action opens the aim form (never empty, never disabled).
    const aimAct = aimCap ? aimActionOf(vocab?.aim) : null;
    // A plain line can be kept whole instead; one that reads like a note is, unless it is asked to be a task.
    const canNote = !paste && mayBeNote({ text, reverted }, parsed, { editing: !!editing, work: onWork, day, unit: weightUnit });
    const reads = canNote && writing === "auto" && readsAsNote(text);
    // On the personal Board 'Keep as note' has this place; the Inbox is the row's chip and a typed '?'.
    const canInbox = canSave && !aimCap && workBoard !== null && !weighIn && !editing && !parsed.inbox && parsed.kind === "TASK" && !parsed.doneNow;
    // P6 (D33): the row a done-now line will tick (the server's own rule over the same list), unless its chip was tapped.
    const tickMatch =
      vocab && !paste && !aimCap && !weighIn && !ideaMode
        ? tickMatchOf(parsed, vocab.active, { editing: !!editing, work: workBoard !== null, asNew: asNewHere, fresh: tickFresh })
        : null;
    const primary = primaryAction({ editing: !!editing, coarse, empty, sentThisOpening, parsed, ticks: tickMatch ? (tickMatch.tick ?? true) : null });
    const primaryLabel = aimAct ? aimAct.label : reads ? KEEP_NOTE_LABEL : weighIn && !primary.done && !editing ? WEIGHT_PRIMARY : noteOn && empty && !primary.done && !editing ? NOTE_SAVE_LABEL : primary.label;
    const primaryDisabled = aimAct ? false : !primary.done && !canSave;
    const priced = vocab && vocab.day === day && vocab.priced ? vocab.rawBefore : null;
    const duplicate = vocab && parsed.title && !ideaMode && !weighIn ? duplicateOf(parsed.title, vocab.active, editing?.norm ?? null) : null;
    const mustBlocked = blocked !== null && blocked === text;
    const offToday = !onToday;
    const hint = heavy ? "" : aimAct ? (coarse ? aimAct.touchHint : aimAct.keyHint) : coarse ? (noteOn || reads ? TOUCH_NOTE_HINT : TOUCH_HINT) : KEY_HINT;
    const nextLine = heavy
      ? PEOPLE_NEXT
      : reads
        ? READS_AS_NOTE_LINE
        : nextLineOf({ text: ideaMode && !noteOn ? noteViewOf({ text, reverted }).text : text, parsed, today: day, note: ideaMode, weighIn: !!weighIn, aim: !!aimCap, ticks: tickMatch, work: onWork });
    const aimCounter = aimCap ? aimCounterOf(aimCap.aim) : null;
    // 'Make it an aim': a long goal, with no roadmap open and suggestions on and not snoozed (both known, not guessed).
    const aimOffer = longGoal && offersAim(parsed, vocab?.aim, vocab?.aimPrompt);

    // The slot under the words: word hints for a note, suggestions after '^' or '#', Recent on an empty line, word hints while a task word has some, else the insert row.
    let slot: React.ReactNode = null;
    // A weigh-in has no grammar to add: no insert row, no suggestions. Nor has an aim line (it goes to the aim form as it is).
    if (!paste && !weighIn && !aimCap && !heavy) {
      if (reads) {
        slot = hintsVisible ? <WordHintBar suggestions={wordHints} onPick={acceptWord} visible={hintsVisible} fit="row" /> : null;
      } else if (ideaMode) {
        slot = (
          <div className="capture-hints">
            <WordHintBar suggestions={wordHints} onPick={acceptWord} visible={hintsVisible} />
          </div>
        );
      } else {
        const ctx = caretContext(text, caret);
        const goals = vocab?.goals ?? null;
        if (ctx === "goal") {
          const prefix = caretPrefix(caretWord(text, caret).word);
          const items: Suggestion[] =
            goals === null
              ? [{ id: "loading", label: "Loading goals…", name: "Loading goals", value: "", disabled: true }]
              : goalSuggestions(goals, prefix).map((g) => ({ id: g.id, label: g.title, name: `Link to the goal “${g.title}”`, value: goalInsertText(g.title) }));
          const none = goals && goals.length > 0 ? "No goal matches" : "No open goals";
          slot = (
            <SuggestRow
              label="Goals"
              items={items.length > 0 ? items : [{ id: "none", label: none, name: none, value: "", disabled: true }]}
              onPick={pickReplacement}
            />
          );
        } else if (ctx === "tag") {
          const prefix = caretPrefix(caretWord(text, caret).word);
          const items: Suggestion[] = tagSuggestions(prefix).map((t) => ({ id: t, label: `#${t}`, name: `Tag #${t}`, value: `#${t}` }));
          slot = items.length > 0 ? <SuggestRow label="Tags" items={items} onPick={pickReplacement} /> : null;
        } else if (ctx === "empty" && sentThisOpening === 0 && !editing && (vocab?.recent.length ?? 0) > 0) {
          const items: Suggestion[] = recentChips(vocab?.recent ?? []).map((r, i) => ({ id: `recent-${i}`, label: r, name: `Fill the line with “${r}”`, value: r }));
          slot = <SuggestRow label="Recent" items={items} onPick={pickRecent} />;
        } else if (hintsVisible) {
          // A task word with completions: the strip stands in for the insert row at its height, so nothing moves.
          slot = <WordHintBar suggestions={wordHints} onPick={acceptWord} visible={hintsVisible} fit="row" />;
        }
        if (!slot) {
          // The Goal ▾ menu's 'New aim' (F-R4-7) reads the open roadmap; never during an edit, whose line stays a task.
          slot = <InsertRow parsed={parsed} text={text} today={day} goals={goals} aim={editing ? undefined : vocab?.aim} menu={menu} onMenu={onMenu} onInsert={insertIntoLine} work={workBoard !== null} />;
        }
      }
    }

    const editingPill = editing && (
      <p className="capture-editing">
        <span className="capture-editing-what">Editing “{editing.title}”</span>
        <button type="button" className="capture-text strong" onClick={cancelEdit}>
          Cancel
        </button>
      </p>
    );

    const form = (
      <form className="capture-form" noValidate onSubmit={onFormSubmit}>
        <textarea
          ref={setInput}
          rows={1}
          value={text}
          maxLength={noteOn ? NOTE_MAX_CHARS : MAX_NOTE_LINE_CHARS}
          onChange={(e) => onLineChange(e.target.value)}
          onKeyDown={onInputKeyDown}
          onKeyUp={(e) => {
            autocorrect.onKeyUp(e);
            completeBind.onKeyUp();
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
          onInput={completeBind.onInput}
          onClick={completeBind.onClick}
          onFocus={completeBind.onFocus}
          onBlur={completeBind.onBlur}
          onPaste={onPaste}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            composingRef.current = false;
            onLineChange(e.currentTarget.value);
            // The phone's action key arrived mid-composition: save once, now the word is in.
            if (submitAfterComposition.current) {
              submitAfterComposition.current = false;
              submit("submit", true);
            }
          }}
          placeholder={paste ? "" : pocket && empty ? POCKET_PLACEHOLDER : noteOn ? NOTE_PLACEHOLDER : captureExampleOf(workBoard !== null)}
          className="capture-input"
          data-size={paste ? "s" : sizeOf(text)}
          aria-label={editing ? `Edit the line “${editing.title}”` : noteOn ? "Your thought" : "Capture a line"}
          aria-describedby="capture-next capture-help"
          autoComplete="off"
          autoCapitalize={noteOn ? "sentences" : "none"}
          spellCheck={false}
          enterKeyHint={coarse ? "send" : "done"}
        />
      </form>
    );

    const chips = paste ? (
      <PastePreview
        lines={paste.lines}
        truncated={paste.truncated}
        today={day}
        weightUnit={weightUnit}
        active={vocab && tickFresh ? vocab.active : null}
        work={workBoard !== null}
        asNew={paste.asNew}
        onToggleAsNew={(i) =>
          setPaste((p) => {
            if (!p) return p;
            const asNew = p.lines.map((_, j) => (j === i ? !p.asNew?.[j] : !!p.asNew?.[j]));
            return { ...p, asNew };
          })
        }
        onRemove={(i) =>
          setPaste((p) => {
            if (!p) return p;
            const lines = p.lines.filter((_, j) => j !== i);
            const asNew = p.asNew?.filter((_, j) => j !== i);
            return lines.length > 0 ? { ...p, lines, ...(asNew ? { asNew } : {}) } : null;
          })
        }
      />
    ) : heavy ? null : aimCap ? (
      // An aim line: one chip, read before the parse. Tapping it keeps the line as text (a task), or, right after 'Make it an aim', puts the goal back.
      <div className="capture-chips">
        <ul className="capture-chip-row" aria-label="How the line was read">
          <li>
            <button
              type="button"
              className="chip btn-chip capture-chip"
              onClick={revertAim}
              onMouseDown={(e) => e.preventDefault()}
              title={aimRewrite?.to === text ? "Tap to keep the goal" : `Tap to keep “${text.trim()}” as text`}
              aria-label={`${aimChipLabel(vocab?.aim)}. ${aimRewrite?.to === text ? "Tap to keep the goal line." : `Tap to keep “${text.trim()}” as text.`}`}
            >
              {aimChipLabel(vocab?.aim)}
              <Icon name="x" className="capture-chip-x" />
            </button>
          </li>
        </ul>
      </div>
    ) : reads || (noteOn && parsed.tokens.length === 0) ? null : (
      <CaptureChips
        text={text}
        parsed={parsed}
        goals={vocab ? vocab.goals : null}
        rawBefore={priced}
        onRevert={revert}
        compact
        feedsOpen={feedsOpen}
        onToggleFeeds={() => setFeedsOpen((f) => !f)}
        duplicate={duplicate}
        ticks={tickMatch}
        onTickAsNew={tickAsNew}
        mustBlocked={mustBlocked}
        mustFixes={mustFixInserts(day)}
        onFix={insertIntoLine}
        weighIn={weighIn ? weightChipLabel(weighIn, weightUnit, day) : null}
        onKeepAsText={keepLineAsText}
        weightRange={weightOut ? (mustBlocked ? weightRangeBlocked(weightOut) : weightRangeNote(weightOut)) : null}
        duty={dutyLaunchDay === undefined ? undefined : { today: day, launchDay: dutyLaunchDay }}
        proof={{ live: !!day && proofOn(day, proofLaunchDay()), work: workBoard !== null }}
      />
    );

    const notes = (
      <>
        {!paste && autocorrect.recent.length > 0 && (
          <p className="capture-note">Corrected {autocorrect.recent.map((c) => `${c.from} → ${c.to}`).join(", ")} · Ctrl+Z undoes it</p>
        )}
        {aimCounter && !heavy && (
          <p className="capture-note">
            <span className="num">{aimCounter}</span>
            <span className="sr-only"> characters: the aim form takes {AIM_MAX} at most</span>
          </p>
        )}
        {aimOffer && !heavy && (
          <>
            <p className="capture-note" role="note">
              {AIM_LONG_GOAL_NOTE}
            </p>
            <p className="capture-note">
              <button type="button" className="link capture-toast-act" onMouseDown={(e) => e.preventDefault()} onClick={makeItAnAim}>
                {MAKE_IT_AN_AIM}
              </button>
            </p>
          </>
        )}
        {note && <p className="capture-note">{note}</p>}
        {error && (
          <p className="capture-error t-error" role="alert">
            {error}
          </p>
        )}
      </>
    );

    // One full-width action, and the other choice as plain text under it.
    const primaryBtn = heavy ? null : paste ? (
      <button type="button" className="btn btn-primary capture-save" onClick={() => submit("button", false)} disabled={paste.lines.length === 0 || paste.lines.some(pastedTooLong)}>
        Add {paste.lines.length}
      </button>
    ) : (
      <button type="button" className="btn btn-primary capture-save" onClick={onPrimary} disabled={primaryDisabled}>
        {primaryLabel}
      </button>
    );
    const secondaryBtn = paste ? (
      <>
        {heavy && (
          <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, { task: true })} disabled={paste.lines.some(pastedTooLong)}>
            Add {paste.lines.length} as tasks
          </button>
        )}
        {workBoard === null && (
          <button type="button" className="btn capture-row-btn strong" onClick={keepPasteAsNote}>
            Keep as one note
          </button>
        )}
        <button
          type="button"
          className="btn capture-row-btn"
          onClick={() => {
            setPaste(null);
            focusInput();
          }}
        >
          Cancel
        </button>
      </>
    ) : heavy ? (
      <>
        {!editing && workBoard === null && (
          <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, { note: true })}>
            {KEEP_NOTE_LABEL}
          </button>
        )}
        <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, editing && ideaMode ? { note: true } : { task: true })}>
          {editing ? primary.label : ADD_TASK_LABEL}
        </button>
      </>
    ) : reads ? (
      <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, { task: true })}>
        {ADD_TASK_LABEL}
      </button>
    ) : canNote ? (
      <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, { note: true })}>
        {KEEP_NOTE_LABEL}
      </button>
    ) : canInbox ? (
      <button type="button" className="btn capture-row-btn strong" onClick={() => submit("button", false, { inbox: true })}>
        To Inbox
      </button>
    ) : noteOn && !editing && workBoard === null ? (
      <button type="button" className="btn capture-row-btn" onClick={makeItATask}>
        {MAKE_TASK_LABEL}
      </button>
    ) : null;

    // The rows say a plain save, an Undo and a waiting line themselves; the status line speaks when there is more to say.
    const plainSave =
      toast?.kind === "removed" ||
      (toast?.kind === "queued" && toast.stored !== false) ||
      (toast?.kind === "added" && !toast.notMust && !toast.item.duplicate && !toast.item.doneNowError && !toast.item.oldKept && !toast.item.ticked && !toast.item.mustNote && !toast.item.sideNote);
    const status = toast && !plainSave && (
      <div className="capture-status" onMouseEnter={() => setToastHeld(true)} onMouseLeave={() => setToastHeld(false)} onFocus={() => setToastHeld(true)} onBlur={() => setToastHeld(false)}>
        <StatusLine
          toast={toast}
          offToday={offToday}
          onClose={() => {
            setToast(null);
            refocusLine();
          }}
          onSaveAsNew={(nonce) => saveAsNew(nonce)}
          onLink={() => closeSheet("navigate")}
        />
      </div>
    );

    const list = (
      <JustAdded
        entries={added}
        wide={!compact}
        showAll={showAll}
        onShowAll={() => setShowAll(true)}
        onEdit={startEdit}
        onUndo={(e) => undo(e.item)}
        busy={undoBusy}
        locked={replacing}
        listRef={listRef}
      />
    );

    const unsentList = unsent.length > 0 && (
      <div className="capture-unsent">
        {retryable.length >= 2 && (
          <button type="button" className="btn capture-row-btn strong" onClick={retryAll}>
            Retry all
          </button>
        )}
        <ul className="capture-failed" aria-label="Lines not saved yet">
          {unsent.map((u) => (
            <li key={u.nonce}>
              <span className="capture-failed-text">{noteViewOf(u).text}</span>
              <span className="capture-failed-error">
                {/* A refused line from another life day says so before Retry re-stamps it for today. */}
                {u.state === "queued" ? "Kept on this device · it saves itself" : ((day && pendingDayNote(u, day)) ?? u.error)}
              </span>
              <span className="capture-failed-actions">
                {u.code ? (
                  <button type="button" className="btn capture-row-btn strong" onClick={() => saveAsNew(u.nonce)}>
                    Save as new
                  </button>
                ) : (
                  <button type="button" className="btn capture-row-btn strong" onClick={() => retry(u)}>
                    {u.state === "queued" ? "Retry now" : "Retry"}
                  </button>
                )}
                {empty && (
                  <button type="button" className="btn capture-row-btn" onClick={() => editUnsent(u)}>
                    Edit
                  </button>
                )}
                <button type="button" className="btn capture-row-btn" onClick={() => dismiss(u)}>
                  Dismiss
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );

    // A work tab holds tasks and habits (work-boards.ts): no way into the Idea form from its sheet.
    const ideaLink =
      pathname !== "/add" && workBoard === null ? (
        <Link href="/add" className="btn capture-row-btn capture-idea-link" onClick={onIdeaLink}>
          Full form
        </Link>
      ) : null;

    sheet = (
      // One marker over everything the capture UI puts on screen, so the review
      // card can tell a tap on the sheet or its scrim from a tap meant for it.
      <div data-capture-ui="" className="capture-root">
        <div className="scrim show capture-backdrop" onMouseDown={() => closeSheet("scrim")} aria-hidden="true" />
        <div
          ref={sheetRef}
          className="capture-sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="capture-title"
          aria-describedby="capture-sub"
          data-capture-sheet=""
          data-layout={pinned ? "pinned" : "panel"}
          data-kb={inset > 0 ? "1" : undefined}
          data-paste={paste ? "1" : undefined}
          style={{ "--kb": `${inset}px` } as React.CSSProperties}
          onKeyDown={onSheetKeyDown}
          onMouseDown={onSheetMouseDown}
        >
          <div className="grabber" aria-hidden="true" />
          <div className="capture-head">
            <h2 id="capture-title" className="sr-only">
              Capture
            </h2>
            <p id="capture-sub" className="sr-only">
              One line, any thought. Everything else is guessed and shown as chips you can tap to undo.
            </p>
            {editingPill}
            <IconButton icon="x" label="Close capture" className="capture-close" aria-keyshortcuts="Escape" onClick={() => closeSheet("button")} />
          </div>

          {form}
          <div className="capture-scroll">
            {heavy && <People />}
            {chips}
            {!paste && unsentList}
          </div>
          <div className="capture-fixed">
            {slot}
            {notes}
            {(!paste || heavy) && !note && !error && (
              <p className="capture-next" id="capture-next" role={reads ? "note" : undefined}>
                {nextLine}
              </p>
            )}
            {primaryBtn}
            <div className="capture-foot-row">
              {secondaryBtn}
              <span className={pinned || secondaryBtn ? "sr-only" : "capture-keys"} id="capture-help">
                {hint}
              </span>
              {(ideaMode || reads) && !heavy && ideaLink}
            </div>
            {!pinned && empty && !paste && !noteOn && <p className="capture-legend">{onWork ? WORK_LEGEND : LEGEND}</p>}
            {!paste && status}
            {!paste && list}
          </div>

          <div className="sr-only" role="status" aria-live="polite">
            {live && <span key={live.key}>{live.text}</span>}
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <>
      <span id="capture-unsent" className="sr-only">
        {unsentText}
      </span>
      {sheet}
    </>,
    document.body
  );
}
