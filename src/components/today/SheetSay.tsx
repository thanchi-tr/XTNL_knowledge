import type { ReactNode } from "react";

interface Props {
  /** Why the last write failed. It goes when the next one starts. */
  error?: string | null;
  /** What the last write did, when that needs words. An error is said first. */
  notice?: string | null;
  /** The Undo line for something moved or dropped here, while it lasts. */
  undo?: ReactNode;
}

/** Whether SheetSay has anything to draw (a sheet with nothing to say has no footer). */
export const hasSay = (p: Props): boolean => !!p.error || !!p.notice || !!p.undo;

/**
 * What a sheet over the board says about a tap made in it: the board's own
 * card and the ToastDock both sit under the scrim. It goes in the sheet's
 * sticky footer, so a long list never scrolls it out of view.
 */
export function SheetSay({ error, notice, undo }: Props) {
  return (
    <>
      {error ? (
        <p role="alert" className="t-error sheet-say">
          {error}
        </p>
      ) : notice ? (
        <p role="status" className="t-meta sheet-say">
          {notice}
        </p>
      ) : null}
      {undo}
    </>
  );
}
