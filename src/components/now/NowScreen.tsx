"use client";

/**
 * The opening screen: one thing at a time. What is asked today comes from the same places the other pages show it
 * (app/now/page.tsx); this holds what a tap changes, in what order things come, and what can be taken back.
 *
 *   the item on screen     its own small component below, keyed by the item, so nothing typed leaks into the next
 *   put off, skipped       a cookie for today (now-model Put), so a reload carries on where it was
 *   Undo                   the newest thing that can still be taken back, whatever it was
 *   the day's end          at 04:00 the page is read again; a tap that would land on the wrong day is not sent
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { deleteCheck, dismissLowPattern } from "@/app/actions/mind";
import { checkUp, markQuote } from "@/app/actions/quotes";
import { deleteWeight, logWeight } from "@/app/actions/weight";
import { announce } from "@/lib/celebrate";
import { autoAdvances } from "@/lib/celebration-types";
import type { CardBack } from "@/app/actions/review";
import { isCaptureHotkey } from "@/lib/capture-parse";
import { addDays, dayEndOf } from "@/lib/life-day";
import { LOW_CARD_GP, LOW_CARD_HIDE, LOW_CARD_TITLE, STRESS_LEVELS, STRESS_QUESTION, cellWordsOf } from "@/lib/mind";
import { GOAL_LEVELS, GOAL_QUESTION, LIFE_LEVELS, LIFE_QUESTION, type CheckAnswer, type CheckUp } from "@/lib/quotes";
import { MODAL_OPEN_SELECTOR } from "@/lib/shortcuts";
import type { NowCards } from "@/lib/now-server";
import { dayOf, many, spanOf, type BoxContext, type OwnMovement, type Reading } from "@/lib/now-box";
import { snoozePresetsOf } from "@/lib/scheduled-tasks";
import { moveBlockOf, partDone, type BoardData, type BoardRow } from "@/lib/today-board";
import { formatWeight, fromKg, toKg, type WeightUnit } from "@/lib/weight";
import { reach } from "@/lib/reach";
import { CAPTURE_EVENT, CAPTURE_MODE_START, type CaptureRequest } from "@/components/capture/events";
import { refreshPending } from "@/components/celebrate/stage";
import { MathText } from "@/components/math/MathText";
import { Contacts } from "@/components/mind/Contacts";
import { SafetyLine, newClientId } from "@/components/mind/CheckInSheet";
import { MindGrid, useOpenClock, type GridCell } from "@/components/mind/MindGrid";
import type { ShellAsk } from "@/components/shell/shell-types";
import { boardDayEnded, mergeSkew, upcomingOf } from "@/components/today/board-ui";
import { fmtXp } from "@/components/today/format";
import { parseFigure } from "@/components/train/weight-copy";
import { useMotionPref } from "@/components/ui/MotionPrefs";
import { Sheet } from "@/components/ui/Sheet";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { CardAsk, SessionCard, lengthOf, multiOptionsOf } from "@/components/workspace/SessionCard";
import { ResultPanel } from "@/components/workspace/ResultPanel";
import { missLineOf, optionsShown } from "@/components/workspace/review-model";
import { useRefresh, useStaleRefresh } from "@/components/workspace/use-refresh";
import { goalTaskOf, practiceNow } from "@/lib/goal-day";
import { goalHref } from "@/lib/goal-view";
import { NowAll, type AllRow, type AllSection } from "./NowAll";
import { NO_DRAFT, NowBox, readDraft, type Draft } from "./NowBox";
import type { Logged, Saved } from "./now-saves";
import {
  PUT_COOKIE,
  SEGMENTS_MAX,
  askedAgain,
  currentOf,
  daysOffered,
  itemsOf,
  leftOf,
  noUndo,
  parsePut,
  progressOf,
  putOff,
  putText,
  queueOf,
  untilItsTime,
  skipped,
  taskId,
  undoOf,
  withUndo,
  type DueWork,
  type NowItem,
  type Progress,
  type Put,
  type Undoable,
} from "./now-model";
import { useNowCards, type NowCardsView } from "./use-now-cards";
import { useNowTasks, type NowTasks } from "./use-now-tasks";

export interface NowData {
  board: BoardData;
  cards: NowCards;
  cardsFailed: boolean;
  /** The daily streak, in days. */
  streak: number;
  /** `goal`: the main goal in the user's words, or null. */
  mood: { ask: boolean; done: boolean; goal: string | null };
  weight: { ask: boolean; done: boolean; unit: WeightUnit; kg: number | null; startKg: number | null };
  work: DueWork[];
  /** Work jobs finished today. */
  workDone: { id: string; title: string }[];
  moves: OwnMovement[];
  asks: ShellAsk[];
}

