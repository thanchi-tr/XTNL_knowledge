/**
 * An idea's label (Idea.title): 2 to 4 words that name its subject and never give its answer. Lists lead with it, and
 * a review shows it small above the question (review rework 2026-12-28, section 6).
 *
 *   isLabel(text)                         2 to 4 words, one line, short enough for a row
 *   cleanLabel(raw)                       what a model (or a person) wrote, tidied and clamped; null when no label is in it
 *   shortLabelOf(text)                    a label cut from a question, a premise or a note. No model
 *   leaksAnswer(label, answer, question)  the label holds a word of the answer that the question doesn't
 *   labelFor(titles, card)                a new card's label: the first usable title, else one cut from the question
 *   labelOf(idea)                         what a list calls an idea, whatever is stored
 *   cueOf(idea, question)                 the label a review may show before the answer, or null when it leaks
 *   noteLabelOf(text)                     what a list calls a note
 *   labelProblem(typed)                   why a typed label can't be saved, in one plain line
 *
 * Pure and client-safe. The word lists are English; other languages fall back to the first words.
 */
import type { QuestionType } from "@prisma/client";
import { decodeNumericAnswer, decodeStringArray } from "./idea-payload";
import { displayQuestion } from "./idea-display";
import { promptOfQuestion } from "./idea-variants";

export const LABEL_MIN_WORDS = 2;
export const LABEL_MAX_WORDS = 4;
/** A row's width, not a sentence's: past this four long words still don't fit one line. */
export const LABEL_MAX_CHARS = 48;
/** An idea with no words to name it by. */
export const NO_LABEL = "Untitled idea";

const set = (words: string) => new Set(words.split(/\s+/));

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const hasWord = (s: string) => /[\p{L}\p{N}]/u.test(s);
const wordsOf = (s: string) => oneLine(s).split(" ").filter(hasWord);

/** The words of a phrase that hold it together: kept between two content words, never at an end. */
const CONNECTORS = set("of in on to for from with and or by between per vs versus at after before into as &");
const ARTICLES = set("a an the");
/** Words that ask, point or join: never what a card is about. */
const LIGHT = set(
  "a an the what which who whom whose when where why how that this these those it its is are was were be been being am do does did done has have had can could will would shall should may might must cannot dont doesnt didnt isnt arent wasnt werent cant wont shouldnt wouldnt couldnt i me my we us our you your he him his she her they them their one there here if then than so because while although though until since unless not no nor also just only very too quite more most less least much many some any all each every both either neither such own same other another about under over up down out off again still ever never always usually often of in on to for from with and or by between per vs versus at after before into onto as during through against without within via &"
);
/** Words a phrase can start with that don't name its subject. */
const OPENERS = set("say tell thought difference happens happen make makes made making cause causes caused called means way ways reason reasons key fact facts example matters expression gives true correct following know known remember get gets use used");
const CLOSERS = set("mean means happen happens called matter matters do done");

/** "Name the four…", "Define…", "How tall…", "In what year…": how a question asks, not what about. */
const ASKING = /^\s*(?:(?:name|list|give|state|write|complete|finish|choose|pick)(?=\s+(?:the|a|an|all|two|three|four|five|six|\d+)\b)|(?:define|describe|explain)\b)|\bhow\s+(?:tall|long|far|big|old|high|deep|heavy|fast|large|wide)\b|\b(?:what|which)\s+(?:year|day|century)\b/gi;

const plain = (w: string) => w.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
/** "What's" is what, "don't" is dont. */
const isIn = (words: ReadonlySet<string>, w: string) => {
  // Accents kept: a Vietnamese "thế" is not "the".
  const p = w.toLowerCase().replace(/[’‘]/g, "'");
  return words.has(p.replace(/'/g, "")) || words.has(p.replace(/'(?:s|re|d|ll|ve)$/, ""));
};

// ─── Reading a label ────────────────────────────────────────────────────────

export function isLabel(text: string | null | undefined): boolean {
  if (typeof text !== "string") return false;
  const t = text.trim();
  const n = wordsOf(t).length;
  return n >= LABEL_MIN_WORDS && n <= LABEL_MAX_WORDS && t.length <= LABEL_MAX_CHARS && !/[\r\n]/.test(t);
}

