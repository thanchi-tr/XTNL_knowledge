"use client";

/**
 * Closes a sheet the shell owns when the page under it changes. The shell stays mounted across pages, so without this
 * the phone's Back button changed the page and left the sheet open on top of the new one (ProfileMenu.tsx does the same
 * for its menu). `close` also runs once on mount, where nothing is open yet.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export function useCloseOnRoute(close: () => void): void {
  const pathname = usePathname();
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    latest.current();
  }, [pathname]);
}
