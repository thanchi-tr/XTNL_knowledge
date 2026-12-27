"use client";

/**
 * Study › Review: the hub, the focus runner and the recap, on one route.
 *
 * The runner's mode lives in the URL (?view=run, then ?view=recap; ruling N28:
 * ?view=run&domain=<id> is one Domain's run, the Study card's [Review n] and
 * the roadmap's "Study <topic>" action, roadmap-links reviewRunHref), written
 * with the native history API, which Next's router syncs into
 * useSearchParams without a server round trip or a remount — so the run's
 * state survives, and the browser's Back button exits the run. A reload of
 * ?view=run starts the same run again (the order is seeded by the life day
 * and the scope, so the server render and the browser agree); a reload of
 * ?view=recap has nothing to show and lands on the hub.
 *
 * A card is rated by default: loadBacks brings the run's answer sides once,
 * "Got it" or "Not yet" moves on at once, and the grade outbox saves it behind
 * the next card (use-grade-outbox.ts). A checked answer (a multiple choice, a
 * typed one, every card of an encounter) goes to reviewCard and waits for its
 * result. Either way the server grades, prices and dates it. A session is 15
 * cards; the recap starts the next one.
 *
 * The run is wrapped in celebrate.ts openRun/closeRun: T2 Seals that L3's
 * detectors return merge into the run (in the result panel and the recap,
 * marked seen there), T3s wait until the run closes. The detectors' T1s are
 * not chimed again: the runner and the recap play the run's own T1s.
 */
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { loadBacks, overrideReview, reviewCard, type CardBack, type SubmitReviewResult } from "@/app/actions/review";
import { chooseBossBoon, resolveBossEncounter, startBossEncounter } from "@/app/actions/bosses";
import type { BossResolution, BossState } from "@/lib/bosses";
import { BOON_KINDS, BOON_META, type BoonKind } from "@/lib/boon-meta";
import { autoAdvances, type CelebrationEvent } from "@/lib/celebration-types";
import { announce, closeRun, enqueue, mark, openRun } from "@/lib/celebrate";
import type { DayKey } from "@/lib/life-day";
import { formatExpiry } from "@/lib/format-date";
import type { ReviewAnswer } from "@/lib/verification";
import { useStreak } from "@/components/StreakProvider";
import { useMotionPref } from "@/components/ui/MotionPrefs";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { pushToast } from "@/components/ui/toast-store";
import { ackShown } from "@/components/celebrate/stage";
import { BossPanel } from "./BossPanel";
import { BossResult, BoonChoice } from "./BossResult";
import { EffectsCard, FatigueNote, RecentIdeas, hasEffects, type RecentIdea, type ReviewEffects } from "./ReviewHub";
import type { FatigueSummary } from "@/lib/review-fatigue";
import { waitingLine, type SelfGrade } from "./grade-outbox";
import { TYPED_KEY, setFlag, useFlag } from "./review-prefs";
import { addSeen, dropSeen, useSeen } from "./seen-today";
import { gradesLanded, rateCard, releaseGrades, undoGrade, useGradeOutbox } from "./use-grade-outbox";
import { ReviewRunner, type BossRun, type RunPhase } from "./ReviewRunner";
import { SessionComplete } from "./SessionComplete";
import { ALL_FIELDS, SessionSummary } from "./SessionSummary";
import {
  SESSION_CARDS,
  afterRecorded,
  answeredOf,
  celebrationRoute,
  dayKeptOf,
  encounterTallyOf,
  notYetReturns,
  queueAfterAnswer,
  queueAfterOverride,
  queueAfterRating,
  questNow,
  questShown,
  returnsWaitingOf,
  seededOrder,
  sessionOrder,
  type CardResult,
  type Mark,
  type RunCard,
} from "./review-model";
import { RoadmapFocus } from "./RoadmapFocus";
import { HubMore } from "./HubMore";
import type { StudyFocus, StudyTopic } from "@/lib/roadmap-study";
import "./review.css";

export interface WorkspaceField {
  id: string;
  name: string;
  /** Due cards in this field, question side only. */
  cards: RunCard[];
}

