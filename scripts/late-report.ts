/**
 * What being late actually costs, as one table.
 *
 *   npx tsx scripts/late-report.ts
 *
 * Not a check — it asserts nothing and never fails. The rules it prints are
 * held by scripts/leveling-check.ts, spacing-check.ts and forgetting-check.ts;
 * that is proof, but proof you cannot read. This prints the same arithmetic as a ladder, so the punishment can be
 * judged against what it was meant to be rather than inferred from a wall of
 * PASS lines.
 *
 * Two paths cost a level, and they are deliberately different:
 *
 *   answering wrong   only the first miss of a life day counts: it tightens the
 *                     card's ease and marks the cycle. A second such day with no
 *                     clean recall between costs the level, inside grace too.
 *                     Past grace, one miss costs it outright; only nights the
 *                     nightly pass ran count as lateness.
 *   never answering   the nightly pass reads the forgetting curve. Nothing is
 *                     taken inside grace; after it the card is down a level for
 *                     every FORGET_BAND of recall lost below 90%. Only nights the
 *                     pass ran count, and a clean right answer takes back what it
 *                     took; after a miss in the cycle nothing comes back.
 *
 * The outcomes are computed by the functions the app runs, not typed in.
 */
// srs.ts reaches a roadmap module: no model call may run from here.
import "./_no-model";
import {
  DESIGN_RETENTION,
  FORGET_BAND,
  daysToForget,
  forgetDedupeKey,
  levelLossPoints,
  retrievability,
  stabilityOf,
} from "../src/lib/forgetting";
import { degradeDataOf, missKindOf, passPlanOf, restoredLevelOf, strikeDataOf } from "../src/lib/srs";
import { reachableDays } from "../src/lib/nightly-runs";
import { EASE_DEFAULT, GRACE_FLOOR_DAYS, MASTERY_BONUS, MASTERY_LEVEL, MAX_LEVEL, baseIntervalDays, graceDays, graceEndsAt, reviewLevelBase } from "../src/lib/xp";

const pad = (s: string | number, n: number) => String(s).padStart(n);
const days = (d: number | null) => (d === null ? "—" : d >= 365 ? `${(d / 365).toFixed(1)}y` : d >= 1 ? `${Math.round(d)}d` : "<1d");

console.log("");
console.log("WHAT A CARD NEVER ANSWERED LOSES — by days past due, ease 1.0, no skill modifiers");
console.log("");
console.log("  Lv  interval   grace    1st level   2nd level   3rd level   pts/level");
console.log("  " + "-".repeat(72));
for (let L = 2; L <= MAX_LEVEL; L++) {
  const grace = graceDays(L);
  const cells = [1, 2, 3].map((n) => days(daysToForget(L, n, 0, EASE_DEFAULT)));
  console.log(
    `  ${pad(L, 2)}  ${pad(days(baseIntervalDays(L)), 8)}  ${pad(days(grace), 6)}   ${pad(cells[0], 9)}   ${pad(cells[1], 9)}   ${pad(cells[2], 9)}   ${pad(levelLossPoints(L).toFixed(1), 9)}`
  );
}
console.log("");
console.log(`  grace is never under ${GRACE_FLOOR_DAYS} days (xp.ts GRACE_FLOOR_DAYS), so a card left alone loses nothing within`);
console.log(`  ${GRACE_FLOOR_DAYS * 24} h of falling due. Losing level ${MASTERY_LEVEL} also takes back the mastery bonus (${MASTERY_BONUS} points).`);
console.log("  Intervals are the ladder's: at levels 5 to 8 the app moves each by up to a quarter either way.");
console.log("");

console.log("RECALL AS IT DECAYS — share remembered, by days past due");
console.log("");
const marks = [0, 1, 3, 7, 14, 30, 90, 365];
console.log("  Lv  " + marks.map((m) => pad(`${m}d`, 7)).join(""));
console.log("  " + "-".repeat(4 + marks.length * 7));
for (const L of [2, 4, 6, 8, 10, 12, 16, 20]) {
  const S = stabilityOf(L, EASE_DEFAULT);
  const I = baseIntervalDays(L);
  const row = marks.map((m) => pad(`${(retrievability(I + m, S) * 100).toFixed(0)}%`, 7)).join("");
  console.log(`  ${pad(L, 2)}  ${row}`);
}
console.log("");
console.log(`  a card is scheduled to be ${(DESIGN_RETENTION * 100).toFixed(0)}% remembered on the day it falls due. Past its`);
console.log(`  grace it is down one level for every ${(FORGET_BAND * 100).toFixed(1)} points of recall lost below that.`);
console.log("");

