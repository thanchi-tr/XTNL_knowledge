"use client";

import Link from "next/link";
import { STARTERS } from "@/lib/starters";
import { GOALS_PATH } from "@/lib/goal-view";
import { openCapture } from "@/components/capture/events";
import { Icon } from "@/components/ui/Icon";

/** The one question an empty Today asks (its lane's heading). */
export const FIRST_HABIT_QUESTION = "What do you want to do every day?";

/**
 * A first habit for an account that has none: the shared starters (lib/starters.ts), each a row that opens the capture
 * sheet with its line typed out, so it can be changed before it is saved, and "Something else" for a line of your own.
 * The tap saves nothing, and the line above the rows says so. Today draws it in place of its empty lane (with the way
 * to a goal, `goal`), Tasks › Habits in place of its empty page. The page that draws it loads first-habit.css.
 */
export function FirstHabit({ goal = false }: { goal?: boolean }) {
  return (
    <div className="fh">
      <p className="fh-lead">Pick one, then save it.</p>
      <ul className="fh-rows">
        {STARTERS.map((s) => (
          <li key={s.name}>
            <button type="button" className="fh-row" aria-haspopup="dialog" onClick={() => openCapture({ text: s.line })}>
              <span>
                <span className="fh-name">{s.name}</span>
                <span className="fh-sub">{s.sub}</span>
              </span>
              <Icon name="plus" size={18} />
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="fh-row" aria-haspopup="dialog" onClick={() => openCapture()}>
            <span className="fh-name">Something else</span>
            <Icon name="plus" size={18} />
          </button>
        </li>
      </ul>
      {goal && (
        <Link href={GOALS_PATH} className="fh-goal">
          Set a goal
          <Icon name="chev" size={16} />
        </Link>
      )}
    </div>
  );
}
