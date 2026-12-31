import type { FullDayRingKind } from "@/lib/full-day";
import { cx } from "@/components/ui/cx";
import { PromiseRing } from "@/components/ui/PromiseRing";
import type { DayCardsView } from "./day-cards";

/** The Full day, static here (its moments play on Today). Nothing while Duty is off (day-cards.ts showFull). */
export function DayCards({ view }: { view: DayCardsView }) {
  return view.showFull ? <FullDay view={view} /> : null;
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
