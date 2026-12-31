import { Skeleton, SkeletonCard } from "@/components/ui/Tabs";

/** The next free emblem, the fold's button and, open under it, the path chips, the header and the ladder; no shimmer. */
export default function Loading() {
  return (
    <div className="em" aria-busy="true">
      <span className="sr-only">Loading emblems</span>
      <Skeleton w="80%" h={24} />
      <div className="em-all">
        <Skeleton h={48} r={24} />
        <div className="em-in">
          <div style={{ display: "flex", gap: 6, overflow: "hidden", padding: "2px 2px 4px" }}>
            {[88, 96, 132, 104, 92].map((w, i) => (
              <Skeleton key={i} w={w} h={40} r={10} />
            ))}
          </div>
          <Skeleton h={96} r={16} className="skel-phead" />
          <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 16 }}>
            <SkeletonCard lines={3} height={180} />
            <SkeletonCard lines={3} height={240} />
          </div>
        </div>
      </div>
    </div>
  );
}
