import { groupsOfKey, nearStems, stem } from "./synonyms";

/**
 * Do two short texts say opposite things? Similarity cannot tell: 'increases
 * insulin' and 'decreases insulin' share nearly every letter and an
 * embedding puts them side by side. Used where a likeness would otherwise
 * pass or merge: the typed-answer checker (short-answer.ts, answer-judge.ts)
 * and the duplicate check (novelty.ts).
 *
 * Three narrow rules, so agreement in another word order or another form
 * never reads as a contradiction ('invest after paying off debt' agrees with
 * 'pay off debt before investing'):
 *
 *   1. For some pair, one text names only one pole and the other only the
 *      opposite pole, and neither text holds a negator. A relation (before,
 *      above, buy…) counts only when it cannot be the same fact told from
 *      its other end. A direction (up, less, falls…) counts only when both
 *      say it of the same thing: 'boosts mood and lowers stress' agrees with
 *      'raises mood'.
 *   2. With the pole words taken out the texts are the same words in the
 *      same order, and at some place the poles differ.
 *
 *   3. One text speeds up or slows down the very thing the other lowers or
 *      raises ('speeds up the reaction rate', 'decreases the reaction rate').
 *
 * A plain 'not' is a rule of its own (denies): novelty.ts counts negators
 * itself, and calls that pair opposite rather than conflicting.
 *
 * Pure.
 */

const setOf = (words: string): ReadonlySet<string> => new Set(words.split(" "));
const stemsOf = (words: string): ReadonlySet<string> => new Set(words.split(" ").map(stem));

/** Words that deny a claim, contractions closed ('dont'). Shared with novelty.ts. */
export const NEGATORS: ReadonlySet<string> = setOf(
  "not no never none nobody nothing neither nor cannot cant dont doesnt didnt isnt arent wasnt werent wont wouldnt shouldnt couldnt without lacks lack absent"
);

interface Pair {
  poles: readonly [string, string];
  /**
   * The same fact can be told from its other end. 'order': 'A before B' is
   * 'B after A'. 'of': the same, only when 'of' follows ('left of B'; 'the
   * left ventricle' is a name). 'trade': 'A buys from B' is 'B sells to A'.
   */
  converse?: "order" | "of" | "trade";
}

const PAIRS: readonly Pair[] = [
  {
    poles: [
      "up climb climbs climbed climbing boost boosts boosted boosting expand expands expanded expanding rise rises rising rose risen increase increases increased increasing raise raises raised raising higher more grow grows growing grew grown gain gains gained gaining",
      "down decline declines declined declining diminish diminishes diminished diminishing fall falls falling fell fallen decrease decreases decreased decreasing lower lowers lowered lowering drop drops dropped dropping less fewer reduce reduces reduced reducing shrink shrinks shrinking shrank shrunk lose loses losing lost",
    ],
  },
  // 'break down' is read as a phrase (poleOf): 'break' alone says neither.
  { poles: ["build builds building built", ""] },
  // So are 'speeds up' and 'slows down', 'warms up' and 'cools down', 'opens up' and 'closes down'.
  { poles: ["", ""] },
  { poles: ["", ""] },
  { poles: ["", ""] },
  { poles: ["before", "after"], converse: "order" },
  { poles: ["above", "below"], converse: "order" },
  { poles: ["over", "under"], converse: "order" },
  { poles: ["left", "right"], converse: "of" },
  { poles: ["buy buys buying bought buyer buyers", "sell sells selling sold seller sellers"], converse: "trade" },
  { poles: ["maximum", "minimum"] },
  { poles: ["inductive", "deductive"] },
  { poles: ["afferent", "efferent"] },
  { poles: ["hypertonic", "hypotonic"] },
  { poles: ["endothermic", "exothermic"] },
];
/** The pairs a verb and its particle name together. */
const BUILDING = 1;
const PACE = 2;
const HEAT = 3;
const DOOR = 4;

