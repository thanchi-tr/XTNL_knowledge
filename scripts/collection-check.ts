/**
 * The collection (src/lib/topics.ts, finds.ts, collection.ts): the 24 topics and their 192 objects, which topic a text is about,
 * the deeds, what a chest can hold and how often, what is won by doing, what the screens get, and 120 chests of three people.
 * Pure: no database, no clock.
 *
 *   npx tsx scripts/collection-check.ts               20 seeds a person
 *   npx tsx scripts/collection-check.ts --table 300   the table of section 8, for its comment
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WOOD_LOOKS } from "../src/components/reward/ChestArt";
import { honestyProblem } from "../src/lib/celebration-types";
import type { CollectFacts, Find, Finish, TopicId } from "../src/lib/collection-types";
import {
  ALWAYS_SAID, CLAIM_ORDER, MARKS, NO_TALLY, TREATS, WOODS, boostDue, chestShow, claimable, collectView, collectionView, crestArt, findState, goldWeeksOf, keepsakeDraft, lookOf, markWords, objectArt, showOf, stepShow, stepsDue, tallyOf, wonOf, wishAt, wishTopics,
  type ClaimInput, type CollectRow,
} from "../src/lib/collection";
import type { DaysInput } from "../src/lib/days";
import { FIND_WEIGHTS, drawFind, drawOther, findOdds, nextOf, oddsView, pickAt, stepFind, topicPool, type FindState } from "../src/lib/finds";
import { GOAL_THEMES } from "../src/lib/goal-plan";
import { addDays, type DayKey } from "../src/lib/life-day";
import type { ChestReceipt } from "../src/lib/momentum";
import { QUOTES } from "../src/lib/quotes-library";
import { STARTERS } from "../src/lib/starters";
import { DOING_AT, NEAR, NO_CHOICES, OBJECTS, TOPICS, TOPIC_IDS, cardTopic, fieldKnown, fieldTopicRow, goalTopic, goalTopicRow, objectById, objectsOf, rankNoOf, sessionTopic, taskTopic, topicOf, topicOfGoal } from "../src/lib/topics";
import { TRAPS, WEAK } from "../src/lib/topics-data";
import { BANDS, PEOPLE, summary, type SimSum } from "./_collection-sim";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
function eq(name: string, got: unknown, want: unknown): void {
  const [a, b] = [JSON.stringify(got), JSON.stringify(want)];
  check(name, a === b, `got ${a}, want ${b}`);
}

/** Stored in rows and receipts. Add at the end of a topic; never rename, move or remove one. */
const IDS = `
money: piggy-bank coin-purse gold-bars safe coin-stack coin-balance bull bear
business: briefcase price-tag counter-bell telephone megaphone cash-register shopfront container-ship
tech: mouse floppy-disk computer game-controller punched-card chip robot robot-arm
maths: abacus set-square protractor tower-of-hanoi die compasses trefoil-knot dodecahedron
science: conical-flask magnet burner pea-pod glass-prism microscope retort dna
space: rocket helmet globe ammonite saturn telescope observatory satellite
making: handsaw spanner pliers tape-measure trowel hand-plane anvil g-clamp
medicine: lungs molar mortar syringe thigh-bone stethoscope brain heart
mind: theatre-masks couch shape-board mirror tin-cans maze mapped-head face-vase
language: parrot sign-hand cassette dictionary card-ring headset rosetta-stone wax-phonograph
writing: quill scroll book-row spectacles card-cabinet nib typewriter press
history: gavel amphora column bronze-helmet ballot-box scales charter longship
art: paint-tube brush craft-knife desk-lamp swatches palette easel mannequin
music: tuning-fork metronome snare-drum microphone trumpet violin grand-piano harp
film: clapperboard film-reel film-roll aperture studio-light cine-camera twin-lens view-camera
cooking: whisk rolling-pin kettle-barbecue iron-pan steamer casserole-pot kitchen-scales chef-hat
strength: kettlebell dumbbell plate gripper belt rings globe-bar bench
running: boot stopwatch backpack bottle cap shoe track medal
sport: shuttlecock football whistle glove hoop skate racket trophy
nature: watering-can trowel wheelbarrow mushroom acorn beehive butterfly ginkgo
home: flat-iron clothes-peg claw-bath tap broom rocking-chair tall-clock wood-stove
places: suitcase binoculars plane balloon lighthouse camper-van steam-engine tall-ship
calm: candle hot-water-bottle stones wind-chime hammock sand-timer teapot bonsai
path: lantern campfire map signpost rucksack compass key ships-wheel`;
/** Names a person would type, by the topic they mean: three sets, each tried unseen before the words were mended. */
const NAMES_A = `
music: Learn guitar | Play three songs at an open mic | Practise: Hold a chord change for one minute | Piano scales | Dance class | Singing lesson | Song for the wedding
language: Learn Italian for our trip to Rome | Speak Vietnamese with my grandmother | Sign language
running: Run a half marathon | Couch to 5k | Walk 20 minutes | Walk the dog | Go for a run | Morning run
strength: Lose 8 kg | Build muscle | Bench press 100 kg | Gym | Leg day | Set up a home gym
money: Pass the CFA level 1 | Start a hedge fund | Understand how hedge funds work | Read a balance sheet | Pay rent | Do my tax return | Save for a house deposit | Pay the electricity bill | Invest in ETFs | Economics | Options trading | Derivatives pricing | Portfolio construction | Accounting basics | Corporate finance | Financial modelling in Excel | Pay back Tom | Bank appointment | Water bill | Return shares form to HR
tech: Learn to code in Python | Build an app | Learn machine learning | Fix the login bug | Set up the new phone | Data structures and algorithms | React hooks | Clean up the code | Cell phone plan | Camera for the front door | Write unit tests | Language model fine-tuning | Computer science | Master Excel
maths: Linear algebra | Probability and statistics | Game theory
science: Quantum mechanics | Organic chemistry | Cell biology | Power plant tour
space: Astrophotography
making: Build a bookshelf | Woodworking | Fix the bike | Rust on the gate | Learn wood carving
medicine: Study anatomy | Book the dentist | Take vitamins | Stop smoking | Heart rate zones | Heart surgery notes | Draw blood at the clinic | Physio exercises
path: Call mum | Buy a birthday present for Anna | Get my driving licence | Reply to emails | Driving test practice | Pick up kids from school | Print the forms | Play Zelda | React to feedback calmly | Note the running total | Book a haircut | Check the oil in the car | Rocket League | Weekly review | Trade my old phone | Make friends in Sydney | Visit my parents
writing: Write a novel | Write my thesis | Read 12 books this year | Read 20 pages | Book club
history: Roman history | Law of contract | Contract law | Political science
art: Draw every day | Oil painting
film: Watch the new Dune film | Take photos at the wedding | Photography | Movie night with Lan | Marathon of The Office
cooking: Cook dinner | Bake sourdough | Meal prep for the week | Book a table for dinner | Cake for the office party
sport: Swim 1 km | Play tennis with Sam | Climbing | Bike to work | Football with the kids | Stretch
calm: Yoga | Meditate 10 minutes | Sleep before 11 | Drink water | Go to bed early | Read the Bible | Practise mindfulness | Sandalwood incense
nature: Water the plants | Grow tomatoes | Garden bed | Plant a tree | Space out the plants
home: Do the laundry | Vacuum the living room | Take out the bins | Buy groceries | Clean the kitchen | Wash the car | Take the bins out | Change bed sheets | Light bulb in the hallway | Set the table | Drawing room curtains | Write to the landlord | Run the dishwasher | Clean desk | Tidy the garage
places: Plan a trip to Japan | Book flights to Hanoi | Renew passport | Train to Melbourne | Catch the train at 8 | Java island trip
business: Hold a five minute talk without notes | Public speaking | Get promoted | Learn to sell | Prepare for the job interview | Finish the presentation | Training for new staff | Interview training | Draw up the contract | Client dinner | Leads for the campaign | Body language | Run payroll
mind: Study for the exam | Learn chess | Philosophy | Become a better listener | Be more confident`;
const NAMES_B = `
music: Learn the piano | Play Clair de lune by heart | Learn to dance salsa
sport: Learn to swim | Swim laps | Bike ride along the river | Badminton with Minh | Join a climbing gym
running: Run | Run 5 km without stopping | Evening walk | Hike in the Blue Mountains | Buy running shoes
writing: Finish my novel | Read before bed | Read The Pragmatic Programmer | Write in my journal
language: Learn Japanese kanji | Practise speaking French | Practice Italian verbs
space: Learn about black holes
history: Understand the French Revolution | Understand contract law
tech: Become a data scientist | Learn SQL | Ship my side project app | Design doc for the API
money: Learn how to invest | Understand options and futures | Budget for the month | Pay credit card | Renew car insurance | Quant finance interview prep | Fund manager career
business: Prepare for a sales call | Run my first business | Prepare the slides | Update CV | Team meeting notes | Learn negotiation | Read the contract
science: Learn organic chemistry
medicine: Learn human anatomy | Doctor appointment | Take medication | Blood test | Skincare
calm: Practise deep breathing | Morning yoga | Stretch | Pilates class | Pray | Take a nap | Learn to be patient | Light candle | Master sleep
strength: Chest and triceps | Lift weights | 100 push ups | Pull-ups
art: Draw a portrait | Learn watercolour | Design a logo | Learn Blender 3D
film: Take better photos | Edit the wedding video | Watch a documentary | Charge the camera batteries
cooking: Cook a new recipe | Make pho | Bake bread on Sunday | Try a new coffee brew
home: Fold the laundry | Dishes | Mop the floor | Change the bed sheets | Buy milk and eggs
making: Fix the leaking tap | Put up shelves | Assemble the desk | Repair my bike | Carve a spoon
nature: Weed the garden | Prune the roses | Repot the monstera | Look after the bonsai
places: Trip to Vietnam | Pack for the holiday | Visit the museum | Visit a new cafe | Book the restaurant
mind: Understand anxiety | Study psychology
maths: Solve one maths problem a day | Calculus homework | Practise chess tactics | Learn statistics
path: Call grandma | Birthday card for Tom | Return the parcel | Pick up the kids | Send the form to school | Clear my inbox | Pay it forward | Get up at 6`;
const NAMES_C = `
history: Read about Roman emperors
science: Read a chemistry paper
tech: Write Python code | Build a gaming PC
home: Pay the plumber | Clean the garage | Buy a new mattress for the bedroom | Buy vegetables | Organise the bookshelf | Feed the cat
medicine: Visit the doctor | Visit Anna in hospital | Learn CPR | Learn first aid | Physio stretches for my back | Take the dog to the vet
business: Run a business from home | Learn to run a business | Interview practice for a tech job | Learn SEO for my shop | Launch an online store
running: Train to run a marathon | Walk after dinner | Train for a triathlon
money: Read a book about investing | Understand the stock market | Study for the CFA exam | Learn risk management for trading | Read Warren Buffett's letters | Understand options pricing with Black-Scholes | Call the bank
music: Write a song | Practise guitar scales
writing: Write a blog post about travel
art: Draw a floor plan for the house
nature: Design a garden | Water the garden
cooking: Film a cooking video | Cook for friends | Plan meals | Learn Korean cooking
film: Take the camera to be repaired | Take a photo walk
making: Kitchen renovation | Paint the fence | Fix the door handle | Change the car tyre
path: Learn to drive | Reflect on the week | Plan next week | Write to grandma
calm: Go to bed by 11
places: Go to the beach | Learn the capitals of Europe
space: Learn world geography
language: Read the news in Spanish | Watch a French film | Memorise 20 words
strength: Do 50 sit-ups
mind: Therapy session`;
/** The text and the shelf it lands on. One that is mended leaves this list. */
const KNOWN_MISSES = `
Be more confident > path
Body language > mind
Book the restaurant > path
Camera for the front door > film
Cell phone plan > path
Client dinner > cooking
Draw up the contract > path
Drink water > path
Edit the wedding video > path
Hold a five minute talk without notes > path
Learn Blender 3D > tech
Learn chess > maths
Learn to be patient > path
Light candle > path
Lose 8 kg > path
Make pho > path
Organise the bookshelf > making
Pay it forward > money
Pay rent > home
Power plant tour > path
Read The Pragmatic Programmer > tech
Read Warren Buffett's letters > writing
Read the contract > writing
Run > path
Rust on the gate > tech
Set up the new phone > path
Stretch > calm
Study for the exam > path
Train to Melbourne > path
Training for new staff > path`;

