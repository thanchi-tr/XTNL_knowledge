"use client";

/**
 * The collection's screens with the real saves handed in (the fixtures hand in fakes). Each draws its page again once it is
 * saved; a quote kept says so by itself.
 *
 *   <LiveCollection view/>   You › Collection
 *   <LiveTopicRow row/>      "Shelf: Music" on a goal's and a field's page
 */
import { addTreat, pickFind, removeTreat, setTopic, setWish, tookTreat, wearChest } from "@/app/actions/collection";
import { markQuote } from "@/app/actions/quotes";
import type { CollectionView, TopicRowView } from "@/lib/collection-types";
import { reach } from "@/lib/reach";
import { SAVE_FAILED, type CollectionActions, type SetTopic } from "./actions";
import { CollectionPage } from "./CollectionPage";
import { TopicRow } from "./TopicRow";

const AGAIN = { refresh: true } as const;
const ACTIONS: CollectionActions = {
  pickFind: (day, which) => reach(() => pickFind(day, which, AGAIN), SAVE_FAILED),
  wearChest: (look) => reach(() => wearChest(look, AGAIN), SAVE_FAILED),
  addTreat: (id, title) => reach(() => addTreat(id, title, AGAIN), SAVE_FAILED),
  removeTreat: (id) => reach(() => removeTreat(id, AGAIN), SAVE_FAILED),
  tookTreat: (day, on) => reach(() => tookTreat(day, on, AGAIN), SAVE_FAILED),
  setWish: (topic) => reach(() => setWish(topic, AGAIN), SAVE_FAILED),
  keepLine: (key) => reach(() => markQuote(key, "keep"), SAVE_FAILED),
};
const saveTopic: SetTopic = (target, topic) => reach(() => setTopic(target, topic, AGAIN), SAVE_FAILED);

export const LiveCollection = ({ view }: { view: CollectionView }) => <CollectionPage view={view} actions={ACTIONS} />;
export const LiveTopicRow = ({ row }: { row: TopicRowView }) => <TopicRow row={row} setTopic={saveTopic} />;
