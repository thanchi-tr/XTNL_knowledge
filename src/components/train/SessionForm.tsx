"use client";

/**
 * Body › Exercise: the one form for every kind but a lift. Minutes, distance, day, Log; the rest is folded under More.
 * It says what the server returned and prices nothing. It never marks, chimes or enqueues: a session's one mark is
 * ExerciseCard's (saveWalk for a walk, logRecord for every other kind).
 *
 *   again    one tap: the last session of this kind on today's date ("Again: 5 km · 27 min"), then Log
 *   fields   what KIND_SPECS asks for: the minutes, the distance (km, or m for a swim and a row, where '1,500' is 1500;
 *            a swim in a pool takes lengths), a sport or a yoga style (the server needs one)
 *   day      Today and Yesterday as chips, any other day behind the third
 *   live     under Log: the figures the draft makes (pace, speed, climb), why it would not count ('under 5 minutes'),
 *            and "Log it as a walk?" / "Log it as a run?"
 *   link     "Counts as: <habit>", pre-selected when the server found a personal exercise habit due today: the habit's
 *            own tick. When the draft would not count, the note says so
 *   more     the slope (with quick chips for a walk), the seconds, the surface, bike or stroke, the watts, the heart
 *            rates, the name and "How hard was it": opened when one of them is filled, and for a walk when the last one
 *            had a slope
 *
 * The fields live in ExerciseCard, which keeps them on the device (`fields`, `onFields`); without them the form holds
 * its own (the checks). Each save carries the draft's own key, so a retried tap answers the row the first one wrote; if
 * the figures were changed in between, the card says what was saved and keeps what is typed (`differs`). The day is
 * today until one is picked, so it moves on with the page past 04:00.
 */
import { useId, useState, useTransition, type FormEvent, type TransitionStartFunction } from "react";
import { addDays, type DayKey } from "@/lib/life-day";
import { announce } from "@/lib/celebrate";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { reach } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import {
  ANGLE_MAX,
  KIND_SPECS,
  SESSION_LIMITS,
  SESSION_RECORD_COPY,
  againDraftOf,
  cleanSessionInput,
  distanceLabelOf,
  factsPartsOf,
  kindOfferOf,
  paceLabel,
  savedFirstLineOf,
  sessionLoggedLineOf,
  sessionRefusalLineOf,
  sessionRefusalOf,
  walkFactsOf,
  WALK_PAY_COPY,
  type ExerciseKind,
  type SessionInput,
  type SessionView,
} from "@/lib/exercise";
import { walkPaysOn } from "@/lib/momentum";
import type { ExerciseResult, LoggedSession } from "@/lib/exercise-server";
import { DAY_MOVED_ON } from "./DayTurn";
import { DayPick } from "./DayPick";
import { NO_FIELDS, dayIn, draftOfSession, fieldsOf, minutesIn, num, wholeNum, withKept, type ExerciseFields, type SessionDraft } from "./exercise-form";
import { newClientId } from "./lift-model";

/** What the form sends (actions/exercise.ts LogSessionInput takes it): numbers as typed, checked again on the server. */
export interface SessionSend {
  kind: string;
  day?: string;
  durationMin?: number;
  distanceKm?: number;
  distanceM?: number;
  lengths?: number;
  poolM?: number;
  angleDeg?: number;
  variant?: string;
  label?: string;
  avgWatts?: number;
  avgHr?: number;
  maxHr?: number;
  sessionRpe?: number;
  clientId?: string;
  countsAs?: string | null;
}

/** `celebrations`: what a "Counts as" tick brought; the card plays its level, this form none of it. */
export type LogSessionAction = (input: SessionSend) => Promise<ExerciseResult<LoggedSession & { celebrations?: CelebrationEvent[] }>>;

/** A walk's save, done by the card: what to say, or `differs`, with what was saved the first time. */
export type SaveWalk = (walk: SessionInput, o: { clientId: string; countsAs: string | null; from: Element | null }) => Promise<{ ok: true; line: string; differs?: boolean } | { ok: false; error: string }>;

/** The kinds this form logs. */
export type FormKind = Exclude<ExerciseKind, "LIFT">;

