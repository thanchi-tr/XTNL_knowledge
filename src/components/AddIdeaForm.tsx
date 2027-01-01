"use client";

/**
 * Study › New idea: the deliberate way to write a card (most thoughts come in
 * through +).
 *
 *   The first screen is Question, Answer and Create. "More" holds the rest:
 *   format, Field and Domain, how the answer is graded, other wordings,
 *   collection, auto-correct and Check first. It opens by itself only when the
 *   form starts with something set in there (?field=, a restored format).
 *   Created: one line over the empty form with the exact points and a link to
 *   the card. T0 mark; a new domain is a T1 chime (celebrate.ts). Nothing
 *   random: every figure comes from the action.
 *
 * Capture keeps going: after a create the content clears, focus returns to the
 * Question, and the Field, Domain and format carry over to the next idea.
 *
 * Nothing typed is lost (capture.md 'Idea capture without the round trip'):
 *   The content autosaves to localStorage, with the note it came from; on load
 *   the form fills from the quick-capture draft (?draft: its own unfinished card
 *   when there is one, else the note), else the capture sheet's handoff, else the
 *   autosave (idea-handoff.ts). A card left unfinished is never written over: it
 *   waits, and one line offers it. Creating from a draft archives it on the
 *   server and drops ?draft; creating from a handoff clears the sheet's line.
 *   A model hiccup comes back as {status:'error'}: shown, every field kept.
 * Keys (src/lib/shortcuts.ts 'idea-create', 'idea-blank'; neither is a Chrome
 *   or Edge shortcut, where the old Ctrl+Enter and Ctrl+Shift+C are taken):
 *   Alt+Enter creates from anywhere in the form; the question field takes
 *   focus on load (the answer, when only that is missing); Enter in a list row adds the next row and Backspace in an
 *   empty one removes it; Alt+B (or the Blank it pill) wraps the cloze
 *   selection in {{ }}. On a Mac, Alt is Option (read by the physical key).
 *   Alt+1–7 ('idea-format', Option+1–7 on a Mac, read by the physical top-row
 *   key) pick the format pills in order, from anywhere on the page and
 *   mid-typing, through the pill's own click path (chooseFormat); Ctrl+1–9
 *   and Cmd+1–9 stay the browser's tab keys.
 * The sticky Create bar rides on the on-screen keyboard (--kb).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { VARIANTS_MAX, VARIANT_MAX_CHARS, variantsAllowed } from "@/lib/idea-variants";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FORMAT_KEYS, MODAL_OPEN_SELECTOR, ariaKeyOf, ariaKeysOf, formatKeyIndex, isKey, keyParts, shortcutOf } from "@/lib/shortcuts";
import type { CollectionLabel } from "@prisma/client";
import {
  submitIdea,
  linkIdea,
  enrichIdea,
  previewIdea,
  suggestDistractors,
  type SubmitIdeaResult,
  type PreviewIdeaResult,
} from "@/app/actions/ideas";
import type { FieldBasis } from "@/lib/field-routing";
import { countClozeBlanks, parseCloze, type IdeaContent } from "@/lib/idea-payload";
import { contentOfAddState, plainNumberProblem } from "@/lib/idea-edit";
import { reach } from "@/lib/reach";
import { keepFocus } from "@/components/library/focus";
import { useDayTurn } from "@/components/ui/useDayTurn";
import { CARD_XP } from "@/lib/level";
import { XP_BASE } from "@/lib/xp";
import { announce, chime, mark, signedFigure } from "@/lib/celebrate";
import { needsPeople } from "@/lib/mind-support";
import { broughtWords, playBrought, type Brought } from "@/components/card-reward";
import { People, PEOPLE_KEPT } from "@/components/mind/People";
import { useAutocorrect } from "@/components/useAutocorrect";
import { useWordComplete, WordHintBar } from "@/components/WordComplete";
import type { WordModelWire } from "@/lib/word-model";
import { EquationField } from "@/components/math/EquationField";
import { AnswerExpressionField } from "@/components/math/AnswerExpressionField";
import { RelationLabel, VerdictCompare, VerdictDetail } from "@/components/NoveltyVerdictView";
import { Amount } from "@/components/ui/Amount";
import { Button, buttonClass } from "@/components/ui/Button";
import { CurrencyGlyph, Icon } from "@/components/ui/Icon";
import { Segmented, Switch } from "@/components/ui/Tabs";
import { parseShortAnswer, shortAnswerProblem, shortAnswerRule } from "@/lib/short-answer";
import { approx, formatNumber } from "@/components/ui/format";
import {
  ADD_AUTOSAVE_DEBOUNCE_MS,
  ADD_FORMATS,
  EMPTY_ADD_CONTENT,
  addContentKey,
  clearAddAutosave,
  clearSheetDraftIf,
  openUnfinished,
  remapRowIndex,
  restoreAddForm,
  rowKeyEdit,
  unfinishedCards,
  wrapSelection,
  writeAddAutosave,
  type AddContentState,
  type AddFormat,
  type SnapshotOwner,
} from "@/lib/idea-handoff";
import "@/components/library/study.css";
import "@/components/AddIdeaForm.css";

/** Create and Blank it, as shortcuts.ts lists them ('Alt+Enter', 'Alt+B'). */
const CREATE_KEY = shortcutOf("idea-create").keys[0];
const BLANK_KEY = shortcutOf("idea-blank").keys[0];

/** What a stopped submission's buttons say, by what the verdict suggests. */
const SUGGESTION_NOTE = {
  discard: "Yours adds nothing to it.",
  enrich: "Yours adds a detail it lacks.",
  link: "Both are worth keeping.",
  merge: "",
  create: "",
} as const;

export interface AddFormField {
  id: string;
  name: string;
  domains: { id: string; name: string }[];
}

interface Props {
  fields: AddFormField[];
  /** The player's word model (src/lib/vocabulary.ts loadWordModel): their own words, ranked as they write and choose them. */
  vocabulary: WordModelWire | null;
  /** A draft carried over from quick capture (/add?draft=<id>), into the default Short fields. */
  initialQuestion?: string;
  initialAnswer?: string;
  /** That draft's id (validated by the page): created, merged, linked or enriched archives it. */
  draftId?: string;
  /** Today's focus Field (daily-focus.ts): new ideas there pay this multiplier. */
  focus?: { fieldId: string; fieldName: string; multiplier: number } | null;
  /** /add?field=&domain= (roadmap F21), validated by the page against the user's own Fields: a manual placement to start from. */
  initialFieldId?: string | null;
  initialDomainId?: string | null;
  /** The life day the page was drawn on: today's focus changes at 04:00. */
  day: string;
}

// DIAGRAM isn't offered: authoring hotspots over an image needs a real editor.
type CreatableQuestionType = AddFormat;

const TYPE_META: Record<CreatableQuestionType, { label: string; hint: string }> = {
  SHORT: { label: "Short", hint: "Free text, graded on similarity" },
  CLOZE: { label: "Cloze", hint: "Wrap answers in {{…}} to blank them" },
  NUMERIC: { label: "Numeric", hint: "A value, graded within a tolerance" },
  MULTI: { label: "Multiple choice", hint: "Pick the one right option" },
  LIST: { label: "List", hint: "Name every item; order ignored" },
  ORDER: { label: "Order", hint: "Arrange the steps in sequence" },
  FORMULA: { label: "Formula", hint: "Proved by algebraic equivalence" },
};
const TYPES: readonly CreatableQuestionType[] = ADD_FORMATS;

/** The first field of the format on screen: its data-first-field, else its first text field (FORMULA's prompt). */
const FIRST_FIELD = '[data-first-field], textarea, input[type="text"]';

const COLLECTIONS: { value: CollectionLabel; label: string }[] = [
  { value: "BOOK", label: "Book" },
  { value: "ACTIONABLE", label: "Actionable" },
  { value: "PROPOSAL", label: "Proposal" },
];

/** "" in the Field select: let routing guess from the content. */
const AUTO_FIELD = "";
/** The Domain select's "let discovery decide". */
const AUTO_DOMAIN = "__auto__";

const BASIS_NOTE: Record<FieldBasis, string> = {
  SEMANTIC: "Guessed from the ideas it sits closest to.",
  ATTRIBUTE: "Guessed from what it trains.",
  ONLY: "Your only field.",
  WEAK: "Nothing fits well. A new field may suit it better.",
  GENERAL: "Nothing fits yet, so it goes to General.",
};

