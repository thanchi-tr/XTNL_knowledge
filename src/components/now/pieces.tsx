"use client";

/** The small pieces the opening screen's ends share: the one thing still offered, what was put off, and a link's settling. */
import Link from "next/link";
import { listName, type NowItem } from "./now-model";

type Armed = (fn: () => void) => void;
/** Whether a tap was meant for this. A link goes by itself: one that comes too soon after its screen did is held back with preventDefault. */
export function settled(armed: Armed): boolean {
  let up = false;
  armed(() => {
    up = true;
  });
  return up;
}

/** A button settles its own tap. `onGo`: the link was opened. */
type To = { onClick: () => void } | { href: string; armed: Armed; onGo?: () => void };

/** `onAway`: it can be put away, with a quiet "Not now" beside it. */
export function Offer({ onAway, ...offer }: { lead: string; name: string; onAway?: () => void } & To) {
  if (!onAway) return <Ask {...offer} />;
  return (
    <div className="nw-offer-2">
      <Ask {...offer} />
      <button type="button" className="nw-text" onClick={onAway}>
        Not now
      </button>
    </div>
  );
}

function Ask({ lead, name, ...to }: { lead: string; name: string } & To) {
  const words = (
    <>
      <span>{lead}</span>
      <b>{name}</b>
    </>
  );
  if ("href" in to)
    return (
      <Link
        className="nw-offer"
        href={to.href}
        prefetch={false}
        onClick={(e) => {
          if (settled(to.armed)) to.onGo?.();
          else e.preventDefault();
        }}
      >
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
