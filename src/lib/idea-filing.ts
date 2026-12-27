/**
 * Filing a note without losing it (capture.md 'Idea capture without the
 * round trip' part 6; second-brain spec, lane A items 11 and 12).
 *
 * Two halves:
 *
 * 1. The rules the idea write path runs on, pure: how long each model call
 *    may take and what stands in when it fails (modelOr), the honest error a
 *    submission returns when the embedding service is unreachable, the
 *    Domain name used when naming fails (fallbackDomainName), which outcomes
 *    archive the Inbox draft, and how a draft row opens on /add. ideas.ts,
 *    dedup.ts and domain-discovery.ts import them; so does
 *    idea-capture-check.ts, which is why this module's static imports stay
 *    free of the database client.
 *
 * 2. Notes become cards. A note is an open IDEA_DRAFT row; saving one never
 *    calls a model. Later, once it is NOTE_SETTLE_MS old (so the capture
 *    toast's Undo and Edit always act on a plain note), sweepNotes files it:
 *    planNote (note-card.ts) picks the front, the user's words are the back
 *    (a note of 2 to 4 words is a subject: the same call writes both sides),
 *    and ideas.ts writes the card under the note's own id, archiving the note
 *    in the same transaction. So filing twice, or from two tabs, makes one
 *    card. A near-duplicate is attached to the card it matches. A bare
 *    question, link or single word waits. A failed model call writes
 *    nothing: the note stays, and the sweep stops and tries it last next time. [Make a card] files one note at
 *    once, switch or no switch: the tap is the consent.
 *
 * Server-only. Never a "use server" module: these take a userId, so they must
 * not be callable from the browser. Nothing here throws; it logs.
 *
 * The submission goes through ideas.ts's `submitIdea`: the creation code (the
 * yield, the IDEA_CREATE row) stays there, where study-side-check pins it.
 * ideas.ts and the database client are loaded on call, which also keeps the
 * import graph free of a cycle (ideas.ts imports this module).
 */
import type { QuestionType } from "@prisma/client";
import type { IdeaContent } from "./idea-payload";
import type { SubmitIdeaInput, SubmitIdeaResult } from "@/app/actions/ideas";
import { embedText, withModelTimeout } from "./gemini";
import { NOTE_FILING_LIVE, NOTE_SETTLE_MS, noteTextOf, planNote, splitNote, type NoteRow, type NoteWait } from "./note-card";
import { escapeShortAnswer } from "./short-answer";
import { embeddingTextFromStored } from "./embedding-text";
import { toVectorLiteral } from "./vector";

// ── Model calls: deadlines and stand-ins ─────────────────────────────────────

/** The embedding a submission cannot do without: dedup and routing both read it. */
export const IDEA_EMBED_TIMEOUT_MS = 10_000;
/** Node synthesis (title, premise, prompt, tags): optional for a form, the Idea is filed without it; a note waits for it. */
export const IDEA_SYNTH_TIMEOUT_MS = 12_000;
/** Naming a new Domain: optional, fallbackDomainName stands in. */
export const IDEA_NAMING_TIMEOUT_MS = 8_000;

/** A known failure, returned rather than thrown because production hides thrown messages. */
export interface IdeaActionError {
  status: "error";
  message: string;
}

/** Nothing was written; the form keeps every field. */
export const EMBED_FAILED: IdeaActionError = {
  status: "error",
  message: "Couldn't reach the embedding service. Your idea is still here. Try again in a minute.",
};

/** A note's question could not be written: nothing was, and the note stays. A form is filed without it (dedup.ts). */
export const SYNTH_FAILED: IdeaActionError = {
  status: "error",
  message: "Couldn't reach the service that writes the question. Your note is still here. Try again in a minute.",
};

/** The model answered, but with no usable fact for these few words. */
export const NO_CARD: IdeaActionError = {
  status: "error",
  message: "No single fact fits these words. Add a few more, or write the answer yourself.",
};
/** After this many such replies a note is left to its owner, so its words are never paid for again and again. */
export const NO_CARD_TRIES = 2;

