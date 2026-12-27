// Is this error "the database can't be reached", as opposed to a refusal or a bug? Pure.
// A line caught by this is kept and retried; anything else is a real failure.

const UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

const UNAVAILABLE_MESSAGE =
  /can't reach database|tenant or user not found|econnrefused|enotfound|etimedout|connection (closed|terminated|reset)|timed? ?out/i;

export function isDbUnavailable(err: unknown): boolean {
  if (typeof err === "string") return UNAVAILABLE_MESSAGE.test(err);
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; errorCode?: unknown; name?: unknown; message?: unknown; cause?: unknown };
  if (e.name === "PrismaClientInitializationError") return true;
  if (typeof e.code === "string" && (UNAVAILABLE_CODES.has(e.code) || UNAVAILABLE_MESSAGE.test(e.code))) return true;
  if (typeof e.errorCode === "string" && UNAVAILABLE_CODES.has(e.errorCode)) return true;
  if (typeof e.message === "string" && UNAVAILABLE_MESSAGE.test(e.message)) return true;
  // A driver adapter wraps the socket error; one level down is where it sits.
  return e.cause !== undefined && e.cause !== err && isDbUnavailable(e.cause);
}

/** What the capture sheet hears when the database could not be reached: the line is queued and sends itself again. */
export const UNAVAILABLE_LINE = "The database can't be reached. Your line is kept and saves itself.";

/** A save that threw, as a reply: 'unavailable' when the database could not be reached, else the caller's own line. */
export function saveFailureOf(err: unknown, line: string): { ok: false; error: string; code?: "unavailable" } {
  return isDbUnavailable(err) ? { ok: false, error: UNAVAILABLE_LINE, code: "unavailable" } : { ok: false, error: line };
}
