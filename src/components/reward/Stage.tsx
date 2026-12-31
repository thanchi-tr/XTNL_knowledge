/**
 * The frame a chest and a choice share: its words, what it is about, and its buttons at the bottom. It fills the opening
 * screen as any other thing on it does, and is as high as what is in it inside a sheet.
 */
import type { ReactNode, RefObject } from "react";

export interface StageProps {
  /** Takes the focus when what was tapped has gone. */
  stage?: RefObject<HTMLDivElement | null>;
  /** "h2" inside a sheet, which has a title of its own. */
  heading?: "h1" | "h2";
}

export function Stage({ stage, heading: H = "h1", note, tone, title, children, acts, className }: StageProps & { note: string | null; tone?: string; title: string; children: ReactNode; acts: ReactNode; className?: string }) {
  return (
    <div className={["rw-stage", className].filter(Boolean).join(" ")}>
      <div className="rw-scroll">
        <div className="rw-item" ref={stage} tabIndex={-1}>
          {note !== null && (
            <p className="rw-note" data-tone={tone}>
              {note}
            </p>
          )}
          <H className="rw-t">{title}</H>
          {children}
        </div>
      </div>
      <div className="rw-acts">{acts}</div>
    </div>
  );
}
