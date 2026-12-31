"use server";

/**
 * FROZEN CONTRACT (M2 lane 0 shell; lane E implements, F13 and F14) — the
 * rituals' server actions: Close the day's note and mood, and the weekly
 * review's done marker. Both write REFLECTION rows (sink NONE, xp 0,
 * countsForStreak false; never graded). Pure builders live in
 * src/lib/rituals.ts: reflectionEventInput, weekReviewEventInput,
 * reviewedWeek.
 *
 * Same conventions as actions/duty.ts: `{ok, value} | {ok, error}`, never
 * throws, `refresh()` on `{refresh: true}`. Every action takes only the
 * change and reads the rest (today, the reviewed week) on the server.
 *
 *   saveReflection(day, note, mood, opts?)  today, or yesterday (a sheet opened before 04:00 and
 *                                           saved after it); a later save supersedes. opts.opId
 *                                           (optional) makes a retried save land once
 *   markWeekReviewed(opts?)                 reviewedWeek(today)'s 'week-review:<YYYY-Www>', with or
 *                                           without Duty (blueprint decision D13: the review runs
 *                                           before its launch day); refused on Thursday and Friday
 *                                           (no week is under review); idempotent
 *   markWeekLooked(monday, opts?)           the same marker, for the week under review once "Your week" has been on screen
 *                                           with it (components/home/WeekLooked.tsx); any other week writes nothing
 *   saveWeekNote(monday, text, opts?)       "Your week"'s note, this week's or last week's: one row a week, changed by a
 *                                           later save and taken away by an empty one. The week under review counts
 *                                           as looked back at with it
 *   setDebtWriteOff(on, opts?)              kept for old imports only: the same action as
 *                                           actions/duty.ts setDebtWriteOff (one writer,
 *                                           lib/duty.ts setDebtWriteOffCore), answering
 *                                           {debtWriteOff}. Settings › Days imports it from
 *                                           actions/duty.ts
 *
 * Spec: docs/life-plan/m2-refit.md F13, F14, F15; contract table: docs/life-plan/m2-contracts.md.
 */
import { refresh } from "next/cache";
import { getCurrentUserId } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { activityData, invalidateActivity, recordActivity } from "@/lib/activity";
import { todayKey, weekKeyOf, type DayKey } from "@/lib/life-day";
import { needsPeople } from "@/lib/mind-support";
import { WEEK_NOTE_MAX, noteWeeksOf, weekNoteKey, weekNoteText } from "@/lib/week-view";
import { setDebtWriteOff as setDebtWriteOffAction, type DutyActionOptions, type DutyActionResult } from "./duty";
import {
  isMood,
  reflectionDayAllowed,
  reflectionEventInput,
  reflectionNonce,
  reviewedWeek,
  weekNoteEventInput,
  weekReviewEventInput,
} from "@/lib/rituals";

export type RitualActionResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface RitualActionOptions {
  refresh?: boolean;
}

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAVE_FAILED = "Couldn't save that. Try again.";

async function run<T>(label: string, opts: RitualActionOptions | undefined, fn: (userId: string) => Promise<RitualActionResult<T>>): Promise<RitualActionResult<T>> {
  try {
    const res = await fn(getCurrentUserId());
    if (res.ok && opts?.refresh === true) refresh();
    return res;
  } catch (err) {
    console.error(`${label} failed:`, err);
    return { ok: false, error: SAVE_FAILED };
  }
}

/**
 * Close the day: a private note and a mood for `day` (today, or yesterday
 * before 04:00 reads as yesterday). Key reflectionKey(day, nonce); a later
 * save supersedes. `mood` is a small integer or null; stored as qty.
 */
export async function saveReflection(
  day: DayKey,
  note: string,
  mood: number | null,
  opts?: RitualActionOptions & { opId?: string }
): Promise<RitualActionResult<{ day: DayKey; key: string }>> {
  if (typeof day !== "string" || !DAY_KEY_RE.test(day)) return { ok: false, error: "Pick a day." };
  if (note != null && typeof note !== "string") return { ok: false, error: "A note is a line of text." };
  if (mood != null && !isMood(mood)) return { ok: false, error: "A mood is 1 to 5." };
  return run("saveReflection", opts, async (userId) => {
    const now = new Date();
    if (!reflectionDayAllowed(day, todayKey(now))) return { ok: false, error: "Only today, or yesterday until 04:00, can be noted." };
    const input = reflectionEventInput({ day, note: note ?? "", mood: mood ?? null, nonce: reflectionNonce(now, opts?.opId), now });
    // Idempotent on its key: a retried save returns the row already written.
    const row = await recordActivity(userId, input);
    return { ok: true, value: { day, key: row.dedupeKey ?? input.dedupeKey ?? "" } };
  });
}

