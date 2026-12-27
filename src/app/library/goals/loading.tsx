import { Skeleton } from "@/components/ui/Tabs";
import "@/components/goals/goals.css";

/** Static blocks at the page's geometry; no shimmer. */
export default function Loading() {
  return (
    <div className="page gl-page" aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton w="70%" h={30} />
      <Skeleton h={96} r={24} />
      <Skeleton h={52} r={26} />
      <Skeleton h={52} r={26} />
    </div>
  );
}