console.log("ANSWERING WRONG — a card at level 6, no skill modifiers and no ward");
console.log("");
const DAY = 86_400_000;
const STRIKES = 2; // srs.ts STRIKE_LIMIT, before any STRIKE_TOLERANCE skill
const due = new Date("2026-03-02T09:00:00Z");
const at = (d: number) => new Date(due.getTime() + d * DAY);
const card = { id: "card", level: 6, ease: EASE_DEFAULT, cleanStreak: 0, failedAttempts: 0, cycleMissed: false, lapseDay: null as Date | null, dueDate: due, graceEndsAt: graceEndsAt(due, 6) as Date | null };
type Card = typeof card;
const inDays = (from: Date, to: Date) => {
  const n = Math.round((to.getTime() - from.getTime()) / DAY);
  return n === 1 ? "tomorrow" : `in ${n} days`;
};
/** The nightly pass every night since the card fell due. */
const nights = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 2, 3 + i)));
/** A miss as applyReviewResult writes it: the card after it, and the line. */
const miss = (c: Card, now: Date, runs: Date[] = nights): [Card, string, string] => {
  const kind = missKindOf(c, now, STRIKES, runs);
  if (kind === "retry") return [c, kind, "nothing changes: a day holds one lapse"];
  const next: Card = { ...c, ...(kind === "lapse" ? strikeDataOf(c, now) : degradeDataOf(c, now, 0)) };
  return [next, kind, `level ${c.level === next.level ? `${c.level} kept` : `${c.level} -> ${next.level}`}, ease ${c.ease.toFixed(2)} -> ${next.ease.toFixed(2)}, due ${inDays(now, next.dueDate)}`];
};
const [struck, k1, e1] = miss(card, at(0));
const [, k2, e2] = miss(struck, at(0.1));
const [, k3, e3] = miss(struck, at(1));
const [, k4, e4] = miss(card, at(graceDays(6) + 1));
const [, k5, e5] = miss(card, at(60), [at(60)]);
const relearn = passPlanOf(struck, at(0.1), 1, 0);
const rows: [string, string, string][] = [
  ["1st miss, within grace", k1, e1],
  ["wrong again the same day", k2, e2],
  ["right answer after a miss", relearn.step.kind, `level ${relearn.data.level} kept, back ${inDays(at(0.1), relearn.dueDate)}`],
  ["wrong again the next day", k3, e3],
  ["1st miss, past grace", k4, e4],
  ["60 days late, app was away", k5, e5],
];
for (const [when, kind, effect] of rows) console.log(`  ${when.padEnd(27)} ${kind.padEnd(10)} ${effect}`);
console.log("");
console.log(`  losing level 6 takes back ${levelLossPoints(6).toFixed(1)} points: the base of the review that earned it`);
console.log(`  (reviewLevelBase(5) = ${reviewLevelBase(5).toFixed(1)}). What combo or skills added to that review is kept.`);
console.log("");

console.log("WHEN THE FORECAST WAS WRONG, OR THE APP WAS AWAY");
console.log("");
const keys = [1, 2, 3, 4].map((n) => forgetDedupeKey("card", due, n));
const fallen = { ...card, level: 1 };
const back = restoredLevelOf(fallen, keys);
console.log(`  a level-5 card forgotten down to level 1, then answered right: judged at level ${back}, up to ${passPlanOf({ ...fallen, level: back }, at(60), 1, 0).data.level}, its points back.`);
console.log(`  60 days with no nightly pass, then one: ${reachableDays(due, at(60), [at(60)])} days count, so nothing is taken.`);
console.log(`  the same level-5 card, answered wrong before the pass took those levels: a right answer relearns it at level ${restoredLevelOf({ ...fallen, cycleMissed: true }, keys)}, and nothing comes back.`);
console.log("");
