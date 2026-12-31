import "./_no-model";
/**
 * An idea split into cards by rules (src/lib/idea-split.ts): what each kind of sentence becomes, and what must hold for
 * any text at all. No database, no model.
 *
 *   npx tsx scripts/idea-split-check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  SPLIT_FORMATS,
  SPLIT_MAX_CHARS,
  carryEdits,
  draftOf,
  editOf,
  retype,
  savedState,
  headOn,
  clozeWords,
  editsOfStored,
  formatCard,
  missingOf,
  rowsOf,
  splitIdea,
  toggleBlank,
  type SplitCard,
  type SplitEdit,
} from "../src/lib/idea-split";
import { cleanEditContent, contentOfAddState } from "../src/lib/idea-edit";
import type { AddContentState } from "../src/lib/idea-handoff";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : ` | ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
}

/** A card in one line: "SHORT question => answer". */
function say(s: AddContentState): string {
  switch (s.type) {
    case "SHORT":
      return `SHORT ${s.shortQuestion} => ${s.shortAnswer}`;
    case "CLOZE":
      return `CLOZE ${s.clozeText}`;
    case "NUMERIC":
      return `NUMERIC ${s.numericPrompt} => ${s.numericValue} [${s.numericUnit}] ${s.numericTolerance}`;
    case "LIST":
      return `LIST ${s.listPrompt} => ${s.listItems.join(" | ")}`;
    case "ORDER":
      return `ORDER ${s.orderPrompt} => ${s.orderItems.join(" > ")}`;
    case "FORMULA":
      return `FORMULA ${s.formulaQuestion} => ${s.formulaAnswer}`;
    default:
      return s.type;
  }
}

