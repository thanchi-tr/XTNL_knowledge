"use client";

import type { TaskStyle } from "@/lib/task-style";
import { TaskIcon } from "@/components/task-style/TaskIcon";
import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import type { BoardRow } from "@/lib/today-board";
import { Icon, Sigil } from "@/components/ui/Icon";
import { PricePill } from "@/components/ui/PricePill";
import { Tick, type TickState } from "@/components/ui/Tick";
import { cx } from "@/components/ui/cx";
import { TRACK_LABEL, TRACK_SIGIL, fmtMinutes } from "./format";
import { hhmmOf, pendingMetaOf, rowAccentOf, runKeptOf, tickNameOf, type RowMotion } from "./board-ui";
import { paidFigure, paidXp } from "@/components/reward/reward-words";
import { NamedTitle } from "./NamedTitle";
import type { RestKind } from "@/lib/duty-economy";
import { stepsLine } from "@/lib/subtasks";
import { PROOF_ROW_NOTE, pagesLabelOf, pagesRowNoteOf } from "@/lib/proof";
import { StepsList } from "./StepsList";
import { TimerChip } from "./TimerChip";

interface Props {
  row: BoardRow;
  drawerOpen: boolean;
  undoable: boolean;
  /** A write for this row is in flight: the tick waits for it rather than queueing a second. */
  busy: boolean;
  /** The receipt sheet for this row is open. */
  receiptOpen: boolean;
  /** The receipt sheet's id, for the price pill's aria-controls. */
  receiptId: string;
  /** A rename on its way to the server: shown in place of the title until the answer lands. */
  pendingTitle?: string | null;
  /** Completes at the estimate; `from` is the button tapped, where its check starts. */
  onTick: (from: Element | null) => void;
  onUndo: () => void;
  onToggleDrawer: () => void;
  onToggleReceipt: () => void;
  /** The minimum version, one tap from a Must row. */
  onMinimum?: (from: Element | null) => void;
  /** Just captured (the board found it after a capture or a '#t-<id>' link): outlined for a moment, and said. */
  justAdded?: boolean;
  /** M2: today's declaration (rest, sick, vacation), so a held row says so and an 'Even on rest days' must keeps 'must'. */
  restToday?: RestKind | null;
  /** The live fix (contracts §22.11): the Gemini-named Domain names a plan-born title holds; each shows with `namedMark` (the page's pv.named). */
  named?: readonly string[];
  namedMark?: ReactNode;
  /** The drawer, when open. */
  children?: ReactNode;
  /** The task's chosen icon and colour (BoardData.styles): drawn before the title when one is set. */
  taskStyle?: TaskStyle | null;
  /** Ticks one of the row's steps (row.steps); without it the steps are not drawn. */
  onStep?: (stepId: string, done: boolean, from: Element | null) => void;
  /** Steps on their way to the server, by id: each box shows what it was just set to. */
  stepWrites?: Readonly<Record<string, boolean>> | null;
  /** The row's tick sent every step: it waits for the answer, as it does for its own write. */
  tickBusy?: boolean;
  /**
   * A work tab's row (work-boards.ts): work pays no XP, so no pay pill, and no track or run (game words). Absent:
   * the personal Board's row.
   */
  work?: boolean;
  /**
   * The row on its way (board-ui TICK_MOTION, today.css): "hold" just ticked in its lane (the ring fills in its code,
   * one ripple, the strike sweeps), "out" folding out of the lane, "arrive" landing in Done today, "enter" back in its
   * lane after an Undo. Absent: at rest.
   */
  motion?: RowMotion | null;
  /** "pile": a compact row in Done today (its steps stay folded; the drawer still opens from the title). */
  variant?: "pile";
  /**
   * Proof of work (blueprint P23): a proof row's timer chip (start, stop; a stopped one's Resume and Discard), drawn while
   * row.proof is set (proof in force, a proof task) and the row is open, never on a Record yesterday row (a timer only
   * times today). Absent: no chip, and the row is exactly as before.
   */
  timer?: { busy?: boolean; onStart: () => void; onStop: () => void; onDiscard?: () => void } | null;
}

