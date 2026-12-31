"use server";

/**
 * The Brain's actions: what an idea connects to, links between ideas, the archive, the search over everything that is
 * not an idea, and the export. No model is called by any of them.
 *
 *   loadIdeaThread(ideaId)            its added notes, its links both ways, and up to 5 related ideas
 *   linkIdeas(from, to, on)           links or unlinks two ideas (one stored id, read both ways)
 *   loadConnections()                 pairs of the user's own cards that read close and are not linked (the Brain home)
 *   setIdeaArchived(ideaId, archived) out of review and back; a card brought back is due now, not charged for the time away
 *   undoNewCard(id)                   the Undo of a card just written: put away, and what writing it paid is taken back
 *   searchElsewhere(q)                personal tasks, habits, goals and places. Never a work tab or a customer. When
 *                                     nothing holds the words as typed, close matches, each marked `near`
 *   exportPage(section, cursor)       one page of the copy (brain-export.ts names every column)
 */
import { Prisma, type QuestionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cached, invalidate } from "@/lib/cache";
import { getCurrentUserId } from "@/lib/user";
import { displayQuestion } from "@/lib/idea-display";
import { labelOf } from "@/lib/idea-label";
import { findNearestAnywhere } from "@/lib/dedup";
import { levelsAfterMove } from "@/lib/leveling";
import { CAPTURE_UNDO_MS } from "@/lib/life-types";
import { loadModifiers } from "@/lib/skill-effects";
import { SIMILARITY_NOVELTY_MAX, graceEndsAt } from "@/lib/xp";
import { foldText } from "@/lib/fold-text";
import { visitHref } from "@/lib/places";
import { isMissingPlacesTable } from "@/lib/places-server";
import { looserMatches, matchesWords, rankOf, snippetOf, wordsOf, type LoosePass } from "@/lib/brain-search";
import { EXPORT_FIELDS, EXPORT_LIVE, EXPORT_PAGE, EXPORT_SECTIONS, selectOf, toPlain, type ExportRow, type ExportSection } from "@/lib/brain-export";
import { variantsOf } from "@/lib/idea-variants-server";

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const RELATED_MAX = 5;

interface NamedIdea {
  id: string;
  title: string | null;
  question: string;
  questionType: QuestionType;
}
const nameOf = (i: NamedIdea) => labelOf(i);

// ─── The thread ─────────────────────────────────────────────────────────────

export interface IdeaThreadData {
  notes: { id: string; text: string; at: string }[];
  linked: { id: string; title: string }[];
  related: { id: string; title: string; similarity: number }[];
}

/** The ideas this one links to and the ones that link to it, once each; an id that no longer exists drops out. */
function linkedTo(ideaId: string): Promise<NamedIdea[]> {
  return prisma.$queryRaw<NamedIdea[]>`
    SELECT i.id, i.title, i.question, i."questionType"
    FROM "Idea" i
    WHERE i.id <> ${ideaId}
      AND (${ideaId} = ANY(i."linkedIdeaIds")
        OR i.id IN (SELECT unnest(o."linkedIdeaIds") FROM "Idea" o WHERE o.id = ${ideaId}))
    ORDER BY i."createdAt" DESC
  `;
}

export async function loadIdeaThread(ideaId: string): Promise<{ ok: true; value: IdeaThreadData } | { ok: false }> {
  if (!isId(ideaId)) return { ok: false };
  try {
    const [notes, linked, near] = await Promise.all([
      prisma.ideaEnrichment.findMany({ where: { ideaId }, orderBy: { createdAt: "desc" }, select: { id: true, payload: true, createdAt: true } }),
      linkedTo(ideaId),
      findNearestAnywhere(ideaId, RELATED_MAX * 3),
    ]);
    const taken = new Set(linked.map((l) => l.id));
    return {
      ok: true,
      value: {
        notes: notes.map((n) => ({ id: n.id, text: n.payload, at: n.createdAt.toISOString() })),
        linked: linked.map((l) => ({ id: l.id, title: nameOf(l) })),
        related: near
          .filter((n) => n.id !== ideaId && n.similarity >= SIMILARITY_NOVELTY_MAX && !taken.has(n.id))
          .slice(0, RELATED_MAX)
          .map((n) => ({ id: n.id, title: nameOf(n), similarity: n.similarity })),
      },
    };
  } catch (err) {
    console.error("Brain: an idea's thread failed to load.", err);
    return { ok: false };
  }
}

