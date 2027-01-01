/**
 * The year's goals on You and first in Today's goals: each with its month and how far it is, all leading to the year
 * page. Said as on Now and the year page (year-goal-page.ts briefOf).
 */
import Link from "next/link";
import { YEAR_HREF, slotWords } from "@/lib/year-goal";
import type { YearBrief } from "@/lib/year-goal-page";
import { Meter } from "@/components/ui/Meter";

export function YearNow({ goals }: { goals: readonly YearBrief[] }) {
  return (
    <section className="you-main" aria-label="Your year">
      {goals.map((g) => (
        <Link key={g.slot} className="you-goal" href={YEAR_HREF} prefetch={false}>
          <span className="t-eyebrow">{slotWords(g.slot)}</span>
          <b>{g.name}</b>
          <span>{g.month ? `This month: ${g.month.title}` : "This month is being planned."}</span>
          {g.month && (
            <>
              <span className="you-goal-m">
                <Meter value={g.month.done / g.month.of} thin label="Steps of this month" valueText={`${g.month.done} of ${g.month.of}`} />
              </span>
              <span className="t-meta">{g.month.passed ? "This month's test is passed." : `${g.month.done} of ${g.month.of} steps done. Then the test.`}</span>
            </>
          )}
        </Link>
      ))}
    </section>
  );
}
