/**
 * "Not yet" on a step's test: it was tried, and did not pass. The test leaves the list and comes back in a few days
 * (goal-day.ts notYetDay), its practice stays, and the try pays a little (goal-pay.ts payTry).
 *
 *   triedTestCore       from /now and from the goal's page. Sent twice, or from a second tab, it answers the same and moves
 *                       and pays nothing more
 *   undoTriedTestCore   the test stands where it stood, and what the try paid goes: it can be tried again today
 *
 * The XP is written first: a move that is refused takes it back, and one that was cut off is sent again and finds it.
 */
import { prisma } from "./prisma";
import { invalidateActivity } from "./activity";
import type { CelebrationEvent } from "./celebration-types";
import { nextDayOf, practisedOf, TASK } from "./goal-day-server";
import { goalTaskKey, notYetDay } from "./goal-day";
import { payTry } from "./goal-pay";
import { goalSaveFailed, type GoalResult } from "./goal-plan-server";
import type { Tried } from "./goal-words";
import { keyOfDateColumn, todayKey, type DayKey } from "./life-day";
import { TRACKS } from "./life-types";
import { tryRowKey } from "./momentum";
import { momentsAround, type MomentumDeps } from "./momentum-server";
import { rescheduleCore, undoMoveCore, type MoveStood } from "./tasks";

/** What Undo needs of a try: where the test stood, where it went, and the day it was paid on (null: it paid nothing). */
export interface TriedUndo {
  was: MoveStood;
  to: DayKey;
  paidOn: DayKey | null;
}
export type TriedTest = Tried & { undo: TriedUndo; celebrations: CelebrationEvent[] };

const TEST_GONE = "This test is not on your list any more.";
const NOTHING_DONE = { last: null, skipped: false } as const;
const day = (d: Date | null): DayKey | null => (d ? keyOfDateColumn(d) : null);

const tryRow = (userId: string, goalId: string, key: string, paidOn: DayKey) => ({ userId, source: "TRY", dedupeKey: tryRowKey(paidOn), sourceId: goalId, detail: key });
/** What today's row of this very step paid, 0 with none: an answer that was lost, or another tab, wrote it. `since`: a row older than that is another try's. */
const paidToday = async (userId: string, goalId: string, key: string, today: DayKey, since?: Date): Promise<number> =>
  (await prisma.activityEvent.findFirst({ where: { ...tryRow(userId, goalId, key, today), ...(since ? { occurredAt: { gte: since } } : {}) }, select: { xp: true } }))?.xp ?? 0;
/** The same try sent again comes within this. */
const RESENT_MS = 2 * 60_000;
async function takeBackTry(userId: string, goalId: string, key: string, paidOn: DayKey): Promise<void> {
  await prisma.activityEvent.deleteMany({ where: tryRow(userId, goalId, key, paidOn) });
  invalidateActivity({ source: "TRY" });
}

export async function triedTestCore(userId: string, goalId: string, key: string, now = new Date(), deps: MomentumDeps = {}): Promise<GoalResult<TriedTest>> {
  try {
    const today = todayKey(now);
    const [test, practice] = await Promise.all([
      prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "t"), archivedAt: null, completedAt: null }, select: { ...TASK, track: true, dueKind: true } }),
      prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "p") }, select: TASK }),
    ]);
    if (!test) return { ok: false, error: TEST_GONE };
    const stands = nextDayOf(test, now, NOTHING_DONE);
    if (stands !== null && stands > today) {
      // Sent before: an answer that was lost, or another tab. Where it stood is not known any more, so Undo brings it to today.
      const xp = await paidToday(userId, goalId, key, today);
      return { ok: true, value: { goalId, day: stands, today, xp, undo: { was: { dueDay: today, dueKind: "PLANNED", planDay: null }, to: stands, paidOn: xp > 0 ? today : null }, celebrations: [] } };
    }
    const { minutes } = await practisedOf(userId, practice ?? undefined, now);
    const track = TRACKS.find((t) => t === test.track) ?? "CRAFT";
    const paid = await momentsAround(userId, "tried test", async () => ({ ok: true, value: { xp: await payTry(userId, { goalId, key, practised: minutes }, track, now, deps) } }), (v) => v.xp > 0, { ...deps, now });
    const celebrations = paid.ok ? paid.value.celebrations : [];
    const xp = (paid.ok && paid.value.xp) || (await paidToday(userId, goalId, key, today, new Date(now.getTime() - RESENT_MS)));
    const to = notYetDay(test, today);
    const moved = await rescheduleCore(userId, test.id, to, now);
    if (!moved.ok) {
      if (xp > 0) await takeBackTry(userId, goalId, key, today);
      return moved;
    }
    const was: MoveStood = { dueDay: day(test.dueDay), dueKind: test.dueKind === "DEADLINE" || test.dueKind === "PLANNED" ? test.dueKind : null, planDay: day(test.planDay) };
    return { ok: true, value: { goalId, day: to, today, xp, undo: { was, to, paidOn: xp > 0 ? today : null }, celebrations } };
  } catch (err) {
    return goalSaveFailed("a tried test", err);
  }
}

export async function undoTriedTestCore(userId: string, goalId: string, key: string, undo: TriedUndo, now = new Date()): Promise<GoalResult> {
  try {
    const test = await prisma.taskTemplate.findFirst({ where: { userId, captureKey: goalTaskKey(goalId, key, "t"), archivedAt: null, completedAt: null }, select: TASK });
    if (!test) return { ok: false, error: TEST_GONE };
    const stands = nextDayOf(test, now, NOTHING_DONE);
    // Due already: an Undo whose answer was lost has moved it. What it paid goes all the same.
    if (stands !== null && stands > todayKey(now)) {
      const back = await undoMoveCore(userId, test.id, undo.was, now, undo.to);
      if (!back.ok) return back;
    }
    if (undo.paidOn !== null) await takeBackTry(userId, goalId, key, undo.paidOn);
    return { ok: true, value: null };
  } catch (err) {
    return goalSaveFailed("the undo of a tried test", err);
  }
}
