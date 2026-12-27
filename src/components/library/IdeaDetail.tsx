"use client";

/**
 * One idea, as the Library's sheet and the /library/[id] page show it: its question (unless the title above already
 * says it; its other wordings behind "+n wordings") and answer, what it connects to (IdeaThread), then Edit (any written
 * format, the format and the collection too), Move (to another Topic), Archive or Bring back, and a quiet two-step
 * Delete.
 *
 * Its memory is one line that opens: the level (mastery is a fixed target: 12) in the words the Library's rows speak
 * ("L9 · mastery at 12"), the outlook (forgetting.ts ideaOutlook: what the next level needs, when it is due, when it
 * starts fading, when it would lose a level, its daily decay), its status and format, and the history strip from the life
 * ledger. History arrives as `history` (null while it loads; the sheet fetches it on open). Nothing here is estimated:
 * every figure is read from the row or the ledger, and the strip says when older misses were never recorded.
 */
import { useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setIdeaArchived } from "@/app/actions/brain";
import { deleteIdea, editIdea } from "@/app/actions/ideas";
import type { EditIdeaResult } from "@/app/actions/ideas";
import { bandFor, DIFFICULTY_META } from "@/lib/difficulty";
import { displayAnswer, displayQuestion } from "@/lib/idea-display";
import { countClozeBlanks, parseCloze } from "@/lib/idea-payload";
import { LABEL_MAX_CHARS, isLabel, labelLeaks, labelProblem } from "@/lib/idea-label";
import { encodeIdeaContent } from "@/lib/idea-payload";
import { EDIT_FORMATS, EDIT_ROWS_MAX, contentOfAddState, editStateOf, switchEditFormat } from "@/lib/idea-edit";
import type { AddContentState } from "@/lib/idea-handoff";
import { VARIANTS_MAX, VARIANT_MAX_CHARS, moreWordingsLabel, promptOfContent, variantsAllowed, variantsEdit } from "@/lib/idea-variants";
import { IdeaThread } from "./IdeaThread";
import { ShortAnswerOptions } from "./ShortAnswerOptions";
import { MoveIdea } from "./TopicTools";
import type { MovedIdea } from "@/app/actions/taxonomy";
import { MASTERY_LEVEL } from "@/lib/xp";
import { MathText } from "@/components/math/MathText";
import { Button } from "@/components/ui/Button";
import { Chip, ChipButton } from "@/components/ui/Chip";
import { Icon } from "@/components/ui/Icon";
import { SegmentStrip } from "@/components/ui/Meter";
import { PromiseRing } from "@/components/ui/PromiseRing";
import { Skeleton } from "@/components/ui/Tabs";
import {
  COLLECTION_LABELS,
  COLLECTION_NAME,
  EDITABLE_TYPES,
  LONG_TEXT,
  ROW_STATUS_META,
  TYPE_NAME,
  URL_KEYS,
  dueSentence,
  historySummary,
  ideaHeadline,
  isMastered,
  levelLine,
  outlookLines,
  plural,
  rowStatusOf,
  shortDate,
  type IdeaHistory,
  type LibraryIdea,
} from "./library-model";

interface IdeaDetailProps {
  idea: LibraryIdea;
  now: number;
  /** null while loading. */
  history: IdeaHistory | null;
  /** The question's other wordings (idea-variants.ts), in order; null while loading. */
  variants: readonly string[] | null;
  /** Called after a delete succeeded (the sheet closes; the page leaves). */
  onDeleted?: (id: string) => void;
  /** Called after a move was saved, before the refresh. */
  onMoved?: (to: MovedIdea) => void;
}

