import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/places/places.css";
import { getCurrentUserId } from "@/lib/user";
import { PLACES_LOAD_FAILED, PLACES_NOT_READY, PLACES_PATH, VISIT_GONE, draftOfVisit, isVisitId, tagsOf, visitHref } from "@/lib/places";
import { loadPlacesView, loadVisitDetail } from "@/lib/places-server";
import { saveVisit, updateVisit } from "@/app/actions/places";
import { PlaceFormRoute, RetryLoad } from "@/components/places/PlacesRoutes";
import { Button } from "@/components/ui/Button";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit visit" };

/**
 * Places › a visit's Edit: the same form, filled from the visit, its stored photos each with Remove. Saving keeps
 * the photos left (closed up in their order) and sends the new ones after them, then opens the visit again.
 */
export default async function EditVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isVisitId(id)) notFound();
  const now = new Date();
  const [detail, view] = await Promise.all([loadVisitDetail(getCurrentUserId(), id, now), loadPlacesView(getCurrentUserId(), now)]);
  if (!detail.ready || !detail.visit) {
    const line = !detail.ready ? (detail.failed ? PLACES_LOAD_FAILED : PLACES_NOT_READY) : VISIT_GONE;
    return (
      <div className="page narrow">
        <div className="pl-page">
          <p className="t-body pl-note">{line}</p>
          <div className="pl-acts">
            {!detail.ready && detail.failed && <RetryLoad />}
            <Button variant="secondary" href={PLACES_PATH} icon="back">
              All visits
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="page narrow">
      <div className="pl-page">
        <h2 className="t-display-m pl-note pl-title">{detail.visit.placeName}</h2>
        <PlaceFormRoute mode="edit" visitId={detail.visit.id} draft={draftOfVisit(detail.visit, detail.photos)} actions={{ saveVisit, updateVisit }} knownTags={tagsOf(view.visits).map((t) => t.tag)} cancelHref={visitHref(detail.visit.id)} />
      </div>
    </div>
  );
}
