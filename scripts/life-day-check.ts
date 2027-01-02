/**
 * The one day clock (src/lib/life-day.ts) and the knowledge sites cut over
 * to it: due.ts, format-date.ts and the per-Field streak shim.
 *
 * No database: every case is a fixed instant in a named zone, so the checks
 * mean the same thing on any machine and in any server zone. Australia/Sydney
 * has DST (it starts 4 Oct 2026 and ends 4 Apr 2027); Brisbane never does.
 *
 *   npx tsx scripts/life-day-check.ts
 */
import {
  LIFE_TZ,
  DAY_START_HOUR,
  addDays,
  dateColumn,
  dayEndOf,
  dayKeyOf,
  dayStartOf,
  daysBetween,
  keyOfDateColumn,
  weekKeyOf,
  weekStartKeyOf,
  weekStartOf,
  weekdayOf,
  zonedToInstant,
} from "../src/lib/life-day";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { dueCutoff, isDue, daysUntilDue, formatDue } from "../src/lib/due";
import { formatExpiry, formatDay } from "../src/lib/format-date";
import { fieldStreakStep, FIELD_STREAK_CUTOVER_DAY } from "../src/lib/streak-curve";
import { RESET_SCOPES, RESET_SCOPE_ORDER } from "../src/lib/reset-scopes";

const SYD = "Australia/Sydney";
const BNE = "Australia/Brisbane";
const HOUR = 3_600_000;
const MIN = 60_000;

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const iso = (d: Date) => d.toISOString();

console.log(`LIFE_TZ = ${LIFE_TZ}, DAY_START_HOUR = ${DAY_START_HOUR}\n`);

// ── The 04:00 edge ────────────────────────────────────────────────────────
for (const tz of [SYD, BNE]) {
  const four = zonedToInstant(2026, 10, 10, 4, tz);
  const before = new Date(four.getTime() - MIN);
  const a = dayKeyOf(before, tz);
  const b = dayKeyOf(four, tz);
  check(`${tz}: 03:59 and 04:00 local fall on different days`, a === "2026-10-09" && b === "2026-10-10", `${a} | ${b}`);
}
{
  // 00:40 still belongs to the evening before.
  const late = zonedToInstant(2026, 10, 10, 0, SYD);
  const k = dayKeyOf(new Date(late.getTime() + 40 * MIN), SYD);
  check("00:40 local counts for the previous evening", k === "2026-10-09", k);
}

// ── Day lengths across DST ────────────────────────────────────────────────
{
  const len = (key: string, tz: string) => (dayEndOf(key, tz).getTime() - dayStartOf(key, tz).getTime()) / HOUR;
  const start = len("2026-10-03", SYD);
  const end = len("2027-04-03", SYD);
  check("Sydney: life day 2026-10-03 lasts 23 h (DST starts)", start === 23, `${start} h`);
  check("Sydney: life day 2027-04-03 lasts 25 h (DST ends)", end === 25, `${end} h`);
  check("Sydney: an ordinary day lasts 24 h", len("2026-10-06", SYD) === 24);

  let bad = 0;
  let key = "2026-01-01";
  for (let i = 0; i < 800; i++, key = addDays(key, 1)) if (len(key, BNE) !== 24) bad++;
  check("Brisbane: every life day over 800 days lasts 24 h", bad === 0, `${bad} off`);
}

