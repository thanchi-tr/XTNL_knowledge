"use client";

/**
 * The result panel (redesign › Study › Review › Result panel).
 *
 * Correct: the true fact (review-facts.ts, never a random affirmation), the
 * stored answer and its why, what the nightly job had taken and this gave
 * back, then what it paid as one line that opens: its formula in mono
 * ("2.36 base × 1.15 combo × 1.20 yield = 3.26"), the combo, and the domain
 * meter growing from its old value to its new one. Any Seal is inline
 * (L3's <SealCard inline announce/>: no button of its own; it marks
 * the moment seen when it mounts, so it never replays as a docked Seal on
 * the next load or the other device, and — because a Seal merged into the
 * run skips the queue's presenter — it plays its own sound, haptic and
 * sentence once per id), and Next card with a 1.8 s countdown
 * hairline when auto-advance is on (never in Still; the pointer entering
 * the panel cancels it). A hold is a ceiling, never a toll.
 *
 * Miss: "Not yet", when it comes back ("The answer is below — it comes back
 * at the end of this session", review-model missLineOf), You chose / The
 * answer / why, what the day's lapse changed (what the next miss would cost,
 * or a lost level) or that a retry changed nothing, the combo line — and it
 * waits. Never "wrong" or "fail". A right retry reads "Relearned — back
 * tomorrow" (review-facts trueFactOf).
 *
 * Portalled to <body>: a fixed layer never renders inside <main>.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { SealCard } from "@/components/celebrate/SealCard";
import { Amount } from "@/components/ui/Amount";
import { Button } from "@/components/ui/Button";
import { Medallion } from "@/components/ui/Crest";
import { CurrencyGlyph, Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { useMotionPref } from "@/components/ui/MotionPrefs";
import { cx } from "@/components/ui/cx";
import { formatAmount, formatNumber } from "@/components/ui/format";
import type { SubmitReviewResult } from "@/app/actions/review";
import { HELD_BY_IDEAS } from "@/lib/xp";
import { medallionMaterial } from "@/lib/materials";
import { play } from "@/lib/motion";
import { backWhyOf } from "./card-back";
import { comboView, formulaOf, overrideLineOf, sealsOf, type RunCard } from "./review-model";

export const AUTO_ADVANCE_MS = 1800;
/** The formats a miss can be counted as right on by hand (srs.ts OVERRIDE_TYPES: the typed answers, whose checker matches words or form). */
const OVERRIDABLE: ReadonlySet<string> = new Set(["SHORT", "LIST", "CLOZE", "FORMULA", "NUMERIC"]);

interface Props {
  open: boolean;
  card: RunCard | null;
  result: SubmitReviewResult | null;
  /** What the player answered, readable. */
  answer: string;
  /** Prefs and motion allow a correct answer to move on by itself (celebration-types autoAdvances). */
  autoAdvance: boolean;
  isLast: boolean;
  /** On a miss: when the card comes back (review-model missLineOf). */
  missLine?: string | null;
  onNext: () => void;
  /**
   * "I was right": the reviewer overrides the checker on a typed answer it marked wrong (OVERRIDABLE; overrideReview).
   * Absent: not offered. `overriding` while it is on its way; `overrideError` when it was refused.
   */
  onOverride?: () => void;
  overriding?: boolean;
  overrideError?: string | null;
}

const noSubscribe = () => () => undefined;

