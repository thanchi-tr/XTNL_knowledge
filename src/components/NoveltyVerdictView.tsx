import type { NoveltyMatch, NoveltyVerdict, Relation } from "@/lib/novelty";
import type { ChipTone } from "@/components/ui/Chip";
import { formatPercent } from "@/components/ui/format";
import "@/components/AddIdeaForm.css";

/**
 * How a new-or-existing verdict reads on New idea (src/lib/novelty.ts).
 *
 * "92% similar" alone was true and no help: it could not tell a reworded
 * duplicate from a corrected figure. This shows both cards (Yours, You have),
 * says what was found in a sentence, and lists the evidence, so the verdict is
 * checked, not trusted. Plain text on the page: nothing here is a control.
 *
 * Tone follows the house rule (colour only reports a state): a conflict is
 * owed (stop and look), a distinct card is kept (go ahead), everything else
 * is ink.
 */
export function relationTone(relation: Relation): ChipTone {
  switch (relation) {
    case "CONFLICT":
    case "OPPOSITE":
      return "owed";
    case "DISTINCT":
      return "kept";
    default:
      return "quiet";
  }
}

/** The relation in its own words ("Conflicting answer"), in its tone. */
export function RelationLabel({ relation, label }: { relation: Relation; label: string }) {
  return (
    <span className="cf-rel" data-tone={relationTone(relation)}>
      {label}
    </span>
  );
}

const where = (m: Pick<NoveltyMatch, "domainName" | "fieldName">) => [m.domainName, m.fieldName].filter(Boolean).join(", ");

/** Yours and the card already there. With no match close enough to name, the second side says so. */
export function VerdictCompare({ verdict, fieldName }: { verdict: NoveltyVerdict; /** Where it was checked, for the empty case. */ fieldName?: string }) {
  const m = verdict.match;
  const c = verdict.candidate;
  return (
    <div className="cf-verdict">
      <div>
        <h3 className="cf-side">Yours</h3>
        <p className="cf-vq">{c.prompt}</p>
        {c.answer && <p className="cf-va">{c.answer}</p>}
      </div>
      <div>
        <h3 className="cf-side">You have</h3>
        {m ? (
          <>
            <p className="cf-vq">{m.title ?? m.prompt}</p>
            {m.title && m.prompt && m.prompt !== m.title && <p className="cf-va">{m.prompt}</p>}
            {m.answer && <p className="cf-va">{m.answer}</p>}
            <p className="t-meta">{[where(m), `${formatPercent(m.similarity)} alike`].filter(Boolean).join(" · ")}</p>
          </>
        ) : (
          <p className="cf-va">Nothing close{fieldName ? ` in ${fieldName}` : ""}.</p>
        )}
      </div>
    </div>
  );
}

/** The sentence, the evidence and the other cards worth knowing about. */
export function VerdictDetail({ verdict }: { verdict: NoveltyVerdict }) {
  return (
    <div className="cf-why">
      <p>{verdict.summary}</p>
      {verdict.evidence.length > 0 && (
        <ul className="t-meta" aria-label="Evidence">
          {verdict.evidence.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {verdict.also.length > 0 && (
        <ul className="t-meta" aria-label="Also worth knowing">
          {verdict.also.map((a) => (
            <li key={a.id}>
              <RelationLabel relation={a.relation} label={a.label} />: <span title={a.prompt}>{a.title ?? a.prompt}</span>
              {a.fieldName && `, in ${where(a)}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
