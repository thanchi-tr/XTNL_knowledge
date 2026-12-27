import { Skeleton, SkeletonCard } from "@/components/ui/Tabs";
import "@/components/workspace/review.css";

/**
 * The hub at its final geometry — "15 ready" and Start, then Recent and the
 * encounters — as static blocks: no shimmer, no fade (nothing moves on arrival).
 */
export default function Loading() {
  return (
    <div className="page cq-main" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="rv-start" aria-hidden="true">
        <div className="rv-ready">
          <div className="rv-ready-row">
            <Skeleton w={150} h={52} r={26} />
            <Skeleton w={92} h={52} r={26} />
          </div>
          <Skeleton w="55%" h={14} />
        </div>
      </div>
      <div className="rv-hub">
        <div className="rv-col">
          <SkeletonCard lines={3} height={150} />
        </div>
        <div className="rv-col">
          <SkeletonCard lines={2} height={104} />
        </div>
      </div>
    </div>
  );
}
