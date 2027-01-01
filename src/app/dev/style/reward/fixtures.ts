/** Made-up levels, weeks and chests for /dev/style/reward and scripts/now-check.ts. Nothing here is read or written anywhere. */
import { FIRST_CHEST, PERKS, chestOdds, type ChestReceipt } from "@/lib/momentum";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import { emblemOffer } from "@/lib/free-emblems";
import type { ChestShow, ChoiceShow, FindOdds, FindShow } from "@/lib/collection-types";
import { addDays, type DayKey } from "@/lib/life-day";
import type { DaysView, DotState, EmblemOffer, Medal, PerkOffer } from "@/lib/reward-types";

export const REWARD_FIXTURE_STATES = [
  "bar",
  "week",
  "looks",
  "woods",
  "skies",
  "chest-first",
  "chest-ready",
  "chest-common",
  "chest-rare",
  "chest-full",
  "chest-yesterday",
  "chest-fails",
  "chest-find",
  "chest-wood",
  "chest-stone",
  "chest-gold",
  "chest-full-shelf",
  "chest-quote",
  "chest-photo",
  "chest-step",
  "chest-boost",
  "chest-treat",
  "chest-first-object",
  "chest-rare-pick",
  "pick-find",
  "pick-find-quote",
  "pick-find-fails",
  "pick-find-before",
  "pick-gift",
  "pick-gift-three",
  "pick-perk",
  "end",
  "end-full",
  "end-hard-day",
  "end-first-day",
  "end-goal-passed",
  "end-goal-reached",
  "end-goal-long",
  "chest-line",
  "start",
  "cards-done",
  "welcome",
] as const;
export type RewardFixtureState = (typeof REWARD_FIXTURE_STATES)[number];
export const isRewardFixtureState = (v: unknown): v is RewardFixtureState => (REWARD_FIXTURE_STATES as readonly unknown[]).includes(v);

const MONDAY: DayKey = "2026-12-28";
const LETTER: Record<string, DotState> = { d: "done", r: "rest", a: "away", o: "open", m: "missed", ".": "ahead" };
/** A week as seven letters: d done, r rest, a away, o open (today), m missed, "." ahead. */
export function daysOf(week: string, over: Partial<DaysView> = {}): DaysView {
  const states = [...week].map((c) => LETTER[c]);
  const count = states.filter((s) => s === "done" || s === "rest").length;
  const need = { bronze: 3, silver: 5, gold: 7 };
  const medal = (["gold", "silver", "bronze"] as Medal[]).find((m) => count >= need[m]) ?? null;
  return { total: 12, todayDone: !week.includes("o"), dots: states.map((state, i) => ({ day: addDays(MONDAY, i), state })), count, need, medal, missedBefore: [], canSetAside: [], awayToday: false, ...over };
}

export function receiptOf(over: Partial<ChestReceipt> = {}): ChestReceipt {
  return { v: "chest-1", u1: 0.3, u2: 0.6, tier: "COMMON", item: null, xp: 20, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 1, ...over };
}
export const RECEIPTS = {
  first: receiptOf({ tier: "RARE", item: "COSMETIC", xp: FIRST_CHEST.xp, mp: FIRST_CHEST.mp, cosmetic: FIRST_CHEST.flame, gift: "first" }),
  common: receiptOf(),
  uncommon: receiptOf({ tier: "UNCOMMON", xp: 0, mp: 8 }),
  rest: receiptOf({ tier: "RARE", item: "FREEZE", xp: 0, freeze: true }),
  full: receiptOf({ tier: "RARE", item: "FREEZE", xp: 0, mp: 8 }),
  look: receiptOf({ tier: "RARE", item: "COSMETIC", xp: 0, cosmetic: "trim-star" }),
} as const;

// ── What a chest holds to keep ──

const V2 = "/chest/v2";
const objectOf = (id: string, title: string, sub: string, text: string, over: Partial<FindShow> = {}): FindShow => ({ k: "object", id, title, sub, text, art: `${V2}/${id}.webp`, ...over });
/** A lake at dusk, drawn here: a fixture fetches no photo. */
const LAKE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#27406b"/><stop offset=".6" stop-color="#e98f5f"/><stop offset="1" stop-color="#f7cf8f"/></linearGradient></defs><rect width="480" height="480" fill="url(#a)"/><path d="M0 300 110 190l80 70 90-120 200 170v30H0z" fill="#1c2b45"/><rect y="320" width="480" height="160" fill="#35507a"/><path d="M150 360h190M90 400h320M180 440h140" stroke="#f3b27c" stroke-width="6" stroke-linecap="round" opacity=".7"/></svg>')}`;

