import { Skeleton, SkeletonCard } from "@/components/ui/Tabs";
import { LevelBarFrame } from "@/components/reward/LevelBar";

/** Stats' geometry: the days, the level and the cards, then a list beside them; no shimmer. */
export default function Loading() {
  return (
    <div className="sts" aria-busy="true">
      <span className="sr-only">Loading your stats</span>
      <div className="sts-col">
        <div>
          <Skeleton w="30%" h={28} />
          <Skeleton w="70%" h={34} className="sts-skel" />
        </div>
        <LevelBarFrame />
        <div>
          <Skeleton w="60%" h={24} />
          <Skeleton w="100%" h={12} className="sts-skel" />
        </div>
      </div>
      <div className="sts-col">
        <SkeletonCard lines={4} height={200} />
      </div>
    </div>
  );
}
