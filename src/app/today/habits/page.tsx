import type { Metadata } from "next";
import Link from "next/link";
import "@/components/habits/habits.css";
import "@/components/today/first-habit.css";
import { getCurrentUserId } from "@/lib/user";
import { todayKey } from "@/lib/life-day";
import { isDutyLaunched } from "@/lib/duty-economy";
import { todayLineOf, yearOfParam, type HabitYearCard, type HabitYearView } from "@/lib/habit-history";
import { loadHabitYear } from "@/lib/habit-history-server";
import { loadQuestWeek } from "@/lib/daily-quests-server";
import type { QuestWeek as QuestWeekView } from "@/lib/daily-quests";
import { AddHabit } from "@/components/habits/AddHabit";
import { HabitCard } from "@/components/habits/HabitCard";
import { HabitWeeks } from "@/components/habits/HabitWeeks";
import { QuestWeek } from "@/components/habits/QuestWeek";
import { DayTurn } from "@/components/habits/DayTurn";
import { HabitHash } from "@/components/habits/HabitHash";
import { FirstHabit } from "@/components/today/FirstHabit";
import { Button } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Habits" };

// Every square turns on the life day (and on every tick): never baked at build time.
export const dynamic = "force-dynamic";

/** The legend: what each square means (in a neutral ink; each card wears its own hue). */
const LEGEND: readonly { code: string; label: string }[] = [
  { code: "d", label: "Done" },
  { code: "m", label: "Minimum" },
  { code: "h", label: "Rest or skipped" },
  { code: "x", label: "Not done" },
  { code: "n", label: "Not due" },
];

const readYear = (year: number, now: Date) =>
  loadHabitYear(getCurrentUserId(), year, now).catch((err: unknown): HabitYearView | null => {
    console.error("Habits: the year failed to load.", err);
    return null;
  });

/**
 * Tasks › Habits (/today/habits): each habit's last five weeks as squares in its own hue, so 1 January is never a blank
 * page, then "The whole year": the year's grids with a year switcher, the legend and the ended habits, folded until it
 * is asked for (?year= opens it, and so does #<templateId>, HabitHash). While Duty is live, this week of every daily
 * quest stands above. Read-only: cached reads (habit-history-server.ts, daily-quests-server.ts), nothing settled,
 * judged or written. The top bar's title is nav.ts's (Tasks · Habits); the shell owns <main>.
 */
export default async function HabitsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const now = new Date();
  const today = todayKey(now);
  const currentYear = Number(today.slice(0, 4));
  const year = yearOfParam(query.year, today);
  const thisYear = year === currentYear;
  // Musts and their week belong to Duty: before it is live they are not read at all. A failed read leaves them out, never the page.
  const [current, asked, quests] = await Promise.all([
    readYear(currentYear, now),
    thisYear ? Promise.resolve(null) : readYear(year, now),
    isDutyLaunched(today)
      ? loadQuestWeek(getCurrentUserId(), now).catch((err: unknown): QuestWeekView | null => {
          console.error("Habits: this week's daily quests failed to load.", err);
          return null;
        })
      : Promise.resolve(null),
  ]);
  const view = thisYear ? current : asked;
  const none = current != null && current.habits.length === 0;
  const any = current != null && (current.habits.length > 0 || current.ended.length > 0 || current.prev != null);

  return (
    <div className="page hh-page cq-main">
      {!current ? (
        <div className="hh-empty" role="alert">
          <p className="t-body">Couldn&apos;t load your habits.</p>
          <Button variant="secondary" href="/today/habits">
            Try again
          </Button>
        </div>
      ) : none ? (
        <div className="hh-empty">
          <p className="hh-day-line">{any ? "No habits now. One small one is enough." : "No habits yet. One small one is enough."}</p>
          <AddHabit />
          <FirstHabit />
        </div>
      ) : (
        <>
          <p className="hh-day-line">{todayLineOf(current.habits, today)}</p>
          <div className="hh-weeks">
            {current.habits.map((c) => (
              <HabitWeeks key={c.id} card={c} today={today} />
            ))}
          </div>
        </>
      )}

      {quests && <QuestWeek week={quests} today={today} />}

      {any && (
        <details className="hh-whole" open={query.year !== undefined}>
          <summary>The whole year</summary>
          <div className="hh-top">
            <nav className="hh-years" aria-label="Year">
              {view?.prev != null ? (
                <Link className="hh-year-link" scroll={false} href={`/today/habits?year=${view.prev}`} aria-label={`Previous year, ${view.prev}`}>
                  ‹ {view.prev}
                </Link>
              ) : (
                <span className="hh-year-off" aria-hidden="true">
                  ‹
                </span>
              )}
              <span className="hh-year-now" aria-current="page">
                {year}
              </span>
              {view?.next != null ? (
                <Link className="hh-year-link" scroll={false} href={`/today/habits?year=${view.next}`} aria-label={`Next year, ${view.next}`}>
                  {view.next} ›
                </Link>
              ) : (
                <span className="hh-year-off" aria-hidden="true">
                  ›
                </span>
              )}
            </nav>
            {view && view.habits.length + view.ended.length > 0 && <p className="t-meta hh-sum">{view.summary}</p>}
          </div>
          {!view ? (
            <div className="hh-empty" role="alert">
              <p className="t-body">Couldn&apos;t load {year}.</p>
              <Button variant="secondary" href={`/today/habits?year=${year}`}>
                Try again
              </Button>
            </div>
          ) : view.habits.length + view.ended.length === 0 ? (
            <p className="t-body">No habits in {year}.</p>
          ) : (
            <>
              <ul className="hh-legend" aria-label="What a square means">
                {LEGEND.map((l) => (
                  <li key={l.code}>
                    <span className="hh-sq" data-s={l.code} aria-hidden="true" />
                    {l.label}
                  </li>
                ))}
              </ul>
              <Cards cards={view.habits} year={year} today={view.today} />
              {view.ended.length > 0 && (
                <details className="hh-ended">
                  <summary>Ended · {view.ended.length}</summary>
                  <Cards cards={view.ended} year={year} today={view.today} />
                </details>
              )}
            </>
          )}
        </details>
      )}
      <HabitHash />
      <DayTurn day={today} />
    </div>
  );
}

function Cards({ cards, year, today }: { cards: readonly HabitYearCard[]; year: number; today: string }) {
  if (cards.length === 0) return null;
  return (
    <div className="hh-list">
      {cards.map((c) => (
        <HabitCard key={c.id} card={c} year={year} today={today} />
      ))}
    </div>
  );
}