/**
 * Marks rituals.ts reviewedWeek(today) as reviewed: weekReviewKey(weekKey),
 * detail 'week review'. Not gated on Duty: the review runs before its launch
 * day (decision D13), and the marker is xp 0, sink NONE, like a reflection.
 */
export async function markWeekReviewed(opts?: RitualActionOptions): Promise<RitualActionResult<{ weekKey: string }>> {
  return run("markWeekReviewed", opts, async (userId) => {
    const now = new Date();
    const today = todayKey(now);
    const week = reviewedWeek(today);
    if (!week) return { ok: false, error: "No week is under review today: the review opens on Saturday." };
    await recordActivity(userId, weekReviewEventInput({ weekKey: week.weekKey, day: today, now }));
    return { ok: true, value: { weekKey: week.weekKey } };
  });
}

/**
 * "Your week" was on screen with the week under review: that is the look back Now and the bell ask for, with or without an
 * answer to its question. The same marker as the run's, so the first of the two is the one kept. For another week, nothing.
 */
export async function markWeekLooked(monday: DayKey, opts?: RitualActionOptions): Promise<RitualActionResult<{ looked: boolean }>> {
  return run<{ looked: boolean }>("markWeekLooked", opts, async (userId) => {
    const now = new Date();
    const today = todayKey(now);
    const week = reviewedWeek(today);
    if (week?.monday !== monday) return { ok: true, value: { looked: false } };
    await recordActivity(userId, weekReviewEventInput({ weekKey: week.weekKey, day: today, now }));
    return { ok: true, value: { looked: true } };
  });
}

/**
 * The one note of a week, under "Your week". Text for people to talk to is never kept: the page shows them instead, and
 * this refuses it too. The review's marker comes with a note on the week under review, so Now and the bell stop asking;
 * a marker that fails leaves the note saved. `refresh`: a page kept by the browser's Back is then read again, or it would
 * show the week without the note just written.
 */
export async function saveWeekNote(monday: DayKey, text: string, opts?: RitualActionOptions): Promise<RitualActionResult<{ text: string }>> {
  const kept = weekNoteText(text);
  if (kept === null) return { ok: false, error: "A note is a line of text." };
  if (text.trim().length > WEEK_NOTE_MAX) return { ok: false, error: `A note holds ${WEEK_NOTE_MAX} letters. Shorten it a little.` };
  if (needsPeople(kept)) return { ok: false, error: "That isn't saved. Your words stay here." };
  return run("saveWeekNote", opts, async (userId) => {
    const now = new Date();
    const today = todayKey(now);
    if (!noteWeeksOf(today).includes(monday)) return { ok: false, error: "Only this week and last week can be written about." };
    const weekKey = weekKeyOf(monday);
    const key = weekNoteKey(weekKey);
    const input = weekNoteEventInput({ key, text: kept, day: today, now });
    try {
      if (kept === "") await prisma.activityEvent.deleteMany({ where: { userId, dedupeKey: key } });
      else {
        const data = activityData(userId, input);
        await prisma.activityEvent.upsert({ where: { userId_dedupeKey: { userId, dedupeKey: key } }, create: data, update: { detail: data.detail, day: data.day, occurredAt: data.occurredAt } });
      }
    } finally {
      invalidateActivity(input);
    }
    const review = reviewedWeek(today);
    if (kept !== "" && review?.weekKey === weekKey) {
      await recordActivity(userId, weekReviewEventInput({ weekKey, day: today, now })).catch((err: unknown) => console.error("saveWeekNote: the week's marker failed.", err));
    }
    return { ok: true, value: { text: kept } };
  });
}

/**
 * Settings › Days 'Accept a loss' (LifeSettings.debtWriteOff): the one
 * action is actions/duty.ts setDebtWriteOff (its core spreads
 * newLifeSettingsData for a first row, decision 1). This name delegates to
 * it, same arguments and same answer, so there is one writer and one shape.
 * An async function rather than `export { … } from`, which a "use server"
 * file is not documented to allow.
 */
export async function setDebtWriteOff(on: boolean, opts?: DutyActionOptions): Promise<DutyActionResult<{ debtWriteOff: boolean }>> {
  return setDebtWriteOffAction(on, opts);
}
