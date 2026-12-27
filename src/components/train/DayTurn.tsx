"use client";

/**
 * The Body pages' day watch: draws nothing. A page is drawn for one life day (04:00 to 04:00); left open past it, or
 * brought back the next morning, it asks the server for the new one (useDayTurn), so nothing is logged on yesterday by
 * mistake. The typed figures stay: a refresh never remounts a form, and a form follows `today` until a day is picked.
 * `ask` counts what a card refused to send because the page was out of date: each one asks for the page again, once the
 * server answers. With no connection nothing is asked (a refresh would become the browser's error page, and the typed
 * figures would go with it); useDayTurn asks when it is back.
 *
 * It is a component of its own because it reads the router: the cards are drawn without one in the fixtures and the
 * checks, so a card renders it only where the page says so (`watchDay`).
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { serverAnswers } from "@/lib/reach";

/** A save tapped on a page whose day is over: nothing was sent, and the form now shows the new day. */
export const DAY_MOVED_ON = "A new day has started. Check the day, then log it.";

export function DayTurn({ day, ask = 0 }: { day: string; ask?: number }) {
  const router = useRouter();
  useDayTurn(day);
  useEffect(() => {
    if (ask === 0) return;
    let live = true;
    void serverAnswers().then((up) => {
      if (live && up) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [ask, router]);
  return null;
}
