/**
 * A new row is added once, however often its save is sent. When the connection drops after the server has saved, the
 * sheet can't know it and says so, and the next tap sends the same thing again: with an id made by the sheet, that
 * second try finds the row already there and brings it up to date instead of adding another.
 *
 *   newRowId()     the sheet's id for the row it adds (browser), one per opening (WorkDraft.tsx rowId)
 *   onceIdOf(raw)  the id as the server takes it: exactly that shape, else null (the database then makes its own)
 *   addOnce(…)     add under the id; it is taken: `again`, the edit of that row, with the same checks as any edit
 *
 * Pure: the sheets and the cores (*-server.ts) both import it.
 */
const ID = /^w[0-9a-f]{32}$/;

/** getRandomValues, not randomUUID: it also works on a plain http address (the phone against a dev machine). */
export function newRowId(): string {
  return `w${Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function onceIdOf(raw: unknown): string | null {
  return typeof raw === "string" && ID.test(raw) ? raw : null;
}

/** A unique key already in use (Prisma's P2002). */
export function isTaken(err: unknown): boolean {
  return !!err && typeof err === "object" && (err as { code?: unknown }).code === "P2002";
}

export async function addOnce<T>(id: string | null, add: () => Promise<T>, again: (id: string) => Promise<T>): Promise<T> {
  try {
    return await add();
  } catch (err) {
    if (id && isTaken(err)) return again(id);
    throw err;
  }
}
