/**
 * The free emblems (reward plan §3.3), the first emblem that needs no trait, and the perk page's one pool (§4.10).
 *
 *   §1 the offer: its order, the upgrade line, no kind twice, the top
 *   §2 a pick: the picks left, the slot, a double tap, two devices
 *   §3 what one does on its own: each of the first codes, every tier's whole number, no trait asked
 *   §4 the trait gate: only Pure tier I is open
 *   §5 the wiring: the lock, the row, the words
 *   §6 the perk page's lines
 *
 * No database: the rules are pure, and the action is read as text.
 *
 * Usage: npx tsx scripts/free-emblem-check.ts
 */
import "./_no-model";
import Module from "node:module";
import { readFileSync } from "node:fs";
import { ATTRIBUTES, type AttributeScores } from "../src/lib/attributes";
import { FREE_KINDS, NOT_ON_OFFER, NO_PICK_LEFT, emblemOffer, freeCodesOf, freeLevelsOf, picksLeft, planPick, saysOf, type HeldRow } from "../src/lib/free-emblems";
import { NEUTRAL_MODIFIERS, meetsRequirements, needsTrait, unlockBlockers, type ActiveModifiers } from "../src/lib/skill-gates";
import { resolveProgression, type ProgressionReads } from "../src/lib/skill-effects";
import { PURE_MAX_TIER, SKILL_POOL, getSkill, type Skill } from "../src/lib/skill-pool";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) passed++;
  else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` | ${detail}` : ""}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got));
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const skillOf = (code: string) => getSkill(code) as Skill;

const WARD = "P_WARD_STUBBORNNESS_T1";
const CLEMENCY = "P_CLEMENCY_SELF_RESPECT_T1";
const FORTITUDE = "P_FORTITUDE_PHYSICAL_T1";
const CRESCENDO = "P_CRESCENDO_MIND_T1";
const offerOf = (...ownedCodes: string[]) => emblemOffer({ ownedCodes }).map((o) => o.code);
const line = (code: string, upTo: number) => Array.from({ length: upTo }, (_, i) => code.replace("_T1", `_T${i + 1}`));

console.log("— §1 the offer —");
{
  eq("nothing owned: the first three kinds, tier I", emblemOffer({ ownedCodes: [] }), [
    { code: WARD, name: "Obstinate Ward I", says: "Once a week, a card about to drop a level keeps it.", replaces: null },
    { code: CLEMENCY, name: "Unbowed Clemency I", says: "Every card waits one more day before it fades.", replaces: null },
    { code: FORTITUDE, name: "Tempered Fortitude I", says: "A card can be missed once more before it drops.", replaces: null },
  ]);
  check("a longer run is never offered: cards rated by hand don't grow it", !FREE_KINDS.some((k) => k.kind === "CRESCENDO"));
  eq("…and one already owned says what counts", saysOf(CRESCENDO), "A run of answers the app checks can grow by two more. Cards you rate yourself do not count.");
  eq("the lowest tier first, then the table's order", offerOf(WARD), [CLEMENCY, FORTITUDE, WARD.replace("_T1", "_T2")]);
  eq("the three kinds owned: each is raised, a longer run owned or not", [offerOf(WARD, CLEMENCY, FORTITUDE), offerOf(WARD, CLEMENCY, FORTITUDE, CRESCENDO)], Array(2).fill([WARD, CLEMENCY, FORTITUDE].map((c) => c.replace("_T1", "_T2"))));
  const raised = emblemOffer({ ownedCodes: [WARD, CLEMENCY, FORTITUDE] })[0];
  check("a raise names the tier it takes the place of, and says its own number", raised.replaces === "Obstinate Ward I" && raised.says.startsWith("Twice a week"), JSON.stringify(raised));
  eq("along the line already owned (a bought one on another trait)", offerOf("P_WARD_FAITH_T1", CLEMENCY, FORTITUDE)[0], "P_WARD_FAITH_T2");
  eq("two lines of a kind: the furthest one goes on", offerOf(WARD, ...line("P_WARD_FAITH_T1", 2), CLEMENCY, FORTITUDE), [CLEMENCY.replace("_T1", "_T2"), FORTITUDE.replace("_T1", "_T2"), "P_WARD_FAITH_T3"]);
  eq("a kind at the top is not offered, and a second line of it never is", offerOf(...line(WARD, PURE_MAX_TIER)), [CLEMENCY, FORTITUDE]);
  eq("every kind at the top: no offer", offerOf(...[WARD, CLEMENCY, FORTITUDE].flatMap((c) => line(c, PURE_MAX_TIER))), []);

  // Every pick there is, always the first on offer: never a kind twice in one offer, every pick the next tier of its line.
  const owned: string[] = [];
  let bad = "";
  for (let i = 0; i < 100; i++) {
    const offer = emblemOffer({ ownedCodes: owned });
    if (offer.length === 0) break;
    const kinds = offer.map((o) => skillOf(o.code).archetypeCode);
    if (new Set(kinds).size !== kinds.length) bad ||= `twice: ${kinds}`;
    if (offer.some((o) => owned.includes(o.code) || !skillOf(o.code).prerequisites.every((p) => owned.includes(p)))) bad ||= `not next: ${offer.map((o) => o.code)}`;
    owned.push(offer[0].code);
    if (i === 2) eq("picks 1 to 3 give the three kinds", owned.map((c) => skillOf(c).archetypeCode).sort(), FREE_KINDS.map((k) => k.kind).sort());
  }
  check("no kind twice in any offer, every tier in turn, to the end", bad === "" && owned.length === FREE_KINDS.length * PURE_MAX_TIER, bad || String(owned.length));
  eq("tiers in words", [saysOf("P_FORTITUDE_PHYSICAL_T2"), saysOf("P_FORTITUDE_PHYSICAL_T3"), saysOf("P_CLEMENCY_SELF_RESPECT_T2"), saysOf("P_WARD_STUBBORNNESS_T3")], [
    "A card can be missed twice more before it drops.",
    "A card can be missed three more times before it drops.",
    "Every card waits two more days before it fades.",
    "Three times a week, a card about to drop a level keeps it.",
  ]);
  eq("another kind says its own effect; an unknown code nothing", [saysOf("P_DIVIDEND_LOGIC_T1"), saysOf("nope")], [skillOf("P_DIVIDEND_LOGIC_T1").effectText, ""]);
}

