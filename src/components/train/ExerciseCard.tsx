"use client";

/**
 * Body › Exercise: log a session in seconds, then this week and the list. Every kind but a lift goes through the one
 * form (SessionForm); a walk alone pays XP, and any other kind counts as a day done.
 *
 *   kinds    the last used and the most used, four in all, then "More kinds" (44 px chips). LIFT is "Gym": the set logger
 *            (LiftLogger) once the lift tables are there (lift.ready; before them it says the logger is next, and a
 *            failed read says so). An open lift opens the card on it; the logger stays mounted (hidden) while another
 *            kind is picked, so its rest timer, rows and Keep answers survive the switch
 *   fields   held here for every kind and kept on this device until they are saved (useKeptDraft): another kind keeps the
 *            minutes, the distance and the day. "Kept from before" says they came back, with Clear
 *   saved    what the server returned, under Log, then what it did for the day, read from the day itself once the page has
 *            it ("Body is done today.", "That makes today Day 12."): never a promise
 *   week     what was done this week in a line, and the active minutes (ExerciseWeek.tsx)
 *   history  the last 90 days, newest first, each kind with its name and figures (and "from Health Connect" on a
 *            record it brought in, D21: a lift from there is its minutes alone); Delete asks twice (a walk's takes
 *            its pay back the day it was logged; a habit a session counted as stays ticked: its Sure? step and its
 *            delete line say so, from view.counted), a Sure? left alone goes back to Delete, and what a delete did is
 *            said at its row; a finished lift's row has "Fix sets" (LiftFix)
 *   failed   a read that failed says so, never "nothing logged yet", with Try again (LoadFailed); a card that had
 *            loaded keeps what it showed, the lift logger and its rows included, and says it may be out of date
 *   lost     a dropped connection is said under the form with everything still typed. Each save has a key (a walk's
 *            once view.kindsReady), so trying again answers what the first try saved, once
 *
 * On a live day the card marks the walk's paid XP (T0) and the server's own Seals (a personal best); nothing is priced
 * here. Every other kind and a finished lift are marked and presented here too; their forms and the lift logger never do it.
 *
 * `actions` are the server actions (page) or fakes (fixtures); `initial` opens a fixture on a kind, a draft, a saved
 * line, More open or a row's Sure? step (and `initial.lift` the logger on a state). `lift` and `liftActions` are the
 * lift view and its actions (actions/training.ts), or fakes. `mark` is today's day number, from the page.
 */
import { Fragment, useEffect, useId, useMemo, useState, useTransition } from "react";
import { addDays, todayKey, type DayKey } from "@/lib/life-day";
import { announce, enqueue, mark } from "@/lib/celebrate";
import { reach } from "@/lib/reach";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { playLevel, playSmall } from "@/components/reward/moments";
import { useKeptDraft } from "@/components/home/useKeptDraft";
import {
  EXERCISE_KINDS,
  EXERCISE_LABEL,
  IMPORTED_FROM,
  KIND_SPECS,
  SESSION_RECORD_COPY,
  asSessionView,
  dayWordsAfter,
  distanceLabelOf,
  durationLabel,
  factsPartsOf,
  isImportedSession,
  paceLabel,
  quickKindsOf,
  recordDeleteNote,
  savedFirstLineOf,
  sessionDeleteLineOf,
  sessionDurationLabel,
  sessionSavedLineOf,
  sessionWhatOf,
  variantOptionOf,
  walkDeleteLine,
  walkDeleteNote,
  walkFactsOf,
  walkPayLine,
  xpText,
  type DayMark,
  type ExerciseKind,
  type ExerciseSessionView,
  type SessionPay,
  type SessionView,
  type WalkDeleteOutcome,
  type WalkPay,
} from "@/lib/exercise";
import type { ExerciseView } from "@/lib/exercise-server";
import type { LiftView } from "@/lib/training-server";
import { SessionWeekSummary } from "./ExerciseWeek";
import { SessionForm, type FormKind, type LogSessionAction, type SaveWalk } from "./SessionForm";
import { NO_FIELDS, fieldsOf, hasFields, kindIn, switched, withKept, type ExerciseFields, type SessionDraft } from "./exercise-form";
import { KeptLine } from "./KeptLine";
import { LiftLogger, type LiftLoggerInitial } from "./LiftLogger";
import { LiftFix } from "./LiftFix";
import { LIFT_COPY, liftResolverOf, type LiftActions } from "./lift-model";
import { DayTurn } from "./DayTurn";
import { focusIfLost } from "./focus";
import { LoadAgain, LoadFailed } from "./LoadAgain";
import { useLastGood } from "./last-good";

