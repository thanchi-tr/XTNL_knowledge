/**
 * The review surface's ledger reads (server only; imported by the /review
 * page and the review actions, never by a client component).
 *
 *   readReviewDay(userId, day)   the cards and answers of the day, the DAY_OPEN target and the streak units: ONE groupBy
 *   loadReviewDay(userId, day)   the same, cached under 'activity' (the hub)
 *   loadRecallScore(userId, day) first-try recall today and over 30 days (recall-score.ts), cached under 'activity'
 *   readIdeaHistory(userId, id)  one Idea's REVIEW and IDEA_CREATE rows, oldest first (the true facts)
 *   loadLastSeen(userId)         the life day each Idea was last reviewed, cached under 'activity'
 *   loadStudyFocusRows(userId)   the roadmap focus's rows (ruling N14); studyFocusFromRows assembles it
 *
 * Every one is a single round trip, and the action issues its two inside the
 * same Promise.all as the Idea read, so answering a card still costs one read
 * wave before the write.
 */
import { prisma } from "@/lib/prisma";
import { cached } from "@/lib/cache";
import { addDays, dateColumn, dayKeyOf, keyOfDateColumn, type DayKey } from "@/lib/life-day";
import { OVERRIDE_KEY, RECALL_DAYS, recallScoreOf, reviewsOn, type RecallScore } from "@/lib/recall-score";
import type { HistoryRow } from "@/lib/review-facts";
import { studyFocusOf, type StudyFocus } from "@/lib/roadmap-study";
import { TOPIC_FLOOR_CARDS, cardsAtOpenCountOf, type LayerMilestone } from "@/lib/roadmap-types";

export interface ReviewDay {
  /** The quest's progress: distinct cards reviewed (recall-score.ts reviewsOn; today-board.ts reads the same count). */
  reviews: number;
  /** Every answer given, retries too: what review fatigue counts. */
  answers: number;
  /** The cards already in `reviews`: another answer on one of them adds nothing (questDoneWith). */
  cardIds: ReadonlySet<string>;
  /** The DAY_OPEN row's qty: the quest's fixed target, or null before the day's first open. */
  dayOpenQty: number | null;
  /** Net streak units today (+1 per counting row, −1 per UNDO): > 0 means the day is already kept. */
  streakUnits: number;
  /** Today's XP from everything but cards (the TRACK rows): what the level's day is made of beside them. Absent on a copy cached before it was read. */
  trackXp?: number;
}

/** The quest's progress once `ideaId` is answered too. */
export function questDoneWith(day: Pick<ReviewDay, "reviews" | "cardIds">, ideaId: string): number {
  return day.reviews + (day.cardIds.has(ideaId) ? 0 : 1);
}

export async function readReviewDay(userId: string, day: DayKey): Promise<ReviewDay> {
  const rows = await prisma.activityEvent.groupBy({
    by: ["source", "sink", "countsForStreak", "sourceId"],
    where: { userId, day: dateColumn(day) },
    _count: { _all: true },
    _max: { qty: true },
    _sum: { xp: true },
  });
  const cards: { sourceId: string | null; answers: number }[] = [];
  let dayOpenQty: number | null = null;
  let streakUnits = 0;
  let trackXp = 0;
  for (const r of rows) {
    const n = r._count._all;
    if (r.sink === "TRACK") trackXp += Number(r._sum.xp ?? 0);
    if (r.source === "REVIEW") cards.push({ sourceId: r.sourceId, answers: n });
    if (r.source === "DAY_OPEN") dayOpenQty = r._max.qty ?? dayOpenQty;
    // The same CASE as streak.ts: a counting row adds one, an UNDO takes one back.
    if (r.countsForStreak) streakUnits += n;
    else if (r.source === "UNDO") streakUnits -= n;
  }
  return {
    reviews: reviewsOn(day, cards),
    answers: cards.reduce((n, c) => n + c.answers, 0),
    cardIds: new Set(cards.flatMap((c) => (c.sourceId ? [c.sourceId] : []))),
    dayOpenQty,
    streakUnits,
    trackXp,
  };
}

export function loadReviewDay(userId: string, day: DayKey): Promise<ReviewDay> {
  return cached(`reviewDay:${userId}:${day}`, ["activity"], () => readReviewDay(userId, day));
}