console.log("— §2 a pick —");
const rowOf = (skillCode: string, equippedSlot: number | null, masteryPaid: number | undefined = 0): HeldRow => ({ skillCode, equippedSlot, masteryPaid });
{
  eq("one pick every fifth level, less the ones taken; never below zero after an undo", [picksLeft(4, { freeCodes: [] }), picksLeft(5, { freeCodes: [] }), picksLeft(12, { freeCodes: [WARD] }), picksLeft(4, { freeCodes: [WARD] })], [0, 1, 1, 0]);
  eq("free is a row that cost nothing, of the kinds a level gives: a bought one, one with no cost read and an old code are not", freeCodesOf([rowOf(WARD, 0), rowOf(CLEMENCY, 1, 8), { skillCode: FORTITUDE, equippedSlot: 2 }, rowOf("P_DIVIDEND_LOGIC_T1", 3), rowOf("OLD_SKILL", 4)]), [WARD]);
  eq("a longer run picked before it left the offer is still that level's gift: no second pick for it", [freeCodesOf([rowOf(CRESCENDO, 0)]), picksLeft(5, { freeCodes: freeCodesOf([rowOf(CRESCENDO, 0)]) })], [[CRESCENDO], 0]);
  eq("each one's level, in the order taken", freeLevelsOf([CLEMENCY, WARD]), { [CLEMENCY]: 5, [WARD]: 10 });

  const first = planPick(WARD, 5, []);
  check("the first pick: the first slot, none left", first.ok && !first.duplicate && first.slot === 0 && first.left === 0, JSON.stringify(first));
  const gap = planPick(CLEMENCY, 10, [rowOf(WARD, 0), rowOf("P_DIVIDEND_LOGIC_T1", 2, 4)]);
  check("the first free slot of the ten", gap.ok && gap.slot === 1);
  const four = [rowOf(WARD, 7), rowOf(CLEMENCY, 0), rowOf(FORTITUDE, 1), rowOf(CRESCENDO, 2)];
  const raise = planPick("P_WARD_STUBBORNNESS_T2", 25, four);
  check("a raise goes into the slot of the tier it replaces", raise.ok && raise.slot === 7, JSON.stringify(raise));
  const benched = planPick("P_WARD_STUBBORNNESS_T2", 25, [rowOf(WARD, null), ...four.slice(1)]);
  check("…else into the first free one", benched.ok && benched.slot === 3);
  const others = SKILL_POOL.filter((s) => s.archetypeCode === "DIVIDEND" || s.archetypeCode === "PATIENCE").slice(0, 10).map((s, i) => rowOf(s.code, i, 4));
  const full = planPick(WARD, 5, others);
  check("ten full slots: the bench, still the user's", full.ok && full.slot === null);

  eq("no pick left is refused", planPick(WARD, 4, []), { ok: false, error: NO_PICK_LEFT });
  eq("outside the offer is refused", [planPick(CRESCENDO, 5, []), planPick("P_DIVIDEND_LOGIC_T1", 5, []), planPick("P_WARD_STUBBORNNESS_T2", 5, [])], Array(3).fill({ ok: false, error: NOT_ON_OFFER }));
  const again = planPick(WARD, 5, [rowOf(WARD, 0)]);
  check("the same one twice is the first one's result: nothing new", again.ok && again.duplicate && again.slot === 0 && again.left === 0, JSON.stringify(again));
  eq("two devices, two different picks for one level: the second is refused", planPick(CLEMENCY, 5, [rowOf(WARD, 0)]), { ok: false, error: NO_PICK_LEFT });
}

