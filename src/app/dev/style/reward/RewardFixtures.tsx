"use client";

/** The reward pieces on fixtures, each in a phone's own frame, with fake actions that save nothing. */
import { useRef, useState } from "react";
import { levelOf, levelStart } from "@/lib/level";
import { ChestArt, WOOD_LOOKS } from "@/components/reward/ChestArt";
import { CHEST_FAILED, ChestStage, type OpenChest } from "@/components/reward/ChestStage";
import { LevelBar } from "@/components/reward/LevelBar";
import { PickFind } from "@/components/reward/PickFind";
import { PICK_FAILED, PickStage } from "@/components/reward/PickStage";
import { SkyBand } from "@/components/reward/SkyBand";
import { DayLine, WeekDots } from "@/components/reward/WeekDots";
import { NowEnd } from "@/components/now/NowEnd";
import { CardsDone, Welcome, type DayReward } from "@/components/now/NowRewards";
import { ChestLine, Offer } from "@/components/now/pieces";
import type { ChestLineView } from "@/components/now/now-model";
import type { EndGoalShow } from "@/lib/goal-end";
import type { ChestShow, ChoiceShow } from "@/lib/collection-types";
import type { ChestReceipt } from "@/lib/momentum";
import type { ChestView } from "@/lib/momentum-server";
import { CHOICES, FINDS, FIND_ODDS, GIFTS, GIFTS_THREE, PERK_OFFERS, RECEIPTS, REWARD_FIXTURE_STATES, chestOf, daysOf, showOne, type RewardFixtureState } from "./fixtures";

const TITLES: Record<RewardFixtureState, string> = {
  bar: "The level bar: tap to add XP",
  week: "The week, and the line under it",
  looks: "The chest in every look",
  woods: "The chest in every wood",
  skies: "The sky at levels 5, 20 and 45",
  "chest-first": "The first chest",
  "chest-ready": "Today's chest",
  "chest-common": "A common one, open",
  "chest-rare": "A rare one, open",
  "chest-full": "Rest days full",
  "chest-yesterday": "Yesterday's chest",
  "chest-fails": "No answer",
  "chest-find": "A chest with an object in it",
  "chest-wood": "Agarwood, open with an object",
  "chest-stone": "An object again, in stone",
  "chest-gold": "An object again, in gold",
  "chest-full-shelf": "The object that fills its shelf",
  "chest-quote": "A quote",
  "chest-photo": "A place to look back on",
  "chest-step": "A step to look back on",
  "chest-boost": "A boost",
  "chest-treat": "A treat",
  "chest-first-object": "The first chest, with its object after it",
  "chest-rare-pick": "A rare one, before the pick",
  "pick-find": "One of two",
  "pick-find-quote": "One of two, one a quote",
  "pick-find-fails": "One of two, no answer",
  "pick-find-before": "Picked before, on another device",
  "pick-gift": "A level's gift: two objects, or a guard for the cards",
  "pick-gift-three": "A level's gift with no card to guard: three objects",
  "pick-perk": "A perk",
  end: "The end of a day",
  "end-full": "The end of a big day",
  "end-hard-day": "The end of a hard day",
  "end-first-day": "The end of the first day",
  "end-goal-passed": "The end, a milestone passed",
  "end-goal-reached": "The end, the goal reached",
  "end-goal-long": "The end, a goal with long names",
  "chest-line": "How near the chest is, under what is left",
  start: "The start of an account",
  "cards-done": "A batch of cards behind you",
  welcome: "After days away",
};

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const nothing = () => undefined;
const VIEW = levelOf(176);

/** `n` makes each try a fresh piece, so its moment can be seen again. */
function Again({ children }: { children: (again: () => void) => React.ReactNode }) {
  const [n, setN] = useState(0);
  return (
    <div key={n} className="rwfx-again">
      {children(() => setN((x) => x + 1))}
    </div>
  );
}

function Bar() {
  const [xp, setXp] = useState(176);
  return (
    <div className="nw-acts">
      <LevelBar view={VIEW} xp={xp} />
      <div className="nw-extra">
        {[18, 60, -18].map((n) => (
          <button key={n} type="button" className="nw-text" onClick={() => setXp((x) => x + n)}>
            {n > 0 ? `+${n}` : n} XP
          </button>
        ))}
      </div>
      <LevelBar view={levelOf(0)} />
      <LevelBar view={levelOf(levelStart(24) + 96)} size="you" />
      <LevelBar view={levelOf(levelStart(137) + 400)} size="you" />
    </div>
  );
}

