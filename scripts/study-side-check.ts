/**
 * Pure checks for the study side and Settings (redesign L5): the Library's
 * URL filters and matching, the due line, the field tile's material stripe,
 * the history strip, the cloze edit template, the capacity helpers, and
 * source guards on the lane's pages (routes, loading skeletons, titles, the
 * /taxonomy redirect, Settings › Data, the ledger write, the celebrations,
 * the 12 px floor, no legacy colour aliases, no randomness), the resets'
 * phrase gate, and the lane's class names against Tailwind's utilities (the
 * project's own globals.css, compiled in memory); and the review page's
 * answers that must not be lost (a lost reply, Back, a waiting "Not yet") and
 * its calm layout. No DB, no browser.
 *
 * Run: npx tsx scripts/study-side-check.ts
 */
import "./_no-model";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import Module from "node:module";
import { join, relative } from "node:path";
import { EMPTY_OUTBOX, landedOf, outboxReduce } from "../src/components/workspace/grade-outbox";
import { afterRecorded, encounterTallyOf, type Mark, type RunCard } from "../src/components/workspace/review-model";
import { addSeen, dropSeen, leaveToRetry, retryOn, seenOn } from "../src/components/workspace/seen-today";
import {
  EDITABLE_TYPES,
  EMPTY_FILTERS,
  LEVEL_FILTER_MAX,
  TIER_MATERIAL,
  clozeTemplate,
  dueLabel,
  dueSentence,
  facetCount,
  filtersToParams,
  historyOf,
  historySummary,
  isUnfiltered,
  levelText,
  matchesFilters,
  outcomeOf,
  parseFilters,
  searchText,
  statusCounts,
  tierMaterial,
  toggle,
  type LibraryFilters,
  type LibraryIdea,
} from "../src/components/library/library-model";
import {
  CAPACITY_PRESETS,
  clampCapacity,
  confirmsPhrase,
  formatCapacity,
  normalizeWeekdays,
  resetSpecOf,
  restWeekdaysLabel,
} from "../src/components/settings/settings-model";
import { RESET_SCOPES, RESET_SCOPE_ORDER } from "../src/lib/reset-scopes";
import { FIELD_TIERS } from "../src/lib/field-tier";
import { QUESTION_TYPES, encodeIdeaContent, parseCloze } from "../src/lib/idea-payload";
import { MASTERY_LEVEL, MAX_LEVEL } from "../src/lib/xp";
import { ideaOutlook } from "../src/lib/forgetting";
import { parseReviewDetail } from "../src/lib/roadmap-types";
import { reviewMarkOf } from "../src/lib/review-facts";
import { matchesWords, rankOf, wordsOf } from "../src/lib/brain-search";
import { PROFILE, activeSub, isProfilePath, sectionOf, titleFor } from "../src/components/shell/nav";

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

// ── Fixtures ────────────────────────────────────────────────────────────────
const NOW = Date.UTC(2026, 9, 1, 2, 0, 0); // 1 Oct 2026 12:00 in Sydney
const DAY = 86_400_000;
/** A row as the page builds it: its outlook (forgetting.ts ideaOutlook) read at NOW from its own level and due date. */
function idea(over: Partial<LibraryIdea>): LibraryIdea {
  const row: Omit<LibraryIdea, "outlook"> & { outlook?: LibraryIdea["outlook"] } = {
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
    domainId: "d-desc",
    domainName: "Descriptive",
    title: null,
    corePremise: null,
    tags: [],
    linkedCount: 0,
    difficulty: 40,
    dueAt: NOW + 5 * DAY,
    failedAttempts: 0,
    createdAt: NOW - 90 * DAY,
    ...over,
  };
  return {
    ...row,
    outlook:
      row.outlook ??
      ideaOutlook({ level: row.level, dueDate: new Date(row.dueAt), graceEndsAt: null, cleanStreak: 0, failedAttempts: row.failedAttempts }, new Date(NOW)),
  };
}
const A = idea({ id: "a", title: "Mode vs median under skew", tags: ["skew"], dueAt: NOW - 1000 });
const B = idea({ id: "b", fieldId: "f-econ", fieldName: "Economics", domainId: "d-macro", domainName: "Macro", questionType: "CLOZE", tags: ["rates"] });
const C = idea({ id: "c", level: MASTERY_LEVEL, collectionLabel: "PROPOSAL", difficulty: 0 });
const D = idea({ id: "d", failedAttempts: 2, domainId: "d-prob", domainName: "Probability", difficulty: 90 });
const E = idea({ id: "e", isArchived: true, dueAt: NOW - DAY });
const ALL = [A, B, C, D, E];
const run = (f: Partial<LibraryFilters>) =>
  ALL.filter((i) => matchesFilters(i, { ...EMPTY_FILTERS, ...f }, NOW)).map((i) => i.id);

