/**
 * The Brain's reads beside the Library tree (server only). Each fails soft and is logged: the Library still opens
 * without them, only a search reads less.
 *
 *   loadSearchExtras()     idea id → its added notes and other wordings, joined (LibraryIdea.extra)
 *   loadNotes(userId)      the thoughts still kept as notes (open IDEA_DRAFT rows), newest first
 */
import { prisma } from "./prisma";
import { cached } from "./cache";
import { isMissingVariantTable } from "./idea-variants-server";
import { NO_CARD_TRIES } from "./idea-filing";
import { noteTextOf } from "./note-card";
import type { BrainNote } from "@/components/library/library-model";

export const NOTES_MAX = 300;

async function wordings(): Promise<{ ideaId: string; prompt: string }[]> {
  try {
    return await prisma.ideaVariant.findMany({ select: { ideaId: true, prompt: true } });
  } catch (err) {
    if (!isMissingVariantTable(err)) console.error("Brain: the other wordings failed to load; search reads without them.", err);
    return [];
  }
}

async function additions(): Promise<{ ideaId: string; payload: string }[]> {
  try {
    return await prisma.ideaEnrichment.findMany({ orderBy: { createdAt: "asc" }, select: { ideaId: true, payload: true } });
  } catch (err) {
    console.error("Brain: the added notes failed to load; search reads without them.", err);
    return [];
  }
}

export async function loadSearchExtras(): Promise<Map<string, string>> {
  return cached("brain:extras", ["ideas"], async () => {
    const [added, other] = await Promise.all([additions(), wordings()]);
    const out = new Map<string, string>();
    const add = (id: string, text: string) => out.set(id, out.has(id) ? `${out.get(id)}\n${text}` : text);
    for (const r of added) add(r.ideaId, r.payload);
    for (const r of other) add(r.ideaId, r.prompt);
    return out;
  });
}

/** The columns a note's words are read from (note-card.ts noteTextOf). */
export const NOTE_SELECT = { id: true, title: true, normTitle: true, note: true, rawText: true, createdAt: true, gradeAttempts: true } as const;

export async function loadNotes(userId: string): Promise<BrainNote[]> {
  try {
    return await cached(`brain:notes:${userId}`, ["life", "ideas"], async () => {
      const rows = await prisma.taskTemplate.findMany({
        where: { userId, kind: "IDEA_DRAFT", archivedAt: null },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: NOTES_MAX,
        select: NOTE_SELECT,
      });
      return rows.map((r) => ({ id: r.id, text: noteTextOf(r), createdAt: r.createdAt.getTime(), ...(r.gradeAttempts >= NO_CARD_TRIES ? { stuck: true } : {}) }));
    });
  } catch (err) {
    console.error("Brain: the notes failed to load.", err);
    return [];
  }
}

/** One open note for its page, or null. Throws when the database can't be reached, so the page never says "gone" by mistake. */
export async function loadNote(userId: string, id: string): Promise<BrainNote | null> {
  const row = await prisma.taskTemplate.findFirst({ where: { id, userId, kind: "IDEA_DRAFT", archivedAt: null }, select: NOTE_SELECT });
  return row ? { id: row.id, text: noteTextOf(row), createdAt: row.createdAt.getTime(), ...(row.gradeAttempts >= NO_CARD_TRIES ? { stuck: true } : {}) } : null;
}
