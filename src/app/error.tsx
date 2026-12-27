"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { openCapture } from "@/components/capture/events";

/**
 * The route error boundary. Every page here reads a remote database, so a
 * dropped connection is routine and recoverable, not exotic. It asks
 * /api/health which of the two happened, and says only what it knows: the
 * database is down (and capture still works), or this screen failed. It never
 * says typed text survived: what was typed on a screen that failed is gone.
 *
 * `unstable_retry` rather than `reset`: these pages fail because a fetch
 * failed, so re-rendering the same failed payload (what `reset` does) would
 * fail again. Retry re-runs the server render.
 */
const ERROR_COPY = {
  down: {
    title: "The database can't be reached",
    text: "You can still record: tap Capture. Your words stay on this device and save themselves when it is back.",
  },
  screen: { title: "This screen didn't load", text: "Nothing already saved was lost. Try again to load it." },
} as const;

const HEALTH_LIMIT_MS = 4_000;

/** True only when the health route itself answers "not ok": no answer at all is not proof of anything. */
async function databaseIsDown(signal: AbortSignal): Promise<boolean> {
  const res = await fetch("/api/health", { cache: "no-store", signal });
  const body: unknown = await res.json();
  return typeof body === "object" && body !== null && "ok" in body && body.ok === false;
}

export default function RouteError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const [down, setDown] = useState(false);
  useEffect(() => {
    console.error("Route error:", error);
  }, [error]);

  useEffect(() => {
    const stop = new AbortController();
    const timer = window.setTimeout(() => stop.abort(), HEALTH_LIMIT_MS);
    databaseIsDown(stop.signal)
      .then((isDown) => {
        if (!stop.signal.aborted) setDown(isDown);
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      stop.abort();
    };
  }, []);

  const copy = down ? ERROR_COPY.down : ERROR_COPY.screen;
  return (
    <div className="page narrow">
      <div role="alert" style={{ paddingTop: 48 }}>
        <h2 className="t-display-l">{copy.title}</h2>
        <p className="ink-1" style={{ marginTop: 12 }}>
          {copy.text}
        </p>
        {/* The digest makes a report actionable; the raw message can carry query internals. */}
        {error.digest && (
          <p className="t-meta" style={{ marginTop: 12 }}>
            Reference {error.digest}
          </p>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 32 }}>
        <Button variant="primary" size="lg" onClick={() => unstable_retry()}>
          Try again
        </Button>
        <Button variant="secondary" size="lg" onClick={() => openCapture()}>
          Capture
        </Button>
        <Button variant="quiet" size="lg" href="/today">
          Back to Today
        </Button>
      </div>
    </div>
  );
}