interface Pole {
  pair: number;
  side: 0 | 1;
  /** Says little by itself ('write down'): only rule 2 reads it. */
  weak?: boolean;
}

/** Word → its pair and which pole. */
const POLE = new Map<string, Pole>();
PAIRS.forEach((p, pair) => p.poles.forEach((words, side) => words.split(" ").filter(Boolean).forEach((w) => POLE.set(w, { pair, side: side as 0 | 1 }))));

const ARTICLES = setOf("a an the");

// ── 'up' and 'down' after a verb ─────────────────────────────────────────

/** The particle changes nothing: fat broken up is fat broken down, 'slow up' is 'slow down'. */
const EITHER_WAY = stemsOf("break breaks broke broken breaking burn burned burnt slow shut write wrote written note jot");
/** 'Breaks up through resistance' is a direction after all. */
const TOWARD = setOf("through out above below past from resistance support range");
/** What the verb says together with its particle, whichever particle it takes. */
const PHRASES: readonly { verbs: ReadonlySet<string>; pole: Pole }[] = [
  { verbs: stemsOf("speed sped"), pole: { pair: PACE, side: 0 } },
  { verbs: stemsOf("slow"), pole: { pair: PACE, side: 1 } },
  { verbs: stemsOf("warm heat"), pole: { pair: HEAT, side: 0 } },
  { verbs: stemsOf("cool"), pole: { pair: HEAT, side: 1 } },
  { verbs: stemsOf("open start"), pole: { pair: DOOR, side: 0 } },
  { verbs: stemsOf("close shut"), pole: { pair: DOOR, side: 1 } },
];
/**
 * The particle belongs to the verb and is no direction ('take up glucose',
 * 'write down'): alone it never answers a 'lowers' in the other text. Two
 * texts with the same verb and the other particle ('opens up', 'opens down')
 * are still opposite.
 */
const NO_DIRECTION = stemsOf(
  "end make made give gave given fill use write wrote written note jot sum add look set clean clear pick sign back catch caught follow show " +
    "take took taken taking keep kept hold held bring brought get got put pay paid call cut split free tie lock wrap mix read bind line stand stood stay sit sat wake woke woken think thought come came shake shook settle calm hang hung lie lay track store stock save soak suck mop pile stack join link hook team round double open start close shut speed sped slow warm heat cool"
);
/** Nothing past these can own the particle: 'when it breaks, prices are up', 'it goes up'. */
const ENDS_PHRASE = setOf("is are was were be been being am go goes going went gone move moves moved moving and or but then so when if while because as to");

interface Token {
  word: string;
  stem: string;
  /** Punctuation stands before it. */
  brk: boolean;
  /** 'first' beside 'second', 'right' beside 'left': it names one of two, and is never a filler word. */
  sided?: boolean;
}

/** The verb an 'up' or 'down' belongs to: a verb the lists know within three words, else the word right before it. */
function verbOf(tokens: Token[], i: number): string | null {
  for (let j = i - 1; j >= 0 && j >= i - 3 && !tokens[j + 1].brk; j--) {
    if (ENDS_PHRASE.has(tokens[j].word) || POLE.has(tokens[j].word)) return null;
    const verb = tokens[j].stem;
    if (EITHER_WAY.has(verb) || NO_DIRECTION.has(verb)) return verb;
  }
  return i > 0 && !tokens[i].brk ? tokens[i - 1].stem : null;
}

const isParticle = (word: string) => word === "up" || word === "down";
const goesSomewhere = (tokens: Token[], i: number) => tokens.slice(i + 1, i + 4).some((t) => TOWARD.has(t.word));

/** A text's verbs with a particle, as 'close up'; a break that goes somewhere is marked. */
function particlesOf(tokens: Token[]): ReadonlySet<string> {
  const out = new Set<string>();
  tokens.forEach((t, i) => {
    const verb = isParticle(t.word) ? verbOf(tokens, i) : null;
    if (verb) out.add(`${verb} ${t.word}`).add(goesSomewhere(tokens, i) ? `${verb} toward` : "");
  });
  return out;
}

