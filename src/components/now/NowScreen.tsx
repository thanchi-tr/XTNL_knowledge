"use client";

/**
 * The opening screen: one thing at a time. What is asked today comes from the same places the other pages show it
 * (app/now/page.tsx); this holds what a tap changes, in what order things come, and what can be taken back.
 *
 *   the item on screen     its own small component below, keyed by the item, so nothing typed leaks into the next
 *   the finished screen    NowEnd.tsx, which is the start of an account while something basic was never begun
 *   what a tap earns       the level bar at the top, moved at once and put back when the save is refused; today's chest,
 *                          raised as the third of the day's three closes, then the pick a rare one holds; seals wait for the
 *                          day's end (celebrate openRun)
 *   put off, skipped       a cookie for today (now-model Put), so a reload carries on where it was
 *   Undo                   the newest thing that can still be taken back, whatever it was
 *   the day's end          at 04:00 the page is read again; a tap that would land on the wrong day is not sent
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { deleteCheck, dismissLowPattern } from "@/app/actions/mind";
import { checkUp, markQuote } from "@/app/actions/quotes";
import { deleteWeight, logWeight } from "@/app/actions/weight";
import { pickFind } from "@/app/actions/collection";
import { markAway, openChest } from "@/app/actions/momentum";
import { announce, chime, closeRun, haptic, openRun, sound } from "@/lib/celebrate";
import { autoAdvances, type CelebrationEvent } from "@/lib/celebration-types";
import type { ChoiceShow, CollectView } from "@/lib/collection-types";
import { levelOf } from "@/lib/level";
import { landsIn, motionLevel } from "@/lib/motion";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import { questLabelOf } from "@/lib/momentum";
import type { DaysView, LevelView } from "@/lib/reward-types";
import { fetchChest } from "@/components/reward/ChestArt";
import { CHEST_FAILED, ChestStage } from "@/components/reward/ChestStage";
import { LevelBar } from "@/components/reward/LevelBar";
import type { KeepLine } from "@/components/reward/FindArt";
import { PICK_FIND_TITLE, PickFind } from "@/components/reward/PickFind";
import { chestDayWords, medalName, medalRank, paidXp } from "@/components/reward/reward-words";
import { ackShown } from "@/components/celebrate/stage";
import { readRevealed, writeRevealed } from "@/components/reward/revealed";
import type { CardBack } from "@/app/actions/review";
import { isCaptureHotkey } from "@/lib/capture-parse";
import { addDays, dayEndOf, type DayKey } from "@/lib/life-day";
import { LOW_CARD_GP, LOW_CARD_HIDE, LOW_CARD_TITLE, STRESS_LEVELS, STRESS_QUESTION, cellWordsOf, isHard } from "@/lib/mind";
import { PEOPLE_TITLE } from "@/lib/mind-support";
import { GOAL_LEVELS, GOAL_QUESTION, HEADING_QUESTION, LIFE_LEVELS, LIFE_QUESTION, type AnswerQuote, type CheckAnswer, type CheckUp } from "@/lib/quotes";
import { MODAL_OPEN_SELECTOR, RECORD_YESTERDAY_HREF } from "@/lib/shortcuts";
import type { NowCards } from "@/lib/now-server";
import { dayOf, many, spanOf, type BoxContext, type OwnMovement, type Reading } from "@/lib/now-box";
import { snoozePresetsOf } from "@/lib/scheduled-tasks";
import { UNDO_WINDOW_MS, buildBoard, moveBlockOf, partDone, type BoardData, type BoardRow } from "@/lib/today-board";
import { LEFT_MIN, type DroppedTask } from "@/lib/lighter";
import { formatWeight, fromKg, toKg, type WeightUnit } from "@/lib/weight";
import { reach } from "@/lib/reach";
import { weekHref } from "@/lib/week-view";
import { holdQuiet, readPut, writePut } from "@/lib/hard-day";
import { picksNew, readPicks } from "@/lib/picks-seen";
import { CAPTURE_EVENT, CAPTURE_MODE_START, type CaptureRequest } from "@/components/capture/events";
import { refreshPending } from "@/components/celebrate/stage";
import { MathText } from "@/components/math/MathText";
import { Contacts } from "@/components/mind/Contacts";
import { SafetyLine, newClientId } from "@/components/mind/CheckInSheet";
import { useCheckReply } from "@/components/mind/use-check-reply";
import { MindGrid, useOpenClock, type GridCell } from "@/components/mind/MindGrid";
import { collectionWords } from "@/components/collection/collection-words";
import { COLLECTION_PATH } from "@/components/shell/nav";
import type { ShellAsk } from "@/components/shell/shell-types";
import { WEEK_REVIEW_NOTICE, boardDayEnded, closeDayProminent, mergeSkew, upcomingOf } from "@/components/today/board-ui";
import { parseFigure } from "@/components/train/weight-copy";
import { Meter } from "@/components/ui/Meter";
import { useMotionPref } from "@/components/ui/MotionPrefs";
import { Sheet } from "@/components/ui/Sheet";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { CardAsk, SessionCard, lengthOf, multiOptionsOf } from "@/components/workspace/SessionCard";
import { ResultPanel } from "@/components/workspace/ResultPanel";
import { gotLineOf, missLineOf, notYetLineOf, optionsShown } from "@/components/workspace/review-model";
import { useLeadOnce } from "@/components/workspace/use-lead-once";
import { LEAD_PARAM, leadCardOf } from "@/lib/fix-card";
import { useRefresh, useStaleRefresh } from "@/components/workspace/use-refresh";
import { FIX_LABEL, fixHref } from "@/lib/fix-card";
import { MIN_PRACTICE, goalTaskOf, isGoalTaskKey, practiceNow } from "@/lib/goal-day";
import { goalHref, type MainGoal, type MainGoalView } from "@/lib/goal-view";
import { fewerWords, mainPracticeOf, payLine, placeWords, practiceLine, practisedShare, practisedWords, tryBeforeLine, type PassedWords } from "@/lib/goal-words";
import { endGoalOf } from "@/lib/goal-end";
import { NowAll, type AllRow, type AllSection } from "./NowAll";
import { LEARN_TITLE, NowBox } from "./NowBox";
import { FIND_START, NOTHING_HELD, NO_DRAFT, asksForPeople, closed as closedBox, gaveBack, heldHere, isBareStart, isOwn, landed, openedWith, unsent, type Draft, type Held } from "./now-draft";
import { NowEnd, type EndQuote } from "./NowEnd";
import { LeftOver, LighterDay } from "./NowLighter";
import { CardsDone, EndFind, Welcome } from "./NowRewards";
import { type FrameProps, Item, Pair, TextButton } from "./NowItem";
import { presentAll } from "@/components/celebrate/stage";
import { playSmall } from "@/components/reward/moments";
import { YearHow, YearTask, type Another } from "./YearTask";
import type { Told as ToldYear } from "@/components/year/HowWasIt";
import { anotherYear, proofYear, sayYear } from "@/app/actions/year";
import { YEAR_HREF } from "@/lib/year-goal";
import { yearEndOf, yearProofWords, type YearToday } from "@/lib/year-goal-page";
import type { YearDayView } from "@/lib/year-goal-read";
import { type Logged, type Saved, type SavedLink } from "./now-saves";
import { ChestLine, Offer, Waits } from "./pieces";
import {
  AWAY_DAYS,
  HARD_CHECK,
  HARD_DAY,
  REVIEW_NAME,
  REVIEW_SUB,
  afterTomorrow,
  askedAgain,
  awayTill,
  awayUntil,
  broughtBack,
  cardRoomOf,
  cardsDoneLine,
  chestLineOf,
  chestReady,
  closesThree,
  currentOf,
  daysOffered,
  doneInFull,
  doneLineOf,
  endOfferOf,
  frontOf,
  isHardDay,
  goalAheadOf,

  goalOfferOf,
  itemsOf,
  laterId,
  leftLine,
  leftOf,
  listBack,
  listName,
  minutesOf,
  noUndo,
  notYetDay,
  parsePut,
  progressOf,
  putAway,
  putOff,
  putText,
  queueOf,
  rowsOf,
  sealLines,
  shareOf,
  skipped,
  startsOf,
  stopped,
  taskId,
  threeLead,
  threeLeft,
  threeName,
  threeNow,
  threeWay,
  tomorrowLine,
  tomorrowSaid,
  tomorrowWay,
  undoOf,
  untilItsTime,
  weekOverOf,
  welcomeDays,
  whenAsked,
  withUndo,
  type DueWork,
  type NowItem,
  type OpenQuestion,
  type Put,
  type ThreeWay,
  type Undoable,
} from "./now-model";
import { LEFT_ID, LIGHT, LIGHT_ASKS, LIGHT_NO, canLighten, droppedLine, isLight, leftDaysOf, leftPlanOf, leftSaid, leftoversOf, lightAsks, lightMay, lightUnasked, lighterBack, lighterOf, lighterSaid, smallPractice, type LeftPicks } from "./now-lighter";
import { useNowCards, type NowCardsView } from "./use-now-cards";
import { useNowTasks, type NowTasks } from "./use-now-tasks";

export interface NowData {
  board: BoardData;
  cards: NowCards;
  cardsFailed: boolean;
  level: LevelView;
  /** The day number, this week's dots and its medal; null when it could not be read. */
  days: DaysView | null;
  /** The day's three; none while there is nothing to do yet. */
  three: QuestView[];
  /** Tasks done in full today, as "any two tasks" counts them; absent when it could not be read. */
  fullTasks?: number;
  chest: ChestView | null;
  /** The chest's look: a COSMETICS trim id, or a wood's. */
  trim: string | null;
  /** What the chest can hold to keep, what today's did, a pick that waits and what was won today; null when it could not be read. */
  collect: CollectView | null;
  /** A perk to pick, and a gift of the level's: both are picked on You. */
  perkWaits: boolean;
  emblemWaits: boolean;
  /** Something to pick came since You was last opened (picks-seen.ts): what it is, for the dot on See all; null for none. */
  picksNew: string | null;
  /** What last week's kept areas paid, only on the day it is judged. */
  lastWeekMp: number | null;
  /** A hard stretch, its contacts hidden or not (mind.ts low.holds), or a check-up today that says the day is hard: no medal is named, nothing pays or chimes, and nothing is offered. */
  heavy: boolean;
  /** A check-up today says the day is hard, wherever it was made: a lighter day is asked about. */
  hardToday?: boolean;
  /** One-offs dropped in the last days (sort-day-server loadDropped): "See all" can bring them back. */
  dropped?: DroppedTask[];
  /** The check-up that marked the day hard is gone (deleted on the Mind page) or was changed: its mark goes too. */
  unmark: boolean;
  /** "Yesterday: low and tired. Today: calm." (now-model sinceLine) */
  since: string | null;
  /** The main goal, and how far its practice is; null when it could not be read, and then nothing is said of it. */
  mainGoal: MainGoalView | null;
  /** The year's goals: what each asks for today, and the main one at the day's end. While one stands `mainGoal` is null: the older goals ask for nothing. */
  year: YearDayView;
  /** `goal`: the main goal in the user's words; null with none, and once it is reached. */
  mood: { ask: boolean; done: boolean; goal: string | null };
  weight: { ask: boolean; done: boolean; unit: WeightUnit; kg: number | null; startKg: number | null };
  work: DueWork[];
  /** Work jobs finished today. */
  workDone: { id: string; title: string }[];
  moves: OwnMovement[];
  asks: ShellAsk[];
  /** The week waiting to be looked back at (rituals.ts reviewedWeek), by its Monday; null once it is done, outside its days, or with too little in it. */
  weekReview: { monday: DayKey } | null;
  question: OpenQuestion | null;
  /** Whether a place was ever saved; null when it could not be read. */
  visited: boolean | null;
  /** A goal with no steps yet that isn't the main one, by its id. */
  unplanned: string | null;
  /** The quote today's check-up got. */
  quote: EndQuote | null;
}

const REFRESH = { refresh: true } as const;
/** A tap this soon after a thing came up was meant for the one before it. */
const SETTLE_MS = 350;
const CLOCK_MS = 30_000;
const ALL_DAY = 86_400_000;
const COMING_SHOWN = 8;
/** At a day's end, two things at most. */
const OFFERS_SHOWN = 2;
const CARD_UNDO = "card";
const GOT_IT = "Got it";
const NOT_YET = "Back soon. That is how it sticks.";
/** From this many cards their end is a screen of its own. */
const BATCH_SHOWN = 3;
/** How long a thing that moved the goal, or closed the day's three, stays to show it. */
const STAY_MS = 900;
/** ...and at most, while the chest it opens is on its way. */
const STAY_MAX_MS = 2_600;
/** A chest this soon after the tap that earned it comes up by itself; later, once what is on screen is done. */
const CHEST_SOON_MS = 5_000;
const SAVING_CHECK = "Saving the check-up";

/** A quote the chest held, kept: it comes back after a check-up it fits. */
const keepLine: KeepLine = (key) => reach(() => markQuote(key, "keep"));
const pickId = (c: Pick<ChoiceShow, "day">) => `pick:${c.day}`;

/** The button that was tapped: it is gone by the next render. */
const doneBox = (): DOMRect | null => document.querySelector(".nw-acts .nw-act.yes")?.getBoundingClientRect() ?? null;

type ChestUp = { of: "today" | "yesterday"; view: ChestView };

const noSubscribe = () => () => undefined;
const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