interface Props {
  fields: WorkspaceField[];
  totalDue: number;
  bosses: BossState[];
  /** What is coming when nothing more is due today ("9 tomorrow"). */
  upcoming: { label: string; count: number } | null;
  /** Ideas that exist but are not due. Zero means the library is empty, which is a different problem. */
  scheduledCount: number;
  /** Today's review quest at page load (capped at REVIEW_QUEST_CARDS). */
  quest: { done: number; target: number };
  today: DayKey;
  /** The day is already kept (something counted today), and the daily streak. */
  dayKept: boolean;
  dayStreak: number;
  /** L4's loadout strip (src/components/skills/LoadoutStrip), rendered by the server page; null before the first emblem. */
  loadoutStrip: ReactNode;
  /** What changes a review right now: the folded modifiers, boons and penalties. */
  effects: ReviewEffects;
  /** The fatigue breaker (blueprint P30): today's answers and the fatigue in effect; passed only once FATIGUE_LAUNCH_DAY is in force. */
  fatigue?: FatigueSummary;
  recent: RecentIdea[];
  /** The accepted roadmap's open layer and its one topic now (ruling N14); null without one. */
  focus?: StudyFocus | null;
  /**
   * The three sections: what moved to the Ideas landing from Today (this week's roadmap quests or the aim line, the
   * ready encounters' line), rendered by the server page and drawn first in the hub's first column. Hub only.
   */
  lead?: ReactNode;
}

type Settled = Exclude<BossResolution, { outcome: "rejected" }>;

interface Run {
  id: string;
  /** The hub's scope it was started from: "Next 15" goes on with it. */
  scope: string;
  queue: RunCard[];
  index: number;
  /** One per position asked, as soon as it is answered. */
  marks: Mark[];
  /** The server's replies; a rating's comes a little after its mark. */
  results: CardResult[];
  /** A line about the card before this one. */
  note: string | null;
  phase: RunPhase;
  boss: BossRun | null;
  questStart: { done: number; target: number };
  startedAt: number;
  endedAt: number | null;
  merged: CelebrationEvent[];
  bossResolution: Settled | null;
  bossNote: string | null;
  /** What was due when the run began (the recap's "cleared" and "still due" read this, not later props). */
  dueStart: { total: number; byField: [string, string[]][] };
}

type Mode = "hub" | "run" | "recap";

function cardsIn(fields: WorkspaceField[], scope: string): RunCard[] {
  return fields.filter((f) => scope === ALL_FIELDS || f.name === scope).flatMap((f) => f.cards);
}

const NONE: ReadonlySet<string> = new Set();
/** How long the recap waits for the last ratings to be saved. */
const SAVE_WAIT_MS = 6000;

/** The next session of a scope: at most 15 cards, in the session's order, without what was answered today. */
function newRun(fields: WorkspaceField[], scope: string, today: DayKey, quest: { done: number; target: number }, seen: ReadonlySet<string> = NONE): Run {
  const queue = sessionOrder(cardsIn(fields, scope), `${today}:${scope}`)
    .filter((c) => !seen.has(c.id))
    .slice(0, SESSION_CARDS);
  const byField = fields.map((f): [string, string[]] => [f.name, f.cards.map((c) => c.id).filter((id) => !seen.has(id))]);
  return {
    id: `run:${today}:${scope}:${queue[0]?.id ?? ""}`,
    scope,
    queue,
    index: 0,
    marks: [],
    results: [],
    note: null,
    phase: { kind: "ask" },
    boss: null,
    questStart: quest,
    startedAt: Date.now(),
    endedAt: null,
    merged: [],
    bossResolution: null,
    bossNote: null,
    dueStart: { total: byField.reduce((n, [, ids]) => n + ids.length, 0), byField },
  };
}

