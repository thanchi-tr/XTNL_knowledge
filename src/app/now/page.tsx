import type { Metadata } from "next";
import "@/components/mind/mind.css";
import "@/components/goals/goals.css";
import "@/components/year/year.css";
import "@/components/workspace/review.css";
import "@/components/now/now.css";
import "@/components/reward/reward.css";
import { cookies } from "next/headers";
import { after } from "next/server";
import { getCurrentUserId } from "@/lib/user";
import { addDays, dayStartOf, todayKey, weekKeyOf, weekdayOf, type DayKey } from "@/lib/life-day";
import { prisma } from "@/lib/prisma";
import { loadNotes } from "@/lib/brain-server";
import { weekReviewKey } from "@/lib/duty-economy";
import { sweepNotes } from "@/lib/idea-filing";
import { reviewedWeek } from "@/lib/rituals";
import { weekWorthLooking } from "@/lib/week-view-server";
import { autoCompleteStudyTasks, loadTodayBoard, recordDayOpen } from "@/lib/tasks";
import { unrecordedStudyTasks } from "@/lib/today-board";
import { loadNotifications } from "@/lib/notifications";
import { maybeMaintainLife, settleForStreak } from "@/lib/settlement";
import { loadMomentum, settleMomentum } from "@/lib/momentum-server";
import { loadLevel } from "@/lib/level-server";
import { levelOf } from "@/lib/level";
import { TRACKS } from "@/lib/life-types";
import { weekKeptMintKey } from "@/lib/life-economy";
import { loadEmblemPicks } from "@/lib/skill-effects";
import { loadWeightView } from "@/lib/weight-server";
import { loadMindView } from "@/lib/mind-server";
import { areaOf, type MindView } from "@/lib/mind";
import { invalidate } from "@/lib/cache";
import { loadDueWorkTasks, loadWorkDoneToday } from "@/lib/scheduled-tasks-server";
import { loadGoalsBegun, loadNowCards, loadVisited } from "@/lib/now-server";
import { lastShownOf } from "@/lib/quotes";
import { loadQuotes } from "@/lib/quotes-server";
import { loadOwnMovements } from "@/lib/training-server";
import { loadDropped } from "@/lib/sort-day-server";
import { asksFromNotices } from "@/components/shell/shell-types";
import { loadMainGoal, syncGoalDaySafely } from "@/lib/goal-day-server";
import { loadYearToday, workAfter } from "@/lib/year-goal-read";
import { LEAD_PARAM, leadCardOf } from "@/lib/fix-card";
import { FocusMode } from "@/components/shell/FocusMode";
import { weighInDueOf } from "@/components/today/due-elsewhere";
import { PICKS_COOKIE, picksKeyOf, picksNew } from "@/lib/picks-seen";
import { HARD_CHECK, PUT_COOKIE, askedAgain, openQuestionOf, parsePut, sinceLine } from "@/components/now/now-model";
import { NowScreen, type NowData } from "@/components/now/NowScreen";

/** What is planned of the year after the page was shown (workAfter). */
export const maxDuration = 300;
// The list turns on the clock (the 04:00 day edge) and on every tick: never statically cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Now" };

/**
 * The week that waits to be looked back at: a review is open, it isn't done yet, and the week holds enough to look at. The
 * review runs with or without Duty (rituals.ts); a failed read offers nothing.
 */
async function loadWeekReview(userId: string, day: DayKey): Promise<{ monday: DayKey } | null> {
  const week = reviewedWeek(day);
  if (!week) return null;
  try {
    const [marker, worth] = await Promise.all([
      prisma.activityEvent.findUnique({
        where: { userId_dedupeKey: { userId, dedupeKey: weekReviewKey(week.weekKey) } },
        select: { id: true },
      }),
      weekWorthLooking(userId, week.monday),
    ]);
    return marker || !worth ? null : { monday: week.monday };
  } catch {
    return null;
  }
}

/**
 * Whether a goal stands at all. One put away is none, the box's own Undo among them: the screen asks for one again. Null
 * when it could not be read.
 */
