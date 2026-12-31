import { ListSkeleton } from "@/components/places/Skeletons";

/** Static blocks at the list's geometry (the search with Check in, the filters, two photo cards); no shimmer. */
export default function Loading() {
  return <ListSkeleton />;
}
