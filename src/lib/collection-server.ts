/**
 * The collection's page and its saves (collection.ts has the rules; the finds and what is won by doing are written by
 * momentum-server.ts). Server only.
 *
 *   loadCollection(userId, now)              the whole page, in one wave. Throws when the ledger can't be read: the page says so
 *                                            and never shows an empty collection
 *   loadTopicRow(userId, target)             the row "Topic: Music" of a goal's or a field's page; null when it can't be read
 *   pickFindCore · wearChestCore             which of a rare chest's two; the chest look in use
 *   addTreatCore · removeTreatCore · tookTreatCore   the user's own treats, and a treat taken
 *   setTopicCore                             the topic of a goal or a field, when its words got it wrong
 *   setWishCore                              the shelf the next object comes from, once a week (the Scout perk)
 *
 * Every save is one COLLECT row by its key: no XP, no MP, no day. A pick is written once and for good; the others are the
 * user's settings, so they are written over or deleted, as a week's note is (actions/rituals.ts). Each core answers
 * `{ok: false}` for a refusal and throws only when the database does.
 */
import { Prisma } from "@prisma/client";
import { headsByTopic } from "./head-start";
import { activityData, invalidateActivity, isDuplicateActivity } from "./activity";
import { NO_TALLY, chestShow, collectionView, lookOf, wishAt, wishTopics, wonOf } from "./collection";
import type { CollectFacts, CollectResult, CollectionView, PickFindValue, SetTopicValue, SetWishValue, TookTreatValue, TopicId, TopicRowView, TopicTarget, TreatValue, WearChestValue } from "./collection-types";
import { readGoalFacts } from "./collect-server";
import { weekOf } from "./days";
import { addDays, todayKey, weekStartKeyOf, type DayKey } from "./life-day";
import type { ActivityInput } from "./life-types";
import { needsPeople } from "./mind-support";
import { WEAR_KEY, chestRowKey, isChestReceipt, momentumLive, pickKey, tookKey, topicKey, treatKey, wishKey } from "./momentum";
import { MOMENTUM_NOT_LIVE, MOMENTUM_STALE, countedOf, ctxOf, daysInputOf, perksAt, prismaMomentumStore, readCounts, readLedger, runOf, wonIn, type Ctx, type LedgerRow, type MomentumDeps, type MomentumStore } from "./momentum-server";
import { prisma } from "./prisma";
import { fieldTopicRow, goalTopicRow, isTopicId, topicName } from "./topics";

/** The ledger as momentum sees it, and the two things only a setting needs. */
export interface CollectStore extends MomentumStore {
  /** Writes the row over the one under its key. */
  put(userId: string, e: ActivityInput & { dedupeKey: string }): Promise<void>;
  drop(userId: string, key: string): Promise<void>;
  goalFacts(userId: string): Promise<CollectFacts["goals"]>;
}
export interface CollectDeps extends Omit<MomentumDeps, "store"> {
  store?: CollectStore;
}

export const TREAT_MIN = 2;
export const TREAT_MAX = 60;
export const TREATS_MOST = 30;

const ok = <T>(value: T): CollectResult<T> => ({ ok: true, value });
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROW_ID = /^[A-Za-z0-9_-]{1,64}$/;

const begin = (deps: CollectDeps): { ctx: Ctx; store: CollectStore; today: DayKey; live: boolean } => {
  const store = deps.store ?? prismaCollectStore;
  const ctx = ctxOf({ ...deps, store });
  const today = todayKey(ctx.now);
  return { ctx, store, today, live: momentumLive(today, ctx.launch) };
};
/** The chests and the collection's own rows, in one read. */
async function readRows(ctx: Ctx, userId: string): Promise<{ chests: LedgerRow[]; collect: LedgerRow[] }> {
  const rows = await ctx.store.events(userId, { sources: ["CHEST", "COLLECT"], from: ctx.launch });
  return { chests: rows.filter((r) => r.source === "CHEST"), collect: rows.filter((r) => r.source === "COLLECT") };
}
const collectRow = (key: string, day: DayKey, now: Date, o: { qty?: number; detail?: string } = {}): ActivityInput & { dedupeKey: string } => ({
  source: "COLLECT", sink: "NONE", day, occurredAt: now, xp: 0, countsForStreak: false, qty: o.qty ?? null, detail: o.detail ?? null, dedupeKey: key,
});

// ── Reads ──