/** A key of its own for one answer (128 random bits; randomUUID needs a secure page). */
function answerKeyOf(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A result's Seals and titles join the run. T1s are the runner's own (one "Today kept", not two). */
function queueMoments(result: SubmitReviewResult): void {
  for (const ev of result.celebrations) if (celebrationRoute(ev) === "enqueue") enqueue(ev);
}

export function WorkspaceView(props: Props) {
  const { fields, totalDue, bosses: allBosses, upcoming, scheduledCount, quest, today, dayKept, dayStreak, loadoutStrip, effects, fatigue, recent, focus = null, lead = null } = props;
  // Ruling N14: the roadmap's Field leads (its chip selected while it has cards due, its encounter first).
  const focusField = focus?.fieldName && fields.some((f) => f.name === focus.fieldName && f.cards.length > 0) ? focus.fieldName : null;
  const bosses = focus?.fieldId ? [...allBosses].sort((a, b) => Number(b.fieldId === focus.fieldId) - Number(a.fieldId === focus.fieldId)) : allBosses;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view");
  // Answered today in this tab, whatever list this page was loaded with (Back restores an old one).
  const seenIds = useSeen(today);
  // Ruling N28: a Domain-scoped run from a link (the roadmap's and Today's "Study <topic>"): its due cards, none → the hub.
  const domainParam = params.get("domain");
  const domainCards = (id: string | null): RunCard[] => (id ? fields.flatMap((f) => f.cards).filter((c) => c.domainId === id && !seenIds.has(c.id)) : []);
  const { streak, recordResult } = useStreak();
  /** An "I was right" on its way for the card on screen, or its refusal. */
  const [override, setOverride] = useState<{ busy: boolean; error: string | null } | null>(null);
  const { prefs, motion } = useMotionPref();

  const [run, setRun] = useState<Run | null>(() => {
    if (view !== "run") return null;
    const next = domainParam ? topicRun(domainParam) : newRun(fields, ALL_FIELDS, today, quest, seenIds);
    return next.queue.length > 0 ? next : null;
  });
  const [mode, setMode] = useState<Mode>(run ? "run" : "hub");
  const [selected, setSelected] = useState<string>(focusField ?? ALL_FIELDS);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [boonFor, setBoonFor] = useState<string | null>(null);
  const [bossError, setBossError] = useState<string | null>(null);
  const [pendingBoss, setPendingBoss] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const pushedRef = useRef(false);
  // Set synchronously, so a double tap (or "1" pressed twice) can never submit one card twice.
  const submittingRef = useRef(false);
  /** The position last rated, for the same reason. */
  const ratedRef = useRef("");
  /** The checked answer on screen and its key: Try again sends the same one. */
  const attemptRef = useRef({ at: "", key: "" });
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  // ── The answer sides, and the ratings on their way ──
  const typed = useFlag(TYPED_KEY);
  const [backs, setBacks] = useState<{ byId: ReadonlyMap<string, CardBack>; missing: ReadonlySet<string>; failed: boolean }>({ byId: new Map(), missing: NONE, failed: false });

  const outbox = useGradeOutbox({
    onSaved(grade, value) {
      setRun((cur) => {
        const card = cur?.marks.some((m) => m.key === grade.key) ? cur.queue.find((c) => c.id === grade.ideaId) : undefined;
        return cur && card ? { ...cur, results: [...cur.results, { card, result: value, answer: grade.self === "got" ? "Got it" : "Not yet" }] } : cur;
      });
      queueMoments(value);
    },
    // Rated on an earlier page and still being saved: not asked again.
    onLeft(ids) {
      addSeen(today, ids);
      const left = new Set(ids);
      const r = runRef.current;
      if (!r || r.boss || r.marks.length > 0 || r.phase.kind !== "ask") return;
      const queue = r.queue.filter((c) => !left.has(c.id));
      if (queue.length === 0) toHub();
      else if (queue.length < r.queue.length) setRun({ ...r, queue });
    },
  });

  // Asked for once per run (before its first grade: a page's server actions run one at a time).
  const wanted =
    mode === "run" && run && !run.boss && !backs.failed
      ? [...new Set(run.queue.filter((c) => c.questionType !== "MULTI").map((c) => c.id))]
          .filter((id) => !backs.byId.has(id) && !backs.missing.has(id))
          .slice(0, 60)
          .join(" ")
      : "";
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const ids = wanted.split(" ");
    void loadBacks(ids)
      .catch(() => ({ ok: false as const }))
      .then((res) => {
        if (!live) return;
        setBacks((b) => {
          if (!res.ok) return { ...b, failed: true };
          const byId = new Map(b.byId);
          for (const back of res.backs) byId.set(back.ideaId, back);
          return { byId, missing: new Set([...b.missing, ...ids.filter((id) => !byId.has(id))]), failed: false };
        });
      });
    return () => {
      live = false;
    };
  }, [wanted]);

  // Every card is answered: the recap opens once the last ratings are saved, or can't be for now.
  const saving = run?.phase.kind === "saving";
  const settled = outbox.waiting === 0 || outbox.stalled;
  useEffect(() => {
    if (!saving) return;
    const t = window.setTimeout(() => finish(), settled ? 0 : SAVE_WAIT_MS);
    return () => window.clearTimeout(t);
    // finish only reads refs and setters.
  }, [saving, settled]);

  // A run opened by a reload of ?view=run joins the celebration queue once mounted; any run closes on unmount.
  useEffect(() => {
    if (runRef.current && runRef.current.endedAt == null) openRun(runRef.current.id);
    if (view === "recap" || (view === "run" && !runRef.current)) window.history.replaceState(null, "", pathname);
    return () => {
      closeRun();
    };
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toHub(refresh = true) {
    releaseGrades();
    closeRun();
    setRun(null);
    setMode("hub");
    setConfirmOpen(false);
    if (refresh) router.refresh();
  }

  // The browser's Back button out of ?view=run or ?view=recap returns to the hub.
  const prevView = useRef(view);
  useEffect(() => {
    const prev = prevView.current;
    prevView.current = view;
    const wasIn = prev === "run" || prev === "recap";
    const isIn = view === "run" || view === "recap";
    if (wasIn && !isIn && mode !== "hub") {
      pushedRef.current = false;
      toHub();
    }
    // A link or the R key asked for a run while the hub is open.
    if (!wasIn && view === "run" && mode === "hub") {
      const next = domainParam ? topicRun(domainParam) : newRun(fields, ALL_FIELDS, today, quest, seenIds);
      if (next.queue.length > 0) {
        enter(next, window.location.search, true);
        pushedRef.current = true;
      } else window.history.replaceState(null, "", pathname);
    }
    // toHub and enter only read refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  /** One Domain's due cards as a run, seeded by the day and the Domain (ruling N14's [Review n]; N28's link). */
  function topicRun(domainId: string): Run {
    const base = newRun(fields, ALL_FIELDS, today, quest, seenIds);
    return { ...base, id: `topic:${today}:${domainId}`, queue: seededOrder(domainCards(domainId), `${today}:${domainId}`) };
  }

  function enter(next: Run, query = "?view=run", replace = false) {
    openRun(next.id);
    ratedRef.current = "";
    attemptRef.current = { at: "", key: "" };
    setRun(next);
    setMode("run");
    // From the recap the run takes its place in the history, so Back still leaves for the hub.
    if (replace) window.history.replaceState(null, "", query);
    else window.history.pushState(null, "", query);
    pushedRef.current = true;
    window.scrollTo(0, 0);
  }

  function start() {
    const next = newRun(fields, selected, today, quest, seenIds);
    if (next.queue.length === 0) return;
    enter(next);
  }

  /** The recap's next session, at once: the cards this page holds and hasn't asked, with no read. */
  function startNext(r: Run, done: ReadonlySet<string>) {
    const q = questShown(r.questStart, r.results, r.marks);
    const next = newRun(fields, r.scope, today, { done: q.done, target: q.target }, done);
    if (next.queue.length === 0) return;
    enter(next, "?view=run", true);
  }

  /** The focus topic's due cards, one tap (ruling N14); the URL names the Domain, so a reload resumes the same run (N28). */
  function reviewTopic(topic: StudyTopic) {
    if (domainCards(topic.domainId).length === 0) return;
    enter(topicRun(topic.domainId), `?view=run&domain=${encodeURIComponent(topic.domainId)}`);
  }

  function challenge(fieldId: string) {
    setBossError(null);
    setPendingBoss(fieldId);
    startTransition(async () => {
      const res = await startBossEncounter(fieldId).catch(() => ({ ok: false as const, error: "Could not open the encounter. Try again." }));
      setPendingBoss(null);
      if (!res.ok) {
        setBossError(res.error);
        return;
      }
      const boss = bosses.find((b) => b.fieldId === fieldId);
      const queue: RunCard[] = res.value.cards.map((c) => ({ ...c, lastSeenDay: null, overdue: false }));
      enter({
        ...newRun(fields, ALL_FIELDS, today, quest),
        id: `boss:${fieldId}:${Date.now()}`,
        queue,
        boss: { fieldId, name: boss?.archetype.name ?? "The encounter", need: boss?.needCorrect ?? queue.length, total: queue.length },
      });
    });
  }

  function setPhase(phase: RunPhase) {
    setRun((r) => (r ? { ...r, phase } : r));
  }

  function answer(userAnswer: ReviewAnswer, display: string, picked: string | null) {
    const r = runRef.current;
    if (submittingRef.current || !r || (r.phase.kind !== "ask" && r.phase.kind !== "error")) return;
    const card = r.queue[r.index];
    if (!card) return;
    submittingRef.current = true;
    releaseGrades();
    const at = `${r.id}:${r.index}`;
    if (attemptRef.current.at !== at) attemptRef.current = { at, key: answerKeyOf() };
    const { key } = attemptRef.current;
    setPhase({ kind: "pending", answer: display, picked });
    startTransition(async () => {
      try {
        // A "Not yet" on this card that hasn't been saved goes first, or the miss would be lost behind this answer.
        if (!(await gradesLanded(card.id))) throw new Error("unavailable");
        const reply = await reviewCard({ ideaId: card.id, answerKey: key, userAnswer, combo: streak });
        if (!reply.ok) {
          if (reply.code === "unavailable") throw new Error("unavailable");
          // Saved before, by a reply that never came back, or the idea is gone: on to the next card.
          passOver(r.id, card, key, reply.code, reply.code === "recorded" ? reply.passed : undefined);
          return;
        }
        const result = reply.value;
        recordResult(result.combo.next);
        addSeen(today, [card.id]);
        setRun((cur) => {
          if (!cur || cur.id !== r.id) return cur;
          const marks = [...cur.marks, { cardId: card.id, correct: result.correct, key }];
          const results = answeredOf(marks);
          // A miss comes back at the end of the session (up to SESSION_RETURNS_MAX times; never in an encounter).
          const queue = queueAfterAnswer(cur.queue, results, card, result, cur.boss != null);
          return { ...cur, queue, marks, results: [...cur.results, { card, result, answer: display }], phase: { kind: "answered", result, answer: display, picked } };
        });
        // T2 merges into this run; T3 waits for it to close.
        queueMoments(result);
      } catch {
        setPhase({ kind: "error", message: "No reply from the server for that answer. Check the connection and try again." });
      } finally {
        submittingRef.current = false;
      }
    });
  }

  /** A card whose answer needs nothing more from here. */
  function passOver(runId: string, card: RunCard, key: string, code: "recorded" | "not-due" | "gone", passed: boolean | undefined) {
    const how = passed === undefined ? "" : passed ? " It was right." : " It was a miss.";
    const note = code === "gone" ? "That idea is gone." : `That answer was already saved.${how}`;
    addSeen(today, [card.id]);
    setRun((cur) => {
      if (!cur || cur.id !== runId) return cur;
      const { queue, marks } = afterRecorded(cur.queue, cur.marks, card, key, passed, cur.boss != null);
      return cur.index + 1 >= queue.length ? { ...cur, queue, marks, phase: { kind: "saving" } } : { ...cur, queue, marks, note, index: cur.index + 1, phase: { kind: "ask" } };
    });
  }

  /** "Got it" or "Not yet": counted here at once, saved by the outbox, and the next card is already on screen. */
  function rate(self: SelfGrade) {
    const r = runRef.current;
    const card = r?.queue[r.index];
    if (!r || !card || r.phase.kind !== "back") return;
    const at = `${r.id}:${r.index}`;
    if (ratedRef.current === at) return;
    ratedRef.current = at;
    const key = answerKeyOf();
    const correct = self === "got";
    const marks = [...r.marks, { cardId: card.id, correct, key }];
    const queue = queueAfterRating(r.queue, marks, card, correct);
    const last = r.index + 1 >= queue.length;
    if (correct) void mark({ kind: "correct", id: `rated:${key}`, text: "Got it." });
    else announce(notYetReturns(r.marks, card.id) ? "Not yet. It comes back at the end." : "Not yet. It comes back tomorrow.");
    setRun((cur) => (cur && cur.id === r.id ? { ...cur, marks, queue, note: null, ...(last ? { phase: { kind: "saving" } } : { index: r.index + 1, phase: { kind: "ask" } }) } : cur));
    if (!last) window.scrollTo(0, 0);
    addSeen(today, [card.id]);
    // The last card has no next one to undo from: it goes at once.
    rateCard({ key, ideaId: card.id, self }, { hold: !last });
  }

  /** Takes the held rating back: nothing was sent, and its answer shows again. */
  function undoRating() {
    const held = outbox.held;
    if (!held) return;
    undoGrade();
    if (!runRef.current?.marks.some((m) => m.cardId === held.ideaId && m.key !== held.key)) dropSeen(today, held.ideaId);
    ratedRef.current = "";
    setRun((cur) => {
      const at = (cur?.marks.length ?? 0) - 1;
      const m = cur?.marks[at];
      if (!cur || !m || m.key !== held.key) return cur;
      return { ...cur, marks: cur.marks.slice(0, at), index: at, queue: m.correct ? cur.queue : queueAfterOverride(cur.queue, at, m.cardId), note: null, phase: { kind: "back" } };
    });
    announce("Undone. Rate it again.");
  }

  /**
   * "I was right" on a typed answer the checker marked wrong (short, list, fill the blanks, formula, number): the server takes the miss back on its own
   * record and pays the answer as a pass (overrideReview); the result replaces the miss, in the panel and the recap.
   */
  function overrideMiss() {
    const r = runRef.current;
    if (!r || r.phase.kind !== "answered" || r.phase.result.correct || override?.busy) return;
    const card = r.queue[r.index];
    const missed = r.phase.result;
    if (!card) return;
    setOverride({ busy: true, error: null });
    startTransition(async () => {
      const res = await overrideReview({ ideaId: card.id, combo: missed.combo.before }).catch(() => ({ ok: false as const, error: "No reply from the server. Try again." }));
      if (!res.ok) {
        setOverride({ busy: false, error: res.error });
        return;
      }
      recordResult(res.value.combo.next);
      setRun((cur) => {
        if (!cur || cur.id !== r.id || cur.phase.kind !== "answered") return cur;
        const last = cur.results.length - 1;
        const results = cur.results.map((x, i) => (i === last && x.card.id === card.id ? { ...x, result: res.value } : x));
        const marks = cur.marks.map((m, i) => (i === cur.index ? { ...m, correct: true } : m));
        // Counted as right: the copy the miss queued at the end is taken back out.
        return { ...cur, queue: queueAfterOverride(cur.queue, cur.index, card.id), marks, results, phase: { ...cur.phase, result: res.value } };
      });
      setOverride(null);
    });
  }

  function finish(opts: { retreat?: boolean } = {}) {
    const r = runRef.current;
    if (!r) return;
    const merged = closeRun();
    // Seen: the in-panel Seals acked themselves; the recap lists the rest. A backstop for the recap's own ack.
    ackShown(merged);
    const endedAt = Date.now();
    const bossNote = opts.retreat && r.boss ? "Retreated: the encounter is forfeit. The cards answered were real reviews and stay paid." : null;
    setRun((cur) => (cur ? { ...cur, merged, endedAt, bossNote, phase: { kind: "ask" } } : cur));
    setMode("recap");
    setConfirmOpen(false);
    window.history.replaceState(null, "", "?view=recap");
    window.scrollTo(0, 0);
    if (r.boss && !opts.retreat) {
      const boss = r.boss;
      const t = encounterTallyOf(r.marks);
      startTransition(async () => {
        const res = await resolveBossEncounter(boss.fieldId, t.correct, t.answered).catch(() => ({ ok: false as const, error: "The verdict did not arrive. Your answers were saved." }));
        if (!res.ok) {
          setRun((cur) => (cur ? { ...cur, bossNote: res.error } : cur));
          return;
        }
        setRun((cur) => (cur ? { ...cur, bossResolution: res.value.resolution as Settled } : cur));
        // The run is closed: a "boss won" Seal plays at the dock through L3's presenter.
        for (const ev of res.value.celebrations) if (celebrationRoute(ev) === "enqueue") enqueue(ev);
      });
    }
  }

  /** The run is over: any rating still on its way is let go first, and the recap waits for it a moment. */
  function wrapUp() {
    if (!outbox.held && outbox.waiting === 0) {
      finish();
      return;
    }
    releaseGrades();
    setPhase({ kind: "saving" });
  }

  function next() {
    const r = runRef.current;
    if (!r || r.phase.kind !== "answered") return;
    setOverride(null);
    if (r.index + 1 >= r.queue.length) wrapUp();
    else setRun((cur) => (cur && cur.id === r.id ? { ...cur, index: r.index + 1, note: null, phase: { kind: "ask" } } : cur));
  }

  function requestExit() {
    const r = runRef.current;
    if (!r) return;
    if (r.marks.length === 0) leave();
    else setConfirmOpen(true);
  }

  function leave() {
    const r = runRef.current;
    if (r && r.marks.length > 0) {
      setConfirmOpen(false);
      if (r.boss) finish({ retreat: true });
      else wrapUp();
      return;
    }
    backToHub();
  }

  function backToHub() {
    if (pushedRef.current) {
      // Pops ?view=… — the Back handler above returns to the hub.
      window.history.back();
      return;
    }
    window.history.replaceState(null, "", pathname);
    toHub();
  }

  async function claimBoon(fieldId: string, kind: BoonKind): Promise<string | null> {
    const res = await chooseBossBoon(fieldId, kind);
    if (!res.ok) return res.error;
    pushToast({ title: `${BOON_META[kind].label} is on`, body: `${BOON_META[kind].effectText(res.value.magnitude)} until ${formatExpiry(res.value.expiresAt)}.`, key: `boon:${fieldId}` });
    router.refresh();
    return null;
  }

  // Enter starts a review from the hub when nothing else has focus.
  useEffect(() => {
    if (mode !== "hub" || totalDue === 0) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Enter" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const a = document.activeElement;
      if (a && a !== document.body && a.id !== "main") return;
      if (document.querySelector(".sheet.show, [data-capture-sheet]")) return;
      e.preventDefault();
      start();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── Runner ──
  if (mode === "run" && run) {
    const answered = run.marks.length;
    const shownId = run.queue[run.index]?.id ?? "";
    // Missed cards waiting to be asked again: leaving now leaves them due tomorrow (their first miss set that).
    const waiting = returnsWaitingOf(run.queue, answered);
    return (
      <>
        <ReviewRunner
          queue={run.queue}
          index={run.index}
          marks={run.marks}
          results={run.results}
          phase={run.phase}
          today={today}
          note={run.note}
          boss={run.boss}
          recall={
            run.boss
              ? null
              : {
                  backs: backs.byId,
                  failed: backs.failed || backs.missing.has(shownId),
                  onReload: () => setBacks((b) => ({ ...b, missing: NONE, failed: false })),
                  typed,
                  onTyped: (on) => setFlag(TYPED_KEY, on),
                  onShow: () => setPhase({ kind: "back" }),
                  onRate: rate,
                  undo: outbox.held?.self ?? null,
                  onUndo: undoRating,
                  waiting: outbox.stalled ? outbox.waiting : 0,
                }
          }
          autoAdvance={autoAdvances(prefs, motion)}
          dayStreakIfKept={dayKept ? null : dayStreak + 1}
          onAnswer={answer}
          onNext={next}
          onRetry={() => setPhase({ kind: "ask" })}
          onRequestExit={requestExit}
          onOverride={overrideMiss}
          override={override}
        />
        <Sheet
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title={run.boss ? "Retreat from the encounter?" : "Leave the session?"}
          description={
            run.boss
              ? `The encounter is forfeit: no victory, no defeat, no debuff. The ${answered} answered ${answered === 1 ? "is" : "are"} saved and paid.`
              : `${answered} answered ${answered === 1 ? "is" : "are"} saved and paid. The rest stay due; nothing is lost.${
                  waiting > 0 ? ` ${waiting === 1 ? "The card" : `The ${waiting} cards`} waiting for another try ${waiting === 1 ? "comes" : "come"} back tomorrow.` : ""
                }`
          }
          footer={
            <>
              <Button variant="primary" size="lg" style={{ flex: 1 }} onClick={() => setConfirmOpen(false)} data-autofocus="">
                Keep going
              </Button>
              <Button variant="secondary" size="lg" onClick={leave}>
                {run.boss ? "Retreat" : "Leave"}
              </Button>
            </>
          }
        />
      </>
    );
  }

  // ── Recap ──
  if (mode === "recap" && run) {
    const answeredIds = new Set(run.marks.map((m) => m.cardId));
    const done = new Set([...seenIds, ...answeredIds]);
    const nextCount = run.boss ? 0 : Math.min(SESSION_CARDS, cardsIn(fields, run.scope).filter((c) => !done.has(c.id)).length);
    const dueIds = new Set(run.dueStart.byField.flatMap(([, ids]) => ids));
    const fieldsCleared = run.dueStart.byField
      .filter(([, ids]) => ids.length > 0 && ids.every((id) => answeredIds.has(id)))
      .map(([name]) => name);
    const remainingDue = Math.max(0, run.dueStart.total - [...answeredIds].filter((id) => dueIds.has(id)).length);
    const settled = run.bossResolution;
    const bossNode =
      run.boss && (settled || run.bossNote) ? (
        settled ? (
          <BossResult resolution={settled} fieldId={run.boss.fieldId} onChoose={(k) => claimBoon(run.boss!.fieldId, k)} />
        ) : (
          <section className="card pad-l">
            <div className="t-eyebrow">{run.boss.name}</div>
            <p className="t-meta ink-1" style={{ marginTop: 4 }}>
              {run.bossNote}
            </p>
          </section>
        )
      ) : run.boss ? (
        <section className="card pad-l" aria-busy="true">
          <div className="t-eyebrow">{run.boss.name}</div>
          <p className="t-meta" style={{ marginTop: 4 }}>
            Judging the encounter…
          </p>
        </section>
      ) : undefined;
    return (
      <SessionComplete
        results={run.results}
        marks={run.marks}
        waiting={outbox.waiting}
        merged={run.merged}
        questBefore={questNow(run.questStart, [])}
        questAfter={questShown(run.questStart, run.results, run.marks)}
        startedAt={run.startedAt}
        endedAt={run.endedAt ?? Date.now()}
        dayKept={dayKeptOf(run.results, dayKept ? null : dayStreak + 1)}
        remainingDue={remainingDue}
        upcoming={upcoming}
        fieldsCleared={run.boss ? [] : fieldsCleared}
        today={today}
        boss={bossNode}
        nextCount={nextCount}
        onNext={() => startNext(run, done)}
        onBackToReview={backToHub}
      />
    );
  }

  // ── Hub ──
  const hubFields = fields.map((f) => ({ id: f.id, name: f.name, due: f.cards.filter((c) => !seenIds.has(c.id)).length }));
  const hubDue = hubFields.reduce((n, f) => n + f.due, 0);
  const scopeDue = selected === ALL_FIELDS ? hubDue : (hubFields.find((f) => f.name === selected)?.due ?? 0);
  const boonBoss = boonFor ? bosses.find((b) => b.fieldId === boonFor) : null;
  return (
    <div className="page cq-main rv-home">
      {outbox.stalled && (
        <p className="rv-alert" role="status">
          {waitingLine(outbox.waiting)}
        </p>
      )}
      <div className="rv-start">
        <SessionSummary
          quest={quest}
          dueCount={scopeDue}
          totalDue={hubDue}
          fields={hubFields}
          selected={selected}
          onSelect={setSelected}
          onStart={start}
          scheduledCount={scheduledCount}
          upcoming={upcoming}
        />
      </div>
      <div className="rv-hub">
        <div className="rv-col">
          {lead}
          {focus && <RoadmapFocus focus={focus} onReview={reviewTopic} />}
          <RecentIdeas ideas={recent} />
        </div>
        <div className="rv-col">
          <BossPanel bosses={bosses} onChallenge={challenge} onChooseBoon={setBoonFor} pendingFieldId={pendingBoss} error={bossError} />
          {(loadoutStrip || hasEffects(effects) || fatigue) && (
            <HubMore>
              {loadoutStrip}
              <EffectsCard effects={effects} />
              {fatigue && <FatigueNote fatigue={fatigue} />}
            </HubMore>
          )}
        </div>
      </div>
      <Sheet
        open={boonBoss != null && boonBoss.pendingBoon != null}
        onClose={() => setBoonFor(null)}
        title="Choose your boon"
        description={boonBoss ? `${boonBoss.fieldName}: one boon for this victory. There is no wrong choice.` : undefined}
      >
        {boonBoss?.pendingBoon && (
          <BoonChoice choices={[...BOON_KINDS]} claimUntil={boonBoss.pendingBoon.claimUntil} onChoose={(k) => claimBoon(boonBoss.fieldId, k)} />
        )}
      </Sheet>
    </div>
  );
}
