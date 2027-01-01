/**
 * Which of the 24 topics a thing is about, by its words, and what a topic's shelf holds. Rules and lists (topics-data.ts), no
 * model. Pure, and for the server: no client file may import it, the lists are 25 kB.
 *
 *   TOPICS · TOPIC_IDS · topicById · topicName       the topics, in the order they are listed
 *   objectId · objectById · topicOfObject            an object is "<topic>-<piece>"
 *   topicOf(text)                                    the topic its words name, or null
 *   goalTopic · taskTopic · cardTopic · fieldTopic   what is asked first, and what when no word says it
 *   SESSION_TOPIC · CATEGORY_TOPIC · NEAR            by a session's kind, by a task's category, the three nearest topics
 *   DOING_AT · RANK_AT · rankNoOf                    the deeds that win an object, and those that bring a rank
 *   topicRow(…)                                      the row "Topic: Music" with the list behind it
 *
 * The user's own choice (COLLECT row topicKey) wins over every word: TopicChoices.
 */
import type { ObjectId, TopicChoices, TopicId, TopicRowView, TopicTarget } from "./collection-types";
import { TOPICS, TRAPS, WEAK, type PieceData, type TopicData } from "./topics-data";

export { TOPICS };
export const TOPIC_IDS: readonly TopicId[] = TOPICS.map((t) => t.id);
const BY_ID = new Map(TOPICS.map((t) => [t.id, t]));
export const topicById = (id: TopicId): TopicData => BY_ID.get(id)!;
export const topicName = (id: TopicId): string => topicById(id).name;
export const isTopicId = (v: unknown): v is TopicId => typeof v === "string" && BY_ID.has(v as TopicId);

// ── The objects ──

export interface TopicObject extends PieceData {
  /** The whole id: "music-violin". `piece` is the part after the topic. */
  id: ObjectId;
  piece: string;
  topic: TopicId;
  /** A doing one: 0, 1 or 2, its place in DOING_AT. Null: it comes in a chest. */
  step: 0 | 1 | 2 | null;
}
export const objectId = (topic: TopicId, piece: string): ObjectId => `${topic}-${piece}`;
const SHELVES = new Map<TopicId, readonly TopicObject[]>(
  TOPICS.map((t) => {
    let step = 0;
    return [t.id, t.pieces.map((p): TopicObject => ({ ...p, id: objectId(t.id, p.id), piece: p.id, topic: t.id, step: p.how === "doing" ? (step++ as 0 | 1 | 2) : null }))] as const;
  }),
);
/** The topic's eight, in the order of its shelf. */
export const objectsOf = (topic: TopicId): readonly TopicObject[] => SHELVES.get(topic)!;
export const OBJECTS: readonly TopicObject[] = TOPIC_IDS.flatMap(objectsOf);
const OBJECT_BY_ID = new Map(OBJECTS.map((o) => [o.id, o]));
/** Null for an id this build does not know: it is left out, never guessed. */
export const objectById = (id: string): TopicObject | null => OBJECT_BY_ID.get(id) ?? null;
export const topicOfObject = (id: string): TopicId | null => objectById(id)?.topic ?? null;
export const SHELF_SIZE = 8;

// ── Deeds and ranks ──

/** The deeds that win a topic's three doing objects. */
export const DOING_AT = [10, 40, 120] as const;
/** The deeds that bring its six ranks. */
export const RANK_AT = [1, 10, 25, 40, 120, 300] as const;
/** The rank each doing object keeps for good. */
const DOING_RANK = [2, 4, 5] as const;
/** 0: none yet. Never under what was won, so an undo or a renamed goal takes no rank below an object's. `have`: any object ids. */
export function rankNoOf(topic: TopicId, deeds: number, have: { has(id: string): boolean }): number {
  const mine = objectsOf(topic).filter((o) => have.has(o.id));
  const floor = mine.reduce((n, o) => Math.max(n, o.step === null ? 1 : DOING_RANK[o.step]), 0);
  return Math.max(floor, RANK_AT.filter((n) => deeds >= n).length);
}

