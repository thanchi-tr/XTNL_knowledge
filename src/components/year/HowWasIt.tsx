"use client";

/** How a step went: the month's one measure and one of three words (what a body, a hand or a voice does: also that it hurt). What comes next is written from it. */
import { useId, useState } from "react";
import type { Ask } from "@/lib/year-goal-page";

export type Told = { said?: string; recorded?: string };
const WORDS = [["EASY", "Too easy"], ["RIGHT", "About right"], ["HARD", "Too hard"]] as const;

export function HowWasIt({ of, busy, onTell, recorded, onRecorded }: { of: Pick<Ask, "measure" | "hurts">; busy: boolean; onTell: (t: Told) => void; recorded: string; onRecorded: (v: string) => void }) {
  const id = useId();
  return (
    <div className="yr-how">
      <div className="gl-field">
        <label className="gl-label" htmlFor={id}>
          {of.measure || "What did you get to?"} <span>Optional</span>
        </label>
        <input id={id} className="input" maxLength={80} autoComplete="off" value={recorded} onChange={(e) => onRecorded(e.target.value)} />
      </div>
      <div className="yr-words" role="group" aria-label="How was it?">
        {WORDS.map(([said, words]) => (
          <button key={said} type="button" className="gl-opt" disabled={busy} onClick={() => onTell({ said, recorded })}>
            {words}
          </button>
        ))}
        {of.hurts && (
          <button type="button" className="gl-opt" disabled={busy} onClick={() => onTell({ said: "HURT", recorded })}>
            It hurt
          </button>
        )}
      </div>
    </div>
  );
}

/** What was recorded is kept while the words are tapped. */
export function useRecorded(): [string, (v: string) => void] {
  return useState("");
}
