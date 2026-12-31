"use client";

/** The reward pieces on fixtures, each in a phone's own frame, with fake actions that save nothing. */
import { useRef, useState } from "react";
import { levelOf, levelStart } from "@/lib/level";
import { ChestArt } from "@/components/reward/ChestArt";
import { CHEST_FAILED, ChestStage, type OpenChest } from "@/components/reward/ChestStage";
import { LevelBar } from "@/components/reward/LevelBar";
import { PickStage } from "@/components/reward/PickStage";
import { SkyBand } from "@/components/reward/SkyBand";
import { DayLine, WeekDots } from "@/components/reward/WeekDots";
import { NowEnd } from "@/components/now/NowEnd";
import { CardsDone, Welcome, type DayReward } from "@/components/now/NowRewards";
import { Offer } from "@/components/now/pieces";
import type { ChestReceipt } from "@/lib/momentum";
import type { ChestView } from "@/lib/momentum-server";
import { EMBLEMS, PERK_OFFERS, RECEIPTS, REWARD_FIXTURE_STATES, chestOf, daysOf, type RewardFixtureState } from "./fixtures";

const TITLES: Record<RewardFixtureState, string> = {
  bar: "The level bar: tap to add XP",
  week: "The week, and the line under it",
  looks: "The chest in every look",
  skies: "The sky at levels 5, 20 and 45",
  "chest-first": "The first chest",
  "chest-ready": "Today's chest",
  "chest-common": "A common one, open",
  "chest-rare": "A rare one, open",
  "chest-full": "Rest days full",
  "chest-yesterday": "Yesterday's chest",
  "chest-fails": "No answer",
  "pick-emblem": "A free emblem",
  "pick-perk": "A perk",
  end: "The end of a day",
  "end-full": "The end of a big day",
  "end-hard-day": "The end of a hard day",
  "end-first-day": "The end of the first day",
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

function ChestFixture({ chest, trim = null, receipt, of, fails, opened }: { chest: ChestView; trim?: string | null; receipt: ChestReceipt; of?: "today" | "yesterday"; fails?: boolean; opened?: boolean }) {
  const [xp, setXp] = useState(176);
  const open: OpenChest = async () => {
    await wait(700);
    if (fails) return { ok: false, error: CHEST_FAILED };
    setXp(176 + receipt.xp);
    // A new roll each time: the same one would keep quiet.
    return { ok: true, value: { receipt: { ...receipt, u2: Math.floor(performance.now()) / 1e7 }, duplicate: false } };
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

const LOG = ["Practise: hold a talk", "Walk", "Read", "Call the bank", "Water the plants", "Stretch"].map((name, i) => ({ id: String(i), name, end: i === 1 ? "done" : `+${18 - i} XP` }));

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
          goal={start || first ? null : { id: "x", line: "Your goal: 3 h 40 min of 6 h practised" }}
          nextDay={start ? "" : "12 cards and 2 tasks"}
        >
          {big && <Offer lead="Your three are done" name="Open today's chest" onClick={again} />}
          {(big || state === "end") && <Offer lead="Level 5 gives you one" name="Pick an emblem" onClick={again} />}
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
    case "pick-emblem":
      return <Again>{(again) => <PickStage kind="emblem" level={5} offers={EMBLEMS} onPick={pick} onKeep={again} />}</Again>;
    case "pick-perk":
      return <Again>{(again) => <PickStage kind="perk" level={3} offers={PERK_OFFERS} onPick={pick} onKeep={again} />}</Again>;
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
