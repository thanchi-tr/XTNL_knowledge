import type { Metadata } from "next";
import "@/components/train/train.css";
import { getCurrentUserId } from "@/lib/user";
import { loadExerciseView } from "@/lib/exercise-server";
import { loadLiftView } from "@/lib/training-server";
import { loadMomentum, settleMomentum } from "@/lib/momentum-server";
import type { DayMark } from "@/lib/exercise";
import { deleteExercise, deleteSession, logSession, logWalk } from "@/app/actions/exercise";
import {
  addLiftEntry,
  confirmLiftSet,
  createMovement,
  deleteLiftSet,
  discardLift,
  editLiftSet,
  finishLift,
  logLiftSet,
  readLift,
  removeLiftEntry,
  startLift,
} from "@/app/actions/training";
import { ExerciseCard } from "@/components/train/ExerciseCard";

// A session turns over with the life day (04:00) — never statically cache it.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Exercise" };

/** Today's day number, whether it has a deed and whether its body thing is done: for the word after a save. Null: not said. */
async function dayMarkOf(userId: string): Promise<DayMark | null> {
  try {
    const m = await loadMomentum(userId);
    return m.live ? { day: m.day, total: m.days.total, done: m.days.todayDone, body: m.quests.some((q) => q.slot === "BODY" && q.done) } : null;
  } catch (err) {
    console.error("Exercise: today's day number wasn't read; nothing is said about it.", err);
    return null;
  }
}

/**
 * Body › Exercise: log a session, this week's lines and the recent sessions. A walk pays BODY XP on a live day
 * (momentum.md §A.6); every other kind counts as a day done and pays none (health-2026-10-27.md D10-D13), and its "Counts
 * as" ticks the habit at its own price. Fails soft before the life_exercise_style migration (the card says saving needs
 * the database update) and, before strength_sets, offers walking only.
 *
 * Lift (D12, D14-D19): the set logger reads loadLiftView in the same wave (it fails soft to ready: false, and the card
 * then says the logger is next) and writes through actions/training.ts.
 *
 * Momentum's lazy writes on read (momentum.md §A.1: today's quest set, a past day's chest, a milestone or checkpoint)
 * run beside the read: settleMomentum returns at once before launch, never throws and is single flight per user.
 */
export default async function ExercisePage() {
  const userId = getCurrentUserId();
  const now = new Date();
  const [view, lift, mark] = await Promise.all([loadExerciseView(userId, now, { momentum: true }), loadLiftView(userId, now), dayMarkOf(userId), settleMomentum(userId)]);
  return (
    <div className="page cq-main">
      <ExerciseCard
        view={view}
        actions={{ logWalk, deleteExercise, logSession, deleteSession }}
        lift={lift}
        liftActions={{ startLift, addLiftEntry, removeLiftEntry, logLiftSet, confirmLiftSet, editLiftSet, deleteLiftSet, finishLift, discardLift, createMovement, readLift }}
        mark={mark}
        watchDay
      />
    </div>
  );
}
