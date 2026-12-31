/**
 * The Library's pure model (L5, redesign "Sigil & Slate"): what an idea row
 * carries, the filter families that live in the URL, how a row reads its
 * due date, the field tile's material stripe, and the history strip.
 *
 * Pure and dependency-light (type imports, plus pure libs), so the page, the
 * client browser, the idea page and scripts/study-side-check.ts share it.
 *
 *   parseFilters(params)          URL → filters (unknown values dropped, never thrown)
 *   filtersToParams(filters)      filters → URLSearchParams (defaults omitted, stable order)
 *   matchesFilters(idea, f, now)  one row against every facet: OR inside a facet, AND across
 *   statusCounts(ideas, now)      the quick chips' counts (Due, Fading, Mastered, Struggling)
 *   dueLabel(dueAt, now)          "due now" · "next in 5 h" · "next in 71 days"
 *   tierMaterial(level)           the field tile's stripe: the tier ornament mapped to a material
 *   historyOf(rows)               the idea's history strip from its REVIEW ledger rows
 *   levelLine(level)              "L9 · mastery at 12" · "L12 · mastered" · "L14 · past mastery" (row and detail alike)
 *   rowStatusOf(idea)             the row's chip: Fresh · Due · Fading · Forgetting · Mastered (forgetting.ts ideaOutlook)
 *   byUrgency(a, b)               forgetting → fading → due → fresh, then the oldest due first
 *   bestMatches(ideas, f, now)    a query's one flat list: rankOf, then urgency, archived matches last
 *   searchBrain(ideas, notes, f)  that list and the notes of one search, and how they were found (as typed, or close)
 *   rowSnippet(idea, words)       the line that says where a match was, when the headline doesn't
 *   recentOf(notes, ideas)        the newest thoughts and cards, merged (the Brain home)
 *   dueTodayOf(ideas, now)        how many are due this life day, and when the next one is
 *   whenWords(at, now)            "just now" · "8:14 this morning" · "yesterday" · "Friday" · "3 Oct"
 *   outlookLines(idea, now)       the detail's "Next: L9 after 2 clean recalls · 1 of 2 done", due, fading, loss and daily decay lines, and its spacing
 */
import type { CollectionLabel, QuestionType } from "@prisma/client";
import type { Segment } from "@/components/ui/Meter";
import type { ChipTone } from "@/components/ui/Chip";
import type { IconName } from "@/components/ui/Icon";
import type { Material } from "@/lib/materials";
import { DESIGN_DECAY, intervalOf, type IdeaOutlook } from "@/lib/forgetting";
import { bandFor, type DifficultyBand } from "@/lib/difficulty";
import { fieldTier, type FieldTier } from "@/lib/field-tier";
import { displayAnswer, displayQuestion } from "@/lib/idea-display";
import { labelOf } from "@/lib/idea-label";
import { LIFE_TZ, dayKeyOf, daysBetween } from "@/lib/life-day";
import { dueCutoff } from "@/lib/due";
import { foldText } from "@/lib/fold-text";
import { looserMatches, matchesWords, rankOf, snippetOf, wordsOf, type SearchPass } from "@/lib/brain-search";
import { QUESTION_TYPES, decodeStringArray } from "@/lib/idea-payload";
import { EDIT_FORMATS } from "@/lib/idea-edit";
import { parseReviewDetail } from "@/lib/roadmap-types";
import { EASE_REBUILT, MASTERY_LEVEL, MAX_LEVEL, easeText } from "@/lib/xp";

// ─── Rows ───────────────────────────────────────────────────────────────────

export interface LibraryIdea {
  id: string;
  question: string;
  answer: string;
  /** Capitals must match when graded (Idea.answerCaseSensitive). */
  answerCaseSensitive: boolean;
  questionType: QuestionType;
  collectionLabel: CollectionLabel;
  level: number;
  /** What it paid when it was written (Idea.yieldPoints). */
  yieldPoints: number;
  isArchived: boolean;
  fieldId: string;
  fieldName: string;
  domainId: string;
  domainName: string;
  /** Revision 5, lane 9 (contracts ruling 67): the Domain carries the Gemini mark (geminiNamedOf); absent or false: none. */
  domainGeminiNamed?: boolean;
  /** Node data from the dedup pipeline; null on anything created before it. */
  title: string | null;
  corePremise: string | null;
  tags: string[];
  linkedCount: number;
  /** What else the search reads: its added notes and other wordings (brain-server.ts loadSearchExtras). */
  extra?: string;
  /** 0–100, decided automatically. 0 means never scored, not trivial. */
  difficulty: number;
  /** Epoch ms of the next review. */
  dueAt: number;
  /** Strikes since the last recall (srs.ts). */
  failedAttempts: number;
  /** Epoch ms. */
  createdAt: number;
  /**
   * forgetting.ts ideaOutlook, read once on the server at the request time the
   * page passes down as `now` (and the skills' grace extension): the status
   * chip, the Fading filter, the urgency order and the detail's outlook lines.
   */
  outlook: IdeaOutlook;
}

