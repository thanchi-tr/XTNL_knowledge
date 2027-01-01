/**
 * What the day's chest holds to keep, beside its amount: one function says what can come and how often, the draw uses it, and
 * the screen shows it. Pure: the rolls come in as numbers, the server makes them (chestKey parts 3, 4 and 5).
 *
 *   findOdds(s)          the kinds that can come now, each with its weight
 *   topicPool(s)         where an object can come from now, each topic with its weight
 *   nextOf(s, topic)     the objects of one topic that can come, all in one finish
 *   stepFind(s, topic)   what a paid step of a goal gives: no luck in it
 *   drawFind · drawOther the find, and the other one of a rare chest's two
 *   oddsView(s)          the same in percent, for "What can be inside"
 *
 * An object is of a topic really done: one of that day first, by how much and the main goal's most, then of the last 14 days,
 * then of any day. Inside a topic its five chest objects come first, then what is there comes again in stone, then in gold,
 * so a topic lasts for 21 finds. A topic never done comes only when nothing else is left, or, from the 15th chest on, in at
 * most 8 of 100 objects, and then it is a neighbour of one that was done. A shelf the user picked for the next object (the
 * Scout perk) goes before all of it; how often an object comes stays as it is.
 */
import type { Find, FindKind, FindOdds, Finish, ObjectId, Tally, TopicId } from "./collection-types";
import type { DayKey } from "./life-day";
import { NEAR, TOPIC_IDS, objectsOf, topicName, topicOfObject } from "./topics";

/** `objectNew`: of an object when only topics never done are left. */
export const FIND_WEIGHTS = { object: 60, objectNew: 25, line: 14, treat: 10, back: 8, boost: 8 } as const;
const KINDS: readonly FindKind[] = ["object", "line", "treat", "back", "boost"];
/** A topic's deeds of one day weigh at most this much, and the main goal's three times as much. */
export const TOPIC_CAP = 6;
export const MAIN_WEIGHT = 3;
export const RECENT_DAYS = 14;
/** Of the objects, from this chest on: a neighbour never done. */
export const NEAR_SHARE = 0.08;
/** The same once nothing of wood is left to find where the day was spent: new things keep coming between the finishes. */
export const NEAR_SHARE_FULL = 0.2;
export const NEAR_FROM = 15;
/** Finds between two boosts, treats waiting at a time, and the days before a thing is looked back on. */
export const BOOST_GAP = 5;
export const TREATS_OPEN = 3;
export const BACK_AFTER = 14;
export const BOOST_XP = 15;

export interface FindState {
  /** The chest's own day, not the day it is opened. */
  day: DayKey;
  /** Which chest this is, from 1. */
  chest: number;
  have: ReadonlyMap<ObjectId, Finish>;
  /** Both sides of every open choice: neither comes again until one is taken. */
  reserved: ReadonlySet<ObjectId>;
  /** Of the find before; both sides when it is an open choice. `lastTopics`: of the last object. */
  lastKinds: ReadonlySet<FindKind>;
  lastTopics: ReadonlySet<TopicId>;
  /** No find and no choice in any chest yet: an object, for sure. */
  first: boolean;
  tally: Tally;
  /** Quotes that can still come. `fits`: it suits the day. */
  lines: readonly { key: string; fits: boolean }[];
  treats: readonly { id: string; title?: string }[];
  treatsOpen: number;
  /** Due and never shown, oldest first. */
  backs: readonly { of: "place" | "step"; id: string }[];
  boost: "practice" | "move" | null;
  /** One waits to be paid. */
  boostOpen: boolean;
  sinceBoost: number;
  /** The shelf picked for the next object. Absent: none. */
  wish?: TopicId | null;
}

export function nextOf(s: Pick<FindState, "have" | "reserved">, topic: TopicId): { f: Finish; ids: readonly ObjectId[] } | null {
  const free = objectsOf(topic).filter((o) => !s.reserved.has(o.id));
  const missing = free.filter((o) => o.how === "chest" && !s.have.has(o.id));
  if (missing.length > 0) return { f: 1, ids: missing.map((o) => o.id) };
  for (const f of [2, 3] as const) {
    const ids = free.filter((o) => s.have.get(o.id) === f - 1).map((o) => o.id);
    if (ids.length > 0) return { f, ids };
  }
  return null;
}

