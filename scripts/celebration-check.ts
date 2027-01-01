/**
 * L3-celebrate: the celebration rules, with no database.
 *
 *   npx tsx scripts/celebration-check.ts
 *
 * Covers (redesign.md › Acceptance 7 and 8):
 *   - every fixture diff produces exactly its expected moments, each at its
 *     ladder tier, and every Seal/Ascension is honest (an exact number plus
 *     What moved or a cause);
 *   - nothing fires without a diff: identical snapshots, empty or partial
 *     snapshots, and downward moves produce nothing; no page or layout ever
 *     calls the detector;
 *   - one moment per cause (level merges, the unlock absorbing its title/band);
 *   - determinism (same diff twice, no Math.random on the reward path);
 *   - persistence: idempotent inserts, claims as shown tombstones, a retry
 *     still gets its unseen Seal, re-running on unchanged snapshots writes 0
 *     rows, and a moment acknowledged in session A never replays in session B;
 *   - the client queue: highest tier first, seen-once, shownAt respected, T2s
 *     merge into an open run while T3s wait;
 *   - untrusted input: row ids and prefs patches are cleaned;
 *   - the review fixes (F3):
 *       no celebrate class name is also a Tailwind utility (`inline` was: the
 *       in-panel Seal collapsed into line boxes), checked against the real
 *       compiler and the project's globals.css;
 *       the host never calls a Server Action (prefs applied without echo,
 *       seeded and acked over /api/celebrations), and the POST body is cleaned;
 *       a failed ack is retried; the shell chunk never statically reaches the
 *       skill pool, the detector or Prisma;
 *       an emblem Ascension with nothing staged gets CeremonyArt and
 *       CeremonyBackdrop, the Cataclysm never on a replay, and the words sit
 *       above the Cataclysm's z-index;
 *       an in-panel Seal says itself once per id when asked (announce).
 *   - Duty (M2 F16, F11): a debt that lowers a Duty level plays nothing; a
 *     level re-reached after debt replays no Seal; a settle-cause pair with
 *     only DEBT rows stores nothing; the week Seal states the full days the
 *     judge paid ('+1.0 MP from 2 full days.'); a held week is never a moment;
 *     a split week (the DUTY gate) plays a second Seal 'week:<W>+DUTY' that states
 *     DUTY and its full days, once.
 *   - Momentum (momentum.md §G.1, lane D): every momentum kind (T1, T2, T3) has
 *     a detector and a fixture, at its tier, honest; the milestone ceremony's
 *     words and exact amounts (§A.8); the momentum-kept chime replaces day-kept;
 *     a WALK personal best's Seal (§E.4) and its reversal ignored; the week Seal
 *     states momentum's amounts once launched; the parts are in the tick and
 *     settle scopes and read nothing before MOMENTUM_LAUNCH_DAY.
 *   - The track curve (blueprint P3, D5): a diff whose two sides were read on
 *     different curves (TRACK_CURVE_LAUNCH_DAY between them) plays nothing the
 *     flip moved; once on POWER a real level-up still plays.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import {
  alignTrackCurve,
  cleanPrefsPatch,
  dataOf,
  diffProgress,
  diffSnapshots,
  draftToEvent,
  emptySnapshot,
  eventOfRow,
  partsOf,
  persistDrafts,
  rowIds,
  rowsFor,
  snapshotOf,
  SNAPSHOT_SCOPES,
  type CelebrationDraft,
  type CelebrationStore,
  type ChestRow,
  type GoalRow,
  type LedgerRow,
  type LevelsPart,
  type MilestoneRow,
  type MomentumPart,
  type MomentumRowsPart,
  type NewCelebrationRow,
  type ProgressData,
  type SnapshotPart,
  type StoredCelebration,
} from "../src/lib/celebration-detect";
import { MOMENTUM_LAUNCH_DAY, momentumLaunchDay, momentumLive, perkOf, type ChestReceipt } from "../src/lib/momentum";
import { keepsakeDraft } from "../src/lib/collection";
import { levelStart } from "../src/lib/level";
import { emptyLifeLedger, lifeTracksView, type LifeLedger } from "../src/lib/life-tracks";
import type { TrackCurve } from "../src/lib/life-economy";
import {
  DEFAULT_PREFS,
  DEVICE_PREFS_STORAGE_KEY,
  KIND_TIER,
  MOMENTUM_T1_KINDS,
  MOMENTUM_T2_KINDS,
  MOMENTUM_T3_KINDS,
  T2_KINDS,
  T3_KINDS,
  honestyProblem,
  makeEvent,
  readStoredPrefs,
  type CelebrationEvent,
} from "../src/lib/celebration-types";
import {
  HAPTICS,
  PLUCK_ATTACK,
  SOUND_GAIN,
  SOUND_GAIN_MAX,
  TICK_LADDER,
  TICK_RUN_MS,
  TONES,
  closeRun,
  enqueue,
  nextIndex,
  openRun,
  registerPresenter,
  tickStepOf,
  tonesOf,
} from "../src/lib/celebrate";
import { fixtures, fixtureMoments } from "../src/app/dev/style/celebrate/fixtures";
import { ACCOUNT_PREF_KEYS, accountPatch, planPrefsSync, readPostBody } from "../src/components/celebrate/protocol";
import { firstAnnouncement, sealSentence } from "../src/components/celebrate/SealCard";
import { ackShown, ceremonyEventFor, noteShowing, sendPrefs } from "../src/components/celebrate/stage";

const ROOT = join(__dirname, "..");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const keys = (ds: readonly CelebrationDraft[]) => ds.map((d) => d.dedupeKey);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/**
 * Runs `fn` with momentum's launch day overridden (XTNL_MOMENTUM_LAUNCH_DAY, read outside production),
 * then restores it. MOMENTUM_LAUNCH_DAY is 2026-10-12, so a fixture week on or after it reads the launched
 * model by default; a launch day still ahead pins today's (pre-launch) model, exactly as no launch day does.
 */
function withMomentumLaunch<T>(day: string, fn: () => T): T {
  const prev = process.env.XTNL_MOMENTUM_LAUNCH_DAY;
  process.env.XTNL_MOMENTUM_LAUNCH_DAY = day;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.XTNL_MOMENTUM_LAUNCH_DAY;
    else process.env.XTNL_MOMENTUM_LAUNCH_DAY = prev;
  }
}
/** A momentum launch day after every fixture week here: the pre-launch model throughout. */
const LAUNCH_AHEAD = "2099-12-28";
/** A blank override reads as unset: MOMENTUM_LAUNCH_DAY itself (2026-10-12), whatever the shell exports. */
const LAUNCH_CONSTANT = "";

// ── 1. Fixtures: the expected moments, at their tiers, honest ───────────────
for (const f of fixtures()) {
  const drafts = diffProgress(f.before, f.after);
  check(`fixture ${f.name}: produces ${f.expect.length ? f.expect.join(", ") : "nothing"}`, same(keys(drafts), f.expect), keys(drafts).join(", "));
  for (const d of drafts) {
    check(`fixture ${f.name}: ${d.kind} sits at its ladder tier (T${KIND_TIER[d.kind]})`, d.tier === KIND_TIER[d.kind]);
    if (d.tier >= 2) {
      const problem = honestyProblem(draftToEvent(d, "x"));
      check(`fixture ${f.name}: ${d.kind} is honest (number + why)`, problem === null, problem ?? "");
      check(`fixture ${f.name}: ${d.kind} never claims its own key`, !d.claims.includes(d.dedupeKey));
    }
  }
}
const moments = fixtureMoments();
// Momentum's fixtures (lane D) run through the same real detectors; their kinds join the coverage walk.
for (const f of momentumFixtures()) {
  const drafts = diffProgress(f.before, f.after);
  check(`momentum fixture ${f.name}: produces ${f.expect.length ? f.expect.join(", ") : "nothing"}`, same(keys(drafts), f.expect), keys(drafts).join(", "));
  for (const d of drafts) {
    check(`momentum fixture ${f.name}: ${d.kind} sits at its ladder tier (T${KIND_TIER[d.kind]})`, d.tier === KIND_TIER[d.kind]);
    if (d.tier >= 2) {
      const problem = honestyProblem(draftToEvent(d, "x"));
      check(`momentum fixture ${f.name}: ${d.kind} is honest (number + why)`, problem === null, problem ?? "");
      check(`momentum fixture ${f.name}: ${d.kind} never claims its own key`, !d.claims.includes(d.dedupeKey));
    }
  }
}
const momentumKinds = new Set(momentumFixtures().flatMap((f) => diffProgress(f.before, f.after).map((d) => d.kind)));
const kindsShown = new Set([...moments.flatMap((m) => m.events.map((e) => e.kind)), ...momentumKinds]);
// A keepsake is no difference between two snapshots: collection.ts makes it from what was just won (collection-check.ts §6).
const keepsake = keepsakeDraft([{ id: "music-violin", kind: "object", day: "2027-01-02", title: "Violin", qty: 10 }]);
if (keepsake) kindsShown.add(keepsake.kind);
for (const k of [...T2_KINDS, ...T3_KINDS, ...MOMENTUM_T2_KINDS, ...MOMENTUM_T3_KINDS]) {
  if (k === "pr" || k === "week-kept" || k === "track-level") {
    check(`coverage: ${k} has a detector and a fixture (data arrives in M4/M5)`, kindsShown.has(k));
  } else check(`coverage: ${k} has a detector and a fixture`, kindsShown.has(k));
}
for (const k of MOMENTUM_T1_KINDS) check(`coverage: momentum's T1 ${k} has a detector and a fixture`, momentumKinds.has(k));

// ── 2. Merges: one moment per cause ─────────────────────────────────────────
{
  const byName = new Map(moments.map((m) => [m.name, m]));
  const field = byName.get("field-level")!.drafts[0];
  check("merge: a field level folds its domain (claim + What-moved row)", field.claims.includes("domain:d-prob:7") && field.what[0]?.label === "Probability topic");
  const char = byName.get("character-level")!.drafts[0];
  check("merge: a fifth level folds field and domain", char.kind === "character-level" && char.tier === 2 && char.claims.includes("field:f-phil:5") && char.claims.includes("domain:d-eth:4"));
  check("level 5: its sky, its free emblem and the next title", char.facts.title === "Level 5" && (char.facts.lines ?? []).join(" ") === "New sky: Datastream. A gift to pick. Student at level 6: 1 level to go.", (char.facts.lines ?? []).join(" "));
  check("level 5: What moved has the level and its XP, and names no cause", char.what.some((w) => w.label === "Level" && w.value === "4 → 5") && char.what.some((w) => w.label === "XP" && w.value === "112 → 131") && !/lifted/.test(JSON.stringify(char)), JSON.stringify(char.what));
  const small = byName.get("level-up")!.drafts[0];
  check("level 4: a chime (T1), keyed level:4", small.kind === "level-up" && small.tier === 1 && small.dedupeKey === "level:4" && small.facts.title === "Level 4");
  const band = byName.get("band")!.drafts[0];
  check("merge: the 15 re-forge claims title:Practitioner and level:15", band.kind === "band" && band.claims.includes("title:Practitioner") && band.claims.includes("level:15"));
  check("band: kicker, crest art and bronze material", band.facts.kicker === "Level 15" && band.facts.art?.type === "crest" && band.facts.material === "bronze");
  check("band: the title-band line", band.facts.cost === "Title bands: Adept 10–14 → Practitioner 15–20", band.facts.cost ?? "");
  const title = byName.get("title")!.drafts[0];
  check("title: 9 → 10 is Adept, iron, claims level:10", title.kind === "title" && title.facts.title === "Adept" && title.facts.material === "iron" && title.claims.includes("level:10"));
  check("title: level 10 is also a fifth: the new sky and the free emblem are grants", (title.facts.grants ?? []).join(" | ") === "New sky: Orbital | A gift to pick | Next title: Practitioner, at level 15", (title.facts.grants ?? []).join(" | "));
  const ult = byName.get("first-ultimate")!.drafts;
  check("merge: the first Ultimate is ONE curtain", ult.length === 1 && ult[0].kind === "first-ultimate", keys(ult).join(", "));
  check(
    "merge: it absorbs the unlock, the astral band and the Transcendent title",
    ult[0].claims.some((c) => c.startsWith("unlock:")) && ult[0].claims.includes("band:astral") && ult[0].claims.includes("title:Ascendant"),
    ult[0].claims.join(", ")
  );
  const streak = byName.get("streak-milestone")!.drafts;
  check("streak: the first deed is a T1 (unpersisted), the 30 a T2", streak[0].tier === 1 && streak[1].tier === 2 && streak[1].facts.title === "30 days"); // no "in a row": a missed day has no word, and "Day 30" would name another number (the days done)
  check("streak: neither names the number of every day done (Now and You), which stands higher after any break", streak[0].facts.title === "Today is kept" && streak.every((d) => !/days done|^Day \d/i.test(`${d.facts.eyebrow}|${d.facts.title}`) && !/^Day \d/.test(d.facts.title)));
  check("streak: no word of it says streak", streak.every((d) => !/streak/i.test(`${d.facts.eyebrow} ${d.facts.title} ${d.what.map((w) => w.label).join(" ")}`)));
  check("streak: the fact line names the first day", (streak[1].facts.lines ?? [])[0] === "Every day since 2 September had at least one real deed.", (streak[1].facts.lines ?? [])[0] ?? "");
  const unlock = byName.get("emblem-unlock")!.drafts[0];
  check("unlock: states what it cost and what is left", /^Spent [\d,]+ MP · 146 left$/.test(unlock.facts.cost ?? ""), unlock.facts.cost ?? "");
  check("unlock: the MP spent is a true-minus amount", unlock.facts.amounts?.[0]?.kind === "mp" && (unlock.facts.amounts?.[0]?.value ?? 0) < 0);
  const boss = byName.get("boss-won")!.drafts[0];
  check("boss: pays the defeated tier's reward, names the defeated boss", boss.facts.amounts?.[0]?.value === 5 && boss.facts.title === "The Null Hypothesis defeated");
  const week = byName.get("week-kept")!.drafts;
  check("week: three kept tracks are one Seal claiming each track", week.length === 1 && week[0].claims.length === 3 && week[0].facts.title === "3 of 4 tracks kept");
}

// A jump across several bands (a stale before) is one moment that claims every title and band it passed.
{
  const lv = (level: number) => ({ parts: ["levels"], levels: { total: levelStart(level) + 1, fields: [], domains: [], ultimates: 0 } }) as ProgressData;
  const d = diffProgress(lv(13), lv(29));
  const c = d[0]?.claims ?? [];
  check(
    "jump: 13 → 29 is one silver re-forge claiming Practitioner, Scholar, Savant and bronze",
    d.length === 1 && d[0].dedupeKey === "band:silver" && ["title:Practitioner", "title:Scholar", "title:Savant", "band:bronze"].every((k) => c.includes(k)) && !c.includes("band:silver"),
    `${keys(d).join(",")} | ${c.join(",")}`
  );
  const past = diffProgress(lv(71), lv(75))[0];
  check("level 75: a fifth past the last sky still pays its emblem, and claims no new sky", past?.kind === "character-level" && (past.facts.lines ?? [])[0] === "A gift to pick.", JSON.stringify(past?.facts));
  const two = diffProgress(lv(6), lv(8));
  check("levels 6 → 8 in one go: one chime for 8, claiming 7", same(keys(two), ["level:8"]) && two[0].tier === 1 && two[0].claims.join() === "level:7", keys(two).join());
}