/** The day's score and its 30 days, from one read: the REVIEW rows, and the misses later counted as right. */
export function loadRecallScore(userId: string, today: DayKey): Promise<RecallScore> {
  return cached(`recallScore:${userId}:${today}`, ["activity"], async () => {
    const rows = await prisma.activityEvent.findMany({
      where: {
        userId,
        day: { gte: dateColumn(addDays(today, 1 - RECALL_DAYS)), lte: dateColumn(today) },
        OR: [{ source: "REVIEW" }, { source: "ADJUST", dedupeKey: { startsWith: OVERRIDE_KEY } }],
      },
      orderBy: { occurredAt: "asc" },
      select: { id: true, source: true, sourceId: true, day: true, occurredAt: true, detail: true, dedupeKey: true },
    });
    return recallScoreOf(rows.map((r) => ({ ...r, day: keyOfDateColumn(r.day) })), today);
  });
}

/** How far back an Idea's history is read: enough for every real gap, bounded for a card reviewed daily for years. */
const HISTORY_ROWS = 120;

export async function readIdeaHistory(userId: string, ideaId: string): Promise<HistoryRow[]> {
  const rows = await prisma.activityEvent.findMany({
    where: { userId, sourceId: ideaId, source: { in: ["REVIEW", "IDEA_CREATE"] } },
    orderBy: { occurredAt: "desc" },
    take: HISTORY_ROWS,
    select: { source: true, detail: true, day: true },
  });
  return rows.reverse().map((r) => ({ source: r.source, detail: r.detail, day: keyOfDateColumn(r.day) }));
}

export interface LastSeen {
  /** ideaId → the life day it was last reviewed. */
  byIdea: Record<string, DayKey>;
  /** Idea ids, most recently reviewed first (the hub's Recent). */
  recent: string[];
}

export function loadLastSeen(userId: string): Promise<LastSeen> {
  return cached(`reviewLastSeen:${userId}`, ["activity"], async () => {
    const rows = await prisma.activityEvent.groupBy({
      by: ["sourceId"],
      where: { userId, source: "REVIEW", sourceId: { not: null } },
      _max: { occurredAt: true },
    });
    const byIdea: Record<string, DayKey> = {};
    const stamped: { id: string; at: number }[] = [];
    for (const r of rows) {
      if (!r.sourceId || !r._max.occurredAt) continue;
      byIdea[r.sourceId] = dayKeyOf(r._max.occurredAt);
      stamped.push({ id: r.sourceId, at: r._max.occurredAt.getTime() });
    }
    stamped.sort((a, b) => b.at - a.at);
    return { byIdea, recent: stamped.slice(0, 12).map((s) => s.id) };
  });
}

/** The rows the hub's roadmap focus reads (ruling N14), fetched in the page's first wave; null with no accepted TOPICS goal. */
export interface StudyFocusRows {
  roadmap: { id: string; aim: string; label: string | null; version: number; fieldId: string | null; rating: unknown };
  topics: { key: string; lineageId: string; layer: number; name: string; domainId: string | null; chosen: boolean; decision: string; skippedDay: Date | null; heldDay: Date | null }[];
  /**
   * Each layer row with its card measures (ruling N25, the review round: a topic's floor is the row's paying target, n_d
   * on the last layer; ruling N34: a split layer's part names its own topics, so its lineage and ord ride too).
   */
  milestones: { layer: number | null; title: string; status: string; reachedDay: Date | null; lineageId?: string; ord?: number; measures: { topicLineageId: string | null; target: number; role?: string }[] }[];
}

/**
 * The hub's roadmap focus rows: the first open TOPICS goal (lowest seat), its accepted map's topics and its layer
 * milestones (newest version first). Never throws: a failed read is no focus, never an error on the hub.
 */
export async function loadStudyFocusRows(userId: string): Promise<StudyFocusRows | null> {
  try {
    const roadmap = await prisma.roadmap.findFirst({
      where: { userId, status: "ACTIVE", planKind: "TOPICS" },
      orderBy: [{ slot: "asc" }, { updatedAt: "desc" }],
      select: { id: true, aim: true, label: true, version: true, fieldId: true, rating: true },
    });
    if (!roadmap) return null;
    const [topics, milestones] = await Promise.all([
      prisma.roadmapTopic.findMany({
        where: { roadmapId: roadmap.id, version: roadmap.version },
        orderBy: [{ layer: "asc" }, { createdAt: "asc" }],
        select: { key: true, lineageId: true, layer: true, name: true, domainId: true, chosen: true, decision: true, skippedDay: true, heldDay: true },
      }),
      prisma.roadmapMilestone.findMany({
        where: { roadmapId: roadmap.id, chainRole: "LAYER", status: { in: ["PLANNED", "STARTING", "STARTED"] } },
        orderBy: [{ version: "desc" }],
        select: { layer: true, title: true, status: true, reachedDay: true, lineageId: true, ord: true, measures: { where: { kind: "CARDS_AT_LEVEL" }, select: { topicLineageId: true, target: true, role: true } } },
      }),
    ]);
    return { roadmap, topics, milestones };
  } catch (err) {
    console.error("review: the roadmap focus wasn't read:", err instanceof Error ? err.message.slice(0, 200) : err);
    return null;
  }
}