/**
 * Links `toId` to `fromId`, once: nothing is written when either already holds the other. Off removes the link from
 * both sides, whichever held it.
 */
export async function linkIdeas(fromId: string, toId: string, on: boolean): Promise<{ ok: boolean }> {
  if (!isId(fromId) || !isId(toId) || fromId === toId || typeof on !== "boolean") return { ok: false };
  try {
    if (on) {
      const rows = await prisma.idea.findMany({ where: { id: { in: [fromId, toId] } }, select: { id: true, linkedIdeaIds: true } });
      const from = rows.find((r) => r.id === fromId);
      const to = rows.find((r) => r.id === toId);
      if (!from || !to) return { ok: false };
      if (!from.linkedIdeaIds.includes(toId) && !to.linkedIdeaIds.includes(fromId)) {
        await prisma.idea.updateMany({ where: { id: fromId, NOT: { linkedIdeaIds: { has: toId } } }, data: { linkedIdeaIds: { push: toId } } });
      }
    } else {
      await prisma.$transaction([
        prisma.$executeRaw`UPDATE "Idea" SET "linkedIdeaIds" = array_remove("linkedIdeaIds", ${toId}) WHERE id = ${fromId}`,
        prisma.$executeRaw`UPDATE "Idea" SET "linkedIdeaIds" = array_remove("linkedIdeaIds", ${fromId}) WHERE id = ${toId}`,
      ]);
    }
    invalidate("ideas");
    return { ok: true };
  } catch (err) {
    console.error("Brain: a link was not saved.", err);
    return { ok: false };
  }
}

// ─── Connected? ─────────────────────────────────────────────────────────────

export interface Connection {
  /** `title` is the label, `ask` the question: two labels alone don't say whether the cards belong together. */
  a: { id: string; title: string; ask?: string };
  b: { id: string; title: string; ask?: string };
}

/** The newest cards looked at, and the pairs handed over (so one turned down leaves another). */
const CONNECT_FROM = 5;
const CONNECT_MAX = 12;

/** Pairs of the user's own cards that read close and are not linked, closest first. */
export async function loadConnections(): Promise<{ ok: true; pairs: Connection[] } | { ok: false }> {
  try {
    const pairs = await cached(
      "brain:connections",
      ["ideas"],
      async () => {
        const newest = await prisma.idea.findMany({
          where: { isArchived: false },
          orderBy: { createdAt: "desc" },
          take: CONNECT_FROM,
          select: { id: true, title: true, question: true, questionType: true, linkedIdeaIds: true },
        });
        const near = await Promise.all(newest.map((i) => findNearestAnywhere(i.id, 4)));
        const found = newest.flatMap((a, k) => near[k].filter((b) => b.id !== a.id && b.similarity >= SIMILARITY_NOVELTY_MAX).map((b) => ({ a, b })));
        if (found.length === 0) return [];
        const others = await prisma.idea.findMany({ where: { id: { in: found.map((p) => p.b.id) } }, select: { id: true, linkedIdeaIds: true } });
        const linksOf = new Map([...newest, ...others].map((i) => [i.id, i.linkedIdeaIds]));
        const seen = new Set<string>();
        return found
          .filter(({ a, b }) => {
            const key = [a.id, b.id].sort().join(":");
            if (seen.has(key) || a.linkedIdeaIds.includes(b.id) || (linksOf.get(b.id) ?? []).includes(a.id)) return false;
            seen.add(key);
            return true;
          })
          .sort((x, y) => y.b.similarity - x.b.similarity)
          .slice(0, CONNECT_MAX)
          .map(({ a, b }): Connection => ({ a: { id: a.id, title: nameOf(a), ask: displayQuestion(a.questionType, a.question) }, b: { id: b.id, title: nameOf(b), ask: displayQuestion(b.questionType, b.question) } }));
      },
      60_000
    );
    return { ok: true, pairs };
  } catch (err) {
    console.error("Brain: the suggested connection failed to load.", err);
    return { ok: false };
  }
}