const REFRESH = { refresh: true } as const;
/** A tap this soon after a thing came up was meant for the one before it. */
const SETTLE_MS = 350;
const CLOCK_MS = 30_000;
const ALL_DAY = 86_400_000;
const COMING_SHOWN = 8;
const CARD_UNDO = "card";

const noSubscribe = () => () => undefined;
const useMounted = () => useSyncExternalStore(noSubscribe, () => true, () => false);

export function NowScreen({ data, nowIso, put: putAtRead, settled }: { data: NowData; nowIso: string; put: Put; settled: boolean }) {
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
  const [currentId, setCurrentId] = useState<string | null>(null);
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
  const [figure, setFigure] = useState(() => (data.weight.startKg === null ? "" : fromKg(data.weight.startKg, data.weight.unit).toFixed(1)));
  const [said, setSaid] = useState("");
  const [undos, setUndos] = useState<readonly Undoable[]>([]);
  const [undoing, setUndoing] = useState(false);
  const [logged, setLogged] = useState<readonly Logged[]>([]);
  const [draft, setDraft] = useState<Draft>(NO_DRAFT);
  const [open, setOpen] = useState<"box" | "all" | "day" | null>(null);
  const [typing, setTyping] = useState(false);
  const mounted = useMounted();

  const say = setSaid;
  const addUndo = useCallback((u: Undoable) => setUndos((prev) => withUndo(prev, u)), []);

  const tasks = useNowTasks({ data: boardData, work: data.work, workDone: data.workDone, clock, say, addUndo, serverNow });
  const { board } = tasks;
  const refreshRef = useRef<() => void>(() => undefined);
  const cards = useNowCards({ today, cards: data.cards, failed: data.cardsFailed, say, onChanged: useCallback(() => refreshRef.current(), []), onEnd: useCallback(() => setPut((p) => skipped(p, "cards")), []) });
  const { refresh, loading } = useRefresh(cards.settled && !tasks.busy);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);
  useStaleRefresh(readMs, open !== "box", refresh);
  useDayTurn(today, open === "box" || typing || !cards.settled);
  useEffect(() => {
    if (settled) refreshPending();
  }, [settled]);

  // A page kept by the browser's Back holds the list as it was: what was put off since is in the cookie.
  useEffect(() => {
    const raw = document.cookie.split("; ").find((c) => c.startsWith(`${PUT_COOKIE}=`));
    const now = parsePut(raw ? decodeURIComponent(raw.slice(PUT_COOKIE.length + 1)) : null, today);
    const t = window.setTimeout(() => {
      setPut(now);
      setDraft((was) => (was.text ? was : readDraft()));
    }, 0);
    return () => window.clearTimeout(t);
  }, [today]);
  const putRead = useRef(false);
  useEffect(() => {
    // The first pass has only what the server read: writing it back would undo what the cookie has gained since.
    if (!putRead.current) {
      putRead.current = true;
      return;
    }
    document.cookie = `${PUT_COOKIE}=${encodeURIComponent(putText(today, put))}; path=/now; max-age=172800; samesite=lax`;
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
  const items = useMemo(
    () => itemsOf({ board, askMood: (data.mood.ask || moodDone === false) && !moodIs, askWeigh: (data.weight.ask || weighDone === false) && !weighIs, cards: cardsLeft, work: tasks.work, picked: pickedRows, nowMs: clock }),
    [board, data.mood.ask, data.weight.ask, moodDone, weighDone, moodIs, weighIs, cardsLeft, tasks.work, pickedRows, clock]
  );
  const { queue, waiting } = queueOf(items, put);
  if (front !== null && queue.some((i) => i.id === front)) {
    setCurrentId(front);
    setFront(null);
  }
  const current = currentOf(queue, front !== null && queue.some((i) => i.id === front) ? front : currentId);
  if (current && current.id !== currentId && front === null) setCurrentId(current.id);

  // A job that comes due while something else is on screen is said by the app's own reminder; one that has been on
  // screen since then has been seen, and needs none over it.
  const [met, setMet] = useState<readonly string[]>([]);
  const dueKey = (i: NowItem | null) => (i?.kind === "work" && new Date(i.work.dueAt).getTime() <= clock + CLOCK_MS ? `${i.work.id}@${i.work.dueAt}` : null);
  // A quote over it: it is up next, not up.
  const visible = reply === null ? current : null;
  const onScreen = dueKey(visible);
  if (onScreen !== null && !met.includes(onScreen)) setMet([...met, onScreen]);
  const rings = onScreen === null && queue.some((i) => {
    const key = dueKey(i);
    return key !== null && !met.includes(key);
  });

  const asked = [...queue, ...waiting];
  const left = leftOf(asked, cardsLeft);
  // What was reviewed before a reload counts too, so the bar never goes back.
  const [reviewedBefore] = useState(boardData.ledger.today.reviews);
  const reviewedToday = Math.max(reviewedBefore + cards.done, boardData.ledger.today.reviews);
  const progress = progressOf({ board, workDone: tasks.workKept.length, left: asked, moodDone: moodIs, weighDone: weighIs, cards: { done: reviewedToday, of: reviewedToday + cardsLeft, before: boardData.ledger.today.reviews > 0 } });
  const cardsMore = (put.skip.includes("cards") ? cardsLeft : 0) + cards.more + cards.retry;

  /** Something was picked from a list: the focus goes to it, not back to the list's button. */
  const [toStage, setToStage] = useState(0);
  /** Bring one thing to the front, wherever it waits. */
  const bring = (id: string) => {
    setPut((p) => askedAgain(p, [id]));
    setReply(null);
    setCurrentId(id);
    setFront(null);
    setOpen(null);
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
  async function undo() {
    if (!undoable || undoing) return;
    if (undoable.id !== CARD_UNDO && stale()) return;
    setUndoing(true);
    say("Undoing");
    const why = await undoable.run().catch(() => "Couldn't undo that. Try again.");
    setUndoing(false);
    const { brings, undone } = undoable;
    if (why === null && brings) {
      setPut((p) => askedAgain(p, [brings]));
      setPicked((p) => (picks.current.has(brings) && !p.includes(brings) ? [brings, ...p] : p));
      setFront(brings);
    }
    if (why === null) setUndos((prev) => prev.filter((u) => u.id !== undoable.id));
    else if (/nothing to undo/i.test(why)) setUndos((prev) => prev.filter((u) => u.id !== undoable.id));
    say(why ?? undone ?? `Undone: ${undoable.what}`);
  }

  // ── The check-in and the weigh-in ──────────────────────────────────────
  const checkId = useRef<string | null>(null);
  function saveMood({ stress, life, goal }: Told, tookMs: number | null) {
    if (!cell || stale()) return;
    checkId.current ??= newClientId();
    const clientId = checkId.current;
    setMoodDone(true);
    setReply("wait");
    say("Check-up saved");
    const landed = reach(() => checkUp({ ...cell, stress, life, goal, trigger: "self", via: "today", clientId, ...(tookMs === null ? {} : { tookMs }) }, REFRESH)).then((res) => {
      // Next may have been tapped already: then nothing comes up over what is on screen.
      setReply((was) => (was === "wait" && res.ok ? res.value.answer : null));
      if (res.ok) {
        setTold(NOTHING_TOLD);
        setLogged((l) => [...l, { id: clientId, name: "Check-in", what: cellWordsOf(cell.valence, cell.energy), href: "/train/mind" }]);
        return res.value.id;
      }
      setMoodDone(false);
      setCurrentId("mood");
      say(res.error);
      return null;
    });
    addUndo({
      id: clientId,
      what: "the check-in",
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
        setPut((p) => askedAgain(p, ["mood"]));
        setCurrentId("mood");
        return null;
      },
    });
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
  function rate(self: "got" | "not-yet") {
    if (stale()) return;
    if (!cards.rate(self)) return;
    say(self === "got" ? "Got it" : cards.comeback === "again" ? "It comes back in a few cards" : cards.comeback === "later" ? "You can try it again at the end" : "It comes back tomorrow");
    // The card before it is out of reach by now, and so is all that came before that one.
    setUndos((prev) => prev.map((u) => (u.id === CARD_UNDO ? noUndo(`${CARD_UNDO}:${prev.length}`) : u)));
    addUndo({
      id: CARD_UNDO,
      what: "the last card",
      until: serverNow() + ALL_DAY,
      run: async () => {
        cardsRef.current.undo();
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
  const cardsRef = useRef(cards);
  useEffect(() => {
    cardsRef.current = cards;
  });

  // ── Later, another day ─────────────────────────────────────────────────
  /** Put off or skipped by mistake: Undo brings it back up. */
  const undoPut = (item: NowItem, how: string) => addUndo({ id: `put:${item.id}`, what: `${item.title}, ${how}`, brings: item.id, until: serverNow() + ALL_DAY, run: async () => null });
  const later = (item: NowItem) => {
    undoPut(item, "put off");
    // A call set for 3 pm that is put off in the morning still comes up at 3.
    setPut((p) => putOff(p, item.kind === "work" && !item.work.allDay && item.tone !== "late" ? untilItsTime(item.work) : item.id));
    setCurrentId(null);
    setFront(null);
    say(queue.length > 1 ? "Later today" : "");
    announce("Put off for later today");
  };
  const skip = (item: NowItem) => {
    undoPut(item, "skipped");
    setPut((p) => skipped(p, item.id));
    setCurrentId(null);
    say("Skipped for today");
  };
  const tick = (row: BoardRow, opts?: { mvv?: boolean }) => {
    if (stale()) return;
    tasks.tick(row, opts);
    setPicked((p) => p.filter((x) => x !== taskId(row)));
  };
  /** Everything put off goes to tomorrow, each in its own way; what can't be moved stays. */
  function allTomorrow() {
    if (stale()) return;
    const tomorrow = addDays(today, 1);
    const stay: string[] = [];
    const gone: string[] = [];
    // Skips first: they can't be taken back, and what comes after them can.
    const skips = (i: NowItem) => i.kind === "task" && !!i.row.template.recurrence;
    for (const i of [...waiting].sort((a, b) => Number(skips(b)) - Number(skips(a)))) {
      if (i.kind === "work") tasks.workLater(i.work, "tomorrow", "Moved to tomorrow");
      else if (i.kind !== "task") gone.push(i.id);
      else if (i.row.lane === "yesterday" || i.row.lane === "anytime") setPicked((p) => p.filter((x) => x !== i.id));
      else if (moveBlockOf(i.row.template, tomorrow, today)) stay.push(i.id);
      else if (i.row.template.recurrence && i.row.steps?.partial) gone.push(i.id);
      else if (i.row.template.recurrence) tasks.skip(i.row);
      else tasks.move(i.row, tomorrow, "tomorrow");
    }
    setPut((p) => gone.reduce(skipped, askedAgain(p, waiting.map((i) => i.id))));
    setCurrentId(null);
    say(stay.length > 0 ? `${stay.length === 1 ? "A must" : many(stay.length, "must")} can't be moved. The rest is for tomorrow` : "Moved to tomorrow");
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
  const openBox = useCallback((seed?: string) => {
    if (seed) setDraft((was) => (was.text.trim() ? was : { ...NO_DRAFT, text: seed }));
    setOpen("box");
  }, []);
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
    if (!more) setOpen(null);
    if (saved.said) say(saved.said);
    const id = `box:${serverNow()}:${undos.length}`;
    if (saved.log) setLogged((l) => [...l, { id, ...saved.log! }]);
    if (reading.kind === "mood") setMoodDone(true);
    const wasToday = reading.kind === "weight" && !/yesterday/.test(reading.will);
    if (wasToday) setWeighDone(true);
    // A row ticked by its own line has its Undo already.
    if (!saved.undo) {
      if (reading.kind !== "tick") addUndo(noUndo(id));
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
        if (reading.kind === "mood" && data.mood.ask) setMoodDone(false);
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
  const doneRows = [...board.must, ...board.todayRows, ...board.anytime, ...board.yesterdayRows].filter((r) => r.state === "done");
  const log: AllRow[] = [
    ...logged.map((l) => ({ id: l.id, name: l.name, end: l.what })),
    ...tasks.workKept.map((w) => ({ id: `w:${w.id}`, name: w.title, end: "done" })),
    ...(typeof weighDone === "number" ? [{ id: "weigh", name: "Weigh-in", end: formatWeight(weighDone, data.weight.unit) }] : []),
    ...(reviewedToday > 0 ? [{ id: "cards", name: many(reviewedToday, "card"), end: reviewedToday > cards.done ? "reviewed" : cards.right === cards.done ? "all right" : `${cards.right} right` }] : []),
    ...doneRows.map((r) => ({ id: r.key, name: r.template.title, end: r.paid && r.paid.xp > 0 ? `+${fmtXp(r.paid.xp)} XP` : "done" })),
  ];
  const yesterday = board.yesterdayRows.filter((r) => r.state === "open" && !picked.includes(taskId(r)));
  const anytime = board.anytime.filter((r) => r.state === "open" && !r.side && !picked.includes(taskId(r)));
  const spare = anytime[0] ?? null;
  const cardsRow: AllRow[] = cardsMore > 0 ? [{ id: "more", name: `${many(cardsMore, "more card")} to review`, sub: spanOf(cardsMore / 3), go: moreCards }] : [];
  const sections: AllSection[] = [
    {
      title: "Still to do today",
      rows: [
        ...(data.cardsFailed ? [{ id: "failed", name: "Your cards didn't load", sub: "Try again", go: refresh }] : []),
        ...asked.map((i) => ({
          id: i.id,
          name: i.kind === "mood" ? "Check in" : i.kind === "weigh" ? "Weigh-in" : i.title,
          sub: [i.kind === "mood" ? "5 seconds" : i.kind === "weigh" ? null : i.note, waiting.includes(i) ? "later" : null].filter(Boolean).join(", ") || null,
          tone: i.tone,
          go: () => bring(i.id),
        })),
        ...cardsRow,
      ],
    },
    { title: "Still open from yesterday", rows: yesterday.map((r) => ({ id: r.key, name: r.template.title, sub: "Did you do it?", tone: "late" as const, go: () => pick(r) })) },
    { title: "Needs you", rows: data.asks.filter((a) => a.href && !["/today", "/review", "/now", "/"].includes(a.href)).slice(0, 5).map((a) => ({ id: a.id, name: a.title, sub: a.detail, href: a.href })) },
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
    { title: "Anytime", rows: anytime.slice(0, 12).map((r) => ({ id: r.key, name: r.template.title, sub: spanOf(r.estMinutes), go: () => pick(r) })) },
    {
      title: "Look up",
      rows: [
        { id: "brain", name: "Brain", sub: "Every card and note", href: "/library" },
        { id: "goals", name: "Goals", sub: "Milestones and their cards", href: "/library/goals" },
        { id: "board", name: "Tasks", sub: "The full board, habits and rules", href: "/today" },
        { id: "work", name: "Work", sub: "Customers, deals and orders", href: "/work" },
        { id: "body", name: "Body", sub: data.weight.kg === null ? "Weight, training and mood" : `${formatWeight(typeof weighDone === "number" ? weighDone : data.weight.kg, data.weight.unit)}, training and mood`, href: "/train" },
        { id: "quotes", name: "Quotes", sub: "Kept, your own and all of them", href: "/train/mind/quotes" },
        { id: "places", name: "Places", sub: "Where you've been", href: "/places" },
        { id: "you", name: "You", sub: "Level, skills and settings", href: "/you" },
      ],
    },
    { title: "Done today", rows: log.map((l) => ({ ...l, id: `d:${l.id}` })) },
  ];

  // ── Focus, and the double tap ──────────────────────────────────────────
  const shownKey = reply !== null ? (reply === "wait" ? "reply:wait" : "reply") : current ? (current.kind === "cards" && cards.card ? `cards:${cards.at}:${cards.card.id}` : current.id) : waiting.length > 0 ? "waiting" : "end";
  const stage = useRef<HTMLDivElement | null>(null);
  const shownAt = useRef(0);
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
  const staged = useRef(0);
  useEffect(() => {
    if (staged.current === toStage || open !== null) return;
    staged.current = toStage;
    stage.current?.focus({ preventScroll: true });
  }, [toStage, open]);
  /** Runs a tap only once the thing it is for has been on screen a moment. */
  const armed: Armed = useCallback((fn) => {
    if (performance.now() - shownAt.current >= SETTLE_MS) fn();
  }, []);

  const lineLeft = left.n > 0 ? `${left.n} left, about ${spanOf(left.minutes)}` : progress.done > 0 ? "All done" : "Nothing due";
  const earned = board.lifeXpToday;
  const nextDay = [cards_(data.cards.tomorrow), tasks_(coming.filter((c) => c.day === tomorrow).length)].filter(Boolean).join(" and ");

  const frame: FrameProps = { stage, shownKey };
  return (
    <div className="nw" data-nw="" data-rings={rings || undefined}>
      <section className="nw-main" aria-label="Now">
        <header className="nw-top">
          <Bar progress={progress} />
          <p>
            <span>{lineLeft}</span>
            {visible?.kind === "cards" && cards.of > 1 && (
              <span>
                Card {cards.at} of {cards.of}
              </span>
            )}
          </p>
        </header>

        {reply !== null ? (
          <Reply {...frame} reply={reply} onNext={() => armed(() => setReply(null))} say={say} />
        ) : (
          <>
            {current?.kind === "mood" && <Mood key="mood" {...frame} cell={cell} onCell={setCell} told={told} onTold={setTold} goal={data.mood.goal} onSave={saveMood} onSkip={() => armed(() => skip(current))} armed={armed} />}
            {current?.kind === "weigh" && <Weigh key="weigh" {...frame} weight={data.weight} figure={figure} onFigure={setFigure} onSave={saveWeight} onSkip={() => armed(() => skip(current))} armed={armed} />}
            {current?.kind === "cards" && cards.card && (
              <Card key={shownKey} {...frame} cards={cards} today={today} onShow={() => say("")} onRate={rate} onPick={pickOption} onLater={() => armed(() => later(current))} armed={armed} onTyping={setTyping} sheetOpen={open !== null} />
            )}
            {(current?.kind === "task" || current?.kind === "ideas") && (
              <Task key={current.id} {...frame} item={current} tasks={tasks} onDone={(opts) => armed(() => tick(current.row, opts))} onStep={(id, on) => !stale() && tasks.step(current.row, id, on)} onLater={() => armed(() => later(current))} onDay={() => setOpen("day")} onSkip={() => armed(() => !stale() && tasks.skip(current.row))} onBox={() => openBox()} today={today} />
            )}
            {current?.kind === "work" && (
              <Item key={current.id} {...frame} note={current.note} tone={current.tone} title={current.title} extra={<TextButton onClick={() => setOpen("day")}>Another day</TextButton>}>
                <Pair no="Later" yes="Done" onNo={() => armed(() => later(current))} onYes={() => armed(() => !stale() && tasks.workDone(current.work))} />
              </Item>
            )}

            {!current && waiting.length > 0 && (
              <div className="nw-scroll" key="waiting">
                <div className="nw-item" ref={stage} tabIndex={-1}>
                  <h1 data-len="s">The rest is for later</h1>
                  <ul className="nw-waits">
                    {waiting.map((i) => (
                      <li key={i.id}>
                        <button type="button" className="nw-row" onClick={() => bring(i.id)}>
                          <span className="nw-row-w">
                            <span className="nw-row-t">{i.title}</span>
                            <span className="nw-row-s" data-tone={i.tone}>
                              {i.note}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
            {!current && waiting.length > 0 && (
              <div className="nw-acts">
                <div className="nw-pair">
                  <button type="button" className="nw-act" onClick={() => armed(allTomorrow)}>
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

            {!current && waiting.length === 0 && (
              <div className="nw-scroll" key="end">
                <div className="nw-item nw-end" ref={stage} tabIndex={-1}>
                  <div>
                    <h1>{data.cardsFailed ? "Your cards didn't load." : yesterday.length > 0 || cardsMore > 0 ? "That's the list." : "That's today."}</h1>
                    {(earned > 0 || data.streak > 0) && <p className="nw-earned">{[earned > 0 && `+${fmtXp(earned)} XP`, data.streak > 0 && `${data.streak}-day streak`].filter(Boolean).join(", ")}</p>}
                  </div>
                  {log.length > 0 && (
                    <ul className="nw-log" aria-label="Done today">
                      {log.map((l) => (
                        <li key={l.id}>
                          <span>{l.name}</span>
                          <span>{l.end}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {nextDay && <p className="nw-next">Tomorrow: {nextDay}</p>}
                </div>
              </div>
            )}
            {!current && waiting.length === 0 && (
              <div className="nw-acts">
                {data.cardsFailed && <Offer lead="Check the connection" name={loading ? "Loading" : "Try again"} onClick={refresh} />}
                {yesterday[0] && <Offer lead="From yesterday. Did you do it?" name={yesterday[0].template.title} onClick={() => armed(() => pick(yesterday[0]))} />}
                {cardsMore > 0 && <Offer lead={`${many(cardsMore, "more card")} to review`} name={loading ? "Loading" : "Keep going"} onClick={() => armed(moreCards)} />}
                {spare && !yesterday[0] && cardsMore === 0 && !data.cardsFailed && <Offer lead="Time for one more?" name={spare.template.title} onClick={() => armed(() => pick(spare))} />}
              </div>
            )}
          </>
        )}

        <p className="nw-said" role="status">
          {cards.stalled ? "Waiting for the connection. Your ratings are kept" : said}
        </p>
        <nav className="nw-foot" aria-label="Screen">
          <button type="button" className="nw-text" onClick={() => void undo()} aria-disabled={!undoable || undoing} aria-label={undoable ? `Undo ${undoable.what}` : "Undo, nothing to take back"}>
            Undo
          </button>
          <button type="button" className="nw-plus" aria-label={mounted && draft.text.trim() ? "Write, do or find anything. It holds what you typed" : "Write, do or find anything"} aria-haspopup="dialog" onClick={() => openBox()}>
            <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {draft.text.trim() && <i aria-hidden="true" />}
          </button>
          <button type="button" className="nw-text nw-see" aria-haspopup="dialog" onClick={() => setOpen("all")}>
            See all
          </button>
        </nav>
      </section>

      <aside className="nw-side" aria-label="Everything">
        <NowAll sections={sections} onFind={() => openBox("find ")} heading />
      </aside>

      <Sheet open={open === "all"} onClose={() => setOpen(null)} title="Everything" className="nw-all" id="nw-all">
        <NowAll sections={sections} onFind={() => openBox("find ")} heading={false} />
      </Sheet>

      <NowBox
        open={open === "box"}
        onClose={() => setOpen(null)}
        draft={draft}
        onDraft={setDraft}
        ctx={ctx}
        ready={() => !stale()}
        tools={{
          unit: data.weight.unit,
          tick: (templateId, opts) => {
            const row = rowOf(templateId);
            return row ? tasks.tick(row, opts) : null;
          },
          instanceOf: (templateId) => rowOf(templateId)?.instanceId ?? null,
          refresh,
        }}
        onSaved={onSaved}
        onFailed={say}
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

function Bar({ progress: { done, of, part } }: { progress: Progress }) {
  if (of > SEGMENTS_MAX) {
    return (
      <div className="nw-segs" aria-hidden="true">
        <i>
          <b style={{ transform: `scaleX(${of > 0 ? (done + part) / of : 0})` }} />
        </i>
      </div>
    );
  }
  return (
    <div className="nw-segs" aria-hidden="true">
      {Array.from({ length: Math.max(1, of) }, (_, i) => (
        <i key={i}>
          <b style={{ transform: `scaleX(${i < done ? 1 : i === done ? part : 0})` }} />
        </i>
      ))}
    </div>
  );
}

interface FrameProps {
  stage: RefObject<HTMLDivElement | null>;
  shownKey: string;
}

/** One thing: its quiet line, its words, whatever it needs, one link and its buttons. */
function Item({ stage, note, tone, title, len, body, extra, children }: FrameProps & { note: string; tone: string; title: string; len?: "s" | "m" | "l"; body?: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item" ref={stage} tabIndex={-1}>
          <p className="nw-note" data-tone={tone}>
            {note}
          </p>
          <h1 data-len={len ?? (title.length > 140 ? "l" : title.length > 70 ? "m" : "s")}>{title}</h1>
          {body}
        </div>
      </div>
      <div className="nw-acts">
        <div className="nw-extra">{extra}</div>
        {children}
      </div>
    </>
  );
}

function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="nw-text" onClick={onClick}>
      {children}
    </button>
  );
}

function Pair({ no, yes, onNo, onYes, off }: { no: string; yes: string; onNo: () => void; onYes: () => void; off?: boolean }) {
  return (
    <div className="nw-pair">
      <button type="button" className="nw-act" onClick={onNo}>
        {no}
      </button>
      <button type="button" className="nw-act yes" onClick={onYes} disabled={off}>
        {yes}
      </button>
    </div>
  );
}

function Offer({ lead, name, onClick }: { lead: string; name: string; onClick: () => void }) {
  return (
    <button type="button" className="nw-offer" onClick={onClick}>
      <span>{lead}</span>
      <b>{name}</b>
    </button>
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
    const answer = (n: number) => (atLife ? onTold({ ...told, life: n, step: "goal" }) : save({ ...told, goal: n }));
    return (
      <Item
        key={step}
        {...frame}
        note="Check-up"
        tone="plain"
        title={atLife ? LIFE_QUESTION : GOAL_QUESTION}
        len="m"
        body={
          <>
            {!atLife && goal && <p className="nw-sub">{goal}</p>}
            <div className="nw-levels" role="group" aria-label={atLife ? LIFE_QUESTION : GOAL_QUESTION}>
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

/** What comes back for a check-up: a quote that fits, or people to talk to when the week has been heavy. */
function Reply({ reply, onNext, say, ...frame }: FrameProps & { reply: CheckAnswer | "wait"; onNext: () => void; say: (line: string) => void }) {
  const [at, setAt] = useState(0);
  const [kept, setKept] = useState<Readonly<Record<string, boolean>>>({});
  // "Another" draws a new quote with new buttons: the focus goes to it, so it is read out.
  const { stage } = frame;
  const was = useRef(at);
  useEffect(() => {
    if (was.current !== at) stage.current?.focus({ preventScroll: true });
    was.current = at;
  }, [at, stage]);
  const next = (
    <button type="button" className="nw-act yes" onClick={onNext}>
      Next
    </button>
  );
  if (reply === "wait") return <Item {...frame} note="Check-up" tone="plain" title="Saved" len="m">{next}</Item>;
  if (reply.kind === "support") {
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
        extra={
          <TextButton
            onClick={() => {
              void reach(() => dismissLowPattern()).then((r) => !r.ok && say(r.error));
              onNext();
            }}
          >
            {LOW_CARD_HIDE}
          </TextButton>
        }
      >
        {next}
      </Item>
    );
  }
  const q = reply.quotes[at];
  const isKept = kept[q.key] ?? q.kept;
  const mark = async (deed: "seen" | "keep" | "unkeep", key: string) => {
    const r = await reach(() => markQuote(key, deed));
    if (r.ok || deed === "seen") return;
    setKept((k) => ({ ...k, [key]: deed !== "keep" }));
    say(r.error);
  };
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
          {!q.own && (
            <TextButton
              onClick={() => {
                setKept((k) => ({ ...k, [q.key]: !isKept }));
                say(isKept ? "Not kept" : "Kept");
                void mark(isKept ? "unkeep" : "keep", q.key);
              }}
            >
              {isKept ? "Kept" : "Keep it"}
            </TextButton>
          )}
          <Link className="nw-text" href="/train/mind/quotes" prefetch={false}>
            Your quotes
          </Link>
        </>
      }
    >
      {reply.quotes.length > 1 ? (
        <Pair
          no="Another"
          yes="Next"
          onNo={() => {
            const to = (at + 1) % reply.quotes.length;
            setAt(to);
            say("");
            void mark("seen", reply.quotes[to].key);
          }}
          onYes={onNext}
        />
      ) : (
        next
      )}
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

function Task({
  item,
  tasks,
  onDone,
  onStep,
  onLater,
  onDay,
  onSkip,
  onBox,
  today,
  ...frame
}: FrameProps & {
  item: Extract<NowItem, { row: BoardRow }>;
  tasks: NowTasks;
  onDone: (opts?: { mvv?: boolean }) => void;
  onStep: (id: string, on: boolean) => void;
  onLater: () => void;
  onDay: () => void;
  onSkip: () => void;
  onBox: () => void;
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
  // Its minutes or pages have to be shown, which the board's own form does.
  const elsewhere = row.proof ? "It asks for its minutes, on the board" : row.pages ? "It asks for its pages, on the board" : null;
  const steps = row.steps && row.steps.items.length > 0 && !elsewhere ? row.steps.items : null;
  const done = tasks.stepsDone(row);
  const goal = goalTaskOf(t.captureKey);
  const note = goal && t.note ? practiceNow(t.note, t.startDay, today) : t.note;
  return (
    <Item
      {...common}
      body={
        <>
          {note && <p className="nw-sub">{note}</p>}
          {elsewhere && <p className="nw-sub">{elsewhere}</p>}
          {steps && (
            <ul className="nw-steps">
              {steps.map((s) => (
                <li key={s.id}>
                  <button type="button" role="checkbox" aria-checked={done.has(s.id)} onClick={() => onStep(s.id, !done.has(s.id))}>
                    <i aria-hidden="true" />
                    <span>{s.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      }
      extra={
        <>
          {goal && goal.kind !== "n" && (
            <Link className="nw-text" href={goalHref(goal.goalId)} prefetch={false}>
              Open the goal
            </Link>
          )}
          {canMove && <TextButton onClick={onDay}>Another day</TextButton>}
          {moves && t.recurrence && !t.compulsory && !row.steps?.partial && <TextButton onClick={onSkip}>Skip today</TextButton>}
          {t.mvv && row.lane !== "yesterday" && !elsewhere && !partDone(row) && <TextButton onClick={() => onDone({ mvv: true })}>Just the minimum</TextButton>}
        </>
      }
    >
      {elsewhere || goal?.kind === "n" ? (
        <div className="nw-pair">
          <button type="button" className="nw-act" onClick={onLater}>
            Later
          </button>
          <Link className="nw-act yes" href={goal?.kind === "n" ? goalHref(goal.goalId) : `/today#t-${t.id}`}>
            Open it
          </Link>
        </div>
      ) : (
        <Pair no="Later" yes={goal?.kind === "t" ? "I passed" : "Done"} onNo={onLater} onYes={() => onDone()} />
      )}
    </Item>
  );
}

function Card({ cards, today, onShow, onRate, onPick, onLater, armed, onTyping, sheetOpen, stage }: FrameProps & { cards: NowCardsView; today: string; /** The line about the last card goes: this one's answer is up. */ onShow: () => void; onRate: (self: "got" | "not-yet") => void; onPick: (option: string) => void; onLater: () => void; armed: Armed; onTyping: (on: boolean) => void; sheetOpen: boolean }) {
  const { prefs, motion } = useMotionPref();
  const [answer, setAnswer] = useState<string | null>(null);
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
        <ResultPanel open={result !== null} card={card} result={result} answer={phase.kind === "answered" ? phase.picked : ""} autoAdvance={autoAdvances(prefs, motion)} isLast={false} missLine={result && !result.correct ? missLineOf({ back: cards.comeback, boss: false }) : null} onNext={cards.next} />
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
              onChange={(e) => setAnswer(e.target.value)}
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
          {!showing && answer === null && <TextButton onClick={() => setAnswer("")}>Type my answer</TextButton>}
          {!showing && laterLink}
          {showing && back && (
            <Link className="nw-text" href={`/library/${card.id}`} prefetch={false}>
              Fix this card
            </Link>
          )}
        </div>
        {!showing ? (
          <button type="button" className="nw-act yes" aria-keyshortcuts="Enter" onClick={show}>
            Show the answer
          </button>
        ) : back ? (
          <Pair no="Not yet" yes="Got it" onNo={() => onRate("not-yet")} onYes={() => onRate("got")} />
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
