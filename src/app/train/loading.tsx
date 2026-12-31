import "@/components/train/train.css";
import { SkeletonCard } from "@/components/ui/Tabs";

/** Static cards at the page's geometry (exercise, then the weight); no shimmer. */
export default function Loading() {
  return (
    <div className="page cq-main" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="wt-two">
        <SkeletonCard lines={3} height={180} />
        <SkeletonCard lines={4} height={320} />
      </div>
    </div>
  );
}
