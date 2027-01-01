/**
 * The collection's contract: what a chest can hold beside its amount, what is won by doing, and what the screens draw of
 * it. Types only, so the pure rules (topics.ts, finds.ts, collection.ts), the server (collect-server.ts,
 * momentum-server.ts, actions/collection.ts) and the screens meet here and a client file can import it.
 *
 *   Ids        TopicId · ObjectId · Finish · WoodId · MarkId
 *   Stored     Find, in a CHEST receipt (momentum.ts ChestReceipt `find` and `choice`)
 *   Read       CollectFacts (what was done, counted in the database) · Tally · Claim · TopicTarget · TopicChoices
 *   Drawn      FindShow · ChoiceShow · ChestShow · FindOdds · CollectView · CollectionView · TopicRowView
 *   Actions    CollectResult and one type for what each action gives back
 *
 * The ledger keys are momentum.ts gotKey, pickKey, tookKey, treatKey, WEAR_KEY, topicKey, wishKey, giftKey and boostRowKey.
 *
 * Pictures, all in /chest/v2 (.webp). A piece in wood has no ending, stone is -s, gold is -g:
 *   <topic>-<piece>[-s|-g] 400 px · shelf-<topic>[-s|-g] 4 x 2 cells of 176 px in `pieces` order · crest-<topic> 176 px
 *   <wood id> 4 x 4 of 560 px, the lid opening · <wood id>-s its closed and open one at 200 px (here -s is small, not stone)
 *   mark-<mark id>-<bronze|silver|gold> · month-01 to month-12 · line · treat · boost · back, 320 px
 */
import type { DayKey } from "./life-day";

// ── Ids. Each is stored in a row or a receipt: add at the end, never rename or take one out ──

export type TopicId =
  | "money" | "business" | "tech" | "maths" | "science" | "space" | "making" | "medicine" | "mind" | "language" | "writing" | "history"
  | "art" | "music" | "film" | "cooking" | "strength" | "running" | "sport" | "nature" | "home" | "places" | "calm" | "path";
/**
 * "<topic>-<piece>". A topic id holds no hyphen, a piece id may ("money-piggy-bank"): the topic is what is before the FIRST
 * one. It never names the finish, so a piece is one thing however often it comes back.
 */
export type ObjectId = string;
/** 1 rare wood, 2 polished stone, 3 solid gold. A piece is found or won in wood; a chest can bring it again in the next one. */
export type Finish = 1 | 2 | 3;
/** The chest looks that are won once by doing and never lost, beside COSMETICS' six trims. */
export type WoodId =
  | "wood-olive" | "wood-birch" | "wood-bog" | "wood-ziricote" | "wood-ebony" | "wood-amboyna" | "wood-snakewood" | "wood-rosewood" | "wood-redsandal"
  | "wood-greensandal" | "wood-mysore" | "wood-agar"
  /** The first full shelf; 40 deeds in one topic; five topics met; 200 cards answered; 50 times moved; 10 different places. */
  | "wood-huon" | "wood-zebra" | "wood-purple" | "wood-hare" | "wood-padauk" | "wood-koa";
export type MarkId = "practice" | "steps" | "moves" | "cards" | "places" | "quotes";

// ── Stored in a receipt: ids and numbers, never a name, a text or a picture of the user's ──

export type Find =
  /**
   * `n`: how many of the topic's 8 pieces are there with this one, whatever their finish. `f`: absent in wood; 2 or 3 is a
   * piece already there coming again in stone or gold, so it leaves `n` as it was.
   */
  | { k: "object"; id: ObjectId; n: number; f?: 2 | 3 }
  /** A quotes-library key. */
  | { k: "line"; key: string }
  /** LocationCheckin.id, or "<goalId>:<stage.milestone>". */
  | { k: "back"; of: "place" | "step"; id: string }
  | { k: "boost"; xp: 15; on: "practice" | "move" }
  /** `title` only for a treat of the user's own: it can be taken off the list later, and the chest still says what it held. */
  | { k: "treat"; id: string; title?: string };
export type FindKind = Find["k"];

// ── The topic of a goal or a field, when the user says the words got it wrong ──

export interface TopicTarget {
  of: "goal" | "field";
  /** GoalPlan.id or Field.id. */
  id: string;
}
/** The COLLECT rows of topicKey, by id. They win over the words; a goal's own choice wins over its field's. */
export interface TopicChoices {
  goals: ReadonlyMap<string, TopicId>;
  fields: ReadonlyMap<string, TopicId>;
}

// ── What was done ──

/** Deeds of one topic by day. In CollectFacts, the last 35 days only. */
export type DayDeeds = Readonly<Record<DayKey, number>>;

/**
 * What collect-server reads, in one statement. Deeds are already counted there:
 *   a task              one for each 20 minutes of its size, 1 to 4
 *   practice, exercise  one for each ten minutes, 1 to 18 a time
 *   cards               `n` answers or new cards; five are a deed (tallyOf divides, so a field's cards are added up first)
 *   places              3 for a place not seen before, 1 for another visit
 */