const lines = (s: string): [string, string[]][] => s.trim().split("\n").map((l) => [l.slice(0, l.indexOf(": ")), l.slice(l.indexOf(": ") + 2).split(/ \| /)]);

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§1 the data");
// ════════════════════════════════════════════════════════════════════════════
{
  const ids = lines(IDS).flatMap(([t, l]) => l[0].split(" ").map((p) => `${t}-${p}`));
  check("24 topics of 8 objects: 192", TOPICS.length === 24 && OBJECTS.length === 192 && TOPICS.every((t) => t.pieces.length === 8));
  eq("every id is in the frozen list, in its order: add at the end of a topic, never rename or remove one", OBJECTS.map((o) => o.id), ids);
  check("five from chests, then three by doing: the shelf pictures are cut in this order", TOPICS.every((t) => t.pieces.map((p) => p.how).join() === "chest,chest,chest,chest,chest,doing,doing,doing"));
  check("ids are plain: a topic holds no hyphen, no id holds | or :", TOPIC_IDS.every((t) => /^[a-z]+$/.test(t)) && OBJECTS.every((o) => /^[a-z]+(-[a-z]+)+$/.test(o.id)) && new Set(ids).size === 192);
  const names = OBJECTS.map((o) => o.name);
  eq("192 different names", names.filter((n, i) => names.indexOf(n) !== i), []);
  const facts = OBJECTS.map((o) => o.fact);
  eq("a fact is one plain sentence or two of at most 100 letters, and no two are the same", OBJECTS.filter((o) => o.fact.length > 100 || o.fact.length < 40 || !o.fact.endsWith(".") || facts.indexOf(o.fact) !== facts.lastIndexOf(o.fact)).map((o) => o.id), []);
  check("six different ranks each, at most 22 letters", TOPICS.every((t) => new Set(t.ranks).size === 6 && t.ranks.every((r) => r.length <= 22)));
  const owners = new Map<string, string[]>();
  for (const t of TOPICS) for (const w of t.words.split(", ")) owners.set(w, [...(owners.get(w) ?? []), t.id]);
  eq("no word is of two topics, and none is there twice", [...owners].filter(([, o]) => o.length > 1), []);
  const trapped = Object.values(TRAPS).flatMap((l) => l.split(", "));
  eq("no trap is a word too, or in two rows", [...trapped.filter((w) => owners.has(w)), ...trapped.filter((w, i) => trapped.indexOf(w) !== i)], []);
  eq("every weak word is a word of some topic", WEAK.split(", ").filter((w) => !owners.has(w)), []);
  const text = JSON.stringify([TOPICS, WOODS, TREATS]);
  check("no Chinese characters and no gambling words", !/[぀-ヿ㐀-鿿]/.test(text) && !/\b(loot|jackpot|gambl\w*|bet|betting|casino|lucky)\b/i.test(text));
  check("three neighbours each, none of them itself", TOPIC_IDS.every((t) => new Set(NEAR[t]).size === 3 && !NEAR[t].includes(t)));
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§2 the topic of a text");
// ════════════════════════════════════════════════════════════════════════════
{
  const sets = { "173 names": NAMES_A, "105 more": NAMES_B, "60 more": NAMES_C };
  const misses: string[] = [];
  for (const [label, s] of Object.entries(sets)) {
    const all = lines(s).flatMap(([want, l]) => l.map((t) => ({ t, want, got: topicOf(t) ?? "path" })));
    const bad = all.filter((x) => x.got !== x.want);
    misses.push(...bad.map((x) => `${x.t} > ${x.got}`));
    check(`${label} a person would type: ${all.length - bad.length} of ${all.length} on the right shelf, at least 88%`, bad.length / all.length <= 0.12);
  }
  // The words were tuned on these very names, so new ones do worse: 3 or 4 of 5. The user can change a goal's topic (setTopic).
  eq("the known misses, and no other", misses.sort(), KNOWN_MISSES.trim().split("\n").sort());

  const wrong: string[] = [];
  for (const [topic, l] of Object.entries(TRAPS)) for (const p of l.split(", ")) if ((topicOf(p) ?? "none") !== topic) wrong.push(`${p} > ${topicOf(p)}`);
  eq("every trap means what its row says", wrong, []);
  const own: string[] = [];
  for (const t of TOPICS) for (const p of t.not.split(", ")) if (topicOf(p) === t.id) own.push(`${p} > ${t.id}`);
  eq("no phrase of a topic's `not` list is that topic", own, []);
  const words = TOPICS.flatMap((t) => t.words.split(", ").filter((w) => topicOf(w) !== t.id).map((w) => `${w} > ${topicOf(w)}`));
  eq("every word alone finds its own topic", words, []);

  const G: [string, TopicId | null][] = [
    ["Learn guitar", "music"], ["LEARN GUITAR!", "music"], ["Practise guitar.", "music"], ["Guitar-practice", "music"], ["Hedge fund basics", "money"], ["How hedge funds work", "money"], ["Trim the hedge", "nature"],
    ["Running late, call Anna", null], ["Share a photo", "film"], ["Read about investing", "money"], ["Clean the garage", "home"], ["Visit the doctor", "medicine"], ["Weekly review", "path"], ["Time management", "path"], ["Time management for sales calls", "business"],
    ["100 pull-ups", "strength"], ["C++ course", "tech"], ["Node.js basics", "tech"], ["Café crème at breakfast", "cooking"], ["Soup stocks", "cooking"], ["Science fiction", "writing"], ["Medical bills", "money"], ["", null], ["   ", null], ["?!", null], ["Anna", null],
  ];
  eq("words, plurals, weak words, traps and path words", G.filter(([t, want]) => topicOf(t) !== want).map(([t]) => `${t} > ${topicOf(t)}`), []);

  const task = (title: string, category: string, goal: TopicId | null = null) => taskTopic({ title, category, goal });
  // The four starters as lib/starters.ts writes them: the line is read before it is saved, so only its name is left.
  eq("the four starters", STARTERS.map((s) => [s.name, task(s.name, "OTHER")]), [["Walk", "running"], ["Read", "writing"], ["Practise", "path"], ["Stretch", "calm"]]);
  eq("a task with no known word goes by its category", ["WORK", "CHORE", "ERRAND", "EXERCISE", "HEALTH", "STUDY", "CREATIVE", "SPIRIT", "ADMIN", "SOCIAL", "CARE", "OTHER"].map((c) => task("Anna", c)), ["business", "home", "home", "sport", "medicine", "writing", "art", "calm", "path", "path", "path", "path"]);
  check("WORK with a word in it goes by the word", task("Finish the report", "WORK") === "business" && task("Fix the login bug", "WORK") === "tech");
  check("an EXERCISE task looks at one more small list", task("Run", "EXERCISE") === "running" && task("Legs", "EXERCISE") === "strength" && task("Run the dishwasher", "CHORE") === "home");
  check("a goal's own task is of the goal's topic, whatever its title says", task("Practise: Cook dinner", "STUDY", "music") === "music");
  eq("sessions", ["WALK", "RUN", "LIFT", "YOGA", "MOBILITY", "SWIM", "OTHER"].map(sessionTopic), ["running", "running", "strength", "calm", "calm", "sport", "sport"]);

  const goal = (o: Partial<Parameters<typeof goalTopic>[0]>) => goalTopic({ goal: "Anna", fieldName: null, family: null, theme: null, own: null, ...o });
  check("a goal: its words, then its field's", goal({ goal: "Play three songs at an open mic", fieldName: "Public speaking" }) === "music" && goal({ fieldName: "Italian" }) === "language");
  eq("then the theme the planner stored", GOAL_THEMES.map((theme) => goal({ theme, family: "KNOW" })), ["science", "tech", "language", "business", "money", "medicine", "sport", "art", "history", "making", "mind", "path"]);
  check("a goal of the body is trained: sport, not the shelf of medicine", goal({ theme: "Health and body", family: "PERFORM" }) === "sport" && goal({ own: "BODY" }) === "sport");
  check("then its kind: a language, study, else your own path", goal({ family: "LANGUAGE", theme: "Other" }) === "language" && goal({ own: "STUDY" }) === "writing" && goal({ own: "SKILL" }) === "path");

  const g = { id: "g1", fieldId: "f1", goal: "Play three songs at an open mic", field: "Open mic", family: null, theme: null, own: null, main: true };
  const choice = (goals: [string, TopicId][], fields: [string, TopicId][] = []) => ({ goals: new Map(goals), fields: new Map(fields) });
  const card = (domain: string | null, field: string | null, c = NO_CHOICES) => cardTopic({ domain, field, ...fieldKnown("f1", [g], c) });
  check("a card: its own words, its field's, then the goal whose field it is, then your own path", card("Compound interest", "Music") === "money" && card("Anna", "Piano") === "music" && card("Anna", "Open mic") === "music" && cardTopic({ domain: null, field: null, own: null, goalOwn: null, goal: null }) === "path");
  check("the user's choice wins over the words: a goal's own over its field's", topicOfGoal(g, choice([["g1", "film"]], [["f1", "home"]])) === "film" && topicOfGoal(g, choice([], [["f1", "home"]])) === "home");
  check("a field's choice moves its cards, and a goal's choice moves the cards of its field", card("Compound interest", "Music", choice([], [["f1", "art"]])) === "art" && card("Anna", "Open mic", choice([["g1", "film"]])) === "film");
  const r = goalTopicRow(g, choice([["g1", "film"]]));
  check("the row of a goal's page and of a field's page", r.of === "goal" && r.topic === "film" && r.name === "Photo and film" && r.chosen && r.all.length === 24 && !goalTopicRow(g, NO_CHOICES).chosen && fieldTopicRow({ id: "f1", name: "Open mic" }, [g], NO_CHOICES).topic === "music");

  const titles = Object.values(sets).flatMap((s) => lines(s).flatMap(([, l]) => l));
  const at = performance.now();
  for (let i = 0; i < 1000; i++) topicOf(`${titles[i % titles.length]} ${i}`);
  const ms = performance.now() - at;
  check(`1,000 titles take under 200 ms (40 is the aim on a quiet machine; now ${ms.toFixed(0)})`, ms < 200);
}

// ════════════════════════════════════════════════════════════════════════════
// Facts to try the rest with
// ════════════════════════════════════════════════════════════════════════════
const D: DayKey = "2027-01-20";
const day = (n: number): DayKey => addDays(D, n);
type Task = CollectFacts["tasks"][number];
const task = (title: string, deeds: number, on: DayKey | null = D, o: Partial<Task> = {}): Task => ({ title, category: "OTHER", key: null, n: 1, deeds, minutes: deeds * 20, days: on === null ? null : { [on]: deeds }, ...o });
const facts = (o: Partial<CollectFacts> = {}): CollectFacts => ({ tasks: [], cards: [], sessions: [], goals: [], places: { n: 0, deeds: 0, days: null }, backs: [], checks: [], quotes: [], ...o });
const GOAL: CollectFacts["goals"][number] = { id: "g1", fieldId: "f1", goal: "Learn guitar", field: "Guitar", family: null, theme: null, own: null, main: true, marks: {} };
const practice = (deeds: number, on: DayKey | null = D): Task => task("Practise: a chord change", deeds, on, { key: "gl:g1:0-0:p", minutes: deeds * 10, category: "STUDY" });
const receipt = (o: Partial<ChestReceipt> = {}): ChestReceipt => ({ v: "chest-1", u1: 0.1, u2: 0.2, tier: "COMMON", item: null, xp: 20, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 0, ...o });
const chest = (on: DayKey, o: Partial<ChestReceipt> = {}) => ({ day: on, receipt: receipt(o) });
const row = (dedupeKey: string, o: Partial<CollectRow> = {}): CollectRow => ({ dedupeKey, day: D, qty: null, detail: null, ...o });
const obj = (id: string, n = 1, f?: 2 | 3): Find => ({ k: "object", id, n, ...(f ? { f } : {}) });
const NONE = wonOf([], []);
const ofTopic = (t: TopicId, how: "chest" | "doing") => objectsOf(t).filter((o) => o.how === how).map((o) => o.id);
/** A state to draw from: these objects are there. */
const state = (o: Partial<FindState> = {}, have: Iterable<readonly [string, Finish]> = []): FindState => ({ day: D, chest: 5, have: new Map(have), reserved: new Set(), lastKinds: new Set(), lastTopics: new Set(), first: false, tally: NO_TALLY, lines: [], treats: [], treatsOpen: 0, backs: [], boost: null, boostOpen: false, sinceBoost: 0, ...o });
const wood = (ids: Iterable<string>, f: Finish = 1) => [...ids].map((id) => [id, f] as const);
const tally = (o: Partial<CollectFacts>) => tallyOf(facts(o), D);

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§3 deeds");
// ════════════════════════════════════════════════════════════════════════════
{
  const t = tally({
    goals: [{ ...GOAL, marks: { "0.0": { passedAt: "2027-01-02T01:00:00.000Z" }, "0.1": { passedAt: "2027-01-03T01:00:00.000Z", skipped: true }, "0.2": {}, junk: { passedAt: "x" } } }],
    tasks: [task("Cook dinner", 2), practice(3), task("Swim 1 km", 4, day(-1), { category: "EXERCISE" }), task("Learn guitar chords", 1, null)],
    cards: [{ domain: "Chords", field: "Guitar", fieldId: "f1", gone: false, n: 7, days: { [D]: 3 } }, { domain: "Scales", field: "Guitar", fieldId: "f1", gone: false, n: 3, days: null }, { domain: null, field: null, fieldId: null, gone: true, n: 40, days: null }],
    sessions: [{ kind: "WALK", n: 2, deeds: 5, days: { [D]: 2, [day(-20)]: 3 } }],
    places: { n: 2, deeds: 7, days: { [D]: 3 } },
    checks: [D, day(-1), day(-90)],
    quotes: [{ key: "b:seneca-1", kept: true, hidden: false, seenDay: D }, { key: "b:tzu-1", kept: false, hidden: false, seenDay: D }],
  });
  eq("each kind of thing on its shelf: 3 practice + 1 task + 10 cards are 6 of music; a deleted card is of no topic", [t.deeds.music, t.deeds.cooking, t.deeds.sport, t.deeds.running, t.deeds.places, t.deeds.calm, t.deeds.path], [6, 2, 4, 5, 7, undefined, undefined]);
  eq("of one day, and of 14", [t.on(D).running, t.on(D).calm, t.on(day(-1)).sport, t.recent(D).running, t.recent(D).sport, t.recent(day(-14)).running], [2, undefined, 4, 2, 4, 3]);
  check("three cards of a day are still something done", (t.on(D).music ?? 0) > 3 && (t.on(D).music ?? 0) < 4);
  eq("what the marks count: a milestone marked as known is no step, a deleted card still is a card", t.totals, { practice: 0.5, steps: 1, moves: 3, cards: 50, places: 2, quotes: 1 });
  check("the main goal's topic, the days it was practised, the days moved", t.main === "music" && [...t.practised].join() === D && [...t.moved].sort().join() === [day(-20), day(-1), D].join());
  eq("renamed goal: its whole history is on the new shelf", [tally({ goals: [{ ...GOAL, goal: "Cook for friends", field: null }], tasks: [practice(12)] }).deeds], [{ cooking: 12 }]);
  eq("a goal that is gone: its task goes by its own title (a chord)", [tally({ tasks: [practice(12)] }).deeds], [{ music: 12 }]);
  eq("the user's choice moves it too", [tallyOf(facts({ goals: [GOAL], tasks: [practice(12)] }), D, wonOf([], [row("topic:goal:g1", { detail: "film" })]).topics).deeds], [{ film: 12 }]);
  check("a topic id this build does not know is no choice", wonOf([], [row("topic:goal:g1", { detail: "chess" })]).topics.goals.size === 0);
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§4 the draw");
// ════════════════════════════════════════════════════════════════════════════
{
  const music = tally({ goals: [GOAL], tasks: [practice(2), task("Cook dinner", 2), task("Clean the garage", 1, day(-3)), task("Weed the garden", 1, day(-30))] });
  const pool = (s: FindState) => topicPool(s).map((x) => `${x.id} ${+x.w.toFixed(3)}${x.fresh ? " new" : ""}`).join(", ");
  eq("that day's topics, the main goal's three times as much", pool(state({ tally: music })), "music 6, cooking 2");
  eq("at most 6 deeds of a topic count", pool(state({ tally: tally({ goals: [GOAL], tasks: [practice(18), task("Cook dinner", 9)] }) })), "music 18, cooking 6");
  eq("the topic of the last object waits while another one done has something", pool(state({ tally: music, lastTopics: new Set(["music"]) })), "cooking 2");
  eq("… even one of an earlier day", pool(state({ tally: tally({ goals: [GOAL], tasks: [practice(2), task("Clean the garage", 1, day(-3))] }), lastTopics: new Set(["music"]) })), "home 1");
  const only = tally({ goals: [GOAL], tasks: [practice(2)] });
  eq("… and comes again rather than one never done", pool(state({ tally: only, lastTopics: new Set(["music"]) })), "music 6");

  const five = wood(ofTopic("music", "chest"));
  const eight = wood(objectsOf("music").map((o) => o.id));
  eq("the five of the chest first", nextOf(state({}, five.slice(0, 3)), "music"), { f: 1, ids: ofTopic("music", "chest").slice(3) });
  eq("then what is there comes again in stone, the ones won by doing too", nextOf(state({}, [...five, ["music-violin", 1]]), "music"), { f: 2, ids: [...ofTopic("music", "chest"), "music-violin"] });
  eq("all stone before any gold", nextOf(state({}, [...wood(ofTopic("music", "chest"), 2), ["music-violin", 1]]), "music"), { f: 2, ids: ["music-violin"] });
  check("then gold, then nothing", nextOf(state({}, wood(objectsOf("music").map((o) => o.id), 2)), "music")!.f === 3 && nextOf(state({}, wood(objectsOf("music").map((o) => o.id), 3)), "music") === null);
  check("an object in an open choice is not drawn again", nextOf(state({ reserved: new Set(["music-trumpet"]) }, five.slice(0, 4)), "music")!.f === 2);
  eq("a full topic of the day still comes, in stone", drawFind(state({ tally: only }, eight), 0, 0), { k: "object", id: "music-tuning-fork", n: 8, f: 2 });
  eq("in wood `n` counts it, in stone it does not", drawFind(state({ tally: only }, five.slice(0, 2)), 0, 0), { k: "object", id: "music-snare-drum", n: 3 });

  const gold = OBJECTS.filter((o) => o.topic === "music").map((o) => [o.id, 3] as const);
  const spent = state({ tally: only, lines: [{ key: "b:tzu-1", fits: true }] }, gold);
  check("with nothing left of what was done: a neighbour or your own path, and less often", topicPool(spent).every((x) => x.fresh && (x.id === "path" || NEAR.music.includes(x.id))) && Math.abs(findOdds(spent)[0].w - 25 / 39) < 1e-9 && FIND_WEIGHTS.objectNew === 25);
  const near = topicPool(state({ tally: music, chest: 15 }));
  check("from the 15th chest a neighbour never done has 8 of 100, before that none", Math.abs(near.filter((x) => x.fresh).reduce((n, x) => n + x.w, 0) / near.reduce((n, x) => n + x.w, 0) - 0.08) < 1e-9 && topicPool(state({ tally: music, chest: 14 })).every((x) => !x.fresh));

  const seneca: Find = { k: "line", key: "b:tzu-1" };
  const all = state({ tally: music, chest: 20, lines: [{ key: "b:tzu-1", fits: false }, { key: "b:tzu-2", fits: true }], treats: [{ id: "bath" }, { id: "u1", title: "Tea with Sam" }], backs: [{ of: "place", id: "p1" }], boost: "practice", sinceBoost: 5 });
  eq("the kinds: 60, 14, 10, 8, 8", findOdds(all).map((o) => `${o.k} ${Math.round(o.w * 100)}`), ["object 60", "line 14", "treat 10", "back 8", "boost 8"]);
  eq("no kind but an object twice running", (["line", "treat", "back", "boost"] as const).map((k) => findOdds({ ...all, lastKinds: new Set([k]) }).some((o) => o.k === k)), [false, false, false, false]);
  check("a boost waits for five finds and for the one before to be paid; three treats wait at most", !findOdds({ ...all, sinceBoost: 4 }).some((o) => o.k === "boost") && !findOdds({ ...all, boostOpen: true }).some((o) => o.k === "boost") && !findOdds({ ...all, treatsOpen: 3 }).some((o) => o.k === "treat"));
  eq("the first find of all is an object, for sure", findOdds({ ...all, first: true }), [{ k: "object", w: 1 }]);
  check("a quote that suits the day comes before one that does not", Array.from({ length: 50 }, (_, i) => drawFind(all, 0.65, i / 50)).every((x) => x?.k === "line" && x.key === "b:tzu-2"));
  eq("a treat of the user's own keeps its words", drawFind(all, 0.8, 0.9), { k: "treat", id: "u1", title: "Tea with Sam" });

  // The published numbers and the draw are one function; this is the proof.
  const N = 200_000;
  const seen: Record<string, number> = {};
  let u = 0.5;
  const roll = () => (u = (u * 9301 + 0.49297) % 1);
  for (let i = 0; i < N; i++) {
    const x = drawFind(all, roll(), roll())!;
    seen[x.k] = (seen[x.k] ?? 0) + 1;
    if (x.k === "object") seen[objectById(x.id)!.topic] = (seen[objectById(x.id)!.topic] ?? 0) + 1;
  }
  const odds = oddsView(all);
  const far = [...odds.kinds.map((k) => ({ of: k.k as string, d: Math.abs((100 * (seen[k.k] ?? 0)) / N - k.p) })), ...odds.topics.map((t) => ({ of: t.id as string, d: Math.abs((100 * (seen[t.id] ?? 0)) / seen.object - t.p) }))].filter((x) => x.d > 0.5);
  eq("200,000 draws are within half a point of what is published", far, []);
  check("the percents add up to 100, largest topic first", Math.abs(odds.kinds.reduce((n, k) => n + k.p, 0) - 100) < 1e-6 && Math.abs(odds.topics.reduce((n, k) => n + k.p, 0) - 100) < 1e-6 && odds.topics[0].id === "music");
  check("a roll picks a topic and then its object evenly", pickAt([{ v: "a", w: 1 }, { v: "b", w: 3 }], 0.625).v === "b" && Math.abs(pickAt([{ v: "a", w: 1 }, { v: "b", w: 3 }], 0.625).rest - 0.5) < 1e-9 && pickAt([{ v: "a", w: 1 }], 0.9999999).v === "a");

  const others = Array.from({ length: 60 }, (_, i) => drawOther(all, obj("music-violin"), i / 60)!);
  check("the other of two is an object of another topic", others.every((x) => x.k === "object" && objectById(x.id)!.topic !== "music"));
  eq("with one topic done it is a quote, then a treat, else no choice", [drawOther({ ...all, tally: only }, obj("music-violin"), 0)!.k, drawOther({ ...all, tally: only, lines: [] }, obj("music-violin"), 0)!.k, drawOther({ ...all, tally: only, lines: [], treats: [] }, obj("music-violin"), 0)], ["line", "treat", null]);
  check("beside a quote, any object", drawOther(all, seneca, 0)!.k === "object");
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§5 what is there, and the next chest");
// ════════════════════════════════════════════════════════════════════════════
{
  const two: [Find, Find] = [obj("music-trumpet", 2), { k: "boost", xp: 15, on: "practice" }];
  const chests = [chest(day(-9), { cosmetic: "trim-jade", find: obj("music-metronome") }), chest(day(-8)), chest(day(-7), { tier: "RARE", choice: two }), chest(day(-6), { summit: true, cosmetic: "trim-oak" }), chest(day(-5), { find: obj("music-metronome", 1, 2) }), chest(day(-4), { find: { k: "treat", id: "sun" } })];
  const rows = [row("got:music-violin", { day: day(-3), qty: 12, detail: "Violin" }), row("got:wood-olive", { day: day(-7), detail: "Olive wood" }), row("treat:u1", { detail: "Tea with Sam" }), row(`took:${day(-4)}`), row("got:nobody-knows"), row("topic:field:f1", { detail: "art" }), row("junk"), { ...row("x"), dedupeKey: null }];
  const w = wonOf([...chests].reverse(), rows);
  eq("objects in their best finish, with the day they first came", [...w.objects].sort(), [["music-metronome", { finish: 2, day: day(-9) }], ["music-violin", { finish: 1, day: day(-3) }]].sort());
  check("an open choice keeps both back and is no find yet", w.open.length === 1 && [...w.reserved].join() === "music-trumpet" && w.finds.length === 3);
  const picked = wonOf(chests, [...rows, row(`pick:${day(-7)}`, { day: day(-2), qty: 1 })]);
  check("picked: it counts, from the day of the pick", picked.open.length === 0 && picked.finds[1].find.k === "boost" && picked.finds[1].since === day(-2) && !picked.objects.has("music-trumpet"));
  check("a Summit chest is no daily one, but its look is there", w.chests === 5 && w.looks.map((l) => l.id).sort().join() === "trim-jade,trim-oak,wood-olive");
  check("a chest from before there were finds, an unknown object and an unknown quote show the amount alone", [undefined, obj("music-kazoo"), { k: "line", key: "b:nobody-9" } as Find, { k: "treat", id: "gone" } as Find].every((find) => chestShow(D, receipt(find ? { find } : {}), w, null).find === null) && wonOf([chest(D, { find: obj("music-kazoo") })], []).finds.length === 0);

  eq("the chest in use: none set, the newest won; set, that one; set and not there, the newest; plain", [lookOf(w), lookOf(w, "wood-olive"), lookOf(w, "wood-agar"), lookOf(w, "plain"), lookOf(NONE)], ["trim-oak", "wood-olive", "trim-oak", null, null]);
  check("several won on one day: the rarest", lookOf(wonOf([], [row("got:wood-olive"), row("got:wood-snakewood"), row("got:wood-birch")])) === "wood-snakewood");

  const f = facts({ goals: [{ ...GOAL, marks: { "0.0": { passedAt: `${day(-20)}T03:00:00.000Z` }, "0.1": { passedAt: `${day(-20)}T03:00:00.000Z`, skipped: true }, "0.2": { passedAt: `${day(-3)}T03:00:00.000Z` } } }], tasks: [practice(2)], backs: [{ id: "p1", name: "Harbour walk", day: day(-30), photo: "ph1" }, { id: "p2", name: "Cafe", day: day(-10), photo: null }] });
  const t = tallyOf(f, D);
  const s = findState(D, w, [], t, f);
  eq("looked back on from 14 days, oldest first, not a step marked as known", s.backs, [{ of: "place", id: "p1" }, { of: "step", id: "g1:0.0" }]);
  check("never shown twice", findState(D, wonOf([chest(day(-1), { find: { k: "back", of: "place", id: "p1" } })], []), [], t, f).backs.map((b) => b.id).join() === "g1:0.0");
  check("the last two treats do not come again; the user's own can", !s.treats.some((x) => x.id === "sun") && s.treats.some((x) => x.id === "u1" && x.title === "Tea with Sam") && s.treatsOpen === 0 && findState(D, wonOf(chests, []), [], t, f).treatsOpen === 1);
  check("the last find and the last object's topic", [...s.lastKinds].join() === "treat" && [...s.lastTopics].join() === "music" && s.chest === 6 && !s.first && findState(D, NONE, [], t, f).first);
  const openLast = findState(D, wonOf([chest(D, { choice: two })], []), [], t, f);
  check("both sides of an open choice count as the last one, and it is no longer the first", [...openLast.lastKinds].sort().join() === "boost,object" && !openLast.first && !openLast.boostOpen);
  check("a boost: practice with a main goal, moving without one, none for neither", s.boost === "practice" && findState(D, NONE, [], tally({ sessions: [{ kind: "WALK", n: 1, deeds: 3, days: { [day(-13)]: 3 } }] }), facts()).boost === "move" && findState(D, NONE, [], tally({ sessions: [{ kind: "WALK", n: 1, deeds: 3, days: { [day(-14)]: 3 } }] }), facts()).boost === null);

  const need = (key: string) => QUOTES.find((q) => q.key === key)!.needs;
  const linesOn = (o: Partial<CollectFacts>, won = NONE) => findState(D, won, [], tally(o), facts(o)).lines;
  const plain = linesOn({});
  check("quotes for a chest: short, for any moment, and more than 40 of them", plain.length > 40 && plain.every((l) => { const q = QUOTES.find((x) => x.key === l.key)!; return !q.only && !q.high && q.text.length <= 160; }));
  check("on a day with goal practice those about going on fit", linesOn({ goals: [GOAL], tasks: [practice(2)] }).filter((l) => l.fits).every((l) => need(l.key).some((n) => n === "persist" || n === "drive")));
  const seen = (key: string, o = {}) => ({ key, kept: false, hidden: false, seenDay: D, ...o });
  check("after a check-up only quotes that share a need with the one it was answered with", (() => { const l = linesOn({ checks: [D], quotes: [seen("b:tzu-1")], goals: [GOAL], tasks: [practice(2)] }); return l.length > 0 && l.every((x) => need(x.key).includes("steady")); })());
  check("a check-up answered with people to talk to has no quote, and the chest has none either", linesOn({ checks: [D] }).length === 0);
  check("one kept, hidden or won before does not come", ["b:tzu-1", "b:tzu-2", "b:aurelius-3"].every((k) => !linesOn({ quotes: [seen("b:tzu-1", { kept: true, seenDay: null }), seen("b:tzu-2", { hidden: true, seenDay: null })] }, wonOf([chest(day(-1), { find: { k: "line", key: "b:aurelius-3" } })], [])).some((l) => l.key === k)));

  // Scout: the shelf picked for the next object.
  const did = tally({ goals: [GOAL], tasks: [practice(6), task("Cook dinner", 2, day(-3))] });
  const wish = (on: number, topic: string) => row(`wish:${day(on)}`, { day: day(on), detail: topic });
  const at = (chestDay: number, collect: CollectRow[], opened: ReturnType<typeof chest>[] = [], scout = true) => findState(day(chestDay), wonOf(opened, collect), [], did, facts(), scout);
  eq("a shelf picked counts from the day after it, with the perk alone", [at(0, [wish(0, "cooking")]).wish, at(1, [wish(0, "cooking")]).wish, at(1, [wish(0, "cooking")], [], false).wish], [null, "cooking", null]);
  eq("the object is then of that shelf, also twice in a row, and the odds say so", [topicPool(at(1, [wish(0, "cooking")])), oddsView({ ...at(1, [wish(0, "cooking")]), lastTopics: new Set<TopicId>(["cooking"]) }).topics], [[{ id: "cooking", w: 1, fresh: false }], [{ id: "cooking", name: "Cooking and food", p: 100 }]]);
  check("how often an object comes stays as it is, and the other of two is of another shelf", JSON.stringify(findOdds(at(1, [wish(0, "cooking")]))) === JSON.stringify(findOdds(at(1, []))) && topicPool(at(1, [wish(0, "cooking")]), "cooking").every((x) => x.id !== "cooking"));
  const spoon = obj("cooking-whisk");
  eq("it waits until an object of it comes, in a find or as either side of a choice, whichever was taken", [
    wishAt(wonOf([chest(day(1), { find: obj("music-metronome") })], [wish(0, "cooking")]), day(9)),
    wishAt(wonOf([chest(D, { find: spoon })], [wish(0, "cooking")]), day(9)),
    wishAt(wonOf([chest(day(1), { find: spoon })], [wish(0, "cooking")]), day(9)),
    wishAt(wonOf([chest(day(1), { choice: [spoon, obj("music-metronome")] })], [wish(0, "cooking"), row(`pick:${day(1)}`, { day: day(1), qty: 1 })]), day(9)),
  ], ["cooking", "cooking", null, null]);
  eq("the newest pick is the one that counts; the day it is made the one before it still does", [wishAt(wonOf([], [wish(-7, "music"), wish(0, "cooking")]), day(1)), wishAt(wonOf([], [wish(-7, "music"), wish(0, "cooking")]), D)], ["cooking", "music"]);
  const changed = (extra: Parameters<typeof wonOf>[0] = []) => wonOf(extra, [wish(-7, "music"), row(`wish:${day(0)}`, { day: day(3), detail: `cooking|film|${day(1)}` })]);
  eq("changed in its week: a chest that waits, that day's or the one before, follows the one it replaced, and the days after it the new one; what waited since before both, the older", [1, 2, 3, 4].map((n) => wishAt(changed(), day(n))), ["music", "film", "film", "cooking"]);
  eq("…and an object for the replaced one spends the week's pick", [2, 3].map((n) => changed([chest(day(n), { find: obj("film-clapperboard") })])).map((w) => [wishAt(w, day(4)), w.wishes.at(-1)?.came]), [[null, "film"], [null, "film"]]);
  eq("…but not one that came before it was picked", ((w) => [wishAt(w, day(4)), w.wishes.at(-1)?.came])(changed([chest(day(1), { find: obj("film-clapperboard") })])), ["cooking", null]);
  check("a shelf with nothing done for it, or nothing left on it, falls back to the usual draw", JSON.stringify(topicPool(at(1, [wish(0, "film")]))) === JSON.stringify(topicPool(at(1, []))) && JSON.stringify(wishTopics(NONE, did)) === '["music","cooking"]');
  check("a row with a topic or a level this build does not know is harmless", ((x) => x.wishes.length === 0 && x.gifts.length === 0 && x.objects.size === 0)(wonOf([], [row("wish:2027-01-18", { detail: "chess" }), row("gift:5", { detail: "music-kazoo" }), row("gift:x", { detail: "music-harp" }), row("later:1")])));
  const given = wonOf([], [row("gift:5", { detail: "music-metronome", qty: 2 }), row("gift:10", { detail: "cooking-whisk", qty: 1 })]);
  check("a level's gift is on its shelf in its finish, and nothing of it is won by doing or said as new", given.objects.get("music-metronome")?.finish === 2 && given.objects.get("cooking-whisk")?.finish === 1 && given.got.size === 0 && given.claims.length === 0 && given.gifts.map((g) => g.level).join() === "5,10" && given.chests === 0);

  const blind = findState(D, w, [], NO_TALLY, null);
  check("the counts could not be read: the chest still holds something, and it is no quote", Array.from({ length: 40 }, (_, i) => drawFind(blind, i / 40, 0.3)).every((x) => x !== null && x.k !== "line" && (x.k !== "object" || objectById(x.id)!.topic === "path")));
  const past = findState(day(-1), NONE, [], tally({ tasks: [task("Cook dinner", 2, day(-1)), task("Learn guitar", 2, D)] }), facts());
  eq("a chest opened late holds what its own day was", topicPool(past).map((x) => x.id), ["cooking"]);
  check("a receipt holds ids and numbers, never a place's name or an address", JSON.stringify(Array.from({ length: 200 }, (_, i) => drawFind({ ...s, lastKinds: new Set() }, i / 200, (i * 7) % 1))).search(/Harbour|http|photo|guitar"/) < 0);
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§5b the object of a step");
// ════════════════════════════════════════════════════════════════════════════
{
  const five = ofTopic("music", "chest");
  const at = (have: Iterable<readonly [string, Finish]> = [], reserved: string[] = []) => stepFind(state({ reserved: new Set(reserved) }, have), "music");
  eq("the first of the topic's five that is not there, in wood; the next one after it", [at(), at(wood(five.slice(0, 1))), at(wood(five.slice(1)))], [{ id: five[0], f: 1 }, { id: five[1], f: 1 }, { id: five[0], f: 1 }]);
  eq("all five there: one in stone, and those in stone already in gold only when none is left in wood", [at(wood(five)), at([...wood(five.slice(0, 1), 2), ...wood(five.slice(1))]), at(wood(five, 2)), at([...wood(five.slice(0, 4), 3), ...wood(five.slice(4), 2)])], [{ id: five[0], f: 2 }, { id: five[1], f: 2 }, { id: five[0], f: 3 }, { id: five[4], f: 3 }]);
  const beside = ofTopic(NEAR.music[0], "chest");
  eq("all five in gold: the nearest topic; and with those in gold too, nothing", [at(wood(five, 3)), at(wood([...five, ...NEAR.music.flatMap((t) => ofTopic(t, "chest"))], 3))], [{ id: beside[0], f: 1 }, null]);
  eq("never one that an open choice holds", at([], [five[0]]), { id: five[1], f: 1 });
  check("never one that is won by doing, in any topic, until nothing is left", TOPIC_IDS.every((t) => {
    const have = new Map<string, Finish>();
    for (let f = stepFind(state({}, have), t); f; f = stepFind(state({}, have), t)) {
      if (objectById(f.id)!.how !== "chest" || (have.get(f.id) ?? 0) !== f.f - 1) return false;
      have.set(f.id, f.f);
    }
    return have.size === 5 * (1 + NEAR[t].length);
  }));

  const g2 = { ...GOAL, id: "g2", goal: "Run 5 km", field: null, fieldId: null, main: false };
  const due = (paid: string[], w = NONE, goals = [GOAL, g2]) => stepsDue(paid, w, goals).map((x) => `${x.step} ${x.id} ${x.f}`);
  eq("one for each paid step, each another object; a goal's last step too; a roadmap's milestone and a goal that is gone give none", due(["cp:goal.g1.0.0", "cp:C1", "ms:goal.g1.0.1", "cp:goal.g2.0.0", "ms:L1", "cp:goal.g9.0.0"]), [`g1.0.0 ${five[0]} 1`, `g1.0.1 ${five[1]} 1`, `g2.0.0 ${ofTopic("running", "chest")[0]} 1`]);
  const at20 = new Date("2027-01-20T02:00:00Z");
  const one = wonOf([], [row("step:g1.0.0", { qty: 1, detail: five[0], occurredAt: at20 })]);
  eq("a step that gave its object gives no second one", due(["cp:goal.g1.0.0", "cp:goal.g1.0.1"], one), [`g1.0.1 ${five[1]} 1`]);
  check("its row counts on the shelf as an object does", one.objects.get(five[0])?.finish === 1 && one.objects.size === 1);
  eq("and a row that names no object, or one that is not in the topics any more, counts nothing", wonOf([], [row("step:g1.0.0", { qty: 1, detail: "nothing" }), row("step:g1.0.1", { qty: 1 })]).objects.size, 0);
  const show = stepShow(one, "g1.0.0")!;
  eq("as the screens say it: its name, whose shelf, how many are there, its picture", [show.title, show.sub, show.art, show.material], ["Tuning fork", "For your Music shelf, 1 of 8", "/chest/v2/music-tuning-fork.webp", "Fragrant rosewood"]);
  check("your own path is not called a shelf of that name; a step with no row shows nothing", stepShow(wonOf([], [row("step:g1.0.0", { qty: 1, detail: "path-map" })]), "g1.0.0")?.sub === "For your own path, 1 of 8" && stepShow(one, "g1.0.1") === null);
  const again = stepShow(wonOf([chest(day(-1), { find: obj(five[0]) })], [row("step:g1.0.0", { qty: 2, detail: five[0] })]), "g1.0.0")!;
  check("in stone it is said as a chest says it", again.title === "Tuning fork, now in blue agate" && again.finish === 2 && again.sub === "Music, 1 of 8 in blue agate", again);
  const v = collectView({ today: D, w: wonOf([], [row("step:g1.0.0", { qty: 1, detail: five[0], occurredAt: at20 }), row("got:mark-cards-200", { detail: "200 cards", occurredAt: at20 }), row("got:wood-olive", { detail: "Olive wood", occurredAt: at20 })]), t: NO_TALLY, f: facts(), boosts: [] });
  eq("what is new today has it, after a wood and before a coin", v.fresh.map((x) => `${x.title}, ${x.sub}, ${x.art}`), ["Olive wood, A new chest · Day 3, /chest/v2/wood-olive-s.webp", "Tuning fork, For a step of a goal · Music, 1 of 8, /chest/v2/music-tuning-fork.webp", "200 cards, A silver coin, /chest/v2/mark-cards-silver.webp"]);
  check("and on another day it is not new", collectView({ today: day(1), w: one, t: NO_TALLY, f: facts(), boosts: [] }).fresh.length === 0);
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§6 won by doing");
// ════════════════════════════════════════════════════════════════════════════
{
  const days = (from: DayKey, n: number, today: DayKey = D, o: Partial<DaysInput> = {}): DaysInput => ({ today, active: new Set(Array.from({ length: n }, (_, i) => addDays(from, i))), held: new Set(), away: new Set(), ...o });
  const claims = (o: Partial<ClaimInput> = {}) => claimable({ today: D, launch: day(-400), tally: NO_TALLY, days: days(D, 1), total: 0, goldWeeks: 0, paid: [], won: NONE, ...o });
  const woods = (o: Partial<ClaimInput>) => claims(o).filter((c) => c.kind === "wood").map((c) => c.id.slice(5));
  eq("a wood at each of its days, all there by day 180", [2, 3, 7, 14, 25, 40, 60, 90, 130, 180].map((total) => woods({ total }).length), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  eq("a paid step of a goal, four gold weeks, a finished goal", [woods({ paid: ["cp:goal.g1.0-0"] }), woods({ goldWeeks: 3 }), woods({ goldWeeks: 4 }), woods({ paid: ["ms:goal.g1.0-1"] })], [["greensandal"], [], ["mysore"], ["agar", "greensandal"]]);
  check("a roadmap's milestone is no goal's", woods({ paid: ["cp:L1", "ms:L1", "ms:goalkeeper"] }).length === 0);
  const T = (o: Partial<CollectFacts>) => tally(o);
  eq("40 deeds in one topic; 200 cards; 50 times moved; 10 places", [T({ tasks: [task("Cook dinner", 40)] }), T({ cards: [{ domain: null, field: null, fieldId: null, gone: true, n: 200, days: null }] }), T({ sessions: [{ kind: "SWIM", n: 50, deeds: 1, days: null }] }), T({ places: { n: 10, deeds: 1, days: null } })].map((x) => woods({ tally: x }).join()), ["zebra", "hare", "padauk", "koa"]);
  eq("five topics; one full shelf, the last of it won in this very run", [woods({ tally: T({ tasks: ["Cook dinner", "Learn guitar", "Weed the garden", "Fix the bike", "Yoga"].map((x) => task(x, 1)) }) }), woods({ tally: T({ tasks: [task("Learn guitar", 120)] }), won: wonOf([1, 2, 3, 4, 5].map((n) => chest(day(-n), { find: obj(ofTopic("music", "chest")[n - 1], n) })), []) })], [["purple"], ["huon", "zebra"]]);
  eq("18 woods and 7 looks", [WOODS.length, new Set(WOODS.map((x) => x.id)).size, WOOD_LOOKS.length], [18, 18, 18]);
  eq("the chest picture knows every wood", WOODS.map((x) => x.id as string).sort(), [...WOOD_LOOKS].sort());

  const at = (n: number) => claims({ tally: T({ tasks: [task("Learn guitar", n)] }) }).filter((c) => c.kind === "object").map((c) => c.id);
  eq("the doing objects at 10, 40 and 120 deeds", [9, 10, 40, 120].map((n) => at(n).length), [0, 1, 2, 3]);
  check("nothing is claimed twice", claims({ total: 7, won: wonOf([], [row("got:wood-olive"), row("got:wood-birch")]) }).length === 0);
  eq("counts not read: days, goals and months only", [...new Set(claims({ tally: null, total: 60, launch: "2026-11-01", days: days("2026-11-01", 81) }).map((c) => c.kind))], ["wood", "month"]);

  const months = (o: Partial<ClaimInput>) => claims(o).filter((c) => c.kind === "month").map((c) => `${c.id.slice(6)} ${c.qty} ${c.day} ${c.title}`);
  eq("a month coin: 12 days of a full month, dated its last day", [months({ launch: "2026-12-01", days: days("2026-12-01", 12) }), months({ launch: "2026-12-01", days: days("2026-12-01", 11) })], [["2026-12 12 2026-12-31 December 2026"], []]);
  eq("begun on the 10th: its share, 9 of 22", [months({ launch: "2026-12-10", days: days("2026-12-10", 9) }).length, months({ launch: "2026-12-10", days: days("2026-12-10", 8) }).length], [1, 0]);
  eq("begun on the 25th: never under 7", [months({ launch: "2026-12-25", days: days("2026-12-25", 7) }).length, months({ launch: "2026-12-25", days: days("2026-12-25", 6) }).length], [1, 0]);
  check("rest days and days set aside count; this month waits for its end", months({ launch: "2026-12-01", days: days("2026-12-01", 4, D, { held: new Set(["2026-12-10", "2026-12-11"]), away: new Set(["2026-12-12", "2026-12-13", "2026-12-14"]), declared: new Set(["2026-12-20", "2026-12-21", "2026-12-22"]) }) }).length === 1 && months({ days: days("2027-01-01", 20) }).length === 0);
  eq("gold weeks in all", [goldWeeksOf(days("2026-12-28", 21, "2027-01-17")), goldWeeksOf(days("2026-12-28", 5, "2027-01-17"))], [3, 0]);

  const some = claims({ total: 30, tally: T({ tasks: [task("Learn guitar", 45), task("Cook dinner", 12)], places: { n: 5, deeds: 7, days: null } }) });
  eq("rarest first: woods, objects by what they took, then marks", some.filter((c) => c.kind !== "mark").map((c) => c.id), ["wood-zebra", "wood-ziricote", "wood-bog", "wood-birch", "wood-olive", "music-grand-piano", "music-violin", "cooking-casserole-pot"]);
  eq("a mark in its own words", some.filter((c) => c.kind === "mark").map((c) => `${c.id} ${c.title}`), ["mark-places-1 Your first place", "mark-places-5 5 places"]);
  check("words of one and of many", markWords("places", 1) === "Your first place" && markWords("cards", 1500) === "1,500 cards" && markWords("practice", 1.7) === "Your first hour of practice");
  const d = keepsakeDraft(some)!;
  check("one moment for them all, the rarest its title, the others in it and claimed by it", d.tier === 2 && d.kind === "keepsake" && d.dedupeKey === "got:wood-zebra" && d.facts.title === "Zebrawood" && d.claims.length === 7 && d.what.length === 8);
  const o = keepsakeDraft(some.filter((c) => c.kind === "object"))!;
  eq("an object says its deeds and the rank they brought", [o.facts.eyebrow, o.facts.title, o.facts.lines, o.facts.numeral, o.facts.href], ["Won by doing", "Grand piano", ["40 things done in Music. Your rank: Soloist."], { from: null, to: 40 }, "/you/collection"]);
  check("every wood and every doing object makes an honest moment", [...WOODS.map((x) => ({ id: x.id as string, kind: "wood" as const, day: D, title: x.name, qty: 3 })), ...OBJECTS.filter((x) => x.step !== null).map((x) => ({ id: x.id, kind: "object" as const, day: D, title: x.name, qty: 130 }))].every((c) => honestyProblem({ ...keepsakeDraft([c])!, id: "x" }) === null));
  check("marks and months make none", keepsakeDraft(some.filter((c) => c.kind === "mark")) === null && keepsakeDraft([]) === null);
  check("the three rarest are always said", [...ALWAYS_SAID].every((k) => CLAIM_ORDER.slice(0, 3).map((id) => `got:${id}`).includes(k)) && ALWAYS_SAID.size === 3);
  eq("the order holds every wood and every doing object once", [CLAIM_ORDER.length, new Set(CLAIM_ORDER).size], [18 + 72, 18 + 72]);

  eq("ranks at 1, 10, 25, 40, 120, 300", [0, 1, 9, 10, 25, 40, 120, 300].map((n) => rankNoOf("music", n, new Set())), [0, 1, 1, 2, 3, 4, 5, 6]);
  eq("never under what was won: a chest object 1, the doing ones 2, 4 and 5", ["music-metronome", "music-violin", "music-grand-piano", "music-harp"].map((id) => rankNoOf("music", 0, new Set([id]))), [1, 2, 4, 5]);
  check("an object is won with the rank of its deeds", DOING_AT.every((n, i) => rankNoOf("music", n, new Set()) === rankNoOf("music", 0, new Set([ofTopic("music", "doing")[i]]))));

  const boost = (on: "practice" | "move" = "practice"): Find => ({ k: "boost", xp: 15, on });
  const P = (...on: number[]) => tally({ goals: [GOAL], tasks: on.map((n) => practice(2, day(n))) });
  const w = (...on: number[]) => wonOf(on.map((n) => chest(day(n), { find: boost() })), []);
  eq("a boost is earned the day after its chest at the earliest", [boostDue(w(-3), [], P(-3), D), boostDue(w(-3), [], P(-3, -1, 0), D)], [[], [{ chestDay: day(-3), day: day(-1), xp: 15, on: "practice" }]]);
  check("paid once", boostDue(w(-3), [row(`boost:${day(-3)}`, { day: day(-1) })], P(-1, 0), D).length === 0);
  // D is a Wednesday: Monday to Wednesday are one life week.
  check("two a week at most, one a day: the third waits", boostDue(w(-6, -5, -4), [], P(-2, -1, 0), D).map((b) => b.day).join() === [day(-2), day(-1)].join());
  const inChoice = [chest(day(-5), { choice: [boost(), obj("music-violin")] })];
  check("one in a choice waits for the pick, then for the day after it", boostDue(wonOf(inChoice, []), [], P(-4, -1, 0), D).length === 0 && boostDue(wonOf(inChoice, [row(`pick:${day(-5)}`, { day: day(-1), qty: 0 })]), [], P(-4, -1, 0), D)[0].day === D);
  check("with the goal gone, moving earns it", boostDue(w(-3), [], tally({ sessions: [{ kind: "WALK", n: 1, deeds: 3, days: { [day(-1)]: 3 } }] }), D)[0].on === "move");
  const over = (sessions: CollectFacts["sessions"], ...on: number[]) => tally({ goals: [{ ...GOAL, ready: false }], tasks: on.map((n) => practice(2, day(n))), sessions });
  const walked: CollectFacts["sessions"] = [{ kind: "WALK", n: 1, deeds: 3, days: { [day(-1)]: 3 } }];
  eq("with the goal finished moving earns it too, and the last practice still does", [boostDue(w(-3), [], over(walked), D)[0]?.on, boostDue(w(-3), [], over([], -2), D)[0]?.on, findState(D, w(-3), [], over(walked), facts()).boost], ["move", "practice", "move"]);
  const said = (today: string) => chestShow(D, chest(D, { find: boost() }).receipt, wonOf([chest(D, { find: boost() })], []), facts(), P(0), today).find?.text;
  eq("a boost of today's chest counts from tomorrow, one of yesterday's from now", [said(D), said(day(1))], ["From tomorrow, with your next practice.", "With your next practice."]);
  const gifts = wonOf([chest(day(-1), { find: obj(ofTopic("calm", "chest")[0]) }), chest(day(-2), { find: obj(ofTopic("places", "chest")[0]) })], []);
  check("Purpleheart counts what was done, never what a chest gave", claimable({ today: D, launch: "2026-10-12", tally: tally({ tasks: ["Cook dinner", "Learn guitar", "Weed the garden"].map((x) => task(x, 1)) }), days: days("2026-12-28", 1), total: 1, goldWeeks: 0, paid: [], won: gifts }).every((c) => c.id !== "wood-purple"));
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§7 what a screen draws");
// ════════════════════════════════════════════════════════════════════════════
{
  const f = facts({
    goals: [{ ...GOAL, marks: { "0.0": { passedAt: "2026-12-03T03:00:00.000Z" } }, names: { "0.0": "Play one song" } }], tasks: [practice(32)],
    backs: [{ id: "p1", name: "Harbour walk", day: "2026-11-12", photo: "ph1" }], quotes: [{ key: "b:tzu-1", kept: true, hidden: false, seenDay: null }],
  });
  const t = tallyOf(f, D);
  const w = wonOf([chest(day(-2), { find: obj("music-metronome") }), chest(day(-1), { find: obj("music-metronome", 1, 2) }), chest(D, { find: obj("music-tuning-fork", 2) })], []);
  const show = (x: Find, won = w) => showOf(x, won, f, t, D)!;
  eq("an object: its name, where it belongs, its picture, its fact", show(obj("music-tuning-fork", 2)), { k: "object", id: "music-tuning-fork", title: "Tuning fork", sub: "Music, 2 of 8", art: "/chest/v2/music-tuning-fork.webp", text: "The tuning fork was invented in 1711 by John Shore, an English trumpeter.", material: "Fragrant rosewood", crest: null });
  const stone = show(obj("music-metronome", 1, 2));
  check("in stone it says which, and how many are", stone.title === "Metronome, now in blue agate" && stone.sub === "Music, 1 of 8 in blue agate" && stone.art === "/chest/v2/music-metronome-s.webp" && stone.finish === 2 && stone.material === "Blue agate");
  const gold = show(obj("music-metronome", 1, 3));
  check("in gold too", gold.title === "Metronome, now in gold" && gold.art === "/chest/v2/music-metronome-g.webp" && gold.material === "Solid gold");
  const seven = objectsOf("music").slice(0, 7).map((o, i) => chest(day(-20 + i), { find: obj(o.id, i + 1) }));
  const full = wonOf([...seven, chest(D, { find: obj("music-harp", 8) })], []);
  check("the one that fills the shelf brings the crest", show(obj("music-harp", 8), full).sub === "Music is full" && show(obj("music-harp", 8), full).crest === "/chest/v2/crest-music.webp" && show(obj("music-violin", 6), full).crest === null);
  check("a side of an open choice says what it would make", show(obj("music-trumpet", 9)).sub === "Music, 3 of 8");
  check("one of a topic never done says why it came", show(obj("film-film-roll")).sub === "Photo and film, near what you do. 1 of 8" && show(obj("maths-die")).sub === "Maths and logic, something new. 1 of 8" && show(obj("path-map")).sub === "Your own path, 1 of 8" && showOf(obj("film-film-roll"), w, null)!.sub === "Photo and film, 1 of 8");
  const q = show({ k: "line", key: "b:tzu-1" });
  check("a quote: its words, who said it, and whether it is kept", q.title === "A quote from Lao Tzu" && q.text!.startsWith("A violent wind") && q.key === "b:tzu-1" && q.kept === true && q.art === null);
  const p = show({ k: "back", of: "place", id: "p1" });
  check("a look back on a place, with its photo", p.title === "Harbour walk" && p.sub === "You liked it, 12 November 2026" && p.photo === "/places/photo/ph1" && p.art === null && p.href === "/places/p1");
  check("a place deleted since: no name, no photo, no link", (() => { const x = show({ k: "back", of: "place", id: "p9" }); return x.title === "A place you liked" && !x.photo && x.href === null && x.art === "/chest/v2/back.webp"; })());
  const s = show({ k: "back", of: "step", id: "g1:0.0" });
  check("a look back on a step", s.title === "Play one song" && s.sub === "You passed it on 3 December 2026" && s.href === "/library/goals/g1");
  check("a boost says from tomorrow", show({ k: "boost", xp: 15, on: "practice" }).text === "From tomorrow, with your next practice." && show({ k: "boost", xp: 15, on: "move" }).title === "15 XP more");
  check("a treat", show({ k: "treat", id: "sun" }).title === "Ten minutes in the sun" && show({ k: "treat", id: "u9", title: "Tea with Sam" }).title === "Tea with Sam");
  check("every treat id once, short words", new Set(TREATS.map((x) => x.id)).size === 16 && TREATS.every((x) => x.title.length <= 40));

  const v = collectView({ today: D, w, t, f, boosts: [row(`boost:${day(-8)}`)] });
  check("for Now and You: today's find, the odds, what is there", v.lastFind?.id === "music-tuning-fork" && v.odds.kinds.length > 0 && v.objects === 2 && v.topics === 1 && v.choice === null && v.boost === null);
  eq("a boost paid today is said", v.fresh.map((x) => `${x.title}, ${x.sub}`), ["15 XP more, For your practice"]);
  const dated = wonOf([], [row("got:month-2027-01", { day: "2027-01-31", detail: "January 2027", occurredAt: new Date("2027-01-20T02:00:00Z") }), row("got:wood-olive", { detail: "Olive wood", occurredAt: new Date("2027-01-20T02:00:00Z") }), row("got:wood-birch", { detail: "Karelian birch", occurredAt: new Date("2027-01-18T02:00:00Z") })]);
  eq("won today, by the day it was written, rarest first", collectView({ today: D, w: dated, t, f, boosts: [] }).fresh.map((x) => `${x.title}, ${x.sub}, ${x.art}`), ["Olive wood, A new chest · Day 3, /chest/v2/wood-olive-s.webp", "January 2027, The month's coin, /chest/v2/month-01.webp"]);
  const more = wonOf([], [row("got:music-violin", { detail: "Violin", occurredAt: new Date("2027-01-20T02:00:00Z") }), row("got:mark-cards-200", { detail: "200 cards", occurredAt: new Date("2027-01-20T02:00:00Z") })]);
  eq("an object and a coin won today, each with its picture", collectView({ today: D, w: more, t, f, boosts: [] }).fresh.map((x) => `${x.title}, ${x.sub}, ${x.art}`), ["Violin, Earned in Music · 1 of 8, /chest/v2/music-violin.webp", "200 cards, A silver coin, /chest/v2/mark-cards-silver.webp"]);
  const two = wonOf([chest(D, { tier: "RARE", choice: [obj("music-trumpet"), obj("home-tap")] })], []);
  check("a choice waits, and once made says which", collectView({ today: D, w: two, t, f, boosts: [] }).choice?.picked === null && chestShow(D, receipt({ choice: [obj("music-trumpet"), obj("home-tap")] }), wonOf([chest(D, { choice: [obj("music-trumpet"), obj("home-tap")] })], [row(`pick:${D}`, { qty: 1 })]), f, t, D).choice?.picked === 1);

  const c = collectionView({ today: D, w: full, t, f, total: 12, boosts: [] });
  const m = c.shelves[0];
  eq("the shelf: rank, the next one, the count, the crest", [m.id, m.rank, m.rankNo, m.nextRank, m.deeds, m.have, m.full, m.crest], ["music", "Composer", 5, { name: "Conductor", at: 300 }, 32, 8, true, "/chest/v2/crest-music.webp"]);
  check("every other topic by its name only", c.shelves.length + c.others.length === 24 && !c.partial);
  eq("plain, six trims, eighteen woods; one in use", [c.looks.length, c.looks.filter((l) => l.on).map((l) => l.id)], [25, ["plain"]]);
  check("marks: only those begun, with their next step", c.marks.map((x) => `${x.id} ${x.step} ${x.next} ${x.metal}`).join() === "practice 5 20 bronze,steps 1 3 bronze,quotes 1 5 bronze");
  const missing = collectionView({ today: D, w, t, f, total: 0, boosts: [] }).shelves[0].pieces;
  check("a missing piece keeps its fact to itself and says what a doing one takes", missing[2].fact === null && !missing[2].have && missing[2].finish === null && missing.map((x) => x.at).join() === ",,,,,10,40,120" && missing[1].finish === 2 && missing[1].art.endsWith("-s.webp"));
  const blind = collectionView({ today: D, w: wonOf([], [row("got:music-violin"), row("got:mark-places-5"), row("got:month-2027-01"), row("got:month-2028-01")]), t: null, f: null, total: 0, boosts: [] });
  check("counts not read: what is won, no rank, no count", blind.partial && blind.shelves.length === 1 && blind.shelves[0].rank === null && blind.shelves[0].nextRank === null && blind.shelves[0].pieces.some((x) => x.have) && blind.marks[0].step === 5 && blind.months[0].times === 2 && blind.months.length === 12);

  // Every picture a screen can ask for. The lead makes them (scripts/chest-art).
  const paths = [
    ...OBJECTS.flatMap((o) => ([1, 2, 3] as const).map((n) => objectArt(o.id, n))), ...c.looks.map((l) => l.art), ...WOODS.map((x) => `/chest/v2/${x.id}.webp`), ...TOPIC_IDS.map(crestArt), ...TOPIC_IDS.flatMap((id) => ["", "-s", "-g"].map((e) => `/chest/v2/shelf-${id}${e}.webp`)),
    ...Object.keys(MARKS).flatMap((id) => ["bronze", "silver", "gold"].map((x) => `/chest/v2/mark-${id}-${x}.webp`)), ...c.months.map((x) => x.art), ...["treat", "boost", "back", "line"].map((x) => `/chest/v2/${x}.webp`),
  ];
  eq(`every picture is there (${paths.length})`, paths.filter((x) => !existsSync(join(ROOT, "public", x))), []);
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§8 the first 120 chests of three people");
// ════════════════════════════════════════════════════════════════════════════
/*
 * `npx tsx scripts/collection-check.ts --table 300`, run on 2027-01-01 with L1 (three finishes) and L2 (deeds by size). The habits
 * are assumptions, in _collection-sim.ts. Share of the objects by when their topic was last done, at the time of the chest:
 *
 * Guitar and walking: 120 chests in 141 days
 *   chests 1-15    that day  99 · 14 days  1 · earlier  0 · never  0
 *   chests 16-30   that day  91 · 14 days  0 · earlier  0 · never  8
 *   chests 31-45   that day  90 · 14 days  0 · earlier  0 · never 10
 *   chests 46-60   that day  89 · 14 days  1 · earlier  0 · never 10
 *   chests 61-90   that day  87 · 14 days  1 · earlier  0 · never 12
 *   chests 91-120  that day  83 · 14 days  4 · earlier  0 · never 14
 *   done, of chests 1-90 91.3%, of 1-120 90.1% · the same topic twice running 0.0% · nothing new in a row, median 1, worst 3
 *   finds: object 81.7 · line 14.3 · treat 10.5 · back 6.8 · boost 6.7
 *   there at the end: 55.2 objects of 12.4 topics, 26.2 of them in stone or gold, 16.7 in gold · 3.0 full shelves · 15.4 woods · 18.3 marks · 4.0 month coins
 *   different things 176.3, least 167 · boost 0.8 XP a chest
 * Hedge fund study and gym: 120 chests in 150 days
 *   chests 1-15    that day  97 · 14 days  2 · earlier  0 · never  0
 *   chests 16-30   that day  90 · 14 days  2 · earlier  0 · never  8
 *   chests 31-45   that day  88 · 14 days  2 · earlier  0 · never 10
 *   chests 46-60   that day  87 · 14 days  2 · earlier  0 · never 10
 *   chests 61-90   that day  85 · 14 days  4 · earlier  0 · never 11
 *   chests 91-120  that day  78 · 14 days  8 · earlier  0 · never 14
 *   done, of chests 1-90 91.7%, of 1-120 90.2% · the same topic twice running 0.0% · nothing new in a row, median 1, worst 3
 *   finds: object 81.9 · line 14.8 · treat 10.6 · back 5.9 · boost 6.9
 *   there at the end: 59.1 objects of 13.9 topics, 27.7 of them in stone or gold, 13.0 in gold · 3.3 full shelves · 15.0 woods · 18.9 marks · 4.4 month coins
 *   different things 177.9, least 168 · boost 0.8 XP a chest
 * Empty account, chores only: 120 chests in 172 days
 *   chests 1-15    that day  85 · 14 days 15 · earlier  0 · never  1
 *   chests 16-30   that day  74 · 14 days 14 · earlier  0 · never 12
 *   chests 31-45   that day  72 · 14 days 12 · earlier  0 · never 16
 *   chests 46-60   that day  71 · 14 days 12 · earlier  0 · never 17
 *   chests 61-90   that day  52 · 14 days 28 · earlier  0 · never 19
 *   chests 91-120  that day  27 · 14 days 43 · earlier  1 · never 29
 *   done, of chests 1-90 86.2%, of 1-120 82.7% · the same topic twice running 3.6% · nothing new in a row, median 1, worst 2
 *   finds: object 90.6 · line 17.0 · treat 12.4 · back 0.0 · boost 0.0
 *   there at the end: 43.4 objects of 9.6 topics, 28.4 of them in stone or gold, 26.9 in gold · 1.0 full shelves · 12.0 woods · 1.1 marks · 5.1 month coins
 *   different things 153.4, least 144 · boost 0.0 XP a chest
 *
 * Before the finishes, 81 to 100 of 100 objects of chests 61 to 90 were of a topic never done.
 */
{
  const at = process.argv.indexOf("--table");
  const seeds = at > 0 ? Number(process.argv[at + 1]) || 300 : 20;
  for (const p of PEOPLE) {
    const s = summary(p, seeds, 120);
    if (at > 0) printTable(s);
    const [d90, d120, l30] = [s.done(90), s.done(120), s.lately(30)];
    check(`${s.name}: ${d90.toFixed(0)}% of the objects of chests 1 to 90 are of a topic really done (85 or more), ${d120.toFixed(0)}% of 120 (80)`, d90 >= 85 && d120 >= 80);
    check(`${s.name}: ${l30.toFixed(0)}% of those of chests 1 to 30 were done in the 14 days before (90 or more)`, l30 >= 90);
    check(`${s.name}: every chest holds something, at most ${s.staleWorst} in a row with nothing new (4)`, s.kinds.none === undefined && s.staleWorst <= 4);
    check(`${s.name}: at least ${s.least((x) => x.things)} different things in 120 chests (140)`, s.least((x) => x.things) >= 140);
    check(`${s.name}: a boost is ${(s.mean((x) => x.boostXp) / 120).toFixed(1)} XP a chest (under 1.5)`, s.mean((x) => x.boostXp) / 120 < 1.5);
  }
}
function printTable(s: SimSum): void {
  const n = (x: number) => x.toFixed(1);
  console.log(` * ${s.name}: 120 chests in ${s.days.toFixed(0)} days`);
  s.bands.forEach((b, i) => console.log(` *   chests ${BANDS[i].join("-").padEnd(7)} that day ${b["that day"].toFixed(0).padStart(3)} · 14 days ${b["14 days"].toFixed(0).padStart(2)} · earlier ${b.earlier.toFixed(0).padStart(2)} · never ${b.never.toFixed(0).padStart(2)}`));
  console.log(` *   done, of chests 1-90 ${n(s.done(90))}%, of 1-120 ${n(s.done(120))}% · the same topic twice running ${n(s.twice)}% · nothing new in a row, median ${s.staleMedian}, worst ${s.staleWorst}`);
  console.log(` *   finds: ${["object", "line", "treat", "back", "boost"].map((k) => `${k} ${n(s.kinds[k] ?? 0)}`).join(" · ")}`);
  console.log(` *   there at the end: ${n(s.mean((x) => x.wood))} objects of ${n(s.mean((x) => x.topics))} topics, ${n(s.mean((x) => x.stone))} of them in stone or gold, ${n(s.mean((x) => x.gold))} in gold · ${n(s.mean((x) => x.full))} full shelves · ${n(s.mean((x) => x.woods))} woods · ${n(s.mean((x) => x.marks))} marks · ${n(s.mean((x) => x.months))} month coins`);
  console.log(` *   different things ${n(s.mean((x) => x.things))}, least ${s.least((x) => x.things)} · boost ${n(s.mean((x) => x.boostXp) / 120)} XP a chest`);
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n§9 who may import what");
// ════════════════════════════════════════════════════════════════════════════
{
  const SERVER_ONLY = ["topics-data", "topics", "finds", "collection"].map((f) => join(ROOT, "src/lib", `${f}.ts`));
  const files = (readdirSync(join(ROOT, "src"), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join(ROOT, "src", f));
  const code = new Map(files.map((f) => [f, readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")]));
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? join(ROOT, "src", spec.slice(2)) : spec.startsWith(".") ? join(dirname(from), spec) : null;
    return base === null ? null : ([base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((x) => code.has(x)) ?? null);
  };
  /** Values only: a type import is gone from the bundle. */
  const imports = (f: string): string[] =>
    [...code.get(f)!.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;"']*?\s+from\s+)?["']([^"']+)["']/g)]
      .filter((m) => !m[1] && !(m[2] && /^\{\s*(type\s+[\w$]+(\s+as\s+[\w$]+)?\s*,?\s*)+\}\s+from/.test(m[2])))
      .flatMap((m) => resolve(f, m[3]) ?? []);
  const reach = (starts: string[], stop: (f: string) => boolean = () => false): Set<string> => {
    const seen = new Set<string>(starts);
    const todo = [...starts];
    while (todo.length > 0)
      for (const g of imports(todo.pop()!)) {
        if (seen.has(g) || stop(g)) continue;
        seen.add(g);
        todo.push(g);
      }
    return seen;
  };
  const isClient = (f: string) => /^\s*["']use client["']/.test(code.get(f)!);
  // An action file is called from a client one over the network: it is not in its bundle.
  const client = reach(files.filter(isClient), (f) => /^\s*["']use server["']/.test(code.get(f)!));
  check(`the walk sees the client files (${client.size})`, client.size > 300 && client.has(join(ROOT, "src/components/reward/ChestArt.tsx")));
  eq("no client file reaches the word lists, the draw or the collection", SERVER_ONLY.filter((f) => client.has(f)), []);
  const mine = reach(SERVER_ONLY);
  const names = [...mine].map((f) => f.slice(join(ROOT, "src/lib").length + 1).replace(/\.ts$/, ""));
  eq("the collection's rules reach no database, no Places, no Mind and no quotes server (mind-support is momentum's own)", names.filter((n) => /^(prisma|cache|places.*|mind(?!-support).*|quotes-server|activity|.*-server)$/.test(n)), []);
  check("and read no clock", SERVER_ONLY.every((f) => !/\bnew Date\(\)|Date\.now\(|todayKey\(|Math\.random/.test(code.get(f)!)));
  const reader = join(ROOT, "src/lib/collect-server.ts");
  if (code.has(reader)) eq("collect-server reads the counts with its own SQL and imports no Places, Mind or quotes server file", imports(reader).map((f) => f.split(/[\\/]/).pop()!).filter((n) => /^(places|mind|quotes-server)/.test(n)), []);
}

console.log(`\ncollection-check: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
