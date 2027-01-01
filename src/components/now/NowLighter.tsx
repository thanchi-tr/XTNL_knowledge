"use client";

/**
 * Two screens that make a list shorter, each one question with its answer set already, so one tap is enough: a lighter day, and
 * what was left over after days away. Their rules and words are now-lighter.ts; what they change is sent once and has
 * one Undo (NowScreen.tsx).
 */
import type { RefObject } from "react";
import { DROPPED_DAYS } from "@/lib/lighter";
import type { DayKey } from "@/lib/life-day";
import { dateOf } from "@/lib/now-box";
import { keepNote, leftLead, leftPlanOf, leftTitle, lighterTitle, type LeftChoice, type LeftPicks, type LeftPlan, type LeftThing, type Lighter } from "./now-lighter";
import { listName, tomorrowLine } from "./now-model";

type Stage = RefObject<HTMLDivElement | null>;

/** What stays, what becomes of the rest, and yes or no. */
export function LighterDay({ stage, plan, today, onKeep, onLighter }: { stage: Stage; plan: Lighter; today: DayKey; onKeep: () => void; onLighter: () => void }) {
  const { keep, rest, small } = plan;
  const words = tomorrowLine(rest, today);
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item" ref={stage} tabIndex={-1}>
          <p className="nw-note">A lighter day</p>
          <h1 data-len="m">{lighterTitle(keep.length)}</h1>
          {keep.length > 0 && (
            <ul className="nw-keeps">
              {keep.map((i) => (
                <li key={i.id}>
                  <b>{listName(i)}</b>
                  <span>{keepNote(i, today, small)}</span>
                </li>
              ))}
            </ul>
          )}
          {words && (
            <p className="nw-note" id="nw-lighter">
              {words}
            </p>
          )}
        </div>
      </div>
      <div className="nw-acts">
        <div className="nw-pair">
          <button type="button" className="nw-act" onClick={onKeep}>
            Keep my list
          </button>
          <button type="button" className="nw-act yes" aria-describedby={words ? "nw-lighter" : undefined} onClick={onLighter}>
            Make it lighter
          </button>
        </div>
      </div>
    </>
  );
}

const CHOICE: Readonly<Record<LeftChoice, string>> = { keep: "Keep", move: "Move", drop: "Drop" };
const CHOICES = Object.keys(CHOICE) as LeftChoice[];

const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** What one is set to, in words: where it will be. */
const becomes = ({ pick, to }: LeftPlan["rows"][number], today: DayKey): string => (pick === "drop" ? "Leaves your list" : to !== null ? `Moves to ${dateOf(to, today)}` : "Stays on today's list");

/** Each thing left over with its three answers. `days` null: opened by hand from "See all". */
export function LeftOver({ stage, things, picks, days, today, onPick, onLater, onSave }: { stage: Stage; things: readonly LeftThing[]; picks: LeftPicks; days: number | null; today: DayKey; onPick: (picks: LeftPicks) => void; onLater: () => void; onSave: () => void }) {
  const plan = leftPlanOf(things, picks, today);
  /** The ones that can't be are left as they are. */
  const all = (choice: LeftChoice) => onPick(Object.fromEntries(plan.rows.map(({ thing, pick }) => [thing.id, thing.can.includes(choice) ? choice : pick])));
  const offered = CHOICES.filter((c) => plan.rows.some((r) => r.thing.can.includes(c)));
  return (
    <>
      <div className="nw-scroll">
        <div className="nw-item" ref={stage} tabIndex={-1}>
          <p className="nw-note">{leftLead(days)}</p>
          <h1 data-len="m">{leftTitle(things.length)}</h1>
          <ul className="nw-left">
            {plan.rows.map((r) => {
              const { thing, pick } = r;
              return (
                <li key={thing.id}>
                  <b id={`nw-left-${thing.id}`}>{thing.title}</b>
                  <span>{[upper(thing.when), becomes(r, today)].filter(Boolean).join(". ")}</span>
                  {thing.can.length > 1 && (
                    <div role="group" aria-labelledby={`nw-left-${thing.id}`}>
                      {thing.can.map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-pressed={pick === c}
                          // Set as it stands for the others too: a tap on one must not change what another was shown to be.
                          onClick={() => onPick({ ...Object.fromEntries(plan.rows.map((x) => [x.thing.id, x.pick])), [thing.id]: c })}
                        >
                          {CHOICE[c]}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {plan.more > 0 && <p className="nw-note">{plan.more} more stay where they are.</p>}
          {plan.drops.length > 0 && <p className="nw-note">Dropped tasks can be brought back for {DROPPED_DAYS} days, from See all.</p>}
          <div className="nw-left-all">
            {offered.map((c) => (
              <button key={c} type="button" className="nw-text" onClick={() => all(c)}>
                {CHOICE[c]} all
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="nw-acts">
        <div className="nw-pair">
          <button type="button" className="nw-act" onClick={onLater}>
            Not now
          </button>
          <button type="button" className="nw-act yes" onClick={onSave}>
            Save
          </button>
        </div>
      </div>
    </>
  );
}
