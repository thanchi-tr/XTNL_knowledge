/**
 * A check-in not saved yet, kept on this device (localStorage) so Back, a tab tap or a reload never costs what was
 * typed. Check in only: Edit keeps its own typed text (useKeptDraft in PlaceForm). Browser only, and every read and write is in a try/catch (storage
 * may be off, full or blocked; the form works without it). Never in a URL and never sent anywhere.
 *
 * What is kept: the name, the address, the kind, the ratings, the tags (and one still being typed) and the comment, and
 * which of the kind, tags and address the user set rather than a known place filling them in; the date and time only once the user has changed
 * it (or sent it), so a draft opened later never records the moment it was started as the moment of the visit. Photos
 * are never kept here: only how many there are, with the draft's key (clientId), under which photo-store.ts has them. A
 * draft that was sent and not answered (`sentName`) also keeps its time and its location, exactly as sent: the visit may already be saved, and sending the same again answers that one visit.
 * `sentLocal` is the time it was sent with, whatever the form's time is changed to later (isSameVisit).
 *
 * It goes on Cancel (unless it was sent and not answered, or came up when another place was started), and by itself after PLACE_DRAFT_KEEP_MS untouched.
 *
 *   draftFrom(raw)            stored data checked field by field, or null when it holds nothing typed
 *   isAsStarted(d, start, …)  whether "Check in here again" is still as it was filled in: nothing typed, so no draft
 *   readDraft · writeDraft    the stored draft (writing one with nothing typed removes it)
 *   setAside · takeAside      a draft for another place, put by while a place is started again, and brought back at the
 *                             next check-in with no draft of its own (a week, as a draft)
 *   dropDraft()               removes it (Cancel)
 *   clearDraftOf(clientId)    removes the draft that save sent, and no other
 *   isSameVisit(sent, …)      whether what the form says now is still the visit that was sent
 */
import { dayKeyOf } from "@/lib/life-day";
import { ADDRESS_MAX, NAME_MAX, PHOTOS_MAX, SUMMARY_MAX, TAG_MAX, NO_RATINGS, cleanLocation, cleanRatings, cleanTags, givenRatings, instantOfWallInput, isClientId, isPlaceKind, kindOf, placeKeyOf, type PlaceKind, type PlaceLocation, type PlaceStart, type Ratings } from "@/lib/places";

export const PLACE_DRAFT_KEY = "xtnl:places:checkin";
export const PLACE_ASIDE_KEY = "xtnl:places:checkin:aside";
/** As long as a work sheet's draft (work-draft.ts). */
export const PLACE_DRAFT_KEEP_MS = 7 * 86_400_000;

export interface FormDraft {
  placeName: string;
  address: string;
  /** The kind on screen; null in a draft kept before it was (the stars then say). */
  kind: PlaceKind | null;
  /** Set by the user, so a known place's own never replaces it. */
  touched: { kind: boolean; tags: boolean; address: boolean };
  ratings: Ratings;
  tags: string[];
  /** A tag still in its line. */
  tagTyped: string;
  summary: string;
  /** A datetime-local value the user chose or sent; null: the form's own now. */
  visitedLocal: string | null;
  location: PlaceLocation | null;
  /** The place's name in a save whose answer never came; null when none was sent. */
  sentName: string | null;
  /** The date and time in that save; kept only with sentName. */
  sentLocal: string | null;
  /** The key it is or will be saved with, and its photos are kept under. */
  clientId: string | null;
  /** How many photos photo-store.ts has for it. */
  photos: number;
}

/** Something typed or rated, or a photo: what makes a draft worth keeping. */
export function hasWords(d: Pick<FormDraft, "placeName" | "address" | "summary" | "ratings" | "tags" | "tagTyped">, photos = 0): boolean {
  return photos > 0 || `${d.placeName}${d.address}${d.summary}${d.tags.join("")}${d.tagTyped}`.trim().length > 0 || givenRatings(d.ratings).length > 0;
}

/**
 * A form that "Check in here again" filled in and nobody has changed: there is nothing of the user's to keep. The
 * location is left out (no draft keeps it). `kind` is the form's own when the place's isn't known.
 */
export function isAsStarted(d: Omit<FormDraft, "clientId" | "photos">, start: PlaceStart, kind: PlaceKind): boolean {
  return (
    d.placeName === start.placeName &&
    d.address === (start.address ?? "") &&
    d.kind === (start.kind ?? kind) &&
    d.tags.length === start.tags.length &&
    d.tags.every((t, i) => t === start.tags[i]) &&
    `${d.tagTyped}${d.summary}`.trim() === "" &&
    givenRatings(d.ratings).length === 0 &&
    d.visitedLocal === null &&
    d.sentName === null
  );
}

/**
 * The form still names the visit that was sent: the same place, on the same life day. Another place, or the same place
 * on another day, is another visit, and is never written over the one that may be saved.
 */
export function isSameVisit(sent: { name: string; local: string | null }, placeName: string, visitedLocal: string): boolean {
  if (placeKeyOf(sent.name) !== placeKeyOf(placeName)) return false;
  const then = instantOfWallInput(sent.local);
  const now = instantOfWallInput(visitedLocal);
  return !then || !now || dayKeyOf(then) === dayKeyOf(now);
}