/** The focus from its rows and the Field tree the page holds (each Domain's recall cards at OPEN_LEVEL, ruling N25, and its due count; each topic's floor from its row's paying measure). Pure; never throws. */
export function studyFocusFromRows(
  rows: StudyFocusRows | null,
  fields: readonly { id: string; name: string; domains: readonly { id: string; name: string; ideas: readonly { dueDate: Date; level: number; questionType?: string | null }[] }[] }[],
  isDue: (d: Date) => boolean
): StudyFocus | null {
  if (!rows) return null;
  const r = rows.roadmap;
  const field = fields.find((f) => f.id === r.fieldId) ?? null;
  const domains = fields.flatMap((f) =>
    f.domains.map((d) => ({ id: d.id, name: d.name, atOpen: cardsAtOpenCountOf(d.ideas.map((i) => ({ level: i.level, questionType: i.questionType }))), cards: d.ideas.length, due: d.ideas.filter((i) => isDue(i.dueDate)).length }))
  );
  // One row per layer: the newest version's. Ruling N34: a layer holding rows of more than one lineage is split, one row
  // per part (each lineage's newest), in ord order, each naming its own topics.
  const withLayer = rows.milestones.filter((m): m is typeof m & { layer: number } => m.layer != null);
  const lineagesOf = (layer: number): Set<string> => new Set(withLayer.filter((m) => m.layer === layer && m.lineageId != null).map((m) => m.lineageId as string));
  const seen = new Set<string>();
  const layerRows = withLayer
    .filter((m) => {
      const split = lineagesOf(m.layer).size > 1;
      const key = split ? `${m.layer}:${m.lineageId}` : `${m.layer}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.layer - b.layer || (a.ord ?? 0) - (b.ord ?? 0));
  // Ruling N25 (the review round): a topic's floor is its layer row's paying target (n_d on the last layer's specialisation), else TOPIC_FLOOR_CARDS.
  const floors = new Map<string, number>();
  for (const m of layerRows) for (const x of m.measures ?? []) if ((x.role ?? "PAYS") === "PAYS" && x.topicLineageId && Number.isFinite(x.target) && x.target > TOPIC_FLOOR_CARDS) floors.set(x.topicLineageId, Math.round(x.target));
  // Ruling N34: a part's own topics are the topics of its layer its measures name; its place among its layer's rows.
  const layerOfLineage = new Map(rows.topics.map((t) => [t.lineageId, t] as const));
  const partOf = (m: (typeof layerRows)[number]): { part?: { i: number; p: number }; topics?: string[] } => {
    const same = layerRows.filter((r) => r.layer === m.layer);
    if (same.length <= 1) return {};
    const keys = Array.from(new Set((m.measures ?? []).map((x) => (x.topicLineageId ? layerOfLineage.get(x.topicLineageId) : undefined)).filter((t): t is (typeof rows.topics)[number] => !!t && t.layer === m.layer).map((t) => t.key)));
    return { part: { i: same.indexOf(m) + 1, p: same.length }, topics: keys };
  };
  const rating = r.rating && typeof r.rating === "object" && !Array.isArray(r.rating) ? (r.rating as { milestones?: unknown }) : null;
  const geminiMilestones = (Array.isArray(rating?.milestones) ? rating.milestones : []).filter(
    (m): m is LayerMilestone => !!m && typeof m === "object" && typeof (m as LayerMilestone).layer === "number" && typeof (m as LayerMilestone).title === "string"
  );
  return studyFocusOf({
    roadmapId: r.id,
    goal: r.label?.trim() || r.aim,
    fieldId: r.fieldId,
    fieldName: field?.name ?? null,
    topics: rows.topics.map((t) => ({ key: t.key, layer: t.layer, name: t.name, domainId: t.domainId, chosen: t.chosen, decision: t.decision, skipped: t.skippedDay != null, held: t.heldDay != null, ...(floors.has(t.lineageId) ? { floor: floors.get(t.lineageId) } : {}) })),
    milestones: layerRows.map((m) => ({ layer: m.layer, title: m.title, status: m.status, reached: m.reachedDay != null, ...partOf(m) })),
    geminiMilestones,
    domains,
  });
}
