/**
 * The exercise form's fields, as text, for every kind (SessionForm.tsx; ExerciseCard keeps them on the device). Pure.
 *
 *   ExerciseFields     what is typed: flat strings, so it is kept and read back as it is (useKeptDraft)
 *   fieldsOf(draft)    a stored session or a fixture's draft as fields: '8:10' is 8 minutes and 10 seconds
 *   minutesIn(f)       the minutes typed, with the seconds under More; '8:10' in the minutes still reads as m:ss
 *   dayIn(f, today)    the day it is for: the one picked, else today; kept from an earlier day, that day
 *   switched(f, a, b)  another kind picked: the minutes, the distance and the day stay, in the new kind's unit
 *   withKept(…)        a change to the fields: the day a kept form was typed for is made real first
 */
import type { DayKey } from "@/lib/life-day";
import { KIND_SPECS, isExerciseKind, type ExerciseKind, type SessionInput } from "@/lib/exercise";

/** The form's fields as typed: the distance in the kind's own unit (km, or m for a swim and a row). */
export interface SessionDraft {
  /** The day picked; blank is today, whichever day that is when it is sent. */
  day?: DayKey;
  duration?: string;
  distance?: string;
  angle?: string;
  variant?: string | null;
  label?: string;
  poolM?: string;
  lengths?: string;
  avgWatts?: string;
  avgHr?: string;
  maxHr?: string;
  rpe?: number | null;
}

export type ExerciseFields = Record<"kind" | "on" | "key" | "day" | "duration" | "seconds" | "distance" | "angle" | "variant" | "label" | "poolM" | "lengths" | "avgWatts" | "avgHr" | "maxHr" | "rpe", string>;

/** `on`: the life day it was typed on. `key`: the save's key, so a try whose answer never came is answered, not repeated. */
export const NO_FIELDS: ExerciseFields = { kind: "", on: "", key: "", day: "", duration: "", seconds: "", distance: "", angle: "", variant: "", label: "", poolM: "", lengths: "", avgWatts: "", avgHr: "", maxHr: "", rpe: "" };

const TYPED = ["day", "duration", "seconds", "distance", "angle", "variant", "label", "poolM", "lengths", "avgWatts", "avgHr", "maxHr", "rpe"] as const;

/** Something of the user's is in it (a kind alone is not). */
export const hasFields = (f: ExerciseFields): boolean => TYPED.some((k) => f[k].trim() !== "");

export const num = (s: string): number => (s.trim() === "" ? Number.NaN : Number(s.replace(",", ".")));
const GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
/** Metres or a count as typed: '1,500' is 1500 (the app writes metres that way); else as num() ('1,5' is 1.5). */
export const wholeNum = (s: string): number => (GROUPED.test(s.trim()) ? Number(s.trim().replace(/,/g, "")) : num(s));
const trimmed = (v: number, places: number): string => String(Math.round(v * 10 ** places) / 10 ** places);

/** Minutes from '27', '27.5', '8:10' (m:ss) or '1:05:30' (h:mm:ss); NaN when it is none of them. */
export function minutesOf(s: string): number {
  const t = s.trim();
  if (t === "") return Number.NaN;
  const clock = /^(?:(\d+):)?(\d+):([0-5]\d)$/.exec(t);
  if (clock) return (clock[1] ? Number(clock[1]) * 60 : 0) + Number(clock[2]) + Number(clock[3]) / 60;
  return num(t);
}

