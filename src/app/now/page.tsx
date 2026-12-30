import type { Metadata } from "next";
import "@/components/mind/mind.css";
import "@/components/workspace/review.css";
import "@/components/now/now.css";
import { cookies } from "next/headers";
import { after } from "next/server";
import { getCurrentUserId } from "@/lib/user";
import { todayKey } from "@/lib/life-day";
import { autoCompleteStudyTasks, loadTodayBoard, recordDayOpen } from "@/lib/tasks";
import { unrecordedStudyTasks } from "@/lib/today-board";
import { getDailyStreak } from "@/lib/streak";
import { loadNotifications } from "@/lib/notifications";
import { maybeMaintainLife, settleForStreak } from "@/lib/settlement";
import { settleMomentum } from "@/lib/momentum-server";
import { loadWeightView } from "@/lib/weight-server";
import { loadMindView } from "@/lib/mind-server";
import { loadDueWorkTasks, loadWorkDoneToday } from "@/lib/scheduled-tasks-server";
import { loadNowCards } from "@/lib/now-server";
import { loadOwnMovements } from "@/lib/training-server";
import { asksFromNotices } from "@/components/shell/shell-types";
import { mainGoalName } from "@/lib/goal-day-server";
import { FocusMode } from "@/components/shell/FocusMode";
import { weighInDueOf } from "@/components/today/due-elsewhere";
import { PUT_COOKIE, parsePut } from "@/components/now/now-model";
import { NowScreen, type NowData } from "@/components/now/NowScreen";

// The list turns on the clock (the 04:00 day edge) and on every tick: never statically cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Now" };

/**
 * The opening screen: one thing at a time, from the same board, cards, check-in and weigh-in the other pages show. It is
 * the first page of the day, so it does what Today does on opening, in the same order (today/page.tsx): the day's lazy
 * settling before the board is read, and the writes a render may owe after the response.
 */
export default async function NowPage() {
  const now = new Date();
  const userId = getCurrentUserId();
  const day = todayKey(now);
  const jar = await cookies();

  const settled = await settleMomentum(userId, day, { now });
  await settleForStreak(userId, now);

  const [board, cards, streak, feed, weight, mind, work, workDone, moves, goal] = await Promise.all([
    loadTodayBoard(userId, day, now),
    // No cards is better than no day: the rest of the screen still works, and says so.
    loadNowCards(userId, now).catch(() => null),
    getDailyStreak(userId),
    loadNotifications(userId, now).catch(() => null),
    loadWeightView(userId, now).catch(() => null),
    loadMindView(userId, now).catch(() => null),
    loadDueWorkTasks(userId, now).catch(() => []),
    loadWorkDoneToday(userId, now).catch(() => []),
    loadOwnMovements(userId).catch(() => []),
    mainGoalName(userId),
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

  const mindOpen = mind != null && mind.live && mind.ready && !mind.paused;
  const data: NowData = {
    board,
    cards: cards ?? { due: [], retries: [], dueTotal: 0, tomorrow: 0 },
    cardsFailed: cards === null,
    streak: streak.current,
    mood: { ask: mindOpen && mind.todayCount === 0, done: mindOpen && mind.todayCount > 0, goal },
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
  };
  return (
    <>
      <FocusMode />
      <NowScreen key={day} data={data} nowIso={now.toISOString()} put={parsePut(jar.get(PUT_COOKIE)?.value, day)} settled={settled.wrote} />
    </>
  );
}
