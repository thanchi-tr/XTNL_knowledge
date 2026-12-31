import { Skeleton, SkeletonCard } from "@/components/ui/Tabs";
import { LevelBarFrame } from "@/components/reward/LevelBar";

/**
 * Static blocks at the sheet's geometry, no shimmer: the crest and title, the level, the main goal and the days, then the
 * attributes. The rest (traits, the calendar, mastery) is there only once it has something in it, so it is not promised here.
 */
export default function Loading() {
  return (
    <div className="you-sheet" aria-busy="true">
      <span className="sr-only">Loading your character sheet</span>
      <div className="you-hero">
        <div className="yh-who">
          <Skeleton w={96} h={100} r={20} />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            <Skeleton w="70%" h={30} />
            <Skeleton w="50%" h={18} />
          </div>
        </div>
        <div className="yh-level">
          <LevelBarFrame />
          <Skeleton w="50%" h={14} />
          <Skeleton w="60%" h={14} />
        </div>
      </div>
      <div className="you-col">
        <div className="you-main">
          <Skeleton w={80} h={14} />
          <Skeleton w="80%" h={30} />
          <Skeleton w="60%" h={16} />
        </div>
        <div className="you-days">
          <Skeleton w={90} h={26} />
          <Skeleton h={34} />
        </div>
      </div>
      <div className="you-col">
        <SkeletonCard lines={5} height={380} />
      </div>
    </div>
  );
}