// An ordinary level swallows nothing: the Field's Seal of the same answer still plays.
{
  const f = fixtures().find((x) => x.name === "field-level")!;
  const at = (p: ProgressData, total: number): ProgressData => ({ ...p, levels: { ...p.levels!, total } });
  const d = diffProgress(at(f.before, 78), at(f.after, 84));
  check("level-up: beside a Field's Seal, both play", same(keys(d), ["level:4", "field:f-stats:7"]) && d[1].claims.includes("domain:d-prob:7"), keys(d).join());
}

// Streak crossings: several milestones at once play the highest, claiming the rest.
{
  const s = (current: number, todayActive = true) => ({ parts: ["streak"], streak: { today: "2026-10-01", current, todayActive, held: 0 } }) as ProgressData;
  const d = diffProgress(s(6, true), s(31, true));
  check("streak: 6 → 31 plays 30 and claims 7", same(keys(d), ["streak:30"]) && d[0].claims.includes("streak:7"), keys(d).join(","));
  check("streak: 30 → 31 (same day, already kept) is nothing", diffProgress(s(30), s(31)).length === 0);
  check("streak: a broken streak rising 0 → 5 is nothing", diffProgress(s(0), s(5)).length === 0);
}

// Mastered backlog: more than three at once is one Seal.
{
  const ideas = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`idea${String(i).padStart(8, "0")}`, 25]));
  const d = diffProgress({ parts: ["mastered"], mastered: { ideas: {} } }, { parts: ["mastered"], mastered: { ideas: ideas(5) } });
  check("mastered: a backlog of 5 is one Seal claiming the other 4", d.length === 1 && d[0].claims.length === 4 && d[0].facts.amounts?.[0]?.value === 125);
}

// Newly unlockable rides on the loudest moment of the same diff, never alone.
{
  const f = fixtures().find((x) => x.name === "field-level")!;
  const withReady = (p: ProgressData, codes: string[]): ProgressData => ({ ...p, parts: [...p.parts, "ready"], ready: { codes } });
  const d = diffProgress(withReady(f.before, []), withReady(f.after, ["X_STATISTIC"]), { nameOf: () => "Law of Large Numbers" });
  check("ready: a newly unlockable emblem is a What-moved row on the Seal", d.length === 1 && d[0].what.some((w) => w.label === "Ready to unlock" && w.value === "Law of Large Numbers"));
  const alone = diffProgress({ parts: ["ready"], ready: { codes: [] } }, { parts: ["ready"], ready: { codes: ["X_STATISTIC"] } });
  check("ready: alone it is not a moment (the orbit shows it)", alone.length === 0);
}

// ── 3. Nothing fires without a diff ─────────────────────────────────────────
{
  let quiet = true;
  for (const f of fixtures()) {
    for (const s of [f.before, f.after]) if (diffProgress(s, s).length) quiet = false;
  }
  check("no diff: every fixture snapshot against itself produces nothing", quiet);
  const empty = dataOf(emptySnapshot("u1", new Date(0)));
  let fromEmpty = 0;
  for (const f of fixtures()) fromEmpty += diffProgress(empty, f.after).length + diffProgress(f.before, empty).length;
  check("no diff: an empty snapshot on either side produces nothing", fromEmpty === 0);
  let partial = 0;
  for (const f of fixtures()) partial += diffProgress({ parts: [] }, f.after).length;
  check("no diff: a part read on one side only is skipped", partial === 0);
  const a = snapshotOf("u1", new Date(0), fixtures()[0].before);
  const b = snapshotOf("u2", new Date(1), fixtures()[0].after);
  check("no diff: snapshots of two users never diff", diffSnapshots(a, b).length === 0);
  check("no diff: a foreign or garbage snapshot reads as empty", dataOf({ version: 2 as 1, userId: "u", takenAt: "", data: { parts: ["levels"] } }).parts.length === 0);
  // No page or layout may run the detector: a render is not an action.
  const offenders: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/^(page|layout|loading|template|default)\.tsx?$/.test(f) && /detectCelebrations|captureSnapshot/.test(readFileSync(p, "utf8"))) offenders.push(relative(ROOT, p));
    }
  };
  walk(join(ROOT, "src/app"));
  check("no diff: no page or layout calls captureSnapshot/detectCelebrations", offenders.length === 0, offenders.join(", "));
  const host = readFileSync(join(ROOT, "src/components/celebrate/CelebrationHost.tsx"), "utf8");
  check("no diff: the host only reads what was already persisted", !/detectCelebrations|captureSnapshot/.test(host));
}

