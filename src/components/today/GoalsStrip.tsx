"use client";

import { YearNow } from "@/components/year/YearNow";
import type { YearBrief } from "@/lib/year-goal-page";
import { useRef, useState } from "react";
import Link from "next/link";
import type { Horizon } from "@/lib/life-types";
import type { GoalCard } from "@/lib/today-board";
import { GOALS_PATH, goalHref, type MainGoal, type MainGoalView } from "@/lib/goal-view";
import { comesWords } from "@/lib/goal-day";
import { hoursDoneWords, practisedShare, practisedWords } from "@/lib/goal-words";
import { Chip, ChipButton } from "@/components/ui/Chip";
import { CurrencyGlyph, Sigil } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { SectionHeader } from "@/components/ui/Tabs";
import { goalCardCopy } from "./board-ui";
import { TRACK_SIGIL } from "./format";
import { NamedTitle, namedOfTitle, type TodayNamedTitles } from "./NamedTitle";

interface Props {
  goals: Record<Horizon, GoalCard[]>;
  busy: boolean;
  onProgress: (goalId: string) => void;
  /**
   * Whether life counts yet (isLaunched(today), from the page). Before, a
   * goal shows its progress only: no stated MP and no Close (a close before
   * launch would write a permanent paid-nothing row).
   */
  launched?: boolean;
  /** Opens the Close sheet for a goal (launched only). */
  onClose?: (goalId: string) => void;
  /** Opens the Reschedule sheet for a goal carried past its due day. */
  onReschedule?: (goalId: string) => void;
  /** Saves a goal's new name; `saved` closes the form, so a name that did not save stays typed in it. */
  onRename?: (goalId: string, title: string, saved: () => void) => void;
  /** Archives a goal (its history kept), with the caller's Undo. */
  onArchive?: (goalId: string) => void;
  /** A goal just captured: outlined for a moment, and said (TodayBoard finds it by data-template-id). */
  justAdded?: string | null;
  /** The live fix (contracts §22.11): a milestone goal's Gemini-named Domain names, by template id, and the page's mark (pv.named). */
  namedTitles?: TodayNamedTitles | null;
  /** A work tab (work-boards.ts): goals are the game's, so the strip draws nothing there. */
  off?: boolean;
  /**
   * The main goal of Brain › Goals (goal-day-server loadMainGoal), drawn first: where it stands and when its practice
   * comes. With goals but none in the day, a line says so and links on: none is the main one yet, or none has a plan.
   * Absent or null (it could not be read): nothing is said of it.
   */
  mainGoal?: MainGoalView | null;
  /** The year's goals, in its place while one stands. */
  year?: readonly YearBrief[];
}

const HORIZON_ORDER: Horizon[] = ["SHORT", "MID", "LONG"];

/**
 * The Goals heading's id. It takes focus (tabIndex -1) when a close removes
 * the card whose Close chip opened the sheet and no other goal is left.
 */
export const GOALS_HEADING_ID = "goals-h";

/** A card's Close chip (data-goal-close), so focus can move to the next goal's after a close. */
export const GOAL_CLOSE_CHIP = "[data-goal-close]";

/** 'pays ⬡ 6 × progress from 70%': the ⬡ becomes the MP glyph, kept with its figure. */
function PaysText({ text }: { text: string }) {
  const at = text.indexOf("⬡ ");
  if (at < 0) return <>{text}</>;
  const rest = text.slice(at + 2);
  const end = rest.search(/\s|$/);
  return (
    <>
      {text.slice(0, at)}
      <span className="cur">
        <CurrencyGlyph kind="mp" />
        <span className="num">{rest.slice(0, end)}</span>
        <span className="sr-only"> MP</span>
      </span>
      {rest.slice(end)}
    </>
  );
}

