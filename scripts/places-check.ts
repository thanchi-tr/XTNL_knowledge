/**
 * Places, the location check-in (the user's request of 2026-11-01: a photo, star ratings for service, food, premises
 * and parking, and a short summary, in a section of its own): the pure rules (src/lib/places.ts), the server
 * (src/lib/places-server.ts) and the photo route's handlers on a stubbed Prisma client, the actions
 * (src/app/actions/places.ts), the components (src/components/places), the migration and the guards around them:
 *
 *   §1  the input: cleanVisitInput's edges (the name, the address, the summary, the ratings, the location, when and its
 *       life day, the clientId), text always well formed, and no error line repeats a value;
 *   §2  the place key: case, spacing and accents folded (and the quotes and dashes a phone types), never empty;
 *   §3  the overall: the mean of the given ratings to one decimal, over every one of the 1296 rating sets against an
 *       integer formula; a place's average; the words;
 *   §4  the list: grouping (a place visited more than once is one entry with its count and average), the order, the
 *       search, the suggestions, the day words;
 *   §5  photos: the bytes checked from themselves (JPEG and WebP, the pixels, the caps after the strip), every metadata
 *       segment dropped (EXIF with its GPS, XMP, ICC, comments, anything after the end), the scans kept byte for byte,
 *       a WebP with metadata refused; the edit's photo plan; the resize maths;
 *   §6  the server and the route on a stubbed client: fail-soft reads (a missing table reads not ready; any other
 *       failure not ready and failed), the reads never select a photo's bytes for a list, clientId replay (and a changed
 *       retry updating its one row, the unique race), writes that answer { ok: false } and never throw, the delete's
 *       cascade (the visit first), an Edit's photos named by id (a retried or stale Edit removes nothing more), an
 *       upload racing a delete on a store with row locks (no orphan photo either way; the stub's calls are lazy, as
 *       Prisma's are, and a transaction is a list or a function), the photo's checks before any read, the 'places'
 *       tag cleared by every write, the upload's same-site,
 *       type and size gates, the image's headers, log lines with no value; the actions copy their input;
 *   §7  guards: the economy guard both ways (no economy file imports Places; Places reaches no economy file), no ledger
 *       or other table touched, no Gemini reachable (not even a type), only Places' own files import Places, the 'life'
 *       reset leaves visits alone, the cache tag;
 *   §8  the migration (additive only, BEGIN/COMMIT, the header, named CHECKs that match places.ts, its name, newest)
 *       and the schema;
 *   §9  the UI: the star groups (accessible radio groups of six, 44 px), 16 px inputs, the 12 px floor, tokens only, no
 *       motion, "Pin where I am" only on its tap, no EXIF passthrough (only the canvas's blobs are sent), the two file
 *       inputs, the list, the form, a visit, the fixtures and their audit, the shell's Places section, Tailwind;
 *       and what follows a write, run on a stand-in browser: a refresh waits for the server, and leaving a form or a
 *       deleted visit never leaves it in the history;
 *   §10 the chain (life:check runs this right after work-orders-check; places:check runs it alone).
 *
 * No database: importing places-server.ts only builds the idle Prisma client, and every call the server makes here goes
 * to a stub, which is checked to be in place before the first one. Run it with a dead DATABASE_URL.
 *
 *   npx tsx scripts/places-check.ts      (npm run places:check; life:check runs it after work-orders-check)
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "tailwindcss";
import { Prisma } from "@prisma/client";
import { dateColumn, dayKeyOf } from "../src/lib/life-day";
import {
  ACCURACY_MAX,
  ADDRESS_MAX,
  ADDRESS_TOO_LONG,
  FULL_EDGE,
  FULL_MAX_BYTES,
  KEY_MAX,
  LOCATION_BAD,
  NAME_MAX,
  NAME_NEEDED,
  NAME_TOO_LONG,
  NOT_RATED,
  NO_RATINGS,
  PHOTOS_MAX,
  PHOTO_KINDS,
  PHOTO_METADATA,
  PHOTO_MIMES,
  PHOTO_NOT_IMAGE,
  PHOTO_SLOT_BAD,
  PHOTO_TOO_BIG,
  PHOTO_TOO_WIDE,
  PLACES_EMPTY,
  PLACES_LOAD_FAILED,
  PLACES_NOT_READY,
  RATING_BAD,
  RATING_KEYS,
  RATING_MAX,
  TAG_MAX,
  TAG_TOO_LONG,
  TAGS_FULL,
  TAGS_MAX,
  KIND_RATINGS,
  LEAD_RATING,
  NO_FILTER,
  PLACE_KINDS,
  addTags,
  cleanTags,
  filterOf,
  kindOf,
  placeFactsOf,
  placeStartOf,
  whereOf,
  tagsOf,
  type PlacesFilter,
  SAVE_FAILED,
  SUMMARY_MAX,
  SUMMARY_TOO_LONG,
  THUMB_EDGE,
  THUMB_MAX_BYTES,
  THUMB_TOO_BIG,
  THUMB_TOO_WIDE,
  UPLOAD_MAX_BYTES,
  VISIT_GONE,
  WHEN_EARLY,
  WHEN_LATER,
  WHEN_NEEDED,
  averageOf,
  againHref,
  blankDraft,
  cleanPhotoIds,
  cleanRatings,
  cleanSummary,
  cleanVisitInput,
  dayWordsOf,
  draftOfVisit,
  filterVisits,
  firstLineOf,
  fitWithin,
  foldText,
  imageInfoOf,
  instantOfWallInput,
  instantsOfWallInput,
  beenBeforeOf,
  knownPlacesOf,
  locationLineOf,
  mapLinksOf,
  newestWith,
  overallOf,
  photoOf,
  photoOrdOf,
  photoPlanOf,
  placeKeyOf,
  placesListOf,
  scoreText,
  searchListOf,
  starsLabelOf,
  stripInvisible,
  stripJpegMetadata,
  visitsInAllLineOf,
  wallInputOf,
  whenLineOf,
  type PlacesResult,
  type Ratings,
  type VisitPhoto,
  type VisitView,
} from "../src/lib/places";
import {
  PHOTO_CACHE,
  deleteVisitCore,
  handlePhotoGet,
  handlePhotoUpload,
  isMissingPlacesTable,
  loadPhotoCore,
  loadPlacesView,
  loadVisitDetail,
  placesErrorTag,
  saveVisitCore,
  setFavouriteCore,
  savePhotoCore,
  updateVisitCore,
} from "../src/lib/places-server";
import { prisma } from "../src/lib/prisma";
import { ALL_TAGS } from "../src/lib/cache";
import { SECTIONS, sectionById } from "../src/components/shell/nav";
import { DETAIL_FIXTURES, FIXTURE_VISITS, LIST_FIXTURES, LUMEN_LATEST, PLACES_FIXTURE_NOW, PLACES_FIXTURE_STATES, PLACES_FIXTURE_TODAY, UNSENT_PICKS, fixturePhotos } from "../src/components/places/fixtures";
import { StarInput } from "../src/components/places/StarInput";
import { COUNT_FROM, DRAFT_AGAIN, DRAFT_BACK, LOCATION_EARLIER, PHOTO_LEFT_OUT, PlaceForm, STAY_FOR_PHOTOS, TEXT_BACK, TIME_IS_NOW, asideLineOf, backLineOf, formNow, hasOtherStars, otherLineOf } from "../src/components/places/PlaceForm";
import { LOCATING, LOCATION_OFF } from "../src/components/places/locate";
import { PLACE_ASIDE_KEY, PLACE_DRAFT_KEEP_MS, PLACE_DRAFT_KEY, clearDraftOf, draftFrom, isSameVisit, readDraft, setAside, takeAside, writeDraft, type FormDraft } from "../src/components/places/draft-store";
import { SERVER_LOOK_MS, afterWrite } from "../src/components/places/after-write";
import { NO_MATCH, PlacesList } from "../src/components/places/PlacesList";
import { DELETE_CONFIRM, VisitDetail } from "../src/components/places/VisitDetail";
import { PlacesFixtures } from "../src/app/dev/style/places/PlacesFixtures";
import { overflowLineOf } from "../src/components/places/PhotoPicker";
import { elementOf, elementWhere, mountHooks, onDevice } from "./_hooks";
import { PHOTOS_KEEP_MS, forgetPhotos, keepPhotos, keepUnsent, readPhotos, readUnsent, stillUnsent } from "../src/components/places/photo-store";
import { dropNote, nth, savedLineOf, savedNote } from "../src/components/places/saved-note";
import { VisitAfter } from "../src/components/places/VisitAfter";
import type { DeleteVisit, EncodedPhoto, SetFavourite, VisitFormActions } from "../src/components/places/types";

const ROOT = resolve(__dirname, "..");
/** A file as text, line endings as LF (a Windows checkout may hold CRLF). */
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const rel = (abs: string) => relative(ROOT, abs).replace(/\\/g, "/");

