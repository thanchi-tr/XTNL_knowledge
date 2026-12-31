"use client";

/**
 * What comes back for a check-in, wherever it was made: the state of the quote on screen and its taps. The check-in
 * sheet (CheckReply) draws it; the opening screen's Reply holds the same rules and can take them from here.
 *
 *   wait      the answer is on its way
 *   support   people to talk to, after a heavy week; `hide` keeps that away for a week and moves on
 *   quote     one of the quotes that fit; `keep` keeps it or lets it go (null on the user's own, which are kept until
 *             removed), `another` brings the next one round and counts it as shown (null when there is only one)
 *
 * The first quote was counted as shown by the server (quotes-server answerCheck). A keep that didn't save goes back to
 * what it was and says why; one that wasn't counted as shown says nothing, as nothing was lost. The actions are handed
 * in, so this reaches no server module.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { CheckAnswer, AnswerQuote } from "@/lib/quotes";
import { reach } from "@/lib/reach";
import type { MindActions } from "./types";

export type CheckReplyView =
  | { kind: "wait" }
  | { kind: "support"; hide: () => void }
  | { kind: "quote"; quote: AnswerQuote; kept: boolean; keep: (() => void) | null; another: (() => void) | null };

export function useCheckReply({
  reply,
  markQuote,
  hideLow,
  say,
  onNext,
  stage,
}: {
  reply: CheckAnswer | "wait";
  markQuote: MindActions["markQuote"];
  hideLow: () => Promise<{ ok: true } | { ok: false; error: string }>;
  /** A short line about what a tap did; `failed` when it didn't. An empty one clears the last. */
  say: (line: string, failed?: boolean) => void;
  onNext: () => void;
  /** Where the quote is drawn: "Another" puts the focus there, so the new one is read out. */
  stage: RefObject<HTMLElement | null>;
}): CheckReplyView {
  const [at, setAt] = useState(0);
  const [kept, setKept] = useState<Readonly<Record<string, boolean>>>({});
  const was = useRef(at);
  useEffect(() => {
    if (was.current !== at) stage.current?.focus({ preventScroll: true });
    was.current = at;
  }, [at, stage]);

  if (reply === "wait") return { kind: "wait" };
  if (reply.kind === "support") {
    return {
      kind: "support",
      hide: () => {
        void reach(hideLow).then((r) => !r.ok && say(r.error, true));
        onNext();
      },
    };
  }
  const { quotes } = reply;
  const quote = quotes[at];
  const isKept = kept[quote.key] ?? quote.kept;
  const send = async (deed: "seen" | "keep" | "unkeep", key: string) => {
    const r = await reach(() => markQuote(key, deed));
    if (r.ok || deed === "seen") return;
    setKept((k) => ({ ...k, [key]: deed !== "keep" }));
    say(r.error, true);
  };
  return {
    kind: "quote",
    quote,
    kept: isKept,
    keep: quote.own
      ? null
      : () => {
          setKept((k) => ({ ...k, [quote.key]: !isKept }));
          say(isKept ? "Not kept" : "Kept");
          void send(isKept ? "unkeep" : "keep", quote.key);
        },
    another:
      quotes.length > 1
        ? () => {
            const to = (at + 1) % quotes.length;
            setAt(to);
            say("");
            void send("seen", quotes[to].key);
          }
        : null,
  };
}