/**
 * What a paid step of a goal gives, for sure and the same whoever asks: the next of the topic's five chest objects in wood,
 * then one that is there again in stone, then in gold, and with all five in gold the same of the nearest topics. Never one
 * that is won by doing, nor one that an open choice holds. Null: nothing is left to give.
 */
export function stepFind(s: Pick<FindState, "have" | "reserved">, topic: TopicId): { id: ObjectId; f: Finish } | null {
  for (const at of [topic, ...NEAR[topic]]) {
    const free = objectsOf(at).filter((o) => o.how === "chest" && !s.reserved.has(o.id));
    for (const f of [1, 2, 3] as const) {
      const o = free.find((x) => (s.have.get(x.id) ?? 0) === f - 1);
      if (o) return { id: o.id, f };
    }
  }
  return null;
}

export interface PoolTopic {
  id: TopicId;
  w: number;
  /** Never done. */
  fresh: boolean;
}
type Weighed = { id: TopicId; w: number }[];
const weighed = (d: Partial<Record<TopicId, number>>, of: (id: TopicId, n: number) => number = (_, n) => n): Weighed => TOPIC_IDS.flatMap((id) => ((d[id] ?? 0) > 0 ? [{ id, w: of(id, d[id]!) }] : []));
const done = (s: FindState, id: TopicId): boolean => (s.tally.deeds[id] ?? 0) > 0;

/**
 * The first step with anything left is the pool. Never the topic of the last object while another topic the user has done has
 * something: two of one shelf in a row are felt as the same reward. `not`: the topic of the choice's first one. A wished topic is the
 * whole pool, also twice in a row: that is what was asked for.
 */
export function topicPool(s: FindState, not: TopicId | null = null): PoolTopic[] {
  if (s.wish && s.wish !== not && done(s, s.wish) && nextOf(s, s.wish) !== null) return [{ id: s.wish, w: 1, fresh: false }];
  const open = (step: Weighed): Weighed => step.filter((x) => x.id !== not && nextOf(s, x.id) !== null);
  const steps = [weighed(s.tally.on(s.day), (id, n) => Math.min(TOPIC_CAP, n) * (id === s.tally.main ? MAIN_WEIGHT : 1)), weighed(s.tally.recent(s.day)), weighed(s.tally.deeds)];
  const near = open([...new Set<TopicId>(["path", ...TOPIC_IDS.filter((t) => done(s, t)).flatMap((t) => NEAR[t])])].filter((id) => !done(s, id)).map((id) => ({ id, w: 1 })));
  let same: Weighed = [];
  for (const step of steps) {
    const all = open(step);
    const other = all.filter((x) => !s.lastTopics.has(x.id));
    if (other.length === 0) {
      if (same.length === 0) same = all;
      continue;
    }
    return withNear(s, other, near);
  }
  // The same topic again rather than one never done.
  if (same.length > 0) return withNear(s, same, near);
  const rest = near.length > 0 ? near : open(TOPIC_IDS.map((id) => ({ id, w: 1 })));
  const other = rest.filter((x) => !s.lastTopics.has(x.id));
  return (other.length > 0 ? other : rest).map((x) => ({ ...x, fresh: true }));
}
function withNear(s: FindState, pool: Weighed, near: Weighed): PoolTopic[] {
  const known = pool.map((x) => ({ ...x, fresh: false }));
  const next = s.chest >= NEAR_FROM ? near.filter((x) => !s.lastTopics.has(x.id)) : [];
  if (next.length === 0) return known;
  const share = pool.every((x) => nextOf(s, x.id)?.f !== 1) ? NEAR_SHARE_FULL : NEAR_SHARE;
  const w = (pool.reduce((n, x) => n + x.w, 0) * share) / (1 - share) / next.length;
  return [...known, ...next.map((x) => ({ id: x.id, w, fresh: true }))];
}

