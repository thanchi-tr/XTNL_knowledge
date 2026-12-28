"use server";

import { after } from "next/server";
import { cleanVariants, promptOfQuestion, variantsAllowed } from "@/lib/idea-variants";
import { joinVariantsCore, readVariants, saveVariantsCore, type StoredCard } from "@/lib/idea-variants-server";
import { caseSensitiveAfterEdit, cleanEditContent, isEditFormat } from "@/lib/idea-edit";
import { displayAnswer } from "@/lib/idea-display";
import { Prisma, type CollectionLabel, type Idea, type QuestionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cleanModelDomainName, embedText, synthesizeNodeData, synthesizeSubjectCard, generateDistractors } from "@/lib/gemini";
import { routeFromNearest, createNoveltyDomain, namedDomain, sameDomainName, countSimilarInDomain } from "@/lib/domain-discovery";
import { pickField, type FieldChoice } from "@/lib/field-routing";
import { topicDomainForIdea, type TopicDomainCandidate } from "@/lib/topic-idea-routing";
import {
  analyzeCandidate,
  findNearestNodes,
  previewCandidate,
  mergeIntoNode,
  enrichNode,
  type CandidatePreview,
  type DedupDecision,
  type DedupNodeData,
  type EnrichResult,
} from "@/lib/dedup";
import { encodeIdeaContent, type IdeaContent } from "@/lib/idea-payload";
import { escapeShortAnswer } from "@/lib/short-answer";
import { cardTextFromStored, normalise, type Relation } from "@/lib/novelty";
import { cardFrontOf, subjectCardOf, type NotePlan } from "@/lib/note-card";
import { cleanLabel, labelFor, labelOf, labelProblem } from "@/lib/idea-label";
import { estimateDifficulty } from "@/lib/difficulty";
import { embeddingTextFromStored } from "@/lib/embedding-text";
import { toVectorLiteral } from "@/lib/vector";
import { XP_BASE, yieldXp, graceEndsAt, SIMILARITY_MERGE_MIN, SIMILARITY_N_SIMILAR_MIN } from "@/lib/xp";
import { SPLIT_MAX_CARDS } from "@/lib/idea-split";
import { loadDailyFocus } from "@/lib/daily-focus";
import { loadModifiers, loadProgression } from "@/lib/skill-effects";
import { assignIdeaAttribution } from "@/lib/attribute-assignment";
import { getCurrentUserId } from "@/lib/user";
import { levelsAfterMove, recalculateLeveling } from "@/lib/leveling";
import { invalidate } from "@/lib/cache";
import { isDuplicateActivity, recordActivity } from "@/lib/activity";
import { dayKeyOf } from "@/lib/life-day";
import { COLLECTION_LABELS, type HistoryRow } from "@/components/library/library-model";
import {
  IDEA_SYNTH_TIMEOUT_MS,
  NOTE_GONE,
  NO_CARD,
  SYNTH_FAILED,
  embedOrError,
  fallbackDomainName,
  filingArchivesDraft,
  modelOr,
  repairEmbeddings,
  validDraftId,
  type IdeaActionError,
} from "@/lib/idea-filing";

type CardPlan = Extract<NotePlan, { kind: "card" }>;

/** Same discriminated-result shape the taxonomy and skill actions use. */
export type SkillFreeResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface SubmitIdeaInput {
  /**
   * Omit to have the Field chosen automatically — see `field-routing.ts`.
   *
   * Domains have been discovered automatically since the beginning; the Field
   * was the one structural decision still forced on the user, and the one
   * they were least able to make quickly before having written the idea down.
   */
  fieldId?: string;
  collectionLabel: CollectionLabel;
  content: IdeaContent;
  /**
   * Bypasses Domain discovery and files the Idea here directly.
   *
   * Without this, a hand-created Domain is unreachable: routing picks a
   * Domain by finding the nearest existing *Idea* and taking its Domain, so
   * an empty Domain has nothing to match against and can never receive its
   * first Idea. Manual placement is the escape hatch — and it is the whole
   * point of being able to create a Domain by hand.
   *
   * Deduplication still runs. Where a node goes and whether it should exist
   * are independent questions.
   */
  domainId?: string;
  /**
   * The quick-capture IDEA_DRAFT this idea finishes (/add?draft=<id>, or
   * fileNote). On created, merged, linked or enriched the server
   * archives it (updateMany where id, userId, kind IDEA_DRAFT, archivedAt
   * null), so the Inbox empties itself; a missing draft is ignored and a
   * saturated result keeps it. Validated, at most 64 characters.
   */
  draftId?: string;
  /**
   * Other wordings of the question, same answer (idea-variants.ts): a review shows the original or one of these at
   * random. Only for the formats whose question is a written prompt; cleaned on the server. Saved beside the new
   * idea (never read by dedup, the embedding or difficulty), or with the card it merges into (keepWordings).
   */
  variants?: string[];
  /**
   * A note being filed (idea-filing.ts; server callers only), with its id as
   * `draftId`. `text` is the user's words and always the card's answer;
   * `front` the cue it stands under until a model question replaces it, or
   * the user's own question (`exactFront`), which nothing replaces. The card
   * takes the note's id and date, and archives the note in the same
   * transaction. A near-duplicate is attached to the card it matches
   * ('merged'); any other close match is linked. Never 'saturated'.
   * `subject`: a quick log, 2 to 4 words that name a subject. One model call
   * writes its question and answer first, and that card is what is filed.
   */
  note?: { text: string; front: string; exactFront: boolean; createdAt: Date; subject?: boolean };
}

/** What became of the other wordings sent: how many are kept, or why they aren't (the card stands either way). */
export interface WordingsResult {
  saved: number;
  error: string | null;
}

export type SubmitIdeaResult =
  | {
      status: "created";
      ideaId: string;
      domainId: string;
      classification: "NOVELTY" | "EXPANSION" | "MANUAL";
      decision: DedupDecision;
      /**
       * Present only when the Field was chosen automatically, so the UI can
       * say where the idea landed and on what evidence. A `WEAK` basis means
       * nothing fitted well and the user should be offered a new Field.
       */
      routedField?: FieldChoice;
      /** The exact review points this creation credited to the Domain (its yield, focus included). */
      points: number;
      /** Set when today's focus Field paid more for it: the multiplier actually applied. */
      focus: { fieldName: string; multiplier: number } | null;
      fieldName: string;
      domainName: string;
      /** The wordings saved besides the original (0 when none were given), or why they weren't. */
      variants?: WordingsResult;
    }
  /** `variants`: the other wordings typed for it, now kept with the card it matched. */
  | { status: "merged"; targetIdeaId: string; similarity: number; decision: DedupDecision; variants?: WordingsResult }
  | {
      status: "saturated";
      matchedIdeaId: string;
      domainId: string;
      similarity: number;
      decision: DedupDecision;
    }
  /**
   * A known failure (the embedding service unreachable or timed out),
   * returned rather than thrown because production hides thrown messages.
   * Nothing was written; the form shows `message` and keeps every field.
   */
  | { status: "error"; message: string };

/**
 * One IDEA_CREATE row in the life ledger (activity.ts) for a new Idea: the
 * points its creation credited, and a day that counts toward the streak
 * (unless the app filed a note captured on an earlier day: nothing was done
 * today). Keyed by the Idea, so it can only ever be recorded once.
 */
async function recordIdeaCreated(userId: string, ideaId: string, yieldPoints: number, at: Date, countsForStreak = true): Promise<void> {
  await recordActivity(userId, {
    source: "IDEA_CREATE",
    sink: "DOMAIN",
    xp: yieldPoints,
    sourceId: ideaId,
    occurredAt: at,
    countsForStreak,
    dedupeKey: `idea:${ideaId}`,
  });
}

/** Room for the pooler on a cold start; the default 5 s can run out there. */
const WRITE_LIMITS = { maxWait: 10_000, timeout: 15_000 };

/**
 * The three writes a new Idea is, in the caller's transaction: the row, its
 * embedding (Prisma Client has no typed API for vector columns, so a raw
 * UPDATE), and its yield on the Domain. All of it lands, or none.
 */
async function writeIdea(tx: Prisma.TransactionClient, data: Prisma.IdeaUncheckedCreateInput, embedding: number[], yieldPoints: number): Promise<Idea> {
  const idea = await tx.idea.create({ data });
  const literal = toVectorLiteral(embedding);
  await tx.$executeRaw`UPDATE "Idea" SET embedding = ${literal}::vector WHERE id = ${idea.id}`;
  await tx.domain.update({ where: { id: idea.domainId }, data: { totalPoints: { increment: yieldPoints } } });
  return idea;
}