// ── Weeks ─────────────────────────────────────────────────────────────────
{
  const monday4 = zonedToInstant(2026, 10, 12, 4, SYD); // Monday 12 Oct 2026, 04:00 AEDT
  const monday359 = new Date(monday4.getTime() - MIN);
  const prevWeek = weekStartOf(monday359, SYD);
  const thisWeek = weekStartOf(monday4, SYD);
  check(
    "Monday 03:59 local belongs to the previous week",
    iso(prevWeek) === iso(dayStartOf("2026-10-05", SYD)) && weekKeyOf(dayKeyOf(monday359, SYD)) === "2026-W41",
    `${iso(prevWeek)} ${weekKeyOf(dayKeyOf(monday359, SYD))}`
  );
  check(
    "Monday 04:00 local starts a new week",
    iso(thisWeek) === iso(monday4) && weekKeyOf(dayKeyOf(monday4, SYD)) === "2026-W42",
    `${iso(thisWeek)} ${weekKeyOf(dayKeyOf(monday4, SYD))}`
  );
  check("weekdayOf: 2026-10-05 is a Monday, 2026-10-11 a Sunday", weekdayOf("2026-10-05") === 1 && weekdayOf("2026-10-11") === 7);
  check("ISO week across the year edge: 2027-01-01 is 2026-W53", weekKeyOf("2027-01-01") === "2026-W53", weekKeyOf("2027-01-01"));

  // The quota judges "the week that just closed" by stepping calendar days
  // (field-quota.ts), so a DST change inside the week cannot move its start.
  const now = zonedToInstant(2026, 10, 7, 12, SYD);
  const lastWeek = dayStartOf(addDays(weekStartKeyOf(dayKeyOf(now, SYD)), -7), SYD);
  check(
    "last week's start is Monday 04:00 local even across the DST change",
    dayKeyOf(lastWeek, SYD) === "2026-09-28" && iso(lastWeek) === iso(zonedToInstant(2026, 9, 28, 4, SYD)),
    iso(lastWeek)
  );
  const gapHours = (weekStartOf(now, SYD).getTime() - lastWeek.getTime()) / HOUR;
  check("that week really was 167 h long", gapHours === 167, `${gapHours} h`);
}

// ── Round trips ───────────────────────────────────────────────────────────
for (const tz of [SYD, BNE]) {
  let bad = 0;
  let key = "2026-01-01";
  for (let i = 0; i < 800; i++, key = addDays(key, 1)) {
    if (dayKeyOf(dayStartOf(key, tz), tz) !== key) bad++;
    if (dayKeyOf(new Date(dayEndOf(key, tz).getTime() - 1), tz) !== key) bad++;
  }
  check(`${tz}: dayKeyOf(dayStartOf(k)) == k for 800 consecutive keys`, bad === 0, `${bad} off`);
}
{
  let bad = 0;
  let key = "2025-12-25";
  for (let i = 0; i < 800; i++, key = addDays(key, 1)) if (keyOfDateColumn(dateColumn(key)) !== key) bad++;
  check("dateColumn and keyOfDateColumn round-trip", bad === 0);
  check("addDays / daysBetween over month and year edges", addDays("2026-12-31", 1) === "2027-01-01" && daysBetween("2026-02-27", "2026-03-02") === 3);
}

// ── Brisbane is a fixed +10:00 zone ───────────────────────────────────────
{
  let bad = 0;
  const t0 = Date.UTC(2026, 0, 1);
  // Every 37 minutes for two years: hits every hour of every day.
  for (let t = t0; t < t0 + 730 * 24 * HOUR; t += 37 * MIN) {
    const d = new Date(t);
    if (dayKeyOf(d, BNE) !== dayKeyOf(d, "Etc/GMT-10")) bad++;
  }
  check("Brisbane equals a fixed +10:00 zone", bad === 0, `${bad} disagreements`);
}

