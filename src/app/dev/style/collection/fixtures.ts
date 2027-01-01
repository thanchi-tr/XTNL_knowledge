/**
 * A made-up collection for /dev/style/collection, typed by lib/collection-types.ts: three months in, the first days, one
 * full shelf, the counts not read, and nothing yet. Pure, and it reads nothing: the page's own maker is lib/collection.ts,
 * which no client file may import, so five shelves are written out here.
 */
import type { CollectionView, Finish, MarkId, ShelfView, TopicId, TopicRowView, WoodId, WoodView } from "@/lib/collection-types";
import { addDays, type DayKey } from "@/lib/life-day";
import { CHOICES, FINDS } from "../reward/fixtures";

export const COLLECTION_FIXTURE_STATES = ["months-in", "first-days", "full-shelf", "to-pick", "pick-shelf", "shelf-picked", "shelf-came", "partial", "empty", "loading", "no-answer", "topic-row", "topic-row-no-answer"] as const;
export type CollectionFixtureState = (typeof COLLECTION_FIXTURE_STATES)[number];
export const isCollectionFixtureState = (v: unknown): v is CollectionFixtureState => (COLLECTION_FIXTURE_STATES as readonly unknown[]).includes(v);

const V2 = "/chest/v2";
const END: Record<Finish, string> = { 1: "", 2: "-s", 3: "-g" };
const DOING_AT = [10, 40, 120];
const RANK_AT = [1, 10, 25, 40, 120, 300];

