"use client";

/** How a step went: the month's one measure and one of three words (what a body, a hand or a voice does: also that it hurt). What comes next is written from it. */
import { useId, useState } from "react";
import type { Ask } from "@/lib/year-goal-page";

export type Told = { said?: string; recorded?: string; /** Not all of it: the time ran out. */ open?: boolean };
const WORDS = [["EASY", "Too easy"], ["RIGHT", "About right"], ["HARD", "Too hard"]] as const;

export function HowWasIt({ of, busy, onTell, recorded, onRecorded, open, onOpen }: { of: Pick<Ask, "measure" | "hurts" | "fills">; busy: boolean; onTell: (t: Told) => void; recorded: string; onRecorded: (v: string) => void; /** Not all of it was done. */ open: boolean; onOpen: (v: boolean) => void }) {
  const id = useId();
  const left = open ? { open } : {};
  return (
    <div className="yr-how">
      <div className="gl-field">
        <label className="gl-label" htmlFor={id}>
          {of.measure || "What did you get to?"} <span>Optional</span>
        </label>
        <input id={id} className="input" maxLength={80} autoComplete="off" value={recorded} onChange={(e) => onRecorded(e.target.value)} />
      </div>
      {of.fills && (
        <button type="button" className="gl-opt yr-left" aria-pressed={open} disabled={busy} onClick={() => onOpen(!open)}>
          Ran out of time
        </button>
      )}
      <div className="yr-words" role="group" aria-label="How was it?">
        {WORDS.map(([said, words]) => (
          <button key={said} type="button" className="gl-opt" disabled={busy} onClick={() => onTell({ said, recorded, ...left })}>
            {words}
          </button>
        ))}
        {of.hurts && (
          <button type="button" className="gl-opt" disabled={busy} onClick={() => onTell({ said: "HURT", recorded, ...left })}>
            It hurt
          </button>
        )}
      </div>
    </div>
  );
}

/** What was recorded is kept while the words are tapped. */
export function useRecorded(was = ""): [string, (v: string) => void] {
  return useState(was);
}
