/**
 * What was typed into a work sheet and not saved, kept on this device (localStorage) so a reload, the phone's Back or a
 * failed save never loses it. Pure over a storage it is handed; WorkDraft.tsx is the hook and the note over the form.
 *
 *   - only the fields that differ from what the sheet started with are kept, so a restored draft sits over the newest
 *     saved values and nothing untouched is ever written back;
 *   - a draft is never shown as saved: the sheet says it holds what was typed last time;
 *   - once a save was tried, the new row's id is kept with it (work-once.ts), so trying again after a reload never adds
 *     the same thing twice;
 *   - it goes once the save is confirmed, on Cancel and on "Start again", and by itself after DRAFT_KEEP_MS.
 */
import { onceIdOf } from "@/lib/work-once";

export const DRAFT_PREFIX = "xtnl:work:draft:";
export const DRAFT_KEEP_MS = 7 * 86_400_000;

type Fields = object;
/** A field's own test, for one whose value is not plain text or a yes/no (a stage, a picked customer). */
export type DraftChecks<T extends Fields> = Partial<Record<keyof T, (value: unknown) => boolean>>;

export interface DraftRules<T extends Fields> {
  checks?: DraftChecks<T>;
  /** Fields that only make sense together: when one changed, all are kept. */
  together?: readonly (readonly (keyof T)[])[];
  /** Fields that are no draft on their own (a fold opened, a note about the others). */
  quiet?: readonly (keyof T)[];
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The fields that differ from the start, with the ones that go with them; {} when nothing worth keeping changed. */
export function draftChanges<T extends Fields>(start: T, value: T, rules: DraftRules<T> = {}): Partial<T> {
  const keys = new Set((Object.keys(start) as (keyof T)[]).filter((k) => !same(start[k], value[k])));
  if (![...keys].some((k) => !rules.quiet?.includes(k))) return {};
  for (const group of rules.together ?? []) if (group.some((k) => keys.has(k))) for (const k of group) keys.add(k);
  const out: Partial<T> = {};
  for (const k of keys) out[k] = value[k];
  return out;
}

function fits(start: unknown, value: unknown): boolean {
  return (typeof value === "string" || typeof value === "boolean") && typeof value === typeof start;
}

/** The start with the kept fields over it: unknown fields and values of the wrong kind are left out. */
export function mergeDraft<T extends Fields>(start: T, changed: unknown, rules: DraftRules<T> = {}): T {
  if (!changed || typeof changed !== "object" || Array.isArray(changed)) return start;
  const from = changed as Record<string, unknown>;
  const out = { ...start };
  for (const k of Object.keys(start) as (keyof T & string)[]) {
    if (!Object.hasOwn(from, k)) continue;
    const check = rules.checks?.[k];
    if (check ? check(from[k]) : fits(start[k], from[k])) out[k] = from[k] as T[typeof k];
  }
  return out;
}

/** The draft under `key` over `start`, or null when there is none (or it holds nothing different, or it is too old). */
export function readDraft<T extends Fields>(store: Store, key: string, start: T, now: number, rules: DraftRules<T> = {}): T | null {
  try {
    const raw = store.getItem(DRAFT_PREFIX + key);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { at?: unknown; changed?: unknown } | null;
    if (!kept || typeof kept.at !== "number" || now - kept.at > DRAFT_KEEP_MS) {
      store.removeItem(DRAFT_PREFIX + key);
      return null;
    }
    const value = mergeDraft(start, kept.changed, rules);
    return Object.keys(draftChanges(start, value, rules)).length > 0 ? value : null;
  } catch {
    return null;
  }
}

/** The new row's id the draft's own save was tried with, or null. */
export function draftRowId(store: Store, key: string): string | null {
  try {
    return onceIdOf((JSON.parse(store.getItem(DRAFT_PREFIX + key) ?? "null") as { row?: unknown } | null)?.row);
  } catch {
    return null;
  }
}

/** Keeps what differs from the start (and the new row's id, once a save was tried); nothing different removes the draft. */
export function writeDraft<T extends Fields>(store: Store, key: string, start: T, value: T, now: number, rules: DraftRules<T> = {}, row: string | null = null): void {
  try {
    const changed = draftChanges(start, value, rules);
    if (Object.keys(changed).length === 0) store.removeItem(DRAFT_PREFIX + key);
    else store.setItem(DRAFT_PREFIX + key, JSON.stringify(row ? { at: now, changed, row } : { at: now, changed }));
  } catch {
    /* storage full or blocked: the sheet still works, the text is just not kept past a reload */
  }
}

export function dropDraft(store: Store, key: string): void {
  try {
    store.removeItem(DRAFT_PREFIX + key);
  } catch {
    /* nothing kept, nothing to drop */
  }
}

/** Removes every work draft past its time (an abandoned sheet is never opened again to do it). */
export function pruneDrafts(store: Store, now: number): void {
  try {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => k !== null && k.startsWith(DRAFT_PREFIX));
    for (const k of keys) {
      let at: unknown = null;
      try {
        at = (JSON.parse(store.getItem(k) ?? "null") as { at?: unknown } | null)?.at;
      } catch {
        /* unreadable: goes */
      }
      if (typeof at !== "number" || now - at > DRAFT_KEEP_MS) store.removeItem(k);
    }
  } catch {
    /* storage blocked */
  }
}

/** A picked customer or collection as a draft holds it: an id and the words that name it. */
export function isRef(value: unknown, words: readonly string[]): boolean {
  if (value === null) return true;
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return ["id", ...words].every((k) => typeof v[k] === "string");
}