async function loadGoalStands(userId: string): Promise<boolean | null> {
  try {
    return (await prisma.goalPlan.findFirst({ where: { userId, archivedAt: null }, select: { id: true } })) !== null;
  } catch {
    return null;
  }
}

/** What last week's kept areas paid, on the day the week is judged (Wednesday); null on any other, and when it was nothing. */
async function loadLastWeekMp(userId: string, day: DayKey): Promise<number | null> {
  if (weekdayOf(day) !== 3) return null;
  try {
    const week = weekKeyOf(addDays(day, -7));
    const { _sum } = await prisma.activityEvent.aggregate({ where: { userId, dedupeKey: { in: TRACKS.map((t) => weekKeptMintKey(t, week)) } }, _sum: { qty: true } });
    return _sum.qty && _sum.qty > 0 ? _sum.qty : null;
  } catch {
    return null;
  }
}

/** The level, and whether it has a gift to pick on You: nothing is read for that while there is none. */
async function loadLevelAndPicks(userId: string) {
  const level = await loadLevel(userId).catch(() => levelOf(0));
  const { offer } = await loadEmblemPicks(userId, level.level).catch(() => ({ offer: [] }));
  return { level, emblemWaits: offer.length > 0 };
}

/** A hard stretch, its card hidden or not, or a check-up today that says the day is hard. */
const heavyOf = (mind: MindView | null, day: DayKey): boolean => mind !== null && (mind.low.holds || mind.month.some((d) => d.day === day && d.hard));

/**
 * Whether the check-up that marked today hard is gone: deleted on the Mind page, which knows nothing of the mark. Asked only
 * while the mark stands and what was read has no hard check-up, and past the cache: another server's copy may be older than
 * the check-up. A failed read leaves the mark.
 */
async function loadUnmarked(userId: string, day: DayKey, now: Date): Promise<boolean> {
  invalidate("mind");
  const mind = await loadMindView(userId, now).catch(() => null);
  return mind !== null && mind.ready && !mind.failed && !heavyOf(mind, day);
}

/**
 * The opening screen: one thing at a time, from the same board, cards, check-in and weigh-in the other pages show. It is
 * the first page of the day, so it does what Today does on opening, in the same order (today/page.tsx): the day's lazy
 * settling before the board is read, and the writes a render may owe after the response. Like the Brain and Review, it
 * also files up to three settled notes then, and puts the main goal's test on Today when a review earned it.
 * `card`: the card just fixed, on the way back from its editor (fix-card.ts); it is asked first.
 */
