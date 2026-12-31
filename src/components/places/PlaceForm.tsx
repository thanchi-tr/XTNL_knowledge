"use client";

/**
 * Places › Check in, and a visit's Edit, in the order it is done at a table: up to four photos, what sort of place (a
 * restaurant, scenery or something else, which picks the four ratings), its name (the one thing required), one row of
 * stars (the kind's LEAD_RATING), a line about it, tags, and an optional location (only when "Pin where I am" is
 * tapped: the browser asks, and nothing is read before the tap or after it). The rest waits folded under More: an
 * address, when (now by default, a date and a time to change) and the other three ratings (each 1 to 5 stars or Not
 * rated, the overall the mean of those given). Save stays in reach over the tab bar (places.css .pl-foot).
 *
 * More opens by itself whenever it holds something of the user's that would else be out of sight (an Edit, a draft with
 * an address or a time, a star of another rating, also after a change of kind) or what a save was refused for. The
 * address a known place fills in is only named on its line.
 *
 * A place visited before fills in its kind, its tags and its address once its name is typed, unless the user has set
 * them. A record, never a reward: Save keeps it and says nothing about points.
 *
 * Save sends the fields first (actions.saveVisit, or updateVisit with the stored photos removed, named by their full
 * image's id so a retry after a lost answer removes nothing more), then each new photo in turn to its own place
 * (upload), so a lost photo never costs the visit. One clientId per check-in, made at the
 * first Save and sent again on a retry, so a resend saves it once. When a photo doesn't send, the form says how many,
 * keeps the visit, and offers to send them again (each to the place it was given, so a retry replaces, never adds) or
 * to go on without them. `onDone(id)` is the page's navigation (PlaceFormRoute) or a fixture's line; `onUnsent` says
 * the visit is saved though a photo isn't, so the page can refresh what Back would show. While a save or a photo is on
 * its way there is no Cancel (it would cancel nothing), and a line asks the user to stay until the photos are sent.
 * `onCancel` is the page's way out of the form; without it Cancel takes the form's place in the history.
 *
 * `keepDraft` (Check in on its page) keeps what is typed on this device (draft-store.ts) and brings it back after
 * Back, a tab tap or a reload, with a line that says so and a way to clear it. It goes as soon as the visit is saved,
 * and on Cancel, unless it was sent and never answered: that visit may be saved, and only its key can tell.
 * A form nobody has touched moves its time on when it comes back into view, and one whose time was never changed when
 * Back opens it again, so it still starts at now.
 *
 * `again` (a visit's "Check in here again") starts the form with its place filled in: the name, and all a known place
 * brings, with where it was last found, said to be from an earlier visit. All of it goes when the name becomes another
 * place's. It is the place's and not yet the user's, so no draft is kept until something is changed. A draft for
 * another place still on the device is shown first, with a line that names it and a tap to start this place instead,
 * which sets that draft aside (draft-store.ts) and never throws it away.
 *
 * Only the Save button saves (a type="button" with its own click): the form's submit is always cancelled, so the
 * keyboard's Enter, Next or Go in a one-line field never saves a half-filled check-in. Enter in Place moves to the
 * comment (Address may be folded away) and in Address to When (their enterKeyHint is "next").
 *
 * `actions` are the server actions (page) or fakes (fixtures); `encode` and `upload` default to the browser's own
 * (photo-encode.ts, upload.ts) and a fixture passes fakes. The initial* props are a fixture's (a tile preparing or
 * refused, the unsent footer, the location refused); the pages never pass them. Nothing here imports a server module,
 * and nothing here touches a URL.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ACCURACY_MAX,
  ADDRESS_MAX,
  ADDRESS_TOO_LONG,
  NAME_MAX,
  KIND_LABELS,
  KIND_RATINGS,
  LEAD_RATING,
  NAME_NEEDED,
  NO_RATINGS,
  PLACE_KINDS,
  RATING_LABELS,
  SAVE_FAILED,
  SUMMARY_MAX,
  WHEN_EARLY,
  WHEN_LATER,
  WHEN_NEEDED,
  addTags,
  givenRatings,
  instantOfWallInput,
  locationLineOf,
  overallOf,
  placeKeyOf,
  ratingsFor,
  stripInvisible,
  wallInputOf,
  type KnownPlace,
  type PlaceDraft,
  type PlaceKind,
  type PlaceLocation,
  type PlaceStart,
  type RatingKey,
  type Ratings,
} from "@/lib/places";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { PhotoPicker, usePickedPhotos, type NewPick, type PickedPhoto } from "./PhotoPicker";
import { StarInput } from "./StarInput";
import { Stars } from "./Stars";
import { TagInput } from "./TagInput";
import { clearDraftOf, dropDraft, hasWords, isAsStarted, isSameVisit, readDraft, setAside, takeAside, writeDraft, type FormDraft } from "./draft-store";
import { encodePhoto } from "./photo-encode";
import { uploadPhoto } from "./upload";
import type { EncodePhoto, SaveVisitInput, UploadPhoto, VisitFormActions } from "./types";

export const LOCATING = "Finding where you are…";
export const LOCATION_OFF = "Location is off for this site. Allow it in the browser to add one.";
export const LOCATION_FAILED = "Couldn't get a location. Try again.";
export const LOCATION_NONE = "This browser can't share a location.";
export const LOCATION_ADDED = "Location added.";
export const LOCATION_EARLIER = "From an earlier visit.";
export const STILL_LOCATING = "Still finding your location. Save again in a moment, or tap Stop looking.";
export const STAY_FOR_PHOTOS = "Stay here until the photos are sent.";
export const DRAFT_BACK = "What you typed before is back. Photos and your location aren't kept.";
export const DRAFT_AGAIN = "It's back.";
/** Said with a draft that came back without a time of its own: When is under More, out of sight. */
export const TIME_IS_NOW = "The time is set to now. Change it under More.";
export const DRAFT_SENT = "Your last save may not have gone through. What you sent is back, without its photos. Save it again to be sure.";
/** The comment's count is drawn from here on: before it, nobody is near the end. */
export const COUNT_FROM = 240;
/** What a save can be refused for that sits under More, and its field. */
const IN_MORE: Readonly<Record<string, "at" | "address">> = { [WHEN_NEEDED]: "at", [WHEN_LATER]: "at", [WHEN_EARLY]: "at", [ADDRESS_TOO_LONG]: "address" };
const UNREACHABLE = "Couldn't reach the server. Try again.";

