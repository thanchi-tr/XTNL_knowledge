/**
 * The answer side of a card, readable (pure). Built on the server by loadBacks (actions/review.ts) and drawn by
 * RecallCard once the reader asks for it. Relative imports on purpose: scripts/review-check.ts runs it under tsx.
 */
import type { QuestionType } from "@prisma/client";
import type { DayKey } from "../../lib/life-day";
import { displayAnswer } from "../../lib/idea-display";
import { decodeNumericQuestion, decodeStringArray } from "../../lib/idea-payload";

export interface BackNote {
  text: string;
  /** ISO time it was added. */
  at: string;
}

export interface BackOfCard {
  ideaId: string;
  /** The idea's label (idea-label.ts labelOf): shown with the answer, where one that gives it away can do no harm. */
  label?: string;
  lines: string[];
  list: "none" | "numbered" | "bullets";
  /** The answer may hold $…$ spans (a FORMULA card). */
  math: boolean;
  /** The idea's own premise, when it says more than the answer. */
  why: string | null;
  /** The reader's later words on the same idea, newest first. */
  notes: BackNote[];
  /** The life day "Got it" brings it back, or null when its level's spread leaves the day open. */
  gotDay: DayKey | null;
  /** With no exact day: about how many days. */
  gotAbout: number | null;
  /** The day "Got it" brings it back after a "Not yet" this session, or null when it isn't known. */
  againDay: DayKey | null;
  /** The day the idea was written down, and whether it began as a note. */
  from: { day: DayKey; note: boolean };
}

const same = (a: string, b: string) => fold(a) === fold(b);
const fold = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s.]+/g, " ")
    .trim();

/** The answer as lines: one for a plain answer (its own line breaks kept), one per blank, item, step or label. */
export function backLinesOf(questionType: QuestionType, question: string, answer: string): Pick<BackOfCard, "lines" | "list" | "math"> {
  const listed = (lines: string[], list: "numbered" | "bullets") => ({ lines, list: lines.length > 1 ? list : ("none" as const), math: false });
  switch (questionType) {
    case "CLOZE":
    case "ORDER":
      return listed(decodeStringArray(answer), "numbered");
    case "LIST":
      return listed(decodeStringArray(answer), "bullets");
    case "DIAGRAM":
      return listed(labelsInOrder(question, answer), "numbered");
    case "NUMERIC": {
      const { unit } = decodeNumericQuestion(question);
      const value = displayAnswer("NUMERIC", answer);
      return { lines: [unit ? `${value} ${unit}` : value], list: "none", math: false };
    }
    case "FORMULA":
      return { lines: [answer], list: "none", math: true };
    default:
      return { lines: [displayAnswer(questionType, answer)], list: "none", math: false };
  }
}

/** A diagram's labels by marker number (the question's hotspot order), not by the order they were stored in. */
function labelsInOrder(question: string, answer: string): string[] {
  try {
    const labels = JSON.parse(answer) as Record<string, string>;
    const spots = (JSON.parse(question) as { hotspots?: { id: string }[] }).hotspots ?? [];
    const ordered = spots.map((h) => labels[h.id]).filter((l): l is string => typeof l === "string");
    return ordered.length > 0 ? ordered : Object.values(labels);
  } catch {
    return [displayAnswer("DIAGRAM", answer)];
  }
}

/** The why, unless it only repeats the answer. */
export function backWhyOf(premise: string | null | undefined, lines: readonly string[]): string | null {
  const why = premise?.trim() || null;
  return why && !same(why, lines.join(" ")) ? why : null;
}

/** The added notes, newest first, without one that only repeats the answer or another note. */
export function backNotesOf(rows: readonly { payload: string; createdAt: Date }[], lines: readonly string[]): BackNote[] {
  const seen = new Set([fold(lines.join(" "))]);
  const out: BackNote[] = [];
  for (const r of [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
    const text = r.payload.trim();
    const key = fold(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ text, at: r.createdAt.toISOString() });
  }
  return out;
}
