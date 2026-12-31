/**
 * You's Full day card: the Musts, the reviews and one life deed. Drawn only while Duty counts (its switch), since only
 * then does a Full day pay or ask for anything; the days themselves are YouDays'.
 *
 * Read from the same data and by the same rules Today's board uses (the board's cached read, lib/streak.ts DailyStreak,
 * buildBoard, questOf, withHeldExcused, fullDayOf and dayLedgerDutyOf), so the two never disagree. A part that asked for
 * nothing is no part of "2 of 3". Pure: no React, no clock, no database.
 */
import { buildBoard, questOf, type BoardData } from "@/lib/today-board";
import { FULL_DAY_MP, fullDayInputOf, fullDayOf, type FullDay, type FullDayInput, type FullDayRingKind } from "@/lib/full-day";
import { dayLedgerDutyOf, withHeldExcused, yesterdayActiveOf, type StreakDutyFields } from "@/components/today/board-ui";

export interface DayCardsView {
  fullDay: FullDay;
  /** The parts today asks nothing of (no must due, no card due): drawn with no tick, and not counted. */
  idle: FullDayRingKind[];
  /** Daily settlement pays Full days (Duty is live). */
  settles: boolean;
  /** What a Full day is and pays, said once. */
  fullNote: string;
  /** Duty counts, and today asked for something or something was done. */
  showFull: boolean;
}

/** The parts of a Full day that ask nothing today. Life always asks for its one deed. */
export function idleRingsOf(i: FullDayInput): FullDayRingKind[] {
  return [...(i.musts.total === 0 ? (["musts"] as const) : []), ...(i.quest.target === 0 ? (["quest"] as const) : [])];
}

/** Whether the day has anything to say about a Full day: a must or a card was due, or something was done. */
export function fullDayAsks(i: FullDayInput): boolean {
  const cards = i.quest.target ?? i.quest.dueNow ?? 0;
  return i.musts.total > 0 || cards > 0 || i.quest.reviews > 0 || i.lifeDeeds > 0;
}

/** The one line under the parts. `duty` is Today's own note: kept only while it says a Full day repairs yesterday. */
export function fullNoteOf(p: { full: boolean; settles: boolean; duty: string | null }): string {
  if (p.duty && / repairs /.test(p.duty)) return p.duty.replace(" · ", ", ");
  const paid = `up to ${FULL_DAY_MP} MP, paid on Wednesday when the week is counted.`;
  if (p.full) return p.settles ? `All done. It earns ${paid}` : "All done.";
  return p.settles ? `Finish them all to earn ${paid}` : "Finish them all for a Full day.";
}

export function dayCardsOf(data: BoardData, streak: StreakDutyFields): DayCardsView {
  const board = buildBoard(data);
  const today = data.ledger.today;
  const quest = questOf({ dayOpenQty: today.dayOpenQty, reviews: today.reviews, dueNow: data.dueNow ?? 0, reviewXp: today.reviewXp });
  // Today's held musts (a rest day) count as excused, as settlement will record them (decision 15).
  const input = fullDayInputOf(withHeldExcused(data, board.must), board, quest);
  const fullDay = fullDayOf(input);
  // A day with any live completion is an active day, before the streak's own read catches up.
  const todayActive = streak.last7Days[streak.last7Days.length - 1] ?? false;
  const kept = todayActive || board.activeToday;
  const duty = dayLedgerDutyOf({ duty: data.duty, streak, kept, full: fullDay.full, today: data.today, yesterdayActive: yesterdayActiveOf(streak, data) });
  return {
    fullDay,
    idle: idleRingsOf(input),
    settles: duty.settles,
    fullNote: fullNoteOf({ full: fullDay.full, settles: duty.settles, duty: duty.fullNote }),
    showFull: duty.settles && fullDayAsks({ ...input, quest: { ...input.quest, dueNow: data.dueNow ?? 0 } }),
  };
}
