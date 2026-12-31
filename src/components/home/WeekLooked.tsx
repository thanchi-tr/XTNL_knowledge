"use client";

/**
 * "Your week" has been on screen with the week under review: that is looking back at it, so Now and the bell stop asking
 * (actions/rituals.ts markWeekLooked), also in a week with no question to answer. The page draws this only while that
 * week still waits.
 *
 * Said from the page once it is drawn and visible, not by the server while it reads: a prefetch reads the page as a visit
 * does (Next takes its prefetch header out of headers()), and nobody has seen that one. A mark that doesn't get through is
 * said nothing about: the next visit makes it. Draws nothing.
 */
import { useEffect } from "react";
import { markWeekLooked } from "@/app/actions/rituals";
import { reach } from "@/lib/reach";

export function WeekLooked({ monday }: { monday: string }) {
  useEffect(() => {
    let sent = false;
    const look = () => {
      if (sent || document.visibilityState !== "visible") return;
      sent = true;
      // refresh: Now, kept by the browser's Back, is read again and no longer offers it.
      void reach(() => markWeekLooked(monday, { refresh: true }));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [monday]);
  return null;
}
