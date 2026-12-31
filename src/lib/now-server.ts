/**
 * What the opening screen (/now) reads that no other page had a loader for: the review cards due, question side only, and
 * what an account has begun. Places' own module stays out of this page (scripts/places-check.ts): one row is looked for.
 */
import { prisma } from "./prisma";
import { loadFieldTree } from "./queries";
import { displayQuestion } from "./idea-display";
import { pickCardWording } from "./idea-variants";
import { loadVariants } from "./idea-variants-server";
import { cueOf, labelLeaks } from "./idea-label";
import { geminiNamedOf } from "./roadmap-types";
import { lapsedJustNow } from "./srs";
import { daysUntilDue, isDue } from "./due";
import { dayKeyOf, todayKey } from "./life-day";
import { loadLastSeen } from "@/app/review/review-data";
import { runOrderOf } from "./mobile-api";
import { SESSION_CARDS, type RunCard } from "@/components/workspace/review-model";

export interface NowCards {
  /** The next cards due, in the order a review asks them; never an answer. */
  due: RunCard[];
  /** Missed earlier today, waiting for another try. */
  retries: RunCard[];
  /** Every card due, the ones above included, retries not. */
  dueTotal: number;
  /** How many fall due tomorrow. */
  tomorrow: number;
  /** Every card there is, put away ones not. */
  total: number;
  /** Those made today. A goal's own cards count too: on that day nothing more is asked for. */
  today: number;
}

/** Enough for a batch, the ones a miss pulls in, and the batch after it without another read. */
const CARDS_SENT = SESSION_CARDS * 3;

/** The review page's own rules (review/page.tsx): due by the life day, one wording each, the label only where it gives nothing away. */
export async function loadNowCards(userId: string, now: Date): Promise<NowCards> {
  const [fields, lastSeen] = await Promise.all([loadFieldTree(), loadLastSeen(userId)]);
  const all = fields.flatMap((field) => field.domains.flatMap((domain) => domain.ideas.map((idea) => ({ field, domain, idea }))));
  const cardOf = ({ field, domain, idea }: (typeof all)[number], retry: boolean): RunCard => ({
    id: idea.id,
    level: idea.level,
    questionType: idea.questionType,
    question: idea.question,
    preview: displayQuestion(idea.questionType, idea.question),
    prompt: idea.questionType === "MULTI" ? idea.atomicPrompt?.trim() || null : null,
    domainName: domain.name,
    domainId: domain.id,
    domainGeminiNamed: geminiNamedOf(domain),
    fieldName: field.name,
    lastSeenDay: lastSeen.byIdea[idea.id] ?? null,
    overdue: daysUntilDue(idea.dueDate, now) < 0,
    overdueDays: Math.max(0, -daysUntilDue(idea.dueDate, now)),
    ...(retry ? { retry } : {}),
  });
  const dueRows = all.filter(({ idea }) => isDue(idea.dueDate, now));
  const missed = all.filter(({ idea }) => !isDue(idea.dueDate, now) && idea.cycleMissed && lapsedJustNow(idea, now));
  const due = runOrderOf(dueRows.map((r) => cardOf(r, false)), todayKey(now)).slice(0, CARDS_SENT);
  const retries = missed.map((r) => cardOf(r, true));
  const variants = await loadVariants([...due, ...retries].map((c) => c.id));
  const ideas = new Map(all.map(({ idea }) => [idea.id, idea]));
  const asked = (c: RunCard): RunCard => {
    const card = pickCardWording(c, variants.get(c.id), displayQuestion);
    const idea = ideas.get(c.id);
    if (!idea) return { ...card, label: null };
    const of = { ...idea, prompt: idea.atomicPrompt, question: card.question };
    return { ...card, label: cueOf(of), ...(labelLeaks(card.domainName, of) ? { topicLeaks: true } : {}) };
  };
  return {
    due: due.map(asked),
    retries: retries.map(asked),
    dueTotal: dueRows.length,
    tomorrow: all.filter(({ idea }) => daysUntilDue(idea.dueDate, now) === 1).length,
    total: all.length,
    today: all.filter(({ idea }) => dayKeyOf(idea.createdAt) === todayKey(now)).length,
  };
}

/** Whether a place was ever saved. Null when it could not be read. */
export async function loadVisited(userId: string): Promise<boolean | null> {
  try {
    return (await prisma.locationCheckin.findFirst({ where: { userId }, select: { id: true } })) !== null;
  } catch {
    return null;
  }
}

/** A goal put away in one of these never got any steps. */
const NO_STEPS = ["SIZE", "ASK", "CONFIRM"];
/**
 * `unplanned`: the newest goal that has no steps yet and isn't the main one, its id. `begun`: whether a goal was ever set;
 * one put away before it had steps (the box's Undo does that) is none. Null when they could not be read.
 */
export async function loadGoalsBegun(userId: string): Promise<{ unplanned: string | null; begun: boolean } | null> {
  try {
    const rows = await prisma.goalPlan.findMany({ where: { userId, OR: [{ archivedAt: null }, { phase: { notIn: NO_STEPS } }] }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, archivedAt: true, mainAt: true, phase: true } });
    return { unplanned: rows.find((r) => r.archivedAt === null && r.mainAt === null && r.phase !== "READY")?.id ?? null, begun: rows.length > 0 };
  } catch {
    return null;
  }
}