console.log("— §3 on its own —");
const progressionOf = (owned: HeldRow[]) => {
  const reads: ProgressionReads = { rows: [], streakBonuses: {}, owned, debuffs: [], boons: [], augments: [], lifeRows: [], basis: null };
  return resolveProgression(reads);
};
/** What each kind's number is, out of the engine's modifiers. */
const powerOf = (kind: string, m: ActiveModifiers) =>
  ({ WARD: m.wardCharges, CLEMENCY: m.graceExtraDays, FORTITUDE: m.extraStrikes, CRESCENDO: m.comboCap - NEUTRAL_MODIFIERS.comboCap })[kind] ?? 0;
const printedOf = (s: Skill) => ("weeklyCharges" in s.effect ? s.effect.weeklyCharges : "extraDays" in s.effect ? s.effect.extraDays : "extraStrikes" in s.effect ? s.effect.extraStrikes : "extraSteps" in s.effect ? s.effect.extraSteps : 0);
{
  const kinds = FREE_KINDS.map((k) => k.kind);
  const firsts = SKILL_POOL.filter((s) => s.rank === "PURE" && s.tier === 1 && kinds.includes(s.archetypeCode));
  check("every first code of the three kinds", firsts.length === 9, String(firsts.length));
  const dull = firsts.filter((s) => powerOf(s.archetypeCode, progressionOf([rowOf(s.code, 0)]).modifiers) !== printedOf(s));
  check("each changes its own modifier alone, by the number it says, with every trait at zero", dull.length === 0, dull.map((s) => s.code).join(", "));
  const bought = firsts.filter((s) => powerOf(s.archetypeCode, progressionOf([rowOf(s.code, 0, 8)]).modifiers) < 1);
  check("a bought first emblem works from the first chest's 8 MP too, with every trait at zero", bought.length === 0, bought.map((s) => s.code).join(", "));
  const tiers = SKILL_POOL.filter((s) => s.rank === "PURE" && FREE_KINDS.some((k) => k.kind === s.archetypeCode && k.attribute === s.attributes[0]));
  const short = tiers.filter((s) => powerOf(s.archetypeCode, progressionOf([rowOf(s.code, 0)]).modifiers) !== printedOf(s));
  check("every later tier as well, so a raise is always felt", tiers.length === FREE_KINDS.length * PURE_MAX_TIER && short.length === 0, short.map((s) => s.code).join(", "));

  const st = progressionOf([rowOf("P_CRESCENDO_MIND_T4", 0), rowOf(WARD, null)]);
  check("a free one is in effect in its slot and never dormant; on the bench it does nothing", st.activeSkills.length === 1 && st.dormantSkills.length === 0 && st.loadout[0]?.active === true && st.modifiers.wardCharges === 0);
  check("a longer run already owned keeps its whole number", st.modifiers.comboCap - NEUTRAL_MODIFIERS.comboCap === printedOf(skillOf("P_CRESCENDO_MIND_T4")));
  eq("the state names the free ones", st.freeCodes, ["P_CRESCENDO_MIND_T4", WARD]);
  const paid = progressionOf([rowOf("P_CRESCENDO_MIND_T4", 0, 32)]);
  check("a bought tier IV still asks for its trait", paid.activeSkills.length === 0 && paid.freeCodes.length === 0 && paid.modifiers.comboCap === NEUTRAL_MODIFIERS.comboCap);
}

console.log("— §4 the trait gate —");
{
  const zero = Object.fromEntries(ATTRIBUTES.map((a) => [a, 0])) as AttributeScores;
  const open = SKILL_POOL.filter((s) => !needsTrait(s));
  check("only Pure tier I asks for no trait", open.length > 0 && open.every((s) => s.rank === "PURE" && s.tier === 1) && open.length === SKILL_POOL.filter((s) => s.rank === "PURE" && s.tier === 1).length);
  check("it is met at zero, and nothing else is", SKILL_POOL.every((s) => meetsRequirements(s, zero) === !needsTrait(s)));
  eq("at zero with 8 MP the only thing between a first emblem and its owner is its price", [unlockBlockers(skillOf(WARD), zero, [], 8), unlockBlockers(skillOf(WARD), zero, [], 3)], [[], [{ reason: "MASTERY", have: 3, need: 4 }]]);
  check("tier II keeps its trait and its lineage", unlockBlockers(skillOf("P_WARD_STUBBORNNESS_T2"), zero, [WARD], 99).some((b) => b.reason === "ATTRIBUTE"));
}

