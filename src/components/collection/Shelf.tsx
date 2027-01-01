"use client";

/**
 * A topic's shelf. Folded it is one row; open, its eight pieces stand on two boards, four across. Each piece is cut out of
 * its own finish's sheet, so wood, stone and gold stand side by side; one still to come is its flat shape, cut by the wood
 * sheet as a mask, and asks for no other picture.
 *
 *   <Piece sheets i finish size/>        one cell; finish null is the flat shape
 *   <Shelf shelf partial open onOpen/>   the row and the boards; a tap on a piece opens PieceSheet
 */
import { useId, useState, type CSSProperties } from "react";
import type { Finish, PieceView, ShelfView } from "@/lib/collection-types";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { FINISHES, FINISH_WORD, countWords, foundWords, pieceHow, headLine, kinLine, pieceSays, rankLine } from "./collection-words";

const ACROSS = 4;
export function Piece({ sheets, i, finish, size, className }: { sheets: ShelfView["sheets"]; i: number; finish: Finish | null; size?: number; className?: string }) {
  const at = { "--px": `${((i % ACROSS) / (ACROSS - 1)) * 100}%`, "--py": `${Math.floor(i / ACROSS) * 100}%`, width: size, height: size };
  const picture = `url(${sheets[finish ?? 1]})`;
  return <span className={["co-cell", className].filter(Boolean).join(" ")} data-finish={finish ?? undefined} data-gone={finish === null ? "" : undefined} style={{ ...at, ...(finish === null ? { maskImage: picture } : { backgroundImage: picture }) } as CSSProperties} aria-hidden="true" />;
}

/** One piece, large, with what is known of it: or how it comes. */
function PieceBody({ piece, i, shelf, partial }: { piece: PieceView; i: number; shelf: ShelfView; partial: boolean }) {
  const found = foundWords(piece);
  return (
    <div className="co-piece">
      <span className="co-large" aria-hidden="true">
        {piece.have ? (
          <>
            <i className="rw-find-glow" style={{ backgroundImage: `url(${piece.art})` }} />
            <span className="rw-solid" style={{ backgroundImage: `url(${piece.art})` }} />
          </>
        ) : (
          <span className="co-flat" style={{ maskImage: `url(${piece.art})` }} />
        )}
      </span>
      {piece.have ? (
        <>
          <p className="co-lead">
            {shelf.name}
            {piece.finish && `, ${FINISH_WORD[piece.finish].toLowerCase()}`}
          </p>
          {piece.fact && <p className="co-fact">{piece.fact}</p>}
          {/* The same piece can come again, better: what it has been, and what it can still be. */}
          <ul className="co-finishes" aria-label="Finishes">
            {FINISHES.map((f) => {
              const has = piece.finish !== null && f <= piece.finish;
              return (
                <li key={f} data-has={has ? "" : undefined}>
                  <Piece sheets={shelf.sheets} i={i} finish={has ? f : null} />
                  <span>
                    {FINISH_WORD[f]}
                    {!has && <span className="sr-only">, not yet</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {found && <p className="co-meta">{found}</p>}
        </>
      ) : (
        <>
          <p className="co-lead">{pieceHow(piece, shelf, partial)[0]}</p>
          {pieceHow(piece, shelf, partial)
            .slice(1)
            .map((l) => (
              <p key={l} className="co-meta">
                {l}
              </p>
            ))}
        </>
      )}
    </div>
  );
}

export function Shelf({ shelf, partial, open, onOpen }: { shelf: ShelfView; partial: boolean; open: boolean; onOpen: (open: boolean) => void }) {
  const id = useId();
  // The piece stays while the sheet slides away.
  const [seen, setSeen] = useState<number | null>(null);
  const [up, setUp] = useState(false);
  const face = Math.max(0, shelf.pieces.findIndex((p) => p.have));
  const rank = partial ? null : shelf.rank;
  const line = rankLine(shelf, partial);
  const piece = seen === null ? null : shelf.pieces[seen];
  return (
    <section className="co-shelf" data-open={open ? "" : undefined} data-full={shelf.full ? "" : undefined} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="co-shelf-h">
        <button type="button" className="co-fold" aria-expanded={open} aria-controls={`${id}-b`} onClick={() => onOpen(!open)}>
          {/* Open, its pieces are right below: only a crest stands beside the name then. */}
          {shelf.crest ? <span className="co-crest rw-solid" style={{ backgroundImage: `url(${shelf.crest})` }} aria-hidden="true" /> : open ? null : <Piece sheets={shelf.sheets} i={face} finish={shelf.pieces[face]?.finish ?? null} className="co-face" />}
          <span className="co-name">
            <b>{shelf.name}</b>
            {rank && <small>{rank}</small>}
          </span>
          <span className="co-n">{countWords(shelf)}</span>
          <Icon name="chev" size={16} className="co-chev" />
        </button>
      </h2>
      {open && (
        <div id={`${id}-b`}>
          <ul className="co-boards">
            {shelf.pieces.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="co-stand"
                  aria-label={pieceSays(p, shelf)}
                  onClick={() => {
                    setSeen(i);
                    setUp(true);
                  }}
                >
                  <Piece sheets={shelf.sheets} i={i} finish={p.have ? (p.finish ?? 1) : null} />
                </button>
                <span className="co-tag" aria-hidden="true">
                  {p.name}
                </span>
              </li>
            ))}
          </ul>
          {line && <p className="co-meta co-rank">{line}</p>}
          {shelf.head > 0 && <p className="co-meta co-rank">{headLine(shelf)}</p>}
          {shelf.kin.length > 0 && <p className="co-meta co-rank">{kinLine(shelf)}</p>}
        </div>
      )}
      <Sheet open={up} onClose={() => setUp(false)} title={piece?.name ?? ""}>
        {piece && seen !== null && <PieceBody piece={piece} i={seen} shelf={shelf} partial={partial} />}
      </Sheet>
    </section>
  );
}