// ── Due: a card is reviewable from 04:00 local on its day ─────────────────
{
  const due = new Date("2026-10-06T21:00:00Z"); // 07:00 AEST on the 7th
  check("Brisbane: not due at 03:59:59 AEST", !isDue(due, new Date("2026-10-06T17:59:59.999Z"), BNE));
  check("Brisbane: due from 04:00 AEST (2026-10-06T18:00Z)", isDue(due, new Date("2026-10-06T18:00:00Z"), BNE));
  // Sydney is on AEDT by then, so its 04:00 comes an hour earlier.
  check("Sydney: due from 04:00 AEDT (2026-10-06T17:00Z)", isDue(due, new Date("2026-10-06T17:00:00Z"), SYD) && !isDue(due, new Date("2026-10-06T16:59:59Z"), SYD));

  const now = new Date("2026-10-06T23:30:00Z"); // 09:30 on the 7th, Brisbane
  const cutoff = dueCutoff(now, BNE);
  check(
    "dueCutoff is the last millisecond of the life day",
    cutoff.getTime() === dayEndOf("2026-10-07", BNE).getTime() - 1,
    iso(cutoff)
  );
  // A card due at 02:00 on the 8th is still the 7th's life day.
  check("a card due at 02:00 local counts for the day before", isDue(new Date("2026-10-07T16:00:00Z"), now, BNE));
  check(
    "daysUntilDue compares life days, not hours",
    daysUntilDue(new Date("2026-10-07T18:00:00Z"), now, BNE) === 1 && daysUntilDue(new Date("2026-10-05T20:00:00Z"), now, BNE) === -1,
    `${daysUntilDue(new Date("2026-10-07T18:00:00Z"), now, BNE)} / ${daysUntilDue(new Date("2026-10-05T20:00:00Z"), now, BNE)}`
  );
  check("formatDue labels by life day", formatDue(new Date("2026-10-07T12:00:00Z"), now, BNE).label === "Due today");
}

// ── The per-Field streak shim ─────────────────────────────────────────────
{
  const cut = "2026-10-05";
  check("gap 2 before the cut-over continues", fieldStreakStep("2026-10-03", "2026-10-05", cut) === "continued");
  check("gap 2 after the cut-over breaks", fieldStreakStep("2026-10-06", "2026-10-08", cut) === "broken");
  check("gap 1 always continues", fieldStreakStep("2026-10-07", "2026-10-08", cut) === "continued");
  check("gap 3 before the cut-over still breaks", fieldStreakStep("2026-10-01", "2026-10-04", cut) === "broken");
  check("same day is a no-op", fieldStreakStep("2026-10-08", "2026-10-08", cut) === "same");
  check("a UTC date ahead of the life day is a no-op, never a break", fieldStreakStep("2026-10-09", "2026-10-08", cut) === "same");
  check(
    `the shipped cut-over day is a real day key (${FIELD_STREAK_CUTOVER_DAY})`,
    /^\d{4}-\d{2}-\d{2}$/.test(FIELD_STREAK_CUTOVER_DAY) && keyOfDateColumn(dateColumn(FIELD_STREAK_CUTOVER_DAY)) === FIELD_STREAK_CUTOVER_DAY
  );
}

// ── Deterministic rendering ───────────────────────────────────────────────
{
  const d = new Date("2026-10-06T21:00:00Z");
  const a = formatExpiry(d);
  const b = formatExpiry(d, LIFE_TZ);
  check("formatExpiry: the default equals LIFE_TZ passed explicitly", a === b, `${a} | ${b}`);
  const bne = formatExpiry(d, BNE);
  check("formatExpiry renders local time, not UTC", bne.includes("7 Oct") && bne.includes("07:00"), bne);
  check("formatDay renders the local date", formatDay(d, BNE).includes("7 Oct"), formatDay(d, BNE));
}

