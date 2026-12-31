import type { DayKey } from "@/lib/life-day";
import type { OlderCursor, OlderPage, PauseLength } from "@/lib/mind";
import type { LoggedCheck, MindResult } from "@/lib/mind-server";
import type { CheckAnswer } from "@/lib/quotes";
import type { LogCheckInput, MindActionOptions } from "@/app/actions/mind";

/**
 * The check-in's writes (and its one read on a tap, "Show older"), passed in by the page (the server actions in
 * src/app/actions/mind.ts, and actions/quotes.ts for the save that is answered) or by a fixture (/dev/style/train), so no Mind component imports a server module itself.
 * Type-only imports: nothing here reaches the client bundle, the database or anything that reaches Gemini.
 */
export interface MindActions {
  /** Saves one, and brings back what helps (actions/quotes.ts checkUp). No answer: only the save. */
  logCheck: (input: LogCheckInput, opts?: MindActionOptions) => Promise<MindResult<LoggedUp>>;
  /** A quote on screen kept, let go, or shown. */
  markQuote: (key: string, deed: "seen" | "keep" | "unkeep") => Promise<MindResult<null>>;
  deleteCheck: (id: string, opts?: MindActionOptions) => Promise<MindResult<{ deleted: number }>>;
  deleteAllChecks: (opts?: MindActionOptions) => Promise<MindResult<{ deleted: number }>>;
  pauseChecks: (length: PauseLength | null, opts?: MindActionOptions) => Promise<MindResult<{ pausedUntil: DayKey | null }>>;
  dismissLowPattern: (opts?: MindActionOptions) => Promise<MindResult<{ lowSeenAt: string }>>;
  /** One page of the check-ins before the 14-day list, newest first, strictly before `before` (null: the first page). */
  loadOlderChecks: (before: OlderCursor | null) => Promise<MindResult<OlderPage>>;
}

/** A check-in just saved, with the quote or the people to talk to that answer it (null: nothing fits). */
export type LoggedUp = LoggedCheck & { answer?: CheckAnswer | null };

/** What the sheet and the Today strip need: log one, take it back (the receipt's Undo), and the taps on what came back. */
export type CheckInActions = Pick<MindActions, "logCheck" | "deleteCheck" | "markQuote" | "dismissLowPattern">;

/** `refresh: true` re-renders the route in the action's own response (Body › Mind sets it; Today shows no value, so it doesn't). */
export const REFRESH: MindActionOptions = { refresh: true };

export type { LoggedCheck, MindResult };
