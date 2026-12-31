/**
 * What the box behind + holds, as pure rules (scripts/now-check.ts runs them), and where it is kept on this device.
 *
 *   openedWith(h, line)        a button puts its line in the box: the user's own words that were in it are put by
 *   closed(h)                  the box closes: the words put by are in it again, under what was typed over them
 *   landed(h, sent, left)      a save is answered: what was sent leaves, wherever it is by then, and nothing else does
 *   unsent(h, sent, open)      a save that wasn't made: its words are still there, or are again
 *   gaveBack(h, words, open)   words taken back out of a save: put by while the box is open, else in it
 *   readHeld / keepHeld        both parts on this device, so a page left or read again is no more than a box that closed
 *   isOwn(d), isLookUp(text)   words of the user's own, and a search, which is never a draft to keep over them
 *   asksForPeople(d)           what is typed speaks of wanting to die (mind-support.ts), in the line or in a card's answer
 *
 * The user's own words are in the box or put by at every moment, and in one of the two only. Closed, nothing is put by.
 */
import { NO_EDITS, kindOf, type BoxContext, type BoxEdits } from "@/lib/now-box";
import { needsPeople } from "@/lib/mind-support";
import { isStarterLine } from "@/lib/starters";
import { isBareModeStart } from "@/components/capture/events";

/** The words, and what was changed about their reading (answers, cards left out). */
export interface Draft {
  text: string;
  edits: BoxEdits;
}
export const NO_DRAFT: Draft = { text: "", edits: NO_EDITS };
export interface Held {
  box: Draft;
  /** The user's own words, put by while a button's line has the box. */
  by: Draft | null;
  /** The line over them began as Find anything's. Known, not guessed: a card can begin with "Find" too. */
  look?: true;
}
export const NOTHING_HELD: Held = { box: NO_DRAFT, by: null };

export const FIND_START = "find ";
/** Only the start of a line, as a button put it there. */
export const isBareStart = (text: string) => text.trim().toLowerCase() === FIND_START.trim() || isBareModeStart(text);
/** Words of the user's own in the box, not a line this screen put there. */
export const isOwn = (d: Draft) => d.text.trim() !== "" && !isBareStart(d.text) && !isStarterLine(d.text);
/** A search is told by its first word alone: nothing of the day is needed to read one. */
const NO_DAY: BoxContext = { today: "2027-01-01", unit: "kg", rows: [], moves: [] };
export const isLookUp = (text: string) => !text.trim().includes("\n") && kindOf(text.trim(), NO_DAY) === "find";
export const asksForPeople = (d: Draft) => needsPeople(d.text) || Object.values(d.edits.answers).some(needsPeople);

const joinedEdits = (a: BoxEdits, b: BoxEdits): Omit<BoxEdits, "cut"> => ({ drop: [...new Set([...a.drop, ...b.drop])], saved: [...new Set([...a.saved, ...b.saved])], answers: { ...b.answers, ...a.answers } });
/** Where these lines stand in that text, as whole lines; -1 when they don't. */
const placeOf = (text: string, lines: string) => `\n${text.trimEnd()}\n`.indexOf(`\n${lines.trimEnd()}\n`);
/** One over the other, with the answers typed for both. Words that are there already are not written twice. */
function under(top: Draft, below: Draft): Draft {
  if (!top.text.trim()) return below;
  if (!below.text.trim()) return top;
  return { text: placeOf(top.text, below.text) >= 0 ? top.text : `${top.text.trimEnd()}\n${below.text}`, edits: { cut: top.edits.cut, ...joinedEdits(top.edits, below.edits) } };
}

/** `lookUp`: how the box itself reads what is in it, where a kind was tapped by hand. */
export function closed(h: Held, lookUp = isLookUp(h.box.text)): Held {
  if (!h.by) return h;
  return { box: isOwn(h.box) && !lookUp ? under(h.box, h.by) : h.by, by: null };
}

export function openedWith(h: Held, line: string): Held {
  const { box } = closed(h);
  return { box: { ...NO_DRAFT, text: line }, by: isOwn(box) ? box : null, ...(line === FIND_START ? { look: true as const } : {}) };
}

export function gaveBack(h: Held, words: Draft, open: boolean): Held {
  const next = { box: h.box, by: h.by ? under(h.by, words) : words };
  return open ? next : closed(next);
}

