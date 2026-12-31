"use client";

/** The client parts of the hero on You: the sky you stand under, and the level bar, which grows from what this viewer saw last. */
import dynamic from "next/dynamic";
import { useLayoutEffect, useState } from "react";
import { LevelBar } from "@/components/reward/LevelBar";
import type { LevelView } from "@/lib/reward-types";

const SkyBand = dynamic(() => import("@/components/reward/SkyBand").then((m) => m.SkyBand), { ssr: false });

export function YouSky({ level }: { level: LevelView }) {
  return (
    <div className="you-sky">
      <SkyBand level={level.level} progress={level.progress} height="100%" />
    </div>
  );
}

const KEY = "xtnl:seen:you:xp";

export function YouLevel({ level }: { level: LevelView }) {
  const [from, setFrom] = useState<number | null>(null);
  const { xp } = level;
  useLayoutEffect(() => {
    try {
      const was = Number(window.localStorage.getItem(KEY) ?? NaN);
      window.localStorage.setItem(KEY, String(xp));
      // Before the first paint, so the bar is only ever seen growing.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (was > 0 && was < xp) setFrom(was);
    } catch {
      // Private mode: it stands where it is.
    }
  }, [xp]);
  return <LevelBar key={from ?? "still"} view={level} from={from ?? undefined} size="you" />;
}