/** A thought kept as a note (an open IDEA_DRAFT row), as the Library lists it. */
export interface BrainNote {
  id: string;
  /** The user's own words, line breaks kept (note-card.ts noteTextOf). */
  text: string;
  /** Epoch ms. */
  createdAt: number;
  /** A few words that only name something: it waits for the user's answer (note-split.ts, read on the server). */
  needsAnswer?: boolean;
}

export interface LibraryField {
  id: string;
  name: string;
  level: number;
  /**
   * geminiNamed (revision 5, lane 9; contracts ruling 67): the Domain carries the Gemini mark until you rename it.
   * level: the Domain's stored level (the Library's Domain groups print it).
   */
  domains: { id: string; name: string; level?: number; geminiNamed?: boolean }[];
  /** A goal owns it (an archived goal's too): the home lists it even while it holds no idea. */
  goal?: boolean;
}

export const COLLECTION_LABELS: readonly CollectionLabel[] = ["BOOK", "ACTIONABLE", "PROPOSAL"];
export const DIFFICULTY_BANDS: readonly DifficultyBand[] = ["INTRO", "STANDARD", "DEMANDING", "SEVERE"];

export const COLLECTION_NAME: Record<CollectionLabel, string> = { BOOK: "Book", ACTIONABLE: "Actionable", PROPOSAL: "Proposal" };

export const TYPE_NAME: Record<QuestionType, string> = {
  SHORT: "Short",
  CLOZE: "Cloze",
  NUMERIC: "Numeric",
  MULTI: "Multiple choice",
  LIST: "List",
  ORDER: "Order",
  FORMULA: "Formula",
  DIAGRAM: "Diagram",
};

/** The formats the idea page can edit in place, and switch between (idea-edit.ts); a diagram is deleted and re-added. */
export const EDITABLE_TYPES: readonly QuestionType[] = EDIT_FORMATS;

export function isMastered(idea: Pick<LibraryIdea, "level">): boolean {
  return idea.level >= MASTERY_LEVEL;
}

/** What a row is called: its label, 2 to 4 words (idea-label.ts). */
export function ideaHeadline(idea: Pick<LibraryIdea, "title" | "questionType" | "question"> & { corePremise?: string | null }): string {
  return labelOf(idea);
}

/** The quiet line under a label: the question as the review card shows it, or null when the label is all of it. */
export function askLine(idea: Pick<LibraryIdea, "title" | "questionType" | "question"> & { corePremise?: string | null }): string | null {
  const question = displayQuestion(idea.questionType, idea.question).trim();
  return question && question !== labelOf(idea) ? question : null;
}

/** Everything the search box reads, folded once per idea (places.ts foldText: case, accents, spacing). */
export function searchText(idea: LibraryIdea): string {
  return foldText(
    [
      displayQuestion(idea.questionType, idea.question),
      displayAnswer(idea.questionType, idea.answer),
      idea.title ?? "",
      idea.corePremise ?? "",
      idea.tags.join(" "),
      idea.domainName,
      idea.fieldName,
      idea.extra ?? "",
    ].join(" ")
  );
}

// ─── Filters (all of them live in the URL) ──────────────────────────────────

/**
 * The status families (URL `show=`). "fading" (2026-10-13) is every idea past
 * its grace: forgetting.ts ideaOutlook status fading or forgetting. It is
 * also where the bell's "fading" notice links (/library?show=fading).
 */
export const STATUSES = ["all", "due", "fading", "mastered", "struggling", "archived"] as const;
export type LibraryStatus = (typeof STATUSES)[number];

export const STATUS_NAME: Record<LibraryStatus, string> = {
  all: "All",
  due: "Due",
  fading: "Fading",
  mastered: "Mastered",
  struggling: "Struggling",
  archived: "Archived",
};

export interface LibraryFilters {
  q: string;
  status: LibraryStatus;
  /** Field ids. */
  fields: string[];
  /** Domain ids. */
  domains: string[];
  tags: string[];
  types: QuestionType[];
  cols: CollectionLabel[];
  bands: DifficultyBand[];
  minLevel: number;
  maxLevel: number;
}

/**
 * The top of the level filter: xp.ts MAX_LEVEL (20), so the post-mastery
 * levels 13–20 are listed under the default filter (roadmap.md question 8,
 * F16 seam 20). "Mastered" (isMastered, the status chip) still means level 12+.
 */
