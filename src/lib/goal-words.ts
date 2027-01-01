/**
 * The words for how far the main goal is, said the same on Now, Today, Character and the goal's own page. Pure and
 * client-importable (scripts/goal-day-check.ts runs them). What the day's end says of it is goal-end.ts.
 *
 *   spanOf(minutes)            "1 h 20 min"
 *   practisedWords(f)          "1 h 20 min of 6 h practised"; null once the hours are in, or with none to do
 *   practiceLine(f)            the quiet line under a practice, before it is done: what is left until the test
 *   mainPracticeOf(view, key)  the main goal, when that task is its practice
 *   placeWords(g)              "Milestone 2 of 3", "Step 2 of 3"
 *   comesNext(g, minutes)      what comes next for it and the way there, for the goals page
 *   goalTickWords(t, paid)     what a practice just ticked did, with its XP: "Practised, 1 h 40 min of 6 h, +8 XP"
 *   goalTickLine(t, paid)      the same on one line of a phone, for Now
 *   passedWords(t)             a passed test: what is done, what it paid, what comes next, and the way there
 *   triedWords(t)              a test tried and not passed yet: what the try paid, and when the test comes back
 *   tryBeforeLine(xp)          the same said beforehand: "Trying pays 15 XP, even if you don't pass yet."
 *   payLine(pay)               "+80 XP, +12 MP", or that it was passed early
 *   payBeforeLine(pays)        the same said beforehand: "Passing pays 80 XP and 12 MP."
 *   paidIn(events)             the pay line of the moment a passed test just brought
 *   passedCountWords(g)        "1 of 3 milestones passed. 1 already known."
 *   goalMomentOf(view, …)      the moment a passed test plays and You › Moments keeps, as a draft
 *
 * The parts of a planned goal are milestones; a goal of the user's own has steps, and says so everywhere. One with no
 * steps written is its own only step: its rhythm ("20 min every day") stands where a number would.
 */
import type { CelebrationDraft } from "./celebration-detect";
import type { DayKey } from "./life-day";
import type { CelebrationEvent } from "./celebration-types";
import { comesWords, goalTaskOf, type GoalPays } from "./goal-day";
import type { GoalPay } from "./reward-types";
import { GOALS_PATH, goalHref, isOneStep, placeOf, rhythmWords, type GoalTick, type GoalView, type HeadStart, type MainGoal, type MainGoalView } from "./goal-view";

const plural = (n: number, one: string): string => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/** "1 h 20 min", "6 h", "0 min". */
export const spanOf = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  return [h > 0 && `${h} h`, (minutes % 60 > 0 || h === 0) && `${minutes % 60} min`].filter(Boolean).join(" ");
};

/** "2 practices fewer and 6.5% more XP: you reached “Speak Spanish” and you know Writing, 35% related." */
export const headWords = (h: HeadStart): string => `${h.fewer ? `${fewerWords(h.fewer)} and ` : ""}${sharePct(h.share)} more XP: ${h.why.join(" and ")}.`;
/** "4%", "2.5%". */
export const sharePct = (share: number): string => `${Math.round(share * 1000) / 10}%`;
export const fewerWords = (n: number): string => `${plural(n, "practice")} fewer`;

type Hours = Pick<MainGoal, "practised" | "needed">;
export type GoalFigures = Hours & Pick<MainGoal, "cards" | "test" | "today" | "earned">;

/** How much of the practice is in, 0 to 1, for a meter; null when the milestone asks for none. */
export const practisedShare = (f: Hours): number | null => (f.needed > 0 ? Math.min(1, f.practised / f.needed) : null);

/** Never "6 h 20 min of 6 h": once the hours are in it is null, and hoursDoneWords says so. */
export const practisedWords = (f: Hours): string | null => (f.needed > 0 && f.practised < f.needed ? `${spanOf(f.practised)} of ${spanOf(f.needed)} practised` : null);

const cardsToLearn = (n: number): string => `${plural(n, "card")} still to learn before the test`;
/** "The test is on Today", "The test comes tomorrow", or that it comes next when its day is not known yet. */
const testWords = (day: DayKey | null, today: DayKey): string => (day ? `The test ${comesWords(day, today)}` : "The test comes next");