// ── URL filters ─────────────────────────────────────────────────────────────
eq("filters: empty URL → the defaults", parseFilters(new URLSearchParams("")), { ...EMPTY_FILTERS });
eq("filters: defaults write an empty query", filtersToParams({ ...EMPTY_FILTERS }).toString(), "");
{
  const f: LibraryFilters = {
    q: "median",
    status: "due",
    fields: ["f-stat", "f-econ"],
    domains: ["d-desc"],
    tags: ["skew"],
    types: ["SHORT", "CLOZE"],
    cols: ["BOOK"],
    bands: ["STANDARD"],
    minLevel: 2,
    maxLevel: 9,
  };
  const qs = filtersToParams(f, { idea: "a" }).toString();
  eq("filters: round trip through the URL", parseFilters(new URLSearchParams(qs)), f);
  check("filters: the open idea rides along as ?idea", new URLSearchParams(qs).get("idea") === "a", qs);
  eq("filters: same filters, same URL (stable order)", filtersToParams(f).toString(), filtersToParams({ ...f }).toString());
}
eq(
  "filters: unknown values are dropped, never thrown",
  parseFilters(new URLSearchParams("show=nope&type=ESSAY&type=SHORT&col=BOOK&col=zzz&band=HARD&lv=x-y")),
  { ...EMPTY_FILTERS, types: ["SHORT"], cols: ["BOOK"] }
);
eq("filters: level range is clamped and ordered", [parseFilters(new URLSearchParams("lv=9-2")).minLevel, parseFilters(new URLSearchParams("lv=9-2")).maxLevel], [2, 9]);
eq("filters: level range clamps to 1..MAX_LEVEL (20)", [parseFilters(new URLSearchParams("lv=0-99")).minLevel, parseFilters(new URLSearchParams("lv=0-99")).maxLevel], [1, MAX_LEVEL]);
// Roadmap lane 0 (roadmap.md question 8, F16 seam 20): the Library lists the post-mastery levels 13–20.
check("filters: the level filter's top is MAX_LEVEL (20), the default range 1–20", LEVEL_FILTER_MAX === MAX_LEVEL && MAX_LEVEL === 20 && EMPTY_FILTERS.minLevel === 1 && EMPTY_FILTERS.maxLevel === 20);
eq("filters: lv=13-20 survives the URL (was clamped to 12)", [parseFilters(new URLSearchParams("lv=13-20")).minLevel, parseFilters(new URLSearchParams("lv=13-20")).maxLevel], [13, 20]);
eq("filters: a range that ends at 12 now writes its lv (12 < 20 narrows)", filtersToParams({ ...EMPTY_FILTERS, maxLevel: MASTERY_LEVEL }).toString(), `lv=1-${MASTERY_LEVEL}`);
{
  const L15 = idea({ id: "l15", level: 15 });
  const L20 = idea({ id: "l20", level: MAX_LEVEL });
  const listed = [L15, L20, A].filter((i) => matchesFilters(i, { ...EMPTY_FILTERS }, NOW)).map((i) => i.id);
  eq("library: a level-15 and a level-20 card are listed under the default filter", listed, ["l15", "l20", "a"]);
  eq("library: lv=13-20 lists the post-mastery cards only", [L15, L20, A].filter((i) => matchesFilters(i, parseFilters(new URLSearchParams("lv=13-20")), NOW)).map((i) => i.id), ["l15", "l20"]);
  check("library: a level-15 card is Mastered (level ≥ 12) and counts in the chip", run({ status: "mastered" }).includes("c") && statusCounts([L15], NOW).mastered === 1);
}
eq("filters: repeated values are de-duplicated", parseFilters(new URLSearchParams("tag=a&tag=a&tag=b")).tags, ["a", "b"]);
eq("filters: a record (Next searchParams) parses like URLSearchParams", parseFilters({ field: ["x", "y"], show: "mastered" }).fields, ["x", "y"]);
eq("filters: facetCount counts families' values, not q or status", facetCount({ ...EMPTY_FILTERS, q: "x", status: "due", tags: ["a", "b"], minLevel: 3 }), 3);
check("filters: isUnfiltered only for the defaults", isUnfiltered({ ...EMPTY_FILTERS }) && !isUnfiltered({ ...EMPTY_FILTERS, q: " x " }));
eq("filters: toggle adds then removes", [toggle(["a"], "b"), toggle(["a", "b"], "a")], [["a", "b"], ["b"]]);

// ── Matching: OR inside a family, AND across ────────────────────────────────
eq("match: All hides archived", run({}), ["a", "b", "c", "d"]);
eq("match: Archived shows only archived", run({ status: "archived" }), ["e"]);
eq("match: Due = due at or before now, not archived", run({ status: "due" }), ["a"]);
eq("match: Mastered = level ≥ MASTERY_LEVEL", run({ status: "mastered" }), ["c"]);
eq("match: Struggling = a strike since the last recall", run({ status: "struggling" }), ["d"]);
eq("match: two fields OR together", run({ fields: ["f-stat", "f-econ"] }), ["a", "b", "c", "d"]);
eq("match: field AND domain", run({ fields: ["f-stat"], domains: ["d-prob"] }), ["d"]);
eq("match: tag", run({ tags: ["rates", "skew"] }), ["a", "b"]);
eq("match: type", run({ types: ["CLOZE"] }), ["b"]);
eq("match: collection", run({ cols: ["PROPOSAL"] }), ["c"]);
eq("match: a difficulty band drops unscored ideas (difficulty 0)", run({ bands: ["STANDARD", "INTRO"] }).includes("c"), false);
eq("match: level range", run({ minLevel: 4 }), ["c"]);
eq("match: search reads the title, case-insensitively", run({ q: "SKEW" }), ["a"]);
eq("match: search reads domain names", run({ q: "macro" }), ["b"]);
check("match: searchText is lower-cased", searchText(A) === searchText(A).toLowerCase());
{
  // The search that forgives: every word, any order, accents and spacing aside.
  const dna = idea({ id: "dna", question: "What does DNA helicase do?", answer: "The enzyme unwinds the helix" });
  const rate = idea({ id: "rate", question: "Lãi suất tăng thì giá trái phiếu ra sao?", answer: "Giảm", extra: "Ghi chú: phiếu dài hạn giảm nhiều hơn" });
  const finds = (row: LibraryIdea, q: string) => matchesFilters(row, { ...EMPTY_FILTERS, q }, NOW);
  eq(
    "match: words in any order, a word of the answer, a double space, edge punctuation, no accents, decomposed accents",
    [finds(dna, "dna helicase"), finds(dna, "helicase dna"), finds(dna, "dna enzyme"), finds(dna, "dna   helicase"), finds(dna, "helicase?"), finds(rate, "lai suat"), finds(rate, "lãi suất".normalize("NFD"))],
    [true, true, true, true, true, true, true]
  );
  eq("match: an added note is searched too", finds(rate, "dai han"), true);
  eq("match: a misspelling and a missing word are not matches", [finds(dna, "helicse"), finds(dna, "dna ligase")], [false, false]);
  eq("words: folded, once each; a query of punctuation alone still searches", [wordsOf("DNA dna, Helicase"), wordsOf("?")], [["dna", "helicase"], ["?"]]);
  const parts = { head: "dna helicase", answer: "the enzyme", rest: "biology" };
  eq("rank: word starts, inside the head, the answer, the rest", [["hel", "dna"], ["case"], ["dna", "enzyme"], ["biology"]].map((w) => rankOf(parts, w)), [0, 1, 2, 3]);
  check("match: matchesWords wants every word", matchesWords("a b", ["b", "a"]) && !matchesWords("a b", ["a", "c"]));
}
eq("counts: quick-chip counts over the whole library", statusCounts(ALL, NOW), { all: 4, due: 1, fading: 0, mastered: 1, struggling: 1, archived: 1 });

// ── Reading a row ───────────────────────────────────────────────────────────
eq("due: past or now", dueLabel(NOW - 1, NOW), "due now");
eq("due: within the hour", dueLabel(NOW + 20 * 60_000, NOW), "due within the hour");
eq("due: hours", dueLabel(NOW + 5.9 * 3_600_000, NOW), "next in 5 h");
eq("due: one day", dueLabel(NOW + 1.5 * DAY, NOW), "next in 1 day");
eq("due: days", dueLabel(NOW + 71 * DAY + 5, NOW), "next in 71 days");
eq("due: the sentence form", [dueSentence(NOW - 1, NOW), dueSentence(NOW + 71 * DAY + 5, NOW)], ["Due for review now", "Next review in 71 days"]);
eq("level text: whole and fractional", [levelText(3), levelText(3.44), levelText(0)], ["L3", "L3.4", "L0"]);