export const FINDS = {
  fork: objectOf("music-tuning-fork", "Tuning fork", "Music, 3 of 8", "The tuning fork was invented in 1711 by John Shore, an English trumpeter.", { material: "Fragrant rosewood" }),
  boot: objectOf("running-boot", "Walking boot", "Running and walking, 2 of 8", "In walking the body swings over each straight leg like an upside-down pendulum, which saves energy.", { material: "Snakewood" }),
  stone: objectOf("music-metronome", "Metronome, now in blue agate", "Music, 5 of 8", "Beethoven was one of the first major composers to put metronome speeds in his scores.", { finish: 2, art: `${V2}/music-metronome-s.webp` }),
  gold: objectOf("home-tap", "Water tap, now in gold", "Home, 8 of 8", "A tap that drips once a second wastes thousands of litres of water in a year.", { finish: 3, art: `${V2}/home-tap-g.webp` }),
  full: objectOf("music-trumpet", "Trumpet", "Music is full", "Each valve on a trumpet opens extra tubing, and the longer tube gives a lower note.", { crest: `${V2}/crest-music.webp` }),
  quote: { k: "line", id: "seneca-1", key: "seneca-1", title: "A quote", sub: null, art: `${V2}/line.webp`, text: "It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.", author: "Seneca", kept: false },
  photo: { k: "back", id: "fx-lake", title: "Lake Parramatta", sub: "You liked it, 12 November", art: null, photo: LAKE, text: null, href: "/places" },
  step: { k: "back", id: "g1:0.2", title: "Play the whole of a slow song from memory, without a stop", sub: "You passed it on 3 December", art: `${V2}/back.webp`, text: null, href: "/library/goals" },
  boost: { k: "boost", id: "boost", title: "15 XP more", sub: null, art: `${V2}/boost.webp`, text: "From tomorrow, with your next practice." },
  treat: { k: "treat", id: "sun", title: "Ten minutes in the sun", sub: "A treat for today, or any day.", art: `${V2}/treat.webp`, text: null },
} satisfies Record<string, FindShow>;
export const showOne = (find: FindShow): ChestShow => ({ find, choice: null });
export const CHOICES = {
  two: { day: "2026-12-30", two: [FINDS.fork, FINDS.boot], picked: null },
  quote: { day: "2026-12-29", two: [FINDS.stone, FINDS.quote], picked: null },
} satisfies Record<string, ChoiceShow>;
export const FIND_ODDS: FindOdds = {
  kinds: [
    { k: "object", p: 60 },
    { k: "line", p: 14 },
    { k: "treat", p: 10 },
    { k: "back", p: 8 },
    { k: "boost", p: 8 },
  ],
  topics: [
    { id: "music", name: "Music", p: 48 },
    { id: "running", name: "Running and walking", p: 27 },
    { id: "home", name: "Home", p: 16 },
    { id: "mind", name: "Mind and people", p: 6 },
    { id: "cooking", name: "Cooking and food", p: 3 },
  ],
  first: false,
};

export function chestOf(over: Partial<ChestView> = {}): ChestView {
  return { state: "ready", done: 2, of: 3, need: 2, receipt: null, track: "CRAFT", sinceRare: 2, pityIn: 8, rareBonus: 0, odds: chestOdds(), yesterday: null, gift: null, ...over };
}

export const THREE: QuestView[] = [
  { slot: "PLAN", identity: "PLAN:REVIEWS", quest: { slot: "PLAN", kind: "REVIEWS", count: 10, title: "Review 10 cards" }, done: true, swapsLeft: 0 },
  { slot: "BODY", identity: "BODY:MOVE:20", quest: { slot: "BODY", kind: "MOVE", minutes: 20, title: "Move for 20 minutes" }, done: true, swapsLeft: 0 },
  { slot: "TASK", identity: "TASK:ANY", quest: { slot: "TASK", kind: "ANY", count: 2, title: "Finish any 2 tasks" }, done: false, swapsLeft: 0 },
];

export const EMBLEMS: EmblemOffer[] = emblemOffer({ ownedCodes: [] });
/** A level's gift as level-gift.ts offers it: two objects and a guard for the cards, or three objects. */
const giftOf = (show: FindShow): EmblemOffer => ({ code: show.id, name: show.title, says: show.text ?? "", replaces: null, show });
export const GIFTS: EmblemOffer[] = [giftOf(FINDS.fork), giftOf(FINDS.boot), EMBLEMS[0]];
export const GIFTS_THREE: EmblemOffer[] = [giftOf(FINDS.fork), giftOf(FINDS.boot), giftOf(FINDS.gold)];
export const PERK_OFFERS: PerkOffer[] = ["D_LUCK", "P_PRACTICE", "V_STRIDE"].flatMap((c) => {
  const p = PERKS.find((x) => x.code === c);
  return p ? [{ code: p.code, name: p.name, effect: p.effect, cost: p.cost }] : [];
});
