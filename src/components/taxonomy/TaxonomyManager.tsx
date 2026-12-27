"use client";

/**
 * Brain › Fields & Topics: create a Field, add a Topic (a Domain) by hand, and edit a
 * Field's composition (the attribute split it trains). Re-attribute and the
 * resets live in Settings › Data.
 */
import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Attribute } from "@prisma/client";
import { createField, createDomain, updateFieldComposition } from "@/app/actions/taxonomy";
import type { TaxonomyTree } from "@/lib/taxonomy";
import { ATTRIBUTES, ATTRIBUTE_META, COMPOSITION_TOTAL, type Composition } from "@/lib/attributes";
import { Button } from "@/components/ui/Button";
import { reach } from "@/lib/reach";
import { useFocusNext } from "@/components/library/focus";
import { levelText, plural } from "@/components/library/library-model";
import "@/components/library/study.css";

interface Props {
  initialTree: TaxonomyTree[];
}

/** Which form a refusal belongs to: it is said beside that one. */
type At = "field" | "topic" | "composition";

const TYPED_KEPT = "Couldn't reach the server. What you typed is still here. Try again.";

export function TaxonomyManager({ initialTree }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [newFieldName, setNewFieldName] = useState("");
  // One open "add Domain" row and one open composition editor at a time.
  const [openFieldId, setOpenFieldId] = useState<string | null>(null);
  const [newDomainName, setNewDomainName] = useState("");
  const [error, setError] = useState<{ at: At; text: string } | null>(null);
  const focusNext = useFocusNext();
  const [compositionFieldId, setCompositionFieldId] = useState<string | null>(null);
  const [draftWeights, setDraftWeights] = useState<Composition | null>(null);

  function openComposition(field: TaxonomyTree) {
    setCompositionFieldId(field.id);
    setDraftWeights({ ...field.composition });
    setError(null);
  }

  function closeComposition() {
    if (compositionFieldId) focusNext(`comp-${compositionFieldId}`);
    setCompositionFieldId(null);
    setDraftWeights(null);
    setError(null);
  }

  /** The message beside the form it is about. */
  const said = (at: At) =>
    error?.at === at && (
      <p role="alert" className="st-error">
        {error.text}
      </p>
    );

  function handleSaveComposition(fieldId: string) {
    if (!draftWeights) return;
    setError(null);
    startTransition(async () => {
      const res = await reach(() => updateFieldComposition(fieldId, draftWeights), TYPED_KEPT);
      if (!res.ok) {
        setError({ at: "composition", text: res.error });
        return;
      }
      closeComposition();
      router.refresh();
    });
  }

  const draftTotal = draftWeights ? ATTRIBUTES.reduce((sum, a) => sum + Math.max(0, draftWeights[a]), 0) : 0;

  function handleCreateField(e: FormEvent) {
    e.preventDefault();
    const name = newFieldName.trim();
    if (!name) return;
    setError(null);
    startTransition(async () => {
      const res = await reach(() => createField(name), TYPED_KEPT);
      if (!res.ok) {
        setError({ at: "field", text: res.error });
        return;
      }
      setNewFieldName("");
      focusNext("new-field");
      router.refresh();
    });
  }

  function handleCreateDomain(e: FormEvent, fieldId: string) {
    e.preventDefault();
    const name = newDomainName.trim();
    if (!name) return;
    setError(null);
    startTransition(async () => {
      const res = await reach(() => createDomain(fieldId, name), TYPED_KEPT);
      if (!res.ok) {
        setError({ at: "topic", text: res.error });
        return;
      }
      setNewDomainName("");
      setOpenFieldId(null);
      focusNext(`topic-${fieldId}`);
      router.refresh();
    });
  }

  const domainCount = initialTree.reduce((sum, f) => sum + f.domains.length, 0);

  return (
    <div className="st-page">
      <p className="t-meta">
        Topics are normally discovered for you: an idea that matches nothing gets a new one, named for it. Create them by
        hand when you already know how a subject should split. {plural(initialTree.length, "field")} ·{" "}
        {plural(domainCount, "topic")}.
      </p>

      <form onSubmit={handleCreateField} className="st-new">
        <label className="sr-only" htmlFor="st-new-field">
          New field name
        </label>
        <input
          id="st-new-field"
          data-focus="new-field"
          type="text"
          className="st-input"
          value={newFieldName}
          onChange={(e) => setNewFieldName(e.target.value)}
          placeholder="New field, e.g. Real Analysis"
          autoComplete="off"
        />
        <Button type="submit" variant="primary" disabled={isPending || !newFieldName.trim()}>
          Add field
        </Button>
      </form>

      {said("field")}

      {initialTree.length === 0 && (
        <p className="card lib-empty ink-1">No fields yet. Create one above to start the structure your ideas file into.</p>
      )}

      <div className="st-fields">
        {initialTree.map((field) => {
          const ideaTotal = field.domains.reduce((s, d) => s + d.ideaCount, 0);
          const composing = compositionFieldId === field.id && draftWeights !== null;
          const adding = openFieldId === field.id;
          const headingId = `st-f-${field.id}`;
          return (
            <section key={field.id} className="card" aria-labelledby={headingId}>
              <div className="st-head">
                <div className="who">
                  <h2 id={headingId}>{field.name}</h2>
                  <div className="t-meta">
                    {levelText(field.level)} · {plural(field.domains.length, "topic")} · {plural(ideaTotal, "idea")}
                  </div>
                </div>
                <div className="acts">
                  <Button
                    variant="quiet"
                    data-focus={`comp-${field.id}`}
                    aria-expanded={composing}
                    onClick={() => (composing ? closeComposition() : openComposition(field))}
                  >
                    {composing ? "Close composition" : "Composition"}
                  </Button>
                  <Button
                    variant="quiet"
                    icon={adding ? undefined : "plus"}
                    data-focus={`topic-${field.id}`}
                    aria-expanded={adding}
                    onClick={() => {
                      setOpenFieldId(adding ? null : field.id);
                      setNewDomainName("");
                      setError(null);
                    }}
                  >
                    {adding ? "Cancel" : "Topic"}
                  </Button>
                </div>
              </div>

              {composing && draftWeights && (
                <div className="st-panel">
                  <p className="t-meta">
                    What {field.name} trains, as a percentage split. It should sum to {COMPOSITION_TOTAL}; saving re-normalises
                    it. Now <b className={draftTotal === COMPOSITION_TOTAL ? "ink-0" : "ink-1"}>{draftTotal}</b>.
                  </p>
                  <div className="st-comp">
                    {ATTRIBUTES.map((attribute) => (
                      <label key={attribute}>
                        <span>{ATTRIBUTE_META[attribute].label}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={100}
                          className="st-input num"
                          value={draftWeights[attribute]}
                          onChange={(e) => {
                            const value = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setDraftWeights((prev) => (prev ? { ...prev, [attribute as Attribute]: value } : prev));
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  {said("composition")}
                  <div className="st-row">
                    <Button variant="primary" onClick={() => handleSaveComposition(field.id)} disabled={isPending}>
                      Save composition
                    </Button>
                    <Button variant="quiet" onClick={closeComposition}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {adding && (
                <form onSubmit={(e) => handleCreateDomain(e, field.id)} className="st-panel">
                  <div className="st-new">
                    <label className="sr-only" htmlFor={`st-d-${field.id}`}>
                      New topic under {field.name}
                    </label>
                    <input
                      id={`st-d-${field.id}`}
                      type="text"
                      className="st-input"
                      value={newDomainName}
                      onChange={(e) => setNewDomainName(e.target.value)}
                      placeholder={`New topic under ${field.name}`}
                      autoFocus
                      autoComplete="off"
                    />
                    <Button type="submit" variant="primary" disabled={isPending || !newDomainName.trim()}>
                      Create
                    </Button>
                  </div>
                  {said("topic")}
                  <p className="st-hint" style={{ marginTop: 0 }}>
                    An empty topic fills when you pick it in Write a card; discovery only routes to topics that already hold ideas.
                  </p>
                </form>
              )}

              {field.domains.length === 0 ? (
                <p className="st-empty t-meta">No topics yet: one opens when you add an idea that matches nothing here.</p>
              ) : (
                <table className="st-table">
                  <caption className="sr-only">Topics in {field.name}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Topic</th>
                      <th scope="col" className="n">
                        Ideas
                      </th>
                      <th scope="col" className="n">
                        Points
                      </th>
                      <th scope="col" className="n">
                        Level
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {field.domains.map((domain) => (
                      <tr key={domain.id}>
                        <td>{domain.name}</td>
                        <td className={domain.ideaCount === 0 ? "n zero" : "n"}>{domain.ideaCount}</td>
                        <td className="n">{Math.round(domain.totalPoints).toLocaleString("en-GB")}</td>
                        <td className="n">L{domain.level}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>

      <p className="t-meta">
        Recompute attribution and the resets are in{" "}
        <Link className="link" href="/settings#data">
          Settings › Data
        </Link>
        .
      </p>
    </div>
  );
}