// ── Field tile: tier ornament → material stripe ─────────────────────────────
eq("tier: every tier maps (Dormant has no material)", FIELD_TIERS.map((t) => TIER_MATERIAL[t.tier]), [null, "iron", "bronze", "silver", "gold", "astral"]);
eq("tier: by level", [0, 1, 3, 8, 16, 32, 99].map(tierMaterial), [null, "iron", "bronze", "silver", "gold", "astral", "astral"]);

// ── History strip ───────────────────────────────────────────────────────────
eq("history: outcomes", ["advanced", "advanced · mastered", "backfill: passed review", "strike", "degraded", "shielded", "weird", null].map(outcomeOf), ["on", "on", "on", "miss", "miss", "miss", null, null]);
{
  const h = historyOf([
    { detail: "strike", at: 5, backfill: false },
    { detail: "backfill: passed review", at: 1, backfill: true },
    { detail: "advanced", at: 4, backfill: false },
    { detail: "mystery", at: 3, backfill: false },
  ]);
  eq("history: sorted by time, unknown rows skipped", h.segs, ["on", "on", "miss"]);
  eq("history: counts", [h.recalls, h.misses, h.total], [2, 1, 3]);
  check("history: backfill rows are flagged with the first live time", h.backfilled && h.firstLiveAt === 4, JSON.stringify(h));
  eq("history: summary", historySummary(h), "2 recalls, 1 miss");
  eq("history: empty", [historyOf([]).total, historySummary(historyOf([]))], [0, "No reviews recorded yet"]);
  const long = historyOf(Array.from({ length: 30 }, (_, i) => ({ detail: "advanced", at: i, backfill: false })));
  check("history: the strip keeps the last 12, the counts keep all", long.segs.length === 12 && long.total === 30);
}
// Revision 4 (F-R4-8): srs.ts appends the level to every REVIEW detail. A tagged row reads as its untagged form did.
eq(
  "history: tagged outcomes (rev 4) read as the untagged ones",
  ["advanced · L11→12", "advanced · mastered · L11→12", "strike · L11", "degraded · L7", "shielded · L11", "  Strike · L3 ", "advanced · L0→1", "weird · L11"].map(outcomeOf),
  ["on", "on", "miss", "miss", "miss", "miss", "on", null]
);
{
  // One card's ledger across the deploy: untagged rows before, tagged rows after. The strip keeps every miss.
  const h = historyOf([
    { detail: "backfill: passed review", at: 1, backfill: true },
    { detail: "advanced", at: 2, backfill: false },
    { detail: "strike", at: 3, backfill: false },
    { detail: "advanced · L3→4", at: 4, backfill: false },
    { detail: "strike · L4", at: 5, backfill: false },
    { detail: "degraded · L4", at: 6, backfill: false },
    { detail: "shielded · L3", at: 7, backfill: false },
    { detail: "advanced · mastered · L11→12", at: 8, backfill: false },
  ]);
  eq("history: old and tagged rows together, every miss kept", h.segs, ["on", "on", "miss", "on", "miss", "miss", "miss", "on"]);
  eq("history: old and tagged rows together, counts", [h.recalls, h.misses, h.total, historySummary(h)], [4, 4, 8, "4 recalls, 4 misses"]);
  // The Library's strip and the review hub (review-facts reviewMarkOf) read every outcome row alike.
  const rows = ["advanced", "advanced · mastered", "strike", "degraded", "shielded", "advanced · L11→12", "advanced · mastered · L11→12", "strike · L11", "degraded · L7", "shielded · L11"];
  eq("history: outcomeOf agrees with review-facts reviewMarkOf on old and tagged rows", rows.map((d) => (outcomeOf(d) === "on" ? "pass" : outcomeOf(d))), rows.map(reviewMarkOf));
  eq(
    "history: outcomeOf agrees with roadmap-types parseReviewDetail on old and tagged rows",
    rows.map(outcomeOf),
    rows.map((d) => parseReviewDetail(d).outcome).map((o) => (o === "advanced" || o === "backfill" ? "on" : o === null ? null : "miss"))
  );
  const lm = code(read("src/components/library/library-model.ts"));
  check(
    "history: library-model reads REVIEW details through parseReviewDetail, never === against an outcome word",
    /parseReviewDetail\(detail\)/.test(lm) && !/[=!]==\s*["'](advanced|strike|degraded|shielded|backfill)/.test(lm) && /from "@\/lib\/roadmap-types"/.test(lm)
  );
}

// ── Editing ─────────────────────────────────────────────────────────────────
{
  const text = "The capital of {{France}} is {{Paris}}, on the [river] {{Seine}}.";
  const stored = encodeIdeaContent({ type: "CLOZE", text });
  eq("cloze: the stored card goes back to its authoring template", clozeTemplate(stored.question, stored.answer), text);
  eq("cloze: and re-encodes to the same card", parseCloze(clozeTemplate(stored.question, stored.answer)).blanked, stored.question);
}
check("edit: EDITABLE_TYPES are real formats", EDITABLE_TYPES.every((t) => QUESTION_TYPES.includes(t)));

// ── Capacity (mirrors tasks.ts setDailyCapacityCore: 30..960, to 5) ─────────
eq("capacity: clamp", [29, 961, 242, 243, 240, Number.NaN].map(clampCapacity), [30, 960, 240, 245, 240, 240]);
eq("capacity: format", [240, 270, 45, 60, 480].map(formatCapacity), ["4 h", "4 h 30 min", "45 min", "1 h", "8 h"]);
check("capacity: presets are already clamped", CAPACITY_PRESETS.every((m) => clampCapacity(m) === m));
{
  const core = read("src/lib/tasks.ts");
  check("capacity: the server rule is still 30..960 to the nearest 5", /CAPACITY_MIN = 30;/.test(core) && /CAPACITY_MAX = 16 \* 60;/.test(core) && /Math\.round\(minutes \/ 5\) \* 5/.test(core));
}

// ── Rest weekdays (M2-ready; 1 = Monday … 7 = Sunday) ───────────────────────
eq("weekdays: normalised Monday-first, invalid dropped", normalizeWeekdays([7, 1, 7, 0, 8, 3.5, 6]), [1, 6, 7]);
eq("weekdays: labels", [[], [7], [6, 7], [5, 1, 3]].map(restWeekdaysLabel), ["None", "Sunday", "Saturday and Sunday", "Monday, Wednesday and Friday"]);

// ── The resets' gate (actions/reset.ts; DangerZone sends what was typed) ───
for (const s of RESET_SCOPE_ORDER) {
  const phrase = RESET_SCOPES[s].phrase;
  check(`reset gate: ${phrase} as typed passes, with stray spaces too`, confirmsPhrase(phrase, phrase) && confirmsPhrase(phrase, `  ${phrase} `));
  check(`reset gate: ${phrase} in lower case does not (TypedConfirm arms on it; the server refuses)`, !confirmsPhrase(phrase, phrase.toLowerCase()));
}
eq(
  "reset gate: not a string, empty, or a near miss never confirms",
  [undefined, null, 1, ["DELETE IDEAS"], "", "DELETE IDEA", "DELETE  IDEAS", "DELETE IDEAS!"].map((t) => confirmsPhrase("DELETE IDEAS", t)),
  [false, false, false, false, false, false, false, false]
);
check("reset gate: an empty phrase confirms nothing", !confirmsPhrase("", ""));
eq("reset scope: real scopes resolve to their row", RESET_SCOPE_ORDER.map((s) => resetSpecOf(s)?.phrase), RESET_SCOPE_ORDER.map((s) => RESET_SCOPES[s].phrase));
eq("reset scope: inherited keys and non-strings are not scopes", ["toString", "__proto__", "constructor", "", 1, null].map((s) => resetSpecOf(s)), [null, null, null, null, null, null]);

// ── Nav: the shell's model agrees with the lane's routes ────────────────────
eq("nav: /structure and /taxonomy light Fields & Topics", [activeSub("/structure"), activeSub("/taxonomy")], ["/structure", "/structure"]);
eq("nav: /library/<id> lights Brain; its title is Brain · Idea", [activeSub("/library/abc"), titleFor("/library/abc")], ["/library", { eyebrow: "Brain", title: "Idea" }]);
eq(
  "nav: /library/field/<id> lights Brain; its title is Brain · Field until the page names it",
  [activeSub("/library/field/f1"), titleFor("/library/field/f1"), sectionOf("/library/field/f1")],
  ["/library", { eyebrow: "Brain", title: "Field" }, "ideas"]
);
eq("nav: the lane's pages (/library, /add, /structure) are Ideas", ["/library", "/add", "/structure"].map(sectionOf), ["ideas", "ideas", "ideas"]);
check("nav: /settings is a profile page (the profile menu's last row)", isProfilePath("/settings") && PROFILE.subs[PROFILE.subs.length - 1].href === "/settings");

// ── Source guards ───────────────────────────────────────────────────────────
const ROUTES = ["library", "library/[id]", "library/field/[fieldId]", "add", "structure", "settings"];
for (const r of ROUTES) {
  check(`route /${r}: has a loading.tsx skeleton`, existsSync(join(ROOT, `src/app/${r}/loading.tsx`)));
  const page = code(read(`src/app/${r}/page.tsx`));
  check(`route /${r}: has a metadata title`, /export const metadata|export async function generateMetadata/.test(page));
  check(`route /${r}: renders no <main> (AppShell owns the only one)`, !/<main\b/.test(page));
}
{
  // A route handler, not a page-level redirect(): under the root loading.tsx
  // that can stream as a meta refresh instead of a real 308.
  const tax = existsSync(join(ROOT, "src/app/taxonomy/route.ts")) ? code(read("src/app/taxonomy/route.ts")) : "";
  check(
    "/taxonomy is a 308 route handler to /structure (no page.tsx)",
    !existsSync(join(ROOT, "src/app/taxonomy/page.tsx")) &&
      /export function GET\(/.test(tax) &&
      /Response\.redirect\(new URL\(`\/structure\$\{url\.search\}`, url\.origin\), 308\)/.test(tax)
  );
}
{
  // /settings is a You sub-page: on compact it carries the You tabs, like /you and /skills.
  const layout = existsSync(join(ROOT, "src/app/settings/layout.tsx")) ? code(read("src/app/settings/layout.tsx")) : "";
  check(
    "/settings has a layout with the You tabs (streamed slot, static fallback)",
    /<Suspense fallback=\{<YouTabs \/>\}>\s*<YouTabsSlot \/>\s*<\/Suspense>/.test(layout) && /className="page cq-main"/.test(layout)
  );
  const page = code(read("src/app/settings/page.tsx"));
  const pageClass = /className="(?:[^"]*\s)?page[\s"]/;
  check("/settings page: the layout is the page (no second .page wrapper)", !pageClass.test(page));
  const loading = code(read("src/app/settings/loading.tsx"));
  check("/settings loading: inside the layout (no second .page wrapper)", !pageClass.test(loading));
}
{
  // The top bar keeps the shell's server-rendered "Brain / Idea": a ShellTitle
  // override would swap it after the first paint and repeat the headline.
  const page = code(read("src/app/library/[id]/page.tsx"));
  check("/library/[id]: no ShellTitle override (no title swap; the headline is said once)", !/ShellTitle/.test(page) && (page.match(/\{headline\}/g) ?? []).length === 1);
  // A Field's page: its name is data, so the top bar's 'Ideas · Field' (titleFor) becomes the name once known; unknown → 404.
  const field = code(read("src/app/library/field/[fieldId]/page.tsx"));
  check(
    "/library/field/[fieldId]: names the Field in the top bar (ShellTitle eyebrow Brain), 404s an unknown one, one shared read per request",
    /<ShellTitle eyebrow="Brain" title=\{page\.summary\.name\} \/>/.test(field) && /if \(!page\) notFound\(\);/.test(field) && /const loadPage = cache\(/.test(field) && /title: page \? page\.summary\.name : "Field"/.test(field)
  );
}
{
  const view = code(read("src/components/settings/SettingsView.tsx"));
  check("Settings › Data holds Recompute and the resets", /<ReattributeButton\s*\/>/.test(view) && /<DangerZone\b/.test(view));
  const copy = code(read("src/components/settings/ExportRow.tsx"));
  check(
    "Settings: 'Download a copy' sits above Data…; nothing is saved unless every page arrived, and it says what was left out",
    view.includes("{EXPORT_LIVE && <ExportRow />}") && /EXPORT_LIVE: boolean = process\.env\.NODE_ENV !== "production";/.test(read("src/lib/brain-export.ts")) && /if \(!EXPORT_LIVE \|\| /.test(read("src/app/actions/brain.ts")) && view.indexOf("<ExportRow />") > 0 && view.indexOf("<ExportRow />") < view.indexOf('id="data"') && /if \(!page\.ok\) throw/.test(copy) && copy.indexOf("throw new Error(section)") < copy.indexOf("save(f);") && /Left out: photos, customers and work tabs, health records, points history, daily ticks, push keys\./.test(copy) && /Nothing was saved\. Try again\./.test(copy)
  );
  check("Settings › Feedback writes through useMotionPref().setPref", /useMotionPref\(\)/.test(view) && /setPref\("motion"/.test(view) && /setPref\("autoAdvance"/.test(view));
  check("Settings › Days saves capacity through the tasks action; a lost connection is said in the sheet, the typed minutes kept", /const res = await reach\(\(\) => setDailyCapacity\(choice, \{ refresh: true \}\)\);\s*if \(!res\.ok\) \{\s*setError\(res\.error\);\s*return;\s*\}\s*setCustom\(""\);/.test(view));
  check("Settings: past 04:00 the page asks for the new day (useDayTurn on the page's day), waiting while a sheet is open", /day: today,/.test(code(read("src/app/settings/page.tsx"))) && /<DayTurn day=\{data\.day\} hold=\{hold \|\| focusOpen \|\| dataOpen\} \/>/.test(view) && /useDayTurn\(day, hold\);/.test(view) && /hold=\{capacityOpen\}/.test(view));
  check("Settings: no line calls Vellum or Health Connect not ready; Health Connect names the Android app's switch", !/ships after launch|Later, on Body|Health sync/.test(view) && /<b>Health Connect<\/b>/.test(view) && /Turn it on in the Android app: Settings › Health Connect\./.test(view) && !/Samsung Health|heart rate/.test(view));
  check("Settings › Data: the reset counts are read again each time it opens", /function openData\(\) \{\s*setCounts\(null\);/.test(view) && /onClick=\{openData\}/.test(view));
  const danger = code(read("src/components/taxonomy/DangerZone.tsx"));
  check("Data: the resets keep their typed phrase (TypedConfirm on the scope's phrase)", /<TypedConfirm[\s\S]*phrase=\{spec\.phrase\}/.test(danger));
  // What was typed reaches the server: the field's text, read as it changes.
  const calls = [...danger.matchAll(/resetKnowledgeBase\(([^)]*)\)/g)].map((m) => m[1].trim());
  check(
    "Data: DangerZone sends what was typed, never the phrase itself",
    calls.length === 1 && calls[0] === "scope, confirmation" && /const confirmation = typed;/.test(danger) && !/phrase/.test(calls.join()),
    calls.join(" | ")
  );
  check(
    "Data: the typed text is read from the confirm field as it changes, and cleared with the scope",
    /onChange=\{\(e\) => \{\s*if \(e\.target instanceof HTMLInputElement\) setTyped\(e\.target\.value\);/.test(danger) && /setTyped\(""\)/.test(danger)
  );
  // The capture reads TypedConfirm's one field; a second input would make it ambiguous.
  check("Data: TypedConfirm still renders exactly one input", (code(read("src/components/ui/TypedConfirm.tsx")).match(/<input\b/g) ?? []).length === 1);
  const resetAll = code(read("src/app/actions/reset.ts"));
  const reset = resetAll.slice(resetAll.indexOf("export async function resetKnowledgeBase"));
  const gate = reset.indexOf("confirmsPhrase(spec.phrase, confirmation)");
  check(
    "Data: the server gates on the typed text, exactly, before any write",
    /const spec = resetSpecOf\(scope\);/.test(reset) &&
      /if \(!confirmsPhrase\(spec\.phrase, confirmation\)\)/.test(reset) &&
      gate > 0 &&
      gate < reset.indexOf("getCurrentUserId()") &&
      gate < reset.indexOf("await prisma.")
  );
  check(
    "Data: a reset that fails partway answers in words (never a thrown error), with every cached read dropped",
    /try \{\s*return await runReset\(scope, getCurrentUserId\(\)\);\s*\} catch \(err\) \{[\s\S]*?invalidateAll\(\);\s*return \{ ok: false, error: "The reset stopped partway\. Reload to see what is left, then run it again\." \};/.test(reset)
  );
  check(
    "Data: the resets' words name what goes and what stays (notes and work-tab tasks in 'Life only'; no 'completely new account' in 'Everything')",
    /notes still waiting in Brain/.test(RESET_SCOPES.life.blurb) &&
      /work tab's Tasks page/.test(RESET_SCOPES.life.blurb) &&
      !/completely new account/i.test(RESET_SCOPES.everything.blurb) &&
      /every idea and note/.test(RESET_SCOPES.everything.blurb) &&
      /Places, body records, check-ins, moments, avatar targets, skills, kept quotes and mall rewards stay, and a run, a place or a kept quote can win its piece of the collection again\./.test(RESET_SCOPES.everything.blurb) &&
      /work tabs with their customers and scheduled tasks/.test(RESET_SCOPES.everything.blurb) &&
      Object.values(RESET_SCOPES).every((s) => !/—/.test(s.blurb))
  );
  // What 'Everything' says stays must really be in no delete here.
  const kept = ["locationCheckin", "locationPhoto", "bodyWeight", "weightGoal", "exerciseSession", "moodCheck", "celebrationEvent", "avatarTarget", "competency", "mallReward", "quote", "workBoard", "customer", "scheduledTask", "userPrefs", "pushSubscription"].filter((m) => new RegExp(`prisma\\.${m}\\b`).test(resetAll));
  check("Data: …and nothing the words say stays is touched by any reset", kept.length === 0, kept.join(", "));
  check(
    "Data: the preview counts the waiting notes apart from the tasks",
    /prisma\.taskTemplate\.count\(\{ where: \{ userId, kind: \{ not: "IDEA_DRAFT" \} \} \}\)/.test(resetAll) && /prisma\.taskTemplate\.count\(\{ where: \{ userId, kind: "IDEA_DRAFT", archivedAt: null \} \}\)/.test(resetAll)
  );
  const focus = code(read("src/app/actions/focus.ts"));
  check(
    "focus: a field-interest change revalidates the whole tree (the focus line is in the shell), no retired route",
    /revalidatePath\("\/", "layout"\)/.test(focus) && !/revalidatePath\("\/(overview|dashboard|taxonomy|workspace)"/.test(focus)
  );
}
{
  const actions = code(read("src/app/actions/ideas.ts"));
  check("ledger: a new idea still writes one IDEA_CREATE row keyed idea:<id>", /source: "IDEA_CREATE"/.test(actions) && /dedupeKey: `idea:\$\{ideaId\}`/.test(actions) && (actions.match(/await recordIdeasCreated\(tx, userId, /g) ?? []).length === 2);
  check("ideas: the created result states the exact points", /points: yieldPoints,/.test(actions));
  check("ideas: an edit pays nothing and writes no ledger row", (() => {
    const edit = actions.slice(actions.indexOf("export async function editIdea"), actions.indexOf("export async function ideaHistory"));
    return edit.length > 0 && !/recordActivity|recordIdeasCreated|totalPoints/.test(edit);
  })());
  const form = code(read("src/components/AddIdeaForm.tsx"));
  check("celebrate: a created idea is a T0 mark with the exact points", /mark\(\{\s*kind: "idea-created"[\s\S]*amount: \{ kind: "pts", value: created\.points \}/.test(form));
  check("celebrate: a new domain is a T1 chime", /chime\(\{\s*kind: "domain-created"/.test(form));
}
{
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(join(ROOT, dir))) {
      const p = join(dir, f);
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(f)) files.push(p);
    }
  };
  for (const d of ["src/app/library", "src/app/add", "src/app/structure", "src/app/settings", "src/components/library", "src/components/settings", "src/components/taxonomy", "src/components/math"]) walk(d);
  files.push(
    "src/components/AddIdeaForm.tsx",
    "src/components/NoveltyVerdictView.tsx",
    "src/components/home/FieldFocusPanel.tsx",
    "src/components/WordComplete.tsx",
    "src/components/WordComplete.css"
  );
  const rel = (f: string) => relative(ROOT, join(ROOT, f));
  const legacy = files.filter((f) => /var\(--(ink-3|green|amber|red|blue|line-act|line-hi|nav-h|base|sub|lift)\b/.test(read(f))).map(rel);
  check("legacy: no retired colour aliases in the lane's files", legacy.length === 0, legacy.join(", "));
  const random = files.filter((f) => /Math\.random/.test(code(read(f)))).map(rel);
  check("honesty: nothing random in the lane's files", random.length === 0, random.join(", "));
  const small = files
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) => [...read(f).matchAll(/fontSize:\s*([\d.]+)/g)].filter((m) => Number(m[1]) < 12).map((m) => `${rel(f)}: ${m[0]}`));
  check("type: no inline font size under 12 px", small.length === 0, small.join("; "));
  const cssSmall = files
    .filter((f) => f.endsWith(".css"))
    .flatMap((f) => [...read(f).matchAll(/font(?:-size)?:[^;]*?\b(\d+(?:\.\d+)?)px/g)].filter((m) => Number(m[1]) < 12).map((m) => `${rel(f)}: ${m[0]}`));
  check("type: no CSS font size under 12 px", cssSmall.length === 0, cssSmall.join("; "));
  const legacyClasses = files
    .filter((f) => f.endsWith(".tsx"))
    .filter((f) => /className="[^"]*\b(label-xs|panel-title|panel-sub|section-eyebrow|site-container|chip-(green|red|blue|amber|muted)|card-hover|btn-ghost|data-table)\b/.test(read(f)))
    .map(rel);
  check("legacy: no retired classes in the lane's files", legacyClasses.length === 0, legacyClasses.join(", "));
  const keyframes = files.filter((f) => f.endsWith(".css") && /@keyframes/.test(read(f))).map(rel);
  check("motion: the lane adds no keyframes (the kit's gateway does the moving)", keyframes.length === 0, keyframes.join(", "));
  // Gate 2: type sizes come from role classes, not inline style objects.
  const inlineSize = files.filter((f) => f.endsWith(".tsx") && /fontSize\s*:/.test(code(read(f)))).map(rel);
  check("type: no inline fontSize at all in the lane (role classes)", inlineSize.length === 0, inlineSize.join(", "));
  // Colour reports kept / owed / held; an action's error is ink (.st-error), never owed.
  const alerts = files
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) => [...code(read(f)).matchAll(/<p\b[^>]*role="alert"[^>]*>/g)].filter((m) => /--owed/.test(m[0]) || !/className="st-error"/.test(m[0])).map((m) => `${rel(f)}: ${m[0]}`));
  check("colour: every alert paragraph is .st-error (ink), none owed-coloured", alerts.length === 0, alerts.join("; "));
  const study = read("src/components/library/study.css").replace(/\r\n/g, "\n");
  const stError = /\.st-error \{([^}]*)\}/.exec(study)?.[1] ?? "";
  check("colour: .st-error is ink at weight 600, not owed", /color: var\(--ink-0\)/.test(stError) && /\b600\b/.test(stError) && !/--owed/.test(stError), stError);
  // Inputs are 16 px on phones: base.css says so in @layer base, which .st-input (components) outranks.
  const phone = study.indexOf("@media (max-width: 599px) {\n    .st-input { font-size: 16px; }");
  check("type: .st-input is 16 px on phones, declared after its 15 px rule", phone > study.indexOf(".st-input {"), String(phone));
  // Milestone codes are build vocabulary, not copy ("Arrives with Train", not "M4").
  const milestones = files
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) => [...code(read(f)).matchAll(/[^\n]*\bM[2-5]\b[^\n]*/g)].map((m) => `${rel(f)}: ${m[0].trim()}`));
  check("copy: no milestone code (M2…M5) in the lane's rendered text", milestones.length === 0, milestones.join("; "));
}

// ── Class names never collide with a Tailwind utility ───────────────────────
// Utilities sit in the last layer, so a kit or lane class that is also a
// utility name (block, inline, ring, grow, hidden…) silently loses its own
// rules to the utility. Asks Tailwind itself, through the project's own
// globals.css, which names it would emit.
const LANE_TSX_DIRS = ["src/app/library", "src/app/add", "src/app/structure", "src/app/settings", "src/components/library", "src/components/settings", "src/components/taxonomy", "src/components/math"];
const LANE_TSX_FILES = ["src/components/AddIdeaForm.tsx", "src/components/NoveltyVerdictView.tsx", "src/components/home/FieldFocusPanel.tsx", "src/components/WordComplete.tsx"];
const LANE_CSS = ["src/components/library/study.css", "src/components/settings/settings.css", "src/components/WordComplete.css"];
/** Utilities the lane uses on purpose, for exactly their Tailwind meaning. */
const INTENDED_UTILITIES = new Set(["sr-only"]);

function laneTsx(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(join(ROOT, dir))) {
      const p = `${dir}/${f}`;
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (f.endsWith(".tsx")) out.push(p);
    }
  };
  for (const d of LANE_TSX_DIRS) walk(d);
  return [...out, ...LANE_TSX_FILES];
}

/** Every string literal's words inside the balanced (…) or {…} that opens at `src[from]`. */
function literalWords(src: string, from: number): string[] {
  const open = src[from];
  const close = open === "(" ? ")" : "}";
  let depth = 0;
  let end = src.length;
  for (let i = from; i < src.length; i++) {
    if (src[i] === open) depth++;
    else if (src[i] === close && --depth === 0) {
      end = i;
      break;
    }
  }
  return [...src.slice(from + 1, end).matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].flatMap((m) =>
    (m[1] ?? m[2] ?? (m[3] ?? "").replace(/\$\{[^}]*\}/g, " ")).split(/\s+/)
  );
}

/** Class name → where it is used (className / cx in the lane's TSX) or defined (the lane's CSS). */
function laneClassNames(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (t: string, where: string) => {
    if (!/^-?[a-z][\w-]*$/i.test(t)) return;
    if (!out.has(t)) out.set(t, new Set());
    out.get(t)!.add(where);
  };
  for (const f of laneTsx()) {
    const src = code(read(f));
    for (const m of src.matchAll(/className="([^"]*)"/g)) for (const t of m[1].split(/\s+/)) add(t, f);
    for (const m of src.matchAll(/className=\{/g)) for (const t of literalWords(src, m.index! + "className=".length)) add(t, f);
    for (const m of src.matchAll(/\bcx\(/g)) for (const t of literalWords(src, m.index! + 2)) add(t, f);
  }
  for (const f of LANE_CSS) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/\.(-?[a-zA-Z_][\w-]*)/g)) add(m[1], `${f} (css)`);
  }
  return out;
}

