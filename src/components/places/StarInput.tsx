"use client";

/**
 * One rating as an accessible radio group: Not rated and 1 to 5 stars, six native radios under one name, so the
 * group is one Tab stop and the arrow keys move along it (Not rated first, then 1..5). The group is named by its
 * visible heading (aria-labelledby); each star's name is '3 stars'. Every target is 44 px: the five stars (220 px in
 * a row, so they fit 344) and Not rated, which is seen only once a star is set, as Clear (a place with no food or no
 * parking); a screen reader always hears Not rated. Until then its radio still holds the group's Tab stop, so the focus
 * ring is drawn around the stars (places.css .pl-none-off). The chosen word ('Very good') sits beside the heading for
 * the eye; the radios carry the state for a screen reader. `lead`: the one rating the form asks first, drawn larger.
 * `focusId`: an id for the radio that is chosen, where the field before moves the focus to.
 */
import { useId } from "react";
import { NOT_RATED, RATING_MAX, RATING_WORDS } from "@/lib/places";
import { Icon } from "@/components/ui/Icon";

const STEPS = Array.from({ length: RATING_MAX }, (_, i) => i + 1);

export function StarInput({ name, label, value, onChange, disabled = false, lead = false, focusId }: { name: string; label: string; value: number | null; onChange: (v: number | null) => void; disabled?: boolean; lead?: boolean; focusId?: string }) {
  const id = useId();
  const head = `${id}-h`;
  const radioName = `${name}-${id}`;
  return (
    <div className={lead ? "pl-rate pl-rate-lead" : "pl-rate"} role="radiogroup" aria-labelledby={head} data-rating={name}>
      <p id={head} className="pl-rate-h">
        {label}
        <span className="pl-rate-w" aria-hidden="true">
          {" · "}
          {value === null ? NOT_RATED : `${value} of ${RATING_MAX}, ${RATING_WORDS[value]}`}
        </span>
      </p>
      <label className={value === null ? "pl-none pl-none-off" : "pl-none"}>
        <input type="radio" id={value === null ? focusId : undefined} className="sr-only" name={radioName} value="0" checked={value === null} disabled={disabled} onChange={() => onChange(null)} />
        {value !== null && <span aria-hidden="true">Clear</span>}
        <span className="sr-only">{NOT_RATED}</span>
      </label>
      <div className="pl-rate-stars">
        {STEPS.map((n) => (
          <label key={n} className="pl-star" data-on={value !== null && n <= value ? "" : undefined}>
            <input type="radio" id={value === n ? focusId : undefined} className="sr-only" name={radioName} value={String(n)} checked={value === n} disabled={disabled} onChange={() => onChange(n)} />
            <Icon name="star" />
            <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
