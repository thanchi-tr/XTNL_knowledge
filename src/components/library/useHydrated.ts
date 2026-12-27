"use client";

import { useSyncExternalStore } from "react";

const never = () => () => undefined;

/**
 * False on the server and while the page hydrates, then true. A sheet that a link opens (?idea=<id>) waits for it: the
 * server can't draw a portal, so opening on the first render would not match what it sent.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
