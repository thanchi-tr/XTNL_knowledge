"use client";

/**
 * The Brain (/library): one search over everything, and what is behind it.
 *
 *   home      nothing searched or filtered: what is due, Recent, a suggested connection, Fields (BrainHome.tsx), then
 *             the ways into the whole list: All, and those of Due · Fading · Mastered · Struggling that hold any, and
 *             Filters (a sheet). With no idea and no note yet, only the search field and the first card (FirstCard.tsx)
 *   search    with a query: matching notes, "Best matches" (one flat ranked list, bestMatches), then "Elsewhere". When
 *             nothing holds the words as typed, close matches, and it says so (library-model searchBrain)
 *   list      with a status or a filter (or ?view=all): sections by Field, grouped by Topic (a Domain; foldable, with
 *             its level), most urgent first; or by collection (?by=collection), each with its level and recall
 *   notes     ?view=notes: every thought still kept as a note, the ones that wait for your answer first
 *
 * Every filter lives in the URL (library-model: parseFilters / filtersToParams), written with history.replaceState so
 * Back is not flooded; leaving the home pushes once, so Back returns to it. Opening an idea pushes ?idea=<id>, so Back
 * closes it: the kit Sheet, a bottom sheet on compact, a right drawer from 600. Its own page is /library/[id].
 *
 * Faceted search: OR inside a family, AND across families.
 */
import "./study.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LIBRARY_SEARCH_EVENT, LIBRARY_SEARCH_PARAM, ariaKeysOf } from "@/lib/shortcuts";
import type { CollectionLabel, QuestionType } from "@prisma/client";
import { ideaHistory, ideaVariants } from "@/app/actions/ideas";
import { DIFFICULTY_META, type DifficultyBand } from "@/lib/difficulty";
import { QUESTION_TYPES } from "@/lib/idea-payload";
import { PASS_WORDS, wordsOf } from "@/lib/brain-search";
import { answersWanted, wantsAnswer } from "@/lib/note-card";
import { foldText } from "@/lib/fold-text";
import { Button, IconButton } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { SectionHeader } from "@/components/ui/Tabs";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { dayKeyOf } from "@/lib/life-day";
import { AnswersWanted, Collections, Connected, DueToday, Fields, Recent } from "./BrainHome";
import { FirstCard } from "./FirstCard";
import { Elsewhere } from "./Elsewhere";
import { IdeaDetail, type Loaded } from "./IdeaDetail";
import { IdeaRow } from "./IdeaRow";
import { FieldSheet } from "./FieldSheet";
import { NoteList } from "./NoteList";
import { focusFirstNew } from "./focus";
import { useHydrated } from "./useHydrated";
import { byDomainLevel, collectionsOf, recallText, type FieldSummary } from "./field-model";
// Revision 5, lane 9 (contracts ruling 67): pv.named after a Domain Gemini named
import { DomainName } from "@/components/glyph/NamedMark";
import {
  COLLECTION_LABELS,
  COLLECTION_NAME,
  DIFFICULTY_BANDS,
  EMPTY_FILTERS,
  LEVEL_FILTER_MAX,
  STATUSES,
  STATUS_NAME,
  TYPE_NAME,
  URL_KEYS,
  byUrgency,
  dueTodayOf,
  facetCount,
  filtersToParams,
  historyOf,
  ideaHeadline,
  isUnfiltered,
  levelText,
  matchesFilters,
  parseFilters,
  plural,
  rowSnippet,
  searchBrain,
  searchText,
  statusCounts,
  toggle,
  type BrainNote,
  type IdeaHistory,
  type LibraryField,
  type LibraryFilters,
  type LibraryIdea,
  type LibraryStatus,
} from "./library-model";

export type { LibraryIdea } from "./library-model";

interface Props {
  ideas: LibraryIdea[];
  /** The thoughts still kept as notes, newest first (brain-server.ts loadNotes). */
  notes: BrainNote[];
  fields: LibraryField[];
  /** Every Field's summary (field-insight.ts loadFieldInsights): the Field pop-up. */
  summaries: FieldSummary[];
  allTags: string[];
  /** Request time (ms), so server and browser agree on "due". */
  now: number;
}

/** Rows shown per field before "Show all" (across its Domain groups, in order), and in Best matches. */
const SECTION_CAP = 40;
/** The URL key of the two lists that no filter asks for: every idea, every note. */
const VIEW_KEY = "view";
/** ?by=collection: the list grouped by collection, not by Field. */
const GROUP_KEY = "by";
/** The quick chips: every status but Archived (that one lives in the filter sheet). */
const QUICK: LibraryStatus[] = STATUSES.filter((s) => s !== "archived");

