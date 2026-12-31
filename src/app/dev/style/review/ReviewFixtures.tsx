"use client";

/**
 * The client half of /dev/style/review: renders the real review components
 * (ReviewRunner, ResultPanel, SessionComplete, the hub) from fixtures. The
 * runner is interactive: answer, Next and the keys all work, against canned
 * results instead of the server.
 */
import { useState, type ReactNode } from "react";
import type { BoonKind } from "@/lib/boon-meta";
import { TabLinks } from "@/components/ui/Tabs";
import { BossPanel } from "@/components/workspace/BossPanel";
import { BossResult } from "@/components/workspace/BossResult";
import { EffectsCard, FatigueNote, RecentIdeas } from "@/components/workspace/ReviewHub";
import { ReviewRunner, type RunPhase } from "@/components/workspace/ReviewRunner";
import { SessionComplete } from "@/components/workspace/SessionComplete";
import { ALL_FIELDS, SessionSummary } from "@/components/workspace/SessionSummary";
import { RoadmapFocus } from "@/components/workspace/RoadmapFocus";
import { HubMore } from "@/components/workspace/HubMore";
import { recallAfter } from "@/lib/recall-score";
import type { StudyFocus } from "@/lib/roadmap-study";
import { addDays } from "@/lib/life-day";
import { levelOf } from "@/lib/level";
import type { DaysView } from "@/lib/reward-types";
import { lineAfter, markOf, questNow, sessionFirstTry, type CardResult, type Mark, type RunLine } from "@/components/workspace/review-model";
import type { SelfGrade } from "@/components/workspace/grade-outbox";
import { TYPED_KEY, setFlag, useFlag } from "@/components/workspace/review-prefs";
import type { ReviewFixtureData } from "./fixtures";
import { FIXTURE_LABEL, FIXTURE_STATES, type FixtureState } from "./states";
import "@/components/workspace/review.css";

const TODAY = "2026-10-01";

/** The day this session began: a Thursday, the third day of its week. */
const DAYS: DaysView = {
  total: 12,
  todayDone: true,
  dots: (["done", "missed", "done", "done", "ahead", "ahead", "ahead"] as const).map((state, i) => ({ day: addDays("2026-09-28", i), state })),
  count: 3,
  need: { bronze: 4, silver: 5, gold: 6 },
  medal: null,
  missedBefore: [],
  canSetAside: [],
  awayToday: false,
};

/** Ruling N14: the hub's roadmap focus, made-up rows (the open layer 2 of 4, one topic now, the rest folded). */
const FOCUS: StudyFocus = {
  roadmapId: "rm-fx",
  goal: "Manage a six-figure multi-asset portfolio",
  fieldId: "f-fin",
  fieldName: "Finance",
  layer: 2,
  layers: 4,
  title: "Construct strategic asset allocation and diversification models",
  geminiTitle: true,
  // Ruling N25: a topic's progress is its cards at level 6 of the floor ("3 of 8"), never its Domain's level.
  current: { key: "T7", name: "Correlation Coefficient", domainId: "d1", cards: 3, floor: 8, due: 4, live: 9, done: false },
  rest: [
    { key: "T8", name: "Efficient Frontier", domainId: "d2", cards: 1, floor: 8, due: 0, live: 2, done: false },
    { key: "T9", name: "Rebalancing Bands", domainId: "d3", cards: 2, floor: 8, due: 1, live: 3, done: false },
    { key: "T6", name: "Sharpe Ratio", domainId: "d4", cards: 8, floor: 8, due: 0, live: 11, done: true },
  ],
  done: 1,
  total: 4,
  layerDue: 5,
};

/**
 * Roadmap ruling N34 (the review round): the focus on a split layer's part (layer 1 of 4, part 1 of 2) under the user's own
 * long aim, so 344 px shows the goal keeping its room in the top row (the part rides the title) and the card's words say
 * "part" ("1 more in this part").
 */
