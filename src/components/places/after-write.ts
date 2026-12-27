/**
 * What follows a write, or Cancel, on a Places page (browser only; PlacesRoutes passes the router in).
 *
 *   afterWrite(router, to, isHere)   leaves for `to` and clears every page Back would show; with no `to`, or once the
 *                                    user has gone elsewhere, only the clearing, and only when the server answers
 *   refreshWhenUp(router)            that clearing: a refresh that waits for the server
 *
 * Leaving never adds a page to the history: when the page before this one is `to` (an edit opened from its visit, a
 * check-in opened from Visits) it goes back to it, so the next Back leaves it; else `to` takes this page's place.
 * The browser's own list of pages says which. A browser without one always takes the place.
 */
import { serverAnswers } from "@/lib/reach";

export interface WriteRouter {
  replace: (href: string) => void;
  back: () => void;
  refresh: () => void;
}

/** How often a refresh that found no server looks again. It also looks when the network or the page comes back. */
export const SERVER_LOOK_MS = 30_000;

/** The part of the browser's Navigation API read here (TypeScript's DOM types don't have it yet). */
interface PageHistory {
  currentEntry: { index: number } | null;
  entries: () => { url: string | null; sameDocument: boolean }[];
}

/** The page before this one, in this tab and this load of the app, is `path`. */
export function cameFrom(path: string): boolean {
  const pages = (window as unknown as { navigation?: PageHistory }).navigation;
  const at = pages?.currentEntry?.index ?? 0;
  if (!pages || at < 1) return false;
  const before = pages.entries()[at - 1];
  return !!before?.url && before.sameDocument && new URL(before.url).pathname === path;
}

let stopWaiting: (() => void) | null = null;

/**
 * Refresh once the server answers. With no network, Next turns a refresh into a full page load, and offline that is
 * the browser's error page: it would cost the photos a form still holds, or the page the user has moved to. One
 * refresh waits at a time (it clears every page, whichever write asked).
 */
export function refreshWhenUp(router: Pick<WriteRouter, "refresh">): void {
  stopWaiting?.();
  let live = true;
  let looking = false;
  const look = async () => {
    if (looking || document.visibilityState !== "visible") return;
    looking = true;
    const up = await serverAnswers();
    looking = false;
    if (!live || !up) return;
    stop();
    router.refresh();
  };
  const onLook = () => void look();
  const timer = window.setInterval(onLook, SERVER_LOOK_MS);
  window.addEventListener("online", onLook);
  document.addEventListener("visibilitychange", onLook);
  function stop() {
    live = false;
    stopWaiting = null;
    window.clearInterval(timer);
    window.removeEventListener("online", onLook);
    document.removeEventListener("visibilitychange", onLook);
  }
  stopWaiting = stop;
  void look();
}

/**
 * It waits for the next task: the server action is still the router's running action when its answer arrives, and a
 * refresh asked for in the same breath as a navigation is then dropped. Going back, the refresh is asked for as the
 * page before arrives (the router's own listener runs first), so what it showed before the write is not shown again.
 */
export function afterWrite(router: WriteRouter, to: string | null, isHere: () => boolean): void {
  window.setTimeout(() => {
    if (to === null || !isHere()) {
      refreshWhenUp(router);
      return;
    }
    stopWaiting?.();
    if (cameFrom(to)) {
      window.addEventListener("popstate", () => router.refresh(), { once: true });
      router.back();
      return;
    }
    router.replace(to);
    router.refresh();
  }, 0);
}
