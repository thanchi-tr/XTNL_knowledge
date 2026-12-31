import Link from "next/link";
import type { FullDayRingKind } from "@/lib/full-day";
import { RECORD_YESTERDAY_HREF } from "@/lib/shortcuts";
import { cx } from "@/components/ui/cx";
import { Icon } from "@/components/ui/Icon";
import { PromiseRing } from "@/components/ui/PromiseRing";
import { StreakCard } from "@/components/today/DayLedger";
import type { DayCardsView } from "./day-cards";

/**
 * Character's streak and Full day (day-cards.ts dayCardsOf): Today's own
 * StreakCard, and the Full day's three parts on a card of their own, static
 * here (the moments play on Today, after the tick that made them). While
 * yesterday has something open, "Record yesterday" links to Today's sheet,
 * where a tick counts on yesterday. Each is left out while it has nothing to
 * say (showStreak, showFull).
 */
export function DayCards({ view }: { view: DayCardsView }) {
  const n = view.yesterdayOpen;
  return (
    <>
      {view.showStreak && (
        <StreakCard
          streak={view.streak}
          caption={
            <>
              {view.caption.lead && <b>{view.caption.lead}</b>}
              {view.caption.rest}
            </>
          }
          freezes={view.freezes}
          heldNote={view.heldNote}
        >
          {n > 0 && (
            <Link className="today-streak-y" href={RECORD_YESTERDAY_HREF}>
              Record yesterday · {n} open
              <Icon name="chev" size={14} />
            </Link>
          )}
        </StreakCard>
      )}
      {view.showFull && <FullDay view={view} />}
    </>
  );
}

/** The parts in plain words; "Quest" is Today's name for the day's reviews. */
const PART: Readonly<Record<FullDayRingKind, string>> = { musts: "Musts", quest: "Reviews", life: "Life" };

/** The Full day: its parts (one that asks nothing today is an empty ring with its words, never a tick), and one line. */
function FullDay({ view }: { view: DayCardsView }) {
  const { rings, full } = view.fullDay;
  const asked = rings.filter((r) => !view.idle.includes(r.kind));
  return (
    <section className={cx("card today-day apart", full && "full")} aria-label="Full day">
      <div className="d-full">
        <span className="stamp full-stamp" aria-hidden={!full}>
          Full day
        </span>
        <div className="d-full-h">
          <span className="t-eyebrow">Full day</span>
          <span className="t-meta num">
            {asked.filter((r) => r.met).length} of {asked.length}
          </span>
        </div>
        <div className="rings">
          {rings.map((r) => {
            const idle = view.idle.includes(r.kind);
            return (
              <div key={r.kind} className="rg">
                <div aria-hidden={idle || undefined}>
                  <PromiseRing value={idle ? 0 : r.value} target={r.target} size={40} label={PART[r.kind]} closed={!idle && r.met} />
                </div>
                <div className="lbl">
                  <b>{PART[r.kind]}</b>
                  <span className="num">{r.caption}</span>
                </div>
              </div>
            );
          })}
        </div>
        <p className="full-note">{view.fullNote}</p>
      </div>
    </section>
  );
}