const WEEKS = ["o......", "dmao...", "ddrd...", "ddddr..", "ddrdddd", "maaao.."];

function ChestFixture({ chest, trim = null, receipt, of, fails, opened, show = null }: { chest: ChestView; trim?: string | null; receipt: ChestReceipt; of?: "today" | "yesterday"; fails?: boolean; opened?: boolean; show?: ChestShow | null }) {
  const [xp, setXp] = useState(176);
  const open: OpenChest = async () => {
    await wait(700);
    if (fails) return { ok: false, error: CHEST_FAILED };
    setXp(176 + receipt.xp);
    // A new roll each time: the same one would keep quiet.
    return { ok: true, value: { receipt: { ...receipt, u2: Math.floor(performance.now()) / 1e7 }, duplicate: false, show } };
  };
  return (
    <Again>
      {(again) => (
        <>
          <LevelBar view={VIEW} xp={xp} />
          <ChestStage
            chest={chest}
            trim={trim}
            of={of}
            open={open}
            opened={opened ? receipt : null}
            show={show}
            finds={show ? { ...FIND_ODDS, first: chest.gift === "first" } : null}
            onKeepLine={keepLine}
            onNext={() => {
              setXp(176);
              again();
            }}
            onLater={again}
          />
        </>
      )}
    </Again>
  );
}

const pick = async (code: string) => {
  await wait(500);
  return code === "" ? { ok: false as const, error: "" } : { ok: true as const, value: {} };
};

const keepLine = async () => {
  await wait(400);
  return { ok: true as const };
};

function PickFindFixture({ choice, fails, before }: { choice: ChoiceShow; fails?: boolean; before?: boolean }) {
  return (
    <Again>
      {(again) => (
        <PickFind
          choice={choice}
          onPick={async (_day, which) => {
            await wait(500);
            return fails ? { ok: false, error: PICK_FAILED } : { ok: true, value: { find: choice.two[before ? 0 : which], duplicate: before === true } };
          }}
          onKeep={again}
          onKeepLine={keepLine}
        />
      )}
    </Again>
  );
}

const LOG = ["Practise: hold a talk", "Walk", "Read", "Call the bank", "Water the plants", "Stretch"].map((name, i) => ({ id: String(i), name, end: i === 1 ? "done" : `+${18 - i} XP` }));

const GOALS: Partial<Record<RewardFixtureState, EndGoalShow>> = {
  "end-hard-day": { id: "x", name: "Ten strict pull-ups", step: "Milestone 2 of 3: Hang for 30 s", bar: { before: 0.25, now: 0.29 }, line: "5 min today. 2 of 8 practices done." },
  "end-goal-passed": { id: "x", name: "Ten strict pull-ups", step: "Milestone 1 of 3: Hang", bar: { before: 1, now: 1 }, line: "Passed today. Next: Hold for a minute." },
  "end-goal-reached": { id: "x", name: "Ten strict pull-ups", step: null, bar: { before: 1, now: 1 }, line: "You reached it today." },
  "end-goal-long": { id: "x", name: "Hold a relaxed conversation in Spanish about work, family and the news for half an hour", step: "Stage 2, milestone 3 of 5: Tell a friend what you did last week in the past tense, without notes", bar: { before: 0.6, now: 0.7 }, line: "All 12 practices done. 6 cards to learn, then the test." },
};
const GOAL: EndGoalShow = { id: "x", name: "Ten strict pull-ups", step: "Milestone 2 of 3: Hang for 30 s", bar: { before: 0.25, now: 0.375 }, line: "3 of 8 practices done. Then the test." };

/** Every state of the line, each under the bar it stands under. */
const CHEST_LINES: { line: ChestLineView; still?: boolean; stop?: boolean }[] = [
  { line: { state: "locked", done: 0, need: 2, next: "This one counts" } },
  { line: { state: "locked", done: 1, need: 2, next: "Next: Move 10 min" }, stop: true },
  { line: { state: "locked", done: 1, need: 2, next: "Next: Practise the chords of a slow song" } },
  { line: { state: "locked", done: 2, need: 2, next: null } },
  { line: { state: "ready", done: 2, need: 2, next: null }, stop: true },
  { line: { state: "ready", done: 2, need: 2, next: null }, still: true },
  { line: { state: "opened", done: 2, need: 2, next: null }, stop: true },
];
const ChestLines = () => (
  <div className="rwfx-list">
    {CHEST_LINES.map(({ line, still, stop }, i) => (
      <div key={i} className="nw-top">
        <LevelBar view={VIEW} xp={VIEW.xp} />
        <p>
          <span>3 left, about 25 min</span>
          {stop && (
            <button type="button" className="nw-text nw-stop">
              Stop for today
            </button>
          )}
        </p>
        <ChestLine line={line} still={still} onOpen={nothing} kept="/you/collection" armed={nothing} />
      </div>
    ))}
  </div>
);