// ── Words ──

const list = (s: string): string[] => s.split(",").map((w) => w.trim()).filter(Boolean);
/** Lower case, accents off, split on all but letters, digits and + # . - ; "Pull-ups" and "Warm-up" are two words, "node.js" is one. */
export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}+#.-]+/gu, " ")
    .replace(/\b(pull|push|sit|chin|press)-ups?\b/g, (m) => m.replace("-", " "))
    .split(" ")
    .map((w) => w.replace(/^-+|[.-]+$/g, ""))
    .filter(Boolean);
const norm = (text: string): string => wordsOf(text).join(" ");

/** A topic; null: pass over the whole phrase; a list: pass over these of its words, by place. */
type Meaning = TopicId | null | readonly number[];
interface Table {
  words: ReadonlyMap<string, Meaning>;
  /** The words of "path": matched last of all. */
  path: ReadonlySet<string>;
  /** Phrases whose words are not those of "path". */
  notPath: ReadonlySet<string>;
  weak: ReadonlySet<string>;
  longest: number;
}
/** "hedge funds" finds "hedge fund"; never the other way: "share a photo" is not about shares. */
const singular = (w: string): string | null => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : null);

function build(): Table {
  const words = new Map<string, Meaning>();
  const path = new Set(list(topicById("path").words).map(norm));
  for (const t of TOPICS) if (t.id !== "path") for (const w of list(t.words)) words.set(norm(w), t.id);
  for (const t of TOPICS) {
    const own = (w: string) => (t.id === "path" ? path.has(w) : words.get(w) === t.id);
    for (const phrase of list(t.not).map(norm)) {
      const parts = phrase.split(" ");
      const at = new Set<number>();
      for (let i = 0; i < parts.length; i++)
        for (let n = 1; i + n <= parts.length; n++) {
          const w = parts.slice(i, i + n).join(" ");
          const one = singular(w);
          if (own(w) || (one !== null && own(one))) for (let j = i; j < i + n; j++) at.add(j);
        }
      words.set(phrase, [...at]);
    }
  }
  for (const [topic, phrases] of Object.entries(TRAPS)) for (const p of list(phrases)) words.set(norm(p), topic === "none" ? null : (topic as TopicId));
  let longest = 1;
  for (const w of [...words.keys(), ...path]) longest = Math.max(longest, w.split(" ").length);
  return { words, path, notPath: new Set(list(topicById("path").not).map(norm)), weak: new Set(list(WEAK).map(norm)), longest };
}
let table: Table | null = null;

function match(parts: readonly string[]): TopicId | null {
  const t = (table ??= build());
  const n0 = Math.min(t.longest, parts.length);
  /** Passed over, by place. `gone`: for "path" too. */
  const skip = new Set<number>();
  const gone = new Set<number>();
  const clear = (set: ReadonlySet<number>, i: number, n: number): boolean => {
    for (let j = i; j < i + n; j++) if (set.has(j)) return false;
    return true;
  };
  for (const weak of [false, true])
    for (let n = n0; n > 0; n--)
      for (let i = 0; i + n <= parts.length; i++) {
        if (!clear(skip, i, n)) continue;
        const said = parts.slice(i, i + n).join(" ");
        const one = singular(said);
        const key = t.words.has(said) ? said : one !== null && t.words.has(one) ? one : null;
        if (key === null || t.weak.has(key) !== weak) continue;
        const m = t.words.get(key)!;
        if (typeof m === "string") return m;
        for (let j = 0; j < n; j++) if (m === null || m.includes(j)) skip.add(i + j);
        if (m === null || t.notPath.has(key)) for (let j = 0; j < n; j++) gone.add(i + j);
      }
  for (let n = n0; n > 0; n--) for (let i = 0; i + n <= parts.length; i++) if (clear(gone, i, n) && t.path.has(parts.slice(i, i + n).join(" "))) return "path";
  return null;
}

