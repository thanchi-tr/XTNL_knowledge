/**
 * SHORT answer grading (src/lib/short-answer.ts, src/lib/verification.ts):
 *
 *   - capitals don't matter by default; spacing, curly quotes and end
 *     punctuation never do; a typo still passes on similarity;
 *   - case sensitive: a difference in capitals alone fails, the same answer
 *     passes, and a typo with the right capitals still passes;
 *   - the list syntax: "[a, b]" needs every part in any order, "N of [...]"
 *     needs any N; parts are split on commas, "and", slashes and line
 *     breaks, or found word for word in the answer; one part typed twice
 *     counts once; a part that contains "and" is found;
 *   - what is not a list: one part, a leading backslash, no brackets;
 *   - the form's checks: "N of" out of range and duplicate parts are
 *     refused; the rule line and the display text;
 *   - cloze blanks and LIST items follow the same capitals rule;
 *   - key words: "|word|" passes when the word or a dictionary synonym is
 *     anywhere in the answer, inflected or one typo away; every key is
 *     needed; "/" adds the author's own alternatives; the text around the
 *     keys is only shown; no bars, no key word rule; key words in a list;
 *     capitals; an unclosed or empty bar is refused; "\|" is a plain bar;
 *   - the dictionary: every group has two or more members, none is one
 *     letter or listed twice in its group, lookup is one hop; the stemmer;
 *   - FORMULA answers typed as LaTeX grade like mathjs;
 *   - formula equivalence (formula-equivalence.ts): the same formula written
 *     any other way passes — reordered (b*a*c), letters together (bac, F = ma),
 *     × and ·, other capitals, an equation either way round or scaled, the
 *     formula without its name; an opaque Std(sample) is the same function on
 *     both sides, SQRT is sqrt; a different formula, y = y, a swapped division
 *     or subtraction fail; SHORT answers that read as formulas get the same
 *     test, prose and hyphenated words don't;
 *   - the in-house meaning check (meaning-match.ts): rewordings and
 *     synonyms pass; swapped roles, half answers, other facts, a flipped
 *     "not", a different number and kitchen-sink lists fail, with reasons;
 *   - when it runs (answer-judge.ts): only for a plain SHORT miss; never for
 *     lists, key words, case sensitive ideas, empty or oversized answers,
 *     other formats, or with XTNL_ANSWER_JUDGE=0; no Gemini anywhere in it;
 *   - opposites (opposites.ts): 'decreases' never passes for 'increases', by
 *     similarity or by meaning, and agreement in another order still does;
 *   - plain words as an answer (escapeShortAnswer): bars and brackets in a
 *     note stay text, line breaks survive;
 *   - source guards: the review action grades through gradeReview with the
 *     idea's flag; the formula field and the diagram figure are in the
 *     card; the result says when meaning decided.
 */
import { readFileSync } from "node:fs";
import {
  displayShortAnswer,
  escapeShortAnswer,
  gradeShortAnswer,
  parseShortAnswer,
  shortAnswerProblem,
  shortAnswerRule,
} from "../src/lib/short-answer";
import { verifyAnswer } from "../src/lib/verification";
import { dictionaryGroups, stem, synonymsOf, words } from "../src/lib/synonyms";
import { gradeReview, judgeEligible } from "../src/lib/answer-judge";
import { formulasEquivalent, looksLikeFormula, segmentProduct } from "../src/lib/formula-equivalence";
import { judgeByMeaning } from "../src/lib/meaning-match";
import { contradicts, denies } from "../src/lib/opposites";

let failed = 0;
function check(name: string, ok: boolean) {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
}
const pass = (typed: string, stored: string, cs = false) => gradeShortAnswer(typed, stored, { caseSensitive: cs });

// ── plain answers ──
check("capitals don't matter by default (the reported card)", pass("Naked forex and mindfulness trading", "Naked Forex and Mindfulness Trading"));
check("all lower case passes", pass("paris", "Paris"));
check("spacing and end punctuation never matter", pass("  Paris.  ", "Paris"));
check("curly quotes match straight ones", pass("Hooke’s law", "Hooke's law"));
check("a typo still passes", pass("mindfullness trading", "Mindfulness Trading"));
check("a different answer fails", !pass("London", "Paris"));
check("an empty answer fails", !pass("", "Paris"));

// ── case sensitive ──
check("case sensitive: capitals alone differing fails", !pass("co", "Co", true));
check("case sensitive: CO is not Co", !pass("CO", "Co", true));
check("case sensitive: the same answer passes", pass("Co", "Co", true));
check("case sensitive: long answer, one capital wrong fails", !pass("Naked forex and Mindfulness Trading", "Naked Forex and Mindfulness Trading", true));
check("case sensitive: a typo with the right capitals passes", pass("Naked Forex and Mindfullness Trading", "Naked Forex and Mindfulness Trading", true));
check("case sensitive: spacing and end punctuation still don't matter", pass(" pH. ", "pH", true));