// ─── Archive ────────────────────────────────────────────────────────────────

export async function setIdeaArchived(ideaId: string, archived: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const gone = { ok: false as const, error: "That idea no longer exists." };
  if (!isId(ideaId) || typeof archived !== "boolean") return gone;
  try {
    const [idea, modifiers] = await Promise.all([
      prisma.idea.findUnique({ where: { id: ideaId }, select: { id: true, domainId: true, level: true, dueDate: true, isArchived: true } }),
      loadModifiers(getCurrentUserId()),
    ]);
    if (!idea) return gone;
    if (idea.isArchived === archived) return { ok: true };
    const now = new Date();
    // Brought back overdue: due now with its full grace, so the time away costs nothing.
    const fresh = !archived && idea.dueDate.getTime() < now.getTime() ? { dueDate: now, graceEndsAt: graceEndsAt(now, idea.level, modifiers.graceExtraDays) } : {};
    await prisma.idea.update({ where: { id: idea.id }, data: { isArchived: archived, ...fresh } });
    invalidate("ideas", "fields");
    await levelsAfterMove([idea.domainId]);
    return { ok: true };
  } catch (err) {
    console.error("Brain: an idea was not archived or brought back.", err);
    return { ok: false, error: "Couldn't save that. Try again." };
  }
}

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * The Undo of a card just written, within CAPTURE_UNDO_MS: the card is put away, and what writing it paid goes with it
 * (its ledger row, so its XP and its day, and the same points off its Topic). Reviews of it since then stay paid. The
 * row is what is taken back, so a second tap takes nothing more; a card brought back later has none, and holds no yield.
 */
export async function undoNewCard(id: string): Promise<ActionResult> {
  const gone = { ok: false as const, error: "That card no longer exists." };
  if (!isId(id)) return gone;
  const userId = getCurrentUserId();
  const dedupeKey = `idea:${id}`;
  try {
    const card = await prisma.idea.findUnique({ where: { id }, select: { domainId: true, createdAt: true } });
    if (!card) return gone;
    if (Date.now() - card.createdAt.getTime() > CAPTURE_UNDO_MS) return { ok: false, error: "Too late to undo it here. You can archive the card in the Brain." };
    await prisma.$transaction(async (tx) => {
      const paid = await tx.activityEvent.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { xp: true } });
      const { count } = await tx.activityEvent.deleteMany({ where: { userId, dedupeKey } });
      await tx.idea.update({ where: { id }, data: { isArchived: true, yieldPoints: 0 } });
      if (paid && count > 0) await tx.$executeRaw`UPDATE "public"."Domain" SET "totalPoints" = GREATEST(0, "totalPoints" - ${paid.xp}) WHERE "id" = ${card.domainId}`;
    });
    invalidate("activity", "ideas", "fields");
    await levelsAfterMove([card.domainId]);
    return { ok: true };
  } catch (err) {
    console.error("Brain: a new card was not undone.", err);
    return { ok: false, error: "Couldn't undo that. Try again." };
  }
}

// ─── Elsewhere ──────────────────────────────────────────────────────────────

export interface ElsewhereHit {
  kind: "task" | "goal" | "place";
  id: string;
  title: string;
  snippet: string | null;
  href: string | null;
  done: boolean;
  /** Nothing here held the words as typed: how every hit of this search was found instead. */
  near?: LoosePass;
}

const ELSEWHERE_EACH = 10;
const ELSEWHERE_TTL_MS = 60_000;

