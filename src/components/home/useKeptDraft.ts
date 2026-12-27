"use client";

/**
 * What is typed in a form that is not saved yet, kept on this device: it survives a failed save, a closed sheet, a
 * reload and leaving the page. The form clears it once the server has saved it.
 *
 *   const draft = useKeptDraft("attestation", "", isText);
 *   draft.value · draft.set(next) · draft.clear(next?) after a save · draft.kept: this text was typed on an earlier visit
 *
 * The first render is always the blank form (the server has no storage); the kept text comes in right after it. Storage
 * is a convenience: when it is off or full the form still works. `keep` false keeps nothing (an edit form).
 */
import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "xtnl:draft:";

export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function deviceStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The kept draft, or null: none, unreadable, or not this form's shape. */
export function readKept<T>(storage: DraftStorage | null, key: string, valid: (v: unknown) => v is T): T | null {
  try {
    const raw = storage?.getItem(PREFIX + key);
    if (raw == null) return null;
    const v: unknown = JSON.parse(raw);
    return valid(v) ? v : null;
  } catch {
    return null;
  }
}

/** Keeps a draft; one equal to the blank form is removed, never kept. */
export function writeKept<T>(storage: DraftStorage | null, key: string, value: T, blank: T): void {
  try {
    const text = JSON.stringify(value);
    if (text === JSON.stringify(blank)) storage?.removeItem(PREFIX + key);
    else storage?.setItem(PREFIX + key, text);
  } catch {
    // Storage off or full: the text is still on screen.
  }
}

export const isText = (v: unknown): v is string => typeof v === "string";

/** A flat record of strings with the blank form's own keys. */
export const isFormOf =
  <T extends Record<string, string>>(blank: T) =>
  (v: unknown): v is T =>
    typeof v === "object" && v !== null && Object.keys(blank).every((k) => typeof (v as Record<string, unknown>)[k] === "string");

export interface KeptDraft<T> {
  value: T;
  set: (next: T) => void;
  /** Saved, or thrown away by the user: nothing is kept, and the form shows `next` (blank by default). */
  clear: (next?: T) => void;
  /** The text came back from an earlier visit, and it is not saved. */
  kept: boolean;
}

export function useKeptDraft<T>(key: string, blank: T, valid: (v: unknown) => v is T, keep = true): KeptDraft<T> {
  const [value, setValue] = useState(blank);
  const [kept, setKept] = useState(false);
  const read = useRef(false);
  useEffect(() => {
    if (!keep || read.current) return;
    read.current = true;
    const stored = readKept(deviceStorage(), key, valid);
    if (stored === null) return;
    // The device's storage is an external system, read once after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(stored);
    setKept(true);
  }, [key, valid, keep]);
  const set = useCallback(
    (next: T) => {
      setValue(next);
      if (keep) writeKept(deviceStorage(), key, next, blank);
    },
    [key, blank, keep]
  );
  const clear = useCallback(
    (next: T = blank) => {
      setValue(next);
      setKept(false);
      if (keep) writeKept(deviceStorage(), key, blank, blank);
    },
    [key, blank, keep]
  );
  return { value, set, clear, kept };
}
