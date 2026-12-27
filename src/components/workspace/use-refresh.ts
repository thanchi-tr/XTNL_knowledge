"use client";

/**
 * Asking the server for the page again, without ever losing the page. In Next a refresh that finds no network becomes a
 * full page load, and offline that load is the browser's error page: so a refresh waits here until the app's server
 * has answered a small request. `navigator.onLine` alone can't tell: a phone with a dead signal still says true.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { serverAnswers } from "@/lib/reach";

/** How often a refresh that found no server looks again. */
export const REFRESH_LOOK_MS = 30_000;
/** A page read longer ago than this is read again when it comes back into view: its cards may be done on another device. */
export const STALE_MS = 5 * 60_000;

/** Calls `refresh` now if the page is old, and each time an old page comes back into view. Returns its off switch. */
export function watchStale(readAt: () => number, refresh: () => void): () => void {
  const look = () => {
    if (document.visibilityState === "visible" && Date.now() - readAt() > STALE_MS) refresh();
  };
  look();
  document.addEventListener("visibilitychange", look);
  window.addEventListener("focus", look);
  return () => {
    document.removeEventListener("visibilitychange", look);
    window.removeEventListener("focus", look);
  };
}

/** The hub while it is `on`. It looks when the page comes into view, never when a read lands: a wrong clock can't loop it. */
export function useStaleRefresh(readAt: number, on: boolean, refresh: () => void): void {
  const at = useRef(readAt);
  useEffect(() => {
    at.current = readAt;
  }, [readAt]);
  useEffect(() => (on ? watchStale(() => at.current, refresh) : undefined), [on, refresh]);
}

function subscribe(fn: () => void): () => void {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}

/** False while the device says it has no network. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}

/** `refresh` asks once; it happens when `ready` holds and the server answers. `loading`: asked for and not here yet. */
export function useRefresh(ready: boolean): { refresh: () => void; loading: boolean } {
  const router = useRouter();
  const [wanted, setWanted] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!wanted || !ready) return;
    let live = true;
    let looking = false;
    const look = async () => {
      if (looking || document.visibilityState !== "visible") return;
      looking = true;
      const up = await serverAnswers();
      looking = false;
      if (!live || !up) return;
      setWanted(false);
      start(() => router.refresh());
    };
    void look();
    const onLook = () => void look();
    const timer = window.setInterval(onLook, REFRESH_LOOK_MS);
    window.addEventListener("online", onLook);
    document.addEventListener("visibilitychange", onLook);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener("online", onLook);
      document.removeEventListener("visibilitychange", onLook);
    };
  }, [wanted, ready, router]);
  const refresh = useCallback(() => setWanted(true), []);
  return { refresh, loading: wanted || pending };
}
