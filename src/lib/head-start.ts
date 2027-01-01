/**
 * The head start: what you reached already makes a goal close to it a little easier, as a third language comes easier to
 * someone who speaks two. Pure, for the server only as topics.ts is (head-start-server.ts reads what it needs).
 *
 *   headOf(topic, deeds, reached)        a goal of `topic` with these things behind it: its share, and what gives it
 *   headOfGoal(goal, facts, …)           the same for one goal: what was done for the goal itself never helps it
 *   reachedOf(facts, keys, …)            the goals that are finished now, with the practice of their last step done
 *
 * A point for each goal reached, and one each for 120 and 300 things done in a topic, times how closely that topic is related
 * to the goal's (topic-kin.ts): whole for the same topic, 0.45 from running to sport, none from music to maths. Each next
 * point adds less than the one before: 4, 6.5, 8, 8.5, 9%, never more than 10. The share comes off the goal's practices, in whole ones (goal-day.ts withHead), and goes on top of
 * their XP. The test stays as it is, and nothing a chest gave counts.
 */
import { tallyOf } from "./collection";
import type { CollectFacts, Tally, TopicChoices, TopicId } from "./collection-types";
import { marksOf, parseKey, type HeadStart } from "./goal-view";
import { goalWorkOf } from "./goal-day";
import type { DayKey } from "./life-day";
import { GOAL_LINEAGE, checkpointRowKey, milestoneRowKey } from "./momentum";
import { kinOf } from "./topic-kin";
import { RANK_AT, TOPIC_IDS, topicName, topicOfGoal } from "./topics";

export const HEAD_MOST = 0.1;
const HEAD_LEFT = 0.6;
/** The things done in one topic that count as knowing it: its last two ranks. */
export const HEAD_DEEDS: readonly number[] = RANK_AT.slice(-2);
const NAMED = 2;

/** In half percents, as it is said: fine enough for a topic's relation to show. */
export const headShare = (points: number): number => Math.min(HEAD_MOST, Math.round(200 * HEAD_MOST * (1 - HEAD_LEFT ** points)) / 200);

/** "you reached “Run 5 km”, 45% related": of the same topic it goes without saying. */
const related = (kin: number): string => (kin < 1 ? `, ${Math.round(kin * 100)}% related` : "");

export interface Reached {
  id: string;
  goal: string;
  topic: TopicId;
}
export function headOf(topic: TopicId, deeds: Partial<Record<TopicId, number>>, reached: readonly Reached[]): HeadStart | null {
  const why = [
    ...reached.map((g) => ({ n: kinOf(topic, g.topic), text: `you reached “${g.goal}”${related(kinOf(topic, g.topic))}` })),
    ...TOPIC_IDS.map((id) => ({ n: kinOf(topic, id) * HEAD_DEEDS.filter((at) => (deeds[id] ?? 0) >= at).length, text: `you know ${topicName(id)}${related(kinOf(topic, id))}` })),
  ].filter((x) => x.n > 0);
  const share = headShare(why.reduce((n, x) => n + x.n, 0));
  return share > 0 ? { share, why: why.sort((a, b) => b.n - a.n).slice(0, NAMED).map((x) => x.text) } : null;
}

const lastPlace = (a: string, b: string): number => parseKey(b)!.stage - parseKey(a)!.stage || parseKey(b)!.milestone - parseKey(a)!.milestone;
/**
 * Finished now, so one taken back gives nothing until it is done again; and the last step that was not already known was
 * paid, in either way (goal-pay.ts): passed too early for that, its practice was not done. `keys`: the ledger's.
 */
export const reachedOf = (f: Pick<CollectFacts, "goals">, keys: ReadonlySet<string | null>, choices: TopicChoices): Reached[] =>
  f.goals.flatMap((g) => {
    if (!g.finished) return [];
    const last = g.last ?? Object.entries(marksOf(g)).filter(([k, m]) => parseKey(k) && m?.passedAt && !m.skipped).map(([k]) => k).sort(lastPlace)[0];
    const at = `${GOAL_LINEAGE}${g.id}.${last}`;
    return last && (keys.has(milestoneRowKey(at)) || keys.has(checkpointRowKey(at))) ? [{ id: g.id, goal: g.goal, topic: topicOfGoal(g, choices) }] : [];
  });

export function headOfGoal(id: string, f: CollectFacts, today: DayKey, keys: ReadonlySet<string | null>, choices: TopicChoices): HeadStart | null {
  const g = f.goals.find((x) => x.id === id);
  if (!g) return null;
  // Its own practice, by hand or as a run or a lift, and its own cards: a goal does not help itself.
  const others: CollectFacts = { ...f, tasks: f.tasks.filter((t) => goalWorkOf(t.key)?.goalId !== id), cards: f.cards.filter((c) => c.fieldId === null || c.fieldId !== g.fieldId), sessions: f.sessions.filter((s) => s.goal !== id) };
  return headOf(topicOfGoal(g, choices), tallyOf(others, today, choices).deeds, reachedOf(f, keys, choices).filter((r) => r.id !== id));
}
/** What a new goal of each topic would start with, where that is anything. */
export function headsByTopic(f: Pick<CollectFacts, "goals">, t: Pick<Tally, "deeds">, keys: readonly (string | null)[], choices: TopicChoices): Partial<Record<TopicId, number>> {
  const reached = reachedOf(f, new Set(keys), choices);
  return Object.fromEntries(TOPIC_IDS.flatMap((id) => { const h = headOf(id, t.deeds, reached); return h ? [[id, h.share]] : []; }));
}
