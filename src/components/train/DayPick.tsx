"use client";

/** The day of a session: Today and Yesterday as chips, any other day behind the third (it then shows the date it holds). */
import { useId, useState } from "react";
import { addDays, type DayKey } from "@/lib/life-day";
import { ChipButton } from "@/components/ui/Chip";
import { dayShortOf } from "./lift-model";

export function DayPick({ day, today, min, onPick, disabled = false }: { day: DayKey; today: DayKey; min: DayKey; onPick: (day: DayKey) => void; disabled?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const yesterday = addDays(today, -1);
  const other = day !== today && day !== yesterday;
  const pick = (d: DayKey) => {
    setOpen(false);
    onPick(d);
  };
  return (
    <>
      <div className="wt-ex-opts" role="group" aria-label="Day">
        <ChipButton pressed={day === today} onClick={() => pick(today)} disabled={disabled}>
          Today
        </ChipButton>
        <ChipButton pressed={day === yesterday} onClick={() => pick(yesterday)} disabled={disabled}>
          Yesterday
        </ChipButton>
        <ChipButton pressed={other} aria-expanded={open || other} aria-controls={`${id}-date`} onClick={() => setOpen((o) => !o)} disabled={disabled}>
          {other ? dayShortOf(day) : "Another day"}
        </ChipButton>
      </div>
      {(open || other) && (
        <label className="wt-ex-f" id={`${id}-date`}>
          <span className="wt-label">Date</span>
          <input className="wt-input" type="date" value={day} max={today} min={min} onChange={(e) => e.currentTarget.value && onPick(e.currentTarget.value)} disabled={disabled} />
        </label>
      )}
    </>
  );
}