export interface ExerciseActions {
  logWalk: (input: {
    day?: string;
    angleDeg: number;
    distanceKm: number;
    durationMin: number;
    note?: string;
    countsAs?: string | null;
    clientId?: string;
  }) => Promise<{ ok: true; value: ExerciseSessionView & { pay?: WalkPay; differs?: boolean; celebrations?: CelebrationEvent[] } } | { ok: false; error: string }>;
  deleteExercise: (id: string) => Promise<{ ok: true; value: WalkDeleteOutcome | null } | { ok: false; error: string }>;
  /** Every other kind: actions/exercise.ts logSession. */
  logSession: LogSessionAction;
  /** Its delete, with what became of its pay: actions/exercise.ts deleteSession. */
  deleteSession: (id: string) => Promise<{ ok: true; value: WalkDeleteOutcome | null } | { ok: false; error: string }>;
}

/** A fixture's opening state: the kind picked, the form's draft, a saved line, More open, a row on its Sure? step. */
export interface ExerciseCardInitial {
  kind?: ExerciseKind;
  draft?: SessionDraft;
  saved?: string;
  more?: boolean;
  /** A listed session's id: its Delete opens on "Sure?". */
  confirm?: string;
  /** The lift logger's opening state. */
  lift?: LiftLoggerInitial;
}

/** An answer passed on as it came, once the moments it brought are on their way. */
function withMoments<R extends { ok: true; value: { celebrations?: CelebrationEvent[] } } | { ok: false }>(res: R): R {
  if (!res.ok) return res;
  playLevel(res.value.celebrations);
  for (const ev of res.value.celebrations ?? []) if (ev.tier >= 2) enqueue(ev);
  return res;
}

/** The paid XP of a session that is no walk, marked as a walk's is. */
function markPay(s: { id: string }, pay: SessionPay | null | undefined, what: string) {
  if (pay?.kind === "PAID" && pay.xp > 0) void mark({ kind: "tick", id: `session:${s.id}`, text: `${what} · paid ${xpText(pay.xp)} XP exactly`, amount: { kind: "xp", value: pay.xp }, from: null, say: false });
}

const isFields = (v: unknown): v is ExerciseFields => typeof v === "object" && v !== null && Object.keys(NO_FIELDS).every((k) => typeof (v as Record<string, unknown>)[k] === "string");

/** The picker's words: one short word a kind. */
const KIND_CHIP: Readonly<Record<ExerciseKind, string>> = {
  WALK: "Walk",
  RUN: "Run",
  CYCLE: "Ride",
  SWIM: "Swim",
  ROW: "Row",
  ELLIPTICAL: "Elliptical",
  HIIT: "HIIT",
  CIRCUIT: "Circuit",
  SPORT: "Sport",
  YOGA: "Yoga",
  MOBILITY: "Mobility",
  LIFT: "Gym",
};

export const EXERCISE_NOT_READY_LINE = "Exercise logging needs a one-time database update first. Your entries can't be saved until then.";
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const km = (v: number): string => `${v.toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, "")} km`;

/**
 * A record session's row: its name (the user's, a sport's or a yoga style's, else the kind), then its figures, and
 * "from Health Connect" for one it brought in (D21: a lift from there is its minutes alone).
 */
function recordRowOf(s: SessionView): { name: string; main: string; sub: string } {
  const option = variantOptionOf(s.kind, s.variant);
  const named = s.label ?? (s.kind === "SPORT" || s.kind === "YOGA" ? (option?.label ?? null) : null);
  const main = [s.distanceKm > 0 ? distanceLabelOf(s.kind, s.distanceKm) : null, sessionDurationLabel(s.kind, s.durationMin)].filter(Boolean).join(" · ");
  const sub = [
    named ? EXERCISE_LABEL[s.kind] : null,
    option && option.label !== named && option.key !== "OTHER" ? option.label : null,
    ...factsPartsOf(s),
    s.avgHr != null ? `avg HR ${s.avgHr}` : null,
    s.maxHr != null ? `max HR ${s.maxHr}` : null,
    s.sessionRpe != null ? `felt ${s.sessionRpe}/10` : null,
    isImportedSession(s) ? IMPORTED_FROM : null,
  ].filter((x): x is string => x != null);
  // Each figure stays whole on a narrow row ("2:08 /100 m", "avg HR 152"): lines break only between the parts.
  const whole = (x: string) => x.replace(/ /g, "\u00a0");
  return { name: named ?? EXERCISE_LABEL[s.kind], main: main.split(" · ").map(whole).join(" · "), sub: sub.map(whole).join(" · ") };
}

