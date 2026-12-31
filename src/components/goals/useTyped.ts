"use client";

/**
 * What is being typed about a goal, kept on this device until it is saved or cancelled: leaving the page, a reload or a
 * lost connection doesn't lose it. One localStorage entry per form ("xtnl:goal:own", "xtnl:goal:new",
 * "xtnl:goal:<id>:own", "xtnl:goal:<id>:change", "xtnl:goal:<id>:words", "xtnl:goal:<id>:answers", "xtnl:goal:<id>:field"), holding only what differs from what the form began with: a field
 * nobody touched follows the saved goal. Storage that is missing, throws or holds something else reads as nothing kept.
 */
import { useCallback, useEffect, useState } from "react";
import { parseJson, readRaw, storeOf, type HandoffEnv } from "@/lib/idea-handoff";
import { useHydrated } from "@/components/library/useHydrated";

export type Typed = Record<string, string>;

const KEPT_MAX = 20_000;

export function readTyped(key: string, env?: HandoffEnv): Typed | null {
  const v = parseJson(readRaw(storeOf(env, "local"), key));
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const kept = Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string");
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}

const changedOf = (v: Typed, start: Typed): Typed => Object.fromEntries(Object.entries(v).filter(([k, x]) => x.trim() !== (start[k] ?? "").trim()));

/** Keeps what `v` says that `start` doesn't, or removes the entry when that is nothing. */
export function writeTyped(key: string, v: Typed, start: Typed, env?: HandoffEnv): void {
  try {
    const changed = changedOf(v, start);
    const store = storeOf(env, "local");
    const json = JSON.stringify(changed);
    if (Object.keys(changed).length === 0) store?.removeItem(key);
    else if (json.length <= KEPT_MAX) store?.setItem(key, json);
  } catch {
    // No storage: it is only on the screen.
  }
}

/** Drops one field of what is kept: the form is about to open with a newer value for it, which a kept one would cover. */
export function forgetTyped(key: string, field: string, env?: HandoffEnv): void {
  const kept = readTyped(key, env);
  if (kept) writeTyped(key, { ...kept, [field]: "" }, {}, env);
}

export function useTyped(key: string, initial: Typed): { v: Typed; set: (k: string, value: string) => void; back: boolean; clear: () => void } {
  const [start] = useState(initial);
  const [v, setV] = useState(initial);
  /** Something kept was put back. */
  const [back, setBack] = useState(false);
  // Looked for once the page has hydrated: the server has no storage, and the first render must match its.
  const [looked, setLooked] = useState(false);
  const hydrated = useHydrated();
  if (hydrated && !looked) {
    setLooked(true);
    const kept = readTyped(key);
    if (kept && Object.keys(changedOf(kept, start)).length > 0) {
      setV({ ...start, ...kept });
      setBack(true);
    }
  }
  useEffect(() => {
    if (looked) writeTyped(key, v, start);
  }, [looked, key, v, start]);
  return {
    v,
    set: useCallback((k: string, value: string) => setV((x) => ({ ...x, [k]: value })), []),
    back,
    clear: useCallback(() => writeTyped(key, start, start), [key, start]),
  };
}