/** The hours are in: what is left. Null before that. With no hours to do it says only what is left. */
export function hoursDoneWords(f: GoalFigures): string | null {
  if (f.practised < f.needed) return null;
  const left = f.cards.added - f.cards.learned;
  return `${f.needed > 0 ? "Hours done. " : ""}${left > 0 ? cardsToLearn(left) : testWords(f.test, f.today)}.`;
}

/** The main goal, when the task with this captureKey is the practice of the milestone it is on; else null. */
export function mainPracticeOf(view: MainGoalView | null | undefined, captureKey: string | null | undefined): MainGoal | null {
  const ref = goalTaskOf(captureKey);
  const g = view?.main;
  return g && ref?.kind === "p" && ref.goalId === g.id && ref.milestone === g.milestone?.key ? g : null;
}

/** Under a practice that is still to do: "1 h 20 min of 6 h practised. Then the test." */
export function practiceLine(f: GoalFigures): string {
  const said = practisedWords(f);
  if (!said) return hoursDoneWords(f) ?? "";
  return f.cards.learned < f.cards.added ? `${said}, ${cardsLearnedWords(f)}.` : `${said}. Then the test.`;
}

/** "Milestone 2 of 3", "Stage 1, milestone 2 of 4", "Step 2 of 3", "20 min every day"; empty with none under way. */
export const placeWords = (g: Pick<MainGoal, "milestone" | "stage" | "own">): string =>
  g.milestone && g.own ? (g.milestone.of === 1 ? rhythmWords(g.own) : `Step ${g.milestone.n} of ${g.milestone.of}`) : (g.milestone ? `${g.stage.of > 1 ? `Stage ${g.stage.n}, milestone` : "Milestone"} ${g.milestone.n} of ${g.milestone.of}` : "");

export interface NextWords {
  text: string;
  link: { label: string; href: string };
}
/**
 * What comes next for the main goal, and the one link that takes you there: the test before the practice, and what is on
 * your list today before what comes later. `minutes`: how long one practice is. Null when it has no part under way: where
 * it stands says it all.
 */
export function comesNext(g: MainGoal, minutes: number | null): NextWords | null {
  if (!g.milestone || g.finished) return null;
  const now = { label: "Go to Now", href: "/now" };
  const open = { label: "Open the goal", href: goalHref(g.id) };
  const onToday = (day: DayKey | null): boolean => day !== null && day <= g.today;
  if (onToday(g.test)) return { text: "The test is on your list today.", link: now };
  const cards = g.cards.added === 0 && g.cards.planned > 0 ? ` Its ${plural(g.cards.planned, "card")} ${g.cards.planned === 1 ? "is" : "are"} not added yet.` : "";
  if (onToday(g.practice)) return { text: `${minutes ? `${minutes} min of practice` : "The practice"} is on your list today.${cards}`, link: now };
  const later = g.test ? `The test ${comesWords(g.test, g.today)}.` : g.earned ? "The test comes next." : g.practice ? `The next practice ${comesWords(g.practice, g.today)}.` : "The practice is not in your day.";
  return { text: `${g.practisedToday ? "Practised today. " : ""}${later}${cards}`, link: open };
}

/** "8 of 12 cards learned"; null with no cards added. */
export const cardsLearnedWords = (f: Pick<MainGoal, "cards">): string | null => (f.cards.added > 0 ? `${f.cards.learned} of ${plural(f.cards.added, "card")} learned` : null);

/** "from today", "from tomorrow": the first day a task is on the list. Later than that is said as comesWords does. */
const onYourList = (day: DayKey, today: DayKey): string => {
  const w = comesWords(day, today);
  return w === "is on Today" ? "is on your list today" : w === "comes tomorrow" ? "is on your list from tomorrow" : w;
};

/**
 * What the line says after a practice was ticked, in place of the task's name. `paid`: what the tick paid as the caller
 * writes it ("+8 XP"), or null. Not for a passed test: that is passedWords.
 */
export function goalTickWords(t: GoalTick, paid: string | null): string {
  const xp = paid ? `, ${paid}` : "";
  if (t.practised < t.needed) return `Practised, ${spanOf(t.practised)} of ${spanOf(t.needed)}${xp}`;
  const lead = `${t.needed > 0 ? "Hours done" : "Practised"}${xp}`;
  if (t.cardsLeft > 0) return `${lead}. ${cardsToLearn(t.cardsLeft)}`;
  return t.testDay ? `${lead}. The test ${onYourList(t.testDay, t.today)}` : lead;
}

