/**
 * The main goal on You › Character, straight under the hero: where it stands, how far its practice is and the cards
 * learned, one link to its page. With none, the way to choose or set one. `view` null: it could not be read, so nothing
 * is said. The words are goal-words.ts's, the same as on Today and Now.
 */
import Link from "next/link";
import { GOALS_PATH, goalHref, type MainGoal, type MainGoalView } from "@/lib/goal-view";
import { cardsLearnedWords, hoursDoneWords, passedCountWords, practisedShare, practisedWords } from "@/lib/goal-words";
import { Meter } from "@/components/ui/Meter";

const CARD = { display: "block", marginTop: 16, padding: "14px" } as const;
const LINE = { display: "block", overflowWrap: "anywhere" } as const;

export function GoalNow({ view }: { view: MainGoalView | null }) {
  if (!view) return null;
  if (view.main) return <Main g={view.main} />;
  const [title, line] = view.ready > 0 ? ["No main goal", "Pick one and its practice joins your day."] : view.any ? ["No main goal", "Plan a goal and its practice can join your day."] : ["No goals yet", "Set one and get a plan for it."];
  return (
    <Link className="card" href={GOALS_PATH} prefetch={false} style={CARD}>
      <b style={LINE}>{title}</b>
      <span className="t-meta" style={LINE}>
        {line}
      </span>
    </Link>
  );
}

function Main({ g }: { g: MainGoal }) {
  const share = g.finished ? null : practisedShare(g);
  const said = practisedWords(g);
  const cards = cardsLearnedWords(g);
  const line = g.milestone && [said ? `${said}.` : hoursDoneWords(g), cards && `${cards}.`].filter(Boolean).join(" ");
  return (
    <Link className="card" href={goalHref(g.id)} prefetch={false} style={CARD}>
      <span className="t-eyebrow" style={LINE}>
        Main goal
      </span>
      <b style={LINE}>{g.goal}</b>
      <span className="t-meta" style={LINE}>
        {g.finished ? "Goal reached. Choose the next one." : g.standing}
      </span>
      {share !== null && (
        <span style={{ display: "block", margin: "10px 0 8px" }}>
          <Meter value={share} thin label="Practised" valueText={said ?? "Hours done"} />
        </span>
      )}
      {line && (
        <span className="t-meta" style={LINE}>
          {line}
        </span>
      )}
      {g.planned > 0 && (
        <span className="t-meta" style={LINE}>
          {passedCountWords(g)}
        </span>
      )}
    </Link>
  );
}
