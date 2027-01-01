/**
 * What the reward screens say, as pure rules (scripts/now-check.ts runs them): the bar, the days, the chest.
 *
 *   barWords(view)          the level bar's value: "62% to level 6, 21 XP to go"; toGoWords(view) its visible line on You
 *   dayWords(days, plain)   "Day 12" and the week beside it: "Bronze week. One more day makes silver."
 *   paidXp(xp)              "+18 XP": the one way an amount paid is written, on Now and Today; paidFigure(xp) its number
 *   chestDayWords(day, t)   whose chest one opened by the app is: "Yesterday's chest", "Wednesday's chest"
 *   weekWords(days)         the seven dots for a screen reader; a missed day is never named
 *   chestLines(receipt)     what an opened chest held, a line each (chestHero: the one that rises out of it); giftWords() what the first one holds, said before
 *   chestOddsWords(chest, finds)   the odds, a line each: the amount's, then what there is to keep
 *   chestFind(receipt, show)   where a find is shown: `now`, it is what rises out of the chest; `then`, after a rare thing, on a step of its own; `pick`, one of two is still to be picked
 *   giftTitle(level)        "A gift for level 5"
 *   findLines(show)         a find's words, a line each, as they are read out; thenTitle(receipt, find) the heading of its own step
 *
 * Nothing here counts days in a row, and a missed day has no word of its own.
 */
import type { ChestView } from "@/lib/momentum-server";
import type { ChestShow, Find, FindKind, FindOdds, FindShow } from "@/lib/collection-types";
import { FIRST_CHEST, MOMENTUM, WARM_MINUTES, cosmeticById, type ChestReceipt } from "@/lib/momentum";
import type { DaysView, LevelView, Medal } from "@/lib/reward-types";
import { xpToGo } from "@/lib/level";
import { addDays, daysBetween, weekStartKeyOf, type DayKey } from "@/lib/life-day";

