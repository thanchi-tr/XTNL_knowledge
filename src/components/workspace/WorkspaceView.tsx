"use client";

/**
 * Study › Review: the hub, the focus runner and the recap, on one route.
 *
 * The runner's mode lives in the URL (?view=run, then ?view=recap; ruling N28:
 * ?view=run&domain=<id> is one Domain's run, the Study card's [Review n] and
 * the roadmap's "Study <topic>" action, roadmap-links reviewRunHref), written
 * with the native history API, which Next's router syncs into
 * useSearchParams without a server round trip or a remount — so the run's
 * state survives, and the browser's Back button exits the run. A run of one
 * Field names it (?view=run&field=<id>). &card=<id> asks that card first, on
 * the way back from fixing it, and leaves the address (fix-card.ts). A reload of
 * ?view=run starts the same run again (the order is seeded by the life day
 * and the scope, so the server render and the browser agree); a reload of
 * ?view=recap has nothing to show and lands on the hub.
 *
 * A card is rated by default: loadBacks brings the run's answer sides once,
 * "Got it" or "Not yet" moves on at once, and the grade outbox saves it behind
 * the next card (use-grade-outbox.ts). A checked answer (a multiple choice, a
 * typed one, every card of an encounter) goes to reviewCard and waits for its
 * result. Either way the server grades, prices and dates it. A session is 15
 * cards; the recap starts the next one. A missed card returns behind at least
 * four others (review-model lineAfter); one that finds no gap, or that the
 * run left unasked, is offered on the recap and the hub, never pushed.
 *
 * The page can fall behind: Back shows it as it was, and the cards may be done
 * on another device. So it is read again after Back and when it comes back
 * into view (use-refresh.ts); an answer the server refuses is said to have
 * changed nothing, and a run lets go of the cards a newer page no longer has.
 *
 * The run is wrapped in celebrate.ts openRun/closeRun: T2 Seals that L3's
 * detectors return merge into the run (in the result panel and the recap,
 * marked seen there), T3s wait until the run closes. The detectors' T1s are
 * not chimed again: the runner and the recap play the run's own T1s.
 */
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { loadBacks, overrideReview, reviewCard, type CardBack } from "@/app/actions/review";
import { chooseBossBoon, resolveBossEncounter, startBossEncounter } from "@/app/actions/bosses";
import type { BossResolution, BossState } from "@/lib/bosses";
import { BOON_KINDS, BOON_META, type BoonKind } from "@/lib/boon-meta";
import { autoAdvances, type CelebrationEvent } from "@/lib/celebration-types";
import { announce, closeRun, enqueue, mark, openRun } from "@/lib/celebrate";
import { LEAD_PARAM, fixScopeOf, leadCardOf, withoutLead } from "@/lib/fix-card";
import { CARD_XP } from "@/lib/level";
import { addDays, todayKey, type DayKey } from "@/lib/life-day";
import { UNREACHABLE, reach } from "@/lib/reach";
import { formatExpiry } from "@/lib/format-date";
import type { ReviewAnswer } from "@/lib/verification";
import { useStreak } from "@/components/StreakProvider";
import { useMotionPref } from "@/components/ui/MotionPrefs";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { pushToast } from "@/components/ui/toast-store";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { ackShown } from "@/components/celebrate/stage";
import { playSmall } from "@/components/reward/moments";
import { BossPanel } from "./BossPanel";
import { BossResult, BoonChoice } from "./BossResult";
import { EffectsCard, FatigueNote, RecentIdeas, hasEffects, type RecentIdea, type ReviewEffects } from "./ReviewHub";
import type { FatigueSummary } from "@/lib/review-fatigue";
import { waitingLine, type SelfGrade } from "./grade-outbox";
import { TYPED_KEY, setFlag, useFlag } from "./review-prefs";
import { addSeen, dropSeen, figuresOn, freshest, keepFigures, leaveToRetry, setReturn, useFigures, useReturns, useSeen, useToRetry, type Figures } from "./seen-today";
import { gradesLanded, rateCard, releaseGrades, undoGrade, useGradeOutbox } from "./use-grade-outbox";
import { useLeadOnce } from "./use-lead-once";
import { useOnline, useRefresh, useStaleRefresh } from "./use-refresh";
import { ReviewRunner, type BossRun, type RunPhase } from "./ReviewRunner";
import { SessionComplete } from "./SessionComplete";
import { ALL_FIELDS, SessionSummary } from "./SessionSummary";
import { FirstCard } from "@/components/library/FirstCard";
import "./review-home.css";
import {
  RETRY_GAP,
  SESSION_CARDS,
  afterRecorded,
  celebrationRoute,
  comebackOf,
  dayAfterOf,
  daysWithToday,
  encounterTallyOf,
  leftToRetry,
  leadWith,
  lineAfter,
  lineOf,
  markOf,
  nextDueOf,
  questNow,
  questShown,
  seededOrder,
  sessionFirstTry,
  sessionOrder,
  verdictNoteOf,
  voidMark,
  withoutCards,
  levelAfter,
  type CardResult,
  type LevelBefore,
  type Mark,
  type NextDue,
  type RunCard,
  type RunLine,
} from "./review-model";
import { recallAfter, type RecallScore } from "@/lib/recall-score";
import type { DaysView } from "@/lib/reward-types";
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
  /** Cards missed earlier today and still to relearn: asked again as retries, never counted as due. */
  retries: RunCard[];
  totalDue: number;
  bosses: BossState[];
  /** The soonest cards not due yet, without those still to retry (nextDueOf adds them, and what is answered here). */
  upcoming: NextDue | null;
  /** Ideas that exist but are not due. Zero means the library is empty, which is a different problem. */
  scheduledCount: number;
  /** Today's review quest at page load (capped at REVIEW_QUEST_CARDS). */
  quest: { done: number; target: number };
  /** First-try recall today and over 30 days at page load; null when it couldn't be read. */
  recall: RecallScore | null;
  /** When the server read this page (epoch ms): Back can show an old one again. */
  loadedAt: number;
  today: DayKey;
  /** "Day 12" and this week, as Now and Today have it (MomentumView.days); null when it couldn't be read. */
  days: DaysView | null;
  /** The one level at page load, and the day's XP from everything but cards; null when it couldn't be read. */
  level: LevelBefore | null;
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

