/**
 * A server action called from the page, with a lost connection turned into an answer. An action that throws inside a
 * transition replaces the whole screen with the error page, and whatever was typed goes with it: call it through this.
 */
export const UNREACHABLE = "Couldn't reach the server. Check the connection and try again.";

export interface Unreached {
  ok: false;
  error: string;
  /** True only here: the answer never came, so the save may or may not have happened. */
  unreached: true;
}

/** The action's own answer, or a plain "couldn't reach the server" one. Never throws, except for Next's own redirects. */
export async function reach<T>(call: () => Promise<T>, error: string = UNREACHABLE): Promise<T | Unreached> {
  try {
    return await call();
  } catch (e) {
    if (isRouterSignal(e)) throw e;
    return { ok: false, error, unreached: true };
  }
}

/** redirect() and notFound() travel as thrown errors whose digest starts with NEXT_: they belong to the router. */
export function isRouterSignal(e: unknown): boolean {
  return typeof e === "object" && e !== null && "digest" in e && typeof e.digest === "string" && e.digest.startsWith("NEXT_");
}
