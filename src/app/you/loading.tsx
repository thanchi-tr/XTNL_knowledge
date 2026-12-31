import { Skeleton, SkeletonCard } from "@/components/ui/Tabs";

/**
 * Static blocks at the sheet's geometry, no shimmer: the hero with the main goal in it, the counts, then the attributes.
 * The rest (traits, the day, the calendar, mastery) is there only once it has something in it, so it is not promised here.
 */
export default function Loading() {
  return (
    <div className="you-grid" aria-busy="true">
      <span className="sr-only">Loading your character sheet</span>
      <div className="you-hero">
        <div className="skel-card" style={{ minHeight: 300 }}>
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <Skeleton w={96} h={100} r={20} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
              <Skeleton w="60%" h={30} />
              <Skeleton w="45%" h={16} />
            </div>
          </div>
          <Skeleton w="70%" h={34} />
          <Skeleton w="85%" h={22} />
          <Skeleton h={8} r={4} />
          <Skeleton w="70%" h={16} />
        </div>
        <div className="tsk-grow" aria-hidden="true">
          <Skeleton w={90} h={20} />
          <ul>
            {["70%", "60%", "50%"].map((w, i) => (
              <li key={i}>
                <Skeleton w={w} h={22} />
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="you-stack">
        <SkeletonCard lines={5} height={380} />
      </div>
    </div>
  );
}
