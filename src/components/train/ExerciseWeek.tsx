/**
 * The week of exercise, every kind, from Monday, for Body › Exercise and Body: two lines, never a table of figures (an
 * empty week says one line and no figure). The active minutes are the WHO's (exercise.ts whoWeekOf); what they leave out
 * is said only when the week holds some of it. No hooks: the server page and the client card both render it.
 *
 *   SessionWeekSummary({ sessions, today })   the week's lines
 *   lastSessionLine(sessions, today)           'Yesterday: run, 5 km in 27 min', or null when nothing is logged
 */
import { KIND_SPECS, NO_EXERCISE, asSessionView, sessionWeekOf, sessionWhatOf, weekLinesOf, whoWeekOf } from "@/lib/exercise";
import type { DayKey } from "@/lib/life-day";
import type { ListedSession } from "@/lib/exercise-server";
import { dayLabel } from "./weight-copy";

export function lastSessionLine(sessions: readonly ListedSession[], today: DayKey): string | null {
  // Newest first, as the server lists them. A lift still open has no time yet.
  const last = sessions.map(asSessionView).find((s) => !(s.startedAt != null && s.endedAt == null));
  return last ? `${dayLabel(last.day, today)}: ${KIND_SPECS[last.kind].noun}, ${sessionWhatOf(last)}` : null;
}

export function SessionWeekSummary({ sessions, today }: { sessions: readonly ListedSession[]; today: DayKey }) {
  const all = sessions.map(asSessionView);
  const week = weekLinesOf(sessionWeekOf(all, today), whoWeekOf(all, today));
  if (!week) return <p className="t-body wt-empty">{sessions.length > 0 ? NO_EXERCISE.WEEK : NO_EXERCISE.EVER}</p>;
  return (
    <div className="wt-ex-sum">
      <p className="wt-ex-total">{week.total}</p>
      <p className="t-meta">{week.active}</p>
      {week.note && <p className="t-meta">{week.note}</p>}
    </div>
  );
}
