"use client";

/**
 * Plays a big moment once more, on purpose: Moments is the only place that offers it. It goes through the one queue, so it
 * waits its turn like any other and never stacks.
 */
import type { CelebrationEvent } from "@/lib/celebration-types";
import { replay } from "@/lib/celebrate";
import { Button } from "@/components/ui/Button";

export function PlayAgain({ event }: { event: CelebrationEvent }) {
  return (
    <Button variant="quiet" icon="replay" className="mo-play" onClick={() => replay(event)} aria-label={`Play again: ${event.facts.title}`}>
      Play again
    </Button>
  );
}
