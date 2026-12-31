"use client";

/**
 * Log a weigh-in: one figure in the user's unit (the suffix button switches
 * kg/lb and saves the unit), a 'Yesterday' toggle, and one 44 px button that
 * reads 'Update today' once today has a reading (one per life day: a second
 * one replaces it). Errors are said inline; a save is announced politely and
 * the action re-renders the page in its own response (refresh: true). A
 * saved unit is handed to the capture sheet as well (saveWeightUnit). Nothing
 * is paid for a weigh-in. A dropped connection is said inline too, with the
 * figure kept. "Yesterday" on a page whose day is over (`dayOver`) is not
 * sent: which day it means has changed, so the form asks for a look first.
 * With `keep` (the page's form) what is typed is kept on this device until it
 * is saved. A figure stays the day's it was typed for: typed yesterday and not
 * saved, it is yesterday's; one older than that can't be saved here, so it goes.
 */
import { useEffect, useId, useState, useTransition, type FormEvent } from "react";
import { todayKey, type DayKey } from "@/lib/life-day";
import type { WeightUnit, WeightView } from "@/lib/weight";
import { announce } from "@/lib/celebrate";
import { reach } from "@/lib/reach";
import { Button } from "@/components/ui/Button";
import { isFormOf, useKeptDraft } from "@/components/home/useKeptDraft";
import { saveWeightUnit } from "@/components/capture/capture-store";
import { ChipButton } from "@/components/ui/Chip";
import { logLabel, parseFigure, yesterdayOf } from "./weight-copy";
import { REFRESH, wasReplaced, type WeightActions } from "./types";
import { DAY_MOVED_ON } from "./DayTurn";
import { KeptLine } from "./KeptLine";

/** What is kept: the figure, the unit it is in and the day it is for. */
const NO_WEIGHT = { text: "", unit: "", day: "" };
const isWeight = isFormOf(NO_WEIGHT);

export function WeightForm({
  view,
  today,
  actions,
  dayOver,
  keep = false,
  clock = todayKey,
}: {
  view: WeightView;
  today: DayKey;
  actions: WeightActions;
  /** True when the page's day is over (the card then asks for the page again). */
  dayOver?: () => boolean;
  /** Keep what is typed on this device until it is saved. */
  keep?: boolean;
  /** The day it is while typing: a page left open overnight still says yesterday's. */
  clock?: () => DayKey;
}) {
  const id = useId();
  const draft = useKeptDraft("weight", NO_WEIGHT, isWeight, keep);
  const [picked, setPicked] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [unit, setUnit] = useState<WeightUnit>(view.unit);
  const [seenUnit, setSeenUnit] = useState<WeightUnit>(view.unit);
  const [pending, startTransition] = useTransition();
  const [unitPending, startUnit] = useTransition();

  // The saved unit wins once the server answers (adjusting state during render, not in an effect).
  if (seenUnit !== view.unit) {
    setSeenUnit(view.unit);
    setUnit(view.unit);
  }

  const yKey = yesterdayOf(today);
  const typedDay = draft.value.day;
  /** Typed for a day this form can no longer save. */
  const stale = draft.value.text !== "" && typedDay < yKey;
  const text = stale ? "" : draft.value.text;
  const { clear } = draft;
  useEffect(() => {
    if (stale) clear(NO_WEIGHT);
  }, [stale, clear]);
  // With a figure in the field its own day says it, so a page that moves on to the next day never moves the figure.
  const yesterday = text !== "" ? typedDay === yKey : (picked ?? false);
  function type(next: string, asked?: DayKey) {
    const now = keep ? clock() : today;
    const day = asked ?? (text !== "" ? (typedDay as DayKey) : yesterday ? yesterdayOf(now) : now);
    if (next !== "") return draft.set({ text: next, unit, day });
    // Emptied by hand: what is typed next is new, for the same day.
    draft.clear(NO_WEIGHT);
    setPicked(yesterday);
  }
  // A figure kept in the other unit is still that figure in its own: the form shows it so, and it is saved so.
  const keptUnit = !stale && draft.kept && (draft.value.unit === "kg" || draft.value.unit === "lb") ? draft.value.unit : null;
  useEffect(() => {
    // Read once, when the kept figure comes back from the device's storage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (keptUnit) setUnit(keptUnit);
  }, [keptUnit]);
  const loggedYesterday = view.series.some((p) => p.day === yKey && p.kg != null);
  const label = logLabel(view.loggedToday, yesterday, loggedYesterday);

  function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(null);
    if (yesterday && dayOver?.()) {
      setError(DAY_MOVED_ON);
      return;
    }
    const parsed = parseFigure(text, unit);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setError(null);
    const day = yesterday ? yKey : undefined;
    startTransition(async () => {
      const res = await reach(() => actions.logWeight({ value: parsed.value, unit, day }, REFRESH));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const when = yesterday ? "yesterday" : "today";
      const said = `${wasReplaced(res.value) ? `Updated ${when} to` : "Logged"} ${parsed.value.toFixed(1)} ${unit}${wasReplaced(res.value) ? "" : ` for ${when}`}.`;
      setSaved(said);
      announce(said);
      draft.clear(NO_WEIGHT);
      setPicked(null);
    });
  }

  function switchUnit() {
    const next: WeightUnit = unit === "kg" ? "lb" : "kg";
    setUnit(next);
    if (text !== "") draft.set({ ...draft.value, unit: next });
    setError(null);
    startUnit(async () => {
      const res = await reach(() => actions.setWeightGoal({ unit: next }, REFRESH));
      if (!res.ok) {
        setUnit(view.unit);
        setError(res.error);
        return;
      }
      // The capture sheet reads a bare 'w 72.4' in the unit too: tell it now, not at its next vocabulary load.
      saveWeightUnit(next);
      announce(`Weights now show in ${next === "kg" ? "kilograms" : "pounds"}.`);
    });
  }

  return (
    <form className="wt-form" onSubmit={submit} noValidate aria-labelledby={`${id}-l`}>
      <label id={`${id}-l`} htmlFor={`${id}-v`} className="wt-label">
        {yesterday ? "Yesterday's weight" : "Today's weight"}
      </label>
      <div className="wt-field">
        <input
          id={`${id}-v`}
          className="wt-input t-num"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          placeholder={unit === "kg" ? "72.4" : "159.6"}
          value={text}
          onChange={(e) => {
            type(e.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-e` : undefined}
          disabled={pending}
        />
        <button
          type="button"
          className="wt-unit-btn"
          onClick={switchUnit}
          disabled={unitPending || pending}
          aria-label={`Unit: ${unit}. Switch to ${unit === "kg" ? "lb" : "kg"}`}
        >
          {unit}
        </button>
      </div>
      <div className="wt-row">
        <ChipButton pressed={yesterday} onClick={() => {
            setPicked(!yesterday);
            if (text !== "") type(text, yesterday ? today : yKey);
          }} disabled={pending}>
          Yesterday
        </ChipButton>
        <Button type="submit" variant="primary" className="wt-log" disabled={pending}>
          {pending ? "Saving…" : label}
        </Button>
      </div>
      {draft.kept && text !== "" && <KeptLine onClear={() => {
            draft.clear(NO_WEIGHT);
            setPicked(null);
          }} />}
      {error && (
        <p id={`${id}-e`} role="alert" className="t-error wt-msg">
          {error}
        </p>
      )}
      {saved && !error && <p className="t-meta wt-msg">{saved}</p>}
    </form>
  );
}