/** What an amount paid reads as: whole, half up; under one to a tenth, and never nothing. The receipt alone keeps the exact figure. */
export const paidFigure = (xp: number): number => (xp > 0 ? (xp < 1 ? Math.max(0.1, Math.round(xp * 10) / 10) : Math.round(xp)) : 0);
/** "+18 XP", "+0.3 XP"; nothing when nothing was paid. */
export function paidXp(xp: number): string {
  return xp > 0 ? `+${figure(paidFigure(xp))} XP` : "";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const figure = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-GB");

// ── The bar ───────────────────────────────────────────────────────────────

export const barPercent = (v: Pick<LevelView, "progress">): number => Math.min(99, Math.floor(v.progress * 100));
export const barWords = (v: LevelView): string => `${barPercent(v)}% to level ${v.level + 1}, ${figure(xpToGo(v))} XP to go`;
export const toGoWords = (v: LevelView): string => `${figure(xpToGo(v))} XP to level ${v.level + 1}`;

// ── The days ──────────────────────────────────────────────────────────────

const MEDALS: readonly Medal[] = ["bronze", "silver", "gold"];
export const medalRank = (m: Medal | null): number => (m === null ? -1 : MEDALS.indexOf(m));
export const medalName = (m: Medal): string => `${cap(m)} week`;
const COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"];

/** Null before the first deed. `plain`: only the day's number, on a day that asks for no more than that. */
export function dayWords(d: DaysView, plain = false): { day: string; week: string | null } | null {
  if (d.total === 0) return null;
  const day = `Day ${figure(d.total)}`;
  if (plain || !d.need) return { day, week: null };
  const next = MEDALS[medalRank(d.medal) + 1] ?? null;
  const more = next === null ? 0 : d.need[next] - d.count;
  // Only what this week still has room for.
  const room = d.dots.filter((x) => x.state === "open" || x.state === "ahead").length;
  const ahead = next !== null && more > 0 && more <= room && (d.medal !== null || more === 1) ? `${COUNT[more]} more ${more === 1 ? "day makes" : "days make"} ${next}.` : null;
  return { day, week: [d.medal && `${medalName(d.medal)}.`, ahead].filter(Boolean).join(" ") || null };
}

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
const list = (xs: readonly string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function weekWords(d: DaysView): string {
  const at = (state: string) => list(d.dots.flatMap((x, i) => (x.state === state ? [DAY_NAMES[i]] : [])));
  const said = [at("done") && `${at("done")} done`, at("rest") && `${at("rest")} rest`, at("away") && `${at("away")} away`, at("open") && "today still open"].filter(Boolean);
  return `This week: ${said.join(", ") || "nothing yet"}`;
}

// ── A level's gift ─────────────────────────────────────────────────────────

export const PICK_FAILED = "Couldn't reach the server. It keeps until you try again.";
export const giftTitle = (level?: number): string => (level ? `A gift for level ${level}` : "A gift for your level");

// ── The chest ─────────────────────────────────────────────────────────────

/** `n` is the amount alone, for the one set large; `why` says what it stands in for; `id` is a look's own. */
export type ChestLine = { kind: "xp" | "mp"; text: string; n: number; why?: string } | { kind: "rest"; text: string } | { kind: "trim" | "flame"; text: string; id: string };

export const chestTier = (r: ChestReceipt): string => cap(r.tier.toLowerCase());

/** Whose chest it is, when the app opened it at that day's end: yesterday's, or an earlier day's by its name. */
export const chestDayWords = (day: DayKey, today: DayKey): string => `${day === addDays(today, -1) ? "Yesterday" : DAY_NAMES[daysBetween(weekStartKeyOf(day), day)]}'s chest`;

export function chestLines(r: ChestReceipt): ChestLine[] {
  const out: ChestLine[] = [];
  if (r.xp > 0) out.push({ kind: "xp", text: `+${figure(r.xp)} XP`, n: r.xp });
  const inPlace = r.item === "FREEZE" && !r.freeze ? "Rest days are full" : r.item === "COSMETIC" && !r.cosmetic ? "You have every look" : null;
  if (r.mp > 0) out.push({ kind: "mp", text: inPlace ? `${inPlace}, so ${figure(r.mp)} MP` : `+${figure(r.mp)} MP`, n: r.mp, ...(inPlace ? { why: inPlace } : {}) });
  else if (inPlace && r.xp > 0) out[0] = { kind: "xp", text: `${inPlace}, so ${figure(r.xp)} XP`, n: r.xp, why: inPlace };
  if (r.freeze) out.push({ kind: "rest", text: "One rest day" });
  const look = cosmeticById(r.cosmetic);
  if (look) out.push(look.kind === "FLAME" ? { kind: "flame", text: `${look.name} flame`, id: look.id } : { kind: "trim", text: `${look.name} chest`, id: look.id });
  return out;
}

const FIRST: readonly ChestLine["kind"][] = ["trim", "flame", "rest", "xp", "mp"];
/** The one that rises out of the chest, and what lies beside it: a thing to keep comes before an amount. */
export function chestHero(lines: readonly ChestLine[]): { hero: ChestLine | null; rest: ChestLine[] } {
  const hero = [...lines].sort((a, b) => FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind))[0] ?? null;
  return { hero, rest: lines.filter((l) => l !== hero) };
}

/** The first chest of all is the only one said beforehand: it is not a matter of luck. */
export const giftWords = (): string => `${cosmeticById(FIRST_CHEST.flame)?.name ?? "Ember"} flame, ${FIRST_CHEST.xp} XP and ${FIRST_CHEST.mp} MP inside`;

const pct = (n: number) => `${Math.round(n * 10) / 10}%`;
export function chestOddsWords({ odds, pityIn, gift, moved }: Pick<ChestView, "odds" | "pityIn" | "gift" | "moved">, finds: FindOdds | null = null): string[] {
  const C = MOMENTUM.CHEST;
  if (gift === "first") return [`This one is not luck: ${giftWords()}. The next ones are drawn.`, ...findOddsWords(finds)];
  return [
    ...(gift === "gold" ? ["This one is rare for sure: last week was gold."] : []),
    `${pct(odds.common)}: ${C.COMMON.xp} XP`,
    `${pct(odds.uncommon)}: ${C.UNCOMMON.mp} MP`,
    `${pct(odds.rare)}, rare: ${C.HOARD.xp} XP with ${C.HOARD.mp} MP (${pct(odds.hoard)}), a rest day (${pct(odds.freeze)}) or a new look (${pct(odds.cosmetic)})`,
    pityIn <= 1 ? "The next one drawn is rare for sure." : `A rare one within ${pityIn} chests, for sure.`,
    ...findOddsWords(finds, moved),
  ];
}

// ── What it holds to keep ─────────────────────────────────────────────────

/** Its type allows no other figure. */
const BOOST_XP: Extract<Find, { k: "boost" }>["xp"] = 15;
const FIND_WORDS: Record<FindKind, string> = { object: "an object", line: "a quote worth keeping", treat: "a small treat", back: "a look back", boost: `a boost, ${BOOST_XP} XP more on another day` };
/** The topics named in the odds; the rest are one figure. */
const TOPICS_NAMED = 3;

/** With Warm-up, in place of the line on rare ones: whether the ten minutes are in. */
const twoWords = (moved: boolean | undefined): string =>
  moved === undefined ? "In a rare one you pick one of two." : moved ? "You moved today, so it holds two and you pick one." : `In a rare one you pick one of two. Move ${WARM_MINUTES} minutes before you open it, and any one holds two.`;

function findOddsWords(finds: FindOdds | null, moved?: boolean): string[] {
  if (!finds || finds.kinds.length === 0) return [];
  if (finds.first) return ["And your first object, for sure."];
  const named = finds.topics.slice(0, TOPICS_NAMED);
  const others = finds.topics.slice(TOPICS_NAMED).reduce((n, t) => n + t.p, 0);
  const from = [...named.map((t) => `${t.name} ${pct(t.p)}`), ...(others > 0 ? [`others ${pct(others)}`] : [])].join(", ");
  return ["And something to keep:", ...finds.kinds.map((x) => `${pct(x.p)}: ${FIND_WORDS[x.k]}${x.k === "object" && from ? `. ${from}` : ""}`), twoWords(moved)];
}

/** A quote's own words. */
export const quoteOf = (show: Pick<FindShow, "text" | "title">): string => show.text ?? show.title;
/** Under its name: what it is made of and where it belongs. In stone or gold its name says so already. */
export const findUnder = (show: FindShow): string | null => [show.finish ? null : show.material, show.sub].filter(Boolean).join(" · ") || null;
/** A milestone or a place can have a long name: it is set smaller, never cut. */
export const isLongTitle = (title: string): boolean => title.length > 34;

export const findLines = (show: FindShow): string[] => (show.k === "line" ? ["A quote", quoteOf(show), show.author] : [show.title, findUnder(show), show.text]).filter((x): x is string => Boolean(x));

/**
 * A rare chest has its rare thing to show first, and the first chest its flame: the find comes after it. One of two is not
 * picked here (PickFind); picked before, it is shown as any other.
 */
export function chestFind(r: ChestReceipt, show: ChestShow | null | undefined): { now: FindShow | null; then: FindShow | null; pick: boolean } {
  const choice = show?.choice ?? null;
  const find = show?.find ?? (choice && choice.picked !== null ? choice.two[choice.picked] : null);
  const late = r.tier === "RARE";
  return { now: late ? null : find, then: late ? find : null, pick: find === null && choice !== null };
}
export const thenTitle = (r: Pick<ChestReceipt, "gift">, find: Pick<FindShow, "k">): string => (r.gift === "first" && find.k === "object" ? "And your first object" : "And something to keep");