/** `left`: what of it is still to be saved, in its place. */
export function landed(h: Held, sent: Draft, left: Draft): Held {
  const less = (d: Draft): Draft | null => {
    const at = sent.text.trim() ? placeOf(d.text, sent.text) : -1;
    if (at < 0) return null;
    const before = d.text.slice(0, Math.max(0, at - 1));
    const after = d.text.slice(at + sent.text.trimEnd().length + 1);
    if (!before.trim() && !after.trim()) return left;
    // The answers and the cards left out of what was sent go with it.
    const mine = sent.edits;
    const others: BoxEdits = {
      cut: [],
      drop: d.edits.drop.filter((k) => !mine.drop.includes(k)),
      saved: d.edits.saved.filter((k) => !mine.saved.includes(k)),
      answers: Object.fromEntries(Object.entries(d.edits.answers).filter(([k]) => !(k in mine.answers))),
    };
    return { text: [before, left.text, after].filter((t) => t.trim()).join("\n"), edits: { cut: [], ...joinedEdits(left.edits, others) } };
  };
  const box = less(h.box);
  if (box) return { ...h, box };
  const by = h.by && less(h.by);
  return by ? { ...h, by: by.text.trim() ? by : null } : h;
}

/** A save that wasn't made: its words are the user's still, if closing the box let go of them. */
export const unsent = (h: Held, sent: Draft, open: boolean): Held => (!isOwn(sent) || placeOf(h.box.text, sent.text) >= 0 || (h.by && placeOf(h.by.text, sent.text) >= 0) ? h : gaveBack(h, sent, open));

// ── On this device ────────────────────────────────────────────────────────

export const DRAFT_KEY = "xtnl:now:draft";
const ASIDE_KEY = `${DRAFT_KEY}:aside`;
const LOOK_KEY = `${DRAFT_KEY}:look`;

function readAt(key: string): Draft | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    const { text, answers, drop, saved } = (raw ?? {}) as Record<string, unknown>;
    if (typeof text !== "string" || !text.trim()) return null;
    const words = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    const pairs = answers && typeof answers === "object" ? Object.entries(answers).filter((e): e is [string, string] => typeof e[1] === "string") : [];
    return { text, edits: { cut: [], drop: words(drop), saved: words(saved), answers: Object.fromEntries(pairs) } };
  } catch {
    return null;
  }
}
/** As it was left, the two apart. */
export function storedHeld(): Held {
  let look = false;
  try {
    look = localStorage.getItem(LOOK_KEY) === "1";
  } catch {
    // Private browsing.
  }
  return { box: readAt(DRAFT_KEY) ?? NO_DRAFT, by: readAt(ASIDE_KEY), ...(look ? { look: true as const } : {}) };
}
/** What a page that opens finds: a search over the user's words is gone with the page before it, and only a search. */
export function readHeld(): Held {
  const h = storedHeld();
  return closed(h, h.look === true && isLookUp(h.box.text));
}

/**
 * One page's hold on it: each change is made to the newest state, and is on the device before the screen shows it. The
 * device is read before the first one, whatever that is: a button's line must not write over what was kept there. A page
 * that was left (`here` false) can still have a save answered: then what the next page keeps is changed, not what was here.
 */
export function heldHere(): { change: (change: (h: Held) => Held) => Held; here: (on: boolean) => void } {
  let now: Held | null = null;
  let left = false;
  return {
    change: (change) => {
      now = change(left ? storedHeld() : (now ?? readHeld()));
      keepHeld(now);
      return now;
    },
    here: (on) => {
      left = !on;
    },
  };
}

/** A button's own line is not kept: its button is still there. */
export function keepHeld({ box, by, look }: Held): void {
  const put = (key: string, { text, edits: { answers, drop, saved } }: Draft) => localStorage.setItem(key, JSON.stringify({ text, answers, drop, saved }));
  try {
    // Written before anything is taken away: with no room left, what is there stays.
    if (by) put(ASIDE_KEY, by);
    if (isOwn(box)) put(DRAFT_KEY, box);
    else localStorage.removeItem(DRAFT_KEY);
    if (!by) localStorage.removeItem(ASIDE_KEY);
    if (by && look) localStorage.setItem(LOOK_KEY, "1");
    else localStorage.removeItem(LOOK_KEY);
  } catch {
    // Private browsing: the text is kept while the page is open.
  }
}
