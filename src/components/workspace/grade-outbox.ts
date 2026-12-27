/**
 * The ratings on their way to the server (pure; scripts/review-check.ts runs it). A rating is stored on the device at
 * once and held for a few seconds, so Undo costs nothing; then it is sent, one at a time and in order, until a reply
 * says it landed or was already there. use-grade-outbox.ts gives it a clock, storage and a server.
 */
export type SelfGrade = "got" | "not-yet";

export interface Grade {
  /** The rating's own key: it lands once on the ledger, however often it is sent. */
  key: string;
  ideaId: string;
  self: SelfGrade;
  /** Epoch ms it was given. */
  at: number;
  /** Not sent yet: Undo can still drop it. */
  held: boolean;
  /** Sends that got no usable reply. */
  tries: number;
}

export interface OutboxState {
  items: readonly Grade[];
  /** Sends in a row without a usable reply (0: the last one landed). */
  fails: number;
  /** Nothing is sent before this. */
  waitUntil: number;
}

export const HOLD_MS = 4000;
/** The wait after the first, second and every later send that got no reply. */
export const RETRY_MS = [2000, 10_000, 60_000] as const;
/** A rating that keeps being refused steps behind the others after this many tries, so it can't block them. */
const STUCK_TRIES = 3;

export const EMPTY_OUTBOX: OutboxState = { items: [], fails: 0, waitUntil: 0 };

export type OutboxAction =
  /** A rating. `hold: false` for the last card of a run: it goes at once. */
  | { type: "rate"; grade: Pick<Grade, "key" | "ideaId" | "self">; now: number; hold: boolean }
  /** The next rating, the timer, the page going away, or the run ending. */
  | { type: "release" }
  | { type: "undo" }
  /** The server answered for this key: saved now, saved before, or nothing left to save. */
  | { type: "settled"; key: string }
  | { type: "unavailable"; key: string; now: number }
  /** Back online, or back on screen: try again now. */
  | { type: "wake" }
  /** What an earlier page left on this device. */
  | { type: "load"; items: readonly Grade[] };

const released = (items: readonly Grade[]): Grade[] => items.map((g) => (g.held ? { ...g, held: false } : g));

export function outboxReduce(s: OutboxState, a: OutboxAction): OutboxState {
  switch (a.type) {
    case "rate":
      return { ...s, items: [...released(s.items), { ...a.grade, at: a.now, held: a.hold, tries: 0 }] };
    case "release":
      return s.items.some((g) => g.held) ? { ...s, items: released(s.items) } : s;
    case "undo":
      return s.items.some((g) => g.held) ? { ...s, items: s.items.filter((g) => !g.held) } : s;
    case "settled":
      return { items: s.items.filter((g) => g.key !== a.key), fails: 0, waitUntil: 0 };
    case "unavailable":
      return {
        items: s.items.map((g) => (g.key === a.key ? { ...g, tries: g.tries + 1 } : g)),
        fails: s.fails + 1,
        waitUntil: a.now + RETRY_MS[Math.min(s.fails, RETRY_MS.length - 1)],
      };
    case "wake":
      return s.waitUntil === 0 ? s : { ...s, waitUntil: 0 };
    case "load": {
      const have = new Set(s.items.map((g) => g.key));
      const left = released(a.items).filter((g) => !have.has(g.key));
      return left.length > 0 ? { ...s, items: [...left, ...s.items] } : s;
    }
  }
}

/** The rating Undo would drop, or null. */
export function heldOf(s: OutboxState): Grade | null {
  return s.items.find((g) => g.held) ?? null;
}

/** Ratings let go and not yet confirmed. */
export function waitingOf(s: OutboxState): number {
  return s.items.filter((g) => !g.held).length;
}

/** The rating to send next, or null: none is let go, or a retry is not due yet. One idea's ratings never overtake. */
export function nextToSend(s: OutboxState, now: number): Grade | null {
  if (now < s.waitUntil) return null;
  const open = s.items.filter((g, i) => !g.held && !s.items.slice(0, i).some((p) => p.ideaId === g.ideaId));
  const least = Math.min(...open.map((g) => g.tries));
  return open.find((g) => g.tries < least + STUCK_TRIES) ?? null;
}

/**
 * Whether one idea's ratings are saved, so an answer checked next can't overtake them: true, none is left; false, the
 * last send found no server; null, still on their way.
 */
export function landedOf(s: OutboxState, ideaId: string): boolean | null {
  if (!s.items.some((g) => g.ideaId === ideaId)) return true;
  return s.waitUntil > 0 ? false : null;
}

/** The stored outbox, read back: anything that isn't a rating is dropped. */
export function parseOutbox(raw: string | null): Grade[] {
  if (!raw) return [];
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((r: Partial<Grade> | null) =>
      r && typeof r.key === "string" && typeof r.ideaId === "string" && (r.self === "got" || r.self === "not-yet")
        ? [{ key: r.key, ideaId: r.ideaId, self: r.self, at: Number(r.at) || 0, held: r.held === true, tries: 0 }]
        : []
    );
  } catch {
    return [];
  }
}

/** "3 answers waiting to save. They send themselves." */
export function waitingLine(n: number): string {
  return n === 1 ? "1 answer waiting to save. It sends itself." : `${n} answers waiting to save. They send themselves.`;
}
