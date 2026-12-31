"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { BoardTemplate, InboxChoice } from "@/lib/today-board";
import { Sheet } from "@/components/ui/Sheet";
import { ChipButton } from "@/components/ui/Chip";
import { SheetSay, hasSay } from "./SheetSay";

interface Props {
  open: boolean;
  items: BoardTemplate[];
  goals: { id: string; title: string }[];
  busy: boolean;
  onClarify: (templateId: string, choice: InboxChoice, parentId?: string) => void;
  onClose: () => void;
  /** The Undo line for a Drop made in this sheet, while it lasts (the dock sits under the scrim). */
  undo?: ReactNode;
  /** Why the last answer did not save, and what the last one did when it needs words: said here, since the board's card is behind the sheet. */
  error?: string | null;
  notice?: string | null;
  /** A work tab's inbox (work-boards.ts): Today, Tomorrow, Anytime or Drop; never an idea draft or a goal's step. */
  work?: boolean;
}

const CHOICES: { choice: Exclude<InboxChoice, "goal">; label: string }[] = [
  { choice: "today", label: "Today" },
  { choice: "tomorrow", label: "Tomorrow" },
  { choice: "anytime", label: "Anytime" },
  { choice: "idea", label: "Idea" },
  { choice: "drop", label: "Drop" },
];

const DROP_TITLE = "Drop it. Undo stays on screen for 10 seconds.";

/** A note's own page, before and after it becomes a card: the link the capture toast gives. */
const noteHref = (templateId: string): string => `/library/${encodeURIComponent(templateId)}`;

/**
 * The inbox, clarified one tap at a time.
 *
 * Capture is allowed to be careless — a trailing '?' or an 'idea:' line lands
 * here without a decision — so the decision has to be cheap when it comes:
 * each item gets its answers as chips, and nothing needs typing. A note has
 * two: Open (its Library page) and Drop, and Add an answer first when that is what it waits for (the board says so, as the Brain reads it). The kit's Sheet: a bottom sheet on a phone (thumb
 * reach), a right drawer from 600; the app's one Escape stack, a focus
 * trap, focus back to the opener. Drop is undoable for ten seconds, in the
 * sheet. A failure is said there too, in the footer, beside the tap.
 */
export function InboxSheet({ open, items, goals, busy, onClarify, onClose, undo, error = null, notice = null, work = false }: Props) {
  const [pickingGoalFor, setPickingGoalFor] = useState<string | null>(null);
  const choices = work ? CHOICES.filter((c) => c.choice !== "idea") : CHOICES;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Inbox"
      description={items.length === 0 ? "Nothing to sort." : `${items.length} line${items.length === 1 ? "" : "s"} captured on the go.`}
      footer={
        hasSay({ error, notice, undo }) ? (
          <div className="sheet-say-foot">
            <SheetSay error={error} notice={notice} undo={undo} />
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <p className="t-meta">
          Anything captured with a trailing <span className="t-mono">?</span> lands here to sort later.
        </p>
      ) : (
        <ul className="today-inbox">
          {items.map((t) =>
            t.kind === "IDEA_DRAFT" ? (
              <li key={t.id} className="today-inbox-item">
                <div className="n">
                  <b className="today-inbox-note">{t.note ? `${t.title}\n${t.note}` : t.title}</b>
                  <span className="t-meta">{t.needsAnswer ? "Needs an answer · also in Brain" : "Note · also in Brain"}</span>
                </div>
                <div className="today-opts" role="group" aria-label={`Sort ${t.title}`}>
                  {t.needsAnswer && (
                    <Link href={`/add?draft=${encodeURIComponent(t.id)}`} className="chip btn-chip today-finish" aria-label={`Add an answer to ${t.title}`}>
                      Add an answer
                    </Link>
                  )}
                  <Link href={noteHref(t.id)} className="chip btn-chip today-finish" aria-label={`Open ${t.title} in Brain`}>
                    Open
                  </Link>
                  <ChipButton disabled={busy} onClick={() => onClarify(t.id, "drop")} title={DROP_TITLE}>
                    Drop
                  </ChipButton>
                </div>
              </li>
            ) : (
              <li key={t.id} className="today-inbox-item">
                <div className="n">
                  <b>{t.title}</b>
                </div>
                <div className="today-opts" role="group" aria-label={`Sort ${t.title}`}>
                  {choices.map((c) => (
                    <ChipButton
                      key={c.choice}
                      disabled={busy}
                      onClick={() => onClarify(t.id, c.choice)}
                      title={c.choice === "drop" ? DROP_TITLE : undefined}
                    >
                      {c.label}
                    </ChipButton>
                  ))}
                  {!work && goals.length > 0 && (
                    <ChipButton disabled={busy} aria-expanded={pickingGoalFor === t.id} onClick={() => setPickingGoalFor((cur) => (cur === t.id ? null : t.id))}>
                      Goal ^
                    </ChipButton>
                  )}
                </div>
                {pickingGoalFor === t.id && (
                  <div className="today-opts" role="group" aria-label="Link to a goal">
                    {goals.map((g) => (
                      <ChipButton key={g.id} disabled={busy} onClick={() => onClarify(t.id, "goal", g.id)}>
                        ^{g.title}
                      </ChipButton>
                    ))}
                  </div>
                )}
              </li>
            )
          )}
        </ul>
      )}
    </Sheet>
  );
}
