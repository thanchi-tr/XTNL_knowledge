/**
 * The Close the day line and mood, kept on this device until they are saved
 * (lib/rituals.ts reflections): a reload, or leaving Today with the line
 * half written, never loses it. It is put back as typed and unsaved, for its
 * own life day only, and goes once the save lands.
 */
import { useEffect, useState } from "react";
import type { DayKey } from "@/lib/life-day";

export interface CloseDraft {
  note: string;
  mood: number | null;
}

const PREFIX = "xtnl:close-draft:";
export const closeDraftKey = (day: DayKey): string => `${PREFIX}${day}`;

/** What was stored, or null: a line of 200 characters at most, a mood of 1 to 5. */
export function parseCloseDraft(raw: string | null): CloseDraft | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return null;
    const { note, mood } = v as { note?: unknown; mood?: unknown };
    const out: CloseDraft = {
      note: typeof note === "string" ? note.slice(0, 200) : "",
      mood: typeof mood === "number" && Number.isInteger(mood) && mood >= 1 && mood <= 5 ? mood : null,
    };
    return out.note || out.mood != null ? out : null;
  } catch {
    return null;
  }
}

export function readCloseDraft(day: DayKey): CloseDraft | null {
  try {
    return parseCloseDraft(window.localStorage.getItem(closeDraftKey(day)));
  } catch {
    return null;
  }
}

/** Keeps the draft; with nothing in it, forgets it. An earlier day's is dropped: its day can't be closed any more. */
export function writeCloseDraft(day: DayKey, d: CloseDraft): void {
  try {
    const store = window.localStorage;
    for (let i = store.length - 1; i >= 0; i--) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX) && k < closeDraftKey(day)) store.removeItem(k);
    }
    if (d.note.trim() || d.mood != null) store.setItem(closeDraftKey(day), JSON.stringify(d));
    else store.removeItem(closeDraftKey(day));
  } catch {
    // No storage: the line lives in state for this tab only.
  }
}

const NOTHING: CloseDraft = { note: "", mood: null };

/** The line and mood on the screen, and the way to change them. When the board moves to a new day they become that day's own, or empty. */
export function useCloseDraft(day: DayKey): [CloseDraft, (next: CloseDraft) => void] {
  const [draft, setDraft] = useState(NOTHING);
  useEffect(() => {
    // Storage is read only after mount, so the server and the first client render agree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDraft(readCloseDraft(day) ?? NOTHING);
  }, [day]);
  return [
    draft,
    (next) => {
      setDraft(next);
      writeCloseDraft(day, next);
    },
  ];
}
