import type { Metadata } from "next";
import "@/components/places/places.css";
import { getCurrentUserId } from "@/lib/user";
import { PLACES_NOT_READY, PLACES_PATH, blankDraft, isVisitId, knownPlacesOf, placeFactsOf, placeStartOf, tagsOf, visitHref } from "@/lib/places";
import { loadPlacesView } from "@/lib/places-server";
import { saveVisit, updateVisit } from "@/app/actions/places";
import { PlaceFormRoute } from "@/components/places/PlacesRoutes";

// The form starts at the server's now (the life zone's clock), and its suggestions are the user's own places.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Check in" };

/**
 * Places › Check in: the form (src/components/places/PlaceForm.tsx), starting now, with the user's places offered as
 * the name is typed (a known one fills in its kind, tags and address), and their tags to tap. Saving opens the new
 * visit. The top bar names the page, so the form starts with the photo. Before the migration it says so in one plain
 * line (a save would answer the same line).
 *
 * ?again= (a visit's own "Check in here again") is that visit's id: the form then starts with its place filled in, and
 * Cancel goes back to it. An id that isn't one of the user's visits is a blank form.
 */
export default async function NewVisitPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const now = new Date();
  const [view, { again: raw }] = await Promise.all([loadPlacesView(getCurrentUserId(), now), searchParams]);
  const from = isVisitId(raw) ? raw : null;
  const again = from ? placeStartOf(view.visits, from) : null;
  return (
    <div className="page narrow">
      <div className="pl-page">
        {/* Keyed on the address alone: a refresh whose read fails never starts the form over (photos not sent yet are in it). */}
        <PlaceFormRoute
          key={from ?? "blank"}
          mode="new"
          draft={blankDraft(now)}
          again={again}
          actions={{ saveVisit, updateVisit }}
          knownPlaces={knownPlacesOf(view.visits, 200)}
          placeFacts={view.ready ? placeFactsOf(view.visits) : null}
          knownTags={tagsOf(view.visits).map((t) => t.tag)}
          notice={view.ready ? null : view.failed ? null : PLACES_NOT_READY}
          cancelHref={again && from ? visitHref(from) : PLACES_PATH}
        />
      </div>
    </div>
  );
}
