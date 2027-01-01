/**
 * The first 120 chests of three people, drawn by the app's own rules (chestDrop, tallyOf, wonOf, findState, drawFind, claimable):
 * what they hold, and whether it is about what the person does. collection-check.ts runs it with a few seeds and prints the
 * table with `--table 300`. No database, no clock: the days are made up from a seed.
 *
 * The habits are assumptions, written down in PEOPLE.
 */
import type { CollectFacts, Finish, Find, TopicId } from "../src/lib/collection-types";
import { claimable, findState, goldWeeksOf, tallyOf, wonOf, boostDue, TALLY_DAYS, type CollectRow } from "../src/lib/collection";
import type { DaysInput } from "../src/lib/days";
import { drawFind, drawOther } from "../src/lib/finds";
import { addDays, type DayKey } from "../src/lib/life-day";
import { FIRST_CHEST, SUMMIT_CHEST_U1, boostRowKey, chestDrop, cosmeticAt, cosmeticById, gotKey, pickKey, tookKey, type ChestReceipt } from "../src/lib/momentum";
import { QUOTES } from "../src/lib/quotes-library";
import { objectById } from "../src/lib/topics";

type Roll = () => number;
function rng(seed: number): Roll {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Did =
  | { task: string; category: string; min: number }
  | { practice: number }
  | { session: string; min: number }
  | { cards: number; domain: string }
  | { place: true }
  | { check: true };
interface Person {
  name: string;
  goal: { goal: string; field: string } | null;
  /** The chance of a chest on a day, and the days between two milestones passed. */
  chest: number;
  step: number;
  day: (r: Roll) => Did[];
}
const maybe = (r: Roll, p: number, d: () => Did): Did[] => (r() < p ? [d()] : []);
const chore = (r: Roll): Did => ({ task: ["Do the laundry", "Vacuum the living room", "Clean the kitchen", "Take out the bins"][Math.floor(r() * 4)], category: "CHORE", min: [30, 25, 40, 5][Math.floor(r() * 4)] });
export const PEOPLE: readonly Person[] = [
  {
    name: "Guitar and walking", goal: { goal: "Learn guitar", field: "Guitar" }, chest: 0.85, step: 18,
    day: (r) => [
      ...maybe(r, 0.75, () => ({ practice: 20 })), ...maybe(r, 0.7, () => ({ session: "WALK", min: 30 })), ...maybe(r, 0.55, () => ({ cards: 10, domain: "Chords" })), chore(r),
      ...maybe(r, 0.4, () => ({ task: "Water the plants", category: "CHORE", min: 10 })), ...maybe(r, 0.35, () => ({ task: "Call Anna", category: "SOCIAL", min: 15 })), ...maybe(r, 0.2, () => ({ task: "Cook a new recipe", category: "CHORE", min: 45 })),
      ...maybe(r, 0.6, () => ({ check: true })), ...maybe(r, 0.15, () => ({ place: true })),
    ],
  },
  {
    name: "Hedge fund study and gym", goal: { goal: "Understand how hedge funds work", field: "Investing" }, chest: 0.8, step: 21,
    day: (r) => [
      ...maybe(r, 0.75, () => ({ practice: 40 })), ...maybe(r, 0.55, () => ({ session: "LIFT", min: 50 })), ...maybe(r, 0.8, () => ({ cards: 15, domain: r() < 0.3 ? "Statistics" : "Valuation" })), ...maybe(r, 0.7, () => chore(r)),
      ...maybe(r, 0.4, () => ({ task: "Reply to Tom", category: "ADMIN", min: 10 })), ...maybe(r, 0.3, () => ({ task: "Finish the report", category: "WORK", min: 60 })), ...maybe(r, 0.15, () => ({ task: "Cook dinner", category: "CHORE", min: 40 })),
      ...maybe(r, 0.4, () => ({ check: true })), ...maybe(r, 0.05, () => ({ place: true })),
    ],
  },
  {
    name: "Empty account, chores only", goal: null, chest: 0.7, step: 0,
    day: (r) => [
      chore(r), ...maybe(r, 0.6, () => chore(r)), ...maybe(r, 0.45, () => ({ task: "Post the parcel", category: "ADMIN", min: 15 })), ...maybe(r, 0.3, () => ({ task: "Cook dinner", category: "CHORE", min: 40 })),
      ...maybe(r, 0.2, () => ({ task: "Weed the garden", category: "CHORE", min: 30 })), ...maybe(r, 0.12, () => ({ check: true })),
    ],
  },
];

/** As collect-server's SQL counts them. */
const taskDeeds = (min: number): number => Math.max(1, Math.min(4, Math.floor(min / 20)));
const tensOf = (min: number): number => Math.max(1, Math.floor(Math.min(min, 180) / 10));

export type Rel = "that day" | "14 days" | "earlier" | "never";
export interface SimChest {
  n: number;
  day: number;
  find: Find | null;
  topic: TopicId | null;
  finish: Finish | null;
  rel: Rel | null;
  /** It held something it never held before, the amount among them. */
  fresh: boolean;
}
export interface SimRun {
  chests: SimChest[];
  days: number;
  wood: number;
  stone: number;
  gold: number;
  topics: number;
  full: number;
  woods: number;
  marks: number;
  months: number;
  things: number;
  boostXp: number;
  longestStale: number;
}

const START: DayKey = "2027-01-02";
export function simulate(p: Person, seed: number, chests: number): SimRun {
  const r = rng(seed);
  const row = new Map<string, { n: number; deeds: number; minutes: number; days: Record<DayKey, number> }>();
  const put = (key: string, day: DayKey, deeds: number, minutes = 0, n = 1) => {
    const x = row.get(key) ?? { n: 0, deeds: 0, minutes: 0, days: {} };
    x.n += n;
    x.deeds += deeds;
    x.minutes += minutes;
    x.days[day] = (x.days[day] ?? 0) + deeds;
    row.set(key, x);
  };
  const marks: Record<string, { passedAt: string }> = {};
  const checks: DayKey[] = [];
  const quotes = new Map<string, { key: string; kept: boolean; hidden: boolean; seenDay: DayKey | null }>();
  const backs: CollectFacts["backs"][number][] = [];
  let places = 0;
  const receipts: { day: DayKey; receipt: ChestReceipt }[] = [];
  const collect: CollectRow[] = [];
  const boosts: CollectRow[] = [];
  const active = new Set<DayKey>();
  const paid: string[] = [];
  const owned = new Set<number>();
  const seen = new Set<string>();
  const out: SimChest[] = [];
  let since = 0;
  let bank = 0;
  let stale = 0;
  let longestStale = 0;
  let day = START;
  const facts = (): CollectFacts => {
    const of = (kind: string) => [...row].filter(([k]) => k.startsWith(`${kind}|`)).map(([k, x]) => ({ k: k.split("|").slice(1), x }));
    for (const x of row.values()) for (const d of Object.keys(x.days)) if (d <= addDays(day, -TALLY_DAYS)) delete x.days[d];
    return {
      tasks: of("task").map(({ k, x }) => ({ title: k[0], category: k[1], key: k[2] || null, n: x.n, deeds: x.deeds, minutes: x.minutes, days: x.days })),
      cards: of("cards").map(({ k, x }) => ({ domain: k[0], field: p.goal?.field ?? null, fieldId: "f1", gone: false, n: x.n, days: x.days })),
      sessions: of("session").map(({ k, x }) => ({ kind: k[0], n: x.n, deeds: x.deeds, days: x.days })),
      goals: p.goal ? [{ id: "g1", fieldId: "f1", goal: p.goal.goal, field: p.goal.field, family: null, theme: null, own: null, main: true, marks }] : [],
      places: { n: places, deeds: row.get("place|")?.deeds ?? 0, days: row.get("place|")?.days ?? null },
      backs: backs.filter((b) => b.day <= addDays(day, -14)),
      checks,
      quotes: [...quotes.values()],
    };
  };
  for (let i = 1; out.length < chests; i++, day = addDays(START, i - 1)) {
    const on = r() < 0.93;
    if (on) {
      active.add(day);
      for (const d of p.day(r)) {
        if ("task" in d) put(`task|${d.task}|${d.category}|`, day, taskDeeds(d.min), d.min);
        else if ("practice" in d) put(`task|Practise|STUDY|gl:g1:0-0:p`, day, tensOf(d.practice), d.practice);
        else if ("session" in d) put(`session|${d.session}`, day, tensOf(d.min), d.min);
        else if ("cards" in d) put(`cards|${d.domain}`, day, d.cards, 0, d.cards);
        else if ("place" in d) {
          const fresh = r() < 0.6;
          if (fresh) places += 1;
          put("place|", day, fresh ? 3 : 1);
          if (r() < 0.5) backs.push({ id: `p${i}`, name: "A place", day, photo: null });
        } else {
          checks.push(day);
          const q = QUOTES[Math.floor(r() * QUOTES.length)];
          quotes.set(q.key, { key: q.key, kept: (quotes.get(q.key)?.kept ?? false) || r() < 0.15, hidden: false, seenDay: day });
        }
      }
    }
    if (p.step && i % p.step === 0) {
      marks[`${Math.floor(i / p.step / 10)}.${(i / p.step) % 10}`] = { passedAt: `${day}T06:00:00.000Z` };
      paid.push(`cp:goal.g1.${i}`);
    }
    const f = facts();
    const t = tallyOf(f, day);
    let w = wonOf(receipts, collect);
    for (const b of boostDue(w, boosts, t, day)) boosts.push({ dedupeKey: boostRowKey(b.chestDay), day: b.day, qty: null, detail: "Boost" });
    for (const x of w.finds) if (x.find.k === "treat" && !w.took.has(x.day) && r() < 0.3) collect.push({ dedupeKey: tookKey(x.day), day, qty: null, detail: null });
    const input: DaysInput = { today: day, active, held: new Set(), away: new Set() };
    const claims = claimable({ today: day, launch: START, tally: t, days: input, total: active.size, goldWeeks: goldWeeksOf(input), paid, won: w });
    for (const c of claims) {
      seen.add(gotKey(c.id));
      collect.push({ dedupeKey: gotKey(c.id), day: c.day, qty: c.qty, detail: c.title });
    }
    if (!on || r() >= p.chest / 0.93) continue;

    w = wonOf(receipts, collect);
    const gift = receipts.length === 0;
    const u1 = gift ? SUMMIT_CHEST_U1 : r();
    const drop = chestDrop(u1, r(), { sinceRare: since, freezeBankFull: bank >= 2, owned });
    if (gift) Object.assign(drop, { xp: FIRST_CHEST.xp, mp: FIRST_CHEST.mp, freeze: false, item: "COSMETIC", cosmetic: cosmeticById(FIRST_CHEST.flame)!.index });
    else since = drop.tier === "RARE" ? 0 : since + 1;
    if (drop.freeze) bank += 1;
    if (bank > 0 && r() < 0.05) bank -= 1;
    if (drop.cosmetic !== null) owned.add(drop.cosmetic);
    const s = findState(day, w, boosts.map((b) => b.dedupeKey!), t, f);
    const a = drawFind(s, r(), r());
    const b = a && drop.tier === "RARE" && !gift ? drawOther(s, a, r()) : null;
    const which = r() < 0.5 ? 0 : 1;
    const receipt: ChestReceipt = { v: "chest-1", u1, u2: 0, tier: drop.tier, item: drop.item, xp: drop.xp, mp: drop.mp, freeze: drop.freeze, cosmetic: cosmeticAt(drop.cosmetic)?.id ?? null, pity: drop.pity, sinceRare: since, ...(a && b ? { choice: [a, b] } : a ? { find: a } : {}) };
    receipts.push({ day, receipt });
    if (a && b) collect.push({ dedupeKey: pickKey(day), day, qty: which, detail: null });
    const find = a && b ? [a, b][which] : a;

    const topic = find?.k === "object" ? objectById(find.id)!.topic : null;
    const has = (d: Partial<Record<TopicId, number>>) => topic !== null && (d[topic] ?? 0) > 0;
    const amount = `amount:${drop.cosmetic ?? drop.item ?? drop.tier}`;
    const id = find === null ? null : find.k === "object" ? `${find.id}:${find.f ?? 1}` : find.k === "line" ? find.key : find.k === "boost" ? "boost" : `${find.k}:${find.id}`;
    const fresh = !seen.has(amount) || (id !== null && !seen.has(id));
    seen.add(amount);
    if (id !== null) seen.add(id);
    stale = fresh ? 0 : stale + 1;
    longestStale = Math.max(longestStale, stale);
    out.push({ n: receipts.length, day: i, find, topic, finish: find?.k === "object" ? (find.f ?? 1) : null, rel: topic === null ? null : has(t.on(day)) ? "that day" : has(t.recent(day)) ? "14 days" : has(t.deeds) ? "earlier" : "never", fresh });
  }
  const w = wonOf(receipts, collect);
  const best = [...w.objects.values()];
  const topics = new Set([...w.objects.keys()].map((id) => objectById(id)!.topic));
  const starts = (k: string) => [...w.got].filter((id) => id.startsWith(k)).length;
  return {
    chests: out, days: out[out.length - 1].day, wood: best.length, stone: best.filter((o) => o.finish >= 2).length, gold: best.filter((o) => o.finish === 3).length,
    topics: topics.size, full: [...topics].filter((t) => [...w.objects.keys()].filter((id) => objectById(id)!.topic === t).length === 8).length,
    woods: starts("wood-"), marks: starts("mark-"), months: starts("month-"), things: seen.size, boostXp: boosts.length * 15, longestStale,
  };
}

export const BANDS: readonly (readonly [number, number])[] = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 90], [91, 120]];
export interface SimSum {
  name: string;
  days: number;
  bands: Record<Rel, number>[];
  /** Of the objects of the first `n` chests, the share of a topic really done (percent), and of one done in the 14 days to it. */
  done: (n: number) => number;
  lately: (n: number) => number;
  /** Of two objects one after the other, the share of the same topic. */
  twice: number;
  longestTwice: number;
  staleMedian: number;
  staleWorst: number;
  mean: (of: (r: SimRun) => number) => number;
  least: (of: (r: SimRun) => number) => number;
  kinds: Record<string, number>;
}
const RELS: readonly Rel[] = ["that day", "14 days", "earlier", "never"];
export function summary(p: Person, seeds: number, chests: number): SimSum {
  const runs = Array.from({ length: seeds }, (_, i) => simulate(p, 1000 + i, chests));
  const objects = runs.flatMap((x) => x.chests.filter((c) => c.topic !== null));
  const share = (list: readonly SimChest[], ok: (c: SimChest) => boolean) => (list.length === 0 ? 0 : (100 * list.filter(ok).length) / list.length);
  let pairs = 0;
  let same = 0;
  let longestTwice = 1;
  for (const x of runs) {
    let run = 1;
    const list = x.chests.filter((c) => c.topic !== null);
    for (let i = 1; i < list.length; i++) {
      pairs += 1;
      run = list[i].topic === list[i - 1].topic ? run + 1 : 1;
      if (run > 1) same += 1;
      longestTwice = Math.max(longestTwice, run);
    }
  }
  const stale = runs.map((x) => x.longestStale).sort((a, b) => a - b);
  const mean = (of: (r: SimRun) => number) => runs.reduce((n, x) => n + of(x), 0) / runs.length;
  const kinds: Record<string, number> = {};
  for (const x of runs) for (const c of x.chests) kinds[c.find?.k ?? "none"] = (kinds[c.find?.k ?? "none"] ?? 0) + 1 / runs.length;
  return {
    name: p.name,
    days: mean((x) => x.days),
    bands: BANDS.map(([a, b]) => Object.fromEntries(RELS.map((rel) => [rel, share(objects.filter((c) => c.n >= a && c.n <= b), (c) => c.rel === rel)])) as Record<Rel, number>),
    done: (n) => share(objects.filter((c) => c.n <= n), (c) => c.rel !== "never"),
    lately: (n) => share(objects.filter((c) => c.n <= n), (c) => c.rel === "that day" || c.rel === "14 days"),
    twice: (100 * same) / pairs,
    longestTwice,
    staleMedian: stale[Math.floor((stale.length - 1) / 2)],
    staleWorst: stale[stale.length - 1],
    mean,
    least: (of) => Math.min(...runs.map(of)),
    kinds,
  };
}
