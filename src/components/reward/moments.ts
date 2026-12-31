/**
 * The small sounds a saved deed brings, one a tap: the loudest of what came back. A level comes first and waits until
 * the bar has filled; what is louder than a chime is the queue's (celebrate/stage.ts presentAll).
 */
import { chime, type ChimeOptions } from "@/lib/celebrate";
import { landsIn } from "@/lib/motion";
import type { CelebrationEvent } from "@/lib/celebration-types";

/** The small moments a tap plays in place, the loudest first. */
export const SMALL: readonly ChimeOptions["kind"][] = ["level-up", "momentum-kept", "quest-done", "freeze-held"];
/** The bar's growth after a check lands on it. */
const FILLED = 240;

export function playSmall(evs: readonly CelebrationEvent[] | null | undefined): void {
  const kinds: readonly string[] = SMALL;
  const ones = (evs ?? []).filter((e) => e.tier === 1 && kinds.includes(e.kind)).sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  const first = ones[0];
  if (!first) return;
  const words = (e: CelebrationEvent) => (e.kind === "level-up" ? e.facts.title : [e.facts.eyebrow, e.facts.title].filter(Boolean).join(", "));
  const play = () => chime({ kind: first.kind as ChimeOptions["kind"], id: first.id, text: words(first), say: ones.map((e) => e.facts.say ?? words(e)).join(". ") });
  const wait = first.kind === "level-up" ? landsIn() : 0;
  if (wait > 0) window.setTimeout(play, wait + FILLED);
  else play();
}

/** After a form's own line, so a screen reader gets both. */
const AFTER_LINE = 900;

/** An ordinary level a form's answer brought, where the form says the rest itself: it plays here or nowhere, being stored as shown. */
export function playLevel(evs: readonly CelebrationEvent[] | null | undefined): void {
  const level = (evs ?? []).filter((e) => e.kind === "level-up" && e.tier === 1);
  if (level.length > 0) window.setTimeout(() => playSmall(level), AFTER_LINE);
}