// ── the list syntax ──
const books = "[naked forex, mindfulness trading]";
check("list: parsed as two parts, both needed", JSON.stringify(parseShortAnswer(books)) === JSON.stringify({ kind: "list", items: ["naked forex", "mindfulness trading"], need: 2 }));
check("list: joined by 'and', any capitals", pass("Naked forex and mindfulness trading", books));
check("list: the other order, with a comma", pass("mindfulness trading, naked forex", books));
check("list: on separate lines", pass("Mindfulness Trading\nNaked Forex", books));
check("list: bulleted lines", pass("1. Naked Forex\n2. Mindfulness Trading", books));
check("list: found inside a sentence", pass("I read naked forex then later mindfulness trading", books));
check("list: a typo in one part passes", pass("naked forex, mindfullness trading", books));
check("list: one part missing fails", !pass("naked forex", books));
check("list: one part typed twice counts once", !pass("naked forex, naked forex", books));
check("list: a wrong second part fails", !pass("naked forex, trading in the zone", books));
check("list: an extra item doesn't fail", pass("naked forex, mindfulness trading, trading in the zone", books));
check("list: a part that contains 'and'", pass("Emma and Pride and Prejudice", "[Pride and Prejudice, Emma]"));
check("list: separated by a slash", pass("Emma / Pride and Prejudice", "[Pride and Prejudice, Emma]"));
const colours = "2 of [red, green, blue]";
check("N of: parsed", JSON.stringify(parseShortAnswer(colours)) === JSON.stringify({ kind: "list", items: ["red", "green", "blue"], need: 2 }));
check("N of: any two pass", pass("blue and red", colours));
check("N of: all three pass", pass("red, green, blue", colours));
check("N of: one fails", !pass("green", colours));
check("list: case sensitive applies to each part", !pass("Na, cl", "[Na, Cl]", true) && pass("Cl, Na", "[Na, Cl]", true));
check("list: \\, keeps a comma inside a part", JSON.stringify(parseShortAnswer("[Smith\\, J., Jones\\, K.]")) === JSON.stringify({ kind: "list", items: ["Smith, J.", "Jones, K."], need: 2 }));

// ── not a list ──
check("one bracketed part is the literal text", parseShortAnswer("[citation needed]").kind === "text" && pass("[citation needed]", "[citation needed]"));
check("a leading backslash keeps brackets literal", JSON.stringify(parseShortAnswer("\\[1, 2]")) === JSON.stringify({ kind: "text", text: "[1, 2]" }));
check("no brackets is one answer", parseShortAnswer("red, green").kind === "text");

// ── the form ──
check("problem: N of out of range", shortAnswerProblem("4 of [a, b, c]") !== null && shortAnswerProblem("0 of [a, b]") !== null);
check("problem: a part listed twice", shortAnswerProblem("[Emma, emma]") !== null);
check("problem: none for a good list or a plain answer", shortAnswerProblem(books) === null && shortAnswerProblem(colours) === null && shortAnswerProblem("Paris") === null);
check("rule: both parts, any order", shortAnswerRule(books) === "Graded as a list: both parts, in any order. Capitals don't matter.");
check("rule: any N of", shortAnswerRule(colours, true) === "Graded as a list: any 2 of the 3 parts, in any order. Capitals must match.");
check("rule: one answer", shortAnswerRule("Paris") === "Graded as one answer; small typos pass. Capitals don't matter.");
check("rule: nothing for an empty answer", shortAnswerRule("  ") === null);
check("display: all parts", displayShortAnswer(books) === "naked forex, mindfulness trading (any order)");
check("display: any N", displayShortAnswer(colours) === "any 2 of: red, green, blue");
check("display: a plain answer as written", displayShortAnswer("Naked Forex") === "Naked Forex");

// ── the other formats and the dispatch ──
check("cloze blanks: capitals don't matter by default", verifyAnswer("CLOZE", ["paris"], JSON.stringify(["Paris"])));
check("cloze blanks: case sensitive when set", !verifyAnswer("CLOZE", ["paris"], JSON.stringify(["Paris"]), { caseSensitive: true }));
check("LIST items: capitals don't matter by default", verifyAnswer("LIST", ["EMMA", "persuasion"], JSON.stringify(["Persuasion", "Emma"])));
check("SHORT through the dispatch keeps the list syntax", verifyAnswer("SHORT", "Mindfulness Trading, Naked Forex", books));
check("SHORT through the dispatch honours case sensitive", !verifyAnswer("SHORT", "co", "Co", { caseSensitive: true }));

