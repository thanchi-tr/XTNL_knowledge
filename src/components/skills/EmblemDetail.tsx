"use client";

/**
 * One emblem, in full (final-you.html ?detail=1): the rank-material chip,
 * the 88 px coin, what it does in this loadout (modifier-display emblemTruthOf), every requirement as a meter (kept when
 * met), the cost with the balance before → after, and the two-step gold
 * unlock. Owned emblems say where they sit and offer Equip (Tier 0). Blueprint P28 (D24b): an owned emblem frozen by
 * an idle attribute's condition says so ("Frozen · Body 12 days idle · a Body tick thaws it (Physical 120)") and that it
 * stays owned and one practice thaws it, with nothing to unlock again.
 *
 *   <EmblemDetail skill ctx equippedSlot? freeSlot?/>    the body (the graph's side panel from 1024)
 *   <EmblemDetailSheet skill? … onClose/>                the same body in the one Sheet
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { equipSkill } from "@/app/actions/skills";
import { ATTRIBUTE_META } from "@/lib/attributes";
import { mark } from "@/lib/celebrate";
import type { FreeLevels } from "@/lib/free-emblems";
import { emblemTruthOf, fullStrengthWords, inLoadoutWords, outdoneBy } from "@/lib/modifier-display";
import { RANK_MATERIAL } from "@/lib/materials";
import { depthOf } from "@/lib/skill-form";
import type { Skill } from "@/lib/skill-pool";
import { RANK_META } from "@/lib/skill-visuals";
import { FROZEN_NOTE } from "@/lib/skill-decay";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { EmblemCoin } from "@/components/ui/Crest";
import { CurrencyGlyph } from "@/components/ui/Icon";
import { Meter } from "@/components/ui/Meter";
import { Sheet } from "@/components/ui/Sheet";
import { cx } from "@/components/ui/cx";
import { ActionError } from "@/components/home/ActionError";
import { mpFigure } from "@/components/home/sheet-math";
import { reach } from "@/lib/reach";
import { activeEmblems, formatReq, nodeState, requirementsOf, type LadderContext, type Requirement } from "./ladder";
import { SkillLogo } from "./SkillLogo";
import { UnlockButton } from "./UnlockButton";

const fig = (v: number) => v.toLocaleString("en-GB", { maximumFractionDigits: 1 });
/** A requirement's figure: MP exactly (a balance of 3.96 is not 4), a score to one decimal. */
const haveOf = (r: Requirement) => (r.kind === "mastery" ? mpFigure(r.have) : fig(r.have));

interface DetailProps {
  skill: Skill;
  ctx: LadderContext & FreeLevels;
  /** 0-based slot when equipped. */
  equippedSlot?: number;
  /** The first empty slot, for Equip. */
  freeSlot?: number;
  onDone?: () => void;
  /** The Sheet already titles itself with the name. */
  showName?: boolean;
}

