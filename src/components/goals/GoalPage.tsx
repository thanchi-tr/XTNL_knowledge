"use client";

/**
 * One goal (/library/goals/[id]), by where it stands:
 *   SIZE       typed and never planned: the user's own steps, or the way to have it planned. Opening it calls nothing
 *   planning   the steps, ticking off as each Gemini call lands. Stopped, the user's own steps are the way out
 *   ASK        Gemini's questions, or the smaller goals it suggests instead
 *   CONFIRM    what it took the goal to be: theme, what you must be able to do, hours and weeks. One tap plans it
 *   READY      the milestone you are on, open; then the whole road, drawn (GoalRoad.tsx). A goal of the user's own has
 *              steps for milestones, no cards and no topics; with none written it is one practice, then the goal itself.
 *              Its words and steps can be changed until the last one is done
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { archiveGoal, changeOwnSteps, confirmGoal, markMilestone, openStage, pickGoal, reviseGoal, setMainGoal, triedTest, undoTriedTest, writeOwnSteps } from "@/app/actions/goals";
import type { GoalResult } from "@/lib/goal-plan-server";
import { GOALS_PATH, HOURS_MAX, STEP_WORDS, isOneStep, isRunning, kindLine, paceWords, type GoalPhase, type GoalView, type MilestoneView, type StageView, goalHref } from "@/lib/goal-view";
import { ownFormOf, type OwnForm } from "@/lib/goal-own";
import { comesWords, practiceMinutes, sessionOf, sessionWords, testEarned, type GoalDay } from "@/lib/goal-day";
import { headWords, paidIn, payBeforeLine, payLine, practisedShare, practisedWords, spanOf, triedWords } from "@/lib/goal-words";
import type { FindShow } from "@/lib/collection-types";
import { quietDay } from "@/lib/hard-day";
import type { CelebrationEvent } from "@/lib/celebration-types";
import { presentAll } from "@/components/celebrate/stage";
import { COLLECTION_PATH } from "@/components/shell/nav";
import { announce } from "@/lib/celebrate";
import { FindArt } from "@/components/reward/FindArt";
import { playSmall } from "@/components/reward/moments";
import { paidXp } from "@/components/reward/reward-words";
import { BODY_HOURS_MAX, isBody } from "@/lib/goal-plan";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { needsPeople } from "@/lib/mind-support";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import type { GoalPay } from "@/lib/reward-types";
import { GoalForm, type GoalDraft } from "./GoalForm";
import { GoalRoad, type RoadStop } from "./GoalRoad";
import { OwnGoalForm } from "./OwnGoalForm";
import { useFocusNext } from "@/components/library/focus";
import { useGoalRunner, type GoalRunner } from "./useGoalRunner";
import { forgetTyped, useTyped, writeTyped } from "./useTyped";

/** Where the goal's own form keeps what is typed in it. */
const wordsKey = (id: string) => `xtnl:goal:${id}:words`;

const draftOf = (g: GoalView): GoalDraft => ({ goal: g.goal, level: g.level, hoursPerWeek: g.hoursPerWeek ? String(g.hoursPerWeek) : "", weeks: g.weeks ? String(g.weeks) : "" });
/** Some milestone's cards were added, so they are in the reviews. */
const cardsLeft = (g: GoalView) => g.stages.some((s) => s.milestones?.some((m) => m.hasCards));
const plural = (n: number, one: string) => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;

/** How the goal stands in the day (null when that didn't load), and the main goal's own words. */
interface InDayProps {
  day: GoalDay | null;
  main: string | null;
}

/** The other goals that could be the main one, once this one is reached; null when that is not asked or didn't load. */
type Others = { id: string; goal: string }[] | null;

