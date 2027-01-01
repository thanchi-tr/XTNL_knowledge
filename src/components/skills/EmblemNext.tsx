"use client";

/** The gift that comes with every fifth level, which can be a free emblem: the level it comes at, or the one waiting and the way to pick it. */
import { useState } from "react";
import type { EmblemOffer } from "@/lib/reward-types";
import { PickStage } from "@/components/reward/PickStage";
import { giftTitle } from "@/components/reward/reward-words";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";

export interface EmblemNextProps {
  /** Gifts still to pick. */
  left: number;
  /** What to pick from; none while there is nothing to give yet, or what was done could not be read. */
  offer: readonly EmblemOffer[];
  /** The level the one waiting is for. */
  level?: number;
  /** The level the next one comes at. */
  nextAt: number;
  /** The server action, from the page. */
  pick: (code: string, opts: { refresh: boolean }) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export const nextEmblemWords = ({ left, offer, level, nextAt }: Pick<EmblemNextProps, "left" | "offer" | "level" | "nextAt">): string =>
  left === 0 ? `Your next gift comes at level ${nextAt}.` : offer.length === 0 ? `${giftTitle(level)} waits until there is something to choose.` : left === 1 ? `${giftTitle(level)} is waiting.` : `${left} gifts are waiting.`;

export function EmblemNext({ left, offer, level, nextAt, pick }: EmblemNextProps) {
  const [open, setOpen] = useState(false);
  /** As it was when it opened: taking one brings the next offer while this one is still on screen. */
  const [up, setUp] = useState<readonly EmblemOffer[]>([]);
  /** One that was not there any more was refused: the page's own offer takes the place of the old one. */
  const [stale, setStale] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <p className="em-line">{nextEmblemWords({ left, offer, level, nextAt })}</p>
      {left > 0 && offer.length > 0 && (
        <Button
          variant="primary"
          size="lg"
          aria-haspopup="dialog"
          onClick={() => {
            setUp(offer);
            setStale(false);
            setOpen(true);
          }}
        >
          Pick a gift
        </Button>
      )}
      <Sheet open={open} onClose={close} title={<span className="sr-only">A gift</span>}>
        {up.length > 0 && <PickStage kind="emblem" level={level} offers={stale && offer.length > 0 ? offer : up} heading="h2" onPick={(code) => pick(code, { refresh: true }).then((res) => (res.ok ? res : (setStale(true), res)))} onKeep={close} onDone={close} />}
      </Sheet>
    </>
  );
}
