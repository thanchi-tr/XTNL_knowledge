"use client";

/** What there is to choose, under the level on You: a perk for a skill point, an emblem for every fifth level. Nothing to choose draws nothing. */
import { useState } from "react";
import { PickStage } from "@/components/reward/PickStage";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import type { EmblemOffer, PerkOffer } from "@/lib/reward-types";

type Took = Promise<{ ok: true } | { ok: false; error: string }>;

export interface YouOffersProps {
  points: number;
  perks: readonly PerkOffer[];
  picks: number;
  emblems: readonly EmblemOffer[];
  /** The server actions, from the page: a fixture passes its own. */
  learnPerk: (code: string, opts: { refresh: boolean }) => Took;
  pickFreeEmblem: (code: string, opts: { refresh: boolean }) => Took;
}

const REFRESH = { refresh: true } as const;

export const offerWords = (kind: "perk" | "emblem", n: number): string => (kind === "perk" ? `${n} skill ${n === 1 ? "point" : "points"}: pick a perk` : n === 1 ? "A free emblem: pick one" : `${n} free emblems: pick one`);

export function YouOffers({ points, perks, picks, emblems, learnPerk, pickFreeEmblem }: YouOffersProps) {
  const [open, setOpen] = useState(false);
  /** As it was when it opened: taking one brings the next page's offers while this one is still on screen. */
  const [up, setUp] = useState<{ kind: "perk"; offers: readonly PerkOffer[] } | { kind: "emblem"; offers: readonly EmblemOffer[] } | null>(null);
  const show = (next: NonNullable<typeof up>) => {
    setUp(next);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const perk = points > 0 && perks.length > 0;
  const emblem = picks > 0 && emblems.length > 0;
  const row = (kind: "perk" | "emblem", n: number, go: () => void) => (
    <button key={kind} type="button" className="you-offer" aria-haspopup="dialog" onClick={go}>
      <Icon name={kind === "perk" ? "tree" : "star"} size={20} />
      <span>{offerWords(kind, n)}</span>
      <Icon name="chev" size={16} />
    </button>
  );
  return (
    <>
      {(perk || emblem) && (
        <div className="you-offers">
          {perk && row("perk", points, () => show({ kind: "perk", offers: perks }))}
          {emblem && row("emblem", picks, () => show({ kind: "emblem", offers: emblems }))}
        </div>
      )}
      <Sheet open={open} onClose={close} title={<span className="sr-only">{up?.kind === "emblem" ? "A free emblem" : "A skill point"}</span>}>
        {up && (
          <PickStage key={up.kind} {...up} heading="h2" onPick={(code) => (up.kind === "emblem" ? pickFreeEmblem(code, REFRESH) : learnPerk(code, REFRESH))} onKeep={close} onDone={close} />
        )}
      </Sheet>
    </>
  );
}
