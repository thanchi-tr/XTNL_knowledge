import { Prisma } from "@prisma/client";
import { ATTRIBUTES } from "./attributes";
import { inferComposition } from "./attribute-inference";
import { invalidate } from "./cache";
import { prisma } from "./prisma";
import { fieldLevel } from "./xp";

/**
 * Making a Field, in one place, and the one Field the app makes by itself.
 *
 * A first card has nowhere to go: a card needs a Topic, and a Topic needs a
 * Field. So when nothing fits, the card goes to a Field called General, made
 * at the moment the card is saved (field-routing.ts decides, the savers in
 * actions/ideas.ts ask for it last, so a save that is refused leaves nothing
 * behind). It is an ordinary Field: it can be renamed, and filled or emptied.
 *
 * Plain server functions, not actions: a "use server" export would be
 * callable from the browser. The checked, named way in is createField
 * (actions/taxonomy.ts).
 */

/** The Field the app makes by itself. */
export const GENERAL_FIELD = "General";

export interface NamedField {
  id: string;
  name: string;
}

/** The Field of this name, however it is capitalised; null when there is none. */
export function fieldNamed(name: string): Promise<NamedField | null> {
  return prisma.field.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true, name: true } });
}

/** A new, empty Field; null when its name is taken. Any other failure is thrown. */
export async function insertField(name: string): Promise<NamedField | null> {
  // A Field arrives with a keyword-derived starting composition (attribute-inference.ts) rather than 13 zeroes:
  // without this the attribute-score substrate the skill system reads never gets populated for it.
  // No prior: a Field is the top of the hierarchy, so its name is all the evidence there is.
  const { composition } = inferComposition({ text: name });
  try {
    const field = await prisma.field.create({
      data: {
        name,
        // An empty Field is level 0 (fieldLevel of no Domains), never the column's old default of 1.
        level: fieldLevel([]),
        attributes: { create: ATTRIBUTES.map((attribute) => ({ attribute, weight: composition[attribute] })) },
      },
      select: { id: true, name: true },
    });
    invalidate("fields");
    return field;
  } catch (err) {
    // Only the unique name means "already there".
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    return null;
  }
}

/** The Field of this name, made if there is none. Two saves at once share one: the second reads back the first one's. */
export async function ensureField(name: string = GENERAL_FIELD): Promise<NamedField | null> {
  return (await fieldNamed(name)) ?? (await insertField(name)) ?? (await fieldNamed(name));
}

/**
 * The Fields made for a goal, the archived goals' too. Such a Field holds that goal's subject, so an unrelated card is
 * not dropped into it, and it owes no weekly ideas. A Field older than the goal that uses it is still the user's own.
 * Never throws: what can't be read is an empty set, and everything goes on as it did before goals.
 */
export async function goalFieldIds(userId: string): Promise<ReadonlySet<string>> {
  try {
    const made = { where: { userId, fieldId: { not: null } }, select: { fieldId: true, createdAt: true } };
    const goals = (await Promise.all([prisma.goalPlan.findMany(made), prisma.yearGoal.findMany(made).catch(() => [])])).flat();
    if (goals.length === 0) return new Set();
    const fields = await prisma.field.findMany({ where: { id: { in: goals.flatMap((g) => g.fieldId ?? []) } }, select: { id: true, createdAt: true } });
    return new Set(fields.filter((f) => goals.some((g) => g.fieldId === f.id && g.createdAt <= f.createdAt)).map((f) => f.id));
  } catch (err) {
    console.error("goalFieldIds: read as none", err);
    return new Set();
  }
}
