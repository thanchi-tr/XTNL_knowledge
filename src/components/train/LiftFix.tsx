"use client";

/**
 * "Fix sets": a finished lift's sets, to correct a figure noticed after Finish (Recent sessions, the Finish summary).
 * The list carries only the lift's header, so opening it reads the sets once (actions/training.ts readLift, a read).
 * Each set is the logger's own row (SetRow): a figure or ✓ opens Fix, the number chip its kind, Delete set asks twice.
 * The server checks every change again and keeps the lift's day, its time and what it counted as; a change after Finish
 * moves the records and is never a new best (training-server editSetCore, deleteSetCore). Nothing here pays or takes
 * anything back: a lift is a record.
 */
import { startTransition, useEffect, useEffectEvent, useId, useState } from "react";
import type { WeightUnit } from "@/lib/weight";
import { announce } from "@/lib/celebrate";
import { reach } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { SET_KIND_OPTIONS, kindOptionsOf, setChipOf, setLineOf, setTextOf, withKindOption, type MovementResolver, type SetKindOption } from "@/lib/training";
import type { LiftEntryView, LiftSessionView, LiftSetView } from "@/lib/training-server";
import type { EditLiftSetInput } from "@/app/actions/training";
import { LIFT_COPY, fieldOf, fixChangeOf, fixDraftOf, fixValuesOf, linksBeside, linksOf, rowFieldsOf, rowWordOf, rowsOf, type FixDraft, type LiftActions } from "./lift-model";
import { PlateMath, loadLineOf } from "./PlateMath";
import { SetRow } from "./SetRow";
import { focusIfLost } from "./focus";

export interface LiftFixProps {
  sessionId: string;
  unit: WeightUnit;
  resolve: MovementResolver;
  readLift: NonNullable<LiftActions["readLift"]>;
  actions: Pick<LiftActions, "editLiftSet" | "deleteLiftSet">;
  /** A set was changed or deleted: the summary reads itself again. */
  onChanged?: () => void;
  /** A fixture's lift, shown with no read. */
  initial?: LiftSessionView | null;
}

