"use server";

import { Prisma, type Attribute } from "@prisma/client";
import { isMissingGoalTable } from "@/lib/goal-plan-server";
import { prisma } from "@/lib/prisma";
import { invalidate } from "@/lib/cache";
import { ATTRIBUTES, normaliseComposition, emptyComposition } from "@/lib/attributes";
import { inferComposition } from "@/lib/attribute-inference";
import { assignDomainComposition, fieldComposition } from "@/lib/attribute-assignment";
import { domainLevel, fieldLevel } from "@/lib/xp";
import { levelsAfterMove } from "@/lib/leveling";
import { movedPoints, repoint } from "@/lib/topic-moves";
import { CROSS_GOAL_PARENT_PREFIX, cardsAtLevelKey, parseMeasureKey, type Syllabus } from "@/lib/roadmap-types";
import { getCurrentUserId } from "@/lib/user";

/**
 * Manual taxonomy creation.
 *
 * Until now the taxonomy had no hand-authored entry point at all: Fields
 * existed only if `prisma/seed.ts` wrote them, and Domains only appeared as
 * a side effect of the NOVELTY branch naming one via LLM
 * (domain-discovery.ts). That makes the structure of the knowledge base a
 * function of whatever got submitted first, which is fine for discovery and
 * bad when you already know how you want to organise a subject.
 *
 * These actions are deliberately not transactional with Idea creation —
 * a Field or Domain is allowed to sit empty. An empty Domain scores zero
 * and levels at 0, which the leveling maths already handles.
 *
 * On screen a Domain is called a Topic. Below creation: rename a Field or a
 * Topic, move an idea to another Topic, and merge two Topics.
 */

export type TaxonomyResult<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_NAME_LENGTH = 80;

/**
 * Trims and collapses internal whitespace. Names are compared for
 * duplicates case-insensitively, but stored as typed — "PDEs" should not
 * come back as "pdes".
 */
