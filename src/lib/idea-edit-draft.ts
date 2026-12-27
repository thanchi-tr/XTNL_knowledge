/**
 * An edit of a card that isn't saved yet, kept on this device by card (the editor in components/library/IdeaDetail.tsx).
 * Closing the sheet, a reload or a closed tab leaves it here, and opening the card again brings the editor back with it.
 * Saved, cancelled or deleted, it goes. It keeps the card as it was when the edit began, so only the fields changed here
 * come back, over the card as it is now.
 *
 *   readEditDraft(ideaId)          the kept edit, or null
 *   writeEditDraft(ideaId, draft)  keeps it (one per card)
 *   clearEditDraft(ideaId)         forgets it
 *   isEdited(now, stored)          whether the fields say anything the stored card doesn't
 *   carryEdit(now, start, card)    what was changed since `start`, over `card`
 *
 * Every storage touch is guarded: no storage, a store that throws or a malformed entry reads as nothing kept.
 */
import { addContentKey, addContentOfStored, parseJson, readRaw, storeOf, type AddContentState, type HandoffEnv } from "./idea-handoff";
import { contentOfAddState, switchEditFormat } from "./idea-edit";

/** localStorage key: a JSON array, the newest last. */
export const EDIT_DRAFTS_KEY = "xtnl:edit:drafts";
/** Far more cards than a person leaves half edited; past it the oldest goes. */
export const EDIT_DRAFTS_MAX = 40;

const COLLECTIONS = ["BOOK", "ACTIONABLE", "PROPOSAL"] as const;

/** A stored card as the editor's fields, its other wordings aside. */
export interface StoredCard {
  state: AddContentState;
  collection: (typeof COLLECTIONS)[number];
  label: string;
}

export interface EditFields extends StoredCard {
  /** Whether the other wordings were changed: if not, the stored list is the one to show, not the one in `state`. */
  wordings: boolean;
}

export interface EditDraft extends EditFields {
  /** The card as it was stored when the edit began. */
  start: StoredCard;
}

interface Kept extends EditDraft {
  id: string;
}

function cardOf(v: unknown): StoredCard | null {
  if (!v || typeof v !== "object") return null;
  const k = v as Record<string, unknown>;
  const state = addContentOfStored(k.state);
  const collection = COLLECTIONS.find((c) => c === k.collection);
  return state && collection && typeof k.label === "string" ? { state, collection, label: k.label } : null;
}

function keptOf(v: unknown): Kept | null {
  const card = cardOf(v);
  if (!card) return null;
  const k = v as Record<string, unknown>;
  const start = cardOf(k.start);
  if (k.v !== 1 || !start || typeof k.id !== "string" || !k.id) return null;
  return { id: k.id, ...card, wordings: k.wordings === true, start };
}

function readAll(env?: HandoffEnv): Kept[] {
  const v = parseJson(readRaw(storeOf(env, "local"), EDIT_DRAFTS_KEY));
  return Array.isArray(v) ? v.flatMap((x) => keptOf(x) ?? []) : [];
}

function writeAll(list: Kept[], env?: HandoffEnv): boolean {
  const store = storeOf(env, "local");
  if (!store) return false;
  try {
    if (list.length === 0) store.removeItem(EDIT_DRAFTS_KEY);
    else store.setItem(EDIT_DRAFTS_KEY, JSON.stringify(list.slice(-EDIT_DRAFTS_MAX).map((k) => ({ v: 1, ...k }))));
    return true;
  } catch {
    return false;
  }
}

export function readEditDraft(ideaId: string, env?: HandoffEnv): EditDraft | null {
  const kept = readAll(env).find((k) => k.id === ideaId);
  return kept ? { state: kept.state, collection: kept.collection, label: kept.label, wordings: kept.wordings, start: kept.start } : null;
}

/** True when it was kept. */
export function writeEditDraft(ideaId: string, draft: EditDraft, env?: HandoffEnv): boolean {
  return writeAll([...readAll(env).filter((k) => k.id !== ideaId), { id: ideaId, ...draft }], env);
}

export function clearEditDraft(ideaId: string, env?: HandoffEnv): void {
  const all = readAll(env);
  if (all.some((k) => k.id === ideaId)) writeAll(all.filter((k) => k.id !== ideaId), env);
}

/** The same card by its content when both are complete (a format tried and put back changes nothing), else by its fields. */
function sameState(a: AddContentState, b: AddContentState): boolean {
  const x = contentOfAddState(a);
  const y = contentOfAddState(b);
  return x && y ? JSON.stringify(x) === JSON.stringify(y) : addContentKey({ ...a, variants: [] }) === addContentKey({ ...b, variants: [] });
}

export function isEdited(now: EditFields, stored: StoredCard): boolean {
  return now.wordings || now.collection !== stored.collection || now.label !== stored.label || !sameState(now.state, stored.state);
}

/**
 * The fields changed since `start`, over `card` (the card as it is stored now); every other field follows the card. A
 * change is read in the format it was made in, so a card whose format changed meanwhile is carried into that one first
 * (and what a format change only copied across counts as no change). The options and the right one go together.
 */
export function carryEdit(now: EditFields, start: StoredCard, card: StoredCard): EditFields {
  const from = switchEditFormat(start.state, now.state.type);
  const changed = (Object.keys(from) as (keyof AddContentState)[]).filter((k) => k !== "type" && k !== "variants" && JSON.stringify(now.state[k]) !== JSON.stringify(from[k]));
  if (changed.includes("options") || changed.includes("correctIndex")) changed.push("options", "correctIndex");
  const state = changed.length > 0 || now.state.type !== start.state.type ? switchEditFormat(card.state, now.state.type) : card.state;
  return {
    state: { ...state, ...Object.fromEntries(changed.map((k) => [k, now.state[k]])), variants: now.state.variants },
    collection: now.collection !== start.collection ? now.collection : card.collection,
    label: now.label !== start.label ? now.label : card.label,
    wordings: now.wordings,
  };
}
