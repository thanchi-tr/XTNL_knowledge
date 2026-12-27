/**
 * Text folded for comparing: the search boxes and Places' grouping read it. Pure, and on its own so a search never
 * reaches Places' rules.
 */

/** A surrogate pair, or a surrogate on its own (no `u` flag: it matches the UTF-16 code units themselves). */
const SURROGATES = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;

/** A lone surrogate as U+FFFD (the database refuses one), then NFC. */
export function wellFormed(raw: string): string {
  return raw.replace(SURROGATES, (s) => (s.length === 2 ? s : "�")).normalize("NFC");
}

/** The lower-case letters with no decomposition, as the letters they are typed as without their marks. */
const UNMARKED: Readonly<Record<string, string>> = { "đ": "d", "ð": "d", "ø": "o", "ł": "l", "æ": "ae", "œ": "oe", "ß": "ss", "ı": "i", "þ": "th" };

/**
 * Text folded for grouping and search: lower case first (so the dot 'İ' gains is a mark too), NFKD with every
 * combining mark dropped, the letters with no decomposition as plain ones (đ ð ø ł æ œ ß ı þ: 'Phở Đức' and 'Pho Duc'
 * are one), every format character dropped (a pasted direction mark or zero-width space never splits a key), the
 * curly quotes and dashes a phone keyboard types as plain ones, every run of space as one, trimmed. 'Café  Lumen',
 * 'cafe lumen' and 'CAFÉ LUMEN' fold to one. Never displayed.
 */
export function foldText(raw: string): string {
  return wellFormed(raw)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[đðøłæœßıþ]/g, (c) => UNMARKED[c] ?? c)
    .replace(/\p{Cf}/gu, "")
    .replace(/[‘’‚‛ʼ`´]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