/** The tick's tactile press: on pointerdown (not only :active, which a touch browser may skip), cleared on release. */
function pressOn(e: PointerEvent<HTMLButtonElement>) {
  if (!e.currentTarget.disabled) e.currentTarget.dataset.press = "1";
}
function pressOff(e: PointerEvent<HTMLButtonElement>) {
  delete e.currentTarget.dataset.press;
}

/**
 * One line on the board (redesign "Sigil & Slate"): a 64 px grid of
 * [tick][title + one meta line][what it paid]. Everything else lives in the
 * drawer, which the title opens.
 *
 * The Tick is a checkbox: a circle for todos and habits, a diamond for
 * musts, half-filled for "Minimum kept". A must and a habit also wear their
 * colour code (data-accent: a leading rail and the open ring, --must or
 * --habit); a done tick rests kept whatever the row. An open row says no price
 * (what a tick would pay is in its drawer); just ticked, it says "+18 XP" on
 * its meta line, so nothing moves, and in Done today the pill on the right
 * says the same figure and opens the receipt, which has the exact one. Unchecking a done row inside its ten-minute window is the undo,
 * which nets to zero.
 *
 * The tick's flourish (board-ui TICK_MOTION; ui-motion D10 as revised): the
 * ring presses on pointerdown, and a row just ticked in its lane
 * (motion "hold") fills its ring in its code, rings one ripple and sweeps a
 * strike across its title before it folds out ("out") into Done today, where
 * it rests struck through. CSS only (transform and opacity, plus the fold's
 * one row track); Still shows the finished row in Done today at once.
 */
