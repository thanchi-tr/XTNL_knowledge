"use client";

/**
 * One idea row, as the Library's lists and the Field page draw it: its label, its question on one quiet line (or where a
 * search found it when the label doesn't say), then its due line, strikes and (on the Field page) what the next level
 * needs. Its status is a word there only when it says something the due line doesn't (Fading, Forgetting, Mastered,
 * Archived); its level sits at the end, spoken as the detail's own level line ("L9 · mastery at 12").
 *
 * A plain click opens the idea's sheet (onOpen); a modifier-click keeps the link's own behaviour (/library/[id]).
 */
import Link from "next/link";
import { MathText } from "@/components/math/MathText";
import { Snippet } from "./Snippet";
import { ROW_STATUS_META, askLine, dueLabel, ideaHeadline, levelLine, nextNeedShort, plural, rowStatusOf, type LibraryIdea } from "./library-model";

interface IdeaRowProps {
  idea: LibraryIdea;
  now: number;
  onOpen: (id: string) => void;
  showNeed?: boolean;
  /** Where a search found it (library-model rowSnippet). */
  snippet?: { text: string; hit: boolean }[] | null;
  /** Its Field, in a list that isn't grouped by one. */
  showField?: boolean;
}

export function IdeaRow({ idea, now, onOpen, showNeed = false, snippet = null, showField = false }: IdeaRowProps) {
  const ask = snippet ? null : askLine(idea);
  const status = rowStatusOf(idea);
  const word = status && status !== "fresh" && status !== "due" ? ROW_STATUS_META[status] : null;
  return (
    <Link
      href={`/library/${idea.id}`}
      prefetch={false}
      className="lib-idea"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onOpen(idea.id);
      }}
    >
      <span className="lib-idea-t">
        <b>{ideaHeadline(idea)}</b>
        {ask && <span className="br-ask">{idea.questionType === "FORMULA" ? <MathText text={ask} /> : ask}</span>}
        {snippet && <Snippet parts={snippet} />}
        <span className="t-meta">
          {showField && <span>{idea.fieldName}</span>}
          {word && (
            <span className="lib-st" data-tone={word.tone}>
              {word.label}
            </span>
          )}
          <span>{idea.isArchived ? "Archived" : dueLabel(idea.dueAt, now)}</span>
          {idea.failedAttempts > 0 && !idea.isArchived && <span>{plural(idea.failedAttempts, "strike")}</span>}
          {showNeed && !idea.isArchived && <span>{nextNeedShort(idea.outlook)}</span>}
        </span>
      </span>
      <span className="lib-lv num" title={levelLine(idea.level)}>
        <span aria-hidden="true">L{idea.level}</span>
        <span className="sr-only">{levelLine(idea.level)}</span>
      </span>
    </Link>
  );
}
