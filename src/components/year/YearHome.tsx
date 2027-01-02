"use client";

/**
 * Brain › Goals: the year. One main goal, large, with today's step and why, this month and its proof, and the four quarters
 * it is made of; two smaller goals; and everything that was sent. A place with no goal asks for one.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { awayYear, bringYearBack, changeYear, clearYearHurt, nextYearStep, offerYear, putYearAway } from "@/app/actions/year";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { Switch } from "@/components/ui/Switch";
import { useFocusNext } from "@/components/library/focus";
import { dayName, shortDate, weekdayName } from "@/lib/today-board";
import type { DayKey } from "@/lib/life-day";
import type { Offer } from "@/lib/year-goal-plan";
import type { GoalCard, MonthView, PartState, QuarterView } from "@/lib/year-goal-page";
import type { SentView, YearPageView, YearPlace } from "@/lib/year-goal-read";
import { Days, Field, Hours, leftOf, noneLeft, placeName, RoadList, Takes, tickedOf, YearDraft, YearForm } from "./YearSetup";
import { PROOF_MAX } from "@/lib/year-goal";
import { needsPeople } from "@/lib/mind-support";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Mornings } from "./Mornings";
import { useYearRunner } from "./useYearRunner";
import { goneBy, longDays, lookAt, shortBy, tickedLine } from "@/lib/year-goal-size";
import { lower, outWords, timeOf, timesAsTyped, timesFor, WRITTEN_BY_AI } from "./year-draft";

type Did = { ok: true } | { ok: false; error: string };
const LOST: Did = { ok: false, error: "That didn't save. Try again." };
/** One save at a time, and what it said when it failed. */
function useSave(): { busy: boolean; error: string | null; save: (work: () => Promise<Did>) => Promise<boolean> } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy, error,
    save: async (work) => {
      if (busy) return false;
      setBusy(true);
      setError(null);
      const r = await work().catch(() => LOST);
      setBusy(false);
      if (!r.ok) setError(r.error);
      return r.ok;
    },
  };
}
const Said = ({ error }: { error: string | null }) => (error ? <p className="gl-err" role="alert">{error}</p> : null);

/** `set`: the place whose form is open, from a goal that was written elsewhere. */
export function YearHome({ view, set = null }: { view: YearPageView; set?: number | null }) {
  const [main, ...sides] = view.places;
  const live = view.places.some((p) => p.live);
  const main1 = main.live !== null || main.draft !== null;
  const shown = sides.filter((p, i) => p.live || p.draft || p.slot === set || (main1 && !sides.slice(0, i).some((x) => x.open && !x.live)));
  const on = view.places.flatMap((p) => p.live ?? []);
  const mornings = <Mornings pushKey={view.pushKey} muted={main.live?.muted ?? false} none={on.length > 0 && on.every((g) => g.muted)} />;
  return (
    <>
      {!view.canPlan && !live && <p className="gl-text">Planning a year needs the Gemini key, which isn&apos;t set on this server.</p>}
      <Place place={main} today={view.today} start={set === 0} mornings={mornings} />
      {live && !main.live && mornings}
      {shown.length > 0 && (
        <div className="yr-sides">
          {shown.map((p) => <Place key={p.slot} place={p} today={view.today} start={set === p.slot} />)}
        </div>
      )}
      {view.sent.length > 0 && <Sent list={view.sent} today={view.today} />}
      <Ends view={view} />
    </>
  );
}

function Place({ place, today, start, mornings }: { place: YearPlace; today: DayKey; start: boolean; mornings?: ReactNode }) {
  const [open, setOpen] = useState(start);
  const focusNext = useFocusNext();
  const main = place.slot === 0;
  const form = (onCancel?: () => void) => <YearForm key={place.year} slot={place.slot} year={place.year} days={place.days} onCancel={onCancel} />;
  return (
    <>
      {place.live && <Goal key={place.live.id} goal={place.live} today={today} mornings={mornings} />}
      {place.next && <Goal key={place.next.id} goal={place.next} today={today} />}
      {place.draft && <YearDraft key={place.draft.id} draft={place.draft} days={place.days} />}
      {place.open && (main && !place.live ? form() : open ? form(() => setOpen(false)) : (
        <Button variant={place.live ? "quiet" : "secondary"} icon="plus" onClick={() => { setOpen(true); focusNext(`year-form-${place.slot}`); }}>
          {place.live ? `Set ${main ? "the main goal" : "a side goal"} for ${place.year}` : "Add a side goal"}
        </Button>
      ))}
    </>
  );
}