function dayWords(day: DayKey, today: DayKey): string {
  if (day === today) return "Today";
  if (day === addDays(today, -1)) return "Yesterday";
  // Fixed words, never the runtime's locale (the server and the browser would differ).
  const [y, m, d] = day.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}`;
}

export function ExerciseCard({
  view: given,
  actions,
  initial,
  lift: givenLift = null,
  liftActions,
  watchDay = false,
  mark: dayMark = null,
}: {
  view: ExerciseView;
  actions: ExerciseActions;
  initial?: ExerciseCardInitial;
  /** The lift logger's view (training-server loadLiftView); null or absent: Lift says the logger is next. */
  lift?: LiftView | null;
  liftActions?: LiftActions;
  /** The page's own card: ask for the page again when its day is over, and keep what is typed. Never a fixture. */
  watchDay?: boolean;
  /** Today's day number, whether today has a deed and whether its body thing is done; null when it was not read. */
  mark?: DayMark | null;
}) {
  const id = useId();
  // A read that failed says nothing about what is logged: what loaded before it stays, for the day it is now.
  const good = useLastGood(given);
  const view: ExerciseView = given.failed ? { ...good, today: given.today } : given;
  const lift = useLastGood(givenLift);
  /** Nothing has loaded yet: the card says so where the week and the list would be. */
  const unread = view.failed === true;
  const behind = !unread && (given.failed === true || (givenLift?.failed === true && lift?.failed !== true));
  const today = view.today;
  // The lift's tables came with the kinds' columns: a lift view that loaded says they are here when this read failed.
  const kinds = view.kindsReady === true || (unread && lift?.ready === true);
  const liftReady = kinds && lift != null && lift.ready && liftActions != null;
  const sessions = given.failed ? good.sessions : given.sessions;
  const listed = useMemo(() => sessions.map(asSessionView), [sessions]);
  const quick = useMemo(() => quickKindsOf(listed), [listed]);
  const [blank] = useState<ExerciseFields>(() => fieldsOf(initial?.draft));
  const draft = useKeptDraft("exercise", blank, isFields, watchDay && !initial);
  /** The kind tapped here; until then the kept form's, an open lift's, or the last one used. */
  const [picked, setPicked] = useState<ExerciseKind | null>(initial?.kind ?? null);
  const kind: ExerciseKind = !kinds ? "WALK" : (picked ?? (liftReady && lift?.open ? "LIFT" : null) ?? (draft.kept ? kindIn(draft.value) : null) ?? quick[0] ?? "RUN");
  const [allKinds, setAllKinds] = useState(false);
  const [saved, setSaved] = useState<string | null>(initial?.saved ?? null);
  /** The last save, with the day as it was before it: what it did is read once the page has the day after it. */
  const [counted, setCounted] = useState<{ day: DayKey; durationMin: number; before: DayMark | null } | null>(null);
  const forDay = counted ? dayWordsAfter(counted, counted.before, dayMark) : null;
  useEffect(() => {
    if (forDay) announce(forDay);
  }, [forDay]);
  const [confirm, setConfirm] = useState<string | null>(initial?.confirm ?? null);
  /** What a delete did, or why it failed: said at the row's place in the list. */
  const [listSaid, setListSaid] = useState<{ at: number; text: string; failed: boolean } | null>(null);
  /** A finished lift with its "Fix sets" open. */
  const [fixOf, setFixOf] = useState<string | null>(null);
  /** Saves refused because the page's day is over: each asks for the page again. */
  const [asks, setAsks] = useState(0);
  const [pending, start] = useTransition();
  /** The form's save: the kinds wait for it, so its answer finds the form it came from. */
  const save = useTransition();
  const busy = pending || save[0];
  const ownMovements = lift?.movements;
  const resolve = useMemo(() => liftResolverOf(ownMovements ?? []), [ownMovements]);
  const readLift = liftReady ? liftActions?.readLift : undefined;

  // What it paid is marked, and a level or a bigger moment it brought is shown here: the forms say the rest themselves.
  const logRecord: LogSessionAction = (input) => actions.logSession(input).then((res) => {
    if (res.ok) markPay(res.value, res.value.pay, `${sessionWhatOf(res.value)}`);
    return withMoments(res);
  });
  const liftWrites = useMemo<LiftActions | undefined>(
    () =>
      liftActions && {
        ...liftActions,
        finishLift: (input) =>
          liftActions.finishLift(input).then((res) => {
            if (res.ok && !res.value.replay) markPay(res.value.session, res.value.pay, sessionWhatOf(res.value.session));
            return withMoments(res);
          }),
      },
    [liftActions]
  );
  /** A lift was finished: what it did for the day follows its summary. */
  const onFinished = (s: { day: DayKey; durationMin: number }) => setCounted({ ...s, before: dayMark });

  const askAgain = () => setAsks((n) => n + 1);
  /** True when the page's day is over (the page is asked for again): nothing meant for "today" is sent from it. */
  function dayOver(): boolean {
    if (!watchDay || todayKey() === today) return false;
    askAgain();
    return true;
  }

  /** The list's Sure? and its last line belong to the tap before this one. */
  function leaveList() {
    setConfirm(null);
    setListSaid(null);
  }

  /** Another kind: what is typed goes with it. */
  function pick(k: ExerciseKind) {
    setAllKinds(false);
    if (k === kind) return;
    if (k !== "LIFT" && hasFields(draft.value)) draft.set({ ...withKept(switched(draft.value, kind === "LIFT" ? (kindIn(draft.value) ?? k) : kind, k), {}, today, draft.kept), kind: k });
    setPicked(k);
    setSaved(null);
    setCounted(null);
    leaveList();
  }

  function onSaved(line: string, s: { day: DayKey; durationMin: number }) {
    draft.clear(NO_FIELDS);
    setPicked(kind);
    setSaved(line);
    setCounted({ ...s, before: dayMark });
  }

  const saveWalk: SaveWalk = async (v, { clientId, countsAs, from }) => {
    const res = await reach(() =>
      actions.logWalk({ day: v.day, angleDeg: v.angleDeg, distanceKm: v.distanceKm, durationMin: v.durationMin, ...(countsAs ? { countsAs } : {}), ...(kinds ? { clientId } : {}) })
    );
    if (!res.ok) return res;
    if (res.value.differs) return { ok: true, line: savedFirstLineOf(asSessionView(res.value)), differs: true };
    const pay = res.value.pay;
    const line = sessionSavedLineOf(asSessionView(res.value));
    if (!pay) {
      announce(line);
      return { ok: true, line };
    }
    // A live day: say what the server paid, mark the paid XP (T0), then its Seals (a personal best).
    const said = `${line} ${walkPayLine(pay)}`;
    if (pay.kind === "PAID" && pay.xp > 0) {
      void mark({ kind: "tick", id: `walk:${res.value.id}`, text: `Walked ${km(v.distanceKm)} · paid ${xpText(pay.xp)} XP exactly`, amount: { kind: "xp", value: pay.xp }, from, say: false });
    }
    // An ordinary level plays here or nowhere: it is stored as shown. One sentence is read out, so it names the level too.
    const level = (res.value.celebrations ?? []).filter((ev) => ev.kind === "level-up" && ev.tier === 1);
    playSmall(level);
    announce(level.length > 0 ? `${said} ${level[0].facts.title}.` : said);
    for (const ev of res.value.celebrations ?? []) if (ev.tier >= 2) enqueue(ev);
    return { ok: true, line: said };
  };

  function remove(s: ExerciseSessionView) {
    setListSaid(null);
    if (confirm !== s.id) {
      setConfirm(s.id);
      return;
    }
    const at = Math.max(0, listed.findIndex((x) => x.id === s.id));
    /** Said at the row's place: the row goes, so the focus stays with the line. */
    const say = (text: string, failed = false) => {
      setConfirm(null);
      setListSaid({ at, text, failed });
      if (!failed) announce(text);
      focusIfLost(() => document.getElementById(`${id}-said`), { preventScroll: true });
    };
    start(async () => {
      if (s.kind !== "WALK") {
        const res = await reach(() => actions.deleteSession(s.id));
        if (!res.ok) say(res.error, true);
        // A habit it counted as stays ticked (its own Undo is on Today): the line says so.
        else say(sessionDeleteLineOf(s.kind, view.live ? (view.counted?.[s.id] ?? null) : null, res.value));
        return;
      }
      const res = await reach(() => actions.deleteExercise(s.id));
      if (!res.ok) say(res.error, true);
      else say(walkDeleteLine(res.value));
    });
  }

  const said = (x: { text: string; failed: boolean }) => (
    <p id={`${id}-said`} tabIndex={-1} className="t-meta wt-msg" role={x.failed ? "alert" : undefined}>
      {x.text}
    </p>
  );
  const rest = EXERCISE_KINDS.filter((k) => !quick.includes(k));
  const chip = (k: ExerciseKind) => (
    <ChipButton key={k} pressed={kind === k} onClick={() => pick(k)} disabled={busy}>
      {KIND_CHIP[k]}
    </ChipButton>
  );
  const nothing = listed.length === 0;

  return (
    <div className="wt-ex-page">
      <section className="wt-ex-card" aria-labelledby={`${id}-h`}>
        {watchDay && <DayTurn day={today} ask={asks} />}
        <h2 id={`${id}-h`} className="sr-only">
          {kinds ? "Log exercise" : "Log a walk"}
        </h2>
        {!view.ready && !unread && <p className="t-meta wt-ex-warn">{EXERCISE_NOT_READY_LINE}</p>}
        {kinds && (
          <div className="wt-ex-kinds" role="group" aria-label="Kind of exercise">
            {quick.map(chip)}
            {allKinds ? rest.map(chip) : !quick.includes(kind) && chip(kind)}
            <ChipButton aria-expanded={allKinds} onClick={() => setAllKinds((o) => !o)} disabled={busy}>
              {allKinds ? "Fewer kinds" : "More kinds"}
            </ChipButton>
          </div>
        )}
        {draft.kept && kind !== "LIFT" && hasFields(draft.value) && (
          <KeptLine
            onClear={() => {
              setPicked(kind);
              draft.clear(NO_FIELDS);
            }}
          />
        )}

        {kind !== "LIFT" ? (
          <SessionForm
            key={kind}
            kind={kind as FormKind}
            today={today}
            sessions={kinds ? listed : []}
            link={view.live ? (view.link ?? null) : null}
            live={view.live === true}
            logSession={logRecord}
            saveWalk={saveWalk}
            fields={draft.value}
            onFields={(f) => draft.set({ ...f, kind })}
            kept={draft.kept}
            saved={saved && forDay ? `${saved} ${forDay}` : saved}
            onSaved={onSaved}
            onOffer={kinds ? pick : undefined}
            onSend={() => {
              setSaved(null);
              setCounted(null);
              leaveList();
            }}
            dayOver={dayOver}
            disabled={pending}
            transition={save}
            more={initial?.more === true}
          />
        ) : (
          !liftReady && (
            <>
              <p className="t-meta wt-ex-note">{lift?.failed ? LIFT_COPY.NOT_LOADED : SESSION_RECORD_COPY.LIFT_NEXT}</p>
              {lift?.failed && watchDay && <LoadAgain />}
            </>
          )
        )}
        {liftReady && lift && liftWrites && (
          <div hidden={kind !== "LIFT"}>
            {kind === "LIFT" && forDay && <p className="t-body wt-msg">{forDay}</p>}
            <LiftLogger view={lift} today={today} link={view.live ? (view.link ?? null) : null} actions={liftWrites} initial={initial?.lift} onStale={watchDay ? askAgain : undefined} onFinished={onFinished} keepRowsHere={watchDay} />
          </div>
        )}
      </section>

      <section className="wt-ex-card" aria-labelledby={`${id}-w`}>
        <h2 id={`${id}-w`} className="t-eyebrow wt-eyebrow">
          This week
        </h2>
        {behind && <LoadFailed what="sessions" behind retry={watchDay} />}
        {unread ? <LoadFailed what="sessions" retry={watchDay} /> : <SessionWeekSummary sessions={view.sessions} today={today} />}

      {!unread && nothing && listSaid && said(listSaid)}
      {!unread && !nothing && (
        <div className="wt-hist">
          <h3 className="t-eyebrow">{kinds ? "Recent sessions" : "Recent walks"}</h3>
          {(
            <ul className="wt-list">
              {listed.map((s, i) => {
                // A failure is said under its row; a delete's line stands where the row was (at the end for the last one).
                const lineBefore = listSaid && !listSaid.failed && listSaid.at === i ? <li>{said(listSaid)}</li> : null;
                const lineAfter = listSaid && (listSaid.failed ? listSaid.at === i : listSaid.at >= listed.length && i === listed.length - 1) ? <li>{said(listSaid)}</li> : null;
                if (s.kind !== "WALK") {
                  const r = recordRowOf(s);
                  const noun = KIND_SPECS[s.kind].noun;
                  const counted = view.live ? view.counted?.[s.id] : undefined;
                  const paid = view.live ? view.paid?.[s.id] : undefined;
                  const sub = [r.sub, paid ? `+${xpText(paid.xp)}\u00a0XP` : null].filter(Boolean).join(" · ");
                  const fixable = readLift != null && s.kind === "LIFT" && !isImportedSession(s);
                  const fixing = fixable && fixOf === s.id;
                  const row = (
                    <>
                      <span className="wt-ex-item-day">{dayWords(s.day, today)}</span>
                      <span className="wt-ex-item-main">
                        <span>
                          <b>{r.name}</b> · {r.main}
                        </span>
                        {sub && <span className="t-meta wt-ex-item-sub">{sub}</span>}
                        {paid && confirm === s.id && <span className="t-meta wt-ex-item-sub">{walkDeleteNote(paid)}</span>}
                        {counted && confirm === s.id && <span className="t-meta wt-ex-item-sub">{recordDeleteNote(counted)}</span>}
                        {fixable && (
                          <Button variant="quiet" className="wt-ex-fix" aria-expanded={fixing} onClick={() => setFixOf(fixing ? null : s.id)} aria-label={`${fixing ? LIFT_COPY.FIX_CLOSE : LIFT_COPY.FIX_SETS}: ${r.name}, ${dayWords(s.day, today)}`}>
                            {fixing ? LIFT_COPY.FIX_CLOSE : LIFT_COPY.FIX_SETS}
                          </Button>
                        )}
                      </span>
                      <Button
                        variant="quiet"
                        disabled={pending}
                        onClick={() => remove(s)}
                        onBlur={() => setConfirm((c) => (c === s.id ? null : c))}
                        aria-label={confirm === s.id ? `Tap again to delete this ${noun}` : `Delete this ${noun}`}
                      >
                        {confirm === s.id ? "Sure?" : "Delete"}
                      </Button>
                    </>
                  );
                  return (
                    <Fragment key={s.id}>
                      {lineBefore}
                      {fixable ? (
                        <li>
                          <div className="wt-item wt-ex-item">{row}</div>
                          {fixing && readLift && lift && liftActions && <LiftFix sessionId={s.id} unit={lift.unit} resolve={resolve} readLift={readLift} actions={liftActions} />}
                        </li>
                      ) : (
                        <li className="wt-item wt-ex-item">{row}</li>
                      )}
                      {lineAfter}
                    </Fragment>
                  );
                }
                const f = walkFactsOf(s);
                const paid = view.live ? view.paid?.[s.id] : undefined;
                return (
                  <Fragment key={s.id}>
                    {lineBefore}
                    <li className="wt-item wt-ex-item">
                      <span className="wt-ex-item-day">{dayWords(s.day, today)}</span>
                      <span className="wt-ex-item-main">
                        <span>
                          <b>{km(s.distanceKm)}</b> · {durationLabel(s.durationMin)}
                          {s.angleDeg > 0 ? ` · ${s.angleDeg}°` : ""}
                        </span>
                        <span className="t-meta wt-ex-item-sub">
                          {f.speedKmh} km/h · {paceLabel(f.paceMinPerKm)}
                          {f.climbM > 0 ? ` · climb ${f.climbM} m` : ""}
                          {paid ? ` · +${xpText(paid.xp)} XP` : ""}
                        </span>
                        {paid && confirm === s.id && <span className="t-meta wt-ex-item-sub">{walkDeleteNote(paid)}</span>}
                      </span>
                      <Button
                        variant="quiet"
                        disabled={pending}
                        onClick={() => remove(s)}
                        onBlur={() => setConfirm((c) => (c === s.id ? null : c))}
                        aria-label={confirm === s.id ? "Tap again to delete this walk" : "Delete this walk"}
                      >
                        {confirm === s.id ? "Sure?" : "Delete"}
                      </Button>
                    </li>
                    {lineAfter}
                  </Fragment>
                );
              })}
            </ul>
          )}
        </div>
      )}
      </section>
    </div>
  );
}
