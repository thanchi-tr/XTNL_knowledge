"use client";

/**
 * What an idea connects to, under its answer wherever it opens (the sheet, its page, the Field page): what you noted
 * later, the ideas linked to it (either way), and up to five that read close. Each part is hidden when it is empty.
 * Read when the idea opens (actions/brain.ts loadIdeaThread). Link and Unlink show at once and go back if the save fails.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { linkIdeas, loadIdeaThread, type IdeaThreadData } from "@/app/actions/brain";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Tabs";
import { shortDate } from "./library-model";

export function IdeaThread({ ideaId, now }: { ideaId: string; now: number }) {
  const [data, setData] = useState<IdeaThreadData | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Links changed here, over what was loaded. */
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadIdeaThread(ideaId)
      .then((res) => {
        if (!cancelled) setData(res.ok ? res.value : "failed");
      })
      .catch(() => {
        if (!cancelled) setData("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [ideaId, attempt]);

  if (data === null) {
    return (
      <div className="idea-thread" aria-busy="true">
        <span className="sr-only">Loading what this connects to</span>
        <Skeleton w="46%" h={14} />
        <Skeleton w="82%" h={18} />
      </div>
    );
  }
  if (data === "failed") {
    return (
      <div className="idea-thread">
        <p className="st-error" role="alert">
          Couldn&apos;t load what this connects to.
        </p>
        <Button
          variant="quiet"
          onClick={() => {
            setData(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  async function toggle(id: string, on: boolean) {
    const put = (value: boolean) => setChanged((m) => new Map(m).set(id, value));
    setError(null);
    put(on);
    const ok = await linkIdeas(ideaId, id, on).then(
      (r) => r.ok,
      () => false
    );
    if (ok) return;
    put(!on);
    setError(on ? "Couldn't link them. Try again." : "Couldn't unlink them. Try again.");
  }

  return (
    <>
      <IdeaThreadView data={data} now={now} isLinked={(id, stored) => changed.get(id) ?? stored} onToggle={(id, on) => void toggle(id, on)} />
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** The thread's three parts, drawn. A row keeps its place when its link changes, so the same button takes it back. */
export function IdeaThreadView({
  data,
  now,
  isLinked,
  onToggle,
}: {
  data: IdeaThreadData;
  now: number;
  isLinked: (id: string, stored: boolean) => boolean;
  onToggle: (id: string, on: boolean) => void;
}) {
  if (data.notes.length + data.linked.length + data.related.length === 0) return null;
  const row = (idea: { id: string; title: string }, stored: boolean) => {
    const on = isLinked(idea.id, stored);
    return (
      <li key={idea.id}>
        <Link href={`/library/${idea.id}`} prefetch={false}>
          {idea.title}
        </Link>
        <Button variant="quiet" onClick={() => onToggle(idea.id, !on)} aria-label={`${on ? "Unlink" : "Link"}: ${idea.title}`}>
          {on ? "Unlink" : "Link"}
        </Button>
      </li>
    );
  };
  return (
    <div className="idea-thread">
      {data.notes.length > 0 && (
        <section aria-label="You also noted">
          <h3 className="br-h">You also noted</h3>
          <ul className="idea-notes">
            {data.notes.map((n) => (
              <li key={n.id}>
                <p>{n.text}</p>
                <span className="t-meta">{shortDate(Date.parse(n.at), now)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.linked.length > 0 && (
        <section aria-label="Linked">
          <h3 className="br-h">Linked</h3>
          <ul className="idea-links">{data.linked.map((l) => row(l, true))}</ul>
        </section>
      )}
      {data.related.length > 0 && (
        <section aria-label="Related">
          <h3 className="br-h">Related</h3>
          <ul className="idea-links">{data.related.map((r) => row(r, false))}</ul>
        </section>
      )}
    </div>
  );
}
