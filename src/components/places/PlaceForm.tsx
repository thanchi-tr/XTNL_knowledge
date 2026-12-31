"use client";

/**
 * Places › Check in, and a visit's Edit, in the order it is done at a table: up to four photos, its name (the one thing
 * required) with "Been before" under it, one row of stars (the kind's LEAD_RATING), a line about it, tags, what sort of
 * place (a restaurant, scenery or something else, which picks the four ratings), when (now by default) and an optional
 * location (only when "Pin where I am" is tapped: the browser asks, and nothing is read before the tap or after it).
 * The rest waits folded under More: an address and the other three ratings (each 1 to 5 stars or Not rated, the
 * overall the mean of those given). Save stays in reach over the tab bar (places.css .pl-foot).
 *
 * More opens by itself whenever it holds something of the user's that would else be out of sight (an Edit, a draft with
 * an address, a star of another rating, also after a change of kind) or what a save was refused for. The address a
 * known place fills in is only named on its line.
 *
 * A place visited before fills in its kind, its tags and its address once its name is typed, unless the user has set
 * them. A record, never a reward: Save keeps it and says nothing about points.
 *
 * Save waits for nothing. A location still being found is left out: the visit's page says it went without its pin and
 * offers to add it (saved-note.ts). A photo still being prepared is waited for by the form, never by a second tap; when
 * it can't be added after all, the form stays and says so, and the next Save goes without it.
 * It sends the fields first (actions.saveVisit, or updateVisit with the stored photos removed, named by their full
 * image's id so a retry after a lost answer removes nothing more), then each new photo in turn to its own place
 * (upload), so a lost photo never costs the visit. Each Save makes its own clientId and a retry sends that one again, so
 * a resend saves it once; the key a draft's photos are kept under is never sent, since two windows can show one draft.
 * When a photo doesn't send, the form says how many,
 * keeps the visit, and offers to send them again (each to the place it was given, so a retry replaces, never adds) or
 * to go on: they stay on the device, and the visit's page offers them. `onDone(id)` is the page's navigation
 * (PlaceFormRoute) or a fixture's line; `onUnsent` says the visit is saved though a photo isn't, so the page can refresh
 * what Back would show. While a save or a photo is on its way there is no Cancel (it would cancel nothing), and a line
 * asks the user to stay until the photos are sent. `onCancel` is the page's way out of the form; without it Cancel takes
 * the form's place in the history.
 *
 * `keepDraft` (the pages) keeps what is in the form on this device: in Check in the words (draft-store.ts) and the
 * photos (photo-store.ts), back after Back, a tab tap or a reload, with a line that says so and Start over; in Edit the
 * typed text (useKeptDraft), with Clear, and the photos of the visit still not sent. It goes as soon as the visit is
 * saved, and on Cancel, unless it was sent and never answered: that visit may be saved, and only its key can tell.
 * A form nobody has touched moves its time on when it comes back into view, and one whose time was never changed when
 * Back opens it again, so it still starts at now.
 *
 * `again` (a visit's "Check in here again") starts the form with its place filled in: the name, and all a known place
 * brings, with where it was last found, said to be from an earlier visit. All of it goes when the name becomes another
 * place's. It is the place's and not yet the user's, so no draft is kept until something is changed. A draft for
 * another place still on the device is shown first, with a line that names it and a tap to start this place instead,
 * which sets that draft and its photos aside (draft-store.ts) and never throws them away.
 *
 * Only the Save button saves (a type="button" with its own click): the form's submit is always cancelled, so the
 * keyboard's Enter, Next or Go in a one-line field never saves a half-filled check-in. Enter in Place moves to the
 * stars, and in Address to the ratings under it (their enterKeyHint is "next").
 *
 * `actions` are the server actions (page) or fakes (fixtures); `encode` and `upload` default to the browser's own
 * (photo-encode.ts, upload.ts) and a fixture passes fakes. The initial* props are a fixture's (a tile preparing or
 * refused, the unsent footer, the location refused); the pages never pass them. Nothing here imports a server module,
 * and nothing here touches a URL.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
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
  beenBeforeOf,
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
import { newClientId } from "./client-id";
import { LOCATING, whereNow } from "./locate";
import { encodePhoto } from "./photo-encode";
import { forgetPhotos, keepPhotos, keepUnsent, readPhotos, readUnsent, stillUnsent } from "./photo-store";
import { noteSaved } from "./saved-note";
import { uploadPhoto } from "./upload";
import { isFormOf, useKeptDraft } from "@/components/home/useKeptDraft";
import type { EncodePhoto, EncodedPhoto, SaveVisitInput, UploadPhoto, VisitFormActions } from "./types";

export const LOCATION_ADDED = "Location added.";
export const LOCATION_EARLIER = "From an earlier visit.";
export const STAY_FOR_PHOTOS = "Stay here until the photos are sent.";
export const DRAFT_BACK = "Your words are back.";
export const DRAFT_AGAIN = "It's back.";
/** Said with a draft that came back without a time of its own. */
export const TIME_IS_NOW = "The time is set to now.";
export const DRAFT_SENT = "Your last save may not have gone through. What you sent is back. Save it again to be sure.";
/** An Edit's typed text, from before. */
export const TEXT_BACK = "Kept from before";
/** The comment's count is drawn from here on: before it, nobody is near the end. */
export const COUNT_FROM = 240;
/** Save waited for a photo that then couldn't be added. */
export const PHOTO_LEFT_OUT = "A photo couldn't be added. Save again to go without it.";
/** What a save can be refused for that has a field of its own to go to (Address is under More). */
const FIELD_OF: Readonly<Record<string, "at" | "address">> = { [WHEN_NEEDED]: "at", [WHEN_LATER]: "at", [WHEN_EARLY]: "at", [ADDRESS_TOO_LONG]: "address" };
const UNREACHABLE = "Couldn't reach the server. Try again.";

