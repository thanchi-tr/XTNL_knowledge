import "./_no-model";
/**
 * The opening screen (src/components/now, src/lib/now-box.ts): what a typed line is read as, and what is asked next.
 * No database, no model.
 *
 *   npx tsx scripts/now-check.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import Module from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { elementOf, elementWhere, mountHooks } from "./_hooks";
import { canBeGoal, canBeMood, kindOf, readBox, TRIES, type BoxContext, type BoxKind } from "../src/lib/now-box";
import { LOW_CARD_TITLE } from "../src/lib/mind";
import { PEOPLE_TITLE, feelingIn, needsPeople } from "../src/lib/mind-support";
import { GOAL_QUESTION, HEADING_QUESTION } from "../src/lib/quotes";
import { STARTERS } from "../src/lib/starters";
import {
  afterTomorrow,
  askedAgain,
  broughtBack,
  cardMovesOf,
  cardsDoneLine,
  currentOf,
  daysOffered,
  endOfferOf,
  goalOfferOf,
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
  reviewName,
  roseLine,
  untilItsTime,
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
import { bestPassOf } from "../src/lib/brain-search";
import type { CardResult } from "../src/components/workspace/review-model";
import type { NowData } from "../src/components/now/NowScreen";
import { fixtureBoardData } from "../src/app/dev/style/today/fixtures";
import type { BoardRow } from "../src/lib/today-board";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, got?: unknown) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || got === undefined ? "" : ` | ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
}
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), got);

const today = "2026-12-29";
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
same("a goal says what comes next", read1("I want to learn guitar").will, "Saves a goal. Open it to add its steps");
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
  "One-off tasks move to tomorrow. Habits are skipped for today and keep their streak. Musts stay. Cards stay due.",
  "Habits are skipped for today and keep their streak.",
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

// The finished screen: one more thing at most, the week first.
const end0 = { failed: false, cardsMore: 0, open: 0, review: true, goal: true, question: true, learn: true, spare: true };
const endIn = ["review", "goal", "question", "learn", "spare"] as const;
same("the week's review, a goal to set up, a question that waits, a card, then one more task", [0, 1, 2, 3, 4, 5].map((n) => endOfferOf({ ...end0, ...Object.fromEntries(endIn.slice(0, n).map((k) => [k, false])) })), [...endIn, null]);
same("with cards left, a failed read or a must still open, only the review", [{ cardsMore: 2 }, { failed: true }, { open: 1 }].flatMap((h) => [endOfferOf({ ...end0, ...h }), endOfferOf({ ...end0, review: false, ...h })]), ["review", null, "review", null, "review", null]);

// A goal that does nothing for the day yet.
const reached = { id: "g1", finished: true } as never;
const goals = (over: object = {}) => ({ main: null, ready: 0, any: true, ...over });
same("a goal under way, none at all, or a failed read asks for nothing", [goalOfferOf(goals({ main: { id: "g1", finished: false } as never, ready: 2 }), "g2"), goalOfferOf(goals({ any: false }), null), goalOfferOf(null, "g2")], [null, null, null]);
same("one that could be the main goal comes before one with no steps", [goalOfferOf(goals({ ready: 1 }), "g2")?.name, goalOfferOf(goals(), "g2")], ["Choose your main goal", { lead: "It isn't in your day yet", name: "Finish setting up your goal", href: "/library/goals/g2" }]);
same("a reached goal leads to the next one", [goalOfferOf(goals({ main: reached, ready: 1 }), null)?.name, goalOfferOf(goals({ main: reached }), null)?.name], ["Choose your next goal", "Set your next goal"]);

// The start of an account.
const start0 = { clear: true, did: false, putAway: false, goals: { any: false }, repeats: false, cards: 0, visited: false };
same("an empty account is offered a goal, a habit and a card; a place waits its turn", startsOf(start0), ["goal", "habit", "card"]);
same("each leaves once it was begun, and the next moves up", [startsOf({ ...start0, goals: { any: true } }), startsOf({ ...start0, repeats: true }), startsOf({ ...start0, cards: 1 }), startsOf({ ...start0, visited: true, cards: 1 })], [["habit", "card", "place"], ["goal", "card", "place"], ["goal", "habit", "place"], ["goal", "habit"]]);
same("with all of it begun there is no start", startsOf({ ...start0, goals: { any: true }, repeats: true, cards: 1, visited: true }), []);
same("what could not be read is left out, never said to be missing", startsOf({ ...start0, goals: null, visited: null, cards: 1 }), ["habit"]);
same("after a real day, a day put away, or with something left, nothing is offered", [startsOf({ ...start0, did: true }), startsOf({ ...start0, putAway: true }), startsOf({ ...start0, clear: false })], [[], [], []]);

same("the time left is said up to an hour; past it only how many", [leftLine({ n: 3, minutes: 25 }), leftLine({ n: 4, minutes: 60 }), leftLine({ n: 9, minutes: 61 })], ["3 left, about 25 min", "4 left, about 1 h", "9 left"]);
same("how a batch of cards went", cardsDoneLine({ right: 12, of: 15 }), "Cards done, 12 of 15 right");
same("the week is named as you would on the day", [reviewName("2026-12-28", "2027-01-02"), reviewName("2026-12-28", "2027-01-03"), reviewName("2026-12-28", "2027-01-04")], ["Look back at your week", "Look back at your week", "Look back at last week"]);
const note = (id: string, text: string, at: string, needsAnswer?: boolean) => ({ id, text, createdAt: Date.parse(at), ...(needsAnswer ? { needsAnswer } : {}) });
const kept = [note("new", "Why do cats purr?", "2026-12-28T05:00:00Z"), note("old", "What is a yield curve?", "2026-12-22T05:00:00Z"), note("card", "Inflation is when prices rise over time", "2026-12-20T05:00:00Z"), note("link", "https://example.com/a", "2026-12-19T05:00:00Z"), note("word", "inflation", "2026-12-18T05:00:00Z")];
same("the oldest question is the one offered; a note that files itself, a link or a word never is", openQuestionOf(kept), { id: "old", text: "What is a yield curve?", day: "2026-12-22", asks: true });
same("a few words that only name something wait too, and are not called a question", openQuestionOf([note("n", "bond yield curve", "2026-12-28T05:00:00Z", true)]), { id: "n", text: "bond yield curve", day: "2026-12-28", asks: false });
same("none waits: nothing is offered", openQuestionOf(kept.slice(2)), null);
same("when it was asked", ["2026-12-29", "2026-12-28", "2026-12-27", "2026-12-22"].map((d) => whenAsked(d, today)), ["earlier today", "yesterday", "on Sunday", "on Tue 22 Dec"]);

// What the cards rated here did to their levels.
const outcomeOf = (id: string, from: number, to: number, label: string | null = null, outcome = to > from ? "advanced" : "strike"): CardResult =>
  ({ card: { id, level: from, questionType: "SHORT", question: "q", preview: `Q ${id}`, prompt: null, domainName: "D", fieldName: "F", lastSeenDay: null, overdue: false, label }, result: { correct: to > from, outcome: { outcome, previousLevel: from, newLevel: to, level: from, failedAttempts: 1, strikeLimit: 3 }, nextDueDay: "2027-01-04" }, answer: "" }) as unknown as CardResult;
same("a level gained is named by its card, or as that card when the name is long or missing", [roseLine(outcomeOf("a", 3, 4, "Yield curve")), roseLine(outcomeOf("a", 3, 4, "A label that runs well past the line")), roseLine(outcomeOf("a", 3, 4)), roseLine(outcomeOf("a", 3, 3))], ["Yield curve: level 3 to 4", "That card went from level 3 to 4", "That card went from level 3 to 4", null]);
check("that line fits a phone", [roseLine(outcomeOf("a", 11, 12, "x".repeat(26))), roseLine(outcomeOf("a", 11, 12))].every((l) => l !== null && l.length <= 44));
const upTwo = [outcomeOf("a", 3, 4), outcomeOf("b", 1, 2)];
same("while an answer is on its way it says Saving; one whose reply was lost is counted, one with nothing to do is not", [cardMovesOf({ results: upTwo, today, done: 3, unchanged: 0, saving: true })?.line, cardMovesOf({ results: upTwo, today, done: 3, unchanged: 1, saving: true })?.line.includes("Saving"), cardMovesOf({ results: upTwo, today, done: 3, unchanged: 0, saving: false })?.line.endsWith(", 1 not shown"), cardMovesOf({ results: [], today, done: 0, unchanged: 0, saving: false })], ["Saving", false, true, null]);
same("two searches in one list keep to the closest reading either found", [bestPassOf(["close", "exact"]), bestPassOf([null, "some"]), bestPassOf(["some", "close"]), bestPassOf([null, null])], ["exact", "some", "close", "exact"]);

// §7 The guards: no model on this path, and the app opens here.
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const FILES = ["src/lib/now-box.ts", "src/lib/now-server.ts", "src/app/actions/now.ts", "src/components/now/NowBox.tsx", "src/components/now/NowScreen.tsx", "src/components/now/NowEnd.tsx", "src/components/now/pieces.tsx", "src/components/now/now-model.ts", "src/components/now/now-saves.ts"];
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
check("the week's review and a waiting question can be reached from See all, before the day is finished", /title: "Needs you",\s*rows: \[\s*\.\.\.\(lookBack \?[^\n]*href: WEEK_REVIEW_HREF/.test(screen) && /id: "question"[^\n]*"Needs your answer", href: questionHref/.test(screen));
check("yesterday is no offer at the end any more, and its rows stay under See all", !/<Offer[^>]*yesterday/.test(screen) && /title: "Still open from yesterday"/.test(screen));
check("\"Stop for today\" is on the top line in the evening, and in See all at any hour", /visible\.kind !== "cards" && closeDayProminent\(clock\) && \(/.test(screen) && /queue\.length > 0 \? \[\{ id: "stop"/.test(screen));
check("a test has three answers, and Not yet is a move that Undo takes back", /no=\{retry !== null \? "Not yet" : "Later"\}/.test(screen) && /tasks\.move\(row, to, day, `Not yet is fine\. It comes back on \$\{day\}`\)/.test(screen));
check("a failed read of the review's marker offers nothing", /return marker \? null : \{ monday: week\.monday \};\s*\} catch \{\s*return null;/.test(page));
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
  const dataOf = (over: { templates?: unknown[]; cards?: string[]; main?: Partial<typeof main>; more?: Partial<Record<keyof NowData, unknown>> } = {}): NowData =>
    ({
      board: { ...board, templates: over.templates ?? [], instances: [], subtasks: {} },
      cards: { due: (over.cards ?? []).map(card), retries: [], dueTotal: over.cards?.length ?? 0, tomorrow: 0, total: 5, today: 1 },
      cardsFailed: false, streak: 3, mainGoal: { main: { ...main, ...over.main }, ready: 0, any: true },
      mood: { ask: false, done: false, goal: main.goal }, weight: { ask: false, done: false, unit: "kg", kg: null, startKg: null },
      work: [], workDone: [], moves: [], asks: [], weekReview: null, question: null,
      visited: true, unplanned: null, quote: null, chest: false, ...over.more,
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
  check("the practice says which goal, how far, and what is left", practice.includes("Ten strict pull-ups") && /role="(?:meter|progressbar)"/.test(practice) && practice.includes("Milestone 2 of 3. 1 h 40 min of 6 h practised"), practice.slice(0, 1500));
  check("any other task says nothing of it", !html(dataOf({ templates: [{ ...goalRow("p"), captureKey: null }] })).includes("nw-far"));
  const ended = html(dataOf({ main: { practisedToday: true } }));
  check("the finished day has one line for the goal, a way to it, only when it was practised today", ended.includes(`href="/library/goals/${GOAL}"`) && ended.includes("Your goal: 1 h 40 min of 6 h practised") && !html(dataOf()).includes("Your goal:"), ended.slice(0, 1500));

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
  const goalTick = { id: GOAL, goal: main.goal, kind: "t", practised: 0, needed: 240, cardsLeft: 0, testReady: false, testDay: null, today: board.today, passed: { milestone: { n: 2, of: 3, name: "Hang" }, stage: { n: 1, of: 1 }, next: { name: "Pull", practice: null, cards: 0, added: true }, planStage: null, finished: false } };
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
  check("a passed test gets a screen of its own, once it is saved", pass.waited && pass.words !== null && pass.line === "Test passed, +20.0 XP", JSON.stringify(pass));
  const lost = await run({ ok: false, error: "Not saved. Try again." });
  check("one that wasn't saved says so, and the test is back", lost.waited && !lost.shown && lost.task && lost.line === "Not saved. Try again.", JSON.stringify(lost));
  const left = await run(good, true);
  check("left before its answer, nothing comes up later", left.waited && !left.shown && left.line === "Test passed, +20.0 XP", JSON.stringify(left));

  // The start of an account.
  const none0 = { main: null, ready: 0, any: false };
  const cards0 = { due: [], retries: [], dueTotal: 0, tomorrow: 0, total: 0, today: 0 };
  const fresh = (more: Partial<Record<keyof NowData, unknown>> = {}) => dataOf({ more: { streak: 1, mainGoal: none0, cards: cards0, visited: false, mood: { ask: false, done: true, goal: null }, ...more } });
  const said = { text: "Begin anywhere.", author: "Someone" };
  const first = html(fresh({ quote: said }));
  const order = ["Start with one small thing", "Begin anywhere.", "Someone", 'href="/library/goals"', "Set a goal", "Walk", "Read", "Practise", "Stretch", "Write down one thing you learned"].map((w) => first.indexOf(w));
  check("an account with nothing in it starts: the title, the quote, then the first rows in order", order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), JSON.stringify(order));
  check("...with nothing else asked of it: no streak, no offer, nothing left", !/day streak|class="nw-offer"|That&#x27;s today| left/.test(first) && first.includes("Nothing due"));
  check("a goal read that failed is not called no goal", !html(fresh({ mainGoal: null })).includes("Set a goal") && html(fresh({ mainGoal: null })).includes("Save a place you like"));
  check("a goal that isn't in the day yet is the one thing offered instead", ((h) => h.includes("Finish setting up your goal") && !h.includes("Start with one small thing"))(html(fresh({ mainGoal: { ...none0, any: true }, unplanned: GOAL }))));
  check("a card written today is a real day", ((h) => !h.includes("Start with one small thing") && !h.includes("What did you learn today?</b>"))(html(fresh({ cards: { ...cards0, total: 1, today: 1 } }))));

  // Its rows open the box with a line in it; the user's own words are never written over.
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
  same("a first habit opens the box with its line, and gives way to the next one but not the other way round", [walk.open, walk.draft.text, second, box().draft.text], [true, STARTERS[0].line, STARTERS[1].line, "my own words"]);
  end().onLearn();
  await tick(5);
  const kept1 = [box().learn, box().draft.text];
  box().onDraft({ ...box().draft, text: STARTERS[0].line });
  await tick(5);
  end().onLearn();
  await tick(5);
  same("asked for a card, the box asks for one, unless it holds words of the user's own", [...kept1, box().learn, box().draft.text], [false, "my own words", true, ""]);

  // A place saved from the box: a photo is one tap away while its line is up, and its row leads to it.
  box().onSaved({ kind: "place" }, { ok: true, said: "Cafe saved in Places", link: { label: "Add a photo", href: "/places/p1/edit" }, log: { name: "Cafe", what: "Place", href: "/places/p1" } }, false);
  await tick(5);
  const link = () => elementWhere(begin.tree(), (e) => e.props.href === "/places/p1/edit");
  check("after a place is saved, a photo is one tap away, and its row leads to it", line(begin) === "Cafe saved in Places" && link() !== null && end().log.some((l) => l.href === "/places/p1") && end().starts.length === 0, JSON.stringify([line(begin), end().log, end().starts]));

  // A feeling typed into the box gets its quote, which stays for the end of the day.
  const answer1 = { kind: "quotes", quotes: [{ key: "q1", text: "Begin anywhere.", author: "Someone", why: "", kept: false }] };
  replies.markQuote = () => ({ ok: true });
  box().onSaved({ kind: "mood", will: "" }, { ok: true, said: "Check-in saved", answer: answer1, log: { name: "Check-in", what: "Tired", href: "/train/mind", check: true }, undo: { what: "the check-in", ms: 60_000, run: async () => null } }, false);
  await tick(400);
  const replied = propsIn(begin, "Reply") as unknown as { reply: unknown; onNext: (q: unknown) => void } | undefined;
  check("a feeling typed into the box is answered with its quote", replied !== undefined && JSON.stringify(replied.reply) === JSON.stringify(answer1) && !box().open);
  check("...and the link of the line before it is gone", link() === null);
  replied?.onNext(answer1.quotes[0]);
  await tick(5);
  same("the quote stays on the finished screen", [propsIn(begin, "Reply") === undefined, end()?.quote], [true, { text: "Begin anywhere.", author: "Someone" }]);
  begin.unmount();

  // Undone, the words of a feeling are in the box again, under what was typed there since.
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const felt = open(fresh());
  const feltBox = () => propsIn(felt, "NowBox") as unknown as Box;
  const plus = () => elementWhere(felt.tree(), (e) => e.props.className === "nw-plus")?.props as { "aria-label"?: string } | undefined;
  const undoIt = async (typedSince: string) => {
    feltBox().onDraft({ ...feltBox().draft, text: typedSince });
    feltBox().onSaved({ kind: "mood", will: "", line: "I feel tired of my job" }, { ok: true, said: "Check-in saved", answer: null, undo: { what: "the check-in", ms: 60_000, run: async () => null } }, false);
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
  same("a note too old to take back stays, the check-in goes, and it says so", [late.ok ? await late.undo?.run() : "not saved", sent.splice(0).slice(2), undoneOf(late)], [null, ["undo n1", "delete c1"], "Check-in undone. The note was kept in the Brain, and your words are back behind +"]);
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
  (propsIn(half, "NowBox") as unknown as Box).onSaved({ kind: "mood", will: "", line: "feeling tired" }, { ok: true, said: "Check-in saved", answer: answer1 }, false);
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
  const chest = html(fresh({ chest: true }));
  check("a day well done offers its chest, and nothing beside it", chest.includes("Open today&#x27;s chest") && (chest.match(/class="nw-offer"/g) ?? []).length === 1, chest.slice(-2500));
  check("a day with no card written asks what was learned", html(dataOf({ templates: [{ ...plain, captureKey: null, kind: "HABIT", recurrence: "DAILY", dueDay: null, planDay: null, dueKind: null, startDay: "2099-01-01", archivedAt: null, completedAt: null }], more: { cards: { ...cards0, total: 5 } } })).includes("<b>What did you learn today?</b>"));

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
