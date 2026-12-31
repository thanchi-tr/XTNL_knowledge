/**
 * An idea, as it was typed, broken into review cards by rules. No model is asked anything, so it runs in the browser on
 * every keystroke, offline, for nothing (the user, 2026-12-28: "is there anyway for it to not use LLM on that feature").
 *
 *   splitIdea(text)              the cards in it, each in the format that fits its sentence, and what no card came from
 *   formatCard(card, state, to)  the same sentence in another format
 *   clozeOf(sentence)            the sentence with its key words blanked (sentence completion)
 *   toggleBlank(text, word)      one tap on a word of that sentence: hide it, or show it again
 *   carryEdits / rowsOf          what the user changed in the preview, kept while the text above it changes
 *   draftOf / retype             the same for a whole draft: its rows, and the words that are on none of them
 *
 * Rules only move the user's own words about, so a card never says something the user didn't. That also sets the limits:
 * no wrong options are made up (so nothing becomes multiple choice) and a bare subject gets a question whose answer is
 * left for the user. The format, by what the sentence does:
 *
 *   asks and answers ("Q :: A", "Q? A")       Short, Numeric or List, by the answer
 *   says how a number comes about ("v = d/t")  Formula
 *   puts things in sequence                    Order
 *   names three things or more                 List
 *   gives one figure for one thing             Numeric
 *   defines or explains                        Short
 *   anything else                              Cloze
 *
 * The word lists are English. A sentence in another language still gets a cloze, on a number, a name or its last words.
 *
 * Pure and client-safe. scripts/idea-split-check.ts holds the examples.
 */
import { compareTwoStrings } from "string-similarity";
import { EMPTY_ADD_CONTENT, addContentOfStored, type AddContentState } from "./idea-handoff";
import { contentOfAddState, plainNumber, switchEditFormat } from "./idea-edit";
import { escapeShortAnswer } from "./short-answer";

/** The formats a split card can have. Multiple choice needs wrong options, which rules can't write. */
export const SPLIT_FORMATS = ["CLOZE", "SHORT", "NUMERIC", "LIST", "ORDER", "FORMULA"] as const;
export type SplitFormat = (typeof SPLIT_FORMATS)[number];
export const isSplitFormat = (t: string): t is SplitFormat => (SPLIT_FORMATS as readonly string[]).includes(t);

/** As much as a note holds (note-card.ts NOTE_MAX_CHARS). */
export const SPLIT_MAX_CHARS = 4000;
/** Cards saved in one go. A longer text gives the rest after these are saved. */
export const SPLIT_MAX_CARDS = 20;
const SENTENCE_MAX = 1000;

export interface SplitCard {
  /** Its sentence, hashed: the same words keep the same key while the text around them changes. */
  key: string;
  /** The words it came from. */
  source: string;
  state: AddContentState;
  /** The heading it stands under, when the card says too little without it: shown in front (headOn), never part of `state`. */
  head?: string;
}
export interface SplitResult {
  cards: SplitCard[];
  /** Words no card was made from (a bare link). They stay in the box after a save. */
  left: string[];
  /** What it is all about, in a few words: a new topic's name. Null when nothing names it. */
  topic: string | null;
}

// ── Words ────────────────────────────────────────────────────────────────

const set = (words: string) => new Set(words.trim().split(/\s+/));
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const wordsIn = (s: string) => oneLine(s).split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w));
const low = (w: string) => w.toLowerCase().replace(/[’‘]/g, "'");

const DETERMINERS = set("a an the this that these those its his her their our your my some any each every all both most many several few one");
const PREPOSITIONS = set("of in on at to for from by with without into onto over under above below between among through during within across along around against about per via than as like near behind after before until since toward towards upon off out up down");
const JOINERS = set("and or but nor so yet when while where if because although though unless that which who whom whose then than whereas");
const PRONOUNS = set("it they he she we you i this these those that there here them him us me what who which");
const LIGHT = set("not no also only just very too quite more most less least so such even still often usually always never sometimes rarely generally typically mainly mostly largely normally actually really roughly about around approximately nearly almost exactly at");
const COPULAS = set("is are was were");
const HELPERS = set("is are was were be been being am has have had do does did can could will would shall should may might must cannot can't won't don't doesn't didn't isn't aren't wasn't weren't");

const VERB_BASES =
  "move lower raise increase decrease reduce cause produce make create form build break carry store hold keep contain include need require use take give get show prove help let allow prevent stop block start begin end lead depend rely consist come go run work act affect change turn convert transform absorb release emit send receive transport connect link join separate divide split measure describe define explain represent express equal exceed follow precede become remain stay grow shrink fall rise drop gain lose win beat pay cost buy sell earn save spend invest borrow lend own control manage govern rule found invent discover write paint compose design develop introduce publish sign declare live kill attack defend protect support improve worsen strengthen weaken slow speed boost cut double triple halve multiply add subtract occur happen appear exist belong refer mean stand name know believe say tell see find hear feel learn teach train practise practice remember forget recall boil melt freeze burn dissolve evaporate condense react attract repel rotate orbit spin flow pump filter digest secrete bind activate inhibit regulate stimulate trigger encode decode copy replicate translate transcribe mutate evolve adapt inherit cover reach cross pass open close enter leave return arrive travel drive eat drink hit strike push pull lift throw catch press supply provide deliver generate trap capture collect lie sit sink float expand contract heat cool warm dry fix remove replace restore repair avoid ignore treat cure infect spread transmit detect fight breathe exchange trade tax fund finance insure hedge discount compound predict estimate test prefer choose decide balance offset last begin contribute result differ vary apply assume imply ensure maintain promote destroy damage harm surround border elect appoint pass ban abolish limit chase eat bite sting thin thicken dilute stretch bend twist fold pour mix stir chop bake cook roast fry preheat plant harvest water feed breed hunt gather mine extract refine manufacture assemble deploy install update delete insert select filter sort merge commit cache index query parse compile execute load store fetch render schedule plan track review score rank rate grade mark note list count check confirm reject accept approve deny request respond reply ask answer discuss debate argue agree disagree negotiate persuade motivate reward punish focus concentrate distract stress relax calm sleep wake walk jump climb swim ride park land launch orbit explode collapse crash recover heal hurt bleed swell itch age peak bottom reverse break bounce trend consolidate correct rally diversify rebalance allocate leverage liquidate default inflate deflate stagnate boom employ hire fire promote resign retire target aim set seek suffer invert";
const IRREGULAR =
  "made broke carried held kept took gave got shown let led began begun came went ran became grew shrank fell rose lost won paid cost bought sold spent lent wrote written known knew said told saw seen found heard felt learnt taught forgot froze frozen burnt bound cut hit struck threw caught sank lay lain drove ate drank fought chose left meant stood split spun flew spread sent built";
const VERBS = (() => {
  const out = new Set(IRREGULAR.split(" "));
  for (const b of VERB_BASES.split(" ")) {
    out.add(b);
    out.add(/(?:s|x|z|ch|sh)$/.test(b) ? `${b}es` : /[^aeiou]y$/.test(b) ? `${b.slice(0, -1)}ies` : b === "go" ? "goes" : `${b}s`);
    out.add(b.endsWith("e") ? `${b}d` : /[^aeiou]y$/.test(b) ? `${b.slice(0, -1)}ied` : `${b}ed`);
  }
  for (const w of ["thinned", "planned", "stopped", "dropped", "occurred", "travelled", "referred", "controlled", "trapped", "preferred"]) out.add(w);
  return out;
})();

/** A word that can only be a verb doing something here: "compounds", "beat", never "rate", "rule" or "returns", which are names as often. */
const BARE_VERBS = set(VERB_BASES);
const NAMES_TOO = set("rates returns runs attacks trades forecasts reports tests cuts gains drops rises falls orders plans costs funds taxes scores ranks moves changes marks notes lists counts checks results supplies designs stages controls limits plants stops starts ends breaks prices signs shows claims reviews sorts filters loads stores records models covers crosses passes shares sets sinks waters feeds lifts drives drinks strikes pushes pulls exchanges hedges discounts estimates measures separates divides works acts affects needs uses helps holds keeps bonds stresses sleeps walks jumps burns hurts peaks bottoms trends rallies defaults targets aims spreads");
export const isActing = (w: string): boolean => VERBS.has(low(w)) && !BARE_VERBS.has(low(w)) && !NAMES_TOO.has(low(w));

/** A verb as it is asked about: "rises" → does … rise, "fall" → do … fall, "caused" → did … cause. */
const ASKED = (() => {
  const out = new Map<string, { base: string; helper: "do" | "does" | "did" }>();
  for (const b of VERB_BASES.split(" ")) {
    out.set(b, { base: b, helper: "do" });
    out.set(/(?:s|x|z|ch|sh)$/.test(b) ? `${b}es` : /[^aeiou]y$/.test(b) ? `${b.slice(0, -1)}ies` : b === "go" ? "goes" : `${b}s`, { base: b, helper: "does" });
    const past = b.endsWith("e") ? `${b}d` : /[^aeiou]y$/.test(b) ? `${b.slice(0, -1)}ied` : `${b}ed`;
    if (!out.has(past)) out.set(past, { base: b, helper: "did" });
  }
  return out;
})();

const UP = "rise rises rising rose risen increase increases increased grow grows grew climb climbs climbed higher up more faster stronger larger bigger longer expand expands";
const DOWN = "fall falls falling fell fallen decrease decreases decreased decline declines declined drop drops dropped shrink shrinks shrank lower down less fewer slower weaker smaller shorter contract contracts";
const DIRECTION = set(`${UP} ${DOWN}`);

const NUMBER_WORDS = set("two three four five six seven eight nine ten eleven twelve half twice");
const MONTHS = set("january february march april may june july august september october november december");
/** What a number is a number of, when it stands beside it. */
const UNITS = set(
  "% percent per cent °c °f c f k degrees years year days day hours hour minutes minute seconds second weeks week months month centuries century km m cm mm nm kg g mg µg lb l ml km/h m/s m/s² m/s^2 mph kmh hz khz mhz ghz j kj kcal calories w kw mw v a mol pa kpa bar atm hundred thousand million billion trillion times dollars euros pounds bits bytes kb mb gb tb bpm points metres meters kilometres kilometers grams kilograms litres liters miles feet inches bc ad bce ce"
);
/** "a year" is no ampere. */
const isUnit = (t: { text: string; low: string } | undefined) => Boolean(t) && UNITS.has(t!.low) && t!.text !== "a";
/** "World War 2", "Type 1": the number is part of the name. */
const NAMED_BY_NUMBER = set("war type phase chapter article section stage part grade level version step figure table act title route highway apollo day");

/** "The stages of grief", "How to bake bread", but not "side effects of the procedure": only what is listed counts. */
function inSequence(heading: string): boolean {
  if (/\bhow to\b|\bin order\b/i.test(heading)) return true;
  const head = heading.split(/\s(?:of|in|for|to|on|from|that|which|with|at)\s/i)[0];
  return /\b(?:steps?|stages?|phases?)\b/i.test(head) || /\b(?:order|sequence|process|procedure|cycle|timeline|pathway|recipe|workflow)[\s:.?]*$/i.test(head);
}
/** A heading may carry a number after these: "Week 1". */
const HEADED_BY_NUMBER = set("week lecture lesson unit module class session book volume topic");
/** "takes place", "plays a role": the verb's filler, not what it acts on. */
const FILLER = set("place part role sense advantage rise");
const EMPTY_VERBS = set("take takes took make makes made play plays played give gives gave");
/** "Note:", "Example:": a label on the sentence, not the thing it defines. */
const LABELS = /^(?:note|notes|tip|example|e\.g\.|eg|remember|reminder|important|key point|key idea|fact|fun fact|til|idea|takeaway|summary|warning|nb|n\.b\.)\s*[:–—-]\s*/i;
const OPENERS =
  /^(?:(?:also|so|however|therefore|thus|hence|moreover|furthermore|in fact|in short|basically|actually|interestingly|overall|in addition|additionally|note that|remember that|today i learne?[dt](?: that)?|til(?: that)?|for example|for instance|e\.g\.|i (?:just )?learne?[dt] that|i read that|it turns out that|the key is that|keep in mind that|the point is that)[,:]?\s+)+/i;

const PEOPLE = set("author founder president king queen inventor ceo leader father mother director writer discoverer painter composer emperor chancellor minister physicist chemist biologist scientist mathematician philosopher economist engineer artist poet novelist explorer psychologist astronomer politician general singer actor musician architect statesman");