export function EmblemDetail({ skill, ctx, equippedSlot, freeSlot, onDone, showName = true }: DetailProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [equipError, setEquipError] = useState<string | null>(null);
  const state = nodeState(skill, ctx);
  const reqs = requirementsOf(skill, ctx);
  const open = reqs.filter((r) => !r.met).length;
  const depth = depthOf(skill);
  const material = RANK_MATERIAL[skill.rank];
  const paths = skill.attributes.map((a) => ATTRIBUTE_META[a].label).join(" and ");
  const freeLevel = state === "owned" ? ctx.free?.[skill.code] : undefined;
  const active = activeEmblems(ctx);
  const truth = emblemTruthOf(skill, active);
  const outdone = outdoneBy(skill, active) !== undefined;
  const frozen = state === "owned" ? (ctx.frozen?.[skill.code] ?? null) : null;

  function equip() {
    if (freeSlot === undefined) return;
    setEquipError(null);
    startTransition(async () => {
      const res = await reach(() => equipSkill(skill.code, freeSlot));
      if (!res.ok) {
        setEquipError(res.error);
        return;
      }
      void mark({ kind: "equip", id: `equip:${skill.code}:${freeSlot}`, text: `${skill.name} equipped in slot ${freeSlot + 1}` });
      router.refresh();
      onDone?.();
    });
  }

  return (
    <div className="dt-body">
      <span className={cx("chip", "dt-mat", material)}>
        {RANK_META[skill.rank].label} · depth {depth}
      </span>
      <div className="dt-art" style={{ marginTop: 10 }}>
        <EmblemCoin rank={skill.rank} depth={depth} size={88} state={state === "owned" ? "owned" : state === "ready" ? "ready" : "locked"}>
          <SkillLogo skill={skill} size={50} animated={false} />
        </EmblemCoin>
        <div style={{ minWidth: 0 }}>
          {showName && <h3>{skill.name}</h3>}
          <div className="t-epithet">{paths} path</div>
        </div>
      </div>
      <p className="dt-now">{inLoadoutWords(truth.now)}</p>
      {truth.full && <p className="dt-full">{fullStrengthWords(truth.full)}</p>}
      <p className="t-meta" style={{ marginTop: 4 }}>
        {skill.flavour}
      </p>

      {state === "owned" ? (
        <div style={{ marginTop: 14 }}>
          <Chip tone="kept" icon="check">
            {equippedSlot !== undefined ? `Owned · in slot ${equippedSlot + 1}` : "Owned · on the bench"}
          </Chip>
          {freeLevel !== undefined && (
            <p className="t-meta" style={{ marginTop: 6 }}>
              Yours for level {freeLevel}.{outdone ? "" : equippedSlot !== undefined ? " Always on." : " Always on once it has a slot."}
            </p>
          )}
          {frozen && (
            <div style={{ marginTop: 8 }}>
              <Chip tone="held" held="freeze" className="frozen-chip">
                {frozen}
              </Chip>
              <p className="t-meta" style={{ marginTop: 6 }}>
                {FROZEN_NOTE}
              </p>
            </div>
          )}
          {equippedSlot === undefined && (
            <div style={{ marginTop: 12 }}>
              {freeSlot !== undefined ? (
                <Button variant="secondary" block onClick={equip} disabled={isPending}>
                  {isPending ? "Equipping…" : `Equip in slot ${freeSlot + 1}`}
                </Button>
              ) : (
                <Button variant="secondary" block href="/you/loadout">
                  All ten slots are full: open Loadout
                </Button>
              )}
              {equipError && <ActionError className="dt-note">{equipError}</ActionError>}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="t-eyebrow" style={{ marginTop: 14 }}>
            Requirements
          </div>
          {reqs.map((r) => (
            <div key={r.key} className={cx("req", r.met && "met")}>
              <div className="rl">
                <b>{r.label}</b>
                <span className="fig num">
                  {r.kind === "prerequisite"
                    ? `${r.have} of ${r.need}`
                    : haveOf(r)}
                  {r.met ? " · met" : ""}
                </span>
              </div>
              <Meter thin value={r.need > 0 ? r.have / r.need : 1} label={`${r.label}: ${haveOf(r)} of ${formatReq(r.need)}${r.met ? ", met" : ""}`} />
            </div>
          ))}
          <div className="cost">
            <span>Cost</span>
            <b className="cur">
              <CurrencyGlyph kind="mp" />
              <span>
                {mpFigure(skill.masteryCost)} · balance {mpFigure(ctx.balance)} → {ctx.balance >= skill.masteryCost ? mpFigure(ctx.balance - skill.masteryCost) : `short by ${mpFigure(skill.masteryCost - ctx.balance)}`}
              </span>
            </b>
          </div>
          <div style={{ marginTop: 14 }}>
            <UnlockButton
              skillCode={skill.code}
              ready={state === "ready"}
              masteryCost={skill.masteryCost}
              balance={ctx.balance}
              blockedNote={open === 1 ? "1 requirement still open." : `${open} requirements still open.`}
              onUnlocked={onDone}
            />
          </div>
        </>
      )}
    </div>
  );
}

interface SheetProps extends Omit<DetailProps, "skill"> {
  skill: Skill | null;
  onClose: () => void;
}

export function EmblemDetailSheet({ skill, onClose, ...rest }: SheetProps) {
  return (
    <Sheet open={skill !== null} onClose={onClose} title={skill?.name ?? "Emblem"} description={skill ? `${RANK_META[skill.rank].label} emblem` : undefined}>
      {skill && <EmblemDetail skill={skill} onDone={onClose} showName={false} {...rest} />}
    </Sheet>
  );
}
