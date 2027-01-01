/**
 * A level's gift and the free emblems it can be (reward plan §3.3), the first emblem that needs no trait, and the perk page's one pool (§4.10).
 *
 *   §1 the offer: its order, the upgrade line, no kind twice, the top
 *   §2 a pick: the picks left, the slot, a double tap, two devices
 *   §2a the gift: which objects, when a guard, one for a level, the same twice
 *   §2b what one emblem says it does, in the loadout it is in
 *   §3 what one does on its own: each of the first codes, every tier's whole number, no trait asked
 *   §4 the trait gate: only Pure tier I is open
 *   §5 the wiring: the lock, the row, the words
 *   §5b the Emblems page: empty, one waiting, within reach, yours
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
import { NO_TALLY, wonOf, type CollectRow } from "../src/lib/collection";
import type { CollectFacts, Tally, TopicId } from "../src/lib/collection-types";
import { GIFT_UNREAD, giftLevel, giftOffer, giftsLeft, planGift, type GiftGround } from "../src/lib/level-gift";
import { LOADOUT_SLOTS } from "../src/lib/loadout";
import { objectById, objectsOf } from "../src/lib/topics";
import { resolveResonance } from "../src/lib/loadout-sets";
import { emblemGrantOf, emblemTruthOf, fullStrengthWords, inLoadoutWords, outdoneBy } from "../src/lib/modifier-display";
import { NEUTRAL_MODIFIERS, foldEffects, meetsRequirements, needsTrait, runKept, unlockBlockers, type ActiveModifiers } from "../src/lib/skill-gates";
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

console.log("— §2a the gift —");
{
  const FACTS = { tasks: [], cards: [], sessions: [], goals: [], places: { n: 0, deeds: 0, days: null }, backs: [], checks: [], quotes: [] } as unknown as CollectFacts;
  const D = "2027-01-20";
  const row = (dedupeKey: string, detail: string, qty = 1): CollectRow => ({ dedupeKey, day: D, qty, detail });
  const giftRow = (level: number, id: string, qty = 1) => row(`gift:${level}`, id, qty);
  const did = (deeds: Partial<Record<TopicId, number>>): Tally => ({ ...NO_TALLY, deeds });
  const g = (o: Partial<Omit<GiftGround, "won">> & { rows?: CollectRow[] } = {}): GiftGround => ({ today: D, won: wonOf([], o.rows ?? []), facts: FACTS, tally: did({ music: 30, cooking: 9, home: 2 }), ownedCodes: [], freeCodes: [], cards: true, ...o });
  const topics = (x: GiftGround) => giftOffer(x).map((o) => objectById(o.code)?.topic ?? o.code);
  eq("two objects, of the two shelves most was done for, and one guard", topics(g()), ["music", "cooking", WARD]);
  eq("with no card that can lose a level there is no guard: three objects", topics(g({ cards: false })), ["music", "cooking", "home"]);
  eq("one shelf alone: two of it, and different ones", ((o) => [o.length, o.every((x) => objectById(x.code)?.topic === "music"), o[0].code !== o[1].code])(giftOffer(g({ tally: did({ music: 3 }) })).slice(0, 2)), [2, true, true]);
  eq("nothing done, or the counts not read: nothing is offered, and the gift waits", [giftOffer(g({ tally: did({}), cards: false })), giftOffer(g({ facts: null })), giftsLeft(5, g({ facts: null }))], [[], [], 1]);
  const all = (f: number) => objectsOf("music").filter((o) => o.how === "chest").map((o) => row(`got:${o.id}`, o.name, f));
  const stone = giftOffer(g({ rows: all(1), tally: did({ music: 3 }), cards: false }));
  check("a shelf with its five chest objects there gives one in stone, drawn as such", stone.length === 3 && stone.every((o) => o.show?.finish === 2 && / now in blue agate$/.test(o.name) && o.show.art?.endsWith("-s.webp")), JSON.stringify(stone[0]));
  const spent = objectsOf("music").map((o, i) => giftRow((i + 1) * 5, o.id, 3));
  eq("a shelf with everything in gold gives nothing more: the guard alone", topics(g({ rows: spent, tally: did({ music: 3 }) })), [WARD]);
  check("every offer has a name, a picture and its words", [...giftOffer(g()), ...stone].every((o) => o.name.length > 2 && o.says.length > 10 && (o.show ? (o.show.art ?? "").startsWith("/chest/v2/") && o.show.sub !== null : o.code === WARD)));

  const first = giftOffer(g())[0].code;
  const plan = planGift(first, 5, g());
  check("taken: its level, its finish, none left", plan.ok && !plan.duplicate && plan.level === 5 && plan.finish === 1 && plan.left === 0 && plan.show.id === first, JSON.stringify(plan));
  const after = g({ rows: [giftRow(5, first)] });
  const twice = planGift(first, 5, after);
  check("the same one twice is the first one's result, also with another gift left", twice.ok && twice.duplicate && twice.level === 5 && ((p) => p.ok && p.duplicate && p.left === 1)(planGift(first, 10, after)) && !giftOffer(after).some((o) => o.code === first), JSON.stringify(twice));
  eq("two devices, two different things for one level: the second is refused, an emblem too", [planGift(giftOffer(g())[1].code, 5, after), planPick(WARD, 5, [], 1)], Array(2).fill({ ok: false, error: NO_PICK_LEFT }));
  eq("what is not on offer, and what can't be judged, is refused", [planGift("film-film-reel", 5, g()), planGift(first, 5, g({ facts: null })), planGift(first, 4, g())], [{ ok: false, error: NOT_ON_OFFER }, { ok: false, error: GIFT_UNREAD }, { ok: false, error: NO_PICK_LEFT }]);

  const old = g({ freeCodes: [WARD], ownedCodes: [WARD] });
  eq("a free emblem of before is its level's gift: at 5 none waits, at 10 the one for 10, with the next guard", [giftsLeft(5, old), giftsLeft(10, old), giftLevel(old), giftOffer(old).at(-1)?.code], [0, 1, 10, CLEMENCY]);
  const mixed = { freeCodes: [WARD, CLEMENCY], won: wonOf([], [giftRow(10, first)]) };
  eq("emblems and objects share the levels: each keeps its own, and the next is for the first one free", [freeLevelsOf(mixed.freeCodes, [10]), giftLevel(mixed), giftsLeft(20, mixed), giftLevel({ freeCodes: [], won: wonOf([], [giftRow(5, first), giftRow(10, "cooking-whisk")]) })], [{ [WARD]: 5, [CLEMENCY]: 15 }, 20, 1, 15]);
  eq("a level taken back: what was given stays, and none waits", [giftsLeft(4, after), after.won.objects.has(first)], [0, true]);
}

const progressionOf = (owned: HeldRow[]) => {
  const reads: ProgressionReads = { rows: [], streakBonuses: {}, owned, debuffs: [], boons: [], augments: [], lifeRows: [], basis: null };
  return resolveProgression(reads);
};

console.log("— §2b the truth about one emblem —");
{
  const dividend = skillOf("P_DIVIDEND_LOGIC_T1");
  eq("alone it gives +1%, and says its full +8%", emblemTruthOf(dividend, []), { now: "+1% points for a right answer.", full: "+8%" });
  eq("in a slot already, or about to take a free one: the same", emblemTruthOf(dividend, [dividend]), emblemTruthOf(dividend, []));
  eq("in words", [inLoadoutWords("Every card waits one more day before it fades."), fullStrengthWords("+8%")], ["In your loadout: every card waits one more day before it fades.", "At full strength: +8%. Emblems that belong together make each other stronger."]);
  // A whole set of its own line: the share the loadout gives is the share it says. Its strongest speaks for it: beside
  // that one a weaker one of the line has no figure of its own (outdoneBy, below).
  const set = [dividend, ...SKILL_POOL.filter((s) => s.archetypeCode === "DIVIDEND" && s.code !== dividend.code && s.attributes[0] === "LOGIC")].slice(0, LOADOUT_SLOTS);
  const share = resolveResonance(set).powerShare;
  const top = set.reduce((a, b) => (foldEffects([b]).reviewYieldMultiplier > foldEffects([a]).reviewYieldMultiplier ? b : a));
  const printedTop = (foldEffects([top]).reviewYieldMultiplier - 1) * 100;
  const inSet = emblemTruthOf(top, set);
  const figure = (t: string) => Number(/[+-]?([\d.]+)%/.exec(t)?.[1]);
  check("in a set it gives more than alone, as much as the set gives it", share > 0.15 && figure(inSet.now) > figure(emblemTruthOf(top, []).now) && Math.abs(figure(inSet.now) - printedTop * share) <= 0.5 && (share >= 1) === (inSet.full === null), JSON.stringify([share, inSet]));
  const strong = SKILL_POOL.filter((s) => s.rank === "ULTIMATE").slice(0, LOADOUT_SLOTS);
  check("in the strongest set there is one figure and no second line", resolveResonance(strong).powerShare >= 1 && strong.every((s) => emblemTruthOf(s, strong).full === null));
  const wholes = SKILL_POOL.filter((s) => ["DEGRADATION_WARD", "GRACE_EXTENSION", "STRIKE_TOLERANCE", "COMBO_CEILING"].includes(s.effect.kind));
  check("a whole number is always all of it: no second line, and the words the pick uses", wholes.length > 100 && wholes.every((s) => emblemTruthOf(s, []).full === null && emblemTruthOf(s, []).now === saysOf(s.code)));
  const none = SKILL_POOL.filter((s) => /(^|[^\d.])0%|NaN|undefined|—|;/.test(emblemTruthOf(s, []).now) || !emblemTruthOf(s, []).now.endsWith("."));
  check("every emblem of the pool says a plain sentence, and none says 0%", none.length === 0, none.slice(0, 3).map((s) => `${s.code}: ${emblemTruthOf(s, []).now}`).join(" | "));

  // Only the strongest of a kind counts (foldEffects), so a weaker one never claims an effect beside it.
  const [w1, w2, w3] = line(WARD, 3).map(skillOf);
  const by = (s: Skill, active: Skill[]) => outdoneBy(s, active)?.code ?? null;
  eq("a weaker one is outdone on the bench and in a slot, by the strongest there; that one never is", [by(w1, [w2]), by(w1, [w1, w2]), by(w1, [w1, w2, w3]), by(w2, [w1, w2]), by(w2, [w1]), by(w1, [w1]), by(w1, [])], [w2.code, w2.code, w3.code, null, null, null, null]);
  const twin = skillOf("P_WARD_FAITH_T1");
  eq("of two that are equal the first in the loadout counts; another kind outdoes nothing", [by(w1, [w1, twin]), by(twin, [w1, twin]), by(twin, [w1]), by(w1, [skillOf(CLEMENCY)])], [null, w1.code, w1.code, null]);
  const both = [emblemTruthOf(w1, [w1, w2]), emblemTruthOf(w2, [w1, w2])];
  check(
    "both wards in slots: one of them says twice a week, the other that the stronger one counts; never three saves",
    both[0].now.startsWith("Only the strongest of a kind counts, and Obstinate Ward II already does this or more.") && both[0].full === null && both[1].now === "Twice a week, a card about to drop a level keeps it." && progressionOf([rowOf(w1.code, 0), rowOf(w2.code, 1)]).modifiers.wardCharges === 2,
    JSON.stringify(both)
  );
  const pair = [dividend, skillOf("P_DIVIDEND_LOGIC_T2")];
  check("a paid line's two tiers never stand as two percentages", !/%/.test(emblemTruthOf(pair[0], pair).now) && /%/.test(emblemTruthOf(pair[1], pair).now), JSON.stringify(pair.map((s) => emblemTruthOf(s, pair))));
  const liar = SKILL_POOL.flatMap((s) => set.filter((o) => o.code !== s.code && o.effect.kind === s.effect.kind && outdoneBy(s, [o]) && JSON.stringify(foldEffects([s, o])) !== JSON.stringify(foldEffects([o]))));
  check("an outdone one really adds nothing", liar.length === 0, liar.map((s) => s.code).join(", "));
  const lifting = SKILL_POOL.filter((s) => outdoneBy(s, [w3])).map((s) => ({ now: emblemTruthOf(s, [w3]).now, more: resolveResonance([w3, s]).powerShare > resolveResonance([w3]).powerShare }));
  check("it says when it still makes the others stronger, and only then", lifting.length > 0 && lifting.every((l) => l.now.endsWith("In a slot it would make the others stronger.") === l.more), JSON.stringify(lifting.slice(0, 3)));
  const detailSrc = read("src/components/skills/EmblemDetail.tsx");
  check("the detail, the slot's sheet and the graph's card say 'on' or 'in effect' only for one that is", /Yours for level \{freeLevel\}\.\{outdone \? "" :/.test(detailSrc) && /outdoneBy\(current\.skill, active\) \? \(\s*<Chip>A stronger one counts<\/Chip>/.test(read("src/components/skills/LoadoutGrid.tsx")) && /=== undefined \? "not in a slot" : outdoneBy\([^\n]*\? "a stronger one counts" : null\}/.test(read("src/components/skills/SkillTree.tsx")));

  // The first thing "Within reach" names at 4 MP: it cannot be undone, so it has to do something on the first miss.
  const anchor = skillOf("P_ANCHOR_REBUTTAL_T1");
  const kept = progressionOf([rowOf(anchor.code, 0, 4)]).modifiers.comboRetained;
  eq("an anchor alone keeps at least one of any run, more of a long one, and nothing of none", [0, 1, 10, 30, 100].map((run) => runKept(run, kept)), [0, 1, 1, 1, 3]);
  eq("without an anchor a miss ends the run; a high share still lets a short run fall", [runKept(10, 0), runKept(3, 0.75), runKept(2, 0.75)], [0, 2, 1]);
  eq("and its sentence says so", emblemTruthOf(anchor, []).now, "A wrong answer keeps 3% of your run of right ones, at least one. Cards you rate yourself do not count.");
  check("the engine keeps a run through that rule alone", /const nextCombo = runKept\(combo, modifiers\.comboRetained\);/.test(read("src/lib/srs.ts")) && !/combo \* modifiers/.test(read("src/lib/srs.ts")));
  eq("what an unlock grants names both figures, and a whole number once", [emblemGrantOf(dividend), emblemGrantOf(skillOf(WARD))], ["On its own: +1% points for a right answer. At full strength: +8%.", "Once a week, a card about to drop a level keeps it."]);
  const src = (f: string) => read(`src/components/skills/${f}.tsx`).replace(/\/\*[\s\S]*?\*\//g, "");
  const printed = ["EmblemDetail", "EmblemRows", "EmblemsPage", "SkillTree", "PathLadder", "LoadoutGrid", "LoadoutBar", "LoadoutStrip", "UnlockButton"].filter((f) => /\beffectText\b/.test(src(f)));
  check("no emblem screen prints the full effect by itself", printed.length === 0, printed.join(", "));
}

console.log("— §3 on its own —");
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
  // Round 3 (2027-01-01): a bought emblem's whole number counts in full too; it was cut to one before.
  const everything: ProgressionReads["rows"] = ATTRIBUTES.map((a) => ({ id: a, name: a, level: 999, composition: { ...Object.fromEntries(ATTRIBUTES.map((x) => [x, 0])), [a]: 100 } as never }));
  const boughtWard = (tier: number) =>
    resolveProgression({ rows: everything, streakBonuses: {}, owned: [rowOf(`P_WARD_STUBBORNNESS_T${tier}`, 0, 8)], debuffs: [], boons: [], augments: [], lifeRows: [], basis: null });
  eq("bought wards of tiers 1, 2, 3 and 5 keep 1, 2, 3 and 5 cards a week", [1, 2, 3, 5].map((t) => boughtWard(t).modifiers.wardCharges), [1, 2, 3, 5]);
  const deaf = resolveProgression({ rows: [], streakBonuses: {}, owned: [rowOf("P_WARD_STUBBORNNESS_T5", 0, 8)], debuffs: [], boons: [], augments: [], lifeRows: [], basis: null });
  check("one whose trait is not there still gives nothing", deaf.activeSkills.length === 0 && deaf.modifiers.wardCharges === 0);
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
      ["prisma.$transaction(", "life-complete:", "tx.unlockedSkill.findMany", "giftGround(tx, userId", "planGift(code, level, ground)", "tx.activityEvent.create", "planPick(code, level, rows, ground.won.gifts.length)", "tx.unlockedSkill.updateMany", "tx.unlockedSkill.create"].every((s, i, all) => pick.indexOf(s) > (i ? pick.indexOf(all[i - 1]) : -1))
  );
  check("an object is one COLLECT row by its level that pays nothing; what was done is read before the lock", /source: "COLLECT", sink: "NONE", day: today, occurredAt: now, xp: 0, countsForStreak: false, qty: g\.finish, detail: code, dedupeKey: giftKey\(g\.level\)/.test(pick) && pick.indexOf("readCollectFacts(") > 0 && pick.indexOf("readCollectFacts(") < pick.indexOf("prisma.$transaction("));
  check("an emblem writes a cost of 0 and no MP row; the paid way always writes the cost", /masteryPaid: 0, equippedSlot: p\.slot/.test(pick) && !/masteryLedgerEntry/.test(pick) && /masteryPaid: skill\.masteryCost \}/.test(actions) && SKILL_POOL.every((s) => s.masteryCost >= 1));
  check("the lock is the one the ticks take", /pg_advisory_xact_lock\(hashtext\(\$\{`life-complete:\$\{userId\}`\}::text\)\)/.test(read("src/lib/tasks.ts")));
  check("the rules hold no Prisma, no clock and no randomness", !/from "\.\/prisma"|new Date\(|Date\.now|Math\.random/.test(read("src/lib/free-emblems.ts")));
  const detail = read("src/components/skills/EmblemDetail.tsx");
  check("the detail says whose gift it was", /Yours for level \{freeLevel\}\.\{outdone \? "" : equippedSlot !== undefined \? " Always on\." :/.test(detail));
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  check("package.json: ui:check runs this; free-emblem:check runs it alone", pkg.scripts["ui:suite"].includes("tsx scripts/free-emblem-check.ts") && pkg.scripts["free-emblem:check"] === "tsx scripts/free-emblem-check.ts");
}

async function emblemsPage() {
  console.log("— §5b the Emblems page —");
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }) => void> })._extensions[".css"] = (m) => {
    m.exports = {};
  };
  const { EmblemsPage, nextPickLevel, yoursRows } = await import("../src/components/skills/EmblemsPage");
  const { AllEmblems } = await import("../src/components/skills/AllEmblems");
  const { withinReach } = await import("../src/components/skills/ladder");
  const { createElement: h } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const zero = Object.fromEntries(ATTRIBUTES.map((a) => [a, 0])) as never;
  const pick = async () => ({ ok: true as const });
  const ctxOf = (over: object = {}) => ({ scores: zero, ownedCodes: [] as string[], balance: 0, modifiers: { ...NEUTRAL_MODIFIERS }, ...over });
  const reachRows = (ctx: ReturnType<typeof ctxOf>) => withinReach(ctx).map((r) => ({ code: r.skill.code, words: r.words, state: r.ready ? ("ready" as const) : ("locked" as const) }));
  const draw = (p: { yours?: ReturnType<typeof yoursRows>; ctx?: ReturnType<typeof ctxOf>; next?: { left: number; offer: ReturnType<typeof emblemOffer>; level?: number; nextAt: number }; open?: boolean }) => {
    const ctx = p.ctx ?? ctxOf();
    const fold = h(AllEmblems, { count: SKILL_POOL.length, open: p.open ?? false, children: h("p", null, "the ladder") });
    return renderToStaticMarkup(h(EmblemsPage, { yours: p.yours ?? [], next: p.next ?? { left: 0, offer: [], nextAt: 5 }, reach: reachRows(ctx), decay: null, ctx, equippedByCode: {}, pick, children: fold })).replace(/<!-- -->/g, "");
  };

  eq("the next gift: the next fifth level not used yet", [nextPickLevel(0, 0), nextPickLevel(4, 0), nextPickLevel(5, 1), nextPickLevel(12, 2), nextPickLevel(4, 1)], [5, 5, 10, 15, 10]);
  const empty = draw({});
  check("an empty account: one line and one button, no 0%, no list, no path", empty.includes("Your next gift comes at level 5.") && empty.includes("All 749 emblems") && SKILL_POOL.length === 749 && !/0%|<li|the ladder|Yours|Within reach/.test(empty) && (empty.match(/<button/g) ?? []).length === 1 && /aria-expanded="false"/.test(empty), empty);
  check("open on arrival: the pool is there", /aria-expanded="true"/.test(draw({ open: true })) && draw({ open: true }).includes("the ladder"));
  const one = draw({ next: { left: 1, offer: emblemOffer({ ownedCodes: [] }), level: 5, nextAt: 10 } });
  check("one waiting: said, with the button that opens the pick", one.includes("A gift for level 5 is waiting.") && /<button aria-haspopup="dialog"[^>]*class="btn btn-primary lg">Pick a gift<\/button>/.test(one), one);
  const none = draw({ next: { left: 1, offer: [], level: 5, nextAt: 10 } });
  check("one waiting with nothing to choose from yet: said, and no button to an empty list", none.includes("A gift for level 5 waits until there is something to choose.") && !none.includes("Pick a gift") && draw({ next: { left: 2, offer: emblemOffer({ ownedCodes: [] }), level: 5, nextAt: 15 } }).includes("2 gifts are waiting."), none);

  eq("nothing done yet: nothing is within reach", withinReach(ctxOf()), []);
  const mp = withinReach(ctxOf({ balance: 1.5 }));
  check("a little MP: at most three, each says what is missing, none is ready", mp.length > 0 && mp.length <= 3 && mp.every((r) => !r.ready && /\d of \d+ MP/.test(r.words) && !/%/.test(r.words)), JSON.stringify(mp.map((r) => r.words)));
  const rich = withinReach(ctxOf({ balance: 500 }));
  check("enough of it: three ready ones, each with its price", rich.length === 3 && rich.every((r) => r.ready && /^Ready for \d/.test(r.words)), JSON.stringify(rich.map((r) => r.words)));

  const st = progressionOf([rowOf(WARD, 0), rowOf(CLEMENCY, null)]);
  const yours = yoursRows(st);
  eq("yours: a free one says Always on and what it does; on the bench it says what it waits for", yours.map((r) => [r.code, r.words]), [
    [WARD, "Always on. Once a week, a card about to drop a level keeps it."],
    [CLEMENCY, "Always on once it has a slot."],
  ]);
  const wards = (...slots: (number | null)[]) => yoursRows(progressionOf(line(WARD, 2).map((c, i) => rowOf(c, slots[i])))).map((r) => r.words);
  check(
    "after the raise the weaker ward says the stronger one counts, on the bench and in a slot, and never 'Always on'",
    [wards(null, 0), wards(1, 0)].every((w) => w.length === 2 && w.filter((t) => /^Always on\. Twice a week/.test(t)).length === 1 && w.filter((t) => /^Only the strongest of a kind counts, and Obstinate Ward II /.test(t)).length === 1),
    JSON.stringify([wards(null, 0), wards(1, 0)])
  );
  const full = draw({ yours });
  check("with some owned: they come first, then the way to arrange them, then what is next", full.indexOf(">Yours<") > 0 && full.indexOf(">Yours<") < full.indexOf("Arrange them") && full.indexOf("Arrange them") < full.indexOf("Your next gift") && /href="\/you\/loadout"/.test(full) && (full.match(/class="em-row"/g) ?? []).length === 2, full);
  const grid = read("src/components/skills/LoadoutGrid.tsx");
  check("Loadout's two ways to the paths open the pool: 'See the paths' at the paths, 'Unlock more' from the top", /href="\/skills\?all=1#all"[^>]*>\s*See the paths/.test(grid) && /href="\/skills\?all=1">\s*Unlock more/.test(grid) && !/href="\/skills"/.test(grid));
  const css = read("src/components/skills/skills.css");
  check("rows are 64 high, the fold's button 48, two columns from 760 only with emblems of your own", /\.em-row \{[^}]*min-height: 64px/.test(css) && /\.em-fold \{[^}]*min-height: 48px/.test(css) && /\.em\[data-yours\] \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/.test(css) && /\.em \{[^}]*max-width: 976px/.test(css));
  const screen = read("src/components/skills/SkillsScreen.tsx");
  check("the pool opens by itself for a path, the graph, an emblem and for all of them", /open=\{requested !== null \|\| view === "graph" \|\| open\}/.test(screen) && /open=\{Boolean\(emblem \|\| all\)\}/.test(read("src/app/skills/page.tsx")));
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
    "A goal's milestone, or a checkpoint, pays 120 XP instead of 80",
    "Finishing a goal, or a roadmap milestone, pays 325 XP instead of 250",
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

emblemsPage()
  .then(perkPage)
  .then(
  () => {
    console.log(`\nfree-emblem-check: ${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
