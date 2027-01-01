import "@/components/collection/collection.css";
import { CollectionSkeleton } from "@/components/collection/CollectionSkeleton";
import { BackLink } from "@/components/shell/BackLink";

/** The way back works while the shelves load. */
export default function Loading() {
  return (
    <>
      <BackLink href="/you">Character</BackLink>
      <CollectionSkeleton />
    </>
  );
}
