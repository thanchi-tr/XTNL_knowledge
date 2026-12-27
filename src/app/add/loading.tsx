import { Skeleton } from "@/components/ui/Tabs";
import "@/components/AddIdeaForm.css";

/** Static blocks at the New idea form's geometry; no shimmer. */
export default function Loading() {
  return (
    <div className="page narrow add-page" aria-busy="true">
      <span className="sr-only">Loading the form</span>
      <div className="cf" aria-hidden="true">
        <div>
          <div className="cf-head">
            <Skeleton w={64} h={14} />
          </div>
          <Skeleton h={104} r={24} />
        </div>
        <div>
          <div className="cf-head">
            <Skeleton w={52} h={14} />
          </div>
          <Skeleton h={104} r={24} />
        </div>
        <Skeleton w={56} h={14} />
        <Skeleton h={56} r={28} />
      </div>
    </div>
  );
}
