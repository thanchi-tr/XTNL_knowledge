import type { Metadata } from "next";
import { after } from "next/server";
import { getCurrentUserId } from "@/lib/user";
import { todayKey } from "@/lib/life-day";
import { loadMomentum } from "@/lib/momentum-server";
import { recordTodaySnapshot } from "@/lib/snapshot";
import { StatsView } from "@/components/home/StatsBlocks";
import { PartFailed } from "@/components/shell/PartFailed";
import { loadStats } from "../_lib/stats";

export const metadata: Metadata = { title: "Stats" };

// Levels and the cards that are ready change on every review.
export const dynamic = "force-dynamic";

/**
 * You › Stats: what can be counted, and only that (StatsBlocks.tsx draws it and says which block shows when). The days
 * come from the same read as Today's, each with a failure of its own.
 */
export default async function StatsPage() {
  const now = new Date();
  const userId = getCurrentUserId();
  // Today's Field snapshot (the 7-day comparisons), after the response.
  after(async () => {
    await recordTodaySnapshot();
  });
  const [stats, days] = await Promise.all([
    loadStats(userId, now).catch((err) => {
      console.error("[stats] unavailable", err);
      return null;
    }),
    loadMomentum(userId, todayKey(now), { now }).then(
      (m) => (m.live ? m.days : null),
      (err) => {
        console.error("[stats] the days unavailable", err);
        return "failed" as const;
      }
    ),
  ]);
  return stats ? <StatsView stats={stats} days={days} /> : <PartFailed />;
}
