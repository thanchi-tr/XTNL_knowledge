/**
 * A gift for every fifth level: one certain thing out of two or three, chosen by the user. Objects of the shelves most is done
 * for, or one guard for the cards (free-emblems.ts), which is offered only to who has a card it can guard. Pure; for the
 * server only, as topics.ts is.
 *
 *   giftsLeft(level, held)     how many are still to choose: a free emblem of before counts as its level's gift
 *   giftLevel(held)            the level the next one is for
 *   giftOffer(ground)          what there is to choose from; empty while the counts can't be read or nothing was done yet
 *   planGift(code, level, g)   what a pick of an object writes, or why it can't: decided from the rows read under the lock
 *
 * The object is one COLLECT row under giftKey(level): its id and its finish, no XP and no MP. What was given is never given
 * again in the same finish, by a gift or by a chest.
 */
import type { CollectFacts, Find, FindShow, Finish, ObjectId, Tally, TopicId } from "./collection-types";
import { showOf, wishTopics, type Won } from "./collection";
import { nextOf } from "./finds";
import { NO_PICK_LEFT, NOT_ON_OFFER, emblemOffer, giftLevelAt } from "./free-emblems";
import { picksOf } from "./level";
import type { DayKey } from "./life-day";
import type { EmblemOffer } from "./reward-types";
import { objectById, objectsOf } from "./topics";

/** Objects beside a guard, and without one. */
const BESIDE_GUARD = 2;
const ALONE = 3;
/** A card under this level has none to lose, so nothing guards it yet. */
export const GUARD_FROM_LEVEL = 2;

/** What a gift is decided from. */
export interface GiftGround {
  today: DayKey;
  won: Won;
  /** Null: what was done could not be read. Then nothing is offered, and the gift waits. */
  facts: CollectFacts | null;
  tally: Tally;
  ownedCodes: readonly string[];
  freeCodes: readonly string[];
  /** A card of GUARD_FROM_LEVEL or more is there. */
  cards: boolean;
}
type Taken = { freeCodes: readonly string[]; won: Pick<Won, "gifts"> };

export const giftsLeft = (level: number, h: Taken): number => Math.max(0, picksOf(level) - h.freeCodes.length - h.won.gifts.length);
export const giftLevel = (h: Taken): number => giftLevelAt(h.freeCodes.length, h.won.gifts.map((g) => g.level));

/**
 * The objects: one of each shelf, the most done first, then a second of each. What each shelf has next is what a chest would
 * bring (finds.ts nextOf). Never the last gift's own object: asked for twice, a pick would else give it in stone at once.
 */
function objectsFor({ won, tally }: Pick<GiftGround, "won" | "tally">, most: number): Find[] {
  const reserved = new Set<ObjectId>([...won.reserved, ...won.gifts.slice(-1).map((g) => g.id)]);
  const have = new Map<ObjectId, Finish>([...won.objects].map(([id, o]) => [id, o.finish]));
  const shelves: TopicId[] = wishTopics(won, tally);
  const out: Find[] = [];
  for (let found = true; found && out.length < most; ) {
    found = false;
    for (const topic of shelves) {
      const next = out.length < most ? nextOf({ have, reserved }, topic) : null;
      if (!next) continue;
      found = true;
      const id = next.ids[0];
      const there = objectsOf(topic).filter((o) => have.has(o.id)).length;
      reserved.add(id);
      out.push({ k: "object", id, n: next.f === 1 ? there + 1 : there, ...(next.f === 1 ? {} : { f: next.f }) });
    }
  }
  return out;
}

/** An object is carried by its id as the code; `show` is how it is drawn. A guard has none. */
const offerOf = (show: FindShow): EmblemOffer => ({ code: show.id, name: show.title, says: show.text ?? "", replaces: null, show });

export function giftOffer(g: GiftGround): EmblemOffer[] {
  if (!g.facts) return [];
  const guard = g.cards ? emblemOffer(g).slice(0, 1) : [];
  const objects = objectsFor(g, guard.length > 0 ? BESIDE_GUARD : ALONE).flatMap((f) => showOf(f, g.won, g.facts, g.tally, g.today) ?? []);
  return [...objects.map(offerOf), ...guard];
}

export const isGiftObject = (code: string): boolean => objectById(code) !== null;
export const GIFT_UNREAD = "Your shelves didn't load. Try again in a moment.";

export type GiftPlan = { ok: true; duplicate: boolean; level: number; finish: Finish; left: number; show: FindShow } | { ok: false; error: string };

/** A pick of an object against the rows as they are. The same one twice (a double tap, a second tab) is the first one's result. */
export function planGift(code: ObjectId, level: number, g: GiftGround): GiftPlan {
  const left = giftsLeft(level, g);
  const last = g.won.gifts.at(-1);
  if (last?.id === code) {
    const finish = g.won.objects.get(code)?.finish ?? 1;
    const show = showOf({ k: "object", id: code, n: 0, ...(finish === 1 ? {} : { f: finish }) }, g.won, g.facts, g.tally, g.today);
    if (show) return { ok: true, duplicate: true, level: last.level, finish, left, show };
  }
  if (left < 1) return { ok: false, error: NO_PICK_LEFT };
  if (!g.facts) return { ok: false, error: GIFT_UNREAD };
  const offer = giftOffer(g).find((o) => o.code === code);
  if (!offer?.show) return { ok: false, error: NOT_ON_OFFER };
  return { ok: true, duplicate: false, level: giftLevel(g), finish: offer.show.finish ?? 1, left: left - 1, show: offer.show };
}
