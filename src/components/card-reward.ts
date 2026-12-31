/** What cards saved on /add brought, said and played as Now does it. */
import { presentAll } from "@/components/celebrate/stage";
import { playSmall } from "@/components/reward/moments";
import { paidXp } from "@/components/reward/reward-words";
import type { CelebrationEvent } from "@/lib/celebration-types";

export interface Brought {
  xp: number;
  celebrations: readonly CelebrationEvent[];
}

/** "+5 XP · Level 1"; empty when it added nothing. */
export const broughtWords = (b: Brought): string => [paidXp(b.xp), b.celebrations.find((e) => e.kind === "level-up")?.facts.title].filter(Boolean).join(" · ");

/** `quiet`: words that ask for people are not answered with a sound or a moment; a louder one waits for another page. */
export function playBrought(b: Brought, quiet: boolean): void {
  if (quiet) return;
  presentAll(b.celebrations);
  playSmall(b.celebrations);
}
