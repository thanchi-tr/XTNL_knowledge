"use client";

/**
 * Emblems as rows, 64 px each: the coin, the name, and one line in words (what it does now, or what it still needs). A row
 * opens the emblem's detail, the same sheet the ladder opens. More than `most` fold behind "Show all".
 */
import { useState } from "react";
import { LOADOUT_SLOTS } from "@/lib/loadout";
import { depthOf } from "@/lib/skill-form";
import { getSkill } from "@/lib/skill-pool";
import { Button } from "@/components/ui/Button";
import { EmblemCoin } from "@/components/ui/Crest";
import type { LadderContext } from "./ladder";
import { EmblemDetailSheet } from "./EmblemDetail";
import { SkillLogo } from "./SkillLogo";

export interface EmblemRow {
  code: string;
  /** "+1% points for a right answer.", "Logic 12 of 14". */
  words: string;
  state: "owned" | "ready" | "locked";
}

interface Props {
  rows: readonly EmblemRow[];
  ctx: LadderContext;
  /** skillCode → 0-based slot. */
  equippedByCode: Record<string, number>;
  /** The heading's id. */
  labelledBy: string;
  most?: number;
}

export function EmblemRows({ rows, ctx, equippedByCode, labelledBy, most = LOADOUT_SLOTS }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const open = picked ? (getSkill(picked) ?? null) : null;
  const used = new Set(Object.values(equippedByCode));
  const freeSlot = Array.from({ length: LOADOUT_SLOTS }, (_, i) => i).find((i) => !used.has(i));
  const shown = all ? rows : rows.slice(0, most);
  return (
    <>
      <ul className="em-rows" aria-labelledby={labelledBy}>
        {shown.map((r) => {
          const skill = getSkill(r.code);
          if (!skill) return null;
          return (
            <li key={r.code}>
              <button type="button" className="em-row" data-emblem={r.code} data-state={r.state} aria-haspopup="dialog" onClick={() => setPicked(r.code)}>
                <EmblemCoin rank={skill.rank} depth={depthOf(skill)} size={40} state={r.state}>
                  <SkillLogo skill={skill} size={24} animated={false} />
                </EmblemCoin>
                <span>
                  <b>{skill.name}</b>
                  <span>{r.words}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {rows.length > most && (
        <Button variant="quiet" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </Button>
      )}
      <EmblemDetailSheet skill={open} ctx={ctx} equippedSlot={open ? equippedByCode[open.code] : undefined} freeSlot={freeSlot} onClose={() => setPicked(null)} />
    </>
  );
}
