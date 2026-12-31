"use client";

/**
 * Everything, one list: what is left today, what is coming, what waits in Anytime, the rest of the app, and what is done.
 * Beside the one thing on a wide screen, behind "See all" on a phone. A row brings its thing to the front.
 */
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { CardMoves, NowItem } from "./now-model";

export interface AllRow {
  id: string;
  name: string;
  sub?: string | null;
  tone?: "late" | "habit" | "must" | "plain";
  /** A row is a button, a link, or a fact. */
  go?: () => void;
  href?: string;
  /** The link was opened. */
  onGo?: () => void;
  /** At the end of a row that is a fact, or the way to one. */
  end?: string;
  /** One of the day's three: a green check once it is done. */
  check?: boolean;
  /** The day's cards: how their levels moved, the ideas behind it one tap away. */
  moves?: CardMoves | null;
  /** One small button of its own, on a row that isn't one. */
  act?: { name: string; say: string; go: () => void };
}
export interface AllSection {
  title: string;
  rows: AllRow[];
}

export const toneOf = (i: Pick<NowItem, "tone">): AllRow["tone"] => i.tone;

export function NowAll({ sections, onFind, heading }: { sections: readonly AllSection[]; onFind: () => void; heading: boolean }) {
  return (
    <div className="nw-list">
      {heading && <h2 className="nw-list-t">Everything</h2>}
      <button type="button" className="nw-find" onClick={onFind}>
        Find anything
      </button>
      {sections
        .filter((s) => s.rows.length > 0)
        .map((s) => (
          <section key={s.title} aria-label={s.title}>
            <h3>{s.title}</h3>
            <ul>
              {s.rows.map((r) => (
                <li key={r.id}>
                  <Row row={r} />
                </li>
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

/** A fact that opens to the ideas it counts, each a way to its own page. */
export function MovesRow({ name, end, moves }: { name: string; end?: string; moves: CardMoves }) {
  return (
    <details className="nw-moves">
      <summary className="nw-row">
        <span className="nw-row-t">{name}</span>
        <span className="nw-row-e">{end}</span>
        <Icon name="chev" size={16} />
        <span className="nw-row-s">{moves.line}</span>
      </summary>
      <ul>
        {moves.ideas.map((m) => (
          <li key={m.id}>
            <Row row={{ id: m.id, name: m.title, sub: m.line, href: `/library/${m.id}` }} />
          </li>
        ))}
      </ul>
    </details>
  );
}

const CheckMark = ({ on }: { on: boolean }) => (
  <span className="nw-row-c" data-on={on ? "" : undefined}>
    <span className="sr-only">{on ? "Done" : "Not done yet"}</span>
    {on && <Icon name="check" size={12} />}
  </span>
);

function Row({ row }: { row: AllRow }) {
  if (row.moves) return <MovesRow name={row.name} end={row.end} moves={row.moves} />;
  const words = (
    <span className="nw-row-w">
      <span className="nw-row-t">{row.name}</span>
      {row.sub && (
        <span className="nw-row-s" data-tone={row.tone ?? "plain"}>
          {row.sub}
        </span>
      )}
    </span>
  );
  if (row.href)
    return (
      <Link href={row.href} prefetch={false} className="nw-row" onClick={row.onGo}>
        {words}
        {row.end && <span className="nw-row-e">{row.end}</span>}
        {row.check === undefined ? <Icon name="chev" size={16} /> : <CheckMark on={row.check} />}
      </Link>
    );
  if (row.go)
    return (
      <button type="button" className="nw-row" onClick={row.go}>
        {words}
        {row.check === undefined ? <Icon name="chev" size={16} /> : <CheckMark on={row.check} />}
      </button>
    );
  return (
    <div className="nw-row still">
      {words}
      {row.end && <span className="nw-row-e">{row.end}</span>}
      {row.check !== undefined && <CheckMark on={row.check} />}
      {row.act && (
        <button type="button" className="nw-row-act" onClick={row.act.go} aria-label={row.act.say}>
          {row.act.name}
        </button>
      )}
    </div>
  );
}
