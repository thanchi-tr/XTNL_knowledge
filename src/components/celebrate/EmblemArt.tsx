"use client";

/**
 * L3-celebrate — an emblem's coin drawn from its code alone (a Moments row,
 * or anything that has only the code). One drawing of the emblem: it is
 * L4's CeremonyArt (EmblemCoin with the rank's material rim and depth
 * notches around SkillLogo, animated={false}), the same art the Ascension
 * curtain shows. Loaded lazily by MomentArt, so the skill pool never ships
 * in the shell's bundle.
 */
import { CeremonyArt } from "@/components/skills/ceremony-art";
import { SkillLogo } from "@/components/skills/SkillLogo";
import { themeFor } from "@/lib/attribute-themes";
import { depthOf } from "@/lib/skill-form";
import { getSkill } from "@/lib/skill-pool";

/** `lit`: on offer (reward/PickStage), its mark in its attribute's own colour. A first emblem's coin is nearly dark. */
export function EmblemArt({ code, size = 168, lit = false }: { code: string; size?: number; lit?: boolean }) {
  const skill = getSkill(code);
  if (!skill) return null;
  if (lit) {
    const { color } = themeFor(skill.attributes[0]);
    return (
      <span style={{ display: "grid", placeItems: "center", width: size, height: size, borderRadius: "50%", background: `radial-gradient(circle, color-mix(in srgb, ${color} 42%, transparent), color-mix(in srgb, ${color} 14%, transparent) 72%), #10131c`, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${color} 60%, transparent)` }}>
        <span style={{ display: "grid", filter: `brightness(2) drop-shadow(0 0 ${Math.round(size / 10)}px ${color})` }}>
          <SkillLogo skill={skill} size={Math.round(size * 0.86)} animated={false} />
        </span>
      </span>
    );
  }
  return <CeremonyArt art={{ type: "emblem", code, rank: skill.rank, depth: depthOf(skill) }} size={size} />;
}

export default EmblemArt;
