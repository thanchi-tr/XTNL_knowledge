import { GROWTH_TITLE, NOTHING_YET, type GrowthView } from "@/lib/growth";

/** "Last 30 days" on You: what was really done, one line a count (growth.ts), under the level and the main goal. */
export function GrowthLines({ view }: { view: GrowthView }) {
  return (
    <div className="tsk-grow">
      <h2 className="t-eyebrow">{GROWTH_TITLE}</h2>
      {view.lines.length === 0 ? (
        <p className="t-meta">{NOTHING_YET}</p>
      ) : (
        <ul>
          {view.lines.map((l) => (
            <li key={l.key}>
              {l.text}
              {l.last && <span className="t-meta"> · {l.last}</span>}
            </li>
          ))}
        </ul>
      )}
      {view.note && <p className="t-meta">{view.note}</p>}
    </div>
  );
}