export const LEVEL_FILTER_MAX = MAX_LEVEL;

export const EMPTY_FILTERS: Readonly<LibraryFilters> = Object.freeze({
  q: "",
  status: "all",
  fields: [],
  domains: [],
  tags: [],
  types: [],
  cols: [],
  bands: [],
  minLevel: 1,
  maxLevel: LEVEL_FILTER_MAX,
});

/** URL keys, one per family. `idea` (the open detail) rides along but is not a filter. */
export const URL_KEYS = {
  q: "q",
  status: "show",
  fields: "field",
  domains: "domain",
  tags: "tag",
  types: "type",
  cols: "col",
  bands: "band",
  levels: "lv",
  idea: "idea",
} as const;

const MAX_VALUES = 60;
const MAX_TEXT = 200;

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function all(src: ParamSource, key: string): string[] {
  if (src instanceof URLSearchParams) return src.getAll(key);
  const v = src[key];
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function uniqueText(values: string[]): string[] {
  const out: string[] = [];
  for (const raw of values) {
    const v = raw.trim().slice(0, MAX_TEXT);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= MAX_VALUES) break;
  }
  return out;
}

function oneOf<T extends string>(values: string[], allowed: readonly T[]): T[] {
  const out: T[] = [];
  for (const v of values) if ((allowed as readonly string[]).includes(v) && !out.includes(v as T)) out.push(v as T);
  return out;
}

function clampLevel(n: number, fallback: number): number {
  return Number.isFinite(n) ? Math.max(1, Math.min(LEVEL_FILTER_MAX, Math.round(n))) : fallback;
}

/** URL → filters. Unknown or malformed values are dropped; nothing throws. */
export function parseFilters(src: ParamSource): LibraryFilters {
  const status = all(src, URL_KEYS.status)[0];
  const [lo, hi] = (all(src, URL_KEYS.levels)[0] ?? "").split("-").map((s) => Number.parseInt(s, 10));
  let minLevel = clampLevel(lo, 1);
  let maxLevel = clampLevel(hi, LEVEL_FILTER_MAX);
  if (minLevel > maxLevel) [minLevel, maxLevel] = [maxLevel, minLevel];
  return {
    q: (all(src, URL_KEYS.q)[0] ?? "").slice(0, MAX_TEXT),
    status: (STATUSES as readonly string[]).includes(status ?? "") ? (status as LibraryStatus) : "all",
    fields: uniqueText(all(src, URL_KEYS.fields)),
    domains: uniqueText(all(src, URL_KEYS.domains)),
    tags: uniqueText(all(src, URL_KEYS.tags)),
    types: oneOf(all(src, URL_KEYS.types), QUESTION_TYPES),
    cols: oneOf(all(src, URL_KEYS.cols), COLLECTION_LABELS),
    bands: oneOf(all(src, URL_KEYS.bands), DIFFICULTY_BANDS),
    minLevel,
    maxLevel,
  };
}

/** Filters → URL, defaults omitted, in a stable order (so the same filters give the same URL). */
export function filtersToParams(f: LibraryFilters, extra?: { idea?: string | null }): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set(URL_KEYS.q, f.q.trim());
  if (f.status !== "all") p.set(URL_KEYS.status, f.status);
  for (const v of f.fields) p.append(URL_KEYS.fields, v);
  for (const v of f.domains) p.append(URL_KEYS.domains, v);
  for (const v of f.tags) p.append(URL_KEYS.tags, v);
  for (const v of f.types) p.append(URL_KEYS.types, v);
  for (const v of f.cols) p.append(URL_KEYS.cols, v);
  for (const v of f.bands) p.append(URL_KEYS.bands, v);
  if (f.minLevel > 1 || f.maxLevel < LEVEL_FILTER_MAX) p.set(URL_KEYS.levels, `${f.minLevel}-${f.maxLevel}`);
  if (extra?.idea) p.set(URL_KEYS.idea, extra.idea);
  return p;
}

/** How many facet families (not the search box, not the quick status chip) narrow the list. */
export function facetCount(f: LibraryFilters): number {
  return (
    f.fields.length +
    f.domains.length +
    f.tags.length +
    f.types.length +
    f.cols.length +
    f.bands.length +
    (f.minLevel > 1 || f.maxLevel < LEVEL_FILTER_MAX ? 1 : 0)
  );
}

export function isUnfiltered(f: LibraryFilters): boolean {
  return f.q.trim() === "" && f.status === "all" && facetCount(f) === 0;
}

export function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

let cutoff = { now: Number.NaN, at: 0 };
/** Due is due.ts's one rule, as the review queue reads it: any time this life day. Worked out once per `now`. */
function dueBy(now: number): number {
  if (cutoff.now !== now) cutoff = { now, at: dueCutoff(new Date(now)).getTime() };
  return cutoff.at;
}