/** Weights that add up to 1. Empty: the chest holds its amount alone. */
export function findOdds(s: FindState): { k: FindKind; w: number }[] {
  const pool = topicPool(s);
  if (s.first && pool.length > 0) return [{ k: "object", w: 1 }];
  const quiet = (k: FindKind) => !s.lastKinds.has(k);
  const w: Record<FindKind, number> = {
    object: pool.length === 0 ? 0 : pool.every((x) => x.fresh) ? FIND_WEIGHTS.objectNew : FIND_WEIGHTS.object,
    line: s.lines.length > 0 && quiet("line") ? FIND_WEIGHTS.line : 0,
    treat: s.treats.length > 0 && s.treatsOpen < TREATS_OPEN && quiet("treat") ? FIND_WEIGHTS.treat : 0,
    back: s.backs.length > 0 && quiet("back") ? FIND_WEIGHTS.back : 0,
    boost: s.boost !== null && !s.boostOpen && s.sinceBoost >= BOOST_GAP && quiet("boost") ? FIND_WEIGHTS.boost : 0,
  };
  const sum = KINDS.reduce((n, k) => n + w[k], 0);
  if (sum > 0) return KINDS.filter((k) => w[k] > 0).map((k) => ({ k, w: w[k] / sum }));
  // Only the kind of last time is left: again is better than nothing.
  const again: FindKind | null = s.lines.length > 0 ? "line" : s.backs.length > 0 ? "back" : s.treats.length > 0 && s.treatsOpen < TREATS_OPEN ? "treat" : null;
  return again ? [{ k: again, w: 1 }] : [];
}

/** `u` in [0, 1): the item it falls on, and how far into it (0 to 1 again), so one roll picks a topic and then its object. */
export function pickAt<T>(list: readonly { v: T; w: number }[], u: number): { v: T; rest: number } {
  let x = u * list.reduce((n, i) => n + i.w, 0);
  for (const i of list) {
    if (x < i.w) return { v: i.v, rest: i.w > 0 ? x / i.w : 0 };
    x -= i.w;
  }
  return { v: list[list.length - 1].v, rest: 0.999999 };
}
const oneOf = <T>(list: readonly T[], u: number): T => list[Math.min(list.length - 1, Math.floor(u * list.length))];

function drawObject(s: FindState, pool: readonly PoolTopic[], u: number): Find {
  const { v: topic, rest } = pickAt(pool.map((x) => ({ v: x.id, w: x.w })), u);
  const next = nextOf(s, topic)!;
  const id = oneOf(next.ids, rest);
  const there = objectsOf(topic).filter((o) => s.have.has(o.id)).length;
  return { k: "object", id, n: next.f === 1 ? there + 1 : there, ...(next.f === 1 ? {} : { f: next.f }) };
}
function drawLine(s: FindState, u: number): Find {
  const fits = s.lines.filter((l) => l.fits);
  return { k: "line", key: oneOf(fits.length > 0 ? fits : s.lines, u).key };
}
const drawTreat = (s: FindState, u: number): Find => {
  const t = oneOf(s.treats, u);
  return { k: "treat", id: t.id, ...(t.title === undefined ? {} : { title: t.title }) };
};

/** `u3` picks the kind, `u4` which one. Null: nothing is left to find. */
export function drawFind(s: FindState, u3: number, u4: number): Find | null {
  const odds = findOdds(s);
  if (odds.length === 0) return null;
  switch (pickAt(odds.map((o) => ({ v: o.k, w: o.w })), u3).v) {
    case "object":
      return drawObject(s, topicPool(s), u4);
    case "line":
      return drawLine(s, u4);
    case "treat":
      return drawTreat(s, u4);
    case "back":
      return { k: "back", ...s.backs[0] };
    case "boost":
      return { k: "boost", xp: BOOST_XP, on: s.boost! };
  }
}

/**
 * The other one of a rare chest's two: an object of another topic that was done; with none left a quote, then a treat. Null: no
 * choice, and the first is simply the find.
 */
export function drawOther(s: FindState, first: Find, u5: number): Find | null {
  const pool = topicPool(s, first.k === "object" ? topicOfObject(first.id) : null);
  if (pool.some((x) => !x.fresh)) return drawObject(s, pool, u5);
  if (first.k !== "line" && s.lines.length > 0) return drawLine(s, u5);
  if (first.k !== "treat" && s.treats.length > 0 && s.treatsOpen < TREATS_OPEN) return drawTreat(s, u5);
  return first.k !== "object" && pool.length > 0 ? drawObject(s, pool, u5) : null;
}

export function oddsView(s: FindState): FindOdds {
  const pool = topicPool(s);
  const sum = pool.reduce((n, x) => n + x.w, 0);
  return {
    kinds: findOdds(s).map((o) => ({ k: o.k, p: o.w * 100 })),
    topics: pool.map((x) => ({ id: x.id, name: topicName(x.id), p: (100 * x.w) / sum })).sort((a, b) => b.p - a.p),
    first: s.first,
  };
}
