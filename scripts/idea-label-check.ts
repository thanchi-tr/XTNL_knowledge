/**
 * An idea's label (review rework 2026-12-28, section 6): 2 to 4 words that name the subject and never give the answer.
 * Pure: no DB, no model, no browser.
 *
 *   cut       shortLabelOf on real questions, cloze, list, order, numeric, formula, options and notes
 *   clamp     cleanLabel on what a model writes; labelFor's choice, and a leaking label replaced
 *   leak      leaksAnswer with and without the question; every answer format read as words
 *   shown     labelOf for anything stored; the cue a review may show; the note's label; a typed label's message
 *   lists     the row, the Brain home, the notes, the hub and the recap lead with it, the question under it
 *   wiring    the prompts, the one call, the edit, the review page (source guards), and this file's enrolment
 *
 * The filing itself, end to end with a stand-in model, is idea-capture-check's "quick log".
 *
 * Run: npx tsx scripts/idea-label-check.ts
 */
import "./_no-model";
import Module, { createRequire } from "node:module";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LABEL_MAX_CHARS, cleanLabel, cueOf, isLabel, labelFor, labelLeaks, labelOf, labelProblem, leaksAnswer, noteLabelOf, shortLabelOf } from "../src/lib/idea-label";
import { encodeIdeaContent, type IdeaContent } from "../src/lib/idea-payload";
import { askLine, bestMatches, ideaHeadline, EMPTY_FILTERS, type LibraryIdea } from "../src/components/library/library-model";
import { cardTitle, type RunCard } from "../src/components/workspace/review-model";
import { ideaOutlook } from "../src/lib/forgetting";

// The views reach katex's stylesheet: a stylesheet is nothing to Node.
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
const load = createRequire(__filename);
const { IdeaRow } = load("../src/components/library/IdeaRow") as typeof import("../src/components/library/IdeaRow");
const { Recent } = load("../src/components/library/BrainHome") as typeof import("../src/components/library/BrainHome");
const { NoteList } = load("../src/components/library/NoteList") as typeof import("../src/components/library/NoteList");
const { CardAsk } = load("../src/components/workspace/SessionCard") as typeof import("../src/components/workspace/SessionCard");
const { RecentIdeas } = load("../src/components/workspace/ReviewHub") as typeof import("../src/components/workspace/ReviewHub");

