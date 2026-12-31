import type { Metadata } from "next";
import { SkillsScreen } from "@/components/skills/SkillsScreen";

export const metadata: Metadata = { title: "Emblems" };

// Ownership, balance and gates change on every unlock and review.
export const dynamic = "force-dynamic";

/**
 * You › Emblems (labelled so since D6; the route stays /skills): yours, the next free one, the few within reach, and the
 * whole pool behind one button (open at once for ?view=graph, ?emblem= and ?all=1, which Loadout's ways to the paths ask for). The pool opens on the path with the most emblems ready to unlock
 * (else the highest attribute); every path has its own URL, /skills/<slug>.
 */
export default async function SkillsPage({ searchParams }: { searchParams: Promise<{ view?: string; emblem?: string; all?: string }> }) {
  const { view, emblem, all } = await searchParams;
  return <SkillsScreen attribute={null} view={view === "graph" ? "graph" : "ladder"} open={Boolean(emblem || all)} />;
}
