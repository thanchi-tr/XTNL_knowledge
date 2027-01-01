"use client";

/**
 * The check-in sheet (health-2026-10-27.md D1, D3; brief §2.1, §2.5, §2.6): the one sheet every web surface opens
 * (Body › Mind's entry, Today's strip). The house Sheet: a bottom sheet under 600 px, a right drawer from 600.
 *
 *   1  the grid (MindGrid): one tap picks pleasantness and energy; it is all a check-in needs
 *   2  "How is life right now?" and "How do you feel about your goal?" (quotes.ts): five labelled buttons each, in the
 *      open. Either can be left empty, and nothing says so but the buttons
 *   3  "How stressed are you right now?": five more, in the sticky footer, so they are in reach whatever is scrolled. Once
 *      the grid is picked a tap on one SAVES, with life and the goal as they are; only a word or a tag makes it wait (it
 *      then picks the level, and a second tap on the same one clears it)
 *   +  under "Add context": six feeling words of the tapped area and "+ my own" (≤ WORD_MAX), and context tags
 *      (DEFAULT_TAGS and "+ tag", ≤ TAGS_MAX); nothing the app already knows is asked. One of the user's own about wanting
 *      to die or self-harm (mind-support.ts) brings up people to talk to, right there; the words stay, and what comes
 *      back for the save is people too (quotes-server.ts)
 *   ✓  Save, under the stress row, always in view, with "Need to talk? Lifeline 13 11 14" (tel:) beside it, always visible
 *
 * The flow, and why it keeps within 5 s: tap the grid, then a stress level (it saves), or Save for the grid alone. Two
 * taps after the sheet opens either way (1 + 2 from Today's strip or Body › Mind's Check in), each in reach without
 * scrolling, about 3 s at μEMA's pace (Ponnada 2022: 3–4 s for one glanceable question); with life and the goal, four.
 * The three rows and the grid don't fit a short phone together (344 × 740), so the grid keeps to what lets the first
 * question show above the footer (mind.css), and the rest scrolls under it. A word or a tag goes before the stress tap
 * (then Save), and a stress tap that saved too soon has the receipt's Undo for UNDO_MS. No timer saves on its own: someone
 * who looks away would find a check-in they didn't mean. The time from opening to saving is measured (useOpenClock)
 * and sent as tookMs, so the claim is checked against real taps. No Ctrl or Cmd chord saves (shortcut-check: the
 * house binds no chord but undo); from the keyboard, Enter on the grid moves to the life row, and Tab goes on from there.
 *
 * A record, never a reward (D5): Save answers with the server's receipt ("Logged 14:32 · Calm, content"), the same frame
 * for every value; nothing is paid, praised or coloured by the value. When something comes back with it (a quote that
 * fits, or people to talk to after a heavy week) the same sheet shows both in place of the form (CheckReply), from the
 * save on: "Saving…", then the receipt and the answer, until Done. The opener shows the receipt once the sheet closes,
 * with Undo for UNDO_MS from then. A save that fails brings the form back as it was, with why; closed by then, the
 * opener says it.
 * One clientId per check-in (newClientId), made at the first Save and sent again on every retry, so a resend logs it
 * once; it is let go once saved or when the sheet closes.
 *
 * <CheckInForm/> is the sheet's body and footer, mounted only while the sheet is open (as GoalForm's GoalFields), so
 * each opening is a new check-in with a fresh clientId and clock, and the checks can render it (the Sheet itself
 * renders nothing until it opens in a browser).
 *
 * Exports
 *   CheckInSheet({ open, onClose, onLogged, logCheck, markQuote, hideLow, onUndo, via, … })
 *   CheckInForm({ onDone, onLogged, logCheck, markQuote, hideLow, onUndo, via, … })
 *   CheckInDraft                                    a starting pick (fixtures open the sheet already picked)
 *   CheckInReceipt({ line, onUndo, holdUndo?, onExpire? })  the receipt with Undo for UNDO_MS; onExpire(hadFocus)
 *                                                   says whether Undo had the focus, so the opener can place it
 *   SafetyLine()                                    "Need to talk? Lifeline 13 11 14", a tel: link
 *   newClientId()                                   a UUID v4 (crypto.randomUUID, or getRandomValues off a secure context)
 *   clockOf(at)                                     'HH:MM' in the life zone
 */
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { LIFE_TZ } from "@/lib/life-day";
import {
  DEFAULT_TAGS,
  GRID_QUESTION,
  OWN_TAG_LABEL,
  OWN_WORD_LABEL,
  SAFETY,
  SAFETY_FOOTER,
  STRESS_LEVELS,
  STRESS_QUESTION,
  TAGS_MAX,
  TAG_MAX,
  UNDO_MS,
  WORD_MAX,
  cellWordsOf,
  feelingWordsOf,
  isHard,
  type CheckVia,
} from "@/lib/mind";
import { GOAL_LEVELS, GOAL_QUESTION, HEADING_QUESTION, LIFE_LEVELS, LIFE_QUESTION } from "@/lib/quotes";
import { markHardCheck } from "@/lib/hard-day";
import { needsPeople } from "@/lib/mind-support";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { ChipButton } from "@/components/ui/Chip";
import { MindGrid, useOpenClock, type GridCell } from "./MindGrid";
import { CheckReply } from "./CheckReply";
import { People } from "./People";
import type { CheckInActions, LoggedCheck, LoggedUp } from "./types";