export async function loadCollection(userId: string, now: Date = new Date(), deps: CollectDeps = {}): Promise<CollectionView> {
  const { ctx, today, live } = begin({ ...deps, now });
  if (!live || !ctx.launch) return collectionView({ today, w: wonOf([], []), t: NO_TALLY, f: null, total: 0, boosts: [] });
  const [L, facts] = await Promise.all([readLedger(ctx, userId, ctx.launch, today), readCounts(ctx, userId, today)]);
  const w = wonIn(L);
  const counted = countedOf(facts ?? null, w, today)!;
  return collectionView({ today, w, t: counted.facts ? counted.tally : null, f: counted.facts, total: weekOf(daysInputOf(L, today, runOf(L, today))).total, boosts: L.boosts ?? [], heads: counted.facts ? headsByTopic(counted.facts, counted.tally, L.paid.map((r) => r.dedupeKey), w.topics) : {}, scout: perksAt(L.perkRows, ctx.now).has("P_SCOUT") });
}

/** `name`: the field's. */
export async function loadTopicRow(userId: string, target: { of: "goal"; id: string } | { of: "field"; id: string; name: string }, deps: CollectDeps = {}): Promise<TopicRowView | null> {
  const { ctx, store, live } = begin(deps);
  if (!live) return null;
  try {
    const [goals, rows] = await Promise.all([store.goalFacts(userId), store.events(userId, { sources: ["COLLECT"], from: ctx.launch, keyPrefixes: ["topic:"] })]);
    const choices = wonOf([], rows).topics;
    if (target.of === "field") return fieldTopicRow(target, goals, choices);
    const goal = goals.find((g) => g.id === target.id);
    return goal ? goalTopicRow(goal, choices) : null;
  } catch (err) {
    console.error(`[collection] a topic could not be read (${err instanceof Error ? err.name : "unknown"}).`);
    return null;
  }
}

// ── Saves ──