/**
 * The Domain's and Field's levels after a new Idea. The Idea is already
 * committed, so a failure is logged, never thrown: thrown, the user would
 * hear that nothing was saved. The nightly job recomputes every level.
 */
async function levelAfterWrite(domainId: string): Promise<void> {
  try {
    await recalculateLeveling(domainId);
  } catch (err) {
    console.error("ideas: the levels were not recomputed (the idea is saved):", err);
  }
}

/** Takes an open note for the card being written. False when another tab filed it first, or it was dropped. */
async function claimNote(tx: Prisma.TransactionClient, userId: string, noteId: string): Promise<boolean> {
  const { count } = await tx.taskTemplate.updateMany({ where: { id: noteId, userId, kind: "IDEA_DRAFT", archivedAt: null }, data: { archivedAt: new Date() } });
  return count > 0;
}

/** What a near-duplicate note is to its match when its words simply join that card. */
const ATTACHES: ReadonlySet<Relation> = new Set<Relation>(["IDENTICAL", "REWORDED", "COVERED"]);

/** The user's exact words under the card they repeat: one row keyed by the note, so it is attached once. */
async function attachNote(userId: string, noteId: string, note: NonNullable<SubmitIdeaInput["note"]>, targetId: string, similarity: number): Promise<boolean> {
  const payload = note.exactFront && !note.front.endsWith("…") ? `${note.front} — ${note.text}` : note.text;
  try {
    const done = await prisma.$transaction(async (tx) => {
      if (!(await claimNote(tx, userId, noteId))) return false;
      await tx.ideaEnrichment.create({ data: { id: noteId, ideaId: targetId, payload, sourceText: note.text, similarity } });
      await tx.idea.update({ where: { id: targetId }, data: { endorsements: { increment: 1 } } });
      return true;
    }, WRITE_LIMITS);
    if (done) invalidate("ideas", "life", "activity");
    return done;
  } catch (err) {
    if (!isDuplicateActivity(err)) throw err;
    // Attached before: only the note is left to clear.
    await archiveIdeaDraft(userId, noteId);
    return false;
  }
}

/**
 * A merge keeps the existing card's wording. When the new wording says
 * anything differently, it is kept under that card, once: a merge never
 * loses words the user typed.
 */
async function keepMergedWording(targetId: string, card: { prompt: string; answer: string }, stored: { prompt: string; answer: string } | null, sourceText: string, similarity: number): Promise<void> {
  if (stored && normalise(card.prompt) === normalise(stored.prompt) && normalise(card.answer) === normalise(stored.answer)) return;
  const payload = [card.prompt, card.answer].filter(Boolean).join(" — ");
  if (await prisma.ideaEnrichment.findFirst({ where: { ideaId: targetId, payload }, select: { id: true } })) return;
  await prisma.ideaEnrichment.create({ data: { ideaId: targetId, payload, sourceText, similarity } });
}

/**
 * The other wordings typed for a card that joined `targetId` (a merge, "Add to that card") are kept too: asked there
 * when they ask for the same answer and there is room (joinVariantsCore), else as text under that card, once. How many;
 * undefined when none were sent.
 */
async function keepWordings(targetId: string, typed: unknown, from: StoredCard, similarity: number): Promise<number | undefined> {
  const count = variantsAllowed(from.questionType) ? cleanVariants(typed).length : 0;
  if (count === 0) return undefined;
  const left = await joinVariantsCore(targetId, typed, from);
  if (left.length > 0) {
    const payload = `Also asked: ${left.join(" / ")}`;
    if (!(await prisma.ideaEnrichment.findFirst({ where: { ideaId: targetId, payload }, select: { id: true } }))) {
      await prisma.ideaEnrichment.create({ data: { ideaId: targetId, payload, sourceText: left.join("\n"), similarity } });
    }
  }
  invalidate("ideas");
  return count;
}

/**
 * The draftId rule: an IDEA_DRAFT this submission finishes leaves the Inbox.
 * Only an open draft of this user's moves (a missing or foreign id matches
 * nothing). Runs after the Idea is written and never fails the submission:
 * a draft left behind is a tidy-up, an error here would invite a retry that
 * files the idea twice.
 */