/**
 * Goals, nearest horizon first, each with an honest rollup: a goal measured
 * by its steps shows the share of one-off steps done, one measured by hand
 * shows its count against the target (with its +1), and a goal with
 * neither says so rather than drawing a meter it cannot justify. Progress
 * is goals.ts goalProgress as of min(today, due day), and the percentage is
 * goalPercent (floored), so Today and the You sheet read the same number.
 * Support habits read "82% kept (28 d)": context, not progress.
 *
 * Before life counts a goal pays nothing of its own (its steps do, and the
 * line says so). From launch it states what it pays, fixed when it was set
 * ('pays ⬡ 6 × progress from 70%'), and offers Close. Past its due day and
 * short of 100% it is carried, never owed: 'Carried 0.55 · Reschedule?'.
 *
 * A roadmap milestone's goal (krMetric ROADMAP, roadmap.md F16 seam 4) is
 * measured from stored readings only: its line names the evidence of the
 * part that set g ('23% · tested by your reviews · slowest: cards at level
 * 6+ · measured 09:12', or '· from your ticks · …'), a 0-stated one says why
 * after 'pays nothing', and a quiet chip names its place ('Roadmap ·
 * milestone 2 of 3'). One that will never be measured again (its roadmap
 * archived by a reset or by hand, or its row replaced by Start again) reads
 * 'not measured · pays nothing' with its note on a line of its own: its
 * close pays 0 whatever it stated, so the card never shows '× progress'.
 * No +1 (it is measured from your records), and never an owed tone. Its name
 * and its place belong to its roadmap, so it has no Edit either: every other
 * goal opens to Rename and Archive.
 */