/** Written once: a second tap, or another device, gets the one that stands. */
export async function pickFindCore(userId: string, day: DayKey, which: 0 | 1, deps: CollectDeps = {}): Promise<CollectResult<PickFindValue>> {
  const { ctx, today, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  const [first, facts] = await Promise.all([readRows(ctx, userId), readCounts(ctx, userId, today)]);
  let rows = first;
  const receipt = rows.chests.find((r) => r.dedupeKey === chestRowKey(day))?.receipt;
  if (!isChestReceipt(receipt) || !wonHas(rows, day)) return fail("There is nothing to pick from that day.");
  let duplicate = wonIn(rows).picks.has(day);
  if (!duplicate) {
    const e = collectRow(pickKey(day), today, ctx.now, { qty: which });
    try {
      await ctx.store.commit(userId, { lock: false, guards: [], events: [e], mints: [] });
      rows = { ...rows, collect: [...rows.collect, rowNow(e, ctx.now)] };
    } catch (err) {
      if (!isDuplicateActivity(err)) throw err;
      rows = await readRows(ctx, userId);
      duplicate = true;
    }
  }
  const w = wonIn(rows);
  const counted = countedOf(facts ?? null, w, today)!;
  const choice = chestShow(day, receipt, w, counted.facts, counted.facts ? counted.tally : null, today).choice;
  return choice && choice.picked !== null ? ok({ find: choice.two[choice.picked], duplicate }) : fail(MOMENTUM_STALE);
}
/** That day's chest holds two, taken from or not. */
function wonHas(rows: { chests: LedgerRow[]; collect: LedgerRow[] }, day: DayKey): boolean {
  const w = wonIn(rows);
  return w.picks.has(day) || w.open.some((o) => o.day === day);
}
const rowNow = (e: ActivityInput & { dedupeKey: string }, now: Date): LedgerRow => ({
  id: `local:${e.dedupeKey}`, day: e.day!, occurredAt: now, source: e.source, sink: "NONE", track: null, templateId: null, sourceId: null, xp: 0, rawXp: null, qty: e.qty ?? null, countsForStreak: false, receipt: null, detail: e.detail ?? null, dedupeKey: e.dedupeKey,
});

/** Null: the plain one. */
export async function wearChestCore(userId: string, look: string | null, deps: CollectDeps = {}): Promise<CollectResult<WearChestValue>> {
  const { ctx, store, today, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  if (look !== null && lookOf(wonIn(await readRows(ctx, userId)), look) !== look) return fail("Win that chest first.");
  await store.put(userId, collectRow(WEAR_KEY, today, ctx.now, { detail: look ?? "plain" }));
  return ok({ look });
}

/** `id` is made where it is typed, so the same one sent twice is there once. */
export async function addTreatCore(userId: string, id: string, title: string, deps: CollectDeps = {}): Promise<CollectResult<TreatValue>> {
  const { ctx, store, today, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  if (!UUID.test(id)) return fail("That couldn't be added. Try again.");
  const text = title.replace(/\s+/g, " ").trim();
  if ([...text].length < TREAT_MIN) return fail("Write what you would enjoy.");
  if ([...text].length > TREAT_MAX) return fail(`A treat holds ${TREAT_MAX} letters. Shorten it a little.`);
  // The people to talk to are shown in place of it, as with a week's note.
  if (needsPeople(text)) return fail("That isn't saved. Your words stay here.");
  const { own } = wonIn(await readRows(ctx, userId));
  if (own.length >= TREATS_MOST && !own.some((t) => t.id === id)) return fail(`That is ${TREATS_MOST} already. Remove one first.`);
  await store.put(userId, collectRow(treatKey(id), today, ctx.now, { detail: text }));
  return ok({ id });
}

/** A chest that held it still says so: its title is in the receipt. */
export async function removeTreatCore(userId: string, id: string, deps: CollectDeps = {}): Promise<CollectResult<TreatValue>> {
  const { store, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  if (!UUID.test(id)) return fail("That treat is no longer here.");
  await store.drop(userId, treatKey(id));
  return ok({ id });
}

export async function tookTreatCore(userId: string, day: DayKey, on: boolean, deps: CollectDeps = {}): Promise<CollectResult<TookTreatValue>> {
  const { ctx, store, today, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  if (!wonIn(await readRows(ctx, userId)).finds.some((f) => f.day === day && f.find.k === "treat")) return fail("There was no treat that day.");
  if (on) await store.put(userId, collectRow(tookKey(day), today, ctx.now));
  else await store.drop(userId, tookKey(day));
  return ok({ on });
}

export async function setTopicCore(userId: string, target: TopicTarget, topic: TopicId, deps: CollectDeps = {}): Promise<CollectResult<SetTopicValue>> {
  const { ctx, store, today, live } = begin(deps);
  if (!live) return fail(MOMENTUM_NOT_LIVE);
  if ((target.of !== "goal" && target.of !== "field") || !ROW_ID.test(target.id) || !isTopicId(topic)) return fail("Pick a topic.");
  await store.put(userId, collectRow(topicKey(target), today, ctx.now, { detail: topic }));
  return ok({ of: target.of, id: target.id, topic, name: topicName(topic) });
}

/**
 * One a week: until an object of it has come the pick can change, and after that the next one is made on Monday. The day it
 * is made never counts (collection.ts wishAt), so it can't be made to fit a chest that waits. Asked again for the one that
 * already waits, nothing is written and nothing starts later.
 */
export async function setWishCore(userId: string, topic: TopicId, deps: CollectDeps = {}): Promise<CollectResult<SetWishValue>> {
  const { ctx, store, today, live } = begin(deps);
  if (!live || !ctx.launch) return fail(MOMENTUM_NOT_LIVE);
  if (!isTopicId(topic)) return fail("Pick a shelf.");
  const [L, facts] = await Promise.all([readLedger(ctx, userId, ctx.launch, today), readCounts(ctx, userId, today)]);
  if (!perksAt(L.perkRows, ctx.now).has("P_SCOUT")) return fail("Learn Scout first.");
  const w = wonIn(L);
  const counted = countedOf(facts ?? null, w, today)!;
  if (!counted.facts) return fail("Your shelves didn't load. Try again in a moment.");
  const from = wishTopics(w, counted.tally);
  if (from.length < 2 || !from.includes(topic)) return fail("Nothing can come from that shelf now.");
  const key = wishKey(weekStartKeyOf(today));
  if (w.wishes.some((x) => wishKey(x.monday) === key && x.came !== null)) return fail("You picked this week's. The next pick comes on Monday.");
  // Changed in its week: a chest that waits, today's or yesterday's, still follows the one it takes the place of.
  const was = w.wishes.find((x) => wishKey(x.monday) === key);
  const before = was && (was.day < today ? was : was.before);
  if (wishAt(w, addDays(today, 1)) !== topic) await store.put(userId, collectRow(key, today, ctx.now, { detail: before ? `${topic}|${before.topic}|${before.day}` : topic }));
  return ok({ topic, name: topicName(topic) });
}

// ── The Prisma store ──

export const prismaCollectStore: CollectStore = {
  ...prismaMomentumStore,
  async put(userId, e) {
    const data = activityData(userId, e);
    try {
      await prisma.activityEvent.upsert({
        where: { userId_dedupeKey: { userId, dedupeKey: e.dedupeKey } },
        create: data,
        update: { detail: data.detail, qty: data.qty, day: data.day, occurredAt: data.occurredAt } satisfies Prisma.ActivityEventUpdateInput,
      });
    } finally {
      invalidateActivity(e);
    }
  },
  async drop(userId, key) {
    try {
      await prisma.activityEvent.deleteMany({ where: { userId, source: "COLLECT", dedupeKey: key } });
    } finally {
      invalidateActivity({ source: "COLLECT" });
    }
  },
  goalFacts: readGoalFacts,
};
