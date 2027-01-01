/**
 * You › Emblems (the nav label since D6; the route stays /skills). From the top: the emblems you own with what each does
 * now, when the next free one comes, the few within reach, and one button for all of them. Behind that button stands the
 * whole pool as it was: the path chips, the path header on its sky, the rank ladder (or the graph, ?view=graph) and
 * Attest mastery. Shared by /skills (which opens on the default path) and /skills/[attribute].
 *
 * A part with nothing in it is not drawn, so an account with no emblem and no points sees two lines.
 */
import Link from "next/link";
import type { Attribute } from "@prisma/client";
import { pickFreeEmblem } from "@/app/actions/skills";
import { attributeSlug } from "@/lib/attribute-themes";
import { freeLevelsOf } from "@/lib/free-emblems";
import { readGifts } from "@/lib/level-gift-server";
import { loadLevel } from "@/lib/level-server";
import { addDays, todayKey } from "@/lib/life-day";
import { getMasteryBalance, loadNextDecayDay, masteryDecayNotice } from "@/lib/mastery";
import { loadProgressRates } from "@/lib/progress-rate";
import { loadEmblemPicks, loadProgression } from "@/lib/skill-effects";
import { SKILL_POOL } from "@/lib/skill-pool";
import { getCurrentUserId } from "@/lib/user";
import { Icon } from "@/components/ui/Icon";
import { ShellTitle } from "@/components/shell/ShellTitle";
import { shortDayLabel } from "@/components/home/sheet-math";
import { defaultPath, pathSummary, withinReach, type LadderContext } from "./ladder";
import { PathChips } from "./PathChips";
import { PathHeader } from "./PathHeader";
import { PathLadder } from "./PathLadder";
import { PathView } from "./PathView";
import { EffectsNotice } from "./ActiveEffects";
import { AttestationForm } from "./AttestationForm";
import { AllEmblems } from "./AllEmblems";
import { EmblemsPage, nextPickLevel, yoursRows, type NextPart } from "./EmblemsPage";

/** A decay date this close stands with the emblems it is about, not inside the fold. */
const DECAY_NEAR_DAYS = 7;

export async function loadSkillsContext() {
  const userId = getCurrentUserId();
  const [progression, balance, gifts] = await Promise.all([
    loadProgression(userId),
    getMasteryBalance(userId),
    // The gifts that were an object: they say which level each free emblem was for. Unread, the emblems count alone.
    readGifts(userId).catch(() => []),
  ]);
  const ctx: LadderContext = {
    scores: progression.scores,
    ownedCodes: progression.ownedCodes,
    balance,
    modifiers: {
      resonancePercent: progression.modifiers.resonancePercent,
      attributePenaltyPercent: progression.modifiers.attributePenaltyPercent,
    },
    // Blueprint P28 (D24b): the frozen emblems, only when there are any (never while condition decay is off).
    ...(Object.keys(progression.frozen).length > 0 ? { frozen: progression.frozen } : {}),
    ...(progression.activeSkills.length > 0 ? { active: progression.activeSkills.map((e) => e.code) } : {}),
    ...(progression.freeCodes.length > 0 ? { free: freeLevelsOf(progression.freeCodes, gifts.map((g) => g.level)) } : {}),
  };
  const equippedByCode: Record<string, number> = {};
  for (const e of progression.loadout) if (e) equippedByCode[e.skill.code] = e.slot;
  return { userId, progression, ctx, equippedByCode, taken: progression.freeCodes.length + gifts.length };
}

async function loadNext(userId: string, taken: number): Promise<NextPart | null> {
  try {
    const { level } = await loadLevel(userId);
    const picks = await loadEmblemPicks(userId, level);
    return { left: picks.left, offer: picks.offer, level: picks.level, nextAt: nextPickLevel(level, taken) };
  } catch (err) {
    console.error("[emblems] the next gift unavailable", err);
    return null;
  }
}

export async function SkillsScreen({ attribute: requested, view, open = false }: { attribute: Attribute | null; view: "ladder" | "graph"; /** The address asks for the pool to be open (an emblem named, or all of them). */ open?: boolean }) {
  const { userId, progression, ctx, equippedByCode, taken } = await loadSkillsContext();
  const summary = pathSummary(ctx);
  const attribute = requested ?? defaultPath(ctx, summary);
  const near = withinReach(ctx);
  const [next, rates, decayDay] = await Promise.all([
    loadNext(userId, taken),
    view === "graph" ? loadProgressRates(userId) : null,
    // Idle MP erodes only while an emblem could be bought (mastery.ts decayStaleMastery): then the page says when.
    near.some((r) => r.ready) ? loadNextDecayDay(userId) : null,
  ]);
  const decay = decayDay ? masteryDecayNotice(shortDayLabel(decayDay)) : null;
  const decayNear = decayDay !== null && decayDay <= addDays(todayKey(), DECAY_NEAR_DAYS);
  const base = `/skills/${attributeSlug(attribute)}`;

  return (
    <>
      <ShellTitle eyebrow="You" title="Emblems" />
      <EmblemsPage
        yours={yoursRows(progression)}
        next={next}
        reach={near.map((r) => ({ code: r.skill.code, words: r.words, state: r.ready ? "ready" : "locked" }))}
        decay={decayNear ? decay : null}
        ctx={ctx}
        equippedByCode={equippedByCode}
        pick={pickFreeEmblem}
      >
        <AllEmblems count={SKILL_POOL.length} open={requested !== null || view === "graph" || open}>
          <PathChips current={attribute} summary={summary} />
          <PathHeader attribute={attribute} summary={summary[attribute]} balance={ctx.balance} notice={decayNear ? null : decay} />
          <EffectsNotice debuffs={progression.debuffs} boons={progression.boons} />

          {view === "graph" ? (
            <>
              <PathView
                attribute={attribute}
                ctx={ctx}
                equippedByCode={equippedByCode}
                masteryPerDay={rates?.masteryPerDay ?? null}
                scorePerDay={rates?.scorePerDay ?? null}
              />
              <p className="t-meta" style={{ marginTop: 10 }}>
                <Link className="link" href={`${base}#all`}>
                  Back to the ladder
                </Link>
              </p>
            </>
          ) : (
            <>
              <PathLadder attribute={attribute} ctx={ctx} equippedByCode={equippedByCode} />
              <p className="t-meta" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Icon name="tree" size={16} />
                The graph shows the lineages as the tree they are; its nodes are keyboard-focusable.{" "}
                <Link className="link" href={`${base}?view=graph#all`}>
                  Open graph
                </Link>
              </p>
            </>
          )}

          <div style={{ marginTop: 20, maxWidth: 640 }}>
            <AttestationForm />
          </div>
        </AllEmblems>
      </EmblemsPage>
    </>
  );
}
