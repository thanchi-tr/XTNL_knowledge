"use client";

/**
 * Places › Visits (/places), a photo journal: a search box with Check in beside it, and every place newest first
 * (places.ts placesListOf), each with its photo large, its name, its stars and day, and a line of the comment. Two
 * columns where there is room. A place visited more than once is one card with its average: it opens the newest visit,
 * and its photo and its words are each from the newest visit that has any, so a quick visit saved without a photo never
 * hides the good one (words from an earlier visit say their own day). "3 visits" under it opens each one's row. The search folds case, spacing and accents and keeps the places with any visit whose name, address or
 * summary hold every word (places.ts searchListOf); a place's count and average are always all of its visits. It
 * filters what is already on the page: nothing is sent and nothing goes in the URL. Under it, one tap narrows the list
 * to a kind of place, to favourites, or to a tag (only the ones there are, places.ts filterOf).
 *
 * States: not ready (the tables aren't on this database yet), the read failed (never drawn as an empty list), empty,
 * and no match. `retry` is the page's Try again (PlacesRoutes), drawn when the read failed. `initialQuery`, `initialFilter` and `initiallyOpen` are a fixture's (no match, a filter on, a group opened); the page passes none.
 */
import { useDeferredValue, useId, useMemo, useState, type ReactNode } from "react";
import type { DayKey } from "@/lib/life-day";
import {
  KIND_PLURALS,
  NO_FILTER,
  PLACES_EMPTY,
  PLACES_LOAD_FAILED,
  PLACES_NEW_PATH,
  PLACES_NOT_READY,
  PLACE_KINDS,
  dayWordsOf,
  filterOf,
  firstLineOf,
  isFavourite,
  newestWith,
  placeTagsOf,
  placesListOf,
  searchListOf,
  tagsOf,
  visitHref,
  visitsOf,
  type ListEntry,
  type PlacesFilter,
  type PlacesView,
  type VisitView,
} from "@/lib/places";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Stars } from "./Stars";
import { PlaceCard } from "./VisitCard";

export const NO_MATCH = "Nothing found.";
/** The most tags offered over the list. */
const TAGS_SHOWN = 10;

/** The search and the filter as last left, so opening a visit and going back finds the same list. This page load only. */
const last: { query: string; filter: PlacesFilter } = { query: "", filter: NO_FILTER };

/** A remembered tag no visit has any more is let go. */
function stillThere(f: PlacesFilter, view: PlacesView): PlacesFilter {
  return f.tag !== null && !tagsOf(view.visits).some((t) => t.key === f.tag) ? { ...f, tag: null } : f;
}

/** One tap each: the kinds there are, Favourites, and the most used tags. Nothing when there is nothing to tell apart. */
function Filters({ view, filter, onChange }: { view: PlacesView; filter: PlacesFilter; onChange: (f: PlacesFilter) => void }) {
  const { kinds, favourites, tags } = useMemo(() => {
    const entries = placesListOf(view.visits);
    const all = tagsOf(view.visits);
    const tags = all.slice(0, TAGS_SHOWN);
    // The tag that is on stays on the page, however few use it.
    const on = filter.tag !== null && !tags.some((t) => t.key === filter.tag) ? all.find((t) => t.key === filter.tag) : undefined;
    return {
      kinds: PLACE_KINDS.filter((k) => filter.kind === k || entries.some((e) => visitsOf(e)[0].kind === k)),
      favourites: filter.favourites || entries.some((e) => isFavourite(visitsOf(e))),
      tags: on ? [...tags, on] : tags,
    };
  }, [view.visits, filter]);
  if (kinds.length < 2 && !favourites && tags.length === 0) return null;
  const chip = (key: string, label: ReactNode, on: boolean, next: PlacesFilter) => (
    <button key={key} type="button" className="pl-chip" aria-pressed={on} onClick={() => onChange(next)}>
      {label}
    </button>
  );
  return (
    <div className="pl-filters" role="group" aria-label="Show only">
      {(kinds.length > 1 || favourites) && (
        <div className="pl-chips pl-slide">
          {favourites && chip("favourites", "Favourites", filter.favourites, { ...filter, favourites: !filter.favourites })}
          {kinds.length > 1 && kinds.map((k) => chip(k, KIND_PLURALS[k], filter.kind === k, { ...filter, kind: filter.kind === k ? null : k }))}
        </div>
      )}
      {tags.length > 0 && <div className="pl-chips pl-slide">{tags.map((t) => chip(`t:${t.key}`, t.tag, filter.tag === t.key, { ...filter, tag: filter.tag === t.key ? null : t.key }))}</div>}
    </div>
  );
}

/** The first card with a photo: its picture loads at once, the rest as they scroll in. */
function firstWithPhoto(entries: readonly ListEntry[]): string | null {
  return entries.find((e) => visitsOf(e).some((v) => v.thumb))?.key ?? null;
}

function SingleVisit({ visit, today, showKind, eager }: { visit: VisitView; today: DayKey; showKind: boolean; eager: boolean }) {
  return (
    <PlaceCard
      id={visit.id}
      name={visit.placeName}
      favourite={visit.favourite}
      thumb={visit.thumb}
      stars={visit.overall === null ? null : <Stars score={visit.overall} />}
      kind={showKind ? visit.kind : null}
      day={dayWordsOf(visit.day, today)}
      words={firstLineOf(visit.summary)}
      tags={visit.tags}
      eager={eager}
    />
  );
}

