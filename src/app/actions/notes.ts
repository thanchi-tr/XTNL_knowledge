"use server";

import { NOTE_GONE, NO_FIELD_MESSAGE, fileNote, validDraftId } from "@/lib/idea-filing";
import type { NoteWait } from "@/lib/note-card";
import { getCurrentUserId } from "@/lib/user";

/** What a note is still missing before it can be a card. */
const NEEDS: Record<NoteWait, string> = {
  question: "Add your answer first.",
  link: "A link alone has nothing to recall. Add a line about it.",
  short: "Add a word or two first.",
  answer: "These words only name something. Add your answer first.",
};

/**
 * [Make a card] on a note: files it now, whatever NOTE_FILING_LIVE says (the
 * tap is the consent). A second tap, or a second tab, finds the card the
 * first one made. No language model is asked. Never throws.
 */
export async function makeCardFromNote(
  noteId: string
): Promise<{ ok: true; value: { kind: "card" | "attached"; ideaId: string; cards?: number } } | { ok: false; error: string }> {
  const id = validDraftId(noteId);
  if (!id) return { ok: false, error: NOTE_GONE.message };
  const res = await fileNote(getCurrentUserId(), id);
  switch (res.status) {
    case "card":
      return { ok: true, value: { kind: "card", ideaId: res.ideaId, ...(res.cards ? { cards: res.cards } : {}) } };
    case "attached":
      return { ok: true, value: { kind: "attached", ideaId: res.ideaId } };
    case "waiting":
      return { ok: false, error: NEEDS[res.why] };
    case "error":
      if (res.message === NOTE_GONE.message) return { ok: false, error: res.message };
      if (res.message.startsWith(NO_FIELD_MESSAGE)) return { ok: false, error: `${NO_FIELD_MESSAGE}.` };
      return { ok: false, error: "The card wasn't made. Your note is still here. Try again in a minute." };
  }
}
