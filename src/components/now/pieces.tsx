"use client";

/** Two small pieces the opening screen's ends share: the one thing still offered, and what was put off. */
import Link from "next/link";
import { listName, type NowItem } from "./now-model";

export function Offer({ lead, name, ...to }: { lead: string; name: string } & ({ onClick: () => void } | { href: string })) {
  const words = (
    <>
      <span>{lead}</span>
      <b>{name}</b>
    </>
  );
  if ("href" in to)
    return (
      <Link className="nw-offer" href={to.href} prefetch={false}>
        {words}
      </Link>
    );
  return (
    <button type="button" className="nw-offer" onClick={to.onClick}>
      {words}
    </button>
  );
}

/** What was put off, a row each: a tap brings it up. */
export function Waits({ items, onPick }: { items: readonly NowItem[]; onPick: (id: string) => void }) {
  return (
    <ul className="nw-waits">
      {items.map((i) => (
        <li key={i.id}>
          <button type="button" className="nw-row" onClick={() => onPick(i.id)}>
            <span className="nw-row-w">
              <span className="nw-row-t">{listName(i)}</span>
              <span className="nw-row-s" data-tone={i.tone}>
                {i.note}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
