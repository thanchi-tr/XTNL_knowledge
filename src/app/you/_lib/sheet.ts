/**
 * The character sheet's reads (server only). Everything is real or null:
 * no placeholder figures (honest numbers). Composes cached reads; the one
 * query of its own (Field compositions, for the radar's sources and ghost)
 * is cached under the same tags as the attribute scores it explains.
 *
 * The level is the one level (level-server.ts loadLevel), the shell's and Now's.
 *
 * Life (life-tracks-server.ts) joins in one place each: the radar's
 * sources and its 7-days-ago ghost include the life rows ('Life · Body'),
 * and the Life tracks, goal ladder and purse read the same view. Before
 * launch that view is the not-launched one (every level 0, no rows), so the
 * sheet shows exactly the Fields-only numbers it always did.
 */
import type { Attribute } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cached } from "@/lib/cache";
import { ATTRIBUTES, ATTRIBUTE_META, emptyComposition, type Composition } from "@/lib/attributes";
import { effectiveFieldComposition } from "@/lib/attribute-inference";
import { FIELD_TIERS, fieldTier } from "@/lib/field-tier";
import type { GoalLadder } from "@/lib/goals";
import { loadGoalLadder } from "@/lib/goals-server";
import { rungOf } from "@/lib/habit";
import { addDays, todayKey, type DayKey } from "@/lib/life-day";
import { isLaunched, lifeLaunchDay, type TrackCurve } from "@/lib/life-economy";
import { emptyLifeLedger, lifeContributionsAt, notLaunchedView, type LifeTracksView } from "@/lib/life-tracks";
import { loadLifeLedger, loadLifeTracks } from "@/lib/life-tracks-server";
import { getMasteryBalance } from "@/lib/mastery";
import { loadFieldTree } from "@/lib/queries";
import { loadProgression } from "@/lib/skill-effects";
import { SKILL_POOL, getSkill } from "@/lib/skill-pool";
import { getGhostLevelsFromDaysAgo, readProgress } from "@/lib/snapshot";
import { computeTitle, dominantAttribute } from "@/lib/titles";
import { MASTERY_LEVEL, fieldBreadth } from "@/lib/xp";
import { levelsAt } from "@/lib/level";
import { loadLevel } from "@/lib/level-server";
import type { LevelView } from "@/lib/reward-types";
import { crestMaterial, type Material } from "@/lib/materials";
import { themeFor } from "@/lib/attribute-themes";
import { sidesFor } from "@/lib/skill-form";
import { readyEmblems } from "@/components/skills/ladder";
import type { RungCounts } from "@/components/home/GoalLadder";
import {
  ghostScores,
  knowledgeRow,
  lifeCompositions,
  lifeNoteDue,
  mainSourceOf,
  radarLayout,
  sourceLabel,
  titleDistance,
  topAttributes,
  type FieldComposition,
  type FieldLevelRow,
  type KnowledgeRow,
  type RadarLayout,
  type TitleDistance,
  type TopAttribute,
} from "@/components/home/sheet-math";


/**
 * Every Field's effective composition and what it gives the attributes (the
 * attribute substrate): its breadth from its Domain levels (xp.ts
 * fieldBreadth, as skill-effects.ts loadFieldRows reads it), never the stored
 * depth-first Field level, which rides along as `fieldLevel` for the ghost.
 */
export async function loadFieldCompositions(): Promise<FieldComposition[]> {
  return cached("you:fieldCompositions", ["fields", "ideas"], async () => {
    const fields = await prisma.field.findMany({
      relationLoadStrategy: "join",
      select: {
        name: true,
        level: true,
        attributes: { select: { attribute: true, weight: true } },
        domains: { select: { level: true, totalPoints: true, attributes: { select: { attribute: true, weight: true } } } },
      },
    });
    return fields.map((f) => {
      const own = emptyComposition();
      for (const a of f.attributes) own[a.attribute] = a.weight;
      const domains = f.domains
        .filter((d) => d.attributes.length > 0)
        .map((d) => {
          const composition = emptyComposition();
          for (const a of d.attributes) composition[a.attribute] = a.weight;
          return { composition: composition as Composition, totalPoints: d.totalPoints };
        });
      return {
        name: f.name,
        level: fieldBreadth(f.domains.map((d) => d.level)),
        composition: effectiveFieldComposition(own as Composition, domains),
        fieldLevel: f.level,
      };
    });
  });
}

export interface SheetData {
  level: number;
  /** 0..1 toward level + 1. */
  progress: number;
  /** The same level with its XP, for the level bar. */
  levelView: LevelView;
  material: Material;
  title: string;
  epithet: string;
  transcendent: boolean;
  dominant: Attribute | null;
  distance: TitleDistance;
  balance: number;
  mastered: number;
  owned: number;
  poolSize: number;
  ready: { code: string; name: string; rank: string; cost: number; more: number } | null;
  knowledge: KnowledgeRow;
  radar: RadarLayout;
  hasGhost: boolean;
  top: TopAttribute[];
  tiers: { established: number; highest: string | null; highestField: string | null };
  /** Fields with a card or points in them: the count on the way to Skills. */
  fieldsInUse: number;
  /** The life day the sheet was read on. */
  today: DayKey;
  /** The life tracks (the not-launched view before launch: levels 0, no rows, no edges). */
  life: LifeTracksView;
  /** Open goals and goals closed in the last 30 days; null when they could not be read. */
  goals: GoalLadder | null;
  /** Recurring tasks by habit rung; null when they could not be read. */
  rungs: RungCounts | null;
  /** Show 'Life now counts toward your character': launched within the last 14 days (lifeNoteDue). */
  lifeNote: boolean;
}

