"use client";

/**
 * The sheet's second half: what comes back for the check-in just saved, in the same sheet, in place of the form.
 * "Saving…" until the server answers, then the receipt with Undo, and under it a quote that fits, with the line that
 * says when it is for, or the people to talk to when the week has been heavy. Everything is saved by the time any of it
 * is on screen, so the sheet can be closed at any moment. No value is judged and nothing is paid (mind.ts, quotes.ts).
 *
 * The form it takes the place of had the focus: it goes to "Saving…", then to the answer, so both are read out, unless
 * a control has it by then. The footer (Done, and the Lifeline line) is the form's own, CheckInSheet.
 */
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { LOW_CARD_GP, LOW_CARD_HIDE, LOW_CARD_TITLE } from "@/lib/mind";
import type { CheckAnswer } from "@/lib/quotes";
import { Button } from "@/components/ui/Button";
import { Contacts } from "./Contacts";
import type { MindActions } from "./types";
import { useCheckReply } from "./use-check-reply";

export function CheckReply({
  reply,
  stage,
  receipt,
  receiptSaid = "",
  undoError = null,
  markQuote,
  hideLow,
  onHideFailed,
  onNext,
}: {
  reply: CheckAnswer | "wait";
  /** The answer's own box, held by the form: the focus comes here, also when the receipt's Undo leaves with it. */
  stage: RefObject<HTMLDivElement | null>;
  /** The receipt with its Undo; null while saving. */
  receipt: ReactNode;
  /** The receipt as it is read out. */
  receiptSaid?: string;
  /** Why the last Undo didn't work. */
  undoError?: string | null;
  markQuote: MindActions["markQuote"];
  hideLow: MindActions["dismissLowPattern"];
  /** "Hide for a week" closes the sheet at once: one that failed is said by whoever opened it. */
  onHideFailed: (line: string) => void;
  onNext: () => void;
}) {
  const [note, setNote] = useState<{ line: string; failed: boolean } | null>(null);
  const support = reply !== "wait" && reply.kind === "support";
  const view = useCheckReply({
    reply,
    markQuote,
    hideLow,
    say: (line, failed = false) => (support ? onHideFailed(line) : setNote({ line, failed })),
    onNext,
    stage,
  });
  const { kind } = view;
  useEffect(() => {
    if (!document.activeElement?.closest("button, a, input, summary")) stage.current?.focus();
  }, [kind, stage]);
  const error = undoError ?? (note?.failed ? note.line : null);

  return (
    <div className="mind-reply">
      {receipt}
      {view.kind === "wait" ? (
        <div key="wait" ref={stage} tabIndex={-1} className="mind-answer">
          <p className="mind-answer-when">Saving…</p>
        </div>
      ) : view.kind === "support" ? (
        <div key="support" ref={stage} tabIndex={-1} className="mind-answer">
          <p className="mind-low-h">{LOW_CARD_TITLE}</p>
          <Contacts />
          <p className="t-meta mind-low-p">{LOW_CARD_GP}</p>
          <div className="mind-answer-acts">
            <Button variant="quiet" onClick={view.hide}>
              {LOW_CARD_HIDE}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div key="quote" ref={stage} tabIndex={-1} className="mind-answer">
            <p className="mind-answer-when">{view.quote.when}</p>
            <p className="mind-answer-text">{view.quote.text}</p>
            <p className="mind-answer-by">{[view.quote.author, view.quote.source].filter(Boolean).join("\n")}</p>
          </div>
          <div className="mind-answer-acts">
            {view.keep && (
              <Button variant="quiet" onClick={view.keep}>
                {view.kept ? "Kept" : "Keep it"}
              </Button>
            )}
            {view.another && (
              <Button variant="quiet" onClick={view.another}>
                Another
              </Button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="t-error">
          {error}
        </p>
      )}
      <p className="sr-only" role="status">
        {note ? (note.failed ? "" : note.line) : receiptSaid}
      </p>
    </div>
  );
}