let failed = 0;
let passed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  if (!ok) console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const eq = (name: string, got: unknown, want: unknown) => check(name, same(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
/** Code without comments (block, and line comments that aren't inside a URL or a string's start). */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
/** One top-level function's text, to the next top-level declaration. */
function fnBody(src: string, name: string): string {
  const m = new RegExp(`\\n(?:export )?(?:async )?function ${name}\\b`).exec(src);
  if (!m) return "";
  const next = src.slice(m.index + 1).search(/\n(?:export |function |async function |const |interface |type )/);
  return next < 0 ? src.slice(m.index) : src.slice(m.index, m.index + 1 + next);
}

/** Sunday 1 November 2026, 12:30 in Sydney. */
const NOW = new Date("2026-11-01T01:30:00.000Z");
const CID = "8b9e3f0c-2d7a-4c1e-9f5b-1a2b3c4d5e6f";
const base = (o: Record<string, unknown> = {}) => ({ placeName: "Café Lumen", visitedLocal: "2026-11-01T12:00", clientId: CID, ...o });
const err = (r: { ok: boolean; error?: string }) => (r.ok ? null : r.error ?? null);

// ── §1 The input ──────────────────────────────────────────────────────────
console.log("— the input");
{
  const ok = cleanVisitInput(base({ address: "  12  Harbour Lane ", ratings: { service: 5, food: 4, premises: 0, parking: null }, summary: "Good.\r\nGo early." }), NOW);
  check(
    "a whole check-in: the name kept as typed, its key folded, the address tidied, the ratings (0 and null are Not rated), the summary's CRLF as LF",
    ok.ok && ok.value.placeName === "Café Lumen" && ok.value.placeKey === "cafe lumen" && ok.value.address === "12 Harbour Lane" && same(ok.value.ratings, { ...NO_RATINGS, service: 5, food: 4 }) && ok.value.summary === "Good.\nGo early.",
    JSON.stringify(ok)
  );
  check("…its instant is the life zone's wall clock (12:00 in Sydney is 01:00 UTC in November), its life day that day", ok.ok && ok.value.visitedAt.toISOString() === "2026-11-01T01:00:00.000Z" && ok.value.day === "2026-11-01");
  const at1 = cleanVisitInput(base({ visitedLocal: "2026-11-01T01:30" }), NOW);
  const at4 = cleanVisitInput(base({ visitedLocal: "2026-11-01T04:00" }), NOW);
  eq("the life day turns at 04:00 (life-day.ts): 01:30 is the day before, 04:00 the day itself", [at1.ok && at1.value.day, at4.ok && at4.value.day], ["2026-10-31", "2026-11-01"]);

  const A = "a";
  eq(
    "the name: required (empty or blank), 1..80 (80 kept, 81 refused, never cut), a string",
    [err(cleanVisitInput(base({ placeName: "" }), NOW)), err(cleanVisitInput(base({ placeName: "  \t " }), NOW)), err(cleanVisitInput(base({ placeName: A.repeat(NAME_MAX) }), NOW)), err(cleanVisitInput(base({ placeName: A.repeat(NAME_MAX + 1) }), NOW)), err(cleanVisitInput(base({ placeName: 42 }), NOW)), err(cleanVisitInput(base({ placeName: undefined }), NOW))],
    [NAME_NEEDED, NAME_NEEDED, null, NAME_TOO_LONG, SAVE_FAILED, NAME_NEEDED]
  );
  const ctl = cleanVisitInput(base({ placeName: " The\u0007  Old\nMill\u0000 " }), NOW);
  check("…control characters and runs of space are one space, trimmed", ctl.ok && ctl.value.placeName === "The Old Mill", JSON.stringify(ctl));
  const lone = cleanVisitInput(base({ placeName: "Cafe \uD83D", summary: "ok \uDC00 then 😀" }), NOW);
  eq(
    "invisible format characters are removed (the soft hyphen, the zero-width space, the direction marks, embeddings, isolates): a name of only those is no name",
    [err(cleanVisitInput(base({ placeName: "\u200B" }), NOW)), err(cleanVisitInput(base({ placeName: "\u200E \u200F" }), NOW)), err(cleanVisitInput(base({ placeName: "\u00AD\u2060\u2066\u202A" }), NOW))],
    [NAME_NEEDED, NAME_NEEDED, NAME_NEEDED]
  );
  const pasted = cleanVisitInput(base({ placeName: "\u200ECafe\u200B Lumen\u200F", summary: "Go\u00AD early\u2069" }), NOW);
  const zwj = cleanVisitInput(base({ placeName: "Chef \u{1F469}\u200D\u{1F373} Bar" }), NOW);
  check(
    "…from a pasted name and summary; the zero-width joiner stays (an emoji sequence needs it)",
    pasted.ok && pasted.value.placeName === "Cafe Lumen" && pasted.value.summary === "Go early" && zwj.ok && zwj.value.placeName.includes("\u200D") && stripInvisible("a\u200Bb\u200Dc") === "ab\u200Dc",
    JSON.stringify([pasted, zwj])
  );
  check("…a lone surrogate is U+FFFD (the database refuses one); a pair is kept", lone.ok && lone.value.placeName === "Cafe �" && lone.value.summary === "ok � then 😀", JSON.stringify(lone));
  const nfc = cleanVisitInput(base({ placeName: "Café Lumen" }), NOW);
  check("…NFC: an accent typed as a mark is one letter, and keys like the composed one", nfc.ok && nfc.value.placeName === "Café Lumen" && nfc.value.placeKey === "cafe lumen");
  eq(
    "the address: optional (null, blank), 160 kept, 161 refused",
    [cleanVisitInput(base({ address: null }), NOW).ok, (() => {
      const r = cleanVisitInput(base({ address: "   " }), NOW);
      return r.ok ? r.value.address : "x";
    })(), err(cleanVisitInput(base({ address: A.repeat(ADDRESS_MAX) }), NOW)), err(cleanVisitInput(base({ address: A.repeat(ADDRESS_MAX + 1) }), NOW))],
    [true, null, null, ADDRESS_TOO_LONG]
  );
  eq(
    "the summary: optional, plain text, 280 kept and 281 refused, line breaks kept with at most one blank line, each line trimmed",
    [
      err(cleanVisitInput(base({ summary: A.repeat(SUMMARY_MAX) }), NOW)),
      err(cleanVisitInput(base({ summary: A.repeat(SUMMARY_MAX + 1) }), NOW)),
      cleanSummary("  one  \n\n\n\n  two\t\tthree  \r\n"),
      cleanSummary("   \n  \n"),
      cleanSummary(null),
      cleanSummary(7),
    ],
    [null, SUMMARY_TOO_LONG, { ok: true, value: "one\n\ntwo three" }, { ok: true, value: null }, { ok: true, value: null }, { ok: false, error: SAVE_FAILED }]
  );
  eq(
    "the ratings: each a whole 1..5, or Not rated (0, null, undefined, a missing key); anything else refused, never read as Not rated",
    [
      cleanRatings({ service: 1, food: 5 }),
      cleanRatings(undefined),
      ...[6, -1, 0.5, "3", true, Number.NaN, Infinity].map((v) => err(cleanRatings({ service: v }))),
      err(cleanRatings([1, 2])),
      err(cleanRatings("5")),
    ],
    [
      { ok: true, value: { ...NO_RATINGS, service: 1, food: 5 } },
      { ok: true, value: NO_RATINGS },
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
      RATING_BAD,
    ]
  );
  const loc = cleanVisitInput(base({ location: { lat: -33.86881234, lng: 151.20929876, accuracyM: 12.6 } }), NOW);
  check("the location: kept to 6 decimals (about 0.1 m), its accuracy in whole metres", loc.ok && same(loc.value.location, { lat: -33.868812, lng: 151.209299, accuracyM: 13 }), JSON.stringify(loc.ok && loc.value.location));
  eq(
    "…optional (null, or no accuracy), and refused outside lat ±90, lng ±180, accuracy 0..100000, or not numbers",
    [
      cleanVisitInput(base({ location: null }), NOW).ok,
      (() => {
        const r = cleanVisitInput(base({ location: { lat: 0, lng: 0 } }), NOW);
        return r.ok ? r.value.location : null;
      })(),
      ...[{ lat: 90.1, lng: 0 }, { lat: 0, lng: -180.5 }, { lat: Number.NaN, lng: 0 }, { lat: "1", lng: 2 }, { lat: 1, lng: 2, accuracyM: -1 }, { lat: 1, lng: 2, accuracyM: ACCURACY_MAX + 1 }, [1, 2], "here"].map((l) => err(cleanVisitInput(base({ location: l }), NOW))),
      err(cleanVisitInput(base({ location: { lat: 90, lng: -180, accuracyM: ACCURACY_MAX } }), NOW)),
    ],
    [true, { lat: 0, lng: 0, accuracyM: null }, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, LOCATION_BAD, null]
  );
  eq(
    "when: a datetime-local value (seconds allowed); not one, a day that doesn't exist, 24:00 or a non-string is refused",
    ["2026-11-01T12:00:59", "2026-11-01 12:00", "2026-02-30T10:00", "2026-11-01T24:00", "2026-13-01T10:00", "", "soon", 1730000000000].map((v) => err(cleanVisitInput(base({ visitedLocal: v }), NOW))),
    [null, WHEN_NEEDED, WHEN_NEEDED, WHEN_NEEDED, WHEN_NEEDED, WHEN_NEEDED, WHEN_NEEDED, WHEN_NEEDED]
  );
  eq(
    "…no later than now plus 10 minutes (a phone's clock a little ahead), from the year 2000 on the life zone's own clock (its first hours in Sydney are 1999 in UTC, and kept)",
    ["2026-11-01T12:39", "2026-11-01T12:41", "2027-01-01T00:00", "2000-01-01T12:00", "2000-01-01T00:00", "2000-01-01T10:59", "1999-12-31T23:59", "1999-12-31T10:00"].map((v) => err(cleanVisitInput(base({ visitedLocal: v }), NOW))),
    [null, WHEN_LATER, WHEN_LATER, null, null, null, WHEN_EARLY, WHEN_EARLY]
  );
  {
    // The fall-back night (Sydney, Sunday 5 April 2026): 02:00–02:59 happens twice, AEDT (15:00Z–15:59Z) then AEST.
    const at = (iso: string) => new Date(iso);
    const when = (local: string, now: Date) => {
      const r = cleanVisitInput(base({ visitedLocal: local }), now);
      return r.ok ? r.value.visitedAt.toISOString() : r.error;
    };
    eq(
      "a wall time a fall-back repeats names both its instants; one that exists once, one; a skipped one (spring forward) still one; a non-value none",
      [instantsOfWallInput("2026-04-05T02:30").map((d) => d.toISOString()), instantsOfWallInput("2026-04-05T03:30").length, instantsOfWallInput("2026-10-04T02:30").length, instantsOfWallInput("soon").length],
      [["2026-04-04T15:30:00.000Z", "2026-04-04T16:30:00.000Z"], 1, 1, 0]
    );
    eq("…the default 'now' in the first pass is kept, never refused as later than now (the later instant that isn't in the future)", when("2026-04-05T02:30", at("2026-04-04T15:30:00Z")), "2026-04-04T15:30:00.000Z");
    eq("…and once the second pass has come, the second pass (today's choice, so stored rows and edits are unchanged)", when("2026-04-05T02:30", at("2026-04-04T16:45:00Z")), "2026-04-04T16:30:00.000Z");
    const trips = ["2026-04-04T15:00:00Z", "2026-04-04T15:30:00Z", "2026-04-04T15:59:00Z", "2026-04-04T16:00:00Z", "2026-04-04T16:30:00Z"].map((iso) => {
      const t = at(iso);
      return when(wallInputOf(t), t) === t.toISOString();
    });
    check("…instant to wall to save, through the repeated hour: the default time saves as the instant it was read at", trips.every(Boolean), JSON.stringify(trips));
  }
  check("instantOfWallInput and wallInputOf agree both ways on the life zone's clock (a DST day included)", ["2026-10-04T01:59", "2026-10-04T03:00", "2026-04-05T02:30", "2026-11-01T23:59", "2027-01-01T00:00"].every((v) => wallInputOf(instantOfWallInput(v)!) === v));
  eq(
    "the clientId: 8..64 letters, digits, - and _ (a UUID); anything else refused as a failed save (no value said)",
    [CID, "abcdefgh", "a".repeat(64), "a".repeat(65), "short", "has space here", "", undefined].map((c) => err(cleanVisitInput(base({ clientId: c }), NOW))),
    [null, null, null, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED]
  );
  eq("nothing to check is a failed save", [null, undefined, "x", [base()], 5].map((r) => err(cleanVisitInput(r, NOW))), [SAVE_FAILED, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED]);
  const SENT = "Sentinelvalue";
  const lines = [
    cleanVisitInput(base({ placeName: `${SENT}${"x".repeat(90)}` }), NOW),
    cleanVisitInput(base({ address: `${SENT}${"x".repeat(170)}` }), NOW),
    cleanVisitInput(base({ summary: `${SENT}${"x".repeat(300)}` }), NOW),
    cleanVisitInput(base({ ratings: { food: SENT } }), NOW),
    cleanVisitInput(base({ location: { lat: SENT, lng: 1 } }), NOW),
    cleanVisitInput(base({ visitedLocal: SENT }), NOW),
    cleanVisitInput(base({ clientId: SENT + " !" }), NOW),
  ].map(err);
  check("no error line repeats what was typed", lines.every((l) => l !== null && !l.includes(SENT)), lines.join(" | "));
}

// ── §2 The place key ──────────────────────────────────────────────────────
console.log("— the place key");
{
  const one = ["Café Lumen", "cafe lumen", "CAFE  Lumen", " café\tlumen ", "Café LUMEN", "ＣＡＦＥ Lumen"];
  eq("case, spacing, accents (and full-width letters, NFKD) fold to one key", [...new Set(one.map(placeKeyOf))], ["cafe lumen"]);
  eq("the quotes and dashes a phone keyboard types fold to plain ones", [placeKeyOf("Joe’s Diner"), placeKeyOf("Joe's Diner"), placeKeyOf("North–South Bar"), placeKeyOf("“The” Pub")], ["joe's diner", "joe's diner", "north-south bar", '"the" pub']);
  check("different places keep different keys", new Set(["Café Lumen", "Café Lumière", "Lumen Café", "Cafe Lumen 2"].map(placeKeyOf)).size === 4);
  check(`a key is at most KEY_MAX (${KEY_MAX}) and never ends on half a pair; a ligature's fold can be longer than the name`, placeKeyOf("ﬁ".repeat(NAME_MAX)) === "fi".repeat(NAME_MAX) && placeKeyOf(`${"a".repeat(KEY_MAX - 1)}😀`).length === KEY_MAX - 1);
  check("a name that folds to nothing still has a key (never empty: the CHECK)", placeKeyOf("́").length > 0 && placeKeyOf("́̂").length > 0);
  eq("foldText is the same fold (the search box uses it)", foldText("  CAFÉ\n Lumen "), "cafe lumen");
  const pairs: [string, string][] = [
    ["Phở Đức", "Pho Duc"],
    ["Bánh mì Đà Nẵng", "Banh mi Da Nang"],
    ["Øresund", "Oresund"],
    ["Łódź", "Lodz"],
    ["Straße", "Strasse"],
    ["Æble", "Aeble"],
    ["İstanbul Kebap", "istanbul kebap"],
    ["Þingvellir", "Thingvellir"],
    ["\u200ECafe Lumen", "Cafe Lumen"],
    ["Caf\u200Be", "cafe"],
    ["Cafe\u2066 Lumen\u2069", "cafe lumen"],
  ];
  const split = pairs.filter(([a, b]) => placeKeyOf(a) !== placeKeyOf(b));
  check(
    "letters with no decomposition fold too (Đ đ ð ø ł æ œ ß ı þ, and the dot İ gains), and every format character is dropped: each pair is one key",
    split.length === 0,
    split.map(([a, b]) => `${placeKeyOf(a)} / ${placeKeyOf(b)}`).join(", ")
  );
  const pho: VisitView = { ...FIXTURE_VISITS[1], id: "pho", placeName: "Phở Đức", placeKey: placeKeyOf("Phở Đức"), address: null, summary: null };
  check("…so the search finds them typed plainly ('duc' finds Phở Đức)", foldText("Phở Đức").includes("duc") && filterVisits([pho], "duc").length === 1 && filterVisits([pho], "pho duc").length === 1);
  check("…and a key still fits KEY_MAX when the folds lengthen it (ß, a ligature)", placeKeyOf("ß".repeat(NAME_MAX)).length === KEY_MAX && placeKeyOf("ﬃ".repeat(NAME_MAX)).length === KEY_MAX);
}

// ── §3 The overall ────────────────────────────────────────────────────────
console.log("— the overall");
{
  const r = (s: number | null, f: number | null, p: number | null, k: number | null): Ratings => ({ ...NO_RATINGS, service: s, food: f, premises: p, parking: k });
  eq(
    "the overall: the mean of the given ratings to one decimal, half up; none given is null",
    [overallOf(r(null, null, null, null)), overallOf(r(5, null, null, null)), overallOf(r(5, 4, 4, null)), overallOf(r(5, 4, null, null)), overallOf(r(4, 5, 5, 5)), overallOf(r(3, 4, 4, 4)), overallOf(r(1, 2, 2, 2)), overallOf(r(2, 2, 3, null)), overallOf(r(5, 5, 4, null)), overallOf(r(1, 1, 1, 1))],
    [null, 5, 4.3, 4.5, 4.8, 3.8, 1.8, 2.3, 4.7, 1]
  );
  // Every rating set (Not rated or 1..5, four times: 1296) against an integer formula: round half up of 10·sum/n.
  const V = [null, 1, 2, 3, 4, 5];
  let bad = 0;
  let sets = 0;
  for (const s of V) for (const f of V) for (const p of V) for (const k of V) {
    sets++;
    const given = [s, f, p, k].filter((x): x is number => x !== null);
    const want = given.length === 0 ? null : Math.floor((given.reduce((a, b) => a + b, 0) * 20 + given.length) / (2 * given.length)) / 10;
    if (overallOf(r(s, f, p, k)) !== want) bad++;
  }
  check(`the overall matches an integer formula on every one of the ${sets} rating sets`, sets === 1296 && bad === 0, String(bad));
  const v = (ratings: Ratings) => ({ ratings });
  eq(
    "a place's average: the mean of its rated visits' overalls (unrounded) to one decimal; unrated visits left out; none rated is null",
    [averageOf([v(r(5, 4, 4, null)), v(r(4, 4, 4, null))]), averageOf([v(r(5, 4, 4, null)), v(NO_RATINGS)]), averageOf([v(NO_RATINGS)]), averageOf([]), averageOf([v(r(4, 5, null, null)), v(r(4, null, null, null))])],
    [4.2, 4.3, null, null, 4.3]
  );
  eq("the figure is always one decimal", [scoreText(5), scoreText(4.25), scoreText(3)], ["5.0", "4.3", "3.0"]);
  eq("the stars' names: an overall, one rating with its word, and none", [starsLabelOf(4.3), starsLabelOf(4, true), starsLabelOf(1, true), starsLabelOf(null)], ["4.3 out of 5", "4 out of 5 stars, Very good", "1 out of 5 stars, Poor", NOT_RATED]);
  eq("the rating the form asks first is one of the kind's own, for every kind", PLACE_KINDS.map((k) => [k, LEAD_RATING[k], KIND_RATINGS[k].includes(LEAD_RATING[k])]), [["restaurant", "food", true], ["scenery", "view", true], ["other", "premises", true]]);
  eq("…and one tap on it is a whole overall", PLACE_KINDS.map((k) => overallOf({ ...NO_RATINGS, [LEAD_RATING[k]]: 4 })), [4, 4, 4]);
}

// ── §4 The list ───────────────────────────────────────────────────────────
console.log("— the list");
{
  const entries = placesListOf(FIXTURE_VISITS);
  eq(
    "the fixtures group: Café Lumen (typed three ways) is one entry of 3 visits; the rest are their own visit; newest first",
    entries.map((e) => (e.kind === "place" ? ["place", e.placeName, e.count, e.visits.map((x) => x.id)] : ["visit", e.visit.id])),
    [["place", "Café Lumen", 3, ["fx-lumen-3", "fx-lumen-2", "fx-lumen-1"]], ["visit", "fx-lookout"], ["visit", "fx-fish"], ["visit", "fx-pool"], ["visit", "fx-diner"]]
  );
  const lumen = entries[0];
  check("…named by its newest visit, with the average of its visits", lumen.kind === "place" && lumen.latest.id === "fx-lumen-3" && lumen.average === averageOf(lumen.visits) && lumen.average !== null);
  const shuffled = [...FIXTURE_VISITS].reverse();
  check("the order is the visits' own (newest first), whatever order they arrive in", same(placesListOf(shuffled), entries));
  const t = "2026-10-10T00:00:00.000Z";
  const mk = (id: string, name: string, at = t): VisitView => ({ ...FIXTURE_VISITS[1], id, placeName: name, placeKey: placeKeyOf(name), visitedAt: at });
  eq("two visits at one instant keep one order (by id)", placesListOf([mk("b", "X"), mk("c", "Y"), mk("a", "Z")]).map((e) => e.key), ["v:c", "v:b", "v:a"]);
  eq("keys are unique per entry", new Set(entries.map((e) => e.key)).size, entries.length);
  eq(
    "the search: folded, every word must match the name, address or summary; empty is everything; no match is nothing",
    [
      filterVisits(FIXTURE_VISITS, "lumen").map((x) => x.id),
      filterVisits(FIXTURE_VISITS, "  CAFÉ ").length,
      filterVisits(FIXTURE_VISITS, "chips").map((x) => x.id),
      filterVisits(FIXTURE_VISITS, "harbour").map((x) => x.id),
      filterVisits(FIXTURE_VISITS, "harbour chips").map((x) => x.id),
      filterVisits(FIXTURE_VISITS, "").length,
      filterVisits(FIXTURE_VISITS, "zzz").length,
    ],
    [["fx-lumen-3", "fx-lumen-2", "fx-lumen-1"], 3, ["fx-fish"], ["fx-lumen-3", "fx-fish"], ["fx-fish"], FIXTURE_VISITS.length, 0]
  );
  {
    // The list under a search: grouped first, then filtered, so a place's count, average and newest visit never move.
    const whole = placesListOf(FIXTURE_VISITS);
    const lumenAll = FIXTURE_VISITS.filter((v) => v.placeKey === "cafe lumen");
    const lumenOf = (q: string) => searchListOf(FIXTURE_VISITS, q).find((e) => e.kind === "place" && e.placeKey === "cafe lumen");
    const the = lumenOf("the");
    check(
      "the search keeps a place's whole group: 'the' (two of Café Lumen's summaries) still draws one entry of 3 visits, their average over all three, its newest fx-lumen-3",
      !!the && the.kind === "place" && the.count === 3 && the.average === averageOf(lumenAll) && the.average === 3.8 && the.latest.id === "fx-lumen-3",
      JSON.stringify(the && the.kind === "place" ? [the.count, the.average, the.latest.id] : the)
    );
    const harbour = searchListOf(FIXTURE_VISITS, "harbour");
    check("…'harbour' (one Café Lumen visit's address) keeps Café Lumen a place of 3, never a single visit's card", harbour.some((e) => e.kind === "place" && e.placeKey === "cafe lumen" && e.count === 3) && !harbour.some((e) => e.kind === "visit" && e.visit.placeKey === "cafe lumen"));
    eq("…'zzz' is nothing; an empty query is the whole list", [searchListOf(FIXTURE_VISITS, "zzz").length, same(searchListOf(FIXTURE_VISITS, ""), whole)], [0, true]);
    const wholeOf = new Map(whole.map((e) => [e.key, e]));
    const moved = ["the", "harbour", "lumen", "chips", "first", "go early", "parking", "x"].flatMap((q) =>
      searchListOf(FIXTURE_VISITS, q)
        .filter((e) => e.kind === "place")
        .filter((e) => {
          const w = wholeOf.get(e.key);
          return !w || w.kind !== "place" || e.kind !== "place" || e.count !== w.count || e.average !== w.average || e.latest.id !== w.latest.id;
        })
        .map((e) => `${q}: ${e.key}`)
    );
    check("…for every query, each place's count, average and newest visit are the unfiltered list's", moved.length === 0, moved.join(", "));
  }
  eq("the suggestions: each place once, by its newest name, newest first", knownPlacesOf(FIXTURE_VISITS).slice(0, 3), ["Café Lumen", "Bald Rock Lookout", "Harbour Fish Bar"]);
  eq(
    "the day words: Today, Yesterday, a day this year, a day another year",
    [dayWordsOf("2026-11-01", "2026-11-01"), dayWordsOf("2026-10-31", "2026-11-01"), dayWordsOf("2026-10-29", "2026-11-01"), dayWordsOf("2025-12-14", "2026-11-01"), dayWordsOf("2026-12-31", "2027-01-01")],
    ["Today", "Yesterday", "Thu 29 Oct", "Sun 14 Dec 2025", "Yesterday"]
  );
  eq("a visit's own date and time, in the life zone", whenLineOf(LUMEN_LATEST.visitedAt), "Saturday 31 October 2026, 13:05");
  eq("a visit's page counts every visit to the place, this one too, and says so", [visitsInAllLineOf(3, 3.8), visitsInAllLineOf(2, null), visitsInAllLineOf(1, 5)], ["3 visits in all · average 3.8", "2 visits in all", "1 visit in all · average 5.0"]);
  eq("the summary's first line (the card's)", [firstLineOf("\n  First  \nsecond"), firstLineOf(null), firstLineOf("   ")], ["First", null, null]);
  const d = draftOfVisit(LUMEN_LATEST, [...fixturePhotos(LUMEN_LATEST.id, 4)].reverse());
  check("Edit starts from the visit: its fields, its time on the wall clock, its photos in order", d.placeName === LUMEN_LATEST.placeName && d.visitedLocal === "2026-10-31T13:05" && same(d.photos.map((p) => p.ord), [0, 1, 2, 3]) && same(d.ratings, LUMEN_LATEST.ratings));
  eq("a new check-in starts now (the life zone's clock), blank", blankDraft(NOW), { placeName: "", address: "", location: null, visitedLocal: "2026-11-01T12:30", kind: "restaurant", ratings: NO_RATINGS, tags: [], summary: "", photos: [] });
}

// ── §4b Kinds, tags and favourites ────────────────────────────────────────
console.log("— kinds, tags and favourites");
{
  const r = (o: Partial<Ratings>): Ratings => ({ ...NO_RATINGS, ...o });
  eq("the kinds and each one's four ratings: a view has its own, never food or parking", [PLACE_KINDS, KIND_RATINGS.restaurant, KIND_RATINGS.scenery, KIND_RATINGS.other], [["restaurant", "scenery", "other"], ["service", "food", "premises", "parking"], ["view", "calm", "access", "worth"], ["service", "food", "premises", "parking"]]);
  eq(
    "a visit saved before kinds is read from its ratings: food says a restaurant, a view's say scenery, neither says other; a saved kind always wins",
    [kindOf(null, r({ food: 3 })), kindOf(null, r({ view: 3 })), kindOf(null, r({ service: 3 })), kindOf(null, NO_RATINGS), kindOf("other", r({ food: 3 })), kindOf("pub", r({ food: 3 }))],
    ["restaurant", "scenery", "other", "other", "other", "restaurant"]
  );
  const saved = (o: Record<string, unknown>) => {
    const c = cleanVisitInput(base(o), NOW);
    return c.ok ? [c.value.kind, c.value.ratings, c.value.tags] : c.error;
  };
  eq("a save keeps only its kind's ratings, so an overall never mixes a view with a table", saved({ kind: "scenery", ratings: { food: 5, view: 4, calm: 2 } }), ["scenery", r({ view: 4, calm: 2 }), []]);
  eq("…a save that names no kind stays unsaid, its ratings read by what they are; a kind that isn't one is refused", [saved({ ratings: { view: 5 } }), saved({ ratings: { food: 5 } }), saved({ kind: "pub" })], [[null, r({ view: 5 }), []], [null, r({ food: 5 }), []], SAVE_FAILED]);
  eq(
    "tags: tidied, a leading # dropped, each once whatever its case or accents, in the order typed",
    [cleanTags(["  #Coffee ", "coffee", "CAFÉ", "cafe", "", "  dogs   welcome "]), cleanTags(undefined), cleanTags("coffee"), cleanTags(["x".repeat(TAG_MAX + 1)]), cleanTags([7])],
    [{ ok: true, value: ["Coffee", "CAFÉ", "dogs welcome"] }, { ok: true, value: [] }, { ok: false, error: SAVE_FAILED }, { ok: false, error: TAG_TOO_LONG }, { ok: false, error: SAVE_FAILED }]
  );
  const eight = Array.from({ length: TAGS_MAX }, (_, i) => `t${i}`);
  eq("…at most eight: a ninth is refused, never dropped in silence; one already there is not a ninth", [cleanTags([...eight, "t8"]), cleanTags([...eight, "T0"])], [{ ok: false, error: TAGS_FULL }, { ok: true, value: eight }]);
  eq("…a comma or a line break ends one", addTags(["coffee"], "quiet, sunrise\ncoffee,"), { ok: true, value: ["coffee", "quiet", "sunrise"] });
  eq("the user's tags, the most used first", tagsOf(FIXTURE_VISITS).slice(0, 3).map((t) => [t.tag, t.count]), [["by the water", 2], ["coffee", 2], ["cheap", 1]]);
  const ids = (f: Partial<PlacesFilter>) => placesListOf(FIXTURE_VISITS).filter(filterOf({ ...NO_FILTER, ...f })).map((e) => (e.kind === "visit" ? e.visit.id : e.latest.id));
  eq(
    "the filters: a kind, favourites, a tag on any visit to the place, and together",
    [ids({}).length, ids({ kind: "scenery" }), ids({ kind: "other" }), ids({ favourites: true }), ids({ tag: "coffee" }), ids({ tag: "by the water" }), ids({ kind: "restaurant", tag: "by the water" }), ids({ favourites: true, kind: "scenery" })],
    [5, ["fx-lookout"], ["fx-pool"], ["fx-lumen-3"], ["fx-lumen-3"], ["fx-lookout", "fx-fish"], ["fx-fish"], []]
  );
  eq("the search reads tags too", filterVisits(FIXTURE_VISITS, "dogs").map((v) => v.id), ["fx-lookout"]);
  const facts = placeFactsOf(FIXTURE_VISITS).find((p) => p.key === "cafe lumen");
  eq("what a known place brings to a new check-in: its kind, its newest visit's tags, its address", facts, { key: "cafe lumen", kind: "restaurant", tags: ["coffee", "window seats", "quiet before 10"], address: "12 Harbour Lane, Balmain NSW" });
  const lumens = FIXTURE_VISITS.filter((v) => v.placeKey === "cafe lumen");
  const newest = { ...lumens[0], id: "fx-new", visitedAt: "2099-01-01T00:00:00.000Z", kind: "other" as const, kindGuessed: true as const, tags: [], address: null };
  eq("…each from the newest visit that has it: a kind that was only guessed, and no tags, say nothing", [placeFactsOf([newest, ...lumens])[0], placeFactsOf([newest])[0]], [facts, { key: "cafe lumen", kind: null, tags: [], address: null }]);
  // Check in here again.
  const bare = { ...lumens[1], id: "fx-bare", placeName: "CAFE LUMEN", visitedAt: "2099-01-01T00:00:00.000Z", address: null, location: null };
  eq(
    "Check in here again starts from the place: its newest name, what it is known for, and its newest location, whichever of its visits was open",
    [placeStartOf([bare, ...FIXTURE_VISITS], "fx-lumen-1"), placeStartOf([bare, ...FIXTURE_VISITS], "fx-bare")?.location, placeStartOf(FIXTURE_VISITS, "fx-pool")],
    [{ ...facts, tags: ["coffee"], placeName: "CAFE LUMEN", location: LUMEN_LATEST.location }, LUMEN_LATEST.location, { key: "northside pool", kind: "other", tags: [], address: null, placeName: "Northside Pool", location: null }]
  );
  eq("…an id that isn't one of the visits starts nothing", [placeStartOf(FIXTURE_VISITS, "fx-gone"), placeStartOf([], "fx-pool")], [null, null]);
  eq("…its link carries the visit's id and nothing else", againHref("fx-pool"), "/places/new?again=fx-pool");
  eq(
    "where a visit was: its own location; else the newest another visit has, and whether that visit was before it or after; else nothing",
    [whereOf(LUMEN_LATEST, [bare]), whereOf(bare, lumens), whereOf(lumens[1], [lumens[0], lumens[2]]), whereOf(bare, [lumens[1]])],
    [{ location: LUMEN_LATEST.location, from: "this" }, { location: LUMEN_LATEST.location, from: "earlier" }, { location: LUMEN_LATEST.location, from: "later" }, null]
  );
  const at = { lat: -33.8588, lng: 151.1801, accuracyM: 12 };
  eq("on a map, by its location: a pin with the place's name (a bracket in it encoded, or it would end the label), and the same point on Google Maps", mapLinksOf("Joe's (Bar)", "2 King St", at), {
    geo: "geo:-33.8588,151.1801?q=-33.8588,151.1801(Joe's%20%28Bar%29)",
    web: "https://www.google.com/maps/search/?api=1&query=-33.8588%2C151.1801",
    find: false,
  });
  eq("…by its address: the name and the address, encoded", mapLinksOf("Fish & Chips #1", "2/5 King St, Balmain", null), {
    geo: "geo:0,0?q=Fish%20%26%20Chips%20%231%2C%202%2F5%20King%20St%2C%20Balmain",
    web: "https://www.google.com/maps/search/?api=1&query=Fish%20%26%20Chips%20%231%2C%202%2F5%20King%20St%2C%20Balmain",
    find: false,
  });
  eq("…by its name alone: every place has a map, said to be a search", mapLinksOf("Phở Hùng", null, null), { geo: "geo:0,0?q=Ph%E1%BB%9F%20H%C3%B9ng", web: "https://www.google.com/maps/search/?api=1&query=Ph%E1%BB%9F%20H%C3%B9ng", find: true });
  eq("a location in words: how near, never its numbers", [12, 0, 999, 1000, 2600, null].map((m) => locationLineOf({ ...at, accuracyM: m })), ["Pinned within 12 m", "Pinned within 0 m", "Pinned within 999 m", "Pinned within 1 km", "Pinned within 3 km", "Pinned"]);
}

// ── §5 Photos ─────────────────────────────────────────────────────────────
console.log("— photos");
const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const u8 = (...parts: (number[] | Uint8Array)[]) => {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const seg = (marker: number, payload: number[] | Uint8Array) => u8([0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff], payload);
const SCAN = [0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a];
interface JpegOpts {
  width: number;
  height: number;
  exif?: boolean;
  icc?: boolean;
  xmp?: boolean;
  comment?: boolean;
  adobe?: boolean;
  trailing?: boolean;
  between?: boolean;
  pad?: number;
  bigExif?: number;
}
/** A small, well-formed JPEG's structure (headers, tables, scans), with the metadata asked for. Not decodable pixels: only its structure is read. */
function jpeg(o: JpegOpts): Uint8Array {
  const parts: (number[] | Uint8Array)[] = [[0xff, 0xd8], seg(0xe0, [...enc("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])];
  if (o.exif) parts.push(seg(0xe1, [...enc("Exif"), 0, 0, ...enc("GPSLatitude -33.8688 SentinelGPS")]));
  if (o.bigExif) parts.push(seg(0xe1, u8(enc("Exif"), [0, 0], new Uint8Array(o.bigExif).fill(0x41))));
  if (o.icc) parts.push(seg(0xe2, [...enc("ICC_PROFILE"), 0, 1, 1, ...enc("SentinelICC")]));
  if (o.adobe) parts.push(seg(0xee, [...enc("Adobe"), 0, 100, 0, 0, 0, 0, 1]));
  parts.push(seg(0xdb, [0, ...new Array(64).fill(1)]));
  if (o.xmp) parts.push(seg(0xe1, [...enc("http://ns.adobe.com/xap/1.0/"), 0, ...enc("<x:xmpmeta>SentinelXMP</x:xmpmeta>")]));
  if (o.comment) parts.push(seg(0xfe, enc("SentinelCOM")));
  parts.push(seg(o.between ? 0xc2 : 0xc0, [8, (o.height >> 8) & 0xff, o.height & 0xff, (o.width >> 8) & 0xff, o.width & 0xff, 1, 1, 0x11, 0]));
  parts.push(seg(0xc4, [0, ...new Array(16).fill(0)]));
  parts.push(seg(0xda, [1, 1, 0, 0, 63, 0]), SCAN);
  if (o.pad) parts.push(new Uint8Array(o.pad).fill(0x11));
  if (o.between) parts.push(seg(0xe1, [...enc("Exif"), 0, 0, ...enc("SentinelMID")]), seg(0xc4, [0x10, ...new Array(16).fill(0)]), seg(0xda, [1, 1, 0, 1, 63, 0]), SCAN);
  parts.push([0xff, 0xd9]);
  if (o.trailing) parts.push(enc("SentinelTAIL after the end"));
  return u8(...parts);
}
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const chunk = (fourcc: string, payload: number[]) => [...enc(fourcc), ...le32(payload.length), ...payload, ...(payload.length % 2 ? [0] : [])];
const riff = (...chunks: number[][]) => {
  const body = [...enc("WEBP"), ...chunks.flat()];
  return u8(enc("RIFF"), le32(body.length), body);
};
const vp8 = (w: number, h: number) => chunk("VP8 ", [0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, w & 0xff, (w >> 8) & 0x3f, h & 0xff, (h >> 8) & 0x3f, 0, 0]);
const vp8l = (w: number, h: number) => {
  const bits = ((w - 1) | ((h - 1) << 14)) >>> 0;
  return chunk("VP8L", [0x2f, ...le32(bits), 0, 0, 0]);
};
const vp8x = (w: number, h: number, flags: number) => chunk("VP8X", [flags, 0, 0, 0, (w - 1) & 0xff, ((w - 1) >> 8) & 0xff, ((w - 1) >> 16) & 0xff, (h - 1) & 0xff, ((h - 1) >> 8) & 0xff, ((h - 1) >> 16) & 0xff]);
const hasText = (b: Uint8Array, s: string) => Buffer.from(b).includes(Buffer.from(s, "latin1"));
const indexOfSeq = (b: Uint8Array, seq: number[]) => Buffer.from(b).indexOf(Buffer.from(seq));
{
  const dirty = jpeg({ width: 1600, height: 1200, exif: true, icc: true, xmp: true, comment: true, adobe: true, trailing: true });
  const p = photoOf(dirty, "full");
  check("a JPEG is read from its own bytes: its type and its pixels from the frame header", p.ok && p.value.mime === "image/jpeg" && p.value.width === 1600 && p.value.height === 1200, JSON.stringify(p.ok ? { ...p.value, bytes: p.value.bytes.length } : p));
  const kept = p.ok ? p.value.bytes : new Uint8Array(0);
  check(
    "every metadata segment is dropped before it is stored: EXIF with its GPS, XMP, the ICC profile, the comment, anything after the end marker",
    kept.length > 0 && !hasText(kept, "Exif") && !hasText(kept, "SentinelGPS") && !hasText(kept, "SentinelXMP") && !hasText(kept, "SentinelICC") && !hasText(kept, "SentinelCOM") && !hasText(kept, "SentinelTAIL")
  );
  check(
    "…and what decoding needs is kept: JFIF, Adobe's colour transform, the tables and the frame, the scan byte for byte (stuffed bytes and restarts), the end marker",
    hasText(kept, "JFIF") && hasText(kept, "Adobe") && kept[0] === 0xff && kept[1] === 0xd8 && kept[kept.length - 2] === 0xff && kept[kept.length - 1] === 0xd9 && indexOfSeq(kept, SCAN) > 0 && imageInfoOf(kept)?.width === 1600
  );
  check("…its size is what is stored (sizeBytes is the kept length)", p.ok && p.value.sizeBytes === kept.length && kept.length < dirty.length);
  const clean = jpeg({ width: 800, height: 600 });
  const c = stripJpegMetadata(clean);
  check("a JPEG with no metadata is kept byte for byte", !!c && Buffer.from(c).equals(Buffer.from(clean)));
  const prog = stripJpegMetadata(jpeg({ width: 640, height: 480, between: true }));
  check("a progressive JPEG keeps every scan, and metadata between its scans is dropped too", !!prog && !hasText(prog, "SentinelMID") && Buffer.from(prog).indexOf(Buffer.from(SCAN)) !== Buffer.from(prog).lastIndexOf(Buffer.from(SCAN)));
  eq(
    "the edges: 1600 px each way is a photo, 1601 is refused; 480 is a thumbnail, 481 is refused",
    [err(photoOf(jpeg({ width: FULL_EDGE, height: FULL_EDGE }), "full")), err(photoOf(jpeg({ width: FULL_EDGE + 1, height: 900 }), "full")), err(photoOf(jpeg({ width: 900, height: FULL_EDGE + 1 }), "full")), err(photoOf(jpeg({ width: THUMB_EDGE, height: 360 }), "thumb")), err(photoOf(jpeg({ width: 360, height: THUMB_EDGE + 1 }), "thumb")), err(photoOf(jpeg({ width: 1200, height: 900 }), "thumb"))],
    [null, PHOTO_TOO_WIDE, PHOTO_TOO_WIDE, null, THUMB_TOO_WIDE, THUMB_TOO_WIDE]
  );
  const baseLen = jpeg({ width: 1600, height: 1200 }).length;
  const atCap = jpeg({ width: 1600, height: 1200, pad: FULL_MAX_BYTES - baseLen });
  const overCap = jpeg({ width: 1600, height: 1200, pad: FULL_MAX_BYTES - baseLen + 1 });
  const thumbBase = jpeg({ width: 480, height: 360 }).length;
  eq(
    `the caps: a photo of exactly ${FULL_MAX_BYTES} bytes is kept, one byte more refused; a thumbnail of ${THUMB_MAX_BYTES} kept, one more refused`,
    [atCap.length, err(photoOf(atCap, "full")), err(photoOf(overCap, "full")), err(photoOf(jpeg({ width: 480, height: 360, pad: THUMB_MAX_BYTES - thumbBase }), "thumb")), err(photoOf(jpeg({ width: 480, height: 360, pad: THUMB_MAX_BYTES - thumbBase + 1 }), "thumb"))],
    [FULL_MAX_BYTES, null, PHOTO_TOO_BIG, null, THUMB_TOO_BIG]
  );
  const heavy = jpeg({ width: 1600, height: 1200, pad: FULL_MAX_BYTES - baseLen - 10, bigExif: 60_000 });
  const h = photoOf(heavy, "full");
  check("…measured after the strip: a photo over the cap only by its metadata is kept, without it", heavy.length > FULL_MAX_BYTES && h.ok && h.value.sizeBytes <= FULL_MAX_BYTES && !hasText(h.value.bytes, "Exif"));
  const png = u8([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], new Uint8Array(40));
  const gif = u8(enc("GIF89a"), new Uint8Array(20));
  const svg = u8(enc('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'));
  const truncated = jpeg({ width: 100, height: 100 }).slice(0, 40);
  const noFrame = u8([0xff, 0xd8], seg(0xe0, enc("JFIF")), seg(0xda, [1]), [1, 2, 3, 0xff, 0xd9]);
  eq(
    "anything that isn't a whole JPEG or WebP is refused: PNG, GIF, SVG (a script), a cut-off JPEG, one with no frame, nothing, random bytes",
    [png, gif, svg, truncated, noFrame, new Uint8Array(0), u8(Array.from({ length: 300 }, (_, i) => (i * 73) % 251))].map((b) => err(photoOf(b, "full"))),
    [PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE, PHOTO_NOT_IMAGE]
  );
  eq(
    "a WebP is read from its own chunks (VP8, VP8L, VP8X), and one that carries EXIF or XMP is refused (the browser's re-encode writes none)",
    [
      (() => {
        const r = photoOf(riff(vp8(1600, 900)), "full");
        return r.ok ? [r.value.mime, r.value.width, r.value.height] : r.error;
      })(),
      (() => {
        const r = photoOf(riff(vp8l(480, 320)), "thumb");
        return r.ok ? [r.value.mime, r.value.width, r.value.height] : r.error;
      })(),
      (() => {
        const r = photoOf(riff(vp8x(1200, 800, 0), vp8(1200, 800)), "full");
        return r.ok ? [r.value.width, r.value.height] : r.error;
      })(),
      err(photoOf(riff(vp8x(1200, 800, 0x08), vp8(1200, 800), chunk("EXIF", enc("SentinelGPS"))), "full")),
      err(photoOf(riff(vp8x(1200, 800, 0x04), vp8(1200, 800)), "full")),
      err(photoOf(riff(vp8(1200, 800), chunk("XMP ", enc("x"))), "full")),
      err(photoOf(riff(vp8(1601, 800)), "full")),
      err(photoOf(riff(chunk("JUNK", [1, 2])), "full")),
    ],
    [["image/webp", 1600, 900], ["image/webp", 480, 320], [1200, 800], PHOTO_METADATA, PHOTO_METADATA, PHOTO_METADATA, PHOTO_TOO_WIDE, PHOTO_NOT_IMAGE]
  );
  eq("the stored types are JPEG and WebP only, in two sizes", [PHOTO_MIMES, PHOTO_KINDS], [["image/jpeg", "image/webp"], ["full", "thumb"]]);
  eq("a photo's place: a whole 0..3 (from a form field's text or a number), anything else none", ["0", "3", "4", "-1", "1.5", "", "01", " 2", 2, 3.5, null].map(photoOrdOf), [0, 3, null, null, null, null, null, null, 2, null, null]);
  eq(
    "an edit's photo plan: the places not kept are removed, the kept ones close up from 0 in their order, new ones go after them",
    [photoPlanOf([0, 1, 2, 3], [1, 3]), photoPlanOf([0, 1, 2], []), photoPlanOf([0, 1], [0, 1]), photoPlanOf([0, 2], [2, 2, 7, -1, "1" as never, 0]), photoPlanOf([], [0, 1])],
    [
      { remove: [0, 2], moves: [{ from: 1, to: 0 }, { from: 3, to: 1 }], count: 2 },
      { remove: [0, 1, 2], moves: [], count: 0 },
      { remove: [], moves: [], count: 2 },
      { remove: [], moves: [{ from: 2, to: 1 }], count: 2 },
      { remove: [], moves: [], count: 0 },
    ]
  );
  // Every plan over every stored set and kept subset: applied in order (removes, then moves), no move lands on a place still taken.
  let collisions = 0;
  for (let storedMask = 0; storedMask < 16; storedMask++) {
    const stored = [0, 1, 2, 3].filter((o) => storedMask & (1 << o));
    for (let keepMask = 0; keepMask < 16; keepMask++) {
      const keep = [0, 1, 2, 3].filter((o) => keepMask & (1 << o));
      const plan = photoPlanOf(stored, keep);
      const taken = new Set(stored.filter((o) => !plan.remove.includes(o)));
      for (const m of plan.moves) {
        if (taken.has(m.to)) collisions++;
        taken.delete(m.from);
        taken.add(m.to);
      }
      if (!same([...taken].sort(), Array.from({ length: plan.count }, (_, i) => i))) collisions++;
    }
  }
  check("…over all 256 stored and kept sets, no move lands on a place still taken, and the kept end up at 0..n−1", collisions === 0, String(collisions));
  eq(
    "cleanPhotoIds: an edit names the photos it removes by their full image's id (never a place): strings that can be an id, once each, at most 4; anything else dropped",
    [cleanPhotoIds(["ph_b", "ph_a", "ph_b", 3, null, "not an id!", "", "a/b"]), cleanPhotoIds(["a", "b", "c", "d", "e"]), cleanPhotoIds("ph_a"), cleanPhotoIds(null)],
    [["ph_b", "ph_a"], ["a", "b", "c", "d"], [], []]
  );
  eq(
    "the resize: inside the long edge, its shape kept, never enlarged",
    [fitWithin(4000, 3000, FULL_EDGE), fitWithin(3000, 4000, FULL_EDGE), fitWithin(800, 600, FULL_EDGE), fitWithin(4032, 3024, THUMB_EDGE), fitWithin(16000, 10, FULL_EDGE), fitWithin(0, 10, FULL_EDGE)],
    [{ width: 1600, height: 1200 }, { width: 1200, height: 1600 }, { width: 800, height: 600 }, { width: 480, height: 360 }, { width: 1600, height: 1 }, { width: 0, height: 0 }]
  );
  check(`one upload is a photo, its thumbnail and the framing (${UPLOAD_MAX_BYTES} bytes), well under a 4.5 MB function body`, UPLOAD_MAX_BYTES === FULL_MAX_BYTES + THUMB_MAX_BYTES + 65_536 && UPLOAD_MAX_BYTES < 4.5 * 1_000_000);
  eq("a visit holds four photos", PHOTOS_MAX, 4);
  eq("the overflow line", [overflowLineOf(0), overflowLineOf(1), overflowLineOf(3)], [null, "Up to 4 photos. 1 wasn't added.", "Up to 4 photos. 3 weren't added."]);
}

// ── §6 The server and the route, on a stubbed client ─────────────────────
const STUB_NAMES = [
  "locationCheckin.findMany",
  "locationCheckin.findFirst",
  "locationCheckin.findUnique",
  "locationCheckin.create",
  "locationCheckin.updateMany",
  "locationCheckin.deleteMany",
  "locationPhoto.findMany",
  "locationPhoto.findFirst",
  "locationPhoto.count",
  "locationPhoto.create",
  "locationPhoto.deleteMany",
  "locationPhoto.updateMany",
] as const;
/** The client's methods, and the one a transaction's client adds ($queryRaw: the row lock). */
type StubName = (typeof STUB_NAMES)[number] | "$queryRaw";
/** A transaction's row locks, released when it ends (commits or rolls back). */
interface TxCtx {
  held: (() => void)[];
}
type Handler = (a: unknown, ctx: TxCtx | null) => unknown;
const db = prisma as unknown as { locationCheckin: Record<string, unknown>; locationPhoto: Record<string, unknown>; $transaction: unknown };
const calls: string[] = [];
const argsOf: Partial<Record<StubName, unknown[]>> = {};
let answers: Partial<Record<StubName, Handler>> = {};
const stubs = new Map<string, unknown>();
const originals = new Map<string, unknown>();
function answer(next: Partial<Record<StubName, Handler>>) {
  calls.length = 0;
  for (const k of [...STUB_NAMES, "$queryRaw" as const]) delete argsOf[k];
  answers = next;
}
/**
 * One call as Prisma makes it: lazy (it runs when awaited, so a batch transaction runs its writes in order, one after
 * another), in the transaction that awaits it (a batch sets `ctx` before it awaits each one; an interactive
 * transaction's client makes its calls with its own).
 */
interface Op extends PromiseLike<unknown> {
  ctx: TxCtx | null;
}
function op(name: StubName, a: unknown, ctx: TxCtx | null = null): Op {
  calls.push(name);
  (argsOf[name] ??= []).push(a);
  let ran: Promise<unknown> | null = null;
  const o: Op = {
    ctx,
    then(onOk, onErr) {
      ran ??= (async () => {
        const h = answers[name];
        if (!h) throw new Error(`places-check: nothing stubbed for ${name}`);
        return h(a, o.ctx);
      })();
      return ran.then(onOk, onErr);
    },
  };
  return o;
}
/** Row locks (FOR SHARE, and the lock a DELETE or UPDATE takes), as one holder at a time: enough to order two writers. */
const rowLocks = new Map<string, Promise<void>>();
async function lockRow(id: string, ctx: TxCtx | null): Promise<void> {
  if (!ctx) throw new Error("places-check: a row lock outside a transaction");
  for (let held = rowLocks.get(id); held; held = rowLocks.get(id)) await held;
  let release!: () => void;
  rowLocks.set(id, new Promise<void>((r) => (release = r)));
  ctx.held.push(() => {
    rowLocks.delete(id);
    release();
  });
}
function install() {
  for (const name of STUB_NAMES) {
    const [model, method] = name.split(".") as ["locationCheckin" | "locationPhoto", string];
    originals.set(name, db[model][method]);
    const stub = (a: unknown) => op(name, a);
    db[model][method] = stub;
    stubs.set(name, stub);
  }
  originals.set("$transaction", db.$transaction);
  const clientOf = (ctx: TxCtx) => {
    const model = (m: "locationCheckin" | "locationPhoto") =>
      Object.fromEntries(STUB_NAMES.filter((n) => n.startsWith(`${m}.`)).map((n) => [n.split(".")[1], (a: unknown) => op(n, a, ctx)]));
    return {
      locationCheckin: model("locationCheckin"),
      locationPhoto: model("locationPhoto"),
      $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => op("$queryRaw", { sql: strings.join("?"), values }, ctx),
    };
  };
  const tx = async (ops: unknown) => {
    calls.push("$transaction");
    const ctx: TxCtx = { held: [] };
    try {
      if (typeof ops === "function") return await (ops as (client: unknown) => Promise<unknown>)(clientOf(ctx));
      if (!Array.isArray(ops)) throw new Error("places-check: a transaction is a list of writes or a function");
      const out: unknown[] = [];
      for (const o of ops as Op[]) {
        o.ctx = ctx;
        out.push(await o);
      }
      return out;
    } finally {
      for (const release of ctx.held.splice(0)) release();
    }
  };
  db.$transaction = tx;
  stubs.set("$transaction", tx);
}
const inPlace = () =>
  STUB_NAMES.every((n) => {
    const [model, method] = n.split(".") as ["locationCheckin" | "locationPhoto", string];
    return db[model][method] === stubs.get(n);
  }) && db.$transaction === stubs.get("$transaction");
function uninstall() {
  for (const name of STUB_NAMES) {
    const [model, method] = name.split(".") as ["locationCheckin" | "locationPhoto", string];
    db[model][method] = originals.get(name);
  }
  db.$transaction = originals.get("$transaction");
}
const known = (c: string, message = "x") => new Prisma.PrismaClientKnownRequestError(message, { code: c, clientVersion: "6" });
interface Row {
  id: string;
  placeName: string;
  placeKey: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  visitedAt: Date;
  day: Date;
  service: number | null;
  food: number | null;
  premises: number | null;
  parking: number | null;
  view: number | null;
  calm: number | null;
  access: number | null;
  worth: number | null;
  kind: string | null;
  tags: string[];
  favourite: boolean;
  summary: string | null;
  editedAt?: Date | null;
}
function row(o: Partial<Row> = {}): Row {
  const at = o.visitedAt ?? new Date("2026-11-01T01:00:00.000Z");
  return { id: "ck_row", placeName: "Café Lumen", placeKey: "cafe lumen", address: null, lat: null, lng: null, accuracyM: null, visitedAt: at, day: dateColumn(dayKeyOf(at)), service: 5, food: 4, premises: 4, parking: null, view: null, calm: null, access: null, worth: null, kind: null, tags: [], favourite: false, summary: "Good.", ...o };
}
const thumbRow = (checkinId: string, ord: number, id = `th_${checkinId}_${ord}`) => ({ id, checkinId, ord, kind: "thumb", width: 480, height: 360 });
const fullRow = (checkinId: string, ord: number, id = `ph_${checkinId}_${ord}`) => ({ id, checkinId, ord, kind: "full", width: 1600, height: 1200 });
const VISIT_SELECT = { id: true, placeName: true, placeKey: true, address: true, lat: true, lng: true, accuracyM: true, visitedAt: true, day: true, service: true, food: true, premises: true, parking: true, view: true, calm: true, access: true, worth: true, kind: true, tags: true, favourite: true, summary: true };
const META = { id: true, checkinId: true, ord: true, kind: true, width: true, height: true };

async function serverChecks(logged: string[]) {
  console.log("— server (stubbed client)");
  check(
    "isMissingPlacesTable: P2021, Postgres 42P01, a column a later migration adds (P2022, 42703), or 'relation …LocationCheckin/LocationPhoto… does not exist'; nothing else",
    isMissingPlacesTable(known("P2021")) && isMissingPlacesTable(known("P2022")) && isMissingPlacesTable(new Error("ERROR: 42703")) && !isMissingPlacesTable(known("P2002")) && isMissingPlacesTable(new Error('relation "public.LocationCheckin" does not exist')) && isMissingPlacesTable(new Error('relation "LocationPhoto" does not exist')) && isMissingPlacesTable(new Error("ERROR: 42P01")) && !isMissingPlacesTable(new Error('relation "public.MoodCheck" does not exist')) && !isMissingPlacesTable(new Error("timeout")) && !isMissingPlacesTable(null)
  );
  eq("placesErrorTag: a Prisma code or a class name, never the message", [placesErrorTag(known("P2000", "value too long: Sentinelvalue")), placesErrorTag(new TypeError("Sentinelvalue")), placesErrorTag("Sentinelvalue"), placesErrorTag(undefined)], ["P2000", "TypeError", "string", "undefined"]);

  install();
  if (!inPlace()) {
    check("the stubs are in place before any server call", false, "a delegate did not take its stub; the server checks are skipped so nothing reaches a database");
    uninstall();
    return;
  }
  check("the stubs are in place before any server call (nothing below reaches a database)", true);
  const threw: string[] = [];
  const run = async <R>(label: string, f: () => Promise<R>): Promise<R | null> => {
    try {
      return await f();
    } catch (e) {
      threw.push(`${label}: ${(e as Error).name} ${(e as Error).message}`);
      return null;
    }
  };

  // Reads.
  const later = row({ id: "ck_b", placeName: "Harbour Fish Bar", placeKey: "harbour fish bar", visitedAt: new Date("2026-10-30T08:00:00.000Z"), service: null, food: 5, premises: null, parking: null, lat: -33.86, lng: 151.2, accuracyM: 9 });
  const newer = row({ id: "ck_a" });
  answer({ "locationCheckin.findMany": () => [later, newer], "locationPhoto.findMany": () => [thumbRow("ck_a", 2), thumbRow("ck_a", 0), thumbRow("ck_a", 1)] });
  const v = await run("list", () => loadPlacesView("u-read", NOW));
  check(
    "the list: ready, every visit newest first, its overall derived (never read), its first thumbnail (the lowest place) and its photo count",
    !!v && v.ready && !v.failed && same(v.visits.map((x) => x.id), ["ck_a", "ck_b"]) && v.visits[0].overall === 4.3 && v.visits[0].thumb?.id === "th_ck_a_0" && v.visits[0].thumb?.src === "/places/photo/th_ck_a_0" && v.visits[0].photoCount === 3 && v.visits[1].thumb === null && v.visits[1].overall === 5,
    JSON.stringify(v?.visits.map((x) => [x.id, x.overall, x.thumb?.id, x.photoCount]))
  );
  check("…a location only when both coordinates are there; the life day from its DATE column", !!v && same(v.visits[1].location, { lat: -33.86, lng: 151.2, accuracyM: 9 }) && v.visits[0].location === null && v.visits[0].day === "2026-11-01");
  eq(
    "the list's reads: the user's newest 1000 visits (their columns only, no clientId), and their thumbnails' ids and sizes, never a photo's bytes",
    [argsOf["locationCheckin.findMany"]?.[0], argsOf["locationPhoto.findMany"]?.[0]],
    [
      { where: { userId: "u-read" }, orderBy: [{ visitedAt: "desc" }, { id: "desc" }], take: 1000, select: VISIT_SELECT },
      { where: { userId: "u-read", kind: "thumb" }, select: META },
    ]
  );
  await run("list cached", () => loadPlacesView("u-read", NOW));
  check("…cached under 'places' (a second read within the TTL queries nothing)", calls.length === 2, calls.join(","));
  answer({ "locationCheckin.findMany": () => Promise.reject(known("P2021")), "locationPhoto.findMany": () => [] });
  const missing = await run("list missing", () => loadPlacesView("u-missing", NOW));
  answer({ "locationCheckin.findMany": () => Promise.reject(new Error("Sentinelvalue timeout")), "locationPhoto.findMany": () => [] });
  const down = await run("list down", () => loadPlacesView("u-down", NOW));
  check(
    "fail soft: a missing table reads not ready (the page says a database update is needed); any other failure not ready and failed (never 'no visits yet'); never a throw",
    !!missing && !missing.ready && !missing.failed && missing.visits.length === 0 && !!down && !down.ready && down.failed && down.visits.length === 0
  );

  answer({
    "locationCheckin.findFirst": () => row({ id: "ck_d" }),
    "locationPhoto.findMany": (a) => ((a as { where: { kind?: string } }).where.kind === "thumb" ? [thumbRow("ck_o", 0)] : [fullRow("ck_d", 1), thumbRow("ck_d", 1), fullRow("ck_d", 0), thumbRow("ck_d", 0), thumbRow("ck_d", 3)]),
    "locationCheckin.findMany": () => [row({ id: "ck_o", visitedAt: new Date("2026-10-01T01:00:00.000Z") })],
  });
  const d = await run("detail", () => loadVisitDetail("u-d", "ck_d", NOW));
  check(
    "a visit's page: its photos in order (each place's full image and thumbnail; a place with no full image skipped), its other visits by place key",
    !!d && d.ready && d.visit?.id === "ck_d" && same(d.photos.map((p) => [p.ord, p.full.id, p.thumb?.id]), [[0, "ph_ck_d_0", "th_ck_d_0"], [1, "ph_ck_d_1", "th_ck_d_1"]]) && d.visit?.photoCount === 2 && d.visit?.thumb?.id === "th_ck_d_0" && same(d.others.map((o) => [o.id, o.thumb?.id]), [["ck_o", "th_ck_o_0"]]),
    JSON.stringify(d)
  );
  eq(
    "…its reads: the user's own visit, its photos' metadata (never bytes), the other visits to the same place (not this one), their thumbnails",
    [argsOf["locationCheckin.findFirst"]?.[0], argsOf["locationPhoto.findMany"]?.[0], argsOf["locationCheckin.findMany"]?.[0], argsOf["locationPhoto.findMany"]?.[1]],
    [
      { where: { id: "ck_d", userId: "u-d" }, select: VISIT_SELECT },
      { where: { userId: "u-d", checkinId: "ck_d" }, select: { ...META, sizeBytes: true } },
      { where: { userId: "u-d", placeKey: "cafe lumen", NOT: { id: "ck_d" } }, orderBy: [{ visitedAt: "desc" }, { id: "desc" }], take: 50, select: VISIT_SELECT },
      { where: { userId: "u-d", kind: "thumb", checkinId: { in: ["ck_o"] } }, select: META },
    ]
  );
  answer({ "locationCheckin.findFirst": () => null });
  const gone = await run("detail gone", () => loadVisitDetail("u-d", "ck_gone", NOW));
  answer({});
  const badId = await run("detail bad", () => loadVisitDetail("u-d", "not an id!", NOW));
  check("a visit that isn't there reads visit: null (ready); an id that can't be one is read from nowhere", !!gone && gone.ready && gone.visit === null && !!badId && badId.visit === null && calls.length === 0);
  answer({ "locationCheckin.findFirst": () => Promise.reject(known("P2021")) });
  const dm = await run("detail missing", () => loadVisitDetail("u-d2", "ck_d", NOW));
  answer({ "locationCheckin.findFirst": () => Promise.reject(new Error("down")) });
  const dd = await run("detail down", () => loadVisitDetail("u-d3", "ck_d", NOW));
  check("…and fails soft as the list does", !!dm && !dm.ready && !dm.failed && !!dd && !dd.ready && dd.failed);

  // A new check-in.
  answer({});
  const refused = await run("bad input", () => saveVisitCore("u-w", base({ placeName: "" }), NOW));
  eq("a save checks its input again before any call", [refused, calls.length], [{ ok: false, error: NAME_NEEDED }, 0]);
  answer({ "locationCheckin.findMany": () => [], "locationPhoto.findMany": () => [] });
  await run("prime", () => loadPlacesView("u-w", NOW));
  answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => null, "locationCheckin.create": () => ({ id: "ck_new" }) });
  const s = await run("save", () => saveVisitCore("u-w", base({ ratings: { service: 4 }, location: { lat: -33.8, lng: 151.2, accuracyM: 20 }, summary: "Nice." }), NOW));
  const data = (argsOf["locationCheckin.create"]?.[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {};
  check("a new check-in: the place's kind (none was said), the clientId, whether the place is a favourite, then one row, its id back (no replay, no photos yet)", !!s && same(s, { ok: true, value: { id: "ck_new", replay: false, photoCount: 0 } }) && same(calls, ["locationCheckin.findFirst", "locationCheckin.findUnique", "locationCheckin.findFirst", "locationCheckin.create"]), JSON.stringify(s));
  check(
    "…the row: the user's, its clientId, the name and its key, the location's three columns, the instant and its life day (DATE), the kind (null: not said), the tags, the ratings, the summary; no overall stored",
    data.userId === "u-w" && data.clientId === CID && data.placeName === "Café Lumen" && data.placeKey === "cafe lumen" && data.lat === -33.8 && data.lng === 151.2 && data.accuracyM === 20 &&
      (data.visitedAt as Date).toISOString() === "2026-11-01T01:00:00.000Z" && (data.day as Date).toISOString() === "2026-11-01T00:00:00.000Z" && data.service === 4 && data.food === null && data.summary === "Nice." && data.kind === null && same(data.tags, []) && data.view === null && data.favourite === false && !("overall" in data) &&
      Object.keys(data).length === 22,
    JSON.stringify(data)
  );
  answer({ "locationCheckin.findMany": () => [row({ id: "ck_new" })], "locationPhoto.findMany": () => [] });
  const after = await run("after save", () => loadPlacesView("u-w", NOW));
  check("…and the 'places' tag is cleared: the next list reads again", !!after && after.visits.length === 1 && calls.includes("locationCheckin.findMany"));

  const stored = row({ id: "ck_known", placeName: "Café Lumen", visitedAt: new Date("2026-11-01T01:00:00.000Z"), service: 5, food: 4, premises: 4, parking: null, summary: "Good." });
  answer({ "locationCheckin.findFirst": () => null, "locationCheckin.findUnique": () => stored, "locationPhoto.count": () => 2 });
  const replay = await run("replay", () => saveVisitCore("u-w", base({ ratings: { service: 5, food: 4, premises: 4 }, summary: "Good." }), NOW));
  check("clientId replay: a resend with the same values answers the row the first send wrote (replay: true, its photos counted), and writes nothing", !!replay && same(replay, { ok: true, value: { id: "ck_known", replay: true, photoCount: 2 } }) && !calls.includes("locationCheckin.create") && !calls.includes("locationCheckin.updateMany"), calls.join(","));
  eq("…the key is the user's and the clientId", argsOf["locationCheckin.findUnique"]?.[0], { where: { userId_clientId: { userId: "u-w", clientId: CID } }, select: { ...VISIT_SELECT, editedAt: true } });
  answer({ "locationCheckin.findFirst": () => null, "locationCheckin.findUnique": () => stored, "locationPhoto.count": () => 0, "locationCheckin.updateMany": () => ({ count: 1 }) });
  const changed = await run("changed", () => saveVisitCore("u-w", base({ ratings: { service: 2, food: 4, premises: 4 }, summary: "Good." }), NOW));
  check(
    "…a resend with changed values (the first answer was lost and the form changed) updates that one row, scoped to the user, and answers it",
    !!changed && same(changed, { ok: true, value: { id: "ck_known", replay: false, photoCount: 0 } }) && same((argsOf["locationCheckin.updateMany"]?.[0] as { where?: unknown })?.where, { id: "ck_known", userId: "u-w" }) && !calls.includes("locationCheckin.create")
  );
  answer({ "locationCheckin.findFirst": () => null, "locationCheckin.findUnique": () => ({ ...stored, editedAt: NOW }), "locationPhoto.count": () => 1 });
  const since = await run("edited since", () => saveVisitCore("u-w", base({ ratings: { service: 2 }, summary: "Old words." }), NOW));
  check("…but never over an edit made since: the visit stays as it is, and is answered", !!since && same(since, { ok: true, value: { id: "ck_known", replay: true, photoCount: 1 } }) && !calls.includes("locationCheckin.updateMany"), calls.join(","));
  let lookups = 0;
  answer({
    "locationCheckin.findUnique": () => (lookups++ === 0 ? null : stored),
    "locationCheckin.findFirst": () => null,
    "locationCheckin.create": () => Promise.reject(known("P2002")),
    "locationPhoto.count": () => 0,
  });
  const race = await run("race", () => saveVisitCore("u-w", base({ ratings: { service: 5, food: 4, premises: 4 }, summary: "Good." }), NOW));
  check("…two sends racing on the unique (userId, clientId) end the same way: the loser answers the winner's row", !!race && race.ok && race.value.id === "ck_known" && race.value.replay);
  answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => null, "locationCheckin.create": () => Promise.reject(known("P2021")) });
  const sm = await run("save missing", () => saveVisitCore("u-w", base(), NOW));
  answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => null, "locationCheckin.create": () => Promise.reject(known("P2000", "value too long: Sentinelvalue")) });
  const sd = await run("save down", () => saveVisitCore("u-w", base(), NOW));
  eq("a failed save answers { ok: false } in one plain line (the not-ready line before the migration), never a throw", [sm, sd], [{ ok: false, error: PLACES_NOT_READY }, { ok: false, error: SAVE_FAILED }]);

  // Edit.
  answer({});
  eq("an edit of an id that can't be one, or of bad input, is refused before any call", [await run("upd bad id", () => updateVisitCore("u-w", "a b", base(), [], NOW)), await run("upd bad", () => updateVisitCore("u-w", "ck_e", base({ summary: "x".repeat(281) }), [], NOW)), calls.length], [{ ok: false, error: VISIT_GONE }, { ok: false, error: SUMMARY_TOO_LONG }, 0]);
  answer({ "locationCheckin.findFirst": () => null, "locationCheckin.updateMany": () => ({ count: 0 }) });
  const ug = await run("upd gone", () => updateVisitCore("u-w", "ck_e", base(), ["ph_0"], NOW));
  eq("…of a visit that isn't there (the fields' update finds no row), VISIT_GONE, and no photo is read or touched", [ug, calls], [{ ok: false, error: VISIT_GONE }, ["$transaction", "locationCheckin.findFirst", "locationCheckin.updateMany"]]);
  answer({
    "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen", favourite: true }),
    "locationCheckin.updateMany": () => ({ count: 1 }),
    "locationPhoto.findMany": () => [0, 1, 2, 3].map((o) => ({ id: `ph_${o}`, ord: o })),
    "locationPhoto.deleteMany": () => ({ count: 4 }),
    "locationPhoto.updateMany": () => ({ count: 2 }),
  });
  const u = await run("upd", () => updateVisitCore("u-w", "ck_e", base({ placeName: "Cafe Lumen", ratings: { food: 3 } }), ["ph_2", "ph_0"], NOW));
  check(
    "an edit: one transaction: its place read, the fields first (their row lock), then the stored photos read, the ones named by id removed (both sizes) and the rest closed up in order; its photo count says where new ones go",
    !!u && same(u, { ok: true, value: { id: "ck_e", replay: false, photoCount: 2 } }) &&
      same(calls, ["$transaction", "locationCheckin.findFirst", "locationCheckin.updateMany", "locationPhoto.findMany", "locationPhoto.deleteMany", "locationPhoto.updateMany", "locationPhoto.updateMany"]) &&
      same(argsOf["locationPhoto.deleteMany"]?.[0], { where: { userId: "u-w", checkinId: "ck_e", ord: { in: [0, 2] } } }) &&
      same(argsOf["locationPhoto.updateMany"], [{ where: { userId: "u-w", checkinId: "ck_e", ord: 1 }, data: { ord: 0 } }, { where: { userId: "u-w", checkinId: "ck_e", ord: 3 }, data: { ord: 1 } }]) &&
      same((argsOf["locationCheckin.updateMany"]?.[0] as { where?: unknown })?.where, { id: "ck_e", userId: "u-w" }) &&
      same(argsOf["locationPhoto.findMany"]?.[0], { where: { userId: "u-w", checkinId: "ck_e", kind: "full" }, select: { id: true, ord: true } }),
    calls.join(",")
  );
  const ud = (argsOf["locationCheckin.updateMany"]?.[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {};
  check("…the edit writes the fields only (never the clientId, never the user, never the favourite of a place that kept its name)", ud.placeName === "Cafe Lumen" && ud.food === 3 && ud.service === null && ud.editedAt === NOW && !("clientId" in ud) && !("userId" in ud) && !("favourite" in ud), JSON.stringify(ud));

  {
    // A retried or stale Edit, on a store that keeps what each commit did. Photos are named by id, so a replay after a
    // lost answer, or an edit drawn before another tab's, removes only what it named.
    type P = { id: string; checkinId: string; ord: number; kind: string };
    let photos: P[] = [];
    const seed = (ids: string[]) => {
      photos = ids.flatMap((id, ord) => [
        { id, checkinId: "ck_s", ord, kind: "full" },
        { id: `${id}_t`, checkinId: "ck_s", ord, kind: "thumb" },
      ]);
    };
    const held = () => photos.filter((x) => x.kind === "full").sort((a, b) => a.ord - b.ord).map((x) => `${x.id}@${x.ord}`);
    const pairsOk = () => photos.filter((x) => x.kind === "full").every((f) => photos.some((t) => t.kind === "thumb" && t.id === `${f.id}_t` && t.ord === f.ord));
    answer({});
    const store = {
      "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen", favourite: false }),
      "locationCheckin.updateMany": () => ({ count: 1 }),
      "locationPhoto.findMany": () => photos.filter((x) => x.kind === "full").map((x) => ({ id: x.id, ord: x.ord })),
      "locationPhoto.deleteMany": (a: unknown) => {
        const w = (a as { where: { ord: { in: number[] } } }).where;
        const before = photos.length;
        photos = photos.filter((x) => !w.ord.in.includes(x.ord));
        return { count: before - photos.length };
      },
      "locationPhoto.updateMany": (a: unknown) => {
        const { where: w, data } = a as { where: { ord: number }; data: { ord: number } };
        let n = 0;
        for (const x of photos) {
          if (x.ord !== w.ord) continue;
          x.ord = data.ord;
          n++;
        }
        return { count: n };
      },
    };
    const edit = async (remove: string[]) => {
      answer(store);
      const r = await run("upd store", () => updateVisitCore("u-w", "ck_s", base(), remove, NOW));
      return { r, writes: calls.filter((c) => c === "locationPhoto.deleteMany" || c === "locationPhoto.updateMany").length };
    };
    seed(["A", "B", "C"]);
    const first = await edit(["B"]);
    const afterFirst = held();
    const again = await edit(["B"]);
    check(
      "a retried Edit (its answer lost): A@0 B@1 C@2 with B removed holds A@0 C@1; the same edit sent again removes nothing and moves nothing (photoCount 2 both times)",
      same(afterFirst, ["A@0", "C@1"]) && same(held(), ["A@0", "C@1"]) && first.r?.ok === true && first.r.value.photoCount === 2 && again.r?.ok === true && again.r.value.photoCount === 2 && again.writes === 0 && pairsOk(),
      JSON.stringify([afterFirst, held(), first, again])
    );
    seed(["P0", "P1", "P2", "P3"]);
    await edit(["P0", "P2"]);
    const four = held();
    const four2 = await edit(["P0", "P2"]);
    check("…four photos with the first and third removed hold P1@0 P3@1, and the replay keeps them both", same(four, ["P1@0", "P3@1"]) && same(held(), ["P1@0", "P3@1"]) && four2.writes === 0 && four2.r?.ok === true && four2.r.value.photoCount === 2 && pairsOk(), JSON.stringify([four, held()]));
    seed(["A", "B", "C", "D"]);
    const stale = await edit(["B"]);
    check("a stale Edit (D was added in another tab after this page was drawn): removing B keeps D, closed up after C (A@0 C@1 D@2, photoCount 3)", same(held(), ["A@0", "C@1", "D@2"]) && stale.r?.ok === true && stale.r.value.photoCount === 3 && pairsOk(), JSON.stringify(held()));
    seed(["A", "B"]);
    const unknown = await edit(["X", "Y"]);
    check("…an id the visit doesn't hold removes nothing (never read as a place)", same(held(), ["A@0", "B@1"]) && unknown.writes === 0 && unknown.r?.ok === true && unknown.r.value.photoCount === 2);
  }

  {
    // Favourites: a place's answer, the same on every visit to it.
    answer({ "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen" }), "locationCheckin.updateMany": () => ({ count: 3 }) });
    const on = await run("fav", () => setFavouriteCore("u-w", "ck_e", true));
    check(
      "Favourite: the visit's place read (the user's own), then every visit to it set at once",
      !!on && same(on, { ok: true, value: { favourite: true } }) && same(argsOf["locationCheckin.findFirst"]?.[0], { where: { id: "ck_e", userId: "u-w" }, select: { placeKey: true } }) && same(argsOf["locationCheckin.updateMany"], [{ where: { userId: "u-w", placeKey: "cafe lumen" }, data: { favourite: true } }]),
      JSON.stringify([on, argsOf["locationCheckin.updateMany"]])
    );
    answer({ "locationCheckin.findFirst": () => null });
    const none = await run("fav gone", () => setFavouriteCore("u-w", "ck_e", true));
    answer({});
    const bad = [await run("fav id", () => setFavouriteCore("u-w", "x y", true)), await run("fav value", () => setFavouriteCore("u-w", "ck_e", "yes" as never))];
    eq("…a visit that isn't there, an id that can't be one, and an answer that isn't yes or no change nothing", [none, bad, calls.length], [{ ok: false, error: VISIT_GONE }, [{ ok: false, error: VISIT_GONE }, { ok: false, error: SAVE_FAILED }], 0]);
    answer({ "locationCheckin.findFirst": () => Promise.reject(known("P2022")) });
    eq("…before its column is there it says so", await run("fav missing", () => setFavouriteCore("u-w", "ck_e", false)), { ok: false, error: PLACES_NOT_READY });
    // The box behind + names no kind: the place's own, unless a star given is another kind's; a resend finds the same.
    const quick = async (last: Record<string, unknown>, ratings: Record<string, number>, known: unknown = null) => {
      answer({ "locationCheckin.findFirst": () => row({ id: "ck_old", kind: "restaurant", ...last }), "locationCheckin.findUnique": () => known, "locationPhoto.count": () => 0, "locationCheckin.create": () => ({ id: "ck_q" }) });
      const res = await run("quick", () => saveVisitCore("u-w", base({ ratings }), NOW));
      return known ? [res?.ok && res.value.replay, calls.includes("locationCheckin.updateMany")] : (argsOf["locationCheckin.create"]?.[0] as { data: { kind: unknown } }).data.kind;
    };
    eq(
      "a save that names no kind takes the place's, never one its stars don't fit; its resend is still the same save",
      [await quick({}, {}), await quick({}, { service: 4 }), await quick({ kind: "scenery" }, {}), await quick({ kind: "scenery" }, { parking: 4 }), await quick({}, { view: 5 }), await quick({}, { service: 4 }, row({ id: "ck_known", kind: "restaurant", visitedAt: new Date("2026-11-01T01:00:00.000Z"), service: 4, food: null, premises: null, parking: null, summary: null }))],
      ["restaurant", "restaurant", "scenery", null, null, [true, false]]
    );
    eq("…nor one nothing ever said: an old visit with no kind and no telling star is no reason to write Other", [await quick({ kind: null, food: null }, { food: 5 }), await quick({ kind: null, food: 4 }, {})], [null, "restaurant"]);
    answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => row({ id: "ck_old" }), "locationCheckin.create": () => ({ id: "ck_new" }) });
    await run("fav new", () => saveVisitCore("u-w", base(), NOW));
    check(
      "a new visit to a favourite place is a favourite too",
      (argsOf["locationCheckin.create"]?.[0] as { data?: { favourite?: unknown } } | undefined)?.data?.favourite === true && same(argsOf["locationCheckin.findFirst"]?.[1], { where: { userId: "u-w", placeKey: "cafe lumen", favourite: true }, select: { id: true } })
    );
    // A visit renamed: `was` is its row, `others` the keys of the places with another favourite visit.
    const renamed = async (was: { placeKey: string; favourite: boolean }, others: string[]) => {
      answer({
        "locationCheckin.findFirst": (a) => {
          const w = (a as { where: { id?: string; placeKey?: string } }).where;
          return w.placeKey === undefined ? was : others.includes(w.placeKey) ? { id: "ck_other" } : null;
        },
        "locationCheckin.updateMany": () => ({ count: 1 }),
        "locationPhoto.findMany": () => [],
      });
      await run("fav renamed", () => updateVisitCore("u-w", "ck_e", base(), [], NOW));
      return (argsOf["locationCheckin.updateMany"]?.[0] as { data?: { favourite?: unknown } } | undefined)?.data?.favourite;
    };
    eq(
      "a visit renamed: a favourite with its name put right stays one; one of several visits moved to another place takes that place's answer; moved to a favourite, it is one",
      [await renamed({ placeKey: "cafe lumin", favourite: true }, []), await renamed({ placeKey: "harbour bar", favourite: true }, ["harbour bar"]), await renamed({ placeKey: "harbour bar", favourite: false }, ["cafe lumen"]), await renamed({ placeKey: "harbour bar", favourite: false }, [])],
      [true, false, true, false]
    );
    await renamed({ placeKey: "cafe lumin", favourite: true }, []);
    eq("…and the visits already under the new name take the heart too", argsOf["locationCheckin.updateMany"]?.[1], { where: { userId: "u-w", placeKey: "cafe lumen" }, data: { favourite: true } });
  }

  // Delete: the cascade.
  answer({});
  eq("a delete of an id that can't be one is refused before any call", [await run("del bad", () => deleteVisitCore("u-w", "x y")), calls.length], [{ ok: false, error: VISIT_GONE }, 0]);
  answer({ "locationPhoto.deleteMany": () => ({ count: 8 }), "locationCheckin.deleteMany": () => ({ count: 1 }) });
  const del = await run("del", () => deleteVisitCore("u-w", "ck_e"));
  check(
    "a delete: one transaction, the visit first (its row lock waits for an upload in flight), then every photo of it (both sizes, the user's); the visit's count back",
    !!del && same(del, { ok: true, value: { deleted: 1 } }) && same(calls, ["locationCheckin.deleteMany", "locationPhoto.deleteMany", "$transaction"]) && same(argsOf["locationPhoto.deleteMany"]?.[0], { where: { userId: "u-w", checkinId: "ck_e" } }) && same(argsOf["locationCheckin.deleteMany"]?.[0], { where: { userId: "u-w", id: "ck_e" } })
  );
  answer({ "locationPhoto.deleteMany": () => ({ count: 0 }), "locationCheckin.deleteMany": () => ({ count: 0 }) });
  eq("…a visit already gone is not an error (deleted: 0)", await run("del gone", () => deleteVisitCore("u-w", "ck_e")), { ok: true, value: { deleted: 0 } });
  answer({ "locationPhoto.deleteMany": () => Promise.reject(known("P2021")), "locationCheckin.deleteMany": () => ({ count: 0 }) });
  eq("…a failed delete answers { ok: false }", await run("del missing", () => deleteVisitCore("u-w", "ck_e")), { ok: false, error: PLACES_NOT_READY });

  // Photos.
  const full = jpeg({ width: 1600, height: 1200, exif: true, comment: true });
  const thumb = jpeg({ width: 480, height: 360, exif: true });
  answer({});
  eq(
    "a photo is checked from its bytes before anything is read: a bad place, a bad id, a photo or a thumbnail the checks refuse",
    [
      await run("ph ord", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "4", full, thumb })),
      await run("ph id", () => savePhotoCore("u-w", { visitId: "x y", ord: "0", full, thumb })),
      await run("ph full", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "0", full: jpeg({ width: 2000, height: 100 }), thumb })),
      await run("ph thumb", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "0", full, thumb: full })),
      await run("ph png", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "0", full: u8([0x89, 0x50, 0x4e, 0x47]), thumb })),
      calls.length,
    ],
    [{ ok: false, error: PHOTO_SLOT_BAD }, { ok: false, error: VISIT_GONE }, { ok: false, error: PHOTO_TOO_WIDE }, { ok: false, error: THUMB_TOO_WIDE }, { ok: false, error: PHOTO_NOT_IMAGE }, 0]
  );
  answer({ "$queryRaw": () => [] });
  const pg = await run("ph gone", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "1", full, thumb }));
  eq("…a photo for a visit that isn't the user's (or isn't there) is refused, nothing written", [pg, calls], [{ ok: false, error: VISIT_GONE }, ["$transaction", "$queryRaw"]]);
  let made = 0;
  answer({
    "$queryRaw": () => [{ id: "ck_p" }],
    "locationPhoto.deleteMany": () => ({ count: 2 }),
    "locationPhoto.create": (a) => {
      const dd = (a as { data: { width: number; height: number } }).data;
      made++;
      return { id: `ph_new_${made}`, width: dd.width, height: dd.height };
    },
  });
  const ph = await run("ph", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "1", full, thumb }));
  const creates = (argsOf["locationPhoto.create"] ?? []).map((a) => (a as { data: Record<string, unknown> }).data);
  check(
    "a photo: one transaction that checks the visit under a lock on its row, empties its place (both sizes) and writes the photo and its thumbnail as new rows; their ids, sources and sizes back",
    !!ph && ph.ok && same(ph.value, { ord: 1, full: { id: "ph_new_1", src: "/places/photo/ph_new_1", width: 1600, height: 1200 }, thumb: { id: "ph_new_2", src: "/places/photo/ph_new_2", width: 480, height: 360 } }) &&
      same(calls, ["$transaction", "$queryRaw", "locationPhoto.deleteMany", "locationPhoto.create", "locationPhoto.create"]) && same(argsOf["locationPhoto.deleteMany"]?.[0], { where: { userId: "u-w", checkinId: "ck_p", ord: 1 } }),
    JSON.stringify(ph)
  );
  const lockQ = argsOf["$queryRaw"]?.[0] as { sql: string; values: unknown[] } | undefined;
  check(
    "…the check is the user's own visit's row, read FOR SHARE (a delete waits for this commit; this waits for a delete's)",
    !!lockQ && /^SELECT "id" FROM "public"\."LocationCheckin" WHERE "id" = \? AND "userId" = \? FOR SHARE$/.test(lockQ.sql) && same(lockQ.values, ["ck_p", "u-w"]),
    JSON.stringify(lockQ)
  );
  check(
    "…each row: the user's, the visit, its place, its kind, the type and pixels read from the bytes, the bytes with no metadata (no EXIF, no GPS, no comment), sizeBytes their length",
    creates.length === 2 && creates.map((c) => c.kind).join() === "full,thumb" && creates.every((c) => c.userId === "u-w" && c.checkinId === "ck_p" && c.ord === 1 && c.mime === "image/jpeg") &&
      creates.every((c) => c.bytes instanceof Uint8Array && !hasText(c.bytes as Uint8Array, "Exif") && !hasText(c.bytes as Uint8Array, "SentinelGPS") && !hasText(c.bytes as Uint8Array, "SentinelCOM") && (c.bytes as Uint8Array).length === c.sizeBytes) &&
      creates[0].width === 1600 && creates[1].width === 480
  );
  answer({ "$queryRaw": () => [{ id: "ck_p" }], "locationPhoto.deleteMany": () => ({ count: 0 }), "locationPhoto.create": () => Promise.reject(known("P2021")) });
  eq("…a failed photo answers { ok: false }", await run("ph missing", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "0", full, thumb })), { ok: false, error: PLACES_NOT_READY });
  answer({ "$queryRaw": () => Promise.reject(known("P2021")) });
  eq("…and so does a missing table at the lock", await run("ph lock missing", () => savePhotoCore("u-w", { visitId: "ck_p", ord: "0", full, thumb })), { ok: false, error: PLACES_NOT_READY });

  {
    // An upload racing a delete, on a store with row locks: whichever takes the visit's row first, no photo row is left
    // for a visit that is gone.
    type P = { id: string; checkinId: string; ord: number; kind: string };
    const visits = new Set<string>();
    let photos: P[] = [];
    let seq = 0;
    const idOf = (a: unknown) => (a as { values: unknown[] }).values[0] as string;
    const race: { del?: Promise<PlacesResult<{ deleted: number }>>; up?: Promise<PlacesResult<VisitPhoto>> } = {};
    const storeAnswers = (hooks: { onLock?: () => void; onDelete?: (id: string) => void }): Partial<Record<StubName, Handler>> => ({
      $queryRaw: async (a, ctx) => {
        const id = idOf(a);
        await lockRow(id, ctx);
        hooks.onLock?.();
        return visits.has(id) ? [{ id }] : [];
      },
      "locationCheckin.deleteMany": async (a, ctx) => {
        const id = (a as { where: { id: string } }).where.id;
        await lockRow(id, ctx);
        hooks.onDelete?.(id);
        return { count: visits.delete(id) ? 1 : 0 };
      },
      "locationPhoto.deleteMany": (a) => {
        const w = (a as { where: { checkinId: string; ord?: number } }).where;
        const before = photos.length;
        photos = photos.filter((x) => !(x.checkinId === w.checkinId && (w.ord === undefined || x.ord === w.ord)));
        return { count: before - photos.length };
      },
      "locationPhoto.create": (a) => {
        const d = (a as { data: { checkinId: string; ord: number; kind: string; width: number; height: number } }).data;
        const id = `ph_race_${++seq}`;
        photos.push({ id, checkinId: d.checkinId, ord: d.ord, kind: d.kind });
        return { id, width: d.width, height: d.height };
      },
    });
    visits.add("ck_r1");
    answer(
      storeAnswers({
        // A delete arrives while the upload holds the row (between its check and its writes).
        onLock: () => {
          race.del ??= deleteVisitCore("u-r", "ck_r1");
        },
      })
    );
    const up1 = await run("race up", () => savePhotoCore("u-r", { visitId: "ck_r1", ord: "0", full, thumb }));
    const del1 = await race.del;
    check(
      "an upload that takes the visit's row first, with a delete arriving mid-write: the upload lands, the delete waits for its commit, then removes the visit and the new rows with it (no orphan photo)",
      !!up1 && up1.ok && !!del1 && del1.ok && del1.value.deleted === 1 && !visits.has("ck_r1") && photos.filter((x) => x.checkinId === "ck_r1").length === 0 && seq === 2,
      JSON.stringify({ up1, del1, photos })
    );
    visits.add("ck_r2");
    photos = [];
    seq = 0;
    answer(
      storeAnswers({
        // An upload arrives while the delete holds the row (its visit deleted, not yet committed).
        onDelete: (id) => {
          race.up ??= savePhotoCore("u-r", { visitId: id, ord: "1", full, thumb });
        },
      })
    );
    const del2 = await run("race del", () => deleteVisitCore("u-r", "ck_r2"));
    const up2 = await race.up;
    check(
      "…a delete that takes the row first: the upload waits for its commit, finds no visit, answers VISIT_GONE and creates nothing",
      !!del2 && del2.ok && del2.value.deleted === 1 && !!up2 && !up2.ok && up2.error === VISIT_GONE && !calls.includes("locationPhoto.create") && photos.length === 0 && rowLocks.size === 0,
      JSON.stringify({ del2, up2, photos, calls })
    );
  }
  answer({ "locationPhoto.findFirst": () => ({ mime: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) }) });
  const lp = await run("load photo", () => loadPhotoCore("u-w", "ph_1"));
  check("an image's read: the user's own, its type and bytes only", !!lp && lp.ok && lp.value.mime === "image/jpeg" && same(argsOf["locationPhoto.findFirst"]?.[0], { where: { id: "ph_1", userId: "u-w" }, select: { mime: true, bytes: true } }));
  answer({ "locationPhoto.findFirst": () => null });
  eq("…one that isn't there is VISIT_GONE", await run("load photo gone", () => loadPhotoCore("u-w", "ph_x")), { ok: false, error: VISIT_GONE });

  // The route.
  const URL0 = "https://xtnl.test/places/photo";
  const form = (o: { full?: Uint8Array | null; thumb?: Uint8Array | null; visitId?: string; ord?: string } = {}) => {
    const fd = new FormData();
    fd.append("visitId", o.visitId ?? "ck_p");
    fd.append("ord", o.ord ?? "0");
    if (o.full !== null) fd.append("full", new Blob([new Uint8Array(o.full ?? full)], { type: "image/jpeg" }), "photo.jpg");
    if (o.thumb !== null) fd.append("thumb", new Blob([new Uint8Array(o.thumb ?? thumb)], { type: "image/jpeg" }), "thumb.jpg");
    return fd;
  };
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request(URL0, { method: "POST", body, headers: { "sec-fetch-site": "same-origin", origin: "https://xtnl.test", ...headers } });
  const seen: unknown[] = [];
  const fakeSave: typeof savePhotoCore = async (userId, input) => {
    seen.push({ userId, visitId: input.visitId, ord: input.ord, full: input.full.length, thumb: input.thumb.length });
    return input.visitId === "ck_gone" ? { ok: false, error: VISIT_GONE } : input.visitId === "ck_bad" ? { ok: false, error: PHOTO_TOO_BIG } : input.visitId === "ck_nr" ? { ok: false, error: PLACES_NOT_READY } : { ok: true, value: { ord: 0, full: { id: "a", src: "/places/photo/a", width: 1, height: 1 }, thumb: null } };
  };
  const deps = { userId: () => "u-route", save: fakeSave };
  const statusOf = async (r: Request) => (await handlePhotoUpload(r, deps)).status;
  const okRes = await handlePhotoUpload(post(form()), deps);
  const okBody = (await okRes.json()) as { ok: boolean };
  check(
    "the upload: a same-site multipart post reaches the core with its fields and both files' bytes; 200, JSON, never cached",
    okRes.status === 200 && okBody.ok === true && okRes.headers.get("cache-control") === "no-store" && /application\/json/.test(okRes.headers.get("content-type") ?? "") && same(seen[0], { userId: "u-route", visitId: "ck_p", ord: "0", full: full.length, thumb: thumb.length }),
    JSON.stringify(seen[0])
  );
  eq(
    "…another site is refused (403: Sec-Fetch-Site cross-site or same-site, or an Origin that isn't this host)",
    [await statusOf(post(form(), { "sec-fetch-site": "cross-site" })), await statusOf(post(form(), { "sec-fetch-site": "same-site" })), await statusOf(post(form(), { origin: "https://evil.example" })), await statusOf(post(form(), { origin: "null" }))],
    [403, 403, 403, 403]
  );
  eq("…JSON or text is refused (415); a missing file is a bad request (400)", [await statusOf(post(JSON.stringify({ a: 1 }), { "content-type": "application/json" })), await statusOf(post(form({ thumb: null }))), await statusOf(post(form({ full: null })))], [415, 400, 400]);
  const big = new Uint8Array(UPLOAD_MAX_BYTES + 10).fill(0x11);
  const declared = await statusOf(post(form({ full: big })));
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(UPLOAD_MAX_BYTES / 2));
      c.close();
    },
  });
  const streamed = await handlePhotoUpload(new Request(URL0, { method: "POST", body: stream, headers: { "content-type": "multipart/form-data; boundary=x", "sec-fetch-site": "same-origin" }, duplex: "half" } as RequestInit), deps);
  eq(`…a body over UPLOAD_MAX_BYTES is refused (413), whether its length is declared or not (read no further)`, [declared, streamed.status], [413, 413]);
  eq("…the core's answers as statuses: a visit not there 404, a refused photo 422, before the migration 503", [await statusOf(post(form({ visitId: "ck_gone" }))), await statusOf(post(form({ visitId: "ck_bad" }))), await statusOf(post(form({ visitId: "ck_nr" })))], [404, 422, 503]);
  const realUpload = await handlePhotoUpload(post(form({ visitId: "x y" })), { userId: () => "u-route" });
  check("…and with the real core, a bad id is refused before any read (404)", realUpload.status === 404);

  const get = (headers: Record<string, string> = {}) => new Request(`${URL0}/ph_1`, { headers: { "sec-fetch-site": "same-origin", ...headers } });
  const image = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const loadDeps = { userId: () => "u-route", load: async (_u: string, id: string) => (id === "ph_1" ? { ok: true as const, value: { mime: "image/webp", bytes: image } } : { ok: false as const, error: VISIT_GONE }) };
  const g = await handlePhotoGet(get(), "ph_1", loadDeps);
  const gBytes = new Uint8Array(await g.arrayBuffer());
  check(
    "the image: 200 with its own type and length, nosniff, inline, and cached private and immutable (an id is never reused)",
    g.status === 200 && g.headers.get("content-type") === "image/webp" && g.headers.get("content-length") === "4" && g.headers.get("x-content-type-options") === "nosniff" && g.headers.get("cache-control") === PHOTO_CACHE && PHOTO_CACHE === "private, max-age=31536000, immutable" && Buffer.from(gBytes).equals(Buffer.from(image))
  );
  const gn = await handlePhotoGet(get({ "sec-fetch-site": "none" }), "ph_1", loadDeps);
  const gx = await handlePhotoGet(get({ "sec-fetch-site": "cross-site" }), "ph_1", loadDeps);
  const gm = await handlePhotoGet(get(), "ph_2", loadDeps);
  const gb = await handlePhotoGet(get(), "a/b", loadDeps);
  eq(
    "…opened on its own (none) it is served; another site never gets it (403); one that isn't there, or an id that can't be one, 404; errors never cached",
    [gn.status, gx.status, gm.status, gb.status, gx.headers.get("cache-control"), gm.headers.get("cache-control")],
    [200, 403, 404, 404, "no-store", "no-store"]
  );
  check("no core threw: every failure above came back as a value", threw.length === 0, threw.join(", "));

  await actionChecks();
  uninstall();
  const leaks = logged.filter((l) => /Sentinelvalue|Café|cafe lumen|-33\.8|DEFAULT_USER_ID/.test(l));
  const shapes = logged.filter((l) => !/^(loadPlacesView|loadVisitDetail|saveVisitCore|updateVisitCore|deleteVisitCore|savePhotoCore|loadPhotoCore|setFavouriteCore|handlePhotoUpload|handlePhotoGet|saveVisit|updateVisit|deleteVisit)(?: failed: [\w]+|: the places tables are missing \(migration 20270105000000_place_checkins or 20270109000000_place_kinds not applied\); showing no visits\.)$/.test(l));
  check(`the log lines (${logged.length}) say a label and a code or class name only: no value, no message`, logged.length >= 4 && leaks.length === 0 && shapes.length === 0, [...leaks, ...shapes].slice(0, 4).join(" | "));
  check("a missing table is said once per process, not on every read", logged.filter((l) => /the places tables are missing/.test(l)).length === 1);
}

