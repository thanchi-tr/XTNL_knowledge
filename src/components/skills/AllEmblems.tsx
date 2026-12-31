"use client";

/**
 * "All 749 emblems": the paths, the ladder and the rest, folded until asked for. It is open on arrival when the address
 * names a path, the graph or an emblem. A link inside it carries #all, so changing the path keeps you at the fold and not
 * at the top of the page.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";

/** The fold's own anchor. */
export const ALL_EMBLEMS_ID = "all";

export function AllEmblems({ count, open, children }: { count: number; open: boolean; children: ReactNode }) {
  const id = useId();
  const box = useRef<HTMLElement | null>(null);
  const [on, setOn] = useState(open);
  // The same page can be asked for its graph or an emblem later: that opens it, and nothing but a tap closes it.
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    if (open) setOn(true);
  }
  useLayoutEffect(() => {
    if (window.location.hash === `#${ALL_EMBLEMS_ID}`) box.current?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <section ref={box} id={ALL_EMBLEMS_ID} className="em-all" aria-label="All emblems">
      <button type="button" className="em-fold" aria-expanded={on} aria-controls={on ? id : undefined} onClick={() => setOn((v) => !v)}>
        <span>All {count.toLocaleString("en-GB")} emblems</span>
        <Icon name="chev" size={18} />
      </button>
      {on && (
        <div id={id} className="em-in">
          {children}
        </div>
      )}
    </section>
  );
}
