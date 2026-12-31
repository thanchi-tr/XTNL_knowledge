import { FormSkeleton } from "@/components/places/Skeletons";

/** Static blocks at the check-in form's geometry (the photo, the kind, the name, the stars, the comment, Save); no shimmer. */
export default function Loading() {
  return <FormSkeleton label="Loading the form" />;
}