/** Enrich's synthesis failed: nothing was folded in. */
export const ENRICH_FAILED: IdeaActionError = {
  status: "error",
  message: "Couldn't reach the service that writes the enrichment. Nothing was changed. Try again in a minute.",
};

/**
 * The model's answer, or `fallback(error)` once `ms` pass or the call fails
 * (a missing API key, a network error, a malformed reply), whichever comes
 * first. Never throws unless `fallback` does: a model hiccup is a value on
 * the write path, never an exception. `call` is a thunk, so even a
 * synchronous throw lands here.
 */
export async function modelOr<T>(
  call: () => Promise<T>,
  ms: number,
  fallback: (error: string) => T,
  label: string,
  log: (message: string) => void = (m) => console.warn(m)
): Promise<T> {
  const res = await withModelTimeout(Promise.resolve().then(call), ms);
  if (res.ok) return res.value;
  log(`${label} failed (${res.error}); went on without it.`);
  return fallback(res.error);
}

/** The embedding, or EMBED_FAILED: a submission's one model call it cannot file without. */
export async function embedOrError(call: () => Promise<number[]>, label: string, ms = IDEA_EMBED_TIMEOUT_MS): Promise<number[] | IdeaActionError> {
  const v = await modelOr<number[] | null>(call, ms, () => null, label);
  return v ?? EMBED_FAILED;
}

/** The account has no Field, so there is nowhere to file. The start of the message ideas.ts throws. */
export const NO_FIELD_MESSAGE = "Create a Field before adding ideas";

/** The note was dropped, or turned into something else, before its card was written. */
export const NOTE_GONE: IdeaActionError = { status: "error", message: "That note is no longer here." };

// ── The Domain name when naming fails ────────────────────────────────────────

/** Function words, the embedding text's own labels, and common Vietnamese particles. */
const STOP_WORDS = new Set(
  (
    "a an the and or but nor of to in on at by for from with without into onto over under about above below between " +
    "as is are was were be been being am do does did done has have had having can could will would shall should may might must " +
    "it its it's this that these those there here what which who whom whose why how when where whether if then than so " +
    "not no yes any all some each every both either neither more most less least very too also just only own same such " +
    "i me my we our you your he him his she her they them their one ones vs via per etc eg ie " +
    "correct question answer " +
    "là của và các những có không được cho với một trong này đó gì nào sao thế như để khi thì mà ở tại từ về bị đã sẽ đang rất cũng nhưng hay hoặc"
  ).split(/\s+/)
);

/** Domain names are short labels; a longer one is cut at a word boundary. */
const DOMAIN_NAME_MAX = 40;

function titleCaseWord(w: string): string {
  return w ? w[0].toLocaleUpperCase() + w.slice(1) : w;
}

function capName(name: string): string {
  const s = name.replace(/\s+/g, " ").trim();
  if (s.length <= DOMAIN_NAME_MAX) return s;
  const cut = s.slice(0, DOMAIN_NAME_MAX + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : s.slice(0, DOMAIN_NAME_MAX)).trim();
}

/**
 * A Domain name with no model: the first usable tag in Title Case
 * ('cell-biology' → 'Cell Biology'); else the first three content words with
 * stop-words removed, in Title Case; capped at 40 characters at a word
 * boundary; else '<Field> notes'. The caller still matches it against the
 * Field's existing Domains, case-insensitively, before creating one.
 */
export function fallbackDomainName(fieldName: string, tags: readonly string[], contentText: string): string {
  for (const tag of tags ?? []) {
    if (typeof tag !== "string") continue;
    const words = tag.split(/[\s_-]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    if (words.length > 0) return capName(words.map(titleCaseWord).join(" "));
  }
  const words = (typeof contentText === "string" ? contentText.match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) ?? [] : []).filter(
    (w) => !STOP_WORDS.has(w.toLocaleLowerCase()) && !/^\p{N}+$/u.test(w) && w.length > 1
  );
  if (words.length > 0) return capName(words.slice(0, 3).map(titleCaseWord).join(" "));
  const field = typeof fieldName === "string" ? fieldName.trim() : "";
  return capName(field ? `${field} notes` : "Notes");
}

// ── The Inbox draft ──────────────────────────────────────────────────────────