interface Run extends RunLine {
  id: string;
  /** The hub's scope it was started from: "Next 15" goes on with it. */
  scope: string;
  index: number;
  /** One per position asked, as soon as it is answered. */
  marks: Mark[];
  /** The line before the last answer, to take that answer back (Undo, "I was right"). */
  before: { key: string; line: RunLine } | null;
  /** The server's replies; a rating's comes a little after its mark. */
  results: CardResult[];
  /** A line about the card before this one. */
  note: string | null;
  phase: RunPhase;
  boss: BossRun | null;
  questStart: { done: number; target: number };
  recallStart: RecallScore | null;
  levelStart: LevelBefore | null;
  daysStart: DaysView | null;
  startedAt: number;
  endedAt: number | null;
  merged: CelebrationEvent[];
  bossResolution: Settled | null;
  bossNote: string | null;
  /** The verdict's request got no reply, so it can be sent again; or it is being sent again. */
  verdict: "unsent" | "sending" | null;
  /** What was due when the run began (the recap's "cleared" and "still due" read this, not later props). */
  dueStart: { total: number; byField: [string, string[]][] };
  /** An answer was refused as not due: the list is behind, so the page is read again while the run goes on. */
  behind: boolean;
}

type Mode = "hub" | "run" | "recap";

function cardsIn(fields: WorkspaceField[], scope: string): RunCard[] {
  return fields.filter((f) => scope === ALL_FIELDS || f.name === scope).flatMap((f) => f.cards);
}

const lineIn = ({ queue, spares, waiting }: RunLine): RunLine => ({ queue, spares, waiting });

const NONE: ReadonlySet<string> = new Set();
/** "Your 3 answers count." It holds for a miss, and for one still being saved. */
const countedLine = (n: number) => (n === 1 ? "Your answer counts." : `Your ${n} answers count.`);
/** How long the recap waits for the last ratings to be saved. */
const SAVE_WAIT_MS = 6000;

/** What the hub's page knows and what this tab answered since. */
interface Stock {
  fields: WorkspaceField[];
  retries: readonly RunCard[];
  seen: ReadonlySet<string>;
  toRetry: ReadonlySet<string>;
  today: DayKey;
  quest: { done: number; target: number };
  recall: RecallScore | null;
  level: LevelBefore | null;
  days: DaysView | null;
}

const isDueStill = (s: Stock) => (c: RunCard) => !s.seen.has(c.id) && !s.toRetry.has(c.id);

/** The missed cards still to retry: the page's own, and those a session in this tab left (its list may still say due). */
function retriesOf(s: Stock): RunCard[] {
  const left = cardsIn(s.fields, ALL_FIELDS).filter((c) => s.toRetry.has(c.id));
  const byId = new Map([...s.retries, ...left].map((c) => [c.id, { ...c, retry: true }]));
  return [...byId.values()].filter((c) => !s.seen.has(c.id));
}

/** A run over `line`, with today's figures as they stand. */
function runOf(s: Stock, scope: string, id: string, line: RunLine): Run {
  const byField = s.fields.map((f): [string, string[]] => [f.name, f.cards.filter(isDueStill(s)).map((c) => c.id)]);
  return {
    id,
    scope,
    ...line,
    index: 0,
    marks: [],
    before: null,
    results: [],
    note: null,
    phase: { kind: "ask" },
    boss: null,
    questStart: s.quest,
    recallStart: s.recall,
    levelStart: s.level,
    daysStart: s.days,
    startedAt: Date.now(),
    endedAt: null,
    merged: [],
    bossResolution: null,
    bossNote: null,
    verdict: null,
    dueStart: { total: byField.reduce((n, [, ids]) => n + ids.length, 0), byField },
    behind: false,
  };
}

/** The next session of a scope: at most 15 due cards in the session's order, then what is left to retry. */
function newRun(s: Stock, scope: string): Run {
  const due = sessionOrder(cardsIn(s.fields, scope), `${s.today}:${scope}`).filter(isDueStill(s));
  const line = lineOf(due, retriesOf(s).filter((c) => scope === ALL_FIELDS || c.fieldName === scope));
  return runOf(s, scope, `run:${s.today}:${scope}:${line.queue[0]?.id ?? ""}`, line);
}

/** One Field's run by its id, as its address has it; nothing to ask once the Field has nothing due. */
const fieldRun = (s: Stock, fieldId: string): Run => newRun(s, s.fields.find((f) => f.id === fieldId)?.name ?? "");

