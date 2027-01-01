"use client";

/**
 * The question an account with no goal for the year starts with, in one field. What is typed is the year page's own draft
 * (YearSetup.tsx), so the next page has it and asks for the rest: why, where the user is now, and the time.
 */
import { useEffect, useId, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTyped } from "@/components/goals/useTyped";
import { HARD_WAIT_MS } from "@/lib/hard-day";
import { needsPeople } from "@/lib/mind-support";
import { YEAR_HREF } from "@/lib/year-goal";
import { yearKey } from "@/components/year/year-draft";

export interface YearStartProps {
  year: number;
  /** What is typed asks for people to talk to: the day is a quiet one. */
  onHard: () => void;
  people: ReactNode;
}
const START = { words: "" };
export function YearStart({ year, onHard, people }: YearStartProps) {
  const id = useId();
  const router = useRouter();
  const typed = useTyped(yearKey({ slot: 0, year }), START);
  const words = typed.v.words ?? "";
  const heavy = needsPeople(words);
  useEffect(() => {
    if (!heavy) return;
    const t = window.setTimeout(onHard, HARD_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [heavy, onHard]);
  return (
    <form className="nw-ask" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); if (!heavy) router.push(YEAR_HREF); }}>
      <h1>
        <label htmlFor={`${id}-g`}>What should be true by the end of {year}?</label>
      </h1>
      <input id={`${id}-g`} className="nw-goal" type="text" maxLength={300} autoComplete="off" enterKeyHint="go" placeholder="I run 21 km without stopping" value={words} onChange={(e) => typed.set("words", e.target.value)} />
      {heavy ? (
        <>
          {people}
          <p className="nw-note">Nothing is saved or sent. Your words stay here.</p>
        </>
      ) : (
        <>
          <p className="nw-note">It is broken down to your quarters, months and days, and comes to you each morning with its why.</p>
          <button type="submit" className="nw-act yes">
            Plan my year
          </button>
        </>
      )}
    </form>
  );
}