/** '2 photos didn't send.' */
export function unsentLineOf(n: number): string {
  return `The visit is saved. ${n} ${n === 1 ? "photo" : "photos"} didn't send.`;
}

/** What came back: words, photos, or both. */
export function backLineOf(words: boolean, photos: number): string {
  if (photos === 0) return DRAFT_BACK;
  const pics = photos === 1 ? "photo" : "photos";
  return words ? `Your ${pics} and words are back.` : `Your ${pics} ${photos === 1 ? "is" : "are"} back.`;
}

/** Before a draft's own line, when it isn't for the place just tapped. */
export function otherLineOf(name: string): string {
  return name.trim() ? `This is your check-in for ${name.trim()}.` : "This is another check-in.";
}

/** The line once that draft is set aside for the place that was tapped. */
export function asideLineOf(name: string): string {
  return `Your check-in for ${name.trim() || "another place"} is kept for later.`;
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
  /** On its page: keep what is typed and picked on this device until it is saved. */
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
  const wrongField = error === null ? undefined : FIELD_OF[error];
  const lead = LEAD_RATING[kind];
  const failedKeys = photos.items.flatMap((it) => (it.kind === "new" && it.status === "failed" ? [it.key] : []));
  /** Save was pressed while a photo was still being prepared, and goes by itself once it is: the photos refused by then. */
  const [queued, setQueued] = useState<readonly string[] | null>(null);
  const encoding = photos.items.some((it) => it.kind === "new" && it.status === "encoding");
  const before = mode === "new" ? beenBeforeOf(knownPlaces, placeName) : [];
  const counted = summary.length >= COUNT_FROM;

  // ── Kept on this device (keepDraft): a check-in's draft, an Edit's typed text ──
  const keeps = keepDraft && mode === "new";
  const keepsText = keepDraft && mode === "edit" && visitId !== undefined;
  const [loaded, setLoaded] = useState(false);
  /** The time was picked (or sent), not the form's own now. */
  const [whenPicked, setWhenPicked] = useState(false);
  /** The save whose answer never came; `earlier`: sent before this form was opened. */
  const [sent, setSent] = useState<{ name: string; local: string | null; earlier: boolean } | null>(null);
  /** The line over the form: a draft came back, or it was just cleared or set aside (and can be put back), or put back. */
  const [kept, setKept] = useState<{ is: "typed" | "sent" | "again"; words: boolean; photos: number } | { is: "cleared" | "aside"; was: FormDraft; pics: readonly PickedPhoto[] } | null>(null);
  /** Photos a draft has on the device that are still being read. */
  const [waiting, setWaiting] = useState(0);
  /** The key this form's photos are kept under now. */
  const picsKey = useRef<string | null>(null);
  const encoded = photos.items.flatMap((it) => (it.kind === "new" && it.photo !== null ? [it.photo] : []));
  const encodedKeys = photos.items.flatMap((it) => (it.kind === "new" && it.photo !== null ? [it.key] : [])).join(" ");
  const [visitText] = useState(() => ({ placeName: draft.placeName, address: draft.address, summary: draft.summary, tagTyped: "", tags: draft.tags.join("\n") }));
  const [isVisitText] = useState(() => isFormOf(visitText));
  const text = useKeptDraft(`place:${visitId ?? ""}`, visitText, isVisitText, keepsText);
  /** The place of the draft that came back in `again`'s stead; null when it is this place's, or there is none. */
  const [otherPlace, setOtherPlace] = useState<string | null>(null);
  const typed = useMemo<Omit<FormDraft, "clientId" | "photos">>(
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
    if (hasOtherStars(d.kind ?? draft.kind, d.ratings) || (d.touched.address && d.address !== "")) setMoreOpen(true);
  }

  // The form's own now is the server's time when the page was drawn, plus how long this browser has had that page.
  useEffect(() => {
    if (keeps) formNow(draft.visitedLocal);
  }, [keeps, draft.visitedLocal]);

  /** The text fields as they stand, a change not drawn yet included: adding a tag sets the tags and empties its line in one event. */
  const textNow = useRef(visitText);
  useEffect(() => {
    textNow.current = { placeName, address, summary, tagTyped, tags: tags.join("\n") };
  }, [placeName, address, summary, tagTyped, tags]);

  /** An Edit's text, as it stands with `next` typed. */
  function keepText(next: Partial<typeof visitText>) {
    if (!keepsText) return;
    textNow.current = { ...textNow.current, ...next };
    text.set(textNow.current);
  }

  function showText(t: typeof visitText) {
    setPlaceName(t.placeName);
    setAddress(t.address);
    setSummary(t.summary);
    setTagTyped(t.tagTyped);
    setTags(t.tags === "" ? [] : t.tags.split("\n"));
    setTagError(null);
    setError(null);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (text.kept) showText(text.value);
    // Once, as the text comes back; from then on the fields say what it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text.kept]);

  // An Edit shows the photos of this visit that never got through, to send with it.
  useEffect(() => {
    if (!keepsText || visitId === undefined) return;
    let here = true;
    void readUnsent(visitId).then((left) => {
      const back = stillUnsent(left, draft.photos);
      if (here && back.length > 0) photos.bring(back.map((p) => p.photo), "unsent");
    });
    return () => {
      here = false;
    };
    // Once, as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keepsText, visitId]);

  // Storage exists only after mount (the server has none, and the first client render must match it).
  const restored = useRef(false);
  /** Cancelled: on the way out. */
  const left = useRef(false);
  useEffect(() => {
    if (!keeps || restored.current) return;
    restored.current = true;
    // One set aside waits for a check-in with no draft of its own; a place started again takes only its own.
    const d = readDraft() ?? takeAside(again?.placeName);
    if (d) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      fill(d);
      // Changed to another place since it was sent: these words were never sent.
      const is = d.sentName === null || placeKeyOf(d.sentName) !== placeKeyOf(d.placeName) ? "typed" : "sent";
      setOtherPlace(otherThan(d));
      if (d.photos === 0 || d.clientId === null) setKept({ is, words: true, photos: 0 });
      else {
        const key = d.clientId;
        setWaiting(d.photos);
        void readPhotos(key).then((back) => {
          if (left.current) return;
          if (back.length > 0) {
            picsKey.current = key;
            photos.bring(back);
          }
          setWaiting(0);
          // The photos may not have been kept (no room, a private window): then only the words are back.
          if (back.length > 0 || hasWords(d)) setKept({ is, words: hasWords(d), photos: back.length });
        });
      }
    }
    if (!d || d.visitedLocal === null) setVisitedLocal(formNow(draft.visitedLocal));
    setLoaded(true);
    // `fill` is made again on every render and only sets state; this runs once (`restored`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keeps, draft.visitedLocal, again]);

  useEffect(() => {
    if (!loaded || phase !== "edit" || left.current) return;
    const n = encoded.length + waiting;
    if (n > 0) clientId.current ??= newClientId();
    if (changed || n > 0) writeDraft({ ...typed, clientId: clientId.current, photos: n });
    else dropDraft();
  }, [loaded, phase, typed, changed, encoded.length, waiting]);

  useEffect(() => {
    if (!loaded || phase !== "edit" || left.current || waiting > 0) return;
    if (encoded.length > 0 && clientId.current !== null) {
      picsKey.current = clientId.current;
      void keepPhotos(clientId.current, encoded);
    } else if (picsKey.current !== null) {
      void forgetPhotos(picsKey.current);
      picsKey.current = null;
    }
    // `encodedKeys` says which photos they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, phase, encodedKeys, waiting]);

  const untouched = keeps && !locked && !changed && !whenPicked && (location === null || !locOwn) && !looking && photos.items.length === 0;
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

  /** Start over, or start `again`'s place in the draft's stead: the form as it opened, and what was in it can be put back. */
  function clearTyped() {
    const was: FormDraft = { ...typed, clientId: clientId.current, photos: encoded.length };
    const aside = otherPlace !== null && setAside(was);
    setKept({ is: aside ? "aside" : "cleared", was, pics: photos.items });
    setOtherPlace(null);
    // Set aside, its photos stay on the device under its key; started over, the effect above forgets them.
    if (aside) picsKey.current = null;
    photos.swap([]);
    fill({ placeName: again?.placeName ?? "", address: again?.address ?? "", kind: again?.kind ?? null, touched: UNTOUCHED, ratings: { ...NO_RATINGS }, tags: again?.tags ?? [], tagTyped: "", summary: "", visitedLocal: null, location: again?.location ?? null, sentName: null, sentLocal: null, clientId: null, photos: 0 });
    setLocOwn(again === null);
    setVisitedLocal(formNow(draft.visitedLocal));
    lookNo.current++; // a location still being found is not added after the clear
    pinCut.current = false;
    setQueued(null); // a Save still waiting for a photo was for what is gone now
    setLocLine(null);
    setError(null);
  }

  function putBack(was: FormDraft, pics: readonly PickedPhoto[], aside: boolean) {
    if (aside) takeAside(was.placeName);
    fill(was);
    photos.swap(pics);
    setOtherPlace(otherThan(was));
    setKept({ is: was.sentName === null ? "again" : "sent", words: true, photos: 0 });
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
    else if (phase === "edit" && wrongField) document.getElementById(`${id}-${wrongField}`)?.focus();
    else footRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }, [phase, nameMissing, wrongField, id]);

  const lookNo = useRef(0);
  /** Save cut off a search for the pin: a second Save, after one that failed, still says it went without. */
  const pinCut = useRef(false);

  /**
   * The name as typed: a place visited before brings its kind, tags and address, and another name takes them back. The
   * location `again` filled in is its place's alone, so another name takes that too.
   */
  function factsNow(name: string = placeName): { kind: PlaceKind; tags: string[]; address: string; location: PlaceLocation | null } {
    if (mode !== "new" || placeFacts === null) return { kind, tags, address, location };
    const key = placeKeyOf(name);
    const started = again !== null && key === again.key;
    const known = started ? again : name.trim() ? placeFacts.find((p) => p.key === key) : undefined;
    return {
      location: locOwn ? location : started ? again.location : null,
      kind: touched.kind ? kind : (known?.kind ?? draft.kind),
      tags: touched.tags ? tags : (known?.tags ?? []),
      address: touched.address ? address : (known?.address ?? ""),
    };
  }

  function nameDone(name: string = placeName) {
    if (mode !== "new" || locked) return;
    const now = factsNow(name);
    setKind(now.kind);
    setTags(now.tags);
    setAddress(now.address);
    setLocation(now.location);
  }

  /** "Been before": the name tapped, with all its place brings; the stars are next, as they are after Next. */
  function pickName(name: string) {
    // The focus first: it leaves the name, whose blur still answers for the few letters typed.
    document.getElementById(`${id}-stars`)?.focus();
    setPlaceName(name);
    nameDone(name);
  }

  /** "Pin where I am": asked only on this tap (locate.ts). */
  function locate() {
    const no = ++lookNo.current;
    pinCut.current = false;
    setLocLine(LOCATING);
    whereNow((at, said) => {
      if (no !== lookNo.current) return;
      setLocLine(said ?? LOCATION_ADDED);
      if (!at) return;
      setLocation(at);
      setLocOwn(true);
      moveInLoc.current = focusIsLostOr(locRef.current);
    });
  }

  /** "Stop looking": an answer that still comes is ignored. */
  function stopLooking() {
    lookNo.current++;
    setLocLine(null);
  }

  /** The photo that couldn't be added has been dealt with. */
  function forgetLeftOut() {
    setError((cur) => (cur === PHOTO_LEFT_OUT ? null : cur));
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

  /**
   * Sends each new photo not sent yet, in order, each to its own place; answers how many didn't send. Until the server
   * has a photo it is kept on the device with its place, so a closed tab costs nothing: the visit's page offers it.
   */
  async function send(visit: string, base: number): Promise<number> {
    const pending = photos.items.filter((it): it is NewPick => it.kind === "new" && (it.status === "ready" || it.status === "unsent") && it.photo !== null);
    const used = new Set(photos.items.filter((it): it is NewPick => it.kind === "new" && it.ord !== null).map((it) => it.ord as number));
    let next = base;
    const plan = pending.map((it) => {
      let ord = it.ord;
      if (ord === null) {
        while (used.has(next)) next++;
        ord = next;
        used.add(ord);
        next++;
      }
      return { key: it.key, ord, photo: it.photo as EncodedPhoto };
    });
    let left = plan;
    const keepLeft = () => {
      if (keepDraft) void keepUnsent(visit, left.map(({ ord, photo }) => ({ ord, photo })));
    };
    keepLeft();
    for (const p of plan) {
      photos.patch(p.key, { status: "uploading", ord: p.ord });
      let res: Awaited<ReturnType<UploadPhoto>>;
      try {
        res = await upload(visit, p.ord, p.photo);
      } catch {
        res = { ok: false, error: UNREACHABLE };
      }
      if (res.ok) {
        photos.patch(p.key, { status: "uploaded", error: null });
        left = left.filter((x) => x !== p);
        keepLeft();
      } else photos.patch(p.key, { status: "unsent", error: res.error });
    }
    return left.length;
  }

  // The photo is ready: the Save that was pressed goes on. One refused since then was never left out by the user.
  useEffect(() => {
    if (queued === null || encoding) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQueued(null);
    if (failedKeys.some((k) => !queued.includes(k))) {
      setError(PHOTO_LEFT_OUT);
      return;
    }
    void save();
    // `save` is this render's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, encoding]);

  /** Which of the user's places this one is, when it is a new one; null when it isn't, or the places aren't known. */
  function newPlaceOf(): number | null {
    if (placeFacts === null || placeFacts.length >= 200) return null;
    const key = placeKeyOf(placeName);
    return placeFacts.some((p) => p.key === key) ? null : placeFacts.length + 1;
  }

  /** The Save button's click: the one way a check-in is saved. */
  async function save() {
    if (locked) return;
    if (!stripInvisible(placeName).trim()) {
      setError(NAME_NEEDED);
      nameRef.current?.focus();
      return;
    }
    if (encoding) {
      setError(null);
      // The first tap says which had failed by then: a second one must not count a later failure as known.
      setQueued((q) => q ?? failedKeys);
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
    // A location still being found is not waited for: the visit goes without it, and its page offers to add it.
    if (looking) {
      stopLooking();
      pinCut.current = true;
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
    // The key its photos are kept under is not a save's: another window may have shown the same draft, and saved it.
    if (sent === null) clientId.current = null;
    // A draft sent before this form was opened keeps its key only while it is the same visit: another place, or another
    // day there, is never written over that one.
    if (sent?.earlier && !isSameVisit(sent, placeName, visitedLocal)) {
      clientId.current = null;
      setSent(null);
    }
    clientId.current ??= newClientId();
    const key = clientId.current;
    if (keeps && encoded.length > 0 && picsKey.current !== key) {
      void keepPhotos(key, encoded);
      if (picsKey.current !== null) void forgetPhotos(picsKey.current);
      picsKey.current = key;
    }
    if (keeps) writeDraft({ ...typed, touched: nowTouched, kind: now.kind, address: now.address, tags: allTags.value, tagTyped: "", visitedLocal, location: now.location, sentName: placeName, sentLocal: visitedLocal, clientId: key, photos: encoded.length });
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
      if (FIELD_OF[res.error] === "address") setMoreOpen(true);
      setPhase("edit");
      return;
    }
    if (keeps) clearDraftOf(key);
    if (keepsText) text.clear();
    const saved = res.value.id;
    setSavedId(saved);
    const noPin = pinCut.current && now.location === null;
    if (mode === "new") noteSaved(saved, { place: newPlaceOf(), noPin });
    else if (noPin) noteSaved(saved, { place: null, noPin });
    if (photos.items.some((it) => it.kind === "new" && (it.status === "ready" || it.status === "unsent"))) setPhase("sending");
    const sending = send(saved, res.value.photoCount);
    // From here on they are the visit's (keepUnsent, in send), no longer the draft's.
    if (keeps && picsKey.current !== null) void forgetPhotos(picsKey.current);
    picsKey.current = null;
    const unsent = await sending;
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
  const toSend = photos.items.filter((it) => it.kind === "new" && it.status !== "failed").length;

  return (
    <form className="pl-form" onSubmit={(e) => e.preventDefault()} noValidate data-form={mode}>
      {notice && <p className="t-meta pl-note">{notice}</p>}
      {text.kept && !locked && (
        <div className="pl-kept">
          <p className="t-meta pl-note" role="status">
            {TEXT_BACK}
          </p>
          <Button
            variant="quiet"
            onClick={() => {
              text.clear();
              showText(visitText);
            }}
          >
            Clear
          </Button>
        </div>
      )}
      {kept && !locked && !(isGone(kept) && (changed || photos.items.length > 0)) && (
        <div className="pl-kept">
          <p className="t-meta pl-note" role="status">
            {otherPlace !== null && `${otherLineOf(otherPlace)} `}
            {isGone(kept) ? (kept.is === "aside" ? asideLineOf(kept.was.placeName) : "Cleared.") : kept.is === "sent" ? DRAFT_SENT : kept.is === "again" ? DRAFT_AGAIN : backLineOf(kept.words, kept.photos)}
            {!isGone(kept) && !whenPicked && ` ${TIME_IS_NOW}`}
          </p>
          <Button variant="quiet" onClick={() => (isGone(kept) ? putBack(kept.was, kept.pics, kept.is === "aside") : clearTyped())}>
            {isGone(kept) ? "Put it back" : again && otherPlace !== null ? `Start ${again.placeName} instead` : "Start over"}
          </Button>
        </div>
      )}

      <PhotoPicker
        items={photos.items}
        onAdd={(files) => {
          forgetLeftOut();
          void photos.add(files);
        }}
        onRemove={(key) => {
          forgetLeftOut();
          photos.remove(key);
        }}
        disabled={locked}
        note={photos.note}
      />

      <div className="pl-sec">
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
              keepText({ placeName: e.target.value });
              setError((cur) => (cur === NAME_NEEDED ? null : cur));
            }}
            maxLength={NAME_MAX}
            required
            autoComplete="off"
            enterKeyHint="next"
            onBlur={() => nameDone()}
            onKeyDown={enterMovesTo(`${id}-stars`)}
            disabled={locked}
            aria-invalid={nameMissing ? true : undefined}
            aria-describedby={nameMissing ? `${id}-name-error` : undefined}
          />
          {nameMissing && (
            <p id={`${id}-name-error`} className="t-error" role="alert">
              {NAME_NEEDED}
            </p>
          )}
          {before.length > 0 && !locked && (
            <div className="pl-before" role="group" aria-labelledby={`${id}-before`}>
              <p id={`${id}-before`} className="t-meta pl-note">
                Been before
              </p>
              <div className="pl-chips">
                {before.map((n) => (
                  // The cursor stays in the name until the tap counts: leaving it could move the chip from under the finger.
                  <button key={n} type="button" className="pl-chip" onMouseDown={stay} onClick={() => pickName(n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="pl-sec">
        {/* No key: another kind changes its name and label, and the focus just given to it stays. */}
        <StarInput lead name={lead} label={RATING_LABELS[lead]} value={ratings[lead]} onChange={(v) => setRating(lead, v)} disabled={locked} focusId={`${id}-stars`} />
        {hiddenStars && <p className="t-meta pl-note">Stars you gave as another kind of place aren&apos;t saved.</p>}
      </div>

      <div className="pl-field">
        <label className="pl-label" htmlFor={`${id}-summary`}>
          Comment
        </label>
        <textarea id={`${id}-summary`} className="pl-input" name="summary" placeholder="A line about it" value={summary} onChange={(e) => {
            setSummary(e.target.value);
            keepText({ summary: e.target.value });
          }} maxLength={SUMMARY_MAX} rows={2} disabled={locked} aria-describedby={counted ? `${id}-count` : undefined} />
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
            keepText({ tags: next.join("\n") });
            setTouched((t) => ({ ...t, tags: true }));
          }}
          typed={tagTyped}
          onTyped={(t) => {
            setTagTyped(t);
            keepText({ tagTyped: t });
          }}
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
            <span className="pl-more-sub">{!moreOpen && address.trim() ? "Address filled in, other ratings" : "Address, other ratings"}</span>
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
                keepText({ address: e.target.value });
                setTouched((t) => ({ ...t, address: true }));
              }}
              maxLength={ADDRESS_MAX}
              autoComplete="off"
              enterKeyHint="next"
              onKeyDown={enterMovesTo(`${id}-rest`)}
              disabled={locked}
            />
          </div>
          <div className="pl-rates">
            {KIND_RATINGS[kind]
              .filter((k) => k !== lead)
              .map((k, i) => (
                <StarInput key={k} focusId={i === 0 ? `${id}-rest` : undefined} name={k} label={RATING_LABELS[k]} value={ratings[k]} onChange={(v) => setRating(k, v)} disabled={locked} />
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
              Send later
            </Button>
          </div>
        ) : (
          <div className="pl-acts">
            <Button type="button" variant="primary" size="lg" onMouseDown={stay} onClick={() => void save()} disabled={locked}>
              {phase === "saving" || queued !== null ? "Saving…" : phase === "sending" ? "Sending photos…" : mode === "edit" ? "Save changes" : "Save check-in"}
            </Button>
            {!locked && (
              <Button
                variant="quiet"
                size="lg"
                href={cancelHref}
                replace
                onNavigate={(e) => {
                  // A draft shown in this place's stead was never asked for: Cancel leaves it.
                  if (keeps && !sent && otherPlace === null) {
                    dropDraft();
                    if (picsKey.current !== null) void forgetPhotos(picsKey.current);
                  }
                  if (keepsText) text.clear();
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
