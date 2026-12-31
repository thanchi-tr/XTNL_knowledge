/**
 * Character's day cards (/you): the streak and the Full day, moved off Today
 * when the app split into its three sections (Ideas, Tasks, Body). Both are
 * life measures that span the sections (a tick or a review keeps the day; a
 * Full day is the Musts, the review quest and one life deed), so they live
 * with the character.
 *
 * Read from the same data and by the same rules Today's board uses (the
 * board's cached read, lib/streak.ts DailyStreak, buildBoard, questOf,
 * withHeldExcused, fullDayOf and dayLedgerDutyOf), so the two never
 * disagree; Today still plays the moments when a tick keeps the day or
 * closes a ring. What is said here is plainer: nothing is drawn of a streak
 * at 0 with yesterday complete, nor of a Full day that asked for nothing, and
 * a part that asked for nothing is no part of "2 of 3". Pure: no React, no
 * clock, no database.
 */
import { buildBoard, questOf, type BoardData } from "@/lib/today-board";
import { FULL_DAY_MP, fullDayInputOf, fullDayOf, type FullDay, type FullDayInput, type FullDayRingKind } from "@/lib/full-day";
import { dayLedgerDutyOf, keptAtOf, streakCaptionOf, withHeldExcused, yesterdayActiveOf, type StreakDutyFields } from "@/components/today/board-ui";

export interface DayCardsView {
  streak: { count: number; capped: boolean; kept: boolean; broken: boolean };
  /** The caption under the numeral: a bold lead ("Kept today, 08:05.") and the rest, or Duty's own sentence. */
  caption: { lead: string | null; rest: string };
  freezes: { banked: number } | null;
  /** A held chip under the caption ("A rest token will cover Wed"). */
  heldNote: string | null;
  fullDay: FullDay;
  /** The parts today asks nothing of (no must due, no card due): drawn with no tick, and not counted. */
  idle: FullDayRingKind[];
  /** Daily settlement pays Full days (Duty is live). */
  settles: boolean;
  /** What a Full day is and pays, said once. */
  fullNote: string;
  /** There is a streak to show, or something of yesterday's still to record. */
  showStreak: boolean;
  /** Today asked for something, or something was done. */
  showFull: boolean;
  /** Yesterday's open occurrences: the card's "Record yesterday" link (to Today's sheet) says how many. */
  yesterdayOpen: number;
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

export function dayCardsOf(data: BoardData, streak: StreakDutyFields & { capped?: boolean }): DayCardsView {
  const board = buildBoard(data);
  const today = data.ledger.today;
  const quest = questOf({ dayOpenQty: today.dayOpenQty, reviews: today.reviews, dueNow: data.dueNow ?? 0, reviewXp: today.reviewXp });
  // Today's held musts (a rest day) count as excused, as settlement will record them (decision 15).
  const input = fullDayInputOf(withHeldExcused(data, board.must), board, quest);
  const fullDay = fullDayOf(input);
  // A day with any live completion is an active day, before the streak's own read catches up.
  const todayActive = streak.last7Days[streak.last7Days.length - 1] ?? false;
  const kept = todayActive || board.activeToday;
  const count = streak.current + (!todayActive && board.activeToday ? 1 : 0);
  const duty = dayLedgerDutyOf({ duty: data.duty, streak, kept, full: fullDay.full, today: data.today, yesterdayActive: yesterdayActiveOf(streak, data) });
  const caption = duty.caption != null ? { lead: null, rest: duty.caption } : streakCaptionOf({ kept, keptAt: kept ? keptAtOf(data) : null, count });
  const yesterdayOpen = board.yesterdayRows.filter((r) => r.state === "open" || r.state === "locked").length;
  return {
    streak: { count, capped: streak.capped === true, kept, broken: duty.broken },
    caption,
    freezes: duty.freezes,
    heldNote: duty.heldNote,
    fullDay,
    idle: idleRingsOf(input),
    settles: duty.settles,
    fullNote: fullNoteOf({ full: fullDay.full, settles: duty.settles, duty: duty.fullNote }),
    showStreak: count > 0 || yesterdayOpen > 0 || duty.heldNote !== null,
    showFull: fullDayAsks({ ...input, quest: { ...input.quest, dueNow: data.dueNow ?? 0 } }),
    yesterdayOpen,
  };
}