async function actionChecks() {
  {
    // The pin added on a visit whose first photo never arrived: place 0 is that photo's, and stays free.
    const gap = {
      "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen", favourite: false }),
      "locationCheckin.updateMany": () => ({ count: 1 }),
      "locationPhoto.count": () => 1,
      "locationPhoto.findMany": () => [{ id: "ph_b", ord: 1 }],
      "locationPhoto.updateMany": () => ({ count: 2 }),
    };
    answer(gap);
    const pin = await updateVisitCore("u-w", "ck_e", base(), null, NOW);
    const quiet = calls.filter((c) => c.startsWith("locationPhoto."));
    answer(gap);
    await updateVisitCore("u-w", "ck_e", base(), [], NOW);
    eq("an edit that leaves the photos alone (null) writes the fields and moves none; an Edit's own ([]) closes them up", [pin, quiet, calls.includes("locationPhoto.updateMany")], [{ ok: true, value: { id: "ck_e", replay: false, photoCount: 1 } }, ["locationPhoto.count"], true]);
  }

  console.log("— actions");
  const env = process.env as Record<string, string | undefined>;
  const prev = env.DEFAULT_USER_ID;
  try {
    const A = await import("../src/app/actions/places");
    env.DEFAULT_USER_ID = "u-act";
    answer({});
    eq(
      "the actions check what the browser sends: nothing, an id that can't be one",
      [await A.saveVisit(null as never), await A.updateVisit("a b", base() as never, []), await A.deleteVisit("x y"), calls.length],
      [{ ok: false, error: "Nothing to save." }, { ok: false, error: "That visit isn't here." }, { ok: false, error: "That visit isn't here." }, 0]
    );
    answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => null, "locationCheckin.create": () => ({ id: "ck_act" }) });
    const res = await A.saveVisit({ ...base(), ratings: { food: 3, extra: 9 }, userId: "someone-else", overall: 5, xp: 50, day: "2020-01-01" } as never);
    const data = (argsOf["locationCheckin.create"]?.[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {};
    check(
      "the input is copied by name: a sent userId, overall, day or anything else is dropped; the user is the server's",
      res.ok && data.userId === "u-act" && !("xp" in data) && !("overall" in data) && !("extra" in data) && (data.day as Date).toISOString() === "2026-11-01T00:00:00.000Z" && Object.keys(data).length === 22,
      JSON.stringify(data)
    );
    answer({ "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen", favourite: false }), "locationPhoto.findMany": () => [{ id: "ph_a", ord: 0 }, { id: "ph_b", ord: 1 }], "locationCheckin.updateMany": () => ({ count: 1 }), "locationPhoto.deleteMany": () => ({ count: 2 }), "locationPhoto.updateMany": () => ({ count: 2 }) });
    const up = await A.updateVisit("ck_e", base() as never, ["ph_a", 7 as never, "not an id!", "ph_a"]);
    check(
      "Edit removes only the stored photos it names by id (a number, or a string that can't be an id, is dropped before the core); the rest close up",
      up.ok && up.value.photoCount === 1 && same(argsOf["locationPhoto.deleteMany"]?.[0], { where: { userId: "u-act", checkinId: "ck_e", ord: { in: [0] } } }) && same(argsOf["locationPhoto.updateMany"]?.[0], { where: { userId: "u-act", checkinId: "ck_e", ord: 1 }, data: { ord: 0 } })
    );
    answer({ "locationCheckin.findFirst": () => ({ placeKey: "cafe lumen", favourite: false }), "locationPhoto.count": () => 1, "locationCheckin.updateMany": () => ({ count: 1 }) });
    const pinned = await A.updateVisit("ck_e", base() as never, null);
    eq("…and null reaches the core as it is: no photo is read or moved", [pinned.ok, calls.filter((c) => c.startsWith("locationPhoto."))], [true, ["locationPhoto.count"]]);
    answer({});
    const shapes = await Promise.all([[5, 4], "5", 5, true].map((r) => A.saveVisit({ ...base(), ratings: r } as never)));
    eq("the action's copy never turns malformed ratings into Not rated: an array, a string, a number or a boolean answers RATING_BAD, before any call", [shapes, calls.length], [[{ ok: false, error: RATING_BAD }, { ok: false, error: RATING_BAD }, { ok: false, error: RATING_BAD }, { ok: false, error: RATING_BAD }], 0]);
    for (const r of [null, undefined]) {
      answer({ "locationCheckin.findUnique": () => null, "locationCheckin.findFirst": () => null, "locationCheckin.create": () => ({ id: "ck_nr" }) });
      const res = await A.saveVisit({ ...base(), ...(r === undefined ? {} : { ratings: r }) } as never);
      const d = (argsOf["locationCheckin.create"]?.[0] as { data?: Record<string, unknown> } | undefined)?.data ?? {};
      check(`…ratings ${r === null ? "null" : "omitted"} still saves, all four Not rated`, res.ok && d.service === null && d.food === null && d.premises === null && d.parking === null, JSON.stringify(res));
    }
    answer({ "locationPhoto.deleteMany": () => ({ count: 2 }), "locationCheckin.deleteMany": () => ({ count: 1 }) });
    const dl = await A.deleteVisit("ck_e");
    check("Delete answers its count", dl.ok && dl.value.deleted === 1);
    env.DEFAULT_USER_ID = "";
    answer({});
    eq("an action that can't name its user answers a plain line and never throws", await A.deleteVisit("ck_e"), { ok: false, error: "Couldn't save that. Try again." });
  } finally {
    if (prev === undefined) delete env.DEFAULT_USER_ID;
    else env.DEFAULT_USER_ID = prev;
  }
  const src = read("src/app/actions/places.ts");
  check(
    "the actions: 'use server', each through run() (the user from getCurrentUserId, refresh() only when asked, a throw as one plain line)",
    src.startsWith('"use server";') && /const res = await fn\(getCurrentUserId\(\)\);\s*if \(res\.ok && opts\?\.refresh === true\) refresh\(\);/.test(src) && (code(src).match(/return run\("/g) ?? []).length === 4
  );
}

// ── §7 Guards ─────────────────────────────────────────────────────────────
console.log("— guards");
function filesUnder(dir: string): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}
interface Spec {
  spec: string;
  typeOnly: boolean;
}
function specsOf(src: string): Spec[] {
  const c = code(src);
  const out: Spec[] = [];
  for (const m of c.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\s+from\s+)?["']([^"']+)["']/gm)) out.push({ spec: m[2], typeOnly: !!m[1] });
  for (const m of c.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) out.push({ spec: m[1], typeOnly: false });
  return out;
}
function resolveSpec(from: string, spec: string): string | null {
  let b: string;
  if (spec.startsWith("@/")) b = join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) b = resolve(dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = b + ext;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}
