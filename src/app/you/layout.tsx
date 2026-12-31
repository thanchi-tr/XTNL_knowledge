import { Suspense } from "react";
import { DayTurn } from "@/components/home/DayTurn";
import { YouTabs } from "@/components/home/YouTabs";
import { YouTabsSlot } from "@/components/home/YouTabsSlot";
import { todayKey } from "@/lib/life-day";
import "../skies.css";
import "@/components/reward/reward.css";
import "@/components/today/today.css"; // the Full day card
import "@/components/goals/goals.css";
import "@/components/home/you.css";
import "@/components/skills/skills.css";
import "@/components/task-style/task-style.css";
// The Edit avatar sheet's fields (blueprint P4: .st-input and its labels; namespaced, so nothing else changes).
import "@/components/library/study.css";

/**
 * You (final-you.html): Sheet, Loadout, Moments and Stats. The compact tab
 * strip stays put while a sub-page loads (loading.tsx sits inside this
 * layout), and the page area is the `main` container: every layer these
 * pages open (sheets, toasts) portals to <body>. The ready dot on the Emblems
 * tab streams in; the layout itself awaits nothing.
 */
export default function YouLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="page cq-main">
      <DayTurn day={todayKey()} />
      <Suspense fallback={<YouTabs />}>
        <YouTabsSlot />
      </Suspense>
      {children}
    </div>
  );
}
