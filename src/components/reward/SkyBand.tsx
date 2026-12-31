"use client";

/**
 * The sky you stand under (level.ts skyIndexOf), fading out into the page. Drawn only where a day ends and on You, never
 * behind something to read or to do. It drifts under Full, on --ambient-play like every sky; the segment that shows it
 * imports app/skies.css.
 */
import { ResonanceAtmosphere } from "@/components/skills/ResonanceAtmosphere";
import { skyIndexOf, skyStrengthOf } from "@/lib/level";
import { NO_RESONANCE } from "@/lib/loadout-sets";
import { SKY_LADDER } from "@/lib/sky";

export function SkyBand({ level, progress, height = 220 }: { level: number; progress: number; height?: number | string }) {
  return (
    <div className="rw-sky" style={{ height }} aria-hidden="true">
      <div className="sky-frame" style={{ position: "absolute", inset: 0 }}>
        <ResonanceAtmosphere resonance={NO_RESONANCE} active={[]} scoped forceSky={SKY_LADDER[skyIndexOf(level)]} forceRarity={skyStrengthOf(level, progress)} forceSingularity={false} />
      </div>
    </div>
  );
}
