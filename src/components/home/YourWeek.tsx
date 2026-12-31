/**
 * "Your week" (/today/week): one week on one page (week-view.ts says everything on it).
 *
 *   <YourWeek view={view}/>        the page
 *   <WeekStep view={view}/>        the guided run's first step: the same sentence, days and facts
 *   <WeekLoadingShape/>            the page's places while it loads
 *
 * One column on a phone; from 760 px of page two, with what is written and what was done on the left. A list of the
 * same facts stands behind each picture. Nothing in it moves.
 */
import "@/components/reward/reward.css";
import "@/components/mind/people.css";
import "./your-week.css";
import Link from "next/link";
import type { ReactNode } from "react";
import type { saveWeekNote } from "@/app/actions/rituals";
import { GOALS_PATH } from "@/lib/goal-view";
import { daysBetween, weekKeyOf, weekdayOf, type DayKey } from "@/lib/life-day";
import type { MindDay } from "@/lib/mind";
import type { DaysView, WeekDays } from "@/lib/reward-types";
import { HARD_QUESTION_NOTE, WEEK_PATH, dayAreaOf, weekNoteKey, type WeekFact, type WeekGoal, type WeekView } from "@/lib/week-view";
import { DAY_NAMES, medalName, weekWords } from "@/components/reward/reward-words";
import { MedalGlyph, WeekDots } from "@/components/reward/WeekDots";
import { PartFailed } from "@/components/shell/PartFailed";
import { Button } from "@/components/ui/Button";
import { WeekNote } from "./WeekNote";

/** The dots read a week alone; what a whole DaysView says beside it is not asked of a week that is over. */
const daysViewOf = (d: WeekDays): DaysView => ({ ...d, total: d.count, todayDone: false, missedBefore: [], canSetAside: [], awayToday: false });