/** One idea against the status chip. Archived ideas appear only under "Archived". */
export function matchesStatus(idea: LibraryIdea, status: LibraryStatus, now: number): boolean {
  if (status === "archived") return idea.isArchived;
  if (idea.isArchived) return false;
  switch (status) {
    case "all":
      return true;
    case "due":
      return idea.dueAt <= dueBy(now);
    case "fading":
      return isFading(idea);
    case "mastered":
      return isMastered(idea);
    case "struggling":
      return idea.failedAttempts > 0;
  }
}

/** Past its grace: forgetting.ts ideaOutlook says fading or forgetting. Never an archived idea (not scheduled). */
export function isFading(idea: Pick<LibraryIdea, "isArchived" | "outlook">): boolean {
  return !idea.isArchived && (idea.outlook.status === "fading" || idea.outlook.status === "forgetting");
}

/**
 * One idea against every facet: OR inside a facet, AND across facets.
 * `haystack` is searchText(idea), precomputed by the caller.
 * An active difficulty filter excludes unscored ideas (difficulty 0): they
 * have no band, and filing them under Intro would claim something never measured.
 */
export function matchesFilters(idea: LibraryIdea, f: LibraryFilters, now: number, haystack?: string): boolean {
  if (!matchesStatus(idea, f.status, now)) return false;
  if (f.fields.length > 0 && !f.fields.includes(idea.fieldId)) return false;
  if (f.domains.length > 0 && !f.domains.includes(idea.domainId)) return false;
  if (f.tags.length > 0 && !idea.tags.some((t) => f.tags.includes(t))) return false;
  if (f.types.length > 0 && !f.types.includes(idea.questionType)) return false;
  if (f.cols.length > 0 && !f.cols.includes(idea.collectionLabel)) return false;
  if (f.bands.length > 0 && (idea.difficulty <= 0 || !f.bands.includes(bandFor(idea.difficulty)))) return false;
  if (idea.level < f.minLevel || idea.level > f.maxLevel) return false;
  const words = wordsOf(f.q);
  if (words.length > 0 && !matchesWords(haystack ?? searchText(idea), words)) return false;
  return true;
}

/**
 * A query's one flat list: the ideas that match every facet, best match first (brain-search rankOf over the title and
 * question, then the answer, then the rest), ties by urgency. Under All, archived matches follow at the end.
 */
export function bestMatches(ideas: readonly LibraryIdea[], f: LibraryFilters, now: number, haystacks?: ReadonlyMap<string, string>): LibraryIdea[] {
  const words = wordsOf(f.q);
  const ranked = (status: LibraryStatus) =>
    ideas
      .filter((i) => matchesFilters(i, { ...f, status }, now, haystacks?.get(i.id)))
      .map((idea) => ({
        idea,
        rank: rankOf(
          {
            head: foldText(`${idea.title ?? ""} ${displayQuestion(idea.questionType, idea.question)}`),
            answer: foldText(displayAnswer(idea.questionType, idea.answer)),
            rest: haystacks?.get(idea.id) ?? searchText(idea),
          },
          words
        ),
      }))
      .sort((a, b) => a.rank - b.rank || byUrgency(a.idea, b.idea))
      .map((r) => r.idea);
  return f.status === "all" ? [...ranked("all"), ...ranked("archived")] : ranked(f.status);
}

export interface BrainFound {
  /** How: every word as typed, or a looser reading, which has to be said (brain-search PASS_WORDS). */
  pass: SearchPass;
  /** What to mark in the snippets. */
  words: readonly string[];
  ideas: LibraryIdea[];
  notes: BrainNote[];
}

/**
 * One search over the cards and the notes. Only when nothing in either holds the words as typed are they read more
 * loosely (looserMatches), over both together, archived cards still last. The texts are searchText's and the notes'
 * folded words, when the caller has them.
 */
