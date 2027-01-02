"use client";

/**
 * Setting a goal of the year: what should be true by its end, why, where the user is now, and the time it has. Then, where
 * the app needs to know more, its questions; then the goal as it understood it, every line open to the user's own words.
 * What is typed is kept on this device until it is saved (useTyped.ts).
 */
import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { answerYear, chooseYear, createYear, putYearAway, startYear } from "@/app/actions/year";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useFocusNext } from "@/components/library/focus";
import { useTyped } from "@/components/goals/useTyped";
import { reach } from "@/lib/reach";
import { needsPeople } from "@/lib/mind-support";
import { LONGEST_SITTING, PROOF_MAX, RESULT_MAX, WHY_MAX } from "@/lib/year-goal";
import type { NeedView } from "@/lib/year-goal-view";
import type { DraftCard } from "@/lib/year-goal-page";
import { dayNote, hoursThere, tickedLine, type Range, laterOf, longDays, lookAt, mostHours, rangeWords, roadLines, untilWords, weeksWords, yearsWords, type Choice, type RoadLine } from "@/lib/year-goal-size";
import { useTwice } from "./useTwice";
import { useYearRunner } from "./useYearRunner";
import { evenly, hoursByDay, outWords, timeOf, timesAsTyped, timesFor, timesText, totalOf, WRITTEN_BY_AI, yearKey } from "./year-draft";

export const placeName = (slot: number): string => (slot === 0 ? "Your main goal" : "Side goal");
const LOST = "Couldn't reach the server. What you typed is still here. Try again.";
const DAYS: [number, string, string][] = [[1, "Mon", "Monday"], [2, "Tue", "Tuesday"], [3, "Wed", "Wednesday"], [4, "Thu", "Thursday"], [5, "Fri", "Friday"], [6, "Sat", "Saturday"], [7, "Sun", "Sunday"]];

