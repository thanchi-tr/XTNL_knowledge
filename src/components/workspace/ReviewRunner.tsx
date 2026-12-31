"use client";

/**
 * The focus runner: no shell, one question at a time, almost nothing else.
 *
 *   top      leave · one slim bar · "4 of 15" ("Retry 1 of 2" while a missed card is asked again). An encounter adds
 *            its own line under it: "need 7 of 9 · 3 so far", a bar that drops only on a correct answer.
 *   card     RecallCard (the default: see the answer, then rate it) or SessionCard (a multiple choice, a typed answer,
 *            every card of an encounter), whose result is ResultPanel (portalled).
 *   low      Undo for the last rating while it is held; how many ratings still wait to save.
 *
 * No combo, quest or points while a card is asked: what an answer paid is in its result and in the recap.
 *
 * Controlled: the parent (WorkspaceView, or the /dev/style fixtures) owns the
 * run and calls the server. This component owns the keyboard, the Escape
 * layer, the focus and the sounds (src/lib/celebrate.ts):
 *   correct   T0 mark (a pluck and its sentence).
 *   miss      "Not yet": the answer is shown, and when the card comes back (review-model missLineOf).
 *   first deed of the day   T1 chime "Today kept" (the Day ledger's own beat lives on Today).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReviewAnswer } from "@/lib/verification";
import type { DayKey } from "@/lib/life-day";
import type { FixScope } from "@/lib/fix-card";
import { isTypingTarget } from "@/lib/capture-parse";
import { normalizeKey, shortcutOf } from "@/lib/shortcuts";
import { announce, chime, mark } from "@/lib/celebrate";
import { pushEscapeLayer } from "@/components/capture/layers";
import { FocusMode } from "@/components/shell/FocusMode";
import { Button, IconButton } from "@/components/ui/Button";
import { Meter } from "@/components/ui/Meter";
import { formatAmount } from "@/components/ui/format";
import type { CardBack, SubmitReviewResult } from "@/app/actions/review";
import { waitingLine, type SelfGrade } from "./grade-outbox";
import { RATE_SEEN_KEY, setFlag, useFlag } from "./review-prefs";
import { RecallCard } from "./RecallCard";
import { ResultPanel } from "./ResultPanel";
import { SessionCard, multiOptionsOf, type CardPhase } from "./SessionCard";
import { bossView, comebackOf, encounterTallyOf, missLineOf, optionsShown, progressOf, wentTo, type CardResult, type Mark, type RunLine } from "./review-model";

export type RunPhase =
  | { kind: "ask" }
  /** The answer is showing (or on its way), to be rated. */
  | { kind: "back" }
  | { kind: "pending"; answer: string; picked: string | null }
  | { kind: "answered"; result: SubmitReviewResult; answer: string; picked: string | null }
  | { kind: "error"; message: string }
  /** Every card is answered; the last ratings are being saved before the recap. */
  | { kind: "saving" };

export interface BossRun {
  fieldId: string;
  name: string;
  need: number;
  total: number;
}

/** Everything reveal-and-rate needs. Null in an encounter, which is always checked. */
export interface RecallWiring {
  /** The one Field or topic this run asks: "Fix this card" comes back to it. */
  scope?: FixScope | null;
  backs: ReadonlyMap<string, CardBack>;
  /** The answer sides couldn't be read. */
  failed: boolean;
  onReload: () => void;
  /** This device types its answers instead. */
  typed: boolean;
  onTyped: (on: boolean) => void;
  onShow: () => void;
  onRate: (self: SelfGrade) => void;
  /** The last rating, while Undo can still drop it. */
  undo: SelfGrade | null;
  onUndo: () => void;
  /** Ratings that found no server and wait to be sent again (0: none). */
  waiting: number;
}