/** The pole a word is where it stands, reading 'up' and 'down' with the verb they follow and what the other text does with that verb. */
function poleOf(tokens: Token[], i: number, others: ReadonlySet<string>, otherParticles: ReadonlySet<string>): Pole | null {
  const word = tokens[i].word;
  const pole = POLE.get(word) ?? null;
  if (!pole || !isParticle(word)) return pole;
  const verb = verbOf(tokens, i);
  // 'up to 5%' is a limit; 'goes up to 5%' is a direction.
  if (!verb || !(EITHER_WAY.has(verb) || NO_DIRECTION.has(verb))) {
    if (word === "up" && tokens[i + 1]?.word === "to" && !/^(?:go|goes|going|went|gone|moves?|moved|moving)$/.test(tokens[i - 1]?.word ?? "")) return null;
    return pole;
  }
  const turned = otherParticles.has(`${verb} ${word === "up" ? "down" : "up"}`);
  const toward = goesSomewhere(tokens, i) || otherParticles.has(`${verb} toward`);
  // The same verb with the other particle: 'closes up' and 'closes down'.
  if (turned && (toward || !EITHER_WAY.has(verb))) return pole;
  if (verb.startsWith("br") && EITHER_WAY.has(verb)) return word === "down" ? { pair: BUILDING, side: 1 } : null;
  const phrase = PHRASES.find((p) => p.verbs.has(verb));
  // 'speeds the heart' and 'speeds up the heart' are the same words.
  if (phrase) return others.has(verb) ? null : phrase.pole;
  return EITHER_WAY.has(verb) && !NO_DIRECTION.has(verb) ? null : { ...pole, weak: true };
}

// ── Reading a text ───────────────────────────────────────────────────────

interface Reading {
  /** Every word but the articles. */
  tokens: Token[];
  /** Each token's pole, or null. */
  poles: (Pole | null)[];
  /** The stems of every word that is no pole, in order. */
  plain: string[];
  /** The poles in order, each with how many plain words come before it. */
  placed: (Pole & { at: number })[];
  negated: boolean;
}

function tokensOf(text: string): Token[] {
  const clean = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "");
  const out: Token[] = [];
  let end = 0;
  let brk = false;
  for (const m of clean.matchAll(/[\p{L}\p{N}]+/gu)) {
    brk ||= /[^\s\-/]/.test(clean.slice(end, m.index));
    end = m.index + m[0].length;
    if (ARTICLES.has(m[0])) continue;
    out.push({ word: m[0], stem: stem(m[0]), brk });
    brk = false;
  }
  for (const pair of [["first", "second"], ["left", "right"]]) {
    if (pair.every((w) => out.some((t) => t.word === w))) for (const t of out) if (pair.includes(t.word)) t.sided = true;
  }
  return out;
}

function read(tokens: Token[], other: Token[]): Reading {
  const others = new Set(other.map((t) => t.stem));
  const otherParticles = particlesOf(other);
  const out: Reading = { tokens, poles: [], plain: [], placed: [], negated: false };
  tokens.forEach((t, i) => {
    const pole = poleOf(tokens, i, others, otherParticles);
    out.poles.push(pole);
    if (pole) out.placed.push({ ...pole, at: out.plain.length });
    // A particle that says nothing is no word of its own either.
    else if (t.word !== "up" && t.word !== "down") out.plain.push(t.stem);
    if (NEGATORS.has(t.word)) out.negated = true;
  });
  return out;
}

/** The one pole a text names for a pair; null when it names none or both. */
function onlySide(r: Reading, pair: number): 0 | 1 | null {
  const sides = new Set(r.poles.filter((p) => p?.pair === pair && !p.weak).map((p) => p!.side));
  return sides.size === 1 ? [...sides][0] : null;
}