/** A UUID v4: crypto.randomUUID on a secure context, else the same shape from getRandomValues (plain http on a LAN). */
export function newClientId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** '2 photos didn't send.' */
export function unsentLineOf(n: number): string {
  return n === 1 ? "1 photo didn't send. The visit is saved." : `${n} photos didn't send. The visit is saved.`;
}

/** The line once a kept draft is cleared: `photos` picked in this form stay (they can't be put back). */
export function clearedLineOf(photos: number): string {
  return photos === 0 ? "Cleared." : photos === 1 ? "Cleared. Your photo is still here." : "Cleared. Your photos are still here.";
}

/** Before a draft's own line, when it isn't for the place just tapped. */
export function otherLineOf(name: string): string {
  return name.trim() ? `This is your check-in for ${name.trim()}.` : "This is another check-in.";
}

/** The line once that draft is set aside for the place that was tapped. */
export function asideLineOf(name: string, photos: number): string {
  const line = `Your check-in for ${name.trim() || "another place"} is kept for later.`;
  return photos === 0 ? line : `${line} ${photos === 1 ? "The photo you picked is still here." : "The photos you picked are still here."}`;
}

/** A star given to one of the kind's ratings under More. */
export function hasOtherStars(kind: PlaceKind, r: Ratings): boolean {
  return KIND_RATINGS[kind].some((k) => k !== LEAD_RATING[kind] && r[k] !== null);
}

/** When this browser first showed a form drawn at a time (a datetime-local value). Back shows an old one again. */
const firstShown = new Map<string, number>();

/**
 * The time now on a form the server drew at `local`: that time plus how long ago this browser first showed it. Counted,
 * never read off the device's clock, which may be wrong or in another zone. Only in the browser, after mount.
 */
export function formNow(local: string, now: number = Date.now()): string {
  const first = firstShown.get(local) ?? now;
  firstShown.set(local, first);
  const at = instantOfWallInput(local);
  return at ? wallInputOf(new Date(at.getTime() + Math.max(0, now - first))) : local;
}

/** The focus is inside `box`, or nowhere (the control that held it was disabled or has gone). */
function focusIsLostOr(box: HTMLElement | null): boolean {
  const at = document.activeElement;
  return !at || at === document.body || !!box?.contains(at);
}

export type FormPhase = "edit" | "saving" | "sending" | "unsent";

/**
 * Save is pressed with the cursor still in a field: the cursor stays there. Leaving a field can add a row of tags above
 * Save, which would move Save from under the finger before the tap counts.
 */
function stay(e: React.MouseEvent) {
  e.preventDefault();
}

/** What was in the form is out of it, and can be put back. */
function isGone<T extends { is: string }>(kept: T): kept is Extract<T, { is: "cleared" | "aside" }> {
  return kept.is === "cleared" || kept.is === "aside";
}

