/**
 * The one level (reward spec 3.1, 3.7): level.ts's arithmetic, what level-server.ts counts, and that nothing earned
 * is taken for being away. No database: the one query is stubbed.
 *
 *   npx tsx scripts/level-check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CARD_DAY_MAX, CARD_SHARE, dayXp, levelOf, levelStart, levelsAt, picksOf, skyIndexOf, skyStrengthOf, totalXp, xpToGo } from "../src/lib/level";
import { loadLevel, readLevelXp } from "../src/lib/level-server";
import { needOf } from "../src/lib/days";
import { MASTERY_DECAY_RULE, MASTERY_IDLE_DECAY, decayStaleMastery, loadNextDecayDay } from "../src/lib/mastery";
import { MOMENTUM } from "../src/lib/momentum";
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
eq("cards count half, at most 60 a day", [CARD_SHARE, CARD_DAY_MAX, dayXp(0, 24), dayXp(0, 120), dayXp(0, 5000), dayXp(18, 24)], [0.5, 60, 12, 60, 60, 30]);
eq("a day below 0 is 0: a debt or an undo never reaches another day", [dayXp(-12, 0), dayXp(-12, 24), dayXp(18, -9)], [0, 12, 18]);
eq("the cap is a day's, not the total's", totalXp([{ track: 0, cards: 5000 }, { track: 0, cards: 5000 }]), 120);
check("an undo takes back exactly its row", (() => {
  const before = [{ track: 40, cards: 0 }, { track: 9, cards: 10 }];
  const ticked = [before[0], { track: 27, cards: 10 }];
  const undone = [before[0], { track: 27 - 18, cards: 10 }];
  return near(totalXp(ticked) - totalXp(before), 18) && totalXp(undone) === totalXp(before);
})());
check("a day with nothing done takes nothing", totalXp([{ track: 40, cards: 0 }, { track: 0, cards: 0 }]) === totalXp([{ track: 40, cards: 0 }]));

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
    return [{ day: dateColumn("2026-12-30"), track: 80, cards: 400 }, { day: dateColumn("2026-12-31"), track: -6, cards: 0 }, { day: dateColumn("2027-01-01"), track: 20, cards: 10 }];
  };
  try {
    eq("the XP total: 80 + 60, nothing, 20 + 5", await readLevelXp("u1", new Date("2027-01-01T01:00:00.000Z")), 165);
    check("one query, a row a life day, from the day life began to count", reads === 1 && /GROUP BY "day"/.test(sql) && /"day" >= \?::date/.test(sql) && values[0] === "u1" && values[1] === "2026-10-01", `${sql} ${JSON.stringify(values)}`);
    check("TRACK rows count whatever wrote them; of the cards only answers and new cards, so FORGET is left out", /FILTER \(WHERE "sink" = 'TRACK'\)/.test(sql) && /"sink" = 'DOMAIN' AND "source" IN \('REVIEW', 'IDEA_CREATE'\)/.test(sql) && !/FORGET/.test(sql));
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
    "Tasks, walks, cards and milestones add XP. XP fills your level, and a level is never lost for a missed day.",
    "Two of three things open the day's chest: your goal, your body, one task.",
    "3 days with something done is bronze, 5 silver, 6 gold.",
    "Each level gives one skill point. Spend it on a perk.",
    "MP buys emblems. It comes from chests, kept weeks, milestones and cards you master.",
    "Practise the hours, learn the cards, then take the test.",
    "The days with something done. It only goes up.",
    "A rest day covers a missed day by itself, so your week still counts it. You get one for every 10 days, and hold two.",
  ];
  const at = lines.map((l) => page.indexOf(`"${l}"`));
  check("rules #rewards: the eight lines word for word and in order, before the detailed rules", at.every((i, n) => i > (n ? at[n - 1] : 0)) && /<Card id="rewards"/.test(page) && page.indexOf("<RewardRules />") < page.indexOf('title="How a day is judged"'), at.join());
  eq("rules #rewards: their figures are the ones that pay (medals 3, 5, 6; a rest day every 10; two held)", [needOf(7), MOMENTUM.FREEZE_EVERY, MOMENTUM.FREEZE_MAX], [{ bronze: 3, silver: 5, gold: 6 }, 10, 2]);
  check("rules: the level's samples come from level.ts, and no older level rule is left", /levelStart\(n\)/.test(page) && /LEVEL_SAMPLES = \[1, 2, 3, 5, 10, 20, 30\]/.test(page) && !/character level|CHARACTER_EXPONENT|LSP_/i.test(page));

  check("unspent MP is kept: the nightly job takes nothing, and reads nothing", !MASTERY_IDLE_DECAY && JSON.stringify(await decayStaleMastery("u1", new Date("2027-06-01T00:10:00.000Z"))) === JSON.stringify({ status: "skipped", why: "off" }));
  check("so no page warns of it, and the rule says it is kept", (await loadNextDecayDay("u1")) === null && MASTERY_DECAY_RULE === "Unspent MP is kept: it never goes down by itself.");
}

server()
  .catch((err) => check("the server half ran", false, String(err)))
  .finally(() => {
    console.log(`\nlevel-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