// ── The same relation from its other end ─────────────────────────────────

/** Words that name nothing a relation could hold between. */
const LIGHT = setOf(
  "is are was were be been being am do does did has have had will would can could should must may it its this that these those there then than and or but so to of in on at for from by with as into you your i we our they their he she his her one just only right immediately shortly soon always usually first come comes came one ones happen happens occur occurs take takes place when while once if"
);

const alike = (a: string, b: string) => a === b || nearStems(a, b) || groupsOfKey(a).some((g) => groupsOfKey(b).includes(g));
const has = (list: readonly string[], w: string) => list.some((x) => alike(x, w));

/** The words of a stretch that name something, by stem. */
const named = (tokens: Token[]) => tokens.filter((t) => t.sided || !LIGHT.has(t.word)).map((t) => t.stem);

/** Do the words both texts hold come in another order? */
function reordered(a: string[], b: string[]): boolean {
  const inA = a.filter((w) => has(b, w));
  const inB = b.filter((w) => has(a, w));
  return inA.length !== inB.length || inA.some((w, i) => !alike(w, inB[i]));
}

/** What a relation puts first and second; `sure` when the text itself shows where the two part. */
interface Order {
  first: string[];
  second: string[];
  sure: boolean;
}

/**
 * The ways to read 'A before B' and its other shapes: 'before B, A', 'A;
 * before that, B' and 'A, B after'. With no comma to part them ('after
 * eating wash your hands') every parting is a way. `other`: the other text's
 * words; a part that shares nothing with it says nothing here.
 */
function ordersOf(r: Reading, pair: number, side: 0 | 1, other: string[]): Order[] {
  const at = r.poles.findIndex((p) => p?.pair === pair);
  /** `main` stands to the relation as A does in 'A before B', `rest` as B does. */
  const order = (main: string[], rest: string[], sure: boolean): Order => (side === 0 ? { first: main, second: rest, sure } : { first: rest, second: main, sure });
  const shared = (words: string[]) => words.some((w) => has(other, w));

  let left = r.tokens.slice(0, at);
  let right = r.tokens.slice(at + 1);
  // 'A. Before that, B', 'A, after which B': the relation points back.
  if (left.length > 0 && right.length > 0 && (right[0].word === "which" || (/^(?:that|this)$/.test(right[0].word) && (right.length === 1 || right[1].brk)))) {
    right = right.slice(1);
    if (named(right).length > 0) return [order(named(right), named(left), true)];
  }
  if (!shared(named(left)) && named(right).length > 0) left = [];

  if (left.length > 0 && named(right).length > 0) return [order(named(left), named(right), true)];
  if (left.length === 0) {
    const cut = right.findIndex((t, i) => i > 0 && t.brk);
    if (cut > 0 && named(right.slice(cut)).length > 0) return [order(named(right.slice(cut)), named(right.slice(0, cut)), true)];
    const words = named(right);
    return words.map((_, i) => order(words.slice(i + 1), words.slice(0, i + 1), false)).filter((o) => shared(side === 0 ? o.second : o.first));
  }
  // Nothing follows: 'A, B after' ('A, then B after').
  const cut = left.findLastIndex((t, i) => i > 0 && (t.brk || t.word === "then" || t.word === "but"));
  if (cut > 0 && named(left.slice(cut)).length > 0) return [order(named(left.slice(cut)), named(left.slice(0, cut)), true)];
  const words = named(left);
  return words.map((_, i) => order(words.slice(i), words.slice(0, i), false)).filter((o) => shared(side === 0 ? o.first : o.second));
}