/** A new card's id for the autosave (idea-handoff.ts SnapshotOwner). randomUUID needs a secure page; the time does as well here. */
function newCardId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `card-${Date.now().toString(36)}-${performance.now().toString(36)}`;
}

/** What a call that never came back says: the text is still in the form, so say that rather than "Failed to fetch". */
function failureText(err: unknown, fallback: string): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You're offline. What you typed is still here.";
  const message = err instanceof Error ? err.message : "";
  if (/fetch|network/i.test(message)) return "No connection. What you typed is still here.";
  // Production hides thrown messages behind this one.
  if (!message || /Server Components render/i.test(message)) return fallback;
  return message;
}

/** Everything typed into the fields this format shows. */
export const wordsOf = (s: AddContentState): string =>
  Object.entries(s)
    .filter(([k]) => k === "variants" || k.startsWith(s.type === "MULTI" ? "options" : s.type.toLowerCase()))
    .flatMap(([, v]) => (typeof v === "string" || Array.isArray(v) ? v : []))
    .join("\n");

/** Which list a row input belongs to (data-add-list), for the row keys. */
type RowList = "LIST" | "ORDER" | "MULTI" | "WORDING";

/**
 * The on-screen keyboard's height, from visualViewport (as QuickCapture's
 * useKeyboardInset): the sticky Create bar sits on it rather than under it.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

interface CreatedInfo {
  ideaId: string;
  domainId: string;
  /** The card's question, as filed. */
  prompt: string;
  points: number;
  /** What it added to the level, and its moments; `quiet`: its words ask for people. */
  brought: Brought & { quiet: boolean };
  focus: { fieldName: string; multiplier: number } | null;
  domainName: string;
  newDomain: boolean;
  placement: string;
}

/** The field the word hints belong to, so the strip shows beside the one being typed in. */
type HintSpot = "question" | "answer" | "options" | "wordings";

