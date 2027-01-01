/**
 * The one level (reward spec 3.1, 3.7): level.ts's arithmetic, what level-server.ts counts, and that nothing earned
 * is taken for being away. No database: the one query is stubbed.
 *
 *   npx tsx scripts/level-check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CARD_DAY_MAX, CARD_XP, OLD_CARD_SHARE, cardPaid, dayXp, levelOf, levelStart, levelsAt, picksOf, recallXpOf, skyIndexOf, skyStrengthOf, totalXp, xpToGo } from "../src/lib/level";
import { loadLevel, readLevelXp } from "../src/lib/level-server";
import { needOf } from "../src/lib/days";
import { lastSeenBefore } from "../src/lib/review-facts";
import { baseIntervalDays, easeAfterLapse, payShareOf, riseBaseIntervalDays, riseEase, riseStep } from "../src/lib/xp";
import { MASTERY_DECAY_RULE, MASTERY_IDLE_DECAY, decayStaleMastery, loadNextDecayDay } from "../src/lib/mastery";
import { MOMENTUM, STEADY_FREEZE_EVERY } from "../src/lib/momentum";
import { dateColumn } from "../src/lib/life-day";
import { prisma } from "../src/lib/prisma";
import { SKY_LADDER } from "../src/lib/sky";
import { TITLE_BANDS } from "../src/lib/titles";
import { titleDistance } from "../src/components/home/sheet-math";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)} is not ${JSON.stringify(want)}`);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// ── the curve ───────────────────────────────────────────────────────────────
eq("level n starts at 5n²", [1, 2, 3, 5, 10].map(levelStart), [5, 20, 45, 125, 500]);
eq("the level at 0, 4.9, 5, 20, 45, 125 and 500 XP", [0, 4.9, 5, 20, 45, 125, 500].map((xp) => levelOf(xp).level), [0, 0, 1, 2, 3, 5, 10]);
check("one XP short is the level before", [20, 45, 125, 500].every((xp) => levelOf(xp - 1).level === levelOf(xp).level - 1));
eq("the view: 100 XP is level 4, 20 of the 45 to level 5", levelOf(100), { xp: 100, level: 4, progress: 20 / 45, startXp: 80, nextXp: 125 });
eq("the next level is 5(2n + 1) XP away", [0, 1, 4, 20].map((n) => levelStart(n + 1) - levelStart(n)), [5, 15, 45, 205]);
check("a sum of tenths that lands on a start is on that level", levelOf(Array.from({ length: 1250 }, () => 0.1).reduce((a, b) => a + b, 0)).level === 5);
check("progress stays in 0 to 1, and level + progress never crosses the level", (() => {
  for (let xp = 0; xp < 3000; xp += 0.37) {
    const v = levelOf(xp);
    if (v.progress < 0 || v.progress > 1 || xp < v.startXp - 1e-6 || xp > v.nextXp) return false;
    if (Math.floor(levelsAt(v) + 1e-9) !== v.level) return false;
  }
  return true;
})());
eq("nonsense reads as nothing done", [levelOf(-50).xp, levelOf(NaN).level, levelOf(Infinity).level], [0, 0, 0]);
eq("XP to go: whole, and never 0", [xpToGo(levelOf(100)), xpToGo(levelOf(124.96)), xpToGo(levelOf(80))], [25, 1, 45]);

// ── one day ─────────────────────────────────────────────────────────────────
eq("cards from before the prices count half their points, at most 60 a day", [OLD_CARD_SHARE, CARD_DAY_MAX, dayXp(0, 24), dayXp(0, 120), dayXp(0, 5000), dayXp(18, 24)], [0.5, 60, 12, 60, 60, 30]);
eq("a day below 0 is 0: a debt or an undo never reaches another day", [dayXp(-12, 0), dayXp(-12, 24), dayXp(18, -9)], [0, 12, 18]);
eq("the cap is a day's, not the total's", totalXp([{ track: 0, cards: 5000 }, { track: 0, cards: 5000 }]), 120);
check("an undo takes back exactly its row", (() => {
  const before = [{ track: 40, cards: 0 }, { track: 9, cards: 10 }];
  const ticked = [before[0], { track: 27, cards: 10 }];
  const undone = [before[0], { track: 27 - 18, cards: 10 }];
  return near(totalXp(ticked) - totalXp(before), 18) && totalXp(undone) === totalXp(before);
})());
check("a day with nothing done takes nothing", totalXp([{ track: 40, cards: 0 }, { track: 0, cards: 0 }]) === totalXp([{ track: 40, cards: 0 }]));

// ── what a card adds ────────────────────────────────────────────────────────
eq("a card: 2 for writing it, at most 20 a day; right 1 that day, 3 later, 4 after 30 days, 1 after a miss", CARD_XP, { write: 2, writeDayMax: 20, sameDay: 1, kept: 3, keptLong: 4, longDays: 30, again: 1 });
check("remembering on a later day pays more than writing, and a month kept the most", CARD_XP.write < CARD_XP.kept && CARD_XP.kept < CARD_XP.keptLong && CARD_XP.sameDay < CARD_XP.write && CARD_XP.again < CARD_XP.kept);
eq("a day of old rows only is what it always was", [dayXp(80, 400), dayXp(20, 10, 0, 0), totalXp([{ track: 80, cards: 400 }, { track: 0, cards: 7 }])], [140, 25, 143.5]);
eq("writing adds at most 20 a day, and remembering has the rest", [dayXp(0, 0, 10), dayXp(0, 0, 20), dayXp(0, 0, 60), dayXp(0, 0, 60, 30), dayXp(5, 0, 4, 9)], [10, 20, 20, 50, 18]);
eq("all cards add at most 60 a day, old rows and new ones together", [dayXp(0, 0, 20, 40), dayXp(0, 0, 60, 500), dayXp(7, 40, 10, 9), dayXp(7, 100, 20, 30)], [60, 60, 46, 67]);
check("a new row never lowers a day, whatever the day holds", (() => {
  for (const old of [0, 3, 90, 119, 500]) for (let w = 0; w <= 30; w += 2) for (let r = 0; r <= 70; r += 1) {
    const now = dayXp(12, old, w, r);
    if (now < dayXp(12, old) || dayXp(12, old, w + CARD_XP.write, r) < now || dayXp(12, old, w, r + CARD_XP.again) < now) return false;
  }
  return true;
})());
eq("two new cards and one of them right is Level 1", levelOf(dayXp(0, 0, 2 * CARD_XP.write, CARD_XP.sameDay)).level, 1);
eq("its price goes on the row as it was", cardPaid(3), { receipt: { v: "card-pay/1", levelXp: 3 } });
{
  // Sydney is UTC+11 in January: 04:00 there is 17:00 UTC the day before.
  const at = (day: string, time: string) => new Date(`${day}T${time}:00+11:00`);
  const right = (now: Date, over: object = {}) => recallXpOf({ share: 1, writtenAt: at("2027-01-05", "12:00"), lastDay: null, now, ...over });
  const rows: [string, number, number][] = [
    ["right the day it was written", right(at("2027-01-05", "21:00")), 1],
    ["written at 03:50, right at 04:10: one sitting", right(at("2027-01-06", "04:10"), { writtenAt: at("2027-01-06", "03:50") }), 1],
    ["…and right that evening: another day", right(at("2027-01-06", "20:00"), { writtenAt: at("2027-01-06", "03:50") }), 3],
    ["right the next day", right(at("2027-01-06", "12:00")), 3],
    ["29 days after it was written", right(at("2027-02-03", "12:00")), 3],
    ["30 days after it was written, never seen since", right(at("2027-02-04", "12:00")), 4],
    ["last seen 29 days ago", right(at("2027-03-31", "12:00"), { lastDay: "2027-03-02" }), 3],
    ["last seen 30 days ago", right(at("2027-04-01", "12:00"), { lastDay: "2027-03-02" }), 4],
    ["the last day it was seen is not known: the month is not claimed", right(at("2027-04-01", "12:00"), { lastDay: undefined }), 3],
    ["relearned after a miss", right(at("2027-04-01", "12:00"), { share: payShareOf("relearned") }), 1],
    ["still recovering from one", right(at("2027-04-01", "12:00"), { share: payShareOf("recover") }), 1],
    ["sent late, as if before it was written", right(at("2027-01-05", "11:00")), 1],
  ];
  for (const [name, got, want] of rows) eq(`a right answer, ${name}: ${want}`, got, want);
  check("rising, holding, late or at the top: a clean recall is paid the same", (["up", "confirm", "late", "top"] as const).every((k) => payShareOf(k) === 1));
  const seen = [{ source: "IDEA_CREATE", detail: null, day: "2027-01-01" }, { source: "REVIEW", detail: "advanced", day: "2027-01-03" }, { source: "REVIEW", detail: "strike · L2", day: "2027-01-09" }, { source: "REVIEW", detail: "retry · L2", day: "2027-01-20" }];
  eq("the last day a card was seen: right or not, before today, never the day it was written", [lastSeenBefore(seen, "2027-01-20"), lastSeenBefore(seen, "2027-01-09"), lastSeenBefore(seen, "2027-01-03"), lastSeenBefore([], "2027-01-03")], ["2027-01-09", "2027-01-03", null, null]);
}
{
  // A card due today, until it would next come back had it been remembered: missing it on purpose never pays more.
  const run = (level: number, miss: boolean, until: number | null) => {
    let [L, streak, ease, day, last, xp] = [level, 0, 1, 0, -Math.round(baseIntervalDays(level)), 0];
    for (let n = 0; ; n++) {
      const missed = miss && n === 0;
      if (missed) ease = easeAfterLapse(L, ease);
      const step = riseStep(L, streak, missed, { ease });
      ease = riseEase(step, ease);
      const share = payShareOf(step.kind);
      xp += share < 1 ? CARD_XP.again : day - last >= CARD_XP.longDays ? CARD_XP.keptLong : CARD_XP.kept;
      [L, streak, last] = [step.levelAfter, step.cleanStreak, day];
      day += Math.max(1, Math.round(riseBaseIntervalDays(step, 1, ease)));
      if (until === null ? n === 1 : day > until) return { xp, last };
    }
  };
  const table = Array.from({ length: 15 }, (_, i) => { const kept = run(i + 1, false, null); return [kept.xp, run(i + 1, true, kept.last).xp]; });
  check("a card missed on purpose never adds more than one remembered, at levels 1 to 15", table.every(([kept, missed]) => kept > missed), JSON.stringify(table));
}

// ── picks and skies ─────────────────────────────────────────────────────────
eq("a free emblem every fifth level", [0, 4, 5, 9, 10, 46].map(picksOf), [0, 0, 1, 1, 2, 9]);
eq("a new sky every fifth level, the last from 70", [0, 5, 10, 25, 45, 65, 70, 200].map((l) => SKY_LADDER[skyIndexOf(l)].name), ["Neon Grid", "Datastream", "Orbital", "Skyfall", "Cathedral", "Monolith", "First Light", "First Light"]);
check("a sky thickens from 0.15 to 0.55, starts thin again with the next, and stays full past the last", near(skyStrengthOf(5, 0), 0.15) && near(skyStrengthOf(7, 0.5), 0.35) && near(skyStrengthOf(9, 1), 0.55) && near(skyStrengthOf(10, 0), 0.15) && near(skyStrengthOf(120, 0), 0.55));

// ── titles read the level ───────────────────────────────────────────────────
eq("titles keep their levels", TITLE_BANDS.map((b) => b.min), [0, 3, 6, 10, 15, 21, 28, 36, 46, 57, 70, 85]);
{
  const d = titleDistance(levelsAt(levelOf(100)));
  check("100 XP: Apprentice, Student at 6, two levels to go", d.current === "Apprentice" && d.next === "Student" && d.nextAt === 6 && d.levelsToGo === 2 && near(d.fraction, (1 + 20 / 45) / 3), JSON.stringify(d));
}

// ── what is counted, and what is never taken ────────────────────────────────
async function server() {
  const db = prisma as unknown as Record<string, unknown>;
  const real = db.$queryRaw;
  let sql = "";
  let values: unknown[] = [];
  let reads = 0;
  db.$queryRaw = async (q: TemplateStringsArray, ...v: unknown[]) => {
    reads += 1;
    sql = q.join("?");
    values = v;
    return days;
  };
  const before = [{ day: dateColumn("2026-12-30"), track: 80, cards: 400 }, { day: dateColumn("2026-12-31"), track: -6, cards: 0 }, { day: dateColumn("2027-01-01"), track: 20, cards: 10 }];
  let days: object[] = before.map((d) => ({ ...d, written: 0, recalled: 0 }));
  try {
    eq("the XP total: 80 + 60, nothing, 20 + 5", await readLevelXp("u1", new Date("2027-01-01T01:00:00.000Z")), 165);
    check("one query, a row a life day, from the day life began to count", reads === 1 && /GROUP BY "day"/.test(sql) && /"day" >= \?::date/.test(sql) && values[0] === "u1" && values[1] === "2026-10-01", `${sql} ${JSON.stringify(values)}`);
    check("TRACK rows count whatever wrote them; of the cards only answers and new cards, so FORGET is left out", /FILTER \(WHERE "sink" = 'TRACK'\)/.test(sql) && /"sink" = 'DOMAIN' AND "source" IN \('REVIEW', 'IDEA_CREATE'\)/.test(sql) && !/FORGET/.test(sql));
    check(
      "a row with a price of its own counts that price, writing and remembering apart; one without keeps the old rule, and no row is in both",
      /SUM\("xp"\) FILTER \(WHERE "sink" = 'DOMAIN' AND "source" IN \('REVIEW', 'IDEA_CREATE'\) AND \("receipt"->>'levelXp'\) IS NULL\), 0\)::float8 AS "cards"/.test(sql) &&
        /SUM\(\("receipt"->>'levelXp'\)::float8\) FILTER \(WHERE "sink" = 'DOMAIN' AND "source" = 'IDEA_CREATE'\), 0\)::float8 AS "written"/.test(sql) &&
        /SUM\(\("receipt"->>'levelXp'\)::float8\) FILTER \(WHERE "sink" = 'DOMAIN' AND "source" = 'REVIEW'\), 0\)::float8 AS "recalled"/.test(sql),
      sql
    );
    // The day the prices came: old rows and new ones on one day.
    const plain = days;
    days = [...before.slice(0, 2), { ...before[2], written: 24, recalled: 9 }];
    eq("the day both kinds of row are on: 20 + 5 + 20 + 9, and the days before it as they were", await readLevelXp("u1", new Date("2027-01-01T01:00:00.000Z")), 140 + 54);
    days = plain;
    reads = 0;
    eq("before life counts there is no level and no read", [await readLevelXp("u1", new Date("2026-09-20T01:00:00.000Z")), reads], [0, 0]);
    const on = new Date("2027-01-01T01:00:00.000Z");
    const view = await loadLevel("u1", on);
    await loadLevel("u1", on);
    check("the screens' read is cached", view.level === 5 && view.xp === 165 && reads === 1, `${view.level} ${reads}`);
    eq("the day's own part comes with it: its deeds, and half of its cards", [view.today, levelOf(165).today, (await loadLevel("u1", new Date("2027-01-02T01:00:00.000Z"))).today], [25, undefined, 0]);
  } finally {
    db.$queryRaw = real;
  }
  const src = (p: string) => readFileSync(join(__dirname, "..", p), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  check("it is cached on 'activity', which every ledger write clears", /cached\(`level:\$\{userId\}:\$\{todayKey\(now\)\}`, \["activity"\]/.test(src("src/lib/level-server.ts")));
  check("the shell, the sheet and the stats read this level and no other", ["src/lib/shell-data.ts", "src/app/you/_lib/sheet.ts", "src/app/you/_lib/stats.ts"].every((p) => /loadLevel\(userId\)/.test(src(p)) && !/characterLevel|characterRaw/.test(src(p))));

  // The eight lines (spec 2) are typed as sentences, so their figures are held here to the code that pays.
  const page = src("src/app/today/rules/page.tsx");
  const lines = [
    "Tasks, walks, workouts, cards and milestones add XP. XP fills your level, and a level is never lost for a missed day.",
    "Two of three things open the day's chest: your goal, your body, one task.",
    "3 days with something done is bronze, 5 silver, 6 gold.",
    "Each level gives one skill point. Spend it on a perk.",
    "MP buys emblems. It comes from chests, kept weeks, milestones and cards you master.",
    "Practise the hours, learn the cards, then take the test.",
    "The days with something done. It only goes up.",
    "A rest day covers a missed day by itself, so your week still counts it. You get one for every 10 days (7 with Steady hand), and hold two.",
  ];
  const at = lines.map((l) => page.indexOf(`"${l}"`));
  check("rules #rewards: the eight lines word for word and in order, before the detailed rules", at.every((i, n) => i > (n ? at[n - 1] : 0)) && /<Card id="rewards"/.test(page) && page.indexOf("<RewardRules />") < page.indexOf('title="How a day is judged"'), at.join());
  eq("rules #rewards: their figures are the ones that pay (medals 3, 5, 6; a rest day every 10, 7 with Steady hand; two held)", [needOf(7), MOMENTUM.FREEZE_EVERY, STEADY_FREEZE_EVERY, MOMENTUM.FREEZE_MAX], [{ bronze: 3, silver: 5, gold: 6 }, 10, 7, 2]);
  check("rules: the level's samples come from level.ts, and no older level rule is left", /levelStart\(n\)/.test(page) && /LEVEL_SAMPLES = \[1, 2, 3, 5, 10, 20, 30\]/.test(page) && !/character level|CHARACTER_EXPONENT|LSP_/i.test(page));

  const level = page.slice(page.indexOf('<Card title="Your level"'), page.indexOf('<Card title="Field levels"'));
  check("rules: what a card adds is printed from CARD_XP, each figure of it, and half of its points is said nowhere", [...Object.keys(CARD_XP).map((k) => `{CARD_XP.${k}}`), "{CARD_DAY_MAX}", "XP from before this rule stays as it was."].every((w) => level.includes(w)) && !/half|CARD_SHARE/.test(level), level);
  const said = ["src/components/workspace/SessionComplete.tsx", "src/components/workspace/WorkspaceView.tsx", "src/components/AddIdeaForm.tsx", "src/components/SplitIdea.tsx"].map(src);
  check("…and so is what the recap, Review and the add form say of it; today's focus is said to pay review points", said.slice(0, 3).every((s) => /\{CARD_XP\.(keptLong|kept|write)\}/.test(s) && !/counts toward your level/.test(s)) && said.slice(2).every((s) => /Today's focus, \$\{focus\.fieldName\}, pays ×\$\{formatNumber\(focus\.multiplier, 2\)\} review points\./.test(s)));

  check("unspent MP is kept: the nightly job takes nothing, and reads nothing", !MASTERY_IDLE_DECAY && JSON.stringify(await decayStaleMastery("u1", new Date("2027-06-01T00:10:00.000Z"))) === JSON.stringify({ status: "skipped", why: "off" }));
  check("so no page warns of it, and the rule says it is kept", (await loadNextDecayDay("u1")) === null && MASTERY_DECAY_RULE === "Unspent MP is kept: it never goes down by itself.");
}

server()
  .catch((err) => check("the server half ran", false, String(err)))
  .finally(() => {
    console.log(`\nlevel-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
