"use client";

/** Two small choices this device keeps for a review. Storage that can't be used reads as the default. */
import { useSyncExternalStore } from "react";

export const TYPED_KEY = "xtnl:review:typed";
export const RATE_SEEN_KEY = "xtnl:review:rate-seen";

const listeners = new Set<() => void>();
/** What was chosen this visit, so a choice holds even where storage is blocked. */
const chosen = new Map<string, boolean>();

function readFlag(key: string): boolean {
  const now = chosen.get(key);
  if (now !== undefined) return now;
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function setFlag(key: string, on: boolean): void {
  if (readFlag(key) === on) return;
  chosen.set(key, on);
  try {
    if (on) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
  } catch {
    // Kept for this visit only.
  }
  for (const l of listeners) l();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A flag, with what the server and the first paint assume. */
export function useFlag(key: string, onServer = false): boolean {
  return useSyncExternalStore(subscribe, () => readFlag(key), () => onServer);
}