/** `save` and `name` are for /dev/style alone: many weeks on one page, and a save that reaches no server. */
export function YourWeek({ view: v, save, name = "" }: { view: WeekView; save?: typeof saveWeekNote; name?: string }) {
  const bare = v.state === "empty";
  // A hard week with nothing done says so and shows how it felt, and that is all of it.
  const still = v.hard && v.state !== "some";
  const start = v.which === "this" && !v.quiet && v.state !== "some";
  const before = still ? null : v.noteBefore;
  const asks = v.question !== null || v.note !== null;
  const right = v.goal !== null || v.askGoal || v.felt !== null;
  return (
    <div className="wk" data-one={right ? undefined : ""}>
      {v.hasLast && (
        <nav className="wk-tabs" aria-label="Which week">
          {(["this", "last"] as const).map((w) => (
            <Link key={w} href={`${WEEK_PATH}?w=${w}`} aria-current={v.which === w ? "page" : undefined} replace scroll={false}>
              {w === "this" ? "This week" : "Last week"}
            </Link>
          ))}
        </nav>
      )}
      {!bare && <p className="wk-span">{v.span}</p>}
      <div className="wk-cols">
        <div className="wk-col">
          <section className="wk-top" aria-labelledby="wk-h">
            <h2 id="wk-h">{v.sentence}</h2>
            {v.days && <Days days={v.days} last={v.which === "last"} medal={!v.quiet} />}
            {v.failed && <PartFailed />}
            {start && !(v.failed && v.state === "open") && (
              <Button variant="primary" size="lg" className="wk-go" href="/now">
                {v.state === "checks" ? "Pick one small thing" : "Go to Now"}
              </Button>
            )}
          </section>
          {v.facts.length > 0 && <Facts facts={v.facts} />}
          {(asks || before) && (
            <section className="wk-ask">
              {before && (
                <p className="wk-before">
                  Last week you wrote: <q>{before}</q>
                </p>
              )}
              {asks && <WeekNote key={v.monday} monday={v.monday} draftKey={weekNoteKey(weekKeyOf(v.monday)) + name} question={v.question ?? "What you wrote"} hint={v.hard && v.question ? HARD_QUESTION_NOTE : null} note={v.note} save={save} />}
            </section>
          )}
        </div>
        {!bare && (
          <div className="wk-col">
            {v.goal && <Goal goal={v.goal} />}
            {v.askGoal && (
              <p className="wk-goal wk-nogoal">
                {v.goalBefore ? "No goal is in your week. " : "No goal yet. "}
                <Link href={GOALS_PATH}>{v.goalBefore ? "Choose one" : "Set one"}</Link>
              </p>
            )}
            {v.felt && <Felt days={v.felt.days} line={v.felt.line} monday={v.monday} />}
            {!still && (
              <div className="wk-links">
                {v.plan && !v.quiet && <Link href={`${WEEK_PATH}?view=run`}>{weekdayOf(v.today) <= 3 ? "Plan this week" : "Plan next week"}</Link>}
                <Link href="/today/rules#momentum">How a week is counted</Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** `looked`: what says that this week was seen here, while it still waits (WeekLooked). */
export function WeekStep({ view: v, looked }: { view: WeekView; looked?: ReactNode }) {
  return (
    <div className="wk wk-step">
      <p className="wk-span">{v.span}</p>
      <h1>{v.sentence}</h1>
      {v.days && <Days days={v.days} last={v.which === "last"} medal={!v.quiet} />}
      {v.failed && <PartFailed />}
      {v.facts.length > 0 && <Facts facts={v.facts} />}
      {looked}
    </div>
  );
}

function Days({ days, last, medal }: { days: WeekDays; last: boolean; medal: boolean }) {
  return (
    <div className="wk-days" data-last={last ? "" : undefined}>
      <p className="sr-only">{last ? weekWords(daysViewOf(days)).replace(/^This week/, "Last week") : weekWords(daysViewOf(days))}</p>
      <div aria-hidden="true">
        <WeekDots days={daysViewOf(days)} />
      </div>
      {medal && days.medal && (
        <p className="wk-medal">
          <MedalGlyph medal={days.medal} /> {medalName(days.medal)}
        </p>
      )}
    </div>
  );
}

function Facts({ facts }: { facts: readonly WeekFact[] }) {
  return (
    <section className="wk-did" aria-labelledby="wk-did-h">
      <h3 id="wk-did-h">What you did</h3>
      <ul>
        {facts.map((f) => (
          <li key={f.key}>
            {f.text}
            {f.versus && <span>{f.versus}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Goal({ goal }: { goal: WeekGoal }) {
  const share = (n: number, of: number) => `${Math.min(100, Math.max(0, (n / of) * 100))}%`;
  return (
    <section className="wk-goal" aria-labelledby="wk-goal-h">
      <h3 id="wk-goal-h">Your goal</h3>
      <Link href={goal.href} className="wk-goal-n">
        {goal.name}
      </Link>
      {goal.bar && (
        <div className="wk-bar" aria-hidden="true">
          <i style={{ width: share(goal.bar.before, goal.bar.of) }} />
          {goal.bar.week > 0 && <i data-week="" style={{ width: share(Math.min(goal.bar.week, Math.max(0, goal.bar.of - goal.bar.before)), goal.bar.of) }} />}
        </div>
      )}
      {goal.passed.map((p) => (
        <p key={p} className="wk-passed">
          {p}
        </p>
      ))}
      {goal.line && <p>{goal.line}</p>}
    </section>
  );
}

/** Mood runs from -4 to 4: the picture is 64 high, so a step is 7 and the lowest capsule still has its own 6. */
const STEP = 7;
const TALL = 64;
const THIN = 6;

function Felt({ days, line, monday }: { days: readonly MindDay[]; line: string; monday: DayKey }) {
  const at = new Map(days.map((d) => [daysBetween(monday, d.day), d]));
  const said = days.map((d) => `${DAY_NAMES[daysBetween(monday, d.day)]}: ${AREA_SAID[dayAreaOf(d)]}`).join(". ");
  return (
    <section className="wk-felt" aria-labelledby="wk-felt-h">
      <h3 id="wk-felt-h">How you felt</h3>
      <Link href="/train/mind">
        <span className="sr-only">{said}.</span>
        <span className="wk-felt-p" aria-hidden="true">
          {DAY_NAMES.map((name, i) => {
            const d = at.get(i);
            const top = d ? TALL / 2 - d.high * STEP - THIN / 2 : 0;
            return (
              <span key={name}>
                <span>{d && <i style={{ top, height: (d.high - d.low) * STEP + THIN }} />}</span>
                <b>{name[0]}</b>
              </span>
            );
          })}
        </span>
        {line && <span className="wk-felt-l">{line}</span>}
      </Link>
    </section>
  );
}
const AREA_SAID = { calm: "calm", excited: "excited", tense: "tense", low: "low", middle: "neutral" } as const;

export function WeekLoadingShape() {
  return (
    <div className="wk wk-load" aria-busy="true">
      <p className="sr-only" role="status">
        Loading your week
      </p>
      <i className="skel" style={{ width: 176, height: 44 }} />
      <i className="skel" style={{ width: 120, height: 20 }} />
      <i className="skel" style={{ width: "min(100%, 420px)", height: 68 }} />
      <i className="skel" style={{ width: 296, maxWidth: "100%", height: 36 }} />
      <i className="skel" style={{ width: "min(100%, 340px)", height: 180 }} />
    </div>
  );
}
