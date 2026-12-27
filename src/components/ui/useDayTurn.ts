"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { todayKey } from "@/lib/life-day";
import { serverAnswers } from "@/lib/reach";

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
    let live = true;
    let looking = false;
    const look = async () => {
      if (looking || document.visibilityState !== "visible") return;
      const now = todayKey();
      if (now === day || asked.current === now) return;
      // A phone woken after 04:00 often has no network yet: it waits, and looks again when it has.
      looking = true;
      const up = await serverAnswers();
      looking = false;
      if (!live || !up) return;
      asked.current = now;
      router.refresh();
    };
    void look();
    const timer = window.setInterval(look, DAY_TURN_CHECK_MS);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    window.addEventListener("online", look);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      window.removeEventListener("online", look);
    };
  }, [day, hold, router]);
}
