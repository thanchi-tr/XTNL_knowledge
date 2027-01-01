/**
 * Forgetting (src/lib/forgetting.ts and srs.ts degradeOverdueIdeas): an idea left unreviewed loses levels along the
 * Ebbinghaus forgetting curve R(t) = e^(−t/S), S = I ÷ ln(1/0.9), I = baseline(level) × ease (2026-10-14; it was the
 * power curve), and each lost level takes back what earning it paid. Pure arithmetic, a day-by-day simulation of the
 * nightly job (idempotent, never twice), and pins on the job and the missed-review degrade. Blueprint P13 (decision
 * D23): the per-card curve stays, with a 72 h floor on every card's grace (xp.ts GRACE_FLOOR_DAYS), pinned against the
 * rule before it, and held on a wrong answer too (srs.ts missKindOf through missGraceEndOf), even on a row whose
 * stored grace end was written before the floor.
 *
 * Outage guard and give-back (2026-12-27): only nights the job ran count as overdue (nightly-runs.ts), and a clean
 * right answer takes back what the job took. A wrong answer counts lateness the same way, a miss outlives the job, and
 * one answer key changes a card once, ever. All of it runs the real job and review path on an in-memory database.
 *
 *   npx tsx scripts/forgetting-check.ts
 */
// srs.ts (the miss path's floor) reaches a roadmap module: no model call may run from here.
import "./_no-model";
import { db, resetDb } from "./_memory-db";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DESIGN_DECAY,
  DESIGN_RETENTION,
  FORGET_BAND,
  daysOverdueOf,
  intervalOf,
  stabilityOf,
  daysToForget,
  forgetDedupeKey,
  forgetKeyPrefix,
  ideaOutlook,
  ideaStatusOf,
  levelLossPoints,
  levelsForgotten,
  levelsLossPoints,
  retentionFactor,
  retrievability,
} from "../src/lib/forgetting";
import { GRACE_FLOOR_DAYS, MASTERY_BONUS, MASTERY_LEVEL, MAX_LEVEL, baseIntervalDays, graceDays, graceEndsAt, reviewPayout } from "../src/lib/xp";
import { applyReviewResult, degradeOverdueIdeas, missGraceEndOf, missKindOf, restoredLevelOf } from "../src/lib/srs";
import { planFieldLevels, type LevelingField } from "../src/lib/forgetting";
import { countedField, recomputeAllLevels } from "../src/lib/leveling";
import { countedDueDate, reachableDays, readNightlyRuns, recordNightlyRun } from "../src/lib/nightly-runs";
import { countedIdleDays } from "../src/lib/mastery";
import { STAGNATION_ON, enforceWeeklyQuotas, loadWeeklyQuotas, quotaPassKey, weekJudged } from "../src/lib/field-quota";
import { invalidateAll } from "../src/lib/cache";
import { maybeJudgeWeeks } from "../src/lib/life-weeks-server";
import { runLifeCron } from "../src/lib/settlement";
import { applyDebuff, loadActiveDebuffs } from "../src/lib/debuffs";
import { DOUBT_ON, doubtAllowed } from "../src/lib/field-streaks";
import { getCurrentUserId } from "../src/lib/user";
import { overrideReview, reviewCard, submitReview } from "../src/app/actions/review";
import { addDays, dateColumn, dayKeyOf, dayStartOf, weekStartKeyOf, weekStartOf } from "../src/lib/life-day";
import { loadProgressionFresh } from "../src/lib/skill-effects";
import { readReviewIdea } from "../src/lib/srs";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? `  (${detail})` : ""}`);
  }
}
const read = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ── The curve ───────────────────────────────────────────────────────────────
{
  check(
    "curve: recall is 90% on the due day, for every level and ease (S = I ÷ ln(1/0.9), I = baseline × ease)",
    Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).every((L) =>
      [0.6, 0.85, 1, 1.3, 1.8].every((e) => near(intervalOf(L, e), baseIntervalDays(L) * e) && near(stabilityOf(L, e), intervalOf(L, e) / Math.log(1 / 0.9)) && near(retrievability(intervalOf(L, e), stabilityOf(L, e)), DESIGN_RETENTION))
    ) && near(DESIGN_DECAY, Math.log(1 / 0.9))
  );
  check(
    "curve: Ebbinghaus, R(t) = e^(−t/S): R(0) = 1, R(2I) = 0.81, R(3I) = 0.729, and the same share lost every day (R(t + u) = R(t)·R(u))",
    (() => {
      const S = stabilityOf(9);
      const I = intervalOf(9);
      return near(retrievability(0, S), 1) && near(retrievability(2 * I, S), 0.81) && near(retrievability(3 * I, S), 0.729) && near(retrievability(17 + 40, S), retrievability(17, S) * retrievability(40, S)) && near(retrievability(10, 20), Math.exp(-0.5));
    })()
  );
  check("curve: recall only falls with time, and ever more slowly in absolute terms", (() => {
    const S = 18;
    const r = [0, 10, 20, 40, 80, 160].map((t) => retrievability(t, S));
    const drops = r.slice(1).map((x, i) => r[i] - x);
    return r.every((x, i) => i === 0 || x < r[i - 1]) && (retrievability(400, S) - retrievability(800, S)) / 400 < (retrievability(20, S) - retrievability(40, S)) / 20 && drops.every((d) => d > 0);
  })());
  check("curve: one level per 7.5 points of recall below 90%", FORGET_BAND === 0.075 && DESIGN_RETENTION === 0.9);
  // The n-th level goes at o = I·(ln(0.9 − 0.075n) ÷ ln 0.9 − 1) past due: 0.83·I, 1.73·I, 2.73·I, 3.85·I …
  check(
    "curve: the n-th level goes at I·(ln(0.9 − 0.075n)/ln 0.9 − 1) past due (0.83·I, 1.73·I, 2.73·I, 3.85·I), at every ease",
    [10, 12, 16].every((L) =>
      [0.6, 1, 1.8].every((e) =>
        [1, 2, 3, 4].every((n) => near(daysToForget(L, n, 0, e)!, Math.max(graceDays(L), intervalOf(L, e) * (Math.log(0.9 - 0.075 * n) / Math.log(0.9) - 1)), 1e-6))
      )
    ) && [0.826, 1.731, 2.731, 3.848].every((k, i) => Math.abs(Math.log(0.9 - 0.075 * (i + 1)) / Math.log(0.9) - 1 - k) < 0.001)
  );
  check(
    "curve: a wider ease holds longer, a tighter one forgets sooner (L12: 0.6× about 79 d, 1× about 132 d, 1.8× about 238 d past due)",
    Math.round(daysToForget(12, 1, 0, 0.6)!) === 79 && Math.round(daysToForget(12, 1)!) === 132 && Math.round(daysToForget(12, 1, 0, 1.8)!) === 238 && levelsForgotten(12, 150, 0, 1.8) === 0 && levelsForgotten(12, 150, 0, 0.6) >= 1
  );
}

// ── Levels forgotten ────────────────────────────────────────────────────────
{
  check("forget: a miss (its ease cut to days) doesn't make levels go faster than ease 0.6: L8 after 21 days loses one at most", levelsForgotten(8, 21, 0, 0.05) === levelsForgotten(8, 21, 0, 0.6) && levelsForgotten(8, 21, 0, 0.05) <= 1 && daysToForget(12, 1, 0, 0.05) === daysToForget(12, 1, 0, 0.6));
  check("forget: level 1 has nothing to forget, however long", levelsForgotten(1, 10_000) === 0);
  check("forget: nothing inside the grace period", Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2).every((L) => levelsForgotten(L, graceDays(L)) === 0 && levelsForgotten(L, graceDays(L) + 2, 3) === levelsForgotten(L, graceDays(L) + 2, 3)));
  check("forget: a grace extension holds a card longer", levelsForgotten(4, 6.5) >= 1 && levelsForgotten(4, 6.5, 4) === 0);
  check("forget: never below level 1", Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).every((L) => levelsForgotten(L, 1e7) <= L - 1));
  check("forget: never un-forgets (non-decreasing in days overdue)", Array.from({ length: MAX_LEVEL - 1 }, (_, i) => i + 2).every((L) => {
    let prev = 0;
    for (let d = 0; d <= 3000; d += 3) {
      const n = levelsForgotten(L, d);
      if (n < prev) return false;
      prev = n;
    }
    return true;
  }));
  // The slope: a young card forgets in days, a mature one in months, a top one in years.
  check("slope: level 4 forgets its first level in about a week past due", levelsForgotten(4, 5) === 0 && levelsForgotten(4, 7) === 1);
  check("slope: level 6 in about two weeks, and is level 1 within about five months", levelsForgotten(6, 14) === 0 && levelsForgotten(6, 17) === 1 && levelsForgotten(6, 130) === 5);
  check("slope: level 12 holds for months, then forgets slowly", levelsForgotten(12, 100) === 0 && levelsForgotten(12, 150) === 1 && levelsForgotten(12, 330) === 2);
  check("slope: level 20 holds for years", levelsForgotten(20, 2000) === 0);
  check("slope: each further level takes longer than the one before (memory steadies)", [4, 6, 8, 12].every((L) => {
    const ds = [1, 2, 3].map((n) => daysToForget(L, n)).filter((d): d is number => d != null);
    return ds.every((d, i) => i === 0 || d - ds[i - 1] >= (i > 1 ? ds[i - 1] - ds[i - 2] : 0));
  }));
  check("slope: daysToForget agrees with levelsForgotten", [3, 5, 8, 12, 16].every((L) => [1, 2].every((n) => {
    const d = daysToForget(L, n);
    return d == null || (levelsForgotten(L, d + 0.01) >= n && levelsForgotten(L, Math.max(0, d - 0.5)) < n);
  })));
  check("days overdue: from the due date, never negative", daysOverdueOf(new Date("2026-10-01T00:00:00Z"), new Date("2026-10-03T12:00:00Z")) === 2.5 && daysOverdueOf(new Date("2026-10-05T00:00:00Z"), new Date("2026-10-03T00:00:00Z")) === 0);
}

// ── The 72 h floor (blueprint 3.1a, decision D23; P13) ──────────────────────
// Every card's grace is at least GRACE_FLOOR_DAYS (3) days past its due day, so nothing fades or forgets a level within
// 72 hours of falling due (and so of its last review). The per-card curve is the same; no flat decay. Pinned against
// the rule before it: the same curve with the grace ℓ − 1.
{
  const preFloorGrace = (L: number) => Math.max(0, L - 1);
  /** levelsForgotten as it read before the floor: the same curve, grace ℓ − 1. */
  const preFloor = (L: number, o: number, extra = 0, e = 1) => {
    if (L <= 1 || !(o > preFloorGrace(L) + extra)) return 0;
    const R = retrievability(intervalOf(L, e) + o, stabilityOf(L, e));
    return Math.max(0, Math.min(L - 1, Math.floor((DESIGN_RETENTION - R) / FORGET_BAND + 1e-9)));
  };
  const levels = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1);
  const eases = [0.6, 0.85, 1, 1.3, 1.8];
  const due = new Date("2026-01-01T00:00:00Z");
  const at = (o: number) => new Date(due.getTime() + o * 86_400_000);
  check(
    "floor: GRACE_FLOOR_DAYS is 3 (72 h); graceDays = max(3, L − 1): L1–L4 3, L5 4, L12 11; the stored grace end follows it",
    GRACE_FLOOR_DAYS === 3 && [1, 2, 3, 4, 5, 12].map(graceDays).join() === "3,3,3,3,4,11" && graceEndsAt(due, 2).getTime() === at(3).getTime() && graceEndsAt(due, 2, 2).getTime() === at(5).getTime()
  );
  check(
    "floor (L2 pin): an L2 card (I 2 d) loses its first level 3 days past due; the curve alone would take it at about 1.65",
    near(daysToForget(2, 1)!, 3) && levelsForgotten(2, 2.99) === 0 && levelsForgotten(2, 3.01) === 1 && Math.abs(intervalOf(2) * (Math.log(0.825) / Math.log(0.9) - 1) - 1.652) < 1e-3 && preFloor(2, 2) === 1,
    `daysToForget(2) ${daysToForget(2, 1)}`
  );
  check(
    "floor: no card at any level or ease fades or forgets within 3 days of falling due (so none within 72 h of its last review)",
    levels.every((L) =>
      eases.every((e) => [0, 1, 2, 2.5, 3].every((o) => levelsForgotten(L, o, 0, e) === 0 && retentionFactor(L, due, at(o), 0, e) === 1) && (L < 2 || daysToForget(L, 1, 0, e)! >= GRACE_FLOOR_DAYS))
    )
  );
  check(
    "floor: just past it the curve applies as before (an L2 at 3.5 days past due is fading, its retention below 1; a level gone)",
    retentionFactor(2, due, at(3.5)) < 1 && levelsForgotten(2, 3.5) === 1 && ideaOutlook({ level: 2, dueDate: due, graceEndsAt: null, cleanStreak: 0, failedAttempts: 0 }, at(2.5)).status === "due"
  );
  // Acceptance: for the same cards, the floor never forgets more, and leaves L4 and up exactly as they were.
  const grid: { L: number; e: number; o: number; extra: number }[] = [];
  for (const L of levels.slice(1)) for (const e of eases) for (const extra of [0, 2]) for (let o = 0; o <= 400; o += 0.25) grid.push({ L, e, o, extra });
  const fewer = grid.filter((c) => levelsForgotten(c.L, c.o, c.extra, c.e) > preFloor(c.L, c.o, c.extra, c.e));
  const moved = grid.filter((c) => levelsForgotten(c.L, c.o, c.extra, c.e) !== preFloor(c.L, c.o, c.extra, c.e));
  check("acceptance: on every card (L2–L20, ease 0.6–1.8, 0–400 days past due, with and without a grace extension) the floor forgets no more levels than before", fewer.length === 0 && grid.length > 100_000, `${fewer.length} more`);
  // With no grace extension what moves is L2, and an L3 below about 0.91× ease; an extension adds the same days to both
  // graces, so then an L3's longer grace can hold its first loss at any ease.
  const plain = moved.filter((c) => c.extra === 0);
  check(
    "acceptance: no card at L4 or above changes (its grace, its levels forgotten); what moves is L2 and some L3 (with no grace extension, an L3 only below 0.91× ease), each later",
    levels.filter((L) => L >= 4).every((L) => graceDays(L) === preFloorGrace(L)) &&
      moved.every((c) => c.L <= 3) &&
      plain.length > 0 &&
      plain.every((c) => c.L === 2 || (c.L === 3 && c.e < 0.91)) &&
      plain.some((c) => c.L === 3),
    [...new Set(moved.map((c) => `L${c.L}@${c.e}+${c.extra}`))].join(" ")
  );
  // The first nightly pass after the deploy, on the same fixture: every card as the pass before the floor left it last night.
  let rowsBefore = 0;
  let rowsAfter = 0;
  let perCardMore = 0;
  for (const L of levels.slice(1))
    for (const e of eases)
      for (let o = 1; o <= 200; o += 1) {
        const done = preFloor(L, o - 1, 0, e);
        const before = Math.max(0, preFloor(L, o, 0, e) - done);
        const after = Math.max(0, levelsForgotten(L, o, 0, e) - done);
        rowsBefore += before;
        rowsAfter += after;
        if (after > before || (L >= 4 && after !== before)) perCardMore++;
      }
  check(
    "acceptance: the first nightly pass after the deploy writes no more FORGET rows than the pass before the floor would, card by card (L4 and up the same)",
    perCardMore === 0 && rowsAfter <= rowsBefore && rowsAfter < rowsBefore,
    `${rowsAfter} rows against ${rowsBefore}`
  );
  // A wrong answer (srs.ts missKindOf): every row written before the floor stored grace end due + (L − 1) days, so an
  // L2's ended a day past due. The miss path reads it at the floor (missGraceEndOf) until the row's next write.
  const oldL2 = { level: 2, lapseDay: null, failedAttempts: 0, dueDate: due, cycleMissed: false, graceEndsAt: at(1) };
  check(
    "floor (L2 pin, a wrong answer): an L2 row with its pre-floor grace end (due + 1 day), answered wrong 2 days past due, is a lapse, never a level lost; at 3.5 days it degrades",
    missKindOf(oldL2, at(2), 3) === "lapse" && missKindOf(oldL2, at(2.99), 3) === "lapse" && missKindOf(oldL2, at(3.5), 3) === "degrade" && missGraceEndOf(oldL2)!.getTime() === at(3).getTime()
  );
  check(
    "floor (a wrong answer): an L3's pre-floor end (due + 2) reads as due + 3; a row written since (graceEndsAt) and every L4+ end are read as stored",
    missGraceEndOf({ ...oldL2, graceEndsAt: at(2) })!.getTime() === at(3).getTime() &&
      [1, 2, 3, 4, 5, 12].every((L) => missGraceEndOf({ ...oldL2, graceEndsAt: graceEndsAt(due, L) })!.getTime() === graceEndsAt(due, L).getTime()) &&
      missGraceEndOf({ ...oldL2, graceEndsAt: graceEndsAt(due, 2, 2) })!.getTime() === at(5).getTime() &&
      missGraceEndOf({ ...oldL2, graceEndsAt: null }) === null
  );
  check(
    "floor (a wrong answer): a lapsed cycle (a strike or a ward moved its due date to tomorrow, its grace end kept) reads the column as it stands",
    missGraceEndOf({ ...oldL2, cycleMissed: true, dueDate: at(2) })!.getTime() === at(1).getTime() && missKindOf({ ...oldL2, cycleMissed: true, dueDate: at(2) }, at(2), 3) === "degrade"
  );
  // An emblem picked after the card was scheduled: its extra day reaches a wrong answer too, as it reaches the job.
  const oldL3 = { ...oldL2, level: 3, graceEndsAt: graceEndsAt(due, 3) };
  check(
    "grace extension: an L3 scheduled before the emblem, answered wrong 3.5 days past due, is a lapse as the nightly job reads it; past the extra day it degrades; a missed cycle reads the column",
    levelsForgotten(3, 3.5, 1) === 0 && missKindOf(oldL3, at(3.5), 3, null, 1) === "lapse" && missKindOf(oldL3, at(3.5), 3) === "degrade" && missKindOf(oldL3, at(4.5), 3, null, 1) === "degrade" &&
      missGraceEndOf({ ...oldL3, graceEndsAt: graceEndsAt(due, 3, 1) }, 1)!.getTime() === at(4).getTime() && missGraceEndOf({ ...oldL3, cycleMissed: true }, 1)!.getTime() === oldL3.graceEndsAt.getTime()
  );
  check(
    "status: ideaStatusOf is ideaOutlook's status (fresh before due, without reading the curve)",
    levels.every((L) =>
      [0.6, 1, 1.8].every((e) =>
        [-2, 0, 1, 2.5, 3, 3.5, 10, 40, 400].every((o) => ideaStatusOf({ level: L, dueDate: due, ease: e }, at(o), 1) === ideaOutlook({ level: L, dueDate: due, graceEndsAt: null, cleanStreak: 0, failedAttempts: 0, ease: e }, at(o), 1).status)
      )
    ) && ideaStatusOf({ level: 5, dueDate: at(1) }, at(0)) === "fresh"
  );
}

// ── What a lost level costs ─────────────────────────────────────────────────
{
  check("cost: level 1 costs nothing", levelLossPoints(1) === 0 && levelLossPoints(0) === 0);
  check("cost: a level takes back the base the review that reached it paid", [2, 5, 9, 15, 20].every((L) => near(levelLossPoints(L), reviewPayout(L - 1).base)));
  check("cost: falling from mastery also takes back the mastery bonus", near(levelLossPoints(MASTERY_LEVEL), reviewPayout(MASTERY_LEVEL - 1).base + MASTERY_BONUS));
  check("cost: several levels cost the sum of each", near(levelsLossPoints(6, 3), levelLossPoints(6) + levelLossPoints(5) + levelLossPoints(4)) && levelsLossPoints(3, 3) === 0 && near(levelsLossPoints(3, 0), levelLossPoints(3) + levelLossPoints(2)));
}

// ── The nightly job, simulated: what it takes, once ─────────────────────────
{
  // The job's own rule: the card's level then = today's + the levels already taken from this due date; take what's owed.
  const simulate = (level: number, days: number, runsPerDay = 1) => {
    const due = new Date("2026-01-01T00:00:00Z");
    const keys = new Set<string>();
    let lvl = level;
    let taken = 0;
    for (let d = 0; d <= days; d++) {
      for (let r = 0; r < runsPerDay; r++) {
        const now = new Date(due.getTime() + d * 86_400_000);
        const prefix = forgetKeyPrefix("i1", due);
        const done = [...keys].filter((k) => k.startsWith(prefix)).length;
        const anchor = lvl + done;
        const want = levelsForgotten(anchor, daysOverdueOf(due, now));
        for (let n = done + 1; n <= want; n++) {
          const key = forgetDedupeKey("i1", due, n);
          if (keys.has(key)) continue;
          keys.add(key);
          taken += levelLossPoints(anchor - n + 1);
        }
        if (want > done) lvl = anchor - want;
      }
    }
    return { lvl, taken, rows: keys.size };
  };
  const once = simulate(12, 900);
  const twice = simulate(12, 900, 2);
  check("job: a level-12 card left 900 days is level 9, and lost exactly what levels 12, 11 and 10 earned", once.lvl === 12 - levelsForgotten(12, 900) && near(once.taken, levelsLossPoints(12, once.lvl)) && once.rows === 12 - once.lvl, JSON.stringify(once));
  check("job: running twice a night takes nothing twice", twice.lvl === once.lvl && near(twice.taken, once.taken) && twice.rows === once.rows);
  const young = simulate(4, 60);
  check("job: a level-4 card left two months is level 1, its three levels' points taken", young.lvl === 1 && near(young.taken, levelsLossPoints(4, 1)));
}

// ── Wiring ──────────────────────────────────────────────────────────────────
{
  const srs = read("src/lib/srs.ts");
  const job = srs.slice(srs.indexOf("export async function degradeOverdueIdeas"));
  check("job: reads the curve (levelsForgotten, at the card's ease) from the nights the job ran since the card's due date and the levels it already lost", /const want = levelsForgotten\(anchor, reachableDays\(idea\.dueDate, now, runs\), graceExtra, idea\.ease\);/.test(job) && /const anchor = idea\.level \+ done;/.test(job));
  check("job: one FORGET row per level, sink DOMAIN, xp negative, keyed per card, due date and level", /source: "FORGET",\s*sink: "DOMAIN",[\s\S]*?xp: -points,[\s\S]*?dedupeKey: forgetDedupeKey\(idea\.id, idea\.dueDate, n\)/.test(job));
  check("job: the level, the rows and the Domain's points move in one transaction; a duplicate run takes nothing", /await prisma\.\$transaction\(ops\);[\s\S]*?if \(isDuplicateActivity\(err\)\) continue;/.test(job));
  // 2026-10-13 (idea leveling): a forgotten level also starts its clean recalls again (Idea.cleanStreak 0).
  // 2026-12-27: a miss in its cycle stays (Idea.cycleMissed), so neglecting a missed card never erases the miss.
  check("job: the due date is left as the anchor (only the level is written, the clean streak reset, a missed cycle kept), and only on the level and due date it was read at", /prisma\.idea\.update\(\{ where: \{ id: idea\.id, level: idea\.level, dueDate: idea\.dueDate \}, data: \{ level: newLevel, cleanStreak: 0 \} \}\)/.test(job));
  check("job: levels then follow (recalculateLeveling once per Domain touched)", /for \(const domainId of touched\) await recalculateLeveling\(domainId\);/.test(job));
  check("points: a Domain never goes below 0", /GREATEST\(0, "totalPoints" - \$\{points\}\)/.test(srs));
  const degrade = srs.slice(srs.indexOf("async function degradeIdea"), srs.indexOf("function domainDebitOp"));
  check("failed review: a lost level costs what earning it paid; level 1 loses nothing (no nightly drain)", /const taken = newLevel < idea\.level \? levelLossPoints\(idea\.level\) : 0;/.test(degrade) && !/yieldPoints \* /.test(degrade));
  check("job: the nights it ran are read with the rest (a failed read throws: nothing is charged)", /readNightlyRuns\(userId\),\s*\]\);/.test(job) && !/loadNightlyRuns/.test(job));
  const route = read("src/app/api/cron/degrade/route.ts");
  check(
    "cron: the run is recorded, then the runs read, before anything is charged; both reach the decay and the quotas",
    /if \(refusal\) return refusal;\s*const userId = getCurrentUserId\(\);\s*await recordNightlyRun\(userId, new Date\(\)\);\s*const runs = await readNightlyRuns\(userId\);\s*const results = await degradeOverdueIdeas\(\);/.test(route) &&
      /decayStaleMastery\(userId, new Date\(\), runs\)/.test(route) &&
      /enforceWeeklyQuotas\(userId, new Date\(\), runs\)/.test(route)
  );
  check("cron: filing notes and repairing embeddings can fail without failing the job", /quietly\("notes", \(\) => sweepNotes\(userId, \{ max: 10 \}\)\)/.test(route) && /quietly\("embeddings", \(\) => repairEmbeddings\(50\)\)/.test(route));
  check("cron: the purge counts carry their own names", /\[boonsPurged, debuffsPurged\] = await Promise\.all\(\[purgeExpiredBoons\(\), purgeExpiredDebuffs\(\)\]\)/.test(route));
  check("cron: the nightly route still runs the job first", /const results = await degradeOverdueIdeas\(\);/.test(read("src/app/api/cron/degrade/route.ts")));
  check("ledger: FORGET counts against the Domain (DEFAULT_SINK)", /FORGET: "DOMAIN"/.test(read("src/lib/activity.ts")));
}

// ── Only nights the job ran count (nightly-runs.ts) ─────────────────────────
const DAY = 86_400_000;
const after = (from: Date, days: number) => new Date(from.getTime() + days * DAY);
{
  const due = new Date("2026-03-01T15:00:00Z");
  const night = (n: number) => new Date(Date.UTC(2026, 2, 1 + n));
  const nights = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => night(from + i));
  check(
    "runs: with the job running every night, the days that count are the calendar's, at any hour",
    Array.from({ length: 400 }, (_, i) => i / 3).every((o) => {
      const now = after(due, o);
      const runs = nights(1, 500).filter((r) => r <= now);
      return reachableDays(due, now, runs) === daysOverdueOf(due, now) && countedDueDate(due, now, runs) === due;
    })
  );
  const back = night(57);
  check("runs: 56 days with no run, then one: 2 days count, and no level from L2 to L20 is lost", reachableDays(due, back, [back]) === 2 && Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).every((L) => levelsForgotten(L, 2) === 0 && levelsForgotten(L, 2, 0, 0.6) === 0));
  const gaps = [...nights(1, 5), ...nights(30, 34), ...nights(60, 60)];
  check("runs: two gaps: 11 runs over 59 days count 12 days", reachableDays(due, night(60), gaps) === 12 && countedDueDate(due, night(60), gaps).getTime() === night(48).getTime());
  check("runs: a card not due counts nothing; unknown runs (null) read the calendar", reachableDays(after(back, 3), back, [back]) === 0 && reachableDays(due, back, null) === daysOverdueOf(due, back) && countedDueDate(due, back, null) === due);

  check("idle points: days with no run are not idle; absent or unknown runs read the calendar", countedIdleDays(due, back, [back]) === 2 && countedIdleDays(due, back, nights(1, 57)) === 56 && countedIdleDays(due, back) === 56 && countedIdleDays(due, back, null) === 56);
  check("quota: a week with fewer than 4 runs is not judged", !weekJudged(nights(1, 3), night(0), night(7)) && weekJudged(nights(1, 4), night(0), night(7)) && !weekJudged([], night(0), night(7)) && weekJudged(null, night(0), night(7)));
  check("streak: DOUBT needs the job to have run through the gap (all but two of its days); unknown runs apply none", doubtAllowed("2026-03-01", "2026-03-11", nights(2, 9)) && !doubtAllowed("2026-03-01", "2026-03-11", nights(2, 8)) && !doubtAllowed("2026-03-01", "2026-04-25", [night(55)]) && !doubtAllowed("2026-03-01", "2026-03-11", null));
}

// ── The real job and the real review path, on an in-memory database ─────────
const USER = getCurrentUserId();
const idea = (id: string, level: number, dueDate: Date, over: Record<string, unknown> = {}) => ({
  id, level, dueDate, domainId: "d", isArchived: false, ease: 1, cleanStreak: 0, cycleMissed: false, failedAttempts: 0, lapseDay: null, graceEndsAt: graceEndsAt(dueDate, level), createdAt: after(dueDate, -30), ...over,
});
const world = (ideas: ReturnType<typeof idea>[], totalPoints = 5000) =>
  resetDb({ ideas, domains: [{ id: "d", name: "D", fieldId: "f", attributes: [], level: 0, totalPoints, droppedFrom: null, droppedAt: null }], fields: [{ id: "f", name: "F", attributes: [], level: 0, droppedFrom: null, droppedAt: null }] });
const forgets = () => db.events.filter((e) => e.source === "FORGET");
const night = async (now: Date) => {
  await recordNightlyRun(USER, now);
  const results = await degradeOverdueIdeas(now);
  await recomputeAllLevels({ now });
  return results;
};
/** How many jobs the last request left to after(). */
let leftForLater = 0;
/** Runs it as a request does, then what it left to after(). */
const request = async <T>(run: () => Promise<T>): Promise<T> => {
  const later: (() => Promise<void>)[] = [];
  const inRequest = <U>(f: () => Promise<U>) => workAsyncStorage.run({ afterContext: { after: (f2: () => Promise<void>) => later.push(f2) } } as unknown as Parameters<typeof workAsyncStorage.run>[0], f);
  try {
    return await inRequest(run);
  } finally {
    leftForLater = later.length;
    for (const f of later) await inRequest(f);
  }
};
const review = (id: string, correct: boolean, now: Date) => request(() => applyReviewResult(id, correct, now));

async function live(): Promise<void> {
  const first = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  const levels = Array.from({ length: 11 }, (_, i) => i + 2);

  // The live state: CRON_SECRET unset since 22 October, so nothing recorded, every card two months late.
  const due = after(first, -60);
  world(levels.map((L) => idea(`L${L}`, L, due)));
  const asOnTime = planFieldLevels({ id: "f", level: 0, droppedFrom: null, domains: [{ ...(db.domains[0] as unknown as LevelingField["domains"][number]), ideas: levels.map((level) => ({ level, dueDate: first })) }] }, first);
  Object.assign(db.domains[0], { level: asOnTime.domainLevels.get("d") });
  Object.assign(db.fields[0], { level: asOnTime.fieldLevel });
  const oldFirstNight = levels.reduce((n, L) => n + levelsForgotten(L, 60), 0);
  const results = await night(first);
  check(
    `outage: L2 to L12, 60 days overdue, no run ever recorded: the first run takes no level, no point and no Domain or Field level (by the calendar it took ${oldFirstNight} levels)`,
    oldFirstNight > 0 && results.length === 0 && forgets().length === 0 && db.domains[0].totalPoints === 5000 && db.domains[0].level === asOnTime.domainLevels.get("d") && db.domains[0].droppedAt === null && db.fields[0].level === asOnTime.fieldLevel && db.fields[0].droppedAt === null,
    JSON.stringify({ results, domain: db.domains[0], field: db.fields[0] })
  );
  check("outage: a second call the same day records no second run", (await night(new Date(first.getTime() + 60_000))).length === 0 && (await readNightlyRuns(USER)).length === 1);

  // Then 30 nights in all. Each night the world must be what it would be had every card fallen due 2 days before the
  // first run: the two months before it never appear.
  const wrong: string[] = [];
  for (let n = 1; n <= 30; n++) {
    const now = after(first, n - 1);
    if (n > 1) await night(now);
    const start = after(first, -2);
    for (const L of levels) {
      const want = L - levelsForgotten(L, n + 1);
      const have = db.ideas.find((i) => i.id === `L${L}`)!.level;
      if (have !== want) wrong.push(`night ${n}: L${L} is ${have}, not ${want}`);
    }
    const twin = planFieldLevels({ id: "f", level: 0, droppedFrom: null, domains: [{ id: "d", level: 0, droppedFrom: null, totalPoints: db.domains[0].totalPoints as number, ideas: db.ideas.map((i) => ({ level: i.level as number, dueDate: start })) }] }, now);
    if (db.domains[0].level !== twin.domainLevels.get("d") || db.fields[0].level !== twin.fieldLevel) wrong.push(`night ${n}: Domain ${db.domains[0].level}, not ${twin.domainLevels.get("d")}`);
  }
  const lost = levels.map((L) => L - (db.ideas.find((i) => i.id === `L${L}`)!.level as number));
  const byCalendar = levels.map((L) => levelsForgotten(L, 89));
  const paid = levels.reduce((sum, L, i) => sum + levelsLossPoints(L, L - lost[i]), 0);
  check("outage: over 30 nights every card, Domain and Field reads as if it had fallen due 2 days before the first run", wrong.length === 0, wrong.slice(0, 4).join(" | "));
  check("outage: …so 30 nights take exactly what 31 days take, never what 89 do", lost.every((n, i) => n === levelsForgotten(levels[i], 31) && n <= byCalendar[i]) && lost.reduce((a, b) => a + b, 0) < byCalendar.reduce((a, b) => a + b, 0) && forgets().length === lost.reduce((a, b) => a + b, 0) && near(5000 - (db.domains[0].totalPoints as number), paid, 1e-6), `${lost.join(",")} against ${byCalendar.join(",")}`);
  console.log(`  (levels lost after 30 nights, L2 to L12: ${lost.join(" ")}; by the calendar ${byCalendar.join(" ")})`);

  // A review that lands while the job runs.
  world([idea("race", 5, after(first, -20)), idea("still", 5, after(first, -20))]);
  for (let d = 20; d >= 1; d--) db.events.push({ userId: USER, source: "ADJUST", day: after(first, -d), occurredAt: after(first, -d), dedupeKey: `nightly:t${d}` });
  await recordNightlyRun(USER, first);
  db.beforeTransaction = () => {
    db.beforeTransaction = null;
    Object.assign(db.ideas.find((i) => i.id === "race")!, { level: 6, dueDate: after(first, 18) });
  };
  const raced = await degradeOverdueIdeas(first);
  const race = db.ideas.find((i) => i.id === "race")!;
  check("race: a card reviewed while the job runs keeps its review: no level, row or point taken; the next card is still judged", race.level === 6 && !forgets().some((e) => e.sourceId === "race") && raced.map((r) => r.ideaId).join() === "still" && near(5000 - (db.domains[0].totalPoints as number), levelsLossPoints(5, db.ideas[1].level as number)), JSON.stringify(raced));

  // Give-back: nights running normally since the card fell due.
  const fall = async (level: number, days: number) => {
    world([idea("c", level, after(first, -days))]);
    for (let d = days; d >= 0; d--) await night(after(first, -d));
    return { level: db.ideas[0].level as number, points: db.domains[0].totalPoints as number, took: -forgets().reduce((n, e) => n + (e.xp as number), 0) };
  };
  const now = new Date(first.getTime() + 3_600_000);
  const fell = await fall(5, 70);
  const right = await review("c", true, now);
  const row = db.events.find((e) => String(e.dedupeKey).startsWith("remember:"));
  check(
    "give-back: a card the job took from L5 to L1, answered right, is back at L5 and rises no further (it came late); its points come back once, exactly what the FORGET rows took",
    fell.level === 1 && right.outcome === "advanced" && right.restored === 4 && right.previousLevel === 5 && right.newLevel === 5 && right.rise.kind === "late" && right.pointsRefunded > 0 && db.ideas[0].level === 5 && near(row?.xp as number, fell.took) && near(fell.took, levelsLossPoints(5, 1)) && near(db.domains[0].totalPoints as number, 5000 + right.pointsAwarded, 1e-6) && near(right.domain.totalPoints.after, 5000 + right.pointsAwarded, 1e-6) && right.payout.base === reviewPayout(5).base,
    JSON.stringify({ fell, right, row })
  );
  check("give-back: its row is a correction, never a day's work", row?.source === "ADJUST" && row.sink === "DOMAIN" && row.countsForStreak === false && row.detail === "remembered · L1 → L5");

  await fall(5, 70);
  const miss = await review("c", false, now);
  check("give-back: a miss gives nothing back", miss.outcome === "degraded" && db.ideas[0].level === 1 && !db.events.some((e) => String(e.dedupeKey).startsWith("remember:")) && near(db.domains[0].totalPoints as number, 5000 - levelsLossPoints(5, 1), 1e-6), JSON.stringify(miss));
  const relearn = await review("c", true, after(now, 0.01));
  check("give-back: nor does the right answer after it", relearn.outcome === "advanced" && relearn.restored === undefined && db.ideas[0].level === 1);

  // A miss outlives the job: neglecting a missed card pays no better than relearning it the next day.
  const missed: string[] = [];
  for (const [level, days] of [[3, 14], [4, 14], [5, 40], [7, 40]]) {
    world([idea("c", level, after(first, -days))]);
    await recordNightlyRun(USER, after(first, -days));
    await review("c", false, after(first, -days));
    for (let d = days - 1; d >= 0; d--) await night(after(first, -d));
    const left = db.ideas[0].level as number;
    const points = db.domains[0].totalPoints as number;
    const late = await review("c", true, now);
    if (!(left < level && late.outcome === "advanced" && late.rise.kind === "relearned" && late.restored === undefined && late.newLevel === left && near(db.domains[0].totalPoints as number, points + late.pointsAwarded, 1e-6))) missed.push(`L${level}, ${days} days: left L${left}, then ${JSON.stringify(late)}`);
  }
  check("give-back: a card missed, then left until the job took levels, is relearned at the level left: nothing comes back and it does not rise", missed.length === 0, missed.join(" | "));

  const mastered = await fall(MASTERY_LEVEL, 140);
  const again = await review("c", true, now);
  check("give-back: a card that fell from mastery returns to it with no second mastery lump", mastered.level === MASTERY_LEVEL - 1 && again.outcome === "advanced" && !again.mastered && again.restored === 1 && again.newLevel === MASTERY_LEVEL && db.mastery.length === 1 && near(db.domains[0].totalPoints as number, 5000 + again.pointsAwarded, 1e-6), JSON.stringify({ mastered, again, mp: db.mastery }));

  const key = (id: string, d: Date, n: number) => forgetDedupeKey(id, d, n);
  const card = { id: "k", level: 3, dueDate: due, cycleMissed: false };
  const keys = [key("k", due, 1), key("k", due, 2), key("k", after(due, 9), 1), key("other", due, 1)];
  check("give-back: counts this card's keys for this due date only; none in a missed cycle; never past the top level", restoredLevelOf(card, keys) === 5 && restoredLevelOf({ ...card, cycleMissed: true }, keys) === 3 && restoredLevelOf({ ...card, level: MAX_LEVEL }, keys) === MAX_LEVEL && restoredLevelOf(card, []) === 3);

  // A wrong answer counts lateness as the job does.
  const wrongAfter = async (nights: number[]) => {
    world([idea("c", 6, after(first, -60))]);
    for (const d of nights) await recordNightlyRun(USER, after(first, -d));
    return review("c", false, now);
  };
  const away = await wrongAfter([0]);
  check("outage: a card 60 days late only because the job was away, answered wrong, is one strike: no level and no point", away.outcome === "strike" && db.ideas[0].level === 6 && db.ideas[0].failedAttempts === 1 && db.domains[0].totalPoints === 5000, JSON.stringify(away));
  const ran = await wrongAfter(Array.from({ length: 60 }, (_, i) => 59 - i));
  check("…and with the job running every night the same answer costs the level, as before", ran.outcome === "degraded" && db.ideas[0].level === 5 && near(db.domains[0].totalPoints as number, 5000 - levelLossPoints(6), 1e-6), JSON.stringify(ran));
  const differs: string[] = [];
  for (const hour of [0, 3, 9, 15, 23.9]) for (const L of [1, 2, 4, 5, 8, 12, 20]) for (const cycleMissed of [false, true]) {
    const d = new Date(Date.UTC(2026, 2, 1) + hour * 3_600_000);
    const c = { level: L, lapseDay: null, failedAttempts: 0, dueDate: d, cycleMissed, graceEndsAt: graceEndsAt(d, L) };
    for (let o = -1; o < 260; o += 0.37) {
      const at = after(d, o);
      const every = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2026, 1, 1 + i))).filter((r) => r <= at);
      if (missKindOf(c, at, 3, every) !== missKindOf(c, at, 3)) differs.push(`L${L} due ${hour}h, ${o.toFixed(2)} days`);
    }
  }
  check("a wrong answer with the job running every night is judged exactly as by the calendar, at any level and hour", differs.length === 0, differs.slice(0, 4).join(" | "));
  const longLate = { level: 6, lapseDay: null, failedAttempts: 0, dueDate: due, cycleMissed: false, graceEndsAt: graceEndsAt(due, 6) };
  check("a wrong answer: no recorded run is no lateness; null reads the calendar", missKindOf(longLate, now, 3, []) === "lapse" && missKindOf(longLate, now, 3, null) === "degrade");

  // A free Ward (one charge a week) on the real job and the real miss.
  {
    const mem = (globalThis as unknown as { prisma: Record<string, unknown> }).prisma;
    const own = { skillCode: "P_WARD_STUBBORNNESS_T1", equippedSlot: 0, masteryPaid: 0, augment: null, unlockedAt: due, usesThisWeek: 0, weekAnchor: new Date(0) };
    let spent = 0;
    mem.unlockedSkill = {
      findMany: async () => [own],
      findUnique: async () => own,
      upsert: async ({ update }: { update: { usesThisWeek: number; weekAnchor: Date } }) => {
        spent++;
        return Object.assign(own, update);
      },
    };
    const fresh = () => Object.assign(own, { usesThisWeek: 0, weekAnchor: new Date(0) });
    const monday = after(dayStartOf(weekStartKeyOf(dayKeyOf(first))), 0.5);
    const levelAt = () => db.ideas[0].level as number;
    const heldRows = () => db.events.filter((e) => String(e.dedupeKey).startsWith("ward-held:"));

    world([idea("c", 3, after(monday, -3.5))]);
    for (let d = 3; d >= 1; d--) await recordNightlyRun(USER, after(monday, -d));
    const nights: number[] = [];
    for (let d = 0; d < 6 && levelsForgotten(3, 3.5 + d) < 2; d++) {
      await night(after(monday, d));
      nights.push(levelAt());
    }
    check("ward: a level it holds stays held the nights after, for one charge, one xp-0 row and no point", nights.length >= 2 && nights.every((l) => l === 3) && spent === 1 && heldRows().length === 1 && heldRows()[0].xp === 0 && heldRows()[0].sink === "NONE" && heldRows()[0].countsForStreak === false && forgets().length === 0 && db.domains[0].totalPoints === 5000, JSON.stringify({ nights, spent, held: heldRows() }));
    // The second level goes with the charge spent; the held one never does.
    let d = nights.length;
    for (; levelsForgotten(3, 3.5 + d) < 2; d++) await recordNightlyRun(USER, after(monday, d));
    Object.assign(own, { usesThisWeek: 1, weekAnchor: weekStartOf(after(monday, d)) });
    await night(after(monday, d));
    check("ward: …and the next level forgotten is taken alone: one level under the held one", levelAt() === 2 && forgets().length === 1 && spent === 1 && near(5000 - (db.domains[0].totalPoints as number), levelLossPoints(3), 1e-6), JSON.stringify({ level: levelAt(), forgets: forgets().length, spent }));

    fresh();
    spent = 0;
    world([idea("c", 1, after(first, -0.5), { failedAttempts: 5 }), idea("e", 4, after(first, -0.5), { failedAttempts: 5 })]);
    const low = await review("c", false, now);
    const none = spent;
    const high = await review("e", false, now);
    check("ward: a miss at level 1 has nothing to lose, so it leaves the week's charge for a card that has", low.outcome === "degraded" && low.newLevel === 1 && low.pointsTaken === 0 && none === 0 && high.outcome === "shielded" && spent === 1 && db.ideas[1].level === 4, JSON.stringify({ low, high, none, spent }));
    delete mem.unlockedSkill;
    invalidateAll();
  }

  // One key, one change to the card, ever: the real reviewCard and submitReview.
  const real = new Date();
  const text = { questionType: "SHORT", question: "Q", answer: "A", corePremise: null, answerCaseSensitive: false, createdAt: after(real, -90) };
  const asked = async (over: Record<string, unknown> = {}) => {
    world([idea("c", 6, after(real, -0.5), { ...text, ...over })]);
    await recordNightlyRun(USER, real);
  };
  const notYet = (answerKey: string) => request(() => reviewCard({ ideaId: "c", answerKey, self: "not-yet" }));
  const state = () => JSON.stringify({ card: db.ideas[0], points: db.domains[0].totalPoints, rows: db.events.filter((e) => e.source === "REVIEW").map((e) => [e.detail, e.dedupeKey, e.xp]) });
  const rows = () => db.events.filter((e) => e.source === "REVIEW");
  /** The card as it stands once a life day has passed since its miss. */
  const nextDay = () => Object.assign(db.ideas[0], { lapseDay: dateColumn(dayKeyOf(after(real, -1))), dueDate: after(real, -0.01) });

  for (const [name, over, outcome] of [["a strike", {}, "strike"], ["a lost level", { failedAttempts: 1 }, "degraded"]] as const) {
    await asked(over);
    const sent = await notYet("key-1");
    const kept = rows()[0] as { receipt?: { v?: string }; dedupeKey?: string } | undefined;
    const landed = sent.ok && sent.value.outcome.outcome === outcome && rows().length === 1 && kept?.dedupeKey === "review:self:key-1" && kept.receipt?.v === "review-miss/1";
    const sameDay = state();
    const again = await notYet("key-1");
    const held = JSON.stringify(again) === '{"ok":false,"code":"recorded","passed":false}' && state() === sameDay;
    nextDay();
    const before = state();
    const later = await notYet("key-1");
    check(`one key: ${name}, sent again the same day and the next day, is 'recorded' as a miss, changes nothing and counts as no activity`, landed && held && JSON.stringify(later) === JSON.stringify(again) && state() === before && leftForLater === 0, JSON.stringify({ sent, again, later }));
    const phone = await request(() => submitReview({ ideaId: "c", userAnswer: "wrong", answerKey: "self:key-1" })).then(() => null, (err: { code?: string }) => err.code);
    check(`one key: …and submitReview, which the phone calls, refuses it as the ledger's duplicate (${name})`, phone === "P2002" && state() === before, String(phone));

    await asked(over);
    const both = await Promise.all([notYet("key-2"), notYet("key-2")]);
    check(`one key: ${name} sent twice at once lands once`, both.filter((r) => r.ok).length === 1 && both.some((r) => !r.ok && r.code === "recorded" && r.passed === false) && rows().length === 1 && near((db.ideas[0].ease as number) * (outcome === "degraded" ? 12 : 18), 2.84, 0.01) && db.ideas[0].level === (outcome === "degraded" ? 5 : 6), JSON.stringify({ both, card: db.ideas[0] }));
  }

  // The transaction itself, past every look-up: both sends read the card before either wrote.
  const progression = await loadProgressionFresh(USER, real);
  const ward = { code: "w", name: "Ward", effect: { kind: "DEGRADATION_WARD", weeklyCharges: 5 } } as unknown as (typeof progression.fullActiveSkills)[number];
  for (const [outcome, over, skills] of [["strike", {}, []], ["degraded", { failedAttempts: 1 }, []], ["shielded", { failedAttempts: 1 }, [ward]]] as const) {
    await asked(over);
    const preload = { idea: await readReviewIdea("c"), progression: { ...progression, fullActiveSkills: [...skills] }, runs: [] };
    const miss = () => request(() => applyReviewResult("c", false, real, 0, preload, "key-3"));
    const one = await miss();
    nextDay();
    const before = state();
    const two = await miss().then(() => "landed", (err: { code?: string }) => err.code);
    check(`one key: a ${outcome} miss and its row are one write: a second send that read the card first is taken back whole`, one.outcome === outcome && two === "P2002" && state() === before && rows().length === 1, JSON.stringify({ one, two }));
  }

  await asked({ dueDate: after(real, -60), graceEndsAt: graceEndsAt(after(real, -60), 6) });
  for (let d = 60; d >= 1; d--) await recordNightlyRun(USER, after(real, -d));
  const lateMiss = await notYet("key-8");
  check("review: the runs reach a wrong answer through the action: 60 days late with the job running costs the level", lateMiss.ok && lateMiss.value.outcome.outcome === "degraded" && db.ideas[0].level === 5, JSON.stringify(lateMiss));

  await asked();
  const got = () => request(() => reviewCard({ ideaId: "c", answerKey: "key-4", self: "got" }));
  const pass = await got();
  const passedState = state();
  const passAgain = await got();
  check("one key: a pass sent again is 'recorded' as a pass, not 'not-due', and pays once", pass.ok && JSON.stringify(passAgain) === '{"ok":false,"code":"recorded","passed":true}' && state() === passedState, JSON.stringify(passAgain));

  // What an answer adds to the level stands on its row, beside the points the Topic got (level.ts CARD_XP).
  const levelXpOf = (e: Record<string, unknown> | undefined) => (e?.receipt as { levelXp?: number } | undefined)?.levelXp;
  const gained = () => (db.domains[0].totalPoints as number) - 5000;
  check("price: a pass keeps what it adds on its row, once: 4 for a card of 90 days ago never seen since; its points are the Topic's own", pass.ok && pass.value.outcome.outcome === "advanced" && pass.value.outcome.levelXp === 4 && rows().length === 1 && levelXpOf(rows()[0]) === 4 && near(rows()[0].xp as number, gained()) && rows()[0].xp !== 4, JSON.stringify(rows()));
  const seenAt = (days: number) => db.events.push({ userId: USER, source: "REVIEW", sourceId: "c", day: dateColumn(dayKeyOf(after(real, -days))), occurredAt: after(real, -days), xp: 1, detail: "advanced · L5→6", dedupeKey: null });
  await asked();
  seenAt(10);
  await got();
  check("price: …and 3 when it was seen 10 days ago", levelXpOf(rows().at(-1)) === 3, JSON.stringify(rows()));
  await asked({ createdAt: after(real, -0.01) });
  await got();
  check("price: …and 1 right after it was written", levelXpOf(rows().at(-1)) === 1, JSON.stringify(rows()));
  await asked();
  seenAt(10);
  await notYet("key-p1");
  const fixed = await request(() => reviewCard({ ideaId: "c", answerKey: "key-p2", self: "got" }));
  check("price: a miss adds nothing, and getting it right after it adds 1", fixed.ok && rows().length === 3 && levelXpOf(rows()[1]) === undefined && rows()[1].xp === 0 && levelXpOf(rows()[2]) === 1 && near(rows()[2].xp as number, gained()), JSON.stringify({ fixed, rows: rows() }));
  {
    // "I was right" reads the card and its latest row, which the memory database leaves empty.
    const mem = (globalThis as unknown as { prisma: Record<string, object> }).prisma;
    const held = { idea: mem.idea, activityEvent: mem.activityEvent };
    const also = (model: object, op: string, run: () => unknown) => new Proxy(model, { get: (t, name: string) => (name === op ? async () => run() : Reflect.get(t, name)) });
    await asked();
    seenAt(10);
    mem.idea = also(held.idea, "findUnique", () => db.ideas[0]);
    mem.activityEvent = also(held.activityEvent, "findFirst", () => db.events.filter((e) => e.source === "REVIEW").at(-1));
    await notYet("key-p3");
    const counted = await request(() => overrideReview({ ideaId: "c" }));
    Object.assign(mem, held);
    check("price: a miss counted as right adds 3, as the right answer would have, and the miss nothing", counted.ok && rows().length === 3 && levelXpOf(rows()[1]) === undefined && levelXpOf(rows()[2]) === 3, JSON.stringify({ counted, rows: rows() }));
  }

  await asked();
  await notYet("key-5");
  const retry = await notYet("key-6");
  const twoRows = rows().map((e) => e.detail).join();
  const retryAgain = await notYet("key-6");
  check("one key: the day's retry under its own key is a retry, never mistaken for a repeat; its row lands once", retry.ok && retry.value.outcome.outcome === "retry" && twoRows === "strike · L6,retry · L6" && !retryAgain.ok && retryAgain.code === "recorded" && retryAgain.passed === false && rows().length === 2, JSON.stringify({ retry, retryAgain, twoRows }));

  await asked();
  db.events.push({ userId: USER, source: "REVIEW", dedupeKey: "review:self:key-7", detail: null });
  check("one key: a row that names no outcome is 'recorded' with no verdict", JSON.stringify(await notYet("key-7")) === '{"ok":false,"code":"recorded"}');

  // The levels' own read, and the weekly judge.
  const late: LevelingField = { id: "f", level: 0, droppedFrom: null, domains: [{ id: "d", level: 0, totalPoints: 1e6, droppedFrom: null, ideas: Array.from({ length: 6 }, () => ({ level: 6, dueDate: due })) }] };
  const levelOf = (f: LevelingField) => planFieldLevels(f, first).domainLevels.get("d")!;
  check("levels: an outage holds a Domain's level; unknown runs leave the read as it was", levelOf(countedField(late, first, [first])) > levelOf(late) && countedField(late, first, null) === late);
  // Re-pinned 2027-01 (the reward system, 3.7): a missed week costs nothing now. The judge's own rules are pinned with it on.
  const eventsBefore = db.events.length;
  const off = await enforceWeeklyQuotas(USER, first, [first]);
  check("quota: a missed week costs nothing: the nightly job judges none and writes nothing", !STAGNATION_ON && JSON.stringify(off) === '{"status":"skipped","why":"off"}' && db.events.length === eventsBefore);
  const quota = await enforceWeeklyQuotas(USER, first, [first], true);
  check("quota: the week before the first run is skipped as not_running", quota.status === "skipped" && quota.why === "not_running");

  // A Field is judged only on a week it existed for from the start (2026-12-28: each new Field drew Stagnation).
  {
    const weekStart = dayStartOf(weekStartKeyOf(dayKeyOf(first)));
    const lastWeek = dayStartOf(addDays(weekStartKeyOf(dayKeyOf(first)), -7));
    const tuesday = after(weekStart, 1.4);
    const allWeek = Array.from({ length: 7 }, (_, i) => after(lastWeek, i + 0.4));
    const mem = (globalThis as unknown as { prisma: Record<string, unknown> }).prisma;
    const debuffs: { reason: string; magnitude: number }[] = [];
    /** `held`: its cards as the week began (12 unless said); a Field with fewer than 10 owes nothing. */
    let fields: { id: string; name: string; createdAt: Date; added: number; held?: number }[] = [];
    mem.field = {
      findMany: async ({ select }: { select: Record<string, unknown> }) =>
        fields.map((f) => ({ id: f.id, name: f.name, level: 0, ...(select.createdAt ? { createdAt: f.createdAt } : {}), domains: [{ level: 0, _count: { ideas: f.added } }] })),
    };
    mem.domain = { findMany: async () => fields.map((f) => ({ fieldId: f.id, _count: { ideas: f.held ?? 12 } })) };
    mem.activeDebuff = {
      findFirst: async () => null,
      create: async ({ data }: { data: { reason: string; magnitude: number } }) => {
        debuffs.push(data);
        return data;
      },
    };
    const judge = async (next: typeof fields) => {
      fields = next;
      debuffs.length = 0;
      db.events = db.events.filter((e) => e.dedupeKey !== quotaPassKey(dayKeyOf(lastWeek)));
      return { got: await enforceWeeklyQuotas(USER, tuesday, allWeek, true), debuffs: [...debuffs] };
    };
    const old = { id: "old", name: "Finance", createdAt: after(lastWeek, -30), added: 5 };
    const sunday = await judge([old, { id: "s", name: "Sunday's", createdAt: after(lastWeek, 6.5), added: 1 }]);
    const late = await judge([{ id: "t", name: "Tuesday's", createdAt: after(weekStart, 1.2), added: 0 }]);
    check(
      "quota: a Field made late in the judged week, or after it closed, is not judged on that week: no Stagnation",
      sunday.got.status === "clear" && sunday.got.fields === 1 && sunday.debuffs.length === 0 && late.got.status === "clear" && late.got.fields === 0 && late.debuffs.length === 0,
      JSON.stringify({ sunday, late })
    );
    const short = await judge([{ ...old, added: 1 }, { id: "m", name: "Monday's", createdAt: lastWeek, added: 0 }, { id: "s", name: "Sunday's", createdAt: after(lastWeek, 6.5), added: 0 }]);
    check(
      "quota: a Field that had the whole week and came up short still is, and only those Fields are named and counted",
      short.got.status === "penalised" && short.got.shortFields.join() === "Finance,Monday's" && near(short.got.magnitude, 0.16) && short.debuffs.length === 1 && short.debuffs[0].reason === "QUOTA_MISSED: Finance, Monday's",
      JSON.stringify(short)
    );

    // A passed week is ruled on once: the standings are today's, so a later night would read a different week.
    const wednesday = after(weekStart, 2.4);
    const again = async (next: typeof fields) => {
      fields = next;
      return enforceWeeklyQuotas(USER, wednesday, allWeek, true);
    };
    const met = await judge([{ ...old, added: 2 }]);
    const archived = await again([{ ...old, added: 0 }]);
    const row = db.events.filter((e) => e.dedupeKey === quotaPassKey(dayKeyOf(lastWeek)));
    check(
      "quota: a week judged clear stays clear: two cards archived the next day bring no Stagnation, and the record pays nothing and holds no streak",
      met.got.status === "clear" && archived.status === "skipped" && archived.why === "already_run" && debuffs.length === 0 && row.length === 1 && row[0].xp === 0 && row[0].sink === "NONE" && row[0].countsForStreak === false,
      JSON.stringify({ met, archived, debuffs, row })
    );
    mem.fieldMaintenance = { findMany: async () => [{ fieldId: "old" }] };
    invalidateAll();
    const excused = await judge([{ ...old, added: 0 }]);
    delete mem.fieldMaintenance;
    invalidateAll();
    const back = await again([{ ...old, added: 0 }]);
    check(
      "quota: a week excused by maintenance stays excused when the Field comes back a day later",
      excused.got.status === "skipped" && excused.got.why === "no_fields" && back.status === "skipped" && back.why === "already_run" && debuffs.length === 0,
      JSON.stringify({ excused, back })
    );
    fields = [{ ...old, added: 0 }];
    debuffs.length = 0;
    const nextWeek = await enforceWeeklyQuotas(USER, after(tuesday, 7), Array.from({ length: 7 }, (_, i) => after(weekStart, i + 0.4)), true);
    check("quota: the record is that week's alone: the next week is judged on its own", nextWeek.status === "penalised" && debuffs.length === 1, JSON.stringify(nextWeek));

    // What the bell and the Library read: the same Fields the judge will count.
    fields = [{ ...old, added: 0 }, { id: "n", name: "New", createdAt: after(weekStart, 0.3), added: 0 }];
    invalidateAll();
    const owing = await loadWeeklyQuotas(USER, tuesday);
    invalidateAll();
    const later = await loadWeeklyQuotas(USER, after(tuesday, 7));
    check(
      "quota: a Field made this week owes nothing yet, so the bell counts only the old one; from the next Monday it owes too",
      owing.map((q) => q.fieldId).join() === "old" && later.map((q) => q.fieldId).join() === "old,n",
      JSON.stringify({ owing, later })
    );

    // A Field owes only once it has 10 cards, and a goal's never does: a first card, or a finished goal, opens no debt.
    fields = [{ ...old, added: 0, held: 9 }, { ...old, id: "ten", name: "Ten", added: 0, held: 10 }, { ...old, id: "g", name: "The goal's", added: 0, held: 40 }];
    let goalSet = after(lastWeek, -31);
    mem.yearGoal = { findMany: async () => [] };
    mem.goalPlan = { findMany: async () => [{ fieldId: "g", createdAt: goalSet }] };
    const bell = async () => {
      invalidateAll();
      return (await loadWeeklyQuotas(USER, tuesday)).map((q) => q.fieldId).join();
    };
    const asks = await bell();
    const judged = await judge(fields);
    check("quota: 9 cards owe nothing, 10 do, and a goal's Field never does: in the bell and in the judge alike", asks === "ten" && judged.got.status === "penalised" && judged.got.shortFields.join() === "Ten", JSON.stringify({ asks, judged }));
    const spared = await judge(fields.filter((f) => f.id !== "ten"));
    check("quota: with only small Fields and goals' the week passes, with no Stagnation", spared.got.status === "skipped" && spared.got.why === "no_fields" && spared.debuffs.length === 0 && db.events.some((e) => e.dedupeKey === quotaPassKey(dayKeyOf(lastWeek))), JSON.stringify(spared));
    fields = [{ ...old, id: "g", name: "Finance", added: 0, held: 40 }];
    goalSet = after(lastWeek, -3);
    const kept = await bell();
    const ruled = await judge(fields);
    check("quota: a goal set on a Field you already had doesn't end what that Field owes, in the bell or in the judge", kept === "g" && ruled.got.status === "penalised" && ruled.got.shortFields.join() === "Finance", JSON.stringify({ kept, ruled }));
    mem.goalPlan = {
      findMany: async () => {
        throw new Error("the GoalPlan table can't be read");
      },
    };
    const { error } = console;
    console.error = () => {};
    const unread = await bell();
    console.error = error;
    check("quota: when the goals can't be read, the bell counts as it did before goals", unread === "g", unread);
    invalidateAll();
    delete mem.goalPlan;
    delete mem.yearGoal;
    delete mem.domain;
    delete mem.field;
    // A gap costs a Field nothing: DOUBT is off, and one stored before is not read. SHAKEN, a Boss lost, stands.
    {
      const written: string[] = [];
      const until = after(tuesday, 2);
      mem.activeDebuff = {
        create: async ({ data }: { data: { kind: string } }) => void written.push(data.kind),
        findMany: async () => [
          { kind: "DOUBT", magnitude: 0.08, reason: "STREAK_BROKEN", expiresAt: until },
          { kind: "SHAKEN", magnitude: 0.1, reason: "BOSS_LOST", expiresAt: until },
        ],
      };
      await applyDebuff(USER, "DOUBT", "STREAK_BROKEN", tuesday);
      await applyDebuff(USER, "SHAKEN", "BOSS_LOST", tuesday);
      const read = await loadActiveDebuffs(USER, tuesday);
      check("streak: DOUBT is off: none is written after a gap, a stored one is not read, and SHAKEN stays", !DOUBT_ON && written.join() === "SHAKEN" && read.map((r) => r.kind).join() === "SHAKEN", JSON.stringify([written, read]));
    }
    delete mem.activeDebuff;
  }

  // A wipe and the 'everything' reset delete life-launch's row, and nothing writes it again. The life that starts
  // after them must still have its weeks judged, by a page load and by the nightly job (2026-12-28: neither ever did).
  {
    const mem = (globalThis as unknown as { prisma: Record<string, unknown> }).prisma;
    const wrote = mem.$executeRaw;
    const keep = { judge: process.env.XTNL_LIFE_JUDGE, launch: process.env.XTNL_LIFE_LAUNCH_DAY };
    const quiet = console.error;
    const now = new Date("2027-01-26T02:00:00Z"); // Tue 26 Jan, 13:00 in Sydney: three weeks from 28 Dec have closed
    const lazy = (run: () => unknown) => ({ run, then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no) });
    const weeks = () => [...new Set(db.events.filter((e) => e.source === "WEEK").map((e) => String(e.dedupeKey).split(":")[2]))].sort().join();
    const from = async (epoch: string) => {
      mem.lifeSettings = { findUnique: async () => ({ epochDay: new Date(`${epoch}T00:00:00Z`), settledThroughDay: new Date("2027-01-24T00:00:00Z") }) };
      resetDb();
      invalidateAll();
      await maybeJudgeWeeks(`page-${epoch}`, now);
      const page = weeks();
      resetDb();
      invalidateAll();
      const answer = await runLifeCron(new Request("https://x.test/api/cron/life", { headers: { authorization: "Bearer k" } }), {
        env: { CRON_SECRET: "k", XTNL_LIFE_JUDGE: "1" },
        now: () => now,
        userId: () => `cron-${epoch}`,
        settle: async () => ({ launched: true, wrote: false, cursorBefore: null, cursorAfter: null, plans: [], refused: null }),
      });
      return { page, cron: weeks(), judge: ((await answer.json()) as { judge: { skipped?: string } }).judge };
    };
    process.env.XTNL_LIFE_JUDGE = "1";
    delete process.env.XTNL_LIFE_LAUNCH_DAY;
    mem.$executeRaw = () => lazy(() => 1); // the life-mint lock
    console.error = () => {}; // the moments' and the roadmap's own reads, which this client has no rows for
    try {
      const fresh = await from("2026-12-28");
      const early = await from("2026-09-20");
      const three = "2026-W53,2027-W01,2027-W02";
      check("weeks: a life begun after a wipe has its closed weeks judged, by a page load and by the nightly job, with no launch row", fresh.page === three && fresh.cron === three && !fresh.judge.skipped, JSON.stringify(fresh));
      check("weeks: a life from before the launch day with no launch row still waits for life-launch", early.page === "" && early.cron === "" && early.judge.skipped === "life launch not finished", JSON.stringify(early));
    } finally {
      console.error = quiet;
      mem.$executeRaw = wrote;
      delete mem.lifeSettings;
      if (keep.judge === undefined) delete process.env.XTNL_LIFE_JUDGE;
      else process.env.XTNL_LIFE_JUDGE = keep.judge;
      if (keep.launch !== undefined) process.env.XTNL_LIFE_LAUNCH_DAY = keep.launch;
      resetDb();
      invalidateAll();
    }
  }
}

live()
  .catch((err: unknown) => check("the in-memory run finished", false, err instanceof Error ? (err.stack ?? err.message) : String(err)))
  .finally(() => {
    console.log(`\nforgetting-check: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
