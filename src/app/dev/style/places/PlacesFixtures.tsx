"use client";

/**
 * Places' fixture views (src/components/places/fixtures.ts): the list empty, grouped (a place visited three times,
 * its name typed three ways), with that group opened, with a search that matches nothing, not ready and failed; the
 * form empty, filled (Edit, with four stored photos), not ready, its photo tiles (preparing, refused twice, not sent),
 * the unsent footer, the location refused, and started from an earlier visit; a visit with four photos and its other visits, one with only two
 * ratings, the same with the Delete confirm open, not ready, gone, just saved without its pin, and with a photo not sent. The fakes save nothing: Save
 * answers ok after a moment and says so in a line, a picked photo is resized by the browser's own encoder and its
 * "upload" answers ok without sending anything, Delete answers ok, and the views never change. `state` (the page's
 * ?state=) draws one state alone; none draws them all.
 */
import { useEffect, useState } from "react";
import { NO_FILTER, PLACES_NOT_READY, blankDraft, draftOfVisit, placeFactsOf, placeStartOf, tagsOf, type VisitPhoto } from "@/lib/places";
import { LOCATION_OFF } from "@/components/places/locate";
import { PlaceForm } from "@/components/places/PlaceForm";
import { PlacesList } from "@/components/places/PlacesList";
import { VisitDetail } from "@/components/places/VisitDetail";
import { forgetUnsent, keepUnsent } from "@/components/places/photo-store";
import { noteSaved } from "@/components/places/saved-note";
import type { DeleteVisit, SetFavourite, UploadPhoto, VisitFormActions } from "@/components/places/types";
import {
  DETAIL_FIXTURES,
  FISH_BAR,
  FIXTURE_VISITS,
  LIST_FILTER,
  LIST_FIXTURES,
  LOOKOUT,
  LUMEN_LATEST,
  NO_MATCH_QUERY,
  PHOTO_STATE_PICKS,
  PLACES_FIXTURE_NOW,
  PLACES_FIXTURE_STATES,
  UNSENT_PICKS,
  fixturePhotos,
  type PlacesFixtureState,
} from "@/components/places/fixtures";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FAKE_ACTIONS: VisitFormActions = {
  saveVisit: async () => {
    await wait(300);
    return { ok: true, value: { id: "fx-saved", replay: false, photoCount: 0 } };
  },
  updateVisit: async (id, _input, remove) => {
    await wait(300);
    const stored = id === LUMEN_LATEST.id ? fixturePhotos(LUMEN_LATEST.id, 4) : [];
    return { ok: true, value: { id, replay: false, photoCount: stored.filter((p) => !remove?.includes(p.full.id)).length } };
  },
};

const FAKE_UPLOAD: UploadPhoto = async (visitId, ord, photo) => {
  await wait(200);
  const shown: VisitPhoto = {
    ord,
    full: { id: `${visitId}-new-${ord}`, src: "", width: photo.full.width, height: photo.full.height },
    thumb: { id: `${visitId}-newt-${ord}`, src: "", width: photo.thumb.width, height: photo.thumb.height },
  };
  return { ok: true, value: shown };
};

const FAKE_DELETE: DeleteVisit = async () => {
  await wait(300);
  return { ok: true, value: { deleted: 1 } };
};

const FAKE_FAVOURITE: SetFavourite = async (_id, on) => {
  await wait(300);
  return { ok: true, value: { favourite: on } };
};

const TITLES: Record<PlacesFixtureState, string> = {
  "list-empty": "Visits · empty",
  "list-grouped": "Visits · a place visited three times, grouped",
  "list-group-open": "Visits · the grouped place opened",
  "list-no-match": "Visits · a search that matches nothing",
  "list-filtered": "Visits · scenery with one tag",
  "list-not-ready": "Visits · not ready",
  "list-failed": "Visits · the read failed",
  "form-empty": "Check in · empty",
  "form-filled": "Edit · filled, four stored photos",
  "form-scenery": "Edit · scenery, its own ratings and tags",
  "form-not-ready": "Check in · not ready",
  "form-photo-states": "Check in · photos preparing, refused and not sent",
  "form-unsent": "Check in · saved, a photo not sent",
  "form-location-off": "Check in · location refused",
  "form-again": "Check in · again at a place, with where it was last found",
  "visit-four-photos": "A visit · four photos, other visits",
  "visit-two-ratings": "A visit · two ratings",
  "visit-scenery": "A visit · scenery",
  "visit-delete-armed": "A visit · the Delete confirm open",
  "visit-not-ready": "A visit · not ready",
  "visit-gone": "A visit · gone",
  "visit-just-saved": "A visit · just saved, without its pin",
  "visit-photo-unsent": "A visit · one photo not sent",
};

function Done({ line }: { line: string | null }) {
  return line ? (
    <p className="t-meta pl-note" role="status">
      {line}
    </p>
  ) : null;
}

type FormState = "form-empty" | "form-filled" | "form-scenery" | "form-not-ready" | "form-photo-states" | "form-unsent" | "form-location-off" | "form-again";

