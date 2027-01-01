"use client";

import { useRef, useState } from "react";

const DOUBLE_MS = 400;
/** What can't be taken back is tapped twice, and a double tap is one tap. `sure`: the next one does it. */
export function useTwice(run: () => void): { sure: boolean; tap: () => void } {
  const [sure, setSure] = useState(false);
  const at = useRef(0);
  return {
    sure,
    tap: () => {
      if (!sure) {
        at.current = Date.now();
        setSure(true);
      } else if (Date.now() - at.current >= DOUBLE_MS) run();
    },
  };
}
