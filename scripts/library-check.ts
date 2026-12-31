/**
 * The Library's Field views (2026-10-13): the Field pop-up, the Field page
 * (/library/field/[fieldId]) and the Library's Fading filter, Domain groups,
 * status chips and level text. Pure: no DB, no browser.
 *
 *   aggregates   field-model summarizeField on fixtures: mastered, the health mean (share remembered), the
 *                fading and forgetting counts, the best Domain, the quota (and none in maintenance), the Boss,
 *                the streak, the 7-day change, the drop line and mark, the top attributes, the level's way on
 *   fading       show=fading: the filter, its count, the URL round trip beside every other key, the Field page's chips
 *   ordering     byUrgency: forgetting → fading → due → fresh, then the oldest due; rowStatusOf's chip
 *   level text   one line for the row and the detail ("L9 · mastery at 12", "L14 · past mastery")
 *   outlook      the detail's lines read off forgetting.ts ideaOutlook, its daily decay (the λ mapping, blueprint P13)
 *   search      a query's one flat ranked list and its snippets; without one, the groups by Domain; what a search that
 *               found nothing as typed shows instead, and that it says so
 *   brain       the home (due, Recent, Connected?, Fields), the notes, an idea's thread, the archive, one link for a
 *               note and its card, the export's fields and files, /api/health and the error screen's words
 *   first card  with no Field at all: the two forms on /add save where they are, and Review's home begins with it too;
 *               Review with cards due leads with them and what an answer is worth, and names no encounter that can't be met
 *   wiring      the route, its title, the loader's sources, the topic → pop-up → page path (source guards)
 *
 * Run: npx tsx scripts/library-check.ts
 */
import "./_no-model";
import { elementOf, elementWhere, mountHooks, onDevice } from "./_hooks";
import Module from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  EMPTY_FILTERS,
  STATUSES,
  bestMatches,
  byUrgency,
  decayLine,
  dueLine,
  dueTodayOf,
  filtersToParams,
  levelLine,
  matchesFilters,
  nextDayWords,
  nextLevelSentence,
  nextNeedShort,
  outlookLines,
  spacingLine,
  parseFilters,
  recentOf,
  rowSnippet,
  rowStatusOf,
  searchBrain,
  shortDate,
  statusCounts,
  whenWords,
  type BrainNote,
  type LibraryFilters,
  type LibraryField,
  type LibraryIdea,
} from "../src/components/library/library-model";
import {
  FIELD_STATUSES,
  bossLineOf,
  bossText,
  collectionsOf,
  domainProgressOf,
  domainSectionOf,
  dropText,
  fadingText,
  fieldStatusOf,
  healthOf,
  isRecentDrop,
  quotaText,
  raisesText,
  recallText,
  showsDropLine,
  streakLineOf,
  streakText,
  summarizeField,
  tileHealthText,
  topAttributes,
  weekDeltaText,
  type FieldExtras,
  type FieldInput,
  type HealthIdea,
} from "../src/components/library/field-model";
import { DESIGN_DECAY, daysToForget, ideaOutlook, intervalOf, levelsLossPoints, stabilityOf, type IdeaOutlook } from "../src/lib/forgetting";
import { addDays, todayKey } from "../src/lib/life-day";
import { ideaPoints, movedPoints, repoint } from "../src/lib/topic-moves";
import { GRACE_FLOOR_DAYS, MASTERY_LEVEL, MAX_LEVEL, domainLevel, graceDays } from "../src/lib/xp";
import { activeSub, titleFor } from "../src/components/shell/nav";
import { looserMatches, noExactLine, snippetOf, stemOf, wordsOf } from "../src/lib/brain-search";
import { EXPORT_EXCLUDED, EXPORT_FIELDS, EXPORT_SECTIONS, exportFileNames, exportJson, exportMarkdown, toPlain, type ExportData } from "../src/lib/brain-export";
import { backToCards, fixFromOf, fixHref, fixScopeOf, leadCardOf, withoutLead } from "../src/lib/fix-card";
import { foldText } from "../src/lib/fold-text";
import { normTitleOf } from "../src/lib/life-lexicon";
import { NOTE_FILING_LIVE, answersWanted, noteTextOf, wantsAnswer } from "../src/lib/note-card";
import { needsAnswer } from "../src/lib/note-split";

