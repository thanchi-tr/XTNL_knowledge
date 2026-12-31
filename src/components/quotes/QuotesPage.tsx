"use client";

/**
 * Body › Mind › Quotes: the last one a check-in brought, to read again, what the user kept and added, one form to add another, and every quote by the moment it is for.
 * A check-in picks from these by fixed rules (src/lib/quotes.ts). Nothing here counts or pays.
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addQuote, markQuote, removeQuote } from "@/app/actions/quotes";
import type { QuoteResult } from "@/lib/quotes-server";
import { addDays, dayKeyOf, type DayKey } from "@/lib/life-day";
import { dayLabelOf } from "@/lib/mind";
import { AUTHOR_MAX, NEEDS, NEED_CHOICE, NEED_LINE, QUOTE_MAX, lastShownOf, type Need, type QuoteView } from "@/lib/quotes";
import { needsPeople } from "@/lib/mind-support";
import { newClientId } from "@/components/mind/CheckInSheet";
import { People } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useDayTurn } from "@/components/ui/useDayTurn";

function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (run: () => Promise<QuoteResult<unknown>>): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    setError(null);
    const res = await run().catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
    setSaving(false);
    if (!res.ok) setError(res.error);
    return res.ok;
  };
  return { saving, error, save };
}

function Err({ text }: { text: string | null }) {
  return text ? (
    <p className="gl-err" role="alert">
      {text}
    </p>
  ) : null;
}

function Row({ q }: { q: QuoteView }) {
  const { saving, error, save } = useSave();
  const [sure, setSure] = useState(false);
  const mark = (deed: "keep" | "unkeep" | "hide" | "show") => () => void save(() => markQuote(q.key, deed, true));
  return (
    <li>
      <p className="qt-text">{q.text}</p>
      <p className="qt-by">{[q.author, q.source].filter(Boolean).join(", ") || "Your own"}</p>
      <div className="qt-acts">
        {q.own ? (
          <Button variant="quiet" disabled={saving} onClick={() => (sure ? void save(() => removeQuote(q.key)) : setSure(true))}>
            {sure ? "Remove it for good" : "Remove"}
          </Button>
        ) : q.hidden ? (
          <Button variant="quiet" disabled={saving} onClick={mark("show")}>
            Show it again
          </Button>
        ) : (
          <>
            <Button variant="quiet" disabled={saving} onClick={mark(q.kept ? "unkeep" : "keep")}>
              {q.kept ? "Don’t keep" : "Keep"}
            </Button>
            <Button variant="quiet" disabled={saving} onClick={mark("hide")}>
              Don’t show again
            </Button>
          </>
        )}
        {sure && (
          <Button variant="quiet" disabled={saving} onClick={() => setSure(false)}>
            No
          </Button>
        )}
      </div>
      <Err text={error} />
    </li>
  );
}

const List = ({ quotes }: { quotes: readonly QuoteView[] }) => (
  <ul className="qt-list">
    {quotes.map((q) => (
      <Row key={q.key} q={q} />
    ))}
  </ul>
);

function Add({ today }: { today: DayKey }) {
  const { saving, error, save } = useSave();
  const [text, setText] = useState("");
  const [author, setAuthor] = useState("");
  const [needs, setNeeds] = useState<readonly Need[]>([]);
  // Today and Yesterday turn over at 04:00: left open past it, the page asks for the new day, but never while words wait here.
  useDayTurn(today, saving || text !== "" || author !== "" || needs.length > 0);
  const id = useRef<string | null>(null);
  const add = async () => {
    // One id for one quote: a retry after a lost answer adds it once.
    const key = (id.current ??= newClientId());
    if (!(await save(() => addQuote(key, { text, author, needs: [...needs] })))) return;
    id.current = null;
    setText("");
    setAuthor("");
    setNeeds([]);
  };
  return (
    <form
      className="gl-form"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      {/* More than a quote may be, so one pasted too long is said and not cut. */}
      <textarea className="qt-area" aria-label="The quote" placeholder="A line worth remembering" value={text} maxLength={QUOTE_MAX * 10} onChange={(e) => setText(e.target.value)} />
      {/* Words about wanting to die or self-harm: people first, and what was typed stays. */}
      {(needsPeople(text) || needsPeople(author)) && <People />}
      {(text.trim() !== "" || needs.length > 0) && (
        <>
          <input className="qt-line" aria-label="Who said it, if you know" placeholder="Who said it, if you know" value={author} maxLength={AUTHOR_MAX} autoComplete="off" onChange={(e) => setAuthor(e.target.value)} />
          <div className="gl-field" role="group" aria-label="Show it when I feel">
            <p className="gl-label">Show it when I feel</p>
            <div className="gl-opts">
              {NEEDS.map((n) => (
                <button key={n} type="button" className="gl-opt" aria-pressed={needs.includes(n)} onClick={() => setNeeds((was) => (was.includes(n) ? was.filter((x) => x !== n) : [...was, n]))}>
                  {NEED_CHOICE[n]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Button variant="primary" type="submit" disabled={saving || !text.trim() || needs.length === 0}>
              Add it
            </Button>
          </div>
        </>
      )}
      <Err text={error} />
    </form>
  );
}

export function QuotesFailed({ line }: { line: string }) {
  const router = useRouter();
  return (
    <div className="qt-page">
      <p className="gl-text" role="alert">
        {line}
      </p>
      <div>
        <Button onClick={() => router.refresh()}>Try again</Button>
      </div>
    </div>
  );
}

export function QuotesPage({ quotes, today }: { quotes: readonly QuoteView[]; today: DayKey }) {
  const last = lastShownOf(quotes);
  const lastDay = last?.seenAt ? dayKeyOf(new Date(last.seenAt)) : today;
  const kept = quotes.filter((q) => q.kept);
  const hidden = quotes.filter((q) => q.hidden);
  return (
    <div className="qt-page">
      {last && (
        <section aria-label="Last one you got">
          <h2>Last one you got</h2>
          <p className="qt-by">{lastDay === today ? "Today" : lastDay === addDays(today, -1) ? "Yesterday" : dayLabelOf(lastDay)}</p>
          <List quotes={[last]} />
        </section>
      )}
      <section aria-label="Kept">
        <h2>Kept</h2>
        {kept.length > 0 ? <List quotes={kept} /> : <p className="gl-text">Nothing yet. Tap Keep on a line you like and it comes back on a day it fits.</p>}
      </section>
      <section aria-label="Add your own">
        <h2>Add your own</h2>
        <Add today={today} />
      </section>
      <section aria-label="All of them">
        <h2>All of them</h2>
        {NEEDS.map((n) => {
          const of = quotes.filter((q) => !q.hidden && q.needs.includes(n));
          return (
            <details className="qt-more" key={n}>
              <summary>
                {NEED_LINE[n]} <span>{of.length}</span>
              </summary>
              <List quotes={of} />
            </details>
          );
        })}
        {hidden.length > 0 && (
          <details className="qt-more">
            <summary>
              Not shown again <span>{hidden.length}</span>
            </summary>
            <List quotes={hidden} />
          </details>
        )}
      </section>
    </div>
  );
}