export function LiftFix({ sessionId, unit, resolve, readLift, actions, onChanged, initial = null }: LiftFixProps) {
  const id = useId();
  const [lift, setLift] = useState<LiftSessionView | null>(initial);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [fix, setFix] = useState<FixDraft | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ setId: string; text: string } | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const load = useEffectEvent((live: () => boolean) => {
    void reach(() => readLift(sessionId)).then((res) => {
      if (!live()) return;
      if (res.ok) setLift(res.value);
      setFailed(res.ok ? null : res.error);
    });
  });
  const given = initial != null;
  useEffect(() => {
    if (given) return;
    let on = true;
    load(() => on);
    return () => {
      on = false;
    };
  }, [sessionId, tries, given]);

  /** One entry's sets changed on the page, as the server answered. */
  const setsOf = (entryId: string, fn: (sets: LiftSetView[]) => LiftSetView[]) =>
    setLift((l) => (l ? { ...l, entries: l.entries.map((e) => (e.id === entryId ? { ...e, sets: fn(e.sets) } : e)) } : l));

  function edit(e: LiftEntryView, set: LiftSetView, change: Omit<EditLiftSetInput, "setId">, back: () => HTMLElement | null) {
    setBusy(set.id);
    setError(null);
    setSaid(null);
    startTransition(async () => {
      const res = await reach(() => actions.editLiftSet({ setId: set.id, ...change }));
      setBusy(null);
      focusIfLost(back);
      if (!res.ok) {
        setError({ setId: set.id, text: res.error });
        return;
      }
      const s = res.value.set;
      setsOf(e.id, (sets) => sets.map((x) => (x.id === s.id ? s : x)));
      setFix((f) => (f?.setId === set.id ? null : f));
      const m = resolve(e.movementKey);
      const line = m ? `Changed to ${setLineOf(s, m, unit)}.` : "Changed.";
      setSaid(line);
      announce(line);
      onChanged?.();
    });
  }

  function save(e: LiftEntryView, set: LiftSetView, back: () => HTMLElement | null) {
    const m = resolve(e.movementKey);
    if (!m || !fix || fix.setId !== set.id) return;
    const change = fixChangeOf(fix, set, e.sets, m, unit, e.bodyKg);
    if (!change.ok) {
      setError({ setId: set.id, text: change.error });
      return;
    }
    edit(e, set, change.value, back);
  }

  function setKind(e: LiftEntryView, set: LiftSetView, option: SetKindOption, back: () => HTMLElement | null) {
    const next = withKindOption({ ord: set.ord, kind: set.kind, chainOf: set.chainOf, toFailure: set.toFailure, amrap: set.amrap, rir: set.rir }, option, linksBeside(e.sets, set.id));
    setMenu(null);
    if (next) edit(e, set, { kind: next.kind, chainOf: next.chainOf, toFailure: next.toFailure, amrap: next.amrap, rir: next.rir }, back);
    else focusIfLost(back);
  }

  function remove(e: LiftEntryView, set: LiftSetView) {
    if (!fix || fix.setId !== set.id) return;
    if (!fix.armed) {
      setFix({ ...fix, armed: true });
      return;
    }
    setBusy(set.id);
    setError(null);
    setSaid(null);
    startTransition(async () => {
      const res = await reach(() => actions.deleteLiftSet(set.id));
      setBusy(null);
      if (!res.ok) {
        setFix((f) => (f ? { ...f, armed: false } : f));
        setError({ setId: set.id, text: res.error });
        return;
      }
      setsOf(e.id, (sets) => sets.filter((x) => x.id !== set.id));
      setFix(null);
      setSaid("Set deleted.");
      announce("Set deleted.");
      focusIfLost(() => document.getElementById(`${id}-h`));
      onChanged?.();
    });
  }

  const shown = lift?.entries.filter((e) => e.sets.length > 0) ?? [];
  return (
    <section className="wt-lift-fix" aria-labelledby={`${id}-h`}>
      <h4 id={`${id}-h`} tabIndex={-1} className="wt-lift-name">
        {LIFT_COPY.FIX_SETS}
      </h4>
      {!lift && !failed && <p className="t-meta wt-lift-msg">{LIFT_COPY.FIX_LOADING}</p>}
      {failed && !lift && (
        <>
          <p className="t-meta wt-msg" role="alert">
            {failed}
          </p>
          <div className="wt-lift-acts">
            <Button
              variant="secondary"
              onClick={() => {
                setFailed(null);
                setTries((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        </>
      )}
      {lift && shown.length === 0 && <p className="t-meta wt-lift-msg">{LIFT_COPY.FIX_NONE}</p>}
      {said && <p className="t-meta wt-lift-msg">{said}</p>}
      {shown.map((e) => {
        const m = resolve(e.movementKey);
        if (!m) return null;
        const fields = rowFieldsOf(m, unit);
        const rows = rowsOf(e.sets, []);
        const links = linksOf(rows);
        return (
          <div key={e.id} className="wt-lift-entry" role="group" aria-label={m.name}>
            <h5 className="wt-lift-name">{m.name}</h5>
            <div className="wt-lift-cols" aria-hidden="true">
              <span>Set</span>
              <span>{fields.a ? fields.aHead : ""}</span>
              <span>{fields.b ? fields.bHead : ""}</span>
              <span />
            </div>
            {rows.map((r, i) => {
              if (r.type !== "set") return null;
              const s = r.set;
              const chip = setChipOf(links, r.ord);
              const word = rowWordOf(s.kind, chip);
              const rowId = `${id}-${e.ord}-${i}`;
              const fixing = fix?.setId === s.id;
              const why = error?.setId === s.id ? error.text : null;
              const errId = `${rowId}-err`;
              const chipAt = () => document.querySelector<HTMLElement>(`[data-row="${rowId}"] .wt-lift-chip`);
              const options = kindOptionsOf({ ord: s.ord, kind: s.kind, chainOf: s.chainOf, toFailure: s.toFailure, amrap: s.amrap, rir: s.rir }, links.filter((_, j) => j !== i), m);
              const flagLine = setLineOf(s, m, unit).slice(setTextOf(s, m, unit).length).replace(/^ · /, "");
              const open = (key?: string) => {
                setMenu(null);
                setError(null);
                setSaid(null);
                setFix(fixDraftOf(s, unit));
                const at = key ?? fields.a ?? fields.b;
                if (at) requestAnimationFrame(() => document.getElementById(`${rowId}-${at}`)?.focus());
              };
              return (
                <SetRow
                  key={r.key}
                  id={rowId}
                  chip={chip}
                  chipLabel={`${word}, logged. Its kind`}
                  state={fixing ? "fix" : "saved"}
                  a={fields.a ? fieldOf(fields.a, r, m, unit, fix, word) : null}
                  b={fields.b ? fieldOf(fields.b, r, m, unit, fix, word) : null}
                  onChange={(field, value) => {
                    setError(null);
                    setFix((f) => (f ? { ...f, [field]: value, armed: false } : f));
                  }}
                  doneLabel={fixing ? `Save ${word.toLowerCase()}` : `${word} logged: ${setLineOf(s, m, unit)}. Fix it`}
                  onDone={() => (fixing ? save(e, s, chipAt) : open())}
                  onOpenFix={open}
                  onChip={() => setMenu((x) => (x === s.id ? null : s.id))}
                  menuOpen={menu === s.id}
                  busy={busy != null}
                  errorId={why ? errId : null}
                >
                  {fixing && fix && <PlateMath line={loadLineOf(m, fixValuesOf(fix, m, unit).weightKg, e.bodyKg, unit)} />}
                  {!fixing && flagLine && <p className="wt-lift-line">{flagLine}</p>}
                  {busy === s.id && <p className="wt-lift-line">Saving…</p>}
                  {why && (
                    <p id={errId} className="t-meta wt-msg" role="alert">
                      {why}
                    </p>
                  )}
                  {fixing && fix && (
                    <div className="wt-lift-acts">
                      <Button
                        variant="quiet"
                        onClick={() => remove(e, s)}
                        onBlur={() => setFix((f) => (f?.armed ? { ...f, armed: false } : f))}
                        disabled={busy != null}
                        aria-label={fix.armed ? `Sure? Delete ${word.toLowerCase()}` : `Delete set: ${word.toLowerCase()}`}
                      >
                        {fix.armed ? "Sure? Delete" : "Delete set"}
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => {
                          setFix(null);
                          setError(null);
                          focusIfLost(chipAt);
                        }}
                        disabled={busy != null}
                      >
                        Cancel
                      </Button>
                    </div>
                  )}
                  {menu === s.id && (
                    <div className="wt-ex-opts wt-lift-menu" role="group" aria-label={`${word}: kind`}>
                      {SET_KIND_OPTIONS.filter((o) => options.includes(o.key)).map((o) => (
                        <ChipButton
                          key={o.key}
                          pressed={o.key === "FAILURE" ? s.toFailure : o.key === "AMRAP" ? s.amrap : s.kind === o.key}
                          onClick={() => setKind(e, s, o.key, chipAt)}
                          disabled={busy != null}
                        >
                          {o.label}
                        </ChipButton>
                      ))}
                    </div>
                  )}
                </SetRow>
              );
            })}
          </div>
        );
      })}
    </section>
  );
}
