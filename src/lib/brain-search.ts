/**
 * The Brain's one search (pure, client-safe). Words are folded with places.ts foldText (case, accents, Vietnamese
 * marks, spacing), every word must appear, in any order.
 *
 *   wordsOf(query)                  the folded words of a query, without repeats or edge punctuation
 *   matchesWords(folded, words)     every word appears somewhere in a folded text
 *   rankOf(parts, words)            0 all words start words of the head · 1 all in the head · 2 with the answer · 3 with the rest
 *   snippetOf(text, words, max)     about `max` characters around the first hit, cut into plain and matched parts
 *   looserMatches(rows, query, …)   for a search that found nothing: the same words with other endings ("close"), else
 *                                   the rows with at least half of them ("some"). Whoever asks says which it was
 *   bestPassOf(passes)              two searches shown as one list: the closest reading either found, the rest left out
 */
import { foldText } from "./fold-text";

const WORDS_MAX = 12;
const EDGE = /^[.,;:!?'"()[\]]+|[.,;:!?'"()[\]]+$/g;

/** The last query's words: a list matches every row against the same query. */
let last: { query: string; words: string[] } = { query: "", words: [] };

export function wordsOf(query: string): string[] {
  if (query === last.query) return last.words;
  const words: string[] = [];
  for (const raw of foldText(query).split(" ")) {
    const w = raw.replace(EDGE, "") || raw;
    if (w && !words.includes(w)) words.push(w);
    if (words.length >= WORDS_MAX) break;
  }
  last = { query, words };
  return words;
}

export function matchesWords(foldedHaystack: string, words: readonly string[]): boolean {
  return words.every((w) => foldedHaystack.includes(w));
}

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** Whether `word` begins a word somewhere in `folded`. */
function startsWord(folded: string, word: string): boolean {
  for (let i = folded.indexOf(word); i >= 0; i = folded.indexOf(word, i + 1)) if (!isWordChar(folded[i - 1])) return true;
  return false;
}

/** How well a match reads, 0 best. The parts are already folded. */
export function rankOf(parts: { head: string; answer: string; rest: string }, words: readonly string[]): 0 | 1 | 2 | 3 {
  if (words.every((w) => startsWord(parts.head, w))) return 0;
  if (matchesWords(parts.head, words)) return 1;
  if (matchesWords(`${parts.head} ${parts.answer}`, words)) return 2;
  return 3;
}

// ── When nothing matches as typed ──

/** How a search's results were found: every word as typed, every word with its ending off, or only some of the words. */
export type SearchPass = "exact" | "close" | "some";
export type LoosePass = Exclude<SearchPass, "exact">;

/** Said above results that are not what was typed, after noExactLine. */
export const PASS_WORDS: Readonly<Record<LoosePass, string>> = { close: "Close matches", some: "Matches some of your words" };
export const noExactLine = (query: string): string => `No exact match for “${query.trim()}”.`;

const PASSES: readonly SearchPass[] = ["exact", "close", "some"];
/** `null` for a search that found nothing. */
export const bestPassOf = (passes: readonly (SearchPass | null)[]): SearchPass => PASSES.find((p) => passes.includes(p)) ?? "exact";

/** A word cut shorter than this says too little: it is read as typed. */
const STEM_MIN = 4;
const SOME_MAX = 8;
/** Words nearly every card holds: finding one of them finds nothing. */
const COMMON: ReadonlySet<string> = new Set("a an and are at by do does did for from how if in is it of on or that the this to was were what when where which who why with".split(" "));
/** What may follow a short stem, or one that lost its e: "pric" finds pricing, and "stag" (stage) never stagnation. */
const ENDINGS = "(?:d|e|s|es|ed|er|ers|ing|ings|is|ly|'s)";
const NOT_WORD = "(?![\\p{L}\\p{N}])";
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A word without its common English ending: prices, pricing and priced are "pric", policies is "policy". `y`: it ends in
 * a y that turns into ies.
 */
export function stemOf(word: string): { stem: string; y: boolean } {
  const asTyped = { stem: word, y: false };
  if (!/^[a-z]+(?:'s?)?$/.test(word)) return asTyped;
  let s = word.replace(/'s?$/, "");
  const ies = /^(.+)ie[sd]$/.exec(s);
  if (ies && ies[1].length + 1 >= STEM_MIN) return { stem: `${ies[1]}y`, y: true };
  const cut = (ending: RegExp, by: number) => {
    if (ending.test(s) && s.length - by >= STEM_MIN) s = s.slice(0, -by);
  };
  cut(/[^sui]s$/, 1);
  const before = s;
  cut(/ing$/, 3);
  cut(/[^e]ed$/, 2);
  // "planning" is plan; "processing" is process.
  if (s !== before && /([^aeiousz])\1$/.test(s)) cut(/./, 1);
  if (s.length >= STEM_MIN && /[^aeiou]y$/.test(s)) return { stem: s, y: true };
  cut(/e$/, 1);
  return s.length >= STEM_MIN ? { stem: s, y: false } : asTyped;
}

/** One typed word, read loosely: what it looks like at the start of a word, and the part every form of it shares. */
function looseWord(word: string): { word: string; at: RegExp; shared: string } {
  const { stem, y } = stemOf(word);
  // One or two letters are a word of their own ("vitamin c"), not the start of every other.
  const forms = [word.length < 3 ? `${escaped(word)}${NOT_WORD}` : escaped(word)];
  if (y) forms.push(stem, `${stem.slice(0, -1)}ie`);
  else if (stem !== word) forms.push(stem.length > STEM_MIN && !word.startsWith(`${stem}e`) ? stem : `${stem}(?:${stem.slice(-1)}?${ENDINGS})?${NOT_WORD}`);
  return { word, at: new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${forms.join("|")})`, "u"), shared: y ? stem.slice(0, -1) : stem };
}

/** What a looser reading found. */
export interface Looser<T> {
  pass: LoosePass;
  rows: T[];
  /** What to mark in a snippet: the part of each word that all its forms share. */
  words: string[];
}

/**
 * For a query that no row holds as typed. First every word with its ending off, at the start of a word. If that finds
 * nothing either: the rows with at least half of the words that say something, most of them first, eight at most, and only
 * when there are two such words to go by. Null when nothing is close. `all` and `head` give a row's folded text and
 * the part of it that names it; rows that match alike keep the order they came in, a match in the head first.
 */
export function looserMatches<T>(rows: readonly T[], query: string, all: (row: T) => string, head: (row: T) => string): Looser<T> | null {
  const words = wordsOf(query).map(looseWord);
  if (words.length === 0) return null;
  const count = (text: string, of: typeof words) => of.reduce((n, w) => n + (w.at.test(text) ? 1 : 0), 0);
  const ranked = (of: typeof words, least: number) =>
    rows
      .map((row) => ({ row, n: count(all(row), of) }))
      .filter((r) => r.n >= least)
      .map((r) => ({ ...r, inHead: count(head(r.row), of) }))
      .sort((a, b) => b.n - a.n || b.inHead - a.inHead)
      .map((r) => r.row);

  const close = ranked(words, words.length);
  if (close.length > 0) return { pass: "close", rows: close, words: words.map((w) => w.shared) };
  const telling = words.filter((w) => !COMMON.has(w.word));
  if (telling.length < 2) return null;
  const some = ranked(telling, Math.ceil(telling.length / 2)).slice(0, SOME_MAX);
  return some.length > 0 ? { pass: "some", rows: some, words: telling.map((w) => w.shared) } : null;
}

const foldedChars = new Map<string, string>();
/** One character folded; whitespace reads as one space. */
function foldChar(c: string): string {
  if (c >= "a" && c <= "z") return c;
  if (/\s/.test(c)) return " ";
  let f = foldedChars.get(c);
  if (f === undefined) {
    f = foldText(c);
    if (foldedChars.size < 2000) foldedChars.set(c, f);
  }
  return f;
}

export function snippetOf(text: string, words: readonly string[], max = 90): { text: string; hit: boolean }[] | null {
  const src = text.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!src || words.length === 0) return null;
  // The folded text, and where each of its characters came from.
  let folded = "";
  const from: number[] = [];
  let at = 0;
  for (const c of src) {
    const f = foldChar(c);
    folded += f;
    for (let i = 0; i < f.length; i++) from.push(at);
    at += c.length;
  }
  from.push(src.length);

  const hits: [number, number][] = [];
  for (const w of words) for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + w.length)) hits.push([from[i], from[i + w.length]]);
  if (hits.length === 0) return null;
  hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);

  // The window: a third of it before the first hit, cut at spaces.
  const first = hits[0];
  let start = 0;
  let end = src.length;
  if (src.length > max) {
    start = Math.max(0, Math.min(first[0] - Math.floor(max / 3), src.length - max));
    if (start > 0) {
      const space = src.indexOf(" ", start);
      start = space >= 0 && space < first[0] ? space + 1 : first[0];
    }
    end = Math.min(src.length, Math.max(start + max, first[1]));
    if (end < src.length) {
      const space = src.lastIndexOf(" ", end);
      if (space > first[1]) end = space;
    }
  }

  const out: { text: string; hit: boolean }[] = [];
  const push = (t: string, hit: boolean) => {
    if (t) out.push({ text: t, hit });
  };
  let pos = start;
  let lead = start > 0 ? "…" : "";
  for (const [a, b] of hits) {
    if (a < pos || a >= end) continue;
    push(lead + src.slice(pos, a), false);
    lead = "";
    pos = Math.min(b, end);
    push(src.slice(a, pos), true);
  }
  push(src.slice(pos, end) + (end < src.length ? "…" : ""), false);
  return out;
}
