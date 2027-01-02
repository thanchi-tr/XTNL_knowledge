"use client";

/**
 * Setting a goal of the year: what should be true by its end, why, where the user is now, and the time it has. Then, where
 * the app needs to know more, its questions; then the goal as it understood it, every line open to the user's own words.
 * What is typed is kept on this device until it is saved (useTyped.ts).
 */
import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { answerYear, createYear, putYearAway, startYear } from "@/app/actions/year";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { Button } from "@/components/ui/Button";
import { useFocusNext } from "@/components/library/focus";
import { useTyped } from "@/components/goals/useTyped";
import { reach } from "@/lib/reach";
import { needsPeople } from "@/lib/mind-support";
import { LONGEST_SITTING, PROOF_MAX, RESULT_MAX, WHY_MAX } from "@/lib/year-goal";
import type { NeedView } from "@/lib/year-goal-view";
import type { DraftCard } from "@/lib/year-goal-page";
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
export function Takes({ needs, leave, onLeave }: { needs: readonly NeedView[]; leave: number[]; onLeave: (x: number[]) => void }) {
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
      {draft.phase === "FRAME" && <Reading draft={draft} onWords={words} />}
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
          Working out what your year has to end with. About a minute.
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
  const heavy = useMemo(() => needsPeople(Object.values(v).join("\n")), [v]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusNext = useFocusNext();
  async function start() {
    setSaving(true);
    setError(null);
    const r = await startYear(draft.id, needs.length ? { ...v, leave } : v).catch(() => ({ ok: false as const, error: LOST }));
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
          {frame.changed && <p className="gl-meta">{frame.changed}</p>}
          {frame.watch.length > 0 && (
            <div className="gl-part">
              <h3 className="gl-h">Not in your hands</h3>
              <ul className="gl-bul">{frame.watch.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>
          )}
        </>
      )}
      <Takes needs={needs} leave={leave} onLeave={setLeave} />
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
        <Button variant="quiet" disabled={saving} onClick={onWords}>
          Start over
        </Button>
        <Away id={draft.id} />
      </div>
    </>
  );
}
