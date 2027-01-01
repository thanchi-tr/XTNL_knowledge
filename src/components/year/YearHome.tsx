"use client";

/**
 * Brain › Goals: the year. One main goal, large, with today's step and why, this month and its proof, and the four quarters
 * it is made of; two smaller goals; and everything that was sent. A place with no goal asks for one.
 */
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { awayYear, bringYearBack, changeYear, clearYearHurt, nextYearStep, putYearAway, sendYearNow } from "@/app/actions/year";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { Switch } from "@/components/ui/Switch";
import { useFocusNext } from "@/components/library/focus";
import { confirmPush, enablePush, pushStatus, setPushKey } from "@/lib/push-client";
import { dayName, shortDate, weekdayName } from "@/lib/today-board";
import type { DayKey } from "@/lib/life-day";
import type { GoalCard, MonthView, PartState, QuarterView } from "@/lib/year-goal-page";
import type { SentView, YearPageView, YearPlace } from "@/lib/year-goal-read";
import { Days, Field, placeName, YearDraft, YearForm } from "./YearSetup";
import { useYearRunner } from "./useYearRunner";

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
  return (
    <>
      {!view.canPlan && !live && <p className="gl-text">Planning a year needs the Gemini key, which isn&apos;t set on this server.</p>}
      <Place place={main} today={view.today} start={set === 0} mornings={<Mornings pushKey={view.pushKey} />} />
      {live && !main.live && <Mornings pushKey={view.pushKey} />}
      {main1 && (
        <div className="yr-sides">
          {sides.filter((p, i) => p.live || p.draft || p.slot === set || !sides.slice(0, i).some((x) => x.open && !x.live)).map((p) => <Place key={p.slot} place={p} today={view.today} start={set === p.slot} />)}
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
      {place.live && <Goal goal={place.live} today={today} mornings={mornings} />}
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
                <div className="gl-in"><p className="gl-text">{g.proof}</p>{g.hardPart && <p className="gl-text"><b>Where people get stuck</b> {g.hardPart}</p>}{g.watch.length > 0 && <ul className="gl-bul">{g.watch.map((w) => <li key={w}>{w}</li>)}</ul>}</div>
              </details>
            </li>
          </ul>
        </div>
      )}
      <Said error={s.error} />
      <Manage goal={g} today={today} />
    </section>
  );
}
const lower = (s: string): string => (/^(I|I'm|[A-Z]{2})/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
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
      {open === "change" && <Change goal={g} onClose={close} />}
      {open === "away" && <DaysOff goal={g} today={today} onClose={close} />}
      {open === "put" && (
        <div className="gl-form">
          <p className="gl-text">Its steps stop coming. The plan is kept, and you can bring it back this year.</p>
          <Said error={s.error} />
          <div className="gl-acts">
            <Button variant="primary" disabled={s.busy} onClick={() => void s.save(() => putYearAway(g.id))}>Put it away</Button>
            <Button variant="quiet" disabled={s.busy} onClick={close}>Keep it</Button>
          </div>
        </div>
      )}
    </div>
  );
}
function Change({ goal: g, onClose }: { goal: GoalCard; onClose: () => void }) {
  const s = useSave();
  const [v, setV] = useState({ result: g.result, because: g.because, proof: g.proof, limits: g.limits, hours: String(g.hoursPerWeek) });
  const [days, setDays] = useState(g.days);
  const [muted, setMuted] = useState(g.muted);
  const [hide, setHide] = useState(g.hideWords);
  const aim = v.result.trim() !== g.result || v.proof.trim() !== g.proof || v.limits.trim() !== g.limits;
  const box = (k: "result" | "because" | "proof" | "limits", label: string, max: number) => (
    <Field label={label} id={`yr-${g.id}-${k}`}>
      <textarea id={`yr-${g.id}-${k}`} className="input" rows={k === "limits" ? 2 : 3} maxLength={max} value={v[k]} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
    </Field>
  );
  return (
    <form className="gl-form" aria-label="Change the goal" onSubmit={(e) => { e.preventDefault(); void s.save(() => changeYear(g.id, { result: v.result, because: v.because, proof: v.proof, limits: v.limits, hoursPerWeek: Number(v.hours), days, muted, hideWords: hide })).then((ok) => ok && onClose()); }}>
      {box("result", "By the end of the year", 190)}
      {box("because", "Why", 170)}
      {box("proof", "How you show it", 330)}
      {box("limits", "What it must fit around", 400)}
      <Days value={days} onChange={setDays} />
      <Field label="Hours a week" id={`yr-${g.id}-h`}>
        <input id={`yr-${g.id}-h`} className="input yr-hours" type="number" inputMode="decimal" min={0.5} max={40} step={0.5} value={v.hours} onChange={(e) => setV((x) => ({ ...x, hours: e.target.value }))} />
      </Field>
      <div className="yr-switch"><span>Send it each morning</span><Switch label="Send it each morning" checked={!muted} onChange={(on) => setMuted(!on)} /></div>
      <div className="yr-switch"><span>Hide its words on the lock screen</span><Switch label="Hide its words on the lock screen" checked={hide} onChange={setHide} /></div>
      {aim && <p className="gl-meta">The rest of the year is planned again from this. What you did stays.</p>}
      <Said error={s.error} />
      <div className="gl-acts">
        <Button type="submit" variant="primary" disabled={s.busy || days.length === 0}>{s.busy ? "Saving" : "Save"}</Button>
        <Button variant="quiet" disabled={s.busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
function DaysOff({ goal: g, today, onClose }: { goal: GoalCard; today: DayKey; onClose: () => void }) {
  const s = useSave();
  const [from, setFrom] = useState<string>(g.away?.from ?? today);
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

/** Each morning, on this device: asked for once, by a tap. */
function Mornings({ pushKey }: { pushKey: string | null }) {
  const [state, setState] = useState<"asking" | "on" | "off" | "never">("asking");
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    if (pushKey) setPushKey(pushKey);
    void (async () => {
      const r = await pushStatus();
      const sure = r.state === "on" ? await confirmPush() : r;
      if (alive) setState(sure.state === "on" ? "on" : sure.state === "unsupported" || sure.state === "not-configured" ? "never" : "off");
    })();
    return () => { alive = false; };
  }, [pushKey]);
  async function turnOn() {
    setBusy(true);
    setLine(null);
    const r = await enablePush();
    if (r.state !== "on") setLine(r.line);
    else {
      const sent = await sendYearNow().catch(() => null);
      setState("on");
      setLine(sent?.ok && sent.value.sent > 0 ? "Your year is on its way to this device." : "It comes tomorrow morning.");
    }
    setBusy(false);
  }
  if (state === "asking" || state === "never") return null;
  return (
    <section className="gl-part" aria-label="Each morning">
      {state === "off" && (
        <>
          <p className="gl-text">Get the day&apos;s step each morning at 7, with why it matters. Each month and quarter comes the day it starts.</p>
          <div className="gl-acts"><Button variant="primary" disabled={busy} onClick={() => void turnOn()}>{busy ? "Turning on" : "Send it to this device"}</Button></div>
        </>
      )}
      {state === "on" && !line && <p className="gl-meta">It comes to this device each morning.</p>}
      {line && <p className="gl-meta" role="status">{line}</p>}
    </section>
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
