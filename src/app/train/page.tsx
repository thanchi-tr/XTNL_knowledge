import type { Metadata } from "next";
import "@/components/train/train.css";
import { getCurrentUserId } from "@/lib/user";
import { todayKey } from "@/lib/life-day";
import { loadWeightView } from "@/lib/weight-server";
import { loadExerciseView } from "@/lib/exercise-server";
import { deleteWeight, logWeight, setWeightGoal } from "@/app/actions/weight";
import { Button } from "@/components/ui/Button";
import { WeightCard } from "@/components/train/WeightCard";
import { LoadFailed } from "@/components/train/LoadAgain";
import { SessionWeekSummary, lastSessionLine } from "@/components/train/ExerciseWeek";

// A weigh-in and a walk turn over with the life day (04:00) — never statically cache it.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Body" };

/**
 * Body: exercise, then weight. Each is a title, its last entry in one line and one thing to do: "Log exercise" opens
 * Body › Exercise, and the weight's own field is on the page. A week with nothing in it is one line, never a figure of 0.
 * Both reads are cached per life day and fail soft (the empty views) before their migrations; a read that failed says so,
 * with Try again.
 */
export default async function TrainPage() {
  const now = new Date();
  const userId = getCurrentUserId();
  const today = todayKey(now);
  // One wave; each fails soft to its empty view when its tables are missing.
  const [view, done] = await Promise.all([loadWeightView(userId, now), loadExerciseView(userId, now)]);
  const last = lastSessionLine(done.sessions, today);

  return (
    <div className="page cq-main">
      <div className="wt-two">
        <section className="wt-ex-card" aria-labelledby="train-ex-h">
          <h2 id="train-ex-h" className="t-eyebrow wt-eyebrow">
            Exercise
          </h2>
          {done.failed ? (
            <LoadFailed what="sessions" retry />
          ) : (
            <div className="wt-head">
              {last && <p className="wt-last">{last}</p>}
              <SessionWeekSummary sessions={done.sessions} today={today} />
            </div>
          )}
          <Button variant="primary" className="wt-log" href="/train/exercise" icon="train">
            Log exercise
          </Button>
        </section>
        <WeightCard view={view} today={today} actions={{ logWeight, deleteWeight, setWeightGoal }} watchDay />
      </div>
    </div>
  );
}