async function classCollisionChecks() {
  const { __unstable__loadDesignSystem } = await import("@tailwindcss/node");
  const ds = await __unstable__loadDesignSystem(read("src/app/globals.css"), { base: join(ROOT, "src/app") });
  const probe = ds.candidatesToCss(["block", "ring", "inline", "grow", "lib-q"]);
  check("tailwind: the probe sees real utilities (block, ring, inline, grow) and not lane names", probe.slice(0, 4).every(Boolean) && probe[4] === null);

  const names = laneClassNames();
  const list = [...names.keys()];
  const css = ds.candidatesToCss(list);
  const utilities = list.filter((_, i) => css[i] !== null);
  const hits = utilities.filter((n) => !INTENDED_UTILITIES.has(n)).map((n) => `${n} (${[...names.get(n)!].join(", ")})`);
  check("classes: no lane class name is also a Tailwind utility (namespace it: add-grow, not grow)", hits.length === 0, hits.join("; "));
  const styled = utilities.filter((n) => LANE_CSS.some((f) => names.get(n)!.has(`${f} (css)`)));
  check("classes: the lane's CSS styles no Tailwind utility name", styled.length === 0, styled.join(", "));

  // While the kit's Button still emits a bare "block" class (Tailwind's
  // display:block, which stacks the icon over the label), the lane asks for
  // the kit's btn-block class instead of the prop.
  if (/block && "block"/.test(read("src/components/ui/Button.tsx"))) {
    const blockProps = laneTsx().filter((f) => /<Button\b[^>]*?\sblock[\s>=/]/.test(code(read(f))));
    check("classes: no <Button block> in the lane while Button emits the bare block class", blockProps.length === 0, blockProps.join(", "));
  }
}

