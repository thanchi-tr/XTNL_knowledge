"use client";

/** The collection and the topic row on fixtures, with fake actions that save nothing. */
import { CollectionPage } from "@/components/collection/CollectionPage";
import { CollectionSkeleton } from "@/components/collection/CollectionSkeleton";
import { TopicRow } from "@/components/collection/TopicRow";
import { SAVE_FAILED, type CollectionActions, type SetTopic } from "@/components/collection/actions";
import { FINDS } from "../reward/fixtures";
import { COLLECTION_FIXTURE_STATES, COLLECTION_VIEWS, TOPIC_ROW, type CollectionFixtureState } from "./fixtures";

const TITLES: Record<CollectionFixtureState, string> = {
  "months-in": "Three months in",
  "first-days": "The first days",
  "full-shelf": "A full shelf, and every wood",
  "to-pick": "One of two waits",
  "pick-shelf": "With Scout: pick the next object's shelf",
  "shelf-picked": "With Scout: a shelf picked today",
  "shelf-came": "With Scout: this week's pick has come",
  partial: "The counts didn't load",
  empty: "Nothing yet",
  loading: "Loading",
  "no-answer": "No answer from the server",
  "topic-row": "The topic of a goal",
  "topic-row-no-answer": "The topic of a goal, no answer",
};

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
/** Each answers as the server would, after a moment. */
const said = <T,>(value: T) => wait(400).then(() => ({ ok: true as const, value }));
const FAKES: CollectionActions = {
  pickFind: (_day, which) => said({ find: which === 0 ? FINDS.fork : FINDS.boot, duplicate: false }),
  wearChest: (look) => said({ look }),
  addTreat: (id) => said({ id }),
  removeTreat: (id) => said({ id }),
  tookTreat: (_day, on) => said({ on }),
  setWish: (topic) => said({ topic, name: TOPIC_ROW.all.find((t) => t.id === topic)?.name ?? topic }),
  keepLine: () => wait(400).then(() => ({ ok: true as const })),
};
const failed = () => wait(400).then(() => ({ ok: false as const, error: SAVE_FAILED }));
const FAILS: CollectionActions = { pickFind: failed, wearChest: failed, addTreat: failed, removeTreat: failed, tookTreat: failed, setWish: failed, keepLine: failed };
const setTopic: SetTopic = (target, topic) => said({ ...target, topic, name: TOPIC_ROW.all.find((t) => t.id === topic)?.name ?? topic });

function One({ state }: { state: CollectionFixtureState }) {
  if (state === "loading") return <CollectionSkeleton />;
  if (state === "topic-row") return <TopicRow row={TOPIC_ROW} setTopic={setTopic} />;
  if (state === "topic-row-no-answer") return <TopicRow row={{ ...TOPIC_ROW, of: "field" }} setTopic={failed} />;
  return <CollectionPage view={COLLECTION_VIEWS[state]} actions={state === "no-answer" ? FAILS : FAKES} />;
}

export function CollectionFixtures({ state }: { state: CollectionFixtureState | null }) {
  return (
    <div className="page cq-main">
      {(state ? [state] : COLLECTION_FIXTURE_STATES).map((s) => (
        <section key={s} data-state={s} aria-label={TITLES[s]} style={{ paddingBottom: state ? 0 : 64 }}>
          {!state && <p className="t-eyebrow">{TITLES[s]}</p>}
          <One state={s} />
        </section>
      ))}
    </div>
  );
}