async function archiveIdeaDraft(userId: string, draftId: string | undefined): Promise<void> {
  const id = validDraftId(draftId);
  if (!id) return;
  try {
    const { count } = await prisma.taskTemplate.updateMany({
      where: { id, userId, kind: "IDEA_DRAFT", archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (count > 0) invalidate("life", "activity");
  } catch (err) {
    console.error("ideas: the Inbox draft could not be archived (the idea is saved):", err);
  }
}

/** A quick log's card, written before it is embedded or compared: a few words alone say too little to do either. An error: the note waits. */
async function writeSubjectCard(words: string) {
  const fields = await prisma.field.findMany({ select: { name: true } });
  if (fields.length === 0) throw new Error("Create a Field before adding ideas. There is nowhere to file this yet.");
  const made = await modelOr(() => synthesizeSubjectCard(fields.map((f) => f.name), words), IDEA_SYNTH_TIMEOUT_MS, () => null, "submitIdea: subject card");
  const sides = made && subjectCardOf({ question: made.atomicPrompt, answer: made.answer, isFact: made.isFact }, words);
  if (!made) return SYNTH_FAILED;
  return sides ? { ...sides, node: made } : NO_CARD;
}

/**
 * Write first, enrich later: when synthesis failed at submit time (or was
 * skipped, or an edit made it stale) the Idea has no title, premise, prompt
 * or tags, and this asks once more after the response. Fills only a row
 * still without a title and still reading as it did, so nothing written
 * since is overwritten; a second failure leaves the Idea exactly as filed.
 *
 * `fromNote`: a note's card gets no premise (the back is already the user's
 * words). `label`: the label the edit kept or set; it stays, and the rest is
 * filled around it.
 */
function refillNodeDataLater(
  ideaId: string,
  fieldName: string,
  contentText: string,
  stored: { questionType: QuestionType; question: string; answer: string },
  opts: { fromNote?: boolean; label?: string } = {}
): void {
  after(async () => {
    const node = await modelOr(() => synthesizeNodeData(fieldName, contentText), IDEA_SYNTH_TIMEOUT_MS, () => null, "ideas: node synthesis retry");
    if (!node) return;
    const unchanged = { id: ideaId, title: opts.label ?? null, atomicPrompt: null, question: stored.question, answer: stored.answer };
    const title = opts.label ?? labelFor([node.title], { ...stored, prompt: node.atomicPrompt });
    const data = { title, corePremise: opts.fromNote ? null : node.corePremise, atomicPrompt: node.atomicPrompt, tags: node.tags };
    try {
      const { count } = await prisma.idea.updateMany({ where: unchanged, data });
      if (count > 0) invalidate("ideas");
    } catch (err) {
      console.error("ideas: node data refill failed (the idea is saved):", err);
    }
  });
}

/**
 * The Domains your open goals (DRAFT or ACTIVE) hold in `fieldId`: each goal's chosen Domains and its current or draft
 * map's bound topics (RoadmapTopic.domainId, not removed or merged), by name. Read only when routing would otherwise
 * make a new Domain. Never throws: a failed read is no candidate, and the idea is filed as before.
 */
async function goalTopicDomainsOf(userId: string, fieldId: string): Promise<TopicDomainCandidate[]> {
  try {
    const goals = await prisma.roadmap.findMany({ where: { userId, fieldId, status: { in: ["DRAFT", "ACTIVE"] } }, select: { id: true, version: true, domainIds: true } });
    if (goals.length === 0) return [];
    const topics = await prisma.roadmapTopic.findMany({
      where: { roadmapId: { in: goals.map((g) => g.id) }, domainId: { not: null }, decision: { notIn: ["REMOVED", "MERGED"] } },
      select: { roadmapId: true, version: true, domainId: true },
    });
    const ids = new Set<string>(goals.flatMap((g) => g.domainIds));
    for (const t of topics) {
      const g = goals.find((x) => x.id === t.roadmapId);
      if (g && t.domainId && (t.version === g.version || t.version === g.version + 1)) ids.add(t.domainId);
    }
    if (ids.size === 0) return [];
    const domains = await prisma.domain.findMany({ where: { id: { in: [...ids] }, fieldId }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } });
    return domains.map((d) => ({ domainId: d.id, name: d.name }));
  } catch (err) {
    console.error("submitIdea: the goal topics weren't read:", err instanceof Error ? err.message : err);
    return [];
  }
}

/**
 * Server-authoritative Idea creation.
 *
 * Two classifiers run here, in order, and they are not the same thing:
 *
 *   1. Deduplication (dedup.ts) — should this node exist at all? A
 *      near-identical match is folded into the existing Idea and no row is
 *      created.
 *   2. Domain routing (domain-discovery.ts) — given that it should exist,
 *      which Domain does it belong to? Reuses the embedding via
 *      `routeFromNearest`, so a submission costs one embedding call
 *      regardless of which branch it takes.
 *
 * The SATURATION band still returns without writing, exactly as before, so
 * the client can offer "Link Idea" — now alongside "Enrich", which merges
 * the candidate into the match instead of creating a sibling.
 *
 * A model hiccup never costs the text. The embedding (which dedup and
 * routing both need) is the one call a submission cannot do without: when it
 * fails or runs past 10 s nothing is written and the honest error comes back
 * as a value, and the form keeps every field. Synthesis and Domain naming
 * have stand-ins (dedup.ts, domain-discovery.ts), so the Idea is filed
 * anyway.
 *
 * A note (`input.note`) is filed by the same path with nobody watching, so
 * it never stops to ask (see SubmitIdeaInput.note), and it waits for its
 * synthesis: a failed one writes nothing and the note stays (SYNTH_FAILED).
 */
export async function submitIdea(input: SubmitIdeaInput): Promise<SubmitIdeaResult> {
  const userId = getCurrentUserId();
  const res = await submitIdeaCore(userId, input);
  // The draftId rule, by outcome (idea-filing.ts ARCHIVES_DRAFT): created and
  // merged take the Inbox draft away; saturated and error keep it.
  if (filingArchivesDraft(res.status)) await archiveIdeaDraft(userId, input.draftId);
  return res;
}

/**
 * The submission for one user: the body of `submitIdea`, which the browser
 * calls and one-box filing reaches (idea-filing.ts). Not exported: every
 * export of a "use server" module is a browser-callable action, and this
 * one takes a userId.
 */
async function submitIdeaCore(userId: string, input: SubmitIdeaInput): Promise<SubmitIdeaResult> {
  const typed = input.note;
  const noteId = validDraftId(input.draftId);
  if (typed && !noteId) return NOTE_GONE;
  // A quick log becomes a whole card first; from here on it is filed as a note with its own question.
  const subject = typed?.subject ? await writeSubjectCard(typed.text) : null;
  if (subject && "status" in subject) return subject;
  const note = typed && subject ? { ...typed, text: subject.back, front: subject.front, exactFront: true } : typed;
  const { question, answer, questionType, answerCaseSensitive } = encodeIdeaContent(
    subject ? { type: "SHORT", question: subject.front, answer: escapeShortAnswer(subject.back) } : input.content
  );
  // A note is read as the user's words alone: a cue the app made up is not part of what it says.
  const own = note && !note.exactFront ? "" : question;
  const contentText = note ? [own, note.text].filter(Boolean).join("\n") : embeddingTextFromStored(questionType, question, answer);
  const card = note ? { type: questionType, prompt: own, answer: note.text } : cardTextFromStored(questionType, question, answer);

  // Progression rather than modifiers alone: the daily focus draw is skewed
  // by which rare emblems are actually equipped, so it needs the loadout.
  const progression = await loadProgression(userId);
  const modifiers = progression.modifiers;

  /**
   * The embedding is computed once, here, and handed to field routing and to
   * `analyzeCandidate` rather than letting each embed again — routing and
   * deduplication ask different questions of the same vector, and embedding
   * is the only model call the write path cannot do without.
   */
  const embedded = await embedOrError(() => embedText(contentText), "submitIdea: embedding");
  if (!Array.isArray(embedded)) return embedded;

  // The Field is chosen automatically when the caller does not name one.
  let fieldId = input.fieldId;
  let routedField: FieldChoice | null = null;
  if (!fieldId) {
    routedField = await pickField(embedded, contentText);
    if (!routedField) {
      // Only reachable with zero Fields in the account. Thrown rather than
      // returned because the result union describes where an Idea *went*,
      // and there is no answer to give — the same treatment the other
      // impossible-precondition paths here already get.
      throw new Error("Create a Field before adding ideas. There is nowhere to file this yet.");
    }
    fieldId = routedField.fieldId;
  }

  const field = await prisma.field.findUniqueOrThrow({ where: { id: fieldId } });
  const mergeThreshold = SIMILARITY_MERGE_MIN + modifiers.dedupThresholdDelta;
  const { decision, embedding, neighbours, targetDomainId } = await analyzeCandidate(
    fieldId,
    field.name,
    contentText,
    card,
    mergeThreshold,
    embedded,
    subject?.node
  );

  const similarity = decision.verdict.match?.similarity ?? decision.confidence_score;

  // A note that repeats a card: its exact words go under that card.
  if (typed && noteId && decision.target_node_id && ATTACHES.has(decision.relation)) {
    if (!(await attachNote(userId, noteId, typed, decision.target_node_id, similarity))) return NOTE_GONE;
    return { status: "merged", targetIdeaId: decision.target_node_id, similarity: decision.confidence_score, decision };
  }

  if (decision.action === "MERGE_EXACT" && decision.target_node_id) {
    const kept = neighbours.find((n) => n.id === decision.target_node_id);
    await keepMergedWording(decision.target_node_id, card, kept ? cardTextFromStored(kept.questionType, kept.question, kept.answer) : null, contentText, similarity);
    // Before the merge counts: a failure here is thrown with every word still in the form, and trying again adds nothing twice.
    const wordings = await keepWordings(decision.target_node_id, input.variants, { questionType, question, answer }, similarity);
    await mergeIntoNode(decision.target_node_id, decision.node_data?.tags ?? []);
    return {
      status: "merged",
      targetIdeaId: decision.target_node_id,
      similarity: decision.confidence_score,
      decision,
      ...(wordings ? { variants: { saved: wordings, error: null } } : {}),
    };
  }

  const nearest = neighbours[0] ?? null;

  // The card that stopped the submission is not always the nearest: a
  // conflicting answer third in line outranks a loose paraphrase first.
  if (!note && decision.action === "SATURATION" && decision.target_node_id && targetDomainId) {
    return {
      status: "saturated",
      matchedIdeaId: decision.target_node_id,
      domainId: targetDomainId,
      similarity,
      decision,
    };
  }

  // Explicit placement short-circuits routing entirely.
  let domain;
  let classification: "NOVELTY" | "EXPANSION" | "MANUAL";
  let nSimilar: number;
  // A note close to a card without repeating it (more detail, a conflict, the opposite) becomes its own card, beside
  // the match and linked to it.
  const linkTo = note && decision.action === "SATURATION" && targetDomainId ? decision.target_node_id : null;

  // Nobody is watching a note being filed, and its question is the model's to write: without it the note waits, whole,
  // and nothing (no Domain either) is written. dedup.ts asks for a new card only, so a linked one is asked for here.
  let node: Pick<DedupNodeData, "title" | "core_premise" | "atomic_prompt" | "tags"> | null = decision.node_data;
  if (linkTo && !node) {
    const made = subject?.node ?? (await modelOr(() => synthesizeNodeData(field.name, contentText), IDEA_SYNTH_TIMEOUT_MS, () => null, "submitIdea: node synthesis"));
    node = made && { title: made.title, core_premise: made.corePremise, atomic_prompt: made.atomicPrompt, tags: made.tags };
  }
  if (note && !node) return SYNTH_FAILED;

  if (linkTo && targetDomainId) {
    domain = await prisma.domain.findUniqueOrThrow({ where: { id: targetDomainId } });
    classification = "EXPANSION";
    nSimilar = await countSimilarInDomain(domain.id, embedding);
  } else if (input.domainId) {
    domain = await prisma.domain.findFirstOrThrow({
      where: { id: input.domainId, fieldId },
    });
    classification = "MANUAL";
    nSimilar = await countSimilarInDomain(domain.id, embedding);
  } else {
    // Cleared: dedup has read this card against its neighbours and found it
    // new, even where a sibling fact sits above the saturation line.
    const routing = await routeFromNearest(embedding, nearest, true);

    // Unreachable: dedup returns above for anything it stops, and the
    // cleared route never reports SATURATION. Narrowing the union rather
    // than casting keeps that guarantee checked.
    if (routing.classification === "SATURATION") {
      return {
        status: "saturated",
        matchedIdeaId: routing.matchedIdeaId,
        domainId: routing.domainId,
        similarity: routing.similarity,
        decision,
      };
    }

    // Before a new Domain is made, a topic your open goals hold in this Field takes the idea when its words name it
    // (topic-idea-routing.ts, roadmap ruling N10): a topic's Domain starts empty, so no nearest Idea can reach it.
    const topic = routing.classification === "NOVELTY" ? topicDomainForIdea(contentText, await goalTopicDomainsOf(userId, fieldId)) : null;
    domain = topic
      ? await prisma.domain.findUniqueOrThrow({ where: { id: topic.domainId } })
      : routing.classification === "NOVELTY"
        ? await createNoveltyDomain(fieldId, field.name, contentText, node?.tags ?? [])
        : await prisma.domain.findUniqueOrThrow({ where: { id: routing.domainId } });
    classification = topic ? "EXPANSION" : routing.classification;
    nSimilar = topic ? await countSimilarInDomain(topic.domainId, embedding) : routing.nSimilar;
  }

  const base = XP_BASE[questionType];
  // The daily focus Field pays more for new Ideas. Applied to the *yield*
  // rather than the base so it compounds with the decay and floor the rest
  // of the curve already applies, instead of quietly bypassing them.
  const focus = await loadDailyFocus(userId, progression.activeSkills);
  const focusMultiplier = focus && focus.fieldId === fieldId ? focus.multiplier : 1;
  const yieldPoints =
    yieldXp(base, nSimilar, modifiers.lambda, modifiers.yieldFloorFraction) * focusMultiplier;
  const dueDate = new Date();
  const level = 1;
  const plan: CardPlan | null = note ? { kind: "card", front: question, back: note.text, exactFront: note.exactFront } : null;
  const front = plan ? cardFrontOf(node?.atomic_prompt, plan) : question;

  const data: Prisma.IdeaUncheckedCreateInput = {
    // A note's card is the note: same id (so it is filed once and its link keeps working), same date.
    ...(note && noteId ? { id: noteId, createdAt: note.createdAt } : {}),
    ...(linkTo ? { linkedIdeaIds: [linkTo] } : {}),
    domainId: domain.id,
    collectionLabel: input.collectionLabel,
    level,
    basePoints: base,
    yieldPoints,
    question: front,
    questionType,
    answer,
    answerCaseSensitive: answerCaseSensitive === true,
    dueDate,
    graceEndsAt: graceEndsAt(dueDate, level, modifiers.graceExtraDays),
    // Scored from the stored form, so the same function serves creation and
    // backfill and neither can drift from the other.
    difficulty: estimateDifficulty(questionType, front, answer).score,
    // Null when synthesis failed or timed out (dedup.ts): filed anyway,
    // and refilled after the response below. A note never gets a premise
    // (unless its answer was written for it), and is never filed without the rest.
    // The label (idea-label.ts): a quick log's own words first, else the model's, never one that gives the answer away.
    title: node && labelFor([subject && !subject.node.isFact ? typed?.text : null, node.title], { questionType, question: front, answer, prompt: node.atomic_prompt }),
    corePremise: note && !subject ? null : node?.core_premise,
    atomicPrompt: node?.atomic_prompt,
    tags: node?.tags ?? [],
  };

  let idea: Idea | null;
  try {
    idea = await prisma.$transaction(async (tx) => {
      const claimed = noteId ? await claimNote(tx, userId, noteId) : false;
      if (note && !claimed) return null;
      // A note finished on /add is its card too: same id, so its link keeps working and Undo can tell.
      if (claimed && noteId) data.id = noteId;
      return writeIdea(tx, data, embedding, yieldPoints);
    }, WRITE_LIMITS);
  } catch (err) {
    // The note's card already stands: nothing was written twice, and the note leaves the Inbox.
    if (!note || !isDuplicateActivity(err)) throw err;
    await archiveIdeaDraft(userId, input.draftId);
    idea = null;
  }
  // Another tab filed the note, or it was dropped meanwhile; runIdeaFiling looks up which.
  if (!idea) return NOTE_GONE;
  if (noteId) invalidate("life", "activity");

  // Attribution is derived data: it must never be able to lose a submission
  // the user actually typed, and nothing in the response depends on it. So
  // it runs after the response, outside the write path above.
  after(async () => {
    await assignIdeaAttribution(idea.id, domain.id, contentText, questionType);
  });
  // The life ledger's record of it: sink DOMAIN, because the yield was just
  // credited to the Domain above and must never be paid again as life XP.
  // A separate after() so a failed attribution cannot drop the streak row.
  // A note is recorded when it is filed; one from an earlier day keeps no day.
  after(async () => {
    const at = note ? dueDate : idea.createdAt;
    await recordIdeaCreated(userId, idea.id, yieldPoints, at, !note || dayKeyOf(note.createdAt) === dayKeyOf(at));
  });
  if (!node) refillNodeDataLater(idea.id, field.name, contentText, { questionType, question, answer });
  await levelAfterWrite(domain.id);

  // Other wordings of the question (fail soft: the idea stands without them, and the form says why).
  let variants: WordingsResult | undefined;
  if (variantsAllowed(questionType) && Array.isArray(input.variants) && input.variants.length > 0) {
    const saved = await saveVariantsCore(idea.id, input.variants, promptOfQuestion(questionType, question));
    variants = saved.ok ? { saved: saved.value.length, error: null } : { saved: 0, error: saved.error };
  }

  return {
    status: "created",
    ideaId: idea.id,
    domainId: domain.id,
    classification,
    decision,
    ...(routedField ? { routedField } : {}),
    points: yieldPoints,
    focus: focusMultiplier > 1 && focus ? { fieldName: focus.fieldName, multiplier: focusMultiplier } : null,
    fieldName: field.name,
    domainName: domain.name,
    ...(variants ? { variants } : {}),
  };
}

// ============================================================================
// One idea, several cards (idea-split.ts)
// ============================================================================

export interface SaveIdeaCardsInput {
  /** `id` is made by the browser and becomes the idea's: sent again after a lost reply, nothing is saved twice. */
  cards: { id: string; content: IdeaContent; anyway?: boolean }[];
  /** Omit to have the Field chosen from the words. The set stays together: one Field, one Domain. */
  fieldId?: string;
  domainId?: string;
  /** The note the text came from. The first card saved files it. */
  draftId?: string;
  /** What the text is about (splitIdea's topic): a new Domain's name. */
  topic?: string | null;
  collectionLabel: CollectionLabel;
}

export type SavedIdeaCard =
  | { id: string; status: "saved"; ideaId: string }
  /** You have it already: nothing was written. Sent again with `anyway`, it is saved beside its match and linked to it. */
  | { id: string; status: "owned"; ideaId: string; label: string; relation: Relation; answer: string }
  | { id: string; status: "invalid"; message: string };

export type SaveIdeaCardsResult =
  | {
      status: "done";
      cards: SavedIdeaCard[];
      /** Points credited to the Domain by this save. */
      points: number;
      focus: { fieldName: string; multiplier: number } | null;
      /** Where they went; null when nothing was saved. */
      place: { fieldId: string; fieldName: string; domainId: string; domainName: string; made: boolean } | null;
    }
  | IdeaActionError;

const cosineOf = (a: readonly number[], b: readonly number[]) => {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? dot / Math.sqrt(aa * bb) : 0;
};

/**
 * Saves the cards an idea was split into. No language model is called: the
 * browser's rules wrote the cards (idea-split.ts), the labels are cut from
 * their questions, and a new Domain takes the text's own subject for a name.
 * Each card costs one embedding, for the duplicate check and routing. When
 * that service is down the cards are saved all the same: an exact repeat is
 * still caught, the words choose the place, and the embeddings are filled in
 * later (repairEmbeddings).
 *
 * Cards of one idea read alike, so each is compared only with what was there
 * before them, never with each other.
 */
export async function saveIdeaCards(input: SaveIdeaCardsInput): Promise<SaveIdeaCardsResult> {
  const userId = getCurrentUserId();
  try {
    return await saveIdeaCardsCore(userId, input);
  } catch (err) {
    // The same save, twice at once: the other one has written them by now, and this one finds them.
    if (!isDuplicateActivity(err)) throw err;
    return saveIdeaCardsCore(userId, input);
  }
}

async function saveIdeaCardsCore(userId: string, input: SaveIdeaCardsInput): Promise<SaveIdeaCardsResult> {
  const sent = Array.isArray(input?.cards) ? input.cards.slice(0, SPLIT_MAX_CARDS) : [];
  if (sent.length === 0) return { status: "error", message: "There is no card to save." };
  const noteId = validDraftId(input.draftId);
  const label = (COLLECTION_LABELS as readonly string[]).includes(input.collectionLabel) ? input.collectionLabel : "BOOK";

  const results = new Map<string, SavedIdeaCard>();
  const cards: { id: string; anyway: boolean; type: QuestionType; question: string; answer: string; caseSensitive: boolean; text: string }[] = [];
  for (const c of sent) {
    const id = validDraftId(c?.id);
    if (!id || results.has(id) || cards.some((x) => x.id === id)) continue;
    const clean = cleanEditContent(c.content);
    if (!clean.ok) {
      results.set(id, { id, status: "invalid", message: clean.error });
      continue;
    }
    const e = encodeIdeaContent(clean.content);
    cards.push({ id, anyway: c.anyway === true, type: e.questionType, question: e.question, answer: e.answer, caseSensitive: e.answerCaseSensitive === true, text: embeddingTextFromStored(e.questionType, e.question, e.answer) });
  }
  const answer = (rest: Omit<Extract<SaveIdeaCardsResult, { status: "done" }>, "status" | "cards">): SaveIdeaCardsResult => ({
    status: "done",
    cards: sent.flatMap((c) => results.get(c?.id) ?? []),
    ...rest,
  });

  // Saved by an earlier try whose answer was lost, or the same words saved before (with a full stop or without).
  const bare = (s: string) => s.replace(/\.$/, "");
  const before = await prisma.idea.findMany({
    where: { OR: [{ id: { in: [...cards.map((c) => c.id), ...(noteId ? [noteId] : [])] } }, ...cards.map((c) => ({ questionType: c.type, question: { in: [bare(c.question), `${bare(c.question)}.`] }, answer: { in: [bare(c.answer), `${bare(c.answer)}.`] }, isArchived: false }))] },
    select: { id: true, questionType: true, question: true, answer: true, title: true, corePremise: true, atomicPrompt: true, yieldPoints: true, domain: { select: { id: true, name: true, field: { select: { id: true, name: true } } } } },
  });
  const wordsOf = (x: { question: string; answer: string }, type: QuestionType) => JSON.stringify([type, x.question, x.answer]);
  const earlier: (typeof before)[number][] = [];
  const matches = new Map<string, { ideaId: string; label: string; relation: Relation; answer: string }>();
  const taken = new Set<string>();
  for (const c of cards) {
    const written = noteId ? before.find((b) => b.id === noteId && wordsOf(b, b.questionType) === wordsOf(c, c.type)) : undefined;
    // The note's id may have gone to another card of the set than the one that asked for it.
    const own = written ?? before.find((b) => b.id === c.id);
    if (own && wordsOf(own, own.questionType) === wordsOf(c, c.type)) {
      earlier.push(own);
      results.set(c.id, { id: c.id, status: "saved", ideaId: own.id });
      continue;
    }
    // That id is another card's: this one gets its own from the database.
    if (own) taken.add(c.id);
    const same = before.find((b) => b.questionType === c.type && bare(b.question) === bare(c.question) && bare(b.answer) === bare(c.answer));
    if (same) matches.set(c.id, { ideaId: same.id, label: labelOf({ ...same, prompt: same.atomicPrompt }), relation: "IDENTICAL", answer: displayAnswer(same.questionType, same.answer) });
  }
  const open = cards.filter((c) => !results.has(c.id));
  const was = earlier[0]?.domain;
  /** What the earlier try wrote, when this one writes nothing. */
  const already = { points: earlier.reduce((n, x) => n + x.yieldPoints, 0), focus: null, place: was ? { fieldId: was.field.id, fieldName: was.field.name, domainId: was.id, domainName: was.name, made: false } : null };
  if (open.length === 0) return answer(already);

  const [progression, vectors] = await Promise.all([
    loadProgression(userId),
    Promise.all(open.map(async (c) => {
      const v = await embedOrError(() => embedText(c.text), "saveIdeaCards: embedding");
      return Array.isArray(v) ? v : null;
    })),
  ]);
  const modifiers = progression.modifiers;
  const vectorOf = new Map(open.map((c, i) => [c.id, vectors[i]]));
  const known = vectors.filter((v) => v !== null);
  /** Where the set as a whole points. */
  const middle = known.length > 0 ? known[0].map((_, i) => known.reduce((n, v) => n + v[i], 0) / known.length) : null;
  const allText = open.map((c) => c.text).join("\n");

  const fieldId = input.fieldId ?? (await pickField(middle, allText))?.fieldId;
  const field = fieldId ? await prisma.field.findUnique({ where: { id: fieldId }, select: { id: true, name: true } }) : null;
  if (!field) return { status: "error", message: input.fieldId ? "That Field is gone. Choose another one." : "Create a Field first. There is nowhere to put this yet." };

  await Promise.all(
    open.map(async (c) => {
      const v = vectorOf.get(c.id);
      if (!v || matches.has(c.id)) return;
      const seen = await previewCandidate(field.id, cardTextFromStored(c.type, c.question, c.answer), c.text, SIMILARITY_MERGE_MIN + modifiers.dedupThresholdDelta, v);
      if (seen.action === "CREATE_NEW_NODE" || !seen.verdict.match) return;
      const m = await prisma.idea.findUnique({ where: { id: seen.verdict.match.id }, select: { id: true, title: true, questionType: true, question: true, answer: true, corePremise: true, atomicPrompt: true } });
      if (m) matches.set(c.id, { ideaId: m.id, label: labelOf({ ...m, prompt: m.atomicPrompt }), relation: seen.verdict.relation, answer: displayAnswer(m.questionType, m.answer) });
    })
  );
  // A card that matches itself was written just now, by the same save sent before: that one's answer is this one's.
  if (open.some((c) => matches.get(c.id)?.ideaId === c.id && !taken.has(c.id))) return saveIdeaCardsCore(userId, input);
  for (const c of open) {
    const m = matches.get(c.id);
    if (m && !c.anyway) results.set(c.id, { id: c.id, status: "owned", ...m });
  }
  const fresh = open.filter((c) => !results.has(c.id));
  if (fresh.length === 0) return answer(already);

  // One place for the set: the Domain chosen, else the one named like the text's subject, else the nearest cards', else
  // a topic of an open goal, else a new one.
  const topic = cleanModelDomainName(input.topic ?? "");
  let domain: { id: string; name: string } | null = null;
  let made = false;
  if (input.domainId) {
    domain = await prisma.domain.findFirst({ where: { id: input.domainId, fieldId: field.id }, select: { id: true, name: true } });
    if (!domain) return { status: "error", message: "That Topic is gone. Choose another one." };
  }
  if (!domain && topic) domain = await prisma.domain.findFirst({ where: { fieldId: field.id, name: sameDomainName(topic) }, select: { id: true, name: true } });
  if (!domain && middle) {
    const route = await routeFromNearest(middle, (await findNearestNodes(field.id, middle, 1))[0] ?? null, true);
    if (route.classification === "EXPANSION") domain = await prisma.domain.findUnique({ where: { id: route.domainId }, select: { id: true, name: true } });
  }
  if (!domain) {
    const goal = topicDomainForIdea(allText, await goalTopicDomainsOf(userId, field.id));
    if (goal) domain = { id: goal.domainId, name: goal.name };
  }
  if (!domain) {
    ({ domain, made } = await namedDomain(field.id, topic || cleanModelDomainName(fallbackDomainName(field.name, [], allText)) || "Notes"));
  }
  const domainId = domain.id;

  const focus = await loadDailyFocus(userId, progression.activeSkills);
  const pays = focus && focus.fieldId === field.id ? focus.multiplier : 1;
  // Each card is worth what it would be alone, after the ones before it in the set.
  const crowd = await Promise.all(fresh.map((c) => { const v = vectorOf.get(c.id); return v ? countSimilarInDomain(domainId, v) : 0; }));
  const now = new Date();
  const rows = fresh.map((c, i) => {
    const v = vectorOf.get(c.id);
    const siblings = v ? fresh.slice(0, i).filter((x) => { const w = vectorOf.get(x.id); return w && cosineOf(v, w) >= SIMILARITY_N_SIMILAR_MIN; }).length : 0;
    const base = XP_BASE[c.type];
    const match = matches.get(c.id);
    const row: Prisma.IdeaCreateManyInput & { yieldPoints: number } = {
      ...(taken.has(c.id) ? {} : { id: c.id }),
      domainId,
      collectionLabel: label,
      level: 1,
      basePoints: base,
      yieldPoints: yieldXp(base, crowd[i] + siblings, modifiers.lambda, modifiers.yieldFloorFraction) * pays,
      question: c.question,
      questionType: c.type,
      answer: c.answer,
      answerCaseSensitive: c.caseSensitive,
      // A millisecond apart, so they list in the order they were written.
      createdAt: new Date(now.getTime() + i),
      dueDate: now,
      graceEndsAt: graceEndsAt(now, 1, modifiers.graceExtraDays),
      difficulty: estimateDifficulty(c.type, c.question, c.answer).score,
      title: labelFor([], { questionType: c.type, question: c.question, answer: c.answer, prompt: null }),
      tags: [],
      linkedIdeaIds: match ? [match.ideaId] : [],
    };
    return row;
  });
  const points = rows.reduce((n, r) => n + r.yieldPoints, 0);

  const ids = await prisma.$transaction(async (tx) => {
    // The note becomes a card: the one that asked for its id, else the first. Undo and the note's link look for it there.
    if (noteId && (await claimNote(tx, userId, noteId)) && !rows.some((r) => r.id === noteId)) rows[0].id = noteId;
    const written = await tx.idea.createManyAndReturn({ data: rows, select: { id: true } });
    const embedded = written.flatMap((w, i) => { const v = vectorOf.get(fresh[i].id); return v ? [Prisma.sql`(${w.id}, ${toVectorLiteral(v)})`] : []; });
    if (embedded.length > 0) await tx.$executeRaw`UPDATE "Idea" AS i SET embedding = v.e::vector FROM (VALUES ${Prisma.join(embedded)}) AS v(id, e) WHERE i.id = v.id`;
    await tx.domain.update({ where: { id: domainId }, data: { totalPoints: { increment: points } } });
    return written.map((w) => w.id);
  }, WRITE_LIMITS).catch(async (err) => {
    // The Topic made for these cards goes with them, unless something is in it by now.
    if (made) await prisma.domain.deleteMany({ where: { id: domainId, ideas: { none: {} } } }).catch(() => undefined);
    throw err;
  });
  fresh.forEach((c, i) => results.set(c.id, { id: c.id, status: "saved", ideaId: ids[i] }));
  invalidate("ideas", "fields", ...(noteId ? (["life", "activity"] as const) : []));

  after(async () => {
    // One after another: each blends into the Domain's own split.
    for (const [i, c] of fresh.entries()) await assignIdeaAttribution(ids[i], domainId, c.text, c.type).catch((err) => console.error("saveIdeaCards: attribute", err));
  });
  after(async () => {
    for (const [i, r] of rows.entries()) await recordIdeaCreated(userId, ids[i], r.yieldPoints, now).catch((err) => console.error("saveIdeaCards: ledger", err));
  });
  if (known.length < open.length) after(() => repairEmbeddings(SPLIT_MAX_CARDS));
  await levelAfterWrite(domainId);

  return answer({
    points: points + earlier.reduce((n, x) => n + x.yieldPoints, 0),
    focus: pays > 1 && focus ? { fieldName: focus.fieldName, multiplier: pays } : null,
    place: { fieldId: field.id, fieldName: field.name, domainId, domainName: domain.name, made },
  });
}

export interface PreviewIdeaInput {
  /** Omit to have the Field guessed from the content, exactly as submitIdea would (field-routing.ts). */
  fieldId?: string;
  content: IdeaContent;
}

export interface PreviewIdeaResult extends CandidatePreview {
  /** Base points for this question type, before saturation decay. */
  basePoints: number;
  /**
   * What the submission would be worth given the neighbours found, today's
   * focus included. An estimate: filing can land it beside other neighbours.
   */
  projectedPoints: number;
  /** The Field the check ran against. */
  fieldId: string;
  fieldName: string;
  /** Present when the Field was guessed: how, and how sure. */
  routedField?: FieldChoice;
  /** Today's focus multiplier when this Field is today's focus, else null. */
  focusMultiplier: number | null;
}

/**
 * Read-only "what would happen if I submitted this".
 *
 * Writes nothing and creates no Idea — it exists so a near-duplicate can be
 * discovered *before* the user commits, rather than being told after the
 * fact that their submission was folded into something else. Costs one
 * embedding call; no synthesis (see `previewCandidate`). When the embedding
 * service is unreachable the check cannot run, and says so as a value.
 */
export async function previewIdea(input: PreviewIdeaInput): Promise<PreviewIdeaResult | IdeaActionError> {
  const { question, answer, questionType } = encodeIdeaContent(input.content);
  const contentText = embeddingTextFromStored(questionType, question, answer);
  const card = cardTextFromStored(questionType, question, answer);

  const userId = getCurrentUserId();
  // Progression first: the DEDUP_PRECISION skill moves the merge line, and the
  // preview must draw it where the submission will; the loadout also skews
  // today's focus, which the projected payout includes.
  const progression = await loadProgression(userId);
  const modifiers = progression.modifiers;

  // One embedding, shared by the Field guess and the neighbour search, as in
  // submitIdea; cached (gemini.ts), so the submission after it pays nothing.
  const embedded = await embedOrError(() => embedText(contentText), "previewIdea: embedding");
  if (!Array.isArray(embedded)) return embedded;

  // The same guess submitIdea makes when no Field is named.
  let fieldId = input.fieldId;
  let routedField: FieldChoice | null = null;
  if (!fieldId) {
    routedField = await pickField(embedded, contentText);
    if (!routedField) throw new Error("Create a Field before adding ideas. There is nowhere to file this yet.");
    fieldId = routedField.fieldId;
  }
  const field = await prisma.field.findUniqueOrThrow({ where: { id: fieldId }, select: { name: true } });

  const [preview, focus] = await Promise.all([
    previewCandidate(fieldId, card, contentText, SIMILARITY_MERGE_MIN + modifiers.dedupThresholdDelta, embedded),
    loadDailyFocus(userId, progression.activeSkills),
  ]);
  const focusMultiplier = focus && focus.fieldId === fieldId && focus.multiplier > 1 ? focus.multiplier : null;

  const basePoints = XP_BASE[questionType];
  return {
    ...preview,
    basePoints,
    projectedPoints:
      yieldXp(basePoints, preview.nSimilar, modifiers.lambda, modifiers.yieldFloorFraction) * (focusMultiplier ?? 1),
    fieldId,
    fieldName: field.name,
    ...(routedField ? { routedField } : {}),
    focusMultiplier,
  };
}

export interface EnrichIdeaInput {
  targetIdeaId: string;
  content: IdeaContent;
  similarity: number;
  /** Other wordings of the question (SubmitIdeaInput.variants): kept with that card once it is enriched. */
  variants?: string[];
  /**
   * The quick-capture IDEA_DRAFT this idea finishes (/add?draft=<id>, or
   * fileNote). On created, merged, linked or enriched the server
   * archives it (updateMany where id, userId, kind IDEA_DRAFT, archivedAt
   * null), so the Inbox empties itself; a missing draft is ignored and a
   * saturated result keeps it. Validated, at most 64 characters.
   */
  draftId?: string;
}

/**
 * Resolves a SATURATION verdict the other way from `linkIdea`: instead of
 * creating a sibling Idea with a graph edge, fold the candidate's new
 * detail into the matched node as an IdeaEnrichment.
 *
 * Creates no Idea and awards no XP — see `enrichNode`. `linkIdea` remains
 * the path that does both, so the choice between them is a real one:
 * link when the candidate is its own idea that merely resembles another,
 * enrich when it is more detail about the same idea.
 *
 * Enriched archives the Inbox draft (the draftId rule); no new information
 * and a failed synthesis keep it, and the failure comes back as a value.
 */
export async function enrichIdea(input: EnrichIdeaInput): Promise<(EnrichResult & { variants?: WordingsResult }) | IdeaActionError> {
  const { question, answer, questionType } = encodeIdeaContent(input.content);
  const contentText = embeddingTextFromStored(questionType, question, answer);
  const res = await enrichNode(input.targetIdeaId, contentText, input.similarity);
  if (res.status === "enriched") await archiveIdeaDraft(getCurrentUserId(), input.draftId);
  else return res;
  // The detail is in already, and a second try would add it twice: a failure here is said, with the words, not thrown.
  try {
    const saved = await keepWordings(input.targetIdeaId, input.variants, { questionType, question, answer }, input.similarity);
    return saved ? { ...res, variants: { saved, error: null } } : res;
  } catch (err) {
    console.error("enrichIdea: the other wordings weren't kept (the detail is saved):", err);
    return { ...res, variants: { saved: 0, error: `Your other wordings weren't saved. Add them on that card: ${cleanVariants(input.variants).join(" / ")}` } };
  }
}

export interface LinkIdeaInput {
  content: IdeaContent;
  collectionLabel: CollectionLabel;
  existingIdeaId: string;
  /** Other wordings of the question, kept as submitIdea keeps them (SubmitIdeaInput.variants). */
  variants?: string[];
  /**
   * The quick-capture IDEA_DRAFT this idea finishes (/add?draft=<id>, or
   * fileNote). On created, merged, linked or enriched the server
   * archives it (updateMany where id, userId, kind IDEA_DRAFT, archivedAt
   * null), so the Inbox empties itself; a missing draft is ignored and a
   * saturated result keeps it. Validated, at most 64 characters.
   */
  draftId?: string;
}

export interface LinkIdeaResult {
  ideaId: string;
  domainId: string;
  /** The exact review points this creation credited to the Domain. */
  points: number;
  fieldName: string;
  domainName: string;
  /** Present when wordings were sent. The card stands either way; `error` says they didn't save. */
  variants?: WordingsResult;
}

/** The card an earlier try at this same link already made, when its answer never reached the form. */
function linkedAlready(tx: Prisma.TransactionClient, card: StoredCard, existingId: string) {
  return tx.idea.findFirst({
    where: { ...card, isArchived: false, linkedIdeaIds: { has: existingId } },
    select: { id: true, domainId: true, yieldPoints: true, domain: { select: { name: true, field: { select: { name: true } } } } },
  });
}

/**
 * Spec section 1 ("Real-Time ML UI/UX & Domain Discovery"): "Linking:
 * Clicking 'Link Idea' appends the existing Idea's ID to the new entry's
 * linkedIdeaIds, building a knowledge graph." This is how a SATURATION
 * result from submitIdea gets resolved instead of being dropped outright —
 * the new Idea still gets created, in the same Domain as its match, with
 * linkedIdeaIds recording the connection.
 *
 * Like submitIdea, it never loses the text to a model hiccup: an
 * unreachable embedding service writes nothing and comes back as a value;
 * failed synthesis files the Idea without node data and refills it later.
 * Linked archives the Inbox draft (the draftId rule).
 *
 * Sent again after a lost reply, it answers with the card the first try made
 * (linkedAlready): looked for before any model call, and again under a lock
 * where the card is written, since the first try may still be running.
 */
export async function linkIdea(input: LinkIdeaInput): Promise<LinkIdeaResult | IdeaActionError> {
  const existing = await prisma.idea.findUniqueOrThrow({ where: { id: input.existingIdeaId } });
  const domain = await prisma.domain.findUniqueOrThrow({
    where: { id: existing.domainId },
    include: { field: { select: { name: true } } },
  });
  const { question, answer, questionType, answerCaseSensitive } = encodeIdeaContent(input.content);
  const contentText = embeddingTextFromStored(questionType, question, answer);
  const card: StoredCard = { questionType, question, answer };
  const answerWith = async (made: NonNullable<Awaited<ReturnType<typeof linkedAlready>>>): Promise<LinkIdeaResult> => {
    await archiveIdeaDraft(getCurrentUserId(), input.draftId);
    const saved = await keepWordings(made.id, input.variants, card, 1);
    return {
      ideaId: made.id,
      domainId: made.domainId,
      points: made.yieldPoints,
      fieldName: made.domain.field.name,
      domainName: made.domain.name,
      ...(saved ? { variants: { saved, error: null } } : {}),
    };
  };
  const before = await linkedAlready(prisma, card, existing.id);
  if (before) return answerWith(before);

  // A linked Idea is still a node in its own right — it gets the same
  // node data as one created through submitIdea, or it would be invisible
  // to title/tag search and unusable as a dedup target later.
  const userId = getCurrentUserId();
  const [embedding, node, modifiers] = await Promise.all([
    embedOrError(() => embedText(contentText), "linkIdea: embedding"),
    modelOr(() => synthesizeNodeData(domain.field.name, contentText), IDEA_SYNTH_TIMEOUT_MS, () => null, "linkIdea: node synthesis"),
    loadModifiers(userId),
  ]);
  if (!Array.isArray(embedding)) return embedding;
  const base = XP_BASE[questionType];
  const nSimilar = await countSimilarInDomain(existing.domainId, embedding);
  const yieldPoints = yieldXp(base, nSimilar, modifiers.lambda, modifiers.yieldFloorFraction);
  const dueDate = new Date();
  const level = 1;

  const data: Prisma.IdeaUncheckedCreateInput = {
    domainId: existing.domainId,
    collectionLabel: input.collectionLabel,
    level,
    basePoints: base,
    yieldPoints,
    question,
    questionType,
    answer,
    answerCaseSensitive: answerCaseSensitive === true,
    dueDate,
    graceEndsAt: graceEndsAt(dueDate, level, modifiers.graceExtraDays),
    difficulty: estimateDifficulty(questionType, question, answer).score,
    linkedIdeaIds: [existing.id],
    title: node && labelFor([node.title], { questionType, question, answer, prompt: node.atomicPrompt }),
    corePremise: node?.corePremise,
    atomicPrompt: node?.atomicPrompt,
    tags: node?.tags ?? [],
  };
  const noteId = validDraftId(input.draftId);
  let first: Awaited<ReturnType<typeof linkedAlready>> = null;
  const idea = await prisma.$transaction(async (tx) => {
    // One link to this card at a time, held until the transaction ends.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`link:${existing.id}`}::text))`;
    first = await linkedAlready(tx, card, existing.id);
    if (first) return null;
    if (noteId && (await claimNote(tx, userId, noteId))) data.id = noteId;
    return writeIdea(tx, data, embedding, yieldPoints);
  }, WRITE_LIMITS);
  if (!idea) return answerWith(first!);
  if (noteId) invalidate("life", "activity");

  // A linked Idea is a node in its own right, so it earns the same
  // attribution and the same ledger row as one created through submitIdea.
  after(async () => {
    await assignIdeaAttribution(idea.id, existing.domainId, contentText, questionType);
  });
  after(async () => {
    await recordIdeaCreated(userId, idea.id, yieldPoints, idea.createdAt);
  });
  if (!node) refillNodeDataLater(idea.id, domain.field.name, contentText, { questionType, question, answer });
  await levelAfterWrite(existing.domainId);

  // Other wordings of the question, as submitIdeaCore saves them (fail soft: the card stands without them, and the form says why).
  let variants: LinkIdeaResult["variants"];
  if (variantsAllowed(questionType) && Array.isArray(input.variants) && input.variants.length > 0) {
    const saved = await saveVariantsCore(idea.id, input.variants, promptOfQuestion(questionType, question));
    variants = saved.ok ? { saved: saved.value.length, error: null } : { saved: 0, error: saved.error };
  }
  await archiveIdeaDraft(userId, input.draftId);

  return {
    ideaId: idea.id,
    domainId: existing.domainId,
    points: yieldPoints,
    fieldName: domain.field.name,
    domainName: domain.name,
    ...(variants ? { variants } : {}),
  };
}

// ============================================================================
// Deletion
// ============================================================================

export interface DeleteIdeaResult {
  ideaId: string;
  domainId: string;
  /** Points removed from the Domain — the Idea's own yield contribution. */
  pointsRemoved: number;
  /** Domain level after recalculation. */
  domainLevel: number;
}

/**
 * Permanently removes one Idea.
 *
 * Distinct from archiving, which the schema already supports: an archived
 * Idea still exists, still holds its points and still counts as a
 * deduplication neighbour. This is for material that should never have been
 * captured at all.
 *
 * **Points.** A Domain's `totalPoints` is the sum of every Idea's
 * `yieldPoints` plus the review rewards earned since. Deleting an Idea
 * reverses only its own yield contribution, not the rewards — those were
 * paid for recall that genuinely happened, and confiscating them would
 * punish the user for tidying up. Floored at zero, because a forgotten or
 * failed level (forgetting.ts levelLossPoints) can already have taken points
 * back off the Domain.
 *
 * `IdeaEnrichment` rows cascade with the Idea (see schema.prisma).
 */
export async function deleteIdea(ideaId: string): Promise<SkillFreeResult<DeleteIdeaResult>> {
  const idea = await prisma.idea.findUnique({
    where: { id: ideaId },
    select: { id: true, domainId: true, yieldPoints: true },
  });
  if (!idea) {
    return { ok: false, error: "That idea no longer exists." };
  }

  const domain = await prisma.domain.findUniqueOrThrow({
    where: { id: idea.domainId },
    select: { totalPoints: true, level: true },
  });
  const pointsRemoved = Math.min(idea.yieldPoints, domain.totalPoints);

  await prisma.$transaction([
    prisma.idea.delete({ where: { id: ideaId } }),
    prisma.domain.update({
      where: { id: idea.domainId },
      data: { totalPoints: { decrement: pointsRemoved } },
    }),
  ]);

  // The idea is gone already: a failure from here on is logged, never thrown.
  await levelsAfterMove([idea.domainId]);
  const after = await prisma.domain.findUnique({ where: { id: idea.domainId }, select: { level: true } }).catch(() => null);
  const domainLevel = after?.level ?? domain.level;

  // Both tags: the Idea is gone from every listing, and the Domain's points
  // and level moved, which the progression reads.
  invalidate("ideas", "fields", "progress");

  return { ok: true, value: { ideaId, domainId: idea.domainId, pointsRemoved, domainLevel } };
}

// ============================================================================
// Editing and history (the idea page)
// ============================================================================

export interface EditIdeaInput {
  ideaId: string;
  /** Any format the add form writes (idea-edit.ts EDIT_FORMATS); it may differ from the Idea's own. */
  content: IdeaContent;
  /**
   * The question's other wordings as edited (idea-variants.ts): sent, they replace the stored ones, cleaned against
   * the edited question (an empty list removes them); left out, they stay. Only for the formats that take them.
   */
  variants?: string[];
  /** The collection it belongs to; left out, it stays. */
  collectionLabel?: CollectionLabel;
  /** Its label, 2 to 4 words (idea-label.ts). Left out, it stays while the words do, and is written again when they change. */
  label?: string;
}

export interface EditIdeaResult {
  ideaId: string;
  /** Present when wordings were sent: the list now stored, or why it wasn't saved (the edit itself stands). */
  variants?: { saved: string[] } | { error: string };
}

/**
 * Corrects an Idea in place: its question, its answer, even its format.
 *
 * A correction, not a new submission: no deduplication, no points, no ledger
 * row. Everything the idea has earned stays: level, due date, grace, strikes,
 * history, its Domain and the points it holds. Only what the card asks is
 * written. Difficulty is re-scored from the new wording (it is a property of
 * the question). When the words changed, the label (unless the form sent it), the "why" and the
 * embedding described the old ones, so they are cleared with the edit and
 * made again after the response; a failed call never loses the edit, and an
 * embedding still missing is repaired by the nightly job. Other wordings
 * (idea-variants.ts) are replaced when sent and stay when not; a format without variants keeps them, unshown.
 */
export async function editIdea(input: EditIdeaInput): Promise<SkillFreeResult<EditIdeaResult>> {
  if (typeof input?.ideaId !== "string" || input.ideaId.length === 0 || input.ideaId.length > 64) return { ok: false, error: "That idea no longer exists." };
  const existing = await prisma.idea.findUnique({
    where: { id: input.ideaId },
    select: { id: true, questionType: true, answerCaseSensitive: true, question: true, answer: true, corePremise: true, domain: { select: { field: { select: { name: true } } } } },
  });
  if (!existing) return { ok: false, error: "That idea no longer exists." };
  if (!isEditFormat(existing.questionType)) {
    return { ok: false, error: "This format can't be edited here yet. Delete it and add it again." };
  }
  const cleaned = cleanEditContent(input.content);
  if (!cleaned.ok) return cleaned;

  const wrongLabel = typeof input.label === "string" ? labelProblem(input.label) : null;
  if (wrongLabel) return { ok: false, error: wrongLabel };
  const label = typeof input.label === "string" ? (cleanLabel(input.label) ?? undefined) : undefined;

  const { question, answer, questionType } = encodeIdeaContent(cleaned.content);
  const collectionLabel = COLLECTION_LABELS.find((c) => c === input.collectionLabel);
  const reworded = question !== existing.question || answer !== existing.answer;
  const write = prisma.idea.update({
    where: { id: existing.id },
    // Only what the card asks: level, dueDate, graceEndsAt, failedAttempts and the points are never written here.
    data: {
      question,
      answer,
      questionType,
      answerCaseSensitive: caseSensitiveAfterEdit(existing, cleaned.content),
      ...(collectionLabel ? { collectionLabel } : {}),
      difficulty: estimateDifficulty(questionType, question, answer).score,
      ...(reworded ? { title: null, corePremise: null, atomicPrompt: null } : {}),
      ...(label ? { title: label } : {}),
    },
  });
  if (reworded) await prisma.$transaction([write, prisma.$executeRaw`UPDATE "Idea" SET embedding = NULL WHERE id = ${existing.id}`]);
  else await write;
  invalidate("ideas");

  // Other wordings, when sent: they replace the stored ones, cleaned against the edited question (fail soft: the
  // edit stands, and the editor says why they weren't saved).
  let variants: EditIdeaResult["variants"];
  if (Array.isArray(input.variants) && variantsAllowed(questionType)) {
    const saved = await saveVariantsCore(existing.id, input.variants, promptOfQuestion(questionType, question));
    variants = saved.ok ? { saved: saved.value } : { error: saved.error };
  }

  if (reworded) {
    const contentText = embeddingTextFromStored(questionType, question, answer);
    after(async () => {
      try {
        const embedding = await embedText(contentText);
        const literal = toVectorLiteral(embedding);
        // Only while the card still reads this way: a second edit brings its own.
        await prisma.$executeRaw`UPDATE "Idea" SET embedding = ${literal}::vector WHERE id = ${existing.id} AND question = ${question} AND answer = ${answer}`;
      } catch (err) {
        console.error("editIdea: re-embed failed (the edit is saved):", err);
      }
    });
    after(async () => {
      // A note's card shares its note's id; filed by itself it never gets a premise. One finished on /add has one, and keeps getting it.
      const fromNote = existing.corePremise ? 0 : await prisma.taskTemplate.count({ where: { id: existing.id, kind: "IDEA_DRAFT" } }).catch(() => 0);
      refillNodeDataLater(existing.id, existing.domain.field.name, contentText, { questionType, question, answer }, { fromNote: fromNote > 0, label });
    });
  }

  return { ok: true, value: { ideaId: existing.id, ...(variants ? { variants } : {}) } };
}

/**
 * An Idea's review history from the life ledger (its REVIEW rows, oldest
 * first), for the history strip. Read-only. Rows the backfill wrote are
 * flagged: it recorded passed reviews only, so the page says so rather than
 * implying there were no misses before the ledger existed.
 */
export async function ideaHistory(ideaId: string): Promise<HistoryRow[]> {
  if (typeof ideaId !== "string" || ideaId.length === 0 || ideaId.length > 64) return [];
  const rows = await prisma.activityEvent.findMany({
    where: { userId: getCurrentUserId(), source: "REVIEW", sourceId: ideaId },
    orderBy: { occurredAt: "desc" },
    take: 200,
    select: { detail: true, occurredAt: true, dedupeKey: true },
  });
  return rows
    .reverse()
    .map((r) => ({ detail: r.detail, at: r.occurredAt.getTime(), backfill: (r.dedupeKey ?? "").startsWith("bf:") }));
}

/** An Idea's other wordings, in order, for the Library's sheet (the idea page loads them itself); null when they couldn't be read. */
export async function ideaVariants(ideaId: string): Promise<string[] | null> {
  if (typeof ideaId !== "string" || ideaId.length === 0 || ideaId.length > 64) return [];
  return readVariants(ideaId);
}

export interface DistractorsInput {
  correctAnswer: string;
  fieldName?: string;
  prompt?: string;
}

export type DistractorsResult =
  | { ok: true; distractors: string[] }
  | { ok: false; error: string };

/**
 * Three wrong options for a MULTI card, from the right one.
 *
 * Authoring is where multiple choice is usually lost: the author knows the
 * answer, so they cannot see that their three wrong options are obviously
 * wrong, and the card quietly becomes a reading test. Generating them is the
 * one part of capture where a model is straightforwardly better than the
 * person — it does not know which one is supposed to be right.
 *
 * Advisory, never authoritative. The result lands in editable fields, so
 * every word can be changed or thrown away before anything is written. That
 * is what makes it safe to use a model here at all: nothing it produces
 * reaches the database without passing under the author's eye first.
 */
export async function suggestDistractors(input: DistractorsInput): Promise<DistractorsResult> {
  const answer = input.correctAnswer.trim();
  if (!answer) return { ok: false, error: "Enter the correct answer first." };

  try {
    const distractors = await generateDistractors(answer, {
      fieldName: input.fieldName,
      prompt: input.prompt,
    });
    if (distractors.length === 0) {
      return { ok: false, error: "No usable options came back. Try rewording the answer." };
    }
    return { ok: true, distractors };
  } catch (err) {
    // Surfaced rather than thrown: this is an optional assist on a form the
    // author can complete by hand, so a missing API key or a cold model
    // should degrade to a message beside the button, not a broken page. The
    // model's own words ("returned non-JSON…") are for the log.
    console.error("suggestDistractors:", err instanceof Error ? err.message : err);
    return { ok: false, error: "Couldn't write any just now. Try again, or write them yourself." };
  }
}