function End({ state }: { state: RewardFixtureState }) {
  const stage = useRef<HTMLDivElement | null>(null);
  const first = state === "end-first-day";
  const start = state === "start";
  const big = state === "end-full";
  const xp = first ? 12 : big ? levelStart(5) + 14 : 176;
  const reward: DayReward = {
    level: levelOf(xp),
    xp,
    from: first ? 0 : xp - 18,
    days: first ? daysOf("mmd....", { total: 1 }) : big ? daysOf("ddddrdd", { total: 41 }) : daysOf("ddrd..."),
    plain: state === "end-hard-day",
    seals: big ? ["Level 5", "Reading is established"] : [],
    lastWeek: big ? "Last week paid 36 MP" : null,
  };
  return (
    <Again>
      {(again) => (
        <NowEnd
          stage={stage}
          title="That's today."
          earned={start ? "" : first ? "+12 XP" : big ? "+96 XP" : "+46 XP"}
          reward={start ? null : reward}
          quote={state === "end-hard-day" ? null : { text: "Begin anywhere.", author: "John Cage" }}
          starts={start ? ["goal", "habit", "card"] : []}
          onLine={nothing}
          onLearn={nothing}
          armed={nothing}
          staying={[]}
          onPick={nothing}
          log={start ? [] : LOG.slice(0, first ? 1 : big ? 6 : 3)}
          goal={start || first ? null : (GOALS[state] ?? GOAL)}
          quiet={state === "end-hard-day"}
          chest={state === "end" && <ChestLine line={{ state: "locked", done: 1, need: 2, next: null }} still />}
          nextDay={start ? "" : "12 cards and 2 tasks"}
        >
          {big && <Offer lead="You did enough for it" name="Open today's chest" onClick={again} />}
          {(big || state === "end") && <Offer lead="Two minutes" name="Look back at your week" onClick={again} />}
          {state === "end-goal-reached" && <Offer lead="You reached your goal" name="Set your next goal" onClick={again} />}
        </NowEnd>
      )}
    </Again>
  );
}

function Back() {
  const stage = useRef<HTMLDivElement | null>(null);
  const [set, setSet] = useState(false);
  return <Welcome stage={stage} total={12} level={5} set={set} busy={false} onAway={() => setSet(true)} onStart={() => setSet(false)} />;
}

function Done() {
  const stage = useRef<HTMLDivElement | null>(null);
  return <CardsDone stage={stage} right={9} of={12} onNext={nothing} />;
}

