/**
 * A visit as a card: its first thumbnail (never a full image), the place (a heart when it is a favourite), its stars, its
 * kind and day on one line, the comment's first line, and its tags. The whole card is one link to the visit. A visit with
 * no photo draws no picture at all, so photos carry the page. No hooks.
 *
 *   <PlaceCard …/>            the journal's card (the list): the photo large, 4:3. A place visited more than once is drawn
 *                             through it too, with its own photo, words and average (PlacesList)
 *   <VisitCard visit today/>  the same visit as a small row (a visit's page, under its other visits)
 */
import Link from "next/link";
import type { ReactNode } from "react";
import type { DayKey } from "@/lib/life-day";
import { KIND_LABELS, dayWordsOf, firstLineOf, visitHref, type PhotoImage, type PlaceKind, type VisitView } from "@/lib/places";
import { Icon } from "@/components/ui/Icon";
import { Photo } from "./Photo";
import { Stars } from "./Stars";

/** The most tags on a card. */
const TAGS_ON_CARD = 2;

/** The place's name, and a heart after it when it is a favourite. */
function PlaceName({ name, favourite }: { name: string; favourite: boolean }) {
  return (
    <span className="pl-name">
      {name}
      {favourite && (
        <>
          {" "}
          <Icon name="heart" size={15} className="pl-fav" />
          <span className="sr-only">Favourite</span>
        </>
      )}
    </span>
  );
}

/** The tags on one quiet line. */
function TagLine({ tags }: { tags: readonly string[] }) {
  return tags.length > 0 ? <span className="pl-tagline">{tags.slice(0, TAGS_ON_CARD).join(" · ")}</span> : null;
}

export function PlaceCard({
  id,
  name,
  favourite,
  thumb,
  stars,
  kind,
  day,
  words,
  tags,
  eager = false,
}: {
  /** The visit it opens. */
  id: string;
  name: string;
  favourite: boolean;
  thumb: PhotoImage | null;
  /** Its stars; null when nothing was rated (the card then says nothing about it). */
  stars: ReactNode;
  /** Null: the list is already narrowed to one kind. */
  kind: PlaceKind | null;
  day: ReactNode;
  words: string | null;
  tags: readonly string[];
  /** The first photo on the page loads at once. */
  eager?: boolean;
}) {
  return (
    <Link href={visitHref(id)} className="pl-card" data-visit={id}>
      {thumb && <Photo className="pl-thumb" src={thumb.src} width={thumb.width} height={thumb.height} alt="" eager={eager} />}
      <span className="pl-body">
        <PlaceName name={name} favourite={favourite} />
        <span className="pl-meta">
          {stars}
          {kind && <span>{KIND_LABELS[kind]}</span>}
          <span>{day}</span>
        </span>
        {words && <span className="pl-words">{words}</span>}
        <TagLine tags={tags} />
      </span>
    </Link>
  );
}

export function VisitCard({ visit, today }: { visit: VisitView; today: DayKey }) {
  const line = firstLineOf(visit.summary);
  return (
    <Link href={visitHref(visit.id)} className={visit.thumb ? "card pl-small" : "card pl-small pl-small-none"} data-visit={visit.id}>
      {visit.thumb && <Photo className="pl-small-img" src={visit.thumb.src} width={visit.thumb.width} height={visit.thumb.height} alt="" />}
      <span className="pl-body">
        <span className="pl-name">{dayWordsOf(visit.day, today)}</span>
        <span className="pl-meta">
          <Stars score={visit.overall} />
        </span>
        {line && <span className="pl-line">{line}</span>}
      </span>
    </Link>
  );
}