export function draftFrom(raw: unknown): FormDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const time = (v: unknown) => (typeof v === "string" && instantOfWallInput(v) ? v : null);
  const ratings = cleanRatings(r.ratings);
  const tags = cleanTags(r.tags);
  const sent = typeof r.sentName === "string" && isClientId(r.clientId);
  const location = sent ? cleanLocation(r.location) : null;
  const set = (r.touched && typeof r.touched === "object" ? r.touched : null) as Record<string, unknown> | null;
  const stars = ratings.ok ? ratings.value : { ...NO_RATINGS };
  const kind = isPlaceKind(r.kind) ? r.kind : givenRatings(stars).length > 0 ? kindOf(null, stars) : null;
  const out: FormDraft = {
    placeName: text(r.placeName, NAME_MAX),
    address: text(r.address, ADDRESS_MAX),
    kind,
    // A draft kept before the flags were: what it holds counts as the user's.
    touched: set
      ? { kind: set.kind === true, tags: set.tags === true, address: set.address === true }
      : { kind: kind !== null, tags: tags.ok && tags.value.length > 0, address: text(r.address, ADDRESS_MAX) !== "" },
    ratings: stars,
    tags: tags.ok ? tags.value : [],
    tagTyped: text(r.tagTyped, TAG_MAX + 2),
    summary: text(r.summary, SUMMARY_MAX),
    visitedLocal: time(r.visitedLocal),
    location: location?.ok ? location.value : null,
    sentName: sent ? text(r.sentName, NAME_MAX) : null,
    // A draft kept before sentLocal was: its own time is the one that was sent.
    sentLocal: sent ? (time(r.sentLocal) ?? time(r.visitedLocal)) : null,
    clientId: isClientId(r.clientId) ? r.clientId : null,
    photos: isClientId(r.clientId) && typeof r.photos === "number" && r.photos > 0 ? Math.min(PHOTOS_MAX, Math.floor(r.photos)) : 0,
  };
  return hasWords(out, out.photos) ? out : null;
}

export function dropDraft(): void {
  try {
    window.localStorage.removeItem(PLACE_DRAFT_KEY);
  } catch {
    // Storage off: nothing is kept.
  }
}

export function readDraft(now: number = Date.now()): FormDraft | null {
  try {
    const raw = window.localStorage.getItem(PLACE_DRAFT_KEY);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { at?: unknown } | null;
    if (typeof kept?.at !== "number" || now - kept.at > PLACE_DRAFT_KEEP_MS) {
      dropDraft();
      return null;
    }
    return draftFrom(kept);
  } catch {
    return null;
  }
}

/** A draft as it is stored: the location and the sent name and time only with a save that was sent. */
function storedOf(d: FormDraft, now: number) {
  const sent = d.sentName !== null && d.clientId !== null;
  return { ...d, ...(sent ? {} : { location: null, sentName: null, sentLocal: null }), at: now };
}

export function writeDraft(d: FormDraft, now: number = Date.now()): void {
  try {
    if (!hasWords(d, d.photos)) {
      window.localStorage.removeItem(PLACE_DRAFT_KEY);
      return;
    }
    window.localStorage.setItem(PLACE_DRAFT_KEY, JSON.stringify(storedOf(d, now)));
  } catch {
    // Storage off or full: nothing is lost from the screen.
  }
}

/** The drafts set aside and still in their week, oldest first, as stored. */
function asideRows(now: number): unknown[] {
  const rows: unknown = JSON.parse(window.localStorage.getItem(PLACE_ASIDE_KEY) ?? "[]");
  if (!Array.isArray(rows)) return [];
  return rows.filter((r: { at?: unknown } | null) => typeof r?.at === "number" && now - r.at <= PLACE_DRAFT_KEEP_MS && draftFrom(r) !== null);
}

/** Puts a draft by, beside any others; the form's own place in storage is then free. False when it couldn't be kept. */
export function setAside(d: FormDraft, now: number = Date.now()): boolean {
  try {
    window.localStorage.setItem(PLACE_ASIDE_KEY, JSON.stringify([...asideRows(now), storedOf(d, now)]));
    dropDraft();
    return true;
  } catch {
    return false;
  }
}

/** Takes back the draft set aside last (with a name, that place's own), or null. */
export function takeAside(placeName: string | null = null, now: number = Date.now()): FormDraft | null {
  try {
    const rows = asideRows(now);
    const key = placeName === null ? null : placeKeyOf(placeName);
    const at = rows.findLastIndex((r) => key === null || placeKeyOf(draftFrom(r)?.placeName ?? "") === key);
    const rest = rows.filter((_, i) => i !== at);
    if (rest.length > 0) window.localStorage.setItem(PLACE_ASIDE_KEY, JSON.stringify(rest));
    else window.localStorage.removeItem(PLACE_ASIDE_KEY);
    return at < 0 ? null : draftFrom(rows[at]);
  } catch {
    return null;
  }
}

export function clearDraftOf(clientId: string): void {
  if (readDraft()?.clientId === clientId) dropDraft();
}