// ── Review: no answer is lost, asked twice or overtaken (2026-12-27) ───────
async function reviewChecks() {
  const WS = "src/components/workspace";
  const view = code(read(`${WS}/WorkspaceView.tsx`));
  const card = (id: string): RunCard => ({ id, level: 3, questionType: "SHORT", question: "q", preview: "q", prompt: null, domainName: "D", fieldName: "F", lastSeenDay: null, overdue: false });

  // An encounter of 9 whose card 4 was saved by a reply that never came back.
  const queue = Array.from({ length: 9 }, (_, i) => card(`c${i}`));
  const only = (q: readonly RunCard[]) => ({ queue: q, spares: [], waiting: [] });
  const encounter = (passed: boolean | undefined) => {
    let marks: Mark[] = [];
    let q: readonly RunCard[] = queue;
    queue.forEach((c, i) => {
      if (i === 3) ({ queue: q, marks } = afterRecorded(only(q), marks, c, "k3", passed, true));
      else marks = [...marks, { cardId: c.id, correct: i % 2 === 0, key: `k${i}` }];
    });
    return { ...encounterTallyOf(marks), asked: q.length };
  };
  eq("encounter: an answer whose reply was lost still counts, as it was saved", [encounter(true), encounter(false)], [{ answered: 9, correct: 6, asked: 9 }, { answered: 9, correct: 5, asked: 9 }]);
  eq("encounter: one whose verdict isn't known counts as asked, never as right", encounter(undefined), { answered: 9, correct: 5, asked: 9 });
  check(
    "encounter: the verdict and the runner's line both read the marks, and the saved verdict is passed on",
    /const t = encounterTallyOf\(r\.marks\);/.test(view) && /bossView\(encounterTallyOf\(marks\)\.correct,/.test(code(read(`${WS}/ReviewRunner.tsx`))) && /passOver\(r\.id, card, key, reply\.code, reply\.code === "recorded" \? reply\.passed : undefined\)/.test(view)
  );
  const miss = afterRecorded(only(queue.slice(0, 5)), [], queue[0], "k", false, false);
  const pass = afterRecorded(only(queue.slice(0, 5)), [], queue[0], "k", true, false);
  eq("session: a miss saved by a lost reply comes back at the end; a pass doesn't", [miss.queue.map((c) => c.id), miss.marks[0].correct, pass.queue.length, pass.marks[0].unsure], [["c0", "c1", "c2", "c3", "c4", "c0"], false, 5, undefined]);

  // Back into Review: the answered cards outlive the page.
  addSeen("2026-12-27", ["a", "b"]);
  addSeen("2026-12-27", ["c"]);
  dropSeen("2026-12-27", "b");
  eq("back: what was answered today is kept outside the page, Undo takes one out, and another day starts empty", [[...seenOn("2026-12-27")], [...seenOn("2026-12-28")]], [["a", "c"], []]);
  leaveToRetry("2026-12-27", ["a"]);
  const left = [[...seenOn("2026-12-27")], [...retryOn("2026-12-27")]];
  addSeen("2026-12-27", ["a"]);
  eq("back: a missed card a session left is kept apart, to be asked as a retry; its next answer ends that", [left, [...seenOn("2026-12-27")], [...retryOn("2026-12-27")]], [[["c"], ["a"]], ["c", "a"], []]);
  check(
    "back: a run opened with the page, a topic's run and the hub all leave those cards out; every answer path adds to them",
    /const seenIds = useSeen\(today\);/.test(view) &&
      /domainParam \? topicRun\(stock, domainParam\) : fieldParam \? fieldRun\(stock, fieldParam\) : newRun\(stock, ALL_FIELDS\)/.test(view) &&
      /if \(view !== "run"\) return null;\s*const next = askedRun\(\);\s*return next\.queue\.length > 0 \? next : null;/.test(view) &&
      /const isDueStill = \(s: Stock\) => \(c: RunCard\) => !s\.seen\.has\(c\.id\) && !s\.toRetry\.has\(c\.id\);/.test(view) &&
      /mine\(c\) && isDueStill\(s\)\(c\)/.test(view) &&
      (view.match(/addSeen\(today, \[card\.id\]\);/g) ?? []).length === 3
  );

  // A checked answer behind a "Not yet" that found no server: the real outbox, with a stand-in server.
  let s = outboxReduce(EMPTY_OUTBOX, { type: "rate", grade: { key: "k", ideaId: "x", self: "not-yet" }, now: 0, hold: false });
  const onItsWay = landedOf(s, "x");
  s = outboxReduce(s, { type: "unavailable", key: "k", now: 0 });
  eq("outbox: an idea's rating is on its way (null), refused for now (false), or saved (true)", [onItsWay, landedOf(s, "x"), landedOf(s, "other"), landedOf(outboxReduce(s, { type: "settled", key: "k" }), "x")], [null, false, true, true]);

  const sent: string[] = [];
  let up = false;
  const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const load = mod._load;
  mod._load = (request, ...rest) =>
    /app[\\/]actions[\\/]review(\.ts)?$/.test(request)
      ? {
          reviewCard: async (g: { answerKey: string }) => {
            sent.push(`${g.answerKey}:${up ? "saved" : "down"}`);
            return up ? { ok: false, code: "not-due" } : { ok: false, code: "unavailable" };
          },
        }
      : load.call(mod, request, ...rest);
  const box = new Map<string, string>();
  const g = globalThis as { window?: unknown };
  const had = g.window;
  g.window = { setTimeout, clearTimeout, localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) } };
  try {
    const outbox = await import("../src/components/workspace/use-grade-outbox");
    const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
    outbox.rateCard({ key: "miss", ideaId: "x", self: "not-yet" }, { hold: false });
    await tick();
    const other = await outbox.gradesLanded("y");
    const down = await outbox.gradesLanded("x");
    up = true;
    const landed = await outbox.gradesLanded("x");
    outbox.rateCard({ key: "held", ideaId: "x", self: "not-yet" }, { hold: true });
    await tick();
    const wasHeld = !sent.some((k) => k.startsWith("held"));
    const heldLanded = await outbox.gradesLanded("x");
    eq("overtaking: a waiting 'Not yet' is sent first, at once, and the answer waits for it (or says there is no server)", { other, down, landed, wasHeld, heldLanded, sent }, { other: true, down: false, landed: true, wasHeld: true, heldLanded: true, sent: ["miss:down", "miss:down", "miss:saved", "held:saved"] });
  } finally {
    mod._load = load;
    g.window = had;
  }
  const answer = view.slice(view.indexOf("function answer("), view.indexOf("function passOver("));
  check("overtaking: the checked answer waits for this card's ratings before it is sent", /if \(!\(await gradesLanded\(card\.id\)\)\) throw new Error\("unavailable"\);/.test(answer) && answer.indexOf("gradesLanded(") < answer.indexOf("await reviewCard("));

  // The calm layout.
  const css = read(`${WS}/review.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel: string) => new RegExp(`(?:^|[\\n{}])\\s*${sel.replace(/[.]/g, "\\.")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
  const px = (re: RegExp, src: string) => Number(re.exec(src)?.[1] ?? NaN);
  const globalNames = [...read("src/app/styles/effects.css").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/^\s*\.([\w-]+) \{[^}]*position: fixed/gm)].map((m) => m[1]);
  const laneTsxText = readdirSync(join(ROOT, WS)).filter((f) => f.endsWith(".tsx")).map((f) => read(`${WS}/${f}`)).join("\n");
  const taken = globalNames.filter((n) => new RegExp(`className="(?:[^"]* )?${n}(?: [^"]*)?"`).test(laneTsxText));
  check("boons: no review element wears a reward layer's fixed class (.fx), so each boon keeps its effect line", globalNames.includes("fx") && taken.length === 0 && /\.rv-boon-fx \{/.test(css), taken.join(", "));
  const foot = rule(".rv-foot");
  check("answer: the foot's fade is a fixed height above its text, however tall the foot is", /var\(--page\) calc\(100% - var\(--fade\)\)/.test(foot) && /padding: calc\(var\(--fade\) \+ \dpx\)/.test(foot) && px(/--fade: (\d+)px/, foot) === 20, foot);
  const side = css.slice(css.indexOf("@media (max-height: 440px)"));
  check("answer: a phone on its side gets short rating buttons (56 px), declared after the tall ones", css.indexOf("@media (max-height: 440px)") > css.indexOf(".rv-grade button {") && px(/\.rv-grade button \{ min-height: (\d+)px/, side) === 56);
  const chips = rule(".rv-chips");
  check("chips: 4 px round them for the focus ring; to the screen's edge on a phone, faded from 600", /padding: 4px var\(--gutter\)/.test(chips) && /margin: -4px calc\(-1 \* var\(--gutter\)\)/.test(chips) && /@container main \(min-width: 600px\) \{ \.rv-chips \{[^}]*padding: 4px 24px 4px 4px;[^}]*mask-image: linear-gradient\(to right, #000 calc\(100% - 24px\), transparent\)/.test(css));
  const cols = /@container main \(min-width: 760px\) \{ \.rv-hub \{ grid-template-columns: minmax\(0, ([\d.]+)fr\) minmax\(0, ([\d.]+)fr\)/.exec(css)?.slice(1).map(Number) ?? [];
  const head = /@container main \(min-width: 760px\) \{ \.rv-ready \{ max-width: calc\(\(100% - (\d+)px\) \* ([\d.]+) \/ ([\d.]+)\)/.exec(css)?.slice(1).map(Number) ?? [];
  check("hub: beside the encounters, the header ends where the first column does", head.length === 3 && head[0] === px(/gap: (\d+)px/, rule(".rv-hub")) && head[1] === cols[0] && Math.abs(head[2] - cols[0] - cols[1]) < 1e-9, JSON.stringify([cols, head]));
  const loading = code(read("src/app/review/loading.tsx"));
  check("loading: the hub's own shape ('15 ready' and Start, then the two columns), with no quest card", /className="rv-ready-row"/.test(loading) && (loading.match(/className="rv-col"/g) ?? []).length === 2 && !/rv-hero|rv-chips/.test(loading) && !/rv-hero/.test(css));
  check("copy: an empty queue offers 'Write a card'", />\s*Write a card\s*</.test(read(`${WS}/SessionSummary.tsx`)) && !/New idea/.test(laneTsxText));
  const boss = code(read(`${WS}/BossPanel.tsx`));
  check("encounters: the deal is two short lines (the cards and what wins; what a win pays and a loss costs)", /\{b\.batchSize\} cards, \{b\.needCorrect\} right to win/.test(boss) && /Win \{b\.masteryReward\} MP, a Seal and a boon\. Lose: \{SHAKEN\.effectText/.test(boss) && /display: block/.test(rule(".rv-enc .who .t-meta")));
}

function finish() {
  console.log(`\nstudy-side-check: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

reviewChecks()
  .catch((e: unknown) => check("review: its checks ran", false, String(e)))
  .then(classCollisionChecks)
  .catch((e: unknown) => check("tailwind: the class-collision check ran", false, String(e)))
  .finally(finish);
