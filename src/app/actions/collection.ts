"use server";

/**
 * The collection's saves (collection-server.ts does the work): which of a rare chest's two, the chest in use, the user's own
 * treats, a treat taken, the topic of a goal or a field, and the shelf of the next object. To keep a quote a chest held is actions/quotes.ts markQuote.
 *
 * Each takes only the change and reads the rest on the server, answers `{ok, value} | {ok, error}`, never throws, and draws
 * the page again with `{refresh: true}`. None of them pays anything.
 */
import { refresh } from "next/cache";
import { addTreatCore, pickFindCore, removeTreatCore, setTopicCore, setWishCore, tookTreatCore, wearChestCore } from "@/lib/collection-server";
import type { CollectResult, PickFindValue, SetTopicValue, SetWishValue, TookTreatValue, TopicId, TopicTarget, TreatValue, WearChestValue } from "@/lib/collection-types";
import type { DayKey } from "@/lib/life-day";
import { getCurrentUserId } from "@/lib/user";

interface Options {
  refresh?: boolean;
}

async function run<T>(label: string, opts: Options | undefined, fn: (userId: string) => Promise<CollectResult<T>>): Promise<CollectResult<T>> {
  try {
    const res = await fn(getCurrentUserId());
    if (res.ok && opts?.refresh === true) refresh();
    return res;
  } catch (err) {
    // By its name alone: a database's message can quote a treat's words.
    console.error(`${label} failed (${err instanceof Error ? err.name : "unknown"}).`);
    return { ok: false, error: "Couldn't save that. Try again." };
  }
}

const isDay = (s: unknown): s is DayKey => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** One of a rare chest's two. The first answer stands: a second one comes back with it, as `duplicate`. */
export async function pickFind(day: DayKey, which: 0 | 1, opts?: Options): Promise<CollectResult<PickFindValue>> {
  if (!isDay(day) || (which !== 0 && which !== 1)) return { ok: false, error: "Pick one of the two." };
  return run("pickFind", opts, (userId) => pickFindCore(userId, day, which));
}

/** The chest look in use; null is the plain one. */
export async function wearChest(look: string | null, opts?: Options): Promise<CollectResult<WearChestValue>> {
  if (look !== null && typeof look !== "string") return { ok: false, error: "Pick a chest." };
  return run("wearChest", opts, (userId) => wearChestCore(userId, look));
}

/** `id`: a UUID made by the client, so a retry after a lost answer adds it once. */
export async function addTreat(id: string, title: string, opts?: Options): Promise<CollectResult<TreatValue>> {
  if (typeof id !== "string" || typeof title !== "string") return { ok: false, error: "Write what you would enjoy." };
  return run("addTreat", opts, (userId) => addTreatCore(userId, id, title));
}

export async function removeTreat(id: string, opts?: Options): Promise<CollectResult<TreatValue>> {
  if (typeof id !== "string") return { ok: false, error: "That treat is no longer here." };
  return run("removeTreat", opts, (userId) => removeTreatCore(userId, id));
}

/** The treat of `day`'s chest was taken, or not yet. */
export async function tookTreat(day: DayKey, on: boolean, opts?: Options): Promise<CollectResult<TookTreatValue>> {
  if (!isDay(day)) return { ok: false, error: "Pick a day." };
  return run("tookTreat", opts, (userId) => tookTreatCore(userId, day, on === true));
}

/** The shelf the next object comes from: once a week, with the Scout perk. */
export async function setWish(topic: TopicId, opts?: Options): Promise<CollectResult<SetWishValue>> {
  if (typeof topic !== "string") return { ok: false, error: "Pick a shelf." };
  return run("setWish", opts, (userId) => setWishCore(userId, topic));
}

/** The topic of a goal or a field. It wins over their words from now on, and everything done for them counts under it. */
export async function setTopic(target: TopicTarget, topic: TopicId, opts?: Options): Promise<CollectResult<SetTopicValue>> {
  if (!target || typeof target !== "object" || typeof target.id !== "string") return { ok: false, error: "Pick a topic." };
  return run("setTopic", opts, (userId) => setTopicCore(userId, target, topic));
}
