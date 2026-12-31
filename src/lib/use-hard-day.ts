"use client";

import { useEffect } from "react";
import { HARD_WAIT_MS, markHardDay } from "@/lib/hard-day";

/** Marks today, once what calls it has been on screen a moment. */
export function useHardDay(): void {
  useEffect(() => {
    const t = window.setTimeout(markHardDay, HARD_WAIT_MS);
    return () => window.clearTimeout(t);
  }, []);
}
