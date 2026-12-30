/**
 * A visit as a card (the list, and a visit's other visits): its first thumbnail (never a full image), the place (a
 * heart when it is a favourite), its overall in stars, its kind, the visit's day, its tags, and the comment's first line. The whole card is one link to the visit. No hooks.
 */
import Link from "next/link";
import type { DayKey } from "@/lib/life-day";
import { KIND_LABELS, dayWordsOf, firstLineOf, visitHref, type VisitView } from "@/lib/places";
import { Icon } from "@/components/ui/Icon";
import { Photo } from "./Photo";
import { Stars } from "./Stars";

export function Thumb({ visit }: { visit: VisitView }) {
  if (!visit.thumb) {
    return (
      <span className="pl-thumb pl-thumb-none" aria-hidden="true">
        <Icon name="pin" />
      </span>
    );
  }
  return <Photo className="pl-thumb" src={visit.thumb.src} width={visit.thumb.width} height={visit.thumb.height} alt="" />;
}

/** The place's name, and a heart after it when it is a favourite. */
export function PlaceName({ name, favourite }: { name: string; favourite: boolean }) {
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
export function TagLine({ tags }: { tags: readonly string[] }) {
  return tags.length > 0 ? <span className="pl-tagline">{tags.join(" · ")}</span> : null;
}

export function VisitCard({ visit, today, className = "card pl-card" }: { visit: VisitView; today: DayKey; className?: string }) {
  const line = firstLineOf(visit.summary);
  return (
    <Link href={visitHref(visit.id)} className={className} data-visit={visit.id}>
      <Thumb visit={visit} />
      <span className="pl-body">
        <PlaceName name={visit.placeName} favourite={visit.favourite} />
        <span className="pl-meta">
          <Stars score={visit.overall} />
          <span>{KIND_LABELS[visit.kind]}</span>
          <span>{dayWordsOf(visit.day, today)}</span>
          {visit.photoCount > 1 && <span>{`${visit.photoCount} photos`}</span>}
        </span>
        <TagLine tags={visit.tags} />
        {line && <span className="pl-line">{line}</span>}
      </span>
    </Link>
  );
}
