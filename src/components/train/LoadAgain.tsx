"use client";

/**
 * A Body card whose read failed: it says so (never "nothing logged"), and offers Try again.
 *
 *   LoadFailed   the line, and Try again where the page has a router (`retry`; never in a fixture or a check). `behind`:
 *                the card still shows the last read that worked (last-good.ts)
 *   LoadAgain    asks whether the server answers, then for the page again. With no connection it says so and the page
 *                stays: a refresh would become the browser's error page. The focus goes to the card's heading once the
 *                read worked and this is gone
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UNREACHABLE, serverAnswers } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { focusIfLost } from "./focus";

export const BEHIND_LINE = "Couldn't load the latest. What you see may be out of date.";

export function LoadFailed({ what, behind = false, retry = false }: { what: "weigh-ins" | "sessions"; behind?: boolean; retry?: boolean }) {
  return (
    <>
      <p className="t-body wt-empty">{behind ? BEHIND_LINE : `Couldn't load your ${what}. What you logged is kept.`}</p>
      {retry && <LoadAgain />}
    </>
  );
}

export function LoadAgain() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [offline, setOffline] = useState(false);
  const heading = useRef<HTMLElement | null>(null);
  useEffect(
    () => () => {
      focusIfLost(
        () => {
          const h = heading.current;
          if (!h?.isConnected) return null;
          h.tabIndex = -1;
          return h;
        },
        { preventScroll: true }
      );
    },
    []
  );
  return (
    <div>
      <Button
        variant="secondary"
        aria-disabled={pending || undefined}
        onClick={(e) => {
          if (pending) return;
          heading.current = e.currentTarget.closest("section")?.querySelector("h2") ?? null;
          setOffline(false);
          start(async () => {
            if (await serverAnswers()) start(() => router.refresh());
            else setOffline(true);
          });
        }}
      >
        {pending ? "Trying again…" : "Try again"}
      </Button>
      {offline && (
        <p className="t-meta" role="alert">
          {UNREACHABLE}
        </p>
      )}
    </div>
  );
}
