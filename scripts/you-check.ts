/**
 * L4 (You, Skills, art) checks. Pure: no database, no network, no server.
 *
 *   npx tsx scripts/you-check.ts
 *
 * Covers: the ladder describes the gate exactly (ready ⇔ no blockers), the
 * coin percentage never claims 100 while anything is unmet, rank order and
 * totals, the unlock Ascension is honest, deterministic and plays once when
 * L3's detector returns its twin, the Cataclysm is first-of-depth only, the
 * sheet arithmetic agrees with the shell, the legacy URLs redirect (308,
 * query kept), and the art CSS keeps the layer order and the motion rule.
 *
 * Fix pass F4 adds: the loadout slots are square (.lo-slot, no clash with the
 * legacy 46 px .slot), radar and track-chart labels are HTML (12 px at every
 * width, never scaled SVG text), Moments are dated in the life zone, the
 * unlock presents its Ascension through L3's stage with the tapped coin,
 * action errors use the kit's .t-error (never --owed), no milestone codes in
 * copy, and every lane stylesheet animates only transform, opacity and
 * stroke-dashoffset, gates every loop on --ambient-play, and names no class
 * that Tailwind also emits as a utility.
 *
 * Life on the sheet (§4d–§4k): the character level agrees with the shell
 * with tracks too, a life row is named as the top-three source with its
 * exact share ('from Life · Body +2.8'), the ghost moves only by a life
 * row's level change, the Status card (blueprint P1, which replaced the Life
 * tracks card) renders its five attributes once life counts and Intellect
 * alone before, each at its track's or Knowledge's own level, the goal ladder's copy (stated payout, preview, carried, closed),
 * habits by rung, the life note guards storage, the kept-weeks cells are
 * named by week, the track lines draw 2–12 points, the figure and date
 * labels, the first judged week, and (§8) the rules card types no number
 * by hand.
 *
 * Roadmap, lane Y (§9; roadmap.md F16 seams 9, 12, 13 and 18): the Aim card
 * joins the sheet's one wave on /you, under the hero, with no Suspense, and a
 * failed load renders the sheet without it (the page's own guard, run here);
 * the dismissed prompt is read from its cookie; the fallback week quest
 * freeze runs in the page's after() only when the week is unfrozen; the goal
 * ladder's roadmap lines (chip, 'measured 09:12', 'pays nothing · …', the
 * reset note); the Aim card fixtures on /dev/style/art/you; and the rules
 * page's Roadmap section (no number typed by hand, week quests never a bare
 * "quest", Proficiency and the Aim rank kept apart from mastery and pay).
 * The fix round adds: /you passes the card its life day (todayKey(now)); the
 * ladder's "measured …" matches the Aim card's word for word, and a goal
 * replaced by its Start again copy shows that note; every fixture fact is
 * possible today, each fixture's rank is read from its places
 * (maxScheduledPositionsOf), ACCEPTED holds only before any milestone was
 * carried, draftItems counts the next milestone's undecided rows, a
 * started milestone shows its goal's due day, a paid lineage states 0 with
 * its day; the fixtures page renders (the real AimCard, inside
 * FixtureRoadmapProvider); and the rules page's new sentences are held to
 * the helpers that apply them (countsTowardDraftCap, milestoneDueDayOf,
 * isSupersededRow, maxScheduledPositionsOf, proficiencyOf's shares).
 * Fix round 2 adds: the ladder's "measured …" is Today's own rule
 * (today-board measuredLabelOf), equal to the Aim card's across a year too;
 * draftItems is draftNeedsOf over real draft rows (never a syllabus topic,
 * a row the user wrote or a removed row); every card
 * after acceptance carries acceptedDay, and the ACCEPTED caption claims the
 * acceptance only for that day's reading (accepted vs accepted-later, and a
 * live-shaped view without acceptedDay); a Gemini title's numbers are
 * struck on the card with the spans R3's withLabelChecks derives.
 * Roadmap revision 4 (roadmap-rev4.md; lane Y) adds: /you derives the empty
 * card's prompt with aimPromptOf (the cookie and the stored switch), its seed
 * with longGoalSeedOf over s.goals and its last aim from the view, in the one
 * Promise.all (F-R4-1); the Aim card fixtures' seven empty states and three
 * closed aims, every fact possible today, the depth plan's ranks by stage and
 * its top by topRankIndexOfDepth (F-R4-1, F-R4-2), and their render once R5's
 * card lands (WAIT until then); the rules page's rev-4 cards (the depth in
 * five measurable terms, clean entry, the cards that count, the long-gap
 * policy, the priors, keep the depth and move the date, stage ranks and
 * Paragon, practice by stage, the invitation), read from the code; Settings'
 * "Aim suggestions" switch (its page read, the legacy cookie, a pure render
 * of SettingsView, the fixtures' recorder; F-R4-5); and the carry-overs: the
 * library's level filter at LEVEL_FILTER_MAX, and the reset's roadmap counts.
 * The rev-4 fix round adds: the LATER line after a reached aim offers "Set
 * your next aim" (the spec's copy), not "Set an aim"; lane 0's HIDDEN (a
 * 'hide:' cookie: the line's × quiets /you for 4 weeks, Settings still reads
 * on) and OFF with a last aim, as fixtures whose boxes never suggest an aim,
 * carry no tour target and keep the last aim's Aim rank; the tallest ASK
 * with an empty box (a long goal and a last aim) for the 410 px audit; and
 * the rules page held to lane 0's fix-round definitions: clean entry is
 * isRetryEntry's rule, a first part at the depth gives the stage before's
 * Aim rank (rankIndexForStage with the depth), the writing spare is printed
 * from WRITE_MARGIN, and the LATER line's × hides it (waiting on R4 and R5
 * until both land).
 * Fix round 2 of revision 4 adds: nothing waits any more (every lane this
 * reads has landed, so each former WAIT is a FAIL, the seed hiding while
 * the box holds text included, with seedShown's goldens); the plan made
 * before revision 4 on /you (lane 0's legacyView: open, drafted and closed
 * fixtures as R4 sends them, the hidden-wording line, and Start again's
 * handoff carrying the old plan's Domains); the rules page's clean-entry
 * window (retryReadDaysOf, 184 days at level 12, tight against the latest
 * retry entry) and its ward residual; and each "Not now" read from the code
 * that writes it (You snoozes, the line's × and Today's × hide, capture's
 * "Make it an aim" offers only on ASK), so the rules page and the Settings
 * note name exactly what the switch and the snoozes quiet.
 * It imports roadmap modules, so scripts/_no-model.ts comes first.
 */
import "./_no-model";
import { elementWhere, mountHooks, onDevice } from "./_hooks";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ATTRIBUTES, type AttributeScores } from "../src/lib/attributes";
import { honestyProblem, type CelebrationEvent } from "../src/lib/celebration-types";
import { UNREACHABLE, reach } from "../src/lib/reach";
import { isFormOf, isText, readKept, writeKept, type DraftStorage } from "../src/components/home/useKeptDraft";
import { NEUTRAL_MODIFIERS, unlockBlockers } from "../src/lib/skill-gates";
import { SKILL_POOL, getSkill, type Skill } from "../src/lib/skill-pool";
import { depthOf } from "../src/lib/skill-form";
import { RANK_MATERIAL as VISUALS_RANK_MATERIAL } from "../src/lib/skill-visuals";
import { RANK_MATERIAL } from "../src/lib/materials";
import { REVIEW_STATUS_COLORS, CHART_THEME, seriesDash, fieldColor } from "../src/lib/palette";
import {
  EFFECTS_GROUP,
  WEEK_REVIEW_NOTICE_ID,
  YESTERDAY_MUSTS_NOTICE_ID,
  askCount,
  asksFromNotices,
} from "../src/components/shell/shell-types";
import { askSectionsOf, inPlaceEventOf } from "../src/components/shell/AsksSheet";
import { RECORD_YESTERDAY_EVENT, RECORD_YESTERDAY_HREF } from "../src/lib/shortcuts";
import { owedNotice, weekReviewNotice, yesterdayMustsNotice } from "../src/lib/rituals";
import {
  LADDER_RANKS,
  buildLadder,
  defaultPath,
  nodeState,
  opensAfter,
  pathSummary,
  readyEmblems,
  requirementsOf,
  skillsOnPath,
  unlockPercent,
  type LadderContext,
} from "../src/components/skills/ladder";
import { buildUnlockEvent, firstOfDepth, mergeUnlockEvents, unlockDedupeKey } from "../src/components/skills/unlock-event";
import {
  LIFE_NOTE_DAYS,
  RADAR_VIEWBOX,
  characterRaw,
  firstWeekJudgement,
  ghostScores,
  knowledgeLine,
  knowledgeRow,
  lifeCompositions,
  lifeNoteDue,
  longDayLabel,
  mainSource,
  mainSourceOf,
  mpFigure,
  niceMax,
  pendingWeek,
  polygonPoints,
  radarLayout,
  radarPercent,
  shortDayLabel,
  sourceLabel,
  titleDistance,
  topAttributes,
  weekdayDayLabel,
  type FieldComposition,
} from "../src/components/home/sheet-math";
import { characterRaw as characterRawOf } from "../src/lib/character";
import { levelOf, levelsAt } from "../src/lib/level";
import { KeptWeeks, endLabelTops, keptCellLabel, trackLinesGeometry } from "../src/components/home/TrackCharts";
import { StatusPanel, statusLineOf, statusSeenKey } from "../src/components/home/StatusPanel";
import { STATUS_ASIDE, STATUS_KEYS, STATUS_TITLE, statusPanelOf } from "../src/lib/status-panel";
import { AttributeRadar, MasteryCard, TRAITS_TITLE } from "../src/components/home/SheetSections";
import { fullDayAsks, fullNoteOf, idleRingsOf, type DayCardsView } from "../src/components/home/day-cards";
import { fullDayOf, type FullDayInput } from "../src/lib/full-day";
import { MonthDoneCard } from "../src/components/task-style/MonthDoneCard";
import { isMissingCheckTable } from "../src/lib/growth-server";
// Blueprint P28 (D24b): the Traits card's line while an attribute is below 100% condition.
import { traitsConditionLineOf } from "../src/lib/skill-decay";
import { CharacterHero, YouPurse } from "../src/components/home/CharacterHero";
import { YouDays } from "../src/components/home/YouDays";
import { YouOffers } from "../src/components/home/YouOffers";
import { GIFTS, PERK_OFFERS, daysOf } from "../src/app/dev/style/reward/fixtures";
import { LegacyCapitalLine, legacyCapitalLineOf } from "../src/components/home/LegacyCapital";
import { fixtures as celebrateFixtures, fixtureMoments } from "../src/app/dev/style/celebrate/fixtures";
import { GoalLadder, ladderRows, goalRowCopy, measuredLabel, roadmapEntryOf, roadmapRowCopy, rungsLine } from "../src/components/home/GoalLadder";
import { GoalNow } from "../src/components/home/GoalNow";
import type { MainGoal, MainGoalView } from "../src/lib/goal-view";
import { LIFE_NOTE_KEY, readNoteDismissed, writeNoteDismissed } from "../src/components/home/LifeNote";
import { goalPercent, statedPayoutCopy, statedPayoutLine, type GoalLadderItem, type GoalPayout, type RoadmapGoalEntry } from "../src/lib/goals";
import { GOAL_RULES } from "../src/lib/life-economy";
import type { LifeTrackRow } from "../src/lib/life-tracks";
import { momentMeta, momentMonths } from "../src/app/you/_lib/moments";
import Module from "node:module";
import { needOf, smallStart } from "../src/lib/days";
import { addDays, dayKeyOf, dayStartOf, daysBetween, todayKey, weekStartKeyOf, zonedToInstant, type DayKey } from "../src/lib/life-day";
import { MIN_PRACTICE, practiceMinutesOf } from "../src/lib/goal-day";
import { growthOf, growthSpanOf, hoursLabel, NOTHING_YET, type GrowthFacts, type GrowthTick, type GrowthView } from "../src/lib/growth";
import { DELETED_IMPORT_KIND, isExerciseKind } from "../src/lib/exercise";
import { GrowthLines } from "../src/components/task-style/GrowthLines";
import {
  AIM_MAX,
  AIM_PROMPT_COOKIE,
  AIM_RANKS,
  LEVEL_WEIGHT,
  PROFICIENCY_WEIGHTS,
  RANK_NEW_DAYS,
  RANK_TOP,
  REACH_CONFIRM_DAYS,
  RETRY_ENTRY_DAYS,
  WRITE_MARGIN,
  ROADMAP_GEMINI_LIVE,
  ROADMAP_WRITES_OFF,
  SPAN_MAX_DAYS,
  SPAN_MIN_DAYS,
  STAGE_KEYS,
  STAGE_LEVEL,
  TOP_LEVEL,
  aimRankName,
  rankIndexForStage,
  countsTowardDraftCap,
  draftNeedsOf,
  type AimCardView,
  type MilestoneDraft,
  type PositionRow,
  isAcceptanceReading,
  isLegacyRoadmap,
  isRetryEntry,
  isSupersededRow,
  maxScheduledPositionsOf,
  milestoneDueDayOf,
  positionCountOf,
  retryReadDaysOf,
  topRankIndexOf,
  topRankIndexOfDepth,
} from "../src/lib/roadmap-types";
import { AIM_DONE_SHOW_DAYS, AIM_INVITE_SINCE, AIM_LATER_DAYS, aimPromptOf, hideCookieValue, laterCookieValue } from "../src/lib/roadmap-invite";
import { offersAim } from "../src/components/capture/aim-capture";
import { TYPE_NAME } from "../src/components/library/library-model";
import { proficiencyOf } from "../src/lib/roadmap-proficiency";
import { withLabelChecks } from "../src/lib/roadmap-validate";
import { measuredLabel as aimMeasuredLabel } from "../src/components/roadmap/roadmap-copy";
import { measuredLabelOf as todayMeasuredLabel } from "../src/lib/today-board";
import {
  BODY_ROWS,
  DRAFT_NEXT,
  MILESTONE2_DUE,
  REPLAN_NEXT,
  TITLE_WITH_NUMBER,
  TRADING_LABEL_BASE,
  UNSENT_AIM,
  aimCardFixtures,
  buildAimFixture,
  tradingRows,
} from "../src/app/dev/style/art/you/aim-fixtures";
import ts from "typescript";

/** The spec's pack golden (F-R4-12): its stages [L6, L8, L10, L11, L12] give Aim ranks [2, 3, 4, 4, 5]. */
const PACK_STAGE_RANKS = [2, 3, 4, 4, 5];

/**
 * Capture's "Make it an aim" (lane C's aim-capture offersAim) as the copy on
 * Settings and the rules page must describe it (fix round 2): true when it
 * offers a long goal only while aimPromptOf reads ASK, so Not now (LATER),
 * the line's × or Today's Not now (HIDDEN) and the stored no (OFF) all quiet
 * it. Called loosely, since its arity is lane C's.
 */
function captureQuietedByPrompt(): boolean {
  const offer = offersAim as unknown as (parsed: unknown, aim: unknown, prompt: unknown) => boolean;
  const long = { mode: "GOAL", horizon: "LONG", title: "Hold a conversation in Japanese" };
  try {
    // No goal open, the one seat free (aim-capture's CaptureAim since revision 5: {open, seatsFree, drafts}).
    const none = { open: 0, seatsFree: 1, drafts: 0 };
    return offer(long, none, "ASK") === true && (["LATER", "HIDDEN", "OFF"] as const).every((p) => offer(long, none, p) === false);
  } catch {
    return false;
  }
}

const ROOT = join(__dirname, "..");
let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else fails.push(detail ? `${name} — ${detail}` : name);
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
/** A known difference another lane owns, printed and never failing. */
const notes: string[] = [];
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

// A deterministic LCG for fixtures (never Math.random in a check either).
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function scoresOf(v: (a: string, i: number) => number): AttributeScores {
  const out = {} as AttributeScores;
  ATTRIBUTES.forEach((a, i) => (out[a] = v(a, i)));
  return out;
}

// ── 1. The ladder describes the gate exactly ────────────────────────────────
{
  const rnd = lcg(7);
  let compared = 0;
  let mismatch = "";
  for (let trial = 0; trial < 6; trial++) {
    const scores = scoresOf(() => Math.round(rnd() * 400) / 10);
    const owned = SKILL_POOL.filter(() => rnd() < 0.18).map((s) => s.code);
    const ctx: LadderContext = {
      scores,
      ownedCodes: owned,
      balance: Math.round(rnd() * 3000),
      modifiers: { resonancePercent: trial % 2 ? 10 : 0, attributePenaltyPercent: trial === 3 ? 8 : 0 },
    };
    for (const skill of SKILL_POOL) {
      const blockers = unlockBlockers(skill, scores, owned, ctx.balance, ctx.modifiers);
      const state = nodeState(skill, ctx);
      const reqs = requirementsOf(skill, ctx);
      const isOwned = owned.includes(skill.code);
      const expect = isOwned ? "owned" : blockers.length === 0 ? "ready" : "locked";
      compared++;
      if (state !== expect && !mismatch) mismatch = `${skill.code}: ${state} vs ${expect}`;
      if (!isOwned) {
        const unmet = reqs.filter((r) => !r.met).length;
        const gateUnmet = blockers.filter((b) => b.reason !== "PREREQUISITE").length + (blockers.some((b) => b.reason === "PREREQUISITE") ? 1 : 0);
        if (unmet !== gateUnmet && !mismatch) mismatch = `${skill.code}: ${unmet} unmet rows vs ${gateUnmet} blocker groups`;
        const pct = unlockPercent(reqs);
        if ((state === "ready") !== (pct === 100) && !mismatch) mismatch = `${skill.code}: ${pct}% but ${state}`;
        if ((pct < 0 || pct > 100) && !mismatch) mismatch = `${skill.code}: ${pct}% out of range`;
      }
    }
  }
  check(`ladder: nodeState ⇔ unlockBlockers, unmet rows ⇔ blockers, 100% ⇔ ready (${compared} cases)`, mismatch === "", mismatch);
  check("ladder: unlockPercent never reads 100 while anything is unmet", unlockPercent([{ key: "a", kind: "mastery", label: "", subject: "", have: 999.9, need: 1000, met: false }]) === 99);
  check("ladder: unlockPercent is 100 with no requirements", unlockPercent([]) === 100);
}

// ── 2. Rank order, totals, ordering, summaries ──────────────────────────────
{
  const ctx: LadderContext = { scores: scoresOf(() => 30), ownedCodes: [], balance: 5000, modifiers: NEUTRAL_MODIFIERS };
  let ok = true;
  let detail = "";
  const fail = (why: string) => {
    ok = false;
    detail ||= why;
  };
  for (const a of ATTRIBUTES) {
    const ranks = buildLadder(a, ctx);
    const order = ranks.map((r) => LADDER_RANKS.indexOf(r.rank));
    if (order.some((v, i) => i > 0 && v <= order[i - 1])) fail(`${a}: rank order ${order}`);
    const total = ranks.reduce((s, r) => s + r.total, 0);
    if (total !== skillsOnPath(a).length) fail(`${a}: ${total} vs ${skillsOnPath(a).length}`);
    for (const r of ranks) {
      if (r.material !== RANK_MATERIAL[r.rank]) fail(`${a} ${r.rank} material`);
      const states = r.nodes.map((n) => n.state);
      const firstLocked = states.indexOf("locked");
      const lastReady = states.lastIndexOf("ready");
      if (firstLocked >= 0 && lastReady > firstLocked) fail(`${a} ${r.rank}: ready after locked`);
    }
  }
  check("ladder: Ultimate → Pure, totals equal the path, ready before locked, rank materials", ok, detail);

  const summary = pathSummary(ctx);
  const sumTotals = ATTRIBUTES.reduce((s, a) => s + summary[a].total, 0);
  const expected = SKILL_POOL.reduce((s, k) => s + k.attributes.length, 0);
  check("summary: per-path totals count every skill once per attribute", sumTotals === expected, `${sumTotals} vs ${expected}`);
  const readyCount = readyEmblems(ctx).length;
  const readyByPath = new Set(ATTRIBUTES.flatMap((a) => (summary[a].ready > 0 ? [a] : [])));
  check("summary: something is ready with a generous fixture", readyCount > 0 && readyByPath.size > 0);
  const best = defaultPath(ctx, summary);
  check("defaultPath: the path with the most ready", ATTRIBUTES.every((a) => summary[a].ready <= summary[best].ready));
  const deep = readyEmblems(ctx).map(depthOf);
  check("readyEmblems: deepest first", deep.every((d, i) => i === 0 || d <= deep[i - 1]));
  check("skill-visuals re-exports RANK_MATERIAL from materials", VISUALS_RANK_MATERIAL === RANK_MATERIAL);
}

// ── 3. The unlock Ascension ─────────────────────────────────────────────────
{
  const apex = SKILL_POOL.find((s) => s.rank === "APEX")!;
  const ctx: LadderContext = { scores: scoresOf(() => 999), ownedCodes: apex.prerequisites, balance: apex.masteryCost + 146, modifiers: NEUTRAL_MODIFIERS };
  const input = {
    skill: apex,
    balanceBefore: ctx.balance,
    balanceAfter: 146,
    ownedBefore: ctx.ownedCodes.length,
    poolSize: SKILL_POOL.length,
    requirements: requirementsOf(apex, ctx),
    opens: opensAfter(apex, ctx.ownedCodes),
  };
  const ev = buildUnlockEvent(input);
  const again = buildUnlockEvent(input);
  check("unlock: honest (exact number and a cause)", honestyProblem(ev) === null, honestyProblem(ev) ?? "");
  check("unlock: tier 3 emblem-unlock keyed unlock:<code>", ev.tier === 3 && ev.kind === "emblem-unlock" && ev.dedupeKey === unlockDedupeKey(apex.code) && ev.id === ev.dedupeKey);
  check("unlock: the amount is exactly the cost, as a debit", ev.facts.amounts?.[0]?.kind === "mp" && ev.facts.amounts?.[0]?.value === -apex.masteryCost);
  check("unlock: the cost line states what is left", Boolean(ev.facts.cost?.includes("146 left")));
  check("unlock: What moved states the balance before → after", ev.what.some((w) => w.label === "Mastery points" && w.value.endsWith("→ 146")));
  check("unlock: the art names the emblem and its depth", ev.facts.art?.type === "emblem" && ev.facts.art.code === apex.code && ev.facts.art.depth === depthOf(apex));
  check("unlock: deterministic (same input, same event)", JSON.stringify(ev) === JSON.stringify(again));
  check("unlock: the cause names the met gate", Boolean(ev.facts.cause?.startsWith("Unlocked because")));

  // First-of-depth: only the first emblem owned at 13, 14 or 15 plays the Cataclysm.
  const otherApex = SKILL_POOL.find((s) => s.rank === "APEX" && s.code !== apex.code)!;
  const shallow = SKILL_POOL.find((s) => depthOf(s) < 13)!;
  check("cataclysm: the first Apex plays it", firstOfDepth(apex, []));
  check("cataclysm: a second Apex does not", !firstOfDepth(apex, [otherApex.code]));
  check("cataclysm: never below depth 13", !firstOfDepth(shallow, []));

  // One unlock plays once: L3's twin (by dedupeKey, or a first-ultimate naming the same emblem).
  const twin: CelebrationEvent = { ...ev, id: "row-1", facts: { ...ev.facts, grants: ["Your title is now Ascendant"] }, what: [{ label: "Title", value: "Adept → Ascendant" }] };
  const title: CelebrationEvent = { id: "row-2", tier: 3, kind: "title", facts: { eyebrow: "Title", title: "Scholar", numeral: { from: 20, to: 21 }, cause: "x" }, what: [] };
  const merged = mergeUnlockEvents(ev, [twin, title]);
  check("merge: the twin collapses into one event with the server id", merged.length === 2 && merged[0].id === "row-1" && merged[1].id === "row-2");
  check("merge: local facts win, the twin's extra grants and rows are kept", merged[0].facts.cost === ev.facts.cost && (merged[0].facts.grants ?? []).includes("Your title is now Ascendant") && merged[0].what.some((w) => w.label === "Title"));
  const firstUlt: CelebrationEvent = { id: "row-3", tier: 3, kind: "first-ultimate", dedupeKey: "first-ultimate", facts: { eyebrow: "E", title: apex.name, kicker: "Your first Ultimate", art: ev.facts.art, numeral: { from: null, to: 1 } }, what: [] };
  const m2 = mergeUnlockEvents(ev, [firstUlt]);
  check("merge: a first-ultimate naming the same emblem is the twin", m2.length === 1 && m2[0].id === "row-3" && m2[0].kind === "first-ultimate" && m2[0].facts.kicker === "Your first Ultimate");
  check("merge: no twin → the local event leads, nothing dropped", mergeUnlockEvents(ev, [title]).length === 2);
}

// ── 4. The sheet's arithmetic ───────────────────────────────────────────────
{
  let prev = -1;
  let prevCurrent = "";
  let mono = true;
  for (let r = 0; r <= 100; r += 0.25) {
    const d = titleDistance(r);
    if (d.fraction < 0 || d.fraction > 1) mono = false;
    if (d.current === prevCurrent && d.fraction + 1e-12 < prev) mono = false;
    prev = d.fraction;
    prevCurrent = d.current;
  }
  check("sheet: distance to the next title stays in 0..1 and never drops within a band", mono);
  check("sheet: transcendent has no next title", titleDistance(40, true).next === null);

  const now = [{ name: "A", level: 10 }, { name: "B", level: 4 }];
  check("knowledge: no week-old snapshot → no gain claimed", knowledgeRow(now, []).gained === null);
  const same = knowledgeRow(now, now);
  check("knowledge: unchanged week → zero gain, nobody grew", same.gained === 0 && same.grewMost === null && same.banked === same.now);
  const grew = knowledgeRow(now, [{ name: "A", level: 9.5 }, { name: "B", level: 4 }]);
  check("knowledge: a grown Field is named", grew.grewMost === "A" && (grew.gained ?? 0) > 0);

  const scores = scoresOf((_, i) => i * 10);
  const comps = [{ name: "A", level: 10, composition: Object.fromEntries(ATTRIBUTES.map((a, i) => [a, i === 0 ? 100 : 0])) as never }];
  check("ghost: null without a snapshot", ghostScores(scores, comps, []) === null);
  const g = ghostScores(scores, comps, [{ name: "A", level: 10 }]);
  check("ghost: unchanged Field levels → the ghost equals today", g !== null && ATTRIBUTES.every((a) => g[a] === scores[a]));
  const g2 = ghostScores(scores, comps, [{ name: "A", level: 5 }]);
  check("ghost: scales the attribute its Field feeds, never above today", g2 !== null && g2[ATTRIBUTES[0]] === scores[ATTRIBUTES[0]] * 0.5 && ATTRIBUTES.every((a) => g2[a] <= scores[a]));
  // A Field row's level is its breadth (13 for Domains 5, 5, 5, 5); the snapshot holds its depth-first Field level (9).
  const breadthComps = [{ ...comps[0], level: 13, fieldLevel: 9 }];
  const g3 = ghostScores(scores, breadthComps, [{ name: "A", level: 9 }]);
  const g4 = ghostScores(scores, breadthComps, [{ name: "A", level: 4.5 }]);
  check(
    "ghost: a Field's week-old level is read in breadth units (breadthAsOf), so an unmoved Field ghosts at today and a halved one at half",
    g3 !== null && ATTRIBUTES.every((a) => g3[a] === scores[a]) && g4 !== null && g4[ATTRIBUTES[0]] === scores[ATTRIBUTES[0]] * 0.5
  );

  const axes = ATTRIBUTES.map((a, i) => ({ attribute: a, label: a, value: i * 7, sides: 3 + (i % 5), hue: "#fff" }));
  const layout = radarLayout(axes, null);
  check("radar: 13 markers, labels, 4 rings, no ghost without data", layout.markers.length === 13 && layout.labels.length === 13 && layout.rings.length === 4 && layout.ghost === null);
  check("radar: exactly one lead label (the top attribute)", layout.labels.filter((l) => l.lead).length === 1);
  check("radar: niceMax is a round ceiling ≥ the max", niceMax([412, 388]) === 500 && niceMax([0]) === 1 && niceMax([9.5]) === 10);
  check("radar: polygon glyphs clamp to 3..8 sides", polygonPoints(2, 0, 0, 1).split(" ").length === 3 && polygonPoints(12, 0, 0, 1).split(" ").length === 8);
  const top = topAttributes(scores, null, () => "Stats");
  check("top three: highest first, the first is said to be the strongest", top.length === 3 && top[0].value >= top[1].value && top[0].note === "your strongest" && top[1].note === "from Stats");

  // Radar labels are HTML placed by percentage over the scaled SVG (12 px at any width).
  const corners = [radarPercent(RADAR_VIEWBOX.x, RADAR_VIEWBOX.y), radarPercent(RADAR_VIEWBOX.x + RADAR_VIEWBOX.w, RADAR_VIEWBOX.y + RADAR_VIEWBOX.h), radarPercent(0, 0)];
  check("radar labels: viewBox corners map to 0% / 100%, the centre to 50%", corners[0].left === 0 && corners[0].top === 0 && corners[1].left === 100 && corners[1].top === 100 && corners[2].left === 50 && corners[2].top === 50);
  const inBox = layout.labels.every((l) => l.left >= 0 && l.left <= 100 && l.top >= 0 && l.top <= 100);
  const sided = layout.labels.every((l) => (l.anchor === "start" ? l.left > 50 : l.anchor === "end" ? l.left < 50 : Math.abs(l.left - 50) < 3));
  check("radar labels: every anchor inside the plot box, start on the right, end on the left", inBox && sided);

  // Blueprint P2 (D6): the 13 are Traits (the radar's heading, its image's name and its empty line); the five Status axes
  // took the word Attributes. The aside still counts the 13 and names where they come from.
  const radarHtml = (life: { launched: boolean; contributes: boolean }, t = top) => renderToStaticMarkup(createElement(AttributeRadar, { radar: layout, hasGhost: false, top: t, life }));
  const traitsOn = radarHtml({ launched: true, contributes: true });
  const traitsOff = radarHtml({ launched: false, contributes: false }, []);
  check(
    "traits (P2): the radar is headed Traits, aside 'from what you study and do' (or 'from what you study'), never Attributes",
    TRAITS_TITLE === "Traits" &&
      /<h2[^>]*>Traits<\/h2>/.test(traitsOn) &&
      traitsOn.includes(">from what you study and do<") &&
      traitsOff.includes(">from what you study<") &&
      !/Attribute/.test(traitsOn + traitsOff)
  );
  check(
    "traits (P2): the plot is named 'Trait radar'; with nothing yet it says how the first one comes; a legend only with last week's shape to tell apart",
    /aria-label="Trait radar\. Top three: /.test(traitsOn) && traitsOff.includes("Review a card and your first trait appears.") && radarHtml({ launched: true, contributes: false }, []).includes("Traits grow from what you study and do.") && !traitsOn.includes("rlegend") && renderToStaticMarkup(createElement(AttributeRadar, { radar: layout, hasGhost: true, top })).includes("- - - 7 days ago")
  );
  // Blueprint P28 (D24b): the radar reads the traits at condition, so while an attribute is below 100% one quiet line
  // says so inside the card; while condition decay is off (no conditions, so no line) the card is exactly as before.
  const at100 = { condition: 1, idleDays: 0 };
  const condLine = traitsConditionLineOf({ VITALITY: { condition: 0.7, idleDays: 21 }, INTELLECT: at100, CRAFT: at100, DUTY: at100, CARE: at100 });
  const traitsCond = renderToStaticMarkup(createElement(AttributeRadar, { radar: layout, hasGhost: false, top, life: { launched: true, contributes: true }, conditionLine: condLine }));
  check(
    "traits (P28): while an attribute is below 100% the card says the radar reads at condition ('Read at condition: Body 70% · a Body tick restores it'); absent while off, and at 100%",
    condLine === "Read at condition: Body 70% · a Body tick restores it" &&
      traitsCond.includes(`<p class="t-meta status-cond radar-cond">${condLine}</p>`) &&
      traitsCond.replace(/<p class="t-meta status-cond radar-cond">[^<]*<\/p>/, "") === traitsOn &&
      !traitsOn.includes("radar-cond") &&
      traitsConditionLineOf(null) === null &&
      traitsConditionLineOf({ VITALITY: at100, INTELLECT: at100, CRAFT: at100, DUTY: at100, CARE: at100 }) === null &&
      /\{\.\.\.\(traitsLine \? \{ conditionLine: traitsLine \} : \{\}\)\}/.test(read("src/app/you/page.tsx")),
    traitsCond.slice(0, 200)
  );
}

// ── 4b. Track-chart end labels never print on top of each other ───────────
{
  const ys = [31.7, 66.7, 90, 101.7, 178, 175];
  const tops = endLabelTops(ys);
  const order = ys.map((y, i) => i).sort((a, b) => ys[a] - ys[b] || a - b);
  let spaced = true;
  for (let k = 1; k < order.length; k++) if (tops[order[k]] - tops[order[k - 1]] < 18 - 1e-9) spaced = false;
  check("track labels: at least 18 units apart, order kept", spaced && tops.length === ys.length);
  check("track labels: kept inside the plot", tops.every((t) => t >= 9 && t <= 180 - 9));
  check("track labels: far-apart labels do not move", JSON.stringify(endLabelTops([20, 80, 140])) === JSON.stringify([20, 80, 140]));
}

// ── 4c. Moments are dated in the life zone, not the host's ─────────────────
{
  // 07:30 on 1 Oct in Sydney is still 30 Sep in UTC.
  const ev = { id: "m1", tier: 3 as const, kind: "emblem-unlock" as const, facts: { eyebrow: "Emblem", title: "X", kicker: "Ascension", cost: "Spent 10 MP · 5 left" }, what: [], createdAt: "2026-09-30T21:30:00.000Z" };
  const older = { ...ev, id: "m0", createdAt: "2026-09-29T10:00:00.000Z" };
  const syd = momentMonths([ev, older], "Australia/Sydney");
  check("moments: grouped by the life-zone month", syd.length === 2 && syd[0].month === "October 2026" && syd[1].month === "September 2026");
  check("moments: dated by the life-zone day", momentMeta(ev, "Australia/Sydney") === "Ascension · 1 Oct · Spent 10 MP · 5 left");
  check("moments: the zone is honoured (UTC reads 30 Sept)", momentMonths([ev], "UTC")[0].month === "September 2026" && momentMeta(ev, "UTC").includes("30 Sept"));
  check("moments: undated rows group together", momentMonths([{ ...ev, createdAt: undefined }, { ...ev, createdAt: "nope" }])[0].events.length === 2);
}

// ── 4d. Life joins the sheet's arithmetic ──────────────────────────────────
const comp = (w: Partial<Record<string, number>>) => Object.fromEntries(ATTRIBUTES.map((a) => [a, w[a] ?? 0])) as FieldComposition["composition"];
/** life-lexicon TRACK_SEED.BODY: PHYSICAL 46 / STUBBORNNESS 24 / SELF_RESPECT 20 / FAITH 10. */
const BODY_SEED = comp({ PHYSICAL: 46, STUBBORNNESS: 24, SELF_RESPECT: 20, FAITH: 10 });
{
  const levels = [8.4, 3, 12.5, 0, 1];
  // The level on the sheet, in the shell and on Now is the one of every XP (level.ts), never made of the Fields.
  check(
    "sheet: the level is the one level (loadLevel's view), and its title is read from it",
    /const \[[^\]]*\blevelView\b[^\]]*\] = await Promise\.all/.test(read("src/app/you/_lib/sheet.ts")) && /distance: titleDistance\(levelsAt\(levelView\), transcendent\)/.test(read("src/app/you/_lib/sheet.ts")) && levelOf(0).level === 0 && levelsAt(levelOf(165)) >= levelOf(165).level && levelsAt(levelOf(165)) < levelOf(165).level + 1
  );
  // Depth first (2026-10-11): each level as L^0.95, highest first, the best fully, the next half, the next a quarter …
  const fieldsOnly = characterRawOf(levels);
  const byHand = levels.map((l) => Math.pow(Math.max(0, l), 0.95)).sort((a, b) => b - a).reduce((sum, c, i) => sum + c * 0.5 ** i, 0);
  check(
    "sheet: characterRaw(levels) is character.ts's Fields-only raw (depth first), unchanged for one argument",
    characterRaw(levels) === fieldsOnly && characterRaw(levels, []) === fieldsOnly && characterRaw(levels, [0, 0, 0, 0]) === fieldsOnly && Math.abs(fieldsOnly - byHand) < 1e-12
  );
  check("sheet: tracks join the Fields in one depth-first list", Math.abs(characterRaw([4, 9, 2], [3, 1]) - (9 ** 0.95 + 4 ** 0.95 / 2 + 3 ** 0.95 / 4 + 2 ** 0.95 / 8 + 1 / 16)) < 1e-12);
  check("sheet: titleDistance and knowledgeRow floor as the character level does (floor(raw + 1e-9))", titleDistance(15 - 1e-12).current === "Practitioner" && knowledgeRow([{ name: "A", level: 1 }], []).level === 1);
  const fourFields = [{ name: "A", level: 8 }, { name: "B", level: 2 }];
  eq("knowledge: the line says what it comes from, and this week only once there is a week-old figure (how the best counts is under How levels work)", [knowledgeLine(knowledgeRow(fourFields, [])), knowledgeLine(knowledgeRow([fourFields[0]], [])), knowledgeLine(knowledgeRow([fourFields[0]], [fourFields[0]])), knowledgeLine(knowledgeRow([fourFields[0]], [{ ...fourFields[0], level: 0 }]))], ["From 2 Fields.", "From 1 Field.", "From 1 Field. No change this week.", `From 1 Field. ${fourFields[0].name} grew most this week.`]);

  // A life row is named as the top-three source with its exact share; a Field keeps its name alone.
  const field = { name: "Stats", level: 4, composition: comp({ PHYSICAL: 10, MIND: 90 }) };
  const life = lifeCompositions([{ fieldName: "Life · Body", level: 6, composition: BODY_SEED, source: "LIFE" }]);
  const sources: FieldComposition[] = [field, ...life];
  const src = mainSourceOf("PHYSICAL", sources);
  check("mainSourceOf: 'Life · Body' when the life row contributes most", src?.name === "Life · Body" && src.source === "LIFE" && Math.abs(src.value - 2.76) < 1e-9);
  check("mainSourceOf: a Field when the Field contributes most", mainSourceOf("MIND", sources)?.name === "Stats" && mainSourceOf("MIND", sources)?.source === "FIELD");
  check("mainSourceOf: null when nothing feeds the attribute", mainSourceOf("LOGIC", sources) === null && mainSource("LOGIC", sources) === null);
  check("mainSource keeps its name-only answer", mainSource("PHYSICAL", sources) === "Life · Body" && mainSource("MIND", [field]) === "Stats");
  const scores = scoresOf((a) => (a === "MIND" ? 20 : a === "PHYSICAL" ? 9 : a === "STUBBORNNESS" ? 4 : 0));
  const top = topAttributes(scores, null, (a) => sourceLabel(mainSourceOf(a, sources)));
  check("top three: a life source reads 'from Life · Body +2.8'", top[1]?.attribute === "PHYSICAL" && top[1].note === "from Life · Body +2.8", top[1]?.note ?? "");
  check("top three: a Field source keeps 'from <Field>'", sourceLabel({ name: "Stats", value: 3.2, source: "FIELD" }) === "Stats" && sourceLabel(null) === null);

  // The ghost moves only by a life row's level change.
  const now = { ...scoresOf(() => 0), MIND: 10, PHYSICAL: 1.38, STUBBORNNESS: 0.72, SELF_RESPECT: 0.6, FAITH: 0.3 };
  const rows: FieldComposition[] = [{ name: "A", level: 10, composition: comp({ MIND: 100 }) }, ...lifeCompositions([{ fieldName: "Life · Body", level: 3, composition: BODY_SEED, source: "LIFE" }])];
  const g = ghostScores(now, rows, [{ name: "A", level: 10 }, { name: "Life · Body", level: 2 }]);
  check(
    "ghost: a life row at 2 a week ago (3 now) scales only the attributes it feeds, by 2/3",
    g !== null && g.MIND === 10 && g.LOGIC === 0 && Math.abs(g.PHYSICAL - 0.92) < 1e-9 && Math.abs(g.FAITH - 0.2) < 1e-9
  );
  const g0 = ghostScores(now, rows, [{ name: "A", level: 10 }]);
  check("ghost: a life row absent a week ago reads as 0 then, Fields untouched", g0 !== null && g0.MIND === 10 && g0.PHYSICAL === 0);
  const same = ghostScores(now, rows, [{ name: "A", level: 10 }, { name: "Life · Body", level: 3 }]);
  check("ghost: unchanged life and Field levels → the ghost equals today", same !== null && ATTRIBUTES.every((a) => same[a] === now[a]));
}