export interface CheckInDraft {
  cell?: GridCell | null;
  stress?: number | null;
  life?: number | null;
  goal?: number | null;
  word?: string | null;
  tags?: string[];
}

/**
 * A UUID v4: crypto.randomUUID where the page is a secure context (https, localhost), else the same shape from
 * getRandomValues, which every browser has on plain http too (a phone on the LAN rehearsal server).
 */
export function newClientId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const CLOCK = new Intl.DateTimeFormat("en-AU", { timeZone: LIFE_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** A typed tag as it is kept: one line, at most TAG_MAX, and a tag already offered under its own spelling. Null when blank. */
export function ownTagOf(text: string | null, known: readonly string[]): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim().slice(0, TAG_MAX).trim();
  if (!t) return null;
  return known.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
}

/** The tags Save sends: the picked ones, and one still in the "+ tag" field (typed, never added), as the own word is sent. */
export function tagsToSend(picked: readonly string[], typed: string | null, known: readonly string[]): string[] {
  const own = ownTagOf(typed, known);
  return own && !picked.includes(own) && picked.length < TAGS_MAX ? [...picked, own] : [...picked];
}

/** 'HH:MM' on a 24-hour clock in the life zone (fixed: the server's render and the browser's agree). */
export function clockOf(at: string | Date): string {
  const d = typeof at === "string" ? new Date(at) : at;
  if (!Number.isFinite(d.getTime())) return "";
  const parts = CLOCK.formatToParts(d);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;
}

/** Always visible (§2.6): the sheet's footer and the Mind view. One tap calls Lifeline on a phone. */
export function SafetyLine() {
  return (
    <p className="mind-safety">
      <a href={`tel:${SAFETY.lifeline.tel}`} className="mind-tel" aria-label={`Need to talk? Call ${SAFETY.lifeline.name} on ${SAFETY.lifeline.number}`}>
        {SAFETY_FOOTER}
      </a>
    </p>
  );
}

/**
 * The receipt at save: the line, with Undo for UNDO_MS (from when it is shown), then the line alone. `holdUndo` keeps
 * Undo on screen (fixtures only, so a screenshot finds it). onExpire fires when Undo goes (the Today strip folds back),
 * with whether the focus was on the receipt then: Undo is about to go, so the opener moves the focus on (never to
 * <body>) when it was.
 */
export function CheckInReceipt({
  line,
  onUndo,
  pending,
  holdUndo = false,
  onExpire,
}: {
  line: string;
  onUndo: () => void;
  pending?: boolean;
  holdUndo?: boolean;
  onExpire?: (hadFocus: boolean) => void;
}) {
  const [expired, setExpired] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const expireRef = useRef(onExpire);
  useEffect(() => {
    expireRef.current = onExpire;
  }, [onExpire]);
  useEffect(() => {
    if (holdUndo) return;
    const t = window.setTimeout(() => {
      const hadFocus = !!boxRef.current?.contains(document.activeElement);
      setExpired(true);
      expireRef.current?.(hadFocus);
    }, UNDO_MS);
    return () => window.clearTimeout(t);
  }, [holdUndo, line]);
  return (
    <div ref={boxRef} className="mind-receipt">
      <p className="mind-receipt-l t-num">{line}</p>
      {!expired && (
        <Button variant="quiet" icon="undo" onClick={onUndo} disabled={pending} className="mind-undo">
          Undo
        </Button>
      )}
    </div>
  );
}

interface CheckInFormProps {
  /** Saved: the opener keeps the receipt, and closes the sheet when nothing came back to show (no `answer`). */
  onLogged: (logged: LoggedUp) => void;
  logCheck: CheckInActions["logCheck"];
  markQuote: CheckInActions["markQuote"];
  /** "Hide for a week", under the people to talk to. */
  hideLow: CheckInActions["dismissLowPattern"];
  /** The receipt's Undo: the opener takes the check-in back and closes the sheet, or says why not in `undoError`. */
  onUndo: (logged: LoggedCheck) => void;
  undoing?: boolean;
  undoError?: string | null;
  /** What failed after the sheet had closed: a save still on its way, or "Hide for a week". */
  onFailed?: (line: string) => void;
  /** The surface: 'web' (Body › Mind) or 'today' (the Today strip). */
  via: CheckVia;
  /** Re-render the route in the action's response (Body › Mind, which shows the new check-in). */
  refresh?: boolean;
  /** A main goal is set: the goal question names it; else it asks where they're heading. Same answers, same place. */
  hasGoal?: boolean;
  /** Where the sheet starts (fixtures); a real opening starts blank. */
  draft?: CheckInDraft;
}

export function CheckInSheet({ open, onClose, ...rest }: CheckInFormProps & { open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState<Typed | null>(null);
  const form = { ...rest, onDone: onClose, typed, onTyped: setTyped };
  return (
    <Sheet open={open} onClose={onClose} title="Check in" description={GRID_QUESTION} className="mind-sheet">
      {open && <CheckInForm {...form} />}
    </Sheet>
  );
}

/** What was typed into a sheet closed before it was saved: it is there again the next time it opens. */
interface Typed {
  word: string | null;
  tag: string | null;
  tags: string[];
}

/** Five labelled buttons in the stress row's shape, one of them picked or none (a second tap clears). None is an answer too. */
function Levels({ id, question, levels, value, onPick }: { id: string; question: string; levels: readonly string[]; value: number | null; onPick: (value: number | null) => void }) {
  return (
    <div className="mind-level" role="group" aria-labelledby={id}>
      <p id={id} className="mind-label">
        {question}
      </p>
      <div className="mind-stress-row">
        {levels.map((label, n) => (
          <button key={n} type="button" className="mind-stress-btn" aria-pressed={value === n} onClick={() => onPick(value === n ? null : n)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckInForm({
  onLogged,
  logCheck,
  markQuote,
  hideLow,
  onUndo,
  undoing,
  undoError,
  onFailed,
  onDone,
  via,
  refresh = false,
  hasGoal = true,
  draft,
  typed = null,
  onTyped,
}: CheckInFormProps & {
  /** Closes the sheet. */
  onDone: () => void;
  /** What the last opening left unsaved, and where this one's words are kept while it is up (null: saved, or none). */
  typed?: Typed | null;
  onTyped?: (typed: Typed | null) => void;
}) {
  const id = useId();
  const [cell, setCell] = useState<GridCell | null>(draft?.cell ?? null);
  const [stress, setStress] = useState<number | null>(draft?.stress ?? null);
  const [word, setWord] = useState<string | null>(draft?.word ?? null);
  const [ownWord, setOwnWord] = useState<string | null>(typed?.word ?? null);
  const [life, setLife] = useState<number | null>(draft?.life ?? null);
  const [goal, setGoal] = useState<number | null>(draft?.goal ?? null);
  const [tags, setTags] = useState<string[]>(draft?.tags ?? typed?.tags ?? []);
  const [ownTags, setOwnTags] = useState<string[]>(typed?.tags ?? []);
  const [tagText, setTagText] = useState<string | null>(typed?.tag ?? null);
  /** Opened with words from before: they are in view, not behind the fold. */
  const [unfolded] = useState(typed !== null);
  const [error, showError] = useState<string | null>(null);
  /** Saved, with something to show for it: the form is done. */
  const [saved, setSaved] = useState<LoggedUp | null>(null);
  const [pending, startTransition] = useTransition();
  const clientIdRef = useRef<string | null>(null);
  const lifeRef = useRef<HTMLDivElement | null>(null);
  const footRef = useRef<HTMLDivElement | null>(null);
  const replyRef = useRef<HTMLDivElement | null>(null);
  const hereRef = useRef(true);
  useEffect(() => {
    hereRef.current = true;
    return () => {
      hereRef.current = false;
    };
  }, []);
  /** Why a save failed: here, or by the opener when the sheet was closed while it was on its way. */
  function setError(line: string | null) {
    showError(line);
    if (line && !hereRef.current) onFailed?.(line);
  }
  // A save that failed brings the form back: the focus "Saving…" had goes to Save, to send it again.
  const replying = saved !== null || pending;
  const wasReplying = useRef(false);
  useEffect(() => {
    if (wasReplying.current && !replying && !document.activeElement?.closest("button, a, input, summary")) footRef.current?.querySelector<HTMLButtonElement>(".mind-foot-row button")?.focus();
    wasReplying.current = replying;
  }, [replying]);
  // The user's own words outlive the sheet until a check-in is saved with them (or they are taken out).
  useEffect(() => {
    onTyped?.(ownWord?.trim() || tagText?.trim() || ownTags.length > 0 ? { word: ownWord?.trim() ? ownWord : null, tag: tagText?.trim() ? tagText : null, tags: ownTags } : null);
  }, [ownWord, tagText, ownTags, onTyped]);
  // Mounted when the sheet opens: the clock runs from here to Save.
  const tookMs = useOpenClock(true);

  const words = cell ? feelingWordsOf(cell.valence, cell.energy) : [];
  const ownWordOn = ownWord !== null;
  const allTags = [...DEFAULT_TAGS, ...ownTags.filter((t) => !DEFAULT_TAGS.includes(t))];
  const tagsFull = tags.length >= TAGS_MAX;
  // A word or a tag is on the check-in (or a field for one is open): a stress tap then only picks, and Save saves.
  const extras = word !== null || ownWordOn || tags.length > 0 || tagText !== null;
  const contextPicked = tags.length + (word !== null || ownWord?.trim() ? 1 : 0);
  // One of the user's own words or tags is about wanting to die or self-harm: people first.
  const people = [ownWord, tagText, ...ownTags].some((t) => t !== null && needsPeople(t));
  // A tap saves (brief §2.1): the grid is picked and no word or tag was added.
  const stressSaves = cell !== null && !extras;

  function pick(next: GridCell) {
    // A word offered for the old area and not the new one goes with the old pick; the user's own word stays.
    if (word && !ownWordOn && !feelingWordsOf(next.valence, next.energy).includes(word)) setWord(null);
    setCell(next);
    setError(null);
  }

  function toggleTag(t: string) {
    setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= TAGS_MAX ? cur : [...cur, t]));
  }

  function addOwnTag() {
    const tag = ownTagOf(tagText, allTags);
    if (!tag) return;
    if (!allTags.includes(tag)) setOwnTags((cur) => [...cur, tag]);
    setTags((cur) => (cur.includes(tag) || cur.length >= TAGS_MAX ? cur : [...cur, tag]));
    setTagText("");
  }

  /** Saves the check-in. `stressNow` is the level a stress tap just picked (its setState hasn't applied yet). */
  function save(stressNow: number | null = stress) {
    if (!cell || pending) return;
    const took = tookMs();
    const clientId = (clientIdRef.current ??= newClientId());
    const sentWord = ownWordOn ? ownWord.trim() || null : word;
    const sentTags = tagsToSend(tags, tagText, allTags);
    setError(null);
    startTransition(async () => {
      try {
        const res = await logCheck(
          { valence: cell.valence, energy: cell.energy, stress: stressNow, life, goal, word: sentWord, tags: sentTags, trigger: "self", via, tookMs: took, clientId },
          refresh ? { refresh: true } : undefined
        );
        if (!res.ok) {
          setError(res.error);
          return;
        }
        if (res.value.answer?.kind === "support" || isHard({ valence: cell.valence, stress: stressNow, life })) markHardCheck(res.value.id);
        clientIdRef.current = null;
        onTyped?.(null);
        onLogged(res.value);
        if (res.value.answer) setSaved(res.value);
      } catch {
        // The answer never came: the same clientId goes again on the next Save, so it is logged once (a changed pick
        // updates that one check-in, mind-server logCheckCore).
        setError("Couldn't reach the server. Try again.");
      }
    });
  }

  /** A stress level: with the grid picked and no word or tag it saves; otherwise it picks, and a second tap clears. */
  function tapStress(value: number) {
    if (stressSaves) {
      setStress(value);
      save(value);
      return;
    }
    setStress((cur) => (cur === value ? null : value));
  }

  if (replying) {
    return (
      <>
        <CheckReply
          reply={saved?.answer ?? "wait"}
          stage={replyRef}
          receipt={saved && <CheckInReceipt line={saved.line} onUndo={() => onUndo(saved)} pending={undoing} onExpire={(hadFocus) => hadFocus && replyRef.current?.focus()} />}
          receiptSaid={saved ? `${saved.line}. Undo stays for ${UNDO_MS / 1000} seconds.` : ""}
          undoError={saved && undoError}
          markQuote={markQuote}
          hideLow={hideLow}
          onHideFailed={(line) => onFailed?.(line)}
          onNext={onDone}
        />
        <div className="mind-foot">
          <div className="mind-foot-row">
            {/* Waits for the answer, so the second tap of a double tap on Save doesn't close it; the sheet's own Close doesn't wait. */}
            <Button variant="primary" size="lg" onClick={onDone} disabled={!saved}>
              Done
            </Button>
            <SafetyLine />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="mind-body">
        <MindGrid id={`${id}-grid`} value={cell} onChange={pick} onConfirm={() => lifeRef.current?.querySelector<HTMLButtonElement>("button")?.focus()} />
        <p className="mind-picked" aria-hidden="true">
          {cell ? cellWordsOf(cell.valence, cell.energy) : "Tap where you are. That's enough."}
        </p>

        <div ref={lifeRef}>
          <Levels id={`${id}-life`} question={LIFE_QUESTION} levels={LIFE_LEVELS} value={life} onPick={setLife} />
        </div>
        <Levels id={`${id}-goal`} question={hasGoal ? GOAL_QUESTION : HEADING_QUESTION} levels={GOAL_LEVELS} value={goal} onPick={setGoal} />

        <details className="mind-more" open={unfolded || undefined}>
          <summary>
            Add context {contextPicked > 0 && <span className="mind-opt">{contextPicked} picked</span>}
          </summary>
          {people && <People />}
          {cell && (
            <div className="mind-words" role="group" aria-labelledby={`${id}-w`}>
              <p id={`${id}-w`} className="mind-label">
                Name it
              </p>
              <div className="mind-chips">
                {words.map((w) => (
                  <ChipButton
                    key={w}
                    pressed={!ownWordOn && word === w}
                    onClick={() => {
                      setOwnWord(null);
                      setWord((cur) => (cur === w ? null : w));
                    }}
                  >
                    {w}
                  </ChipButton>
                ))}
                <ChipButton pressed={ownWordOn} onClick={() => setOwnWord((cur) => (cur === null ? "" : null))}>
                  {OWN_WORD_LABEL}
                </ChipButton>
              </div>
              {ownWordOn && (
                <>
                  <label htmlFor={`${id}-own`} className="sr-only">
                    Your own word
                  </label>
                  <input
                    id={`${id}-own`}
                    className="mind-input"
                    value={ownWord}
                    maxLength={WORD_MAX}
                    autoComplete="off"
                    placeholder="Your word"
                    onChange={(e) => setOwnWord(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        save();
                      }
                    }}
                  />
                </>
              )}
            </div>
          )}
          <div className="mind-chips">
            {allTags.map((t) => (
              <ChipButton key={t} pressed={tags.includes(t)} disabled={tagsFull && !tags.includes(t)} onClick={() => toggleTag(t)}>
                {t}
              </ChipButton>
            ))}
            <ChipButton pressed={tagText !== null} disabled={tagsFull} onClick={() => setTagText((cur) => (cur === null ? "" : null))}>
              {OWN_TAG_LABEL}
            </ChipButton>
          </div>
          {tagText !== null && !tagsFull && (
            <div className="mind-tag-add">
              <label htmlFor={`${id}-tag`} className="sr-only">
                Your own tag
              </label>
              <input
                id={`${id}-tag`}
                className="mind-input"
                value={tagText}
                maxLength={TAG_MAX}
                autoComplete="off"
                placeholder="A tag"
                onChange={(e) => setTagText(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adds the tag (it never submits the sheet).
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addOwnTag();
                  }
                }}
              />
              <Button variant="secondary" onClick={addOwnTag} disabled={!tagText.trim()}>
                Add
              </Button>
            </div>
          )}
          {tagsFull && <p className="t-meta mind-note">At most {TAGS_MAX} tags on one check-up.</p>}
        </details>
      </div>
      {/* The sticky footer, as the Sheet's own (.sheet-f): the stress row that saves, Save and the safety line stay in view
          while the body scrolls. */}
      <div ref={footRef} className="mind-foot">
        <div className="mind-stress" role="group" aria-labelledby={`${id}-s`} aria-describedby={`${id}-n`}>
          <p id={`${id}-s`} className="mind-label">
            {STRESS_QUESTION}
          </p>
          <div className="mind-stress-row">
            {STRESS_LEVELS.map((s) => (
              <button key={s.value} type="button" className="mind-stress-btn" aria-pressed={stress === s.value} disabled={pending} onClick={() => tapStress(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
          {/* Always a line here, so the row never moves: what a tap does now. */}
          <p id={`${id}-n`} className="mind-saves">{stressSaves ? "A tap here saves." : cell ? "Save when you're ready." : "Tap the square first, then a tap here saves."}</p>
        </div>
        {error && (
          <p role="alert" className="t-error">
            {error}
          </p>
        )}
        <div className="mind-foot-row">
          <Button variant="primary" size="lg" onClick={() => save()} disabled={!cell || pending}>
            Save
          </Button>
          <SafetyLine />
        </div>
      </div>
    </>
  );
}
