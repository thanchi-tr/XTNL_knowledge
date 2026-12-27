/**
 * Question variants, server side (idea-variants.ts has the rules). The table (migration idea_question_variants)
 * fails soft: missing, it reads as no variants and a save says so.
 *
 *   variantsOf(ideaIds)                → Map<ideaId, prompts in order>; a failed read throws (an exported copy must not leave them out)
 *   loadVariants(ideaIds)              the same, but a failed read is none
 *   readVariants(ideaId)               → one idea's prompts in order, or null when they couldn't be read
 *   saveVariantsCore(ideaId, prompts)  → replaces the idea's variants (an empty list removes them)
 *   joinVariantsCore(ideaId, prompts, from) → adds the variants typed for a card that joined this one; answers those it couldn't take
 */
import { Prisma, type QuestionType } from "@prisma/client";
import { prisma } from "./prisma";
import { VARIANTS_NOT_READY, cleanVariants, promptOfQuestion, variantsAllowed, variantsEdit, wordingKey } from "./idea-variants";
import { cardTextFromStored } from "./novelty";

export function isMissingVariantTable(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2021") return true;
  const message = err instanceof Error ? err.message : String(err ?? "");
  return /\b(P2021|42P01)\b|(relation|table) [`"][^`"]*IdeaVariant[`"]? does not exist/i.test(message);
}

/** The variants of these ideas, in order. A missing table has none; any other failure throws, for a caller that must not take it for "none". */
export async function variantsOf(ideaIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (ideaIds.length === 0) return out;
  try {
    const rows = await prisma.ideaVariant.findMany({
      where: { ideaId: { in: [...ideaIds] } },
      orderBy: [{ ideaId: "asc" }, { ord: "asc" }],
      select: { ideaId: true, prompt: true },
    });
    for (const r of rows) {
      const list = out.get(r.ideaId) ?? [];
      list.push(r.prompt);
      out.set(r.ideaId, list);
    }
  } catch (err) {
    if (!isMissingVariantTable(err)) throw err;
  }
  return out;
}

/** The variants of these ideas, in order; any failure (logged) reads as none, so a review still shows the originals. */
export async function loadVariants(ideaIds: readonly string[]): Promise<Map<string, string[]>> {
  try {
    return await variantsOf(ideaIds);
  } catch (err) {
    console.error("Variants: the variants failed to load; showing the originals.", err);
    return new Map();
  }
}

/**
 * One idea's variants for its editor, or null when they couldn't be read. The editor replaces the whole list, so a
 * failed read must not look like "none": the next save would drop the ones that are there.
 */
export async function readVariants(ideaId: string): Promise<string[] | null> {
  try {
    return (await variantsOf([ideaId])).get(ideaId) ?? [];
  } catch (err) {
    console.error("Variants: an idea's variants failed to load.", err);
    return null;
  }
}

/** Replaces an idea's variants with `prompts` (cleaned; repeats of `original` dropped). Never throws. */
export async function saveVariantsCore(ideaId: string, prompts: unknown, original: string): Promise<{ ok: true; value: string[] } | { ok: false; error: string }> {
  const list = cleanVariants(prompts, original);
  try {
    await prisma.$transaction([
      prisma.ideaVariant.deleteMany({ where: { ideaId } }),
      ...(list.length > 0 ? [prisma.ideaVariant.createMany({ data: list.map((prompt, ord) => ({ ideaId, ord, prompt })) })] : []),
    ]);
    return { ok: true, value: list };
  } catch (err) {
    if (isMissingVariantTable(err)) return { ok: false, error: VARIANTS_NOT_READY };
    console.error("Variants: the variants weren't saved.", err);
    return { ok: false, error: "The idea was saved, but its other wordings weren't. Try adding them again." };
  }
}

/** A card as it is stored, for joinVariantsCore. */
export interface StoredCard {
  questionType: QuestionType;
  question: string;
  answer: string;
}

/**
 * The wordings typed for a card (`from`) that joined `ideaId` instead of being made. A review grades whichever wording it
 * shows against that card's own answer, so they are added only when both cards have the same format and the same answer,
 * and while there is room. The ones not added come back, for the caller to keep another way.
 */
export async function joinVariantsCore(ideaId: string, prompts: unknown, from: StoredCard): Promise<string[]> {
  const typed = cleanVariants(prompts);
  if (typed.length === 0) return [];
  const target = await prisma.idea.findUnique({ where: { id: ideaId }, select: { questionType: true, question: true, answer: true, answerCaseSensitive: true } });
  if (!target || !variantsAllowed(target.questionType) || target.questionType !== from.questionType) return typed;
  const exact = target.answerCaseSensitive || target.questionType === "FORMULA";
  const answerOf = (c: StoredCard) => {
    const text = cardTextFromStored(c.questionType, c.question, c.answer).answer.replace(/\s+/g, " ").trim();
    return exact ? text : text.toLowerCase();
  };
  if (answerOf(target) !== answerOf(from)) return typed;
  const stored = await readVariants(ideaId);
  // Unread, they can't be added to: a save replaces the whole list.
  if (!stored) return typed;
  const original = promptOfQuestion(target.questionType, target.question);
  const next = variantsEdit([...stored, ...typed], stored, original);
  if (next && !(await saveVariantsCore(ideaId, next, original)).ok) return typed;
  const has = new Set([original, ...(next ?? stored)].map(wordingKey));
  return typed.filter((t) => !has.has(wordingKey(t)));
}