const personalTasks = (userId: string) =>
  cached(
    `brain:tasks:${userId}`,
    ["life"],
    () =>
      prisma.taskTemplate.findMany({
        // boardId null: the personal board only, never a work tab.
        where: { userId, boardId: null, archivedAt: null, kind: { not: "IDEA_DRAFT" } },
        orderBy: { createdAt: "desc" },
        take: 3000,
        select: { id: true, title: true, note: true, kind: true, completedAt: true },
      }),
    ELSEWHERE_TTL_MS
  );

/** No places table yet (its migration) reads as no visits; any other fault is the search's own. */
const visits = (userId: string) =>
  readVisits(userId).catch((err: unknown) => {
    if (isMissingPlacesTable(err)) return [];
    throw err;
  });

const readVisits = (userId: string) =>
  cached(
    `brain:places:${userId}`,
    ["places"],
    () =>
      prisma.locationCheckin.findMany({
        where: { userId },
        orderBy: { visitedAt: "desc" },
        take: 1000,
        select: { id: true, placeName: true, address: true, summary: true },
      }),
    ELSEWHERE_TTL_MS
  );

/** What a found row says under its title: where the words that are not in the title were. */
function under(row: { body: string }, head: string, words: readonly string[]): string | null {
  const missing = words.filter((w) => !head.includes(w));
  const parts = missing.length > 0 ? snippetOf(row.body, missing) : null;
  return parts ? parts.map((p) => p.text).join("") : null;
}

