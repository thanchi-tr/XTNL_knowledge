"use client";

/**
 * A card answered in the head: the question alone, then its answer, then one tap. Two states, one screen each:
 *   asking    the question centred, the whole page a tap target, "Tap anywhere for the answer" for keys and readers
 *   showing   the question small, the answer large with its why and the reader's own notes, "Not yet" / "Got it"
 * The runner owns the keys, the 220 ms guard and the run; this only draws and reports.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { CardBack } from "@/app/actions/review";
import { FIX_LABEL, fixHref, type FixScope } from "@/lib/fix-card";
import { dayKeyOf, type DayKey } from "@/lib/life-day";
import { DUR, EASE, play } from "@/lib/motion";
import { MathText } from "@/components/math/MathText";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import type { SelfGrade } from "./grade-outbox";
import { gotLineOf, notYetLineOf, plainDay, type Comeback, type RunCard } from "./review-model";
import { CardAsk, lengthOf } from "./SessionCard";

const NOTES_SHOWN = 3;

export interface RecallProps {
  card: RunCard;
  /** The one Field or topic being reviewed; null when it is everything due. */
  scope: FixScope | null;
  today: DayKey;
  /** The answer side, once loaded. */
  back: CardBack | null;
  /** The answer side couldn't be read. */
  backFailed: boolean;
  showing: boolean;
  /** This card was already answered "Not yet" today (its next day is the relearn's). */
  again: boolean;
  /** Where "Not yet" would send it. */
  comeback: Comeback;
  /** The first reveal on this device: say once how a rating pays. */
  firstTime: boolean;
  onShow: () => void;
  onRate: (self: SelfGrade) => void;
  onReload: () => void;
  onType: () => void;
}

export function RecallCard({ card, scope, today, back, backFailed, showing, again, comeback, firstTime, onShow, onRate, onReload, onType }: RecallProps) {
  const answerRef = useRef<HTMLDivElement | null>(null);
  const open = showing && back !== null;

  useEffect(() => {
    if (!open) return;
    answerRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    void play(answerRef.current, [{ transform: "translateY(8px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: DUR.base, easing: EASE.out });
  }, [open]);

  if (!showing) {
    return (
      <div className="rv-recall">
        <CardAsk
          card={card}
          recall
          onClick={() => {
            // Selecting a word is not asking for the answer.
            if (!window.getSelection()?.toString()) onShow();
          }}
        />
        <div className="rv-foot">
          <button type="button" className="rv-reveal" aria-keyshortcuts="Enter" onClick={onShow}>
            Tap anywhere for the answer
          </button>
          <button type="button" className="rv-link" onClick={onType}>
            Type it instead
          </button>
        </div>
      </div>
    );
  }

  if (!back) {
    return (
      <div className="rv-recall">
        <CardAsk card={card} recall />
        <div className="rv-foot">
          {backFailed ? (
            <>
              <p className="rv-wait" role="alert">
                Couldn&apos;t load the answer.
              </p>
              <Button variant="primary" size="lg" block onClick={onReload}>
                Try again
              </Button>
            </>
          ) : (
            <p className="rv-wait" role="status">
              Loading…
            </p>
          )}
          <button type="button" className="rv-link" onClick={onType}>
            Type it instead
          </button>
        </div>
      </div>
    );
  }

  const got = gotLineOf(again ? back.againDay : back.gotDay, again ? null : back.gotAbout, today);
  return (
    <div className="rv-recall showing">
      <CardAsk card={card} recall asked label={card.label ?? back.label} />
      <div ref={answerRef} className="rv-a" role="region" aria-label="Answer" tabIndex={-1}>
        <Answer back={back} />
        {back.why && <p className="rv-a-why">{back.why}</p>}
        {back.notes.length > 0 && <Notes notes={back.notes} today={today} />}
        <div className="rv-source">
          <Link className="rv-from" href={`/library/${card.id}`}>
            {back.from.note ? "From your note" : "Added"}
            {back.from.note ? ", " : " "}
            {plainDay(back.from.day, today)}
            <Icon name="chev" size={16} />
          </Link>
          <Link className="rv-from" href={fixHref(card.id, "review", scope)} prefetch={false}>
            {FIX_LABEL}
          </Link>
        </div>
      </div>
      <div className="rv-foot">
        {firstTime && <p className="rv-first">You rate yourself. Got it pays the full base; only checked answers build the combo.</p>}
        <div className="rv-grade">
          <button type="button" className="no" aria-keyshortcuts="1" onClick={() => onRate("not-yet")}>
            Not yet
            <span>{notYetLineOf(comeback)}</span>
          </button>
          <button type="button" className="yes" aria-keyshortcuts="2" onClick={() => onRate("got")}>
            Got it
            {got && <span>{got}</span>}
          </button>
        </div>
      </div>
    </div>
  );
}

function Answer({ back }: { back: CardBack }) {
  const len = lengthOf(back.lines.join(" "));
  if (back.list === "none") {
    return (
      <div className="rv-a-text" data-len={len}>
        {back.lines.map((line, i) => (
          <p key={i}>{back.math ? <MathText text={line} /> : line}</p>
        ))}
      </div>
    );
  }
  const List = back.list === "numbered" ? "ol" : "ul";
  return (
    <List className="rv-a-text" data-len={len}>
      {back.lines.map((line, i) => (
        <li key={i}>
          <span className="n" aria-hidden="true">
            {back.list === "numbered" ? i + 1 : "•"}
          </span>
          <span>{line}</span>
        </li>
      ))}
    </List>
  );
}

function Notes({ notes, today }: { notes: CardBack["notes"]; today: DayKey }) {
  const [all, setAll] = useState(false);
  const listRef = useRef<HTMLUListElement | null>(null);
  const shown = all ? notes : notes.slice(0, NOTES_SHOWN);
  return (
    <div className="rv-notes">
      <h3>You also noted</h3>
      <ul ref={listRef} tabIndex={-1}>
        {shown.map((n) => (
          <li key={`${n.at}:${n.text.slice(0, 40)}`}>
            <p>{n.text}</p>
            <span>{plainDay(dayKeyOf(new Date(n.at)), today)}</span>
          </li>
        ))}
      </ul>
      {!all && notes.length > NOTES_SHOWN && (
        <button
          type="button"
          className="rv-link start"
          onClick={() => {
            setAll(true);
            listRef.current?.focus({ preventScroll: true });
          }}
        >
          Show all {notes.length}
        </button>
      )}
    </div>
  );
}