const PLACEHOLDER: Partial<Record<ExerciseKind, { distance: string; duration: string }>> = {
  WALK: { distance: "3.5", duration: "45" },
  RUN: { distance: "5", duration: "27" },
  CYCLE: { distance: "20", duration: "45" },
  SWIM: { distance: "1000", duration: "30" },
  ROW: { distance: "2000", duration: "8" },
};
const ANGLE_CHIPS = [0, 2, 5, 8, 12];
const POOL_CHIPS = [25, 50];
const RPE_CHIPS = Array.from({ length: SESSION_LIMITS.RPE_MAX - SESSION_LIMITS.RPE_MIN + 1 }, (_, i) => SESSION_LIMITS.RPE_MIN + i);

/** An optional field: left out when blank (the core then stores nothing), else its number (NaN is refused there). */
const opt = (s: string): number | undefined => (s.trim() === "" ? undefined : num(s));
const optWhole = (s: string): number | undefined => (s.trim() === "" ? undefined : wholeNum(s));

/** '8 min 10 s', '1 h 05 min 30 s': a time with its seconds read back, so '1:05' is seen as 1 min 05 s. */
function clockEchoOf(min: number): string {
  const sec = Math.round(min * 60);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const ss = String(sec % 60).padStart(2, "0");
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")} min${sec % 60 ? ` ${ss} s` : ""}` : `${m} min ${ss} s`;
}

/** The fields as the core reads them (cleanSessionInput): a pool's lengths when a pool is set, else the distance. */
function rawOf(kind: FormKind, f: ExerciseFields, day: DayKey): SessionSend {
  const spec = KIND_SPECS[kind];
  const raw: SessionSend = { kind, day, durationMin: minutesIn(f) };
  const pooled = spec.poolLength && f.poolM.trim() !== "";
  if (pooled) raw.poolM = num(f.poolM);
  if (spec.distance) {
    if (pooled) raw.lengths = optWhole(f.lengths);
    else if (spec.distanceUnit === "m") raw.distanceM = optWhole(f.distance);
    else raw.distanceKm = opt(f.distance);
  }
  if (spec.angleMax != null) raw.angleDeg = opt(f.angle);
  if (spec.variant && f.variant) raw.variant = f.variant;
  if (spec.nameHint != null && f.label.trim() !== "") raw.label = f.label;
  if (spec.watts) raw.avgWatts = opt(f.avgWatts);
  if (spec.heartRate) {
    raw.avgHr = opt(f.avgHr);
    raw.maxHr = opt(f.maxHr);
  }
  if (spec.rpe && f.rpe !== "") raw.sessionRpe = Number(f.rpe);
  return raw;
}

const upper = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