/** The best of a kind: every word somewhere in it, a title match first. */
function pick<T extends { title: string; body: string }>(rows: T[], words: string[]): (T & { snippet: string | null })[] {
  return rows
    .map((row) => ({ row, head: foldText(row.title), rest: foldText(row.body) }))
    .filter((r) => matchesWords(`${r.head} ${r.rest}`, words))
    .map((r) => ({ ...r, rank: rankOf({ head: r.head, answer: "", rest: r.rest }, words) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, ELSEWHERE_EACH)
    .map(({ row, head }) => ({ ...row, snippet: under(row, head, words) }));
}

/** Throws when the database can't be read: the caller says so, rather than "nothing found". */
export async function searchElsewhere(q: string): Promise<ElsewhereHit[]> {
  const query = typeof q === "string" ? q.trim().slice(0, 200) : "";
  if (query.length < 2) return [];
  const words = [...wordsOf(query)];
  const userId = getCurrentUserId();
  const [tasks, places] = await Promise.all([personalTasks(userId), visits(userId)]);
  type Row = Omit<ElsewhereHit, "snippet" | "near"> & { body: string };
  const rows: Row[] = [
    ...tasks.map((t): Row => {
      const kind = t.kind === "GOAL" ? "goal" : "task";
      const done = t.completedAt !== null;
      return { kind, id: t.id, title: t.title, body: t.note ?? "", done, href: done ? null : kind === "goal" ? "/today" : `/today#t-${t.id}` };
    }),
    ...places.map((p): Row => ({ kind: "place", id: p.id, title: p.placeName, body: [p.address, p.summary].filter(Boolean).join(". "), href: visitHref(p.id), done: false })),
  ];
  const hit = ({ kind, id, title, href, done }: Row, snippet: string | null, near?: LoosePass): ElsewhereHit => ({ kind, id, title, snippet, href, done, ...(near ? { near } : {}) });
  const kinds = ["task", "goal", "place"] as const;
  const found = kinds.flatMap((kind) => pick(rows.filter((r) => r.kind === kind), words).map((r) => hit(r, r.snippet)));
  if (found.length > 0) return found;
  // Nothing holds the words as typed, in any of them: the same words with other endings, or some of them.
  const near = looserMatches(rows, query, (r) => foldText(`${r.title} ${r.body}`), (r) => foldText(r.title));
  if (!near) return [];
  return kinds.flatMap((kind) => near.rows.filter((r) => r.kind === kind).slice(0, ELSEWHERE_EACH).map((r) => hit(r, under(r, foldText(r.title), near.words), near.pass)));
}

// ─── Keep a copy ────────────────────────────────────────────────────────────

async function ideaRows(take: number, after: { id: { gt: string } } | undefined): Promise<ExportRow[]> {
  const rows = await prisma.idea.findMany({
    where: after,
    orderBy: { id: "asc" },
    take,
    select: {
      ...selectOf(EXPORT_FIELDS.idea),
      domain: { select: { id: true, name: true, field: { select: { id: true, name: true } } } },
      enrichments: { orderBy: { createdAt: "asc" }, select: selectOf(EXPORT_FIELDS.enrichment) },
    },
  });
  const wordings = await variantsOf(rows.map((r) => r.id));
  return rows.map(({ domain, ...r }) => ({ ...r, field: domain.field.name, fieldId: domain.field.id, domain: { id: domain.id, name: domain.name }, wordings: wordings.get(r.id) ?? [] }));
}

async function taskRows(userId: string, kind: Prisma.StringFilter | string, take: number, after: { id: { gt: string } } | undefined): Promise<ExportRow[]> {
  const rows = await prisma.taskTemplate.findMany({
    where: { ...after, userId, boardId: null, kind },
    orderBy: { id: "asc" },
    take,
    select: { ...selectOf(EXPORT_FIELDS.task), decisions: { orderBy: { createdAt: "asc" }, select: selectOf(EXPORT_FIELDS.decision) } },
  });
  const subtasks = rows.length === 0 ? [] : await prisma.taskSubtask.findMany({ where: { userId, templateId: { in: rows.map((r) => r.id) } }, orderBy: { ord: "asc" }, select: selectOf(EXPORT_FIELDS.subtask) });
  const by = new Map<string, typeof subtasks>();
  for (const s of subtasks) by.set(s.templateId, [...(by.get(s.templateId) ?? []), s]);
  return rows.map((r) => ({ ...r, subtasks: by.get(r.id) ?? [] }));
}

const roadmapRows = (userId: string, take: number, after: { id: { gt: string } } | undefined): Promise<ExportRow[]> =>
  prisma.roadmap.findMany({
    where: { ...after, userId },
    orderBy: { id: "asc" },
    take,
    select: {
      ...selectOf(EXPORT_FIELDS.aim),
      milestones: { orderBy: [{ version: "asc" }, { ord: "asc" }], select: { ...selectOf(EXPORT_FIELDS.milestone), items: { orderBy: { ord: "asc" }, select: selectOf(EXPORT_FIELDS.item) } } },
      topics: { orderBy: [{ version: "asc" }, { layer: "asc" }], select: selectOf(EXPORT_FIELDS.topic) },
    },
  });

/** One page of a section, by id. `next` is the cursor of the page after it, or null at the end. */
export async function exportPage(section: ExportSection, cursor: string | null): Promise<{ ok: true; rows: unknown[]; next: string | null } | { ok: false }> {
  if (!EXPORT_LIVE || !EXPORT_SECTIONS.includes(section) || (cursor !== null && !isId(cursor))) return { ok: false };
  const userId = getCurrentUserId();
  const take = EXPORT_PAGE[section];
  const after = cursor ? { id: { gt: cursor } } : undefined;
  try {
    const rows =
      section === "ideas"
        ? await ideaRows(take, after)
        : section === "notes"
          ? await taskRows(userId, "IDEA_DRAFT", take, after)
          : section === "tasks"
            ? await taskRows(userId, { notIn: ["IDEA_DRAFT", "GOAL"] }, take, after)
            : section === "goals"
              ? await taskRows(userId, "GOAL", take, after)
              : section === "roadmap"
                ? await roadmapRows(userId, take, after)
                : await prisma.locationCheckin.findMany({ where: { ...after, userId }, orderBy: { id: "asc" }, take, select: selectOf(EXPORT_FIELDS.place) });
    return { ok: true, rows: rows.map(toPlain), next: rows.length === take ? String((rows[rows.length - 1] as ExportRow).id) : null };
  } catch (err) {
    console.error(`Brain: the export stopped in ${section}.`, err);
    return { ok: false };
  }
}
