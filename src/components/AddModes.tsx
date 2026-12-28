"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Segmented } from "@/components/ui/Tabs";
import { readAddSnapshot, unfinishedCards } from "@/lib/idea-handoff";
import { readSplitDraft, unfinishedSplits } from "@/lib/idea-split-draft";
import "@/components/AddIdeaForm.css";

type Mode = "split" | "hand";
const MODES: { value: Mode; label: string }[] = [
  { value: "split", label: "Split an idea" },
  { value: "hand", label: "Write one card" },
];

/**
 * /add's two ways to record: type the idea and get cards, or write one card by hand. Each keeps its own unfinished words
 * on this device, and the split stays mounted while the other is on screen, so changing over loses nothing, even during
 * a save. A note whose card was begun by hand opens where it was left; anything else unfinished is said in one line.
 */
export function AddModes({ split, hand, draftId, keptId }: { split: ReactNode; hand: ReactNode; draftId?: string; /** The note in the address, filed already or not. */ keptId?: string }) {
  const [mode, setMode] = useState<Mode>("split");
  const [waiting, setWaiting] = useState(0);
  const [splits, setSplits] = useState<string[]>([]);
  /** The note the opening mode was last chosen for. */
  const chosenFor = useRef<string | null>(null);
  // Storage is only there after mount. With a note open, neither form takes the capture sheet's line, so changing over here loses nothing.
  useEffect(() => {
    const cards = [...unfinishedCards(""), readAddSnapshot()].filter((c, i, all) => c && all.findIndex((x) => x?.card === c.card) === i);
    const begun = draftId ? cards.some((c) => c?.draftId === draftId) && !readSplitDraft(draftId) : false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWaiting(cards.length);
    setSplits(unfinishedSplits(keptId));
    if (begun && chosenFor.current !== draftId) {
      chosenFor.current = draftId ?? null;
      setMode("hand");
    }
  }, [draftId, keptId, mode]);

  return (
    <>
      <div className="cf add-modes">
        <Segmented value={mode} options={MODES} onChange={setMode} label="How to add it" />
        {mode === "split" && waiting > 0 && (
          <p className="t-meta">
            {waiting === 1 ? "A card you were writing is unfinished. " : `${waiting} cards you were writing are unfinished. `}
            <button type="button" className="link sp-link" onClick={() => setMode("hand")}>
              Open
            </button>
          </p>
        )}
        {mode === "split" && splits.length > 0 && (
          <p className="t-meta">
            {splits.length === 1 ? "Text added to a note is unsaved. " : `Text added to ${splits.length} notes is unsaved. `}
            <Link className="link sp-link" href={`/add?draft=${encodeURIComponent(splits[0])}`}>
              Open
            </Link>
          </p>
        )}
      </div>
      <div hidden={mode === "hand"}>{split}</div>
      {mode === "hand" && hand}
    </>
  );
}
