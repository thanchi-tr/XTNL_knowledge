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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { elementOf, elementWhere, mountHooks } from "./_hooks";
import { kindOf, readBox, type BoxContext, type BoxKind } from "../src/lib/now-box";
import {
  afterTomorrow,
  askedAgain,
  broughtBack,
  cardMovesOf,
  currentOf,
  daysOffered,
  endOfferOf,
  itemsOf,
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
const end0 = { failed: false, cardsMore: 0, open: 0, review: true, question: true, spare: true };
same("the week's review, then a question that waits, then one more task", [end0, { ...end0, review: false }, { ...end0, review: false, question: false }, { ...end0, review: false, question: false, spare: false }].map(endOfferOf), ["review", "question", "spare", null]);
same("with cards left, a failed read or a must still open, only the review", [{ cardsMore: 2 }, { failed: true }, { open: 1 }].flatMap((h) => [endOfferOf({ ...end0, ...h }), endOfferOf({ ...end0, review: false, ...h })]), ["review", null, "review", null, "review", null]);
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
const FILES = ["src/lib/now-box.ts", "src/lib/now-server.ts", "src/app/actions/now.ts", "src/components/now/NowBox.tsx", "src/components/now/NowScreen.tsx", "src/components/now/now-saves.ts"];
check("the box asks no language model", FILES.every((f) => !/lib\/gemini|google.*genai|embedText|autoClassify/i.test(read(f))), FILES.filter((f) => /lib\/gemini|google.*genai|embedText|autoClassify/i.test(read(f))));
const cards = read("src/lib/now-server.ts");
check("a card goes to the page without its answer", !/answer:\s*(?:true|i\.|idea\.)/.test(cards));
// A sheet stays in the document after its page is left: a class two of them own restyles both pages.
const classesOf = (css: string) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.(nw(?:-[a-z0-9-]+)?)(?![\w-])/g)].map((m) => m[1]));
const own = classesOf(read("src/components/now/now.css"));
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
check("the page reads the card just fixed from its address, and an earned test is put on Today after the response", /leadCardOf\(\(await searchParams\)\[LEAD_PARAM\]\)/.test(page) && /testOwed\) after\(\(\) => syncGoalDaySafely\(userId, \{ restore: false \}\)\);/.test(page));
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
  const dataOf = (over: { templates?: unknown[]; cards?: string[]; main?: Partial<typeof main> } = {}): NowData =>
    ({
      board: { ...board, templates: over.templates ?? [], instances: [], subtasks: {} },
      cards: { due: (over.cards ?? []).map(card), retries: [], dueTotal: over.cards?.length ?? 0, tomorrow: 0 },
      cardsFailed: false, streak: 3, mainGoal: { main: { ...main, ...over.main }, ready: 0, any: true },
      mood: { ask: false, done: false, goal: main.goal }, weight: { ask: false, done: false, unit: "kg", kg: null, startKg: null },
      work: [], workDone: [], moves: [], asks: [], weekReview: null, question: null,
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
  const saving = (elementWhere(deck.tree(), (e) => e.type === MovesRow)?.props ?? {}) as { moves?: { line: string } };
  releaseGrades();
  await tick(30);
  const settledRow = (elementWhere(deck.tree(), (e) => e.type === MovesRow)?.props ?? {}) as { name?: string; moves?: { line: string; ideas: unknown[] } };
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
}

void screenChecks()
  .catch((err) => check("the screen's checks ran", false, err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .then(() => {
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
