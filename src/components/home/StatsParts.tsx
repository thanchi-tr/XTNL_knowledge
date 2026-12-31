"use client";

/**
 * The live part of You › Stats:
 *
 *   <DividendLine/>   the capital dividend as a line item, with Claim
 *                     (no loudest-panel treatment until it has a real sink).
 *                     Shown only while the dividend runs and something waits
 *                     or is banked: once credits count it is retired
 *                     (blueprint P17, D28) and LegacyCapital.tsx shows the
 *                     kept balance instead.
 */
import { useRef, useState, useTransition } from "react";
import { claimCapital } from "@/app/actions/capital";
import { reach } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { ActionError } from "./ActionError";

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