function PlaceGroup({ entry, today, showKind, eager, initiallyOpen = false }: { entry: Extract<ListEntry, { kind: "place" }>; today: DayKey; showKind: boolean; eager: boolean; initiallyOpen?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const latest = entry.latest;
  const said = newestWith(entry.visits, (v) => v.summary);
  const line = firstLineOf(said?.summary);
  return (
    <div data-place={entry.placeKey}>
      <PlaceCard
        id={latest.id}
        name={entry.placeName}
        favourite={isFavourite(entry.visits)}
        thumb={newestWith(entry.visits, (v) => v.thumb)?.thumb ?? null}
        stars={entry.average === null ? null : <Stars score={entry.average} label="Average" />}
        kind={showKind ? latest.kind : null}
        day={
          <>
            Last visit{" "}
            {dayWordsOf(latest.day, today)}
          </>
        }
        words={line && said && said.id !== latest.id ? `${dayWordsOf(said.day, today)}: ${line}` : line}
        tags={placeTagsOf(entry.visits)}
        eager={eager}
      />
      <button type="button" className="pl-toggle" aria-expanded={open} aria-controls={`${id}-v`} aria-label={`${open ? "Hide" : "Show"} the ${entry.count} visits`} onClick={() => setOpen((o) => !o)}>
        <span>{entry.count} visits</span>
        <Icon name="chev" />
      </button>
      {open && (
        <ul id={`${id}-v`} className="pl-visits">
          {entry.visits.map((v) => {
            const l = firstLineOf(v.summary);
            return (
              <li key={v.id}>
                <Link href={visitHref(v.id)} className="pl-row" data-visit={v.id}>
                  <span className="pl-meta">
                    <span className="pl-score">{dayWordsOf(v.day, today)}</span>
                    <Stars score={v.overall} />
                  </span>
                  {l && <span className="pl-line">{l}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function PlacesList({ view, retry, initialQuery, initialFilter, initiallyOpen = false }: { view: PlacesView; retry?: ReactNode; initialQuery?: string; initialFilter?: PlacesFilter; initiallyOpen?: boolean }) {
  const id = useId();
  const [query, setQueryNow] = useState(initialQuery ?? last.query);
  const [picked, setFilterNow] = useState<PlacesFilter>(initialFilter ?? last.filter);
  const filter = useMemo(() => stillThere(picked, view), [picked, view]);
  function setQuery(q: string) {
    setQueryNow(q);
    last.query = q;
  }
  function setFilter(f: PlacesFilter) {
    setFilterNow(f);
    last.filter = f;
  }
  const deferred = useDeferredValue(query);
  const entries = useMemo(() => searchListOf(view.visits, deferred).filter(filterOf(filter)), [view.visits, deferred, filter]);

  // The top bar says Visits: here it is for a screen reader, and where the focus goes after Try again (PlacesRoutes).
  const heading = <h2 className="sr-only">Visits</h2>;
  const checkIn = (
    <Button variant="primary" href={PLACES_NEW_PATH} icon="plus">
      Check in
    </Button>
  );

  if (!view.ready) {
    return (
      <div className="pl-page" data-state={view.failed ? "failed" : "not-ready"}>
        {heading}
        <p className="t-body pl-note">{view.failed ? PLACES_LOAD_FAILED : PLACES_NOT_READY}</p>
        <div className="pl-acts">
          {view.failed && retry}
          {checkIn}
        </div>
      </div>
    );
  }
  if (view.visits.length === 0) {
    return (
      <div className="pl-page pl-first" data-state="empty">
        {heading}
        <p className="pl-lead">{PLACES_EMPTY}</p>
        <div className="pl-acts">
          <Button variant="primary" size="lg" href={PLACES_NEW_PATH} icon="plus">
            Add your first place
          </Button>
        </div>
      </div>
    );
  }
  const eagerKey = firstWithPhoto(entries);
  const showKind = filter.kind === null;
  return (
    <div className="pl-page" data-state="list">
      {heading}
      <div className="pl-head">
        <div className="pl-search" role="search">
          <label className="sr-only" htmlFor={`${id}-q`}>
            Search visits
          </label>
          <Icon name="search" />
          <input id={`${id}-q`} className="pl-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" autoComplete="off" enterKeyHint="search" />
        </div>
        {checkIn}
      </div>
      <Filters view={view} filter={filter} onChange={setFilter} />
      {entries.length === 0 ? (
        <div className="pl-body">
          <p className="t-body pl-note" role="status">
            {NO_MATCH}
          </p>
          <div className="pl-acts">
            {query.trim() !== "" && (
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  document.getElementById(`${id}-q`)?.focus();
                }}
              >
                Clear search
              </Button>
            )}
            {(filter.kind || filter.favourites || filter.tag) && (
              <Button variant="secondary" onClick={() => setFilter(NO_FILTER)}>
                Show every kind
              </Button>
            )}
          </div>
        </div>
      ) : (
        <ul className="pl-list pl-shots" aria-label="Visits, newest first">
          {entries.map((e) => (
            <li key={e.key}>
              {e.kind === "visit" ? (
                <SingleVisit visit={e.visit} today={view.today} showKind={showKind} eager={e.key === eagerKey} />
              ) : (
                <PlaceGroup entry={e} today={view.today} showKind={showKind} eager={e.key === eagerKey} initiallyOpen={initiallyOpen} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
