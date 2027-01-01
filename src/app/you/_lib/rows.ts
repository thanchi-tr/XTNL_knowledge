/**
 * The words of Character's rows that lead to a page of its own, no tab (pure: you-check runs it). Null draws no row.
 *
 *   skillsRowOf(skills, fields, begun)   Character › Skills
 *   mallRowOf(live, archived)            the Mall, while credits don't count
 *   collectionRowOf(collect, begun)      the collection, with the chest in use beside it
 */
import { collectionWords } from "@/components/collection/collection-words";
import type { CollectView } from "@/lib/collection-types";

const some = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);

/**
 * "3 skills, 12 fields": only what there is. With neither, the way to name a first one, once something was done: that page
 * is the only place to do it. `skills` null: they could not be read, so nothing is claimed about them.
 */
export function skillsRowOf(skills: number | null, fields: number, begun: boolean): string | null {
  const said = [some(skills ?? 0, "skill", "skills"), some(fields, "field", "fields")].filter(Boolean);
  if (said.length > 0) return said.join(", ");
  return skills === 0 && begun ? "Name one" : null;
}

/** "2 rewards", or "1 archived" when none is live. */
export function mallRowOf(live: number, archived: number): string | null {
  return some(live, "reward", "rewards") ?? some(archived, "archived", "archived");
}

/**
 * "14 objects on 5 shelves". Before the first of them, what brings it, once something was done (`begun`): a chest is no secret,
 * but an account with nothing in it is asked for nothing. Counts that could not be read leave the row with no words: what is
 * won is still on that page.
 */
export function collectionRowOf(collect: Pick<CollectView, "objects" | "topics"> | null | undefined, begun: boolean): { words: string | null } | null {
  if (collect && collect.objects > 0) return { words: collectionWords(collect) };
  return begun ? { words: collect ? "Your next chest has the first object" : null } : null;
}