export function GoalPage({ goal, usd, day, main, others, canPlan = true, topic = null }: { goal: GoalView; usd: number; others?: Others; /** This server can plan a goal. */ canPlan?: boolean; /** Which shelf of the collection its finds come from, as a row. */ topic?: ReactNode } & InDayProps) {
  // Read from the address and not handed down by the page: on Back the page's old payload is drawn again.
  const planAsked = useSearchParams()?.get("plan") === "1";
  // A plan that stopped waits for a tap; any other unfinished one carries on by itself. One that was never begun starts
  // only when that was asked for (?plan=1), or when its first step is already running in another tab.
  const auto = isRunning(goal.phase) && !goal.error && !goal.archived && (goal.phase !== "SIZE" || planAsked || goal.busy);
  const runner = useGoalRunner(goal.id, auto);
  // Cards another tab, or this page before a reload, is still having written: look again until they are in.
  const router = useRouter();
  const elsewhere = goal.phase === "READY" && goal.busy && !runner.running;
  useEffect(() => {
    if (!elsewhere) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [elsewhere, router]);
  // The step or milestone changed and took the button that changed it along: the keyboard starts again at the goal's name.
  const lead = useRef<HTMLHeadingElement | null>(null);
  const unbegun = goal.phase === "SIZE" && !auto && !goal.error && !runner.began && !runner.error;
  const [changing, setChanging] = useSwap("goal-change", "goal-own");
  const form = goal.archived || goal.finished || goal.phase !== "READY" ? null : ownFormOf(goal);
  const place = goal.archived ? "away" : `${goal.phase}:${goal.stages.flatMap((s) => s.milestones ?? []).find((m) => m.state === "now")?.key ?? ""}`;
  const wasAt = useRef(place);
  useEffect(() => {
    if (wasAt.current === place) return;
    wasAt.current = place;
    if (!document.activeElement || document.activeElement === document.body) lead.current?.focus();
  }, [place]);
  if (changing && form) return <ChangeSteps goal={goal} form={form} onClose={() => setChanging(false)} />;
  return (
    <>
      <header>
        <h2 className="gl-lead" ref={lead} tabIndex={-1}>
          {goal.goal}
        </h2>
        {goal.size?.status === "OK" && <p className="gl-meta" style={{ marginTop: 6 }}>{kindLine(goal.size)}</p>}
      </header>
      {goal.archived ? <PutAway goal={goal} /> : unbegun ? <Unbegun goal={goal} runner={runner} canPlan={canPlan} /> : isRunning(goal.phase) ? <Planning goal={goal} runner={runner} /> : goal.phase === "ASK" ? <Ask goal={goal} runner={runner} /> : goal.phase === "CONFIRM" ? <Confirm goal={goal} runner={runner} main={main} /> : <Ready goal={goal} runner={runner} day={day} main={main} others={others ?? null} />}
      {!goal.archived && goal.phase === "READY" && topic}
      {!goal.archived && <Foot goal={goal} usd={usd} onChange={form ? () => setChanging(true) : undefined} />}
    </>
  );
}

/** A form in place of what was there: focus goes to the form, and back to the button (`opener`) when it closes. */
function useSwap(opener: string, form = "goal-form"): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  const focusNext = useFocusNext();
  return [
    on,
    (next) => {
      setOn(next);
      focusNext(next ? form : opener);
    },
  ];
}

/** One save at a time, its error said beside it. */
function useSave() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(work: () => Promise<GoalResult<unknown>>): Promise<boolean> {
    setSaving(true);
    setError(null);
    const r = await work().catch((): GoalResult => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setSaving(false);
    if (!r.ok) setError(r.error);
    return r.ok;
  }
  return { saving, error, save };
}
/** A milestone's mark, with the moments it plays: a passed test's, once, and a new level. */
async function marked(goalId: string, key: string, what: "passed" | "known" | "undo"): Promise<GoalResult<{ celebrations: CelebrationEvent[]; pay?: GoalPay | null; tick?: number }>> {
  const r = await markMilestone(goalId, key, what);
  if (r.ok) {
    presentAll(r.value.celebrations);
    playSmall(r.value.celebrations);
  }
  return r;
}
const Err = ({ text }: { text: string | null }) =>
  text ? (
    <p className="gl-err" role="alert">
      {text}
    </p>
  ) : null;

// ─── The user's own steps ───────────────────────────────────────────────────

/** The form of the user's own steps, for a goal that has no plan. Saved, its practice is in the day, so Now comes next; beside another main goal it stays here. */
function OwnSteps({ goal, onPlan, onClose }: { goal: GoalView; onPlan?: (goal: string) => void; onClose?: () => void }) {
  const router = useRouter();
  return (
    <OwnGoalForm
      initial={{ goal: goal.goal }}
      keep={`xtnl:goal:${goal.id}:own`}
      onSubmit={async (d) => {
        const r = await writeOwnSteps(goal.id, d);
        if (!r.ok) return r.error;
        // Straight after a server action a push can be lost to the refresh it brings.
        if (r.value.main) setTimeout(() => router.push("/now"), 0);
        return null;
      }}
      onPlan={onPlan}
      onCancel={onClose}
    />
  );
}

/** The same form over a goal that has started. It is saved over what it opened with, never over a change made since. */
function ChangeSteps({ goal, form, onClose }: { goal: GoalView; form: OwnForm; onClose: () => void }) {
  const [was] = useState(form);
  return (
    <OwnGoalForm
      initial={was}
      keep={`xtnl:goal:${goal.id}:change`}
      submitLabel="Save"
      stepsHint={`${goal.milestonesDone > 0 ? "Steps you have done stay first, as they are. " : ""}What you have practised counts for the step you are on.`}
      onSubmit={async (d) => {
        const r = await changeOwnSteps(goal.id, d, was);
        if (!r.ok) return r.error;
        onClose();
        return null;
      }}
      onCancel={onClose}
    />
  );
}

/** Typed and saved, never planned: the same two ways as a new goal has. */
function Unbegun({ goal, runner, canPlan }: { goal: GoalView; runner: GoalRunner; canPlan: boolean }) {
  /** The goal's words as the own form had them, once planning is chosen. */
  const [plan, setPlan] = useState<string | null>(null);
  const focusNext = useFocusNext();
  if (plan !== null)
    return (
      <Reword
        goal={goal}
        words={plan || goal.goal}
        runner={runner}
        submitLabel="Plan it"
        onClose={() => {
          setPlan(null);
          focusNext("goal-plan-it");
        }}
      />
    );
  return (
    <section className="gl-form" aria-label="Its steps">
      <p className="gl-text">This goal has no steps yet.</p>
      <OwnSteps
        goal={goal}
        onPlan={
          canPlan
            ? (words) => {
                forgetTyped(wordsKey(goal.id), "goal");
                setPlan(words);
                focusNext("goal-form");
              }
            : undefined
        }
      />
    </section>
  );
}

