import { levelsLossPoints } from "./forgetting";
import { CROSS_GOAL_PARENT_PREFIX, cardsAtLevelKey, parseMeasureKey } from "./roadmap-types";

/**
 * Moving an idea to another Topic, and merging two Topics: the pure half (app/actions/taxonomy.ts writes).
 * scripts/library-check.ts pins it. A Topic is a Domain row.
 *
 *   ideaPoints(idea)           an idea's own points: what it paid when written and what its levels paid since
 *   movedPoints(idea, held)    those, never more than its old Topic holds
 *   repoint(value, from, into) one Topic id for another anywhere in a roadmap's stored values
 */

/**
 * An estimate: only the yield is stored per idea. The levels are counted at the price a loss of them would take back
 * (forgetting.ts), so repeat recalls and combos, which nothing records per idea, stay with the old Topic.
 */
export function ideaPoints(idea: { level: number; yieldPoints: number }): number {
  return Math.max(0, idea.yieldPoints) + levelsLossPoints(idea.level, 1);
}

export function movedPoints(idea: { level: number; yieldPoints: number }, held: number): number {
  return Math.min(Math.max(0, held), ideaPoints(idea));
}

function repointText(s: string, from: string, into: string): string {
  if (!s.includes(from)) return s;
  if (s === from) return into;
  if (s === CROSS_GOAL_PARENT_PREFIX + from) return CROSS_GOAL_PARENT_PREFIX + into;
  const key = parseMeasureKey(s);
  // Built again, so its ids are sorted and said once: a key is matched as text.
  if (key?.kind === "CARDS_AT_LEVEL") return cardsAtLevelKey(key.domainIds.map((id) => (id === from ? into : id)), key.level, key.segment);
  return s.split(from).join(into);
}

/** The same value with one Topic id in place of the other: as text, in a measure key, in a list (said once), as an object's key (`into`'s own entry stays). */
export function repoint(value: unknown, from: string, into: string): unknown {
  if (typeof value === "string") return repointText(value, from, into);
  if (Array.isArray(value)) {
    const out = value.map((v) => repoint(v, from, into));
    return value.includes(from) ? out.filter((v, i) => v !== into || out.indexOf(v) === i) : out;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const key = repointText(k, from, into);
      if (key !== k && key in value) continue;
      out[key] = repoint(v, from, into);
    }
    return out;
  }
  return value;
}
