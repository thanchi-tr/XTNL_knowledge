"use client";

/**
 * What a chest holds beside its amount: an object of a topic, a quote, a look back, a treat or a boost.
 *
 *   <FindArt show size glow/>          its picture; a look back with a photo is the photo, framed. `glow`: a soft light
 *                                      behind it in its own colours (the picture itself, blurred), so every wood, stone and
 *                                      metal glows as itself with no colour written down anywhere
 *   <FindWords show onKeepLine/>       its name, what it belongs to, and its fact in quiet text; a quote is set as a quote,
 *                                      with "Keep it" when it can be kept
 *   findReady(show)                    settles once the picture is here, or after a moment: it never rises empty
 *
 * The name is always text, so a picture that doesn't load takes nothing away. Gilt or stone is in the path alone.
 */
import { useState } from "react";
import { announce } from "@/lib/celebrate";
import type { FindShow } from "@/lib/collection-types";
import { findUnder, isLongTitle, quoteOf } from "./reward-words";

const AT = "/chest/v2";
/** Never nothing: each kind has a picture of its own to fall back on. */
export const findSrc = (show: FindShow): string => show.photo ?? show.art ?? `${AT}/${show.k === "object" ? show.id : show.k}.webp`;

export function findReady(show: FindShow | null | undefined, ms = 900): Promise<void> {
  if (!show || typeof Image === "undefined") return Promise.resolve();
  const img = new Image();
  img.src = findSrc(show);
  return Promise.race([img.decode().catch(() => undefined), new Promise<void>((r) => window.setTimeout(r, ms))]);
}

export function FindArt({ show, size, glow = false, className }: { show: FindShow; size?: number; glow?: boolean; className?: string }) {
  const src = findSrc(show);
  const picture = { backgroundImage: `url(${src})` };
  return (
    <span className={["rw-find", className].filter(Boolean).join(" ")} data-k={show.k} data-photo={show.photo ? "" : undefined} style={{ width: size, height: size }} aria-hidden="true">
      {glow && <i className="rw-find-glow" style={picture} />}
      {show.photo ? (
        // Plain, as places/Photo.tsx: a private photo, already at the size it is shown.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={480} height={480} alt="" className="rw-photo" decoding="async" />
      ) : (
        <span className="rw-solid" style={picture} />
      )}
    </span>
  );
}

export type KeepLine = (key: string) => Promise<{ ok: true } | { ok: false; error: string }>;
export const KEEP_FAILED = "Couldn't reach the server. It keeps until you try again.";

/** "Keep it" under a quote, then "Kept": it comes back on a day it fits. */
export function KeepQuote({ show, onKeep }: { show: FindShow; onKeep: KeepLine }) {
  const [state, setState] = useState<"open" | "busy" | "kept">("open");
  const [error, setError] = useState<string | null>(null);
  const kept = show.kept === true || state === "kept";
  async function keep() {
    if (kept || state === "busy" || !show.key) return;
    setState("busy");
    setError(null);
    const res = await onKeep(show.key).catch(() => ({ ok: false as const, error: KEEP_FAILED }));
    setState(res.ok ? "kept" : "open");
    if (res.ok) announce("Kept");
    else setError(res.error);
  }
  return (
    <>
      {/* aria-disabled, not disabled: the focus stays on it. */}
      <button type="button" className="rw-keepit" aria-disabled={kept || state === "busy" || undefined} onClick={() => void keep()}>
        {kept ? "Kept" : state === "busy" ? "Keeping it" : "Keep it"}
      </button>
      {error && (
        <p className="rw-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function FindWords({ show, onKeepLine }: { show: FindShow; onKeepLine?: KeepLine }) {
  if (show.k === "line")
    return (
      <div className="rw-found" data-k="line">
        <p className="rw-quote">{quoteOf(show)}</p>
        {show.author && <p className="rw-found-sub">{show.author}</p>}
        {onKeepLine && show.key && <KeepQuote show={show} onKeep={onKeepLine} />}
      </div>
    );
  return (
    <div className="rw-found" data-k={show.k}>
      <p className="rw-found-name" data-long={isLongTitle(show.title) ? "" : undefined}>
        {show.title}
      </p>
      {findUnder(show) && (
        <p className="rw-found-sub" data-full={show.crest ? "" : undefined}>
          {show.crest && <span className="rw-solid rw-crest" style={{ backgroundImage: `url(${show.crest})` }} aria-hidden="true" />}
          {findUnder(show)}
        </p>
      )}
      {show.text && <p className="rw-fact">{show.text}</p>}
    </div>
  );
}
