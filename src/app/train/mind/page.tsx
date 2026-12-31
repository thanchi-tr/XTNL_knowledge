import type { Metadata } from "next";
import "@/components/mind/mind.css";
import { getCurrentUserId } from "@/lib/user";
import { countChecks, loadMindView } from "@/lib/mind-server";
import { mainGoalPath } from "@/lib/mind-goal";
import { loadMovedDays } from "@/lib/mind-moved";
import { quoteDaysOf } from "@/lib/quotes";
import { loadQuotes } from "@/lib/quotes-server";
import { deleteAllChecks, deleteCheck, dismissLowPattern, loadOlderChecks, pauseChecks } from "@/app/actions/mind";
import { checkUp, markQuote } from "@/app/actions/quotes";
import { MindCard, MindOff } from "@/components/mind/MindCard";
import { DayTurn } from "@/components/train/DayTurn";
import { LoadAgain } from "@/components/train/LoadAgain";
import { todayKey } from "@/lib/life-day";

// A check-in turns over with the life day (04:00), and the view is the user's own rows — never statically cache it.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Mind" };

/**
 * Body › Mind (health-2026-10-27.md D1, D3, D8, D23): the check-in's home — "Check in" (the sheet: the grid, life, the
 * goal, stress, a word, tags; then a quote that fits, checkUp), "Need to talk? Lifeline 13 11 14" always, the low-pattern
 * card when it holds, "How you've been" (the last 30 days: the picture, one sentence, the picked day and its quote), the
 * way to the quotes, then two folds: every check-in in words with its own Delete, and Pause and Delete all. The goal
 * question is worded by whether a main goal is set, and the sentence about the goal leads to it (mainGoalPath).
 *
 * One wave: the view, the goal, the days with a session of movement and the quotes start together. The last three only
 * add to the picture, and each fails to nothing.
 *
 * The server decides whether check-ins are open: loadMindView computes mindOn(today) from MIND_LAUNCH_DAY (null in
 * code; XTNL_MIND_LAUNCH_DAY outside production, the rehearsal server) and, while it is off, reads nothing and answers
 * live: false — the page then says that check-ins arrive with the next update, and reads only how many are stored
 * (countChecks: a count, never a value), so any kept from before (a rolled-back switch, a rehearsal server's rows) can
 * still be removed with "Delete all check-ups". A missing table reads as ready: false and the card says so; a failed
 * read says it couldn't load, with Try again. The reads are cached under 'mind'; every write invalidates them. A record, never a
 * reward: nothing here pays, and nothing in the economy reads it.
 */
export default async function MindPage() {
  const now = new Date();
  const userId = getCurrentUserId();
  const [view, goal, moved, quotes] = await Promise.all([loadMindView(userId, now), mainGoalPath(userId), loadMovedDays(userId, now), loadQuotes(userId)]);
  const stored = view.live ? 0 : await countChecks(userId);
  return (
    <div className="page narrow cq-main mind-page">
      {/* Left open past 04:00 the page asks for the new day; a check-in half made stays (it is dated when it is saved). */}
      <DayTurn day={todayKey(now)} />
      <div className="mind-stack">
        {view.live ? (
          <MindCard
            view={view}
            hasGoal={goal.set}
            goalHref={goal.href}
            quotes={quoteDaysOf(quotes)}
            moved={moved}
            actions={{ logCheck: checkUp, markQuote, deleteCheck, deleteAllChecks, pauseChecks, dismissLowPattern, loadOlderChecks }}
            retry={<LoadAgain />}
          />
        ) : (
          <MindOff stored={stored} deleteAllChecks={deleteAllChecks} />
        )}
      </div>
    </div>
  );
}