interface Props extends RunLine {
  index: number;
  /** One per position asked, at once; `results` holds the server's replies. */
  marks: readonly Mark[];
  results: readonly CardResult[];
  phase: RunPhase;
  today: DayKey;
  /** A line about the card before this one ("That answer was already saved."). */
  note?: string | null;
  boss: BossRun | null;
  recall: RecallWiring | null;
  /** Prefs and motion allow a correct answer to move on by itself. */
  autoAdvance: boolean;
  /** The day's number if this session is its first deed, for "Day 12"; 0 when the day already had one (a run); null when the days weren't read. */
  dayIfFirst: number | null;
  onAnswer: (answer: ReviewAnswer, display: string, picked: string | null) => void;
  onNext: () => void;
  /** Back to the card as it is asked. */
  onRetry: () => void;
  /** "Try again" after no reply: sends the same answer again. Without it the button goes back to the card. */
  onResend?: () => void;
  onRequestExit: () => void;
  /** "I was right": count the missed answer on this card as right (overrideReview); its state, while it is on its way. */
  onOverride?: () => void;
  override?: { busy: boolean; error: string | null } | null;
}

/**
 * A key or tap that belongs to something else: a field being typed in, the
 * capture sheet, or the shared toast and Seal docks (a capture Undo, a removal
 * Undo, a T1 toast) — acting on one of those must never skip a result.
 */
function belongsElsewhere(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return isTypingTarget(target) || target.closest("[data-capture-ui], .dock") !== null;
}

/** After an answer or a reveal, the same tap or key can't also act on what it uncovered. */
const ARM_MS = 220;

