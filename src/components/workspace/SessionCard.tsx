"use client";

/**
 * A checked card: the question large and alone (CardAsk, which RecallCard
 * draws too), and the answer area low in the thumb zone — 56 px options with
 * their 1–4 keys for a multiple choice, a form for the typed formats
 * (FormatAnswer for CLOZE, LIST, ORDER and NUMERIC).
 *
 * Controlled: it never grades and never sees the answer. After grading the
 * runner passes back the answer the server returned (`expected`), and a
 * multiple choice marks the right option, the one picked, and dims the rest
 * to 45 %. Number keys are handled by the runner, which owns the keyboard.
 */
import { useMemo, useState, type ReactNode } from "react";
import type { ReviewAnswer } from "@/lib/verification";
import type { DayKey } from "@/lib/life-day";
import { decodeListQuestion, decodeNumericQuestion, decodeOrderQuestion } from "@/lib/idea-payload";
import { MathText } from "@/components/math/MathText";
import { ReviewFormulaField } from "@/components/math/ReviewFormulaField";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { cx } from "@/components/ui/cx";
// Revision 5, lane 9 (contracts ruling 67): pv.named after a Domain Gemini named
import { DomainName } from "@/components/glyph/NamedMark";
import { FormatAnswer, formatPrompt } from "./FormatAnswer";
import { answerText, answerTextOf, optionsShown, sameOption, type RunCard } from "./review-model";

export type CardPhase = "ask" | "pending" | "answered";

interface Props {
  card: RunCard;
  today: DayKey;
  phase: CardPhase;
  /** After grading: the answer as the server stored it (a MULTI's correct option). */
  expected?: string | null;
  /** After grading: what the player picked (a MULTI option). */
  picked?: string | null;
  onAnswer: (answer: ReviewAnswer, display: string) => void;
  /** A typed card can still show its answer, to be rated instead of checked. Absent in an encounter. */
  onShowAnswer?: () => void;
}

interface DiagramQuestion {
  image: string;
  hotspots: { id: string; x: number; y: number }[];
}

/** Parsed once per card: the MULTI options (the question payload is the option list). */
export function multiOptionsOf(card: Pick<RunCard, "questionType" | "question">): string[] {
  if (card.questionType !== "MULTI") return [];
  try {
    const parsed: unknown = JSON.parse(card.question);
    return Array.isArray(parsed) ? parsed.filter((o): o is string => typeof o === "string") : [];
  } catch {
    return [];
  }
}

/** How much a card asks for, when its question alone doesn't say ("4 steps", "in kg"). */
function askSize(card: RunCard): string | null {
  const count = (n: number, one: string) => (n > 0 ? `${n} ${one}${n === 1 ? "" : "s"}` : null);
  if (card.questionType === "LIST") return count(decodeListQuestion(card.question).count, "item");
  if (card.questionType === "ORDER") return count(decodeOrderQuestion(card.question).items.length, "step");
  if (card.questionType === "NUMERIC") {
    const { unit } = decodeNumericQuestion(card.question);
    return unit ? `in ${unit}` : null;
  }
  return null;
}

/** The type size a text of this length reads best at (review.css [data-len]): large for a line, smaller for a page. */
export function lengthOf(text: string): "s" | "m" | "l" | "xl" {
  return text.length <= 72 ? "s" : text.length <= 150 ? "m" : text.length <= 320 ? "l" : "xl";
}

function questionText(card: RunCard) {
  switch (card.questionType) {
    case "MULTI":
      return card.prompt ?? "Choose the correct answer";
    case "FORMULA":
      return <MathText text={card.preview} />;
    case "DIAGRAM":
      return "Label each hotspot";
    case "CLOZE":
    case "LIST":
    case "ORDER":
    case "NUMERIC":
      return formatPrompt(card.questionType, card.question);
    default:
      return card.preview;
  }
}

