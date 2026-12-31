import { Skeleton } from "@/components/ui/Tabs";

/** The two lines every account has: the next free emblem, and the button for all of them; no shimmer. */
export default function Loading() {
  return (
    <div className="em" aria-busy="true">
      <span className="sr-only">Loading emblems</span>
      <Skeleton w="80%" h={24} />
      <div className="em-all">
        <Skeleton h={48} r={24} />
      </div>
    </div>
  );
}
