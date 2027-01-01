/** The frame of one thing on the opening screen: its words, its links and its two answers. NowScreen.tsx and YearTask.tsx fill it. */
import type { ReactNode, RefObject } from "react";
import { Icon } from "@/components/ui/Icon";

export interface FrameProps {
  stage: RefObject<HTMLDivElement | null>;
  shownKey: string;
}

/** One thing: its quiet line, its words, whatever it needs, one link and its buttons. */
export function Item({ stage, note, tone, title, len, body, extra, children }: FrameProps & { note: string; tone: string; title: string; len?: "s" | "m" | "l"; body?: ReactNode; extra?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item" ref={stage} tabIndex={-1}>
          <p className="nw-note" data-tone={tone}>
            {note}
          </p>
          <h1 data-len={len ?? (title.length > 140 ? "l" : title.length > 70 ? "m" : "s")}>{title}</h1>
          {body}
        </div>
      </div>
      <div className="nw-acts">
        <div className="nw-extra">{extra}</div>
        {children}
      </div>
    </>
  );
}

export function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="nw-text" onClick={onClick}>
      {children}
    </button>
  );
}

/** `noLine`, `yesLine`: a small line under the word, what that answer leads to. */
export function Pair({ no, yes, noLine, yesLine, onNo, onYes, off, done }: { no: string; yes: string; noLine?: string | null; yesLine?: string | null; onNo: () => void; onYes: () => void; off?: boolean; /** It has been done, and stays a moment: a check for the word. */ done?: boolean }) {
  return (
    <div className="nw-pair">
      <button type="button" className="nw-act" onClick={onNo}>
        {no}
        {noLine && <span>{noLine}</span>}
      </button>
      <button type="button" className="nw-act yes" onClick={onYes} disabled={off} data-done={done ? "" : undefined} aria-label={done ? "Done. Next" : undefined}>
        {done ? <Icon name="check" size={26} /> : yes}
        {yesLine && <span>{yesLine}</span>}
      </button>
    </div>
  );
}

