/**
 * When a card comes back, read from its own schedule before it is rated (server only: it runs srs.ts's own plan, so the
 * day under "Got it" is the day the write will set). Levels 5 to 8 are spread by up to a quarter either way when they
 * are written (xp.ts ideaIntervalDays), so for those no day is promised, only about how long.
 */
import { lapseData, missKindOf, passPlanOf, restoredLevelOf, type ReviewIdea } from "@/lib/srs";
import { riseBaseIntervalDays } from "@/lib/xp";
import { REACH_STRIKE_LIMIT } from "@/lib/roadmap-types";
import { dayKeyOf, type DayKey } from "@/lib/life-day";
import type { BackOfCard } from "@/components/workspace/card-back";

export type ReturnIdea = Pick<ReviewIdea, "id" | "level" | "cleanStreak" | "cycleMissed" | "ease" | "failedAttempts" | "dueDate" | "lapseDay" | "graceEndsAt">;
export interface ReturnRules {
  intervalMultiplier: number;
  graceExtraDays: number;
  extraStrikes: number;
}

const DAY_MS = 86_400_000;

function passReturn(idea: ReturnIdea, now: Date, rules: ReturnRules, late = false): { day: DayKey | null; about: number | null } {
  const plan = passPlanOf(idea, now, rules.intervalMultiplier, rules.graceExtraDays, late);
  const spread = plan.step.kind === "up" && plan.step.levelAfter >= 5 && plan.step.levelAfter <= 8;
  return spread ? { day: null, about: riseBaseIntervalDays(plan.step, rules.intervalMultiplier, plan.ease) } : { day: dayKeyOf(plan.dueDate), about: null };
}

export function returnsOf(idea: ReturnIdea, forgotten: readonly string[], now: Date, rules: ReturnRules, runs: readonly Date[] | null = null): Pick<BackOfCard, "gotDay" | "gotAbout" | "againDay"> {
  // A right answer first gets back the levels the nightly job took (srs.ts applyReviewResult).
  const level = restoredLevelOf(idea, forgotten);
  const got = passReturn({ ...idea, level }, now, rules, level > idea.level);
  // After a "Not yet": the card as the day's lapse leaves it, then relearned.
  const kind = missKindOf(idea, now, REACH_STRIKE_LIMIT + rules.extraStrikes, runs, rules.graceExtraDays);
  const lapsedTo = (after: number): ReturnIdea => ({ ...idea, ...lapseData(idea, now, after), level: after, dueDate: new Date(now.getTime() + DAY_MS) });
  const held = passReturn(kind === "retry" ? idea : lapsedTo(idea.level), now, rules).day;
  // A miss that costs a level may be held by a ward instead: a day is given only when both agree.
  const again = kind === "degrade" && passReturn(lapsedTo(Math.max(1, idea.level - 1)), now, rules).day !== held ? null : held;
  return { gotDay: got.day, gotAbout: got.about, againDay: again };
}