/** May two texts that name a relation's opposite poles still say the same, each from its own end? */
function sameFromOtherEnd(a: Reading, b: Reading, pair: number, sideOfA: 0 | 1): boolean {
  const kind = PAIRS[pair].converse;
  if (!kind) return false;
  const rest = (r: Reading) => named(r.tokens.filter((_, i) => r.poles[i]?.pair !== pair));
  const [wa, wb] = [rest(a), rest(b)];

  if (kind === "trade") {
    const [buying, selling] = sideOfA === 0 ? [a, b] : [b, a];
    const word = (r: Reading, w: string) => r.tokens.some((t) => t.word === w);
    // 'When it breaks out, buy' and 'sell when it breaks out' only move the clause.
    const clause = (r: Reading) => r.tokens.some((t) => t.word === "when" || t.word === "if" || t.word === "once");
    return reordered(wa, wb) && !(clause(a) && clause(b)) && (word(buying, "from") || word(selling, "to"));
  }

  const marks = (r: Reading) => r.poles.flatMap((p, i) => (p?.pair === pair ? [i] : []));
  const [ma, mb] = [marks(a), marks(b)];
  if (kind === "of" && !(ma.every((i) => a.tokens[i + 1]?.word === "of") && mb.every((i) => b.tokens[i + 1]?.word === "of"))) return false;
  // A chain ('A before B before C'): its order is all there is to compare.
  if (ma.length > 1 || mb.length > 1) return reordered(wa, wb);
  if (!wa.some((w) => has(wb, w))) {
    // Nothing in common. 'after meals' and 'before eating' are opposite; two whole relations may be about anything.
    const whole = (r: Reading, i: number) => named(r.tokens.slice(0, i)).length > 0 && named(r.tokens.slice(i + 1)).length > 0;
    return whole(a, ma[0]) || whole(b, mb[0]);
  }
  const count = (x: string[], y: string[]) => x.filter((w) => has(y, w)).length;
  for (const x of ordersOf(a, pair, sideOfA, wb)) {
    for (const y of ordersOf(b, pair, sideOfA === 0 ? 1 : 0, wa)) {
      // The words that tell the two sides apart ('first' and 'second' war; 'war' itself is said of both, often once).
      const own = (side: string[], other: string[]) => side.filter((w) => !has(other, w));
      const keeps = (p: string[], q: string[]) => p.some((w) => has(q, w));
      if (x.sure && y.sure && keeps(own(x.first, x.second), own(y.first, y.second)) && keeps(own(x.second, x.first), own(y.second, y.first))) return true;
      const agree = count(x.first, y.first) + count(x.second, y.second);
      const clash = count(x.first, y.second) + count(x.second, y.first);
      if (agree > 0 && (x.sure && y.sure ? agree >= clash : clash === 0)) return true;
    }
  }
  return false;
}

// ── The rules ────────────────────────────────────────────────────────────

/** A closed 'not' and the word it leaves: 'cannot' denies 'can'. */
const CLOSED_NOT: Readonly<Record<string, string>> = {
  cannot: "can", cant: "can", wont: "will", isnt: "is", arent: "are", wasnt: "was", werent: "were", wouldnt: "would", shouldnt: "should", couldnt: "could",
};

/** Helpers that come and go with a 'not'. */
const HELPERS = setOf("do does did");

/** The same words in the same order, one text denied and the other not: 'it does not rise' and 'it rises'. */
export function denies(a: string, b: string): boolean {
  const [ta, tb] = [tokensOf(a), tokensOf(b)];
  const nots = (t: Token[]) => t.filter((x) => NEGATORS.has(x.word)).length;
  if (nots(ta) % 2 === nots(tb) % 2) return false;
  const said = (t: Token[]) => t.flatMap((x) => (CLOSED_NOT[x.word] ? [stem(CLOSED_NOT[x.word])] : NEGATORS.has(x.word) || HELPERS.has(x.word) ? [] : [x.stem])).join(" ");
  return said(ta) !== "" && said(ta) === said(tb);
}

const DURATIONS = stemsOf("time times duration durations delay delays latency lag period interval");