export function GoalsStrip({ goals, busy, onProgress, launched = false, onClose, onReschedule, onRename, onArchive, justAdded = null, namedTitles, off = false, mainGoal, year = [] }: Props) {
  if (off) return null;
  const list = HORIZON_ORDER.flatMap((h) => goals[h]);
  const main = mainGoal?.main ?? null;
  // It is not counted in "N open": those are the goals captured here.
  const lead = year.length > 0 ? <YearNow goals={year} /> : main ? <MainGoalBlock g={main} /> : mainGoal && mainGoal.ready > 0 ? <PickMainGoal /> : mainGoal?.any ? <NoGoalInDay /> : null;

  return (
    <section className="today-goals" aria-labelledby={GOALS_HEADING_ID}>
      <SectionHeader id={GOALS_HEADING_ID} tabIndex={-1} title="Goals" aside={list.length > 0 ? `${list.length} open` : undefined} />
      <div className="card">
        {lead}
        {list.length === 0 && lead ? null : list.length === 0 ? (
          mainGoal ? (
            <GoalLine say="No goal yet. Set one and its practice comes up each day." link="Set a goal" />
          ) : (
            <GoalLine say="Your main goal's practice comes up here each day." link="Open your goals" />
          )
        ) : (
          list.map((g) => {
            const copy = goalCardCopy(g, launched);
            const fresh = justAdded === g.template.id;
            const title = g.template.title;
            const rm = g.roadmap ?? null;
            // 'measured 09:12' follows the evidence words, only beside a figure (never on 'not measured').
            const measured = rm?.measured && copy.percent != null ? ` · ${rm.measured}` : "";
            // Never measured again: its close pays 0, so the stated rule is not offered.
            const pays = copy.pays && rm?.unmeasured ? "pays nothing" : copy.pays;
            return (
              <div key={g.template.id} className="goal" data-template-id={g.template.id} data-just-added={fresh ? "1" : undefined}>
                <div className="gh">
                  <b>
                    <NamedTitle title={title} named={namedOfTitle(namedTitles, g.template.id)} mark={namedTitles?.mark} />
                    {fresh && <span className="sr-only">, just added</span>}
                  </b>
                  <span className="goal-meta">
                    <Sigil track={TRACK_SIGIL[g.template.track]} size={14} className="ink-2" />
                    <span className="sr-only">{copy.track}, </span>
                    {copy.horizon}
                    {g.dueLabel ? ` · ${g.dueLabel}` : ""}
                  </span>
                </div>
                {g.progress != null && <Meter value={g.progress} label={`${title}: ${g.label}`} valueText={copy.percent ?? g.label} />}
                <div className="gf">
                  <span className="num">{copy.percent ?? g.label}</span>
                  {copy.percent != null && (
                    <span>
                      · {g.label}
                      {measured}
                    </span>
                  )}
                  {pays ? (
                    <span>
                      · <PaysText text={pays} />
                      {rm?.zeroReason ? ` · ${rm.zeroReason}` : ""}
                    </span>
                  ) : (
                    <span>· pays through its steps</span>
                  )}
                  {g.metric === "MANUAL" && (
                    <ChipButton className="goal-plus" disabled={busy} onClick={() => onProgress(g.template.id)} aria-label={`Add one to ${title}`}>
                      +1
                    </ChipButton>
                  )}
                </div>
                {g.support && <p className="t-meta">{g.support}</p>}
                {rm?.note && <p className="t-meta goal-note">{rm.note}</p>}
                {rm?.chip && (
                  <div className="goal-acts goal-chips">
                    <Chip>{rm.chip}</Chip>
                  </div>
                )}
                {(copy.carried || (copy.canClose && onClose)) && (
                  <div className="goal-acts">
                    {copy.carried && <span className="goal-carried">{copy.carried}</span>}
                    {copy.carried && onReschedule && (
                      <ChipButton disabled={busy} onClick={() => onReschedule(g.template.id)} aria-haspopup="dialog" aria-label={`Reschedule ${title}`}>
                        Reschedule
                      </ChipButton>
                    )}
                    {copy.canClose && onClose && (
                      <ChipButton
                        disabled={busy}
                        onClick={() => onClose(g.template.id)}
                        aria-haspopup="dialog"
                        aria-label={`Close ${title}`}
                        data-goal-close=""
                      >
                        Close
                      </ChipButton>
                    )}
                  </div>
                )}
                {onRename && onArchive && g.metric !== "ROADMAP" && <GoalEdit goalId={g.template.id} title={title} busy={busy} onRename={onRename} onArchive={onArchive} />}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

/** The main goal, the whole block one link to its page. */
function MainGoalBlock({ g }: { g: MainGoal }) {
  const share = practisedShare(g);
  const said = practisedWords(g);
  const line = g.finished
    ? "You reached it. Choose the next one on its page."
    : g.milestone
      ? `${said ? `${said}. ` : `${hoursDoneWords(g)} `}${g.practice ? `The practice ${comesWords(g.practice, g.today)}.` : "The practice is not in your day."}`
      : null;
  return (
    <Link href={goalHref(g.id)} prefetch={false} className="goal" style={{ display: "block", color: "inherit", textDecoration: "none" }}>
      <span className="gh">
        <b>{g.goal}</b>
      </span>
      <span className="t-meta" style={{ display: "block", marginTop: 4, overflowWrap: "anywhere" }}>
        Main goal. {g.standing}
      </span>
      {!g.finished && share !== null && <Meter value={share} thin label="Practised" valueText={said ?? "Hours done"} />}
      {line && (
        <span className="t-meta" style={{ display: "block" }}>
          {line}
        </span>
      )}
    </Link>
  );
}

const PickMainGoal = () => <GoalLine say="No main goal yet. Pick one and its practice comes up each day." link="Choose a main goal" />;
/** There is a goal, but none that could be the main one: it has no plan yet, or it was reached or put away. */
const NoGoalInDay = () => <GoalLine say="No goal is in your day yet. Give one a plan and its practice comes up each day." link="Open your goals" />;

function GoalLine({ say, link }: { say: string; link: string }) {
  return (
    <p className="goal goal-empty t-meta">
      {say}{" "}
      <Link href={GOALS_PATH} className="link">
        {link}
      </Link>
    </p>
  );
}

/** A goal's Edit: Rename and Archive, folded away so the card stays a goal and not a form. */
function GoalEdit({ goalId, title, busy, onRename, onArchive }: { goalId: string; title: string; busy: boolean; onRename: NonNullable<Props["onRename"]>; onArchive: NonNullable<Props["onArchive"]> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  const clean = draft?.trim() ?? "";
  const close = () => {
    setDraft(null);
    toggle.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="goal-acts">
        <button ref={toggle} type="button" className="chip btn-chip" aria-expanded={draft !== null} aria-label={`Edit ${title}`} onClick={() => (draft === null ? setDraft(title) : close())}>
          Edit
        </button>
      </div>
      {draft !== null && (
        <form
          className="goal-acts"
          onSubmit={(e) => {
            e.preventDefault();
            if (!clean || busy) return;
            if (clean === title) return close();
            onRename(goalId, clean, close);
          }}
        >
          <input
            className="today-input"
            value={draft}
            maxLength={200}
            aria-label={`New name for ${title}`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              close();
            }}
            autoFocus
          />
          <button type="submit" className="chip btn-chip" disabled={busy || !clean}>
            {busy ? "Saving…" : "Rename"}
          </button>
          <button type="button" className="chip btn-chip" disabled={busy} onClick={() => onArchive(goalId)} title="Archive it. Undo stays on screen for 10 seconds.">
            Archive
          </button>
        </form>
      )}
    </>
  );
}