// ── 4e. The Status card (blueprint P1): 5 attributes once life counts, Intellect alone before ──
// It replaced the Life tracks card (same rows, same TrackRow, same last-seen keys), so the old card's pins move here.
{
  const row = (track: LifeTrackRow["track"], name: string, extra: Partial<LifeTrackRow> = {}): LifeTrackRow => ({
    track,
    name,
    sigil: track.toLowerCase() as LifeTrackRow["sigil"],
    level: 3,
    xp: 500,
    nextXp: 784,
    cap: 5,
    atCap: false,
    keptWeeks: 9,
    keptStreak: 2,
    goalDepth: 0,
    banked: 0.3,
    now: 0.4,
    weeks: ["kept", "missed", "kept"],
    line: "500 / 784 XP · depth cap 5 · 2 more kept weeks raise it",
    edge: 0.6,
    ...extra,
  });
  const rows = [row("DUTY", "Duty", { atCap: true, now: 1, banked: 1 }), row("CRAFT", "Craft"), row("BODY", "Body"), row("CARE", "Care", { level: 0, xp: 0, banked: 0, now: 0, weeks: [] })];
  const k = knowledgeRow([{ name: "A", level: 10 }], []);
  const on = statusPanelOf({ launched: true, rows }, k).rows;
  check(
    "status: launched → Vitality (Body), Intellect (Knowledge), Craft, Duty, Care, in that order",
    on.map((r) => `${r.attribute}:${r.name}`).join(",") === "Vitality:Body,Intellect:Knowledge,Craft:Craft,Duty:Duty,Care:Care" && on.map((r) => r.key).join(",") === STATUS_KEYS.join(",")
  );
  check("status: the cap only on a capped row (atCap), never on Intellect", on.find((r) => r.key === "DUTY")?.atCap === true && on.filter((r) => r.atCap).length === 1 && on[1].cap === null);
  check("status: pips pass through, never padded; Intellect has none", on.find((r) => r.key === "CRAFT")?.weeks.length === 3 && on.find((r) => r.key === "CARE")?.weeks.length === 0 && on[1].weeks.length === 0);
  check("status: the tracks' meters fill with life XP, Intellect's with review points", on.filter((r) => r.key !== "INTELLECT").every((r) => r.unit === "xp") && on[1].unit === "pts");
  check("status: not launched → Intellect alone, rows or not", statusPanelOf({ launched: false, rows }, k).rows.length === 1 && statusPanelOf({ launched: false, rows: [] }, k).rows[0].name === "Knowledge");
  check(
    "status: the meters keep the Life tracks card's last-seen keys (you:track:<track>, you:track:knowledge), so nothing replays on the swap",
    on.map((r) => statusSeenKey(r)).join(",") === "you:track:body,you:track:knowledge,you:track:craft,you:track:duty,you:track:care" &&
      statusSeenKey(on[0], "fixture") === "fixture:track:body"
  );
  const count = (html: string) => (html.match(/class="trk-row"/g) ?? []).length;
  const htmlOn = renderToStaticMarkup(createElement(StatusPanel, { panel: statusPanelOf({ launched: true, rows }, k) }));
  const htmlOff = renderToStaticMarkup(createElement(StatusPanel, { panel: statusPanelOf({ launched: false, rows: [] }, k) }));
  check("status: a row for each of the four with something in it, the untouched one only named; 1 before life counts", count(htmlOn) === 4 && htmlOn.includes('<p class="status-rest">Care starts with its first task.</p>') && count(htmlOff) === 1 && !/class="lv">0</.test(htmlOn), `${count(htmlOn)} / ${count(htmlOff)}`);
  // Blueprint P28 (D24): with the conditions (only while DECAY_LAUNCH_DAY is in force) an idle row says so under its line;
  // without them (every read while the switch is off) the card is exactly as before.
  const idle = { VITALITY: { condition: Math.exp(-0.18), idleDays: 12 }, INTELLECT: { condition: 1, idleDays: 1 }, CRAFT: { condition: 1, idleDays: 0 }, DUTY: { condition: 1, idleDays: 0 }, CARE: { condition: 1, idleDays: 0 } };
  const htmlIdle = renderToStaticMarkup(createElement(StatusPanel, { panel: statusPanelOf({ launched: true, rows }, k, null, null, idle) }));
  check(
    "status (P28): an idle row's condition under its line ('Body 83% · 12 days idle · a Body tick restores it'), nothing at 100%; with no conditions the card is the card before P28",
    htmlIdle.includes("Body 83% · 12 days idle · a Body tick restores it") && (htmlIdle.match(/status-cond/g) ?? []).length === 1 && !htmlOn.includes("status-cond") &&
      htmlIdle.replace(/<div class="t-meta status-cond">[^<]*<\/div>/, "") === htmlOn && statusPanelOf({ launched: true, rows }, k).rows.every((r) => r.condition === null)
  );
  // Re-pinned for blueprint P2 (D6): the five axes are Attributes, so the card is titled Attributes (the radar's 13 are Traits).
  check(
    "status (P2): titled Attributes, never Status, named 'Five attributes' with the tracks and 'Attributes' with Intellect alone",
    STATUS_TITLE === "Attributes" &&
      /<h2[^>]*>Attributes<\/h2>/.test(htmlOn) &&
      /<h2[^>]*>Attributes<\/h2>/.test(htmlOff) &&
      !/>Status</.test(htmlOn + htmlOff) &&
      htmlOn.includes('aria-label="Five attributes"') &&
      htmlOff.includes('aria-label="Attributes"')
  );
  check("status: the blueprint's word beside a track's name only where it differs (Body · Vitality, Knowledge · Intellect)", /<h2[^>]*>Attributes<\/h2>/.test(htmlOn) && htmlOn.includes("· Vitality") && htmlOn.includes("· Intellect") && !htmlOn.includes("· Craft") && (htmlOn.match(/class="trk-sub"/g) ?? []).length === 2);
  check("status: nothing promises tracks before they count", !htmlOff.includes("kept") && !htmlOff.includes("diamond") && htmlOff.includes("from your Fields"));
  // The plain words (2027-01-01): a row says where it stands; the exact rule (U7: paid goals raise the cap too) and each
  // track's figures are in the closed "How levels work", never in the open.
  {
    const fold = /<details class="you-fold"><summary>How levels work<\/summary>([\s\S]*?)<\/details>/;
    const open = (h: string) => h.replace(fold, "");
    const inside = fold.exec(htmlOn)?.[1] ?? "";
    check(
      "status: in the open a row is one plain sentence (Body on its way, Duty full); no XP figure, cap or rule there",
      ["On the way to level 4.", "Full for now. More steady weeks take it to level 4.", "From 1 Field."].every((w) => open(htmlOn).includes(w)) && !/depth cap|kept week|snapshots|\d XP|paid goals/.test(open(htmlOn).replace(/aria-label="[^"]*"/g, "")),
      open(htmlOn)
    );
    check(
      "status (U7): 'How levels work' is closed and holds the exact rule, each track's own line and the way to all the rules",
      STATUS_ASIDE === "levels capped by kept weeks and paid goals" && inside.replace(/<!-- -->/g, "").includes(`The exact rule: ${STATUS_ASIDE}.`) && (inside.match(/500 \/ 784 XP · depth cap 5 · 2 more kept weeks raise it/g) ?? []).length === 4 && inside.includes('href="/today/rules"') && !htmlOff.includes("paid goals") && fold.test(htmlOff) && htmlOff.includes("Your best Field counts fully")
    );
    eq("status: a track with some XP and no level yet is on its way, not unstarted", statusLineOf({ source: "BODY", name: "Body", level: 0, progress: 0.4, atCap: false, line: "" }), "On the way to level 1.");
  }
  check("status: the meter's label names the attribute too ('Body (Vitality), level 3, 40% to level 4')", htmlOn.includes("Body (Vitality), level 3, 40% to level 4") && htmlOn.includes("Duty, level 3, capped at level 3"));
  check("status: the card carries the tour's you-status anchor, once", (htmlOn.match(/data-tour="you-status"/g) ?? []).length === 1);
  // The reward system (4.8): You reads no Capital; its avatar targets alone keep a row.
  const goalsOnly = renderToStaticMarkup(createElement(StatusPanel, { panel: { ...statusPanelOf({ launched: true, rows }, k), capitalTargets: [{ id: "t", attribute: "CAPITAL", line: "A$3,000 a month" } as never] } }));
  check("status: no Capital reading; its targets keep their own row", !htmlOn.includes("status-cap") && goalsOnly.includes('class="trk-row status-cap"') && goalsOnly.includes("A$3,000 a month") && !/reading only|deal/.test(goalsOnly));
  const blank = renderToStaticMarkup(createElement(StatusPanel, { panel: statusPanelOf({ launched: true, rows: rows.map((r) => ({ ...r, level: 0, xp: 0, banked: 0, now: 0, weeks: [], atCap: false })) }, knowledgeRow([], [])) }));
  check("status: an empty account sees no row and no zero, one line names the five", count(blank) === 0 && blank.includes("Body, Knowledge, Craft, Duty and Care each start with the first thing you do for them.") && !/>0</.test(blank));
  const art = read("src/app/dev/style/art/you/page.tsx");
  check("status (U7): the art fixture draws the Status card with fixture lines carrying no '(or a paid Mid goal)' clause", !/or a paid Mid goal/.test(art) && /<StatusPanel panel=\{STATUS_FIXTURE\} seenPrefix="fixture" \/>/.test(art) && !/you:track:/.test(art));
}

// ── 4f. The goal ladder's copy ─────────────────────────────────────────────
{
  const payout = (h: "SHORT" | "MID" | "LONG", g: number, pays: number, why: string | null, depth = 0): GoalPayout => ({
    horizon: h,
    track: "DUTY",
    reason: GOAL_RULES[h].reason,
    stated: GOAL_RULES[h].stated,
    bar: GOAL_RULES[h].bar,
    scaled: pays,
    g,
    pays,
    why,
    depth,
  });
  const item = (h: "SHORT" | "MID" | "LONG", extra: Partial<GoalLadderItem>): GoalLadderItem => ({
    id: "g",
    title: "T",
    horizon: h,
    track: "DUTY",
    stated: GOAL_RULES[h].stated,
    copy: statedPayoutCopy(h),
    g: 0.5,
    progressLabel: "",
    dueDay: null,
    pastDue: false,
    carried: null,
    preview: null,
    closed: null,
    ...extra,
  });
  const today = "2026-10-01";
  const short = goalRowCopy(item("SHORT", { track: "CARE", g: 0.5, progressLabel: "1 of 2 steps", dueDay: "2026-10-12", preview: payout("SHORT", 0.5, 0, "not finished") }), true, today);
  check("ladder: SHORT meta names horizon, track, %, label and due", short.meta === "Short · Care · 50% · 1 of 2 steps · due 12 Oct", short.meta);
  check("ladder: SHORT states 'pays ⬡ 1 when done'", short.pays === "pays ⬡ 1 when done", short.pays ?? "");
  check("ladder: a 0 preview says why", short.preview === "Closing now pays 0: not finished", short.preview ?? "");
  const mid = goalRowCopy(item("MID", { g: 0.6999, progressLabel: "7 of 10 books", preview: payout("MID", 0.6999, 0, "below 70%") }), true, today);
  check("ladder: MID states 'pays ⬡ 6 × progress from 70%'", mid.pays === "pays ⬡ 6 × progress from 70%", mid.pays ?? "");
  check("ladder: g is never rounded up past the bar (0.6999 is 69%)", mid.meta === "Mid · Duty · 69% · 7 of 10 books", mid.meta);
  const paying = goalRowCopy(item("MID", { g: 0.8, preview: payout("MID", 0.8, 4.8, null, 1) }), true, today);
  check("ladder: a paying preview states the exact figure", paying.preview === "Closing now pays ⬡ 4.8", paying.preview ?? "");
  const carried = goalRowCopy(item("SHORT", { g: 0.55, dueDay: "2026-09-28", pastDue: true, carried: 0.55 }), true, today);
  check("ladder: past due and unfinished is carried, never owed", carried.carried === "Carried 0.55 · reschedule or close it on Today" && carried.meta.endsWith("was due 28 Sep"), carried.carried ?? "");
  // U2: Today shows Close and Reschedule only once life counts, so before that the sheet never sends you there.
  const carriedBefore = goalRowCopy(item("SHORT", { g: 0.55, dueDay: "2026-09-28", pastDue: true, carried: 0.55 }), false, today);
  check("ladder (U2): before life counts, carried says no more than 'Carried 0.55'", carriedBefore.carried === "Carried 0.55", carriedBefore.carried ?? "");
  // U6: one floored percentage, goals.ts goalPercent, on Today and You alike.
  const third = goalRowCopy(item("MID", { g: 2 / 3, progressLabel: "2 of 3 steps" }), true, today);
  check("ladder (U6): 2 of 3 steps reads goalPercent's 66%, never 67%", third.meta === `Mid · Duty · ${goalPercent(2 / 3)}% · 2 of 3 steps` && goalPercent(2 / 3) === 66, third.meta);
  const nearBar = goalRowCopy(item("MID", { g: 0.695 }), true, today);
  check("ladder (U6): 0.695 reads 69% (goalPercent), the figure a 'below 70%' preview agrees with", nearBar.meta === `Mid · Duty · ${goalPercent(0.695)}%` && goalPercent(0.695) === 69, nearBar.meta);
  const ladderSrc = read("src/components/home/GoalLadder.tsx");
  check("ladder (U6): GoalLadder imports goalPercent and keeps no percentage of its own", /import \{[^}]*\bgoalPercent\b[^}]*\} from "@\/lib\/goals"/.test(ladderSrc) && !/function percentOf\b/.test(ladderSrc) && !/Math\.floor\(/.test(ladderSrc));
  const closedUnmeasured = goalRowCopy(item("MID", { g: null, progressLabel: "not measured", closed: { paid: 0, depth: 0, day: "2026-09-26", why: "not measured" } }), true, today);
  check("ladder (U5/U6): a closed goal that was not measured shows no %", closedUnmeasured.meta === "Mid · Duty · not measured" && !closedUnmeasured.meta.includes("%"), closedUnmeasured.meta);
  const closed = goalRowCopy(item("MID", { g: 0.8, closed: { paid: 4.8, depth: 1, day: "2026-09-26", why: null } }), true, today);
  check("ladder: closed and paid", closed.closed === "Closed · paid ⬡ 4.8 · Duty depth +1" && closed.pays === null && closed.preview === null, closed.closed ?? "");
  const closed0 = goalRowCopy(item("SHORT", { g: 1, closed: { paid: 0, depth: 0, day: "2026-09-29", why: "set 1 day ago; it pays once 3 days old" } }), true, today);
  check("ladder: closed for nothing says why", closed0.closed === "Closed · paid 0: set 1 day ago; it pays once 3 days old", closed0.closed ?? "");
  const before = goalRowCopy(item("MID", { g: 0.8, preview: payout("MID", 0.8, 0, "before life MP began") }), false, today);
  check("ladder: before life counts, no stated MP and no preview", before.pays === null && before.preview === null && before.meta === "Mid · Duty · 80%");
  const far = goalRowCopy(item("LONG", { g: null, dueDay: "2027-03-01" }), true, today);
  check("ladder: unmeasured shows no %, a due day in another year shows the year", far.meta === "Long · Duty · due 1 Mar 2027", far.meta);
  check("rungs: highest first, empty rungs left out", rungsLine({ Automatic: 1, Established: 3, Forming: 0, Seeded: 4 }) === "Automatic 1 · Established 3 · Seeded 4");
  check("rungs: the spec line", rungsLine({ Automatic: 1, Established: 3, Forming: 2, Seeded: 4 }) === "Automatic 1 · Established 3 · Forming 2 · Seeded 4");
  check("rungs: none → null (the row says so in words)", rungsLine({ Automatic: 0, Established: 0, Forming: 0, Seeded: 0 }) === null && rungsLine(null) === null);
}

