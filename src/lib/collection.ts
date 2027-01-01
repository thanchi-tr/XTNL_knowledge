/**
 * The collection: what was done, what that wins, what the chests held, and what the screens draw of it. Pure: rows and counts
 * come in (collect-server.ts, momentum-server.ts), nothing is read or written here. For the server only, as topics.ts is.
 *
 *   tallyOf(facts, today, choices)   deeds by topic, of all time, of one day and of 14, and what the marks count
 *   wonOf(chests, rows)              everything won so far, from the CHEST receipts and the COLLECT rows
 *   findState(…)                     what the next chest can hold (finds.ts draws from it)
 *   claimable(…)                     what is won by doing and not written yet; keepsakeDraft(…) its one moment
 *   lookOf(won) · boostDue(…)        the chest in use; the boosts to pay
 *   stepsDue(…) · stepShow(…)        the objects that paid steps of a goal still bring; one of them as its screen draws it
 *   wishAt(won, day) · wishTopics(…)  the shelf picked for a chest's object (the Scout perk); the shelves it can be picked from
 *   showOf · chestShow               a find as a screen draws it
 *   collectView · collectionView     the part Now, the chest and You read, and the whole page
 *
 * One unit for every topic, a deed: 20 minutes of a task, ten of practice or moving, five cards, a visit (three for a new
 * place). Won things never go: an undo or a renamed goal moves the counts, not the shelf.
 *
 * What a place adds here is a count on a shelf, and a kept quote a coin. Neither pays XP or MP; a check-up adds nothing.
 * What was done also makes a goal of its topic a little easier (head-start.ts); what a chest gave never does.
 */
import type { CelebrationDraft } from "./celebration-detect";
import type {
  ChestShow, ChoiceShow, Claim, CollectFacts, CollectView, CollectionView, DayDeeds, Find, FindKind, FindShow, Finish, FreshView, MarkId, MarkView, MonthView, ObjectId, PieceView, ShelfView, Tally, TopicChoices, TopicId, TreatView, WoodId, WoodView,
} from "./collection-types";
import { weekAt, type DaysInput } from "./days";
import { BACK_AFTER, BOOST_GAP, BOOST_XP, RECENT_DAYS, oddsView, stepFind, nextOf, type FindState } from "./finds";
import { goalWorkOf } from "./goal-day";
import { goalHref, marksOf, parseKey } from "./goal-view";
import { YEAR_HREF } from "./year-goal";
import { addDays, dayKeyOf, daysBetween, weekStartKeyOf, type DayKey } from "./life-day";
import { COSMETICS, GOAL_LINEAGE, MOMENT_KEYS, WEAR_KEY, boostRowKey, checkpointRowKey, gotKey, milestoneRowKey, stepKey, type ChestReceipt } from "./momentum";
import { QUOTES } from "./quotes-library";
import type { Quote } from "./quotes";
import { kinOfTopic } from "./topic-kin";
import { DOING_AT, NEAR, NO_CHOICES, OBJECTS, RANK_AT, SHELF_SIZE, TOPICS, TOPIC_IDS, cardTopic, fieldKnown, isTopicId, objectById, objectsOf, rankNoOf, sessionTopic, taskTopic, topicById, topicName, topicOfGoal } from "./topics";
import { isDayKey } from "./weight";

export const COLLECTION_PATH = "/you/collection";

// ════════════════════════════════════════════════════════════════════════════
// What was done
// ════════════════════════════════════════════════════════════════════════════

/** The counts reach this many days back by day; before that only their sums are known. */
export const TALLY_DAYS = 35;
const CARDS_A_DEED = 5;
type Deeds = Partial<Record<TopicId, number>>;
const oldest = (a: { day: DayKey }, b: { day: DayKey }): number => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
const entries = (d: DayDeeds | null): [DayKey, number][] => (d ? Object.entries(d) : []);

/** Fractions stay in (three cards are 0.6 of a deed): a screen shows whole ones, and a topic with three cards was still done. */
export function tallyOf(f: CollectFacts, today: DayKey, choices: TopicChoices = NO_CHOICES): Tally {
  const deeds: Deeds = {};
  const byDay = new Map<DayKey, Deeds>();
  const add = (d: Deeds, topic: TopicId, n: number) => void (d[topic] = (d[topic] ?? 0) + n);
  const dayOf = (day: DayKey): Deeds => {
    let d = byDay.get(day);
    if (!d) byDay.set(day, (d = {}));
    return d;
  };
  const count = (topic: TopicId, n: number, days: DayDeeds | null) => {
    if (n > 0) add(deeds, topic, n);
    for (const [day, m] of entries(days)) if (m > 0) add(dayOf(day), topic, m);
  };

  const goals = new Map(f.goals.map((g) => [g.id, { topic: topicOfGoal(g, choices), main: g.main }]));
  const practised = new Set<DayKey>();
  const moved = new Set<DayKey>();
  let minutes = 0;
  let moves = 0;
  for (const t of f.tasks) {
    const ref = goalWorkOf(t.key);
    const goal = ref ? (goals.get(ref.goalId) ?? null) : null;
    count(taskTopic({ title: t.title, category: t.category, goal: goal?.topic ?? null }), t.deeds, t.days);
    if (ref?.practice) {
      minutes += t.minutes;
      if (goal?.main) for (const [day] of entries(t.days)) practised.add(day);
    }
    if (t.category === "EXERCISE") {
      moves += t.n;
      for (const [day] of entries(t.days)) moved.add(day);
    }
  }
  for (const s of f.sessions) {
    count(sessionTopic(s.kind), s.deeds, s.days);
    moves += s.n;
    for (const [day] of entries(s.days)) moved.add(day);
  }
  // Added up by topic before they are divided, so five cards are one deed whatever decks they are in.
  const cards = new Map<TopicId, { n: number; days: Map<DayKey, number> }>();
  let answered = 0;
  for (const c of f.cards) {
    answered += c.n;
    if (c.gone) continue;
    const topic = cardTopic({ domain: c.domain, field: c.field, ...fieldKnown(c.fieldId, f.goals, choices) });
    const at = cards.get(topic) ?? { n: 0, days: new Map<DayKey, number>() };
    at.n += c.n;
    for (const [day, n] of entries(c.days)) at.days.set(day, (at.days.get(day) ?? 0) + n);
    cards.set(topic, at);
  }
  for (const [topic, c] of cards) count(topic, c.n / CARDS_A_DEED, Object.fromEntries([...c.days].map(([day, n]) => [day, n / CARDS_A_DEED])));
  count("places", f.places.deeds, f.places.days);
  // A check-up and a kept quote count for nothing here: how a day felt is a record, never a way to win something.
  const keptLines = f.quotes.filter((q) => q.kept).length;

  const sums = new Map<DayKey, Deeds>();
  const main = f.goals.find((g) => g.main);
  return {
    deeds,
    on: (day) => byDay.get(day) ?? {},
    recent: (day) => {
      let sum = sums.get(day);
      if (!sum) {
        sum = {};
        for (let i = 0; i < RECENT_DAYS; i++) for (const [topic, n] of Object.entries(byDay.get(addDays(day, -i)) ?? {})) add(sum, topic as TopicId, n);
        sums.set(day, sum);
      }
      return sum;
    },
    main: main ? goals.get(main.id)!.topic : null,
    practisable: main !== undefined && main.ready !== false,
    practised,
    moved,
    totals: {
      practice: minutes / 60,
      steps: f.goals.reduce((n, g) => n + passedOf(g).length, 0),
      moves,
      cards: answered,
      places: f.places.n,
      quotes: keptLines,
    },
  };
}
/** Nothing done, or nothing known: a chest opened then still holds something ("path" is where it looks). */
export const NO_TALLY: Tally = { deeds: {}, on: () => ({}), recent: () => ({}), main: null, practisable: false, practised: new Set(), moved: new Set(), totals: { practice: 0, steps: 0, moves: 0, cards: 0, places: 0, quotes: 0 } };