export function AddIdeaForm({ fields, vocabulary, initialQuestion = "", initialAnswer = "", draftId: urlDraftId, focus = null, initialFieldId = null, initialDomainId = null, day }: Props) {
  const ids = { q: useId(), a: useId(), field: useId(), domain: useId(), cloze: useId() };
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isPreviewing, startPreview] = useTransition();
  const [distractorsPending, startDistractors] = useTransition();

  const [fieldId, setFieldId] = useState<string>(initialFieldId ?? AUTO_FIELD);
  const [domainId, setDomainId] = useState<string>(initialFieldId && initialDomainId ? initialDomainId : AUTO_DOMAIN);
  const [collectionLabel, setCollectionLabel] = useState<CollectionLabel>("BOOK");
  const [questionType, setQuestionType] = useState<CreatableQuestionType>("SHORT");

  const [shortQuestion, setShortQuestion] = useState(initialQuestion);
  const [shortAnswer, setShortAnswer] = useState(initialAnswer);
  const [shortCaseSensitive, setShortCaseSensitive] = useState(false);
  const [formulaQuestion, setFormulaQuestion] = useState("");
  const [formulaAnswer, setFormulaAnswer] = useState("");
  const [clozeText, setClozeText] = useState("");
  const [listPrompt, setListPrompt] = useState("");
  const [listItems, setListItems] = useState<string[]>(["", ""]);
  const [orderPrompt, setOrderPrompt] = useState("");
  const [orderItems, setOrderItems] = useState<string[]>(["", ""]);
  const [numericPrompt, setNumericPrompt] = useState("");
  const [numericValue, setNumericValue] = useState("");
  const [numericTolerance, setNumericTolerance] = useState("0");
  const [numericUnit, setNumericUnit] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [correctIndex, setCorrectIndex] = useState(0);
  /** Other wordings of the question (idea-variants.ts): a review shows the original or one of these, at random. */
  const [variants, setVariants] = useState<string[]>([]);
  /** Option rows the model wrote, marked until the author edits them. */
  const [generatedIndices, setGeneratedIndices] = useState<Set<number>>(new Set());
  const [distractorError, setDistractorError] = useState<string | null>(null);
  const [autocorrectOn, setAutocorrectOn] = useState(true);

  const [result, setResult] = useState<SubmitIdeaResult | null>(null);
  const [pendingContent, setPendingContent] = useState<IdeaContent | null>(null);
  const [created, setCreated] = useState<CreatedInfo | null>(null);
  const [enrichOutcome, setEnrichOutcome] = useState<{ status: "enriched" | "no_new_information"; ideaId: string } | null>(null);
  /** Check first's answer, with the words and Field it was asked about. */
  const [checked, setChecked] = useState<{ key: string; fieldId: string; res: PreviewIdeaResult } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  /** "More": open from the start only when the form starts with something set in there. */
  const [moreOpen, setMoreOpen] = useState(Boolean(initialFieldId));
  const [hintSpot, setHintSpot] = useState<HintSpot>("question");

  const formRef = useRef<HTMLFormElement | null>(null);
  const createRef = useRef<HTMLButtonElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const celebrated = useRef<string | null>(null);
  const clozeRef = useRef<HTMLTextAreaElement | null>(null);
  const decideRef = useRef<HTMLHeadingElement | null>(null);
  const checkRef = useRef<HTMLElement | null>(null);
  /** Set by Create's click and Alt+Enter: a submit without it is the keyboard's Enter in a field. */
  const explicitSubmit = useRef(false);

  const inset = useKeyboardInset();

  // ── Restore and autosave (idea-handoff.ts) ──────────────────────────────
  /** Where the content came from on load, for the restore line. */
  const [restoredFrom, setRestoredFrom] = useState<"handoff" | "autosave" | null>(null);
  /** The note this card files: the page's ?draft, or the one an unfinished card was opened from. None once it is filed. */
  const [draftId, setDraftId] = useState(urlDraftId);
  /** Whose words the form holds, as the autosave stores them: this card, its note, and the sheet line it was carried from. */
  const owner = useRef<Required<SnapshotOwner>>({ card: "", draftId: urlDraftId ?? null, sheetText: null });
  /** The unfinished cards on this device that are not the one on screen. */
  const [others, setOthers] = useState(0);
  /** The ?draft the form was last filled for: null for none, undefined before the first restore. */
  const restoredFor = useRef<string | null | undefined>(undefined);
  /** True from the render after the restore: the autosave never compares against pre-restore content. */
  const [loaded, setLoaded] = useState(false);
  /** A content key the autosave need not write (what was loaded, or just cleared). */
  const skipSaveKey = useRef<string | null>(null);
  const latestContent = useRef<AddContentState>(EMPTY_ADD_CONTENT);
  const unsaved = useRef(false);

  const content: AddContentState = useMemo(
    () => ({
      type: questionType,
      shortQuestion,
      shortAnswer,
      shortCaseSensitive,
      formulaQuestion,
      formulaAnswer,
      clozeText,
      listPrompt,
      listItems,
      orderPrompt,
      orderItems,
      numericPrompt,
      numericValue,
      numericTolerance,
      numericUnit,
      options,
      correctIndex,
      variants,
    }),
    [questionType, shortQuestion, shortAnswer, shortCaseSensitive, formulaQuestion, formulaAnswer, clozeText, listPrompt, listItems, orderPrompt, orderItems, numericPrompt, numericValue, numericTolerance, numericUnit, options, correctIndex, variants]
  );
  const contentKey = useMemo(() => addContentKey(content), [content]);
  /** The words are about wanting to die or self-harm (mind-support.ts): people to talk to, and only a tap on its own button saves them. */
  const heavy = useMemo(() => needsPeople(wordsOf(content)), [content]);
  /** The check stands only for what it was asked about: change a word or the Field and it goes. */
  const preview = checked && checked.key === contentKey && checked.fieldId === fieldId ? checked.res : null;

  // The words survive a refresh (they are in this form's state), so only a call that is out holds it back.
  useDayTurn(day, isPending || isPreviewing || distractorsPending);

  /** Fills every content field (never Field, Domain or collection). */
  const loadContent = useCallback((c: AddContentState) => {
    setQuestionType(c.type);
    setShortQuestion(c.shortQuestion);
    setShortAnswer(c.shortAnswer);
    setShortCaseSensitive(c.shortCaseSensitive);
    setFormulaQuestion(c.formulaQuestion);
    setFormulaAnswer(c.formulaAnswer);
    setClozeText(c.clozeText);
    setListPrompt(c.listPrompt);
    setListItems(c.listItems);
    setOrderPrompt(c.orderPrompt);
    setOrderItems(c.orderItems);
    setNumericPrompt(c.numericPrompt);
    setNumericValue(c.numericValue);
    setNumericTolerance(c.numericTolerance);
    setNumericUnit(c.numericUnit);
    setOptions(c.options);
    setCorrectIndex(c.correctIndex);
    setVariants(c.variants);
    setGeneratedIndices(new Set());
    if (c.type !== "SHORT" || c.shortCaseSensitive || c.variants.length > 0) setMoreOpen(true);
  }, []);

  /**
   * Focus to the first content field, caret at its end: on load, after a
   * card is filed and after Clear. A question that came without its answer
   * gets the Answer instead. Two frames, so a restore that changed the format
   * has rendered its own first field by then.
   */
  const focusFirstField = useCallback(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const first = formRef.current?.querySelector<HTMLElement>(FIRST_FIELD);
        const answer = formRef.current?.querySelector<HTMLTextAreaElement>("[data-answer-field]");
        const el = answer && !answer.value.trim() && first instanceof HTMLTextAreaElement && first.value.trim() ? answer : first;
        if (!el) return;
        el.focus();
        if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
      })
    );
  }, []);

  /**
   * The one way the format changes: a format pill's click and Alt+1–7
   * (shortcuts.ts 'idea-format') both call this. Every format keeps its own
   * content, so switching loses nothing; the check is stale, so it goes. A
   * focused field that unmounts with the old format hands focus to the new
   * format's first field (two frames: it has rendered by then), never to
   * <body>; a focused pill or a field that stays keeps its focus.
   */
  const chooseFormat = useCallback((type: CreatableQuestionType) => {
    const had = document.activeElement;
    setQuestionType(type);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!(had instanceof HTMLElement) || had === document.body || had.isConnected) return;
        if (document.activeElement && document.activeElement !== document.body) return;
        const el = formRef.current?.querySelector<HTMLElement>(FIRST_FIELD);
        if (!el) return;
        el.focus();
        if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
      })
    );
  }, []);

  // Alt+1–7: the format cards in order, from anywhere on New idea and while
  // typing. The key is prevented only when it picks a card (so Mac
  // Option+digit types no '¡' or '™'); Alt+8, Alt+9 and every other key pass
  // through. Nothing happens over a dialog or sheet, or on the merged and
  // saturated screens (no form, so no cards). The change is said in the
  // polite live region.
  useEffect(() => {
    function onFormatKey(e: KeyboardEvent) {
      if (!formRef.current) return;
      const at = formatKeyIndex(e, { modalOpen: document.querySelector(MODAL_OPEN_SELECTOR) !== null, target: e.target instanceof Element ? e.target : null });
      const type = at === null ? undefined : TYPES[at];
      if (!type) return;
      e.preventDefault();
      chooseFormat(type);
      announce(`Format: ${TYPE_META[type].label}`);
    }
    window.addEventListener("keydown", onFormatKey);
    return () => window.removeEventListener("keydown", onFormatKey);
  }, [chooseFormat]);

  /** Whose card the form holds from here on. */
  const own = useCallback((next: Required<SnapshotOwner>) => {
    owner.current = next;
    setDraftId(next.draftId ?? undefined);
  }, []);
  const startNewCard = useCallback(() => own({ card: newCardId(), draftId: null, sheetText: null }), [own]);

  /** Writes the latest content now, if it changed since the last write. */
  const flushAutosave = useCallback(() => {
    if (!unsaved.current) return;
    unsaved.current = false;
    writeAddAutosave(latestContent.current, owner.current);
    setOthers(unfinishedCards(owner.current.card).length);
  }, []);

  /** The note's own words, as the page read them. */
  const noteContent = useCallback((): AddContentState => ({ ...EMPTY_ADD_CONTENT, shortQuestion: initialQuestion, shortAnswer: initialAnswer }), [initialQuestion, initialAnswer]);

  // On load: ?draft > the sheet's handoff > the autosave. Storage only exists
  // after mount, so this cannot run during render (the server has no storage
  // and the first client render must match it). It runs again when the page
  // brings another note while the form is open; dropping ?draft changes nothing.
  useEffect(() => {
    const first = restoredFor.current === undefined;
    if (!first && (!urlDraftId || restoredFor.current === urlDraftId)) return;
    restoredFor.current = urlDraftId ?? null;
    if (!first) flushAutosave();
    const r = restoreAddForm(urlDraftId ?? null);
    if (r.source === "handoff") {
      // Not skipped by the autosave: the handoff is one use, so the carried
      // text is saved straight away and survives a reload before Create.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      own({ card: newCardId(), draftId: null, sheetText: r.handoff.sheetText });
      loadContent({ ...EMPTY_ADD_CONTENT, shortQuestion: r.handoff.question, shortAnswer: r.handoff.answer });
    } else if (r.source === "autosave") {
      own({ card: r.card, draftId: r.draftId, sheetText: r.sheetText });
      skipSaveKey.current = addContentKey(r.state);
      loadContent(r.state);
    } else {
      // A draft is safe in the Inbox and an empty form has nothing to keep:
      // neither is stored until something is typed.
      own({ card: newCardId(), draftId: urlDraftId ?? null, sheetText: null });
      skipSaveKey.current = addContentKey(noteContent());
      if (!first) loadContent(noteContent());
    }
    setRestoredFrom(r.source === "handoff" || r.source === "autosave" ? r.source : null);
    if (!first) {
      setResult(null);
      setPendingContent(null);
      setCreated(null);
      setEnrichOutcome(null);
      setFormError(null);
    }
    setOthers(unfinishedCards(owner.current.card).length);
    setLoaded(true);
    focusFirstField();
  }, [urlDraftId, noteContent, own, flushAutosave, loadContent, focusFirstField]);

  // Debounced 400 ms; flushed when the page hides or the form unmounts, so the
  // last words typed before Android kills the tab are kept too.
  useEffect(() => {
    latestContent.current = content;
    if (!loaded || contentKey === skipSaveKey.current) return;
    skipSaveKey.current = null;
    unsaved.current = true;
    const timer = setTimeout(flushAutosave, ADD_AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [loaded, content, contentKey, flushAutosave]);

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") flushAutosave();
    };
    window.addEventListener("pagehide", flushAutosave);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flushAutosave);
      document.removeEventListener("visibilitychange", onHidden);
      flushAutosave();
    };
  }, [flushAutosave]);

  /** Forgets this card's autosave: the idea is filed (or the user cleared it). */
  const forgetAutosave = useCallback(() => {
    unsaved.current = false;
    skipSaveKey.current = addContentKey(latestContent.current);
    clearAddAutosave({ card: owner.current.card });
    setOthers(unfinishedCards(owner.current.card).length);
  }, []);

  /** Takes ?draft off the address: the card on screen is no longer that note's. */
  function leaveDraft(): boolean {
    if (!urlDraftId) return false;
    // Opened again, that note fills the form again.
    restoredFor.current = null;
    router.replace("/add", { scroll: false });
    return true;
  }

  /**
   * Once the idea exists (created, merged, linked or enriched): the autosave
   * goes, the sheet's line goes when it is the one carried here, and a
   * draft's ?draft is dropped (the server archived the draft, so a reload
   * must not offer it again). Otherwise the page's data is refreshed. What is
   * typed next is a new card, with no note behind it.
   */
  function afterFiled(refresh: boolean) {
    forgetAutosave();
    setRestoredFrom(null);
    if (owner.current.sheetText) clearSheetDraftIf(owner.current.sheetText);
    startNewCard();
    if (!leaveDraft() && refresh) router.refresh();
  }

  /** Clear: these words go. A note's card goes back to the note as it was kept; anything else is an empty new card. */
  function discardRestored() {
    setResult(null);
    setPendingContent(null);
    setFormError(null);
    forgetAutosave();
    setRestoredFrom(null);
    if (urlDraftId && draftId === urlDraftId) {
      skipSaveKey.current = addContentKey(noteContent());
      loadContent(noteContent());
    } else {
      clearContentFields();
      startNewCard();
    }
    focusFirstField();
  }

  /** Puts the next unfinished card in the form; the one on screen takes its place on the list. */
  function openOther() {
    flushAutosave();
    const next = unfinishedCards(owner.current.card)[0];
    if (!next) {
      // Finished in another tab since.
      setOthers(0);
      return;
    }
    const snap = openUnfinished(next.card);
    if (!snap) {
      setFormError("This browser didn't let it open. Both cards are still kept.");
      return;
    }
    own({ card: snap.card, draftId: snap.draftId, sheetText: snap.sheetText });
    skipSaveKey.current = addContentKey(snap.state);
    loadContent(snap.state);
    setRestoredFrom("autosave");
    setCreated(null);
    setEnrichOutcome(null);
    setFormError(null);
    setOthers(unfinishedCards(snap.card).length);
    if (snap.draftId !== urlDraftId) leaveDraft();
    focusFirstField();
  }

  const selectedField = fields.find((f) => f.id === fieldId) ?? null;

  // ── Word completion and auto-correct (one of each, shared by the prose fields) ──
  const { registerField: completeRef, suggestions: wordHints, accept: acceptWord, bind: completeBind, visible: hintsVisible, flush: flushWords } =
    useWordComplete(vocabulary);
  const [lastEdited, setLastEdited] = useState<(v: string) => void>(() => () => {});
  const autocorrect = useAutocorrect((next) => lastEdited(next), autocorrectOn);

  /**
   * Word completion on one field. The completer follows focus: the field that
   * takes focus becomes the one it reads and writes, so several fields can
   * share it without one shadowing another.
   */
  function complete(spot: HintSpot) {
    return {
      ...completeBind,
      onFocus: (e: React.FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        completeRef(e.currentTarget);
        setHintSpot(spot);
        completeBind.onFocus();
      },
    };
  }
  /** Auto-correct plus completion on one prose field. FORMULA never gets auto-correct (it would corrupt maths). */
  function prose(setter: (v: string) => void, spot: HintSpot = "question") {
    return {
      ...completeBind,
      onKeyUp: (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        autocorrect.onKeyUp(e);
        completeBind.onKeyUp();
      },
      onFocus: (e: React.FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => {
        completeRef(e.currentTarget);
        setHintSpot(spot);
        setLastEdited(() => setter);
        completeBind.onFocus();
      },
    };
  }
  /** Auto-correct alone (fields without completion). */
  function typing(setter: (v: string) => void) {
    return { onKeyUp: autocorrect.onKeyUp, onFocus: () => setLastEdited(() => setter) };
  }

  /** The word-hint strip, beside the field it completes. */
  const hintBar = (spot: HintSpot) => <WordHintBar suggestions={wordHints} onPick={acceptWord} visible={hintsVisible && hintSpot === spot} />;

  /** The fields as IdeaContent, null while incomplete (idea-edit.ts; the idea page's editor reads the same rules). */
  function buildContent(): IdeaContent | null {
    return contentOfAddState(content);
  }
  const ready = buildContent() !== null;

  function handlePreview() {
    const content = buildContent();
    if (!content) return;
    const asked = { key: contentKey, fieldId };
    setChecked(null);
    setFormError(null);
    startPreview(async () => {
      try {
        const res = await previewIdea({ fieldId: fieldId || undefined, content });
        if ("status" in res) setFormError(res.message);
        else setChecked({ ...asked, res });
      } catch (err) {
        setFormError(failureText(err, "The check didn't finish. Try again."));
      }
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    // The keyboard's action key in a row input (Android sends no Enter
    // keydown while composing, so the form submits implicitly): add the next
    // row, as Enter does on desktop. Create and Alt+Enter mark their submit.
    const explicit = explicitSubmit.current;
    explicitSubmit.current = false;
    if (!explicit && rowEnter(document.activeElement)) return;
    if (!explicit && heavy) return;
    const content = buildContent();
    if (!content) return;
    const sentKey = contentKey;
    setPendingContent(content);
    setCreated(null);
    setEnrichOutcome(null);
    setFormError(null);
    startTransition(async () => {
      let res: SubmitIdeaResult;
      try {
        res = await submitIdea({
          fieldId: fieldId || undefined,
          collectionLabel,
          content,
          domainId: fieldId && domainId !== AUTO_DOMAIN ? domainId : undefined,
          draftId,
          variants: variantsAllowed(questionType) ? variants : undefined,
        });
      } catch (err) {
        setFormError(failureText(err, "Couldn't file that. Try again."));
        return;
      }
      if (res.status === "error") {
        // Nothing was written: every field stays as typed (and autosaved).
        setPendingContent(null);
        setFormError(res.message);
        return;
      }
      if (res.status === "created") {
        // Typed into while it was being filed: those words were not sent, so they stay.
        const typedSince = addContentKey(latestContent.current) !== sentKey;
        setResult(null);
        setPendingContent(null);
        setChecked(null);
        if (!typedSince) clearContentFields();
        // The idea stands; its other wordings didn't save (the table not there yet, or a failed write): say so.
        if (res.variants?.error) setFormError(res.variants.error);
        setCreated({
          ideaId: res.ideaId,
          domainId: res.domainId,
          prompt: res.decision.verdict.candidate.prompt,
          points: res.points,
          brought: { xp: res.xp, celebrations: res.celebrations, quiet: heavy },
          focus: res.focus,
          domainName: res.domainName,
          newDomain: res.classification === "NOVELTY",
          placement:
            res.classification === "NOVELTY"
              ? `New topic: ${res.domainName}`
              : `${res.domainName}, ${res.fieldName}${res.routedField?.basis === "WEAK" ? " (a loose fit)" : ""}`,
        });
        afterFiled(true);
        if (typedSince) {
          unsaved.current = true;
          flushAutosave();
        }
        focusFirstField();
      } else {
        // Merge and saturation need reading and a decision, so they take over the form.
        setResult(res);
        // Merged: the idea exists (as the card it matched). Saturated waits for Link or Enrich.
        if (res.status === "merged") afterFiled(false);
      }
    });
    // The word choices go after the submit's own action (Next runs a client's actions one at a time).
    flushWords();
  }

  /** Alt+Enter (Mac Option+Enter) anywhere in the form: Create, when the content is ready. */
  function onFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (!isKey(e.nativeEvent, CREATE_KEY)) return;
    e.preventDefault();
    if (!ready || isPending || heavy) return;
    explicitSubmit.current = true;
    formRef.current?.requestSubmit();
    explicitSubmit.current = false;
  }

  /** A row input's list and index (data-add-list / data-add-row), or null. */
  function rowOf(el: Element | null): { list: RowList; index: number } | null {
    if (!(el instanceof HTMLInputElement)) return null;
    const list = el.dataset.addList;
    const index = Number(el.dataset.addRow);
    if ((list !== "LIST" && list !== "ORDER" && list !== "MULTI" && list !== "WORDING") || !Number.isInteger(index)) return null;
    return { list, index };
  }

  /** Applies a row key (rowKeyEdit) to its list; false when the key is not one for the rows. */
  function applyRowKey(list: RowList, index: number, key: "Enter" | "Backspace"): boolean {
    const items = list === "LIST" ? listItems : list === "ORDER" ? orderItems : list === "WORDING" ? variants : options;
    // Other wordings are optional and capped; the rest start at two rows.
    const edit = rowKeyEdit(items, index, key, list === "WORDING" ? { min: 0, max: VARIANTS_MAX } : {});
    if (!edit) return false;
    if (list === "LIST") setListItems(edit.items);
    else if (list === "ORDER") setOrderItems(edit.items);
    else if (list === "WORDING") setVariants(edit.items);
    else {
      setOptions(edit.items);
      // The right answer and the dashed (suggested) rows follow their rows.
      setCorrectIndex((c) => remapRowIndex(c, edit) ?? Math.max(0, (edit.removedAt ?? 0) - 1));
      setGeneratedIndices((prev) => new Set([...prev].flatMap((i) => remapRowIndex(i, edit) ?? [])));
    }
    requestAnimationFrame(() => {
      const el = formRef.current?.querySelector<HTMLInputElement>(`[data-add-list="${list}"][data-add-row="${edit.focus}"]`);
      if (!el) {
        // The last wording went: its Add button is what is left.
        formRef.current?.querySelector<HTMLElement>(".add-variants [data-add]")?.focus();
        return;
      }
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    return true;
  }

  /** An implicit submit from a row input becomes that row's Enter. */
  function rowEnter(el: Element | null): boolean {
    const row = rowOf(el);
    if (!row) return false;
    applyRowKey(row.list, row.index, "Enter");
    // Handled even at the row limit: the keyboard's Enter in a row never files the idea.
    return true;
  }

  /** Enter adds the next row (never submits); Backspace in an empty row removes it. */
  function onRowKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return;
    const row = rowOf(e.currentTarget);
    if (!row) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) applyRowKey(row.list, row.index, "Enter");
    } else if (e.key === "Backspace" && !e.shiftKey && e.currentTarget.value === "") {
      if (applyRowKey(row.list, row.index, "Backspace")) e.preventDefault();
    }
  }

  // The celebration, once per created idea: a T0 mark always, and one T1 chime: the new level's, else a new domain's.
  useEffect(() => {
    if (!created || celebrated.current === created.ideaId) return;
    celebrated.current = created.ideaId;
    const { brought } = created;
    const paid = [broughtWords(brought), `${signedFigure(created.points)} review points`].filter(Boolean).join(", ");
    const made = `Created. ${paid}${created.focus ? `, with today's focus on ${created.focus.fieldName}` : ""}.`;
    const text = created.newDomain ? `${made} It opened a new topic, ${created.domainName}.` : made;
    const levelled = !brought.quiet && brought.celebrations.some((e) => e.kind === "level-up");
    playBrought(brought, brought.quiet);
    void mark({
      kind: "idea-created",
      id: `idea:${created.ideaId}`,
      text,
      amount: { kind: "pts", value: created.points },
      from: createRef.current,
      say: levelled || !created.newDomain,
    });
    if (created.newDomain && !levelled) {
      chime({
        kind: "domain-created",
        id: `domain:${created.domainId}`,
        text: `New topic · ${created.domainName}`,
        say: text,
        sweepEl: bannerRef.current,
        burstEl: badgeRef.current,
      });
    }
  }, [created]);

  function handleLink(existingIdeaId: string) {
    if (!pendingContent) return;
    const prompt = result?.status === "saturated" ? result.decision.verdict.candidate.prompt : "";
    setFormError(null);
    startTransition(async () => {
      try {
        const res = await linkIdea({ content: pendingContent, collectionLabel, existingIdeaId, variants: variantsAllowed(questionType) ? variants : undefined, draftId });
        if ("status" in res) {
          // Nothing was written: the choice stays open and the text is kept.
          setFormError(res.message);
          return;
        }
        setResult(null);
        setPendingContent(null);
        setChecked(null);
        setEnrichOutcome(null);
        clearContentFields();
        // The card stands; its other wordings didn't save: say so, as after Create.
        if (res.variants?.error) setFormError(res.variants.error);
        setCreated({
          ideaId: res.ideaId,
          domainId: res.domainId,
          prompt,
          points: res.points,
          brought: { xp: res.xp, celebrations: res.celebrations, quiet: heavy },
          focus: null,
          domainName: res.domainName,
          newDomain: false,
          placement: `Linked in ${res.domainName}`,
        });
        afterFiled(true);
        focusFirstField();
      } catch (err) {
        setFormError(failureText(err, "Couldn't link that. Try again."));
      }
    });
  }

  function handleEnrich(targetIdeaId: string, similarity: number) {
    if (!pendingContent) return;
    setFormError(null);
    startTransition(async () => {
      try {
        const res = await enrichIdea({ targetIdeaId, content: pendingContent, similarity, variants: variantsAllowed(questionType) ? variants : undefined, draftId });
        if (res.status === "error") {
          setFormError(res.message);
          return;
        }
        // "no_new_information": the synthesis found nothing the node lacks. Said, not hidden.
        setEnrichOutcome({ status: res.status, ideaId: targetIdeaId });
        if (res.status === "enriched") {
          setResult(null);
          setPendingContent(null);
          setChecked(null);
          clearContentFields();
          // The detail is in; its other wordings aren't: say so, with the words.
          if (res.variants?.error) setFormError(res.variants.error);
          afterFiled(true);
          focusFirstField();
        }
      } catch (err) {
        setFormError(failureText(err, "Couldn't add that. Try again."));
      }
    });
  }

  function fillDistractors() {
    const correct = options[correctIndex]?.trim();
    if (!correct) return;
    setDistractorError(null);
    startDistractors(async () => {
      const field = fields.find((f) => f.id === (fieldId || preview?.fieldId));
      const res = await reach(
        () =>
          suggestDistractors({
            correctAnswer: correct,
            fieldName: field?.name,
            prompt: options.filter((_, i) => i !== correctIndex).map((o) => o.trim()).filter(Boolean).join(" / ") || undefined,
          }),
        "Couldn't reach the server. Your options are still here. Try again."
      );
      if (!res.ok) {
        setDistractorError(res.error);
        return;
      }
      // Overwrites every row but the right one, growing to four: stubs left in the list are free eliminations.
      const wrong = [...res.distractors];
      const filled: string[] = [];
      const marked = new Set<number>();
      for (let i = 0; i < Math.max(options.length, wrong.length + 1); i++) {
        if (i === correctIndex) {
          filled.push(correct);
          continue;
        }
        const next = wrong.shift();
        if (next === undefined) {
          filled.push(options[i] ?? "");
          continue;
        }
        filled.push(next);
        marked.add(i);
      }
      setOptions(filled);
      setGeneratedIndices(marked);
    });
  }

  // ── Blank it (CLOZE): a pill while the sentence has a selection ─────────
  const [clozeSelected, setClozeSelected] = useState(false);
  const [blankNote, setBlankNote] = useState("");

  const readClozeSelection = useCallback(() => {
    const el = clozeRef.current;
    if (!el || document.activeElement !== el) return;
    setClozeSelected(el.value.slice(el.selectionStart, el.selectionEnd).trim() !== "");
  }, []);

  useEffect(() => {
    if (questionType !== "CLOZE") return;
    document.addEventListener("selectionchange", readClozeSelection);
    return () => document.removeEventListener("selectionchange", readClozeSelection);
  }, [questionType, readClozeSelection]);

  /** Wraps the selection in {{ }} through the browser's own editing, so Ctrl+Z undoes it like typing. */
  function blankSelection() {
    const el = clozeRef.current;
    if (!el) return;
    const wrapped = wrapSelection(el.value, el.selectionStart, el.selectionEnd);
    if (!wrapped) {
      setBlankNote(el.selectionStart === el.selectionEnd ? "Select the words to blank first." : "That part already holds a blank.");
      return;
    }
    el.focus();
    el.setSelectionRange(wrapped.from, wrapped.to);
    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, `{{${wrapped.blank}}}`) && el.value === wrapped.text;
    } catch {
      inserted = false;
    }
    if (!inserted) {
      setClozeText(wrapped.text);
      requestAnimationFrame(() => el.setSelectionRange(wrapped.start, wrapped.end));
    }
    setClozeSelected(false);
    setBlankNote(`Blanked “${wrapped.blank}”.`);
  }

  /** Content only: Field, Domain and format survive, since the next idea is usually a sibling. */
  function clearContentFields() {
    setShortQuestion("");
    setShortAnswer("");
    setShortCaseSensitive(false);
    setFormulaQuestion("");
    setFormulaAnswer("");
    setClozeText("");
    setListPrompt("");
    setListItems(["", ""]);
    setOrderPrompt("");
    setOrderItems(["", ""]);
    setNumericPrompt("");
    setNumericValue("");
    setNumericTolerance("0");
    setNumericUnit("");
    setOptions(["", ""]);
    setCorrectIndex(0);
    setVariants([]);
    setGeneratedIndices(new Set());
  }

  function reset() {
    setResult(null);
    setPendingContent(null);
    setChecked(null);
    setFormError(null);
    setEnrichOutcome(null);
    clearContentFields();
    focusFirstField();
  }

  /** Drop mine: these words go. What is typed next is another card, so a note behind this one stays in Notes. */
  function dropMine() {
    reset();
    forgetAutosave();
    setRestoredFrom(null);
    startNewCard();
    leaveDraft();
  }

  /** Back to the form with every word as typed. */
  function rewrite() {
    setResult(null);
    setFormError(null);
    setEnrichOutcome(null);
    focusFirstField();
  }

  // A check's answer opens under its button: bring it clear of the Create bar.
  useEffect(() => {
    if (preview) checkRef.current?.scrollIntoView({ block: "nearest" });
  }, [preview]);

  // A verdict that takes over the form takes focus too, so it is read and not missed.
  useEffect(() => {
    if (result) decideRef.current?.focus();
  }, [result]);

  // Above the merge line the submission was folded into an existing node: information, not success.
  if (result?.status === "merged") {
    return (
      <section className="cf cf-decide" aria-labelledby="add-merged-h">
        <div>
          <h2 id="add-merged-h" className="cf-h" ref={decideRef} tabIndex={-1}>
            You already have this one
          </h2>
          <p className="t-meta">Counted toward that card. Nothing new was made.{result.variants && " Your other wordings are kept with it."}</p>
        </div>
        <VerdictCompare verdict={result.decision.verdict} />
        <VerdictDetail verdict={result.decision.verdict} />
        <div className="cf-acts">
          <Button variant="primary" size="lg" onClick={reset}>
            Add another
          </Button>
          <Button variant="secondary" size="lg" href={`/library/${result.targetIdeaId}`}>
            Open that card
          </Button>
        </div>
      </section>
    );
  }

  if (result?.status === "saturated") {
    const v = result.decision.verdict;
    return (
      <section className="cf cf-decide" aria-labelledby="add-sat-h">
        <div>
          <h2 id="add-sat-h" className="cf-h" ref={decideRef} tabIndex={-1}>
            Something close is already here
          </h2>
          <p className="t-meta">
            <RelationLabel relation={result.decision.relation} label={result.decision.label} />
            {SUGGESTION_NOTE[v.suggest] && ` · ${SUGGESTION_NOTE[v.suggest]}`}
          </p>
        </div>
        <VerdictCompare verdict={v} />
        <VerdictDetail verdict={v} />
        <div>
          {enrichOutcome?.status === "no_new_information" && (
            <p className="ink-0" role="status">
              That card already covers it. Nothing was added.
            </p>
          )}
          {formError && (
            <p className="st-error" role="alert">
              {formError}
            </p>
          )}
          <div className="cf-choice">
            <button type="button" className={buttonClass(v.suggest === "link" ? "primary" : "secondary", "lg", false)} disabled={isPending} onClick={() => handleLink(result.matchedIdeaId)}>
              Keep both
              <span>Linked, up to {CARD_XP.write} XP</span>
            </button>
            <button
              type="button"
              className={buttonClass(v.suggest === "enrich" ? "primary" : "secondary", "lg", false)}
              disabled={isPending}
              onClick={() => handleEnrich(result.matchedIdeaId, result.similarity)}
            >
              Add to that card
              <span>No new card</span>
            </button>
          </div>
          <div className="cf-acts">
            {v.suggest === "discard" && (
              <Button variant="primary" disabled={isPending} onClick={dropMine}>
                Drop mine
              </Button>
            )}
            <Button variant="quiet" disabled={isPending} onClick={rewrite}>
              Rewrite
            </Button>
            <Button variant="quiet" href={`/library/${result.matchedIdeaId}`}>
              Open that card
            </Button>
          </div>
          <p className="t-meta" role="status">
            {isPending ? "Working…" : ""}
          </p>
        </div>
      </section>
    );
  }

  const addRow = (setItems: (v: string[]) => void, items: string[]) => setItems([...items, ""]);
  const answerProblem = questionType === "SHORT" ? shortAnswerProblem(shortAnswer) : null;
  // Said only once the answer uses a list or a key word; plain text needs no explaining.
  const answerRule = questionType === "SHORT" && !answerProblem && parseShortAnswer(shortAnswer).kind !== "text" ? shortAnswerRule(shortAnswer, shortCaseSensitive) : null;
  /** What is set under More, said while it is closed. */
  const setAside = [
    questionType !== "SHORT" && TYPE_META[questionType].label,
    selectedField && (selectedField.domains.find((d) => d.id === domainId)?.name ?? selectedField.name),
    questionType === "SHORT" && shortCaseSensitive && "Case sensitive",
    collectionLabel !== "BOOK" && COLLECTIONS.find((c) => c.value === collectionLabel)?.label,
  ].filter(Boolean);

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onKeyDown={onFormKeyDown}
      className="cf add-form"
      data-kb={inset > 0 ? "" : undefined}
      style={{ "--kb": `${inset}px` } as React.CSSProperties}
    >
      {/* ── Created (the exact figures from the action) ── */}
      {created && (
        <div ref={bannerRef} className="cf-done">
          <span ref={badgeRef} className="cf-ok" aria-hidden="true">
            <Icon name="check" />
          </span>
          <div className="cf-done-t">
            <p>{created.prompt || "Created"}</p>
            <p className="t-meta">
              {broughtWords(created.brought) && `${broughtWords(created.brought)} · `}
              <Amount kind="pts" value={created.points} />
              {created.focus && ` (focus ×${formatNumber(created.focus.multiplier, 2)})`} · {created.placement} · due now
            </p>
          </div>
          <Button variant="quiet" href={`/library/${created.ideaId}`} aria-label="Open the new card">
            Open
          </Button>
        </div>
      )}

      {enrichOutcome?.status === "enriched" && (
        <div className="cf-done" role="status">
          <span className="cf-ok" aria-hidden="true">
            <Icon name="check" />
          </span>
          <div className="cf-done-t">
            <p>Added to that card</p>
          </div>
          <Button variant="quiet" href={`/library/${enrichOutcome.ideaId}`} aria-label="Open that card">
            Open
          </Button>
        </div>
      )}

      {restoredFrom && (
        <div className="cf-done">
          <p className="cf-done-t t-meta" role="status">
            {restoredFrom === "handoff" ? "From your quick note" : draftId && !urlDraftId ? "Your unfinished card is back. It began as a note" : "Your unfinished card is back"}
          </p>
          <Button variant="quiet" onClick={discardRestored}>
            {urlDraftId && draftId === urlDraftId ? "Use the note" : "Clear"}
          </Button>
        </div>
      )}

      {others > 0 && (
        <div className="cf-done">
          <p className="cf-done-t t-meta">{others === 1 ? "You also have an unfinished card" : `You also have ${others} unfinished cards`}</p>
          <Button variant="quiet" onClick={openOther} disabled={isPending} aria-label="Open the unfinished card. This one is kept.">
            Open
          </Button>
        </div>
      )}

      {/* ── Content first ── */}
      {questionType === "SHORT" && (
        <>
          <div>
            <div className="cf-head">
              <label htmlFor={ids.q}>Question</label>
              {hintBar("question")}
            </div>
            <textarea
              id={ids.q}
              data-first-field
              className="st-input cf-q"
              rows={2}
              value={shortQuestion}
              onChange={(e) => setShortQuestion(e.target.value)}
              {...prose(setShortQuestion)}
            />
          </div>
          <div>
            <div className="cf-head">
              <label htmlFor={ids.a}>Answer</label>
              {hintBar("answer")}
            </div>
            <textarea
              id={ids.a}
              data-answer-field
              className="st-input"
              rows={3}
              value={shortAnswer}
              onChange={(e) => setShortAnswer(e.target.value)}
              {...complete("answer")}
            />
            {answerProblem && (
              <p className="st-error" role="alert">
                {answerProblem}
              </p>
            )}
            {answerRule && <p className="st-hint">{answerRule}</p>}
          </div>
        </>
      )}

      {questionType === "CLOZE" && (
        <div>
          <div className="cf-head">
            <label htmlFor={ids.cloze}>Sentence</label>
            {hintBar("question")}
          </div>
          <textarea
            id={ids.cloze}
            ref={clozeRef}
            data-first-field
            className="st-input cf-q"
            rows={3}
            value={clozeText}
            onChange={(e) => setClozeText(e.target.value)}
            {...prose(setClozeText)}
            onKeyDown={(e) => {
              completeBind.onKeyDown(e);
              if (e.defaultPrevented) return;
              if (isKey(e.nativeEvent, BLANK_KEY)) {
                e.preventDefault();
                blankSelection();
              }
            }}
            onSelect={readClozeSelection}
            onBlur={(e) => {
              completeBind.onBlur();
              // The pill keeps its selection: it never takes focus (mousedown is held).
              if (!(e.relatedTarget instanceof HTMLElement && e.relatedTarget.dataset.blankIt !== undefined)) setClozeSelected(false);
            }}
            aria-keyshortcuts={ariaKeysOf("idea-blank")}
            placeholder="The capital of France is {{Paris}}."
          />
          <div className="cf-under">
            {clozeSelected ? (
              <Button variant="secondary" data-blank-it="" onMouseDown={(e) => e.preventDefault()} onClick={blankSelection} title={`Blank the selected words (${BLANK_KEY})`}>
                Blank it
              </Button>
            ) : clozeText.trim() && countClozeBlanks(clozeText) > 0 ? (
              <p className="t-meta">
                Asks: <span className="ink-0">{parseCloze(clozeText).blanked}</span>
              </p>
            ) : (
              <p className="t-meta">Select the words to blank.</p>
            )}
            <span className="sr-only" aria-live="polite">
              {blankNote}
            </span>
          </div>
        </div>
      )}

      {questionType === "NUMERIC" && (
        <>
          <div>
            <div className="cf-head">
              <label htmlFor={ids.q}>Question</label>
              {hintBar("question")}
            </div>
            <textarea
              id={ids.q}
              data-first-field
              className="st-input cf-q"
              rows={2}
              value={numericPrompt}
              onChange={(e) => setNumericPrompt(e.target.value)}
              {...prose(setNumericPrompt)}
              placeholder="Acceleration due to gravity at sea level?"
            />
          </div>
          <div className="cf-three">
            <LabelledInput label="Value" mono inputMode="decimal" value={numericValue} onChange={setNumericValue} placeholder="9.81" problem={plainNumberProblem(numericValue)} />
            <LabelledInput label="Tolerance ±" mono inputMode="decimal" value={numericTolerance} onChange={setNumericTolerance} placeholder="0.05" problem={plainNumberProblem(numericTolerance)} />
            <LabelledInput label="Unit" value={numericUnit} onChange={setNumericUnit} placeholder="m/s²" />
          </div>
        </>
      )}

      {(questionType === "LIST" || questionType === "ORDER") && (
        <>
          <div>
            <div className="cf-head">
              <label htmlFor={ids.q}>Question</label>
            </div>
            <textarea
              id={ids.q}
              data-first-field
              className="st-input cf-q"
              rows={2}
              value={questionType === "LIST" ? listPrompt : orderPrompt}
              onChange={(e) => (questionType === "LIST" ? setListPrompt : setOrderPrompt)(e.target.value)}
              {...typing(questionType === "LIST" ? setListPrompt : setOrderPrompt)}
              placeholder={questionType === "LIST" ? "Name the four bases in DNA" : "Order the stages of mitosis"}
            />
          </div>
          <fieldset className="add-items cf-set">
            <legend>{questionType === "LIST" ? "Items, in any order" : "Steps, in the right order"}</legend>
            {(questionType === "LIST" ? listItems : orderItems).map((item, i) => {
              const setItems = questionType === "LIST" ? setListItems : setOrderItems;
              const items = questionType === "LIST" ? listItems : orderItems;
              return (
                <div key={i} className="cf-item">
                  <input
                    type="text"
                    className="st-input"
                    aria-label={`${questionType === "LIST" ? "Item" : "Step"} ${i + 1}`}
                    placeholder={String(i + 1)}
                    value={item}
                    onChange={(e) => setItems(items.map((v, j) => (j === i ? e.target.value : v)))}
                    onKeyDown={onRowKeyDown}
                    data-add-list={questionType}
                    data-add-row={i}
                    enterKeyHint="enter"
                  />
                  {items.length > 2 && (
                    <Button variant="quiet" className="cf-x" aria-label={`Remove ${questionType === "LIST" ? "item" : "step"} ${i + 1}`} onClick={(e) => {
                      setItems(items.filter((_, j) => j !== i));
                      keepFocus(e);
                    }}>
                      <Icon name="x" />
                    </Button>
                  )}
                </div>
              );
            })}
            <Button variant="quiet" icon="plus" className="cf-add" data-add="" onClick={() => addRow(questionType === "LIST" ? setListItems : setOrderItems, questionType === "LIST" ? listItems : orderItems)}>
              Add {questionType === "LIST" ? "item" : "step"}
            </Button>
          </fieldset>
        </>
      )}

      {questionType === "FORMULA" && (
        <>
          <div>
            <div className="cf-head">
              <span>Question</span>
            </div>
            <EquationField value={formulaQuestion} onChange={setFormulaQuestion} />
          </div>
          <div>
            <div className="cf-head">
              <span>Answer, as an expression</span>
            </div>
            <AnswerExpressionField value={formulaAnswer} onChange={setFormulaAnswer} />
          </div>
        </>
      )}

      {questionType === "MULTI" && (
        <fieldset className="add-items cf-set">
          <legend>Options. Mark the right one.</legend>
          {options.map((opt, i) => (
            <div key={i} className="cf-item">
              <label className="cf-pick">
                <input type="radio" name="correct-option" checked={correctIndex === i} onChange={() => setCorrectIndex(i)} />
                <span className="sr-only">Option {i + 1} is the right one</span>
              </label>
              <input
                type="text"
                data-first-field={i === 0 ? true : undefined}
                className="st-input"
                aria-label={`Option ${i + 1}${correctIndex === i ? " (right)" : ""}`}
                value={opt}
                onChange={(e) => {
                  setOptions((prev) => prev.map((o, idx) => (idx === i ? e.target.value : o)));
                  setGeneratedIndices((prev) => {
                    if (!prev.has(i)) return prev;
                    const next = new Set(prev);
                    next.delete(i);
                    return next;
                  });
                }}
                {...complete("options")}
                onKeyDown={(e) => {
                  completeBind.onKeyDown(e);
                  if (!e.defaultPrevented) onRowKeyDown(e);
                }}
                data-add-list="MULTI"
                data-add-row={i}
                enterKeyHint="enter"
                data-generated={generatedIndices.has(i) ? "1" : undefined}
              />
              {options.length > 2 && (
                <Button
                  variant="quiet"
                  className="cf-x"
                  aria-label={`Remove option ${i + 1}`}
                  onClick={(e) => {
                    keepFocus(e);
                    setOptions((prev) => prev.filter((_, idx) => idx !== i));
                    setCorrectIndex((c) => (c >= i && c > 0 ? c - 1 : c));
                    setGeneratedIndices((prev) => new Set([...prev].flatMap((j) => (j === i ? [] : j > i ? j - 1 : j))));
                  }}
                >
                  <Icon name="x" />
                </Button>
              )}
            </div>
          ))}
          {hintBar("options")}
          <div className="cf-acts">
            <Button variant="quiet" icon="plus" className="cf-add" data-add="" onClick={() => setOptions((prev) => [...prev, ""])}>
              Add option
            </Button>
            {/* The model is better than the author at wrong options that look right. Everything it
                returns lands in these editable rows (dashed until edited); nothing is written unread. */}
            <Button
              variant="secondary"
              onClick={fillDistractors}
              disabled={distractorsPending || heavy || !options[correctIndex]?.trim()}
              title={options[correctIndex]?.trim() ? "Write three wrong options that look right" : "Fill in the right option first"}
            >
              {distractorsPending ? "Writing…" : "Suggest wrong ones"}
            </Button>
          </div>
          {distractorError && (
            <p className="st-error" role="alert">
              {distractorError}
            </p>
          )}
          {generatedIndices.size > 0 && !distractorError && <p className="st-hint">Read the {generatedIndices.size} dashed ones before creating.</p>}
        </fieldset>
      )}

      {autocorrect.recent.length > 0 && (
        <p className="t-meta" aria-live="polite">
          Fixed {autocorrect.recent.map((c) => `${c.from} → ${c.to}`).join(", ")}. Ctrl+Z undoes it.
        </p>
      )}

      {heavy && <People />}

      {/* ── Everything that has a good default ── */}
      <details className="cf-more" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
        <summary>
          More
          <Icon name="chev" />
          {setAside.length > 0 && <span className="cf-aside">{setAside.join(" · ")}</span>}
        </summary>
        <div className="cf-more-body">
          <div role="group" aria-label="Format">
            <h3>Format</h3>
            <div className="cf-types">
              {TYPES.map((type, i) => (
                <button
                  key={type}
                  type="button"
                  className="add-type"
                  aria-pressed={questionType === type}
                  aria-keyshortcuts={FORMAT_KEYS[i] ? ariaKeyOf(FORMAT_KEYS[i]) : undefined}
                  onClick={() => chooseFormat(type)}
                >
                  {TYPE_META[type].label}
                  {/* Its key (Alt 1 … Alt 7), on a mouse and keyboard only: study.css .add-type-key. */}
                  {FORMAT_KEYS[i] && (
                    <span className="add-type-key" aria-hidden="true">
                      {keyParts(FORMAT_KEYS[i]).join(" ")}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="t-meta">
              {TYPE_META[questionType].hint} · {CARD_XP.write} XP, at most {CARD_XP.writeDayMax} a day · {XP_BASE[questionType]} review points
            </p>
          </div>

          {/* ── Where it goes ── */}
          <div>
            {/* With no Field yet there is nothing to choose: the first card makes General. */}
            {fields.length > 0 && (
              <div className="cf-two">
                <div>
                  <label className="cf-label" htmlFor={ids.field}>
                    Field
                  </label>
                  <div className="cf-select">
                    <select
                      id={ids.field}
                      className="st-input"
                      value={fieldId}
                      onChange={(e) => {
                        setFieldId(e.target.value);
                        // Domains belong to a Field: a carried-over choice would point at one it doesn't own.
                        setDomainId(AUTO_DOMAIN);
                      }}
                    >
                      <option value={AUTO_FIELD}>{preview?.routedField ? `${preview.routedField.fieldName} (guess)` : "Guess it"}</option>
                      {fields.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <Icon name="chev" />
                  </div>
                </div>
                <div>
                  <label className="cf-label" htmlFor={ids.domain}>
                    Topic
                  </label>
                  <div className="cf-select">
                    <select id={ids.domain} className="st-input" value={domainId} onChange={(e) => setDomainId(e.target.value)} disabled={!selectedField}>
                      <option value={AUTO_DOMAIN}>Find it</option>
                      {selectedField?.domains.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <Icon name="chev" />
                  </div>
                </div>
              </div>
            )}
            <p className="t-meta">
              {fields.length === 0 ? (
                "Your first cards go to a field called General. You can sort them later."
              ) : !selectedField && preview?.routedField ? (
                <>
                  {BASIS_NOTE[preview.routedField.basis]}
                  {preview.routedField.basis === "WEAK" && (
                    <>
                      {" "}
                      <Link className="link" href="/structure">
                        Fields &amp; Topics
                      </Link>
                    </>
                  )}
                </>
              ) : focus ? (
                `Today's focus, ${focus.fieldName}, pays ×${formatNumber(focus.multiplier, 2)} review points.`
              ) : (
                "Left alone, both are found when it's filed."
              )}
            </p>
          </div>

          {questionType === "SHORT" && (
            <>
              <div>
                <h3>Lists and key words</h3>
                <p className="t-meta">
                  <b>[red, green]</b> passes in any order, <b>2 of [a, b, c]</b> on any two, <b>|rise|</b> on a synonym.
                </p>
              </div>
              <div className="cf-switch">
                <div>
                  <h3>Case sensitive</h3>
                  <p className="t-meta">For symbols like Co and CO.</p>
                </div>
                <Switch checked={shortCaseSensitive} onChange={setShortCaseSensitive} label="Case sensitive" />
              </div>
            </>
          )}

          {/* Other ways to ask it: a review shows the original or one of these, picked at random (idea-variants.ts). */}
          {variantsAllowed(questionType) && (
            <fieldset className="add-items add-variants">
              <legend>Other ways to ask it</legend>
              <p className="t-meta">Each review picks one. Same answer for all.</p>
              {hintBar("wordings")}
              {variants.map((v, i) => {
                const setAt = (next: string) => setVariants((list) => list.map((x, j) => (j === i ? next : x)));
                return (
                  <div key={i} className="cf-item">
                    <input
                      type="text"
                      className="st-input"
                      aria-label={`Wording ${i + 2}`}
                      value={v}
                      maxLength={VARIANT_MAX_CHARS}
                      onChange={(e) => setAt(e.target.value)}
                      {...(questionType === "FORMULA" ? {} : prose(setAt, "wordings"))}
                      onKeyDown={(e) => {
                        if (questionType !== "FORMULA") completeBind.onKeyDown(e);
                        if (!e.defaultPrevented) onRowKeyDown(e);
                      }}
                      data-add-list="WORDING"
                      data-add-row={i}
                      enterKeyHint="enter"
                    />
                    <Button variant="quiet" className="cf-x" aria-label={`Remove wording ${i + 2}`} onClick={(e) => {
                      setVariants((list) => list.filter((_, j) => j !== i));
                      keepFocus(e);
                    }}>
                      <Icon name="x" />
                    </Button>
                  </div>
                );
              })}
              {variants.length < VARIANTS_MAX && (
                <Button variant="quiet" icon="plus" className="cf-add" data-add="" onClick={(e) => {
                  setVariants((list) => [...list, ""]);
                  keepFocus(e);
                }}>
                  Add a wording
                </Button>
              )}
            </fieldset>
          )}

          <div>
            <h3>Collection</h3>
            <Segmented value={collectionLabel} options={COLLECTIONS} onChange={setCollectionLabel} label="Collection" />
          </div>

          <div className="cf-switch">
            <div>
              <h3>Auto-correct</h3>
              <p className="t-meta">Fixes typos and shorthand.</p>
            </div>
            <Switch
              checked={autocorrectOn}
              onChange={(next) => {
                setAutocorrectOn(next);
                autocorrect.clearRecent();
              }}
              label="Auto-correct"
            />
          </div>

          {/* ── Check first (previewIdea writes nothing) ── */}
          <div>
            <div className="cf-switch">
              <div>
                <h3>Already have it?</h3>
                <p className="t-meta">Looks without saving.</p>
              </div>
              <Button variant="secondary" onClick={handlePreview} disabled={isPreviewing || isPending || heavy || !ready}>
                {isPreviewing ? "Checking…" : "Check first"}
              </Button>
            </div>
            {preview && (
              <section className="cf-check" ref={checkRef} aria-label="Checked first">
                <VerdictCompare verdict={preview.verdict} fieldName={preview.fieldName} />
                <VerdictDetail verdict={preview.verdict} />
                <p className="t-meta">
                  {preview.action === "CREATE_NEW_NODE"
                    ? `Create will file it in ${preview.fieldName}${preview.routedField ? " (guessed)" : ""}`
                    : preview.action === "SATURATION"
                      ? "Create will stop and ask you"
                      : "Create will count it toward that card"}
                  {preview.action !== "MERGE_EXACT" && (
                    <>
                      {` · up to ${CARD_XP.write} XP, `}
                      <span className="cur">
                        <CurrencyGlyph kind="pts" />
                        {approx(preview.projectedPoints)} review pts
                      </span>
                      {preview.focusMultiplier ? ` (focus ×${formatNumber(preview.focusMultiplier, 2)})` : ""}
                    </>
                  )}
                  {preview.nSimilar > 0 && ` · ${preview.nSimilar} close card${preview.nSimilar === 1 ? " lowers" : "s lower"} it`}
                </p>
              </section>
            )}
          </div>
        </div>
      </details>

      <div className="add-sticky cf-bar">
        {formError && (
          <p className="st-error" role="alert">
            {formError}
          </p>
        )}
        {heavy && <p className="t-meta">{PEOPLE_KEPT}</p>}
        {heavy ? (
          // No submit button in the form, so Enter saves nothing.
          <Button
            variant="secondary"
            size="lg"
            disabled={isPending || !ready}
            onClick={() => {
              explicitSubmit.current = true;
              formRef.current?.requestSubmit();
              explicitSubmit.current = false;
            }}
          >
            {isPending ? "Filing…" : "Make it a card"}
          </Button>
        ) : (
          // A plain button with the kit's classes: its aria-keyshortcuts and keycap come from shortcuts.ts 'idea-create'.
          <button
            ref={createRef}
            type="submit"
            className={buttonClass("primary", "lg", false, "cf-create")}
            disabled={isPending || !ready}
            aria-keyshortcuts={ariaKeysOf("idea-create")}
            // Focus stays in the field, so the phone's keyboard is still up for the next idea.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              // The submit fires inside this click; the reset covers a click that submits nothing.
              explicitSubmit.current = true;
              setTimeout(() => {
                explicitSubmit.current = false;
              }, 0);
            }}
          >
            {isPending ? "Filing…" : "Create"}
            <span className="kbd" aria-hidden="true">
              {CREATE_KEY}
            </span>
          </button>
        )}
      </div>
    </form>
  );
}

function LabelledInput({
  label,
  value,
  onChange,
  placeholder,
  mono,
  inputMode,
  problem = null,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  mono?: boolean;
  inputMode?: "decimal" | "text";
  /** Why what is typed can't be used, said under the field. */
  problem?: string | null;
}): ReactNode {
  const id = useId();
  return (
    <div>
      <label className="cf-label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        className={mono ? "st-input num" : "st-input"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-p` : undefined}
      />
      {problem && (
        <p className="st-error" id={`${id}-p`} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
