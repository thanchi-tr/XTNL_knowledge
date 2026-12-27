"use client";

/**
 * Putting ideas where they belong (actions/taxonomy.ts). A Domain is called a Topic on screen.
 *
 *   MoveIdea      an idea to another Topic, in any Field: one list, then Move (IdeaDetail, beside Edit)
 *   RenameField   the Field page's own name
 *   TopicTools    a Topic on the Field page: rename it, or merge it into another (asked again in place first)
 */
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { mergeDomains, moveIdea, renameDomain, renameField, topicChoices, type MovedIdea, type TaxonomyResult } from "@/app/actions/taxonomy";
import { Button } from "@/components/ui/Button";
import { useFocusNext } from "./focus";

const OFFLINE = "Couldn't reach the server. Try again.";
const NAME_MAX = 80;

/** Runs one action: busy while it is out, its refusal (or a lost connection) as words. */
function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function run<T>(act: () => Promise<TaxonomyResult<T>>, onDone: (value: T) => void) {
    setError(null);
    start(async () => {
      const res = await act().catch((): TaxonomyResult<T> => ({ ok: false, error: OFFLINE }));
      if (res.ok) onDone(res.value);
      else setError(res.error);
    });
  }
  return { error, pending, run, clear: () => setError(null) };
}

/** Puts focus on what just opened, so the keyboard is never left on a button that is gone. */
function useFocusOnOpen<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => ref.current?.focus(), []);
  return ref;
}

function Failed({ error }: { error: string | null }) {
  return error ? (
    <p className="st-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function MoveIdea({ idea, onCancel, onMoved }: { idea: { id: string; domainId: string }; onCancel: () => void; onMoved: (to: MovedIdea) => void }) {
  const id = useId();
  const [fields, setFields] = useState<Awaited<ReturnType<typeof topicChoices>> | "failed" | null>(null);
  const [to, setTo] = useState("");
  const { error, pending, run } = useAction();
  const form = useFocusOnOpen<HTMLFormElement>();

  useEffect(() => {
    let cancelled = false;
    topicChoices().then(
      (rows) => !cancelled && setFields(rows),
      () => !cancelled && setFields("failed")
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label="Move this idea"
      className="fld-tools"
      onSubmit={(e) => {
        e.preventDefault();
        if (to) run(() => moveIdea(idea.id, to), onMoved);
      }}
    >
      <div>
        <label className="st-label" htmlFor={id}>
          Move to
        </label>
        <select id={id} className="st-input" value={to} onChange={(e) => setTo(e.target.value)} disabled={!Array.isArray(fields) || pending}>
          <option value="">{fields === null ? "Loading topics…" : "Choose a topic"}</option>
          {Array.isArray(fields) &&
            fields
              .filter((f) => f.topics.length > 0)
              .map((f) => (
                <optgroup key={f.id} label={f.name}>
                  {f.topics.map((t) => (
                    <option key={t.id} value={t.id} disabled={t.id === idea.domainId}>
                      {t.id === idea.domainId ? `${t.name} (now)` : t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
        </select>
        <p className="st-hint">Its level, due date and history stay with it.</p>
      </div>
      <Failed error={fields === "failed" ? "Couldn't load the topics. Close this and try again." : error} />
      <div className="st-row">
        <Button type="submit" variant="primary" disabled={!to || pending}>
          {pending ? "Moving…" : "Move"}
        </Button>
        <Button variant="quiet" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function NameForm({ label, name, save, onSaved }: { label: string; name: string; save: (name: string) => Promise<TaxonomyResult<unknown>>; onSaved: (name: string) => void }) {
  const id = useId();
  const [value, setValue] = useState(name);
  const { error, pending, run } = useAction();
  const next = value.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (next && next !== name) run(() => save(next), () => onSaved(next));
      }}
    >
      <label className="st-label" htmlFor={id}>
        {label}
      </label>
      <div className="fld-name">
        <input id={id} type="text" className="st-input" value={value} maxLength={NAME_MAX} autoComplete="off" onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!next || next === name || pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
      <Failed error={error} />
    </form>
  );
}

export function RenameField({ id, name, onSaid }: { id: string; name: string; onSaid: (what: string) => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (open) box.current?.querySelector("input")?.focus();
  }, [open]);
  return (
    <div className="fld-tools" ref={box}>
      {open && (
        <NameForm
          label="Field name"
          name={name}
          save={(v) => renameField(id, v)}
          onSaved={(to) => {
            setOpen(false);
            onSaid(`Renamed to ${to}.`);
            router.refresh();
          }}
        />
      )}
      <Button variant="quiet" className="lib-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close" : "Rename field"}
      </Button>
    </div>
  );
}

/** What "Edit topic" opens. `others`: the Field's other Topics. */
export function TopicTools({ topic, others, onDone }: { topic: { id: string; name: string }; others: readonly { id: string; name: string }[]; onDone: (what: string) => void }) {
  const id = useId();
  const router = useRouter();
  const [into, setInto] = useState("");
  const { error, pending, run, clear } = useAction();
  const target = others.find((t) => t.id === into);
  const box = useFocusOnOpen<HTMLDivElement>();
  const focusNext = useFocusNext();
  const done = (what: string) => {
    onDone(what);
    router.refresh();
  };
  return (
    <div className="fld-tools" ref={box} tabIndex={-1} role="group" aria-label={`Edit ${topic.name}`}>
      <NameForm label="Topic name" name={topic.name} save={(v) => renameDomain(topic.id, v)} onSaved={(to) => done(`Renamed to ${to}.`)} />
      {others.length > 0 && (
        <div>
          <label className="st-label" htmlFor={id}>
            Merge into
          </label>
          <select
            id={id}
            data-focus="merge-into"
            className="st-input"
            value={target ? into : ""}
            disabled={pending}
            onChange={(e) => {
              setInto(e.target.value);
              clear();
            }}
          >
            <option value="">Keep it apart</option>
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {target && (
        <div className="fld-tools" role="group" aria-label={`Merge ${topic.name} into ${target.name}`}>
          <p className="st-note">{`Every idea in ${topic.name} moves into ${target.name}, archived ones too, and ${topic.name} is removed. This can't be undone.`}</p>
          <div className="st-row">
            <Button variant="danger" disabled={pending} onClick={() => run(() => mergeDomains(topic.id, target.id), () => done(`${topic.name} is now part of ${target.name}.`))}>
              {pending ? "Merging…" : "Merge"}
            </Button>
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setInto("");
                clear();
                focusNext("merge-into");
              }}
            >
              Keep both
            </Button>
          </div>
        </div>
      )}
      <Failed error={error} />
    </div>
  );
}
