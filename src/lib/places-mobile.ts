/**
 * Places on the phone (docs/mobile-api.md, /places*): the shapes its replies carry, and the save's body. Pure, with no
 * import: the shared phone files read these types, and they may not reach Places itself (scripts/places-check.ts keeps
 * every paying file away from it), so src/lib/places-mobile-cores.ts, which does, builds them.
 */

/** A stored image: its id is what GET /places/image takes. */
export interface MobileImage {
  id: string;
  width: number;
  height: number;
}

export interface MobileVisit {
  id: string;
  placeName: string;
  /** The name folded: visits with one key are one place. */
  placeKey: string;
  address: string | null;
  location: { lat: number; lng: number; accuracyM: number | null } | null;
  /** An ISO instant, and the same as a wall clock in the life zone ('2026-11-01T13:05'), which a save sends back. */
  visitedAt: string;
  visitedLocal: string;
  day: string;
  kind: string;
  /** Nothing said what it was: `kind` is only "other" by default, and a new visit doesn't take it over. */
  kindGuessed?: true;
  /** Each 1..5, or null: not rated. */
  ratings: Readonly<Record<string, number | null>>;
  overall: number | null;
  tags: readonly string[];
  favourite: boolean;
  summary: string | null;
  photoCount: number;
  thumb: MobileImage | null;
}

export interface MobilePlaces {
  today: string;
  /** Now in the life zone, as `visitedLocal`: what a new check-in starts at. */
  nowLocal: string;
  /** Newest first. */
  visits: MobileVisit[];
}

export interface MobileVisitPage {
  visit: MobileVisit;
  photos: { ord: number; full: MobileImage; thumb: MobileImage | null }[];
}

export interface MobileSavedVisit {
  id: string;
  /** The save had landed already (a resend of the same check-in). */
  replay: boolean;
  /** How many photos it keeps: the next one goes at this place. */
  photoCount: number;
}

export type PlacesAnswer<T> = { ok: true; value: T } | { ok: false; error: string; code?: "unavailable" };

/** POST /places/save's fields (and `clientId`); places.ts cleanVisitInput checks every one. */
export const PLACE_SAVE_KEYS = ["id", "placeName", "address", "location", "visitedLocal", "kind", "ratings", "tags", "summary", "remove"] as const;

/** places.ts VISIT_GONE (scripts/mobile-api-check.ts holds the two the same). */
export const PLACE_VISIT_GONE = "That visit isn't here.";
