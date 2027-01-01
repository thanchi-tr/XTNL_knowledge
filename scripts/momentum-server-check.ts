/**
 * Momentum lane C: the server's critical pins (docs/life-plan/momentum.md §A.1, §A.2, §A.3,
 * §A.8, §B.4, §G.1 "C Momentum server"). Pure: no database, no clock, no network, no model.
 * src/lib/momentum-server.ts reads and writes through a MomentumStore; here that store is an
 * in-memory ledger with the database's unique (userId, dedupeKey) claim, all-or-nothing
 * transactions and the guards' re-checks, and every method yields once so two calls at once
 * interleave the way two requests do. PASS/FAIL per line; exits 1 on any failure.
 *
 *   npx tsx scripts/momentum-server-check.ts
 *
 *   §1 the gate closed (no launch day, or one still ahead, through MomentumDeps.launchDay): every
 *      writer writes nothing and reads nothing; every loader is inert. Launched (MOMENTUM_LAUNCH_DAY
 *      2026-10-12, the constant in force): the same day is live
 *   §2 the four readers L0 could not gate return today's values before launch (8 MP, today's
 *      capped reasons) and the launched ones after (91, + LIFE_PLAN_WEEK), under the constant too
 *   §3 Today's three: PLAN → BODY → TASK, no template in two slots; two concurrent
 *      ensureQuestSet write one row; swaps
 *   §4 work-board templates are never quest candidates
 *   §5 the chest: a double tap writes one CHEST and one mint; not ready writes nothing
 *   §6 settleMomentum auto-opens a past ready chest dated that day (receipt.auto), once
 *   §7 perks: a stale-count buy is refused; a double tap is one row; the tier gate
 *   §8 respec once per 30 life days; the epoch
 *   §9 milestones and checkpoints: idempotent mints, never "held when you began", the 2-per-30-day
 *      window's 0-MP decision row, the Summit chest; the moments pattern around the writes
 *   §10 the loaders, live: the run, the chest view, the nudge facts
 *   §12 to §17 the reward system: when the three are written, a goal set later the day, the chest's gifts, one pool of
 *      points, a goal's milestone, days set aside
 *   §21 the collection: a find in a chest, once whoever taps; what is won by doing, only in a run that collects; counts that
 *      could not be read; the boost; a pick, the chest in use, treats and topics; what the count never selects
 */
import "./_no-model";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { activityData } from "../src/lib/activity";
import { lifeMintData } from "../src/lib/mastery";
import { prisma } from "../src/lib/prisma";
import { addDays, dateColumn, keyOfDateColumn, todayKey, weekStartKeyOf, zonedToInstant, type DayKey } from "../src/lib/life-day";
import { mintDetail, parseMintDetail, round2 } from "../src/lib/life-economy";
import { closeDecision, type GoalInput } from "../src/lib/goals";
import { cappedSum } from "../src/lib/goals-server";
import { emptyLifeLedger, lifeMpInWeek, lifeTracksView, notLaunchedView } from "../src/lib/life-tracks";
import { CHEST_TWO_FROM, MOMENTUM_LAUNCH_DAY, MOMENTUM_STREAK_SOURCES, isChestReceipt, momentumLaunchDay, momentumActiveDays, momentumUnitsOf, apart, questIdentity, questsInForce, questSwapKey, type Quest, type QuestSet, type QuestSlot } from "../src/lib/momentum";
import type { BoardRow, DayLedger } from "../src/lib/today-board";
import type { ActivityInput } from "../src/lib/life-types";
import { ALWAYS_SAID } from "../src/lib/collection";
import type { Claim, CollectFacts, Find } from "../src/lib/collection-types";
import { collectFactsOf, collectFactsSql, type CollectRaw } from "../src/lib/collect-server";
import { addTreatCore, loadCollection, loadTopicRow, pickFindCore, removeTreatCore, setTopicCore, setWishCore, tookTreatCore, wearChestCore, type CollectDeps, type CollectStore } from "../src/lib/collection-server";
import {
  MOMENTUM_NOT_LIVE,
  MOMENTUM_STALE,
  branchPointsOf,
  buyPerkCore,
  commitGoalPay,
  emptyDayFacts,
  ensureQuestSet,
  loadLifeTree,
  loadMomentum,
  loadNudgeFacts,
  lockInstead,
  lockStuck,
  markAwayCore,
  openChestCore,
  NO_NEEDS,
  perkOfferOf,
  type PerkNeeds,
  pickQuests,
  planMilestone,
  prismaMomentumStore,
  questCandidatesOf,
  questDone,
  questRowsOf,
  readDayFacts,
  respecCore,
  setFlameSkinCore,
  setNudgeCore,
  settleMomentum,
  swapQuestCore,
  type BranchXpRow,
  type DayFacts,
  type EventQuery,
  type LedgerRow,
  type MomentsDeps,
  type MomentumDeps,
  type MomentumGuard,
  type MomentumLedger,
  type MomentumPrefs,
  type MomentumStore,
  type MomentumWrite,
  type QuestCandidate,
  type QuestSources,
  type RoadmapPayFacts,
} from "../src/lib/momentum-server";
import { lighterOf } from "../src/components/now/now-lighter";
import type { NowItem } from "../src/components/now/now-model";

const ROOT = join(__dirname, "..");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const j = (x: unknown) => JSON.stringify(x);
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

// ── the clock and the gate ─────────────────────────────────────────────────

const LAUNCH: DayKey = "2026-10-05"; // a Monday
const TODAY: DayKey = "2026-10-20"; // a Tuesday
const nowOn = (day: DayKey, hour = 10): Date => {
  const [y, m, d] = day.split("-").map(Number);
  return zonedToInstant(y, m, d, hour);
};
const NOW = nowOn(TODAY);
/** A launch day still ahead: the Monday after TODAY's week, so TODAY's whole week is before it. */
const LATER: DayKey = "2026-10-26";
const GATE = "XTNL_MOMENTUM_LAUNCH_DAY";
/** The gate reads process.env on every call; outside production the override wins (a blank one reads as unset). */
const gateConstant = () => (process.env[GATE] = ""); // MOMENTUM_LAUNCH_DAY itself (2026-10-12)
const gateAhead = () => (process.env[GATE] = LATER);
const gateOpen = () => (process.env[GATE] = LAUNCH);
const USER = "u-momentum";

// ── the in-memory store ────────────────────────────────────────────────────

const tick = () => new Promise<void>((r) => setImmediate(r));

class FakeStore implements MomentumStore {
  rows: LedgerRow[] = [];
  reads = 0;
  attempts = 0;
  commits = 0;
  prefsWrites = 0;
  sourceCalls = 0;
  seq = 0;
  facts: (day: DayKey) => DayFacts = (d) => emptyDayFacts(d);
  sources: QuestSources = sourcesOf();
  pay: RoadmapPayFacts = { milestones: [], checkpoints: [] };
  branch: BranchXpRow[] = [];
  prefsRow: MomentumPrefs | null = null;
  /** Days with a run or a lift of ten minutes or more, and days with a check-up. */
  moved: DayKey[] = [];
  checks: DayKey[] = [];
  async movedDays(_userId: string, from: DayKey, to: DayKey): Promise<ReadonlySet<DayKey>> {
    this.reads++;
    return new Set(this.moved.filter((d) => d >= from && d <= to));
  }
  async checkedIn(_userId: string, from: DayKey, to: DayKey): Promise<boolean> {
    return this.checks.some((d) => d >= from && d <= to);
  }
  lvl = 0;
  roadmap = false;
  roadmapReads = 0;
  goalFrom: Date | null = null;
  /** What `suspects` answers; null: nothing is wrong. */
  suspect: QuestSlot[] | null = null;
  asked: string[][] = [];
  async suspects(_userId: string, _day: DayKey, _now: Date, _since: Date, inForce: readonly Quest[], first: readonly Quest[]): Promise<ReadonlySet<QuestSlot>> {
    this.reads++;
    this.asked.push([...inForce, ...first].map(questIdentity));
    return new Set(this.suspect ?? []);
  }
  async level(): Promise<number> {
    this.reads++;
    return this.lvl;
  }
  async hasRoadmap(): Promise<boolean> {
    this.roadmapReads++;
    return this.roadmap;
  }
  async goalSince(_userId: string, since: Date): Promise<boolean> {
    this.reads++;
    return this.goalFrom !== null && this.goalFrom >= since;
  }

  insert(userId: string, e: ActivityInput): LedgerRow {
    const d = activityData(userId, e);
    const row: LedgerRow = {
      id: `row${++this.seq}`,
      day: keyOfDateColumn(d.day as Date),
      occurredAt: d.occurredAt as Date,
      source: d.source,
      sink: d.sink ?? "NONE",
      track: d.track ?? null,
      templateId: d.templateId ?? null,
      sourceId: d.sourceId ?? null,
      xp: Number(d.xp ?? 0),
      rawXp: d.rawXp ?? null,
      qty: d.qty ?? null,
      countsForStreak: !!d.countsForStreak,
      receipt: e.receipt ?? null,
      detail: d.detail ?? null,
      dedupeKey: d.dedupeKey ?? null,
    };
    this.rows.push(row);
    return row;
  }
  of(source: string, keyPrefix = ""): LedgerRow[] {
    return this.rows.filter((r) => r.source === source && (r.dedupeKey ?? "").startsWith(keyPrefix));
  }
  async events(_userId: string, q: EventQuery): Promise<LedgerRow[]> {
    await tick();
    this.reads++;
    return this.rows
      .filter(
        (r) =>
          q.sources.includes(r.source) &&
          (!q.from || r.day >= q.from) &&
          (!q.to || r.day <= q.to) &&
          (!q.keyPrefixes || q.keyPrefixes.length === 0 || q.keyPrefixes.some((p) => (r.dedupeKey ?? "").startsWith(p)))
      )
      .map((r) => ({ ...r }));
  }
  async units(_userId: string, from: DayKey, to: DayKey): Promise<Map<DayKey, number>> {
    await tick();
    this.reads++;
    const out = new Map<DayKey, number>();
    for (const r of this.rows) if (r.day >= from && r.day <= to && [...MOMENTUM_STREAK_SOURCES, "UNDO"].includes(r.source)) out.set(r.day, (out.get(r.day) ?? 0) + momentumUnitsOf(r));
    return out;
  }
  async branchXp(): Promise<BranchXpRow[]> {
    await tick();
    this.reads++;
    return this.branch;
  }
  async dayFacts(_userId: string, days: readonly DayKey[]): Promise<Map<DayKey, DayFacts>> {
    await tick();
    this.reads++;
    return new Map(days.map((d) => [d, this.facts(d)]));
  }
  async questSources(): Promise<QuestSources> {
    await tick();
    this.reads++;
    this.sourceCalls++;
    return this.sources;
  }
  async roadmapPay(): Promise<RoadmapPayFacts> {
    await tick();
    this.reads++;
    return this.pay;
  }
  async prefs(): Promise<MomentumPrefs | null> {
    this.reads++;
    return this.prefsRow;
  }
  async savePrefs(_userId: string, patch: Partial<MomentumPrefs>): Promise<void> {
    this.prefsWrites++;
    this.prefsRow = { nudge: null, flameSkin: null, ...(this.prefsRow ?? {}), ...patch };
  }
  holds(g: MomentumGuard): boolean {
    if (g.kind === "rows") return this.rows.filter((r) => g.sources.includes(r.source)).length === g.count;
    const mints = this.rows.filter((r) => r.source === "MP_MINT" && (r.qty ?? 0) > 0 && parseMintDetail(r.detail).reason === g.reason && r.day >= g.from && r.day <= g.to);
    if (g.kind === "mintSum") return round2(mints.reduce((s, r) => s + (r.qty ?? 0), 0)) === round2(g.sum);
    return mints.length === g.paying;
  }
  async commit(userId: string, w: MomentumWrite): Promise<void> {
    await tick();
    this.attempts++;
    for (const g of w.guards) if (!this.holds(g)) throw new Error("division by zero");
    const inputs: ActivityInput[] = [...w.events, ...w.mints.map((m) => lifeMintData(userId, m).event)];
    const keys = inputs.map((e) => e.dedupeKey).filter((k): k is string => !!k);
    for (const k of keys) {
      if (this.rows.some((r) => r.dedupeKey === k) || keys.filter((x) => x === k).length > 1) {
        throw new Prisma.PrismaClientKnownRequestError(`Unique constraint failed on (userId, dedupeKey): ${k}`, { code: "P2002", clientVersion: "fake" });
      }
    }
    for (const e of inputs) this.insert(userId, e);
    this.commits++;
  }
}

function cand(o: Partial<QuestCandidate> & { templateId: string }): QuestCandidate {
  return {
    title: o.templateId,
    track: "DUTY",
    kind: "TASK",
    category: "HOME",
    intrinsic: false,
    autoMetric: null,
    inbox: false,
    lane: "today",
    open: true,
    dueKind: "PLANNED",
    dueDay: TODAY,
    recurring: false,
    raw: 10,
    ...o,
  };
}

function sourcesOf(o: Partial<QuestSources> = {}): QuestSources {
  return {
    day: TODAY,
    candidates: [
      cand({ templateId: "t-practice", title: "Scales", category: "LEARNING", recurring: true, dueDay: null, dueKind: null, track: "CRAFT" }),
      cand({ templateId: "t-walk", title: "Walk", category: "EXERCISE", recurring: true, dueDay: null, dueKind: null, track: "BODY" }),
      cand({ templateId: "t-big", title: "Tax return", raw: 30, dueKind: "DEADLINE", dueDay: TODAY }),
      cand({ templateId: "t-small", title: "Email Sam", raw: 8 }),
      cand({ templateId: "t-later", title: "Book flights", raw: 50, dueKind: "DEADLINE", dueDay: addDays(TODAY, 2) }),
      cand({ templateId: "t-work", title: "Quarterly report", raw: 99, dueKind: "DEADLINE", lane: "must", boardId: "wb-1" }),
    ],
    weekEffortMinutes: 40,
    reviewsDue: 25,
    plan: { hasRoadmap: true, practices: [{ templateId: "t-practice", roadmapId: "rm1", seat: 1, ord: 1, role: "PRACTICE" }], checkpoints: [], adds: [] },
    ...o,
  };
}

const allDone = (day: DayKey, templates: string[] = ["t-practice", "t-walk", "t-big"]): DayFacts => ({
  ...emptyDayFacts(day),
  doneTemplates: new Set(templates),
  moveMinutes: [30],
  fullTasks: 3,
  reviews: 12,
  ideas: 1,
});

/** u1 0.70 → UNCOMMON (8 MP); every other roll 0.5. */
const ROLL = (key: string): number => (key.startsWith("chest:v1|") && key.endsWith("|1") ? 0.7 : 0.5);
const depsOf = (store: FakeStore, o: MomentumDeps = {}): MomentumDeps => ({ store, now: NOW, roll: ROLL, writesOn: true, moments: false, ...o });
const taskRow = (store: FakeStore, day: DayKey, id: string) =>
  store.insert(USER, { source: "TASK", sink: "TRACK", track: "DUTY", day, occurredAt: nowOn(day, 9), templateId: "t-x", sourceId: id, xp: 10, rawXp: 10, countsForStreak: true, dedupeKey: `task:t-x:${day}:${id}` });

/** Nine days with a deed, 11 to 19 October, so TODAY is no longer one of the small first days. */
const settled = (store: FakeStore) => {
  for (let i = 1; i <= 9; i++) taskRow(store, addDays(TODAY, -i), `old-${i}`);
};
/** A chest opened before, so TODAY's is not the fixed first one. */
const openedBefore = (store: FakeStore, day: DayKey = "2026-10-06") =>
  store.insert(USER, { source: "CHEST", sink: "TRACK", track: "CRAFT", day, occurredAt: nowOn(day, 12), xp: 20, receipt: { v: "chest-1", u1: 0.1, u2: 0.1, tier: "COMMON", item: null, xp: 20, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 0 } as never, dedupeKey: `chest:${day}` });

