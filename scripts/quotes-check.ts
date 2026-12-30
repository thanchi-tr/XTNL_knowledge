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
import { SAFETY, lowPatternOf, type MoodCheckView } from "../src/lib/mind";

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
const up = (over: Partial<Q.CheckUp> = {}): Q.CheckUp => ({ valence: 0, energy: 0, stress: null, life: null, goal: null, ...over });

// ── The library ──
eq("66 quotes, each key once", [QUOTES.length, new Set(QUOTES.map((q) => q.key)).size], [66, 66]);
check("no two say the same words", new Set(QUOTES.map((q) => q.text.toLowerCase().replace(/[^a-z]/g, ""))).size === QUOTES.length);
check("each has a stable key, words, who said it, where, and a moment", QUOTES.every((q) => /^b:[a-z-]+-\d+$/.test(q.key) && q.text.trim() === q.text && q.text.length > 0 && q.text.length <= Q.QUOTE_MAX && !!q.author && !!q.source && q.needs.length > 0 && q.needs.every(Q.isNeed)), QUOTES.filter((q) => !/^b:[a-z-]+-\d+$/.test(q.key) || !q.author || !q.source).map((q) => q.key).join(", "));
eq("every moment has at least 8 to go round", Q.NEEDS.filter((n) => QUOTES.filter((q) => q.needs.includes(n)).length < 8), []);

// ── Every possible check-up: 81 moods, 6 stress, 6 life, 6 goal answers (none counted) ──
const all = Q.quoteViews(QUOTES, []);
const mild3 = () => ["b:aurelius-1", "b:epictetus-1", "b:seneca-1"];
const SOFT: readonly Q.Need[] = ["steady", "comfort", "hope"];
const LEVELS = [null, 0, 1, 2, 3, 4];
{
  let empty = 0, pushed = 0, twice = 0, wrongNeed = 0, n = 0;
  const seen = new Set<string>();
  for (let v = -4; v <= 4; v++) for (let e = -4; e <= 4; e++) for (const stress of LEVELS) for (const life of LEVELS) for (const goal of LEVELS) {
    const c = { valence: v, energy: e, stress, life, goal };
    const needs = Q.needsOf(c);
    n++;
    if (needs.length === 0) empty++;
    if (new Set(needs).size !== needs.length) twice++;
    if ((v < 0 || (v === 0 && e <= -2) || (stress ?? 0) >= 3 || (life ?? 2) <= 1) && needs.some((x) => !SOFT.includes(x))) pushed++;
    const key = JSON.stringify(needs);
    if (seen.has(key)) continue;
    seen.add(key);
    const list = Q.quotesFor(all, c, DAY);
    if (list.length < 8 || new Set(list.map((x) => x.quote.key)).size !== list.length) empty++;
    if (list.some((x) => !x.quote.needs.includes(x.need)) || list[0]?.need !== needs[0]) wrongNeed++;
  }
  eq(`each of ${n} check-ups gets a quote, no moment twice, each quote fits its line, the first need first`, [empty, twice, wrongNeed], [0, 0, 0]);
  eq("a tense, low or hard moment is never answered with a push, whatever the goal answer", pushed, 0);
}
eq("stuck on the goal on an ordinary day: keep going, then a first step", Q.needsOf(up({ valence: 1, goal: 0 })), ["persist", "begin", "hope"]);
eq("unsure: a first step", Q.needsOf(up({ goal: 1 }))[0], "begin");
eq("moving, on a good day: drive", Q.needsOf(up({ valence: 2, goal: 4 }))[0], "drive");
eq("tired: comfort; tense: steady; life hard with an even mood: hope", [up({ valence: -3, energy: -3 }), up({ stress: 4 }), up({ life: 0 })].map((c) => Q.needsOf(c)[0]), ["comfort", "steady", "hope"]);

eq("very low, or life is hard: never told it is only their judgement; sleep only when energy is low", (() => {
  const keys = (c: Q.CheckUp) => Q.quotesFor(all, c, DAY).map((x) => x.quote.key);
  const mild = ["b:aurelius-1", "b:epictetus-1", "b:seneca-1"];
  return [mild.filter((k) => keys(up({ valence: -4, energy: 2, stress: 4 })).includes(k)), mild.filter((k) => keys(up({ life: 0, stress: 4 })).includes(k)), mild.filter((k) => keys(up({ stress: 3, valence: 1 })).includes(k)), keys(up({ valence: -4 })).includes("b:young-1"), keys(up({ valence: -2, energy: -3 })).includes("b:young-1")];
})(), [[], [], mild3(), false, true]);
eq("a little low, or worn out, and stuck: comfort first, never keep going", [up({ valence: -1, energy: -4, goal: 0 }), up({ valence: 0, energy: -4, goal: 4 })].map((c) => Q.needsOf(c)[0]), ["comfort", "comfort"]);