export function NowScreen({ data, nowIso, put: putAtRead, settled, lead: sentLead = null }: { data: NowData; nowIso: string; put: Put; settled: boolean; /** The card just fixed (fix-card.ts): the cards come up again with it first. */ lead?: string | null }) {
  const { board: boardData } = data;
  const { today } = boardData;
  const readMs = Date.parse(nowIso);

  // ── The clock: the server's, kept by the device ────────────────────────
  const skew = useRef<number | null>(null);
  const [clock, setClock] = useState(readMs);
  const serverNow = useCallback(() => Date.now() + (skew.current ?? 0), []);
  useEffect(() => {
    skew.current = mergeSkew(skew.current, readMs, Date.now());
    const tick = () => setClock(Date.now() + (skew.current ?? 0));
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, CLOCK_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [readMs]);

  // ── What this screen holds ─────────────────────────────────────────────
  const [put, setPut] = useState(putAtRead);
  const [welcome, setWelcome] = useState(() => {
    const missed = welcomeDays(data.days, putAtRead);
    return missed && { missed, total: data.days!.total, away: data.days!.awayToday, set: false, busy: false };
  });
  /** A lighter day is asked about: a hard check-up did, or "See all" was tapped. */
  const [askLight, setAskLight] = useState<"check" | "hand" | null>(() => ((data.hardToday && lightMay(putAtRead)) || lightAsks(putAtRead) ? "check" : null));
  /** What was left over is being sorted: after so many days away, or by hand (null), with what each is set to so far. */
  const [daysAtRead] = useState(data.heavy ? null : data.days);
  const [leftUp, setLeftUp] = useState<{ days: number | null; picks: LeftPicks } | null>(() => {
    const days = leftDaysOf(daysAtRead, putAtRead);
    return days === null ? null : { days, picks: {} };
  });
  const [chestUp, setChestUp] = useState<ChestUp | null>(() =>
    data.heavy || isHardDay(putAtRead) ? null : data.chest?.yesterday && !putAtRead.skip.includes("chest-y") ? { of: "yesterday", view: data.chest } : chestReady(data.chest) && !putAtRead.skip.includes("chest") ? { of: "today", view: data.chest! } : null
  );
  // Only while the address still names it: Back brings this page up again as it was first sent, the card with it.
  const params = useSearchParams();
  const [lead] = useState(() => (sentLead !== null && leadCardOf(params.get(LEAD_PARAM)) === sentLead ? sentLead : null));
  const [currentId, setCurrentId] = useState<string | null>(() => ([...data.cards.due, ...data.cards.retries].some((c) => c.id === lead) ? "cards" : null));
  useLeadOnce();
  /** Something about to join the list (a task moved to today): it comes first when it does. */
  const [front, setFront] = useState<string | null>(null);
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [moodDone, setMoodDone] = useState<boolean | null>(null);
  const [weighDone, setWeighDone] = useState<number | boolean | null>(null);
  const [cell, setCell] = useState<GridCell | null>(null);
  /** The check-up's other answers, held here so a save that fails is one tap to send again. */
  const [told, setTold] = useState<Told>(NOTHING_TOLD);
  /** What came back for the check-up, on screen until Next; "wait" while it is on its way. */
  const [reply, setReply] = useState<CheckAnswer | "wait" | null>(null);
  /** The quote as it was left on screen, for the finished one; null after people to talk to, undefined while none came here. */
  const [endQuote, setEndQuote] = useState<EndQuote | null | undefined>(undefined);
  /** The goal's practice in its small form, by its item: the goal felt stuck, or far. */
  const [small, setSmall] = useState<string | null>(null);
  const goalFeltLow = useRef(false);
  /** Everything put off was sent to tomorrow: the day is closed, and nothing new is started on it. */
  const [closed, setClosed] = useState(false);
  /** A test passed, or tried and not passed yet, on screen until Next: `words` null while it is being saved. */
  /** A step of the year just done: how it was is asked next. */
  const [yearHow, setYearHow] = useState<{ id: string; of: YearToday; told?: ToldYear } | null>(null);
  const [yearBusy, setYearBusy] = useState(false);
  const [, startYear] = useTransition();
  const [passed, setPassed] = useState<{ id: string; words: PassedWords | null; /** Tried, and not passed yet: nothing bigger plays over it. */ tried?: true } | null>(null);
  /** The tests tried on this screen, by the tap: one that pays nothing leaves no row, and is still something done. */
  const [tries, setTries] = useState<string[]>([]);
  const [figure, setFigure] = useState(() => (data.weight.startKg === null ? "" : fromKg(data.weight.startKg, data.weight.unit).toFixed(1)));
  const [said, setSaid] = useState("");
  /** Where the line on screen leads, while it is that line. */
  const [link, setLink] = useState<(SavedLink & { said: string }) | null>(null);
  const [undos, setUndos] = useState<readonly Undoable[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [logged, setLogged] = useState<readonly Logged[]>([]);
  /** What the box holds, and the user's own words put by while a button's line has it (now-draft.ts). */
  const [held, setHeld] = useState<Held>(NOTHING_HELD);
  const draft = held.box;
  const [keeper] = useState(heldHere);
  const hold = useCallback((change: (h: Held) => Held) => setHeld(keeper.change(change)), [keeper]);
  useEffect(() => {
    keeper.here(true);
    return () => keeper.here(false);
  }, [keeper]);
  /** A rare chest's two, one of them to be picked: on screen until it is, or until it is kept for later. */
  const [two, setTwo] = useState<ChoiceShow | null>(null);
  /** The same, held by the chest that is up: it comes after it. */
  const [heldTwo, setHeldTwo] = useState<ChoiceShow | null>(null);
  /** A chest or a choice that is up when people to talk to are: it goes. The chest can still be opened from See all. */
  const clearPrizes = useCallback(() => {
    setChestUp(null);
    setTwo(null);
    setHeldTwo(null);
  }, []);
  /** The day is a hard one: a mark for the day, never why. */
  const markHard = useCallback((mark: string) => {
    setPut((p) => (p.skip.includes(mark) ? p : skipped(p, mark)));
    clearPrizes();
  }, [clearPrizes]);
  /** Something typed asked for people to talk to. */
  const typedHard = useCallback(() => markHard(HARD_DAY), [markHard]);
  const hardDay = useCallback((typed: Draft) => {
    if (asksForPeople(typed)) typedHard();
  }, [typedHard]);
  /** A check-up was saved, on its own screen or in the box: one that is hard, or was answered with people to talk to, marks the day. */
  const checkedUp = (said: { valence: number; stress: number | null; life?: number | null }, answer: CheckAnswer | null) => {
    if (answer?.kind === "support") setEndQuote(null);
    if (answer?.kind === "support" || isHard(said)) markHard(HARD_CHECK);
    // Kept with the day, so a reload still asks it.
    if (isHard(said)) setPut((p) => (p.skip.includes(LIGHT_ASKS) ? p : skipped(p, LIGHT_ASKS)));
  };
  /** ...and taken back, it takes its mark with it. */
  const uncheckedUp = () => {
    setEndQuote(undefined);
    setAskLight((was) => (was === "check" ? null : was));
    setPut((p) => lightUnasked(askedAgain(p, [HARD_CHECK])));
  };
  const [open, setOpen] = useState<"box" | "all" | "day" | null>(null);
  /** Every way out of the box, and safe with none open: what was put by is in it again. */
  const closeBox = useCallback(
    (lookUp?: boolean) => {
      setOpen(null);
      hold((h) => {
        hardDay(h.box);
        return closedBox(h, lookUp);
      });
    },
    [hold, hardDay]
  );
  const [learn, setLearn] = useState(false);
  const [typing, setTyping] = useState(false);
  /** The answer being typed to a card, by the card: it outlives what comes up over it. */
  const [typed, setTyped] = useState<{ of: string; text: string } | null>(null);
  const mounted = useMounted();

  const say = setSaid;
  const addUndo = useCallback((u: Undoable) => setUndos((prev) => withUndo(prev, u)), []);

  /** The test the screen waits for. Next may be tapped before its answer: then nothing comes up over what is on screen. */
  const awaited = useRef<string | null>(null);
  useEffect(() => {
    awaited.current = passed?.id ?? null;
  }, [passed]);
  /** Ticks that didn't save, so that an answer given before that was known isn't asked for again. */
  const unsaved = useRef(new Set<string>());
  const onAnswered = useCallback((id: string, words: PassedWords | null, back: string | null) => {
    if (!words) setTries((t) => t.filter((x) => x !== id));
    if (!words && back) unsaved.current.add(id);
    // The tick didn't save: nothing was done yet to ask about.
    if (!words && back) setYearHow((h) => (h?.id === id ? null : h));
    if (awaited.current !== id) return;
    setPassed((was) => words && { ...was, id, words });
    if (back) setFront(back);
  }, []);
  const tasks = useNowTasks({ data: boardData, work: data.work, workDone: data.workDone, clock, say, addUndo, serverNow, onAnswered });
  const { board } = tasks;
  const refreshRef = useRef<() => void>(() => undefined);
  /** The last "Got it" while no other answer has been shown: its level may still be said. */
  const lastGot = useRef<string | null>(null);
  const onRose = useCallback((key: string, line: string) => {
    // It lands seconds after the tap: never over a newer line, nor beside the next card's answer.
    if (lastGot.current === key) setSaid((was) => (was === "" || was === GOT_IT ? line : was));
  }, []);
  /** The batch that has just ended, for the line its last answer leaves. */
  const batch = useRef<{ right: number; of: number } | null>(null);
  const missSaid = useRef(false);
  /** The same, for a batch long enough to have a screen of its own. */
  const [cardsDone, setCardsDone] = useState<{ right: number; of: number } | null>(null);
  const onEnd = useCallback((b: { right: number; of: number }) => {
    missSaid.current = false;
    if (b.of >= BATCH_SHOWN) setCardsDone(b);
    else batch.current = b;
    setPut((p) => skipped(p, "cards"));
  }, []);
  const cards = useNowCards({ today, cards: data.cards, failed: data.cardsFailed, lead, say, onRose, onChanged: useCallback(() => refreshRef.current(), []), onEnd });
  const { refresh, loading } = useRefresh(cards.settled && !tasks.busy);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  useStaleRefresh(readMs, open !== "box", refresh);
  useDayTurn(today, open === "box" || typing || !cards.settled);
  useEffect(() => {
    if (settled) refreshPending();
  }, [settled]);

  // A page kept by the browser's Back holds the list as it was: what was put off since is in the cookie, and so is the mark
  // of a line typed on another page.
  const [unmarkFirst] = useState(data.unmark);
  useEffect(() => {
    const kept = parsePut(readPut(), today);
    const now = unmarkFirst ? askedAgain(kept, [HARD_CHECK]) : kept;
    const t = window.setTimeout(() => {
      setPut(now);
      if (isHardDay(now)) clearPrizes();
      if (now.skip.includes("welcome")) setWelcome(null);
      if (lightAsks(now)) setAskLight((was) => was ?? "check");
      else if (!lightMay(now)) setAskLight(null);
      const days = leftDaysOf(daysAtRead, now);
      setLeftUp((was) => (now.skip.includes(LEFT_ID) ? null : (was ?? (days === null ? null : { days, picks: {} }))));
      setChestUp((was) => (was && now.skip.includes(was.of === "yesterday" ? "chest-y" : "chest") ? null : was));
      hold((h) => h);
    }, 0);
    return () => window.clearTimeout(t);
  }, [today, hold, unmarkFirst, clearPrizes, daysAtRead]);
  // The same, read again while this page is open.
  const { unmark } = data;
  useEffect(() => {
    if (!unmark) return;
    const t = window.setTimeout(() => setPut((p) => (p.skip.includes(HARD_CHECK) ? askedAgain(p, [HARD_CHECK]) : p)), 0);
    return () => window.clearTimeout(t);
  }, [unmark]);
  // A page left with the box still open is marked too. Only words in front of the user count, and not half a word.
  useEffect(() => {
    if (open !== "box") return;
    const t = window.setTimeout(() => hardDay(draft), 2000);
    return () => window.clearTimeout(t);
  }, [open, draft, hardDay]);
  const putRead = useRef(false);
  useEffect(() => {
    // The first pass has only what the server read: writing it back would undo what the cookie has gained since.
    if (!putRead.current) {
      putRead.current = true;
      return;
    }
    writePut(putText(today, put));
  }, [put, today]);

  /** The day on screen has ended: nothing may be sent for it. The page is read again instead. */
  const stale = useCallback(() => {
    if (!boardDayEnded(today, serverNow())) return false;
    say("A new day has started. Loading it");
    refreshRef.current();
    return true;
  }, [today, serverNow, say]);

  // ── The list ───────────────────────────────────────────────────────────
  const moodIs = moodDone ?? data.mood.done;
  const weighIs = weighDone !== null ? weighDone !== false : data.weight.done;
  const pickedRows = useMemo(() => {
    const pool = [...board.anytime, ...board.yesterdayRows];
    return picked.flatMap((id) => pool.find((r) => taskId(r) === id) ?? []);
  }, [board, picked]);
  // A card being read after its check is behind the count already, and still on screen.
  const cardsLeft = cards.left;
  const awayYesterday = data.days?.awayYesterday === true;
  const items = useMemo(
    () => itemsOf({ board, askMood: (data.mood.ask || moodDone === false) && !moodIs, askWeigh: (data.weight.ask || weighDone === false) && !weighIs, cards: cardsLeft, work: tasks.work, picked: pickedRows, yesterday: awayYesterday ? [] : board.yesterdayRows, nowMs: clock, first: data.year.today.map((y) => y.key) }),
    [board, data.year.today, data.mood.ask, data.weight.ask, moodDone, weighDone, moodIs, weighIs, cardsLeft, tasks.work, pickedRows, clock, awayYesterday]
  );
  const { queue, waiting } = queueOf(items, put);

  const shownAt = useRef(0);
  /** Runs a tap only once the thing it is for has been on screen a moment. */
  const armed: Armed = useCallback((fn) => {
    if (performance.now() - shownAt.current >= SETTLE_MS) fn();
  }, []);

  // ── What it earns ──────────────────────────────────────────────────────
  // The total as it is on this screen: what the page has, the ticks it has not, and the cards saved since it was read.
  const rows = useMemo(() => rowsOf(board), [board]);
  const inFull = doneInFull(rows);
  // The rows as this page was read: a tick still on its way when the page came is not one of them.
  const was = useMemo(() => rowsOf(buildBoard(boardData, [], readMs)), [boardData, readMs]);
  const [read, setRead] = useState({ data, paid: 0 });
  if (read.data !== data) setRead({ data, paid: cards.paid });
  const fresh = read.data === data ? read : { paid: cards.paid };
  const byCards = Math.min(cardRoomOf(data.level, boardData.ledger.today.lifeXp), Math.max(0, cards.paid - fresh.paid));
  const xp = Math.max(0, data.level.xp + (board.lifeXpToday - boardData.ledger.today.lifeXp) + byCards);
  const level = xp === data.level.xp ? data.level : levelOf(xp);
  /** The day's own part of it, cards and all. */
  const xpToday = data.level.today === undefined ? board.lifeXpToday : data.level.today + (xp - data.level.xp);
  /** People to talk to were on screen, today or for a while now: nothing is asked for, and what was earned makes no noise. */
  const heavy = data.heavy || endQuote === null || isHardDay(put);
  // Before any tap: what is earned on such a day makes no noise (lib/celebrate.ts).
  useEffect(() => {
    holdQuiet(heavy);
    return () => holdQuiet(false);
  }, [heavy]);
  const tasksDone = data.fullTasks === undefined ? inFull : Math.max(0, data.fullTasks + inFull - doneInFull(was));
  /** The day's three with what was tapped here. */
  const live = useMemo(() => threeNow(data.three, was, rows, tasksDone), [data.three, was, rows, tasksDone]);
  const closesLast = (row: BoardRow, minimum: boolean) => !heavy && data.chest?.state === "locked" && closesThree(live, row, tasksDone, minimum, data.chest.need);

  /** The day of a chest the app opened by itself, until it has been seen on this device, here or on Today. */
  const oldChest = data.chest?.yesterday?.day ?? null;
  const oldSeen = useSyncExternalStore(noSubscribe, () => oldChest === null || readRevealed(oldChest), () => true);
  /** A thing done that stays a moment, to show what it did. */
  const stayFrom = useRef(0);
  const [stay, setStay] = useState<{ id: string; item: Extract<NowItem, { row: BoardRow }>; small: boolean; mvv: boolean } | null>(null);
  /** The tap that should open the chest was a moment ago. */
  const [chestSoon, setChestSoon] = useState(false);
  /** What was on screen when the chest turned out to be ready: it is not taken away. */
  const [chestOver, setChestOver] = useState<string | null>(null);

  const brought = frontOf(queue, front);
  if (brought !== null) {
    setCurrentId(brought);
    setFront(null);
  }
  const current = currentOf(queue, brought ?? currentId);
  if (current && current.id !== currentId && front === null) setCurrentId(current.id);

  // A job that comes due while something else is on screen is said by the app's own reminder; one that has been on
  // screen since then has been seen, and needs none over it.
  const [met, setMet] = useState<readonly string[]>([]);
  const dueKey = (i: NowItem | null) => (i?.kind === "work" && new Date(i.work.dueAt).getTime() <= clock + CLOCK_MS ? `${i.work.id}@${i.work.dueAt}` : null);
  const asked = [...queue, ...waiting];
  // A list that got short by itself asks nothing, now or later: both are judged once nothing is over them.
  const lighter = lighterOf(asked, today, data.chest, data.three, data.year.today.find((y) => y.slot === 0)?.goalId ?? null);
  const lightUp = askLight !== null && canLighten(lighter);
  const leftovers = leftoversOf(board, tasks.work, today);
  const leftShown = leftUp !== null && leftovers.length >= LEFT_MIN && !(heavy && leftUp.days !== null);
  if (welcome === null && stay === null && yearHow === null && passed === null && reply === null) {
    if (askLight !== null && !lightUp) setAskLight(null);
    if (leftUp !== null && !leftShown) setLeftUp(null);
  }
  // A quote or a passed test over it: it is up next, not up.
  const covered = welcome !== null || passed !== null || reply !== null || lightUp || leftShown || cardsDone !== null || two !== null || chestUp !== null || stay !== null || yearHow !== null;
  const visible = covered ? null : current;
  const onScreen = dueKey(visible);
  if (onScreen !== null && !met.includes(onScreen)) setMet([...met, onScreen]);
  const rings = onScreen === null && queue.some((i) => {
    const key = dueKey(i);
    return key !== null && !met.includes(key);
  });

  // A must put off can't go to tomorrow: it is no reason to keep the day open, only to say so at its end.
  const staying = waiting.filter((i) => tomorrowWay(i, today) === "stay");
  const resting = !current && waiting.length > staying.length;
  const ended = !current && !resting;

  // One thing short of the chest, or it is waiting: its pictures are on their way before it comes up.
  const nearChest = !heavy && data.chest !== null && (data.chest.yesterday !== null || (data.chest.state !== "opened" && data.chest.done >= data.chest.need - 1));
  useEffect(() => {
    if (nearChest) fetchChest(data.trim);
  }, [nearChest, data.trim]);

  // Today's chest: straight after the tap that earned it, else once the thing on screen is behind you. Never twice by itself.
  // One the app opened comes the same way, when a late tick of yesterday's was its last one. On a hard day neither does.
  const itemUp = current?.id ?? "none";
  const todays = chestReady(data.chest) && !put.skip.includes("chest");
  const chestNext: ChestUp["of"] | null = heavy || chestUp !== null ? null : todays && chestSoon ? "today" : !oldSeen && !put.skip.includes("chest-y") ? "yesterday" : todays ? "today" : null;
  if (chestNext !== null) {
    if ((chestNext === "today" && chestSoon) || !current || (chestOver !== null && chestOver !== itemUp)) {
      setChestUp({ of: chestNext, view: data.chest! });
      setChestSoon(false);
      setChestOver(null);
    } else if (chestOver === null) setChestOver(itemUp);
  } else if (chestUp?.of === "today" && data.chest?.state === "locked") setChestUp(null);

  const left = leftOf(asked, cardsLeft);
  // What was reviewed before a reload counts too, so the bar never goes back.
  const [reviewedBefore] = useState(boardData.ledger.today.reviews);
  const reviewedToday = Math.max(reviewedBefore + cards.done, boardData.ledger.today.reviews);
  const progress = progressOf({ board, workDone: tasks.workKept.length, left: asked, moodDone: moodIs, weighDone: weighIs, cards: { done: reviewedToday, of: reviewedToday + cardsLeft, before: boardData.ledger.today.reviews > 0 } });
  // The bar at the end takes over from the one at the top: it starts where that one stood.
  const atEnd = ended && !covered;
  const [bar, setBar] = useState({ xp, atEnd, from: xp });
  if (bar.xp !== xp || bar.atEnd !== atEnd) setBar({ xp, atEnd, from: bar.xp });
  const cardsMore = (put.skip.includes("cards") ? cardsLeft : 0) + cards.more + cards.retry;

  /** Something was picked from a list: the focus goes to it, not back to the list's button. */
  const [toStage, setToStage] = useState(0);
  /** What is over the list goes: something of it was asked for. */
  const clearOver = () => {
    setReply(null);
    setPassed(null);
    leaveShort();
    setCardsDone(null);
    setTwo(null);
    setHeldTwo(null);
    setStay(null);
    if (chestUp) {
      setAside(chestUp.of === "yesterday" ? "chest-y" : "chest");
      setChestUp(null);
    }
    if (welcome) startAgain();
  };
  /** Bring one thing to the front, wherever it waits. */
  const bring = (id: string) => {
    setPut((p) => askedAgain(p, [id]));
    clearOver();
    setCurrentId(id);
    setFront(null);
    closeBox();
    setToStage((n) => n + 1);
    say("");
  };
  /** Every row picked by hand today: undone, it comes back picked. */
  const picks = useRef(new Set<string>());
  const pick = (row: BoardRow) => {
    const id = taskId(row);
    picks.current.add(id);
    setPicked((p) => [id, ...p.filter((x) => x !== id)]);
    bring(id);
  };
  const moreCards = () => {
    if (stale()) return;
    // With none left on this page, more are asked for; they come up by themselves.
    if (!cards.start()) say("Loading more cards");
    bring("cards");
  };

  // ── Undo ───────────────────────────────────────────────────────────────
  const undoable = undoOf(undos.map((u) => (u.id === CARD_UNDO && cards.held === null ? noUndo(CARD_UNDO) : u)), clock);
  async function undo(what: Undoable | null) {
    if (!what || undoing) return;
    if (what.id !== CARD_UNDO && stale()) return;
    setUndoing(true);
    haptic("mark");
    say("Undoing");
    const why = await what.run().catch(() => "Couldn't undo that. Try again.");
    setUndoing(false);
    const { undone } = what;
    const brings = what.brings && broughtBack(what.brings, picks.current);
    if (why === null && brings) {
      setPut((p) => askedAgain(p, [brings]));
      setPicked((p) => (picks.current.has(brings) && !p.includes(brings) ? [brings, ...p] : p));
      setFront(brings);
    }
    if (why === null) setPassed((was) => (was?.id === what.id ? null : was));
    if (why === null) setTries((t) => t.filter((x) => x !== what.id));
    if (why === null) setStay(null);
    if (why === null) setYearHow((h) => (h?.id === what.id ? null : h));
    // What it brought back is under these.
    if (why === null) setTwo(null);
    if (why === null) setCardsDone(null);
    if (why === null) setUndos((prev) => prev.filter((u) => u.id !== what.id));
    else if (/nothing to undo/i.test(why)) setUndos((prev) => prev.filter((u) => u.id !== what.id));
    say(why ?? (typeof undone === "function" ? undone() : undone) ?? `Undone: ${what.what}`);
  }

  // ── The check-in and the weigh-in ──────────────────────────────────────
  const checkId = useRef<string | null>(null);
  function saveMood({ stress, life, goal }: Told, tookMs: number | null) {
    if (!cell || stale()) return;
    goalFeltLow.current = goal !== null && goal <= 1;
    setSmall(null);
    checkId.current ??= newClientId();
    const clientId = checkId.current;
    setMoodDone(true);
    setReply("wait");
    // Now, not once it is saved: Next may be tapped before that, and then nothing may come up over what is on screen.
    const asks = lightMay(put) && cell.valence !== null && isHard({ valence: cell.valence, stress, life });
    if (asks) setAskLight("check");
    say(SAVING_CHECK);
    const landed = reach(() => checkUp({ ...cell, stress, life, goal, trigger: "self", via: "today", clientId, ...(tookMs === null ? {} : { tookMs }) }, REFRESH)).then((res) => {
      // Next may have been tapped already: then nothing comes up over what is on screen.
      setReply((was) => (was === "wait" && res.ok ? res.value.answer : null));
      if (res.ok) {
        checkedUp({ valence: cell.valence, stress, life }, res.value.answer);
        setSaid((was) => (was === SAVING_CHECK ? "Check-up saved" : was));
        setTold(NOTHING_TOLD);
        setLogged((l) => [...l, { id: clientId, name: "Check-up", what: cellWordsOf(cell.valence, cell.energy), href: "/train/mind", check: true }]);
        return res.value.id;
      }
      if (asks) setAskLight(null);
      setMoodDone(false);
      setCurrentId("mood");
      say(res.error);
      return null;
    });
    addUndo({
      id: clientId,
      what: "the check-up",
      until: serverNow() + ALL_DAY,
      run: async () => {
        const id = await landed;
        if (!id) return "That wasn't saved, so there's nothing to undo.";
        const res = await reach(() => deleteCheck(id, REFRESH));
        if (!res.ok) return res.error;
        checkId.current = null;
        setTold(NOTHING_TOLD);
        setLogged((l) => l.filter((x) => x.id !== clientId));
        setMoodDone(false);
        setReply(null);
        // What it brought goes with it: the quote, the hard day's mark, and the practice in small.
        uncheckedUp();
        setSmall(null);
        setPut((p) => askedAgain(p, ["mood"]));
        setCurrentId("mood");
        return null;
      },
    });
  }
  /** Next, from what came back for a check-up. `quote`: the one that was on screen; null after anything else. */
  function afterReply(quote: AnswerQuote | null) {
    setReply(null);
    if (!quote) return;
    setEndQuote({ text: quote.text, author: quote.author });
    // The goal felt stuck, or far: its practice comes up now, and small. The quote itself asks for nothing.
    const practice = goalFeltLow.current ? items.find((i) => i.kind === "task" && i.row.template.mvv && (mainPracticeOf(data.mainGoal, i.row.template.captureKey) || yearOf(i.row)?.slot === 0)) : undefined;
    goalFeltLow.current = false;
    if (!practice) return;
    setSmall(practice.id);
    // A lighter day is asked about first: that answer brings it up.
    if (lightUp) setCurrentId(practice.id);
    else bring(practice.id);
  }
  function saveWeight(value: number) {
    if (stale()) return;
    const { unit } = data.weight;
    const shown = `${value.toFixed(1)} ${unit}`;
    setWeighDone(toKg(value, unit));
    say(`Saved ${shown}`);
    const landed = reach(() => logWeight({ value, unit, day: today }, REFRESH)).then((res) => {
      if (res.ok) return true;
      setWeighDone(false);
      setCurrentId("weigh");
      say(res.error);
      return false;
    });
    addUndo({
      id: "weigh",
      what: "the weigh-in",
      until: serverNow() + ALL_DAY,
      run: async () => {
        if (!(await landed)) return "That wasn't saved, so there's nothing to undo.";
        const res = await reach(() => deleteWeight(today, REFRESH));
        if (!res.ok) return res.error;
        setWeighDone(false);
        setPut((p) => askedAgain(p, ["weigh"]));
        setCurrentId("weigh");
        return null;
      },
    });
  }

  // ── Cards ──────────────────────────────────────────────────────────────
  /** How the batch went, once its last card is behind you and something else comes next. The finished screen says it itself. */
  function batchLine(): string | null {
    const ended = batch.current;
    batch.current = null;
    return ended && queue.some((i) => i.kind !== "cards") ? cardsDoneLine(ended) : null;
  }
  /** On from a checked multiple choice. */
  function nextCard() {
    cards.next();
    const ended = batchLine();
    if (ended) say(ended);
  }
  function rate(self: "got" | "not-yet") {
    if (stale()) return;
    // Said for the first miss of a batch; after that the button's own line is enough.
    const missed = missSaid.current ? "" : NOT_YET;
    const key = cards.rate(self);
    if (key === null) return;
    if (self === "not-yet") missSaid.current = true;
    lastGot.current = self === "got" ? key : null;
    say(batchLine() ?? (self === "got" ? GOT_IT : missed));
    // The card before it is out of reach by now, and so is all that came before that one.
    setUndos((prev) => prev.map((u) => (u.id === CARD_UNDO ? noUndo(`${CARD_UNDO}:${prev.length}`) : u)));
    addUndo({
      id: CARD_UNDO,
      what: "the last card",
      until: serverNow() + ALL_DAY,
      run: async () => {
        cardsRef.current.undo();
        setCardsDone(null);
        setPut((p) => askedAgain(p, ["cards"]));
        setCurrentId("cards");
        return null;
      },
    });
  }
  /** A multiple choice is checked at once: there is no taking it back, and Undo must not reach past it. */
  function pickOption(option: string) {
    if (stale()) return;
    addUndo(noUndo("option"));
    cards.pick(option);
  }
  const clearCardLine = () => {
    lastGot.current = null;
    say("");
  };
  const cardsRef = useRef(cards);
  useEffect(() => {
    cardsRef.current = cards;
  });

  // ── Later, another day ─────────────────────────────────────────────────
  /** Put off or skipped by mistake: Undo brings it back up. */
  const undoPut = (item: NowItem, how: string) => addUndo({ id: `put:${item.id}`, what: `${listName(item)}, ${how}`, brings: item.id, until: serverNow() + ALL_DAY, run: async () => null });
  const later = (item: NowItem) => {
    undoPut(item, "put off");
    setPut((p) => putOff(p, laterId(item)));
    setCurrentId(null);
    setFront(null);
    say(queue.length > 1 ? "Later today" : "");
    announce("Put off for later today");
  };
  const skip = (item: NowItem) => {
    undoPut(item, "skipped");
    setPut((p) => skipped(p, item.id));
    setCurrentId(null);
    say(item.kind === "yesterday" ? "Nothing more for yesterday" : "Skipped for today");
  };
  /** "Stop for today": everything still asked is put off at once, in this browser only. One Undo puts it all back. */
  const stopForToday = () => {
    const was = { put, id: current?.id ?? null };
    addUndo({
      id: `stop:${serverNow()}`,
      what: "Stop for today",
      undone: "Back to your list",
      until: serverNow() + ALL_DAY,
      run: async () => {
        setPut((p) => listBack(was.put, p));
        setCurrentId(was.id);
        return null;
      },
    });
    setPut((p) => stopped(p, queue));
    setReply(null);
    setPassed(null);
    leaveShort();
    setStay(null);
    setCurrentId(null);
    setFront(null);
    say("");
    if (open !== null) {
      closeBox();
      setToStage((n) => n + 1);
    }
  };
  // On a lighter day the practice that stays is asked in its small form, after a reload too.
  const smallId = small ?? (isLight(put) ? smallPractice(items) : null);
  const tick = (row: BoardRow, opts?: { mvv?: boolean }) => {
    if (stale() || stay) return;
    const last = closesLast(row, opts?.mvv === true);
    const { id } = tasks.tick(row, { ...opts, from: doneBox() });
    const year = yearOf(row);
    // Five minutes of it leave it open for its next day: there is nothing to say of it yet.
    if (year && !opts?.mvv) setYearHow({ id, of: year });
    else     if (goalTaskOf(row.template.captureKey)?.kind === "t") setPassed({ id, words: null });
    else if (current?.kind === "task" && current.row === row && motionLevel() === "full" && (last || mainPracticeOf(data.mainGoal, row.template.captureKey))) setStay({ id, item: current, small: smallId === current.id, mvv: opts?.mvv ?? false });
    if (last) setChestSoon(true);
    setPicked((p) => p.filter((x) => x !== taskId(row)));
  };
  const stayId = stay?.id ?? null;
  const chestDue = chestSoon && !chestReady(data.chest);
  useEffect(() => {
    stayFrom.current = performance.now();
  }, [stayId]);
  useEffect(() => {
    if (stayId === null) return;
    const t = window.setTimeout(() => setStay(null), Math.max(0, (chestDue ? STAY_MAX_MS : STAY_MS) - (performance.now() - stayFrom.current)));
    return () => window.clearTimeout(t);
  }, [stayId, chestDue]);
  useEffect(() => {
    if (!chestSoon) return;
    const t = window.setTimeout(() => setChestSoon(false), CHEST_SOON_MS);
    return () => window.clearTimeout(t);
  }, [chestSoon]);

  // ── The chest, a choice, and coming back ───────────────────────────────
  function setAside(id: string) {
    setPut((p) => skipped(p, id));
  }
  /** Later, or Next from an open one. Left closed, it waits at the day's end and on Today: only opening it marks it seen. */
  function leaveChest() {
    if (!chestUp) return;
    setAside(chestUp.of === "yesterday" ? "chest-y" : "chest");
    // A rare one held two: which of them is asked next, before anything else. A hard day's was opened by hand, so its pick is too.
    setTwo(heldTwo);
    setHeldTwo(null);
    // Today's own may be next.
    setChestUp(chestUp.of === "yesterday" && todays && !heavy ? { of: "today", view: data.chest! } : null);
  }
  const yesterdayOf = chestUp?.of === "yesterday" ? (chestUp.view.yesterday?.day ?? null) : null;
  useEffect(() => {
    // Opened on Today already, on this device.
    if (yesterdayOf === null || !readRevealed(yesterdayOf)) return;
    const t = window.setTimeout(() => {
      setPut((p) => skipped(p, "chest-y"));
      setChestUp((was) => (was?.of === "yesterday" ? null : was));
    }, 0);
    return () => window.clearTimeout(t);
  }, [yesterdayOf]);
  const showChest = (of: ChestUp["of"]) => {
    if (of === "today" ? !chestReady(data.chest) : !data.chest?.yesterday) return;
    clearOver();
    setChestUp({ of, view: data.chest! });
    closeBox();
    setToStage((n) => n + 1);
    say("");
  };
  /** Not past the day's end: that would ask for the new day's chest. */
  const openTodays = () => {
    if (!stale()) showChest("today");
  };
  const waitingTwo = data.collect?.choice ?? null;
  const showTwo = (c: ChoiceShow) => {
    clearOver();
    setTwo(c);
    closeBox();
    setToStage((n) => n + 1);
    say("");
  };
  /** Taken, or kept for later: either way it is not offered again today. */
  const leaveTwo = () => {
    if (two) setAside(pickId(two));
    setTwo(null);
  };
  function startAgain() {
    setAside("welcome");
    setWelcome(null);
    say("");
  }
  /** "Start", after days away: what they left over is sorted first. Not on a hard day; "See all" has it. */
  function startAfter() {
    const days = welcome?.missed.length ?? null;
    startAgain();
    if (days !== null && !heavy) setLeftUp({ days, picks: {} });
  }
  async function setDaysAside() {
    if (!welcome || welcome.busy || stale()) return;
    setWelcome({ ...welcome, busy: true });
    const res = await reach(() => markAway(welcome.missed, REFRESH));
    setWelcome((was) => was && { ...was, busy: false, set: res.ok });
    if (!res.ok) say(res.error);
  }

  // ── Moments ────────────────────────────────────────────────────────────
  // While things are asked, a seal waits and nothing covers them. A passed test's own moment does play at once.
  const [seals, setSeals] = useState<readonly CelebrationEvent[]>([]);
  const inRun = !atEnd && !resting && (passed === null || passed.tried === true);
  useEffect(() => {
    if (!inRun) return;
    openRun("now");
    return () => {
      const merged = closeRun();
      if (merged.length > 0) setSeals((was) => [...was, ...merged.filter((e) => !was.some((w) => w.id === e.id))]);
    };
  }, [inRun]);
  const sealed = useRef(new Set<string>());
  // What was won by doing waits for an easier day: nothing of it is said here, so its moment is not behind you either.
  const sealsNow = useMemo(() => (heavy ? seals.filter((e) => e.kind !== "keepsake") : seals), [seals, heavy]);
  useEffect(() => {
    if (!atEnd) return;
    const fresh = sealsNow.filter((e) => !sealed.current.has(e.id));
    if (fresh.length === 0) return;
    for (const e of fresh) sealed.current.add(e.id);
    ackShown(fresh);
    announce(sealLines(fresh).join(". "));
    if (heavy || !fresh.some((e) => e.kind === "character-level")) return;
    sound("seal");
    haptic("seal");
  }, [atEnd, sealsNow, heavy]);
  // The week's medal, as the deed that earned it is counted.
  const medal = data.days?.medal ?? null;
  const monday = data.days?.dots[0]?.day ?? null;
  const medalWas = useRef({ medal, monday });
  useEffect(() => {
    const was = medalWas.current;
    medalWas.current = { medal, monday };
    if (medal === null || was.monday !== monday || medalRank(medal) <= medalRank(was.medal) || heavy) return;
    const t = window.setTimeout(() => {
      chime({ kind: "day-kept", id: `medal:${monday}:${medal}`, text: medalName(medal) });
      setSaid((line) => (line === "" ? medalName(medal) : `${line.replace(/\.$/, "")}. ${medalName(medal)}`));
    }, landsIn() + 300);
    return () => window.clearTimeout(t);
  }, [medal, monday, heavy]);
  /** A test tried and not passed: it comes back in a few days, and its practice stays. */
  /** What one of the year's goals asks for, by its task. */
  const yearOf = (row: BoardRow): YearToday | null => data.year.today.find((y) => y.key === row.template.captureKey) ?? null;
  /** An answer that the next step or the month depends on: it is waited for, one at a time. */
  function askYear<T>(call: () => Promise<{ ok: true; value: T } | { ok: false; error: string }>, then: (v: T) => void, lost?: () => void) {
    if (yearBusy || stale()) return;
    setYearBusy(true);
    startYear(async () => {
      const res = await reach(call);
      setYearBusy(false);
      if (res.ok) then(res.value);
      else {
        lost?.();
        say(res.error);
      }
    });
  }
  const proofOf = (y: YearToday, ok: boolean, figure: string) =>
    askYear(
      () => proofYear(y.goalId, y.n, { passed: ok, figure }),
      (v) => {
        addUndo(noUndo(`year:${y.key}`));
        presentAll(v.celebrations);
        playSmall(v.celebrations);
        setPassed({ id: y.key, words: yearProofWords(y, v), ...(ok ? {} : { tried: true as const }) });
      }
    );
  const anotherOf = (y: YearToday, why: Another) => askYear(() => anotherYear(y.goalId, y.n, why), () => { addUndo(noUndo(`year:${y.key}`)); say("Here is another one"); });
  const tellYear = (y: YearToday, told: ToldYear | null) => {
    const was = yearHow;
    setYearHow(null);
    if (told) askYear(() => sayYear(y.goalId, y.n, told), () => say("Kept. What comes next follows it"), () => setYearHow((h) => h ?? (was && unsaved.current.has(was.id) ? null : was && { ...was, told })));
  };
  const notYet = (row: BoardRow) => {
    if (stale()) return;
    const id = tasks.tried(row);
    if (id === null) return;
    say("");
    setPassed({ id, words: null, tried: true });
    setTries((t) => [...t, id]);
  };
  /** What Done is about to bring, under it. */
  const doneLine = (row: BoardRow, minimum: boolean): string | null => {
    const g = mainPracticeOf(data.mainGoal, row.template.captureKey);
    // What the minimum pays is less than this, and on a hard day no level is named.
    const pays = minimum || heavy ? 0 : (row.projection?.xp ?? 0);
    return doneLineOf({
      test: g !== null && !g.earned && g.practised < g.needed && g.practised + minutesOf(row) >= g.needed && g.cards.learned >= g.cards.added,
      chest: closesLast(row, minimum),
      level: level.level,
      levelAfter: levelOf(xp + pays).level,
    });
  };
  /** What was ticked for yesterday from its list, by row: a second tap on it takes it back. */
  const yesterdayTicks = useRef(new Map<string, Undoable>());
  const tickYesterday = (row: BoardRow, on: boolean) => {
    if (stale()) return;
    if (on) yesterdayTicks.current.set(row.key, tasks.tick(row));
    else if (yesterdayTicks.current.has(row.key)) void undo(yesterdayTicks.current.get(row.key)!);
    else say("Take it back on the board");
  };
  /** Everything put off goes to tomorrow, each in its own way (now-model tomorrowWay); a must stays put off. */
  function allTomorrow() {
    if (stale()) return;
    const going = (way: ReturnType<typeof tomorrowWay>) => waiting.filter((i) => tomorrowWay(i, today) === way);
    // Skips first: they can't be taken back, and what comes after them can.
    for (const i of going("skip")) if (i.kind === "task") tasks.skip(i.row);
    for (const i of going("move")) {
      if (i.kind === "work") tasks.workLater(i.work, "tomorrow", "Moved to tomorrow");
      else if (i.kind === "task") tasks.move(i.row, addDays(today, 1), "tomorrow");
    }
    const back = going("back").map((i) => i.id);
    setPicked((p) => p.filter((x) => !back.includes(x)));
    setPut((p) => afterTomorrow(p, waiting, today));
    setCurrentId(null);
    setClosed(true);
    say(tomorrowSaid(waiting, today));
  }

  // ── A lighter day, and what was left over ──────────────────────────────
  /** Neither of the two is asked again by itself today. */
  function leaveShort() {
    if (askLight === "check") setAside(LIGHT_NO);
    if (leftUp && leftUp.days !== null) setAside(LEFT_ID);
    setAskLight(null);
    setLeftUp(null);
  }
  const openShort = (what: "light" | "left") => {
    clearOver();
    if (what === "light") setAskLight("hand");
    else setLeftUp({ days: null, picks: {} });
    closeBox();
    setToStage((n) => n + 1);
    say("");
  };
  function keepList() {
    setAside(LIGHT_NO);
    setAskLight(null);
    // The goal felt stuck, or far: its practice comes up now, and small.
    if (small !== null) {
      setPut((p) => askedAgain(p, [small]));
      setCurrentId(small);
    }
  }
  /** Each thing that goes takes the way "Tomorrow" sends it (now-model tomorrowWay), all of them in one write. */
  function makeLighter() {
    if (stale()) return;
    const { rest } = lighter;
    const rows = (way: ReturnType<typeof tomorrowWay>) => rest.flatMap((i) => (i.kind === "task" && tomorrowWay(i, today) === way ? [i.row] : []));
    const was = { put, picked, by: askLight };
    const did = skipped(afterTomorrow(put, rest, today), LIGHT);
    const back = () => {
      setPut((p) => lighterBack(was.put, did, p));
      setPicked((p) => [...new Set([...was.picked, ...p])]);
      setCurrentId(null);
    };
    const u = tasks.sort(
      { moves: rows("move").map((row) => ({ row, to: addDays(today, 1) })), skips: rows("skip"), drops: [], work: rest.flatMap((i) => (i.kind === "work" && tomorrowWay(i, today) === "move" ? [i.work] : [])) },
      {
        what: "a lighter day",
        undone: "Back to your full list",
        until: serverNow() + ALL_DAY,
        onLost: () => {
          back();
          setPut((p) => askedAgain(p, [LIGHT_NO]));
          setAskLight(was.by);
          setUndos((prev) => prev.filter((x) => x.id !== u.id));
        },
      }
    );
    addUndo({
      ...u,
      run: async () => {
        const why = await u.run();
        if (why === null) back();
        return why;
      },
    });
    const gone = new Set(rest.filter((i) => tomorrowWay(i, today) === "back").map((i) => i.id));
    setPicked((p) => p.filter((x) => !gone.has(x)));
    setPut((p) => skipped(afterTomorrow(p, rest, today), LIGHT));
    setAskLight(null);
    setCurrentId(null);
    setFront(null);
    say(lighterSaid(asked.length - lighter.rest.length));
  }
  function saveLeft() {
    if (!leftUp || stale()) return;
    const was = leftUp;
    const plan = leftPlanOf(leftovers, was.picks, today);
    setAside(LEFT_ID);
    setLeftUp(null);
    setCurrentId(null);
    say(leftSaid(plan));
    if (plan.moves.length + plan.drops.length + plan.work.length === 0) return;
    const u = tasks.sort(
      { moves: plan.moves, skips: [], drops: plan.drops, work: plan.work },
      {
        what: "what was left over",
        undone: "All back where they were",
        until: serverNow() + (plan.drops.length > 0 ? UNDO_WINDOW_MS : ALL_DAY),
        onLost: () => {
          setPut((p) => askedAgain(p, [LEFT_ID]));
          setLeftUp(was);
          setUndos((prev) => prev.filter((x) => x.id !== u.id));
        },
      }
    );
    addUndo(u);
  }

  // ── The box ────────────────────────────────────────────────────────────
  const ctx = useMemo<BoxContext>(() => {
    const all = [...board.must, ...board.todayRows, ...board.anytime];
    const asRow = (r: BoardRow) => ({ id: r.template.id, title: r.template.title, exercise: r.template.category === "EXERCISE" });
    return { today, unit: data.weight.unit, moves: data.moves, rows: all.filter((r) => r.state === "open" && !r.auto && !r.proof && !r.pages).map(asRow), kept: all.filter((r) => r.state === "done").map(asRow) };
  }, [board, today, data.weight.unit, data.moves]);
  const boardRef = useRef(board);
  useEffect(() => {
    boardRef.current = board;
  });
  const rowOf = (templateId: string) => {
    const b = boardRef.current;
    return [...b.must, ...b.todayRows, ...b.anytime].find((r) => r.template.id === templateId);
  };
  const openBox = useCallback(
    (seed?: string) => {
      // A button that says what it puts in the box puts that there.
      hold((h) => (seed ? openedWith(h, seed) : isBareStart(h.box.text) ? { ...h, box: NO_DRAFT } : h));
      setLearn(false);
      setOpen("box");
    },
    [hold]
  );
  /** The box, asking for a card. */
  const openLearn = () => {
    hold((h) => openedWith(h, ""));
    setLearn(true);
    setOpen("box");
  };
  const boxOpen = useRef(false);
  useEffect(() => {
    boxOpen.current = open === "box";
  }, [open]);
  const onLanded = (sent: Draft, left: Draft) => {
    hardDay(sent);
    hold((h) => landed(h, sent, left));
  };
  const onFailed = (error: string, sent: Draft) => {
    say(error);
    hold((h) => unsent(h, sent, boxOpen.current));
  };
  useEffect(() => {
    const onAsk = (e: Event) => {
      e.stopImmediatePropagation();
      const req = (e as CustomEvent<CaptureRequest | undefined>).detail;
      openBox(req?.text ?? (req?.mode ? (CAPTURE_MODE_START[req.mode] ?? undefined) : undefined));
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const modal = document.querySelector(MODAL_OPEN_SELECTOR) !== null;
      if (modal || !isCaptureHotkey(e, target, false, modal)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openBox();
    };
    window.addEventListener(CAPTURE_EVENT, onAsk, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener(CAPTURE_EVENT, onAsk, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [openBox]);

  function onSaved(reading: Reading, saved: Extract<Saved, { ok: true }>, more: boolean) {
    if (!more) closeBox();
    if (saved.said) say(saved.said);
    setLink(saved.link && saved.said ? { ...saved.link, said: saved.said } : null);
    const id = `box:${serverNow()}:${undos.length}`;
    if (saved.log) setLogged((l) => [...l, { id, ...saved.log! }]);
    if (reading?.kind === "mood") {
      setMoodDone(true);
      goalFeltLow.current = false;
      checkedUp({ valence: reading.valence, stress: null }, saved.answer ?? null);
      if (lightMay(put) && isHard({ valence: reading.valence, stress: null })) setAskLight("check");
      if (saved.answer) {
        // Its answer takes the screen, as the check-up's does, and the focus with it.
        setReply(saved.answer);
        setToStage((n) => n + 1);
      }
    }
    const wasToday = reading?.kind === "weight" && !/yesterday/.test(reading.will);
    if (wasToday) setWeighDone(true);
    // A row ticked by its own line has its Undo already.
    if (!saved.undo) {
      if (reading?.kind !== "tick") addUndo(noUndo(id));
      return;
    }
    const { ms, run, what, undone } = saved.undo;
    addUndo({
      id,
      what,
      undone,
      until: serverNow() + ms,
      run: async () => {
        const why = await run();
        if (why) return why;
        setLogged((l) => l.filter((x) => x.id !== id));
        // Asked before the box answered it: it is asked again. One that was logged earlier stays done.
        if (reading?.kind === "mood" && data.mood.ask) setMoodDone(false);
        if (reading?.kind === "mood") {
          setReply(null);
          uncheckedUp();
          hold((h) => gaveBack(h, { ...NO_DRAFT, text: reading.line }, boxOpen.current));
        }
        if (wasToday && data.weight.ask) setWeighDone(false);
        return null;
      },
    });
  }

  const rowById = (templateId: string): { row: BoardRow; asked: boolean } | null => {
    const hit = items.find((i) => i.kind === "task" && i.row.template.id === templateId);
    if (hit && hit.kind === "task") return { row: hit.row, asked: true };
    const any = board.anytime.find((r) => r.template.id === templateId && r.state === "open");
    return any ? { row: any, asked: false } : null;
  };
  const frontTask = (templateId: string) => {
    const hit = rowById(templateId);
    if (hit?.asked) bring(taskId(hit.row));
    else if (hit) pick(hit.row);
  };

  // ── Everything ─────────────────────────────────────────────────────────
  const tomorrow = addDays(today, 1);
  const coming = useMemo(() => {
    const onToday = new Set([...board.must, ...board.todayRows].map((r) => r.template.id).concat(board.deferred.map((d) => d.templateId)));
    return [...board.laterRows.map((r) => ({ id: r.templateId, title: r.title, day: r.day, once: true })), ...upcomingOf(boardData, onToday).map((u) => ({ id: u.templateId, title: u.title, day: u.next, once: false }))].sort((a, b) => a.day.localeCompare(b.day));
  }, [board, boardData]);
  // The figures are whole only for cards all rated since the page opened, and once they are behind you.
  const cardsHere = reviewedToday <= cards.done;
  const doneRows = [...board.must, ...board.todayRows, ...board.anytime, ...board.yesterdayRows].filter((r) => r.state === "done");
  const log: AllRow[] = [
    ...logged.map((l) => ({ id: l.id, name: l.name, end: l.what, href: l.href })),
    ...tasks.workKept.map((w) => ({ id: `w:${w.id}`, name: w.title, end: "done" })),
    ...(typeof weighDone === "number" ? [{ id: "weigh", name: "Weigh-in", end: formatWeight(weighDone, data.weight.unit) }] : []),
    ...(reviewedToday > 0 ? [{ id: "cards", name: many(reviewedToday, "card"), end: !cardsHere ? "reviewed" : cards.right === cards.done ? "all right" : `${cards.right} right`, moves: cardsHere && current?.kind !== "cards" ? cards.moves : null }] : []),
    ...doneRows.map((r) => ({ id: r.key, name: r.template.title, end: (r.paid && paidXp(r.paid.xp)) || "done" })),
  ];
  const yesterday = board.yesterdayRows.filter((r) => r.state === "open" && !picked.includes(taskId(r)));
  const anytime = board.anytime.filter((r) => r.state === "open" && !r.side && !picked.includes(taskId(r)));
  const spare = anytime[0] ?? null;
  const { weekReview, question } = data;
  const weekTo = weekReview && weekHref(weekReview.monday);
  const weekAway = (p: Put, on: boolean): Put => awayTill(p, "review", on && weekReview ? weekOverOf(weekReview.monday) : null);
  // Opened once, from here or from See all, it makes way for the other offers. The row in See all stays until the page has marked it.
  const weekOpened = () => setPut((p) => weekAway(p, true));
  const lookBack = weekReview !== null && awayUntil(put, "review") === null;
  const questionHref = question && `/add?draft=${encodeURIComponent(question.id)}`;
  const goalWay = data.year.stands ? null : data.year.draft ? { lead: "It isn't in your day yet", name: "Finish setting up your year", href: YEAR_HREF } : goalOfferOf(data.mainGoal, data.unplanned);
  const did = doneRows.length > 0 || reviewedToday > 0 || tasks.workKept.length > 0 || data.cards.today > 0 || (data.chest !== null && data.chest.state !== "locked") || logged.some((l) => !l.check) || data.days?.todayDone === true || tries.length > 0;
  const goalAway = awayUntil(put, "goal") !== null;
  // None set at all: asked once something is done, on any such day, until there is one. Before that the screen itself asks.
  const goalOffer = goalWay?.first && (!did || goalAway) ? null : goalWay;
  const starts = startsOf({
    clear: ended && !data.cardsFailed && cardsMore === 0 && staying.length === 0 && (goalWay === null || goalWay.first === true),
    did,
    // Only what was typed today leaves the question up: its People stand where the words are.
    noGoal: goalAway || data.heavy || endQuote === null || put.skip.includes(HARD_CHECK),
    putAway: closed || isLight(put) || [...board.must, ...board.todayRows].some((r) => r.state === "skipped"),
    goals: data.mainGoal,
    repeats: boardData.templates.some((t) => t.recurrence !== null && t.completedAt === null && !isGoalTaskKey(t.captureKey)),
    cards: data.cards.total,
    visited: data.visited,
  });
  const begin = starts.length > 0;
  const wayOf = (q: QuestView["quest"]) => threeWay(q, { asked, anytime, cardsMore });
  /** Only from a tap. */
  const goWay = (way: ThreeWay) => {
    if ("bring" in way) bring(way.bring);
    else if ("pick" in way) pick(way.pick);
    else if ("open" in way) ({ cards: moreCards, learn: openLearn, box: () => openBox() })[way.open]();
  };
  const last = data.chest?.state === "locked" ? threeLeft(live, data.chest.need, tasksDone) : null;
  const lastWay = last && wayOf(last.quest);
  // A first place is offered once in a week: on the day it was, it stays.
  const placeAway = awayUntil(put, "place");
  const place = data.visited === false && data.mainGoal?.any === true && (placeAway === null || placeAway === addDays(today, AWAY_DAYS));
  // On a lighter day nothing more is asked for: no extra card, no extra task.
  const offer = endOfferOf({ failed: data.cardsFailed, cardsMore, open: staying.length, hard: heavy, review: lookBack, goal: goalOffer !== null, question: question !== null, three: lastWay !== null, learn: !isLight(put) && data.cards.today === 0, spare: !isLight(put) && (place || spare !== null) });
  // Two things at most: the chest of a day well done, then this. Beside a start only the
  // week to look back at, and not under the question for a goal.
  const endOffer = !begin ? offer : lookBack && !heavy && !starts.includes("goal") ? "review" : null;
  const notNow = (what: "goal" | "review") => {
    const away = (p: Put, on: boolean) => (what === "review" ? weekAway(p, on) : putAway(p, "goal", on ? today : null));
    setPut((p) => away(p, true));
    addUndo({
      id: `away:${serverNow()}`,
      what: "Not now",
      undone: "Back again",
      until: serverNow() + ALL_DAY,
      run: async () => {
        setPut((p) => away(p, false));
        return null;
      },
    });
    say(what === "review" ? "Put away until next week" : "Put away for a week");
    setToStage((n) => n + 1);
  };
  // On a hard day they are under "See all" alone.
  const oldName = oldChest === null ? undefined : chestDayWords(oldChest, today);
  const oldOffer = !oldSeen && !heavy && oldName && <Offer lead="It waited for you" name={`Open ${oldName.replace(/^Y/, "y")}`} onClick={() => armed(() => showChest("yesterday"))} />;
  const chestOffer = chestReady(data.chest) && !heavy && <Offer lead="You did enough for it" name="Open today's chest" onClick={() => armed(openTodays)} />;
  // A pick that waits, once today's own chest is open: never the two of them together.
  const twoOffer = waitingTwo && !begin && !heavy && !chestReady(data.chest) && !put.skip.includes(pickId(waitingTwo)) && <Offer lead="From your chest" name={PICK_FIND_TITLE} onClick={() => armed(() => showTwo(waitingTwo))} />;
  const at = (id: string, offer: ReactNode) => (offer ? [<Fragment key={id}>{offer}</Fragment>] : []);
  const offers: ReactNode[] = [
    ...at("failed", data.cardsFailed && <Offer lead="Check the connection" name={loading ? "Loading" : "Try again"} onClick={refresh} />),
    ...at("more", cardsMore > 0 && !heavy && !isLight(put) && <Offer lead={`${many(cardsMore, "more card")} to review`} name={loading ? "Loading" : "Keep going"} onClick={() => armed(moreCards)} />),
    ...at("chest-y", oldOffer),
    ...at("chest", chestOffer),
    ...at("pick", twoOffer),
    ...at("goal", endOffer === "goal" && goalOffer && <Offer lead={goalOffer.lead} name={goalOffer.name} href={goalOffer.href} armed={armed} onAway={goalOffer.first && (() => armed(() => notNow("goal")))} />),
    ...at("question", endOffer === "question" && question && questionHref && <Offer lead={`You ${question.asks ? "asked" : "wrote"} this ${whenAsked(question.day, today)}`} name={question.text} href={questionHref} armed={armed} />),
    ...at("three", endOffer === "three" && last && lastWay && <Offer lead={threeLead(last.quest, tasksDone)} name={threeName(last.quest, tasksDone)} {...("href" in lastWay ? { ...lastWay, armed } : { onClick: () => armed(() => goWay(lastWay)) })} />),
    ...at("review", endOffer === "review" && weekTo && <Offer lead={REVIEW_SUB} name={REVIEW_NAME} href={weekTo} armed={armed} onGo={weekOpened} onAway={() => armed(() => notNow("review"))} />),
    ...at("learn", endOffer === "learn" && <Offer lead="One sentence is enough" name={LEARN_TITLE} onClick={() => armed(openLearn)} />),
    ...at("spare", endOffer === "spare" && (place ? <Offer lead="Somewhere worth going back to" name="Save a place you like" href="/places/new" armed={armed} /> : spare && <Offer lead="Time for one more?" name={spare.template.title} onClick={() => armed(() => pick(spare))} />)),
  ];
  // Offered is seen: not again for a week.
  const placeUp = atEnd && endOffer === "spare" && place && placeAway === null && offers.length <= OFFERS_SHOWN;
  useEffect(() => {
    if (!placeUp) return;
    const t = window.setTimeout(() => setPut((p) => (awayUntil(p, "place") === null ? putAway(p, "place", today) : p)), 0);
    return () => window.clearTimeout(t);
  }, [placeUp, today]);
  const cardsRow: AllRow[] = cardsMore > 0 ? [{ id: "more", name: `${many(cardsMore, "more card")} to review`, sub: spanOf(cardsMore / 3), go: moreCards }] : [];
  // A perk and a gift are picked on You: one quiet line here, and a dot on See all until You was opened. On a hard day neither.
  const picksUp = useSyncExternalStore(noSubscribe, () => data.picksNew !== null && picksNew(data.picksNew, readPicks()), () => data.picksNew !== null);
  const picksDot = picksUp && !heavy;
  const picksWords = heavy ? null : data.perkWaits && data.emblemWaits ? "A perk and a gift to pick" : data.perkWaits ? "1 perk to pick" : data.emblemWaits ? "A gift to pick" : null;
  const sections: AllSection[] = [
    {
      title: "Two of these open the chest",
      rows: [
        ...live.map(({ quest, done, slot }): AllRow => {
          const way = done ? null : wayOf(quest);
          return { id: `three:${slot}`, name: threeName(quest), sub: questLabelOf(quest), check: done, ...(way && ("href" in way ? way : { go: () => goWay(way) })) };
        }),
        ...(!oldSeen && oldName ? [{ id: "chest-y", name: oldName, sub: "Ready to open", go: () => showChest("yesterday") }] : []),
        ...(data.three.length > 0 && chestReady(data.chest) ? [{ id: "chest", name: "Today's chest", sub: "Ready to open", go: openTodays }] : []),
        ...(waitingTwo ? [{ id: "pick", name: PICK_FIND_TITLE, sub: "From your chest", go: () => showTwo(waitingTwo) }] : []),
      ],
    },
    {
      title: "Still to do today",
      rows: [
        ...(data.cardsFailed ? [{ id: "failed", name: "Your cards didn't load", sub: "Try again", go: refresh }] : []),
        ...asked.map((i) => ({
          id: i.id,
          name: listName(i),
          sub: [i.kind === "mood" ? "5 seconds" : i.kind === "weigh" ? null : i.note, waiting.includes(i) ? "later" : null].filter(Boolean).join(", ") || null,
          tone: i.tone,
          go: () => bring(i.id),
        })),
        ...cardsRow,
        ...(queue.length > 0 ? [{ id: "stop", name: "Stop for today", sub: "Puts off everything still to do", go: stopForToday }] : []),
        ...(canLighten(lighter) ? [{ id: "light", name: "A lighter day", sub: "Keeps what fits today, the rest waits", go: () => openShort("light") }] : []),
        ...(leftovers.length >= LEFT_MIN ? [{ id: "left", name: `${many(leftovers.length, "thing")} left over`, sub: "Keep, move or drop", go: () => openShort("left") }] : []),
      ],
    },
    { title: "Still open from yesterday", rows: yesterday.map((r) => ({ id: r.key, name: r.template.title, sub: "Did you do it?", tone: "late" as const, go: () => pick(r) })) },
    {
      title: "Needs you",
      rows: [
        ...(weekTo ? [{ id: "week", name: REVIEW_NAME, sub: REVIEW_SUB, href: weekTo, onGo: weekOpened }] : []),
        ...data.asks
          .filter((a) => a.href && !["/today", "/review", "/now", "/"].includes(a.href) && a.id !== WEEK_REVIEW_NOTICE)
          .slice(0, 5)
          .map((a) => ({ id: a.id, name: a.title, sub: a.detail, href: a.href })),
        ...(question && questionHref ? [{ id: "question", name: question.text, sub: "Needs your answer", href: questionHref }] : []),
      ],
    },
    {
      title: "Coming up",
      rows: coming.slice(0, COMING_SHOWN).map((c) => ({
        id: c.id,
        name: c.title,
        sub: dayOf(c.day, today),
        ...(c.once
          ? {
              act: {
                name: "Do today",
                say: `Do ${c.title} today`,
                go: () => {
                  if (stale()) return;
                  setFront(`t:${c.id}`);
                  setOpen(null);
                  tasks.today(c.id, c.title);
                },
              },
            }
          : {}),
      })),
    },
    {
      title: "Dropped",
      rows: (data.dropped ?? []).map((d) => ({
        id: `dropped:${d.id}`,
        name: d.title,
        sub: droppedLine(d.day, today),
        act: {
          name: "Bring back",
          say: `Bring ${d.title} back`,
          go: () => {
            if (stale()) return;
            closeBox();
            tasks.bringBack(d.id, d.title);
          },
        },
      })),
    },
    { title: "Anytime", rows: anytime.slice(0, 12).map((r) => ({ id: r.key, name: r.template.title, sub: spanOf(r.estMinutes), go: () => pick(r) })) },
    {
      title: "Look up",
      rows: [
        { id: "brain", name: "Brain", sub: "Every card and note", href: "/library" },
        { id: "goals", name: "Your year", sub: "Your main goal and two smaller ones", href: YEAR_HREF },
        { id: "board", name: "Tasks", sub: "The full board, habits and rules", href: "/today" },
        { id: "work", name: "Work", sub: "Customers, deals and orders", href: "/work" },
        { id: "body", name: "Body", sub: data.weight.kg === null ? "Weight, training and mood" : `${formatWeight(typeof weighDone === "number" ? weighDone : data.weight.kg, data.weight.unit)}, training and mood`, href: "/train" },
        { id: "quotes", name: "Quotes", sub: "Kept, your own and all of them", href: "/train/mind/quotes" },
        { id: "places", name: "Places", sub: "Where you've been", href: "/places" },
        ...(data.collect && data.collect.objects > 0 ? [{ id: "collection", name: "Collection", sub: collectionWords(data.collect), href: COLLECTION_PATH }] : []),
        { id: "you", name: "You", sub: picksWords ?? "Level, skills and settings", href: "/you" },
      ],
    },
    { title: "Done today", rows: log.map((l) => ({ ...l, id: `d:${l.id}` })) },
  ];

  // ── Focus, and the double tap ──────────────────────────────────────────
  // In the order they are drawn: what is over the list, then the thing itself.
  const yearNow = current?.kind === "task" ? yearOf(current.row) : null;
  const shownKey = welcome ? `welcome:${welcome.set}` : stay ? stay.item.id : yearHow ? `how:${yearHow.of.key}` : passed !== null ? (passed.words ? "passed" : "passed:wait") : reply !== null ? (reply === "wait" ? "reply:wait" : "reply") : lightUp ? "light" : leftShown ? "left" : cardsDone ? "cards:done" : two ? pickId(two) : chestUp ? `chest:${chestUp.of}` : current ? (current.kind === "cards" && cards.card ? `cards:${cards.at}:${cards.card.id}` : current.id) : resting ? "waiting" : "end";
  const stage = useRef<HTMLDivElement | null>(null);
  const first = useRef(true);
  useEffect(() => {
    shownAt.current = performance.now();
    if (first.current) {
      first.current = false;
      return;
    }
    // The button that was tapped left with its thing: the focus goes to what took its place, never to nowhere.
    if (document.activeElement === document.body || document.activeElement === null) stage.current?.focus({ preventScroll: true });
  }, [shownKey]);
  // On the finished screen an offer takes the place of the one before it, and of its "Not now".
  const offerUp = atEnd ? `${endOffer}` : "";
  useEffect(() => {
    shownAt.current = performance.now();
  }, [offerUp]);
  const staged = useRef(0);
  useEffect(() => {
    if (staged.current === toStage || open !== null) return;
    staged.current = toStage;
    stage.current?.focus({ preventScroll: true });
  }, [toStage, open]);
  const lineLeft = left.n > 0 ? leftLine(left) : progress.done > 0 && !begin ? "All done" : "Nothing due";
  const main = data.mainGoal?.main ?? null;
  const endGoal = data.year.stands ? yearEndOf(data.year.end, heavy) : main && endGoalOf(main, { ahead: goalAheadOf([...rows, ...board.yesterdayRows], boardData.instances, data.mainGoal, today), hard: heavy, today });
  // How near the chest is. Not on a hard day, nor before there is anything to do.
  // What a lighter day put away is not named as next.
  const reachable = (q: QuestView["quest"]) => {
    const way = wayOf(q);
    return way !== null && (!isLight(put) || "bring" in way);
  };
  const onTask = visible?.kind === "task" ? visible : null;
  const chestLine = heavy || begin || welcome !== null || lightUp || leftShown ? null : chestLineOf({ three: live, chest: data.chest, tasksDone, row: onTask && onTask.row, minimum: onTask !== null && smallId === onTask.id, cards: visible?.kind === "cards", can: reachable });
  const nextDay = [cards_(data.cards.tomorrow), tasks_(coming.filter((c) => c.day === tomorrow).length)].filter(Boolean).join(" and ");

  const tomorrowWords = resting ? tomorrowLine(waiting, today) : "";
  const saidLink = link !== null && !cards.stalled && link.said === said ? link : null;

  /** The finished screen has the bar and the sky itself. */
  const finished = atEnd && xp > 0 && !begin;
  const frame: FrameProps = { stage, shownKey };
  return (
    <div className="nw" data-nw="" data-rings={rings || undefined}>
      <section className="nw-main" aria-label="Now" onPointerDownCapture={stay ? () => setStay(null) : undefined}>
        {!finished && (
          <div className="nw-glow" data-kept={data.chest && data.chest.state !== "locked" ? "" : undefined} style={{ ["--glow" as string]: shareOf(progress).toFixed(3) }} aria-hidden="true">
            <i />
            <i />
          </div>
        )}
        {!finished && (
          <header className="nw-top">
            <LevelBar view={data.level} xp={xp} quiet={heavy} />
            <p>
              <span>{lineLeft}</span>
              {visible?.kind === "cards" && cards.of > 1 && (
                <span>
                  Card {cards.at} of {cards.of}
                </span>
              )}
              {visible !== null && visible.kind !== "cards" && closeDayProminent(clock) && (
                <button type="button" className="nw-text nw-stop" onClick={stopForToday}>
                  Stop for today
                </button>
              )}
            </p>
            {/* With the chest itself up, or the pick it held, there is no way out of it up here; with nothing up, the offer below opens it. */}
            {chestLine && <ChestLine line={chestLine} still={chestUp !== null || two !== null || (visible === null && !covered)} onOpen={() => armed(openTodays)} kept={data.collect?.lastFind ? COLLECTION_PATH : null} armed={armed} />}
          </header>
        )}

        {welcome ? (
          <Welcome stage={stage} total={welcome.total} level={data.level.level || null} set={welcome.set} busy={welcome.busy} onAway={welcome.away ? null : () => armed(() => void setDaysAside())} onStart={() => armed(startAfter)} />
        ) : stay ? (
          <Task key={stay.item.id} {...frame} item={stay.item} tasks={tasks} mainGoal={data.mainGoal} small={stay.small} done={stay.mvv ? "small" : "all"} yesLine={null} onDone={() => setStay(null)} today={today} />
        ) : yearHow !== null ? (
          <YearHow key={yearHow.of.key} {...frame} of={yearHow.of} was={yearHow.told} onTell={(t) => armed(() => tellYear(yearHow.of, t))} />
        ) : passed !== null ? (
          <Passed {...frame} words={passed.words} quiet={heavy} onNext={() => armed(() => setPassed(null))} />
        ) : reply !== null ? (
          <Reply {...frame} reply={reply} onNext={(quote) => armed(() => afterReply(quote))} say={say} />
        ) : lightUp ? (
          <LighterDay stage={stage} plan={lighter} today={today} onKeep={() => armed(keepList)} onLighter={() => armed(makeLighter)} />
        ) : leftShown ? (
          <LeftOver stage={stage} things={leftovers} picks={leftUp.picks} days={leftUp.days} today={today} onPick={(picks) => setLeftUp({ ...leftUp, picks })} onLater={() => armed(leaveShort)} onSave={() => armed(saveLeft)} />
        ) : cardsDone !== null ? (
          <CardsDone stage={stage} right={cardsDone.right} of={cardsDone.of} onNext={() => armed(() => setCardsDone(null))} />
        ) : two !== null ? (
          <PickFind
            key={two.day}
            stage={stage}
            choice={two}
            onPick={async (day, which) => {
              const res = await reach(() => pickFind(day, which, REFRESH));
              // For good: Undo must not reach past it.
              if (res.ok) addUndo(noUndo(pickId(two)));
              return res;
            }}
            onKeep={() => armed(leaveTwo)}
            onDone={() => armed(leaveTwo)}
            onKeepLine={keepLine}
          />
        ) : chestUp !== null ? (
          <ChestStage
            key={chestUp.of}
            stage={stage}
            chest={chestUp.view}
            of={chestUp.of}
            name={chestUp.of === "yesterday" && chestUp.view.yesterday ? chestDayWords(chestUp.view.yesterday.day, today) : undefined}
            trim={data.trim}
            finds={data.collect?.odds ?? null}
            onKeepLine={keepLine}
            open={async () => {
              const was = chestUp.view.yesterday;
              const old = chestUp.of === "yesterday" ? was : null;
              if (old) writeRevealed(old.day);
              const res = old ? { ok: true as const, value: { receipt: old.receipt, show: old.show, duplicate: false } } : await reach(() => openChest(REFRESH), CHEST_FAILED);
              const both = res.ok ? res.value.show?.choice : null;
              setHeldTwo(both && both.picked === null ? both : null);
              return res;
            }}
            onNext={() => armed(leaveChest)}
            onLater={() => armed(leaveChest)}
          />
        ) : (
          <>
            {current?.kind === "mood" && <Mood key="mood" {...frame} cell={cell} onCell={setCell} told={told} onTold={setTold} goal={data.mood.goal} onSave={saveMood} onSkip={() => armed(() => skip(current))} armed={armed} />}
            {current?.kind === "weigh" && <Weigh key="weigh" {...frame} weight={data.weight} figure={figure} onFigure={setFigure} onSave={saveWeight} onSkip={() => armed(() => skip(current))} armed={armed} />}
            {current?.kind === "yesterday" && (
              <Yesterday
                key="yesterday"
                {...frame}
                item={current}
                rows={board.yesterdayRows}
                onTick={(row, on) => armed(() => tickYesterday(row, on))}
                onLater={() => armed(() => later(current))}
                onAll={() => armed(() => skip(current))}
              />
            )}
            {current?.kind === "cards" && cards.card && (
              <Card key={shownKey} {...frame} cards={cards} today={today} answer={typed?.of === shownKey ? typed.text : null} onAnswer={(text) => setTyped({ of: shownKey, text })} onShow={clearCardLine} onRate={rate} onPick={pickOption} onNext={nextCard} onLater={() => armed(() => later(current))} armed={armed} onTyping={setTyping} sheetOpen={open !== null} />
            )}
            {current?.kind === "task" && yearNow && (
              <YearTask key={current.id} {...frame} of={yearNow} minutes={spanOf(current.row.estMinutes)} small={smallId === current.id} busy={yearBusy} yesLine={doneLine(current.row, smallId === current.id)} onDone={(opts) => armed(() => tick(current.row, opts))} onLater={() => armed(() => later(current))} onProof={(ok, figure) => armed(() => proofOf(yearNow, ok, figure))} onAnother={(why) => armed(() => anotherOf(yearNow, why))} pushKey={yearNow.muted ? null : data.year.pushKey} />
            )}
            {((current?.kind === "task" && !yearNow) || current?.kind === "ideas") && (
              <Task key={current.id} {...frame} item={current} tasks={tasks} mainGoal={data.mainGoal} small={smallId === current.id} yesLine={doneLine(current.row, smallId === current.id)} onDone={(opts) => armed(() => tick(current.row, opts))} onStep={(id, on) => !stale() && tasks.step(current.row, id, on)} onLater={() => armed(() => later(current))} onDay={() => setOpen("day")} trying={!heavy} onNotYet={() => armed(() => notYet(current.row))} onSkip={() => armed(() => !stale() && tasks.skip(current.row))} onBox={() => openBox()} today={today} />
            )}
            {current?.kind === "work" && (
              <Item key={current.id} {...frame} note={current.note} tone={current.tone} title={current.title} extra={<TextButton onClick={() => setOpen("day")}>Another day</TextButton>}>
                <Pair no="Later" yes="Done" onNo={() => armed(() => later(current))} onYes={() => armed(() => !stale() && tasks.workDone(current.work))} />
              </Item>
            )}

            {resting && (
              <div className="nw-scroll" key="waiting">
                <div className="nw-item" ref={stage} tabIndex={-1}>
                  <h1 data-len="s">The rest is for later</h1>
                  <Waits items={waiting} onPick={bring} />
                </div>
              </div>
            )}
            {resting && (
              <div className="nw-acts">
                {oldOffer || chestOffer}
                {tomorrowWords && (
                  <p className="nw-note" id="nw-tomorrow">
                    {tomorrowWords}
                  </p>
                )}
                <div className="nw-pair">
                  <button type="button" className="nw-act" aria-describedby={tomorrowWords ? "nw-tomorrow" : undefined} onClick={() => armed(allTomorrow)}>
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    className="nw-act yes"
                    onClick={() => armed(() => {
                      setPut((p) => ({ ...p, later: [] }));
                      say("");
                    })}
                  >
                    {waiting.length === 1 ? "Do it now" : "Do them now"}
                  </button>
                </div>
              </div>
            )}

            {ended && (
              <NowEnd
                key="end"
                stage={stage}
                title={data.cardsFailed ? "Your cards didn't load." : staying.length > 0 || cardsMore > 0 ? "That's the list." : "That's today."}
                earned={paidXp(xpToday)}
                reward={xp > 0 ? { level, xp, from: bar.from, days: data.days, plain: heavy, seals: sealLines(sealsNow, heavy ? [] : data.collect?.fresh.map((x) => x.title)), lastWeek: data.lastWeekMp === null || heavy ? null : `Last week paid ${data.lastWeekMp} MP` } : null}
                find={heavy ? null : (data.collect?.lastFind ?? null)}
                fresh={heavy ? [] : data.collect?.fresh}
                quote={moodIs ? (endQuote === undefined ? data.quote : endQuote) : null}
                starts={starts}
                ask={{ year: data.year.year, onHard: typedHard, people: <People /> }}
                since={moodIs && !heavy ? data.since : null}
                onLine={openBox}
                onLearn={openLearn}
                armed={armed}
                staying={staying}
                onPick={bring}
                log={log}
                goal={endGoal}
                quiet={heavy}
                // Ready has its offer below, and what an opened one held is on this screen. The offer names what is next.
                chest={finished && chestLine?.state === "locked" && <ChestLine line={{ ...chestLine, next: null }} still />}
                nextDay={nextDay}
              >
                {offers.slice(0, OFFERS_SHOWN)}
              </NowEnd>
            )}
          </>
        )}

        <div className="nw-line" data-to={saidLink ? "" : undefined}>
          <p className="nw-said" role="status">
            {cards.stalled ? "Waiting for the connection. Your ratings are kept" : said}
          </p>
          {saidLink && (
            <Link className="nw-text" href={saidLink.href} prefetch={false}>
              {saidLink.label}
            </Link>
          )}
        </div>
        <nav className="nw-foot" aria-label="Screen">
          <button type="button" className="nw-text" onClick={() => void undo(undoable)} aria-disabled={!undoable || undoing} aria-label={undoable ? `Undo ${undoable.what}` : "Undo, nothing to take back"}>
            Undo
          </button>
          <button type="button" className="nw-plus" aria-label={mounted && isOwn(draft) ? "Write, do or find anything. It holds what you typed" : "Write, do or find anything"} aria-haspopup="dialog" onClick={() => openBox()}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {isOwn(draft) && <i aria-hidden="true" />}
          </button>
          <button type="button" className="nw-text nw-see" aria-haspopup="dialog" onClick={() => setOpen("all")}>
            See all
            {picksDot && (
              <>
                <span className="sr-only">, something to pick on You</span>
                <i aria-hidden="true" />
              </>
            )}
          </button>
        </nav>
      </section>

      <aside className="nw-side" aria-label="Everything">
        <NowAll sections={sections} onFind={() => openBox(FIND_START)} heading />
      </aside>

      <Sheet open={open === "all"} onClose={() => setOpen(null)} title="Everything" className="nw-all" id="nw-all">
        <NowAll sections={sections} onFind={() => openBox(FIND_START)} heading={false} />
      </Sheet>

      <NowBox
        open={open === "box"}
        learn={learn}
        onLearnOver={() => setLearn(false)}
        onClose={closeBox}
        draft={draft}
        onDraft={(d) => hold((h) => ({ ...h, box: d }))}
        onLanded={onLanded}
        ctx={ctx}
        people={<People />}
        ready={() => !stale()}
        tools={{
          unit: data.weight.unit,
          tick: (templateId, opts) => {
            const row = rowOf(templateId);
            return row ? tasks.tick(row, opts) : null;
          },
          instanceOf: (templateId) => rowOf(templateId)?.instanceId ?? null,
          refresh,
          year: data.year.open,
        }}
        onSaved={onSaved}
        onFailed={onFailed}
        canFront={(id) => rowById(id) !== null}
        onFront={frontTask}
      />

      <Sheet open={open === "day" && (current?.kind === "task" || current?.kind === "work")} onClose={() => setOpen(null)} title="Move it to" className="nw-day" id="nw-day">
        <ul className="nw-days">
          {current?.kind === "task" &&
            daysOffered(today, (d) => moveBlockOf(current.row.template, d, today)).map((d) => (
              <li key={d.day}>
                <button
                  type="button"
                  className="nw-row"
                  onClick={() => {
                    setOpen(null);
                    if (!stale()) tasks.move(current.row, d.day, d.name === "Tomorrow" ? "tomorrow" : d.name);
                  }}
                >
                  <span className="nw-row-t">{d.name}</span>
                  <span className="nw-row-e">{d.sub}</span>
                </button>
              </li>
            ))}
          {current?.kind === "work" &&
            snoozePresetsOf(new Date(clock)).map((p) => (
              <li key={p.preset}>
                <button
                  type="button"
                  className="nw-row"
                  onClick={() => {
                    setOpen(null);
                    if (stale()) return;
                    tasks.workLater(current.work, p.preset, LATER_SAID[p.preset] ?? "Moved");
                    // Still today: it waits with what was put off until its new time, or it would come straight back.
                    if (p.at.getTime() < dayEndOf(today).getTime()) setPut((x) => putOff(x, untilItsTime(current.work)));
                    setCurrentId(null);
                  }}
                >
                  <span className="nw-row-t">{p.label}</span>
                </button>
              </li>
            ))}
        </ul>
      </Sheet>
    </div>
  );
}

const LATER_SAID: Readonly<Record<string, string>> = { hour: "Put off for an hour", evening: "Moved to this evening", tomorrow: "Moved to tomorrow", monday: "Moved to Monday" };
const cards_ = (n: number) => (n > 0 ? many(n, "card") : null);
const tasks_ = (n: number) => (n > 0 ? many(n, "task") : null);

// ── Pieces ────────────────────────────────────────────────────────────────

/** A list of ticks: a task's steps, or what was open yesterday. */
function Ticks({ items, onTick }: { items: readonly { id: string; title: string; done: boolean }[]; onTick: (id: string, on: boolean) => void }) {
  return (
    <ul className="nw-steps">
      {items.map((s) => (
        <li key={s.id}>
          <button type="button" role="checkbox" aria-checked={s.done} onClick={() => onTick(s.id, !s.done)}>
            <i aria-hidden="true" />
            <span>{s.title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

type Armed = (fn: () => void) => void;

/** The check-up's answers after the grid, and the question that is up. */
type Told = Pick<CheckUp, "stress" | "life" | "goal"> & { step: "mood" | "life" | "goal" };
const NOTHING_TOLD: Told = { step: "mood", stress: null, life: null, goal: null };

type MoodProps = FrameProps & {
  cell: GridCell | null;
  onCell: (c: GridCell) => void;
  told: Told;
  onTold: (t: Told) => void;
  goal: string | null;
  onSave: (t: Told, tookMs: number | null) => void;
  onSkip: () => void;
  armed: Armed;
};

/** The daily check-up: the grid with stress, then life, then the goal, one tap each. Save keeps what has been said so far. */
function Mood({ cell, onCell, told, onTold, goal, onSave, onSkip, armed, ...frame }: MoodProps) {
  const took = useOpenClock(true);
  const stressRow = useRef<HTMLDivElement | null>(null);
  const { step } = told;
  const save = (t: Told) => {
    onTold(t);
    onSave(t, took());
  };
  // A question answered brings up the next one in the same place: a double tap must not answer that too.
  const since = useRef(0);
  const once = (fn: () => void) => armed(() => performance.now() - since.current >= SETTLE_MS && fn());
  const { stage } = frame;
  const was = useRef(step);
  useEffect(() => {
    since.current = performance.now();
    if (was.current !== step) stage.current?.focus({ preventScroll: true });
    was.current = step;
  }, [step, stage]);

  if (step !== "mood") {
    const atLife = step === "life";
    const levels = atLife ? LIFE_LEVELS : GOAL_LEVELS;
    // With no goal in the app it is about where life is heading: the answers are the same, and so is what they bring.
    const question = atLife ? LIFE_QUESTION : goal === null ? HEADING_QUESTION : GOAL_QUESTION;
    const answer = (n: number) => (atLife ? onTold({ ...told, life: n, step: "goal" }) : save({ ...told, goal: n }));
    return (
      <Item
        key={step}
        {...frame}
        note="Check-up"
        tone="plain"
        title={question}
        len="m"
        body={
          <>
            {!atLife && goal && <p className="nw-sub">{goal}</p>}
            <div className="nw-levels" role="group" aria-label={question}>
              {levels.map((label, n) => ({ label, n })).reverse().map(({ label, n }) => (
                <button key={n} type="button" aria-pressed={(atLife ? told.life : told.goal) === n} onClick={() => once(() => answer(n))}>
                  {label}
                </button>
              ))}
            </div>
          </>
        }
        extra={<SafetyLine />}
      >
        <Pair no="Back" yes="Save" onNo={() => once(() => onTold({ ...told, step: atLife ? "mood" : "life" }))} onYes={() => once(() => save(told))} />
      </Item>
    );
  }
  return (
    <Item
      {...frame}
      note="Check-up, four taps"
      tone="plain"
      title="How do you feel right now?"
      len="m"
      body={
        <>
          <MindGrid value={cell} onChange={onCell} onConfirm={() => requestAnimationFrame(() => stressRow.current?.querySelector("button")?.focus())} />
          {cell && (
            <div className="nw-stress" ref={stressRow} role="group" aria-label={STRESS_QUESTION}>
              <p>{STRESS_QUESTION}</p>
              <div>
                {STRESS_LEVELS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    aria-pressed={told.stress === s.value}
                    onClick={() => once(() => onTold({ ...told, stress: s.value, step: "life" }))}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      }
      extra={<SafetyLine />}
    >
      <Pair no="Skip" yes="Save" onNo={() => once(onSkip)} onYes={() => once(() => save(told))} off={!cell} />
    </Item>
  );
}

/** For the box, as soon as a line needs it: who to talk to, in the words of the check-up's own answer after a heavy week. */
function People() {
  return (
    <>
      <p className="nw-read-t nw-asks" role="status">
        {PEOPLE_TITLE}
      </p>
      <Contacts />
      <p className="nw-read-m">{LOW_CARD_GP}</p>
    </>
  );
}

const NextButton = ({ onNext }: { onNext: () => void }) => (
  <button type="button" className="nw-act yes" onClick={onNext}>
    Next
  </button>
);

/**
 * A test passed: what is done, the object it gave and what comes next; or one that was tried and comes back. Nothing is claimed
 * before the save has landed. Its moment plays over it, and the focus comes back here. `quiet`: a hard day, so no object and no
 * pay for a try.
 */
function Passed({ words, quiet, onNext, ...frame }: FrameProps & { words: PassedWords | null; quiet: boolean; onNext: () => void }) {
  return (
    <Item
      {...frame}
      note="Your goal"
      tone="plain"
      title={words?.title ?? "Saving"}
      len={words ? undefined : "m"}
      body={
        words && (
          <>
            {payLine(words.pay) && <p className={words.pay?.early ? "nw-sub" : "nw-earned"}>{payLine(words.pay)}</p>}
            {words.earned && !quiet && <p className="nw-earned">{words.earned}</p>}
            {words.pay?.find && !quiet && <EndFind show={words.pay.find} quoted />}
            {words.lines.map((l) => (
              <p key={l} className="nw-sub">
                {l}
              </p>
            ))}
          </>
        )
      }
      extra={
        words && (
          <Link className="nw-text" href={words.link.href} prefetch={false}>
            {words.link.label}
          </Link>
        )
      }
    >
      <NextButton onNext={onNext} />
    </Item>
  );
}

/** What comes back for a check-up: a quote that fits, or people to talk to when the week has been heavy (use-check-reply.ts). */
function Reply({ reply, onNext, say, ...frame }: FrameProps & { reply: CheckAnswer | "wait"; /** With the quote that is on screen, or null when none is. */ onNext: (quote: AnswerQuote | null) => void; say: (line: string) => void }) {
  const view = useCheckReply({ reply, markQuote, hideLow: dismissLowPattern, say, onNext: () => onNext(null), stage: frame.stage });
  const next = <NextButton onNext={() => onNext(view.kind === "quote" ? view.quote : null)} />;
  if (view.kind === "wait") return <Item {...frame} note="Check-up" tone="plain" title="Saving" len="m">{next}</Item>;
  if (view.kind === "support") {
    return (
      <Item
        {...frame}
        note="Check-up saved"
        tone="plain"
        title={LOW_CARD_TITLE}
        len="m"
        body={
          <>
            <Contacts />
            <p className="nw-sub">{LOW_CARD_GP}</p>
          </>
        }
        extra={<TextButton onClick={view.hide}>{LOW_CARD_HIDE}</TextButton>}
      >
        {next}
      </Item>
    );
  }
  const { quote: q } = view;
  return (
    <Item
      key={q.key}
      {...frame}
      note={q.when}
      tone="plain"
      title={q.text}
      body={<p className="nw-sub">{[q.author, q.source].filter(Boolean).join("\n")}</p>}
      extra={
        <>
          {view.keep && <TextButton onClick={view.keep}>{view.kept ? "Kept" : "Keep it"}</TextButton>}
          <Link className="nw-text" href="/train/mind/quotes" prefetch={false}>
            Your quotes
          </Link>
        </>
      }
    >
      {view.another ? <Pair no="Another" yes="Next" onNo={view.another} onYes={() => onNext(q)} /> : next}
    </Item>
  );
}

function Weigh({ weight, figure, onFigure, onSave, onSkip, armed, ...frame }: FrameProps & { weight: NowData["weight"]; figure: string; onFigure: (s: string) => void; onSave: (value: number) => void; onSkip: () => void; armed: Armed }) {
  const [error, setError] = useState<string | null>(null);
  const { unit } = weight;
  const nudge = (by: number) => {
    const n = Number(figure.replace(",", "."));
    if (figure.trim() && Number.isFinite(n)) onFigure((Math.round(n * 10 + by) / 10).toFixed(1));
    setError(null);
  };
  const save = () => {
    const parsed = parseFigure(figure, unit);
    if (!parsed.ok) return setError(parsed.error);
    onSave(parsed.value);
  };
  return (
    <Item
      {...frame}
      note={weight.kg === null ? "Weigh-in" : `Weigh-in, last time ${formatWeight(weight.kg, unit)}`}
      tone="plain"
      title="What do you weigh today?"
      body={
        <>
          <div className="nw-step">
            <button type="button" aria-label="Lower by 0.1" onClick={() => nudge(-1)}>
              −
            </button>
            <input
              className="nw-figure"
              inputMode="decimal"
              autoComplete="off"
              aria-label={`Weight in ${unit}`}
              aria-invalid={error ? true : undefined}
              placeholder="0.0"
              value={figure}
              onChange={(e) => {
                onFigure(e.target.value);
                setError(null);
              }}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
            />
            <button type="button" aria-label="Raise by 0.1" onClick={() => nudge(1)}>
              +
            </button>
          </div>
          <p className="nw-unit">{unit}</p>
          {error && (
            <p className="nw-err" role="alert">
              {error}
            </p>
          )}
        </>
      }
    >
      <Pair no="Skip" yes="Save" onNo={onSkip} onYes={() => armed(save)} off={!figure.trim()} />
    </Item>
  );
}

/** Why a row can't be ticked here: its minutes or pages have to be shown, which the board's own form does. */
const elsewhereOf = (row: BoardRow) => (row.proof ? "It asks for its minutes, on the board" : row.pages ? "It asks for its pages, on the board" : null);

/** What was open yesterday, ticked in one list while it still can be. A row ticked here stays in it, ticked, until the list is left. */
function Yesterday({ item, rows, onTick, onLater, onAll, ...frame }: FrameProps & { item: Extract<NowItem, { kind: "yesterday" }>; /** All of yesterday's, those done too. */ rows: readonly BoardRow[]; onTick: (row: BoardRow, on: boolean) => void; onLater: () => void; onAll: () => void }) {
  const [first] = useState(() => item.rows.map((r) => r.key));
  const shown = [...first.flatMap((k) => rows.find((r) => r.key === k && (r.state === "done" || item.rows.includes(r))) ?? []), ...item.rows.filter((r) => !first.includes(r.key))];
  return (
    <Item
      {...frame}
      note={item.note}
      tone={item.tone}
      title={item.title}
      len="m"
      body={
        <>
          <Ticks
            items={shown.filter((r) => !elsewhereOf(r)).map((r) => ({ id: r.key, title: r.template.title, done: r.state === "done" }))}
            onTick={(key, on) => {
              const row = shown.find((r) => r.key === key);
              if (row) onTick(row, on);
            }}
          />
          {shown.some(elsewhereOf) && (
            <ul>
              {shown.filter(elsewhereOf).map((r) => (
                <li key={r.key}>
                  <Link className="nw-row" href={RECORD_YESTERDAY_HREF} prefetch={false}>
                    <span className="nw-row-w">
                      <span className="nw-row-t">{r.template.title}</span>
                      <span className="nw-row-s">{elsewhereOf(r)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      }
    >
      <Pair no="Later" yes="That's all" onNo={onLater} onYes={onAll} />
    </Item>
  );
}

/** How far the main goal is, under its practice: the goal, the hours so far, and what this adds. `done`: it has been added. */
function HowFar({ g, adds, done, title }: { g: MainGoal; adds: number; done: boolean; title: string }) {
  const under = g.practised < g.needed;
  const after = { ...g, practised: g.practised + adds };
  const shown = done ? after : g;
  const share = practisedShare(shown);
  const hours = `${spanOf(shown.practised)} of ${spanOf(g.needed)}`;
  return (
    <div className="nw-far">
      {/* A goal with no steps yet is practised under its own name: once is enough. */}
      {!title.includes(g.goal) && <p className="nw-note nw-far-g">{g.goal}</p>}
      {share !== null && <Meter value={share} gain={under ? { value: practisedShare(after) ?? share, kind: "xp" } : undefined} thin label="Practised" valueText={practisedWords(shown) ?? "Hours done"} />}
      {/* The hours are what a tap moves; where it is on the road is on the goal's own page. */}
      <p className="nw-note">{under ? (done ? (after.practised < g.needed ? hours : "Hours done") : `${g.practised > 0 ? hours : `${spanOf(g.needed)} to do${g.head?.fewer ? `, ${fewerWords(g.head.fewer)}: ${g.head.why[0]}` : ""}`}. This adds ${spanOf(adds)}.`) : [placeWords(g), practiceLine(g)].filter(Boolean).join(". ")}</p>
    </div>
  );
}

const nothing = () => undefined;

function Task({
  item,
  tasks,
  mainGoal,
  small,
  done: after,
  yesLine,
  trying = false,
  onDone,
  onStep = nothing,
  onLater = nothing,
  onDay = nothing,
  onNotYet = nothing,
  onSkip = nothing,
  onBox = nothing,
  today,
  ...frame
}: FrameProps & {
  item: Extract<NowItem, { row: BoardRow }>;
  tasks: NowTasks;
  mainGoal: MainGoalView | null;
  /** The goal's practice, asked for in its small form first. */
  small: boolean;
  /** It has been done, whole or in small, and stays a moment to show what it did: every tap moves on. */
  done?: "all" | "small";
  /** Under Done: what it is about to bring. */
  yesLine: string | null;
  /** What a try pays may be said: not on a hard day. */
  trying?: boolean;
  onDone: (opts?: { mvv?: boolean }) => void;
  onStep?: (id: string, on: boolean) => void;
  onLater?: () => void;
  onDay?: () => void;
  /** A test tried and not passed: it comes back in a few days. */
  onNotYet?: () => void;
  onSkip?: () => void;
  onBox?: () => void;
  today: string;
}) {
  const { row } = item;
  const t = row.template;
  const common = { ...frame, note: item.note, tone: item.tone, title: item.title };
  if (item.kind === "ideas") {
    return (
      <Item {...common} body={<p className="nw-sub">It ticks itself off once you have written enough new cards.</p>}>
        <Pair no="Later" yes="Write one" onNo={onLater} onYes={onBox} />
      </Item>
    );
  }
  const moves = row.lane !== "yesterday" && row.lane !== "anytime";
  const canMove = moves && !t.recurrence && daysOffered(today, (d) => moveBlockOf(t, d, today)).length > 0;
  const elsewhere = elsewhereOf(row);
  const steps = row.steps && row.steps.items.length > 0 && !elsewhere ? row.steps.items : null;
  const done = tasks.stepsDone(row);
  const goal = goalTaskOf(t.captureKey);
  // A test has a third answer: tried, and not passed yet. Where it can't be moved, Later stands in its place.
  const back = goal?.kind === "t" && canMove ? notYetDay(t, today) : null;
  const retry = back !== null && moveBlockOf(t, back, today) === null ? back : null;
  const note = goal && t.note ? practiceNow(t.note, t.startDay, today, { days: t.practiceDays, recurrence: t.recurrence }) : t.note;
  const far = mainPracticeOf(mainGoal, t.captureKey);
  const tryLine = trying && retry !== null && mainGoal?.main?.id === goal?.goalId ? tryBeforeLine(mainGoal?.main?.tryXp) : null;
  const minimum = t.mvv && row.lane !== "yesterday" && !elsewhere && !partDone(row);
  const openGoal = goal && goal.kind !== "n" && (
    <Link className="nw-text" href={goalHref(goal.goalId)} prefetch={false}>
      Open the goal
    </Link>
  );
  if (small && minimum && goal?.kind === "p") {
    return (
      <Item
        {...common}
        note={`Your goal, ${spanOf(MIN_PRACTICE)}`}
        body={
          <>
            <p className="nw-sub">{MIN_PRACTICE} minutes is enough today. It counts.</p>
            {note && <p className="nw-sub">{note}</p>}
          </>
        }
        extra={
          <>
            {openGoal}
            <TextButton onClick={() => onDone()}>I did all of it</TextButton>
          </>
        }
      >
        <Pair no="Later" yes={`Done, ${spanOf(MIN_PRACTICE)}`} onNo={onLater} onYes={() => onDone({ mvv: true })} done={after !== undefined} />
      </Item>
    );
  }
  return (
    <Item
      {...common}
      body={
        <>
          {note && <p className="nw-sub">{note}</p>}
          {far && <HowFar g={far} adds={after === "small" ? MIN_PRACTICE : minutesOf(row)} done={after !== undefined} title={item.title} />}
          {tryLine && <p className="nw-sub">{tryLine}</p>}
          {elsewhere && <p className="nw-sub">{elsewhere}</p>}
          {steps && <Ticks items={steps.map((s) => ({ id: s.id, title: s.title, done: done.has(s.id) }))} onTick={onStep} />}
        </>
      }
      extra={
        <>
          {openGoal}
          {retry !== null && <TextButton onClick={onLater}>Later</TextButton>}
          {canMove && <TextButton onClick={onDay}>Another day</TextButton>}
          {moves && t.recurrence && !t.compulsory && !row.steps?.partial && <TextButton onClick={onSkip}>Skip today</TextButton>}
          {minimum && <TextButton onClick={() => onDone({ mvv: true })}>{goal?.kind === "p" ? `Just ${MIN_PRACTICE} minutes` : "Just the minimum"}</TextButton>}
        </>
      }
    >
      {elsewhere || goal?.kind === "n" ? (
        <div className="nw-pair">
          <button type="button" className="nw-act" onClick={onLater}>
            Later
          </button>
          <Link className="nw-act yes" href={goal?.kind === "n" ? goalHref(goal.goalId) : row.lane === "yesterday" ? RECORD_YESTERDAY_HREF : `/today#t-${t.id}`}>
            Open it
          </Link>
        </div>
      ) : (
        <Pair no={retry !== null ? "Not yet" : "Later"} yes={goal?.kind === "t" ? "I passed" : "Done"} onNo={retry !== null ? onNotYet : onLater} onYes={() => onDone()} yesLine={after ? null : yesLine} done={after !== undefined} />
      )}
    </Item>
  );
}

function Card({ cards, today, answer, onAnswer, onShow, onRate, onPick, onNext, onLater, armed, onTyping, sheetOpen, stage }: FrameProps & { cards: NowCardsView; today: string; /** What is typed so far; null while no answer is being typed. */ answer: string | null; onAnswer: (text: string) => void; /** The line about the last card goes: this one's answer is up. */ onShow: () => void; onRate: (self: "got" | "not-yet") => void; onPick: (option: string) => void; /** On from a checked multiple choice. */ onNext: () => void; onLater: () => void; armed: Armed; onTyping: (on: boolean) => void; sheetOpen: boolean }) {
  const { prefs, motion } = useMotionPref();
  const card = cards.card;
  const { phase, back } = cards;
  const showing = phase.kind === "back";
  const multi = card?.questionType === "MULTI";
  const options = useMemo(() => (card && multi ? optionsShown(multiOptionsOf(card), card.id, today) : []), [card, multi, today]);
  useEffect(() => {
    onTyping(answer !== null && answer !== "" && !showing);
    return () => onTyping(false);
  }, [answer, showing, onTyping]);
  const reveal = () => {
    onShow();
    cards.show();
  };
  const show = () => armed(reveal);

  // The keys of the review page: Enter or Space shows the answer, 1 and 2 rate it, 1 to 4 pick.
  const keys = useRef<(e: globalThis.KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (e) => {
      if (sheetOpen || e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest("input, textarea, [role=dialog]")) return;
      const n = Number(e.key);
      // Enter and Space belong to the button they are pressed on; a number does not.
      if (!(n >= 1) && at?.closest("button, a")) return;
      if (multi && phase.kind === "ask" && n >= 1 && n <= options.length) armed(() => onPick(options[n - 1]));
      else if (showing && back && (n === 1 || n === 2)) onRate(n === 1 ? "not-yet" : "got");
      else if (!multi && phase.kind === "ask" && (e.key === "Enter" || e.key === " ")) show();
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  if (!card) return null;
  const laterLink = <TextButton onClick={onLater}>Later</TextButton>;

  if (multi) {
    const result = phase.kind === "answered" ? phase.result : null;
    return (
      <>
        <div className="nw-scroll">
          <div className="nw-item nw-card" ref={stage} tabIndex={-1} data-review-session="">
            <h1 className="sr-only">Review</h1>
            <SessionCard
              card={card}
              today={today}
              phase={phase.kind === "answered" ? "answered" : phase.kind === "pending" ? "pending" : "ask"}
              expected={result?.expected ?? null}
              picked={phase.kind === "answered" || phase.kind === "pending" ? phase.picked : null}
              onAnswer={(_, picked) => armed(() => onPick(picked))}
            />
            {phase.kind === "error" && (
              <p className="nw-err" role="alert">
                Couldn&apos;t reach the server. Tap your answer again.
              </p>
            )}
          </div>
        </div>
        <div className="nw-acts">
          <div className="nw-extra">{phase.kind === "ask" && laterLink}</div>
        </div>
        <ResultPanel open={result !== null} card={card} result={result} answer={phase.kind === "answered" ? phase.picked : ""} autoAdvance={autoAdvances(prefs, motion)} isLast={false} missLine={result && !result.correct ? missLineOf({ back: cards.comeback, boss: false }) : null} onNext={onNext} />
      </>
    );
  }

  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item nw-card" ref={stage} tabIndex={-1} data-review-session="">
          <h1 className="sr-only">Review</h1>
          <CardAsk card={card} recall />
          {answer !== null && !showing && (
            <input
              className="nw-input nw-ans"
              autoFocus
              aria-label="Your answer"
              placeholder="Your answer"
              autoComplete="off"
              value={answer}
              onChange={(e) => onAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) reveal();
              }}
            />
          )}
          {showing && back && <Answer back={back} typed={answer?.trim() ?? ""} />}
          {showing && !back && !cards.backFailed && (
            <p className="nw-sub" role="status">
              Loading the answer
            </p>
          )}
          {showing && !back && cards.backFailed && (
            <p className="nw-err" role="alert">
              Couldn&apos;t load the answer.
            </p>
          )}
        </div>
      </div>
      <div className="nw-acts">
        <div className="nw-extra">
          {!showing && answer === null && <TextButton onClick={() => onAnswer("")}>Type my answer</TextButton>}
          {!showing && laterLink}
          {showing && back && (
            <Link className="nw-text" href={fixHref(card.id, "now")} prefetch={false}>
              {FIX_LABEL}
            </Link>
          )}
        </div>
        {!showing ? (
          <button type="button" className="nw-act yes" aria-keyshortcuts="Enter" onClick={show}>
            Show the answer
          </button>
        ) : back ? (
          <Pair
            no="Not yet"
            noLine={notYetLineOf(cards.comeback)}
            yes="Got it"
            yesLine={gotLineOf(cards.again ? back.againDay : back.gotDay, cards.again ? null : back.gotAbout, today)}
            onNo={() => onRate("not-yet")}
            onYes={() => onRate("got")}
          />
        ) : (
          <button type="button" className="nw-act yes" onClick={cards.reload} disabled={!cards.backFailed}>
            {cards.backFailed ? "Try again" : "Loading"}
          </button>
        )}
      </div>
    </>
  );
}

function Answer({ back, typed }: { back: CardBack; typed: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const lines = back.lines.map((line) => (back.math ? <MathText key={line} text={line} /> : line));
  const List = back.list === "numbered" ? "ol" : "ul";
  return (
    <div className="nw-answer" ref={ref} role="region" aria-label="Answer" tabIndex={-1} data-len={lengthOf(back.lines.join(" "))}>
      {back.list === "none" ? (
        lines.map((l, i) => <p key={i}>{l}</p>)
      ) : (
        <List>
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </List>
      )}
      {typed && <p className="nw-note">You wrote: {typed}</p>}
      {back.why && <p className="nw-sub">{back.why}</p>}
      {back.notes.length > 0 && (
        <div className="nw-notes">
          <p className="nw-note">You also noted</p>
          {back.notes.slice(0, 3).map((n) => (
            <p key={`${n.at}:${n.text.slice(0, 40)}`} className="nw-sub">
              {n.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