/** Habit strengths: how many stand on each rung. */
function countRungs(strengths: readonly number[]): RungCounts {
  const out: RungCounts = { Seeded: 0, Forming: 0, Established: 0, Automatic: 0 };
  for (const s of strengths) out[rungOf(s)] += 1;
  return out;
}

/**
 * Life rows as they stood on `day` (for the radar's ghost); none when life did not count then. On the curve the
 * sheet reads today (blueprint P3), so a curve flip inside the week is never drawn as growth.
 */
async function lifeRowsOn(userId: string, day: DayKey, curve: TrackCurve): Promise<FieldLevelRow[]> {
  if (!isLaunched(day)) return [];
  const ledger = await loadLifeLedger(userId).catch(() => emptyLifeLedger());
  return lifeContributionsAt(ledger, day, curve).map((c) => ({ name: c.fieldName, level: c.level }));
}

export async function loadSheet(userId: string, now: Date = new Date()): Promise<SheetData> {
  const [progression, levelView, balance, tree, ghosts, compositions, life, goals, habits] = await Promise.all([
    loadProgression(userId),
    loadLevel(userId),
    getMasteryBalance(userId),
    loadFieldTree(),
    getGhostLevelsFromDaysAgo(7),
    loadFieldCompositions().catch(() => [] as FieldComposition[]),
    // A failed life read shows the Fields-only sheet (as the shell does), never invented levels.
    loadLifeTracks(userId).catch((err: unknown) => {
      console.error("[you] life tracks unavailable", err);
      return notLaunchedView(todayKey(now));
    }),
    loadGoalLadder(userId).catch((err: unknown) => {
      console.error("[you] goal ladder unavailable", err);
      return null;
    }),
    readProgress(userId, { scope: ["habits"] }).catch(() => null),
  ]);

  const today = life.today;
  const fieldRows = tree.map((f) => ({ name: f.name, level: f.level }));
  const weekAgo: FieldLevelRow[] = ghosts.map((g) => ({ name: g.fieldName, level: g.level }));
  const { level, progress } = levelView;
  // Titles are earned once: counted from the Ultimates you own, not the ones equipped.
  const ultimates = progression.ownedCodes.filter((c) => getSkill(c)?.rank === "ULTIMATE").length;
  // Blueprint P28: the title and its epithet read the traits at full condition (titles never drop); the radar, the
  // ready callout and the top traits read the traits now. The same scores while condition decay is off.
  const title = computeTitle(level, progression.fullScores, ultimates);
  const transcendent = ultimates > 0;

  // The radar's sources: every Field, then the life rows at the levels the attributes read.
  const sources = [...compositions, ...lifeCompositions(life.contributions)];
  // The ghost needs the Fields' week-old snapshot: without it there is no honest "then". The
  // life rows then come from the same ledger (none for a day before launch: life fed nothing).
  const lifeWeekAgo = life.launched && weekAgo.length > 0 ? await lifeRowsOn(userId, addDays(today, -7), life.curve) : [];
  const ghost = compositions.length > 0 ? ghostScores(progression.scores, sources, [...weekAgo, ...lifeWeekAgo]) : null;
  const axes = ATTRIBUTES.map((a) => ({
    attribute: a,
    label: ATTRIBUTE_META[a].label,
    value: progression.scores[a],
    sides: sidesFor(a),
    hue: themeFor(a).color,
  }));

  const ctx = { scores: progression.scores, ownedCodes: progression.ownedCodes, balance, modifiers: progression.modifiers };
  const ready = readyEmblems(ctx);

  const mastered = tree.reduce((n, f) => n + f.domains.reduce((m, d) => m + d.ideas.filter((i) => i.level >= MASTERY_LEVEL).length, 0), 0);
  const establishedFrom = FIELD_TIERS.find((t) => t.tier === "ESTABLISHED")?.from ?? 3;
  const best = [...fieldRows].sort((a, b) => b.level - a.level)[0];

  return {
    level,
    progress,
    levelView,
    material: crestMaterial(level, transcendent),
    title: title.rank,
    epithet: title.epithet,
    transcendent,
    dominant: dominantAttribute(progression.fullScores),
    distance: titleDistance(levelsAt(levelView), transcendent),
    balance,
    mastered,
    owned: progression.ownedCodes.length,
    poolSize: SKILL_POOL.length,
    ready: ready[0]
      ? { code: ready[0].code, name: ready[0].name, rank: ready[0].rank, cost: ready[0].masteryCost, more: ready.length - 1 }
      : null,
    knowledge: knowledgeRow(fieldRows, weekAgo),
    radar: radarLayout(axes, ghost),
    hasGhost: ghost !== null,
    top: topAttributes(progression.scores, ghost, (a) => sourceLabel(mainSourceOf(a, sources))),
    tiers: {
      established: fieldRows.filter((f) => f.level >= establishedFrom).length,
      highest: best && best.level > 0 ? fieldTier(best.level).label : null,
      highestField: best && best.level > 0 ? best.name : null,
    },
    fieldsInUse: tree.filter((f) => f.domains.some((d) => d.totalPoints > 0 || d.ideas.length > 0)).length,
    today,
    life,
    goals,
    rungs: habits?.habits ? countRungs(habits.habits.rows.map((r) => r.strength)) : null,
    lifeNote: lifeNoteDue(life.launched, lifeLaunchDay(), today),
  };
}