const ROOT = join(__dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
/** Source without comments, so a guard never trips on prose. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const NOW = Date.UTC(2026, 9, 14, 2, 0, 0); // 14 Oct 2026 13:00 in Sydney
const DAY = 86_400_000;
const TODAY = todayKey(new Date(NOW));

/** An outlook with just what a test sets (the rest neutral). */
function outlookOf(over: Partial<IdeaOutlook>): IdeaOutlook {
  return {
    level: 3,
    mastered: false,
    nextLevel: 4,
    cleanNeeded: 1,
    cleanDone: 0,
    heldByMiss: false,
    ease: 1,
    dueInDays: 5,
    status: "fresh",
    fadingFrom: new Date(NOW + 7 * DAY).toISOString(),
    nextLossAt: new Date(NOW + 20 * DAY).toISOString(),
    retention: 1,
    recall: 1,
    ...over,
  };
}

function idea(over: Partial<LibraryIdea> & { status?: IdeaOutlook["status"]; retention?: number; recall?: number }): LibraryIdea {
  const { status, retention, recall, ...rest } = over;
  return {
    id: "i",
    question: "What is the median?",
    answer: "The middle value",
    answerCaseSensitive: false,
    questionType: "SHORT",
    collectionLabel: "BOOK",
    level: 3,
    yieldPoints: 10,
    isArchived: false,
    fieldId: "f-stat",
    fieldName: "Statistics",
    domainId: "d-prob",
    domainName: "Probability",
    title: null,
    corePremise: null,
    tags: [],
    linkedCount: 0,
    difficulty: 40,
    dueAt: NOW + 5 * DAY,
    failedAttempts: 0,
    createdAt: NOW - 90 * DAY,
    outlook: outlookOf({ status: status ?? "fresh", retention: retention ?? 1, recall: recall ?? retention ?? 1 }),
    ...rest,
  };
}

// ── Aggregates (field-model summarizeField: what loadFieldInsights / loadFieldPage hand the pop-up and page) ──
{
  // The recall is set apart from the retention the levels read, so a figure on screen shows which one it took.
  const h = (level: number, status: IdeaOutlook["status"], retention: number, isArchived = false): HealthIdea => ({ level, isArchived, outlook: { status, retention, recall: 0.5 + retention / 2 } });
  const field: FieldInput = {
    id: "f-stat",
    name: "Statistics",
    level: 8,
    droppedFrom: 9,
    droppedAt: NOW - 2 * DAY,
    domains: [
      { id: "d-prob", name: "Probability", level: 5, totalPoints: 1400, ideas: [h(12, "fresh", 1), h(9, "fading", 0.75), h(3, "forgetting", 0.25), h(14, "due", 1), h(6, "fresh", 1, true)] },
      { id: "d-desc", name: "Descriptive", level: 3, totalPoints: 500, ideas: [h(2, "fresh", 1), h(5, "fading", 0.5)] },
      { id: "d-bayes", name: "Bayes", level: 5, totalPoints: 1300, ideas: [] },
    ],
  };
  const extras: FieldExtras = {
    todayKey: TODAY,
    levelWeekAgo: 9,
    composition: { LOGIC: 40, STATISTIC: 30, MIND: 10, REASON: 10, ABSTRACT: 10 },
    boss: { tier: 2, victories: 3, availability: { status: "cooldown", until: new Date(NOW + 3 * DAY) } },
    streak: { currentDays: 4, bestDays: 12, lastActiveKey: addDays(TODAY, -1) },
    quota: { added: 2, quota: 3 },
    maintained: false,
  };
  const s = summarizeField(field, extras);
  eq("aggregate: ideas and mastered count the non-archived only (mastered = level ≥ 12)", [s.health.ideas, s.health.mastered], [6, 2]);
  eq("aggregate: the health mean is the mean chance of recall over non-archived ideas (5.25 / 6), not the levels' retention (4.5 / 6)", s.health.recall, 0.875);
  eq("aggregate: due, fading and forgetting are the outlook's statuses, disjoint", [s.health.due, s.health.fading, s.health.forgetting], [1, 2, 1]);
  eq("aggregate: the sentences", [recallText(s.health), fadingText(s.health), tileHealthText(s.health)], ["87% likely recalled", "2 fading · 1 forgetting", "6 ideas · 3 fading"]);
  eq("aggregate: the best Domain is the highest level, then the first by name (Bayes before Probability at L5)", s.bestDomain, { id: "d-bayes", name: "Bayes", level: 5 });
  eq("aggregate: the quota is n of target, not met", [s.quota, quotaText(s.quota, s.maintained)], [{ added: 2, quota: 3, met: false }, "2 of 3 new ideas"]);
  {
    const way = (i: 0 | 1) => {
      const d = field.domains[i];
      return d.level + domainProgressOf(d.level, d.totalPoints, d.ideas.filter((x) => !x.isArchived).map((x) => ({ level: x.level, retention: x.outlook.retention }))).progress;
    };
    // Bayes is empty, so it adds its level and no more.
    const near = (x: number) => Math.round(x * 1e6) / 1e6;
    eq("aggregate: the level's way on is its Topics' levels, each with its own way on (more than the 25% of [5,5,3])", [s.nextLevel, near(s.progress), s.progress > 0.25], [9, near(way(0) + 5 / 2 + way(1) / 4 - 8), true]);
  }
  {
    const step = (six: number) => summarizeField({ ...field, level: 5, domains: [{ id: "d", name: "D", level: 5, totalPoints: 5000, ideas: Array.from({ length: 30 }, (_, i) => h(i < six ? 6 : 5, "fresh", 1)) }] }, extras).progress;
    eq("aggregate: the bar moves between whole Topic levels (one more idea at L6, one more fifth)", [0, 1, 4].map((n) => Math.round(step(n) * 100) / 100), [0, 0.2, 0.8]);
    check("aggregate: a bar never reads full before the level is reached", step(5) < 1);
  }
  const lag = summarizeField({ ...field, level: 9 }, extras);
  eq("aggregate: a stored level ahead of its Domains never points the bar below it (to L10, from 0)", [lag.nextLevel, lag.progress], [10, 0]);
  eq("aggregate: tier and the next one (Substantial at 8; Formidable at 16)", [s.tier.label, s.nextTier], ["Substantial", { label: "Formidable", at: 16 }]);
  eq("aggregate: the 7-day change is level now − the snapshot a week ago", [s.weekDelta, weekDeltaText(s.weekDelta)], [-1, "−1 this week"]);
  eq("aggregate: the 7-day change says so when there is no snapshot", [weekDeltaText(null), weekDeltaText(0), weekDeltaText(1.5)], ["No 7-day record yet", "No change this week", "+1.5 this week"]);
  check("aggregate: a drop 2 days ago marks the tile and lines the pop-up", isRecentDrop(s.drop, NOW) && showsDropLine(s.drop, s.level, NOW) && dropText(s.drop!, NOW) === `Fell from L9 on ${shortDate(NOW - 2 * DAY, NOW)}`);
  check(
    "aggregate: an old drop leaves the tile; its line stays only while the level is still below it",
    !isRecentDrop({ from: 9, at: NOW - 40 * DAY }, NOW) && showsDropLine({ from: 9, at: NOW - 40 * DAY }, 8, NOW) && !showsDropLine({ from: 9, at: NOW - 40 * DAY }, 9, NOW)
  );
  eq("aggregate: the top 4 attributes, highest first, ties in ATTRIBUTES order", s.attributes.map((a) => [a.label, a.share]), [["Logic", 40], ["Statistic", 30], ["Mind", 10], ["Abstract", 10]]);
  eq("aggregate: no composition, no attributes; under 1% is left out", [topAttributes(null), topAttributes({ LOGIC: 99.6, MIND: 0.4 }).map((a) => a.key)], [[], ["LOGIC"]]);
  eq("aggregate: the Boss on cooldown", [s.boss, bossText(s.boss, NOW)], [{ kind: "cooldown", tier: 2, victories: 3, until: NOW + 3 * DAY }, { head: "Tier 2 · 3 victories", sub: `Rests until ${shortDate(NOW + 3 * DAY, NOW)}` }]);
  eq(
    "aggregate: the Boss's other states",
    [
      bossText(bossLineOf({ tier: 1, victories: 0, availability: { status: "locked", levelsNeeded: 2 } }, false), NOW).sub,
      bossText(bossLineOf({ tier: 1, victories: 1, availability: { status: "insufficient_material", have: 2, need: 5 } }, false), NOW).sub,
      bossText(bossLineOf({ tier: 3, victories: 2, availability: { status: "ready" } }, false), NOW),
      bossLineOf({ tier: 3, victories: 2, availability: { status: "ready" } }, true),
      bossLineOf(null, false),
    ],
    ["Locked · 2 Field levels to go", "Needs 5 due ideas · 2 now", { head: "Tier 3 · 2 victories", sub: "Ready to fight" }, { kind: "maintenance" }, { kind: "none" }]
  );
  eq("aggregate: a streak last active yesterday still stands", [s.streak, streakText(s.streak)], [{ current: 4, best: 12, today: false }, "4 days · best 12"]);
  eq(
    "aggregate: a streak with a missed day reads broken (the row still holds the old count); today's is counted",
    [
      streakText(streakLineOf({ currentDays: 4, bestDays: 12, lastActiveKey: addDays(TODAY, -3) }, TODAY)),
      streakLineOf({ currentDays: 4, bestDays: 4, lastActiveKey: TODAY }, TODAY),
      streakText(null),
    ],
    ["None now · best 12", { current: 4, best: 4, today: true }, "None yet"]
  );
  const m = summarizeField(field, { ...extras, maintained: true });
  eq("aggregate: in maintenance there is no quota and no Boss", [m.quota, m.boss, quotaText(m.quota, m.maintained), m.maintained], [null, { kind: "maintenance" }, "None in maintenance", true]);
  const empty = summarizeField({ ...field, level: 0, droppedFrom: null, droppedAt: null, domains: [] }, { ...extras, levelWeekAgo: null, streak: null, boss: null, composition: null });
  eq(
    "aggregate: an empty Field reads empty, never as zero health",
    [empty.health.recall, recallText(empty.health), empty.bestDomain, empty.drop, empty.nextLevel, empty.progress, empty.tier.label],
    [null, "No ideas yet", null, null, 1, 0, "Dormant"]
  );
  eq("aggregate: healthOf ignores archived ideas entirely", healthOf([h(12, "forgetting", 0, true)]), { ideas: 0, recall: null, due: 0, fading: 0, forgetting: 0, mastered: 0 });
}

// ── Domain sections (the Field page) ───────────────────────────────────────
{
  const rows = [
    idea({ id: "a", status: "fresh", dueAt: NOW + 5 * DAY }),
    idea({ id: "b", status: "fading", dueAt: NOW - 20 * DAY, retention: 0.5 }),
    idea({ id: "c", status: "forgetting", dueAt: NOW - 60 * DAY, retention: 0 }),
    idea({ id: "d", status: "due", dueAt: NOW - 3_600_000 }),
    idea({ id: "e", status: "forgetting", isArchived: true, dueAt: NOW - 90 * DAY }),
    idea({ id: "f", status: "fading", dueAt: NOW - 30 * DAY, retention: 0.5 }),
  ];
  const sec = domainSectionOf({ id: "d-prob", name: "Probability", geminiNamed: false, level: 2, totalPoints: 784, droppedFrom: 3, droppedAt: NOW - DAY }, rows);
  eq("domain: rows most urgent first, archived left out", sec.ideas.map((i) => i.id), ["c", "f", "b", "d", "a"]);
  eq("domain: its health", [sec.health.ideas, sec.health.recall, sec.health.fading, sec.health.forgetting], [5, 0.6, 2, 1]);
  eq("domain: its last drop", sec.drop, { from: 3, at: NOW - DAY });
  // 784 points is points level 4; stored level 2 is held by depth (retention-weighted: 1² × 1 + (6/12)² × 1 = 1.25).
  eq("domain: held by depth, the way on is the next mastered-idea equivalent", domainProgressOf(2, 784, [{ level: 12, retention: 1 }, { level: 6, retention: 1 }]), { progress: 0.25, heldBy: "depth" });
  eq("domain: depth is retention-weighted (five mastered ideas at half are two and a half)", domainProgressOf(3, 9000, Array.from({ length: 5 }, () => ({ level: 12, retention: 0.5 }))), { progress: 0.5, heldBy: "depth" });
  {
    const at = (n: number, level: number) => Array.from({ length: n }, () => ({ level, retention: 1 }));
    const five = domainProgressOf(3, 9000, [...at(48, 3), ...at(2, 4)]);
    eq("domain: too few ideas at the next level hold it, and it says how to raise it", [five, raisesText({ ...five, level: 3 })], [{ progress: 0.4, heldBy: "five" }, "next: five ideas at L4"]);
    eq("domain: from L12 up, five mastered ideas are asked for, never more", raisesText({ heldBy: "five", level: 14 }), "next: five ideas at L12");
    eq("domain: the other reasons in words", (["points", "depth", "fading"] as const).map((heldBy) => raisesText({ heldBy, level: 3 })), ["next: more points", "next: master its ideas", "next: review its fading ideas"]);
  }
  eq("domain: emptied by a delete, an archive or a move, it says no fall: nothing was forgotten", domainSectionOf({ id: "d", name: "D", geminiNamed: false, level: 0, totalPoints: 0, droppedFrom: 3, droppedAt: NOW - DAY }, [idea({ isArchived: true })]).drop, null);
  check("domain: at its points level, points hold it", domainProgressOf(4, 900, []).heldBy === "points" && Math.abs(domainProgressOf(4, 900, []).progress - (900 - 784) / (35 * 35 - 784)) < 1e-9);
  {
    // A points-bound Domain whose ideas fade (retention 0.7): its points read as 548.8, L4 → L3, and the way back
    // is reviewing what is fading, not more points.
    const fadingIdeas = Array.from({ length: 12 }, () => ({ level: 12, retention: 0.7 }));
    check("domain: a neglected points-bound Domain is held by its fading ideas (reviewing them raises it)", domainProgressOf(3, 784, fadingIdeas).heldBy === "fading");
  }
}

// ── Moving, merging and collections (lib/topic-moves.ts, field-model collectionsOf) ─
{
  eq("move: an idea's own points are its yield and what its levels would take back", ideaPoints({ level: 4, yieldPoints: 12 }), 12 + levelsLossPoints(4, 1));
  eq("move: never more than its old Topic holds, never less than nothing", [movedPoints({ level: 4, yieldPoints: 12 }, 5), movedPoints({ level: 0, yieldPoints: 12 }, 900), movedPoints({ level: 4, yieldPoints: 12 }, -3)], [5, 12, 0]);
  const plan = { ids: ["d1", "d2", "d3"], at: { d1: 4, d2: 6, d3: 1 }, parent: "x:d1", key: "CARDS_AT_LEVEL|d:d1,d3|L4", n: 3, none: null };
  eq("merge: a roadmap's stored values name the kept Topic once: in lists, as keys (its own entry stays), in measure keys", repoint(plan, "d1", "d2"), {
    ids: ["d2", "d3"],
    at: { d2: 6, d3: 1 },
    parent: "x:d2",
    key: "CARDS_AT_LEVEL|d:d2,d3|L4",
    n: 3,
    none: null,
  });

  const rows = [
    ...Array.from({ length: 6 }, (_, i) => idea({ id: `b${i}`, level: 4, yieldPoints: 40, retention: 1, recall: 0.9 })),
    idea({ id: "gone", level: 14, isArchived: true }),
    idea({ id: "p", collectionLabel: "PROPOSAL", level: 1, yieldPoints: 8, recall: 0.5 }),
  ];
  const by = collectionsOf(rows);
  const book = by.get("BOOK")!;
  eq(
    "collections: a level worked out from its live ideas by the Topic's own rule; one with no ideas is L0",
    [book.level, book.ideas, Math.round(book.recall! * 100), by.get("ACTIONABLE")],
    [domainLevel(6 * ideaPoints({ level: 4, yieldPoints: 40 }), Array.from({ length: 6 }, () => ({ level: 4, retention: 1 }))), 6, 90, { label: "ACTIONABLE", level: 0, ideas: 0, recall: null }]
  );
  check("collections: a book with six ideas has a level above 0", book.level >= 1, String(book.level));

  const tax = code(read("src/app/actions/taxonomy.ts"));
  const fn = (name: string) => tax.slice(tax.indexOf(`export async function ${name}(`), (tax.indexOf("\nexport ", tax.indexOf(`export async function ${name}(`) + 1) + 1 || tax.length + 1) - 1);
  const merge = fn("mergeDomains");
  check("merge: the emptied Topic is deleted only when no idea is left in it, archived ones counted, else all of it is undone", /domain\.deleteMany\(\{ where: \{ id: from, ideas: \{ none: \{\} \} \} \}\)/.test(merge) && /if \(gone\.count !== 1\) throw/.test(merge));
  check("merge: every idea moves (no isArchived filter), in one transaction, inside one Field", /idea\.updateMany\(\{ where: \{ domainId: from \}, data: \{ domainId: into \} \}\)/.test(merge) && merge.includes("prisma.$transaction(") && merge.includes("a.fieldId !== b.fieldId"));
  check("move: one transaction, and both Topics' levels are worked out again", fn("moveIdea").includes("prisma.$transaction(") && /levelsAfterMove\(\[/.test(fn("moveIdea")));
  check("count: the structure page counts the ideas that are not archived", /ideas: \{ where: \{ isArchived: false \} \}/.test(code(read("src/lib/taxonomy.ts"))));
  const ideasSrc = code(read("src/app/actions/ideas.ts"));
  const del = ideasSrc.slice(ideasSrc.indexOf("export async function deleteIdea("), ideasSrc.indexOf("export async function editIdea("));
  check("delete: a failed level recount is logged, not thrown: the idea is gone already", /await levelsAfterMove\(\[idea\.domainId\]\);/.test(del) && /after\?\.level \?\? domain\.level/.test(del) && /catch \(err\) \{\s*console\.error\(/.test(code(read("src/lib/leveling.ts"))));
}

// ── Status ordering and the chip ────────────────────────────────────────────
{
  const rows = [
    idea({ id: "fresh-late", status: "fresh", dueAt: NOW + 5 * DAY }),
    idea({ id: "due", status: "due", dueAt: NOW - 3_600_000 }),
    idea({ id: "forgetting", status: "forgetting", dueAt: NOW - 60 * DAY }),
    idea({ id: "fading-new", status: "fading", dueAt: NOW - 20 * DAY }),
    idea({ id: "fresh-soon", status: "fresh", dueAt: NOW + DAY }),
    idea({ id: "fading-old", status: "fading", dueAt: NOW - 30 * DAY }),
  ];
  eq("order: forgetting → fading → due → fresh, the oldest due first inside each", [...rows].sort(byUrgency).map((i) => i.id), ["forgetting", "fading-old", "fading-new", "due", "fresh-soon", "fresh-late"]);
  eq(
    "chip: Forgetting, Fading and Due win over Mastered; a fresh mastered idea reads Mastered; archived has none",
    [
      rowStatusOf(idea({ level: 13, status: "fresh" })),
      rowStatusOf(idea({ level: 13, status: "fading" })),
      rowStatusOf(idea({ level: MASTERY_LEVEL, status: "due" })),
      rowStatusOf(idea({ level: 3, status: "fresh" })),
      rowStatusOf(idea({ level: 3, status: "forgetting" })),
      rowStatusOf(idea({ level: 13, status: "fresh", isArchived: true })),
    ],
    ["mastered", "fading", "due", "fresh", "forgetting", null]
  );
}

// ── The Fading filter and the URL ───────────────────────────────────────────
{
  const rows = [
    idea({ id: "f1", status: "fading" }),
    idea({ id: "f2", status: "forgetting" }),
    idea({ id: "f3", status: "due", dueAt: NOW - 1000 }),
    idea({ id: "f4", status: "fresh", level: 13 }),
    idea({ id: "f5", status: "fresh" }),
    idea({ id: "f6", status: "forgetting", isArchived: true }),
  ];
  const run = (f: Partial<LibraryFilters>) => rows.filter((i) => matchesFilters(i, { ...EMPTY_FILTERS, ...f }, NOW)).map((i) => i.id);
  check("fading: a status family of its own (URL show=fading)", (STATUSES as readonly string[]).includes("fading"));
  eq("fading: matches fading and forgetting, never an archived idea", run({ status: "fading" }), ["f1", "f2"]);
  eq("fading: its quick-chip count", statusCounts(rows, NOW).fading, 2);
  eq("fading: AND with the other families (a field it isn't in → none)", run({ status: "fading", fields: ["f-econ"] }), []);
  eq("fading: show=fading parses (the bell's link: /library?show=fading)", parseFilters(new URLSearchParams("show=fading")).status, "fading");
  eq("fading: a Next searchParams record parses alike", parseFilters({ show: "fading" }).status, "fading");
  eq("fading: written back as show=fading", filtersToParams({ ...EMPTY_FILTERS, status: "fading" }).toString(), "show=fading");
  {
    const f: LibraryFilters = { ...EMPTY_FILTERS, q: "median", status: "fading", fields: ["f-stat"], domains: ["d-prob"], tags: ["skew"], types: ["SHORT"], cols: ["BOOK"], bands: ["STANDARD"], minLevel: 2, maxLevel: 15 };
    const qs = filtersToParams(f, { idea: "a" }).toString();
    eq("fading: round trip beside every other key (q, field, domain, tag, type, col, band, lv, idea)", parseFilters(new URLSearchParams(qs)), f);
    check("fading: the open idea still rides along", new URLSearchParams(qs).get("idea") === "a", qs);
  }
  eq("fading: an unknown or mis-cased show= is dropped to All", [parseFilters(new URLSearchParams("show=FADING")).status, parseFilters(new URLSearchParams("show=forgetting")).status], ["all", "all"]);
  eq("field page: its chips are All · Due · Fading · Mastered", FIELD_STATUSES, ["all", "due", "fading", "mastered"]);
  eq("field page: ?show= outside its chips reads All", ["fading", "due", "mastered", "struggling", "archived", "", null, undefined].map(fieldStatusOf), ["fading", "due", "mastered", "all", "all", "all", "all", "all"]);
}

// ── One level text for the row and the detail ───────────────────────────────
{
  eq("level: L9 · mastery at 12, L12 · mastered, L14 · past mastery", [levelLine(9), levelLine(12), levelLine(14), levelLine(1), levelLine(MAX_LEVEL)], ["L9 · mastery at 12", "L12 · mastered", "L14 · past mastery", "L1 · mastery at 12", "L20 · past mastery"]);
  const row = code(read("src/components/library/IdeaRow.tsx"));
  const detail = code(read("src/components/library/IdeaDetail.tsx"));
  check("level: the row speaks levelLine (and shows L{n})", /<span className="sr-only">\{levelLine\(idea\.level\)\}<\/span>/.test(row) && /<span aria-hidden="true">L\{idea\.level\}<\/span>/.test(row));
  check("level: the detail heads with levelLine", /<b>\{levelLine\(idea\.level\)\}<\/b>/.test(detail));
  const lane = ["src/components/library/IdeaRow.tsx", "src/components/library/IdeaDetail.tsx", "src/components/library/LibrarySearch.tsx", "src/components/library/FieldView.tsx", "src/components/library/FieldSheet.tsx"].map((f) => code(read(f))).join("\n");
  check("level: no 'of 20' / 'of 12' level text left (the two used to disagree)", !/Level \$\{idea\.level\} of/.test(lane) && !/of \$\{(MAX_LEVEL|MASTERY_LEVEL)\}`/.test(lane));
}

// ── The outlook lines (forgetting.ts ideaOutlook, read as the page reads it) ─
{
  const at = (level: number, dueAt: number, cleanStreak = 0, failedAttempts = 0) =>
    idea({ level, dueAt, failedAttempts, outlook: ideaOutlook({ level, dueDate: new Date(dueAt), graceEndsAt: null, cleanStreak, failedAttempts }, new Date(NOW)) });
  const due9 = NOW + 12 * DAY + 3_600_000;
  const nine = at(9, due9, 1);
  const loss = daysToForget(9, 1)!;
  eq(
    "outlook: an L9 with one clean recall in hand",
    outlookLines(nine, NOW),
    [
      "Next: L10 after 2 clean recalls · 1 of 2 done",
      "Due in 12 days",
      `Starts fading ${shortDate(due9 + graceDays(9) * DAY, NOW)}`,
      `Loses L9 around ${shortDate(due9 + loss * DAY, NOW)} if not reviewed`,
      // Blueprint P13: its daily decay, the λ mapping (0.105 / its 50-day interval), before the spacing line.
      "Daily decay 0.002 = 0.105 / 50 days",
      "Spacing 1.0× — the standard ladder",
    ]
  );
  // Blueprint P13 (3.1a, D23): the λ mapping the rules page publishes, read per card: DESIGN_DECAY ÷ its own interval
  // (forgetting's 1 ÷ S), so L4–L6 read inside 0.005–0.02 at the baseline ease, and the ease moves it.
  eq(
    "outlook (P13): the daily decay line is DESIGN_DECAY over the card's interval (L1, L4, L6, L12 at 1.0×; L9 at 1.32×; L20)",
    [decayLine(1, 1), decayLine(4, 1), decayLine(6, 1), decayLine(12, 1), decayLine(9, 1.32), decayLine(20, 1)],
    [
      "Daily decay 0.105 = 0.105 / 1 day",
      "Daily decay 0.015 = 0.105 / 7 days",
      "Daily decay 0.006 = 0.105 / 18 days",
      "Daily decay 0.00066 = 0.105 / 160 days",
      "Daily decay 0.002 = 0.105 / 66 days",
      `Daily decay ${(DESIGN_DECAY / intervalOf(20)).toPrecision(2)} = 0.105 / ${intervalOf(20)} days`,
    ]
  );
  check(
    "outlook (P13): the decay is the curve's own rate (1 ÷ S at the card's level and ease), and L4–L6 sit in the blueprint's 0.005–0.02 band",
    [1, 4, 9, 12].every((L) => [0.6, 1, 1.8].every((e) => Math.abs(DESIGN_DECAY / intervalOf(L, e) - 1 / stabilityOf(L, e)) < 1e-12)) &&
      [4, 5, 6].every((L) => DESIGN_DECAY / intervalOf(L) >= 0.005 && DESIGN_DECAY / intervalOf(L) <= 0.02) &&
      DESIGN_DECAY / intervalOf(3) > 0.02 &&
      DESIGN_DECAY / intervalOf(7) < 0.005
  );
  {
    // The 72 h floor (D23): an L2 due a day ago is still "due", not fading; its grace end is GRACE_FLOOR_DAYS past due.
    const two = at(2, NOW - DAY);
    const lines = outlookLines(two, NOW);
    check(
      "outlook (P13): an L2 a day past due is not fading yet (the 72 h floor): it starts fading 3 days after it fell due",
      two.outlook.status === "due" && graceDays(2) === GRACE_FLOOR_DAYS && lines[2] === `Starts fading ${shortDate(NOW - DAY + GRACE_FLOOR_DAYS * DAY, NOW)}` && lines[lines.length - 2] === decayLine(2, 1),
      JSON.stringify(lines)
    );
  }
  // 2026-10-14: the idea's own ease, last (forgetting.ts IdeaOutlook.ease; xp.ts clampEase), worded by its figure.
  eq(
    "outlook: the spacing line reads the idea's ease (1.3× recalled well, 0.7× tricky, 1.0× the ladder; up to 4×), and under 0.7 that it is being rebuilt",
    [spacingLine(1.3), spacingLine(0.7), spacingLine(1), spacingLine(1.04), spacingLine(9), spacingLine(0.2)],
    [
      "Spacing 1.3× — you recall this one well",
      "Spacing 0.7× — this one is tricky",
      "Spacing 1.0× — the standard ladder",
      "Spacing 1.0× — the standard ladder",
      "Spacing 4.0× — you recall this one well",
      "Short spacing after a miss — each clean recall brings it back",
    ]
  );
  eq(
    "outlook: while its spacing is rebuilt after a miss, no clean recall is said to raise the level",
    [nextLevelSentence(outlookOf({ ease: 0.2 })), nextNeedShort(outlookOf({ ease: 0.2 })), nextNeedShort(outlookOf({ ease: 0.7 }))],
    ["Next: L4, once clean recalls have rebuilt its spacing", "rebuilding after a miss", "clean recall raises it"]
  );
  {
    const eased = idea({ level: 9, dueAt: due9, outlook: ideaOutlook({ level: 9, dueDate: new Date(due9), graceEndsAt: null, cleanStreak: 1, failedAttempts: 0, ease: 1.32, cycleMissed: false }, new Date(NOW)) });
    const lines = outlookLines(eased, NOW);
    check(
      "outlook: an eased idea prints its spacing, and its loss date moves with the ease (later at 1.32×)",
      lines[lines.length - 1] === "Spacing 1.3× — you recall this one well" && eased.outlook.ease === 1.32 && Date.parse(eased.outlook.nextLossAt!) > Date.parse(nine.outlook.nextLossAt!),
      JSON.stringify(lines)
    );
    const missed = ideaOutlook({ level: 9, dueDate: new Date(NOW - DAY), graceEndsAt: null, cleanStreak: 1, failedAttempts: 2, ease: 0.85, cycleMissed: false }, new Date(NOW));
    check("outlook: 'held by a miss' reads the missed cycle (cycleMissed), not the lapsed-cycle count", !missed.heldByMiss && missed.cleanDone === 1 && ideaOutlook({ level: 9, dueDate: new Date(NOW - DAY), graceEndsAt: null, cleanStreak: 0, failedAttempts: 0, cycleMissed: true }, new Date(NOW)).heldByMiss);
  }
  eq("outlook: below L8 one clean recall raises it", [nextLevelSentence(at(4, NOW + DAY).outlook), nextNeedShort(at(4, NOW + DAY).outlook)], ["Next: L5 · a clean recall raises it", "clean recall raises it"]);
  const held = at(9, NOW - DAY, 1, 1);
  eq("outlook: a miss since it fell due holds the level", [nextLevelSentence(held.outlook), nextNeedShort(held.outlook)], ["Next: L10 after 2 clean recalls · 0 of 2 done · a miss this cycle holds it", "held by a miss"]);
  eq("outlook: the top of the ladder", [nextLevelSentence(at(MAX_LEVEL, NOW + DAY).outlook), nextNeedShort(at(MAX_LEVEL, NOW + DAY).outlook)], [`Top of the ladder: L${MAX_LEVEL}`, "top level"]);
  eq("outlook: the Field page row's need with one in hand", nextNeedShort(nine.outlook), "1 of 2 clean recalls");
  const fading = at(5, NOW - 8 * DAY);
  const lines = outlookLines(fading, NOW);
  check(
    "outlook: an L5 8 days past due is fading (its first loss is at about 9.9 days on the Ebbinghaus curve): due since, fading since, a loss ahead",
    fading.outlook.status === "fading" &&
      lines[1] === `Due since ${shortDate(NOW - 8 * DAY, NOW)}` &&
      lines[2] === `Fading since ${shortDate(NOW - 8 * DAY + graceDays(5) * DAY, NOW)}` &&
      /^Loses L5 around .+ if not reviewed$/.test(lines[3] ?? ""),
    JSON.stringify(lines)
  );
  eq("outlook: L1 has nothing to lose; an archived idea has no outlook", [outlookLines(at(1, NOW + DAY), NOW).some((l) => l.startsWith("Loses")), outlookLines({ ...nine, isArchived: true }, NOW)], [false, []]);
  eq("outlook: the due line's precision", [dueLine(NOW + 5.5 * 3_600_000, NOW), dueLine(NOW + 1.5 * DAY, NOW), dueLine(NOW - 1000, NOW)], ["Due in 5 h", "Due in 1 day", "Due now"]);
}

// ── Wiring (source guards) ──────────────────────────────────────────────────
{
  eq("route: /library/field/<id> is titled Brain · Field (the page names it) and lights Brain", [titleFor("/library/field/x"), activeSub("/library/field/x"), titleFor("/library/abc")], [{ eyebrow: "Brain", title: "Field" }, "/library", { eyebrow: "Brain", title: "Idea" }]);
  const dir = "src/app/library/field/[fieldId]";
  check("route: page, loading skeleton, metadata, no <main>", existsSync(join(ROOT, dir, "page.tsx")) && existsSync(join(ROOT, dir, "loading.tsx")) && /export async function generateMetadata/.test(read(`${dir}/page.tsx`)) && !/<main\b/.test(code(read(`${dir}/page.tsx`))));
  const page = code(read(`${dir}/page.tsx`));
  check("route: an unknown Field is a 404; the request time is read outside render", /if \(!page\) notFound\(\);/.test(page) && /const now = new Date\(\);\s*const page = await loadFieldPage\(getCurrentUserId\(\), fieldId, now\);/.test(page));
  const insight = code(read("src/lib/field-insight.ts"));
  check(
    "loader: summaries read the Boss roster, the quotas, maintenance, the 7-day ghost, compositions, streaks and the grace extension",
    ["loadBossStates(userId)", "loadWeeklyQuotas(userId, now)", "loadMaintenanceIds(userId)", "getGhostLevelsFromDaysAgo(7)", "effectiveFieldComposition(own, domains)", "prisma.fieldStreak.findMany", "loadModifiers(userId)"].every((s) => insight.includes(s)) &&
      /ideaOutlook\(\s*\{ level: idea\.level, dueDate: idea\.dueDate, graceEndsAt: idea\.graceEndsAt, cleanStreak: idea\.cleanStreak, failedAttempts: idea\.failedAttempts, ease: idea\.ease, cycleMissed: idea\.cycleMissed \},\s*now,\s*graceExtraDays\s*\)/.test(insight) &&
      /return summarizeField\(/.test(insight)
  );
  check("loader: an unknown or overlong id is null (the page 404s)", /if \(!fieldId \|\| fieldId\.length > 64\) return null;/.test(insight) && /if \(!f\) return null;/.test(insight));
  const lib = code(read("src/components/library/LibrarySearch.tsx"));
  const home = code(read("src/components/library/BrainHome.tsx"));
  check("library: a topic opens its Field's pop-up (a dialog), never toggles the filter itself", /className="br-topic" aria-haspopup="dialog" onClick=\{\(\) => onOpen\(f\.id\)\}/.test(home) && /setSheetField\(id\);\s*setFieldOpen\(true\);/.test(lib));
  check("library: the pop-up's 'Filter the list' keeps the old tap (toggles ?field=)", /onFilter=\{\(\) => \{\s*if \(sheetField\) set\(\{ fields: toggle\(filters\.fields, sheetField\) \}\);/.test(lib));
  check("library: the quick chips are every status but Archived (Fading among them)", /const QUICK: LibraryStatus\[\] = STATUSES\.filter\(\(s\) => s !== "archived"\);/.test(lib));
  check("library: rows group by Domain (highest level first, foldable), most urgent first", /\.sort\(byDomainLevel\)/.test(lib) && /ideas: list\.sort\(byUrgency\)/.test(lib) && /className="lib-dom-h"\s+aria-expanded=\{g\.open\}/.test(lib));
  const sheet = code(read("src/components/library/FieldSheet.tsx"));
  check("pop-up: 'Filter the list' / 'Stop filtering' and 'Open the Field' to the Field page", /\{filtering \? "Stop filtering" : "Filter the list"\}/.test(sheet) && /href=\{`\/library\/field\/\$\{summary\.id\}`\}/.test(sheet) && /Open the Field/.test(sheet));
  const view = code(read("src/components/library/FieldView.tsx"));
  check("field page: rows say what the next level needs; chips filter with the Library's matchesStatus", /<IdeaRow idea=\{i\} now=\{now\} onOpen=\{openDetail\} showNeed \/>/.test(view) && /matchesStatus\(i, status, now\)/.test(view) && /fieldStatusOf\(params\.get\(URL_KEYS\.status\)\)/.test(view));
  check("field page: an idea opens the same IdeaDetail sheet (Back closes it)", /<IdeaDetail\b/.test(view) && /window\.history\.pushState\(null, "", urlOf\(status, id\)\)/.test(view) && /window\.history\.back\(\)/.test(view));
  const css = read("src/components/library/study.css").replace(/\r\n/g, "\n");
  check("targets: a Domain group's header is ≥ 44 px", /\.lib-dom-h \{[^}]*min-height: 44px/.test(css));
  check("targets: a topic is ≥ 44 px, an idea row 64, the search field 52", /\.br-topic \{[^}]*min-height: 48px/.test(css) && /\.lib-idea \{[^}]*min-height: 64px/.test(css) && /\.lib-q input \{[^}]*height: 52px/.test(css));
  check("layout: the chips wrap, so nothing scrolls sideways at 344 px", /\.lib-chips \{[^}]*flex-wrap: wrap/.test(css) && !/\.lib-chips \{[^}]*overflow-x/.test(css));
  check("maths: the formula preview is not an outlined box", /\.m-preview \{[^}]*\}/.test(css) && !/\.m-preview \{[^}]*(border|background|padding)/.test(css));
  // The build drops the space between an expression and a text that holds an entity ('Diagramideas can't be edited').
  const glued = ["library/LibrarySearch", "library/BrainHome", "library/FieldView", "library/IdeaDetail", "taxonomy/TaxonomyManager", "capture/QuickCapture", "capture/PastePreview", "capture/CaptureToast", "capture/CaptureChips", "capture/InsertRow", "capture/JustAdded"].flatMap((f) =>
    (code(read(`src/components/${f}.tsx`)).match(/\}[ \t]+[^{}<>\n]*&(?:[a-z]+|#\d+);/g) ?? []).map((m) => `${f}: ${m}`)
  );
  check("words: no text with an entity follows an expression, where the build would eat the space", glued.length === 0, glued.join(" | "));
  check("words: the way to write a card has one name here", ![view, home, lib, code(read("src/components/taxonomy/TaxonomyManager.tsx"))].some((s) => s.includes("New idea")) && /icon="plus">\s*Write a card/.test(view));
  check("field page: 'Write a card' on an empty Field opens the form in that Field", /<Button variant="primary" href=\{`\/add\?field=\$\{encodeURIComponent\(summary\.id\)\}`\} icon="plus">/.test(view) && !/href="\/add"/.test(view));
  check(
    "field page: archiving closes the sheet and says so on the page, since the list no longer holds the card",
    /onArchived=\{\(id\) => \{\s*setSaid\(\{ text: "Archived\. Kept and searchable, no longer reviewed\.", ideaId: id \}\);\s*closeDetail\(\);/.test(view) && !/onArchived/.test(lib)
  );
  const detailSrc = code(read("src/components/library/IdeaDetail.tsx"));
  check("detail: the owner hears of an archive only after it was saved, never of Bring back, and before the refresh", /if \(!res\.ok\) \{\s*setError\(res\.error\);\s*return;\s*\}\s*setArchivedAs\(on\);[\s\S]{0,120}if \(on\) onArchived\?\.\(idea\.id\);\s*router\.refresh\(\);/.test(detailSrc));
  const manager = code(read("src/components/taxonomy/TaxonomyManager.tsx"));
  check(
    "lost connection: every save here answers in words beside its own form, never the error page (edit, delete, composition, new Field, new Topic, reset)",
    ["editIdea(", "deleteIdea("].every((c) => detailSrc.includes(`=> ${c}`) && (detailSrc.match(new RegExp(c.replace("(", "\\("), "g")) ?? []).length === 1) &&
      (detailSrc.match(/await reach\(/g) ?? []).length === 2 &&
      ["updateFieldComposition(fieldId, draftWeights)", "createField(name)", "createDomain(fieldId, name)"].every((c) => manager.includes(`await reach(() => ${c}, TYPED_KEPT)`)) &&
      ["field", "topic", "composition"].every((at) => manager.includes(`said("${at}")`) && manager.includes(`setError({ at: "${at}", text: res.error })`)) &&
      /await reach\(\(\) => resetKnowledgeBase\(scope, confirmation\)/.test(code(read("src/components/taxonomy/DangerZone.tsx")))
  );
  check(
    "filters: a level box keeps what is typed until it is left or Enter, then settles; a change from outside fills it",
    (lib.match(/<LevelInput\b/g) ?? []).length === 2 && /onChange=\{\(e\) => setText\(e\.target\.value\)\}/.test(lib) && /onBlur=\{\(e\) => setText\(String\(onSettle\(e\)\)\)\}/.test(lib) && /if \(e\.key === "Enter"\) e\.currentTarget\.blur\(\);/.test(lib) && /if \(seen !== value\) \{\s*setSeen\(value\);\s*setText\(String\(value\)\);/.test(lib)
  );
  check(
    "day: the Brain, a Field, a card and a note each ask for the new day once theirs is over",
    [lib, view, detailSrc, code(read("src/components/library/NotePage.tsx"))].every((s) => /useDayTurn\(dayKeyOf\(new Date\(now\)\), /.test(s)) && /useDayTurn\(day, /.test(code(read("src/components/AddIdeaForm.tsx"))) && /day=\{todayKey\(\)\}/.test(read("src/app/add/page.tsx"))
  );
  const extras = code(read("src/components/library/useIdeaExtras.ts"));
  check("reads: a history or a list of wordings that failed to load is \"failed\", never empty", [lib, extras].every((s) => !s.includes("historyOf([])") && !/list: \[\]/.test(s) && /list \?\? "failed"/.test(s)) && /Couldn&apos;t load its review history\./.test(detailSrc));
  check("colour: the pop-up, the pages and the Brain paint tokens only (no hex)", !/\.(fld|br|lib|idea)-[\w-]+[^{]*\{[^}]*#[0-9a-f]{3,8}\b/i.test(css));
  check("calm: no outline and no divider on the Brain, the lists, the idea or the note", !/\.(br|lib|idea|fld)-[\w-]+[^{}]*\{[^}]*border(-top|-bottom)?: 1px/.test(css));
}

// ── The Brain: search, home, notes, thread, archive, export, health ─────────
{
  const rows = [
    idea({ id: "title", title: "DNA helicase unwinds the helix" }),
    idea({ id: "inside", title: "cDNA and prohelicase" }),
    idea({ id: "answer", question: "What opens DNA?", answer: "Helicase" }),
    idea({ id: "rest", question: "What opens it?", answer: "An enzyme", extra: "dna helicase needs ATP" }),
    idea({ id: "old", title: "DNA helicase, retired", isArchived: true }),
    idea({ id: "none", title: "The median" }),
  ];
  const best = (f: Partial<LibraryFilters>) => bestMatches(rows, { ...EMPTY_FILTERS, ...f }, NOW).map((i) => i.id);
  eq("search: ranked title, inside a word, the answer, the rest, then archived matches", best({ q: "helicase dna" }), ["title", "inside", "answer", "rest", "old"]);
  eq("search: a filter still applies, and brings no archived match with it", [best({ q: "helicase dna", types: ["CLOZE"] }), best({ q: "dna", status: "due" })], [[], []]);
  eq("search: a tie goes to the more urgent", bestMatches([idea({ id: "calm" }), idea({ id: "late", status: "fading", dueAt: NOW - 20 * DAY })], { ...EMPTY_FILTERS, q: "median" }, NOW).map((i) => i.id), ["late", "calm"]);
  eq("snippet: none when the headline holds every word; a word cut off an old long title shows", [rowSnippet(rows[0], wordsOf("dna helicase")), rowSnippet(rows[0], wordsOf("dna helix"))?.some((p) => p.hit && p.text === "helix")], [null, true]);
  eq("snippet: the added note a match came from, its word marked", rowSnippet(rows[3], wordsOf("atp")), [{ text: "dna helicase needs ", hit: false }, { text: "ATP", hit: true }]);
  const long = snippetOf(`${"word ".repeat(60)}needle ${"word ".repeat(60)}`, ["needle"])!;
  const length = long.reduce((n, p) => n + p.text.length, 0);
  check("snippet: about 90 characters around the first hit, cut at spaces", length > 60 && length <= 94 && long[0].text.startsWith("…word") && long[1].hit, JSON.stringify(long));

  // A search that finds nothing as typed.
  {
    eq(
      "stem: common endings go, never below four letters; y and ies are one word",
      ["prices", "pricing", "costs", "rates", "rising", "planning", "losses", "policies", "studied", "analysis", "speed", "covid-19"].map((w) => stemOf(w).stem),
      ["pric", "pric", "cost", "rate", "rising", "plan", "loss", "policy", "study", "analysis", "speed", "covid-19"]
    );
    const shelf = [
      idea({ id: "bond", question: "Why does a bond's price fall when interest rates rise?", answer: "Its coupon is fixed" }),
      idea({ id: "cost", question: "Opportunity cost", answer: "What you give up" }),
      idea({ id: "infl", question: "What is inflation?", answer: "Money buys less" }),
      idea({ id: "strat", question: "What is a strategy?", answer: "A plan" }),
      idea({ id: "fed", question: "Who sets the policy?", answer: "The bank", isArchived: true }),
    ];
    const kept: BrainNote[] = [{ id: "n", text: "is a stagnation a recession", createdAt: NOW }];
    const ask = (q: string, f: Partial<LibraryFilters> = {}, notes = kept) => {
      const r = searchBrain(shelf, notes, { ...EMPTY_FILTERS, ...f, q }, NOW);
      return [r.pass, ...r.ideas.map((i) => i.id), ...r.notes.map((n) => n.id)];
    };
    eq("search: found as typed, nothing looser is read", [ask("interest rates"), ask("what inflation")], [["exact", "bond"], ["exact", "infl"]]);
    eq(
      "search: another ending is a close match: 'bond prices', 'opportunity costs', 'policies'; an archived card still counts",
      [ask("bond prices"), ask("opportunity costs"), ask("policies"), ask("recessions")],
      [["close", "bond"], ["close", "cost"], ["close", "fed"], ["close", "n"]]
    );
    eq("search: 'rates rising' finds the card by half of its words, and says that", [ask("rates rising"), ask("bond yields")], [["some", "bond"], ["some", "bond"]]);
    eq("search: 'what is deflation' does not list every 'What is' card, and neither do common words alone", [ask("what is deflation"), ask("why does the")], [["exact"], ["exact"]]);
    eq("search: a stem is read at the start of a word only, and a short one with its own ending", [ask("rats"), ask("stages"), ask("trategies")], [["exact"], ["exact"], ["exact"]]);
    eq("search: a match in the notes is a match: no looser cards beside it", ask("recession"), ["exact", "n"]);
    eq("search: a filter holds for close matches too", [ask("bond prices", { types: ["CLOZE"] }), ask("bond prices", { status: "archived" })], [["exact"], ["exact"]]);
    const many = Array.from({ length: 20 }, (_, i) => (i === 13 ? "gold hedge, inflation" : `gold ${i}`));
    const half = looserMatches(many, "gold silver hedge copper", (t) => foldText(t), (t) => foldText(t));
    eq("search: some of the words: at least half, most of them first, eight at most", [half?.pass, half?.rows, looserMatches(many, "gold silver", (t) => t, (t) => t)?.rows.length], ["some", ["gold hedge, inflation"], 8]);
    const near = searchBrain(shelf, [], { ...EMPTY_FILTERS, q: "opportunity costs give" }, NOW);
    check("snippet: a close match is marked where its word was", rowSnippet(near.ideas[0], near.words)?.some((p) => p.hit && p.text === "give") === true, JSON.stringify(near.words));
    eq("search: the line says there was no exact match", noExactLine(" bond prices "), "No exact match for “bond prices”.");
    const elsewhereSrc = code(read("src/app/actions/brain.ts")).slice(code(read("src/app/actions/brain.ts")).indexOf("export async function searchElsewhere"));
    check(
      "elsewhere: tasks, goals and places decide together, read loosely only when none holds the words, and each such hit says so",
      /if \(found\.length > 0\) return found;\s*const near = looserMatches\(rows, query, /.test(elsewhereSrc) && /near\.pass\)/.test(elsewhereSrc) && /\{hits\[0\]\.near && <p className="t-meta">\{PASS_WORDS\[hits\[0\]\.near\]\}<\/p>\}/.test(read("src/components/library/Elsewhere.tsx"))
    );
  }

  const inboxSrc = code(read("src/components/today/InboxSheet.tsx"));
  check(
    "inbox: a note that waits for an answer says so and offers to add it, from the board's flag; the sheet carries none of the rules",
    inboxSrc.includes('{t.needsAnswer ? "Needs an answer · also in Brain" : "Note · also in Brain"}') && /\{t\.needsAnswer && \(\s*<Link href=\{`\/add\?draft=/.test(inboxSrc) && !/note-split|note-card/.test(inboxSrc)
  );
  const boardSrc = code(read("src/lib/tasks.ts"));
  check(
    "inbox: the board asks the Brain which notes wait, so the two never disagree; only when a note stands, and nothing read says nothing",
    /if \(!templates\.some\(\(t\) => t\.kind === "IDEA_DRAFT"\)\) return new Set\(\);\s*return new Set\(\(await loadNotes\(userId\)\)\.filter\(wantsAnswer\)\.map\(\(n\) => n\.id\)\);/.test(boardSrc) &&
      /asking\.has\(t\.id\) \? \{ \.\.\.t, needsAnswer: true as const \} : t/.test(boardSrc) &&
      /console\.error\("Brain: the notes failed to load\.", err\);\s*return \[\];/.test(read("src/lib/brain-server.ts"))
  );
  for (const raw of ["difference between npv and irr ?", "in what year did vietnam unify ?", "any reason gold falls when rates rise ?", "which bond falls most when rates rise ?"]) {
    // As the Inbox files it (tasks.ts noteTitleOf).
    const title = raw.replace(/ \?$/, "");
    const asksFor = (rawText: string | null) => {
      const words = noteTextOf({ title, normTitle: normTitleOf(title), note: null, rawText });
      return wantsAnswer({ text: words, needsAnswer: needsAnswer(words) });
    };
    eq(`inbox: '${raw}' waits for an answer by the words as typed, which its title has lost`, [asksFor(raw), asksFor(null)], [true, false]);
  }

  // "Fix this card" and back.
  eq("fix: the way to the editor and back, with the card first", [fixHref("a b", "now"), backToCards("now", "a b"), backToCards("review", "c1"), backToCards("review", null), backToCards("now", null)], [
    "/library/a%20b?edit=1&from=now",
    "/now?card=a%20b",
    "/review?view=run&card=c1",
    "/review?view=run",
    "/now",
  ]);
  const FIELD = { by: "field", id: "f1" } as const;
  const TOPIC = { by: "domain", id: "d_1-a" } as const;
  eq("fix: a review of one Field or topic keeps it there and back, and after a delete", [fixHref("c1", "review", FIELD), backToCards("review", "c1", FIELD), backToCards("review", "c1", TOPIC), backToCards("review", null, TOPIC)], [
    "/library/c1?edit=1&from=review&field=f1",
    "/review?view=run&field=f1&card=c1",
    "/review?view=run&domain=d_1-a&card=c1",
    "/review?view=run&domain=d_1-a",
  ]);
  eq("fix: a scope is one plain id, the topic's when an address has both", [fixScopeOf("f1", null), fixScopeOf("f1", "d_1-a"), fixScopeOf("a&b", undefined), fixScopeOf(["f1"], ""), fixScopeOf("x".repeat(65), null)], [FIELD, TOPIC, null, null, null]);
  eq("fix: once the card has led, only it leaves the address", ["?view=run&field=f1&card=c1", "?card=c1&capture=1", "?card=c1", "?view=run", ""].map(withoutLead), ["?view=run&field=f1", "?capture=1", "", "?view=run", ""]);
  eq("fix: only the two fixed names are a way back, and only one short id a card", [["now", "review", "/x", "https://example.com", ["now"], undefined].map(fixFromOf), [leadCardOf("c1"), leadCardOf(""), leadCardOf(["c1"]), leadCardOf("x".repeat(65))]], [["now", "review", null, null, null, null], ["c1", null, null, null]]);

  const cards = [idea({ id: "c1", createdAt: NOW - 3 * DAY }), idea({ id: "c2", createdAt: NOW - DAY }), idea({ id: "c3", createdAt: NOW, isArchived: true })];
  eq("recent: thoughts and cards merged, newest first, no archived card, four at most", recentOf([{ id: "n1", text: "x", createdAt: NOW - 2 * DAY }], cards).map((r) => (r.kind === "note" ? r.note.id : r.idea.id)), ["c2", "n1", "c1"]);
  eq("recent: four at most", recentOf([], Array.from({ length: 9 }, (_, i) => idea({ id: `k${i}`, createdAt: NOW - i }))).length, 4);
  eq("due: later this life day counts, tomorrow doesn't, archived never", dueTodayOf([idea({ dueAt: NOW + 6 * 3_600_000 }), idea({ dueAt: NOW + 2 * DAY }), idea({ dueAt: NOW - DAY, isArchived: true })], NOW), { due: 1, nextAt: NOW + 2 * DAY });
  eq(
    "when: as you would say it (13:00 on a Wednesday in Sydney)",
    [NOW - 1000, NOW - 5 * 60_000, NOW - 4 * 3_600_000, NOW - DAY, NOW - 5 * DAY, NOW - 13 * DAY].map((at) => whenWords(at, NOW)),
    ["just now", "5 min ago", "9:00 this morning", "yesterday", "Friday", shortDate(NOW - 13 * DAY, NOW)]
  );
  eq("next: tomorrow, a weekday, then a date", [NOW + DAY, NOW + 3 * DAY, NOW + 20 * DAY].map((at) => nextDayWords(at, NOW)), ["tomorrow", "Saturday", shortDate(NOW + 20 * DAY, NOW)]);

  const act = code(read("src/app/actions/brain.ts"));
  const part = (from: string, to: string) => act.slice(act.indexOf(from), act.indexOf(to));
  const link = part("export async function linkIdeas", "export interface Connection");
  check("link: adds once (neither side may hold it already), and Unlink clears both sides", /!from\.linkedIdeaIds\.includes\(toId\) && !to\.linkedIdeaIds\.includes\(fromId\)/.test(link) && /NOT: \{ linkedIdeaIds: \{ has: toId \} \}/.test(link) && (link.match(/array_remove\(/g) ?? []).length === 2 && /fromId === toId/.test(link));
  const archive = part("export async function setIdeaArchived", "export interface ElsewhereHit");
  check("archive: a card brought back overdue is due now with a fresh grace, then levels are read again", /!archived && idea\.dueDate\.getTime\(\) < now\.getTime\(\) \? \{ dueDate: now, graceEndsAt: graceEndsAt\(now, idea\.level/.test(archive) && /levelsAfterMove\(\[idea\.domainId\]\)/.test(archive) && /invalidate\("ideas", "fields"\)/.test(archive));
  const elsewhere = part("const personalTasks", "async function ideaRows");
  check("elsewhere: personal rows only, nothing archived, no note, and never a customer or a work tab", /boardId: null, archivedAt: null, kind: \{ not: "IDEA_DRAFT" \}/.test(elsewhere) && !/customer|workBoard|scheduledTask/i.test(elsewhere));
  check("brain: no model is reached from its actions", !/gemini|embedText|submitIdea|sweepNotes/i.test(act));
  const connect = part("export async function loadConnections", "export async function setIdeaArchived");
  check("connected: the 5 newest cards, close enough, not linked either way", /const CONNECT_FROM = 5;/.test(act) && /b\.similarity >= SIMILARITY_NOVELTY_MAX/.test(connect) && /a\.linkedIdeaIds\.includes\(b\.id\)/.test(connect));

  const idPage = code(read("src/app/library/[id]/page.tsx"));
  const steps = ["const row = await loadIdea(id);\n  if (!row) {", "if (kept?.note) {", "redirect(`/library/${kept.ideaId}`)", "notFound();"].map((t) => idPage.replace(/\r\n/g, "\n").indexOf(t));
  check("one link: /library/<id> is the idea, else the note, else the card its words were added to, else a 404", steps.every((at, i) => at > 0 && (i === 0 || at > steps[i - 1])), steps.join());
  check(
    "fix: the page reads where it came from, and its one back button leads there",
    /const from = fixFromOf\(query\.from\);\s*const scope = fixScopeOf\(query\.field, query\.domain\);/.test(idPage) && /href=\{from \? backToCards\(from, idea\.id, scope\) : "\/library"\} icon="back"/.test(idPage) && /\{from \? BACK_LABEL : "Brain"\}/.test(idPage) && /from=\{from\} scope=\{scope\} \/>/.test(idPage)
  );
  const detailPage = code(read("src/components/library/IdeaDetail.tsx"));
  check(
    "fix: edit=1 leaves the address once it has opened the editor; a card deleted there goes on with the review",
    /url\.searchParams\.delete\(EDIT_PARAM\);\s*window\.history\.replaceState\(/.test(detailPage) && /router\.replace\(from \? backToCards\(from, null, scope\) : "\/library"\)/.test(detailPage) && /backHref=\{from && backToCards\(from, idea\.id, scope\)\}/.test(detailPage)
  );
  const libPage = code(read("src/app/library/page.tsx"));
  check("library: one wave of reads, and up to three notes filed after the response", /Promise\.all\(\[loadFieldInsights\(userId, now\), loadNotes\(userId\), loadSearchExtras\(\), goalFieldIds\(userId\)\]\)/.test(libPage) && /goal: goals\.has\(f\.id\)/.test(libPage) && /after\(\(\) => sweepNotes\(getCurrentUserId\(\), \{ max: 3 \}\)\)/.test(libPage));

  // The copy.
  check("export: wordings that couldn't be read stop the copy, rather than leave them out of it unsaid", /await variantsOf\(rows\.map/.test(act) && !/loadVariants/.test(act) && /if \(!isMissingVariantTable\(err\)\) throw err;/.test(read("src/lib/idea-variants-server.ts")));
  const columns = Object.values(EXPORT_FIELDS).flat().join(" ");
  check("export: no column of customers, work boards, push subscriptions, embeddings, health or env", !/customer|board|deal|endpoint|p256dh|auth|embedding|heart|weight|env|secret|token/i.test(columns), columns);
  const exporter = act.slice(act.indexOf("async function ideaRows"));
  eq("export: reads only these tables", [...new Set([...exporter.matchAll(/prisma\.(\w+)\./g)].map((m) => m[1]))].sort(), ["idea", "locationCheckin", "roadmap", "taskSubtask", "taskTemplate"]);
  check("export: tasks of a work tab stay out", /where: \{ \.\.\.after, userId, boardId: null, kind \}/.test(exporter));
  eq("export: dates are ISO, decimals and bigints numbers, undefined null", toPlain({ a: new Date(NOW), b: { toNumber: () => 1.5 }, c: BigInt(3), d: [undefined], e: "x" }), { a: new Date(NOW).toISOString(), b: 1.5, c: 3, d: [null], e: "x" });
  const data: ExportData = {
    ideas: [
      { id: "i1", questionType: "SHORT", question: "What falls when rates rise?", answer: "Bond prices", corePremise: "The old coupon is worth less.", field: "Finance", domain: { name: "Bonds" }, enrichments: [{ payload: "Long bonds fall more.", createdAt: "2026-10-01T00:00:00.000Z" }], linkedIdeaIds: ["i2"] },
      { id: "i2", questionType: "SHORT", question: "Median?", answer: "Middle value", field: "Statistics", domain: { name: "Basics" }, enrichments: [] },
    ],
    notes: [{ id: "n1", title: "t", rawText: "idea: line one\nline two", note: null, createdAt: "2026-10-02T00:00:00.000Z" }],
    tasks: [{ id: "t1", title: "Pay rent", kind: "TASK", dueDay: "2026-10-05T00:00:00.000Z", completedAt: null, subtasks: [{ title: "Find the bill" }] }],
    goals: [{ id: "g1", title: "Read 12 books", kind: "GOAL", completedAt: "2026-10-03T00:00:00.000Z" }],
    roadmap: [],
    places: [{ id: "p1", placeName: "Cafe", day: "2026-10-04T00:00:00.000Z", food: 4, summary: "Good soup" }],
  };
  const json = JSON.parse(exportJson(data, new Date(NOW))) as { schemaVersion: number; exportedAt: string; counts: Record<string, number>; excluded: string[]; data: ExportData };
  eq("export: the data file's head", [json.schemaVersion, json.exportedAt, json.counts, json.excluded], [1, new Date(NOW).toISOString(), { ideas: 2, notes: 1, tasks: 1, goals: 1, roadmap: 0, places: 1 }, [...EXPORT_EXCLUDED]]);
  eq("export: ids and links are kept as they are", [json.data.ideas[0].id, json.data.ideas[0].linkedIdeaIds, EXPORT_SECTIONS.every((x) => Array.isArray(json.data[x]))], ["i1", ["i2"], true]);
  const md = exportMarkdown(data, new Date(NOW));
  const at = ["## Finance", "### Bonds", "What falls when rates rise?", "Bond prices", "Why: The old coupon", "Long bonds fall more.", "## Statistics", "# Notes (1)", "line one\n  line two", "# Goals (1)", "[x] Read 12 books", "# Tasks (1)", "[ ] Pay rent (due 2026-10-05)", "Find the bill", "# Places (1)", "Cafe", "food 4/5"].map((t) => md.indexOf(t));
  check("export: the readable file runs ideas by Field and Domain, notes, goals, tasks, places", at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), `${at.join()}\n${md}`);
  eq("export: the files are named by the day", exportFileNames("2026-12-27"), { markdown: "xtnl-2026-12-27.md", json: "xtnl-2026-12-27.json" });

  const health = code(read("src/app/api/health/route.ts"));
  check("health: answers only { ok }, 200 or 503, never cached, within 3 s, and gives no detail", /Response\.json\(\{ ok \}, \{ status: ok \? 200 : 503, headers: \{ "Cache-Control": "no-store" \} \}\)/.test(health) && (health.match(/Response\.json/g) ?? []).length === 1 && /LIMIT_MS = 3_000/.test(health) && /force-dynamic/.test(health) && !/console|message|err\b/.test(health));
  const err = code(read("src/app/error.tsx"));
  check("error: names a database outage only when the health route says so, and offers Capture", /The database can't be reached/.test(err) && /You can still record: tap Capture\./.test(err) && /body\.ok === false/.test(err) && /onClick=\{\(\) => openCapture\(\)\}/.test(err) && /This screen didn't load/.test(err) && !/writes on load/.test(err));
}

// ── Rendered (react-dom/server, the router's contexts stubbed; CSS imports stubbed: Node can't load CSS) ──
(Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
  m.exports = {};
};
/** What picking a suggested goal answers: the one server call these checks make. */
const PICK: { answer: { ok: true; value: null } | { ok: false; error: string } } = { answer: { ok: true, value: null } };
{
  const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const load = mod._load;
  mod._load = (request, ...rest) => {
    const real = load.call(mod, request, ...rest);
    return /app[\\/]actions[\\/]goals(\.ts)?$/.test(request) ? { ...(real as object), pickGoal: async () => PICK.answer } : real;
  };
}

async function rendered() {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const { SearchParamsContext } = await import("next/dist/shared/lib/hooks-client-context.shared-runtime");
  const { FieldSummaryView } = await import("../src/components/library/FieldSheet");
  const { IdeaRow } = await import("../src/components/library/IdeaRow");
  const { IdeaDetail } = await import("../src/components/library/IdeaDetail");
  const { FieldView } = await import("../src/components/library/FieldView");
  const { LibrarySearch, queryArrived, querySent, urlQueryOf } = await import("../src/components/library/LibrarySearch");
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const R = (el: ReturnType<typeof createElement>, qs = "") =>
    renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(SearchParamsContext.Provider, { value: new URLSearchParams(qs) as never }, el)));
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

  const inOrder = (hay: string, parts: string[]) => parts.every((p, i) => hay.indexOf(p) >= 0 && (i === 0 || hay.indexOf(p) > hay.indexOf(parts[i - 1])));

  const at = (id: string, level: number, dueAt: number, domainId = "d-prob", domainName = "Probability", cleanStreak = 0) =>
    idea({ id, level, dueAt, domainId, domainName, title: `Idea ${id}`, outlook: ideaOutlook({ level, dueDate: new Date(dueAt), graceEndsAt: null, cleanStreak, failedAttempts: 0 }, new Date(NOW)) });
  const nine = at("nine", 9, NOW + 12 * DAY + 3_600_000, "d-prob", "Probability", 1);
  const old5 = at("old5", 5, NOW - 8 * DAY);
  const m14 = at("m14", 14, NOW + 40 * DAY, "d-desc", "Descriptive");
  const summary = summarizeField(
    {
      id: "f-stat",
      name: "Statistics",
      level: 8,
      droppedFrom: 9,
      droppedAt: NOW - 2 * DAY,
      domains: [
        { id: "d-prob", name: "Probability", level: 5, totalPoints: 1300, ideas: [nine, old5] },
        { id: "d-desc", name: "Descriptive", level: 3, totalPoints: 500, ideas: [m14] },
        { id: "d-bayes", name: "Bayes", level: 5, totalPoints: 1300, ideas: [] },
      ],
    },
    {
      todayKey: TODAY,
      levelWeekAgo: 7,
      composition: { LOGIC: 40, STATISTIC: 30, MIND: 20, REASON: 10 },
      boss: { tier: 2, victories: 3, availability: { status: "ready" } },
      streak: { currentDays: 4, bestDays: 12, lastActiveKey: TODAY },
      quota: { added: 2, quota: 3 },
      maintained: false,
    }
  );

  const sum = text(renderToStaticMarkup(createElement(FieldSummaryView, { summary, now: NOW })));
  for (const want of [
    "L8",
    "Substantial · Formidable at L16",
    `${Math.round(summary.progress * 100)}% to L9 · +1 this week`,
    recallText(summary.health),
    `Fell from L9 on ${shortDate(NOW - 2 * DAY, NOW)}`,
    "1 fading",
    "Logic",
    "40%",
    "Ideas 3",
    "Mastered 1",
    "Best topic Bayes · L5",
    "Boss Tier 2 · 3 victories Ready to fight",
    "Streak 4 days · best 12",
    "This week 2 of 3 new ideas",
  ])
    check(`render: the Field summary says "${want}"`, sum.includes(want), sum);

  const row = R(createElement(IdeaRow, { idea: nine, now: NOW, onOpen: () => {}, showNeed: true }));
  check(
    "render: a row carries its due line, its level (spoken as the detail's line) and its need",
    text(row).includes("next in 12 days") && row.includes('<span class="sr-only">L9 · mastery at 12</span>') && text(row).includes("1 of 2 clean recalls"),
    row
  );
  const fadingRow = R(createElement(IdeaRow, { idea: old5, now: NOW, onOpen: () => {} }));
  check("render: a fading row says 'Fading', owed-toned, and the Library's row has no need line", /<span class="lib-st" data-tone="owed">Fading<\/span>/.test(fadingRow) && !text(fadingRow).includes("clean recall"), fadingRow);

  const detail = text(R(createElement(IdeaDetail, { idea: nine, now: NOW, history: null, variants: null })));
  for (const want of ["L9 · mastery at 12", "Next: L10 after 2 clean recalls · 1 of 2 done", "Due in 12 days", "Starts fading", "Loses L9 around"])
    check(`render: the idea detail says "${want}"`, detail.includes(want), detail);

  const unread = text(R(createElement(IdeaDetail, { idea: nine, now: NOW, history: "failed", variants: "failed" })));
  check("render: a history that didn't load says so, not that there were no reviews", unread.includes("Couldn't load its review history") && !unread.includes("No reviews recorded"), unread);

  const domains = [
    domainSectionOf({ id: "d-prob", name: "Probability", geminiNamed: false, level: 5, totalPoints: 1300, droppedFrom: null, droppedAt: null }, [nine, old5]),
    domainSectionOf({ id: "d-desc", name: "Descriptive", geminiNamed: false, level: 3, totalPoints: 500, droppedFrom: 4, droppedAt: NOW - DAY }, [m14]),
  ];
  const page = R(createElement(FieldView, { summary, domains, now: NOW }));
  const pageText = text(page);
  check("render: the Field page heads with the summary, then its chips with counts", page.includes('aria-label="Statistics at a glance"') && /aria-pressed="true">All<\/button>/.test(page) && /Fading<span class="num">1<\/span>/.test(page), page.slice(0, 400));
  check("render: the Field page lists Domains highest first, rows most urgent first", pageText.indexOf("Probability") < pageText.indexOf("Descriptive") && pageText.indexOf("Idea old5") < pageText.indexOf("Idea nine"), pageText);
  check("render: a Domain says its level, its way on, its memory and its drop", pageText.includes("L3 · 1 idea") && /\d+% to L4/.test(pageText) && pageText.includes(`Fell from L4 on ${shortDate(NOW - DAY, NOW)}`), pageText);
  check("render: a Topic with ideas due starts a review of just those; one with none due has no such button", (page.match(/href="\/review\?view=run&amp;domain=/g) ?? []).length === 1 && page.includes('href="/review?view=run&amp;domain=d-prob"') && pageText.includes("Review 1 due"), pageText);
  check("render: renaming and merging wait behind one quiet control each", (page.match(/>Edit topic<\/button>/g) ?? []).length === 2 && page.includes(">Rename field</button>") && !pageText.includes("Merge into") && !page.includes("<input"), pageText);
  check("render: Move is beside Edit, and its list waits for the tap", /Edit Move Archive/.test(detail) && !detail.includes("Move to"), detail);
  {
    const { TopicTools } = await import("../src/components/library/TopicTools");
    const tools = text(R(createElement(TopicTools, { topic: { id: "d-prob", name: "Probability" }, others: [{ id: "d-desc", name: "Descriptive" }], onDone() {} })));
    check("render: Edit topic opens its name and Merge into; the merge itself is asked only once a Topic is chosen", inOrder(tools, ["Topic name", "Save", "Merge into", "Descriptive"]) && !tools.includes("can't be undone"), tools);
    const src = code(read("src/components/library/TopicTools.tsx"));
    check("words: a merge says what moves, what goes, and that it can't be undone", /moves into \$\{target\.name\}, archived ones too, and \$\{topic\.name\} is removed\. This can't be undone\./.test(src) && src.includes("Keep both"));
  }
  const fadingPage = text(R(createElement(FieldView, { summary, domains, now: NOW }), "show=fading"));
  check("render: ?show=fading keeps only the fading ideas (and their Domains)", fadingPage.includes("Idea old5") && !fadingPage.includes("Idea nine") && !fadingPage.includes("Descriptive"), fadingPage);

  const notes: BrainNote[] = [
    { id: "n-q", text: "why do people decide worse on friday?", createdAt: NOW - 60_000 },
    { id: "n-s", text: "interest compounds every month\nand fees do too", createdAt: NOW - 2 * DAY },
    { id: "n-l", text: "https://example.com/a", createdAt: NOW - 3 * DAY },
    { id: "n-w", text: "Bonds fall when rates rise", createdAt: NOW - 4 * DAY },
  ];
  {
    const { NoteList } = await import("../src/components/library/NoteList");
    const { NotePage } = await import("../src/components/library/NotePage");
    const bare: BrainNote = { id: "n-x", text: "compound interest", createdAt: NOW - 60_000, needsAnswer: true };
    const row = text(R(createElement(NoteList, { notes: [bare], now: NOW })));
    const page = text(R(createElement(NotePage, { note: bare, now: NOW })));
    const calm = text(R(createElement(NoteList, { notes: [{ ...bare, text: "rates up, bonds down", needsAnswer: undefined }], now: NOW })));
    check(
      "note: a few words that only name something say 'Needs your answer' in the list and on the page; ones that say something become a card",
      [row, page].every((t) => t.includes("Needs your answer") && t.includes("Add an answer") && !t.includes("Edit as a card")) && calm.includes("Becomes a card by itself"),
      `${row} | ${page} | ${calm}`
    );
  }
  {
    const { readTyped, writeTyped } = await import("../src/components/goals/useTyped");
    const map = new Map<string, string>();
    const env = { storage: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } };
    const start = { goal: "", hoursPerWeek: "5" };
    writeTyped("g", { goal: "Run 10 km", hoursPerWeek: "5" }, start, env);
    eq("goals: what is typed is kept on the device, and only that", readTyped("g", env), { goal: "Run 10 km" });
    writeTyped("g", { goal: " ", hoursPerWeek: "5" }, start, env);
    eq("goals: … and gone once it says no more than the form began with", [readTyped("g", env), map.size], [null, 0]);
    map.set("g", "[1]");
    eq("goals: a malformed entry reads as nothing kept", [readTyped("g", env), readTyped("g", { storage: null })], [null, null]);
    const gl = [code(read("src/components/goals/GoalForm.tsx")), code(read("src/components/goals/GoalPage.tsx"))];
    check(
      "goals: an answer typed in the box stays there when it matches an option on the way ('Java' in 'JavaScript')",
      /value=\{l\.options\.includes\(answers\[i\]\) && !inBox\[l\.text\] \? "" : answers\[i\]\}/.test(gl[1]) && /onChange=\{\(e\) => answer\(l\.text, e\.target\.value, true\)\}/.test(gl[1]) && /onClick=\{\(\) => answer\(l\.text, o, false\)\}/.test(gl[1])
    );
    {
      const { GoalPage } = await import("../src/components/goals/GoalPage");
      const away = (hasCards: boolean) =>
        text(R(createElement(GoalPage, { usd: 0, day: null, main: null, goal: { id: "g1", goal: "Learn Rust", archived: true, phase: "READY", stages: [{ milestones: [{ key: "0.0", state: "now", hasCards }] }] } as never })));
      check(
        "goals: a goal put away says its cards are still in your reviews only when it has some",
        away(true).includes("This goal is put away. Its cards are still in your reviews.") && away(false).includes("This goal is put away.") && !away(false).includes("Its cards"),
        `${away(true)} | ${away(false)}`
      );
    }
    {
      const { GoalPage } = await import("../src/components/goals/GoalPage");
      const { GoalForm } = await import("../src/components/goals/GoalForm");
      const goal = (o: object) => ({ id: "g1", goal: "Learn Spanish", level: "", hoursPerWeek: 5, weeks: null, fieldName: "Spanish", phase: "CONFIRM", stages: [], planning: null, nextStage: null, busy: false, error: null, archived: false, finished: false, time: null, pace: null, size: { status: "OK", subject: "Spanish", lines: [], sizeHours: 20, mustDo: ["x"], execution: false, executionWhy: "", finishTask: "t", finishPass: "", assumed: [], family: "KNOW" }, ...o });
      const part = (g: object, name: string) => {
        const page = mountHooks(GoalPage as unknown as (p: object) => unknown, { goal: g, usd: 0 }, () => router);
        const el = elementOf(page.tree(), name)!;
        page.unmount();
        return mountHooks(el.type as (p: object) => unknown, { ...el.props, runner: { running: false, error: null, run: async () => null } }, () => router);
      };
      type Box = { value: string; onChange: (e: unknown) => void };
      const topic = (m: ReturnType<typeof part>) => elementWhere(m.tree(), (e) => e.props.id === "gl-topic")!.props as unknown as Box;
      await onDevice(() => {
        const a = part(goal({}), "Confirm");
        topic(a).onChange({ target: { value: "Languages for the trip" } });
        a.unmount();
        const same = part(goal({}), "Confirm");
        const changed = part(goal({ goal: "Bake sourdough bread", fieldName: "Baking" }), "Confirm");
        eq("goals: a topic typed for a goal comes back for that goal, and never for the one it is changed to", [topic(same).value, topic(changed).value], ["Languages for the trip", "Baking"]);
        same.unmount();
        changed.unmount();
      });
      const form = (initial: object) => mountHooks(GoalForm as unknown as (p: object) => unknown, { initial, keep: "xtnl:goal:g1:words", submitLabel: "Save", onSubmit: async () => null }, () => router);
      const words = (m: ReturnType<typeof form>) => [elementWhere(m.tree(), (e) => e.props.maxLength === GOAL_MAX), elementWhere(m.tree(), (e) => e.props.max === HOURS_MAX)].map((e) => e!.props as unknown as Box);
      const { GOAL_MAX, HOURS_MAX } = await import("../src/lib/goal-view");
      await onDevice(async (store) => {
        const was = { goal: "Become a data scientist", level: "", hoursPerWeek: "5", weeks: "" };
        const a = form(was);
        words(a)[1].onChange({ target: { value: "8" } });
        a.unmount();
        const b = form({ ...was, goal: "Write SQL queries that join tables" });
        eq("goals: a reworded form brings back only what was changed in it, over the goal as it is saved now", words(b).map((x) => x.value), ["Write SQL queries that join tables", "8"]);
        b.unmount();
        const ask = part(goal({ goal: was.goal, phase: "ASK", size: { status: "SPLIT", lines: [{ text: "Write SQL queries", options: [] }] } }), "Ask");
        const kept = store.has("xtnl:goal:g1:words");
        const pick = elementWhere(ask.tree(), (e) => e.props.className === "gl-row")!.props.onClick as () => void;
        PICK.answer = { ok: false, error: "No" };
        pick();
        await new Promise((done) => setTimeout(done, 0));
        const refused = store.has("xtnl:goal:g1:words");
        PICK.answer = { ok: true, value: null };
        pick();
        await new Promise((done) => setTimeout(done, 0));
        eq("goals: … and goes once a suggested goal is picked in its place, not when the pick failed", [kept, refused, store.has("xtnl:goal:g1:words")], [true, true, false]);
        ask.unmount();
      });
    }
    check("goals: cleared only once saved, or cancelled", /if \(said === null\) typed\.clear\(\);/.test(gl[0]) && /typed\.clear\(\);\s*onCancel\(\);/.test(gl[0]) && /if \(!\(await save\(work\)\)\) return;\s*typed\.clear\(\);/.test(gl[1]) && /if \(!ok\) return;\s*typed\.clear\(\);/.test(gl[1]));
  }
  await onDevice(() => {
    // The card's own sheet: an edit kept while the card changed elsewhere, then a change while the editor is open.
    const card = (o: object = {}) => ({ ...nine, questionType: "SHORT" as const, question: "Whta is pace?", answer: "time / distance", ...o });
    const open = (idea: LibraryIdea) => mountHooks(IdeaDetail as unknown as (p: object) => unknown, { idea, now: NOW, history: null, variants: [] }, () => router);
    const editor = (idea: LibraryIdea, shown: ReturnType<typeof open>) => {
      const el = elementOf(shown.tree(), "IdeaEditForm")!;
      return { m: mountHooks(el.type as (p: object) => unknown, { ...el.props, idea }, () => router), props: el.props };
    };
    const boxes = (m: { tree: () => unknown }) => [3, 3].map((rows, i) => elementWhere(m.tree(), (e) => e.type === "textarea" && e.props.rows === rows && (e.props["data-autofocus"] === true) === (i === 0))!.props as unknown as { value: string; onChange: (e: unknown) => void });
    const first = open(card());
    (elementWhere(first.tree(), (e) => e.props["data-focus"] === "idea-edit")!.props.onClick as () => void)();
    const a = editor(card(), first);
    boxes(a.m)[0].onChange({ target: { value: "What is pace?" } });
    a.m.unmount();
    first.unmount();
    const newer = card({ answer: "time / distance, in minutes per km" });
    const again = open(newer);
    const b = editor(newer, again);
    eq("edit: a kept edit comes back over the card as it is now: the typo fixed here, the answer corrected elsewhere", boxes(b.m).map((x) => x.value), ["What is pace?", "time / distance, in minutes per km"]);
    b.m.render({ ...b.props, idea: card({ answer: "minutes per km" }) });
    b.m.unmount();
    again.unmount();
    const last = open(card({ answer: "minutes per km" }));
    const c = editor(card({ answer: "minutes per km" }), last);
    eq("edit: … and so does one whose card changed while the editor was open", boxes(c.m).map((x) => x.value), ["What is pace?", "minutes per km"]);
    c.m.unmount();
    last.unmount();

    // "Fix this card": straight into the editor, and after Save the way back to the review.
    const words = (node: unknown): string => (Array.isArray(node) ? node.map(words).join("") : typeof node === "string" ? node : node && typeof node === "object" && "props" in node ? words((node as { props: { children?: unknown } }).props.children) : "");
    const fix = (idea: LibraryIdea) => mountHooks(IdeaDetail as unknown as (p: object) => unknown, { idea, now: NOW, history: null, variants: [], startEditing: true, backHref: "/now?card=nine" }, () => router);
    const back = (m: ReturnType<typeof fix>) => elementWhere(m.tree(), (e) => e.props["data-focus"] === "idea-back");
    const f = fix(card({ id: "fix-1" }));
    const form = elementOf(f.tree(), "IdeaEditForm");
    check("fix: the card opens in its editor", form !== null && form.props.kept === null);
    (form!.props.onSaved as (v: undefined) => void)(undefined);
    check("fix: once saved it says so and offers the cards again, and the editor stays shut", elementOf(f.tree(), "IdeaEditForm") === null && back(f)?.props.href === "/now?card=nine" && words(f.tree()).includes("Saved. Level, due date and history are unchanged."), words(f.tree()));
    f.unmount();
    const drawn = fix(card({ id: "fix-2", questionType: "DIAGRAM" as const }));
    check("fix: a diagram opens as it always did", elementOf(drawn.tree(), "IdeaEditForm") === null && back(drawn) === null);
    drawn.unmount();
    // An edit this device kept comes first: the editor must not open over it.
    const typedIn = open(card({ id: "fix-3" }));
    (elementWhere(typedIn.tree(), (e) => e.props["data-focus"] === "idea-edit")!.props.onClick as () => void)();
    const half = editor(card({ id: "fix-3" }), typedIn);
    boxes(half.m)[0].onChange({ target: { value: "What is pace?" } });
    half.m.unmount();
    typedIn.unmount();
    const resumed = fix(card({ id: "fix-3" }));
    const kept = elementOf(resumed.tree(), "IdeaEditForm")?.props.kept as { state: { shortQuestion: string } } | null;
    eq("fix: an unsaved edit of that card comes back in it", kept?.state.shortQuestion, "What is pace?");
    resumed.unmount();
  });
  const missed = text(R(createElement(IdeaDetail, { idea: { ...nine, failedAttempts: 1 }, now: NOW, history: null, variants: null })));
  check("strike: said as what clears it, since a right retry leaves it in place", missed.includes("1 strike, cleared by a clean recall") && !missed.includes("since the last recall"), missed);
  const props = {
    ideas: [nine, old5, m14],
    notes,
    fields: [{ id: "f-stat", name: "Statistics", level: 8, domains: [{ id: "d-prob", name: "Probability", level: 5 }, { id: "d-desc", name: "Descriptive", level: 3 }] }],
    summaries: [summary],
    allTags: [],
    now: NOW,
  };
  const home = R(createElement(LibrarySearch, props));
  const homeText = text(home);
  check("home: search, what is due with Start, Recent, Fields, then the ways into the list", inOrder(homeText, ["Search everything", "due today", "Start", "Recent", "Fields Statistics", "All ideas", "Filters"]), homeText);
  check("home: Start opens the run; the count is this life day's", /href="\/review\?view=run"/.test(home) && homeText.includes("1 due today"), homeText);
  check("home: nothing lists every idea, and no suggestion shows before one is found", !home.includes("lib-dom-h") && !homeText.includes("Connected?"), homeText);
  check("home: a Field says how many are due, how many it holds, and its level", homeText.includes("Statistics 1 due 3 ideas L8"), homeText);
  check("home: the chips carry their counts (Fading 1)", /Fading<span class="num">1<\/span>/.test(home), homeText);
  check(
    "home: a question waits for its answer, a statement for one tap; a link asks for nothing",
    homeText.includes("1 question needs an answer") && (home.match(/href="\/library\/n-q"/g) ?? []).length === 1 && /href="\/add\?draft=n-q"/.test(home) && (homeText.match(/Add an answer/g) ?? []).length === 1 && (homeText.match(/Make a card/g) ?? []).length === 2 && home.includes('href="/library/n-q"'),
    homeText
  );
  {
    const asked: BrainNote[] = [
      ...Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, text: `Bonds fall when rates rise ${i}`, createdAt: NOW - i * 60_000 })),
      { id: "q2", text: "compound interest", createdAt: NOW - 3 * DAY, needsAnswer: true },
      { id: "q1", text: "why do people decide worse on friday?", createdAt: NOW - 9 * DAY },
    ];
    eq("answers: the notes that wait for one, the oldest first", answersWanted([...notes, ...asked]).map((n) => n.id), ["q1", "q2", "n-q"]);
    const page = R(createElement(LibrarySearch, { ...props, notes: asked }));
    check(
      "answers: newer saves never push a question out of sight: the count, the oldest and its button stand above Recent",
      inOrder(text(page), ["2 questions need an answer", "why do people decide worse on friday?", "Add an answer", "Recent"]) && page.includes('href="/add?draft=q1"') && !page.includes('href="/add?draft=q2"'),
      text(page)
    );
    const all = text(R(createElement(LibrarySearch, { ...props, notes: asked }), "view=notes"));
    check("answers: the whole list of notes starts with them", inOrder(all, ["9 notes", "why do people decide worse on friday?", "compound interest", "Bonds fall when rates rise 0"]), all);
    const none = text(R(createElement(LibrarySearch, { ...props, notes: [notes[1]] })));
    check("answers: with none waiting nothing is said; a statement that hasn't filed yet is not one", !none.includes("need an answer") && !none.includes("needs an answer"), none);
    const now = text(R(createElement(LibrarySearch, { ...props, ideas: [], notes: [{ id: "s", text: "Bonds fall when rates rise", createdAt: NOW - 1000 }] })));
    check("recent: a statement kept a moment ago can be a card at once", inOrder(now, ["Recent", "Bonds fall when rates rise", "just now", "Make a card"]), now);
  }
  const quiet = text(R(createElement(LibrarySearch, { ...props, ideas: [nine], notes: [] })));
  check("home: with nothing due, one quiet line and no Start", quiet.includes(`Nothing due. Next: ${nextDayWords(nine.dueAt, NOW)}`) && !quiet.includes("Start"), quiet);
  const blank = text(R(createElement(LibrarySearch, { ...props, ideas: [], notes: [], fields: [], summaries: [] })));
  check("home: empty, it is the search, why one sentence is worth it, and one button to the first card", blank.trim() === "Search everything Remember one thing Write one sentence, and it comes back just before you'd forget it. Write your first card", blank);
  check("home: empty, the button writes a card and nothing asks for a field first", /class="[^"]*btn-primary[^"]*" href="\/add"/.test(R(createElement(LibrarySearch, { ...props, ideas: [], notes: [], fields: [], summaries: [] }))) && !/field|due/i.test(blank) && !homeText.includes("Write your first card"), blank);
  {
    const many: LibraryField[] = [...props.fields, ...["Empty one", "Empty two", "The goal"].map((name, i) => ({ id: `e${i}`, name, level: 1, domains: [], goal: name === "The goal" }))];
    const listed = (fields: LibraryField[], qs = "") => text(R(createElement(LibrarySearch, { ...props, fields }), qs));
    const crowd = listed(many);
    check("fields: one that holds no idea waits behind 'All 4 fields', unless a goal owns it", crowd.includes("The goal 0 ideas") && !crowd.includes("Empty one") && !crowd.includes("Empty two") && crowd.includes("All 4 fields"), crowd);
    const few = listed(many.slice(0, 3));
    check("fields: with 3 or fewer, all of them are listed", few.includes("Empty one 0 ideas") && few.includes("Empty two 0 ideas") && !few.includes("All 3 fields"), few);
    check("fields: a level is said once it has risen; L1 is where every Field starts", crowd.includes("Statistics 1 due 3 ideas L8") && !/\bL1\b/.test(crowd), crowd);
    check("home: a list with nothing in it is no chip there; the list keeps them all", !homeText.includes("Struggling") && listed(props.fields, "view=all").includes("Struggling"), homeText);
    check("home: one collection alone is every idea again, so it is not listed", !homeText.includes("Collections"), homeText);
    const src = code(read("src/components/library/FieldSheet.tsx"));
    check("the weekly ask: a Field that owes none says when one starts to (the Monday after, so 12 cards written this week are no contradiction), by the judge's own number", quotaText(null, false) === "None asked for" && src.includes(`From the Monday after it reaches ${/QUOTA_MIN_CARDS = (\d+);/.exec(code(read("src/lib/field-quota.ts")))?.[1]} cards, a field asks for a few new ideas a week. One made for a goal never does.`));
  }

  {
    const { SplitIdea } = await import("../src/components/SplitIdea");
    const { AddIdeaForm } = await import("../src/components/AddIdeaForm");
    const { WorkspaceView } = await import("../src/components/workspace/WorkspaceView");
    const { StreakProvider } = await import("../src/components/StreakProvider");
    const { IdeasLead } = await import("../src/app/review/IdeasLead");
    const forms = (["none", "one"] as const).map((n) => {
      const fields = n === "none" ? [] : props.fields;
      return [createElement(SplitIdea, { fields, vocabulary: null, day: TODAY } as never), createElement(AddIdeaForm, { fields, vocabulary: null, day: TODAY } as never)].map((el) => R(el));
    });
    check("/add with no Field: both forms are there to type in, say the card goes to General, and offer no empty list to choose from", forms[0].every((h) => /<textarea/.test(h) && text(h).includes("Your first cards go to a field called General.") && !/>\s*Topic\s*</.test(h) && !/create a field/i.test(h)), forms[0].map(text).join(" || "));
    const sad = [createElement(SplitIdea, { fields: props.fields, vocabulary: null, day: TODAY, noteText: "I want to die. Nothing helps." } as never), createElement(AddIdeaForm, { fields: props.fields, vocabulary: null, day: TODAY, initialQuestion: "I want to die", initialAnswer: "x" } as never)].map((el) => R(el));
    check("/add with words about wanting to die: people to talk to in both forms, the words still there, and no save that a key can press", sad.every((h) => inOrder(text(h), ["You don't have to sort it alone.", "Lifeline 13 11 14", "000 in an emergency", "A GP can help too", "Nothing is saved or sent. Your words stay here."]) && h.includes("I want to die") && !/type="submit"|btn-primary/.test(h)) && !forms.flat().some((h) => h.includes("Lifeline")), sad.map(text).join(" || "));
    check("…only a tap makes it a card: no card is shown in one form, and the other's button says what it does", text(sad[0]).includes("Make cards of it") && !/Save \d card/.test(text(sad[0])) && text(sad[1]).includes("Make it a card"));
    check("/add with a Field: the lists are there, and General is not mentioned", forms[1].every((h) => />\s*Topic\s*</.test(h) && !h.includes("called General")), forms[1].map(text).join(" || "));

    const boss = (fieldId: string, status: "ready" | "insufficient_material") => ({ fieldId, fieldName: fieldId, fieldLevel: 5, tier: 1, victories: 0, archetype: { name: `The ${fieldId} one` }, batchSize: 9, requiredAccuracy: 0.7, needCorrect: 7, masteryReward: 20, dueCount: 9, availability: status === "ready" ? { status } : { status, have: 1, need: 9 }, pendingBoon: null });
    const due = { id: "c1", level: 2, questionType: "SHORT", question: "Q?", preview: "Q?", prompt: null, domainName: "D", domainId: "d", fieldName: "Finance", lastSeenDay: null, overdue: false, overdueDays: 0, label: null };
    const review = (over: object) =>
      text(R(createElement(StreakProvider, null, createElement(WorkspaceView, { fields: [], retries: [], recall: null, totalDue: 0, bosses: [], upcoming: null, scheduledCount: 0, quest: { done: 0, target: 0 }, loadedAt: NOW, today: TODAY, dayKept: false, dayStreak: 0, loadoutStrip: null, effects: { lines: [], boons: [], penalties: [] }, recent: [], ...over } as never))));
    const asleep = [boss("far", "insufficient_material"), boss("off", "insufficient_material")];
    const empty = review({ bosses: asleep });
    check("review: with no card at all it is the same invitation, and nothing else", empty.trim() === "Remember one thing Write one sentence, and it comes back just before you'd forget it. Write your first card", empty);
    const one = { fields: [{ id: "f", name: "Finance", cards: [due] }], totalDue: 1 };
    const cards = review({ ...one, bosses: asleep });
    check("review: what is ready leads, then what a right answer is worth and what one answer does today", inOrder(cards, ["1 ready", "Start", "Each right answer earns points, and that card waits longer before it comes back. One answer starts a day streak."]), cards);
    check("review: a streak is kept by one answer; a day already kept says nothing of it", review({ ...one, dayStreak: 4 }).includes("One answer keeps your 4 day streak.") && !review({ ...one, dayStreak: 4, dayKept: true }).includes("day streak"));
    check("review: encounters that can't be met yet are not named; one that can is", !/encounter/i.test(cards) && inOrder(review({ ...one, bosses: [...asleep, boss("near", "ready")] }), ["Encounters", "The near one", "Face it"]) && !review({ ...one, bosses: [...asleep, boss("near", "ready")] }).includes("not ready yet"), cards);
    const rested = review({ scheduledCount: 3, upcoming: { days: 1, count: 3 } });
    check("review: with nothing due it says when the next cards come, and promises no pay", rested.includes("Next: 3 tomorrow") && !rested.includes("Each right answer") && !rested.includes("Remember one thing"), rested);
    check("review: with no goal, no quest and no encounter ready the lead says nothing", R(createElement(IdeasLead, { quests: null, aimLine: null, bossesReady: [] })) === "");
  }

  const lib = R(createElement(LibrarySearch, props), "view=all");
  const libText = text(lib);
  check(
    "list: rows group under foldable Domain headers with the Domain's level, and Back leads home",
    (lib.match(/class="lib-dom-h" aria-expanded="true"/g) ?? []).length === 2 && libText.includes("Probability L5 · 2 ideas") && libText.includes("Descriptive L3 · 1 idea") && lib.includes('aria-label="Back to Brain"'),
    libText
  );
  check("list: a Field's header says its level", libText.includes("Statistics L8 · 3 ideas"), libText);
  check("list: grouping by collection is one tap, on the list only", /aria-pressed="false">By collection<\/button>/.test(lib) && !homeText.includes("By collection"), libText);
  const cols = [nine, old5, { ...m14, collectionLabel: "PROPOSAL" as const }];
  const byCol = R(createElement(LibrarySearch, { ...props, ideas: cols }), "view=all&by=collection");
  const book = collectionsOf(cols).get("BOOK")!;
  check(
    "list: by collection, each with its level, how many ideas, how likely recalled, and its rows; an empty one is left out",
    inOrder(text(byCol), [`Book L${book.level} · 2 ideas`, recallText(book), "Idea old5", "Idea nine", "Proposal L", "Idea m14"]) && !text(byCol).includes("Actionable") && !byCol.includes("lib-dom-h") && /aria-pressed="true">By collection<\/button>/.test(byCol),
    text(byCol)
  );
  check("list: by collection, a filter narrows the rows and says so", text(R(createElement(LibrarySearch, { ...props, ideas: cols }), "show=fading&by=collection")).includes(`Book L${book.level} · 1 of 2 ideas`));
  check("list: a status (the bell's /library?show=fading) opens the list, not the home", !text(R(createElement(LibrarySearch, props), "show=fading")).includes("Recent"));
  const noteView = text(R(createElement(LibrarySearch, props), "view=notes"));
  check("notes: ?view=notes lists every note with what happens to it next", ["4 notes", "Open question · needs your answer", "A link · kept, not reviewed", NOTE_FILING_LIVE ? "Becomes a card by itself" : "Kept. Make a card when you like"].every((w) => noteView.includes(w)), noteView);

  // The box and the URL, as LibrarySearch runs them: `send` writes the box's words, `land` is the URL reading back, one render or more later.
  const box = (start = "") => {
    let sync = { seen: start, sent: [] as readonly string[] };
    let q = start;
    return {
      type: (s: string) => (q = s),
      /** The words that would go to the URL now, or null when it already says them. */
      send: () => {
        const u = urlQueryOf(q);
        if (u === sync.seen) return null;
        sync = querySent(sync, q);
        return u;
      },
      land: (urlQ: string) => {
        if (urlQ === sync.seen) return q;
        const next = queryArrived(sync, urlQ);
        sync = next.sync;
        if (next.fill) q = urlQ;
        return q;
      },
    };
  };
  {
    const b = box();
    b.type("dna ");
    const sent = b.send();
    check("search box: a trailing space stays while the URL says the trimmed query, and is not sent again", sent === "dna" && b.land("dna") === "dna " && b.send() === null);
    b.type("dna helicase");
    check("search box: so the next word is a word of its own", b.send() === "dna helicase" && b.land("dna helicase") === "dna helicase");
    check("search box: Back and Forward still fill it", b.land("dna") === "dna" && b.land("dna helicase") === "dna helicase" && b.land("") === "");
  }
  {
    const b = box();
    b.type("ma");
    b.send();
    b.type("mat");
    check("search box: a letter typed while the URL updates is kept", b.land("ma") === "mat");
    b.send();
    b.type("math");
    b.send();
    check("search box: two updates in flight, landing one by one or only the last", b.land("mat") === "math" && b.land("math") === "math" && b.land("ma") === "ma");
    b.type("max");
    b.send();
    b.type("maxi");
    b.send();
    check("search box: a skipped update leaves nothing behind (Back to it fills the box)", b.land("maxi") === "maxi" && b.land("max") === "max");
  }
  const searchSrc = code(read("src/components/library/LibrarySearch.tsx"));
  check(
    "search box: the page runs those rules: no write when the URL says it already, every write of its own words is known, only a foreign query fills the box",
    /if \(urlQueryOf\(q\) === filters\.q\) return;\s*const t = window\.setTimeout\(\(\) => write\(\{ \.\.\.filters, q \}\), 220\);/.test(searchSrc) &&
      /if \(next\.q === q\) setSync\(\(s\) => querySent\(s, q\)\);/.test(searchSrc) &&
      /const next = queryArrived\(sync, filters\.q\);\s*setSync\(next\.sync\);\s*if \(next\.fill\) setQ\(filters\.q\);/.test(searchSrc) &&
      (searchSrc.match(/setQ\(/g) ?? []).length === 2
  );
  check("search box: opening an idea sends unsent words first, so Back returns to the search", /function openDetail\(id: string\) \{\s*if \(urlQueryOf\(q\) !== filters\.q\) write\(effective\);\s*window\.history\.pushState/.test(searchSrc));

  const found = R(createElement(LibrarySearch, props), "q=median%20idea");
  const foundText = text(found);
  check("search: a query shows one flat list, Best matches, and no Domain groups", foundText.includes("Best matches") && !found.includes("lib-dom-h") && (found.match(/class="lib-idea"/g) ?? []).length === 3, foundText);
  check("search: a word outside the headline is shown where it was found, marked", found.includes("<mark>median</mark>"), found.slice(0, 1500));
  const both = text(R(createElement(LibrarySearch, props), "q=RATES%20bonds"));
  check("search: matching notes come first, and tasks and places are asked for", both.includes("Notes · 1") && both.includes("Bonds fall when rates rise") && both.includes("Searching tasks and places…"), both);
  const nearly = text(R(createElement(LibrarySearch, props), "q=bonds%20falling"));
  check("search: a close match is said to be one, above the results", inOrder(nearly, ["No idea or note has exactly “bonds falling”. Close matches:", "Notes · 1", "Bonds fall when rates rise"]) && !nearly.includes("No ideas or notes match"), nearly);
  const partly = text(R(createElement(LibrarySearch, props), "q=median%20yields"));
  check("search: … and so are results with only some of the words, which are not called the best", inOrder(partly, ["No idea or note has exactly “median yields”. Matches some of your words:", "Ideas"]) && !partly.includes("Best matches"), partly);
  const nowhere = text(R(createElement(LibrarySearch, props), "q=zebra"));
  check("search: nothing close either, and it says nothing matches", nowhere.includes("No ideas or notes match.") && !nowhere.includes("No exact match") && !nowhere.includes("has exactly"), nowhere);
  const facet = text(R(createElement(LibrarySearch, props), "q=bonds&type=CLOZE"));
  check("search: a filter leaves notes, tasks and places out, and can be cleared", !facet.includes("Notes ·") && !facet.includes("Searching tasks") && facet.includes("Clear filters"), facet);
  const hidden = text(R(createElement(LibrarySearch, props), "q=median%20yields&type=SHORT"));
  check("search: behind a filter a loose match denies nothing the filter hides, and the filters can be cleared", inOrder(hidden, ["No exact match with these filters. Matches some of your words:", "Clear filters", "Ideas"]) && !hidden.includes("has exactly"), hidden);

  // An idea's thread: each part hides when it is empty; a linked row offers Unlink, a related one Link.
  const { IdeaThreadView } = await import("../src/components/library/IdeaThread");
  const thread = (over: object) =>
    R(createElement(IdeaThreadView, { data: { notes: [], linked: [], related: [], ...over }, now: NOW, isLinked: (_: string, stored: boolean) => stored, onToggle: () => {} }));
  eq("thread: nothing connected draws nothing", thread({}), "");
  const some = text(thread({ related: [{ id: "r", title: "Variance", similarity: 0.7 }] }));
  check("thread: only the parts that hold something show", some.includes("Related") && some.includes("Link") && !some.includes("Linked") && !some.includes("You also noted"), some);
  const full = thread({ notes: [{ id: "x", text: "line one\nline two", at: new Date(NOW - DAY).toISOString() }], linked: [{ id: "l", title: "Mode" }] });
  check("thread: a note keeps its words and date; a link leads to its idea and can be taken off", text(full).includes("You also noted") && full.includes("line one\nline two") && full.includes('href="/library/l"') && full.includes("Unlink"), full);

  const { ConnectionView } = await import("../src/components/library/BrainHome");
  const pair = { a: { id: "a", title: "Bond prices fall when rates rise" }, b: { id: "b", title: "Long leases are worth less at a higher rate" } };
  const ask = text(R(createElement(ConnectionView, { pair, state: "ask", error: null, onLink() {}, onUndo() {}, onNo() {} })));
  check("connected: two ideas, Link them, Not related", inOrder(ask, ["Connected?", pair.a.title, pair.b.title, "Link them", "Not related"]), ask);

  const archived = text(R(createElement(IdeaDetail, { idea: { ...nine, isArchived: true }, now: NOW, history: null, variants: null })));
  check("archive: an archived idea offers Bring back; a live one Archive", archived.includes("Bring back") && detail.includes("Archive") && !detail.includes("Bring back"), archived);

  const { NotePage } = await import("../src/components/library/NotePage");
  const long = "First line.\n" + "A long thought. ".repeat(180);
  const page2 = R(createElement(NotePage, { note: { id: "n1", text: long, createdAt: NOW - DAY }, now: NOW }));
  check("note page: the whole text, its date, Make a card, Edit as a card, and Let go", page2.includes(long.trim().slice(0, 2000)) && ["Kept ", "Make a card", "Edit as a card", "Let go"].every((w) => text(page2).includes(w)) && page2.includes("data-long"), text(page2).slice(0, 300));
  const q = text(R(createElement(NotePage, { note: notes[0], now: NOW })));
  check("note page: a question offers one way to answer it", q.includes("Add an answer") && !q.includes("Edit as a card") && !q.includes("Make a card"), q);
}

rendered()
  .catch((e: unknown) => check("render: the Library's views rendered", false, e instanceof Error ? (e.stack ?? e.message) : String(e)))
  .finally(() => {
    console.log(`\nlibrary-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
