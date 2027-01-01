/**
 * How closely two topics are related, for the head start (head-start.ts): how much less effort someone who is good at one
 * needs to get good at the other, over both directions. 1 is the same topic, as a third language is to two.
 *
 *   kinOf(a, b)      0, or 0.2 to 1
 *   kinOfTopic(id)   the topics related to one, the closest first
 *
 * A judgement, not a measurement: on 2027-01-01 each of the 253 pairs was rated by three readings (published transfer
 * studies, shared parts, a teacher's view), the middle one taken and the table then read over once. Studies find that
 * little carries over between far fields, so most pairs are under 20: those share habits only, count as 0 and are not listed.
 */
import type { TopicId } from "./collection-types";
import { TOPIC_IDS } from "./topics";

/** In percent, each pair once. */
const KIN: Readonly<Record<number, readonly (readonly [TopicId, TopicId])[]>> = {
  55: [["science", "space"], ["science", "medicine"]],
  45: [["money", "business"], ["tech", "maths"], ["maths", "science"], ["making", "home"], ["mind", "calm"], ["strength", "sport"], ["running", "sport"]],
  40: [["money", "maths"], ["writing", "history"], ["art", "film"]],
  35: [["business", "mind"], ["medicine", "mind"], ["language", "writing"]],
  30: [["maths", "space"], ["science", "nature"], ["strength", "running"]],
  25: [["business", "writing"], ["making", "art"], ["writing", "film"]],
  20: [["tech", "science"], ["tech", "making"], ["science", "mind"], ["medicine", "strength"], ["mind", "history"], ["cooking", "home"], ["strength", "calm"], ["running", "places"]],
};
const BY_PAIR = new Map(Object.entries(KIN).flatMap(([pct, pairs]) => pairs.flatMap(([a, b]) => [[`${a} ${b}`, Number(pct) / 100] as const, [`${b} ${a}`, Number(pct) / 100] as const])));

/** "path" is where a goal goes whose words say nothing of a topic: two of those have nothing in common. */
export const kinOf = (a: TopicId, b: TopicId): number => (a === "path" || b === "path" ? 0 : a === b ? 1 : (BY_PAIR.get(`${a} ${b}`) ?? 0));
export const kinOfTopic = (id: TopicId): { id: TopicId; kin: number }[] =>
  TOPIC_IDS.flatMap((o) => (o !== id && kinOf(id, o) > 0 ? [{ id: o, kin: kinOf(id, o) }] : [])).sort((a, b) => b.kin - a.kin);
