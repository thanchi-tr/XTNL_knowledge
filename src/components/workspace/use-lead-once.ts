"use client";

import { useEffect } from "react";
import { withoutLead } from "@/lib/fix-card";

/**
 * The card just fixed (?card=, fix-card.ts) leads once: it leaves the address when the page has opened with it, so a
 * reload, Back or the next morning doesn't ask it first again. A beat later than the page's own effects: on a full page
 * load the router follows the address only from then on, and a refresh would still send the card.
 */
export function useLeadOnce(): void {
  useEffect(() => {
    const t = window.setTimeout(() => {
      const { search, pathname, hash } = window.location;
      const rest = withoutLead(search);
      if (rest !== search) window.history.replaceState(null, "", `${rest || pathname}${hash}`);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
}
