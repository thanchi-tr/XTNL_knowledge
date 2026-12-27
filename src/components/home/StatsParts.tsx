"use client";

/**
 * The two live parts of You › Stats:
 *
 *   <TitleRing/>      "Distance to the next title": a ring (the kit's .pring
 *                     markup) that draws from the value seen on the last
 *                     visit, with the change stated in words. It is the
 *                     continuous character level through the current title
 *                     band, so a new title starts it again near 0%: that
 *                     visit says so and compares nothing.
 *   <DividendLine/>   the capital dividend as a line item, with Claim
 *                     (no loudest-panel treatment until it has a real sink).
 *                     Shown only while the dividend runs: once credits
 *                     count it is retired (blueprint P17, D28) and
 *                     LegacyCapital.tsx shows the kept balance instead.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { claimCapital } from "@/app/actions/capital";
import { play } from "@/lib/motion";
import { reach } from "@/lib/reach";
import { useLastSeen } from "@/components/ui/useLastSeen";
import { Button } from "@/components/ui/Button";
import { ActionError } from "./ActionError";

/** What the ring remembers between visits: the title it was measured to and the percentage, in one figure. */
export const ringSeenOf = (nextAt: number | null, pct: number): number => (nextAt ?? 0) * 1000 + pct;

/** The line under the ring. `seen` is the last visit's ringSeenOf; null on a first visit, or when nothing moved. */
export function ringLine(seen: number | null, now: { nextAt: number | null; pct: number; next: string | null; current: string }): string {
  if (now.next === null) return "You hold the highest one.";
  if (seen === null) return "Measured through your current title band. A new title starts it again.";
  if (Math.floor(seen / 1000) !== (now.nextAt ?? 0)) return `Your title is ${now.current} now, so this measures the way to ${now.next}.`;
  const change = now.pct - (seen % 1000);
  return change > 0 ? `+${change}% since your last visit.` : `Down ${-change}% since your last visit.`;
}

export function TitleRing({ fraction, next, nextAt, current }: { fraction: number; next: string | null; nextAt: number | null; current: string }) {
  const pct = Math.floor(Math.max(0, Math.min(1, fraction)) * 100);
  const last = useLastSeen("you:title-ring", ringSeenOf(nextAt, pct));
  // Only a percentage of the same title's band can be compared, or drawn from.
  const seen = last !== null && Math.floor(last / 1000) === (nextAt ?? 0) ? last % 1000 : null;
  const valRef = useRef<SVGCircleElement | null>(null);
  useEffect(() => {
    if (seen == null || seen === pct) return;
    void play(valRef.current, [{ strokeDashoffset: String(100 - seen) }, { strokeDashoffset: String(100 - pct) }], { duration: 700, fill: "backwards" });
  }, [seen, pct]);
  return (
    <section className="card pad" style={{ display: "flex", gap: 14, alignItems: "center" }}>
      <div className="pring" style={{ ["--sz" as string]: "72px", ["--sw" as string]: 6, ["--p" as string]: pct }} role="img" aria-label={next ? `${pct}% of the way to ${next}` : "No title left to reach"}>
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <circle className="trk" cx="18" cy="18" r="15.9" pathLength={100} />
          <circle ref={valRef} className="val" cx="18" cy="18" r="15.9" pathLength={100} />
        </svg>
        <div className="ctr" aria-hidden="true">
          <b className="t-numeral-s num">{pct}%</b>
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <b>{next && nextAt != null ? `${next} at ${nextAt}` : "No title left to reach"}</b>
        <div className="t-meta">{ringLine(last, { nextAt, pct, next, current })}</div>
      </div>
    </section>
  );
}

const oneDp = (v: number) => v.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

export function DividendLine({ amount, perHour, capped, balance }: { amount: number; perHour: number; capped: boolean; balance: number }) {
  const [isPending, startTransition] = useTransition();
  const [state, setState] = useState<{ claimed: number; balance: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const card = useRef<HTMLElement | null>(null);
  const claimable = amount >= 0.01 && state === null;

  function claim() {
    setError(null);
    startTransition(async () => {
      const res = await reach(() => claimCapital());
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setState({ claimed: res.amount, balance: res.balance });
      // Claim goes once it is claimed: focus moves to the card, never to nowhere.
      card.current?.focus({ preventScroll: true });
    });
  }

  return (
    <section ref={card} tabIndex={-1} className="card pad" aria-label="Capital dividend">
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <b>Capital dividend</b>
          <div className="t-meta">
            {state
              ? `Claimed ${oneDp(state.claimed)} · ${oneDp(state.balance)} banked. It accrues again from now.`
              : `${oneDp(amount)} waiting · ${oneDp(perHour)} an hour from your loadout · ${oneDp(balance)} banked${capped ? " · at the 48 h ceiling, so it has stopped growing" : ""}`}
          </div>
        </div>
        {claimable && (
          <Button variant="secondary" onClick={claim} disabled={isPending}>
            {isPending ? "Claiming…" : "Claim"}
          </Button>
        )}
      </div>
      {error && <ActionError>{error}</ActionError>}
    </section>
  );
}
