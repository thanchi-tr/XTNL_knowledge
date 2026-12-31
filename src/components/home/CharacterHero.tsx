/**
 * The first thing on You: the sky of your level, the Crest at 96 on it (its band's metal and, once life counts, its track
 * edges), the title and epithet, then the one level (reward/LevelBar) with the XP to the next, the next title, and what
 * there is to choose (the page's children, YouOffers). Before the first level the crest has no number, and the bar waits.
 *
 * <YouPurse/> is what you hold, in one line further down: MP and emblems, only once there is any. The Credits line
 * (blueprint P16) stands under it once CREDITS_LAUNCH_DAY is in force; while it is null `credits` is null: no line.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { crestMaterial } from "@/lib/materials";
import type { LevelView } from "@/lib/reward-types";
import { CREDIT_UNIT, crFigure, walletTodayLine } from "@/lib/credits";
import { Crest, type TrackEdges } from "@/components/ui/Crest";
import { CurrencyGlyph } from "@/components/ui/Icon";
import { mpFigure, type TitleDistance } from "./sheet-math";
import { YouLevel, YouSky } from "./YouLevel";

interface Props {
  level: LevelView;
  title: string;
  epithet: string;
  transcendent: boolean;
  distance: TitleDistance;
  tracks: TrackEdges | null;
  /** Under the level: the offers. */
  children?: ReactNode;
}

export function CharacterHero({ level, title, epithet, transcendent, distance, tracks, children }: Props) {
  const material = crestMaterial(level.level, transcendent);
  const begun = level.xp > 0;
  return (
    <section className="you-hero" aria-labelledby="who" data-tour="you-hero">
      {begun && <YouSky level={level} />}
      <div className="yh-who">
        <Crest level={level.level > 0 ? level.level : null} size={96} material={material} tracks={tracks} label={level.level > 0 ? `Level ${level.level}, ${material} crest` : `${material} crest`} />
        <div>
          <h2 id="who">{title}</h2>
          <p className="yh-ep">{epithet}</p>
        </div>
      </div>
      <div className="yh-level">
        <YouLevel level={level} />
        {!begun ? (
          <p className="yh-next">Anything you do fills this bar.</p>
        ) : transcendent ? (
          <p className="yh-next">Beyond the level ladder: an Ultimate emblem is yours.</p>
        ) : (
          distance.next && (
            <p className="yh-next">
              {distance.next} at level {distance.nextAt}
            </p>
          )
        )}
        {children}
      </div>
    </section>
  );
}

export function YouPurse({ balance, owned, credits = null }: { balance: number; owned: number; /** The wallet (credits-server loadWallet); null while credits are off or unread. */ credits?: { balance: number; today: number } | null }) {
  if (!(balance > 0) && !(owned > 0) && !credits) return null;
  return (
    <div className="you-purse">
      {(balance > 0 || owned > 0) && (
        <Link className="purse" href="/skills">
          {balance > 0 && (
            <span>
              <CurrencyGlyph kind="mp" size={18} />
              <b data-mp-balance="">{mpFigure(balance)}</b> MP
            </span>
          )}
          {owned > 0 && (
            <span>
              <b>{owned.toLocaleString("en-GB")}</b> {owned === 1 ? "emblem" : "emblems"}
            </span>
          )}
        </Link>
      )}
      {credits && (
        <p className="purse-cr">
          <span className="k">Credits</span>
          <b data-credits-balance="">
            {crFigure(credits.balance)} {CREDIT_UNIT}
          </b>
          <span className="t">{walletTodayLine(credits)}</span>
        </p>
      )}
    </div>
  );
}
