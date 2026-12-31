/**
 * The daily check-up's answer (2026-12-31, step 2 of the app vision): src/lib/quotes.ts, quotes-library.ts,
 * quotes-server.ts and where they are used. Rules over every possible check-up, then source pins. No database, no model.
 *
 *   npx tsx scripts/quotes-check.ts     (end to end on the local copy: scripts/quotes-rehearse.ts)
 */
process.env.DATABASE_URL = "postgresql://nobody:nothing@127.0.0.1:1/none";
process.env.DIRECT_URL = process.env.DATABASE_URL;
import "./_no-model";
import { readFileSync } from "node:fs";
import * as Q from "../src/lib/quotes";
import { QUOTES } from "../src/lib/quotes-library";
import { FEELING_WORDS, SAFETY, lowPatternOf, type MoodCheckView } from "../src/lib/mind";
import { needsPeople } from "../src/lib/mind-support";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail.slice(0, 500)}`}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
const DAY = "2026-12-31";
const NOW = new Date("2026-12-31T00:00:00.000Z"); // 11:00 in Sydney
const up = (over: Partial<Q.CheckUp> = {}): Q.CheckUp => ({ valence: 0, energy: 0, stress: null, life: null, goal: null, ...over });

// ── The library ──
eq("66 quotes, each key once", [QUOTES.length, new Set(QUOTES.map((q) => q.key)).size], [66, 66]);
check("no two say the same words", new Set(QUOTES.map((q) => q.text.toLowerCase().replace(/[^a-z]/g, ""))).size === QUOTES.length);
check("each has a stable key, words, who said it, where, and a moment", QUOTES.every((q) => /^b:[a-z-]+-\d+$/.test(q.key) && q.text.trim() === q.text && q.text.length > 0 && q.text.length <= Q.QUOTE_MAX && !!q.author && !!q.source && q.needs.length > 0 && q.needs.every(Q.isNeed)), QUOTES.filter((q) => !/^b:[a-z-]+-\d+$/.test(q.key) || !q.author || !q.source).map((q) => q.key).join(", "));
eq("every moment has at least 8 to go round", Q.NEEDS.filter((n) => QUOTES.filter((q) => q.needs.includes(n)).length < 8), []);

// ── Every possible check-up: 81 moods, 6 stress, 6 life, 6 goal answers (none counted) ──
const all = Q.quoteViews(QUOTES, []);
const mild3 = () => ["b:aurelius-1", "b:epictetus-1", "b:seneca-1"];
const CALM: readonly Q.Need[] = ["steady", "comfort", "hope"];
const LEVELS = [null, 0, 1, 2, 3, 4];
{
  let empty = 0, pushed = 0, hardPushed = 0, twice = 0, wrongNeed = 0, n = 0;
  const seen = new Set<string>();
  for (let v = -4; v <= 4; v++) for (let e = -4; e <= 4; e++) for (const stress of LEVELS) for (const life of LEVELS) for (const goal of LEVELS) {
    const c = { valence: v, energy: e, stress, life, goal };
    const needs = Q.needsOf(c);
    n++;
    if (needs.length === 0) empty++;
    if (new Set(needs).size !== needs.length) twice++;
    const low = v < 0 || (v === 0 && e <= -2) || (stress ?? 0) >= 3 || (life ?? 2) <= 1;
    // Changed on 2027-01-01: someone only a little low and stuck does get a line about it, from the gentle ones alone.
    const mildly = (v === -1 || v === -2) && (life ?? 2) >= 2 && (stress ?? 0) <= 2;
    if (low && !(mildly && (goal === 0 || goal === 1)) && needs.some((x) => !CALM.includes(x))) hardPushed++;
    if (low && Q.quotesFor(all, c, DAY, NOW).some((x) => !CALM.includes(x.need) && !x.quote.soft)) pushed++;
    const key = JSON.stringify(needs);
    if (seen.has(key)) continue;
    seen.add(key);
    const list = Q.quotesFor(all, c, DAY, NOW);
    if (list.length < 8 || new Set(list.map((x) => x.quote.key)).size !== list.length) empty++;
    if (list.some((x) => !x.quote.needs.includes(x.need)) || list[0]?.need !== needs[0]) wrongNeed++;
  }
  eq(`each of ${n} check-ups gets a quote, no moment twice, each quote fits its line, the first need first`, [empty, twice, wrongNeed], [0, 0, 0]);
  eq("a tense, low or hard moment is never answered with a push, whatever the goal answer: no such need, but for someone a little low and stuck, and then only the gentle lines", [hardPushed, pushed], [0, 0]);
}
eq("stuck on the goal on an ordinary day: keep going, then a first step", Q.needsOf(up({ valence: 1, goal: 0 })), ["persist", "begin", "hope"]);
eq("unsure: a first step", Q.needsOf(up({ goal: 1 }))[0], "begin");
eq("moving, on a good day: drive", Q.needsOf(up({ valence: 2, goal: 4 }))[0], "drive");
eq("tired: comfort; tense: steady; life hard with an even mood: hope", [up({ valence: -3, energy: -3 }), up({ stress: 4 }), up({ life: 0 })].map((c) => Q.needsOf(c)[0]), ["comfort", "steady", "hope"]);

eq("very low, or life is hard: never told it is only their judgement; sleep only when energy is low", (() => {
  const keys = (c: Q.CheckUp) => Q.quotesFor(all, c, DAY, NOW).map((x) => x.quote.key);
  const mild = ["b:aurelius-1", "b:epictetus-1", "b:seneca-1"];
  return [mild.filter((k) => keys(up({ valence: -4, energy: 2, stress: 4 })).includes(k)), mild.filter((k) => keys(up({ life: 0, stress: 4 })).includes(k)), mild.filter((k) => keys(up({ stress: 3, valence: 1 })).includes(k)), keys(up({ valence: -4 })).includes("b:young-1"), keys(up({ valence: -2, energy: -3 })).includes("b:young-1")];
})(), [[], [], mild3(), false, true]);
eq("worn out with an even mood: comfort first, whatever the goal", [up({ valence: 0, energy: -4, goal: 4 }), up({ valence: 0, energy: -4, goal: 0 })].map((c) => Q.needsOf(c)), [["comfort", "steady", "hope"], ["comfort", "steady", "hope"]]);

// ── A little low, and stuck or unsure about the goal ──
eq(
  "at −1 the goal's line is first, at −2 second; stuck asks for keeping going, unsure for a first step; a heavier moment, or a steady goal, asks for neither",
  [up({ valence: -1, goal: 0 }), up({ valence: -1, goal: 1 }), up({ valence: -2, goal: 0 }), up({ valence: -2, energy: 2, goal: 1 }), up({ valence: -1, goal: 0, stress: 2, life: 2 }), up({ valence: -1, goal: 0, stress: 3 }), up({ valence: -1, goal: 0, life: 1 }), up({ valence: -3, goal: 0 }), up({ valence: -1, goal: 2 })].map((c) => Q.needsOf(c)),
  [["persist", "comfort", "steady", "hope"], ["begin", "comfort", "steady", "hope"], ["comfort", "persist", "steady", "hope"], ["steady", "begin", "comfort", "hope"], ["persist", "comfort", "steady", "hope"], ["steady", "comfort", "hope"], ["hope", "comfort", "steady"], ["comfort", "steady", "hope"], ["comfort", "steady", "hope"]]
);
{
  const softs = QUOTES.filter((q) => q.soft).map((q) => q.key.slice(2));
  eq("the gentle lines, by name (each was read again; shakespeare-3 finds fault with the impatient and is left out)", softs, ["franklin-1", "tzu-3", "epictetus-2", "widener-1"]);
  const lines = (goal: number) => Q.quotesFor(all, up({ valence: -1, goal }), DAY, NOW).filter((x) => x.need === (goal === 0 ? "persist" : "begin")).map((x) => x.quote.key.slice(2)).sort();
  eq("stuck and a little low: those four and no other; unsure: the three of them that are about starting", [lines(0), lines(1)], [["epictetus-2", "franklin-1", "tzu-3", "widener-1"], ["franklin-1", "tzu-3", "widener-1"]]);
  eq("the first line of it says when it is for", (() => { const a = Q.answerOf(all, up({ valence: -1, goal: 0 }), DAY, false, NOW); return a?.kind === "quotes" ? a.quotes[0].when : null; })(), Q.NEED_LINE.persist);
  const able = (life: number | null) => Q.quotesFor(all, up({ life, valence: -1 }), DAY, NOW).filter((x) => ["b:henley-1", "b:nietzsche-1"].includes(x.quote.key)).length;
  eq("'master of my fate' and 'knows the wherefore' never when life is really hard; when it is hard they may come", [able(0), able(1)], [0, 2]);
}

// ── The feeling word ──
{
  const low = up({ valence: -2, energy: -2 }); // comfort, steady, hope
  const good = up({ valence: 2, energy: 2 }); // drive, savour
  const even = up({ goal: 0 }); // persist, begin, hope
  const first = (c: Q.CheckUp, words: string[]) => words.map((word) => Q.needsOf({ ...c, word })[0]);
  eq("tense words bring the steadying lines first", first(low, ["Anxious", "Nervous", "Overwhelmed", "Restless", "Irritated"]), ["steady", "steady", "steady", "steady", "steady"]);
  eq("tired and sad words the comforting ones", first(up({ valence: -2, energy: 2 }), ["Tired", "Worn out", "Sad", "Lonely", "Flat"]), ["comfort", "comfort", "comfort", "comfort", "comfort"]);
  eq("Frustrated, stuck; Bored, Unsure and Distracted, a first step", [first(up({ valence: -2, energy: 2, goal: 0 }), ["Frustrated"]), first(even, ["Bored", "Unsure", "Distracted"])], [["persist"], ["begin", "begin", "begin"]]);
  eq("high words the ones for going well; content words the ones for a good moment", [first(up({ goal: 4 }), ["Motivated", "Focused", "Energetic", "Curious"]), first(good, ["Grateful", "Peaceful", "Relaxed", "Rested"])], [["drive", "drive", "drive", "drive"], ["savour", "savour", "savour", "savour"]]);
  check("every word in the table is one the sheet offers, and names a real moment", Object.entries(Q.WORD_NEED).every(([w, n]) => Q.isNeed(n) && Object.values(FEELING_WORDS).flat().some((x) => x.toLowerCase() === w)) && Object.keys(Q.WORD_NEED).length === 22, String(Object.keys(Q.WORD_NEED).length));
  let grew = 0;
  for (let v = -4; v <= 4; v++) for (let e = -4; e <= 4; e++) for (const stress of LEVELS) for (const life of LEVELS) for (const goal of LEVELS) for (const word of ["Motivated", "Frustrated", "Bored", "Grateful"]) {
    const c = { valence: v, energy: e, stress, life, goal };
    if (JSON.stringify([...Q.needsOf({ ...c, word })].sort()) !== JSON.stringify([...Q.needsOf(c)].sort())) grew++;
  }
  eq("a word only reorders: it never adds a need, so 'Motivated' on a hard day brings no push", grew, 0);
  eq("a word of the user's own, an empty one, and none change nothing", [Q.needsOf({ ...low, word: "Meh" }), Q.needsOf({ ...low, word: "" }), Q.needsOf({ ...low, word: null })], [Q.needsOf(low), Q.needsOf(low), Q.needsOf(low)]);
  eq("the word is on the way from the save to the rules, on the web and on the phone", [/const \{ valence, energy, stress, life = null, goal = null, word, tags \} = saved\.value;/.test(read("src/app/actions/quotes.ts")), /answerCheck\(getCurrentUserId\(\), \{ valence, energy, stress, life, goal, word, tags \}\)/.test(read("src/app/actions/quotes.ts")), /deps\.answerCheck\(deps\.userId\(\), parsed\.value, now\)/.test(read("src/lib/mobile-api-server.ts"))], [true, true, true]);
  check("a word or a tag of the user's own about wanting to die is answered with people, never a quote", /if \(\[check\.word \?\? "", \.\.\.\(check\.tags \?\? \[\]\)\]\.some\(\(t\) => needsPeople\(t\)\)\) return \{ kind: "support" \};/.test(read("src/lib/quotes-server.ts")) && needsPeople("want to die") && !needsPeople("Tired"));
}

// ── An ordinary day ──
{
  const when = (c: Q.CheckUp) => { const a = Q.answerOf(all, c, DAY, false, NOW); return a?.kind === "quotes" ? a.quotes[0].when : null; };
  eq("an even mood is an ordinary day unless life was called good; a pleasant one is a good moment", [when(up()), when(up({ life: 2 })), when(up({ life: 3 })), when(up({ valence: 1 }))], [Q.ORDINARY_LINE, Q.ORDINARY_LINE, Q.NEED_LINE.savour, Q.NEED_LINE.savour]);
  const savour = (c: Q.CheckUp) => Q.quotesFor(all, c, DAY, NOW).filter((x) => x.need === "savour").map((x) => x.quote.key);
  const days = Array.from({ length: 20 }, (_, i) => `2027-03-${String(i + 1).padStart(2, "0")}`);
  eq("'larger, better than I thought' is last on an ordinary day, and may lead on a good one", [savour(up()).at(-1), days.some((d) => Q.quotesFor(all, up({ valence: 1 }), d, NOW)[0].quote.key === "b:whitman-2"), days.some((d) => Q.quotesFor(all, up(), d, NOW)[0].quote.key === "b:whitman-2")], ["b:whitman-2", true, false]);
}

// ── Order, keeping and hiding ──
{
  const c = up({ goal: 0 });
  const first = Q.quotesFor(all, c, DAY, NOW).map((x) => x.quote.key);
  eq("the same check-up on the same day gives the same order", Q.quotesFor(all, c, DAY, NOW).map((x) => x.quote.key), first);
  check("another day starts elsewhere", new Set(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"].map((d) => Q.quotesFor(all, c, d, NOW)[0].quote.key)).size > 1);
  // The plainest lines of each moment (`lead`) come before the others there while none has been seen.
  const leads = (need: Q.Need) => QUOTES.filter((q) => q.lead && q.needs.includes(need)).map((q) => q.key.slice(2));
  eq("each moment has at least three plain lines to lead with, never a long one for being stuck, and never one only for a tired day", [Q.NEEDS.filter((n) => leads(n).length < 3), leads("persist").includes("tzu-3"), QUOTES.filter((q) => q.lead && q.only === "tired").length], [[], false, 0]);
  check("a tense day too hard for 'in imagination' still has two plain lines or more", QUOTES.filter((q) => q.lead && q.needs.includes("steady") && q.only !== "mild").length >= 2);
  {
    // The first need of each kind of check-up, over sixty days: every unseen lead ahead of every other unseen line.
    const days = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2027, 0, i + 1)).toISOString().slice(0, 10));
    const checks = [up({ goal: 0 }), up({ goal: 1 }), up({ valence: 2, goal: 4 }), up({ valence: 2 }), up({ stress: 4 }), up({ valence: -4, energy: 2, stress: 4 }), up({ valence: -3, energy: -3 }), up({ life: 0 }), up({ life: 0, stress: 4 })];
    const late = checks.flatMap((x) => days.filter((d) => {
      const list = Q.quotesFor(all, x, d, NOW).filter((m, _, l) => m.need === l[0].need).map((m) => m.quote);
      const n = list.filter((q) => q.lead).length;
      return n < 2 || !list.slice(0, n).every((q) => q.lead);
    }).map((d) => `${Q.needsOf(x)[0]} ${d}`));
    eq("the first check-up ever is answered with a plain line, whatever the day", late, []);
    check("…not always the same one", checks.every((x) => new Set(days.map((d) => Q.quotesFor(all, x, d, NOW)[0].quote.key)).size > 1));
  }
  const mark = (key: string, over: Partial<Q.QuoteMark>): Q.QuoteMark => ({ key, text: null, author: null, needs: [], kept: false, hiddenAt: null, seenAt: null, ...over });
  const persist = QUOTES.filter((q) => q.needs.includes("persist")).length;
  const shown = Q.quotesFor(Q.quoteViews(QUOTES, [mark(first[0], { seenAt: new Date() })]), c, DAY, NOW).map((x) => x.quote.key);
  // Changed on 2027-01-01: one seen in the last 14 days waits behind the next moment's lines too.
  eq("one just shown goes to the very back, behind the unseen ones of the next moments too, and stays in the list", shown.indexOf(first[0]), first.length - 1);
  check("one hidden is never offered", !Q.quotesFor(Q.quoteViews(QUOTES, [mark(first[0], { hiddenAt: new Date() })]), c, DAY, NOW).some((x) => x.quote.key === first[0]));
  const own = Q.quoteViews(QUOTES, [mark("own:1", { text: "Mine.", needs: ["persist", "nonsense"], kept: true })]);
  check("one of the user's own is offered in its moments, and an unknown moment is dropped", own[0].own && own[0].kept && JSON.stringify(own[0].needs) === '["persist"]' && Q.quotesFor(own, c, DAY, NOW).slice(0, persist + 1).some((x) => x.quote.key === "own:1"));
  eq("thirty days of the same answer show every fitting quote before one comes back", (() => {
    const marks: Q.QuoteMark[] = [];
    const got: string[] = [];
    for (let i = 0; i < persist; i++) {
      const key = Q.quotesFor(Q.quoteViews(QUOTES, marks), c, `2027-02-${String(i + 1).padStart(2, "0")}`, new Date(Date.UTC(2027, 1, i + 1)))[0].quote.key;
      got.push(key);
      marks.push(mark(key, { seenAt: new Date(Date.UTC(2027, 1, i + 1)) }));
    }
    return new Set(got).size;
  })(), persist);

  // Seen decides before plain does: a lead already shown waits behind every line that was not.
  const plain = first.filter((k) => QUOTES.find((q) => q.key === k)?.lead && QUOTES.find((q) => q.key === k)?.needs.includes("persist"));
  eq("a plain line already shown waits behind the ones never shown", Q.quotesFor(Q.quoteViews(QUOTES, plain.map((k) => mark(k, { seenAt: new Date("2026-12-01T00:00:00Z") }))), c, DAY, NOW).slice(0, persist - plain.length).some((x) => x.quote.lead), false);

  // A line kept or added comes back: on top of the first need, a week after it was last seen, one at a time.
  const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
  const keys = (marks: Q.QuoteMark[], check: Q.CheckUp = c) => Q.quotesFor(Q.quoteViews(QUOTES, marks), check, DAY, NOW).map((x) => x.quote.key);
  const [a, b] = first;
  const back = keys([mark(a, { kept: true, seenAt: ago(7) })]);
  eq("a kept line last seen 7 days ago is on top again, and the rest keep their order", [back[0], back.slice(1)], [a, first.filter((k) => k !== a)]);
  eq("…not a day sooner (it was seen within 14 days, so it is last of all), and not one that was only shown (60 days ago: last of its moment)", [keys([mark(a, { kept: true, seenAt: ago(6.9) })]).indexOf(a), keys([mark(a, { seenAt: ago(60) })]).indexOf(a)], [first.length - 1, persist - 1]);
  eq("…of two that are due the one seen longest ago, and only that one", (() => {
    const both = keys([mark(a, { kept: true, seenAt: ago(8) }), mark(b, { kept: true, seenAt: ago(20) })]);
    return [both[0], both.indexOf(a)];
  })(), [b, first.length - 1]);
  eq("14 days to the hour: it rests until then, and is back in its moment after", [13.9, 14].map((d) => keys([mark(a, { seenAt: ago(d) })]).indexOf(a)), [first.length - 1, persist - 1]);
  {
    // Life really hard, checked every day: the hope lines, then the comforting ones, and nothing twice within 14 days.
    const hard = up({ valence: -3, life: 0 });
    const marks = new Map<string, Date>();
    const got: string[] = [];
    let soon = 0;
    for (let i = 0; i < 40; i++) {
      const at = new Date(NOW.getTime() + i * 86_400_000);
      const top = Q.quotesFor(Q.quoteViews(QUOTES, [...marks].map(([key, seenAt]) => mark(key, { seenAt }))), hard, at.toISOString().slice(0, 10), at)[0].quote.key;
      const was = marks.get(top);
      if (was && at.getTime() - was.getTime() < 14 * 86_400_000) soon++;
      marks.set(top, at);
      got.push(top);
    }
    const hope = QUOTES.filter((q) => q.needs.includes("hope") && q.only !== "able").length;
    eq("forty really hard days in a row: no line twice within 14 days, the hope lines first", [soon, new Set(got.slice(0, 14)).size, got.slice(0, hope).every((k) => QUOTES.find((q) => q.key === k)!.needs.includes("hope"))], [0, 14, true]);
  }
  eq("when every fitting line was seen this fortnight, the first moment's comes first, the one unseen longest", (() => {
    const marks = first.map((key, i) => mark(key, { seenAt: ago(1 + (first.length - i) / 10) }));
    return keys(marks)[0];
  })(), first[0]);
  eq("…and none within 2 days of another the user chose, whatever it was for", [1.9, 2].map((d) => keys([mark(a, { kept: true, seenAt: ago(9) }), mark("own:2", { text: "Mine.", needs: ["savour"], kept: true, seenAt: ago(d) })])[0] === a), [false, true]);
  eq("one of the user's own comes up first when it was never shown", keys([mark("own:1", { text: "Mine.", needs: ["persist"], kept: true })])[0], "own:1");
  eq("only the first need brings one back", keys([mark("own:1", { text: "Mine.", needs: ["begin"], kept: true, seenAt: ago(30) })]).indexOf("own:1") > persist - 1, true);
  const lowDay = keys([mark("b:epictetus-1", { kept: true, seenAt: ago(30) })], up({ valence: -4, energy: 2, stress: 4 }));
  check("a kept line that would jar on a very low day stays away, and one hidden too", !lowDay.includes("b:epictetus-1") && !keys([mark(a, { kept: true, hiddenAt: NOW, seenAt: ago(30) })]).includes(a));

  // 17:30 on 30 December in UTC is 04:30 on the 31st in Sydney; 16:30 is 03:30, still the 30th's life day.
  const at = (iso: string) => new Date(iso);
  eq(
    "each life day's quote is the last one shown on it, across the 04:00 turn; one hidden since is not said",
    Object.entries(Q.quoteDaysOf(Q.quoteViews(QUOTES, [mark(a, { seenAt: at("2026-12-30T16:30:00Z") }), mark(b, { seenAt: at("2026-12-30T17:30:00Z") }), mark("own:3", { text: "Mine.", seenAt: at("2026-12-30T20:00:00Z") }), mark(first[2], { seenAt: at("2026-12-28T01:00:00Z"), hiddenAt: NOW })]))).map(([day, q]) => [day, q.text]),
    [["2026-12-30", QUOTES.find((q) => q.key === a)!.text], ["2026-12-31", "Mine."]]
  );

  const last = (marks: Q.QuoteMark[]) => Q.lastShownOf(Q.quoteViews(QUOTES, marks))?.key ?? null;
  eq("the last one shown is the newest seen, the user's own too; none before the first, and none once it was hidden", [last([]), last([mark(a, { seenAt: ago(2) }), mark(b, { seenAt: ago(1) })]), last([mark(a, { seenAt: ago(2) }), mark("own:1", { text: "Mine.", seenAt: ago(1) })]), last([mark(a, { seenAt: ago(2) }), mark(b, { seenAt: ago(1), hiddenAt: NOW })])], [null, b, "own:1", null]);
}

// ── The answer ──
{
  const a = Q.answerOf(all, up({ goal: 0 }), DAY, false, NOW);
  check("up to 12 quotes, each with its line", a?.kind === "quotes" && a.quotes.length === Q.ANSWER_MAX && a.quotes[0].when === Q.NEED_LINE.persist);
  eq("a heavy week: people to talk to, no quote", Q.answerOf(all, up({ valence: 4, goal: 4 }), DAY, true, NOW), { kind: "support" });
  eq("everything hidden: nothing, not a crash", Q.answerOf(all.map((q) => ({ ...q, hidden: true })), up(), DAY, false, NOW), null);
  const low = (day: string): MoodCheckView => ({ id: day, day, at: `${day}T01:00:00.000Z`, valence: -4, energy: -3, stress: 4, life: 0, goal: 0, word: null, tags: [], trigger: "self", via: "today" });
  check("mind.ts still calls a run of very low days heavy, and one alone not", lowPatternOf([low("2026-12-31"), low("2026-12-30"), low("2026-12-29"), low("2026-12-28"), low("2026-12-27")], DAY, null).show && !lowPatternOf([low("2026-12-31")], DAY, null).show);
  check("the contacts carry their numbers", SAFETY.lifeline.tel === "131114");
}

// ── Adding one ──
{
  const ok = (r: ReturnType<typeof Q.cleanQuote>) => (r.ok ? r.value : r.error);
  eq("a pasted quote is tidied: its marks, its dash, its spaces; line breaks stay", ok(Q.cleanQuote({ text: " “Two  roads\n  diverged.” ", author: "— Robert Frost ", needs: ["begin", "x"] })), { text: "Two roads\ndiverged.", author: "Robert Frost", needs: ["begin"] });
  eq("each thing missing or too long says so", [{ text: "" }, { text: "a" }, { text: "a".repeat(401), needs: ["hope"] }, { text: "a", author: "b".repeat(81), needs: ["hope"] }, null].map((r) => ok(Q.cleanQuote(r))), ["Write the quote first.", "Pick at least one moment it is for.", "Keep the quote under 400 characters.", "Keep the name under 80 characters.", "Write the quote first."]);
}

// ── Where it is used ──
{
  const server = code(read("src/lib/quotes-server.ts"));
  const pure = code(read("src/lib/quotes.ts"));
  const actions = code(read("src/app/actions/quotes.ts"));
  const now = code(read("src/components/now/NowScreen.tsx"));
  check("no model and no economy anywhere near it", ![server, pure, actions].some((s) => /gemini|generateContent|xpEvent|life-server|mall|credits|streak|push/i.test(s)));
  check("a quote's words never reach a log line", !/console\.\w+\([^)]*(text|author)/.test(server));
  check("every write is held to the user", (server.match(/prisma\.quote\.\w+\(/g) ?? []).length === (server.match(/where: \{ (?:userId[,_ ])/g) ?? []).length, `${(server.match(/prisma\.quote\.\w+\(/g) ?? []).length} / ${(server.match(/where: \{ (?:userId[,_ ])/g) ?? []).length}`);
  check("only an own quote can be removed", /if \(typeof key !== "string" \|\| !key\.startsWith\(OWN_PREFIX\)\) return/.test(server));
  check("the check-up saves first, and a refused save answers no quote", /const saved = await logCheck\(input, opts\);\s*if \(!saved\.ok\) return saved;/.test(actions));
  check("…a saved one answers with the row as it was stored, and a fault while picking the quote costs only the quote", /const answer = await answerCheck\([^;]*\)\.catch\(\(\) => null\);\s*return \{ ok: true, value: \{ \.\.\.saved\.value, answer \} \};/.test(actions));
  check("the answer is picked at the save's own clock (a kept line's week is counted from it)", /answerOf\(all, check, todayKey\(now\), view\.low\.show, now\)/.test(server) && !/new Date\(\)|Date\.now/.test(pure));
  {
    const hook = code(read("src/components/mind/use-check-reply.ts"));
    check("the check-in sheet's quote: a keep that didn't save goes back and says why; Another counts as shown and takes the focus; the user's own has no Keep it", /if \(r\.ok \|\| deed === "seen"\) return;\s*setKept\(\(k\) => \(\{ \.\.\.k, \[key\]: deed !== "keep" \}\)\);\s*say\(r\.error, true\);/.test(hook) && /setAt\(to\);\s*say\(""\);\s*void send\("seen", quotes\[to\]\.key\);/.test(hook) && /if \(was\.current !== at\) stage\.current\?\.focus\(/.test(hook) && /keep: quote\.own\s*\? null/.test(hook));
    const page = read("src/components/quotes/QuotesPage.tsx");
    check("the quotes page starts with the last one shown, and its empty line says what keeping does", page.indexOf("Last one you got</h2>") > 0 && page.indexOf("Last one you got</h2>") < page.indexOf("<h2>Kept</h2>") && /\{last && \(/.test(page) && page.includes("Nothing yet. Tap Keep on a line you like and it comes back on a day it fits.") && />\s*\{q\.kept \? "Don’t keep" : "Keep"\}/.test(page));
  }
  check("Now: a retry of the same check-up is the same row, and an answer after Next doesn't come up", /checkUp\(\{ \.\.\.cell, stress, life, goal, [^;]*clientId[^;]*\}, REFRESH\)/.test(now) && /setReply\(\(was\) => \(was === "wait" && res\.ok \? res\.value\.answer : null\)\)/.test(now));
  check("Now: a failed save keeps the answers for one more tap, and only a saved one or an Undo lets them go", (now.match(/setTold\(NOTHING_TOLD\)/g) ?? []).length === 2 && /setMoodDone\(false\);\s*setCurrentId\("mood"\);\s*say\(res\.error\);/.test(now));
  {
    const saves = code(read("src/components/now/now-saves.ts"));
    const box = code(read("src/lib/now-box.ts"));
    check("the box: a line about wanting to die is refused before any check-in, so it never gets a quote", /case "mood": \{[\s\S]{0,260}if \(needsPeople\(t\)\) return no\(/.test(box) && /^[\s\S]*?export async function saveBox\([^)]*\)[^{]*\{\s*if \(r\.bad\) return no\(r\.will\);/.test(saves) && (saves.match(/checkUp\(/g) ?? []).length === 1);
  }
  check("the quotes page says when the user's own couldn't be read, never 'nothing yet'", /failed \? <QuotesFailed line=\{failed\} \/>/.test(read("src/app/train/mind/quotes/page.tsx")));
  {
    const page = code(read("src/app/train/mind/quotes/page.tsx"));
    check("the quotes page left open past 04:00 asks for the new day, so 'Today' is never yesterday's quote: it watches the day its words are read against", /const today = todayKey\(\);/.test(page) && /<Add today=\{today\} \/>/.test(read("src/components/quotes/QuotesPage.tsx")) && /useDayTurn\(today, saving \|\| text !== "" \|\| author !== "" \|\| needs\.length > 0\);/.test(read("src/components/quotes/QuotesPage.tsx")) && /<QuotesPage quotes=\{quotes\} today=\{today\} \/>/.test(page));
  }
  {
    const page = code(read("src/components/quotes/QuotesPage.tsx"));
    check("a quote of the user's own about wanting to die brings up people to talk to, under the words, which stay", /\{\(needsPeople\(text\) \|\| needsPeople\(author\)\) && <People \/>\}/.test(page) && page.indexOf('className="qt-area"') < page.indexOf("<People />"));
  }
  check("removing an own quote asks first", /Remove it for good/.test(read("src/components/quotes/QuotesPage.tsx")));
}

console.log(`\nquotes-check: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
