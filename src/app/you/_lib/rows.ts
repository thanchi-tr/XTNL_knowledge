/**
 * The words of Character's rows that lead to a page of its own, no tab (pure: you-check runs it). Null draws no row.
 *
 *   skillsRowOf(skills, fields, begun)   Character › Skills
 *   mallRowOf(live, archived)            the Mall, while credits don't count
 */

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