export function TaskRow(props: Props) {
  const { row, drawerOpen, undoable, busy } = props;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const t = row.template;
  const done = row.state === "done";
  const paid = done && row.paid && !row.paid.undone ? row.paid : null;
  /** Still in its lane, with the tick on it. */
  const moving = props.motion === "hold" || props.motion === "out";
  const study = !!row.auto;
  const title = props.pendingTitle ?? t.title;
  // The colour code (a must's warm rail and ring, a habit's cool one) and the tick's shape are one answer. The work
  // skin has neither: a plain row and a round tick for every task (no lane colour, no diamond).
  const accent = props.work ? null : rowAccentOf(row);
  const must = accent === "must";
  const tickState: TickState = done ? (row.minimum ? "minimum" : "done") : "open";
  const minimum = props.onMinimum && row.state === "open" && t.mvv ? props.onMinimum : null;
  const drawerId = `drawer-${row.key.replace(/[^A-Za-z0-9_-]/g, "-")}`;
  const pile = props.variant === "pile";
  // The Undo's own line waits for Done today: added while the row still shows its result, it would move the lane. (The tick takes it back meanwhile.)
  const undoHere = done && undoable && !moving;
  // Proof of work (P23): an open proof row's timer, on the row itself (one tap to start, one to stop); never on a
  // Record yesterday row, whose "Start timer" could only time today.
  const timer = props.timer && row.proof && row.state === "open" && !pile && row.lane !== "yesterday" ? props.timer : null;

  // Back in its lane after an Undo: the row unfolds from nothing (its one row track 0fr → 1fr, today.css), the
  // reverse of its way out. Set before the first paint, so it never shows at full height first.
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || props.motion !== "enter") return;
    // The from-state is set with no transition (whatever was computed before), then released into the unfold.
    el.style.transition = "none";
    el.style.gridTemplateRows = "0fr";
    el.style.opacity = "0";
    void el.offsetHeight;
    el.style.transition = "";
    el.style.gridTemplateRows = "";
    el.style.opacity = "";
  }, [props.motion]);

  return (
    <div
      ref={rootRef}
      className="t-row"
      data-state={row.state}
      data-lane={row.lane}
      data-accent={accent ?? undefined}
      data-template-id={t.id}
      data-row-key={row.key}
      data-motion={props.motion ?? undefined}
      data-variant={props.variant}
      data-side={row.side ? "1" : undefined}
      data-just-added={props.justAdded ? "1" : undefined}
    >
      <div className="t-row-in">
        <div className={cx("row", done && "done")}>
          <Tick
            shape={must ? "diamond" : "circle"}
            state={tickState}
            label={tickNameOf(row)}
            disabled={busy || !!props.tickBusy || row.state === "locked" || (done && !undoable)}
            aria-busy={props.tickBusy || undefined}
            onClick={done ? props.onUndo : (e: MouseEvent<HTMLButtonElement>) => props.onTick(e.currentTarget)}
            onPointerDown={pressOn}
            onPointerUp={pressOff}
            onPointerCancel={pressOff}
            onPointerLeave={pressOff}
            data-skipped={row.state === "skipped" ? "1" : undefined}
          />

          <div className="r-main">
            <button type="button" className="r-open" aria-expanded={drawerOpen} aria-controls={drawerOpen ? drawerId : undefined} onClick={props.onToggleDrawer}>
              <span className="r-title today-row-title" data-pending={props.pendingTitle ? "1" : undefined}>
                {props.taskStyle && (props.taskStyle.icon || props.taskStyle.color) && <TaskIcon style={props.taskStyle} size={16} className="tsk-row-ico" />}
                <span className="r-name">{props.pendingTitle ? title : <NamedTitle title={title} named={props.named} mark={props.namedMark} />}</span>
                {props.pendingTitle && <span className="r-saving"> · saving…</span>}
                {props.justAdded && <span className="sr-only">, just added</span>}
              </span>
              <span className="r-meta">
                {done ? <DoneMeta row={row} study={study} work={props.work} pay={moving && !props.work && paid ? paidXp(paid.xp) : null} /> : <OpenMeta row={row} restToday={props.restToday ?? null} work={props.work} />}
              </span>
            </button>
            {(minimum || undoHere || timer) && (
              <div className="r-acts">
                {timer && <TimerChip title={t.title} timer={row.proof?.timer ?? null} busy={busy || !!timer.busy} onStart={timer.onStart} onStop={timer.onStop} onDiscard={timer.onDiscard} />}
                {minimum && (
                  <button type="button" className="r-act" onClick={(e) => minimum(e.currentTarget)} disabled={busy}>
                    Minimum: {t.mvv}
                  </button>
                )}
                {undoHere && (
                  <button type="button" className="r-act" onClick={props.onUndo} disabled={busy} aria-label={`Undo ${t.title}`}>
                    <Icon name="undo" size={16} />
                    Undo
                  </button>
                )}
              </div>
            )}
          </div>

          {!props.work && paid && !moving && (
            <PricePill
              value={paidFigure(paid.xp)}
              dp={Number.isInteger(paidFigure(paid.xp)) ? 0 : 1}
              paid
              kind="xp"
              subject={t.title}
              expanded={props.receiptOpen}
              controls={props.receiptId}
              onClick={props.onToggleReceipt}
              aria-haspopup="dialog"
            />
          )}
        </div>
        {!pile && row.steps && props.onStep && row.state !== "locked" && (
          <StepsList steps={row.steps} compulsory={t.compulsory} paidXp={!props.work && row.paid && !row.paid.undone ? row.paid.xp : null} busy={busy} writing={props.stepWrites} onStep={props.onStep} />
        )}
        {drawerOpen && (
          <div id={drawerId} className="r-drawer">
            {props.children}
          </div>
        )}
      </div>
    </div>
  );
}

const HELD_WORD: Record<RestKind, string> = { REST: "rest day", SICK: "sick day", VACATION: "vacation" };

/**
 * The one meta line of an open row, in plain words: how long it takes and, for a habit, its run ("20 min · 3 days
 * kept"), then its goal and what is special about it, and its due words with their clock. The track is its sigil (said
 * to a screen reader); a habit's rung is in the drawer. A work row has no track and no run.
 */