/** A draft id from a URL or a client: a cuid-shaped string of at most 64 characters, or null. */
export function validDraftId(id: unknown): string | null {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

/**
 * Which outcomes archive the Inbox draft. Created and merged: the idea now
 * exists (merged: as the card it matched), so the draft has done its job.
 * Saturated: nothing was written and the user must still choose Link or
 * Enrich, so the draft stays. Error: nothing was written.
 */
export const ARCHIVES_DRAFT: Readonly<Record<SubmitIdeaResult["status"], boolean>> = {
  created: true,
  merged: true,
  saturated: false,
  error: false,
};

export function filingArchivesDraft(status: SubmitIdeaResult["status"]): boolean {
  return ARCHIVES_DRAFT[status] === true;
}

/** The columns of an IDEA_DRAFT row that carry its text. */
export type IdeaDraftRow = NoteRow;

/**
 * A draft's question and answer for the Add form, from the note's full text
 * (never the title, which keeps 200 characters), split at the same spaced
 * '::' its card would be. No split: it is all question, the answer is empty.
 */
export function ideaDraftContent(row: IdeaDraftRow): { question: string; answer: string } {
  const text = noteTextOf(row);
  const split = splitNote(text);
  return split ? { question: split.left, answer: split.right } : { question: text.replace(/\s*::$/, ""), answer: "" };
}

// ── Notes become cards ───────────────────────────────────────────────────────

/** What one attempt to file a note came to. */
export type NoteFiling =
  | { status: "card"; ideaId: string }
  | { status: "attached"; ideaId: string }
  | { status: "waiting"; why: NoteWait }
  | { status: "error"; message: string };

/** An open note, read back from its row. */
export interface OpenNote extends NoteRow {
  createdAt: Date;
}

const isModelFailure = (res: NoteFiling) => res.status === "error" && (res.message === EMBED_FAILED.message || res.message === SYNTH_FAILED.message);

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** What filing needs from the outside world; stubs in idea-capture-check.ts. */
export interface FilingDeps {
  /** The open (not archived) IDEA_DRAFT row, or null. The text is read back from the row, never from the line. */
  loadDraft(noteId: string): Promise<OpenNote | null>;
  /** What an earlier attempt already made of this note, or null. */
  filedAs(noteId: string): Promise<NoteFiling | null>;
  /** The submission: the only step that calls a model. Archives the note itself. */
  submit(content: IdeaContent, noteId: string, note: NonNullable<SubmitIdeaInput["note"]>): Promise<SubmitIdeaResult>;
  log(message: string): void;
}

/**
 * Files one note. The order is the guarantee: the row is read back first and
 * the model is reached only through `submit`, after it; a note that waits
 * never reaches it. Every failure, thrown or returned, is an 'error', which
 * keeps the note; one thrown after the card was written is that card.
 */
export async function runIdeaFiling(deps: FilingDeps, noteId: string): Promise<NoteFiling> {
  try {
    const row = await deps.loadDraft(noteId);
    if (!row) return (await deps.filedAs(noteId)) ?? NOTE_GONE;
    const plan = planNote(noteTextOf(row));
    if (plan.kind === "wait") return { status: "waiting", why: plan.why };
    const res = await deps.submit({ type: "SHORT", question: plan.front, answer: escapeShortAnswer(plan.back) }, noteId, {
      text: plan.back,
      front: plan.front,
      exactFront: plan.exactFront,
      createdAt: row.createdAt,
      ...(plan.subject ? { subject: true } : {}),
    });
    if (res.status === "created") return { status: "card", ideaId: res.ideaId };
    if (res.status === "merged") return { status: "attached", ideaId: res.targetIdeaId };
    // 'saturated' never comes back for a note (ideas.ts attaches or links it); were it to, the note stays.
    // Gone while it was being filed: another tab made the card, or the note was dropped.
    if (res.status === "error" && res.message === NOTE_GONE.message) return (await deps.filedAs(noteId)) ?? NOTE_GONE;
    const message = res.status === "error" ? res.message : "it was stopped as a near duplicate";
    deps.log(`note ${noteId} was not filed: ${message}`);
    return { status: "error", message };
  } catch (err) {
    const made = await deps.filedAs(noteId).catch(() => null);
    deps.log(`note ${noteId} was ${made ? "filed, then failed" : "not filed"}: ${messageOf(err)}`);
    return made ?? { status: "error", message: messageOf(err) };
  }
}

/** The card or attachment that carries this note's id, or null. */
export async function filedNote(noteId: string): Promise<Extract<NoteFiling, { status: "card" | "attached" }> | null> {
  const { prisma } = await import("./prisma");
  const card = await prisma.idea.findUnique({ where: { id: noteId }, select: { id: true } });
  if (card) return { status: "card", ideaId: card.id };
  const added = await prisma.ideaEnrichment.findUnique({ where: { id: noteId }, select: { ideaId: true } });
  return added ? { status: "attached", ideaId: added.ideaId } : null;
}

/** The real dependencies: this user's open notes, and ideas.ts's submission. */
async function filingDeps(userId: string, log: (message: string) => void): Promise<FilingDeps> {
  const [{ prisma }, { submitIdea }, { getCurrentUserId }] = await Promise.all([import("./prisma"), import("@/app/actions/ideas"), import("./user")]);
  // submitIdea files for the instance's user (single tenant, user.ts): refuse rather than file one user's note into
  // another's library.
  if (getCurrentUserId() !== userId) throw new Error("these notes belong to another user");
  return {
    loadDraft: (id) =>
      prisma.taskTemplate.findFirst({
        where: { id, userId, kind: "IDEA_DRAFT", archivedAt: null },
        select: { title: true, normTitle: true, note: true, rawText: true, createdAt: true },
      }),
    filedAs: filedNote,
    submit: (content, id, note) => submitIdea({ content, collectionLabel: "BOOK", draftId: id, note }),
    log,
  };
}

/** Files one note now. Never throws. */
export async function fileNote(userId: string, noteId: string): Promise<NoteFiling> {
  const id = validDraftId(noteId);
  const log = (message: string) => console.warn(`fileNote: ${message}`);
  if (!id || typeof userId !== "string" || !userId) {
    log("called without a valid user or note id.");
    return NOTE_GONE;
  }
  try {
    return await runIdeaFiling(await filingDeps(userId, log), id);
  } catch (err) {
    log(`note ${id} was not filed: ${messageOf(err)}`);
    return { status: "error", message: messageOf(err) };
  }
}

export interface SweepResult {
  filed: number;
  attached: number;
  /** A model call failed, so the rest wait for the next sweep. */
  stopped: boolean;
}

/**
 * Files the given notes in turn, at most `max` of them that are not waiting.
 * A failed model call stops the run; any other failure is that note's own:
 * it is logged and the next one is tried.
 */
export async function runNoteSweep(ids: readonly string[], file: (id: string) => Promise<NoteFiling>, max: number, log: (message: string) => void): Promise<SweepResult> {
  const out: SweepResult = { filed: 0, attached: 0, stopped: false };
  let tried = 0;
  for (const id of ids) {
    if (tried >= max) break;
    try {
      const res = await file(id);
      if (res.status !== "waiting") tried++;
      if (res.status === "card") out.filed++;
      else if (res.status === "attached") out.attached++;
      else if (isModelFailure(res)) {
        out.stopped = true;
        break;
      }
    } catch (err) {
      tried++;
      log(`note ${id} was not filed: ${messageOf(err)}`);
    }
  }
  return out;
}

const SWEEP_PAGE = 50;
/** One sweep at a time in a process: two page opens must not file the same notes twice over. */
let sweeping = false;

/** The settled notes that make a card, longest untouched first, at most `max`. Waiting notes are passed over, however many there are. */
async function notesToFile(userId: string, max: number, now: Date): Promise<string[]> {
  const { prisma } = await import("./prisma");
  const settled = { lt: new Date(now.getTime() - NOTE_SETTLE_MS) };
  const ids: string[] = [];
  let cursor: string | null = null;
  while (ids.length < max) {
    const page: (NoteRow & { id: string })[] = await prisma.taskTemplate.findMany({
      // updatedAt too: a note renamed a minute ago is still being written.
      where: { userId, kind: "IDEA_DRAFT", archivedAt: null, createdAt: settled, updatedAt: settled, gradeAttempts: { lt: NO_CARD_TRIES } },
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      take: SWEEP_PAGE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, title: true, normTitle: true, note: true, rawText: true },
    });
    for (const row of page) if (ids.length < max && planNote(noteTextOf(row)).kind === "card") ids.push(row.id);
    if (page.length < SWEEP_PAGE) break;
    cursor = page[page.length - 1].id;
  }
  return ids;
}