const TOPICS: readonly (readonly [TopicId, string])[] = [
  ["money", "Money and markets"], ["business", "Business and sales"], ["tech", "Computing and AI"], ["maths", "Maths and logic"],
  ["science", "Science"], ["space", "Space and the Earth"], ["making", "Building and repair"], ["medicine", "Body and medicine"],
  ["mind", "Mind and people"], ["language", "Languages"], ["writing", "Reading and writing"], ["history", "History and law"],
  ["art", "Drawing and design"], ["music", "Music"], ["film", "Photo and film"], ["cooking", "Cooking and food"],
  ["strength", "Strength"], ["running", "Running and walking"], ["sport", "Sport"], ["nature", "Garden and nature"],
  ["home", "Home"], ["places", "Places and travel"], ["calm", "Calm"], ["path", "Your own path"],
];
const SHELVES: Partial<Record<TopicId, { name: string; ranks: readonly string[]; pieces: readonly (readonly [string, string, string])[] }>> = {
  music: {
    name: "Music",
    ranks: ["Listener", "Player", "Band Member", "Soloist", "Composer", "Conductor"],
    pieces: [
      ["tuning-fork", "Tuning fork", "The tuning fork was invented in 1711 by John Shore, an English trumpeter."],
      ["metronome", "Metronome", "Beethoven was one of the first major composers to put metronome speeds in his scores."],
      ["snare-drum", "Snare drum", "The buzz of a snare drum comes from wires stretched across its lower skin."],
      ["microphone", "Studio microphone", "A dynamic microphone works like a loudspeaker in reverse, turning movement into a signal."],
      ["trumpet", "Trumpet", "Each valve on a trumpet opens extra tubing, and the longer tube gives a lower note."],
      ["violin", "Violin", "The small wooden post hidden inside a violin is called its soul in French and Italian."],
      ["grand-piano", "Grand piano", "A grand piano has 88 keys but around 230 strings, because most notes use two or three."],
      ["harp", "Concert harp", "A concert harp has 47 strings and seven pedals, one pedal for each note name."],
    ],
  },
  running: {
    name: "Running and walking",
    ranks: ["First Mile", "Steady Walker", "Runner", "Distance Runner", "Hill Runner", "Marathoner"],
    pieces: [
      ["boot", "Walking boot", "In walking the body swings over each straight leg like an upside-down pendulum, which saves energy."],
      ["stopwatch", "Stopwatch", "Hand timing gives faster times than electronic timing, because people react late to the start."],
      ["backpack", "Trail pack", "A hip belt moves much of a pack's weight off the shoulders and onto the hips and legs."],
      ["bottle", "Running bottle", "Hard running on a hot day can cost the body more than a litre of sweat in an hour."],
      ["cap", "Running cap", "On a hot run most of the body's cooling comes from sweat drying on the skin."],
      ["shoe", "Running shoe", "Each running stride has a moment with both feet in the air; in walking one foot is always down."],
      ["track", "Running track", "Lanes on a track start in a stagger because each lane further out is a longer way round."],
      ["medal", "Finisher's medal", "The marathon distance of 42.195 kilometres was first run at the London Olympics of 1908."],
    ],
  },
  home: {
    name: "Home",
    ranks: ["Settler", "Tidy Hand", "Housekeeper", "Homemaker", "Fixer", "Head of the House"],
    pieces: [
      ["flat-iron", "Flat iron", "Old flat irons were called sad irons, because sad once meant heavy or solid."],
      ["clothes-peg", "Clothes peg", "The clothes peg with a spring was patented in 1853 by David Smith of Vermont."],
      ["claw-bath", "Claw-foot bath", "The white coat of an old iron bath is glass, melted onto the metal to keep out rust."],
      ["tap", "Water tap", "A tap that drips once a second wastes thousands of litres of water in a year."],
      ["broom", "Corn broom", "The Shakers are credited with the flat broom, which sweeps a wider path than a round one."],
      ["rocking-chair", "Rocking chair", "Many early rocking chairs were ordinary chairs with curved runners added to the legs."],
      ["tall-clock", "Longcase clock", "In 1656 the pendulum cut a clock's error from about 15 minutes a day to about 15 seconds."],
      ["wood-stove", "Wood stove", "An open fire sends most of its heat up the chimney; a closed stove keeps far more in the room."],
    ],
  },
  money: {
    name: "Money and markets",
    ranks: ["Saver", "Budgeter", "Planner", "Investor", "Analyst", "Portfolio Manager"],
    pieces: [
      ["piggy-bank", "Piggy bank", "Money that grows 7 percent a year doubles in about 10 years."],
      ["coin-purse", "Coin purse", "Before clothes had sewn-in pockets, people in Europe carried coins in purses hung from the belt."],
      ["gold-bars", "Gold bars", "Gold is so dense that a central bank bar, about the size of a brick, weighs around 12.4 kilograms."],
      ["safe", "Safe", "Fireproof safes have a filling that gives off steam when hot, which keeps the papers inside cool."],
      ["coin-stack", "Coin stack", "Grooves were cut into the edges of coins so people could see if any silver had been clipped off."],
      ["coin-balance", "Coin balance", "The pound of money began as a weight: 240 silver pennies were made from one pound of silver."],
      ["bull", "Market bull", "A long rise in prices is called a bull market, a name traders have used since the early 1700s."],
      ["bear", "Market bear", "A bear market is usually counted from a fall of 20 percent or more below the last high."],
    ],
  },
  path: {
    name: "Your own path",
    ranks: ["Starter", "Walker", "Scout", "Guide", "Pathfinder", "Trailblazer"],
    pieces: [
      ["lantern", "Storm lantern", "The glass round a lantern's flame keeps wind out and draws air up, so it burns brighter."],
      ["campfire", "Campfire", "Hot air rises from a fire and draws fresh air in at the base, which keeps the flames fed."],
      ["map", "Folded map", "Every flat map bends the truth: a round Earth cannot be laid flat without stretching."],
      ["signpost", "Signpost", "The word mile comes from the Latin for a thousand paces, each pace being two steps."],
      ["rucksack", "Rucksack", "A hip belt moves most of a pack's weight from the shoulders to the hips and legs."],
      ["compass", "Compass", "A compass needle points along the Earth's magnetic field, not at the exact North Pole."],
      ["key", "Old key", "The falling pins inside a door lock are an idea thousands of years old, first made in wood."],
      ["ships-wheel", "Ship's wheel", "Before ships had wheels, large ones were steered with a long lever called a whipstaff."],
    ],
  },
};