/** A lone "It", "They"… that stands for what the last sentence was about. */
const STANDS_IN = /^(it|they|he|she|its|their|these|this|that|those|his|her)\b/i;
/** "Vitamin K reverses it", "Only the first one is paid for": short, and about something said before. */
const POINTS_BACK = /^(?!.*\b(?:unless|if|when|until|because|once|before|after|while)\b).*\s(?:it|them|him|her)[.!]*$|^(?:only\s+)?the\s+(?:first|second|former|latter|other)\s+(?:(?:one|two)\s+)?(?:is|are|was|were)\b/i;
/** Of two things: the sentence above alone holds only the second. */
const POINTS_FAR = /^(?:only\s+)?the\s+(?:first|former)\b/i;
/** Its full stop put back, so the sentence shown after it starts anew. */
const stopped = (s: string) => (/[.!?…:;]["'”’)\]]*$/.test(s) ? s : `${s}.`);

// ── Small text tools ─────────────────────────────────────────────────────

/** Its first letter raised, unless the word has its own capitals (mRNA, pH) or is no word (hunter22, useState(0), npm run). */
const AS_TYPED = /^\p{Ll}\S*[\p{Lu}\d_(\\@]|^(?:npm|npx|git|docker|sudo|pip|cd|const|let|var|def|import|select)\s|&&/u;
const raise = (s: string) => (AS_TYPED.test(s) ? s : s.charAt(0).toLocaleUpperCase() + s.slice(1));
const unstop = (s: string) => s.trim().replace(/[\s.,;:…]+$/u, "").trim();
const isLink = (s: string) => /^(?:https?:\/\/|www\.)\S+$/i.test(s.trim());

/** Endings only common nouns have: safe to write small inside a question. */
const COMMON_NOUN = /(?:tion|sion|ment|ness|ity|ism|ics|ology|ing|sis|ance|ence|ship|hood|ure|ory|cy|ose|ase|cle|tude|age)$/;

/** "Kelly criterion", "Calvin cycle": what comes before these is as often a person as not, so its capital stays. */
const NAMED_AFTER = set("law laws theorem criterion cycle effect principle equation constant syndrome disease curve test distribution model paradox scale number method plan treaty war wall street river ratio technique transform");

/** The start of a sentence as it reads in the middle of one: "The capital" → "the capital", "Paris" stays. */
function inside(phrase: string, plural = false): string {
  const [first = "", second = ""] = phrase.split(" ");
  if (!/^\p{Lu}\p{Ll}*$/u.test(first)) return phrase;
  const small = first.toLowerCase();
  const common =
    small === "how" || DETERMINERS.has(small) || NUMBER_WORDS.has(small) || PREPOSITIONS.has(small) || COMMON_NOUN.test(small) || (second ? /^\p{Ll}/u.test(second) && !NAMED_AFTER.has(low(phrase.split(" ").pop() ?? "")) && (!PREPOSITIONS.has(second) || (plural && /[^s]s$/.test(small))) : plural);
  return common ? small + phrase.slice(first.length) : phrase;
}

const ABBREVIATION = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|dr|mr|mrs|ms|prof|st|no|fig|inc|ltd|co|jr|sr|\p{L})\.$/iu;

/** 'who said "veni vidi vici?" julius caesar': a question that ends in a quotation, and its answer in small letters. */
const answersQuoted = (stop: string, sentence: string, next: string) =>
  /^\?["'”’)\]]+$/.test(stop) && ASKS.test(sentence) && wordsIn(next).length > 1 && !/^(?:means?|in|on|at|to|and|or|of|from|by|is|are|was|were)\b/.test(next);

/** One line as its sentences. */
function sentencesOf(line: string): string[] {
  const out: string[] = [];
  let from = 0;
  const re = /[.!?…]+["'”’)\]]*(?=\s)/g;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    const end = m.index + m[0].length;
    const sentence = line.slice(from, end).trim();
    const next = line.slice(end).trimStart();
    if (!sentence || !next) continue;
    // "vitamin C. The body" and "etc. The rest" do end; "Dr. Smith said" doesn't.
    if (m[0] === "." && ABBREVIATION.test(sentence) && !(/(?:\betc|(?:^|\s)\p{L})\.$/iu.test(sentence) && /^\p{Lu}\p{Ll}+\s+\p{Ll}/u.test(next))) continue;
    // 'wait… what', 'he asked "why?" and left': the sentence goes on. 'who said "veni vidi vici?" julius caesar' and '(made there.) glucagon …' end.
    if (/^(?:…|\.{2,})|["'”’)\]]$/.test(m[0]) && /^\p{Ll}/u.test(next) && m[0] !== ".)" && !answersQuoted(m[0], sentence, next)) continue;
    out.push(sentence);
    from = end;
  }
  const rest = line.slice(from).trim();
  if (rest) out.push(rest);
  // "A does this; B does that" is two sentences when both halves are.
  return out.flatMap((s) => {
    const halves = s.split(/;\s+/);
    return halves.length > 1 && halves.every((h) => wordsIn(h).length >= 3 && hasVerb(h)) ? halves : [s];
  });
}

/** Where the first verb is, or -1. A word after "the" is a noun, and so is one straight before another verb. */
function verbAt(words: readonly string[], from = 1): number {
  for (let i = Math.max(0, from); i < words.length; i++) {
    const w = low(words[i]).replace(/[^\p{L}']/gu, "");
    if (HELPERS.has(w)) return i;
    if (!VERBS.has(w)) continue;
    const before = i > 0 ? low(words[i - 1]) : "";
    if (DETERMINERS.has(before) || (PREPOSITIONS.has(before) && before !== "to")) continue;
    const after = low(words[i + 1] ?? "").replace(/[^\p{L}']/gu, "");
    if ((VERBS.has(after) || HELPERS.has(after)) && !SAYING.has(w)) continue;
    // "the cost of": a noun.
    if (after === "of" && w !== "consist" && w !== "consists") continue;
    return i;
  }
  return -1;
}
/** "Aspirin thins blood", "Cut losses early": a verb the list doesn't know, or an order. Only where a wrong guess costs little. */
function likelyVerbAt(words: readonly string[], from = 1): number {
  const v = verbAt(words, from);
  if (v >= 0) return v;
  const first = low(words[0] ?? "");
  if (from <= 1 && words.length > 2 && ASKED.get(first)?.helper === "do" && !/^(?:of|to)$/.test(low(words[1]))) return 0;
  for (let i = Math.max(1, from); i < words.length - 1 && i < 6; i++) {
    const w = low(words[i]);
    if (/^\p{Ll}{3,}(?:[^sui]s|ed)$/u.test(w) && !DETERMINERS.has(low(words[i - 1])) && !PREPOSITIONS.has(low(words[i - 1])) && !/^(?:of|and|or|is|are)$/.test(low(words[i + 1]))) return i;
  }
  return -1;
}
const hasVerb = (s: string) => likelyVerbAt(wordsIn(s)) >= 0;

/** "a, b and c" as its parts; null unless there are at least `min`, each short enough to be an item. */
function itemsOf(text: string, min = 3): string[] | null {
  const flat = unstop(text).replace(/,?\s+(?:and|or|&)\s+(?!.*(?:,\s|\s(?:and|or|&)\s))/i, ", ");
  const items = flat
    .split(/[,;]\s+/)
    .map((x) => unstop(x))
    .filter(Boolean);
  if (items.length < min) return null;
  return items.every((x) => wordsIn(x).length >= 1 && wordsIn(x).length <= 6 && !wordsIn(x).some((w) => COPULAS.has(low(w)) || JOINERS.has(low(w)))) ? items : null;
}

// ── The cards ────────────────────────────────────────────────────────────

const blank = (): AddContentState => ({ ...EMPTY_ADD_CONTENT, listItems: ["", ""], orderItems: ["", ""], options: ["", ""], variants: [] });
const short = (question: string, answer: string): AddContentState => ({ ...blank(), type: "SHORT", shortQuestion: question, shortAnswer: answer && escapeShortAnswer(answer) });
const list = (prompt: string, items: readonly string[]): AddContentState => ({ ...blank(), type: "LIST", listPrompt: prompt, listItems: [...items] });
const order = (prompt: string, items: readonly string[]): AddContentState => ({ ...blank(), type: "ORDER", orderPrompt: prompt, orderItems: items.map(raise) });
const cloze = (text: string): AddContentState => ({ ...blank(), type: "CLOZE", clozeText: text });
const formula = (question: string, answer: string): AddContentState => ({ ...blank(), type: "FORMULA", formulaQuestion: question, formulaAnswer: answer });

interface Figure {
  value: string;
  unit: string;
  about: boolean;
}

/** A text that is one figure and nothing else: "9.81 m/s²", "about 5 million", "$20", "-4%". */
function figureOf(text: string): Figure | null {
  const m = /^(about|around|approximately|approx\.?|roughly|nearly|almost|~|≈)?\s*([$£€¥])?\s*([-−]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[-−]?\d+(?:\.\d+)?)\s*(\S.*)?$/i.exec(unstop(text));
  if (!m) return null;
  const rest = (m[4] ?? "").trim();
  const first = low(rest.split(/\s+/)[0] ?? "");
  if (/\d/.test(rest.replace(/[²³]|\^-?\d/g, "")) || /^[-–—,./:x×=+]/.test(rest) || wordsIn(rest).length > 3) return null;
  if (MONTHS.has(first) || (first !== "per" && first !== "%" && (PREPOSITIONS.has(first) || JOINERS.has(first) || HELPERS.has(first)))) return null;
  const value = m[3].replace(/−/, "-");
  if (plainNumber(value) === null) return null;
  return { value, unit: [m[2], rest].filter(Boolean).join(" "), about: Boolean(m[1]) };
}

function numeric(prompt: string, f: Figure): AddContentState {
  // "About 300" is right at 310 too; a plain figure is exact.
  const tolerance = f.about ? String(Number((Math.abs(plainNumber(f.value) ?? 0) * 0.05).toPrecision(2))) : "0";
  return { ...blank(), type: "NUMERIC", numericPrompt: prompt, numericValue: f.value, numericTolerance: tolerance, numericUnit: f.unit };
}

const ASKS = /^(?:why|how|what|who|where|when|which|whose|is|are|was|were|do|does|did|can|could|should|would|will|has|have)\b/i;
/** The format an answer calls for, when the question is already there. */
function answered(asked: string, answer: string): AddContentState {
  const question = ASKS.test(asked) && !/[?.!:]$/.test(asked) ? `${asked}?` : asked;
  const said = answer.trim();
  const figure = figureOf(said);
  if (figure) return numeric(question, figure);
  const items = itemsOf(said);
  if (items) return inSequence(question) ? order(question, items) : list(question, items);
  const lines = said.split("\n").map((l) => unstop(l.replace(BULLET, ""))).filter(Boolean);
  if (lines.length >= 2 && lines.every((l) => wordsIn(l).length <= 8)) return inSequence(question) ? order(question, lines) : list(question, lines);
  return short(question, raise(said));
}

// ── Sentence completion ──────────────────────────────────────────────────

interface Token {
  /** The word without the punctuation round it, and where it is. */
  text: string;
  low: string;
  start: number;
  end: number;
  /** Something closes after it (a comma, a bracket). */
  shut: boolean;
}

const closes = (c: string | undefined, before: string) => (c === ")" && before.includes("(") && !before.includes(")")) || (c === "]" && before.includes("[") && !before.includes("]"));

function tokensOf(sentence: string): Token[] {
  const out: Token[] = [];
  // "O(n log n)" is one word.
  for (const m of sentence.matchAll(/[^\s()]+\([^()]*\)\S*|\S+/g)) {
    const lead = /^["'“‘(\[«]+/.exec(m[0])?.[0].length ?? 0;
    const tail = /["'”’)\]»,;:.!?…]+$/.exec(m[0].slice(lead))?.[0].length ?? 0;
    let to = m[0].length - tail;
    // "cos(x)" and "a[0]" keep the bracket they opened.
    if (closes(m[0][to], m[0].slice(lead, to))) to++;
    const text = m[0].slice(lead, to);
    if (!text) continue;
    out.push({ text, low: low(text), start: m.index + lead, end: m.index + to, shut: to < m[0].length });
  }
  return out;
}

const isNumber = (t: string) => /^[£$€¥~≈<>±+−-]?\d[\d.,:/–-]*(?:st|nd|rd|th|%|x|k|bn|°[CF]?|s|(?:km|cm|mm|kg|mg|ml|m|g|l|km\/h|m\/s²?|hz|gb|mb)(?=$))?$/iu.test(t);
/** A word that can be the thing asked for: not a small word, not a helper. */
const isContent = (t: Token) => /[\p{L}\p{N}]/u.test(t.text) && !DETERMINERS.has(t.low) && !PREPOSITIONS.has(t.low) && !JOINERS.has(t.low) && !PRONOUNS.has(t.low) && !HELPERS.has(t.low) && !LIGHT.has(t.low);
const isParticiple = (w: string) => /(?:ed|en)$/.test(w) || set("made built found known held kept born led written sold bought paid set put lost bound").has(w);

const TITLES = set("dr mr mrs ms prof st sir");
/** "He said light is a particle": what was said is the point. */
const SAYING = set("say says said think thinks thought believe believes believed show shows showed shown teach teaches taught know knows knew argue argues argued claim claims claimed suggest suggests suggested find finds found prove proves proved");
/** "options greeks", "stocks"; not physics, stress, analysis or status. */
const isPlural = (name: string) => /[^s'’ui]s$/i.test(name) && !/ics$/i.test(name);
/** Said of how or when: left showing behind the thing itself. */
const MANNER = set("early late later soon again well together apart twice once");

interface Span {
  from: number;
  to: number;
  score: number;
  number?: boolean;
}

/** The words worth hiding, scored. */
function spansOf(tokens: readonly Token[], known: ReadonlySet<string>): Span[] {
  const spans: Span[] = [];
  const n = tokens.length;
  const capital = (i: number) => /^\p{Lu}/u.test(tokens[i].text) && tokens[i].text !== "I";
  const shouting = tokens.filter((_, i) => capital(i)).length > n * 0.6;
  const said = tokens.map((t) => t.text);
  const verb = likelyVerbAt(said);

  for (let i = 0; i < n; i++) {
    const t = tokens[i];
    // A figure, with what it is a figure of and the rest of its date.
    if (isNumber(t.text)) {
      const before = tokens[i - 1];
      const named = (before && NAMED_BY_NUMBER.has(before.low) && /^\d{1,2}$/.test(t.text)) || (before?.low === "of" && tokens[i - 2]?.low === "rule") ||
        // "Omega 3 lowers", "The S&P 500 returned": a small number before the verb, right after its noun.
        (before && i < verb && /^\d{1,3}$/.test(t.text) && !before.shut && !t.shut && isContent(before) && !isNumber(before.text) && !isUnit(tokens[i + 1]) && !/^(?:to|or|-|–)$/.test(tokens[i + 1]?.low ?? ""));
      let from = i;
      let to = i;
      if (before && MONTHS.has(before.low) && !before.shut) from = i - 1;
      while (to + 1 < n && (isUnit(tokens[to + 1]) || MONTHS.has(tokens[to + 1].low) || (from < i && to === i && /^\d{4}$/.test(tokens[to + 1].text)) || (MONTHS.has(tokens[to].low) && /^\d{4}$/.test(tokens[to + 1].text))) && (!tokens[to].shut || (from < i && to === i))) to++;
      // "2 to 3 percent" is one answer.
      while (from === i && !tokens[to].shut && /^\d+$/.test(tokens[to].text) && /^\d+$/.test(tokens[to + 1]?.text ?? "")) to++;
      if (from === i && to === i && !t.shut && /^(?:to|or|-|–)$/.test(tokens[i + 1]?.low ?? "") && isNumber(tokens[i + 2]?.text ?? "")) {
        to = i + 2;
        while (to + 1 < n && !tokens[to].shut && isUnit(tokens[to + 1])) to++;
      }
      // Said twice ("the rule of 72: 72 divided by…"), the other one gives it away.
      const twice = from === to && tokens.filter((x) => x.text === t.text).length > 1;
      if (!named && !twice) spans.push({ from, to, score: 90, number: true });
      i = to;
      continue;
    }
    if (NUMBER_WORDS.has(t.low) && i > 0) spans.push({ from: i, to: i, score: 56 });
    // A name in the middle of the sentence.
    if (i > 0 && capital(i) && t.text.length > 1 && !shouting && !TITLES.has(tokens[i - 1].low)) {
      let to = i;
      while (to + 1 < n && to - i < 3 && !tokens[to].shut && (capital(to + 1) || (tokens[to + 1].low === "of" && to + 2 < n && capital(to + 2)))) to++;
      // "Warren Buffett said": the rest of the name it opens with is who, not what.
      // So is "The Calvin" of "The Calvin cycle makes glucose".
      const opening = i === 1 && !tokens[0].shut && ((capital(0) && isContent(tokens[0])) || /^(?:the|a|an)$/.test(tokens[0].low));
      spans.push({ from: i, to, score: opening ? 20 : 65 });
      i = to;
    }
  }

  // Which way it goes: "When rates rise, bond prices fall" asks for "fall", never for the condition.
  const opens = /^(?:when|if|as|once|while)$/.test(tokens[0]?.low ?? "");
  const comma = opens ? tokens.findIndex((t) => t.shut) : -1;
  const clause = opens ? -1 : tokens.findIndex((t, i) => i > 1 && /^(?:when|if|as|once|while)$/.test(t.low));
  if (comma >= 0 || clause >= 0) {
    for (let i = comma >= 0 ? comma + 1 : 1; i < (clause >= 0 ? clause : n); i++) if (DIRECTION.has(tokens[i].low)) spans.push({ from: i, to: i, score: 72 });
  }

  /** The run of content words from `i`, at most four. */
  const run = (i: number): Span | null => {
    let at = i;
    while (at < n && !isContent(tokens[at])) at++;
    if (at >= n) return null;
    let to = at;
    while (to + 1 < n && !tokens[to].shut && isContent(tokens[to + 1]) && !isNumber(tokens[to + 1].text) && !MANNER.has(tokens[to + 1].low) && !/ly$/.test(tokens[to + 1].low)) to++;
    if (to - at > 3) at = to - 2;
    return { from: at, to, score: 0 };
  };

  // What the verb acts on, or what the subject is.
  let v = likelyVerbAt(said, comma >= 0 ? comma + 2 : 1);
  if (v >= 0 && (SAYING.has(tokens[v].low) || tokens[v + 1]?.low === "that")) {
    const inner = verbAt(said, v + (tokens[v + 1]?.low === "that" ? 3 : 2));
    if (inner > 0) v = inner;
  }
  if (v >= 0) {
    let at = v + 1;
    // "is made in the pancreas", "can be stored as fat": past the helpers and the participle.
    while (at < n && (HELPERS.has(tokens[at].low) || LIGHT.has(tokens[at].low))) at++;
    if (at < n && at > v && HELPERS.has(tokens[v].low) && (isParticiple(tokens[at].low) || VERBS.has(tokens[at].low)) && at + 1 < n) at++;
    const hit = run(at);
    const filler = hit && EMPTY_VERBS.has(tokens[v].low) && tokens.slice(hit.from, hit.to + 1).some((t) => FILLER.has(t.low));
    if (hit && !filler) spans.push({ ...hit, score: 58 });
  }

  // The last thing said.
  for (let i = n - 1, left = 1; i > 0 && left > 0; i--) {
    if (!isContent(tokens[i])) continue;
    let from = i;
    while (from - 1 > 0 && i - from < 2 && !tokens[from - 1].shut && isContent(tokens[from - 1]) && !VERBS.has(tokens[from - 1].low)) from--;
    spans.push({ from, to: i, score: 40 });
    left--;
  }

  const content = tokens.filter(isContent).length;
  // "In Python, a list is mutable": the part before the comma says where, not what.
  const where = PREPOSITIONS.has(tokens[0]?.low ?? "") ? tokens.findIndex((t) => t.shut) : -1;
  return spans.map((s) => {
    const own = tokens.slice(s.from, s.to + 1);
    const hidden = own.filter(isContent).length;
    let score = s.score;
    if (own.every((t) => !isContent(t) || known.has(t.low))) score -= 30;
    // Said again elsewhere in the sentence, it isn't hidden at all.
    if (own.every((t) => !isContent(t) || tokens.filter((x) => x.low === t.low).length > own.filter((x) => x.low === t.low).length)) score -= 25;
    if (where >= 0 && where < n - 2 && s.to <= where && !s.number) score -= 40;
    // Something has to be left to go by.
    if (content - hidden < 1) score -= 60;
    return { ...s, score };
  });
}

/** The user's own {{blanks}}, if the sentence has any. */
const OWN_BLANK = /\{\{[^{}]+\}\}/;

/** The sentence with its key words in {{ }}: one blank, or two when it gives two figures. Null when no word can be hidden. */
export function clozeOf(sentence: string, known: ReadonlySet<string> = new Set()): string | null {
  const text = oneLine(sentence);
  // With everything hidden there is nothing to go by.
  if (OWN_BLANK.test(text)) return /[\p{L}\p{N}]/u.test(text.replace(/\{\{[^{}]+\}\}/g, "")) ? text : null;
  // "**word**" is a blank the user already pointed at.
  const marked = /\*\*([^*{}]+)\*\*/.exec(text);
  if (marked) return text.replace(marked[0], `{{${marked[1].trim()}}}`).replace(/\*\*/g, "");
  const clean = text.replace(/\{\{|\}\}/g, "");
  const tokens = tokensOf(clean);
  if (tokens.length < 2) return null;
  // A blank beside a brace of the text's own ("{key: value}") couldn't be told from it.
  const clear = (from: number, to: number) => !/[{}]/.test(clean.slice(Math.max(0, tokens[from].start - 1), tokens[to].end + 1));
  const spans = spansOf(tokens, known).filter((s) => clear(s.from, s.to)).sort((a, b) => b.score - a.score || b.from - a.from);
  let best = spans.slice(0, 1);
  if (best[0]?.number) best = spans.filter((s) => s.number && s.score === best[0].score).sort((a, b) => a.from - b.from).slice(0, 2);
  if (best.length === 0) {
    // Only small words: the longest of them, so there is something to tap from.
    const at = tokens.reduce((a, t, i) => (i > 0 && clear(i, i) && (a < 0 || t.text.length >= tokens[a].text.length) ? i : a), -1);
    if (at < 0) return null;
    best = [{ from: at, to: at, score: 0 }];
  }
  let out = clean;
  for (const s of [...best].sort((a, b) => b.from - a.from)) {
    const from = tokens[s.from].start;
    const to = tokens[s.to].end;
    out = `${out.slice(0, from)}{{${out.slice(from, to)}}}${out.slice(to)}`;
  }
  return out;
}

export interface ClozeWord {
  /** The characters before the word that belong to no word (spaces, brackets), then the word, then what follows it. */
  lead: string;
  text: string;
  tail: string;
  /** Which blank it is in, from 0; null when it shows. */
  blank: number | null;
}

/** A cloze sentence as words that can be tapped. */
export function clozeWords(text: string): ClozeWord[] {
  const out: ClozeWord[] = [];
  let n = 0;
  for (const part of text.split(/(\{\{[^{}]*\}\})/)) {
    const hidden = part.startsWith("{{") && part.endsWith("}}") && part.length > 4;
    const body = hidden ? part.slice(2, -2) : part;
    let at = 0;
    for (const m of body.matchAll(/\S+/g)) {
      const lead = body.slice(at, m.index) + (/^["'“‘(\[«]+(?=.)/.exec(m[0])?.[0] ?? "");
      const word = m[0].slice(lead.length - (m.index - at));
      let tail = /(?!^)["'”’)\]»,;:.!?…]+$/.exec(word)?.[0] ?? "";
      // A bracket it opened is its own: "a[0]", "{{O(n log n)}}".
      if (tail && closes(tail[0], hidden ? body.slice(0, m.index + m[0].length - tail.length) : word.slice(0, word.length - tail.length))) tail = tail.slice(1);
      // "{{Paris}}." leaves its full stop alone between two parts: it belongs to the word before it.
      if (!/[\p{L}\p{N}]/u.test(word) && lead === "" && out.length > 0) out[out.length - 1].tail += word;
      else out.push({ lead, text: word.slice(0, word.length - tail.length), tail, blank: hidden ? n : null });
      at = m.index + m[0].length;
    }
    if (out.length > 0 && at < body.length) out[out.length - 1].tail += body.slice(at);
    if (hidden) n++;
  }
  return out;
}

/** The words back as the text a cloze is written in. Words of one blank stay one blank. */
function clozeText(words: readonly ClozeWord[]): string {
  let out = "";
  words.forEach((w, i) => {
    const opens = w.blank !== null && words[i - 1]?.blank !== w.blank;
    const shuts = w.blank !== null && words[i + 1]?.blank !== w.blank;
    out += `${w.lead}${opens ? "{{" : ""}${w.text}${shuts ? "}}" : ""}${w.tail}`;
  });
  return out;
}

/** One tap on word `i`: hidden, together with a blank right beside it, or shown again. */
export function toggleBlank(text: string, i: number): string {
  const words = clozeWords(text);
  const w = words[i];
  if (!w) return text;
  if (w.blank !== null) {
    // A word out of the middle leaves a blank on each side.
    const was = w.blank;
    w.blank = null;
    for (let j = i + 1; j < words.length && words[j].blank === was; j++) words[j].blank = 1000 + was;
  } else {
    // Joined to a neighbour only across plain space: "gold, silver" are two answers.
    const before = words[i - 1];
    const after = words[i + 1];
    const near = (a: ClozeWord | undefined, b: ClozeWord | undefined) => Boolean(a && b) && /^\s*$/.test(a!.tail) && /^\s*$/.test(b!.lead);
    const left = near(before, w) ? (before?.blank ?? null) : null;
    const right = near(w, after) ? (after?.blank ?? null) : null;
    w.blank = left ?? right ?? 2000;
    if (left !== null && right !== null) for (const x of words) if (x.blank === right) x.blank = left;
  }
  return clozeText(words);
}

// ── Reading one sentence ─────────────────────────────────────────────────

const lower = (s: string) => low(s);
const Q = (s: string) => `${s.replace(/[\s?.!,;:]+$/, "")}?`;

const FUNCTION_NAMES = set("sqrt log ln exp sin cos tan abs min max sum lim");
/** Something a formula is made of, with an operator between every two names. */
function isExpression(s: string): boolean {
  const t = s.trim();
  if (!t || !/^[\p{L}\p{N}\s+\-−–*/^().,×·⋅÷√²³₀-₉_\\{}|!%]+$/u.test(t) || /\p{L}{2,}\s+\p{L}{2,}/u.test(t)) return false;
  return !/[,;]\s/.test(t) && !(t.match(/\p{L}{3,}/gu) ?? []).some((w) => HELPERS.has(low(w)) && !FUNCTION_NAMES.has(low(w)));
}

/** "v = d/t", "Speed: v = d / t", "The area of a circle is A = πr²". */
function formulaCard(s: string): AddContentState | null {
  const at = s.indexOf("=");
  if (at < 1 || /[=<>!]/.test(s[at - 1]) || /[=>]/.test(s[at + 1] ?? "") || s.indexOf("=", at + 1) >= 0) return null;
  const rhs = unstop(s.slice(at + 1).replace(GLOSS, ""));
  let lhs = s.slice(0, at).trim();
  let name = "";
  const named = /^(.+?)(?:\s*[:–—]\s*|\s+is\s+|,\s+)(\S+(?:\([^)]*\))?)$/.exec(lhs);
  if (named) [, name, lhs] = named;
  if (!isExpression(lhs) || !isExpression(rhs)) return null;
  const figure = figureOf(rhs);
  if (figure) return numeric(Q(`What is ${name ? inside(name) : lhs}`), figure);
  if (!/\p{L}/u.test(rhs)) return null;
  // "hola = hello" is a word and its meaning.
  if (/^\p{L}\p{Ll}+$/u.test(lhs) && /^\p{L}{3,}$/u.test(rhs) && /[aeiouyà-ỹ]/i.test(rhs)) return null;
  const about = name.replace(/^(?:the\s+)?(?:formula|equation)\s+(?:for|of)\s+/i, "");
  return formula(about ? Q(`What is the formula for ${/^\p{Lu}\p{Ll}+$/u.test(about) ? low(about) : inside(about)}`) : Q(`What does ${lhs} equal`), `${lhs} = ${rhs}`);
}

/** An equation in words, or one the grader can't read: its right side is what to recall. */
function equationInWords(s: string): string | null {
  const says = /^([^=:,]{2,60}?\s(?:is|are|equals?))\s+([^=]{3,120})$/i.exec(s);
  if (says && !s.includes("=") && /\S\s+[+/*×÷−]\s+\S/.test(says[2]) && !/[{},]/.test(s) && !hasVerb(says[2])) return `${says[1]} {{${unstop(says[2])}}}`;
  const m = /^([^=<>!]{1,80}?)\s*=\s*([^=<>]{2,120})$/.exec(s);
  // "y = mx + b is the equation of a line" is about the equation.
  const about = m && /^(.+?)\s+(?:is|are|was|were|means|gives|gets|returns|has)\s+\S/i.exec(m[2]);
  if (about && about[1].toLowerCase() !== "what" && isExpression(about[1])) return null;
  return m && !/[{}]/.test(s) ? `${m[1].trim()} = {{${unstop(m[2])}}}` : null;
}

/** "What … ?" for a named list, by the verb that introduced it. */
function askWhat(subject: string, verb: string): string {
  const s = inside(subject, true);
  const v = lower(verb);
  if (v === "are" || v === "were") return Q(`What ${v} ${s}`);
  if (/^(?:is|are)\s/.test(v)) return Q(`What ${v.split(" ")[0]} ${s} ${v.split(" ").slice(1).join(" ")}`);
  const does = /s(?:\s|$)/.test(v.split(" ")[0]) && v.split(" ")[0] !== "discuss";
  const base = v === "has" ? "have" : does ? v.replace(/^(\S+?)s(?=\s|$)/, "$1") : v;
  return Q(`What ${does ? "does" : "do"} ${s} ${base}`);
}

const LISTS =
  /^(.{2,90}?)\s+(are(?:\s+(?:made (?:up )?of|divided into|composed of|split into))?|is\s+(?:made (?:up )?of|divided into|composed of|split into)|were|includes?|consists? of|contains?|comprises?|has|have|needs?|requires?|involves?)(?::\s*|\s+)(.+)$/i;

/** "The three states of matter are solid, liquid and gas", "Helium, neon and argon are noble gases". */
function listCard(s: string): AddContentState | null {
  // "DNA has four bases: adenine, thymine, guanine and cytosine".
  const counted = /^([^:]{3,120}):\s+(.+)$/.exec(s);
  const doing = counted && /^(?:how )?to\s+(\S.*)$/i.exec(counted[1]);
  const steps = doing && itemsOf(counted[2]);
  if (doing && steps) return order(`Put in order: ${doing[1]}`, steps);
  if (counted && hasVerb(counted[1]) && !NOUN_LAST.test(counted[1]) && !/\b(?:are|is|were|include|includes|contain|contains|consists? of|need|needs|require|requires)$/i.test(counted[1])) {
    const items = itemsOf(counted[2]);
    if (items) return inSequence(counted[1]) ? order(`${counted[1]}. Put them in order`, items) : list(`${counted[1]}. Name them`, items);
  }
  const front = /^(.+?,.+?(?:\s+and\s+|\s*&\s*)\S.*?)\s+(are|were)\s+(.+)$/i.exec(s);
  // "In 1969, Neil Armstrong and …": when and where are no part of the list.
  if (front && !PLACES_IT.test(s)) {
    const items = itemsOf(front[1]);
    const what = unstop(front[3]);
    // Two words or more, or a plural: "are noble gases", never "are red".
    if (items && !NEGATED.test(what) && wordsIn(what).length <= 8 && (/^the\s/i.test(what) || /s$/i.test(wordsIn(what)[wordsIn(what).length - 1] ?? "") || /\bof\b/i.test(what))) {
      const kind = what.replace(/^(?:all|both|examples of|types of|kinds of)\s+/i, "");
      return list(/^the\s/i.test(kind) ? Q(`What ${lower(front[2])} ${kind}`) : `Name ${items.length} ${kind}`, items.map((x, i) => (i === 0 ? x : raise(x))));
    }
  }
  const m = LISTS.exec(s);
  if (!m) return null;
  const [, subject, verb, rest] = m;
  if (subject.includes(",") || PRONOUNS.has(lower(subject.split(" ")[0])) || verbAt(wordsIn(subject)) >= 0 || /^(?:when|if|because|although)\b/i.test(subject)) return null;
  const items = itemsOf(rest);
  if (!items) return null;
  // "A cat has four legs, a spider has eight …" says something about each.
  if (items.slice(1).some((x) => /\s(?:has|have|had|needs?|requires?|contains?|includes?|involves?)(?:\s|$)/i.test(x))) return null;
  if (partNegated(items) || /\b(?:except|but not)\b/i.test(rest)) return null;
  // "Bonds are safe, liquid and boring" describes; it doesn't name.
  if (/^(?:are|were)$/i.test(verb) && !/^(?:the|all|our|my|its|their|\d+|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(subject) && !/\b(?:types|kinds|parts|examples|forms|causes|effects|signs|symptoms|elements|components|branches|layers|factors|members|benefits|goals)\b/i.test(subject)) return null;
  if (inSequence(subject)) return order(`Put in order: ${inside(subject, true)}`, items);
  return list(askWhat(subject, verb), items);
}

/** "First … then … finally …" and "a → b → c". */
function orderCard(s: string, lead: string | null): AddContentState | null {
  const arrows = s.split(/\s*(?:→|⟶|-+>|=+>)\s*/).map(unstop).filter(Boolean);
  if (arrows.length >= 3) {
    const named = /^(.{2,60}?):\s+(.+)$/.exec(arrows[0]);
    const name = named ? named[1] : lead;
    return order(name ? `Put in order: ${inside(name, true)}` : "Put these in order", named ? [named[2], ...arrows.slice(1)] : arrows);
  }
  const m = /^(.*?)\b(?:first(?:ly)?|start by|begin by),?\s+(.+)$/i.exec(s);
  if (!m || !/[,;.]?\s*(?:and\s+)?\b(?:then|next|finally|lastly|after that)\b/i.test(m[2]) || /\bthe\s+$/i.test(m[1])) return null;
  const steps = m[2]
    .split(/[,;.]?\s*(?:and\s+)?\b(?:then|next|finally|lastly|after that|second(?:ly)?|third(?:ly)?)\b,?\s*/i)
    .map(unstop)
    .filter(Boolean);
  if (steps.length < 3) return null;
  const name = unstop(m[1]).replace(/^to\s+/i, "") || lead;
  return order(name ? `Put in order: ${inside(name, true)}` : "Put these steps in order", steps);
}

interface Read {
  state: AddContentState;
  subject: string | null;
  /** Words the card leaves out: "(only for an ideal gas)" after its formula. */
  aside?: string;
}
/** "E = mc^2 (energy equals …)": the words in brackets explain it. */
// Looked for ahead, not by a repeat inside a repeat: that took seconds a letter while the bracket was still open.
const GLOSS = /\s+\(((?=[^()]*\p{L}{2}\s[^()]*\p{L}{2}\s)[^()]*)\)\s*$/u;
/** "no nucleus, cytoplasm or ribosomes": the "no" is for all of them, so it is no list of what there is. */
const NEGATED = /^(?:no|not|neither|never)\b/i;
const partNegated = (items: readonly string[]) => NEGATED.test(items[0]) && !items.every((x) => NEGATED.test(x));

const PLACES_IT = /^(?:in|on|at|by|for|from|with|without|during|under|after|before|until|to|of)\s/i;

/** Nothing before a definition's verb can be a clause, a list or a stand-in. */
const isSubject = (s: string, max = 8) => {
  const w = wordsIn(s);
  return w.length >= 1 && w.length <= max && !(w.length === 1 && DETERMINERS.has(lower(w[0]))) && !/[,;:?!]/.test(s) && (s.match(/["“”]/g) ?? []).length % 2 === 0 && !PRONOUNS.has(lower(w[0])) && !/^(?:when|if|because|although|while|as|since|not)$/i.test(w[0]) && !PLACES_IT.test(s) && verbAt(w) < 0;
};

/** "21,000 km long", "85 years old": asked as "How long is …?". */
function figureCard(subject: string, be: string, f: Figure): AddContentState {
  const m = /^(.*?)\s*\b(long|tall|high|deep|wide|old|thick|heavy|far|big|away)$/i.exec(f.unit);
  if (m && m[1]) return numeric(Q(`How ${m[2].toLowerCase() === "away" ? "far away" : m[2].toLowerCase()} ${be} ${inside(subject, be === "are" || be === "were")}`), { ...f, unit: m[1] });
  return numeric(Q(`What ${be} ${inside(subject, be === "are" || be === "were")}`), f);
}

const VERDICT = /^(?:true|false|myth|wrong|right|correct|incorrect)$/i;

function definitionCard(s: string): Read | null {
  // "Term: what it is", "Term - what it is".
  const term = /^(.{1,60}?)(?::|\s[–—-])\s+(\S.*)$/.exec(s);
  if (term && (isSubject(term[1], 6) || (wordsIn(term[1]).length > 1 && isSubject(term[1].replace(/\s\S+$/, ""), 5))) && !/^\d/.test(term[1])) {
    const [, left, right] = term;
    // "FALSE: the great wall is visible from space" is a verdict on it, not the name of it.
    if (VERDICT.test(left) && (!/^an?\s/i.test(right) || verbAt(wordsIn(right)) >= 0)) return { state: cloze(clozeOf(s) ?? s), subject: null };
    const figure = figureOf(right);
    // "Resting heart rate: 60-100 bpm": a range is no single number, and asking for it whole reads best as a blank.
    if (!figure && /^[~<>≈$£€]?\d/.test(right)) return { state: cloze(raise(clozeOf(s) ?? s)), subject: left };
    const plural = isPlural(left);
    if (figure) return { state: wordsIn(left).length === 1 ? numeric(Q(`${left}: how much`), figure) : figureCard(left, "is", figure), subject: left };
    const listed = itemsOf(right);
    const items = listed && partNegated(listed) ? null : listed;
    // "Rome: founded in 753 BC" says something about it, not what it is.
    const says = wordsIn(right);
    const v = verbAt(says, 0);
    // "Seneca: we suffer more in imagination …" is what they said.
    // "Overfitting: if a model memorises …", "Abstinence: never drinking" say what it is: those end as names of things do.
    const thing = COMMON_NOUN.test(low(left));
    const speaks = !thing && (/^(?:we|you|i|he|she|they|if|never|always|don['’]?t)$/i.test(says[0] ?? "") || /^(?:what|how(?:\s+much)?)\s+(?:i|you|we)\s|^it['’]?s\s+not\s/i.test(right));
    const statement = !items && (wordsIn(left).length === 1 || /^(?:dr|mr|mrs|ms|prof)\.?\s/i.test(left)) && !(thing && /^(?:you|if|never|always)$/i.test(says[0] ?? "")) && (speaks || /^\p{Ll}+(?:ed|es)$/u.test(says[0] ?? "") && v === 0 || v === 0 && !/ing$/.test(says[0]) || (v > 0 && !says.slice(0, v).some((x) => /^(?:how|when|what|where|why|who|a|an|the|to|that|which)$/i.test(x))));
    if (statement) return { state: cloze(raise(clozeOf(s) ?? s)), subject: left };
    // "EBITDA: earnings before interest, taxes and …" is one phrase; "Macros: protein, fat, carbs" is a list.
    const phrase = items && !inSequence(left) && !isPlural(left.split(/\s(?:of|for|in|to|that|which)\s/)[0]) && !/^(?:the|my|our|its|\d+|two|three|four|five|six|seven|eight|nine|ten)\s/i.test(left) && (wordsIn(items[0]).length >= 3 || /\sor\s/i.test(right));
    if (items && !phrase) return { state: inSequence(left) ? order(`Put in order: ${inside(left, true)}`, items) : list(namePrompt(left), items), subject: left };
    // "What is bull market?" wants an article nobody can guess; "Define" doesn't.
    const ask = wordsIn(left).length === 1 || DETERMINERS.has(lower(left.split(" ")[0])) || plural ? Q(`What ${plural ? "are" : "is"} ${inside(left, plural)}`) : `Define: ${left}`;
    // "wifi password: hunter", "type in ts: string": one word is kept as it was typed.
    return { state: short(ask, wordsIn(right).length === 1 ? unstop(right) : raise(unstop(right))), subject: left };
  }

  const called = /^(.+?)\s+(is|are)\s+(?:called|known as|termed|named)\s+(.+)$/i.exec(s);
  if (called && wordsIn(called[3]).length <= 5 && !/,/.test(called[3]) && !PRONOUNS.has(lower(called[1].split(" ")[0]))) {
    return { state: short(Q(`What ${called[2].toLowerCase()} ${inside(called[1], called[2].toLowerCase() === "are")} called`), raise(unstop(called[3]).replace(/^(?:a|an|the)\s+/i, ""))), subject: unstop(called[3]) };
  }
  const says = /^(.+?)\s+(means?|refers? to|stands? for)\s+(.+)$/i.exec(s);
  // "regression to the mean is common": a noun here.
  const noun = says?.[2].toLowerCase() === "mean" && (HELPERS.has(lower(says[3].split(" ")[0])) || /\b(?:the|an?)$/i.test(says[1]) || !wordsIn(says[1]).some((w) => isPlural(w) || /^(?:people|children|men|women|and)$/i.test(w)));
  if (says && !noun && isSubject(says[1], 6)) {
    const verb = says[2].toLowerCase();
    const one = /^(?:means|refers|stands)/.test(verb);
    return { state: short(Q(`What ${one ? "does" : "do"} ${inside(says[1], !one)} ${verb.replace(/^(mean|refer|stand)s/, "$1")}`), raise(unstop(says[3]))), subject: says[1] };
  }

  const is = /^(.+?)\s+(is|are|was|were)\s+(.+)$/i.exec(s);
  if (!is || !isSubject(is[1])) return null;
  const [, subject, verb, rest] = is;
  const said = unstop(rest);
  const words = wordsIn(said);
  const first = lower(words[0] ?? "");
  const be = verb.toLowerCase();
  const plural = be === "are" || be === "were";
  const figure = figureOf(said);
  // "Vodka is 40% alcohol": of what, the sentence says best itself.
  if (figure && /^(?:%|percent)\s+(?!per\b|an?\b)\S/i.test(figure.unit)) return null;
  if (figure) return { state: figureCard(subject, be, figure), subject };
  if (isExpression(said) && /[²³^*/√×·+]/.test(said) && !/\p{L}{4,}/u.test(said) && /\p{L}/u.test(said)) return { state: formula(Q(`What ${be} ${inside(subject, plural)}`), said), subject };
  // Past this point the words have to name the subject, not describe or place it.
  if (/^(?:not|very|so|too|more|less|as|also|always|never|often|usually|only|just|now|still)$/.test(first)) return null;
  const role = wordsIn(subject).map(lower).some((w) => PEOPLE.has(w));
  const person = /^\p{Lu}\S*(?:\s\p{Lu}\S*){1,3}$/u.test(subject) && /^(?:a|an|the)$/.test(first) && words.slice(1, 9).some((w) => PEOPLE.has(lower(w).replace(/[^\p{L}]/gu, "")));
  const who = person || (role && /^\p{Lu}/u.test(said) && words.length <= 5) ? "Who" : "What";
  const ask = Q(`${who} ${be} ${inside(subject, plural)}`);
  const names = /^(?:a|an|the|any|when|how|where|anything|something|one)$/.test(first) && words.length >= 2;
  // "The capital of France is Paris".
  const proper = /^\p{Lu}/u.test(said) && words.length <= 5 && wordsIn(subject).length >= 2;
  // "Stocks are shares of ownership", "Inflation is rising prices over time" stays a cloze.
  const kind = words.length >= 3 && /^\p{Ll}/u.test(words[0]) && !isParticiple(first) && !/ing$/.test(first) && /^(?:of|that|which|who|used|where)$/.test(lower(words[1] ?? "").replace(/,$/, "")) ;
  const kindTwo = words.length >= 4 && !isParticiple(first) && !/ing$/.test(first) && /^(?:of|that|which|who|where)$/.test(lower(words[2] ?? ""));
  return names || proper || kind || kindTwo ? { state: short(ask, raise(said)), subject } : null;
}

/** "Bonds fall when rates rise because …" and "Because …, …". */
function becauseCard(s: string): AddContentState | null {
  const m = /^(.+?),?\s+because\s+(\S.*)$/i.exec(s);
  const turned = m ? null : /^because\s+([^,]+),\s+(.+)$/i.exec(s);
  const effect = m ? m[1] : turned?.[2];
  const cause = m ? m[2] : turned?.[1];
  if (!effect || !cause || wordsIn(effect).length < 2 || PRONOUNS.has(lower(effect.split(" ")[0]))) return null;
  // "not because of its speed", "Sunk cost fallacy - carrying on because …": the reason is not the point.
  if (/\snot$|\s[–—-]\s|:\s/i.test(effect)) return null;
  // "The sky is blue" → "Why is the sky blue?"; without a helper verb it stays as it was said.
  const be = /^(.+?)\s+(is|are|was|were|can|could|will|would|should|must|cannot|can't)\s+(.+)$/i.exec(effect);
  const plural = Boolean(be) && /^(?:are|were)$/i.test(be![2]);
  const words = wordsIn(effect);
  const v = verbAt(words);
  const does = v > 0 && v <= 6 ? ASKED.get(lower(words[v])) : undefined;
  // "Add garlic last because …" is an order: it has no "why do".
  const order = /^(?:never|always|don'?t|do|only)$/.test(lower(words[0])) || ASKED.get(lower(words[0]))?.helper === "do";
  const asked = does && !order && !(be && isSubject(be[1])) && isSubject(words.slice(0, v).join(" "), 6) ? Q(`Why ${does.helper} ${inside(words.slice(0, v).join(" "), does.helper === "do")} ${[does.base, ...words.slice(v + 1)].join(" ")}`) : null;
  const question = asked ? asked : be && isSubject(be[1]) ? Q(`Why ${be[2].toLowerCase()} ${inside(be[1], plural)} ${be[3]}`) : Q(`Why: ${inside(effect, true)}`);
  return short(question, raise(unstop(cause).replace(/^of\s+/i, "")));
}

/** What a list with a heading asks. */
function namePrompt(lead: string): string {
  const t = lead.trim().replace(/[\s:.]+$/, "");
  if (t.endsWith("?")) return t;
  const verb = /^(.+?)\s+(are|were|include|includes|consist of|consists of|contain|contains|need|needs|require|requires|have|has)$/i.exec(t);
  if (verb) return askWhat(verb[1], verb[2]);
  const s = inside(t, true);
  if (/^(?:the|my|our|its)\s/i.test(s) || /^(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s/i.test(s)) return `Name ${/^\S+\s/.exec(s)![0] === "the " || /^(?:my|our|its)\s/i.test(s) ? s : `the ${s}`}`;
  const head = s.split(/\s+(?:of|for|in|to|that|which)\s+/)[0];
  return isPlural(head) ? Q(`What are the ${s}`) : `Name each part: ${s}`;
}

/** A question of its own, waiting for the user's answer. */
const openQuestion = (q: string) => short(raise(q.trim()), "");

const words4 = (s: string) => wordsIn(s).slice(0, 4).join(" ");
/** What the sentence is about: the words before its verb. */
function subjectOf(s: string): string | null {
  const w = wordsIn(s);
  const v = likelyVerbAt(w);
  if (v < 1 || v > 5 || w.slice(0, v).some((x) => JOINERS.has(lower(x)) && lower(x) !== "and") || LIGHT.has(lower(w[0])) || PRONOUNS.has(lower(w[0]).replace(/'.*$/, "")) || JOINERS.has(lower(w[0])) || PREPOSITIONS.has(lower(w[0]))) return null;
  const subject = w.slice(0, v).join(" ");
  return /[,;:]/.test(subject) ? null : subject;
}

function readSentence(raw: string, lead: string | null, known: ReadonlySet<string>): Read | null {
  let s = oneLine(raw).replace(LABELS, "").replace(OPENERS, "");
  if (!s) return null;
  if (OWN_BLANK.test(s) || /\*\*[^*]+\*\*/.test(s)) {
    const own = clozeOf(s);
    return own ? { state: cloze(raise(own)), subject: null } : null;
  }
  s = s.replace(/\{\{|\}\}/g, "");
  if (/\?["'”’)]*$/.test(s)) return { state: openQuestion(s), subject: null };
  const plain = unstop(s).replace(/[!]+$/, "");
  // "Mercury, Venus, Earth, Mars": of what, only the user can say.
  const only = !hasVerb(plain) && !/[:=]/.test(plain) ? itemsOf(plain) : null;
  if (only && only.every((x) => wordsIn(x).length <= 3)) return { state: list(lead ? namePrompt(lead) : "", only), subject: lead };
  const sequence = orderCard(plain, lead);
  if (sequence) return { state: sequence, subject: lead };
  const equation = formulaCard(plain);
  if (equation) return { state: equation, subject: null, aside: GLOSS.exec(plain)?.[1] };
  const inWords = equationInWords(plain);
  if (inWords) return { state: cloze(raise(inWords)), subject: unstop(plain.split(/=|\s(?:is|are|equals?)\s/i)[0]) };
  const why = becauseCard(plain);
  if (why) return { state: why, subject: subjectOf(plain) };
  const names = listCard(plain);
  if (names) return { state: names, subject: subjectOf(plain) };
  const definition = definitionCard(plain);
  if (definition) return definition;
  // Only a subject: the question can be asked, and only the user can answer it.
  if (plain.length < 3 && plain !== plain.toUpperCase()) return null;
  // Three words and a full stop, or "Bilbies dig spirals" (many of something, then a word, then more), is a sentence whose verb isn't on the list.
  const w = wordsIn(plain);
  const says = w.length >= 3 && ((/[.!]$/.test(s) && !DETERMINERS.has(lower(w[0]))) || (/[^s'’]s$/i.test(w[0]) && /^\p{Ll}/u.test(w[1]) && !/s$/.test(w[1]) && !PREPOSITIONS.has(lower(w[1])) && !JOINERS.has(lower(w[1]))));
  if (!says && w.length <= 4 && !hasVerb(plain) && !/\d/.test(plain) && !PRONOUNS.has(lower(plain.split(" ")[0]))) return { state: short(Q(`What ${isPlural(plain) ? "are" : "is"} ${inside(plain, isPlural(plain))}`), ""), subject: plain };
  const text = clozeOf(raise(s), known);
  return text ? { state: cloze(text), subject: subjectOf(plain) } : null;
}

// ── Reading the whole text ───────────────────────────────────────────────

const BULLET = /^\s*(?:[-*•▪◦·‣]|–|—|\(?\d{1,2}[.)]|step\s+\d{1,2}\s*[:.)-])\s+/i;
const STEP = /^\s*step\s+\d/i;
const QA_Q = /^q(?:uestion)?\s*[:.]\s+/i;
const QA_A = /^a(?:nswer)?\s*[:.]\s+/i;

/** The part that is split now, and the rest: a longer text is cut at its last line or sentence that fits. */
export function headOf(text: string): [string, string] {
  if (text.length <= SPLIT_MAX_CHARS) return [text, ""];
  const head = text.slice(0, SPLIT_MAX_CHARS);
  const stop = Math.max(head.lastIndexOf("\n"), head.search(/[.!?]\s[^.!?]*$/) + 1);
  const at = stop > SPLIT_MAX_CHARS / 2 ? stop : Math.max(head.lastIndexOf(" "), SPLIT_MAX_CHARS / 2);
  return [text.slice(0, at), text.slice(at).trimStart()];
}

/** Text split at a spaced '::', as a note's is (note-card.ts splitNote). */
function pairOf(line: string): [string, string] | null {
  for (let at = line.indexOf("::"); at >= 0; at = line.indexOf("::", at + 2)) {
    const left = line.slice(0, at).trim();
    const right = line.slice(at + 2).trim();
    if (left && right && (/[\s?]/.test(line[at - 1]) || /\s/.test(line[at + 2]))) return [left, right];
  }
  return null;
}

/** Pasted text: citation marks, odd spaces and hard-wrapped lines undone. */
/** What is counted, not done: "1 kg pork / 2 packs noodles / 3 limes" keeps its figures. */
const COUNTED = /^(?:kg|mg|mcg|ml|cl|dl|cm|mm|km|lb|oz|tbsp|tsp|cup|point|hour|day|week|month|year|min|minute|percent|million|billion|person|people)$/;
/** "1 boil water / 2 add salt / 3 add pasta": the stop after each number, so they read as the steps they are. */
export function numberSteps(lines: readonly string[]): string[] {
  const out = [...lines];
  for (let i = 0; i < out.length; i++) {
    let n = 0;
    while (new RegExp(`^\\s*${n + 1}\\s+\\p{L}{2,}`, "u").test(out[i + n] ?? "")) n++;
    if (n < 3) continue;
    const firsts = out.slice(i, i + n).map((l) => low(/^\s*\d+\s+(\S+)/.exec(l)?.[1] ?? "").replace(/[^\p{L}']/gu, ""));
    const counts = firsts.some((w, k) => (k > 0 && /[^s]s$/.test(w)) || COUNTED.test(w));
    if (counts || !(firsts.some((w) => BARE_VERBS.has(w)) || /\b(?:steps?|how to)\b/i.test(out[i - 1] ?? ""))) {
      i += n - 1;
      continue;
    }
    for (let k = 0; k < n; k++) out[i + k] = out[i + k].replace(/^(\s*\d+)/, "$1.");
    i += n - 1;
  }
  return out;
}

/** How many verbs a line has: "if vix is over 40" one, "when rates rise bonds fall" two, so that one says all of it. */
export const verbsIn = (line: string): number => {
  const w = wordsIn(line).map((x) => low(x).replace(/[^\p{L}']/gu, ""));
  return w.filter((x, i) => (HELPERS.has(x) || (VERBS.has(x) && !NAMES_TOO.has(x))) && !DETERMINERS.has(w[i - 1] ?? "") && !PREPOSITIONS.has(w[i - 1] ?? "")).length;
};

function linesOf(text: string): string[] {
  const raw = numberSteps(text
    .slice(0, SPLIT_MAX_CHARS)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u202f\t]/g, " ")
    // A citation mark follows a stop, a quote or a space; "a[0]" is code.
    .replace(/([.,;:!?"”’»])(?:\[\d{1,3}\])+/g, "$1")
    .replace(/([^\s=(,[]\s)\[\d{1,3}\](?=[\s.,;]|$)/g, "$1")
    // "What is osmosis?Water moves": the space was forgotten, except inside a link.
    .replace(/\S*\?\p{Lu}\S*/gu, (w) => (/:\/\/|^www\./i.test(w) ? w : w.replace(/\?(?=\p{Lu}\p{Ll}|\p{Lu}$)/gu, "? ")))
    .split("\n")
    .map((l) => l.trimEnd()));
  // "Q. Who painted it?" over "A. Rembrandt" reads as "Q:" and "A:"; "a. whale" over "b. shark" is a choice.
  raw.forEach((l, i) => {
    if (/^\s*q(?:uestion)?\.\s+\S/i.test(l) || (/^\s*a(?:nswer)?\.\s+\S/i.test(l) && QA_Q.test((raw[i - 1] ?? "").trim()) && !/^\s*b[.)]\s/i.test(raw[i + 1] ?? ""))) raw[i] = l.replace(".", ":");
  });
  const out: string[] = [];
  for (const line of raw) {
    const last = out[out.length - 1];
    // A line that starts small carries on the one before it, when that one ran to the edge.
    if (last && last.length >= 50 && !/[.!?:;]$/.test(last) && /^\s*\p{Ll}/u.test(line) && !BULLET.test(line) && !BULLET.test(last)) out[out.length - 1] = `${last} ${line.trim()}`;
    else out.push(line);
  }
  return out.map((l) => (isAsking(l) ? `${l}?` : l));
}

/** "why is the sky blue", "who discovered penicillin": a question typed without its mark. */
export function isAsking(line: string): boolean {
  const l = line.replace(BULLET, "").trim();
  if (/[.?!:=,;]/.test(l)) return false;
  const who = /^who\s+(\S+)\s+\S/i.exec(l);
  // "Who dares wins" is a saying.
  if (who && VERBS.has(low(who[1])) && wordsIn(l).slice(2).every((w) => !HELPERS.has(low(w))) && !wordsIn(l).slice(3, -1).some((w) => ASKED.get(low(w))?.helper === "does")) return true;
  const w = wordsIn(l).map(low);
  const helps = (from: number) => w.slice(from).some((x) => HELPERS.has(x));
  const does = (x: string | undefined) => ASKED.get(x ?? "")?.helper === "does";
  /** A second verb, before the last word: the line says something. "which gas do plants absorb" has none. */
  const second = (from: number) => w.slice(from, -1).some((x, i) => /^(?:depend(?:s|ed)?|var(?:y|ies|ied)|fail(?:s|ed)?|matters?)$/.test(x) || (does(x) && !/^(?:do|does|did)$/.test(w[from + i - 1])));
  /** "which in turn slows growth" goes on from the line above. */
  const carriesOn = (x: string) => PREPOSITIONS.has(x) || LIGHT.has(x) || JOINERS.has(x) || (/ly$/.test(x) && !/^(?:family|supply|assembly|fly|ally|bully|jelly|belly)$/.test(x));
  // "what causes tides", "which planet has the most moons", "how often should I …"; "what causes stress is debt" says something.
  if (w[0] === "what" && w.length > 2 && does(w[1]) && !helps(2) && !w.slice(2).some(does) && !second(2)) return true;
  if (w[0] === "which" && w.length > 3 && !carriesOn(w[1]) && !second(3) && !VERBS.has(w[1]) && !HELPERS.has(w[1]) && (VERBS.has(w[2]) || HELPERS.has(w[2])) && !helps(3)) return true;
  if (!second(4) && /^how\s+(?:(?:much|many)\s+(?!(?:you|we|i|they|he|she|it)\s)\p{L}+|often|much|many|long|far|fast|soon)\s+(?:is|are|was|were|do|does|did|can|should|will|would)\s+\S/iu.test(l)) return true;
  if (!/^(?:(?:why|how|what|who|where|when)\s+(?:is|are|was|were|do|does|did|can|could|should|would|will|has|have)|how\s+(?!(?:you|we|i|they|he|she|it)\s)\p{L}+\s+(?:is|are|was|were|do|does|did|can)|how\s+many\s+\p{L}+\s+(?:is|are|do|does|did))\s+\S/iu.test(l)) return false;
  // "What is important is consistency" says something.
  return !/^what\s+(?:is|are|was|were)\s.*\s(?:is|are|was|were)\s/i.test(l);
}

function hashOf(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const FIRST = /^(?:first(?:ly)?|step one|start by|begin by)\b,?\s+/i;
const FOLLOWS = /^(?:second(?:ly)?|third(?:ly)?|fourth(?:ly)?|then|next|after that|afterwards|finally|lastly)\b,?\s+/i;

/** Short, with nothing said in it: it names something. */
const isName = (line: string) => {
  const w = wordsIn(line);
  const numbered = w.every((x, i) => !/\d/.test(x) || (i > 0 && (NAMED_BY_NUMBER.has(low(w[i - 1])) || HEADED_BY_NUMBER.has(low(w[i - 1])))));
  return w.length > 0 && w.length <= 6 && numbered && isShortLine(line) && !isBareList(line);
};
/** "squat, bench, deadlift": a list, whatever comes under it. */
const isBareList = (line: string) => itemsOf(line)?.every((x) => wordsIn(x).length <= 3) ?? false;
/** "Interest rates", "Exam results": the last word is a noun here, whatever else it can be. */
const NOUN_LAST = /^(?:\p{L}+\s+){1,2}(?:notes|rates|results|tests?|controls|costs|press|attacks?|trade|plans?|splits|signs):?$/iu;
const isShortLine = (line: string) => wordsIn(line).length <= 6 && !/[.!?;,]$/.test(line) && (!hasVerb(line) || NOUN_LAST.test(line)) && !/=|::|→|->/.test(line) && !isLink(line) && !/:\s+\S/.test(line) && !/\s[–—-]\s/.test(line);
/**
 * A line over bullets that says something itself: "v = d/t", "Rome fell in 476 AD", "The heart has four chambers".
 * As a heading it would be on no card.
 */
const saysIt = (line: string): boolean => {
  if (/=/.test(line)) return true;
  if (/^#/.test(line) || /^(?:how|why|what|when|where|who)\b[^?]*$/i.test(line) || /^(?:reasons?|things|ways|facts|\p{L}+\s+\d+\s*[:–—-])/iu.test(line)) return false;
  const bare = line.replace(/[\s:]+$/, "");
  const says = hasVerb(bare) && !NOUN_LAST.test(bare);
  // "You need:", "Do the following:" only lead in.
  if (bare !== line) return says && !VERBS.has(low(wordsIn(bare).slice(-1)[0])) && !HELPERS.has(low(wordsIn(bare).slice(-1)[0])) && !/\b(?:following|this|these|that|below|steps|for|to|of|by|in|on|with|if|when|include|includes)$/i.test(bare) && !inSequence(bare);
  if (inSequence(line)) return false;
  return says || /\?\s+\S|:\s+\S|\s[–—-]\s|→|->/.test(line) || isBareList(line) || (wordsIn(line).length <= 6 && /\d/.test(line) && !isName(line));
};
/** A name over lines that say something. In a stack of short lines ("perro dog", "gato cat") each is a fact of its own. */
const isHeading = (line: string, above: string, next: string | undefined) =>
  Boolean(next) && isName(line) && (BULLET.test(next!) || next!.startsWith("#") || !(isShortLine(next!) || isLink(next!))) && !(above && !BULLET.test(above) && !above.startsWith("#") && isShortLine(above));

/** All of a heading that matters is in the topic's name. */
const inTopic = (heading: string, topic: string | null): boolean => {
  const named = new Set(wordsIn(topic ?? "").map(low));
  return wordsIn(heading)
    .map((w) => low(w).replace(/[^\p{L}\p{N}]/gu, ""))
    .every((w) => !w || named.has(w) || /^(?:how|what|why|when|where|who|which|steps?|stages?)$/.test(w) || DETERMINERS.has(w) || PREPOSITIONS.has(w) || JOINERS.has(w) || HELPERS.has(w) || NUMBER_WORDS.has(w));
};

const PROMPT = { SHORT: "shortQuestion", CLOZE: "clozeText", NUMERIC: "numericPrompt", LIST: "listPrompt", ORDER: "orderPrompt", FORMULA: "formulaQuestion" } as const;
const roots = (t: string) => wordsIn(t.replace(/[{}]/g, " ")).filter((w) => !DETERMINERS.has(low(w))).map((w) => low(w).replace(/[^\p{L}\p{N}]/gu, "").replace(/(?<=.{3})(?:es|e|s)+$/, "")).filter(Boolean);
/** What a card's answers are. */
const answersOf = (s: AddContentState): string[] =>
  s.type === "CLOZE" ? [...s.clozeText.matchAll(/\{\{(.+?)\}\}/g)].map((m) => m[1]) : s.type === "SHORT" ? [s.shortAnswer] : s.type === "LIST" ? s.listItems : s.type === "ORDER" ? s.orderItems : s.type === "FORMULA" ? [s.formulaAnswer] : s.type === "NUMERIC" ? [s.numericValue].filter((v) => /\d{3}/.test(v)) : [];

/** The heading shown in front of a card, or "": not when its words are on the card already, or would give an answer away. */
export function headOn(r: { state: AddContentState; head?: string; bare?: boolean }): string {
  const s = r.state;
  if (!r.head || r.bare || !(s.type in PROMPT)) return "";
  const prompt = s[PROMPT[s.type as keyof typeof PROMPT]];
  if (!prompt.trim()) return "";
  const words = roots(r.head);
  const answers = answersOf(s);
  const on = new Set(roots([prompt, ...answers].join(" ")));
  if (words.every((w) => on.has(w))) return "";
  const inHead = new Set(words);
  if (answers.map(roots).some((a) => a.length > 0 && a.every((w) => inHead.has(w)))) return "";
  return r.head.replace(/\{\{|\}\}/g, "");
}

/** The card as it is saved: its heading in front. */
export function savedState(r: { state: AddContentState; head?: string; bare?: boolean }): AddContentState {
  const head = headOn(r);
  if (!head) return r.state;
  const key = PROMPT[r.state.type as keyof typeof PROMPT];
  return { ...r.state, [key]: `${head}: ${r.state[key]}` };
}

export interface SplitOptions {
  /** Questions answered or removed in the preview: the words after them are no longer their answer. */
  closed?: readonly string[];
}

export function splitIdea(text: string, { closed = [] }: SplitOptions = {}): SplitResult {
  const cards: SplitCard[] = [];
  const left: string[] = [];
  const seen = new Map<string, number>();
  const asked = new Set<string>();
  /** The heading each card stands under. */
  const over = new Map<string, string>();
  let topic: string | null = null;
  let heading: string | null = null;
  /** The heading put in front of the cards under it. One without a "#" ends with its paragraph: what comes after may be about something else. */
  let stands: { text: string; marked: boolean; cards: number } | null = null;
  const ends = () => {
    if (stands && !stands.marked && cards.length > stands.cards) stands = null;
  };
  /** The last thing named, for the sentence that calls it "It". */
  let subject: string | null = null;
  /** "It" can only be that subject: a heading, or "X is …". After "Napoleon invaded Russia" or "X was made by Y" it may be either. "He" is only a heading's. */
  let clear = false;
  /** What a sentence with an unclear "It" is shown after. */
  let before = "";
  let last = "";
  /** All that stood before the last one. */
  let prior = "";
  /** The heading over the lines being read: with no card under it, it is left over, never lost. */
  let open: { text: string; cards: number; left: number } | null = null;
  const under = (text: string | null) => {
    if (open && cards.length === open.cards) left.splice(open.left, 0, open.text);
    open = text ? { text, cards: cards.length, left: left.length } : null;
  };
  const answeredAlready = (q: string) => {
    const one = oneLine(q).toLowerCase();
    return closed.some((c) => c.toLowerCase() === one || compareTwoStrings(c.toLowerCase(), one) >= 0.75);
  };

  const push = (source: string, state: AddContentState | null, about: string | null | false) => {
    const src = oneLine(source);
    clear = false;
    // A "sentence" this long is a paste with no stops in it: a card nobody could review.
    if (!state || (state.type === "CLOZE" && state.clozeText.length > SENTENCE_MAX)) {
      if (src) left.push(src);
      return;
    }
    // The same card twice is one card.
    const same = `${stands?.text ?? ""}\n${JSON.stringify(contentOfAddState(state) ?? state)}`.toLowerCase();
    if (asked.has(same)) return;
    asked.add(same);
    // The same line under two headings is two cards, and each keeps its key when the other goes.
    const h = hashOf(`${stands ? `${stands.text}\n` : ""}${src}`.toLowerCase());
    const n = seen.get(h) ?? 0;
    seen.set(h, n + 1);
    const key = n === 0 ? h : `${h}-${n}`;
    cards.push({ key, source: src, state });
    if (stands) over.set(key, stands.text);
    if (about) {
      subject = about;
      topic ??= about;
    }
  };

  /** "It lowers blood sugar" says nothing alone: named again, or with the sentence before it. */
  const inContext = (sentence: string): { text: string; after?: string; named?: boolean } => {
    const m = STANDS_IN.exec(sentence);
    const withLast = () => {
      const far = POINTS_FAR.test(sentence) && !/\b(?:and|or|both|two)\b/i.test(before);
      const after = (far ? [prior && `${prior} ${last}`] : [before, last]).find((x) => x && x.length + sentence.length <= 240);
      return after ? { text: sentence, after } : { text: sentence };
    };
    if (!m) return wordsIn(sentence).length <= 8 && POINTS_BACK.test(sentence) ? withLast() : { text: sentence };
    const word = m[1].toLowerCase();
    const rest = sentence.slice(m[1].length);
    const next = lower(rest.trim().split(" ")[0] ?? "");
    const verbNext = HELPERS.has(next) || VERBS.has(next);
    if (/^th(?:is|ese|at|ose)$/.test(word) && !verbNext) return { text: sentence };
    if (/^(?:that|those|his|her)$/.test(word)) return withLast();
    const name = subject && wordsIn(subject).length <= 5 ? subject : null;
    const many = name ? isPlural(name) : false;
    if (name && clear && (!last || (word !== "he" && word !== "she")) && word !== "this" && word !== "these" && (word === "they" || word === "their" ? many || /\sand\s/.test(name) : !many)) {
      const owner = word === "its" || word === "their" ? (/s$/i.test(name) ? `${name}'` : `${name}'s`) : name;
      return { text: `${raise(owner)}${rest}`, named: true };
    }
    return withLast();
  };

  const read = (sentence: string, lead: string | null) => {
    if (isLink(sentence)) return push(sentence, null, null);
    const known = new Set([...(heading ? wordsIn(heading) : []), ...(subject ? wordsIn(subject) : [])].map((w) => lower(w)));
    const whole = inContext(sentence.replace(LABELS, "").replace(OPENERS, ""));
    // With the sentence before it on show, only its own words are asked for.
    const hidden = whole.after ? clozeOf(whole.text, known) : null;
    // "His works include …" is a list still, asked with the sentence before it.
    const own = whole.after && /^(?:his|her)\s/i.test(whole.text) ? readSentence(whole.text, lead, known) : null;
    const got: Read | null =
      own && (own.state.type === "LIST" || own.state.type === "SHORT") && !/^define:/i.test(own.state[PROMPT[own.state.type]])
        ? { state: { ...own.state, [PROMPT[own.state.type]]: `${stopped(whole.after!)} ${own.state[PROMPT[own.state.type]]}` }, subject: null }
        : hidden
          ? { state: cloze(`${stopped(whole.after!)} ${raise(hidden)}`), subject: null }
          : readSentence(whole.text, lead, known);
    const wasClear = clear;
    push(sentence, got?.state ?? null, got?.subject ?? null);
    if (got?.aside) left.push(got.aside);
    const w = wordsIn(whole.text);
    if (whole.named) clear = wasClear;
    else clear = !STANDS_IN.test(whole.text) && Boolean(got?.subject) && COPULAS.has(lower(w[verbAt(w)] ?? "")) && !/\sby\s/i.test(whole.text);
    prior = [prior, last && stopped(last)].filter(Boolean).join(" ");
    last = raise(oneLine(whole.named ? whole.text : sentence));
    before = whole.after ? `${stopped(whole.after)} ${last}` : last;
  };

  /** One line of prose, sentence by sentence. */
  const prose = (line: string, lead: string | null) => {
    const pair = pairOf(line);
    if (pair) return push(line, answered(raise(pair[0].replace(QA_Q, "")), pair[1]), null);
    // The last one on the line can be a question without its mark, too.
    const all = sentencesOf(line).map((s) => (isAsking(s) ? `${s}?` : s));
    for (let i = 0; i < all.length; i++) {
      const s = all[i];
      // A question and what follows it on the line.
      if (/\?["'”’)]*$/.test(s) && !answeredAlready(s) && i + 1 < all.length && !/\?["'”’)]*$/.test(all[i + 1])) {
        const rest = all.slice(i + 1);
        const stop = rest.findIndex((x) => /\?["'”’)]*$/.test(x));
        const answer = (stop < 0 ? rest : rest.slice(0, stop)).join(" ");
        push(`${s} ${answer}`, answered(raise(s.replace(QA_Q, "")), unstop(answer.replace(QA_A, ""))), null);
        i += stop < 0 ? rest.length : stop;
        continue;
      }
      // "First … Then … Finally …" over several sentences is one sequence.
      if (FIRST.test(s) && FOLLOWS.test(all[i + 1] ?? "")) {
        let to = i + 1;
        while (to + 1 < all.length && FOLLOWS.test(all[to + 1])) to++;
        const joined = all.slice(i, to + 1).map(unstop).join(". ");
        const state = orderCard(joined, lead ?? heading);
        if (state) {
          push(all.slice(i, to + 1).join(" "), state, lead ?? heading);
          i = to;
          continue;
        }
      }
      read(/\?["'”’)]*$/.test(s) ? s.replace(QA_Q, "") : s, lead);
    }
  };

  const lines = linesOf(text);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      // Bullets with a gap between them are still one section.
      if (!BULLET.test(lines.slice(i + 1).find((l) => l.trim()) ?? "")) ends();
      before = last = prior = "";
      continue;
    }
    // A run of bullets, with what stands over it.
    const nextAt = lines[i + 1]?.trim() ? i + 1 : i + 2;
    const leads = !BULLET.test(lines[i]) && BULLET.test(lines[nextAt] ?? "") && (nextAt === i + 1 || /:$/.test(line)) && wordsIn(line).length <= 14 && !/[.!]$/.test(line) && !isLink(line) && !pairOf(line);
    if (BULLET.test(lines[i]) || leads) {
      let lead = leads ? line.replace(/[\s:]+$/, "").replace(/^#+\s*/, "") : null;
      let at = leads ? nextAt : i;
      /** The outer bullets, each with those set in under it. */
      const outer: { text: string; under: string[] }[] = [];
      const deep = (l: string) => l.length - l.trimStart().length;
      const edge = deep(lines[at]);
      let steps = false;
      while (at < lines.length && BULLET.test(lines[at])) {
        const row = lines[at].replace(BULLET, "").trim();
        if (deep(lines[at]) > edge) outer[outer.length - 1].under.push(row);
        else {
          steps ||= STEP.test(lines[at]);
          outer.push({ text: row, under: [] });
        }
        at++;
      }
      i = at - 1;
      const rows = outer.map((o) => o.text);
      const isSaid = (r: string) => Boolean(pairOf(r)) || /[:–—]\s+\S|\s-\s/.test(r) || /[.?!]\s*$/.test(r) || wordsIn(r).length > 9 || (wordsIn(r).length > 3 && verbAt(wordsIn(r)) > 0);
      const says = rows.filter(isSaid).length;
      /** What is set in under one: a list of its own, or what is said about it. */
      const inner = (o: { text: string; under: string[] }) => {
        const name = unstop(o.text);
        if (o.under.length >= 2 && !o.under.some(isSaid) && !isSaid(o.text)) push([o.text, ...o.under].join("\n"), list(namePrompt(name), o.under.map(unstop)), name);
        else if (o.under.length === 1 && !isSaid(o.text) && !isSaid(o.under[0])) prose(`${name}: ${o.under[0]}`, null);
        else for (const r of o.under) prose(r, name);
      };
      // Answered on its card already: the bullets are more, not the answer.
      if (lead?.endsWith("?") && answeredAlready(lead)) {
        push(lead, openQuestion(lead), null);
        lead = null;
      }
      const inOrder = steps || (lead !== null && inSequence(lead)) || (FIRST.test(rows[0]) && rows.length > 2);
      if (rows.length >= 2 && (inOrder || (says < rows.length / 2 && (lead !== null || rows.length >= 3)))) {
        // A step keeps its details beside it; a list is typed from memory, so what is under an item is asked by itself.
        const items = outer.map((o) => (inOrder ? [unstop(o.text.replace(FIRST, "").replace(FOLLOWS, "")), o.under.length > 0 ? `(${o.under.map(unstop).join(", ")})` : ""].filter(Boolean).join(" ") : unstop(o.text))).filter(Boolean);
        const named = lead ?? heading;
        const prompt = inOrder ? (named ? (named.endsWith("?") ? named : `Put in order: ${inside(named, true)}`) : "Put these steps in order") : named ? namePrompt(named) : "";
        push([lead, ...outer.flatMap((o) => (inOrder ? [o.text, ...o.under] : [o.text]))].filter(Boolean).join("\n"), inOrder ? order(prompt, items) : list(prompt, items), named && !named.endsWith("?") && named.replace(/\s+(?:are|include|includes|consist of|consists of)$/i, ""));
        if (!inOrder) for (const o of outer) if (o.under.length > 0) inner(o);
        continue;
      }
      // "Why do cells divide?" over its reasons: they are the answer.
      if (lead?.endsWith("?")) {
        const all = outer.flatMap((o) => [o.text, ...o.under]);
        push([lead, ...all].join("\n"), short(raise(lead), all.join("\n")), null);
        continue;
      }
      if (lead && saysIt(line)) {
        ends();
        prose(line.replace(/^#+\s*/, "").replace(/(?:,?\s+where)?\s*:$/i, ""), null);
        lead = null;
      }
      if (lead) {
        heading = lead;
        stands = { text: lead, marked: line.startsWith("#"), cards: cards.length };
        topic ??= lead;
        under(line);
      }
      for (const o of outer) {
        // Its name is asked with the list under it.
        if (o.under.length < 2 || isSaid(o.text) || o.under.some(isSaid)) prose(o.text, lead);
        if (o.under.length > 0) inner(o);
      }
      continue;
    }
    const head = line.replace(/^#+\s*/, "").replace(/\*\*/g, "");
    if (/^#+\s/.test(line) || isHeading(head, lines[i - 1]?.trim() ?? "", lines.slice(i + 1).find((l) => l.trim())?.trim())) {
      under(line);
      clear = true;
      before = last = prior = "";
      heading = head.replace(/[\s:]+$/, "");
      stands = { text: heading, marked: line.startsWith("#"), cards: cards.length };
      topic ??= heading;
      subject = heading;
      continue;
    }
    // A question on its own line, answered on the next.
    const below = lines[i + 1]?.trim() ?? "";
    const choices = /^a[.)]\s/i.test(below) && /^b[.)]\s/i.test(lines[i + 2]?.trim() ?? "");
    if (!choices && (/\?["'”’)]*$/.test(line) || QA_Q.test(line)) && sentencesOf(line).length === 1 && below && !/\?["'”’)]*$/.test(below) && !BULLET.test(lines[i + 1]) && !QA_Q.test(below) && !pairOf(line) && !answeredAlready(line)) {
      push(`${line}\n${below}`, answered(raise(line.replace(QA_Q, "")), unstop(below.replace(QA_A, ""))), null);
      i++;
      continue;
    }
    // "Omega 3" between two sections could be a heading that isn't seen as one.
    if (wordsIn(line).length <= 4 && !/[.!?:;,]$/.test(line) && /[.!]$/.test(below) && /[.!]$/.test(lines[i - 1]?.trim() ?? "")) ends();
    // "iPhone 15" the same, whatever is above it.
    if (/^(?:[\p{L}-]+\s+){1,3}\d{1,3}$/u.test(line) && !hasVerb(line) && below && !isShortLine(below)) ends();
    prose(line, null);
  }
  under(null);
  const name = topicName(topic);
  // "Capital: Paris" under France and "Capital: Tokyo" under Japan: each says which it is about. One heading alone is
  // the topic's name, when all of it is in there.
  const several = new Set(over.values()).size > 1;
  for (const c of cards) {
    const h = over.get(c.key);
    if (h && (several || !inTopic(h, name))) c.head = h;
  }
  return { cards, left, topic: name };
}

/** A topic's name from what the text is about: no article or count in front, four words at most. */
function topicName(about: string | null): string | null {
  if (!about) return null;
  const t = oneLine(about)
    .replace(/[\s:.?]+$/, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/^(?:(?:the|a|an|my|our|its|all|\d+|two|three|four|five|six|seven|eight|nine|ten)\s+)+/i, "")
    .replace(/^(?:steps?|stages?|how)\s+(?:to|of|in)\s+/i, "")
    // "Walking for 25 minutes" is about walking: an amount is a fact of one card, and often its answer.
    .replace(/(\p{L}{3,})\s+(?:for|of|in|at|by|over|under|after|about|with|within|every)\s+(?:about\s+)?\d.*$/iu, "$1");
  let name = words4(t);
  while (/\s\S+$/.test(name) && (PREPOSITIONS.has(low(name.split(" ").pop()!)) || DETERMINERS.has(low(name.split(" ").pop()!)) || JOINERS.has(low(name.split(" ").pop()!)))) name = name.replace(/\s\S+$/, "");
  return name.length >= 3 && name.length <= 60 ? raise(name) : null;
}

// ── Another format for the same sentence ─────────────────────────────────

/** The sentence a card in any format says, for the format that needs one. */
function sentenceOf(s: AddContentState, source: string): string {
  return source && !source.includes("\n") && !source.includes("::") && !/\?/.test(source) ? source : "";
}

/**
 * The card in another format. What the user typed is carried over (switchEditFormat); a cloze is cut from the sentence
 * it came from, and a cloze becomes a question by asking for its blank.
 */
export function formatCard(card: Pick<SplitCard, "source">, s: AddContentState, to: SplitFormat): AddContentState {
  if (s.type === to) return s;
  if (to === "CLOZE" && !s.clozeText.trim()) {
    const from = sentenceOf(s, card.source);
    const text = from && clozeOf(raise(from));
    if (text) return { ...s, type: "CLOZE", clozeText: text };
    // No sentence to cut: its question and answer, one after the other.
    const q = s.type === "SHORT" ? s.shortQuestion : s.type === "NUMERIC" ? s.numericPrompt : "";
    const a = s.type === "SHORT" ? s.shortAnswer : s.type === "NUMERIC" ? [s.numericValue, s.numericUnit].filter(Boolean).join(" ") : "";
    if (q.trim() && a.trim() && !/[{}]/.test(q + a)) return { ...s, type: "CLOZE", clozeText: `${q.trim()} {{${a.trim()}}}` };
  }
  if (s.type === "CLOZE" && (to === "SHORT" || to === "NUMERIC")) {
    const words = clozeWords(s.clozeText);
    const first = words.find((w) => w.blank !== null)?.blank ?? null;
    if (first !== null) {
      const answer = oneLine(words.filter((w) => w.blank === first).map((w) => w.lead + w.text + w.tail).join("")).replace(/[.,;:!?]+$/, "");
      let gap = false;
      const question = words
        .map((w) => {
          if (w.blank !== first) return w.lead + w.text + w.tail;
          const out = gap ? "" : `${w.lead}what `;
          gap = true;
          return out;
        })
        .join("");
      const asks = raise(Q(oneLine(question).replace(/\s+([.,;:!?])/g, "$1")));
      const figure = figureOf(answer);
      if (to === "SHORT" && !s.shortQuestion.trim() && !s.shortAnswer.trim()) return { ...s, type: "SHORT", shortQuestion: asks, shortAnswer: escapeShortAnswer(raise(answer)) };
      if (to === "NUMERIC" && !s.numericPrompt.trim()) return figure ? { ...s, ...pick(numeric(asks, figure)) } : { ...s, type: "NUMERIC", numericPrompt: asks };
    }
  }
  return switchEditFormat(s, to);
}
const pick = (s: AddContentState) => ({ type: s.type, numericPrompt: s.numericPrompt, numericValue: s.numericValue, numericTolerance: s.numericTolerance, numericUnit: s.numericUnit });

/** What a card still needs before it can be saved, in a few words; null when it is ready. */
export function missingOf(s: AddContentState): string | null {
  if (contentOfAddState(s)) return null;
  switch (s.type) {
    case "SHORT":
      return !s.shortQuestion.trim() ? "Add the question" : !s.shortAnswer.trim() ? "Add the answer" : "Check the answer's brackets";
    case "CLOZE":
      return "Tap the words to hide";
    case "NUMERIC":
      return !s.numericPrompt.trim() ? "Add the question" : "Add the number";
    case "LIST":
      return !s.listPrompt.trim() ? "Say what this list is" : "Add at least two items";
    case "ORDER":
      return !s.orderPrompt.trim() ? "Say what these steps are" : "Add at least two steps";
    case "FORMULA":
      return !s.formulaQuestion.trim() ? "Add the question" : "Add the formula";
    default:
      return "Not finished";
  }
}

// ── The user's changes ───────────────────────────────────────────────────

/** One card the user changed or removed in the preview. */
export interface SplitEdit {
  /** The row's own id: it stays when the sentence under it is reworded. */
  id: string;
  /** The card it belongs to now (SplitCard.key), or null when its sentence is gone: the row stands by itself. */
  at: string | null;
  source: string;
  /** The card as changed; null when it was removed. */
  state: AddContentState | null;
  /** The sentence when it was first changed: words that came later are not on it (addedTo). */
  from: string;
  /** That sentence as a cloze says it, blanks aside. While the card still says just this, new words join it. */
  base: string;
  /** Its heading, for when its sentence is gone (SplitCard.head). */
  head?: string;
  /** The user left the heading out. */
  bare?: boolean;
}
export interface SplitRow {
  id: string;
  at: string | null;
  source: string;
  state: AddContentState;
  from: string;
  base: string;
  head?: string;
  bare?: boolean;
}

const unblanked = (s: string) => s.replace(/\{\{|\}\}/g, "");
const saysOf = (c: SplitCard) => (c.state.type === "CLOZE" ? unblanked(c.state.clozeText) : raise(oneLine(c.source)));
const same = (a: string, b: string) => low(a).replace(/[^\p{L}\p{N}]/gu, "") === low(b).replace(/[^\p{L}\p{N}]/gu, "");

/** What two runs of words share at the front and at the back. */
function shared(a: readonly string[], b: readonly string[]): [number, number] {
  let front = 0;
  while (front < a.length && front < b.length && same(a[front], b[front])) front++;
  let back = 0;
  while (back < a.length - front && back < b.length - front && same(a[a.length - 1 - back], b[b.length - 1 - back])) back++;
  return [front, back];
}

/** The sentence as it reads now, with the same words hidden. Null when none of them is left. */
function reblank(old: string, now: string): string | null {
  const a = clozeWords(old);
  const b = clozeWords(unblanked(now));
  const [front, back] = shared(a.map((w) => w.text), b.map((w) => w.text));
  const reworded = a.length === b.length;
  b.forEach((w, i) => {
    const from = i < front || reworded ? i : i >= b.length - back ? a.length - (b.length - i) : -1;
    w.blank = from < 0 ? null : (a[from]?.blank ?? null);
  });
  return b.some((w) => w.blank !== null) ? clozeText(b) : null;
}

/** A misspelt word put right: no number, no name. */
const isSpelling = (now: string, old: readonly string[]) => !/\d|^\p{Lu}/u.test(now) && old.some((o) => compareTwoStrings(o.toLowerCase(), now.toLowerCase()) >= 0.5);

/**
 * Words put into a changed card's sentence afterwards, which the card doesn't hold. Where they stand in for others
 * ("1813" put right as "1812") the card still says the old thing, so the whole sentence is given.
 */
function addedTo(e: SplitEdit): string {
  const a = oneLine(e.from).split(" ");
  const b = oneLine(e.source).split(" ");
  const [front, back] = shared(a, b);
  const added = b.slice(front, b.length - back);
  const gone = a.slice(front, a.length - back);
  const swapped = added.length <= gone.length;
  if (swapped && (!e.state || added.every((w) => isSpelling(w, gone)))) return "";
  const held = new Set(e.state ? Object.values(e.state).flat().flatMap((v) => (typeof v === "string" ? unblanked(v).split(/\s+/) : [])).map((w) => low(w).replace(/[^\p{L}\p{N}]/gu, "")) : []);
  return added.some((w) => /[\p{L}\p{N}]/u.test(w) && !held.has(low(w).replace(/[^\p{L}\p{N}]/gu, ""))) ? (swapped ? oneLine(e.source) : added.join(" ")) : "";
}

/** Close enough to be the same sentence, reworded. */
const SAME_SENTENCE = 0.6;

/**
 * The changes carried to the text as it is now: each follows its sentence, however that was reworded. `was` is the keys
 * the text had before: a sentence that was there already is another one, never this one reworded.
 */
export function carryEdits(edits: readonly SplitEdit[], cards: readonly SplitCard[], was: ReadonlySet<string> = new Set()): SplitEdit[] {
  const free = new Set(cards.map((c) => c.key));
  const at = new Map<string, SplitCard>();
  const take = (e: SplitEdit, c: SplitCard | undefined) => {
    if (!c) return;
    at.set(e.id, c);
    free.delete(c.key);
  };
  for (const e of edits) if (e.at !== null && free.has(e.at)) take(e, cards.find((c) => c.key === e.at));
  // Typed right in front of it, two sentences were one for a moment: its own words are back.
  for (const e of edits) if (!at.has(e.id) && e.at !== null) take(e, cards.find((c) => free.has(c.key) && !was.has(c.key) && c.source.toLowerCase() === e.from.toLowerCase()));
  // Cut and pasted, or deleted and undone: the same words are back.
  for (const e of edits) if (!at.has(e.id)) take(e, cards.find((c) => free.has(c.key) && !was.has(c.key) && c.source.toLowerCase() === e.source.toLowerCase()));
  return edits.flatMap((e): SplitEdit[] => {
    let card = at.get(e.id);
    if (!card && e.at !== null) {
      let best = SAME_SENTENCE;
      for (const c of cards) {
        if (!free.has(c.key) || was.has(c.key)) continue;
        const near = Math.max(...[e.source, e.from].map((x) => compareTwoStrings(c.source.toLowerCase(), x.toLowerCase())));
        if (near >= best) [card, best] = [c, near];
      }
      if (card) free.delete(card.key);
    }
    if (card) {
      const now = saysOf(card);
      const joined = e.state?.type === "CLOZE" && now !== e.base && unblanked(e.state.clozeText) === e.base ? reblank(e.state.clozeText, now) : null;
      return [{ ...e, at: card.key, source: card.source, head: card.head, ...(joined && e.state ? { state: { ...e.state, clozeText: joined }, base: unblanked(joined) } : {}) }];
    }
    // Its words are gone. A changed card stays, since it holds work; a removed one is over.
    return e.state ? [{ ...e, at: null }] : [];
  });
}

/** The preview: the cards in the text's order as the user left them, then those whose sentence is gone. */
export function rowsOf(cards: readonly SplitCard[], edits: readonly SplitEdit[]): SplitRow[] {
  const by = new Map(edits.filter((e) => e.at !== null).map((e) => [e.at, e]));
  const ids = new Set(edits.map((e) => e.id));
  const drawn = new Set<SplitEdit>();
  const rowOf = (e: SplitEdit, at: string | null, head = e.head): SplitRow[] => (e.state ? [{ id: e.id, at, source: e.source, state: e.state, from: e.from, base: e.base, head, bare: e.bare }] : []);
  const rows = cards.flatMap((c): SplitRow[] => {
    const e = by.get(c.key);
    if (e) {
      drawn.add(e);
      return rowOf(e, c.key, c.head ?? "");
    }
    // An edit keeps its id when its sentence is reworded, and then the first sentence can be typed again.
    let id = c.key;
    while (ids.has(id)) id += "+";
    ids.add(id);
    return [{ id, at: c.key, source: c.source, state: c.state, from: c.source, base: saysOf(c), head: c.head }];
  });
  return [...rows, ...edits.flatMap((e) => (drawn.has(e) ? [] : rowOf(e, null)))];
}

export interface DraftView {
  cards: SplitCard[];
  rows: SplitRow[];
  /** Words on no card: links, a heading over nothing, and what was added to a sentence after its card was changed. */
  left: string[];
  topic: string | null;
  /** Past what is split in one go. */
  beyond: string;
}

/** Splitting is asked for the same text by the keystroke and by the drawing after it. */
let recent: { key: string; split: SplitResult; beyond: string }[] = [];
function splitFor(text: string, edits: readonly SplitEdit[]): { split: SplitResult; beyond: string } {
  const closed = edits.filter((e) => e.at !== null && /\?["'”’)]*$/.test(e.source)).map((e) => oneLine(e.source));
  const key = JSON.stringify([text, closed]);
  const had = recent.find((x) => x.key === key);
  if (had) return had;
  const [head, beyond] = headOf(text);
  const made = { key, split: splitIdea(head, { closed }), beyond };
  recent = [made, ...recent].slice(0, 3);
  return made;
}

/** The whole draft as it is shown. */
export function draftOf(text: string, edits: readonly SplitEdit[]): DraftView {
  const { split, beyond } = splitFor(text, edits);
  const added = edits.flatMap((e) => (e.at === null ? [] : addedTo(e) || []));
  const rows = rowsOf(split.cards, edits);
  // A heading that none of its cards can show ("Glucagon facts" over a blank that is "glucagon") is not lost either.
  const unseen = [...new Set(split.cards.flatMap((c) => (c.head && !inTopic(c.head, split.topic) ? [c.head] : [])))].filter((h) => {
    const under = rows.filter((r) => r.at !== null && r.head === h);
    return under.length > 0 && !under.some((r) => r.bare || headOn(r)) && !roots(h).every((w) => under.some((r) => roots([r.source, ...answersOf(r.state)].join(" ")).includes(w)));
  });
  return { cards: split.cards, rows, left: [...split.left, ...unseen, ...added], topic: split.topic, beyond };
}

/** The changes after the text went from `old` to `now`. */
export function retype(edits: readonly SplitEdit[], old: string, now: string): SplitEdit[] {
  if (edits.length === 0) return [];
  return carryEdits(edits, splitFor(now, edits).split.cards, new Set(splitFor(old, edits).split.cards.map((c) => c.key)));
}

/** A row as a change to keep: `state` null removes it. */
export const editOf = (row: SplitRow, state: AddContentState | null): SplitEdit => ({ id: row.id, at: row.at, source: row.source, state, from: row.from, base: row.base, head: row.head || undefined, bare: row.bare || undefined });

/** Stored changes read back; anything malformed is left out. */
export function editsOfStored(raw: unknown): SplitEdit[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): SplitEdit[] => {
    if (!x || typeof x !== "object") return [];
    const e = x as Record<string, unknown>;
    if (typeof e.id !== "string" || !(e.at === null || typeof e.at === "string") || typeof e.source !== "string") return [];
    const state = e.state === null ? null : addContentOfStored(e.state);
    const from = typeof e.from === "string" ? e.from : e.source;
    return e.state !== null && !state ? [] : [{ id: e.id, at: e.at, source: e.source, state, from, base: typeof e.base === "string" ? e.base : from, head: typeof e.head === "string" && e.head ? e.head : undefined, bare: e.bare === true || undefined }];
  });
}
