import "@/components/train/train.css";
import { SkeletonCard } from "@/components/ui/Tabs";

/** Exercise's shape: the week's line, the form, then the sessions under it. Static, no shimmer. */
export default function Loading() {
  return (
    <div className="page cq-main" aria-busy="true">
      <span className="sr-only">Loading</span>
      <SkeletonCard lines={2} height={120} />
      <SkeletonCard lines={5} height={420} />
      <SkeletonCard lines={3} height={200} />
    </div>
  );
}
