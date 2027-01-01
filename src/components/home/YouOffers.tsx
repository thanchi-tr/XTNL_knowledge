"use client";

/** What there is to choose, under the level on You: a perk for a skill point, a gift for every fifth level. Nothing to choose draws nothing. */
import { useEffect, useState } from "react";
import { PickStage } from "@/components/reward/PickStage";
import { giftTitle } from "@/components/reward/reward-words";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { writePicks } from "@/lib/picks-seen";
import type { EmblemOffer, PerkOffer } from "@/lib/reward-types";

type Took = Promise<{ ok: true } | { ok: false; error: string }>;

export interface YouOffersProps {
  points: number;
  perks: readonly PerkOffer[];
  picks: number;
  emblems: readonly EmblemOffer[];
  /** The level the next gift is for. */
  gift?: number;
  /** What is on offer here (picks-seen.ts picksKeyOf): seen now, so the dot on Now's See all goes. Absent on a fixture. */
  seen?: string;
  /** The server actions, from the page: a fixture passes its own. */
  learnPerk: (code: string, opts: { refresh: boolean }) => Took;
  pickFreeEmblem: (code: string, opts: { refresh: boolean }) => Took;
}

const REFRESH = { refresh: true } as const;

export const offerWords = (kind: "perk" | "emblem", n: number, gift?: number): string => (kind === "perk" ? `${n} skill ${n === 1 ? "point" : "points"}: pick a perk` : n === 1 ? `${giftTitle(gift)}: pick one` : `${n} gifts: pick one`);

export function YouOffers({ points, perks, picks, emblems, gift, seen, learnPerk, pickFreeEmblem }: YouOffersProps) {
  useEffect(() => {
    if (seen !== undefined) writePicks(seen);
  }, [seen]);
  const [open, setOpen] = useState(false);
  /** As it was when it opened: taking one brings the next page's offers while this one is still on screen. */
  const [up, setUp] = useState<{ kind: "perk"; offers: readonly PerkOffer[] } | { kind: "emblem"; level?: number; offers: readonly EmblemOffer[] } | null>(null);
  /** A gift that was not there any more was refused: the page's own offers take the place of the old ones. */
  const [stale, setStale] = useState(false);
  const gone = <R extends { ok: boolean }>(res: R): R => {
    if (!res.ok) setStale(true);
    return res;
  };
  const show = (next: NonNullable<typeof up>) => {
    setStale(false);
    setUp(next);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const perk = points > 0 && perks.length > 0;
  const emblem = picks > 0 && emblems.length > 0;
  const row = (kind: "perk" | "emblem", n: number, go: () => void) => (
    <button key={kind} type="button" className="you-offer" aria-haspopup="dialog" onClick={go}>
      <Icon name={kind === "perk" ? "tree" : "star"} size={20} />
      <span>{offerWords(kind, n, gift)}</span>
      <Icon name="chev" size={16} />
    </button>
  );
  return (
    <>
      {(perk || emblem) && (
        <div className="you-offers">
          {perk && row("perk", points, () => show({ kind: "perk", offers: perks }))}
          {emblem && row("emblem", picks, () => show({ kind: "emblem", level: gift, offers: emblems }))}
        </div>
      )}
      <Sheet open={open} onClose={close} title={<span className="sr-only">{up?.kind === "emblem" ? "A gift" : "A skill point"}</span>}>
        {up && (
          <PickStage key={up.kind} {...(up.kind === "emblem" && stale && emblems.length > 0 ? { ...up, level: gift, offers: emblems } : up)} heading="h2" onPick={(code) => (up.kind === "emblem" ? pickFreeEmblem(code, REFRESH).then(gone) : learnPerk(code, REFRESH))} onKeep={close} onDone={close} />
        )}
      </Sheet>
    </>
  );
}
