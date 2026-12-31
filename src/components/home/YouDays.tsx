/** The days on You: the day's number, the week and its medal, then what the last 30 days really held (GrowthLines). Nothing before the first deed. */
import type { GrowthView } from "@/lib/growth";
import type { DaysView } from "@/lib/reward-types";
import { GrowthLines } from "@/components/task-style/GrowthLines";
import { MedalGlyph, WeekDots } from "@/components/reward/WeekDots";
import { dayWords } from "@/components/reward/reward-words";

export function YouDays({ days, growth }: { days: DaysView | null; growth: GrowthView | null }) {
  const words = days && dayWords(days);
  const counts = growth && growth.lines.length > 0 ? growth : null;
  if (!words && !counts) return null;
  return (
    <section className="you-days" aria-label="Your days">
      {days && words && (
        <>
          <h2>{words.day}</h2>
          <WeekDots days={days} />
          {words.week && (
            <p className="you-medal">
              {days.medal && <MedalGlyph medal={days.medal} />}
              <span>{words.week}</span>
            </p>
          )}
        </>
      )}
      {counts && <GrowthLines view={counts} />}
    </section>
  );
}