const FIRST: DayKey = "2026-10-05";
/** `has`: a figure a piece, 0 not there, 1 wood, 2 stone, 3 gold. */
function shelf(id: TopicId, deeds: number, has: string): ShelfView {
  const t = SHELVES[id]!;
  const rankNo = RANK_AT.filter((n) => deeds >= n).length;
  const pieces = t.pieces.map(([pid, name, fact], i) => {
    const f = Number(has[i]);
    const finish = f === 0 ? null : (f as Finish);
    const doing = i >= 5;
    return { id: `${id}-${pid}`, name, have: finish !== null, finish, how: doing ? ("doing" as const) : ("chest" as const), at: doing ? DOING_AT[i - 5] : null, fact, art: `${V2}/${id}-${pid}${END[finish ?? 1]}.webp`, day: finish === null ? null : addDays(FIRST, i * 9) };
  });
  const have = pieces.filter((p) => p.have).length;
  return {
    id,
    name: t.name,
    rank: rankNo ? t.ranks[rankNo - 1] : null,
    rankNo,
    ranks: t.ranks,
    nextRank: rankNo < 6 ? { name: t.ranks[rankNo], at: RANK_AT[rankNo] } : null,
    deeds,
    have,
    full: have === 8,
    crest: have === 8 ? `${V2}/crest-${id}.webp` : null,
    sheets: { 1: `${V2}/shelf-${id}.webp`, 2: `${V2}/shelf-${id}-s.webp`, 3: `${V2}/shelf-${id}-g.webp` },
    pieces,
    head: deeds >= 300 ? 0.065 : deeds >= 120 ? 0.04 : 0,
    kin: id === "running" ? [{ name: "Sport and games", pct: 45 }, { name: "Strength", pct: 30 }] : [],
  };
}
const othersOf = (met: readonly ShelfView[]) => TOPICS.filter(([id]) => !met.some((s) => s.id === id)).map(([id, name]) => ({ id, name }));

const WOODS: readonly (readonly [WoodId, string, string])[] = [
  ["wood-olive", "Olive wood", "Day 3"],
  ["wood-birch", "Karelian birch", "Day 7"],
  ["wood-bog", "Bog oak", "Day 14"],
  ["wood-huon", "Huon pine", "The first full shelf"],
  ["wood-ziricote", "Ziricote", "Day 25"],
  ["wood-koa", "Koa", "10 different places"],
  ["wood-purple", "Purpleheart", "Five topics met"],
  ["wood-zebra", "Zebrawood", "40 things done in one topic"],
  ["wood-ebony", "Macassar ebony", "Day 40"],
  ["wood-padauk", "Padauk", "50 times moved"],
  ["wood-amboyna", "Amboyna burl", "Day 60"],
  ["wood-hare", "Silver harewood", "200 cards written or answered"],
  ["wood-snakewood", "Snakewood", "Day 90"],
  ["wood-rosewood", "Fragrant rosewood", "Day 130"],
  ["wood-redsandal", "Red sandalwood", "Day 180"],
  ["wood-greensandal", "Green sandalwood", "Pass a step of a goal, with its practice done"],
  ["wood-mysore", "Mysore sandalwood", "Four gold weeks"],
  ["wood-agar", "Agarwood", "Finish a goal, with its practice done"],
];
const TRIMS = ["Oak", "Iron", "Jade", "Ivory", "Coral", "Star"];
function looksOf(have: readonly string[], on: string): WoodView[] {
  const look = (id: string, name: string, how: string, at: string): WoodView => ({ id, name, how, have: id === "plain" || have.includes(id), on: id === on, art: `${at}/${id}-s.webp` });
  return [look("plain", "Walnut", "Yours from the start", "/chest/v1"), ...WOODS.map(([id, name, how]) => look(id, name, how, V2)), ...TRIMS.map((t) => look(`trim-${t.toLowerCase()}`, t, "In a rare chest", "/chest/v1"))];
}

const MARKS: readonly (readonly [MarkId, string, readonly number[]])[] = [
  ["practice", "hours practised", [1, 5, 20, 50, 100, 250]],
  ["steps", "steps passed", [1, 3, 6, 12, 25, 50]],
  ["moves", "workouts", [1, 12, 30, 75, 150, 300]],
  ["cards", "cards", [10, 50, 200, 500, 1500, 5000]],
  ["places", "places", [1, 5, 15, 30, 60, 100]],
  ["quotes", "quotes kept", [1, 5, 15, 30, 50, 100]],
];
const METALS = ["bronze", "silver", "gold"] as const;
const marksOf = (counts: Partial<Record<MarkId, number>>): CollectionView["marks"] =>
  MARKS.map(([id, name, steps]) => {
    const count = counts[id] ?? 0;
    const at = steps.filter((n) => count >= n).length;
    const metal = at === 0 ? null : METALS[Math.floor((at - 1) / 2)];
    return { id, name, count, step: at === 0 ? null : steps[at - 1], next: steps[at] ?? null, metal, art: `${V2}/mark-${id}-${metal ?? "bronze"}.webp` };
  });
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthsOf = (times: Readonly<Record<number, number>>): CollectionView["months"] => MONTH_NAMES.map((name, i) => ({ month: i + 1, name, times: times[i + 1] ?? 0, art: `${V2}/month-${String(i + 1).padStart(2, "0")}.webp` }));

