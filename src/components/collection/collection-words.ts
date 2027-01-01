/**
 * What the collection says, as pure rules. Nothing here counts what is not there: a missing piece says how it comes, and
 * no word says that something was missed.
 *
 *   countsOf(view)            how many objects, in how many topics
 *   collectionWords(counts)   the same in words, for a row that leads here: "14 objects on 5 shelves"
 *   rankLine(shelf)           "Soloist at 40. Now 32."; null at the last rank and when the counts didn't load
 *   pieceHow(piece, shelf)    what a missing piece asks for, a line each
 *   foundWords(piece)         "Found 12 January 2027", "Won 3 March 2027"
 *   pieceSays(piece, shelf)   the cell for a screen reader
 *   boostWords(boost)         the boost that waits
 *   wishLine(wish)            under "Next object from": when it counts, or when the next pick is
 */
import type { CollectionView, Finish, PieceView, ShelfView, TopicId } from "@/lib/collection-types";
import { sharePct } from "@/lib/goal-words";
import type { DayKey } from "@/lib/life-day";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** With its year: a collection is kept for years. */
export function dateWords(day: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
export function countsOf(view: Pick<CollectionView, "shelves">): { objects: number; topics: number } {
  return { objects: view.shelves.reduce((n, s) => n + s.have, 0), topics: view.shelves.filter((s) => s.have > 0).length };
}
export const collectionWords = (c: { objects: number; topics: number }): string => `${many(c.objects, "object")} on ${many(c.topics, "shelf", "shelves")}`;
export const countWords = (s: Pick<ShelfView, "have" | "pieces" | "full">): string => (s.full ? "Full" : `${s.have} of ${s.pieces.length}`);

/** A pick never counts for a chest of the day it is made. */
export const WISH_AFTER = "It counts from tomorrow's chest.";
export function wishLine(wish: NonNullable<CollectionView["wish"]>): string | null {
  if (wish.came) return `A chest held an object from ${wish.came.name}, as you picked. Pick again on Monday.`;
  if (wish.topics.length < 2) return "Once two shelves have something done, you pick where your next object comes from.";
  return wish.topic && wish.tomorrow ? WISH_AFTER : null;
}

export const FINISHES: readonly Finish[] = [1, 2, 3];
export const FINISH_WORD: Readonly<Record<Finish, string>> = { 1: "Rare wood", 2: "Polished stone", 3: "Solid gold" };

export const rankLine = (s: Pick<ShelfView, "nextRank" | "deeds">, partial: boolean): string | null => (partial || !s.nextRank ? null : `${s.nextRank.name} at ${s.nextRank.at}. Now ${s.deeds}.`);

/** A goal of this topic is a little easier for what was done (head-start.ts), here or in a related topic. */
export const headLine = (s: Pick<ShelfView, "head" | "name">): string => `A new goal in ${s.name} gets a ${sharePct(s.head)} head start.`;
export const kinLine = (s: Pick<ShelfView, "kin">): string => `Related: ${s.kin.map((k) => `${k.name} ${k.pct}%`).join(", ")}.`;

/** What one thing done is; two topics have one more way of their own. */
const ALSO: Partial<Record<TopicId, string>> = { places: " A new place counts three." };
export const deedWords = (topic: TopicId): string => `A task counts one for each 20 minutes, up to four. Ten minutes of practice or five cards count one.${ALSO[topic] ?? ""}`;

export function pieceHow(p: Pick<PieceView, "how" | "at">, s: Pick<ShelfView, "id" | "name" | "deeds">, partial: boolean): string[] {
  if (p.how === "chest" || p.at === null) return [`In a chest, most likely after a day with ${s.name} in it, or for a step of a goal ${s.id === "path" ? "on your own path" : `in ${s.name}`}.`];
  return [`At ${many(p.at, "thing")} done in ${s.name}.${partial ? "" : ` Now ${s.deeds}.`}`, deedWords(s.id)];
}
export const foundWords = (p: Pick<PieceView, "how" | "day">): string | null => (p.day === null ? null : `${p.how === "chest" ? "Found" : "Won"} ${dateWords(p.day)}`);

export function pieceSays(p: PieceView, s: Pick<ShelfView, "name">): string {
  if (!p.have) return `${p.name}, from ${s.name}. Not here yet. ${p.how === "chest" ? "Comes from a chest, or for a step of a goal" : "Won by doing"}.`;
  return [`${p.name}, from ${s.name}`, p.finish ? FINISH_WORD[p.finish] : null, foundWords(p) ?? "Found"].filter(Boolean).join(". ") + ".";
}

export const boostWords = (b: { on: "practice" | "move"; xp: number }): string => (b.on === "practice" ? `Your next practice brings ${b.xp} XP more` : `The next time you move for ten minutes brings ${b.xp} XP more`);