// ── What each sentence becomes ─────────────────────────────────────────────
const EXAMPLES: [string, string[]][] = [
  // Sentence completion
  ["Insulin is made in the pancreas. It moves glucose out of the blood and into cells.", ["CLOZE Insulin is made in the {{pancreas}}.", "CLOZE Insulin moves {{glucose}} out of the blood and into cells."]],
  ["When interest rates rise, bond prices fall.", ["CLOZE When interest rates rise, bond prices {{fall}}."]],
  ["The French Revolution began in 1789.", ["CLOZE The French Revolution began in {{1789}}."]],
  ["World War 2 ended on 2 September 1945.", ["CLOZE World War 2 ended on {{2 September 1945}}."]],
  ["Water freezes at 0 °C and boils at 100 °C.", ["CLOZE Water freezes at {{0 °C}} and boils at {{100 °C}}."]],
  ["The RBA targets inflation of 2 to 3 percent.", ["CLOZE The RBA targets inflation of {{2 to 3 percent}}."]],
  ["Never risk more than 1% of your account on one trade.", ["CLOZE Never risk more than {{1%}} of your account on one trade."]],
  ["The rule of 72 says money doubles in 72 / rate years.", ["CLOZE The rule of 72 says money doubles in 72 / rate {{years}}."]],
  ["The heart pumps blood; the lungs exchange oxygen.", ["CLOZE The heart pumps {{blood}}", "CLOZE The lungs exchange {{oxygen}}."]],
  ["TIL octopuses have three hearts", ["CLOZE Octopuses have {{three hearts}}"]],
  ["The {{mitochondria}} make ATP", ["CLOZE The {{mitochondria}} make ATP"]],
  ["The **mitochondria** make ATP", ["CLOZE The {{mitochondria}} make ATP"]],
  ["Yaks graze on lichen.", ["CLOZE Yaks graze on {{lichen}}."]],
  ["The derivative of sin(x) is cos(x).", ["CLOZE The derivative of sin(x) is {{cos(x)}}."]],
  ['Warren Buffett said "be fearful when others are greedy".', ['CLOZE Warren Buffett said "be fearful when others are {{greedy}}".']],
  ["Dr. Einstein said light is a particle. Vitamin C is found in oranges. It prevents scurvy.", ["CLOZE Dr. Einstein said light is a {{particle}}.", "CLOZE Vitamin C is found in {{oranges}}.", "CLOZE Vitamin C prevents {{scurvy}}."]],
  ["The mean is sensitive to outliers but the median is not.", ["CLOZE The mean is {{sensitive}} to outliers but the median is not."]],
  ["In Python, a list is mutable but a tuple is immutable.", ["CLOZE In Python, a list is {{mutable}} but a tuple is immutable."]],
  // Question and answer
  ["Inflation is a general rise in prices over time.", ["SHORT What is inflation? => A general rise in prices over time"]],
  ["The capital of France is Paris.", ["SHORT What is the capital of France? => Paris"]],
  ["The author of Hamlet is William Shakespeare.", ["SHORT Who is the author of Hamlet? => William Shakespeare"]],
  ["Marie Curie was a physicist who discovered radium.", ["SHORT Who was Marie Curie? => A physicist who discovered radium"]],
  ["ATP stands for adenosine triphosphate.", ["SHORT What does ATP stand for? => Adenosine triphosphate"]],
  ["The process by which plants make food is called photosynthesis.", ["SHORT What is the process by which plants make food called? => Photosynthesis"]],
  ["Osmosis - the movement of water across a membrane", ["SHORT What is osmosis? => The movement of water across a membrane"]],
  ["Stocks are shares of ownership in a company. They pay dividends.", ["SHORT What are stocks? => Shares of ownership in a company", "CLOZE Stocks pay {{dividends}}."]],
  ["The sky is blue because air scatters blue light more than red.", ["SHORT Why is the sky blue? => Air scatters blue light more than red"]],
  ["Bond prices fall when interest rates rise because new bonds pay more.", ["SHORT Why do bond prices fall when interest rates rise? => New bonds pay more"]],
  ["why do bonds fall :: rates rise", ["SHORT Why do bonds fall? => Rates rise"]],
  ["Why do bonds fall? Because new ones pay more.", ["SHORT Why do bonds fall? => Because new ones pay more"]],
  ["Q: What is the powerhouse of the cell?\nA: The mitochondria\nQ: Name the noble gases\nA: helium, neon, argon", ["SHORT What is the powerhouse of the cell? => The mitochondria", "LIST Name the noble gases => helium | neon | argon"]],
  // A number
  ["The speed of light is about 300,000 km/s.", ["NUMERIC What is the speed of light? => 300,000 [km/s] 15000"]],
  ["What is the boiling point of water? 100 °C", ["NUMERIC What is the boiling point of water? => 100 [°C] 0"]],
  ["I learned that the Great Wall of China is about 21,000 km long.", ["NUMERIC How long is the Great Wall of China? => 21,000 [km] 1100"]],
  ["π = 3.14159", ["NUMERIC What is π? => 3.14159 [] 0"]],
  // A list
  ["The three states of matter are solid, liquid and gas.", ["LIST What are the three states of matter? => solid | liquid | gas"]],
  ["Helium, neon and argon are noble gases.", ["LIST Name 3 noble gases => Helium | Neon | Argon"]],
  ["DNA has four bases: adenine, thymine, guanine and cytosine.", ["LIST DNA has four bases. Name them => adenine | thymine | guanine | cytosine"]],
  ["Noble gases:\n- helium\n- neon\n- argon", ["LIST What are the noble gases? => helium | neon | argon"]],
  ["What are the primary colours?\n- red\n- yellow\n- blue", ["LIST What are the primary colours? => red | yellow | blue"]],
  // Steps
  ["Steps to change a tyre:\n1. Loosen the nuts\n2. Jack up the car\n3. Swap the wheel", ["ORDER Put in order: steps to change a tyre => Loosen the nuts > Jack up the car > Swap the wheel"]],
  ["To reset the router, first unplug it, then wait 30 seconds, and finally plug it back in.", ["ORDER Put in order: reset the router => Unplug it > Wait 30 seconds > Plug it back in"]],
  ["First, preheat the oven. Then mix the flour and sugar. Finally, bake for 20 minutes.", ["ORDER Put these steps in order => Preheat the oven > Mix the flour and sugar > Bake for 20 minutes"]],
  ["glucose → pyruvate → acetyl-CoA", ["ORDER Put these in order => Glucose > Pyruvate > acetyl-CoA"]],
  ["Mitosis has four stages: prophase, metaphase, anaphase, telophase.", ["ORDER Mitosis has four stages. Put them in order => Prophase > Metaphase > Anaphase > Telophase"]],
  // A formula
  ["Speed: v = d / t", ["FORMULA What is the formula for speed? => v = d / t"]],
  ["Newton's second law: F = ma", ["FORMULA What is the formula for Newton's second law? => F = ma"]],
  ["The area of a circle is πr².", ["FORMULA What is the area of a circle? => πr²"]],
  ["net profit = total revenue - total cost", ["CLOZE Net profit = {{total revenue - total cost}}"]],
  // Only the user can finish these
  ["compound interest", ["SHORT What is compound interest? => "]],
  ["Compound interest. The yield curve.", ["SHORT What is compound interest? => ", "SHORT What is the yield curve? => "]],
  ["Mercury, Venus, Earth, Mars", ["LIST  => Mercury | Venus | Earth | Mars"]],
  // A heading over lines
  ["Risk management\nCut losses early.\nPosition size is the risk divided by the stop distance.", ["CLOZE Cut {{losses}} early.", "SHORT What is position size? => The risk divided by the stop distance"]],
  // Bullets that are sentences
  ["Key terms:\n- Volatility: how much prices swing\n- Liquidity: how fast something sells", ["SHORT What is volatility? => How much prices swing", "SHORT What is liquidity? => How fast something sells"]],
  // A stack of short lines: each is a fact, none a heading
  ["squat 3x5\nbench 3x5\nrow 3x8", ["CLOZE Squat {{3x5}}", "CLOZE Bench {{3x5}}", "CLOZE Row {{3x8}}"]],
  ["Week 1\nThe heart pumps blood.", ["CLOZE The heart pumps {{blood}}."]],
  // "It" is named only when it can be one thing
  ["Napoleon invaded Russia in 1812. It was a disaster. It cost 400,000 men.", ["CLOZE Napoleon invaded Russia in {{1812}}.", "CLOZE Napoleon invaded Russia in 1812. It was a {{disaster}}.", "CLOZE Napoleon invaded Russia in 1812. It was a disaster. It cost {{400,000}} men."]],
  ["Fleming discovered penicillin in 1928. It kills bacteria.", ["CLOZE Fleming discovered penicillin in {{1928}}.", "CLOZE Fleming discovered penicillin in 1928. It kills {{bacteria}}."]],
  // Code and maths keep their brackets
  ["arr[0] is the first element", ["SHORT What is arr[0]? => The first element"]],
  ["Merge sort is O(n log n)", ["CLOZE Merge sort is {{O(n log n)}}"]],
  ["Glucose is a sugar.[12] The liver stores glycogen.[3][4]", ["SHORT What is glucose? => A sugar", "CLOZE The liver stores {{glycogen}}."]],
  // One phrase with commas in it is a definition
  ["EBITDA: earnings before interest, taxes, depreciation and amortization", ["SHORT What is EBITDA? => Earnings before interest, taxes, depreciation and amortization"]],
  ["Sepsis: infection plus low blood pressure, high lactate and organ failure", ["SHORT What is sepsis? => Infection plus low blood pressure, high lactate and organ failure"]],
  ["Macros: protein, fat, carbs", ["LIST What are the macros? => protein | fat | carbs"]],
  // A sequence only when the thing listed is one
  ["Order types:\n- market\n- limit\n- stop", ["LIST What are the order types? => market | limit | stop"]],
  ["Side effects of the procedure: bleeding, infection, pain", ["LIST What are the side effects of the procedure? => bleeding | infection | pain"]],
  // "=" between words, and inside a sentence
  ["hola = hello", ["CLOZE Hola = {{hello}}"]],
  ["PE = mgh", ["FORMULA What does PE equal? => PE = mgh"]],
  ["y = mx + b is the equation of a line", ["SHORT What is y = mx + b? => The equation of a line"]],
  ["The empire fell because of inflation", ["SHORT Why: the empire fell? => Inflation"]],
  // The fact is hidden, not a part of its name or an empty word
  ["Omega 3 lowers triglycerides", ["CLOZE Omega 3 lowers {{triglycerides}}"]],
  ["The Calvin cycle makes glucose", ["CLOZE The Calvin cycle makes {{glucose}}"]],
  ["Osmosis takes place across a membrane", ["CLOZE Osmosis takes place across a {{membrane}}"]],
  ["Sleep 7 to 9 hours a night", ["CLOZE Sleep {{7 to 9 hours}} a night"]],
  ["What is osmosis?Water moves to the salty side", ["SHORT What is osmosis? => Water moves to the salty side"]],
  // Who "he" is, only a heading says for sure
  ["Insulin was discovered by Frederick Banting in 1921. He won the Nobel Prize two years later.", ["CLOZE Insulin was discovered by Frederick Banting in {{1921}}.", "CLOZE Insulin was discovered by Frederick Banting in 1921. He won the {{Nobel Prize}} two years later."]],
  ["Sigmund Freud\nHe founded psychoanalysis in 1896. He died in London in 1939.", ["CLOZE Sigmund Freud founded psychoanalysis in {{1896}}.", "CLOZE Sigmund Freud founded psychoanalysis in 1896. He died in London in {{1939}}."]],
  ["The franc was replaced by the euro in 2002. It is used in 20 countries.", ["CLOZE The franc was replaced by the euro in {{2002}}.", "CLOZE The franc was replaced by the euro in 2002. It is used in {{20}} countries."]],
  // A question without its mark
  ["what is osmosis", ["SHORT What is osmosis? => "]],
  ["who discovered penicillin\nAlexander Fleming", ["SHORT Who discovered penicillin? => Alexander Fleming"]],
  ["how many bones are in the body\n206", ["NUMERIC How many bones are in the body? => 206 [] 0"]],
  // When and where are not the thing itself
  ["In 1969, Neil Armstrong and Buzz Aldrin were the first people on the moon.", ["CLOZE In {{1969}}, Neil Armstrong and Buzz Aldrin were the first people on the moon."]],
  ["At sea level the boiling point of water is 100 °C.", ["CLOZE At sea level the boiling point of water is {{100 °C}}."]],
  // Bullets under bullets
  ["Asset classes\n- Equities\n  - growth\n  - value\n- Bonds\n  - government\n  - corporate", ["LIST What are the asset classes? => Equities | Bonds", "LIST What are the equities? => growth | value", "LIST What are the bonds? => government | corporate"]],
  ["How to make pancakes\n1. Mix the dry stuff\n   - flour\n   - sugar\n2. Add the wet stuff\n3. Fry", ["ORDER Put in order: how to make pancakes => Mix the dry stuff (flour, sugar) > Add the wet stuff > Fry"]],
  // Something said about a thing is not what it is
  ["Rome: founded in 753 BC", ["CLOZE Rome: founded in {{753 BC}}"]],
  ["Germany: capital is Berlin", ["CLOZE Germany: capital is {{Berlin}}"]],
  ["Vodka is 40% alcohol", ["CLOZE Vodka is {{40%}} alcohol"]],
  ["Volatility: how much prices swing", ["SHORT What is volatility? => How much prices swing"]],
  ["Mitosis: a cell divides into two", ["SHORT What is mitosis? => A cell divides into two"]],
  ["Add garlic last because it burns fast", ["SHORT Why: add garlic last? => It burns fast"]],
  ["The Titanic sank not because of its speed but because of an iceberg", ["CLOZE The Titanic sank not because of its {{speed}} but because of an iceberg"]],
  ["Warning signs: weight loss, night sweats, fever", ["LIST What are the warning signs? => weight loss | night sweats | fever"]],
  // Nothing typed goes missing
  ["- milk\n- eggs\n- flour\n\n- hammer\n- nails\n- saw", ["LIST  => milk | eggs | flour", "LIST  => hammer | nails | saw"]],
  ["Why do cells divide?\n- They grow until the membrane cannot feed them.\n- They replace dead ones.", ["SHORT Why do cells divide? => They grow until the membrane cannot feed them.\nThey replace dead ones."]],
  ["PV = nRT (only for an ideal gas at low pressure)", ["FORMULA What does PV equal? => PV = nRT"]],
  // Two headings: each card says which it is about
  ["France\nCapital: Paris\n\nJapan\nCapital: Tokyo", ["SHORT France: What is Capital? => Paris", "SHORT Japan: What is Capital? => Tokyo"]],
  ["Japan\nTipping is rude.\n\nItaly\nTipping is optional.", ["CLOZE Japan: Tipping is {{rude}}.", "CLOZE Italy: Tipping is {{optional}}."]],
  ["# Mitosis\nProduces two identical cells.\n# Meiosis\nMeiosis produces four different cells.", ["CLOZE Mitosis: Produces {{two}} identical cells.", "CLOZE Meiosis produces {{four different cells}}."]],
  // A comparison, a "no" for all of them and an exception are not lists
  ["A cat has four legs, a spider has eight and an ant has six.", ["CLOZE A cat has {{four legs}}, a spider has eight and an ant has six."]],
  ["A virus has no nucleus, cytoplasm or ribosomes.", ["CLOZE A virus has no {{nucleus}}, cytoplasm or ribosomes."]],
  ["A virus has no nucleus, no cytoplasm and no ribosomes.", ["LIST What does a virus have? => no nucleus | no cytoplasm | no ribosomes"]],
  ["Prokaryotes: no nucleus, mitochondria or ER", ["SHORT What are prokaryotes? => No nucleus, mitochondria or ER"]],
  ["Tomatoes, beans and peppers are not root vegetables.", ["CLOZE Tomatoes, beans and peppers are not {{root vegetables}}."]],
  ["Mammals have hair, except whales, dolphins and porpoises.", ["CLOZE Mammals have {{hair}}, except whales, dolphins and porpoises."]],
  // "Q." and "A."
  ["Q. Who painted the Night Watch?\nA. Rembrandt\nQ. Who painted Guernica?\nA. Picasso", ["SHORT Who painted the Night Watch? => Rembrandt", "SHORT Who painted Guernica? => Picasso"]],
  ["what causes tides\nthe moon's gravity", ["SHORT What causes tides? => The moon's gravity"]],
  ["which planet has the most moons\nSaturn", ["SHORT Which planet has the most moons? => Saturn"]],
  ["how often should I change the oil\nevery 10,000 km", ["SHORT How often should I change the oil? => Every 10,000 km"]],
  ["What goes up must come down", ["CLOZE What goes up must {{come}} down"]],
  ["Bond prices fall when rates rise. what is compound interest", ["CLOZE Bond prices {{fall}} when rates rise.", "SHORT What is compound interest? => "]],
  // A fact over its details
  ["v = d/t where:\n- v is the velocity in m/s\n- d is the distance in m", ["FORMULA What does v equal? => v = d/t", "SHORT What is v? => The velocity in m/s", "SHORT What is d? => The distance in m"]],
  ["Rome fell in 476 AD\n- The army was overstretched.\n- Taxes were too high.", ["CLOZE Rome fell in {{476 AD}}", "CLOZE The army was {{overstretched}}.", "CLOZE Taxes were too {{high}}."]],
  ["squat, bench, deadlift\nTrain three times a week.", ["LIST  => squat | bench | deadlift", "CLOZE Train {{three times}} a week."]],
  // A heading ends with its paragraph, unless it is marked
  ["Vitamin D\nComes from sunlight.\n\nVitamin K\nComes from leafy greens.\n\nOmega 3\nComes from oily fish.", ["CLOZE Vitamin D: Comes from {{sunlight}}.", "CLOZE Vitamin K: Comes from {{leafy greens}}.", "CLOZE Omega {{3}}", "CLOZE Comes from {{oily fish}}."]],
  ["Paris\n- The Louvre is the largest museum.\n\nLondon\n- The British Museum is free.\n\nRome fell in 476 AD\n- The army was overstretched.", ["SHORT Paris: What is the Louvre? => The largest museum", "CLOZE London: The British Museum is {{free}}.", "CLOZE Rome fell in {{476 AD}}", "CLOZE The army was {{overstretched}}."]],
  ["UK\nCapital: London", ["SHORT UK: What is Capital? => London"]],
  ["The causes of World War 2\nGermany invaded Poland.", ["CLOZE The causes of World War 2: Germany invaded {{Poland}}."]],
  ["Nokia\nCountry: Finland\nSamsung\nCountry: Korea\niPhone 15\nCountry: USA", ["SHORT Nokia: What is Country? => Finland", "SHORT Samsung: What is Country? => Korea", "CLOZE iPhone {{15}}", "SHORT What is Country? => USA"]],
  // Never in front of its own answer
  ["Enzyme basics\nReactions are sped up by enzymes.\n\nHormone basics\nSignals are carried by hormones.", ["CLOZE Reactions are sped up by {{enzymes}}.", "CLOZE Signals are carried by {{hormones}}."]],
  ["# The 1929 crash\nYear: 1929\n\n# The 2008 crash\nYear: 2008", ["NUMERIC Year: how much? => 1929 [] 0", "NUMERIC Year: how much? => 2008 [] 0"]],
  ["Insulin facts\nThe pancreas makes insulin.\n\nGlucagon facts\nLow sugar triggers glucagon.", ["CLOZE The pancreas makes {{insulin}}.", "CLOZE Low sugar triggers {{glucagon}}."]],
  // They say something, they don't ask
  ["Which drug works depends on the patient\nAntibiotics kill bacteria", ["CLOZE Which drug works depends on the {{patient}}", "CLOZE Antibiotics kill {{bacteria}}"]],
  ["which gas do plants absorb\nCarbon dioxide", ["SHORT Which gas do plants absorb? => Carbon dioxide"]],
  // Any language gets a blank
  ["Lạm phát là sự tăng giá chung theo thời gian.", ["CLOZE Lạm phát là sự tăng giá chung {{theo thời gian}}."]],
];
for (const [text, want] of EXAMPLES) {
  const got = splitIdea(text).cards.map((c) => say(savedState(c)));
  check(`example: ${text.replace(/\n/g, " / ")}`, JSON.stringify(got) === JSON.stringify(want), got);
}