const AGAIN = placeStartOf(FIXTURE_VISITS, LUMEN_LATEST.id);

function FormFixture({ state }: { state: FormState }) {
  const [line, setLine] = useState<string | null>(null);
  const filled = state === "form-filled";
  const draft = state === "form-scenery" ? draftOfVisit(LOOKOUT, fixturePhotos(LOOKOUT.id, 3)) : filled ? draftOfVisit(LUMEN_LATEST, fixturePhotos(LUMEN_LATEST.id, 4)) : state === "form-unsent" ? draftOfVisit(FISH_BAR, []) : blankDraft(PLACES_FIXTURE_NOW);
  return (
    <>
      <PlaceForm
        mode={filled || state === "form-scenery" ? "edit" : "new"}
        visitId={filled ? LUMEN_LATEST.id : state === "form-scenery" ? LOOKOUT.id : undefined}
        draft={draft}
        again={state === "form-again" ? AGAIN : null}
        actions={FAKE_ACTIONS}
        knownPlaces={["Café Lumen", "Harbour Fish Bar", "Northside Pool"]}
        placeFacts={placeFactsOf(FIXTURE_VISITS)}
        knownTags={tagsOf(FIXTURE_VISITS).map((t) => t.tag)}
        notice={state === "form-not-ready" ? PLACES_NOT_READY : null}
        onDone={(id) => setLine(`Saved ${id}. A fixture keeps nothing.`)}
        cancelHref="/dev/style/places"
        upload={FAKE_UPLOAD}
        initialPhotos={state === "form-photo-states" ? PHOTO_STATE_PICKS : state === "form-unsent" ? UNSENT_PICKS : undefined}
        initialPhase={state === "form-unsent" ? "unsent" : "edit"}
        initialSavedId={state === "form-unsent" ? "fx-saved" : null}
        initialLocLine={state === "form-location-off" ? LOCATION_OFF : null}
      />
      <Done line={line} />
    </>
  );
}

function DetailFixture({ state }: { state: keyof typeof DETAIL_FIXTURES }) {
  const [line, setLine] = useState<string | null>(null);
  return (
    <>
      <VisitDetail detail={DETAIL_FIXTURES[state]} deleteVisit={FAKE_DELETE} setFavourite={FAKE_FAVOURITE} updateVisit={FAKE_ACTIONS.updateVisit} upload={FAKE_UPLOAD} onDeleted={() => setLine("Deleted. A fixture keeps everything.")} initiallyArmed={state === "visit-delete-armed"} />
      <Done line={line} />
    </>
  );
}

/** What a save leaves for the visit's page is in this page load and on this device alone, so it is put there first. */
function AfterFixture({ state }: { state: "visit-just-saved" | "visit-photo-unsent" }) {
  const [left, setLeft] = useState(false);
  useEffect(() => {
    let here = true;
    const id = DETAIL_FIXTURES[state].visit!.id;
    const image = (width: number, height: number) => ({ blob: new Blob(["fixture"], { type: "image/webp" }), width, height });
    if (state === "visit-just-saved") noteSaved(id, { place: 4, noPin: true });
    const kept = state === "visit-photo-unsent" ? keepUnsent(id, [{ ord: 0, photo: { full: image(1600, 1200), thumb: image(480, 360) } }]) : Promise.resolve();
    void kept.then(() => {
      if (here) setLeft(true);
    });
    return () => {
      here = false;
      if (state === "visit-photo-unsent") void forgetUnsent(id);
    };
  }, [state]);
  return <DetailFixture key={String(left)} state={state} />;
}

function One({ state }: { state: PlacesFixtureState }) {
  switch (state) {
    case "list-empty":
    case "list-grouped":
    case "list-group-open":
    case "list-no-match":
    case "list-filtered":
    case "list-not-ready":
    case "list-failed":
      return <PlacesList view={LIST_FIXTURES[state]} initiallyOpen={state === "list-group-open"} initialQuery={state === "list-no-match" ? NO_MATCH_QUERY : ""} initialFilter={state === "list-filtered" ? LIST_FILTER : NO_FILTER} />;
    case "form-empty":
    case "form-filled":
    case "form-scenery":
    case "form-not-ready":
    case "form-photo-states":
    case "form-unsent":
    case "form-location-off":
    case "form-again":
      return <FormFixture state={state} />;
    case "visit-just-saved":
    case "visit-photo-unsent":
      return <AfterFixture state={state} />;
    default:
      return <DetailFixture state={state} />;
  }
}

export function PlacesFixtures({ state }: { state: PlacesFixtureState | null }) {
  const shown = state ? [state] : PLACES_FIXTURE_STATES;
  return (
    <div className="page narrow">
      <div className="pl-fx">
        {shown.map((s) => (
          <section key={s} className="pl-fx-state" data-state={s} aria-label={TITLES[s]}>
            <p className="t-eyebrow pl-note">{TITLES[s]}</p>
            <One state={s} />
          </section>
        ))}
      </div>
    </div>
  );
}