function closureOf(starts: string[], types: boolean): { files: Set<string>; pkgs: Set<string> } {
  const files = new Set<string>();
  const pkgs = new Set<string>();
  const stack = starts.map((s) => resolve(ROOT, s));
  while (stack.length) {
    const f = stack.pop()!;
    if (files.has(f)) continue;
    files.add(f);
    if (!/\.tsx?$/.test(f)) continue;
    for (const s of specsOf(readFileSync(f, "utf8"))) {
      if (s.typeOnly && !types) continue;
      const r = resolveSpec(f, s.spec);
      if (r) stack.push(r);
      else if (!s.spec.startsWith(".") && !s.spec.startsWith("@/")) pkgs.add(s.spec);
    }
  }
  return { files, pkgs };
}
const PLACES_CODE = [
  "src/lib/places.ts",
  "src/lib/places-server.ts",
  "src/app/actions/places.ts",
  ...filesUnder(join(ROOT, "src/app/places")).map(rel),
  ...filesUnder(join(ROOT, "src/components/places")).map(rel),
  ...filesUnder(join(ROOT, "src/app/dev/style/places")).map(rel),
];
const PLACES_SET = new Set(PLACES_CODE.map((p) => resolve(ROOT, p)));
const SRC_FILES = filesUnder(join(ROOT, "src"));
check(`the Places code is where it should be (${PLACES_CODE.length} files: the rules, the server, the actions, the pages, the routes, the components, the fixtures)`, PLACES_CODE.length >= 20 && ["src/app/places/photo/route.ts", "src/app/places/photo/[id]/route.ts", "src/app/places/[id]/edit/page.tsx"].every((f) => PLACES_CODE.includes(f)), PLACES_CODE.join(", "));
const ECONOMY = [
  "life-economy", "life-tracks", "life-tracks-server", "activity", "mastery", "celebrations", "celebration-detect", "celebration-types", "celebrate", "xp", "streak", "streak-curve",
  "streak-mult", "streak-mult-server", "today-board", "goals", "goals-server", "momentum", "momentum-server", "momentum-roll", "daily-quests", "daily-quests-server", "side-quests",
  "side-quests-server", "week-calibration", "week-calibration-server", "week-audit", "week-audit-server", "mall", "mall-server", "mall-mobile-cores", "credits", "credits-server", "duty-economy",
  "settlement", "rest-tokens", "rest-tokens-server", "main-quest", "main-quest-server", "status-panel", "status-panel-server", "competency", "competency-server", "proof", "skill-decay",
  "skill-decay-server", "roadmap-economy", "roadmap-quests", "roadmap-quests-server", "life-weeks", "life-weeks-server", "tasks", "duty", "rituals", "life-grade", "leveling",
].filter((f) => existsSync(resolve(ROOT, `src/lib/${f}.ts`)));
check(`the economy list names real files (${ECONOMY.length}: the ledger, streaks, quests, side quests, calibration, the Mall, credits, celebrations …)`, ECONOMY.length >= 45 && ["activity", "xp", "streak", "mall", "credits", "momentum", "tasks"].every((f) => ECONOMY.includes(f)));
{
  // One way: no economy file (nor anything it reaches) imports a Places module …
  const econReach = closureOf(ECONOMY.map((f) => `src/lib/${f}.ts`), true);
  const hits = [...econReach.files].filter((f) => PLACES_SET.has(f)).map(rel);
  check("no economy file imports Places, directly or through anything it reaches (no XP, MP, streak, quest, Mall, credit or celebration from a visit)", hits.length === 0, hits.join(", "));
  // … and only Places' own files import a Places module at all (a new importer is a decision, pinned here on purpose).
  const importers = SRC_FILES.filter((f) => !PLACES_SET.has(f) && specsOf(readFileSync(f, "utf8")).some((s) => {
    const r = resolveSpec(f, s.spec);
    return r !== null && PLACES_SET.has(r);
  })).map(rel);
  check("only Places' own files import a Places module, but for Brain's search, which lists the visits that match, and the opening screen's box, which reads and saves one (now-box.ts, now-saves.ts), the export, which names its ratings (brain-export.ts), \"This month\" on You, which counts the places visited and pays nothing (growth-server.ts), and the phone's routes (places-mobile-cores.ts) (the shell links /places by its path; no other page, route or job reads a visit)", importers.join() === "src/app/actions/brain.ts,src/components/now/now-saves.ts,src/lib/brain-export.ts,src/lib/growth-server.ts,src/lib/now-box.ts,src/lib/places-mobile-cores.ts", importers.join(", "));
  // The other way: Places imports nothing from the economy, directly or through anything it reaches.
  const ECON_IMPORT = new RegExp(`from\\s+["'](?:\\./|@/lib/)(?:${ECONOMY.join("|")})["']`);
  const direct = PLACES_CODE.filter((f) => ECON_IMPORT.test(read(f)));
  check("Places' own files import nothing from the economy", direct.length === 0, direct.join(", "));
  const reach = closureOf(PLACES_CODE, false);
  const econReached = [...reach.files].map(rel).filter((f) => ECONOMY.some((e) => f === `src/lib/${e}.ts`));
  check(`…nor does anything they reach (${reach.files.size} files walked)`, econReached.length === 0 && reach.files.has(resolve(ROOT, "src/components/ui/Button.tsx")), econReached.join(", "));
  const WORDS = /recordActivity|activityEvent|celebrat|\bxp\b|\bmp\b|\bstreaks?\b|\bquests?\b|\breward|\bbonus\b|\bmall\b|\bcredits?\b|\bmark\(|\benqueue\(|\bchime\(|\bannounce\(/i;
  const worded = PLACES_CODE.filter((f) => WORDS.test(code(read(f))));
  check("no Places code (comments aside) writes a ledger row, pays, celebrates or names a streak, quest, Mall or credit", worded.length === 0, worded.map((f) => `${f}: ${WORDS.exec(code(read(f)))?.[0]}`).join(", "));
  const server = code(read("src/lib/places-server.ts"));
  const models = [...new Set([...server.matchAll(/\bprisma\.(\$?\w+)/g)].map((m) => m[1]))].sort();
  eq("the server touches its two tables and the transaction, nothing else (no ledger, no other model)", models, ["$transaction", "locationCheckin", "locationPhoto"]);
  const txModels = [...new Set([...server.matchAll(/\btx\.(\$?\w+)/g)].map((m) => m[1]))].sort();
  eq("…and inside a transaction, the same two tables and the one row lock ($queryRaw), nothing else", txModels, ["$queryRaw", "locationCheckin", "locationPhoto"]);
  const raws = [...server.matchAll(/\$queryRaw(?:<[^>]*>)?`([^`]*)`/g)].map((m) => m[1]);
  check(
    "…the one raw query reads the user's own visit's id FOR SHARE (no write, no other table, nothing unsafe)",
    raws.length === 1 && /^SELECT "id" FROM "public"\."LocationCheckin" WHERE "id" = \$\{visitId\} AND "userId" = \$\{userId\} FOR SHARE$/.test(raws[0]) && !/\$executeRaw|Unsafe\(/.test(server),
    raws.join(" | ")
  );
  const upd = fnBody(server, "updateVisitCore");
  const del = fnBody(server, "deleteVisitCore");
  const ph = fnBody(server, "savePhotoCore");
  check(
    "by source: an edit names its removed photos by id (cleanPhotoIds), locks the visit with the fields' update first and reads the photos inside that transaction; a delete deletes the visit before its photos; an upload checks the visit inside its write's transaction",
    /const removeIds = new Set\(cleanPhotoIds\(remove\)\);/.test(upd) && /prisma\.\$transaction\(async \(tx\) => \{\s*const was = await tx\.locationCheckin\.findFirst\(/.test(upd) && upd.indexOf("tx.locationCheckin.updateMany(") < upd.indexOf("tx.locationPhoto.findMany(") && /const stored = await tx\.locationPhoto\.findMany\(\{ where: \{ userId, checkinId: id, kind: "full" \}, select: \{ id: true, ord: true \} \}\);/.test(upd) &&
      /\[\s*prisma\.locationCheckin\.deleteMany\(\{ where: \{ userId, id \} \}\),\s*prisma\.locationPhoto\.deleteMany\(\{ where: \{ userId, checkinId: id \} \}\),\s*\]/.test(del) &&
      /prisma\.\$transaction\(async \(tx\) => \{\s*const locked = await tx\.\$queryRaw/.test(ph) && !/locationCheckin\.findFirst/.test(ph) && !/cleanKeepOrds|keepOrds/.test(server)
  );
  const prismaUsers = PLACES_CODE.filter((f) => /from\s+["'](?:\.\/|@\/lib\/)prisma["']/.test(read(f)));
  eq("only the server imports the client", prismaUsers, ["src/lib/places-server.ts"]);
}
{
  const geminiFile = resolve(ROOT, "src/lib/gemini.ts");
  const direct = SRC_FILES.filter((f) => specsOf(readFileSync(f, "utf8")).some((s) => s.spec.startsWith("@google/") || resolveSpec(f, s.spec) === geminiFile));
  check("the walk sees Gemini's importers (life-sizing.ts, roadmap-model.ts among them)", direct.map(rel).includes("src/lib/life-sizing.ts") && direct.map(rel).includes("src/lib/roadmap-model.ts"), direct.map(rel).join(", "));
  const reach = closureOf(PLACES_CODE, true);
  const hit = [...reach.files].filter((f) => f === geminiFile || direct.includes(f)).map(rel);
  const pkg = [...reach.pkgs].filter((p) => p.startsWith("@google/"));
  check("no Gemini module is reachable from Places (not gemini.ts, not any of its importers, not @google/*, not even a type)", hit.length === 0 && pkg.length === 0 && !PLACES_CODE.some((f) => /gemini/i.test(code(read(f)))), [...hit, ...pkg].join(", "));
  eq("places.ts imports only ./fold-text and ./life-day (pure, client-safe)", specsOf(read("src/lib/places.ts")).map((s) => s.spec), ["./fold-text", "./life-day"]);
  eq("fold-text.ts imports nothing", specsOf(read("src/lib/fold-text.ts")).map((s) => s.spec), []);
  eq("places-server.ts imports the same-site test, Prisma, the client, the cache, life-day, the user and places only", specsOf(read("src/lib/places-server.ts")).map((s) => s.spec), ["./same-site", "@prisma/client", "./prisma", "./cache", "./life-day", "./user", "./places"]);
  eq("the actions import refresh, the user, places and places-server only", specsOf(read("src/app/actions/places.ts")).map((s) => s.spec), ["next/cache", "@/lib/user", "@/lib/places", "@/lib/places-server"]);
  const comps = filesUnder(join(ROOT, "src/components/places")).map(rel);
  const stray: string[] = [];
  for (const f of comps) {
    for (const s of specsOf(read(f))) {
      if ((s.spec === "@/lib/places-server" || s.spec === "@/app/actions/places") && s.typeOnly) continue;
      if (s.spec === "next/navigation" && f === "src/components/places/PlacesRoutes.tsx") continue;
      if (!/^(react|next\/link|@\/lib\/places|@\/lib\/life-day|@\/lib\/reach|@\/components\/ui\/[\w-]+|@\/components\/home\/useKeptDraft|\.\/[\w.-]+)$/.test(s.spec)) stray.push(`${f}: ${s.spec}${s.typeOnly ? " (type)" : ""}`);
    }
  }
  check("the components import React, Link, places, life-day, the lost-connection helpers, the kept draft every form uses (it imports only React), the ui kit and each other; the server and the actions only as types; the router only in PlacesRoutes", stray.length === 0, stray.join(", "));
  const routes = ["src/app/places/photo/route.ts", "src/app/places/photo/[id]/route.ts"].map((f) => code(read(f)));
  check(
    "the two route files hand the request to their handler and nothing else (a route file exports its methods and segment config)",
    /export async function POST\(request: Request\): Promise<Response> \{\s*return handlePhotoUpload\(request\);\s*\}/.test(routes[0]) && /const \{ id \} = await params;\s*return handlePhotoGet\(request, id\);/.test(routes[1]) &&
      routes.every((r) => [...r.matchAll(/^export (?:const|async function) (\w+)/gm)].every((m) => ["POST", "GET", "dynamic"].includes(m[1])) && !/console\.|prisma/.test(r))
  );
}
{
  const resetFiles = ["src/app/actions/reset.ts", "src/lib/reset-scopes.ts"].filter((f) => existsSync(resolve(ROOT, f)));
  check("the 'life' reset (and 'everything') leaves visits alone, as it leaves weigh-ins; each is deleted on its own", resetFiles.length === 2 && resetFiles.every((f) => !/locationCheckin|LocationCheckin|locationPhoto|LocationPhoto/.test(read(f))));
  const cache = read("src/lib/cache.ts");
  check("'places' is a cache tag, not one of the shell's (nothing in the shell reads a visit)", /\| "places";/.test(cache) && !(ALL_TAGS as string[]).includes("places"));
  const server = code(read("src/lib/places-server.ts"));
  const writes = ["saveVisitCore", "answerKnown", "updateVisitCore", "deleteVisitCore", "savePhotoCore", "setFavouriteCore"];
  check(
    "the two page reads are cached under 'places' (the list one key a user, a visit one a visit) and every write clears it",
    (server.match(/cached\(`placesView:\$\{userId\}`, \["places"\]/g) ?? []).length === 1 && (server.match(/cached\(`placesVisit:\$\{userId\}:\$\{id\}`, \["places"\]/g) ?? []).length === 1 && writes.every((n) => /invalidate\("places"\)/.test(fnBody(server, n))) && (server.match(/invalidate\("places"\)/g) ?? []).length === 6
  );
  check("Math.random appears in no Places file", PLACES_CODE.every((f) => !/Math\.random/.test(code(read(f)))));
  const save = fnBody(server, "saveVisitCore");
  check(
    "clientId replay, by source: the input checked again, the key read before the create, a hit answered by answerKnown, a lost race read again",
    /const clean = cleanVisitInput\(raw, now\);/.test(save) && /const existing = await findByClientId\(userId, v\.clientId\);\s*if \(existing\) return await answerKnown\(userId, existing, v\);\s*const favourite = await favouriteAt\(prisma, userId, v\.placeKey\);\s*const row = await prisma\.locationCheckin\.create\(/.test(save) && /err\.code === "P2002"/.test(save) && /const again = await findByClientId\(userId, v\.clientId\);/.test(save)
  );
  const consoles = [read("src/lib/places-server.ts"), read("src/app/actions/places.ts")].flatMap((s) => [...code(s).matchAll(/console\.(?:log|info|warn|error|debug)\((`[^`]*`|[^)]*)\)/g)].map((m) => m[1]));
  const loose = consoles.filter((a) => {
    const inter = [...a.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
    return !/^`[^`]*`$/.test(a.trim()) || inter.some((x) => x !== "label" && x !== "placesErrorTag(err)");
  });
  check(`every log line in the server and the actions says a label and the error's tag only (${consoles.length} lines)`, consoles.length >= 4 && loose.length === 0, loose.join(" | "));
  const compLogs = filesUnder(join(ROOT, "src/components/places")).filter((f) => /console\./.test(code(readFileSync(f, "utf8"))));
  check("no Places component logs anything", compLogs.length === 0, compLogs.map(rel).join(", "));
}

// ── §8 The migration and the schema ───────────────────────────────────────
console.log("— migration");
{
  const NAME = "20270105000000_place_checkins";
  const path = `prisma/migrations/${NAME}/migration.sql`;
  const sql = existsSync(resolve(ROOT, path)) ? read(path) : "";
  check("the migration is there, hand-authored (no CR in it)", sql.length > 0 && !readFileSync(resolve(ROOT, path), "utf8").includes("\r"));
  check("its name avoids the words other checks reserve (health, ingest, hc_, connect, audit, mobile, roadmap)", !/health|ingest|hc_|connect|audit|mobile|roadmap/i.test(NAME));
  const newest = readdirSync(join(ROOT, "prisma/migrations")).filter((d) => /^\d{14}_/.test(d)).sort();
  check("it follows strength_sets directly", newest[newest.indexOf(NAME) - 1] === "20270104000000_strength_sets", newest.slice(-3).join(", "));
  const header = sql.split("\n").filter((l) => l.startsWith("--")).join("\n");
  check(
    "the header says what it adds, that it is additive only, the target ref (never XTNL_thesis), the apply commands, that the code tolerates its absence, and that a record pays nothing",
    /Additive only/.test(header) && /xvlkujmtdcpaoxdftgpl/.test(header) && /never XTNL_thesis/.test(header) && /migrate status/.test(header) && header.includes(`prisma db execute --file prisma/migrations/${NAME}/migration.sql --schema prisma/schema.prisma`) &&
      header.includes(`migrate resolve --applied ${NAME}`) && /P2021\/42P01/.test(header) && /isMissingPlacesTable/.test(header) && /A record, never a reward/.test(header) && /GPS/.test(header)
  );
  const body = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  const stmts = body.split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  check("one transaction: BEGIN first, COMMIT last, once each", stmts[0] === "BEGIN" && stmts[stmts.length - 1] === "COMMIT" && stmts.filter((s) => s === "BEGIN").length === 1 && stmts.filter((s) => s === "COMMIT").length === 1);
  const SHAPES = [/^BEGIN$/, /^COMMIT$/, /^CREATE TABLE "public"\."(LocationCheckin|LocationPhoto)" \(/, /^ALTER TABLE "public"\."(LocationCheckin|LocationPhoto)" ADD CONSTRAINT "\1_\w+_check" CHECK \(/, /^CREATE (UNIQUE )?INDEX "(LocationCheckin|LocationPhoto)_\w+" ON "public"\."\2"\(/];
  const odd = stmts.filter((s) => !SHAPES.some((re) => re.test(s)));
  check("additive only: two new tables, their named CHECKs and their indexes; an ALTER only on a table it creates", odd.length === 0 && stmts.filter((s) => s.startsWith("CREATE TABLE")).length === 2, odd.join(" | "));
  check("no DROP, TRUNCATE, DELETE, UPDATE, RENAME, INSERT, GRANT, ALTER COLUMN or foreign key anywhere", !/\b(DROP|TRUNCATE|DELETE|UPDATE|RENAME|INSERT|GRANT|REVOKE|ALTER COLUMN|REFERENCES|FOREIGN KEY)\b/.test(body));
  const q = (xs: readonly string[]) => xs.map((x) => `'${x}'`).join(", ");
  const want: Record<string, string> = {
    LocationCheckin_placeName_check: `char_length("placeName") BETWEEN 1 AND ${NAME_MAX}`,
    LocationCheckin_placeKey_check: `char_length("placeKey") BETWEEN 1 AND ${KEY_MAX}`,
    LocationCheckin_address_check: `"address" IS NULL OR char_length("address") BETWEEN 1 AND ${ADDRESS_MAX}`,
    LocationCheckin_lat_check: `"lat" IS NULL OR "lat" BETWEEN -90 AND 90`,
    LocationCheckin_lng_check: `"lng" IS NULL OR "lng" BETWEEN -180 AND 180`,
    LocationCheckin_accuracyM_check: `"accuracyM" IS NULL OR "accuracyM" BETWEEN 0 AND ${ACCURACY_MAX}`,
    LocationCheckin_location_check: `(("lat" IS NULL) = ("lng" IS NULL)) AND ("accuracyM" IS NULL OR "lat" IS NOT NULL)`,
    ...Object.fromEntries(KIND_RATINGS.restaurant.map((k) => [`LocationCheckin_${k}_check`, `"${k}" IS NULL OR "${k}" BETWEEN 1 AND ${RATING_MAX}`])),
    LocationCheckin_summary_check: `"summary" IS NULL OR char_length("summary") BETWEEN 1 AND ${SUMMARY_MAX}`,
    LocationCheckin_clientId_check: `char_length("clientId") BETWEEN 1 AND 64`,
    LocationPhoto_ord_check: `"ord" BETWEEN 0 AND ${PHOTOS_MAX - 1}`,
    LocationPhoto_kind_check: `"kind" IN (${q(PHOTO_KINDS)})`,
    LocationPhoto_mime_check: `"mime" IN (${q(PHOTO_MIMES)})`,
    LocationPhoto_width_check: `"width" BETWEEN 1 AND ${FULL_EDGE}`,
    LocationPhoto_height_check: `"height" BETWEEN 1 AND ${FULL_EDGE}`,
    LocationPhoto_thumb_check: `"kind" = 'full' OR ("width" <= ${THUMB_EDGE} AND "height" <= ${THUMB_EDGE})`,
    LocationPhoto_sizeBytes_check: `"sizeBytes" BETWEEN 1 AND ${FULL_MAX_BYTES} AND "sizeBytes" = octet_length("bytes")`,
    LocationPhoto_thumbSize_check: `"kind" = 'full' OR "sizeBytes" <= ${THUMB_MAX_BYTES}`,
  };
  const named = [...body.matchAll(/ADD CONSTRAINT "(\w+)" CHECK \((.*)\);/g)].map((m) => [m[1], m[2]] as const);
  eq(`${Object.keys(want).length} named CHECKs, each the rule places.ts holds (the lengths, the ratings, the location, the photo's place, kinds, types, edges and caps)`, Object.fromEntries(named), want);
  check("every CHECK is a named constraint (none inline in a CREATE TABLE), and the header names each one", (body.match(/\bCHECK \(/g) ?? []).length === Object.keys(want).length && Object.keys(want).every((n) => header.includes(n)));
  check(
    "the columns: cuid TEXT ids, a life day DATE, timestamptz(3) instants, SMALLINT ratings and places, DOUBLE PRECISION coordinates, BYTEA bytes, clientId NOT NULL",
    /"id" TEXT NOT NULL/.test(body) && /"day" DATE NOT NULL/.test(body) && /"visitedAt" TIMESTAMPTZ\(3\) NOT NULL/.test(body) && /"createdAt" TIMESTAMPTZ\(3\) NOT NULL DEFAULT CURRENT_TIMESTAMP/.test(body) && /"updatedAt" TIMESTAMPTZ\(3\) NOT NULL/.test(body) &&
      KIND_RATINGS.restaurant.every((k) => new RegExp(`"${k}" SMALLINT,`).test(body)) && /"lat" DOUBLE PRECISION,/.test(body) && /"lng" DOUBLE PRECISION,/.test(body) && /"bytes" BYTEA NOT NULL/.test(body) && /"ord" SMALLINT NOT NULL/.test(body) && /"clientId" TEXT NOT NULL/.test(body) && !/TIMESTAMP\(3\)|TIMESTAMP NOT|"\w+" TIMESTAMP,/.test(body)
  );
  check(
    "the replay key is unique (userId, clientId); one photo of each size in each place (checkinId, ord, kind); the reads indexed",
    /CREATE UNIQUE INDEX "LocationCheckin_userId_clientId_key" ON "public"\."LocationCheckin"\("userId", "clientId"\)/.test(body) && /CREATE UNIQUE INDEX "LocationPhoto_checkinId_ord_kind_key" ON "public"\."LocationPhoto"\("checkinId", "ord", "kind"\)/.test(body) &&
      /CREATE INDEX "LocationCheckin_userId_visitedAt_idx" ON "public"\."LocationCheckin"\("userId", "visitedAt"\)/.test(body) && /CREATE INDEX "LocationCheckin_userId_placeKey_idx" ON "public"\."LocationCheckin"\("userId", "placeKey"\)/.test(body) && /CREATE INDEX "LocationPhoto_userId_kind_idx" ON "public"\."LocationPhoto"\("userId", "kind"\)/.test(body)
  );
  const KINDS = "20270109000000_place_kinds";
  {
    const file = `prisma/migrations/${KINDS}/migration.sql`;
    const text = read(file);
    const head = text.split("\n").filter((l) => l.startsWith("--")).join("\n");
    const code = text.split("\n").filter((l) => !l.startsWith("--")).join("\n");
    const parts = code.split(";").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
    const allowed = [/^BEGIN$/, /^COMMIT$/, /^ALTER TABLE "public"\."LocationCheckin" ADD COLUMN "(kind|tags|favourite|view|calm|access|worth|editedAt)" /, /^ALTER TABLE "public"\."LocationCheckin" ADD CONSTRAINT "LocationCheckin_(kind|tags|view|calm|access|worth)_check" CHECK \(/];
    check(
      "place_kinds: one transaction that only adds columns and their named CHECKs (no CR; nothing dropped, changed or filled in), for this project only",
      !readFileSync(resolve(ROOT, file), "utf8").includes("\r") && parts[0] === "BEGIN" && parts[parts.length - 1] === "COMMIT" && parts.every((x) => allowed.some((re) => re.test(x))) && !/\b(DROP|TRUNCATE|DELETE|UPDATE|RENAME|INSERT|ALTER COLUMN)\b/.test(code) &&
        /xvlkujmtdcpaoxdftgpl/.test(head) && /never XTNL_thesis/.test(head) && /Additive only/.test(head) && /A record, never a reward/.test(head),
      parts.filter((x) => !allowed.some((re) => re.test(x))).join(" | ")
    );
    eq(
      "…its CHECKs are the rules places.ts holds (the kinds, the most tags, a scenery's ratings)",
      Object.fromEntries([...code.matchAll(/ADD CONSTRAINT "(\w+)" CHECK \((.*)\);/g)].map((m) => [m[1], m[2]])),
      {
        LocationCheckin_kind_check: `"kind" IS NULL OR "kind" IN (${q(PLACE_KINDS)})`,
        LocationCheckin_tags_check: `cardinality("tags") <= ${TAGS_MAX}`,
        ...Object.fromEntries(KIND_RATINGS.scenery.map((k) => [`LocationCheckin_${k}_check`, `"${k}" IS NULL OR "${k}" BETWEEN 1 AND ${RATING_MAX}`])),
      }
    );
  }
  const others = readdirSync(join(ROOT, "prisma/migrations")).filter((d) => d !== NAME && d !== KINDS && existsSync(join(ROOT, "prisma/migrations", d, "migration.sql")));
  const touching = others.filter((d) => /"LocationCheckin"|"LocationPhoto"/.test(read(`prisma/migrations/${d}/migration.sql`)));
  check(`no migration but those two touches the two tables (${others.length} others read)`, touching.length === 0 && others.length > 30, touching.join(", "));
  const schema = read("prisma/schema.prisma");
  const model = (n: string) => new RegExp(`\\nmodel ${n} \\{([\\s\\S]*?)\\n\\}`).exec(schema)?.[1] ?? "";
  const fieldsOf = (b: string) => b.split("\n").map((l) => /^\s+(\w+)\s+\S/.exec(l)?.[1]).filter((x): x is string => !!x && !x.startsWith("@@"));
  const ck = model("LocationCheckin");
  const ph = model("LocationPhoto");
  eq("schema: LocationCheckin's columns, as the two migrations make them", fieldsOf(ck), ["id", "userId", "placeName", "placeKey", "address", "lat", "lng", "accuracyM", "visitedAt", "day", "service", "food", "premises", "parking", "view", "calm", "access", "worth", "kind", "tags", "favourite", "summary", "editedAt", "clientId", "createdAt", "updatedAt"]);
  eq("schema: LocationPhoto's columns", fieldsOf(ph), ["id", "userId", "checkinId", "ord", "kind", "mime", "width", "height", "bytes", "sizeBytes", "createdAt"]);
  check(
    "schema: the types (cuid ids, Timestamptz(3), Date, SmallInt ratings, Float coordinates, Bytes), the unique keys and indexes, no relation, the public schema",
    /\n\s+id\s+String\s+@id @default\(cuid\(\)\)/.test(ck) && /\n\s+visitedAt\s+DateTime\s+@db\.Timestamptz\(3\)/.test(ck) && /\n\s+day\s+DateTime\s+@db\.Date/.test(ck) && RATING_KEYS.every((k) => new RegExp(`\\n\\s+${k}\\s+Int\\?\\s+@db\\.SmallInt`).test(ck)) &&
      /\n\s+lat\s+Float\?/.test(ck) && /\n\s+bytes\s+Bytes\n/.test(ph) && /@@unique\(\[userId, clientId\]\)/.test(ck) && /@@index\(\[userId, visitedAt\]\)/.test(ck) && /@@index\(\[userId, placeKey\]\)/.test(ck) && /@@unique\(\[checkinId, ord, kind\]\)/.test(ph) && /@@index\(\[userId, kind\]\)/.test(ph) &&
      !/@relation/.test(ck + ph) && /@@schema\("public"\)/.test(ck) && /@@schema\("public"\)/.test(ph)
  );
  const doc = schema.slice(schema.indexOf("// ── Places:"), schema.indexOf("\nmodel LocationPhoto {"));
  check("schema: the models' comments name every CHECK Prisma 6 can't declare", Object.keys(want).every((n) => doc.includes(n)), Object.keys(want).filter((n) => !doc.includes(n)).join(", "));
}

// ── §9 The UI ─────────────────────────────────────────────────────────────
console.log("— the UI");
const FAKE_CALLS: string[] = [];
const FAKE: VisitFormActions = {
  saveVisit: async () => {
    FAKE_CALLS.push("saveVisit");
    return { ok: true, value: { id: "x", replay: false, photoCount: 0 } };
  },
  updateVisit: async () => {
    FAKE_CALLS.push("updateVisit");
    return { ok: true, value: { id: "x", replay: false, photoCount: 0 } };
  },
};
const noop = () => {};
const FAKE_FAVOURITE: SetFavourite = async (_id, on) => ({ ok: true, value: { favourite: on } });
const FAKE_DELETE: DeleteVisit = async () => ({ ok: true, value: { deleted: 1 } });
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
const textOf = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const CSS = read("src/components/places/places.css");
interface Rule {
  selector: string;
  body: string;
  at: string[];
}
function cssRules(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Rule[] = [];
  const walk = (s: string, at: string[]) => {
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf("{", i);
      if (open < 0) break;
      const head = s.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < s.length && depth > 0) {
        if (s[j] === "{") depth++;
        else if (s[j] === "}") depth--;
        j++;
      }
      const inner = s.slice(open + 1, j - 1);
      if (head.startsWith("@media") || head.startsWith("@layer") || head.startsWith("@supports")) walk(inner, [...at, head]);
      else out.push({ selector: head.replace(/^.*;\s*/, ""), body: inner, at });
      i = j;
    }
  };
  walk(src, []);
  return out;
}
const RULES = cssRules(CSS);
const bodyOf = (sel: string) => RULES.filter((r) => r.selector.split(",").map((x) => x.trim()).includes(sel)).map((r) => r.body).join(";");
const px = (b: string, prop: string) => Number(new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([\\d.]+)px`).exec(b)?.[1] ?? 0);
{
  // The star groups.
  const star = html(createElement(StarInput, { name: "food", label: "Food", value: 3, onChange: noop }));
  const radios = [...star.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map((m) => m[0]);
  const names = new Set(radios.map((r) => /name="([^"]+)"/.exec(r)?.[1]));
  const head = /<p id="([^"]+)" class="pl-rate-h">/.exec(star)?.[1];
  check(
    "a rating is an accessible radio group: role radiogroup named by its visible heading, six native radios under one name (one Tab stop, the arrows move), Not rated first",
    /role="radiogroup"/.test(star) && !!head && star.includes(`aria-labelledby="${head}"`) && radios.length === 6 && names.size === 1 && /value="0"/.test(radios[0]) && radios.slice(1).every((r, i) => r.includes(`value="${i + 1}"`))
  );
  check("…each star named '1 star' … '5 stars'; the chosen one checked; the stars up to it filled; Not rated says so in words", ["1 star", "2 stars", "3 stars", "4 stars", "5 stars"].every((n) => star.includes(`<span class="sr-only">${n}</span>`)) && radios.filter((r) => /checked=""/.test(r)).length === 1 && radios.some((r) => /checked=""/.test(r) && /value="3"/.test(r)) && (star.match(/class="pl-star" data-on=""/g) ?? []).length === 3 && star.includes(NOT_RATED));
  const none = html(createElement(StarInput, { name: "parking", label: "Parking", value: null, onChange: noop }));
  check("…with no rating, Not rated is the checked radio and no star is filled", /<input [^>]*checked="" value="0"\/>|<input [^>]*value="0" checked=""\/>/.test(none) && !/data-on/.test(none) && textOf(none).includes("Parking · Not rated"));
  check("44 px targets: every star and Not rated (and a 28 px star inside), every Remove, Add, the group toggle, the map link, More; rows at least 44", px(bodyOf(".pl-star"), "width") >= 44 && px(bodyOf(".pl-star"), "height") >= 44 && px(bodyOf(".pl-none"), "min-height") >= 44 && px(bodyOf(".pl-tile .pl-remove"), "width") >= 44 && px(bodyOf(".pl-tile .pl-remove"), "height") >= 44 && px(bodyOf(".pl-add"), "min-height") >= 44 && px(bodyOf(".pl-toggle"), "min-height") >= 44 && px(bodyOf(".pl-row"), "min-height") >= 44 && px(bodyOf(".pl-input"), "min-height") >= 44 && px(bodyOf(".pl-chip"), "min-height") >= 44 && px(bodyOf(".pl-more > summary"), "min-height") >= 44);
  check("five stars fit 344: the larger ones of the rating asked first are 5 × 52 = 260 px, inside the page's 296", 5 * px(bodyOf(".pl-rate-lead .pl-star"), "width") <= 296 && px(bodyOf(".pl-rate-lead .pl-star"), "height") >= 44);
  check(
    "with nothing rated the keyboard still has somewhere to land: Not rated is not drawn, so its ring goes around the stars",
    /class="pl-none pl-none-off"/.test(none) && !/class="pl-none pl-none-off"/.test(star) && /outline:\s*2px solid var\(--focus\)/.test(bodyOf(".pl-rate:has(.pl-none-off input:focus-visible) .pl-rate-stars"))
  );
  check("inputs are 16 px at every width (the phone never zooms): .pl-input sets 16 px and nothing makes it smaller", /font:\s*500 16px/.test(bodyOf(".pl-input")) && !RULES.some((r) => /pl-input/.test(r.selector) && /font(?:-size)?\s*:[^;]*\b(1[0-5]|[0-9])px/.test(r.body)));
  const sizes = [...CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/font(?:-size)?\s*:\s*(?:\d{3}\s+)?(?:italic\s+)?([\d.]+)px/g)].map((m) => Number(m[1]));
  check(`the 12 px floor: every font size in places.css is 12 px or more (${sizes.length} sizes)`, sizes.length > 10 && sizes.every((s) => s >= 12), sizes.filter((s) => s < 12).join(", "));
  const raw = CSS.replace(/\/\*[\s\S]*?\*\//g, "");
  check("tokens only: no hex, rgb(), hsl() or named colour in places.css (no new colour)", !/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(|:\s*(white|black|red|green|blue|gold|orange)\b/i.test(raw));
  const invalidRule = '.pl-input[aria-invalid="true"] { border-color: var(--owed); }';
  check(
    "no hue says anything about a visit: never --owed, --kept, --warn, --held, --must or a currency's colour, but for the border of an input that is missing its value (its line says so in words)",
    raw.split(invalidRule).length === 2 && !/--(owed|kept|warn|held|must|habit|xp|pts|mp)\b/.test(raw.replace(invalidRule, ""))
  );
  const shown = (sel: string, mouse: boolean) => {
    const own = RULES.filter((r) => r.selector === sel && r.at.some((a) => /@media/.test(a)) === mouse && (!mouse || r.at.some((a) => /@media \(hover: hover\) and \(pointer: fine\)/.test(a))));
    return own.map((r) => /display:\s*([\w-]+)/.exec(r.body)?.[1] ?? "").filter(Boolean).join();
  };
  eq(
    "one map link is drawn, never both and never neither: a phone the geo: one, a mouse the web one (display: none on the other, so Tab never reaches it)",
    [shown("a.pl-geo", false), shown("a.pl-web", false), shown("a.pl-geo", true), shown("a.pl-web", true)],
    ["", "none", "none", "inline-flex"]
  );
  const foot = bodyOf(".pl-foot");
  check(
    "Save stays in reach: the foot is sticky over the tab bar and the phone's own edge, a focused field stops clear of it, and from 600 (no tab bar) it sits at the bottom",
    /position:\s*sticky/.test(foot) && /bottom:\s*calc\(var\(--tabbar-h\) \+ 8px \+ env\(safe-area-inset-bottom\)\)/.test(foot) && RULES.some((r) => r.selector === "html:has(.pl-foot)" && r.at.every((a) => !/@media/.test(a)) && /scroll-padding-bottom/.test(r.body)) &&
      RULES.some((r) => r.selector === ".pl-foot" && r.at.some((a) => /min-width: 600px/.test(a)) && /bottom:\s*12px/.test(r.body)) && /\.app:has\(\.pl-foot\) nav\.tabbar::before \{ content: none; \}/.test(read("src/components/shell/chrome.css"))
  );
  const dock = RULES.filter((r) => r.selector === ".app:has(.pl-foot) ~ .dock");
  eq(
    "a toast rises over Save, never on it: 72 px clears its 8 (or 12) + 48 px, over the tab bar on a phone, and a Seal's card still stands over the toast",
    dock.map((r) => [r.at.some((a) => /min-width: 600px/.test(a)), /bottom:\s*([^;]+)/.exec(r.body)?.[1].trim()]),
    [
      [false, "calc(var(--tabbar-h) + 72px + env(safe-area-inset-bottom) + var(--dock-lift, 0px))"],
      [true, "calc(72px + var(--dock-lift, 0px))"],
    ]
  );
  check("a line drawn over a picture has its own backing", /background:\s*var\(--overlay\)/.test(bodyOf(".pl-tile img + .pl-tile-note > span")) && !/background/.test(bodyOf(".pl-tile-note")));
  check("nothing animates: no keyframes, animation or transition", !/@keyframes|animation|transition/.test(raw));
  check("in @layer components after the layer order; every class namespaced pl-", raw.trimStart().startsWith("@layer theme, base, components, art, effects, utilities;") && /@layer components \{/.test(raw) && [...raw.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].every((m) => m[1].startsWith("pl-") || ["btn", "i", "card", "app", "dock"].includes(m[1])));
  const pages = ["src/app/places/page.tsx", "src/app/places/new/page.tsx", "src/app/places/[id]/page.tsx", "src/app/places/[id]/edit/page.tsx", "src/app/dev/style/places/page.tsx"];
  check("the sheet is imported by the pages that draw it, never by a component (so the checks can render them)", pages.every((p) => read(p).includes('import "@/components/places/places.css";')) && filesUnder(join(ROOT, "src/components/places")).every((f) => !/\.css["']/.test(readFileSync(f, "utf8"))));
  check("every page reads the user's rows at request time (force-dynamic) and the routes too", [...pages.slice(0, 4), "src/app/places/photo/route.ts", "src/app/places/photo/[id]/route.ts"].every((p) => /export const dynamic = "force-dynamic";/.test(read(p))));
}
{
  // Location only on its tap; no EXIF passthrough; the two file inputs.
  const form = code(read("src/components/places/PlaceForm.tsx"));
  const loc = code(read("src/components/places/locate.ts"));
  const after = code(read("src/components/places/VisitAfter.tsx"));
  const geoFiles = SRC_FILES.filter((f) => /\bgeolocation\b/.test(code(readFileSync(f, "utf8")))).map(rel);
  check(
    // One place asks (locate.ts), for the two taps there are: the form's, and Add it on a visit saved without its pin.
    "a location only on a tap: the one geolocation call is getCurrentPosition inside whereNow(), which only locate() (Pin where I am) and add() (Add it) call; no watchPosition, no effect asks, no other file asks",
    same(geoFiles, ["src/components/places/locate.ts"]) && (loc.match(/getCurrentPosition\(/g) ?? []).length === 1 && !/watchPosition/.test(loc) && same(SRC_FILES.filter((f) => /\bwhereNow\(/.test(code(readFileSync(f, "utf8")))).map(rel).sort(), ["src/components/places/PlaceForm.tsx", "src/components/places/VisitAfter.tsx", "src/components/places/locate.ts"]) &&
      (form.match(/whereNow\(/g) ?? []).length === 1 && /function locate\(\) \{\s*const no = \+\+lookNo\.current;\s*pinCut\.current = false;\s*setLocLine\(LOCATING\);\s*whereNow\(/.test(form) && (form.match(/\blocate\b/g) ?? []).length === 3 && /onClick=\{locate\}/.test(form) &&
      (after.match(/whereNow\(/g) ?? []).length === 1 && /function add\(\) \{[^}]*whereNow\(/.test(after) && /onClick=\{add\}/.test(after) && !/useEffect\([^)]*(?:locate|whereNow|add)\(/.test(form + after),
    JSON.stringify([geoFiles, (form.match(/\blocate\b/g) ?? []).length])
  );
  const up = code(read("src/components/places/upload.ts"));
  const encSrc = code(read("src/components/places/photo-encode.ts"));
  const picker = code(read("src/components/places/PhotoPicker.tsx"));
  check(
    "no EXIF passthrough: the upload sends only the two blobs the canvas made (never a picked File), and the encoder re-encodes from canvas pixels as JPEG, the orientation applied by the browser's decode",
    (up.match(/form\.append\(/g) ?? []).length === 4 && /form\.append\("full", photo\.full\.blob, "photo\.jpg"\)/.test(up) && /form\.append\("thumb", photo\.thumb\.blob, "thumb\.jpg"\)/.test(up) && !/\bFile\b|\.files\b/.test(up) &&
      /canvas\.toBlob\(\(b\) => resolve\(b\), "image\/jpeg", quality\)/.test(encSrc) && /imageOrientation: "from-image"/.test(encSrc) && /ctx\.drawImage\(src, 0, 0, size\.width, size\.height\)/.test(encSrc) && /res = await encode\(t\.file\);/.test(picker) && !/upload\([^)]*file/i.test(form)
  );
  check(
    "the browser's caps match the server's: the encoder draws inside FULL_EDGE and THUMB_EDGE at JPEG_QUALITY and THUMB_QUALITY, under FULL_MAX_BYTES and THUMB_MAX_BYTES",
    /encodeWithin\(decoded\.source, decoded\.width, decoded\.height, FULL_EDGE, JPEG_QUALITY, FULL_MAX_BYTES\)/.test(encSrc) && /encodeWithin\(decoded\.source, decoded\.width, decoded\.height, THUMB_EDGE, THUMB_QUALITY, THUMB_MAX_BYTES\)/.test(encSrc)
  );
  const inputs = [...picker.matchAll(/<input type="file"[^>]*\/>/g)].map((m) => m[0]);
  check(
    'the photo inputs: <input type="file" accept="image/*" capture="environment" multiple> (Take a photo) and the same without capture (Choose photos: the gallery), each visually hidden under a 44 px label',
    inputs.length === 2 && /accept="image\/\*" capture="environment" multiple className="sr-only"/.test(inputs[0]) && /accept="image\/\*" multiple className="sr-only"/.test(inputs[1]) && !/capture/.test(inputs[1])
  );
  const fd = code(read("src/components/places/PlaceForm.tsx"));
  // The key is made at the first photo too: its photos are kept under it.
  check("one clientId per check-in: made at its first photo or its first Save, sent again on a retry", (fd.match(/clientId\.current \?\?= newClientId\(\);/g) ?? []).length === 2 && fd.split("newClientId()").length - 1 === 2 && /export function newClientId\(\): string/.test(code(read("src/components/places/client-id.ts"))));
  check("a photo's place is fixed at its first send, so a retry replaces it rather than adding one", /let ord = it\.ord;\s*if \(ord === null\)/.test(fd) && /photos\.patch\(p\.key, \{ status: "uploading", ord: p\.ord \}\);/.test(fd) && fd.indexOf("keepLeft();") < fd.indexOf("res = await upload(visit, p.ord, p.photo);"));
  const comps = filesUnder(join(ROOT, "src/components/places")).filter((f) => !f.endsWith("PlacesRoutes.tsx") && !f.endsWith("upload.ts"));
  check("no Places component touches a URL (no router, search params, location or fetch) but the two that must: the routes' binding and the upload", comps.every((f) => !/useRouter|useSearchParams|URLSearchParams|window\.location|\bfetch\(|history\.(push|replace)State/.test(code(readFileSync(f, "utf8")))), comps.filter((f) => /useRouter|\bfetch\(/.test(code(readFileSync(f, "utf8")))).map(rel).join(", "));
}
{
  // The form.
  const empty = html(createElement(PlaceForm, { mode: "new", draft: blankDraft(PLACES_FIXTURE_NOW), actions: FAKE, onDone: noop, cancelHref: "/places", knownPlaces: ["Café Lumen"] }));
  const field = (name: string) => new RegExp(`<(?:input|textarea)[^>]*name="${name}"[^>]*>`).exec(empty)?.[0] ?? "";
  check(
    "the empty form: Place (required, at most 80), Address (optional, 160), When (a date and time, now), Comment (280), the kind of place and its four ratings, Pin where I am, the photo inputs, Save",
    /required=""/.test(field("placeName")) && /maxLength="80"/.test(field("placeName")) && /maxLength="160"/.test(field("placeAddress")) && /type="datetime-local"[^>]*value="2026-11-01T12:30"/.test(field("visitedLocal")) && /maxLength="280"/.test(field("summary")) &&
      (empty.match(/role="radiogroup"/g) ?? []).length === 5 && /name="placeTag"/.test(empty) && ["Service", "Food", "Premises", "Parking"].every((l) => empty.includes(`${l}<span`)) && textOf(empty).includes("Pin where I am") && (empty.match(/type="file"/g) ?? []).length === 2 && textOf(empty).includes("Save check-in") && !/\d+\/280/.test(textOf(empty)),
    textOf(empty).slice(0, 400)
  );
  // The browser's own list (a datalist) went: "Been before" offers the names under the field, where the thumb is.
  check("…no location until the tap, no overall of nothing, and nothing offered before two letters", !/<datalist|Been before/.test(empty) && !/within \d+ m/.test(empty) && !textOf(empty).includes("Overall"));
  {
    const names = ["Café Lumen", "Harbour Fish Bar", "Lumen Books", "Northside Pool", "Old Lumen", "The Harbour Room"];
    eq("Been before: from two letters, a name that starts with them, then a word that does, accents and case folded, at most three", [beenBeforeOf(names, "l"), beenBeforeOf(names, "lu"), beenBeforeOf(names, "HARB"), beenBeforeOf(names, "cafe")], [[], ["Lumen Books", "Café Lumen", "Old Lumen"], ["Harbour Fish Bar", "The Harbour Room"], ["Café Lumen"]]);
    eq("…a letter wrong still finds it; a name typed in full, or nothing like any, offers nothing", [beenBeforeOf(names, "norhtside"), beenBeforeOf(names, "cafe  lumen"), beenBeforeOf(names, "zoo")], [["Northside Pool"], [], []]);
    const typing = html(createElement(PlaceForm, { mode: "new", draft: { ...blankDraft(PLACES_FIXTURE_NOW), placeName: "lum" }, actions: FAKE, onDone: noop, cancelHref: "/places", knownPlaces: names }));
    check("…as buttons of 44 under the name, in a group of that name; an Edit offers none", /role="group" aria-labelledby="([^"]+)"><p id="\1" class="t-meta pl-note">Been before<\/p><div class="pl-chips"><button type="button" class="pl-chip">Lumen Books<\/button>/.test(typing) && !html(createElement(PlaceForm, { mode: "edit", visitId: "v", draft: { ...blankDraft(PLACES_FIXTURE_NOW), placeName: "lum" }, actions: FAKE, onDone: noop, cancelHref: "/places", knownPlaces: names })).includes("Been before"));
  }
  {
    const order = ['type="file"', 'name="placeName"', 'data-rating="food"', 'name="summary"', 'name="placeTag"', 'aria-label="What sort of place"', 'name="visitedLocal"', "Pin where I am", "<details", 'name="placeAddress"', 'data-rating="service"', 'data-rating="premises"', 'data-rating="parking"', "</details>", "pl-foot", "Save check-in"].map((x) => empty.indexOf(x));
    check("…in the order it is done: the photo, the name, one row of stars, a line, tags, the kind, when, the pin; the address and the other ratings folded under More; then Save", order.every((n, i) => n > (order[i - 1] ?? -1)), order.join(", "));
    check("…More is closed on a new check-in", /<details class="pl-more"><summary>/.test(empty) && textOf(empty).includes("More Address, other ratings"));
    check("…'Not rated' is seen once a row, never twice: beside the name, and to a screen reader on its radio", (empty.match(/<span class="sr-only">Not rated<\/span>/g) ?? []).length === 4 && (textOf(empty).match(/· Not rated/g) ?? []).length === 4);
    const long = html(createElement(PlaceForm, { mode: "new", draft: { ...blankDraft(PLACES_FIXTURE_NOW), summary: "x".repeat(COUNT_FROM) }, actions: FAKE, onDone: noop, cancelHref: "/places" }));
    check("…the comment's count comes only near its end, and the field is then described by it", textOf(long).includes(`${COUNT_FROM}/280`) && /name="summary"[^>]*aria-describedby="[^"]*-count"/.test(long) && !/name="summary"[^>]*aria-describedby/.test(empty));
  }
  {
    // Enter never saves: the keyboard's Next moves on, and only the Save button's click saves.
    const src = code(read("src/components/places/PlaceForm.tsx"));
    const nextInputs = [...src.matchAll(/<input\b[\s\S]*?\/>/g)].map((m) => m[0]).filter((i) => /enterKeyHint="next"/.test(i));
    const moves = nextInputs.map((i) => /onKeyDown=\{enterMovesTo\(`\$\{id\}-(\w+)`\)\}/.exec(i)?.[1] ?? null);
    check(
      "Enter never saves a half-filled check-in: every input with enterKeyHint=\"next\" (Place, Address) has an Enter onKeyDown that moves focus on (the stars, so none are passed over; the ratings under Address), skipping an IME's Enter",
      nextInputs.length === 2 && same(moves, ["stars", "rest"]) && /if \(e\.key !== "Enter" \|\| e\.nativeEvent\.isComposing\) return;\s*e\.preventDefault\(\);\s*document\.getElementById\(nextId\)\?\.focus\(\);/.test(src) && /focusId=\{`\$\{id\}-stars`\}/.test(src) && /focusId=\{i === 0 \? `\$\{id\}-rest` : undefined\}/.test(src) && /<input type="radio" id="[^"]*-stars" class="sr-only" name="food-[^"]*" value="0" checked=""\/?>|<input type="radio" id="[^"]*-stars"[^>]*checked=""[^>]*value="0"/.test(empty),
      JSON.stringify(moves)
    );
    check(
      "…the form's submit only cancels (an implicit submit never calls save); Save is a type=\"button\" whose click saves; no submit button anywhere",
      /<form className="pl-form" onSubmit=\{\(e\) => e\.preventDefault\(\)\}/.test(src) && /<Button type="button" variant="primary" size="lg" onMouseDown=\{stay\} onClick=\{\(\) => void save\(\)\} disabled=\{locked\}>/.test(src) && !/type="submit"/.test(src) && !/onSubmit=\{save\}/.test(src) && /async function save\(\) \{/.test(src) && !/type="submit"/.test(empty)
    );
    check("…the client's own 'Name the place' test removes the invisible characters first, as the server's does", /if \(!stripInvisible\(placeName\)\.trim\(\)\) \{/.test(src));
    check(
      "the address field never invites the browser's own address: autocomplete off, named placeAddress, no street-address, address-*, shipping or billing token",
      /autoComplete="off"/.test(field("placeAddress")) && !/autoComplete="(?:street-address|address-|shipping|billing)/i.test(read("src/components/places/PlaceForm.tsx")) && !/name="address"/.test(empty)
    );
  }
  const filled = html(createElement(PlaceForm, { mode: "edit", visitId: LUMEN_LATEST.id, draft: draftOfVisit(LUMEN_LATEST, fixturePhotos(LUMEN_LATEST.id, 4)), actions: FAKE, onDone: noop, cancelHref: "/places/x" }));
  check(
    "the filled form (Edit): the visit's fields with More open, its location in words with Remove location, the ratings checked, the overall, four stored photos each with Remove, the inputs closed at four",
    /value="Café Lumen"/.test(filled) && /<details class="pl-more" open="">/.test(filled) && textOf(filled).includes("Pinned within 12 m") && !filled.includes("33.8588") && textOf(filled).includes("Remove location") && (filled.match(/checked=""/g) ?? []).length === 5 && filled.includes('aria-label="Remove the tag coffee"') && textOf(filled).includes("Overall") && textOf(filled).includes("4.3") &&
      [1, 2, 3, 4].every((n) => filled.includes(`aria-label="Remove photo ${n}"`)) && (filled.match(/<input type="file"[^>]*disabled=""/g) ?? []).length === 2 && textOf(filled).includes("Save changes"),
    textOf(filled).slice(0, 300)
  );
  check(
    "…the location line is a flex row: the pin beside its words (one span), never on a line of its own",
    /<p class="pl-loc-line"><svg [^>]*>[\s\S]*?<\/svg><span>Pinned within 12 m<\/span><\/p>/.test(filled) && /display:\s*flex/.test(bodyOf(".pl-loc-line")) && /align-items:\s*center/.test(bodyOf(".pl-loc-line")) && /min-width:\s*0/.test(bodyOf(".pl-loc-line"))
  );
}
{
  // After a write: what Back shows, and a user who has left.
  const routes = code(read("src/components/places/PlacesRoutes.tsx"));
  const after = fnBody(routes, "useAfterWrite");
  check("every write on a page ends in afterWrite (its behaviour is in afterWriteChecks); no page refreshes on its own but Try again", /return \(to\) => afterWrite\(router, to, \(\) => here\.current\);/.test(after) && (routes.match(/router\.(?:refresh|replace|push|back)\(/g) ?? []).length === 1 && /router\.refresh\(\)/.test(fnBody(routes, "RetryLoad")));
  check("a saved form, a cancelled one and a deleted visit all leave the history: Back can't reopen them", !/router\.push\(/.test(routes) && /onDone=\{\(id\) => after\(visitHref\(id\)\)\}/.test(routes) && /onDeleted=\{\(\) => after\(PLACES_PATH\)\}/.test(routes) && /onCancel=\{\(\) => after\(props\.cancelHref\)\}/.test(routes) && /href=\{cancelHref\}\s*replace\s*onNavigate=\{\(e\) => \{\s*if \(keeps && !sent && otherPlace === null\) \{\s*dropDraft\(\);\s*if \(picsKey\.current !== null\) void forgetPhotos\(picsKey\.current\);\s*\}\s*if \(keepsText\) text\.clear\(\);\s*left\.current = true;\s*lookNo\.current\+\+;\s*if \(!onCancel\) return;\s*e\.preventDefault\(\);\s*onCancel\(\);/.test(code(read("src/components/places/PlaceForm.tsx"))));
  check(
    "a user who left while it was sent is never pulled back: the navigation needs the page still there (a ref set by the effect, cleared by its cleanup); the refresh runs either way, and after a photo that didn't send",
    /here\.current = true;\s*return \(\) => \{\s*here\.current = false;/.test(after) && /onUnsent=\{\(\) => after\(null\)\}/.test(routes) && (code(read("src/components/places/PlaceForm.tsx")).match(/setPhase\("unsent"\);\s*onUnsent\?\.\(\);/g) ?? []).length === 2
  );
  check("the list and a visit ask for the new day at 04:00 (Today and Yesterday turn over)", /useDayTurn\(props\.view\.today\)/.test(routes) && /useDayTurn\(props\.detail\.today\)/.test(routes) && /<PlacesListRoute view=\{view\} \/>/.test(read("src/app/places/page.tsx")));
  const at = (phase: "saving" | "sending", photos: typeof UNSENT_PICKS | undefined) =>
    textOf(html(createElement(PlaceForm, { mode: "new", draft: blankDraft(PLACES_FIXTURE_NOW), actions: FAKE, onDone: noop, cancelHref: "/places", initialPhase: phase, initialPhotos: photos })));
  check("no Cancel while a save or a photo is on its way (it would cancel nothing), and a line asks to stay until the photos are sent", !at("saving", undefined).includes("Cancel") && !at("sending", UNSENT_PICKS).includes("Cancel") && at("sending", UNSENT_PICKS).includes(STAY_FOR_PHOTOS));
  check("with no photo nothing speaks of photos being sent", !at("saving", undefined).includes(STAY_FOR_PHOTOS) && !at("saving", undefined).includes("Sending photos") && /if \(photos\.items\.some\([^\n]*\)\) setPhase\("sending"\);/.test(code(read("src/components/places/PlaceForm.tsx"))));
  const retry = createElement("button", null, "Try again");
  const listAt = (k: "list-failed" | "list-not-ready") => html(createElement(PlacesList, { view: LIST_FIXTURES[k], retry }));
  const failedVisit = { ...DETAIL_FIXTURES["visit-not-ready"], failed: true };
  check(
    "a failed read has a Try again to tap (the list, a visit, Edit); one not ready yet has none",
    listAt("list-failed").includes("<button>Try again</button>") && !listAt("list-not-ready").includes("<button>") &&
      html(createElement(VisitDetail, { detail: failedVisit, deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop, retry })).includes("<button>Try again</button>") &&
      !html(createElement(VisitDetail, { detail: DETAIL_FIXTURES["visit-not-ready"], deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop, retry })).includes("<button>") &&
      /\{!detail\.ready && detail\.failed && <RetryLoad \/>\}/.test(read("src/app/places/[id]/edit/page.tsx")) && (routes.match(/retry=\{<RetryLoad \/>\}/g) ?? []).length === 2
  );
}
{
  // The draft kept on the device, on a stand-in for localStorage.
  const store = new Map<string, string>();
  const g = globalThis as unknown as { window?: unknown };
  const hadWindow = "window" in g;
  const realWindow = g.window;
  g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } };
  const KEY = "11111111-2222-4333-8444-555555555555";
  const typed: FormDraft = { placeName: "Café Lumen", address: "", kind: "restaurant", touched: { kind: false, tags: true, address: false }, ratings: { ...NO_RATINGS, service: 4 }, tags: ["coffee"], tagTyped: "sun", summary: "Busy after 10", visitedLocal: null, location: { lat: -33.8, lng: 151.2, accuracyM: 12 }, sentName: null, sentLocal: null, clientId: KEY, photos: 0 };
  const sent: FormDraft = { ...typed, visitedLocal: "2026-11-01T12:30", sentName: "Café Lumen", sentLocal: "2026-11-01T12:30" };
  try {
    writeDraft(typed);
    eq("a half-written check-in survives leaving: the name, ratings and summary come back; the location and the untouched time don't; its key does, for the photos kept under it", readDraft(), { ...typed, location: null });
    writeDraft({ ...typed, placeName: "", summary: "", tags: [], tagTyped: "", ratings: { ...NO_RATINGS }, photos: 2 });
    eq("photos alone make a draft worth keeping: how many there are is kept beside its key, never a photo; without a key there is none to find", [readDraft()?.photos, readDraft()?.clientId, /blob|data:|base64/i.test(store.get(PLACE_DRAFT_KEY) ?? ""), draftFrom({ photos: 2 }), draftFrom({ photos: 90, clientId: KEY })?.photos], [2, KEY, false, null, 4]);
    writeDraft(sent);
    eq("a check-in sent but never answered comes back exactly as sent, with its key, so sending it again answers one visit", readDraft(), sent);
    writeDraft({ ...sent, visitedLocal: "2026-11-02T09:00" });
    eq("…and once its time is changed it still knows the time that was sent; one kept before that was stored takes its own time", [readDraft()?.sentLocal, draftFrom({ ...sent, sentLocal: undefined })?.sentLocal], ["2026-11-01T12:30", "2026-11-01T12:30"]);
    clearDraftOf("99999999-2222-4333-8444-555555555555");
    check("…only the save that sent it clears it", store.has(PLACE_DRAFT_KEY));
    clearDraftOf(KEY);
    check("…and once saved it is gone from the device", !store.has(PLACE_DRAFT_KEY) && readDraft() === null);
    writeDraft(typed);
    writeDraft({ ...typed, placeName: " ", summary: "", tags: [], tagTyped: "", ratings: { ...typed.ratings, service: null } });
    check("a form with nothing typed keeps nothing", store.size === 0);
    writeDraft(sent);
    const pool = { ...typed, placeName: "Northside Pool" };
    eq("a draft set aside leaves the form's place in storage free, and is kept as it was, its key too", [setAside(sent), setAside(pool), store.has(PLACE_DRAFT_KEY)], [true, true, false]);
    eq("…one place's own can be asked for; without a name the last one is taken; each comes back once", [takeAside("Elsewhere"), takeAside("cafe  lumen"), takeAside(), takeAside(), store.size], [null, sent, { ...pool, location: null }, null, 0]);
    setAside(typed, 0);
    eq("…and is gone after a week, as any draft", [takeAside(null, PLACE_DRAFT_KEEP_MS + 1), store.size], [null, 0]);
    const lookout = { ...typed, kind: "scenery" as const, ratings: { ...NO_RATINGS, view: 5 } };
    eq("a kind a known place filled in comes back as shown, and as filled in; an older draft without it reads the stars", [draftFrom(lookout)?.kind, draftFrom(lookout)?.touched.kind, draftFrom({ ...lookout, kind: null, touched: undefined })?.kind], ["scenery", false, "scenery"]);
    const T0 = Date.UTC(2026, 10, 1);
    writeDraft(typed, T0);
    const inTime = readDraft(T0 + PLACE_DRAFT_KEEP_MS)?.placeName;
    check("a draft carries its date: back for a week, then gone from the device, as one with no date is", inTime === "Café Lumen" && readDraft(T0 + PLACE_DRAFT_KEEP_MS + 1) === null && store.size === 0 && (store.set(PLACE_DRAFT_KEY, JSON.stringify(typed)), readDraft(T0) === null && store.size === 0));
    store.set(PLACE_DRAFT_KEY, "{not json");
    check("storage that can't be read is no draft, never an error", readDraft() === null && draftFrom([]) === null && draftFrom({ placeName: 3 }) === null);
    eq("a stored draft is checked field by field (a bad time, rating or location is dropped, a long name cut to its limit)", draftFrom({ placeName: "x".repeat(200), kind: "pub", ratings: { service: 9 }, tags: "coffee", visitedLocal: "soon", location: { lat: 500, lng: 0 }, sentName: "x", clientId: KEY }), { placeName: "x".repeat(80), address: "", kind: null, touched: { kind: false, tags: false, address: false }, ratings: NO_RATINGS, tags: [], tagTyped: "", summary: "", visitedLocal: null, location: null, sentName: "x", sentLocal: null, clientId: KEY, photos: 0 });
  } finally {
    if (hadWindow) g.window = realWindow;
    else delete g.window;
  }
  const src = code(read("src/components/places/PlaceForm.tsx"));
  const saveFn = src.slice(src.indexOf("async function save()"), src.indexOf("async function retry()"));
  check(
    "the draft, by source: kept only by Check in's page, stored before the save is sent, cleared as soon as it answers ok and before any photo; a draft sent earlier never writes over that visit when it names another place",
    // Both pages keep now: Check in its draft, Edit its typed text.
    /<PlaceForm \{\.\.\.props\} keepDraft /.test(read("src/components/places/PlacesRoutes.tsx")) && /const keeps = keepDraft && mode === "new";/.test(src) && /const keepsText = keepDraft && mode === "edit" && visitId !== undefined;/.test(src) && !/keepDraft/.test(read("src/app/dev/style/places/PlacesFixtures.tsx")) &&
      saveFn.indexOf("writeDraft(") > 0 && saveFn.indexOf("writeDraft(") < saveFn.indexOf("actions.saveVisit(") && saveFn.indexOf("if (!res.ok)") < saveFn.indexOf("clearDraftOf(key)") && saveFn.indexOf("clearDraftOf(key)") < saveFn.indexOf("= send(") &&
      /if \(sent\?\.earlier && !isSameVisit\(sent, placeName, visitedLocal\)\) \{\s*clientId\.current = null;/.test(saveFn)
  );
  check(
    "Save counts what is still being typed: the known place's own facts and the tag in its line, which is then the user's, so a save sent again keeps it",
    /const now = factsNow\(\);\s*const allTags = addTags\(now\.tags, tagTyped\);/.test(saveFn) && /allTags\.value\.length !== now\.tags\.length \? \{ \.\.\.touched, tags: true \} : touched/.test(saveFn) && /setTouched\(nowTouched\)/.test(saveFn) && /writeDraft\(\{ \.\.\.typed, touched: nowTouched,/.test(saveFn)
  );
  check("…and with the places unread, nothing is filled in or taken back", /mode !== "new" \|\| placeFacts === null/.test(src) && /placeFacts=\{view\.ready \? placeFactsOf\(view\.visits\) : null\}/.test(read("src/app/places/new/page.tsx")));
  check("a filter on a tag no visit has any more is let go, on every draw", /const filter = useMemo\(\(\) => stillThere\(picked, view\), \[picked, view\]\)/.test(read("src/components/places/PlacesList.tsx")));
  const was = { name: "Café Lumen", local: "2026-11-02T12:30" };
  eq(
    "a check-in sent before is the same visit only at the same place on the same life day (04:00 to 04:00): its time put right is, the next day there is not, nor another place",
    [isSameVisit(was, "cafe  lumen", "2026-11-02T12:30"), isSameVisit(was, "Café Lumen", "2026-11-02T19:00"), isSameVisit(was, "Café Lumen", "2026-11-03T03:30"), isSameVisit(was, "Café Lumen", "2026-11-03T12:30"), isSameVisit(was, "Harbour Fish Bar", "2026-11-02T12:30")],
    [true, true, true, false, false]
  );
  {
    const T0 = 1_800_000_000_000;
    eq(
      "a form's own now: the time it was drawn at when first shown, and moved on by how long ago that was when Back shows the same page again (over midnight too); the next draw counts for itself",
      [formNow("2026-11-01T12:05", T0), formNow("2026-11-01T12:05", T0 + 85 * 60_000), formNow("2026-11-01T12:05", T0 + 12 * 3_600_000), formNow("2026-11-01T13:40", T0 + 95 * 60_000), formNow("2026-11-01T12:05", T0 - 60_000)],
      ["2026-11-01T12:05", "2026-11-01T13:30", "2026-11-02T00:05", "2026-11-01T13:40", "2026-11-01T12:05"]
    );
  }
  check(
    "…set as the form opens unless the draft names a time, and again when an untouched form comes back into view",
    /if \(!d \|\| d\.visitedLocal === null\) setVisitedLocal\(formNow\(draft\.visitedLocal\)\);\s*setLoaded\(true\);/.test(src) && /=== "visible"\) setVisitedLocal\(formNow\(draft\.visitedLocal\)\);/.test(src)
  );
  eq("what came back is said as it is: words, photos, or both", [backLineOf(true, 0), backLineOf(true, 1), backLineOf(true, 3), backLineOf(false, 1), backLineOf(false, 2)], [DRAFT_BACK, "Your photo and words are back.", "Your photos and words are back.", "Your photo is back.", "Your photos are back."]);
  check(
    "Put it back says only that it is back (the location is back too), or a sent draft's own line; a location still being found is not added after a clear",
    DRAFT_AGAIN === "It's back." && /setKept\(\{ is: was\.sentName === null \? "again" : "sent", words: true, photos: 0 \}\);/.test(src) && /asideLineOf\(kept\.was\.placeName\) : "Cleared\."\) : kept\.is === "sent" \? DRAFT_SENT : kept\.is === "again" \? DRAFT_AGAIN : backLineOf\(kept\.words, kept\.photos\)/.test(src) && /lookNo\.current\+\+;\s*setLocLine\(null\);/.test(fnBody(src, "PlaceForm"))
  );
  // Save waits for nothing: afterSaveChecks presses it while the look is still going.
  check("Save stops a look still going and goes on without it; the look can be stopped by hand too", /if \(looking\) \{\s*stopLooking\(\);\s*pinCut\.current = true;\s*\}/.test(saveFn) && !/STILL_LOCATING/.test(src) && /onClick=\{stopLooking\}/.test(src) && /if \(no !== lookNo\.current\) return;/.test(src));
  check("'Name the place.' is drawn under its input, which names it, and not again by Save; typing clears it", /aria-describedby=\{nameMissing \? `\$\{id\}-name-error` : undefined\}/.test(src) && /<p id=\{`\$\{id\}-name-error`\} className="t-error" role="alert">/.test(src) && /\{error && !nameMissing && error !== tagError && \(/.test(src) && /setPlaceName\(e\.target\.value\);\s*keepText\(\{ placeName: e\.target\.value \}\);\s*setError\(/.test(src));
  const blankForm = html(createElement(PlaceForm, { mode: "new", draft: blankDraft(PLACES_FIXTURE_NOW), actions: FAKE, onDone: noop, cancelHref: "/places" }));
  check("the location's line is a status region that stays mounted (empty, out of the flow), so 'Location added.' is heard", /<p class="t-meta pl-note pl-loc-said" role="status"><\/p>/.test(blankForm) && /position:\s*absolute/.test(bodyOf(".pl-loc-said:empty")) && /setLocLine\(said \?\? LOCATION_ADDED\)/.test(src));
  const picker = code(read("src/components/places/PhotoPicker.tsx"));
  check("focus follows a control that goes: the next photo's Remove, or Take a photo; the location's other button", /removedAt\.current = i;\s*onRemove\(it\.key\);/.test(picker) && /next\?\.focus\(\);\s*\}, \[items\]\);/.test(picker) && /moveInLoc\.current = true;\s*setLocation\(null\);/.test(src) && /moveInLoc\.current = focusIsLostOr\(locRef\.current\);/.test(src));
}
{
  // The list.
  const l = (k: keyof typeof LIST_FIXTURES) => html(createElement(PlacesList, { view: LIST_FIXTURES[k] }));
  const grouped = l("list-grouped");
  check("empty: one plain line and one button, Add your first place", textOf(l("list-empty")).includes(PLACES_EMPTY) && (l("list-empty").match(/href="\/places\/new"/g) ?? []).length === 1 && textOf(l("list-empty")).endsWith("Add your first place"));
  check("every state keeps the heading for a screen reader (Try again hands it the focus), and never draws it: the top bar says Visits", (["list-empty", "list-grouped", "list-failed", "list-not-ready"] as const).every((k) => (l(k).match(/<h2 class="sr-only">Visits<\/h2>/g) ?? []).length === 1));
  check("not ready and failed: their own plain lines, never the empty list", textOf(l("list-not-ready")).includes(PLACES_NOT_READY) && textOf(l("list-failed")).includes(PLACES_LOAD_FAILED) && !textOf(l("list-failed")).includes(PLACES_EMPTY));
  check(
    "grouped: Café Lumen once, with its average, and '3 visits' (a 44 px button beside the card, named Show the 3 visits, aria-expanded); the rest their own cards; a search box",
    (grouped.match(/data-place="cafe lumen"/g) ?? []).length === 1 && /<\/a><button [^>]*aria-expanded="false"[^>]*aria-label="Show the 3 visits"[^>]*><span>3 visits<\/span>/.test(grouped) &&
      ["fx-fish", "fx-pool", "fx-diner"].every((id) => grouped.includes(`href="/places/${id}"`)) && /type="search"/.test(grouped),
    textOf(grouped).slice(0, 300)
  );
  const imgs = [...grouped.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  check("the list loads thumbnails only (never a full image), each with its size; the first at once, the rest as they scroll in", imgs.length > 1 && imgs.every((i, n) => /width="480" height="360"/.test(i) && (n === 0 ? /loading="eager"/ : /loading="lazy"/).test(i) && /alt=""/.test(i)));
  const lumenAvg = averageOf(FIXTURE_VISITS.filter((v) => v.placeKey === "cafe lumen"));
  check(
    "each card: its stars named for the screen reader (a place's as its average), its day words, the summary's first line only",
    grouped.includes(`aria-label="Average ${starsLabelOf(lumenAvg)}"`) && grouped.includes(`aria-label="${starsLabelOf(4)}"`) && textOf(grouped).includes("Last visit Yesterday") && textOf(grouped).includes("Thu 29 Oct") && textOf(grouped).includes("Sun 14 Dec 2025") &&
      textOf(grouped).includes("Best chips in a while.") && !textOf(grouped).includes("The queue moves fast."),
    textOf(grouped)
  );
  check("…and a place with no photo draws no picture and no grey square, only its words", (grouped.match(/<img /g) ?? []).length === placesListOf(FIXTURE_VISITS).filter((e) => (e.kind === "visit" ? [e.visit] : e.visits).some((v) => v.thumb)).length && /data-visit="fx-pool"[^>]*><span class="pl-body">/.test(grouped) && !/pl-thumb-none/.test(CSS + grouped));
  check("the photo is 4:3 and centred whatever its shape, and as wide as its card", /aspect-ratio:\s*4 \/ 3/.test(bodyOf(".pl-thumb")) && /object-fit:\s*cover/.test(bodyOf(".pl-thumb")) && /width:\s*100%/.test(bodyOf(".pl-thumb")));
  {
    // A quick visit saved from the box: no photo, no words. It must not hide the good ones.
    const quick: VisitView = { ...LUMEN_LATEST, id: "fx-quick", visitedAt: "2026-11-01T01:00:00.000Z", day: "2026-11-01", ratings: { ...NO_RATINGS }, overall: null, summary: null, photoCount: 0, thumb: null };
    const draw = (visits: VisitView[], filter = NO_FILTER) => html(createElement(PlacesList, { view: { ...LIST_FIXTURES["list-grouped"], visits }, initialFilter: filter }));
    const one = draw([quick, ...FIXTURE_VISITS]);
    const card = one.slice(one.indexOf('data-place="cafe lumen"'), one.indexOf("</button>", one.indexOf('data-place="cafe lumen"')));
    check(
      "a visit with no photo and no words never hides the last good ones: the place's card opens the newest visit, with the newest photo and the newest words there are, and words from an earlier visit say their day",
      card.includes('href="/places/fx-quick"') && card.includes(`src="${LUMEN_LATEST.thumb!.src}"`) && textOf(card).includes(`${dayWordsOf(LUMEN_LATEST.day, "2026-11-01")}: Flat white was spot on`) && textOf(card).includes("Last visit Today") && !/sr-only[^>]*>Last visit/.test(card) && textOf(card).includes("4 visits"),
      textOf(card)
    );
    eq("newestWith: the newest that has it, whatever the order given; none is undefined", [newestWith([LUMEN_LATEST, quick], (v) => v.thumb)?.id, newestWith([quick], (v) => v.thumb), newestWith([], () => true)], ["fx-lumen-3", undefined, undefined]);
    const bare = draw([quick]);
    check("a place with no stars says nothing of them on its card", !textOf(bare).includes(NOT_RATED) && !/<img /.test(bare));
    check("the kind leaves the card once the list is narrowed to it, and a card holds at most two tags", !/<span>Restaurant<\/span>/.test(draw([...FIXTURE_VISITS], { ...NO_FILTER, kind: "restaurant" })) && /<span>Restaurant<\/span>/.test(grouped) && textOf(card).includes("coffee · window seats") && !card.includes("quiet before 10"));
  }
}
{
  // A visit.
  const d = (k: keyof typeof DETAIL_FIXTURES) => html(createElement(VisitDetail, { detail: DETAIL_FIXTURES[k], deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop }));
  const four = d("visit-four-photos");
  const two = d("visit-two-ratings");
  const fulls = [...four.matchAll(/<img [^>]*class="pl-full"[^>]*>/g)].map((m) => m[0]);
  check(
    "a visit with four photos: each full image large (1600 × 1200, the first loaded at once), named Photo n of 4",
    fulls.length === 4 && fulls.every((f, i) => f.includes(`alt="Photo ${i + 1} of 4"`) && /width="1600" height="1200"/.test(f)) && /loading="eager"/.test(fulls[0]) && fulls.slice(1).every((f) => /loading="lazy"/.test(f))
  );
  check(
    "…its overall, what each given star was for (and nothing of the one not given), the comment, the map, Edit and Delete, its other visits with their count and average",
    !four.includes("<dt>Parking") && textOf(four).includes("Service 5 5 out of 5 stars, Excellent") && four.includes('aria-label="4.3 out of 5"') && textOf(four).includes("Busy after 10") && four.includes('href="geo:-33.8588,151.1801?q=-33.8588,151.1801(Caf%C3%A9%20Lumen)"') && /href="\/places\/fx-lumen-3\/edit"/.test(four) && textOf(four).includes("Delete") &&
      textOf(four).includes("Other visits to Café Lumen") && textOf(four).includes(visitsInAllLineOf(3, averageOf([LUMEN_LATEST, ...DETAIL_FIXTURES["visit-four-photos"].others]))) && textOf(four).includes("3 visits in all · average 3.8"),
    textOf(four).slice(0, 400)
  );
  check(
    "a visit's title is the display heading the other Places pages use (t-display-m, wrapped by pl-title, never the 16 px card name), and so is Edit's",
    /<h2 class="t-display-m pl-note pl-title">Café Lumen<\/h2>/.test(four) && !/<h2[^>]*pl-name/.test(four) && /overflow-wrap:\s*anywhere/.test(bodyOf(".pl-title")) && !/\b(font|color)\s*:/.test(bodyOf(".pl-title")) &&
      /<h2 className="t-display-m pl-note pl-title">\{detail\.visit\.placeName\}<\/h2>/.test(read("src/app/places/[id]/edit/page.tsx"))
  );
  {
    const order = ['class="pl-hero', "<h2", 'aria-label="4.3 out of 5"', 'aria-label="Ratings"', "Flat white was", 'aria-label="Tags"', 'class="pl-chip pl-geo"', "Favourite", "Check in here again", "/edit"].map((x) => four.indexOf(x));
    check("a visit reads as the memory it is: its photos first, then its name, its stars, the comment, its tags, the map; the actions last", order.every((n, i) => n > (order[i - 1] ?? -1)), order.join(", "));
    const photoless = html(createElement(VisitDetail, { detail: { ...DETAIL_FIXTURES["visit-two-ratings"], photos: [] }, deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop }));
    check("with no photo, Add a photo stands where they would be, and opens the edit; with one it isn't there", /<div class="pl-acts"><a class="btn btn-secondary"[^>]*href="\/places\/fx-fish\/edit"[^>]*>[\s\S]*?Add a photo<\/a><\/div><header/.test(photoless) && !four.includes("Add a photo"));
    const single = html(createElement(VisitDetail, { detail: { ...DETAIL_FIXTURES["visit-two-ratings"], photos: fixturePhotos("fx-fish", 1) }, deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop }));
    check("several photos are a strip the keyboard can reach and slide; one is not", /<ul class="pl-hero pl-hero-many"[^>]*tabindex="0"/.test(four) && /<ul class="pl-hero" /.test(single) && !/tabindex/.test(single));
    check("the web link leaves the app only on its tap, in a tab of its own, and says where it goes", /<a class="pl-chip pl-web" href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=-33\.8588%2C151\.1801" target="_blank" rel="noreferrer">[\s\S]*?Open in Google Maps/.test(four));
  }
  check("a visit with two ratings: only those two are named, and the overall is their mean (4.0)", (two.match(/<dt>/g) ?? []).length === 2 && !textOf(two).includes(NOT_RATED) && two.includes('aria-label="4.0 out of 5"') && !textOf(two).includes("Other visits"));
  {
    // Going back, and a visit with no location of its own.
    const v = (visit: VisitView, others: VisitView[] = []) => html(createElement(VisitDetail, { detail: { ...DETAIL_FIXTURES["visit-two-ratings"], visit, others }, deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop }));
    const [now, second, first] = [LUMEN_LATEST, ...DETAIL_FIXTURES["visit-four-photos"].others];
    const links = (h: string) => [...h.matchAll(/class="pl-chip pl-geo" href="([^"]+)"/g)].map((m) => m[1]);
    check("a visit offers Check in here again, a plain secondary button before Edit and Delete", /<a class="btn btn-secondary"[^>]*href="\/places\/new\?again=fx-lumen-3"[^>]*>Check in here again<\/a>[\s\S]*\/edit"[\s\S]*Delete/.test(four) && !/btn-primary/.test(four));
    const later = v({ ...now, id: "fx-later", visitedAt: "2026-10-31T09:00:00.000Z", location: null }, [now, second, first]);
    check("no location of its own: the place's from an earlier visit, said to be that visit's, and its maps link", textOf(later).includes("Pinned within 12 m · From an earlier visit") && same(links(later), ["geo:-33.8588,151.1801?q=-33.8588,151.1801(Caf%C3%A9%20Lumen)"]), textOf(later).slice(0, 400));
    check("…from a visit after this one, it says so; a visit's own location says neither", textOf(v(second, [now, first])).includes("Pinned within 12 m · From a later visit") && !/From an? (?:earlier|later) visit/.test(textOf(four)));
    eq("only an address: the maps link looks it up; neither: it looks up the name, and says it is a search", [links(d("visit-scenery")), links(two), textOf(two).includes("Find on a map"), textOf(four).includes("Find on a map")], [["geo:0,0?q=Bald%20Rock%20Lookout%2C%20End%20of%20Ridge%20Road"], ["geo:0,0?q=Harbour%20Fish%20Bar"], true, false]);
    check("no page prints a location's numbers", !textOf(four).includes("33.8588") && !textOf(later).includes("33.8588"));
  }
  check("not ready and gone: one plain line each, with the way back", textOf(d("visit-not-ready")).includes(PLACES_NOT_READY) && textOf(d("visit-gone")).includes(VISIT_GONE) && /href="\/places"/.test(d("visit-gone")));
  const all = [four, two, html(createElement(PlacesList, { view: LIST_FIXTURES["list-grouped"] }))].join("");
  check("plain words: no exclamation mark anywhere Places draws, and none in its copy", !/!/.test(textOf(all)) && !PLACES_CODE.some((f) => [...code(read(f)).matchAll(/"([^"\n]*)"|`([^`\n]*)`/g)].some((m) => /[A-Za-z]!(\s|$)/.test(m[1] ?? m[2] ?? ""))));
}
{
  // The fixtures, the audit and the shell.
  const fx = read("src/app/dev/style/places/page.tsx");
  check("the fixtures page reads ?state= as one of PLACES_FIXTURE_STATES (a fixed name, never a value), gated like every /dev/style page", /if \(!devStyleEnabled\(\)\) notFound\(\);/.test(fx) && /const state = isPlacesFixtureState\(raw\) \? raw : null;/.test(fx));
  eq(
    "the fixture states: the list (empty, grouped, a group opened, no match, a filter on, not ready, failed), the form (empty, filled, scenery, not ready, its photo tiles, the unsent footer, the location refused, started from a visit), a visit (four photos, two ratings, scenery, the Delete confirm open, not ready, gone, just saved without its pin, a photo not sent)",
    [...PLACES_FIXTURE_STATES],
    ["list-empty", "list-grouped", "list-group-open", "list-no-match", "list-filtered", "list-not-ready", "list-failed", "form-empty", "form-filled", "form-scenery", "form-not-ready", "form-photo-states", "form-unsent", "form-location-off", "form-again", "visit-four-photos", "visit-two-ratings", "visit-scenery", "visit-delete-armed", "visit-not-ready", "visit-gone", "visit-just-saved", "visit-photo-unsent"]
  );
  {
    // Each new state draws what the 344 audit should measure (the fixtures page itself, its fake actions).
    const fx = (s: (typeof PLACES_FIXTURE_STATES)[number]) => html(createElement(PlacesFixtures, { state: s }));
    const tiles = fx("form-photo-states");
    const tileLines = [...tiles.matchAll(/<span class="pl-tile-note"><span>([^<]*)<\/span><\/span>/g)].map((m) => m[1].replace(/&#x27;|&#39;/g, "'"));
    check(
      "form-photo-states: four tiles (the most), preparing, not an image, too large and not sent, each with its Remove; the refused ones said in the alert",
      // A tile of 88 has room for a word or two: the reason is in the alert under them.
      same(tileLines, ["Preparing…", "Not added", "Not added", "Not sent"]) && textOf(tiles).includes(PHOTO_NOT_IMAGE) && textOf(tiles).includes(PHOTO_TOO_BIG) && [1, 2, 3, 4].every((n) => tiles.includes(`aria-label="Remove photo ${n}"`)) && textOf(tiles).includes("2 photos couldn't be prepared") && (tiles.match(/<input type="file"[^>]*disabled=""/g) ?? []).length === 2,
      JSON.stringify(tileLines)
    );
    const unsent = fx("form-unsent");
    check("form-unsent: the visit saved, its one photo not sent: the line, Send them again and Send later (it stays on the device for the visit's page), and no Save", textOf(unsent).includes("The visit is saved. 1 photo didn't send.") && textOf(unsent).includes("Send them again") && textOf(unsent).includes("Send later") && !textOf(unsent).includes("Save check-in") && textOf(unsent).includes("Not sent"));
    check("form-location-off: the browser's refusal said in its line, Pin where I am still there; form-not-ready: the one-time update line over the form", textOf(fx("form-location-off")).includes(LOCATION_OFF) && textOf(fx("form-location-off")).includes("Pin where I am") && textOf(fx("form-not-ready")).includes(PLACES_NOT_READY));
    const filtered = fx("list-filtered");
    check(
      "list-filtered: Scenery and one tag on (aria-pressed), only the lookout left; the kinds there are, Favourites and the tags offered",
      (filtered.match(/class="pl-chip" aria-pressed="true"/g) ?? []).length === 2 && filtered.includes('href="/places/fx-lookout"') && !filtered.includes('href="/places/fx-fish"') && ["Restaurants", "Scenery", "Other", "Favourites", "coffee"].every((w) => textOf(filtered).includes(w)),
      textOf(filtered).slice(0, 300)
    );
    const view = fx("visit-scenery");
    check("visit-scenery: its own four ratings, its tags, its kind; no Food or Parking", ["View", "Calm", "Getting there", "Worth the trip", "sunrise", "dogs welcome"].every((w) => textOf(view).includes(w)) && textOf(view).includes("Scenery · ") && !/Food|Parking|Premises/.test(textOf(view)) && /aria-pressed="false"[^>]*>[\s\S]{0,200}Favourite/.test(view));
    const sceneryForm = fx("form-scenery");
    check("form-scenery: Scenery picked, its four star groups, three tags to take off", /value="scenery"[^>]*checked=""|checked=""[^>]*value="scenery"/.test(sceneryForm) && ["view", "calm", "access", "worth"].every((k) => sceneryForm.includes(`data-rating="${k}"`)) && !sceneryForm.includes('data-rating="food"') && (sceneryForm.match(/aria-label="Remove the tag /g) ?? []).length === 3);
    const armed = fx("visit-delete-armed");
    check("visit-delete-armed: the confirm open (its question, Delete visit and Keep it), Edit gone", textOf(armed).includes(DELETE_CONFIRM) && textOf(armed).includes("Delete visit") && textOf(armed).includes("Keep it") && !/href="\/places\/fx-fish\/edit"/.test(armed));
    const open = fx("list-group-open");
    check("list-group-open: Café Lumen's group opened (aria-expanded true, Hide the 3 visits) with its three rows", /aria-expanded="true"[^>]*aria-label="Hide the 3 visits"/.test(open) && (open.match(/class="pl-row"/g) ?? []).length === 3);
    const none = fx("list-no-match");
    check("list-no-match: the search holds a query nothing matches, and the list says so", textOf(none).includes(NO_MATCH) && /type="search"[^>]*value="zzz"|value="zzz"[^>]*type="search"/.test(none) && !/class="pl-list/.test(none));
    const note = bodyOf(".pl-tile-note");
    const notePad = Number(/padding:\s*(\d+)px/.exec(note)?.[1] ?? 0);
    check("a tile's line sits at its foot, clear of the Remove on its corner (padding-top at least its 44 px)", /place-items:\s*end center/.test(note) && notePad >= px(bodyOf(".pl-tile .pl-remove"), "height") && /top:\s*0/.test(bodyOf(".pl-tile .pl-remove")));
  }
  {
    const loads = ["src/app/places/loading.tsx", "src/app/places/new/loading.tsx", "src/app/places/[id]/loading.tsx", "src/app/places/[id]/edit/loading.tsx"];
    check("each Places route has its own loading.tsx at its own geometry (the list, the form, a visit, Edit's form), so nothing jumps at 344", loads.every((f) => existsSync(resolve(ROOT, f))));
    const sk = read("src/components/places/Skeletons.tsx");
    check(
      "…the list's, the form's for Check in and Edit, the visit's for a visit; each aria-busy with an sr-only line, no shimmer",
      /<FormSkeleton label="Loading the form" \/>/.test(read(loads[1])) && /<VisitSkeleton \/>/.test(read(loads[2])) && /<FormSkeleton label="Loading the form" \/>/.test(read(loads[3])) &&
        /<ListSkeleton \/>/.test(read(loads[0])) && (sk.match(/aria-busy="true"/g) ?? []).length === 3 && (sk.match(/className="sr-only"/g) ?? []).length === 3 && !/shimmer|animation/.test(code(sk)) && /aspectRatio: "4 \/ 3"/.test(sk)
    );
  }
  check("the fixture day is Sunday 1 November 2026", PLACES_FIXTURE_TODAY === "2026-11-01");
  const fakes = code(read("src/app/dev/style/places/PlacesFixtures.tsx"));
  check("the fixtures' fakes save nothing (no server action, no route, no fetch)", !/@\/app\/actions|places-server|\bfetch\(|\/places\/photo(?!-store")/.test(fakes) && /upload=\{FAKE_UPLOAD\}/.test(fakes));
  const audit = read("scripts/ui-audit.mjs");
  const listed = /"\/dev\/style\/places",\s*\.\.\.\[([^\]]*)\]\.map\(\(s\) => `\/dev\/style\/places\?state=\$\{s\}`\)/.exec(audit);
  check(
    "ui-audit audits /places and /places/new, the fixtures page and every fixture state alone",
    /"\/places",\s*"\/places\/new",\s*\];/.test(audit) && !!listed && same([...listed[1].matchAll(/"([\w-]+)"/g)].map((m) => m[1]), [...PLACES_FIXTURE_STATES])
  );
  const places = SECTIONS.find((s) => s.id === "places");
  check("the shell: Places is its own section after Body (/places, the pin), Visits its one page (the + checks in)", !!places && SECTIONS.indexOf(places) === 3 && places.href === "/places" && places.icon === "pin" && same(sectionById("places").subs.map((s) => s.href), ["/places"]));
  const icon = read("src/components/ui/Icon.tsx");
  check("the pin is a kit icon: 'pin' in IconName (before the bag) and its own i-pin symbol", /\| "pin" \| "bag";/.test(icon) && /<symbol id="i-pin" viewBox="0 0 24 24">/.test(icon));
  const chrome = code(read("src/components/shell/Chrome.tsx"));
  check("the tab bar draws Places after Body, and Places has no count on its tab", /\{tab\(body\)\}\s*\{tab\(places\)\}/.test(chrome) && /if \(id === "body"\) return data\.badges\.train;\s*return 0;/.test(chrome));
}

// ── §10 Tailwind and the chain ────────────────────────────────────────────
async function tailwindCollisions() {
  console.log("— tailwind");
  const twDir = join(ROOT, "node_modules/tailwindcss");
  const tw = await compile(read("src/app/globals.css"), {
    base: join(ROOT, "src/app"),
    loadStylesheet: async (id: string, b: string) => {
      if (id === "tailwindcss") return { path: join(twDir, "index.css"), base: twDir, content: readFileSync(join(twDir, "index.css"), "utf8") };
      if (b.startsWith(twDir)) {
        const p = join(b, id);
        return { path: p, base: twDir, content: readFileSync(p, "utf8") };
      }
      return { path: join(b, id), base: b, content: "" };
    },
  });
  const KIT = new Set<string>(["sr-only"]);
  for (const f of readdirSync(join(ROOT, "src/app/styles")).filter((n) => n.endsWith(".css"))) {
    for (const m of read(`src/app/styles/${f}`).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) KIT.add(m[1]);
  }
  const drawn = [
    html(createElement(PlacesList, { view: LIST_FIXTURES["list-grouped"] })),
    html(createElement(VisitDetail, { detail: DETAIL_FIXTURES["visit-four-photos"], deleteVisit: FAKE_DELETE, setFavourite: FAKE_FAVOURITE, onDeleted: noop })),
    html(createElement(PlaceForm, { mode: "new", draft: blankDraft(NOW), actions: FAKE, onDone: noop, cancelHref: "/places" })),
  ];
  const names = new Set<string>();
  for (const m of CSS.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) names.add(m[1]);
  for (const h of drawn) for (const m of h.matchAll(/class="([^"]+)"/g)) for (const n of m[1].split(/\s+/)) if (n && !KIT.has(n)) names.add(n);
  const has = (css: string, n: string) => css.includes(`.${n} {`);
  const before = tw.build([]);
  const after = tw.build([...names]);
  const hits = [...names].filter((n) => has(after, n) && !has(before, n));
  check(`no Places class is a generated Tailwind utility (${names.size} names)`, hits.length === 0, hits.join(", "));
  check("the probe really compiles utilities (block is one)", has(tw.build(["block"]), "block"));
  const own = [...names].filter((n) => !KIT.has(n));
  check("every class the Places components draw is the kit's or namespaced pl-*", own.every((n) => n.startsWith("pl-")), own.filter((n) => !n.startsWith("pl-")).join(", "));
}

/**
 * after-write.ts, run for real on a stand-in for the browser: a history the router's own calls move, a network that can
 * be down (serverAnswers' own small request), and the events a phone sends when it comes back.
 */
/** The real form on a stand-in device: Cancel, then the next Check in. */
async function cancelChecks() {
  const LOST = "Couldn't reach the server. Try again.";
  let left = 0;
  const open = (answer: () => Promise<never>) => {
    const m = mountHooks(PlaceForm as (p: Parameters<typeof PlaceForm>[0]) => unknown, { mode: "new", draft: blankDraft(NOW), actions: { saveVisit: answer, updateVisit: answer } as unknown as VisitFormActions, keepDraft: true, onDone: noop, onCancel: () => void left++, cancelHref: "/places" }, () => null);
    const field = (name: string) => elementWhere(m.tree(), (e) => e.props.name === name)!.props as { value: string; onChange: (e: unknown) => void };
    const tap = (label: string, how: "onClick" | "onNavigate") => (elementWhere(m.tree(), (e) => e.props.children === label)!.props[how] as (e: unknown) => void)({ preventDefault() {} });
    return { m, field, tap };
  };
  const never = async (): Promise<never> => {
    throw new Error("offline");
  };
  await onDevice(async (store) => {
    const a = open(never);
    a.field("placeName").onChange({ target: { value: "Café Lumen" } });
    a.field("placeAddress").onChange({ target: { value: "12 King St" } });
    const typed = store.has(PLACE_DRAFT_KEY);
    a.tap("Cancel", "onNavigate");
    a.field("placeAddress").onChange({ target: { value: "a late answer" } });
    check("a cancelled form still on screen can't write its draft back", !store.has(PLACE_DRAFT_KEY));
    a.m.unmount();
    const b = open(never);
    eq("Cancel forgets the draft: the next Check in starts blank", [typed, left, store.has(PLACE_DRAFT_KEY), b.field("placeName").value, b.field("placeAddress").value], [true, 1, false, "", ""]);
    b.field("placeName").onChange({ target: { value: "Harbour Fish Bar" } });
    b.tap("Save check-in", "onClick");
    await new Promise((done) => setTimeout(done, 0));
    const said = elementWhere(b.m.tree(), (e) => e.props.children === LOST) !== null;
    const key = readDraft()?.clientId ?? null;
    b.tap("Cancel", "onNavigate");
    b.m.unmount();
    const c = open(never);
    eq("…but not one whose answer never came: it comes back with its key, so that visit is never saved twice", [said, key !== null, readDraft()?.clientId === key, c.field("placeName").value], [true, true, true, "Harbour Fish Bar"]);
    c.m.unmount();
  });
}

/** More, on the real form: folded for a quick check-in, and never over something the user gave or has to fix. */
async function moreChecks() {
  eq(
    "stars that sit under More: any but the one asked first, and only the kind's own",
    [hasOtherStars("restaurant", NO_RATINGS), hasOtherStars("restaurant", { ...NO_RATINGS, food: 4 }), hasOtherStars("restaurant", { ...NO_RATINGS, service: 4 }), hasOtherStars("restaurant", { ...NO_RATINGS, view: 4 }), hasOtherStars("scenery", { ...NO_RATINGS, view: 4 }), hasOtherStars("scenery", { ...NO_RATINGS, calm: 1 })],
    [false, false, true, false, false, true]
  );
  const refuse = async () => ({ ok: false as const, error: refusal });
  let refusal = WHEN_LATER;
  const open = () => {
    const m = mountHooks(PlaceForm as (p: Parameters<typeof PlaceForm>[0]) => unknown, { mode: "new", draft: blankDraft(NOW), actions: { saveVisit: refuse, updateVisit: refuse } as unknown as VisitFormActions, keepDraft: true, onDone: noop, onCancel: noop, cancelHref: "/places" }, () => null);
    const by = (test: (p: Record<string, unknown>) => boolean) => elementWhere(m.tree(), (e) => test(e.props))!.props as Record<string, (e: unknown) => void>;
    return {
      m,
      type: (name: string, value: string) => by((p) => p.name === name).onChange({ target: { value } }),
      open: () => elementWhere(m.tree(), (e) => e.type === "details")!.props.open,
      saysNow: () => {
        const line = elementWhere(m.tree(), (e) => e.props.role === "status" && String(e.props.className).includes("pl-note"));
        return line !== null && textOf(html(line)).includes(TIME_IS_NOW);
      },
      save: async () => {
        by((p) => p.children === "Save check-in").onClick({ preventDefault() {} });
        await new Promise((done) => setTimeout(done, 0));
      },
    };
  };
  await onDevice(async (store) => {
    const a = open();
    const first = a.open();
    a.type("placeName", "Café Lumen");
    a.type("summary", "Good");
    a.m.unmount();
    const b = open();
    const quick = b.open();
    const saysNow = [b.saysNow()];
    b.type("placeAddress", "12 King St");
    b.m.unmount();
    const c = open();
    eq("closed when new, and when a draft of a name and a line comes back; open when the draft has an address", [first, quick, c.open()], [false, false, true]);
    c.type("visitedLocal", "2026-10-31T12:30");
    saysNow.push(c.saysNow());
    c.m.unmount();
    const e = open();
    saysNow.push(e.saysNow());
    eq("a draft that comes back with no time of its own says the time is now and where to change it, until one is picked; one with its time doesn't, and More is open on it", [saysNow, e.open()], [[true, false, false], true]);
    e.m.unmount();
    store.clear();
    for (const [error, want] of [[ADDRESS_TOO_LONG, true], [WHEN_LATER, false], ["Couldn't save.", false]] as const) {
      refusal = error;
      const d = open();
      d.type("placeName", "Café Lumen");
      await d.save();
      check(`a save refused with "${error}" ${want ? "opens More, where its field is" : "leaves More closed"}`, d.open() === want && elementWhere(d.m.tree(), (e) => e.props.children === error) !== null);
      d.m.unmount();
      store.clear();
    }
  });
}

/** Check in here again, on a stand-in device: what it fills in, what it keeps, and a draft for another place. */
async function againChecks() {
  console.log("— check in here again");
  const lumen = placeStartOf(FIXTURE_VISITS, "fx-lumen-3")!;
  const sentNow: { placeName?: string; location?: unknown; address?: unknown; tags?: unknown; kind?: unknown }[] = [];
  const save = async (input: (typeof sentNow)[number]) => {
    sentNow.push(input);
    return { ok: true, value: { id: "fx-new", replay: false, photoCount: 0 } };
  };
  const open = (again: typeof lumen | null) => {
    const m = mountHooks(PlaceForm as (p: Parameters<typeof PlaceForm>[0]) => unknown, { mode: "new", draft: blankDraft(NOW), again, placeFacts: placeFactsOf(FIXTURE_VISITS), actions: { saveVisit: save, updateVisit: save } as unknown as VisitFormActions, keepDraft: true, onDone: noop, onCancel: noop, cancelHref: "/places" }, () => null);
    const at = (name: string) => elementWhere(m.tree(), (e) => e.props.name === name)!.props as { value: string; onChange: (e: unknown) => void; onBlur?: () => void };
    const button = (label: string) => elementWhere(m.tree(), (e) => e.props.children === label);
    const said = (cls: string) => {
      const e = elementWhere(m.tree(), (x) => typeof x.props.className === "string" && x.props.className.split(" ").includes(cls));
      return e ? textOf(html(e)) : null;
    };
    return {
      m,
      value: (name: string) => at(name).value,
      type: (name: string, value: string) => at(name).onChange({ target: { value } }),
      leave: (name: string) => at(name).onBlur?.(),
      has: (label: string) => button(label) !== null,
      tap: (label: string, how: "onClick" | "onNavigate" = "onClick") => (button(label)!.props[how] as (e: unknown) => void)({ preventDefault() {} }),
      kept: () => said("pl-kept"),
      loc: () => said("pl-loc"),
    };
  };
  await onDevice(async (store) => {
    const a = open(lumen);
    eq("it opens with the place filled in, its location said to be from an earlier visit, and no comment", [a.value("placeName"), a.value("placeAddress"), a.value("summary"), a.loc()?.includes("Pinned within 12 m"), a.loc()?.includes(LOCATION_EARLIER), a.kept()], ["Café Lumen", LUMEN_LATEST.address, "", true, true, null]);
    a.leave("placeName");
    check("nothing changed: no draft is kept, so the next plain Check in is blank", store.size === 0);
    a.type("placeName", "Northside Pool");
    a.leave("placeName");
    eq("another name takes the place's address and location back", [a.value("placeAddress"), a.loc()?.includes("Pinned within 12 m"), a.loc()?.includes(LOCATION_EARLIER)], ["", false, false]);
    a.type("placeName", "cafe lumen");
    a.leave("placeName");
    check("…and its own name brings them again", a.value("placeAddress") === LUMEN_LATEST.address && !!a.loc()?.includes("Pinned within 12 m"));
    a.tap("Remove location");
    a.leave("placeName");
    check("…but not a location the user removed", !a.loc()?.includes("Pinned within 12 m") && a.has("Pin where I am"));
    a.m.unmount();
    store.clear();

    const b = open(lumen);
    b.type("summary", "Quiet today");
    check("once something is changed the draft is kept, with its place", readDraft()?.placeName === "Café Lumen" && readDraft()?.summary === "Quiet today");
    b.type("summary", "");
    check("…and put back as it was, it is not", store.size === 0);
    b.type("placeName", "Somewhere New");
    b.tap("Save check-in");
    await new Promise((done) => setTimeout(done, 0));
    eq("Save pressed with the name just changed never sends the old place's location or address", [sentNow.at(-1)?.placeName, sentNow.at(-1)?.location, sentNow.at(-1)?.address, sentNow.at(-1)?.tags, sentNow.at(-1)?.kind], ["Somewhere New", null, "", [], "restaurant"]);
    b.m.unmount();
    store.clear();

    // A draft for another place is still on the device.
    const c = open(null);
    c.type("placeName", "Harbour Fish Bar");
    c.type("summary", "Half a thought");
    c.m.unmount();
    const d = open(lumen);
    eq("a draft for another place is shown first, and the line says which place it is", [d.value("placeName"), d.value("summary"), d.kept()?.includes(`${otherLineOf("Harbour Fish Bar")} ${DRAFT_BACK}`)], ["Harbour Fish Bar", "Half a thought", true]);
    d.tap("Cancel", "onNavigate");
    d.m.unmount();
    check("…Cancel leaves it: it was never asked for", readDraft()?.summary === "Half a thought");
    const e = open(lumen);
    e.tap("Start Café Lumen instead");
    eq("…one tap starts the place that was tapped, its location too; the other is set aside, and the line says so", [e.value("placeName"), e.value("summary"), e.loc()?.includes("Pinned within 12 m"), e.kept()?.includes(asideLineOf("Harbour Fish Bar")), store.has(PLACE_DRAFT_KEY), store.has(PLACE_ASIDE_KEY)], ["Café Lumen", "", true, true, false, true]);
    e.tap("Put it back");
    eq("…which can be put back", [e.value("placeName"), e.value("summary"), readDraft()?.summary, store.has(PLACE_ASIDE_KEY), e.has("Start Café Lumen instead")], ["Harbour Fish Bar", "Half a thought", "Half a thought", false, true]);
    e.tap("Start Café Lumen instead");
    e.type("summary", "Back again");
    e.tap("Save check-in");
    await new Promise((done) => setTimeout(done, 0));
    eq("…the new visit is saved with the place's location", [sentNow.at(-1)?.placeName, sentNow.at(-1)?.location, store.has(PLACE_DRAFT_KEY)], ["Café Lumen", LUMEN_LATEST.location, false]);
    e.m.unmount();
    const f = open(null);
    eq("…and the draft set aside is back at the next plain Check in", [f.value("placeName"), f.value("summary"), f.kept()?.includes(DRAFT_BACK), store.has(PLACE_ASIDE_KEY)], ["Harbour Fish Bar", "Half a thought", true, false]);
    f.m.unmount();
    const g = open(placeStartOf(FIXTURE_VISITS, "fx-fish"));
    check("a draft for the same place is simply back, with Start over", g.value("summary") === "Half a thought" && g.has("Start over") && !g.kept()?.includes("This is"));
    g.tap("Start over");
    check("…and clearing it leaves the place filled in", g.value("placeName") === "Harbour Fish Bar" && g.value("summary") === "" && !store.has(PLACE_DRAFT_KEY));
    g.m.unmount();
  });
  await onDevice((store) => {
    // A refresh brings another answer: the places couldn't be read, or could for the first time. The form is the same one.
    const props = (again: typeof lumen | null): Parameters<typeof PlaceForm>[0] => ({ mode: "new", draft: blankDraft(NOW), again, actions: { saveVisit: save, updateVisit: save } as unknown as VisitFormActions, keepDraft: true, onDone: noop, onCancel: noop, cancelHref: "/places" });
    const nameIn = (m: { tree: () => unknown }) => elementWhere(m.tree(), (e) => e.props.name === "placeName")!.props.value;
    const run = (p: Parameters<typeof PlaceForm>[0]) => mountHooks(PlaceForm as (p: Parameters<typeof PlaceForm>[0]) => unknown, p, () => null);
    const lost = run(props(lumen));
    lost.render(props(null));
    const keptAfterLost = store.size;
    const lostName = nameIn(lost);
    lost.unmount();
    store.clear();
    const found = run(props(null));
    found.render(props(lumen));
    eq("a refresh that reads the place differently changes nothing under an open form, and keeps no draft nobody typed", [lostName, keptAfterLost, nameIn(found), store.size], ["Café Lumen", 0, "", 0]);
    found.unmount();
  });
  const page = read("src/app/places/new/page.tsx");
  check("the form is keyed on the address alone, so a refresh whose read fails keeps it, with the photos not sent yet", /<PlaceFormRoute\s+key=\{from \?\? "blank"\}/.test(page));
  check(
    "the page reads ?again= as a visit's id only, looks it up in the user's own visits, and Cancel goes back to that visit",
    /const from = isVisitId\(raw\) \? raw : null;\s*const again = from \? placeStartOf\(view\.visits, from\) : null;/.test(page) && /again=\{again\}/.test(page) && /cancelHref=\{again && from \? visitHref\(from\) : PLACES_PATH\}/.test(page)
  );
}

/** IndexedDB in memory, as much of it as photo-store.ts uses. `full`: every write is refused, as with no room left. */
function fakeIdb(full = false) {
  const rows = new Map<string, Record<string, unknown>>();
  const later = (fn: () => void) => void setTimeout(fn, 0);
  type Req = { result?: unknown; onsuccess?: () => void };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore() {},
    close() {},
    transaction() {
      const tx: { oncomplete?: () => void; onerror?: () => void; onabort?: () => void; objectStore: () => unknown } = { objectStore: () => store };
      let bad = false;
      const jobs: (() => void)[] = [];
      const ask = (result: () => unknown): Req => {
        const req: Req = {};
        jobs.push(() => {
          req.result = result();
          req.onsuccess?.();
        });
        return req;
      };
      const store = {
        get: (id: string) => ask(() => rows.get(id)),
        getAll: () => ask(() => [...rows.values()]),
        put: (row: Record<string, unknown>) => ask(() => (full ? void (bad = true) : void rows.set(row.id as string, row))),
        delete: (id: string) => ask(() => void rows.delete(id)),
      };
      const step = () =>
        later(() => {
          const job = jobs.shift();
          if (job) {
            job();
            step();
          } else if (bad) tx.onabort?.();
          else tx.oncomplete?.();
        });
      step();
      return tx;
    },
  };
  const factory = {
    open() {
      const req: { result?: unknown; onsuccess?: () => void } = {};
      later(() => {
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { rows, factory };
}

/** `work` on a device with this IndexedDB (undefined: a browser without one), and an answer for "where am I". */
async function withPhotos<T>(idb: unknown, work: () => Promise<T>): Promise<T> {
  const was = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
  Object.defineProperty(globalThis, "indexedDB", { value: idb, configurable: true, writable: true });
  try {
    return await work();
  } finally {
    if (was) Object.defineProperty(globalThis, "indexedDB", was);
    else delete (globalThis as Record<string, unknown>).indexedDB;
  }
}
// Long enough for a few turns of the timer the stand-in answers on (about 16 ms each on Windows).
const settle = () => new Promise<void>((done) => setTimeout(done, 400));
const shot = (width: number, height = 100): EncodedPhoto => ({ full: { blob: new Blob([`full ${width}`]), width, height }, thumb: { blob: new Blob([`thumb ${width}`]), width: 10, height: 10 } });
const widths = (list: readonly EncodedPhoto[]) => list.map((p) => p.full.width);

async function photoStoreChecks() {
  console.log("— photos kept on the device");
  const said: string[] = [];
  const real = { error: console.error, warn: console.warn };
  console.error = (...a: unknown[]) => void said.push(a.join(" "));
  console.warn = (...a: unknown[]) => void said.push(a.join(" "));
  try {
    const { rows, factory } = fakeIdb();
    await withPhotos(factory, async () => {
      await keepPhotos("d1", [shot(100), shot(200)]);
      await keepPhotos("d2", [shot(300)]);
      eq("kept: a draft's photos come back in their order, each draft its own", [widths(await readPhotos("d1")), widths(await readPhotos("d2")), await readPhotos("other")], [[100, 200], [300], []]);
      eq("…whole: the photo and its thumbnail, their bytes and their sizes", [await (await readPhotos("d1"))[0].full.blob.text(), (await readPhotos("d1"))[0].thumb.width], ["full 100", 10]);
      await forgetPhotos("d1");
      eq("forgotten: that draft's go, the other's stay", [await readPhotos("d1"), widths(await readPhotos("d2"))], [[], [300]]);
      const T0 = Date.UTC(2026, 10, 1);
      await keepPhotos("old", [shot(1)], T0);
      eq("a week, as the words: back on the seventh day, then neither read nor kept", [widths(await readPhotos("old", T0 + PHOTOS_KEEP_MS)), await readPhotos("old", T0 + PHOTOS_KEEP_MS + 1)], [[1], []]);
      await keepPhotos("new", [shot(2)], T0 + PHOTOS_KEEP_MS + 1);
      check("…and the next photo kept clears it from the device", !rows.has("old") && rows.has("new"));
      await keepUnsent("v1", [{ ord: 2, photo: shot(400) }]);
      eq("a saved visit's unsent photos keep their place, apart from any draft's", [(await readUnsent("v1")).map((p) => [p.ord, p.photo.full.width]), await readPhotos("v1"), await readUnsent("v2")], [[[2, 400]], [], []]);
      await keepUnsent("v1", []);
      check("…and with none left there is nothing kept", (await readUnsent("v1")).length === 0 && !rows.has("visit:v1"));
      rows.set("odd", { id: "odd", at: Date.now(), photos: [{ full: "x" }] });
      eq("a row that isn't a photo is no photo", await readPhotos("odd"), []);
    });
    await withPhotos(fakeIdb(true).factory, async () => {
      await keepPhotos("d", [shot(1)]);
      eq("no room left: nothing is kept, nothing is thrown, nothing is said", [await readPhotos("d"), said], [[], []]);
    });
    await withPhotos(undefined, async () => {
      await keepPhotos("d", [shot(1)]);
      await forgetPhotos("d");
      eq("no IndexedDB at all: the same", [await readPhotos("d"), await readUnsent("d"), said], [[], [], []]);
    });
    await withPhotos({ open: () => { throw new Error("SecurityError"); } }, async () => eq("a private window that refuses it: the same", [await readPhotos("d"), said], [[], []]));
  } finally {
    Object.assign(console, real);
  }
  const src = code(read("src/components/places/photo-store.ts"));
  check("nothing about a photo goes to a log or anywhere else", !/console\.|fetch\(|localStorage|sendBeacon/.test(src));
  const at = (ord: number, width: number): VisitPhoto => ({ ord, full: { id: `p${ord}`, src: "", width, height: 100 }, thumb: null });
  const un = (ord: number, width: number) => ({ ord, photo: shot(width) });
  const plan = (kept: ReturnType<typeof un>[], stored: VisitPhoto[]) => stillUnsent(kept, stored).map((p) => [p.ord, p.photo.full.width]);
  eq(
    "never twice: one whose answer was lost is on the visit already and is not sent; a place another photo took is not written over; with four there is no room",
    [plan([un(0, 100), un(1, 200)], [at(0, 100)]), plan([un(1, 200)], [at(0, 100)]), plan([un(1, 200)], [at(0, 100), at(1, 999)]), plan([un(1, 200)], [at(0, 1), at(1, 2), at(2, 3), at(3, 4)])],
    [[[1, 200]], [[1, 200]], [[2, 200]], []]
  );
  const mine = shot(100);
  const sized = (ord: number, sizeBytes: number): VisitPhoto => ({ ord, full: { id: `s${ord}`, src: "", width: mine.full.width, height: mine.full.height, sizeBytes }, thumb: null });
  eq(
    "one phone's photos share their measures: another one that moved into its place is not taken for it, and its own bytes are known wherever they went",
    [stillUnsent([{ ord: 0, photo: mine }], [sized(0, mine.full.blob.size + 1)]).map((p) => p.ord), stillUnsent([{ ord: 1, photo: mine }], [sized(0, mine.full.blob.size)]).length],
    [[1], 0]
  );
  check("a second tap on Save keeps what had failed at the first", /setQueued\(\(q\) => q \?\? failedKeys\)/.test(code(read("src/components/places/PlaceForm.tsx"))));
}

/** The real form with photos, on a stand-in device: kept, back, started over, sent, and what the visit's page is told. */
async function afterSaveChecks() {
  console.log("— the form with photos, and what its save leaves");
  const { rows, factory } = fakeIdb();
  const urls = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  let made = 0;
  URL.createObjectURL = () => `blob:${++made}`;
  URL.revokeObjectURL = () => undefined;
  const done: string[] = [];
  const sentTo: [string, number, number][] = [];
  const saves: { placeName?: string; location?: unknown; clientId?: string }[] = [];
  let net = true;
  /** The save itself finds no server. */
  let down = false;
  const removes: unknown[] = [];
  const actions = {
    saveVisit: async (input: (typeof saves)[number]) => {
      saves.push(input);
      if (down) throw new Error("offline");
      return { ok: true, value: { id: "v9", replay: false, photoCount: 0 } };
    },
    updateVisit: async (id: string, input: (typeof saves)[number], remove: unknown) => {
      saves.push(input);
      removes.push(remove);
      return { ok: true, value: { id, replay: false, photoCount: 1 } };
    },
  } as unknown as VisitFormActions;
  const upload = async (visit: string, ord: number, p: EncodedPhoto) => {
    if (!net) return { ok: false as const, error: "Couldn't reach the server. Try again." };
    sentTo.push([visit, ord, p.full.width]);
    return { ok: true as const, value: { ord, full: { id: "x", src: "", width: 1, height: 1 }, thumb: null } };
  };
  const open = (over: Partial<Parameters<typeof PlaceForm>[0]> = {}) => {
    const m = mountHooks(PlaceForm as (p: Parameters<typeof PlaceForm>[0]) => unknown, { mode: "new", draft: blankDraft(NOW), actions, placeFacts: placeFactsOf(FIXTURE_VISITS), knownPlaces: ["Café Lumen"], keepDraft: true, onDone: (id) => void done.push(id), onCancel: noop, cancelHref: "/places", upload, encode: async (f: File) => ({ ok: true, value: shot(Number(f.name)) }), ...over }, () => null);
    const by = (test: (p: Record<string, unknown>) => boolean) => elementWhere(m.tree(), (e) => test(e.props));
    const text = () => textOf(html(createElement("div", null, m.tree() as never)));
    return {
      m,
      text,
      value: (name: string) => by((p) => p.name === name)!.props.value,
      type: (name: string, value: string) => (by((p) => p.name === name)!.props.onChange as (e: unknown) => void)({ target: { value } }),
      pick: (...names: number[]) => (elementOf(m.tree(), "PhotoPicker")!.props.onAdd as (f: unknown[]) => void)(names.map((n) => ({ name: String(n) }))),
      photos: () => (elementOf(m.tree(), "PhotoPicker")!.props.items as { kind: string; photo?: EncodedPhoto; status?: string }[]).map((i) => i.photo?.full.width ?? i.kind),
      tap: (label: string, how: "onClick" | "onNavigate" = "onClick") => (by((p) => p.children === label)!.props[how] as (e: unknown) => void)({ preventDefault() {} }),
      has: (label: string) => by((p) => p.children === label) !== null,
    };
  };
  try {
    await withPhotos(factory, async () =>
      onDevice(async (store) => {
        // A photo alone, then Back.
        const a = open();
        a.pick(100, 200);
        await settle();
        const key = readDraft()?.clientId ?? "";
        eq("a photo alone is a draft: its key in the words' draft, the photos under it", [readDraft()?.photos, rows.has(key)], [2, true]);
        a.m.unmount();
        const b = open();
        await settle();
        eq("back on the form: the photos are there, and the line says so, with Start over", [b.photos(), b.text().includes("Your photos are back."), b.has("Start over")], [[100, 200], true, true]);
        b.type("placeName", "Harbour Deck");
        b.m.unmount();
        const c = open();
        await settle();
        eq("…with words too it says both", [c.photos(), c.value("placeName"), c.text().includes("Your photos and words are back.")], [[100, 200], "Harbour Deck", true]);
        c.tap("Start over");
        await settle();
        eq("Start over forgets both", [c.photos(), c.value("placeName"), store.has(PLACE_DRAFT_KEY), rows.size], [[], "", false, 0]);
        c.tap("Put it back");
        await settle();
        eq("…and Put it back brings both again, on the device too", [c.photos(), c.value("placeName"), readDraft()?.photos, rows.has(readDraft()?.clientId ?? "")], [[100, 200], "Harbour Deck", 2, true]);
        c.tap("Cancel", "onNavigate");
        await settle();
        eq("Cancel forgets them with the draft", [store.has(PLACE_DRAFT_KEY), rows.size], [false, 0]);
        c.m.unmount();

        // Saved with no network for the photos: they are the visit's from then on.
        net = false;
        const d = open();
        d.pick(100, 200);
        await settle();
        d.type("placeName", "Harbour Deck");
        d.tap("Save check-in");
        await settle();
        eq("saved, but no photo got through: the draft is gone, the photos are kept for the visit with their places", [readDraft(), [...rows.keys()], (await readUnsent("v9")).map((p) => p.ord), d.text().includes("The visit is saved. 2 photos didn't send.")], [null, ["visit:v9"], [0, 1], true]);
        eq("the visit's page is told it is saved, and that it is a fifth place", [savedNote("v9"), savedLineOf(savedNote("v9")!, 0)], [{ place: placeFactsOf(FIXTURE_VISITS).length + 1, noPin: false }, `Saved. Your ${nth(placeFactsOf(FIXTURE_VISITS).length + 1)} place.`]);
        d.tap("Send later");
        d.m.unmount();
        eq("…Send later opens the visit", done, ["v9"]);
        const visit: VisitView = { ...LUMEN_LATEST, id: "v9", location: null };
        let changed = 0;
        const after = mountHooks(VisitAfter as (p: Parameters<typeof VisitAfter>[0]) => unknown, { visit, others: 0, photos: [], updateVisit: actions.updateVisit, upload, onChanged: () => void changed++ }, () => null);
        const NotSentPart = elementOf(after.tree(), "NotSent")!;
        const part = mountHooks(NotSentPart.type as unknown as (p: Record<string, unknown>) => unknown, NotSentPart.props, () => null);
        await settle();
        const line = () => textOf(html(createElement("div", null, part.tree() as never)));
        const press = (label: string) => (elementWhere(part.tree(), (e) => e.props.children === label)!.props.onClick as () => void)();
        const first = line();
        press("Send them");
        await settle();
        const still = line();
        net = true;
        press("Send them");
        press("Send them");
        await settle();
        eq("the visit's page: '2 photos not sent. Send them'; a try that fails keeps them and says why; one that works sends each once, to its own place", [first.includes("2 photos not sent. Send them"), still.includes("2 photos not sent.") && still.includes("Couldn't reach the server."), sentTo, line(), rows.size, changed], [true, true, [["v9", 0, 100], ["v9", 1, 200]], "Sent.", 0, 1]);
        part.unmount();
        after.unmount();

        // Save while the location is still being found.
        dropNote("v9");
        const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
        let answer: ((p: unknown) => void) | null = null;
        Object.defineProperty(globalThis, "navigator", { value: { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => void (answer = ok) } }, configurable: true });
        const pos = { coords: { latitude: -33.8, longitude: 151.2, accuracy: 9 } };
        const f = open();
        f.type("placeName", "Harbour Deck");
        f.tap("Pin where I am");
        const looking = f.text().includes(LOCATING);
        f.tap("Save check-in");
        await settle();
        answer!(pos);
        eq("Save while locating never waits: it goes without the pin, and a late answer changes nothing", [looking, saves.at(-1)?.placeName, saves.at(-1)?.location, savedNote("v9")?.noPin], [true, "Harbour Deck", null, true]);
        f.m.unmount();
        const drawn = html(createElement(VisitAfter, { visit, others: 0, photos: [], updateVisit: actions.updateVisit }));
        check("…and the visit's page says so, with Add it; one that has a pin, or a page opened later, says nothing", textOf(drawn).includes("Saved without the pin.") && textOf(drawn).includes("Add it") && !html(createElement(VisitAfter, { visit: { ...visit, location: LUMEN_LATEST.location }, others: 0, photos: [], updateVisit: actions.updateVisit })).includes("Add it"), textOf(drawn));
        const pin = elementOf(mountHooks(VisitAfter as (p: Parameters<typeof VisitAfter>[0]) => unknown, { visit, others: 0, photos: [], updateVisit: actions.updateVisit }, () => null).tree(), "AddPin")!;
        const add = mountHooks(pin.type as unknown as (p: Record<string, unknown>) => unknown, pin.props, () => null);
        answer = null;
        const asked = answer;
        (elementWhere(add.tree(), (e) => e.props.children === "Add it")!.props.onClick as () => void)();
        answer!(pos);
        await settle();
        eq("Add it asks on its tap and saves the visit as it was, with the pin, and touches no photo", [asked, saves.at(-1)?.location, saves.at(-1)?.placeName, removes.at(-1)], [null, { lat: -33.8, lng: 151.2, accuracyM: 9 }, LUMEN_LATEST.placeName, null]);
        add.unmount();

        // The first Save cuts the look off and fails; the second one works.
        dropNote("v9");
        const cut = open();
        cut.type("placeName", "Harbour Deck");
        cut.tap("Pin where I am");
        down = true;
        cut.tap("Save check-in");
        await settle();
        down = false;
        cut.tap("Save check-in");
        await settle();
        eq("a Save after one that failed still says it went without its pin", [saves.at(-1)?.location, savedNote("v9")?.noPin], [null, true]);
        cut.m.unmount();
        dropNote("v9");
        const gaveUp = open();
        gaveUp.type("placeName", "Harbour Deck");
        gaveUp.tap("Pin where I am");
        gaveUp.tap("Stop looking");
        gaveUp.tap("Save check-in");
        await settle();
        eq("…a look the user stopped is not missed", savedNote("v9")?.noPin, false);
        gaveUp.m.unmount();
        const h = open();
        h.type("placeName", "Harbour Deck");
        h.tap("Pin where I am");
        answer!(pos);
        h.tap("Save check-in");
        await settle();
        eq("a location already found goes along", [saves.at(-1)?.location, savedNote("v9")?.noPin], [{ lat: -33.8, lng: 151.2, accuracyM: 9 }, false]);
        h.m.unmount();
        if (nav) Object.defineProperty(globalThis, "navigator", nav);

        // Next on the name.
        const doc = document as unknown as { getElementById: (id: string) => unknown };
        const plainGet = doc.getElementById;
        const went: string[] = [];
        doc.getElementById = (id) => ({ focus: () => void went.push(id) });
        const n = open();
        const name = elementWhere(n.m.tree(), (e) => e.props.name === "placeName")!.props;
        (name.onKeyDown as (e: unknown) => void)({ key: "Enter", nativeEvent: { isComposing: false }, preventDefault() {} });
        const stars = elementOf(n.m.tree(), "StarInput")!.props;
        eq("Next on the name goes to the stars", [went, stars.focusId, stars.lead], [[stars.focusId], stars.focusId, true]);
        n.tap("Cancel", "onNavigate");
        n.m.unmount();
        const lookout = FIXTURE_VISITS.find((v) => v.kind === "scenery" && v.tags.length > 0 && v.address)!;
        const b4 = open({ knownPlaces: [lookout.placeName] });
        b4.type("placeName", lookout.placeName.slice(0, 3).toLowerCase());
        // Moving the focus leaves the name at once: its blur answers for the letters it was last drawn with.
        const leaveName = elementWhere(b4.m.tree(), (e) => e.props.name === "placeName")!.props.onBlur as () => void;
        doc.getElementById = (id) => ({ focus: () => (went.push(id), leaveName()) });
        b4.tap(lookout.placeName);
        const lead = elementOf(b4.m.tree(), "StarInput")!;
        eq(
          "a tap on Been before takes the name with its place's kind, tags and address, though the name is left with a few letters in it, and goes on to the stars",
          [b4.value("placeName"), b4.value("placeAddress"), elementOf(b4.m.tree(), "TagInput")!.props.tags, lead.props.name, went.length],
          [lookout.placeName, lookout.address, lookout.tags, LEAD_RATING.scenery, 2]
        );
        check("the stars stay the same control when the kind changes, so the focus given to them is not lost", lead.key === null && lead.props.focusId === went[1]);
        doc.getElementById = plainGet;
        b4.tap("Cancel", "onNavigate");
        b4.m.unmount();

        // Save pressed while a photo is still being prepared.
        let ready: ((v: unknown) => void) | null = null;
        const slow = open({ encode: () => new Promise((ok) => (ready = ok as never)) });
        slow.pick(700);
        slow.type("placeName", "Slow Photo");
        const before = saves.length;
        slow.tap("Save check-in");
        const waited = [saves.length - before, slow.has("Saving…")];
        ready!({ ok: true, value: shot(700) });
        await settle();
        eq("Save pressed while a photo is prepared goes by itself once it is", [waited, saves.length - before, sentTo.at(-1)], [[0, true], 1, ["v9", 0, 700]]);
        slow.m.unmount();

        // …and one that can't be prepared after all.
        const unread = "This photo couldn't be read.";
        const bad = open({ encode: () => new Promise((ok) => (ready = ok as never)) });
        bad.pick(700);
        bad.type("placeName", "Bad Photo");
        const upToNow = saves.length;
        const wasDone = done.length;
        bad.tap("Save check-in");
        ready!({ ok: false, error: unread });
        await settle();
        eq("a photo that can't be added stops the Save that waited for it, and the form says so", [saves.length - upToNow, done.length - wasDone, bad.text().includes(PHOTO_LEFT_OUT), bad.has("Save check-in")], [0, 0, true, true]);
        bad.tap("Save check-in");
        await settle();
        eq("…the next Save goes without it", [saves.length - upToNow, done.length - wasDone], [1, 1]);
        bad.m.unmount();
        const swapped = open({ encode: () => new Promise((ok) => (ready = ok as never)) });
        swapped.pick(700);
        swapped.type("placeName", "Bad Photo");
        swapped.tap("Save check-in");
        ready!({ ok: false, error: unread });
        await settle();
        const refused = (elementOf(swapped.m.tree(), "PhotoPicker")!.props.items as { key: string }[])[0].key;
        (elementOf(swapped.m.tree(), "PhotoPicker")!.props.onRemove as (key: string) => void)(refused);
        check("…and its line goes with the photo", !swapped.text().includes(PHOTO_LEFT_OUT));
        swapped.tap("Cancel", "onNavigate");
        swapped.m.unmount();

        // One draft in two windows: a browser tab, and the installed app.
        const tab = open();
        tab.pick(900);
        await settle();
        tab.type("placeName", "Harbour Deck");
        const app = open();
        await settle();
        const both = [tab.photos(), app.photos()];
        app.tap("Save check-in");
        await settle();
        const first1 = saves.at(-1)?.clientId;
        tab.type("placeName", "Fig Tree Park");
        tab.tap("Save check-in");
        await settle();
        eq("one draft open in two windows is saved as two visits: each Save has its own key, and the first is not written over", [both, saves.at(-1)?.placeName, typeof first1, saves.at(-1)?.clientId !== first1], [[[900], [900]], "Fig Tree Park", "string", true]);
        app.m.unmount();
        tab.m.unmount();
        const again1 = open();
        again1.type("placeName", "Harbour Deck");
        down = true;
        again1.tap("Save check-in");
        await settle();
        const lostKey = saves.at(-1)?.clientId;
        down = false;
        again1.tap("Save check-in");
        await settle();
        check("…while a Save that found no server is sent again under its own key", saves.at(-1)?.clientId === lostKey && lostKey !== undefined);
        again1.m.unmount();
        eq("nothing of them is left on the device", [store.has(PLACE_DRAFT_KEY), rows.size], [false, 0]);

        // An Edit's text, and its unsent photo.
        await keepUnsent("v1", [{ ord: 1, photo: shot(800) }]);
        const editDraft = draftOfVisit(LUMEN_LATEST, fixturePhotos(LUMEN_LATEST.id, 1));
        const edit = () => open({ mode: "edit", visitId: "v1", draft: editDraft });
        const e1 = edit();
        await settle();
        eq("an Edit shows the visit's photo that never got through, to send with it", e1.photos(), ["stored", 800]);
        e1.type("summary", "Half a new line");
        e1.m.unmount();
        const e2 = edit();
        eq("an Edit's typed text is back after Back, said so, with Clear", [e2.value("summary"), e2.text().includes(TEXT_BACK), e2.has("Clear")], ["Half a new line", true, true]);
        e2.tap("Clear");
        eq("…and Clear shows the visit's own again", [e2.value("summary"), e2.text().includes(TEXT_BACK), [...store.keys()]], [LUMEN_LATEST.summary, false, []]);
        await settle();
        e2.type("summary", "Now saved");
        e2.tap("Save changes");
        await settle();
        eq("…a save clears it, and sends the photo after those the visit keeps", [[...store.keys()], sentTo.at(-1), rows.size], [[], ["v1", 1, 800], 0]);
        e2.m.unmount();
        const e3 = edit();
        const tagsOfForm = (f: typeof e3) => elementOf(f.m.tree(), "TagInput")!.props as unknown as { tags: string[]; typed: string; onChange: (t: string[]) => void; onTyped: (t: string) => void };
        tagsOfForm(e3).onTyped("quiet");
        // As TagInput adds one: both calls from the one event, so both from what was drawn before it.
        const { tags: had, onChange, onTyped } = tagsOfForm(e3);
        onChange([...had, "quiet"]);
        onTyped("");
        e3.m.unmount();
        const e4 = edit();
        eq("a tag added in an Edit is back after Back, once, and its line is empty", [tagsOfForm(e4).tags, tagsOfForm(e4).typed, e4.text().includes(TEXT_BACK)], [[...LUMEN_LATEST.tags, "quiet"], "", true]);
        e4.tap("Clear");
        e4.m.unmount();
      })
    );
    await withPhotos(undefined, async () =>
      onDevice(async () => {
        const a = open();
        a.pick(100);
        await settle();
        a.type("placeName", "Harbour Deck");
        a.m.unmount();
        const b = open();
        await settle();
        eq("with no IndexedDB the words are back alone, and nothing is said of the photo", [b.value("placeName"), b.photos(), b.text().includes(DRAFT_BACK), /photo[^s]* (?:is|are|and)/i.test(b.text())], ["Harbour Deck", [], true, false]);
        b.m.unmount();
      })
    );
  } finally {
    URL.createObjectURL = urls.create;
    URL.revokeObjectURL = urls.revoke;
  }
  eq("the ordinals", [1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(nth), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "102nd", "111th"]);
  eq("what a saved visit says", [savedLineOf({ place: 4, noPin: false }, 0), savedLineOf({ place: 1, noPin: false }, 0), savedLineOf({ place: null, noPin: false }, 2), savedLineOf({ place: null, noPin: false }, 0)], ["Saved. Your 4th place.", "Saved. Your first place.", "Saved. Your 3rd visit here.", "Saved."]);
}

async function afterWriteChecks() {
  console.log("— after a write");
  type Page = { url: string; sameDocument: boolean };
  const g = globalThis as unknown as Record<string, unknown>;
  const names = ["window", "document", "fetch", "navigator"] as const;
  const real = names.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  const tick = () => new Promise((r) => setTimeout(r, 60));
  let up = true;
  let asked = 0;
  let timers = 0;
  const did: string[] = [];
  let pages: Page[] = [];
  let index = 0;
  const win = new EventTarget() as EventTarget & Record<string, unknown>;
  const doc = new EventTarget() as EventTarget & Record<string, unknown>;
  const looks = new Map<number, () => void>();
  const at = (path: string, sameDocument = true): Page => ({ url: `https://app.test${path}`, sameDocument });
  const start = (paths: Page[]) => {
    pages = paths;
    index = paths.length - 1;
    did.length = 0;
    asked = 0;
  };
  const now = () => new URL(pages[index].url).pathname;
  const router = {
    replace: (href: string) => {
      did.push(`replace ${href}`);
      pages = [...pages.slice(0, index), at(href)];
    },
    back: () => {
      did.push("back");
      setTimeout(() => {
        index--;
        win.dispatchEvent(new Event("popstate"));
      }, 0);
    },
    refresh: () => void did.push(`refresh ${now()}`),
  };
  const set = (n: string, value: unknown) => Object.defineProperty(globalThis, n, { value, configurable: true, writable: true });
  Object.assign(win, {
    setTimeout,
    clearTimeout,
    setInterval: (fn: () => void, ms: number) => {
      check("a waiting refresh looks again every half minute", ms === SERVER_LOOK_MS && ms === 30_000);
      looks.set(++timers, fn);
      return timers;
    },
    clearInterval: (n: number) => void looks.delete(n),
    navigation: { get currentEntry() { return { index }; }, entries: () => pages },
  });
  doc.visibilityState = "visible";
  set("window", win);
  set("document", doc);
  set("navigator", { onLine: true });
  set("fetch", async () => {
    asked++;
    if (!up) throw new TypeError("Failed to fetch");
    return new Response(null, { status: 200 });
  });
  const here = () => true;
  try {
    // A photo that didn't send because the signal dropped.
    up = false;
    start([at("/places"), at("/places/new")]);
    afterWrite(router, null, here);
    await tick();
    check("a photo lost with the connection: the server is asked first, and with no answer nothing refreshes (offline a refresh is the browser's error page, and the unsent photos go with it)", asked === 1 && did.length === 0, `${asked} ${did.join(", ")}`);
    for (const fn of looks.values()) fn();
    await tick();
    check("…it looks again while the network is down, and still leaves the page alone", asked === 2 && did.length === 0, `${asked} ${did.join(", ")}`);
    afterWrite(router, null, here);
    await tick();
    check("…a second failed try waits in place of the first, never beside it", looks.size === 1 && did.length === 0, String(looks.size));
    doc.visibilityState = "hidden";
    up = true;
    win.dispatchEvent(new Event("online"));
    await tick();
    check("…a page nobody is looking at waits", did.length === 0, did.join(", "));
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    await tick();
    eq("…and once the server answers it refreshes, once, and stops looking", [did, looks.size], [["refresh /places/new"], 0]);
    win.dispatchEvent(new Event("online"));
    await tick();
    eq("…for good", did, ["refresh /places/new"]);

    // The user left while it was sent, and the network went.
    up = false;
    start([at("/places"), at("/places/new"), at("/today")]);
    afterWrite(router, "/places/v1", () => false);
    await tick();
    check("a user who left is never pulled back, and with no network the page they moved to is left alone", did.length === 0, did.join(", "));
    up = true;
    win.dispatchEvent(new Event("online"));
    await tick();
    eq("…it refreshes where they are once the server answers", [did, now()], [["refresh /today"], "/today"]);

    // Where a saved, cancelled or deleted page leaves the history.
    const leave = async (from: Page[], to: string) => {
      start(from);
      afterWrite(router, to, here);
      await tick();
      return [did.slice(), pages.slice(0, index + 1).map((p) => new URL(p.url).pathname)];
    };
    eq("a new check-in: its visit takes the form's place, then a refresh", await leave([at("/places"), at("/places/new")], "/places/v1"), [["replace /places/v1", "refresh /places/v1"], ["/places", "/places/v1"]]);
    eq("an edit opened from its visit goes back to it and refreshes it there, so the next Back is Visits, not the same visit again", await leave([at("/places"), at("/places/v1"), at("/places/v1/edit")], "/places/v1"), [["back", "refresh /places/v1"], ["/places", "/places/v1"]]);
    eq("a check-in cancelled goes back to Visits: the form is behind nothing", await leave([at("/today"), at("/places"), at("/places/new")], "/places"), [["back", "refresh /places"], ["/today", "/places"]]);
    eq("…opened from another section, Visits takes its place", await leave([at("/today"), at("/places/new")], "/places"), [["replace /places", "refresh /places"], ["/today", "/places"]]);
    eq("a deleted visit goes back to the list it was opened from", await leave([at("/places"), at("/places/v1")], "/places"), [["back", "refresh /places"], ["/places"]]);
    eq("a page from before a reload is not gone back to (that is a full load), nor is one with no page before it", [(await leave([at("/places/v1", false), at("/places/v1/edit")], "/places/v1"))[0], (await leave([at("/places/v1/edit")], "/places/v1"))[0]], [["replace /places/v1", "refresh /places/v1"], ["replace /places/v1", "refresh /places/v1"]]);
    win.navigation = undefined;
    eq("a browser that can't say what came before: the page takes the form's place", (await leave([at("/places/v1"), at("/places/v1/edit")], "/places/v1"))[0], ["replace /places/v1", "refresh /places/v1"]);
  } finally {
    names.forEach((n, i) => {
      const d = real[i];
      if (d) Object.defineProperty(globalThis, n, d);
      else delete g[n];
    });
  }
}

function chainChecks() {
  console.log("— chain");
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check(
    "life:check runs this check right after work-orders-check, before character-check; npm run places:check runs it alone",
    pkg.scripts["life:suite"].includes("tsx scripts/work-orders-check.ts && tsx scripts/places-check.ts && tsx scripts/character-check.ts") && pkg.scripts["places:check"] === "tsx scripts/places-check.ts"
  );
}

(async () => {
  const logged: string[] = [];
  const realError = console.error;
  const realWarn = console.warn;
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  console.warn = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  try {
    await serverChecks(logged);
  } catch (e) {
    check("the server checks run", false, `${(e as Error).name}: ${(e as Error).message}`);
  } finally {
    console.error = realError;
    console.warn = realWarn;
  }
  try {
    await cancelChecks();
  } catch (e) {
    check("the Cancel checks run", false, String(e));
  }
  try {
    await moreChecks();
    await againChecks();
  } catch (e) {
    check("the Check in here again checks run", false, String(e));
  }
  try {
    await photoStoreChecks();
    await afterSaveChecks();
  } catch (e) {
    check("the photo checks run", false, String(e));
  }
  try {
    await afterWriteChecks();
  } catch (e) {
    check("the after-write checks run", false, String(e));
  }
  try {
    await tailwindCollisions();
  } catch (e) {
    check("the Tailwind probe runs", false, String(e));
  }
  chainChecks();
  check("rendering called no action", FAKE_CALLS.length === 0, FAKE_CALLS.join(", "));
  console.log(`\nplaces-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