function normaliseName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function validateName(raw: string, label: string): TaxonomyResult<string> {
  const name = normaliseName(raw);
  if (!name) {
    return { ok: false, error: `${label} name cannot be empty.` };
  }
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `${label} name must be ${MAX_NAME_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: name };
}

export interface CreatedField {
  id: string;
  name: string;
}

/**
 * `Field.name` carries a unique constraint, so the duplicate check here is
 * a courtesy that produces a readable message — the database is still the
 * authority, and the catch below covers the race between check and insert.
 */
export async function createField(rawName: string): Promise<TaxonomyResult<CreatedField>> {
  const validated = validateName(rawName, "Field");
  if (!validated.ok) return validated;
  const name = validated.value;

  const clash = await prisma.field.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { name: true },
  });
  if (clash) {
    return { ok: false, error: `A Field named "${clash.name}" already exists.` };
  }

  try {
    // A Field arrives with a keyword-derived starting composition
    // (attribute-inference.ts) rather than 13 zeroes —
    // without this the attribute-score substrate the skill system reads
    // never gets populated for a hand-created Field.
    // No prior: a Field is the top of the hierarchy, so its name is all the
    // evidence there is.
    const { composition } = inferComposition({ text: name });
    const field = await prisma.field.create({
      data: {
        name,
        // An empty Field is level 0 (fieldLevel of no Domains), never the column's old default of 1.
        level: fieldLevel([]),
        attributes: {
          create: ATTRIBUTES.map((attribute) => ({ attribute, weight: composition[attribute] })),
        },
      },
      select: { id: true, name: true },
    });
    invalidate("fields");
    return { ok: true, value: field };
  } catch (err) {
    // Only the unique name means "already exists". Anything else is thrown, and the page says it didn't go through.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    return { ok: false, error: `A Field named "${name}" already exists.` };
  }
}

/**
 * Hand-edits a Field's attribute composition after creation — the default
 * from `createField` is a starting point, not a permanent assignment.
 * Weights are merged onto an empty composition (an attribute the caller
 * omits is treated as 0, not "leave unchanged") and re-normalised to sum to
 * exactly 100 via the same largest-remainder rounding every other
 * composition in this system uses.
 */
export async function updateFieldComposition(
  fieldId: string,
  weights: Partial<Record<Attribute, number>>
): Promise<TaxonomyResult<{ fieldId: string }>> {
  const field = await prisma.field.findUnique({ where: { id: fieldId }, select: { id: true } });
  if (!field) {
    return { ok: false, error: "That Field no longer exists." };
  }

  const normalised = normaliseComposition({ ...emptyComposition(), ...weights });

  await prisma.$transaction(
    ATTRIBUTES.map((attribute) =>
      prisma.fieldAttribute.upsert({
        where: { fieldId_attribute: { fieldId, attribute } },
        create: { fieldId, attribute, weight: normalised[attribute] },
        update: { weight: normalised[attribute] },
      })
    )
  );
  invalidate("fields");

  return { ok: true, value: { fieldId } };
}

export interface CreatedDomain {
  id: string;
  name: string;
  fieldId: string;
}

/**
 * Duplicate Domain names are rejected here rather than by a unique
 * constraint on (fieldId, name). A constraint would be the stronger
 * guarantee, but `createNoveltyDomain` names Domains with a non-deterministic
 * LLM call and has no collision handling — adding the constraint would turn
 * an unlucky duplicate name into a failed Idea submission, losing what the
 * user typed. Enforcing it on the manual path only keeps the hand-authored
 * taxonomy clean without putting the automatic path at risk.
 */
export async function createDomain(fieldId: string, rawName: string): Promise<TaxonomyResult<CreatedDomain>> {
  const validated = validateName(rawName, "Topic");
  if (!validated.ok) return validated;
  const name = validated.value;

  const field = await prisma.field.findUnique({ where: { id: fieldId }, select: { id: true } });
  if (!field) {
    return { ok: false, error: "That Field no longer exists." };
  }

  const clash = await prisma.domain.findFirst({
    where: { fieldId, name: { equals: name, mode: "insensitive" } },
    select: { name: true },
  });
  if (clash) {
    return { ok: false, error: `This Field already has a Topic named "${clash.name}".` };
  }

  const domain = await prisma.domain.create({
    // An empty Domain is level 0 (no points, no Ideas). The column's old default of 1 counted every
    // new Domain as a full level in its Field, which let a topic plan's Domains inflate the character.
    data: { name, fieldId, level: domainLevel(0, []) },
    select: { id: true, name: true, fieldId: true },
  });

  // Inferred from the Domain's own name, pulled toward its Field — a Domain
  // called "Ch. 4" inherits the Field almost entirely, while one called
  // "Bayesian Inference" steers hard toward Statistic on its own evidence.
  await assignDomainComposition(domain.id, name, await fieldComposition(fieldId));

  invalidate("fields", "ideas");
  return { ok: true, value: domain };
}

// ─── Rename ─────────────────────────────────────────────────────────────────

const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
const NO_FIELD = "That Field no longer exists.";
const NO_TOPIC = "That Topic no longer exists.";

/** Only the name changes. The Gemini mark goes with it (roadmap-types geminiNamedOf). */
export async function renameDomain(domainId: string, rawName: string): Promise<TaxonomyResult<CreatedDomain>> {
  const validated = validateName(String(rawName ?? ""), "Topic");
  if (!validated.ok) return validated;
  const name = validated.value;
  const domain = isId(domainId) ? await prisma.domain.findUnique({ where: { id: domainId }, select: { id: true, fieldId: true } }) : null;
  if (!domain) return { ok: false, error: NO_TOPIC };
  const clash = await prisma.domain.findFirst({
    where: { fieldId: domain.fieldId, id: { not: domain.id }, name: { equals: name, mode: "insensitive" } },
    select: { name: true },
  });
  if (clash) return { ok: false, error: `This Field already has a Topic named "${clash.name}". You can merge them instead.` };
  const { count } = await prisma.domain.updateMany({ where: { id: domain.id }, data: { name } });
  if (count === 0) return { ok: false, error: NO_TOPIC };
  invalidate("fields", "ideas", "roadmap");
  return { ok: true, value: { ...domain, name } };
}

export async function renameField(fieldId: string, rawName: string): Promise<TaxonomyResult<CreatedField>> {
  const validated = validateName(String(rawName ?? ""), "Field");
  if (!validated.ok) return validated;
  const name = validated.value;
  if (!isId(fieldId)) return { ok: false, error: NO_FIELD };
  const clash = await prisma.field.findFirst({ where: { id: { not: fieldId }, name: { equals: name, mode: "insensitive" } }, select: { name: true } });
  if (clash) return { ok: false, error: `A Field named "${clash.name}" already exists.` };
  try {
    const { count } = await prisma.field.updateMany({ where: { id: fieldId }, data: { name } });
    if (count === 0) return { ok: false, error: NO_FIELD };
  } catch (err) {
    // Field.name is unique: another tab took it between the check and the write.
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    return { ok: false, error: `A Field named "${name}" already exists.` };
  }
  // A goal keeps its Field's name beside the id. The rename stands without it (or before the goals' migration).
  await prisma.goalPlan.updateMany({ where: { fieldId }, data: { fieldName: name } }).catch((err: unknown) => {
    if (!isMissingGoalTable(err)) console.error("taxonomy: a goal kept its Field's old name:", err);
  });
  invalidate("fields", "ideas", "roadmap");
  return { ok: true, value: { id: fieldId, name } };
}

// ─── Move an idea, merge two Topics ─────────────────────────────────────────

/** Every Field with its Topics, by name: what an idea can be moved to. */
export async function topicChoices(): Promise<{ id: string; name: string; topics: { id: string; name: string }[] }[]> {
  const rows = await prisma.field.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, domains: { orderBy: { name: "asc" }, select: { id: true, name: true } } },
  });
  return rows.map((f) => ({ id: f.id, name: f.name, topics: f.domains }));
}

const MOVE_LIMITS = { maxWait: 10_000, timeout: 30_000 };

/** Both Topics' rows, held until the transaction ends (in id order, so two moves never wait on each other). */
async function lockTopics(tx: Prisma.TransactionClient, ids: string[]) {
  const rows = await tx.$queryRaw<{ id: string; name: string; fieldId: string; totalPoints: number }[]>`
    SELECT "id", "name", "fieldId", "totalPoints" FROM "public"."Domain" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
  return new Map(rows.map((r) => [r.id, r]));
}