// ── What the text is about ─────────────────────────────────────────────────
for (const [text, want] of [
  ["Insulin is made in the pancreas.", "Insulin"],
  ["Risk management\nCut losses early.", "Risk management"],
  ["The five stages of grief are denial, anger, bargaining, depression and acceptance.", "Grief"],
  ["Steps to change a tyre:\n- Loosen the nuts\n- Jack up the car", "Change a tyre"],
  ["What are the primary colours?\n- red\n- yellow", null],
  ["Walking for 25 minutes raises mood for about two hours", "Walking"],
  ["Sleep under 6 hours raises blood sugar", "Sleep"],
  ["World War 2 ended in 1945", "World War 2"],
] as const) check(`topic: ${text.replace(/\n/g, " / ")}`, splitIdea(text).topic === want, splitIdea(text).topic);

// ── What must hold for any text ────────────────────────────────────────────
const plain = (s: string) => s.toLowerCase().replace(/\{\{|\}\}|\*\*/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const texts = [
  ...EXAMPLES.map(([t]) => t),
  EXAMPLES.map(([t]) => t).join("\n\n").slice(0, SPLIT_MAX_CHARS),
  "", " ", "\n\n\n", "?", "...", "{{", "}}{{", "{{}}", "**", "::", "a :: b", "- ", "-\n-\n-", "1.", "=", "a = ", " = b", "→ → →", "|", "[a, b]", "What is | ? a | b", "“”", "🙂", "🙂 🙂 🙂", "a".repeat(5000), "word ".repeat(1500), "\u0000\u0007", "((((", "x=".repeat(500), "https://example.com/a", "It. They. This.", "A Python dict is written {key: value}", "useEffect(() => {}, []) runs once on mount", "{a} {b} {c}", "{{{x}}}", "In Python, use a[0] to read the first item and a[10] for the eleventh.", "Heap insert takes O(log n) time", "f(g(x)) is (a (b) c)", "is is is is", "are, are, and are",
];
// Every example cut short at several places: what the box holds while it is being typed.
const typing = EXAMPLES.flatMap(([t]) => [0.2, 0.45, 0.7, 0.9].map((f) => t.slice(0, Math.floor(t.length * f))));
const broken: string[] = [];
const t0 = performance.now();
for (const text of [...texts, ...typing]) {
  try {
    const r = splitIdea(text);
    if (new Set(r.cards.map((c) => c.key)).size !== r.cards.length) broken.push(`two cards share a key: ${text.slice(0, 60)}`);
    for (const c of r.cards) {
      const content = contentOfAddState(savedState(c));
      if ((content === null) !== (missingOf(c.state) !== null)) broken.push(`ready and missing disagree: ${say(c.state)}`);
      if (content && !cleanEditContent(content).ok) broken.push(`the server would refuse: ${say(c.state)}`);
      if (!(SPLIT_FORMATS as readonly string[]).includes(c.state.type)) broken.push(`a format rules can't write: ${say(c.state)}`);
      // A cloze adds no word of its own.
      if (c.state.type === "CLOZE") {
        const said = plain(text);
        const own = plain(c.state.clozeText).split(" ").filter((w) => w && !said.includes(w));
        if (own.length > 0) broken.push(`words nobody wrote (${own.join(", ")}): ${say(c.state)}`);
        if (!/[^\s\p{P}]/u.test(c.state.clozeText.replace(/\{\{[^}]*\}\}/g, ""))) broken.push(`nothing left to go by: ${say(c.state)}`);
      }
      for (const to of SPLIT_FORMATS) formatCard(c, c.state, to);
    }
  } catch (e) {
    broken.push(`threw on ${JSON.stringify(text.slice(0, 60))}: ${e instanceof Error ? e.message : e}`);
  }
}
const ms = performance.now() - t0;
check(`any text: ${texts.length + typing.length} texts, none throws, makes a card the server refuses, or adds words`, broken.length === 0, broken.slice(0, 8).join(" ;; "));
const longest = "Insulin is made in the pancreas. ".repeat(20) + EXAMPLES.map(([t]) => t).join("\n").slice(0, 3300);
const t1 = performance.now();
splitIdea(longest);
const one = performance.now() - t1;
check("fast enough for every keystroke: 4,000 characters under 150 ms", one < 150, `${one.toFixed(0)} ms (all ${ms.toFixed(0)} ms)`);
{
  // Every word typed is on a card, left over, or the heading of a card: a save clears the rest of the box.
  const lost: string[] = [];
  const stacks = ["perro dog\ngato cat\ncasa house", "perro dog\ngato cat\nLos perros son grandes", "HTTP 200 success\nHTTP 404 not found\nHTTP 500 server error", "1492 Columbus in America\n1517 Luther's theses\n1789 French Revolution", "Good article\nhttps://example.com/a", "# Empty\n# Also empty"];
  for (const text of [...stacks, ...EXAMPLES.map(([t]) => t)]) {
    const r = splitIdea(text);
    const kept = plain([...r.cards.flatMap((c) => [c.source, ...Object.values(savedState(c)).flat().map(String)]), ...draftOf(text, []).left, draftOf(text, []).topic ?? ""].join(" ")).split(" ");
    for (const line of text.replace(/\[\d+\]|^\d\. /gm, "").split("\n")) if (plain(line) && !plain(line).split(" ").every((w) => kept.includes(w)) && !(r.cards.length > 0 && line === text.split("\n")[0] && /^(?:Risk management|Week 1|Key terms:|v = d\/t where:)$/.test(line))) lost.push(`${line} (of ${text.slice(0, 40)})`);
  }
  check("no line is lost: each is on a card, left over, or a heading with cards under it", lost.length === 0, lost.join(" ;; "));
}
check("a bare link is left over, never a card", splitIdea("https://example.com/a").cards.length === 0 && splitIdea("https://example.com/a").left.length === 1);
check("the same sentence twice is one card", splitIdea("Aspirin thins blood. Aspirin thins blood.").cards.length === 1);
check("an answer with | or [ ] means just those characters", contentOfAddState(splitIdea("What is a pipe :: the | sign").cards[0].state) !== null && contentOfAddState(splitIdea("What is a list :: [a, b]").cards[0].state) !== null);

