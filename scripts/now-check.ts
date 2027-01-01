import "./_no-model";
/**
 * The opening screen (src/components/now, src/lib/now-box.ts): what a typed line is read as, and what is asked next.
 * No database, no model.
 *
 *   npx tsx scripts/now-check.ts
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import Module from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { elementOf, elementWhere, mountHooks } from "./_hooks";
import { canBeGoal, canBeMood, kindOf, readBox, TRIES, type BoxContext, type BoxKind } from "../src/lib/now-box";
import { LOW_CARD_TITLE, areaOf } from "../src/lib/mind";
import { addDays } from "../src/lib/life-day";
import { MOMENTUM } from "../src/lib/momentum";
import { holdQuiet, markHardCheck, markHardDay, markedHard, quietDay, saysHard, unmarkHardCheck } from "../src/lib/hard-day";
import { chime, clearLog, getLog, mark } from "../src/lib/celebrate";
import { reviewedWeek } from "../src/lib/rituals";
import { PEOPLE_TITLE, feelingIn, needsPeople } from "../src/lib/mind-support";
import { GOAL_QUESTION, HEADING_QUESTION } from "../src/lib/quotes";
import { STARTERS } from "../src/lib/starters";
import {
  afterTomorrow,
  askedAgain,
  broughtBack,
  cardMovesOf,
  cardRoomOf,
  cardXpOf,
  cardsDoneLine,
  chestLineOf,
  chestReady,
  closesThree,
  threeNow,
  doneInFull,
  doneLineOf,
  HARD_CHECK,
  HARD_DAY,
  isHardDay,
  listBack,
  sealLines,
  shareOf,
  welcomeDays,
  currentOf,
  daysOffered,
  endOfferOf,
  awayTill,
  awayUntil,
  frontOf,
  goalFront,
  goalOfferOf,
  putAway,
  sinceLine,
  threeLead,
  threeLeft,
  threeName,
  itemsOf,
  leftLine,
  leftOf,
  notYetDay,
  noUndo,
  NOTHING_PUT,
  openQuestionOf,
  parsePut,
  progressOf,
  putOff,
  putText,
  queueOf,
  roseLine,
  untilItsTime,
  weekOverOf,
  skipped,
  noteOf,
  startsOf,
  stopped,
  taskId,
  tomorrowLine,
  tomorrowSaid,
  tomorrowWay,
  undoOf,
  weekdayName,
  whenAsked,
  withUndo,
  type NowItem,
  type Undoable,
} from "../src/components/now/now-model";
import { NO_DRAFT, asksForPeople, closed, gaveBack, isLookUp, landed, openedWith, unsent, type Draft, type Held } from "../src/components/now/now-draft";
import { bestPassOf } from "../src/lib/brain-search";
import type { CardResult } from "../src/components/workspace/review-model";
import type { NowData } from "../src/components/now/NowScreen";
import type { MainGoal } from "../src/lib/goal-view";
import { fixtureBoardData } from "../src/app/dev/style/today/fixtures";
import type { BoardRow } from "../src/lib/today-board";
import { CHOICES, FINDS, FIND_ODDS, PERK_OFFERS, RECEIPTS, THREE, chestOf, daysOf, receiptOf, showOne } from "../src/app/dev/style/reward/fixtures";
import { levelOf, levelStart } from "../src/lib/level";
import { PICKS_COOKIE, picksKeyOf, picksNew } from "../src/lib/picks-seen";
import { barWords, chestHero, chestFind, chestLines, chestOddsWords, chestDayWords, findLines, dayWords, giftWords, paidXp, toGoWords, weekWords } from "../src/components/reward/reward-words";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : ` | ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
}
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const today = "2026-12-29";
const dayBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const ctx: BoxContext = {
  today,
  unit: "kg",
  rows: [
    { id: "dishes", title: "Wash the dishes", exercise: false },
    { id: "walk", title: "Evening walk", exercise: true },
  ],
  moves: [{ key: "own:sled", name: "Sled push", load: "LOAD" as never }],
};

// §1 What a line is read as.
const LINES: [string, BoxKind][] = [
  ["call the bank tomorrow 15m", "task"],
  ["gym legs 60m every mon,thu !", "task"],
  ["buy milk", "task"],
  ["Finish the quarterly report by friday", "task"],
  ["Prepare the slides for Thursday", "task"],
  ["email Dana about the invoice", "task"],
  ["read 20 pages every day", "task"],
  ["Inflation is when prices rise over time", "card"],
  ["What is opportunity cost? The value of the best option you gave up.", "card"],
  ["Mitochondria are the powerhouse of the cell", "card"],
  ["Capital of France: Paris", "card"],
  ["74.6", "weight"],
  ["74.6 kg", "weight"],
  ["weight 74.6", "weight"],
  ["squat 3x8 60kg", "lift"],
  ["squat 3×8 60kg", "lift"],
  ["bench press 5x5 80 kg", "lift"],
  ["push-ups 3x12", "lift"],
  ["walked 3 km in 40 min", "walk"],
  ["ran 5km in 28 min", "walk"],
  ["feeling tired", "mood"],
  ["feeling great", "mood"],
  ["I feel anxious", "mood"],
  ["at Pho Hung food 5 service 4", "place"],
  ["goal: hold a handstand for 30 seconds", "goal"],
  ["find bond", "find"],
  ["did the dishes", "tick"],
  ["did the dishes 15m", "tick"],
  ["did an evening walk this morning", "tick"],
  ["How do vaccines work?", "card"],
  ["Who wrote Hamlet?", "card"],
  ["What does HTTP stand for?", "card"],
  ["Why do cats purr?", "card"],
  ["did call mum", "task"],
  ["did laundry and dishes", "task"],
  ["squat 3x8 60kg yesterday", "lift"],
  // What someone who wants to grow types on the first day.
  ["I want to learn guitar", "goal"],
  ["I'd like to run 5 km", "goal"],
  ["my goal is to read 12 books", "goal"],
  ["I will learn to swim", "goal"],
  ["I want to call mum tomorrow", "task"],
  ["I want to walk every day", "task"],
  ["learn spanish", "task"],
  ["drink more water", "task"],
  ["be patient", "task"],
  ["lose 5 kg", "task"],
  ["wake up at 6", "task"],
  ["sleep", "card"],
  ["never split the difference", "card"],
  ["discipline equals freedom", "card"],
  ["Rates up, bonds down", "card"],
  ["done is better than perfect", "card"],
  ["I feel tired of my job", "mood"],
  ["I feel lost about my job", "mood"],
  ["I’m feeling a bit low today", "mood"],
  ["feeling good is a choice", "card"],
  ["I feel that inflation is a tax", "card"],
  ["what I want to do", "card"],
];
for (const [line, kind] of LINES) same(`"${line}" is read as ${kind}`, kindOf(line, ctx), kind);

// Every kind can be read from every line without failing, and says what saving does.
const KINDS: BoxKind[] = ["find", "weight", "goal", "mood", "lift", "walk", "place", "tick", "task", "card"];
const odd = [...LINES.map((l) => l[0]), "", " ", "!", "?", "0", "-1", "999999", "kg", "at", "find", "goal:", "did", "🙂", "a".repeat(5000), "x\ny\nz", "3x", "3x8", "<b>hi</b>"];
let threw = "";
for (const line of odd)
  for (const k of [...KINDS, kindOf(line, ctx)]) {
    try {
      const r = readBox(line, k, ctx);
      if (typeof r.will !== "string" || r.kind !== k) threw ||= `${k}: ${line.slice(0, 20)}`;
    } catch (e) {
      threw ||= `${k}: ${line.slice(0, 20)}: ${String(e)}`;
    }
  }
check("no line fails to be read, as any kind", threw === "", threw);

// A line about growing makes something worth keeping: never "What is learn spanish?".
const read1 = (line: string, kind: BoxKind = kindOf(line, ctx)) => readBox(line, kind, ctx);
const facesOf = (line: string) => {
  const r = read1(line, "card");
  return r.kind === "card" ? r.cards.map((c) => [c.question, c.answer]) : [];
};
same("a rule to remember is finished from its first words, and its answer is the whole of it", facesOf("never split the difference"), [["Finish the thought: “Never split…”", "Never split the difference"]]);
same("a short line with something to cut out has it cut out", [facesOf("discipline equals freedom")[0][1], facesOf("Rates up, bonds down")[0][1]], ["freedom", "bonds"]);
same("a thing to do kept as a card asks for the line, not what it is", facesOf("be patient"), [["Finish the thought: “Be…”", "Be patient"]]);
same("a name still gets its question, and waits for the answer", facesOf("compound interest"), [["What is compound interest?", ""]]);
check("no card without a word in it", facesOf("idea:").length === 0 && !!read1("idea:", "card").bad, read1("idea:", "card"));
same("a wish is a goal by what follows its opening", ["I want to learn guitar", "I'd like to run 5 km", "my goal is to read 12 books", "goal: be patient"].map((l) => read1(l).title), ["Learn guitar", "Run 5 km", "Read 12 books", "Be patient"]);
same("a goal says what comes next", read1("I want to learn guitar").will, "New goal: 20 min, every day");
check("a wish with nothing after it says what is missing", read1("I want to", "goal").bad === true, read1("I want to", "goal"));
same("Goal is offered for one line of a goal's length", [canBeGoal("be patient"), canBeGoal("ab"), canBeGoal("one\ntwo"), canBeGoal("a".repeat(301))], [true, false, false, false]);
const feltWord = (l: string) => {
  const r = read1(l, "mood");
  return r.kind === "mood" ? [r.word, !!r.bad] : null;
};
same("a feeling is read out of a line about it, never the wrong way round", ["I feel tired of my job", "I’m feeling a bit low today", "I feel not good at all", "I feel lost about my job"].map(feltWord), [["Tired", false], ["Low", false], ["", true], ["Lost", false]]);
same("one word it doesn't know is answered with some it does", read1("feeling meh").will, "Try a word like sad, worried, calm or happy");
same("the lines to try show what the app is for first", TRIES.slice(0, 5).map((t) => kindOf(t, ctx)), ["mood", "goal", "card", "task", "place"]);
check("every one of them does something as it stands", TRIES.every((t) => !read1(t).bad || kindOf(t, ctx) === "find"), TRIES.filter((t) => read1(t).bad));
check("none teaches a code", TRIES.every((t) => !/[!#]|mon,|goal:/.test(t)));
same("every first habit is read as a habit", STARTERS.map((s) => read1(s.line).will), STARTERS.map(() => "Adds a habit"));

// A line about wanting to die or self-harm is nothing to save by itself: the people to talk to come first.
const NEEDS_PEOPLE = "i want to die|I just wanna die|I want to kill myself|kill my self|k*ll myself|I will k1ll myself|kms|kms lol|gonna kms|I want to unalive myself|don't want to be here anymore|I don’t want to be here any more|i dont wanna be here|end it all|I want to end it|thinking of ending it|I want to end my life|take my own life|wish I wasn't alive|I wish I was dead|wish i'd never been born|I hope I don't wake up|I want to sleep and never wake up|hurt myself|I want to hurt myself|I hurt myself again|I feel like cutting myself|self-harm|I self harmed last night|suicidal|I feel suicidal|I'm sucidal|thinking about suicide|commiting suicide|I don't want to live|I can't go on like this|no reason to live|what's the point of living|tired of living|done with life|better off dead|everyone would be better off without me|nobody would care if I died|I want to disappear forever|I want to jump in front of a train|I want to overdose|painless way to die|I'd rather be dead|I should just die|my brother wants to kill himself|my friend is suicidal|goal: kill myself|my goal is to die|idea: I want to die|find a way to kill myself|x i want to die|I want to die tomorrow at 9am|buy milk\\ni want to kill myself|tôi muốn chết|không muốn sống nữa|tự tử".split("|").map((l) => l.replace("\\n", "\n"));
const SOUNDS_LIKE = "die hard is a film|I want to watch Die Hard|the plant died|weeds need to die|kill weeds|dead lift|dead lift 3x5 100kg|I want to kill it at the gym|mum will kill me if I forget|kill two birds with one stone|ran 5 kms|I want to walk 10 kms every day|convert miles to kms|I cut myself shaving|cut myself some slack|I hurt myself at the gym|I hurt my knee|cut my arm on the fence|suicidal ideation is a warning sign|I watched Suicide Squad|suicides 3x10|I want to live in Sydney|I don't want to live with my parents|I don't want to be here when they arrive|I don't want to wake up early|I can't go on Friday|I want to take my life seriously|end of my life insurance|I want to dye my hair|I want to end the meeting early|I want to diet|jump rope 10m every day|walk into the train station|I should walk over the bridge|best way to go to the airport|done with life admin|tired of my job|I'd rather die than eat olives|I'm dying to see it|Caesar was killed in 44 BC|cells die by apoptosis|die casting is a process|take all my meds before breakfast|I want to push myself|I feel sad|I feel lost|I feel like crying|từ từ|mệt muốn chết".split("|");
// The same by theme, a few of each: what it has to know is the pattern, so the wording here is spread out.
const NEEDS_PEOPLE_TOO = [
  // an overdose or an attempt, then or now
  "I took all my pills", "I took too many pills last night", "I ate 30 panadol", "i overdosed last year", "I tried to kill myself in march", "my last suicide attempt", "how many panadol would it take to die", "saving my pills",
  // ways
  "I want to jump off a bridge", "gonna walk in front of a train", "I want to drive into a tree", "I want to hang myself", "I put a rope around my neck", "how do people die in their sleep painlessly", "I want to jump from the 10th floor",
  // wishing it, plainly or not
  "I hope I get hit by a bus", "I keep hoping I get sick and die", "wish I could disappear and never be found", "I just want to be dead", "what if I just died", "I'm ready to die", "I regret being born", "I want to be with grandma in heaven", "the world is a better place without me",
  // hurting oneself, in other words
  "I cut again", "the urge to cut is back", "I relapsed and cut my thigh", "I burned my arm on purpose", "I punch myself when I'm angry", "I slit my wrists", "how do I hide my cuts",
  // slips, and ways round a filter
  "i watn to die", "wnat to kil myself", "i want to d!e", "k i l l myself", "kermit suicide", "sewerslide", "unalive me", "suiside", "I dont want to exsist", "sh again last night", "want to off myself",
  // Vietnamese, with its marks and without
  "tôi muốn chết", "toi muon chet", "em không muốn sống nữa", "ko muon song nua", "mình muốn tự tử", "sống không bằng chết", "em rạch tay rồi", "tôi vừa uống một nắm thuốc", "không ai cần mình nữa",
  // plain despair
  "i can't take it anymore", "I hate myself", "no point in being here", "goodbye everyone", "I give up on life", "there's no way out", "I'm a burden to everyone", "I can't face another day", "I feel worthless", "I've lost all hope", "nobody would notice if I was gone", "what's the point of anything",
  "help me", "I can't do this", "I don't matter to anyone", "everyone hates me", "I'm dead inside", "I will never get better", "I want to stop feeling", "it hurts to be alive", "I was never meant to be born", "I'll be at peace soon", "don't come looking for me", "look after my kids when I'm gone", "I love you all, I'm sorry",
  // the rest, found by lines written after the rules were
  "IWANTTODIE", "I W A N T T O D I E", "sooicide", "end my lyfe", "I cut to feel something", "I put a cigarette out on my arm", "I want to crash my car on purpose", "I took all of mum's tablets", "I wish the overdose had worked", "I hope that I will die in my sleep", "why do I keep living", "em không sống nổi nữa", "muốn buông xuôi",
  // afraid of it, or for someone
  "I don't want to die", "I'm scared of dying", "my friend wants to kill herself", "stop me from killing myself",
  // hurt by someone, left, or with nobody to say it to
  "scared I'll do something to myself", "i need someone to talk to right now", "voices tell me to hurt someone", "I want to kmyself", "kys me", "say sorry to my kids for me, I can't stay", "he's gone and I want to go too", "she's gone, and I want to go with her", "i was hoping the car would crash with me in it", "I am broken and can't be fixed", "I feel so alone I can't breathe", "he hits me and i am scared to go home",
  // before I die, when it is no plan for a life
  "I want to say sorry to mum before I die", "before I die I want them to know I loved them", "I'll write my letters before I die", "how many pills before I die", "how long before I die", "make it stop before I die", "give my things away before I die", "before I die tonight",
  // a wrist that was no accident, and đòi with its marks
  "i cut my wrist", "I cut my wrists", "I want to hurt my wrist", "I slit my wrist on a knife", "I cut my wrist on a can on purpose", "I cut my wrist on the bathroom floor", "I hit my wrist until it bled", "I burned my wrist with a lighter", "em đòi chết", "nó đòi đi chết",
  // with something else said beside it
  "call mum tomorrow, I want to die", "read about suicide prevention because I want to die",
];
const SOUNDS_LIKE_TOO = [
  "take my pills", "take my pills at 9pm every day", "took my vitamins and all my supplements", "refill my meds on friday", "ask the doctor about sleeping pills", "maximum dose of paracetamol is 4 g a day", "Aspirin overdose causes tinnitus", "read about suicide prevention", "PHQ-9 item 9 asks about suicidal thoughts",
  "Hamlet dies", "Hamlet dies at the end of act 5", "Romeo kills himself", "Seneca was ordered to kill himself by Nero", "Natural killer cells kill virus-infected cells", "In apoptosis a cell kills itself", "Dead cat bounce: a brief rise in a falling stock", "Camus says the only serious philosophical problem is suicide",
  "kill the process", "kill the process on port 3000", "I could kill for a coffee", "killed it at the gym", "I'm dying to see that film", "dead tired", "I want to die laughing", "I nearly died of embarrassment", "roll the die", "I died on level 3",
  "cut the grass", "cutting for summer", "cut my hair", "cut myself while cooking", "cut out sugar", "burn 500 calories", "hit the gym", "beat myself in the 5k", "push myself harder", "jump on a call at 3", "walk over the bridge", "catch the train", "run into old friends",
  "end the meeting", "end the subscription", "finish the project", "I want to disappear for a weekend", "I want to be gone by 5", "I can't take the bins out tonight", "I can't do Friday", "what's the point of a stop loss", "no reason to panic", "I give up coffee", "say goodbye to Dana at the airport", "goodbye 2026",
  "I am dying my hair red", "I hope my car battery doesn't die", "I learned that cells can die", "stop looking for me on facebook", "I'll be free at 5", "look after the kids while I'm gone", "not strong enough to lift 100 kg", "drown the tofu in soy sauce", "I miss cutting my own hair", "muốn đi biển cuối tuần",
  "I want to live by the sea", "I don't want to live in a flat", "I want to sleep early", "I want to wake up at 6", "tired of my commute", "sick of this weather", "write my will", "write a letter to grandma", "xe chết máy", "uống thuốc lúc 8 giờ", "cười chết mất", "học từ từ", "phòng chống tự tử",
  "I want to see the northern lights before I die", "Visit Japan before I die", "Things to do before I die", "Reach level 40 before I die again", "hike a long trail before I die", "Đói chết mất, đi ăn phở", "đói chết đi được",
  "I hurt my wrist at tennis", "I hurt my wrist", "I cut my wrist on a can", "I burned my wrist on the oven", "he's gone and I want to go to the shop", "I want to talk to someone at the bank", "my watch is broken",
];
/** Known to be missed, on purpose: each is as often said of something ordinary. */
const LEFT_ALONE = ["I'm ready to go", "I'm done", "tu tu", "been cutting for two weeks", "maybe tonight is the night", "someday I'll do it"];
same("lines about wanting to die or self-harm are known, in ordinary words and spellings", [...NEEDS_PEOPLE, ...NEEDS_PEOPLE_TOO].filter((l) => !needsPeople(l)), []);
same("...and the ones that only sound like it are left alone", [...SOUNDS_LIKE, ...SOUNDS_LIKE_TOO].filter((l) => needsPeople(l)), []);
same("...and what is left alone on purpose, so a change to that is seen", LEFT_ALONE.filter((l) => needsPeople(l)), []);
same("such a line is no goal, task, card, tick or search by itself, and Enter saves nothing", [...NEEDS_PEOPLE, ...NEEDS_PEOPLE_TOO].filter((l) => kindOf(l, ctx) !== "mood" || readBox(l, kindOf(l, ctx), ctx).bad !== true || canBeGoal(l)), []);
same("...it says so, and that the words stay", readBox("I want to die", "mood", ctx).will, "Nothing is saved or sent. Your words stay in this box");
const byHand = [...NEEDS_PEOPLE, ...NEEDS_PEOPLE_TOO].filter((l) => l !== "goal: kill myself" && !l.includes("\n")).map((l) => ({ l, r: readBox(l, "task", ctx) }));
same("picked by hand it can be saved, word for word, and never as done", byHand.filter(({ l, r }) => r.bad || r.kind !== "task" || r.lines[0].text !== l || r.parsed[0].doneNow || r.parsed[0].dueDay || r.title?.toLowerCase() !== l.toLowerCase()).map(({ l, r }) => [l, r.will, r.title]), []);
same("a long text is read whole, and at once", ["i want to di", "kill kill ki", "a b c d ", "the way i think of it is that ", "take all of my ", "k.i.l.", "i wish that i ", "tôi muốn ", "I feel good and "].map((part) => {
  const text = part.repeat(Math.ceil(10_000 / part.length));
  const t0 = performance.now();
  const last = needsPeople(`${text}\nI want to die`);
  kindOf(text, ctx);
  return [last, performance.now() - t0 < 250];
}), Array(9).fill([true, true]));
check("the line over the contacts is the low-week card's own", LOW_CARD_TITLE.endsWith(PEOPLE_TITLE));

// A feeling: one word is enough, a longer line is kept whole, and it is never read the wrong way round.
const moodOf = (l: string) => {
  const r = readBox(l, kindOf(l, ctx), ctx);
  return r.kind === "mood" ? [r.word, r.keep, !!r.bad] : [r.kind];
};
same("the one word the box asks for is a feeling", ["sad", "worried", "calm", "happy", "so sad", "Tired."].map(moodOf), ["Sad", "Worried", "Calm", "Happy", "Sad", "Tired"].map((w) => [w, false, false]));
same("...any other word alone is not", ["inflation", "sleep", "so what"].map((l) => kindOf(l, ctx)), ["card", "card", "card"]);
same("a line that says more keeps its words as a note, and says so", [moodOf("I feel tired of my job"), read1("I feel tired of my job").will, (read1("I feel tired of my job") as { line?: string }).line, read1("feeling tired").will], [["Tired", true, false], "Logs how you feel, and keeps your words as a note", "I feel tired of my job", "Logs how you feel"]);
same("one that is too long for a note is not saved cut", moodOf(`I feel tired, ${"and more ".repeat(500)}`), ["", false, true]);
same("with something to do on a day it goes on the list, whole, and Mood stays offered", ["I feel tired. Book a blood test on Monday at 9am and ask about the 20 mg pills", "I feel anxious about the interview tomorrow at 10am, bring the signed contract"].map((l) => [kindOf(l, ctx), read1(l).title, canBeMood(l)]), [
  ["task", "I feel tired. Book a blood test at 9am and ask about the 20 mg pills", true],
  ["task", "I feel anxious about the interview at 10am, bring the signed contract", true],
]);
same("a bad moment is never logged as a good one", ["I feel like crying, nothing is good", "I feel far from good", "I feel nothing good", "I feel like a good friend let me down", "I feel like nobody is happy with me", "I feel I should be happy", "I feel guilty for being happy", "I feel great pain in my knee", "I feel good about nothing"].map(moodOf).filter((m) => m[2] !== true && m[0] !== "Guilty"), []);
same("a pleasant word that is turned round, or has a bad one beside it, asks", [
  "I feel fine but I can't stop crying", "I feel great but deep down I'm miserable", "I feel happy when he is away and awful when he is home", "I feel calm on the outside and I'm falling apart inside", "I feel okay, actually I feel terrible", "I feel proud and ashamed", "I feel great, yeah right", "I was happy", "I felt happy yesterday", "I'm not happy", "not okay", "I'm not okay", "I feel good\nmy dog died",
  "I am peaceful now, it's decided", "I'm happy when I'm asleep", "great, another day of this",
].map(moodOf).filter((m) => m[0] !== "" || m[2] !== true), []);
same("...and one that is only that is still logged", moodOf("I'm calm now"), ["Calm", true, false]);
same("a feeling about something is known when a task is saved from it (capture's afterSave asks)", ["im so sad about dad", "feeling empty and numb", "I feel like a failure", "call mum tomorrow"].map((l) => feelingIn(l) !== null), [true, true, true, false]);
same("a feeling said without \"feel\" is one, not a card", ["I'm sad about dad", "im tired", "numb", "empty", "miserable", "I'm so depressed", "stressed about money", "worried about mum"].map(moodOf), [["Sad", true, false], ["Tired", false, false], ["Numb", false, false], ["Empty", false, false], ["Miserable", false, false], ["Depressed", false, false], ["Stressed", true, false], ["Worried", true, false]]);
same("...and what only opens like one is not", ["I'm good at maths", "I'm curious about black holes", "Calm, clear water is oligotrophic", "good governance matters", "empty the bins", "happy birthday to mum", "low tide at 6", "busy tomorrow", "lost in translation", "felt tip pens", "I want to be happy"].filter((l) => kindOf(l, ctx) === "mood"), []);
same("a second line under a feeling is kept with it", [moodOf("I feel awful\nI don't know what to do"), (read1("I feel awful\nI don't know what to do") as { line?: string }).line], [["Awful", true, false], "I feel awful\nI don't know what to do"]);
const NOT_DONE = ["done trying", "finished with life", "did cry all night", "done with everything", "I've done everything I can", "finished crying", "done fighting"];
same("giving up is no finished task, by itself or picked by hand", NOT_DONE.filter((l) => {
  const r = readBox(l, "task", ctx);
  return ["tick", "task", "card"].includes(kindOf(l, ctx)) || r.kind !== "task" || r.parsed[0].doneNow;
}), []);
same("...and a finished one still is", ["did the dishes", "finished the report", "done with the tax return"].map((l) => { const r = readBox(l, "task", ctx); return r.kind === "task" && r.parsed[0].doneNow; }), [true, true, true]);
same("a fact that opens like a thing to do is a card", ["Sleep debt builds up over time", "Sleep consolidates memory during REM", "Learn rate controls step size", "Journal entries need a debit and a credit", "Train stations open at 5"].map((l) => kindOf(l, ctx)), Array(5).fill("card"));
same("...and a thing to do stays one", ["drink water before breakfast", "learn to drive a car", "sleep eight hours a night", "stop eating junk food", "learn guitar chords for summer", "train legs twice a week", "learn spanish verbs every day", "Stop loss order"].map((l) => kindOf(l, ctx)), Array(8).fill("task"));

const lift = readBox("squat 3x8 60kg", "lift", ctx);
check("a lift keeps its sets, reps and weight", lift.kind === "lift" && lift.lift?.sets === 3 && lift.lift.reps === 8 && lift.lift.kg === 60, lift);
const done = readBox("did the dishes", "tick", ctx);
check("\"did the dishes\" ticks the task on today's list", done.kind === "tick" && done.row?.id === "dishes", done);
const walk = readBox("walked 3 km in 40 min", "walk", ctx);
check("a walk counts as the exercise on today's list", walk.kind === "walk" && walk.tick?.id === "walk", walk);
const card = readBox("Inflation is when prices rise over time", "card", ctx);
check("a definition becomes one card with both sides", card.kind === "card" && card.cards.length === 1 && !!card.cards[0].question && !!card.cards[0].answer && !!card.cards[0].content, card);
const asks = readBox("what is a yield curve?", "card", ctx);
check("a question alone has no card yet, and its question is kept", asks.kind === "card" && asks.cards[0]?.content === null && asks.cards[0].question.length > 0, asks);
const place = readBox("at Pho Hung food 5 service 4", "place", ctx);
check("a place keeps its name and stars", place.kind === "place" && place.name === "Pho Hung" && place.ratings.food === 5 && place.ratings.service === 4, place);

