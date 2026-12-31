import { VisitSkeleton } from "@/components/places/Skeletons";

/** Static blocks at a visit's geometry (a 4:3 photo, its name, stars and day, the comment, the map); no shimmer. */
export default function Loading() {
  return <VisitSkeleton />;
}
