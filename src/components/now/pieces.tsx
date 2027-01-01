"use client";

/** The small pieces the opening screen and its ends share: how near the chest is, the one thing still offered, what was put off, and a link's settling. */
import Link from "next/link";
import { CHEST_NEXT, listName, type ChestLineView, type NowItem } from "./now-model";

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

/** What a narrow phone has room for with its "Next: ", in letters. */
const NEXT_FITS = 20;
/**
 * How near today's chest is: two small bars and "1 of 2 done", then the way to it. `still`: words alone, with the chest
 * itself on screen or at the day's end. `kept`: where what it held stands, null for nothing to keep.
 */
export function ChestLine({ line, still, onOpen, kept = null, armed }: { line: ChestLineView; still?: boolean; onOpen?: () => void; kept?: string | null; armed?: Armed }) {
  const { state, done, need, next } = line;
  return (
    <div className="nw-chest" data-state={state}>
      {state === "locked" ? (
        <>
          <span className="nw-chest-n">
            {Array.from({ length: need }, (_, i) => (
              <i key={i} data-on={i < done ? "" : undefined} aria-hidden="true" />
            ))}
            {`Chest: ${done} of ${need}`}
            <span className="nw-chest-w"> done</span>
          </span>
          {next && (
            <span className="nw-chest-next">
              {next.startsWith(CHEST_NEXT) ? (
                <>
                  <span className={next.length > NEXT_FITS ? "nw-chest-w" : undefined}>{CHEST_NEXT}</span>
                  {next.slice(CHEST_NEXT.length)}
                </>
              ) : (
                next
              )}
            </span>
          )}
        </>
      ) : state === "ready" ? (
        still || !onOpen ? (
          <span>Chest ready</span>
        ) : (
          <button type="button" className="nw-text" onClick={onOpen}>
            Chest ready. Open it
          </button>
        )
      ) : still || !kept || !armed ? (
        <span>Chest opened</span>
      ) : (
        <Link className="nw-text" href={kept} prefetch={false} onClick={(e) => !settled(armed) && e.preventDefault()}>
          Chest opened. See it
        </Link>
      )}
    </div>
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