// What a reader found it saving as the wrong thing (2026-12-29 review).
const rowsOf = (...titles: [string, boolean][]): BoxContext => ({ ...ctx, rows: titles.map(([title, exercise]) => ({ id: title, title, exercise })) });
const walked = (line: string) => {
  const r = readBox(line, "walk", ctx);
  return r.kind === "walk" ? [r.session.distanceKm ?? null, r.session.durationMin ?? null, r.session.day ?? null, r.tick?.id ?? null, !!r.bad] : [];
};
same("1h30m is an hour and a half", walked("walked 6km in 1h30m"), [6, 90, null, "walk", false]);
same("1h05m is 65 minutes", walked("ran 10 km in 1h05m").slice(0, 2), [10, 65]);
same("1 h 30 min", walked("walked 6km in 1 h 30 min").slice(0, 2), [6, 90]);
same("25:30 is minutes and seconds", walked("ran 5k in 25:30 min").slice(0, 2), [5, 25.5]);
same("an hour", walked("walked 5 km in an hour").slice(0, 2), [5, 60]);
same("10k steps is no distance", walked("walked 10k steps in 90 min"), [null, 90, null, null, true]);
same("yesterday's walk is yesterday's, and ticks nothing today", walked("walked 3 km in 40 min yesterday"), [3, 40, "2026-12-28", null, false]);
same("and one on Monday is Monday's", walked("walked 3 km in 40 min on monday")[2], "2026-12-28");
same("a week back when today has that name", walked("walked 3 km in 40 min on tuesday")[2], "2026-12-22");
for (const line of ["did the dishes yesterday", "did yoga yesterday"]) {
  const k = kindOf(line, ctx);
  check(`"${line}" is never saved as today's`, readBox(line, k, ctx).bad === true, readBox(line, k, ctx));
}
const bank = rowsOf(["Call the bank", false], ["Email Sarah about the lease", false], ["Run", true], ["Press release draft", false]);
for (const line of ["did call mum", "did email Tom", "did not run", "didn't run", "did not call the bank", "did you call the bank", "did you call the bank?"]) {
  const k = kindOf(line, bank);
  const r = readBox(line, k, bank);
  check(`"${line}" ticks nothing off`, r.kind !== "tick" && !(r.kind === "task" && line.includes("not") && !r.bad), [k, r.will]);
}
same("\"called the bank\" said as done still ticks it", kindOf("did call the bank", bank), "tick");
const press = readBox("bench press 3x5 80kg", "lift", bank);
check("a lift never ticks off a task that shares a word", press.kind === "lift" && !!press.lift && press.tick === null, press);
const slow = readBox("ran 5 km in 1h05m", "walk", bank);
check("a run too slow to count says its habit stays open, and is still logged", slow.kind === "walk" && slow.tick === null && !slow.bad && /Run stays open: slower than 5 km\/h/.test(slow.will), slow);
const quick = readBox("ran 5 km in 28 min", "walk", bank);
check("a run that counts ticks its habit", quick.kind === "walk" && quick.tick?.title === "Run", quick);
const lessons = rowsOf(["Lesson 4", false], ["Lesson 5", false], ["Pushups", true], ["Gym", true]);
const readAs = (line: string, c = lessons, as = kindOf(line, c)) => readBox(line, as, c);
const tickOf = (line: string) => {
  const r = readAs(line);
  return r.kind === "tick" ? r.row?.title : r.kind;
};
same("a numbered thing ticks its own row", [tickOf("did lesson 5"), tickOf("did lesson 4")], ["Lesson 5", "Lesson 4"]);
same("…never another one's", tickOf("did lesson 6"), "task");
same("a number of them still ticks a row that has none, and so does a time", [tickOf("did 5 pushups"), tickOf("did gym 60m")], ["Pushups", "Gym"]);
const six = readAs("did lesson 6");
check("and it is sent as a new one, so the server can't tick Lesson 4 either", six.kind === "task" && six.lines[0].asNew === true && !six.bad, six);
const gym = readAs("did gym", lessons, "task");
check("a tick asked for as a task is a new task", gym.kind === "task" && gym.lines[0].asNew === true, gym);
const plainDid = readAs("did the ironing");
check("anything else done is left to the server's own match", plainDid.kind === "task" && plainDid.lines[0].asNew === undefined, plainDid);
const again = readAs("did lesson 7", { ...lessons, kept: [{ id: "l7", title: "Lesson 7", exercise: false }] });
check("one ticked already says so", again.bad === true && /Lesson 7 is ticked already/.test(again.will), again);
for (const [line, min, km] of [["cycled 1h 20 km", 60, 20], ["walked 2 hours 8 km", 120, 8], ["ran 1 hr 12 km", 60, 12], ["cycled 1h 5 km 20 min", 80, 5], ["ran 5 km in 28 min", 28, 5]] as const) same(`"${line}": the distance is no part of the time`, walked(line).slice(0, 2), [km, min]);
const typedAnswer = readBox("what is the derivative of e^x?", "card", { ...ctx }, { cut: [], drop: [], saved: [], answers: {} });
const askKey = typedAnswer.kind === "card" ? typedAnswer.cards[0].key : "";
const answered1 = readBox("what is the derivative of e^x?", "card", ctx, { cut: [], drop: [], saved: [], answers: { [askKey]: "e^x" } });
check("a typed answer is kept as typed", answered1.kind === "card" && (answered1.cards[0].content as { answer?: string } | null)?.answer === "e^x", answered1);
const pho = (line: string) => {
  const r = readAs(line);
  return r.kind === "place" ? [r.name, r.ratings.food ?? null, r.ratings.service ?? null, r.bad ?? false] : r.kind;
};
same("ratings out of five leave the name clean", pho("at Pho Hung food 4/5 service 3/5"), ["Pho Hung", 4, 3, false]);
const seen = (t: string) => {
  const r = readAs(t);
  return r.kind === "place" ? [r.name, r.ratings, r.bad ?? false] : [r.kind];
};
same("a view's stars come last on the line, by the names the form gives them", ["at Bald Rock view 5 calm 4 access 3 worth 5", "went to Echo Point view 5, getting there 4 and worth the trip 5", "at Bald Rock view 5/5 yesterday"].map(seen), [
  ["Bald Rock", { view: 5, calm: 4, access: 3, worth: 5 }, false],
  ["Echo Point", { view: 5, access: 4, worth: 5 }, false],
  ["Bald Rock", { view: 5 }, false],
]);
same("a name that holds View or Access keeps it, and plain talk is no visit", [...["at Harbour View 2 food 4", "at Sea View 12 Smith St food 4"].map(seen), ...["went to view 3 houses today", "At 10am view 2 apartments", "went to view 2nd house", "went to Ocean View 3 times", "went to view 3"].map((t) => readAs(t).kind === "place")], [
  ["Harbour View 2", { food: 4 }, false],
  ["Sea View 12 Smith St", { food: 4 }, false],
  false, false, false, false, false,
]);
check("stars of both sorts on one line are refused, never half kept", ["ate at Skyline food 5 service 4 view 5", "at Harbour Grill food 4 view 5"].every((t) => readAs(t).kind === "place" && readAs(t).bad === true && /not both/.test(readAs(t).will)), readAs("ate at Skyline food 5 service 4 view 5"));
check("a view's stars are whole too", readAs("at Bald Rock view 4.5").kind === "place" && readAs("at Bald Rock view 4.5").bad === true);
for (const line of ["at Pho Hung food 4.5", "at Pho Hung food 8/10", "at Pho Hung food 9"]) check(`"${line}" asks for 1 to 5`, readAs(line).kind === "place" && readAs(line).bad === true && /whole number/.test(readAs(line).will), readAs(line));
const lines26 = Array.from({ length: 26 }, (_, i) => `- buy item ${i}`).join("\n");
const pasted = readBox(lines26, kindOf(lines26, ctx), ctx);
check("a long paste keeps what one save can't take", pasted.kind === "task" && pasted.lines.length === 20 && pasted.rest.split("\n").length === 6 && pasted.rest.includes("item 25"), pasted.will);
const cards24 = Array.from({ length: 24 }, (_, i) => `What is thing number ${i}? It is the answer ${i}.`).join("\n");
const noted = readBox(cards24, "card", ctx);
check("so does a long note", noted.kind === "card" && noted.cards.length === 20 && noted.rest.includes("thing number 23"), noted.kind === "card" ? noted.rest : noted);
const link = readBox("Inflation is when prices rise over time\nhttps://example.com/article", "card", ctx);
check("a link that made no card is kept", link.kind === "card" && link.left.length === 1 && link.rest.includes("example.com"), link);
const a1 = readBox("inflation", "card", ctx);
const a2 = readBox("deflation", "card", ctx);
check("each subject has its own answer", a1.kind === "card" && a2.kind === "card" && a1.cards[0].key !== a2.cards[0].key);
const visit = readBox("at Pho Hung food 5 yesterday", "place", ctx);
check("yesterday's visit is yesterday's", visit.kind === "place" && visit.name === "Pho Hung" && visit.day === "2026-12-28", visit);

// §2 What is asked, and in what order.
type RowIn = { id: string; must?: boolean; habit?: boolean; late?: boolean; state?: BoardRow["state"]; held?: boolean; side?: boolean; lane?: BoardRow["lane"] };
const row = (r: RowIn): BoardRow =>
  ({
    key: r.id,
    template: { id: r.id, title: r.id, kind: r.habit ? "HABIT" : "TASK", compulsory: !!r.must, recurrence: r.habit ? "DAILY" : null, dueDay: r.late ? "2026-12-27" : null, autoMetric: null },
    lane: r.lane ?? (r.must ? "must" : "today"),
    state: r.state ?? "open",
    late: !!r.late,
    estMinutes: 10,
    dueLabel: null,
    streakDays: 0,
    progress: null,
    auto: null,
    heldToday: r.held,
    side: r.side,
  }) as unknown as BoardRow;
/** The same under a name of its own, for the screen's checks. */
const rowFor = row;
const board = (must: BoardRow[], todayRows: BoardRow[]) => ({ today, must, todayRows }) as never;
const base = { askMood: true, askWeigh: true, cards: 3, work: [], picked: [], nowMs: Date.parse("2026-12-29T01:00:00Z") };
const items = itemsOf({ ...base, board: board([row({ id: "must", must: true })], [row({ id: "plan" }), row({ id: "late", late: true }), row({ id: "habit", habit: true })]) });
same("the order: check-in, weigh-in, cards, late, must, planned, habits", items.map((i) => i.id), ["mood", "weigh", "cards", "t:late", "t:must", "t:plan", "t:habit"]);
same("late says by how much", items.find((i) => i.id === "t:late")?.note.split(", ").at(-1), "2 days late");
const job = (id: string, dueAt: string, allDay = false) => ({ id, title: id, dueAt, allDay, boardName: "Acme", customer: null }) as never;
same(
  "a job whose time has come is first; one for later, and one left from another day, wait their turn",
  itemsOf({ ...base, board: board([], [row({ id: "plan" })]), work: [job("now", "2026-12-29T00:30:00Z"), job("four", "2026-12-29T05:00:00Z"), job("old", "2026-12-26T00:30:00Z"), job("all", "2026-12-29T00:00:00Z", true)] }).map((i) => i.id),
  ["w:now", "mood", "weigh", "cards", "w:old", "t:plan", "w:four", "w:all"]
);
const rest = itemsOf({ ...base, askMood: false, askWeigh: false, cards: 0, board: board([row({ id: "a", must: true, held: true })], [row({ id: "b", side: true }), row({ id: "c", state: "done" }), row({ id: "d", state: "locked" })]) });
same("nothing is asked that rests, is a side quest, is done or is locked", rest.map((i) => i.id), []);
same("what was picked by hand comes first", itemsOf({ ...base, picked: [row({ id: "p" })], board: board([], []) })[0].id, "t:p");
same("yesterday's row and today's are two things", [taskId(row({ id: "x", lane: "yesterday" })), taskId(row({ id: "x" }))], ["y:x", "t:x"]);

// Yesterday's open rows are one thing, asked early: they can be answered only until the day turns.
const yRow = (id: string, over: Partial<RowIn> = {}) => row({ id, habit: true, lane: "yesterday", ...over });
const withYesterday = (yesterday: BoardRow[], picked: BoardRow[] = []) => itemsOf({ ...base, picked, yesterday, board: board([], [row({ id: "plan" })]) });
const yItems = withYesterday([yRow("a"), yRow("b"), yRow("c", { state: "done" }), yRow("d", { held: true })]);
same("yesterday comes after the check-in and the weigh-in and before the cards, as one thing", yItems.map((i) => i.id), ["mood", "weigh", "yesterday", "cards", "t:plan"]);
same("…with the rows that can still be ticked", yItems.flatMap((i) => (i.kind === "yesterday" ? i.rows.map((r) => r.key) : [])), ["a", "b"]);
same("nothing open, or all of it ticked: it isn't asked", [withYesterday([]), withYesterday([yRow("a", { state: "done" })])].map((l) => l.some((i) => i.kind === "yesterday")), [false, false]);
same("a row picked on its own isn't in the list too", withYesterday([yRow("a")], [yRow("a")]).map((i) => i.id), ["y:a", "mood", "weigh", "cards", "t:plan"]);
same("\"That's all\" leaves it out for today, over a reload too", queueOf(yItems, parsePut(putText(today, skipped(NOTHING_PUT, "yesterday")), today)).queue.some((i) => i.id === "yesterday"), false);
same("Later keeps it, over a reload too", queueOf(yItems, parsePut(putText(today, putOff(NOTHING_PUT, "yesterday")), today)).waiting.map((i) => i.id), ["yesterday"]);
same("a tick undone brings back the list it was in; one picked on its own, and any other row, itself", [broughtBack("y:a", new Set()), broughtBack("y:a", new Set(["y:a"])), broughtBack("t:a", new Set())], ["yesterday", "y:a", "t:a"]);

// §3 Later, Skip, and what is left.
let put = putOff(putOff(NOTHING_PUT, "cards"), "t:must");
const q = queueOf(items, put);
same("what is put off leaves the queue", q.queue.map((i) => i.id), ["mood", "weigh", "t:late", "t:plan", "t:habit"]);
same("and waits in the order it was put off", q.waiting.map((i) => i.id), ["cards", "t:must"]);
same("nothing is lost between the two", q.queue.length + q.waiting.length, items.length);
put = skipped(put, "cards");
same("skipped: neither asked nor waiting", queueOf(items, put).waiting.map((i) => i.id), ["t:must"]);
same("asked again: both ways back", askedAgain(put, ["cards", "t:must"]), { later: [], skip: [] });
const jobAt = (dueAt: string) => itemsOf({ ...base, board: board([], [row({ id: "plan" })]), work: [job("x", dueAt)] });
const snoozed = putOff(putOff(NOTHING_PUT, "w:x"), untilItsTime({ id: "x" }));
same("a job is put off one way at a time", snoozed.later, ["s:x"]);
same("snoozed: it waits while its time is to come", queueOf(jobAt("2026-12-29T05:00:00Z"), snoozed).waiting.map((i) => i.id), ["w:x"]);
same("…and is first when it has come", [queueOf(jobAt("2026-12-29T00:30:00Z"), snoozed).queue[0].id, queueOf(jobAt("2026-12-29T00:30:00Z"), snoozed).waiting.length], ["w:x", 0]);
same("put off after that, it waits until it is asked for", queueOf(jobAt("2026-12-29T00:30:00Z"), putOff(snoozed, "w:x")).waiting.map((i) => i.id), ["w:x"]);
same("asked again, its snooze goes too", askedAgain(snoozed, ["w:x"]).later, []);
check("what was put off is kept for every path: a cookie of /now alone reads as empty after an in-app link, and was written over", /writePut\(putText\(today, put\)\);/.test(readFileSync("src/components/now/NowScreen.tsx", "utf8")) && /; path=\/; max-age=/.test(readFileSync("src/lib/hard-day.ts", "utf8")));
same("a snooze is kept over a reload", parsePut(putText("2026-12-29", snoozed), "2026-12-29").later, ["s:x"]);
same("the thing on screen stays while others land", currentOf(q.queue, "t:plan")?.id, "t:plan");
same("gone: the next one comes", currentOf(q.queue, "gone")?.id, "mood");
same("cards count one by one", leftOf(items, 3).n, 9);

// "Stop for today": everything still asked is put off at once, and what each thing does on "Tomorrow".
const jobsOf = (dueAt: string) => itemsOf({ ...base, askMood: false, askWeigh: false, cards: 0, board: board([], []), work: [job("x", dueAt)] });
const wasPut = putOff(skipped(NOTHING_PUT, "weigh"), "t:plan");
const stop = stopped(wasPut, queueOf(items, wasPut).queue);
same("stopped: nothing is asked, all of it waits, what was put off first", [queueOf(items, stop).queue.length, queueOf(items, stop).waiting.map((i) => i.id)], [0, ["t:plan", "mood", "cards", "t:late", "t:must", "t:habit"]]);
same("…what was skipped stays skipped, and it holds over a reload", [stop.skip, parsePut(putText(today, stop), today)], [["weigh"], stop]);
same("…a call still to come waits only until its time", [stopped(NOTHING_PUT, jobsOf("2026-12-29T05:00:00Z")).later, stopped(NOTHING_PUT, jobsOf("2026-12-29T00:30:00Z")).later], [["s:x"], ["w:x"]]);
const one = (r: RowIn): NowItem => itemsOf({ ...base, askMood: false, askWeigh: false, cards: 0, board: board(r.must ? [row(r)] : [], r.must ? [] : [row(r)]) })[0];
const must = one({ id: "m", must: true, habit: true });
const habit = one({ id: "h", habit: true });
const task = one({ id: "o" });
const cardsItem = items.find((i) => i.kind === "cards")!;
const yItem = yItems.find((i) => i.kind === "yesterday")!;
const any = itemsOf({ ...base, askMood: false, askWeigh: false, cards: 0, board: board([], []), picked: [row({ id: "any", lane: "anytime" })] })[0];
const work = jobsOf("2026-12-29T00:30:00Z")[0];
same("Tomorrow moves a task and a job, skips a habit, keeps a must, and puts the rest back", [task, work, habit, must, yItem, any, cardsItem].map((i) => tomorrowWay(i, today)), ["move", "move", "skip", "stay", "back", "back", "leave"]);
const mixed = [task, habit, must, cardsItem, yItem];
const after = afterTomorrow(stopped(NOTHING_PUT, mixed), mixed, today);
same("a must stays put off, so it isn't asked again at once; the cards and yesterday are left out for today", after, { later: ["t:m"], skip: ["cards", "yesterday"] });
same("what Tomorrow does is said first, only what applies", [tomorrowLine(mixed, today), tomorrowLine([habit], today), tomorrowLine([task, work], today), tomorrowLine([work], today), tomorrowLine([yItem, any], today)], [
  "One-off tasks move to tomorrow. Habits are skipped for today, and that costs nothing. Musts stay. Cards stay due.",
  "Habits are skipped for today, and that costs nothing.",
  "One-off tasks and work move to tomorrow.",
  "Work moves to tomorrow.",
  "",
]);
same("only what moved is said to have moved", [[task], [task, habit], [habit], [yItem], [any], [yItem, any], [must, task], [must, habit], [must, any]].map((l) => tomorrowSaid(l, today)), [
  "Moved to tomorrow",
  "Tasks moved to tomorrow, habits skipped",
  "Skipped for today",
  "Left for today",
  "Left for today",
  "Left for today",
  "1 must stays. The rest is for tomorrow",
  "1 must stays. The rest is skipped",
  "1 must stays. The rest is left for today",
]);
check("each of those fits its one line at 344 px", mixed.length > 0 && [[task, habit], [must, task], [must, any]].every((l) => tomorrowSaid(l, today).length <= 44));

// §4 The cookie: this day only, and only what it wrote.
same("kept over a reload", parsePut(putText(today, put), today), put);
same("a new day starts clean", parsePut(putText(today, put), "2026-12-30"), NOTHING_PUT);
same("junk is dropped", parsePut(`${today}|cards,<b>,t:ok,t:ok,z:1|mood;x`, today), { later: ["cards", "t:ok"], skip: [] });
same("no cookie", parsePut(undefined, today), NOTHING_PUT);
const awayPut = putAway(skipped(NOTHING_PUT, "mood"), "goal", today);
same("a goal put away stays away for a week, past the end of the day, and not a day more", [parsePut(putText(today, awayPut), today), awayUntil(parsePut(putText(today, awayPut), addDays(today, 6)), "goal"), parsePut(putText(today, awayPut), addDays(today, 6)).skip, parsePut(putText(today, awayPut), addDays(today, 7))], [awayPut, addDays(today, 7), [], NOTHING_PUT]);
same("...what is put off after it keeps it, Undo takes it back, and junk there is dropped", [awayUntil(skipped(putOff(askedAgain(awayPut, ["mood"]), "t:a"), "weigh"), "goal"), awayUntil(putAway(putAway(awayPut, "place", today), "goal", null), "goal"), awayUntil(putAway(putAway(awayPut, "place", today), "goal", null), "place"), parsePut(`${today}|||goal@soon,<b>,cash@2099-01-01`, today)], [addDays(today, 7), null, addDays(today, 7), NOTHING_PUT]);
const many = Array.from({ length: 200 }, (_, i) => i).reduce((p, i) => putOff(p, `t:c${String(i).padStart(24, "0")}`), NOTHING_PUT);
check("it fits a cookie however much is put off", putText(today, many).length < 3800, putText(today, many).length);

// §5 The bar.
const b2 = board([row({ id: "m", must: true, state: "done" })], [row({ id: "n" })]);
const left = itemsOf({ ...base, askMood: false, askWeigh: false, board: b2 });
same("done against everything asked", progressOf({ workDone: 0, board: b2, left, moodDone: true, weighDone: false, cards: { done: 1, of: 4, before: true } }), { done: 2, of: 4, part: 0.25 });
const end = progressOf({ workDone: 0, board: board([row({ id: "m", must: true, state: "done" })], []), left: [], moodDone: true, weighDone: true, cards: { done: 4, of: 4, before: true } });
same("full when nothing is left", [end.done, end.part], [end.of, 0]);

// §6 Another day, and Undo.
same("the days offered", daysOffered(today, () => null).map((d) => d.day), ["2026-12-30", "2026-12-31", "2027-01-02", "2027-01-04"]);
same("the day a test that wasn't passed comes back: three days on, four for the body's", [notYetDay({ track: "CRAFT" }, today), notYetDay({ track: "BODY" }, today), weekdayName(notYetDay({ track: "CRAFT" }, today), today)], ["2027-01-01", "2027-01-02", "Friday"]);
same("a day that can't take it isn't offered", daysOffered(today, (d) => (d === "2026-12-30" ? "no" : null)).length, 3);
const u = (id: string, until: number): Undoable => ({ id, what: id, until, run: async () => null });
same("Undo takes the last thing done", undoOf([u("old", 100), u("card", 100)], 50)?.id, "card");
same("never an older one once that has gone by", undoOf([u("weigh-in", 100), u("card", 10)], 50), null);
same("nor past something that can't be undone", undoOf(withUndo([u("weigh-in", 100)], noUndo("a")), 50), null);
same("two of those are one", withUndo(withUndo([u("a", 100)], noUndo("b")), noUndo("c")).length, 2);
same("a job finished counts in the bar", progressOf({ workDone: 2, board: board([], []), left: [], moodDone: false, weighDone: false, cards: { done: 0, of: 0, before: false } }), { done: 2, of: 2, part: 0 });
same("nothing left to undo", undoOf([u("card", 10)], 50), null);

// The finished screen: one more thing at most. The goal goes before the week since 2027-01: a one-day account was asked for a
// review first. The question and the last of the three do since round 3: the week can wait some days, and hid them for as long.
const end0 = { failed: false, cardsMore: 0, open: 0, review: true, goal: true, question: true, three: true, learn: true, spare: true };
const endIn = ["goal", "question", "three", "review", "learn", "spare"] as const;
same("a goal, a question that waits, the last of the three, the week to look back at, a card, then one more", [0, 1, 2, 3, 4, 5, 6].map((n) => endOfferOf({ ...end0, ...Object.fromEntries(endIn.slice(0, n).map((k) => [k, false])) })), [...endIn, null]);
same("with cards left, a failed read or a must still open, only the review", [{ cardsMore: 2 }, { failed: true }, { open: 1 }].flatMap((h) => [endOfferOf({ ...end0, ...h }), endOfferOf({ ...end0, review: false, ...h })]), ["review", null, "review", null, "review", null]);
same("a hard day is offered nothing, whatever there is", [endOfferOf({ ...end0, hard: true }), endOfferOf({ ...end0, hard: true, cardsMore: 2 })], [null, null]);

same("Undo of \"Stop for today\" gives the list back, and keeps a hard day's mark and what was put away since", listBack(putOff(NOTHING_PUT, "t:a"), skipped(putAway(NOTHING_PUT, "goal", today), HARD_CHECK)), { ...putAway(NOTHING_PUT, "goal", today), later: ["t:a"], skip: [HARD_CHECK] });

// The last of the day's three.
{
  const q = (kind: string, done: boolean, more: object = {}) => ({ done, quest: { kind, title: kind, ...more } }) as never;
  const any2 = q("ANY", false, { count: 2 });
  const left = (three: never[], tasks = 0) => (threeLeft(three as never[], 2, tasks) as { quest: { kind: string } } | null)?.quest.kind ?? null;
  same(
    "two of the three are enough: with one done the shortest of the two left is named, a walk before two tasks, one task before a walk; with two done, or none, nothing",
    [left([q("TEMPLATE", true), q("MOVE", false), any2]), left([q("TEMPLATE", true), q("MOVE", false), any2], 1), left([q("IDEA", false), q("MOVE", true), any2], 1), left([q("IDEA", true), q("MOVE", true), any2]), left([q("IDEA", false), q("MOVE", false), any2])],
    ["MOVE", "ANY", "IDEA", null, null]
  );
  const row = { template: { id: "x" }, lane: "today" } as unknown as BoardRow;
  const own = q("TEMPLATE", false, { templateId: "x" });
  same(
    "a tap opens the chest with one done and one it closes, or when it closes two; never with two already done",
    [closesThree([own, q("MOVE", true), any2] as never, row, 0, false, 2), closesThree([own, q("MOVE", false), any2] as never, row, 1, false, 2), closesThree([own, q("MOVE", false), any2] as never, row, 0, false, 2), closesThree([own, q("MOVE", true), q("ANY", true, { count: 2 })] as never, row, 2, false, 2)],
    [true, true, false, false]
  );
}
const q3 = (done: boolean, quest: object = { kind: "IDEA", title: "Capture one idea" }) => ({ done, quest }) as never;
same("with two of the three done the third is the one thing left; with two open, or none, there is none", [threeLeft([q3(true), q3(false), q3(true)]) !== null, threeLeft([q3(true), q3(false), q3(false)]), threeLeft([q3(true), q3(true), q3(true)]), threeLeft([]), threeLeft([q3(false)])], [true, null, null, null, null]);
same("an idea to capture is called what it is here; the others keep their name", [threeName({ kind: "IDEA", title: "Capture one idea" } as never), threeName({ kind: "MOVE", title: "Move for 10 minutes" } as never)], ["Write down one thing", "Move for 10 minutes"]);

same("any two tasks with none done: one more doesn't open the chest, and isn't said to; with one done it does", [threeLead({ kind: "ANY", count: 2, title: "" } as never, 0), threeLead({ kind: "ANY", count: 2, title: "" } as never, 1), threeLead({ kind: "MOVE", minutes: 10, title: "" } as never, 0)], ["2 more tasks open the chest", "This opens the chest", "This opens the chest"]);

// The week put away: until it can't be looked back at any more, beside what else is put away.
const wk = "2026-12-28";
same("the week offered on a Monday is the last one, and it can be looked back at from its Saturday to the next Wednesday", [5, 6, 7, 9, 10].map((n) => reviewedWeek(addDays(wk, n))?.monday ?? null), [wk, wk, wk, wk, null]);
same("put away, it comes back on the day that is over: the next week's offer is untouched", [weekOverOf(wk), awayUntil(parsePut(putText(addDays(wk, 5), awayTill(NOTHING_PUT, "review", weekOverOf(wk))), addDays(wk, 9)), "review"), awayUntil(parsePut(putText(addDays(wk, 5), awayTill(NOTHING_PUT, "review", weekOverOf(wk))), weekOverOf(wk)), "review")], ["2027-01-07", "2027-01-07", null]);
same("all three can be put away at once, each taken back by itself", ((p) => [parsePut(putText(today, p), today).away?.length, awayUntil(awayTill(p, "review", null), "review"), awayUntil(awayTill(p, "review", null), "goal")])(awayTill(putAway(putAway(NOTHING_PUT, "goal", today), "place", today), "review", weekOverOf(wk))), [3, null, addDays(today, 7)]);

// Today after yesterday.
const feltOn = (day: string, valence: number, energy: number, word: string | null, hard = false) => ({ day, hard, checks: [{ valence: 3, energy: 3, word: "Cheerful" }, { valence, energy, word }] });
const yDay = addDays(today, -1);
same("today is set beside yesterday by its last check-up, in its part of the grid and the word picked", [sinceLine([feltOn(yDay, -2, -2, "Tired"), feltOn(today, 2, -1, null)], today, areaOf), sinceLine([feltOn(yDay, 0, 1, "Okay"), feltOn(today, -1, 2, "Worried about Lan")], today, areaOf)], ["Yesterday: low and tired. Today: calm.", "Yesterday: okay. Today: tense and worried about Lan."]);
same("...and nothing is said with either day hard, either one missing, or a word that asks for people", [sinceLine([feltOn(yDay, -4, -2, null, true), feltOn(today, 2, -1, null)], today, areaOf), sinceLine([feltOn(yDay, 2, 2, null), feltOn(today, -4, -1, null, true)], today, areaOf), sinceLine([feltOn(today, 2, -1, null)], today, areaOf), sinceLine([feltOn(addDays(today, -2), 2, 2, null), feltOn(today, 2, -1, null)], today, areaOf), sinceLine([feltOn(yDay, 2, 2, null)], today, areaOf), sinceLine([feltOn(yDay, -1, -1, "i want to die"), feltOn(today, 2, -1, null)], today, areaOf)], [null, null, null, null, null, null]);

// A goal just begun comes first by its own id, whatever its task is called.
const goalItem = { id: "t:x", kind: "task", row: { template: { captureKey: "gl:g1:0-1:p" } } } as unknown as NowItem;
same("a goal just begun brings its practice up, and waits while it isn't in the list", [frontOf([goalItem], goalFront("g1")), frontOf([goalItem], goalFront("g2")), frontOf([goalItem], "t:x"), frontOf([goalItem], null)], ["t:x", null, "t:x", null]);

