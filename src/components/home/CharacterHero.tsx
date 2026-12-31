/**
 * The sheet's hero (final-you.html): the Crest at 96 with its band and,
 * once life counts, its track edges (each track's level over its depth cap),
 * the title and epithet, "Character level 14 · Mind leads", then the main goal
 * (the page's children), the meter to the next level with the next title
 * named, that title's blurb, and the purse: mastery points, life MP last week
 * against the weekly cap (once life counts: the last judged week, sheet-math
 * lifeMpCell), ideas mastered and emblems. The purse waits for its first point,
 * mastered idea or emblem. Every figure is real; a missing one is left out
 * rather than faked.
 *
 * Credits (blueprint P16): once CREDITS_LAUNCH_DAY is in force, a Credits line
 * under the purse (the wallet's balance and what today earned, whole credits).
 * While it is null `credits` is null and the hero is exactly as before.
 */
import type { ReactNode } from "react";
import type { Attribute } from "@prisma/client";
import { ATTRIBUTE_META } from "@/lib/attributes";
import { crestMaterial } from "@/lib/materials";
import { Crest } from "@/components/ui/Crest";
import { CurrencyGlyph } from "@/components/ui/Icon";
import type { TrackEdges } from "@/components/ui/Crest";
import { cx } from "@/components/ui/cx";
import { mpFigure, type LifeMpCell, type TitleDistance } from "./sheet-math";
import { CREDIT_UNIT, crFigure, walletTodayLine } from "@/lib/credits";
import { LastSeenMeter } from "./LastSeenMeter";

interface Props {
  level: number;
  progress: number;
  title: string;
  epithet: string;
  transcendent: boolean;
  dominant: Attribute | null;
  distance: TitleDistance;
  tracks: TrackEdges | null;
  /**
   * Capped life MP of the last judged week, against the cap, with its label
   * (sheet-math lifeMpCell: 'life MP last week'; used null before any week is
   * judged). Null before life counts: no cell.
   */
  lifeMp?: LifeMpCell | null;
  balance: number;
  /** The credits wallet's balance and today's (credits-server loadWallet); null while credits are off or unread: no line. */
  credits?: { balance: number; today: number } | null;
  mastered: number;
  owned: number;
  poolSize: number;
  /** The level meter's last-seen key (fixtures pass their own, so they never move the real one). */
  seenKey?: string;
  /** Drawn straight under the crest: the main goal (GoalNow). */
  children?: ReactNode;
}

export function CharacterHero(p: Props) {
  const pct = Math.floor(Math.max(0, Math.min(0.999, p.progress)) * 100);
  const next = p.level + 1;
  const nextIsTitle = p.distance.nextAt === next;
  const material = crestMaterial(p.level, p.transcendent);
  const earned = p.balance > 0 || p.mastered > 0 || p.owned > 0 || (p.lifeMp?.used ?? 0) > 0;
  return (
    <section className="card hero-c" aria-labelledby="who" data-tour="you-hero">
      <div className="hc-top">
        <Crest level={p.level} size={96} material={material} tracks={p.tracks} label={`Character level ${p.level}, ${material} crest`} />
        <div style={{ minWidth: 0 }}>
          <h2 id="who">{p.title}</h2>
          <div className="t-epithet">{p.epithet}</div>
          <div className="t-meta" style={{ marginTop: 4 }}>
            Character level <b className="ink-0 num">{p.level}</b>
            {p.dominant ? ` · ${ATTRIBUTE_META[p.dominant].label} leads` : ""}
          </div>
        </div>
      </div>

      {p.children}

      <div className="lvl-line">
        <b>
          <span className="num">{pct}%</span> to level {next}
        </b>
        {p.distance.next && p.distance.nextAt != null && (
          <span className="nx">
            <Crest level={p.distance.nextAt} size={20} material={crestMaterial(p.distance.nextAt)} />
            {p.distance.next}
            {nextIsTitle ? "" : ` at ${p.distance.nextAt}`}
          </span>
        )}
      </div>
      <LastSeenMeter
        seenKey={p.seenKey ?? "you:level"}
        value={p.progress}
        label={`Character level ${p.level}, ${pct}% to level ${next}`}
        valueText={`${pct}% to level ${next}`}
      />
      {p.distance.next && p.distance.nextBlurb && (
        <p className="blurb">
          {p.distance.next}: {p.distance.nextBlurb.charAt(0).toLowerCase() + p.distance.nextBlurb.slice(1)}
        </p>
      )}
      {p.transcendent && <p className="blurb">Beyond the level ladder: an Ultimate emblem is yours.</p>}

      {earned && (
        <div className={cx("purse", p.lifeMp && "p4")}>
          <div>
            <div className="v">
              <CurrencyGlyph kind="mp" />
              <span data-mp-balance="">{mpFigure(p.balance)}</span>
            </div>
            <div className="k">mastery points</div>
          </div>
          {p.lifeMp && (
            <div>
              <div className="v">
                <CurrencyGlyph kind="mp" />
                {p.lifeMp.used == null ? (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">none</span>
                  </>
                ) : (
                  mpFigure(p.lifeMp.used)
                )}
                <small>/ {mpFigure(p.lifeMp.cap)}</small>
              </div>
              <div className="k">{p.lifeMp.label}</div>
            </div>
          )}
          <div>
            <div className="v">{p.mastered.toLocaleString("en-GB")}</div>
            <div className="k">{p.mastered === 1 ? "idea" : "ideas"} mastered</div>
          </div>
          <div>
            <div className="v">
              {p.owned}
              <small>/ {p.poolSize}</small>
            </div>
            <div className="k">emblems</div>
          </div>
        </div>
      )}
      {p.credits && (
        <p className="purse-cr">
          <span className="k">Credits</span>
          <b data-credits-balance="">
            {crFigure(p.credits.balance)} {CREDIT_UNIT}
          </b>
          <span className="t">{walletTodayLine(p.credits)}</span>
        </p>
      )}
    </section>
  );
}
