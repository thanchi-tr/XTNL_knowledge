"use client";

/** The free emblem that comes with every fifth level: the level it comes at, or the one waiting and the way to pick it. */
import { useState } from "react";
import type { EmblemOffer } from "@/lib/reward-types";
import { PickStage } from "@/components/reward/PickStage";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

export interface EmblemNextProps {
  /** Free emblems still to pick. */
  left: number;
  /** The three to pick from; none once every line is at its top. */
  offer: readonly EmblemOffer[];
  /** The level the next one comes at. */
  nextAt: number;
  /** The server action, from the page. */
  pick: (code: string, opts: { refresh: boolean }) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export const nextEmblemWords = ({ left, offer, nextAt }: Pick<EmblemNextProps, "left" | "offer" | "nextAt">): string =>
  offer.length === 0 && left > 0 ? "Every free emblem is yours." : left > 0 ? `You have ${left === 1 ? "one" : left} to pick.` : `Your next free emblem comes at level ${nextAt}.`;

export function EmblemNext({ left, offer, nextAt, pick }: EmblemNextProps) {
  const [open, setOpen] = useState(false);
  /** As it was when it opened: taking one brings the next offer while this one is still on screen. */
  const [up, setUp] = useState<readonly EmblemOffer[]>([]);
  const close = () => setOpen(false);
  return (
    <>
      <p className="em-line">{nextEmblemWords({ left, offer, nextAt })}</p>
      {left > 0 && offer.length > 0 && (
        <Button
          variant="primary"
          size="lg"
          aria-haspopup="dialog"
          onClick={() => {
            setUp(offer);
            setOpen(true);
          }}
        >
          Pick an emblem
        </Button>
      )}
      <Sheet open={open} onClose={close} title={<span className="sr-only">A free emblem</span>}>
        {up.length > 0 && <PickStage kind="emblem" offers={up} heading="h2" onPick={(code) => pick(code, { refresh: true })} onKeep={close} onDone={close} />}
      </Sheet>
    </>
  );
}