/**
 * Sends a note a model call failed on to the back of the queue (its
 * updatedAt is its place). A sweep stops at the first such failure, so a
 * note the model can never read would otherwise hold up every note after it.
 * `counted`: the model answered with nothing usable (a note is never graded,
 * so its gradeAttempts holds that count).
 */
async function tryLast(userId: string, noteId: string, counted = false): Promise<void> {
  const { prisma } = await import("./prisma");
  await prisma.taskTemplate.updateMany({ where: { id: noteId, userId, kind: "IDEA_DRAFT", archivedAt: null }, data: { updatedAt: new Date(), ...(counted ? { gradeAttempts: { increment: 1 } } : {}) } });
}

/**
 * Turns settled notes into cards: from after() on a Review or Library open
 * (max 3) and from the nightly job (max 10). Never throws; does nothing
 * while NOTE_FILING_LIVE is false, or before there is a Field to file into.
 */
export async function sweepNotes(userId: string, opts: { max: number }): Promise<SweepResult> {
  const none: SweepResult = { filed: 0, attached: 0, stopped: false };
  if (!NOTE_FILING_LIVE || sweeping || !userId || !(opts.max > 0)) return none;
  sweeping = true;
  const log = (message: string) => console.warn(`sweepNotes: ${message}`);
  try {
    const ids = await notesToFile(userId, Math.floor(opts.max), new Date());
    if (ids.length === 0) return none;
    const { prisma } = await import("./prisma");
    if (!(await prisma.field.findFirst({ select: { id: true } }))) return none;
    const deps = await filingDeps(userId, log);
    const file = async (id: string) => {
      const res = await runIdeaFiling(deps, id);
      const none = res.status === "error" && res.message === NO_CARD.message;
      if (none || isModelFailure(res)) await tryLast(userId, id, none).catch((err) => log(`note ${id} keeps its place: ${messageOf(err)}`));
      return res;
    };
    return await runNoteSweep(ids, file, opts.max, log);
  } catch (err) {
    log(`stopped: ${messageOf(err)}`);
    return none;
  } finally {
    sweeping = false;
  }
}