/** Do two texts say one direction of one thing and the other direction of the same thing? */
function sameThing(a: Reading, b: Reading): boolean {
  const names = (r: Reading) => [...new Set(named(r.tokens.filter((t, i) => !r.poles[i] && !ENDS_PHRASE.has(t.word) && !isParticle(t.word))))];
  const [na, nb] = [names(a), names(b)];
  // 'Stocks return more than bonds' and 'Bonds return less than stocks'.
  if (a.tokens.some((t) => t.word === "than") && b.tokens.some((t) => t.word === "than") && reordered(named(a.tokens.filter((_, i) => !a.poles[i])), named(b.tokens.filter((_, i) => !b.poles[i])))) return false;
  if (na.every((w) => has(nb, w)) && nb.every((w) => has(na, w))) return true;
  const [ta, tb] = [targets(a), targets(b)];
  return ta.some((w) => has(tb, w));
}

/** What each direction in a text is said of: the word after it ('raises mood'), else the last one before it ('prices fall'). */
function targets(r: Reading): string[] {
  return r.poles.flatMap((p, i) => {
    if (p?.pair !== 0 || p.weak) return [];
    const next = r.tokens[i + 1];
    if (next && !next.brk && !r.poles[i + 1] && !LIGHT.has(next.word) && !ENDS_PHRASE.has(next.word)) return [next.stem];
    for (let j = i - 1; j >= 0 && !r.tokens[j + 1].brk; j--) if (!r.poles[j] && !LIGHT.has(r.tokens[j].word) && !ENDS_PHRASE.has(r.tokens[j].word)) return [r.tokens[j].stem];
    return [];
  });
}

/** What a text speeds up, slows down, raises or lowers: the words after each such pole, up to the clause's end. */
function acted(r: Reading, pair: number): { side: 0 | 1; on: string }[] {
  // To speed up a time is to lower it.
  const flip = (on: string, side: 0 | 1): 0 | 1 => (pair === PACE && DURATIONS.has(on.split(" ").at(-1)!) ? (side === 0 ? 1 : 0) : side);
  return r.poles.flatMap((p, i) => {
    if (p?.pair !== pair || p.weak) return [];
    const on: string[] = [];
    for (let j = i + 1; j < r.tokens.length && !r.tokens[j].brk && !r.poles[j] && !LIGHT.has(r.tokens[j].word); j++) on.push(r.tokens[j].stem);
    return on.length > 0 ? [{ side: flip(on.join(" "), p.side), on: on.join(" ") }] : [];
  });
}

const paceAgainst = (a: Reading, b: Reading) => acted(a, PACE).some((x) => acted(b, 0).some((y) => x.on === y.on && x.side !== y.side));

/** True when the two texts say opposite things by one of the rules above. */
export function contradicts(a: string, b: string): boolean {
  const [ta, tb] = [tokensOf(a), tokensOf(b)];
  const ra = read(ta, tb);
  const rb = read(tb, ta);

  if (!ra.negated && !rb.negated) {
    for (let pair = 0; pair < PAIRS.length; pair++) {
      const sa = onlySide(ra, pair);
      const sb = onlySide(rb, pair);
      if (sa !== null && sb !== null && sa !== sb && (pair === 0 ? sameThing(ra, rb) : !sameFromOtherEnd(ra, rb, pair, sa))) return true;
    }
    if (paceAgainst(ra, rb) || paceAgainst(rb, ra)) return true;
  }

  return (
    ra.placed.length === rb.placed.length &&
    ra.plain.join(" ") === rb.plain.join(" ") &&
    ra.placed.every((p, i) => p.pair === rb.placed[i].pair && p.at === rb.placed[i].at) &&
    ra.placed.some((p, i) => p.side !== rb.placed[i].side) &&
    // 'The left one is above the right' and 'the right one is below the left': every pole turned, and nothing changed.
    !ra.placed.some((p, i) => p.side !== rb.placed[i].side && onlySide(ra, p.pair) !== null && ra.tokens.some((t) => t.sided) && sameFromOtherEnd(ra, rb, p.pair, p.side))
  );
}