console.log("— §5 the wiring —");
{
  const actions = read("src/app/actions/skills.ts");
  const pick = actions.slice(actions.indexOf("export async function pickFreeEmblem"), actions.indexOf("export async function submitMasteryAttestation"));
  check(
    "pickFreeEmblem: the level read fresh, then the life lock, the rows, the decision and both writes in one transaction",
    /levelOf\(await readLevelXp\(userId\)\)/.test(pick) &&
      ["prisma.$transaction(", "life-complete:", "tx.unlockedSkill.findMany", "planPick(code, level, rows)", "tx.unlockedSkill.updateMany", "tx.unlockedSkill.create"].every((s, i, all) => pick.indexOf(s) > (i ? pick.indexOf(all[i - 1]) : -1))
  );
  check("it writes a cost of 0 and no ledger row; the paid way always writes the cost", /masteryPaid: 0, equippedSlot: p\.slot/.test(pick) && !/masteryLedgerEntry/.test(pick) && /masteryPaid: skill\.masteryCost \}/.test(actions) && SKILL_POOL.every((s) => s.masteryCost >= 1));
  check("the lock is the one the ticks take", /pg_advisory_xact_lock\(hashtext\(\$\{`life-complete:\$\{userId\}`\}::text\)\)/.test(read("src/lib/tasks.ts")));
  check("the rules hold no Prisma, no clock and no randomness", !/from "\.\/prisma"|new Date\(|Date\.now|Math\.random/.test(read("src/lib/free-emblems.ts")));
  const detail = read("src/components/skills/EmblemDetail.tsx");
  check("the detail says whose gift it was", /Yours for level \{freeLevel\}\. \{equippedSlot !== undefined \? "Always on\." :/.test(detail));
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("package.json: ui:check runs this; free-emblem:check runs it alone", pkg.scripts["ui:suite"].includes("tsx scripts/free-emblem-check.ts") && pkg.scripts["free-emblem:check"] === "tsx scripts/free-emblem-check.ts");
}

async function perkPage() {
  console.log("— §6 the perk page —");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  const { pointLinesOf } = await import("../src/components/skills/LifeTree");
  const { PERKS } = await import("../src/lib/momentum");
  const treeOf = (level: number, owned: readonly string[]) => {
    const spent = PERKS.filter((p) => owned.includes(p.code)).reduce((s, p) => s + p.cost, 0);
    const branch = (b: string) => ({ available: Math.max(0, level - spent), perks: PERKS.filter((p) => p.branch === b).map((p) => ({ perk: p, state: owned.includes(p.code) ? "owned" : "locked" })) });
    return { live: true, branches: { DISCIPLINE: branch("DISCIPLINE"), PATHFINDER: branch("PATHFINDER"), VITALITY: branch("VITALITY") }, owned } as unknown as Parameters<typeof pointLinesOf>[0];
  };
  const one = PERKS.filter((p) => p.cost === 1).slice(0, 2).map((p) => p.code);
  const says = (code: string) => PERKS.find((p) => p.code === code)?.effect;
  eq("the milestone perks say which milestones they pay for", ["P_WAYMARK", "P_SUMMIT", "P_CHEST"].map(says), [
    "A goal's milestone, or a checkpoint, pays 60 XP instead of 40",
    "Finishing a goal, or a roadmap milestone, pays 150 XP instead of 120",
    "Finishing a goal, or a roadmap milestone, also opens a rare chest",
  ]);
  eq("Frog eater says it needs a named task", says("D_FROG"), "When one task is named in today's three, it pays 15% more");
  eq("one number, and when the next comes", [pointLinesOf(treeOf(5, one)), pointLinesOf(treeOf(1, []))], [
    { left: 3, have: "3 skill points", next: "1 more at level 6" },
    { left: 1, have: "1 skill point", next: "1 more at level 2" },
  ]);
  eq("a level undone below what is spent: none left, the next at the first level past it", pointLinesOf(treeOf(1, one)), { left: 0, have: "0 skill points", next: "1 more at level 3" });
  eq("every perk owned: no more to come", pointLinesOf(treeOf(70, PERKS.map((p) => p.code))).next, "Every perk is yours.");
  const page = read("src/components/skills/LifeTree.tsx");
  check("no meter and no weekly cap of a branch's own", !/weekCap|weekCounted|countedXp|nextAt|lt-bar|lt-badge/.test(page));
}

perkPage().then(
  () => {
    console.log(`\nfree-emblem-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