/** '27' or '8:10': a duration back into text (whole seconds as m:ss). */
function durationText(min: number): string {
  const sec = Math.round(min * 60);
  return sec % 60 === 0 ? String(sec / 60) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** The fields for a stored session's inputs (the Again chip). */
export function draftOfSession(kind: ExerciseKind, s: Pick<SessionInput, "day" | "distanceKm" | "durationMin" | "angleDeg" | "variant" | "label" | "poolM" | "avgWatts">): SessionDraft {
  const spec = KIND_SPECS[kind];
  const metres = spec.distanceUnit === "m";
  const pool = spec.poolLength && s.poolM != null ? s.poolM : null;
  return {
    day: s.day,
    duration: durationText(s.durationMin),
    distance: s.distanceKm > 0 ? (metres ? trimmed(s.distanceKm * 1000, 0) : trimmed(s.distanceKm, 2)) : "",
    angle: s.angleDeg > 0 ? String(s.angleDeg) : "",
    variant: s.variant,
    label: s.label ?? "",
    poolM: pool != null ? trimmed(pool, 2) : "",
    lengths: pool != null && s.distanceKm > 0 ? String(Math.round((s.distanceKm * 1000) / pool)) : "",
    avgWatts: s.avgWatts != null ? String(s.avgWatts) : "",
  };
}

export function fieldsOf(d: SessionDraft | undefined): ExerciseFields {
  if (!d) return NO_FIELDS;
  const clock = /^(\d+):([0-5]\d)$/.exec((d.duration ?? "").trim());
  return {
    ...NO_FIELDS,
    day: d.day ?? "",
    duration: clock ? clock[1] : (d.duration ?? ""),
    seconds: clock ? String(Number(clock[2])) : "",
    distance: d.distance ?? "",
    angle: d.angle ?? "",
    variant: d.variant ?? "",
    label: d.label ?? "",
    poolM: d.poolM ?? "",
    lengths: d.lengths ?? "",
    avgWatts: d.avgWatts ?? "",
    avgHr: d.avgHr ?? "",
    maxHr: d.maxHr ?? "",
    rpe: d.rpe != null ? String(d.rpe) : "",
  };
}

/** NaN when a part is not a number, or the seconds are 60 or more. */
export function minutesIn(f: Pick<ExerciseFields, "duration" | "seconds">): number {
  if (f.seconds.trim() === "") return minutesOf(f.duration);
  const s = num(f.seconds);
  if (!(s >= 0 && s < 60)) return Number.NaN;
  return (f.duration.trim() === "" ? 0 : minutesOf(f.duration)) + s / 60;
}

/** Blank follows the page past 04:00; a form kept from an earlier day is still for the day it was typed on. */
export function dayIn(f: Pick<ExerciseFields, "day" | "on">, today: DayKey, kept: boolean): DayKey {
  return f.day || (kept && f.on !== "" && f.on < today ? f.on : today);
}

export function withKept(f: ExerciseFields, patch: Partial<ExerciseFields>, today: DayKey, kept: boolean): ExerciseFields {
  const day = dayIn(f, today, kept);
  return { ...f, day: day === today ? "" : day, on: today, ...patch };
}

/** A swim's pool is its distance; km and m change over; a kind's own list is left behind. */
export function switched(f: ExerciseFields, from: ExerciseKind, to: ExerciseKind): ExerciseFields {
  const a = KIND_SPECS[from];
  const b = KIND_SPECS[to];
  let distance = f.distance;
  if (a.poolLength && f.poolM.trim() !== "" && f.lengths.trim() !== "") {
    const m = num(f.poolM) * wholeNum(f.lengths);
    if (Number.isFinite(m)) distance = trimmed(m, 0);
  }
  if (a.distance && b.distance && a.distanceUnit !== b.distanceUnit && distance.trim() !== "") {
    const v = a.distanceUnit === "m" ? wholeNum(distance) / 1000 : num(distance) * 1000;
    if (Number.isFinite(v)) distance = trimmed(v, b.distanceUnit === "m" ? 0 : 2);
  }
  // A walk's minutes are kept to a tenth and it has no seconds of its own.
  const m = to === "WALK" && f.seconds.trim() !== "" ? minutesIn(f) : Number.NaN;
  return { ...f, kind: to, key: "", distance, ...(Number.isFinite(m) ? { duration: trimmed(m, 1), seconds: "" } : {}), variant: "", poolM: "", lengths: "" };
}

export const kindIn = (f: Pick<ExerciseFields, "kind">): ExerciseKind | null => (isExerciseKind(f.kind) ? f.kind : null);
