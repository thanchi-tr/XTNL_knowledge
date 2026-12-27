"use client";

/**
 * Attest mastery: the one place a user writes free text that a model grades
 * for mastery points (once per life day; mastery.ts holds the rate limit, so
 * it can't be spammed into an unlock shortcut). The award is the grader's
 * exact figure, stated with its reason; nothing is rolled. The text is kept on
 * the device until it is graded, so a failed grading never loses it.
 */
import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { submitMasteryAttestation } from "@/app/actions/skills";
import { Button } from "@/components/ui/Button";
import { Amount } from "@/components/ui/Amount";
import { ActionError } from "@/components/home/ActionError";
import { isText, useKeptDraft } from "@/components/home/useKeptDraft";
import { reach } from "@/lib/reach";

const GRADE_UNREACHED = "Couldn't grade it. Your text is still here. Check the connection and try again.";

export function AttestationForm() {
  const router = useRouter();
  const id = useId();
  const [isPending, startTransition] = useTransition();
  const draft = useKeptDraft("attestation", "", isText);
  const text = draft.value;
  const [result, setResult] = useState<{ points: number; rationale: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    startTransition(async () => {
      const res = await reach(() => submitMasteryAttestation(null, text), GRADE_UNREACHED);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult(res.value);
      draft.clear();
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="card pad-l" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="t-body-l" style={{ margin: 0 }}>
        Attest mastery
      </h2>
      <p className="t-meta" id={`${id}-d`} style={{ marginTop: 2 }}>
        Write what you now understand. One graded attestation a day, worth up to 3 mastery points.
      </p>
      <label htmlFor={`${id}-t`} className="sr-only">
        What you now understand
      </label>
      <textarea
        id={`${id}-t`}
        aria-describedby={`${id}-d`}
        value={text}
        onChange={(e) => draft.set(e.target.value)}
        rows={4}
        className="att-input"
        placeholder="What clicked? Be specific: a restatement scores lower than a real insight."
        disabled={isPending}
      />
      {draft.kept && text.trim() !== "" && (
        <p className="t-meta" style={{ marginTop: 6 }}>
          Your text from before. It isn&apos;t sent yet.
        </p>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
        <Button type="submit" variant="primary" disabled={isPending || !text.trim()}>
          {isPending ? "Grading…" : "Submit"}
        </Button>
      </div>
      {error && <ActionError>{error}</ActionError>}
      {result && (
        <p role="status" className="t-meta ink-1" style={{ marginTop: 8 }}>
          <Amount kind="mp" value={result.points} label="MP" /> · {result.rationale}
        </p>
      )}
    </form>
  );
}