function One({ state }: { state: RewardFixtureState }) {
  switch (state) {
    case "bar":
      return <Bar />;
    case "week":
      return (
        <div className="rwfx-list">
          {WEEKS.map((w, i) => (
            <div key={w} className="nw-reward">
              <WeekDots days={daysOf(w)} animate={i === 3} />
              <DayLine days={daysOf(w)} animate={i === 3} />
            </div>
          ))}
        </div>
      );
    case "looks":
      return (
        <div className="rwfx-looks">
          {[null, "trim-oak", "trim-iron", "trim-jade", "trim-ivory", "trim-coral", "trim-star"].map((t) => [<ChestArt key={`${t}`} trim={t} size={88} />, <ChestArt key={`${t}-open`} trim={t} size={88} open />])}
          <ChestArt size={88} dim />
        </div>
      );
    case "woods":
      return (
        <div className="rwfx-looks">
          {WOOD_LOOKS.map((t) => (
            <ChestArt key={t} trim={t} size={96} />
          ))}
          <ChestArt trim="wood-of-a-later-build" size={96} />
        </div>
      );
    case "skies":
      return (
        <div>
          {[5, 20, 45].map((n) => (
            <SkyBand key={n} level={n} progress={0.6} />
          ))}
        </div>
      );
    case "chest-first":
      return <ChestFixture chest={chestOf({ gift: "first" })} receipt={RECEIPTS.first} />;
    case "chest-ready":
      return <ChestFixture chest={chestOf()} trim="trim-star" receipt={RECEIPTS.rest} />;
    case "chest-common":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} opened />;
    case "chest-rare":
      return <ChestFixture chest={chestOf()} trim="trim-jade" receipt={RECEIPTS.look} opened />;
    case "chest-full":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.full} opened />;
    case "chest-yesterday":
      return <ChestFixture chest={chestOf()} of="yesterday" receipt={RECEIPTS.uncommon} />;
    case "chest-fails":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} fails />;
    case "chest-find":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} show={showOne(FINDS.fork)} />;
    case "chest-wood":
      return <ChestFixture chest={chestOf()} trim="wood-agar" receipt={RECEIPTS.uncommon} show={showOne(FINDS.boot)} opened />;
    case "chest-stone":
      return <ChestFixture chest={chestOf()} trim="wood-greensandal" receipt={RECEIPTS.common} show={showOne(FINDS.stone)} opened />;
    case "chest-gold":
      return <ChestFixture chest={chestOf()} trim="wood-mysore" receipt={RECEIPTS.common} show={showOne(FINDS.gold)} opened />;
    case "chest-full-shelf":
      return <ChestFixture chest={chestOf()} trim="wood-purple" receipt={RECEIPTS.common} show={showOne(FINDS.full)} opened />;
    case "chest-quote":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} show={showOne(FINDS.quote)} opened />;
    case "chest-photo":
      return <ChestFixture chest={chestOf()} trim="wood-koa" receipt={RECEIPTS.common} show={showOne(FINDS.photo)} opened />;
    case "chest-step":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.uncommon} show={showOne(FINDS.step)} opened />;
    case "chest-boost":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} show={showOne(FINDS.boost)} opened />;
    case "chest-treat":
      return <ChestFixture chest={chestOf()} receipt={RECEIPTS.common} show={showOne(FINDS.treat)} opened />;
    case "chest-first-object":
      return <ChestFixture chest={chestOf({ gift: "first" })} receipt={RECEIPTS.first} show={showOne(FINDS.boot)} />;
    case "chest-rare-pick":
      return <ChestFixture chest={chestOf()} trim="wood-huon" receipt={RECEIPTS.rest} show={{ find: null, choice: CHOICES.two }} opened />;
    case "pick-find":
      return <PickFindFixture choice={CHOICES.two} />;
    case "pick-find-quote":
      return <PickFindFixture choice={CHOICES.quote} />;
    case "pick-find-fails":
      return <PickFindFixture choice={CHOICES.two} fails />;
    case "pick-find-before":
      return <PickFindFixture choice={CHOICES.two} before />;
    case "pick-gift":
    case "pick-gift-three":
      return <Again>{(again) => <PickStage kind="emblem" level={5} offers={state === "pick-gift" ? GIFTS : GIFTS_THREE} onPick={pick} onKeep={again} />}</Again>;
    case "pick-perk":
      return <Again>{(again) => <PickStage kind="perk" level={3} offers={PERK_OFFERS} onPick={pick} onKeep={again} />}</Again>;
    case "chest-line":
      return <ChestLines />;
    case "cards-done":
      return <Done />;
    case "welcome":
      return <Back />;
    default:
      return <End state={state} />;
  }
}

const FRAME = `.rwfx{display:grid;grid-template-columns:repeat(auto-fill,minmax(344px,1fr));gap:32px 24px}.rwfx .nw{height:740px;grid-template-columns:minmax(0,1fr)}.rwfx-again{flex:1;min-height:0;display:flex;flex-direction:column}.rwfx-list{display:grid;gap:26px}.rwfx-looks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;justify-items:center}`;

export function RewardFixtures({ state }: { state: RewardFixtureState | null }) {
  const frame = (s: RewardFixtureState) => (
    <div className="nw">
      <section className="nw-main" aria-label={TITLES[s]}>
        <One state={s} />
      </section>
    </div>
  );
  return (
    <>
      <style>{FRAME}</style>
      {state ? (
        frame(state)
      ) : (
        <div className="page">
          <div className="rwfx">
            {REWARD_FIXTURE_STATES.map((s) => (
              <section key={s} data-state={s}>
                <p className="t-meta">{TITLES[s]}</p>
                {frame(s)}
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
