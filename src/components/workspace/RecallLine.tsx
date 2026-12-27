/** The day's score as the hub and the recap print it: first-try recall today, and 30 days against the schedule's aim. */
import { recallMonthLine, recallTodayLine, type RecallScore } from "@/lib/recall-score";

/** `monthOnly`: the headline above already says today's. */
export function RecallLine({ recall, monthOnly = false }: { recall: RecallScore | null; monthOnly?: boolean }) {
  const today = recall && !monthOnly ? recallTodayLine(recall) : null;
  const month = recall && recallMonthLine(recall);
  // Alone on the hub it says what it counts.
  const lines = [today, month && !today && !monthOnly ? month.replace(/^Last/, "Recall, last") : month].filter((l) => l !== null);
  if (lines.length === 0) return null;
  return (
    <p className="rv-score">
      {lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </p>
  );
}