export interface CollectFacts {
  /** One row a title, category and goal key. `key`: the captureKey of a goal's own task ("gl:<goalId>:…"), else null. */
  tasks: readonly { title: string; category: string; key: string | null; n: number; deeds: number; minutes: number; days: DayDeeds | null }[];
  /** `gone`: the card was deleted since. It stays in the count of cards and is of no topic. */
  cards: readonly { domain: string | null; field: string | null; fieldId: string | null; gone: boolean; n: number; days: DayDeeds | null }[];
  sessions: readonly { kind: string; /** The goal whose practice the sessions were; absent or null: none's. */ goal?: string | null; n: number; deeds: number; days: DayDeeds | null }[];
  /** `names`: the milestones' names by their mark key ("0.2"), for a look back on one. Absent: it says which goal instead. */
  goals: readonly { id: string; fieldId: string | null; goal: string; field: string | null; family: string | null; theme: string | null; own: string | null; main: boolean; /** A practice of it stands in Today; absent: not asked. */ ready?: boolean; /** Every milestone of every stage is passed; absent: not asked. */ finished?: boolean; /** One of the year's goals (year-goal.ts). */ year?: boolean; /** What its last, paid proof is called in the ledger; only a year's goal that is finished. */ last?: string | null; marks: unknown; names?: Readonly<Record<string, string>> }[];
  /** `n`: different places. */
  places: { n: number; deeds: number; days: DayDeeds | null };
  backs: readonly { id: string; name: string; day: DayKey; photo: string | null }[];
  /** The days with a check-up, and nothing of what it said. */
  checks: readonly DayKey[];
  quotes: readonly { key: string; kept: boolean; hidden: boolean; seenDay: DayKey | null }[];
}

export interface Tally {
  deeds: Partial<Record<TopicId, number>>;
  /** Of one of the last 35 days. */
  on(day: DayKey): Partial<Record<TopicId, number>>;
  /** Of the 14 days up to `day`. */
  recent(day: DayKey): Partial<Record<TopicId, number>>;
  /** The main goal's topic, and whether it can be practised now: a finished one can't. */
  main: TopicId | null;
  practisable: boolean;
  /** The days the main goal was practised, and the days with ten minutes moved or more: the last 35. */
  practised: ReadonlySet<DayKey>;
  moved: ReadonlySet<DayKey>;
  /** What the marks count. */
  totals: Readonly<Record<MarkId, number>>;
}

/** Something won by doing, to be written once under gotKey(id) and never taken back. */
export interface Claim {
  /** An object's or a wood's id, "mark-<id>-<step>" or "month-<YYYY-MM>". */
  id: string;
  kind: "wood" | "object" | "mark" | "month";
  day: DayKey;
  title: string;
  qty: number | null;
}

// ── What a screen draws. Made on the server from a Find: the client never sees topics.ts ──

export interface FindShow {
  k: FindKind;
  id: string;
  /** "Tuning fork", "Tuning fork, now in blue agate", "Ten minutes in the sun". */
  title: string;
  /** "Music, 3 of 8", "Music, 2 of 8 in blue agate", "Music is full". Null: nothing to say. */
  sub: string | null;
  /** Null for a line and for a look back with a photo. */
  art: string | null;
  /** The fact, the quote, what the boost does. */
  text: string | null;
  /** An object's. Absent: wood, or not an object. */
  finish?: Finish;
  /** What an object is made of: "Fragrant rosewood", "Blue agate", "Solid gold". */
  material?: string;
  /** The topic's crest, on the object that filled its shelf. */
  crest?: string | null;
  author?: string | null;
  /** "/places/photo/<id>". */
  photo?: string | null;
  href?: string | null;
  /** A line: its key, for markQuote(key, "keep"). */
  key?: string;
  kept?: boolean;
}
export interface ChoiceShow {
  day: DayKey;
  two: readonly [FindShow, FindShow];
  /** Null: not picked yet. */
  picked: 0 | 1 | null;
}
export interface ChestShow {
  find: FindShow | null;
  choice: ChoiceShow | null;
}

/** What the next chest can hold, by the function that draws it. */
export interface FindOdds {
  /** Percent, only what can come now; they add up to 100. */
  kinds: readonly { k: FindKind; p: number }[];
  /** Of an object, in any finish: where it can come from now, percent, largest first. */
  topics: readonly { id: TopicId; name: string; p: number }[];
  /** No find in any chest yet: an object, for sure. */
  first: boolean;
}

/** One thing won today without a chest, as the day's end shows it: its picture, its name and what it was won with. */
export interface FreshView {
  id: string;
  title: string;
  sub: string;
  /** A chest look is drawn as the chest itself. */
  wood: WoodId | null;
  art: string;
}