/** Quotes, list marks, a "Title:" in front and closing punctuation off. */
function tidy(raw: string): string {
  return oneLine(raw)
    .replace(/^[\s"'“”‘’`*_#\-–—•]+/, "")
    .replace(/^(?:title|label)\s*:\s*/i, "")
    .replace(/^["'“‘`*_]+/, "")
    .replace(/[\s"“”‘`*_.,;:!?…\-–—]+$/, "")
    .replace(/^([^'’]*)['’]$/, "$1");
}

/** Its first letter raised, unless the word has its own capitals (mRNA). */
const raise = (s: string) => (/^\p{Ll}\S*\p{Lu}/u.test(s) ? s : s.charAt(0).toLocaleUpperCase() + s.slice(1));

export function cleanLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const t = tidy(raw);
  if (isLabel(t)) return raise(t);
  return wordsOf(t).length > LABEL_MIN_WORDS ? cutLabel(raw) : null;
}

// ─── Cutting one from a longer text ─────────────────────────────────────────

/** Runs of words that belong together, broken at punctuation, blanks and light words. */
function phrasesOf(text: string): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  let joining: string[] = [];
  const flush = () => {
    while (run.length > 1 && isIn(CLOSERS, run[run.length - 1])) run.pop();
    if (run.length > 0) runs.push(run);
    run = [];
    joining = [];
  };
  // Formula marks and a cloze's numbered blanks are not words.
  const clean = text
    .replace(ASKING, " ")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}$\\]/g, " ")
    .replace(/\[\d+\]/g, " … ")
    // P(A | B) is one thing.
    .replace(/(?<=[\p{L}\p{N}])\([^()\s]+(?:\s*\|\s*)[^()\s]+\)/gu, (m) => m.replace(/\s+/g, ""));
  for (const token of clean.split(/\s+/)) {
    if (!token) continue;
    if (/^[("“‘'[]/.test(token)) flush();
    let w = token.replace(/^[("“‘'[]+/, "");
    const end = /[.,;:!?…"“”]+$/.exec(w);
    if (end) w = w.slice(0, -end[0].length);
    // A bracket opened inside the word is part of it: P(A|B).
    const shut = /[)\]]+$/.test(w) && !/[([]/.test(w);
    if (shut) w = w.replace(/[)\]]+$/, "");
    w = w.replace(/['’]$/, "");
    if (!hasWord(w) && w !== "&") {
      flush();
      continue;
    }
    if (isIn(LIGHT, w) || (run.length === 0 && isIn(OPENERS, w))) {
      if (run.length > 0 && (isIn(CONNECTORS, w) || (joining.length > 0 && isIn(ARTICLES, w)))) joining.push(w);
      else flush();
    } else {
      run.push(...joining, w);
      joining = [];
    }
    if (end || shut) flush();
  }
  flush();
  return runs;
}

/** At most four words: without its articles, else up to where the phrase joins another, else its first four. */
function fit(phrase: readonly string[]): string[] {
  let p = [...phrase];
  if (p.length > LABEL_MAX_WORDS) p = p.filter((w) => !isIn(ARTICLES, w));
  if (p.length > LABEL_MAX_WORDS) {
    let cut = 0;
    for (let i = LABEL_MIN_WORDS; i <= LABEL_MAX_WORDS; i++) if (isIn(CONNECTORS, p[i])) cut = i;
    p = p.slice(0, cut || LABEL_MAX_WORDS);
  }
  while (p.length > LABEL_MIN_WORDS && (p.join(" ").length > LABEL_MAX_CHARS || isIn(LIGHT, p[p.length - 1]))) p.pop();
  return p;
}

/** The first phrase of two words or more, else the first two lone words; null when there are not two. */
function cutLabel(text: string): string | null {
  const runs = phrasesOf(text);
  const lone = runs.filter((r) => r.length === 1).flat();
  const phrase = runs.find((r) => r.length >= LABEL_MIN_WORDS) ?? (lone.length >= LABEL_MIN_WORDS ? lone.slice(0, LABEL_MIN_WORDS) : null);
  const label = phrase && raise(fit(phrase).join(" "));
  return isLabel(label) ? label : null;
}

const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);
/** One word that names the subject, made two: "About osmosis". */
const about = (word: string) => `About ${clip(word, LABEL_MAX_CHARS - 6)}`;

export function shortLabelOf(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  const cut = cutLabel(text);
  if (cut) return cut;
  const word = phrasesOf(text)[0]?.[0];
  if (word) return about(word);
  // Only light words ("Who is who?"): the first ones, as they stand.
  const words = wordsOf(tidy(text)).slice(0, LABEL_MAX_WORDS).join(" ");
  return isLabel(words) ? raise(words) : null;
}

// ─── Does it give the answer away? ──────────────────────────────────────────

/** Endings off, so "compounds" and "compounding" are one word. Only ever compared with itself. */
const stem = (w: string) => {
  const s = w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
  return s.length > 5 ? s.replace(/(?:ing|ed|e)$/, "") : s;
};
/** 8,849 and 8849 are one number. */
const tokensOf = (s: string) => plain(s).replace(/(\d),(?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,]\d+)*|[\p{L}\p{N}]+/gu) ?? [];
const contentOf = (s: string) => tokensOf(s).filter((w) => !LIGHT.has(w)).map(stem);

/** Two forms of one word: evaporation and evaporates, battery and batteries. */
function akin(a: string, b: string): boolean {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short < 5 || /\d/.test(a + b)) return false;
  const n = Math.max(5, short - 2);
  return a.slice(0, n) === b.slice(0, n);
}

/**
 * Any word of the answer in the label counts, in any of its forms, unless the question says it already. Strict on purpose: a replaced
 * label costs a little colour, a leaked answer costs the review.
 */
export function leaksAnswer(label: string, answer: string, question = ""): boolean {
  const said = new Set(contentOf(question));
  const back = new Set(contentOf(answer));
  if (back.size > 0) return contentOf(label).some((w) => !said.has(w) && [...back].some((b) => akin(w, b)));
  // An answer of light words alone ("none of them"): only the whole of it gives it away.
  const whole = tokensOf(answer).join(" ");
  return whole !== "" && ` ${tokensOf(label).join(" ")} `.includes(` ${whole} `);
}

// ─── An idea's label ────────────────────────────────────────────────────────

export interface LabelledIdea {
  title: string | null | undefined;
  questionType: QuestionType;
  question: string;
  /** Idea.atomicPrompt: the only question a multiple choice has. */
  prompt?: string | null;
  corePremise?: string | null;
}

/** What the card asks, in words: a multiple choice's stored question is only its options, a diagram's its image. */
function askedOf(idea: Pick<LabelledIdea, "questionType" | "question" | "prompt">): string {
  if (idea.questionType === "MULTI" || idea.questionType === "DIAGRAM") return idea.prompt?.trim() ?? "";
  return promptOfQuestion(idea.questionType, idea.question);
}

/** A stored answer as the words it holds: every accepted form, item, step, blank or label. */
function answerWordsOf(type: QuestionType, answer: string): string {
  switch (type) {
    case "CLOZE":
    case "LIST":
    case "ORDER":
      return decodeStringArray(answer).join(" ");
    case "NUMERIC":
      return String(decodeNumericAnswer(answer).value);
    case "DIAGRAM":
      try {
        return Object.values(JSON.parse(answer) as Record<string, string>).join(" ");
      } catch {
        return answer;
      }
    default:
      return answer;
  }
}

/** leaksAnswer for a stored card, against the question as it is asked. */
export function labelLeaks(label: string, card: Pick<LabelledIdea, "questionType" | "question" | "prompt"> & { answer: string }): boolean {
  return leaksAnswer(label, answerWordsOf(card.questionType, card.answer), askedOf(card));
}

/**
 * A new card's label: the first of `titles` that is one and keeps the answer to itself, else one cut from the
 * question, whose words can't give away more than the question does. Null when the card has no question in words.
 */
export function labelFor(titles: readonly (string | null | undefined)[], card: Pick<LabelledIdea, "questionType" | "question" | "prompt"> & { answer: string }): string | null {
  const keeps = (label: string | null): label is string => label !== null && !labelLeaks(label, card);
  for (const title of titles) {
    const label = cleanLabel(title);
    if (keeps(label)) return label;
    const lone = title ? wordsOf(tidy(title)) : [];
    if (lone.length === 1 && keeps(about(lone[0]))) return about(lone[0]);
  }
  return shortLabelOf(askedOf(card));
}

/** Any stored idea's label. A one-word title already names it, so it stays; a longer or missing one is cut short. */
export function labelOf(idea: LabelledIdea): string {
  const title = idea.title ? tidy(idea.title) : "";
  if (isLabel(title) || (wordsOf(title).length === 1 && title.length <= LABEL_MAX_CHARS)) return title;
  return (
    cleanLabel(title) ??
    shortLabelOf(askedOf(idea)) ??
    shortLabelOf(idea.corePremise) ??
    (idea.questionType === "DIAGRAM" ? "Diagram" : clip(oneLine(displayQuestion(idea.questionType, idea.question)), LABEL_MAX_CHARS) || NO_LABEL)
  );
}

/**
 * The label as a review may show it before the answer: null when it would give the answer away. `question` is the
 * wording the card is asked in, which may be one of its variants.
 */
export function cueOf(idea: LabelledIdea & { answer: string }, question: string = idea.question): string | null {
  const label = labelOf(idea);
  return labelLeaks(label, { ...idea, question }) ? null : label;
}

/** What a list calls a note: its own few words, else a label cut from them. Null for a bare link or a word: the note says it all. */
export function noteLabelOf(text: string): string | null {
  const whole = oneLine(text);
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(whole)) return null;
  return isLabel(whole) || wordsOf(whole).length < LABEL_MIN_WORDS ? null : shortLabelOf(text);
}

/** Why a typed label can't be saved, or null. */
export function labelProblem(typed: string): string | null {
  const t = tidy(typed);
  const n = wordsOf(t).length;
  if (n < LABEL_MIN_WORDS || n > LABEL_MAX_WORDS) return `A label is ${LABEL_MIN_WORDS} to ${LABEL_MAX_WORDS} words. This one has ${n}.`;
  return t.length > LABEL_MAX_CHARS ? `That label is too long. Keep it under ${LABEL_MAX_CHARS} characters.` : null;
}
