"use client";

/**
 * The search's last part: your tasks, habits, goals and places (actions/brain.ts searchElsewhere). Never a work tab or a
 * customer. `q` is the query as the URL holds it, so it has already waited for the typing to stop.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { searchElsewhere } from "@/app/actions/brain";
import { PASS_WORDS } from "@/lib/brain-search";

export type ElsewhereHit = Awaited<ReturnType<typeof searchElsewhere>>[number];

const KIND_NAME: Readonly<Record<ElsewhereHit["kind"], string>> = { task: "Task", goal: "Goal", place: "Place" };
export const ELSEWHERE_MIN = 2;

export function Elsewhere({ q }: { q: string }) {
  const [found, setFound] = useState<{ q: string; hits: ElsewhereHit[] | null } | null>(null);
  const asked = q.trim();
  useEffect(() => {
    if (asked.length < ELSEWHERE_MIN) return;
    let cancelled = false;
    searchElsewhere(asked)
      .then((hits) => {
        if (!cancelled) setFound({ q: asked, hits });
      })
      .catch(() => {
        if (!cancelled) setFound({ q: asked, hits: null });
      });
    return () => {
      cancelled = true;
    };
  }, [asked]);

  if (asked.length < ELSEWHERE_MIN) return null;
  if (found?.q !== asked) return <p className="t-meta br-else-wait">Searching tasks and places…</p>;
  if (found.hits === null) return <p className="st-error br-else-wait">Couldn&apos;t search tasks and places.</p>;
  return <ElsewhereList hits={found.hits} />;
}

export function ElsewhereList({ hits }: { hits: readonly ElsewhereHit[] }) {
  if (hits.length === 0) return null;
  return (
    <section className="br-sec" aria-label="Elsewhere">
      <h2 className="br-h">Elsewhere</h2>
      {hits[0].near && <p className="t-meta">{PASS_WORDS[hits[0].near]}</p>}
      <ul className="br-list">
        {hits.map((h) => {
          const body = (
            <>
              <span className="br-t">{h.title}</span>
              {h.snippet && <span className="br-snip">{h.snippet}</span>}
              <span className="t-meta">
                {KIND_NAME[h.kind]}
                {h.done && ", done"}
              </span>
            </>
          );
          return (
            <li key={`${h.kind}:${h.id}`}>
              {h.href ? (
                <Link href={h.href} prefetch={false} className="br-row">
                  {body}
                </Link>
              ) : (
                <div className="br-row">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
