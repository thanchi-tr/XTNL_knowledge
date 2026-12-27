"use client";

/**
 * You and Emblems left open past 04:00: the page asks for the new day (useDayTurn). It waits while a text field or an
 * open sheet has focus, so nothing typed is ever refreshed away. Draws nothing.
 */
import { useEffect, useState } from "react";
import { useDayTurn } from "@/components/ui/useDayTurn";

/** Being typed in, or inside an open sheet. */
export const DAY_TURN_HOLDS = 'input, textarea, select, [contenteditable="true"], [aria-modal="true"] *, [aria-modal="true"]';

export function DayTurn({ day }: { day: string }) {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    let timer = 0;
    // After the event: on focusout the next element isn't focused yet.
    const look = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHold(document.activeElement?.matches(DAY_TURN_HOLDS) ?? false), 0);
    };
    look();
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", look);
    };
  }, []);
  useDayTurn(day, hold);
  return null;
}