const FOCUS_PART: StudyFocus = {
  ...FOCUS,
  goal: "Have skill to Pick stock, read financial report, diversify and balance portfolio of 100k size.",
  layer: 1,
  title: "Layer 1",
  geminiTitle: false,
  current: { key: "T2", name: "Liquidity Ratio", domainId: "d5", cards: 3, floor: 8, due: 2, live: 6, done: false },
  rest: [
    { key: "T3", name: "Emergency Fund", domainId: "d6", cards: 0, floor: 8, due: 0, live: 0, done: false },
    { key: "T1", name: "Net Worth", domainId: "d7", cards: 8, floor: 8, due: 0, live: 9, done: true },
  ],
  done: 1,
  total: 3,
  layerDue: 2,
  part: { i: 1, p: 2 },
};

function Nav({ state }: { state: FixtureState }) {
  return (
    <div className="page" style={{ paddingBottom: 0 }}>
      <p className="t-eyebrow">Dev · review fixtures</p>
      <p className="t-meta" style={{ margin: "4px 0 8px" }}>
        Made-up rows, real formulas. No real page shows these numbers.
      </p>
      <TabLinks
        items={FIXTURE_STATES.map((s) => ({ href: `/dev/style/review?state=${s}`, label: FIXTURE_LABEL[s] }))}
        current={`/dev/style/review?state=${state}`}
        label="Review fixture states"
      />
    </div>
  );
}

function start(state: FixtureState): { index: number; answered: number; phase: "ask" | "answered" } {
  switch (state) {
    case "question":
      return { index: 3, answered: 3, phase: "ask" };
    case "correct":
      return { index: 3, answered: 4, phase: "answered" };
    case "seal":
      return { index: 4, answered: 5, phase: "answered" };
    case "miss":
    case "miss-cloze":
    case "miss-math":
      return { index: 5, answered: 6, phase: "answered" };
    case "retry":
      // Card 6, missed, asked again at the end of the run.
      return { index: 6, answered: 6, phase: "ask" };
    case "relearned":
      return { index: 6, answered: 7, phase: "answered" };
    case "boss":
      return { index: 3, answered: 3, phase: "ask" };
    default:
      return { index: 0, answered: 0, phase: "ask" };
  }
}

const marksOf = (results: readonly CardResult[]): Mark[] => results.map((r, i) => markOf(r.card, r.result.correct, `fx:${i}`));

/** Reveal and rate, live against canned answers: front (card 1), back (card 2, long, two notes), undo (card 1 just rated). */
function RecallFixtures({ state, data }: { state: "front" | "back" | "undo"; data: ReviewFixtureData }) {
  const typed = useFlag(TYPED_KEY);
  const at = state === "front" ? 0 : 1;
  const [run, setRun] = useState<{ line: RunLine; before: RunLine | null; index: number; marks: Mark[]; phase: RunPhase; undo: SelfGrade | null }>({
    line: { queue: data.recall.cards, spares: [], waiting: [] },
    before: null,
    index: at,
    marks: at ? [{ cardId: data.recall.cards[0].id, correct: true, key: "fx:0" }] : [],
    phase: { kind: state === "back" ? "back" : "ask" },
    undo: state === "undo" ? "got" : null,
  });
  const backs = new Map(data.recall.backs.map((b) => [b.ideaId, b]));
  return (
    <ReviewRunner
      {...run.line}
      index={run.index}
      marks={run.marks}
      results={[]}
      phase={run.phase}
      today={TODAY}
      boss={null}
      autoAdvance={false}
      dayIfFirst={null}
      recall={{
        backs,
        failed: false,
        onReload: () => undefined,
        typed,
        onTyped: (on) => setFlag(TYPED_KEY, on),
        onShow: () => setRun((r) => ({ ...r, phase: { kind: "back" } })),
        onRate: (self) =>
          setRun((r) => {
            const card = r.line.queue[r.index];
            const marks = [...r.marks, markOf(card, self === "got", `fx:${r.index}`)];
            const line = lineAfter(r.line, marks, card, { correct: self === "got" });
            const next = { line, before: r.line, marks };
            return r.index + 1 >= line.queue.length ? { ...r, ...next, undo: null, phase: { kind: "saving" } } : { ...next, index: r.index + 1, undo: self, phase: { kind: "ask" } };
          }),
        undo: run.undo,
        onUndo: () =>
          setRun((r) => {
            const i = r.marks.length - 1;
            return { line: r.before ?? r.line, before: null, marks: r.marks.slice(0, i), index: i, undo: null, phase: { kind: "back" } };
          }),
        waiting: 0,
      }}
      onAnswer={() => undefined}
      onNext={() => undefined}
      onRetry={() => setRun((r) => ({ ...r, phase: { kind: "ask" } }))}
      onRequestExit={() => window.location.assign("/dev/style/review?state=hub")}
    />
  );
}