/** goalTickWords for a line that can't wrap: what comes next first, what it paid last. */
export function goalTickLine(t: GoalTick, paid: string | null): string {
  if (t.practised < t.needed) return goalTickWords(t, paid);
  const next = t.cardsLeft > 0 ? `. ${plural(t.cardsLeft, "card")} left to learn` : t.testDay ? `. The test ${comesWords(t.testDay, t.today).replace("is on Today", "is on your list")}` : "";
  return `${t.needed > 0 ? "Hours done" : "Practised"}${next}${paid ? `, ${paid}` : ""}`;
}

const xpWords = (xp: number): string => `${Math.round(xp * 10) / 10} XP`;

/** Null when it paid nothing and there is nothing to say of it: paid before, or it could not be paid. */
export function payLine(pay: GoalPay | null | undefined): string | null {
  if (!pay) return null;
  if (pay.early) return "Passed early, so no extra pay.";
  return [pay.xp > 0 && `+${xpWords(pay.xp)}`, pay.mp > 0 && `+${pay.mp} MP`].filter(Boolean).join(", ") || null;
}

/** Null when a try pays nothing today. */
export const tryBeforeLine = (xp: number | undefined): string | null => (xp ? `Trying pays ${xpWords(xp)}, even if you don't pass yet.` : null);

/** "Passing pays 80 XP and 12 MP.", with the practice it still waits for: "…, after 1 h of practice." */
export function payBeforeLine(pays: GoalPays | null | undefined): string | null {
  if (!pays || pays.xp <= 0) return null;
  return `Passing pays ${xpWords(pays.xp)}${pays.mp > 0 ? ` and ${pays.mp} MP` : ""}${pays.after > 0 ? `, after ${spanOf(pays.after)} of practice` : ""}.`;
}

export interface PassedWords {
  title: string;
  lines: string[];
  link: { label: string; href: string };
  /** What the milestone paid, on top of the tick (payLine says it); absent when nothing is said of it. */
  pay?: GoalPay;
  /** What a try paid: "+15 XP for trying". Absent when it paid nothing. Left out on a hard day, as the object of `pay` is. */
  earned?: string;
}

/** A test that was tried and did not pass yet (goal-try-server.ts). */
export interface Tried {
  goalId: string;
  /** The day the test comes back. */
  day: DayKey;
  today: DayKey;
  /** What the try paid, 0 when it paid nothing. */
  xp: number;
}
/** "The test comes back on Tuesday. Practise until then.": the same whether it paid or not. */
export function triedWords(t: Tried): PassedWords {
  return {
    title: "Not yet, and that is fine",
    lines: [`The test ${comesWords(t.day, t.today).replace(/^comes/, "comes back")}. Practise until then.`],
    link: { label: "Open the goal", href: goalHref(t.goalId) },
    ...(t.xp > 0 ? { earned: `+${xpWords(t.xp)} for trying` } : {}),
  };
}

const startsWords = (day: DayKey, today: DayKey): string => comesWords(day, today).replace(/^is on Today$/, "starts today").replace(/^comes/, "starts");

/** After a passed test. Null when this tick passed none. */
export function passedWords(t: GoalTick): PassedWords | null {
  const p = t.passed;
  if (!p) return null;
  const open = { label: "Open the goal", href: goalHref(t.id) };
  const pay = p.pay ? { pay: p.pay } : {};
  if (p.finished) return { title: `Goal reached: ${t.goal}`, lines: t.own ? (p.milestone.of > 1 ? ["Every step is done."] : []) : ["Every milestone is done."], link: { label: "Choose the next one", href: GOALS_PATH }, ...pay };
  if (p.planStage !== null) return { title: `Stage ${p.stage.n} of ${p.stage.of} done`, lines: [`Next: plan stage ${p.planStage}.`], link: open, ...pay };
  const lines = p.next
    ? [`Next: ${p.next.name}.${p.next.practice ? ` Its practice ${startsWords(p.next.practice, t.today)}.` : ""}`, ...(p.next.added || p.next.cards === 0 ? [] : [`Its ${plural(p.next.cards, "card")} ${p.next.cards === 1 ? "is" : "are"} not added yet.`])]
    : [];
  return { title: t.own ? `Step ${p.milestone.n} of ${p.milestone.of} done` : `Milestone ${p.milestone.n} of ${p.milestone.of} passed`, lines, link: open, ...pay };
}