// ── 4. Determinism ──────────────────────────────────────────────────────────
{
  const all = (fn: () => unknown) => JSON.stringify(fn());
  check("determinism: the same fixtures give byte-identical drafts", all(() => fixtures().map((f) => diffProgress(f.before, f.after))) === all(() => fixtures().map((f) => diffProgress(f.before, f.after))));
  const files = [
    "src/lib/celebration-detect.ts",
    "src/lib/celebrations.ts",
    "src/components/celebrate/CelebrationHost.tsx",
    "src/components/celebrate/SealCard.tsx",
    "src/components/celebrate/AscensionCurtain.tsx",
    "src/components/celebrate/stage.ts",
  ];
  const random = files.filter((f) => /Math\.random/.test(readFileSync(join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
  check("determinism: no Math.random on the reward path", random.length === 0, random.join(", "));
  const scopes = Object.keys(SNAPSHOT_SCOPES) as (keyof typeof SNAPSHOT_SCOPES)[];
  check("scopes: every preset names known parts, and `ready` is opt-in only", scopes.every((s) => partsOf(s).length > 0 && !partsOf(s).includes("ready")));
}

// ── 5. Persistence: idempotent, claims as tombstones, one play ─────────────
class MemoryStore implements CelebrationStore {
  rows: (StoredCelebration & { userId: string })[] = [];
  private seq = 0;
  async insertNew(userId: string, rows: NewCelebrationRow[]) {
    const out: StoredCelebration[] = [];
    for (const r of rows) {
      if (this.rows.some((x) => x.userId === userId && x.dedupeKey === r.dedupeKey)) continue;
      const row = { ...r, userId, id: `row${String(++this.seq).padStart(6, "0")}`, createdAt: new Date(1_000 + this.seq) };
      this.rows.push(row);
      out.push(row);
    }
    return out;
  }
  async findByKeys(userId: string, keys: string[]) {
    return this.rows.filter((x) => x.userId === userId && keys.includes(x.dedupeKey));
  }
  pending(userId: string) {
    return this.rows.filter((x) => x.userId === userId && x.shownAt == null && x.mergedInto == null && x.tier >= 2).map(eventOfRow).filter(Boolean) as CelebrationEvent[];
  }
  moments(userId: string) {
    return this.rows.filter((x) => x.userId === userId && x.mergedInto == null && x.tier >= 2).map(eventOfRow).filter(Boolean) as CelebrationEvent[];
  }
  ack(userId: string, ids: string[]) {
    let n = 0;
    for (const r of this.rows) {
      if (r.userId !== userId || !ids.includes(r.id) || r.shownAt != null) continue;
      r.shownAt = new Date(9_000);
      n++;
    }
    return n;
  }
}

async function persistence() {
  const store = new MemoryStore();
  const band = fixtures().find((f) => f.name === "band")!;
  const drafts = diffProgress(band.before, band.after);
  const first = await persistDrafts(store, "u1", drafts, new Date(5_000));
  check("persist: the re-forge is returned once, with its row id", first.length === 1 && first[0].id.startsWith("row") && first[0].dedupeKey === "band:bronze");
  const tombstones = store.rows.filter((r) => r.mergedInto === "band:bronze");
  check("persist: claimed keys are shown tombstones", tombstones.length >= 2 && tombstones.every((t) => t.shownAt != null) && tombstones.some((t) => t.dedupeKey === "title:Practitioner"));
  check("persist: tombstones are never pending and never a Moment", store.pending("u1").length === 1 && store.moments("u1").every((m) => m.dedupeKey === "band:bronze"));
  const rowsAfterFirst = store.rows.length;
  const retry = await persistDrafts(store, "u1", drafts, new Date(6_000));
  check("persist: a retried action gets its unseen Seal back and writes no row", retry.length === 1 && retry[0].id === first[0].id && store.rows.length === rowsAfterFirst);
  // Session A shows it; session B opens afterwards.
  const sessionA = store.pending("u1");
  store.ack("u1", sessionA.map((e) => e.id));
  const sessionB = store.pending("u1");
  check("one play: acknowledged in session A, nothing pending in session B", sessionA.length === 1 && sessionB.length === 0);
  const again = await persistDrafts(store, "u1", drafts, new Date(7_000));
  check("one play: a moment already shown is never returned again", again.length === 0 && store.rows.length === rowsAfterFirst);
  // A later level drop and re-rise to 15 is the same moment: nothing new.
  const title = await persistDrafts(store, "u1", [{ ...drafts[0], kind: "title", dedupeKey: "title:Practitioner", claims: [] }], new Date(8_000));
  check("one play: a claimed key (title:Practitioner) can never play on its own", title.length === 0);
  const unchanged = await persistDrafts(store, "u1", diffProgress(band.after, band.after), new Date(9_000));
  check("idempotent: re-running on unchanged snapshots returns [] and writes 0 rows", unchanged.length === 0 && store.rows.length === rowsAfterFirst);
  const other = await persistDrafts(store, "u2", drafts, new Date(9_500));
  check("persist: keys are per user", other.length === 1 && other[0].id !== first[0].id);
  const morning: ProgressData = { parts: ["streak"], streak: { today: "2026-10-01", current: 3, todayActive: false, held: 0 } };
  const firstDeed: ProgressData = { parts: ["streak"], streak: { today: "2026-10-01", current: 4, todayActive: true, held: 0 } };
  const t1Only = await persistDrafts(store, "u1", diffProgress(morning, firstDeed));
  check("persist: a T1 is returned with a client id and never stored", t1Only.length === 1 && t1Only[0].id === "t1:day:2026-10-01" && store.rows.every((r) => !r.dedupeKey.startsWith("day:")));
  // An ordinary level is a T1 whose key is kept: undo and redo play it once, and it never waits or lists.
  const xpAt = (total: number): ProgressData => ({ parts: ["levels"], levels: { total, fields: [], domains: [], ultimates: 0 } });
  const up = await persistDrafts(store, "u3", diffProgress(xpAt(71), xpAt(89)), new Date(1_000));
  check("level-up: played the first time, with a client id", up.length === 1 && up[0].id === "t1:level:4" && up[0].tier === 1);
  {
    const none = { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [] };
    const receipt = { v: "chest-1" as const, u1: 0.95, u2: 0.1, tier: "RARE" as const, item: "FREEZE" as const, xp: 0, mp: 8, freeze: false, cosmetic: null, pity: true, sinceRare: 9 };
    const chestOf = (auto: boolean) => diffProgress({ parts: ["momentumRows"], momentumRows: none }, { parts: ["momentumRows"], momentumRows: { ...none, chests: [{ key: "chest:2026-10-19", day: "2026-10-19", track: "DUTY", receipt: { ...receipt, auto } }] } });
    const at = new MemoryStore();
    const own = await persistDrafts(at, "u-auto", chestOf(true), new Date(1_000));
    const tapped = await persistDrafts(at, "u-tap", chestOf(false), new Date(1_000));
    check("a rare chest opened for you plays no seal before you open it, and is kept in Moments; one you open plays", own.length === 0 && at.pending("u-auto").length === 0 && at.moments("u-auto").length === 1 && tapped.length === 1 && at.pending("u-tap").length === 1);
  }
  check("level-up: its row is shown at once, so it is never pending and never a Moment", store.rows.some((r) => r.userId === "u3" && r.dedupeKey === "level:4" && r.shownAt != null) && store.pending("u3").length === 0 && store.moments("u3").length === 0);
  check("level-up: undone (nothing) and done again (nothing)", diffProgress(xpAt(89), xpAt(71)).length === 0 && (await persistDrafts(store, "u3", diffProgress(xpAt(71), xpAt(89)), new Date(2_000))).length === 0);
  const jumped = await persistDrafts(store, "u4", diffProgress(xpAt(levelStart(6)), xpAt(levelStart(8))), new Date(3_000));
  const later = await persistDrafts(store, "u4", diffProgress(xpAt(levelStart(6)), xpAt(levelStart(7))), new Date(4_000));
  check("level-up: a level jumped over never plays on its own later", jumped.length === 1 && later.length === 0);
  check("rows: a draft set writes each key once", (() => {
    const rows = rowsFor(drafts, new Date(0));
    return new Set(rows.map((r) => r.dedupeKey)).size === rows.length;
  })());
  check("eventOfRow: an unknown kind or a T1 kind is not an event", eventOfRow({ ...store.rows[0], kind: "day-kept" }) === null && eventOfRow({ ...store.rows[0], kind: "nope" }) === null);
}

// ── 6. The client queue (L0's celebrate.ts, as the host drives it) ──────────
function queue() {
  const seal = (id: string, tier: 2 | 3 = 2): CelebrationEvent => ({ ...makeEvent(tier === 2 ? "domain-level" : "band", id, { eyebrow: "E", title: id, numeral: { from: 1, to: 2 } }, [{ label: "L", value: "1 → 2" }]), dedupeKey: `k:${id}` });
  check("queue: highest tier first, FIFO within a tier", nextIndex([{ tier: 2 }, { tier: 3 }, { tier: 3 }], false) === 1);
  check("queue: a T3 waits while a run is open", nextIndex([{ tier: 3 }, { tier: 2 }], true) === 1);
  const played: string[] = [];
  let finish: (() => void) | null = null;
  const off = registerPresenter((ev, done) => {
    played.push(ev.id);
    finish = done;
  });
  enqueue(seal("q-a"));
  enqueue(seal("q-a"));
  check("queue: the same moment enqueued twice plays once", played.join() === "q-a");
  enqueue({ ...seal("q-seen"), shownAt: "2026-10-01T00:00:00.000Z" });
  enqueue(seal("q-b", 2));
  enqueue(seal("q-c", 3));
  (finish as (() => void) | null)?.();
  check("queue: a shown moment never plays; the T3 jumps the waiting T2", played.join() === "q-a,q-c", played.join());
  (finish as (() => void) | null)?.();
  (finish as (() => void) | null)?.();
  check("queue: then the T2", played.join() === "q-a,q-c,q-b", played.join());
  openRun("run-1");
  enqueue(seal("q-run-2"));
  enqueue(seal("q-run-3", 3));
  check("queue: during a run a T2 merges and a T3 waits", played.length === 3);
  const merged = closeRun();
  check("queue: closing the run hands back the merged Seal and plays the held T3", merged.map((e) => e.id).join() === "q-run-2" && played[3] === "q-run-3", played.join());
  (finish as (() => void) | null)?.();
  off();
}

// ── 7. Untrusted input ──────────────────────────────────────────────────────
function input() {
  const ids = rowIds(["clx1abcd0000efgh", "t1:day:2026-10-01", "draft:band:bronze", "fixture:band:0", 42, null, "clx1abcd0000efgh", "x".repeat(80)]);
  check("input: only row ids reach the database, deduplicated", ids.length === 1 && ids[0] === "clx1abcd0000efgh", ids.join(","));
  check("input: at most 50 ids per ack", rowIds(Array.from({ length: 80 }, (_, i) => `cid${String(i).padStart(8, "0")}`)).length === 50);
  const p = cleanPrefsPatch({ motion: "still", theme: "neon", autoAdvance: "wait", sound: "loud", extra: 1 });
  check("input: a prefs patch keeps only valid values of known keys", JSON.stringify(p) === JSON.stringify({ motion: "still", autoAdvance: "wait" }), JSON.stringify(p));
  check("input: garbage is an empty patch", Object.keys(cleanPrefsPatch("x")).length === 0 && Object.keys(cleanPrefsPatch(null)).length === 0);
}

// ── 8. Class names: never a Tailwind utility (the utilities layer wins) ─────
const CELEBRATE_DIR = join(ROOT, "src/components/celebrate");
const read = (p: string) => readFileSync(p, "utf8");
const lanePath = (f: string) => join(CELEBRATE_DIR, f);

/** The class names a TSX file applies: className="…", className={…} string parts, classList.add/remove/toggle. */
function appliedClasses(src: string): string[] {
  const out: string[] = [];
  const words = (s: string) => out.push(...s.split(/\s+/).filter((w) => /^[A-Za-z_][\w-]*$/.test(w)));
  const strings = (expr: string) => {
    for (const m of expr.matchAll(/"([^"\\]*)"|'([^'\\]*)'/g)) words(m[1] ?? m[2] ?? "");
    for (const m of expr.matchAll(/`([^`]*)`/g)) words(m[1].replace(/\$\{[^}]*\}/g, " "));
  };
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{)/g)) {
    if (m[1] !== undefined) {
      words(m[1]);
      continue;
    }
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < src.length && depth > 0) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      i++;
    }
    strings(src.slice(start, i - 1));
  }
  for (const m of src.matchAll(/classList\.(?:add|remove|toggle)\(([^)]*)\)/g)) strings(m[1]);
  return out;
}

/** The class names a stylesheet's selectors name. */
function selectorClasses(css: string): string[] {
  const out: string[] = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/([^{};]+)\{/g)) {
    const sel = m[1].trim();
    if (sel.startsWith("@")) continue;
    for (const c of sel.matchAll(/\.([A-Za-z_][\w-]*)/g)) out.push(c[1]);
  }
  return out;
}

/** Bare-word Tailwind utilities, for when the compiler itself cannot be loaded (a hoisting change). */
const KNOWN_UTILITIES = new Set(
  "block inline inline-block flex inline-flex grid inline-grid contents hidden table flow-root list-item static fixed absolute relative sticky visible invisible collapse isolate ring border shadow rounded outline grow shrink truncate italic underline overline uppercase lowercase capitalize antialiased ordinal transform filter blur invert grayscale sepia transition container resize sr-only".split(" ")
);

/** The candidates the real Tailwind compiler (with the project's globals.css) emits as utilities. */
async function tailwindUtilities(candidates: string[]): Promise<{ hits: Set<string>; source: string }> {
  let compile: typeof import("@tailwindcss/node").compile;
  try {
    ({ compile } = await import("@tailwindcss/node"));
  } catch {
    return { hits: new Set(candidates.filter((c) => KNOWN_UTILITIES.has(c))), source: "the known-utility list" };
  }
  const base = join(ROOT, "src/app");
  let source = "src/app/globals.css";
  let compiler;
  try {
    compiler = await compile(read(join(base, "globals.css")), { base, onDependency: () => {} });
  } catch {
    source = '@import "tailwindcss"';
    compiler = await compile(`@import "tailwindcss";`, { base, onDependency: () => {} });
  }
  const css = compiler.build(candidates);
  const hits = new Set<string>();
  for (const m of css.matchAll(/@layer utilities\s*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    for (const s of css.slice(start, i - 1).matchAll(/(?:^|[\s,}])\.((?:\\.|[\w-])+)/g)) hits.add(s[1].replace(/\\/g, ""));
  }
  return { hits: new Set(candidates.filter((c) => hits.has(c))), source };
}

async function classNames() {
  const files = readdirSync(CELEBRATE_DIR).filter((f) => /\.(tsx?|css)$/.test(f));
  const used = new Map<string, Set<string>>();
  for (const f of files) {
    const src = read(lanePath(f));
    for (const c of f.endsWith(".css") ? selectorClasses(src) : appliedClasses(src)) {
      if (!used.has(c)) used.set(c, new Set());
      used.get(c)!.add(f);
    }
  }
  check("classes: the scan finds the lane's classes (seal-card, seal-inline, curtain, cur-backdrop)", ["seal-card", "seal-inline", "curtain", "cur-backdrop", "seal-dock"].every((c) => used.has(c)), [...used.keys()].join(" "));
  const { hits, source } = await tailwindUtilities([...used.keys(), "inline", "block", "ring", "hidden"]);
  check(`classes: the guard is live (${source} emits inline, block, ring and hidden as utilities)`, ["inline", "block", "ring", "hidden"].every((c) => hits.has(c)));
  const clashes = [...used.keys()].filter((c) => hits.has(c)).map((c) => `${c} (${[...used.get(c)!].join(", ")})`);
  check("classes: no celebrate class name is also a Tailwind utility", clashes.length === 0, clashes.join("; "));
  const seal = read(lanePath("SealCard.tsx"));
  check("seal: the in-panel modifier is seal-inline, never the bare `inline` utility", /inline && "seal-inline"/.test(seal) && !/&& "inline"/.test(seal));
  const css = read(lanePath("celebrate.css"));
  const rule = /\.seal-card\.seal-inline\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  check("seal: .seal-card.seal-inline carries the settled, flat state on its own", /transform:\s*none/.test(rule) && /opacity:\s*1/.test(rule) && /box-shadow:\s*none/.test(rule), rule);
}

// ── 9. The host's channel: no Server Action, cleaned bodies, retried acks ──
interface Posted {
  url: string;
  body: { ack?: string[]; prefs?: Record<string, string> };
}

async function channel() {
  const host = read(lanePath("CelebrationHost.tsx")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const actionImports = readdirSync(CELEBRATE_DIR)
    .filter((f) => /\.tsx?$/.test(f) && /from\s+["']@\/app\/actions\//.test(read(lanePath(f))));
  check("host: no celebrate module imports a Server Action (they queue ahead of ticks and answers)", actionImports.length === 0, actionImports.join(", "));
  check("host: account prefs are applied without setPref's save echo, seeded over the route", /new StorageEvent\("storage"/.test(host) && /sendPrefs\(plan\.seed\)/.test(host) && !/savePrefs/.test(host));

  // Prefs: per key, the account's choice wins; an unchosen key is seeded once from this device.
  const local = { ...DEFAULT_PREFS, theme: "vellum" as const, motion: "still" as const, sound: "soft" as const };
  const plan = planPrefsSync(local, { motion: "calm" });
  check("prefs: the account's motion wins and applies here; its unchosen theme is seeded from this device", JSON.stringify(plan) === JSON.stringify({ apply: { motion: "calm" }, seed: { theme: "vellum" } }), JSON.stringify(plan));
  const same = planPrefsSync(local, { theme: "vellum", motion: "still", autoAdvance: "next" });
  check("prefs: nothing to apply or seed when the account already matches", Object.keys(same.apply).length === 0 && Object.keys(same.seed).length === 0, JSON.stringify(same));
  const junk = planPrefsSync({ ...DEFAULT_PREFS }, { theme: "neon", motion: 3, sound: "soft", autoAdvance: "wait" });
  check("prefs: invalid account values and per-device keys are ignored", JSON.stringify(junk) === JSON.stringify({ apply: { autoAdvance: "wait" }, seed: {} }), JSON.stringify(junk));
  check("prefs: a default device with an empty account seeds nothing", Object.keys(planPrefsSync({ ...DEFAULT_PREFS }, null).seed).length === 0);
  check("prefs: only theme, motion and autoAdvance follow the account", ACCOUNT_PREF_KEYS.join() === "theme,motion,autoAdvance" && Object.keys(accountPatch({ sound: "soft", haptics: "on", theme: "night" })).join() === "theme");
  const body = readPostBody({ ack: ["clx1abcd0000efgh", 7], prefs: { motion: "still", sound: "soft", theme: "x" }, extra: true });
  check("route: a POST body keeps the ack list and only valid account prefs", body.ack.length === 2 && JSON.stringify(body.prefs) === JSON.stringify({ motion: "still" }));
  check("route: garbage is an empty body", (() => {
    const g = [readPostBody(null), readPostBody("x"), readPostBody([1]), readPostBody({ ack: "id", prefs: [] })];
    return g.every((b) => b.ack.length === 0 && Object.keys(b.prefs).length === 0);
  })());
  const route = read(join(ROOT, "src/app/api/celebrations/route.ts"));
  check("route: POST saves prefs, refuses cross-site, and fails with 500 (so the client retries)", /savePrefsFor\(/.test(route) && /sec-fetch-site/.test(route) && /status:\s*500/.test(route));

  // The background POSTs, against a stubbed fetch.
  const posted: Posted[] = [];
  let answer = { ok: false };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    posted.push({ url: String(url), body: JSON.parse(init?.body ?? "{}") });
    return answer as Response;
  }) as typeof fetch;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    await sendPrefs({ motion: "still", sound: "soft" });
    check("send: a prefs seed posts only the account keys to /api/celebrations", posted.length === 1 && posted[0].url === "/api/celebrations" && JSON.stringify(posted[0].body) === JSON.stringify({ prefs: { motion: "still" } }));
    await sendPrefs({ sound: "soft" });
    check("send: a patch with no account key posts nothing", posted.length === 1);
    posted.length = 0;
    const row = (id: string) => ({ id, tier: 2 as const, dedupeKey: `k:${id}` });
    ackShown([row("ackretry0001"), { id: "t1:day:2026-10-01", tier: 1 as const, dedupeKey: "day:x" }, { id: "draft:band:bronze", tier: 2 as const, dedupeKey: "band:bronze" }]);
    await wait(120);
    check("ack: one batched POST carries only server row ids", posted.length === 1 && JSON.stringify(posted[0].body) === JSON.stringify({ ack: ["ackretry0001"] }), JSON.stringify(posted));
    ackShown([row("ackretry0001")]);
    await wait(120);
    check("ack: a refused ack (500) is forgotten, so the next sight sends it again", posted.length === 2 && JSON.stringify(posted[1].body) === JSON.stringify({ ack: ["ackretry0001"] }), JSON.stringify(posted));
    answer = { ok: true };
    ackShown([row("ackretry0001")]);
    await wait(120);
    ackShown([row("ackretry0001")]);
    await wait(120);
    check("ack: once accepted, an id is never sent again from this tab", posted.length === 3, JSON.stringify(posted));
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ── 10. The shell chunk stays light: no static path to the pool, the detector or Prisma ──
function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(ROOT, "src", spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const p = base + ext;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

function staticGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f) || !/\.tsx?$/.test(f)) continue;
    const src = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    // A "use server" module reaches the client bundle as an action reference only: its imports never ship.
    if (/^\s*["']use server["']/.test(src)) continue;
    seen.add(f);
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?["']([^"']+)["']/gm)) {
      const p = resolveImport(f, m[1]);
      if (p) stack.push(p);
    }
  }
  return seen;
}

function shellChunk() {
  const graph = staticGraph(lanePath("CelebrationHost.tsx"));
  const rel = [...graph].map((p) => relative(ROOT, p).replace(/\\/g, "/"));
  const heavy = rel.filter((p) => /src\/lib\/(skill-pool|celebration-detect|prisma|celebrations|snapshot)\.ts$|src\/components\/skills\/ceremony-art\.tsx$/.test(p));
  check(`chunk: the host's static graph (${rel.length} modules) never reaches the skill pool, the detector, ceremony-art or Prisma`, heavy.length === 0 && rel.some((p) => p.endsWith("AscensionCurtain.tsx")), heavy.join(", "));
  const curtain = read(lanePath("AscensionCurtain.tsx"));
  check("curtain: CeremonyArt and CeremonyBackdrop load lazily", /dynamic\(\(\) => import\("@\/components\/skills\/ceremony-art"\)\.then\(\(m\) => m\.CeremonyArt\)/.test(curtain) && /m\.CeremonyBackdrop/.test(curtain));
}

// ── 11. The Ascension's default staging; the in-panel Seal's own voice ──────
function staging() {
  const curtain = read(lanePath("AscensionCurtain.tsx"));
  check("curtain: an emblem with no staged art is drawn by CeremonyArt (one emblem drawing)", /art\?\.type === "emblem"\) return <CeremonyArt art=\{art\}/.test(curtain));
  check("curtain: a backdrop (staged or default) replaces the generic sky band", /\{\(!backdropNode \|\| sky\) && <div className="skyband"/.test(curtain) && /const backdropNode = backdrop \?\?/.test(curtain));
  const emblem = fixtureMoments().flatMap((m) => m.events).find((e) => e.facts.art?.type === "emblem");
  const crest = fixtureMoments().flatMap((m) => m.events).find((e) => e.facts.art?.type === "crest");
  check("curtain: the fixtures include an emblem and a crest Ascension", !!emblem && !!crest);
  if (emblem && crest) {
    check("backdrop: an emblem's first showing keeps its id (a flagged first-of-depth unlock plays the Cataclysm)", ceremonyEventFor(emblem, false)?.id === emblem.id);
    check("backdrop: a replay never matches the Cataclysm flag", (ceremonyEventFor(emblem, true)?.id ?? emblem.id) !== emblem.id);
    check("backdrop: a crest or medallion keeps the generic sky band (no ceremony backdrop)", ceremonyEventFor(crest, false) === null);
  }
  check("replay: the first showing of an id in a tab is not a replay; the second is", noteShowing("fx:unlock:1") === false && noteShowing("fx:unlock:1") === true && noteShowing("fx:unlock:2") === false);
  const host = read(lanePath("CelebrationHost.tsx"));
  check("replay: the host passes the replay flag to the curtain", /replay: noteShowing\(ev\.id\)/.test(host) && /replay=\{replay\}/.test(host));

  // z-order: the Cataclysm (L4, fixed) under the rays/flash/wave, the words and Skip.
  const css = read(lanePath("celebrate.css"));
  const z = (sel: RegExp) => Number(sel.exec(css)?.[1] ?? NaN);
  const cataPath = join(ROOT, "src/app/cataclysm.css");
  const cata = existsSync(cataPath) ? Math.max(...[...read(cataPath).matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1]))) : 16;
  const fx = z(/\.curtain :is\(\.rays, \.flash, \.wave\)\s*\{\s*z-index:\s*(\d+)/);
  const words = z(/\.curtain \.cur-in\s*\{\s*z-index:\s*(\d+)/);
  const skip = z(/\.curtain \.cur-skip\s*\{\s*z-index:\s*(\d+)/);
  check(`z-order: Cataclysm ${cata} < rays/flash/wave ${fx} < words ${words} < Skip ${skip}`, cata < fx && fx < words && words < skip);

  // The in-panel Seal's voice (a review run's merged T2 skips the queue, which would announce it).
  const ev = makeEvent("domain-level", "say-1", { eyebrow: "Domain level", title: "Probability · level 7", lines: ["6 → 7"], amounts: [{ kind: "pts", value: 4.2 }], numeral: { from: 6, to: 7 } }, [{ label: "L", value: "6 → 7" }]);
  check("voice: the sentence keeps the payout (a level-up never hides it)", sealSentence(ev) === "Domain level. Probability · level 7. 6 → 7. +4.2 review pts", sealSentence(ev));
  check("voice: facts.say wins when given", sealSentence({ facts: { ...ev.facts, say: "Said." } }) === "Said.");
  check("voice: an in-panel Seal says itself once per id per tab", firstAnnouncement("say-1") && !firstAnnouncement("say-1") && firstAnnouncement("say-2"));
  const seal = read(lanePath("SealCard.tsx"));
  check("voice: only an inline, animated Seal that asks (announce) speaks; the recap list (animate={false}) stays silent", /inline && announce && animate && firstAnnouncement\(ev\.id\)/.test(seal));
  // The card focuses its own Done button on arrival; counted as the user's focus, it held the Seal (and the next moment) for good.
  check(
    "hold: a docked Seal leaves by itself after 9 s: the focus it gives its own button never pauses it, the user's does",
    /const SEAL_HOLD_MS = 9000;/.test(seal) && /given\.current = done;\s*done\?\.focus\(/.test(seal) && /onFocus=\{\(e\) => \{\s*if \(e\.target !== given\.current\) pause\(\);/.test(seal) && /if \(document\.hasFocus\(\)\) given\.current = null;/.test(seal) && !/onFocus=\{pause\}/.test(seal)
  );
}

// ── 12. Life (M5 refit F9): weeks, tracks, the character, goals ─────────────
function life() {
  const all: CelebrationDraft[] = [];
  const run = (b: ProgressData, a: ProgressData) => {
    const d = diffProgress(b, a);
    all.push(...d);
    return d;
  };
  const W = "2026-W40";
  const SUNDAY = "2026-10-04";
  const week = (track: string | null, extra: Partial<LedgerRow> = {}): LedgerRow => ({
    key: `week:${track ?? "BODY"}:${W}`,
    week: W,
    track,
    day: SUNDAY,
    xp: 0,
    qty: 1,
    detail: "Kept · 4 days · 52.0 raw XP",
    ...extra,
  });
  const ledger = (weeks: LedgerRow[]): ProgressData => ({ parts: ["ledger"], ledger: { weeks, prs: [] } });
  const empty = ledger([]);

  // Weeks: the track comes from the row (activity.ts now keeps it on WEEK rows).
  const kept = run(empty, ledger([week("BODY", { mp: 1.5 }), week("DUTY", { mp: 1.5, key: `week:DUTY:${W}` }), week("CARE", { mp: 1.5, key: `week:CARE:${W}` })]));
  check(
    "week: each row's own track names it (Body, Duty, Care) and is claimed",
    kept.length === 1 && kept[0].what.map((w) => w.label).join() === "Body track,Duty track,Care track" && ["week:BODY:2026-W40", "week:DUTY:2026-W40", "week:CARE:2026-W40"].every((k) => kept[0].claims.includes(k)),
    `${kept[0]?.what.map((w) => w.label).join()} | ${kept[0]?.claims.join()}`
  );
  check("week: Σ mp 4.5 states amounts 4.5 and '+1.5 MP for each kept track.'", kept[0]?.facts.amounts?.[0]?.kind === "mp" && kept[0].facts.amounts[0].value === 4.5 && (kept[0].facts.lines ?? []).includes("+1.5 MP for each kept track."), JSON.stringify(kept[0]?.facts));
  const legacy = run(empty, ledger([week(null, { key: `week:CRAFT:${W}` })]));
  check("week: a row stored with no track reads it from its dedupe key (never 'Life')", legacy.length === 1 && legacy[0].what[0]?.label === "Craft track" && legacy[0].claims.includes("week:CRAFT:2026-W40"), JSON.stringify(legacy[0]?.what));
  const trimmed = run(empty, ledger([week("BODY", { mp: 1.5 }), week("DUTY", { mp: 1.5, key: `week:DUTY:${W}` }), week("CRAFT", { mp: 1, key: `week:CRAFT:${W}` }), week("CARE", { key: `week:CARE:${W}` })]));
  check("week: a capped week states what was paid and why ('+4 MP, trimmed by the life week's cap of 8.')", trimmed[0]?.facts.amounts?.[0]?.value === 4 && (trimmed[0]?.facts.lines ?? []).includes("+4 MP, trimmed by the life week's cap of 8."), JSON.stringify(trimmed[0]?.facts.lines));
  const noMp = run(empty, ledger([week("BODY")]));
  check("week: no mint read, no MP stated (the count is the number)", noMp.length === 1 && noMp[0].facts.amounts == null && noMp[0].facts.numeral?.to === 1 && (noMp[0].facts.lines ?? []).length === 1);
  check("week: a backfill week fires nothing", run(empty, ledger([week("BODY", { detail: "backfill · Kept · 4 days · 52.0 raw XP" })])).length === 0);
  check("week: a not-kept week (qty 0) fires nothing", run(empty, ledger([week("BODY", { qty: 0, detail: "Not kept · 2 of 3 days" })])).length === 0);

  // Tracks and your level (all XP: level.ts).
  const levels = (fieldLevels: number[], tracks?: Record<string, number>, total?: number): LevelsPart => ({
    ...(total != null ? { total } : {}),
    fields: fieldLevels.map((level, i) => ({ id: `f${i}`, name: `F${i}`, level })),
    domains: [],
    ultimates: 0,
    ...(tracks ? { tracks } : {}),
  });
  const T = (body: number, duty = 5, craft = 0, care = 0) => ({ BODY: body, DUTY: duty, CRAFT: craft, CARE: care });
  const settle = (fields: number[], tracks: Record<string, number>, weeks: LedgerRow[], total = 0): ProgressData => ({
    parts: ["ledger", "tracks", "levels"],
    ledger: { weeks, prs: [] },
    tracks: { levels: tracks },
    levels: levels(fields, tracks, total),
  });
  const keptWeek = [week("BODY", { mp: 1.5 }), week("DUTY", { mp: 1.5, key: `week:DUTY:${W}` })];
  const folded = run(settle([2], T(3), []), settle([2], T(4), keptWeek));
  check(
    "settle: a track level-up in the same diff as a kept week folds into the week Seal (claims track:BODY:4, its row leads)",
    folded.length === 1 && folded[0].dedupeKey === "week:2026-W40" && folded[0].claims.includes("track:BODY:4") && folded[0].what[0]?.label === "Body track" && folded[0].what[0]?.value === "L3 → L4",
    `${keys(folded).join()} | ${folded[0]?.claims.join()} | ${JSON.stringify(folded[0]?.what)}`
  );
  const lifted = run(settle([2], T(4), [], 120), settle([2], T(5), keptWeek, 160));
  check("settle: a track level-up beside level 5 folds into the level's Seal; the week Seal stays separate (2 moments)", same(keys(lifted), ["level:5", "week:2026-W40"]) && lifted[0].claims.includes("track:BODY:5") && !lifted[1].claims.includes("track:BODY:5"), `${keys(lifted).join()} | ${lifted[0]?.claims.join()}`);
  check("settle: a track never lifts your level: no cause names one", !/lifted your/.test(JSON.stringify(lifted)));
  check("settle: one kept week is at most one week Seal plus one level or title moment", lifted.filter((d) => d.kind === "week-kept").length === 1 && lifted.length <= 2);
  const chimed = run(settle([2], T(4), [], 78), settle([2], T(5), keptWeek, 84));
  check("settle: beside an ordinary level the track folds into the week Seal", same(keys(chimed), ["level:4", "week:2026-W40"]) && chimed[1].claims.includes("track:BODY:5"), keys(chimed).join());
  const alone = run({ parts: ["tracks"], tracks: { levels: T(3) } }, { parts: ["tracks"], tracks: { levels: T(4) } });
  check("tracks: a level-up with no week and no level change plays alone", same(keys(alone), ["track:BODY:4"]));

  // The level is read only when both snapshots carry its XP; tracks and Fields never make one.
  const asym = run({ parts: ["levels"], levels: levels([3]) }, { parts: ["levels"], levels: levels([3], T(10, 10, 10, 10), 5000) });
  check("levels: before without its XP, after with it: no level moment", asym.length === 0, keys(asym).join());
  const stale = run({ parts: ["levels"], levels: levels([3], undefined, 0) }, { parts: ["levels"], levels: levels([3], T(10, 10, 10, 10)) });
  check("levels: before with it, after without: nothing either", stale.length === 0, keys(stale).join());

  // A tick reads levels and tracks now; Body 1 → 2 alone is one track-level Seal.
  check("scopes: tick reads streak, habits, goals, levels and tracks", (["streak", "habits", "goals", "levels", "tracks"] as SnapshotPart[]).every((p) => partsOf("tick").includes(p)));
  check("scopes: settle reads ledger, tracks and levels", (["ledger", "tracks", "levels", "goals", "habits", "streak"] as SnapshotPart[]).every((p) => partsOf("settle").includes(p)));
  const tick = (body: number): ProgressData => ({
    parts: partsOf("tick"),
    streak: { today: "2026-10-01", current: 12, todayActive: true, held: 0 },
    habits: { rows: [{ id: "tpl-walk", title: "Walk", strength: 0.31, kept: 4 }] },
    goals: { done: [] },
    levels: levels([3], T(body, 0)),
    tracks: { levels: T(body, 0) },
  });
  const ticked = run(tick(1), tick(2));
  check("tick: Body L1 → L2 alone is one track-level Seal", ticked.length === 1 && ticked[0].kind === "track-level" && ticked[0].dedupeKey === "track:BODY:2" && ticked[0].tier === 2, keys(ticked).join());

  // The launch moment: every track 0 before; one Ascension with the tracks folded in.
  const launchAfter: ProgressData = { parts: ["levels", "tracks"], levels: levels([12, 8], T(3, 4, 2, 1), levelStart(15)), tracks: { levels: T(3, 4, 2, 1) } };
  const launchBefore: ProgressData = { parts: ["levels", "tracks"], levels: levels([12, 8], T(0, 0, 0, 0), levelStart(14)), tracks: { levels: T(0, 0, 0, 0) } };
  const launch = run(launchBefore, launchAfter);
  check(
    "launch: one moment (14 → 15, the bronze re-forge) claiming every track level-up",
    launch.length === 1 && launch[0].dedupeKey === "band:bronze" && ["track:BODY:3", "track:DUTY:4", "track:CRAFT:2", "track:CARE:1"].every((k) => launch[0].claims.includes(k)),
    `${keys(launch).join()} | ${launch[0]?.claims.join()}`
  );

  // Goals: what was paid, never what was promised; a missed goal never gets a Seal.
  const goal = (g: Partial<GoalRow>): GoalRow => ({ id: "goal-x", title: "Read 12 books", horizon: "MID", goalMp: 6, closedScore: 0.8, krTarget: 12, krUnit: "books", ...g });
  const goals = (g: GoalRow): [ProgressData, ProgressData] => [
    { parts: ["goals"], goals: { done: [] } },
    { parts: ["goals"], goals: { done: [g] } },
  ];
  check("goals: a MID closed below 70% gets no Seal", run(...goals(goal({ closedScore: 0.69, paid: 0, why: "below 70%" }))).length === 0);
  check("goals: a SHORT closed below 100% gets no Seal", run(...goals(goal({ horizon: "SHORT", goalMp: 1, closedScore: 0.9, paid: 0, why: "not finished" }))).length === 0);
  check("goals: a goal never closed (closedScore null) gets no Seal", run(...goals(goal({ closedScore: null }))).length === 0);
  const mid = run(...goals(goal({ paid: 4.8, why: null, track: "DUTY", depth: 1 })));
  check(
    "goals: a MID paid 4.8 states 4.8 ('It pays 4.8 MP: 6 × 80%.'), never 6",
    mid.length === 1 &&
      mid[0].kind === "goal-finished" &&
      mid[0].facts.amounts?.length === 1 &&
      mid[0].facts.amounts[0].value === 4.8 &&
      (mid[0].facts.lines ?? [])[0] === "It pays 4.8 MP: 6 × 80%." &&
      !JSON.stringify(mid[0].what).includes("+6"),
    JSON.stringify({ facts: mid[0]?.facts, what: mid[0]?.what })
  );
  check("goals: What moved has 'MP paid +4.8' and 'Duty depth +1'", mid[0]?.what.some((w) => w.label === "MP paid" && w.value === "+4.8") && mid[0]?.what.some((w) => w.label === "Duty depth" && w.value === "+1"));
  const short = run(...goals(goal({ horizon: "SHORT", goalMp: 1, closedScore: 1, paid: 1, why: null, track: "BODY", depth: 0 })));
  check("goals: a SHORT paid in full says 'It pays the 1 MP stated when you set it.' and adds no depth row", (short[0]?.facts.lines ?? [])[0] === "It pays the 1 MP stated when you set it." && !short[0]?.what.some((w) => /depth/.test(w.label)), JSON.stringify(short[0]?.facts.lines));
  const zero = run(...goals(goal({ horizon: "SHORT", goalMp: 1, closedScore: 1, paid: 0, why: "set 1 day ago; it pays once 3 days old", track: "BODY" })));
  check(
    "goals: finished but paid 0 states the why, with the progress as its number",
    zero.length === 1 && (zero[0].facts.lines ?? [])[0] === "Finished at 100%. It pays no MP: set 1 day ago; it pays once 3 days old." && zero[0].facts.amounts == null && zero[0].facts.numeral?.to === 100,
    JSON.stringify(zero[0]?.facts)
  );
  const unknown = run(...goals(goal({ horizon: "SHORT", goalMp: 1, closedScore: 1 })));
  check("goals: with no decision row read, no MP is stated at all", unknown.length === 1 && unknown[0].facts.amounts == null && !/MP/.test((unknown[0].facts.lines ?? []).join(" ")), JSON.stringify(unknown[0]?.facts.lines));
  const long = run(...goals(goal({ title: "Ship the course", horizon: "LONG", goalMp: 20, closedScore: 0.9, paid: 18, why: null, track: "CRAFT", depth: 2 })));
  check(
    "goals: a LONG is the goal-long Ascension (T3) with grants ['+18 MP: 20 × 90%', 'Craft depth +2']",
    long.length === 1 && long[0].kind === "goal-long" && long[0].tier === 3 && (long[0].facts.grants ?? []).join("|") === "+18 MP: 20 × 90%|Craft depth +2" && long[0].facts.amounts?.[0]?.value === 18,
    JSON.stringify(long[0]?.facts.grants)
  );
  const longZero = run(...goals(goal({ horizon: "LONG", goalMp: 20, closedScore: 0.9, paid: 0, why: "set 89 days ago; it pays once 90 days old", track: "CRAFT" })));
  check("goals: a LONG paid 0 says why on its cause line, with no grant", longZero[0]?.facts.cause === "Finished at 90%. It pays no MP: set 89 days ago; it pays once 90 days old." && (longZero[0]?.facts.grants ?? []).length === 0, JSON.stringify(longZero[0]?.facts));

  // Every Seal and Ascension above is honest.
  const dishonest = all.filter((d) => d.tier >= 2).map((d) => [d.dedupeKey, honestyProblem(draftToEvent(d, "x"))] as const).filter(([, p]) => p !== null);
  check(`life: every T2/T3 here passes honestyProblem (${all.filter((d) => d.tier >= 2).length} moments)`, dishonest.length === 0, dishonest.map(([k, p]) => `${k}: ${p}`).join("; "));
  check("life: no moment claims its own key", all.every((d) => !d.claims.includes(d.dedupeKey)));

  // The server half reads what the detectors need.
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const snap = strip(read(join(ROOT, "src/lib/snapshot.ts")));
  check("snapshot: the tracks part is read (no 'tracks' exclusion left)", !/Exclude<SnapshotPart, "tracks">/.test(snap) && /tracks: \(\) => readTracks\(userId, now\)/.test(snap));
  // M5 review C1: React cache() keys a Date by identity, so a before and an after snapshot that
  // share one `now` (the week judge's) would get one view. readLife must not go through it.
  const readLifeBody = snap.slice(snap.indexOf("async function readLife("), snap.indexOf("async function readLevels("));
  check(
    "snapshot: life is read from the process-cached ledger, never through React-cached loadLifeTracks (C1)",
    readLifeBody.length > 0 && !/loadLifeTracks/.test(snap) && /lifeTracksView\(await loadLifeLedger\(userId\), today\)/.test(readLifeBody) && /notLaunchedView\(today\)/.test(readLifeBody),
    readLifeBody.slice(0, 200)
  );
  check("snapshot: levels and tracks read life at the snapshot's own instant", /readLevels\(userId, now, levelXp\)/.test(snap) && /tracks: \(\) => readTracks\(userId, now\)/.test(snap) && /readLife\(userId, now\)/.test(snap));
  check("snapshot: React cache() wraps nothing on the progress path (only the ghost radar's getGhostLevelsFromDaysAgo)", (snap.match(/\bcache\(/g) ?? []).length === 1 && /getGhostLevelsFromDaysAgo = cache\(/.test(snap));
  // The diff itself: a judged week that lifts Body from L1 to L2, both snapshots at the same `now`.
  const EPOCH = "2026-10-05";
  const lifeLedger: LifeLedger = { ...emptyLifeLedger(EPOCH), xpByDay: [{ track: "BODY", day: EPOCH, xp: 200 }] };
  const judged: LifeLedger = {
    ...lifeLedger,
    weeks: (["BODY", "DUTY", "CRAFT", "CARE"] as const).map((t) => ({ track: t, weekKey: "2026-W41", sunday: "2026-10-11", kept: t === "BODY", detail: t === "BODY" ? "Kept · 3 days · 40.0 raw XP" : "Not kept · 0 of 3 days" })),
  };
  const sameNow = "2026-10-14";
  const viewBefore = lifeTracksView(lifeLedger, sameNow, EPOCH);
  const viewAfter = lifeTracksView(judged, sameNow, EPOCH);
  const lifeSnap = (v: typeof viewBefore): ProgressData => ({ parts: ["tracks", "levels"], tracks: { levels: { ...v.levels } }, levels: levels([3], { ...v.levels }) });
  const judgedDiff = diffProgress(lifeSnap(viewBefore), lifeSnap(viewAfter));
  check(
    "C1: a judge diff whose before and after read the same `now` still reports the track level-up (Body L1 → L2)",
    viewBefore.levels.BODY === 1 && viewAfter.levels.BODY === 2 && judgedDiff.some((d) => d.dedupeKey === "track:BODY:2"),
    `${viewBefore.levels.BODY} → ${viewAfter.levels.BODY} | ${keys(judgedDiff).join()}`
  );
  // Blueprint P3 (D5): the track curve's flip is never a moment. Live-style tracks (Body 150 XP over one kept week,
  // Craft 320 over four) read Body 1 and Craft 2 on SQUARE and Body 2 and Craft 3 on POWER, the same ledger and `now`.
  const flipWeeks = (track: "BODY" | "CRAFT", n: number) =>
    Array.from({ length: n }, (_, i) => ({ track, weekKey: `2026-W${41 + i}`, sunday: `2026-10-${String(11 + 7 * i).padStart(2, "0")}`, kept: true, detail: "Kept · 3 days · 40.0 raw XP" }));
  const flipLedger: LifeLedger = {
    ...emptyLifeLedger(EPOCH),
    xpByDay: [
      { track: "BODY", day: EPOCH, xp: 150 },
      { track: "CRAFT", day: EPOCH, xp: 320 },
    ],
    weeks: [...flipWeeks("BODY", 1), ...flipWeeks("CRAFT", 4)],
  };
  const flipNow = "2026-11-05";
  const onSquare = lifeTracksView(flipLedger, flipNow, EPOCH, "SQUARE");
  const onPower = lifeTracksView(flipLedger, flipNow, EPOCH, "POWER");
  const curveSnap = (v: typeof onSquare, curve: TrackCurve | undefined, fields = [3]): ProgressData => ({
    parts: ["tracks", "levels"],
    tracks: { levels: { ...v.levels }, ...(curve ? { curve } : {}) },
    levels: { ...levels(fields, { ...v.levels }), ...(curve ? { trackCurve: curve } : {}) },
  });
  check(
    "P3 fixture: the same ledger reads Body 1 → 2 and Craft 2 → 3 on the flip, the views carry their curve",
    onSquare.levels.BODY === 1 && onPower.levels.BODY === 2 && onSquare.levels.CRAFT === 2 && onPower.levels.CRAFT === 3 && onSquare.curve === "SQUARE" && onPower.curve === "POWER",
    `${JSON.stringify(onSquare.levels)} → ${JSON.stringify(onPower.levels)}`
  );
  check(
    "P3 fixture sanity: marked on one curve, the same move would play (so the guard below is what keeps the flip silent)",
    keys(diffProgress(curveSnap(onSquare, "POWER"), curveSnap(onPower, "POWER"))).some((k) => k.startsWith("track:"))
  );
  const flipped = diffProgress(curveSnap(onSquare, "SQUARE"), curveSnap(onPower, "POWER"));
  check("P3: a diff across the flip (before on SQUARE, after on POWER) plays nothing", flipped.length === 0, keys(flipped).join());
  const unmarked = diffProgress(curveSnap(onSquare, undefined), curveSnap(onPower, "POWER"));
  check("P3: a before part stored with no curve reads SQUARE, so it is lined up too", unmarked.length === 0, keys(unmarked).join());
  const withField = diffProgress(curveSnap(onSquare, "SQUARE", [3]), curveSnap(onPower, "POWER", [9]));
  check(
    "P3: an action across the flip that lifts a Field plays only that: no track moment and no level (the curve moves no XP)",
    same(keys(withField), ["field:f0:9"]) && !withField[0].claims.some((c) => c.startsWith("track:") || c.startsWith("level:")),
    keys(withField).join()
  );
  const sameBefore = curveSnap(onSquare, "SQUARE");
  check(
    "P3: on one curve alignTrackCurve hands `before` back untouched (absent and SQUARE agree)",
    alignTrackCurve(sameBefore, curveSnap(onSquare, "SQUARE")) === sameBefore && alignTrackCurve(curveSnap(onSquare, undefined), curveSnap(onSquare, "SQUARE")).tracks?.curve === undefined
  );
  const flipJudged: LifeLedger = { ...flipLedger, weeks: [...flipLedger.weeks, ...flipWeeks("BODY", 4).slice(1)], xpByDay: [...flipLedger.xpByDay, { track: "BODY", day: "2026-10-20", xp: 200 }] };
  const powerAfter = lifeTracksView(flipJudged, flipNow, EPOCH, "POWER");
  const realUp = diffProgress(curveSnap(onPower, "POWER"), curveSnap(powerAfter, "POWER"));
  check(
    "P3: once on POWER, a real level-up still plays (Body 2 → 3 from kept weeks and XP)",
    powerAfter.levels.BODY === 3 && realUp.some((d) => d.dedupeKey === "track:BODY:3" || d.claims.includes("track:BODY:3")),
    `${powerAfter.levels.BODY} | ${keys(realUp).join()}`
  );
  check(
    "P3: snapshot.ts stamps the curve on both life parts (tracks.curve, levels.trackCurve), from the view it read",
    /return \{ levels: \{ \.\.\.life\.levels \}, curve: life\.curve \};/.test(snap) && /tracks: \{ \.\.\.life\.levels \}, trackCurve: life\.curve/.test(snap)
  );
  check(
    "P3: diffProgress lines the curves up before any detector runs",
    /const before = alignTrackCurve\(beforeRead, after\);/.test(strip(read(join(ROOT, "src/lib/celebration-detect.ts"))))
  );
  const judgeSrv = strip(read(join(ROOT, "src/lib/life-weeks-server.ts")));
  check("C1 backstop: the week judge gives each settle snapshot its own Date", /captureSnapshot\(userId, \{ scope: "settle", now: new Date\(now\.getTime\(\)\) \}\)/.test(judgeSrv));
  // The epithet a judged week's band or title moment carries reads attribute scores with life in them;
  // loadAttributeScores must not share the page render's pre-judge loadLifeTracks memo either.
  const effects = strip(read(join(ROOT, "src/lib/skill-effects.ts")));
  const attrBody = effects.slice(effects.indexOf("export async function loadAttributeScores("), effects.indexOf("async function loadProgressionUncached("));
  check(
    "C1: loadAttributeScores reads life with a fresh Date (loadLifeRows(userId, new Date())), never the render's memo",
    attrBody.length > 0 && /loadLifeRows\(userId, new Date\(\)\)/.test(attrBody) && !/loadLifeRows\(userId\)/.test(attrBody),
    attrBody.slice(0, 240)
  );
  check("snapshot: the levels part is invalidated by 'life' and by 'activity' (a card's XP clears that alone)", /levels: \[[^\]]*"life", "activity"\]/.test(snap));
  check("snapshot: your level's XP is the uncached read, once per snapshot", /const levelXp = \(\) => \(xp \?\?= readLevelXp\(userId, now\)\);/.test(snap) && !/loadLevel/.test(snap));
  check("snapshot: backfill is detail?.startsWith('backfill') (isBackfillDetail), never an exact match", /isBackfillDetail\(r\.detail\)/.test(snap) && !/=== "backfill"/.test(snap));
  check("snapshot: kept weeks carry their mint (weekKeptMintKey) and goals their decision row (goalIdOfMintKey)", /weekKeptMintKey\(/.test(snap) && /goalIdOfMintKey\(/.test(snap) && /closedScore: \{ not: null \}/.test(snap));
  const celebrations = strip(read(join(ROOT, "src/lib/celebrations.ts")));
  check("celebrations: CAUSE_WORD has the launch ('life tracks joining your character'), read without an article", /launch: "life tracks joining your character"/.test(celebrations) && /NO_ARTICLE = new Set\(\["launch"\]\)/.test(celebrations));
}

// ── 13. Duty (M2 refit F16, F11): debt, settlement and the full days on the Seal ─────
async function duty() {
  const W = "2026-W42";
  const levels = (tracks: Record<string, number>): LevelsPart => ({ fields: [{ id: "f0", name: "F0", level: 3 }], domains: [], ultimates: 0, tracks });
  const T = (duty: number) => ({ BODY: 3, DUTY: duty, CRAFT: 2, CARE: 1 });
  const settleSnap = (dutyLevel: number, extra: Partial<ProgressData> = {}): ProgressData => ({
    parts: partsOf("settle"),
    streak: { today: "2026-10-21", current: 12, todayActive: true, held: 0 },
    ledger: { weeks: [], prs: [], fullDays: [] },
    habits: { rows: [{ id: "tpl-meds", title: "Meds", strength: 0.5, kept: 6 }] },
    goals: { done: [] },
    tracks: { levels: T(dutyLevel) },
    levels: levels(T(dutyLevel)),
    ...extra,
  });

  // A debt that lowers a Duty level plays nothing (only an upward move celebrates).
  const lowered = diffProgress(settleSnap(5), settleSnap(4));
  check("duty: a debt that lowers the Duty level (5 → 4) plays nothing", lowered.length === 0, keys(lowered).join());
  // Settlement writes DEBT rows (and MISSED instances): the habit can only fall, the streak never moves.
  const debtOnly = diffProgress(
    settleSnap(5),
    settleSnap(4, { habits: { rows: [{ id: "tpl-meds", title: "Meds", strength: 0.47, kept: 0 }] } })
  );
  const store = new MemoryStore();
  const stored = await persistDrafts(store, "duty-u", debtOnly, new Date(1_000));
  check("duty: a settle-cause snapshot pair with only DEBT rows yields no stored event", debtOnly.length === 0 && stored.length === 0 && store.rows.length === 0, keys(debtOnly).join());

  // Re-reaching a level after debt replays no Seal: the key is persisted, as for every level.
  const up = (from: number, to: number) => diffProgress({ parts: ["tracks"], tracks: { levels: T(from) } }, { parts: ["tracks"], tracks: { levels: T(to) } });
  const first = await persistDrafts(store, "duty-u", up(4, 5), new Date(2_000));
  check("duty: Duty 4 → 5 is one track-level Seal", first.length === 1 && first[0].dedupeKey === "track:DUTY:5", first.map((e) => e.dedupeKey).join());
  store.ack("duty-u", first.map((e) => e.id));
  const down = await persistDrafts(store, "duty-u", up(5, 4), new Date(3_000));
  const reached = await persistDrafts(store, "duty-u", up(4, 5), new Date(4_000));
  check("duty: after a debt drops it to 4, re-reaching 5 replays no Seal", down.length === 0 && reached.length === 0, reached.map((e) => e.dedupeKey).join());

  // The week Seal states what the judge paid the week's full days: '+1.0 MP from 2 full days.'
  const week = (track: string, mp?: number): LedgerRow => ({ key: `week:${track}:${W}`, week: W, track, day: "2026-10-18", xp: 0, qty: 1, detail: "Kept · 3 days · 30.0 raw XP", ...(mp != null ? { mp } : {}) });
  const full = (d: string, mp: number): LedgerRow => ({ key: `mp:LIFE_FULL_DAY:${d}`, week: W, track: null, day: d, xp: 0, qty: mp, detail: "LIFE_FULL_DAY · full day", mp });
  const before: ProgressData = { parts: ["ledger"], ledger: { weeks: [], prs: [], fullDays: [] } };
  const after: ProgressData = {
    parts: ["ledger"],
    ledger: { weeks: [week("BODY", 1.5), week("DUTY", 1.5)], prs: [], fullDays: [full("2026-10-12", 0.5), full("2026-10-13", 0.5), full("2026-10-14", 0)] },
  };
  // The week of 12 October is MOMENTUM_LAUNCH_DAY's own week: these pins are today's (pre-launch) model, so they
  // run with a launch day still ahead; the launched amounts are pinned after them, under the constant.
  const seal = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress(before, after));
  check(
    "seal: the week Seal adds '+1.0 MP from 2 full days.' (a trimmed qty-0 day is not counted) and states 4 MP paid",
    seal.length === 1 && (seal[0].facts.lines ?? []).includes("+1.0 MP from 2 full days.") && seal[0].facts.amounts?.[0]?.value === 4 && (seal[0].facts.lines ?? []).includes("+1.5 MP for each kept track."),
    JSON.stringify(seal[0]?.facts)
  );
  check("seal: honest (number and why)", seal.every((d) => honestyProblem(draftToEvent(d, "x")) === null));
  const old = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress({ parts: ["ledger"], ledger: { weeks: [], prs: [] } }, { parts: ["ledger"], ledger: { weeks: [week("BODY", 1.5)], prs: [] } }));
  check("seal: a snapshot without fullDays (stored before M2) still parses and adds no line", old.length === 1 && (old[0].facts.lines ?? []).length === 2);
  const seen = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress(after, { ...after, ledger: { ...after.ledger!, weeks: [...after.ledger!.weeks, week("CARE", 1.5)] } }));
  check("seal: full days already in the before snapshot are not stated again", seen.length === 1 && !(seen[0].facts.lines ?? []).some((l) => l.includes("full day")), JSON.stringify(seen[0]?.facts.lines));
  const heldOnly = diffProgress(before, { parts: ["ledger"], ledger: { weeks: [{ ...week("CARE"), qty: 0, detail: "Held · 5 rest days" }], prs: [], fullDays: [] } });
  check("seal: a held week (qty 0) is never a moment", heldOnly.length === 0);

  // A split week (the DUTY gate): BODY, CRAFT and CARE on Wednesday, then DUTY and the full days once the
  // Sunday is settled. The second run plays its own Seal: run 1's claimed 'week:<W>'.
  const run1After: ProgressData = { parts: ["ledger"], ledger: { weeks: [week("BODY", 1.5), week("CRAFT", 1.5), week("CARE", 1.5)], prs: [], fullDays: [] } };
  const run2After: ProgressData = {
    parts: ["ledger"],
    ledger: { weeks: [...run1After.ledger!.weeks, week("DUTY", 1.5)], prs: [], fullDays: [full("2026-10-12", 0.5), full("2026-10-13", 0.5)] },
  };
  const split1 = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress(before, run1After));
  const split2 = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress(run1After, run2After));
  check("split: run 1 is the usual 'week:<W>' Seal (3 of 4)", split1.length === 1 && split1[0].dedupeKey === `week:${W}` && split1[0].facts.title === "3 of 4 tracks kept", keys(split1).join());
  check(
    "split: run 2 plays 'week:<W>+DUTY': '4 of 4 tracks kept' rolled from 3, Duty 'also kept', its 1.5 MP and the 2 full days (2.5 MP), gold",
    split2.length === 1 &&
      split2[0].dedupeKey === `week:${W}+DUTY` &&
      split2[0].facts.title === "4 of 4 tracks kept" &&
      split2[0].facts.numeral?.from === 3 &&
      split2[0].facts.numeral?.to === 4 &&
      (split2[0].facts.lines ?? [])[0] === "Duty was also kept the week of 12 October." &&
      (split2[0].facts.lines ?? []).includes("+1.5 MP for each kept track.") &&
      (split2[0].facts.lines ?? []).includes("+1.0 MP from 2 full days.") &&
      split2[0].facts.amounts?.[0]?.value === 2.5 &&
      split2[0].facts.material === "gold" &&
      split2[0].claims.includes(`week:DUTY:${W}`) &&
      split2[0].what.map((w) => w.label).join() === "Duty track",
    JSON.stringify({ k: split2[0]?.dedupeKey, f: split2[0]?.facts })
  );
  check("split: honest (number and why)", split2.every((d) => honestyProblem(draftToEvent(d, "x")) === null));
  const splitStore = new MemoryStore();
  const played1 = await persistDrafts(splitStore, "split-u", split1, new Date(10_000));
  splitStore.ack("split-u", played1.map((e) => e.id));
  const played2 = await persistDrafts(splitStore, "split-u", split2, new Date(20_000));
  const replay2 = await persistDrafts(splitStore, "split-u", split2, new Date(30_000));
  check(
    "split: after run 1's Seal was shown, run 2's Seal still plays once (and only once)",
    played1.length === 1 && played2.length === 1 && played2[0].dedupeKey === `week:${W}+DUTY` && played2[0].facts.title === "4 of 4 tracks kept" && replay2.length === 1 && replay2[0].id === played2[0].id,
    `${played2.map((e) => e.dedupeKey).join()} | ${replay2.map((e) => e.dedupeKey).join()}`
  );
  splitStore.ack("split-u", played2.map((e) => e.id));
  check("split: once shown, never again", (await persistDrafts(splitStore, "split-u", split2, new Date(40_000))).length === 0);
  const oneRun = withMomentumLaunch(LAUNCH_AHEAD, () => diffProgress(before, run2After));
  check("split: a week judged in one run keeps the one 'week:<W>' Seal (4 of 4, no roll)", oneRun.length === 1 && oneRun[0].dedupeKey === `week:${W}` && oneRun[0].facts.title === "4 of 4 tracks kept" && oneRun[0].facts.numeral?.from === null, keys(oneRun).join());

  // Launched (MOMENTUM_LAUNCH_DAY 2026-10-12, no override): the week of 12 October is momentum's, 18 MP a kept track;
  // the full days' line is the same.
  const launchedAfter: ProgressData = { parts: ["ledger"], ledger: { weeks: [week("BODY", 18), week("DUTY", 18)], prs: [], fullDays: after.ledger!.fullDays } };
  const launchedSeal = withMomentumLaunch(LAUNCH_CONSTANT, () => diffProgress(before, launchedAfter));
  check(
    "seal, launched: the week of 12 October states '+18 MP for each kept track.' and '+1.0 MP from 2 full days.' (37 MP paid)",
    launchedSeal.length === 1 && (launchedSeal[0].facts.lines ?? []).includes("+18 MP for each kept track.") && (launchedSeal[0].facts.lines ?? []).includes("+1.0 MP from 2 full days.") && launchedSeal[0].facts.amounts?.[0]?.value === 37,
    JSON.stringify(launchedSeal[0]?.facts)
  );
  const launchedSame = withMomentumLaunch(LAUNCH_CONSTANT, () => diffProgress(before, after))[0];
  check("seal, launched: the same 1.5 MP rows (below momentum's 18) read as trimmed by momentum's cap of 91", (launchedSame?.facts.lines ?? []).includes("+3 MP, trimmed by the life week's cap of 91."), JSON.stringify(launchedSame?.facts.lines));
  const launched1: ProgressData = { parts: ["ledger"], ledger: { weeks: [week("BODY", 18), week("CRAFT", 18), week("CARE", 18)], prs: [], fullDays: [] } };
  const launched2: ProgressData = { parts: ["ledger"], ledger: { weeks: [...launched1.ledger!.weeks, week("DUTY", 18)], prs: [], fullDays: run2After.ledger!.fullDays } };
  const launchedSplit = withMomentumLaunch(LAUNCH_CONSTANT, () => diffProgress(launched1, launched2));
  check(
    "split, launched: run 2 plays 'week:<W>+DUTY': '4 of 4 tracks kept' from 3, Duty's 18 MP and the 2 full days (19 MP), gold",
    launchedSplit.length === 1 &&
      launchedSplit[0].dedupeKey === `week:${W}+DUTY` &&
      launchedSplit[0].facts.title === "4 of 4 tracks kept" &&
      launchedSplit[0].facts.numeral?.from === 3 &&
      (launchedSplit[0].facts.lines ?? []).includes("+18 MP for each kept track.") &&
      (launchedSplit[0].facts.lines ?? []).includes("+1.0 MP from 2 full days.") &&
      launchedSplit[0].facts.amounts?.[0]?.value === 19 &&
      launchedSplit[0].facts.material === "gold",
    JSON.stringify({ k: launchedSplit[0]?.dedupeKey, f: launchedSplit[0]?.facts })
  );

  // The streak milestone names what held its gaps, now that rest days hold too.
  const s = (current: number, held: number) => ({ parts: ["streak"], streak: { today: "2026-10-21", current, todayActive: true, held } }) as ProgressData;
  const thirty = diffProgress(s(29, 2), s(30, 2));
  check("streak: held days in the run are named as rest, or set aside", (thirty[0]?.facts.lines ?? [])[0] === "2 held days (rest, or set aside as ill or away) carried it along the way.", (thirty[0]?.facts.lines ?? []).join(" / "));

  // The server half: the ledger part reads the WEEK mark structurally and collects the full-day mints.
  const snap = read(join(ROOT, "src/lib/snapshot.ts"));
  check("snapshot: WEEK rows are read through weekMarkOf (qty and receipt), and full-day mints are collected", /weekMarkOf\(\{ qty: r\.qty, receipt: r\.receipt \}\) !== "kept"/.test(snap) && /fullDayMintKey\(day\)/.test(snap) && /return \{ weeks, prs, fullDays \}/.test(snap));
}

// ── 14. Momentum (momentum.md §G.1; lane D) ─────────────────────────────────

interface MomentumFixture {
  name: string;
  before: ProgressData;
  after: ProgressData;
  expect: string[];
}

/** Momentum's labelled diffs (self-contained: section 1 calls this before the module's later consts exist). */
function momentumFixtures(): MomentumFixture[] {
  const D = "2026-10-20";
  const Y = "2026-10-19";
  const three = (done: [boolean, boolean, boolean]) => [
    { slot: "PLAN" as const, identity: "PLAN:REVIEWS", title: "Review 10 cards", done: done[0] },
    { slot: "BODY" as const, identity: "BODY:MOVE:20", title: "Move 20 min", done: done[1] },
    { slot: "TASK" as const, identity: "TASK:TEMPLATE:tpl-tax", title: "Tax return", done: done[2] },
  ];
  const run = (o: Partial<MomentumPart> = {}): ProgressData => ({
    parts: ["momentum"],
    momentum: { today: D, run: 12, bank: 1, nextFreezeIn: 4, todayKept: false, heldInRun: 0, held: [], quests: three([false, false, false]), chestOpen: false, ...o },
  });
  const rows = (o: Partial<MomentumRowsPart> = {}): ProgressData => ({ parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [], ...o } });
  const receipt = (o: Partial<ChestReceipt>): ChestReceipt => ({ v: "chest-1", u1: 0.1, u2: 0.2, tier: "COMMON", item: null, xp: 20, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 2, ...o });
  const chest = (o: Partial<ChestReceipt>, day = D, key = `chest:${day}`): ChestRow => ({ key, day, track: "CRAFT", receipt: receipt(o) });
  const branches = { PATHFINDER: { earned: 4, spent: 2 }, DISCIPLINE: { earned: 6, spent: 4 } };
  const milestone: MilestoneRow = {
    key: "ms:lin-a2",
    ref: "lin-a2",
    day: "2026-10-12",
    track: "CRAFT",
    xp: 250,
    detail: "Read A2 texts",
    roadmapId: "rm1",
    mp: 50,
    mpWhy: null,
    aim: "Read Spanish novels without a dictionary by June",
    stage: 2,
    stages: 5,
    days: 34,
  };
  return [
    { name: "momentum-kept", before: run(), after: run({ run: 13, todayKept: true, quests: three([false, false, true]) }), expect: [`momentum-day:${D}`, `quest:${D}:TASK`] },
    { name: "quest-done", before: run({ todayKept: true, run: 13 }), after: run({ todayKept: true, run: 13, quests: three([false, true, false]) }), expect: [`quest:${D}:BODY`] },
    // Blueprint P32 (D36): a calibrated week's 'Move 30 min' (identity BODY:MOVE:30) is the same moment, keyed by its slot.
    {
      name: "quest-done (a calibrated week's Move 30, P32)",
      before: run({ todayKept: true, run: 13, quests: three([false, false, false]).map((q) => (q.slot === "BODY" ? { ...q, identity: "BODY:MOVE:30", title: "Move 30 min" } : q)) }),
      after: run({ todayKept: true, run: 13, quests: three([false, true, false]).map((q) => (q.slot === "BODY" ? { ...q, identity: "BODY:MOVE:30", title: "Move 30 min" } : q)) }),
      expect: [`quest:${D}:BODY`],
    },
    { name: "freeze-held (the day turned)", before: run({ today: Y, run: 12 }), after: run({ run: 12, bank: 0, held: [Y], heldInRun: 1 }), expect: [`held:${Y}`] },
    { name: "freeze-held (on the day's first action)", before: run({ held: [Y], bank: 0 }), after: run({ held: [Y], bank: 0, run: 13, todayKept: true }), expect: [`momentum-day:${D}`, `held:${Y}`] },
    { name: "momentum-run 7", before: run({ run: 6 }), after: run({ run: 7, todayKept: true }), expect: [`momentum-day:${D}`, "momentum:7"] },
    { name: "chest (common)", before: rows(), after: rows({ chests: [chest({})] }), expect: [`chest:${D}`] },
    { name: "chest-rare (hoard)", before: rows(), after: rows({ chests: [chest({ tier: "RARE", item: "HOARD", xp: 40, mp: 12 })] }), expect: [`chest:${D}`] },
    { name: "chest-rare (freeze)", before: rows(), after: rows({ chests: [chest({ tier: "RARE", item: "FREEZE", xp: 0, mp: 0, freeze: true })] }), expect: [`chest:${D}`] },
    { name: "chest-rare (cosmetic)", before: rows(), after: rows({ chests: [chest({ tier: "RARE", item: "COSMETIC", xp: 0, mp: 0, cosmetic: "flame-cobalt" })] }), expect: [`chest:${D}`] },
    {
      name: "checkpoint",
      before: rows(),
      after: rows({ checkpoints: [{ key: "cp:item-1", ref: "item-1", day: D, track: "CRAFT", xp: 80, detail: "Week 6 reading check", roadmapId: "rm1", mp: 12, mpWhy: null }] }),
      expect: ["checkpoint:item-1"],
    },
    {
      name: "plan-week",
      before: rows(),
      after: rows({ planWeeks: [{ key: "pw:qw-1", ref: "qw-1", day: "2026-10-18", track: "CRAFT", xp: 30, detail: "Plan week kept · Spanish · 5 of 5 quests", roadmapId: null, mp: 10, mpWhy: "plan week 2026-W42" }] }),
      expect: ["planweek:qw-1"],
    },
    { name: "perk", before: rows(), after: rows({ perks: [{ key: "perk:D_STEADY:0", code: "D_STEADY", day: D, cost: 1 }], branches }), expect: ["perk:D_STEADY:0"] },
    {
      name: "milestone (with a Summit chest)",
      before: rows({ branches }),
      after: rows({ milestones: [milestone], chests: [chest({ tier: "RARE", item: "HOARD", xp: 40, mp: 12, summit: true }, "2026-10-12", "chest:ms:lin-a2")], branches }),
      expect: ["milestone:lin-a2"],
    },
    { name: "capstone", before: rows(), after: rows({ perks: [{ key: "perk:D_MASS:0", code: "D_MASS", day: D, cost: 5 }], branches }), expect: ["capstone:D_MASS"] },
  ];
}

function momentum() {
  const fx = new Map(momentumFixtures().map((f) => [f.name, diffProgress(f.before, f.after)]));
  const one = (name: string) => fx.get(name)?.[0];

  // §A.8 the ceremony, word for word, with exact amounts.
  const ms = one("milestone (with a Summit chest)")!;
  check("ceremony: kicker 'Milestone reached', the milestone's title, the aim verbatim as the epithet", ms.kind === "milestone" && ms.tier === 3 && ms.facts.kicker === "Milestone reached" && ms.facts.title === "Read A2 texts" && ms.facts.epithet === "Read Spanish novels without a dictionary by June", JSON.stringify(ms.facts));
  check("ceremony: lines 'Stage 2 of 5 · 34 days' and 'Confirmed on your readings, 12 Oct'", (ms.facts.lines ?? []).join(" | ") === "Stage 2 of 5 · 34 days | Confirmed on your readings, 12 Oct", (ms.facts.lines ?? []).join(" | "));
  check(
    "ceremony: grants '+250 XP → Craft', '+50 MP', then the Summit chest",
    (ms.facts.grants ?? []).join(" | ") === "+250 XP → Craft | +50 MP | Summit chest · +40 XP → Craft · +12 MP",
    (ms.facts.grants ?? []).join(" | ")
  );
  check("ceremony: the exact amounts are the row's 250 XP and the mint's 50 MP", JSON.stringify(ms.facts.amounts?.map((a) => [a.kind, a.value])) === JSON.stringify([["xp", 250], ["mp", 50]]), JSON.stringify(ms.facts.amounts));
  check("ceremony: honest (honestyProblem null), and 'See the roadmap' has the goal's link", honestyProblem(draftToEvent(ms, "x")) === null && ms.facts.href === "/you/roadmap?goal=rm1");
  check("ceremony: the Summit chest is folded in and claimed (it never plays alone)", ms.claims.includes("chest:ms:lin-a2") && (fx.get("milestone (with a Summit chest)") ?? []).length === 1);
  const zero = diffProgress(
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [] } },
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [{ key: "ms:x", ref: "x", day: "2026-10-12", track: "BODY", xp: 325, detail: "Run 5 km", roadmapId: null, mp: 0, mpWhy: "2 milestones paid in the last 30 days" }], checkpoints: [], planWeeks: [], perks: [] } }
  )[0];
  check(
    "ceremony: a milestone past the 30-day limit states '+0 MP · <why>' and pays only its XP (325 with Summit fire)",
    (zero?.facts.grants ?? []).join(" | ") === "+325 XP → Body | +0 MP · 2 milestones paid in the last 30 days" && zero?.facts.amounts?.length === 1 && zero.facts.amounts[0].value === 325 && honestyProblem(draftToEvent(zero, "x")) === null && (zero.facts.lines ?? []).join() === "Confirmed on your readings, 12 Oct",
    JSON.stringify(zero?.facts)
  );

  // T1s: the chime words, and the replacement of day-kept.
  const kept = fx.get("momentum-kept")!;
  check("momentum-kept: T1 'Today counts', 12 → 13 in a row, the rest days line", kept[0].tier === 1 && kept[0].facts.title === "Today counts" && kept[0].facts.numeral?.from === 12 && kept[0].facts.numeral?.to === 13 && (kept[0].facts.lines ?? [])[0] === "1 rest day in hand. The next one after 4 more days.", JSON.stringify(kept[0].facts));
  check("quest-done: T1 names the quest and the count", kept[1].facts.title === "Tax return" && (kept[1].facts.lines ?? [])[0] === "1 of 3 done for the chest.", JSON.stringify(kept[1].facts));
  const both = (todayActive: boolean, todayKept: boolean): ProgressData => ({
    parts: ["streak", "momentum"],
    streak: { today: "2026-10-20", current: todayActive ? 31 : 30, todayActive, held: 0 },
    momentum: { today: "2026-10-20", run: todayKept ? 13 : 12, bank: 1, nextFreezeIn: 4, todayKept, heldInRun: 0, held: [], quests: [], chestOpen: false },
  });
  const tick = diffProgress(both(false, false), both(true, true));
  check("momentum-kept replaces the day-kept chime when both fire on one tick", keys(tick).join() === "momentum-day:2026-10-20" && !tick.some((d) => d.kind === "day-kept"), keys(tick).join());
  // Finding 41: the run and the daily count reach 7 on the same tick.
  const seven = (n: number): ProgressData => ({
    parts: ["streak", "momentum"],
    streak: { today: "2026-10-20", current: n, todayActive: n === 7, held: 0 },
    momentum: { today: "2026-10-20", run: n, bank: 1, nextFreezeIn: 4, todayKept: n === 7, heldInRun: 0, held: [], quests: [], chestOpen: false },
  });
  const seals = diffProgress(seven(6), seven(7)).filter((d) => d.tier === 2);
  check("7 days in a row is one Seal, the run's, and it claims the daily count's", seals.length === 1 && seals[0].dedupeKey === "momentum:7" && seals[0].claims.includes("streak:7"), JSON.stringify(seals.map((d) => [d.dedupeKey, d.claims])));
  const apart = (daily: number, run: number): ProgressData => ({ parts: ["streak", "momentum"], streak: { ...seven(7).streak!, current: daily, todayActive: run === 7 }, momentum: { ...seven(7).momentum!, run, todayKept: run === 7 } });
  const longer = diffProgress(apart(29, 6), apart(30, 7)).filter((d) => d.tier === 2);
  check("the daily count reaching 30 on the tick that makes 7 in a row is one Seal, the 30, and it claims the 7", longer.length === 1 && longer[0].dedupeKey === "streak:30" && longer[0].claims.includes("momentum:7"), JSON.stringify(longer.map((d) => [d.dedupeKey, d.claims])));
  const review = diffProgress(both(false, false), both(true, false));
  check("a review (day kept, no momentum action) keeps its day-kept chime", keys(review).join() === "day:2026-10-20", keys(review).join());
  const swap = diffProgress(
    { parts: ["momentum"], momentum: { ...(both(false, true).momentum as MomentumPart), quests: [{ slot: "TASK", identity: "TASK:TEMPLATE:a", title: "A", done: false }] } },
    { parts: ["momentum"], momentum: { ...(both(false, true).momentum as MomentumPart), quests: [{ slot: "TASK", identity: "TASK:TEMPLATE:b", title: "B", done: true }] } }
  );
  check("quest-done: a quest swapped in already done is no moment (same slot, other quest)", swap.length === 0, keys(swap).join());
  const ready = diffProgress(
    { parts: ["momentum"], momentum: { ...(both(false, true).momentum as MomentumPart), quests: [{ slot: "PLAN", identity: "p", title: "P", done: true }, { slot: "BODY", identity: "b", title: "B", done: false }] } },
    { parts: ["momentum"], momentum: { ...(both(false, true).momentum as MomentumPart), quests: [{ slot: "PLAN", identity: "p", title: "P", done: true }, { slot: "BODY", identity: "b", title: "B", done: true }] } }
  );
  check("quest-done: the one that is enough says the chest is ready", (ready[0]?.facts.lines ?? [])[0] === "The chest is ready.", JSON.stringify(ready[0]?.facts.lines));
  const run30 = diffProgress({ parts: ["momentum"], momentum: { ...(both(false, false).momentum as MomentumPart), run: 6 } }, { parts: ["momentum"], momentum: { ...(both(false, false).momentum as MomentumPart), run: 31, todayKept: true } });
  check("momentum-run: a stale before crossing 7 and 30 plays 30, claiming 7", keys(run30).includes("momentum:30") && !keys(run30).includes("momentum:7") && run30.find((d) => d.kind === "momentum-run")!.claims.includes("momentum:7"), keys(run30).join());
  check("momentum-run: it is about days one after another, never 'Days done', the total's name", run30.find((d) => d.kind === "momentum-run")!.facts.eyebrow === "One after another");
  check("momentum-run: nothing on a run that does not cross (12 → 13)", !keys(kept).some((k) => k.startsWith("momentum:")));

  // Chests: the sheet's words, exact contents.
  check("chest: T1 common '+20 XP → Craft'", one("chest (common)")?.tier === 1 && one("chest (common)")?.facts.title === "+20 XP → Craft", JSON.stringify(one("chest (common)")?.facts));
  check("chest-rare: T2 hoard '+40 XP → Craft · +12 MP', amounts 40 XP and 12 MP", one("chest-rare (hoard)")?.tier === 2 && one("chest-rare (hoard)")?.facts.title === "+40 XP → Craft · +12 MP" && JSON.stringify(one("chest-rare (hoard)")?.facts.amounts?.map((a) => a.value)) === "[40,12]");
  check("chest-rare: a rest day is 'One rest day' with the numeral 1", one("chest-rare (freeze)")?.facts.title === "One rest day" && one("chest-rare (freeze)")?.facts.numeral?.to === 1);
  check("chest-rare: a cosmetic names it ('Cobalt flame')", one("chest-rare (cosmetic)")?.facts.title === "Cobalt flame", one("chest-rare (cosmetic)")?.facts.title ?? "");
  const full = diffProgress(
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [] } },
    { parts: ["momentumRows"], momentumRows: { chests: [{ key: "chest:2026-10-19", day: "2026-10-19", track: "DUTY", receipt: { v: "chest-1", u1: 0.95, u2: 0.1, tier: "RARE", item: "FREEZE", xp: 0, mp: 8, freeze: false, cosmetic: null, pity: true, sinceRare: 9, auto: true } }], milestones: [], checkpoints: [], planWeeks: [], perks: [] } }
  )[0];
  check(
    "chest-rare: full rest days say so, and 8 MP; pity and the auto-open are said",
    full?.facts.title === "+8 MP" && (full.facts.lines ?? []).includes("Rest days are full, so 8 MP.") && (full.facts.lines ?? []).some((l) => /sure to be/.test(l)) && (full.facts.lines ?? []).includes("Opened for you: Mon's chest was ready.") && honestyProblem(draftToEvent(full, "x")) === null,
    JSON.stringify(full?.facts)
  );
  const overflow = diffProgress(
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [] } },
    { parts: ["momentumRows"], momentumRows: { chests: [{ key: "chest:2026-10-20", day: "2026-10-20", track: "CRAFT", receipt: { v: "chest-1", u1: 0.7, u2: 0.1, tier: "UNCOMMON", item: null, xp: 32, mp: 0, freeze: false, cosmetic: null, pity: false, sinceRare: 3, overflowMp: 8 } }], milestones: [], checkpoints: [], planWeeks: [], perks: [] } }
  )[0];
  check("chest: a full chest pool says so ('8 MP came as 32 XP')", overflow?.facts.title === "+32 XP → Craft" && (overflow.facts.lines ?? []).includes("This week's chest MP is full, so 8 MP came as 32 XP."), JSON.stringify(overflow?.facts));

  const gifted = (gift: "first" | "gold") =>
    diffProgress(
      { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [] } },
      { parts: ["momentumRows"], momentumRows: { chests: [{ key: "chest:2026-10-20", day: "2026-10-20", track: "CRAFT", receipt: { v: "chest-1", u1: 0.95, u2: 0.9, tier: "RARE", item: "COSMETIC", xp: 20, mp: 8, freeze: false, cosmetic: "flame-ember", pity: false, sinceRare: 0, gift } }], milestones: [], checkpoints: [], planWeeks: [], perks: [] } }
    )[0]?.facts;
  check(
    "chest: a chest that was not rolled says so (the first ever; the first after a gold week), with what it paid",
    (gifted("first")?.lines ?? []).join() === "Your first chest: what was in it was set." && (gifted("gold")?.lines ?? []).join() === "After a gold week, the first chest is a rare one." && gifted("first")?.title === "Ember flame" && gifted("first")?.amounts?.length === 2,
    JSON.stringify(gifted("first"))
  );
  // Spec 2: one name for each thing, on every moment.
  const words = JSON.stringify([...fx.values()].flat().map((d) => [d.facts, d.what]));
  check("momentum's moments use the screen's words: no freeze, quest, momentum, crit or cosmetic", !/freeze|\bmomentum\b|crit\b|cosmetic/i.test(words.replace(/"href":"[^"]*"/g, "").replace(/Plan week kept[^"]*|\d of \d quests[^"]*/g, "")), (words.match(/.{30}(freeze|crit\b|cosmetic).{20}/i) ?? [""])[0]);

  // Checkpoint, plan week, perk, capstone.
  const cp = one("checkpoint")!;
  check("checkpoint: the label, '+80 XP' and '+12 MP', to the roadmap's checkpoint", cp.facts.title === "Week 6 reading check" && JSON.stringify(cp.facts.amounts?.map((a) => a.value)) === "[80,12]" && cp.facts.href === "/you/roadmap?goal=rm1#checkpoint");
  const pw = one("plan-week")!;
  check("plan-week: the roadmap and '5 of 5 quests done the week of 12 October.', 30 XP and 10 MP", pw.facts.title === "Spanish" && (pw.facts.lines ?? [])[0] === "5 of 5 quests done the week of 12 October." && JSON.stringify(pw.facts.amounts?.map((a) => a.value)) === "[30,10]", JSON.stringify(pw.facts));
  const perk = one("perk")!;
  check("perk: T2 'Steady hand', its effect, 'Spent 1 skill point · 2 left.'", perk.tier === 2 && perk.facts.title === "Steady hand" && (perk.facts.lines ?? []).join(" | ") === "A rest day for every 7 days, not 10. Tasks done in full pay 4% more. | Spent 1 skill point · 2 left.", (perk.facts.lines ?? []).join(" | "));
  const cap = one("capstone")!;
  check("capstone: T3 'Critical mass', claiming its perk key", cap.tier === 3 && cap.facts.title === "Critical mass" && cap.claims.includes("perk:D_MASS:0") && (cap.facts.grants ?? [])[0] === `${perkOf("D_MASS")?.effect}.`);
  const relearn = diffProgress(
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [{ key: "perk:D_MASS:0", code: "D_MASS", day: "2026-10-01", cost: 5 }] } },
    { parts: ["momentumRows"], momentumRows: { chests: [], milestones: [], checkpoints: [], planWeeks: [], perks: [{ key: "perk:D_MASS:0", code: "D_MASS", day: "2026-10-01", cost: 5 }, { key: "perk:D_MASS:1", code: "D_MASS", day: "2026-11-02", cost: 5 }] } }
  );
  check("capstone: learned again after a respec it is a perk Seal (the Ascension is once ever)", keys(relearn).join() === "perk:D_MASS:1" && relearn[0].tier === 2, keys(relearn).join());

  // §E.4: a walk's personal best; its reversal is never a moment.
  const pr = (key: string, extra: Partial<LedgerRow> = {}): LedgerRow => ({ key, id: "pr-row-1", track: "BODY", day: "2026-10-20", xp: 15, qty: 8.4, detail: "distance 8.4 km (was 7.9)", walk: { distanceKm: 8.4, durationMin: 82.3 }, ...extra });
  const led = (prs: LedgerRow[]): ProgressData => ({ parts: ["ledger"], ledger: { weeks: [], prs } });
  const pb = diffProgress(led([]), led([pr("pr:WALK:DISTANCE:2026-W43")]))[0];
  check(
    "PB Seal: 'Personal best', 'Longest walk', 7.9 → 8.4, +15 XP, What moved Distance · Was · Pace",
    pb?.kind === "pr" &&
      pb.facts.eyebrow === "Personal best" &&
      pb.facts.title === "Longest walk" &&
      pb.facts.numeral?.from === 7.9 &&
      pb.facts.numeral?.to === 8.4 &&
      (pb.facts.lines ?? [])[0] === "7.9 km → 8.4 km" &&
      pb.facts.amounts?.[0]?.kind === "xp" &&
      pb.facts.amounts[0].value === 15 &&
      pb.what.map((w) => `${w.label} ${w.value}`).join(" · ") === "Distance 8.4 km · Was 7.9 km · Pace 9:48 /km" &&
      honestyProblem(draftToEvent(pb, "x")) === null,
    JSON.stringify({ f: pb?.facts, w: pb?.what })
  );
  const pace = diffProgress(led([]), led([pr("pr:WALK:PACE:2026-W43", { qty: 9.5, detail: "pace 9:30 /km (was 9:48 /km)", xp: 22 })]))[0];
  check("PB Seal: pace reads '9:48 /km → 9:30 /km', Pacer's 22 XP, no second pace row", pace?.facts.title === "Fastest pace" && (pace.facts.lines ?? [])[0] === "9:48 /km → 9:30 /km" && pace.facts.amounts?.[0]?.value === 22 && pace.what.filter((w) => w.label === "Pace").length === 1, JSON.stringify({ f: pace?.facts, w: pace?.what }));
  const dur = diffProgress(led([]), led([pr("pr:WALK:DURATION:2026-W43", { qty: 85, detail: "duration 1 h 25 min (was 1 h 05 min)" })]))[0];
  check("PB Seal: duration reads '1 h 05 min → 1 h 25 min' (65 → 85)", (dur?.facts.lines ?? [])[0] === "1 h 05 min → 1 h 25 min" && dur?.facts.numeral?.from === 65 && dur.facts.numeral.to === 85, JSON.stringify(dur?.facts));
  const undoRow = pr("undo:pr-row-1", { id: "undo-row", xp: -15, qty: null, detail: "undo" });
  check("PB Seal: a reversal row (undo:<id>, qty null) is never a moment", diffProgress(led([pr("pr:WALK:DISTANCE:2026-W43")]), led([pr("pr:WALK:DISTANCE:2026-W43"), undoRow])).length === 0);
  check("PB Seal: a PR and its reversal in one diff play nothing", diffProgress(led([]), led([pr("pr:WALK:DISTANCE:2026-W43"), undoRow])).length === 0);
  check("PB Seal: the M4 sensor PR keeps its own words", diffProgress(led([]), led([{ key: "pr:run_10k:wk001", track: "BODY", day: "2026-09-30", xp: 10, qty: null, detail: "10 km in 54:12" }]))[0]?.facts.eyebrow === "Personal record");

  // The week Seal states momentum's amounts once launched (lifeMpModelOfWeek), today's before.
  const W = "2026-W42";
  const week = (track: string, mp: number): LedgerRow => ({ key: `week:${track}:${W}`, week: W, track, day: "2026-10-18", xp: 0, qty: 1, detail: "Kept · 4 days · 52.0 raw XP", mp });
  const weekSeal = (rowsIn: LedgerRow[]) => diffProgress({ parts: ["ledger"], ledger: { weeks: [], prs: [] } }, { parts: ["ledger"], ledger: { weeks: rowsIn, prs: [] } })[0];
  const pre = withMomentumLaunch(LAUNCH_AHEAD, () => weekSeal([week("BODY", 1.5), week("CRAFT", 1.5)]));
  const prev = process.env.XTNL_MOMENTUM_LAUNCH_DAY;
  process.env.XTNL_MOMENTUM_LAUNCH_DAY = "2026-10-05";
  let even, iron, trimmed;
  try {
    even = weekSeal([week("BODY", 18), week("CRAFT", 18)]);
    iron = weekSeal([week("BODY", 21), week("CRAFT", 18)]);
    trimmed = weekSeal([week("BODY", 18), week("CRAFT", 18), week("CARE", 5)]);
  } finally {
    if (prev === undefined) delete process.env.XTNL_MOMENTUM_LAUNCH_DAY;
    else process.env.XTNL_MOMENTUM_LAUNCH_DAY = prev;
  }
  check("week Seal: before launch it still says '+1.5 MP for each kept track.'", (pre?.facts.lines ?? []).includes("+1.5 MP for each kept track."), JSON.stringify(pre?.facts.lines));
  check("week Seal: once launched, '+18 MP for each kept track.' (amount 36)", (even?.facts.lines ?? []).includes("+18 MP for each kept track.") && even?.facts.amounts?.[0]?.value === 36, JSON.stringify(even?.facts.lines));
  check("week Seal: Iron lungs' 21 is stated as the total ('+39 MP for 2 kept tracks.')", (iron?.facts.lines ?? []).includes("+39 MP for 2 kept tracks."), JSON.stringify(iron?.facts.lines));
  check("week Seal: a trimmed week names momentum's cap of 91", (trimmed?.facts.lines ?? []).includes("+41 MP, trimmed by the life week's cap of 91."), JSON.stringify(trimmed?.facts.lines));
  // Under the constant itself (MOMENTUM_LAUNCH_DAY 2026-10-12): the week of 12 October is momentum's, the week before is today's.
  const constW42 = withMomentumLaunch(LAUNCH_CONSTANT, () => weekSeal([week("BODY", 18), week("CRAFT", 18)]));
  const W41 = "2026-W41";
  const weekBefore = withMomentumLaunch(LAUNCH_CONSTANT, () =>
    diffProgress(
      { parts: ["ledger"], ledger: { weeks: [], prs: [] } },
      { parts: ["ledger"], ledger: { weeks: [week("BODY", 1.5), week("CRAFT", 1.5)].map((r) => ({ ...r, key: r.key.replace(W, W41), week: W41, day: "2026-10-11" })), prs: [] } }
    )
  )[0];
  check(
    "week Seal, launched 2026-10-12: the week of 12 October says '+18 MP for each kept track.'; the week of 5 October (Sunday the 11th) still '+1.5 MP for each kept track.'",
    (constW42?.facts.lines ?? []).includes("+18 MP for each kept track.") && constW42?.facts.amounts?.[0]?.value === 36 && (weekBefore?.facts.lines ?? []).includes("+1.5 MP for each kept track."),
    JSON.stringify({ w42: constW42?.facts.lines, w41: weekBefore?.facts.lines })
  );

  // Scopes, and nothing before launch.
  check("scopes: tick reads the momentum run; settle reads the run and the rows", partsOf("tick").includes("momentum") && partsOf("settle").includes("momentum") && partsOf("settle").includes("momentumRows") && !partsOf("tick").includes("momentumRows"));
  check("scopes: review, idea, boss and unlock read no momentum part", (["review", "idea", "boss", "unlock"] as const).every((s) => !partsOf(s).some((p) => p === "momentum" || p === "momentumRows")));
  const snapSrc = read(join(ROOT, "src/lib/snapshot.ts")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  check(
    "inert: both momentum parts read nothing before MOMENTUM_LAUNCH_DAY, or with none (liveLaunch: momentumLaunchDay + momentumLive)",
    (snapSrc.match(/const launch = liveLaunch\(today\);\s*if \(launch == null\) return null;/g) ?? []).length === 2 &&
      /const launch = momentumLaunchDay\(\);\s*if \(launch == null \|\| !momentumLive\(today, launch\)\) return null;/.test(snapSrc) &&
      /momentum: \(\) => readMomentum\(userId, now\)/.test(snapSrc) &&
      /momentumRows: \(\) => readMomentumRows\(userId, now, levelXp\)/.test(snapSrc)
  );
  check(
    "launched: MOMENTUM_LAUNCH_DAY is 2026-10-12, so liveLaunch's gate opens from that day (not the day before; never with no launch day)",
    MOMENTUM_LAUNCH_DAY === "2026-10-12" &&
      momentumLaunchDay({ NODE_ENV: "production" }) === MOMENTUM_LAUNCH_DAY &&
      momentumLive("2026-10-12", MOMENTUM_LAUNCH_DAY) &&
      !momentumLive("2026-10-11", MOMENTUM_LAUNCH_DAY) &&
      !momentumLive("2026-10-12", null)
  );
  const settleWithout = diffProgress({ parts: partsOf("settle") }, { parts: partsOf("settle") });
  check("inert: a settle pair without the momentum parts (before launch) plays nothing", settleWithout.length === 0);
  const all = [...fx.values()].flat();
  check("momentum: no Math.random in the detectors (they only report stored outcomes)", !/Math\.random/.test(read(join(ROOT, "src/lib/celebration-detect.ts")).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")) && all.length > 0);
}

// ── Sound and haptics on by default (ui-motion D10b, the user's decision 2026-10-15) ──
// A device that never chose plays a soft pluck and a light buzz; its own choice, Off included, stands; Still is
// silent. The tick's pluck climbs a pentatonic ladder through a quick run and resets after a pause; it stays soft;
// the crit keeps its gold tone; TONES and HAPTICS are the one source.
function feedback() {
  const lf = (s: string) => s.replace(/\r\n/g, "\n");
  const code = (s: string) => lf(s).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  check("feedback defaults: sound Soft and haptics On for a device that never chose", DEFAULT_PREFS.sound === "soft" && DEFAULT_PREFS.haptics === "on");
  const none = readStoredPrefs(null, null);
  const carried = readStoredPrefs(JSON.stringify({ theme: "vellum", motion: "calm", sound: "off", haptics: "off", autoAdvance: "wait" }), null);
  check(
    "feedback defaults: nothing stored → Soft and On; the mirror's old carried 'off' (every write wrote it along) is not a choice, its theme and motion still are",
    none.sound === "soft" && none.haptics === "on" && carried.sound === "soft" && carried.haptics === "on" && carried.theme === "vellum" && carried.motion === "calm" && carried.autoAdvance === "wait"
  );
  const offSound = readStoredPrefs(null, JSON.stringify({ sound: "off" }));
  const offBoth = readStoredPrefs(JSON.stringify({ sound: "soft", haptics: "on" }), JSON.stringify({ sound: "off", haptics: "off" }));
  const junk = readStoredPrefs(null, "{not json");
  const loud = readStoredPrefs(null, JSON.stringify({ sound: "loud", haptics: 1 }));
  check(
    "feedback defaults: an explicit Off on this device stands (each key alone); a malformed or invalid choice reads as unset",
    offSound.sound === "off" && offSound.haptics === "on" && offBoth.sound === "off" && offBoth.haptics === "off" && junk.sound === "soft" && junk.haptics === "on" && loud.sound === "soft" && loud.haptics === "on"
  );
  const prefsSrc = code(read(join(ROOT, "src/components/ui/MotionPrefs.tsx")));
  check(
    "feedback defaults: Settings writes the device's choice apart (DEVICE_PREFS_STORAGE_KEY, sound and haptics only), and every reader reads both keys",
    DEVICE_PREFS_STORAGE_KEY === "xtnl:prefs:device" &&
      /if \(key === "sound" \|\| key === "haptics"\) \{[\s\S]*?window\.localStorage\.setItem\(DEVICE_PREFS_STORAGE_KEY, JSON\.stringify\(\{ \.\.\.own, \[key\]: value \}\)\);/.test(prefsSrc) &&
      /cache = readStoredPrefs\(window\.localStorage\.getItem\(PREFS_STORAGE_KEY\), window\.localStorage\.getItem\(DEVICE_PREFS_STORAGE_KEY\)\);/.test(prefsSrc) &&
      /if \(e\.key !== PREFS_STORAGE_KEY && e\.key !== DEVICE_PREFS_STORAGE_KEY\) return;/.test(prefsSrc)
  );
  const celebrateSrc = code(read(join(ROOT, "src/lib/celebrate.ts")));
  check(
    "feedback: Still is silent and still (sound and haptic return first), whatever the pref; both read this device's choice",
    /export function sound\(kind: FeedbackKind, step = 0\): void \{\s*if \(!isBrowser\(\) \|\| motionLevel\(\) === "still" \|\| devicePrefs\(\)\.sound !== "soft"\) return;/.test(celebrateSrc) &&
      /export function haptic\(kind: FeedbackKind\): void \{\s*if \(!isBrowser\(\) \|\| motionLevel\(\) === "still" \|\| devicePrefs\(\)\.haptics !== "on"\) return;/.test(celebrateSrc) &&
      /return readStoredPrefs\(window\.localStorage\.getItem\(PREFS_STORAGE_KEY\), window\.localStorage\.getItem\(DEVICE_PREFS_STORAGE_KEY\)\);/.test(celebrateSrc)
  );
  const settings = lf(read(join(ROOT, "src/components/settings/SettingsView.tsx")));
  check(
    "Settings › Feedback: both rows say they are on by default and off in Still, and keep their Off / Soft and Off / On choices",
    /<b>Sound<\/b>\s*<span>On by default: a soft pluck on each tick[^<]*Silent in Still\. This device only\.<\/span>/.test(settings) &&
      /<b>Haptics<\/b>\s*<span>On by default: a light tap on each tick[^<]*Android only[^<]*Off in Still\. This device only\.<\/span>/.test(settings) &&
      /\{ value: "off", label: "Off" \},\s*\{ value: "soft", label: "Soft" \},/.test(settings) &&
      /\{ value: "off", label: "Off" \},\s*\{ value: "on", label: "On" \},/.test(settings)
  );

  // The pluck's ladder.
  check("pluck ladder: a major pentatonic from the root to its octave, six steps (0 2 4 7 9 12 semitones)", TICK_LADDER.join() === "0,2,4,7,9,12" && TICK_RUN_MS === 90_000);
  let run = tickStepOf(null, 1_000_000);
  const steps = [run.step];
  for (let i = 1; i <= 8; i++) {
    run = tickStepOf(run, 1_000_000 + i * 30_000);
    steps.push(run.step);
  }
  check("pluck ladder: each tick within the run climbs one step, then holds at the top (max 6 steps)", steps.join() === "0,1,2,3,4,5,5,5,5", steps.join());
  const t0 = { at: 5_000_000, step: 4 };
  check(
    "pluck ladder: within 90 s of the last tick it climbs (90 s exactly included); a longer gap, or a clock that went back, starts again at the root",
    tickStepOf(t0, t0.at + 90_000).step === 5 && tickStepOf(t0, t0.at + 90_001).step === 0 && tickStepOf(t0, t0.at - 1).step === 0 && tickStepOf(null, 0).step === 0
  );
  const base = TONES.mark.map(([f]) => f);
  const rungs = TICK_LADDER.map((_, i) => tonesOf("mark", i)[0][0]);
  check(
    "pluck ladder: every partial of the pluck moves up together by the step's semitones; the top rung is the octave; a step outside the ladder clamps",
    TICK_LADDER.every((st, i) => tonesOf("mark", i).every(([f], j) => Math.abs(f - base[j] * 2 ** (st / 12)) < 1e-9)) &&
      Math.abs(rungs[5] - 2 * rungs[0]) < 1e-9 &&
      rungs.every((f, i) => i === 0 || f > rungs[i - 1]) &&
      tonesOf("mark", 99)[0][0] === rungs[5] &&
      tonesOf("mark", -3)[0][0] === rungs[0] &&
      tonesOf("mark", Number.NaN)[0][0] === rungs[0],
    rungs.map((f) => f.toFixed(1)).join(" ")
  );
  check(
    "pluck: a soft sine pluck (E5 and a quieter, shorter octave partial; a 5 ms attack), and a tick climbs while every other mark plucks the root",
    Math.round(TONES.mark[0][0]) === 659 &&
      Math.abs(TONES.mark[1][0] - 2 * TONES.mark[0][0]) < 0.1 &&
      (TONES.mark[1][3] ?? 1) < (TONES.mark[0][3] ?? 0) &&
      TONES.mark[1][2] < TONES.mark[0][2] &&
      TONES.mark[0][2] <= 0.25 &&
      PLUCK_ATTACK === 0.005 &&
      /let step = 0;\s*if \(o\.kind === "tick"\) \{\s*tickRun = tickStepOf\(tickRun, Date\.now\(\)\);\s*step = tickRun\.step;\s*\}\s*sound\(crit \? "crit" : "mark", step\);/.test(celebrateSrc) &&
      /o\.type = "sine";/.test(celebrateSrc)
  );
  const partials = (Object.keys(TONES) as (keyof typeof TONES)[]).flatMap((k) => TONES[k]);
  const pluckSum = TONES.mark.reduce((s, p) => s + (p[3] ?? SOUND_GAIN), 0);
  check(
    "sound stays soft: no partial peaks above SOUND_GAIN_MAX (0.05), the pluck's partials together stay under it, and sound() clamps every peak",
    SOUND_GAIN_MAX <= 0.05 && SOUND_GAIN <= SOUND_GAIN_MAX && partials.every((p) => (p[3] ?? SOUND_GAIN) <= SOUND_GAIN_MAX) && pluckSum <= SOUND_GAIN_MAX &&
      /g\.gain\.linearRampToValueAtTime\(Math\.min\(gain \?\? SOUND_GAIN, SOUND_GAIN_MAX\), t \+ d \+ attack\);/.test(celebrateSrc),
    pluckSum.toFixed(3)
  );
  check(
    "crit: its gold tone is unchanged (1976 Hz, 90 ms, one partial) and never moves with the ladder",
    TONES.crit.length === 1 && TONES.crit[0][0] === 1976 && TONES.crit[0][1] === 0 && TONES.crit[0][2] === 0.09 && tonesOf("crit", 5) === TONES.crit
  );
  check(
    "haptics: a crisp 10 ms tick; a lane finished or the board cleared is the chime's [12, 40, 18]; the crit's [8, 40, 8] unchanged",
    HAPTICS.mark === 10 && JSON.stringify(HAPTICS.chime) === "[12,40,18]" && JSON.stringify(HAPTICS.crit) === "[8,40,8]" && KIND_TIER["lane-kept"] === 1 && KIND_TIER["board-clear"] === 1
  );
}

(async () => {
  await persistence();
  queue();
  input();
  life();
  await duty();
  momentum();
  await classNames();
  await channel();
  shellChunk();
  staging();
  feedback();
  console.log(`\ncelebration-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