export function ReviewRunner({
  queue,
  spares,
  waiting,
  index,
  marks,
  results,
  phase,
  today,
  note = null,
  boss,
  recall,
  autoAdvance,
  dayIfFirst,
  onAnswer,
  onNext,
  onRetry,
  onResend,
  onRequestExit,
  onOverride,
  override = null,
}: Props) {
  const card = queue[Math.min(index, queue.length - 1)] ?? null;
  const topRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const againRef = useRef<HTMLButtonElement | null>(null);
  const rateSeen = useFlag(RATE_SEEN_KEY, true);

  const result = phase.kind === "answered" ? phase.result : null;
  const line = { queue, spares, waiting };
  // A miss: the parent has already put the card where it goes (review-model lineAfter).
  const went = result && !result.correct && card ? wentTo(line, index, card.id) : null;
  const missLine = went ? missLineOf({ back: went, boss: boss != null }) : null;
  // Enter moves on only once armed (220 ms after the result), so the key that answered cannot also skip it.
  const [armedFor, setArmedFor] = useState<SubmitReviewResult | null>(null);
  const armed = result != null && armedFor === result;

  // Reveal and rate: the default for every format but a multiple choice, and one tap away from a typed form.
  const rated = recall != null && card != null && card.questionType !== "MULTI" && (phase.kind === "back" || (!recall.typed && phase.kind === "ask"));
  const back = rated && card ? (recall.backs.get(card.id) ?? null) : null;
  const showing = phase.kind === "back";
  const open = rated && showing && back !== null;
  const drawnAt = useRef(0);
  useEffect(() => {
    drawnAt.current = performance.now();
  }, [open, index, card?.id]);
  /** False for a moment after the card or its answer appears: the second half of a double tap acts on nothing. */
  const settled = () => performance.now() - drawnAt.current >= ARM_MS;
  function show() {
    if (rated && !showing && settled()) recall?.onShow();
  }
  function rate(self: SelfGrade) {
    if (!open || !recall || !settled()) return;
    setFlag(RATE_SEEN_KEY, true);
    recall.onRate(self);
  }

  // Escape asks before leaving (the Sheet's own layer sits above this one while it is open).
  const exitRef = useRef(onRequestExit);
  useEffect(() => {
    exitRef.current = onRequestExit;
  }, [onRequestExit]);
  useEffect(() => pushEscapeLayer(() => exitRef.current()), []);

  // A checked answer lands: arm the Next key after 220 ms, and say it once per result.
  useEffect(() => {
    if (!result || !card) return;
    const armT = window.setTimeout(() => setArmedFor(result), ARM_MS);
    if (result.outcome.outcome === "advanced") {
      void mark({
        kind: "correct",
        id: `correct:${card.id}:${results.length}`,
        text: `${result.trueFact.headline}. ${formatAmount(result.outcome.pointsAwarded)} review points, ${card.domainName}.`,
      });
    } else {
      announce(`Not yet. The answer is ${result.expected}. ${went === "again" ? "It comes back at the end of this session" : went === "later" ? "You can retry it at the end" : "It comes back tomorrow"}. ${result.trueFact.detail}.`);
    }
    return () => window.clearTimeout(armT);
    // Once per result: everything else is read from the result itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  // The day's first deed, once, whichever way it was answered (chime plays an id once per tab).
  // Its number is the one Now and Today print; the detector's T1 counts days in a row, and is not chimed at all.
  useEffect(() => {
    const first = results.find((r) => r.result.streakSecured);
    // The answer knows of cards and tasks alone: a run this morning was the first thing, and the day is said already.
    if (!first || dayIfFirst === 0) return;
    const day = dayIfFirst ? `Day ${dayIfFirst}` : "Today counts";
    chime({
      kind: "day-kept",
      id: `day-kept:${today}`,
      text: day,
      say: dayIfFirst ? `${day}. This review was the first thing you did today.` : `${day}.`,
      burstEl: topRef.current,
    });
  }, [results, dayIfFirst, today]);

  // A new card takes focus on its question (no ring: tabIndex -1), so the keyboard and a screen reader land on it;
  // typed formats focus their own input, bar an order, which has none. Changing between the two ways counts as new.
  const typing = card != null && card.questionType !== "MULTI" && !rated;
  useEffect(() => {
    const at = cardRef.current;
    if (phase.kind !== "ask" || (typing && at?.contains(document.activeElement))) return;
    at?.querySelector<HTMLElement>(".rv-q")?.focus({ preventScroll: true });
    // Per card, not per phase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, card?.id, typing]);

  // No reply: the message sits under the card, so its button takes the focus, and the page scrolls to it.
  useEffect(() => {
    if (phase.kind === "error") againRef.current?.focus();
  }, [phase]);

  // Keys (src/lib/shortcuts.ts 'review-answer', 'review-next'): 1–9 answer a multiple choice, and 1 / 2 rate a
  // showing answer; Enter or → shows the answer, or moves on once armed. Never Space: it is the browsers' page-down.
  const options = useMemo(() => (card ? optionsShown(multiOptionsOf(card), card.id, today) : []), [card, today]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (belongsElsewhere(e.target)) return;
      if (document.querySelector(".sheet.show, [data-capture-sheet]")) return;
      const n = Number(e.key);
      if ((phase.kind === "ask" || phase.kind === "error") && card?.questionType === "MULTI") {
        if (Number.isInteger(n) && n >= 1 && n <= Math.min(9, options.length)) {
          e.preventDefault();
          const opt = options[n - 1];
          onAnswer(opt, opt, opt);
        }
        return;
      }
      if (open && (n === 1 || n === 2)) {
        e.preventDefault();
        rate(n === 1 ? "not-yet" : "got");
        return;
      }
      const key = normalizeKey(e);
      const isNext = key !== null && shortcutOf("review-next").keys.includes(key);
      // A focused button or link already turns Enter into its own click.
      if (!isNext || (key === "Enter" && (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement))) return;
      if (rated && !showing) {
        e.preventDefault();
        show();
      } else if (phase.kind === "answered" && armed) {
        e.preventDefault();
        onNext();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!card) return null;

  const cardPhase: CardPhase = phase.kind === "answered" ? "answered" : phase.kind === "pending" ? "pending" : "ask";
  const picked = phase.kind === "answered" || phase.kind === "pending" ? phase.picked : null;
  const bv = boss ? bossView(encounterTallyOf(marks).correct, boss.need, boss.total) : null;
  // "Card 7 of 12 · 2 to retry", or "Retry 1 of 2" while a missed card is asked again.
  const progress = progressOf(queue, index);
  const count = progress.retrying ? progress.label : progress.label.replace(/^Card | · .*$/g, "");

  return (
    <>
      <div className="rv-run" data-review-session="">
        <FocusMode />
        {/* The top bar (and its h1) steps aside in focus mode; the runner names itself. */}
        <h1 className="sr-only">{boss ? `Encounter: ${boss.name}` : "Review session"}</h1>
        <div className="rv-top" ref={topRef}>
          <IconButton icon="x" label={boss ? "Retreat from the encounter" : "Leave the session"} onClick={onRequestExit} />
          <div className="rv-bar" role="progressbar" aria-label="Review progress" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={index + 1} aria-valuetext={progress.label}>
            <i style={{ transform: `scaleX(${(index + 1) / queue.length})` }} />
          </div>
          <span className="rv-count" aria-hidden="true" data-retrying={progress.retrying ? "" : undefined}>
            {count}
          </span>
        </div>

        {boss && bv && (
          <div className="rv-bossbar">
            <div className="row">
              <b>{boss.name}</b>
              <span className="ink-2 num">{bv.text}</span>
            </div>
            <Meter thin value={bv.remaining} label={`${boss.name}: ${bv.text}`} className="rv-boss-meter" />
          </div>
        )}

        {recall && recall.waiting > 0 && (
          <p className="rv-alert" role="status">
            {waitingLine(recall.waiting)}
          </p>
        )}
        {note && phase.kind === "ask" && (
          <p className="rv-note" role="status">
            {note}
          </p>
        )}

        {/* After no reply, a changed answer is a new one: the message and its Try again (the old answer) step aside for Check. */}
        <div
          ref={cardRef}
          className="rv-stage"
          onInput={() => {
            if (phase.kind === "error") onRetry();
          }}
          onClick={(e) => {
            if (phase.kind === "error" && e.target instanceof Element && e.target.closest(".rv-form button[type=button]:not(.rv-show)")) onRetry();
          }}
        >
          {phase.kind === "saving" ? (
            <p className="rv-saving" role="status">
              Saving your last answers…
            </p>
          ) : rated && recall ? (
            <RecallCard
              key={`${card.id}:${index}`}
              card={card}
              scope={recall.scope ?? null}
              today={today}
              back={back}
              backFailed={recall.failed}
              showing={showing}
              again={card.retry === true}
              comeback={comebackOf(line, marks, card.id)}
              firstTime={!rateSeen}
              onShow={show}
              onRate={rate}
              onReload={recall.onReload}
              onType={() => {
                if (!settled()) return;
                recall.onTyped(true);
                if (showing) onRetry();
              }}
            />
          ) : (
            <>
              <SessionCard
                key={`${card.id}:${index}`}
                card={card}
                today={today}
                phase={cardPhase}
                expected={result?.expected ?? null}
                picked={picked}
                onAnswer={(a, display) => onAnswer(a, display, card.questionType === "MULTI" && typeof a === "string" ? a : null)}
                onShowAnswer={recall && card.questionType !== "MULTI" ? recall.onShow : undefined}
              />
              {recall && typing && phase.kind === "ask" && (
                <button type="button" className="rv-link" onClick={() => recall.onTyped(false)}>
                  Show and rate instead
                </button>
              )}
            </>
          )}
          {recall?.undo && phase.kind !== "saving" && (
            <div className="rv-undo" data-at={rated ? "low" : "top"} role="status">
              <span>{recall.undo === "got" ? "Got it" : "Not yet"}</span>
              <button type="button" onClick={recall.onUndo}>
                Undo
              </button>
            </div>
          )}
        </div>

        {phase.kind === "error" && (
          <div className="rv-alert" role="alert">
            <span>{phase.message}</span>
            <Button ref={againRef} variant="secondary" onClick={onResend ?? onRetry}>
              Try again
            </Button>
          </div>
        )}
      </div>

      <ResultPanel
        open={phase.kind === "answered"}
        card={card}
        result={result}
        answer={phase.kind === "answered" ? phase.answer : ""}
        autoAdvance={autoAdvance}
        isLast={index + 1 >= queue.length}
        missLine={missLine}
        onNext={onNext}
        onOverride={onOverride}
        overriding={override?.busy ?? false}
        overrideError={override?.error ?? null}
      />
    </>
  );
}