/** "1 of 3 milestones passed. 1 already known." A goal in stages counts the milestones planned so far, and says so. "1 of 3 steps done.", and nothing for a goal that is its own only step. */
export function passedCountWords(g: Pick<MainGoal, "passed" | "known" | "planned" | "stage" | "own">): string {
  if (g.own) return g.planned > 1 ? `${g.passed} of ${plural(g.planned, "step")} done.` : "";
  const soFar = g.stage.of > 1 ? " so far" : "";
  return `${g.passed} of ${plural(g.planned, "milestone")} passed${soFar}.${g.known > 0 ? ` ${g.known} already known.` : ""}`;
}

/** `words`: the step's, when its place has a moment under other words already (goal-day-server.ts passStep). */
export const goalMomentKey = (goalId: string, milestone: string, words = ""): string => `goal-step:${goalId}:${milestone}${words && `:${shortHash(words)}`}`;
/** FNV-1a: a few letters that stand for the words in a key. */
const shortHash = (s: string): string => [...s].reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0, 2166136261).toString(36);

/** What a reached goal gives the next one (head-start.ts). Not said of one passed too early to count. */
export const HEAD_NEXT = "A goal related to it now gets a head start.";

/**
 * The Ascension a passed test plays: the milestone by name, or the goal itself when it was the last one. It states what
 * was practised and learned, then what the milestone paid (`pay`), never the tick's own XP. The object it gave is not in it: a
 * moment plays on a hard day too, and there no object is said. `helps`: a next goal close to it gets a head start from it. Null when that milestone is
 * not passed.
 */
export function goalMomentOf(g: GoalView, key: string, practised: number, pay: GoalPay | null = null, helps = false): CelebrationDraft | null {
  const at = placeOf(g, key);
  if (!at || at.m.state !== "done" || at.m.skipped) return null;
  const known = g.stages.some((s) => s.milestones?.some((m) => m.skipped));
  const place = g.own ? (isOneStep(g) ? null : `${at.n} of ${plural(at.of, "step")} done`) : at.stage.of > 1 ? `Stage ${at.stage.n}, milestone ${at.n} of ${at.of}` : known ? `Milestone ${at.n} of ${at.of}` : `${at.n} of ${plural(at.of, "milestone")} passed`;
  const did = [practised > 0 && `${spanOf(practised)} practised`, at.m.learned > 0 && `${plural(at.m.learned, "card")} learned`].filter((x): x is string => Boolean(x));
  const paid = payLine(pay);
  const what = g.finished ? "Goal reached" : g.own ? "Step done" : "Milestone passed";
  // A goal that is its own only step would say its name twice.
  const last = g.own && isOneStep(g) ? rhythmWords(g.own) : at.m.name;
  return {
    kind: "milestone",
    tier: 3,
    dedupeKey: goalMomentKey(g.id, key),
    facts: {
      eyebrow: what,
      kicker: what,
      title: g.finished ? g.goal : at.m.name,
      epithet: g.finished ? last : g.goal,
      lines: [...(place ? [place] : []), ...(did.length > 0 ? [did.join(", ")] : []), ...(helps && g.finished && pay && !pay.early ? [HEAD_NEXT] : []), ...(paid ? [paid] : [])],
      numeral: { from: at.n - 1, to: at.n },
      material: "gold",
      cause: g.own ? "You did it for real." : "You passed its test.",
      href: goalHref(g.id),
    },
    what: [],
    claims: [],
  };
}

/** What the milestone just passed paid, from its moment; null with no such moment, or one that says nothing of it. */
export function paidIn(events: readonly CelebrationEvent[]): string | null {
  const last = events.find((e) => e.dedupeKey?.startsWith("goal-step:"))?.facts.lines?.at(-1);
  return last && /^(\+\d|Passed early)/.test(last) ? last : null;
}
