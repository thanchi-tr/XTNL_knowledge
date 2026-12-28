/**
 * The idea being split, kept on this device until its cards are saved (SplitIdea.tsx): the text and what was changed in
 * the preview. One per note (/add?draft=) and one for everything else, so opening a note never writes over an
 * unfinished idea. Every read and write fails soft: with storage blocked the page still works, unsaved.
 */
import { parseJson, readRaw, storeOf, type HandoffEnv, type IdeaHandoff } from "./idea-handoff";
import { editsOfStored, retype, type SplitEdit } from "./idea-split";

export const SPLIT_DRAFT_KEY = "xtnl:add:split";
/** Far above what a person types in one go; past it the last copy that fitted stays. */
const MAX_CHARS = 400_000;

export interface SplitDraft {
  text: string;
  edits: SplitEdit[];
  /** The capture sheet's line this began as: cleared there once its cards are saved. */
  sheetText: string | null;
  /** Where the rest of the idea went, while some of its cards are still here: they go there too. */
  place?: { fieldId: string; domainId: string } | null;
}

export const splitDraftKey = (noteId?: string | null) => (noteId ? `${SPLIT_DRAFT_KEY}:${noteId}` : SPLIT_DRAFT_KEY);

export function readSplitDraft(noteId?: string | null, env?: HandoffEnv): SplitDraft | null {
  const v = parseJson(readRaw(storeOf(env, "local"), splitDraftKey(noteId)));
  if (!v || typeof v !== "object" || (v as { v?: unknown }).v !== 1) return null;
  const d = v as Record<string, unknown>;
  if (typeof d.text !== "string") return null;
  const edits = editsOfStored(d.edits);
  const p = d.place as { fieldId?: unknown; domainId?: unknown } | null | undefined;
  const place = p && typeof p.fieldId === "string" && typeof p.domainId === "string" ? { fieldId: p.fieldId, domainId: p.domainId } : null;
  return d.text.trim() || edits.length > 0 ? { text: d.text, edits, sheetText: typeof d.sheetText === "string" && d.sheetText ? d.sheetText : null, place } : null;
}

/** Stores it, or removes it when nothing is left to keep. */
export function writeSplitDraft(d: SplitDraft, noteId?: string | null, env?: HandoffEnv): void {
  const store = storeOf(env, "local");
  try {
    if (!d.text.trim() && d.edits.length === 0) store?.removeItem(splitDraftKey(noteId));
    else {
      const json = JSON.stringify({ v: 1, at: env?.now ?? Date.now(), text: d.text, edits: d.edits, sheetText: d.sheetText ?? undefined, place: d.place ?? undefined });
      if (json.length <= MAX_CHARS) store?.setItem(splitDraftKey(noteId), json);
    }
  } catch {
    /* full or blocked: it lives in the page only */
  }
}

/** Notes whose split was left unfinished on this device, `except` the one that is open. */
export function unfinishedSplits(except?: string | null, env?: HandoffEnv): string[] {
  const store = storeOf(env, "local") as Storage | null | undefined;
  const ids: string[] = [];
  try {
    for (let i = 0; store && i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(`${SPLIT_DRAFT_KEY}:`)) ids.push(key.slice(SPLIT_DRAFT_KEY.length + 1));
    }
  } catch {
    return [];
  }
  return ids.filter((id) => id !== except && readSplitDraft(id, env));
}

/** More text under a draft, a blank line between: nothing in one is read as part of the other. */
export function joinDraft(d: SplitDraft, more: Pick<SplitDraft, "text" | "edits">): SplitDraft {
  const text = [d.text.trimEnd(), more.text.trim()].filter(Boolean).join("\n\n");
  const edits = retype(d.edits, d.text, text);
  // The same sentence can be unfinished in both: two rows, two ids.
  const ids = new Set(edits.map((e) => e.id));
  for (const e of retype(more.edits, d.text, text)) {
    let id = e.id;
    while (ids.has(id)) id += "+";
    ids.add(id);
    edits.push(id === e.id ? e : { ...e, id });
  }
  return { ...d, text, edits };
}

/** A line carried from the capture sheet joins what was unfinished here, on a line of its own. */
export function withHandoff(d: SplitDraft | null, h: Pick<IdeaHandoff, "question" | "answer" | "sheetText">): SplitDraft {
  const line = [h.question, h.answer].filter(Boolean).join(" :: ");
  const had = d ?? { text: "", edits: [], sheetText: null };
  // Opened twice from the same line, it is there already.
  if (had.text.split("\n").some((l) => l.trim() === line)) return { ...had, sheetText: h.sheetText };
  return { ...joinDraft(had, { text: line, edits: [] }), sheetText: h.sheetText };
}
