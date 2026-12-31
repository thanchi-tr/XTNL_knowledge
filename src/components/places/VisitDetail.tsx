"use client";

/**
 * One visit (/places/<id>), read top to bottom as the memory it is: its photos first and large (the full images, the
 * first loaded at once, the rest as they slide in; more than one is a strip under the thumb, the next one showing at its
 * edge), or Add a photo when there is none; its name, its stars and what each star was for (only the ratings given), the
 * day; the comment in large light text; its tags; the place on a map, which every place has (places.ts mapLinksOf), with
 * its address or how near the pin is (the visit's own, else the place's from another visit, said to be that one's), and
 * Favourite (the whole place, every visit to it). Then Check in here again (the form with the place filled in), Edit,
 * Delete behind a confirm (the visit and its photos go together; it can't be undone), and the other visits to the same
 * place with their count and average.
 *
 * Over it all, what its save left to say (VisitAfter): saved and which place it is, no pin yet, a photo not sent.
 *
 * States: not ready (the tables aren't on this database yet), the read failed, and a visit that isn't here, each one
 * plain line with the way back to Visits, and Try again (`retry`, the page's, PlacesRoutes) when the read failed. `deleteVisit` is the server action (page) or a fake (fixtures); onDeleted is
 * the page's navigation (PlacesRoutes) or a fixture's line; `initiallyArmed` is a fixture's (the Delete confirm open).
 */
import { useEffect, useId, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import {
  KIND_LABELS,
  KIND_RATINGS,
  PLACES_LOAD_FAILED,
  PLACES_NOT_READY,
  PLACES_PATH,
  RATING_LABELS,
  VISIT_GONE,
  againHref,
  averageOf,
  editHref,
  isFavourite,
  locationLineOf,
  mapLinksOf,
  starsLabelOf,
  visitsInAllLineOf,
  whenLineOf,
  whereOf,
  type VisitDetail as VisitDetailView,
} from "@/lib/places";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Photo } from "./Photo";
import { Stars } from "./Stars";
import { VisitCard } from "./VisitCard";
import { forgetUnsent } from "./photo-store";
import { VisitAfter } from "./VisitAfter";
import type { DeleteVisit, SetFavourite, UploadPhoto, VisitFormActions } from "./types";

export const DELETE_CONFIRM = "Delete this visit and its photos? It can't be undone.";
/** A location that isn't this visit's says whose it is. */
const LOCATION_FROM = { this: "", earlier: " · From an earlier visit", later: " · From a later visit" } as const;
const UNREACHABLE = "Couldn't reach the server. Try again.";

function Back() {
  return (
    <Button variant="secondary" href={PLACES_PATH} icon="back">
      All visits
    </Button>
  );
}