export function SessionForm({
  kind,
  today,
  sessions,
  link,
  live: pays = false,
  logSession,
  saveWalk,
  initial,
  fields,
  onFields,
  kept = false,
  saved: savedNow = null,
  onSaved,
  onOffer,
  onSend,
  dayOver,
  disabled = false,
  transition,
  more = false,
}: {
  kind: FormKind;
  today: DayKey;
  /** Every listed session (the Again chip reads the latest of this kind). */
  sessions: readonly SessionView[];
  /** The personal EXERCISE habit due today and not done (a live day), or null. */
  link: { templateId: string; title: string } | null;
  /** Momentum is live: the note says what it earns. Before that it says nothing. */
  live?: boolean;
  logSession: LogSessionAction;
  saveWalk?: SaveWalk;
  initial?: SessionDraft;
  fields?: ExerciseFields;
  onFields?: (next: ExerciseFields) => void;
  /** The fields came back from an earlier visit. */
  kept?: boolean;
  /** What the last save said, under Log. */
  saved?: string | null;
  /** Saved as typed: the line to say, and what it was. The card clears the fields. */
  onSaved?: (line: string, session: { day: DayKey; durationMin: number }) => void;
  /** "Log it as a walk?": the card moves to that kind, with what is typed. */
  onOffer?: (kind: ExerciseKind) => void;
  /** Log was tapped: the card clears what it last said. */
  onSend?: () => void;
  /** True when the page's day is over (the card then asks for the page again): nothing meant for today is sent. */
  dayOver?: () => boolean;
  disabled?: boolean;
  /** The save's own transition, when the card watches it. */
  transition?: readonly [boolean, TransitionStartFunction];
  /** A fixture's More, open at first. */
  more?: boolean;
}) {
  const id = useId();
  const spec = KIND_SPECS[kind];
  const metres = spec.distanceUnit === "m";
  const walk = kind === "WALK";
  const [own, setOwn] = useState<ExerciseFields>(() => fieldsOf(initial));
  const f = fields ?? own;
  const put = onFields ?? setOwn;
  const [countsAs, setCountsAs] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Null: as the fields say. */
  const [moreSet, setMoreSet] = useState<boolean | null>(more ? true : null);
  const ownSave = useTransition();
  const [pending, start] = transition ?? ownSave;
  const busy = pending || disabled;
  const day = dayIn(f, today, kept);
  const set = (patch: Partial<ExerciseFields>) => {
    setError(null);
    put(withKept({ ...f, key: f.key || newClientId() }, patch, today, kept));
  };

  const v = spec.variant;
  const variant = f.variant || v?.fallback || "";
  const raw = rawOf(kind, { ...f, variant }, day);
  const draft = cleanSessionInput(raw, today);
  const value = draft.ok ? draft.value : null;
  const facts = value && walk ? walkFactsOf(value) : null;
  const parts = facts ? [`${facts.speedKmh} km/h`, paceLabel(facts.paceMinPerKm), ...(facts.climbM > 0 ? [`climb ${facts.climbM} m`] : [])] : value ? factsPartsOf(value) : [];
  const pooled = spec.poolLength && f.poolM.trim() !== "";
  // A time with seconds is read back ('1:05' is 1 min 05 s, never 1 h 05 min).
  if (value && !walk && (f.duration.includes(":") || f.seconds.trim() !== "")) parts.unshift(clockEchoOf(value.durationMin));
  if (value && pooled && value.distanceKm > 0) parts.unshift(`= ${distanceLabelOf(kind, value.distanceKm)}`);
  const refusal = value ? sessionRefusalOf(value) : null;
  const offer = value ? kindOfferOf(kind, refusal) : null;
  // Why it would not count, before it is saved: the refusal without its after-save "Recorded · ".
  const why = offer && !walk ? "a walking pace" : refusal ? sessionRefusalLineOf(kind, refusal).replace(/^Recorded · /, "") : null;
  const live = [...parts, ...(why ? [why] : [])];
  const again = againDraftOf(sessions, kind, today);
  // "Counts as" (live days only): the habit the server found due today, for a session dated today.
  const linked = link && day === today ? link : null;
  const counting = linked != null && countsAs;
  const ph = PLACEHOLDER[kind] ?? { duration: "45", distance: "" };
  const angle = num(f.angle);
  const grade = walk && (f.angle.trim() === "" || (angle >= 0 && angle <= ANGLE_MAX)) ? walkFactsOf({ angleDeg: f.angle.trim() === "" ? 0 : angle, distanceKm: 1, durationMin: 1 }).gradePct : null;

  const named = spec.nameHint != null && !(kind === "SPORT" && variant === "OTHER");
  const folded = v != null && v.need === "OPTIONAL";
  const filled = [f.angle, f.seconds, f.avgWatts, f.avgHr, f.maxHr, f.rpe, named ? f.label : "", folded ? f.variant : ""].some((x) => x.trim() !== "" && x !== "0");
  const open = moreSet ?? (filled || (walk && again != null && again.draft.angleDeg > 0));
  const inMore = [spec.angleMax != null ? "slope" : null, folded ? v.noun : null, walk ? null : "seconds", spec.watts ? "watts" : null, spec.heartRate ? "heart rate" : null, spec.rpe ? "how hard" : null, named ? "name" : null].filter((x): x is string => x !== null);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSend?.();
    if (day === today && f.day === "" && dayOver?.()) {
      setError(DAY_MOVED_ON);
      return;
    }
    // A pool's swim is counted in lengths (the core would ask for the metres).
    if (pooled && f.lengths.trim() === "") {
      setError("Type how many lengths you swam.");
      return;
    }
    if (!draft.ok) {
      setError(draft.error);
      // What a ride with no distance needs is folded.
      if (kind === "CYCLE" && f.distance.trim() === "") setMoreSet(true);
      return;
    }
    setError(null);
    const v = draft.value;
    const clientId = f.key || newClientId();
    const countsAsId = linked && countsAs ? linked.templateId : null;
    const from = e.currentTarget.querySelector(".wt-log");
    // The save's key stays with what is typed, so a second try after a lost answer is the same session.
    if (f.key === "") put({ ...f, key: clientId });
    /** The first try landed with other figures: what is stored is said, and what is typed stays. */
    const landedFirst = (line: string) => {
      put({ ...f, key: newClientId() });
      setError(line);
    };
    const landed = (line: string) => {
      setMoreSet(null);
      if (!onFields) setOwn(NO_FIELDS);
      onSaved?.(line, { day: v.day, durationMin: v.durationMin });
    };
    start(async () => {
      if (walk) {
        const res = await (saveWalk?.(v, { clientId, countsAs: countsAsId, from }) ?? Promise.resolve({ ok: false as const, error: "This walk can't be saved here." }));
        if (!res.ok) setError(res.error);
        else if (res.differs) landedFirst(res.line);
        else landed(res.line);
        return;
      }
      const res = await reach(() => logSession({ ...raw, clientId, ...(countsAsId ? { countsAs: countsAsId } : {}) }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.value.differs) {
        landedFirst(savedFirstLineOf(res.value));
        return;
      }
      const line = sessionLoggedLineOf(res.value, res.value.refusal, res.value.link, res.value.pay);
      announce(line);
      landed(line);
    });
  }

  const field = (label: string, key: keyof ExerciseFields, o: { placeholder?: string; mode?: "decimal" | "numeric" | "text"; wide?: boolean } = {}) => (
    <label className={o.wide ? "wt-ex-f wt-ex-wide" : "wt-ex-f"}>
      <span className="wt-label">{label}</span>
      <input className="wt-input" inputMode={o.mode ?? "decimal"} placeholder={o.placeholder} value={f[key]} onChange={(e) => set({ [key]: e.currentTarget.value })} disabled={busy} autoComplete="off" />
    </label>
  );
  const variants = v && v.options.length <= 5 && (
    <div className="wt-ex-f">
      <span className="wt-label" id={`${id}-v`}>
        {v.label}
      </span>
      <div className="wt-ex-opts" role="group" aria-labelledby={`${id}-v`}>
        {v.options.map((o) => (
          <ChipButton key={o.key} pressed={variant === o.key} onClick={() => set({ variant: variant === o.key && v.need === "OPTIONAL" ? "" : o.key })} disabled={busy}>
            {o.label}
          </ChipButton>
        ))}
      </div>
    </div>
  );
  const needed = spec.distance === "REQUIRED" ? ", needed" : "";

  // What it earns, as the server will price it: nothing when refused or older than yesterday, and with a habit its tick first.
  const note = [
    !pays ? null : refusal ? (counting ? SESSION_RECORD_COPY.NOTE_REFUSED : SESSION_RECORD_COPY.NOTE_NO_XP) : !walkPaysOn(day, today) ? WALK_PAY_COPY.OLD : counting && !walk ? SESSION_RECORD_COPY.NOTE_TOP_UP : SESSION_RECORD_COPY.NOTE,
    counting && walk && !refusal ? SESSION_RECORD_COPY.NOTE_LINKED : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <form className="wt-ex-form" onSubmit={submit} noValidate aria-label={`Log ${/^[aeiou]/i.test(spec.noun) ? "an" : "a"} ${spec.noun}`}>
      {again && (
        <div className="wt-ex-opts" role="group" aria-label="Again">
          <ChipButton
            onClick={() => {
              setError(null);
              setMoreSet(null);
              put({ ...fieldsOf(draftOfSession(kind, again.draft)), kind, day: "", on: today, key: newClientId() });
            }}
            disabled={busy}
          >
            {again.line}
          </ChipButton>
        </div>
      )}
      {/* A long list (a sport) leads: it is what the session is. */}
      {v && v.options.length > 5 && (
        <label className="wt-ex-f">
          <span className="wt-label">{v.label}</span>
          <select className="wt-input" value={variant} onChange={(e) => set({ variant: e.currentTarget.value })} disabled={busy}>
            <option value="">Pick a {v.noun}</option>
            {v.options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === "SPORT" && variant === "OTHER" && field("Which sport", "label", { placeholder: spec.nameHint ?? "", mode: "text" })}
      <div className={spec.distance ? "wt-ex-quick wt-ex-quick-2" : "wt-ex-quick"}>
        {field("Minutes", "duration", { placeholder: ph.duration })}
        {spec.distance && (pooled ? field("Lengths, needed", "lengths", { placeholder: "40", mode: "numeric" }) : field(`Distance (${metres ? "m" : "km"})${needed}`, "distance", { placeholder: ph.distance, mode: metres ? "numeric" : "decimal" }))}
      </div>
      {spec.poolLength && (
        <div className="wt-ex-opts" role="group" aria-label="Pool length">
          {POOL_CHIPS.map((p) => (
            <ChipButton key={p} pressed={num(f.poolM) === p} onClick={() => set({ poolM: String(p) })} disabled={busy}>
              {p} m pool
            </ChipButton>
          ))}
          <ChipButton pressed={f.poolM.trim() === ""} onClick={() => set({ poolM: "", lengths: "" })} disabled={busy}>
            Open water
          </ChipButton>
        </div>
      )}
      {!folded && variants}
      <DayPick day={day} today={today} min={addDays(today, -365)} onPick={(d) => set({ day: d === today ? "" : d })} disabled={busy} />
      <Button type="submit" variant="primary" className="wt-log" disabled={busy}>
        {pending ? "Saving…" : `Log ${spec.noun}`}
      </Button>
      {error && (
        <p className="t-meta wt-msg" role="alert">
          {error}
        </p>
      )}
      {savedNow && <p className="t-body wt-msg">{savedNow}</p>}
      {live.length > 0 && <p className="t-meta wt-ex-line">{upper(live.join(" · "))}</p>}
      {offer && onOffer && (
        <div className="wt-ex-opts" role="group" aria-label="Another kind">
          <ChipButton onClick={() => onOffer(offer.kind)} disabled={busy}>
            {offer.line}
          </ChipButton>
        </div>
      )}
      {linked && (
        <div className="wt-ex-opts" role="group" aria-label="Counts as">
          <ChipButton pressed={countsAs} onClick={() => setCountsAs((c) => !c)} disabled={busy}>
            Counts as: {linked.title}
          </ChipButton>
        </div>
      )}
      {note !== "" && <p className="t-meta wt-ex-note">{note}</p>}

      <details
        className="wt-ex-more"
        open={open}
        onToggle={(e) => {
          if (e.currentTarget.open !== open) setMoreSet(e.currentTarget.open);
        }}
      >
        <summary>
          More<span className="wt-ex-more-in">{inMore.join(", ")}</span>
        </summary>
        <div className="wt-ex-more-body">
          {walk && (
            <>
              {field("Slope (°)", "angle", { placeholder: "0" })}
              <div className="wt-ex-opts" role="group" aria-label="Quick slope">
                {ANGLE_CHIPS.map((a) => (
                  <ChipButton key={a} pressed={a === 0 ? !(angle > 0) : angle === a} onClick={() => set({ angle: a === 0 ? "" : String(a) })} disabled={busy}>
                    {a === 0 ? "Flat" : `${a}°`}
                  </ChipButton>
                ))}
              </div>
              <p className="t-meta wt-ex-line">{grade == null ? `A slope from 0° to ${ANGLE_MAX}°` : grade === 0 ? "Flat ground" : `About ${grade}% on a treadmill`}</p>
            </>
          )}
          {folded && variants}
          {!walk && (
            <div className="wt-ex-grid">
              {spec.angleMax != null && field("Slope (°)", "angle", { placeholder: "0" })}
              {field("Seconds", "seconds", { placeholder: "0", mode: "numeric" })}
              {spec.poolLength && field("Pool (m)", "poolM", { placeholder: "25" })}
              {spec.watts && field("Average watts", "avgWatts", { placeholder: kind === "ROW" ? "180" : "150", mode: "numeric" })}
              {spec.heartRate && field("Average heart rate", "avgHr", { placeholder: "140", mode: "numeric" })}
              {spec.heartRate && field("Highest heart rate", "maxHr", { placeholder: "170", mode: "numeric" })}
              {named && field("Name", "label", { placeholder: spec.nameHint ?? "", mode: "text", wide: true })}
            </div>
          )}
          {spec.rpe && (
            <div className="wt-ex-f">
              <span className="wt-label" id={`${id}-rpe`}>
                How hard was it, 0 to 10
              </span>
              <div className="wt-ex-opts wt-ex-rpe" role="group" aria-labelledby={`${id}-rpe`}>
                {RPE_CHIPS.map((r) => (
                  <ChipButton key={r} pressed={f.rpe === String(r)} onClick={() => set({ rpe: f.rpe === String(r) ? "" : String(r) })} disabled={busy}>
                    {r}
                  </ChipButton>
                ))}
              </div>
            </div>
          )}
        </div>
      </details>
    </form>
  );
}