/** One Domain's due cards as a run, seeded by the day and the Domain (ruling N14's [Review n]; N28's link). */
function topicRun(s: Stock, domainId: string): Run {
  const mine = (c: RunCard) => c.domainId === domainId;
  const due = seededOrder(cardsIn(s.fields, ALL_FIELDS).filter((c) => mine(c) && isDueStill(s)(c)), `${s.today}:${domainId}`);
  return runOf(s, ALL_FIELDS, `topic:${s.today}:${domainId}`, lineOf(due, retriesOf(s).filter(mine), Infinity));
}

/**
 * A run without some of the cards still to come, in the line Undo would bring back too. From `from` on: the card on
 * screen stays unless it is among them, and then the next one takes its place.
 */
function leaveOut(r: Run, from: number, out: (c: RunCard) => boolean, note: (n: number) => string): Run {
  const cut = { ...r, ...withoutCards(r, from, out), before: r.before && { ...r.before, line: withoutCards(r.before.line, from, out) } };
  const n = r.queue.length - cut.queue.length;
  if (n === 0) return cut;
  if (cut.queue.length <= r.index) return { ...cut, index: Math.max(0, cut.queue.length - 1), phase: { kind: "saving" } };
  return { ...cut, note: note(n), phase: cut.queue[r.index] === r.queue[r.index] ? r.phase : { kind: "ask" } };
}

/** A run once a newer page has arrived: what that page no longer lists was done elsewhere, and is not asked. */
function caughtUp(r: Run, fields: WorkspaceField[], retries: readonly RunCard[]): Run {
  const listed = new Set([...cardsIn(fields, ALL_FIELDS), ...retries].map((c) => c.id));
  const here = new Set(r.marks.map((m) => m.cardId));
  const stays = (id: string) => listed.has(id) || here.has(id);
  const byField = r.dueStart.byField.map(([name, ids]): [string, string[]] => [name, ids.filter(stays)]);
  const next = leaveOut(r, r.index + 1, (c) => !stays(c.id), (n) => (n === 1 ? "1 card is no longer due, so it was left out." : `${n} cards are no longer due, so they were left out.`));
  return { ...next, behind: false, dueStart: { total: byField.reduce((n, [, ids]) => n + ids.length, 0), byField } };
}

/** The day's figures with a run's answers added. */
function figuresAfter(r: Run): Omit<Figures, "page"> {
  const q = questShown(r.questStart, r.results, r.marks);
  return { quest: { done: q.done, target: q.target }, recall: r.recallStart && recallAfter(r.recallStart, sessionFirstTry(r.marks)), level: levelAfter(r.levelStart, r.results), days: dayAfterOf(r.results, r.daysStart) ?? r.daysStart };
}

/** Leaves a run's figures for the page shown next: `page` is the one it was run on, which holds those from before it. */
function leaveFigures(today: DayKey, page: number, r: Run | null): void {
  if (r && r.marks.length > 0) keepFigures(today, { page, ...figuresAfter(r) });
}

/** Leaves a run's missed cards to be retried today. */
function leaveRetries(today: DayKey, r: Run | null): void {
  if (r) leaveToRetry(today, leftToRetry(r, r.boss != null).map((c) => c.id));
}

