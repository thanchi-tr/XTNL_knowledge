/**
 * The main goal on You, under the level: where it stands, how far its practice is and the cards learned, one link to its
 * page; then what comes next, the road just around it, and what passing pays. With none, the way to choose or set one.
 * `view` null: it could not be read, so nothing is said. The words are goal-words.ts's, the same as on Today and Now.
 */
import Link from "next/link";
import { GOALS_PATH, goalHref, type MainGoal, type MainGoalView } from "@/lib/goal-view";
import { cardsLearnedWords, comesNext, hoursDoneWords, payBeforeLine, practisedShare, practisedWords } from "@/lib/goal-words";
import { ShortRoad } from "@/components/goals/GoalRoad";
import { Meter } from "@/components/ui/Meter";

export function GoalNow({ view }: { view: MainGoalView | null }) {
  if (!view) return null;
  if (view.main) return <Main g={view.main} />;
  const [title, line] = view.ready > 0 ? ["No main goal", "Pick one and its practice joins your day."] : view.any ? ["No main goal", "Plan a goal and its practice can join your day."] : ["No goal yet", "Set one and its practice joins your day."];
  return (
    <Link className="you-goal" href={GOALS_PATH} prefetch={false}>
      <b>{title}</b>
      <span>{line}</span>
    </Link>
  );
}

function Main({ g }: { g: MainGoal }) {
  const share = g.finished ? null : practisedShare(g);
  const said = practisedWords(g);
  const cards = cardsLearnedWords(g);
  const line = g.milestone && [said ? `${said}.` : hoursDoneWords(g), cards && `${cards}.`].filter(Boolean).join(" ");
  const next = comesNext(g, null)?.text ?? null;
  const pays = g.finished ? null : payBeforeLine(g.pays);
  const road = g.milestone && g.near && !g.finished;
  return (
    <section className="you-main" aria-label="Main goal">
      <Link className="you-goal" href={goalHref(g.id)} prefetch={false}>
        <span className="t-eyebrow">Main goal</span>
        <b>{g.goal}</b>
        <span>{g.finished ? "Goal reached. Choose the next one." : g.standing}</span>
        {share !== null && (
          <span className="you-goal-m">
            <Meter value={share} thin label="Practised" valueText={said ?? "Hours done"} />
          </span>
        )}
        {line && <span className="t-meta">{line}</span>}
        {next && <span className="t-meta">{next}</span>}
      </Link>
      {road && <ShortRoad goal={g} />}
      {pays && <p className="you-pays">{pays}</p>}
    </section>
  );
}