const LINES: CollectionView["lines"] = [
  FINDS.quote,
  { ...FINDS.quote, id: "l2", key: "l2", text: "Begin anywhere.", author: "John Cage", kept: true },
  { ...FINDS.quote, id: "l3", key: "l3", text: "Well begun is half done.", author: "A Greek proverb" },
  { ...FINDS.quote, id: "l4", key: "l4", text: "Little by little, one travels far.", author: "A Spanish proverb" },
  { ...FINDS.quote, id: "l5", key: "l5", text: "The best time to plant a tree was twenty years ago. The second best time is now.", author: "A proverb" },
];
const TREATS: CollectionView["treats"] = [
  { day: "2026-12-28", title: "Ten minutes in the sun", taken: false },
  { day: "2026-12-11", title: "A song played loud", taken: true },
];

const MET = [shelf("music", 58, "21121110"), shelf("running", 31, "11010100"), shelf("home", 24, "13001100"), shelf("money", 6, "01000000"), shelf("path", 3, "10100000")];
const FULL = [shelf("home", 131, "33212211"), ...MET.filter((s) => s.id !== "home")];

const base: CollectionView = {
  partial: false,
  shelves: MET,
  others: othersOf(MET),
  looks: looksOf(["wood-olive", "wood-birch", "wood-bog", "wood-ziricote", "wood-koa", "wood-purple", "wood-zebra", "wood-ebony", "trim-jade", "wood-greensandal"], "wood-greensandal"),
  marks: marksOf({ practice: 21, steps: 2, moves: 33, cards: 128, places: 11, quotes: 3 }),
  months: monthsOf({ 1: 2, 10: 1, 11: 1, 12: 1 }),
  lines: LINES,
  backs: [FINDS.photo, FINDS.step],
  treats: TREATS,
  own: [{ id: "own-1", title: "An hour with a novel by the window" }],
  choices: [],
  boost: { on: "practice", xp: 15 },
  wish: null,
};
/** With Scout: the shelf of the next object. */
const WISH = { topic: null, tomorrow: false, came: null, topics: MET.map((s) => ({ id: s.id, name: s.name })) };
const FEW = [shelf("home", 2, "01000000"), shelf("path", 1, "00000000")];
const none = { looks: looksOf([], "plain"), marks: marksOf({}), months: monthsOf({}), lines: [], backs: [], treats: [], own: [], boost: null, wish: null };

export const COLLECTION_VIEWS: Readonly<Record<Exclude<CollectionFixtureState, "loading" | "topic-row" | "topic-row-no-answer">, CollectionView>> = {
  "months-in": base,
  "first-days": { ...base, ...none, shelves: FEW, others: othersOf(FEW), marks: marksOf({ practice: 1, cards: 4 }) },
  "full-shelf": { ...base, shelves: FULL, looks: looksOf([...WOODS.map(([id]) => id)], "wood-agar") },
  "to-pick": { ...base, choices: [CHOICES.two] },
  "pick-shelf": { ...base, wish: WISH },
  "shelf-picked": { ...base, wish: { ...WISH, topic: WISH.topics[0], tomorrow: true } },
  "shelf-came": { ...base, wish: { ...WISH, came: WISH.topics[0] } },
  partial: { ...base, partial: true, boost: null },
  empty: { ...base, ...none, shelves: [], others: othersOf([]) },
  "no-answer": base,
};

export const TOPIC_ROW: TopicRowView = { of: "goal", id: "g1", topic: "music", name: "Music", chosen: false, all: TOPICS.map(([id, name]) => ({ id, name })) };