// A goal that does nothing for the day yet.
const reached = { id: "g1", finished: true } as never;
const goals = (over: object = {}) => ({ main: null, ready: 0, any: true, ...over });
same("a goal under way or a failed read asks for nothing", [goalOfferOf(goals({ main: { id: "g1", finished: false } as never, ready: 2 }), "g2"), goalOfferOf(null, "g2")], [null, null]);
// Changed 2027-01: with none at all it used to say nothing, so a goal was never asked for again after a first habit.
same("none at all is asked for", goalOfferOf(goals({ any: false }), null), { lead: "What is all this for?", name: "Set a goal", href: "/library/goals", first: true });
same("one that could be the main goal comes before one with no steps", [goalOfferOf(goals({ ready: 1 }), "g2")?.name, goalOfferOf(goals(), "g2")], ["Choose your main goal", { lead: "It isn't in your day yet", name: "Finish setting up your goal", href: "/library/goals/g2" }]);
same("a next goal taken back leaves the reached one standing, and the asking for a next one with it", [goalOfferOf(goals({ reached: true }), null), goalOfferOf(goals({ reached: true, ready: 1 }), null)?.name, goalOfferOf(goals(), null)], [{ lead: "You reached your goal", name: "Set your next goal", href: "/library/goals" }, "Choose your main goal", null]);
check("...the page is told so only of a finished goal that is not put away, and only with no main one", /main === null && views\.some\(\(g\) => g\.finished && !g\.archived\) \? \{ reached: true as const \} : \{\}/.test(readFileSync("src/lib/goal-day-server.ts", "utf8")));
same("a reached goal leads to the next one", [goalOfferOf(goals({ main: reached, ready: 1 }), null)?.name, goalOfferOf(goals({ main: reached }), null)?.name], ["Choose your next goal", "Set your next goal"]);

// The start of an account.
const start0 = { clear: true, did: false, putAway: false, goals: { any: false }, repeats: false, cards: 0, visited: false };
// The goal is a field over the rows now, so three rows fit beside it: the place no longer waits for its turn.
same("an empty account is asked for a goal, with a habit, a card and a place under it", startsOf(start0), ["goal", "habit", "card", "place"]);
same("a goal put away for a week is not asked for, and the small rows stay", startsOf({ ...start0, noGoal: true }), ["habit", "card", "place"]);
same("a place alone makes no start: it is what a good day offers last", startsOf({ ...start0, goals: { any: true }, repeats: true, cards: 1 }), []);
same("each leaves once it was begun, and the next moves up", [startsOf({ ...start0, goals: { any: true } }), startsOf({ ...start0, repeats: true }), startsOf({ ...start0, cards: 1 }), startsOf({ ...start0, visited: true, cards: 1 })], [["habit", "card", "place"], ["goal", "card", "place"], ["goal", "habit", "place"], ["goal", "habit"]]);
same("with all of it begun there is no start", startsOf({ ...start0, goals: { any: true }, repeats: true, cards: 1, visited: true }), []);
same("what could not be read is left out, never said to be missing", startsOf({ ...start0, goals: null, visited: null, cards: 1 }), ["habit"]);
same("after a real day, a day put away, or with something left, nothing is offered", [startsOf({ ...start0, did: true }), startsOf({ ...start0, putAway: true }), startsOf({ ...start0, clear: false })], [[], [], []]);

same("the time left is said up to an hour; past it only how many", [leftLine({ n: 3, minutes: 25 }), leftLine({ n: 4, minutes: 60 }), leftLine({ n: 9, minutes: 61 })], ["3 left, about 25 min", "4 left, about 1 h", "9 left"]);
same("how a batch of cards went", cardsDoneLine({ right: 12, of: 15 }), "Cards done, 12 of 15 right");
const note = (id: string, text: string, at: string, needsAnswer?: boolean) => ({ id, text, createdAt: Date.parse(at), ...(needsAnswer ? { needsAnswer } : {}) });
const kept = [note("new", "Why do cats purr?", "2026-12-28T05:00:00Z"), note("old", "What is a yield curve?", "2026-12-22T05:00:00Z"), note("card", "Inflation is when prices rise over time", "2026-12-20T05:00:00Z"), note("link", "https://example.com/a", "2026-12-19T05:00:00Z"), note("word", "inflation", "2026-12-18T05:00:00Z")];
same("the oldest question is the one offered; a note that files itself, a link or a word never is", openQuestionOf(kept), { id: "old", text: "What is a yield curve?", day: "2026-12-22", asks: true });
same("a few words that only name something wait too, and are not called a question", openQuestionOf([note("n", "bond yield curve", "2026-12-28T05:00:00Z", true)]), { id: "n", text: "bond yield curve", day: "2026-12-28", asks: false });
same("none waits: nothing is offered", openQuestionOf(kept.slice(2)), null);
same("when it was asked", ["2026-12-29", "2026-12-28", "2026-12-27", "2026-12-22"].map((d) => whenAsked(d, today)), ["earlier today", "yesterday", "on Sunday", "on Tue 22 Dec"]);

// What the cards rated here did to their levels.
const outcomeOf = (id: string, from: number, to: number, label: string | null = null, outcome = to > from ? "advanced" : "strike"): CardResult =>
  ({ card: { id, level: from, questionType: "SHORT", question: "q", preview: `Q ${id}`, prompt: null, domainName: "D", fieldName: "F", lastSeenDay: null, overdue: false, label }, result: { correct: to > from, outcome: { outcome, previousLevel: from, newLevel: to, level: from, failedAttempts: 1, strikeLimit: 3, pointsAwarded: 6, levelXp: 3 }, nextDueDay: "2027-01-04" }, answer: "" }) as unknown as CardResult;
same("a level gained is named by its card, or as that card when the name is long or missing", [roseLine(outcomeOf("a", 3, 4, "Yield curve")), roseLine(outcomeOf("a", 3, 4, "A label that runs well past the line")), roseLine(outcomeOf("a", 3, 4)), roseLine(outcomeOf("a", 3, 3))], ["Yield curve: level 3 to 4", "That card went from level 3 to 4", "That card went from level 3 to 4", null]);
check("that line fits a phone", [roseLine(outcomeOf("a", 11, 12, "x".repeat(26))), roseLine(outcomeOf("a", 11, 12))].every((l) => l !== null && l.length <= 44));
const upTwo = [outcomeOf("a", 3, 4), outcomeOf("b", 1, 2)];
same("while an answer is on its way it says Saving; one whose reply was lost is counted, one with nothing to do is not", [cardMovesOf({ results: upTwo, today, done: 3, unchanged: 0, saving: true })?.line, cardMovesOf({ results: upTwo, today, done: 3, unchanged: 1, saving: true })?.line.includes("Saving"), cardMovesOf({ results: upTwo, today, done: 3, unchanged: 0, saving: false })?.line.endsWith(", 1 not shown"), cardMovesOf({ results: [], today, done: 0, unchanged: 0, saving: false })], ["Saving", false, true, null]);
same("two searches in one list keep to the closest reading either found", [bestPassOf(["close", "exact"]), bestPassOf([null, "some"]), bestPassOf(["some", "close"]), bestPassOf([null, null])], ["exact", "some", "close", "exact"]);

// §6b The words in the box: the user's own are in it or put by, never in neither and never twice.
const words = (text: string, answers: Record<string, string> = {}): Draft => ({ text, edits: { cut: [], drop: [], saved: [], answers } });
const texts = (h: Held) => [h.box.text, h.by?.text ?? null];
const NOTE = "Ask Lan about the visa";
const box0: Held = { box: words(NOTE), by: null };
same("a button's line takes the box, and the words that were in it are put by", texts(openedWith(box0, STARTERS[0].line)), [STARTERS[0].line, NOTE]);
same("...they are back once it closes: alone after a button's line, a search or nothing, else under what was typed", [STARTERS[0].line, "find mum", "", "Water the plants"].map((t) => texts(closed({ box: words(t), by: words(NOTE) }))), [[NOTE, null], [NOTE, null], [NOTE, null], [`Water the plants\n${NOTE}`, null]]);
same("a search by itself stays in the box, and one read as something else by hand is a line like any other", [texts(closed({ box: words("find mum"), by: null })), texts(closed({ box: words("find a plumber"), by: words(NOTE) }, false))], [["find mum", null], [`find a plumber\n${NOTE}`, null]]);
check("...only one line is ever a search", isLookUp("? mum") && !isLookUp("find a plumber\ncall mum") && !isLookUp("I want to find a job"));
check("a page read again drops a search over the user's words only when it is known to be one: a card may begin with Find", openedWith(box0, "find ").look === true && openedWith(box0, "").look === undefined && /closed\(h, h\.look === true && isLookUp\(h\.box\.text\)\)/.test(readFileSync("src/components/now/now-draft.ts", "utf8")));
check("people to talk to take a chest or a choice off the screen, and a draft from another day marks nothing", /clearPrizes\(\);\s*\}, \[clearPrizes\]\);[\s\S]{0,240}markHard\(HARD_DAY\), \[markHard\]\)/.test(readFileSync("src/components/now/NowScreen.tsx", "utf8")) && /if \(open !== "box"\) return;\s*const t = window\.setTimeout\(\(\) => hardDay\(draft\), 2000\)/.test(readFileSync("src/components/now/NowScreen.tsx", "utf8")));
same("a second button puts by what was typed over the first one's line too", texts(openedWith({ box: words("Water the plants"), by: words(NOTE) }, "find ")), ["find ", `Water the plants\n${NOTE}`]);
const sentLine = words("Water the plants", { a: "typed for it" });
same("a save that lands takes its own words and no others: in the box, in it with others, or put by", [
  landed({ box: sentLine, by: words(NOTE) }, sentLine, NO_DRAFT),
  landed(closed({ box: sentLine, by: words(NOTE, { b: "typed for the note" }) }), sentLine, NO_DRAFT),
  landed(openedWith(closed({ box: sentLine, by: words(NOTE) }), "find "), sentLine, NO_DRAFT),
  landed({ box: words(NOTE), by: null }, words(STARTERS[1].line), NO_DRAFT),
  landed(closed({ box: words("one\ntwo"), by: words(NOTE) }), words("one\ntwo"), words("two")),
  landed({ box: words(`${NOTE}\nWater the plants\nand this`), by: null }, sentLine, NO_DRAFT),
].map((h) => [...texts(h), JSON.stringify(h.box.edits.answers)]), [["", NOTE, "{}"], [NOTE, null, '{"b":"typed for the note"}'], ["find ", NOTE, "{}"], [NOTE, null, "{}"], [`two\n${NOTE}`, null, "{}"], [`${NOTE}\nand this`, null, "{}"]]);
same("a save that wasn't made keeps its words once, and a button's line is not brought back", [
  unsent({ box: words(NOTE), by: null }, words("find a plumber"), false),
  unsent(closed({ box: sentLine, by: words(NOTE) }), sentLine, false),
  unsent({ box: words(NOTE), by: null }, words(STARTERS[1].line), false),
].map(texts), [[`${NOTE}\nfind a plumber`, null], [`Water the plants\n${NOTE}`, null], [NOTE, null]]);
same("words an Undo gives back wait while the box is open, and are in it once it is closed", [gaveBack({ box: words("find mum"), by: null }, words("I feel tired"), true), gaveBack({ box: words("find mum"), by: null }, words("I feel tired"), false), gaveBack(box0, words(NOTE), false)].map(texts), [["find mum", "I feel tired"], ["I feel tired", null], [NOTE, null]]);
check("a line that asks for people is known by its words or by a card's answer", asksForPeople(words("I want to die")) && asksForPeople(words("what is wrong with me", { a: "i want to die" })) && !asksForPeople(words("die hard is a film")));

// §6c What cards add to the level, and what "any two tasks" counts.
const paidAt = (levelXp: number, over: object = {}): CardResult => { const r = outcomeOf("p", 3, 4); return { ...r, card: { ...r.card, ...over }, result: { ...r.result, outcome: { ...r.result.outcome, levelXp } } } as CardResult; };
same("a card adds the price the server kept with it, one got right after a miss in the same session too, a miss nothing, and never its review points", [cardXpOf([paidAt(4)]), cardXpOf([paidAt(1, { retry: true }), outcomeOf("m", 3, 3)]), cardXpOf([paidAt(3), paidAt(1)])], [4, 1, 4]);
same("...and no more than the day has room for", [cardRoomOf({}, 0), cardRoomOf({ today: 70 }, 20), cardRoomOf({ today: 80 }, 20), cardRoomOf({ today: 12 }, -4)], [60, 10, 0, 48]);
same("only a task done in full is one of any two", doneInFull([{ state: "done", minimum: false, paid: { xp: 5 } }, { state: "done", minimum: true, paid: { xp: 1 } }, { state: "done", minimum: false, paid: { xp: 0 } }, { state: "done", minimum: false, paid: null }, { state: "open", minimum: false, paid: null }] as never), 1);
same("a hard day is one short mark in the cookie", [parsePut(putText(today, skipped(NOTHING_PUT, HARD_DAY)), today).skip, putText(today, skipped(NOTHING_PUT, HARD_DAY)).length < 20], [["hard"], true]);
same("...from a check-up it is a mark of its own, so its Undo leaves one that was typed", [isHardDay(parsePut(putText(today, skipped(NOTHING_PUT, HARD_CHECK)), today)), isHardDay(askedAgain(skipped(NOTHING_PUT, HARD_CHECK), [HARD_CHECK])), isHardDay(askedAgain(skipped(skipped(NOTHING_PUT, HARD_DAY), HARD_CHECK), [HARD_CHECK]))], [true, false, true]);