const OwnWay = ({ onOpen, disabled }: { onOpen: () => void; disabled?: boolean }) => (
  <Button variant="quiet" data-focus="goal-own-way" disabled={disabled} onClick={onOpen}>
    Use my own steps
  </Button>
);

// ─── Planning ───────────────────────────────────────────────────────────────

function Planning({ goal, runner }: { goal: GoalView; runner: GoalRunner }) {
  const all: GoalPhase[] = goal.phase === "SIZE" ? ["SIZE"] : goal.stages.length === 1 || (goal.planning ?? 0) > 0 ? ["OUTLINE", "LADDER", "LINKS"] : ["STAGES", "OUTLINE", "LADDER", "LINKS"];
  const at = all.indexOf(goal.phase);
  const error = runner.running ? null : (runner.error ?? goal.error);
  const [rewording, setRewording] = useSwap("goal-reword");
  const [writing, setWriting] = useSwap("goal-own-way", "goal-own");
  // A later stage has milestones passed before it: those stay as they were planned.
  const first = (goal.planning ?? 0) === 0;
  if (writing && first && error) return <OwnSteps goal={goal} onClose={() => setWriting(false)} />;
  if (rewording && goal.phase === "SIZE" && !runner.running) return <Reword goal={goal} runner={runner} submitLabel="Plan it" onClose={() => setRewording(false)} />;
  return (
    <section aria-label="Planning" aria-busy={runner.running}>
      <p className="gl-text" role="status">
        {error
          ? "The planning stopped."
          : goal.phase === "SIZE"
            ? "Reading your goal. A few seconds."
            : `Planning ${goal.stages.length > 1 && goal.planning !== null ? `stage ${goal.planning + 1}` : "your goal"}. This takes two or three minutes. If you leave, it carries on when you come back.`}
      </p>
      {all.length > 1 && (
        <ol className="gl-steps">
          {all.map((p, i) => (
            <li key={p} data-s={i < at ? "done" : i === at ? (error ? "stopped" : "now") : "next"}>
              {STEP_WORDS[p]}
            </li>
          ))}
        </ol>
      )}
      {error && (
        <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
          <Err text={error} />
          <div className="gl-acts">
            <Button variant="primary" onClick={() => void runner.run()}>
              Try again
            </Button>
            {goal.phase === "SIZE" && (
              <Button variant="quiet" data-focus="goal-reword" onClick={() => setRewording(true)}>
                Reword the goal
              </Button>
            )}
            {first && <OwnWay onOpen={() => setWriting(true)} />}
          </div>
        </div>
      )}
    </section>
  );
}

/** The goal's own form again; it is read anew when its words changed. `words`: its goal as it was just typed elsewhere. */
function Reword({ goal, words, runner, submitLabel, onClose }: { goal: GoalView; words?: string; runner: GoalRunner; submitLabel: string; onClose: () => void }) {
  return (
    <GoalForm
      initial={{ ...draftOf(goal), ...(words ? { goal: words } : {}) }}
      keep={wordsKey(goal.id)}
      submitLabel={submitLabel}
      onSubmit={async (d) => {
        const r = await reviseGoal(goal.id, d);
        if (!r.ok) return r.error;
        onClose();
        void runner.run();
        return null;
      }}
      onCancel={onClose}
    />
  );
}

// ─── A question back ────────────────────────────────────────────────────────

function Ask({ goal, runner }: { goal: GoalView; runner: GoalRunner }) {
  const size = goal.size;
  // Kept by the question's own words: when Gemini asks something else, an old answer has no place to go.
  const typed = useTyped(`xtnl:goal:${goal.id}:answers`, {});
  const answers = (size?.lines ?? []).map((l) => typed.v[l.text] ?? "");
  // The questions answered in the box: "Java" on the way to "JavaScript" is still being typed, not the option of that name.
  const [inBox, setInBox] = useState<Record<string, boolean>>({});
  const answer = (q: string, a: string, box: boolean) => {
    typed.set(q, a);
    setInBox((x) => ({ ...x, [q]: box }));
  };
  const [rewording, setRewording] = useSwap("goal-reword");
  const [writing, setWriting] = useSwap("goal-own-way", "goal-own");
  const { saving, error, save } = useSave();
  if (!size) return null;
  const then = async (work: () => Promise<GoalResult>, picked = false) => {
    if (!(await save(work))) return;
    typed.clear();
    // Another goal now: words kept for the one before it go too.
    if (picked) writeTyped(wordsKey(goal.id), {}, {});
    void runner.run();
  };
  if (rewording) return <Reword goal={goal} runner={runner} submitLabel="Plan it" onClose={() => setRewording(false)} />;
  if (writing) return <OwnSteps goal={goal} onClose={() => setWriting(false)} />;
  const asks = size.status === "ASK";
  const heavy = asks && needsPeople(answers.join("\n"));
  return (
    <section className="gl-form" aria-label={asks ? "Questions" : "Suggested goals"}>
      <p className="gl-text">
        {asks
          ? "Your answer changes what the first weeks teach."
          : size.status === "SPLIT"
            ? "This is more than one goal. Pick the one to plan now. The others are kept in your goals for later."
            : "Study alone can't deliver this. These learning goals would help with it."}
      </p>
      {size.lines.map((l, i) =>
        asks ? (
          <fieldset key={l.text} className="gl-field" style={{ border: 0, margin: 0, padding: 0 }}>
            <legend className="gl-label" style={{ padding: 0, marginBottom: 8 }}>
              {l.text}
            </legend>
            {l.options.length > 0 && (
              <div className="gl-opts">
                {l.options.map((o) => (
                  <button key={o} type="button" className="gl-opt" aria-pressed={answers[i] === o && !inBox[l.text]} onClick={() => answer(l.text, o, false)}>
                    {o}
                  </button>
                ))}
              </div>
            )}
            <input
              className="input"
              aria-label={`Your own answer: ${l.text}`}
              placeholder={l.options.length ? "Or in your own words" : "Your answer"}
              maxLength={300}
              value={l.options.includes(answers[i]) && !inBox[l.text] ? "" : answers[i]}
              onChange={(e) => answer(l.text, e.target.value, true)}
            />
          </fieldset>
        ) : (
          <button key={l.text} type="button" className="gl-row" style={{ textAlign: "left", border: 0, background: "var(--tonal)", margin: 0, padding: 16, cursor: "pointer" }} disabled={saving} onClick={() => void then(() => pickGoal(goal.id, i), true)}>
            <b>{l.text}</b>
          </button>
        )
      )}
      {heavy && (
        <>
          <People />
          <p className="gl-meta">{PEOPLE_KEPT}</p>
        </>
      )}
      <Err text={error ?? runner.error} />
      <div className="gl-acts">
        {asks && !heavy && (
          <Button variant="primary" size="lg" disabled={saving || size.lines.some((_, i) => !answers[i].trim())} onClick={() => void then(() => reviseGoal(goal.id, draftOf(goal), size.lines.map((l, i) => ({ q: l.text, a: answers[i] }))))}>
            Carry on
          </Button>
        )}
        <Button variant="quiet" data-focus="goal-reword" onClick={() => setRewording(true)} disabled={saving}>
          Reword the goal
        </Button>
        <OwnWay onOpen={() => setWriting(true)} disabled={saving} />
      </div>
    </section>
  );
}

