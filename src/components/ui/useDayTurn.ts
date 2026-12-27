"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { todayKey } from "@/lib/life-day";

/** How often an open page looks at the clock. It also looks when it comes back into view. */
export const DAY_TURN_CHECK_MS = 60_000;

/**
 * Refresh the page when its day is over. A page is drawn for one life day (04:00 to 04:00, `day`); left open past 04:00,
 * or brought back the next morning, it asks the server for the new one. It asks once for each new day, so a refresh that
 * fails or lags never loops. While `hold` is true (a session under way, a sheet being typed in) it waits; it looks again
 * when `hold` ends.
 */
export function useDayTurn(day: string, hold = false): void {
  const router = useRouter();
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (hold) return;
    const look = () => {
      if (document.visibilityState !== "visible") return;
      const now = todayKey();
      if (now === day || asked.current === now) return;
      asked.current = now;
      router.refresh();
    };
    look();
    const timer = window.setInterval(look, DAY_TURN_CHECK_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [day, hold, router]);
}