export function VisitDetail({ detail, deleteVisit, setFavourite, updateVisit, upload, onDeleted, onChanged, retry, initiallyArmed = false }: { detail: VisitDetailView; deleteVisit: DeleteVisit; setFavourite: SetFavourite; updateVisit?: VisitFormActions["updateVisit"]; upload?: UploadPhoto; onDeleted: () => void; onChanged?: () => void; retry?: ReactNode; initiallyArmed?: boolean }) {
  const { visit } = detail;
  if (!detail.ready || !visit) {
    const line = !detail.ready ? (detail.failed ? PLACES_LOAD_FAILED : PLACES_NOT_READY) : VISIT_GONE;
    return (
      <div className="pl-page" data-state={!detail.ready ? (detail.failed ? "failed" : "not-ready") : "gone"}>
        <p className="t-body pl-note">{line}</p>
        <div className="pl-acts">
          {!detail.ready && detail.failed && retry}
          <Back />
        </div>
      </div>
    );
  }
  const name = visit.placeName;
  const all = [visit, ...detail.others];
  const where = whereOf(visit, detail.others);
  const map = mapLinksOf(name, visit.address, where?.location ?? null);
  const given = KIND_RATINGS[visit.kind].filter((k) => visit.ratings[k] !== null);
  const many = detail.photos.length > 1;
  return (
    <article className="pl-page" data-visit={visit.id}>
      <VisitAfter key={visit.id} visit={visit} others={detail.others.length} photos={detail.photos} updateVisit={updateVisit} upload={upload} onChanged={onChanged} />
      {detail.photos.length > 0 ? (
        // A strip can be scrolled with the keyboard too, so it takes the focus; one photo has nothing to scroll.
        <ul className={many ? "pl-hero pl-hero-many" : "pl-hero"} aria-label={`Photos of ${name}`} tabIndex={many ? 0 : undefined}>
          {detail.photos.map((p, i) => (
            <li key={p.full.id} style={{ "--pl-shape": p.full.width / Math.max(1, p.full.height) } as CSSProperties}>
              <Photo className="pl-full" src={p.full.src} width={p.full.width} height={p.full.height} alt={`Photo ${i + 1} of ${detail.photos.length}`} eager={i === 0} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="pl-acts">
          <Button variant="secondary" href={editHref(visit.id)} icon="plus">
            Add a photo
          </Button>
        </div>
      )}

      <header className="pl-body pl-what">
        <h2 className="t-display-m pl-note pl-title">{name}</h2>
        <p className="pl-note pl-big">
          <Stars score={visit.overall} />
        </p>
        {given.length > 0 && (
          <dl className="pl-ratings" aria-label="Ratings">
            {given.map((k) => (
              <div key={k}>
                <dt>{RATING_LABELS[k]}</dt>
                <dd>
                  <span aria-hidden="true">{visit.ratings[k]}</span>
                  <span className="sr-only">{starsLabelOf(visit.ratings[k], true)}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="t-meta pl-note">
          {KIND_LABELS[visit.kind]} · {whenLineOf(visit.visitedAt)}
        </p>
      </header>

      {visit.summary && <p className="pl-lead pl-summary">{visit.summary}</p>}

      {visit.tags.length > 0 && (
        <ul className="pl-chips" aria-label="Tags">
          {visit.tags.map((t) => (
            <li key={t} className="pl-tag">
              {t}
            </li>
          ))}
        </ul>
      )}

      <section className="pl-body pl-what" aria-label="Where">
        <div className="pl-acts">
          <a className="pl-chip pl-geo" href={map.geo}>
            <Icon name="pin" size={16} />
            {map.find ? "Find on a map" : "Open in Maps"}
          </a>
          <a className="pl-chip pl-web" href={map.web} target="_blank" rel="noreferrer">
            <Icon name="pin" size={16} />
            {map.find ? "Find on Google Maps" : "Open in Google Maps"}
            <span className="sr-only"> (opens a new tab)</span>
          </a>
          <FavouriteButton key={visit.id} id={visit.id} favourite={isFavourite(all)} setFavourite={setFavourite} />
        </div>
        {visit.address && <p className="t-body pl-note">{visit.address}</p>}
        {where && (
          <p className="t-meta pl-note">
            {locationLineOf(where.location)}
            {LOCATION_FROM[where.from]}
          </p>
        )}
      </section>

      <div className="pl-acts">
        <Button variant="secondary" href={againHref(visit.id)}>
          Check in here again
        </Button>
      </div>
      <DeleteBar id={visit.id} deleteVisit={deleteVisit} onDeleted={onDeleted} initiallyArmed={initiallyArmed} />

      {detail.others.length > 0 && (
        <section className="pl-body" aria-labelledby={`o-${visit.id}`} style={{ gap: 10 }}>
          <h2 id={`o-${visit.id}`} className="pl-sec-h">
            Other visits to {name}
          </h2>
          <p className="t-meta pl-note">{visitsInAllLineOf(all.length, averageOf(all))}</p>
          <ul className="pl-list">
            {detail.others.map((o) => (
              <li key={o.id}>
                <VisitCard visit={o} today={detail.today} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/**
 * Favourite: the place's own answer, on every visit to it. It shows the tap at once, and takes it back if it didn't save.
 * A tap while one is still being saved counts too: the last answer is sent once the first is in.
 */
function FavouriteButton({ id, favourite, setFavourite }: { id: string; favourite: boolean; setFavourite: SetFavourite }) {
  const [on, setOn] = useState(favourite);
  const [seen, setSeen] = useState(favourite);
  const [error, setError] = useState<string | null>(null);
  // The page drawn again with another answer (another tab, a refresh) is the answer.
  if (seen !== favourite) {
    setSeen(favourite);
    setOn(favourite);
  }
  const wanted = useRef(favourite);
  const sending = useRef(false);
  function tap() {
    const next = !on;
    wanted.current = next;
    setOn(next);
    setError(null);
    if (sending.current) return;
    sending.current = true;
    void (async () => {
      let saved = !next;
      while (saved !== wanted.current) {
        const send = wanted.current;
        let line: string | null = null;
        try {
          const res = await setFavourite(id, send, { refresh: true });
          if (!res.ok) line = res.error;
        } catch {
          line = UNREACHABLE;
        }
        if (line !== null) {
          setOn(saved);
          setError(line);
          break;
        }
        saved = send;
      }
      sending.current = false;
    })();
  }
  return (
    <div className="pl-favs">
      <button type="button" className="pl-chip pl-favbtn" aria-pressed={on} onClick={tap}>
        <Icon name="heart" size={16} className={on ? "pl-fav" : undefined} />
        Favourite
      </button>
      {error && (
        <p className="t-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Edit, and Delete behind its confirm (focus follows the swap, and comes back when a delete fails; never on the first render). */
function DeleteBar({ id, deleteVisit, onDeleted, initiallyArmed = false }: { id: string; deleteVisit: DeleteVisit; onDeleted: () => void; initiallyArmed?: boolean }) {
  const qid = useId();
  const [armed, setArmed] = useState(initiallyArmed);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [pending, startTransition] = useTransition();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current || pending) return;
    const at = document.activeElement;
    if (at && at !== document.body && !boxRef.current?.contains(at)) return;
    boxRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled), a")?.focus();
  }, [armed, pending]);

  function arm(on: boolean) {
    moved.current = true;
    setError(null);
    setArmed(on);
  }

  function run() {
    moved.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const res = await deleteVisit(id);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setGone(true);
        void forgetUnsent(id);
        onDeleted();
      } catch {
        setError(UNREACHABLE);
      }
    });
  }

  return (
    <div ref={boxRef} className="pl-confirm">
      {gone ? (
        <p className="t-meta pl-note" role="status">
          Deleted.
        </p>
      ) : armed ? (
        <div className="pl-confirm" role="group" aria-labelledby={qid}>
          <p id={qid} className="t-body pl-note">
            {DELETE_CONFIRM}
          </p>
          <div className="pl-acts">
            <Button variant="danger" onClick={run} disabled={pending}>
              {pending ? "Deleting…" : "Delete visit"}
            </Button>
            <Button variant="quiet" onClick={() => arm(false)} disabled={pending}>
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <div className="pl-acts">
          <Button variant="secondary" href={editHref(id)}>
            Edit
          </Button>
          <Button variant="quiet" onClick={() => arm(true)}>
            Delete
          </Button>
        </div>
      )}
      {error && (
        <p className="t-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