export function IdeaDetail({ idea: row, now, history, variants, onDeleted, onMoved }: IdeaDetailProps) {
  const router = useRouter();
  /** Archived or brought back here, before the refresh says so. */
  const [archivedAs, setArchivedAs] = useState<boolean | null>(null);
  const idea = archivedAs === null || archivedAs === row.isArchived ? row : { ...row, isArchived: archivedAs };
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const moveButton = useRef<HTMLButtonElement | null>(null);
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the last action did. */
  const [said, setSaid] = useState<string | null>(null);
  /** The wordings an edit just stored (they show before the refresh brings them back). */
  const [savedVariants, setSavedVariants] = useState<readonly string[] | null>(null);
  const [pending, start] = useTransition();
  const mastered = isMastered(idea);
  const formula = idea.questionType === "FORMULA";
  const wordings = savedVariants ?? variants;
  const shownWordings = wordings && variantsAllowed(idea.questionType) ? wordings : [];
  const question = displayQuestion(idea.questionType, idea.question);
  const answer = displayAnswer(idea.questionType, idea.answer);
  const band = idea.difficulty > 0 ? DIFFICULTY_META[bandFor(idea.difficulty)] : null;
  const editable = EDITABLE_TYPES.includes(idea.questionType);
  const status = rowStatusOf(idea);
  const statusMeta = status ? ROW_STATUS_META[status] : null;
  const outlook = outlookLines(idea, now);
  // The sheet's title and the page's heading are the headline: a question that is the headline is not said twice,
  // unless it holds math the headline can only spell out.
  const headline = ideaHeadline(idea);
  const why = idea.corePremise?.trim();

  function remove() {
    setError(null);
    start(async () => {
      const res = await deleteIdea(idea.id);
      if (!res.ok) {
        setError(res.error);
        setArmed(false);
        return;
      }
      onDeleted?.(idea.id);
      router.refresh();
    });
  }

  function archive(on: boolean) {
    setError(null);
    setSaid(null);
    start(async () => {
      const res = await setIdeaArchived(idea.id, on).catch(() => ({ ok: false as const, error: "Couldn't reach the server. Try again." }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setArchivedAs(on);
      setSaid(on ? "Kept and searchable, no longer reviewed." : "Back in review.");
      router.refresh();
    });
  }

  if (editing) {
    return (
      <IdeaEditForm
        idea={idea}
        variants={wordings}
        now={now}
        onCancel={() => setEditing(false)}
        onSaved={(v) => {
          setEditing(false);
          setSaid("Saved. Level, due date and history are unchanged.");
          if (v && "saved" in v) setSavedVariants(v.saved);
          // The edit stands; its wordings didn't save (the table not there yet, or a failed write): say so.
          setError(v && "error" in v ? v.error : null);
          router.refresh();
        }}
      />
    );
  }

  return (
    <div className="idea-body">
      <section className="idea-qa" aria-label="Question and answer">
        {(headline !== question || (formula && /[$\\]/.test(question))) && <p className="idea-ask">{formula ? <MathText text={question} /> : question}</p>}
        {shownWordings.length > 0 && (
          <details className="idea-alts">
            <summary>
              <Icon name="chev" />
              {moreWordingsLabel(shownWordings.length)}
            </summary>
            <ol start={2} aria-label="Other wordings">
              {shownWordings.map((w, i) => (
                <li key={i}>{formula ? <MathText text={w} /> : w}</li>
              ))}
            </ol>
          </details>
        )}
        <p className={formula ? "idea-say t-mono" : "idea-say"} data-long={answer.length > LONG_TEXT ? "1" : undefined}>
          <span className="sr-only">Answer: </span>
          {answer}
        </p>
        {why && why !== headline && why !== answer && <p className="idea-why">{why}</p>}
        {idea.tags.length > 0 && (
          <p className="idea-hash">
            {idea.tags.map((t) => (
              <Link key={t} href={`/library?${URL_KEYS.tags}=${encodeURIComponent(t)}`} prefetch={false}>
                #{t}
              </Link>
            ))}
          </p>
        )}
      </section>

      <IdeaThread ideaId={idea.id} now={now} />

      <details className="idea-mem">
        <summary>
          <Icon name="chev" />
          <span>
            <b>{levelLine(idea.level)}</b>
            <span className="t-meta">{idea.isArchived ? "Archived, not scheduled" : dueSentence(idea.dueAt, now)}</span>
          </span>
        </summary>
        <div className="idea-lvl">
          <PromiseRing value={Math.min(idea.level, MASTERY_LEVEL)} target={MASTERY_LEVEL} size={56} label="Mastery level" closed={mastered}>
            <b className="num">{idea.level}</b>
          </PromiseRing>
          <p className="t-meta">
            {history && history.total > 0 && `${historySummary(history)} · `}added {shortDate(idea.createdAt, now)}
          </p>
        </div>

        {outlook.length > 0 && (
          <ul className="idea-outlook" aria-label="Outlook">
            {outlook.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}

        <div className="idea-tags">
          {statusMeta && (
            <Chip tone={statusMeta.tone} icon={statusMeta.icon}>
              {statusMeta.label}
            </Chip>
          )}
          <Chip>{TYPE_NAME[idea.questionType]}</Chip>
          <Chip>{COLLECTION_NAME[idea.collectionLabel]}</Chip>
          {band && <Chip title={`Difficulty ${idea.difficulty} of 100: ${band.blurb}`}>{band.label}</Chip>}
          {idea.failedAttempts > 0 && <Chip>{plural(idea.failedAttempts, "strike")} since the last recall</Chip>}
          {idea.isArchived && <Chip>Archived</Chip>}
        </div>

        <section className="idea-hist" aria-label="Review history">
          {history === null ? (
            <Skeleton h={6} r={2} className="idea-hist-skel" />
          ) : history.total === 0 ? (
            <p className="st-note">No reviews recorded yet.</p>
          ) : (
            <>
              <SegmentStrip
                segs={history.segs}
                label={`Last ${history.segs.length} reviews: ${history.segs.filter((s) => s === "on").length} recalled, ${history.segs.filter((s) => s === "miss").length} missed`}
              />
              <p className="st-note">
                {history.segs.length < history.total ? `The last ${history.segs.length} of ${history.total}. ` : ""}
                {historySummary(history)} in all.
                {history.backfilled &&
                  (history.firstLiveAt
                    ? ` Before ${shortDate(history.firstLiveAt, now)} only passed reviews were recorded.`
                    : " Only passed reviews were recorded for this idea so far.")}
              </p>
            </>
          )}
        </section>
      </details>

      {said && (
        <p className="st-note" role="status">
          {said}
        </p>
      )}
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}

      {moving ? (
        <MoveIdea
          idea={idea}
          onCancel={() => {
            setMoving(false);
            // The form is gone: back to the button that opened it.
            requestAnimationFrame(() => moveButton.current?.focus());
          }}
          onMoved={(to) => {
            setMoving(false);
            setSaid(`Moved to ${to.domainName}, in ${to.fieldName}.`);
            onMoved?.(to);
            router.refresh();
          }}
        />
      ) : (
        <div className="idea-acts">
          {armed ? (
            <>
              <span className="st-note" style={{ flexBasis: "100%" }}>
                Delete this idea for good? Its own points leave {idea.domainName}; review points already paid stay paid.
              </span>
              <Button variant="danger" onClick={remove} disabled={pending}>
                {pending ? "Deleting…" : "Delete idea"}
              </Button>
              <Button variant="quiet" onClick={() => setArmed(false)} disabled={pending}>
                Keep it
              </Button>
            </>
          ) : (
            <>
              {editable && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSaid(null);
                    setEditing(true);
                  }}
                >
                  Edit
                </Button>
              )}
              <Button
                ref={moveButton}
                variant="quiet"
                onClick={() => {
                  setSaid(null);
                  setError(null);
                  setMoving(true);
                }}
              >
                Move
              </Button>
              {idea.isArchived ? (
                <Button variant="secondary" onClick={() => archive(false)} disabled={pending}>
                  Bring back
                </Button>
              ) : (
                <Button variant="quiet" onClick={() => archive(true)} disabled={pending}>
                  Archive
                </Button>
              )}
              <Button
                variant="quiet"
                onClick={() => {
                  setArmed(true);
                  setError(null);
                }}
              >
                Delete…
              </Button>
              {!editable && (
                <span className="st-note" style={{ flexBasis: "100%" }}>
                  {`${TYPE_NAME[idea.questionType]} ideas can't be edited here yet; delete and add it again to change it.`}
                </span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Edit in place, any format the add form writes (EDITABLE_TYPES), the format itself included, the question's
 * other wordings and the idea's label. A correction: no points, no dedup; level, due date, strikes and history stay (idea-edit.ts has the
 * rules, editIdea the write). The wordings are sent only when they differ from what is stored (variantsEdit).
 */
function IdeaEditForm({
  idea,
  variants,
  now,
  onCancel,
  onSaved,
}: {
  idea: LibraryIdea;
  variants: readonly string[] | null;
  now: number;
  onCancel: () => void;
  onSaved: (variants: EditIdeaResult["variants"]) => void;
}) {
  const qId = useId();
  const aId = useId();
  const labelId = useId();
  const [state, setState] = useState<AddContentState>(() => editStateOf(idea, variants ?? []));
  // The wordings as stored, which an edit compares against. In the sheet they may arrive after Edit opened.
  const [stored, setStored] = useState(variants);
  if (stored === null && variants !== null) {
    setStored(variants);
    setState((s) => (s.variants.length === 0 ? { ...s, variants: [...variants] } : s));
  }
  const [collection, setCollection] = useState(idea.collectionLabel);
  const [label, setLabel] = useState(() => ideaHeadline(idea));
  /** Sent when it was typed here, or is a real label already: the one the form shows is the one kept. */
  const labelSent = label !== ideaHeadline(idea) || isLabel(idea.title);
  const labelWrong = label !== ideaHeadline(idea) ? labelProblem(label) : null;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<AddContentState>) => setState((s) => ({ ...s, ...patch }));
  const content = contentOfAddState(state);
  const moved = state.type !== idea.questionType;
  const takesVariants = variantsAllowed(state.type);

  function save() {
    if (!content) return;
    if (labelWrong) {
      setError(labelWrong);
      return;
    }
    const wordings = takesVariants ? variantsEdit(state.variants, stored ?? [], promptOfContent(content)) : null;
    setError(null);
    start(async () => {
      const res = await editIdea({ ideaId: idea.id, content, collectionLabel: collection, ...(labelSent ? { label } : {}), ...(wordings ? { variants: wordings } : {}) });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSaved(res.value.variants);
    });
  }

  const prompt = (label: string, value: string, onChange: (v: string) => void, opts: { mono?: boolean; rows?: number } = {}) => (
    <div>
      <label className="st-label" htmlFor={qId}>
        {label}
      </label>
      <textarea id={qId} className={opts.mono ? "st-input t-mono" : "st-input"} rows={opts.rows ?? 3} value={value} onChange={(e) => onChange(e.target.value)} data-autofocus />
    </div>
  );

  return (
    <form
      className="idea-edit"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div role="group" aria-label="Format">
        <span className="st-label">Format</span>
        <div className="idea-edit-types">
          {EDIT_FORMATS.map((t) => (
            <ChipButton key={t} pressed={state.type === t} onClick={() => setState((s) => switchEditFormat(s, t))}>
              {TYPE_NAME[t]}
            </ChipButton>
          ))}
        </div>
      </div>

      {state.type === "SHORT" && (
        <>
          {prompt("Question", state.shortQuestion, (v) => set({ shortQuestion: v }))}
          <div>
            <label className="st-label" htmlFor={aId}>
              Answer
            </label>
            <textarea id={aId} className="st-input" rows={3} value={state.shortAnswer} onChange={(e) => set({ shortAnswer: e.target.value })} />
            <ShortAnswerOptions answer={state.shortAnswer} caseSensitive={state.shortCaseSensitive} onCaseSensitive={(v) => set({ shortCaseSensitive: v })} />
          </div>
        </>
      )}

      {state.type === "FORMULA" && (
        <>
          {prompt("Question", state.formulaQuestion, (v) => set({ formulaQuestion: v }))}
          <div>
            <label className="st-label" htmlFor={aId}>
              Formula
            </label>
            <textarea id={aId} className="st-input t-mono" rows={2} value={state.formulaAnswer} onChange={(e) => set({ formulaAnswer: e.target.value })} />
          </div>
        </>
      )}

      {state.type === "CLOZE" && (
        <div>
          <label className="st-label" htmlFor={qId}>
            Sentence
          </label>
          <textarea id={qId} className="st-input" rows={4} value={state.clozeText} onChange={(e) => set({ clozeText: e.target.value })} data-autofocus />
          {state.clozeText.trim() && countClozeBlanks(state.clozeText) === 0 ? (
            <p className="st-hint">No blanks yet: wrap the part to recall in {"{{double braces}}"}.</p>
          ) : (
            state.clozeText.trim() && (
              <div className="add-preview">
                <span className="t-eyebrow">Reviewer sees</span>
                {parseCloze(state.clozeText).blanked}
              </div>
            )
          )}
        </div>
      )}

      {state.type === "NUMERIC" && (
        <>
          {prompt("Question", state.numericPrompt, (v) => set({ numericPrompt: v }), { rows: 2 })}
          <div className="add-three">
            <EditInput label="Value" mono inputMode="decimal" value={state.numericValue} onChange={(v) => set({ numericValue: v })} />
            <EditInput label="Tolerance ±" mono inputMode="decimal" value={state.numericTolerance} onChange={(v) => set({ numericTolerance: v })} />
            <EditInput label="Unit" value={state.numericUnit} onChange={(v) => set({ numericUnit: v })} />
          </div>
        </>
      )}

      {(state.type === "LIST" || state.type === "ORDER") && (
        <>
          {state.type === "LIST"
            ? prompt("Question", state.listPrompt, (v) => set({ listPrompt: v }), { rows: 2 })
            : prompt("Question", state.orderPrompt, (v) => set({ orderPrompt: v }), { rows: 2 })}
          <EditRows
            legend={state.type === "LIST" ? "Items, in any order" : "Steps, in the correct order"}
            noun={state.type === "LIST" ? "item" : "step"}
            rows={state.type === "LIST" ? state.listItems : state.orderItems}
            onRows={(rows) => set(state.type === "LIST" ? { listItems: rows } : { orderItems: rows })}
          />
        </>
      )}

      {state.type === "MULTI" && (
        <EditRows
          legend="Options: mark the right one. Multiple choice has no separate prompt; the options are the card."
          noun="option"
          rows={state.options}
          picked={state.correctIndex}
          onPick={(i) => set({ correctIndex: i })}
          onRows={(rows, removedAt) =>
            setState((s) => ({ ...s, options: rows, correctIndex: removedAt != null && s.correctIndex >= removedAt && s.correctIndex > 0 ? s.correctIndex - 1 : s.correctIndex }))
          }
        />
      )}

      {takesVariants && (
        <EditRows
          legend="Other wordings"
          hint="Reviews ask the question or one of these, at random."
          noun="wording"
          first={2}
          min={0}
          max={VARIANTS_MAX}
          maxLength={VARIANT_MAX_CHARS}
          placeholder="Another way to ask it"
          rows={state.variants}
          onRows={(rows) => set({ variants: rows })}
        />
      )}

      <div>
        <label className="st-label" htmlFor={labelId}>
          Label
        </label>
        <input id={labelId} type="text" className="st-input" value={label} maxLength={LABEL_MAX_CHARS * 2} onChange={(e) => setLabel(e.target.value)} aria-describedby={`${labelId}-h`} />
        <p id={`${labelId}-h`} className="st-hint">
          {labelWrong ?? (content && labelLeaks(label, encodeIdeaContent(content)) ? "This gives the answer away, so a review shows it after the answer." : "2 to 4 words that name the subject.")}
        </p>
      </div>

      <div role="group" aria-label="Collection">
        <span className="st-label">Collection</span>
        <div className="idea-edit-types">
          {COLLECTION_LABELS.map((c) => (
            <ChipButton key={c} pressed={collection === c} onClick={() => setCollection(c)}>
              {COLLECTION_NAME[c]}
            </ChipButton>
          ))}
        </div>
      </div>

      <p className="st-note idea-edit-keep">
        {moved && (
          <>
            <b>Asked as {TYPE_NAME[state.type]}</b> from the next review.{" "}
          </>
        )}
        Kept as it is: level {idea.level}, {idea.isArchived ? "archived" : lowerFirst(dueSentence(idea.dueAt, now))}
        {idea.failedAttempts > 0 ? `, ${plural(idea.failedAttempts, "strike")}` : ""} and the history. Nothing is paid.
      </p>
      {error && (
        <p className="st-error" role="alert">
          {error}
        </p>
      )}
      <div className="st-row">
        <Button type="submit" variant="primary" disabled={!content || pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button variant="quiet" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function EditInput({ label, value, onChange, mono, inputMode }: { label: string; value: string; onChange: (v: string) => void; mono?: boolean; inputMode?: "decimal" }) {
  const id = useId();
  return (
    <div>
      <label className="st-label" htmlFor={id}>
        {label}
      </label>
      <input id={id} type="text" className={mono ? "st-input t-mono" : "st-input"} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/**
 * A list's items, an order's steps, multiple choice's options or the question's other wordings: rows to type, add
 * and remove (`min` at least, two by default; `max` at most), numbered from `first`.
 */
function EditRows({
  legend,
  hint,
  noun,
  rows,
  onRows,
  picked,
  onPick,
  first = 1,
  min = 2,
  max = EDIT_ROWS_MAX,
  maxLength,
  placeholder,
}: {
  legend: string;
  hint?: string;
  noun: string;
  rows: string[];
  onRows: (rows: string[], removedAt?: number) => void;
  picked?: number;
  onPick?: (i: number) => void;
  first?: number;
  min?: number;
  max?: number;
  maxLength?: number;
  placeholder?: string;
}) {
  const name = useId();
  const Noun = `${noun[0].toUpperCase()}${noun.slice(1)}`;
  return (
    <fieldset className="add-items" style={{ border: 0, margin: 0, padding: 0 }}>
      <legend className="st-label">{legend}</legend>
      {hint && <p className="st-hint idea-rows-hint">{hint}</p>}
      {rows.map((row, i) => (
        <div key={i} className="add-item">
          {onPick ? (
            <label className="add-pick">
              <input type="radio" name={name} checked={picked === i} onChange={() => onPick(i)} />
              <span className="sr-only">
                {noun} {i + first} is the right one
              </span>
            </label>
          ) : (
            <span className="n">{i + first}</span>
          )}
          <input
            type="text"
            className="st-input"
            aria-label={`${Noun} ${i + first}${picked === i ? " (right)" : ""}`}
            value={row}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(e) => onRows(rows.map((r, j) => (j === i ? e.target.value : r)))}
          />
          {rows.length > min && (
            <Button variant="quiet" aria-label={`Remove ${noun} ${i + first}`} onClick={() => onRows(rows.filter((_, j) => j !== i), i)}>
              <Icon name="x" />
            </Button>
          )}
        </div>
      ))}
      {rows.length < max && (
        <div className="st-row">
          <Button variant="quiet" icon="plus" onClick={() => onRows([...rows, ""])}>
            Add {noun}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

/** The /library/[id] page's client half: the same detail, and a delete that leaves for the Library. */
export function IdeaDetailPage({ idea, now, history, variants }: { idea: LibraryIdea; now: number; history: IdeaHistory; variants: string[] }) {
  const router = useRouter();
  return <IdeaDetail idea={idea} now={now} history={history} variants={variants} onDeleted={() => router.replace("/library")} />;
}
