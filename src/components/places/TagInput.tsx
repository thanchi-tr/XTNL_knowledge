"use client";

/**
 * The form's tags: the chosen ones as chips (a tap takes one off), one line to type another (Enter, a comma or leaving
 * the line adds it; `typed` is the form's, so Save adds what is still in it), and the user's own tags to tap, the most
 * used first. places.ts addTags holds the rules and says what is wrong.
 */
import { useId, type RefObject } from "react";
import { TAG_MAX, TAGS_MAX, addTags, placeKeyOf } from "@/lib/places";
import { Icon } from "@/components/ui/Icon";

const OFFERED = 8;

export function TagInput({
  tags,
  onChange,
  typed,
  onTyped,
  error,
  onError,
  known = [],
  disabled = false,
  field,
}: {
  tags: readonly string[];
  onChange: (tags: string[]) => void;
  typed: string;
  onTyped: (typed: string) => void;
  error: string | null;
  onError: (line: string | null) => void;
  known?: readonly string[];
  disabled?: boolean;
  /** The line, so Save can put the focus on what is wrong with it. */
  field: RefObject<HTMLInputElement | null>;
}) {
  const id = useId();
  const has = new Set(tags.map(placeKeyOf));
  const offer = tags.length >= TAGS_MAX ? [] : known.filter((t) => !has.has(placeKeyOf(t))).slice(0, OFFERED);

  function add(text: string): void {
    const next = addTags(tags, text);
    onError(next.ok ? null : next.error);
    if (!next.ok) return onTyped(text);
    onChange(next.value);
    onTyped("");
  }

  return (
    <div className="pl-field">
      {tags.length > 0 && (
        <ul className="pl-chips" aria-label="Tags chosen">
          {tags.map((t) => (
            <li key={placeKeyOf(t)}>
              <button
                type="button"
                className="pl-chip"
                aria-label={`Remove the tag ${t}`}
                disabled={disabled}
                onClick={() => {
                  onError(null);
                  onChange(tags.filter((x) => x !== t));
                  field.current?.focus({ preventScroll: true });
                }}
              >
                {t}
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={field}
        id={`${id}-tag`}
        className="pl-input"
        name="placeTag"
        aria-label="Add a tag"
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={error ? true : undefined}
        placeholder="Add a tag"
        value={typed}
        onChange={(e) => {
          onError(null);
          if (/[,\n]/.test(e.target.value)) add(e.target.value);
          else onTyped(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          add(typed);
        }}
        onBlur={() => typed.trim() && add(typed)}
        maxLength={TAGS_MAX * (TAG_MAX + 2)}
        autoComplete="off"
        autoCapitalize="none"
        enterKeyHint="done"
        disabled={disabled}
      />
      {error && (
        <p id={`${id}-error`} className="t-error" role="alert">
          {error}
        </p>
      )}
      {offer.length > 0 && (
        <ul className="pl-chips" aria-label="Your tags">
          {offer.map((t) => (
            <li key={placeKeyOf(t)}>
              <button type="button" className="pl-chip pl-chip-offer" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => add(typed ? `${typed},${t}` : t)}>
                <Icon name="plus" size={14} />
                {t}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
