/**
 * You › Stats, block by block (presentational: the page reads, a check draws it from made-up figures).
 *
 *   statsBlocks(s, days)   the blocks with something in them, in the page's order; none when nothing counts yet
 *   <StatsView/>           those blocks, in two columns from 760 (the left one filled first), or the one line of an empty page
 *
 * A block with nothing to show is not drawn: no zero, no rule, no "not yet". What only counts once a switch is on (the
 * capital line, the kept weeks) shows only while it is.
 */
import type { ReactNode } from "react";
import type { DaysView } from "@/lib/reward-types";
import type { LifeStats, StatsData } from "@/app/you/_lib/stats";
import { LevelBar } from "@/components/reward/LevelBar";
import { MedalGlyph, WeekDots } from "@/components/reward/WeekDots";
import { dayWords } from "@/components/reward/reward-words";
import { PartFailed } from "@/components/shell/PartFailed";
import { Button } from "@/components/ui/Button";
import { Meter } from "@/components/ui/Meter";
import { SectionHeader } from "@/components/ui/Tabs";
import { LegacyCapitalLine } from "./LegacyCapital";
import { DividendLine } from "./StatsParts";
import { KeptWeeks, TrackLines } from "./TrackCharts";
import type { TitleDistance } from "./sheet-math";

/** Cards before their spread over the levels says anything. */
export const LEVEL_SPREAD_FROM = 10;
/** The fields shown before the rest folds away. */
export const FIELDS_SHOWN = 6;

const n = (v: number) => v.toLocaleString("en-GB");
const cardsWord = (v: number) => `${n(v)} ${v === 1 ? "card" : "cards"}`;
const lvl = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** "Novice. Next is Apprentice, at level 5." */
export function titleWords(d: TitleDistance): string {
  return d.next !== null && d.nextAt !== null ? `${d.current}. Next is ${d.next}, at level ${d.nextAt}.` : `${d.current}, the highest title.`;
}

/** "42 cards, 9 known well" */
export const cardsLine = (cards: number, known: number): string => (known > 0 ? `${cardsWord(cards)}, ${n(known)} known well` : cardsWord(cards));

/** "12 ready now, 30 not yet"; only what there is. */
export function readyWords(ready: number, later: number): string {
  if (ready === 0) return later === 1 ? "Not ready yet" : `${n(later)} not ready yet`;
  return later === 0 ? `${n(ready)} ready now` : `${n(ready)} ready now, ${n(later)} not yet`;
}

/** "Most are at level 2, the highest at level 5." */
export function spreadWords(buckets: readonly number[]): string {
  const most = buckets.indexOf(Math.max(...buckets)) + 1;
  const top = buckets.reduce((at, c, i) => (c > 0 ? i + 1 : at), 1);
  return most === top ? `Most are at level ${most}, which is the highest so far.` : `Most are at level ${most}, the highest at level ${top}.`;
}

export interface StatsBlock {
  id: string;
  node: ReactNode;
}

function LifeLevels({ life }: { life: LifeStats }) {
  const series = life.series.filter((t) => t.points.some((p) => p > 0));
  const weeks = Math.max(0, ...series.map((t) => t.points.length));
  return (
    <>
      <SectionHeader title={series.map((t) => t.name).join(", ")} aside={weeks >= 2 ? `over ${weeks} weeks` : undefined} />
      {weeks >= 2 ? (
        <section className="card chart-c">
          <TrackLines series={series} weeks={weeks} />
        </section>
      ) : (
        <section className="card pad">
          <p className="sts-line">{series.map((t) => `${t.name} level ${t.points[t.points.length - 1]}`).join(", ")}.</p>
        </section>
      )}
    </>
  );
}

