/** What the collection can ask of the server (app/actions/collection.ts, and markQuote to keep a quote). The page hands them in, so the screens are drawn on fixtures with fakes. */
import type { CollectResult, PickFindValue, SetTopicValue, SetWishValue, TookTreatValue, TopicId, TopicTarget, TreatValue, WearChestValue } from "@/lib/collection-types";
import type { DayKey } from "@/lib/life-day";
import type { KeepLine } from "@/components/reward/FindArt";

export interface CollectionActions {
  pickFind: (day: DayKey, which: 0 | 1) => Promise<CollectResult<PickFindValue>>;
  wearChest: (look: string | null) => Promise<CollectResult<WearChestValue>>;
  /** The id is made here, so a retry after a lost answer adds it once. */
  addTreat: (id: string, title: string) => Promise<CollectResult<TreatValue>>;
  removeTreat: (id: string) => Promise<CollectResult<TreatValue>>;
  tookTreat: (day: DayKey, on: boolean) => Promise<CollectResult<TookTreatValue>>;
  /** The shelf the next object comes from (the Scout perk). */
  setWish: (topic: TopicId) => Promise<CollectResult<SetWishValue>>;
  keepLine: KeepLine;
}
export type SetTopic = (target: TopicTarget, topic: TopicId) => Promise<CollectResult<SetTopicValue>>;

export const SAVE_FAILED = "Couldn't reach the server. It keeps until you try again.";
