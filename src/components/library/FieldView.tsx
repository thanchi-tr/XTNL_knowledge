"use client";

/**
 * Study › Library › a Field (/library/field/[fieldId]): the Field's summary
 * (FieldSummaryView, the pop-up's own), the quick chips All · Due · Fading ·
 * Mastered (URL `show=`, library-model's status family, so a Library link
 * means the same here), then one section per Topic (a Domain), highest level
 * first: its level and the way to the next, its memory, its last drop, a review
 * of just its due ideas, Edit topic (TopicTools), and its ideas most urgent first (forgetting → fading → due → fresh), each with its status
 * chip, its level and what the next level needs.
 *
 * An idea opens in the same sheet as the Library's (IdeaDetail; ?idea=<id> is
 * pushed, so Back closes it); a modifier-click opens /library/[id].
 */
import "./study.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { Meter } from "@/components/ui/Meter";
import { Sheet } from "@/components/ui/Sheet";
import { SectionHeader } from "@/components/ui/Tabs";
// Revision 5, lane 9 (contracts ruling 67): pv.named after a Domain Gemini named
import { DomainName } from "@/components/glyph/NamedMark";
import { IdeaDetail } from "./IdeaDetail";
import { IdeaRow } from "./IdeaRow";
import { RenameField, TopicTools } from "./TopicTools";
import { FieldSummaryView } from "./FieldSheet";
import { useHydrated } from "./useHydrated";
import { focusFirstNew } from "./focus";
import { useIdeaExtras } from "./useIdeaExtras";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { dayKeyOf } from "@/lib/life-day";
import { FIELD_STATUSES, dropText, fadingText, fieldStatusOf, raisesText, recallText, showsDropLine, type DomainSection, type FieldSummary } from "./field-model";
import { STATUS_NAME, URL_KEYS, dueTodayOf, ideaHeadline, matchesStatus, plural, statusCounts, type LibraryStatus } from "./library-model";

/** Rows shown per Topic before "Show all". */
const DOMAIN_CAP = 40;