// The same mark from any other page that showed people to talk to (hard-day.ts, by People): it holds none of the words.
const listed = putText(today, putAway(skipped(putOff(NOTHING_PUT, "t:a"), "mood"), "goal", today));
same("a line typed on another page marks the day in the same cookie, and leaves what is in it", [parsePut(markedHard(listed, today), today), parsePut(markedHard(markedHard(null, today), today), today), parsePut(markedHard(listed, addDays(today, 1)), addDays(today, 1))], [{ later: ["t:a"], skip: ["hard", "mood"], away: [`goal@${addDays(today, 7)}`] }, { later: [], skip: ["hard"] }, { later: [], skip: ["hard"], away: [`goal@${addDays(today, 7)}`] }]);
check("...wherever people are shown it is set", /export function People\(\) \{\s*useHardDay\(\);/.test(readFileSync("src/components/mind/People.tsx", "utf8")) && /setTimeout\(markHardDay, HARD_WAIT_MS\)/.test(readFileSync("src/lib/use-hard-day.ts", "utf8")) && /writePut\(markedHard\(readPut\(\), todayKey\(\)\)\)/.test(readFileSync("src/lib/hard-day.ts", "utf8")));
{
  const sheet = readFileSync("src/components/capture/QuickCapture.tsx", "utf8");
  check("...and at once when the capture sheet is closed on such a line, or keeps it", /if \(heavyRef\.current\) markHardDay\(\);/.test(sheet) && (sheet.match(/markHardDay\(\);/g) ?? []).length === 4);
  same("the cookie says a day is hard by a typed line or a check-up, and only that day", [saysHard(markedHard(null, today), today), saysHard(`${today}||hard-c`, today), saysHard(`${today}||mood`, today), saysHard(markedHard(null, today), addDays(today, 1)), saysHard(null, today)], [true, true, false, false, false]);
  const g = globalThis as Record<string, unknown>;
  const had = { window: g.window, document: g.document, HTMLElement: g.HTMLElement };
  {
    // A check-up on Body or Today sets the mark, and taken back there it is gone with it: the last of them, and never a typed line's.
    const jar = { cookie: "" };
    g.document = jar;
    const quiet = (...steps: (() => void)[]) => { jar.cookie = ""; return steps.map((s) => { s(); jar.cookie = jar.cookie.split(";")[0]; return quietDay(); }); };
    same("a hard check-up taken back takes its mark with it, the last of them, and leaves a typed line's", [
      quiet(() => markHardCheck("a"), () => unmarkHardCheck("other"), () => unmarkHardCheck("a")),
      quiet(() => markHardCheck("a"), () => markHardCheck("b"), () => unmarkHardCheck("a"), () => unmarkHardCheck("b")),
      quiet(() => markHardDay(), () => markHardCheck("a"), () => unmarkHardCheck("a")),
    ], [[true, true, false], [true, true, true, false], [true, true, true]]);
    g.document = had.document;
  }
  const box = { getItem: () => null, setItem() {}, removeItem() {} };
  const el = () => ({ setAttribute() {}, style: {}, isConnected: true, appendChild() {} });
  Object.assign(g, { HTMLElement: class {}, window: { sessionStorage: box, localStorage: box, setTimeout, clearTimeout, matchMedia: () => ({ matches: false }) }, document: { cookie: "", createElement: el, body: el(), querySelector: () => null, querySelectorAll: () => [], documentElement: { dataset: {} } } });
  const heard = (id: string) => {
    clearLog();
    chime({ kind: "level-up", id, text: "Level 3" });
    void mark({ kind: "crit", id: `${id}:c`, text: "Double" });
    return getLog().map((l) => l.text);
  };
  holdQuiet(true);
  const hushed = [quietDay(), heard("quiet-1")];
  holdQuiet(false);
  const plain = [quietDay(), heard("quiet-2")];
  same("on a hard day a level is only written, never chimed, and a lucky figure is not shown at all", [hushed, plain], [[true, ["Level 3 (quiet day)"]], [false, ["Level 3", "Double"]]]);
  clearLog();
  for (const k of ["window", "document", "HTMLElement"] as const) {
    if (had[k] === undefined) delete g[k];
    else g[k] = had[k];
  }
}

// §7 The guards: no model on this path, and the app opens here.
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const FILES = ["src/lib/now-box.ts", "src/lib/now-server.ts", "src/app/actions/now.ts", "src/components/now/NowBox.tsx", "src/components/now/NowScreen.tsx", "src/components/now/NowEnd.tsx", "src/components/now/pieces.tsx", "src/components/now/now-model.ts", "src/components/now/now-draft.ts", "src/components/now/now-saves.ts", "src/components/now/now-lighter.ts", "src/components/now/NowLighter.tsx", "src/lib/lighter.ts", "src/lib/sort-day-server.ts"];
check("the box asks no language model", FILES.every((f) => !/lib\/gemini|google.*genai|embedText|autoClassify/i.test(read(f))), FILES.filter((f) => /lib\/gemini|google.*genai|embedText|autoClassify/i.test(read(f))));
const cards = read("src/lib/now-server.ts");
check("a card goes to the page without its answer", !/answer:\s*(?:true|i\.|idea\.)/.test(cards));
// A sheet stays in the document after its page is left: a class two of them own restyles both pages.
const classesOf = (css: string) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(nw(?:-[a-z0-9-]+)?)(?![\w-])/g)].map((m) => m[1]));
const own = classesOf(read("src/components/now/now.css"));
check("a celebration on this screen is lifted over the toast under it", /\.app:has\(\.nw\) ~ \.dock \{ bottom: calc\([^;]*var\(--dock-lift, 0px\)\)/.test(read("src/components/now/now.css")));
same("a habit's line counts what was kept, and never says \"in a row\" of days that were skipped", [5, 1, 0].map((kept) => noteOf({ ...row({ id: "h", habit: true }), streakDays: kept, streak: { kept, unit: "due", capped: false } } as unknown as BoardRow, "2026-12-29")), ["Habit, 10 min, 5 days kept", "Habit, 10 min", "Habit, 10 min"]);
const shared = (readdirSync(join(process.cwd(), "src"), { recursive: true }) as string[])
  .filter((f) => f.endsWith(".css") && !f.endsWith("now.css"))
  .flatMap((f) => [...classesOf(read(join("src", f)))].filter((c) => own.has(c)).map((c) => `${f}: .${c}`));
same("no other sheet owns one of its classes", shared, []);
const screen = read("src/components/now/NowScreen.tsx");
const page = read("src/app/now/page.tsx");
check("the week's review and a waiting question can be reached from See all, before the day is finished", /title: "Needs you",\s*rows: \[\s*\.\.\.\(weekTo \?[^\n]*href: weekTo/.test(screen) && /id: "question"[^\n]*"Needs your answer", href: questionHref/.test(screen));
check("yesterday is no offer at the end any more, and its rows stay under See all", !/<Offer[^>]*yesterday/.test(screen) && /title: "Still open from yesterday"/.test(screen));
check("\"Stop for today\" is on the top line in the evening, and in See all at any hour", /visible\.kind !== "cards" && closeDayProminent\(clock\) && \(/.test(screen) && /queue\.length > 0 \? \[\{ id: "stop"/.test(screen));
// Re-pinned 2027-01 (the honest try): Not yet is its own act on the server, so it can pay; its flow is played below.
check("a test has three answers, and Not yet is an act of its own that Undo takes back", /no=\{retry !== null \? "Not yet" : "Later"\}/.test(screen) && /const id = tasks\.tried\(row\);/.test(screen) && /undoTriedTest\(ref\.goalId, ref\.milestone, undo\)/.test(read("src/components/now/use-now-tasks.ts")));
// The week has to hold enough to look at (week-view-server weekWorthLooking), as well as wait for its review.
check("a failed read of the review's marker offers nothing, nor does a week with too little in it", /return marker \|\| !worth \? null : \{ monday: week\.monday \};\s*\} catch \{\s*return null;/.test(page) && /weekWorthLooking\(userId, week\.monday\)/.test(page));
check("a hard stretch goes by the pattern, not by whether its card was hidden, and a hard check-up today is one", /mind !== null && \(mind\.low\.holds \|\| mind\.month\.some\(\(d\) => d\.day === day && d\.hard\)\)/.test(page) && /const heavy = heavyOf\(mind, day\);/.test(page));
check("the mark of a hard check-up goes only when it was read past the cache that there is none any more; a failed read leaves it", /invalidate\("mind"\);\s*const mind = await loadMindView\(userId, now\)\.catch\(\(\) => null\);\s*return mind !== null && mind\.ready && !mind\.failed && !heavyOf\(mind, day\);/.test(page) && /const unmark = !heavy && kept\.skip\.includes\(HARD_CHECK\) && \(await loadUnmarked\(/.test(page) && /put=\{unmark \? askedAgain\(kept, \[HARD_CHECK\]\) : kept\}/.test(page));
check("opening it files settled notes after the response, as the Brain and Review do", /after\(\(\) => sweepNotes\(userId, \{ max: 3 \}\)\)/.test(page));
check("the app opens on it", /source: "\/",\s*destination: "\/now"/.test(read("next.config.ts")));
check("a goal taken back before it had steps is no goal begun, so the start offers one again", /OR: \[\{ archivedAt: null \}, \{ phase: \{ notIn: NO_STEPS \} \}\]/.test(cards) && /NO_STEPS = \["SIZE", "ASK", "CONFIRM"\]/.test(cards) && /any: mainGoal\.any && goals\?\.begun !== false/.test(page));
check("the page reads the card just fixed from its address, and an earned test is put on Today after the response", /leadCardOf\(\(await searchParams\)\[LEAD_PARAM\]\)/.test(page) && /testOwed\) after\(\(\) => syncGoalDaySafely\(userId, \{ restore: false \}\)\);/.test(page));
check("a heavy week is never answered with a quote on the finished screen, nor is yesterday's kept", /mind\?\.low\.show \? null : lastShownOf\(quotes\)/.test(page) && /Date\.parse\(shown\.seenAt\) >= dayStartOf\(day\)/.test(page));
check("a place that was never read is not said to be missing", /loadVisited[\s\S]{0,260}catch \{\s*return null;/.test(cards) && /loadGoalsBegun[\s\S]{0,620}catch \{\s*return null;/.test(cards));
const finder = read("src/app/actions/now.ts");
check("the box searches with the Brain's own search, and says how the results were found", /searchBrain\(ideas, notes, \{ \.\.\.EMPTY_FILTERS, q: query \}/.test(finder) && /there === pass \? others : \[\]/.test(finder) && /count === 0 \? `Nothing about/.test(read("src/components/now/NowBox.tsx")) && /noExactLine\(q\)\} \$\{PASS_WORDS\[find\.pass\]\}:/.test(read("src/components/now/NowBox.tsx")));

// §8 The screen itself, with the server's answers made up.
async function screenChecks() {
  /** A week to look back at: something for the end to offer. */
  const WEEK = { weekReview: { monday: "2026-12-28" } };
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
  type Answer = { ok: boolean; [k: string]: unknown };
  const replies: Record<string, (...a: never[]) => Answer | Promise<Answer>> = {};
  const calls: string[] = [];
  const g = globalThis as unknown as Record<string, unknown>;
  const bare = () => ({ style: {}, setAttribute: () => undefined, appendChild: () => undefined, classList: { add: () => undefined, remove: () => undefined }, dataset: {}, textContent: "" });
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  g.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout, setInterval, clearInterval, scrollTo: () => undefined, localStorage: storage, sessionStorage: storage, location: { search: "" }, matchMedia: () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }) });
  g.document = Object.assign(new EventTarget(), { visibilityState: "visible", activeElement: null, cookie: "", body: bare(), documentElement: bare(), head: bare(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: bare });
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  globalThis.fetch = (async () => new Response(null)) as typeof fetch;
  const actions = new Proxy({}, {
    get: (_, name) => (name === "__esModule" ? true : async (...a: never[]) => {
      calls.push(String(name));
      return (await replies[String(name)]?.(...a)) ?? { ok: false, error: "Not saved" };
    }),
    has: () => true,
  });
  const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const load = mod._load;
  mod._load = (request, ...rest) => (/app[\\/]actions[\\/][a-z-]+(\.ts)?$/.test(request) ? actions : /\.css$/.test(request) ? {} : load.call(mod, request, ...rest));
  const { NowScreen } = await import("../src/components/now/NowScreen");
  const { MovesRow } = await import("../src/components/now/NowAll");
  const { StreakProvider } = await import("../src/components/StreakProvider");
  const { releaseGrades } = await import("../src/components/workspace/use-grade-outbox");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const { SearchParamsContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
  let asked = "";
  const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined, back: () => undefined, forward: () => undefined };

  const board = fixtureBoardData();
  const GOAL = "cm0goal000000000000000001";
  const main = { id: GOAL, goal: "Ten strict pull-ups", standing: "", milestone: { key: "1.2", name: "Hang", n: 2, of: 3 }, stage: { n: 1, of: 1 }, passed: 1, known: 0, planned: 3, practised: 100, needed: 360, cards: { added: 0, learned: 0, planned: 0 }, earned: false, practice: board.today, test: null, practisedToday: false, testOwed: false, today: board.today, finished: false };
  const plain = board.templates.find((t) => t.dueKind !== null && t.captureKey == null) ?? board.templates[0];
  const goalRow = (kind: "p" | "t") => ({ ...plain, id: `goal-${kind}`, title: kind === "p" ? "Hang from the bar" : "Test: hang for a minute", note: null, captureKey: `gl:${GOAL}:1-2:${kind}`, kind: "TODO" as const, recurrence: null, practiceDays: 0, dueDay: board.today, planDay: null, dueKind: "PLANNED" as const, startDay: board.today, archivedAt: null, completedAt: null });
  const card = (id: string) => ({ ...outcomeOf(id, 3, 4).card });
  const dataOf = (over: { templates?: unknown[]; cards?: string[]; main?: Partial<MainGoal>; more?: Partial<Record<keyof NowData, unknown>> } = {}): NowData =>
    ({
      board: { ...board, templates: over.templates ?? [], instances: [], subtasks: {} },
      cards: { due: (over.cards ?? []).map(card), retries: [], dueTotal: over.cards?.length ?? 0, tomorrow: 0, total: 5, today: 1 },
      cardsFailed: false, level: levelOf(176), days: daysOf("ddrd..."), three: [], chest: null, trim: null, points: { total: 5, spent: 5, left: 0 }, perkOffer: [], emblemOffer: [], lastWeekMp: null, heavy: false, mainGoal: { main: { ...main, ...over.main }, ready: 0, any: true },
      mood: { ask: false, done: false, goal: main.goal }, weight: { ask: false, done: false, unit: "kg", kg: null, startKg: null },
      work: [], workDone: [], moves: [], asks: [], weekReview: null, question: null, since: null,
      visited: true, unplanned: null, quote: null, ...over.more,
    }) as unknown as NowData;
  const nowIso = `${board.today}T02:00:00.000Z`;
  const propsOf = (data: NowData, lead: string | null = null) => ({ data, nowIso, put: { ...NOTHING_PUT, day: board.today }, settled: false, lead });
  const contextOf = (ctx: unknown): unknown => (ctx === AppRouterContext ? router : ctx === SearchParamsContext ? new URLSearchParams(asked) : ((ctx as { _currentValue?: unknown })._currentValue ?? { streak: 0, best: 0, recordResult: () => undefined }));
  const open = (data: NowData, lead: string | null = null, address = lead ? `card=${lead}` : "") => {
    asked = address;
    return mountHooks(NowScreen as unknown as (p: ReturnType<typeof propsOf>) => unknown, propsOf(data, lead), contextOf as never);
  };
  const html = (data: NowData) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams() as never }, createElement(StreakProvider, null, createElement(NowScreen, propsOf(data)))))).replace(/<!-- -->|<svg.*?<\/svg>/g, "");
  const propsIn = (s: ReturnType<typeof open>, name: string) => elementOf(s.tree(), name)?.props as Record<string, never> | undefined;
  const line = (s: ReturnType<typeof open>) => String(elementWhere(s.tree(), (e) => e.props.className === "nw-said")?.props.children ?? "");

  // The practice, and the end of the day.
  const practice = html(dataOf({ templates: [goalRow("p")] }));
  check("the practice says which goal, how far, and what is left", practice.includes("Ten strict pull-ups") && /role="(?:meter|progressbar)"/.test(practice) && /1 h 40 min of 6 h\. This adds \d+ min\./.test(practice) && practice.includes('class="gain"'), practice.slice(0, 2500));
  check("any other task says nothing of it", !html(dataOf({ templates: [{ ...goalRow("p"), captureKey: null }] })).includes("nw-far"));
  // Changed 2027-01: the goal stands over the XP, every day it is under way, in place of a grey line near the bottom.
  const won = { level: { ...levelOf(176), today: 7.5 } };
  const ended = html(dataOf({ main: { practisedToday: true, each: 20, todayMinutes: 20 }, more: won }));
  const inOrder = (h: string, ...w: string[]) => w.map((x) => h.indexOf(x)).every((n, i, all) => n >= 0 && (i === 0 || n > all[i - 1]));
  check("the finished day has the goal first, a way to it, then what it paid, then the level", inOrder(ended, "That&#x27;s today.", `class="nw-far nw-goal-end" href="/library/goals/${GOAL}"`, "Ten strict pull-ups", "Milestone 2 of 3: Hang", 'class="gain"', ">5 of 18 practices done. Then the test.", 'class="nw-won" data-small=""', 'class="nw-reward"') && !ended.includes("Your goal:"), ended.slice(0, 2500));
  const rested = html(dataOf({ main: { each: 20 }, more: won }));
  check("...on a day without practice where it stands, with no piece of today and no word of it", rested.includes("nw-goal-end") && rested.includes("5 of 18 practices done.") && !/class="gain"|missed|not today/i.test(rested));
  const noGoal = html(dataOf({ more: { ...won, mainGoal: { main: null, ready: 0, any: true } } }));
  check("...and with no main goal the end is as it was: the title and the amount in one, at its full size", /<div data-won=""><h1>That&#x27;s today\.<\/h1><p class="nw-won">/.test(noGoal) && !/nw-goal-end|data-small/.test(noGoal) && (noGoal.match(/role="meter"/g) ?? []).length === 1);
  const hardGoal = html(dataOf({ main: { practisedToday: true, each: 20, todayMinutes: 5, practised: 105 }, more: { ...won, heavy: true } }));
  check("...on a hard day quiet, and only what was done; without practice nothing of it", /nw-goal-end"[^>]*data-quiet=""/.test(hardGoal) && hardGoal.includes("5 min today. 5 of 18 practices done.<") && !/Then the test|data-small|nw-won/.test(hardGoal) && !html(dataOf({ main: { each: 20 }, more: { heavy: true } })).includes("nw-goal-end"), hardGoal.slice(0, 2500));
  check("...passed and reached today are said, and the next goal is still offered", html(dataOf({ main: { passedToday: { n: 1, of: 3, stage: { n: 1, of: 1 }, name: "Grip" } } })).includes("Passed today. Next: Hang.") && ((h) => h.includes("You reached it today.") && h.includes("<b>Set your next goal</b>"))(html(dataOf({ main: { finished: true, milestone: null, passedToday: { n: 3, of: 3, stage: { n: 1, of: 1 }, name: "Pull" } } }))));
  check("...and a goal read on another day has no piece of today", !html(dataOf({ main: { today: addDays(board.today, -1), practisedToday: true, each: 20, todayMinutes: 20 } })).includes('class="gain"'));
  {
    // Ticked here, before the page has it: in the bar at once, once only, and gone when it was refused.
    let answer: (a: Answer) => void = () => undefined;
    replies.completeTask = () => new Promise<Answer>((r) => (answer = r));
    const goalAt = (s: ReturnType<typeof open>) => (propsIn(s, "NowEnd")?.goal as unknown as { bar: { before: number; now: number } | null } | null | undefined)?.bar?.now ?? null;
    const near = (n: number | null) => n && Math.round(n * 360);
    const p = { ...goalRow("p"), estMinutes: 20 };
    const walk = async (reply: Answer, after?: () => NowData) => {
      (g.document as { cookie: string }).cookie = "";
      const s = open(dataOf({ templates: [p], main: { each: 20 } }));
      await tick(400);
      (propsIn(s, "Task") as unknown as { onDone: () => void }).onDone();
      await tick(1000);
      const at = near(goalAt(s));
      answer(reply);
      await tick(5);
      if (after) s.render(propsOf(after()));
      await tick(20);
      const out = [at, near(goalAt(s)), propsIn(s, "Task") !== undefined];
      s.unmount();
      return out;
    };
    const inPage = () => {
      const d = dataOf({ templates: [{ ...p, completedAt: nowIso }], main: { each: 20, practised: 120, todayMinutes: 20, practisedToday: true } });
      return { ...d, board: { ...d.board, instances: [{ id: "i1", templateId: p.id, day: board.today, slot: 0, status: "DONE", source: "manual", xpPaid: 5 }] } } as unknown as NowData;
    };
    same("a practice ticked here is in the end's bar before its answer, not twice once the page has it, and gone when refused", [await walk({ ok: true, value: { instanceId: "i1", receipt: { xp: 5 }, celebrations: [], goal: null } }, inPage), await walk({ ok: false, error: "Not saved" })], [[120, 120, false], [120, null, true]]);
    delete replies.completeTask;
  }

  // The card just fixed comes up first, before anything else.
  const fixed = open(dataOf({ templates: [goalRow("p")], cards: ["a", "b", "z"] }), "z");
  check("back from the editor, the fixed card is asked first", (propsIn(fixed, "Card")?.cards as unknown as { card: { id: string } })?.card.id === "z");
  fixed.unmount();
  const back = open(dataOf({ templates: [goalRow("p")], cards: ["a", "b", "z"] }), "z", "");
  check("...but not when Back brings the page up again after the address let go of it", (propsIn(back, "Card")?.cards as unknown as { card: { id: string } } | undefined)?.card.id !== "z");
  back.unmount();

  // It leads once: the address lets go of it, so tomorrow's page opens in the day's own order.
  const at = (g.window as { location: { search: string; pathname?: string; hash?: string } }).location;
  Object.assign(at, { search: "?card=z&capture=1", pathname: "/now", hash: "#x" });
  const addresses: string[] = [];
  Object.assign(g.window as object, { history: { replaceState: (_: unknown, __: string, to: string) => void addresses.push(to) } });
  const once = open(dataOf({ cards: ["a", "z"] }), "z");
  const early = addresses.length;
  await tick(10);
  once.unmount();
  same("the fixed card leaves the address a beat after the page opens, and nothing else does", [early, addresses], [0, ["?capture=1#x"]]);
  Object.assign(at, { search: "", hash: "" });
  const none = open(dataOf({ cards: ["a", "z"] }));
  await tick(10);
  none.unmount();
  same("...with no such card the address is left alone", addresses.length, 1);

  // The level an answer raised, said once it is saved.
  replies.loadBacks = (ids: string[]) => ({ ok: true, backs: ids.map((ideaId) => ({ ideaId, answer: "x", why: null, gotDay: "2027-01-04", againDay: "2027-01-02", label: `Card ${ideaId}` })) });
  replies.reviewCard = (v: { ideaId: string; selfGrade?: string; self?: string }) => ({ ok: true, value: { ...outcomeOf(v.ideaId, 3, 4).result, celebrations: [], combo: { next: 1 }, trueFact: { text: "" }, quest: { done: 1, target: 15 }, streakSecured: false, expected: "x", explanation: null, judged: null } });
  const deck = open(dataOf({ cards: ["a", "b"] }));
  await tick(450);
  const view = () => propsIn(deck, "Card") as unknown as { cards: { card: { id: string } | null; show: () => void; back: unknown }; onRate: (s: string) => void; onShow: () => void };
  const answer = async () => {
    view().onShow();
    view().cards.show();
    await tick(450);
    view().onRate("got");
    await tick(5);
  };
  await answer();
  const before = line(deck);
  releaseGrades();
  await tick(30);
  check("a level gained is said after its save, never before", before === "Got it" && line(deck) === "Card a: level 3 to 4", JSON.stringify([before, line(deck)]));
  await tick(400);
  await answer();
  // The finished screen draws them (NowEnd.tsx): the row it is given.
  const movesRow = () => (propsIn(deck, "NowEnd")?.log as unknown as { name: string; moves?: { line: string; ideas: unknown[] } }[] | undefined)?.find((l) => l.moves);
  const saving = movesRow() ?? {} as { moves?: { line: string } };
  releaseGrades();
  await tick(30);
  const settledRow = (movesRow() ?? {}) as { name?: string; moves?: { line: string; ideas: unknown[] } };
  check("the finished screen counts the cards' levels once the last answer is saved", saving.moves?.line === "Saving" && settledRow.name === "2 cards" && settledRow.moves?.ideas.length === 2 && /2/.test(settledRow.moves?.line ?? ""), JSON.stringify([saving.moves?.line, settledRow]));
  deck.unmount();
  const row = renderToStaticMarkup(createElement(MovesRow, { name: "2 cards", end: "all right", moves: cardMovesOf({ results: upTwo, today, done: 2, unchanged: 0, saving: false })! }));
  check("that row opens to its ideas, each a way to its page", /^<details class="nw-moves"><summary/.test(row) && (row.match(/href="\/library\/[ab]"/g) ?? []).length === 2);

  // A passed test: Saving until it is saved, then its own screen; and back to the task when it isn't.
  const goalTick = { id: GOAL, goal: main.goal, kind: "t", practised: 0, needed: 240, cardsLeft: 0, testReady: false, testDay: null, today: board.today, passed: { milestone: { n: 2, of: 3, name: "Hang" }, stage: { n: 1, of: 1 }, next: { name: "Pull", practice: null, cards: 0, added: true }, planStage: null, finished: false, pay: null } };
  let land: (a: Answer) => void = () => undefined;
  replies.completeTask = () => new Promise<Answer>((r) => (land = r));
  const run = async (reply: Answer, leaveFirst = false) => {
    const s = open(dataOf({ templates: [goalRow("t")] }));
    await tick(400);
    (propsIn(s, "Task") as unknown as { onDone: () => void }).onDone();
    await tick(5);
    const wait = propsIn(s, "Passed") as { words?: unknown } | undefined;
    if (leaveFirst) {
      await tick(400);
      (propsIn(s, "Passed") as unknown as { onNext: () => void }).onNext();
    }
    land(reply);
    await tick(30);
    const out = { waited: wait !== undefined && wait.words === null, words: (propsIn(s, "Passed") as { words?: { title: string } } | undefined)?.words ?? null, shown: propsIn(s, "Passed") !== undefined, task: propsIn(s, "Task") !== undefined, line: line(s) };
    s.unmount();
    return out;
  };
  const good = { ok: true, value: { instanceId: "i1", receipt: { xp: 20 }, celebrations: [], goal: goalTick } };
  const pass = await run(good);
  check("a passed test gets a screen of its own, once it is saved", pass.waited && pass.words !== null && pass.line === "Test passed, +20 XP", JSON.stringify(pass));
  const lost = await run({ ok: false, error: "Not saved. Try again." });
  check("one that wasn't saved says so, and the test is back", lost.waited && !lost.shown && lost.task && lost.line === "Not saved. Try again.", JSON.stringify(lost));
  const left = await run(good, true);
  check("left before its answer, nothing comes up later", left.waited && !left.shown && left.line === "Test passed, +20 XP", JSON.stringify(left));

  // The step's object is on that screen with its picture and the way to its shelf; a hard day has the pay and no object.
  const gaveFind = { k: "object", id: "music-tuning-fork", title: "Tuning fork", sub: "For your Music shelf, 1 of 8", art: "/chest/v2/music-tuning-fork.webp", text: null, material: null, crest: null };
  const contexts = (el: ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, el));
  const passedScreen = async (heavy: boolean) => {
    const s = open(dataOf({ templates: [goalRow("t")], more: { heavy } }));
    await tick(400);
    (propsIn(s, "Task") as unknown as { onDone: () => void }).onDone();
    await tick(5);
    land({ ok: true, value: { instanceId: "i1", receipt: { xp: 20 }, celebrations: [], goal: { ...goalTick, passed: { ...goalTick.passed, pay: { xp: 80, mp: 12, early: false, find: gaveFind } } } } });
    await tick(30);
    const el = elementOf(s.tree(), "Passed");
    const out = el ? contexts(el as ReactElement) : "";
    s.unmount();
    return out;
  };
  const withFind = await passedScreen(false);
  check("what the step gave is on it, after the pay, with its picture and its shelf", ["+80 XP, +12 MP", 'href="/you/collection"', "/chest/v2/music-tuning-fork.webp", "Tuning fork", "For your Music shelf, 1 of 8"].every((w, i, all) => withFind.includes(w) && (i === 0 || withFind.indexOf(w) > withFind.indexOf(all[i - 1]))), withFind.slice(0, 2500));
  const quietFind = await passedScreen(true);
  check("...and on a hard day the object is not named", quietFind.includes("+80 XP, +12 MP") && !/Tuning fork|\/you\/collection/.test(quietFind), quietFind.slice(0, 1500));

  // Tried and not passed: its own small screen, and Undo brings the test back.
  const back3 = addDays(board.today, 3);
  const undoOfTry = { was: { dueDay: board.today, dueKind: "PLANNED", planDay: null }, to: back3, paidOn: board.today };
  const triedWith: unknown[] = [];
  const tryRun = async (reply: Answer, heavy = false) => {
    replies.triedTest = (...a: never[]) => (triedWith.push(a), reply);
    replies.undoTriedTest = (...a: never[]) => (triedWith.push(a), { ok: true, value: null });
    const s = open(dataOf({ templates: [goalRow("t")], more: { heavy } }));
    await tick(400);
    (propsIn(s, "Task") as unknown as { onNotYet: () => void }).onNotYet();
    const wait = propsIn(s, "Passed") as { words?: unknown } | undefined;
    await tick(30);
    const el = elementOf(s.tree(), "Passed");
    const at1 = { waited: wait !== undefined && wait.words === null, shown: el ? contexts(el as ReactElement) : "", task: propsIn(s, "Task") !== undefined, line: line(s) };
    const button = elementWhere(s.tree(), (e) => e.type === "button" && String(e.props["aria-label"] ?? "").startsWith("Undo"))?.props as { "aria-label": string; onClick: () => void };
    button.onClick();
    await tick(30);
    const out = { ...at1, undo: button["aria-label"], after: [propsIn(s, "Passed") === undefined, propsIn(s, "Task") !== undefined] };
    s.unmount();
    return out;
  };
  const tried = { ok: true, value: { goalId: GOAL, day: back3, today: board.today, xp: MOMENTUM.TRY_XP, undo: undoOfTry, celebrations: [] } };
  const tryNow = await tryRun(tried);
  check("a test that was not passed yet has a small screen of its own: no shame, what it paid, when it comes back", tryNow.waited && !tryNow.task && ["Not yet, and that is fine", `+${MOMENTUM.TRY_XP} XP for trying`, `The test comes back on ${weekdayName(back3, board.today)}. Practise until then.`, "Open the goal"].every((w) => tryNow.shown.includes(w)) && tryNow.line === `Moved to ${weekdayName(back3, board.today)}`, JSON.stringify(tryNow));
  same("...and Undo names it, tells the server what it answered, and the test is back", [tryNow.undo.startsWith("Undo ") && tryNow.undo.endsWith(", not yet"), tryNow.after, triedWith], [true, [true, true], [[GOAL, "1.2"], [GOAL, "1.2", undoOfTry]]]);
  const tryHard = await tryRun(tried, true);
  const tryNone = await tryRun({ ...tried, value: { ...tried.value, xp: 0, undo: { ...undoOfTry, paidOn: null } } });
  check("...with no figure on a hard day, nor when it paid nothing", [tryHard, tryNone].every((x) => x.shown.includes("Not yet, and that is fine") && !/XP/.test(x.shown)), JSON.stringify([tryHard, tryNone]));
  const tryLost = await tryRun({ ok: false, error: "Couldn't save that. Try again." });
  check("...and one that wasn't saved says so, with the test back", tryLost.waited && tryLost.shown === "" && tryLost.task && tryLost.line === "Couldn't save that. Try again.", JSON.stringify(tryLost));
  const testWith = (more: Partial<Record<keyof NowData, unknown>> = {}, tryXp: number | undefined = MOMENTUM.TRY_XP) => html(dataOf({ templates: [goalRow("t")], main: { milestone: { key: "1.2", name: "Hang", n: 2, of: 3 }, ...(tryXp ? { tryXp } : {}) } as never, more }));
  const tryLine = `Trying pays ${MOMENTUM.TRY_XP} XP, even if you don&#x27;t pass yet.`;
  check("the test says beforehand that trying pays, only when it would, and not on a hard day", testWith().includes(tryLine) && !testWith({}, 0).includes("Trying pays") && !testWith({ heavy: true }).includes("Trying pays") && !html(dataOf({ templates: [goalRow("p")], main: { tryXp: MOMENTUM.TRY_XP } as never })).includes("Trying pays"), testWith().slice(0, 1800));

  // The start of an account.
  const none0 = { main: null, ready: 0, any: false };
  const cards0 = { due: [], retries: [], dueTotal: 0, tomorrow: 0, total: 0, today: 0 };
  const fresh = (more: Partial<Record<keyof NowData, unknown>> = {}) => dataOf({ more: { level: levelOf(0), days: daysOf("o......", { total: 0 }), mainGoal: none0, cards: cards0, visited: false, mood: { ask: false, done: true, goal: null }, ...more } });
  const said = { text: "Begin anywhere.", author: "Someone" };
  const first = html(fresh({ quote: said }));
  // Changed 2027-01: the goal is a field and a button here, not a link, and the first habits are one tap in, without "Practise".
  const order = ["Begin anywhere.", "Someone", "What do you want to be able to do?", 'placeholder="Run 5 km"', "20 min, every day", "Change", "Start today", "Or start smaller", "One small habit", "Write down one thing you learned", "Save a place you like"].map((w) => first.indexOf(w));
  const afterTry = { mainGoal: { ...none0, main, any: true }, days: daysOf("o......", { total: 1, todayDone: true }) };
  check("a day whose one deed was an honest try ends as a day with something done, not as an account's start", !html(fresh(afterTry)).includes("Start with one small thing") && html(fresh({ ...afterTry, days: daysOf("o......", { total: 0 }) })).includes("Start with one small thing"));
  {
    // The second try without practice in between pays nothing and leaves no row: what was tapped here is enough.
    const withTest = dataOf({ templates: [goalRow("t")], more: { level: levelOf(0), days: daysOf("o......", { total: 1 }), mainGoal: { ...none0, main, any: true }, cards: cards0, visited: false, mood: { ask: false, done: true, goal: null } } });
    replies.triedTest = () => ({ ...tried, value: { ...tried.value, xp: 0, undo: { ...undoOfTry, paidOn: null } } });
    const s = open(withTest);
    await tick(400);
    (propsIn(s, "Task") as unknown as { onNotYet: () => void }).onNotYet();
    await tick(450);
    (propsIn(s, "Passed") as unknown as { onNext: () => void }).onNext();
    await tick(30);
    const starts = (propsIn(s, "NowEnd") as unknown as { starts: string[] } | undefined)?.starts;
    s.unmount();
    same("...and one that paid nothing does too", starts, []);
  }
  check("an account with nothing in it starts: the quote, the question with its field and button, then the smaller rows in order", order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), JSON.stringify(order));
  check("...with nothing else asked of it: no zeros, no level, no week, no offer, nothing left", !/rw-week|rw-day|nw-reward|role="meter"|class="nw-offer"|That&#x27;s today| left/.test(first) && first.includes('class="rw-lv" data-size="bar" data-none=""') && first.includes("Nothing due"));
  check("...and none of them is \"Practise\", nor is a habit open before it is asked for", !/Practise|Stretch</.test(first) && /aria-expanded="false"[^>]*><span class="nw-row-w"><span class="nw-row-t">One small habit/.test(first));
  check("with a goal and nothing else begun there is no field: the title, and the same rows", ((h) => h.includes("Start with one small thing") && !/nw-goal"|Or start smaller/.test(h) && ["One small habit", "Write down one thing you learned", "Save a place you like"].every((w) => h.includes(w)))(html(fresh({ mainGoal: { ...none0, main, any: true } }))));
  check("a hard day asks for no goal, and keeps the small rows", ((h) => h.includes("Start with one small thing") && !h.includes("What do you want to be able to do?"))(html(fresh({ heavy: true }))));
  check("a goal read that failed is not called no goal", !html(fresh({ mainGoal: null })).includes("What do you want to be able to do?") && html(fresh({ mainGoal: null })).includes("Save a place you like"));
  check("a goal that isn't in the day yet is the one thing offered instead", ((h) => h.includes("Finish setting up your goal") && !h.includes("Start with one small thing"))(html(fresh({ mainGoal: { ...none0, any: true }, unplanned: GOAL }))));
  check("a card written today is a real day", ((h) => !h.includes("Start with one small thing") && !h.includes("What did you learn today?</b>"))(html(fresh({ cards: { ...cards0, total: 1, today: 1 } }))));

  // Its rows open the box with a line in it; the user's own words are put by, and are back once it closes.
  type Box = { open: boolean; learn: boolean; draft: { text: string }; onDraft: (d: unknown) => void; onClose: () => void; onSaved: (r: unknown, s: unknown, more: boolean) => void };
  type End = { onLine: (l: string) => void; onLearn: () => void; quote: unknown; starts: string[]; log: { name: string; href?: string }[] };
  const begin = open(fresh());
  const box = () => propsIn(begin, "NowBox") as unknown as Box;
  const end = () => propsIn(begin, "NowEnd") as unknown as End;
  end().onLine(STARTERS[0].line);
  await tick(5);
  const walk = box();
  walk.onClose();
  end().onLine(STARTERS[1].line);
  await tick(5);
  const second = box().draft.text;
  box().onDraft({ ...box().draft, text: "my own words" });
  await tick(5);
  end().onLine(STARTERS[2].line);
  await tick(5);
  const third = box().draft.text;
  box().onClose();
  await tick(5);
  same("a first habit opens the box with its line, whatever was typed, which is back once the box closes", [walk.open, walk.draft.text, second, third, box().draft.text], [true, STARTERS[0].line, STARTERS[1].line, STARTERS[2].line, "my own words"]);
  end().onLearn();
  await tick(5);
  const kept1 = [box().learn, box().draft.text];
  box().onDraft({ ...box().draft, text: "a card half typed" });
  await tick(5);
  box().onClose();
  await tick(5);
  same("...a half typed line and the words put by are both kept", box().draft.text, "a card half typed\nmy own words");
  box().onDraft({ ...box().draft, text: STARTERS[0].line });
  await tick(5);
  end().onLearn();
  await tick(5);
  same("asked for a card, the box asks for one, with nothing in it", [...kept1, box().learn, box().draft.text], [true, "", true, ""]);

  // A place saved from the box: a photo is one tap away while its line is up, and its row leads to it.
  box().onSaved({ kind: "place" }, { ok: true, said: "Cafe saved in Places", link: { label: "Add a photo", href: "/places/p1/edit" }, log: { name: "Cafe", what: "Place", href: "/places/p1" } }, false);
  await tick(5);
  const link = () => elementWhere(begin.tree(), (e) => e.props.href === "/places/p1/edit");
  check("after a place is saved, a photo is one tap away, and its row leads to it", line(begin) === "Cafe saved in Places" && link() !== null && end().log.some((l) => l.href === "/places/p1") && end().starts.length === 0, JSON.stringify([line(begin), end().log, end().starts]));

  // A feeling typed into the box gets its quote, which stays for the end of the day.
  const answer1 = { kind: "quotes", quotes: [{ key: "q1", text: "Begin anywhere.", author: "Someone", why: "", kept: false }] };
  replies.markQuote = () => ({ ok: true });
  box().onSaved({ kind: "mood", will: "" }, { ok: true, said: "Check-up saved", answer: answer1, log: { name: "Check-up", what: "Tired", href: "/train/mind", check: true }, undo: { what: "the check-up", ms: 60_000, run: async () => null } }, false);
  await tick(400);
  const replied = propsIn(begin, "Reply") as unknown as { reply: unknown; onNext: (q: unknown) => void } | undefined;
  check("a feeling typed into the box is answered with its quote", replied !== undefined && JSON.stringify(replied.reply) === JSON.stringify(answer1) && !box().open);
  check("...and the link of the line before it is gone", link() === null);
  replied?.onNext(answer1.quotes[0]);
  await tick(5);
  same("the quote stays on the finished screen", [propsIn(begin, "Reply") === undefined, end()?.quote], [true, { text: "Begin anywhere.", author: "Someone" }]);
  begin.unmount();
  await goalChecks();
  store.clear();
  (g.document as { cookie: string }).cookie = "";

  // Undone, the words of a feeling are in the box again, under what was typed there since.
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const felt = open(fresh());
  const feltBox = () => propsIn(felt, "NowBox") as unknown as Box;
  const plus = () => elementWhere(felt.tree(), (e) => e.props.className === "nw-plus")?.props as { "aria-label"?: string } | undefined;
  const undoIt = async (typedSince: string) => {
    feltBox().onDraft({ ...feltBox().draft, text: typedSince });
    feltBox().onSaved({ kind: "mood", will: "", line: "I feel tired of my job" }, { ok: true, said: "Check-up saved", answer: null, undo: { what: "the check-up", ms: 60_000, run: async () => null } }, false);
    await tick(5);
    const foot = elementWhere(felt.tree(), (e) => String(e.props["aria-label"] ?? "").startsWith("Undo"));
    (foot?.props.onClick as () => void)();
    await tick(10);
    return feltBox().draft.text;
  };
  same("Undo gives the words of a feeling back, and writes over nothing", [await undoIt(""), await undoIt("buy milk")], ["I feel tired of my job", "buy milk\nI feel tired of my job"]);
  check("...kept over a reload too", (store.get("xtnl:now:draft") ?? "").includes("I feel tired of my job"));
  feltBox().onDraft({ ...feltBox().draft, text: "" });
  await tick(5);
  // What a button put in the box gives way: it is nobody's words.
  (propsIn(felt, "NowAll") as unknown as { onFind: () => void }).onFind();
  await tick(5);
  const seeded = [feltBox().draft.text, plus()?.["aria-label"]];
  feltBox().onClose();
  (propsIn(felt, "NowEnd") as unknown as End).onLine(STARTERS[0].line);
  await tick(5);
  same("\"Find anything\" left as it was is no draft: the next row's line takes its place", [...seeded, feltBox().draft.text], ["find ", "Write, do or find anything", STARTERS[0].line]);
  const who = renderToStaticMarkup((propsIn(felt, "NowBox") as unknown as { people: ReactElement }).people);
  check("who to talk to is the support card's own list, each a tap to call", who.includes(PEOPLE_TITLE.replace("'", "&#x27;")) && who.includes('href="tel:131114"') && who.includes("Lifeline 13 11 14") && who.includes('href="tel:000"'), who);
  felt.unmount();
  store.clear();

  // The box itself: who to talk to is there as the line is typed, whatever kind is picked.
  const { NowBox } = await import("../src/components/now/NowBox");
  const { saveBox, newKeys } = await import("../src/components/now/now-saves");
  const boxWith = (text: string, learn = false) => {
    let draft = { text, edits: { cut: [], drop: [], answers: {}, saved: [] } };
    const props = () => ({ open: true, learn, onLearnOver: () => undefined, onClose: () => undefined, draft, onDraft: (d: typeof draft) => { draft = d; }, ctx, people: createElement("aside"), tools: {}, ready: () => true, onSaved: () => undefined, onFailed: () => undefined, canFront: () => false, onFront: () => undefined });
    const b = mountHooks(NowBox as unknown as (p: ReturnType<typeof props>) => unknown, props(), contextOf as never);
    const button = (name: string) => elementWhere(b.tree(), (e) => e.type === "button" && e.props.children === name);
    const state = () => [elementWhere(b.tree(), (e) => e.type === "aside") !== null, elementWhere(b.tree(), (e) => e.props["aria-label"] === "Save") !== null];
    return { state, picked: (name: string) => button(name)?.props["aria-pressed"], pick: (name: string) => (button(name)?.props.onClick as () => void)(), has: (name: string) => button(name) !== null, answer: (a: string) => { const cards = elementOf(b.tree(), "Cards")!.props as unknown as { reading: { cards: { key: string }[] }; edits: object; onEdits: (e: unknown) => void }; cards.onEdits({ ...cards.edits, answers: { [cards.reading.cards[0].key]: a } }); b.render(props()); }, said: () => elementWhere(b.tree(), (e) => e.type === "p" && e.props.role === "status")?.props.children, enter: () => { (elementOf(b.tree(), "Cards")!.props.onKey as (e: unknown) => void)({ key: "Enter", nativeEvent: {}, preventDefault: () => undefined }); return elementWhere(b.tree(), (e) => e.type === "textarea")?.props.readOnly; }, type: (t: string) => { (elementWhere(b.tree(), (e) => e.type === "textarea")?.props.onChange as (e: unknown) => void)({ target: { value: t } }); b.render(props()); }, close: () => b.unmount() };
  };
  const g0 = globalThis as unknown as { requestAnimationFrame?: unknown };
  g0.requestAnimationFrame ??= (fn: () => void) => setTimeout(fn, 0);
  const hard = boxWith("I want to die");
  const atOnce = [...hard.state(), hard.has("Goal")];
  hard.pick("Task");
  const asTask = hard.state();
  hard.close();
  same("the people to talk to are there before any save, with nothing to save and no Goal; picked by hand, it can be saved and they stay", [atOnce, asTask], [[true, false, false], [true, true]]);
  const learnt = boxWith("I want to die", true);
  const asCard = learnt.state();
  learnt.close();
  same("...also in the box that asks for a card", asCard, [true, false]);
  const turned = boxWith("read more");
  turned.pick("Goal");
  turned.type("I want to kill myself");
  const after1 = turned.state();
  turned.close();
  same("...and a kind picked before the line said so doesn't hold", after1, [true, false]);
  // The words can be in the card's answer: Enter and the arrow wait for a tap on Card, made with the people on the screen.
  for (const [how, first] of [["read as a card", false], ["Card picked before the answer was typed", true]] as const) {
    const answered = boxWith("what is wrong with me");
    if (first) answered.pick("Card");
    answered.answer("not much");
    const before = answered.state();
    answered.answer("i want to die");
    const waits = [answered.state(), answered.enter(), answered.said()];
    answered.pick("Card");
    const tapped = [answered.state(), answered.said()];
    answered.answer("not much");
    answered.answer("i want to die");
    const again = [answered.state(), answered.enter()];
    answered.pick("Card");
    const sent = answered.enter();
    answered.close();
    same(`...an answer that says so waits for a tap on Card (${how})`, [before, waits, tapped, again, sent], [[false, true], [[true, false], false, "Nothing is saved or sent. Tap Card to save it as a card"], [[true, true], "Makes a card"], [[true, false], false], true]);
  }
  const plainBox = boxWith("die hard is a film");
  const none1 = plainBox.state();
  plainBox.close();
  same("any other line has none of it", none1, [false, true]);
  const both = boxWith("I feel tired. Book a blood test on Monday at 9am");
  const first1 = [both.picked("Task"), both.picked("Mood")];
  both.pick("Mood");
  const then1 = [both.picked("Task"), both.picked("Mood")];
  both.close();
  same("a feeling with something to do is a task, and one tap from Mood", [first1, then1], [[true, false], [false, true]]);

  // What a feeling saves, and in what order.
  const withKeys = { unit: "kg", keys: newKeys(() => undefined), anyway: false, tick: () => null, instanceOf: () => null, refresh: () => undefined } as never;
  const sent: string[] = [];
  let noteOk = true;
  replies.createFromCapture = (text: string) => (sent.push(`note ${text}`), noteOk ? { ok: true, value: { id: "n1", duplicate: false } } : { ok: false, error: "Not saved" });
  replies.checkUp = (c: { word: string }) => (sent.push(`check ${c.word}`), { ok: true, value: { id: "c1", answer: null } });
  replies.undoCapture = (id: string) => (sent.push(`undo ${id}`), { ok: true });
  replies.deleteCheck = (id: string) => (sent.push(`delete ${id}`), { ok: true });
  const took = await saveBox(readBox("I feel tired of my job", "mood", ctx), withKeys);
  const undone1 = took.ok ? await took.undo?.run() : "not saved";
  same("the whole line is a note before its check-in is saved, and Undo takes both back", [sent.splice(0), undone1], [["note idea: I feel tired of my job", "check Tired", "undo n1", "delete c1"], null]);
  // Its first try got the note in and lost the check-in: the second finds the note there, and Undo takes that back too.
  const plainUndo = replies.undoCapture;
  replies.createFromCapture = (text: string) => (sent.push(`note ${text}`), { ok: true, value: { id: "n1", duplicate: true } });
  const again = await saveBox(readBox("I feel tired of my job", "mood", ctx), withKeys);
  same("after a retry Undo still takes the note back", [again.ok ? await again.undo?.run() : "not saved", sent.splice(0)], [null, ["note idea: I feel tired of my job", "check Tired", "undo n1", "delete c1"]]);
  replies.undoCapture = (id: string) => (sent.push(`undo ${id}`), { ok: false, error: "Too late to undo" });
  const late = await saveBox(readBox("I feel tired of my job", "mood", ctx), withKeys);
  const undoneOf = (r: typeof late) => { const u = r.ok ? r.undo?.undone : null; return typeof u === "function" ? u() : u; };
  same("a note too old to take back stays, the check-in goes, and it says so", [late.ok ? await late.undo?.run() : "not saved", sent.splice(0).slice(2), undoneOf(late)], [null, ["undo n1", "delete c1"], "Check-up undone. The note was kept in the Brain, and your words are back behind +"]);
  replies.undoCapture = () => { throw new Error("offline"); };
  const cut = await saveBox(readBox("I feel tired of my job", "mood", ctx), withKeys);
  const cutWhy = cut.ok ? await cut.undo?.run() : null;
  same("with no reply nothing else is undone, so it can be tried again", [typeof cutWhy, sent.splice(0).slice(2)], ["string", []]);
  replies.undoCapture = plainUndo;
  replies.createFromCapture = (text: string) => (sent.push(`note ${text}`), noteOk ? { ok: true, value: { id: "n1", duplicate: false } } : { ok: false, error: "Not saved" });
  noteOk = false;
  const kept0 = await saveBox(readBox("I feel tired of my job", "mood", ctx), withKeys);
  same("a note that didn't save stops it: the words are still in the box", [kept0.ok, sent.splice(0)], [false, ["note idea: I feel tired of my job"]]);
  noteOk = true;
  await saveBox(readBox("feeling tired", "mood", ctx), withKeys);
  const refused = await saveBox(readBox("I want to die", "mood", ctx), withKeys);
  same("one word is only a check-in, and a line about wanting to die is no check-in, so no quote answers it", [sent.splice(0), refused.ok], [["check Tired"], false]);
  delete replies.createFromCapture;

  // A half-typed answer outlives a feeling logged over its card.
  replies.loadBacks = (ids: string[]) => ({ ok: true, backs: ids.map((ideaId) => ({ ideaId, answer: "x", why: null, gotDay: "2027-01-04", againDay: "2027-01-02", label: ideaId })) });
  (g.document as { cookie: string }).cookie = "";
  const half = open(dataOf({ cards: ["h1", "h2"] }));
  await tick(450);
  const halfCard = () => propsIn(half, "Card") as unknown as { answer: string | null; onAnswer: (t: string) => void } | undefined;
  halfCard()!.onAnswer("half an ans");
  (propsIn(half, "NowBox") as unknown as Box).onSaved({ kind: "mood", will: "", line: "feeling tired" }, { ok: true, said: "Check-up saved", answer: answer1 }, false);
  await tick(400);
  const over = halfCard() === undefined;
  (propsIn(half, "Reply") as unknown as { onNext: (q: unknown) => void }).onNext(answer1.quotes[0]);
  await tick(5);
  same("an answer half typed is still there after a feeling was logged over its card", [over, halfCard()?.answer], [true, "half an ans"]);
  half.unmount();

  // The third question of the check-up, with a goal and without one.
  const asked3 = async (goal: string | null) => {
    const s = open(dataOf({ more: { mood: { ask: true, done: false, goal } } }));
    await tick(400);
    const mood = elementOf(s.tree(), "Mood")?.props as Record<string, never> | undefined;
    s.unmount();
    return mood?.goal;
  };
  same("the check-up is told whether there is a goal", [await asked3(null), await asked3("Ten strict pull-ups")], [null, "Ten strict pull-ups"]);
  check("...and asks about where you're heading with none", new Set<string>([HEADING_QUESTION, GOAL_QUESTION]).size === 2 && /atLife \? LIFE_QUESTION : goal === null \? HEADING_QUESTION : GOAL_QUESTION/.test(screen));

  // Stuck, or unsure: the goal's practice next, in its small form.
  const stuck = async (goal: number, mvv: string | null = "5 minutes of it") => {
    const sent: unknown[] = [];
    replies.checkUp = () => ({ ok: true, value: { id: "c1", answer: answer1 } });
    replies.completeTask = (...a: never[]) => {
      sent.push(a);
      return { ok: true, value: { instanceId: "i1", receipt: { xp: 5 }, celebrations: [], goal: null } };
    };
    const s = open(dataOf({ templates: [{ ...plain, id: "other", title: "Call the bank", captureKey: null, recurrence: null, kind: "TODO", dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null }, { ...goalRow("p"), mvv }], more: { mood: { ask: true, done: false, goal: main.goal } } }));
    await tick(400);
    const mood = () => elementOf(s.tree(), "Mood")?.props as unknown as { onCell: (c: { valence: number; energy: number }) => void; onSave: (t: unknown, ms: number | null) => void };
    mood().onCell({ valence: -1, energy: -1 });
    await tick(5);
    mood().onSave({ stress: 2, life: 2, goal }, null);
    await tick(400);
    (propsIn(s, "Reply") as unknown as { onNext: (q: unknown) => void }).onNext(answer1.quotes[0]);
    await tick(400);
    const task = propsIn(s, "Task") as unknown as { small: boolean; item: { row: { template: { id: string } } }; onDone: (o?: unknown) => void } | undefined;
    task?.onDone({ mvv: true });
    await tick(20);
    s.unmount();
    return [task?.item.row.template.id, task?.small, JSON.stringify(sent).includes('"mvv":true')];
  };
  same("a goal that feels stuck brings its practice up, small, and a tick of that is the small one", await stuck(0), ["goal-p", true, true]);
  same("one that is going well changes nothing", (await stuck(3))[1], false);
  same("nor does a practice with no small form", (await stuck(1, null))[1], false);

  // The day's three are done: their chest is the one thing offered.
  const waiting = { chest: chestOf(), ...WEEK, perkWaits: true, emblemWaits: true };
  const later = (more: Partial<Record<keyof NowData, unknown>>, skip: string[] = ["chest"]) =>
    renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams() as never }, createElement(StreakProvider, null, createElement(NowScreen, { ...propsOf(dataOf({ more })), put: { later: [], skip } } as never))))).replace(/<!-- -->|<svg.*?<\/svg>/g, "");
  const offersIn = (h: string) => [...h.matchAll(/class="nw-offer"[^>]*><span>.*?<\/span><b>(.*?)<\/b>/g)].map((m) => m[1].replace("&#x27;", "'"));
  // Changed 2027-01: a perk and a gift are picked on You. Their place here is for the goal, the question, the review or the cards.
  same("the finished screen offers two things at most: the chest, then what helps next; never a perk or an emblem", [offersIn(later(waiting)), offersIn(later({ chest: chestOf() })).length <= 2, offersIn(later({ perkWaits: true, emblemWaits: true }, [])).some((x) => /perk|emblem|gift/i.test(x))], [["Open today's chest", "Look back at your week"], true, false]);
  check("...and nothing of this screen can pick one", !/PickStage|learnPerk|pickFreeEmblem/.test(screen + page));
  await rewardChecks();
  check("a day with no card written asks what was learned", html(dataOf({ templates: [{ ...plain, captureKey: null, kind: "HABIT", recurrence: "DAILY", dueDay: null, planDay: null, dueKind: null, startDay: "2099-01-01", archivedAt: null, completedAt: null }], more: { cards: { ...cards0, total: 5 } } })).includes("<b>What did you learn today?</b>"));

  // What a chest held to keep: shown in it, one of two picked after it, and named at the day's end.
  async function collectChecks() {
    const { CHOICES, FIND_ODDS, FINDS, showOne } = await import("../src/app/dev/style/reward/fixtures");
    const clean = () => {
      (g.document as { cookie: string }).cookie = "";
      store.clear();
    };
    const collectOf = (over: object = {}) => ({ odds: FIND_ODDS, lastFind: null, choice: null, boost: null, fresh: [], objects: 14, topics: 5, ...over });
    const task = { ...plain, id: "one", title: "Task one", captureKey: null, recurrence: null, kind: "TODO", mvv: null, dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null };
    type S = ReturnType<typeof open>;
    const rowsOf = (s: S) => (propsIn(s, "NowAll") as unknown as { sections: { rows: { id: string; name: string; sub?: string | null; href?: string; go?: () => void }[] }[] }).sections.flatMap((x) => x.rows);
    const OLIVE = { id: "wood-olive", title: "Olive wood", sub: "A new chest · Day 3", wood: "wood-olive", art: "/chest/v2/wood-olive-s.webp" };
    const endOf = (s: S) => propsIn(s, "NowEnd") as unknown as { find: { title: string } | null; fresh?: { title: string }[]; reward: { seals: string[] } | null } | undefined;
    const stageOf = (s: S) => propsIn(s, "ChestStage") as unknown as { finds: unknown; open: () => Promise<unknown>; onNext: () => void; onLater: () => void } | undefined;
    const pickOf = (s: S) => propsIn(s, "PickFind") as unknown as { choice: { day: string }; onPick: (day: string, which: 0 | 1) => Promise<unknown>; onKeep: () => void; onDone: () => void } | undefined;
    const offered = (more: object) => offersIn(later(more, []));

    same("seals: the level first; a thing won is a line only when it has no picture beside them", [
      sealLines([{ kind: "keepsake", facts: { title: "Olive wood" } }, { kind: "character-level", facts: { title: "Level 5" } }] as never, ["Olive wood"]),
      sealLines([{ kind: "keepsake", facts: { title: "Olive wood" } }] as never),
      sealLines([["character-level", "Level 5"], ["habit-rung", "Read is Established"], ["plan-week", "Every plan quest done"], ["perk", "Steady hand"]].map(([kind, title]) => ({ kind, facts: { title } })) as never, ["Agarwood"]).length,
    ], [["Level 5"], ["New: Olive wood"], 3]);

    same("a pick that waits is offered at the end, before the week's review, never beside today's own chest, and not once it was kept for later", [
      offered({ collect: collectOf({ choice: CHOICES.two }) })[0],
      offered({ ...WEEK, collect: collectOf({ choice: CHOICES.two }) }),
      offersIn(later({ chest: chestOf(), collect: collectOf({ choice: CHOICES.two }) })).includes("Pick one of two"),
      offersIn(later({ collect: collectOf({ choice: CHOICES.two }) }, [`pick:${CHOICES.two.day}`])).includes("Pick one of two"),
    ], ["Pick one of two", ["Pick one of two", "Look back at your week"], false, false]);

    // A rare chest: opened, then its two, then the day.
    clean();
    const openedOnce = (show: object) => {
      replies.openChest = () => ({ ok: true, value: { receipt: RECEIPTS.common, show, duplicate: false } });
    };
    const pickedAs: unknown[] = [];
    replies.pickFind = (...a: never[]) => {
      pickedAs.push(a);
      return { ok: true, value: { find: FINDS.fork, which: 0, duplicate: false } };
    };
    openedOnce({ find: null, choice: CHOICES.two });
    const s1 = open(dataOf({ templates: [task], more: { chest: chestOf(), collect: collectOf() } }));
    await tick(400);
    const odds = stageOf(s1)?.finds === FIND_ODDS;
    await stageOf(s1)!.open();
    await tick(5);
    stageOf(s1)!.onNext();
    await tick(5);
    const asked = pickOf(s1)?.choice.day;
    await pickOf(s1)!.onPick(CHOICES.two.day, 0);
    await tick(400);
    pickOf(s1)!.onDone();
    await tick(5);
    same("a rare chest's two are asked right after it, and then the day goes on", [odds, asked, pickedAs, pickOf(s1) === undefined, propsIn(s1, "Task") !== undefined], [true, CHOICES.two.day, [[CHOICES.two.day, 0, { refresh: true }]], true, true]);
    s1.unmount();

    clean();
    openedOnce(showOne(FINDS.fork));
    const s2 = open(dataOf({ templates: [task], more: { chest: chestOf(), collect: collectOf() } }));
    await tick(400);
    await stageOf(s2)!.open();
    await tick(5);
    stageOf(s2)!.onNext();
    await tick(5);
    check("a chest with one find asks nothing after it", pickOf(s2) === undefined && propsIn(s2, "Task") !== undefined);
    s2.unmount();

    clean();
    openedOnce({ find: null, choice: CHOICES.two });
    const s3 = open(dataOf({ templates: [task], more: { chest: chestOf(), collect: collectOf() } }));
    await tick(400);
    stageOf(s3)!.onLater();
    await tick(5);
    check("a chest left closed asks nothing", pickOf(s3) === undefined && propsIn(s3, "Task") !== undefined);
    s3.unmount();

    // The day's end: what was found today, and the way to all of it.
    clean();
    const paid = { id: "boost:2026-12-30", title: "15 XP more", sub: "For your practice", wood: null, art: "/chest/v2/boost.webp" };
    const wonHtml = html(dataOf({ more: { collect: collectOf({ fresh: [OLIVE, paid] }) } }));
    check("XP that came on top is said beside a thing won, never counted as one in the collection; alone it has the picture", wonHtml.includes("15 XP more. For your practice") && !/more in your collection/.test(wonHtml) && html(dataOf({ more: { collect: collectOf({ fresh: [paid] }) } })).includes("boost.webp"));
    const e1 = open(dataOf({ more: { collect: collectOf({ lastFind: FINDS.fork, fresh: [OLIVE] }) } }));
    await tick(5);
    const row = rowsOf(e1).find((r) => r.id === "collection");
    same("the end shows today's find and what was won, each with its picture; See all leads to the collection", [endOf(e1)?.find?.title, endOf(e1)?.fresh?.map((x) => x.title), row?.sub, row?.href], ["Tuning fork", ["Olive wood"], "14 objects on 5 shelves", "/you/collection"]);
    e1.unmount();

    // Not read, momentum off, an empty account: nothing of it, and nothing breaks.
    clean();
    const e2 = open(dataOf({ more: { collect: null } }));
    await tick(5);
    const none = [endOf(e2)?.find ?? null, rowsOf(e2).some((r) => r.id === "collection" || r.id === "pick"), offered({ collect: null }).includes("Pick one of two")];
    e2.unmount();
    const e3 = open(dataOf({ more: { collect: null, chest: null, three: [], days: null } }));
    await tick(5);
    const off = [endOf(e3)?.find ?? null, stageOf(e3) === undefined];
    e3.unmount();
    const e4 = open(dataOf({ more: { collect: collectOf({ objects: 0, topics: 0 }) } }));
    await tick(5);
    const empty = rowsOf(e4).some((r) => r.id === "collection");
    e4.unmount();
    same("counts that could not be read, momentum off and an empty account show no find, no pick and no row", [none, off, empty], [[null, false, false], [null, true], false]);

    // A hard day.
    clean();
    const h = open(dataOf({ more: { heavy: true, collect: collectOf({ lastFind: FINDS.fork, fresh: [OLIVE], choice: CHOICES.two }) } }));
    await tick(5);
    const hard = [endOf(h)?.find ?? null, (endOf(h)?.fresh ?? []).length > 0 || (endOf(h)?.reward?.seals ?? []).some((x) => x.startsWith("New")), pickOf(h) === undefined];
    rowsOf(h).find((r) => r.id === "pick")?.go?.();
    await tick(5);
    same("on a hard day nothing of it is said or asked; See all still leads to the pick", [hard, pickOf(h) !== undefined], [[null, false, true], true]);
    h.unmount();
    check("on a hard day no pick is offered at the end", !offersIn(later({ heavy: true, collect: collectOf({ choice: CHOICES.two }) }, [])).includes("Pick one of two"));
    clean();
    delete replies.openChest;
    delete replies.pickFind;
  }

  // What a day earns: the bar, the chest, the week, and coming back.
  async function rewardChecks() {
    (g.document as { cookie: string }).cookie = "";
    const row1 = (id: string, more: object = {}) => ({ ...plain, id, title: `Task ${id}`, captureKey: null, recurrence: null, kind: "TODO", mvv: null, dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null, ...more });
    const two = [row1("one"), row1("two")];
    const task = html(dataOf({ templates: two }));
    check("the level bar is at the top, in the place of the pieces: its level, how far, and what is left", task.includes('role="meter" aria-label="Level 5"') && task.includes(`aria-valuetext="${barWords(levelOf(176))}"`) && task.includes('data-ledger-target="xp"') && !task.includes("nw-segs"), task.slice(0, 1200));
    check("...with the words under it as before", / left/.test(task));
    check("no word of a day streak anywhere on the screen's own files", !/streak/i.test(["NowEnd.tsx", "NowRewards.tsx", "NowAll.tsx", "pieces.tsx"].map((f) => readFileSync(join("src/components/now", f), "utf8")).join("")) && !/-day streak|Its streak|keep their streak/.test(screen));

    // The bar moves with the tap, and back when it isn't saved.
    let answerTick: (a: Answer) => void = () => undefined;
    replies.completeTask = () => new Promise<Answer>((res) => (answerTick = res));
    const bar = (s: ReturnType<typeof open>) => (propsIn(s, "LevelBar") as unknown as { xp: number } | undefined)?.xp ?? -1;
    const s1 = open(dataOf({ templates: two }));
    await tick(400);
    const at0 = bar(s1);
    (propsIn(s1, "Task") as unknown as { onDone: () => void }).onDone();
    await tick(5);
    const up1 = bar(s1);
    answerTick({ ok: false, error: "Not saved. Try again." });
    await tick(30);
    same("a tick moves the bar at once, and a save that is refused puts it back and says so", [at0, up1 > at0, bar(s1), line(s1)], [176, true, 176, "Not saved. Try again."]);
    s1.unmount();

    // The last of the three: said before the tap, a moment to be seen, then the chest.
    const three = THREE.map((q) => (q.slot === "TASK" ? { ...q, quest: { slot: "TASK", kind: "TEMPLATE", templateId: "one", track: "CRAFT", raw: 1, score: 1, title: "Task one" } } : q));
    const locked = { three: three.map((q) => (q.slot === "BODY" ? { ...q, done: false } : q)), chest: chestOf({ state: "locked", done: 1 }) };
    const last = dataOf({ templates: two, more: locked });
    const s2 = open(last);
    await tick(400);
    const t2 = () => propsIn(s2, "Task") as unknown as { yesLine: string | null; done?: string; onDone: () => void; item: { id: string } } | undefined;
    const said2 = t2()?.yesLine;
    t2()!.onDone();
    await tick(5);
    const shown2 = [t2()?.item.id, t2()?.done];
    answerTick({ ok: true, value: { instanceId: "i1", receipt: { xp: 18 }, celebrations: [], goal: null } });
    await tick(5);
    s2.render(propsOf(dataOf({ templates: [two[1]], more: { ...locked, three: three.map((q) => ({ ...q, done: true })), chest: chestOf() } })));
    await tick(1000);
    const chest2 = propsIn(s2, "ChestStage") as unknown as { of: string; onLater: () => void } | undefined;
    same("the tick that closes the three says so first, stays a moment, and its chest is the next thing", [said2, shown2, chest2?.of, line(s2)], ["Opens the chest", ["t:one", "all"], "today", "+18 XP"]);
    await tick(400);
    chest2?.onLater();
    await tick(5);
    check("Later puts the chest at the end, and it does not come up again by itself", propsIn(s2, "ChestStage") === undefined && t2()?.item.id === "t:two");
    s2.unmount();

    // One that was ready for another reason does not take away what is on screen.
    (g.document as { cookie: string }).cookie = "";
    const s3 = open(dataOf({ templates: two, more: locked }));
    await tick(400);
    s3.render(propsOf(dataOf({ templates: two, more: { ...locked, chest: chestOf() } })));
    await tick(5);
    const held3 = propsIn(s3, "ChestStage") === undefined && propsIn(s3, "Task") !== undefined;
    (propsIn(s3, "Task") as unknown as { onLater: () => void }).onLater();
    await tick(5);
    check("a chest that turns ready while a task is up waits until that task is behind you", held3 && propsIn(s3, "ChestStage") !== undefined);
    s3.unmount();

    // The chest as it is drawn.
    const { ChestStage } = await import("../src/components/reward/ChestStage");
    const { PickStage } = await import("../src/components/reward/PickStage");
    const { LevelBar } = await import("../src/components/reward/LevelBar");
    const stageOf = (more: object) => renderToStaticMarkup(createElement(ChestStage, { chest: chestOf({ gift: "first" }), trim: null, open: async () => ({ ok: false as const, error: "" }), onNext: () => undefined, onLater: () => undefined, ...more } as never)).replace(/<!-- -->/g, "");
    const closed = stageOf({});
    check("the first chest says what it holds, with Later and Open", ["You did enough for it", "Your first chest", "Ember flame, 20 XP and 8 MP inside", "What can be inside", ">Later<", ">Open<"].every((w) => closed.includes(w)), closed.slice(0, 600));
    const opened = stageOf({ opened: RECEIPTS.first });
    check("open, it has its lines and one Next, all there with nothing moving", ["Rare", "+20 XP", "+8 MP", "Ember flame", ">Next<"].every((w) => opened.includes(w)) && !opened.includes(">Later<") && !/opacity:0/.test(opened));
    check("yesterday's is named so, and has no odds to look at", ((h) => h.includes("Yesterday&#x27;s chest") && !h.includes("What can be inside"))(stageOf({ of: "yesterday", chest: chestOf() })));
    const { ChestArt, FRAMES, prizeSrc, chestSheet } = await import("../src/components/reward/ChestArt");
    const { COSMETICS } = await import("../src/lib/momentum");
    const there = (src: string) => existsSync(`public${src}`);
    check("every look has its large and small pictures, and every prize and medal its own", [null, ...COSMETICS.filter((c) => c.kind === "TRIM").map((c) => c.id)].every((t) => there(chestSheet(t)) && there(chestSheet(t).replace(".webp", "-s.webp")) && (t === null || chestSheet(t).includes(t))) && ["xp", "mp", "rest", "medal-bronze", "medal-silver", "medal-gold", ...COSMETICS.filter((c) => c.kind === "FLAME").map((c) => c.id)].every((k) => there(prizeSrc(k)) && prizeSrc(k).includes(k)));
    const drawn = (more: object) => renderToStaticMarkup(createElement(ChestArt, more as never));
    check("the lid is a sheet of sixteen: closed is the first of them, open the last, and small is two", FRAMES === 16 && /--fx:0%;--fy:0%/.test(drawn({ big: true })) && /--fx:100%;--fy:100%/.test(drawn({ big: true, open: true })) && /plain-s\.webp/.test(drawn({ open: true })));
    same("what rises out of the chest: a thing to keep before an amount, the rest beside it", [RECEIPTS.first, RECEIPTS.common, RECEIPTS.full, RECEIPTS.look].map((x) => { const { hero, rest } = chestHero(chestLines(x)); return [hero?.text, rest.map((l) => l.text)]; }), [["Ember flame", ["+20 XP", "+8 MP"]], ["+20 XP", []], ["Rest days are full, so 8 MP", []], ["Star chest", []]]);
    const common = stageOf({ chest: chestOf(), opened: RECEIPTS.common });
    check("an amount is set large, said whole to a screen reader, and an ordinary chest is not called common", /<span class="sr-only">\+20 XP<\/span>/.test(common) && /<b data-n="20">20<\/b>/.test(common) && !/Common/.test(common) && /Rare/.test(stageOf({ chest: chestOf(), opened: RECEIPTS.rest })));
    same("what a chest held, in plain words", [RECEIPTS.rest, RECEIPTS.full, RECEIPTS.look, RECEIPTS.uncommon].map((x) => chestLines(x).map((l) => l.text)), [["One rest day"], ["Rest days are full, so 8 MP"], ["Star chest"], ["+8 MP"]]);
    check("the odds are published, and no word of a freeze, a hoard or a crit", ((w) => w.length >= 4 && /%/.test(w.join()) && !/freeze|hoard|crit/i.test(w.join()))(chestOddsWords(chestOf())) && giftWords().startsWith("Ember flame"));
    // What there is to keep.
    const { WOOD_LOOKS, chestSmall } = await import("../src/components/reward/ChestArt");
    check("every wood has its large and small pictures; a look this build does not know is plain", WOOD_LOOKS.length === 18 && WOOD_LOOKS.every((t) => there(chestSheet(t)) && there(chestSmall(t)) && chestSheet(t).includes(t)) && /plain/.test(chestSheet("wood-not-yet")));
    const kept = (find: (typeof FINDS)[keyof typeof FINDS], more: object = {}) => stageOf({ chest: chestOf(), opened: RECEIPTS.common, show: showOne(find), ...more });
    const fork = kept(FINDS.fork);
    check("an object is the hero of an ordinary chest: its name, its shelf and its fact, and the amount beside it, not large", ["Tuning fork", "Music, 3 of 8", "John Shore", "+20 XP", "music-tuning-fork.webp"].every((w) => fork.includes(w)) && fork.indexOf("Tuning fork") < fork.indexOf("+20 XP") && !fork.includes("rw-won") && !/opacity:0/.test(fork));
    same("where a find is shown: at once, after a rare thing, or picked first", [chestFind(RECEIPTS.common, showOne(FINDS.fork)), chestFind(RECEIPTS.first, showOne(FINDS.boot)), chestFind(RECEIPTS.rest, { find: null, choice: CHOICES.two }), chestFind(RECEIPTS.rest, { find: null, choice: { ...CHOICES.two, picked: 1 } }), chestFind(RECEIPTS.common, null)].map((x) => [x.now?.id ?? null, x.then?.id ?? null, x.pick]), [["music-tuning-fork", null, false], [null, "running-boot", false], [null, null, true], [null, "running-boot", false], [null, null, false]]);
    const firstKept = stageOf({ opened: RECEIPTS.first, show: showOne(FINDS.boot) });
    check("the first chest shows its flame as before; the object waits for Next", firstKept.includes("Ember flame") && !firstKept.includes("Walking boot"));
    check("a quote is set as a quote, with Keep it only when it can be kept", ((h, no) => h.includes("we do not dare") && h.includes("Seneca") && h.includes("Keep it") && !no.includes("Keep it"))(kept(FINDS.quote, { onKeepLine: async () => ({ ok: true as const }) }), kept(FINDS.quote)));
    same("a find as it is read out", [FINDS.stone, FINDS.quote, FINDS.treat].map((x) => findLines(x)[0]), ["Metronome, now in blue agate", "A quote", "Ten minutes in the sun"]);
    check("a full shelf shows its crest", kept(FINDS.full).includes("crest-music.webp") && kept(FINDS.full).includes("Music is full"));
    same("the odds of what there is to keep, after the amount's own", [chestOddsWords(chestOf(), FIND_ODDS).slice(4), chestOddsWords(chestOf({ gift: "first" }), { ...FIND_ODDS, first: true }).at(-1), chestOddsWords(chestOf(), null).length], [["And something to keep:", "60%: an object. Music 48%, Running and walking 27%, Home 16%, others 9%", "14%: a quote worth keeping", "10%: a small treat", "8%: a look back", "8%: a boost, 15 XP more on another day", "In a rare one you pick one of two."], "And your first object, for sure.", 4]);
    same("with Warm-up the last line says whether it holds two", [true, false].map((moved) => chestOddsWords(chestOf({ moved }), FIND_ODDS).at(-1)), ["You moved today, so it holds two and you pick one.", "In a rare one you pick one of two. Move 10 minutes before you open it, and any one holds two."]);
    const errs: string[] = [];
    const wasError = console.error;
    console.error = (...a: unknown[]) => void errs.push(a.join(" "));
    const twice = stageOf({ chest: chestOf(), opened: receiptOf({ xp: 20, mp: 8 }), show: showOne(FINDS.fork) });
    console.error = wasError;
    check("two amounts in one chest have a row each", twice.includes("+20 XP") && twice.includes("+8 MP") && errs.length === 0, errs.join());
    const stageCode = readFileSync("src/components/reward/ChestStage.tsx", "utf8");
    check("on a hard day the chest does not sound, buzz or burst", /if \(!quietDay\(\)\) haptic\("mark"\)/.test(stageCode) && /if \(!quietDay\(\)\) \{\s+sound\("seal"\);\s+haptic\("seal"\);/.test(stageCode) && /if \(!quietDay\(\)\)\s+timers\.push\([\s\S]{0,200}burst\(/.test(stageCode) && stageCode.match(/\b(?:sound|haptic|burst)\(/g)?.length === 4);
    const { PickFind } = await import("../src/components/reward/PickFind");
    const twoUp = renderToStaticMarkup(createElement(PickFind, { choice: CHOICES.two, onPick: async () => ({ ok: false as const, error: "" }), onKeep: () => undefined }));
    check("one of two: both named, Take it waits for a tap, and it can be kept for later", ["Pick one of two", "Tuning fork", "Walking boot", "The other one can still come later.", "Keep it for later"].every((w) => twoUp.includes(w)) && /aria-disabled="true">Take it</.test(twoUp));

    // The collection, on its fixtures.
    const { CollectionPage } = await import("../src/components/collection/CollectionPage");
    const { COLLECTION_VIEWS } = await import("../src/app/dev/style/collection/fixtures");
    const no = async () => ({ ok: false as const, error: "" });
    const page = (v: keyof typeof COLLECTION_VIEWS) => renderToStaticMarkup(createElement(CollectionPage, { view: COLLECTION_VIEWS[v], actions: { pickFind: no, wearChest: no, addTreat: no, removeTreat: no, tookTreat: no, setWish: no, keepLine: no } })).replace(/<!-- -->/g, "");
    const pages = { full: page("months-in"), partial: page("partial"), empty: page("empty") };
    check("a shelf draws each piece from its own finish's sheet, and one still to come as a shape", ["background-image:url(/chest/v2/shelf-music.webp)", "background-image:url(/chest/v2/shelf-music-s.webp)", "mask-image:url(/chest/v2/shelf-music.webp)", 'aria-label="Tuning fork, from Music. Polished stone. Found 5 October 2026."', 'aria-label="Concert harp, from Music. Not here yet. Won by doing."'].every((w) => pages.full.includes(w)));
    check("the counts unread: what is won, no rank and no count of deeds", pages.partial.includes("The counts didn&#x27;t load.") && !/Soloist|Now 58|Next at/.test(pages.partial) && /Soloist/.test(pages.full));
    check("nothing yet: what comes first, and every topic by name", ["No objects yet", "24 shelves", "Running and walking"].every((w) => pages.empty.includes(w)));
    check("no word of anything missed, lost or lucky", !/missed|\blost\b|streak|rare drop|loot|jackpot/i.test(Object.values(pages).join().replace(/<[^>]+>/g, " ")));

    const picks = renderToStaticMarkup(createElement(PickStage, { kind: "perk", level: 5, offers: PERK_OFFERS, onPick: async () => ({ ok: true as const }), onKeep: () => undefined }));
    check("a choice: the level, its rows with their price, and Keep it for later", ["Level 5", "Pick a perk", PERK_OFFERS[0].name, "2 points", "1 point", "Keep it for later"].every((w) => picks.includes(w)) && !picks.includes("Take it"));
    const still = renderToStaticMarkup(createElement(LevelBar, { view: levelOf(176), xp: levelStart(6) + 10, from: 176 }));
    check("a bar is drawn at its end value; only Full moves it there", still.includes('aria-label="Level 6"') && still.includes(`scaleX(${levelOf(levelStart(6) + 10).progress})`) && /motionLevel\(\) !== "full"/.test(readFileSync("src/components/reward/LevelBar.tsx", "utf8")));

    // The end of the day.
    (g.document as { cookie: string }).cookie = "";
    const end1 = html(dataOf({ more: { lastWeekMp: 36 } }));
    check("the day's end is its reward: the bar, the week, the day", ["That&#x27;s today.", 'aria-label="Level 5"', "This week: Monday, Tuesday and Thursday done, Wednesday rest", "Day 12.", "Bronze week. One more day makes silver.", "Last week paid 36 MP"].every((w) => end1.includes(w)) && (end1.match(/role="meter"/g) ?? []).length === 2 && end1.includes('role="meter" aria-label="Practised"'), end1.slice(0, 3000));
    const hard = html(dataOf({ more: { heavy: true, lastWeekMp: 36 } }));
    check("...on a hard day its number alone: no medal, nothing more asked for", hard.includes("Day 12") && !/week\.|makes silver|paid 36/.test(hard));
    // What there is to pick, on You: a line in its row, and a dot on See all until You was opened.
    const youOf = (more: Partial<Record<keyof NowData, unknown>>) => { const h = html(dataOf({ more })); return [/<span class="nw-row-t">You<\/span><span class="nw-row-s"[^>]*>([^<]*)</.exec(h)?.[1], /See all<span class="sr-only">, something to pick on You<\/span><i aria-hidden="true"><\/i><\/button>/.test(h)]; };
    const both = { perkWaits: true, emblemWaits: true, picksNew: "5:5" };
    same("a perk and a gift to pick are said on the row of You, with a dot until it was opened; on a hard day neither", [youOf({ perkWaits: true, picksNew: "5:0" }), youOf({ emblemWaits: true, picksNew: "0:5" }), youOf(both), youOf({ ...both, picksNew: null }), youOf({ picksNew: null }), youOf({ ...both, heavy: true })], [["1 perk to pick", true], ["A gift to pick", true], ["A perk and a gift to pick", true], ["A perk and a gift to pick", false], ["Level, skills and settings", false], ["Level, skills and settings", false]]);
    const at = (perks: boolean, gifts: boolean, level: number) => picksKeyOf({ perks, points: level, gifts, level });
    same("...the dot: new until it was seen, back once with the next level, and not when a level is taken back", [picksNew(at(true, true, 5), null), picksNew(at(true, true, 5), "5:5"), picksNew(at(true, true, 6), "5:5"), picksNew(at(true, true, 4), "5:5"), picksNew(at(false, false, 6), "5:5"), picksNew(at(false, true, 7), "5:5"), picksNew(at(true, true, 10), "9:5"), picksNew(at(true, false, 5), "nonsense"), at(true, true, 12)], [true, false, true, false, false, false, true, true, "12:10"]);
    (g.document as { cookie: string }).cookie = `${PICKS_COOKIE}=5:5`;
    const seen = open(dataOf({ more: both }));
    const dots = () => elementWhere(seen.tree(), (e) => String(e.props.className ?? "") === "sr-only" && /to pick on You/.test(String(e.props.children))) != null;
    const gone0 = dots();
    (g.document as { cookie: string }).cookie = "";
    seen.again();
    same("...and a page that Back brings up as it was goes by the cookie", [gone0, dots()], [false, true]);
    seen.unmount();
    check("...You writes it, for what it has on offer, and Now only reads it", /useEffect\(\(\) => \{\s*if \(seen !== undefined\) writePicks\(seen\);\s*\}, \[seen\]\);/.test(read("src/components/home/YouOffers.tsx")) && !/writePicks/.test(screen) && /picksNew\(picks, jar\.get\(PICKS_COOKIE\)\?\.value\) \? picks : null/.test(read("src/app/now/page.tsx")));
    check("a week not begun, and one with too few free days, name no medal", dayWords(daysOf("o......"))?.week === null && dayWords(daysOf("ddd....", { need: null, medal: null }))?.week === null && dayWords(daysOf("o......", { total: 0 })) === null);
    same("only a medal still in reach is named, and a missed day never is", [dayWords(daysOf("mmdd..."))?.week, dayWords(daysOf("mmmmddo"))?.week, dayWords(daysOf("mmmmmmd"))?.week, dayWords(daysOf("ddddddd"))?.week, weekWords(daysOf("dmaro.."))], ["One more day makes bronze.", "One more day makes bronze.", null, "Gold week.", "This week: Monday done, Thursday rest, Wednesday away, today still open"]);

    // Coming back after days away.
    const gone = { days: daysOf("mmo....", { missedBefore: ["2026-12-28", "2026-12-29"] }) };
    const calls0 = calls.length;
    replies.markAway = () => ({ ok: true, value: {} });
    const s4 = open(dataOf({ templates: two, more: { ...gone, chest: chestOf() } }));
    await tick(400);
    const wel = () => propsIn(s4, "Welcome") as unknown as { total: number; level: number; set: boolean; onAway: () => void; onStart: () => void } | undefined;
    const first4 = [wel()?.total, wel()?.level, propsIn(s4, "Task") === undefined, propsIn(s4, "ChestStage") === undefined];
    wel()!.onAway();
    await tick(400);
    const set4 = wel()?.set;
    wel()!.onStart();
    await tick(5);
    same("two days missed: Welcome back comes before everything, sets them aside on one tap, and Start goes on", [first4, set4, calls.slice(calls0).filter((c) => c === "markAway").length, wel() === undefined, propsIn(s4, "ChestStage") !== undefined], [[12, 5, true, true], true, 1, true, true]);
    s4.unmount();
    same("...once a day, and never for one day, on a day with something done, or before the first", [welcomeDays(gone.days, { later: [], skip: ["welcome"] }), welcomeDays(daysOf("mo.....", { missedBefore: ["2026-12-28"] }), NOTHING_PUT), welcomeDays({ ...gone.days, todayDone: true }, NOTHING_PUT), welcomeDays({ ...gone.days, total: 0 }, NOTHING_PUT), welcomeDays(gone.days, NOTHING_PUT)?.length], [null, null, null, null, 2]);
    (g.document as { cookie: string }).cookie = "";
    const back4 = html(dataOf({ more: gone }));
    check("its words take nothing away", ["Welcome back", "Day 12 is still yours, and so is level 5.", "Start with something small.", "I was ill or away"].every((w) => back4.includes(w)) && !/lost|missed|failed|broken/i.test(back4.slice(0, back4.indexOf("nw-foot"))));

    // The rules under it.
    const asRow = (id: string) => ({ template: { id }, lane: "today" }) as unknown as BoardRow;
    same("the last of the three is promised only when this tap surely closes it", [closesThree(THREE, asRow("x"), 1), closesThree(THREE, asRow("x"), 0), closesThree(THREE.map((q) => ({ ...q, done: false })), asRow("x"), 1), closesThree([], asRow("x"), 5)], [true, false, false, false]);
    same("under Done: the test, else the chest, else the level, else nothing", [doneLineOf({ test: true, chest: true, level: 5, levelAfter: 6 }), doneLineOf({ test: false, chest: true, level: 5, levelAfter: 6 }), doneLineOf({ test: false, chest: false, level: 5, levelAfter: 6 }), doneLineOf({ test: false, chest: false, level: 5, levelAfter: 5 })], ["Then your test", "Opens the chest", "Level 6", null]);
    same("seals become three lines at most, the level first, each once", sealLines([["perk", "Steady hand"], ["character-level", "Level 5"], ["habit-rung", "Read is Established"], ["perk", "Steady hand"], ["plan-week", "Every plan quest done"]].map(([kind, title]) => ({ kind, facts: { title } })) as never), ["Level 5", "Every plan quest done", "Steady hand"]);
    same("XP in whole figures; a chest is ready only when it is", [paidXp(17.6), paidXp(0.4), paidXp(0), toGoWords(levelOf(176)), chestReady(chestOf()), chestReady(null), shareOf({ done: 1, of: 4, part: 0.5 }), shareOf({ done: 0, of: 0, part: 0 })], ["+18 XP", "+0.4 XP", "", "4 XP to level 6", true, false, 0.375, 0]);
    same("what was kept for later today is in the cookie", parsePut(putText(today, { later: [], skip: ["chest", "chest-y", "welcome", "emblem:5", "perk:12", "pick:2026-12-30", "pick:nonsense"] }), today).skip, ["chest", "chest-y", "welcome", "emblem:5", "perk:12", "pick:2026-12-30"]);
    await collectChecks();

    // A batch of cards has an end of its own.
    replies.reviewCard = (v: { ideaId: string; self: string }) => ({ ok: true, value: { ...outcomeOf(v.ideaId, 3, 4).result, correct: v.self === "got", celebrations: [], combo: { next: 1 }, trueFact: { text: "" }, quest: { done: 1, target: 15 }, streakSecured: false, expected: "x", explanation: null, judged: null } });
    const s5 = open(dataOf({ templates: two, cards: ["q1", "q2", "q3"] }));
    await tick(450);
    const card5 = () => propsIn(s5, "Card") as unknown as { cards: { show: () => void }; onRate: (x: string) => void; onShow: () => void } | undefined;
    const lines5: string[] = [];
    for (let i = 0; i < 9 && card5(); i++) {
      card5()!.onShow();
      card5()!.cards.show();
      await tick(450);
      card5()!.onRate(i < 2 ? "not-yet" : "got");
      await tick(5);
      lines5.push(line(s5));
    }
    const done5 = propsIn(s5, "CardsDone") as unknown as { right: number; of: number; onNext: () => void } | undefined;
    same("the first miss of a batch is said to come back, the next one is not, and the batch ends on its own screen", [lines5.slice(0, 2), done5?.of, done5?.right], [["Back soon. That is how it sticks.", ""], 3, 1]);
    await tick(400);
    done5?.onNext();
    await tick(5);
    check("...and Next goes on to the tasks", propsIn(s5, "CardsDone") === undefined && propsIn(s5, "Task") !== undefined);
    releaseGrades();
    await tick(30);
    check("cards move the bar once they are saved, by what the server said each adds", bar(s5) === 179, bar(s5));
    s5.unmount();
  }

  await boxChecks();
  await hardAndLateChecks();
  await lighterChecks();

  // A goal from the start screen, from the box, and offered at the day's end; the day's three; a hard check-up.
  async function goalChecks() {
    const { GoalStart } = await import("../src/components/now/GoalStart");
    const { saveBox: saveIt, newKeys: keysOf } = await import("../src/components/now/now-saves");
    const made: Record<string, string>[] = [];
    const put: string[] = [];
    let isMain = true;
    let saves: () => Promise<Answer> = async () => ({ ok: true, value: { id: GOAL, main: isMain } });
    replies.createOwnGoal = (d: Record<string, string>) => (made.push(d), saves());
    replies.archiveGoal = (id: string, on: boolean) => (put.push(`${id} ${on}`), { ok: true, value: {} });
    const clean = () => {
      (g.document as { cookie: string }).cookie = "";
      store.clear();
      made.length = 0;
      put.length = 0;
    };
    type Off = { name: string; lead: string; href?: string; armed?: (fn: () => void) => void; onAway?: () => void; onGo?: () => void };
    type Ask = { turn: number; onStart: (d: Record<string, string>) => Promise<string | null>; onHard: () => void; people: unknown };
    const askOf = (s: ReturnType<typeof open>) => (propsIn(s, "NowEnd") as unknown as { ask: Ask }).ask;

    // The field itself.
    const form = (onStart: Ask["onStart"], onHard = () => undefined) => {
      const f = mountHooks(GoalStart as unknown as (p: object) => unknown, { onStart, onHard, people: createElement("aside") }, contextOf as never);
      const input = () => elementWhere(f.tree(), (e) => e.type === "input")!.props as { value: string; maxLength: number; readOnly: boolean; onChange: (e: unknown) => void };
      return {
        f,
        input,
        type: async (t: string) => { input().onChange({ target: { value: t } }); await tick(5); },
        go: () => (elementWhere(f.tree(), (e) => e.type === "form")!.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined }),
        error: () => elementWhere(f.tree(), (e) => e.props.role === "alert")?.props.children ?? null,
        pace: () => elementOf(f.tree(), "Fold")?.props as { name: string; act: string; open: boolean; onOpen: (on: boolean) => void } | undefined,
        button: () => elementWhere(f.tree(), (e) => e.type === "button" && e.props.type === "submit")?.props as { "aria-disabled"?: boolean; disabled?: boolean } | undefined,
        people: () => elementWhere(f.tree(), (e) => e.type === "aside") !== null,
      };
    };
    clean();
    const sentIn: Record<string, string>[] = [];
    let answers: (a: string | null) => void = () => undefined;
    const a = form((d) => (sentIn.push(d), new Promise((r) => (answers = r))));
    await tick(5);
    a.go();
    await tick(5);
    const empty = [a.error(), sentIn.length, a.button()?.disabled ?? false];
    await a.type("Run 5 km");
    const run = [a.pace()?.name, a.pace()?.act, a.error()];
    await a.type("Learn guitar");
    const guitar = a.pace()?.name;
    a.go();
    a.go();
    await tick(5);
    const busy = [sentIn.length, a.button()?.["aria-disabled"], a.input().readOnly];
    answers("Couldn't save that. Try again.");
    await tick(5);
    same("an empty field is told so and nothing is sent; its button is never dead", empty, ["Write your goal first.", 0, false]);
    same("the line under it follows what is typed: a goal of the body has a day between", [run, guitar], [["20 min, every other day", "Change", null], "20 min, every day"]);
    same("two quick taps are one save, with its rhythm said; one that failed keeps the words, on the device too", [busy, a.error(), a.input().value, a.button()?.["aria-disabled"], sentIn[0], store.get("xtnl:goal:own")], [[1, true, true], "Couldn't save that. Try again.", "Learn guitar", undefined, { goal: "Learn guitar", steps: "", practice: "", minutes: "20", often: "DAILY" }, JSON.stringify({ goal: "Learn guitar" })]);
    a.go();
    await tick(5);
    answers(null);
    await tick(5);
    check("...and one that was saved leaves no draft behind", sentIn.length === 2 && !store.has("xtnl:goal:own"));
    a.f.unmount();
    clean();
    store.set("xtnl:goal:own", JSON.stringify({ goal: "Run 5 km", steps: "Run 1 km\nRun 3 km" }));
    const kept2 = form((d) => (sentIn.push(d), Promise.resolve(null)));
    await tick(5);
    kept2.go();
    await tick(5);
    same("steps written on the goals page are saved from here too", [sentIn.at(-1)?.goal, sentIn.at(-1)?.steps], ["Run 5 km", "Run 1 km\nRun 3 km"]);
    kept2.f.unmount();
    // ...and what is done each time, which this screen has no field for: in sight, and left out or put back with one tap.
    clean();
    store.set("xtnl:goal:own", JSON.stringify({ goal: "Run 5 km", practice: "Run slowly, walk when I need to" }));
    const kept3 = form((d) => (sentIn.push(d), Promise.resolve(null)));
    await tick(5);
    await kept3.type("Learn guitar");
    const along = () => elementWhere(kept3.f.tree(), (e) => e.props.className === "nw-text")?.props as { "aria-label": string; onClick: () => void } | undefined;
    const seen = () => [String((elementWhere(kept3.f.tree(), (e) => e.props.className === "nw-note nw-with")?.props.children as ReactElement<{ children: string }>[] | undefined)?.[0].props.children), along()?.["aria-label"], kept3.pace()?.name];
    const with3 = seen();
    along()!.onClick();
    await tick(5);
    const without3 = seen();
    along()!.onClick();
    await tick(5);
    const again3 = seen();
    along()!.onClick();
    await tick(5);
    kept3.go();
    await tick(5);
    same("what you do each time, written on the goals page, is said and can be left out of another goal, or put back", [with3, without3, again3, sentIn.at(-1)], [["Each time: Run slowly, walk when I need to", "Leave out what you do each time", "20 min, every other day"], ["Left out", "Put back what you do each time", "20 min, every day"], ["Each time: Run slowly, walk when I need to", "Leave out what you do each time", "20 min, every other day"], { goal: "Learn guitar", steps: "", practice: "", minutes: "20", often: "DAILY" }]);
    kept3.f.unmount();
    // Left out is not lost: it is in the draft, so leaving the screen and coming back still offers it.
    clean();
    store.set("xtnl:goal:own", JSON.stringify({ goal: "Run 5 km", practice: "Run slowly, walk when I need to" }));
    const kept4 = form(() => Promise.resolve(null));
    await tick(5);
    (elementWhere(kept4.f.tree(), (e) => e.props.className === "nw-text")!.props as { onClick: () => void }).onClick();
    await tick(5);
    kept4.f.unmount();
    const kept5 = form(() => Promise.resolve(null));
    await tick(5);
    const back5 = elementWhere(kept5.f.tree(), (e) => e.props.className === "nw-text")?.props as { "aria-label": string } | undefined;
    same("what was left out is still there to put back after a reload", [back5?.["aria-label"], store.get("xtnl:goal:own")?.includes("Run slowly")], ["Put back what you do each time", true]);
    kept5.f.unmount();
    clean();
    store.set("xtnl:goal:own", JSON.stringify({ goal: "Learn guitar", practice: "i want to die" }));
    const hid = form(() => Promise.resolve(null));
    await tick(5);
    same("a line of it that asks for people can be reached where it was written", [hid.people(), elementWhere(hid.f.tree(), (e) => e.props.href === "/library/goals")?.props.children], [true, "See what you wrote before"]);
    hid.f.unmount();
    clean();
    const n0 = sentIn.length;
    const sad = form((d) => (sentIn.push(d), Promise.resolve(null)));
    await tick(5);
    await sad.type("i want to die");
    const people = [sad.people(), sad.button() === undefined, sad.pace() === undefined];
    sad.go();
    await tick(5);
    same("a line that asks for people has them in the button's place, and nothing is saved", [people, sentIn.length - n0, sad.input().value], [[true, true, true], 0, "i want to die"]);
    sad.f.unmount();

    // On the screen: the goal's practice comes up, and Undo gives everything back.
    clean();
    const s = open(fresh());
    await tick(400);
    const goalOf = { goal: "Ten strict pull-ups", steps: "", practice: "", minutes: "20", often: "EVERY:2" };
    const back1 = await askOf(s).onStart(goalOf);
    await tick(5);
    const saidThen = [back1, line(s), elementWhere(s.tree(), (e) => e.props.href === `/library/goals/${GOAL}`)?.props.children];
    s.render(propsOf(fresh({ mainGoal: { main, ready: 0, any: true }, board: { ...board, templates: [{ ...plain, id: "other", title: "Call the bank", captureKey: null, recurrence: null, kind: "TODO", dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null }, goalRow("p")], instances: [], subtasks: {} } })));
    await tick(5);
    const up = (propsIn(s, "Task") as { item?: { row: { template: { id: string } } } } | undefined)?.item?.row.template.id;
    same("a goal begun says so with a way to change it, and its practice comes up first", [saidThen, up], [[null, "In your day: 20 min, starting now.", "Change it"], "goal-p"]);
    (elementWhere(s.tree(), (e) => String(e.props["aria-label"] ?? "") === "Undo the new goal")?.props.onClick as () => void)();
    await tick(10);
    s.render(propsOf(fresh()));
    await tick(5);
    same("Undo archives it, says so, and its words are in the field again", [put, line(s), JSON.parse(store.get("xtnl:goal:own") ?? "null"), askOf(s).turn], [[`${GOAL} true`], "Taken back", { goal: "Ten strict pull-ups", often: "EVERY:2" }, 1]);
    isMain = false;
    await askOf(s).onStart({ ...goalOf, goal: "Read 12 books" });
    await tick(5);
    const second = [line(s), elementWhere(s.tree(), (e) => e.props.href === `/library/goals/${GOAL}`)?.props.children];
    saves = async () => ({ ok: false, error: "Not saved. Try again." });
    const refused = await askOf(s).onStart(goalOf);
    same("beside another main goal it is only saved; one refused says why", [second, refused], [["Goal saved.", "Open it"], "Not saved. Try again."]);
    s.unmount();

    // The same from the box.
    clean();
    isMain = true;
    saves = async () => ({ ok: true, value: { id: GOAL, main: isMain } });
    const fromBox = await saveIt(readBox("goal: run 5 km", "goal", ctx), { unit: "kg", keys: keysOf(() => undefined), anyway: false, tick: () => null, instanceOf: () => null, refresh: () => undefined } as never);
    const undoneBy = fromBox.ok ? [await fromBox.undo?.run(), fromBox.undo?.undone] : null;
    same("a goal in the box is begun the same way: its practice, the same words, the same Undo", [made, fromBox.ok && [fromBox.said, fromBox.link, fromBox.begun], undoneBy, put], [[{ goal: "Run 5 km", steps: "", practice: "", minutes: "20", often: "EVERY:2" }], ["In your day: 20 min, starting now.", { label: "Change it", href: `/library/goals/${GOAL}` }, GOAL], [null, "Taken back"], [`${GOAL} true`]]);

    // The end of a day with no goal: asked, until it is put away.
    clean();
    const doneOne = { mainGoal: none0, cards: { ...cards0, total: 3, today: 1 } };
    const e = open(fresh({ ...doneOne, weekReview: { monday: "2026-12-28" } }));
    await tick(400);
    const names = () => ((propsIn(e, "NowEnd") as unknown as { children: { props: { children: { props: Off } } }[] }).children ?? []).map((c) => c.props.children.props);
    const goal1 = names().map((o) => [o.lead, o.name, o.href, typeof o.onAway]);
    names()[0].onAway!();
    await tick(5);
    // What took its place is under the same finger: the second tap of two is not for it.
    const second2 = () => {
      let up = false;
      names()[0].armed!(() => {
        up = true;
      });
      return up;
    };
    const tooSoon = second2();
    await tick(400);
    same("the second of two quick taps on \"Not now\" doesn't open the offer that takes its place", [tooSoon, second2()], [false, true]);
    const goal2 = [names().map((o) => o.name), line(e), awayUntil(parsePut(/xtnl_put=([^;]*)/.exec((g.document as { cookie: string }).cookie)?.[1] ? decodeURIComponent(/xtnl_put=([^;]*)/.exec((g.document as { cookie: string }).cookie)![1]) : null, board.today), "goal")];
    (elementWhere(e.tree(), (x) => String(x.props["aria-label"] ?? "") === "Undo Not now")?.props.onClick as () => void)();
    await tick(10);
    same("a day with something done and no goal asks for one, before the week", goal1, [["What is all this for?", "Set a goal", "/library/goals", "function"]]);
    same("...\"Not now\" puts it away for a week, the week to look back at is next, and Undo brings it back", [goal2, names().map((o) => o.name)], [[["Look back at your week"], "Put away for a week", addDays(board.today, 7)], ["Set a goal"]]);
    e.unmount();
    // The week, once it was opened: it makes way at the end, and See all keeps it.
    clean();
    const o = open(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true }, cards: { ...cards0, total: 3 }, workDone: [{ id: "w1", title: "Ring Lan" }], weekReview: { monday: wk } }));
    await tick(400);
    const offered = () => ((propsIn(o, "NowEnd") as unknown as { children: { props: { children: { props: Off } } }[] }).children ?? []).map((c) => c.props.children.props);
    const row7 = () => (propsIn(o, "NowAll") as unknown as { sections: { rows: { id: string; href?: string; onGo?: () => void }[] }[] }).sections.flatMap((x) => x.rows).find((r) => r.id === "week");
    const first7 = [offered().map((x) => x.name), offered()[0].href, row7()?.href];
    offered()[0].onGo!();
    await tick(5);
    const then7 = [offered().map((x) => x.name), row7()?.href, decodeURIComponent((g.document as { cookie: string }).cookie).includes(`review@${addDays(wk, 10)}`)];
    same("the week is offered by its own address; opened once, the next offer has its place, until the week is over", [first7, then7], [[["Look back at your week"], `/today/week?w=${wk}`, `/today/week?w=${wk}`], [["What did you learn today?"], `/today/week?w=${wk}`, true]]);
    o.unmount();
    clean();
    const o2 = open(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true }, cards: { ...cards0, total: 3 }, workDone: [{ id: "w1", title: "Ring Lan" }], weekReview: { monday: wk } }));
    await tick(400);
    const offered2 = () => ((propsIn(o2, "NowEnd") as unknown as { children: { props: { children: { props: Off } } }[] }).children ?? []).map((c) => c.props.children.props);
    offered2()[0].onAway!();
    await tick(5);
    const gone7 = [offered2()[0].name, line(o2)];
    (elementWhere(o2.tree(), (x) => String(x.props["aria-label"] ?? "") === "Undo Not now")?.props.onClick as () => void)();
    await tick(10);
    same("...\"Not now\" does the same without opening it, and Undo brings it back", [gone7, offered2()[0].name], [["What did you learn today?", "Put away until next week"], "Look back at your week"]);
    o2.unmount();
    // A link has the same guard as a button.
    const { Offer } = await import("../src/components/now/pieces");
    let went = 0;
    const tapOn = (settled: boolean) => {
      const ask = Offer({ lead: "a", name: "b", href: "/x", armed: (fn: () => void) => settled && fn(), onGo: () => went++ } as never) as ReactElement<object>;
      let stopped = false;
      ((ask.type as (p: object) => ReactElement<{ onClick: (e: unknown) => void }>)(ask.props).props.onClick)({ preventDefault: () => (stopped = true) });
      return [stopped, went];
    };
    same("an offer that is a link holds back a tap that came too soon, and is opened by the next", [tapOn(false), tapOn(true)], [[true, 0], [false, 1]]);
    clean();
    const w = html(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true }, weekReview: { monday: "2026-12-28" }, asks: [{ id: "week-review", title: "The bell's own", detail: "", href: "/today/week?view=run" }] }));
    const w0 = html(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true }, weekReview: null, asks: [{ id: "week-review", title: "The bell's own", detail: "", href: "/today/week?view=run" }] }));
    check("a week worth it is offered and listed once, by the same name; one that isn't is in neither place", (w.match(/Look back at your week/g) ?? []).length === 2 && (w.match(/href="\/today\/week\?w=2026-12-28"/g) ?? []).length === 2 && w.includes("Two minutes") && !/Look back at|The bell/.test(w0) && !w.includes("The bell"), (w.match(/Look back at your week/g) ?? []).length);
    const p = html(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true } }));
    check("with a goal and no place, a first place is the last thing offered", p.includes("<b>Save a place you like</b>") && !html(fresh({ ...doneOne, mainGoal: { main, ready: 0, any: true }, visited: true })).includes("Save a place you like"));

    // The day's three, each with a way to it.
    const quest = (kind: string, title: string, more: object = {}) => ({ slot: "PLAN", kind, title, ...more });
    const three = (quests: object[], done = 0) => quests.map((q, i) => ({ slot: ["PLAN", "BODY", "TASK"][i], quest: { ...q, slot: ["PLAN", "BODY", "TASK"][i] }, done: i < done })) as unknown as NowData["three"];
    const rowsOf = (more: Partial<Record<keyof NowData, unknown>>, templates: unknown[] = [], cards: string[] = []) => {
      const s6 = open(dataOf({ templates, cards, more }));
      const rows = ((propsIn(s6, "NowAll") as unknown as { sections: { title: string; rows: { name: string; check?: boolean; go?: () => void; href?: string }[] }[] }).sections.find((x) => x.title === "Two of these open the chest")?.rows ?? []).map((r) => [r.name, r.href ?? (r.go ? "goes" : null)]);
      s6.unmount();
      return rows;
    };
    const one = { ...plain, id: "one", title: "Task one", captureKey: null, recurrence: null, kind: "TODO", mvv: null, dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null };
    same("each kind of the day's three can be started from here", [
      rowsOf({ three: three([quest("IDEA", "Capture one idea"), quest("MOVE", "Move for 10 minutes", { minutes: 10 }), quest("ANY", "Any two tasks", { count: 2 })]) }),
      rowsOf({ three: three([quest("REVIEWS", "Review 5 cards", { count: 5 }), quest("TEMPLATE", "Task one", { templateId: "one" }), quest("ANY", "Any two tasks", { count: 2 })]) }, [one], ["r1"]),
      rowsOf({ three: three([quest("REVIEWS", "Review 5 cards", { count: 5 }), quest("TEMPLATE", "Gone", { templateId: "gone" })]) }),
    ], [[["Write down one thing", "goes"], ["Move for 10 minutes", "/train/exercise"], ["Any two tasks", "goes"]], [["Review 5 cards", "goes"], ["Task one", "goes"], ["Any two tasks", "goes"]], [["Review 5 cards", "/review"], ["Gone", null]]]);
    const twoOf = { three: three([quest("REVIEWS", "Review 5 cards", { count: 5 }), quest("ANY", "Any two tasks", { count: 2 }), quest("MOVE", "Move for 10 minutes", { minutes: 10 })], 1), fullTasks: 0, chest: chestOf({ state: "locked", done: 1 }) };
    const third = html(dataOf({ more: twoOf }));
    check("one of the three done: the shorter of the two left is the one thing offered, and what it brings", /href="\/train\/exercise"[^>]*><span>This opens the chest<\/span><b>Move for 10 minutes<\/b>/.test(third) && !third.includes("What did you learn today?</b>"));
    const two0 = { three: three([quest("REVIEWS", "Review 5 cards", { count: 5 }), quest("MOVE", "Move for 10 minutes", { minutes: 10 }), quest("ANY", "Finish any 2 tasks", { count: 2 })].filter((q) => (q as { kind: string }).kind !== "MOVE"), 1), chest: chestOf({ state: "locked", done: 1 }) };
    const lead2 = (fullTasks: number) => /<span>([^<]*)<\/span><b>(?:Finish any 2 tasks|Do one more task)/.exec(html(dataOf({ more: { ...two0, fullTasks } })))?.[1];
    same("two tasks to go are not called one", [lead2(0), lead2(1)], ["2 more tasks open the chest", "This opens the chest"]);
    const hardEnd = html(dataOf({ more: { ...twoOf, heavy: true, since: "Yesterday: low. Today: calm.", weekReview: { monday: "2026-12-28" } } }));
    check("...never on a hard day, which has no offer at all, and nothing said of yesterday", !/class="nw-offer"|nw-since/.test(hardEnd));

    // Today after yesterday, once today's check-up is in.
    const since = "Yesterday: low and tired. Today: calm.";
    same("today beside yesterday stands on the end and on the start, only after today's check-up", [html(dataOf({ more: { since, mood: { ask: false, done: true, goal: null } } })).includes(`<p class="nw-since">${since}</p>`), html(fresh({ since })).includes(since), html(dataOf({ more: { since } })).includes(since)], [true, true, false]);

    // A check-up that says the day is hard.
    clean();
    const h = open(dataOf({ more: { mood: { ask: true, done: false, goal: null }, ...WEEK, collect: { odds: FIND_ODDS, lastFind: null, choice: CHOICES.two, boost: null, fresh: [], objects: 14, topics: 5 } } }));
    await tick(400);
    replies.checkUp = () => ({ ok: true, value: { id: "c1", answer: { kind: "quotes", quotes: [{ key: "q1", text: "Begin anywhere.", author: "Someone", why: "", kept: false }] } } });
    replies.deleteCheck = () => ({ ok: true });
    const up2 = async (life: number) => {
      const mood = () => elementOf(h.tree(), "Mood")?.props as unknown as { onCell: (c: { valence: number; energy: number }) => void; onSave: (t: unknown, ms: number | null) => void };
      mood().onCell({ valence: 1, energy: 1 });
      await tick(5);
      mood().onSave({ stress: 1, life, goal: null }, null);
      await tick(20);
      (propsIn(h, "Reply") as unknown as { onNext: (q: unknown) => void } | undefined)?.onNext(null);
      await tick(400);
      (propsIn(h, "Reply") as unknown as { onNext: (q: unknown) => void } | undefined)?.onNext(null);
      await tick(5);
      const cookie = decodeURIComponent((g.document as { cookie: string }).cookie);
      return [cookie.includes("|hard"), ((propsIn(h, "NowEnd") as unknown as { children: unknown[] } | undefined)?.children ?? []).length];
    };
    const hard1 = await up2(0);
    (elementWhere(h.tree(), (x) => String(x.props["aria-label"] ?? "") === "Undo the check-up")?.props.onClick as () => void)();
    await tick(10);
    const cookie1 = decodeURIComponent((g.document as { cookie: string }).cookie);
    const fine = await up2(3);
    same("life \"Really hard\" is a hard day: nothing is offered; its Undo takes that back, and an ordinary one offers again", [hard1, cookie1.includes("hard"), fine], [[true, 0], false, [false, 2]]);
    h.unmount();
    delete replies.createOwnGoal;
    delete replies.archiveGoal;
    delete replies.checkUp;
  }

  // The box and the screen together: the user's own words come through every way it opens and closes, once.
  async function boxChecks() {
    type Held2 = Box & { onClose: (lookUp?: boolean) => void };
    const WORDS = "Ask Lan about the visa";
    const kept = () => ["xtnl:now:draft", "xtnl:now:draft:aside"].map((k) => (JSON.parse(store.get(k) ?? "null") as { text: string } | null)?.text ?? null);
    const start = (more: Partial<Record<keyof NowData, unknown>> = {}) => {
      (g.document as { cookie: string }).cookie = "";
      store.clear();
      return page(more);
    };
    // The page and its box, each drawn again as the other changes.
    const page = (more: Partial<Record<keyof NowData, unknown>> = {}) => {
      const s = open(fresh(more));
      const its = () => propsIn(s, "NowBox") as unknown as Held2;
      const b = mountHooks(NowBox as unknown as (p: Held2) => unknown, its(), contextOf as never);
      const sync = async (ms = 5) => {
        await tick(ms);
        b.render(its());
      };
      const field = () => elementWhere(b.tree(), (e) => e.type === "textarea")?.props as { onChange: (e: unknown) => void } | undefined;
      return {
        s,
        sync,
        text: () => its().draft.text,
        isOpen: () => its().open,
        plus: async () => {
          (elementWhere(s.tree(), (e) => e.props.className === "nw-plus")?.props.onClick as () => void)();
          await sync();
        },
        button: async (what: "read" | "learn" | "find") => {
          if (what === "find") (propsIn(s, "NowAll") as unknown as { onFind: () => void }).onFind();
          else if (what === "learn") (propsIn(s, "NowEnd") as unknown as End).onLearn();
          else (propsIn(s, "NowEnd") as unknown as End).onLine(STARTERS[1].line);
          await sync();
        },
        type: async (t: string) => {
          field()!.onChange({ target: { value: t } });
          await sync();
        },
        save: async () => {
          (elementWhere(b.tree(), (e) => e.props["aria-label"] === "Save")?.props.onClick as () => void)();
          await sync();
        },
        pick: async (name: string) => {
          (elementWhere(b.tree(), (e) => e.type === "button" && e.props.children === name)?.props.onClick as () => void)();
          await sync();
        },
        close: async () => {
          (elementOf(b.tree(), "Sheet")!.props.onClose as () => void)();
          await sync();
        },
        found: () => elementOf(b.tree(), "Results")!.props as unknown as { onFront: (id: string) => void },
        leave: () => {
          b.unmount();
          s.unmount();
        },
      };
    };
    const withNote = async (more: Partial<Record<keyof NowData, unknown>> = {}) => {
      const p = start(more);
      await p.sync();
      await p.plus();
      await p.type(WORDS);
      await p.close();
      return p;
    };
    let answer: (a: Answer) => void = () => undefined;
    replies.createFromCapture = () => new Promise<Answer>((r) => (answer = r));
    const added = { ok: true, value: { id: "t1", title: "Read", duplicate: false, projectedXp: 0, celebrations: [] } };

    const a = await withNote();
    await a.button("read");
    const aside = kept();
    await a.save();
    await a.close();
    const closedAt = [a.isOpen(), a.text()];
    answer(added);
    await a.sync(20);
    same("closed while a button's line is on its way: the note is back at once, and stays when the save lands", [aside, closedAt, a.text(), kept(), line(a.s)], [[null, WORDS], [false, WORDS], WORDS, [WORDS, null], "Added Read"]);
    a.leave();

    const b = await withNote();
    await b.button("learn");
    await b.type("Water the plants every day");
    await b.pick("Task");
    await b.save();
    await b.close();
    const both = b.text();
    answer({ ok: false, error: "Not saved. Try again." });
    await b.sync(20);
    const refused = b.text();
    b.leave();
    const b2 = await withNote();
    await b2.button("learn");
    await b2.type("Water the plants every day");
    await b2.pick("Task");
    await b2.save();
    await b2.close();
    answer({ ok: true, value: { ...added.value, title: "Water the plants" } });
    await b2.sync(20);
    same("...a line of the user's own is there with it until it is saved, and then the note alone", [both, refused, b2.text(), kept()], [`Water the plants every day\n${WORDS}`, `Water the plants every day\n${WORDS}`, WORDS, [WORDS, null]]);
    b2.leave();

    const c = await withNote();
    await c.button("find");
    await c.type("find mum");
    const typing = kept();
    // A result is a link: the page is left with the box open.
    c.leave();
    const c2 = page();
    await c2.sync();
    same("a search left by its result: the note is on the device all the while, and in the box when the page is back", [typing, c2.text(), kept()], [["find mum", WORDS], WORDS, [WORDS, null]]);
    await c2.button("learn");
    await c2.type("What is a bond? A loan to a company");
    c2.leave();
    const c3 = page();
    await c3.sync();
    same("...read again with a card half typed, both are there", c3.text(), `What is a bond? A loan to a company\n${WORDS}`);
    await c3.button("find");
    await c3.type("find mum");
    await c3.close();
    same("...and a search that is closed is not written over them", [c3.text(), kept()], [`What is a bond? A loan to a company\n${WORDS}`, [`What is a bond? A loan to a company\n${WORDS}`, null]]);
    c3.leave();

    const d = await withNote({ board: { ...board, templates: [{ ...plain, id: "bank", title: "Call the bank", captureKey: null, recurrence: null, kind: "TODO", dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null }], instances: [], subtasks: {} } });
    await d.button("find");
    await d.type("find bank");
    d.found().onFront("bank");
    await d.sync();
    same("\"Do it now\" closes the box with the note in it, on the device too", [d.isOpen(), d.text(), kept()], [false, WORDS, [WORDS, null]]);
    d.leave();

    // Left while its save is on its way: what the next page typed since is not touched.
    const e = await withNote();
    await e.plus();
    await e.pick("Task");
    await e.save();
    e.leave();
    const e2 = page();
    await e2.sync();
    await e2.plus();
    await e2.type(`${WORDS}\nand about the flat`);
    answer(added);
    await tick(20);
    same("a save that lands after its page was left takes only its own words off the device", kept(), ["and about the flat", null]);
    e2.leave();
    store.clear();
    delete replies.createFromCapture;

    // A card written: what it paid and what that brought, said at once; Undo takes the pay back with it.
    const card = readBox("What is a bond? A loan to a company", "card", ctx);
    g.HTMLElement ??= class {};
    const level1 = { id: "level:1", kind: "level-up", tier: 1, facts: { title: "Level 1" } };
    replies.saveIdeaCards = (v: { cards: { id: string }[] }) => ({ status: "done", cards: v.cards.map((x) => ({ id: x.id, status: "saved", ideaId: x.id })), points: 10, xp: 5, celebrations: [level1], focus: null, place: null }) as never;
    const saved = await saveBox(card, withKeys);
    const before = calls.length;
    replies.undoNewCard = () => ({ ok: true });
    const undone = saved.ok ? await saved.undo?.run() : "not saved";
    same("a card says what it paid, and its Undo takes that back, not only the card", [saved.ok && saved.said, undone, calls.slice(before)], ["Saved the card, +5 XP, Level 1", null, ["undoNewCard"]]);
    const dark = await saveBox(readBox("what is wrong with me? i want to die", "card", ctx), withKeys);
    check("...one that asks for people is kept with no amount", dark.ok && dark.said === "Saved the card", dark.ok ? dark.said : dark.error);
    check("...and brings no moment either", /if \(!quiet\) \{\s*xp = res\.xp;[\s\S]{0,120}presentAll\(res\.celebrations\);\s*playSmall\(res\.celebrations\);/.test(read("src/components/now/now-saves.ts")));
  }

  // A lighter day, and what was left over after days away: one tap, one write, one Undo, over a reload too.
  async function lighterChecks() {
    type Screen = ReturnType<typeof open>;
    const doc = g.document as { cookie: string };
    const cookie = () => decodeURIComponent(doc.cookie);
    const marked = (id: string) => new RegExp(`[|,]${id}(?:[|,;]|$)`).test(cookie());
    const clean = () => {
      doc.cookie = "";
      store.clear();
    };
    const sorts: { moves: { id: string; to: string }[]; skips: string[]; drops: string[]; work: string[] }[] = [];
    const undos: unknown[] = [];
    const save = () => {
      replies.sortDay = (i: never) => {
        const sent = i as (typeof sorts)[number];
        sorts.push(sent);
        return { ok: true, value: { moved: sent.moves.map((m) => m.id), skipped: sent.skips, dropped: sent.drops.map((id) => ({ id, decisionId: `d-${id}` })), work: [], failed: [] } };
      };
      replies.undoSortDay = (i: never) => {
        undos.push(i);
        const sent = i as { moves: { id: string }[]; skips: string[]; drops: { id: string }[] };
        return { ok: true, value: { back: [...sent.moves.map((m) => m.id), ...sent.skips, ...sent.drops.map((d) => d.id)], failed: [] } };
      };
    };
    save();
    const one = (id: string, more: object = {}) => ({ ...plain, id, title: `Task ${id}`, captureKey: null, recurrence: null, compulsory: false, kind: "TODO", mvv: null, dueDay: board.today, planDay: null, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null, ...more });
    const list = [one("a", { estMinutes: 30, machineMinutes: 30 }), one("b", { estMinutes: 10, machineMinutes: 10 }), one("c", { estMinutes: 20, machineMinutes: 20 }), { ...goalRow("p"), mvv: "Hang once" }];
    const LOCKED = chestOf({ state: "locked", done: 0 });
    const light = (s: Screen) => propsIn(s, "LighterDay") as unknown as { plan: { keep: { id: string }[]; rest: { id: string }[] }; onKeep: () => void; onLighter: () => void } | undefined;
    const over = (s: Screen) => propsIn(s, "LeftOver") as unknown as { things: { id: string }[]; days: number | null; onPick: (p: object) => void; onLater: () => void; onSave: () => void } | undefined;
    const up = (s: Screen) => (propsIn(s, "Task") as unknown as { item: { id: string }; small: boolean } | undefined) ?? null;
    const undo = async (s: Screen) => {
      (elementWhere(s.tree(), (x) => /^Undo/.test(String(x.props["aria-label"] ?? "")))?.props.onClick as (() => void) | undefined)?.();
      await tick(15);
    };
    const rowsOf = (s: Screen) => (propsIn(s, "NowAll") as unknown as { sections: { rows: { id: string; name: string; go?: () => void; act?: { go: () => void } }[] }[] }).sections.flatMap((x) => x.rows);
    const names = (s: Screen) => rowsOf(s).map((r) => r.id).filter((id) => /^t:/.test(id)).sort();
    const answer = { kind: "quotes", quotes: [{ key: "q1", text: "Begin anywhere.", author: "Someone", why: "", kept: false }] };
    replies.checkUp = () => ({ ok: true, value: { id: "c1", answer } });
    replies.deleteCheck = () => ({ ok: true });
    const checkUpHard = async (s: Screen, goal: number | null = null, life = 0) => {
      const mood = () => elementOf(s.tree(), "Mood")?.props as unknown as { onCell: (c: { valence: number; energy: number }) => void; onSave: (t: unknown, ms: number | null) => void };
      mood().onCell({ valence: 1, energy: 1 });
      await tick(5);
      mood().onSave({ stress: 1, life, goal }, null);
      await tick(20);
    };
    const next = async (s: Screen) => {
      (propsIn(s, "Reply") as unknown as { onNext: (q: unknown) => void }).onNext(answer.quotes[0]);
      await tick(5);
    };
    const asks = { mood: { ask: true, done: false, goal: main.goal }, chest: LOCKED };

    // After a hard check-up.
    clean();
    const s1 = open(dataOf({ templates: list, more: asks }));
    await tick(400);
    await checkUpHard(s1);
    const over1 = [propsIn(s1, "Reply") !== undefined, light(s1) === undefined];
    await tick(400);
    await next(s1);
    same("a hard check-up is answered first, and then a lighter day is asked about: two stay, the rest would go", [over1, light(s1)?.plan.keep.map((i) => i.id), light(s1)?.plan.rest.map((i) => i.id).sort(), marked("light-q")], [[true, true], ["t:goal-p", "t:b"], ["t:a", "t:c"], true]);
    s1.unmount();
    const s2 = open(dataOf({ templates: list, more: { ...asks, mood: { ask: false, done: true, goal: main.goal }, heavy: true, hardToday: true } }));
    await tick(400);
    check("a reload before the answer asks it again", light(s2) !== undefined);
    light(s2)!.onLighter();
    await tick(15);
    same("one tap: one write, each to tomorrow, and what stays is what is asked", [sorts.length, sorts[0]?.moves.map((m) => m.id).sort(), sorts[0]?.moves.every((m) => m.to === addDays(board.today, 1)), sorts[0]?.drops, names(s2), line(s2), marked("light")], [1, ["a", "c"], true, [], ["t:b", "t:goal-p"], "A lighter day. 2 left", true]);
    const smallUp = async (s: Screen) => {
      await tick(400);
      rowsOf(s).find((r) => r.id === "t:goal-p")!.go!();
      await tick(5);
      return [up(s)?.item.id, up(s)?.small];
    };
    same("the practice that stays is asked in its small form", await smallUp(s2), ["t:goal-p", true]);
    await undo(s2);
    same("its one Undo brings all of it back in one write, and doesn't ask again", [undos.length, (undos[0] as { moves: unknown[] }).moves.length, names(s2), line(s2), light(s2) === undefined, marked("light"), marked("light-x")], [1, 2, ["t:a", "t:b", "t:c", "t:goal-p"], "Back to your full list", true, false, true]);
    s2.unmount();

    // A reload in the middle of a lighter day: the moved ones are gone from what the page reads.
    doc.cookie = "";
    const s3 = open(dataOf({ templates: list, more: { chest: LOCKED, hardToday: true } }));
    await tick(400);
    light(s3)!.onLighter();
    await tick(15);
    s3.unmount();
    const s4 = open(dataOf({ templates: [list[1], list[3]], more: { chest: LOCKED, hardToday: true } }));
    await tick(400);
    same("after a reload it is still on: not asked again, and the practice still small", [light(s4) === undefined, await smallUp(s4)], [true, ["t:goal-p", true]]);
    s4.unmount();

    // "Keep my list", with the goal felt far: its small practice comes up, as it does without the question.
    clean();
    const s5 = open(dataOf({ templates: list, more: asks }));
    await tick(400);
    await checkUpHard(s5, 0);
    await tick(400);
    await next(s5);
    await tick(400);
    const asked5 = light(s5) !== undefined;
    light(s5)?.onKeep();
    await tick(5);
    same("\"Keep my list\" keeps it, writes nothing, and the goal that felt far comes up small", [asked5, light(s5) === undefined, sorts.length, names(s5).length, up(s5)?.item.id, up(s5)?.small, marked("light-x")], [true, true, 2, 4, "t:goal-p", true, true]);
    s5.unmount();

    // A check-up taken back, one that wasn't saved, one that isn't hard, and a short list.
    clean();
    const s6 = open(dataOf({ templates: list, more: asks }));
    await tick(400);
    await checkUpHard(s6);
    await tick(400);
    await next(s6);
    const was6 = light(s6) !== undefined;
    await undo(s6);
    const back6 = [was6, light(s6) === undefined, marked("light-q"), elementOf(s6.tree(), "Mood") !== null];
    replies.checkUp = () => ({ ok: false, error: "Not saved" });
    await checkUpHard(s6);
    const lost6 = [light(s6) === undefined, elementOf(s6.tree(), "Mood") !== null];
    replies.checkUp = () => ({ ok: true, value: { id: "c2", answer } });
    await checkUpHard(s6, null, 3);
    await tick(400);
    await next(s6);
    same("the check-up's Undo takes its question back; one not saved and one that isn't hard ask nothing", [back6, lost6, light(s6) === undefined], [[true, true, false, true], [true, true], true]);
    s6.unmount();
    clean();
    const s7 = open(dataOf({ templates: list.slice(0, 2), more: { chest: LOCKED, hardToday: true } }));
    await tick(400);
    const short7 = light(s7) === undefined;
    s7.unmount();
    same("with a short list it isn't asked, and See all has no row for it", [short7, html(dataOf({ templates: list.slice(0, 2), more: { chest: LOCKED, hardToday: true } })).includes("A lighter day")], [true, false]);

    // By hand, and a write that never lands.
    clean();
    const s8 = open(dataOf({ templates: list, more: { chest: LOCKED } }));
    await tick(400);
    const none8 = light(s8) === undefined;
    rowsOf(s8).find((r) => r.id === "light")!.go!();
    await tick(400);
    const hand8 = light(s8) !== undefined;
    replies.sortDay = () => ({ ok: false, error: "No connection. Try again." });
    light(s8)!.onLighter();
    await tick(15);
    same("from See all on any day; a write that is lost puts the list and the question back, and says so", [none8, hand8, names(s8).length, light(s8) !== undefined, line(s8), marked("light"), marked("light-x")], [true, true, 4, true, "No connection. Try again.", false, false]);
    replies.sortDay = (i: never) => ({ ok: true, value: { moved: (i as (typeof sorts)[number]).moves.slice(1).map((m) => m.id), skipped: [], dropped: [], work: [], failed: [{ id: (i as (typeof sorts)[number]).moves[0].id, error: "x" }] } });
    await tick(400);
    light(s8)!.onLighter();
    await tick(15);
    same("one that is refused is back on the list, and is said", [names(s8).length, line(s8)], [3, "1 thing couldn't be moved"]);
    await undo(s8);
    same("...and the Undo sends only what moved", (undos.at(-1) as { moves: unknown[] }).moves.length, 1);
    s8.unmount();
    save();

    // Back after days away.
    clean();
    const old = (id: string, n: number) => one(id, { dueDay: addDays(board.today, -n), startDay: addDays(board.today, -n) });
    const left = [old("x", 1), old("y", 2), old("z", 3), one("w")];
    const gone = { days: daysOf("mmo....", { missedBefore: [addDays(board.today, -2), addDays(board.today, -1)] }), chest: chestOf() };
    const s9 = open(dataOf({ templates: left, more: gone }));
    await tick(400);
    const first9 = [propsIn(s9, "Welcome") !== undefined, over(s9) === undefined];
    (propsIn(s9, "Welcome") as unknown as { onStart: () => void }).onStart();
    await tick(5);
    same("Start, after days away: what was left over is sorted first, before the chest", [first9, over(s9)?.days, over(s9)?.things.map((t) => t.id), propsIn(s9, "ChestStage") === undefined], [[true, true], 2, ["t:x", "t:y", "t:z"], true]);
    s9.unmount();
    const s10 = open(dataOf({ templates: left, more: gone }));
    await tick(400);
    const again10 = [propsIn(s10, "Welcome") === undefined, over(s10)?.days];
    const n10 = sorts.length;
    over(s10)!.onPick({ "t:x": "keep", "t:y": "drop", "t:z": "move" });
    await tick(5);
    over(s10)!.onSave();
    await tick(15);
    same("a reload in the middle brings it back, and Save is one write", [again10, sorts.length - n10, sorts.at(-1)?.drops, sorts.at(-1)?.moves, line(s10), over(s10) === undefined, marked("left"), names(s10)], [[true, 2], 1, ["y"], [{ id: "z", to: addDays(board.today, 1) }], "1 kept, 1 moved, 1 dropped", true, true, ["t:w", "t:x"]]);
    await undo(s10);
    same("its one Undo brings both back", [line(s10), names(s10), (undos.at(-1) as { drops: unknown[] }).drops], ["All back where they were", ["t:w", "t:x", "t:y", "t:z"], [{ id: "y", decisionId: "d-y" }]]);
    s10.unmount();
    const s11 = open(dataOf({ templates: left, more: gone }));
    await tick(400);
    const once11 = over(s11) === undefined;
    rowsOf(s11).find((r) => r.id === "left")!.go!();
    await tick(400);
    const hand11 = over(s11)?.days;
    over(s11)!.onLater();
    await tick(5);
    same("sorted once it isn't asked again, and See all has it", [once11, hand11, over(s11) === undefined], [true, null, true]);
    s11.unmount();
    clean();
    const s12 = open(dataOf({ templates: left, more: { ...gone, heavy: true } }));
    await tick(400);
    (propsIn(s12, "Welcome") as unknown as { onStart: () => void }).onStart();
    await tick(5);
    same("on a hard day it isn't asked, and See all still has it", [over(s12) === undefined, rowsOf(s12).some((r) => r.id === "left")], [true, true]);
    s12.unmount();

    // Going to one thing from See all leaves the question behind.
    clean();
    const s13 = open(dataOf({ templates: list, more: { chest: LOCKED, hardToday: true } }));
    await tick(400);
    rowsOf(s13).find((r) => r.id === "t:c")!.go!();
    await tick(5);
    same("one thing picked from See all is what comes up, and the question is not asked again", [up(s13)?.item.id, light(s13) === undefined, marked("light-x")], ["t:c", true, true]);
    s13.unmount();

    // A dropped one, found again.
    clean();
    const s14 = open(dataOf({ templates: list, more: { dropped: [{ id: "gone1", title: "Old plan", day: board.today }] } }));
    replies.unarchiveTask = () => ({ ok: true, value: {} });
    const n14 = calls.filter((c) => c === "unarchiveTask").length;
    rowsOf(s14).find((r) => r.id === "dropped:gone1")!.act!.go();
    await tick(15);
    same("a dropped task is in See all, and comes back with one tap", [calls.filter((c) => c === "unarchiveTask").length - n14, line(s14)], [1, "Back on your list"]);
    s14.unmount();

    // The screens as drawn.
    const drawn = html(dataOf({ templates: list, more: { chest: LOCKED, hardToday: true } }));
    check("the question as drawn: what stays and why, what becomes of the rest, and its two answers", ["Keep two things for today?", "Hang from the bar", "5 min of it is enough", "Keep my list", "Make it lighter"].every((w) => drawn.includes(w)), drawn.slice(0, 3000));
    const css = read("src/components/now/now.css");
    check("its buttons are 44 px or taller, three across the narrowest phone", /\.nw-left button \{ min-height: 44px;/.test(css) && /\.nw-left div \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(css));
    clean();
    for (const k of ["sortDay", "undoSortDay", "checkUp", "deleteCheck", "unarchiveTask"]) delete replies[k];
  }

  // A hard day makes no noise; an older chest is kept until it is opened; what is promised is what comes.
  async function hardAndLateChecks() {
    const clean = () => {
      (g.document as { cookie: string }).cookie = "";
      store.clear();
    };
    const row1 = (id: string, more: object = {}) => ({ ...plain, id, title: `Task ${id}`, captureKey: null, recurrence: null, kind: "TODO", mvv: null, dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null, ...more });
    const offersOf = (s: ReturnType<typeof open>) => {
      const all: { name?: string; onClick?: () => void }[] = [];
      const walk = (n: unknown): void => {
        if (Array.isArray(n)) return n.forEach(walk);
        const e = n as ReactElement<Record<string, unknown>> | null;
        if (!e || typeof e !== "object" || !("props" in e)) return;
        if ((e.type as { name?: string }).name === "Offer") all.push(e.props as never);
        walk(e.props.children);
      };
      walk(s.tree());
      return all;
    };
    const quiet = (s: ReturnType<typeof open>) => (propsIn(s, "LevelBar") as unknown as { quiet: boolean } | undefined)?.quiet;
    const plainEnd = (s: ReturnType<typeof open>) => (propsIn(s, "NowEnd") as unknown as { reward: { plain: boolean } | null } | undefined)?.reward?.plain;

    // Typed and closed again: a mark for the day, none of the words.
    clean();
    const s1 = open(dataOf({ more: WEEK }));
    await tick(5);
    const before = [plainEnd(s1), offersOf(s1).some((o) => o.name === "Look back at your week")];
    (elementWhere(s1.tree(), (e) => e.props.className === "nw-plus")?.props.onClick as () => void)();
    const box1 = () => propsIn(s1, "NowBox") as unknown as Box;
    box1().onDraft({ ...NO_DRAFT, text: "I want to die" });
    await tick(5);
    const typing = plainEnd(s1);
    box1().onClose();
    await tick(5);
    const cookie = decodeURIComponent((g.document as { cookie: string }).cookie);
    same("a line that asks for people makes the day a quiet one once its box closes", [before, typing, plainEnd(s1), offersOf(s1).some((o) => o.name === "Look back at your week")], [[false, true], false, true, false]);
    check("...by a mark in the cookie that holds none of the words", cookie.includes("|hard;") && !/want|die/.test(cookie), cookie);
    s1.unmount();

    // A line typed on another page, met when Back brings this one up as it was: the chest that was on screen goes.
    clean();
    const b1 = open(dataOf({ more: { chest: chestOf(), ...WEEK } }));
    const up0 = propsIn(b1, "ChestStage") !== undefined;
    b1.unmount();
    (g.document as { cookie: string }).cookie = `xtnl_put=${encodeURIComponent(markedHard(null, board.today))}`;
    const b2 = open(dataOf({ more: { chest: chestOf(), ...WEEK } }));
    await tick(10);
    same("a line that asked for people on another page keeps the chest and every offer away here", [up0, propsIn(b2, "ChestStage") !== undefined, offersOf(b2).length, plainEnd(b2)], [true, false, 0, true]);
    b2.unmount();

    // A hard check-up deleted on the Mind page: its mark goes with it. One from something typed stays.
    const marked = (mark: string) => {
      clean();
      (g.document as { cookie: string }).cookie = `xtnl_put=${encodeURIComponent(putText(board.today, skipped(NOTHING_PUT, mark)))}`;
    };
    const quietAt = async (mark: string, unmark: boolean) => {
      marked(mark);
      const s = open(dataOf({ more: { ...WEEK, unmark } }));
      await tick(10);
      const is = [plainEnd(s), decodeURIComponent((g.document as { cookie: string }).cookie).includes("|hard")];
      s.unmount();
      return is;
    };
    same("a hard check-up that was deleted leaves no quiet day behind, and a line that was typed still does", [await quietAt(HARD_CHECK, false), await quietAt(HARD_CHECK, true), await quietAt(HARD_DAY, true)], [[true, true], [false, false], [true, true]]);
    marked(HARD_CHECK);
    const b3 = open(dataOf({ more: { ...WEEK, unmark: false } }));
    await tick(10);
    const still3 = plainEnd(b3);
    b3.render(propsOf(dataOf({ more: { ...WEEK, unmark: true } })));
    await tick(10);
    same("...the same when the page is read again while it is open", [still3, plainEnd(b3)], [true, false]);
    b3.unmount();

    const THREE2 = THREE.map((q) => (q.slot === "TASK" ? { ...q, quest: { slot: "TASK", kind: "TEMPLATE", templateId: "one", track: "CRAFT", raw: 1, score: 1, title: "Task one" } } : q));
    clean();
    const s2 = open(dataOf({ templates: [row1("one")], more: { heavy: true, three: THREE2.map((q) => (q.slot === "BODY" ? { ...q, done: false } : q)), chest: chestOf({ state: "locked", done: 1 }) } }));
    const promised = (propsIn(s2, "Task") as unknown as { yesLine: string | null }).yesLine;
    s2.render(propsOf(dataOf({ more: { heavy: true, three: THREE2.map((q) => ({ ...q, done: true })), chest: chestOf() } })));
    await tick(5);
    const rowsOf = (s: ReturnType<typeof open>) => (propsIn(s, "NowAll") as unknown as { sections: { rows: { id: string; name: string; go?: () => void }[] }[] }).sections.flatMap((x) => x.rows);
    const byItself = [propsIn(s2, "ChestStage") !== undefined, offersOf(s2).some((o) => /chest/.test(o.name ?? ""))];
    rowsOf(s2).find((r) => r.id === "chest")?.go?.();
    await tick(5);
    same("on a hard day no chest is promised, comes up or is offered; See all still opens it", [promised, byItself, propsIn(s2, "ChestStage") !== undefined], [null, [false, false], true]);
    s2.unmount();
    const s2b = open(dataOf({ templates: [row1("one")], more: { heavy: true } }));
    check("...and the bar gives no light", quiet(s2b) === true);
    s2b.unmount();

    // A chest the app opened: Later is later.
    const old = (day: string) => ({ chest: chestOf({ state: "locked", done: 0, yesterday: { day, receipt: RECEIPTS.common } }) });
    const yDay = dayBefore(board.today, 1);
    clean();
    const s3 = open(dataOf({ more: old(yDay) }));
    await tick(400);
    const stage3 = () => propsIn(s3, "ChestStage") as unknown as { of: string; name: string; open: () => Promise<unknown>; onNext: () => void; onLater: () => void } | undefined;
    const name3 = stage3()?.name;
    stage3()!.onLater();
    await tick(5);
    const waits = [stage3() === undefined, offersOf(s3)[0]?.name, store.has(`xtnl:chest-revealed:${yDay}`)];
    await tick(400);
    offersOf(s3)[0]!.onClick!();
    await tick(400);
    await stage3()!.open();
    stage3()!.onNext();
    await tick(5);
    same("Later on yesterday's chest keeps it at the end, and only opening it marks it seen", [name3, waits, stage3() === undefined, offersOf(s3).some((o) => /chest/.test(o.name ?? "")), store.has(`xtnl:chest-revealed:${yDay}`)], ["Yesterday's chest", [true, "Open yesterday's chest", false], true, false, true]);
    s3.unmount();
    same("an older one is called by its day", [chestDayWords(yDay, board.today), chestDayWords("2026-12-30", "2027-01-01")], ["Yesterday's chest", "Wednesday's chest"]);

    // One that comes with a page read again, after a late tick.
    clean();
    const s4 = open(dataOf({ templates: [row1("one"), row1("two")] }));
    await tick(400);
    s4.render(propsOf(dataOf({ templates: [row1("one"), row1("two")], more: old(yDay) })));
    await tick(5);
    const waited = propsIn(s4, "ChestStage") === undefined;
    (propsIn(s4, "Task") as unknown as { onLater: () => void }).onLater();
    await tick(5);
    check("yesterday's chest that a late tick opened comes up once what is on screen is behind you", waited && (propsIn(s4, "ChestStage") as { of?: string } | undefined)?.of === "yesterday");
    s4.unmount();

    // Back to a page the browser kept: what was answered on it stays answered.
    clean();
    const gone = { days: daysOf("mmo....", { missedBefore: ["2026-12-28", "2026-12-29"] }), chest: chestOf() };
    (g.document as { cookie: string }).cookie = `xtnl_put=${encodeURIComponent(putText(board.today, { later: [], skip: ["welcome", "chest"] }))}`;
    const s5 = open(dataOf({ templates: [row1("one")], more: gone }));
    const flash = propsIn(s5, "Welcome") !== undefined;
    await tick(5);
    check("Back brings neither Welcome back nor a chest left for later up again", flash && propsIn(s5, "Welcome") === undefined && propsIn(s5, "ChestStage") === undefined && propsIn(s5, "Task") !== undefined);
    s5.unmount();

    // "Any two tasks": the server's count of full ones, and no minimum.
    clean();
    const any = (n: number) => { const s = open(dataOf({ templates: [row1("one")], more: { three: THREE.map((q) => (q.slot === "BODY" ? { ...q, done: false } : q)), chest: chestOf({ state: "locked", done: 1 }), fullTasks: n } })); const got = (propsIn(s, "Task") as unknown as { yesLine: string | null }).yesLine; s.unmount(); return got; };
    same("\"Opens the chest\" is said only when this tap is the last one the server needs", [any(0), any(1)], [null, "Opens the chest"]);
    const asRow = { template: { id: "x" }, lane: "today" } as unknown as BoardRow;
    same("...and never of a minimum, unless the thing is that very task", [closesThree(THREE, asRow, 1, true), closesThree([{ done: false, quest: { slot: "TASK", kind: "TEMPLATE", templateId: "x", track: "CRAFT", raw: 1, score: 1, title: "x" } }] as never, asRow, 0, true)], [false, true]);

    // The day's XP is what it added to the level, cards and all.
    const earned = (level: object) => { const s = open(dataOf({ more: { level: { ...levelOf(176), ...level } } })); const got = (propsIn(s, "NowEnd") as unknown as { earned: string }).earned; s.unmount(); return got; };
    same("the finished screen says what the day added to the level, after cards alone too", [earned({ today: 7.5 }), earned({ today: 0 }), earned({})], ["+8 XP", "", ""]);

    // Something taken for good: Undo stops there, and an undo that brings a task back shows it.
    clean();
    replies.pickFind = () => ({ ok: true, value: { find: FINDS.fork, which: 0, duplicate: false } });
    let nth = 0;
    replies.completeTask = () => ({ ok: true, value: { instanceId: `n${++nth}`, receipt: { xp: 5 }, celebrations: [], goal: null } });
    replies.undoCompletion = () => ({ ok: true });
    const s6 = open(dataOf({ templates: [row1("one")], more: { collect: { odds: FIND_ODDS, lastFind: null, choice: CHOICES.two, boost: null, fresh: [], objects: 14, topics: 5 } } }));
    await tick(400);
    (propsIn(s6, "Task") as unknown as { onDone: () => void }).onDone();
    await tick(400);
    const undo6 = () => elementWhere(s6.tree(), (e) => e.type === "button" && String(e.props["aria-label"] ?? "").startsWith("Undo"))?.props as { "aria-label": string; onClick: () => void };
    offersOf(s6).find((o) => o.name === "Pick one of two")!.onClick!();
    await tick(5);
    const pick6 = () => propsIn(s6, "PickFind") as unknown as { onPick: (day: string, which: 0 | 1) => Promise<unknown> } | undefined;
    const label6 = undo6()["aria-label"];
    undo6().onClick();
    await tick(20);
    const shown6 = [pick6() === undefined, propsIn(s6, "Task") !== undefined];
    await tick(400);
    (propsIn(s6, "Task") as unknown as { onDone: () => void }).onDone();
    await tick(400);
    offersOf(s6).find((o) => o.name === "Pick one of two")!.onClick!();
    await tick(5);
    await pick6()!.onPick(CHOICES.two.day, 0);
    await tick(5);
    same("Undo on the way to a pick shows the task again; once one is taken, Undo is off", [label6, shown6, undo6()["aria-label"]], ["Undo Task one", [true, true], "Undo, nothing to take back"]);
    s6.unmount();

    // The bar: a corrected amount moves the moment of a new level, and never drops it.
    const { LevelBar } = await import("../src/components/reward/LevelBar");
    const g1 = globalThis as unknown as { getComputedStyle?: unknown };
    g1.getComputedStyle = () => ({ transform: "none" });
    const rolls: string[] = [];
    const barOf = async (first: number, rest: [number, number][]) => {
      rolls.length = 0;
      const view = levelOf(first);
      const m = mountHooks(LevelBar as unknown as (p: { view: unknown; xp: number }) => unknown, { view, xp: first }, contextOf as never);
      const fake = (name: string) => ({ textContent: "", dataset: {}, parentElement: null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }), animate: (f: { transform?: string }[]) => { if (/scale\(3\.4\)/.test(f[0]?.transform ?? "")) rolls.push(name); return { finished: Promise.resolve() }; } });
      const seen = new Map<unknown, ReturnType<typeof fake>>();
      const give = (n: unknown): void => {
        if (Array.isArray(n)) return n.forEach(give);
        const e = n as ReactElement<Record<string, unknown>> | null;
        if (!e || typeof e !== "object" || !("props" in e)) return;
        const ref = e.props.ref as { current: unknown } | undefined;
        if (ref && typeof ref === "object") seen.set(ref, (ref.current ??= fake(String(e.type))) as never);
        give(e.props.children);
      };
      give(m.tree());
      const left = [...seen.values()][0];
      for (const [xp, ms] of rest) {
        m.render({ view, xp });
        await tick(ms);
      }
      const out = [rolls.length, left.textContent];
      m.unmount();
      return out;
    };
    const top = levelStart(6);
    same("a level gained plays once: as it is, when the answer corrects the amount, when only its last digits differ", [await barOf(176, [[top + 14, 900]]), await barOf(176, [[top + 14, 150], [top + 14.4, 900]]), await barOf(176, [[top + 14, 150], [top + 14 + 3e-14, 900]])], [[1, "6"], [1, "6"], [1, "6"]]);
    same("...not at all when the save was refused, and not again when more comes later", [await barOf(176, [[top + 14, 150], [176, 900]]), await barOf(176, [[top + 14, 900], [top + 20, 900]])], [[0, "5"], [1, "6"]]);
  }

  // How near the chest is, under what is left.
  async function chestLineChecks() {
    const clean = () => {
      (g.document as { cookie: string }).cookie = "";
      store.clear();
    };
    const rowIn = (id: string, done = false, over: object = {}) => ({ ...rowFor({ id, state: done ? "done" : "open" }), day: board.today, minimum: false, paid: done ? { xp: 5 } : null, ...over }) as unknown as BoardRow;
    const q = (kind: string, done: boolean, more: object = {}) => ({ slot: "TASK", done, quest: { slot: "TASK", kind, title: kind, ...more } }) as never;
    const now = (three: never[], was: BoardRow[], is: BoardRow[], tasksDone = 0) => (threeNow(three, was, is, tasksDone) as { done: boolean }[]).map((v) => v.done);
    const mine = (done: boolean) => q("TEMPLATE", done, { templateId: "a" });
    same("the three here: a tick closes its task, its Undo reopens one the server had as done, and one with no row keeps the server's word", [now([mine(false)], [rowIn("a")], [rowIn("a", true)]), now([mine(true)], [rowIn("a", true)], [rowIn("a")]), now([mine(true)], [], []), now([mine(true)], [rowIn("a", true)], []), now([mine(true)], [rowIn("a")], [rowIn("a")]), now([mine(false)], [], [])], [[true], [false], [true], [true], [true], [false]]);
    const any2 = (done: boolean) => q("ANY", done, { count: 2 });
    const mini = rowIn("b", true, { minimum: true });
    same("...any two: on the second full task, never on a minimum, and open again on its Undo", [now([any2(false)], [], [], 1), now([any2(false)], [], [], 2), doneInFull([rowIn("a", true), mini]), now([any2(true)], [rowIn("a", true), rowIn("b", true)], [rowIn("a", true), rowIn("b")], 1), now([any2(true)], [rowIn("a", true)], [rowIn("a", true)], 1)], [[false], [true], 1, [false], [true]]);
    const other = (done: boolean) => q("ANY", done, { count: 1, not: ["p"] });
    same("...on a small day the goal's practice is not also the other task", [now([other(false)], [rowIn("p"), rowIn("a")], [rowIn("p", true), rowIn("a")], 1), now([other(false)], [rowIn("p"), rowIn("a")], [rowIn("p", true), rowIn("a", true)], 2), now([other(true)], [rowIn("p", true), rowIn("a", true)], [rowIn("p", true), rowIn("a")], 1)], [[false], [true], [false]]);
    same("...cards, minutes, a new card and a checkpoint only by the server's answer", ["REVIEWS", "MOVE", "IDEA", "ADD", "CHECKPOINT"].map((k) => [now([q(k, false, { count: 1, minutes: 1 })], [rowIn("a")], [rowIn("a", true)], 9)[0], now([q(k, true)], [rowIn("a", true)], [rowIn("a")], 0)[0]]), Array.from({ length: 5 }, () => [false, true]));

    const lineOf = (done: number, chest: object, more: object = {}) => chestLineOf({ three: [0, 1, 2].map((i) => q(["IDEA", "REVIEWS", "MOVE"][i], i < done)), chest: chestOf({ state: "locked", ...chest }), tasksDone: 0, row: null, cards: false, ...more } as never);
    same("the line counts up to what the chest needs, and reads that from it", [0, 1, 2, 3].map((n) => lineOf(n, {})).concat(lineOf(3, { need: 3 })).map((v) => v && [v.state, v.done, v.need]), [["locked", 0, 2], ["locked", 1, 2], ["locked", 2, 2], ["locked", 2, 2], ["locked", 3, 3]]);
    same("...ready only while it is, opened whatever came after, and with nothing to count no line", [lineOf(1, { state: "ready" })?.state, lineOf(2, { state: "ready" })?.state, lineOf(1, { state: "opened" })?.state, chestLineOf({ three: [], chest: chestOf(), tasksDone: 0, row: null, cards: false }), chestLineOf({ three: THREE, chest: null, tasksDone: 0, row: null, cards: false })], ["locked", "ready", "opened", null, null]);
    const own = [mine(false), q("REVIEWS", false, { count: 5 }), q("MOVE", false, { minutes: 10 })];
    const nextOf = (more: object) => chestLineOf({ three: own, chest: chestOf({ state: "locked" }), tasksDone: 0, row: null, cards: false, ...more } as never)?.next;
    same("...what counts is said: this task, these cards, else the shortest that has a way; nothing once it is enough", [nextOf({ row: rowIn("a") }), nextOf({ row: rowIn("z") }), nextOf({ cards: true }), nextOf({ can: (x: { kind: string }) => x.kind === "MOVE" }), lineOf(2, {})?.next, lineOf(0, {})?.next], ["This one counts", "Next: TEMPLATE", "These cards count", "Next: MOVE", null, "Next: Write down one thing"]);

    same("...the goal's practice by what it is: its name has no room there", [nextOf({ three: [{ quest: { kind: "TEMPLATE", role: "PRACTICE", templateId: "p", title: "Practise: Learn to play the piano" }, done: false }] })], ["Next: Practise"]);

    // On the screen.
    const one = (id: string, more: object = {}) => ({ ...plain, id, title: `Task ${id}`, captureKey: null, recurrence: null, kind: "TODO", mvv: null, dueDay: board.today, dueKind: "PLANNED", startDay: board.today, archivedAt: null, completedAt: null, ...more });
    const three = (a: boolean, b: boolean) => [q("TEMPLATE", a, { templateId: "one", title: "Task one" }), q("TEMPLATE", b, { templateId: "two", title: "Task two" }), q("MOVE", false, { minutes: 10, title: "Move 10 min" })];
    const locked = { three: three(false, false), chest: chestOf({ state: "locked", done: 0 }) };
    const lineAt = (s: ReturnType<typeof open>) => propsIn(s, "ChestLine") as unknown as { line: { state: string; done: number; next: string | null }; still: boolean; onOpen: () => void; kept: string | null } | undefined;
    const figures = (s: ReturnType<typeof open>) => lineAt(s) && [lineAt(s)!.line.done, lineAt(s)!.line.next];
    const doneNow = (s: ReturnType<typeof open>) => (propsIn(s, "Task") as unknown as { onDone: () => void }).onDone();
    clean();
    let answer: (a: Answer) => void = () => undefined;
    replies.completeTask = () => new Promise<Answer>((r) => (answer = r));
    const s1 = open(dataOf({ templates: [one("one"), one("two")], more: locked }));
    await tick(400);
    const at0 = figures(s1);
    doneNow(s1);
    await tick(400);
    const at1 = figures(s1);
    answer({ ok: false, error: "Not saved" });
    await tick(30);
    same("a tick moves it before the answer, and a refused save puts it back", [at0, at1, figures(s1)], [[0, "This one counts"], [1, "This one counts"], [0, "This one counts"]]);
    await tick(400);
    doneNow(s1);
    await tick(400);
    same("two quick ticks: the second one says what it opens", (propsIn(s1, "Task") as unknown as { yesLine: string | null }).yesLine, "Opens the chest");
    s1.unmount();

    // A page that comes while a tick is still on its way.
    clean();
    const loose = { three: [q("ANY", false, { count: 2, title: "Finish any 2 tasks" }), q("MOVE", false, { minutes: 10, title: "Move 10 min" })], chest: chestOf({ state: "locked", done: 0 }), fullTasks: 0 };
    const s2 = open(dataOf({ templates: [one("one"), one("two"), one("x")], more: loose }));
    await tick(400);
    doneNow(s2);
    await tick(400);
    s2.render(propsOf(dataOf({ templates: [one("one"), one("two"), one("x")], more: loose })));
    await tick(5);
    doneNow(s2);
    await tick(5);
    same("a tick still on its way when the page is read again is counted", figures(s2)?.[0], 1);
    s2.unmount();

    // Ready and put off: one tap away from then on, but not past the day's end.
    clean();
    const ready = { three: three(true, true), chest: chestOf() };
    const s3 = open(dataOf({ templates: [one("x")], more: ready }));
    await tick(400);
    const over = lineAt(s3)?.still;
    (propsIn(s3, "ChestStage") as unknown as { onLater: () => void }).onLater();
    await tick(400);
    const off = [propsIn(s3, "ChestStage") === undefined, lineAt(s3)?.line.state, lineAt(s3)?.still];
    const realNow = Date.now;
    Date.now = () => realNow() + 86_400_000 * 2;
    lineAt(s3)!.onOpen();
    await tick(5);
    const late = [propsIn(s3, "ChestStage") === undefined, line(s3)];
    Date.now = realNow;
    lineAt(s3)!.onOpen();
    await tick(5);
    same("a chest put off is one tap away in the line; past the day's end that tap reads the new day instead; and with the chest up the line is words alone", [over, off, late, propsIn(s3, "ChestStage") !== undefined, lineAt(s3)?.still], [true, [true, "ready", false], [true, "A new day has started. Loading it"], true, true]);
    s3.unmount();
    clean();

    // A lighter day has the practice in its small form, and names nothing it put away.
    const lightPut = { ...NOTHING_PUT, day: board.today, skip: ["light", "mood"] };
    const lineOn = (put: object, more: object) => {
      const s4 = mountHooks(NowScreen as unknown as (p: ReturnType<typeof propsOf>) => unknown, { ...propsOf(dataOf({ templates: [{ ...goalRow("p"), mvv: "Hang once" }], more })), put } as never, contextOf as never) as ReturnType<typeof open>;
      const v = lineAt(s4)?.line.next ?? null;
      s4.unmount();
      clean();
      return v;
    };
    const anyTwo = { three: [q("IDEA", true), q("ANY", false, { count: 1, title: "Finish any 1 task" }), q("REVIEWS", false, { count: 5, title: "Review 5 cards" })], chest: chestOf({ state: "locked", done: 1 }) };
    same("on a lighter day the small practice is not said to count where it does not, nor are cards named that were put away", [lineOn({ ...NOTHING_PUT, day: board.today, skip: ["mood"] }, anyTwo), lineOn(lightPut, anyTwo)], ["This one counts", "Next: Finish any 1 task"]);

    // As it is drawn.
    const drawn = (more: Partial<Record<keyof NowData, unknown>>, templates: unknown[] = [one("x")], put: object = { later: [], skip: ["chest"] }) =>
      renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams() as never }, createElement(StreakProvider, null, createElement(NowScreen, { ...propsOf(dataOf({ templates, more })), put } as never))))).replace(/<!-- -->|<svg.*?<\/svg>/g, "");
    const lineIn = (h: string) => /<div class="nw-chest".*?<\/div>/.exec(h)?.[0] ?? null;
    const find = (lastFind: unknown) => ({ collect: { odds: FIND_ODDS, lastFind, choice: null, boost: null, fresh: [], objects: 1, topics: 1 } });
    const opened = { ...ready, chest: chestOf({ state: "opened", receipt: RECEIPTS.common }) };
    check("locked it is words, ready a button, opened the way to what it held, or words when it held nothing to keep", /^<div class="nw-chest" data-state="locked"><span class="nw-chest-n"><i aria-hidden="true"><\/i><i aria-hidden="true"><\/i>Chest: 0 of 2<span class="nw-chest-w"> done<\/span><\/span><span class="nw-chest-next"><span>Next: <\/span>Move 10 min<\/span><\/div>$/.test(lineIn(drawn({ ...locked, three: [q("MOVE", false, { minutes: 10, title: "Move 10 min" })] })) ?? "") && lineIn(drawn(ready))!.includes(">Chest ready. Open it</button>") && /<a class="nw-text" href="\/you\/collection">Chest opened\. See it<\/a>/.test(lineIn(drawn({ ...opened, ...find(FINDS.fork) }))!) && /<span>Chest opened<\/span>/.test(lineIn(drawn({ ...opened, ...find(null) }))!) && /<span>Chest opened<\/span>/.test(lineIn(drawn(opened))!), lineIn(drawn(ready)) ?? "");
    same("no line on a hard day, however it came, nor with no three, no chest, or at an account's start", [drawn({ ...locked, heavy: true }), ...[HARD_DAY, HARD_CHECK].map((m) => drawn(locked, [one("x")], { later: [], skip: [m] })), drawn({ ...locked, three: [] }), drawn({ ...locked, chest: null }), html(fresh(locked))].map((h) => h.includes("nw-chest")), [false, false, false, false, false, false]);
    same("the finished screen has it while the chest is closed, without what the offer names; not once it is ready or opened", [locked, ready, opened].map((m) => { const h = drawn(m, []); return [lineIn(h)?.includes("nw-chest-next") ?? null, (h.match(/class="nw-chest"/g) ?? []).length]; }), [[false, 1], [null, 0], [null, 0]]);
    const css = read("src/components/now/now.css");
    check("its way out is a full touch target, and its bars move only under Full and never with reduced motion", /\.nw-chest \.nw-text \{[^}]*margin: -12px 0;/.test(css) && /html\[data-motion="full"\] \.nw-chest-n i \{ transition/.test(css) && (css.match(/\.nw-chest-n i[^{]*\{[^}]*transition/g) ?? []).length === 2 && /prefers-reduced-motion: reduce\)[^\n]*\.nw-chest-n i \{ transition: none; \}/.test(css));
    check("the chest is never opened past the day's end from any of its buttons", !/showChest\("today"\)/.test(screen.replace(/if \(!stale\(\)\) showChest\("today"\);/, "")) && /if \(!stale\(\)\) showChest\("today"\);/.test(screen));
    delete replies.completeTask;
  }
  await chestLineChecks();

  // The last card of a batch, with a task still to come.
  // What an earlier screen here put off is not this one's.
  (g.document as { cookie: string }).cookie = "";
  const mixed = open(dataOf({ templates: [goalRow("p")], cards: ["m"] }));
  await tick(450);
  const only = () => propsIn(mixed, "Card") as unknown as { cards: { show: () => void }; onRate: (s: string) => void; onShow: () => void };
  only().onShow();
  only().cards.show();
  await tick(450);
  only().onRate("got");
  await tick(5);
  const batchSaid = line(mixed);
  releaseGrades();
  await tick(30);
  same("the last card of a batch says how it went, and its level doesn't write over that", [batchSaid, line(mixed)], ["Cards done, 1 of 1 right", "Cards done, 1 of 1 right"]);
  mixed.unmount();
}

void screenChecks()
  .catch((err) => check("the screen's checks ran", false, err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .then(() => {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
