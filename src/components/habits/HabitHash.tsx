"use client";

import { useEffect } from "react";

/**
 * /today/habits#<templateId> (the drawer's "Track record ›"): scrolls to that habit's year, opens the folds it is
 * in (The whole year, Ended), rings the card (data-target; :target never matches after a client-side navigation) and moves
 * focus to its name. Again on every hash change. Draws nothing.
 */
export function HabitHash() {
  useEffect(() => {
    const go = () => {
      let id = "";
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      const card = id ? document.getElementById(id) : null;
      if (!card || !card.classList.contains("hh-card")) return;
      // "The whole year", and "Ended" inside it.
      for (let fold = card.closest("details"); fold; fold = fold.parentElement?.closest("details") ?? null) fold.open = true;
      for (const el of document.querySelectorAll(".hh-card[data-target]")) el.removeAttribute("data-target");
      card.setAttribute("data-target", "");
      card.scrollIntoView({ block: "start" });
      card.querySelector<HTMLElement>(".hh-title")?.focus({ preventScroll: true });
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  return null;
}