export function searchBrain(
  ideas: readonly LibraryIdea[],
  notes: readonly BrainNote[],
  f: LibraryFilters,
  now: number,
  texts: { ideas?: ReadonlyMap<string, string>; notes?: ReadonlyMap<string, string> } = {}
): BrainFound {
  const words = wordsOf(f.q);
  const noteText = (n: BrainNote) => texts.notes?.get(n.id) ?? foldText(n.text);
  const best = bestMatches(ideas, f, now, texts.ideas);
  const kept = words.length > 0 ? notes.filter((n) => matchesWords(noteText(n), words)) : [];
  if (words.length === 0 || best.length + kept.length > 0) return { pass: "exact", words, ideas: best, notes: kept };

  type Row = { idea: LibraryIdea } | { note: BrainNote };
  const rows: Row[] = [...bestMatches(ideas, { ...f, q: "" }, now, texts.ideas).map((idea) => ({ idea })), ...notes.map((note) => ({ note }))];
  const near = looserMatches(
    rows,
    f.q,
    (r) => ("idea" in r ? (texts.ideas?.get(r.idea.id) ?? searchText(r.idea)) : noteText(r.note)),
    (r) => ("idea" in r ? foldText(`${r.idea.title ?? ""} ${displayQuestion(r.idea.questionType, r.idea.question)}`) : noteText(r.note))
  );
  if (!near) return { pass: "exact", words, ideas: [], notes: [] };
  const cards = near.rows.flatMap((r) => ("idea" in r ? [r.idea] : []));
  return { pass: near.pass, words: near.words, ideas: [...cards.filter((i) => !i.isArchived), ...cards.filter((i) => i.isArchived)], notes: near.rows.flatMap((r) => ("note" in r ? [r.note] : [])) };
}

/** Where a match was, when a word of it is not in the headline: about 90 characters around it. Null when the headline says it all. */
export function rowSnippet(idea: LibraryIdea, words: readonly string[]): { text: string; hit: boolean }[] | null {
  const head = foldText(ideaHeadline(idea));
  const missing = words.filter((w) => !head.includes(w));
  if (missing.length === 0) return null;
  const sources = [
    displayAnswer(idea.questionType, idea.answer),
    displayQuestion(idea.questionType, idea.question),
    // An old long title is cut in the headline.
    idea.title ?? "",
    idea.extra ?? "",
    idea.corePremise ?? "",
    idea.tags.map((t) => `#${t}`).join(" "),
    `${idea.domainName}, ${idea.fieldName}`,
  ];
  for (const text of sources) {
    const parts = snippetOf(text, missing);
    if (parts) return parts;
  }
  return null;
}

/** Past this many characters a text reads at body size, not as one large line. */
export const LONG_TEXT = 160;

// ─── The Brain home ─────────────────────────────────────────────────────────

export type RecentItem = { kind: "note"; at: number; note: BrainNote } | { kind: "card"; at: number; idea: LibraryIdea };

export const RECENT_MAX = 4;

/** The newest thoughts and cards, merged by when they were kept; archived cards left out. */
export function recentOf(notes: readonly BrainNote[], ideas: readonly LibraryIdea[], max = RECENT_MAX): RecentItem[] {
  const cards = ideas.filter((i) => !i.isArchived).map((idea): RecentItem => ({ kind: "card", at: idea.createdAt, idea }));
  const thoughts = notes.map((note): RecentItem => ({ kind: "note", at: note.createdAt, note }));
  return [...thoughts, ...cards].sort((a, b) => b.at - a.at).slice(0, max);
}

/** How many cards are due this life day (the review queue's own rule), and when the next one after it is. */
export function dueTodayOf(ideas: readonly LibraryIdea[], now: number): { due: number; nextAt: number | null } {
  const by = dueBy(now);
  let due = 0;
  let nextAt: number | null = null;
  for (const i of ideas) {
    if (i.isArchived) continue;
    if (i.dueAt <= by) due++;
    else if (nextAt === null || i.dueAt < nextAt) nextAt = i.dueAt;
  }
  return { due, nextAt };
}

const weekday = (at: number, tz: string) => new Date(at).toLocaleDateString("en-GB", { weekday: "long", timeZone: tz });

/** The day a card falls due next: "tomorrow", "Friday", "14 Mar". */
export function nextDayWords(at: number, now: number, tz: string = LIFE_TZ): string {
  const days = daysBetween(dayKeyOf(new Date(now), tz), dayKeyOf(new Date(at), tz));
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return days < 7 ? weekday(at, tz) : shortDate(at, now, tz);
}

/** When a thought was kept, as you would say it. In the life time zone, so the server and the browser agree. */
export function whenWords(at: number, now: number, tz: string = LIFE_TZ): string {
  const ms = now - at;
  if (ms < 60_000) return "just now";
  if (ms < HOUR) return `${Math.floor(ms / 60_000)} min ago`;
  const date = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });
  const days = Math.round((Date.parse(date(now)) - Date.parse(date(at))) / DAY);
  if (days <= 0) {
    const [h, m] = new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).split(":");
    const hour = Number(h);
    return `${hour % 12 || 12}:${m} this ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}`;
  }
  if (days === 1) return "yesterday";
  return days < 7 ? weekday(at, tz) : shortDate(at, now, tz);
}

export interface StatusCounts {
  all: number;
  due: number;
  fading: number;
  mastered: number;
  struggling: number;
  archived: number;
}