// ─── Is this what you meant? ────────────────────────────────────────────────

function timeWords(g: GoalView): string {
  const s = g.size!;
  const t = g.time;
  const hours = `${plural(s.sizeHours, "hour")} in all`;
  if (!t || t.weeks === null) return `${hours}.`;
  const at = `about ${plural(t.weeks, "week")} at ${plural(g.pace!, "hour")} a week`;
  const slow = isBody(s) && (g.hoursPerWeek ?? 0) > BODY_HOURS_MAX ? " Your body needs the days between, so more hours would not make it quicker." : "";
  if (t.verdict !== "TOO_TIGHT") return `${hours}: ${at}.${slow}`;
  const fits = !isBody(s) && t.hoursNeeded !== null && t.hoursNeeded <= HOURS_MAX / 2;
  return `${hours}: ${at}, more than the ${g.weeks} you have.${slow} ${fits ? `${t.hoursNeeded} hours a week would fit.` : "Give it more weeks, or choose a smaller goal."}`;
}

function Confirm({ goal, runner, main }: { goal: GoalView; runner: GoalRunner; main: string | null }) {
  const s = goal.size;
  const [changing, setChanging] = useSwap("goal-reword");
  // Kept by the goal's own words: a topic typed for one goal never names the cards of the goal it is changed to.
  const typed = useTyped(`xtnl:goal:${goal.id}:field`, { [goal.goal]: goal.fieldName });
  const field = typed.v[goal.goal] ?? goal.fieldName;
  const { saving, error, save } = useSave();
  if (!s) return null;
  if (changing) return <Reword goal={goal} runner={runner} submitLabel="Save" onClose={() => setChanging(false)} />;
  return (
    <section className="gl-form" aria-label="What this goal takes">
      <p className="gl-text">{timeWords(goal)}</p>
      <div className="gl-part">
        <h2 className="gl-h">You will be able to</h2>
        <ul className="gl-bul">
          {s.mustDo.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
      <div className="gl-part">
        <h2 className="gl-h">{s.execution ? "It takes practice, not only facts" : "It takes understanding, not a practised skill"}</h2>
        {s.executionWhy && <p className="gl-text">{s.executionWhy.charAt(0).toUpperCase() + s.executionWhy.slice(1)}</p>}
      </div>
      <div className="gl-part">
        <h2 className="gl-h">You are done when</h2>
        <p className="gl-text">{s.finishTask}</p>
        {s.finishPass && <p className="gl-meta">Passed: {s.finishPass}</p>}
      </div>
      {s.assumed.length > 0 && (
        <div className="gl-part">
          <h2 className="gl-h">Taken for granted</h2>
          <ul className="gl-bul">
            {s.assumed.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="gl-field">
        <label className="gl-label" htmlFor="gl-topic">
          Keep its cards under
        </label>
        <input id="gl-topic" className="input" maxLength={80} value={field} onChange={(e) => typed.set(goal.goal, e.target.value)} />
      </div>
      <Err text={error} />
      <div className="gl-acts">
        <Button
          variant="primary"
          size="lg"
          disabled={saving || !field.trim()}
          onClick={() =>
            void save(() => confirmGoal(goal.id, field)).then((ok) => {
              if (!ok) return;
              typed.clear();
              void runner.run();
            })
          }
        >
          Plan the milestones
        </Button>
        <Button variant="quiet" data-focus="goal-reword" onClick={() => setChanging(true)} disabled={saving}>
          Change the goal
        </Button>
      </div>
      {!main && <p className="gl-meta">Its practice joins your day when the plan is ready.</p>}
    </section>
  );
}

// ─── The plan ───────────────────────────────────────────────────────────────

/** After a reached goal: the next one to put in the day, or the way to a new one. */
function ChooseNext({ others }: { others: NonNullable<Others> }) {
  const router = useRouter();
  const { saving, error, save } = useSave();
  if (others.length === 0) {
    return (
      <div className="gl-acts">
        <Button variant="secondary" href={GOALS_PATH}>
          Set your next goal
        </Button>
      </div>
    );
  }
  return (
    <div className="gl-part" role="group" aria-labelledby="gl-next">
      <p className="gl-h" id="gl-next">
        Choose your next main goal
      </p>
      <div className="gl-opts">
        {others.map((g) => (
          <button
            key={g.id}
            type="button"
            className="gl-opt"
            disabled={saving}
            onClick={() =>
              void save(() => setMainGoal(g.id, true)).then((ok) => {
                // Straight after a server action a push can be lost to the refresh it brings.
                if (ok) setTimeout(() => router.push(goalHref(g.id)), 0);
              })
            }
          >
            {g.goal}
          </button>
        ))}
      </div>
      <Err text={error} />
    </div>
  );
}

function Ready({ goal, runner, day, main, others }: { goal: GoalView; runner: GoalRunner; others: Others } & InDayProps) {
  const { saving, error, save } = useSave();
  const si = goal.stages.findIndex((s) => s.state === "now");
  const now = goal.stages[si]?.milestones?.find((m) => m.state === "now") ?? null;
  const many = goal.stages.length > 1;
  // Its one step is the goal itself: a list of it would say the goal again.
  const single = isOneStep(goal);
  const only = single && goal.finished ? goal.stages[0].milestones![0] : null;
  const [just, setJust] = useState<Just | null>(null);
  const taken = () => setJust(null);
  const focusNext = useFocusNext();
  return (
    <>
      {just && !goal.finished && (
        <section aria-label={just.undo ? "Your try" : "Just passed"} tabIndex={just.undo ? -1 : undefined} data-focus={just.undo ? "goal-tried" : undefined}>
          <p className="gl-text">{just.title}</p>
          <Paid lines={just.paid} />
          {just.find && <Found show={just.find} />}
          {just.undo && (
            <>
              <Err text={error} />
              <div className="gl-acts">
                <Button variant="quiet" disabled={saving} onClick={() => void save(just.undo!).then((ok) => {
                  if (!ok) return;
                  focusNext("goal-try");
                  taken();
                })}>
                  Undo
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      {goal.finished && (
        <section className="gl-card" aria-label="Done">
          <h2>Goal reached</h2>
          {just && <Paid lines={just.paid} />}
          {just?.find && <Found show={just.find} />}
          <p className="gl-text">{single ? "You did what you set out to do." : goal.own ? "Every step is done." : "Every milestone is passed."}{cardsLeft(goal) && " Its cards stay in your reviews."}</p>
          {others && <ChooseNext others={others} />}
          {only && <TakeBack goalId={goal.id} m={only} onTaken={taken} />}
        </section>
      )}
      {now && <Current key={now.key} goal={goal} m={now} stage={many ? si : null} count={goal.stages[si].milestones!.length} runner={runner} day={day} main={main} onJust={(j) => {
        // The button that was tapped is gone, and what came of it stands above the card.
        if (j.undo) focusNext("goal-tried");
        setJust(j.paid.length > 0 || j.find ? j : null);
      }} />}
      {goal.nextStage !== null && (
        <section className="gl-card" aria-label="Next stage">
          <p className="gl-h">
            Stage {goal.nextStage + 1} of {goal.stages.length}
          </p>
          <h2>{goal.stages[goal.nextStage].name}</h2>
          <p className="gl-text">Its milestones are planned now, on top of everything you have learned.</p>
          <Err text={error ?? runner.error} />
          <div className="gl-acts">
            <Button
              variant="primary"
              size="lg"
              disabled={saving}
              onClick={() =>
                void save(() => openStage(goal.id)).then((ok) => {
                  if (ok) void runner.run();
                })
              }
            >
              Plan stage {goal.nextStage + 1}
            </Button>
          </div>
        </section>
      )}
      {!single && (
        <section aria-labelledby="gl-road">
          <h2 className="gl-h" id="gl-road">
            {many ? `The whole road: ${plural(goal.stages.length, "stage")}` : `The whole road: ${plural(goal.stages[0]?.milestones?.length ?? 0, goal.own ? "step" : "milestone")}`}
          </h2>
          <GoalRoad
            labelledBy="gl-road"
            stops={goal.stages.flatMap((s, i) => stopsOf(s, i + 1, goal, taken))}
            goal={goal.goal}
            lastIsGoal={goal.own !== null}
            goalUnder={goal.unplanned > 0 ? `${plural(goal.unplanned, "hour")} more come after these stages.` : undefined}
            share={now ? shareOf(now, day) : 0}
          />
        </section>
      )}
    </>
  );
}

/**
 * What was just done here, until the page is left. A step passed: what it paid, its test's own tick and then the milestone, and
 * the object it gave. Or its test tried and not passed: what that paid, when it comes back, and the way to take it back.
 */
interface Just {
  title: string;
  /** A line each. */
  paid: string[];
  find?: FindShow;
  undo?: () => Promise<GoalResult>;
}

/** The object a step gave, with the way to its shelf. */
const Found = ({ show }: { show: FindShow }) => (
  <Link className="gl-find" href={COLLECTION_PATH} prefetch={false}>
    <FindArt show={show} size={72} />
    <span>
      <span className="gl-find-t">{show.title}</span>
      {show.sub && <span className="gl-meta">{show.sub}</span>}
    </span>
    <Icon name="chev" size={16} />
  </Link>
);

const STATE_WORDS = { done: "Done", now: "You are here", later: "" } as const;

/** "+80 XP" in its own colour, then the MP; any other line is quiet. */
const Paid = ({ lines }: { lines: readonly string[] }) =>
  lines.map((text) => {
    const [first, ...rest] = text.split(", ");
    return text.startsWith("+") ? <p key={text} className="gl-paid">{first.endsWith("XP") ? <b>{first}</b> : first}{rest.map((x) => `, ${x}`)}</p> : <p key={text} className="gl-meta">{text}</p>;
  });

/** How far the milestone under way is: its practice, or its cards when it asks for no practice. */
const shareOf = (m: MilestoneView, day: GoalDay | null): number => practisedShare({ practised: day?.practised ?? 0, needed: practiceMinutes(m) }) ?? (m.added > 0 ? m.learned / m.added : 0);

/** A stage's stops: its milestones, or the stage itself until they are planned. The one under way is open above, so here it is only named. */
function stopsOf(s: StageView, n: number, goal: GoalView, onTaken: () => void): RoadStop[] {
  const uses = s.uses.length > 0 ? `Uses ${s.uses.map((u) => `stage ${u.stage} (${u.what})`).join(", ")}` : "";
  const takes = [plural(s.hours, "hour"), s.weeks].filter(Boolean).join(" · ");
  const own = goal.own !== null;
  if (!s.milestones) {
    return [
      {
        key: `s${n}`,
        name: s.name,
        state: s.state,
        under: [`Stage ${n}`, STATE_WORDS[s.state], takes].filter(Boolean).join(" · "),
        inside: (
          <>
            {uses && <p className="gl-meta">{uses}</p>}
            <p className="gl-text">{s.teaches.join(", ")}. Its milestones are planned when you reach it.</p>
          </>
        ),
      },
    ];
  }
  const stage = goal.stages.length > 1 ? { title: `Stage ${n}: ${s.name}`, under: [takes, uses].filter(Boolean).join(". ") } : undefined;
  return s.milestones.map((m) => ({
    key: m.key,
    name: m.name,
    state: m.state,
    under: underOf(m, own),
    stage,
    inside:
      m.state === "now" ? undefined : (
        <>
          {own ? <OwnInside m={m} /> : <Inside m={m} />}
          {m.state === "done" && <TakeBack goalId={goal.id} m={m} onTaken={onTaken} />}
        </>
      ),
  }));
}

/** The line under a milestone's name: its hours, weeks and cards; a step of the user's own has only its practice. */
function underOf(m: MilestoneView, own: boolean): string {
  const parts = own
    ? [STATE_WORDS[m.state], spanOf(practiceMinutes(m.state === "done" ? { practice: m.practice } : m))]
    : [m.skipped ? "Already known" : STATE_WORDS[m.state], plural(m.hours, "hour"), m.weeks, m.skipped ? null : m.hasCards ? plural(m.added, "card") : m.state === "done" ? "No cards" : m.planned > 0 ? plural(m.planned, "card") : null];
  return parts.filter(Boolean).join(" · ");
}

function TakeBack({ goalId, m, onTaken }: { goalId: string; m: MilestoneView; onTaken: () => void }) {
  const { saving, error, save } = useSave();
  return (
    <div className="gl-part">
      <Err text={error} />
      <div className="gl-acts">
        <Button variant="quiet" disabled={saving} onClick={() => void save(() => marked(goalId, m.key, "undo")).then((ok) => ok && onTaken())}>
          Not done after all
        </Button>
      </div>
    </div>
  );
}

/** A practice written week by week reads as a list, not one long line. */
function Task({ text }: { text: string }) {
  const parts = text.split(/\s+(?=(?:Week|Session|Day) \d+[^.:]{0,24}:)/);
  if (parts.length < 3) return <p className="gl-text">{text}</p>;
  const weeks = parts.filter((p) => /^(Week|Session|Day) \d/.test(p));
  return (
    <>
      {parts.length > weeks.length && <p className="gl-text">{parts.filter((p) => !weeks.includes(p)).join(" ")}</p>}
      <ul className="gl-bul">
        {weeks.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </>
  );
}

/** A step of the user's own: what is done each time, then the step itself. */
function OwnInside({ m }: { m: MilestoneView }) {
  return (
    <>
      {m.practice.task && (
        <div className="gl-part">
          <h4 className="gl-h">Each time</h4>
          <p className="gl-text">{m.practice.task}</p>
        </div>
      )}
      {m.state !== "done" && (
        <div className="gl-part">
          <h4 className="gl-h">The test</h4>
          <p className="gl-text">
            {m.test.task} It comes after {spanOf(practiceMinutes(m))} of practice, or as soon as you can do it.
          </p>
        </div>
      )}
    </>
  );
}

/** What a milestone builds on, teaches, has you practise, and how it is tested. */
function Inside({ m }: { m: MilestoneView }) {
  return (
    <>
      {m.buildsOn.length > 0 && <p className="gl-meta">Builds on {m.buildsOn.join(", ")}</p>}
      {m.topics.length > 0 && (
        <ul className="gl-topics" aria-label="Topics">
          {m.topics.map((t) => (
            <li key={t.id}>
              <details className="gl-topic">
                <summary>
                  {t.name}
                  <Icon name="chev" />
                </summary>
                {t.needs.length > 0 && (
                  <p className="gl-meta" style={{ marginBottom: 8 }}>
                    First: {t.needs.map((n) => `${n.item} (${n.topic})`).join(", ")}
                  </p>
                )}
                <dl className="gl-items">
                  {t.items.map((x) => (
                    <div key={x.name}>
                      <dt>{x.name}</dt>
                      {x.fact && <dd>{x.fact}</dd>}
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          ))}
        </ul>
      )}
      <div className="gl-part">
        <h4 className="gl-h">Practise, {m.less && m.state !== "done" ? spanOf(practiceMinutes(m)) : plural(m.practice.hours, "hour")}</h4>
        <Task text={m.practice.task} />
        {m.practice.check && <p className="gl-meta">Right when: {m.practice.check}</p>}
      </div>
      <div className="gl-part">
        <h4 className="gl-h">Test</h4>
        <p className="gl-text">{m.test.task}</p>
        {m.test.pass && <p className="gl-meta">Passed: {m.test.pass}</p>}
      </div>
    </>
  );
}

/** The main goal's practice in the day, or the tap that makes this the main goal. */
function InDay({ goal, m, day, main }: { goal: GoalView; m: MilestoneView } & InDayProps) {
  const { saving, error, save } = useSave();
  const words = sessionWords(sessionOf(goal, m));
  const all = practiceMinutes(m);
  const said = day && practisedWords({ practised: day.practised, needed: all });
  if (!goal.main) {
    return (
      <div className="gl-part">
        <div className="gl-acts">
          <Button variant={goal.own ? "primary" : "secondary"} disabled={saving} onClick={() => void save(() => setMainGoal(goal.id, true))}>
            Make it my main goal
          </Button>
        </div>
        <p className="gl-meta">
          Puts its practice on Today, {words}
          {main ? `, in place of “${main}”.` : "."}
        </p>
        {goal.head && <p className="gl-meta">{headWords(goal.head)}</p>}
        <Err text={error} />
      </div>
    );
  }
  return (
    <div className="gl-part">
      <p className="gl-h">Your main goal, {words}</p>
      {goal.head && <p className="gl-meta gl-ease">{headWords(goal.head)}</p>}
      {day && (
        <>
          {all > 0 && <Meter value={Math.min(1, day.practised / all)} thin label="Practised" valueText={said ?? `${spanOf(all)}, done`} />}
          <p className="gl-meta">
            {said ? `${said}. ` : all > 0 ? "The hours are in. " : ""}
            {day.practice ? `The practice ${comesWords(day.practice, day.today)}.` : "The practice is not in your day."}{" "}
            {day.test ? `The test ${comesWords(day.test, day.today)}: ticking it ${goal.own ? "means you did it" : "passes this milestone"}.` : testEarned(m, day.practised) ? "The test comes next." : day.practice && `The test joins it when ${[said && "the hours are in", m.hasCards && "the cards are learned"].filter(Boolean).join(" and ")}.`}
          </p>
          {/* A goal of the user's own has no cards to begin with: the practice itself is what to do now. */}
          {goal.own && !day.test && day.practice !== null && day.practice <= day.today && (
            <div className="gl-acts" style={{ marginTop: 8 }}>
              <Button variant="primary" size="lg" href="/now">
                Go to Now
              </Button>
            </div>
          )}
          {!day.practice && (
            <div className="gl-acts">
              <Button variant="secondary" disabled={saving} onClick={() => void save(() => setMainGoal(goal.id, true))}>
                Put it on Today
              </Button>
            </div>
          )}
        </>
      )}
      <Err text={error} />
    </div>
  );
}

function Current({ goal, m, stage, count, runner, day, main, onJust }: { goal: GoalView; m: MilestoneView; stage: number | null; count: number; runner: GoalRunner; onJust: (just: Just) => void } & InDayProps) {
  const { saving, error, save } = useSave();
  const [added, setAdded] = useState<number | null>(null);
  const n = Number(m.key.split(".")[1]) + 1;
  const writing = runner.running || goal.busy;
  const busy = saving || writing;
  const single = isOneStep(goal);
  const part = goal.own ? "step" : "milestone";
  const paysWords = payBeforeLine(day?.pays) ?? (day?.paidBefore ? `This ${part} was paid before, so passing it pays no extra.` : null);
  // Its test stands in the day and is due: it can be tried and not passed.
  const due = goal.main && day !== null && day.test !== null && day.test <= day.today;
  async function tried() {
    const was: { now?: Just } = {};
    const ok = await save(async () => {
      const r = await triedTest(goal.id, m.key);
      if (!r.ok) return r;
      presentAll(r.value.celebrations);
      playSmall(r.value.celebrations);
      const words = triedWords(r.value);
      const { undo } = r.value;
      was.now = { title: words.title, paid: [...(words.earned && !quietDay() ? [words.earned] : []), ...words.lines], undo: () => undoTriedTest(goal.id, m.key, undo) };
      return r;
    });
    if (!ok || !was.now) return;
    onJust(was.now);
    // The button that was tapped is gone with it.
    announce(`${was.now.title}. ${was.now.paid.join(". ")}`);
  }
  async function pass() {
    let paid: string[] = [];
    let find: FindShow | undefined;
    const ok = await save(async () => {
      const r = await marked(goal.id, m.key, "passed");
      // Its moment plays once ever, so a second pass that pays is told by the answer itself.
      if (r.ok && !quietDay()) find = r.value.pay?.find;
      if (r.ok) paid = [r.value.tick ? `Test, ${paidXp(r.value.tick)}` : null, payLine(r.value.pay) ?? paidIn(r.value.celebrations)].filter((x) => x !== null);
      return r;
    });
    if (ok) onJust({ title: goal.own ? `Step ${n} of ${count} done` : `Milestone ${n} of ${count} passed`, paid, ...(find ? { find } : {}) });
  }
  return (
    <section className="gl-card" aria-labelledby="gl-now">
      <div className="gl-part">
        {!single && (
          <p className="gl-h">
            {stage !== null ? `Stage ${stage + 1}, ${part}` : part.charAt(0).toUpperCase() + part.slice(1)} {n} of {count}
            {m.weeks && ` · ${m.weeks}`}
          </p>
        )}
        {/* With one step the page's own title is its name: the practice is what there is to say. */}
        <h2 id="gl-now">{single ? "Your practice" : m.name}</h2>
        {paysWords && <p className="gl-meta">{paysWords}</p>}
      </div>
      {m.hasCards ? (
        <div className="gl-part">
          <Meter value={m.added ? m.learned / m.added : 0} thin label="Cards learned" valueText={`${m.learned} of ${m.added}`} />
          <p className="gl-meta" role="status">
            {added !== null && `${plural(added, "card")} added, ${paceWords(added, m.hours, goal.pace)}. `}
            {m.learned} of {plural(m.added, "card")} learned
          </p>
          {m.learned < m.added && (
            <div className="gl-acts" style={{ marginTop: 12 }}>
              <Button variant="primary" size="lg" href="/review">
                Review
              </Button>
            </div>
          )}
        </div>
      ) : m.planned === 0 ? null : (
        <div className="gl-acts">
          <Button variant="primary" size="lg" disabled={busy} onClick={() => void runner.run(m.key).then(setAdded)}>
            {writing ? "Writing the cards" : `Add its ${m.planned} cards`}
          </Button>
          <span className="gl-meta">{writing ? "About half a minute" : paceWords(m.planned, m.hours, goal.pace)}</span>
        </div>
      )}
      <InDay goal={goal} m={m} day={day} main={main} />
      {goal.own ? <OwnInside m={m} /> : <Inside m={m} />}
      <Err text={error ?? runner.error} />
      <div className="gl-acts">
        <Button variant={goal.own ? (day?.test ? "primary" : "secondary") : m.hasCards && m.learned >= m.added ? "primary" : "secondary"} disabled={busy} onClick={() => void pass()}>
          {goal.own ? "I can do this now" : "I passed the test"}
        </Button>
        {due && (
          <Button variant="quiet" data-focus="goal-try" disabled={busy} onClick={() => void tried()}>
            I tried, not yet
          </Button>
        )}
        {!goal.own && !m.hasCards && (
          <Button variant="quiet" disabled={busy} onClick={() => void save(() => marked(goal.id, m.key, "known"))}>
            I know this already
          </Button>
        )}
      </div>
    </section>
  );
}

// ─── Away and back ──────────────────────────────────────────────────────────

function PutAway({ goal }: { goal: GoalView }) {
  const { saving, error, save } = useSave();
  return (
    <section className="gl-form">
      <p className="gl-text">This goal is put away.{cardsLeft(goal) && " Its cards are still in your reviews."}</p>
      <Err text={error} />
      <div className="gl-acts">
        <Button variant="primary" disabled={saving} onClick={() => void save(() => archiveGoal(goal.id, false))}>
          Bring it back
        </Button>
      </div>
    </section>
  );
}

/** `onChange`: opens the form of its steps; absent when they can't be changed. */
function Foot({ goal, usd, onChange }: { goal: GoalView; usd: number; onChange?: () => void }) {
  const { saving, error, save } = useSave();
  return (
    <footer className="gl-part">
      {usd > 0 && <p className="gl-meta">Planned by Gemini, so check anything that matters. About US${usd < 0.01 ? "0.01" : usd.toFixed(2)} so far.</p>}
      <Err text={error} />
      <div className="gl-acts" style={{ marginLeft: -12 }}>
        {onChange && (
          <Button variant="quiet" data-focus="goal-change" disabled={saving} onClick={onChange}>
            Change the steps
          </Button>
        )}
        {goal.main && !goal.finished && (
          <Button variant="quiet" disabled={saving} onClick={() => void save(() => setMainGoal(goal.id, false))}>
            Take it out of my day
          </Button>
        )}
        <Button variant="quiet" disabled={saving} onClick={() => void save(() => archiveGoal(goal.id, true))}>
          Put this goal away
        </Button>
      </div>
    </footer>
  );
}