// ── key words ──
check("keys: the word itself passes", pass("It is the mitochondria", "The |mitochondria| make ATP"));
check("keys: the rest of the text isn't needed", pass("mitochondria", "The |mitochondria| make most of the cell's ATP"));
check("keys: a dictionary synonym passes", pass("prices rose quickly", "Prices |increase|"));
check("keys: another inflection of a synonym passes", pass("it is growing", "|increase|"));
check("keys: a synonym phrase passes", pass("the price will go up", "|increase|"));
check("keys: a missing key fails", !pass("prices stayed flat", "Prices |increase|"));
check("keys: an unrelated word fails", !pass("decrease", "|increase|"));
check("keys: a one-typo long word passes", pass("mitochondira", "|mitochondria|"));
check("keys: every key is needed", !pass("fast", "|fast| and |cheap|") && pass("quick and inexpensive", "|fast| and |cheap|"));
check("keys: the author's own alternatives", pass("its SQN", "|system quality number/SQN|") && pass("System Quality Number", "|SQN/system quality number|"));
check("keys: abbreviation from the dictionary", pass("the system quality number", "|SQN|"));
check("keys: UK and US spellings meet", pass("the colour", "|color|"));
check("keys: hyphens are word breaks", pass("use a stop-loss", "|stop loss|"));
check("keys: inside a word doesn't count", !pass("unfastened", "|fast|"));
check("keys: case sensitive, the author's capitals must match", !pass("co", "|Co|", true) && pass("Co", "|Co|", true));
check("keys: case sensitive, dictionary synonyms ignore capitals", pass("CO2", "|carbon dioxide|", true));
check("keys: no bars, the rule doesn't apply (graded whole)", !pass("increase", "prices increase over time"));
check("keys: \\| is a plain bar", parseShortAnswer("\\|x\\|").kind === "text" && pass("|x|", "\\|x\\|"));
check("keys: parsed with the text as shown", JSON.stringify(parseShortAnswer("The |mitochondria/mitochondrion| make ATP")) === JSON.stringify({ kind: "keys", text: "The mitochondria / mitochondrion make ATP", keys: [["mitochondria", "mitochondrion"]] }));
check("keys: display drops the bars", displayShortAnswer("The |mitochondria| make ATP") === "The mitochondria make ATP");
check("keys in a list: each part by its key or a synonym", pass("quick, inexpensive", "[|fast|, |cheap|]") && !pass("quick", "[|fast|, |cheap|]"));
check("keys in a list: display", displayShortAnswer("[|fast|, |cheap|]") === "fast, cheap (any order)");
check("keys: an unclosed bar is refused", shortAnswerProblem("the |mitochondria") !== null);
check("keys: an empty key is refused", shortAnswerProblem("the || cell") !== null && shortAnswerProblem("|/|") !== null);
check("keys: a good key answer has no problem", shortAnswerProblem("The |mitochondria| make ATP") === null);
check("keys: the rule names the key and its synonyms", /^Passes when the answer has "increase" \(or rise, rose, risen, grow, grew \+\d+ more\)\. Capitals don't matter\.$/.test(shortAnswerRule("Prices |increase|") ?? ""));
check("keys: the rule says when no synonym is on file", (shortAnswerRule("|zygote|") ?? "").includes("no synonyms on file"));
check("keys: the rule with two keys", (shortAnswerRule("|fast| and |cheap|") ?? "").includes('"fast" (or ') && (shortAnswerRule("|fast| and |cheap|") ?? "").includes(' and "cheap" (or '));
check("keys through the dispatch", verifyAnswer("SHORT", "Mindfulness trading", "|mindfulness|"));

// ── the dictionary ──
const groups = dictionaryGroups();
check("dictionary: more than 300 groups", groups.length > 300);
check("dictionary: every group has two or more members", groups.every((g) => g.length >= 2));
check("dictionary: no one-letter member (a digit is fine)", groups.every((g) => g.every((m) => m.replace(/\s/g, "").length > 1 || /^\d$/.test(m))));
check("dictionary: no member twice in its group", groups.every((g) => new Set(g.map((m) => words(m).map((w) => w.stem).join(" "))).size === g.length));
check("dictionary: lookup is one hop", synonymsOf("important").includes("essential") && !synonymsOf("important").includes("mandatory"));
check("dictionary: lookup by an inflected form", synonymsOf("increasing").includes("rise"));
check("stem: inflections meet", ["increase", "increases", "increased", "increasing"].every((w) => stem(w) === stem("increase")) && stem("stopped") === stem("stop") && stem("studies") === stem("study") && stem("quickly") === stem("quick"));
check("stem: short words and numbers stay", stem("as") === "as" && stem("co2") === "co2");

// ── FORMULA answers typed as LaTeX ──
check("formula: LaTeX in the review box grades like mathjs", verifyAnswer("FORMULA", "\\frac{grossProfit}{grossLoss}", "grossProfit / grossLoss"));
check("formula: mathjs still grades", verifyAnswer("FORMULA", "grossProfit/grossLoss", "grossProfit / grossLoss"));
check("formula: a wrong LaTeX answer fails", !verifyAnswer("FORMULA", "\\frac{grossLoss}{grossProfit}", "grossProfit / grossLoss"));
check("formula: \\sqrt and powers", verifyAnswer("FORMULA", "\\sqrt{x^2 + y^2}", "sqrt(x^2 + y^2)"));

// ── formula equivalence: the same formula, written another way ──
// A seeded random source, so every point is the same on every run.
function seeded(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const eqv = (given: string, expected: string, caseSensitive = false) => formulasEquivalent(given, expected, { rng: seeded(42), caseSensitive });
const SQN = "SQN=Expectancy/Std(sample)*(SQRT(N))";
check("equivalent: order of a product (b*a*c is a*b*c)", eqv("b*a*c", "a*b*c") && eqv("c*(a*b)", "a*b*c") && eqv("c*(b+a)", "a*c + b*c"));
check("equivalent: letters written together read as a product, on either side (bac, F = ma)", eqv("bac", "a*b*c") && eqv("a*b*c", "abc") && eqv("F = m*a", "F = ma") && eqv("2ab", "a*b*2"));
check("segment: the fewest names, only into the other side's variables", JSON.stringify(segmentProduct("bac", ["a", "b", "c"], false)) === '["b","a","c"]' && segmentProduct("SQN", ["S", "Q", "N", "SQN"], false) === null && segmentProduct("ab", ["a"], false) === null);
check("equivalent: × · ⋅ ** − √ are read as maths", eqv("b×a×c", "a*b*c") && eqv("b·a·c", "a*b*c") && eqv("a⋅b", "b*a") && eqv("x**2", "x^2") && eqv("a − b", "a-b") && eqv("√x", "sqrt(x)"));
check("equivalent: an equation either way round, or scaled by a constant", eqv("y = b*a", "y = a*b") && eqv("b*a = y", "y = a*b") && eqv("2y = 2ab", "y = a*b"));
check("equivalent: the formula alone, when the answer names what it computes (and the reverse)", eqv("b*a", "y = a*b") && eqv("y = b*a", "a*b"));
check("equivalent: other capitals, unless the card is case sensitive", eqv("expectancy/std(sample)*sqrt(n)", SQN) && !eqv("expectancy/std(sample)*sqrt(n)", SQN, true));
check("equivalent: an unknown function (Std) is one function on both sides; SQRT is sqrt", eqv("SQN = sqrt(N)*Expectancy/std(sample)", SQN) && eqv("Expectancy*sqrt(N)/Std(sample)", SQN));
check(
  "not equivalent: a different formula fails (N for sqrt(N), Std multiplied, a*b + c, a/b, a − b, another relation, y = y, another argument)",
  !eqv("Expectancy/Std(sample)*N", SQN) && !eqv("Expectancy*Std(sample)*sqrt(N)", SQN) && !eqv("a*b + c", "a*(b + c)") && !eqv("a/b", "b/a") && !eqv("a - b", "b - a") &&
    !eqv("a = b*c", "b = a*c") && !eqv("y = y", "y = a*b") && !eqv("Expectancy/Std(trades)*sqrt(N)", SQN)
);
check("not equivalent: unreadable or empty input fails closed", !eqv("a*(b", "a*b") && !eqv("", "a*b") && !eqv("a*b", "a*(b"));
check("FORMULA through the dispatch: b*a*c, bac and the SQN card's own formula", verifyAnswer("FORMULA", "b*a*c", "a*b*c") && verifyAnswer("FORMULA", "bac", "a*b*c") && verifyAnswer("FORMULA", "Expectancy*SQRT(N)/Std(sample)", SQN));
check("SHORT: an answer that reads as a formula is graded as one too", verifyAnswer("SHORT", "b*a*c", "a*b*c") && verifyAnswer("SHORT", "F = a*m", "F = m*a") && verifyAnswer("SHORT", "a*m", "F = m*a") && !verifyAnswer("SHORT", "a+b+c", "a*b*c"));
check(
  "SHORT: what reads as a formula — an operator or a call, a variable, no prose; hyphenated words and numbers stay text",
  looksLikeFormula("a*b*c") && looksLikeFormula("F = ma") && looksLikeFormula("sqrt(x)") && looksLikeFormula("a+b") &&
    !looksLikeFormula("x-ray") && !looksLikeFormula("Paris") && !looksLikeFormula("1/2") && !looksLikeFormula("mean/variance ratio") && !looksLikeFormula("Ctrl and C")
);
check("SHORT: a list or key-word answer keeps its own rule (no formula test)", !verifyAnswer("SHORT", "b*a", "[a*b, c*d]"));

// ── source guards ──
const review = readFileSync("src/app/actions/review.ts", "utf8");
check(
  "review action grades through gradeReview with the idea's flag (in house, no model call)",
  /const \{ correct, judged \} = gradeReview\(\{ questionType: idea\.questionType, answer: idea\.answer, answerCaseSensitive: idea\.answerCaseSensitive, given: input\.userAnswer \}\)/.test(review) &&
    !/verifyAnswer\(/.test(review) &&
    !/gemini/.test(review)
);
const judgeSrc = readFileSync("src/lib/answer-judge.ts", "utf8");
check("gradeReview runs the rules with the idea's flag first", /verifyAnswer\(input\.questionType, input\.given, input\.answer, \{ caseSensitive: input\.answerCaseSensitive \}\)/.test(judgeSrc));
check("no Gemini anywhere in grading", !/gemini/i.test(judgeSrc.replace(/\/\*[\s\S]*?\*\//g, "")) && !/judgeShortAnswer/.test(readFileSync("src/lib/gemini.ts", "utf8")) && !/gemini/i.test(readFileSync("src/lib/meaning-match.ts", "utf8")));
const display = readFileSync("src/lib/idea-display.ts", "utf8");
check("results and library show a list answer readably", /case "SHORT":\s*return displayShortAnswer\(answer\)/.test(display));
const card = readFileSync("src/components/workspace/SessionCard.tsx", "utf8");
check("review: a formula card uses the symbols-and-preview field", /<ReviewFormulaField value=\{value\} onChange=\{setValue\}/.test(card));
check("review: a diagram card draws its image with numbered markers", /<DiagramFigure diagram=\{diagram\} \/>/.test(card) && /<img src=\{diagram\.image\}/.test(card) && !card.includes("No image renderer yet"));
const panel = readFileSync("src/components/workspace/ResultPanel.tsx", "utf8");
check("result: says when an answer was accepted or checked on meaning", panel.includes("Accepted on meaning") && panel.includes("Checked on meaning"));

// ── the meaning check (meaning-match.ts) ──
const fx = "EUR is the base currency, USD is the quote currency";
const mito = "Producing ATP through cellular respiration — the cell's energy powerhouse";
const means = (given: string, expected: string) => judgeByMeaning(given, expected).correct;
check("meaning: a rewording with synonyms passes", means("the euro is the base and the US dollar is the quote", fx));
check("meaning: terse and reordered passes", means("base EUR, quote USD", fx));
check("meaning: swapped roles fail (every word is there)", !means("USD is the base, EUR is the quote", fx));
check("meaning: swapped roles say why", judgeByMeaning("USD is the base, EUR is the quote", fx).reason === "The parts are paired differently from the answer.");
check("meaning: half the answer fails and names what's missing", !means("EUR", fx) && judgeByMeaning("EUR", fx).reason.startsWith("Missing "));
check("meaning: a paraphrase with a synonym verb passes", means("they make energy (ATP) for the cell via respiration", mito));
check("meaning: a different fact fails", !means("they store genetic information", mito));
check("meaning: negation flips it", !means("the market is not volatile", "The market is volatile") && means("the market is volatile", "the market is volatile"));
check("meaning: n't counts as not", !means("prices don't increase", "Prices increase"));
check("meaning: a different number fails", !means("an ATAR of 94.6", "94.65") && means("ATAR 94.65", "94.65"));
check("meaning: an extra number fails when numbers matter", !means("94.65 or 95", "94.65"));
check("meaning: a kitchen-sink answer fails", !means("euro dollar yen pound franc base quote spread pip lot leverage margin swap", fx));
check("meaning: filler alone fails", !means("it is the one that is", fx));
check("meaning: an answer with no content words is never judged as a pass", !means("anything", "the"));
check("meaning: a single-concept synonym passes", means("rapid", "fast") && !means("slow", "fast"));
check("meaning: a typo in a long word still counts", means("mitochondira", "Mitochondria"));

// ── opposites (opposites.ts) ──
const graded = (given: string, answer: string) => gradeReview({ questionType: "SHORT", answer, answerCaseSensitive: false, given }, {});
const OPPOSITE: [string, string][] = [
  ["decreases insulin", "increases insulin"],
  ["Bond prices rise when rates fall", "Bond prices fall when rates rise"],
  ["efferent", "afferent"],
  ["They go down", "They go up"],
  ["buy the breakout", "sell the breakout"],
  ["hypotonic solution", "hypertonic solution"],
  ["an exothermic reaction", "an endothermic reaction"],
  ["after the market opens", "before the market opens"],
  ["the minimum of the curve", "the maximum of the curve"],
  ["go down", "go up"],
  ["The heart slows down", "The heart speeds up"],
  ["Catalysts decrease the reaction rate", "Catalysts speed up the reaction rate"],
  ["Anabolism breaks down molecules", "Anabolism builds up molecules"],
  ["Demand scales down", "Demand scales up"],
  ["the asset is written down", "the asset is written up"],
  ["Demand falls when the price falls", "Demand rises when the price falls"],
  // Relations: the order turned round, however it is worded.
  ["Invest before paying off debt", "Invest after paying off debt"],
  ["After eating, wash your hands", "Wash your hands before eating"],
  ["After eating wash your hands", "Wash your hands before eating"],
  ["Wash hands after meals", "Wash hands before eating"],
  ["wash your hands after", "wash your hands before"],
  ["before the stock market opens", "after the market opens"],
  ["Before paying off debt, invest", "Invest after paying off debt"],
  ["buy before the drop", "buy after the drop"],
  ["A before B before C", "A after B after C"],
  ["A is below B", "A is above B"],
  ["The average is over the price", "The average is under the price"],
  ["A is to the left of B", "A is to the right of B"],
  ["The left ventricle pumps blood to the body", "The body gets its blood from the right ventricle"],
  ["When the price breaks out, sell", "Buy when the price breaks out"],
  ["Traders sell to market makers", "Traders buy from market makers"],
  // The same verb with the other particle.
  ["The index closes down on the day", "The index closes up on the day"],
  ["A bullish candle closes down from its open", "A bullish candle closes up from its open"],
  ["The market opens down after good news", "The market opens up after good news"],
  ["Buy when the price breaks down through resistance", "Buy when the price breaks up through resistance"],
  ["That week the stock ended down 3%", "The stock ended up 3% that week"],
  ["Prices ticked down", "Prices ticked up"],
  ["Caffeine slows down the heart", "Caffeine speeds up the heart"],
  ["Exercise cools down the muscles", "Exercise warms up the muscles"],
  ["Stocks return less than bonds", "Stocks return more than bonds"],
  ["Exercise lowers mood", "Exercise boosts mood"],
  ["it decreases the insulin levels", "increases insulin"],
  ["Demand declines as prices fall", "Demand climbs as prices fall"],
  ["The first war came after the second war", "The first war came before the second war"],
  ["The first Punic War came after the second", "The first Punic War came before the second"],
  ["Caffeine slows down reaction time", "Caffeine reduces reaction time"],
  // A 'not' both texts hold changes nothing.
  ["decreases insulin, not glucagon", "increases insulin, not glucagon"],
  ["It never falls", "It never rises"],
];
for (const [given, answer] of OPPOSITE) {
  const g = graded(given, answer);
  check(`opposites: '${given}' never passes for '${answer}'`, contradicts(given, answer) && contradicts(answer, given) && !g.correct && !pass(given, answer));
}
check("opposites: when only the meaning check would pass it, the reason says so", graded("insulin goes down when glucose rises", "insulin goes up when glucose falls").judged?.correct === false && !graded("lowers insulin secretion", "raises insulin secretion").correct);
const AGREE: [string, string][] = [
  ["when rates rise, prices fall", "prices fall when rates rise"],
  ["metaphase comes after prophase", "prophase comes before metaphase"],
  ["B is below A", "A is above B"],
  ["it does not decrease", "it increases"],
  ["demand rises when price falls", "a drop in price raises demand"],
  ["insulin goes up", "increases insulin"],
  ["Paris", "Paris"],
  // The same relation told from its other end, with the verb in another form.
  ["Invest after paying off debt", "Pay off debt before investing"],
  ["Pay off the debt, then invest after", "Pay off debt before investing"],
  ["After paying off debt, invest", "Pay off debt before investing"],
  ["After paying off debt invest", "Pay off debt before investing"],
  ["Before investing pay off debt", "After paying off debt invest"],
  ["Pay off the debt. After that, invest", "Pay off debt before investing"],
  ["Rates rise, after which prices fall", "Rates rise before prices fall"],
  ["Eat after washing your hands", "Wash hands before eating"],
  ["the drop comes after you buy", "buy before the drop"],
  ["C comes after B and B comes after A", "A comes before B and B comes before C"],
  ["The ventricles are below the atria", "The atria are above the ventricles"],
  ["The average is under the price", "The price is over the average"],
  ["B is to the right of A", "A is to the left of B"],
  ["Market makers sell shares to traders", "Traders buy shares from market makers"],
  // 'up' and 'down' that belong to the verb.
  ["Bile breaks up fat into small droplets", "Bile breaks down fat into small droplets"],
  ["Bile breaks the fat up into small droplets", "Bile breaks down fat into small droplets"],
  ["Enzymes increase the breakdown of fat", "Enzymes break down fat"],
  ["Adrenaline speeds the heart and lowers digestion", "Adrenaline speeds up the heart"],
  ["digestion slows and the heart rate rises", "Adrenaline slows down digestion"],
  ["Writing your goals gives you more focus", "Write down your goals"],
  ["Catalysts speed up reactions by cutting the activation energy", "Catalysts lower the activation energy"],
  ["Insulin lets cells take up glucose from the blood", "Insulin lowers blood glucose"],
  ["Vasodilation opens up blood vessels and lets blood pressure ease", "Vasodilation lowers blood pressure"],
  ["Sleep loss makes it harder to keep up willpower", "Sleep loss lowers willpower"],
  ["speeds up digestion", "reduces digestion time"],
  // One comparison from its two ends.
  ["Bonds return less than stocks", "Stocks return more than bonds"],
  ["Small caps are more volatile than large caps", "Large caps are less volatile than small caps"],
  ["Realised volatility is lower than implied volatility", "Implied volatility is higher than realised volatility"],
  ["Water is more dense than ice", "Ice is less dense than water"],
  ["Blood pressure is higher in arteries than in veins", "Blood pressure is lower in veins than in arteries"],
  ["Violet light has more energy than red light", "Red light has less energy than violet light"],
  // To speed up a time is to lower it.
  ["Caffeine speeds up reaction time", "Caffeine reduces reaction time"],
  ["Good sleep speeds up recovery time", "Good sleep lowers recovery time"],
  ["Alcohol slows down reaction time", "Alcohol increases reaction time"],
  // The shared noun said once.
  ["The second Punic War came after the first", "The first Punic War came before the second"],
  ["The second world war came after the first", "The first world war came before the second"],
  ["The Eastern Roman Empire fell after the Western one", "The Western Roman Empire fell before the Eastern one"],
  ["The 200-day simple moving average is below the 50-day", "The 50-day simple moving average is above the 200-day"],
  ["The right kidney sits below the left one", "The left kidney sits above the right one"],
  ["Food goes through the intestine after the stomach", "Food goes through the stomach before the intestine"],
  // Directions said of different things.
  ["Bond prices decline when rates rise", "Bond prices fall when rates climb"],
  ["Demand declines as prices rise", "Demand falls as prices climb"],
  ["Exercise boosts mood and lowers stress", "Exercise raises mood"],
  ["Creatine boosts strength and reduces fatigue", "Creatine increases strength"],
  ["Insulin cuts blood glucose by increasing uptake into cells", "Insulin lowers blood glucose"],
  ["More exercise cuts blood pressure", "Exercise lowers blood pressure"],
  ["Slow up before the bend", "Slow down before the bend"],
  // A 'not' on one side turns the opposite back into agreement.
  ["prices don't fall", "prices rise"],
  ["Never invest before paying off debt", "Invest after paying off debt"],
  ["Do not eat before washing your hands", "Eat after washing your hands"],
];
const clashing = AGREE.filter(([x, y]) => contradicts(x, y) || contradicts(y, x)).map(([x, y]) => `'${x}' | '${y}'`);
check(`opposites: agreement in other words or another order is no contradiction${clashing.length ? `: ${clashing.join("; ")}` : ""}`, clashing.length === 0);
const PASSES: [string, string][] = [
  ["Invest after paying off debt", "Pay off debt before investing"],
  ["Pay off the debt, then invest after", "Pay off debt before investing"],
  ["Eat after washing your hands", "Wash hands before eating"],
  ["Bile breaks up fat into small droplets", "Bile breaks down fat into small droplets"],
  ["Adrenaline speeds the heart and lowers digestion", "Adrenaline speeds up the heart"],
];
for (const [given, answer] of PASSES) check(`opposites: '${given}' passes for '${answer}'`, graded(given, answer).correct);
check(
  "opposites: a plain 'not' is told apart (denies), and only when nothing else differs",
  denies("Metformin does not reduce glucose output", "Metformin reduces glucose output") && denies("prices don't rise", "prices rise") && !denies("it never falls", "it never rises") && !denies("prices do not rise", "prices fall") && !denies("not", "no")
);
for (const [given, answer] of [["Energy can be created or destroyed", "Energy cannot be created or destroyed"], ["Entropy can't decrease in an isolated system", "Entropy can decrease in an isolated system"], ["The market isn't efficient in the short run", "The market is efficient in the short run"], ["Mitochondria are found in red blood cells", "Mitochondria aren't found in red blood cells"], ["Antibiotics will work against viral infections", "Antibiotics won't work against viral infections"], ["You should move your stop loss further away", "You shouldn't move your stop loss further away"]])
  check(`opposites: '${given}' never passes for '${answer}'`, !graded(given, answer).correct && !graded(answer, given).correct);
check("opposites: 'cannot', 'can't' and 'can not' are one", ["Energy can't be created or destroyed", "Energy can not be created or destroyed"].every((g) => graded(g, "Energy cannot be created or destroyed").correct));
check("opposites: a long answer with a 'not' put in never passes", !graded("Metformin does not reduce glucose output in the liver", "Metformin reduces glucose output in the liver").correct);
check("opposites: 'when rates rise, prices fall' still passes", graded("when rates rise, prices fall", "prices fall when rates rise").correct);
check("opposites: one list part with its opposite is not that part", !pass("increases insulin, lowers glucose", "[decreases insulin, lowers glucose]") && pass("lowers glucose, decreases insulin", "[decreases insulin, lowers glucose]"));

// ── plain words as an answer (escapeShortAnswer) ──
const PLAIN = ["P(A|B) = P(A and B) / P(B)", "[draft] ask Sam about it", "[a, b]", "\\[ x^2 \\] is display maths", "\\| stays", "| a | b |", "|x| is the absolute value", "first line\nsecond line\n\nnew paragraph", "C:\\dir and more", "plain words"];
const lost = PLAIN.filter((t) => displayShortAnswer(escapeShortAnswer(t)) !== t || parseShortAnswer(escapeShortAnswer(t)).kind !== "text" || shortAnswerProblem(escapeShortAnswer(t)) !== null || !pass(t, escapeShortAnswer(t)));
check("escape: bars, brackets, backslashes and line breaks come back exactly, as one plain answer with no problem", lost.length === 0);
check("escape: text that would still read as a list gets a full stop", escapeShortAnswer("2 of [a, b]") === "2 of [a, b]." && displayShortAnswer("2 of [a, b].") === "2 of [a, b].");
check("display: spaces collapse, line breaks stay, at most one blank line", displayShortAnswer("  a   b \r\n\r\n\r\n\r\n c\td ") === "a b\n\nc d");
check("grading: a line break is a space to the grader", pass("first line second line", "first line\nsecond line"));

// ── when it runs (answer-judge.ts) ──
const base = { questionType: "SHORT" as const, answer: fx, answerCaseSensitive: false };
const env = {};
let r = gradeReview({ ...base, given: fx }, env);
check("judge: a rule pass never runs the meaning check", r.correct && r.judged === null);
r = gradeReview({ ...base, given: "the euro is the base and the US dollar is the quote" }, env);
check("judge: a wording miss that means the same passes, with its reason", r.correct && r.judged?.reason === "Same meaning in different words.");
r = gradeReview({ ...base, given: "USD is the base, EUR is the quote" }, env);
check("judge: a miss stays a miss, with its reason", !r.correct && r.judged?.correct === false && r.judged.reason.length > 0);
const skipped = [
  gradeReview({ ...base, answer: "[EUR base, USD quote]", given: "nothing like it" }, env),
  gradeReview({ ...base, answer: "|euro|", given: "dollar" }, env),
  gradeReview({ ...base, answerCaseSensitive: true, given: "the euro is the base and the US dollar is the quote" }, env),
  gradeReview({ ...base, given: "   " }, env),
  gradeReview({ ...base, given: "?!" }, env),
  gradeReview({ ...base, given: "x".repeat(601) }, env),
  gradeReview({ ...base, questionType: "CLOZE", answer: JSON.stringify(["EUR"]), given: ["dollar"] }, env),
  gradeReview({ ...base, given: "the euro is the base and the US dollar is the quote" }, { XTNL_ANSWER_JUDGE: "0" }),
];
check("judge: never runs for lists, key words, case sensitive, empty, symbols only, over 600 chars, other formats, or when switched off", skipped.every((g) => g.judged === null && !g.correct));
check("judge: eligible for a plain SHORT miss", judgeEligible({ ...base, given: "the euro" }, env));

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nshort-answer-check: all passed");
