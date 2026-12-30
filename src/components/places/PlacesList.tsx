"use client";

/**
 * Places › Visits (/places): Check in, a search box, and every visit newest first (places.ts placesListOf). A place
 * visited once is its card (its thumbnail, the place, its stars, the day, the summary's first line); a place visited
 * more than once is one card for its newest visit with the count and the average, and "Show the n visits" opens each
 * one's row. The search folds case, spacing and accents and keeps the places with any visit whose name, address or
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
  KIND_LABELS,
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
  lastVisitLineOf,
  placeTagsOf,
  placesListOf,
  searchListOf,
  tagsOf,
  visitHref,
  visitsLineOf,
  visitsOf,
  type ListEntry,
  type PlacesFilter,
  type PlacesView,
} from "@/lib/places";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Stars } from "./Stars";
import { PlaceName, TagLine, Thumb, VisitCard } from "./VisitCard";

export const NO_MATCH = "No visits match that.";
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

function PlaceGroup({ entry, today, initiallyOpen = false }: { entry: Extract<ListEntry, { kind: "place" }>; today: DayKey; initiallyOpen?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const latest = entry.latest;
  const line = firstLineOf(latest.summary);
  return (
    <div className="card pl-group" data-place={entry.placeKey}>
      <Link href={visitHref(latest.id)} className="pl-card" data-visit={latest.id}>
        <Thumb visit={latest} />
        <span className="pl-body">
          <PlaceName name={entry.placeName} favourite={isFavourite(entry.visits)} />
          <span className="pl-meta">
            <Stars score={entry.average} bare label="Average" />
            <span>{KIND_LABELS[latest.kind]}</span>
            <span>{visitsLineOf(entry.count, entry.average)}</span>
            <span>{lastVisitLineOf(latest.day, today)}</span>
          </span>
          <TagLine tags={placeTagsOf(entry.visits)} />
          {line && <span className="pl-line">{line}</span>}
        </span>
      </Link>
      <button type="button" className="pl-toggle" aria-expanded={open} aria-controls={`${id}-v`} onClick={() => setOpen((o) => !o)}>
        <span>{open ? `Hide the ${entry.count} visits` : `Show the ${entry.count} visits`}</span>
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

  const head = (
    <div className="pl-head">
      <h2 className="t-display-m">Visits</h2>
      <Button variant="primary" href={PLACES_NEW_PATH} icon="plus">
        Check in
      </Button>
    </div>
  );

  if (!view.ready) {
    return (
      <div className="pl-page" data-state={view.failed ? "failed" : "not-ready"}>
        {head}
        <p className="t-body pl-note">{view.failed ? PLACES_LOAD_FAILED : PLACES_NOT_READY}</p>
        {view.failed && retry && <div className="pl-acts">{retry}</div>}
      </div>
    );
  }
  if (view.visits.length === 0) {
    return (
      <div className="pl-page" data-state="empty">
        {head}
        <p className="t-body pl-note">{PLACES_EMPTY}</p>
      </div>
    );
  }
  return (
    <div className="pl-page" data-state="list">
      {head}
      <div className="pl-search" role="search">
        <label className="sr-only" htmlFor={`${id}-q`}>
          Search visits
        </label>
        <Icon name="search" />
        <input id={`${id}-q`} className="pl-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search places" autoComplete="off" enterKeyHint="search" />
      </div>
      <Filters view={view} filter={filter} onChange={setFilter} />
      {entries.length === 0 ? (
        <div className="pl-body">
          <p className="t-body pl-note" role="status">
            {NO_MATCH}
          </p>
          {(filter.kind || filter.favourites || filter.tag) && (
            <div className="pl-acts">
              <Button variant="secondary" onClick={() => setFilter(NO_FILTER)}>
                Show every kind
              </Button>
            </div>
          )}
        </div>
      ) : (
        <ul className="pl-list" aria-label="Visits, newest first">
          {entries.map((e) => (
            <li key={e.key}>{e.kind === "visit" ? <VisitCard visit={e.visit} today={view.today} /> : <PlaceGroup entry={e} today={view.today} initiallyOpen={initiallyOpen} />}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
