/**
 * The Brain's one search (pure, client-safe). Words are folded with places.ts foldText (case, accents, Vietnamese
 * marks, spacing), every word must appear, in any order.
 *
 *   wordsOf(query)                  the folded words of a query, without repeats or edge punctuation
 *   matchesWords(folded, words)     every word appears somewhere in a folded text
 *   rankOf(parts, words)            0 all words start words of the head · 1 all in the head · 2 with the answer · 3 with the rest
 *   snippetOf(text, words, max)     about `max` characters around the first hit, cut into plain and matched parts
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