/** The quick chips' counts, over the whole library (not the current filters). */
export function statusCounts(ideas: readonly LibraryIdea[], now: number): StatusCounts {
  const c: StatusCounts = { all: 0, due: 0, fading: 0, mastered: 0, struggling: 0, archived: 0 };
  for (const i of ideas) {
    if (i.isArchived) {
      c.archived++;
      continue;
    }
    c.all++;
    if (i.dueAt <= dueBy(now)) c.due++;
    if (isFading(i)) c.fading++;
    if (isMastered(i)) c.mastered++;
    if (i.failedAttempts > 0) c.struggling++;
  }
  return c;
}

// ─── Status, urgency and the outlook (forgetting.ts ideaOutlook) ────────────

/** A row's status chip: the outlook's four, and Mastered for a mastered idea that is fresh. */
export type RowStatus = IdeaOutlook["status"] | "mastered";

export const ROW_STATUS_META: Readonly<Record<RowStatus, { label: string; tone: ChipTone; icon?: IconName }>> = {
  fresh: { label: "Fresh", tone: "quiet" },
  due: { label: "Due", tone: "quiet", icon: "clock" },
  fading: { label: "Fading", tone: "owed" },
  forgetting: { label: "Forgetting", tone: "owed" },
  mastered: { label: "Mastered", tone: "kept", icon: "check" },
};

/**
 * The chip a row wears: Forgetting, Fading and Due say what the idea needs and
 * win over Mastered; a mastered idea not yet due reads Mastered; anything else
 * Fresh. Archived ideas are not scheduled: no chip (null).
 */
export function rowStatusOf(idea: Pick<LibraryIdea, "isArchived" | "level" | "outlook">): RowStatus | null {
  if (idea.isArchived) return null;
  const s = idea.outlook.status;
  if (s !== "fresh") return s;
  return isMastered(idea) ? "mastered" : "fresh";
}

/** Most urgent first: forgetting, fading, due, fresh (a mastered idea is fresh here). */
export const URGENCY: Readonly<Record<IdeaOutlook["status"], number>> = { forgetting: 0, fading: 1, due: 2, fresh: 3 };

/** Sort by urgency, then the oldest due date, then id (a stable order for the same data). */
export function byUrgency(a: Pick<LibraryIdea, "outlook" | "dueAt" | "id">, b: Pick<LibraryIdea, "outlook" | "dueAt" | "id">): number {
  return URGENCY[a.outlook.status] - URGENCY[b.outlook.status] || a.dueAt - b.dueAt || a.id.localeCompare(b.id);
}

/**
 * One level line for the row's accessible name and the detail's heading, so
 * the two never disagree (the row said "of 20", the detail "of 12"):
 * "L9 · mastery at 12", "L12 · mastered", "L14 · past mastery".
 */
export function levelLine(level: number): string {
  const L = Math.max(1, Math.floor(level));
  if (L < MASTERY_LEVEL) return `L${L} · mastery at ${MASTERY_LEVEL}`;
  return L === MASTERY_LEVEL ? `L${L} · mastered` : `L${L} · past mastery`;
}

/**
 * What the next level needs, short (a Field page row): "1 of 2 clean recalls",
 * "clean recall raises it", "held by a miss", or "top level" at MAX_LEVEL.
 */
export function nextNeedShort(o: Pick<IdeaOutlook, "nextLevel" | "cleanNeeded" | "cleanDone" | "heldByMiss" | "ease">): string {
  if (o.nextLevel === null) return "top level";
  if (o.heldByMiss) return "held by a miss";
  if (o.ease < EASE_REBUILT) return "rebuilding after a miss";
  return o.cleanNeeded === 2 ? `${Math.min(o.cleanDone, 2)} of 2 clean recalls` : "clean recall raises it";
}

/** "Next: L9 after 2 clean recalls · 1 of 2 done", "Next: L5 · a clean recall raises it", or the top of the ladder. */
export function nextLevelSentence(o: Pick<IdeaOutlook, "nextLevel" | "cleanNeeded" | "cleanDone" | "heldByMiss" | "ease">): string {
  if (o.nextLevel === null) return `Top of the ladder: L${MAX_LEVEL}`;
  if (o.ease < EASE_REBUILT) return `Next: L${o.nextLevel}, once clean recalls have rebuilt its spacing`;
  const held = o.heldByMiss ? " · a miss this cycle holds it" : "";
  if (o.cleanNeeded === 2) return `Next: L${o.nextLevel} after 2 clean recalls · ${Math.min(o.cleanDone, 2)} of 2 done${held}`;
  return `Next: L${o.nextLevel} · a clean recall raises it${held}`;
}

