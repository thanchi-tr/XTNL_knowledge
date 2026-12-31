"use client";

/** What is typed came back from an earlier visit and is not saved: it says so, with the way to throw it away. */
import { Button } from "@/components/ui/Button";

export function KeptLine({ onClear }: { onClear: () => void }) {
  return (
    <div className="wt-kept">
      <span className="t-meta">Kept from before</span>
      <Button variant="quiet" onClick={onClear}>
        Clear
      </Button>
    </div>
  );
}
