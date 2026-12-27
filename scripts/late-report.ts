/**
 * What being late actually costs, as one table.
 *
 *   npx tsx scripts/late-report.ts
 *
 * Not a check — it asserts nothing and never fails. The rules it prints are
 * held by scripts/leveling-check.ts, spacing-check.ts and forgetting-check.ts
 * across some twelve hundred assertions; that is proof, but proof you cannot
 * read. This prints the same arithmetic as a ladder, so the punishment can be
 * judged against what it was meant to be rather than inferred from a wall of
 * PASS lines.
 *
 * Two paths cost a level, and they are deliberately different:
 *
 *   answering wrong   a miss, with grace. The first miss of a life day tightens
 *                     the card's ease and marks the cycle; the second lapsed
 *                     cycle in a row costs the level. Past grace, one miss
 *                     costs it outright.
 *   never answering   the nightly pass reads the forgetting curve. Nothing is
 *                     taken inside grace; after it the card sheds a level for
 *                     every FORGET_BAND of recall lost below 90%.
 */
import {
  DESIGN_RETENTION,
  FORGET_BAND,
  daysToForget,
  levelLossPoints,
  retrievability,
  stabilityOf,
} from "../src/lib/forgetting";
import { EASE_DEFAULT, GRACE_FLOOR_DAYS, MAX_LEVEL, baseIntervalDays, graceDays, reviewLevelBase } from "../src/lib/xp";

const pad = (s: string | number, n: number) => String(s).padStart(n);
const days = (d: number | null) => (d === null ? "—" : d >= 365 ? `${(d / 365).toFixed(1)}y` : d >= 1 ? `${Math.round(d)}d` : "<1d");

console.log("");
console.log("WHAT A LATE CARD LOSES — ease 1.0, no skill modifiers");
console.log("");
console.log("  Lv  interval   grace    1st level   2nd level   3rd level   pts/level");
console.log("  " + "-".repeat(72));
for (let L = 2; L <= MAX_LEVEL; L++) {
  const grace = Math.max(graceDays(L), GRACE_FLOOR_DAYS);
  const cells = [1, 2, 3].map((n) => days(daysToForget(L, n, 0, EASE_DEFAULT)));
  console.log(
    `  ${pad(L, 2)}  ${pad(days(baseIntervalDays(L)), 8)}  ${pad(days(grace), 6)}   ${pad(cells[0], 9)}   ${pad(cells[1], 9)}   ${pad(cells[2], 9)}   ${pad(levelLossPoints(L).toFixed(1), 9)}`
  );
}
console.log("");
console.log(`  grace is never under ${GRACE_FLOOR_DAYS} days (xp.ts GRACE_FLOOR_DAYS), so a card answered wrong`);
console.log("  within 72 h of falling due never costs a level, whatever its level says.");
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
console.log(`  a card is scheduled to be ${(DESIGN_RETENTION * 100).toFixed(0)}% remembered on the day it falls due, and sheds`);
console.log(`  one level for every ${(FORGET_BAND * 100).toFixed(1)} points of recall it loses below that.`);
console.log("");

console.log("ANSWERING WRONG — the two-strike path, a card at level 6");
console.log("");
const rows: [string, string, string][] = [
  ["1st miss, within grace", "lapse", "ease x0.85, cycle marked, due tomorrow, level kept"],
  ["2nd miss, next day", "degrade", "level 6 -> 5, strikes cleared, due tomorrow"],
  ["right answer after a miss", "relearn", "level kept, back at 30% of its eased interval"],
  ["same-day retry after a miss", "retry", "nothing: a day holds one lapse"],
  ["1st miss, past grace", "degrade", "level 6 -> 5 outright"],
];
for (const [when, kind, effect] of rows) console.log(`  ${when.padEnd(27)} ${kind.padEnd(9)} ${effect}`);
console.log("");
console.log(`  losing level 6 takes back ${levelLossPoints(6).toFixed(1)} points — exactly what the review that earned`);
console.log(`  it paid (reviewLevelBase(5) = ${reviewLevelBase(5).toFixed(1)}), so a level is never worth more lost than gained.`);
console.log("");
