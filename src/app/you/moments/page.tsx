import type { Metadata } from "next";
import { listMomentsFor } from "@/lib/celebrations";
import { getCurrentUserId } from "@/lib/user";
import { SectionHeader } from "@/components/ui/Tabs";
import { MomentArt } from "@/components/home/MomentArt";
import { PartFailed } from "@/components/shell/PartFailed";
import { momentMeta, momentMonths } from "../_lib/moments";
import { PlayAgain } from "./PlayAgain";

export const metadata: Metadata = { title: "Moments" };

export const dynamic = "force-dynamic";

/** The most one page lists (listMomentsFor's own limit). */
const MOMENTS_SHOWN = 500;

/**
 * You › Moments: every moment you had, newest first, by month, each with its art. Each plays once when it happens; the big
 * ones (T3) can be played again here and nowhere else. Months and days are read in the life zone (../_lib/moments.ts).
 */
export default async function MomentsPage() {
  const moments = await listMomentsFor(getCurrentUserId(), MOMENTS_SHOWN).catch((err) => {
    console.error("[moments] unavailable", err);
    return null;
  });
  // Never shown as an empty history.
  if (moments === null) return <PartFailed />;
  if (moments.length === 0) return <p className="sts-line">Nothing here yet. Levels, passed steps and finished goals are kept here.</p>;
  return (
    <>
      {momentMonths(moments).map((g) => (
        <div key={g.month} style={{ marginBottom: 16 }}>
          <SectionHeader title={g.month} aside={`${g.events.length} ${g.events.length === 1 ? "moment" : "moments"}`} />
          <section className="card">
            {g.events.map((ev) => (
              <div key={ev.id} className="mo">
                <span className="art">
                  <MomentArt event={ev} />
                </span>
                <div className="mo-body">
                  <b>{ev.facts.title}</b>
                  <span className="t-meta">{momentMeta(ev)}</span>
                  {ev.tier === 3 && <PlayAgain event={ev} />}
                </div>
              </div>
            ))}
          </section>
        </div>
      ))}
    </>
  );
}
