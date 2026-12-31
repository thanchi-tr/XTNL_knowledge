/**
 * The mark of a day on which something typed asked for people to talk to: nothing chimes, pays or is offered on the opening
 * screen until the next one. It is one word in that screen's own cookie (components/now/now-model.ts Put, which reads it):
 * the mark alone, never what was typed. Now's box sets it by itself; every other place that takes such a line draws
 * People (components/mind/People.tsx), which sets it by use-hard-day.ts. No React here: the page reads the names on the server.
 */
import { todayKey, type DayKey } from "@/lib/life-day";

export const PUT_COOKIE = "xtnl_put";
export const HARD_DAY = "hard";
/** What is put away for a week is in it, so it outlives the day. */
export const PUT_KEPT_S = 8 * 86_400;
/** A line is read for this once the typing has stopped, not half a word. */
export const HARD_WAIT_MS = 2000;

/** The cookie's text (now-model.ts putText) with the mark in it: another day's list is dropped, as reading it does. */
export function markedHard(raw: string | null | undefined, day: DayKey): string {
  const [was, later = "", skip = "", away = ""] = (raw ?? "").split("|");
  const mine = was === day;
  const skips = mine ? skip.split(",").filter((x) => x !== "" && x !== HARD_DAY) : [];
  return [day, mine ? later : "", [HARD_DAY, ...skips].join(","), ...(away ? [away] : [])].join("|");
}

export const readPut = (): string | null => {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${PUT_COOKIE}=`));
  return raw ? decodeURIComponent(raw.slice(PUT_COOKIE.length + 1)) : null;
};
/**
 * For every path: after an in-app link the browser still reads cookies by the address the document was opened at, so one
 * kept to /now would look empty here and be written over.
 */
export const writePut = (text: string): void => {
  document.cookie = `${PUT_COOKIE}=${encodeURIComponent(text)}; path=/; max-age=${PUT_KEPT_S}; samesite=lax`;
};

/** Marks today at once: the line was saved, or closed. */
export function markHardDay(): void {
  try {
    writePut(markedHard(readPut(), todayKey()));
  } catch {
    // No cookies: the page that took the line has shown the people already.
  }
}

/** The mark of a check-up answered on Now that says the day is hard (now-model.ts HARD_CHECK is this). */
export const HARD_CHECK = "hard-c";

/** Whether the cookie says `day` is a hard one. */
export function saysHard(raw: string | null | undefined, day: DayKey): boolean {
  const [was, , skip = ""] = (raw ?? "").split("|");
  return was === day && skip.split(",").some((x) => x === HARD_DAY || x === HARD_CHECK);
}

let held = false;
/** Now knows more than the cookie (a check-up made elsewhere, the last weeks): while it is on screen it says so here. */
export const holdQuiet = (on: boolean): void => {
  held = on;
};

/** No chime, no burst and no lucky figure today (lib/celebrate.ts asks before each). */
export function quietDay(): boolean {
  if (held) return true;
  try {
    return saysHard(readPut(), todayKey());
  } catch {
    return false;
  }
}