const STEPS = [["YEAR", "Your four quarters and twelve months"], ["MONTH", "This month: what stands in the way, and how it is trained"], ["STEPS", "Your first daily steps"]] as const;
function Goal({ goal: g, today, mornings }: { goal: GoalCard; today: DayKey; /** Under today: sending it each morning. */ mornings?: ReactNode }) {
  const main = g.slot === 0;
  const run = useYearRunner(g.planning ? g.id : null);
  const s = useSave();
  const at = STEPS.findIndex(([k]) => k === g.planning);
  const early = today < g.from;
  const months = Math.max(1, g.quarters.reduce((a, q) => a + q.months.length, 0));
  const passed = `${g.monthsPassed} of ${months} months passed, ${g.stepsDone} ${g.stepsDone === 1 ? "step" : "steps"} done`;
  return (
    <section className={main ? "gl-main" : "yr-side"} aria-labelledby={`yr-${g.id}`}>
      <div className="gl-part">
        <p className="gl-h">{placeName(g.slot)}{early ? `, from ${shortDate(g.from)} ${g.year}` : ""}</p>
        <h2 className={main ? "gl-big" : "gl-lead"} id={`yr-${g.id}`}>{g.result}</h2>
        <p className="gl-text">{g.because}</p>
      </div>
      {g.planning && (
        <div className="gl-part" role="status">
          <ol className="gl-steps" aria-label="Being planned">
            {STEPS.map(([k, words], i) => <li key={k} data-s={i < at ? "done" : i === at && run.state === "running" ? "now" : "later"}>{words}</li>)}
          </ol>
          <p className="gl-meta">{run.state === "running" ? "A few minutes. You can leave this page; it goes on by itself." : (run.error ?? "It goes on by itself, tonight at the latest.")}</p>
          {run.state === "later" && <div className="gl-acts"><Button variant="secondary" onClick={run.again}>Try now</Button></div>}
        </div>
      )}
      {g.hurt && (
        <div className="gl-part">
          <p className="gl-text">Something hurts, so only easy sessions come. Sharp, swollen, or there at rest: see a doctor or physio.</p>
          <div className="gl-acts"><Button variant="secondary" disabled={s.busy} onClick={() => void s.save(() => clearYearHurt(g.id))}>It&apos;s fine again</Button></div>
        </div>
      )}
      {g.today ? (
        <div className="gl-card yr-today">
          <p className="gl-h">{g.today.kind === "proof" ? "Today, your test" : "Today"}</p>
          <h3>{g.today.title}</h3>
          <p className="gl-text">{g.today.do}</p>
          {g.today.rightWhen && <p className="gl-text"><b>It&apos;s right when</b> {lower(g.today.rightWhen)}</p>}
          <p className="gl-text"><b>Why</b> {g.today.because}</p>
          {g.today.unfinished && <p className="gl-text">{g.today.unfinished}</p>}
          {g.today.beside && <p className="gl-text"><b>Also, {g.today.beside.minutes} minutes:</b> {g.today.beside.do}</p>}
          <div className="gl-acts"><Button variant={main ? "primary" : "secondary"} href="/now" prefetch={false}>Do it on Now</Button></div>
        </div>
      ) : (
        !g.planning && (
          <div className="gl-part">
            <p className="gl-text">{g.away && g.away.from <= today ? `Days off until ${dateWords(g.away.to)}.` : g.next ? `${g.ask || g.more ? "Done for today. " : ""}Next step ${dayWords(g.next, today)}.` : "No more steps this year."}</p>
            {g.more && <div className="gl-acts"><Button variant="secondary" disabled={s.busy} onClick={() => void s.save(() => nextYearStep(g.id))}>Do the next one now</Button></div>}
          </div>
        )
      )}
      {mornings}
      {g.month && <Month goal={g} today={today} />}
      {g.quarters.length > 0 && (
        <div className="gl-part">
          {g.stepsDone > 0 && (
            <>
              <Meter value={g.monthsPassed / months} label="Months passed" valueText={passed} />
              <p className="gl-meta" aria-hidden="true">{passed}</p>
            </>
          )}
          <ul className="gl-topics" aria-label="The year's quarters">
            {g.quarters.map((q) => <li key={q.quarter}><Quarter q={q} /></li>)}
            <li>
              <details className="gl-topic">
                <summary><span>The end of the year <span className="gl-meta yr-sub">What you show</span></span><Icon name="chev" /></summary>
                <div className="gl-in"><p className="gl-text">{g.proof}</p>{g.hardPart && <p className="gl-text"><b>Where people get stuck</b> {g.hardPart}</p>}{g.watch.length > 0 && <p className="gl-text"><b>Not in your hands</b></p>}{g.watch.length > 0 && <ul className="gl-bul">{g.watch.map((w) => <li key={w}>{w}</li>)}</ul>}</div>
              </details>
            </li>
            {g.road.length > 1 && (
              <li>
                <details className="gl-topic">
                  <summary><span>Where this leads <span className="gl-meta yr-sub">The years after this one</span></span><Icon name="chev" /></summary>
                  <div className="gl-in"><RoadList road={g.road.slice(1)} /></div>
                </details>
              </li>
            )}
            {g.needs.length > 0 && (
              <li>
                <details className="gl-topic">
                  <summary><span>All that it takes <span className="gl-meta yr-sub">And when it comes</span></span><Icon name="chev" /></summary>
                  <div className="gl-in">
                    <dl className="yr-needs">
                      {g.needs.map((n) => <div key={n.name}><dt>{n.name}</dt><dd>{n.have ? "You have it" : n.months.length > 0 ? n.months.map((m) => MONTHS[m - 1]).join(", ") : n.left ? outWords(n.out, false) : "No month has it yet"}</dd></div>)}
                    </dl>
                  </div>
                </details>
              </li>
            )}
          </ul>
        </div>
      )}
      {!g.planning && <p className="gl-meta">{WRITTEN_BY_AI}</p>}
      <Said error={s.error} />
      <Manage goal={g} today={today} />
    </section>
  );
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dateWords = (d: DayKey): string => `${weekdayName(d)} ${shortDate(d)}`;
const dayWords = (d: DayKey, today: DayKey): string => { const n = dayName(d, today); return n === "today" || n === "tomorrow" ? n : `on ${n.length === 3 ? dateWords(d) : n}`; };

function Month({ goal: g, today }: { goal: GoalCard; today: DayKey }) {
  const m = g.month!;
  return (
    <div className="gl-part yr-month">
      <h3 className="gl-h">{m.name}{m.outcome ? `: ${m.outcome.toLowerCase()}` : ""}</h3>
      <p className="gl-lead">{m.title}</p>
      <p className="gl-text">{m.proofDay && m.proofDay >= today ? <b>You show it {dayWords(m.proofDay, today)}</b> : <b>You show it</b>} {m.proof}</p>
      <p className="gl-text"><b>Why</b> {m.because}</p>
      {m.offer && <OfferOf goal={g} no={m.no} offer={m.offer} />}
      {m.pushed && <p className="gl-text"><b>Moved to later</b> {m.pushed}</p>}
      {m.bottleneck && (
        <details className="gl-topic">
          <summary><span>What stands in the way</span><Icon name="chev" /></summary>
          <div className="gl-in">
            <p className="gl-text">{m.bottleneck}</p>
            {m.parts.length > 0 && <ol className="gl-bul yr-parts">{m.parts.map((p) => <li key={p}>{p}</li>)}</ol>}
            {m.cards > 0 && <p className="gl-meta">{m.cards} cards to know by heart are in your <Link href="/review" className="link">reviews</Link>.</p>}
          </div>
        </details>
      )}
    </div>
  );
}
/** A test that asks for what isn't there to be had: other words, and the person's own say. */
function OfferOf({ goal: g, no, offer: o }: { goal: GoalCard; no: number; offer: Offer & { of: string } }) {
  const s = useSave();
  return (
    <div className="gl-card yr-offer">
      <h4 className="gl-h">A test may ask for what isn&apos;t there</h4>
      <p className="gl-text">You wrote: “{o.said}”</p>
      <p className="gl-text"><b>{o.of}</b> “{o.words}”</p>
      <p className="gl-text"><b>It could say</b> “{o.instead}”</p>
      <div className="gl-acts">
        <Button variant="secondary" disabled={s.busy} onClick={() => void s.save(() => offerYear(g.id, no, true))}>Use the new words</Button>
        <Button variant="quiet" disabled={s.busy} onClick={() => void s.save(() => offerYear(g.id, no, false))}>Keep the old words</Button>
      </div>
      <Said error={s.error} />
    </div>
  );
}
const MARK: Record<PartState, string> = { done: "Passed", now: "Now", later: "", missed: "Over" };
function Quarter({ q }: { q: QuarterView }) {
  return (
    <details className="gl-topic">
      <summary>
        <span>{q.title} <span className="gl-meta yr-sub">{[`Quarter ${q.quarter}`, MARK[q.state]].filter(Boolean).join(", ")}</span></span>
        <Icon name="chev" />
      </summary>
      <div className="gl-in">
        <p className="gl-text">{q.result}</p>
        <p className="gl-text"><b>You show it</b> {q.proof}</p>
        <p className="gl-text"><b>Why</b> {q.because}</p>
        <ul className="yr-months">{q.months.map((m) => <MonthRow key={m.no} m={m} />)}</ul>
      </div>
    </details>
  );
}
const MonthRow = ({ m }: { m: MonthView }) => (
  <li data-s={m.state}>
    <p className="gl-meta">{[m.name, m.outcome ?? (m.state === "now" ? "now" : "")].filter(Boolean).join(", ")}</p>
    <p className="gl-t">{m.title}</p>
    <p className="gl-meta">{m.because}</p>
  </li>
);

function Manage({ goal: g, today }: { goal: GoalCard; today: DayKey }) {
  const [open, setOpen] = useState<"change" | "away" | "put" | null>(null);
  const s = useSave();
  const close = () => setOpen(null);
  return (
    <div className="gl-part">
      {open === null && (
        <div className="gl-acts yr-manage">
          <Button variant="quiet" onClick={() => setOpen("change")}>Change</Button>
          <Button variant="quiet" onClick={() => setOpen("away")}>Days off</Button>
          <Button variant="quiet" onClick={() => setOpen("put")}>Put away</Button>
        </div>
      )}
      {open === "change" && <Change goal={g} today={today} onClose={close} />}
      {open === "away" && <DaysOff goal={g} today={today} onClose={close} />}
      {open === "put" && (
        <div className="gl-form">
          <p className="gl-text">Its steps stop coming. The plan is kept, and you can bring it back this year.</p>
          <Said error={s.error} />
          <div className="gl-acts">
            <Button variant="primary" disabled={s.busy} onClick={() => void s.save(() => putYearAway(g.id)).then((ok) => ok && close())}>Put it away</Button>
            <Button variant="quiet" disabled={s.busy} onClick={close}>Keep it</Button>
          </div>
        </div>
      )}
    </div>
  );
}
function Change({ goal: g, today, onClose }: { goal: GoalCard; today: DayKey; onClose: () => void }) {
  const s = useSave();
  const [v, setV] = useState({ result: g.result, because: g.because, proof: g.proof, limits: g.limits, hours: String(g.hoursPerWeek), times: timesAsTyped(g.times) });
  const [days, setDays] = useState(g.days);
  const [leave, setLeave] = useState<number[]>(() => leftOf(g.needs));
  const [early, setEarly] = useState(true);
  const small = g.early && (g.early.need === null || leave.includes(g.early.need)) ? g.early : null;
  const [muted, setMuted] = useState(g.muted);
  const [hide, setHide] = useState(g.hideWords);
  const heavy = useMemo(() => needsPeople([v.result, v.because, v.proof, v.limits].join("\n")), [v]);
  const aim = v.result.trim() !== g.result || v.proof.trim() !== g.proof || v.limits.trim() !== g.limits || [...leave].sort().join() !== [...leftOf(g.needs)].sort().join();
  // Sent only when it was touched: 40 minutes are shown as 0.67 hours.
  const timed = v.hours !== String(g.hoursPerWeek) || v.times !== timesAsTyped(g.times) || days.join() !== g.days.join();
  const t = timeOf(v.hours, v.times, days);
  // Less time for the same aim is said, and nothing is changed for it.
  const short = timed && v.result === g.result && days.length > 0 && t.hoursPerWeek > 0 ? shortBy(g.sizing, { hoursPerWeek: g.hoursPerWeek, days: g.days, times: g.times }, { hoursPerWeek: t.hoursPerWeek, days, times: t.times ?? longDays(t.hoursPerWeek, days) }, g.from, today, g.to, tickedOf(g.needs, leave)) : null;
  const time = { hoursPerWeek: g.hoursPerWeek, days: g.days, times: g.times };
  // What was ticked just now, beside what the year has in all: the hours gone by and those to come.
  const next = timed ? { hoursPerWeek: t.hoursPerWeek, days, times: t.times ?? longDays(t.hoursPerWeek, days) } : time;
  const look = g.sizing && v.result === g.result && next.days.length > 0 && next.hoursPerWeek > 0 ? lookAt(g.sizing.size, next, today > g.from ? today : g.from, g.year) : null;
  const over = aim && look && !short ? tickedLine(g.sizing, tickedOf(g.needs, leave), look, look.hours + goneBy(g.sizing!, time, g.from, today)) : "";
  const box = (k: "result" | "because" | "proof" | "limits", label: string, max: number) => (
    <Field label={label} id={`yr-${g.id}-${k}`}>
      <textarea id={`yr-${g.id}-${k}`} className="input" rows={k === "limits" ? 2 : 3} maxLength={max} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </Field>
  );
  return (
    <form className="gl-form" noValidate aria-label="Change the goal" onSubmit={(e) => { e.preventDefault(); if (!heavy) void s.save(() => changeYear(g.id, { result: v.result, because: v.because, proof: v.proof, limits: v.limits, ...(timed ? timeOf(v.hours, v.times, days) : {}), ...(g.needs.length > 0 ? { leave } : {}), ...(small && !early ? { early } : {}), days, muted, hideWords: hide })).then((ok) => ok && onClose()); }}>
      {box("result", "By the end of the year", 190)}
      {box("because", "Why", 170)}
      {box("proof", "How you show it", PROOF_MAX)}
      {box("limits", "What it must fit around", 400)}
      <Takes needs={g.needs} leave={leave} onLeave={setLeave} note={over} />
      {small && <div className="yr-take"><label><input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} /><span>{small.what}, a few minutes once a week</span></label></div>}
      <Days value={days} onChange={(d) => { setDays(d); setV((x) => ({ ...x, times: timesFor(x.times, d) })); }} />
      <Hours id={`yr-${g.id}`} days={days} hours={v.hours} times={v.times} onHours={(hours) => setV((x) => ({ ...x, hours }))} onTimes={(times) => setV((x) => ({ ...x, times }))} />
      {short && <p className="gl-text" role="status">This year&apos;s goal still takes about {short.needs} hours, and with this you have about {short.has} left. Make it smaller above, or give it more time.</p>}
      <div className="yr-switch"><span>Send it each morning</span><Switch label="Send it each morning" checked={!muted} onChange={(on) => setMuted(!on)} /></div>
      <div className="yr-switch"><span>Hide its words on the lock screen</span><Switch label="Hide its words on the lock screen" checked={hide} onChange={setHide} /></div>
      {heavy && <><People /><p className="gl-meta">{PEOPLE_KEPT}</p></>}
      {aim && !heavy && <p className="gl-meta">The rest of the year is planned again from this. What you did stays.</p>}
      <Said error={s.error} />
      <div className="gl-acts">
        {!heavy && <Button type="submit" variant="primary" disabled={s.busy || days.length === 0 || noneLeft(g.needs, leave)}>{s.busy ? "Saving" : "Save"}</Button>}
        <Button variant="quiet" disabled={s.busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
function DaysOff({ goal: g, today, onClose }: { goal: GoalCard; today: DayKey; onClose: () => void }) {
  const s = useSave();
  const [from, setFrom] = useState<string>(g.away && g.away.from > today ? g.away.from : today);
  const [to, setTo] = useState<string>(g.away?.to ?? "");
  return (
    <form className="gl-form" aria-label="Days off" onSubmit={(e) => { e.preventDefault(); void s.save(() => awayYear(g.id, from, to)).then((ok) => ok && onClose()); }}>
      <p className="gl-text">Nothing of this goal comes on these days, and the plan makes room for them.</p>
      <div className="gl-two">
        <Field label="From" id={`yr-${g.id}-from`}><input id={`yr-${g.id}-from`} className="input" type="date" min={today} max={g.to} value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Last day" id={`yr-${g.id}-to`}><input id={`yr-${g.id}-to`} className="input" type="date" min={from} max={g.to} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Said error={s.error} />
      <div className="gl-acts">
        <Button type="submit" variant="primary" disabled={s.busy || !to}>Save</Button>
        {g.away && <Button variant="quiet" disabled={s.busy} onClick={() => void s.save(() => awayYear(g.id, null, null)).then((ok) => ok && onClose())}>No days off</Button>}
        <Button variant="quiet" disabled={s.busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

const LEVEL: Record<string, string> = { YEAR: "Your year", QUARTER: "Quarter", MONTH: "Month", DAY: "Day" };
const SENT_FIRST = 5;
function Sent({ list, today }: { list: SentView[]; today: DayKey }) {
  const [all, setAll] = useState(false);
  return (
    <section aria-labelledby="yr-sent">
      <h2 className="gl-h" id="yr-sent">Sent to you</h2>
      <ul className="gl-topics">
        {(all ? list : list.slice(0, SENT_FIRST)).map((n) => (
          <li key={n.id}>
            <details className="gl-topic">
              <summary><span>{n.title} <span className="gl-meta yr-sub">{[dayName(n.day, today), LEVEL[n.level] ?? "", n.goal].filter(Boolean).join(", ")}</span></span><Icon name="chev" /></summary>
              <div className="gl-in"><p className="gl-text yr-body">{n.body}</p>{n.because && !n.body.includes(n.because) && <p className="gl-text"><b>Why</b> {n.because}</p>}</div>
            </details>
          </li>
        ))}
      </ul>
      {!all && list.length > SENT_FIRST && <Button variant="quiet" onClick={() => setAll(true)}>Show {list.length - SENT_FIRST} more</Button>}
    </section>
  );
}

function Ends({ view }: { view: YearPageView }) {
  const s = useSave();
  if (view.closed.length + view.put.length + view.older === 0) return null;
  return (
    <div className="gl-ends">
      {view.closed.length > 0 && (
        <section>
          <h2 className="gl-h">Years behind you</h2>
          <ul className="gl-list">{view.closed.map((c) => <li key={c.id} className="yr-past"><b>{c.result}</b><span className="gl-meta">{c.year}, {c.reached ? "reached" : `${c.passed} of ${c.months} months passed`}</span></li>)}</ul>
        </section>
      )}
      {view.put.length > 0 && (
        <section>
          <h2 className="gl-h">Put away</h2>
          <ul className="gl-list">
            {view.put.map((p) => <li key={p.id} className="yr-put"><span>{p.name}</span>{p.free ? <Button variant="quiet" disabled={s.busy} onClick={() => void s.save(() => bringYearBack(p.id))}>Bring back</Button> : <span className="gl-meta">Its place is taken</span>}</li>)}
          </ul>
          <Said error={s.error} />
        </section>
      )}
      {view.older > 0 && <p className="gl-meta"><Link href="/library/goals/older" className="link">Goals from before the year plan</Link></p>}
    </div>
  );
}