// ── 4g. The life note guards storage ───────────────────────────────────────
{
  const throwing = {
    getItem: (): string | null => {
      throw new Error("SecurityError");
    },
    setItem: (): void => {
      throw new Error("QuotaExceededError");
    },
  };
  const mem = new Map<string, string>();
  const memory = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  check("life note: no storage → not dismissed (it renders)", readNoteDismissed(null) === false && readNoteDismissed(undefined) === false);
  check("life note: a throwing storage reads as not dismissed", readNoteDismissed(throwing) === false);
  let threw = false;
  try {
    check("life note: a throwing write reports false", writeNoteDismissed(throwing) === false);
  } catch {
    threw = true;
  }
  check("life note: a throwing write never throws", !threw);
  check("life note: an empty store renders it", readNoteDismissed(memory) === false);
  check("life note: dismissal round-trips under its v1 key", writeNoteDismissed(memory) === true && readNoteDismissed(memory) === true && mem.get(LIFE_NOTE_KEY) === "1" && LIFE_NOTE_KEY === "xtnl:you:life-note:v1");
  const src = read("src/components/home/LifeNote.tsx").replace(/\/\*[\s\S]*?\*\//g, "");
  check("life note: storage is touched only through the guarded helpers", !/localStorage\.(getItem|setItem|removeItem)/.test(src) && (src.match(/window\.localStorage/g) ?? []).length === 1);
  check("life note: shows for 14 days from the launch day, only once life counts", LIFE_NOTE_DAYS === 14 && lifeNoteDue(true, "2026-10-05", "2026-10-05") && lifeNoteDue(true, "2026-10-05", "2026-10-18") && !lifeNoteDue(true, "2026-10-05", "2026-10-19") && !lifeNoteDue(true, "2026-10-05", "2026-10-04") && !lifeNoteDue(false, "2026-10-05", "2026-10-06") && !lifeNoteDue(true, null, "2026-10-06"));
}

// ── 4h. Kept weeks and track lines ─────────────────────────────────────────
{
  check("kept weeks: a labelled cell reads 'Week of 28 Sep: kept'", keptCellLabel("kept", 0, "28 Sep") === "Week of 28 Sep: kept" && keptCellLabel("missed", 2) === "Week 3: not kept");
  const html = renderToStaticMarkup(createElement(KeptWeeks, { rows: [{ name: "Duty", weeks: ["kept", "missed"] }, { name: "Care", weeks: ["missed", "kept"] }], labels: ["21 Sep", "28 Sep"] }));
  check("kept weeks: cells carry their week labels", html.includes('aria-label="Week of 21 Sep: kept"') && html.includes('aria-label="Week of 28 Sep: kept"') && html.includes('aria-label="Week of 21 Sep: not kept"'));
  check("kept weeks: the grid has one column per judged week", /--weeks:\s*2/.test(html));

  const two = trackLinesGeometry([{ name: "Duty", points: [1, 2] }, { name: "Care", points: [0, 0] }]);
  const xs = two.lines[0].points.split(" ").map((p) => Number(p.split(",")[0]));
  const finite = two.lines.every((l) => l.points.split(/[ ,]/).every((v) => Number.isFinite(Number(v))));
  check("track lines: 2 points span the plot (24 → 286), all finite", two.weeks === 2 && xs[0] === 24 && xs[1] === 286 && finite);
  check("track lines: end labels after the last point, ticks from 0", two.ends[0].text === "Duty 2" && two.ends[0].x === 294 && two.ticks[0].value === 0);
  const twelve = trackLinesGeometry([{ name: "Duty", points: [4, 4, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7] }]);
  check("track lines: 12 points, evenly spaced", twelve.weeks === 12 && twelve.lines[0].points.split(" ").length === 12 && twelve.lines[0].points.endsWith("286.0," + twelve.lines[0].points.split(",").pop()));
  const empty = trackLinesGeometry([]);
  check("track lines: no series draws nothing, without NaN", empty.lines.length === 0 && empty.ticks.every((t) => Number.isFinite(t.y)));
}

// ── 4i. Figures and dates ──────────────────────────────────────────────────
{
  check("mpFigure: as paid (2 dp at most, no trailing zeros)", mpFigure(6 * 0.8) === "4.8" && mpFigure(1.5) === "1.5" && mpFigure(8) === "8" && mpFigure(0) === "0" && mpFigure(1346) === "1,346" && mpFigure(0.555) === "0.56");
  check("dates: '28 Sep' (not Intl's 'Sept')", shortDayLabel("2026-09-28") === "28 Sep" && shortDayLabel("2026-09-28", "2026-10-01") === "28 Sep");
  check("dates: another year shows the year", shortDayLabel("2027-01-05", "2026-10-01") === "5 Jan 2027");
  check("dates: long forms", longDayLabel("2026-09-28") === "28 September" && weekdayDayLabel("2026-10-07") === "Wednesday 7 October");
}

// ── 4j. The first judged week (/today/week before any verdict) ─────────────
{
  const f = firstWeekJudgement("2026-09-29", "2026-10-01");
  check(
    "first week: epoch in the week of 28 September → judged Wednesday 7 October, not yet due",
    f.monday === "2026-09-28" && f.sunday === "2026-10-04" && f.judgeDay === "2026-10-07" && !f.due && weekdayDayLabel(f.judgeDay) === "Wednesday 7 October" && longDayLabel(f.monday) === "28 September"
  );
  check("first week: due from its Wednesday, not on Tuesday", !firstWeekJudgement("2026-09-29", "2026-10-06").due && firstWeekJudgement("2026-09-29", "2026-10-07").due);
  check("first week: an old epoch is due now", firstWeekJudgement("2026-06-01", "2026-10-01").due);
}

// ── 4k. You says no life MP (the week's MP is told on Now and in Stats; the cell that said it is gone) ──
check("life MP: You says no life MP", !/lifeMp/.test(read("src/app/you/page.tsx")) && !/lifeMpCell/.test(read("src/components/home/sheet-math.ts")));

// ── 4l. /today/week: the week still to be judged, and the review to come (U8, U9) ──
{
  // The last judged week ended Sunday 27 Sep (W39).
  check("week (U8): Tuesday 6 Oct, W40 not judged → it is named, judged Wednesday 7 October", JSON.stringify(pendingWeek("2026-09-27", "2026-10-06")) === JSON.stringify({ monday: "2026-09-28", judgeDay: "2026-10-07", due: false }));
  check("week (U8): Monday 5 Oct, same", pendingWeek("2026-09-27", "2026-10-05")?.judgeDay === "2026-10-07");
  check("week (U8): Wednesday 7 Oct before the judge ran → due now", pendingWeek("2026-09-27", "2026-10-07")?.due === true);
  check("week (U8): once W40 is judged, nothing is pending", pendingWeek("2026-10-04", "2026-10-07") === null && pendingWeek("2026-10-04", "2026-10-11") === null);
  check("week (U8): Thursday 1 Oct with W39 judged → nothing pending", pendingWeek("2026-09-27", "2026-10-01") === null);
  const weekSrc = read("src/app/today/week/page.tsx");
  check("week (U8): the card is headed 'Last judged week' while the week that ended waits", /pendingWeek\(week\.sunday, today\)/.test(weekSrc) && /title=\{pending \? "Last judged week" : "Last week"\}/.test(weekSrc));
  // Blueprint P10 (decision D13): the review runs without Duty, so the 'arrives with daily settlement' placeholder
  // and its promise (sheet-math weekReviewPromise) are gone; rituals-check §6 pins the run itself.
  check("week (U9, P10): no placeholder promising a review to come, and no Monday verdicts", !/arrives with daily settlement/.test(weekSrc) && !/weekReviewPromise/.test(weekSrc) && !/Monday opens a short review/.test(weekSrc));
  // Re-pinned for the P15 review: the card also names the Sprint step, on the step list's own `sprint` (rituals-check §7).
  check("week (U9, P10): the review card is offered with or without Duty", /<ReviewCard week=\{review\} marked=\{marked\} dutyLive=\{dutyLive\} sprint=\{sprint != null\} \/>/.test(weekSrc) && !/\{dutyLive \? \(\s*<ReviewCard/.test(weekSrc));
}

// ── 4m. The celebrate lab's goal and week fixtures state what was paid ─────
{
  const fx = celebrateFixtures();
  type Done = { id: string; goalMp: number | null; paid?: number; why?: string | null; track?: string | null; depth?: number };
  const doneOf = (name: string) => ((fx.find((f) => f.name === name)?.after as { goals?: { done: Done[] } } | undefined)?.goals?.done ?? [])[0];
  const k5 = doneOf("goal-finished");
  check("celebrate fixtures: goal-5k paid 1, no why, Body, depth 0", k5?.paid === 1 && k5.why === null && k5.track === "BODY" && k5.depth === 0, JSON.stringify(k5));
  const book = doneOf("goal-long");
  check("celebrate fixtures: goal-book states 20 (a Long) and paid 18, Craft depth 2", book?.goalMp === GOAL_RULES.LONG.stated && book.goalMp === 20 && book.paid === 18 && book.why === null && book.track === "CRAFT" && book.depth === 2, JSON.stringify(book));
  const weeks = (fx.find((f) => f.name === "week-kept")?.after as { ledger?: { weeks: { mp?: number; detail: string | null }[] } } | undefined)?.ledger?.weeks ?? [];
  check("celebrate fixtures: week-kept rows paid 1.5 each, with the judge's reason", weeks.length === 3 && weeks.every((w) => w.mp === 1.5 && w.detail === "Kept · 4 days · 52.0 raw XP"), JSON.stringify(weeks[0] ?? null));
  const bookEvent = JSON.stringify(fixtureMoments().find((m) => m.name === "goal-long")?.events ?? []);
  check("celebrate fixtures: the Long goal's moment states the 18 MP paid", /\+18\b/.test(bookEvent), bookEvent.slice(0, 200));
}

// ── 4n. M2 integration (lead): the bell's listed rows, Settings › Days, capture ──
{
  const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const today = "2026-10-14";
  const effect = { id: "boon:x", group: EFFECTS_GROUP, tone: "good", title: "Focus", detail: "In effect" } as const;
  const notices = [
    owedNotice({ count: 2, debt: 12.5 }),
    yesterdayMustsNotice(2, today),
    weekReviewNotice({ weekKey: "2026-W41", monday: "2026-10-05", sunday: "2026-10-11", judgeDay: "2026-10-14" }),
    effect,
  ].filter((n): n is NonNullable<typeof n> => n != null);
  const items = asksFromNotices(notices);
  const sections = askSectionsOf(items);
  check("bell: the counted card holds exactly the bell's count (askCount)", sections.asking.length === askCount(items) && sections.asking.every((a) => a.counted !== false), JSON.stringify(sections.asking.map((a) => a.id)));
  check("bell: yesterday's open musts and the weekly review are listed apart, never counted", sections.listed.map((a) => a.id).sort().join(",") === [YESTERDAY_MUSTS_NOTICE_ID, WEEK_REVIEW_NOTICE_ID].sort().join(","), JSON.stringify(sections.listed.map((a) => a.id)));
  check("bell: the effects in play stay in their own group", sections.effects.length === 1 && sections.effects[0].id === effect.id);
  check("bell: every row lands in exactly one group", sections.asking.length + sections.listed.length + sections.effects.length === items.length);
  const asksSrc = strip(read("src/components/shell/AsksSheet.tsx"));
  check("bell: the listed rows render under their own quiet heading", /listed\.length > 0/.test(asksSrc) && /For your information/.test(asksSrc) && /aria-labelledby="asks-listed"/.test(asksSrc));
  const yRow = items.find((a) => a.id === YESTERDAY_MUSTS_NOTICE_ID);
  check("bell: the 'Yesterday' row links to the Record yesterday deep link", yRow?.href === RECORD_YESTERDAY_HREF, yRow?.href ?? "missing");
  check("bell: on /today that row opens the sheet in place (a same-route link would not)", inPlaceEventOf(RECORD_YESTERDAY_HREF, "/today") === RECORD_YESTERDAY_EVENT);
  check("bell: elsewhere it follows the link, and other rows always do", inPlaceEventOf(RECORD_YESTERDAY_HREF, "/you") === null && inPlaceEventOf("/today", "/today") === null && inPlaceEventOf("/today/week?view=run", "/today") === null);
  check("bell: the in-place row prevents the navigation and dispatches the event", /e\.preventDefault\(\)/.test(asksSrc) && /dispatchEvent\(new Event\(inPlace\)\)/.test(asksSrc));

  const settings = strip(read("src/app/settings/page.tsx"));
  check("settings: the page reads LifeSettings.debtWriteOff", /select: \{[^}]*debtWriteOff: true[^}]*\}/.test(settings));
  check("settings: Settings › Days gets duty (today, the server's launch day, debtWriteOff)", /duty: \{\s*today: todayKey\(\),\s*launchDay: dutyLaunchDay\(\),\s*debtWriteOff: life\?\.debtWriteOff \?\? false\s*\}/.test(settings));

  const qc = strip(read("src/components/capture/QuickCapture.tsx"));
  check("capture: QuickCapture passes the server's launch day to the Must chip when it has it", /export function QuickCapture\(\{ dutyLaunchDay \}/.test(qc) && /duty=\{dutyLaunchDay === undefined \? undefined : \{ today: day, launchDay: dutyLaunchDay \}\}/.test(qc));
}

// ── 5. Palette on tokens ────────────────────────────────────────────────────
{
  const vals = [...Object.values(REVIEW_STATUS_COLORS), ...Object.values(CHART_THEME)];
  check("palette: review status and chart chrome are tokens", vals.every((v) => v.startsWith("var(--")));
  check("palette: series are told apart by dash, the first solid", seriesDash(0) === "" && seriesDash(1) !== seriesDash(2));
  check("palette: the legacy fieldColor still returns hex (other lanes append alpha)", /^#[0-9A-F]{6}$/i.test(fieldColor("Statistics")));
}

// ── 6. Legacy URLs redirect, not 404 ────────────────────────────────────────
async function redirects() {
  const overview = await import("../src/app/overview/route");
  const dashboard = await import("../src/app/dashboard/route");
  const preview = await import("../src/app/skills/preview/[[...slug]]/route");
  const r1 = overview.GET(new Request("http://x.test/overview?tab=1"));
  check("redirect: /overview → /you (308, query kept)", r1.status === 308 && r1.headers.get("location") === "http://x.test/you?tab=1");
  const r2 = dashboard.GET(new Request("http://x.test/dashboard"));
  check("redirect: /dashboard → /you/stats (308)", r2.status === 308 && r2.headers.get("location") === "http://x.test/you/stats");
  const r3 = await preview.GET(new Request("http://x.test/skills/preview/skies"), { params: Promise.resolve({ slug: ["skies"] }) });
  check("redirect: /skills/preview/skies → /dev/style/art/skies", r3.status === 308 && r3.headers.get("location") === "http://x.test/dev/style/art/skies");
  const r4 = await preview.GET(new Request("http://x.test/skills/preview"), { params: Promise.resolve({}) });
  check("redirect: /skills/preview → the ladder sheet", r4.headers.get("location") === "http://x.test/dev/style/art/ladder");
  for (const leaf of ["all", "attach-all", "attach-bar", "footer", "resonance", "skies", "ladder", "you"]) {
    check(`art: /dev/style/art/${leaf} exists`, existsSync(join(ROOT, `src/app/dev/style/art/${leaf}/page.tsx`)));
  }
  check("routes: /overview and /dashboard have no page (the handler owns them)", !existsSync(join(ROOT, "src/app/overview/page.tsx")) && !existsSync(join(ROOT, "src/app/dashboard/page.tsx")));
  for (const p of ["you", "you/collection", "you/loadout", "you/moments", "you/stats", "skills", "skills/[attribute]"]) {
    check(`routes: /${p} has a page and a loading skeleton`, existsSync(join(ROOT, `src/app/${p}/page.tsx`)) && existsSync(join(ROOT, `src/app/${p}/loading.tsx`)));
    check(`routes: /${p} states a metadata title`, /metadata|generateMetadata/.test(read(`src/app/${p}/page.tsx`)));
  }
}

// ── 7. CSS: layers, loops, the motion rule ──────────────────────────────────
const ART_CSS = ["arcane", "atmosphere", "bar-charge", "cataclysm", "cataclysm-extra", "equip-attach", "insignia", "powerbar", "skies"].map((f) => `src/app/${f}.css`);
const MY_CSS = ["src/components/home/you.css", "src/components/skills/skills.css", "src/components/skills/loadout-strip.css"];
const LANE_CSS = [...ART_CSS, ...MY_CSS];
const stripCss = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");
/** The legacy alias block in tokens.css (Acceptance 2: zero uses before it is deleted). */
const LEGACY_ALIAS = /var\(--(base|sub|lift|ink-3|line|line-hi|line-act|green|green-hi|green-10|green-06|red|red-10|blue|blue-10|amber|amber-10|nav-h|background|foreground|shadow-sm|shadow-md|shadow-lg)\s*[,)]/;

/** Every `@keyframes name { … }` with its balanced body. */
function keyframesOf(css: string): { name: string; body: string }[] {
  const out: { name: string; body: string }[] = [];
  const re = /@keyframes\s+([\w-]+)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    out.push({ name: m[1], body: css.slice(re.lastIndex, i - 1) });
  }
  return out;
}

/** Top-level comma split (commas inside cubic-bezier(…) or var(…) stay put). */
function splitTop(v: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of v) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

/** Class names in a stylesheet's selectors (not in declaration values). */
function selectorClasses(css: string): string[] {
  const names = new Set<string>();
  for (const m of css.matchAll(/([^{}]+)\{/g)) for (const c of m[1].matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) names.add(c[1]);
  return [...names];
}

type UtilityTest = (names: string[]) => string[];

/**
 * Which names Tailwind also emits as utilities: the project's own design
 * system (globals.css through @tailwindcss/node) when it loads, a static list
 * of the bare-word utilities otherwise. A kit or lane class with such a name
 * loses to the utilities layer (the Button `block` bug).
 */
async function tailwindUtilities(): Promise<{ test: UtilityTest; via: string }> {
  try {
    const tw = await import("@tailwindcss/node");
    const ds = await tw.__unstable__loadDesignSystem(read("src/app/globals.css"), { base: join(ROOT, "src/app") });
    return {
      test: (names) => {
        const css = ds.candidatesToCss(names);
        return names.filter((_, i) => Boolean(css[i]));
      },
      via: "the Tailwind design system",
    };
  } catch {
    const BARE = new Set(
      "block inline inline-block inline-flex inline-grid flex grid table contents hidden flow-root list-item static fixed absolute relative sticky visible invisible collapse isolate grow shrink truncate italic underline overline uppercase lowercase capitalize ring border rounded shadow outline blur filter transform transition container resize sr-only".split(" ")
    );
    return { test: (names) => names.filter((n) => BARE.has(n)), via: "a static list (Tailwind did not load)" };
  }
}

function cssChecks(isUtility: UtilityTest, via: string) {
  const ORDER = "@layer theme, base, components, art, effects, utilities;";
  for (const f of LANE_CSS) check(`css: ${f} starts with the layer order`, read(f).split(/\r?\n/)[0].trim() === ORDER);
  const MOTION_OK = new Set(["transform", "opacity", "stroke-dashoffset", "offset", "animation-timing-function"]);
  for (const f of LANE_CSS) {
    const css = stripCss(read(f));
    const badKf: string[] = [];
    for (const k of keyframesOf(css)) for (const d of k.body.matchAll(/([a-z-]+)\s*:/g)) if (!MOTION_OK.has(d[1])) badKf.push(`${k.name}:${d[1]}`);
    check(`css: ${f} keyframes animate only transform, opacity, stroke-dashoffset`, badKf.length === 0, badKf.join(", "));
    const badTr: string[] = [];
    for (const t of css.matchAll(/transition(?:-property)?\s*:\s*([^;}]+)/g)) {
      for (const part of splitTop(t[1])) {
        const prop = part.split(/\s+/)[0];
        if (prop !== "none" && !MOTION_OK.has(prop)) badTr.push(prop);
      }
    }
    check(`css: ${f} transitions only transform and opacity`, badTr.length === 0, badTr.join(", "));
    const ungated: string[] = [];
    for (const b of css.matchAll(/([^{};]*)\{([^{}]*)\}/g)) {
      if (/animation[^;]*\binfinite\b/.test(b[2]) && !/animation-play-state\s*:[^;]*var\(--ambient-play/.test(b[2])) ungated.push(b[1].trim().slice(0, 60));
    }
    check(`css: ${f} runs every loop on --ambient-play`, ungated.length === 0, ungated.join(" | "));
    const small = [...css.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1])).filter((v) => v < 12);
    check(`css: ${f} has no text under 12 px`, small.length === 0, small.join(", "));
    check(`css: ${f} uses no legacy token alias`, !LEGACY_ALIAS.test(css), css.match(LEGACY_ALIAS)?.[0] ?? "");
    const clash = isUtility(selectorClasses(css));
    check(`css: ${f} names no class Tailwind also emits (${via})`, clash.length === 0, clash.join(", "));
  }
  for (const f of MY_CSS) check(`css: ${f} runs no infinite loop`, !/infinite/.test(stripCss(read(f))));
  for (const f of ["src/app/cataclysm.css", "src/app/cataclysm-extra.css"]) {
    check(`css: ${f} (the real ceremony) has no infinite animation`, !/\binfinite\b/.test(stripCss(read(f))));
  }
  const arcane = stripCss(read("src/app/arcane.css"));
  const surge = arcane.slice(arcane.indexOf("@keyframes page-surge-wash"));
  check("css: the page surge animates no `bottom` and uses no filter", !/bottom\s*:/.test(surge.slice(0, surge.indexOf("}\n}") + 3)) && !/filter\s*:/.test(arcane));
  check("css: nav motes are gone", !/nav-motes/.test(stripCss(read("src/app/insignia.css"))));
  check("css: field-tier.css is retired (the Library draws .lib-ftile)", !existsSync(join(ROOT, "src/app/field-tier.css")));
  check("css: the unused .word-hints* and .arcane-circle rules are gone", !/\.word-hint/.test(stripCss(read("src/app/insignia.css"))) && !/\.arcane-circle/.test(arcane));

  const you = stripCss(read("src/components/home/you.css"));
  check("css: You › Loadout never styles a bare .slot/.slots (legacy.css owns the 46 px preview slot)", !/\.slots?(?![\w-])/.test(you));
  const lo = you.match(/\.lo-slot\s*\{([^}]*)\}/)?.[1] ?? "";
  check("css: .lo-slot is square (height auto, aspect-ratio 1, at least 44 px)", /height:\s*auto/.test(lo) && /aspect-ratio:\s*1\b/.test(lo) && /min-width:\s*44px/.test(lo));
  check("css: no SVG text styled in you.css (labels are HTML, never scaled below 12 px)", !/(^|[\s,>])text\s*[{.,]/.test(you));

  const layout = read("src/app/layout.tsx") + read("src/app/globals.css");
  check("css: skies.css and cataclysm*.css are not global", !/@?import\s+["'][^"']*(skies|cataclysm)[\w-]*\.css/.test(layout));
  check("css: skies.css is imported by the /skills segment and the art previews", /skies\.css/.test(read("src/app/skills/layout.tsx")) && /skies\.css/.test(read("src/app/dev/style/art/layout.tsx")));
  check("css: the Cataclysm component carries its own sheets", /cataclysm\.css/.test(read("src/components/skills/Cataclysm.tsx")) && /cataclysm-extra\.css/.test(read("src/components/skills/Cataclysm.tsx")));
}

// ── 8. Real pages: still emblems, no randomness, no legacy aliases ──────────
function sourceChecks(isUtility: UtilityTest, via: string) {
  const walk = (dir: string): string[] =>
    readdirSync(join(ROOT, dir)).flatMap((n) => {
      const p = `${dir}/${n}`;
      return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) ? [p] : [];
    });
  const PREVIEW = /(AttachAllPreview|AttachBurstPreview|BarChargePreview|FooterPreview|LoadoutBar|EquipPulse|BarCharge|ComboPopup|Cataclysm|ResonanceAtmosphere|SkillLogo)\.tsx$/;
  const lane = [...walk("src/app/you"), ...walk("src/app/skills"), ...walk("src/components/skills"), ...walk("src/components/home"), ...walk("src/app/dev/style/art")].filter(
    (f) => !/FieldFocusPanel/.test(f)
  );
  const real = lane.filter((f) => !PREVIEW.test(f) && !f.startsWith("src/app/dev/"));
  const moving = real.filter((f) => f.endsWith(".tsx") && /<SkillLogo\b(?![^>]*animated=\{false\})[^>]*>/.test(read(f)));
  check("pages: every emblem on a real page is still (SkillLogo animated={false})", moving.length === 0, moving.map((f) => relative(ROOT, f)).join(", "));
  const random = real.filter((f) => /Math\.random/.test(read(f)));
  check("pages: nothing random", random.length === 0, random.join(", "));
  const legacy = lane.filter((f) => LEGACY_ALIAS.test(read(f)));
  check("lane: no legacy token aliases (previews and CSS included)", legacy.length === 0, legacy.join(", "));
  const small = real.filter((f) => f.endsWith(".tsx")).flatMap((f) =>
    [...read(f).matchAll(/fontSize:\s*([\d.]+)/g)].map((m) => Number(m[1])).filter((v) => v < 12).map((v) => `${relative(ROOT, f)}:${v}`)
  );
  check("pages: no inline text under 12 px", small.length === 0, small.join(", "));
  const unlocks = getSkill(SKILL_POOL[0].code) as Skill;
  check("pool sanity: getSkill round-trips", unlocks.code === SKILL_POOL[0].code);

  // Copy: no internal milestone codes ("M5") in anything a player reads.
  const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const milestones = real.filter((f) => /\.tsx?$/.test(f) && /\bM[1-9]\b/.test(code(f)));
  check("copy: no milestone codes (M2…M5) on real pages", milestones.length === 0, milestones.join(", "));

  // Class names on real pages are lane or kit classes, never a Tailwind utility by accident.
  const classNames = new Set<string>();
  for (const f of real.filter((x) => x.endsWith(".tsx"))) {
    const src = read(f);
    for (const m of src.matchAll(/className=\{?["'`]([^"'`$]+)["'`]/g)) for (const n of m[1].split(/\s+/)) if (n) classNames.add(n);
    for (const m of src.matchAll(/cx\(([^)]*)\)/g)) for (const q of m[1].matchAll(/["']([^"']+)["']/g)) for (const n of q[1].split(/\s+/)) if (n) classNames.add(n);
  }
  const twOnPages = isUtility([...classNames]).filter((n) => n !== "sr-only");
  check(`pages: no lane class is also a Tailwind utility (${via})`, twOnPages.length === 0, twOnPages.join(", "));

  // Loadout: square .lo-slot boxes, and a skeleton at the same geometry.
  const grid = read("src/components/skills/LoadoutGrid.tsx");
  check("loadout: the grid uses .lo-slots / .lo-slot, never the legacy .slot", /className="lo-slots"/.test(grid) && /cx\("lo-slot"/.test(grid) && /"lo-slot empty"/.test(grid) && !/className="slots?[\s"]|cx\("slots?"/.test(grid));
  // Blueprint P28 (D24b): a frozen slot is owned and dimmed with the freeze glyph in the held hue (tokens only), never the
  // dormant slot alone; a frozen bench emblem says its line before it is equipped.
  check(
    "loadout (P28): a frozen slot draws the freeze glyph in the held hue, its bench note too; tokens only",
    /\.lo-slot > \.lo-freeze \{ position: absolute; top: 4px; right: 4px; width: 14px; height: 14px; color: var\(--held\); \}/.test(read("src/components/home/you.css")) &&
      /\.lo-frozen-note \{[^}]*color: var\(--held\);/.test(read("src/components/home/you.css")) &&
      /s\.frozen && "frozen"/.test(grid) && /<HeldGlyph kind="freeze" className="lo-freeze" \/>/.test(grid) && /lo-frozen-note/.test(grid)
  );
  const skel = read("src/app/you/loadout/loading.tsx");
  check("loadout: the skeleton draws the slot's own square (no fixed 56 px block)", /lo-slot-skel/.test(skel) && /className="lo-slots"/.test(skel) && !/h=\{56\}/.test(skel));

  // The unlock: one present() with the tapped coin; the curtain draws CeremonyArt / CeremonyBackdrop.
  const unlock = code("src/components/skills/UnlockButton.tsx");
  check("unlock: the Ascension goes through L3's present() with fromEl, not a bare enqueue", /from "@\/components\/celebrate\/stage"/.test(unlock) && /present\(ascension,\s*\{[^}]*fromEl/.test(unlock) && !/\benqueue\(/.test(unlock));
  check("unlock: a first deep unlock still flags the Cataclysm", /markCataclysm\(ascension\.id\)/.test(unlock));
  check("unlock: ladder and graph nodes carry data-emblem (the flight's origin)", /data-emblem=\{n\.skill\.code\}/.test(read("src/components/skills/PathLadder.tsx")) && /data-emblem=\{skill\.code\}/.test(read("src/components/skills/SkillTree.tsx")));

  // Action errors: the kit's .t-error through <ActionError/>, never --owed.
  const owedAlerts = lane.filter((f) => f.endsWith(".tsx") && /role="alert"[^>]*var\(--owed\)|var\(--owed\)[^>]*role="alert"/.test(read(f)));
  check("errors: no action error is painted --owed (owed names debt)", owedAlerts.length === 0, owedAlerts.join(", "));
  check("errors: <ActionError/> renders the kit .t-error with role=alert", /role="alert"/.test(read("src/components/home/ActionError.tsx")) && /"t-error"/.test(read("src/components/home/ActionError.tsx")));

  // Charts: SVG text scales with its viewBox (8.9 px on a 344 px phone); labels are HTML.
  for (const f of ["src/components/home/SheetSections.tsx", "src/components/home/TrackCharts.tsx"]) check(`charts: ${f} draws no SVG <text>`, !/<text\b/.test(read(f)));

  // Moments read dates in the life zone.
  const moments = read("src/app/you/moments/page.tsx");
  check("moments: the page dates through the life-zone helpers, not a bare Intl.DateTimeFormat", /momentMonths\(/.test(moments) && /momentMeta\(/.test(moments) && !/new Intl\.DateTimeFormat/.test(moments));

  // A truncated name (.hbars .nm: nowrap + ellipsis) always carries its full text as a title.
  const stats = read("src/components/home/StatsBlocks.tsx");
  const nm = [...stats.matchAll(/className="nm"([^>]*)>/g)];
  check("stats: every ellipsised .nm row has a title", nm.length > 0 && nm.every((m) => /\btitle=/.test(m[1])), `${nm.filter((m) => !/\btitle=/.test(m[1])).length} without`);
  // Blueprint P17 (D28, harm H19): the Line items show the dividend with Claim while it runs; once credits count it is
  // retired and the kept balance shows read only (no Claim, no rate), hidden only when there is none to remember.
  check(
    "stats (P17): the dividend line while it runs; once retired, the kept capital read only (LegacyCapitalLine), and no Line items at a balance of 0",
    // Round 3 (2027-01-01): a running dividend with nothing waiting and nothing banked is not drawn either.
    /if \(s\.capital\.retired \? s\.capital\.balance !== 0 : s\.capital\.amount >= 0\.01 \|\| s\.capital\.balance > 0\)/.test(stats) &&
      /s\.capital\.retired \? \(\s*<LegacyCapitalLine balance=\{s\.capital\.balance\} since=\{s\.capital\.since\} \/>\s*\) : \(\s*<DividendLine amount=\{s\.capital\.amount\} perHour=\{s\.capital\.perHour\} capped=\{s\.capital\.capped\} balance=\{s\.capital\.balance\} \/>\s*\)/.test(stats) &&
      !/s\.dividend\b/.test(stats)
  );
  const capLine = renderToStaticMarkup(createElement(LegacyCapitalLine, { balance: 1234.56, since: "2026-10-26" })).replace(/<!-- -->/g, "");
  const capLineNull = renderToStaticMarkup(createElement(LegacyCapitalLine, { balance: null, since: "2026-10-26" })).replace(/<!-- -->/g, "");
  // The review of 2026-10-24: the heading keeps the dividend's own name (the Capital reading on You's Status panel goes
  // on), and the line says that dividend still waiting to be claimed stopped with it (H19: nothing vanishes unsaid).
  check(
    "stats (P17): the retired line is read only and honest: 'Capital dividend (stopped)' (never the live Capital reading's bare name), the balance as kept ('1,234.6 banked, kept as it was'), the day it stopped, the unclaimed dividend stopped with it, never converted; no button, no Claim, no rate",
    capLine.includes(">Capital dividend (stopped)<") &&
      capLine.includes('aria-label="Capital dividend, stopped"') &&
      !capLine.includes("Capital (retired)") &&
      capLine.includes("1,234.6 banked, kept as it was") &&
      capLine.includes("The dividend stopped on 26 Oct, when credits started; dividend still waiting to be claimed that day stopped with it.") &&
      capLine.includes("The banked capital is never converted into credits") &&
      !/<button|<form|>\s*Claim\b|an hour|\d+(\.\d+)? waiting/i.test(capLine) &&
      capLineNull.includes("The balance can&#x27;t be read just now") &&
      !/\d banked/.test(capLineNull) &&
      legacyCapitalLineOf(0, "2026-10-26").startsWith("0 banked"),
    capLine
  );

  // Tailwind-colliding class names retired from the lane.
  check("classes: no bare `grow` class (Tailwind's flex-grow utility)", !lane.some((f) => f.endsWith(".tsx") && /className="grow"/.test(read(f))));

  // Life pages: no milestone codes, no capture-owned imports, every rule number imported.
  const lifePages = ["src/app/today/week/page.tsx", "src/app/today/rules/page.tsx"];
  const lifeMilestones = lifePages.filter((f) => /\bM[1-9]\b/.test(code(f)));
  check("copy: no milestone codes on /today/week and /today/rules", lifeMilestones.length === 0, lifeMilestones.join(", "));
  check("week: /today/week imports nothing capture-owned (components/today/**)", !/@\/components\/today\//.test(read("src/app/today/week/page.tsx")));
  // M2 (F14, F15): both pages run life's one maintenance chain (settle, then judge) after the
  // response; neither calls the judge on its own, which would skip the settle-first order.
  check("week: /today/week settles and judges after the response and is never prerendered", /after\(async \(\) => \{\s*await maybeMaintainLife\(userId\)/.test(read("src/app/today/week/page.tsx")) && /export const dynamic = "force-dynamic"/.test(read("src/app/today/week/page.tsx")));
  check("you: the sheet settles and judges after its snapshot", /recordTodaySnapshot\(\);[\s\S]{0,40}finally \{\s*await maybeMaintainLife\(userId\)/.test(read("src/app/you/page.tsx")));
  for (const f of ["src/app/today/week/page.tsx", "src/app/you/page.tsx"]) check(`life chain: ${f} never calls maybeJudgeWeeks directly (maybeMaintainLife settles first)`, !/\bmaybeJudgeWeeks\s*\(/.test(code(f)));
  const rules = read("src/app/today/rules/page.tsx");
  const start = rules.indexOf("function TracksRules()");
  const body = start >= 0 ? rules.slice(rules.indexOf("return (", start), rules.indexOf("\n}\n", start)) : "";
  // Strip every {…} expression (balanced), leaving the JSX's literal text and tags.
  let text = "";
  let depth = 0;
  for (const ch of body) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0) text += ch;
  }
  const typed = [...text.matchAll(/\d+/g)].map((m) => m[0]);
  check("rules: the Tracks and kept weeks card types no number by hand", start >= 0 && body.length > 500 && typed.length === 0, typed.join(", "));
  const imported = rules.match(/import \{([^}]*)\} from "@\/lib\/life-economy"/)?.[1] ?? "";
  // Blueprint P3: the POWER formula reads TRACK_CURVE_BASE and TRACK_CURVE_EXPONENT (the card shows it once the curve is in force).
  const needed = ["TRACK_LEVEL_STEP", "TRACK_CURVE_BASE", "TRACK_CURVE_EXPONENT", "TRACK_DEPTH_WEEK_COEF", "TRACK_SHARE_CAP", "KEPT_MIN_DAYS", "KEPT_MIN_RAW", "BODY_EFFORT_MINUTES", "DUTY_MIN_OCCURRENCES", "DUTY_FALLBACK_COMPLETIONS", "WEEK_JUDGE_LAG_DAYS", "LIFE_MP", "LIFE_MP_WEEK_CAP", "CAPPED_REASONS", "GOAL_RULES", "GOAL_DEPTH_CAP"];
  const missing = needed.filter((n) => !new RegExp(`\\b${n}\\b`).test(imported));
  check("rules: the card's constants are imported from life-economy", missing.length === 0, missing.join(", "));
  check("rules: Full day still pays from daily settlement; goals never pay XP", /pays from daily settlement/.test(rules) && /Goals never pay XP/.test(rules));
  // U3: the 3-day floor is Craft, Care and Body's; Duty with enough musts due needs only the raw floor.
  const flat = text.replace(/\s+/g, " ");
  const rulesFlat = rules.replace(/\s+/g, " ");
  check("rules (U3): no line says every track needs completions on N days", !/Every track keeps its week/.test(rules) && /and keep their week with completions on at least/.test(flat), flat.slice(0, 160));
  check("rules (U3): Body needs the same plus effort; Duty with enough musts needs only raw XP, on any number of days", /needs the same, plus/.test(flat) && /raw XP is all it needs, on any number of days/.test(flat));
  // U4: a closed goal is final, never 'carried'; a kept week is paid when judged, dated its Sunday; no 'finished … when finished'.
  check("rules (U4): closing is final; only a goal past its due day is carried", !/closed short of its bar pays nothing and is carried/.test(rulesFlat) && /A goal past its due day is carried, never owed, until you reschedule or close it\./.test(rulesFlat));
  check("rules (U4): the kept-week row says it is paid once judged, dated the Sunday", !/paid on the week's Sunday/.test(rules) && /dated the week's Sunday, paid once the week is judged/.test(rules));
  check("rules (U4): the Short goal row does not repeat 'finished'", /reason: "GOAL_SHORT", amount: GOAL_RULES\.SHORT\.stated, per: "at 100%"/.test(rules));
  // U10: every MP amount in the card names its unit for screen readers (the glyph is aria-hidden).
  const curSpans = [...rules.matchAll(/<span className="cur">([\s\S]*?)<\/span>\s*<\/td>/g)];
  check("rules (U10): every .cur amount carries an sr-only ' MP'", curSpans.length >= 2 && curSpans.every((m) => /<span className="sr-only"> MP<\/span>/.test(m[1])), `${curSpans.length} spans`);
  check("rules: the track share ceiling is published from TRACK_SHARE_CAP", /\{TRACK_SHARE_CAP\}%/.test(rules));
}

// ── 9. Roadmap on You (lane Y: F16 seams 9, 12, 13 and 18) ─────────────────

/** Source without comments (a comment may name what the code must not do). */
const codeOf = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** JSX's literal text: every balanced {…} expression stripped. */
function literalText(body: string): string {
  let text = "";
  let depth = 0;
  for (const ch of body) {
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0) text += ch;
  }
  return text;
}

// 9a. The goal ladder's roadmap lines (seam 13): read from the entry goals-server attaches.
{
  const today: DayKey = "2026-10-05"; // a Monday (AEDT since Sun 4 Oct)
  const iso = (y: number, m: number, d: number, h: number, min: number) => new Date(zonedToInstant(y, m, d, h).getTime() + min * 60_000).toISOString();
  check("ladder roadmap: a reading taken today reads its time, 'measured 09:12'", measuredLabel(iso(2026, 10, 5, 9, 12), today) === "measured 09:12", String(measuredLabel(iso(2026, 10, 5, 9, 12), today)));
  check("ladder roadmap: 02:30 on Mon is Sunday's life day (the 04:00 edge): 'measured Sun'", measuredLabel(iso(2026, 10, 5, 2, 30), today) === "measured Sun", String(measuredLabel(iso(2026, 10, 5, 2, 30), today)));
  check("ladder roadmap: within the past week reads the weekday, 'measured Sat'", measuredLabel(iso(2026, 10, 3, 21, 40), today) === "measured Sat");
  check("ladder roadmap: older reads the date, 'measured 25 Sep'", measuredLabel(iso(2026, 9, 25, 8, 0), today) === "measured 25 Sep");
  check("ladder roadmap: an unreadable time reads nothing", measuredLabel("not a time", today) === null);
  // One page, one wording: the Aim card above the ladder on /you prints its "measured …" with
  // roadmap-copy's measuredLabel, and Today's goal card with today-board's measuredLabelOf.
  const sameWords = [iso(2026, 10, 5, 9, 12), iso(2026, 10, 5, 2, 30), iso(2026, 10, 3, 21, 40), iso(2026, 9, 29, 4, 0), iso(2026, 9, 25, 8, 0), iso(2026, 1, 3, 12, 0)];
  const aimDiff = sameWords.filter((t) => measuredLabel(t, today) !== aimMeasuredLabel(t, today));
  check("ladder roadmap: the ladder's 'measured …' is word for word the Aim card's on the same page (time, weekday, date)", aimDiff.length === 0, aimDiff.map((t) => `${measuredLabel(t, today)} ≠ ${aimMeasuredLabel(t, today)}`).join("; "));
  // And Today's goal card's (today-board measuredLabelOf), across a year too: lane T added the year
  // (fix round 2), so what was a NOTE here is now strict. 20 Dec 2025 read on 5 Jan 2026 is
  // 'measured 20 Dec 2025' on all three surfaces.
  const lastYear = iso(2025, 12, 20, 8, 0);
  const jan: DayKey = "2026-01-05";
  const acrossYear: [string, DayKey][] = [...sameWords.map((t): [string, DayKey] => [t, today]), [lastYear, jan], [iso(2026, 1, 2, 9, 0), jan], [iso(2026, 12, 30, 9, 0), "2027-01-12"]];
  const todayDiff = acrossYear.filter(([t, d]) => measuredLabel(t, d) !== todayMeasuredLabel(t, d) || measuredLabel(t, d) !== aimMeasuredLabel(t, d));
  check(
    "ladder roadmap: and Today's goal card's, word for word, across a year too ('measured 20 Dec 2025' on 5 Jan; 'measured Fri' within the week)",
    todayDiff.length === 0 && measuredLabel(lastYear, jan) === "measured 20 Dec 2025" && measuredLabel(iso(2026, 1, 2, 9, 0), jan) === "measured Fri",
    todayDiff.map(([t, d]) => `${measuredLabel(t, d)} · Today ${todayMeasuredLabel(t, d)} · Aim ${aimMeasuredLabel(t, d)}`).join("; ")
  );

  const point = (day: DayKey, g: number, observedAt: string) => ({ day, g, observedAt, bindingClass: "MEASURED" as const, bindingLabel: "cards at level 6+" });
  const entry = (extra: Partial<RoadmapGoalEntry> = {}): RoadmapGoalEntry => ({
    series: [point("2026-10-03", 0.7, iso(2026, 10, 3, 21, 40)), point("2026-10-05", 0.75, iso(2026, 10, 5, 9, 12))],
    ord: 2,
    of: 3,
    zeroReason: null,
    note: null,
    ...extra,
  });
  const open = { dueDay: "2026-12-13", closed: null, g: 0.75 };
  const base = roadmapRowCopy(entry(), open, today);
  check("ladder roadmap: the quiet chip 'Roadmap · milestone 2 of 3'", base.chip === "Roadmap · milestone 2 of 3", String(base.chip));
  check("ladder roadmap: the binding reading's time is the last stored point on or before today", base.measured === "measured 09:12", String(base.measured));
  check("ladder roadmap: no note, no note line", base.note === null);
  const pastDue = roadmapRowCopy(entry(), { dueDay: "2026-10-04", closed: null, g: 0.7 }, today);
  check("ladder roadmap: past its due day, the time is the due day's reading (goalAsOf), never a later one", pastDue.measured === "measured Sat", String(pastDue.measured));
  const steps = roadmapRowCopy(entry(), { ...open, g: 0.5 }, today);
  check("ladder roadmap: when the steps set g (below the reading), no reading binds, so no time is shown (as on Today)", steps.measured === null && steps.chip === "Roadmap · milestone 2 of 3");
  const reset = roadmapRowCopy(entry({ series: [], note: "measures removed by a reset" }), open, today);
  check("ladder roadmap: a reset-archived roadmap's goal shows its note and no time (no reading)", reset.note === "measures removed by a reset" && reset.measured === null && reset.chip === "Roadmap · milestone 2 of 3");
  // A dropped milestone whose "Start again" copy has started (isSupersededRow): R1 empties its series and
  // says why; the ladder shows that note word for word, no time and no %.
  const superseded = roadmapRowCopy(entry({ series: [], note: "replaced by Start again" }), { ...open, g: null }, today);
  check("ladder roadmap: a goal replaced by its Start again copy shows that note, no time", superseded.note === "replaced by Start again" && superseded.measured === null);
  check("ladder roadmap: a blank note reads as none", roadmapRowCopy(entry({ note: "  " }), open, today).note === null);
  const closed = roadmapRowCopy(entry(), { dueDay: "2026-12-13", g: 0.75, closed: { paid: 0, depth: 0, day: "2026-10-04", why: "it states 0 MP" } }, today);
  check("ladder roadmap: a closed goal shows no time", closed.measured === null);
  const none = roadmapRowCopy(null, open, today);
  check("ladder roadmap: every other goal gets no roadmap line", none.chip === null && none.measured === null && none.note === null);

  // As goals-server builds it: the stated line folds the zero reason (goals.ts statedPayoutLine).
  const item: GoalLadderItem = {
    id: "g-rm",
    title: "Risk and position sizing",
    horizon: "MID",
    track: "CRAFT",
    stated: 0,
    copy: statedPayoutLine("MID", 0, "knowledge is paid by reviews"),
    g: 0.75,
    progressLabel: "tested by your reviews · slowest: cards at level 6+",
    dueDay: "2026-12-13",
    pastDue: false,
    carried: null,
    preview: null,
    closed: null,
    roadmap: entry({ zeroReason: "knowledge is paid by reviews" }),
  };
  check("ladder roadmap: roadmapEntryOf reads the attached entry, and null on an ordinary goal", roadmapEntryOf(item)?.ord === 2 && roadmapEntryOf({ ...item, roadmap: undefined }) === null);
  const row = goalRowCopy(item, true, today);
  check(
    "ladder roadmap: the row's meta ends with the reading's time",
    row.meta === "Mid · Craft · 75% · tested by your reviews · slowest: cards at level 6+ · due 13 Dec · measured 09:12",
    row.meta
  );
  check("ladder roadmap: the row states the folded 'pays nothing · knowledge is paid by reviews' once life counts, and carries the chip", row.pays === "pays nothing · knowledge is paid by reviews" && row.chip === "Roadmap · milestone 2 of 3" && row.note === null, String(row.pays));
  check("ladder roadmap: before life counts the row states nothing, the zero reason included", goalRowCopy(item, false, today).pays === null);
  const plain = goalRowCopy({ ...item, roadmap: undefined, copy: statedPayoutCopy("MID"), stated: 6, progressLabel: "3 of 5 steps" }, true, today);
  check("ladder roadmap: an ordinary goal's row is unchanged (no chip, no note, no time)", plain.chip === null && plain.note === null && plain.meta === "Mid · Craft · 75% · 3 of 5 steps · due 13 Dec" && plain.pays === "pays ⬡ 6 × progress from 70%", plain.meta);
  const html = renderToStaticMarkup(
    createElement(GoalLadder, {
      ladder: { open: [item, { ...item, id: "g-plain", roadmap: undefined, title: "Read 12 books", progressLabel: "4 of 12 books" }], closed: [] },
      launched: true,
      today,
      mastered: 3,
      tiers: { established: 1, highest: null, highestField: null },
      rungs: null,
      pays: { points: 5, level: 12 },
    })
  );
  check("ladder roadmap: the chip renders once, as a kit .chip, and the plain goal has none", (html.match(/Roadmap · milestone 2 of 3/g) ?? []).length === 1 && /<span class="chip">Roadmap · milestone 2 of 3<\/span>/.test(html));
  const resetHtml = renderToStaticMarkup(
    createElement(GoalLadder, {
      ladder: { open: [{ ...item, g: null, progressLabel: "not measured", roadmap: entry({ series: [], note: "measures removed by a reset" }) }], closed: [] },
      launched: true,
      today,
      mastered: 0,
      tiers: { established: 0, highest: null, highestField: null },
      rungs: null,
      pays: { points: 5, level: 12 },
    })
  );
  check("ladder roadmap: the reset note renders, and an unmeasured goal shows no %", resetHtml.includes("measures removed by a reset") && !/\d%/.test(resetHtml));
  const supersededHtml = renderToStaticMarkup(
    createElement(GoalLadder, {
      ladder: { open: [{ ...item, g: null, progressLabel: "not measured", roadmap: entry({ series: [], note: "replaced by Start again" }) }], closed: [] },
      launched: true,
      today,
      mastered: 0,
      tiers: { established: 0, highest: null, highestField: null },
      rungs: null,
      pays: { points: 5, level: 12 },
    })
  );
  check("ladder roadmap: the superseded goal's note renders once, with no % and no time", (supersededHtml.match(/replaced by Start again/g) ?? []).length === 1 && !/\d%/.test(supersededHtml) && !/measured \d/.test(supersededHtml));
  // The ladder with nothing in it, and the main goal under the crest (Brain › Goals, goal-day-server loadMainGoal).
  {
    const none = { ladder: { open: [], closed: [] }, mastered: 0, tiers: { established: 0, highest: null, highestField: null }, rungs: { Seeded: 0, Forming: 0, Established: 0, Automatic: 0 } };
    const card = (over: Partial<typeof none>) => renderToStaticMarkup(createElement(MasteryCard, { ...none, ...over, launched: true, today, pays: { points: 5, level: 12 } })).replace(/<!-- -->/g, "");
    check("ladder: with no goal, idea, Field tier or habit there is no card at all, read or not (the way to set a goal is under the crest)", card({}) === "" && renderToStaticMarkup(createElement(MasteryCard, { ...none, ladder: null, rungs: null, launched: true, today, pays: { points: 5, level: 12 } })) === "" && !ladderRows(none).any);
    check(
      "ladder: each row waits for its first; none reads 0 or 'No … yet'",
      card({ mastered: 1 }).includes("<b>1 idea mastered</b>") && (card({ mastered: 1 }).match(/class="mo"/g) ?? []).length === 1 && card({ tiers: { established: 0, highest: "Familiar", highestField: "Maths" } as unknown as typeof none.tiers }).includes("Highest: Maths, Familiar.") && card({ rungs: { ...none.rungs, Seeded: 2, Automatic: 1 } }).includes("<b>3 habits</b>") && card({ rungs: { ...none.rungs, Seeded: 2, Automatic: 1 } }).includes("Automatic 1 · Seeded 2") &&
        !/>0 |No Field|No goals|No habits/.test(card({ mastered: 1 }))
    );
    check("ladder: the captured goals are titled apart from the main goal", (html.match(/Goals from Today/g) ?? []).length === 1 && !card({ mastered: 1 }).includes("Goals from Today"));
    const main: MainGoal = { id: "g1", goal: "Ten pull-ups", standing: "Milestone 2 of 3: Hang", milestone: { key: "0.1", name: "Hang", n: 2, of: 3 }, stage: { n: 1, of: 1 }, passed: 1, known: 0, planned: 3, practised: 80, needed: 360, cards: { added: 12, learned: 8, planned: 12 }, earned: false, practice: null, test: null, practisedToday: false, testOwed: false, today, finished: false };
    const now = (view: MainGoalView | null) => renderToStaticMarkup(createElement(GoalNow, { view })).replace(/<!-- -->/g, "");
    const of = (over: Partial<MainGoal>) => now({ main: { ...main, ...over }, ready: 0, any: true });
    check("main goal: its words, where it stands, the practice and the cards, what comes next, one link to its page", ["Ten pull-ups", "Milestone 2 of 3: Hang", "1 h 20 min of 6 h practised. 8 of 12 cards learned.", "The practice is not in your day.", 'href="/library/goals/g1"', 'role="meter"'].every((w) => of({}).includes(w)), of({}));
    const still = { milestone: null, practised: 0, needed: 0, cards: { added: 0, learned: 0, planned: 0 } };
    check("main goal: with no milestone under way it says why, and draws no meter", [of({ ...still, standing: "Stage 2 of 3 is ready to plan" }), of({ ...still, standing: "Being planned" }), of({ ...still, standing: "Done", finished: true })].every((h, i) => h.includes(["Stage 2 of 3 is ready to plan", "Being planned", "Goal reached. Choose the next one."][i]) && !h.includes('role="meter"')));
    check("main goal: none is, but one could be; none at all; and a failed read says nothing", now({ main: null, ready: 1, any: true }).includes("Pick one and its practice joins your day.") && now({ main: null, ready: 0, any: false }).includes("<b>No goal yet</b><span>Set one and its practice joins your day.</span>") && !now({ main: null, ready: 0, any: true }).includes("No goal yet") && now(null) === "");
    const page = codeOf(read("src/app/you/page.tsx"));
    const road = of({ milestone: { key: "0.1", name: "Hang", n: 2, of: 3 }, near: { before: "Grip", after: "Pull" }, pays: { xp: 80, mp: 12, after: 0 } });
    check(
      "main goal: the road just around it (before, here, next) under the link, and what passing pays; neither on a finished goal",
      (road.match(/class="gl-stop"/g) ?? []).length === 3 && road.indexOf("gl-road") > road.indexOf("</a>") && ["Grip", "You are here", "Pull"].every((w) => road.includes(w)) && road.includes('<p class="you-pays">Passing pays 80 XP and 12 MP.</p>') && !/gl-road|you-pays/.test(of({ ...still, finished: true, near: { before: "Grip", after: null }, pays: { xp: 80, mp: 12, after: 0 } }))
    );
    const css = read("src/components/home/you.css");
    check("main goal: large (28 px), a 44 px target with its focus seen", /\.you-goal > b \{ font: 300 28px\/34px/.test(css) && /\.you-goal \{[^}]*min-height: 44px/.test(css) && /\.you-goal:focus-visible \{ outline: 2px solid var\(--focus\)/.test(css));
    check("main goal: the first thing under the hero, read beside the one wave", /<\/CharacterHero>\s*<div className="you-col">\s*\{year\.length > 0 \? <YearNow goals=\{year\} \/> : <GoalNow view=\{goal\} \/>\}\s*<YouDays /.test(page) && page.indexOf("const goalRead = loadMainGoal(userId, now);") > 0 && page.indexOf("const goalRead = ") < page.indexOf("await Promise.all(["));
  }

  // The reward system (4.8): the hero, the offers, the days and the purse.
  {
    const heroOf = (xp: number, over: Partial<Parameters<typeof CharacterHero>[0]> = {}, kids: ReactNode = null) => {
      const level = levelOf(xp);
      return renderToStaticMarkup(createElement(CharacterHero, { level, title: "Apprentice", epithet: "of the Open Page", transcendent: false, distance: titleDistance(levelsAt(level)), tracks: null, ...over }, kids)).replace(/<!-- -->/g, "");
    };
    const five = heroOf(165);
    const order = ['class="you-sky"', 'class="crest', '<h2 id="who">Apprentice</h2>', "of the Open Page", 'data-size="you"', "XP to level 6", "Student at level 6"].map((w) => five.indexOf(w));
    check("hero: the sky, the crest at 96, the title and epithet, the level bar with the XP to go, then the next title", order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])) && /class="crest[^>]*width="96"/.test(five) && five.includes('aria-label="Level 5'), order.join(", "));
    check("hero: one level, said in XP; no percent, no life MP, no card around it", !/% to level|life MP|Character level|class="card/.test(five.replace(/aria-valuetext="[^"]*"/, "")) && (five.match(/role="meter"/g) ?? []).length === 1);
    const none = heroOf(0, { title: "Novice" });
    check("hero: before the first XP there is no sky, no number and no zero; one line says what fills the bar", !/you-sky|role="meter"|>0<|to level|at level/.test(none.replace(/<div class="rw-lv-row" aria-hidden="true">[\s\S]*?<\/div>/, "")) && none.includes("Anything you do fills this bar."), none);
    check("hero: an Ultimate says so in place of a next title", heroOf(165, { transcendent: true }).includes("Beyond the level ladder: an Ultimate emblem is yours."));

    const page = codeOf(read("src/app/you/page.tsx"));
    const order2 = ["<CharacterHero ", "<YouOffers ", "<GoalNow ", "<YouDays ", "<YouPurse ", "<ReadyCallout ", "<StatusPanel ", "<AttributeRadar ", "<LifeNote ", "<MasteryCard"].map((w) => page.indexOf(w)).concat(page.lastIndexOf("you-aim-link"));
    check("order: the hero with its offers, the goal, the days, what you hold; then the attributes, the traits, and goals and mastery", order2.every((n, i) => n > 0 && (i === 0 || n > order2[i - 1])), order2.join(", "));
    const css = read("src/components/home/you.css");
    check(
      "order: on a phone one list with the month between the traits and the mastery, read in the order it shows; from 760 px two columns under a hero across both",
      /\.you-sheet \{ display: flex; flex-direction: column;[^}]*reading-flow: flex-visual;/.test(css) && /\.you-col \{ display: contents; \}/.test(css) && /\.you-month \{ order: 1; \}/.test(css) && /\.you-after \{ order: 2;/.test(css) && /\.you-hero \{ position: relative; grid-column: 1 \/ -1;/.test(css) &&
        /@container main \(min-width: 760px\) \{\s*\.you-sheet \{ display: grid; grid-template-columns:/.test(css) && /<div className="you-month">\s*<MonthDoneCard/.test(page) && /<div className="you-after">\s*<MasteryCard/.test(page)
    );

    const inert = { learnPerk: async () => ({ ok: true as const }), pickFreeEmblem: async () => ({ ok: true as const }) };
    const offers = (p: number, e: number) => renderToStaticMarkup(createElement(YouOffers, { points: p, perks: p > 0 ? PERK_OFFERS : [], picks: e, emblems: e > 0 ? GIFTS : [], gift: 5, ...inert }));
    check("offers: only when there is one to take, counted in plain words, each a 56 px button that opens a sheet", offers(0, 0).indexOf("you-offer") < 0 && offers(1, 1).includes("1 skill point: pick a perk") && offers(1, 1).includes("A gift for level 5: pick one") && offers(3, 2).includes("3 skill points: pick a perk") && offers(3, 2).includes("2 gifts: pick one") && (offers(1, 1).match(/<button type="button" class="you-offer" aria-haspopup="dialog"/g) ?? []).length === 2 && /\.you-offer \{[^}]*min-height: 56px/.test(css));
    check("offers: points with nothing to buy offer nothing", !renderToStaticMarkup(createElement(YouOffers, { points: 2, perks: [], picks: 0, emblems: [], ...inert })).includes("you-offer"));
    const offersSrc = codeOf(read("src/components/home/YouOffers.tsx"));
    check("offers: the choice is PickStage, writing through learnPerk and pickFreeEmblem with a refresh; what it offers holds still while it is open", /<PickStage key=\{up\.kind\} \{\.\.\.\(up\.kind === "emblem" && stale && emblems\.length > 0 \? \{ \.\.\.up, level: gift, offers: emblems \} : up\)\}/.test(offersSrc) && /pickFreeEmblem\(code, REFRESH\)\.then\(gone\) : learnPerk\(code, REFRESH\)/.test(offersSrc) && /REFRESH = \{ refresh: true \}/.test(offersSrc));
    check("offers: they come from loadMomentum's own days, points and offer, and loadEmblemPicks at the one level", /<YouOffers points=\{live\?\.points\.left \?\? 0\} perks=\{live\?\.perkOffer \?\? \[\]\} picks=\{picks\?\.left \?\? 0\} emblems=\{picks\?\.offer \?\? \[\]\} gift=\{picks\?\.level\} seen=\{offersSeen\} \{\.\.\.OFFER_ACTIONS\} \/>/.test(page) && /loadMomentum\(userId, today, \{ now, collect: true \}\)\.catch\(\(\) => null\)/.test(page) && /loadLevel\(userId\)\s*\.then\(\(l\) => loadEmblemPicks\(userId, l\.level\)\)/.test(page));

    const counts = { lines: [{ key: "tasks", text: "9 tasks done", last: null }], note: null } as never;
    const days = (d: Parameters<typeof YouDays>[0]["days"], g: Parameters<typeof YouDays>[0]["growth"] = null) => renderToStaticMarkup(createElement(YouDays, { days: d, growth: g })).replace(/<!-- -->/g, "");
    const kept = days(daysOf("ddrd..."), counts);
    check("days: 'Day 12', the week, its medal and what is left to the next, then the last 30 days", [">Day 12</h2>", 'class="rw-week"', 'data-kind="medal-bronze"', "Bronze week.", "Last 30 days", "9 tasks done"].every((w, i, all) => kept.includes(w) && (i === 0 || kept.indexOf(w) > kept.indexOf(all[i - 1]))), kept);
    check("days: nothing before the first deed, and no word of a run, a miss or a streak", days(daysOf("...o...", { total: 0, count: 0 })) === "" && days(null, { lines: [], note: null } as never) === "" && !/streak|run|miss|lost|broken|in a row/i.test(kept.replace(/aria-label="[^"]*"/g, "")));

    const purse = (balance: number, owned: number) => renderToStaticMarkup(createElement(YouPurse, { balance, owned })).replace(/<!-- -->/g, "");
    check("purse: one line, the MP and the emblems, each only once there is any; nothing with neither", purse(0, 0) === "" && purse(46, 2).includes("46</b> MP") && purse(46, 2).includes("2</b> emblems") && purse(0, 1).includes("1</b> emblem<") && !purse(0, 1).includes("MP") && !purse(3, 0).includes("emblem") && /class="purse" href="\/skills"/.test(purse(3, 0)));

    const mine = ["CharacterHero.tsx", "YouLevel.tsx", "YouOffers.tsx", "YouDays.tsx", "GoalNow.tsx", "DayCards.tsx", "StatusPanel.tsx"].map((n) => codeOf(read(`src/components/home/${n}`))).join("\n");
    const said = [...mine.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)<|"([A-Z][^"\n]*)"|`([^`\n]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]).join("\n");
    check("words: You never says streak, momentum, quest, lost, failed or broken", !/\b(?:streak|momentum|quest|lost|failed|broken)\b/i.test(said), (/.*\b(?:streak|momentum|quest|lost|failed|broken)\b.*/i.exec(said) ?? [""])[0]);
  }
  const ladderSrc = codeOf(read("src/components/home/GoalLadder.tsx"));
  check("ladder roadmap: GoalLadder reads no roadmap module (only the entry goals-server attaches)", !/from "@\/lib\/roadmap-|from "@\/components\/roadmap\//.test(ladderSrc));
  // Fix round 2 (lane T's handoff): one rule for a goal's "measured …" on Today and on the ladder.
  check(
    "ladder roadmap: the ladder's 'measured …' is Today's own rule (today-board measuredLabelOf), not a copy",
    /import \{ measuredLabelOf \} from "@\/lib\/today-board";/.test(ladderSrc) && /export function measuredLabel\([^)]*\)[^{]*\{\s*return measuredLabelOf\(observedAt, today, tz\);\s*\}/.test(ladderSrc) && !/Intl\.DateTimeFormat/.test(ladderSrc)
  );
}

// 9b. The three sections (Ideas, Tasks, Body): the Aim card moved to Ideas › Roadmap, and Character draws
// the Full day moved off Today (day-cards.ts): one wave, under the attributes, no Suspense, never an error page.
{
  const you = read("src/app/you/page.tsx");
  const youCode = codeOf(you);
  check(
    "aim card (moved): /you draws no AimCard and reads no aim (no loadAimCard, cookies, aimPromptOf or longGoalSeedOf); one quiet link to the roadmap keeps its you-aim mark",
    !/<AimCard\b|loadAimCard|aimCardOrNull|cookies\(\)|aimPromptOf|longGoalSeedOf|AIM_PROMPT_COOKIE/.test(youCode) &&
      /<div className="card you-aim-link" data-tour="you-aim">\s*<Link className="collapsed" href=\{ROADMAP_HREF\}>/.test(youCode) &&
      (youCode.match(/data-tour="you-aim"/g) ?? []).length === 1
  );
  check(
    "day cards: loadSheet and the Full day's reads (Today's cached board and its streak; each caught to none) load in one Promise.all",
    /Promise\.all\(\[\s*loadSheet\(userId, now\),\s*loadTodayBoard\(userId, today, now\)\.catch\(\(\) => null\),\s*getDailyStreak\(userId\)\.catch\(\(\) => null\)\s*\]\)/.test(youCode) &&
      (youCode.match(/Promise\.all\(/g) ?? []).length === 1
  );
  check("day cards: dayCardsOf is called only inside dayCardsOrNull's try", (youCode.match(/\bdayCardsOf\(/g) ?? []).length === 1 && /function dayCardsOrNull[\s\S]*?try \{\s*return dayCardsOf\(board, streak\);\s*\} catch/.test(youCode));
  const hero = youCode.indexOf("<CharacterHero");
  const radar = youCode.indexOf("<AttributeRadar");
  const cards = youCode.indexOf("{day && <DayCards view={day} />}");
  const ready = youCode.indexOf("{s.ready && <ReadyCallout");
  // Re-pinned for the reward system (4.8, 1280 px): two columns under the hero, the goal, the days and the month left, and
  // right the attributes, the traits and the Full day. The card also takes the avatar (its targets and the Edit avatar sheet).
  const STATUS_TAG = "<StatusPanel panel={status} avatar={avatar ? { view: avatar, today, actions: AVATAR_ACTIONS } : null} />";
  const status = youCode.indexOf(STATUS_TAG);
  const second = youCode.indexOf('<div className="you-col">', youCode.indexOf("<GoalNow "));
  check(
    "day cards: the second column is the attributes, then the traits once there is one, then the Full day; what is ready to unlock stands with what you hold, before them",
    hero >= 0 && ready > hero && second > ready && status > second && radar > status && cards > radar && /\{s\.top\.length > 0 && \(\s*<AttributeRadar /.test(youCode) && youCode.slice(second + 26, status).trim() === "" && !/\bLifeTracks\b/.test(youCode)
  );
  check(
    // Re-pinned for blueprint P5: the skills are the panel's fourth input, read beside the wave (a failed read counts none).
    // Re-pinned for P28: the conditions are its fifth, read beside the wave too (null at once while DECAY_LAUNCH_DAY is
    // off, and on a failed read: then no row carries a condition).
    "status (P1, P4, P5, P28): its rows come from the sheet's own life view and Knowledge row with the avatar's targets, the skills and the conditions (statusPanelOf(s.life, s.knowledge, avatar, skills, conditions)), and the avatar beside the one wave, which reads the won deals itself when a target needs them (a failed read: no targets, no skill counted, no condition, never an error page)",
    /const status = statusPanelOf\(s\.life, s\.knowledge, avatar, skills \? skills\.skills : null, basis \? attributeConditionsOf\(basis\) : null\);/.test(youCode) &&
      /const conditionRead = loadConditionBasis\(userId, now\)\.catch\(\(\) => null\);/.test(youCode) &&
      youCode.indexOf("const conditionRead = ") < youCode.indexOf("await Promise.all([") &&
      /const skillsRead = loadSkills\(userId, \{ fields: false \}\)\.catch\(\(\) => null\);/.test(youCode) &&
      youCode.indexOf("const skillsRead = ") < youCode.indexOf("await Promise.all([") &&
      /const avatarRead = loadAvatar\(userId, now\)\.catch\(\(\) => null\);/.test(youCode) &&
      youCode.indexOf("const avatarRead = ") < youCode.indexOf("await Promise.all([") &&
      !/loadCapitalDeals|capitalPanelOf/.test(youCode)
  );
  check("day cards: no Suspense on /you (the cards arrive with the sheet; nothing shifts)", !/Suspense/.test(youCode));
  check(
    "day cards: the cards and the month read the life day from the page's own `now` (todayKey(now)), so nothing reads the client's clock and hydration agrees at the 04:00 turn",
    /const today = todayKey\(now\);/.test(youCode) &&
      /import \{ todayKey \} from "@\/lib\/life-day";/.test(youCode) &&
      /loadTodayBoard\(userId, today, now\)/.test(youCode) &&
      /<MonthDoneCard today=\{today\}/.test(youCode)
  );
  check("loading: only the parts that are always there hold a place (the hero, the goal, the days, the attributes): one card, no aim, no radar, calendar or mastery", !/aim/i.test(read("src/app/you/loading.tsx")) && (codeOf(read("src/app/you/loading.tsx")).match(/<SkeletonCard/g) ?? []).length === 1);
  {
    const sheet = read("src/app/you/_lib/sheet.ts");
    check("aim card (rev 4): _lib/sheet.ts is untouched by the aim (no invite, seed or switch read in it)", !/roadmap-invite|aimSuggestions|longGoalSeed|AIM_PROMPT/.test(sheet));
  }
  // The prompt rule the Ideas lead's aim line and Settings read (lane 0's aimPromptOf): the stored no, the legacy cookie, the snooze.
  {
    const today: DayKey = "2026-12-22";
    check(
      "aim card (rev 4): aimPromptOf gives ASK with nothing set, OFF for the stored no or a legacy 'off' cookie, LATER inside a snooze and ASK after it",
      aimPromptOf(undefined, null, today) === "ASK" &&
        aimPromptOf(undefined, false, today) === "OFF" &&
        aimPromptOf("off", true, today) === "OFF" &&
        aimPromptOf(laterCookieValue(addDays(today, -27)), null, today) === "LATER" &&
        aimPromptOf(laterCookieValue(addDays(today, -AIM_LATER_DAYS)), null, today) === "ASK" &&
        AIM_PROMPT_COOKIE === "xtnl-aim-prompt"
    );
    // The fix round's HIDDEN (lane 0): the LATER line's × writes 'hide:<day>', which quiets the aim suggestions for
    // AIM_LATER_DAYS from that tap; the stored no still wins.
    check(
      "aim card (fix round): a 'hide:' cookie gives HIDDEN for AIM_LATER_DAYS from the tap, then ASK; the stored no still gives OFF",
      aimPromptOf(hideCookieValue(today), null, today) === "HIDDEN" &&
        aimPromptOf(hideCookieValue(addDays(today, -(AIM_LATER_DAYS - 1))), true, today) === "HIDDEN" &&
        aimPromptOf(hideCookieValue(addDays(today, -AIM_LATER_DAYS)), null, today) === "ASK" &&
        aimPromptOf(hideCookieValue(today), false, today) === "OFF"
    );
  }
  // The fallback week quest freeze (F14, RENDER) left /you with the Aim card: Today, the Ideas landing and the roadmap
  // page each freeze an unfrozen week after the response; /you's one after() is the snapshot, then the life chain.
  check(
    "freeze: /you schedules no roadmap write (its one after() is the snapshot, then the life chain); Today, the Ideas landing and the roadmap page freeze an unfrozen week (RENDER)",
    !/freezeWeekQuests/.test(youCode) &&
      (youCode.match(/\bafter\(/g) ?? []).length === 1 &&
      ["src/app/today/page.tsx", "src/app/review/page.tsx", "src/app/you/roadmap/page.tsx"].every((f) => /freezeWeekQuests\(userId, now, "RENDER"\)/.test(codeOf(read(f))))
  );
  check("aim card: the page calls no other roadmap writer", !/recordRoadmapReadings|finalizeQuestWeeks|recordCardsForReview|recordPracticeForTemplate|questWeekInsertOp/.test(youCode));
}

/** Runs the page's own guard (dayCardsOrNull, transpiled from its source) against missing reads, a failing and a working builder. */
async function dayCardsGuardChecks() {
  const src = read("src/app/you/page.tsx");
  const fn = /function dayCardsOrNull[\s\S]*?\r?\n\}\r?\n/.exec(src)?.[0] ?? "";
  if (!fn) {
    check("day cards: the page's guard can be read", false, "dayCardsOrNull not found");
    return;
  }
  const js = ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  type Guard = (board: unknown, streak: unknown) => unknown;
  const quiet = { error: () => undefined };
  const make = (builder: (board: unknown, streak: unknown) => unknown) => new Function("dayCardsOf", "console", `${js}\nreturn dayCardsOrNull;`)(builder, quiet) as Guard;
  const view = { streak: { count: 3 } };
  const ok = make(() => view);
  const thrown = make(() => {
    throw new Error("bad board");
  })({}, {});
  check("day cards: a missing board or streak read renders the sheet without the cards (the guard gives null)", ok(null, {}) === null && ok({}, null) === null);
  check("day cards: a failure building them renders the sheet without them (null, never a throw); a built view passes through", thrown === null && ok({}, {}) === view);
}

// 9c. The Aim card states on /dev/style/art/you (seam 18): pure fixtures through the roadmap's builders.
{
  const today: DayKey = "2026-12-22";
  const fixtures = aimCardFixtures(today);
  const keys = fixtures.map((f) => f.key);
  const needed = ["draft", "accepted", "active", "new-rank", "fallen", "replan", "past-due", "done"];
  check("aim fixtures: the spec's states after the empty card are all there", needed.every((k) => keys.includes(k as (typeof keys)[number])), needed.filter((k) => !keys.includes(k as (typeof keys)[number])).join(", "));
  // Revision 4 (F-R4-1, F-R4-2): the empty card's seven states replace rev 3's one line, and the closed aims lead somewhere.
  const rev4Empty = ["empty-ask", "empty-ask-seed", "empty-ask-last-aim", "empty-ask-continue", "empty-later", "empty-later-last-aim", "empty-off"];
  const rev4Done = ["done-reached", "done-30", "done-unreached"];
  check("aim fixtures (rev 4): the empty card's seven states are there", rev4Empty.every((k) => keys.includes(k as (typeof keys)[number])), rev4Empty.filter((k) => !keys.includes(k as (typeof keys)[number])).join(", "));
  // The fix round's empty states: the tallest ASK once the seed hides while text is typed (lens 3), HIDDEN
  // (lane 0's 'hide:<day>') with and without a last aim, and OFF with a last aim (F-R4-2: it never vanishes).
  const fixEmpty = ["empty-ask-seed-last-aim", "empty-hidden", "empty-hidden-last-aim", "empty-off-last-aim"];
  check("aim fixtures (fix round): the tallest ASK with an empty box, HIDDEN with and without a last aim, and OFF with a last aim are there", fixEmpty.every((k) => keys.includes(k as (typeof keys)[number])), fixEmpty.filter((k) => !keys.includes(k as (typeof keys)[number])).join(", "));
  check("aim fixtures (rev 4): done 3 days after a reach, done 30 days ago and done unreached are there", rev4Done.every((k) => keys.includes(k as (typeof keys)[number])), rev4Done.filter((k) => !keys.includes(k as (typeof keys)[number])).join(", "));
  check("aim fixtures (rev 4): rev 3's single 'empty' line is gone", !keys.includes("empty" as (typeof keys)[number]));
  // The fix round's states: a re-plan waiting on an active plan, between milestones (ACTIVE, not
  // ACCEPTED), and a "Start again" copy whose milestone already paid (LINEAGE_PAID with its day).
  // Fix round 2 adds an ACCEPTED card whose latest reading is not the acceptance's (accepted-later).
  const fixRound = ["replan-waiting", "between", "paid-lineage", "accepted-later"];
  check("aim fixtures: the fix rounds' states are there too", fixRound.every((k) => keys.includes(k as (typeof keys)[number])), fixRound.filter((k) => !keys.includes(k as (typeof keys)[number])).join(", "));
  check("aim fixtures: every key is unique", new Set(keys).size === keys.length);
  /** Facts a fixture can't hold on its own today (the impossible-facts class the review found in R5's fixtures). */
  const impossible = (v: AimCardView): string[] => {
    const out: string[] = [];
    const dayOf = (isoAt: string) => dayKeyOf(new Date(isoAt));
    if (v.measuredAt && dayOf(v.measuredAt) > today) out.push(`measured ${v.measuredAt}, after today`);
    if (v.proficiency && dayOf(v.proficiency.measuredAt) > today) out.push(`Proficiency measured ${v.proficiency.measuredAt}, after today`);
    if (v.targetDay && v.targetDay <= today && v.state !== "DONE") out.push(`aim date ${v.targetDay} is not ahead`);
    for (const d of [v.reachedDay, v.doneDay, v.rank?.newSince ?? null]) if (d && d > today) out.push(`${d} is after today`);
    if (v.rank?.newSince && addDays(v.rank.newSince, RANK_NEW_DAYS) <= today) out.push(`new since ${v.rank.newSince}, longer ago than ${RANK_NEW_DAYS} days`);
    const ms = v.milestone;
    if (ms) {
      if (ms.ord > ms.of) out.push(`milestone ${ms.ord} of ${ms.of}`);
      if (ms.dueDay && (ms.status === "PAST_DUE" || v.state === "PAST_DUE" ? ms.dueDay >= today : ms.dueDay < today)) out.push(`${ms.status} milestone due ${ms.dueDay}`);
      if (ms.reachedDay && ms.reachedDay > today) out.push(`milestone reached ${ms.reachedDay}, after today`);
      if (ms.countsFrom && ms.countsFrom <= today) out.push(`a pending reach counting from ${ms.countsFrom}, not ahead`);
      if (ms.pace?.kind === "on-pace" && "day" in ms.pace && ms.dueDay && ms.pace.day > ms.dueDay) out.push(`on pace for ${ms.pace.day}, after its due day ${ms.dueDay}`);
      if (ms.percent != null && ms.headline && ms.percent !== Math.floor(100 * Number(ms.headline.value) + 1e-9)) out.push(`headline ${ms.percent}% ≠ its value`);
      if (ms.status === "PLANNED" && !ms.start) out.push("a planned milestone without its Start line");
      if (ms.status !== "PLANNED" && ms.start) out.push("a Start line on a started milestone");
      if (ms.start?.givesRank && v.rank && AIM_RANKS.indexOf(ms.start.givesRank) <= v.rank.index) out.push(`Start offers ${ms.start.givesRank}, already held`);
      if (ms.start && ms.start.stated > 0 && ms.start.zeroReason) out.push("a stated ⬡ with a zero reason");
      if (ms.start && ms.start.stated === 0 && !ms.start.zeroReason) out.push("states 0 with no reason");
      if (ms.start?.paidOn && (ms.start.zeroReason !== "LINEAGE_PAID" || ms.start.paidOn >= today)) out.push(`paid on ${ms.start.paidOn} without LINEAGE_PAID, or not before today`);
      if (ms.titleClass == null) out.push("milestone title has no class (provenanceOf)");
      // Fix round 2: a title's struck spans lie inside it, in order, and only Gemini's unchecked words
      // carry them (a NUMBER title can't be kept: TITLE_NUMBER), never the user's.
      const spans = ms.titleStruck ?? [];
      if (spans.some(([a, b], i) => a < 0 || b <= a || b > ms.title.length || (i > 0 && a < spans[i - 1][1]))) out.push(`title struck spans ${JSON.stringify(spans)} outside "${ms.title}"`);
      if (spans.length > 0 && ms.titleClass !== "DRAFT") out.push(`a ${ms.titleClass} title with struck numbers`);
    }
    if (v.weekQuests && (v.weekQuests.done > v.weekQuests.total || v.state !== "ACTIVE" || ms?.status === "PLANNED")) out.push("week quests without a started milestone");
    if (v.draftItems != null && v.state !== "DRAFT" && v.state !== "ACTIVE") out.push(`draft items on a ${v.state} card`);
    // Fix round 2: acceptedDay is the current version's acceptance day, set on every card after one
    // (R4 fills it from RoadmapAcceptance.day), never ahead, and an ACCEPTED card's reading is never
    // older than its acceptance (readings are written only for an accepted roadmap).
    const accepted = v.state === "ACCEPTED" || v.state === "ACTIVE" || v.state === "PAST_DUE" || v.state === "DONE";
    if (accepted && !v.acceptedDay) out.push(`a ${v.state} card with no acceptance day`);
    if (!accepted && v.acceptedDay) out.push(`an acceptance day on a ${v.state} card`);
    if (v.acceptedDay && v.acceptedDay > today) out.push(`accepted ${v.acceptedDay}, after today`);
    if (v.state === "ACCEPTED" && v.acceptedDay && v.proficiency && dayOf(v.proficiency.measuredAt) < v.acceptedDay) out.push(`Proficiency measured ${v.proficiency.measuredAt}, before the acceptance on ${v.acceptedDay}`);
    // Revision 4 (F-R4-1, F-R4-2), as R4's loadAimCard fills the card:
    // - the empty card holds no roadmap; its last aim is the latest DONE roadmap's, closed AIM_DONE_SHOW_DAYS or more ago
    //   (before that the DONE card leads), with its rank named by aimRankName;
    // - a DONE card leads only within AIM_DONE_SHOW_DAYS of its done day, and is done no earlier than it was reached;
    // - the held depth is confirmed REACH_CONFIRM_DAYS after the reach, and never ahead.
    if (v.state === "EMPTY" && (v.roadmapId || v.aim || v.rank || v.milestone)) out.push("an EMPTY card holding a roadmap");
    if (v.lastAim) {
      if (v.state !== "EMPTY") out.push(`a last aim on a ${v.state} card`);
      if (v.lastAim.rankName !== aimRankName(v.lastAim.rankIndex)) out.push(`last aim's rank ${v.lastAim.rankName} ≠ index ${v.lastAim.rankIndex}`);
      if (v.lastAim.day > addDays(today, -AIM_DONE_SHOW_DAYS)) out.push(`last aim on ${v.lastAim.day}, inside the ${AIM_DONE_SHOW_DAYS} days its DONE card leads`);
      if (v.lastAim.reached && v.lastAim.rankIndex < 1) out.push("a reached last aim with no Aim rank");
    }
    if (v.state === "DONE" && v.doneDay && daysBetween(v.doneDay, today) >= AIM_DONE_SHOW_DAYS) out.push(`a DONE card ${daysBetween(v.doneDay, today)} days after its done day (the card is EMPTY by then)`);
    if (v.state === "DONE" && v.reachedDay && v.doneDay && v.doneDay < v.reachedDay) out.push("done before it was reached");
    if (v.heldDepth) {
      if (!v.reachedDay) out.push("a held depth on an aim not reached");
      else if (v.heldDepth.confirmedDay !== addDays(v.reachedDay, REACH_CONFIRM_DAYS)) out.push(`depth confirmed ${v.heldDepth.confirmedDay}, not ${REACH_CONFIRM_DAYS} days after the reach`);
      if (v.heldDepth.confirmedDay > today) out.push(`depth confirmed ${v.heldDepth.confirmedDay}, after today`);
      if (v.reachedDay && addDays(v.reachedDay, RANK_NEW_DAYS) <= today) out.push(`held depth shown ${daysBetween(v.reachedDay, today)} days after the reach (only for ${RANK_NEW_DAYS})`);
    }
    return out;
  };
  for (const f of fixtures) {
    const built = buildAimFixture(f);
    if (!built.view) {
      // Every roadmap builder has landed (fix round 2): a fixture that can't build is a FAIL, never a wait.
      check(`aim fixture ${f.key}: builds`, false, built.waiting);
      continue;
    }
    const v = built.view;
    const percent = v.proficiency?.percent ?? null;
    const change = v.proficiency?.change?.kind ?? null;
    check(`aim fixture ${f.key}: state ${f.expect.state}`, v.state === f.expect.state, v.state);
    check(`aim fixture ${f.key}: Proficiency ${f.expect.percent ?? "none"}`, percent === f.expect.percent, String(percent));
    check(`aim fixture ${f.key}: Aim rank ${f.expect.rank ?? "none"}`, (v.rank?.name ?? null) === f.expect.rank, String(v.rank?.name ?? null));
    check(`aim fixture ${f.key}: change ${f.expect.change ?? "none"}`, change === f.expect.change, String(change));
    if (v.proficiency) check(`aim fixture ${f.key}: Proficiency reads its stored reading's percent, floored`, v.proficiency.percent === Math.floor(100 * v.proficiency.figure.value + 1e-9));
    const bad = impossible(v);
    check(`aim fixture ${f.key}: every fact is possible today`, bad.length === 0, bad.join("; "));
    // R4's rankInputOf: maxScheduled is counted by place (maxScheduledPositionsOf), never by row. A depth plan's
    // top is revision 4's (topRankIndexOfDepth: Paragon needs depth 12, a standard, coverage and production practice).
    if (v.rank && f.rows && !f.depthRank) check(`aim fixture ${f.key}: the top rank on this plan is read from its places`, v.rank.top.index === topRankIndexOf(maxScheduledPositionsOf(f.rows)), `${v.rank.top.name} vs ${maxScheduledPositionsOf(f.rows)} places`);
    if (v.rank && f.depthRank) check(`aim fixture ${f.key}: a depth plan's top rank is topRankIndexOfDepth's`, v.rank.top.index === topRankIndexOfDepth(f.depthRank), `${v.rank.top.name} vs ${aimRankName(topRankIndexOfDepth(f.depthRank))}`);
    if (f.depthRank) check(`aim fixture ${f.key}: a depth plan's milestones carry their stage's rank (rankIndexForStage), never their place`, (f.rows ?? []).every((r, i) => r.rankIndex === PACK_STAGE_RANKS[i]), JSON.stringify((f.rows ?? []).map((r) => r.rankIndex)));
    // The empty card's prompt (F-R4-1), as /you derives it: aimPromptOf over the cookie and the stored switch.
    if (f.expect.prompt) check(`aim fixture ${f.key}: prompt ${f.expect.prompt}`, aimPromptOf(f.empty?.cookie, v.aimSuggestions ?? null, today) === f.expect.prompt, aimPromptOf(f.empty?.cookie, v.aimSuggestions ?? null, today));
    if (v.state === "EMPTY") check(`aim fixture ${f.key}: an empty card names its prompt`, f.expect.prompt != null);
    // A seed is what longGoalSeedOf gives: a title within AIM_MAX, and a target day only inside the aim's span.
    const seed = f.empty?.seed;
    if (seed) check(`aim fixture ${f.key}: the seed is a long goal's, with a fitting target day`, seed.title.length > 0 && seed.title.length <= AIM_MAX && (seed.targetDay == null || (daysBetween(today, seed.targetDay) >= SPAN_MIN_DAYS && daysBetween(today, seed.targetDay) <= SPAN_MAX_DAYS)), JSON.stringify(seed));
    if (v.rank && !f.rows) check(`aim fixture ${f.key}: a ranked fixture names the rows its rank was read from`, false);
    // ACCEPTED: a plan accepted and no milestone ever carried (roadmap-types AimCardState).
    if (f.rows) {
      const carried = f.rows.some((r) => r.status === "STARTING" || r.status === "STARTED");
      if (v.state === "ACCEPTED") check(`aim fixture ${f.key}: ACCEPTED only while no milestone was ever carried`, !carried && (v.rank?.index ?? 0) === 0);
      if (carried && v.milestone?.status === "PLANNED") check(`aim fixture ${f.key}: a planned milestone after a carried one reads ACTIVE, never ACCEPTED`, v.state === "ACTIVE", v.state);
    }
  }
  // The fixture states pin each fix-round rule as R4's loaders apply it (lane 0's helpers).
  {
    const view = (k: string) => buildAimFixture(fixtures.find((f) => f.key === k)!).view;
    const between = view("between");
    if (between)
      check(
        "aim fixture between: milestone 1 reached this week, milestone 2 not started: ACTIVE, with the 'new' Aim rank, the meter and its parts over milestone 2's Start line",
        between.state === "ACTIVE" &&
          between.milestone?.status === "PLANNED" &&
          between.milestone.ord === 2 &&
          between.rank?.newSince === weekStartKeyOf(today) &&
          between.proficiency != null &&
          between.milestone.start?.givesRank === aimRankName(2) &&
          between.weekQuests === null,
        JSON.stringify({ state: between.state, newSince: between.rank?.newSince, ms: between.milestone?.status })
      );
    // Fix round 2: '· n items' is lane 0's one definition, draftNeedsOf(the next milestone).length (R4's
    // undecidedRowsOf, the review footer's "N items left"), read over real draft rows.
    const draft = view("draft");
    const needs = draftNeedsOf(DRAFT_NEXT);
    const label = (m: MilestoneDraft, id: string | null) => (id === m.id ? `title:${m.title}` : (m.items.find((i) => i.id === id)?.label ?? String(id)));
    const needList = needs.map((n) => `${n.need} ${label(DRAFT_NEXT, n.id)}`);
    check(
      "aim fixture draft: '· n items' is draftNeedsOf(milestone 1).length: decide a Domain, map the proposed one, decide a practice and a step, set the checkpoint's bar, in the page's order",
      draft?.draftItems === needs.length &&
        needList.join(" | ") === "DECIDE Risk Management | MAP Backtesting Methods | DECIDE Replay a week of charts | DECIDE Write the entry rules down | SET_BAR Rules checklist",
      `${draft?.draftItems} · ${needList.join(" | ")}`
    );
    const pendingRows = DRAFT_NEXT.items.filter((i) => i.decision === "PENDING").length;
    const notCounted = DRAFT_NEXT.items.filter((i) => i.origin === "SYLLABUS" || i.origin === "USER" || i.decision === "REMOVED");
    check(
      "aim fixture draft: the count is never a syllabus topic, a row the user wrote or a removed row (a count of PENDING rows would read differently)",
      notCounted.length === 4 && notCounted.every((i) => !needs.some((n) => n.id === i.id)) && pendingRows !== needs.length && DRAFT_NEXT.items.some((i) => i.origin === "SYLLABUS" && i.decision === "PENDING"),
      `${pendingRows} PENDING rows vs ${needs.length} needs`
    );
    const waiting = view("replan-waiting");
    const replanNeeds = draftNeedsOf(REPLAN_NEXT);
    check(
      "aim fixture replan-waiting: an ACTIVE plan's pending re-plan shows Draft waiting with draftNeedsOf(its first changed milestone), never its syllabus topic, and the plan as it stands",
      waiting?.state === "ACTIVE" &&
        waiting.draftItems === replanNeeds.length &&
        replanNeeds.length === 3 &&
        !replanNeeds.some((n) => REPLAN_NEXT.items.find((i) => i.id === n.id)?.origin === "SYLLABUS") &&
        waiting.milestone?.status === "STARTED",
      String(waiting?.draftItems)
    );
    // Fix round 2: the ACCEPTED caption may say "as measured at acceptance" only for a reading of the
    // acceptance day (isAcceptanceReading); every chain day after writes a new reading.
    const acc = view("accepted");
    const later = view("accepted-later");
    check(
      "aim fixture accepted: accepted yesterday and its latest Proficiency is that day's reading, so the acceptance caption holds",
      acc?.state === "ACCEPTED" && acc.acceptedDay === addDays(today, -1) && isAcceptanceReading(acc.proficiency?.measuredAt, acc.acceptedDay),
      JSON.stringify({ acceptedDay: acc?.acceptedDay, measuredAt: acc?.proficiency?.measuredAt })
    );
    check(
      "aim fixture accepted-later: accepted three days ago and measured this morning, so the acceptance caption would be false",
      later?.state === "ACCEPTED" &&
        later.acceptedDay === addDays(today, -3) &&
        later.proficiency != null &&
        dayKeyOf(new Date(later.proficiency.measuredAt)) === today &&
        !isAcceptanceReading(later.proficiency.measuredAt, later.acceptedDay) &&
        later.rank?.index === 0,
      JSON.stringify({ acceptedDay: later?.acceptedDay, measuredAt: later?.proficiency?.measuredAt })
    );
    // Fix round 2: a Gemini title's numbers are struck on the Aim card too, with the spans R3's check
    // derives (withLabelChecks over the plan's intake, R4's derivation for titleStruck).
    const struck = between?.milestone?.titleStruck ?? [];
    check(
      "aim fixture between: milestone 2's title is still Gemini's (decided at Start), class DRAFT, with its '1%' struck",
      between?.milestone?.title === TITLE_WITH_NUMBER &&
        between.milestone.titleClass === "DRAFT" &&
        struck.length === 1 &&
        TITLE_WITH_NUMBER.slice(struck[0][0], struck[0][1]) === "1%",
      JSON.stringify(struck)
    );
    const unstruck: string[] = [];
    for (const f of fixtures) {
      const ms = buildAimFixture(f).view?.milestone;
      if (!ms || (ms.titleClass !== "DRAFT" && ms.titleClass !== "KEPT_SUGGESTION")) continue;
      const decision = ms.titleClass === "DRAFT" ? "PENDING" : "KEPT";
      const row: MilestoneDraft = { id: ms.id, lineageId: ms.id, version: 1, ord: ms.ord, title: ms.title, titleOrigin: "GEMINI", titleDecision: decision, windowStart: null, dueDay: null, status: "PLANNED", rankIndex: null, overAccepted: false, items: [], measures: [], notes: [] };
      const [checked] = withLabelChecks([row], TRADING_LABEL_BASE, ms.of);
      if (JSON.stringify(checked.titleStruck ?? []) !== JSON.stringify(ms.titleStruck ?? [])) unstruck.push(`${f.key}: ${JSON.stringify(ms.titleStruck ?? [])} vs ${JSON.stringify(checked.titleStruck ?? [])}`);
      if (decision === "KEPT" && checked.titleFlags.includes("NUMBER")) unstruck.push(`${f.key}: a kept title flagged NUMBER (Keep is refused on one)`);
    }
    check("aim fixtures: every Gemini title on a card shows exactly the struck spans R3's title check derives, and no kept title holds a number", unstruck.length === 0, unstruck.join("; "));
    const active = view("active");
    check(
      "aim fixture active: a started milestone shows its goal's due day after a Reschedule (milestoneDueDayOf), not the planned one",
      active?.milestone?.dueDay === milestoneDueDayOf(addDays(today, MILESTONE2_DUE.planned), addDays(today, MILESTONE2_DUE.goal)) && active.milestone.dueDay === addDays(today, MILESTONE2_DUE.goal),
      String(active?.milestone?.dueDay)
    );
    const paid = view("paid-lineage");
    const restarted = tradingRows("STARTED", "PLANNED");
    check(
      "aim fixture paid-lineage: the Start again copy states 0 with LINEAGE_PAID and the day its milestone paid",
      paid?.milestone?.status === "PLANNED" && paid.milestone.start?.stated === 0 && paid.milestone.start.zeroReason === "LINEAGE_PAID" && paid.milestone.start.paidOn != null && paid.milestone.start.paidOn < today,
      JSON.stringify(paid?.milestone?.start)
    );
    check(
      "aim fixture paid-lineage: the copy keeps milestone 2's place: 7 rows, 6 places, the same milestone count on the card, and a PLANNED copy supersedes nothing",
      restarted.length === 7 && positionCountOf(restarted) === 6 && maxScheduledPositionsOf(restarted) === 6 && paid?.milestone?.of === 6 && !restarted.some((r) => isSupersededRow(r, restarted))
    );
    const done = view("done");
    const dropped = BODY_ROWS.find((r) => r.id === "fx-run-ms-2")!;
    check(
      "aim fixture done: a Body plan of three with milestone 2 started again counts three places (4 rows), so the reached aim tops out at Specialist, never Paragon",
      BODY_ROWS.length === 4 &&
        maxScheduledPositionsOf(BODY_ROWS) === 3 &&
        topRankIndexOf(BODY_ROWS.length) === RANK_TOP &&
        done?.rank?.name === aimRankName(3) &&
        done.rank.top.withAim === false &&
        isSupersededRow(dropped, BODY_ROWS),
      `${done?.rank?.name} · top ${done?.rank?.top.name}`
    );
    const classes = fixtures.map((f) => buildAimFixture(f).view?.milestone?.titleClass).filter(Boolean);
    check("aim fixtures: milestone titles carry their class, Gemini's kept words among them (the audit sees the chip)", classes.includes("KEPT_SUGGESTION") && classes.includes("YOURS"), classes.join(", "));
  }
  const newRank = buildAimFixture(fixtures.find((f) => f.key === "new-rank")!);
  if (newRank.view) check("aim fixture new-rank: marked new from the confirmed reach this week (after Sunday's reading, which counts no milestone yet)", newRank.view.rank?.newSince === "2026-12-21", String(newRank.view.rank?.newSince));
  const pending = buildAimFixture(fixtures.find((f) => f.key === "pending-reach")!);
  if (pending.view) check("aim fixture pending-reach: the rank waits for the reach to count", pending.view.rank?.name === AIM_RANKS[1] && pending.view.rank?.pending?.milestoneOrd === 2);
  const done = buildAimFixture(fixtures.find((f) => f.key === "done")!);
  if (done.view) check("aim fixture done: a reach more than a week old carries no 'new' marker", done.view.rank?.newSince === null, String(done.view.rank?.newSince));
  const words = fixtures.map((f) => `${f.label} ${f.note}`).join("\n");
  check("aim fixtures: their words never call a week quest a bare quest, nor say mastery or earn", !/\bquests?\b/i.test(words.replace(/week quests?/gi, "")) && !/master|\bearns?\b/i.test(words), words.slice(0, 120));
  const dir = "src/app/dev/style/art/you";
  const files = readdirSync(join(ROOT, dir)).map((n) => `${dir}/${n}`);
  const reads = files.filter((f) => /@\/lib\/(prisma|roadmap-server|roadmap-quests-server|roadmap-readings|throughput-server)|@prisma\/client|getCurrentUserId/.test(codeOf(read(f))));
  check("aim fixtures: the fixture route reads no database and never the user's roadmap", reads.length === 0, reads.join(", "));
  const page = codeOf(read(`${dir}/page.tsx`));
  check(
    "aim fixtures: every state renders the real AimCard in its own [data-aim-card] box",
    /<AimCard\s+view=\{view\}/.test(page) && /data-aim-card=\{slot \?\? fixture\.key\}/.test(page) && /data-aim-fixture=\{f\.key\}/.test(page)
  );
  // Revision 4 (F-R4-1): the page gives every card what /you gives it, derived the same way.
  check(
    "aim fixtures (rev 4): each card's prompt is aimPromptOf over the fixture's cookie and the view's aimSuggestions, as on /you",
    /const prompt = aimPromptOf\(fixture\.empty\?\.cookie, view\?\.aimSuggestions \?\? null, today\);/.test(page) &&
      /\bprompt=\{prompt\}/.test(page) &&
      /\bseed=\{fixture\.empty\?\.seed \?\? null\}/.test(page) &&
      /\blastAim=\{view\.lastAim \?\? null\}/.test(page) &&
      /\bpromptDismissed=\{prompt === "OFF"\}/.test(page)
  );
  check(
    "aim fixtures (rev 4): the unsent aim reaches the card only through R5's named seam (autosaveAim), never the real form's autosave",
    /\{\.\.\.autosaveSeam\(fixture\.empty\?\.autosaveAim\)\}/.test(page) && /autosaveAim: aim/.test(page) && !/localStorage|sessionStorage/.test(page)
  );
  {
    const view = (k: string) => buildAimFixture(fixtures.find((f) => f.key === k)!);
    const fx = (k: string) => fixtures.find((f) => f.key === k)!;
    const continueFx = fx("empty-ask-continue");
    const cont = view("empty-ask-continue").view;
    check(
      "aim fixture empty-ask-continue: the tallest ASK holds an unsent aim, a long goal and a last aim together",
      continueFx.empty?.autosaveAim === UNSENT_AIM && UNSENT_AIM.length <= AIM_MAX && continueFx.empty.seed != null && cont?.lastAim != null
    );
    check("aim fixture empty-off: the stored no (aimSuggestions false), not a cookie", view("empty-off").view?.aimSuggestions === false && fx("empty-off").empty?.cookie === undefined);
    // The fix round's empty states, each held to what makes it that state.
    const seedLast = fx("empty-ask-seed-last-aim");
    check(
      "aim fixture empty-ask-seed-last-aim: a long goal and a last aim with an empty box (no unsent aim): the tallest ASK once the seed hides while text is typed",
      seedLast.empty?.seed != null && seedLast.empty.autosaveAim === undefined && view("empty-ask-seed-last-aim").view?.lastAim != null && seedLast.expect.prompt === "ASK"
    );
    const hideOf = (k: string) => /^hide:(\d{4}-\d{2}-\d{2})$/.exec(fx(k).empty?.cookie ?? "")?.[1] ?? null;
    check(
      "aim fixtures empty-hidden(-last-aim): the LATER line's × (a 'hide:' cookie inside its 4 weeks), suggestions still on, one with no last aim and one with a reached one",
      ["empty-hidden", "empty-hidden-last-aim"].every((k) => {
        const day = hideOf(k);
        return day != null && fx(k).empty?.cookie === hideCookieValue(day) && daysBetween(day, today) >= 0 && daysBetween(day, today) < AIM_LATER_DAYS && view(k).view?.aimSuggestions !== false;
      }) &&
        view("empty-hidden").view?.lastAim == null &&
        view("empty-hidden-last-aim").view?.lastAim?.reached === true
    );
    check(
      "aim fixture empty-off-last-aim: the stored no with a last aim closed unreached (its rank and the day it closed)",
      view("empty-off-last-aim").view?.aimSuggestions === false && fx("empty-off-last-aim").empty?.cookie === undefined && view("empty-off-last-aim").view?.lastAim?.reached === false
    );
    check(
      "aim fixtures (rev 4): a last aim reached reads its rank and reach day; one closed unreached reads the day it closed",
      view("empty-later-last-aim").view?.lastAim?.reached === true &&
        view("empty-later-last-aim").view?.lastAim?.rankIndex === RANK_TOP &&
        view("empty-ask-last-aim").view?.lastAim?.reached === false
    );
    const reachedFx = view("done-reached").view;
    check(
      "aim fixture done-reached: reached 3 days ago (inside the week its achievement leads), Paragon marked new, with the held depth's Domains",
      reachedFx?.reachedDay === addDays(today, -3) && reachedFx.rank?.newSince === addDays(today, -3) && (reachedFx.heldDepth?.domainNames ?? []).length === 2 && reachedFx.depth === 12
    );
    const thirty = fx("done-30");
    const thirtyView = view("done-30").view;
    check(
      "aim fixture done-30: closed past the days a DONE card leads, so the card is EMPTY and asks, with the last aim",
      thirtyView?.state === "EMPTY" && thirty.expect.prompt === "ASK" && thirtyView.lastAim != null && daysBetween(thirtyView.lastAim.day, today) > AIM_DONE_SHOW_DAYS
    );
    const unreached = view("done-unreached").view;
    check("aim fixture done-unreached: DONE with no reach day and no held depth", unreached?.state === "DONE" && unreached.reachedDay === null && unreached.heldDepth == null);
    // Fix round 2 (F-R4-16; lane 0's AimCardView.legacyView, contracts §16.3): a plan made before revision 4, as R4's
    // aimCardOfData sends it — legacy by lane 0's isLegacyRoadmap (a Field plan with no depth), an open plan read
    // ACCEPTED (it can't start a milestone), no milestone, Aim rank, Proficiency, depth, date chip or week quests, and
    // legacyView as legacyViewOf builds it: the roadmap's status, its chosen Domains and its Area Field. Accepted before
    // revision 4 shipped (AIM_INVITE_SINCE), since a legacy draft can't be accepted after.
    const legacyKeys = ["legacy-active", "legacy-draft", "legacy-done"];
    const missingLegacy = legacyKeys.filter((k) => !keys.includes(k as (typeof keys)[number]));
    check("aim fixtures (fix round 2): a plan made before revision 4, open, drafted and closed, is there", missingLegacy.length === 0, missingLegacy.join(", "));
    const stateOfKind: Partial<Record<string, AimCardView["state"]>> = { ACTIVE: "ACCEPTED", DRAFT: "DRAFT", DONE: "DONE" };
    const legacyBad = legacyKeys.flatMap((k) => {
      if (missingLegacy.includes(k)) return [];
      const v = view(k).view;
      if (!v) return [`${k}: no view`];
      const out: string[] = [];
      const lv = v.legacyView;
      if (v.legacy !== true || !lv) out.push(`${k}: not marked legacy, or no legacyView`);
      else {
        if (stateOfKind[lv.kind] !== v.state) out.push(`${k}: a ${lv.kind} roadmap reads ${v.state}`);
        if (!lv.domainIds || lv.domainIds.length === 0) out.push(`${k}: no Domains for Start again to carry`);
        if (v.area?.kind !== "FIELD" || lv.areaFieldId !== v.area.fieldId) out.push(`${k}: legacyView.areaFieldId is not the Area's Field`);
      }
      if (!isLegacyRoadmap({ fieldId: v.area?.kind === "FIELD" ? v.area.fieldId : null, depth: v.depth }, [])) out.push(`${k}: not legacy by isLegacyRoadmap`);
      if (v.milestone || v.rank || v.proficiency || v.weekQuests || v.draftItems != null || v.dateChip || v.heldDepth || v.measuredAt || v.lastAim) out.push(`${k}: carries plan text, a measure or a last aim`);
      if (v.acceptedDay && v.acceptedDay >= AIM_INVITE_SINCE) out.push(`${k}: accepted ${v.acceptedDay}, not before revision 4 shipped (${AIM_INVITE_SINCE})`);
      return out;
    });
    check("aim fixtures (fix round 2): each legacy card is what R4 sends: legacy, the state its status gives, legacyView's Domains and Area Field, nothing measured", legacyBad.length === 0, legacyBad.join("; "));
    check(
      "aim fixtures (fix round 2): one legacy plan had Gemini rows (the hidden-wording line) and one had none",
      view("legacy-active").view?.legacyView?.geminiHidden === true && view("legacy-draft").view?.legacyView?.geminiHidden === false
    );
  }
  // Every AimCard on the page sits inside FixtureRoadmapProvider (read from the JSX tree), so the
  // EMPTY card's × reaches the inert fixture action, never the live dismissAimPrompt (which would set
  // the real xtnl-aim-prompt cookie for a year).
  {
    const sf = ts.createSourceFile("page.tsx", read(`${dir}/page.tsx`), ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
    const tags: { name: string; wrapped: boolean; today: boolean }[] = [];
    const tagOf = (n: ts.Node) => (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n) ? n.tagName.getText(sf) : null);
    const visit = (n: ts.Node) => {
      if (tagOf(n) === "AimCard") {
        let wrapped = false;
        for (let p: ts.Node | undefined = n.parent; p && !ts.isFunctionLike(p); p = p.parent) if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === "FixtureRoadmapProvider") wrapped = true;
        const attrs = (n as ts.JsxSelfClosingElement | ts.JsxOpeningElement).attributes.properties.map((a) => (ts.isJsxAttribute(a) ? a.name.getText(sf) : ""));
        tags.push({ name: "AimCard", wrapped, today: attrs.includes("today") && attrs.includes("prompt") && attrs.includes("seed") && attrs.includes("lastAim") });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    check(
      "aim fixtures: every AimCard renders inside FixtureRoadmapProvider (inert actions: the × sets no real cookie) and gets the page's life day, prompt, seed and last aim",
      tags.length > 0 && tags.every((t) => t.wrapped && t.today) && /import \{ FixtureRoadmapProvider \} from "@\/components\/roadmap\/roadmap-runtime";/.test(page),
      JSON.stringify(tags)
    );
  }
  check("aim fixtures: no brand constructor is called outside the roadmap's own builders", !/\b(measured|recorded|selfReported|estimated|workedOut)\(/.test(codeOf(read(`${dir}/aim-fixtures.ts`))));
}

// 9d. The rules page's Roadmap section (seam 12; revision 4: roadmap-rev4.md F-R4-8 to F-R4-13, the
// clean-entry, recall-card and long-gap wording, and the invitation's rules).
{
  const rules = read("src/app/today/rules/page.tsx");
  const start = rules.indexOf("function RoadmapRules(");
  const body = start >= 0 ? rules.slice(rules.indexOf("return (", start), rules.indexOf("\n}\n", start)) : "";
  const text = literalText(body);
  // Class names (ink-0) are not figures; every other digit in the cards' literal text would be.
  const typed = [...text.replace(/className="[^"]*"/g, "").matchAll(/\d+/g)].map((m) => m[0]);
  check("rules roadmap: the Roadmap cards type no number by hand", start >= 0 && body.length > 2000 && typed.length === 0, typed.join(", "));
  const imported = rules.match(/import \{([^}]*)\} from "@\/lib\/roadmap-types"/)?.[1] ?? "";
  const needed = [
    "SPAN_MIN_DAYS", "SPAN_MAX_DAYS", "MAX_MILESTONES", "KEEP_SHARE", "PRACTICE_PAY_FLOOR_MIN", "PRACTICE_PAY_SHARE",
    "DECLARED_FACTOR", "RAMP_ALLOWANCE", "TIME_FITS_MAX", "CARD_WRITE_MIN", "REVIEW_SECONDS", "WEEK_QUEST_CATCHUP_FACTOR", "WEEK_QUEST_ADD_MIN_CAP", "WEEK_QUESTS_PER_WEEK_MAX",
    "LEVEL_WEIGHT", "AIM_RANKS", "PARAGON_MIN_MILESTONES", "rankIndexAt", "topRankIndexOf", "floorBase",
    // Revision 4: the depth, coverage, stages, dates, the reach model and its priors, practice by stage, ranks.
    "AIM_DEPTHS", "DEPTH_DEFAULT", "STAGE_KEYS", "STAGE_LEVEL", "STAGE_NAMES", "STAGE_RANK", "rankIndexForStage", "stageLabelOf", "FIRST_RANK_MAX_DAYS", "TRACK_STAGE_SHARES",
    "COVER_FLOOR_CARDS", "COVER_SHARE", "CARDS_PER_OUTLINE_LINE", "COVER_MIN", "COVER_MAX", "WRITE_MARGIN", "NON_RECALL_TYPES", "RETRY_ENTRY_DAYS", "DEPTH_DOMAINS_MAX",
    "PACE_SHARE", "OVER_PACE_FACTOR", "SCHEDULE_BOUND_SHARE", "P_PRIOR", "C_PRIOR", "RHO_PRIOR", "RHO_MIN_DAYS", "LONG_GAP_LEVEL", "P_LONG_CAP", "CLEARANCE_SERIES_DAYS",
    "OFF_DAY_CLEAR_SHARE", "REACH_STRIKE_LIMIT", "interval", "TRACK_PARAGON_MIN_DAYS", "STAGE_PRACTICE_BAND_MIN", "practiceBandMinutes", "WEEK_QUEST_PARTS_TODAY", "ROADMAP_GEMINI_LIVE",
    // Fix round 2 (lane 0, contracts §16.1): the clean-entry read's window.
    "retryReadDaysOf",
  ];
  const missing = needed.filter((n) => !new RegExp(`\\b${n}\\b`).test(imported));
  check("rules roadmap: the constants and tables are read from roadmap-types", missing.length === 0, missing.join(", "));
  // Retired with revision 4's depth plans: the fitted target, equal windows and the threshold share are never published.
  const retired = ["THRESHOLD_SPAN_SHARE", "MIN_INCREMENT_SHARE", "milestoneCountFor", "INTENSITY", "RANK_MILESTONE_MAX"].filter((n) => new RegExp(`\\b${n}\\b`).test(imported));
  check("rules roadmap (rev 4): rev 3's fitted-window rules are gone (no threshold share, increment share, equal windows or intensity-scaled target)", retired.length === 0, retired.join(", "));
  const invite = rules.match(/import \{([^}]*)\} from "@\/lib\/roadmap-invite"/)?.[1] ?? "";
  const inviteNeeded = ["AIM_AWAY_DAYS", "AIM_BACKOFF_FRESH_DAYS", "AIM_DONE_SHOW_DAYS", "AIM_DRAFT_SHOWS_MAX", "AIM_LATER_DAYS", "AIM_START_DAILY_DAYS", "AIM_STEP_SNOOZE_DAYS"].filter((n) => !new RegExp(`\\b${n}\\b`).test(invite));
  check("rules roadmap (rev 4): the invitation's numbers are read from roadmap-invite", inviteNeeded.length === 0, inviteNeeded.join(", "));
  check(
    "rules roadmap (rev 4): the practice types are named from roadmap-catalog's own templates (RETRIEVAL_KINDS, PRODUCTION_KINDS, catalogLabelOf)",
    /import \{ PRODUCTION_KINDS, RETRIEVAL_KINDS, catalogLabelOf, type PracticeKind \} from "@\/lib\/roadmap-catalog";/.test(rules) && /RETRIEVAL_KINDS\.map\(kindName\)/.test(rules) && /PRODUCTION_KINDS\.filter/.test(rules)
  );
  check("rules roadmap (rev 4): the cards that don't count are NON_RECALL_TYPES by their library names", /NON_RECALL_TYPES\.map\(\(t\) => TYPE_NAME\[t\]\.toLowerCase\(\)\)/.test(rules));
  check("rules roadmap: the Proficiency shares come from the formula itself (roadmap-proficiency proficiencyOf)", /import \{ proficiencyOf \} from "@\/lib\/roadmap-proficiency";/.test(rules) && /PROFICIENCY_SHARE_ROWS\.map/.test(body));
  // The share table, run: the page's own builder (transpiled from its source) over R1's real formula.
  {
    const fn = /function proficiencySharesOf[\s\S]*?\n\}\n/.exec(rules)?.[0] ?? "";
    const js = fn ? ts.transpileModule(fn, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText : "";
    type SharesOf = (withCards: boolean, withPractice: boolean) => { cards: number | null; practice: number | null; milestones: number | null };
    const sharesOf = js ? (new Function("proficiencyOf", "TOP_LEVEL", `${js}\nreturn proficiencySharesOf;`)(proficiencyOf, TOP_LEVEL) as SharesOf) : null;
    const near = (a: number | null, b: number | null) => (a == null || b == null ? a === b : Math.abs(a - b) < 1e-9);
    const same = (s: ReturnType<SharesOf> | undefined, want: [number | null, number | null, number | null]) => !!s && near(s.cards, want[0]) && near(s.practice, want[1]) && near(s.milestones, want[2]);
    const w = PROFICIENCY_WEIGHTS;
    const all = sharesOf?.(true, true);
    const noPractice = sharesOf?.(true, false);
    const noCards = sharesOf?.(false, true);
    check("rules roadmap: with every part, the shares are PROFICIENCY_WEIGHTS", same(all, [w.cards, w.practice, w.milestones]), JSON.stringify(all));
    check(
      "rules roadmap: a Field Area without practice reads cards 80% / stages 20% (the spec's F12 prose says 0.75 / 0.25; the rule gives 0.8 / 0.2)",
      same(noPractice, [w.cards / (w.cards + w.milestones), null, w.milestones / (w.cards + w.milestones)]) && same(noPractice, [0.8, null, 0.2]),
      JSON.stringify(noPractice)
    );
    check("rules roadmap: a track Area reads practice 62.5% / stages 37.5%", same(noCards, [null, 0.625, 0.375]), JSON.stringify(noCards));
    const sharePct = /const sharePct = \(n: number\) => `\$\{Number\(\(n \* 100\)\.toFixed\(1\)\)\}%`;/.test(rules);
    check("rules roadmap: shares print to one decimal at most (62.5%, never a rounded 63% + 38%)", sharePct);
  }
  // The fix round's rules, each sentence held to the helper that applies it (roadmap-types).
  {
    const aims = literalText(body.split(/<Card title="/).find((p) => p.startsWith('Aims and milestones"')) ?? "");
    const payText = literalText(body.split(/<Card title="/).find((p) => p.startsWith('What a milestone pays"')) ?? "");
    const rankText = literalText(body.split(/<Card title="/).find((p) => p.startsWith('Aim rank"')) ?? "");
    const flat = (t: string) => t.replace(/\s+/g, " ");
    const failedCounts = countsTowardDraftCap({ kind: "GEMINI", status: "FAILED" });
    const reusedCounts = countsTowardDraftCap({ kind: "GEMINI", status: "REUSED" });
    check(
      "rules roadmap: the draft cap counts a failed Gemini draft and not a reused one, as countsTowardDraftCap does",
      failedCounts && !reusedCounts && /drafts a day, a failed one included/.test(flat(aims)) && /a reused draft doesn&apos;t count/.test(flat(aims))
    );
    // Revision 4 (decision 42): Gemini writes no words; keys only, labelled, rejected whole when malformed, and off until its probe passes.
    check(
      "rules roadmap (rev 4): Gemini writes no word of a plan: keys only from the app's lists, each choice labelled, a malformed reply rejected whole",
      /Gemini writes no word of a plan/.test(flat(aims)) && /returns only keys from lists the app owns/.test(flat(aims)) && /labelled and can be changed in one tap/.test(flat(aims)) && /rejected whole/.test(flat(aims)) && !/keeps its label until you check it/.test(flat(aims))
    );
    check(
      "rules roadmap (rev 4): while ROADMAP_GEMINI_LIVE is false the page says drafting is off (read from the switch, not typed)",
      /\{ROADMAP_GEMINI_LIVE \? "" : "Gemini drafting is off until a test of its replies passes\. "\}/.test(body) && ROADMAP_GEMINI_LIVE === false
    );
    check(
      "rules roadmap: once started, a milestone's due day is its goal's (milestoneDueDayOf), so a Reschedule moves it",
      milestoneDueDayOf("2026-11-01", "2026-11-08") === "2026-11-08" && milestoneDueDayOf("2026-11-01", null) === "2026-11-01" && /its due day is its goal&apos;s: a Reschedule on Today moves it/.test(flat(payText))
    );
    const lineage: PositionRow[] = [
      { id: "a", lineageId: "m2", version: 1, status: "STARTED", rankIndex: 2, createdAt: 1 },
      { id: "b", lineageId: "m2", version: 1, status: "STARTED", rankIndex: 2, createdAt: 2 },
    ];
    check(
      "rules roadmap: a milestone pays once: once its Start again copy starts, the dropped goal is never measured again (isSupersededRow)",
      isSupersededRow(lineage[0], lineage) && !isSupersededRow(lineage[1], lineage) && /A milestone pays once\./.test(flat(payText)) && /dropped goal is never measured again and pays nothing/.test(flat(payText))
    );
    const plan3: PositionRow[] = [
      { id: "m1", lineageId: "l1", version: 1, status: "STARTED", rankIndex: 1, createdAt: 1 },
      ...lineage.map((r) => ({ ...r, lineageId: "l2" })),
      { id: "m3", lineageId: "l3", version: 1, status: "PLANNED", rankIndex: 3, createdAt: 1 },
    ];
    check(
      "rules roadmap: a milestone started again counts once (by place, never by row: 3 places, not 4, so never Paragon)",
      maxScheduledPositionsOf(plan3) === 3 && topRankIndexOf(maxScheduledPositionsOf(plan3)) !== RANK_TOP && topRankIndexOf(plan3.length) === RANK_TOP && /keeps its place and counts once/.test(flat(rankText)) && /never by row/.test(flat(rankText))
    );
  }
  check("rules roadmap: the section sits under its own 'Roadmap' header, after the day's rules", /<SectionHeader id="rules-roadmap" title="Roadmap"/.test(rules) && rules.indexOf("<RoadmapRules") > rules.indexOf("<TracksRules />"));
  const cards = new Map<string, string>();
  const parts = body.split(/<Card title="/).slice(1);
  for (const p of parts) cards.set(p.slice(0, p.indexOf('"')), literalText(p));
  const titles = [...cards.keys()];
  check(
    "rules roadmap: cards for the aim, the depth, realism, practice, pay, week quests, Proficiency, the Aim rank and the suggestions to set an aim",
    [
      "Aims and milestones",
      "Depth: high mastery, measured",
      "Is the plan realistic?",
      "Practice that builds the depth",
      "What a milestone pays",
      // Blueprint P15 (D11, one vocabulary): the week quests are the main quest's sprint.
      "This week's sprint (not the daily review quest)",
      "Proficiency",
      "Aim rank",
      "Suggestions to set an aim",
    ].every((t) => cards.has(t)),
    titles.join(" | ")
  );
  // Revision 4: the depth's published definition (F-R4-9), and the words the spec pins (Names, F-R4-15).
  {
    const flat = (t: string) => t.replace(/\s+/g, " ");
    const depthSrc = parts.find((p) => p.startsWith('Depth: high mastery, measured"')) ?? "";
    const depth = flat(cards.get("Depth: high mastery, measured") ?? "");
    check(
      "rules roadmap (rev 4): high mastery in five measurable terms: depth, coverage, practice kept, a standard you set, held",
      /<ol className="rules-list">/.test(depthSrc) && ["Depth:", "Coverage:", "Practice kept:", "A standard you set:", "Held:"].every((w) => depth.includes(w))
    );
    check(
      "rules roadmap (rev 4): 'Mastered' only as the level-12 stage, with its level read from the code",
      /\{STAGE_NAMES\.MASTERED\} \(level \{DEFAULT_DEPTH\}\)/.test(depthSrc) && /const DEFAULT_DEPTH = AIM_DEPTHS\[DEPTH_DEFAULT\];/.test(rules) && !/Mastered/.test(text)
    );
    check("rules roadmap (rev 4): the depth is never lowered to fit a date, only by your choice, shown for good", /doesn&apos;t lower the depth to fit a date: it moves the date instead/.test(depth) && /A lower depth is your choice, and it stays on the plan for good/.test(depth));
    check(
      "rules roadmap (rev 4): clean entry and the cards that count (every type but multiple choice), in the depth card",
      /counts only when it got there on a first-try pass/.test(depth) && /counts after its next review/.test(depth) && /\{RETRY_ENTRY_DAYS\}/.test(depthSrc) && /every card type except/.test(depth) && TYPE_NAME.MULTI === "Multiple choice"
    );
    // The fix round's one clean-entry definition (lane 0's isRetryEntry, R1's rule): the miss before the entering pass
    // may be a strike, a shielded miss (a skill held the level) or the miss that dropped the card from the level; tagged rows need no day
    // window, older untagged rows need the miss within RETRY_ENTRY_DAYS. The page's sentence, held to the function.
    {
      const d0: DayKey = "2026-12-01";
      const rows = (...r: [number, string][]) => r.map(([day, detail]) => ({ day: addDays(d0, day), detail }));
      const L = 12;
      const strike = isRetryEntry(rows([0, "strike · L11"], [1, "advanced · L11→12"]), L);
      const shielded = isRetryEntry(rows([0, "shielded · L11"], [1, "advanced · L11→12"]), L);
      const dropped = isRetryEntry(rows([0, "advanced · L11→12"], [40, "degraded · L12"], [41, "advanced · L11→12"]), L);
      const taggedFar = isRetryEntry(rows([0, "strike · L11"], [RETRY_ENTRY_DAYS + 9, "advanced · L11→12"]), L);
      const oldNear = isRetryEntry(rows([0, "strike"], [RETRY_ENTRY_DAYS, "advanced"]), L);
      const oldFar = isRetryEntry(rows([0, "strike"], [RETRY_ENTRY_DAYS + 1, "advanced"]), L);
      const firstTry = isRetryEntry(rows([0, "strike · L10"], [1, "advanced · L10→11"], [120, "advanced · L11→12"]), L);
      check(
        "rules roadmap (fix round): the clean-entry sentence is isRetryEntry's rule: a strike, a miss a skill held the level through (shielded) or the drop from the level makes a retry entry; older rows only within RETRY_ENTRY_DAYS; a first-try pass is clean",
        strike && shielded && dropped && taggedFar && oldNear && !oldFar && !firstTry &&
          /a card whose pass into the level comes right after a miss \(a strike, a miss where a skill held the level, or the miss that dropped it from that level\) counts after its next review/.test(depth) &&
          /On reviews logged before the app recorded the level, that miss counts only within \{RETRY_ENTRY_DAYS\} days of the pass/.test(depthSrc.replace(/\s+/g, " ").replace(/ ?\{" "\} ?/g, " ")),
        JSON.stringify({ strike, shielded, dropped, taggedFar, oldNear, oldFar, firstTry })
      );
      // Fix round 2 (lane 0's retryReadDaysOf, contracts §16.1): how far back the read looks for that miss, printed from the
      // function at the depth's level (184 days at level 12, base spacing, no grace extension: 160 + 11 + 1 at the level,
      // 10 + 2 for the miss before the pass), with its one residual (a skill that shields a card past its grace) stated.
      const flatSrc = depthSrc.replace(/\s+/g, " ").replace(/ ?\{" "\} ?/g, " ");
      check(
        "rules roadmap (fix round 2): the clean-entry read's window is retryReadDaysOf at the depth's level (184 days at level 12), and a card a skill kept past its grace is said to read as a first try",
        /const cleanWindow = retryReadDaysOf\(DEFAULT_DEPTH\);/.test(rules) &&
          retryReadDaysOf(12) === 184 &&
          retryReadDaysOf(12, 1.5) === 264 &&
          /To find that miss, the app reads a card&apos;s reviews back \{cleanWindow\} days at level \{DEFAULT_DEPTH\}: the longest a card can stay there, with the miss before it \(more with a loadout that stretches spacing or grace\)\./.test(flatSrc) &&
          /A card a skill kept at its level past its grace can stay longer, and its entry then reads as a first try\./.test(depth),
        String(retryReadDaysOf(12))
      );
      // The window holds the latest retry entry the review rules allow at level 12: the miss at level 11 up to its grace
      // (graceDays(11) = 10) and 2 days before the entering pass, and the read up to 172 days after it (interval 160, grace
      // 11, the cron's day). Read over the window both rows are there; one day narrower the miss falls out and it reads clean.
      const L12 = 12;
      const win = retryReadDaysOf(L12);
      const passAt = L12 - 2 + 2;
      const latest = rows([0, "strike · L11"], [passAt, "advanced · L11→12"]);
      const inWindow = (r: { day: DayKey; detail: string }[], span: number) => r.filter((x) => daysBetween(x.day, addDays(d0, win)) <= span);
      check(
        "rules roadmap (fix round 2): the latest retry entry at level 12 reads as a retry over the window the page prints, and as clean one day narrower",
        isRetryEntry(inWindow(latest, win), L12) && !isRetryEntry(inWindow(latest, win - 1), L12),
        `window ${win}, pass on day ${passAt}`
      );
    }
    // WRITE_MARGIN moved to 1.3 in the fix round (lane 0): the page prints the constant and its spare, never a typed figure.
    check(
      "rules roadmap (fix round): the writing spare is printed from WRITE_MARGIN (⌈WRITE_MARGIN × the count⌉, a spare of pct(WRITE_MARGIN − 1))",
      /⌈\{WRITE_MARGIN\} × the count⌉ less the cards that count now, a spare of \{pct\(WRITE_MARGIN - 1\)\}/.test(depthSrc.replace(/\s+/g, " ")) && Number.isFinite(WRITE_MARGIN) && WRITE_MARGIN > 1
    );
    check("rules roadmap (rev 4): coverage is the user's to judge, and a count below the policy is shown for good", /is yours to judge/.test(depth) && /shown on the plan for good/.test(depth) && /coverage unchecked: no outline/.test(depth));
    const real = flat(cards.get("Is the plan realistic?") ?? "");
    const realSrc = parts.find((p) => p.startsWith('Is the plan realistic?"')) ?? "";
    check(
      "rules roadmap (rev 4): the long-gap pass rate is labelled the app's policy, with its level and cap from the code",
      /the app&apos;s policy, since none of your reviews has tested gaps that long yet/.test(real) && /\{LONG_GAP_LEVEL\}/.test(realSrc) && /\{pct\(P_LONG_CAP\)\}/.test(realSrc) && /const longGap = interval\(LONG_GAP_LEVEL\);/.test(rules)
    );
    check("rules roadmap (rev 4): while calibrating the date uses published assumptions, says 'estimate', and is never the best case", /reads &quot;estimate&quot;/.test(real) && /it is never the best case/.test(real) && ["P_PRIOR", "C_PRIOR", "RHO_PRIOR"].every((n) => realSrc.includes(n)));
    check("rules roadmap (rev 4): a date the app set is never called the user's choice, and no offer is taken by itself", /A date the app set is never called your choice/.test(real) && /none is taken by itself/.test(real));
    check("rules roadmap (rev 4): no 'Fitted' anywhere in the roadmap rules (depth plans are never fitted)", !/fitted/i.test(text));
    const prof2 = flat(cards.get("Proficiency") ?? "");
    check("rules roadmap (rev 4): Proficiency always names its basis ('Proficiency toward …')", /always names what it is measured toward, &quot;Proficiency toward/.test(prof2));
    // The stages table's arithmetic, run (lane 0's helpers): ranks by stage, and the spec's floor table at level 12.
    const floors = STAGE_KEYS.map((k) => Number(((100 * LEVEL_WEIGHT(STAGE_LEVEL[k])) / LEVEL_WEIGHT(12)).toFixed(1)));
    check(
      "rules roadmap (rev 4): the stages table gives Aspirant to Virtuoso by stage, and the cards part's floors are the spec's 1.8 / 7.4 / 20.3 / 45.6 / 100%",
      STAGE_KEYS.map((k) => aimRankName(rankIndexForStage(k) ?? 0)).join(",") === AIM_RANKS.slice(1, 6).join(",") && JSON.stringify(floors) === JSON.stringify([1.8, 7.4, 20.3, 45.6, 100]) && Number(((100 * LEVEL_WEIGHT(11)) / LEVEL_WEIGHT(12)).toFixed(1)) === 67.6,
      JSON.stringify(floors)
    );
    check("rules roadmap (rev 4): the stages table is built from STAGE_KEYS with rankIndexForStage and floorBase, never typed", /STAGE_KEYS\.map\(/.test(rules) && /rankIndexForStage\(s\.k, s\.level, DEFAULT_DEPTH\)/.test(rules) && /days: floorBase\(s\.level\)/.test(rules));
    const sug = flat(cards.get("Suggestions to set an aim") ?? "");
    check(
      "rules roadmap (rev 4): the suggestions card never names Gemini and never says earn, mastery, ⬡ or a bare 'quest'",
      !/gemini|\bearns?\b|master|⬡/i.test(sug) && !/\bquests?\b/i.test(sug.replace(/week quests?/gi, "")),
      sug.slice(0, 120)
    );
    check(
      "rules roadmap (rev 4): the stored switch is the lasting no on every device, and it doesn't govern the draft or start lines",
      /stored with your settings, so it holds on every device/.test(sug) &&
        /the switch doesn&apos;t govern them/.test(sug) &&
        /None of these is counted, read red, reaches the bell/.test(sug)
    );
    // Fix round 2: each Not now, read from the code that writes it. You's ASK card snoozes ('later:', snoozeAimPrompt: the
    // card folds to the LATER line); that line's × and Today's SET × hide ('hide:', hideAimPrompt: HIDDEN everywhere;
    // R5's AimLine since fix round 2, lens 1 and 3); capture's "Make it an aim" offers only on ASK (lane C's offersAim),
    // so every Not now quiets it. None is a no: Settings reads the switch on. The sentences follow what the code does.
    {
      const sugSrc = (parts.find((p) => p.startsWith('Suggestions to set an aim"')) ?? "").replace(/\s+/g, " ").replace(/ ?\{" "\} ?/g, " ");
      const today: DayKey = "2026-12-22";
      const aimCardSrc = codeOf(read("src/components/roadmap/AimCard.tsx"));
      const aimLineSrc = codeOf(read("src/components/roadmap/AimLine.tsx"));
      const askSnoozes = /setMode\("LATER"\);[\s\S]{0,240}?\.snoozeAimPrompt\(\)/.test(aimCardSrc);
      const lineHides = /setMode\("HIDDEN"\);[\s\S]{0,240}?\.hideAimPrompt\(\)/.test(aimCardSrc);
      const todayHides = /view\.kind === "SET" \? a\.hideAimPrompt\(\)/.test(aimLineSrc) && !/view\.kind === "SET" \? a\.snoozeAimPrompt\(\)/.test(aimLineSrc);
      const captureQuiet = captureQuietedByPrompt();
      const hideServer = codeOf(read("src/lib/roadmap-server.ts"));
      const hideCore = /export async function hideAimPromptCore[\s\S]*?\n\}/.exec(hideServer)?.[0] ?? "";
      const r4Hide = hideCore.length > 0 && /hideCookieValue\(/.test(hideCore) && !/Not yet/.test(hideCore);
      check(
        "rules roadmap (fix round 2): Not now on You folds its card to one line (snoozeAimPrompt → LATER), and Today's line and capture's offer stay quiet meanwhile",
        askSnoozes && captureQuiet && aimPromptOf(laterCookieValue(today), null, today) === "LATER" &&
          /Not now on You folds its card to one line for \{AIM_LATER_DAYS\} days, and Today&apos;s line and capture&apos;s offer stay quiet meanwhile\./.test(sugSrc),
        JSON.stringify({ askSnoozes, captureQuiet })
      );
      check(
        "rules roadmap (fix round 2): Not now on Today's line, or the one line's ×, hides every suggestion for AIM_LATER_DAYS from the tap (hideAimPrompt → HIDDEN), and none of them turns the switch off",
        lineHides && todayHides && r4Hide &&
          aimPromptOf(hideCookieValue(today), null, today) === "HIDDEN" &&
          aimPromptOf(hideCookieValue(today), null, addDays(today, AIM_LATER_DAYS - 1)) === "HIDDEN" &&
          aimPromptOf(hideCookieValue(today), null, addDays(today, AIM_LATER_DAYS)) === "ASK" &&
          /Not now on Today&apos;s line, or that one line&apos;s ×, hides all of them for \{AIM_LATER_DAYS\} days from then\. None of them is a no: the switch in Settings stays on\./.test(sugSrc),
        JSON.stringify({ lineHides, todayHides, r4Hide })
      );
      check(
        "rules roadmap (fix round 2): capture's offer to make a long goal your aim is on the card, exactly while capture honours the prompt (offersAim only on ASK)",
        captureQuiet === /Capture offers to make a long goal you type your aim\./.test(sug) && captureQuiet
      );
      check(
        "rules roadmap (fix round): whatever the user chooses, the last aim's Aim rank stays on You and asks nothing (F-R4-2; the fixtures page holds the render to it)",
        /Either way your last aim&apos;s Aim rank stays on You, with nothing that asks\./.test(sug)
      );
    }
  }
  check("rules roadmap: no heading starts with 'Quest'", titles.every((t) => !/^quest/i.test(t)));
  const quests = text.replace(/week quests?/gi, "").replace(/review quest/gi, "");
  check("rules roadmap: 'quest' only ever as 'week quest(s)' or the daily review quest", !/\bquests?\b/i.test(quests), (quests.match(/.{0,30}\bquests?\b.{0,30}/i) ?? [""])[0]);
  const wq = cards.get("This week's sprint (not the daily review quest)") ?? "";
  // §G.3 re-pin (momentum.md): what week quests pay is WeekQuestPayLine's: before launch the old line verbatim, from it
  // "a single quest pays nothing; a fully kept plan week pays 30 XP and 10 MP; one plan quest a day is on Today" (§10).
  check(
    "rules roadmap (§G.3): the week quests card says what they pay through WeekQuestPayLine (the pre-launch line verbatim; momentumChecks)",
    /<WeekQuestPayLine live=\{momentumOn\} \/>/.test(parts.find((p) => p.startsWith("This week's sprint (not the daily review quest)\"")) ?? "") && /none pays/.test(wq)
  );
  check("rules roadmap: week quests publish the catch-up and capacity caps and the Field quota overlap", /catch-up cap/.test(wq) && /capacity\s+cap/.test(wq) && /weekly quota too/.test(wq));
  const prof = `${cards.get("Proficiency") ?? ""}`;
  const profSrc = parts.find((p) => p.startsWith('Proficiency"')) ?? "";
  check("rules roadmap: the Proficiency card never says mastery, master or ⬡, and pays nothing", !/master/i.test(prof) && !/⬡|CurrencyGlyph/.test(profSrc) && /pays nothing/.test(prof));
  // JSX collapses a line break in its text to a space, so the words are read the same way.
  const rank = (cards.get("Aim rank") ?? "").replace(/\s+/g, " ");
  const rankLeft = rank.replace(/Aim ranks?/g, "").replace(/top rank on this plan/gi, "").replace(/next rank|keeps your rank|rank is kept for good/gi, "");
  check("rules roadmap: 'rank' only as 'Aim rank', 'top rank on this plan' or 'rank is kept for good'", !/\brank/i.test(rankLeft), (rankLeft.match(/.{0,30}\brank.{0,30}/i) ?? [""])[0]);
  check("rules roadmap: no rank line uses 'earn', and the rank is never called a title band", !/\bearns?\b/i.test(rank) && !/\b(Novice|Apprentice|Adept|Master)\b/.test(rank) && /not a title/.test(rank));
  check(
    "rules roadmap (rev 4): stages give the Aim rank, held stages give none, and Paragon names its conditions (a standard, level 12, practice kept)",
    /Each stage you reach inside the plan gives the Aim rank/.test(rank) && /A stage you already held when you began gives no Aim rank/.test(rank) && /your standard logged at or above its bar/.test(rank) && /A stage closed short on the way doesn&apos;t block it/.test(rank)
  );
  // The fix round's PART at the depth (lane 0's rankIndexForStage with the depth; contracts §15.4): a first part
  // counting toward the depth's own stage gives the stage before's Aim rank, never the depth's, and the page says so
  // from the function. A part below the depth still gives its stage's.
  {
    const rankSrc = (parts.find((p) => p.startsWith('Aim rank"')) ?? "").replace(/\s+/g, " ");
    const atDepth = rankIndexForStage("PART", 12, 12);
    check(
      "rules roadmap (fix round): a first part before the depth's own stage gives the stage before's Aim rank (rankIndexForStage PART at the depth), read from the function",
      atDepth === rankIndexForStage("FLUENT") &&
        rankIndexForStage("PART", 10, 10) === rankIndexForStage("RETAINED") &&
        rankIndexForStage("PART", 6, 12) === rankIndexForStage("FAMILIAR") &&
        /const partAtDepth = aimRankName\(rankIndexForStage\("PART", DEFAULT_DEPTH, DEFAULT_DEPTH\) \?\? 0\);/.test(rules) &&
        /A first part before the depth&apos;s own stage gives the Aim rank of the stage before it instead \( \{partAtDepth\} on a plan at level \{DEFAULT_DEPTH\}\): its count can be met before the depth is held, so the depth&apos;s Aim rank comes only with the depth\./.test(rankSrc),
      String(atDepth)
    );
  }
  const pay = parts.find((p) => p.startsWith('What a milestone pays"')) ?? "";
  check("rules roadmap: the milestone's stated MP carries an sr-only ' MP'", /<CurrencyGlyph kind="mp" \/>\s*\{mpFigure\(mid\.stated\)\}\s*<span className="sr-only"> MP<\/span>/.test(pay));
  check("rules roadmap: the review quest's text and its QUEST_CAP import are untouched", /import \{ FULL_DAY_MP, QUEST_CAP \} from "@\/lib\/full-day";/.test(rules) && (rules.match(/\{QUEST_CAP\}/g) ?? []).length === 3);
}

// 9e. Settings › Days: the "Aim suggestions" switch (roadmap-rev4.md F-R4-5), its page read and its fixtures.
{
  const page = codeOf(read("src/app/settings/page.tsx"));
  check(
    "settings (rev 4): the page selects LifeSettings.aimSuggestions, and reads again without it when only that column is missing (isMissingRev4Column)",
    /select: \{ dailyCapacityMin: true, capacitySetAt: true, debtWriteOff: true, aimSuggestions: true \}/.test(page) &&
      /if \(!isMissingRev4Column\(err\)\) throw err;/.test(page) &&
      /return life && \{ \.\.\.life, aimSuggestions: null \};/.test(page)
  );
  check(
    "settings (rev 4): the cookie joins the page's one Promise.all, and the switch is aimPromptOf's rule (a legacy 'off' cookie reads off; a snooze does not)",
    /const \[life, fields, progression, jar\] = await Promise\.all\(\[loadLifeSettings\(userId\), loadFieldFocus\(userId\), loadProgression\(userId\), cookies\(\)\]\);/.test(page) &&
      /aimSuggestions: aimPromptOf\(jar\.get\(AIM_PROMPT_COOKIE\)\?\.value, life\?\.aimSuggestions \?\? null, today\) !== "OFF",/.test(page)
  );
  const today: DayKey = "2026-12-22";
  check(
    "settings (rev 4): the switch reads off for the stored no and for a legacy 'off' cookie, on when never set or snoozed",
    aimPromptOf("off", null, today) === "OFF" && aimPromptOf(undefined, false, today) === "OFF" && aimPromptOf(undefined, null, today) !== "OFF" && aimPromptOf(laterCookieValue(today), true, today) !== "OFF"
  );
  check(
    "settings (fix round): the LATER line's × (HIDDEN, a 'hide:' cookie) is a snooze, not a no: the switch reads on, and the stored no still reads off",
    aimPromptOf(hideCookieValue(today), null, today) === "HIDDEN" && aimPromptOf(hideCookieValue(today), true, today) !== "OFF" && aimPromptOf(hideCookieValue(today), false, today) === "OFF"
  );
  const view = codeOf(read("src/components/settings/SettingsView.tsx"));
  check(
    "settings (rev 4): the row sits in the Days card, only when the page passed the switch, wired to actions/roadmap setAimSuggestions",
    /\{aimSuggestions !== undefined && <AimSuggestionsRow initial=\{aimSuggestions\} \/>\}/.test(view) &&
      /import \{ setAimSuggestions \} from "@\/app\/actions\/roadmap";/.test(view) &&
      /write = setAimSuggestions/.test(view) &&
      view.indexOf("<AimSuggestionsRow initial") > view.indexOf("function DaysSection(") &&
      view.indexOf("<AimSuggestionsRow initial") < view.indexOf("function DebtWriteOffRow(")
  );
  check(
    "settings (rev 4): a refusal (writes off) is said once and the switch goes back, as Accept a loss does",
    /if \(!res\.ok\) \{\s*setOn\(!next\);\s*setError\(res\.error\);\s*\}/.test(view.slice(view.indexOf("export function AimSuggestionsRow")))
  );
}

/** Renders Settings' view over fixture data (the switch on, off, and absent), and runs the fixtures' recorder. */
async function settingsRenderChecks() {
  try {
    const { SettingsView, AIM_SUGGESTIONS_COPY } = await import("../src/components/settings/SettingsView");
    const { aimSuggestionsRecorder, AIM_SUGGESTION_FIXTURES } = await import("../src/app/dev/style/settings/SettingsFixtures");
    const base = { capacity: { minutes: 240, set: true }, focus: null, fields: [], duty: { today: "2026-12-22" as DayKey, launchDay: null, debtWriteOff: false } };
    const html = (aimSuggestions: boolean | undefined) => renderToStaticMarkup(createElement(SettingsView, { data: { ...base, aimSuggestions } }));
    const sw = (h: string) => /role="switch" aria-checked="(true|false)" aria-label="Suggest setting an aim"/.exec(h)?.[1] ?? null;
    const on = html(true);
    const off = html(false);
    const none = html(undefined);
    check(
      "settings (rev 4): a pure render shows the row's words, and the switch follows aimSuggestions (on, off)",
      on.includes(AIM_SUGGESTIONS_COPY.name) && on.includes(AIM_SUGGESTIONS_COPY.note) && sw(on) === "true" && sw(off) === "false",
      `${sw(on)} / ${sw(off)}`
    );
    check("settings (rev 4): with no switch passed there is no row (no control that does nothing)", !none.includes(AIM_SUGGESTIONS_COPY.name) && sw(none) === null);
    const words = `${AIM_SUGGESTIONS_COPY.name} ${AIM_SUGGESTIONS_COPY.note} ${AIM_SUGGESTIONS_COPY.label}`;
    // Fix round 2: the spec's note named You and Today; capture's "Make it an aim" now honours the switch too (lane C's
    // offersAim offers only on ASK), so the note names it, and names it exactly while that holds (below).
    check(
      "settings (rev 4): the copy names every surface the switch quiets, never names Gemini, earn, mastery or a bare quest, and never claims the draft or start lines",
      AIM_SUGGESTIONS_COPY.note === "With no aim set, You suggests one; Today does on a new week, a new month or your first day back, then once a month; and capture offers to make a long goal your aim." &&
        AIM_SUGGESTIONS_COPY.label === "Suggest setting an aim" &&
        !/gemini|\bearns?\b|master|\bquests?\b|draft|milestone/i.test(words)
    );
    const captureQuiet = captureQuietedByPrompt();
    check(
      "settings (fix round 2): the note names capture's offer exactly while the switch quiets it (aim-capture offersAim offers a long goal only on ASK, never on OFF)",
      captureQuiet && /capture offers to make a long goal your aim/.test(AIM_SUGGESTIONS_COPY.note),
      `offersAim honours the prompt: ${captureQuiet}`
    );
    const ok = aimSuggestionsRecorder();
    await ok.write(false);
    await ok.write(true);
    check("settings fixtures (rev 4): the recorder records setAimSuggestions(false) when it turns off and (true) when it turns on", JSON.stringify(ok.calls) === "[false,true]");
    const refused = aimSuggestionsRecorder(ROADMAP_WRITES_OFF);
    const res = await refused.write(false);
    check("settings fixtures (rev 4): with writes off the recorder refuses with the standard copy", !res.ok && res.error === ROADMAP_WRITES_OFF && JSON.stringify(refused.calls) === "[false]");
    check("settings fixtures (rev 4): on, off and writes-off states", AIM_SUGGESTION_FIXTURES.map((f) => f.key).join(",") === "on,off,writes-off");
  } catch (err) {
    check("settings (rev 4): SettingsView renders over fixture data", false, err instanceof Error ? err.message : String(err));
  }
}

// 9f. Carry-overs lane Y owns (rev-3 fix round 2): the library's level filter, and the reset's roadmap counts.
async function carryOverChecks() {
  const lib = codeOf(read("src/components/library/LibrarySearch.tsx"));
  check(
    "library: the level filter clamps, clears and reads 'of N' at LEVEL_FILTER_MAX (20), so levels 13–20 are never hidden by a cleared chip",
    !/MASTERY_LEVEL/.test(lib) &&
      /if \(f\.minLevel > 1 \|\| f\.maxLevel < LEVEL_FILTER_MAX\) \{/.test(lib) &&
      /clear: \(\) => set\(\{ minLevel: 1, maxLevel: LEVEL_FILTER_MAX \}\)/.test(lib) &&
      (lib.match(/max=\{LEVEL_FILTER_MAX\}/g) ?? []).length === 2 &&
      /Math\.min\(LEVEL_FILTER_MAX, Number\(e\.target\.value\) \|\| LEVEL_FILTER_MAX\)/.test(lib) &&
      /of \{LEVEL_FILTER_MAX\}/.test(lib) &&
      // The row's level now speaks the detail's own line ("L9 · mastery at 12", library-model levelLine), in IdeaRow.
      /<span className="sr-only">\{levelLine\(idea\.level\)\}<\/span>/.test(codeOf(read("src/components/library/IdeaRow.tsx")))
  );
  try {
    const { LEVEL_FILTER_MAX } = await import("../src/components/library/library-model");
    const { MAX_LEVEL } = await import("../src/lib/xp");
    check("library: LEVEL_FILTER_MAX is xp.ts MAX_LEVEL", LEVEL_FILTER_MAX === MAX_LEVEL && MAX_LEVEL === 20);
    const { roadmapResetLine } = await import("../src/components/taxonomy/DangerZone");
    const { RESET_ARCHIVE_NOTE } = await import("../src/lib/reset-scopes");
    const counts = { roadmaps: 2, openRoadmaps: 1 };
    check(
      "danger zone: 'life' and 'everything' state the roadmaps they delete; 'ideas' and 'knowledge' the open roadmap they archive (ROADMAP_RESET_EFFECT)",
      /Also deletes 2 roadmaps/.test(roadmapResetLine("life", counts) ?? "") &&
        /Also deletes 2 roadmaps/.test(roadmapResetLine("everything", counts) ?? "") &&
        (roadmapResetLine("ideas", counts) ?? "").includes(RESET_ARCHIVE_NOTE) &&
        /archives your open roadmap/.test(roadmapResetLine("knowledge", counts) ?? "")
    );
    check(
      "danger zone: no roadmap line when the scope touches none (no roadmap; no open roadmap to archive), so no effect is claimed that won't happen",
      roadmapResetLine("life", { roadmaps: 0, openRoadmaps: 0 }) === null && roadmapResetLine("ideas", { roadmaps: 3, openRoadmaps: 0 }) === null && roadmapResetLine("knowledge", {}) === null
    );
  } catch (err) {
    check("carry-overs: library-model, xp and DangerZone import", false, err instanceof Error ? err.message : String(err));
  }
  const danger = codeOf(read("src/components/taxonomy/DangerZone.tsx"));
  check(
    "danger zone: the counts line states the roadmaps, and the chosen scope's roadmap line shows with it",
    /countOf\(counts, "roadmaps", "roadmap", "roadmaps"\)/.test(danger) && /\{spec && roadmapLine && <p className="t-meta">\{roadmapLine\}<\/p>\}/.test(danger) && /const roadmapLine = scope \? roadmapResetLine\(scope, counts\) : null;/.test(danger)
  );
  check("danger zone: an archived roadmap reads 'roadmaps archived' in the summary, with no minus (it is kept)", /roadmapsArchived: "roadmaps archived"/.test(codeOf(read("src/lib/reset-scopes.ts"))) && /RESET_DONE_LABEL\[k\]/.test(danger) && /KEPT_KEYS\.has\(k\) \? "" : MINUS/.test(danger));
}

/**
 * Renders /dev/style/art/you itself (the server page, with the real AimCard
 * inside the fixtures provider): one box per state plus the one under the
 * hero, each holding a card, none waiting on a builder, nothing thrown.
 */
async function aimPageRenderChecks() {
  // AimCard imports roadmap.css (so /you gets it with the card); Node can't load CSS.
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  let html = "";
  try {
    const { default: Page } = await import("../src/app/dev/style/art/you/page");
    html = renderToStaticMarkup(createElement(Page));
  } catch (err) {
    check("aim fixtures page: renders", false, err instanceof Error ? err.message : String(err));
    return;
  }
  const keys = aimCardFixtures("2026-12-22").map((f) => f.key);
  // The fixtures as the page built them (it anchors them on today's life day).
  const fixtures = aimCardFixtures(todayKey(new Date()));
  const boxes =[...html.matchAll(/data-aim-card="([^"]+)"/g)].map((m) => m[1]);
  check("aim fixtures page: one [data-aim-card] box per state, and the active card under the hero", boxes.length === keys.length + 1 && keys.every((k) => boxes.includes(k)) && boxes[0] === "under-hero", boxes.join(", "));
  check("aim fixtures page: no state waits on a roadmap builder", !html.includes("Fixture waits on the roadmap"));
  const segments = html.split(/data-aim-card="/).slice(1);
  // Each box is cut before the next fixture's label and note, which may quote the words checked for.
  const box = (key: string) => {
    const seg = segments.find((s) => s.startsWith(`${key}"`)) ?? "";
    const end = seg.indexOf("data-aim-fixture=");
    return end >= 0 ? seg.slice(0, end) : seg;
  };
  // Revision 4 (F-R4-1): OFF renders nothing; every other box holds a card (.rm-ac, the ASK card .rm-ac-call, or the LATER line .rm-ac-empty).
  // The fix round's OFF and HIDDEN boxes are held below: nothing, or at most a last aim's line.
  const quietKeys = ["empty-off", "empty-off-last-aim", "empty-hidden", "empty-hidden-last-aim"];
  const bare = segments.filter((seg) => !quietKeys.some((k) => seg.startsWith(`${k}"`)) && !/class="card rm-ac(?:-empty|-call)?[ "]/.test(seg)).map((seg) => seg.slice(0, seg.indexOf('"')));
  check("aim fixtures page: every box but OFF and HIDDEN holds an Aim card (.rm-ac, the ASK card .rm-ac-call, or the LATER line .rm-ac-empty)", bare.length === 0, bare.join(", "));
  check("aim fixtures page (rev 4): OFF (suggestions off) renders nothing in its box", !/class="card rm-ac/.test(box("empty-off")) && box("empty-off").length > 0);
  const askKeys = ["empty-ask", "empty-ask-seed", "empty-ask-last-aim", "empty-ask-continue", "empty-ask-seed-last-aim", "done-30"];
  const laterKeys = ["empty-later", "empty-later-last-aim"];
  // Every ASK box, and the LATER line with no last aim, offers "Set an aim"; with a last aim the LATER line reads
  // "Last aim: Aim rank Paragon · Set your next aim →" (F-R4-1, spec line 405), so it offers the next aim instead.
  const setAnAimKeys = [...askKeys, "empty-later"];
  check(
    "aim fixtures page (rev 4): every ASK box and the LATER line offer 'Set an aim'; the LATER line after a reached aim offers 'Set your next aim' (inert here: the fixtures provider)",
    setAnAimKeys.every((k) => /Set an aim/.test(box(k))) && /Set your next aim/.test(box("empty-later-last-aim")),
    [...setAnAimKeys.filter((k) => !/Set an aim/.test(box(k))), ...(/Set your next aim/.test(box("empty-later-last-aim")) ? [] : ["empty-later-last-aim"])].join(", ")
  );
  // The fix round's quiet states (lane 0's HIDDEN; OFF with a last aim, F-R4-2): never a suggestion — no "Set an aim",
  // no "Set your next aim", no Not now or ×, no link to a new aim — and anything shown is the last aim's own line.
  {
    const aimCardCode = codeOf(read("src/components/roadmap/AimCard.tsx"));
    const hiddenLanded = /["']HIDDEN["']/.test(aimCardCode);
    const suggests = (k: string) => /Set an aim|Set your next aim|Not now|Don&#x27;t suggest this|href="\/you\/roadmap\/new"|<textarea/.test(box(k));
    const onlyLastAim = (k: string) => !/class="card rm-ac/.test(box(k)) || (/Last aim:/.test(box(k)) && /Aim rank/.test(box(k)));
    check(
      "aim fixtures page (fix round): OFF with a last aim never suggests an aim (at most the last aim's line: its Aim rank, no link to a new aim, no ×)",
      !suggests("empty-off-last-aim") && onlyLastAim("empty-off-last-aim")
    );
    // The you-aim mark names a card that offers an aim: a quiet box, which offers nothing, carries none.
    const untoured = (k: string) => !/data-tour="you-aim"/.test(box(k));
    check("aim fixtures page (fix round): OFF boxes carry no you-aim mark", untoured("empty-off") && untoured("empty-off-last-aim"));
    const hiddenOk =
      ["empty-hidden", "empty-hidden-last-aim"].every((k) => !suggests(k) && onlyLastAim(k) && untoured(k)) && !/class="card rm-ac/.test(box("empty-hidden")) && box("empty-hidden").length > 0;
    // R5's HIDDEN has landed (fix round 2): a regression is a FAIL, never a wait.
    check("aim fixtures page (fix round): HIDDEN renders as OFF does: nothing, or with a last aim only its line, never a suggestion", hiddenLanded && hiddenOk);
    // F-R4-2: "the achievement never vanishes from the character page", as the rules page publishes it ("Either way your
    // last aim's Aim rank stays on You"): OFF and HIDDEN with a last aim keep its line (lens 3, finding 14).
    const vanished = ["empty-off-last-aim", "empty-hidden-last-aim"].filter((k) => !/Last aim:/.test(box(k)) || !/Aim rank/.test(box(k)));
    const published = /Either way your last aim&apos;s Aim rank stays on You,\s+with nothing that asks\./.test(read("src/app/today/rules/page.tsx"));
    check("aim fixtures page (fix round): with suggestions off or hidden, the last aim's Aim rank stays on the card, as the rules page says", published && vanished.length === 0 && hiddenLanded, vanished.join(", "));
  }
  // The rev-4 card itself is R5's (AimCard.tsx), landed: each is a FAIL if it regresses (fix round 2: no wait left).
  {
    const r5Landed = !/STUB: lane R5 implements/.test(read("src/components/roadmap/AimCard.tsx"));
    const idx = (k: string, s: string) => box(k).indexOf(s);
    const rev4: [string, boolean][] = [
      [
        "the ASK card: 'Set an aim', a 140-character box, Not now and Don't suggest this, data-tour=\"you-aim\", and no Gemini",
        askKeys.every((k) => /class="card rm-ac-call/.test(box(k)) && /data-tour="you-aim"/.test(box(k)) && /maxLength="140"|maxlength="140"/.test(box(k)) && /Not now/.test(box(k)) && /Don&#x27;t suggest this/.test(box(k)) && !/Gemini/.test(box(k))),
      ],
      ["the ASK card's rank line names Paragon as 'the aim held at Mastered (level 12)'", askKeys.every((k) => /Stages you reach raise your Aim rank, from Initiate toward Paragon: the aim held at Mastered \(level 12\)\./.test(box(k)))],
      [
        "the seed line shows with a seed and an empty box, and never without a seed",
        ["empty-ask-seed", "empty-ask-seed-last-aim"].every((k) => /Start from your long goal/.test(box(k))) && ["empty-ask", "empty-ask-last-aim", "done-30"].every((k) => !/Start from your long goal/.test(box(k))),
      ],
      ["the last aim's line shows only with a last aim, 'Aim rank' before its rank", ["empty-ask-last-aim", "empty-ask-continue", "empty-ask-seed-last-aim", "done-30"].every((k) => /Last aim:/.test(box(k)) && /Aim rank/.test(box(k))) && !/Last aim:/.test(box("empty-ask"))],
      ["an unsent aim starts the box, with 'Continue where you left off' and the primary 'Continue'", box("empty-ask-continue").includes(UNSENT_AIM) && /Continue where you left off/.test(box("empty-ask-continue")) && />Continue</.test(box("empty-ask-continue"))],
      ["LATER is one .rm-ac-empty line whose × is 'Not now: no aim suggestions for 4 weeks'", laterKeys.every((k) => (box(k).match(/rm-ac-empty/g) ?? []).length === 1 && /aria-label="Not now: no aim suggestions for 4 weeks"/.test(box(k)))],
      ["LATER after a reached aim names the last aim's Aim rank", /Last aim: Aim rank/.test(box("empty-later-last-aim"))],
      ["done 3 days after the reach: Open roadmap leads, Set your next aim second", idx("done-reached", "Open roadmap") >= 0 && idx("done-reached", "Set your next aim") > idx("done-reached", "Open roadmap")],
      ["done unreached, and done a week after the reach: Set your next aim leads, Open roadmap second", ["done-unreached", "done"].every((k) => idx(k, "Set your next aim") >= 0 && idx(k, "Open roadmap") > idx(k, "Set your next aim"))],
    ];
    for (const [name, ok] of rev4) check(`aim fixtures page (rev 4): ${name}`, r5Landed && ok);
    // Lens 3 (major), R5's seedShown (fix round 2; Y → R5 handoff 13, now strict): with text in the box the seed hides,
    // so a tap can't replace the typed aim (and the continue state stays under 410 px). The continue fixture holds a
    // seed, so the check can't pass for want of one.
    check(
      "aim fixtures page (fix round 2): the seed never renders while the box holds an unsent aim (empty-ask-continue has a seed and shows no 'Start from your long goal')",
      fixtures.find((f) => f.key === "empty-ask-continue")?.empty?.seed != null && box("empty-ask-continue").length > 0 && !/Start from your long goal/.test(box("empty-ask-continue"))
    );
    try {
      const { seedShown } = await import("../src/components/roadmap/AimCard");
      const seed = fixtures.find((f) => f.key === "empty-ask-seed")?.empty?.seed ?? null;
      check(
        "aim card (fix round 2): seedShown is the rule: a seed with an empty or blank box shows, any typed text hides it, no seed never shows",
        seed != null && seedShown(seed, "") && seedShown(seed, "   ") && !seedShown(seed, UNSENT_AIM) && !seedShown(seed, " x ") && !seedShown(null, "") && !seedShown(undefined, "")
      );
    } catch (err) {
      check("aim card (fix round 2): seedShown imports", false, err instanceof Error ? err.message : String(err));
    }
  }

  // Fix round 2 (F-R4-16; lens 3 #13 and #17; lane 0's AimCardView.legacyView, contracts §16.3): a plan made before
  // revision 4 on /you. The card shows the aim, the Area and its banner's one action, "Wording from an earlier Gemini
  // draft is hidden." only when a row was Gemini's, and no milestone, Aim rank or Proficiency. An open plan offers
  // "Start again at a depth" (with its measure line), carrying the old plan's own Domains and Area Field into the new
  // intake with `replaces`; a draft offers "Draft it again"; a closed one only "Set your next aim" (no replaces).
  try {
    const copy = await import("../src/components/roadmap/roadmap-copy");
    const card = await import("../src/components/roadmap/AimCard");
    const act = box("legacy-active");
    const dr = box("legacy-draft");
    const dn = box("legacy-done");
    const count = (b: string, w: string) => b.split(w).length - 1;
    const quiet = (b: string) => b.length > 0 && !/Proficiency|Aim rank|rm-ac-meter|Milestone \d/.test(b) && /class="card rm-ac[ "]/.test(b) && /data-tour="you-aim"/.test(b);
    check(
      "aim fixtures page (fix round 2): an open legacy plan shows its banner, the hidden-wording line, Start again at a depth and its measure line, and no milestone, rank or Proficiency",
      quiet(act) && act.includes(copy.LEGACY_ACTIVE_BANNER) && act.includes(copy.LEGACY_GEMINI_HIDDEN) && act.includes(copy.LEGACY_MEASURE_LINE) && count(act, copy.START_AGAIN_AT_DEPTH_WORD) === 2,
      act.slice(0, 160)
    );
    check(
      "aim fixtures page (fix round 2): a legacy draft shows its banner and Draft it again, and no hidden-wording line when no row was Gemini's",
      quiet(dr) && dr.includes(copy.LEGACY_DRAFT_BANNER) && dr.includes(copy.DRAFT_IT_AGAIN_WORD) && !dr.includes(copy.LEGACY_GEMINI_HIDDEN) && !dr.includes(copy.START_AGAIN_AT_DEPTH_WORD)
    );
    check(
      "aim fixtures page (fix round 2): a closed legacy plan offers only Set your next aim (no Start again: only an open plan is replaced), with the hidden-wording line",
      quiet(dn) && dn.includes(copy.LEGACY_GEMINI_HIDDEN) && dn.includes(copy.AIM_NEXT_AIM) && !dn.includes(copy.START_AGAIN_AT_DEPTH_WORD) && !dn.includes(copy.LEGACY_MEASURE_LINE)
    );
    const fxView = (k: string) => buildAimFixture(fixtures.find((f) => f.key === k)!).view!;
    const open = fxView("legacy-active");
    check(
      "aim card (fix round 2): legacyAimActionOf: an open legacy plan starts again, a draft drafts again, a closed one sets the next aim",
      card.legacyAimActionOf(open.state) === "START_AGAIN" && card.legacyAimActionOf(fxView("legacy-draft").state) === "DRAFT_AGAIN" && card.legacyAimActionOf(fxView("legacy-done").state) === "NEXT_AIM"
    );
    const h = card.legacyRestartHandoffOf(open);
    check(
      "aim card (fix round 2): Start again at a depth hands the new intake the aim, `replaces`, and the old plan's own Domains and Area Field from legacyView",
      h != null && h.source === "restart" && h.aim === open.aim && h.replaces === open.roadmapId && JSON.stringify(h.domainIds) === JSON.stringify(open.legacyView?.domainIds) && h.areaFieldId === open.legacyView?.areaFieldId,
      JSON.stringify(h)
    );
    const bare = card.legacyRestartHandoffOf({ ...open, legacyView: undefined });
    check(
      "aim card (fix round 2): without legacyView (a loader that doesn't fill it) the handoff invents no Domains, and the Area still travels",
      bare != null && bare.domainIds === undefined && bare.areaFieldId === (open.area?.kind === "FIELD" ? open.area.fieldId : null),
      JSON.stringify(bare)
    );
    // The form's side (F-R5-8, RoadmapForm.handoffDraftOf): with no Domains carried it chooses only the ones the aim
    // names, so a Domain of the Area that holds cards but isn't named stays out; carried ones are kept as they came.
    const form = await import("../src/components/roadmap/RoadmapForm");
    const areaId = bare?.areaFieldId ?? null;
    const area = { id: areaId ?? "-", name: "Area", level: 3, cards: 40, inMaintenance: false, paceMeasured: true, domains: [{ id: "d-unnamed", name: "Zyzzyva Quorum", cards: 40, atSix: 9, atTop: 1, paceMeasured: true }] };
    const blank = form.emptyIntakeDraft("2026-10-06");
    const fromBare = bare ? form.handoffDraftOf(blank, bare, [area]) : null;
    const fromOwn = h ? form.handoffDraftOf(blank, { ...h, areaFieldId: areaId }, [area]) : null;
    check(
      "aim card → form (F-R5-8): the restart handoff with no Domains lands with the Area and 0 Domains chosen (one holding 40 cards the aim doesn't name stays out); with the old plan's Domains, those exactly",
      areaId != null && fromBare?.fieldId === areaId && JSON.stringify(fromBare?.domainIds) === "[]" && fromBare?.aim === open.aim && JSON.stringify(fromOwn?.domainIds) === JSON.stringify(h?.domainIds) && (h?.domainIds?.length ?? 0) > 0,
      JSON.stringify([fromBare?.domainIds, fromOwn?.domainIds])
    );
  } catch (err) {
    check("aim fixtures page (fix round 2): the legacy card renders and its helpers import", false, err instanceof Error ? err.message : String(err));
  }

  // Fix round 2, as R5's AimCard renders the fixtures (fields lane 0 added; R4 fills them live).
  const aimSrc = codeOf(read("src/components/roadmap/AimCard.tsx"));
  const r5 = "R5 (AimCard.tsx): fix round 2, contracts §11.4.5";
  // The ACCEPTED caption: "as measured at acceptance on <day>" only for a reading of the acceptance day.
  const captionOk = /as measured at acceptance on /.test(box("accepted")) && !/at acceptance/.test(box("accepted-later"));
  check(
    `aim fixtures page: 'as measured at acceptance on <day>' shows for the acceptance day's reading only, never once a later reading stands (${r5}: isAcceptanceReading)`,
    /\bisAcceptanceReading\b/.test(aimSrc) && captionOk,
    `${/as measured at acceptance on /.test(box("accepted"))} / ${!/at acceptance/.test(box("accepted-later"))}`
  );
  // A Gemini title's NUMBER spans are struck on the card's milestone line.
  const strikeOk = /<s>1%<\/s>/.test(box("between"));
  check(`aim fixtures page: the between card strikes the '1%' in Gemini's undecided title (${r5}: titleStruck)`, /\btitleStruck\b/.test(aimSrc) && strikeOk);
  // Live-shaped: a view without acceptedDay (R4 not filling it) never claims the acceptance.
  {
    try {
      const { AimCard } = await import("../src/components/roadmap/AimCard");
      const { FixtureRoadmapProvider } = await import("../src/components/roadmap/roadmap-runtime");
      const today = todayKey(new Date());
      const accepted = buildAimFixture(aimCardFixtures(today).find((f) => f.key === "accepted")!).view!;
      const bare = renderToStaticMarkup(createElement(FixtureRoadmapProvider, null, createElement(AimCard, { view: { ...accepted, acceptedDay: undefined }, promptDismissed: false, today })));
      check("aim card: without acceptedDay (a loader that doesn't fill it) the ACCEPTED caption never claims the acceptance", /Proficiency/.test(bare) && !/at acceptance/.test(bare));
    } catch (err) {
      check("aim card: renders a live-shaped ACCEPTED view", false, err instanceof Error ? err.message : String(err));
    }
  }
}

// ===== R2 Rank & Aim card (ui-motion.md §3.3 screen 9, §7.9, §11.4 /you): its checks, between these markers only =====
/**
 * The Aim card states on /dev/style/art/you after the UI-motion lane R2 (the real
 * AimCard inside the fixtures provider, as aimPageRenderChecks renders them):
 * ≤ 14 app words per card (the ASK card with a last aim or a seed is noted, §3.3
 * keeps both lines), the ASK card with no band and a static route, the rank key
 * with no surface in it (the page's), the seal only on a reached aim, and the
 * honest lines each state must keep visible.
 */
async function r2AimCardChecks() {
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  let html = "";
  try {
    const { default: Page } = await import("../src/app/dev/style/art/you/page");
    html = renderToStaticMarkup(createElement(Page));
  } catch (err) {
    check("R2 aim card (/you fixtures): the page renders", false, err instanceof Error ? err.message : String(err));
    return;
  }
  const wc = (await import("./word-count.mjs")) as typeof import("./word-count.mjs");
  const model = await import("../src/components/roadmap/roadmap-ui-model");
  const copy = await import("../src/components/roadmap/roadmap-copy");
  const { planBasis } = await import("../src/components/glyph/useSeen");
  const segs = html.split(/data-aim-card="/).slice(1);
  const boxOf = (key: string) => {
    const seg = segs.find((s) => s.startsWith(`${key}"`)) ?? "";
    const end = seg.indexOf("data-aim-fixture=");
    return end >= 0 ? seg.slice(0, end) : seg;
  };
  /** The card itself: the section marked data-wc-block="aim-card", balanced. */
  const cardOf = (key: string) => {
    const b = boxOf(key);
    const m = /<section\b[^>]*data-wc-block="aim-card"/.exec(b);
    if (!m) return "";
    const re = /<(\/?)section\b[^>]*>/g;
    re.lastIndex = m.index;
    let depth = 0;
    for (let t = re.exec(b); t; t = re.exec(b)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) return b.slice(m.index, re.lastIndex);
    }
    return b.slice(m.index);
  };
  const visible = (h: string) => wc.visibleText(h, { width: 344 }).replace(/\s+/g, " ");
  const words = (h: string) => wc.countAppWords(h, { width: 344 }).count;
  const keys = aimCardFixtures("2026-12-22").map((f) => f.key);
  const withCard = keys.filter((k) => cardOf(k).length > 0);

  // §3.2 row 9: every state ≤ 14 app words; the ASK card with a last aim or a seed is noted (its two lines are §3.3's and pinned).
  const askLong = (h: string) => /class="card rm-ac-call/.test(h) && /rm-ac-last|rm-ac-seed/.test(h);
  const over = withCard.filter((k) => !askLong(cardOf(k)) && words(cardOf(k)) > 14);
  check("R2 aim card (/you fixtures, §3.2 row 9): every card holds ≤ 14 app words, its own section marked data-wc-block", withCard.length > 25 && over.length === 0, over.map((k) => `${k}: ${words(cardOf(k))}`).join(", "));
  for (const k of withCard.filter((x) => askLong(cardOf(x)))) notes.push(`R2 aim card: ${k} (the ASK card with a last aim or a seed) reads ${words(cardOf(k))} app words; §3.3 keeps both lines and the pinned last-aim markup can't mark the quoted aim own — a lead decision (R2 handoff)`);

  // §11.4: the ASK card has no band and no route-invite motion: an unlit seal and the static [route], nothing armed.
  const askKeys = ["empty-ask", "empty-ask-seed", "empty-ask-last-aim", "empty-ask-continue", "empty-ask-seed-last-aim", "done-30"];
  const askBad = askKeys.filter((k) => {
    const c = cardOf(k);
    return !c || /class="shd\b|data-wait|data-play|data-mg-armed/.test(c) || !/<span class="mg-rs mg-rs-34" data-rank="0" data-s="idle"/.test(c) || !/data-g="route"/.test(c);
  });
  const askSrc = /function AskCard[\s\S]*?\n\}\n/.exec(read("src/components/roadmap/AimCard.tsx"))?.[0] ?? "";
  check("R2 aim card (§11.4): the ASK card has no band and no route-invite motion — an unlit RankSeal 34 and the static [route], no seen event in AskCard", askSrc.length > 0 && askBad.length === 0 && !/usePlayOnSeen|useSeenEvent|playGlyph/.test(askSrc), askBad.join(", "));
  check("R2 aim card: the ASK card's why is one tap away (the (i) panel holds the body and the rank line; the box's description points at it)", askKeys.every((k) => cardOf(k).includes(copy.AIM_CALL_BODY)) && /describes=\{ids\.box\}/.test(askSrc));

  // §11.4: the Aim card's rank seen key equals AimHeader's — the plan basis, `what` "rank", no surface in it.
  const ranked = aimCardFixtures("2026-12-22")
    .map((f) => buildAimFixture(f).view)
    .filter((v): v is AimCardView => v != null && v.rank != null && !v.legacy && ["ACTIVE", "ACCEPTED", "PAST_DUE", "DONE"].includes(v.state));
  const keyBad = ranked.filter((v) => {
    const k = model.seenKeyOf(model.seenBasesOfAimCard(v), model.SEEN_WHAT.rank);
    const mv = v as AimCardView & { version?: number | null };
    if (!k) return v.acceptedDay != null && typeof mv.version === "number";
    return k.what !== "rank" || k.roadmapId !== v.roadmapId || k.basis !== planBasis(v.acceptedDay!, mv.version!);
  });
  check("R2 aim card (§11.4): the rank seen key is the page's — the plan basis (acceptance day and version), what 'rank', no surface", ranked.length > 10 && keyBad.length === 0, keyBad.map((v) => v.roadmapId).join(", "));
  check("R2 aim card: the card's RankSeal keys on that basis (ProficiencyBlock's seal, the bases the card hands it)", /seen=\{bases\}/.test(read("src/components/roadmap/AimCard.tsx")) && /const sealKey = seenBaseOf\(bases, "plan"\)/.test(read("src/components/roadmap/ProficiencyBlock.tsx")));

  // §11.4: DONE closed unreached shows no [m.seal]; reached shows it.
  check("R2 aim card (§11.4): DONE closed unreached shows no [m.seal]; reached shows it", !/data-g="m\.seal"/.test(cardOf("done-unreached")) && /data-g="m\.seal"/.test(cardOf("done-reached")) && visible(cardOf("done-unreached")).includes("the aim wasn't reached"));

  // The honest lines each state keeps visible (§8).
  const fallen = cardOf("fallen");
  check("R2 aim card: fallen — '↓ 1 since Sun' visible in ink (spoken 'down 1 since Sunday'), the cause in the (i)", /↓ 1 since Sun/.test(visible(fallen)) && fallen.includes("down 1 since Sunday") && /data-tip-panel="info"[^>]*>[\s\S]*card levels slipped/.test(fallen));
  const switched = cardOf("switched-off");
  check("R2 aim card: switched off at Start — no fall line (a rebase is no fall), the Changed line in the (i)", !/↓/.test(visible(switched)) && /data-tip-panel="info"[^>]*>[\s\S]*Changed on/.test(switched));
  const notRec = cardOf("not-recorded");
  check("R2 aim card: not recorded — «not recorded here» opens NOT_RECORDED_HERE and the banner; no clock beside a live figure", /data-hc="not-recorded"/.test(notRec) && notRec.includes(copy.WRITES_OFF_BANNER.replace(/'/g, "&#x27;")) && !/data-g="ev\.measured"/.test(/class="rm-rp-pf"[\s\S]*?class="rm-pf-l"/.exec(notRec)?.[0] ?? ""));
  check("R2 aim card: new rank — the held rank's seal (done) and the static 'new' marker beside its name", /data-s="done"/.test(cardOf("new-rank")) && /<span class="rm-new">new /.test(cardOf("new-rank")));
  const pend = cardOf("pending-reach");
  check(
    "R2 aim card: pending reach — 'counts from' once in all the card's text; a strip (when the card carries the rows) draws its node as a dashed ring",
    (wc.textOfNode(wc.parseMarkup(pend) as never) as string).split("counts from").length - 1 === 1 && (!/mg-rr-strip/.test(pend) || /data-state="PENDING_REACH"[\s\S]*?stroke-dasharray="4 4"/.test(pend))
  );
  check("R2 aim card: accepted — «at acceptance» beside the %; accepted later — the measured time, never 'at acceptance'", /data-hc="at-acceptance"/.test(cardOf("accepted")) && !/at acceptance/.test(cardOf("accepted-later")) && /data-g="ev\.measured"/.test(cardOf("accepted-later")));
  check("R2 aim card: running with no run in the view, and a stale run — the weave is static SVG (no data-wait, no pause button)", ["running", "running-stale"].every((k) => /data-shd="weave" data-shd-kind="static"/.test(cardOf(k)) && !/data-wait|Pause animation/.test(cardOf(k))));
  check("R2 aim card: no reading — the band's unlit marks (no walked path, no dot), the % column says so", /data-shd="horizon"/.test(cardOf("no-reading")) && !/shd-walk|shd-front/.test(cardOf("no-reading")) && /class="rm-rp-pf rm-rp-none"/.test(cardOf("no-reading")));
  const legacyBad = ["legacy-active", "legacy-draft", "legacy-done"].filter((k) => !/data-hc="legacy"/.test(cardOf(k)) || /class="shd\b/.test(cardOf(k)));
  check("R2 aim card: a legacy plan's banner is «older plan» (its banner one tap away), with no band", legacyBad.length === 0, legacyBad.join(", "));
  check("R2 aim card: no title attribute and nothing red on any card", withCard.every((k) => !/ title="|owed|danger/.test(cardOf(k))));
}
// ===== /R2 =====

// ── 10. Momentum on You, the rules and Settings (momentum.md §B.5, §E.7, §G.3; lane E) ──────────
// The §G.3 re-pins (the week quests' pay line; the rules page's constants), the Life tab, the /you settle,
// /today/week's caps from the week's own model, and Settings' evening nudge. Before MOMENTUM_LAUNCH_DAY every
// one of these renders exactly as it did; the live branches are held to the code that pays.
async function momentumChecks() {
  const M = await import("../src/lib/momentum");
  const LE = await import("../src/lib/life-economy");
  const { MODE_LABEL } = await import("../src/lib/life-grade");
  const rules = read("src/app/today/rules/page.tsx");
  const rulesCode = codeOf(rules);
  const fnSrc = (name: string) => {
    const i = rules.indexOf(`function ${name}(`);
    return i < 0 ? "" : rules.slice(i, rules.indexOf("\n}\n", i));
  };

  // §G.3 you-check :1986 re-pin: a single quest pays nothing; a fully kept plan week pays 30 XP and 10 MP; one plan
  // quest a day is on Today. Before launch the line is exactly what it was.
  const line = fnSrc("WeekQuestPayLine");
  const flatLine = line.replace(/\s+/g, " ");
  check(
    "rules roadmap (§G.3): the week quests card renders WeekQuestPayLine with the page's momentum gate, and nothing else says what week quests pay",
    /<WeekQuestPayLine live=\{momentumOn\} \/>/.test(fnSrc("RoadmapRules")) && /momentumOn=\{momentumOn\}/.test(rules) && !/<li>Week quests pay nothing/.test(fnSrc("RoadmapRules"))
  );
  check(
    "rules roadmap (§G.3): before launch, week quests pay nothing, add nothing to Today's counts or the bell, and never link to Review (verbatim)",
    /if \(!live\) return <li>Week quests pay nothing, add nothing to Today&apos;s counts or the bell, never read red, and never link to Review\.<\/li>;/.test(line)
  );
  check(
    "rules roadmap (§G.3): once live, a single week quest pays nothing, a fully kept plan week pays 30 XP and 10 MP (from MOMENTUM), one plan quest a day is on Today, and none links to Review",
    /A single week quest pays nothing\./.test(flatLine) &&
      /A fully kept plan week pays \{MOMENTUM\.PLAN_WEEK_XP\} XP and\{" "\} \{mpFigure\(MOMENTUM\.PLAN_WEEK_MP\)\}\{" "\}MP/.test(flatLine) &&
      /One plan quest a day is on Today, in Today&apos;s three/.test(flatLine) &&
      /never link to Review/.test(flatLine) &&
      M.MOMENTUM.PLAN_WEEK_XP === 30 &&
      M.MOMENTUM.PLAN_WEEK_MP === 10,
    flatLine.slice(0, 200)
  );

  // §G.3 you-check :1076-1079: the momentum constants are imported from the code that pays, and the cards type none.
  const imported = rules.match(/import \{([^}]*)\} from "@\/lib\/momentum"/)?.[1] ?? "";
  const needed = ["MOMENTUM", "MOMENTUM_START_FREEZES", "MOMENTUM_NUDGE", "RUN_MILESTONES", "QUEST", "TIER_GATE", "PERKS", "BRANCHES", "COSMETICS", "chestOdds", "chainMult", "lifeModsOf", "RAW_WORST_CASE_MOMENTUM", "EX_SESSION_MIN_MINUTES", "EX_PAY_BACK_DAYS", "lifeMpModelOn", "momentumLive", "momentumLaunchDay"];
  const missing = needed.filter((n) => !new RegExp(`\\b${n}\\b`).test(imported));
  check("rules momentum (§G.3): the cards' constants are imported from momentum.ts", missing.length === 0, missing.join(", "));
  const mr = fnSrc("MomentumRules");
  const body = mr.slice(mr.indexOf("return ("));
  // A formula's own digits (n(n + 1) / 2, 1 − e^…) are its shape, not a figure; everything else comes from the code.
  const typed = [...literalText(body.replace(/<Formula>[\s\S]*?<\/Formula>/g, "")).replace(/className="[^"]*"|kind="[^"]*"/g, "").matchAll(/\d+/g)].map((m) => m[0]);
  {
    const flat = rulesCode.replace(/\s+/g, " ");
    check(
      "rules: the first days are published: the small sizes, how long they last, the shorter first week and what is set, from the code",
      (flat.match(/QUEST\.SMALL\.MOVE\}/g) ?? []).length === 2 && (flat.match(/QUEST\.SMALL\.ANY\}/g) ?? []).length === 2 && /while \(smallStart\(done, today\)\)/.test(flat) && /Your first days ask for less\./.test(flat) && /with fewer than three days left it has no medal/.test(flat) && needOf(2) === null && needOf(3) !== null && !smallStart(new Set([1, 2, 3, 4, 5, 6, 7].map((n) => addDays("2026-01-31", -n))), "2026-01-31") && smallStart(new Set([4, 5, 6, 7, 8, 9, 10].map((n) => addDays("2026-01-31", -n))), "2026-01-31")
    );
  }
  {
    const fr = fnSrc("FindRules");
    const frTyped = [...literalText(fr.slice(fr.indexOf("return ("))).replace(/className="[^"]*"/g, "").matchAll(/\d+/g)].map((m) => m[0]);
    check(
      "rules collection: what a chest can hold, its chances, the woods and the thresholds come from the code that draws and wins them; none is typed",
      fr.length > 1500 && frTyped.length === 0 && /<FindRules \/>/.test(mr) && /FIND_WEIGHTS/.test(fr) && /WOODS\.map/.test(fr) && /DOING_AT\.join/.test(fr) && ["BOOST_GAP", "BOOSTS_A_WEEK", "BOOST_XP", "NEAR_FROM", "NEAR_SHARE", "RECENT_DAYS", "SHELF_SIZE", "MAIN_WEIGHT", "BACK_AFTER", "TREATS_OPEN"].every((n) => fr.includes(`{${n}}`) || fr.includes(`(${n})`)),
      frTyped.join(", ")
    );
  }
  check("rules momentum: the Momentum cards type no number by hand (outside their formulas)", mr.length > 3000 && typed.length === 0, typed.join(", "));
  check(
    "rules momentum: crit odds, chain and chest odds are published from the code (critP, CRIT_MULT, CRIT_DAY_MAX, chestOdds, PITY_AFTER, the pools)",
    /pctOf\(MOMENTUM\.CRIT_P\)/.test(mr) && /MOMENTUM\.CRIT_MULT/.test(mr) && /MOMENTUM\.CRIT_DAY_MAX/.test(mr) && /const odds = chestOdds\(\);/.test(mr) &&
      ["odds.common", "odds.uncommon", "odds.freeze", "odds.hoard", "odds.cosmetic"].every((k) => mr.includes(k)) &&
      /C\.PITY_AFTER/.test(mr) && /MOMENTUM\.CHEST_POOL_CAP/.test(mr) && /MOMENTUM\.CHAIN_WINDOW_MIN/.test(mr) && /f1\(RAW_WORST_CASE_MOMENTUM\)/.test(mr)
  );
  check(
    "rules momentum: the cards show only once momentum is live (launched 2026-10-12, they show from that day; before it, or with no launch day, the page is unchanged), with #momentum and #life-tree anchors",
    /const momentumOn = momentumLive\(today, momentumLaunch\);/.test(rulesCode) &&
      /\{momentumOn && momentumLaunch && \(\s*<section aria-labelledby="rules-momentum"/.test(rulesCode) &&
      /<Card id="momentum" title="Days with something done"/.test(mr) &&
      // Re-pinned for blueprint P2 (D6): the Life tree's card is "Life perks"; its #life-tree anchor stays.
      /<Card id="life-tree" title="Life perks"/.test(mr) &&
      rulesCode.indexOf("<MomentumRules") < rulesCode.indexOf("<RoadmapRules") &&
      M.MOMENTUM_LAUNCH_DAY === "2026-10-12" &&
      M.momentumLive("2026-10-12", M.MOMENTUM_LAUNCH_DAY) &&
      !M.momentumLive("2026-10-11", M.MOMENTUM_LAUNCH_DAY) &&
      !M.momentumLive("2026-10-12", null)
  );
  check(
    "rules momentum: K publishes SESSION ('paid by the walk') only once live; before, the four modes exactly as before",
    /SESSION: "Paid by the walk: /.test(rules) &&
      MODE_LABEL.SESSION === "paid by the walk" &&
      /Object\.keys\(momentumOn \? LIFE_PAY_MODE_FACTOR : PAY_MODE_FACTOR\) as LifePayMode\[\]/.test(rulesCode)
  );
  check(
    "rules momentum: the intro and the price card change only once live (the pre-launch words verbatim)",
    /Nothing is random: what a row says is what a tick\s+pays\./.test(rules) && /\{momentumOn \? \(/.test(rulesCode) && /\{momentumOn && \(\s*<p>\s*With momentum a price also takes S, M and X/.test(rulesCode)
  );
  const tracks = fnSrc("TracksRules");
  const pre = M.lifeMpModelOn("2026-10-12", null);
  const live = M.lifeMpModelOn("2026-10-19", "2026-10-12");
  check(
    "rules tracks: the kept-week MP, the cap and the capped reasons come from the model in force (today's constants before launch: 1.5, 8; from launch 18, 91 and kept plan weeks)",
    /const model = lifeMpModelOn\(today\);/.test(tracks) &&
      /model\.momentum \? model\.cappedReasons : CAPPED_REASONS/.test(tracks) &&
      /model\.momentum \? model\.weekCap : LIFE_MP_WEEK_CAP/.test(tracks) &&
      /mpRows\(dutyLive, model\)/.test(tracks) &&
      !pre.momentum && pre.weekCap === LE.LIFE_MP_WEEK_CAP && pre.mp.WEEK_KEPT === LE.LIFE_MP.WEEK_KEPT &&
      live.momentum && live.weekCap === 91 && live.mp.WEEK_KEPT === 18 && live.cappedReasons.includes("LIFE_PLAN_WEEK")
  );

  // /today/week: the last week's cap and the week card's per-track MP come from that week's own model.
  const week = codeOf(read("src/app/today/week/page.tsx"));
  check(
    "week: the cap and the kept-track MP are lifeMpModelOfWeek(week.monday)'s (the pre-momentum constants before launch, 91 and 18 from it)",
    /mpFigure\(lifeMpModelOfWeek\(week\.monday\)\.weekCap\)/.test(week) &&
      /mpFigure\(lifeMpModelOfWeek\(week\.monday\)\.mp\.WEEK_KEPT\)/.test(week) &&
      !/\bLIFE_MP_WEEK_CAP\b|\bLIFE_MP\.WEEK_KEPT\b/.test(week) &&
      M.lifeMpModelOfWeek("2026-10-12", null).weekCap === LE.LIFE_MP_WEEK_CAP &&
      M.lifeMpModelOfWeek("2026-10-12", "2026-10-12").weekCap === 91 &&
      M.lifeMpModelOfWeek("2026-10-05", "2026-10-12").weekCap === LE.LIFE_MP_WEEK_CAP
  );

  // /you: momentum's lazy writes before the sheet's one wave; their moments pulled once.
  const you = codeOf(read("src/app/you/page.tsx"));
  check(
    "you: the sheet awaits settleMomentum before its one wave (nothing before launch) and pulls the moments it wrote",
    /const settled = await settleMomentum\(userId, today, \{ now, collect: true \}\);/.test(you) &&
      you.indexOf("await settleMomentum(") < you.indexOf("await Promise.all([") &&
      /<MomentsPull when=\{settled\.wrote\} \/>/.test(you)
  );

  // The Life tab (§B.5): hidden before launch; settle then read; the tree's numbers are the server's.
  const lifePage = codeOf(read("src/app/skills/life/page.tsx"));
  check(
    "life tab: /skills/life settles then reads the tree only once live, and shows a calm 'not started yet' card before",
    /const live = momentumLive\(today\);/.test(lifePage) &&
      /const settled = live \? await settleMomentum\(userId, today, \{ now \}\) : null;/.test(lifePage) &&
      /live \? loadLifeTree\(userId, \{ now \}\)/.test(lifePage) &&
      // Re-pinned for blueprint P2 (D6): the calm card names the tree as Life perks ("…haven't started yet").
      /Life perks haven&apos;t started yet\. Nothing here counts until they do\./.test(lifePage) &&
      /<PathChips current="LIFE" summary=\{summary\} life=\{live\} \/>/.test(lifePage)
  );
  try {
    const { PathChips } = await import("../src/components/skills/PathChips");
    const summary = Object.fromEntries(ATTRIBUTES.map((a) => [a, { attribute: a, owned: 0, total: 1, ready: 0, deepest: 0 }])) as never;
    const hidden = renderToStaticMarkup(createElement(PathChips, { current: ATTRIBUTES[0], summary, life: false }));
    const shown = renderToStaticMarkup(createElement(PathChips, { current: "LIFE", summary, life: true }));
    check(
      "life tab: the Life chip is hidden before launch (thirteen paths exactly) and is the first chip once live, current on /skills/life",
      !hidden.includes("/skills/life") &&
        (hidden.match(/class="pchip"/g) ?? []).length === ATTRIBUTES.length &&
        (shown.match(/class="pchip"/g) ?? []).length === ATTRIBUTES.length + 1 &&
        /<ul class="pathchips"><li><a class="pchip" aria-current="page"[^>]*href="\/skills\/life">/.test(shown)
    );
    check(
      "life tab (P2): the Life chip keeps its visible word 'Life' and is named Life perks (its name holds the word it shows)",
      /<a class="pchip" aria-current="page" aria-label="Life perks" href="\/skills\/life">(?:<svg[\s\S]*?<\/svg>)Life<\/a>/.test(shown) && !/Life skill tree/.test(shown),
      (/<li><a class="pchip"[\s\S]*?<\/a>/.exec(shown) ?? [""])[0].slice(0, 300)
    );
    const { LifeTree, pointLinesOf } = await import("../src/components/skills/LifeTree");
    const pts = (earned: number, spent: number, countedXp: number) => ({ earned, spent, available: earned - spent, countedXp, nextAt: M.lspThreshold("DISCIPLINE", earned + 1), weekCounted: 640, weekCap: 700 });
    const owned = new Set<string>(["D_STEADY", "D_LINK"]);
    const earned = { DISCIPLINE: 5, PATHFINDER: 0, VITALITY: 0 } as const;
    const perksOf = (b: "DISCIPLINE" | "PATHFINDER" | "VITALITY") =>
      M.PERKS.filter((p) => p.branch === b).map((p) => {
        const c = M.learnCheck(p.code, owned, earned);
        return {
          perk: p,
          state: owned.has(p.code) ? ("owned" as const) : c.ok ? ("learnable" as const) : ("locked" as const),
          reason: c.ok || owned.has(p.code) ? null : c.reason === "TIER" ? `Spend ${c.need} in Discipline first` : `${c.need} more ${c.need === 1 ? "point" : "points"}`,
          need: c.ok ? 0 : c.need,
        };
      });
    const tree = {
      live: true as const,
      today: "2026-10-19" as DayKey,
      branches: {
        DISCIPLINE: { ...pts(5, 2, 1712), perks: perksOf("DISCIPLINE") },
        PATHFINDER: { ...pts(0, 0, 12), perks: perksOf("PATHFINDER") },
        VITALITY: { ...pts(0, 0, 3), perks: perksOf("VITALITY") },
      },
      owned: ["D_LINK", "D_STEADY"] as never[],
      epoch: 0,
      respec: { allowed: false, lastDay: "2026-10-01" as DayKey, nextDay: "2026-10-31" as DayKey, daysLeft: 12, reason: "Next respec in 12 days" },
    };
    const noop = async () => ({ ok: false as const, error: "fixture" });
    const html = renderToStaticMarkup(createElement(LifeTree, { tree: tree as never, learn: noop, respec: noop })).replace(/<!-- -->/g, "");
    const lines = pointLinesOf(tree as never);
    check(
      "life tab: one pool, said once over the branches: '3 skill points' and '1 more at level 6'; no task XP, no week",
      lines.have === "3 skill points" && lines.next === "1 more at level 6" && html.includes(lines.have) && html.includes(lines.next) && !/This week counts|Next point/.test(html),
      JSON.stringify(lines)
    );
    check(
      "life tab: three branch segments, four tiers, owned ✓ Learned, Learn · n for a learnable perk, and a locked perk's reason",
      (html.match(/class="lt-seg"/g) ?? []).length === 3 &&
        (html.match(/class="lt-tier-h"/g) ?? []).length === 4 &&
        (html.match(/Learned/g) ?? []).length === 2 &&
        /Learn · 1/.test(html) &&
        /Spend \d+ in Discipline first/.test(html) &&
        html.includes("Next respec in 12 days")
    );
  } catch (err) {
    check("life tab: PathChips and LifeTree render over fixture data", false, err instanceof Error ? err.message : String(err));
  }
  const css = stripCss(read("src/components/today/momentum.css"));
  const ruleOf = (sel: string) => new RegExp(`(?:^|[}\\s])${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`, "m").exec(css)?.[1] ?? "";
  check(
    "life tab: the segments are 44 px tall, 10 px apart in three columns; perk cards ≥ 64 px; Learn ≥ 88 px wide (the kit's 44 px button)",
    /min-height: 44px/.test(ruleOf(".lt-seg")) && /gap: 10px/.test(ruleOf(".lt-switch")) && /repeat\(3, minmax\(0, 1fr\)\)/.test(ruleOf(".lt-switch")) && /min-height: 64px/.test(ruleOf(".lt-perk")) && /min-width: 88px/.test(ruleOf(".lt-learn"))
  );

  // Settings › Notifications (§E.7): the evening nudge, only once live; the switch is UserPrefs.nudge through setMomentumNudge.
  try {
    const { SettingsView } = await import("../src/components/settings/SettingsView");
    const { NUDGE_COPY } = await import("../src/components/settings/NotificationsSection");
    const base = { capacity: { minutes: 240, set: true }, focus: null, fields: [], duty: { today: "2026-12-22" as DayKey, launchDay: null, debtWriteOff: false } };
    const html = (momentum?: { nudge: boolean }) => renderToStaticMarkup(createElement(SettingsView, { data: { ...base, ...(momentum ? { momentum } : {}) } }));
    const sw = (h: string) => /role="switch" aria-checked="(true|false)" aria-label="Evening reminder"/.exec(h)?.[1] ?? null;
    check(
      "settings (momentum): the evening nudge row shows only once live (no row before launch), its switch follows UserPrefs.nudge",
      sw(html()) === null && !html().includes(NUDGE_COPY.name) && sw(html({ nudge: true })) === "true" && sw(html({ nudge: false })) === "false" && html({ nudge: true }).includes(NUDGE_COPY.note)
    );
    check(
      // Round 3 (2027-01-01): it no longer looks at a run, only at a day with nothing done.
      "settings (momentum): the row's words come from MOMENTUM_NUDGE (8 pm, a day with nothing done, three unanswered)",
      NUDGE_COPY.name === "Evening reminder, 8 pm" && NUDGE_COPY.note === "Only on a day with nothing done yet. Never after 10 pm. After 3 without an answer it stops until you are back.",
      `${NUDGE_COPY.name} | ${NUDGE_COPY.note}`
    );
    const quiet = renderToStaticMarkup(createElement(SettingsView, { data: { ...base, momentum: { nudge: true }, pushReady: false } }));
    const notifyPart = (h: string) => /<section aria-labelledby="set-notify"[\s\S]*?<\/section>/.exec(h)?.[0] ?? "";
    check(
      "settings: with no push keys on the server Notifications is one line, with no switch and no test button; the page tells it",
      /Reminders on this phone aren(?:&#x27;|')t set up yet\./.test(notifyPart(quiet)) && !/<button|role="switch"/.test(notifyPart(quiet)) && /<button/.test(notifyPart(html({ nudge: true }))) && /const vapid = await vapidFor\(\);[\s\S]*pushReady: vapid !== null,\s*pushKey: vapid\?\.publicKey \?\? null,\s*reminders: dispatchPossible\(\),/.test(codeOf(read("src/app/settings/page.tsx")))
    );
    // 2027-01: the site makes its own push keys, so a server can send while nothing runs its reminders at their hour.
    const noHours = notifyPart(renderToStaticMarkup(createElement(SettingsView, { data: { ...base, momentum: { nudge: true }, pushReady: true, reminders: false } })));
    check("settings: with nothing to run reminders at their hour, it promises the morning's step alone", /each morning/.test(noHours) && !/Scheduled task reminders|Evening reminder/.test(noHours) && /<button/.test(noHours), noHours);
  } catch (err) {
    check("settings (momentum): SettingsView renders with the nudge row", false, err instanceof Error ? err.message : String(err));
  }
  const notify = codeOf(read("src/components/settings/NotificationsSection.tsx"));
  const settingsPage = codeOf(read("src/app/settings/page.tsx"));
  check(
    "settings (momentum): the switch saves through setMomentumNudge and puts itself back on a refusal; the page reads prefs only once live",
    /void setMomentumNudge\(next\)\.then\(/.test(notify) &&
      /if \(!res\.ok\) \{\s*setOn\(!next\);\s*setLine\(res\.error\);\s*\}/.test(notify) &&
      /const prefs = momentumOn \? await prismaMomentumStore\.prefs\(userId\)\.catch\(\(\) => null\) : null;/.test(settingsPage) &&
      /\.\.\.\(momentumOn \? \{ momentum: \{ nudge: nudgeOn\(prefs\?\.nudge \?\? null\) \} \} : \{\}\)/.test(settingsPage)
  );
}

// ── 11. The rules page's ground rules (docs/life-plan/blueprint-plan-2026-10-22.md P0) ──────────
// Four published lines: XP is never spent (scripts/credits-check.ts holds it in the code), the knee named as the
// fatigue breaker, forgetting's daily decay mapped onto the ladder, and chance limited to the chest and crits. Each
// figure is read from the code that applies it, and checked against that code here. The page's line endings are
// normalised first: on a CRLF checkout a "\n}\n" slice would run to the end of the file.
async function groundRulesChecks() {
  const G = await import("../src/lib/life-grade");
  const F = await import("../src/lib/forgetting");
  const X = await import("../src/lib/xp");
  const rules = read("src/app/today/rules/page.tsx").replace(/\r\n/g, "\n");
  const rulesCode = codeOf(rules);
  const start = rules.indexOf("function GroundRules(");
  const fn = start < 0 ? "" : rules.slice(start, rules.indexOf("\n}\n", start));
  const body = fn.slice(fn.indexOf("return ("));
  const flat = body.replace(/\s+/g, " ");

  check(
    "rules ground (P0): the Ground rules card sits right after 'How a day is judged', before the price, with the page's momentum gate",
    /<Card id="ground-rules" title="Ground rules"/.test(body) &&
      /<GroundRules momentumOn=\{momentumOn\} \/>/.test(rulesCode) &&
      rulesCode.indexOf('<Card title="How a day is judged"') < rulesCode.indexOf("<GroundRules ") &&
      rulesCode.indexOf("<GroundRules ") < rulesCode.indexOf('<Card title="The price"')
  );
  const published = [
    "XP is never spent; the Mall spends credits only.",
    "Fatigue breaker: full rate to {KNEE_FULL_RATE} raw a day, half rate at {KNEE_HALF_RATE_AT} raw, and the day stops at {KNEE_CAP} XP.",
    'Daily decay = {DESIGN_DECAY.toFixed(3)} / interval; {DECAY_BAND.lo}–{DECAY_BAND.hi} is{" "} {band ? `L${band.from}–L${band.to}` : "no level"}.',
    "Chance is limited to the chest and crits.",
  ];
  const absent = published.filter((l) => !flat.includes(l));
  check("rules ground (P0): the four published lines, each figure an expression", fn.length > 0 && absent.length === 0, absent.join(" | "));
  const typed = [...literalText(body).matchAll(/\d+/g)].map((m) => m[0]);
  check("rules ground (P0): the card types no number by hand", body.length > 1000 && typed.length === 0, typed.join(", "));

  // The fatigue breaker is kneeG's own shape: slope 1 below the full rate, ½ at KNEE_HALF_RATE_AT, flat at the cap.
  const slope = (r: number) => (G.kneeG(r + 1e-3) - G.kneeG(r - 1e-3)) / 2e-3;
  const half = G.KNEE_FULL_RATE + G.KNEE_SCALE;
  check(
    `rules ground (P0): the fatigue breaker is the knee: full rate to ${G.KNEE_FULL_RATE} raw, half rate at ${half} raw, the day stops at ${G.KNEE_CAP} XP (kneeG's slope and cap)`,
    /const KNEE_HALF_RATE_AT = KNEE_FULL_RATE \+ KNEE_SCALE;/.test(rulesCode) &&
      Math.abs(slope(G.KNEE_FULL_RATE - 1) - 1) < 1e-6 &&
      Math.abs(slope(half) - 0.5) < 1e-6 &&
      Math.abs(G.kneeG(G.KNEE_CAP_AT_RAW) - G.KNEE_CAP) < 1e-9 &&
      G.kneeG(G.KNEE_CAP_AT_RAW + 1000) === G.KNEE_CAP,
    `slope ${slope(G.KNEE_FULL_RATE - 1).toFixed(3)} below ${G.KNEE_FULL_RATE}, ${slope(half).toFixed(3)} at ${half}; g(${Math.round(G.KNEE_CAP_AT_RAW)}) = ${G.kneeG(G.KNEE_CAP_AT_RAW).toFixed(6)}`
  );

  // Forgetting: R(t) = e^(−t ÷ S), S = I ÷ ln(1 ÷ 0.9), so the decay a day is 1 ÷ S = DESIGN_DECAY ÷ the interval.
  const levels = Array.from({ length: X.MAX_LEVEL }, (_, i) => i + 1);
  const lambdaOf = (level: number) => F.DESIGN_DECAY / F.intervalOf(level, X.EASE_DEFAULT);
  const curveRate = levels.every((L) => {
    const S = F.stabilityOf(L, X.EASE_DEFAULT);
    return Math.abs(1 / S - lambdaOf(L)) < 1e-12 && [1, 7, 30].every((t) => Math.abs(F.retrievability(t, S) - Math.exp(-lambdaOf(L) * t)) < 1e-12);
  });
  check(
    `rules ground (P0): 'daily decay = ${F.DESIGN_DECAY.toFixed(3)} / interval' is the forgetting curve's own rate at every level (1 ÷ S; R(t) = e^(−λt)), DESIGN_DECAY = ln(1 ÷ DESIGN_RETENTION)`,
    Math.abs(F.DESIGN_DECAY - Math.log(1 / F.DESIGN_RETENTION)) < 1e-15 && curveRate && /const lambda = 1 \/ stabilityOf\(level, EASE_DEFAULT\);/.test(rulesCode)
  );
  const bandSrc = /const DECAY_BAND = \{ lo: ([\d.]+), hi: ([\d.]+) \} as const;/.exec(rulesCode);
  const inBand = levels.filter((L) => lambdaOf(L) >= Number(bandSrc?.[1]) && lambdaOf(L) <= Number(bandSrc?.[2]));
  check(
    `rules ground (P0): the band ${bandSrc?.[1]}–${bandSrc?.[2]} is L${inBand[0]}–L${inBand[inBand.length - 1]} at ease ${X.EASE_DEFAULT}, as the blueprint says (L4–L6), with no gap`,
    bandSrc != null && inBand.length === 3 && inBand[0] === 4 && inBand[2] === 6,
    levels.slice(2, 7).map((L) => `L${L} ${lambdaOf(L).toFixed(4)}`).join(" · ")
  );
  // Blueprint P13 (D23): the 72 h floor on every card's grace, read from xp.ts GRACE_FLOOR_DAYS (graceDays's own floor).
  check(
    `rules ground (P13): the decay line names the 72 h floor from GRACE_FLOOR_DAYS (${X.GRACE_FLOOR_DAYS} days, ${X.GRACE_FLOOR_DAYS * 24} hours), graceDays's own floor`,
    flat.includes('The grace is never under{" "} {GRACE_FLOOR_DAYS} days, so nothing fades or forgets within {GRACE_FLOOR_DAYS * 24}{" "}hours of falling due.') &&
      X.GRACE_FLOOR_DAYS * 24 === 72 &&
      [1, 2, 3, 4].every((L) => X.graceDays(L) === X.GRACE_FLOOR_DAYS) &&
      X.graceDays(12) === 11
  );

  // Chance: the sealed rolls are momentum's own keys, each read where it is rolled; every unkeyed draw sets no price.
  const rollKinds = [...new Set([...codeOf(read("src/lib/momentum.ts")).matchAll(/`(\w+):v1\|/g)].map((m) => m[1]))].sort();
  check("rules ground (P0): the sealed rolls are crits (a task's, a walk's), the chest and the task quest's tie-break: momentum.ts's roll keys", JSON.stringify(rollKinds) === JSON.stringify(["chest", "crit", "excrit", "quest"]), rollKinds.join(", "));
  const srcFiles: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const rel = `${dir}/${name}`;
      if (statSync(join(ROOT, rel)).isDirectory()) walk(rel);
      else if (/\.(ts|tsx)$/.test(name)) srcFiles.push(rel);
    }
  };
  walk("src");
  /** Each call's argument text, to its balanced closing parenthesis. */
  const argsOf = (src: string, call: RegExp) =>
    [...src.matchAll(call)].map((m) => {
      let depth = 1;
      let i = (m.index ?? 0) + m[0].length;
      const from = i;
      for (; i < src.length && depth > 0; i++) depth += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0;
      return src.slice(from, i - 1).trim();
    });
  const rollers = srcFiles.filter((f) => /\bmomentumRoll\(/.test(codeOf(read(f))) && f !== "src/lib/momentum-roll.ts");
  const rolled = rollers.flatMap((f) => argsOf(codeOf(read(f)), /\bmomentumRoll\(/g).map((a) => `${f}: ${a}`));
  const serverRolls = argsOf(codeOf(read("src/lib/momentum-server.ts")), /\.roll\(/g);
  check(
    "rules ground (P0): every roll is keyed by one of them: momentumRoll(critKey …) in tasks.ts, (excritKey …) in exercise-server.ts, and momentum-server's rolls take chestKey, summitChestRollKey or questTieKey",
    JSON.stringify(rollers.sort()) === JSON.stringify(["src/lib/exercise-server.ts", "src/lib/momentum-server.ts", "src/lib/tasks.ts"]) &&
      rolled.every((r) => /: (critKey|excritKey)\(|^src\/lib\/momentum-server\.ts: key$/.test(r)) &&
      serverRolls.length >= 3 &&
      serverRolls.every((a) => /^(chestKey|summitChestRollKey|questTieKey)\(/.test(a)),
    [...rolled, ...serverRolls].join(" | ")
  );
  const UNKEYED_DRAWS: Record<string, string> = {
    "src/lib/bosses.ts": "a boss's cards",
    "src/lib/xp.ts": "the spread of a level 5–8 card's next interval",
    "src/lib/idea-variants.ts": "a card's wording",
    "src/lib/mobile-api-cores.ts": "a card's wording, on the phone",
    "src/lib/formula-equivalence.ts": "the points a typed formula is tested at (the checks seed it)",
    "src/components/capture/QuickCapture.tsx": "an id",
    "src/components/roadmap/CheckpointSheet.tsx": "an id, randomUUID's fallback",
    "src/components/roadmap/TopicMap.tsx": "an id, randomUUID's fallback",
    "src/components/today/TodayBoard.tsx": "an id",
  };
  const drawing = srcFiles.filter((f) => /\bMath\.random\b/.test(codeOf(read(f)))).sort();
  check(
    "rules ground (P0): Math.random is only where the page says a draw sets no price (a card's wording, a boss's cards, a mid-level interval's spread, a formula's test points) or makes an id",
    JSON.stringify(drawing) === JSON.stringify(Object.keys(UNKEYED_DRAWS).sort()),
    `found ${drawing.join(", ")}`
  );
  check(
    "rules ground (P0): the chance line names those draws, and the tie-break only once momentum is live",
    ["a card's wording", "a boss's cards", "the spread of a mid-level card's next review", "the points a typed formula is tested at"].every((w) => (flat.match(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length === 2) &&
      (flat.match(/a tie between task quests of equal score/g) ?? []).length === 1 &&
      /\{momentumOn \? "They are the only rolls that decide a payout/.test(flat)
  );
}

/** A failed save, a lost connection, a draft left behind and a day that turned: nothing typed is lost, and nothing untrue is said. */
async function failureChecks() {
  const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  // you-2: an action that throws inside a transition takes the whole page with it, so each one goes through reach().
  const throughReach: Record<string, number> = {
    "src/components/home/CompetencyBoard.tsx": 6,
    "src/components/home/AvatarEditor.tsx": 4,
    "src/components/home/MallBoard.tsx": 4,
    "src/components/home/StatsParts.tsx": 1,
    "src/components/home/FieldFocusPanel.tsx": 1,
    "src/components/skills/AttestationForm.tsx": 1,
    "src/components/skills/EmblemDetail.tsx": 1,
    "src/components/skills/LoadoutBar.tsx": 2,
    "src/components/skills/LoadoutGrid.tsx": 2,
    "src/components/skills/UnlockButton.tsx": 1,
  };
  const bare = /await (?:actions\.\w+|submitMasteryAttestation|equipSkill|clearSlot|unlockSkill|claimCapital|setFieldFocus)\(/;
  const loose = Object.entries(throughReach).filter(([f, n]) => bare.test(code(f)) || (code(f).match(/\breach\(\(\) =>/g) ?? []).length !== n);
  check("actions: every write on You and Emblems goes through reach(), so a lost connection is a line on the page", loose.length === 0, loose.map(([f]) => f).join(", "));
  const lost = await reach(async () => Promise.reject(new Error("offline")));
  check("actions: a thrown action answers with a plain sentence", !lost.ok && lost.error === UNREACHABLE);
  // The roadmap's writes: run() catches, and a toast's Undo says when it failed instead of saying nothing.
  const rm = readdirSync(join(ROOT, "src/components/roadmap")).filter((f) => f.endsWith(".tsx")).map((f) => `src/components/roadmap/${f}`);
  const silent = rm.filter((f) => /void runtime\.actions\.\w+\([^)]*\)\.then\(\(\) =>/.test(code(f)));
  check("roadmap: no Undo ignores a refusal or a lost connection (runUndo)", silent.length === 0 && /if \(res\.ok\) runtime\.refresh\(\);\s*else pushToast\(\{ title: failed, body: res\.error \}\);/.test(code("src/components/roadmap/roadmap-runtime.tsx")), silent.join(", "));

  // you-1: the essay is kept on the device from the first letter, and cleared only once it is graded.
  const store = new Map<string, string>();
  const device: DraftStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) };
  writeKept(device, "attestation", "Rate limits, weighed.", "");
  const kept = readKept(device, "attestation", isText);
  writeKept(device, "attestation", "", "");
  const full: DraftStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} };
  writeKept(full, "attestation", "text", "");
  check("drafts: typed text survives a reload, is gone once saved, and a blocked or full storage breaks nothing", kept === "Rate limits, weighed." && store.size === 0 && readKept(full, "attestation", isText) === null && readKept(null, "attestation", isText) === null);
  store.set("xtnl:draft:x", '{"name":4}');
  check("drafts: another shape is never restored", readKept(device, "x", isFormOf({ name: "" })) === null && readKept(device, "x", isText) === null);
  const essay = code("src/components/skills/AttestationForm.tsx");
  const refused = essay.indexOf("if (!res.ok)");
  check(
    "essay: kept as it is typed, cleared only after the grade arrived, and a return says it isn't sent",
    /useKeptDraft\("attestation", "", isText\)/.test(essay) && refused > 0 && essay.indexOf("draft.clear()") > refused && (essay.match(/draft\.clear\(\)/g) ?? []).length === 1 && /onChange=\{\(e\) => draft\.set\(e\.target\.value\)\}/.test(essay) && /It isn&apos;t sent yet\./.test(essay)
  );
  for (const [f, key] of [["CompetencyBoard", "new-skill"], ["AvatarEditor", "avatar-target"], ["MallBoard", "mall-reward"]] as const) check(`drafts: ${f}'s new form keeps what is typed`, new RegExp(`useKeptDraft\\("${key}"`).test(code(`src/components/home/${f}.tsx`)));

  // you-4: a saved roadmap draft's unsaved edits have their own key, come back as unsaved, and never touch a new goal's.
  const form = await import("../src/components/roadmap/RoadmapForm");
  const saved = form.emptyIntakeDraft("2027-01-01");
  const edited = { ...saved, aim: "Pass the exam" };
  check("roadmap form: each saved draft keeps its edits under its own key; a new goal keeps the shared one", form.intakeKeyOf(null) === form.INTAKE_STORAGE_KEY && form.intakeKeyOf("rm1") !== form.INTAKE_STORAGE_KEY && form.intakeKeyOf("rm1") !== form.intakeKeyOf("rm2"));
  check("roadmap form: edits come back over the saved draft; the same as the saved draft brings nothing", form.draftEditsOf(saved, edited)?.aim === "Pass the exam" && form.draftEditsOf(saved, { ...saved }) === null && form.draftEditsOf(saved, null) === null);
  {
    // Only the hours were changed here; the aim and the exam were changed elsewhere since.
    const newer = { ...saved, aim: "Trade options well", examAnswer: true, exam: "CFA" };
    const back = form.draftEditsOf(newer, { ...saved, hours: "8", from: saved });
    eq("roadmap form: only the answers changed here come back, over the draft as it is saved now", [back?.hours, back?.aim, back?.exam, back && "from" in back], ["8", "Trade options well", "CFA", false]);
    eq("roadmap form: an Area comes back whole, never one Area's Domains under another", form.draftEditsOf({ ...saved, fieldId: "f2", domainIds: ["d9"] }, { ...saved, fieldId: "f1", domainIds: ["d1", "d2"], from: { ...saved, fieldId: "f1", domainIds: ["d1"] } })?.fieldId, "f1");
    check("roadmap form: nothing changed here brings nothing, whatever was saved since", form.draftEditsOf(newer, { ...saved, from: saved }) === null);
  }
  {
    const { roadmapFixture } = await import("../src/app/dev/style/roadmap/fixtures");
    const { AIM_MAX } = await import("../src/lib/roadmap-types");
    const base = roadmapFixture("intake-depth").intake!;
    const view = (over: object) => ({ ...base, draft: { ...base.draft!, intake: { ...base.draft!.intake, ...over } } });
    const open = (v: unknown) => {
      const m = mountHooks(form.RoadmapForm as unknown as (p: { view: unknown }) => unknown, { view: v }, (ctx) => (ctx as unknown as { _currentValue: unknown })._currentValue);
      return { m, box: (test: (p: Record<string, unknown>) => boolean) => elementWhere(m.tree(), (e) => test(e.props))!.props as { value: string; onChange: (e: unknown) => void } };
    };
    const hours = (p: Record<string, unknown>) => p["aria-label"] === "Hours a week" && "value" in p;
    const aim = (p: Record<string, unknown>) => p.maxLength === AIM_MAX && "value" in p;
    await onDevice(() => {
      const a = open(view({ aim: "Trade well", hoursPerWeek: 4 }));
      a.box(hours).onChange({ target: { value: "8" } });
      a.m.unmount();
      const b = open(view({ aim: "Trade options well", hoursPerWeek: 4 }));
      eq("roadmap form: the page itself keeps what its edits began from, so leaving it and coming back to a newer draft keeps both", [b.box(aim).value, b.box(hours).value], ["Trade options well", "8"]);
      b.m.unmount();
    });
  }
  const fm = code("src/components/roadmap/RoadmapForm.tsx");
  const submit = fm.slice(fm.indexOf("const submit = async ("), fm.indexOf("const discard = async"));
  check(
    "roadmap form: once saved, a retry saves to that goal (never a second one), and leaving the page writes what was still waiting",
    /saveIntake\(intake, savedId \? \{ roadmapId: savedId \} : newGoal\)/.test(submit) && submit.indexOf("setSavedId(id)") > submit.indexOf("if (!saved.ok)") && /const \[newGoal\] = useState\(target\);/.test(fm) && /addEventListener\("pagehide", flush\)/.test(fm) && /They aren&apos;t saved yet/.test(fm)
  );

  // you-5: the ring that measured the way to the next title is gone (round 3); the title's words are held in §Stats below.

  // you-6: MP is stated to two places, so a price just out of reach never reads as in reach.
  eq("mp: 3.6 and 3.96 are never rounded to 4", [mpFigure(3.6), mpFigure(3.96), mpFigure(4)], ["3.6", "3.96", "4"]);
  const rounded = ["CharacterHero", "SheetSections"].map((f) => `src/components/home/${f}.tsx`).concat(["UnlockButton", "PathHeader"].map((f) => `src/components/skills/${f}.tsx`)).filter((f) => !/mpFigure\(|mpFigure\}/.test(code(f)));
  check("mp: every balance on You and Emblems is stated through mpFigure", rounded.length === 0, rounded.join(", "));

  // you-8, you-9, you-10
  check("goal date: an emptied day can't be sent, and says what to do", /disabled=\{pending \|\| !day\}/.test(code("src/components/roadmap/RoadmapView.tsx")) && /: "Pick a day"\}/.test(code("src/components/roadmap/RoadmapView.tsx")));
  const moments = code("src/app/you/moments/page.tsx");
  // Round 3 (2027-01-01): a failed read is said on the page, with a way to try again; it still never reads as an empty history.
  check("moments: a failed read says so; it is never an empty history", /await listMomentsFor\([\s\S]*?\)\.catch\([\s\S]*?return null;/.test(moments) && !/listMoments\(|return \[\]/.test(moments) && moments.indexOf("moments === null") > 0 && moments.indexOf("moments === null") < moments.indexOf("moments.length === 0"));
  check("life perks: a failed read is never 'not started yet'", !/loadLifeTree\([^)]*\)\.catch/.test(code("src/app/skills/life/page.tsx")));
  eq("knowledge: no Fields yet is said as that", knowledgeLine(knowledgeRow([], [])), "No Fields yet. Add a card to start one.");

  // you-11: an archive says what it does before the second tap, and a skill's can be undone.
  const board = code("src/components/home/CompetencyBoard.tsx");
  check(
    "archive: a skill's armed button says it can be undone only for a while, and its toast offers Undo; a target's and a reward's say they can't be brought back here",
    /\{armed && <p className="t-meta">\{ARCHIVE_SKILL_NOTE\}<\/p>\}/.test(board) && /label: "Undo", onAction: \(\) => undoArchive\(s, unarchive\)/.test(board) && /unarchiveSkill/.test(code("src/app/you/skills/page.tsx")) && /armed === t\.id && <p className="st-note">\{ARCHIVE_TARGET_NOTE\}/.test(code("src/components/home/AvatarEditor.tsx")) && /\{armed && <p className="t-meta">\{ARCHIVE_REWARD_NOTE\}<\/p>\}/.test(code("src/components/home/MallBoard.tsx"))
  );
  // The day's turn at 04:00, held while something is typed or a sheet is open.
  const turn = code("src/components/home/DayTurn.tsx");
  check("day turn: You and Emblems ask for the new day, never while a field or a sheet has focus", ["src/app/you/layout.tsx", "src/app/skills/layout.tsx"].every((f) => /<DayTurn day=\{todayKey\(\)\} \/>/.test(code(f))) && /textarea/.test(turn) && /aria-modal/.test(turn) && /useDayTurn\(day, hold\)/.test(turn));

  // Round 2. A discarded draft that comes back fills the form again; the form never sits blank over an open draft it would save over.
  const takes = form.takesOpenDraft;
  const blank = { savedId: null, follow: {}, typed: false };
  eq(
    "roadmap form: a discard leaves it blank, never refilled by the same draft while the page still shows it",
    [takes("a", { ...blank, follow: { skip: "a" } }), takes(null, { ...blank, follow: { skip: "a" } })],
    [false, false]
  );
  eq(
    "roadmap form: an undone discard fills it, whatever was typed meanwhile or whichever draft it had moved on to; once in, never again",
    [takes("a", { savedId: null, follow: { want: "a" }, typed: true }), takes("a", { savedId: "b", follow: { want: "a" }, typed: false }), takes("b", { savedId: "b", follow: { want: "a" }, typed: false }), takes("a", { savedId: "a", follow: { want: "a" }, typed: true })],
    [true, true, false, false]
  );
  eq(
    "roadmap form: another goal's open draft fills the blank form a discard leaves, but nothing replaces what is typed, or a form already on a draft",
    [takes("b", { ...blank, follow: { skip: "a" } }), takes("b", blank), takes("b", { ...blank, typed: true }), takes("b", { ...blank, savedId: "a" })],
    [true, true, false, false]
  );
  const undone = fm.slice(fm.indexOf("const undoDiscard = async ("), fm.indexOf("const problem = "));
  check(
    "roadmap form: a discard's Undo puts the unsaved edits back on the device, then takes the draft in only if the server restored it",
    undone.indexOf("writeStored(edits, intakeKeyOf(id))") > 0 && undone.indexOf("runUndo(") > undone.indexOf("writeStored(edits") && /if \(await runUndo\([^;]*\)\) setFollow\(\{ want: id \}\);/.test(undone) && /void undoDiscard\(id, edits\)/.test(fm) && /setSavedId\(draft\.roadmapId\);/.test(fm)
  );
  check(
    "roadmap form: after a save it opens the goal and refreshes in the next task (beside a navigation the router drops the refresh, and Back reopens the old form)",
    /window\.setTimeout\(\(\) => \{\s*runtime\.push\(goalHrefOf\(ROADMAP_HREF, id\)\);\s*runtime\.refresh\(\);\s*\}, 0\);/.test(submit)
  );

  // The chips' strip, 320 px wide from x = 12.
  const { stripScrollFor } = await import("../src/components/skills/PathStrip");
  const strip = { left: 12, width: 320, scroll: 0 };
  eq("path chips: a chip in full view moves nothing; one off either edge, or cut by it, goes to the middle", [stripScrollFor(strip, { left: 14, width: 80 }), stripScrollFor(strip, { left: 252, width: 80 }), stripScrollFor(strip, { left: 912, width: 100 }), stripScrollFor(strip, { left: 300, width: 100 }), stripScrollFor({ ...strip, scroll: 700 }, { left: -688, width: 80 })], [0, 0, 790, 178, 0]);
  check("path chips: the strip alone scrolls (never the page), once for each path", /el\.scrollLeft = stripScrollFor\(/.test(code("src/components/skills/PathStrip.tsx")) && !/scrollIntoView/.test(code("src/components/skills/PathStrip.tsx")) && /\}, \[current\]\);/.test(code("src/components/skills/PathStrip.tsx")) && /<PathStrip current=\{current\}>/.test(code("src/components/skills/PathChips.tsx")));

  check("unlock: a refusal re-reads the page (already unlocked, or fewer MP); a lost connection does not, since offline a refresh is the browser's error page", /setArmed\(false\);\s*if \(!\("unreached" in res\)\) router\.refresh\(\);\s*return;/.test(code("src/components/skills/UnlockButton.tsx")));
  const perks = code("src/components/skills/LifeTree.tsx");
  check("life perks: each confirm sheet opens with no error from an earlier try", (perks.match(/setError\(null\);\s*(?:setConfirm\(p\)|setRespecOpen\(true\));/g) ?? []).length === 2 && (perks.match(/setConfirm\(p\)/g) ?? []).length === 1 && (perks.match(/setRespecOpen\(true\)/g) ?? []).length === 1);
  const grid = code("src/components/skills/LoadoutGrid.tsx");
  check("loadout: with no emblem owned an empty slot says so and leads to the paths; 'every emblem you own' only when there is one", /localBench\.length === 0 && filled === 0 \? \([\s\S]*?You have no emblems yet\.[\s\S]*?href="\/skills\?all=1#all"[\s\S]*?\) : localBench\.length === 0 \? \([\s\S]*?Every emblem you own is equipped\./.test(grid));

}

// ── Stats, block by block (round 3, 2027-01-01) ──
async function statsChecks() {
  const { StatsView, statsBlocks, cardsLine, readyWords, spreadWords, titleWords } = await import("../src/components/home/StatsBlocks");
  const { levelOf } = await import("../src/lib/level");
  const { titleDistance } = await import("../src/components/home/sheet-math");
  const { daysOf } = await import("../src/app/dev/style/reward/fixtures");
  type Stats = Parameters<typeof statsBlocks>[0];
  const none: Stats = {
    levelView: levelOf(0),
    distance: titleDistance(0),
    ideas: 0,
    mastered: 0,
    cards: { ready: 0, later: 0 },
    learned: 0,
    fieldLevels: [],
    nearest: [],
    levelBuckets: Array.from({ length: 12 }, () => 0),
    questionTypes: [],
    capital: { retired: false, amount: 0, perHour: 0, capped: false, balance: 0 },
    life: { launched: false, series: [], kept: { labels: [], rows: [] } },
    dutyLive: false,
  };
  const draw = (s: Partial<Stats>, days: Parameters<typeof statsBlocks>[1] = null) => renderToStaticMarkup(createElement(StatsView, { stats: { ...none, ...s }, days })).replace(/<!-- -->/g, "");
  const ids = (s: Partial<Stats>, days: Parameters<typeof statsBlocks>[1] = null) => statsBlocks({ ...none, ...s }, days).map((b) => b.id);
  const said = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  eq("stats: an empty page is one line and the way to Now", said(draw({})), "Nothing to count yet. It fills as you go. Go to Now");
  const dormant = {
    fieldLevels: [{ name: "Maths", level: 0, delta: null, points: 0 }],
    questionTypes: [{ name: "Short answer", count: 1 }],
    life: { launched: true, series: [{ name: "Body", points: [0, 0] }], kept: { labels: ["28 Sep"], rows: [{ name: "Body", weeks: ["kept" as const] }] } },
  };
  eq("stats: a field at 0, one kind of question, tracks at 0, no first day, and a kept week while Duty is off draw nothing", ids(dormant, daysOf("...o...", { total: 0, count: 0 })), []);

  const full: Partial<Stats> = {
    levelView: levelOf(200),
    distance: titleDistance(6.3),
    ideas: 42,
    mastered: 9,
    cards: { ready: 12, later: 30 },
    learned: 18,
    fieldLevels: [{ name: "Maths", level: 3.2, delta: 0.4, points: 90 }, { name: "Later", level: 0, delta: 0, points: 0 }],
    nearest: [{ name: "Sets", field: "Maths", level: 2, progress: 0.8 }],
    levelBuckets: [20, 12, 5, 3, 2, 0, 0, 0, 0, 0, 0, 0],
    questionTypes: [{ name: "Short answer", count: 40 }, { name: "Order", count: 2 }],
    capital: { retired: false, amount: 1.2, perHour: 0.1, capped: false, balance: 0 },
    life: { launched: true, series: [{ name: "Body", points: [0, 1, 2] }, { name: "Care", points: [0, 0, 0] }], kept: { labels: ["28 Sep"], rows: [{ name: "Body", weeks: ["kept"] }] } },
    dutyLive: true,
  };
  eq("stats: every block in the page's order", ids(full, daysOf("ddrd...")), ["days", "level", "cards", "spread", "fields", "near", "kinds", "life", "kept", "capital"]);
  const page = draw(full, daysOf("ddrd..."));
  const text = said(page);
  check(
    "stats: the figures in words",
    ["Day 12", "42 cards, 9 known well", "12 ready now, 30 not yet", "18 of 42 remembered on two or more days", "Levels of your cards", "Most are at level 1, the highest at level 5.", "Level 3.2, +0.4 this week", "Close to the next level", "80% to level 3", "Kinds of question", "40 cards"].every((w) => text.includes(w)),
    text
  );
  check("stats: none of the old words, and no block of zeros", !/threshold|struggling|grace|queue|tracked|judged|dash|idea|topic|streak|missed/i.test(said(page.replace(/aria-label="[^"]*"/g, ""))) && !text.includes("Later") && !text.includes("Care"), text);
  check("stats: two columns, the left one the longer half", (page.match(/class="sts-col"/g) ?? []).length === 2 && page.indexOf('data-stat="near"') > page.lastIndexOf('class="sts-col"') && page.indexOf('data-stat="fields"') < page.lastIndexOf('class="sts-col"'));
  eq("stats: a card's words, only what there is", [cardsLine(1, 0), cardsLine(42, 9), readyWords(0, 1), readyWords(0, 42), readyWords(12, 0)], ["1 card", "42 cards, 9 known well", "Not ready yet", "42 not ready yet", "12 ready now"]);
  eq("stats: the spread in words", [spreadWords([3, 0, 0]), spreadWords([5, 2, 1])], ["Most are at level 1, which is the highest so far.", "Most are at level 1, the highest at level 3."]);
  const d = titleDistance(6.3);
  eq("stats: the title and how far the next one is", titleWords(d), `${d.current}. Next is ${d.next}, at level ${d.nextAt}.`);
  check("stats: cards under ten draw no spread; a week-old capital of nothing no line", !ids({ ...full, ideas: 9 }).includes("spread") && !ids({ ...full, capital: { retired: false, amount: 0.004, perHour: 0, capped: false, balance: 0 } }).includes("capital"));
  const src = codeOf(read("src/app/you/stats/page.tsx"));
  check("stats: a failed read of the days fails the days alone, and one of the rest says so with a way to try again", /return "failed" as const;/.test(src) && /stats \? <StatsView stats=\{stats\} days=\{days\} \/> : <PartFailed \/>/.test(src) && /if \(days === "failed"\) add\("days", <PartFailed \/>\);/.test(codeOf(read("src/components/home/StatsBlocks.tsx"))));

  const moments = codeOf(read("src/app/you/moments/page.tsx"));
  check("moments: an empty shelf is one line; only what can be played again has a button, 'Play again'; no paragraph on Seals and Ascensions", /Nothing here yet\. Levels, passed steps and finished goals are kept here\./.test(moments) && /\{ev\.tier === 3 && <PlayAgain event=\{ev\} \/>\}/.test(moments) && !/<Chip|Ascension you earned|Seal</.test(moments) && />\s*Play again\s*</.test(codeOf(read("src/app/you/moments/PlayAgain.tsx"))) && /moments === null\) return <PartFailed \/>/.test(moments));
  const you = codeOf(read("src/app/you/page.tsx"));
  // Re-pinned 2027-01-01: also with neither, once something was done. That page is where the first skill is named, and it is no tab.
  const { collectionRowOf, mallRowOf, skillsRowOf } = await import("../src/app/you/_lib/rows");
  eq(
    "character: the Skills row's words: what there is; with nothing yet the way to name one, once something was done; nothing for an untouched account or a failed read",
    [skillsRowOf(3, 12, true), skillsRowOf(1, 0, true), skillsRowOf(0, 1, false), skillsRowOf(0, 0, true), skillsRowOf(0, 0, false), skillsRowOf(null, 0, true), skillsRowOf(null, 2, true)],
    ["3 skills, 12 fields", "1 skill", "1 field", "Name one", null, null, "2 fields"]
  );
  eq(
    "character: the Collection row: its count; before the first object what brings it; no words when it could not be read; no row on an empty account",
    [collectionRowOf({ objects: 14, topics: 5 }, true), collectionRowOf({ objects: 1, topics: 1 }, false), collectionRowOf({ objects: 0, topics: 0 }, true), collectionRowOf(null, true), collectionRowOf({ objects: 0, topics: 0 }, false), collectionRowOf(null, false)],
    [{ words: "14 objects on 5 shelves" }, { words: "1 object on 1 shelf" }, { words: "Your next chest has the first object" }, { words: null }, null, null]
  );
  check(
    "character: the Collection row stands under the days with the chest in use, and only while momentum is live",
    /const collectionRow = live \? collectionRowOf\(live\.collect, s\.levelView\.xp > 0\) : null;/.test(you) && /<YouDays [^>]*\/>\s*\{collectionRow && \([\s\S]*?href=\{COLLECTION_PATH\}[\s\S]*?<ChestArt size=\{44\} trim=\{live\?\.trim \?\? null\}/.test(you)
  );
  const collPage = codeOf(read("src/app/you/collection/page.tsx"));
  check("collection: the page only reads; a ledger that can't be read says so and is never an empty collection", /loadCollection\(getCurrentUserId\(\)\)\.catch\(/.test(collPage) && /\{view \? <LiveCollection view=\{view\} \/> : <PartFailed \/>\}/.test(collPage) && !/settleMomentum/.test(collPage));
  for (const [p, of] of [["src/app/library/goals/[id]/page.tsx", '{ of: "goal", id }'], ["src/app/library/field/[fieldId]/page.tsx", '{ of: "field", id, name }']] as const) {
    const src = codeOf(read(p));
    check(`collection: ${p} has the topic row, and nothing in its place when it can't be read`, src.includes(`, ${of})`) && /(topic|row) && <LiveTopicRow /.test(src) && src.includes("@/components/collection/collection.css"));
  }
  check("collection: a goal's topic row only on a planned goal that is not put away", /\{!goal\.archived && goal\.phase === "READY" && topic\}/.test(codeOf(read("src/components/goals/GoalPage.tsx"))));
  eq("character: the Mall row's words, none while no reward was ever listed", [mallRowOf(2, 1), mallRowOf(1, 0), mallRowOf(0, 1), mallRowOf(0, 0)], ["2 rewards", "1 reward", "1 archived", null]);
  check(
    "character: a row to the Mall while credits don't count (it is no tab then), with no read once they do, and the way back on that page",
    /const mallRead = creditsOn\(today\) \? null : loadMall\(userId, \{ now: \(\) => now \}\)\.catch\(\(\) => null\);/.test(you) && you.indexOf("const mallRead") < you.indexOf("await Promise.all([") && /\{mallRow && \([\s\S]*?href=\{MALL_PATH\}[\s\S]*?\{mallRow\}/.test(you) &&
      /\{mall\.wallet\?\.live === false && <BackLink href="\/you">Character<\/BackLink>\}/.test(read("src/app/you/mall/page.tsx"))
  );
  check("character: one row to Skills, with its words", /\{skillsRow && \([\s\S]*?href=\{SKILLS_PATH\}[\s\S]*?\{skillsRow\}/.test(you) && /skillsRowOf\(skills \? skills\.skills\.length : null, s\.fieldsInUse, s\.levelView\.xp > 0\)/.test(you) && /fieldsInUse: tree\.filter\(\(f\) => f\.domains\.some\(\(d\) => d\.totalPoints > 0 \|\| d\.ideas\.length > 0\)\)\.length/.test(codeOf(read("src/app/you/_lib/sheet.ts"))));
  check("the way back: Skills to Character, Loadout to Emblems, 44 px high", /<BackLink href="\/you">Character<\/BackLink>/.test(read("src/app/you/skills/page.tsx")) && /<BackLink href="\/skills">Emblems<\/BackLink>/.test(read("src/app/you/loadout/page.tsx")) && /\.back-link \{[^}]*min-height: 44px/.test(read("src/components/shell/chrome.css")));
}

// The day's cards and the month, with nothing in them and with something (2027-01-01: a new person meets no empty part). Loaded late: the
// streak's module brings today.css, which the stub answers.
async function emptyPartsChecks() {
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  const { DayCards } = await import("../src/components/home/DayCards");
  const input = (over: Partial<FullDayInput> = {}): FullDayInput => ({ musts: { kept: 0, total: 0 }, quest: { reviews: 0, target: 0, dueNow: 0 }, lifeDeeds: 0, ...over });
  const view = (i: FullDayInput, over: Partial<DayCardsView> = {}): DayCardsView => ({ fullDay: fullDayOf(i), idle: idleRingsOf(i), settles: true, fullNote: fullNoteOf({ full: fullDayOf(i).full, settles: true, duty: null }), showFull: fullDayAsks(i), ...over });
  const html = (v: DayCardsView) => renderToStaticMarkup(createElement(DayCards, { view: v })).replace(/<!-- -->/g, "");
  eq("full day: not drawn while nothing was due and nothing done; a must, a due card, a review or one deed brings it", [input(), input({ quest: { reviews: 0, target: null, dueNow: 0 } }), input({ musts: { kept: 0, total: 1 } }), input({ quest: { reviews: 0, target: 4 } }), input({ quest: { reviews: 0, target: null, dueNow: 3 } }), input({ quest: { reviews: 1, target: 0 } }), input({ lifeDeeds: 1 })].map(fullDayAsks), [false, false, true, true, true, true, true]);
  const half = html(view(input({ musts: { kept: 1, total: 2 } })));
  check("full day: a part that asks nothing has no tick, is not read as '0 of 1' and is not counted ('0 of 2', not '1 of 3')", (half.match(/class="pring closed/g) ?? []).length === 0 && /<div aria-hidden="true"><div class="pring[^"]*empty"/.test(half) && half.includes(">Nothing due<") && half.includes(">0 of 2<") && !half.includes("of 3"), half);
  check("full day: a part that was asked and done keeps its tick", (html(view(input({ musts: { kept: 2, total: 2 } }))).match(/class="pring closed/g) ?? []).length === 1);
  check("full day: what it earns is said once, in plain words", (half.match(/MP/g) ?? []).length === 1 && half.includes("Finish them all to earn up to 0.5 MP, paid on Wednesday when the week is counted.") && !/judged|Quest/.test(half));
  eq("full day: a day that repairs yesterday says that instead; before it pays, no pay is named", [fullNoteOf({ full: false, settles: true, duty: "A Full day today repairs Tuesday · once a week." }), fullNoteOf({ full: true, settles: true, duty: "Full day. Up to +0.5 MP, paid when the week is judged (Wed)." }), fullNoteOf({ full: false, settles: false, duty: null }), fullNoteOf({ full: true, settles: false, duty: null })], ["A Full day today repairs Tuesday, once a week.", "All done. It earns up to 0.5 MP, paid on Wednesday when the week is counted.", "Finish them all for a Full day.", "All done."]);
  check("day cards: the Full day alone, and only while Duty counts: no streak card on You", html(view(input())) === "" && html(view(input({ lifeDeeds: 1 }))).includes("Full day") && !/streak/i.test(html(view(input({ lifeDeeds: 1 })))) && /showFull: duty\.settles && fullDayAsks\(/.test(read("src/components/home/day-cards.ts")) && !/StreakCard/.test(read("src/components/home/DayCards.tsx")));

  const task = (id: string, title: string) => ({ templateId: id, title, icon: null, colour: null }) as unknown as import("../src/lib/task-style").MonthDoneTask;
  const month = (days: Record<string, ReturnType<typeof task>[]> | null) => renderToStaticMarkup(createElement(MonthDoneCard, { today: "2026-12-15", initial: days && { month: "2026-12", days }, load: async () => ({ ok: false as const, error: "" }) })).replace(/<!-- -->/g, "");
  const twice = month({ "2026-12-01": [task("a", "Walk"), task("b", "walk "), task("c", "Read")], "2026-12-02": [task("a", "Walk")] });
  const legend = /<ul class="tsk-legend"[\s\S]*?<\/ul>/.exec(twice)?.[0] ?? "";
  check("month: a name made as two tasks is one line; the count is the days, from two on, and never wraps", (legend.match(/<li>/g) ?? []).length === 2 && legend.includes('Walk<span class="t-meta">× 2</span>') && !legend.includes("× 1") && twice.includes("4 done") && /\.tsk-legend \.t-meta \{ flex: none; white-space: nowrap; \}/.test(read("src/components/task-style/task-style.css")), legend);
  check("month: with nothing done yet the whole of it is folded behind 'Calendar', arrows and all; with something, or while unread, it is open", /^<section class="card" aria-label="Calendar"><details class="you-fold"><summary>Calendar<\/summary>[\s\S]*Previous month/.test(month({})) && !month({}).includes("<details open") && !twice.includes("<details") && !month(null).includes("<details"));
}

// "Last 30 days" on You (growth.ts): counts of what was really done, by life day, against the 30 days before them.
{
  const at = (day: DayKey, hour = 12): Date => new Date(dayStartOf(day).getTime() + (hour - 4) * 3_600_000);
  const none: GrowthFacts = { ledger: [], ticks: [], cards: [], marks: [], sessions: [], visits: [], checks: [] };
  const row = (day: DayKey, over: Partial<GrowthFacts["ledger"][number]> = {}): GrowthFacts["ledger"][number] => ({ id: `${day}${JSON.stringify(over)}`, source: "TASK", sourceId: null, day, occurredAt: at(day), detail: null, dedupeKey: null, countsForStreak: true, ...over });
  const review = (day: DayKey, card: string, right = true, hour = 12, id = `${day}:${card}:${hour}`) => row(day, { id, source: "REVIEW", sourceId: card, detail: right ? "advanced · L1 → L2" : "strike · L1", occurredAt: at(day, hour) });
  const tick = (day: DayKey, over: Partial<GrowthTick> = {}): GrowthTick => ({ day, status: "DONE", madeUp: false, completedAt: at(day), minutes: 30, template: { captureKey: "gl:abc:0-1:p", estMinutes: 20, mvvMinutes: null }, feedsSkill: false, ...over });
  const today: DayKey = "2026-12-15";
  const texts = (f: Partial<GrowthFacts>, day: DayKey = today) => growthOf({ ...none, ...f }, day).lines.map((l) => (l.last ? `${l.text} | ${l.last}` : l.text));
  const is = (name: string, got: unknown, want: unknown) => check(`growth: ${name}`, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}`);

  is("the last 30 days with today, against the 30 before them, whatever the month's length", [growthSpanOf(today), growthSpanOf("2028-03-15")], [{ from: "2026-11-16", to: "2026-12-15", lastFrom: "2026-10-17", lastTo: "2026-11-15" }, { from: "2028-02-15", to: "2028-03-15", lastFrom: "2028-01-16", lastTo: "2028-02-14" }]);
  is("the first of a month starts nothing over", texts({ cards: [at("2026-12-31")] }, "2027-01-01"), ["1 new card"]);
  is("a card added at 03:30 on the first of the 30 days belongs to the days before (04:00), one at 04:00 to these", texts({ cards: [at("2026-11-16", 3.5), at("2026-11-16", 4)] }), ["1 new card | 1 before"]);
  is("a day more than 60 ago is not counted; with nothing in the days before they are not shown", texts({ cards: [at("2026-12-02"), at("2026-10-16")] }), ["1 new card"]);
  is("nothing in these days: no lines, whatever the days before had", [growthOf(none, today), growthOf({ ...none, cards: [at("2026-11-02")], checks: ["2026-11-02"] }, today)], [{ lines: [], note: null }, { lines: [], note: null }]);
  is("a tick undone, skipped, missed or excused counts for nothing", texts({ ledger: [row(today), row(today, { source: "UNDO", countsForStreak: false })], ticks: ["UNDONE", "SKIPPED", "MISSED", "EXCUSED", "WRITTEN_OFF"].map((status) => tick(today, { status })) }), []);
  is("several things on one day are each counted by what they are", texts({ ledger: [row(today), row(today, { id: "b" }), review(today, "a")], ticks: [tick(today, { template: { captureKey: null, estMinutes: 20, mvvMinutes: null } })], sessions: [today] }), ["1 task done", "1 card review", "1 exercise session"]);
  is("a make-up counts on the day it was done, not the day it was missed", texts({ ticks: [tick("2026-11-10", { status: "MADE_UP", madeUp: true, completedAt: at("2026-12-01") })] }), ["30 min practised"]);
  is("time is a goal's practices and a skill's tasks, once each; a goal's test and any other task is not practice", texts({ ticks: [tick(today, { feedsSkill: true }), tick(today, { feedsSkill: true, template: { captureKey: null, estMinutes: 20, mvvMinutes: null } }), tick(today, { template: { captureKey: "gl:abc:0-1:t", estMinutes: 20, mvvMinutes: null } }), tick(today, { template: { captureKey: null, estMinutes: 20, mvvMinutes: null } })] })[0], "1 h practised");
  is("with no minutes noted the estimate counts (the minimum's own for a minimum) and the line says about", [texts({ ticks: [tick(today, { minutes: null })] })[0], texts({ ticks: [tick(today, { minutes: null, status: "DONE_MVV", feedsSkill: true, template: { captureKey: null, estMinutes: 20, mvvMinutes: 5 } })] })[0]], ["About 20 min practised", "About 5 min practised"]);
  is("a goal's practice counts as its own page counts it: the small version is 5 minutes whatever the tick says, and is no guess", [texts({ ticks: [tick(today, { minutes: 30, status: "DONE_MVV" })] })[0], practiceMinutesOf({ status: "DONE_MVV", minutes: 30, estMinutes: 20 })], ["5 min practised", MIN_PRACTICE]);
  is("days checked in are said on their own line, each day once, compared with nothing, and are no day with something done", [texts({ checks: [today, today, "2026-12-14", "2026-11-02"] }), texts({ cards: [at(today), at("2026-11-02")], checks: [today, "2026-11-02"] })], [["2 days checked in"], ["1 new card | 1 before", "1 day checked in"]]);
  is("hours in words", [59, 60, 205].map(hoursLabel), ["59 min", "1 h", "3 h 25 min"]);
  is("a retry the same day is no second review; the same card on another day is", texts({ ledger: [review(today, "a", false, 9), review(today, "a", true, 10), review("2026-12-14", "a")] })[0], "2 card reviews");
  const many = (n: number) => Array.from({ length: n }, (_, i) => review("2026-12-10", `c${i}`, i >= 3));
  is("right first time only from 30 cards; a miss counted as right by hand is right", [texts({ ledger: many(29) })[0], texts({ ledger: many(30) })[0], texts({ ledger: [...many(30), row("2026-12-10", { source: "ADJUST", countsForStreak: false, dedupeKey: "review-override:2026-12-10:c0:12" })] })[0]], ["29 card reviews", "30 card reviews, 90% right first time", "30 card reviews, 93% right first time"]);
  is("a milestone counts on the day it was passed; one marked as already known, or taken back, does not", texts({ marks: [{ passedAt: at(today).toISOString() }, { passedAt: at(today).toISOString(), skipped: true }, { cards: ["x"] }, { passedAt: "soon" }] }), ["1 milestone passed"]);
  is("places are places, not visits, and with sessions show only while there are some", [texts({ visits: [{ day: today, placeKey: "a" }, { day: "2026-12-02", placeKey: "a" }, { day: today, placeKey: "b" }] }), texts({ cards: [at(today)], sessions: ["2026-11-03"], visits: [{ day: "2026-11-04", placeKey: "a" }] })], [["2 places visited"], ["1 new card | 0 before"]]);
  is("a count that fell to none still shows", texts({ cards: [at("2026-11-02")], ticks: [tick(today)] }), ["30 min practised | 0 min before", "0 new cards | 1 before"]);

  const html = (v: GrowthView) => renderToStaticMarkup(createElement(GrowthLines, { view: v })).replace(/<!-- -->/g, "");
  const full = html(growthOf({ ...none, cards: [at(today), at("2026-11-02")] }, today));
  check("growth: drawn as a plain list under 'Last 30 days', the days before beside each figure and what before means once under it", full.includes(">Last 30 days</h2>") && full.includes('<li>1 new card<span class="t-meta"> · 1 before</span></li>') && (full.match(/Before is the 30 days before these\./g) ?? []).length === 1 && !/—|%|↑|↓/.test(full), full);
  check("growth: nothing yet says so and how it starts, true for a first day and for a return", html({ lines: [], note: null }).includes(NOTHING_YET) && NOTHING_YET === "Nothing yet. A check-in, a done task or a card starts it.");
  const you = codeOf(read("src/app/you/page.tsx"));
  check(
    "growth: You draws it with the days, under the week and its medal, no card of its own; a failed read is caught and shows no counts",
    /const growthRead = loadGrowth\(userId, now\)\.catch\(/.test(you) && you.indexOf("const growthRead") < you.indexOf("await Promise.all([") && /<YouDays days=\{live\?\.days \?\? null\} growth=\{growth\} \/>/.test(you) && !/<GrowthLines/.test(you) && !/className="card/.test(codeOf(read("src/components/task-style/GrowthLines.tsx")))
  );
  const css = read("src/components/task-style/task-style.css");
  check(
    "growth: one column on a phone and as many as fit when wide, no frame; the loading page holds the days' place, after the goal's",
    /\.tsk-grow ul \{ display: grid; grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 280px\), 1fr\)\);/.test(css) && !/\.tsk-grow[^{]*\{[^}]*(?:border|background|box-shadow)/.test(css) && /<div className="you-main">[\s\S]*?<\/div>\s*<div className="you-days">/.test(read("src/app/you/loading.tsx"))
  );
  const server = codeOf(read("src/lib/growth-server.ts"));
  check(
    "growth: the read writes nothing, takes the personal Board's done ticks only, leaves out a lift still open, and throws past the cache when a read fails",
    !/\.(create|update|upsert|delete)(Many)?\(|\$execute/.test(server) && /status: \{ in: \[\.\.\.DONE_MARK_STATUSES\] \}, template: PERSONAL_BOARD/.test(server) && /s\.kind === "LIFT" && s\.startedAt !== null && s\.endedAt === null/.test(server) && /if \(!missing\(err\)\) throw err;/.test(server)
  );
  check(
    "growth: of a check-in only its day is read, once a day, with no Mind module; the cache goes with it, and only a missing table reads as none",
    /prisma\.moodCheck\.findMany\(\{ where: \{ userId, day \}, distinct: \["day"\], select: \{ day: true \} \}\)\.catch\(noneWhen\(isMissingCheckTable\)\)/.test(server) && (server.match(/moodCheck/g) ?? []).length === 1 && !/from "\.\/mind/.test(server) && /"places", "mind"\]/.test(server) &&
      isMissingCheckTable(new Error('relation "MoodCheck" does not exist')) && isMissingCheckTable(new Error("42P01")) && !isMissingCheckTable(new Error("timeout"))
  );
  check(
    "growth: only what is still there counts: a deleted card (an archived row) is no new card, a deleted or doubled import is no session, as the exercise list has it",
    /prisma\.idea\.findMany\(\{ where: \{ isArchived: false, createdAt: /.test(server) && /sessions\.filter\(\(s\) => isExerciseKind\(s\.kind\) && !\(/.test(server) && isExerciseKind("LIFT") && !isExerciseKind(DELETED_IMPORT_KIND)
  );
  // "Learned" means one thing: level LEARNED_LEVEL or above, as the goals' pages say it. Not due is only not due.
  const statsRead = codeOf(read("src/app/you/_lib/stats.ts"));
  // Round 3 (2027-01-01): blocks, each only with something in it; the cards are ready or not yet, and past grace is only ready.
  const statsPage = codeOf(read("src/components/home/StatsBlocks.tsx") + read("src/app/you/stats/page.tsx"));
  check("stats: days in a row are nowhere: no tile and no read of them here", !/streak/i.test(statsPage + statsRead) && !/card tile/.test(statsPage));
  check(
    "stats: a card is ready or not yet, and the two add up; remembered is its own line, from LEARNED_LEVEL, never a part of the bar",
    /cards: \{ ready, later: ideas\.length - ready \}/.test(statsRead) && /graceEndsAt <= now\) \|\| isDue\(i\.dueDate, now\)\) ready \+= 1;/.test(statsRead) && /learned: ideas\.filter\(\(i\) => i\.level >= LEARNED_LEVEL\)\.length/.test(statsRead) && /\{n\(s\.learned\)\} of \{n\(s\.ideas\)\} remembered on two or more days/.test(statsPage)
  );
}

(async () => {
  await redirects();
  await dayCardsGuardChecks();
  await emptyPartsChecks();
  await statsChecks();
  await aimPageRenderChecks();
  await r2AimCardChecks(); // R2 (ui-motion.md §11.4 /you)
  await settingsRenderChecks();
  await momentumChecks();
  await groundRulesChecks();
  await carryOverChecks();
  await failureChecks();
  const tw = await tailwindUtilities();
  cssChecks(tw.test, tw.via);
  sourceChecks(tw.test, tw.via);
  // Fix round 2: every roadmap lane this check reads has landed, so nothing waits: a gap is a FAIL.
  console.log(`you-check: ${pass} passed, ${fails.length} failed`);
  for (const n of notes) console.log(`  NOTE ${n}`);
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(fails.length ? 1 : 0);
})();
