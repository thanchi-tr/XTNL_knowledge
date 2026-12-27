"use client";

/**
 * The hub's first line: "15 ready" and Start (Enter). A session is 15 cards,
 * so the line never leads with the size of the backlog; what is left waits in
 * one quiet line under it, with the Field chips. With only missed cards left
 * it offers those ("2 to retry"). Or, when nothing is due, the three questions an empty queue has to answer: is anything in here, when
 * does it come back, and what do I do now.
 */
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { minutesFor } from "@/lib/review-facts";
import type { RecallScore } from "@/lib/recall-score";
import { RecallLine } from "./RecallLine";
import { readyOf } from "./review-model";

export interface HubField {
  id: string;
  name: string;
  due: number;
}

interface Props {
  quest: { done: number; target: number };
  /** Due in the selected scope. */
  dueCount: number;
  totalDue: number;
  /** Missed earlier today and still to retry, in the selected scope. */
  retryCount: number;
  recall: RecallScore | null;
  fields: HubField[];
  selected: string;
  onSelect: (fieldName: string) => void;
  onStart: () => void;
  scheduledCount: number;
  upcoming: { label: string; count: number } | null;
}

export const ALL_FIELDS = "ALL";

export function SessionSummary({ quest, dueCount, totalDue, retryCount, recall, fields, selected, onSelect, onStart, scheduledCount, upcoming }: Props) {
  if (totalDue === 0 && retryCount === 0) {
    return (
      <section className="rv-ready" aria-labelledby="rv-hub-h">
        <h2 id="rv-hub-h">{scheduledCount > 0 ? "Nothing due today" : "No ideas yet"}</h2>
        <p>{scheduledCount > 0 ? (upcoming ? `Next: ${upcoming.count} ${upcoming.label}` : `${scheduledCount} scheduled`) : "Write one down and it comes back when you need it."}</p>
        <RecallLine recall={recall} />
        <Button href="/add" variant={scheduledCount > 0 ? "secondary" : "primary"} size="lg" icon="plus">
          Write a card
        </Button>
      </section>
    );
  }

  const { ready, later } = readyOf(dueCount);
  const retryOnly = ready === 0 && retryCount > 0;
  const withDue = fields.filter((f) => f.due > 0);
  const facts = [
    retryOnly ? "Missed earlier today" : `${minutesFor(ready)} min`,
    later > 0 ? `${later} more can wait` : null,
    !retryOnly && retryCount > 0 ? `${retryCount} to retry` : null,
    quest.done > 0 ? `${quest.done} done today` : null,
  ];
  return (
    <section className="rv-ready" aria-labelledby="rv-hub-h">
      <div className="rv-ready-row">
        <h2 id="rv-hub-h">
          <b className="num">{retryOnly ? retryCount : ready}</b> {retryOnly ? "to retry" : "ready"}
        </h2>
        <Button variant="primary" size="lg" aria-keyshortcuts="Enter" onClick={onStart} disabled={ready === 0 && !retryOnly}>
          {retryOnly ? "Retry" : "Start"}
        </Button>
      </div>
      <p>{facts.filter(Boolean).join(" · ")}</p>
      <RecallLine recall={recall} />
      {withDue.length > 1 && (
        <div className="rv-chips" role="group" aria-label="Fields">
          <ChipButton pressed={selected === ALL_FIELDS} onClick={() => onSelect(ALL_FIELDS)}>
            All
          </ChipButton>
          {withDue.map((f) => (
            <ChipButton key={f.id} pressed={selected === f.name} onClick={() => onSelect(f.name)}>
              {f.name} <span className="num">{f.due}</span>
            </ChipButton>
          ))}
        </div>
      )}
    </section>
  );
}