/** A key of its own for one answer (128 random bits; randomUUID needs a secure page). */
function answerKeyOf(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A result's Seals and titles join the run. T1s are the runner's own (one "Today kept", not two), but for a new level. */
function queueMoments(celebrations: readonly CelebrationEvent[]): void {
  for (const ev of celebrations) if (celebrationRoute(ev) === "enqueue") enqueue(ev);
  playSmall(celebrations.filter((ev) => ev.kind === "level-up"));
}

export function WorkspaceView(props: Props) {
  const { fields, retries, recall, totalDue, bosses: allBosses, upcoming, scheduledCount, quest, loadedAt, today, days, level, loadoutStrip, effects, fatigue, recent, focus = null, lead = null } = props;
  // Ruling N14: the roadmap's Field leads (its chip selected while it has cards due, its encounter first).
  const focusField = focus?.fieldName && fields.some((f) => f.name === focus.fieldName && f.cards.length > 0) ? focus.fieldName : null;
  const bosses = focus?.fieldId ? [...allBosses].sort((a, b) => Number(b.fieldId === focus.fieldId) - Number(a.fieldId === focus.fieldId)) : allBosses;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view");
  // Answered today in this tab, whatever list this page was loaded with (Back restores an old one).
  const seenIds = useSeen(today);
  const toRetryIds = useToRetry(today);
  const returns = useReturns(today);
  /** The day's figures as the last run left them, until a newer page brings its own. */
  const figures = freshest(useFigures(today), { page: loadedAt, quest, recall, level, days });
  const stock: Stock = { fields, retries, seen: seenIds, toRetry: toRetryIds, today, quest: figures.quest, recall: figures.recall, level: figures.level, days: figures.days };
  // Ruling N28: a Domain-scoped run from a link (the roadmap's and Today's "Study <topic>"): its due cards, none → the hub.
  const domainParam = params.get("domain");
  const fieldParam = params.get("field");
  /** The run the address asks for. */
  const askedRun = (): Run => {
    const next = domainParam ? topicRun(stock, domainParam) : fieldParam ? fieldRun(stock, fieldParam) : newRun(stock, ALL_FIELDS);
    return { ...next, ...leadWith(next, leadCardOf(params.get(LEAD_PARAM))) };
  };
  const { streak, recordResult } = useStreak();
  /** An "I was right" on its way for the card on screen, or its refusal. */
  const [override, setOverride] = useState<{ busy: boolean; error: string | null } | null>(null);
  const { prefs, motion } = useMotionPref();

  const [run, setRun] = useState<Run | null>(() => {
    if (view !== "run") return null;
    const next = askedRun();
    return next.queue.length > 0 ? next : null;
  });
  const [mode, setMode] = useState<Mode>(run ? "run" : "hub");
  // Leaving a Field's run goes back to that Field's chip.
  const [chosen, setSelected] = useState<string>((run && fieldParam ? run.scope : focusField) ?? ALL_FIELDS);
  // A newer page has arrived, asked for just before this run or because an answer was refused.
  const [readAt, setReadAt] = useState(loadedAt);
  if (readAt !== loadedAt) {
    setReadAt(loadedAt);
    if (run && mode === "run" && !run.boss) setRun(caughtUp(run, fields, retries));
  }
  // A Field with nothing left due lets go, or its hub would hide what the others still hold.
  const selected = fields.some((f) => f.name === chosen && f.cards.some(isDueStill(stock))) ? chosen : ALL_FIELDS;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [boonFor, setBoonFor] = useState<string | null>(null);
  const [bossError, setBossError] = useState<{ fieldId: string; text: string } | null>(null);
  const [pendingBoss, setPendingBoss] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const pushedRef = useRef(false);
  // Set synchronously, so a double tap (or "1" pressed twice) can never submit one card twice.
  const submittingRef = useRef(false);
  /** The position last rated, for the same reason. */
  const ratedRef = useRef("");
  /** The checked answer on screen and its key: Try again sends the same one. */
  const attemptRef = useRef<{ at: string; key: string; sent: { answer: ReviewAnswer; display: string; picked: string | null } | null }>({ at: "", key: "", sent: null });
  const judgingRef = useRef(false);
  const verdictRef = useRef<HTMLDivElement | null>(null);
  /** False once this page is gone: a late reply must not push a run onto another one. */
  const mountedRef = useRef(false);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);
  /** The page as it is now, for what runs as it goes away. */
  const pageRef = useRef({ today, loadedAt });
  useEffect(() => {
    pageRef.current = { today, loadedAt };
  }, [today, loadedAt]);

  // ── The answer sides, and the ratings on their way ──
  const typed = useFlag(TYPED_KEY);
  const [backs, setBacks] = useState<{ byId: ReadonlyMap<string, CardBack>; missing: ReadonlySet<string>; failed: boolean }>({ byId: new Map(), missing: NONE, failed: false });

  const outbox = useGradeOutbox({
    onSaved(grade, value) {
      setReturn(today, grade.ideaId, value.nextDueDay);
      setRun((cur) => {
        const card = cur?.marks.some((m) => m.key === grade.key) ? cur.queue.find((c) => c.id === grade.ideaId) : undefined;
        return cur && card ? { ...cur, results: [...cur.results, { card, result: value, answer: grade.self === "got" ? "Got it" : "Not yet" }] } : cur;
      });
      queueMoments(value.celebrations);
    },
    // Nothing changed for it on the server, so it is neither recalled nor missed, and it isn't asked again.
    onRefused(grade, code) {
      addSeen(today, [grade.ideaId]);
      setReturn(today, grade.ideaId, null);
      setRun((cur) => {
        if (!cur?.marks.some((m) => m.key === grade.key)) return cur;
        const next = leaveOut(cur, cur.index + 1, (c) => c.id === grade.ideaId, () => "");
        return {
          ...next,
          marks: cur.marks.map((m) => (m.key === grade.key ? voidMark(m, code) : m)),
          note: code === "gone" ? "An answer changed nothing: its idea was deleted." : "An answer changed nothing: its card is no longer due.",
          behind: true,
        };
      });
      if (todayKey() === today) refresh();
    },
    // Rated on an earlier page and still being saved: not asked again, bar the retry a "Not yet" leaves.
    onLeft(grades) {
      const last = new Map(grades.map((g) => [g.ideaId, g.self]));
      const ids = [...last.keys()];
      addSeen(today, ids);
      leaveToRetry(today, ids.filter((id) => last.get(id) === "not-yet"));
      for (const id of ids) setReturn(today, id, last.get(id) === "not-yet" ? tomorrow : null);
      // This page was read before they were saved.
      refresh();
      const left = new Set(ids);
      const r = runRef.current;
      if (!r || r.boss || r.marks.length > 0 || r.phase.kind !== "ask") return;
      const stay = (cards: readonly RunCard[]) => cards.filter((c) => !left.has(c.id));
      const queue = stay(r.queue);
      if (queue.length === 0) backToHub();
      else setRun({ ...r, queue, spares: stay(r.spares), waiting: stay(r.waiting) });
    },
  });

  // ── The page itself: a refresh waits for a server that answers, and for the ratings on their way ──
  // During a run only once an answer was refused: the database has just replied, and the rest of the list may be done too.
  const { refresh, loading: refreshing } = useRefresh((mode === "hub" || (mode === "run" && run?.behind === true)) && outbox.waiting === 0);
  useStaleRefresh(loadedAt, mode === "hub", refresh);
  const online = useOnline();
  // Left open past 04:00, the hub loads the new day. A run or a recap is let finish; offline it waits.
  useDayTurn(today, mode !== "hub" || !online);
  const tomorrow = addDays(today, 1);
  const askedDayRef = useRef<DayKey | null>(null);

  /**
   * True when this page belongs to a day that is over: its list would be asked and scored as today's, so nothing starts
   * from it. It asks for the new day and says so. Asked once per day, so a device with a wrong clock is never stuck.
   */
  function dayOver(): boolean {
    const now = todayKey();
    if (now <= today || (askedDayRef.current === now && !refreshing)) return false;
    askedDayRef.current = now;
    refresh();
    pushToast({ title: "A new day started at 04:00", body: online ? "Loading today's cards." : "Today's cards load when you are back online.", key: "review:new-day" });
    return true;
  }

  // Asked for once per run (before its first grade: a page's server actions run one at a time), with the cards a miss would pull in.
  const wanted =
    mode === "run" && run && !run.boss && !backs.failed
      ? [...new Set([...run.queue, ...run.spares.slice(0, RETRY_GAP)].filter((c) => c.questionType !== "MULTI").map((c) => c.id))]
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
        if (res.ok) dropGone(ids.filter((id) => !res.backs.some((b) => b.ideaId === id)));
      });
    return () => {
      live = false;
    };
    // dropGone only reads refs, setters and the day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  /** Cards with no answer side any more, deleted or turned into a multiple choice since this page was read: none is asked. */
  function dropGone(ids: readonly string[]) {
    const r = runRef.current;
    if (!r || r.boss || ids.length === 0) return;
    const waitsForAnswer = (p: RunPhase) => p.kind === "ask" || p.kind === "back" || p.kind === "error";
    const drop = (cur: Run) =>
      leaveOut(cur, waitsForAnswer(cur.phase) ? cur.index : cur.index + 1, (c) => ids.includes(c.id), (n) => (n === 1 ? "1 card was changed or deleted, so it was left out." : `${n} cards were changed or deleted, so they were left out.`));
    if (drop(r).queue.length === 0) {
      pushToast({ title: "Nothing to review here now", body: "These cards were changed or deleted.", key: "review:gone" });
      backToHub();
    } else setRun((cur) => (cur && cur.id === r.id ? drop(cur) : cur));
  }

  // Every card is answered: the recap opens once the last ratings are saved, or can't be for now.
  const saving = run?.phase.kind === "saving";
  const settled = outbox.waiting === 0 || outbox.stalled;
  useEffect(() => {
    if (!saving) return;
    const t = window.setTimeout(() => finish(), settled ? 0 : SAVE_WAIT_MS);
    return () => window.clearTimeout(t);
    // finish only reads refs, setters and the day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saving, settled]);

  // A run opened by a reload of ?view=run joins the celebration queue once mounted; any run closes on unmount.
  useEffect(() => {
    mountedRef.current = true;
    // Back into Review can bring a page from yesterday, run and all.
    const stale = runRef.current != null && dayOver();
    if (stale) toHub();
    else if (runRef.current && runRef.current.endedAt == null) openRun(runRef.current.id);
    // Back can bring a page from before the answers given on it, too: it stands corrected (figures) until it is read again.
    if (!stale && (figuresOn(today)?.page ?? -1) >= loadedAt) refresh();
    if (stale || view === "recap" || (view === "run" && !runRef.current)) window.history.replaceState(null, "", pathname);
    return () => {
      mountedRef.current = false;
      closeRun();
      const at = pageRef.current;
      leaveRetries(at.today, runRef.current);
      leaveFigures(at.today, at.loadedAt, runRef.current);
    };
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLeadOnce();

  function toHub() {
    const r = runRef.current;
    releaseGrades();
    closeRun();
    leaveRetries(today, r);
    leaveFigures(today, loadedAt, r);
    setRun(null);
    setMode("hub");
    setConfirmOpen(false);
    // What was just tapped is gone with the run; the page takes the focus.
    document.getElementById("main")?.focus({ preventScroll: true });
    refresh();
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
      const next = askedRun();
      if (next.queue.length > 0 && !dayOver()) {
        enter(next, withoutLead(window.location.search), true);
        pushedRef.current = true;
      } else window.history.replaceState(null, "", pathname);
    }
    // toHub and enter only read refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  function enter(next: Run, query = "?view=run", replace = false) {
    openRun(next.id);
    ratedRef.current = "";
    attemptRef.current = { at: "", key: "", sent: null };
    // Each run reads its own: the day "Got it" brings a card back moves with the day it is answered on.
    setBacks({ byId: new Map(), missing: NONE, failed: false });
    setRun(next);
    setMode("run");
    // From the recap the run takes its place in the history, so Back still leaves for the hub. Taking a place adds no
    // entry: a run opened by its address still has nothing of Review's behind it (backToHub).
    if (replace) window.history.replaceState(null, "", query);
    else {
      window.history.pushState(null, "", query);
      pushedRef.current = true;
    }
    window.scrollTo(0, 0);
  }

  function start() {
    if (dayOver()) return;
    const next = newRun(stock, selected);
    if (next.queue.length === 0) return;
    enter(next, runQuery(selected));
  }

  /** A run's address names its Field, so a reload, or Back from one of its ideas, asks that Field's cards again. */
  function runQuery(scope: string): string {
    const field = fields.find((f) => f.name === scope);
    return field ? `?view=run&field=${encodeURIComponent(field.id)}` : "?view=run";
  }

  /** The page with a finished run's answers added to its figures: the next run starts from them, with no read. */
  const stockAfter = (r: Run): Stock => ({ ...stock, ...figuresAfter(r) });

  /** The recap's next session, at once: the cards this page holds and hasn't asked. */
  function startNext(r: Run) {
    if (dayOver()) return backToHub();
    const next = newRun(stockAfter(r), r.scope);
    if (next.queue.length === 0) return;
    enter(next, runQuery(r.scope), true);
  }

  /** The recap's "Retry n now": asked for, so without a gap; what is still due stands by to space another miss. */
  function startRetry(r: Run) {
    if (dayOver()) return backToHub();
    const s = stockAfter(r);
    const due = newRun(s, r.scope);
    const queue = leftToRetry(r);
    if (queue.length === 0) return;
    enter(runOf(s, r.scope, `retry:${today}:${Date.now()}`, { queue, spares: [...due.queue.filter((c) => !c.retry), ...due.spares], waiting: [] }), runQuery(r.scope), true);
  }

  /** The focus topic's due cards, one tap (ruling N14); the URL names the Domain, so a reload resumes the same run (N28). */
  function reviewTopic(topic: StudyTopic) {
    if (dayOver()) return;
    const next = topicRun(stock, topic.domainId);
    if (next.queue.length === 0) return;
    enter(next, `?view=run&domain=${encodeURIComponent(topic.domainId)}`);
  }

  function challenge(fieldId: string) {
    if (pendingBoss || dayOver()) return;
    setBossError(null);
    setPendingBoss(fieldId);
    startTransition(async () => {
      const res = await startBossEncounter(fieldId).catch(() => ({ ok: false as const, error: "Could not open the encounter. Try again." }));
      // Gone to another page, or a review started meanwhile: the encounter can be opened again from the hub.
      if (!mountedRef.current) return;
      setPendingBoss(null);
      if (!res.ok) {
        setBossError({ fieldId, text: res.error });
        return;
      }
      if (runRef.current) return;
      const boss = bosses.find((b) => b.fieldId === fieldId);
      const queue: RunCard[] = res.value.cards.map((c) => ({ ...c, lastSeenDay: null, overdue: false }));
      enter({
        ...runOf(stock, ALL_FIELDS, `boss:${fieldId}:${Date.now()}`, { queue, spares: [], waiting: [] }),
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
    const { key } = attemptRef.current.at === at ? attemptRef.current : { key: answerKeyOf() };
    attemptRef.current = { at, key, sent: { answer: userAnswer, display, picked } };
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
        setReturn(today, card.id, result.nextDueDay);
        setRun((cur) => {
          if (!cur || cur.id !== r.id) return cur;
          const marks = [...cur.marks, markOf(card, result.correct, key)];
          const level = result.outcome.outcome === "degraded" ? result.outcome.newLevel : card.level;
          const line = lineAfter(cur, marks, card, { correct: result.correct, level, boss: cur.boss != null });
          return { ...cur, ...line, before: { key, line: lineIn(cur) }, marks, results: [...cur.results, { card, result, answer: display }], phase: { kind: "answered", result, answer: display, picked } };
        });
        // T2 merges into this run; T3 waits for it to close.
        queueMoments(result.celebrations);
      } catch {
        setPhase({ kind: "error", message: "No reply from the server for that answer. Check the connection and try again." });
      } finally {
        submittingRef.current = false;
      }
    });
  }

  /** Try again: the same answer under the same key, so it lands once however often it is sent. */
  function resend() {
    const r = runRef.current;
    const { at, sent } = attemptRef.current;
    if (r && sent && at === `${r.id}:${r.index}`) answer(sent.answer, sent.display, sent.picked);
    else setPhase({ kind: "ask" });
  }

  /** A card whose answer needs nothing more from here. */
  function passOver(runId: string, card: RunCard, key: string, code: "recorded" | "not-due" | "gone", passed: boolean | undefined) {
    const how = passed === undefined ? "" : passed ? " It was right." : " It was a miss.";
    const note = code === "gone" ? "That idea is gone." : code === "not-due" ? "That card is no longer due, so nothing changed." : `That answer was already saved.${how}`;
    addSeen(today, [card.id]);
    setReturn(today, card.id, passed === false ? tomorrow : null);
    setRun((cur) => {
      if (!cur || cur.id !== runId) return cur;
      const saved = afterRecorded(cur, cur.marks, card, key, passed, cur.boss != null);
      const after = code === "recorded" ? saved : { ...saved, marks: saved.marks.map((m) => (m.key === key ? voidMark(m, code) : m)), behind: cur.boss == null };
      return cur.index + 1 >= after.queue.length ? { ...cur, ...after, phase: { kind: "saving" } } : { ...cur, ...after, note, index: cur.index + 1, phase: { kind: "ask" } };
    });
    if (code !== "recorded" && todayKey() === today) refresh();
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
    const marks = [...r.marks, markOf(card, correct, key)];
    const line = lineAfter(r, marks, card, { correct });
    const last = r.index + 1 >= line.queue.length;
    if (correct) void mark({ kind: "correct", id: `rated:${key}`, text: "Got it." });
    else {
      const back = comebackOf(r, r.marks, card.id);
      announce(`Not yet. ${back === "again" ? "It comes back at the end." : back === "later" ? "You can retry it at the end." : "It comes back tomorrow."}`);
    }
    setRun((cur) => (cur && cur.id === r.id ? { ...cur, ...line, before: { key, line: lineIn(r) }, marks, note: null, ...(last ? { phase: { kind: "saving" } } : { index: r.index + 1, phase: { kind: "ask" } }) } : cur));
    if (!last) window.scrollTo(0, 0);
    addSeen(today, [card.id]);
    // As its own schedule says, until the reply brings the day itself.
    const side = backs.byId.get(card.id);
    setReturn(today, card.id, correct ? ((card.retry ? side?.againDay : side?.gotDay) ?? null) : tomorrow);
    // The last card has no next one to undo from: it goes at once.
    rateCard({ key, ideaId: card.id, self }, { hold: !last });
  }

  /** Takes the held rating back: nothing was sent, and its answer shows again. */
  function undoRating() {
    const held = outbox.held;
    if (!held) return;
    undoGrade();
    const marks = runRef.current?.marks ?? [];
    if (marks.find((m) => m.key === held.key)?.retry) leaveToRetry(today, [held.ideaId]);
    else if (!marks.some((m) => m.cardId === held.ideaId && m.key !== held.key)) dropSeen(today, held.ideaId);
    // Asked before, it is still a miss.
    if (marks.some((m) => m.cardId === held.ideaId && (m.key !== held.key || m.retry))) setReturn(today, held.ideaId, tomorrow);
    ratedRef.current = "";
    setRun((cur) => {
      const at = (cur?.marks.length ?? 0) - 1;
      const m = cur?.marks[at];
      if (!cur || !m || m.key !== held.key) return cur;
      return { ...cur, ...(cur.before?.key === m.key ? cur.before.line : {}), before: null, marks: cur.marks.slice(0, at), index: at, note: null, phase: { kind: "back" } };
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
    const at = r.index;
    if (!card) return;
    setOverride({ busy: true, error: null });
    startTransition(async () => {
      const res = await reach(() => overrideReview({ ideaId: card.id, combo: missed.combo.before }), UNREACHABLE);
      // Counted by an earlier try whose reply was lost: right on the record, with no result to show for it.
      if (!res.ok && !("counted" in res && res.counted)) {
        setOverride({ busy: false, error: res.error });
        return;
      }
      const value = res.ok ? res.value : null;
      if (value) recordResult(value.combo.next);
      const { id } = card;
      addSeen(today, [id]);
      setReturn(today, id, value?.nextDueDay ?? null);
      setRun((cur) => {
        if (!cur || cur.id !== r.id) return cur;
        const last = cur.results.length - 1;
        const results = cur.results.flatMap((x, i) => (i === last && x.card.id === id ? (value ? [{ ...x, result: value }] : []) : [x]));
        const marks = cur.marks.map((m, i) => (i === at ? { ...m, correct: true } : m));
        // Counted as right: the line is as it was before the miss. The run may have been left while this was on its way.
        const next: Run = { ...cur, ...(cur.before?.key === marks[at]?.key ? cur.before?.line : {}), marks, results };
        if (cur.phase.kind !== "answered") return next;
        if (value) return { ...next, phase: { ...cur.phase, result: value } };
        return at + 1 >= next.queue.length ? { ...next, phase: { kind: "saving" } } : { ...next, index: at + 1, note: "That answer was already counted as right.", phase: { kind: "ask" } };
      });
      setOverride(null);
    });
  }

  function finish(opts: { retreat?: boolean } = {}) {
    const r = runRef.current;
    if (!r) return;
    leaveRetries(today, r);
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
    if (!opts.retreat) judge(r);
  }

  /** The encounter's verdict. One that got no reply can be asked for again: the server gives each encounter one. */
  function judge(r: Run, again = false) {
    const boss = r.boss;
    if (!boss || judgingRef.current) return;
    judgingRef.current = true;
    const t = encounterTallyOf(r.marks);
    const patch = (p: Partial<Run>) => setRun((cur) => (cur && cur.id === r.id ? { ...cur, ...p } : cur));
    if (again) patch({ verdict: "sending" });
    startTransition(async () => {
      const res = await reach(() => resolveBossEncounter(boss.fieldId, t.correct, t.answered), "The verdict did not arrive. Your answers were saved. Try again before you leave this page.");
      judgingRef.current = false;
      if (!res.ok) {
        const unsent = "unreached" in res;
        if (again && !unsent) verdictRef.current?.focus({ preventScroll: true });
        patch({ bossNote: unsent ? res.error : verdictNoteOf(res.error, again), verdict: unsent ? "unsent" : null });
        return;
      }
      // Its button goes with the verdict, so the verdict takes the focus.
      if (again) verdictRef.current?.focus({ preventScroll: true });
      patch({ bossResolution: res.value.resolution as Settled, bossNote: null, verdict: null });
      // The run is closed: a "boss won" Seal plays at the dock through L3's presenter.
      queueMoments(res.value.celebrations);
    });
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
    // "I was right" is on its way: moving on now would leave this card a miss here, and ask it again.
    if (override?.busy) return;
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
    if (mode !== "hub" || (totalDue === 0 && retries.length === 0)) return;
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

  const answeredHere = (id: string) => seenIds.has(id) || toRetryIds.has(id);
  const nextDue = nextDueOf({ page: upcoming, retries, due: cardsIn(fields, ALL_FIELDS), answered: answeredHere, returns, today });

  // ── Runner ──
  if (mode === "run" && run) {
    const answered = run.marks.length;
    const shownId = run.queue[run.index]?.id ?? "";
    // Missed cards not asked again yet: they can be retried today, and are due tomorrow (their first miss set that).
    const waiting = run.boss ? 0 : leftToRetry(run).length;
    const kept = `${countedLine(answered)}${outbox.stalled ? ` ${waitingLine(outbox.waiting)}` : ""}`;
    return (
      <>
        <ReviewRunner
          queue={run.queue}
          spares={run.spares}
          waiting={run.waiting}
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
                  scope: fixScopeOf(fieldParam, domainParam),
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
          dayIfFirst={run.daysStart ? (run.daysStart.todayDone ? 0 : daysWithToday(run.daysStart).total) : null}
          onAnswer={answer}
          onNext={next}
          onRetry={() => setPhase({ kind: "ask" })}
          onResend={resend}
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
              ? `The encounter is forfeit: no victory, no defeat, no debuff. ${kept}`
              : `${kept} The rest stay due.${
                  waiting > 0 ? ` ${waiting} to retry: you can do ${waiting === 1 ? "it" : "them"} later today, or ${waiting === 1 ? "it comes" : "they come"} back tomorrow.` : ""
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
    const changedIds = new Set(run.marks.filter((m) => !m.void).map((m) => m.cardId));
    const nextCount = run.boss ? 0 : Math.min(SESSION_CARDS, cardsIn(fields, run.scope).filter(isDueStill(stock)).length);
    const dueIds = new Set(run.dueStart.byField.flatMap(([, ids]) => ids));
    const fieldsCleared = run.dueStart.byField
      .filter(([, ids]) => ids.every((id) => answeredIds.has(id)) && ids.some((id) => changedIds.has(id)))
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
            <p className="t-meta ink-1" style={{ marginTop: 4 }} role="status">
              {run.bossNote}
            </p>
            {run.verdict && (
              <Button variant="secondary" onClick={() => judge(run, true)} aria-disabled={run.verdict === "sending" || undefined}>
                {run.verdict === "sending" ? "Sending…" : "Try again"}
              </Button>
            )}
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
        recall={run.recallStart && recallAfter(run.recallStart, sessionFirstTry(run.marks))}
        questBefore={questNow(run.questStart, [])}
        questAfter={questShown(run.questStart, run.results, run.marks)}
        startedAt={run.startedAt}
        endedAt={run.endedAt ?? Date.now()}
        level={run.levelStart}
        days={dayAfterOf(run.results, run.daysStart)}
        remainingDue={remainingDue}
        upcoming={nextDue}
        fieldsCleared={run.boss ? [] : fieldsCleared}
        today={today}
        boss={
          bossNode && (
            <div ref={verdictRef} className="rv-verdict" role="group" aria-label={run.boss?.name} tabIndex={-1}>
              {bossNode}
            </div>
          )
        }
        nextCount={nextCount}
        onNext={() => startNext(run)}
        retryCount={run.boss ? 0 : leftToRetry(run).length}
        onRetry={() => startRetry(run)}
        onBackToReview={backToHub}
      />
    );
  }

  // ── Hub ──
  const hubFields = fields.map((f) => ({ id: f.id, name: f.name, due: f.cards.filter(isDueStill(stock)).length }));
  const hubDue = hubFields.reduce((n, f) => n + f.due, 0);
  const scopeDue = selected === ALL_FIELDS ? hubDue : (hubFields.find((f) => f.name === selected)?.due ?? 0);
  const scopeRetry = retriesOf(stock).filter((c) => selected === ALL_FIELDS || c.fieldName === selected).length;
  /** No card at all, so there is nothing to review and nothing to say about it: only how to begin. */
  const noCards = fields.length === 0 && retries.length === 0 && scheduledCount === 0;
  // Encounters are named once one can be faced, or a boon waits; how far each is from ready is on its Field.
  const calling = bosses.filter((b) => b.availability.status === "ready" || b.pendingBoon);
  const boonBoss = boonFor ? bosses.find((b) => b.fieldId === boonFor) : null;
  return (
    <div className="page cq-main rv-home">
      {outbox.stalled && (
        <p className="rv-alert" role="status">
          {waitingLine(outbox.waiting)}
        </p>
      )}
      <div className="rv-start">
        {noCards ? (
          <FirstCard />
        ) : (
          <SessionSummary
            quest={stock.quest}
            dueCount={scopeDue}
            totalDue={hubDue}
            retryCount={scopeRetry}
            recall={stock.recall}
            fields={hubFields}
            selected={selected}
            onSelect={setSelected}
            onStart={start}
            // Those just answered are scheduled now: they still count as cards you have.
            scheduledCount={scheduledCount + cardsIn(fields, ALL_FIELDS).filter((c) => seenIds.has(c.id) && !toRetryIds.has(c.id)).length}
            upcoming={nextDue}
          />
        )}
        {hubDue > 0 && (
          <p className="rv-pays">
            Each card you remember adds up to {CARD_XP.keptLong} XP, and waits longer before it comes back.
          </p>
        )}
      </div>
      <div className="rv-hub">
        <div className="rv-col">
          {lead}
          {focus && <RoadmapFocus focus={focus} onReview={reviewTopic} />}
          <RecentIdeas ideas={recent} />
        </div>
        <div className="rv-col">
          <BossPanel bosses={calling} onChallenge={challenge} onChooseBoon={setBoonFor} pendingFieldId={pendingBoss} error={bossError} />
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