// ── Tap a word ─────────────────────────────────────────────────────────────
{
  const at = (t: string, word: string) => clozeWords(t).findIndex((w) => w.text === word);
  const s = "Insulin moves {{glucose}} out of the blood.";
  check("tap: a hidden word shows again", toggleBlank(s, at(s, "glucose")) === "Insulin moves glucose out of the blood.", toggleBlank(s, at(s, "glucose")));
  check("tap: another word gets its own blank", toggleBlank(s, at(s, "blood")) === "Insulin moves {{glucose}} out of the {{blood}}.", toggleBlank(s, at(s, "blood")));
  check("tap: the word beside a blank joins it", toggleBlank(s, at(s, "moves")) === "Insulin {{moves glucose}} out of the blood.", toggleBlank(s, at(s, "moves")));
  const three = "A {{b c d}} e";
  check("tap: out of the middle leaves a blank on each side", toggleBlank(three, at(three, "c")) === "A {{b}} c {{d}} e", toggleBlank(three, at(three, "c")));
  const comma = "We mine {{gold}}, silver and tin.";
  check("tap: never joined over a comma", toggleBlank(comma, at(comma, "silver")) === "We mine {{gold}}, {{silver}} and tin.", toggleBlank(comma, at(comma, "silver")));
  const odd = EXAMPLES.flatMap(([t]) => splitIdea(t).cards).filter((c) => c.state.type === "CLOZE").flatMap((c) => {
    const text = c.state.clozeText;
    if (clozeWords(text).map((w) => w.lead + w.text + w.tail).join("") !== text.replace(/\{\{|\}\}/g, "")) return [`words lost: ${text}`];
    return clozeWords(text).flatMap((_, i) => {
      const next = toggleBlank(text, i);
      const same = next.replace(/\{\{|\}\}/g, "") === text.replace(/\{\{|\}\}/g, "");
      return same && !/\{\{\s*\}\}|\{\{[^}]*\{\{/.test(next) ? [] : [`${text} @${i} -> ${next}`];
    });
  });
  check("tap: any word of any example, and the sentence itself never changes", odd.length === 0, odd.slice(0, 5).join(" ;; "));
}

// ── Another format ─────────────────────────────────────────────────────────
{
  const [c] = splitIdea("Insulin is made in the pancreas.").cards;
  check("format: a blank becomes a question about it", say(formatCard(c, c.state, "SHORT")) === "SHORT Insulin is made in the what? => Pancreas", say(formatCard(c, c.state, "SHORT")));
  const [d] = splitIdea("The capital of France is Paris.").cards;
  const cloze = formatCard(d, d.state, "CLOZE");
  check("format: a question becomes the sentence it came from, blanked", say(cloze) === "CLOZE The capital of France is {{Paris}}.", say(cloze));
  check("format: and back, with nothing typed lost", say(formatCard(d, cloze, "SHORT")) === say(d.state), say(formatCard(d, cloze, "SHORT")));
  const [y] = splitIdea("The French Revolution began in 1789.").cards;
  check("format: a blanked number becomes a number", say(formatCard(y, y.state, "NUMERIC")) === "NUMERIC The French Revolution began in what? => 1789 [] 0", say(formatCard(y, y.state, "NUMERIC")));
}

// ── The user's changes stay while the text changes ─────────────────────────
{
  const cardsOf = (t: string) => splitIdea(t).cards;
  const one = cardsOf("Insulin is made in the pancreas. Aspirin thins blood.");
  const mine = { ...one[0].state, clozeText: "{{Insulin}} is made in the pancreas." };
  const edits: SplitEdit[] = [
    editOf(rowsOf(one, [])[0], mine),
    editOf(rowsOf(one, [])[1], null),
  ];
  const typed = (t: string, e: SplitEdit[] = edits) => {
    const cards: SplitCard[] = cardsOf(t);
    const next = carryEdits(e, cards);
    return { next, rows: rowsOf(cards, next).map((r) => say(r.state)) };
  };
  const more = typed("Insulin is made in the pancreas. Aspirin thins blood. Gold is heavy.");
  check("changes: more text leaves an edited card edited and a removed one removed", more.rows.join() === ["CLOZE {{Insulin}} is made in the pancreas.", "CLOZE Gold is {{heavy}}."].join(), more.rows);
  const reworded = typed("Insulin is made inside the pancreas. Aspirin thins blood.");
  check("changes: its sentence reworded, the edit follows it", reworded.rows.length === 1 && reworded.rows[0] === "CLOZE {{Insulin}} is made inside the pancreas.", reworded.rows);
  const gone = typed("Gold is heavy.");
  check("changes: its sentence deleted, an edited card stays (it holds work), a removed one is over", gone.rows.join() === ["CLOZE Gold is {{heavy}}.", "CLOZE {{Insulin}} is made in the pancreas."].join() && gone.next.length === 1 && gone.next[0].at === null, gone);
  /** Typed a letter at a time, as it is on the page. */
  const type = (text: string, e: SplitEdit[], more: string) => {
    for (const ch of more) [text, e] = [text + ch, retype(e, text, text + ch)];
    return { text, edits: e, ...draftOf(text, e) };
  };
  const change = (text: string, i: number, f: (s: AddContentState) => AddContentState | null, e: SplitEdit[] = []) => {
    const row = draftOf(text, e).rows[i];
    return [...e.filter((x) => x.id !== row.id), editOf(row, f(row.state))];
  };
  const osmosis = type("Osmosis moves water", change("Osmosis moves water", 0, (s) => ({ ...s, clozeText: "{{Osmosis}} moves water" })), " across a membrane towards the saltier side. Gold is heavy.");
  check("changes: words typed on join a card whose blanks were tapped", osmosis.rows.map((r) => say(r.state)).join() === "CLOZE {{Osmosis}} moves water across a membrane towards the saltier side.,CLOZE Gold is {{heavy}}." && osmosis.left.length === 0, [osmosis.rows.map((r) => say(r.state)), osmosis.left]);
  const entropy = type("What is entropy?", change("What is entropy?", 0, (s) => ({ ...s, shortAnswer: "A measure of disorder" })), "\nParis is the capital of France.");
  check("changes: a question answered on its card doesn't take the next line too", entropy.rows.length === 2 && say(entropy.rows[0].state) === "SHORT What is entropy? => A measure of disorder" && /Paris/.test(say(entropy.rows[1].state)), entropy.rows.map((r) => say(r.state)));
  const removed = type("What is entropy?", change("What is entropy?", 0, () => null), " Paris is the capital of France.");
  check("changes: nor does one that was removed", removed.rows.length === 1 && /Paris/.test(say(removed.rows[0].state)), removed.rows.map((r) => say(r.state)));
  const answer = type("The capital of France is Paris", change("The capital of France is Paris", 0, (s) => ({ ...s, shortAnswer: "Paris, on the Seine" })), " since 987");
  check("changes: words a changed card doesn't hold are left over, not lost", answer.rows.length === 1 && answer.left.join() === "since 987", [answer.rows.map((r) => say(r.state)), answer.left]);
  const two = "Insulin lowers blood sugar after a meal.\nGlucagon makes the liver release glucose.";
  const tapped = change(two, 0, (s) => ({ ...s, clozeText: "{{Insulin}} lowers blood sugar after a meal." }));
  const cut = retype(tapped, two, two.split("\n")[1]);
  const pasted = two.split("\n").reverse().join("\n");
  const after = draftOf(pasted, retype(cut, two.split("\n")[1], pasted));
  check("changes: cut and pasted back, a changed sentence is one card, still changed", after.rows.length === 2 && new Set(after.rows.map((r) => r.id)).size === 2 && say(after.rows[1].state) === "CLOZE {{Insulin}} lowers blood sugar after a meal.", after.rows.map((r) => [r.id, say(r.state)]));
  const caps = "The capital of France is Paris.\nThe capital of Spain is Madrid.";
  for (const [what, f] of [["removed", () => null], ["changed", (s: AddContentState) => ({ ...s, shortAnswer: "Paris!" })]] as const) {
    const spain = draftOf(caps.split("\n")[1], retype(change(caps, 0, f), caps, caps.split("\n")[1]));
    check(`changes: a ${what} sentence deleted leaves the one like it alone`, spain.rows.some((r) => say(r.state) === "SHORT What is the capital of Spain? => Madrid"), spain.rows.map((r) => say(r.state)));
  }
  check("changes: the words in brackets after a formula are left over", splitIdea("PV = nRT (only for an ideal gas at low pressure)").left.join() === "only for an ideal gas at low pressure");
  {
    // A new sentence typed in front of one that was removed, answered or tapped.
    const front = (text: string, e: SplitEdit[], more: string) => {
      let t = text;
      [...more].forEach((ch, i) => {
        const next = t.slice(0, i) + ch + t.slice(i);
        [t, e] = [next, retype(e, t, next)];
      });
      return draftOf(t, e).rows.map((r) => say(r.state));
    };
    const c = "Vitamin C prevents scurvy.";
    const gone2 = front(c, change(c, 0, () => null), "Insulin lowers blood sugar after a meal.\n");
    check("changes: typed in front of a removed card, the new sentence gets its card and the old stays removed", gone2.length === 1 && /Insulin/.test(gone2[0]), gone2);
    const tapped2 = front(c, change(c, 0, (s) => ({ ...s, clozeText: "Vitamin {{C}} prevents scurvy." })), "Insulin lowers blood sugar after a meal. ");
    check("changes: typed in front of a tapped card, it keeps its own words", tapped2.length === 2 && tapped2[1] === "CLOZE Vitamin {{C}} prevents scurvy.", tapped2);
  }
  {
    const t = "Napoleon invaded Russia in 1813.";
    const [card] = splitIdea(t).cards;
    const e = change(t, 0, (s) => formatCard(card, s, "SHORT"));
    const fixed = "Napoleon invaded Russia in 1812.";
    const view = draftOf(fixed, retype(retype(e, t, t.replace("1813.", "181.")), t.replace("1813.", "181."), fixed));
    check("changes: a fact put right in the text, but not on its changed card, is shown and kept", view.rows.length === 1 && view.left.join() === fixed, [view.rows.map((r) => say(r.state)), view.left]);
  }
  {
    /** Typed over what is there, one letter at a time. */
    const typed = (t: string, e: SplitEdit[], old: string, now: string): [string, SplitEdit[]] => {
      const at = t.indexOf(old);
      const go = (next: string) => {
        e = retype(e, t, next);
        t = next;
      };
      for (let i = old.length; i > 0; i--) go(t.slice(0, at + i - 1) + t.slice(at + i));
      [...now].forEach((ch, i) => go(t.slice(0, at + i) + ch + t.slice(at + i)));
      return [t, e];
    };
    const shown = (t: string, e: SplitEdit[]) => draftOf(t, e).rows.map((r) => say(savedState(r)));
    // A tapped word stays hidden when headings come and go around it.
    let t = "Insulin basics\nInsulin lowers blood sugar.\n";
    let e = change(t, 0, (s) => ({ ...s, clozeText: "{{Insulin}} lowers blood sugar." }));
    [t, e] = typed(t, e, "", "");
    const more = "\nGlucagon basics\nGlucagon raises blood sugar.";
    for (const ch of more) {
      e = retype(e, t, t + ch);
      t += ch;
    }
    check("headings: a second one leaves a tapped card as it was", shown(t, e)[0] === "CLOZE {{Insulin}} lowers blood sugar.", shown(t, e));
    // A heading put right is put right on a changed card.
    t = "Korea\nCapital: Seoul\n\nJapan\nCapital: Beijing";
    e = change(t, 1, (s) => ({ ...s, shortAnswer: "Beijing (Peking)" }));
    [t, e] = typed(t, e, "Japan", "China");
    check("headings: one put right is put right on a changed card", shown(t, e)[1] === "SHORT China: What is Capital? => Beijing (Peking)", shown(t, e));
    // The same line under two headings: a change stays with its own.
    t = "Aspirin\nDose: 5 mg\nTaken with food.\n\nWarfarin\nDose: 5 mg\nTaken with food.\nRisk: brain bleeding";
    e = change(t, 2, (s) => ({ ...s, numericValue: "7" }));
    [t, e] = typed(t, e, "Warfarin", "Heparin");
    const drugs = shown(t, e);
    check("headings: a changed card stays with its own heading", drugs[0].startsWith("NUMERIC Aspirin: Dose: how much? => 5") && drugs[2].startsWith("NUMERIC Heparin: Dose: how much? => 7"), drugs);
    t = t.replace("Heparin", "Warfarin");
    e = change(t, 1, () => null);
    [t, e] = typed(t, e, "\nTaken with food.", "");
    check("headings: a removed line deleted leaves the same line under the other", shown(t, e).some((x) => x.startsWith("CLOZE Warfarin: Taken")), shown(t, e));
    // Left out by hand, and kept with a card whose sentence is gone.
    const two = "Japan\nTipping is rude.\n\nItaly\nTipping is optional.";
    const [first] = draftOf(two, []).rows;
    check("headings: one can be left out", headOn(first) === "Japan" && shown(two, [editOf({ ...first, bare: true }, first.state)])[0] === "CLOZE Tipping is {{rude}}.");
    const alone = editsOfStored(JSON.parse(JSON.stringify([{ ...editOf(first, first.state), at: null }])));
    check("headings: a card left after a save keeps its heading", shown("", alone).join() === "CLOZE Japan: Tipping is {{rude}}.", shown("", alone));
  }
  {
    const choice = splitIdea("Q. Which is a mammal?\nA. Shark\nB. Whale").cards.map((c) => say(c.state));
    check("choices under a question are never taken as its answer", choice[0] === "SHORT Which is a mammal? => ", choice);
    const many = Array.from({ length: 240 }, (_, i) => `w${i} :: m${i}`).join("\n");
    const kept = draftOf(many, []).rows.map((r) => ({ ...editOf(r, r.state), at: null }));
    check("240 cards waiting are 240 when read back", kept.length === 240 && editsOfStored(JSON.parse(JSON.stringify(kept))).length === 240, kept.length);
    const open = `PV = nRT (${"only for an ideal gas at low pressure ".repeat(60)}`;
    const t0 = performance.now();
    draftOf(open, []);
    const ms = performance.now() - t0;
    check("an open bracket after a formula never holds up the page", ms < 200, ms);
  }
  {
    // Lines of every kind in any order, typed letter by letter now and then: every word is on a card, left over or the topic.
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const kinds = ["Zebra", "UK", "The causes of World War 2", "Quokka facts", "## Walrus", "Otters eat urchins.", "Rome fell in 476 AD", "v = d/t", "E = mc^2 (energy equals mass times light squared)", "squat, bench, deadlift", "- milk", "- eggs", "- Taxes were too high.", "- Aqueducts: carried water", "  - growth", "1. Boil water", "2. Add tea", "What is osmosis?", "who discovered penicillin", "Q. Who painted Guernica?", "A. Picasso", "perro :: dog", "Berlin: capital of Germany", "Bonds are loans. They pay interest.", "A virus has no nucleus, cytoplasm or ribosomes.", "https://example.com/insulin", "Benefits of regular walking:", "", ""];
    const words = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
    const small = new Set(["they", "or", "and", "of", "the", "in", "by", "is", "are", "it", "who", "what"]);
    const lost: string[] = [];
    let slowest = 0;
    for (let n = 0; n < 4000 && lost.length < 5; n++) {
      const text = Array.from({ length: 1 + rnd(7) }, () => kinds[rnd(kinds.length)]).join("\n");
      const t0 = performance.now();
      const v = draftOf(text, []);
      slowest = Math.max(slowest, performance.now() - t0);
      const on = new Set(words([...v.rows.map((r) => JSON.stringify(savedState(r)).replace(/\\n/g, " ")), ...v.left, v.topic ?? ""].join(" ")));
      // "They" is named again, so its word goes.
      const gone = words(text).filter((w) => !on.has(w) && !small.has(w));
      if (gone.length > 0) lost.push(`${gone.join(",")} <- ${text.replace(/\n/g, " / ")}`);
      if (new Set(v.rows.map((r) => r.id)).size !== v.rows.length) lost.push(`same id twice <- ${text}`);
    }
    check("4,000 mixed notes: no word goes missing and no two cards share an id", lost.length === 0, lost);
    check("none of them takes long", slowest < 200, slowest);
  }
  const back = editsOfStored(JSON.parse(JSON.stringify(edits)));
  check("changes: stored and read back they are the same; anything broken is left out", JSON.stringify(back) === JSON.stringify(edits) && editsOfStored([null, 3, { id: 1 }, { id: "x", at: null, source: "s", state: { type: "NOPE" } }]).length === 0 && editsOfStored("x").length === 0);
}

// ── No language model on this path ─────────────────────────────────────────
{
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");
  const engine = read("src/lib/idea-split.ts");
  check("no model: the rules import no Gemini client, server module or math library", !/from "[^"]*(?:gemini|prisma|idea-filing|mathjs|formula-equivalence|actions\/)[^"]*"/.test(engine) && !/\bfetch\(/.test(engine));
  const actions = read("src/app/actions/ideas.ts");
  const save = actions.slice(actions.indexOf("export async function saveIdeaCards"), actions.indexOf("export interface PreviewIdeaInput"));
  check("no model: saving the cards calls none (embeddings only)", save.length > 2000 && !/synthesize|analyzeCandidate|createNoveltyDomain|nameNewDomain|refillNodeDataLater|generate/i.test(save), save.length);
  check("no model: the core takes a userId and is not callable from the browser", /^async function saveIdeaCardsCore\(userId: string/m.test(actions) && !/export async function saveIdeaCardsCore/.test(actions));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
