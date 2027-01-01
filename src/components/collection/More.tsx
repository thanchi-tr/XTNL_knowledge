"use client";

/** A list's first few, and one button for the rest: a collection grows for years, and the page stays short. */
import { useState, type ReactNode } from "react";

const FEW = 3;
export function More<T>({ all, of, children }: { all: readonly T[]; /** "quotes": what the button names. */ of: string; children: (some: readonly T[]) => ReactNode }) {
  const [open, setOpen] = useState(false);
  // One more is shown rather than named by a button.
  const few = all.length > FEW + 1;
  return (
    <>
      {children(few && !open ? all.slice(0, FEW) : all)}
      {few && (
        <button type="button" className="co-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Show fewer" : `All ${all.length} ${of}`}
        </button>
      )}
    </>
  );
}