const ROOT = join(__dirname, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail && !ok ? ` — ${detail}` : ""}`);
}
const is = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);

// ─── Cut from a longer text ─────────────────────────────────────────────────

const CUT: [string, string | null][] = [
  ["What is the powerhouse of the cell?", "Powerhouse of the cell"],
  ["Why do bonds fall when rates rise?", "Bonds fall"],
  ["What is the capital of France?", "Capital of France"],
  ["Under strong right skew, which measure of centre is least pulled by the tail?", "Strong right skew"],
  ["Why does a short walk after a meal lower blood sugar?", "Short walk"],
  ["What is the difference between TCP and UDP?", "TCP and UDP"],
  ["In what year did the Berlin wall fall?", "Berlin wall fall"],
  ["Name the four bases in DNA", "Four bases in DNA"],
  ["What is mean reversion?", "Mean reversion"],
  ["What's a limit order?", "Limit order"],
  ["What does Mise en place mean?", "Mise en place"],
  ["How tall is Everest?", "About Everest"],
  ["What is mRNA?", "About mRNA"],
  ["Which expression gives P(A | B)?", "About P(A|B)"],
  ["Derivative of $x^2$", "Derivative of x^2"],
  ["Finish the thought: “interest compounds…”", "Interest compounds"],
  ["Insulin moves glucose out of the [1] and into the [2].", "Insulin moves glucose"],
  ["Capital of the Roman empire in 300 AD", "Capital of Roman empire"],
  ["Who is who?", "Who is who"],
  ["", null],
  ["???", null],
];
for (const [text, want] of CUT) is(`cut: ${JSON.stringify(text)}`, shortLabelOf(text), want);
{
  // Any text at all gives a label or nothing: never a fifth word, a second line or an overlong row.
  const pool = ["the", "What", "is", "of", "Quantum", "(x", "y)", "—", "x²", "supercalifragilisticexpialidocious", "?", "\n", "a-b", "“so”", "[1]", "$\\frac{1}{2}$", "&", "Nguyễn", "3.5", "don't"];
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let worst = "";
  for (let i = 0; i < 3000; i++) {
    const text = Array.from({ length: Math.floor(rnd() * 12) }, () => pool[Math.floor(rnd() * pool.length)]).join(" ");
    for (const label of [shortLabelOf(text), cleanLabel(text)]) if (label !== null && !isLabel(label)) worst = `${JSON.stringify(text)} → ${JSON.stringify(label)}`;
  }
  check("cut: 3,000 random texts give a label of 2 to 4 words, or none", worst === "", worst);
}

// ─── Clamped from a model ───────────────────────────────────────────────────

is("clamp: a good label is kept", cleanLabel("Split pace formula"), "Split pace formula");
is("clamp: quotes, marks, 'Title:' and a full stop come off", ["**Compound interest**", 'Title: "Compound interest."', "“compound interest”"].map(cleanLabel), ["Compound interest", "Compound interest", "Compound interest"]);
is("clamp: too long is cut, never dropped", [cleanLabel("The Law of Large Numbers"), cleanLabel("Why Bond Prices Fall When Rates Rise And What To Do")], ["Law of Large Numbers", "Bond Prices Fall"]);
is("clamp: a word's own capitals are left alone", cleanLabel("mRNA vaccines"), "mRNA vaccines");
is("clamp: one word, or none, is no label", [cleanLabel("Osmosis"), cleanLabel(" "), cleanLabel(null), isLabel("a b c d e"), isLabel("x".repeat(LABEL_MAX_CHARS) + " y")], [null, null, null, false, false]);

const short = (question: string, answer: string) => ({ questionType: "SHORT" as const, question, answer });
is("new card: the model's label", labelFor(["Early saving"], short("Why start saving early?", "Interest pays on interest")), "Early saving");
is("new card: a label that leaks is replaced from the question", labelFor(["Paris, the capital"], short("What is the capital of France?", "Paris")), "Capital of France");
is("new card: … or by the next one that keeps quiet", labelFor(["compound interest", "Growth on growth"], short("What makes savings grow on their own growth?", "Compound interest")), "Growth on growth");
is("new card: one word is made two", labelFor(["Osmosis"], short("How does water cross a membrane?", "Towards the saltier side")), "About Osmosis");
is("new card: none given → from the question", labelFor([null, undefined], short("What is a steady state?", "Input equals output")), "Steady state");

// ─── Does it leak? ──────────────────────────────────────────────────────────
check("leak: another form of an answer's word, and a number written with its comma, give it away; a word the question says does not", leaksAnswer("Evaporation cooling", "Water evaporates and carries heat away", "Why does sweating cool the skin?") && leaksAnswer("Battery chemistry", "Batteries") && leaksAnswer("Everest 8,849 m", "8849") && !leaksAnswer("Compound interest", "Each period pays on what was already earned", "Why does compound interest reward an early start?"));

check("leak: the answer, whole or in part", leaksAnswer("Paris landmarks", "Paris") && leaksAnswer("Mitochondria and ATP", "The mitochondria make it") && leaksAnswer("Compounding growth", "Interest compounds every month"));
check("leak: not the subject alone", !leaksAnswer("Capital of France", "Paris") && !leaksAnswer("The bank", "A place for the money"));
check("leak: a word the question says already gives nothing away", !leaksAnswer("Compound interest", "Compound interest is interest on interest", "What is compound interest?") && leaksAnswer("Compound interest", "Compound interest", "What grows on itself?"));
check("leak: figures count, accents and capitals don't", leaksAnswer("Everest 8849 metres", "8849") && leaksAnswer("Cafe culture", "CAFÉ"));
check("leak: an answer of small words is read whole", leaksAnswer("None of them", "none") && !leaksAnswer("Rule of thumb", "no"));

const CARDS: [string, IdeaContent, string, string][] = [
  ["cloze", { type: "CLOZE", text: "Insulin moves glucose out of the {{blood}} and into the {{cells}}." }, "Insulin and cells", "Insulin and glucose"],
  ["list", { type: "LIST", prompt: "Name the first two noble gases", items: ["Helium", "Neon"] }, "Helium and friends", "First noble gases"],
  ["order", { type: "ORDER", prompt: "What happens to a muscle after training?", items: ["Damage", "Repair", "Growth"] }, "Muscle repair", "Muscle after training"],
  ["numeric", { type: "NUMERIC", prompt: "How tall is Everest?", value: 8849, tolerance: 1, unit: "m" }, "Everest 8849", "Everest height"],
  ["options", { type: "MULTI", options: ["Mean", "Median"], correct: "Median" }, "Median under skew", "Skew and centre"],
];
for (const [name, content, bad, good] of CARDS) {
  const stored = encodeIdeaContent(content);
  check(`leak: ${name} answers are read as words`, labelLeaks(bad, stored) && !labelLeaks(good, stored));
  const label = labelOf({ ...stored, title: null });
  check(`shown: a ${name} card with no title still has one`, label.length > 0 && !/[{[\]"]/.test(label) && (name === "options" || isLabel(label)), label);
}

// ─── What is shown ──────────────────────────────────────────────────────────

const ask = "Why does starting early matter when saving?";
const base = { questionType: "SHORT" as const, question: ask, answer: "Interest compounds" };
is("shown: a stored label as it is, a word too", [labelOf({ ...base, title: "Early saving" }), labelOf({ ...base, title: "Photosynthesis" })], ["Early saving", "Photosynthesis"]);
is("shown: an old long title is cut, none comes from the question", [labelOf({ ...base, title: "How Early Saving Beats Late Saving Every Time" }), labelOf({ ...base, title: null })], ["Early Saving Beats Late", "Starting early"]);
is("cue: held back when it holds the answer", [cueOf({ ...base, title: "Early saving" }), cueOf({ ...base, title: "Compound interest" })], ["Early saving", null]);
is("cue: … judged against the wording on screen", [cueOf({ ...base, title: "Interest matters" }, "Why does interest reward an early start?"), cueOf({ ...base, title: "Interest matters" })], ["Interest matters", null]);
is("notes: a long one is named, a few words or a link name themselves", [noteLabelOf("Interest compounds every month so start early"), noteLabelOf("compound interest"), noteLabelOf("https://a.b/c"), noteLabelOf("osmosis")], ["Interest compounds", null, null, null]);
is("typed: 2 to 4 words, else plain words saying so", [labelProblem("Early saving"), labelProblem("Saving"), labelProblem("one two three four five"), labelProblem(" ")], [null, "A label is 2 to 4 words. This one has 1.", "A label is 2 to 4 words. This one has 5.", "A label is 2 to 4 words. This one has 0."]);

// ─── Lists and the card ─────────────────────────────────────────────────────

const NOW = Date.UTC(2026, 11, 28);
const idea = (over: Partial<LibraryIdea>): LibraryIdea => ({
  id: "i1", ...base, title: "Early saving", answerCaseSensitive: false, collectionLabel: "BOOK", level: 3, yieldPoints: 1, isArchived: false, fieldId: "f", fieldName: "Finance", domainId: "d", domainName: "Money",
  corePremise: null, tags: [], linkedCount: 0, difficulty: 0, dueAt: NOW, failedAttempts: 0, createdAt: NOW,
  outlook: ideaOutlook({ level: 3, dueDate: new Date(NOW), graceEndsAt: null, cleanStreak: 0, failedAttempts: 0 }, new Date(NOW)), ...over,
});
const row = renderToStaticMarkup(createElement(IdeaRow, { idea: idea({}), now: NOW, onOpen: () => {} }));
check("row: the label leads, the question under it", row.includes("<b>Early saving</b>") && row.indexOf("Early saving") < row.indexOf(ask) && row.includes(`<span class="br-ask">${ask}</span>`), row);
is("row: nothing is said twice", [ideaHeadline(idea({ title: null, question: "Limit order" })), askLine(idea({ title: null, question: "Limit order" }))], ["Limit order", null]);
is("search: the label finds it", bestMatches([idea({}), idea({ id: "i2", title: "Bond prices", question: "Why do they fall?", answer: "Rates" })], { ...EMPTY_FILTERS, q: "bond pri" }, NOW).map((i) => i.id), ["i2"]);
{
  const notes = [{ id: "n1", text: "compound interest", createdAt: NOW - 5_000 }, { id: "n2", text: "Interest compounds every month so start early", createdAt: NOW - 9_000 }];
  const home = renderToStaticMarkup(createElement(Recent, { notes, ideas: [idea({})], now: NOW, onAllNotes: () => {} }));
  check("home: a quick log is there at once, by its own words, waiting", home.includes('<span class="br-t">compound interest</span><span class="t-meta">Waiting to become a card, just now</span>'), home);
  check("home: a card and a longer note lead with a label, their words under it", home.includes(`<span class="br-t">Early saving</span><span class="br-ask">${ask}</span>`) && home.includes(`<span class="br-t">Interest compounds</span><span class="br-ask">${notes[1].text}</span>`), home);
  const list = renderToStaticMarkup(createElement(NoteList, { notes, now: NOW }));
  check("notes: the same, and what a few words become", list.includes('<span class="br-t">Interest compounds</span>') && list.includes("Becomes a question and answer by itself"), list);
}
const hub = renderToStaticMarkup(createElement(RecentIdeas, { ideas: [{ id: "i1", title: "Early saving", ask, domainName: "Money", nextLabel: "next tomorrow", level: 3, mastered: false }] }));
check("hub: Recent leads with the label too", hub.indexOf(">Early saving<") > 0 && hub.indexOf(">Early saving<") < hub.indexOf(`>${ask}<`), hub);

const card = (label: string | null | undefined): RunCard => ({ id: "c", level: 3, questionType: "SHORT", question: ask, preview: ask, prompt: null, label, domainName: "Money", fieldName: "Finance", lastSeenDay: null, overdue: false });
const drawn = (label: string | null | undefined, props: Partial<Parameters<typeof CardAsk>[0]> = {}) => renderToStaticMarkup(createElement(CardAsk, { card: card(label), recall: true, ...props }));
const cue = drawn("Early saving");
check("card: the label sits small above the question", cue.includes('<span class="lb">Early saving</span>') && cue.indexOf("Early saving") < cue.indexOf("<h2"), cue);
check("card: one held back is not drawn, then shows with the answer", !drawn(null).includes('class="lb"') && drawn(null, { asked: true, label: "Compound interest" }).includes('<span class="lb">Compound interest</span>'));
is("recap: a card goes by its label, else its question", [cardTitle(card("Early saving")), cardTitle(card(null)), cardTitle(card(undefined))], ["Early saving", ask, ask]);

// ─── Wiring ─────────────────────────────────────────────────────────────────

{
  const gemini = read("src/lib/gemini.ts");
  const actions = read("src/app/actions/ideas.ts");
  const page = read("src/app/review/page.tsx");
  const recap = read("src/components/workspace/SessionComplete.tsx");
  check("prompt: both synthesis calls ask for 2 to 4 words, never the answer, in the text and the schema", (gemini.match(/- \$\{LABEL_RULE\}/g) ?? []).length === 2 && (gemini.match(/title: LABEL_SCHEMA/g) ?? []).length === 2 && /2 to 4 words/.test(gemini) && /never the answer/i.test(gemini) && !/under 8 words/.test(gemini));
  check("write: every new title goes through labelFor", (actions.match(/labelFor\(\[/g) ?? []).length === 4 && !/title: (?:node\??|made)\.title/.test(actions.replace(/node = made && \{ title: made\.title[^}]*\}/, "")));
  check("write: a quick log's card is not synthesized twice", /written \?\? \(await modelOr\(\(\) => synthesizeNodeData/.test(read("src/lib/dedup.ts")) && /subject\?\.node \?\? \(await modelOr\(/.test(actions));
  check("edit: the server checks a typed label, and a rewording keeps the one it was sent", /labelProblem\(input\.label\)/.test(actions) && actions.indexOf("title: null, corePremise: null") < actions.indexOf("...(label ? { title: label } : {})"));
  check("review: a label that leaks never leaves the server", /label: idea \? cueOf\(\{ \.\.\.idea, prompt: idea\.atomicPrompt \}, card\.question\) : null/.test(page));
  check("recap: its three lists carry the question under the label", (recap.match(/className="rv-ask"/g) ?? []).length === 3);
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("enrolled: ui:suite runs this", pkg.scripts["ui:suite"].includes("tsx scripts/idea-label-check.ts") && pkg.scripts["idea-label:check"] === "tsx scripts/idea-label-check.ts");
}

console.log(`\nidea-label-check: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
