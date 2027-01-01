"use client";

/**
 * The recap: "12 cards. 10 right.", the XP they gave with the level moving, "Day 12" and the week when this was the
 * day's first deed, the day's score, then "Next 15", "Retry 2 now" and Back to Today; everything else is quiet below.
 * How each idea's level moved and the points receipt ("Details") open on a tap.
 *
 * The quest ring closes to CLEARED here (the T1 "quest cleared" fires here,
 * not on the next Today visit); What moved (the run's merged Seals, levels, MP minted). The
 * merged Seals are marked seen when the recap mounts (ackShown), so none of
 * them replays as a docked Seal on the next load or on the other device;
 * True facts from this session's results; Relearned (each card missed, then
 * right when it came back: level held, back soon) and Back tomorrow (each card
 * still not right at the end), linking to its idea. The headline counts cards recalled the first
 * time, and says how many were relearned — never how many "failed".
 *
 * Its sections reveal with a 70 ms stagger — the only stagger in the app,
 * and it is a result, not an arrival. Everything rests on its final state,
 * so Calm and Still show the same words at once. No framer-motion.
 */
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ackShown } from "@/components/celebrate/stage";
import { medalFace } from "@/components/celebrate/SealCard";
import { DayLine, WeekDots } from "@/components/reward/WeekDots";
import { LevelBar } from "@/components/reward/LevelBar";
import { paidXp } from "@/components/reward/reward-words";
import "@/components/reward/reward.css";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { CARD_DAY_MAX, CARD_XP } from "@/lib/level";
import type { DaysView } from "@/lib/reward-types";
import { chime } from "@/lib/celebrate";
import { LIFE_TZ, type DayKey } from "@/lib/life-day";
import { medallionMaterial } from "@/lib/materials";
import { play } from "@/lib/motion";
import { sessionFactsOf } from "@/lib/review-facts";
import { recallTodayLine, type RecallScore } from "@/lib/recall-score";
import { FocusMode } from "@/components/shell/FocusMode";
import { Amount } from "@/components/ui/Amount";
import { Button, IconButton } from "@/components/ui/Button";
import { Medallion } from "@/components/ui/Crest";
import { CurrencyGlyph, Icon } from "@/components/ui/Icon";
import { PromiseRing } from "@/components/ui/PromiseRing";
import { SectionHeader } from "@/components/ui/Tabs";
import { cx } from "@/components/ui/cx";
import { formatAmount, formatMultiplier } from "@/components/ui/format";
import {
  backTomorrowOf,
  clearedHere,
  headlineOf,
  ideaMovesOf,
  levelRowsOf,
  movesLineOf,
  receiptOf,
  levelsRestoredOf,
  recapLineOf,
  relearnedOf,
  sessionCardFacts,
  sessionPayOf,
  sessionTallyOf,
  unshownOf,
  voidLineOf,
  type CardResult,
  type LevelBefore,
  type Mark,
  type QuestView,
} from "./review-model";
import { waitingLine } from "./grade-outbox";
import { RecallLine } from "./RecallLine";

interface Props {
  results: readonly CardResult[];
  /** One per answer given; a rating still being saved has no result yet. */
  marks: readonly Mark[];
  /** Ratings still being saved. */
  waiting: number;
  /** T2s merged into the run (celebrate.ts closeRun). */
  merged: readonly CelebrationEvent[];
  /** The day's score with this session in it; null when it couldn't be read. */
  recall: RecallScore | null;
  questBefore: QuestView;
  questAfter: QuestView;
  startedAt: number;
  endedAt: number;
  /** The level before this session, for what it added; null when it couldn't be read. */
  level: LevelBefore | null;
  /** The days, when this session was the day's first deed: "Day 12" and the week's dots. */
  days: DaysView | null;
  /** Still due today after this session, in every field. */
  remainingDue: number;
  /** The soonest cards after today, this session's among them (review-model nextDueOf); null: nothing, or not known yet. */
  upcoming: { label: string; count: number } | null;
  /** Fields this session left with nothing due today. */
  fieldsCleared: string[];
  today: DayKey;
  /** The boss's verdict, when this was an encounter. */
  boss?: ReactNode;
  /** Cards the next session would ask, from what this page holds (0: none, or an encounter). */
  nextCount: number;
  onNext: () => void;
  /** Missed cards that can be retried now, by choice (0 in an encounter). */
  retryCount: number;
  onRetry: () => void;
  onBackToReview: () => void;
}

