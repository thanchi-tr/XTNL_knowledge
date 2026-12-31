/**
 * The Emblems page above its fold, from what was read (SkillsScreen reads it; the fold is its child):
 *
 *   yoursRows(progression)       the owned ones as rows, each with what it does now
 *   nextPickLevel(level, taken)  the level the next free emblem comes at
 *   <EmblemsPage/>               Yours · Next · Within reach, each only with something in it (Next always has its line)
 */
import type { ReactNode } from "react";
import Link from "next/link";
import { LEVELS_PER_PICK, picksOf } from "@/lib/level";
import { emblemTruthOf, inSlotWords, outdoneBy } from "@/lib/modifier-display";
import type { ProgressionState } from "@/lib/skill-effects";
import { depthOf } from "@/lib/skill-form";
import type { Skill } from "@/lib/skill-pool";
import { PartFailed } from "@/components/shell/PartFailed";
import { LOADOUT_PATH } from "@/components/shell/nav";
import { Icon } from "@/components/ui/Icon";
import { EmblemNext, type EmblemNextProps } from "./EmblemNext";
import { EmblemRows, type EmblemRow } from "./EmblemRows";
import type { LadderContext } from "./ladder";

/** The owned ones as rows: those in a slot by slot, then the rest, deepest first. Each says what it does now. */
export function yoursRows(p: Pick<ProgressionState, "loadout" | "benchedSkills" | "activeSkills" | "freeCodes" | "frozen">): EmblemRow[] {
  const free = new Set(p.freeCodes);
  const says = (s: Skill, slot: boolean, active: boolean): string => {
    const now = emblemTruthOf(s, p.activeSkills).now;
    if (p.frozen[s.code]) return p.frozen[s.code];
    if (slot && !active) return "Resting until its trait is back.";
    // Beside a stronger one of its kind it is not "on", in a slot or not.
    if (outdoneBy(s, p.activeSkills)) return now;
    if (!slot) return free.has(s.code) ? "Always on once it has a slot." : `Not in a slot. ${inSlotWords(now)}`;
    return free.has(s.code) ? `Always on. ${now}` : now;
  };
  return [
    ...p.loadout.flatMap((e) => (e ? [{ code: e.skill.code, words: says(e.skill, true, e.active), state: "owned" as const }] : [])),
    ...[...p.benchedSkills].sort((a, b) => depthOf(b) - depthOf(a) || a.name.localeCompare(b.name)).map((s) => ({ code: s.code, words: says(s, false, false), state: "owned" as const })),
  ];
}

/** The level the next free emblem comes at: the first one not reached yet, past those already taken. */
export const nextPickLevel = (level: number, taken: number): number => (Math.max(picksOf(level), taken) + 1) * LEVELS_PER_PICK;

export type NextPart = Omit<EmblemNextProps, "pick">;

/** The page above the fold, from what was read (the fold is its child, so a fixture can draw it without one). */
export function EmblemsPage({
  yours,
  next,
  reach,
  decay,
  ctx,
  equippedByCode,
  pick,
  children,
}: {
  yours: readonly EmblemRow[];
  /** Null: it could not be read. */
  next: NextPart | null;
  reach: readonly EmblemRow[];
  /** The near decay date in words, under "Within reach". */
  decay: string | null;
  ctx: LadderContext;
  equippedByCode: Record<string, number>;
  pick: EmblemNextProps["pick"];
  children?: ReactNode;
}) {
  const alone = yours.length === 0 && reach.length === 0;
  return (
    <div className="em" data-yours={yours.length > 0 ? "" : undefined}>
      {yours.length > 0 && (
        <section className="em-yours" aria-labelledby="em-yours">
          <h2 id="em-yours">Yours</h2>
          <EmblemRows rows={yours} ctx={ctx} equippedByCode={equippedByCode} labelledBy="em-yours" />
          <Link className="em-link" href={LOADOUT_PATH}>
            Arrange them
            <Icon name="chev" size={16} />
          </Link>
        </section>
      )}
      <div className="em-side">
        <section aria-labelledby="em-next">
          <h2 id="em-next" className={alone ? "sr-only" : undefined}>
            Next
          </h2>
          {next ? <EmblemNext {...next} pick={pick} /> : <PartFailed />}
        </section>
        {reach.length > 0 && (
          <section aria-labelledby="em-reach">
            <h2 id="em-reach">Within reach</h2>
            <EmblemRows rows={reach} ctx={ctx} equippedByCode={equippedByCode} labelledBy="em-reach" />
            {decay && <p className="em-note">{decay}</p>}
          </section>
        )}
      </div>
      {children}
    </div>
  );
}