export function ResultPanel({ open, card: cardNow, result: resultNow, answer: answerNow, autoAdvance, isLast, missLine: missLineNow = null, onNext, onOverride, overriding = false, overrideError = null }: Props) {
  // The portal exists only in the browser; false on the server and during hydration, so the two agree.
  const isClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  // While the panel slides away, it keeps showing the result it slid in with.
  const [kept, setKept] = useState<{ card: RunCard; result: SubmitReviewResult; answer: string; missLine: string | null } | null>(null);
  if (resultNow && cardNow && (kept?.result !== resultNow || kept?.missLine !== missLineNow)) setKept({ card: cardNow, result: resultNow, answer: answerNow, missLine: missLineNow });
  const shown = resultNow && cardNow ? { card: cardNow, result: resultNow, answer: answerNow, missLine: missLineNow } : kept;
  const card = shown?.card ?? null;
  const result = shown?.result ?? null;
  const answer = shown?.answer ?? "";
  const missLine = shown?.missLine ?? null;
  const { motion } = useMotionPref();
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const hairRef = useRef<HTMLElement | null>(null);
  // The pointer entering the panel cancels this result's countdown (a hold is a ceiling, never a toll).
  const [pausedFor, setPausedFor] = useState<SubmitReviewResult | null>(null);
  const advanced = result?.outcome.outcome === "advanced" ? result.outcome : null;
  const seals = sealsOf(result);
  // A miss always waits; so does a Seal or a mastery, which are read, not glanced at.
  const holds = !result?.correct || seals.length > 0 || advanced?.mastered === true;
  const runAuto = open && autoAdvance && !holds && pausedFor !== result;

  // Focus the one action once the panel is up (after the 220 ms arm), without scrolling.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => nextRef.current?.focus({ preventScroll: true }), 230);
    return () => window.clearTimeout(t);
  }, [open, result]);

  // The countdown: a hairline and a timer. Cancelled by the pointer entering the panel.
  useEffect(() => {
    if (!runAuto) return;
    void play(hairRef.current, [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: AUTO_ADVANCE_MS, easing: "linear" });
    const t = window.setTimeout(onNext, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(t);
    // onNext is re-created by the parent each render; the timer belongs to this result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runAuto, result]);

  if (!isClient) return null;

  const why = result ? backWhyOf(result.explanation, [result.expected]) : null;
  const given = advanced?.restored ?? 0;
  const combo = result ? comboView(result.combo.next, result.combo.cap, "answered") : null;
  const nextLabel = isLast ? "See the recap" : result?.correct ? "Next card" : "Continue";

  return createPortal(
    <div
      className={cx("rv-panel", open && "show")}
      role="region"
      aria-label="Result"
      aria-hidden={open ? undefined : true}
      inert={!open}
      onPointerEnter={() => {
        if (runAuto) setPausedFor(result);
      }}
    >
      {result && card && (
        <div className="rv-panel-in" data-review-session="">
          {result.correct ? (
            <>
              <div className="rv-head">
                <span className="rv-badge kept" aria-hidden="true">
                  <Icon name="check" />
                </span>
                <div className="t">
                  <h3>{result.trueFact.headline}</h3>
                  {result.trueFact.detail && <p>{result.trueFact.detail}</p>}
                </div>
              </div>
              <div className="rv-right">
                <span>The answer</span>
                <b>{result.expected}</b>
                {why && <p>{why}</p>}
              </div>
              {given > 0 && (
                <p className="rv-judged">
                  {given} level{given === 1 ? "" : "s"} and {formatNumber(advanced?.pointsRefunded ?? 0)} points given back: you still knew it.
                </p>
              )}
              {result.judged && (
                <p className="t-meta ink-1 rv-judged">
                  Accepted on meaning{result.judged.reason ? `: ${result.judged.reason}` : "."}
                </p>
              )}
              {advanced && (
                <>
                  <details className="rv-pay">
                    <summary>
                      <CurrencyGlyph kind="pts" />
                      <b>{formatAmount(advanced.pointsAwarded)}</b>
                      <span>review pts</span>
                      <Icon name="chev" size={16} />
                    </summary>
                    {/* Why the level rose or held (srs.ts ReviewRise): "Level up: L9", "1 of 2 clean recalls for L9", "Level held: …". */}
                    <p className={cx("t-meta rv-judged", advanced.rise.kind === "up" ? "ink-0" : "ink-1")} data-rise={advanced.rise.kind}>
                      {advanced.rise.line}
                    </p>
                    <div className="rv-formula t-mono">{formulaOf(advanced.payout)}</div>
                    {combo && (
                      <p className="t-meta rv-judged">
                        Combo {combo.count} · {combo.text} {combo.when}
                      </p>
                    )}
                    {advanced.masteryMinted > 0 && <Amount kind="mp" value={advanced.masteryMinted} label="MP" className="ink-1" />}
                    <DomainMeter outcome={advanced} />
                  </details>
                  {seals.map((ev) => (
                    <div key={ev.id} className="rv-seal">
                      <SealCard ev={ev} inline announce />
                    </div>
                  ))}
                  <LevelFacts outcome={advanced} covered={seals.map((s) => s.dedupeKey ?? "")} />
                </>
              )}
            </>
          ) : (
            <>
              <div className="rv-head">
                <span className="rv-badge miss" aria-hidden="true">
                  <Icon name="undo" />
                </span>
                <div className="t">
                  <h3>{result.trueFact.headline}</h3>
                  {/* When it comes back: the end of this session, or tomorrow (review-model missLineOf). */}
                  <p data-miss-line="">{missLine ?? "The answer is below — back tomorrow."}</p>
                </div>
              </div>
              <div className="rv-why">
                <div className="row2">
                  <span>{card.questionType === "MULTI" ? "You chose" : "You answered"}</span>
                  <b>{answer || "—"}</b>
                </div>
                <div className="row2">
                  <span>The answer</span>
                  <b>{result.expected}</b>
                </div>
                {result.judged?.reason && (
                  <p className="t-meta ink-1 rv-judged" style={{ marginTop: 6 }}>
                    Checked on meaning: {result.judged.reason}
                  </p>
                )}
                {why && <p style={{ marginTop: 6 }}>{why}</p>}
              </div>
              {/* The server's side: what the day's lapse changed, or that a retry changed nothing (review-facts.ts). */}
              {result.trueFact.detail && (
                <p className="t-meta ink-1" style={{ marginTop: 10 }} data-miss-fact="">
                  {result.trueFact.detail}.
                </p>
              )}
              <p className="t-meta" style={{ marginTop: 6 }}>
                {result.combo.next === 0
                  ? "The combo resets to 0."
                  : `The combo drops to ${result.combo.next}.`}
              </p>
              {/* The checker matches words, or form and value; a right answer it read wrong is the reviewer's call to make. */}
              {onOverride && OVERRIDABLE.has(card.questionType) && (
                <div className="rv-override">
                  <p className="t-meta">{overrideLineOf(card.questionType)}</p>
                  <Button variant="secondary" size="lg" block onClick={onOverride} aria-disabled={overriding || undefined}>
                    {overriding ? "Counting it…" : "I was right: count it"}
                  </Button>
                  {overrideError && (
                    <p className="t-meta ink-1" role="alert">
                      {overrideError}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          <div className="rv-acts">
            <div className="rv-hair" hidden={!runAuto || motion !== "full"} aria-hidden="true">
              <i ref={hairRef} />
            </div>
            {runAuto && motion !== "full" && (
              // Calm strips the hairline's motion, so the countdown is said in words instead.
              <p className="t-meta" style={{ marginBottom: 8 }}>
                Moving on in {AUTO_ADVANCE_MS / 1000} seconds. Tap or point here to stay.
              </p>
            )}
            <Button ref={nextRef} variant="primary" size="lg" block kbd="Enter" onClick={onNext} disabled={overriding}>
              {nextLabel}
            </Button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}

type Advanced = Extract<SubmitReviewResult["outcome"], { outcome: "advanced" }>;

/** The domain meter: ink base at the old value, the pts gain growing old → new over 700 ms. */
function DomainMeter({ outcome }: { outcome: Advanced }) {
  const { before, after } = outcome.domain.progress;
  const crossed = after.level > before.level;
  const from = crossed ? 0 : before.progress;
  const intoBefore = crossed ? 0 : before.pointsIntoLevel;
  const capped = after.level > outcome.domain.level.after;
  return (
    <div className="rv-meter">
      <div className="ml">
        <span>
          {outcome.domain.name} · level {outcome.domain.level.after}
        </span>
        <span className="num">
          {formatNumber(intoBefore)} → {formatNumber(after.pointsIntoLevel)} / {formatNumber(after.pointsForNextLevel, 0)}
        </span>
      </div>
      <Meter
        value={from}
        gain={{ value: after.progress, from, kind: "pts" }}
        label={`${outcome.domain.name}: points toward points level ${after.level + 1}`}
        valueText={`${Math.round(after.progress * 100)}% toward points level ${after.level + 1}`}
      />
      {capped && (
        <p className="t-meta" style={{ marginTop: 6 }}>
          {(outcome.domain.retention ?? 1) < 0.995
            ? `Points reach level ${after.level}; fading ideas hold it at ${outcome.domain.level.after} until they are reviewed.`
            : `Points reach level ${after.level}; it stays at ${outcome.domain.level.after} until at least ${HELD_BY_IDEAS} of its ideas are deep enough.`}
        </p>
      )}
    </div>
  );
}

/** Level-ups the server reported that no Seal covers (L3's detectors own the Seal; this is the plain fact). */
function LevelFacts({ outcome, covered }: { outcome: Advanced; covered: string[] }) {
  const rows: { key: string; title: string; sub: string; level: number }[] = [];
  const d = outcome.domain;
  if (d.level.after > d.level.before && !covered.some((k) => k.startsWith(`domain:${d.id}:`))) {
    rows.push({ key: "d", title: `${d.name} reached level ${d.level.after}`, sub: `Topic · was level ${d.level.before}`, level: d.level.after });
  }
  const f = outcome.field;
  if (f.level.after > f.level.before && !covered.some((k) => k.startsWith(`field:${f.id}:`))) {
    rows.push({ key: "f", title: `${f.name} field reached level ${f.level.after}`, sub: `Field · was level ${f.level.before}`, level: f.level.after });
  }
  if (rows.length === 0) return null;
  return (
    <>
      {rows.map((r) => (
        <div key={r.key} className="rv-levelup">
          <Medallion material={medallionMaterial(r.level)} numeral={r.level} size={40} />
          <div style={{ minWidth: 0 }}>
            <b style={{ display: "block", fontWeight: 600 }}>{r.title}</b>
            <span className="t-meta">{r.sub}</span>
          </div>
        </div>
      ))}
    </>
  );
}