export interface MovedIdea {
  ideaId: string;
  domainId: string;
  domainName: string;
  fieldId: string;
  fieldName: string;
}

/**
 * Files an idea under another Topic, in any Field. Its level, due date and
 * history stay with it, and its own points (topic-moves.ts movedPoints, an
 * estimate) go along, so both Topics' totals add up to what they did.
 */
export async function moveIdea(ideaId: string, domainId: string): Promise<TaxonomyResult<MovedIdea>> {
  if (!isId(ideaId)) return { ok: false, error: "That idea no longer exists." };
  if (!isId(domainId)) return { ok: false, error: NO_TOPIC };
  const moved = await prisma.$transaction(async (tx): Promise<TaxonomyResult<string | null>> => {
    const [idea] = await tx.$queryRaw<{ domainId: string; level: number; yieldPoints: number }[]>`
      SELECT "domainId", "level", "yieldPoints" FROM "public"."Idea" WHERE "id" = ${ideaId} FOR UPDATE`;
    if (!idea) return { ok: false, error: "That idea no longer exists." };
    if (idea.domainId === domainId) return { ok: true, value: null };
    const topics = await lockTopics(tx, [idea.domainId, domainId]);
    const from = topics.get(idea.domainId);
    if (!from || !topics.has(domainId)) return { ok: false, error: NO_TOPIC };
    const points = movedPoints(idea, from.totalPoints);
    await tx.idea.update({ where: { id: ideaId }, data: { domainId } });
    await tx.domain.update({ where: { id: from.id }, data: { totalPoints: { decrement: points } } });
    await tx.domain.update({ where: { id: domainId }, data: { totalPoints: { increment: points } } });
    return { ok: true, value: from.id };
  }, MOVE_LIMITS);
  if (!moved.ok) return moved;
  if (moved.value) {
    await levelsAfterMove([moved.value, domainId]);
    invalidate("ideas", "fields", "progress", "roadmap");
  }
  const to = await prisma.domain.findUnique({ where: { id: domainId }, select: { name: true, field: { select: { id: true, name: true } } } });
  return to ? { ok: true, value: { ideaId, domainId, domainName: to.name, fieldId: to.field.id, fieldName: to.field.name } } : { ok: false, error: NO_TOPIC };
}

