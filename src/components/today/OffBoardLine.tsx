"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/components/ui/cx";

interface Props {
  templateId: string;
  title: string;
  /** When it comes back, in the list's own words ("tomorrow · by Sat", "Mon"). */
  when: string;
  /** Just captured: outlined for a moment, and said. */
  justAdded?: boolean;
  /** A write on this task is in flight: its actions wait. */
  busy?: boolean;
  /** A rename on its way to the server: shown in place of the title until the answer lands. */
  pendingTitle?: string | null;
  /** Opens with its actions shown (a fixture or a check). */
  initiallyOpen?: boolean;
  /** Back on today's list. Absent on a repeating task: it is not due today, and the server would refuse the tick. */
  onToday?: () => void;
  /** Saves the new name; `saved` closes the form, so a name that did not save stays typed in it. */
  onRename: (title: string, saved: () => void) => void;
  /** Archive, with the board's own Undo (a must past its first hour waits its seven days). */
  onArchive: () => void;
  /** An action beside the line (a deferred task's Undo). */
  aside?: ReactNode;
}

/**
 * A task that is off the board today (Anytime's Deferred, Planned later and
 * Coming up): one 44 px line that opens to what can still be done with it.
 * It has no row and no drawer, since nothing on it can be ticked today.
 */
export function OffBoardLine({ templateId, title, when, justAdded = false, busy = false, pendingTitle = null, initiallyOpen = false, onToday, onRename, onArchive, aside }: Props) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [draft, setDraft] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);
  const clean = draft?.trim() ?? "";

  const closeForm = () => {
    setDraft(null);
    toggle.current?.focus({ preventScroll: true });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!clean || busy) return;
    if (clean === title) return closeForm();
    onRename(clean, closeForm);
  };

  return (
    <li className="off-line" data-template-id={templateId} data-just-added={justAdded ? "1" : undefined}>
      <div className="off-line-h">
        <button ref={toggle} type="button" className="off-line-open r-open" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
          <span className="off-line-txt">
            <span className="today-upcoming-title">
              {pendingTitle ?? title}
              {justAdded && <span className="sr-only">, just added</span>}
            </span>
            <span className="today-upcoming-day">{pendingTitle ? "saving…" : when}</span>
          </span>
          <Icon name="chev" size={16} className={cx("ink-2 chev", open && "open")} />
        </button>
        {aside}
      </div>
      {open && (
        <div id={id} className="off-line-acts">
          {draft === null ? (
            <div className="today-drawer-row" role="group" aria-label={`What to do with ${title}`}>
              {onToday && (
                <button type="button" className="today-pill" disabled={busy} onClick={onToday}>
                  Move to today
                </button>
              )}
              <button type="button" className="today-pill" disabled={busy} onClick={() => setDraft(title)}>
                Rename
              </button>
              <button type="button" className="today-pill" data-tone="danger" disabled={busy} onClick={onArchive} title="Archive it. Undo stays on screen for 10 seconds.">
                Archive
              </button>
            </div>
          ) : (
            <form className="today-drawer-row" onSubmit={save}>
              <input
                className="today-input"
                value={draft}
                maxLength={200}
                aria-label={`New name for ${title}`}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  e.preventDefault();
                  e.stopPropagation();
                  closeForm();
                }}
                autoFocus
              />
              <button type="submit" className="today-pill" data-tone="primary" disabled={busy || !clean}>
                {busy ? "Saving…" : "Save"}
              </button>
              <button type="button" className="today-pill" onClick={closeForm}>
                Cancel
              </button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