/** "Due in 12 days" · "Due in 5 h" · "Due now" · "Due since 3 Oct" (the row's precision, as a sentence). */
export function dueLine(dueAt: number, now: number): string {
  const ms = dueAt - now;
  if (ms <= 0) return ms > -DAY ? "Due now" : `Due since ${shortDate(dueAt, now)}`;
  if (ms < HOUR) return "Due within the hour";
  if (ms < DAY) return `Due in ${Math.floor(ms / HOUR)} h`;
  const d = Math.floor(ms / DAY);
  return d === 1 ? "Due in 1 day" : `Due in ${d} days`;
}

/**
 * The idea's own spacing against the ladder (forgetting.ts IdeaOutlook.ease, xp.ts ease), as it prints:
 * "Spacing 1.3× — you recall this one well" (above 1.0×), "Spacing 0.7× — this one is tricky" (below it), or
 * "Spacing 1.0× — the standard ladder". Read at one decimal, so the words always match the figure shown.
 */
export function spacingLine(ease: number): string {
  if (ease < EASE_REBUILT) return "Short spacing after a miss — each clean recall brings it back";
  const shown = easeText(ease);
  const r = Number.parseFloat(shown);
  if (r > 1) return `Spacing ${shown} — you recall this one well`;
  if (r < 1) return `Spacing ${shown} — this one is tricky`;
  return `Spacing ${shown} — the standard ladder`;
}

/**
 * The card's daily decay, the λ mapping the rules page publishes ("Daily decay = 0.105 / interval", blueprint 3.1a):
 * forgetting.ts DESIGN_DECAY over the card's own interval (intervalOf: its level's baseline times its ease), the share
 * of recall it loses a day once past its grace. As it prints: "Daily decay 0.015 = 0.105 / 7 days" (L4 at 1.0×),
 * "Daily decay 0.00066 = 0.105 / 160 days" (L12); three decimals, or two significant figures below 0.001.
 */
export function decayLine(level: number, ease: number): string {
  const days = intervalOf(level, ease);
  const lambda = DESIGN_DECAY / days;
  const shown = lambda >= 0.001 ? lambda.toFixed(3) : lambda.toPrecision(2);
  const d = Math.round(days * 10) / 10;
  return `Daily decay ${shown} = ${DESIGN_DECAY.toFixed(3)} / ${d} ${d === 1 ? "day" : "days"}`;
}

/**
 * The detail's outlook, one line each (an archived idea has none: it is not scheduled):
 *   "Next: L9 after 2 clean recalls · 1 of 2 done" (or "Next: L5 · a clean recall raises it")
 *   "Due in 12 days"
 *   "Starts fading 30 Oct" (or "Fading since 30 Oct"; never within 3 days of falling due, the 72 h floor)
 *   "Loses L8 around 20 Nov if not reviewed" (none at level 1: nothing to lose)
 *   "Daily decay 0.002 = 0.105 / 50 days" (decayLine: its level and ease; blueprint P13)
 *   "Spacing 1.3× — you recall this one well" (spacingLine: its ease)
 */
export function outlookLines(idea: Pick<LibraryIdea, "isArchived" | "level" | "dueAt" | "outlook">, now: number): string[] {
  if (idea.isArchived) return [];
  const o = idea.outlook;
  const out = [nextLevelSentence(o), dueLine(idea.dueAt, now)];
  const fadeAt = Date.parse(o.fadingFrom);
  if (Number.isFinite(fadeAt)) out.push(fadeAt > now ? `Starts fading ${shortDate(fadeAt, now)}` : `Fading since ${shortDate(fadeAt, now)}`);
  const lossAt = o.nextLossAt ? Date.parse(o.nextLossAt) : Number.NaN;
  if (Number.isFinite(lossAt) && idea.level > 1) out.push(`Loses L${Math.floor(idea.level)} around ${shortDate(Math.max(lossAt, now), now)} if not reviewed`);
  out.push(decayLine(o.level, o.ease));
  out.push(spacingLine(o.ease));
  return out;
}

// ─── Reading a row ──────────────────────────────────────────────────────────

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The row's due line. Plain durations, never a calendar guess. */
export function dueLabel(dueAt: number, now: number): string {
  const ms = dueAt - now;
  if (ms <= 0) return "due now";
  if (ms < HOUR) return "due within the hour";
  if (ms < DAY) return `next in ${Math.floor(ms / HOUR)} h`;
  const d = Math.floor(ms / DAY);
  return d === 1 ? "next in 1 day" : `next in ${d} days`;
}

/** The same fact as a sentence on the idea page. */
export function dueSentence(dueAt: number, now: number): string {
  const ms = dueAt - now;
  if (ms <= 0) return "Due for review now";
  const label = dueLabel(dueAt, now);
  return `Next review ${label.replace(/^next /, "")}`;
}