// ── Glue around the clock (source guards) ─────────────────────────────────
// notifications.ts, DangerZone.tsx and AppNav.tsx load Prisma or React, which
// a check must not, so these read the files instead of running them.
{
  const ROOT = resolve(__dirname, "..");
  const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
  /** Source without comments, so a guard never trips on prose about the old behaviour. */
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  // The feed prints LIFE_TZ times and the 04:00 edge, never UTC or midnight.
  const feed = code(read("src/lib/notifications.ts"));
  check("notifications: no time is labelled UTC (formatExpiry renders LIFE_TZ)", !/\bUTC\b/.test(feed));
  check(
    "notifications: the day's edge comes from DAY_START_HOUR, not 'midnight'",
    !/midnight/i.test(feed) && /DAY_START_HOUR/.test(feed) && (feed.match(/until \$\{DAY_EDGE\}/g) ?? []).length >= 2
  );
  check("AttestationForm: the limit is described per life day", !/UTC day/.test(read("src/components/skills/AttestationForm.tsx")));

  // Every scope the server accepts has a button, 'life' included.
  const keys = Object.keys(RESET_SCOPES).sort().join(",");
  check(
    "RESET_SCOPE_ORDER lists every reset scope exactly once",
    [...RESET_SCOPE_ORDER].sort().join(",") === keys && RESET_SCOPE_ORDER.includes("life"),
    RESET_SCOPE_ORDER.join(",")
  );
  const danger = code(read("src/components/taxonomy/DangerZone.tsx"));
  check(
    "DangerZone renders the shared RESET_SCOPE_ORDER, not a local list",
    /RESET_SCOPE_ORDER\.map\(/.test(danger) && !/\bSCOPE_ORDER\s*[:=]/.test(danger)
  );
  check(
    "DangerZone shows the life counts getResetPreview returns",
    ["tasks", "taskInstances", "activityEvents"].every((k) => danger.includes(`"${k}"`))
  );

  // The audit stays read-only, and its double-pay query can see a paid auto task.
  const sql = read("scripts/life-audit.sql").replace(/--.*$/gm, "");
  const statements = sql.split(";").map((s) => s.trim()).filter(Boolean);
  check(
    "life-audit.sql: a READ ONLY transaction, rolled back, with nothing but SELECTs inside",
    /^BEGIN TRANSACTION READ ONLY$/i.test(statements[0] ?? "") &&
      /^ROLLBACK$/i.test(statements[statements.length - 1] ?? "") &&
      statements.slice(1, -1).every((s) => /^(SELECT|WITH)\b/i.test(s)) &&
      !/\b(INSERT|UPDATE|DELETE|MERGE|ALTER|DROP|TRUNCATE|CREATE|GRANT|REVOKE|COPY|CALL)\b/i.test(sql),
    `${statements.length} statements`
  );
  const doublePay = statements.find((s) => s.includes("'shared sourceId'")) ?? "";
  check(
    "life-audit.sql: the double-pay query also flags an auto (study-linked) task that paid TRACK",
    doublePay.includes("'auto task paid'") &&
      /"autoMetric" IS NOT NULL/.test(doublePay) &&
      /e\.source = 'TASK'/.test(doublePay) &&
      /e\.sink = 'TRACK'/.test(doublePay) &&
      /COALESCE\(e\."templateId", i\."templateId"\)/.test(doublePay)
  );

  // npm run life:check runs every pure life check (M2 appends settlement, Duty, the Duty
  // actions and the rituals after character-check; the roadmap appends its seven checks
  // after the rituals, roadmap.md Acceptance; goals-close follows character (the rev-3 fix
  // round's lane L check); roadmap revision 4 appends roadmap-invite and roadmap-hostile
  // after the seven, roadmap-rev4.md Acceptance), and the backfill has its script.
  // At rev-4 integration (roadmap-contracts.md §16.6) the two checks that print PENDING
  // lines run with --strict, so a lane's open item left behind fails life:check.
  // Roadmap revision 5 (roadmap-topic-map.md, "New checks, joined to life:check"): roadmap-goals-check runs right
  // after the rituals, then roadmap-topics-check and roadmap-grounding-check (lane 6), before the roadmap checks
  // (roadmap-contract-check pins the tail from roadmap-contract on).
  // Work tabs (2026-10-12): work-boards-check runs right after subtasks-check (work kept out of the game).
  // Defer and abort (2026-10-13): task-decisions-check runs between subtasks-check and work-boards-check.
  // Customers (2026-10-12): customers-check runs right after work-boards-check (a work tab's customer list).
  // Orders (2026-10-14): work-orders-check runs right after customers-check (a work tab's order list).
  // Idea leveling (2026-10-13): leveling-check runs right after goals-close-check (rise rules, retention, drops), so
  // goals-close still follows character-check directly (roadmap-contract-check pins that pair).
  // Spacing (2026-10-14): spacing-check runs right after leveling-check (ease, the Ebbinghaus curve, one lapse a day,
  // relearning, the session's retries).
  // Momentum (2026-10-12, momentum.md §G.1 L0): momentum-check, balance-horizon and momentum-sim run between
  // goals-close and settle (the last two are plain scripts, not *-check.ts); momentum-server-check (lane C) follows
  // momentum-check.
  // Blueprint P0 (2026-10-22, blueprint-plan-2026-10-22.md): status-check and credits-check, the ledger guards for the
  // status panel, avatars and competencies and for credits and the Mall, run right after momentum-sim, before settle.
  // Blueprint P16 (2026-10-24): the sim's CREDITS block (momentum-sim --credits: what the realistic player earns in
  // credits, and the worst case) runs right after the plain sim, before status-check; the plain run stays byte-identical.
  // Blueprint P9 (2026-10-22): daily-quests-check (the musts as Daily Quests: the cap of five, the 1/0 strip) runs
  // right after duty-actions-check, before the rituals.
  // Blueprint P11 (2026-10-22): week-audit-check (the weekly audit's rate, its frozen copy and its switch) runs right
  // after daily-quests-check, before the rituals.
  // Blueprint P12 (2026-10-23): audit-decay-check (the audit's "Decaying this week", its notice and the phone's
  // Sunday reminder) runs right after week-audit-check, before the rituals.
  // Blueprint P23 (2026-10-24): proof-check (proof of work: the inert switch, the gate, 'life-3', the timers, BODY's
  // effort forward only, the dry run read only) runs right after credits-check, before settle.
  // Blueprint P24 (2026-10-24): proof-pages-check (pages proof: 'pg' or 'pages' never 'p', the target gate, the pages
  // recorded never priced, the proof_qty migration) runs right after proof-check, before settle.
  // Blueprint P21 (2026-10-24): rest-tokens-check (one Rest Token bank: momentum's fold, one token a day, the fold and
  // settlement spending one, the chip, the rules entry, the phone) runs right after momentum-server-check.
  // Blueprint P27 (2026-10-24): health-ingest-check (Health Connect walks, hikes and weight: the backfill record-only,
  // one walk once per record, a hand-logged walk matched, an import never replacing a typed weigh-in) runs right after
  // proof-pages-check, before settle.
  // Blueprint P22 (2026-10-24): spiral-check (the worst week: every must missed for seven days after Duty's launch owes
  // at most 100, 20 a miss, 3 open a task, nothing before the launch and 0 credits; a make-up within 2 days pays ×0.85;
  // the weekly review's Owed and rest steps) runs right after duty-check, before duty-actions-check.
  // Blueprint P28 (2026-10-25): skill-decay-check (condition decay for skills and attributes: the inert switch, the
  // curve and its floor, idle days from the launch only and never on a held day, the traits it lowers and the emblems
  // it freezes, never history) runs right after audit-decay-check, before the rituals.
  // Blueprint P29 (2026-10-25): streak-mult-check (the global daily-quest streak multiplier: the inert switch, m(d) and
  // its cap, the run over judged Full days, 'life-4' receipts, the projection that is the payment, never MP) runs right
  // after skill-decay-check, before the rituals.
  // Blueprint P30 (2026-10-25): review-fatigue-check (the cognitive breaker: the inert switch, FATIGUED once a day at
  // the day's 200th answer, right or wrong, keyed by the day, never for a miss, no sleep rule) runs right after
  // streak-mult-check, before the rituals.
  // Blueprint P31 (2026-10-25): side-quests-check (side quests: the inert detectors' switch, the '#side' line, the week's
  // keys, the board's expiry at no cost, never a must or debt, out of the audit's rate) runs right after
  // review-fatigue-check, before the rituals.
  // Blueprint P32 (2026-10-25): calibration-check (next week's calibration: dormant until two frozen audits, Today's
  // three sizes as quests-2, the capacity suggestion, the one-tap suggestions, never a price) runs right after
  // side-quests-check, before the rituals. Re-pinned for blueprint P32.
  // Mind (2026-10-27, health-2026-10-27.md phase 1): mind-check (the 5-second check-in: the inert switch, the grid and
  // its words, the trend and the low pattern, the safety numbers, the economy and Gemini guards, the migration, the UI
  // pins) runs right after weight-capture-check, before exercise-style-check. Re-pinned for the check-in.
  // Exercise kinds (2026-10-27, health-2026-10-27.md phase 3): training-check (every kind a record: the inert pay switch,
  // the input and MET table, the library, the strength_sets migration, the economy guard and the walk's pay byte for
  // byte, the kind-aware readers, the UI pins) runs right after exercise-style-check, before subtasks-check. Re-pinned
  // for the exercise kinds.
  // Lift logger (2026-10-27, health-2026-10-27.md phase 4): lift-check (the lift's rules with their edges, the server on
  // an in-memory client, the economy guard that keeps a lift a record, the walk's pay byte for byte, the logger's UI
  // pins) runs right after training-check, before subtasks-check. Re-pinned for the lift logger.
  // Places (2026-11-01, the user's location check-in, its own section): places-check (the input's edges, the place key,
  // the overall, the grouping, the photo checks, the server on a stubbed client, the economy guard both ways, no Gemini,
  // the place_checkins migration, the UI pins) runs right after work-orders-check, before character-check (so
  // character-check and goals-close-check stay together). Re-pinned on purpose for Places.
  // cache-keys-check (every cached read has its own name) runs first. Re-pinned on purpose (2026-12-28).
  // days-check (the days with something done, the week's medal, ill or away) runs right after rest-tokens-check.
  // Re-pinned on purpose for One Level (2027-01-01).
  // collection-check (what a chest holds to keep) runs right after momentum-server-check, and head-start-check after it. Re-pinned on purpose (2027-01-01).
  // week-check ("Your week") runs right after days-check: the roadmap's checks have to stay last.
  // sort-day-check (a lighter day, and what was left over) runs right after it. Re-pinned on purpose (2027-01-01).
  // login-check (the site's login and its gate) runs right after it. Re-pinned on purpose (2027-01-02).
  // year-goal-check (the year's goals), year-goal-size-check (how big one is) and year-spend-check (the stop on paid tests) run right after it. Re-pinned on purpose (2027-01-02).
  const scripts = (JSON.parse(read("package.json")) as { scripts: Record<string, string> }).scripts;
  const ROADMAP_LIFE_CHECKS = ["roadmap-contract", "roadmap-measures", "throughput", "roadmap-realism", "roadmap-model", "roadmap-server", "roadmap-quests", "roadmap-invite", "roadmap-hostile"];
  const STRICT_LIFE_CHECKS = new Set(["today-ui", "roadmap-contract"]);
  const names = ["cache-keys", "life-day", "streak", "life-grade", "recurrence", "capture-parse", "board", "today-ui", "capture-server", "idea-capture", "weight", "weight-capture", "mind", "exercise-style", "training", "lift", "subtasks", "task-decisions", "work-boards", "customers", "work-orders", "places", "character", "goals-close", "leveling", "spacing", "momentum", "momentum-server", "collection", "head-start", "rest-tokens", "days", "week", "sort-day", "login", "year-goal", "year-goal-size", "year-spend", "balance-horizon", "momentum-sim", "momentum-sim:credits", "status", "credits", "proof", "proof-pages", "health-ingest", "settle", "duty", "spiral", "duty-actions", "daily-quests", "week-audit", "audit-decay", "skill-decay", "streak-mult", "review-fatigue", "side-quests", "calibration", "rituals", "roadmap-goals", "roadmap-topics", "roadmap-grounding", ...ROADMAP_LIFE_CHECKS];
  const PLAIN_LIFE_SCRIPTS = new Set(["balance-horizon", "momentum-sim"]);
  /** A name's arguments past its file: 'momentum-sim:credits' is the sim with --credits (P16). */
  const ARGS_OF: Readonly<Record<string, string>> = { "momentum-sim:credits": " --credits" };
  const baseOf = (n: string) => n.replace(/:.*$/, "");
  const fileOf = (n: string) => `scripts/${baseOf(n)}${PLAIN_LIFE_SCRIPTS.has(baseOf(n)) ? "" : "-check"}.ts`;
  const all = names.map(fileOf);
  const lifeCheck = scripts["life:suite"] ?? "";
  check(
    "package.json life:check chains every life check with &&, and each exists",
    lifeCheck === names.map((n) => `tsx ${fileOf(n)}${STRICT_LIFE_CHECKS.has(n) ? " --strict" : ""}${ARGS_OF[n] ?? ""}`).join(" && ") && all.every((f) => existsSync(resolve(ROOT, f))),
    lifeCheck
  );
  for (const n of STRICT_LIFE_CHECKS) {
    check(
      `package.json life:check runs ${n}-check with --strict (a PENDING line fails it), and ${n}:strict runs it the same way on its own`,
      lifeCheck.includes(`tsx scripts/${n}-check.ts --strict && `) && scripts[`${n}:strict`] === `tsx scripts/${n}-check.ts --strict`,
      scripts[`${n}:strict`] ?? "missing"
    );
  }
  check("package.json today-ui:check runs scripts/today-ui-check.ts on its own too", scripts["today-ui:check"] === "tsx scripts/today-ui-check.ts", scripts["today-ui:check"] ?? "missing");
  check("package.json credits:sim runs the sim's CREDITS block on its own too (P16)", scripts["credits:sim"] === "tsx scripts/momentum-sim.ts --credits", scripts["credits:sim"] ?? "missing");
  check(
    "package.json db:backfill-activity runs the backfill script",
    scripts["db:backfill-activity"] === "tsx scripts/backfill-activity.ts" && existsSync(resolve(ROOT, "scripts/backfill-activity.ts"))
  );
  for (const [name, file] of [["goals-close:check", "goals-close"], ["settle:check", "settle"], ["duty:check", "duty"], ["spiral:check", "spiral"], ["duty-actions:check", "duty-actions"], ["daily-quests:check", "daily-quests"], ["week-audit:check", "week-audit"], ["audit-decay:check", "audit-decay"], ["rituals:check", "rituals"], ["momentum:check", "momentum"], ["momentum-server:check", "momentum-server"], ["status:check", "status"], ["credits:check", "credits"], ...ROADMAP_LIFE_CHECKS.map((n) => [`${n}:check`, n] as const)] as const) {
    check(`package.json ${name} runs scripts/${file}-check.ts on its own too`, scripts[name] === `tsx scripts/${file}-check.ts`, scripts[name] ?? "missing");
  }

  // M2 decision 1: every LifeSettings create goes through newLifeSettingsData, so a row
  // made after the Duty launch (the first write after a 'life' reset, the backfill, a
  // first capacity or 'Accept a loss' setting) starts its cursor at today − 1 and a reset
  // never switches Duty off. Check fixtures (scripts/*-check.ts) are not create sites.
  {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(resolve(ROOT, dir))) {
        const rel = `${dir}/${name}`;
        if (statSync(resolve(ROOT, rel)).isDirectory()) walk(rel);
        else if (/\.(ts|tsx|mjs)$/.test(name) && !/-check\.ts$/.test(name)) files.push(rel);
      }
    };
    walk("src");
    walk("scripts");
    const sites: { file: string; ok: boolean }[] = [];
    for (const f of files) {
      const src = code(read(f));
      for (const m of src.matchAll(/lifeSettings\.(create|upsert|createMany)\s*\(/g)) {
        // The call's argument, up to its balanced closing paren.
        let depth = 0;
        let end = m.index + m[0].length - 1;
        for (; end < src.length; end++) {
          if (src[end] === "(") depth++;
          else if (src[end] === ")" && --depth === 0) break;
        }
        const arg = src.slice(m.index, end + 1);
        const create = m[1] === "upsert" ? arg.slice(arg.search(/\bcreate\s*:/)) : arg;
        sites.push({ file: f, ok: /\.\.\.newLifeSettingsData\(/.test(create) });
      }
    }
    const bad = sites.filter((s) => !s.ok).map((s) => s.file);
    check(
      "every LifeSettings create in src/ and scripts/ spreads newLifeSettingsData (M2 decision 1)",
      sites.length >= 4 && bad.length === 0,
      bad.length ? bad.join(", ") : `${sites.length} sites`
    );
    check(
      "backfill-activity.ts: its LifeSettings create spreads newLifeSettingsData, never a bare epochDay",
      sites.some((s) => s.file === "scripts/backfill-activity.ts" && s.ok) && !/create:\s*\{\s*userId,\s*epochDay:/.test(code(read("scripts/backfill-activity.ts")))
    );
  }

  // M2 F20: duty-rehearse.ts writes, so it may only ever reach the local rehearsal database.
  // Read, never run here: it refuses any other DATABASE_URL/DIRECT_URL before Prisma loads.
  {
    const src = code(read("scripts/duty-rehearse.ts"));
    const staticImports = [...src.matchAll(/^import [^;]*? from "([^"]+)";/gm)].map((m) => m[1]);
    check(
      "duty-rehearse: its static imports are pure (life-day, duty-economy); Prisma and the cores load only after the guard",
      staticImports.length > 0 && staticImports.every((p) => p === "../src/lib/life-day" || p === "../src/lib/duty-economy"),
      staticImports.join(", ")
    );
    check("duty-rehearse: loads no .env (dotenv) of its own", !/dotenv/.test(src));
    check(
      "duty-rehearse: refuses any DATABASE_URL or DIRECT_URL that is not localhost/127.0.0.1 port 55432",
      /LOCAL_HOSTS = new Set\(\["localhost", "127\.0\.0\.1"\]\)/.test(src) &&
        /LOCAL_PORT = "55432"/.test(src) &&
        /!LOCAL_HOSTS\.has\(u\.hostname\) \|\| u\.port !== LOCAL_PORT/.test(src) &&
        /localUrlProblem\("DATABASE_URL"\), localUrlProblem\("DIRECT_URL"\)/.test(src) &&
        /process\.exit\(2\)/.test(src)
    );
    const main = src.slice(src.indexOf("async function main()"));
    check("duty-rehearse: main runs the guard before loading any module", main.indexOf("guard();") >= 0 && main.indexOf("guard();") < main.indexOf("await loadModules()"));
    check(
      "duty-rehearse: and the launch script's own guard (launchTargetOf: rehearsal only) before its first query",
      /target\.kind !== "rehearsal"/.test(main) && main.indexOf("launchTargetOf(") >= 0 && main.indexOf("launchTargetOf(") < main.indexOf("$queryRaw")
    );
    check("duty-rehearse: deletes only rows of its own tagged users", /if \(!prefix\.startsWith\(TAG\)\) throw/.test(src) && /const TAG = "rehearse-duty:"/.test(src) && /userId: \{ startsWith: prefix \}/.test(src));
    check("duty-rehearse: writes on read only through XTNL_LIFE_JUDGE in its own process, never NODE_ENV=production", /process\.env\.XTNL_LIFE_JUDGE = "1"/.test(src) && /NODE_ENV === "production"/.test(src));
  }

  // Reduced motion and the shell are gated repo-wide by scripts/shell-check.ts
  // (every keyframe and loop), since the redesign retired AppNav and the list.
}

console.log(failed ? `\n${failed} failed` : "\nall pass");
process.exit(failed ? 1 : 0);