export function ReviewFixtures({ state, data, loadoutStrip }: { state: FixtureState; data: ReviewFixtureData; loadoutStrip: ReactNode }) {
  const s = start(state);
  const all = data.results;
  const [index, setIndex] = useState(s.index);
  const [results, setResults] = useState<CardResult[]>(all.slice(0, s.answered));
  const [phase, setPhase] = useState<RunPhase>(() => {
    if (s.phase !== "answered") return { kind: "ask" };
    const r = all[s.answered - 1];
    return { kind: "answered", result: r.result, answer: r.answer, picked: r.card.questionType === "MULTI" ? r.answer : null };
  });
  const [ended, setEnded] = useState(false);
  const [selected, setSelected] = useState(ALL_FIELDS);
  const choose = async (k: BoonKind) => (k ? null : "No such boon.");

  if (state === "front" || state === "back" || state === "undo") {
    // No fixture strip above it: a recall screen is the whole page.
    return <RecallFixtures state={state} data={data} />;
  }

  if (state === "hub" || state === "hub-part" || state === "empty") {
    const empty = state === "empty";
    return (
      <>
        <Nav state={state} />
        <div className="page cq-main rv-home">
          <div className="rv-start">
            <SessionSummary
              quest={empty ? { done: 17, target: 15 } : data.questStart}
              dueCount={empty ? 0 : selected === ALL_FIELDS ? 17 : selected === "Statistics" ? 8 : 5}
              totalDue={empty ? 0 : 17}
              retryCount={empty ? 0 : 2}
              recall={data.recallStart}
              fields={[
                { id: "fx-stat", name: "Statistics", due: 8 },
                { id: "fx-econ", name: "Economics", due: 5 },
                { id: "fx-linalg", name: "Linear Algebra", due: 4 },
              ]}
              selected={selected}
              onSelect={setSelected}
              onStart={() => undefined}
              scheduledCount={412}
              upcoming={{ label: "tomorrow", count: 9 }}
            />
          </div>
          <div className="rv-hub">
            <div className="rv-col">
              {!empty && <RoadmapFocus focus={state === "hub-part" ? FOCUS_PART : FOCUS} onReview={() => undefined} />}
              <RecentIdeas ideas={data.recent} />
            </div>
            <div className="rv-col">
              <BossPanel bosses={data.bosses} onChallenge={() => undefined} onChooseBoon={() => undefined} pendingFieldId={null} error={null} />
              <HubMore>
                {loadoutStrip}
                <EffectsCard effects={data.effects} />
                {/* Blueprint P30: the fatigue breaker as the hub shows it once FATIGUE_LAUNCH_DAY is in force; then in effect. */}
                <FatigueNote fatigue={data.fatigue} />
                <EffectsCard effects={{ lines: [], boons: [], penalties: [data.fatigued.penalty] }} />
                <FatigueNote fatigue={data.fatigued.fatigue} />
              </HubMore>
            </div>
          </div>
        </div>
      </>
    );
  }

  if (state === "recap" || state === "boss-won" || ended) {
    const shown = state === "boss-won" ? all.slice(0, 3) : ended ? results : all;
    return (
      <>
        <Nav state={state} />
        <SessionComplete
          results={shown}
          marks={marksOf(shown)}
          waiting={0}
          merged={state === "boss-won" ? [] : [data.seal]}
          recall={recallAfter(data.recallStart, sessionFirstTry(marksOf(shown)))}
          questBefore={questNow(data.questStart, [])}
          questAfter={questNow(data.questStart, shown)}
          startedAt={Date.parse("2026-10-01T08:34:00+10:00")}
          endedAt={Date.parse("2026-10-01T08:41:00+10:00")}
          level={{ view: levelOf(210, state === "boss-won" ? 58 : 6), track: 2 }}
          days={state === "boss-won" ? null : DAYS}
          remainingDue={2}
          upcoming={{ label: "tomorrow", count: 9 }}
          fieldsCleared={[]}
          today={TODAY}
          boss={state === "boss-won" ? <BossResult resolution={data.bossVictory} fieldId={data.boss.fieldId} onChoose={choose} /> : undefined}
          nextCount={state === "boss-won" ? 0 : 2}
          onNext={() => window.location.assign("/dev/style/review?state=front")}
          retryCount={state === "boss-won" ? 0 : 1}
          onRetry={() => window.location.assign("/dev/style/review?state=front")}
          onBackToReview={() => window.location.assign("/dev/style/review?state=hub")}
        />
      </>
    );
  }

  const boss = state === "boss" ? data.boss : null;
  // 'miss', 'retry' and 'relearned' show card 6 queued again; past the script the live rule runs (review-model
  // lineAfter), where six cards leave a late miss no gap, so it waits for the recap.
  const marks = marksOf(results);
  const line = results
    .slice(s.answered)
    .reduce<RunLine>(
      (l, r, i) => lineAfter(l, marks.slice(0, s.answered + i + 1), r.card, { correct: r.result.correct, boss: boss != null }),
      { queue: s.answered >= 6 ? data.queue : data.cards, spares: [], waiting: [] }
    );
  const { queue } = line;
  const combo = results.reduce((c, r) => (r.result.correct ? c + 1 : 0), 0);
  return (
    <>
      <Nav state={state} />
      <ReviewRunner
        {...line}
        index={index}
        marks={marks}
        results={results}
        phase={phase}
        today={TODAY}
        boss={boss}
        recall={null}
        autoAdvance={false}
        dayIfFirst={12}
        onAnswer={(_, display) => {
          // Scripted past the script (a borrowed miss queued another return): the last scripted result stands in.
          const r = all[index] ?? all[all.length - 1];
          const card = queue[index] ?? r.card;
          // Scripted: a pass card picked wrongly borrows the scripted miss, with this card's own answer.
          const result =
            display === r.result.expected || !r.result.correct
              ? r.result
              : { ...all[5].result, expected: r.result.expected, explanation: null, combo: { ...all[5].result.combo, before: combo } };
          setResults((prev) => [...prev, { card, result, answer: display }]);
          setPhase({ kind: "answered", result, answer: display, picked: card.questionType === "MULTI" ? display : null });
        }}
        onNext={() => {
          if (index + 1 >= queue.length) setEnded(true);
          else {
            setIndex(index + 1);
            setPhase({ kind: "ask" });
          }
        }}
        onRetry={() => setPhase({ kind: "ask" })}
        onRequestExit={() => window.location.assign("/dev/style/review?state=hub")}
        // Fixtures: "I was right" shows on a typed miss (miss-cloze, miss-math; never on "miss", a choice) and is inert here (nothing is saved).
        onOverride={() => {}}
      />
    </>
  );
}