const KEPT_MAX = 5_000;
const kept = new Map<string, TopicId | null>();
/**
 * The longest phrase wins, then the first one. Weak words ("read", "clean", "design") are looked at only when nothing else
 * matched, and the words of "path" after those. Null: nothing matched.
 */
export function topicOf(text: string | null | undefined): TopicId | null {
  if (!text) return null;
  const before = kept.get(text);
  if (before !== undefined) return before;
  const parts = wordsOf(text);
  const found = match(parts) ?? (parts.some((w) => w.includes("-")) ? match(parts.flatMap((w) => w.split("-").filter(Boolean))) : null);
  if (kept.size >= KEPT_MAX) kept.clear();
  kept.set(text, found);
  return found;
}

// ── What is asked first ──

/** The theme the planner stored with a goal (goal-plan.ts GOAL_THEMES). "Other" says nothing. */
const THEME_TOPIC: Readonly<Record<string, TopicId>> = {
  "Maths and science": "science", Computing: "tech", Languages: "language", "Business and career": "business", Money: "money", "Health and body": "medicine",
  "Sport and games": "sport", "Arts and music": "art", Humanities: "history", "Practical skills": "making", "Mind and habits": "mind",
};
export interface GoalWords {
  goal: string;
  fieldName: string | null;
  family: string | null;
  theme: string | null;
  /** OwnPlan.as, for a goal in the user's own steps: BODY, STUDY or SKILL. */
  own: string | null;
}
/** Its words, its field's, then what the planner or the user said it is. */
export function goalTopic(g: GoalWords): TopicId {
  const said = topicOf(g.goal) ?? topicOf(g.fieldName);
  if (said) return said;
  // A goal of the body is trained, not read about: "Health and body" alone would be the shelf of medicine.
  if (g.own === "BODY" || (g.family === "PERFORM" && (g.theme === "Sport and games" || g.theme === "Health and body"))) return "sport";
  const theme = g.theme === null ? undefined : THEME_TOPIC[g.theme];
  if (theme) return theme;
  return g.family === "LANGUAGE" ? "language" : g.own === "STUDY" ? "writing" : "path";
}

/** By a personal task's category (TaskTemplate.category), when no word of its title is known. The others: "path". */
export const CATEGORY_TOPIC: Readonly<Record<string, TopicId>> = { WORK: "business", CHORE: "home", ERRAND: "home", EXERCISE: "sport", HEALTH: "medicine", STUDY: "writing", CREATIVE: "art", SPIRIT: "calm" };
/** Only of an EXERCISE task: "Run" alone is no word of the big list, because of "Run the dishwasher". */
const EXERCISE_TOPIC: Readonly<Record<string, TopicId>> = { run: "running", runs: "running", lift: "strength", lifting: "strength", legs: "strength", arms: "strength", chest: "strength", back: "strength" };
/** `goal`: of a goal's own task, whose title is the milestone's. */
export function taskTopic(t: { title: string; category: string; goal: TopicId | null }): TopicId {
  if (t.goal) return t.goal;
  const said = topicOf(t.title);
  if (said) return said;
  if (t.category === "EXERCISE") for (const w of wordsOf(t.title)) if (EXERCISE_TOPIC[w]) return EXERCISE_TOPIC[w];
  return CATEGORY_TOPIC[t.category] ?? "path";
}

/** By ExerciseSession.kind. Every other kind: "sport". */
const SESSIONS: Readonly<Record<string, TopicId>> = { WALK: "running", RUN: "running", LIFT: "strength", YOGA: "calm", MOBILITY: "calm" };
export const sessionTopic = (kind: string): TopicId => SESSIONS[kind] ?? "sport";