// ── Order, keeping and hiding ──
{
  const c = up({ goal: 0 });
  const first = Q.quotesFor(all, c, DAY).map((x) => x.quote.key);
  eq("the same check-up on the same day gives the same order", Q.quotesFor(all, c, DAY).map((x) => x.quote.key), first);
  check("another day starts elsewhere", new Set(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"].map((d) => Q.quotesFor(all, c, d)[0].quote.key)).size > 1);
  const mark = (key: string, over: Partial<Q.QuoteMark>): Q.QuoteMark => ({ key, text: null, author: null, needs: [], kept: false, hiddenAt: null, seenAt: null, ...over });
  const persist = QUOTES.filter((q) => q.needs.includes("persist")).length;
  const shown = Q.quotesFor(Q.quoteViews(QUOTES, [mark(first[0], { seenAt: new Date() })]), c, DAY).map((x) => x.quote.key);
  eq("one just shown goes to the back of its moment, and stays in it", shown.indexOf(first[0]), persist - 1);
  check("one hidden is never offered", !Q.quotesFor(Q.quoteViews(QUOTES, [mark(first[0], { hiddenAt: new Date() })]), c, DAY).some((x) => x.quote.key === first[0]));
  const own = Q.quoteViews(QUOTES, [mark("own:1", { text: "Mine.", needs: ["persist", "nonsense"], kept: true })]);
  check("one of the user's own is offered in its moments, and an unknown moment is dropped", own[0].own && own[0].kept && JSON.stringify(own[0].needs) === '["persist"]' && Q.quotesFor(own, c, DAY).slice(0, persist + 1).some((x) => x.quote.key === "own:1"));
  eq("thirty days of the same answer show every fitting quote before one comes back", (() => {
    const marks: Q.QuoteMark[] = [];
    const got: string[] = [];
    for (let i = 0; i < persist; i++) {
      const key = Q.quotesFor(Q.quoteViews(QUOTES, marks), c, `2027-02-${String(i + 1).padStart(2, "0")}`)[0].quote.key;
      got.push(key);
      marks.push(mark(key, { seenAt: new Date(Date.UTC(2027, 1, i + 1)) }));
    }
    return new Set(got).size;
  })(), persist);
}

// ── The answer ──
{
  const a = Q.answerOf(all, up({ goal: 0 }), DAY, false);
  check("up to 12 quotes, each with its line", a?.kind === "quotes" && a.quotes.length === Q.ANSWER_MAX && a.quotes[0].when === Q.NEED_LINE.persist);
  eq("a heavy week: people to talk to, no quote", Q.answerOf(all, up({ valence: 4, goal: 4 }), DAY, true), { kind: "support" });
  eq("everything hidden: nothing, not a crash", Q.answerOf(all.map((q) => ({ ...q, hidden: true })), up(), DAY, false), null);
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
  check("Now: a retry of the same check-up is the same row, and an answer after Next doesn't come up", /checkUp\(\{ \.\.\.cell, stress, life, goal, [^;]*clientId[^;]*\}, REFRESH\)/.test(now) && /setReply\(\(was\) => \(was === "wait" && res\.ok \? res\.value\.answer : null\)\)/.test(now));
  check("Now: a failed save keeps the answers for one more tap, and only a saved one or an Undo lets them go", (now.match(/setTold\(NOTHING_TOLD\)/g) ?? []).length === 2 && /setMoodDone\(false\);\s*setCurrentId\("mood"\);\s*say\(res\.error\);/.test(now));
  check("the quotes page says when the user's own couldn't be read, never 'nothing yet'", /failed \? <QuotesFailed line=\{failed\} \/>/.test(read("src/app/train/mind/quotes/page.tsx")));
  check("removing an own quote asks first", /Remove it for good/.test(read("src/components/quotes/QuotesPage.tsx")));
}

console.log(`\nquotes-check: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