/** What the search box knows of the URL: the query last read from it, and those it sent that have not come back yet. */
export interface QuerySync {
  seen: string;
  sent: readonly string[];
}

/** What `q` reads as once it has been through the URL (trimmed, capped). */
export function urlQueryOf(q: string): string {
  return parseFilters(filtersToParams({ ...EMPTY_FILTERS, q })).q;
}

/** The box is about to send its own words. */
export function querySent(sync: QuerySync, q: string): QuerySync {
  return { ...sync, sent: [...sync.sent, urlQueryOf(q)] };
}

/**
 * The URL now says `urlQ`. One of the box's own queries coming back changes nothing: the box may have moved on (another
 * letter, a trailing space). Anything else (Back, Forward, a link, a chip that cleared everything) is `fill`ed in.
 */
export function queryArrived(sync: QuerySync, urlQ: string): { sync: QuerySync; fill: boolean } {
  const at = sync.sent.indexOf(urlQ);
  return { sync: { seen: urlQ, sent: at < 0 ? [] : sync.sent.slice(at + 1) }, fill: at < 0 };
}

export function LibrarySearch({ ideas, notes, fields, summaries, allTags, now }: Props) {
  const params = useSearchParams();
  const hydrated = useHydrated();
  const filters = useMemo(() => parseFilters(new URLSearchParams(params.toString())), [params]);
  const openId = params.get(URL_KEYS.idea);
  const viewParam = params.get(VIEW_KEY);
  const view = viewParam === "all" || viewParam === "notes" ? viewParam : null;
  const byCollection = params.get(GROUP_KEY) === "collection";

  // The search box types into local state and writes the URL shortly after,
  // so a keystroke never waits on the router.
  const [q, setQ] = useState(filters.q);
  const [sync, setSync] = useState<QuerySync>({ seen: filters.q, sent: [] });
  if (filters.q !== sync.seen) {
    const next = queryArrived(sync, filters.q);
    setSync(next.sync);
    if (next.fill) setQ(filters.q);
  }
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** The open idea is being edited, moved or saved. */
  const [detailBusy, setDetailBusy] = useState(false);
  useDayTurn(dayKeyOf(new Date(now)), detailBusy || filtersOpen);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  /** Domain groups folded shut (by Domain id). */
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  // The Field pop-up: which Field it shows (kept while it slides away) and whether it is open.
  const [sheetField, setSheetField] = useState<string | null>(null);
  const [fieldOpen, setFieldOpen] = useState(false);
  const pushedIdea = useRef(false);

  // '/' (src/lib/shortcuts.ts 'search') focuses the search box: by event while
  // on /library, or by ?focus=search when it navigated here (the param is
  // dropped once read, the rest of the query kept).
  const searchRef = useRef<HTMLInputElement | null>(null);
  const focusSearch = params.get(LIBRARY_SEARCH_PARAM) === "search";
  useEffect(() => {
    const focus = () => searchRef.current?.focus();
    window.addEventListener(LIBRARY_SEARCH_EVENT, focus);
    return () => window.removeEventListener(LIBRARY_SEARCH_EVENT, focus);
  }, []);
  useEffect(() => {
    if (!focusSearch) return;
    searchRef.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete(LIBRARY_SEARCH_PARAM);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [focusSearch]);

  /** The URL of these filters. A view stands only while nothing narrows the list: a filter is a list of its own. */
  const urlOf = useCallback(
    (next: LibraryFilters, idea: string | null, toView: typeof view, grouped = byCollection) => {
      const p = filtersToParams(next, { idea });
      if (toView && isUnfiltered(next)) p.set(VIEW_KEY, toView);
      if (grouped && (toView === "all" || !isUnfiltered(next))) p.set(GROUP_KEY, "collection");
      const qs = p.toString();
      return qs ? `?${qs}` : window.location.pathname;
    },
    [byCollection]
  );
  const atHome = view === null && isUnfiltered(filters);
  const write = useCallback(
    (next: LibraryFilters, idea: string | null = openId, toView: typeof view = view) => {
      const url = urlOf(next, idea, toView);
      if (next.q === q) setSync((s) => querySent(s, q));
      if (atHome && (toView !== null || !isUnfiltered(next))) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [openId, view, urlOf, atHome, q]
  );

  useEffect(() => {
    if (urlQueryOf(q) === filters.q) return;
    const t = window.setTimeout(() => write({ ...filters, q }), 220);
    return () => window.clearTimeout(t);
  }, [q, filters, write]);

  const live = useMemo(() => ideas.filter((i) => !removed.has(i.id)), [ideas, removed]);
  const counts = useMemo(() => statusCounts(live, now), [live, now]);
  const effective = useMemo(() => ({ ...filters, q }), [filters, q]);
  const words = useMemo(() => wordsOf(effective.q), [effective.q]);
  const searching = words.length > 0;
  // Notes have no Field, level or format: a filter on any of those leaves them (and tasks and places) out.
  const everything = filters.status === "all" && facetCount(filters) === 0;
  const screen = searching ? "search" : view === "notes" && everything ? "notes" : view === "all" || !everything ? "list" : "home";
  /** Taking the last filter off a list leaves the whole list, not the home. */
  const set = (patch: Partial<LibraryFilters>) => write({ ...filters, q, ...patch }, openId, screen === "list" ? "all" : view);
  const clearFilters = () => write({ ...EMPTY_FILTERS, q }, openId, screen === "list" ? "all" : view);
  // A search reads every idea's text and every note's: each folded once, at the first keystroke.
  const haystacks = useMemo(() => new Map(searching ? ideas.map((i) => [i.id, searchText(i)] as const) : []), [ideas, searching]);
  const noteTexts = useMemo(() => new Map(searching ? notes.map((n) => [n.id, foldText(n.text)] as const) : []), [notes, searching]);
  const found = useMemo(
    () => (searching ? searchBrain(live, everything ? notes : [], effective, now, { ideas: haystacks, notes: noteTexts }) : null),
    [searching, everything, live, notes, effective, now, haystacks, noteTexts]
  );
  const listed = useMemo(() => (searching ? [] : live.filter((i) => matchesFilters(i, effective, now))), [searching, live, effective, now]);
  const results = found?.ideas ?? listed;
  const noteHits = found?.notes ?? [];
  /** Nothing was found as typed: how these were found instead. */
  const loose = found && found.pass !== "exact" ? found.pass : null;
  /** Said of what was searched here only: tasks and places answer for themselves, and a filter hides the rest. */
  const noExact = everything ? `No idea or note has exactly “${effective.q.trim()}”.` : "No exact match with these filters.";
  const waiting = useMemo(() => answersWanted(notes), [notes]);

  // Fields ordered by level (the ladder the stripe describes), then name.
  const orderedFields = useMemo(
    () => [...fields].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)),
    [fields]
  );
  const due = useMemo(() => dueTodayOf(live, now), [live, now]);
  const fieldCounts = useMemo(() => {
    const byField = new Map<string, LibraryIdea[]>();
    for (const i of live) if (!i.isArchived) byField.set(i.fieldId, [...(byField.get(i.fieldId) ?? []), i]);
    return new Map([...byField].map(([id, list]) => [id, { ideas: list.length, due: dueTodayOf(list, now).due }]));
  }, [live, now]);
  const summaryById = useMemo(() => new Map(summaries.map((s) => [s.id, s])), [summaries]);
  const wholes = useMemo(() => collectionsOf(live), [live]);
  // By collection: each one's rows, most urgent first, under what the whole collection holds.
  const collections = useMemo(() => {
    if (searching || !byCollection) return [];
    return COLLECTION_LABELS.map((label) => ({ label, of: wholes.get(label)!, rows: results.filter((i) => i.collectionLabel === label).sort(byUrgency) })).filter((c) => c.rows.length > 0);
  }, [results, wholes, searching, byCollection]);
  // Sections by field, each grouped by Domain (highest level first), rows most urgent first.
  const sections = useMemo(() => {
    if (searching || byCollection) return [];
    const byField = new Map<string, LibraryIdea[]>();
    for (const i of results) {
      const list = byField.get(i.fieldId) ?? [];
      list.push(i);
      byField.set(i.fieldId, list);
    }
    return orderedFields
      .filter((f) => byField.has(f.id))
      .map((f) => {
        const rows = byField.get(f.id)!;
        const byDomain = new Map<string, LibraryIdea[]>();
        for (const i of rows) {
          const list = byDomain.get(i.domainId) ?? [];
          list.push(i);
          byDomain.set(i.domainId, list);
        }
        const known = new Map(f.domains.map((d) => [d.id, d]));
        const groups = [...byDomain.entries()]
          .map(([id, list]) => {
            const d = known.get(id);
            return {
              id,
              name: d?.name ?? list[0].domainName,
              level: d?.level ?? 0,
              geminiNamed: d?.geminiNamed ?? list[0].domainGeminiNamed ?? false,
              ideas: list.sort(byUrgency),
            };
          })
          .sort(byDomainLevel);
        return { field: f, total: rows.length, groups };
      });
  }, [results, orderedFields, searching, byCollection]);

  const openSummary = sheetField ? (summaryById.get(sheetField) ?? null) : null;

  // ── The open idea (?idea=<id>) ────────────────────────────────────────────
  const openIdea = openId ? (live.find((i) => i.id === openId) ?? null) : null;
  const [histories, setHistories] = useState<Record<string, IdeaHistory>>({});
  /** The open idea's history couldn't be read: said, not shown as "no reviews". Opening it again retries. */
  const [historyUnread, setHistoryUnread] = useState(false);
  useEffect(() => {
    if (!openId || histories[openId]) return;
    let cancelled = false;
    ideaHistory(openId)
      .then((rows) => {
        if (!cancelled) setHistories((h) => ({ ...h, [openId]: historyOf(rows) }));
      })
      .catch(() => {
        if (!cancelled) setHistoryUnread(true);
      });
    return () => {
      cancelled = true;
    };
  }, [openId, histories]);

  // Its other wordings, read afresh on every open (an edit in the sheet changes them); null while they load, "failed" when they didn't.
  const [openVariants, setOpenVariants] = useState<{ id: string; list: Loaded<string[]> } | null>(null);
  const [variantsOf, setVariantsOf] = useState(openId);
  if (variantsOf !== openId) {
    setVariantsOf(openId);
    setOpenVariants(null);
    setHistoryUnread(false);
  }
  useEffect(() => {
    if (!openId) return;
    let cancelled = false;
    ideaVariants(openId)
      .then((list) => {
        if (!cancelled) setOpenVariants({ id: openId, list: list ?? "failed" });
      })
      .catch(() => {
        if (!cancelled) setOpenVariants({ id: openId, list: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [openId]);

  useEffect(() => {
    if (!openId) pushedIdea.current = false;
  }, [openId]);

  function openDetail(id: string) {
    // Words not in the URL yet go first, so Back from the idea returns to this search.
    if (urlQueryOf(q) !== filters.q) write(effective);
    window.history.pushState(null, "", urlOf(effective, id, view));
    pushedIdea.current = true;
  }

  function closeDetail() {
    if (!openId) return;
    if (pushedIdea.current) {
      pushedIdea.current = false;
      window.history.back();
    } else {
      write(effective, null);
    }
  }

  const tokens = activeTokens(filters, fields, (patch) => set(patch));
  /** Nothing to search, list or review yet. */
  const blank = counts.all === 0 && notes.length === 0;
  const goHome = () => write({ ...EMPTY_FILTERS }, null, null);
  /** A quick chip: All is a list of its own, not the home. */
  const show = (s: LibraryStatus) => write({ ...filters, q, status: s }, openId, s === "all" ? "all" : null);

  const chips = (
    <div className="lib-chips" role="group" aria-label="Show">
      {/* On the home a list with nothing in it is no way in; the list itself keeps every chip. */}
      {QUICK.filter((s) => (s === "all" ? screen !== "search" || !everything : screen !== "home" || counts[s] > 0)).map((s) => (
        <ChipButton key={s} pressed={screen === "list" || screen === "search" ? filters.status === s : undefined} onClick={() => show(s)}>
          {STATUS_NAME[s]}
          {(s !== "all" ? counts[s] > 0 : screen === "home") && <span className="num">{counts[s].toLocaleString("en-GB")}</span>}
        </ChipButton>
      ))}
      {filters.status === "archived" && (
        <ChipButton pressed onClick={() => show("all")}>
          Archived <span className="num">{counts.archived.toLocaleString("en-GB")}</span>
        </ChipButton>
      )}
      <ChipButton onClick={() => setFiltersOpen(true)} aria-haspopup="dialog">
        Filters{facetCount(filters) > 0 ? ` · ${facetCount(filters)}` : ""}
      </ChipButton>
      {screen === "list" && (
        <ChipButton pressed={byCollection} onClick={() => window.history.replaceState(null, "", urlOf(effective, openId, "all", !byCollection))}>
          By collection
        </ChipButton>
      )}
    </div>
  );

  return (
    <>
      <div className="lib-search" role="search">
        <label className="lib-q">
          <span className="sr-only">Search everything</span>
          <Icon name="search" />
          <input
            ref={searchRef}
            type="search"
            aria-keyshortcuts={ariaKeysOf("search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search everything"
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
      </div>

      {screen === "home" && (
        <>
          {counts.all > 0 && <DueToday due={due.due} nextAt={due.nextAt} now={now} />}
          {blank && <FirstCard />}
          <AnswersWanted waiting={waiting} now={now} onAll={() => write({ ...EMPTY_FILTERS }, null, "notes")} />
          <Recent notes={notes} ideas={live} now={now} above={waiting[0]?.id ?? null} onAllNotes={() => write({ ...EMPTY_FILTERS }, null, "notes")} />
          {live.length > 1 && <Connected />}
          {!blank && (
            <Fields
              fields={orderedFields}
              counts={fieldCounts}
              onOpen={(id) => {
                setSheetField(id);
                setFieldOpen(true);
              }}
            />
          )}
          <Collections
            rows={[...wholes.values()]}
            onOpen={(label) => window.history.pushState(null, "", urlOf({ ...EMPTY_FILTERS, cols: [label] }, null, null, true))}
          />
          {live.length > 0 && (
            <section className="br-sec" aria-labelledby="br-browse">
              <h2 className="br-h" id="br-browse">
                All ideas
              </h2>
              {chips}
            </section>
          )}
        </>
      )}

      {(screen === "list" || screen === "notes") && (
        <div className="br-bar">
          <IconButton icon="back" label="Back to Brain" onClick={goHome} />
          <h2>{screen === "notes" ? "Notes" : filters.status === "all" ? "All ideas" : STATUS_NAME[filters.status]}</h2>
          <span className="t-meta" aria-live="polite">
            {screen === "notes" ? plural(notes.length, "note") : plural(results.length, "idea")}
          </span>
        </div>
      )}

      {/* A plain search shows what it found first: its chips come after the results. */}
      {(screen === "list" || (screen === "search" && !everything)) && (
        <>
          {chips}
          {tokens.length > 0 && (
            <div className="lib-tokens" aria-label="Active filters">
              {tokens.map((t) => (
                <ChipButton key={t.key} onClick={t.clear} aria-label={`Remove filter ${t.label}`}>
                  {t.label}
                  <Icon name="x" />
                </ChipButton>
              ))}
              <Button variant="quiet" onClick={clearFilters}>
                Clear all
              </Button>
            </div>
          )}
        </>
      )}

      {screen === "notes" && <NoteList notes={[...waiting, ...notes.filter((n) => !wantsAnswer(n))]} now={now} cap={SECTION_CAP} heading={false} />}

      {screen === "search" && (
        <>
          {loose && (
            <p className="br-nodue">
              {noExact} {PASS_WORDS[loose]}:
            </p>
          )}
          {loose && !everything && (
            <div className="lib-tokens">
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            </div>
          )}
          <NoteList notes={noteHits} now={now} words={found?.words} />
          <BestMatches key={effective.q} title={loose ? "Ideas" : "Best matches"} rows={results} words={found?.words ?? words} now={now} onOpen={openDetail} />
          <p className="sr-only" aria-live="polite">
            {loose === "some"
              ? `${noExact} ${plural(results.length + noteHits.length, "result")} with some of your words`
              : loose === "close"
                ? `${noExact} ${plural(results.length + noteHits.length, "close match", "close matches")}`
                : plural(results.length + noteHits.length, "match", "matches")}
          </p>
          {results.length + noteHits.length === 0 && (
            <div className="lib-empty">
              <p>{everything ? "No ideas or notes match." : "No ideas match these filters."}</p>
              {!everything && (
                <Button variant="secondary" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          )}
          {everything && (
            <>
              <Elsewhere q={filters.q} />
              <section className="br-sec" aria-labelledby="br-narrow">
                <h2 className="br-h" id="br-narrow">
                  Only ideas that are
                </h2>
                {chips}
              </section>
            </>
          )}
        </>
      )}

      {screen === "list" && results.length === 0 && (
        <div className="lib-empty">
          <p>{live.length === 0 ? "Nothing here yet. Capture any thought with +." : "No ideas match these filters."}</p>
          {live.length > 0 && (
            <Button variant="secondary" onClick={() => write({ ...EMPTY_FILTERS }, null, "all")}>
              Show all
            </Button>
          )}
        </div>
      )}
      {screen === "list" &&
        collections.map(({ label, of, rows }) => {
          const shown = expanded.has(label) ? rows : rows.slice(0, SECTION_CAP);
          // The level and the recall are the whole collection's, whatever narrows the rows.
          const count = rows.length === of.ideas || filters.status === "archived" ? plural(rows.length, "idea") : `${rows.length.toLocaleString("en-GB")} of ${plural(of.ideas, "idea")}`;
          return (
            <section key={label} className="lib-sec" aria-labelledby={`lib-c-${label}`}>
              <SectionHeader id={`lib-c-${label}`} title={COLLECTION_NAME[label]} aside={`${levelText(of.level)} · ${count}`} />
              <div className="cv-auto">
                {of.recall !== null && <p className="t-meta fld-line">{recallText(of)}</p>}
                <ul className="lib-list">
                  {shown.map((i) => (
                    <li key={i.id}>
                      <IdeaRow idea={i} now={now} onOpen={openDetail} showField />
                    </li>
                  ))}
                </ul>
                {shown.length < rows.length && (
                  <Button variant="quiet" className="lib-more" onClick={(e) => {
                    focusFirstNew(e);
                    setExpanded((s) => new Set(s).add(label));
                  }}>
                    Show all {rows.length.toLocaleString("en-GB")}
                  </Button>
                )}
              </div>
            </section>
          );
        })}
      {screen === "list" &&
        sections.map(({ field, total, groups }) => {
          // SECTION_CAP rows across the field's open Domain groups, in order; "Show all" lifts it.
          let budget = expanded.has(field.id) ? Number.POSITIVE_INFINITY : SECTION_CAP;
          let hidden = 0;
          const shownGroups = groups.flatMap((g) => {
            if (folded.has(g.id)) return [{ ...g, shown: [] as LibraryIdea[], open: false }];
            const shown = g.ideas.slice(0, Math.max(0, budget));
            budget -= shown.length;
            hidden += g.ideas.length - shown.length;
            return shown.length > 0 ? [{ ...g, shown, open: true }] : [];
          });
          return (
            <section key={field.id} className="lib-sec" aria-labelledby={`lib-h-${field.id}`}>
              <SectionHeader id={`lib-h-${field.id}`} title={field.name} aside={`${levelText(field.level)} · ${plural(total, "idea")}`} />
              <div className="cv-auto">
                {shownGroups.map((g) => (
                  <div key={g.id} className="lib-dom">
                    <button
                      type="button"
                      className="lib-dom-h"
                      aria-expanded={g.open}
                      aria-controls={g.open ? `lib-d-${g.id}` : undefined}
                      onClick={() =>
                        setFolded((s) => {
                          const next = new Set(s);
                          if (next.has(g.id)) next.delete(g.id);
                          else next.add(g.id);
                          return next;
                        })
                      }
                    >
                      <Icon name="chev" />
                      <b>{g.geminiNamed ? <DomainName name={g.name} geminiNamed /> : g.name}</b>
                      <span className="t-meta">
                        L{g.level} · {plural(g.ideas.length, "idea")}
                      </span>
                    </button>
                    {g.open && (
                      <ul className="lib-list" id={`lib-d-${g.id}`}>
                        {g.shown.map((i) => (
                          <li key={i.id}>
                            <IdeaRow idea={i} now={now} onOpen={openDetail} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
                {hidden > 0 && (
                  <Button variant="quiet" className="lib-more" onClick={(e) => {
                    focusFirstNew(e);
                    setExpanded((s) => new Set(s).add(field.id));
                  }}>
                    Show all {total.toLocaleString("en-GB")}
                  </Button>
                )}
              </div>
            </section>
          );
        })}

      <FilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={effective}
        fields={orderedFields}
        allTags={allTags}
        resultCount={results.length}
        archivedCount={counts.archived}
        onChange={(patch) => set(patch)}
        onClear={clearFilters}
        onShow={() => {
          setFiltersOpen(false);
          if (screen === "home") show("all");
        }}
      />

      <FieldSheet
        summary={openSummary}
        open={fieldOpen}
        onClose={() => setFieldOpen(false)}
        filtering={sheetField !== null && filters.fields.includes(sheetField)}
        onFilter={() => {
          if (sheetField) set({ fields: toggle(filters.fields, sheetField) });
          setFieldOpen(false);
        }}
        now={now}
      />

      <Sheet
        open={hydrated && openIdea !== null}
        onClose={closeDetail}
        title={openIdea ? ideaHeadline(openIdea) : "Idea"}
        description={openIdea ? `${openIdea.domainName} · ${openIdea.fieldName}` : undefined}
      >
        {openIdea && (
          <>
            <IdeaDetail
              key={openIdea.id}
              idea={openIdea}
              now={now}
              history={histories[openIdea.id] ?? (historyUnread ? "failed" : null)}
              variants={openVariants?.id === openIdea.id ? openVariants.list : null}
              onBusy={setDetailBusy}
              onDeleted={(id) => {
                setRemoved((s) => new Set(s).add(id));
                closeDetail();
              }}
            />
            <p style={{ marginTop: 12 }}>
              <Link className="link" href={`/library/${openIdea.id}`}>
                Open as a page
              </Link>
            </p>
          </>
        )}
      </Sheet>
      {hydrated && openId && !openIdea && !removed.has(openId) && <MissingIdea onDone={closeDetail} />}
    </>
  );
}

/** A search's one flat list, best first, each row saying where it was found when its headline doesn't. */
function BestMatches({ title, rows, words, now, onOpen }: { title: string; rows: LibraryIdea[]; words: readonly string[]; now: number; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, SECTION_CAP);
  return (
    <section className="br-sec" aria-labelledby="br-best">
      <h2 className="br-h" id="br-best">
        {title}
      </h2>
      <ul className="lib-list">
        {shown.map((i) => (
          <li key={i.id}>
            <IdeaRow idea={i} now={now} onOpen={onOpen} snippet={rowSnippet(i, words)} showField />
          </li>
        ))}
      </ul>
      {shown.length < rows.length && (
        <Button variant="quiet" className="lib-more" onClick={(e) => {
          focusFirstNew(e);
          setAll(true);
        }}>
          Show all {rows.length.toLocaleString("en-GB")}
        </Button>
      )}
    </section>
  );
}

/** ?idea=<id> for an idea that is gone (deleted elsewhere, or a stale link): say so, once. */
function MissingIdea({ onDone }: { onDone: () => void }) {
  return (
    <Sheet open onClose={onDone} title="That idea isn't here" description="It was deleted, or the link is out of date.">
      <Button variant="secondary" onClick={onDone}>
        Back to Brain
      </Button>
    </Sheet>
  );
}

// ─── Active filter tokens ───────────────────────────────────────────────────

interface Token {
  key: string;
  label: string;
  clear: () => void;
}

function activeTokens(f: LibraryFilters, fields: LibraryField[], set: (patch: Partial<LibraryFilters>) => void): Token[] {
  const fieldName = new Map(fields.map((x) => [x.id, x.name]));
  const domainName = new Map(fields.flatMap((x) => x.domains.map((d) => [d.id, d.name] as const)));
  const out: Token[] = [];
  for (const id of f.fields) out.push({ key: `f:${id}`, label: fieldName.get(id) ?? "Unknown field", clear: () => set({ fields: toggle(f.fields, id) }) });
  for (const id of f.domains) out.push({ key: `d:${id}`, label: domainName.get(id) ?? "Unknown topic", clear: () => set({ domains: toggle(f.domains, id) }) });
  for (const t of f.tags) out.push({ key: `t:${t}`, label: `#${t}`, clear: () => set({ tags: toggle(f.tags, t) }) });
  for (const t of f.types) out.push({ key: `y:${t}`, label: TYPE_NAME[t], clear: () => set({ types: toggle(f.types, t) }) });
  for (const c of f.cols) out.push({ key: `c:${c}`, label: COLLECTION_NAME[c], clear: () => set({ cols: toggle(f.cols, c) }) });
  for (const b of f.bands) out.push({ key: `b:${b}`, label: DIFFICULTY_META[b].label, clear: () => set({ bands: toggle(f.bands, b) }) });
  if (f.minLevel > 1 || f.maxLevel < LEVEL_FILTER_MAX) {
    out.push({ key: "lv", label: `Level ${f.minLevel}–${f.maxLevel}`, clear: () => set({ minLevel: 1, maxLevel: LEVEL_FILTER_MAX }) });
  }
  return out;
}

// ─── The filter sheet ───────────────────────────────────────────────────────

function FilterSheet({
  open,
  onClose,
  filters: f,
  fields,
  allTags,
  resultCount,
  archivedCount,
  onChange,
  onClear,
  onShow,
}: {
  open: boolean;
  onClose: () => void;
  filters: LibraryFilters;
  fields: LibraryField[];
  allTags: string[];
  resultCount: number;
  archivedCount: number;
  onChange: (patch: Partial<LibraryFilters>) => void;
  onClear: () => void;
  /** The footer's "Show n ideas": from the home it opens the list. */
  onShow: () => void;
}) {
  // Domains narrow to the chosen fields, but a domain already chosen is never
  // dropped silently: it stays offered (and as a token) until removed.
  const domainFields = f.fields.length > 0 ? fields.filter((x) => f.fields.includes(x.id)) : fields;
  const offered = domainFields.flatMap((x) => x.domains.map((d) => ({ ...d, field: x.name })));
  const offeredIds = new Set(offered.map((d) => d.id));
  const kept = fields.flatMap((x) => x.domains.map((d) => ({ ...d, field: x.name }))).filter((d) => f.domains.includes(d.id) && !offeredIds.has(d.id));
  const domains = [...offered, ...kept];
  const sameName = new Map<string, number>();
  for (const d of domains) sameName.set(d.name, (sameName.get(d.name) ?? 0) + 1);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filters"
      description="Inside a group any choice matches; across groups, all of them must."
      footer={
        <>
          <Button variant="quiet" onClick={onClear}>
            Clear all
          </Button>
          <Button variant="primary" style={{ flex: 1 }} onClick={onShow}>
            Show {plural(resultCount, "idea")}
          </Button>
        </>
      }
    >
      <div className="lib-facet">
        <span className="t-eyebrow" id="lf-status">
          Show
        </span>
        <div className="lib-opts" role="group" aria-labelledby="lf-status">
          {STATUSES.map((s) => (
            <ChipButton key={s} pressed={f.status === s} onClick={() => onChange({ status: s })}>
              {STATUS_NAME[s]}
              {s === "archived" && archivedCount > 0 ? ` ${archivedCount}` : ""}
            </ChipButton>
          ))}
        </div>
        <p className="st-hint">Fading: past its grace, losing recall (and, left long enough, a level). Struggling: at least one strike that a clean recall hasn&apos;t cleared.</p>
      </div>

      {fields.length > 0 && (
        <Facet title="Fields">
          {fields.map((x) => (
            <ChipButton key={x.id} pressed={f.fields.includes(x.id)} onClick={() => onChange({ fields: toggle(f.fields, x.id) })}>
              {x.name}
            </ChipButton>
          ))}
        </Facet>
      )}

      {domains.length > 0 && (
        <Facet title={f.fields.length > 0 ? "Topics in the chosen fields" : "Topics"}>
          {domains.map((d) => (
            <ChipButton key={d.id} pressed={f.domains.includes(d.id)} onClick={() => onChange({ domains: toggle(f.domains, d.id) })}>
              {d.geminiNamed ? <DomainName name={d.name} geminiNamed /> : d.name}
              {(sameName.get(d.name) ?? 0) > 1 ? ` · ${d.field}` : ""}
            </ChipButton>
          ))}
        </Facet>
      )}

      {allTags.length > 0 && (
        <Facet title="Tags">
          {allTags.map((t) => (
            <ChipButton key={t} pressed={f.tags.includes(t)} onClick={() => onChange({ tags: toggle(f.tags, t) })}>
              #{t}
            </ChipButton>
          ))}
        </Facet>
      )}

      <Facet title="Format">
        {QUESTION_TYPES.map((t: QuestionType) => (
          <ChipButton key={t} pressed={f.types.includes(t)} onClick={() => onChange({ types: toggle(f.types, t) })}>
            {TYPE_NAME[t]}
          </ChipButton>
        ))}
      </Facet>

      <Facet title="Collection">
        {COLLECTION_LABELS.map((c: CollectionLabel) => (
          <ChipButton key={c} pressed={f.cols.includes(c)} onClick={() => onChange({ cols: toggle(f.cols, c) })}>
            {COLLECTION_NAME[c]}
          </ChipButton>
        ))}
      </Facet>

      <Facet title="Difficulty" hint="Unscored ideas drop out while a difficulty is chosen.">
        {DIFFICULTY_BANDS.map((b: DifficultyBand) => (
          <ChipButton key={b} pressed={f.bands.includes(b)} onClick={() => onChange({ bands: toggle(f.bands, b) })}>
            {DIFFICULTY_META[b].label}
          </ChipButton>
        ))}
      </Facet>

      <div className="lib-facet">
        <span className="t-eyebrow">Level</span>
        <div className="lib-range">
          <label className="sr-only" htmlFor="lf-min">
            Lowest level
          </label>
          <LevelInput
            id="lf-min"
            max={LEVEL_FILTER_MAX}
            value={f.minLevel}
            onSettle={(e) => {
              const minLevel = Math.min(f.maxLevel, Math.round(Math.max(1, Number(e.target.value) || 1)));
              onChange({ minLevel });
              return minLevel;
            }}
          />
          <span className="ink-2" aria-hidden="true">
            to
          </span>
          <label className="sr-only" htmlFor="lf-max">
            Highest level
          </label>
          <LevelInput
            id="lf-max"
            max={LEVEL_FILTER_MAX}
            value={f.maxLevel}
            onSettle={(e) => {
              const maxLevel = Math.max(f.minLevel, Math.round(Math.min(LEVEL_FILTER_MAX, Number(e.target.value) || LEVEL_FILTER_MAX)));
              onChange({ maxLevel });
              return maxLevel;
            }}
          />
          <span className="t-meta">of {LEVEL_FILTER_MAX}</span>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * One end of the level range. What is typed stays as typed until the box is left (or Enter): settling every keystroke
 * turned an emptied box into 1 and a "1" on its way to 12 into the lowest level there is. A change from outside (Clear
 * all, a removed filter) fills it.
 */
function LevelInput({ id, value, max, onSettle }: { id: string; value: number; max: number; onSettle: (e: React.FocusEvent<HTMLInputElement>) => number }) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(String(value));
  }
  return (
    <input
      id={id}
      className="st-input num"
      type="number"
      inputMode="numeric"
      enterKeyHint="done"
      min={1}
      max={max}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => setText(String(onSettle(e)))}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function Facet({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="lib-facet" role="group" aria-label={title}>
      <span className="t-eyebrow">{title}</span>
      <div className="lib-opts">{children}</div>
      {hint && <p className="st-hint">{hint}</p>}
    </div>
  );
}