/** Every roadmap column whose JSON can name a Topic by id. Raw model replies (samples, grounding) stay as they came. */
const JSON_HOLDERS: readonly (readonly [table: string, columns: readonly string[]])[] = [
  ["Roadmap", ["coverage", "rating", "splitClauses", "draftPlan"]],
  ["RoadmapRun", ["pack", "report"]],
  ["RoadmapMilestone", ["feasibility"]],
  ["RoadmapMeasure", ["scope"]],
  ["RoadmapReading", ["detail"]],
  ["RoadmapAcceptance", ["feasibility", "endState", "previousPlan"]],
  ["RoadmapQuestWeek", ["quests", "results"]],
];

/** Points every roadmap row that names `from` at `into` (no foreign key does it: roadmaps keep plain ids). */
async function repointRoadmaps(tx: Prisma.TransactionClient, from: string, into: string): Promise<void> {
  await tx.$executeRaw`UPDATE "public"."Roadmap" SET "domainIds" = CASE WHEN ${into} = ANY("domainIds") THEN array_remove("domainIds", ${from}) ELSE array_replace("domainIds", ${from}, ${into}) END WHERE ${from} = ANY("domainIds")`;
  // The outline's lines keep their Topics by place, so only these ids change (the words of a line are the user's).
  const outlines = await tx.$queryRaw<{ id: string; v: Syllabus }[]>`SELECT "id", "syllabus" AS v FROM "public"."Roadmap" WHERE position(${from} IN ("syllabus"->'lineDomains')::text) > 0`;
  for (const { id, v } of outlines) {
    const syllabus = { ...v, lineDomains: v.lineDomains?.map((d) => (d === from ? into : d)) };
    await tx.roadmap.update({ where: { id }, data: { syllabus: syllabus as unknown as Prisma.InputJsonValue } });
  }
  await tx.roadmapItem.updateMany({ where: { domainId: from }, data: { domainId: into } });
  await tx.roadmapTopic.updateMany({ where: { domainId: from }, data: { domainId: into } });

  // One edge per parent and child: a child that already builds on `into` keeps that one.
  await tx.$executeRaw`
    DELETE FROM "public"."RoadmapTopicEdge" e USING "public"."RoadmapTopicEdge" k
    WHERE e."parentLineageId" = ${CROSS_GOAL_PARENT_PREFIX + from} AND k."parentLineageId" = ${CROSS_GOAL_PARENT_PREFIX + into}
      AND k."roadmapId" = e."roadmapId" AND k."version" = e."version" AND k."childLineageId" = e."childLineageId"`;
  await tx.roadmapTopicEdge.updateMany({ where: { parentLineageId: CROSS_GOAL_PARENT_PREFIX + from }, data: { parentLineageId: CROSS_GOAL_PARENT_PREFIX + into } });
  await tx.roadmapTopicEdge.updateMany({ where: { parentDomainId: from }, data: { parentDomainId: into } });

  for (const [table, columns] of JSON_HOLDERS) {
    const t = Prisma.raw(`"public"."${table}"`);
    for (const column of columns) {
      const c = Prisma.raw(`"${column}"`);
      const rows = await tx.$queryRaw<{ id: string; v: unknown }[]>`SELECT "id", ${c} AS v FROM ${t} WHERE position(${from} IN ${c}::text) > 0`;
      if (rows.length === 0) continue;
      const values = rows.map((r) => JSON.stringify(repoint(r.v, from, into)));
      await tx.$executeRaw`UPDATE ${t} AS t SET ${c} = n.v::jsonb FROM unnest(${rows.map((r) => r.id)}::text[], ${values}::text[]) AS n(id, v) WHERE t."id" = n.id`;
    }
  }

  // A measure and its readings share a key that spells the Topics' ids.
  const measures = await tx.roadmapMeasure.findMany({ where: { measureKey: { contains: from } }, select: { measureKey: true }, distinct: ["measureKey"] });
  const readings = await tx.roadmapReading.findMany({ where: { measureKey: { contains: from } }, select: { measureKey: true }, distinct: ["measureKey"] });
  for (const key of new Set([...measures, ...readings].map((r) => r.measureKey))) {
    const parsed = key ? parseMeasureKey(key) : null;
    if (!key || parsed?.kind !== "CARDS_AT_LEVEL") continue;
    const next = cardsAtLevelKey(parsed.domainIds.map((id) => (id === from ? into : id)), parsed.level, parsed.segment);
    await tx.roadmapMeasure.updateMany({ where: { measureKey: key }, data: { measureKey: next } });
    // One reading per key and day: where `into` was read that day too, its own stands and the old row stays unread.
    await tx.$executeRaw`
      UPDATE "public"."RoadmapReading" r SET "measureKey" = ${next} WHERE r."measureKey" = ${key}
        AND NOT EXISTS (SELECT 1 FROM "public"."RoadmapReading" k WHERE k."userId" = r."userId" AND k."day" = r."day" AND k."measureKey" = ${next})`;
  }
}