const UNTOUCHED = { kind: false, tags: false, address: false };

/** Enter in a one-line field moves on to the field `nextId` names (never a submit; an IME's Enter is its own). */
function enterMovesTo(nextId: string) {
  return (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    document.getElementById(nextId)?.focus();
  };
}

export function PlaceForm({
  mode,
  visitId,
  draft,
  again: againNow = null,
  actions,
  knownPlaces = [],
  placeFacts = [],
  knownTags = [],
  notice = null,
  onDone,
  onUnsent,
  onCancel,
  keepDraft = false,
  cancelHref,
  encode = encodePhoto,
  upload = uploadPhoto,
  initialPhotos,
  initialPhase = "edit",
  initialSavedId = null,
  initialLocLine = null,
}: {
  mode: "new" | "edit";
  /** Edit: the visit. */
  visitId?: string;
  draft: PlaceDraft;
  /** Check in here again: the place to start with, over the blank draft. */
  again?: PlaceStart | null;
  actions: VisitFormActions;
  /** The user's places, newest first, offered as the name is typed. */
  knownPlaces?: readonly string[];
  /** What those places are known to be (places.ts placeFactsOf); null: they couldn't be read, so nothing is filled in or taken back. */
  placeFacts?: readonly KnownPlace[] | null;
  /** The user's tags, the most used first. */
  knownTags?: readonly string[];
  /** One plain line over the form (the tables not ready). */
  notice?: string | null;
  onDone: (id: string) => void;
  /** The visit is saved, and a photo of it isn't. */
  onUnsent?: () => void;
  /** Cancel's own way out, in place of the link to cancelHref. */
  onCancel?: () => void;
  /** Check in on its page: keep what is typed on this device until it is saved. */
  keepDraft?: boolean;
  cancelHref: string;
  encode?: EncodePhoto;
  upload?: UploadPhoto;
  /** A fixture's photo tiles in place of the draft's (preparing, refused, not sent). */
  initialPhotos?: readonly PickedPhoto[];
  /** A fixture's starting phase and saved visit (the unsent footer). */
  initialPhase?: FormPhase;
  initialSavedId?: string | null;
  /** A fixture's location line (the browser refused). */
  initialLocLine?: string | null;
}) {
  const id = useId();
  /** The place it started with, for as long as the form is open: a refresh that reads it differently changes nothing. */
  const [again] = useState(againNow);
  const [placeName, setPlaceName] = useState(again?.placeName ?? draft.placeName);
  const [address, setAddress] = useState(again?.address ?? draft.address);
  const [location, setLocation] = useState<PlaceLocation | null>(again?.location ?? draft.location);
  /** The location is the user's own to keep or leave out, not the one `again` filled in. */
  const [locOwn, setLocOwn] = useState(again === null);
  const [locLine, setLocLine] = useState<string | null>(initialLocLine);
  const [visitedLocal, setVisitedLocal] = useState(draft.visitedLocal);
  const [kind, setKind] = useState<PlaceKind>(again?.kind ?? draft.kind);
  const [ratings, setRatings] = useState<Ratings>({ ...draft.ratings });
  const [tags, setTags] = useState<string[]>(again?.tags ?? draft.tags);
  const [tagTyped, setTagTyped] = useState("");
  const [tagError, setTagError] = useState<string | null>(null);
  /** Set by the user, so a known place's own never replaces it. An Edit's are all the visit's. */
  const [touched, setTouched] = useState({ kind: mode === "edit", tags: mode === "edit", address: mode === "edit" });
  const [summary, setSummary] = useState(draft.summary);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<FormPhase>(initialPhase);
  const [savedId, setSavedId] = useState<string | null>(initialSavedId);
  const [moreOpen, setMoreOpen] = useState(mode === "edit" || hasOtherStars(draft.kind, draft.ratings));
  const photos = usePickedPhotos(draft.photos, encode, initialPhotos);
  const clientId = useRef<string | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const tagRef = useRef<HTMLInputElement | null>(null);
  const locRef = useRef<HTMLDivElement | null>(null);
  const footRef = useRef<HTMLDivElement | null>(null);
  const locked = phase !== "edit";
  const shown = ratingsFor(kind, ratings);
  const overall = overallOf(shown);
  /** Stars given under another kind: saving leaves them out. */
  const hiddenStars = Object.values(ratings).filter((v) => v !== null).length > Object.values(shown).filter((v) => v !== null).length;
  const looking = locLine === LOCATING;
  const nameMissing = error === NAME_NEEDED;
  const wrongInMore = error === null ? undefined : IN_MORE[error];
  const lead = LEAD_RATING[kind];
  const counted = summary.length >= COUNT_FROM;

  // ── The draft kept on this device (keepDraft) ──
  const [loaded, setLoaded] = useState(false);
  /** The time was picked (or sent), not the form's own now. */
  const [whenPicked, setWhenPicked] = useState(false);
  /** The save whose answer never came; `earlier`: sent before this form was opened. */
  const [sent, setSent] = useState<{ name: string; local: string | null; earlier: boolean } | null>(null);
  /** The line over the form: a draft came back, or it was just cleared or set aside (and can be put back), or put back. */
  const [kept, setKept] = useState<{ is: "typed" | "sent" | "again" } | { is: "cleared" | "aside"; was: FormDraft } | null>(null);
  /** The place of the draft that came back in `again`'s stead; null when it is this place's, or there is none. */
  const [otherPlace, setOtherPlace] = useState<string | null>(null);
  const typed = useMemo<Omit<FormDraft, "clientId">>(
    () => ({ placeName, address, kind, touched, ratings, tags, tagTyped, summary, visitedLocal: whenPicked ? visitedLocal : null, location, sentName: sent?.name ?? null, sentLocal: sent?.local ?? null }),
    [placeName, address, touched, kind, ratings, tags, tagTyped, summary, whenPicked, visitedLocal, location, sent]
  );
  /** Something of the user's is in the form: words, or, started from a place, anything changed from it. */
  const changed = again ? !isAsStarted(typed, again, draft.kind) : hasWords(typed);

  function fill(d: FormDraft) {
    setPlaceName(d.placeName);
    setAddress(d.address);
    setKind(d.kind ?? draft.kind);
    setRatings({ ...d.ratings });
    setTags(d.tags);
    setTagTyped(d.tagTyped);
    setTagError(null);
    setTouched(d.touched);
    setSummary(d.summary);
    setLocation(d.location);
    setLocOwn(true);
    if (d.visitedLocal !== null) setVisitedLocal(d.visitedLocal);
    setWhenPicked(d.visitedLocal !== null);
    setSent(d.sentName === null ? null : { name: d.sentName, local: d.sentLocal, earlier: true });
    clientId.current = d.clientId;
    if (hasOtherStars(d.kind ?? draft.kind, d.ratings) || (d.touched.address && d.address !== "") || d.visitedLocal !== null) setMoreOpen(true);
  }

  // The form's own now is the server's time when the page was drawn, plus how long this browser has had that page.
  useEffect(() => {
    if (keepDraft) formNow(draft.visitedLocal);
  }, [keepDraft, draft.visitedLocal]);

  // Storage exists only after mount (the server has none, and the first client render must match it).
  const restored = useRef(false);
  /** Cancelled: on the way out. */
  const left = useRef(false);
  useEffect(() => {
    if (!keepDraft || restored.current) return;
    restored.current = true;
    // One set aside waits for a check-in with no draft of its own; a place started again takes only its own.
    const d = readDraft() ?? takeAside(again?.placeName);
    if (d) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fill(d);
      // Changed to another place since it was sent: these words were never sent.
      setKept({ is: d.sentName === null || placeKeyOf(d.sentName) !== placeKeyOf(d.placeName) ? "typed" : "sent" });
      setOtherPlace(otherThan(d));
    }
    if (!d || d.visitedLocal === null) setVisitedLocal(formNow(draft.visitedLocal));
    setLoaded(true);
    // `fill` is made again on every render and only sets state; this runs once (`restored`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepDraft, draft.visitedLocal, again]);

  useEffect(() => {
    if (!loaded || phase !== "edit" || left.current) return;
    if (changed) writeDraft({ ...typed, clientId: clientId.current });
    else dropDraft();
  }, [loaded, phase, typed, changed]);

  const untouched = keepDraft && !locked && !changed && !whenPicked && (location === null || !locOwn) && !looking && photos.items.length === 0;
  useEffect(() => {
    if (!untouched) return;
    const look = () => {
      if (document.visibilityState === "visible") setVisitedLocal(formNow(draft.visitedLocal));
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [untouched, draft.visitedLocal]);

  /** A draft's place, when `again` is another one. */
  function otherThan(d: FormDraft): string | null {
    return again && placeKeyOf(d.placeName) !== again.key ? d.placeName : null;
  }

  /** Clear it, or start `again`'s place in the draft's stead: the form as it opened, and what was in it can be put back. */
  function clearTyped() {
    const was: FormDraft = { ...typed, clientId: clientId.current };
    setKept({ is: otherPlace !== null && setAside(was) ? "aside" : "cleared", was });
    setOtherPlace(null);
    fill({ placeName: again?.placeName ?? "", address: again?.address ?? "", kind: again?.kind ?? null, touched: UNTOUCHED, ratings: { ...NO_RATINGS }, tags: again?.tags ?? [], tagTyped: "", summary: "", visitedLocal: null, location: again?.location ?? null, sentName: null, sentLocal: null, clientId: null });
    setLocOwn(again === null);
    setVisitedLocal(formNow(draft.visitedLocal));
    lookNo.current++; // a location still being found is not added after the clear
    setLocLine(null);
    setError(null);
  }

  function putBack(was: FormDraft, aside: boolean) {
    if (aside) takeAside(was.placeName);
    fill(was);
    setOtherPlace(otherThan(was));
    setKept({ is: was.sentName === null ? "again" : "sent" });
  }

  // ── Focus follows a control that goes (only when it was there, so typing elsewhere is never interrupted) ──
  const moveInLoc = useRef(false);
  useEffect(() => {
    if (!moveInLoc.current) return;
    moveInLoc.current = false;
    locRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, [location]);

  const lastPhase = useRef(phase);
  useEffect(() => {
    const was = lastPhase.current;
    lastPhase.current = phase;
    if (was === phase || phase === "saving" || phase === "sending") return;
    if (!focusIsLostOr(footRef.current)) return;
    if (phase === "edit" && nameMissing) nameRef.current?.focus();
    else if (phase === "edit" && wrongInMore) document.getElementById(`${id}-${wrongInMore}`)?.focus();
    else footRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [phase, nameMissing, wrongInMore, id]);

  const lookNo = useRef(0);

  /**
   * The name as typed: a place visited before brings its kind, tags and address, and another name takes them back. The
   * location `again` filled in is its place's alone, so another name takes that too.
   */
  function factsNow(): { kind: PlaceKind; tags: string[]; address: string; location: PlaceLocation | null } {
    if (mode !== "new" || placeFacts === null) return { kind, tags, address, location };
    const key = placeKeyOf(placeName);
    const started = again !== null && key === again.key;
    const known = started ? again : placeName.trim() ? placeFacts.find((p) => p.key === key) : undefined;
    return {
      location: locOwn ? location : started ? again.location : null,
      kind: touched.kind ? kind : (known?.kind ?? draft.kind),
      tags: touched.tags ? tags : (known?.tags ?? []),
      address: touched.address ? address : (known?.address ?? ""),
    };
  }

  function nameDone() {
    if (mode !== "new" || locked) return;
    const now = factsNow();
    setKind(now.kind);
    setTags(now.tags);
    setAddress(now.address);
    setLocation(now.location);
  }

  /** "Pin where I am": the one place the browser is asked, and only on this tap. */
  function locate() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocLine(LOCATION_NONE);
      return;
    }
    const no = ++lookNo.current;
    setLocLine(LOCATING);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (no !== lookNo.current) return;
        const acc = Number.isFinite(pos.coords.accuracy) ? Math.min(ACCURACY_MAX, Math.round(pos.coords.accuracy)) : null;
        setLocation({ lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6, accuracyM: acc });
        setLocOwn(true);
        moveInLoc.current = focusIsLostOr(locRef.current);
        doneLooking(LOCATION_ADDED);
      },
      (err) => {
        if (no === lookNo.current) doneLooking(err.code === 1 ? LOCATION_OFF : LOCATION_FAILED);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 }
    );
  }

  /** The look is over: its line, and the Save that waited for it no longer says so. */
  function doneLooking(line: string | null) {
    setLocLine(line);
    setError((cur) => (cur === STILL_LOCATING ? null : cur));
  }

  /** "Stop looking": an answer that still comes is ignored. */
  function stopLooking() {
    lookNo.current++;
    doneLooking(null);
  }

  function removeLocation() {
    moveInLoc.current = true;
    setLocation(null);
    setLocOwn(true);
    setLocLine(null);
  }

  function setRating(k: RatingKey, v: number | null) {
    setRatings((cur) => ({ ...cur, [k]: v }));
    // A star answers what sort of place it is: the name no longer changes the kind under it.
    if (v !== null) setTouched((t) => ({ ...t, kind: true }));
  }

  /** Sends each new photo not sent yet, in order, each to its own place; answers how many didn't send. */
  async function send(visit: string, base: number): Promise<number> {
    const pending = photos.items.filter((it): it is NewPick => it.kind === "new" && (it.status === "ready" || it.status === "unsent") && it.photo !== null);
    const used = new Set(photos.items.filter((it): it is NewPick => it.kind === "new" && it.ord !== null).map((it) => it.ord as number));
    let next = base;
    let unsent = 0;
    for (const it of pending) {
      let ord = it.ord;
      if (ord === null) {
        while (used.has(next)) next++;
        ord = next;
        used.add(ord);
        next++;
      }
      photos.patch(it.key, { status: "uploading", ord });
      let res: Awaited<ReturnType<UploadPhoto>>;
      try {
        res = await upload(visit, ord, it.photo as NonNullable<NewPick["photo"]>);
      } catch {
        res = { ok: false, error: UNREACHABLE };
      }
      if (res.ok) photos.patch(it.key, { status: "uploaded", error: null });
      else {
        unsent++;
        photos.patch(it.key, { status: "unsent", error: res.error });
      }
    }
    return unsent;
  }

  /** The Save button's click: the one way a check-in is saved. */
  async function save() {
    if (locked) return;
    if (!stripInvisible(placeName).trim()) {
      setError(NAME_NEEDED);
      nameRef.current?.focus();
      return;
    }
    if (photos.items.some((it) => it.kind === "new" && it.status === "encoding")) {
      setError("A photo is still being prepared. Save again in a moment.");
      return;
    }
    if (looking) {
      setError(STILL_LOCATING);
      return;
    }
    // Save can be pressed with the cursor still in the name or a tag still in its line: both count.
    const now = factsNow();
    const allTags = addTags(now.tags, tagTyped);
    if (!allTags.ok) {
      setTagError(allTags.error);
      setError(allTags.error);
      tagRef.current?.focus();
      return;
    }
    // The tag still in its line is the user's: a save sent again keeps it, whatever the place is known for.
    const nowTouched = allTags.value.length !== now.tags.length ? { ...touched, tags: true } : touched;
    setTouched(nowTouched);
    const saveRatings = ratingsFor(now.kind, ratings);
    setKind(now.kind);
    setAddress(now.address);
    setLocation(now.location);
    setTags(allTags.value);
    setTagTyped("");
    setError(null);
    setPhase("saving");
    // A draft sent before this form was opened keeps its key only while it is the same visit: another place, or another
    // day there, is never written over that one.
    if (sent?.earlier && !isSameVisit(sent, placeName, visitedLocal)) {
      clientId.current = null;
      setSent(null);
    }
    clientId.current ??= newClientId();
    const key = clientId.current;
    if (keepDraft) writeDraft({ ...typed, touched: nowTouched, kind: now.kind, address: now.address, tags: allTags.value, tagTyped: "", visitedLocal, location: now.location, sentName: placeName, sentLocal: visitedLocal, clientId: key });
    const input: SaveVisitInput = { placeName, address: now.address, location: now.location, visitedLocal, kind: now.kind, ratings: saveRatings, tags: allTags.value, summary, clientId: key };
    // The stored photos removed in this form, by their full image's id: a retry sends the same ids, which the server
    // no longer holds, so it removes nothing more; a photo this page never drew is never named.
    const kept = new Set(photos.items.flatMap((it) => (it.kind === "stored" ? [it.fullId] : [])));
    const remove = draft.photos.filter((p) => !kept.has(p.full.id)).map((p) => p.full.id);
    let res: Awaited<ReturnType<VisitFormActions["saveVisit"]>>;
    try {
      res = mode === "edit" && visitId ? await actions.updateVisit(visitId, input, remove) : await actions.saveVisit(input);
    } catch {
      res = { ok: false, error: UNREACHABLE };
    }
    if (!res.ok) {
      // No answer, or a write that broke off: it may be saved all the same, so its key, time and location are kept.
      if (res.error === UNREACHABLE || res.error === SAVE_FAILED) {
        setSent({ name: placeName, local: visitedLocal, earlier: false });
        setWhenPicked(true);
      }
      setError(res.error);
      if (IN_MORE[res.error]) setMoreOpen(true);
      setPhase("edit");
      return;
    }
    if (keepDraft) clearDraftOf(key);
    const saved = res.value.id;
    setSavedId(saved);
    if (photos.items.some((it) => it.kind === "new" && (it.status === "ready" || it.status === "unsent"))) setPhase("sending");
    const unsent = await send(saved, res.value.photoCount);
    if (unsent > 0) {
      setPhase("unsent");
      onUnsent?.();
      return;
    }
    onDone(saved);
  }

  async function retry() {
    if (!savedId) return;
    setPhase("sending");
    const unsent = await send(savedId, 0);
    if (unsent > 0) {
      setPhase("unsent");
      onUnsent?.();
    } else onDone(savedId);
  }

  const unsentCount = photos.items.filter((it) => it.kind === "new" && it.status === "unsent").length;
  const sendingCount = photos.items.filter((it) => it.kind === "new" && (it.status === "uploading" || it.status === "uploaded")).length;
  const newPhotos = photos.items.filter((it) => it.kind === "new").length;
  const toSend = photos.items.filter((it) => it.kind === "new" && it.status !== "failed").length;

  return (
    <form className="pl-form" onSubmit={(e) => e.preventDefault()} noValidate data-form={mode}>
      {notice && <p className="t-meta pl-note">{notice}</p>}
      {kept && !locked && !(isGone(kept) && changed) && (
        <div className="pl-kept">
          <p className="t-meta pl-note" role="status">
            {otherPlace !== null && `${otherLineOf(otherPlace)} `}
            {kept.is === "aside" ? asideLineOf(kept.was.placeName, newPhotos) : kept.is === "cleared" ? clearedLineOf(newPhotos) : kept.is === "sent" ? DRAFT_SENT : kept.is === "again" ? DRAFT_AGAIN : DRAFT_BACK}
            {!isGone(kept) && !whenPicked && ` ${TIME_IS_NOW}`}
          </p>
          <Button variant="quiet" onClick={() => (isGone(kept) ? putBack(kept.was, kept.is === "aside") : clearTyped())}>
            {isGone(kept) ? "Put it back" : again && otherPlace !== null ? `Start ${again.placeName} instead` : "Clear it"}
          </Button>
        </div>
      )}

      <PhotoPicker items={photos.items} onAdd={(files) => void photos.add(files)} onRemove={photos.remove} disabled={locked} note={photos.note} />

      <div className="pl-sec">
        <div className="pl-kinds" role="radiogroup" aria-label="What sort of place">
          {PLACE_KINDS.map((k) => (
            <label key={k} className="pl-kind">
              <input
                type="radio"
                className="sr-only"
                name={`${id}-kind`}
                value={k}
                checked={kind === k}
                disabled={locked}
                onChange={() => {
                  setKind(k);
                  setTouched((t) => ({ ...t, kind: true }));
                  // The kind's first rating changes: a star given to what was the first one is now under More.
                  if (hasOtherStars(k, ratings)) setMoreOpen(true);
                }}
              />
              {KIND_LABELS[k]}
            </label>
          ))}
        </div>
        <div className="pl-field">
          <label className="pl-label" htmlFor={`${id}-name`}>
            Place
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="pl-input"
            name="placeName"
            placeholder="Name of the place"
            value={placeName}
            onChange={(e) => {
              setPlaceName(e.target.value);
              setError((cur) => (cur === NAME_NEEDED ? null : cur));
            }}
            maxLength={NAME_MAX}
            required
            autoComplete="off"
            enterKeyHint="next"
            onBlur={nameDone}
            onKeyDown={enterMovesTo(`${id}-summary`)}
            list={knownPlaces.length > 0 ? `${id}-known` : undefined}
            disabled={locked}
            aria-invalid={nameMissing ? true : undefined}
            aria-describedby={nameMissing ? `${id}-name-error` : undefined}
          />
          {nameMissing && (
            <p id={`${id}-name-error`} className="t-error" role="alert">
              {NAME_NEEDED}
            </p>
          )}
          {knownPlaces.length > 0 && (
            <datalist id={`${id}-known`}>
              {knownPlaces.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          )}
        </div>
      </div>

      <div className="pl-sec">
        <StarInput key={lead} lead name={lead} label={RATING_LABELS[lead]} value={ratings[lead]} onChange={(v) => setRating(lead, v)} disabled={locked} />
        {hiddenStars && <p className="t-meta pl-note">Stars you gave as another kind of place aren&apos;t saved.</p>}
      </div>

      <div className="pl-field">
        <label className="pl-label" htmlFor={`${id}-summary`}>
          Comment
        </label>
        <textarea id={`${id}-summary`} className="pl-input" name="summary" placeholder="A line about it" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={SUMMARY_MAX} rows={2} disabled={locked} aria-describedby={counted ? `${id}-count` : undefined} />
        {counted && (
          <p id={`${id}-count`} className="pl-count">
            {summary.length}/{SUMMARY_MAX}
          </p>
        )}
      </div>

      <div className="pl-sec" role="group" aria-labelledby={`${id}-tags`}>
        <p id={`${id}-tags`} className="pl-label">
          Tags
        </p>
        <TagInput
          tags={tags}
          onChange={(next) => {
            setTags(next);
            setTouched((t) => ({ ...t, tags: true }));
          }}
          typed={tagTyped}
          onTyped={setTagTyped}
          error={tagError}
          onError={(line) => {
            setTagError(line);
            setError((cur) => (cur !== null && cur === tagError ? null : cur));
          }}
          known={knownTags}
          field={tagRef}
          disabled={locked}
        />
      </div>

      <div className="pl-loc" ref={locRef}>
        {location ? (
          <>
            <p className="pl-loc-line">
              <Icon name="pin" size={16} />
              <span>{locationLineOf(location)}</span>
            </p>
            <Button variant="quiet" onClick={removeLocation} disabled={locked}>
              Remove location
            </Button>
          </>
        ) : looking ? (
          <Button variant="secondary" onClick={stopLooking} disabled={locked}>
            Stop looking
          </Button>
        ) : (
          <Button variant="secondary" icon="pin" onClick={locate} disabled={locked}>
            Pin where I am
          </Button>
        )}
        <p className="t-meta pl-note pl-loc-said" role="status">
          {locLine ?? (location && !locOwn ? LOCATION_EARLIER : null)}
        </p>
      </div>

      <details className="pl-more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
        <summary>
          <Icon name="chev" />
          <span>
            More
            <span className="pl-more-sub">{!moreOpen && address.trim() ? "Address filled in, time, other ratings" : "Address, time, other ratings"}</span>
          </span>
        </summary>
        <div className="pl-more-in">
          <div className="pl-field">
            <label className="pl-label" htmlFor={`${id}-address`}>
              Address
            </label>
            <input
              id={`${id}-address`}
              className="pl-input"
              name="placeAddress"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setTouched((t) => ({ ...t, address: true }));
              }}
              maxLength={ADDRESS_MAX}
              autoComplete="off"
              enterKeyHint="next"
              onKeyDown={enterMovesTo(`${id}-at`)}
              disabled={locked}
            />
          </div>
          <div className="pl-field">
            <label className="pl-label" htmlFor={`${id}-at`}>
              When
            </label>
            <input
              id={`${id}-at`}
              className="pl-input"
              type="datetime-local"
              name="visitedLocal"
              value={visitedLocal}
              onChange={(e) => {
                setVisitedLocal(e.target.value);
                setWhenPicked(true);
              }}
              required
              disabled={locked}
            />
          </div>
          <div className="pl-rates">
            {KIND_RATINGS[kind]
              .filter((k) => k !== lead)
              .map((k) => (
                <StarInput key={k} name={k} label={RATING_LABELS[k]} value={ratings[k]} onChange={(v) => setRating(k, v)} disabled={locked} />
              ))}
          </div>
          {/* Said once there is more than one rating: the mean of one is that one. */}
          <p className="pl-overall" aria-live="polite">
            {givenRatings(shown).length > 1 && (
              <>
                Overall <Stars score={overall} />
              </>
            )}
          </p>
        </div>
      </details>

      {/* Over the tab bar, whatever is scrolled: Save, and every line that says how the save is going. */}
      <div className="pl-foot" ref={footRef}>
        {error && !nameMissing && error !== tagError && (
          <p className="t-error" role="alert">
            {error}
          </p>
        )}
        {phase === "sending" && (
          <p className="t-meta pl-note" role="status">
            Sending photos… {Math.min(sendingCount, toSend)} of {toSend}
          </p>
        )}
        {(phase === "saving" || phase === "sending") && toSend > 0 && <p className="t-meta pl-note">{STAY_FOR_PHOTOS}</p>}
        {phase === "unsent" && savedId ? (
          <div className="pl-acts" role="group" aria-label="Photos not sent">
            <p className="t-error" role="alert">
              {unsentLineOf(unsentCount)}
            </p>
            <Button variant="primary" size="lg" onClick={() => void retry()}>
              Send them again
            </Button>
            <Button variant="quiet" size="lg" onClick={() => onDone(savedId)}>
              Go on without them
            </Button>
          </div>
        ) : (
          <div className="pl-acts">
            <Button type="button" variant="primary" size="lg" onMouseDown={stay} onClick={() => void save()} disabled={locked}>
              {phase === "saving" ? "Saving…" : phase === "sending" ? "Sending photos…" : mode === "edit" ? "Save changes" : "Save check-in"}
            </Button>
            {!locked && (
              <Button
                variant="quiet"
                size="lg"
                href={cancelHref}
                replace
                onNavigate={(e) => {
                  // A draft shown in this place's stead was never asked for: Cancel leaves it.
                  if (keepDraft && !sent && otherPlace === null) dropDraft();
                  // The form stays up until the next page is ready: nothing it still hears may write the draft back.
                  left.current = true;
                  lookNo.current++;
                  if (!onCancel) return;
                  e.preventDefault();
                  onCancel();
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        )}
      </div>
    </form>
  );
}
