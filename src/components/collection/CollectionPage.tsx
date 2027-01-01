"use client";

/**
 * You › Collection: what a year of doing looks like. Shelves of the topics the user really works on, the first one open;
 * then the chest itself, totals, months, quotes, memories and treats. A part with nothing in it is not drawn.
 *
 *   <CollectionPage view actions/>
 *
 * Drawn from CollectionView alone (lib/collection.ts makes it); what is done here is said by the action's own answer until
 * the page comes back with it. When the counts didn't load (`partial`) only what is won is shown.
 */
import { useState } from "react";
import Link from "next/link";
import type { ChoiceShow, CollectionView, FindShow, MarkView, MonthView } from "@/lib/collection-types";
import { FindArt, KeepQuote } from "@/components/reward/FindArt";
import { PickFind, PICK_FIND_TITLE } from "@/components/reward/PickFind";
import { quoteOf } from "@/components/reward/reward-words";
import { Sheet } from "@/components/ui/Sheet";
import type { CollectionActions } from "./actions";
import { ChestLooks } from "./ChestLooks";
import { boostWords, countsOf, many } from "./collection-words";
import { More } from "./More";
import { NextShelf } from "./NextShelf";
import { Shelf } from "./Shelf";
import { Treats } from "./Treats";

function Coin({ art, have }: { art: string; have: boolean }) {
  return have ? <span className="co-coin rw-solid" style={{ backgroundImage: `url(${art})` }} aria-hidden="true" /> : <span className="co-coin co-flat" style={{ maskImage: `url(${art})` }} aria-hidden="true" />;
}

function Totals({ marks, partial }: { marks: readonly MarkView[]; partial: boolean }) {
  return (
    <ul className="co-marks">
      {marks.map((m) => (
        <li key={m.id}>
          <Coin art={m.art} have={m.metal !== null} />
          <span>
            <b>{(partial ? (m.step ?? 0) : m.count).toLocaleString("en-GB")}</b>
            <span>{m.name}</span>
            {!partial && m.next !== null && <small>Next at {m.next.toLocaleString("en-GB")}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Months({ months }: { months: readonly MonthView[] }) {
  return (
    <ul className="co-months">
      {months.map((m) => (
        <li key={m.month} data-has={m.times > 0 ? "" : undefined}>
          <Coin art={m.art} have={m.times > 0} />
          <span>{m.name}</span>
          {m.times > 1 && <small>{m.times} times</small>}
          {m.times === 0 && <span className="sr-only">, not yet</span>}
        </li>
      ))}
    </ul>
  );
}

function Quotes({ lines, onKeep }: { lines: readonly FindShow[]; onKeep: CollectionActions["keepLine"] }) {
  return (
    <More all={lines} of="quotes">
      {(some) => (
        <ul className="co-quotes">
          {some.map((l) => (
            <li key={l.id}>
              <p className="co-quote">{quoteOf(l)}</p>
              <div className="co-quote-by">
                {l.author && <p className="co-meta">{l.author}</p>}
                {l.key && <KeepQuote show={l} onKeep={onKeep} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </More>
  );
}

function Memories({ backs }: { backs: readonly FindShow[] }) {
  return (
    <More all={backs} of="memories">
      {(some) => (
        <ul className="co-backs">
          {some.map((b) => {
            const inside = (
              <>
                <FindArt show={b} />
                <span className="co-line-t">
                  <b>{b.title}</b>
                  {b.sub && <small>{b.sub}</small>}
                </span>
              </>
            );
            return (
              <li key={b.id}>
                {b.href ? (
                  <Link className="co-back" href={b.href}>
                    {inside}
                  </Link>
                ) : (
                  <span className="co-back">{inside}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </More>
  );
}

export function CollectionPage({ view, actions }: { view: CollectionView; actions: CollectionActions }) {
  const { shelves, others, looks, marks, months, lines, backs, treats, own, choices, boost, wish, partial } = view;
  const { objects, topics } = countsOf(view);
  /** Told by hand; until then the first shelf is the open one. */
  const [told, setTold] = useState<Readonly<Record<string, boolean>>>({});
  /** The choice in the sheet: it stays there while the page that comes back no longer has it. */
  const [picking, setPicking] = useState<ChoiceShow | null>(null);
  const [pickUp, setPickUp] = useState(false);
  const choice = choices[0] ?? null;
  const begun = marks.filter((m) => m.metal !== null || (!partial && m.count > 0));
  const nothing = objects === 0;
  return (
    <div className="co-page">
      <header className="co-top">
        {nothing ? (
          <p className="co-head">{partial ? "Your collection" : "No objects yet"}</p>
        ) : (
          <p className="co-head">
            {many(objects, "object")} <span>on {many(topics, "shelf", "shelves")}</span>
          </p>
        )}
        {nothing && !partial && <p className="co-text">Your next chest has the first object.</p>}
        {partial && <p className="co-text">The counts didn&apos;t load. What you have is all here.</p>}
        {boost && <p className="co-text">{boostWords(boost)}.</p>}
      </header>

      {choice && (
        <button
          type="button"
          className="co-choice"
          onClick={() => {
            setPicking(choice);
            setPickUp(true);
          }}
        >
          <span className="co-choice-art">
            <FindArt show={choice.two[0]} size={64} />
            <FindArt show={choice.two[1]} size={64} />
          </span>
          <span>
            <b>{PICK_FIND_TITLE}</b>
            <small>From your chest</small>
          </span>
        </button>
      )}

      {wish && <NextShelf wish={wish} setWish={actions.setWish} />}

      {shelves.length > 0 && (
        <div className="co-shelves">
          {shelves.map((s, i) => (
            <Shelf key={s.id} shelf={s} partial={partial} open={told[s.id] ?? i === 0} onOpen={(open) => setTold((t) => ({ ...t, [s.id]: open }))} />
          ))}
        </div>
      )}

      {others.length > 0 && (
        <details className="co-others" open={shelves.length === 0}>
          <summary>{shelves.length === 0 ? many(others.length, "shelf", "shelves") : many(others.length, "more shelf", "more shelves")}</summary>
          <p className="co-meta">Do something in one and its shelf opens.</p>
          <ul>
            {others.map((t) => (
              <li key={t.id}>{t.name}</li>
            ))}
          </ul>
        </details>
      )}

      {looks.length > 0 && (
        <section>
          <h2>Your chest</h2>
          <ChestLooks looks={looks} onWear={actions.wearChest} />
        </section>
      )}
      {begun.length > 0 && (
        <section>
          <h2>Totals</h2>
          <Totals marks={begun} partial={partial} />
        </section>
      )}
      {months.some((m) => m.times > 0) && (
        <section>
          <h2>Months</h2>
          <Months months={months} />
        </section>
      )}
      {lines.length > 0 && (
        <section>
          <h2>Quotes</h2>
          <Quotes lines={lines} onKeep={actions.keepLine} />
        </section>
      )}
      {backs.length > 0 && (
        <section>
          <h2>Memories</h2>
          <Memories backs={backs} />
        </section>
      )}
      <section>
        <h2>Treats</h2>
        <Treats treats={treats} own={own} actions={actions} />
      </section>

      <Sheet open={pickUp} onClose={() => setPickUp(false)} title={<span className="sr-only">Your pick</span>}>
        {picking && <PickFind key={picking.day} heading="h2" choice={picking} onPick={actions.pickFind} onKeep={() => setPickUp(false)} onKeepLine={actions.keepLine} />}
      </Sheet>
    </div>
  );
}