/**
 * Embeds up to `max` ideas that have no embedding (an edit whose re-embed
 * failed), oldest first, so they are found by routing, the duplicate check
 * and related ideas again. One failure is passed over; three in a row are an
 * outage, and it stops. Never throws.
 */
export async function repairEmbeddings(max: number): Promise<number> {
  let done = 0;
  if (!(max > 0)) return done;
  try {
    const { prisma } = await import("./prisma");
    const rows = await prisma.$queryRaw<{ id: string; questionType: QuestionType; question: string; answer: string }[]>`
      SELECT id, "questionType", question, answer FROM "Idea"
      WHERE embedding IS NULL AND "isArchived" = false
      ORDER BY "createdAt" ASC
      LIMIT ${Math.floor(max)}
    `;
    let failures = 0;
    for (const row of rows) {
      const embedding = await embedOrError(() => embedText(embeddingTextFromStored(row.questionType, row.question, row.answer)), "repairEmbeddings");
      if (!Array.isArray(embedding)) {
        if (++failures === 3) break;
        continue;
      }
      failures = 0;
      const literal = toVectorLiteral(embedding);
      // Only if the card still reads as it was embedded.
      done += await prisma.$executeRaw`UPDATE "Idea" SET embedding = ${literal}::vector WHERE id = ${row.id} AND embedding IS NULL AND question = ${row.question} AND answer = ${row.answer}`;
    }
  } catch (err) {
    console.warn(`repairEmbeddings: stopped (${messageOf(err)}).`);
  }
  return done;
}