/** The milestones really passed, not those marked "I know this already", with the day each was. */
/** A month of a year's goal: "m3". */
const YEAR_MARK = /^m\d{1,2}$/;
function passedOf(g: { id: string; marks: unknown }): { id: string; day: DayKey }[] {
  const out: { id: string; day: DayKey }[] = [];
  for (const [key, m] of Object.entries(marksOf(g))) {
    if (!(parseKey(key) || YEAR_MARK.test(key)) || !m || typeof m !== "object" || m.skipped || typeof m.passedAt !== "string") continue;
    const at = new Date(m.passedAt);
    if (!Number.isNaN(at.getTime())) out.push({ id: `${g.id}:${key}`, day: dayKeyOf(at) });
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════════════
// The lists: treats, woods, marks
// ════════════════════════════════════════════════════════════════════════════

/** Small, near and nearly free. None is food as a prize. An id is stored: add at the end. */
export const TREATS: readonly { id: string; title: string }[] = [
  { id: "bath", title: "A long bath" },
  { id: "sun", title: "Ten minutes in the sun" },
  { id: "song", title: "A song you love, played loud" },
  { id: "call", title: "A call to a friend" },
  { id: "walk", title: "A walk with no aim" },
  { id: "cup", title: "Your drink in the good cup" },
  { id: "early", title: "An early night" },
  { id: "film", title: "A film of your choice" },
  { id: "phone", title: "An hour with the phone in a drawer" },
  { id: "sheets", title: "Fresh sheets" },
  { id: "outside", title: "Breakfast outside" },
  { id: "chapter", title: "A chapter in bed" },
  { id: "stretch", title: "A slow stretch on the floor" },
  { id: "route", title: "A new way home" },
  { id: "flower", title: "A flower for the table" },
  { id: "nothing", title: "Nothing at all for fifteen minutes" },
];
const TREAT_TITLE = new Map(TREATS.map((t) => [t.id, t.title]));

export type WoodAt = { day: number } | { deeds: number } | { topics: number } | { cards: number } | { moves: number } | { places: number } | "step" | "weeks" | "goal" | "shelf";
export interface Wood {
  id: WoodId;
  name: string;
  at: WoodAt;
  /** What wins it, for the one still missing; what won it, for its moment. */
  how: string;
  won: string;
}
/** Gold weeks for Mysore sandalwood, in all and never in a row. */
export const GOLD_WEEKS = 4;
const byDay = (id: WoodId, name: string, day: number): Wood => ({ id, name, at: { day }, how: `Day ${day}`, won: `Day ${day}.` });
export const WOODS: readonly Wood[] = [
  byDay("wood-olive", "Olive wood", 3),
  byDay("wood-birch", "Karelian birch", 7),
  byDay("wood-bog", "Bog oak", 14),
  byDay("wood-ziricote", "Ziricote", 25),
  byDay("wood-ebony", "Macassar ebony", 40),
  byDay("wood-amboyna", "Amboyna burl", 60),
  byDay("wood-snakewood", "Snakewood", 90),
  byDay("wood-rosewood", "Fragrant rosewood", 130),
  byDay("wood-redsandal", "Red sandalwood", 180),
  // Only a PAID step or goal: one passed before its practice was in pays nothing (goal-pay.ts), and typing a goal and ticking it wins no wood.
  { id: "wood-greensandal", name: "Green sandalwood", at: "step", how: "Pass a step of a goal, with its practice done", won: "You passed a step of your goal." },
  { id: "wood-mysore", name: "Mysore sandalwood", at: "weeks", how: "Four gold weeks", won: "Four gold weeks." },
  { id: "wood-agar", name: "Agarwood", at: "goal", how: "Finish a goal, with its practice done", won: "You finished a goal." },
  { id: "wood-huon", name: "Huon pine", at: "shelf", how: "Fill a shelf: all eight of one topic", won: "Your first full shelf." },
  { id: "wood-zebra", name: "Zebrawood", at: { deeds: 40 }, how: "40 things done for one shelf", won: "40 things done for one shelf." },
  { id: "wood-purple", name: "Purpleheart", at: { topics: 5 }, how: "Something done for five shelves", won: "Something done for five shelves." },
  { id: "wood-hare", name: "Silver harewood", at: { cards: 200 }, how: "200 cards written or answered", won: "200 cards written or answered." },
  { id: "wood-padauk", name: "Padauk", at: { moves: 50 }, how: "Move 50 times", won: "You moved 50 times." },
  { id: "wood-koa", name: "Koa", at: { places: 10 }, how: "10 different places", won: "10 different places." },
];
const WOOD_BY_ID = new Map<string, Wood>(WOODS.map((w) => [w.id, w]));

/** Two steps in each metal. "practice" is in hours. Totals only, never days in a row: the days have their own medal and their own woods. */
export const MARKS: Readonly<Record<MarkId, readonly [number, number, number, number, number, number]>> = {
  practice: [1, 5, 20, 50, 100, 250],
  steps: [1, 3, 6, 12, 25, 50],
  moves: [1, 12, 30, 75, 150, 300],
  cards: [10, 50, 200, 500, 1500, 5000],
  places: [1, 5, 15, 30, 60, 100],
  quotes: [1, 5, 15, 30, 50, 100],
};
const MARK_IDS = Object.keys(MARKS) as MarkId[];
const MARK_WORDS: Readonly<Record<MarkId, readonly [string, string]>> = {
  practice: ["hour of practice", "hours of practice"], steps: ["step passed", "steps passed"], moves: ["workout", "workouts"], cards: ["card", "cards"], places: ["place", "places"], quotes: ["quote kept", "quotes kept"],
};
const num = (n: number): string => Math.floor(n).toLocaleString("en-GB");
/** "Your first place", "10 places". */
export const markWords = (id: MarkId, n: number): string => (Math.floor(n) === 1 ? `Your first ${MARK_WORDS[id][0]}` : `${num(n)} ${MARK_WORDS[id][1]}`);

/** Of a full month: the days done, rested or set aside that bring its coin. A month only partly lived asks its share, and never fewer than MONTH_LEAST. */
export const MONTH_DAYS = 12;
const MONTH_LEAST = 7;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ════════════════════════════════════════════════════════════════════════════
// What is won
// ════════════════════════════════════════════════════════════════════════════

/** A COLLECT or a BOOST row; momentum-server's LedgerRow is one. */
export interface CollectRow {
  dedupeKey: string | null;
  day: DayKey;
  qty: number | null;
  detail: string | null;
  occurredAt?: Date;
}
type TwoFinds = readonly [Find, Find];
export interface Won {
  /** Every object there, in its best finish, with the day it was first found or won. */
  objects: ReadonlyMap<ObjectId, { finish: Finish; day: DayKey }>;
  /** Objects in an open choice: neither can come again until one is taken. */
  reserved: ReadonlySet<ObjectId>;
  /** What the chests held, a taken choice among them, oldest chest first. `since`: the day it was the user's, later than the chest's for a choice. */
  finds: readonly { day: DayKey; since: DayKey; find: Find }[];
  /** Choices not made, oldest first. */
  open: readonly { day: DayKey; two: TwoFinds }[];
  picks: ReadonlyMap<DayKey, 0 | 1>;
  /** Trims from chests and woods. */
  looks: readonly { id: string; day: DayKey }[];
  /** Won by doing: the ids behind "got:". */
  got: ReadonlySet<string>;
  claims: readonly { id: string; day: DayKey; title: string; qty: number | null; /** The life day it was written. */ on: DayKey }[];
  /** What the paid steps of goals gave, by the step: "<goalId>.<s>.<m>". */
  steps: ReadonlyMap<string, { id: ObjectId; finish: Finish; day: DayKey; /** The life day it was written. */ on: DayKey }>;
  /** The wear:chest row: a look, "plain", or null when there is none. */
  wear: string | null;
  topics: TopicChoices;
  own: readonly { id: string; title: string }[];
  /** The chest days whose treat was taken. */
  took: ReadonlySet<DayKey>;
  /** Daily chests opened. */
  chests: number;
  /** The shelves picked for a next object (wishKey), oldest first. `used`: a later chest held an object of it, whichever of two was taken then. */
  wishes: readonly { monday: DayKey; day: DayKey; topic: TopicId; /** What it took the place of, and the day that was picked: the chests after that day, up to the change, still follow it. */ before: { topic: TopicId; day: DayKey } | null; /** The shelf of the object that came for it. */ came: TopicId | null }[];
  /** The levels whose gift was an object (giftKey), lowest first. */
  gifts: readonly { level: number; id: ObjectId }[];
}

const LINES = new Map<string, Quote>(QUOTES.map((q) => [q.key, q]));
/** A stored find this build knows. An unknown one is left out: the chest shows its amount alone. */
export function isKnownFind(f: unknown): f is Find {
  if (!f || typeof f !== "object") return false;
  const x = f as Find;
  switch (x.k) {
    case "object":
      return typeof x.id === "string" && objectById(x.id) !== null;
    case "line":
      return typeof x.key === "string" && LINES.has(x.key);
    case "back":
      return (x.of === "place" || x.of === "step") && typeof x.id === "string";
    case "boost":
      return x.on === "practice" || x.on === "move";
    case "treat":
      return typeof x.id === "string" && (TREAT_TITLE.has(x.id) || typeof x.title === "string");
    default:
      return false;
  }
}
const choiceOf = (r: ChestReceipt): TwoFinds | null => (Array.isArray(r.choice) && r.choice.length === 2 && r.choice.every(isKnownFind) ? r.choice : null);
const isTrim = (id: string | null): id is string => COSMETICS.some((c) => c.kind === "TRIM" && c.id === id);

/** `chests`: every CHEST receipt with its row's day. `collect`: every COLLECT row. Neither has to be in order. */
export function wonOf(chests: readonly { day: DayKey; receipt: ChestReceipt }[], collect: readonly CollectRow[]): Won {
  const picks = new Map<DayKey, 0 | 1>();
  const pickedOn = new Map<DayKey, DayKey>();
  const claims: Won["claims"][number][] = [];
  const steps = new Map<string, { id: ObjectId; finish: Finish; day: DayKey; on: DayKey }>();
  const own: { id: string; title: string }[] = [];
  const took = new Set<DayKey>();
  const goals = new Map<string, TopicId>();
  const fields = new Map<string, TopicId>();
  let wear: string | null = null;
  const wishes: { monday: DayKey; day: DayKey; topic: TopicId; before: Won["wishes"][number]["before"] }[] = [];
  const gifts: { level: number; id: ObjectId; finish: Finish; day: DayKey }[] = [];
  for (const r of collect) {
    const key = r.dedupeKey ?? "";
    const cut = key.indexOf(":") + 1;
    const of = key.slice(cut);
    switch (key.slice(0, cut)) {
      case "got:":
        claims.push({ id: of, day: r.day, title: r.detail ?? of, qty: r.qty, on: r.occurredAt ? dayKeyOf(r.occurredAt) : r.day });
        break;
      case "step:":
        if (r.detail && objectById(r.detail)) steps.set(of, { id: r.detail, finish: r.qty === 2 || r.qty === 3 ? r.qty : 1, day: r.day, on: r.occurredAt ? dayKeyOf(r.occurredAt) : r.day });
        break;
      case "pick:":
        picks.set(of, r.qty === 1 ? 1 : 0);
        pickedOn.set(of, r.day);
        break;
      case "treat:":
        if (r.detail) own.push({ id: of, title: r.detail });
        break;
      case "took:":
        took.add(of);
        break;
      case "wear:":
        if (key === WEAR_KEY) wear = r.detail;
        break;
      case "topic:":
        if (!isTopicId(r.detail)) break;
        if (of.startsWith("goal:")) goals.set(of.slice(5), r.detail);
        else if (of.startsWith("field:")) fields.set(of.slice(6), r.detail);
        break;
      case "wish:":
        {
          const [topic, was, since] = (r.detail ?? "").split("|");
          if (isTopicId(topic)) wishes.push({ monday: of, day: r.day, topic, before: isTopicId(was) && isDayKey(since) ? { topic: was, day: since } : null });
        }
        break;
      case "gift:":
        if (r.detail && objectById(r.detail) && Number.isInteger(Number(of))) gifts.push({ level: Number(of), id: r.detail, finish: r.qty === 2 || r.qty === 3 ? r.qty : 1, day: r.day });
    }
  }

  const objects = new Map<ObjectId, { finish: Finish; day: DayKey }>();
  const have = (id: ObjectId, finish: Finish, day: DayKey) => {
    const b = objects.get(id);
    objects.set(id, b ? { finish: Math.max(b.finish, finish) as Finish, day: day < b.day ? day : b.day } : { finish, day });
  };
  const looks: { id: string; day: DayKey }[] = [];
  for (const c of claims) {
    if (objectById(c.id)) have(c.id, 1, c.day);
    if (WOOD_BY_ID.has(c.id)) looks.push({ id: c.id, day: c.day });
  }
  for (const s of steps.values()) have(s.id, s.finish, s.day);
  for (const g of gifts) have(g.id, g.finish, g.day);
  const finds: Won["finds"][number][] = [];
  const open: { day: DayKey; two: TwoFinds }[] = [];
  /** The topics each chest's objects were of, both sides of a choice. */
  const drawn: { day: DayKey; topics: TopicId[] }[] = [];
  let n = 0;
  for (const { day, receipt: r } of [...chests].sort(oldest)) {
    if (isTrim(r.cosmetic)) looks.push({ id: r.cosmetic, day });
    if (r.summit) continue;
    n += 1;
    const two = choiceOf(r);
    const pick = two ? picks.get(day) : undefined;
    if (two && pick === undefined) open.push({ day, two });
    const find = two ? (pick === undefined ? null : two[pick]) : isKnownFind(r.find) ? r.find : null;
    drawn.push({ day, topics: (two ?? (find ? [find] : [])).flatMap((f) => (f.k === "object" ? [objectById(f.id)!.topic] : [])) });
    if (!find) continue;
    finds.push({ day, since: pickedOn.get(day) ?? day, find });
    if (find.k === "object") have(find.id, find.f ?? 1, pickedOn.get(day) ?? day);
  }
  return {
    objects, finds, open, picks, looks, claims, steps, own, took, wear, chests: n,
    reserved: new Set(open.flatMap((o) => o.two.flatMap((f) => (f.k === "object" ? [f.id] : [])))),
    got: new Set(claims.map((c) => c.id)),
    topics: { goals, fields },
    wishes: wishes.sort(oldest).map((x) => {
      const from = (t: TopicId | undefined, on: (d: DayKey) => boolean) => (t && drawn.some((d) => on(d.day) && d.topics.includes(t)) ? t : null);
      return { ...x, came: from(x.before?.topic, (d) => d > x.before!.day && d <= x.day) ?? from(x.topic, (d) => d > x.day) };
    }),
    gifts: gifts.sort((a, b) => a.level - b.level).map(({ level, id }) => ({ level, id })),
  };
}

const finishesOf = (w: Pick<Won, "objects">): Map<ObjectId, Finish> => new Map([...w.objects].map(([id, o]) => [id, o.finish]));
const ownedIn = (w: Pick<Won, "objects">, topic: TopicId): number => objectsOf(topic).filter((o) => w.objects.has(o.id)).length;
/** Something of it was done, or an object of it is there. */
export const metTopics = (w: Won, t: Tally | null): TopicId[] => TOPIC_IDS.filter((id) => (t?.deeds[id] ?? 0) > 0 || ownedIn(w, id) > 0);

/** The chest look in use, null for the plain one: what the user set, else the newest won. */
export function lookOf(w: Won, wear: string | null = w.wear): string | null {
  if (wear === "plain") return null;
  if (wear !== null && w.looks.some((l) => l.id === wear)) return wear;
  const newest = [...w.looks].sort((a, b) => oldest(b, a) || claimRank(a.id) - claimRank(b.id))[0];
  return newest?.id ?? null;
}

// ════════════════════════════════════════════════════════════════════════════
// The next chest
// ════════════════════════════════════════════════════════════════════════════

const LINE_MAX = 160;
/** A quote for a chest is short, and for any moment: none that is only for some, none that speaks of a high one. */
const CHEST_LINES = QUOTES.filter((q) => !q.only && !q.high && q.text.length <= LINE_MAX);

/**
 * The quotes that suit the day. After a check-up only those that share a need with the quote it was answered with: no mood is
 * read here, and a quote that pushes never follows a hard moment. A check-up answered with people to talk to shows no quote,
 * and that day gets none from a chest either.
 */
function linesFor(day: DayKey, w: Won, f: CollectFacts, t: Tally): FindState["lines"] {
  const gone = new Set<string>(f.quotes.filter((q) => q.kept || q.hidden).map((q) => q.key));
  for (const x of allFinds(w)) if (x.k === "line") gone.add(x.key);
  const left = CHEST_LINES.filter((q) => !gone.has(q.key));
  if (f.checks.includes(day)) {
    const needs = new Set(f.quotes.filter((q) => q.seenDay === day).flatMap((q) => LINES.get(q.key)?.needs ?? []));
    return left.filter((q) => q.needs.some((n) => needs.has(n))).map((q) => ({ key: q.key, fits: true }));
  }
  const fits = t.practised.has(day) ? ["persist", "drive"] : ["savour", "begin"];
  return left.map((q) => ({ key: q.key, fits: q.needs.some((n) => fits.includes(n)) }));
}
/**
 * The shelf picked for the object of `day`'s chest: the newest pick made on a day before it, until an object of it has come.
 * The day it is picked never counts, so a chest already waiting holds what it held, a pick changed that day among it.
 */
export function wishAt(w: Won, day: DayKey): TopicId | null {
  const changed = w.wishes.find((x) => x.before !== null && x.before.day < day && day <= x.day);
  if (changed) return changed.before!.topic;
  const last = w.wishes.filter((x) => x.day < day).at(-1);
  return last && last.came === null ? last.topic : null;
}
/** The shelves with something done for them and an object still to come, the most done first. */
export const wishTopics = (w: Won, t: Tally): TopicId[] => {
  const s = { have: finishesOf(w), reserved: w.reserved };
  return TOPIC_IDS.filter((id) => (t.deeds[id] ?? 0) > 0 && nextOf(s, id) !== null).sort((a, b) => t.deeds[b]! - t.deeds[a]!);
};
/** Every find there is, both sides of the open choices among them. */
const allFinds = (w: Won): Find[] => [...w.finds.map((x) => x.find), ...w.open.flatMap((o) => o.two)];

/** `boosts`: the dedupeKeys of the BOOST rows. `f` null, or `t` NO_TALLY: the counts could not be read, and the chest still holds something. `scout`: the perk is owned, and the shelf picked for it counts. */
export function findState(day: DayKey, w: Won, boosts: readonly string[], t: Tally, f: CollectFacts | null, scout = false): FindState {
  const paid = new Set(boosts);
  /** By chest, oldest first; an open choice is both its sides. */
  const log = [...w.finds.map((x) => ({ day: x.day, sides: [x.find] })), ...w.open.map((o) => ({ day: o.day, sides: [...o.two] }))].sort(oldest);
  const last = log[log.length - 1];
  const topicsIn = (sides: readonly Find[]) => sides.flatMap((s) => (s.k === "object" ? [objectById(s.id)!.topic] : []));
  const lastObject = [...log].reverse().find((x) => topicsIn(x.sides).length > 0);
  const treatsBefore = log.flatMap((x) => x.sides).flatMap((s) => (s.k === "treat" ? [s.id] : [])).slice(-2);
  const shown = new Set(allFinds(w).flatMap((x) => (x.k === "back" ? [x.id] : [])));
  const boostAt = w.finds.map((x) => x.find.k).lastIndexOf("boost");
  const due = addDays(day, -BACK_AFTER);
  const backs = f
    ? [...f.backs.map((b) => ({ of: "place" as const, id: b.id, day: b.day })), ...f.goals.flatMap(passedOf).map((p) => ({ of: "step" as const, ...p }))]
        .filter((b) => b.day <= due && !shown.has(b.id))
        .sort(oldest)
        .map((b) => ({ of: b.of, id: b.id }))
    : [];
  const movedLately = Array.from({ length: RECENT_DAYS }, (_, i) => addDays(day, -i)).some((d) => t.moved.has(d));
  return {
    day,
    chest: w.chests + 1,
    have: finishesOf(w),
    reserved: w.reserved,
    lastKinds: new Set<FindKind>(last?.sides.map((s) => s.k)),
    lastTopics: new Set(lastObject ? topicsIn(lastObject.sides) : []),
    first: log.length === 0,
    tally: t,
    lines: f ? linesFor(day, w, f, t) : [],
    treats: [...TREATS.map((x) => ({ id: x.id })), ...w.own.map((x) => ({ id: x.id, title: x.title }))].filter((x) => !treatsBefore.includes(x.id)),
    treatsOpen: w.finds.filter((x) => x.find.k === "treat" && !w.took.has(x.day)).length,
    backs,
    boost: t.practisable ? "practice" : movedLately ? "move" : null,
    boostOpen: w.finds.some((x) => x.find.k === "boost" && !paid.has(boostRowKey(x.day))),
    sinceBoost: boostAt < 0 ? BOOST_GAP : w.finds.length - 1 - boostAt,
    wish: scout ? wishAt(w, day) : null,
  };
}

/** At most this many BOOST rows a life week; a third waits for the next. */
export const BOOSTS_A_WEEK = 2;
/**
 * The boosts to pay now, each with the day that earned it: the first day after the chest (after the pick, for a chosen one) with
 * the goal practised, or ten minutes moved. A boost never runs out. With no goal to
 * practise, gone or finished, moving earns it too.
 */
export function boostDue(w: Won, boosts: readonly Pick<CollectRow, "dedupeKey" | "day">[], t: Tally, today: DayKey): { chestDay: DayKey; day: DayKey; xp: number; on: "practice" | "move" }[] {
  const paid = new Set(boosts.map((b) => b.dedupeKey));
  const weeks = boosts.map((b) => weekStartKeyOf(b.day));
  const out: { chestDay: DayKey; day: DayKey; xp: number; on: "practice" | "move" }[] = [];
  for (const { day: chestDay, since, find } of w.finds) {
    if (find.k !== "boost" || paid.has(boostRowKey(chestDay))) continue;
    const on = boostOn(find.on, t);
    const counts = (d: DayKey) => (find.on === "practice" && t.practised.has(d)) || (on === "move" && t.moved.has(d));
    const from = addDays(today, 1 - TALLY_DAYS);
    for (let d = since < from ? from : addDays(since, 1); d <= today; d = addDays(d, 1)) {
      if (!counts(d) || out.some((o) => o.day === d) || weeks.filter((x) => x === weekStartKeyOf(d)).length >= BOOSTS_A_WEEK) continue;
      weeks.push(weekStartKeyOf(d));
      out.push({ chestDay, day: d, xp: find.xp, on: find.on === "practice" && t.practised.has(d) ? "practice" : on });
      break;
    }
  }
  return out;
}
const boostOn = (on: "practice" | "move", t: Tally | null): "practice" | "move" => (on === "practice" && t !== null && !t.practisable ? "move" : on);

// ════════════════════════════════════════════════════════════════════════════
// Won by doing
// ════════════════════════════════════════════════════════════════════════════

/** Rarest first: which of several is said, worn and listed first. Marks and months come after all of these. */
export const CLAIM_ORDER: readonly string[] = [
  "wood-agar", "wood-mysore", "wood-greensandal", "wood-redsandal", "wood-rosewood", "wood-huon", "wood-koa", "wood-snakewood", "wood-hare", "wood-padauk", "wood-amboyna", "wood-purple", "wood-zebra", "wood-ebony", "wood-ziricote", "wood-bog", "wood-birch", "wood-olive",
  ...[2, 1, 0].flatMap((step) => OBJECTS.filter((o) => o.step === step).map((o) => o.id)),
];
const RANK_OF = new Map(CLAIM_ORDER.map((id, i) => [id, i]));
export const claimRank = (id: string): number => RANK_OF.get(id) ?? CLAIM_ORDER.length + (id.startsWith("mark-") ? 0 : id.startsWith("month-") ? 1 : 2);

/** Gold weeks since the first day with something done: this week's as soon as it is gold. */
export function goldWeeksOf(days: DaysInput): number {
  let first = days.today;
  for (const d of days.active) if (d < first) first = d;
  let n = 0;
  for (let monday = weekStartKeyOf(first); monday <= days.today; monday = addDays(monday, 7)) if (weekAt(days, monday).medal === "gold") n += 1;
  return n;
}

function monthClaims(launch: DayKey, days: DaysInput): Claim[] {
  // The days before an account's first deed were never there to be kept (days.ts).
  let start = days.today;
  for (const d of days.active) if (d < start) start = d;
  if (start < launch) start = launch;
  const out: Claim[] = [];
  for (let first: DayKey = `${start.slice(0, 7)}-01`; ; ) {
    const next: DayKey = `${addDays(first, 31).slice(0, 7)}-01`;
    if (next > days.today) return out;
    const from = first < start ? start : first;
    let n = 0;
    for (let d = from; d < next; d = addDays(d, 1)) if (days.active.has(d) || days.held.has(d) || days.away.has(d) || days.declared?.has(d)) n += 1;
    const need = Math.max(MONTH_LEAST, Math.ceil((MONTH_DAYS * daysBetween(from, next)) / daysBetween(first, next)));
    if (n >= need) out.push({ id: `month-${first.slice(0, 7)}`, kind: "month", day: addDays(next, -1), title: `${MONTHS[Number(first.slice(5, 7)) - 1]} ${first.slice(0, 4)}`, qty: n });
    first = next;
  }
}

export interface ClaimInput {
  today: DayKey;
  /** The first day of the momentum rows: no month before it has a coin. */
  launch: DayKey;
  /** Null: the counts could not be read. Then only what the days and the goals won is claimed; the rest waits. */
  tally: Tally | null;
  days: DaysInput;
  /** DaysView.total. */
  total: number;
  goldWeeks: number;
  /** The dedupeKeys of the paid CHECKPOINT and MILESTONE rows; only a goal's own count here. */
  paid: readonly string[];
  won: Won;
}
/** What was won and has no row yet, rarest first. */
export function claimable(p: ClaimInput): Claim[] {
  const { tally: t, today, won } = p;
  const out: Claim[] = [];
  const claim = (c: Claim) => void (!won.got.has(c.id) && out.push(c));
  const objects = new Map(won.objects);
  if (t)
    for (const o of OBJECTS) {
      const n = t.deeds[o.topic] ?? 0;
      if (o.step === null || n < DOING_AT[o.step]) continue;
      objects.set(o.id, objects.get(o.id) ?? { finish: 1, day: today });
      claim({ id: o.id, kind: "object", day: today, title: o.name, qty: Math.floor(n) });
    }
  const goal = p.paid.some((k) => k.startsWith(`ms:${GOAL_LINEAGE}`));
  const step = goal || p.paid.some((k) => k.startsWith(`cp:${GOAL_LINEAGE}`));
  /** The number that won it, or null while it is not. */
  const wonBy = (at: WoodAt): number | null => {
    const reached = (n: number | undefined, need: number) => (n !== undefined && n >= need ? need : null);
    if (at === "step") return step ? 1 : null;
    if (at === "goal") return goal ? 1 : null;
    if (at === "weeks") return reached(p.goldWeeks, GOLD_WEEKS);
    if (at === "shelf") return TOPIC_IDS.some((id) => ownedIn({ objects }, id) === SHELF_SIZE) ? SHELF_SIZE : null;
    if ("day" in at) return reached(p.total, at.day);
    if ("topics" in at) return t ? reached(Object.values(t.deeds).filter((n) => n > 0).length, at.topics) : null;
    if ("deeds" in at) return t ? reached(Math.max(0, ...Object.values(t.deeds)), at.deeds) : null;
    if ("cards" in at) return reached(t?.totals.cards, at.cards);
    return "moves" in at ? reached(t?.totals.moves, at.moves) : reached(t?.totals.places, at.places);
  };
  for (const w of WOODS) {
    const qty = wonBy(w.at);
    if (qty !== null) claim({ id: w.id, kind: "wood", day: today, title: w.name, qty });
  }
  if (t)
    for (const id of MARK_IDS) {
      const n = t.totals[id];
      for (const s of MARKS[id]) if (n >= s) claim({ id: `mark-${id}-${s}`, kind: "mark", day: today, title: markWords(id, s), qty: Math.floor(n) });
    }
  for (const c of monthClaims(p.launch, p.days)) claim(c);
  return out.sort((a, b) => claimRank(a.id) - claimRank(b.id));
}

/**
 * What each paid step of a goal gives that gave nothing yet, oldest first: a step paid before steps gave an object, or while its
 * goal could not be read. `paid`: as in ClaimInput. A goal that is gone gives nothing: its topic is not known any more.
 */
export function stepsDue(paid: readonly string[], w: Pick<Won, "objects" | "reserved" | "steps" | "topics">, goals: CollectFacts["goals"]): { step: string; id: ObjectId; f: Finish }[] {
  const have = finishesOf(w);
  return [...new Set(paid.flatMap((k) => stepOfKey(k) ?? []))].flatMap((step) => {
    const goal = goals.find((g) => step.startsWith(`${g.id}.`));
    const find = goal && !w.steps.has(step) ? stepFind({ have, reserved: w.reserved }, topicOfGoal(goal, w.topics)) : null;
    if (!find) return [];
    have.set(find.id, find.f);
    return [{ step, ...find }];
  });
}
/** A step's pay row ('cp:goal.<goalId>.<s>.<m>', or 'ms:' for the goal's last one) as its object's row names it; null for a roadmap's. */
const stepOfKey = (key: string): string | null => [checkpointRowKey(GOAL_LINEAGE), milestoneRowKey(GOAL_LINEAGE)].flatMap((p) => (key.startsWith(p) ? [key.slice(p.length)] : []))[0] ?? null;

/** "in Music", and "on your own path". */
const inTopic = (id: TopicId): string => (id === "path" ? "on your own path" : `in ${topicName(id)}`);
/** The rarest wood or object of one run as its one moment, with the others in it. Marks and months never make one. */
export function keepsakeDraft(claims: readonly Claim[]): CelebrationDraft | null {
  const things = claims.filter((c) => c.kind === "wood" || c.kind === "object").sort((a, b) => claimRank(a.id) - claimRank(b.id));
  const c = things[0];
  if (!c) return null;
  const o = objectById(c.id);
  const wood = WOOD_BY_ID.get(c.id);
  const deeds = o?.step != null ? DOING_AT[o.step] : 0;
  const line = o ? `${num(deeds)} things done ${inTopic(o.topic)}. Your rank: ${topicById(o.topic).ranks[rankNoOf(o.topic, c.qty ?? deeds, new Set([o.id])) - 1]}.` : (wood?.won ?? "");
  return {
    tier: 2,
    kind: "keepsake",
    dedupeKey: MOMENT_KEYS.keepsake(c.id),
    // The others are in this moment: they never play alone.
    claims: things.slice(1).map((x) => MOMENT_KEYS.keepsake(x.id)),
    facts: { eyebrow: o ? "Won by doing" : "A new chest", title: c.title, lines: [line], numeral: { from: null, to: o ? deeds : (c.qty ?? 1) }, href: COLLECTION_PATH },
    what: [
      o ? { label: `Things done ${inTopic(o.topic)}`, value: num(c.qty ?? deeds) } : { label: "Won with", value: wood?.how ?? c.title },
      ...things.slice(1).map((x) => ({ label: x.title, value: x.kind === "wood" ? "A new chest" : "Won by doing" })),
    ],
  };
}
/** Green sandalwood, Mysore sandalwood, agarwood: said even when a chest or a goal has its own moment in the same run. */
export const ALWAYS_SAID: ReadonlySet<string> = new Set(["wood-agar", "wood-mysore", "wood-greensandal"].map(gotKey));

// ════════════════════════════════════════════════════════════════════════════
// What a screen draws
// ════════════════════════════════════════════════════════════════════════════

const ART = "/chest/v2";
const art = (name: string): string => `${ART}/${name}.webp`;
const FINISH_END: Readonly<Record<Finish, string>> = { 1: "", 2: "-s", 3: "-g" };
export const objectArt = (id: ObjectId, finish: Finish = 1): string => art(`${id}${FINISH_END[finish]}`);
export const crestArt = (topic: TopicId): string => art(`crest-${topic}`);

/** A finish as it is said in a line: the topic's own stone by its name ("now in blue agate"), and gold. No stone is named after a place. */
const finishWord = (finish: 2 | 3, stone: string): string => (finish === 3 ? "gold" : stone[0].toLowerCase() + stone.slice(1));

/** "12 November", with the year when it is not this one. */
function dayWords(day: DayKey, today: DayKey | null): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${today !== null && today.slice(0, 4) !== day.slice(0, 4) ? ` ${y}` : ""}`;
}

/**
 * `w`: with it "3 of 8" is counted now, so an open choice says what it would make. `t`: with it an object of a topic never done
 * says why it came. Null: a find this build does not know.
 */
export function showOf(find: Find, w: Won, f: CollectFacts | null, t: Tally | null = null, today: DayKey | null = null): FindShow | null {
  if (!isKnownFind(find)) return null;
  switch (find.k) {
    case "object": {
      const o = objectById(find.id)!;
      const topic = topicById(o.topic);
      const finish: Finish = find.f ?? 1;
      const now = finish === 1 ? null : finishWord(finish, topic.stone);
      const n = objectsOf(o.topic).filter((x) => x.id === o.id || w.objects.has(x.id)).length;
      const mine = w.objects.get(o.id);
      const last = finish === 1 && mine !== undefined && n === SHELF_SIZE && objectsOf(o.topic).every((x) => w.objects.get(x.id)!.day <= mine.day);
      const fresh = t !== null && !((t.deeds[o.topic] ?? 0) > 0) && o.topic !== "path" && Object.keys(t.deeds).length > 0;
      const near = fresh && TOPIC_IDS.some((id) => (t.deeds[id] ?? 0) > 0 && NEAR[id].includes(o.topic));
      const better = finish === 1 ? 0 : objectsOf(o.topic).filter((x) => x.id === o.id || (w.objects.get(x.id)?.finish ?? 0) >= finish).length;
      const count = now === null ? `${n} of ${SHELF_SIZE}` : `${better} of ${SHELF_SIZE} in ${now}`;
      const fills = finish === 1 && n === SHELF_SIZE && (last || mine === undefined);
      return {
        k: "object",
        id: o.id,
        title: now === null ? o.name : `${o.name}, now in ${now}`,
        sub: fills ? `${topic.name} is full` : fresh ? `${topic.name}, ${near ? "near what you do" : "something new"}. ${count}` : `${topic.name}, ${count}`,
        art: objectArt(o.id, finish),
        text: o.fact,
        material: finish === 1 ? topic.wood : finish === 2 ? topic.stone : "Solid gold",
        ...(finish === 1 ? {} : { finish }),
        crest: last ? crestArt(o.topic) : null,
      };
    }
    case "line": {
      const q = LINES.get(find.key)!;
      return { k: "line", id: q.key, title: q.author ? `A quote from ${q.author}` : "A quote", sub: null, art: null, text: q.text, author: q.author, key: q.key, kept: f?.quotes.some((x) => x.key === q.key && x.kept) ?? false };
    }
    case "back": {
      if (find.of === "place") {
        const b = f?.backs.find((x) => x.id === find.id);
        return { k: "back", id: find.id, title: b?.name ?? "A place you liked", sub: b ? `You liked it, ${dayWords(b.day, today)}` : null, art: b?.photo ? null : art("back"), text: null, photo: b?.photo ? `/places/photo/${b.photo}` : null, href: b ? `/places/${b.id}` : null };
      }
      const [goalId, key] = find.id.split(":");
      const g = f?.goals.find((x) => x.id === goalId);
      const at = g ? passedOf(g).find((x) => x.id === find.id) : undefined;
      const name = g?.names?.[key];
      return { k: "back", id: find.id, title: name ?? (g ? `A step of “${g.goal}”` : "A step you passed"), sub: at ? `You passed it on ${dayWords(at.day, today)}` : null, art: art("back"), text: null, href: g ? (g.year ? YEAR_HREF : goalHref(g.id)) : null };
    }
    case "boost": {
      const on = boostOn(find.on, t);
      return { k: "boost", id: on, title: `${BOOST_XP} XP more`, sub: null, art: art("boost"), text: on === "practice" ? "From tomorrow, with your next practice." : "From tomorrow, the next time you move for ten minutes." };
    }
    case "treat":
      return { k: "treat", id: find.id, title: TREAT_TITLE.get(find.id) ?? find.title ?? "A treat", sub: null, art: art("treat"), text: "A treat for today, or any day." };
  }
}

const stepObject = (w: Won, s: { id: ObjectId; finish: Finish } | undefined): FindShow | null => (s ? showOf({ k: "object", id: s.id, n: 0, ...(s.finish === 1 ? {} : { f: s.finish }) }, w, null) : null);
/** What a paid step gave, with its row in `w`: "Tuning fork", "For your Music shelf, 3 of 8". One that comes again is said as a chest says it. */
export function stepShow(w: Won, step: string): FindShow | null {
  const show = stepObject(w, w.steps.get(step));
  if (!show?.sub || show.finish || show.sub.endsWith(" is full")) return show;
  const topic = objectById(show.id)!.topic;
  return { ...show, sub: show.sub.replace(topicName(topic), `For your ${topic === "path" ? "own path" : `${topicName(topic)} shelf`}`) };
}

function choiceShow(day: DayKey, two: TwoFinds, picked: 0 | 1 | null, w: Won, f: CollectFacts | null, t: Tally | null, today: DayKey | null): ChoiceShow | null {
  const a = showOf(two[0], w, f, t, today);
  const b = showOf(two[1], w, f, t, today);
  return a && b ? { day, two: [a, b], picked } : null;
}
/** What the chest of `day` holds, from its receipt. `w` with that very chest in it. */
export function chestShow(day: DayKey, receipt: ChestReceipt, w: Won, f: CollectFacts | null, t: Tally | null = null, today: DayKey | null = null): ChestShow {
  const two = choiceOf(receipt);
  if (two) return { find: null, choice: choiceShow(day, two, w.picks.get(day) ?? null, w, f, t, today) };
  const find = receipt.find ? showOf(receipt.find, w, f, t, today) : null;
  // One of an earlier day counts from the day after it: today already does.
  if (find?.k === "boost" && today !== null && day < today) return { find: { ...find, text: find.id === "practice" ? "With your next practice." : "The next time you move for ten minutes." }, choice: null };
  return { find, choice: null };
}

function boostView(w: Won, boosts: readonly CollectRow[], t: Tally | null): CollectView["boost"] {
  const paid = new Set(boosts.map((b) => b.dedupeKey));
  const x = [...w.finds].reverse().find((b) => b.find.k === "boost" && !paid.has(boostRowKey(b.day)));
  return x && x.find.k === "boost" ? { on: boostOn(x.find.on, t), xp: x.find.xp } : null;
}

/** `boosts`: the BOOST rows. */
/** A coin's metal: two steps in each. */
const metalAt = (step: number): "bronze" | "silver" | "gold" => (step < 2 ? "bronze" : step < 4 ? "silver" : "gold");
/** Null: a row this build does not know. */
function freshOf(c: { id: string; title: string }, w: Won): FreshView | null {
  const o = objectById(c.id);
  if (o) return { id: c.id, title: c.title, sub: `Earned ${inTopic(o.topic)} · ${ownedIn(w, o.topic)} of ${SHELF_SIZE}`, wood: null, art: objectArt(o.id) };
  const wood = WOOD_BY_ID.get(c.id);
  if (wood) return { id: c.id, title: c.title, sub: `A new chest · ${wood.how}`, wood: wood.id, art: art(`${wood.id}-s`) };
  const mark = MARK_IDS.find((id) => c.id.startsWith(`mark-${id}-`));
  if (mark) {
    const metal = metalAt(MARKS[mark].indexOf(Number(c.id.slice(`mark-${mark}-`.length))));
    return { id: c.id, title: c.title, sub: `A ${metal} coin`, wood: null, art: art(`mark-${mark}-${metal}`) };
  }
  if (!c.id.startsWith("month-")) return null;
  return { id: c.id, title: c.title, sub: "The month's coin", wood: null, art: art(`month-${c.id.slice(-2)}`) };
}

export function collectView(p: { today: DayKey; w: Won; t: Tally; f: CollectFacts; boosts: readonly CollectRow[]; /** Scout is owned. */ scout?: boolean }): CollectView {
  const { today, w, t, f } = p;
  const last = w.finds.find((x) => x.day === today);
  const open = w.open[0];
  const wrote = (r: CollectRow) => (r.occurredAt ? dayKeyOf(r.occurredAt) : r.day);
  const claimed = w.claims.filter((c) => c.on === today).sort((a, b) => claimRank(a.id) - claimRank(b.id));
  return {
    odds: oddsView(findState(today, w, p.boosts.flatMap((b) => b.dedupeKey ?? []), t, f, p.scout)),
    lastFind: last ? showOf(last.find, w, f, t, today) : null,
    choice: open ? choiceShow(open.day, open.two, null, w, f, t, today) : null,
    boost: boostView(w, p.boosts, t),
    fresh: [
      ...claimed.filter((c) => claimRank(c.id) < CLAIM_ORDER.length).flatMap((c) => freshOf(c, w) ?? []),
      // After a wood and what was won by doing, before the coins.
      ...[...w.steps].filter(([, s]) => s.on === today).flatMap(([step, s]) => {
        const show = stepObject(w, s);
        return show ? [{ id: stepKey(step), title: show.title, sub: `For a step of a goal · ${show.sub}`, wood: null, art: objectArt(s.id, s.finish) }] : [];
      }),
      ...claimed.filter((c) => claimRank(c.id) >= CLAIM_ORDER.length).flatMap((c) => freshOf(c, w) ?? []),
      ...p.boosts.filter((b) => wrote(b) === today).map((b) => {
        const x = w.finds.find((y) => boostRowKey(y.day) === b.dedupeKey)?.find;
        return { id: b.dedupeKey ?? "boost", title: `${BOOST_XP} XP more`, sub: x?.k === "boost" && x.on === "move" ? "For moving" : "For your practice", wood: null, art: art("boost") };
      }),
    ],
    objects: w.objects.size,
    topics: TOPIC_IDS.filter((id) => ownedIn(w, id) > 0).length,
  };
}

function shelfOf(id: TopicId, w: Won, t: Tally | null, head: number): ShelfView {
  const topic = topicById(id);
  const deeds = Math.floor(t?.deeds[id] ?? 0);
  const have = ownedIn(w, id);
  const rankNo = t ? rankNoOf(id, deeds, w.objects) : 0;
  const full = have === SHELF_SIZE;
  return {
    id,
    name: topic.name,
    rank: rankNo > 0 ? topic.ranks[rankNo - 1] : null,
    rankNo,
    ranks: topic.ranks,
    nextRank: t && rankNo < RANK_AT.length ? { name: topic.ranks[rankNo], at: RANK_AT[rankNo] } : null,
    deeds,
    have,
    full,
    head,
    kin: kinOfTopic(id).map((k) => ({ name: topicName(k.id), pct: Math.round(k.kin * 100) })),
    crest: full ? crestArt(id) : null,
    sheets: { 1: art(`shelf-${id}`), 2: art(`shelf-${id}-s`), 3: art(`shelf-${id}-g`) },
    pieces: objectsOf(id).map((o): PieceView => {
      const got = w.objects.get(o.id);
      return { id: o.id, name: o.name, have: got !== undefined, finish: got?.finish ?? null, how: o.how, at: o.step === null ? null : DOING_AT[o.step], fact: got ? o.fact : null, art: objectArt(o.id, got?.finish ?? 1), day: got?.day ?? null };
    }),
  };
}

function markView(id: MarkId, n: number | null, w: Won): MarkView | null {
  const steps = MARKS[id];
  // A step won stays won, whatever was undone since.
  const at = Math.max(steps.filter((s) => (n ?? 0) >= s).length, ...steps.map((s, i) => (w.got.has(`mark-${id}-${s}`) ? i + 1 : 0)));
  const count = Math.floor(n ?? (at > 0 ? steps[at - 1] : 0));
  if (count < 1 && at === 0) return null;
  const metal = at === 0 ? null : metalAt(at - 1);
  return { id, name: MARK_WORDS[id][count === 1 ? 0 : 1], count, step: at > 0 ? steps[at - 1] : null, next: steps[at] ?? null, metal, art: art(`mark-${id}-${metal ?? "bronze"}`) };
}

/** What the page says of the shelf picked for the next object. Null: the counts could not be read, or nothing can come from any shelf yet. */
function wishView(w: Won, t: Tally, today: DayKey): CollectionView["wish"] {
  const from = wishTopics(w, t);
  const named = (id: TopicId) => ({ id, name: topicName(id) });
  const last = w.wishes.at(-1);
  const week = w.wishes.find((x) => x.monday === weekStartKeyOf(today));
  return {
    topic: last && last.came === null && from.includes(last.topic) ? named(last.topic) : null,
    tomorrow: last?.day === today,
    came: week?.came ? named(week.came) : null,
    topics: from.map(named),
  };
}

/** `t` and `f` null: the counts could not be read, and what is won is shown without them. `total`: DaysView.total. */
export function collectionView(p: { today: DayKey; w: Won; t: Tally | null; f: CollectFacts | null; total: number; boosts: readonly CollectRow[]; heads?: Partial<Record<TopicId, number>>; /** Scout is owned. */ scout?: boolean }): CollectionView {
  const { today, w, t, f } = p;
  const met = new Set(metTopics(w, t));
  const wearing = lookOf(w) ?? "plain";
  const owned = new Set(w.looks.map((l) => l.id));
  const look = (id: string, name: string, how: string, at: string): WoodView => ({ id, name, how, have: id === "plain" || owned.has(id), on: wearing === id, art: at });
  const newest = [...w.finds].reverse();
  const shows = (k: FindKind): FindShow[] => newest.flatMap((x) => (x.find.k === k ? (showOf(x.find, w, f, t, today) ?? []) : []));
  const months = w.claims.filter((c) => c.id.startsWith("month-"));
  return {
    partial: t === null,
    shelves: TOPIC_IDS.filter((id) => met.has(id)).map((id) => shelfOf(id, w, t, p.heads?.[id] ?? 0)).sort((a, b) => b.deeds - a.deeds || b.have - a.have),
    others: TOPICS.filter((x) => !met.has(x.id)).map((x) => ({ id: x.id, name: x.name })),
    looks: [
      look("plain", "Walnut", "Yours from the start", "/chest/v1/plain-s.webp"),
      ...COSMETICS.filter((c) => c.kind === "TRIM").map((c) => look(c.id, c.name, "In a rare chest", `/chest/v1/${c.id}-s.webp`)),
      ...WOODS.map((x) => look(x.id, x.name, x.how, art(`${x.id}-s`))),
    ],
    marks: MARK_IDS.flatMap((id) => markView(id, t?.totals[id] ?? null, w) ?? []),
    months: MONTHS.map((name, i): MonthView => {
      const two = String(i + 1).padStart(2, "0");
      return { month: i + 1, name, times: months.filter((c) => c.id.endsWith(`-${two}`)).length, art: art(`month-${two}`) };
    }),
    lines: shows("line"),
    backs: shows("back"),
    treats: newest.flatMap((x): TreatView[] => (x.find.k === "treat" ? [{ day: x.day, title: TREAT_TITLE.get(x.find.id) ?? x.find.title ?? "A treat", taken: w.took.has(x.day) }] : [])),
    own: w.own,
    choices: w.open.flatMap((o) => choiceShow(o.day, o.two, null, w, f, t, today) ?? []),
    wish: p.scout && t ? wishView(w, t, today) : null,
    boost: boostView(w, p.boosts, t),
  };
}
