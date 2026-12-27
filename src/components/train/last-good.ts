/**
 * The last view that loaded, kept while a newer read of it failed. A failed read says nothing about what is logged, so
 * a card already on screen keeps what it showed (and everything typed in it) and says the latest didn't load. With none
 * loaded yet, the failed view itself: the card then says so instead of "nothing logged".
 */
import { useState } from "react";

export function useLastGood<T extends { failed?: boolean } | null>(view: T): T {
  const [good, setGood] = useState(view);
  // Adjusted while rendering, not in an effect: the card never draws a failed view first.
  if (!view?.failed && good !== view) setGood(view);
  return view?.failed ? good : view;
}