export default async function NowPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const now = new Date();
  const userId = getCurrentUserId();
  const day = todayKey(now);
  const jar = await cookies();
  const lead = leadCardOf((await searchParams)[LEAD_PARAM]);

  // The year's goals first: what each asks for today is on the list before the day's three are picked from it.
  const year = await loadYearToday(userId, now);
  // With the collection: what was won by doing is written here, before the read below names it.
  const settled = await settleMomentum(userId, day, { now, collect: true });
  await settleForStreak(userId, now);

  const [board, cards, { level, emblemWaits }, feed, weight, mind, work, workDone, moves, mainGoal, weekReview, notes, visited, goals, quotes, momentum, lastWeekMp, goalStands, dropped] = await Promise.all([
    loadTodayBoard(userId, day, now),
    // No cards is better than no day: the rest of the screen still works, and says so.
    loadNowCards(userId, now).catch(() => null),
    loadLevelAndPicks(userId),
    loadNotifications(userId, now).catch(() => null),
    loadWeightView(userId, now).catch(() => null),
    loadMindView(userId, now).catch(() => null),
    loadDueWorkTasks(userId, now).catch(() => []),
    loadWorkDoneToday(userId, now).catch(() => []),
    loadOwnMovements(userId).catch(() => []),
    // Null when it fails.
    year.stands ? null : loadMainGoal(userId, now),
    loadWeekReview(userId, day),
    // Empty when it fails.
    loadNotes(userId),
    // Null when they fail.
    loadVisited(userId),
    loadGoalsBegun(userId),
    loadQuotes(userId).catch(() => []),
    loadMomentum(userId, day, { now, collect: true }).catch(() => null),
    loadLastWeekMp(userId, day),
    loadGoalStands(userId),
    loadDropped(userId, day).catch(() => []),
  ]);

  const needsDayOpen = board.ledger.today.dayOpenQty === null;
  const studyToRecord = unrecordedStudyTasks(board) > 0;
  if (needsDayOpen || studyToRecord) {
    after(async () => {
      if (needsDayOpen) await recordDayOpen(userId, board.dueNow ?? 0, now);
      if (studyToRecord) await autoCompleteStudyTasks(userId, now);
    });
  }
  after(() => maybeMaintainLife(userId));
  after(() => sweepNotes(userId, { max: 3 }));
  after(() => workAfter(userId));
  if (mainGoal?.main?.testOwed) after(() => syncGoalDaySafely(userId, { restore: false }));

  // The quote today's check-up got, for the finished screen. None beside people to talk to: a heavy week isn't answered with
  // one. That goes by the card (low.show). What is offered and paid goes by the pattern (low.holds), which hiding it doesn't end.
  const shown = mind?.low.show ? null : lastShownOf(quotes);
  const quote = shown?.seenAt && Date.parse(shown.seenAt) >= dayStartOf(day).getTime() ? { text: shown.text, author: shown.author } : null;

  const heavy = heavyOf(mind, day);
  const kept = parsePut(jar.get(PUT_COOKIE)?.value, day);
  const unmark = !heavy && kept.skip.includes(HARD_CHECK) && (await loadUnmarked(userId, day, now));

  const reward = momentum?.live ? momentum : null;
  // A perk and a gift are picked on You: here they are a dot on See all, until You was opened with them on it.
  const perkWaits = (reward?.perkOffer.length ?? 0) > 0;
  const picks = picksKeyOf({ perks: perkWaits, points: reward?.points.total ?? 0, gifts: emblemWaits, level: level.level });
  const mindOpen = mind != null && mind.live && mind.ready && !mind.paused;
  const data: NowData = {
    board,
    cards: cards ?? { due: [], retries: [], dueTotal: 0, tomorrow: 0, total: 0, today: 0 },
    cardsFailed: cards === null,
    mainGoal: mainGoal && { ...mainGoal, any: year.draft || (mainGoal.any && goals?.begun !== false && goalStands !== false) },
    year,
    mood: { ask: mindOpen && mind.todayCount === 0, done: mindOpen && mind.todayCount > 0, goal: year.main ?? (mainGoal?.main && !mainGoal.main.finished ? mainGoal.main.goal : null) },
    weight: {
      ask: weighInDueOf(weight),
      done: weight?.loggedToday ?? false,
      unit: weight?.unit ?? "kg",
      kg: weight?.latest?.kg ?? null,
      startKg: weight?.latest?.kg ?? weight?.goal.targetKg ?? null,
    },
    work,
    workDone,
    moves,
    asks: asksFromNotices(feed?.notices ?? []),
    weekReview,
    question: openQuestionOf(notes),
    visited,
    unplanned: goals?.unplanned ?? null,
    quote,
    level,
    days: reward?.days ?? null,
    three: reward?.quests ?? [],
    fullTasks: reward?.fullTasks,
    chest: reward?.chest ?? null,
    trim: reward?.trim ?? null,
    collect: reward?.collect ?? null,
    perkWaits,
    emblemWaits,
    picksNew: picksNew(picks, jar.get(PICKS_COOKIE)?.value) ? picks : null,
    lastWeekMp,
    heavy,
    hardToday: mind !== null && mind.month.some((d) => d.day === day && d.hard),
    dropped,
    unmark,
    since: mind && sinceLine(mind.month, day, areaOf),
  };
  return (
    <>
      <FocusMode />
      <NowScreen key={day} data={data} nowIso={now.toISOString()} put={unmark ? askedAgain(kept, [HARD_CHECK]) : kept} settled={settled.wrote} lead={lead} />
    </>
  );
}