/** Points with a true minus and no plus. */
const points = (n: number) => formatAmount(n, { sign: "none" });

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: LIFE_TZ });
}

export function SessionComplete({
  results,
  marks,
  waiting,
  merged,
  recall,
  questBefore,
  questAfter,
  startedAt,
  endedAt,
  level,
  days,
  remainingDue,
  upcoming,
  fieldsCleared,
  today,
  boss,
  nextCount,
  onNext,
  retryCount,
  onRetry,
  onBackToReview,
}: Props) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const questRef = useRef<HTMLElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const tally = sessionTallyOf(results, marks);
  const receipt = receiptOf(results);
  const facts = sessionFactsOf(sessionCardFacts(results));
  const back = backTomorrowOf(results);
  const relearned = relearnedOf(results);
  const recapLine = recapLineOf(tally);
  const voidLine = voidLineOf(marks);
  const unshown = unshownOf(marks, results, waiting);
  const levels = levelRowsOf(results, merged);
  const restored = levelsRestoredOf(results);
  const moves = ideaMovesOf(results, today);
  const movesLine = movesLineOf(moves);
  const clearedNow = clearedHere(questBefore, questAfter, results, marks);
  const pay = sessionPayOf(results, level);
  const minutes = Math.max(1, Math.round((endedAt - startedAt) / 60_000));

  // The reveal (Full: 70 ms stagger; Calm: opacity only; Still: nothing) and the one T1.
  useEffect(() => {
    // The run's merged Seals have now been seen (the in-panel ones acked themselves; this covers the rest).
    ackShown(merged);
    // The last card's button is gone: the result takes the focus, and a screen reader reads it.
    headRef.current?.focus({ preventScroll: true });
    const root = rootRef.current;
    root?.querySelectorAll(":scope > [data-reveal]").forEach((el, i) => {
      void play(el, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 360, delay: i * 70 });
    });
    if (clearedNow) {
      chime({
        kind: "quest-cleared",
        id: `quest:${today}`,
        text: "Quest cleared",
        say: `Quest cleared: ${questAfter.done} of ${questAfter.target} today.`,
        sweepEl: questRef.current,
        burstEl: ringRef.current,
        ringEl: ringRef.current,
      });
    } else if (fieldsCleared.length > 0) {
      chime({
        kind: "field-cleared",
        id: `field-cleared:${today}:${fieldsCleared.join(",")}`,
        text: `${fieldsCleared[0]} cleared for today`,
      });
    }
    // Once, when the recap first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The day's only session says its count once, as the day's.
  const wholeDay = recall && tally.cards > 0 && recall.today.cards === tally.cards && recall.today.right === tally.firstTry ? recallTodayLine(recall) : null;
  const headline = headlineOf(tally);
  const dueLine = remainingDue > 0 ? ` ${remainingDue} more can wait.` : upcoming ? ` Next: ${upcoming.count} ${upcoming.label}.` : " Nothing else is due today.";
  const yieldColumn = receipt.yieldAll == null && receipt.rows.some((r) => r.yield != null);
  const bonuses = receipt.rows.filter((r) => r.masteryBonus > 0);
  const share = receipt.rows.find((r) => r.share < 1)?.share;

  return (
    <div className="rv-recap" ref={rootRef} data-review-session="">
      <FocusMode />
      <div className="rv-recap-top">
        <IconButton icon="x" label="Back to Review" onClick={onBackToReview} />
        <span>
          {minutes} min · {clock(endedAt)}
        </span>
      </div>

      {boss && <div data-reveal="">{boss}</div>}

      <section className="rv-rc-hero" data-reveal="" aria-labelledby="rv-rc-h">
        <h1 id="rv-rc-h" ref={headRef} tabIndex={-1}>{headline}</h1>
        {recapLine && tally.cards > 0 && <p data-recap-relearned="">{recapLine}</p>}
        {level && pay && pay.xp > 0 && (
          <div className="rv-rc-pay">
            <p className="rv-rc-xp">{paidXp(pay.xp)}</p>
            <LevelBar view={level.view} xp={level.view.xp + pay.xp} from={level.view.xp} />
          </div>
        )}
        {pay?.full && <p>Cards have given today&apos;s {CARD_DAY_MAX} XP. Reviews still keep your cards.</p>}
        {days && (
          <div className="rv-rc-day">
            <DayLine days={days} plain />
            <WeekDots days={days} animate />
          </div>
        )}
        <RecallLine recall={recall} monthOnly={wholeDay !== null} />
        {voidLine && <p role="status">{voidLine}</p>}
        <p>{dueLine.trim()}</p>
        {waiting > 0 && <p role="status">{waitingLine(waiting)}</p>}
      </section>

      <div className="rv-rc-acts" data-reveal="">
        {nextCount > 0 && (
          <Button variant="primary" size="lg" block onClick={onNext}>
            Next {nextCount}
          </Button>
        )}
        {retryCount > 0 && (
          <>
            <Button variant="secondary" size="lg" block onClick={onRetry}>
              Retry {retryCount} now
            </Button>
            <p>{retryCount === 1 ? "If not, it comes back tomorrow." : "If not, they come back tomorrow."}</p>
          </>
        )}
        <Button href="/today" variant={nextCount > 0 ? "secondary" : "primary"} size="lg" block>
          Back to Today
        </Button>
      </div>

      {questAfter.target > 0 && (
        <section ref={questRef} className={cx("rv-quest", questAfter.cleared && "cleared")} data-reveal="">
          <div ref={ringRef}>
            <PromiseRing
              value={Math.min(questAfter.done, questAfter.target)}
              target={questAfter.target}
              size={56}
              label="Today's quest"
              from={questBefore.done}
              glint={clearedNow}
              showCount
            />
          </div>
          <div className="t">
            <b>Today&apos;s quest</b>
            <span>{questAfter.cleared ? "Cleared" : `${questAfter.target - questAfter.done} to go`}</span>
          </div>
        </section>
      )}

      {(merged.length > 0 || levels.length > 0 || tally.mp > 0 || restored > 0 || fieldsCleared.length > 0) && (
        <>
          <SectionHeader title="What moved" />
          <section className="rv-moved" data-reveal="">
            {merged.map((ev) => {
              // The Seal's own face: ◆ for a habit rung, PR for a record, else the numeral it reached.
              const face = medalFace(ev);
              return (
                <div key={ev.id} className="rv-mv">
                  <span className="ic">
                    <Medallion material={ev.facts.material ?? "bronze"} numeral={face.glyph ?? face.to} className={face.glyph ? "glyph" : undefined} size={40} />
                  </span>
                  <div className="tx">
                    <b>{ev.facts.title}</b>
                    <span className="sub">{["Seal", ev.facts.lines?.[0] ?? ev.what[0]?.label].filter(Boolean).join(" · ")}</span>
                  </div>
                  {ev.facts.amounts?.[0] && (
                    <span className="amt">
                      <Amount kind={ev.facts.amounts[0].kind} value={ev.facts.amounts[0].value} />
                    </span>
                  )}
                </div>
              );
            })}
            {levels.map((l) => (
              <div key={l.key} className="rv-mv">
                <span className="ic">
                  <Medallion material={medallionMaterial(l.level)} numeral={l.level} size={40} />
                </span>
                <div className="tx">
                  <b>{l.label}</b>
                  <span className="sub">{l.detail}</span>
                </div>
              </div>
            ))}
            {restored > 0 && (
              <div className="rv-mv">
                <span className="ic">
                  <Icon name="undo" size={22} />
                </span>
                <div className="tx">
                  <b>Levels given back · {restored}</b>
                  <span className="sub">You still knew what the nightly job had taken.</span>
                </div>
              </div>
            )}
            {tally.mp > 0 && (
              <div className="rv-mv">
                <span className="ic">
                  <CurrencyGlyph kind="mp" />
                </span>
                <div className="tx">
                  <b>Mastery points minted</b>
                  <span className="sub">
                    From {tally.correct} right answer{tally.correct === 1 ? "" : "s"}
                  </span>
                </div>
                <span className="amt">
                  <Amount kind="mp" value={tally.mp} />
                </span>
              </div>
            )}
            {fieldsCleared.map((f) => (
              <div key={f} className="rv-mv">
                <span className="ic">
                  <Icon name="check" size={22} />
                </span>
                <div className="tx">
                  <b>{f} cleared</b>
                  <span className="sub">Nothing left due in this field today.</span>
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      {movesLine && (
        <details className="rv-more" data-reveal="">
          <summary>
            {movesLine}
            <Icon name="chev" size={16} />
          </summary>
          {moves.map((m) => (
            <Link key={m.id} className="rv-idea" href={`/library/${m.id}`} data-move={m.move}>
              <div style={{ minWidth: 0 }}>
                <b title={m.title}>{m.title}</b>
                {m.ask && <span className="rv-ask">{m.ask}</span>}
                <span className="t-meta">{m.line}</span>
              </div>
              <Icon name="chev" className="ink-2" size={16} />
            </Link>
          ))}
        </details>
      )}

      {facts.length > 0 && (
        <>
          <SectionHeader title="True facts" />
          <section data-reveal="">
            <ul className="rv-facts">
              {facts.map((f, i) => (
                <li key={i}>
                  <span>
                    {f.before}
                    <b className="ink-0">{f.strong}</b>
                    {f.after}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {relearned.length > 0 && (
        <>
          <SectionHeader title="Relearned" />
          <section data-reveal="">
            {relearned.map((b) => (
              <Link key={b.id} className="rv-idea" href={`/library/${b.id}`}>
                <div style={{ minWidth: 0 }}>
                  <b title={b.title}>{b.title}</b>
                  {b.ask && <span className="rv-ask">{b.ask}</span>}
                  <span className="t-meta">{b.line}</span>
                </div>
                <Icon name="chev" className="ink-2" size={16} />
              </Link>
            ))}
          </section>
        </>
      )}

      {back.length > 0 && (
        <>
          <SectionHeader title="Back tomorrow" />
          <section data-reveal="">
            {back.map((b) => (
              <Link key={b.id} className="rv-idea" href={`/library/${b.id}`}>
                <div style={{ minWidth: 0 }}>
                  <b title={b.title}>{b.title}</b>
                  {b.ask && <span className="rv-ask">{b.ask}</span>}
                  <span className="t-meta">{b.line}</span>
                </div>
                <Icon name="chev" className="ink-2" size={16} />
              </Link>
            ))}
          </section>
        </>
      )}

      <details className="rv-more" data-reveal="">
        <summary>
          Details
          <Icon name="chev" size={16} />
        </summary>
        <p className="rc-note">
          {points(receipt.total)} review points{unshown > 0 ? ` · ${unshown} answer${unshown === 1 ? "" : "s"} not shown` : ""}
        </p>
        <table className="rv-rtab" style={{ marginTop: 8 }}>
          <thead>
            <tr>
              <th scope="col">Idea</th>
              <th scope="col">Base</th>
              <th scope="col">Combo</th>
              {yieldColumn && <th scope="col">Yield</th>}
              <th scope="col">Paid</th>
            </tr>
          </thead>
          <tbody>
            {receipt.rows.map((r) => (
              <tr key={r.id} className={r.correct ? undefined : "miss"}>
                <td title={r.title}>{r.title}</td>
                <td>{r.base != null ? r.base.toFixed(2) : "—"}</td>
                <td>{r.combo != null ? formatMultiplier(r.combo) : "miss"}</td>
                {yieldColumn && <td>{r.yield != null ? formatMultiplier(r.yield) : "—"}</td>}
                <td>{points(r.net)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={yieldColumn ? 4 : 3}>
                Total
                {receipt.yieldAll != null && Math.abs(receipt.yieldAll - 1) > 1e-9 ? ` · yield ${formatMultiplier(receipt.yieldAll)} on all` : ""}
              </td>
              <td>{points(receipt.total)}</td>
            </tr>
          </tfoot>
        </table>
        {unshown > 0 && (
          <p className="rc-note">
            {unshown === 1
              ? "1 answer was saved, but its reply never came back: its points and level are not shown here."
              : `${unshown} answers were saved, but their replies never came back: their points and levels are not shown here.`}
          </p>
        )}
        {bonuses.map((r) => (
          <p key={r.id} className="rc-note">
            {r.title}: paid includes the {formatAmount(r.masteryBonus)} mastery bonus.
          </p>
        ))}
        {receipt.rows
          .filter((r) => r.refunded > 0 || r.taken > 0)
          .map((r) => (
            <p key={r.id} className="rc-note">
              {r.title}: {r.taken > 0 ? `${formatAmount(-r.taken)} as its level went down.` : `includes ${formatAmount(r.refunded)} given back with its levels.`}
            </p>
          ))}
        {share != null && <p className="rc-note">After a miss an idea pays {formatMultiplier(share)} of its points, and {CARD_XP.again} XP, until its spacing has grown back.</p>}
        <p className="rc-note">
          The same answers always pay the same. Remembering a card adds {CARD_XP.kept} XP to your level, {CARD_XP.keptLong} after{" "}
          {CARD_XP.longDays} days, at most {CARD_DAY_MAX} XP a day from cards.
          {receipt.rounding ? " Rows are rounded to 0.1; the total is their exact sum." : ""}
        </p>
      </details>
    </div>
  );
}
