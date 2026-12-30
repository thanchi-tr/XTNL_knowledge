import "./_no-model";
/**
 * The opening screen (src/components/now, src/lib/now-box.ts): what a typed line is read as, and what is asked next.
 * No database, no model.
 *
 *   npx tsx scripts/now-check.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { kindOf, readBox, type BoxContext, type BoxKind } from "../src/lib/now-box";
import {
  askedAgain,
  currentOf,
  daysOffered,
  itemsOf,
  leftOf,
  noUndo,
  NOTHING_PUT,
  parsePut,
  progressOf,
  putOff,
  putText,
  queueOf,
  untilItsTime,
  skipped,
  taskId,
  undoOf,
  withUndo,
  type Undoable,
} from "../src/components/now/now-model";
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
same("a day that can't take it isn't offered", daysOffered(today, (d) => (d === "2026-12-30" ? "no" : null)).length, 3);
const u = (id: string, until: number): Undoable => ({ id, what: id, until, run: async () => null });
same("Undo takes the last thing done", undoOf([u("old", 100), u("card", 100)], 50)?.id, "card");
same("never an older one once that has gone by", undoOf([u("weigh-in", 100), u("card", 10)], 50), null);
same("nor past something that can't be undone", undoOf(withUndo([u("weigh-in", 100)], noUndo("a")), 50), null);
same("two of those are one", withUndo(withUndo([u("a", 100)], noUndo("b")), noUndo("c")).length, 2);
same("a job finished counts in the bar", progressOf({ workDone: 2, board: board([], []), left: [], moodDone: false, weighDone: false, cards: { done: 0, of: 0, before: false } }), { done: 2, of: 2, part: 0 });
same("nothing left to undo", undoOf([u("card", 10)], 50), null);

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
check("the app opens on it", /source: "\/",\s*destination: "\/now"/.test(read("next.config.ts")));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