export function Field({ label, aside, children, id }: { label: string; aside?: string; children: ReactNode; id: string }) {
  return (
    <div className="gl-field">
      <label className="gl-label" htmlFor={id}>
        {label} {aside && <span>{aside}</span>}
      </label>
      {children}
    </div>
  );
}
export function Days({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <fieldset className="yr-days">
      <legend className="gl-label">On these days</legend>
      <div>
        {DAYS.map(([n, short, long]) => (
          <label key={n} className="gl-chip">
            <input type="checkbox" className="sr-only" aria-label={long} checked={value.includes(n)} onChange={(e) => onChange(e.target.checked ? [...value, n].sort((a, b) => a - b) : value.filter((d) => d !== n))} />
            <span aria-hidden="true">{short}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export const daysOf = (v: string | undefined): number[] => (v ?? "").split(",").map(Number).filter((n) => n >= 1 && n <= 7);

/** The week's hours, or each day's own where they differ. */
export function Hours({ id, days, hours, times, onHours, onTimes }: { id: string; days: number[]; hours: string; times: string; onHours: (h: string) => void; onTimes: (t: string) => void }) {
  const own = hoursByDay(times);
  if (!own)
    return (
      <Field label="Hours a week" id={`${id}-hours`}>
        <input id={`${id}-hours`} className="input yr-hours" type="number" inputMode="decimal" min={0.5} max={40} step={0.5} value={hours} onChange={(e) => onHours(e.target.value)} />
        {days.length > 1 && <div className="gl-acts"><Button variant="quiet" onClick={() => onTimes(evenly(hours, days))}>Some days are longer</Button></div>}
      </Field>
    );
  const total = totalOf(own, days);
  return (
    <fieldset className="yr-times">
      <legend className="gl-label">Hours on each day <span>{total} a week</span></legend>
      <div>
        {DAYS.filter(([n]) => days.includes(n)).map(([n, short, long]) => (
          <label key={n}>
            <span aria-hidden="true">{short}</span>
            <input className="input" aria-label={`Hours on ${long}`} type="number" inputMode="decimal" min={0.25} max={LONGEST_SITTING / 60} step={0.25} value={own[n] ?? ""} onChange={(e) => onTimes(timesText({ ...own, [n]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="gl-acts"><Button variant="quiet" onClick={() => { if (times !== evenly(hours, days)) onHours(String(Math.max(0.5, Math.round(total * 2) / 2))); onTimes(""); }}>The same every day</Button></div>
    </fieldset>
  );
}

export const leftOf = (needs: readonly NeedView[]): number[] => needs.flatMap((n, k) => (n.left ? [k + 1] : []));
/** Whether nothing is left to train. */
export const noneLeft = (needs: readonly NeedView[], leave: readonly number[]): boolean => needs.length > 0 && needs.every((n, k) => n.have || leave.includes(k + 1));
/** All that the goal takes, each ticked or left out by its number. */
/** The hours of what is ticked and isn't in this year's part. */
export const tickedOf = (needs: readonly NeedView[], leave: readonly number[]): Range[] => needs.flatMap((n, k) => {
  const out = leave.includes(k + 1);
  return n.have ? [] : n.less && out ? [{ low: -n.less.low, high: -n.less.high }] : n.more && !out ? [n.more] : [];
});
export function Takes({ needs, leave, onLeave, note = "" }: { /** What the ticked ones take, when it is more than there is. */ note?: string; needs: readonly NeedView[]; leave: number[]; onLeave: (x: number[]) => void }) {
  if (needs.length === 0) return null;
  return (
    <fieldset className="yr-take">
      <legend className="gl-h">All that it takes</legend>
      <p className="gl-meta">What is ticked gets its months. Untick what you don&apos;t need.</p>
      {needs.map((n, k) => {
        const out = leave.includes(k + 1);
        return (
          <label key={k} data-have={n.have || undefined}>
            <input type="checkbox" disabled={n.have} checked={n.have || !out} onChange={(e) => onLeave(e.target.checked ? leave.filter((y) => y !== k + 1) : [...leave, k + 1])} />
            <span>{n.name}{(n.have || (n.left && out)) && <small>{n.have ? "You have it already" : outWords(n.out)}</small>}</span>
          </label>
        );
      })}
      {note && <p className="gl-text" role="status">{note}</p>}
      {noneLeft(needs, leave) && <p className="gl-err" role="alert">Tick at least one thing to train.</p>}
    </fieldset>
  );
}

/** The four lines and the time, for a place with no goal or with one to be written anew. */
export function YearForm({ slot, year, days, initial, onCancel }: { slot: number; year: number; days: number[]; initial?: DraftCard; onCancel?: () => void }) {
  const id = useId();
  const main = slot === 0;
  const typed = useTyped(yearKey({ slot, year }), {
    words: initial?.words ?? "", reason: initial?.reason ?? "", level: initial?.level ?? "", limits: initial?.limits ?? "",
    hours: String(initial?.hoursPerWeek ?? (main ? 7 : 2)), days: (initial?.days ?? days).join(","),
    times: timesAsTyped(initial?.times),
  });
  const chosen = daysOf(typed.v.days);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heavy = useMemo(() => needsPeople([typed.v.words, typed.v.reason, typed.v.level, typed.v.limits].join("\n")), [typed.v]);
  const box = (k: string, rows: number, placeholder: string, max: number) => <textarea id={`${id}-${k}`} className="input" rows={rows} maxLength={max} value={typed.v[k] ?? ""} onChange={(e) => typed.set(k, e.target.value)} placeholder={placeholder} />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || heavy) return;
    setSaving(true);
    setError(null);
    const r = await createYear({ slot, words: typed.v.words ?? "", reason: typed.v.reason ?? "", level: typed.v.level ?? "", limits: typed.v.limits ?? "", days: chosen, ...timeOf(typed.v.hours ?? "", typed.v.times ?? "", chosen) }).catch(() => ({ ok: false as const, error: LOST }));
    setSaving(false);
    if (!r.ok) return setError(r.error);
    typed.clear();
    onCancel?.();
  }
  return (
    <form className="gl-form" onSubmit={(e) => void submit(e)} noValidate tabIndex={-1} data-focus={`year-form-${slot}`} aria-label={placeName(slot)}>
      <div className="gl-field">
        <label className={main ? "gl-ask" : "gl-lead"} htmlFor={`${id}-words`}>
          {main ? `What should be true by the end of ${year}?` : "What else, smaller, by the end of the year?"}
        </label>
        {main && <p className="gl-meta">One goal. It sets your quarters, months and days.</p>}
        {box("words", 2, main ? "I run 21 km without stopping" : "I hold a 10-minute talk in Spanish", 600)}
      </div>
      {heavy && <People />}
      <Field label="Why does it matter to you?" aside="Said back to you with every step" id={`${id}-reason`}>
        {box("reason", 2, "My daughter runs it in October and I want to be beside her", 400)}
      </Field>
      <Field label="Where are you now?" aside="A figure or an example makes the first month fit" id={`${id}-level`}>
        {box("level", 2, "5 km in 34 minutes, then my calves are done", 400)}
      </Field>
      <Field label="What must it fit around?" aside="Optional" id={`${id}-limits`}>
        {box("limits", 1, "A bad knee, no gym, nothing after 9 pm", 400)}
      </Field>
      <Days value={chosen} onChange={(d) => { typed.set("days", d.join(",")); typed.set("times", timesFor(typed.v.times ?? "", d)); }} />
      <Hours id={id} days={chosen} hours={typed.v.hours ?? ""} times={typed.v.times ?? ""} onHours={(h) => typed.set("hours", h)} onTimes={(x) => typed.set("times", x)} />
      {error && (
        <p className="gl-err" role="alert">
          {error}
        </p>
      )}
      {heavy && <p className="gl-meta">{PEOPLE_KEPT}</p>}
      <div className="gl-acts">
        {!heavy && (
          <Button type="submit" variant="primary" size="lg" disabled={saving || (typed.v.words ?? "").trim().length < 3}>
            {saving ? "Saving" : "Next"}
          </Button>
        )}
        {onCancel && (
          <Button variant="quiet" disabled={saving} onClick={() => { typed.clear(); onCancel(); }}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function YearDraft({ draft, days }: { draft: DraftCard; days: number[] }) {
  const [rewrite, setRewrite] = useState(false);
  const focusNext = useFocusNext();
  const words = () => {
    setRewrite(true);
    focusNext(`year-form-${draft.slot}`);
  };
  if (rewrite) return <YearForm slot={draft.slot} year={draft.year} days={days} initial={draft} onCancel={() => setRewrite(false)} />;
  return (
    <section className="gl-form" aria-label={placeName(draft.slot)}>
      <p className="gl-h">{placeName(draft.slot)}</p>
      {(draft.phase === "FRAME" || draft.phase === "SIZE") && <Reading draft={draft} onWords={words} />}
      {draft.phase === "CHOOSE" && draft.size && <Choose key={[draft.hoursPerWeek, draft.days.join(), timesAsTyped(draft.times)].join("|")} draft={draft} sized={draft.size} onWords={words} />}
      {draft.phase === "ASK" && <Questions key={draft.questions.map((q) => q.text).join()} draft={draft} onWords={words} />}
      {draft.phase === "CONFIRM" && draft.frame && <Confirm key={draft.frame.result} draft={draft} frame={draft.frame} onWords={words} />}
      {draft.phase === "REFUSED" && (
        <>
          <h2 className="gl-lead">{draft.words}</h2>
          <p className="gl-text">{draft.refusal || "This one can't be planned here."}</p>
          <div className="gl-acts">
            <Button variant="primary" onClick={words}>
              Change it
            </Button>
            <Away id={draft.id} />
          </div>
        </>
      )}
    </section>
  );
}
/** What was written isn't kept, so it is asked twice. */
function Away({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { sure, tap } = useTwice(() => {
    setBusy(true);
    setError(null);
    void reach(() => putYearAway(id)).then((r) => {
      setBusy(false);
      if (!r.ok) setError(r.error);
    });
  });
  return (
    <>
      <Button variant="quiet" disabled={busy} onClick={tap}>
        {sure ? "Sure? Delete it" : "Delete it"}
      </Button>
      {error && <p className="gl-err" role="alert">{error}</p>}
    </>
  );
}

function Reading({ draft, onWords }: { draft: DraftCard; onWords: () => void }) {
  const run = useYearRunner(draft.id);
  return (
    <>
      <h2 className="gl-lead">{draft.words}</h2>
      {run.state === "running" ? (
        <p className="gl-text yr-busy" role="status">
          {draft.phase === "SIZE" ? "Counting how much work this is, and what your year can hold of it. A minute or two." : "Working out what your year has to end with. About a minute."}
        </p>
      ) : (
        <p className="gl-text" role="status">
          {run.error ?? "It didn't work this time. Nothing you wrote is lost."}
        </p>
      )}
      <div className="gl-acts">
        {run.state !== "running" && (
          <Button variant="primary" onClick={run.again}>
            Try again
          </Button>
        )}
        <Button variant="quiet" onClick={onWords}>
          Change my words
        </Button>
        <Away id={draft.id} />
      </div>
    </>
  );
}

/** Where this year's part leads: the years after it, a line each, and the end. */
export function RoadList({ road }: { road: RoadLine[] }) {
  return (
    <>
      <dl className="yr-facts">{road.map((r) => <div key={r.when}><dt>{r.when}</dt><dd>{r.what}</dd></div>)}</dl>
      <p className="gl-meta">Later years are a direction, not a promise. Each is counted again when it comes.</p>
    </>
  );
}

const HOURS_MOST = 40;
/** The goal is bigger than the year. Its time can be changed here, and everything below follows at once: nothing is asked again for it. */
function Choose({ draft, sized, onWords }: { draft: DraftCard; sized: NonNullable<DraftCard["size"]>; onWords: () => void }) {
  const id = useId();
  const { size, from, year } = sized;
  const even = longDays(draft.hoursPerWeek, draft.days);
  const same = draft.times === null || JSON.stringify(draft.times) === JSON.stringify(even);
  const [days, setDays] = useState(draft.days);
  const [hours, setHours] = useState(String(draft.hoursPerWeek));
  const [times, setTimes] = useState(same ? "" : timesAsTyped(draft.times));
  const [open, setOpen] = useState(!same);
  const [busy, setBusy] = useState<Choice>(null);
  const [error, setError] = useState<string | null>(null);
  const t = timeOf(hours, times, days);
  const valid = days.length > 0 && t.hoursPerWeek >= 0.5 && t.hoursPerWeek <= HOURS_MOST;
  const time = { hoursPerWeek: valid ? t.hoursPerWeek : draft.hoursPerWeek, days: valid ? days : draft.days, times: t.times ?? longDays(t.hoursPerWeek, days) };
  const look = lookAt(size, time, from, year);
  const fits = look.verdict !== "BIG";
  const part = look.part === null ? null : size.stages[look.part];
  const later = part ? laterOf(size, part) : [];
  const road = part && !fits ? roadLines({ size, choice: "PART", part: look.part, year }, time, from) : [];
  // More than four hours a day are never planned: past that more hours change nothing, so the button stops there.
  const most = Math.min(HOURS_MOST, mostHours(days));
  const full = t.hoursPerWeek >= most;
  const step = (by: number) => setHours((h) => { const n = Number(h) || 1; return String(Math.min(most, Math.max(1, by > 0 ? Math.floor(n) + 1 : Math.ceil(n) - 1))); });
  const until = `${untilWords(look)}${from === `${year}-01-01` && !look.own ? ` ${year}` : ""}`;
  const weeks = Math.max(1, Math.round((Date.parse(look.until) - Date.parse(from)) / (7 * 86_400_000)));
  const heading = look.verdict === "TIGHT" ? "With this time it is a tight fit" : fits ? "With this time it fits" : look.own ? "This is more than fits before your day" : look.aYear ? "This is more than what is left of this year" : look.far ? "This takes more than a few years" : "This is bigger than one year";
  async function choose(choice: "PART" | "ALL") {
    setBusy(choice);
    setError(null);
    const changed = days.join() !== draft.days.join() || t.hoursPerWeek !== draft.hoursPerWeek || times !== (same ? "" : timesAsTyped(draft.times));
    const r = await chooseYear(draft.id, { choice, ...(changed ? { ...t, days } : {}) }).catch(() => ({ ok: false as const, error: LOST }));
    setBusy(null);
    if (!r.ok) setError(r.error);
  }
  return (
    <>
      <div className="gl-part yr-size" aria-live="polite">
        <h2 className="gl-big">{heading}</h2>
        <p className="gl-meta">{draft.words}</p>
        {sized.moved && <p className="gl-text">{sized.moved === "YEAR" ? `This is now a goal for ${year}, so what fits in it has changed.${look.own ? ` If the day you named is in ${year - 1}, change your words.` : ""}` : sized.moved === "DAY" ? "The day this was for has passed. Change your words if it is for something else now." : "Less of the year is left than when this was worked out, so what fits in it has changed."} Choose once more.</p>}
        {valid && <p className="gl-text">
          {look.byWeeks ? `All of it takes roughly ${weeksWords(size.weeks)}, whatever the hours. There is time for ${weeksWords({ low: weeks, high: weeks })} ${until}.`
            : `All of it takes roughly ${rangeWords(look.needs)} from where you are now. You have ${hoursThere(look.hours)} ${until}.`}
          {!fits && !look.own && ` At this pace: ${yearsWords(look)}.`}
          {look.verdict === "TIGHT" && " It is tight: there is no slack."}
        </p>}
        {size.limit && <p className="gl-text"><b>Not only hours</b> {size.limit}</p>}
        {dayNote(size, look) && <p className="gl-text">{dayNote(size, look)}</p>}
        {look.waits && <p className="gl-text">Little of this year is left. Set it up from 1 December and it has all of {year + 1}: then it fits.</p>}
      </div>
      {open ? (
        <>
          <Days value={days} onChange={(d) => { setDays(d); setTimes(timesFor(times, d)); }} />
          <Hours id={id} days={days} hours={hours} times={times} onHours={setHours} onTimes={setTimes} />
        </>
      ) : (
        <div className="yr-step" role="group" aria-label="Hours a week">
          <span>Hours a week</span>
          <Button variant="secondary" aria-label="An hour less" disabled={Number(hours) <= 1} onClick={() => step(-1)}>&minus;</Button>
          <output>{hours}</output>
          <Button variant="secondary" aria-label="An hour more" disabled={full} onClick={() => step(1)}>+</Button>
          <Button variant="quiet" onClick={() => setOpen(true)}>Days</Button>
        </div>
      )}
      {!valid && <p className="gl-err" role="alert">{days.length === 0 ? "Choose at least one day." : `Between 0.5 and ${HOURS_MOST} hours a week.`}</p>}
      {valid && full && most < HOURS_MOST && <p className="gl-meta" role="status">Your days are full at 4 hours each. Add a day for more.</p>}
      {part && !fits && (
        <div className="gl-card yr-partcard">
          <h3 className="gl-h">This year&apos;s part</h3>
          <p className="gl-lead">{part.result}</p>
          <p className="gl-text">{look.shortByWeeks ? weeksWords(part.weeks) : rangeWords(part.hours)}{look.shortByWeeks ? ". Even this takes longer than there is, whatever the hours: expect a part of it." : look.short ? ". Even this takes more than you have: give it more time, or expect a part of it." : look.own ? `, ${untilWords(look)}.` : "."}</p>
          {later.length > 0 && <p className="gl-text"><b>{look.own ? "More than fits before your day" : size.soon ? "More than fits this year" : "Kept for later, so this year isn\u2019t spread thin"}</b> {later.join(", ")}</p>}
        </div>
      )}
      {road.length > 1 && <div className="yr-then"><h3 className="gl-h">Where this leads</h3><RoadList road={road.slice(1)} /></div>}
      {error && <p className="gl-err" role="alert">{error}</p>}
      <div className="gl-acts">
        {part && !fits && <Button variant="primary" size="lg" disabled={busy !== null || !valid} onClick={() => void choose("PART")}>{busy === "PART" ? "Saving" : "Do this year's part"}</Button>}
        <Button variant={part && !fits ? "secondary" : "primary"} size={part && !fits ? undefined : "lg"} disabled={busy !== null || !valid} onClick={() => void choose("ALL")}>{busy === "ALL" ? "Saving" : fits ? "Plan all of it" : "Try all of it this year anyway"}</Button>
        <Button variant="quiet" disabled={busy !== null} onClick={onWords}>Change my words</Button>
        <Away id={draft.id} />
      </div>
      <p className="gl-meta">An AI&apos;s estimate of the hours. It can be wrong.</p>
    </>
  );
}

function Questions({ draft, onWords }: { draft: DraftCard; onWords: () => void }) {
  const id = useId();
  const [said, setSaid] = useState<string[]>(() => draft.questions.map(() => ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heavy = useMemo(() => needsPeople(said.join("\n")), [said]);
  const put = (i: number, v: string) => setSaid((x) => x.map((a, k) => (k === i ? v : a)));
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || heavy) return;
    setSaving(true);
    setError(null);
    const r = await answerYear(draft.id, said).catch(() => ({ ok: false as const, error: LOST }));
    setSaving(false);
    if (!r.ok) setError(r.error);
  }
  return (
    <form className="gl-form" onSubmit={(e) => void submit(e)}>
      <h2 className="gl-lead">{draft.questions.length === 1 ? "One question first" : "A few questions first"}</h2>
      <p className="gl-meta">{draft.words}</p>
      {draft.questions.map((q, i) => (
        <div className="gl-field" key={q.text}>
          <label className="gl-label" htmlFor={`${id}-${i}`}>
            {q.text}
          </label>
          {q.options.length > 0 && (
            <div className="gl-opts">
              {q.options.map((o) => (
                <button key={o} type="button" className="gl-opt" aria-pressed={said[i] === o} onClick={() => put(i, said[i] === o ? "" : o)}>
                  {o}
                </button>
              ))}
            </div>
          )}
          <input id={`${id}-${i}`} className="input" maxLength={400} value={said[i]} onChange={(e) => put(i, e.target.value)} placeholder={q.options.length > 0 ? "Or in your own words" : "In your own words"} />
        </div>
      ))}
      {heavy && <People />}
      {error && (
        <p className="gl-err" role="alert">
          {error}
        </p>
      )}
      <div className="gl-acts">
        {!heavy && (
          <Button type="submit" variant="primary" size="lg" disabled={saving}>
            {saving ? "Saving" : said.some((s) => s.trim()) ? "Next" : "I don't know, go on"}
          </Button>
        )}
        <Button variant="quiet" onClick={onWords}>
          Change my words
        </Button>
        <Away id={draft.id} />
      </div>
    </form>
  );
}

type Line = "result" | "because" | "proof";
const LINES: [Line, string, number][] = [
  ["result", "By the end of the year", RESULT_MAX],
  ["because", "Why", WHY_MAX],
  ["proof", "How you show it", PROOF_MAX],
];
function Confirm({ draft, frame, onWords }: { draft: DraftCard; frame: NonNullable<DraftCard["frame"]>; onWords: () => void }) {
  const id = useId();
  const [v, setV] = useState<Record<Line, string>>({ result: frame.result, because: frame.because, proof: frame.proof });
  const [edit, setEdit] = useState(false);
  const needs = frame.needs;
  const [leave, setLeave] = useState<number[]>(() => leftOf(needs));
  const [early, setEarly] = useState(true);
  // Ticked into this year it has months of its own.
  const small = frame.early && (frame.early.need === null || leave.includes(frame.early.need)) ? frame.early : null;
  const heavy = useMemo(() => needsPeople(Object.values(v).join("\n")), [v]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusNext = useFocusNext();
  async function start() {
    setSaving(true);
    setError(null);
    const r = await startYear(draft.id, { ...v, ...(needs.length ? { leave } : {}), ...(small && !early ? { early } : {}) }).catch(() => ({ ok: false as const, error: LOST }));
    setSaving(false);
    if (!r.ok) setError(r.error);
  }
  async function again() {
    setSaving(true);
    setError(null);
    const r = await chooseYear(draft.id, { choice: "AGAIN" }).catch(() => ({ ok: false as const, error: LOST }));
    setSaving(false);
    if (!r.ok) setError(r.error);
  }
  return (
    <>
      {edit ? (
        LINES.map(([k, label, max]) => (
          <Field key={k} label={label} id={`${id}-${k}`}>
            <textarea id={`${id}-${k}`} className="input" rows={3} maxLength={max} value={v[k]} data-focus={`year-${k}`} onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))
      ) : (
        <>
          <h2 className="gl-big">{v.result}</h2>
          <dl className="yr-facts">
            <div><dt>Why</dt><dd>{v.because}</dd></div>
            <div><dt>How you show it</dt><dd>{v.proof}</dd></div>
            {frame.hardPart && <div><dt>Where people get stuck</dt><dd>{frame.hardPart}</dd></div>}
          </dl>
          {frame.changed && <div className="gl-part"><h3 className="gl-h">What I changed from your words</h3><p className="gl-text">{frame.changed}</p></div>}
          {draft.sized.map((x) => <p key={x} className="gl-text">{x}</p>)}
          {draft.road.length > 1 && <div className="yr-then"><h3 className="gl-h">Where this leads</h3><RoadList road={draft.road.slice(1)} /></div>}
          {frame.watch.length > 0 && (
            <div className="gl-part">
              <h3 className="gl-h">Not in your hands</h3>
              <ul className="gl-bul">{frame.watch.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}
        </>
      )}
      <Takes needs={needs} leave={leave} onLeave={setLeave} note={tickedLine(v.result === frame.result ? draft.sizing : null, tickedOf(needs, leave), draft.look, draft.look?.hours ?? 0)} />
      {small && (
        <div className="gl-part">
          <h3 className="gl-h">Started small now</h3>
          <p className="gl-text">{small.do} A few minutes once a week, because this only grows with time.</p>
          <div className="yr-take"><label><input type="checkbox" checked={early} onChange={(e) => setEarly(e.target.checked)} /><span>{small.what}</span></label></div>
        </div>
      )}
      {!heavy && <p className="gl-meta">{WRITTEN_BY_AI}</p>}
      {heavy && <><People /><p className="gl-meta">{PEOPLE_KEPT}</p></>}
      {error && (
        <p className="gl-err" role="alert">
          {error}
        </p>
      )}
      <div className="gl-acts">
        {!heavy && (
          <Button variant="primary" size="lg" disabled={saving || LINES.some(([k]) => !v[k].trim()) || noneLeft(needs, leave)} onClick={() => void start()}>
            {saving ? "Starting" : draft.slot === 0 ? "Start my year" : "Start it"}
          </Button>
        )}
        {!edit && (
          <Button variant="quiet" disabled={saving} onClick={() => { setEdit(true); focusNext("year-result"); }}>
            Change a line
          </Button>
        )}
        {draft.chosen && (
          <Button variant="quiet" disabled={saving} onClick={() => void again()}>
            Choose again
          </Button>
        )}
        <Button variant="quiet" disabled={saving} onClick={onWords}>
          Start over
        </Button>
        <Away id={draft.id} />
      </div>
    </>
  );
}