export function FieldView({ summary, domains, now, topic = null }: { summary: FieldSummary; domains: DomainSection[]; now: number; /** Which shelf of the collection its cards count on, as a row. */ topic?: ReactNode }) {
  const params = useSearchParams();
  const hydrated = useHydrated();
  const status = fieldStatusOf(params.get(URL_KEYS.status));
  const openId = params.get(URL_KEYS.idea);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  /** The Topic whose Edit is open. */
  const [editing, setEditing] = useState<string | null>(null);
  /** What the last rename, merge or move did, and the idea it leads to. */
  const [said, setSaid] = useState<{ text: string; ideaId?: string } | null>(null);
  const saidRef = useRef<HTMLParagraphElement | null>(null);
  // The control that did it is gone: focus goes to the words that say so. After a move or an archive the sheet closes
  // first and gives the focus back to a row that is about to leave, so this waits for it.
  useEffect(() => {
    if (said && !openId) saidRef.current?.focus();
  }, [said, openId]);
  const pushedIdea = useRef(false);

  const all = useMemo(() => domains.flatMap((d) => d.ideas).filter((i) => !removed.has(i.id)), [domains, removed]);
  const counts = useMemo(() => statusCounts(all, now), [all, now]);
  const sections = useMemo(
    () =>
      domains
        .map((d) => ({ domain: d, rows: d.ideas.filter((i) => !removed.has(i.id) && matchesStatus(i, status, now)) }))
        // Under All every Topic stands (an empty one says so); a narrower chip shows only those with a match.
        .filter((s) => status === "all" || s.rows.length > 0),
    [domains, removed, status, now]
  );

  /** Writes ?show= (and the open idea) without a navigation; All is the default and leaves no key. */
  function urlOf(next: LibraryStatus, idea: string | null): string {
    const p = new URLSearchParams();
    if (next !== "all") p.set(URL_KEYS.status, next);
    if (idea) p.set(URL_KEYS.idea, idea);
    const qs = p.toString();
    return qs ? `?${qs}` : window.location.pathname;
  }

  useEffect(() => {
    if (!openId) pushedIdea.current = false;
  }, [openId]);

  function openDetail(id: string) {
    setSaid(null);
    window.history.pushState(null, "", urlOf(status, id));
    pushedIdea.current = true;
  }

  function closeDetail() {
    if (!openId) return;
    if (pushedIdea.current) {
      pushedIdea.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", urlOf(status, null));
    }
  }

  const openIdea = openId ? (all.find((i) => i.id === openId) ?? null) : null;
  const [detailBusy, setDetailBusy] = useState(false);
  useDayTurn(dayKeyOf(new Date(now)), detailBusy || editing !== null);
  const { history, variants } = useIdeaExtras(openIdea ? openIdea.id : null);

  return (
    <div className="fld-page">
      {said && (
        <p className="st-note" role="status" ref={saidRef} tabIndex={-1}>
          {said.text}
          {said.ideaId && (
            <>
              {" "}
              <Link className="link" href={`/library/${said.ideaId}`}>
                Open it
              </Link>
            </>
          )}
        </p>
      )}
      <header className="card fld-head" aria-label={`${summary.name} at a glance`}>
        <FieldSummaryView summary={summary} now={now} headingLevel="h2" />
        {topic}
        <RenameField key={summary.name} id={summary.id} name={summary.name} onSaid={(text) => setSaid({ text })} />
      </header>

      <div className="lib-chips" role="group" aria-label="Show">
        {FIELD_STATUSES.map((s) => (
          <ChipButton key={s} pressed={status === s} onClick={() => window.history.replaceState(null, "", urlOf(s, openId))}>
            {STATUS_NAME[s]}
            {s !== "all" && counts[s] > 0 && <span className="num">{counts[s].toLocaleString("en-GB")}</span>}
          </ChipButton>
        ))}
      </div>

      {sections.length === 0 ? (
        <div className="card lib-empty">
          {domains.length === 0 ? (
            <>
              <p className="ink-1">No topics here yet. A new idea in {summary.name} starts one.</p>
              <Button variant="primary" href={`/add?field=${encodeURIComponent(summary.id)}`} icon="plus">
                Write a card
              </Button>
            </>
          ) : (
            <>
              <p className="ink-1">No ideas here are {STATUS_NAME[status].toLowerCase()}.</p>
              <Button variant="secondary" onClick={() => window.history.replaceState(null, "", urlOf("all", null))}>
                Show all
              </Button>
            </>
          )}
        </div>
      ) : (
        sections.map(({ domain: d, rows }) => {
          const showAll = expanded.has(d.id);
          const shown = showAll ? rows : rows.slice(0, DOMAIN_CAP);
          const pct = Math.round(d.progress * 100);
          const due = dueTodayOf(d.ideas.filter((i) => !removed.has(i.id)), now).due;
          return (
            <section key={d.id} className="lib-sec fld-dom" aria-labelledby={`fld-d-${d.id}`}>
              <SectionHeader
                id={`fld-d-${d.id}`}
                title={d.geminiNamed ? <DomainName name={d.name} geminiNamed /> : d.name}
                aside={`L${d.level} · ${plural(d.health.ideas, "idea")}`}
              />
              <div className="card cv-auto">
                <div className="fld-dom-meta">
                  {d.health.ideas > 0 && (
                    <>
                      <Meter value={d.progress} thin label={`${d.name}, level ${d.level}, ${pct}% of the way to ${d.level + 1}`} />
                      <p className="t-meta fld-line">
                        {pct}% to L{d.level + 1} · {raisesText(d)}
                      </p>
                      <p className="t-meta fld-line">
                        {recallText(d.health)} · {fadingText(d.health)}
                      </p>
                    </>
                  )}
                  {d.drop && showsDropLine(d.drop, d.level, now) && <p className="fld-drop">{dropText(d.drop, now)}</p>}
                  <div className="st-row">
                    {due > 0 && (
                      <Button variant="secondary" href={`/review?view=run&domain=${encodeURIComponent(d.id)}`} aria-label={`Review ${due} due in ${d.name}`}>
                        Review {due.toLocaleString("en-GB")} due
                      </Button>
                    )}
                    <Button
                      variant="quiet"
                      className={due > 0 ? undefined : "lib-more"}
                      aria-expanded={editing === d.id}
                      aria-label={editing === d.id ? `Close editing ${d.name}` : `Edit topic ${d.name}`}
                      onClick={() => setEditing(editing === d.id ? null : d.id)}
                    >
                      {editing === d.id ? "Close" : "Edit topic"}
                    </Button>
                  </div>
                  {editing === d.id && <TopicTools topic={d} others={domains.filter((x) => x.id !== d.id)} onDone={(text) => {
                    setEditing(null);
                    setSaid({ text });
                  }} />}
                </div>
                {rows.length === 0 && <p className="st-note fld-none">No ideas in this topic yet.</p>}
                {shown.length > 0 && (
                  <ul className="lib-list fld-rows">
                    {shown.map((i) => (
                      <li key={i.id}>
                        <IdeaRow idea={i} now={now} onOpen={openDetail} showNeed />
                      </li>
                    ))}
                  </ul>
                )}
                {rows.length > shown.length && (
                  <Button variant="quiet" className="lib-more" onClick={(e) => {
                    focusFirstNew(e);
                    setExpanded((s) => new Set(s).add(d.id));
                  }}>
                    Show all {rows.length.toLocaleString("en-GB")}
                  </Button>
                )}
              </div>
            </section>
          );
        })
      )}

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
              history={history}
              variants={variants}
              onBusy={setDetailBusy}
              onArchived={(id) => {
                // This page lists only what is in review, so the refresh takes the idea and its sheet away: say it here.
                setSaid({ text: "Archived. Kept and searchable, no longer reviewed.", ideaId: id });
                closeDetail();
              }}
              onMoved={(to) => {
                if (to.fieldId === summary.id) return;
                setSaid({ text: `Moved to ${to.domainName}, in ${to.fieldName}.`, ideaId: to.ideaId });
                closeDetail();
              }}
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
    </div>
  );
}