/** MomentumView.collect: what Now, the chest and You need. Null there: the counts could not be read. */
export interface CollectView {
  odds: FindOdds;
  /** Today's find (opened today), else null. "3 of 8" is counted on read, not from the stored `n`: a pick is made later. */
  lastFind: FindShow | null;
  /** The oldest choice not made. */
  choice: ChoiceShow | null;
  /** The newest untaken boost: "Your next practice brings 15 XP more". */
  boost: { on: "practice" | "move"; xp: number } | null;
  /**
   * Won today without a chest (a wood, an object, a coin) and a boost paid today. By the
   * life day of `occurredAt`, not `day`: a month coin is dated the month's last day. The rarest first.
   */
  fresh: readonly FreshView[];
  objects: number;
  topics: number;
}

// ── The page ──

export interface PieceView {
  id: ObjectId;
  name: string;
  have: boolean;
  /** The best one there; null while it is missing. */
  finish: Finish | null;
  how: "chest" | "doing";
  /** A doing piece: the deeds it takes. */
  at: number | null;
  fact: string | null;
  /** In its finish; in wood while it is missing (the screen draws it as a flat shape then). */
  art: string;
  /** The day it was first found or won. */
  day: DayKey | null;
}
export interface ShelfView {
  id: TopicId;
  name: string;
  rank: string | null;
  rankNo: number;
  ranks: readonly string[];
  nextRank: { name: string; at: number } | null;
  deeds: number;
  have: number;
  /** All 8 are there, in any finish. */
  full: boolean;
  /** Its crest's path once it is full, else null. */
  crest: string | null;
  /** The shelf's three pictures, by finish: a piece is the cell of its place in `pieces`, from the sheet of its own finish. */
  sheets: Readonly<Record<Finish, string>>;
  pieces: readonly PieceView[];
  /** The head start of a new goal of this topic (head-start.ts); 0: none yet. */
  head: number;
  /** The topics a head start goes to and comes from, the closest first (topic-kin.ts). */
  kin: readonly { name: string; pct: number }[];
}
export interface WoodView {
  /** "plain", a trim's COSMETICS id or a WoodId. */
  id: string;
  name: string;
  how: string;
  have: boolean;
  on: boolean;
  art: string;
}
export interface MarkView {
  id: MarkId;
  name: string;
  count: number;
  step: number | null;
  next: number | null;
  metal: "bronze" | "silver" | "gold" | null;
  art: string;
}
export interface MonthView {
  month: number;
  name: string;
  times: number;
  art: string;
}
export interface TreatView {
  /** The chest's day. */
  day: DayKey;
  title: string;
  taken: boolean;
}
export interface CollectionView {
  /** The counts could not be read: what is won is shown, no count and no rank. */
  partial: boolean;
  shelves: readonly ShelfView[];
  /** Topics not met: names only. */
  others: readonly { id: TopicId; name: string }[];
  /** Plain, the six trims, the eighteen woods. */
  looks: readonly WoodView[];
  marks: readonly MarkView[];
  /** Twelve, January first. */
  months: readonly MonthView[];
  lines: readonly FindShow[];
  backs: readonly FindShow[];
  /** Newest first. */
  treats: readonly TreatView[];
  own: readonly { id: string; title: string }[];
  choices: readonly ChoiceShow[];
  boost: CollectView["boost"];
  /** The shelf the next object comes from (the Scout perk). Null: the perk is not owned, or the counts could not be read. */
  wish: {
    /** Picked, and nothing of it has come yet. */
    topic: { id: TopicId; name: string } | null;
    /** It was picked today, so it counts from tomorrow's chest. */
    tomorrow: boolean;
    /** This week's pick has come: the next one is made on Monday. */
    came: { id: TopicId; name: string } | null;
    /** What can be picked, the most done first. With fewer than two there is nothing to pick. */
    topics: readonly { id: TopicId; name: string }[];
  } | null;
}

/** The quiet row "Topic: Music" on a goal's and a field's page, with the list behind it (a client file has no names of its own). */
export interface TopicRowView extends TopicTarget {
  topic: TopicId;
  name: string;
  /** The user's own choice; false: by its words. */
  chosen: boolean;
  /** All 24, in the order they are listed. */
  all: readonly { id: TopicId; name: string }[];
}

// ── What the actions give back (actions/collection.ts). None throws for a refusal ──

export type CollectResult<T> = { ok: true; value: T } | { ok: false; error: string };
/** `duplicate`: it was picked before, here or on another device, and this is that one. */
export interface PickFindValue {
  find: FindShow;
  duplicate: boolean;
}
export interface WearChestValue {
  /** Null: plain. */
  look: string | null;
}
/** addTreat and removeTreat. */
export interface TreatValue {
  id: string;
}
export interface SetWishValue {
  topic: TopicId;
  name: string;
}
export interface TookTreatValue {
  on: boolean;
}
/** setTopic: what is stored now, for the row to show without another read. */
export interface SetTopicValue extends TopicTarget {
  topic: TopicId;
  name: string;
}
