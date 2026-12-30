/**
 * The phone's Places routes bound to Places' own reads and writes (docs/mobile-api.md, /places*; the handlers are in
 * src/lib/mobile-api-server.ts). Each is the function the web's page or action calls, its answer narrowed to
 * places-mobile.ts's shapes. A record, never a reward: nothing here pays.
 *
 * Its own module, apart from mobile-api-cores.ts, as lift-mobile-cores.ts is: that one carries the paying cores. Only
 * the /places route files import it (scripts/mobile-api-check.ts and scripts/places-check.ts).
 */
import { getCurrentUserId } from "./user";
import { PLACES_LOAD_FAILED, PLACES_NOT_READY, SAVE_FAILED, VISIT_GONE, isFavourite, wallInputOf, type PhotoImage, type VisitView } from "./places";
import { deleteVisitCore, handlePhotoGet, handlePhotoUpload, loadPlacesView, loadVisitDetail, saveVisitCore, setFavouriteCore, updateVisitCore } from "./places-server";
import { MOBILE_TOKEN_ENV } from "./mobile-api";
import type { MobilePlacesDeps } from "./mobile-api-server";
import type { MobileImage, MobileVisit, PlacesAnswer } from "./places-mobile";

const imageOf = (i: PhotoImage): MobileImage => ({ id: i.id, width: i.width, height: i.height });

const visitOf = (v: VisitView): MobileVisit => ({
  id: v.id,
  placeName: v.placeName,
  placeKey: v.placeKey,
  address: v.address,
  location: v.location,
  visitedAt: v.visitedAt,
  visitedLocal: wallInputOf(new Date(v.visitedAt)),
  day: v.day,
  kind: v.kind,
  ...(v.kindGuessed ? { kindGuessed: true as const } : {}),
  ratings: v.ratings,
  overall: v.overall,
  tags: v.tags,
  favourite: v.favourite,
  summary: v.summary,
  photoCount: v.photoCount,
  thumb: v.thumb ? imageOf(v.thumb) : null,
});

const unread = (failed: boolean): PlacesAnswer<never> => (failed ? { ok: false, error: PLACES_LOAD_FAILED, code: "unavailable" } : { ok: false, error: PLACES_NOT_READY });

/** A write that threw is the server's fault (sent again); any other refusal is a rule's. */
const failed = (error: string): PlacesAnswer<never> => (error === SAVE_FAILED ? { ok: false, error, code: "unavailable" } : { ok: false, error });

export const realPlacesDeps: MobilePlacesDeps = {
  token: () => process.env[MOBILE_TOKEN_ENV],
  userId: () => getCurrentUserId(),
  now: () => new Date(),
  loadPlaces: async (userId, now) => {
    const view = await loadPlacesView(userId, now);
    return view.ready ? { ok: true, value: { today: view.today, nowLocal: wallInputOf(now), visits: view.visits.map(visitOf) } } : unread(view.failed);
  },
  loadVisit: async (userId, id, now) => {
    const d = await loadVisitDetail(userId, id, now);
    if (!d.ready) return unread(d.failed);
    if (!d.visit) return { ok: false, error: VISIT_GONE };
    return {
      ok: true,
      value: {
        visit: { ...visitOf(d.visit), favourite: isFavourite([d.visit, ...d.others]) },
        photos: d.photos.map((p) => ({ ord: p.ord, full: imageOf(p.full), thumb: p.thumb ? imageOf(p.thumb) : null })),
      },
    };
  },
  // A new check-in is keyed by its clientId in its own row, and an edit names its photos by id: a resend repeats nothing.
  saveVisit: async (userId, id, input, remove, now) => {
    const res = await (id === null ? saveVisitCore(userId, input, now) : updateVisitCore(userId, id, input, remove, now));
    return res.ok ? res : failed(res.error);
  },
  setFavourite: async (userId, id, on) => {
    const res = await setFavouriteCore(userId, id, on);
    return res.ok ? res : failed(res.error);
  },
  deleteVisit: async (userId, id) => {
    const res = await deleteVisitCore(userId, id);
    return res.ok ? res : failed(res.error);
  },
  savePhoto: async (request) => {
    const res = (await (await handlePhotoUpload(request)).json()) as { ok: true; value: { ord: number } } | { ok: false; error: string };
    return res.ok ? { ok: true, value: { ord: res.value.ord } } : failed(res.error);
  },
  loadImage: (request, id) => handlePhotoGet(request, id),
};
