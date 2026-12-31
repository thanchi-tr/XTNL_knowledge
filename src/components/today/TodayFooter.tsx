"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { DAY_START_HOUR } from "@/lib/life-day";
import { boardClock } from "@/lib/today-board";
import { LiveClock } from "./LiveClock";

const still = () => () => {};

/**
 * The board's last line: when a day ends, and how it all works. The life zone's clock stands before it only when this
 * device's own clock says another time (a trip, or a wrong zone: it would shift every day's edge unseen). The device
 * is asked after the page is drawn, so the server's first line holds. Rendered here rather than passed in as JSX from
 * the page, so the server hands over three strings instead of a multi-child element.
 */
export function TodayFooter({ time, zone, tz }: { time: string; zone: string; tz: string }) {
  const elsewhere = useSyncExternalStore(still, () => boardClock(new Date(), tz).time !== boardClock(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone).time, () => false);
  return (
    <p className="t-num">
      {elsewhere && (
        <>
          <LiveClock initialTime={time} zone={zone} tz={tz} /> ·{" "}
        </>
      )}
      A day ends at {DAY_START_HOUR} am ·{" "}
      <Link href="/today/rules#rewards" className="foot-link">
        How it works
      </Link>
    </p>
  );
}