async function main(): Promise<void> {
  // ════ §1 the gate closed ════
  console.log("\n§1 the gate closed");
  gateConstant();
  check("the fixture clock: 10:00 in LIFE_TZ is life day TODAY, 20:00 too", todayKey(NOW) === TODAY && todayKey(nowOn(TODAY, 20)) === TODAY);
  check("MOMENTUM_LAUNCH_DAY is 2026-10-12 (launched), and a blank override reads as unset (the constant is in force)", MOMENTUM_LAUNCH_DAY === "2026-10-12" && momentumLaunchDay() === MOMENTUM_LAUNCH_DAY);
  const closedGates: [string, MomentumDeps][] = [
    ["no launch day (launchDay null)", { launchDay: null }],
    ["a launch day still ahead (launchDay after TODAY)", { launchDay: LATER }],
  ];
  for (const [gate, closed] of closedGates) {
    console.log(`  ${gate}`);
    const s = new FakeStore();
    const d = depsOf(s, closed);
    const results = {
      ensure: await ensureQuestSet(USER, TODAY, d),
      swap: await swapQuestCore(USER, "TASK", d),
      chest: await openChestCore(USER, d),
      settle: await settleMomentum(USER, TODAY, { ...d, force: true }),
      buy: await buyPerkCore(USER, "D_STEADY", d),
      respec: await respecCore(USER, d),
      flame: await setFlameSkinCore(USER, "flame-ember", d),
      nudge: await setNudgeCore(USER, false, d),
    };
    check(`${gate}: ensureQuestSet returns null`, results.ensure === null);
    check(
      `${gate}: swap, chest, perk, respec, flame and nudge refuse with MOMENTUM_NOT_LIVE`,
      [results.swap, results.chest, results.buy, results.respec, results.flame, results.nudge].every((r) => !r.ok && r.error === MOMENTUM_NOT_LIVE),
      j([results.swap, results.chest, results.buy, results.respec, results.flame, results.nudge])
    );
    check(`${gate}: settleMomentum (even forced) writes nothing`, !results.settle.live && !results.settle.wrote);
    const lm = await loadMomentum(USER, TODAY, d);
    const lt = await loadLifeTree(USER, d);
    const nf = await loadNudgeFacts(USER, nowOn(TODAY, 20), d);
    check(`${gate}: loaders are inert: loadMomentum {live: false}, loadLifeTree {live: false}, loadNudgeFacts live false and never due`, !lm.live && !lt.live && !nf.live && !nf.due && nf.quest === null);
    check(`${gate}: no write was attempted, no preference saved and nothing was read`, s.attempts === 0 && s.commits === 0 && s.prefsWrites === 0 && s.reads === 0 && s.rows.length === 0, j({ attempts: s.attempts, reads: s.reads, prefs: s.prefsWrites }));
  }
  {
    // Launched: no launchDay in the deps reads momentumLaunchDay(), the constant 2026-10-12; TODAY (2026-10-20) is live.
    const s = new FakeStore();
    const d = depsOf(s);
    const set = await ensureQuestSet(USER, TODAY, d);
    const lm = await loadMomentum(USER, TODAY, d);
    const lt = await loadLifeTree(USER, d);
    check("launched (MOMENTUM_LAUNCH_DAY 2026-10-12, no launchDay in the deps): TODAY is live: ensureQuestSet writes Today's three, loadMomentum and loadLifeTree are live", set !== null && s.commits === 1 && lm.live && lt.live, j({ set: set !== null, commits: s.commits, lm: lm.live, lt: lt.live }));
    const before = new FakeStore();
    const beforeDeps = depsOf(before, { now: nowOn("2026-10-11") });
    check("launched: the day before 2026-10-12 is still inert (null set, {live: false}, nothing read)", (await ensureQuestSet(USER, "2026-10-11", beforeDeps)) === null && !(await loadMomentum(USER, "2026-10-11", beforeDeps)).live && before.reads === 0 && before.attempts === 0);
  }

  // ════ §2 the four readers ════
  console.log("\n§2 the four readers before and after launch");
  {
    const MONDAY = "2026-10-19";
    const goal = (used: number): GoalInput => ({
      id: "g-short",
      horizon: "SHORT",
      track: "DUTY",
      goalMp: 1,
      krMetric: "CHILDREN",
      krTarget: null,
      steps: [{ completedDay: addDays(TODAY, -1) }],
      progress: [],
      dueDay: null,
      createdDay: addDays(TODAY, -10),
      today: TODAY,
      launchDay: "2026-10-01",
      goalMints: [],
      cappedUsedThisWeek: used,
    });
    const mints = [
      { qty: 1.5, detail: mintDetail("LIFE_WEEK_KEPT") },
      { qty: 10, detail: mintDetail("LIFE_PLAN_WEEK") },
      { qty: 8, detail: mintDetail("LIFE_CHEST") },
    ];
    const ledger = { ...emptyLifeLedger("2026-10-01"), mints: mints.map((m, i) => ({ key: `k${i}`, track: null, templateId: null, day: TODAY, qty: m.qty, reason: parseMintDetail(m.detail).reason, why: null })) };

    gateAhead(); // before launch: TODAY's week ends before the launch day (lifeMpModelOf(false), as with no launch day)
    const a = closeDecision(goal(7.5));
    const b = closeDecision(goal(8));
    check("goals.ts: a Short close is trimmed by the 8 MP cap before launch", a.pays === 0.5 && a.why === "trimmed by the life week's 8 MP cap", j(a));
    check("goals.ts: and refused at it ('the life week's 8 MP cap is reached')", b.pays === 0 && b.why === "the life week's 8 MP cap is reached", j(b));
    check("goals-server cappedSum: today's capped reasons only (LIFE_PLAN_WEEK and LIFE_CHEST are not)", cappedSum(mints, TODAY) === 1.5, String(cappedSum(mints, TODAY)));
    check("life-tracks: the cap shown on /you is 8 (notLaunchedView and lifeTracksView)", notLaunchedView(TODAY).mpThisWeek.cap === 8 && lifeTracksView(ledger, TODAY, "2026-10-01").mpThisWeek.cap === 8 && lifeTracksView(ledger, TODAY, "2026-10-01").mpLastWeek.cap === 8);
    check("life-tracks lifeMpInWeek: today's capped reasons only", lifeMpInWeek(ledger, MONDAY) === 1.5, String(lifeMpInWeek(ledger, MONDAY)));
    const rehearse = read("scripts/duty-rehearse.ts");
    check(
      "duty-rehearse: the week's cap is lifeMpModelOfWeek(SUN11).weekCap (a dynamic import, after the guard), not a hard-coded 8",
      /M\.momentum\.lifeMpModelOfWeek\(SUN11\)\.weekCap/.test(rehearse) && /import\("\.\.\/src\/lib\/momentum"\)/.test(rehearse) && !/8 MP cap/.test(rehearse) && !/cappedMp <= 8\b/.test(rehearse)
    );

    gateOpen();
    const c = closeDecision(goal(7.5));
    const e = closeDecision(goal(90.5));
    check("after launch: a Short close pays in full under the 91 MP pool", c.pays === 1 && c.why === null, j(c));
    check("after launch: trimmed by 'the life week's 91 MP cap'", e.pays === 0.5 && e.why === "trimmed by the life week's 91 MP cap", j(e));
    check("after launch: cappedSum adds LIFE_PLAN_WEEK (never the chest pool)", cappedSum(mints, TODAY) === 11.5, String(cappedSum(mints, TODAY)));
    check("after launch: /you shows 91, and lifeMpInWeek adds LIFE_PLAN_WEEK", lifeTracksView(ledger, TODAY, "2026-10-01").mpThisWeek.cap === 91 && lifeMpInWeek(ledger, MONDAY) === 11.5);
    check("a week whose Sunday is before the launch keeps 8 (the weekIsBackfill rule)", notLaunchedView("2026-09-30").mpThisWeek.cap === 8 && lifeMpInWeek(ledger, "2026-09-28") === 0);

    gateConstant(); // launched: MOMENTUM_LAUNCH_DAY 2026-10-12 itself
    const f = closeDecision(goal(7.5));
    check("launched (the constant): TODAY's week pays a Short close in full under the 91 MP pool, cappedSum adds LIFE_PLAN_WEEK, /you shows 91", f.pays === 1 && f.why === null && cappedSum(mints, TODAY) === 11.5 && lifeTracksView(ledger, TODAY, "2026-10-01").mpThisWeek.cap === 91 && lifeMpInWeek(ledger, MONDAY) === 11.5, j(f));
    check(
      "launched (the constant): the week of 5 October (its Sunday the 11th, before 2026-10-12) keeps 8 and today's capped reasons; the week of 12 October is 91",
      notLaunchedView("2026-10-07").mpThisWeek.cap === 8 && notLaunchedView("2026-10-12").mpThisWeek.cap === 91 && notLaunchedView("2026-10-12").mpLastWeek.cap === 8 && cappedSum(mints, "2026-10-07") === 1.5 && cappedSum(mints, "2026-10-12") === 11.5
    );
  }

  // ════ §3 Today's three ════
  console.log("\n§3 Today's three");
  {
    gateOpen();
    const tie = () => 0.5;
    const three = pickQuests(sourcesOf(), tie);
    check(
      "PLAN → BODY → TASK: the practice, the exercise habit, the biggest due task (30 × 1.3 deadline)",
      j(three.map((q) => questIdentity(q))) === j(["PLAN:TEMPLATE:t-practice", "BODY:TEMPLATE:t-walk", "TASK:TEMPLATE:t-big"]),
      j(three.map((q) => questIdentity(q)))
    );
    const t = three[2];
    check("the TASK quest carries its track, raw and score (39)", t.kind === "TEMPLATE" && t.slot === "TASK" && t.track === "DUTY" && t.raw === 30 && t.score === 39, j(t));
    check("a deadline two days out is not 'due today or overdue'", !three.some((q) => q.kind === "TEMPLATE" && q.templateId === "t-later"));
    const shared = pickQuests(sourcesOf({ plan: { hasRoadmap: true, practices: [{ templateId: "t-walk", roadmapId: "rm1", seat: 1, ord: 1, role: "PRACTICE" }], checkpoints: [], adds: [] } }), tie);
    check(
      "no template fills two slots: a walk that is the roadmap's practice is PLAN, and BODY falls back to 'Move 20 min'",
      questIdentity(shared[0]) === "PLAN:TEMPLATE:t-walk" && questIdentity(shared[1]) === "BODY:MOVE:20",
      j(shared.map(questIdentity))
    );
    // The main goal's practice (Brain › Goals) is the day's plan, before a roadmap's; an exercise one is the day's body.
    const goalCand = cand({ templateId: "t-goal", title: "Practise the song", category: "LEARNING", recurring: true, dueDay: null, dueKind: null, track: "CRAFT", goalPractice: true });
    const noPlan = { hasRoadmap: false, practices: [], checkpoints: [], adds: [] };
    const aimed = pickQuests(sourcesOf({ candidates: [...sourcesOf().candidates, goalCand] }), tie);
    check(
      "the main goal's practice fills PLAN before the roadmap's, says why in plain words, and is on no roadmap",
      questIdentity(aimed[0]) === "PLAN:TEMPLATE:t-goal" && j(aimed[0]).includes("Today's practice for your main goal") && j(aimed[0]).includes('"roadmapId":""') && questIdentity(aimed[1]) === "BODY:TEMPLATE:t-walk",
      j(aimed[0])
    );
    const alone = pickQuests(sourcesOf({ candidates: [goalCand], plan: noPlan }), tie);
    check("with no roadmap at all it still fills PLAN, not 'Review cards'", questIdentity(alone[0]) === "PLAN:TEMPLATE:t-goal", j(alone.map(questIdentity)));
    const gone = [{ ...goalCand, open: false }, { ...goalCand, lane: "anytime" as const }].map((c) => questIdentity(pickQuests(sourcesOf({ candidates: [c], plan: noPlan }), tie)[0]));
    check("a goal's practice already done, or not due today (Anytime), is not the plan", gone.every((x) => x !== "PLAN:TEMPLATE:t-goal"), j(gone));
    const bodily = pickQuests(sourcesOf({ candidates: [...sourcesOf().candidates, { ...goalCand, title: "Dead hang", category: "EXERCISE" }] }), tie);
    check("a goal practised with the body fills BODY, before another exercise, and PLAN stays the roadmap's", questIdentity(bodily[0]) === "PLAN:TEMPLATE:t-practice" && questIdentity(bodily[1]) === "BODY:TEMPLATE:t-goal" && j(bodily[1]).includes("Today's practice for your main goal"), j(bodily.map(questIdentity)));
    const bare = pickQuests(sourcesOf({ candidates: [], plan: { hasRoadmap: false, practices: [], checkpoints: [], adds: [] }, reviewsDue: 3, weekEffortMinutes: 160 }), tie);
    check("fallbacks: 'Review 3 cards', 'Move 10 min' (150 met), 'Finish any 2 tasks'", j(bare.map((q) => q.title)) === j(["Review 3 cards", "Move 10 min", "Finish any 2 tasks"]), j(bare.map((q) => q.title)));

    const s = new FakeStore();
    const d = depsOf(s);
    const [x, y] = await Promise.all([ensureQuestSet(USER, TODAY, d), ensureQuestSet(USER, TODAY, d)]);
    const setRows = s.of("QUEST_SET", `quests:${TODAY}`);
    check("two concurrent ensureQuestSet write one 'quests:<day>' row", setRows.length === 1 && s.commits === 1 && s.attempts === 2, j({ rows: setRows.length, commits: s.commits, attempts: s.attempts }));
    check("both get the one stored set (the loser's P2002 is swallowed)", !!x && !!y && j(x) === j(y) && j(setRows[0].receipt) === j(x), j({ x, y }));
    check("the row is a sink NONE decision row that never counts for the streak", setRows[0].sink === "NONE" && setRows[0].xp === 0 && !setRows[0].countsForStreak);
    const calls = s.sourceCalls;
    const z = await ensureQuestSet(USER, TODAY, d);
    check("a third call reads the stored set and picks nothing", j(z) === j(x) && s.sourceCalls === calls && s.commits === 1);
    check("a past day without a set gets none (no chest then)", (await ensureQuestSet(USER, addDays(TODAY, -1), d)) === null && s.commits === 1);

    const sw = await swapQuestCore(USER, "TASK", d);
    check("swap TASK: the next candidate ('Email Sam'), written 'quests:<day>:swap:TASK:1'", sw.ok && sw.value.quest.kind === "TEMPLATE" && sw.value.quest.title === "Email Sam" && s.of("QUEST_SET", `quests:${TODAY}:swap:TASK:1`).length === 1, j(sw));
    const sw2 = await swapQuestCore(USER, "TASK", d);
    check("a second TASK swap without Second look is refused", !sw2.ok && /No swaps left/.test(sw2.error), j(sw2));
    const sp = await swapQuestCore(USER, "PLAN", d);
    const sb = await swapQuestCore(USER, "BODY", d);
    check("PLAN needs Scout; BODY is never swapped", !sp.ok && /Scout/.test(sp.error) && !sb.ok && /can't be swapped/.test(sb.error), j([sp, sb]));
    s.facts = (day) => ({ ...emptyDayFacts(day), doneTemplates: new Set(["t-small"]) });
    s.insert(USER, { source: "PERK", sink: "NONE", day: TODAY, occurredAt: nowOn(TODAY, 8), qty: 1, detail: "D_SWAP", dedupeKey: "perk:D_SWAP:0" });
    const sw3 = await swapQuestCore(USER, "TASK", d);
    check("a done quest cannot be swapped (even with a swap left)", !sw3.ok && /done already/.test(sw3.error), j(sw3));

    // Blueprint P32 (D36): a calibrated week's sources carry its sizes; the fallbacks take them and the set is quests-2.
    // Without them (every week while AUDIT_LAUNCH_DAY is off) the set is quests-1 exactly as above.
    check("P32: the set above is quests-1 with no sizes key (no calibration in force)", !!x && x.v === "quests-1" && !("sizes" in x), j(x));
    const sized = { move: 30, any: 3, from: "2026-W43" };
    const bareSized = pickQuests(sourcesOf({ candidates: [], plan: { hasRoadmap: false, practices: [], checkpoints: [], adds: [] }, reviewsDue: 3, weekEffortMinutes: 40, sizes: sized }), tie);
    check(
      "P32 fallbacks in a calibrated week: 'Move 30 min' and 'Finish any 3 tasks', each saying it was sized from last week's audit; 'Move 10 min' once the 150 is met",
      j(bareSized.map((q) => q.title)) === j(["Review 3 cards", "Move 30 min", "Finish any 3 tasks"]) &&
        bareSized.slice(1).every((q) => /· sized from last week's audit$/.test(q.why ?? "")) &&
        pickQuests(sourcesOf({ candidates: [], plan: { hasRoadmap: false, practices: [], checkpoints: [], adds: [] }, reviewsDue: 3, weekEffortMinutes: 160, sizes: sized }), tie)[1].title === "Move 10 min",
      j(bareSized.map((q) => [q.title, q.why]))
    );
    check("P32: a due exercise or a big task still comes first (the sizes are the fallbacks' only)", j(pickQuests(sourcesOf({ sizes: sized }), tie).map(questIdentity)) === j(three.map(questIdentity)));
    const s2 = new FakeStore();
    settled(s2);
    s2.sources = sourcesOf({ candidates: [], plan: { hasRoadmap: false, practices: [], checkpoints: [], adds: [] }, reviewsDue: 3, weekEffortMinutes: 40, sizes: sized });
    const set2 = await ensureQuestSet(USER, TODAY, depsOf(s2));
    const row2 = s2.of("QUEST_SET", `quests:${TODAY}`)[0];
    check(
      "P32: ensureQuestSet writes quests-2 with the sizes it was picked with, write-once as ever; the row is the same sink NONE decision row",
      !!set2 && set2.v === "quests-2" && j(set2.sizes) === j(sized) && j(row2?.receipt) === j(set2) && row2?.sink === "NONE" && row2.xp === 0 && !row2.countsForStreak && questRowsOf([row2], TODAY).inForce.some((q) => q.kind === "MOVE" && q.minutes === 30),
      j(set2)
    );
    s2.sources = sourcesOf({ candidates: [], plan: { hasRoadmap: false, practices: [], checkpoints: [], adds: [] }, reviewsDue: 3, weekEffortMinutes: 40 });
    check("P32: a stored quests-2 set is never re-sized (a later read returns it as stored)", j(await ensureQuestSet(USER, TODAY, depsOf(s2))) === j(set2) && s2.commits === 1);
  }

  // ════ §4 work boards ════
  console.log("\n§4 work-board templates are never quest candidates");
  {
    gateOpen();
    const onlyWork = sourcesOf({
      candidates: [
        cand({ templateId: "w-1", raw: 99, lane: "must", boardId: "wb-1" }),
        cand({ templateId: "w-2", category: "EXERCISE", boardId: "wb-1", recurring: true }),
      ],
      plan: { hasRoadmap: true, practices: [{ templateId: "w-1", roadmapId: "rm1", seat: 1, ord: 1, role: "STEP" }], checkpoints: [], adds: [] },
      reviewsDue: 0,
    });
    const q = pickQuests(onlyWork, () => 0.5);
    check(
      "with only work templates due, every slot falls back (no work template in any slot)",
      j(q.map(questIdentity)) === j(["PLAN:IDEA", "BODY:MOVE:20", "TASK:ANY"]) && !q.some((x) => x.kind === "TEMPLATE"),
      j(q.map(questIdentity))
    );
    const mixed = pickQuests(sourcesOf(), () => 0.5);
    check("the 99-raw work must never outranks a personal task", !mixed.some((x) => x.kind === "TEMPLATE" && x.templateId === "t-work"));
    const ledger: DayLedger = { day: TODAY, rawBefore: 0, lifeXp: 0, completions: [], reviews: 0, reviewXp: 0, ideas: 0, dayOpenQty: null };
    const tpl = (id: string, extra: Record<string, unknown> = {}) => ({
      id,
      title: id,
      normTitle: id,
      recurrence: null,
      dueDay: TODAY,
      dueKind: "PLANNED",
      intrinsic: false,
      autoMetric: null,
      mvv: null,
      track: "DUTY",
      band: "STANDARD",
      bandOverride: 0,
      estMinutes: 30,
      machineMinutes: 30,
      kind: "TASK",
      inbox: false,
      category: "HOME",
      ...extra,
    });
    const row = (template: Record<string, unknown>) => ({ key: String(template.id), template, lane: "today", day: TODAY, state: "open", slot: 0, streakDays: 0, projection: { raw: 10 } }) as unknown as BoardRow;
    const cands = questCandidatesOf([row(tpl("mine")), row(tpl("theirs", { boardId: "wb-1" }))], ledger, TODAY);
    check("questCandidatesOf drops a row whose template carries a work board id, and prices the rest at rawBefore 0", cands.length === 1 && cands[0].templateId === "mine" && cands[0].raw > 0, j(cands));
    // Re-pinned for blueprint P31 (D35): a side quest's row asks nothing of the day, so it is never Today's TASK quest.
    const side = questCandidatesOf([row(tpl("mine")), { ...row(tpl("walk", { captureKey: "side:body:week:2026-W40" })), side: { expiresDay: TODAY } }], ledger, TODAY);
    const goals = questCandidatesOf([row(tpl("mine")), row(tpl("prac", { captureKey: "gl:abc:1-2:p" }))], ledger, TODAY);
    check("questCandidatesOf marks the main goal's practice by its key, and only it", goals.length === 2 && goals.find((c) => c.templateId === "prac")?.goalPractice === true && !("goalPractice" in goals.find((c) => c.templateId === "mine")!), j(goals));
    check("P31: questCandidatesOf drops a side quest's row (never a TASK candidate)", side.length === 1 && side[0].templateId === "mine", j(side));
    const src = read("src/lib/momentum-server.ts");
    check(
      "the default store reads the personal Board only: loadTodayBoard(…, PERSONAL_SCOPE) and instances under PERSONAL_BOARD",
      /loadTodayBoard\(userId, day, now, PERSONAL_SCOPE\)/.test(src) && /template: PERSONAL_BOARD/.test(src)
    );
  }

  // ════ §5 the chest ════
  console.log("\n§5 the chest");
  {
    gateOpen();
    const s = new FakeStore();
    openedBefore(s);
    const d = depsOf(s);
    s.facts = (day) => ({ ...emptyDayFacts(day), doneTemplates: new Set(["t-practice", "t-big"]) });
    const early = await openChestCore(USER, d);
    check("2 of 3 done: refused, and only the quest set is written", !early.ok && /2 of 3 done/.test(early.error) && s.of("CHEST").length === 1 && s.of("MP_MINT").length === 0, j(early));
    s.facts = (day) => allDone(day);
    const [a, b] = await Promise.all([openChestCore(USER, d), openChestCore(USER, d)]);
    const chests = s.of("CHEST", `chest:${TODAY}`);
    const mints = s.of("MP_MINT", `mp:LIFE_CHEST:${TODAY}`);
    check("a double tap writes one CHEST row and one LIFE_CHEST mint", chests.length === 1 && mints.length === 1 && s.of("CHEST").length === 2, j({ chests: chests.length, mints: mints.length }));
    check(
      "both taps answer with the same chest; exactly one is the duplicate",
      a.ok && b.ok && j(a.value.receipt) === j(b.value.receipt) && [a.value.duplicate, b.value.duplicate].filter(Boolean).length === 1,
      j([a, b])
    );
    const r = a.ok ? a.value.receipt : null;
    check("u1 0.70 → UNCOMMON +8 MP; the receipt stores both rolls; the row is sink NONE (no XP)", !!r && r.tier === "UNCOMMON" && r.mp === 8 && r.xp === 0 && r.u1 === 0.7 && r.u2 === 0.5 && chests[0].sink === "NONE" && chests[0].rawXp === null, j(r));
    check("the mint is 8 MP, dated the chest's day, reason LIFE_CHEST", mints[0].qty === 8 && mints[0].day === TODAY && parseMintDetail(mints[0].detail).reason === "LIFE_CHEST");
    const third = await openChestCore(USER, d);
    check("a later tap returns the stored chest and writes nothing", third.ok && third.value.duplicate && s.of("CHEST").length === 2 && s.of("MP_MINT").length === 1);
    const old = await openChestCore(USER, { ...d, day: addDays(TODAY, -2) });
    check("only today's or yesterday's chest can be opened by tap", !old.ok);
  }

  // ════ §5b two of the three, from CHEST_TWO_FROM ════
  console.log("\n§5b two of the three open it");
  {
    gateOpen();
    const DAY: DayKey = "2027-02-10";
    const s = new FakeStore();
    openedBefore(s);
    const d = depsOf(s, { now: nowOn(DAY) });
    s.facts = (day) => ({ ...emptyDayFacts(day), doneTemplates: new Set(["t-practice"]) });
    const one = await openChestCore(USER, d);
    check("one of the three is not enough, and says how many are needed", !one.ok && one.error === "1 of 2 done for the chest." && s.of("CHEST", `chest:${DAY}`).length === 0, j(one));
    s.facts = (day) => ({ ...emptyDayFacts(day), doneTemplates: new Set(["t-practice", "t-big"]) });
    const seen = await loadMomentum(USER, DAY, d);
    check("two are: the screen shows it ready, 2 done of 3 and 2 needed", seen.live && seen.chest.state === "ready" && seen.chest.done === 2 && seen.chest.of === 3 && seen.chest.need === 2, j(seen.live && seen.chest));
    const two = await openChestCore(USER, d);
    check("...and it opens, once", two.ok && !two.value.duplicate && s.of("CHEST", `chest:${DAY}`).length === 1, j(two));
    s.facts = (day) => allDone(day);
    const three = await openChestCore(USER, d);
    check("the third done later opens no second one", three.ok && three.value.duplicate && s.of("CHEST", `chest:${DAY}`).length === 1, j(three));
    // The app opens it by itself, by the rule of the day it belongs to.
    const auto = async (today: DayKey) => {
      const a = new FakeStore();
      openedBefore(a);
      const day = addDays(today, -2);
      const quests = [
        { slot: "PLAN", kind: "IDEA", title: "Capture one idea" },
        { slot: "BODY", kind: "MOVE", minutes: 20, title: "Move 20 min" },
        { slot: "TASK", kind: "ANY", count: 2, title: "Finish any 2 tasks" },
      ];
      a.insert(USER, { source: "QUEST_SET", sink: "NONE", day, occurredAt: nowOn(day, 6), receipt: { v: "quests-1", day, quests } as never, dedupeKey: `quests:${day}` });
      a.facts = (x) => (x === day ? { ...emptyDayFacts(x), ideas: 1, fullTasks: 2 } : emptyDayFacts(x));
      await settleMomentum(USER, today, depsOf(a, { now: nowOn(today) }));
      return a.of("CHEST", `chest:${day}`).length;
    };
    check("a past day opens by the rule it was lived under: two from 1 January 2027, all three before", (await auto("2027-01-03")) === 1 && (await auto("2027-01-02")) === 0);
  }

  // ════ §6 auto-open ════
  console.log("\n§6 settleMomentum auto-opens a past ready chest");
  {
    gateOpen();
    const s = new FakeStore();
    const D2 = addDays(TODAY, -2);
    const D3 = addDays(TODAY, -3);
    const pastSet = (day: DayKey): QuestSet => ({
      v: "quests-1",
      day,
      quests: [
        { slot: "PLAN", kind: "IDEA", title: "Capture one idea" },
        { slot: "BODY", kind: "MOVE", minutes: 20, title: "Move 20 min" },
        { slot: "TASK", kind: "ANY", count: 2, title: "Finish any 2 tasks" },
      ],
    });
    for (const day of [D2, D3]) s.insert(USER, { source: "QUEST_SET", sink: "NONE", day, occurredAt: nowOn(day, 6), receipt: pastSet(day) as never, dedupeKey: `quests:${day}` });
    s.facts = (day) => (day === D2 ? { ...emptyDayFacts(day), ideas: 1, moveMinutes: [25], fullTasks: 2 } : day === D3 ? { ...emptyDayFacts(day), ideas: 1 } : emptyDayFacts(day));
    const res = await settleMomentum(USER, TODAY, depsOf(s));
    const c = s.of("CHEST", `chest:${D2}`)[0];
    check("the ready past day's chest is written, dated that day (not today)", !!c && c.day === D2 && res.chests.includes(D2), j({ c, res }));
    check("its receipt is marked auto, and its XP goes to CRAFT ('Finish any 2 tasks')", !!c && (c.receipt as { auto?: boolean }).auto === true && (c.sink === "NONE" || c.track === "CRAFT"), j(c?.receipt));
    check("a past day that was not 3 of 3 gets no chest", s.of("CHEST", `chest:${D3}`).length === 0);
    check("today's quest set was frozen by the same run", s.of("QUEST_SET", `quests:${TODAY}`).length === 1 && res.questSet);
    const before = s.rows.length;
    const again = await settleMomentum(USER, TODAY, depsOf(s));
    check("a second settle writes nothing", s.rows.length === before && !again.wrote, j(again));
    const off = new FakeStore();
    off.insert(USER, { source: "QUEST_SET", sink: "NONE", day: D2, occurredAt: nowOn(D2, 6), receipt: pastSet(D2) as never, dedupeKey: `quests:${D2}` });
    off.facts = s.facts;
    const quiet = await settleMomentum(USER, TODAY, depsOf(off, { writesOn: false }));
    check("with writes on read off (a dev server on the shared database) settle writes nothing", !quiet.wrote && off.commits === 0 && off.attempts === 0);
  }

  // ════ §7 perks ════
  console.log("\n§7 perks");
  {
    gateOpen();
    const s = new FakeStore();
    const d = depsOf(s);
    // Re-pinned 2027-01 (the reward system, 3.2): one pool, a point a level. The branch's own XP earns nothing any more.
    s.lvl = 5;
    s.branch = [
      { day: "2026-10-06", source: "TASK", templateId: "t1", xp: 900, category: "HOME", roadmapTemplate: false },
      { day: "2026-10-13", source: "TASK", templateId: "t1", xp: 900, category: "HOME", roadmapTemplate: false },
    ];
    const gate = await buyPerkCore(USER, "D_SPARE", d);
    check("the tier gate: a tier-II perk needs 2 spent in the branch first", !gate.ok && gate.error === "Spend 2 in Discipline first.", j(gate));
    const [a, b] = await Promise.all([buyPerkCore(USER, "D_STEADY", d), buyPerkCore(USER, "D_LINK", d)]);
    const okOne = [a, b].filter((r) => r.ok).length;
    const stale = [a, b].find((r) => !r.ok);
    check("two different buys at once: one lands, the stale-count one is refused", okOne === 1 && !!stale && !stale.ok && stale.error === MOMENTUM_STALE && s.of("PERK").length === 1, j([a, b]));
    const retry = await buyPerkCore(USER, a.ok ? "D_LINK" : "D_STEADY", d);
    check("the refused buy, tried again, reads the new count and lands", retry.ok && !retry.value.duplicate && s.of("PERK").length === 2, j(retry));
    const [c, e] = await Promise.all([buyPerkCore(USER, "D_SWAP", d), buyPerkCore(USER, "D_SWAP", d)]);
    check("a double tap of one perk is one PERK row; both taps answer ok", c.ok && e.ok && s.of("PERK", "perk:D_SWAP:").length === 1 && [c, e].filter((r) => r.ok && r.value.duplicate).length === 1, j([c, e]));
    const row = s.of("PERK", "perk:D_SWAP:")[0];
    check("the PERK row: sink NONE, qty = cost, detail = code, key 'perk:<code>:<epoch>'", row.sink === "NONE" && row.qty === 1 && row.detail === "D_SWAP" && row.dedupeKey === "perk:D_SWAP:0" && !row.countsForStreak);
    const tree = await loadLifeTree(USER, d);
    check(
      "loadLifeTree: Discipline 5 earned, 3 spent, 2 available; the tier-II gate is now open",
      tree.live && tree.branches.DISCIPLINE.earned === 5 && tree.branches.DISCIPLINE.spent === 3 && tree.branches.DISCIPLINE.available === 2 && tree.branches.DISCIPLINE.perks.find((p) => p.perk.code === "D_SPARE")?.state === "learnable",
      tree.live ? j(tree.branches.DISCIPLINE) : "not live"
    );
    const broke = await buyPerkCore(USER, "D_MASS", d);
    const pool = branchPointsOf(s.branch, TODAY, new Set(["D_STEADY", "D_LINK", "D_SWAP"]), 5);
    check("one pool: what Discipline spent is gone for the others too; a level an undo took back leaves none, never fewer", pool.VITALITY.earned === 2 && pool.VITALITY.available === 2 && pool.PATHFINDER.available === 2 && branchPointsOf([], TODAY, new Set(["D_STEADY", "D_LINK", "D_SWAP"]), 2).VITALITY.available === 0, j(pool));
    check("a capstone with too few points or spent is refused, nothing written", !broke.ok && s.of("PERK").length === 3, j(broke));
  }

  // ════ §8 respec ════
  console.log("\n§8 respec once per 30 life days");
  {
    gateOpen();
    const s = new FakeStore();
    s.lvl = 3;
    const on = (day: DayKey) => depsOf(s, { now: nowOn(day) });
    const R = TODAY;
    await buyPerkCore(USER, "D_STEADY", on(addDays(R, -1)));
    const empty = await respecCore(USER, depsOf(new FakeStore()));
    check("nothing owned: refused", !empty.ok && /No perks/.test(empty.error));
    const r1 = await respecCore(USER, on(R));
    check("the first respec: the RESPEC row 'respec:<day>', 1 point back", r1.ok && r1.value.refunded === 1 && s.of("RESPEC", `respec:${R}`).length === 1 && r1.value.nextDay === addDays(R, 30), j(r1));
    const t1 = await loadLifeTree(USER, on(R));
    check("after it nothing is owned and the point is available again", t1.live && t1.owned.length === 0 && t1.branches.DISCIPLINE.available === t1.branches.DISCIPLINE.earned && !t1.respec.allowed);
    const again = await buyPerkCore(USER, "D_STEADY", on(R));
    check("re-learning at once writes epoch 1 ('perk:D_STEADY:1')", again.ok && s.of("PERK", "perk:D_STEADY:1").length === 1, j(again));
    const early = await respecCore(USER, on(addDays(R, 10)));
    check("10 days later: refused, 'Next respec in 20 days.'", !early.ok && early.error === "Next respec in 20 days.", j(early));
    const day29 = await respecCore(USER, on(addDays(R, 29)));
    const day30 = await respecCore(USER, on(addDays(R, 30)));
    check("day 29 refused, day 30 allowed", !day29.ok && day30.ok && s.of("RESPEC").length === 2, j([day29, day30]));
  }

  // ════ §9 milestones and checkpoints ════
  console.log("\n§9 milestones and checkpoints");
  {
    gateOpen();
    const s = new FakeStore();
    let captures = 0;
    const moments: MomentsDeps = {
      capture: async () => {
        captures++;
        return { snap: captures };
      },
      detect: async () => [],
    };
    const d = depsOf(s, { moments });
    const D1 = "2026-10-08";
    const ms = (lineageId: string, reachedDay: DayKey, o: Partial<RoadmapPayFacts["milestones"][number]> = {}) => ({
      lineageId,
      roadmapId: "rm1",
      title: `Stage ${lineageId}`,
      track: "CRAFT" as const,
      reachedDay,
      startedDay: "2026-10-06",
      held: false,
      ...o,
    });
    s.pay = {
      milestones: [
        ms("L1", D1),
        ms("L2", D1, { held: true }),
        ms("L3", D1, { startedDay: null }),
        ms("L4", "2026-10-02", { startedDay: "2026-09-20" }),
        ms("L5", addDays(D1, 3)),
        ms("L6", addDays(D1, 5)),
        ms("L1", addDays(D1, 4)),
      ],
      checkpoints: [
        { itemLineageId: "C1", roadmapId: "rm1", label: "Mock test 1", track: "CRAFT", firstLogDay: "2026-10-09", startedDay: "2026-10-06" },
        { itemLineageId: "C0", roadmapId: "rm1", label: "Logged before launch", track: "CRAFT", firstLogDay: "2026-10-03", startedDay: "2026-09-28" },
        { itemLineageId: "C9", roadmapId: "rm1", label: "Never started", track: "CRAFT", firstLogDay: "2026-10-09", startedDay: null },
      ],
    };
    const res = await settleMomentum(USER, TODAY, d);
    const m1 = s.of("MILESTONE", "ms:L1");
    check("a reached, started milestone pays once per lineage: MILESTONE 250 XP dated reachedDay", m1.length === 1 && m1[0].xp === 250 && m1[0].day === D1 && m1[0].sink === "TRACK" && m1[0].track === "CRAFT" && m1[0].rawXp === null && !m1[0].countsForStreak, j(m1));
    check("its LIFE_MILESTONE mint is 50 MP", s.of("MP_MINT", "mp:LIFE_MILESTONE:L1")[0]?.qty === 50);
    check(
      "never held when you began (HELD_AT_START, or never started) and never before launch",
      ["L2", "L3", "L4"].every((l) => s.of("MILESTONE", `ms:${l}`).length === 0 && s.of("MP_MINT", `mp:LIFE_MILESTONE:${l}`).length === 0),
      j(s.of("MILESTONE").map((r) => r.dedupeKey))
    );
    const l6 = s.of("MP_MINT", "mp:LIFE_MILESTONE:L6")[0];
    check(
      "the third in 30 days pays its XP but a 0-MP decision row ('2 milestones paid in the last 30 days')",
      s.of("MP_MINT", "mp:LIFE_MILESTONE:L5")[0]?.qty === 50 && !!l6 && l6.qty === 0 && l6.detail === "LIFE_MILESTONE · 2 milestones paid in the last 30 days" && s.of("MILESTONE", "ms:L6").length === 1,
      j(l6)
    );
    const cp = s.of("CHECKPOINT", "cp:C1");
    check("a checkpoint taken: CHECKPOINT 80 XP dated the log's day, counting for the run; 12 MP", cp.length === 1 && cp[0].xp === 80 && cp[0].day === "2026-10-09" && cp[0].countsForStreak && s.of("MP_MINT", "mp:LIFE_CHECKPOINT:C1")[0]?.qty === 12, j(cp));
    check("no checkpoint logged before launch or of a milestone never started pays", s.of("CHECKPOINT").length === 1);
    check("the run reports what it paid", j(res.milestones) === j(["L1", "L5", "L6"]) && j(res.checkpoints) === j(["C1"]), j(res));
    check("the writes ran inside the moments pattern: one snapshot before, one after", captures === 2, String(captures));
    const n = s.rows.length;
    const again = await settleMomentum(USER, TODAY, d);
    check("idempotent: a second settle writes nothing and takes no snapshot", s.rows.length === n && !again.wrote && captures === 2);
    // The ledger as stored, so the window guard holds and only the row's own key can refuse the replay.
    const L: MomentumLedger = { launch: LAUNCH, units: new Map(), chests: [], perkRows: [], paid: [], bodyKept: new Set(), mints: s.of("MP_MINT") };
    let dup = false;
    try {
      await s.commit(USER, planMilestone(USER, ms("L1", D1), L, NOW, ROLL));
    } catch (err) {
      dup = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
    }
    check("replaying a paid milestone's rows meets its key (P2002) and writes nothing", dup && s.rows.length === n);

    const sc = new FakeStore();
    sc.insert(USER, { source: "PERK", sink: "NONE", day: "2026-10-06", occurredAt: nowOn("2026-10-06", 9), qty: 5, detail: "P_CHEST", dedupeKey: "perk:P_CHEST:0" });
    sc.insert(USER, { source: "PERK", sink: "NONE", day: "2026-10-06", occurredAt: nowOn("2026-10-06", 9), qty: 3, detail: "P_SUMMIT", dedupeKey: "perk:P_SUMMIT:0" });
    sc.pay = { milestones: [ms("S1", D1)], checkpoints: [] };
    await settleMomentum(USER, TODAY, depsOf(sc));
    const summit = sc.of("CHEST", "chest:ms:S1")[0];
    const sr = summit?.receipt as { tier?: string; summit?: boolean } | undefined;
    check("Summit fire pays 325 XP; Summit chest opens a RARE chest 'chest:ms:<lineage>' dated the reach", sc.of("MILESTONE", "ms:S1")[0]?.xp === 325 && !!summit && sr?.tier === "RARE" && sr?.summit === true && summit.day === D1, j(summit));
  }

  // ════ §10 the loaders, live ════
  console.log("\n§10 the loaders, live");
  {
    gateOpen();
    const s = new FakeStore();
    const d = depsOf(s);
    // Active 16, 17, 18; 19 empty (a freeze holds it: the bank starts at 1); today empty so far.
    for (const day of ["2026-10-16", "2026-10-17", "2026-10-18"]) taskRow(s, day, `i-${day}`);
    const view = await loadMomentum(USER, TODAY, d);
    check("before any set is frozen the loader previews the three and writes nothing", view.live && !view.frozen && view.quests.length === 3 && s.commits === 0);
    if (view.live) {
      check(
        "the run: 3 days, yesterday held by the starting freeze, at risk, bank 0",
        view.run.current === 3 && view.run.heldYesterday && view.run.atRisk && view.run.bank === 0 && view.run.grid.length === 35 && view.run.grid[view.run.grid.length - 1].mark === "open",
        j({ ...view.run, grid: view.run.grid.slice(-6) })
      );
      check("the chest is locked at 0 of 3, with the published odds", view.chest.state === "locked" && view.chest.done === 0 && view.chest.of === 3 && Math.round(view.chest.odds.rare) === 12);
    }
    const quiet = await loadNudgeFacts(USER, nowOn(TODAY, 20), depsOf(s, { writesOn: false }));
    check("with writes on read off the nudge previews the three and writes nothing", quiet.due && quiet.quest?.title === "Tax return" && s.commits === 0);
    const nf = await loadNudgeFacts(USER, nowOn(TODAY, 20), d);
    check("the nudge at 20:00: in the window, nothing done, not claimed: due, naming the one of the three that is the user's own (never the app's 'Move 20 min')", nf.live && nf.inWindow && nf.begun && nf.due && nf.quest?.slot === "TASK" && nf.quest.title === "Tax return", j(nf));
    check("with writes on, the nudge freezes the day's set when none exists (ensureQuestSet)", s.of("QUEST_SET", `quests:${TODAY}`).length === 1);
    s.prefsRow = { nudge: "off", flameSkin: null };
    const offN = await loadNudgeFacts(USER, nowOn(TODAY, 20), d);
    check("UserPrefs.nudge 'off' is respected", !offN.due && !offN.nudgeOn);
    s.prefsRow = null;
    taskRow(s, TODAY, "i-today");
    const kept = await loadNudgeFacts(USER, nowOn(TODAY, 20), d);
    check("once today has a momentum action it is no longer due", !kept.due && kept.actionDone, j(kept));
    const commits = s.commits;
    const fresh = await loadMomentum(USER, TODAY, d);
    check("loadMomentum never writes; with the set frozen it reads it (frozen) and offers the TASK swap", fresh.live && s.commits === commits && fresh.frozen && fresh.quests.find((q) => q.slot === "TASK")?.swapsLeft === 1, fresh.live ? j(fresh.quests) : "not live");
  }

  await rewards();

  // ── sources ──
  console.log("\n§11 sources");
  {
    const src = read("src/lib/momentum-server.ts");
    const actions = read("src/app/actions/momentum.ts");
    check("momentum-server has no unkeyed draw (momentum-check scans src/lib/momentum*.ts too)", !/Math\.random|getRandomValues|randomBytes|randomUUID|randomInt\b/.test(src));
    check("every chance is momentumRoll over a momentum.ts key", /momentumRoll\(key\)/.test(src) && /chestKey\(p\.userId, p\.day, 1\)/.test(src) && /questTieKey\(userId, day, templateId\)/.test(src));
    check("mints go through mastery.ts mintLifeMasteryOps; no MasteryLedgerEntry write of its own", /mintLifeMasteryOps\(userId, m\)/.test(src) && !/masteryLedgerEntry\s*\.\s*(create|createMany|upsert|update)/.test(src));
    check("roadmap tables are read only from momentum-server", !/roadmap(Milestone|Item|Reading|QuestWeek)?\s*\.\s*(create|createMany|upsert|update|updateMany|delete|deleteMany)\b/.test(src));
    check("the paying writes open with lifeLockOp", /if \(w\.lock\) ops\.push\(lifeLockOp\(userId\)\)/.test(src));
    check(
      "actions: 'use server', and every export an async function that never throws (run(...) catches)",
      actions.startsWith('"use server";') && (actions.match(/^export async function \w+/gm) ?? []).length === 7 && !/^export (const|let|function) /m.test(actions) && /catch \(err\)/.test(actions)
    );
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

/** The reward system (2027-01): what the three wait for, gifts, one pool, goal pay, days set aside. */
async function rewards(): Promise<void> {
  gateOpen();
  const noPlan = { hasRoadmap: false, practices: [], checkpoints: [], adds: [] };
  const nothing = (o: Partial<QuestSources> = {}) => sourcesOf({ candidates: [], plan: noPlan, reviewsDue: 0, weekEffortMinutes: 0, ...o });
  const goalCand = cand({ templateId: "t-goal", title: "Practise: hold a talk", category: "LEARNING", recurring: true, dueDay: null, dueKind: null, track: "CRAFT", goalPractice: true });
  const deed = (store: FakeStore, source: "REVIEW" | "IDEA_CREATE", day: DayKey) => store.insert(USER, { source, sink: "DOMAIN", day, occurredAt: nowOn(day, 9), xp: 1, countsForStreak: true, dedupeKey: `${source}:${day}` });

  console.log("\n§12 the three wait for something to do, and begin small");
  {
    const s = new FakeStore();
    s.sources = nothing({ bare: true });
    const d = depsOf(s);
    const v = await loadMomentum(USER, TODAY, d);
    const settledRun = await settleMomentum(USER, TODAY, d);
    check("an empty account: no set is written and none is shown; the chest is not ready", (await ensureQuestSet(USER, TODAY, d)) === null && s.commits === 0 && !settledRun.questSet && v.live && v.quests.length === 0 && v.chest.state === "locked" && !(await openChestCore(USER, d)).ok);
    deed(s, "REVIEW", TODAY);
    const set = await ensureQuestSet(USER, TODAY, d);
    check("the first deed of the day lets the next read write it", set?.quests.length === 3, j(set));
    check("small to begin with: Move 10 min and any 1 task, saying so", j(set?.quests.slice(1).map((q) => [q.title, q.why])) === j([["Move 10 min", "Small to begin with."], ["Finish any 1 task", "Small to begin with."]]), j(set));
    const h = new FakeStore();
    h.sources = nothing();
    check("a habit not due today is enough (the board shows nothing, and the sources are not bare)", (await ensureQuestSet(USER, TODAY, depsOf(h))) !== null);
    const old = new FakeStore();
    settled(old);
    old.sources = nothing();
    check("from the eighth day on: Move 20 min and any 2", (await ensureQuestSet(USER, TODAY, depsOf(old)))?.quests.slice(1).map((q) => q.title).join() === "Move 20 min,Finish any 2 tasks");
    check("small wins over a calibration's larger sizes", pickQuests(nothing({ small: true, sizes: { move: 30, any: 3, from: "2026-W43" } }), () => 0.5).slice(1).map((q) => q.title).join() === "Move 10 min,Finish any 1 task");
    const withGoal = (day: DayKey) => apart(day, pickQuests(nothing({ day, small: true, candidates: [goalCand] }), () => 0.5));
    const count = (day: DayKey, f: Partial<DayFacts>) => withGoal(day).filter((q) => questDone(q, { ...emptyDayFacts(day), ...f })).length;
    const [NEW, OLD] = ["2027-01-05", "2026-12-31"] as const;
    const practised = { doneTemplates: new Set(["t-goal"]), fullTasks: 1, fullTemplates: ["t-goal"] };
    check("a practice is a task too: beside one a small day asks for another, so one tap never closes two; days before keep their rule", withGoal(NEW).at(-1)?.title === "Finish 1 other task" && withGoal(OLD).at(-1)?.title === "Finish any 1 task" && count(NEW, practised) === 1 && count(OLD, practised) === 2);
    check("...and one more task closes it, whether the practice was in full, at its minimum, or not at all", count(NEW, { ...practised, fullTasks: 2, fullTemplates: ["t-goal", "x"] }) === 2 && count(NEW, { doneTemplates: new Set(["t-goal"]), fullTasks: 1, fullTemplates: ["x"] }) === 2 && count(NEW, { fullTasks: 1, fullTemplates: ["x"] }) === 1);
    const late: QuestSet = { v: "quests-1", day: NEW, quests: [{ slot: "PLAN", kind: "IDEA", title: "Capture one idea" }, { slot: "BODY", kind: "MOVE", minutes: 10, title: "Move 10 min" }, { slot: "TASK", kind: "ANY", count: 1, title: "Finish any 1 task" }] };
    const swapped = questsInForce(late, [{ v: "quest-swap-1", day: NEW, slot: "PLAN", n: 0, auto: true, quest: { slot: "PLAN", kind: "TEMPLATE", role: "PRACTICE", templateId: "t-goal", roadmapId: "", title: "Practise" } }]);
    check("...also when the goal was set after the day's three were fixed", swapped.filter((q) => questDone(q, { ...emptyDayFacts(NEW), ...practised })).length === 1, j(swapped));
  }

  console.log("\n§13 a main goal set later the same day");
  {
    const s = new FakeStore();
    settled(s);
    s.sources = nothing({ reviewsDue: 12 });
    const at = (hour: number) => depsOf(s, { now: nowOn(TODAY, hour) });
    await ensureQuestSet(USER, TODAY, at(8));
    const reads = s.sourceCalls;
    await settleMomentum(USER, TODAY, at(9));
    check("without one, a page load reads nothing heavy and swaps nothing", s.sourceCalls === reads && s.of("QUEST_SET").length === 1);
    s.goalFrom = nowOn(TODAY, 10);
    s.sources = nothing({ reviewsDue: 12, candidates: [goalCand] });
    s.facts = (day) => ({ ...emptyDayFacts(day), reviews: 3 });
    await settleMomentum(USER, TODAY, at(11));
    check("a Mind lock already begun stays", s.of("QUEST_SET").length === 1);
    s.facts = (day) => emptyDayFacts(day);
    const run = await settleMomentum(USER, TODAY, at(11));
    const row = s.of("QUEST_SET", `quests:${TODAY}:swap:PLAN:0`)[0];
    const v = await loadMomentum(USER, TODAY, at(11));
    check("an untouched one gives way to the goal's practice: n 0, auto", run.wrote && !!row && (row.receipt as { auto?: boolean }).auto === true && v.live && questIdentity(v.quests[0].quest) === "PLAN:TEMPLATE:t-goal", j(row));
    const n = s.rows.length;
    await settleMomentum(USER, TODAY, at(12));
    check("written once", s.rows.length === n);
    s.insert(USER, { source: "PERK", sink: "NONE", day: TODAY, occurredAt: nowOn(TODAY, 8), qty: 1, detail: "P_SCOUT", dedupeKey: "perk:P_SCOUT:0" });
    const before = await loadMomentum(USER, TODAY, at(12));
    const mine = await swapQuestCore(USER, "PLAN", at(12));
    const after = await loadMomentum(USER, TODAY, at(12));
    check("it used none of the user's swaps, and a swap by hand wins", before.live && before.quests[0].swapsLeft === 1 && mine.ok && mine.value.n === 1 && after.live && questIdentity(after.quests[0].quest) === "PLAN:IDEA" && after.quests[0].swapsLeft === 0, j(mine));
  }

  console.log("\n§14 the chest's two gifts");
  {
    const s = new FakeStore();
    s.facts = allDone;
    const locked = await loadMomentum(USER, TODAY, depsOf(s));
    const [a, b] = await Promise.all([openChestCore(USER, depsOf(s)), openChestCore(USER, depsOf(s))]);
    const r = a.ok ? a.value.receipt : null;
    check("the first ever is known beforehand: chest.gift 'first'", locked.live && locked.chest.gift === "first");
    check("it is fixed: a rare look, 20 XP, 8 MP and the Ember flame, whatever the roll", !!r && isChestReceipt(r) && r.gift === "first" && r.tier === "RARE" && r.xp === 20 && r.mp === 8 && r.cosmetic === "flame-ember", j(r));
    check("a double tap opens it once and mints once", b.ok && s.of("CHEST").length === 1 && s.of("MP_MINT").length === 1 && s.of("MP_MINT")[0].qty === 8);
    check("the flame is put on at once", s.prefsRow?.flameSkin === "flame-ember");
    const chosen = new FakeStore();
    chosen.facts = allDone;
    chosen.prefsRow = { nudge: null, flameSkin: "flame-cobalt" };
    await openChestCore(USER, depsOf(chosen));
    check("…unless another was chosen", chosen.prefsRow?.flameSkin === "flame-cobalt");
    const opened = await loadMomentum(USER, TODAY, depsOf(s));
    check("it neither counts toward nor resets the rare that is due", opened.live && opened.chest.gift === "first" && opened.chest.sinceRare === 0 && opened.chest.pityIn === 10);

    // Monday 12 to Sunday 18 October is gold: six days. TODAY is the Tuesday after.
    const g = new FakeStore();
    g.facts = allDone;
    openedBefore(g);
    for (let i = 0; i < 6; i++) taskRow(g, addDays("2026-10-12", i), `g${i}`);
    const next = await loadMomentum(USER, TODAY, depsOf(g));
    const [y, t] = [await openChestCore(USER, depsOf(g, { day: "2026-10-19" } as MomentumDeps)), await openChestCore(USER, depsOf(g))];
    const gold = t.ok ? t.value.receipt : null;
    check("after a gold week the next chest is a rare one, its item still rolled", next.live && next.chest.gift === "gold" && !y.ok && gold?.gift === "gold" && gold.tier === "RARE" && gold.item === "HOARD" && gold.u2 === 0.5 && !gold.pity, j([y, gold]));
    const wed = depsOf(g, { now: nowOn("2026-10-21") });
    const later = await openChestCore(USER, wed);
    check("only the week's first one", later.ok && later.value.receipt.gift === undefined && later.value.receipt.tier === "UNCOMMON" && later.value.receipt.sinceRare === 1, j(later));
    const silver = new FakeStore();
    silver.facts = allDone;
    openedBefore(silver);
    for (let i = 0; i < 4; i++) taskRow(silver, addDays("2026-10-12", i), `s${i}`);
    const plain = await openChestCore(USER, depsOf(silver));
    check("a silver week gives none", plain.ok && !("gift" in plain.value.receipt) && plain.value.receipt.tier === "UNCOMMON", j(plain));
  }

  console.log("\n§15 one pool of points, and the perks on offer");
  {
    const codes = (owned: string[], level: number, roadmap = false, more: Partial<PerkNeeds> = {}) => perkOfferOf(new Set(owned), level, { ...NO_NEEDS, roadmap, ...more }).map((p) => p.code).join();
    check("level 1: the cheapest open perk of each branch", codes([], 1) === "D_STEADY,P_PRACTICE,V_WARM");
    check("no point left, or everything owned: nothing is offered", codes([], 0) === "" && codes(["D_STEADY"], 1) === "");
    check("only what the points and the tier gates allow", codes(["D_STEADY", "D_LINK", "D_SWAP"], 4) === "P_PRACTICE,V_WARM" && codes(["D_STEADY", "D_LINK", "D_SWAP"], 5) === "D_SPARE,P_PRACTICE,V_WARM");
    const path = ["P_PRACTICE", "P_WAYMARK", "P_SCOUT"];
    // Finding 27: it did nothing, and the offer did not say so.
    check("what works only with a roadmap is not offered without one", codes(path, 9) === "D_STEADY,P_WINDS,V_WARM" && codes(path, 9, true) === "D_STEADY,P_SURVEY,V_WARM" && codes([...path, "P_WINDS"], 9) === "D_STEADY,V_WARM" && codes([...path, "P_WINDS"], 9, true) === "D_STEADY,P_SURVEY,V_WARM", codes([...path, "P_WINDS"], 9));
    const trained = { trained: true };
    check("what pays on a walk or a session is offered once one was logged, and Pacer, for walking bests, once a walk was", codes(["V_WARM"], 2) === "D_STEADY,P_PRACTICE" && codes(["V_WARM"], 2, false, trained) === "D_STEADY,P_PRACTICE,V_STRIDE" && !codes(["V_WARM", "V_STRIDE"], 20, false, trained).includes("V_PACER") && codes(["V_WARM", "V_STRIDE"], 20, false, { trained: true, walked: true }).includes("V_PACER"), codes(["V_WARM", "V_STRIDE"], 20, false, { trained: true, walked: true }));
    check("Scout comes first of its branch, with two shelves to pick from", codes([], 1, false, { shelves: 1 }) === "D_STEADY,P_PRACTICE,V_WARM" && codes([], 1, false, { shelves: 2 }) === "D_STEADY,P_SCOUT,V_WARM");
    // Every set a user can own on the way: nothing on offer waits for a thing that is not there.
    const empty = new Set<string>(["P_SURVEY", "P_RATIONS", "P_CAMP", "V_STRIDE", "V_PACER", "V_BREATH", "V_SPARK", "V_ENDURE", "V_PEAK", "P_SCOUT"]);
    const taken: string[] = [];
    let idle = "";
    for (let offer = codes([], 60); offer !== ""; offer = codes(taken, 60)) {
      idle ||= offer.split(",").find((c) => empty.has(c)) ?? "";
      taken.push(offer.split(",")[0]);
    }
    check("no perk on offer does nothing: no walk, no roadmap, one shelf, to the last one", idle === "" && taken.length > 10, idle || taken.join());
    const s = new FakeStore();
    s.lvl = 2;
    const v = await loadMomentum(USER, TODAY, depsOf(s));
    check("the loader hands over the points and the offer, and asks about a roadmap only when it matters", v.live && j(v.points) === '{"total":2,"spent":0,"left":2}' && v.perkOffer.length === 3 && s.roadmapReads === 0, v.live ? j([v.points, v.perkOffer]) : "");
    const [x, y] = await Promise.all([buyPerkCore(USER, "D_STEADY", depsOf(s)), buyPerkCore(USER, "V_WARM", depsOf(s))]);
    check("two devices spending the last points at once, in two branches: one lands", [x, y].filter((r) => r.ok).length === 1 && s.of("PERK").length === 1, j([x, y]));
  }

  console.log("\n§16 a goal's milestone, paid by its key");
  {
    const s = new FakeStore();
    const cp = { itemLineageId: "goal.g1.0.0", roadmapId: "g1", label: "Hold a talk", track: "CRAFT" as const, firstLogDay: TODAY, startedDay: TODAY };
    const [a, b] = await Promise.all([commitGoalPay(USER, cp, depsOf(s)), commitGoalPay(USER, cp, depsOf(s))]);
    check("a milestone pays 80 XP and 12 MP once; the second answers with what is stored", a?.xp === 80 && a.mp === 12 && b?.xp === 80 && b.mp === 12 && [a.duplicate, b.duplicate].filter(Boolean).length === 1 && s.of("CHECKPOINT", "cp:goal.g1.0.0").length === 1 && s.of("MP_MINT").length === 1, j([a, b]));
    const last = await commitGoalPay(USER, { lineageId: "goal.g1.1.2", roadmapId: "g1", title: "Hold a talk", track: "CRAFT", reachedDay: TODAY, startedDay: TODAY, held: false }, depsOf(s));
    // Finding 17: a day whose only deed is the last step still counts.
    const only = new FakeStore();
    await commitGoalPay(USER, { lineageId: "goal.g1.1.2", roadmapId: "g1", title: "Hold a talk", track: "CRAFT", reachedDay: TODAY, startedDay: TODAY, held: false }, depsOf(only));
    const view = await loadMomentum(USER, TODAY, depsOf(only));
    check("finishing the goal is a deed of its day: Day 1, the dot, the run", momentumActiveDays(only.rows, LAUNCH).has(TODAY) && view.live && view.days.total === 1 && view.days.todayDone && view.run.todayKept, view.live ? j(view.days) : "");
    check("the goal's last one pays 250 XP and 50 MP", last?.xp === 250 && last.mp === 50 && !last.early && s.of("MILESTONE", "ms:goal.g1.1.2")[0]?.sourceId === "g1", j(last));
    await commitGoalPay(USER, { ...cp, itemLineageId: "goal.g1.0.1" }, depsOf(s));
    const third = await commitGoalPay(USER, { ...cp, itemLineageId: "goal.g1.0.2" }, depsOf(s));
    check("a third within 30 days pays its XP and no MP", third?.xp === 80 && third.mp === 0, j(third));
    // 2027-01: a step pays 80 now. One that was paid 40 keeps its 40: the stored row answers, and nothing is added.
    const was = new FakeStore();
    was.insert(USER, { source: "CHECKPOINT", sink: "TRACK", track: "CRAFT", day: addDays(TODAY, -9), occurredAt: nowOn(addDays(TODAY, -9), 9), xp: 40, countsForStreak: true, sourceId: "g1", detail: "Hold a talk", dedupeKey: "cp:goal.g1.0.0" });
    const old = await commitGoalPay(USER, cp, depsOf(was));
    check("one paid when it was 40 XP still reads 40, and passing it again adds nothing", old?.xp === 40 && old.duplicate && was.rows.length === 1, j([old, was.rows.length]));
    check("before the launch day nothing is written", (await commitGoalPay(USER, { ...cp, itemLineageId: "x" }, depsOf(new FakeStore(), { launchDay: null }))) === null);
  }

  console.log("\n§17 days, and days set aside");
  {
    const s = new FakeStore();
    // Deeds on 12, 13 and 14; 15 to 19 missed; TODAY is Tuesday the 20th.
    deed(s, "REVIEW", "2026-10-12");
    deed(s, "IDEA_CREATE", "2026-10-13");
    taskRow(s, "2026-10-14", "a");
    const missed = ["2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18", "2026-10-19"];
    const v = await loadMomentum(USER, TODAY, depsOf(s));
    check("a day of cards alone counts: Day 3", v.live && v.days.total === 3 && !v.days.todayDone, v.live ? j(v.days) : "");
    check("the missed days since the last deed, one of them covered by a rest day", v.live && j(v.days.missedBefore) === j(missed) && !v.days.awayToday && v.run.bank === 0 && v.run.current === 0);
    const [a, b] = await Promise.all([markAwayCore(USER, missed, depsOf(s)), markAwayCore(USER, missed, depsOf(s))]);
    const rows = s.of("REPAIR", "away:");
    check("'I was ill or away' writes one row a day, once from two tabs", a.ok && b.ok && rows.length === 5 && [a.value.duplicate, b.value.duplicate].filter(Boolean).length === 1 && rows.every((r) => r.sink === "NONE" && r.xp === 0 && !r.countsForStreak), j([a, b]));
    const w = await loadMomentum(USER, TODAY, depsOf(s));
    check("the days then hold the run and give the rest day back", w.live && w.run.current === 3 && w.run.bank === 1 && w.days.awayToday && w.days.dots[0].state === "away" && j(w.days.need) === j({ bronze: 3, silver: 5, gold: 6 }), w.live ? j([w.days, { ...w.run, grid: 0 }]) : "");
    const bad = await Promise.all([markAwayCore(USER, [TODAY], depsOf(s)), markAwayCore(USER, [addDays(TODAY, -15)], depsOf(s)), markAwayCore(USER, ["2026-10-13"], depsOf(s)), markAwayCore(USER, [], depsOf(s))]);
    check("refused: today, older than 14 days, a day with a deed, nothing", bad.every((r) => !r.ok) && s.of("REPAIR").length === 5, j(bad));
    taskRow(s, "2026-10-19", "late");
    const z = await loadMomentum(USER, TODAY, depsOf(s));
    check("a deed put on such a day later wins over it", z.live && z.days.dots[0].state === "done" && z.days.total === 4);
    const closed = new FakeStore();
    check("the view hands over what can be set aside, the deed today or not", v.live && w.live && j(v.days.canSetAside) === j(missed.slice(1)) && w.days.canSetAside.length === 0, v.live ? j(v.days.canSetAside) : "");
    check("before the launch day it refuses", !(await markAwayCore(USER, ["2026-10-19"], depsOf(closed, { launchDay: null }))).ok && closed.reads === 0);
  }

  console.log("\n§17b a run counts as a day, and the reminder stops after three");
  {
    const s = new FakeStore();
    taskRow(s, "2026-10-13", "a");
    s.moved = ["2026-10-14", "2026-10-19", TODAY];
    const v = await loadMomentum(USER, TODAY, depsOf(s));
    check("a run or a lift of ten minutes makes its day a day done, today's too", v.live && v.days.total === 4 && v.days.todayDone && v.days.dots[0].state === "done", v.live ? j(v.days) : "");
    check("... with no XP, no row and no day in the run behind the pay", v.live && v.run.current === 0 && s.rows.length === 1 && s.commits === 0);
    check("last week by its days: two of them done", v.live && v.lastWeekDays.count === 2 && v.lastWeekDays.dots.length === 7, v.live ? j(v.lastWeekDays) : "");
    const ran = await loadNudgeFacts(USER, nowOn(TODAY, 20), depsOf(s));
    check("the reminder: a run today is a day done, so none goes out", ran.actionDone && !ran.due);

    const n = new FakeStore();
    taskRow(n, "2026-10-14", "a");
    const sent = (day: DayKey) => n.insert(USER, { source: "NUDGE", sink: "NONE", day, occurredAt: nowOn(day, 20), dedupeKey: `nudge:${day}` });
    const at20 = () => loadNudgeFacts(USER, nowOn(TODAY, 20), depsOf(n));
    sent("2026-10-15");
    sent("2026-10-16");
    const two = await at20();
    check("two without an answer: still due", two.due && !two.unanswered, j(two));
    sent("2026-10-18");
    const three = await at20();
    check("three without an answer: no more", !three.due && three.unanswered, j(three));
    n.checks = ["2026-10-17"];
    check("a check-up since the first of the three is an answer", (await at20()).due);
    n.checks = ["2026-10-14"];
    check("one before them is not", !(await at20()).due);
    n.checks = [TODAY];
    const today = await at20();
    check("a check-up today: the day is answered, none goes out", today.checked && !today.due);
    n.checks = [];
    taskRow(n, "2026-10-19", "b");
    check("a day done since the last of them starts the count again", (await at20()).due);
    const bare = new FakeStore();
    bare.sources = nothing({ bare: true });
    check("an account with nothing done and no three yet is never reminded", !(await loadNudgeFacts(USER, nowOn(TODAY, 20), depsOf(bare, { writesOn: false }))).due);
  }

  await chests();
  await locks();
  await facts();
  await collection();
  await steps();
}

const setOf = (day: DayKey, quests: Quest[]): QuestSet => ({ v: "quests-1", day, quests });
const putSet = (store: FakeStore, set: QuestSet) => store.insert(USER, { source: "QUEST_SET", sink: "NONE", day: set.day, occurredAt: nowOn(set.day, 6), receipt: set as never, dedupeKey: `quests:${set.day}` });
const Q = {
  practice: { slot: "PLAN", kind: "TEMPLATE", role: "PRACTICE", templateId: "t-goal", roadmapId: "", title: "Practise: hold a talk" },
  step: { slot: "PLAN", kind: "TEMPLATE", role: "STEP", templateId: "t-step", roadmapId: "rm1", title: "Plan step · Book the hall" },
  checkpoint: { slot: "PLAN", kind: "CHECKPOINT", itemLineageId: "c1", roadmapId: "rm1", label: "Mock test", title: "Take the checkpoint · Mock test" },
  add: { slot: "PLAN", kind: "ADD", domainIds: ["d1"], domainLabel: "Speech", title: "Add 1 card to Speech" },
  reviews: { slot: "PLAN", kind: "REVIEWS", count: 5, title: "Review 5 cards" },
  idea: { slot: "PLAN", kind: "IDEA", title: "Capture one idea" },
  run: { slot: "BODY", kind: "TEMPLATE", templateId: "t-run", title: "Run" },
  move: { slot: "BODY", kind: "MOVE", minutes: 20, title: "Move 20 min" },
  big: { slot: "TASK", kind: "TEMPLATE", templateId: "t-big", track: "DUTY", raw: 30, score: 30, title: "Tax return" },
  any: { slot: "TASK", kind: "ANY", count: 2, title: "Finish any 2 tasks" },
} as const satisfies Record<string, Quest>;

/** Finding 11: a chest the app opened after a day away. */
async function chests(): Promise<void> {
  console.log("\n§18 a chest left for two days");
  const two = addDays(TODAY, -2);
  const s = new FakeStore();
  openedBefore(s);
  putSet(s, setOf(two, [Q.idea, Q.move, Q.any]));
  s.facts = (day) => (day === two ? allDone(day) : emptyDayFacts(day));
  const run = await settleMomentum(USER, TODAY, depsOf(s));
  const v = await loadMomentum(USER, TODAY, depsOf(s));
  check("it comes up with the day it belongs to", j(run.chests) === j([two]) && v.live && v.chest.yesterday?.day === two && v.chest.yesterday.receipt.tier === "UNCOMMON", v.live ? j(v.chest.yesterday) : "");
  const next = await loadMomentum(USER, addDays(TODAY, 1), depsOf(s, { now: nowOn(addDays(TODAY, 1)) }));
  check("…on the day it was opened, not for days after", next.live && next.chest.yesterday === null);
}

/** Finding 7 and 8: whatever happens to the three in the day, all of them can still be closed. */
async function locks(): Promise<void> {
  console.log("\n§19 no lock is ever left that the day cannot close");
  const noPlan = { hasRoadmap: false, practices: [], checkpoints: [], adds: [] };
  const open = (id: string, o: Partial<QuestCandidate> = {}) => cand({ templateId: id, title: id, recurring: true, dueDay: null, dueKind: null, ...o });
  const goal = open("t-goal", { goalPractice: true, category: "LEARNING", track: "CRAFT" });
  const goal2 = open("t-goal2", { goalPractice: true, category: "LEARNING", track: "CRAFT" });
  const run = open("t-run", { category: "EXERCISE", track: "BODY" });
  const big = cand({ templateId: "t-big", raw: 30 });
  const small = cand({ templateId: "t-small", raw: 8 });
  const checkpoint = { itemLineageId: "c1", roadmapId: "rm1", seat: 1, ord: 1, label: "Mock test", open: true };
  const add = { roadmapId: "rm1", seat: 1, ord: 1, domainIds: ["d1"], domainLabel: "Speech", open: true };
  const src = (o: Partial<QuestSources> = {}) => sourcesOf({ candidates: [], plan: noPlan, reviewsDue: 0, ...o });
  /** What doing one lock leaves in the day's facts. */
  const doing = (q: Quest, f: DayFacts): DayFacts => {
    switch (q.kind) {
      case "TEMPLATE":
        return { ...f, doneTemplates: new Set([...f.doneTemplates, q.templateId]) };
      case "CHECKPOINT":
        return { ...f, checkpoints: new Set([q.itemLineageId]) };
      case "ADD":
        return { ...f, ideas: f.ideas + 1, ideaDomains: [...f.ideaDomains, q.domainIds[0]] };
      case "REVIEWS":
        return { ...f, reviews: q.count };
      case "IDEA":
        return { ...f, ideas: f.ideas + 1 };
      case "MOVE":
        return { ...f, moveMinutes: [...f.moveMinutes, q.minutes] };
      case "ANY":
        return { ...f, fullTasks: q.count };
    }
  };
  const some = (o: Partial<DayFacts>): DayFacts => ({ ...emptyDayFacts(TODAY), ...o });
  /** [what happened, the three as fixed, the day now, what was done, the lock it is about, what that lock is now]. */
  const table: [string, Quest[], QuestSources, DayFacts, QuestSlot, string][] = [
    ["template: still there, nothing done", [Q.practice, Q.run, Q.big], src({ candidates: [goal, run, big] }), some({}), "PLAN", "PLAN:TEMPLATE:t-goal"],
    ["template: done, so it left the board", [Q.practice, Q.run, Q.big], src({ candidates: [{ ...goal, open: false }, run, big] }), some({ doneTemplates: new Set(["t-goal"]) }), "PLAN", "PLAN:TEMPLATE:t-goal"],
    ["goal: its step was marked, the next practice comes tomorrow", [Q.practice, Q.move, Q.big], src({ candidates: [big], reviewsDue: 4 }), some({}), "PLAN", "PLAN:REVIEWS"],
    ["goal: another goal is the main one now", [Q.practice, Q.move, Q.big], src({ candidates: [goal2, big], reviewsDue: 4 }), some({}), "PLAN", "PLAN:TEMPLATE:t-goal2"],
    ["goal: put away, and nothing else is planned", [Q.practice, Q.move, Q.any], src(), some({}), "PLAN", "PLAN:IDEA"],
    ["goal: skipped for today", [Q.practice, Q.move, Q.big], src({ candidates: [{ ...goal, open: false }, big] }), some({}), "PLAN", "PLAN:IDEA"],
    ["plan step: the roadmap was archived with it", [Q.step, Q.move, Q.big], src({ candidates: [big] }), some({}), "PLAN", "PLAN:IDEA"],
    ["plan checkpoint: still asked", [Q.checkpoint, Q.move, Q.any], src({ plan: { ...noPlan, checkpoints: [checkpoint] } }), some({}), "PLAN", "PLAN:CHECKPOINT:c1"],
    ["plan checkpoint: the roadmap asks it no more", [Q.checkpoint, Q.move, Q.any], src({ plan: { ...noPlan, checkpoints: [{ ...checkpoint, open: false }] } }), some({}), "PLAN", "PLAN:IDEA"],
    ["plan card: still asked", [Q.add, Q.move, Q.any], src({ plan: { ...noPlan, adds: [add] } }), some({}), "PLAN", "PLAN:ADD:d1"],
    ["plan card: its topic is gone", [Q.add, Q.move, Q.any], src({ plan: { ...noPlan, adds: [{ ...add, open: false }] } }), some({}), "PLAN", "PLAN:IDEA"],
    ["cards: 3 of 5 answered, 2 due", [Q.reviews, Q.move, Q.any], src({ reviewsDue: 2 }), some({ reviews: 3 }), "PLAN", "PLAN:REVIEWS"],
    ["cards: 3 of 5 answered, the last 2 archived", [Q.reviews, Q.move, Q.any], src(), some({ reviews: 3 }), "PLAN", "PLAN:REVIEWS"],
    ["cards: none answered, all of them archived", [Q.reviews, Q.move, Q.any], src(), some({}), "PLAN", "PLAN:IDEA"],
    ["cards: the count could not be read", [Q.reviews, Q.move, Q.any], src({ dueUnread: true }), some({}), "PLAN", "PLAN:REVIEWS"],
    ["capture: always there", [Q.idea, Q.move, Q.any], src(), some({}), "PLAN", "PLAN:IDEA"],
    ["body: the exercise was put away", [Q.practice, Q.run, Q.big], src({ candidates: [goal, big] }), some({}), "BODY", "BODY:MOVE:20"],
    ["body: another exercise is due", [Q.practice, Q.run, Q.big], src({ candidates: [goal, big, open("t-swim", { category: "EXERCISE" })] }), some({}), "BODY", "BODY:TEMPLATE:t-swim"],
    ["move: always there", [Q.idea, Q.move, Q.any], src(), some({}), "BODY", "BODY:MOVE:20"],
    ["task: put off to tomorrow, another is due", [Q.practice, Q.move, Q.big], src({ candidates: [goal, small] }), some({}), "TASK", "TASK:TEMPLATE:t-small"],
    ["task: deleted, and nothing else is due", [Q.idea, Q.move, Q.big], src(), some({}), "TASK", "TASK:ANY"],
    ["any: always there", [Q.idea, Q.move, Q.any], src(), some({ fullTasks: 1 }), "TASK", "TASK:ANY"],
  ];
  const wrong: string[] = [];
  for (const [what, three, sources, facts, slot, want] of table) {
    const s = new FakeStore();
    settled(s);
    putSet(s, setOf(TODAY, three));
    s.sources = sources;
    let f = facts;
    s.facts = (day) => (day === TODAY ? f : emptyDayFacts(day));
    s.suspect = ["PLAN", "BODY", "TASK"];
    const before = s.rows.length;
    await settleMomentum(USER, TODAY, depsOf(s));
    const v = await loadMomentum(USER, TODAY, depsOf(s));
    if (!v.live) continue;
    const got = questIdentity(v.quests.find((q) => q.slot === slot)!.quest);
    const stuck = v.quests.filter((q) => lockStuck(q.quest, sources, f)).map((q) => q.identity);
    for (const q of v.quests) if (!q.done) f = doing(q.quest, f);
    const after = await loadMomentum(USER, TODAY, depsOf(s));
    const changed = s.rows.length - before;
    await settleMomentum(USER, TODAY, depsOf(s));
    const ready = after.live && after.chest.state === "ready";
    if (got !== want || stuck.length > 0 || !ready || s.rows.length - before !== changed || (got === questIdentity(three.find((q) => q.slot === slot)!) && what.includes("always") && changed > 0)) wrong.push(`${what}: ${got}, stuck ${stuck.join()}, ready ${ready}, rows ${changed}`);
  }
  check(`${table.length} states of the six kinds of lock: each is closed by what it names now, and the chest opens`, wrong.length === 0, wrong.join(" | "));

  // A lighter day (now-lighter.ts): what it keeps opens the chest, whatever the day's three were before it.
  {
    const on = CHEST_TWO_FROM;
    const item = (id: string, minutes: number, o: { recurrence?: string; category?: string; captureKey?: string; mvv?: string } = {}) =>
      ({ kind: "task", id: `t:${id}`, title: id, minutes, row: { key: id, lane: "today", state: "open", estMinutes: minutes, progress: null, subtasks: [], template: { id, title: id, kind: "TASK", compulsory: false, recurrence: null, dueDay: on, dueKind: "PLANNED", category: "GENERAL", captureKey: null, mvv: null, autoMetric: null, inbox: false, intrinsic: false, ...o } } }) as unknown as NowItem;
    const list = [item("t-big", 60), item("t-run", 30, { recurrence: "DAILY", category: "EXERCISE" }), item("t-goal", 20, { recurrence: "DAILY", captureKey: "gl:cm0goal000000000000000001:1-2:p", mvv: "5 min" }), item("t-small", 10), item("t-third", 15)];
    const d = new FakeStore();
    const at = (store: FakeStore) => depsOf(store, { now: nowOn(on) });
    for (let n = 1; n <= 9; n++) taskRow(d, addDays(on, -n), `old-${n}`);
    putSet(d, setOf(on, [Q.practice, Q.run, Q.big]));
    const all = { "t-big": big, "t-run": run, "t-goal": goal, "t-small": small, "t-third": cand({ templateId: "t-third", raw: 5 }) };
    d.sources = src({ candidates: Object.values(all) });
    await settleMomentum(USER, on, at(d));
    const was = await loadMomentum(USER, on, at(d));
    const light = was.live ? lighterOf(list, on, was.chest, was.quests) : null;
    const keep = light?.keep.map((i) => i.id.slice(2)) ?? [];
    // The moved ones are due tomorrow, and the skipped habit is off for today: neither is on the board's list.
    d.suspect = ["BODY", "TASK"];
    d.sources = src({ candidates: Object.entries(all).filter(([id]) => keep.includes(id)).map(([, c]) => c) });
    await settleMomentum(USER, on, at(d));
    const now = await loadMomentum(USER, on, at(d));
    d.facts = (day) => (day === on ? { ...emptyDayFacts(on), doneTemplates: new Set(keep), fullTasks: 1 } : emptyDayFacts(day));
    d.sources = src({ candidates: Object.entries(all).filter(([id]) => keep.includes(id)).map(([, c]) => ({ ...c, open: false })) });
    await settleMomentum(USER, on, at(d));
    taskRow(d, on, "kept");
    const done = await loadMomentum(USER, on, at(d));
    check(
      "a lighter day keeps two that open the chest, the practice at its minimum and a task, and it is a day done: Day N goes on",
      keep.length === 2 && keep.includes("t-goal") && now.live && now.chest.state === "locked" && done.live && done.chest.state === "ready" && was.live && done.days.todayDone && done.days.total === was.days.total + 1,
      `${keep.join()} | ${now.live ? now.quests.map((q) => q.identity).join() : ""} | ${done.live ? `${done.chest.state} ${done.chest.done}` : ""}`
    );
    // Its Undo, before anything is done: the day's three are the ones they were.
    d.facts = (day) => emptyDayFacts(day);
    d.sources = src({ candidates: Object.values(all) });
    await settleMomentum(USER, on, at(d));
    const undone = await loadMomentum(USER, on, at(d));
    check("...and its Undo gives the day's three back", was.live && undone.live && j(undone.quests.map((q) => q.identity)) === j(was.quests.map((q) => q.identity)), undone.live ? j(undone.quests.map((q) => q.identity)) : "");
  }

  const s = new FakeStore();
  settled(s);
  putSet(s, setOf(TODAY, [Q.practice, Q.move, Q.big]));
  s.sources = src({ candidates: [goal, big] });
  await settleMomentum(USER, TODAY, depsOf(s));
  check("with nothing changed the board is not read again", s.sourceCalls === 0 && s.commits === 0 && s.asked.length === 1);
  s.suspect = ["PLAN"];
  s.sources = src({ candidates: [big] });
  await settleMomentum(USER, TODAY, depsOf(s));
  const gone = await loadMomentum(USER, TODAY, depsOf(s));
  s.sources = src({ candidates: [goal, big] });
  await settleMomentum(USER, TODAY, depsOf(s));
  const back = await loadMomentum(USER, TODAY, depsOf(s));
  const n = s.rows.length;
  await settleMomentum(USER, TODAY, depsOf(s));
  check("a task that comes back (Undo) takes its lock back, once", gone.live && back.live && questIdentity(gone.quests[0].quest) === "PLAN:IDEA" && questIdentity(back.quests[0].quest) === "PLAN:TEMPLATE:t-goal" && s.rows.length === n && j(s.of("QUEST_SET", `quests:${TODAY}:swap`).map((r) => r.dedupeKey)) === j([0, 0.01].map((x) => questSwapKey(TODAY, "PLAN", x))) && s.asked.at(-2)?.includes("PLAN:TEMPLATE:t-goal") === true);
  const cards: Quest = { slot: "PLAN", kind: "REVIEWS", count: 10, title: "Review 10 cards", why: "" };
  const day = (reviews: number): DayFacts => ({ ...emptyDayFacts(TODAY), reviews });
  const given = (reviews: number) => lockInstead(cards, Q.practice, src({ candidates: [goal, big], reviewsDue: 10 - reviews }), day(reviews), () => 0, new Set(), new Set());
  check("a put-off task that comes back takes its lock back only while nothing is done for the new one", given(0) === Q.practice && given(7) === null);
  s.suspect = ["TASK"];
  s.sources = src({ candidates: [goal, small, cand({ templateId: "t-third", raw: 5 })] });
  await settleMomentum(USER, TODAY, depsOf(s));
  const mine = await swapQuestCore(USER, "TASK", depsOf(s));
  check("the app's change uses none of the user's swaps, and the next one by hand wins over it", mine.ok && mine.value.n === 1 && mine.value.quest.title === "t-third", j(mine));
  s.sources = src({ candidates: [goal] });
  await settleMomentum(USER, TODAY, depsOf(s));
  const last = await loadMomentum(USER, TODAY, depsOf(s));
  check("…and a lock swapped by hand is renewed the same way", last.live && questIdentity(last.quests[2].quest) === "TASK:ANY" && s.of("QUEST_SET", questSwapKey(TODAY, "TASK", 1.01)).length === 1, last.live ? j(last.quests[2]) : "");
}

/** What the real store reads of a day, over stubbed tables. */
async function facts(): Promise<void> {
  console.log("\n§20 the day's facts, as the database gives them");
  const db = prisma as unknown as Record<string, unknown>;
  const day = dateColumn(TODAY);
  type Rows = Record<string, unknown>[];
  let events: Rows = [];
  let instances: Rows = [];
  let sessions: Rows = [];
  let templates: Rows = [];
  let due = 0;
  let answered: Rows = [];
  const stub = (name: string, value: unknown) => Object.defineProperty(db, name, { value, configurable: true });
  const idsIn = (w: { id?: { in: string[] }; captureKey?: { in: string[] } }) => templates.filter((t) => (w.id ? w.id.in.includes(t.id as string) : w.captureKey!.in.includes(t.captureKey as string)));
  stub("activityEvent", { findMany: async () => events, groupBy: async () => answered });
  stub("taskInstance", { findMany: async (q: { where: { status?: string; templateId?: { in: string[] } } }) => instances.filter((i) => !q.where.status || (i.status === q.where.status && q.where.templateId!.in.includes(i.templateId as string))) });
  stub("roadmapReading", { findMany: async () => [] });
  stub("roadmap", { findMany: async () => [] });
  stub("idea", { findMany: async () => [{ id: "i1", domainId: "d1" }], count: async () => due });
  stub("taskTemplate", { findMany: async (q: { where: { archivedAt?: null } & Parameters<typeof idsIn>[0] }) => idsIn(q.where).filter((t) => q.where.archivedAt === undefined || t.archivedAt == null) });
  stub("exerciseSession", { findMany: async () => sessions });
  const row = (o: Record<string, unknown>) => ({ id: "e1", day, source: "TASK", sink: "TRACK", templateId: null, sourceId: null, occurredAt: NOW, countsForStreak: true, receipt: null, dedupeKey: null, ...o });
  const inst = (templateId: string, status: string, captureKey: string | null = null) => ({ id: `i-${templateId}`, templateId, day, status, source: "manual", template: { captureKey } });
  const read = async () => (await readDayFacts(USER, [TODAY])).get(TODAY)!;

  const each: [string, boolean][] = [];
  for (const status of ["DONE", "DONE_LATE", "DONE_MVV", "MADE_UP", "SKIPPED", "UNDONE"]) {
    instances = [inst("t-goal", status), inst("t-run", status), inst("t-big", status)];
    events = [row({ templateId: "t-goal", sourceId: "i-t-goal", receipt: { factors: [{ key: "K", value: status === "DONE_MVV" ? 0.3 : 1 }], minutes: 5 } })];
    const f = await read();
    each.push([status, [Q.practice, Q.run, Q.big].every((q) => questDone(q, f)) && [Q.practice, Q.run, Q.big].some((q) => questDone(q, f))]);
    if (status === "DONE_MVV") check("a minimum is no full task: 'Finish any n' still waits", f.fullTasks === 0);
  }
  check("a task lock closes on every way to be done, the minimum too, and on nothing else", j(each) === j([["DONE", true], ["DONE_LATE", true], ["DONE_MVV", true], ["MADE_UP", true], ["SKIPPED", false], ["UNDONE", false]]), j(each));

  events = [];
  templates = [{ id: "t-goal", captureKey: "gl:g1:0-1:p", archivedAt: NOW, updatedAt: NOW }, { id: "t-other", captureKey: "gl:g1:0-2:p", archivedAt: null, updatedAt: nowOn(TODAY, 5) }];
  instances = [inst("t-test", "DONE", "gl:g1:0-1:t")];
  const passed = await read();
  instances = [inst("t-test", "UNDONE", "gl:g1:0-1:t")];
  const taken = await read();
  check("a passed test closes the lock its practice was; taken back, it opens again", questDone(Q.practice, passed) && !passed.doneTemplates.has("t-other") && !questDone(Q.practice, taken));

  instances = [];
  const session = (o: Record<string, unknown>) => ({ day, kind: "RUN", durationMin: 30, distanceKm: 5, angleDeg: 0, variant: null, poolM: null, avgWatts: null, startedAt: null, endedAt: null, ...o });
  const moves = async (o: Record<string, unknown>) => {
    sessions = [session(o)];
    return questDone(Q.move, await read());
  };
  const kinds = { run: await moves({}), ride: await moves({ kind: "CYCLE", distanceKm: 10 }), swim: await moves({ kind: "SWIM", distanceKm: 1 }), gym: await moves({ kind: "LIFT", distanceKm: 0, startedAt: NOW, endedAt: NOW }), yoga: await moves({ kind: "YOGA", distanceKm: 0 }) };
  check("a run, a ride, a swim, a gym session and yoga close 'Move 20 min'", Object.values(kinds).every(Boolean), j(kinds));
  const not = { short: await moves({ durationMin: 15, distanceKm: 2.5 }), byCar: await moves({ distanceKm: 40 }), openLift: await moves({ kind: "LIFT", distanceKm: 0, startedAt: NOW }), deleted: await moves({ kind: "DELETED" }), otherDay: await moves({ day: dateColumn(addDays(TODAY, -1)) }) };
  check("one too short, too fast, still open, deleted or of another day does not", !Object.values(not).some(Boolean), j(not));
  sessions = [];

  const idea = (countsForStreak: boolean) => [row({ source: "IDEA_CREATE", sink: "DOMAIN", sourceId: "i1", countsForStreak })];
  events = idea(false);
  const filed = await read();
  events = idea(true);
  const written = await read();
  check("a card made of an older note does not close 'Capture one idea'; one written today does", !questDone(Q.idea, filed) && questDone(Q.add, filed) && questDone(Q.idea, written));

  // The cheap question before the board is read again.
  const since = nowOn(TODAY, 6);
  const ask = async (inForce: Quest[], first: Quest[] = []) => [...(await prismaMomentumStore.suspects!(USER, TODAY, NOW, since, inForce, first))].join();
  const tpl = (id: string, o: Record<string, unknown> = {}) => ({ id, captureKey: null, archivedAt: null, updatedAt: nowOn(TODAY, 5), ...o });
  templates = [tpl("t-goal"), tpl("t-run"), tpl("t-big")];
  const three = [Q.practice, Q.run, Q.big];
  const calm = await ask(three);
  templates = [tpl("t-goal", { archivedAt: NOW }), tpl("t-big", { updatedAt: NOW })];
  const all = await ask(three);
  templates = [tpl("t-goal"), tpl("t-run"), tpl("t-big")];
  instances = [inst("t-run", "SKIPPED")];
  const skipped = await ask(three);
  instances = [];
  const came = await ask([Q.idea, Q.move, Q.any], [Q.practice]);
  check("suspects: a task put away, gone, changed or skipped, or one that came back; else nothing", calm === "" && all === "PLAN,BODY,TASK" && skipped === "BODY" && came === "PLAN", j([calm, all, skipped, came]));
  due = 2;
  answered = [{ sourceId: "a", _count: { _all: 1 } }, { sourceId: "b", _count: { _all: 1 } }, { sourceId: "c", _count: { _all: 1 } }];
  const enough = await ask([Q.reviews, Q.move, Q.any]);
  due = 1;
  check("suspects: fewer cards left than asked; a checkpoint or a card no roadmap asks for", enough === "" && (await ask([Q.reviews, Q.move, Q.any])) === "PLAN" && (await ask([Q.checkpoint])) === "PLAN" && (await ask([Q.add])) === "PLAN" && (await ask([Q.idea, Q.move, Q.any])) === "");
}

// ════ §21 the collection ════

const noFacts = (o: Partial<CollectFacts> = {}): CollectFacts => ({ tasks: [], cards: [], sessions: [], goals: [], places: { n: 0, deeds: 0, days: null }, backs: [], checks: [], quotes: [], ...o });
/** A store that counts too. */
class CollectFake extends FakeStore implements CollectStore {
  /** Null: it could not be read. */
  done: CollectFacts | null = noFacts();
  doneReads = 0;
  claims = 0;
  async collectFacts(): Promise<CollectFacts | null> {
    await tick();
    this.doneReads++;
    return this.done;
  }
  async claim(userId: string, claims: readonly Claim[], now: Date): Promise<string[]> {
    await tick();
    this.claims++;
    const fresh = claims.filter((c) => !this.rows.some((r) => r.dedupeKey === `got:${c.id}`));
    for (const c of fresh) this.insert(userId, { source: "COLLECT", sink: "NONE", day: c.day, occurredAt: now, xp: 0, qty: c.qty, countsForStreak: false, detail: c.title, dedupeKey: `got:${c.id}` });
    return fresh.map((c) => c.id);
  }
  async put(userId: string, e: ActivityInput & { dedupeKey: string }): Promise<void> {
    await this.drop(userId, e.dedupeKey);
    this.insert(userId, e);
  }
  async drop(_userId: string, key: string): Promise<void> {
    await tick();
    this.rows = this.rows.filter((r) => r.dedupeKey !== key);
  }
  async goalFacts(): Promise<CollectFacts["goals"]> {
    return this.done?.goals ?? [];
  }
}
const receiptOf = (r: LedgerRow | undefined) => r?.receipt as { find?: Find; choice?: [Find, Find]; u3?: number; u4?: number; u5?: number } | undefined;
const sheet = (find: object) => ({ v: "chest-1", u1: 0.1, u2: 0.1, tier: "COMMON", item: null, xp: 10, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 0, u3: 0.5, u4: 0.5, ...find });
const putChest = (s: FakeStore, day: DayKey, find: object) => s.insert(USER, { source: "CHEST", sink: "TRACK", track: "CRAFT", day, occurredAt: nowOn(day, 12), xp: 10, receipt: sheet(find) as never, dedupeKey: `chest:${day}` });

async function collection(): Promise<void> {
  console.log("\n§21 the collection");
  gateOpen();
  const yesterday = addDays(TODAY, -1);
  const two = addDays(TODAY, -2);
  const music = (o: Partial<CollectFacts["tasks"][number]> = {}) => ({ title: "Practise guitar", category: "LEARNING", key: null, n: 4, deeds: 4, minutes: 80, days: { [TODAY]: 1, [yesterday]: 1 }, ...o });

  {
    const s = new CollectFake();
    openedBefore(s);
    s.facts = (day) => allDone(day);
    s.done = noFacts({ tasks: [music()] });
    const [a, b] = await Promise.all([openChestCore(USER, depsOf(s)), openChestCore(USER, depsOf(s))]);
    const row = s.of("CHEST", `chest:${TODAY}`);
    const r = receiptOf(row[0]);
    check("a chest holds a find by what was done: the first is an object, of music; its rolls are in the receipt", row.length === 1 && r?.find?.k === "object" && r.find.id.startsWith("music-") && r.u3 === 0.5 && r.u4 === 0.5 && /Find: object/.test(row[0].detail ?? ""), j([r, row[0]?.detail]));
    check("two devices at once: one chest, one object, both show it", a.ok && b.ok && !!a.value.show?.find && j(a.value.show) === j(b.value.show) && a.value.duplicate !== b.value.duplicate, j([a, b]));
    const v = await loadMomentum(USER, TODAY, depsOf(s, { collect: true }));
    const plain = await loadMomentum(USER, TODAY, depsOf(s));
    check("the view has the collection and what the chest held, only when asked", v.live && !!v.collect?.lastFind && v.collect.objects === 1 && !!v.chest.show?.find && plain.live && !("collect" in plain) && !("show" in plain.chest), v.live ? j(v.collect) : "");
    const old = new FakeStore();
    openedBefore(old);
    old.facts = (day) => allDone(day);
    const before = await openChestCore(USER, depsOf(old));
    check("a store that doesn't count gives the chest of before: no find, nothing to show", before.ok && !receiptOf(old.of("CHEST", `chest:${TODAY}`)[0])?.find && !("show" in before.value));

    const rare = new CollectFake();
    putChest(rare, addDays(TODAY, -5), { find: { k: "object", id: "music-1", n: 1 } });
    rare.facts = (day) => allDone(day);
    rare.done = noFacts({ tasks: [music()], sessions: [{ kind: "WALK", n: 3, deeds: 9, days: { [TODAY]: 3 } }] });
    const roll = (key: string) => (key.endsWith("|1") ? 0.99 : key.endsWith("|3") ? 0.01 : 0.5);
    const at = depsOf(rare, { roll });
    const res = await openChestCore(USER, at);
    const c = receiptOf(rare.of("CHEST", `chest:${TODAY}`)[0]);
    check("a rare chest holds two to choose from, and no find yet", res.ok && res.value.receipt.tier === "RARE" && c?.choice?.length === 2 && !c.find && c.u5 === 0.5 && j(c.choice[0]) !== j(c.choice[1]) && res.value.show?.choice?.picked === null && res.value.show.find === null, j([c, res]));
    const cd: CollectDeps = { now: NOW, store: rare };
    const [p, q] = await Promise.all([pickFindCore(USER, TODAY, 1, cd), pickFindCore(USER, TODAY, 0, cd)]);
    const later = await pickFindCore(USER, TODAY, 0, cd);
    const rows = rare.of("COLLECT", "pick:");
    check("picked twice: one row, and everyone hears the one that stands", rows.length === 1 && p.ok && q.ok && later.ok && j(p.value.find) === j(q.value.find) && later.value.duplicate && j(later.value.find) === j(p.value.find) && p.value.duplicate !== q.value.duplicate && rows[0].sink === "NONE" && rows[0].xp === 0, j([p, q, later, rows]));
    check("a day with no choice has nothing to pick", !(await pickFindCore(USER, addDays(TODAY, -5), 0, cd)).ok && !(await pickFindCore(USER, yesterday, 0, cd)).ok);
  }

  {
    const s = new CollectFake();
    settled(s);
    openedBefore(s);
    s.done = noFacts({ places: { n: 12, deeds: 30, days: null } });
    await settleMomentum(USER, TODAY, depsOf(s));
    check("without `collect` a settle with no past chest reads no counts and wins nothing", s.doneReads === 0 && s.claims === 0 && s.of("COLLECT").length === 0);
    const said: { dedupeKey: string; tier?: number }[][] = [];
    const moments = { before: async () => null, detect: async () => [], keep: async (_u: string, drafts: readonly { dedupeKey: string }[]) => (said.push([...drafts]), drafts.map((d) => ({ ...d, tier: 2 }))) } as unknown as MomentsDeps;
    const [run, tick2] = await Promise.all([settleMomentum(USER, TODAY, depsOf(s, { collect: true, moments })), settleMomentum(USER, TODAY, depsOf(s, { moments }))]);
    const got = s.of("COLLECT", "got:");
    check("with it, a run with nothing else to do wins what the days and the places proved", run.wrote && got.some((r) => r.dedupeKey === "got:wood-olive") && got.some((r) => r.dedupeKey === "got:wood-birch") && got.length >= 3 && got.every((r) => r.sink === "NONE" && r.xp === 0 && !r.countsForStreak), j(got.map((r) => r.dedupeKey)));
    check("…said once, whatever the number", said.length === 1 && said[0].length === 1 && run.celebrations.length === 1, j(said));
    check("…and a tick's settle at the same moment shares the run", tick2 === run && s.claims === 1);
    const again = await settleMomentum(USER, TODAY, depsOf(s, { collect: true, moments }));
    check("…won once, ever", !again.wrote && s.of("COLLECT", "got:").length === got.length && said.length === 1);
    check("the three rarest woods are always said", ALWAYS_SAID.size === 3 && [...ALWAYS_SAID].every((k) => k.startsWith("got:wood-")));
    const broken = new CollectFake();
    settled(broken);
    broken.claim = async () => {
      throw new Error("down");
    };
    const log = console.error;
    console.error = () => {};
    const fine = await settleMomentum(USER, TODAY, depsOf(broken, { collect: true }));
    console.error = log;
    check("a claim that fails never fails the settle", fine.questSet);
  }

  {
    const s = new CollectFake();
    s.done = null;
    openedBefore(s);
    s.facts = (day) => allDone(day);
    const res = await openChestCore(USER, depsOf(s));
    check("counts that can't be read: a tapped chest still holds something", res.ok && !!receiptOf(s.of("CHEST", `chest:${TODAY}`)[0])?.find, j(res));
    const v = await loadMomentum(USER, TODAY, depsOf(s, { collect: true }));
    check("…and the page has no collection, which is not an empty one", v.live && v.collect === null);

    const past = new CollectFake();
    openedBefore(past);
    past.done = null;
    past.facts = (day) => (day === two ? allDone(day) : emptyDayFacts(day));
    putSet(past, setOf(two, [Q.idea, Q.move, Q.any]));
    await settleMomentum(USER, TODAY, depsOf(past, { collect: true }));
    const waits = past.of("CHEST", `chest:${two}`).length === 0;
    past.done = noFacts({ tasks: [music({ days: { [two]: 2 } })] });
    past.doneReads = 0;
    await settleMomentum(USER, TODAY, depsOf(past));
    const r = receiptOf(past.of("CHEST", `chest:${two}`)[0]);
    check("a past chest waits for the next run, and then reads the counts without `collect` too", waits && past.doneReads === 1 && r?.find?.k === "object", j([waits, past.doneReads, r]));

    const long = new CollectFake();
    openedBefore(long, "2026-10-05");
    long.done = null;
    const far = addDays(TODAY, 1);
    putSet(long, setOf("2026-10-06", [Q.idea, Q.move, Q.any]));
    long.facts = (day) => (day === "2026-10-06" ? allDone(day) : emptyDayFacts(day));
    await settleMomentum(USER, far, depsOf(long, { now: nowOn(far) }));
    check("…but not past two weeks: a chest is never lost", long.of("CHEST", "chest:2026-10-06").length === 1);
  }

  {
    const s = new CollectFake();
    const key = "gl:g1:1-1:p";
    const goal = { id: "g1", fieldId: "f1", goal: "Play guitar", field: "Guitar", family: null, theme: null, own: null, main: true, marks: null };
    const boost = (on: "practice" | "move" = "practice") => ({ find: { k: "boost", xp: 15, on } });
    putChest(s, TODAY, boost());
    s.done = noFacts({ goals: [goal], tasks: [music({ key, days: { [TODAY]: 1 } })] });
    await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    const same = s.of("BOOST").length;
    const next = addDays(TODAY, 1);
    s.done = noFacts({ goals: [goal], tasks: [music({ key, days: { [TODAY]: 1, [next]: 1 } })] });
    const tomorrow = depsOf(s, { now: nowOn(next), collect: true });
    await settleMomentum(USER, next, tomorrow);
    await settleMomentum(USER, next, tomorrow);
    const paid = s.of("BOOST");
    check("a boost is not paid on the chest's own day", same === 0);
    check("…and once by the next practice: 15 XP to the chest's track, no day of its own", paid.length === 1 && paid[0].day === next && paid[0].xp === 15 && paid[0].sink === "TRACK" && paid[0].track === "CRAFT" && paid[0].rawXp === null && !paid[0].countsForStreak && paid[0].dedupeKey === `boost:${TODAY}`, j(paid));
    const many = new CollectFake();
    for (const d of ["2026-10-12", "2026-10-14", "2026-10-16"]) putChest(many, d, boost());
    const wk = ["2026-10-19", "2026-10-20"];
    many.done = noFacts({ goals: [goal], tasks: [music({ key, days: Object.fromEntries(wk.map((d) => [d, 1])) })] });
    await settleMomentum(USER, TODAY, depsOf(many, { collect: true }));
    check("…at most two in a week", many.of("BOOST").length === 2, j(many.of("BOOST").map((r) => [r.dedupeKey, r.day])));
  }

  {
    const s = new CollectFake();
    const d: CollectDeps = { now: NOW, store: s };
    putChest(s, yesterday, { find: { k: "treat", id: "cup" } });
    const wear = await wearChestCore(USER, "wood-olive", d);
    s.insert(USER, { source: "COLLECT", sink: "NONE", day: TODAY, occurredAt: NOW, xp: 0, qty: 1, detail: "Olive wood", dedupeKey: "got:wood-olive" });
    const worn = await wearChestCore(USER, "wood-olive", d);
    const plain = await wearChestCore(USER, null, d);
    check("a chest look not won can't be used; a won one can, and the plain one again: one row", !wear.ok && worn.ok && plain.ok && s.of("COLLECT", "wear:").length === 1 && s.of("COLLECT", "wear:")[0].detail === "plain", j([wear, worn, plain]));
    const id = "7d9f1c1e-3c55-4b1e-8a51-0d7f3f1f2a10";
    const add = await addTreatCore(USER, id, "  A long   bath ", d);
    await addTreatCore(USER, id, "A long bath", d);
    const bad = [await addTreatCore(USER, "x", "Tea", d), await addTreatCore(USER, id, "a", d), await addTreatCore(USER, id, "x".repeat(61), d)];
    const hard = await addTreatCore(USER, "7d9f1c1e-3c55-4b1e-8a51-0d7f3f1f2a11", "I want to kill myself", d);
    check("a treat is added once however often it is sent, tidied; a wrong one is refused", add.ok && s.of("COLLECT", "treat:").length === 1 && s.of("COLLECT", "treat:")[0].detail === "A long bath" && bad.every((r) => !r.ok), j(s.of("COLLECT", "treat:")));
    check("words that ask for people are not stored", !hard.ok && /isn't saved/.test(hard.ok ? "" : hard.error) && s.of("COLLECT", "treat:").length === 1);
    await removeTreatCore(USER, id, d);
    check("…and removed", s.of("COLLECT", "treat:").length === 0);
    const took = await tookTreatCore(USER, yesterday, true, d);
    const on = s.of("COLLECT", "took:").length;
    await tookTreatCore(USER, yesterday, false, d);
    check("a treat is taken, or not yet, only on a day that had one", took.ok && on === 1 && s.of("COLLECT", "took:").length === 0 && !(await tookTreatCore(USER, two, true, d)).ok);
    s.done = noFacts({ goals: [{ id: "g1", fieldId: "f1", goal: "Play guitar", field: "Guitar", family: null, theme: null, own: null, main: true, marks: null }], tasks: [music()] });
    const was = await loadTopicRow(USER, { of: "goal", id: "g1" }, d);
    const set = await setTopicCore(USER, { of: "goal", id: "g1" }, "cooking", d);
    await setTopicCore(USER, { of: "goal", id: "g1" }, "language", d);
    const is = await loadTopicRow(USER, { of: "goal", id: "g1" }, d);
    check("a goal's topic set by the user wins, in one row", was?.topic === "music" && set.ok && is?.topic === "language" && s.of("COLLECT", "topic:").length === 1, j([was, set, is]));
    check("…and only a real one", !(await setTopicCore(USER, { of: "goal", id: "g1" }, "nope" as never, d)).ok && !(await setTopicCore(USER, { of: "goal", id: "a b" }, "music", d)).ok && !(await setTopicCore(USER, { of: "x" as never, id: "g1" }, "music", d)).ok);
    check("a goal that isn't there has no row", (await loadTopicRow(USER, { of: "goal", id: "gone" }, d)) === null);
    const page = await loadCollection(USER, NOW, d);
    s.done = null;
    const half = await loadCollection(USER, NOW, d);
    check("the page loads, also when the counts can't be read", !!page && !!half);
    const ahead = { ...d, launchDay: LATER };
    const n = s.rows.length;
    const shut = [await pickFindCore(USER, TODAY, 0, ahead), await wearChestCore(USER, null, ahead), await addTreatCore(USER, id, "Tea", ahead), await removeTreatCore(USER, id, ahead), await tookTreatCore(USER, yesterday, true, ahead), await setTopicCore(USER, { of: "goal", id: "g1" }, "music", ahead)];
    await loadCollection(USER, NOW, ahead);
    check("before the launch day every save is refused and writes nothing", shut.every((r) => !r.ok) && s.rows.length === n);
  }

  {
    // Warm-up: moved today and the perk owned give two; either one alone gives one; the first chest has its own.
    const perk = (s: FakeStore, code: string, day: DayKey) => s.insert(USER, { source: "PERK", sink: "NONE", day, occurredAt: nowOn(day, 8), detail: code, dedupeKey: `perk:${code}:0` });
    const walk: CollectFacts["sessions"] = [{ kind: "WALK", n: 1, deeds: 1, days: { [TODAY]: 1 } }];
    const opened = async (o: { perk: boolean; moved: boolean; first?: boolean }) => {
      const s = new CollectFake();
      if (!o.first) putChest(s, addDays(TODAY, -5), { find: { k: "object", id: "music-metronome", n: 1 } });
      if (o.perk) perk(s, "V_WARM", two);
      s.facts = (day) => allDone(day);
      s.done = noFacts({ tasks: [music(), music({ title: "Cook dinner" })], sessions: o.moved ? walk : [] });
      const before = await loadMomentum(USER, TODAY, depsOf(s, { collect: true }));
      const a = await openChestCore(USER, depsOf(s));
      const again = await openChestCore(USER, depsOf(s));
      const after = await loadMomentum(USER, TODAY, depsOf(s, { collect: true }));
      const r = receiptOf(s.of("CHEST", `chest:${TODAY}`)[0]);
      return { two: r?.choice?.length === 2 && !r.find, one: !!r?.find && !r.choice, tier: a.ok ? a.value.receipt.tier : "", moved: before.live ? before.chest.moved : null, gone: after.live && !("moved" in after.chest), same: a.ok && again.ok && j(a.value.receipt) === j(again.value.receipt) && s.of("CHEST", `chest:${TODAY}`).length === 1 };
    };
    const both = await opened({ perk: true, moved: true });
    check("Warm-up on a day moved: an ordinary chest holds two, said beforehand, and opened twice it is one chest", both.two && both.tier !== "RARE" && both.moved === true && both.gone && both.same, j(both));
    const [still, without, first] = [await opened({ perk: true, moved: false }), await opened({ perk: false, moved: true }), await opened({ perk: true, moved: true, first: true })];
    check("…not moved yet, one, and the screen can say so; without the perk one, and nothing is said", still.one && still.moved === false && without.one && without.moved === undefined, j([still, without]));
    check("…and never the first chest, which is said to be set", first.one && first.moved === undefined, j(first));

    // Scout: the shelf of the next object.
    const s = new CollectFake();
    const d: CollectDeps = { now: NOW, store: s };
    openedBefore(s);
    s.done = noFacts({ tasks: [music({ n: 40, deeds: 40 }), music({ title: "Cook dinner", n: 1, deeds: 1, days: { [two]: 1 } })] });
    const refused = await setWishCore(USER, "cooking", d);
    perk(s, "P_SCOUT", yesterday);
    const nothing = [await setWishCore(USER, "film", d), await setWishCore(USER, "chess" as never, d)];
    check("the shelf can be picked only with Scout, and only one with something done", !refused.ok && nothing.every((r) => !r.ok) && s.of("COLLECT", "wish:").length === 0, j([refused, nothing]));
    const set = await setWishCore(USER, "music", d);
    const change = await setWishCore(USER, "cooking", d);
    const wrote = s.of("COLLECT", "wish:");
    check("until it is used the pick can change, in one row that pays nothing", set.ok && change.ok && change.value.name === "Cooking and food" && wrote.length === 1 && wrote[0].detail === "cooking" && wrote[0].xp === 0 && wrote[0].sink === "NONE", j(wrote));
    const page = await loadCollection(USER, NOW, d);
    check("the page says what was picked and that it counts from tomorrow", page.wish?.topic?.id === "cooking" && page.wish.tomorrow && page.wish.came === null && page.wish.topics.length === 2, j(page.wish));
    s.facts = (day) => allDone(day);
    const todays = await openChestCore(USER, depsOf(s));
    check("today's chest stays as it was", todays.ok && !!receiptOf(s.of("CHEST", `chest:${TODAY}`)[0])?.find && !j(receiptOf(s.of("CHEST", `chest:${TODAY}`)[0])).includes("cooking-"), j(todays));
    const next = addDays(TODAY, 1);
    const odds = await loadMomentum(USER, next, depsOf(s, { now: nowOn(next), collect: true }));
    check("tomorrow's odds say it before the chest is opened", odds.live && j(odds.collect?.odds.topics.map((t) => [t.id, t.p])) === j([["cooking", 100]]), odds.live ? j(odds.collect?.odds) : "");
    await openChestCore(USER, depsOf(s, { now: nowOn(next) }));
    const came = receiptOf(s.of("CHEST", `chest:${next}`)[0]);
    const spent = await setWishCore(USER, "music", { ...d, now: nowOn(next) });
    const after = await loadCollection(USER, nowOn(next), { ...d, now: nowOn(next) });
    check("the next object is of that shelf, and then the next pick is on Monday", came?.find?.k === "object" && came.find.id.startsWith("cooking-") && !spent.ok && /Monday/.test(spent.ok ? "" : spent.error) && after.wish?.came?.id === "cooking" && after.wish.topic === null, j([came, spent, after.wish]));
    const monday = addDays(weekStartKeyOf(TODAY), 7);
    const again = await setWishCore(USER, "music", { ...d, now: nowOn(monday) });
    check("a new week, a new pick", again.ok && s.of("COLLECT", "wish:").length === 2, j(again));
  }

  {
    const sql = collectFactsSql(USER, TODAY);
    const text = sql.sql;
    check("one statement: every part once, the user and the days only as values", (text.match(/json_build_object\(\s*'tasks'/g) ?? []).length === 1 && !text.includes(USER) && !text.includes(TODAY) && sql.values.filter((v) => v === USER).length === 11, j([text.length, sql.values]));
    check("its brackets close", (text.match(/\(/g) ?? []).length === (text.match(/\)/g) ?? []).length);
    check("it never selects a photo's bytes, a rating's or a check-up's words, or how a day felt", !/"(bytes|data|summary|note|address|lat|lng|valence|energy|stress|word|tags|trigger|life|text|author)"/.test(text) && !/SELECT \*/.test(text));
    const facts = collectFactsOf({ ...noFacts(), quotes: [{ key: "a", kept: true, hidden: false, seen: "2026-10-20T16:30:00+00:00" }, { key: "b", kept: false, hidden: true, seen: null }] } as CollectRaw);
    check("a quote seen at half past three at night was seen the day before", facts.quotes[0].seenDay === todayKey(new Date("2026-10-20T16:30:00Z")) && facts.quotes[0].seenDay === "2026-10-20" && facts.quotes[1].seenDay === null, j(facts.quotes));
  }
}

// ════ §22 the object of a paid step ════

async function steps(): Promise<void> {
  console.log("\n§22 the object of a paid step");
  gateOpen();
  const goals: CollectFacts["goals"] = [{ id: "g1", fieldId: null, goal: "Learn guitar", field: "Guitar", family: null, theme: null, own: null, main: true, marks: {} }];
  const cp = (key: string) => ({ itemLineageId: `goal.g1.${key}`, roadmapId: "g1", label: "Hold a chord", track: "CRAFT" as const, firstLogDay: TODAY, startedDay: TODAY });
  const made = (done: CollectFacts | null = noFacts({ goals })) => {
    const s = new CollectFake();
    s.done = done;
    return s;
  };
  const objects = (s: FakeStore) => s.of("COLLECT", "step:").map((r) => `${r.dedupeKey} ${r.detail} ${r.qty}`);

  {
    const s = made();
    const [a, b] = await Promise.all([commitGoalPay(USER, cp("0.0"), depsOf(s)), commitGoalPay(USER, cp("0.0"), depsOf(s))]);
    const first = [a, b].find((x) => x && !x.duplicate);
    check("a paid step gives one object of its goal's topic, in the same write; a second tab at once gives none", j(objects(s)) === j(["step:g1.0.0 music-tuning-fork 1"]) && first?.find?.title === "Tuning fork" && first.find.sub === "For your Music shelf, 1 of 8" && ![a, b].find((x) => x?.duplicate)?.find && s.commits === 1, j([a, b, objects(s)]));
    const row = s.of("COLLECT", "step:")[0];
    check("its row pays no XP and is no deed of the day", row.xp === 0 && row.sink === "NONE" && !row.countsForStreak && row.day === TODAY, j(row));
    await commitGoalPay(USER, cp("0.0"), depsOf(s));
    await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    check("passed again after an undo, and settled: still that one", objects(s).length === 1);
    const last = await commitGoalPay(USER, { lineageId: "goal.g1.0.1", roadmapId: "g1", title: "Play a song", track: "CRAFT", reachedDay: TODAY, startedDay: TODAY, held: false }, depsOf(s));
    check("the goal's last step gives the next one", last?.find?.id === "music-metronome" && objects(s).length === 2, j(last));
  }
  {
    const s = made();
    const both = await Promise.all([commitGoalPay(USER, cp("0.0"), depsOf(s)), commitGoalPay(USER, cp("0.1"), depsOf(s))]);
    await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    check("two steps at once: both are paid, and never with the same object", both.every((x) => x?.xp === 80) && objects(s).length === 2 && new Set(s.of("COLLECT", "step:").map((r) => r.detail)).size === 2, j([both, objects(s)]));
  }
  {
    const s = made(null);
    s.goalFacts = async () => {
      throw new Error("down");
    };
    const paid = await commitGoalPay(USER, cp("0.0"), depsOf(s));
    check("a goal that can't be read: the step is paid all the same, without its object", paid?.xp === 80 && !paid.find && objects(s).length === 0, j(paid));
    s.done = noFacts({ goals });
    const run = await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    const n = s.rows.length;
    await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    check("and the next settlement brings it, once", run.wrote && j(objects(s)) === j(["step:g1.0.0 music-tuning-fork 1"]) && s.rows.length === n, j(objects(s)));
  }
  {
    const s = made();
    const before = addDays(TODAY, -9);
    for (const [key, source] of [["cp:goal.g1.0.0", "CHECKPOINT"], ["cp:goal.g1.0.1", "CHECKPOINT"], ["cp:C1", "CHECKPOINT"], ["ms:goal.gone.0.0", "MILESTONE"]] as const)
      s.insert(USER, { source, sink: "TRACK", track: "CRAFT", day: before, occurredAt: nowOn(before, 9), xp: 40, countsForStreak: true, dedupeKey: key });
    await Promise.all([settleMomentum(USER, TODAY, depsOf(s, { collect: true })), settleMomentum(USER, TODAY, depsOf(s, { collect: true }))]);
    await settleMomentum(USER, TODAY, depsOf(s, { collect: true }));
    check("steps paid before steps gave an object get theirs once; a roadmap's checkpoint and a goal that is gone get none; no XP changes", j(objects(s)) === j(["step:g1.0.0 music-tuning-fork 1", "step:g1.0.1 music-metronome 1"]) && s.of("CHECKPOINT").every((r) => r.xp === 40), j(objects(s)));
  }
  {
    const s = made();
    putChest(s, addDays(TODAY, -1), { tier: "RARE", choice: [{ k: "object", id: "music-tuning-fork", n: 1 }, { k: "object", id: "home-tap", n: 1 }] });
    const paid = await commitGoalPay(USER, cp("0.0"), depsOf(s));
    check("an object that an open choice holds is left to the choice", paid?.find?.id === "music-metronome", j(paid));
  }
  {
    const s = new FakeStore();
    const paid = await commitGoalPay(USER, cp("0.0"), depsOf(s));
    check("a store that knows no goals pays as before", paid?.xp === 80 && !("find" in paid) && s.of("COLLECT").length === 0, j(paid));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