/** The open goal whose live plan counts this Topic, by its name; null when none does. */
async function openGoalOf(tx: Prisma.TransactionClient, userId: string, id: string): Promise<string | null> {
  const rows = await tx.$queryRaw<{ name: string }[]>`
    SELECT COALESCE(r."label", r."aim") AS name FROM "public"."Roadmap" r
    WHERE r."userId" = ${userId} AND r."status" IN ('DRAFT', 'ACTIVE', 'PAUSED') AND (
    ${id} = ANY(r."domainIds")
    OR EXISTS (SELECT 1 FROM "public"."RoadmapTopic" t WHERE t."roadmapId" = r."id" AND t."version" >= r."version" AND t."domainId" = ${id} AND t."decision" NOT IN ('REMOVED', 'MERGED'))
    OR EXISTS (SELECT 1 FROM "public"."RoadmapMilestone" m JOIN "public"."RoadmapItem" i ON i."milestoneId" = m."id" WHERE m."roadmapId" = r."id" AND m."version" >= r."version" AND i."domainId" = ${id} AND i."decision" <> 'REMOVED')
    OR EXISTS (SELECT 1 FROM "public"."RoadmapMilestone" m JOIN "public"."RoadmapMeasure" x ON x."milestoneId" = m."id" WHERE m."roadmapId" = r."id" AND m."version" >= r."version" AND position(${id} IN x."scope"::text) > 0)) LIMIT 1`;
  return rows[0]?.name ?? null;
}

export interface MergedDomains {
  domainId: string;
  domainName: string;
  /** Ideas moved, archived ones included. */
  ideas: number;
}

/**
 * Folds the Topic `from` into `into` (the same Field): every idea, archived
 * ones included, all its points, and every roadmap row that names it; then
 * the empty Topic is deleted, or, should an idea still be in it, nothing is.
 * `into` keeps its name and what it trains.
 */
export async function mergeDomains(from: string, into: string): Promise<TaxonomyResult<MergedDomains>> {
  if (!isId(from) || !isId(into)) return { ok: false, error: NO_TOPIC };
  if (from === into) return { ok: false, error: "Choose another Topic to merge into." };
  const userId = getCurrentUserId();
  const merged = await prisma.$transaction(async (tx): Promise<TaxonomyResult<MergedDomains>> => {
    // The roadmap's own write lock first: no plan is saved with the old id meanwhile.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`roadmap:${userId}`}::text))`;
    const topics = await lockTopics(tx, [from, into]);
    const a = topics.get(from);
    const b = topics.get(into);
    if (!a || !b) return { ok: false, error: NO_TOPIC };
    if (a.fieldId !== b.fieldId) return { ok: false, error: "Only Topics of one Field can be merged." };
    // An open goal has its Topics to itself (roadmap-server DOMAINS_FREE), with a target for each: two that are both
    // counted can't become one.
    const goals = [await openGoalOf(tx, userId, from), await openGoalOf(tx, userId, into)];
    if (goals[0] !== null && goals[1] !== null) {
      const names = [...new Set(goals)].map((g) => `"${g}"`).join(" and ");
      return { ok: false, error: `Both Topics are counted in a roadmap (${names}). Take one out of its plan first.` };
    }

    const { count: ideas } = await tx.idea.updateMany({ where: { domainId: from }, data: { domainId: into } });
    await tx.domain.update({ where: { id: into }, data: { totalPoints: { increment: a.totalPoints } } });
    await repointRoadmaps(tx, from, into);
    const gone = await tx.domain.deleteMany({ where: { id: from, ideas: { none: {} } } });
    // Thrown, so the whole merge is undone: a Topic that holds an idea is never deleted.
    if (gone.count !== 1) throw new Error("mergeDomains: the Topic still holds an idea");
    return { ok: true, value: { domainId: into, domainName: b.name, ideas } };
  }, MOVE_LIMITS);
  if (!merged.ok) return merged;
  await levelsAfterMove([into]);
  invalidate("ideas", "fields", "progress", "roadmap");
  return merged;
}