/** "L3.4" for a fractional field level, "L3" for a whole one. */
export function levelText(level: number): string {
  const r = Math.round(level * 10) / 10;
  return `L${Number.isInteger(r) ? r : r.toFixed(1)}`;
}

/**
 * The field tile's ornament, mapped to the material ladder: Nascent iron,
 * Established bronze, Substantial silver, Formidable gold, Monumental astral.
 * A Dormant field (no points yet) has no material: its stripe is a dashed rim.
 */
export const TIER_MATERIAL: Readonly<Record<FieldTier, Material | null>> = {
  DORMANT: null,
  NASCENT: "iron",
  ESTABLISHED: "bronze",
  SUBSTANTIAL: "silver",
  FORMIDABLE: "gold",
  MONUMENTAL: "astral",
};

export function tierMaterial(level: number): Material | null {
  return TIER_MATERIAL[fieldTier(level).tier];
}

// ─── History ────────────────────────────────────────────────────────────────

/** One REVIEW row from the life ledger, as the idea page reads it. */
export interface HistoryRow {
  /**
   * srs.ts: "advanced", "advanced · mastered", "strike", "degraded", "shielded";
   * since revision 4 with the level appended ("advanced · L11→12",
   * "advanced · mastered · L11→12", "strike · L11"); backfill: "backfill: passed review".
   */
  detail: string | null;
  /** Epoch ms. */
  at: number;
  /** Written by scripts/backfill-activity.ts (passes only), not live. */
  backfill: boolean;
}

export interface IdeaHistory {
  /** The last HISTORY_SEGS outcomes, oldest first. */
  segs: Segment[];
  recalls: number;
  misses: number;
  total: number;
  /** Some rows came from the backfill, which recorded passes only (never a miss). */
  backfilled: boolean;
  /** Epoch ms of the first live row (every outcome recorded from here on), or null if none yet. */
  firstLiveAt: number | null;
}

export const HISTORY_SEGS = 12;

/**
 * "on" for a recall, "miss" for a strike, a degradation, or a degradation a
 * shield absorbed; null for anything else. Read through roadmap-types
 * parseReviewDetail, the one reader of srs.ts's detail, so a tagged row
 * ("strike · L11", "advanced · mastered · L11→12") reads as its untagged form
 * did and the idea page keeps every miss.
 */
export function outcomeOf(detail: string | null): "on" | "miss" | null {
  switch (parseReviewDetail(detail).outcome) {
    case "advanced":
    case "backfill":
      return "on";
    case "strike":
    case "degraded":
    case "shielded":
      return "miss";
    default:
      return null;
  }
}

export function historyOf(rows: readonly HistoryRow[]): IdeaHistory {
  const sorted = [...rows].sort((a, b) => a.at - b.at);
  const outcomes: ("on" | "miss")[] = [];
  let recalls = 0;
  let misses = 0;
  let sawBackfill = false;
  let firstLive: number | null = null;
  for (const r of sorted) {
    const o = outcomeOf(r.detail);
    if (!o) continue;
    if (r.backfill) sawBackfill = true;
    else if (firstLive === null) firstLive = r.at;
    outcomes.push(o);
    if (o === "on") recalls++;
    else misses++;
  }
  return {
    segs: outcomes.slice(-HISTORY_SEGS),
    recalls,
    misses,
    total: outcomes.length,
    backfilled: sawBackfill,
    firstLiveAt: firstLive,
  };
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
}

/** "9 recalls, 1 miss" (or "No reviews recorded yet"). */
export function historySummary(h: IdeaHistory): string {
  if (h.total === 0) return "No reviews recorded yet";
  return `${plural(h.recalls, "recall")}, ${plural(h.misses, "miss", "misses")}`;
}

/**
 * "14 Mar" / "14 Mar 2025" (the year only when it is not this one), in the
 * life time zone, so the server render and the browser agree.
 */
export function shortDate(at: number, now: number, tz: string = LIFE_TZ): string {
  const year = (t: number) => new Date(t).toLocaleDateString("en-GB", { year: "numeric", timeZone: tz });
  const sameYear = year(at) === year(now);
  return new Date(at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: tz,
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/**
 * A stored cloze back to its authoring template: "[1]" → "{{Paris}}". The
 * question is stored blanked and the spans as a JSON array (idea-payload.ts),
 * so editing starts from exactly what the author wrote.
 */
export function clozeTemplate(question: string, answer: string): string {
  const spans = decodeStringArray(answer);
  return question.replace(/\[(\d+)\]/g, (m, n: string) => {
    const span = spans[Number(n) - 1];
    return span === undefined ? m : `{{${span}}}`;
  });
}
