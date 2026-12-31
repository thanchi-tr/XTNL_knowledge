/**
 * Where the phone is, asked once and only from a tap ("Pin where I am" in the form, "Add it" on a visit saved without
 * its pin). The browser asks the user; nothing is read before the tap or after the answer. Browser only.
 */
import { ACCURACY_MAX, type PlaceLocation } from "@/lib/places";

export const LOCATING = "Finding where you are…";
export const LOCATION_OFF = "Location is off for this site. Allow it in the browser to add one.";
export const LOCATION_FAILED = "Couldn't get a location. Try again.";
export const LOCATION_NONE = "This browser can't share a location.";

/** The answer, once: a location, or the line that says why there is none. */
export function whereNow(give: (at: PlaceLocation | null, line: string | null) => void): void {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    give(null, LOCATION_NONE);
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const acc = Number.isFinite(pos.coords.accuracy) ? Math.min(ACCURACY_MAX, Math.round(pos.coords.accuracy)) : null;
      give({ lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6, accuracyM: acc }, null);
    },
    (err) => give(null, err.code === 1 ? LOCATION_OFF : LOCATION_FAILED),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }
  );
}