export function statsBlocks(s: StatsData, days: DaysView | null | "failed"): StatsBlock[] {
  const out: StatsBlock[] = [];
  const add = (id: string, node: ReactNode) => out.push({ id, node });

  if (days === "failed") add("days", <PartFailed />);
  else if (days) {
    const words = dayWords(days);
    if (words)
      add(
        "days",
        <section className="you-days" aria-label="Your days">
          <h2>{words.day}</h2>
          <WeekDots days={days} />
          {words.week && (
            <p className="you-medal">
              {days.medal && <MedalGlyph medal={days.medal} />}
              <span>{words.week}</span>
            </p>
          )}
        </section>
      );
  }

  if (s.levelView.xp > 0)
    add(
      "level",
      <section aria-label="Your level">
        <LevelBar view={s.levelView} size="you" />
        <p className="sts-line">{titleWords(s.distance)}</p>
      </section>
    );

  if (s.ideas > 0) {
    const { ready, later } = s.cards;
    add(
      "cards",
      <section aria-labelledby="sts-cards">
        <h2 id="sts-cards" className="sts-big">
          {cardsLine(s.ideas, s.mastered)}
        </h2>
        <div className="qbar" aria-hidden="true">
          {ready > 0 && <i className="due" style={{ flex: ready }} />}
          {later > 0 && <i className="lrn" style={{ flex: later }} />}
        </div>
        <p className="sts-line">{readyWords(ready, later)}</p>
        {s.learned > 0 && (
          <p className="sts-line">
            {n(s.learned)} of {n(s.ideas)} remembered on two or more days
          </p>
        )}
      </section>
    );
  }

  if (s.ideas >= LEVEL_SPREAD_FROM) {
    const max = Math.max(1, ...s.levelBuckets);
    add(
      "spread",
      <>
        <SectionHeader title="Levels of your cards" aside="levels 1 to 12" />
        <section className="card pad">
          <div className="dist" role="img" aria-label={`Cards by level: ${s.levelBuckets.flatMap((c, i) => (c > 0 ? [`level ${i + 1}: ${c}`] : [])).join(", ")}`}>
            {s.levelBuckets.map((c, i) => (
              <i key={i} style={{ height: `${Math.max(2, (c / max) * 100)}%` }} />
            ))}
          </div>
          <div className="dist-x" aria-hidden="true">
            {s.levelBuckets.map((_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
          <p className="sts-line">{spreadWords(s.levelBuckets)}</p>
        </section>
      </>
    );
  }

  const fields = s.fieldLevels.filter((f) => f.level > 0);
  if (fields.length > 0) {
    const max = Math.max(1, ...fields.map((f) => f.level));
    const bar = (f: (typeof fields)[number]) => (
      <li key={f.name}>
        <span className="nm" title={f.name}>
          {f.name}
        </span>
        <span className="fig">
          Level {lvl(f.level)}
          {f.delta != null && f.delta > 0.05 ? `, +${f.delta.toFixed(1)} this week` : ""}
        </span>
        <Meter thin value={f.level / max} label={`${f.name}, level ${lvl(f.level)}`} valueText={`level ${lvl(f.level)}`} />
      </li>
    );
    add(
      "fields",
      <>
        <SectionHeader title="Fields" />
        <section className="card pad">
          <ul className="hbars">{fields.slice(0, FIELDS_SHOWN).map(bar)}</ul>
          {fields.length > FIELDS_SHOWN && (
            <details className="sts-more">
              <summary>{`All ${fields.length} fields`}</summary>
              <ul className="hbars">{fields.slice(FIELDS_SHOWN).map(bar)}</ul>
            </details>
          )}
        </section>
      </>
    );
  }

  if (s.nearest.length > 0)
    add(
      "near",
      <>
        <SectionHeader title="Close to the next level" />
        <section className="card pad">
          <ul className="hbars">
            {s.nearest.map((d) => (
              <li key={`${d.field}-${d.name}`}>
                <span className="nm" title={`${d.name} · ${d.field}`}>
                  {d.name}
                </span>
                <span className="fig">
                  {Math.max(1, Math.floor(d.progress * 100))}% to level {d.level + 1}
                </span>
                <Meter thin value={d.progress} label={`${d.name}, level ${d.level}, ${Math.max(1, Math.floor(d.progress * 100))}% to level ${d.level + 1}`} />
              </li>
            ))}
          </ul>
        </section>
      </>
    );

  if (s.questionTypes.length >= 2) {
    const max = Math.max(1, ...s.questionTypes.map((t) => t.count));
    add(
      "kinds",
      <>
        <SectionHeader title="Kinds of question" />
        <section className="card pad">
          <ul className="hbars">
            {s.questionTypes.map((t) => (
              <li key={t.name}>
                <span className="nm" title={t.name}>
                  {t.name}
                </span>
                <span className="fig">{cardsWord(t.count)}</span>
                <Meter thin value={t.count / max} label={`${t.name}: ${cardsWord(t.count)}`} valueText={cardsWord(t.count)} />
              </li>
            ))}
          </ul>
        </section>
      </>
    );
  }

  if (s.life.launched && s.life.series.some((t) => t.points.some((p) => p > 0))) add("life", <LifeLevels life={s.life} />);

  if (s.dutyLive && s.life.kept.rows.some((r) => r.weeks.includes("kept")))
    add(
      "kept",
      <>
        <SectionHeader title="Kept weeks" />
        <section className="card pad">
          <KeptWeeks rows={s.life.kept.rows} labels={s.life.kept.labels} />
          <p className="sts-line">Filled is a week you kept.</p>
        </section>
      </>
    );

  if (s.capital.retired ? s.capital.balance !== 0 : s.capital.amount >= 0.01 || s.capital.balance > 0)
    add(
      "capital",
      s.capital.retired ? (
        <LegacyCapitalLine balance={s.capital.balance} since={s.capital.since} />
      ) : (
        <DividendLine amount={s.capital.amount} perHour={s.capital.perHour} capped={s.capital.capped} balance={s.capital.balance} />
      )
    );

  return out;
}

export function StatsView({ stats, days }: { stats: StatsData; days: DaysView | null | "failed" }) {
  const blocks = statsBlocks(stats, days);
  if (blocks.length === 0)
    return (
      <div className="sts-none">
        <p>Nothing to count yet. It fills as you go.</p>
        <Button variant="primary" size="lg" href="/now">
          Go to Now
        </Button>
      </div>
    );
  // The left column takes the larger half: read down the left, then down the right, the order is the page's.
  const half = Math.ceil(blocks.length / 2);
  return (
    <div className="sts" data-one={blocks.length === 1 ? "" : undefined}>
      {[blocks.slice(0, half), blocks.slice(half)].map((col, i) =>
        col.length === 0 ? null : (
          <div key={i} className="sts-col">
            {col.map((b) => (
              <div key={b.id} data-stat={b.id}>
                {b.node}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