function OpenMeta({ row, restToday, work }: { row: BoardRow; restToday: RestKind | null; work?: boolean }) {
  const t = row.template;
  const bits: string[] = [];
  if (!row.auto) bits.push(fmtMinutes(row.estMinutes));
  // M2: 'repaired' after a restoring make-up, 'held' after the minimum or an excused day. No run on a work tab.
  const run = work ? null : runKeptOf(row);
  if (run) bits.push(run);
  if (row.progress) bits.push(row.progress.label);
  if (row.steps) bits.push(stepsLine(row.steps.done.length, row.steps.items.length));
  if (row.ruleLabel && row.strength == null) bits.push(row.ruleLabel);
  if (row.parentTitle) bits.push(`goal: ${row.parentTitle}`);
  // M2: a weakening still pending keeps the row, and says until when ('must · ends Thu 8 Oct').
  if (row.pendingNext) bits.push(pendingMetaOf(row.pendingNext));
  else if (t.compulsory && row.lane !== "must") bits.push("must");
  if (row.heldToday && restToday) bits.push(`${HELD_WORD[restToday]} · ${t.compulsory ? "nothing owed" : "it counts as kept"}`);
  else if (restToday && t.compulsory && t.compulsoryOnRest && row.lane === "must") bits.push("must · even on rest days");
  if (t.intrinsic && !work) bits.push("#play");
  // Proof of work (P23): a proof row says its tick takes its minutes.
  if (row.proof && !work) bits.push(PROOF_ROW_NOTE);
  // Pages proof (P24): a reading task says its tick takes its pages ('log 30 pages').
  if (row.pages && !work) bits.push(pagesRowNoteOf(row.pages.target));
  if (t.sizing && !work) bits.push("sizing…");
  // Back from a defer today (task-decisions.ts): "Deferred until Tue 09:00 · 2×".
  if (row.deferNote) bits.push(row.deferNote);
  if (row.state === "skipped") bits.push("skipped today");
  return (
    <>
      <span className="r-bit">
        {!work && <Sigil track={TRACK_SIGIL[t.track]} />}
        {!work && <span className="sr-only">{TRACK_LABEL[t.track]}, </span>}
        {bits.join(" · ")}
      </span>
      {/* A side quest (P31) says so in ink with its own glyph ('Side quest · expires Fri'), never in a lane colour. */}
      {row.dueLabel && (
        <span className="r-bit due" data-side={row.side ? "1" : undefined}>
          <Icon name={row.side ? "side" : "clock"} size={14} />
          {row.dueLabel}
        </span>
      )}
    </>
  );
}

/** "Done 08:05 · 4 days kept": when, and the run with this tick in it (what it paid is the pill's; `pay` until that is there). A work row: "Done 08:05". */
function DoneMeta({ row, study, work, pay }: { row: BoardRow; study: boolean; work?: boolean; pay?: string | null }) {
  const at = row.paid ? Date.parse(row.paid.occurredAt) : Number.NaN;
  const time = Number.isFinite(at) ? ` ${hhmmOf(at)}` : "";
  // The run a done row carries has today in it (today-board streak.ifDone). A minimum holds a run and adds nothing to
  // it, and a day recorded late is not today's, so neither says one.
  const run = work || row.minimum || row.lane === "yesterday" ? null : runKeptOf(row);
  // Pages proof (P24): the pages a reading task's tick recorded, from its receipt (none before the launch).
  const pages = row.paid?.receipt?.proof?.pages ?? null;
  return (
    <>
      <span className="r-bit kept-at">
        {row.minimum ? "Minimum done" : "Done"}
        {time}
        {run && ` · ${run}`}
      </span>
      {pay && <span className="r-bit r-paid">{pay}</span>}
      {study && <span className="r-bit">paid by reviews</span>}
      {pages != null && !work && <span className="r-bit">{pagesLabelOf(pages)}</span>}
      {row.timesDone > 1 && <span className="r-bit">×{row.timesDone} today</span>}
    </>
  );
}