/** What is known of the field a card is in. `own` and `goalOwn`: the user's choice for the field, and for the goal whose field it is. */
export interface FieldKnown {
  own: TopicId | null;
  goalOwn: TopicId | null;
  goal: TopicId | null;
}
/** A choice, the card's own words, its field's, then its goal's: the cards a goal made are never far from the goal. */
export const cardTopic = (c: { domain: string | null; field: string | null } & FieldKnown): TopicId => c.own ?? c.goalOwn ?? topicOf(c.domain) ?? topicOf(c.field) ?? c.goal ?? "path";
export const fieldTopic = (f: { name: string } & FieldKnown): TopicId => cardTopic({ ...f, domain: null, field: f.name });

export interface GoalFacts extends Omit<GoalWords, "fieldName"> {
  id: string;
  fieldId: string | null;
  field: string | null;
  main: boolean;
}
export const NO_CHOICES: TopicChoices = { goals: new Map(), fields: new Map() };
/** A goal's topic with the user's choices in it: the goal's own, then its field's. */
export const topicOfGoal = (g: GoalFacts, c: TopicChoices): TopicId => c.goals.get(g.id) ?? (g.fieldId === null ? undefined : c.fields.get(g.fieldId)) ?? goalTopic({ ...g, fieldName: g.field });
/** What the goals and the choices say of a field. The main goal first, then the order they come in. */
export function fieldKnown(fieldId: string | null, goals: readonly GoalFacts[], c: TopicChoices): FieldKnown {
  const mine = fieldId === null ? [] : goals.filter((g) => g.fieldId === fieldId).sort((a, b) => Number(b.main) - Number(a.main));
  const chosen = mine.find((g) => c.goals.has(g.id));
  return { own: fieldId === null ? null : (c.fields.get(fieldId) ?? null), goalOwn: chosen ? c.goals.get(chosen.id)! : null, goal: mine[0] ? topicOfGoal(mine[0], c) : null };
}

const ALL: TopicRowView["all"] = TOPICS.map((t) => ({ id: t.id, name: t.name }));
export const topicRow = (target: TopicTarget, topic: TopicId, chosen: boolean): TopicRowView => ({ of: target.of, id: target.id, topic, name: topicName(topic), chosen, all: ALL });
/** The row of a goal's page. */
export const goalTopicRow = (g: GoalFacts, c: TopicChoices): TopicRowView => topicRow({ of: "goal", id: g.id }, topicOfGoal(g, c), c.goals.has(g.id));
/** The row of a field's page. `goals`: those whose field it is, or all of them. */
export const fieldTopicRow = (f: { id: string; name: string }, goals: readonly GoalFacts[], c: TopicChoices): TopicRowView => topicRow({ of: "field", id: f.id }, fieldTopic({ name: f.name, ...fieldKnown(f.id, goals, c) }), c.fields.has(f.id));

// ── Neighbours ──

/** Where a chest may look now and then, beside what was done: the nearest topics. */
export const NEAR: Readonly<Record<TopicId, readonly [TopicId, TopicId, TopicId]>> = {
  money: ["business", "maths", "history"], business: ["money", "writing", "mind"], tech: ["maths", "making", "science"], maths: ["science", "tech", "money"],
  science: ["space", "medicine", "nature"], space: ["science", "maths", "film"], making: ["art", "home", "tech"], medicine: ["science", "mind", "calm"],
  mind: ["medicine", "calm", "writing"], language: ["writing", "places", "history"], writing: ["language", "history", "film"], history: ["writing", "places", "art"],
  art: ["film", "making", "music"], music: ["art", "film", "calm"], film: ["art", "music", "places"], cooking: ["home", "nature", "places"],
  strength: ["sport", "running", "medicine"], running: ["nature", "sport", "strength"], sport: ["running", "strength", "calm"], nature: ["places", "running", "science"],
  home: ["cooking", "making", "nature"], places: ["film", "nature", "language"], calm: ["mind", "nature", "music"], path: ["calm", "writing", "places"],
};
