"use client";

import { YouOffers } from "@/components/home/YouOffers";
import { GIFTS, PERK_OFFERS } from "../../reward/fixtures";

const taken = async () => ({ ok: true as const });

/** The offers under the level, taking nothing: every choice answers "taken". */
export const OffersFixture = () => <YouOffers points={1} perks={PERK_OFFERS} picks={1} emblems={GIFTS} gift={5} learnPerk={taken} pickFreeEmblem={taken} />;