/** A cloze to be recalled, not filled in: its [1], [2] markers drawn as gaps. */
function ClozeText({ text }: { text: string }) {
  const parts = text.split(/(\[\d+\])/g);
  const many = parts.filter((p) => /^\[\d+\]$/.test(p)).length > 1;
  return (
    <>
      {parts.map((p, i) => {
        const n = /^\[(\d+)\]$/.exec(p)?.[1];
        return n ? (
          <span key={i} className="rv-gap">
            <span className="sr-only">blank {n}</span>
            <span aria-hidden="true">{many ? n : ""}</span>
          </span>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </>
  );
}

/**
 * The question, alone on the page: its label and its Domain in one quiet line, then the words. `recall`: the card is answered in the
 * head, so a cloze shows its sentence with gaps and a diagram its figure (the typed forms draw their own). `asked`:
 * the answer is showing, so the question steps back to body size under its label. `label`: the label once the answer
 * is showing, for a card whose own was held back because it gives the answer away.
 */
export function CardAsk({ card, recall = false, asked = false, label = card.label, onClick }: { card: RunCard; recall?: boolean; asked?: boolean; label?: string | null; onClick?: () => void }) {
  const size = askSize(card);
  const cloze = recall && card.questionType === "CLOZE";
  const diagram = useMemo(() => (recall && card.questionType === "DIAGRAM" ? diagramOf(card.question) : null), [recall, card]);
  const quiet = !recall && card.questionType === "CLOZE";
  const text = cloze ? <ClozeText text={card.question} /> : questionText(card);
  return (
    <section className={cx("rv-q", asked && "asked")} aria-labelledby={`rv-q-${card.id}`} tabIndex={-1} onClick={onClick}>
      {asked && label && (
        <p className="rv-ctx">
          <span className="lb">{label}</span>
        </p>
      )}
      {!asked && (
        <p className="rv-ctx">
          {label && <span className="lb">{label}</span>}
          {!card.topicLeaks && <span>{card.domainGeminiNamed ? <DomainName name={card.domainName} geminiNamed /> : card.domainName}</span>}
          {size && <span>{size}</span>}
        </p>
      )}
      <h2 id={`rv-q-${card.id}`} data-len={lengthOf(typeof text === "string" ? text : card.preview)} data-quiet={quiet ? "" : undefined}>
        {text}
      </h2>
      {diagram && <DiagramFigure diagram={diagram} />}
    </section>
  );
}

export function SessionCard({ card, today, phase, expected, picked, onAnswer, onShowAnswer }: Props) {
  const options = useMemo(() => optionsShown(multiOptionsOf(card), card.id, today), [card, today]);
  const showAnswer = onShowAnswer && (
    <Button variant="quiet" className="rv-show" onClick={onShowAnswer} disabled={phase !== "ask"}>
      Show answer
    </Button>
  );
  return (
    <>
      <CardAsk card={card} />
      {card.questionType === "MULTI" ? (
        <MultiOptions options={options} phase={phase} expected={expected ?? null} picked={picked ?? null} onAnswer={onAnswer} />
      ) : card.questionType === "SHORT" || card.questionType === "FORMULA" ? (
        <TextAnswer formula={card.questionType === "FORMULA"} phase={phase} onAnswer={onAnswer} aside={showAnswer} />
      ) : card.questionType === "DIAGRAM" ? (
        <DiagramAnswer question={card.question} phase={phase} onAnswer={onAnswer} aside={showAnswer} />
      ) : (
        <FormatAnswer
          questionType={card.questionType}
          question={card.question}
          disabled={phase !== "ask"}
          pending={phase === "pending"}
          aside={showAnswer}
          onSubmit={(a) => onAnswer(a, answerTextOf(card.questionType, a))}
        />
      )}
    </>
  );
}

function MultiOptions({
  options,
  phase,
  expected,
  picked,
  onAnswer,
}: {
  options: string[];
  phase: CardPhase;
  expected: string | null;
  picked: string | null;
  onAnswer: Props["onAnswer"];
}) {
  const answered = phase === "answered";
  if (options.length === 0) return <p className="t-meta">This card has no options to choose from.</p>;
  return (
    <div className={cx("rv-opts", phase !== "ask" && "locked")} role="group" aria-label="Answers">
      {options.map((opt, i) => {
        const isRight = answered && expected != null && sameOption(opt, expected);
        const isPicked = answered && picked != null && sameOption(opt, picked);
        const state = answered ? (isRight ? "right" : isPicked ? "picked-wrong" : "dim") : null;
        return (
          <button
            key={`${i}:${opt}`}
            type="button"
            className={cx("rv-opt", state)}
            disabled={phase !== "ask"}
            aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
            onClick={() => onAnswer(opt, opt)}
          >
            {/* The number is the shortcut, shown rather than hidden in a hint. */}
            <span className="key" aria-hidden="true">
              {isRight ? <Icon name="check" /> : i < 9 ? i + 1 : "·"}
            </span>
            <span className="txt">{opt}</span>
            {(isRight || isPicked) && <span className="res">{isRight ? (isPicked ? "Correct" : "The answer") : "Your answer"}</span>}
          </button>
        );
      })}
    </div>
  );
}

function TextAnswer({ formula, phase, onAnswer, aside }: { formula: boolean; phase: CardPhase; onAnswer: Props["onAnswer"]; aside?: ReactNode }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="rv-form"
      onSubmit={(e) => {
        e.preventDefault();
        const v = value.trim();
        if (v && phase === "ask") onAnswer(v, v);
      }}
    >
      {formula ? (
        <ReviewFormulaField value={value} onChange={setValue} disabled={phase !== "ask"} />
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Your answer"
          aria-label="Your answer"
          className="rv-input"
          disabled={phase !== "ask"}
          autoFocus
          autoComplete="off"
        />
      )}
      <div className="rv-check">
        {aside}
        <Button type="submit" variant="primary" size="lg" block kbd="Enter" disabled={phase !== "ask" || !value.trim()}>
          {phase === "pending" ? "Checking…" : "Check"}
        </Button>
      </div>
    </form>
  );
}

/**
 * The diagram's image with a numbered marker on each hotspot (x and y are
 * fractions of the image's width and height). If the image can't load, the
 * markers stay on a blank frame and the card says which file is missing, so
 * the labels can still be typed.
 */
function DiagramFigure({ diagram }: { diagram: DiagramQuestion }) {
  const [failed, setFailed] = useState(false);
  const pct = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;
  return (
    <figure className={cx("rv-diagram", failed && "missing")}>
      {!failed && (
        // A plain img: the diagrams are local SVGs, which next/image would refuse to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={diagram.image} alt="The diagram to label" onError={() => setFailed(true)} />
      )}
      {diagram.hotspots.map((h, i) => (
        <span key={h.id} className="rv-hot" style={{ left: pct(h.x), top: pct(h.y) }} aria-hidden="true">
          {i + 1}
        </span>
      ))}
      {failed && <figcaption className="miss t-meta">The image {diagram.image} is missing. The markers are where the labels go.</figcaption>}
    </figure>
  );
}

function diagramOf(question: string): DiagramQuestion | null {
  try {
    const d = JSON.parse(question) as DiagramQuestion;
    return Array.isArray(d.hotspots) ? d : null;
  } catch {
    return null;
  }
}

function DiagramAnswer({ question, phase, onAnswer, aside }: { question: string; phase: CardPhase; onAnswer: Props["onAnswer"]; aside?: ReactNode }) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const diagram = useMemo(() => diagramOf(question), [question]);
  if (!diagram) return <p className="t-meta">This diagram card could not be read.</p>;
  return (
    <form
      className="rv-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (phase === "ask") onAnswer(labels, answerText(labels));
      }}
    >
      <DiagramFigure diagram={diagram} />
      {diagram.hotspots.map((h, i) => (
        <div key={h.id} className="row">
          <span className="rv-hot-n" aria-hidden="true">
            {i + 1}
          </span>
          <input
            type="text"
            value={labels[h.id] ?? ""}
            onChange={(e) => setLabels((prev) => ({ ...prev, [h.id]: e.target.value }))}
            aria-label={`Label for marker ${i + 1}`}
            placeholder={`Marker ${i + 1}`}
            className="rv-input"
            disabled={phase !== "ask"}
            autoFocus={i === 0}
          />
        </div>
      ))}
      <div className="rv-check">
        {aside}
        <Button type="submit" variant="primary" size="lg" block kbd="Enter" disabled={phase !== "ask"}>
          {phase === "pending" ? "Checking…" : "Check"}
        </Button>
      </div>
    </form>
  );
}
