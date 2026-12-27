"use client";

/**
 * The Office workspace moves on with the clock. A work page is drawn for one moment (`nowIso`): once a task's time
 * passes it is overdue, and after 18:00 Snooze has no "This evening". When the next such moment (scheduled-tasks.ts
 * nextWorkChangeMs) goes by, the page asks the server again: by a timer while it is on screen, and as soon as it comes
 * back into view. The day's own turn at 04:00 is useDayTurn's. It waits while `hold` is true (a sheet is open) or the
 * device is offline, and asks at most ASKS_MAX times per moment, ASK_GAP_MS apart, so a device whose clock runs ahead
 * of the server never loops.
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { nextWorkChangeMs } from "@/lib/scheduled-tasks";
import { todayKey } from "@/lib/life-day";

export const ASK_GAP_MS = 60_000;
export const ASKS_MAX = 3;
/** A timer longer than this overflows (setTimeout's 32 bits); a day is far under it, so it only guards. */
const TIMER_MAX_MS = 6 * 3_600_000;

export function useWorkClock(tasks: readonly { dueAt: string; allDay: boolean; done: boolean }[], nowIso: string, hold: boolean): void {
  const router = useRouter();
  const asked = useRef<{ at: number; times: number; last: number }>({ at: 0, times: 0, last: 0 });
  useEffect(() => {
    if (hold) return;
    const drawn = new Date(nowIso);
    const next = nextWorkChangeMs(tasks, drawn);
    if (next === null) return;
    let timer: number | undefined;
    const wake = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, Math.min(Math.max(ms, 0) + 250, TIMER_MAX_MS));
    };
    const look = () => {
      const now = Date.now();
      if (now < next) return wake(next - now);
      // Yesterday's page: useDayTurn is already asking for today's.
      if (document.visibilityState !== "visible" || navigator.onLine === false || todayKey() !== todayKey(drawn)) return;
      const a = asked.current;
      const times = a.at === next ? a.times : 0;
      if (times >= ASKS_MAX) return;
      if (now - a.last < ASK_GAP_MS) return wake(ASK_GAP_MS - (now - a.last));
      asked.current = { at: next, times: times + 1, last: now };
      router.refresh();
    };
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    window.addEventListener("online", look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
      window.removeEventListener("online", look);
    };
  }, [tasks, nowIso, hold, router]);
}
