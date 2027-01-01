/**
 * The main goal at the day's end (components/now/NowRewards.tsx EndGoal): what stands over the XP. Pure and
 * client-importable (scripts/goal-day-check.ts runs it).
 *
 *   practicesOf(f)         the practices done and in all, counted from the minutes: 3 of 8
 *   endGoalOf(g, …)        its name, the step under way, the bar with today's piece, and one line; null when there is
 *                          nothing to show
 *
 * A day without practice shows where things stand and never says that it was missed. A hard day shows only what was done.
 */
import type { DayKey } from "./life-day";
import { comesWords } from "./goal-day";
import type { MainGoal } from "./goal-view";
import { cardsLearnedWords, placeWords, practiceLine, practisedShare, practisedWords, spanOf } from "./goal-words";

const cardsOf = (n: number): string => `${n} ${n === 1 ? "card" : "cards"}`;

/**
 * How many practices are behind it, of how many. It counts what is still left and takes that off, so a part of one is
 * never called done. Null when one practice has no length, or none is asked for.
 */
export function practicesOf(f: Pick<MainGoal, "practised" | "needed" | "each">): { done: number; of: number } | null {
  if (!f.each || f.needed <= 0) return null;
  const of = Math.ceil(f.needed / f.each - 1e-9);
  return { done: of - Math.max(0, Math.ceil((f.needed - f.practised) / f.each - 1e-9)), of };
}

/** What was ticked on this screen and is not in the page's own figures yet (now-model.ts goalAheadOf). */
export interface GoalAhead {
  minutes: number;
  /** Of those, today's: yesterday's row can be ticked too. */
  today: number;
  /** The step's own test was ticked: what comes after it is not known yet. */
  tested: boolean;
}
export const NOTHING_AHEAD: GoalAhead = { minutes: 0, today: 0, tested: false };

export interface EndGoalShow {
  id: string;
  /** Where it leads, when that is not its own page. */
  href?: string;
  /** The goal, in the user's own words. */
  name: string;
  /** "Milestone 2 of 3: Hang for 30 s"; null when the goal is its own only step, and once it is reached. */
  step: string | null;
  /** 0 to 1: how far it was before today, and now. Null with nothing to measure. */
  bar: { before: number; now: number } | null;
  line: string;
}

/** `today`: the day on screen. What the goal says of its own day counts only when that is the same one. */
export function endGoalOf(g: MainGoal, { ahead = NOTHING_AHEAD, hard = false, today = g.today }: { ahead?: GoalAhead; hard?: boolean; today?: DayKey } = {}): EndGoalShow | null {
  const same = g.today === today;
  const passed = same ? (g.passedToday ?? null) : null;
  const show = (step: string | null, bar: EndGoalShow["bar"], line: string): EndGoalShow => ({ id: g.id, name: g.goal, step, bar, line });
  const full = { before: 1, now: 1 };
  if (g.finished) return passed ? show(null, full, "You reached it today.") : null;
  if (passed) {
    const next = g.milestone ? g.milestone.name : `plan stage ${passed.stage.n + 1}`;
    return show(`${placeWords({ milestone: { key: "", ...passed }, stage: passed.stage, own: g.own })}: ${passed.name}`, full, `${g.own ? "Done" : "Passed"} today.${hard ? "" : ` Next: ${next}.`}`);
  }
  const todays = (same ? (g.todayMinutes ?? 0) : 0) + ahead.today;
  if (hard && todays === 0 && !(same && g.practisedToday)) return null;
  // Nothing under way: the next stage waits to be planned, and that is all there is to say.
  if (!g.milestone) return g.standing && !hard ? show(null, null, `${g.standing}.`) : null;

  const now = { ...g, practised: g.practised + ahead.minutes };
  const step = g.own && g.milestone.of === 1 ? null : `${placeWords(g)}: ${g.milestone.name}`;
  const share = practisedShare(now);
  const left = Math.max(0, g.cards.added - g.cards.learned);
  const test = g.test ? `The test ${comesWords(g.test, g.today).replace("is on Today", "is on your list today")}.` : "The test comes next.";
  const say = (did: string, then: string): string => [did, hard || ahead.tested ? "" : then].filter(Boolean).join(" ");
  // No practice asked: its cards are the way, and what was learned today is not on this page.
  if (share === null) {
    const learned = g.cards.added > 0 ? Math.min(1, g.cards.learned / g.cards.added) : null;
    const line = left > 0 ? say(`${cardsLearnedWords(g)}.`, "Then the test.") : say(g.cards.added > 0 ? "Cards learned." : "", test);
    return line ? show(step, learned === null ? null : { before: learned, now: learned }, line) : null;
  }

  const before = practisedShare({ ...now, practised: Math.max(0, now.practised - todays) }) ?? 0;
  const count = practicesOf(now);
  // Today's minutes are said when the count alone would look as if nothing had been done.
  const unmoved = todays > 0 && count !== null && practicesOf({ ...now, practised: now.practised - todays })?.done === count.done;
  const did = unmoved ? `${spanOf(todays)} today. ` : "";
  const line = (): string => {
    if (now.practised >= g.needed) return say(count === null ? "Hours done." : count.of === 1 ? "Practice done." : `All ${count.of} practices done.`, left > 0 ? `${cardsOf(left)} to learn, then the test.` : test);
    if (count === null) return hard || ahead.tested ? `${practisedWords(now)}.` : practiceLine(now);
    // None whole yet: what is asked, never "0 of 8".
    if (count.done === 0) return hard || ahead.tested ? did.trim() || "Practised today." : `${did}${count.of === 1 ? "One practice" : `${count.of} practices`}${left > 0 ? ` and ${cardsOf(left)}` : ""}, then the test.`;
    const words = `${did}${count.done} of ${count.of} practices done`;
    return hard || ahead.tested ? `${words}.` : left > 0 ? `${words}, ${cardsLearnedWords(g)}.` : `${words}. Then the test.`;
  };
  return show(step, { before, now: share }, line());
}
