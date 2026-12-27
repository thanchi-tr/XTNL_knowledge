/**
 * Idea capture without the round trip (docs/life-plan/capture.md, lane D):
 * the rules behind /add and one-box filing, run without React, a server, a
 * database or a model.
 *
 *   - fallbackDomainName: tags first, then words; stop-words out; ≤ 40
 *     characters; the empty-input fallback.
 *   - The model deadlines (modelOr / embedOrError): a rejected call and a
 *     call that never answers both come back as a value (null node data, or
 *     the honest error status), never as a thrown or unhandled failure.
 *   - The sheet → /add handoff: round trip, one use, TTL, malformed JSON,
 *     storage that throws; clearing the sheet's line, and the event that
 *     tells the mounted sheet.
 *   - Restore precedence on /add: ?draft > handoff > autosave, and what each
 *     leaves alone. The autosave codec: empty, cap, malformed.
 *   - Whose card a snapshot is: a note's edits come back with the note, and
 *     an unfinished card is set aside, never written over.
 *   - The list-row Enter / Backspace reducer, and the MULTI index remap.
 *   - Blank it (wrapSelection): mid-word, a whole line, never double-wrapped.
 *   - Notes (note-card.ts): the note's full text, one plan per rule, the
 *     model's front refused when it gives the answer away, the state line.
 *   - Filing (idea-filing.ts): the runner reads the note back before any
 *     model call; a waiting note makes none; a second try finds the first
 *     one's card; every failure keeps the note; the sweep's cap and its stop.
 *   - The real filing path (fileNote, sweepNotes, ideas.ts submitIdea) on an
 *     in-memory database, with a stand-in for the model's network: a model
 *     that is down leaves the note open and writes nothing; a card that is
 *     written is never reported as not made.
 *   - A few source guards for what lives only in the action and the markup.
 *
 * No database and no model is reached: _memory-db.ts takes the client's place,
 * and fetch is replaced before the key is anything but blank.
 *
 *   npx tsx scripts/idea-capture-check.ts
 */
import "./_no-model";
import { db, resetDb } from "./_memory-db";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ADD_ASIDE_KEY,
  ADD_ASIDE_MAX,
  ADD_AUTOSAVE_KEY,
  ADD_AUTOSAVE_MAX_CHARS,
  EMPTY_ADD_CONTENT,
  IDEA_HANDOFF_KEY,
  IDEA_HANDOFF_TTL_MS,
  SHEET_DRAFT_CLEARED_EVENT,
  SHEET_DRAFT_KEY,
  addContentKey,
  clearAddAutosave,
  clearSheetDraftIf,
  decodeAddAutosave,
  encodeAddAutosave,
  isEmptyAddContent,
  openUnfinished,
  readAddAutosave,
  readAddSnapshot,
  remapRowIndex,
  restoreAddForm,
  rowKeyEdit,
  takeIdeaHandoff,
  unfinishedCards,
  wrapSelection,
  writeAddAutosave,
  writeIdeaHandoff,
  type AddContentState,
  type StorageLike,
} from "../src/lib/idea-handoff";
import {
  ARCHIVES_DRAFT,
  EMBED_FAILED,
  IDEA_EMBED_TIMEOUT_MS,
  IDEA_NAMING_TIMEOUT_MS,
  IDEA_SYNTH_TIMEOUT_MS,
  embedOrError,
  fallbackDomainName,
  NOTE_GONE,
  NO_CARD,
  SYNTH_FAILED,
  fileNote,
  filingArchivesDraft,
  ideaDraftContent,
  modelOr,
  repairEmbeddings,
  runIdeaFiling,
  runNoteSweep,
  sweepNotes,
  validDraftId,
  type FilingDeps,
  type IdeaDraftRow,
  type NoteFiling,
  type OpenNote,
} from "../src/lib/idea-filing";
import { NOTE_FILING_LIVE, NOTE_FRONT_MAX, NOTE_MAX_CHARS, NOTE_SETTLE_MS, cardFrontOf, noteStateLine, noteTextOf, planNote, subjectCardOf, type NotePlan } from "../src/lib/note-card";
import { normTitleOf } from "../src/lib/life-lexicon";
import { displayShortAnswer } from "../src/lib/short-answer";
import { countClozeBlanks, type IdeaContent } from "../src/lib/idea-payload";
import { parseCapture } from "../src/lib/capture-parse";
import { noteTitleOf } from "../src/lib/tasks";
import { makeCardFromNote } from "../src/app/actions/notes";
import { enrichIdea, linkIdea, submitIdea } from "../src/app/actions/ideas";
import { createField } from "../src/app/actions/taxonomy";
import { autocorrectAtCaret, isBoundaryKey } from "../src/lib/autocorrect";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { getCurrentUserId } from "../src/lib/user";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";

const ROOT = join(__dirname, "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A Web Storage stand-in. */
class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}
/** Storage a browser set to block site data hands back: every call throws. */
const THROWING: StorageLike = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("QuotaExceededError");
  },
  removeItem() {
    throw new Error("SecurityError");
  },
};

/** Runs `fn` with console.warn and console.error silenced (every fallback and every soft failure is logged). */
async function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const { warn, error } = console;
  console.warn = () => {};
  console.error = () => {};
  try {
    return await fn();
  } finally {
    Object.assign(console, { warn, error });
  }
}

// ── The real filing path, in memory ─────────────────────────────────────────

type Row = Record<string, unknown>;
type Args = { where?: Row; data?: Row; orderBy?: Row[] };

/**
 * ideas.ts, idea-filing.ts and leveling.ts as they are, on _memory-db.ts plus the few models filing touches. The
 * model answers through a replaced fetch: `down` names the calls that fail.
 */
async function filingWorld(): Promise<void> {
  const USER = getCurrentUserId();
  const OLD = new Date(Date.now() - 2 * 60 * 60_000);
  let notes: Row[] = [];
  let down: ("embed" | "synth" | "name")[] = [];
  let calls: string[] = [];
  let levelsDown = false;
  let near: Row[] = [];
  let wordings: Row[] = [];
  let added: Row[] = [];
  let unkept = false;
  let fieldWrite: unknown = null;
  let lock: Promise<void> = Promise.resolve();
  const held = new AsyncLocalStorage<(() => void)[]>();
  let later: (() => unknown)[] = [];
  /** What the one call says of a few words (synthesizeSubjectCard). */
  const SUBJECT = { isFact: false, atomicPrompt: "Why does compound interest reward an early start?", answer: "Each period pays on what was already earned", title: "Early start reward", corePremise: "Growth builds on growth.", tags: ["saving"] };
  let subject: Partial<typeof SUBJECT> = {};
  let asked = "";

  const hit = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([k, want]) => {
      const have = row[k];
      if (want && typeof want === "object" && "lt" in want) return Number(have) < Number(want.lt);
      if (want && typeof want === "object" && "has" in want) return Array.isArray(have) && have.includes(want.has);
      if (want && typeof want === "object" && "in" in want) return (want.in as unknown[]).includes(have);
      return want === undefined || have === want;
    });
  const memory = prisma as unknown as Record<string, unknown>;
  /** A model of _memory-db.ts with these operations put over it. */
  const over = (name: string, ops: object) => {
    const base = memory[name] as object;
    return new Proxy(ops, { get: (own, op) => Reflect.get(op in own ? own : base, op) });
  };
  const readDomain = (memory.domain as { findUniqueOrThrow: (a: Args) => unknown }).findUniqueOrThrow;
  Object.assign(memory, {
    taskTemplate: over("taskTemplate", {
      findFirst: async ({ where }: Args) => notes.find((r) => hit(r, where)) ?? null,
      findMany: async ({ where, orderBy }: Args) => {
        const [key] = Object.keys(orderBy?.[0] ?? { createdAt: "asc" });
        return notes.filter((r) => hit(r, where)).sort((a, b) => (a[key] as Date).getTime() - (b[key] as Date).getTime());
      },
      updateMany: async ({ where, data }: Args) => {
        const rows = notes.filter((r) => hit(r, where));
        const by = (v: unknown, had: unknown) => (v && typeof v === "object" && "increment" in v ? Number(had) + Number(v.increment) : v);
        rows.forEach((r) => Object.assign(r, Object.fromEntries(Object.entries(data as Row).map(([f, v]) => [f, by(v, r[f])]))));
        return { count: rows.length };
      },
    }),
    idea: over("idea", {
      findUnique: async ({ where }: Args) => db.ideas.find((r) => hit(r, where)) ?? null,
      findFirst: async ({ where }: Args) => {
        const row = db.ideas.find((r) => hit(r, where));
        return row ? { ...row, domain: { name: db.domains.find((d) => d.id === row.domainId)?.name, field: { name: "Finance" } } } : null;
      },
      create: async ({ data }: Args) => (db.ideas.push({ id: `idea${db.ideas.length}`, createdAt: new Date(), isArchived: false, failedAttempts: 0, ...data }), db.ideas.at(-1)),
    }),
    domain: over("domain", {
      create: async ({ data }: Args) => (db.domains.push({ id: `d${db.domains.length}`, totalPoints: 0, attributes: [], ...data }), db.domains.at(-1)),
      // Leveling is the reader that asks for the Field as well.
      findUniqueOrThrow: (a: Args & { select?: Row }) => {
        if (levelsDown && a.select) throw new Error("Timed out fetching a new connection from the pool");
        return readDomain(a);
      },
    }),
    field: over("field", {
      findUniqueOrThrow: async () => db.fields[0],
      findFirst: async ({ where }: Args) => (where?.name ? null : (db.fields[0] ?? null)),
      create: async () => {
        throw fieldWrite;
      },
    }),
    ideaVariant: over("ideaVariant", {
      findMany: async ({ where }: Args) => wordings.filter((r) => hit(r, where)),
      deleteMany: async ({ where }: Args) => void (wordings = wordings.filter((r) => !hit(r, where))),
      createMany: async ({ data }: { data: Row[] }) => void wordings.push(...data),
    }),
    ideaEnrichment: over("ideaEnrichment", {
      findFirst: async ({ where }: Args) => added.find((r) => hit(r, where)) ?? null,
      create: async ({ data }: Args) => {
        if (unkept && String(data?.payload).startsWith("Also asked")) throw new Error("the connection dropped");
        added.push({ id: `e${added.length}`, ...data });
        return data;
      },
    }),
    // Neighbours, nearest first; the count of close ones reads as none.
    $queryRaw: async (sql: TemplateStringsArray) => (/COUNT/i.test(sql.join("")) ? [{ n: 0 }] : near),
    $executeRaw: async (sql: TemplateStringsArray) => {
      if (!sql.join("").includes("pg_advisory_xact_lock")) return 1;
      const ahead = lock;
      let free = () => {};
      lock = new Promise<void>((done) => (free = done));
      await ahead;
      held.getStore()?.push(free);
      return 1;
    },
    $transaction: async (work: unknown) => {
      if (typeof work !== "function") return Promise.all(work as Promise<unknown>[]);
      // An advisory lock is held until its transaction ends, as in Postgres.
      const locks: (() => void)[] = [];
      try {
        return await held.run(locks, () => rolledBack(work as (tx: unknown) => unknown));
      } finally {
        locks.forEach((free) => free());
      }
    },
  });
  async function rolledBack(work: (tx: unknown) => unknown) {
    const before = { ideas: [...db.ideas], points: db.domains.map((d) => d.totalPoints), notes: notes.map((n) => ({ ...n })) };
    try {
      return await work(prisma);
    } catch (err) {
      db.ideas = before.ideas;
      db.domains.forEach((d, i) => (d.totalPoints = before.points[i]));
      notes = before.notes;
      throw err;
    }
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const call = /embed/i.test(String(url instanceof Request ? url.url : url)) ? "embed" : /responseSchema/i.test(String(init?.body)) ? "synth" : "name";
    calls.push(call);
    if (down.includes(call)) return Response.json({ error: { code: 400, message: "stand-in: down", status: "UNAVAILABLE" } }, { status: 400 });
    if (call === "embed") return Response.json({ embeddings: [{ values: Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0)) }] });
    if (call === "synth") asked = String(init?.body);
    const text = asked.includes("hasNewInformation") && call === "synth" ? JSON.stringify({ hasNewInformation: true, payload: "Debt compounds too." }) : call === "synth" && asked.includes("isFact") ? JSON.stringify({ ...SUBJECT, ...subject }) : call === "synth" ? JSON.stringify({ title: "Early saving", corePremise: "It adds up.", atomicPrompt: "Why does starting early matter?", tags: ["compound-interest"] }) : "Compound Interest";
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] } }] });
  };
  process.env.GEMINI_API_KEY = "stand-in";

  let texts = 0;
  /** `n` settled notes, oldest first, each with words of its own (the embedding is cached by text). */
  const world = (n: number, state: Partial<{ down: typeof down; levelsDown: boolean; near: Row[]; words: string; subject: typeof subject }> = {}) => {
    resetDb({ fields: [{ id: "f1", name: "Finance", level: 0, createdAt: OLD, attributes: [] }] });
    down = state.down ?? [];
    levelsDown = state.levelsDown ?? false;
    near = state.near ?? [];
    wordings = [];
    added = [];
    unkept = false;
    subject = state.subject ?? {};
    calls = [];
    later = [];
    notes = Array.from({ length: n }, (_, i) => {
      const line = state.words ?? `interest compounds every month so start early number${texts++}`;
      const at = new Date(OLD.getTime() + i * 1000);
      return { id: `note${i}`, userId: USER, kind: "IDEA_DRAFT", archivedAt: null, createdAt: at, updatedAt: at, title: line, normTitle: normTitleOf(line), note: null, gradeAttempts: 0, rawText: `idea: ${line}` };
    });
  };
  const inRequest = <T,>(fn: () => Promise<T>) =>
    quiet(() => workAsyncStorage.run({ afterContext: { after: (cb: () => unknown) => later.push(cb) } } as unknown as Parameters<typeof workAsyncStorage.run>[0], fn));
  const open = () => notes.filter((n) => n.archivedAt === null).map((n) => n.id).join();

  try {
    world(2);
    const well = await inRequest(() => sweepNotes(USER, { max: 3 }));
    check(
      "real filing: with the model up, each note becomes a card under its own id, asked with the model's question",
      eq(well, { filed: 2, attached: 0, stopped: false }) && db.ideas.map((i) => `${i.id}:${i.question}:${i.title}`).join() === "note0:Why does starting early matter?:Early saving,note1:Why does starting early matter?:Early saving" && open() === "",
      JSON.stringify({ well, ideas: db.ideas.map((i) => [i.id, i.question]), open: open() })
    );

    for (const call of ["embed", "synth"] as const) {
      world(3, { down: [call] });
      const res = await inRequest(() => sweepNotes(USER, { max: 3 }));
      check(
        `real filing: the model down (${call}) → the sweep stops at the first note, which stays open; no card, no Domain`,
        eq(res, { filed: 0, attached: 0, stopped: true }) && db.ideas.length === 0 && db.domains.length === 0 && open() === "note0,note1,note2" && calls.filter((c) => c === call).length === 1 && !calls.includes("name"),
        JSON.stringify({ res, ideas: db.ideas.length, domains: db.domains.length, open: open(), calls })
      );
    }
    notes.forEach((n) => n.id !== "note0" && Object.assign(n, { updatedAt: OLD }));
    down = [];
    await inRequest(() => sweepNotes(USER, { max: 1 }));
    check("real filing: the note it stopped at goes last, so one the model can never read doesn't hold up the rest", db.ideas.map((i) => i.id).join() === "note1", db.ideas.map((i) => i.id).join());

    world(1, { down: ["synth"] });
    const tap = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: [Make a card] with the model down says it was not made and the note is here", eq(tap, { ok: false, error: "The card wasn't made. Your note is still here. Try again in a minute." }) && open() === "note0" && db.ideas.length === 0, JSON.stringify(tap));
    world(1, { down: ["embed"] });
    const tap2 = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: … the same line when the embedding fails", eq(tap2, tap) && open() === "note0", JSON.stringify(tap2));

    // Close to a card with more to say: a card of its own, linked, and it waits for the model like any other.
    const beside = [{ id: "old", domainId: "d-old", title: "Interest", corePremise: null, tags: [], similarity: 0.95, question: "What compounds?", answer: "interest compounds every month", questionType: "SHORT", domainName: "Money", fieldName: "Finance" }];
    for (const [state, broken] of [["up", []], ["down", ["synth"]]] as [string, typeof down][]) {
      world(1, { near: beside, down: broken });
      db.domains.push({ id: "d-old", name: "Money", fieldId: "f1", level: 0, totalPoints: 0, attributes: [] });
      const res = await inRequest(() => fileNote(USER, "note0"));
      const card = db.ideas[0];
      check(
        `real filing: a note linked to a close card, the model ${state}`,
        state === "up" ? res.status === "card" && eq(card?.linkedIdeaIds, ["old"]) && card?.title === "Early saving" && card?.question === "Why does starting early matter?" : eq(res, SYNTH_FAILED) && !card && open() === "note0",
        JSON.stringify({ res, card: card && [card.linkedIdeaIds, card.title, card.question] })
      );
    }

    // The quick log: a few words, and the one call writes both sides.
    const log = async (words: string, state: Partial<{ down: typeof down; near: Row[]; subject: typeof subject }> = {}) => {
      world(1, { ...state, words });
      db.ideas = (state.near ?? []).map((n) => ({ id: n.id, endorsements: 0 }));
      const res = await inRequest(() => fileNote(USER, "note0"));
      return { res, card: db.ideas[0], calls: calls.filter((c) => c !== "name").join() };
    };
    const few = await log("compound interest");
    check(
      "quick log: two words become one question and answer under the note's id, called by those words, for one synthesis and one embedding",
      eq(few.res, { status: "card", ideaId: "note0" }) && few.card?.question === SUBJECT.atomicPrompt && few.card?.answer === SUBJECT.answer && few.card?.title === "Compound interest" && few.card?.corePremise === SUBJECT.corePremise && few.calls === "synth,embed" && open() === "",
      JSON.stringify(few)
    );
    check("quick log: … the call is told what a few words are, to choose one fact, and the user's fields as context", /a note this short is a subject to make a card about/.test(asked) && /single most useful fact/.test(asked) && /<my_fields>\\nFinance\\n<\/my_fields>/.test(asked), asked.slice(0, 300));
    const leaky = await log("compound interest", { subject: { atomicPrompt: "What makes savings grow on their own growth?", answer: "Compound interest", title: "Growth on growth" } });
    check("quick log: words that are the answer don't label it; the model's label does", leaky.card?.title === "Growth on growth" && leaky.card?.answer === "Compound interest", JSON.stringify(leaky.card?.title));
    const fact = await log("interest compounds every month", { subject: { isFact: true, atomicPrompt: "How often is interest added?", answer: "Monthly, by the bank" } });
    check("quick log: words that state a fact stay the answer", fact.card?.answer === "interest compounds every month" && fact.card?.question === "How often is interest added?", JSON.stringify(fact.card?.answer));
    const mute = await log("compound interest", { subject: { answer: "" } });
    check("quick log: no answer written → nothing filed, no embedding paid, the note stays", eq(mute.res, NO_CARD) && !mute.card && mute.calls === "synth" && open() === "note0", JSON.stringify(mute.res));
    notes[0].updatedAt = OLD;
    await inRequest(() => sweepNotes(USER, { max: 3 }));
    const once = notes[0].gradeAttempts;
    for (let i = 0; i < 3; i++) (notes[0].updatedAt = OLD), await inRequest(() => sweepNotes(USER, { max: 3 }));
    check("quick log: … after two such answers the sweep leaves the note alone, so it is never paid for again", once === 1 && notes[0].gradeAttempts === 2 && calls.filter((c) => c === "synth").length === 3, JSON.stringify([once, notes[0].gradeAttempts, calls]));
    const off = await log("compound interest", { down: ["synth"] });
    check("quick log: the model down → the same", eq(off.res, SYNTH_FAILED) && !off.card && open() === "note0", JSON.stringify(off.res));
    const again = await log("compound interest", { near: [{ id: "old", domainId: "d-old", title: null, corePremise: null, tags: [], similarity: 0.999, question: SUBJECT.atomicPrompt, answer: SUBJECT.answer, questionType: "SHORT", domainName: "Money", fieldName: "Finance" }] });
    check("quick log: a card already held is not made twice", eq(again.res, { status: "attached", ideaId: "old" }) && db.ideas.length === 1 && open() === "", JSON.stringify(again.res));

    world(1, { levelsDown: true });
    const tap3 = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: the levels failing after the card is written → the card, never 'not made'", eq(tap3, { ok: true, value: { kind: "card", ideaId: "note0" } }) && db.ideas.length === 1 && open() === "", JSON.stringify(tap3));
    levelsDown = false;
    await quiet(async () => {
      for (const run of later) await run();
    });
    check("real filing: … and its ledger row and attribution still run", later.length >= 2 && db.events.some((e) => e.source === "IDEA_CREATE" && e.sourceId === "note0"), `${later.length} later, ${db.events.length} rows`);

    world(0, { down: ["synth"], levelsDown: true });
    const typed = await inRequest(() => submitIdea({ content: { type: "SHORT", question: "Why start early?", answer: "Interest compounds" }, collectionLabel: "BOOK" }));
    check("real filing: a card typed on /add is still filed with its question's writer down, and with the levels failing", typed.status === "created" && db.ideas.length === 1 && db.ideas[0].question === "Why start early?" && db.ideas[0].title == null, JSON.stringify(typed.status));
    const linked = await inRequest(() => linkIdea({ content: { type: "SHORT", question: "And why not wait?", answer: "Less time to grow" }, collectionLabel: "BOOK", existingIdeaId: db.ideas[0].id as string }));
    check("real filing: a linked card is answered as made when the levels fail after it", "ideaId" in linked && db.ideas.length === 2, JSON.stringify(linked));

    // Keep both, sent again because its answer never arrived.
    const pair = { id: "old", domainId: "d-old", questionType: "SHORT", question: "What compounds?", answer: "Interest", answerCaseSensitive: false, isArchived: false, endorsements: 0, tags: [], title: null };
    const holding = (state: Parameters<typeof world>[1] = {}, card: Row = {}) => {
      world(0, state);
      db.domains.push({ id: "d-old", name: "Money", fieldId: "f1", level: 0, totalPoints: 0, attributes: [] });
      db.ideas = [{ ...pair, ...card }];
    };
    const both = { content: { type: "SHORT", question: "What grows on itself?", answer: "Interest" } as IdeaContent, collectionLabel: "BOOK" as const, existingIdeaId: "old", variants: ["What earns on what it earned?"] };
    holding();
    const try1 = await inRequest(() => linkIdea(both));
    const paidOnce = db.domains[0].totalPoints;
    const asksOnce = calls.length;
    const try2 = await inRequest(() => linkIdea(both));
    check(
      "keep both: sent again after a lost reply, it answers with the card already made: one card, paid once, no model call",
      "ideaId" in try1 && "ideaId" in try2 && try1.ideaId === try2.ideaId && try1.points === try2.points && try2.domainName === "Money" && try2.fieldName === "Finance" && db.ideas.length === 2 && Number(paidOnce) > 0 && db.domains[0].totalPoints === paidOnce && calls.length === asksOnce,
      JSON.stringify({ try1, try2, ideas: db.ideas.length, paidOnce, now: db.domains[0].totalPoints })
    );
    check("keep both: … and its other wording is kept once", eq(wordings.map((w) => [w.ideaId, w.prompt]), [["ideaId" in try1 ? try1.ideaId : "", "What earns on what it earned?"]]) && added.length === 0, JSON.stringify({ wordings, added }));
    const [at1, at2] = await inRequest(() => Promise.all([linkIdea({ ...both, content: { ...both.content, question: "What snowballs?" } as IdeaContent }), linkIdea({ ...both, content: { ...both.content, question: "What snowballs?" } as IdeaContent })]));
    check("keep both: … the same when the first try is still running: the second finds its card where it would write", "ideaId" in at1 && "ideaId" in at2 && at1.ideaId === at2.ideaId && db.ideas.length === 3, JSON.stringify([at1, at2]));
    const other = await inRequest(() => linkIdea({ ...both, content: { ...both.content, answer: "Compound interest" } as IdeaContent }));
    check("keep both: another answer is another card", "ideaId" in other && db.ideas.length === 4, JSON.stringify(other));

    // Other wordings typed for a card that joins one already here.
    const same = (over: Row = {}) => [{ id: "old", domainId: "d-old", title: null, corePremise: null, tags: [], similarity: 0.999, question: pair.question, answer: pair.answer, questionType: "SHORT", domainName: "Money", fieldName: "Finance", ...over }];
    const again2 = { content: { type: "SHORT", question: "What compounds?", answer: "Interest" } as IdeaContent, collectionLabel: "BOOK" as const, variants: ["What grows on itself?", " what compounds? "] };
    holding({ near: same() });
    wordings = [{ ideaId: "old", ord: 0, prompt: "What snowballs?" }];
    const merged = await inRequest(() => submitIdea(again2));
    check(
      "merge: the other wordings you typed are asked with the card it matched, beside the ones it had, and the answer says so",
      merged.status === "merged" && merged.variants?.error === null && eq(wordings.map((w) => w.prompt), ["What snowballs?", "What grows on itself?"]) && added.length === 0 && db.ideas.length === 1,
      JSON.stringify({ merged: merged.status, wordings, added })
    );
    await inRequest(() => submitIdea(again2));
    check("merge: … sent again, nothing is added twice", wordings.length === 2 && added.length === 0, JSON.stringify({ wordings, added }));
    holding({ near: same() });
    wordings = Array.from({ length: 6 }, (_, ord) => ({ ideaId: "old", ord, prompt: `wording ${ord}` }));
    await inRequest(() => submitIdea(again2));
    check("merge: a card with no room for another wording keeps it as text", wordings.length === 6 && eq(added.map((a) => a.payload), ["Also asked: What grows on itself?"]), JSON.stringify(added));

    const more = { targetIdeaId: "old", similarity: 0.93, content: { type: "SHORT", question: "What compounds?", answer: "Debt" } as IdeaContent, variants: ["What grows against you?"] };
    const enrichAs = async (answer: string, broken = false) => {
      holding();
      unkept = broken;
      return inRequest(() => enrichIdea({ ...more, content: { ...more.content, answer } as IdeaContent }));
    };
    const differs = await enrichAs("Debt");
    check(
      "add to that card: wordings that ask for another answer are never asked there; they are kept as text",
      differs.status === "enriched" && "variants" in differs && differs.variants?.error === null && wordings.length === 0 && added.at(-1)?.payload === "Also asked: What grows against you?",
      JSON.stringify({ differs, wordings, added })
    );
    const agrees = await enrichAs("interest");
    check("add to that card: wordings with the same answer are asked there", agrees.status === "enriched" && eq(wordings.map((w) => w.prompt), ["What grows against you?"]) && added.length === 1, JSON.stringify({ agrees, wordings, added }));
    const lost = await enrichAs("Debt", true);
    check("add to that card: when they can't be kept, the answer says so and names them; the detail stands", lost.status === "enriched" && "variants" in lost && /weren't saved.*What grows against you\?/.test(lost.variants?.error ?? "") && added.length === 1, JSON.stringify(lost));

    // A Field by hand: only the unique name is "already exists".
    fieldWrite = new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "memory" });
    const taken = await inRequest(() => createField("Biology"));
    fieldWrite = new Error("Can't reach database server");
    const broke = await inRequest(() => createField("Biology").then(() => "answered", () => "thrown"));
    check("new field: a taken name says so; a dropped connection is never called a taken name", eq(taken, { ok: false, error: 'A Field named "Biology" already exists.' }) && broke === "thrown", JSON.stringify([taken, broke]));
  } finally {
    globalThis.fetch = realFetch;
    process.env.GEMINI_API_KEY = "";
  }
}

async function main() {
  // ── Auto-correct on a card (autocorrect.ts) ────────────────────────────
  {
    const type = (line: string) => [...line].reduce((t, ch) => (isBoundaryKey(ch) ? autocorrectAtCaret(t + ch, t.length + 1).text : t + ch), "");
    const words = ["What does a constructor do ", "Constructor runs first ", "constructor, "];
    check("auto-correct: 'constructor' is a word like any other", words.every((w) => type(w) === w), words.map(type).join("|"));
    check("auto-correct: <=> is one symbol, and => and <= are still theirs", type("A <=> B ") === "A ⇔ B " && type("A => B ") === "A ⇒ B " && type("a <= b ") === "a ≤ b ", type("A <=> B "));
  }

  // ── fallbackDomainName ─────────────────────────────────────────────────
  check("domain name: the first tag, in Title Case ('cell-biology' → 'Cell Biology')", fallbackDomainName("Biology", ["cell-biology", "energy"], "What is ATP?") === "Cell Biology");
  check("domain name: underscores and spaces in a tag split words too", fallbackDomainName("CS", ["machine_learning"], "x") === "Machine Learning");
  check("domain name: unusable tags are skipped for the words", fallbackDomainName("Biology", ["", "--", " "], "What is the powerhouse of the cell?\nMitochondria") === "Powerhouse Cell Mitochondria");
  check(
    "domain name: no tags → the first three content words, stop-words removed, Title Case",
    fallbackDomainName("Biology", [], "What is the powerhouse of the cell?\nMitochondria") === "Powerhouse Cell Mitochondria",
    fallbackDomainName("Biology", [], "What is the powerhouse of the cell?\nMitochondria")
  );
  check("domain name: bare numbers are not words", fallbackDomainName("Physics", [], "In 1905 Einstein published relativity") === "Einstein Published Relativity");
  check("domain name: acronyms keep their capitals", fallbackDomainName("Biology", [], "DNA replication fork\nhelicase") === "DNA Replication Fork");
  check(
    "domain name: Vietnamese particles are stop-words too",
    fallbackDomainName("Sinh học", [], "Quang hợp là gì?\nlà quá trình") === "Quang Hợp Quá",
    fallbackDomainName("Sinh học", [], "Quang hợp là gì?\nlà quá trình")
  );
  check("domain name: the embedding text's own labels are not words ('Correct: …')", fallbackDomainName("Q", [], "a / b\nCorrect: b") === "Q notes");
  const long3 = fallbackDomainName("X", [], "Electroencephalography interpretation fundamentals overview");
  check("domain name: ≤ 40 characters, cut at a word boundary", long3.length <= 40 && long3 === "Electroencephalography Interpretation", long3);
  const longOne = fallbackDomainName("X", ["pneumonoultramicroscopicsilicovolcanoconiosis"], "");
  check("domain name: one word over 40 is cut to 40", longOne.length === 40 && longOne.startsWith("Pneumono"), longOne);
  check("domain name: nothing usable → '<Field> notes'", fallbackDomainName("Biology", [], "") === "Biology notes" && fallbackDomainName("Biology", [], "what is it?") === "Biology notes");
  check("domain name: no Field name either → 'Notes'", fallbackDomainName("", [], "") === "Notes");
  {
    let worst = "";
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const pool = ["the", "Quantum", "x", "1", "chromodynamics", "of", "là", "Nguyễn", "supercalifragilisticexpialidocious", "?", "\n", "a-b", "Ω"];
    for (let i = 0; i < 400; i++) {
      const words = Array.from({ length: Math.floor(rnd() * 9) }, () => pool[Math.floor(rnd() * pool.length)]);
      const tags = rnd() < 0.3 ? [pool[Math.floor(rnd() * pool.length)]] : [];
      const name = fallbackDomainName(rnd() < 0.5 ? "Field" : "A very long field name that keeps on going past forty", tags, words.join(" "));
      if (name.length > 40 || name.length === 0 || name !== name.trim()) worst = JSON.stringify({ words, tags, name });
    }
    check("domain name: 400 random inputs all give a trimmed name of 1–40 characters", worst === "", worst);
  }

  // ── Model deadlines: a value, never a throw ────────────────────────────
  check("deadlines: embedding 10 s, synthesis 12 s, naming 8 s", IDEA_EMBED_TIMEOUT_MS === 10_000 && IDEA_SYNTH_TIMEOUT_MS === 12_000 && IDEA_NAMING_TIMEOUT_MS === 8_000);
  check(
    "deadlines: the embedding error is the honest copy",
    EMBED_FAILED.status === "error" && EMBED_FAILED.message === "Couldn't reach the embedding service. Your idea is still here. Try again in a minute."
  );
  const unhandled: unknown[] = [];
  const onUnhandled = (r: unknown) => unhandled.push(r);
  process.on("unhandledRejection", onUnhandled);
  await quiet(async () => {
    const node = await modelOr(() => Promise.reject(new Error("GEMINI_API_KEY is not set")), 50, () => null, "synth");
    check("deadlines: a rejected synthesis gives null node data", node === null);
    const t0 = Date.now();
    const hung = await modelOr(() => new Promise<string>(() => {}), 40, () => null, "synth");
    check("deadlines: a synthesis that never answers gives null node data at the deadline", hung === null && Date.now() - t0 < 1_000, `${Date.now() - t0} ms`);
    const sync = await modelOr<string | null>(() => {
      throw new Error("thrown before any promise");
    }, 50, () => null, "synth");
    check("deadlines: a synchronous throw is a value too", sync === null);
    const fine = await modelOr(() => Promise.resolve("Cell Energy"), 50, () => "fallback", "naming");
    check("deadlines: an answer in time is used as is", fine === "Cell Energy");
    const named = await modelOr(() => Promise.reject(new Error("503")), 50, () => fallbackDomainName("Biology", ["krebs-cycle"], ""), "naming");
    check("deadlines: failed naming falls back to fallbackDomainName", named === "Krebs Cycle");
    let fallbackError = "";
    await modelOr(() => new Promise<string>(() => {}), 20, (e) => (fallbackError = e), "x");
    check("deadlines: the fallback is told why", /timed out after 20 ms/.test(fallbackError), fallbackError);

    const rejected = await embedOrError(() => Promise.reject(new Error("GEMINI_API_KEY is not set")), "embed");
    check("deadlines: a rejected embedding gives the error status, not a throw", eq(rejected, EMBED_FAILED));
    const hungEmbed = await embedOrError(() => new Promise<number[]>(() => {}), "embed", 40);
    check("deadlines: an embedding that never answers gives the error status at the deadline", eq(hungEmbed, EMBED_FAILED));
    const vector = await embedOrError(() => Promise.resolve([0.1, 0.2]), "embed", 50);
    check("deadlines: an embedding in time is the vector", eq(vector, [0.1, 0.2]));

    // A rejection that lands after the deadline must not surface as unhandled.
    await modelOr(() => new Promise<string>((_, reject) => setTimeout(() => reject(new Error("late")), 30)), 5, () => null, "late");
    await new Promise((r) => setTimeout(r, 80));
  });
  process.off("unhandledRejection", onUnhandled);
  check("deadlines: a late rejection is never an unhandled rejection", unhandled.length === 0, String(unhandled[0] ?? ""));

  // ── The handoff ────────────────────────────────────────────────────────
  {
    const ss = new MemStorage();
    const input = { question: "Why do bonds fall?", answer: "Rates rise", sheetText: "idea: Why do bonds fall? :: Rates rise" };
    check("handoff: written", writeIdeaHandoff(input, { storage: ss, now: 1_000 }) === true && ss.getItem(IDEA_HANDOFF_KEY) !== null);
    const got = takeIdeaHandoff({ storage: ss, now: 2_000 });
    check("handoff: round trip", eq(got, { ...input, at: 1_000 }), JSON.stringify(got));
    check("handoff: one use (read deletes it)", ss.getItem(IDEA_HANDOFF_KEY) === null && takeIdeaHandoff({ storage: ss, now: 2_000 }) === null);

    writeIdeaHandoff(input, { storage: ss, now: 0 });
    check("handoff: still good at exactly the TTL", takeIdeaHandoff({ storage: ss, now: IDEA_HANDOFF_TTL_MS }) !== null);
    writeIdeaHandoff(input, { storage: ss, now: 0 });
    check("handoff: older than 10 minutes is rejected", IDEA_HANDOFF_TTL_MS === 600_000 && takeIdeaHandoff({ storage: ss, now: IDEA_HANDOFF_TTL_MS + 1 }) === null);
    check("handoff: … and removed", ss.getItem(IDEA_HANDOFF_KEY) === null);

    ss.setItem(IDEA_HANDOFF_KEY, "{not json");
    check("handoff: malformed JSON is null, and removed", takeIdeaHandoff({ storage: ss, now: 0 }) === null && ss.getItem(IDEA_HANDOFF_KEY) === null);
    const bad = [
      JSON.stringify({ question: 1, answer: "", sheetText: "", at: 0 }),
      JSON.stringify({ question: "q", answer: "a", sheetText: "s" }),
      JSON.stringify({ question: "q", answer: "a", sheetText: "s", at: "yesterday" }),
      JSON.stringify(["q", "a"]),
      JSON.stringify({ question: "q", answer: "a", sheetText: "s", at: 10 * 60_000 }),
      JSON.stringify({ question: "", answer: " ", sheetText: "s", at: 0 }),
      JSON.stringify({ question: "q".repeat(4_201), answer: "a", sheetText: "s", at: 0 }),
      "null",
    ];
    const accepted = bad.filter((raw) => {
      ss.setItem(IDEA_HANDOFF_KEY, raw);
      return takeIdeaHandoff({ storage: ss, now: 0 }) !== null;
    });
    check("handoff: wrong types, a missing or future stamp, nothing to carry, an oversize field: all rejected", accepted.length === 0, accepted.join(" | "));

    check("handoff: storage that throws → write false, never a throw", writeIdeaHandoff(input, { storage: THROWING }) === false);
    check("handoff: storage that throws → take null, never a throw", takeIdeaHandoff({ storage: THROWING }) === null);
    check("handoff: no storage at all → false / null", writeIdeaHandoff(input, { storage: null }) === false && takeIdeaHandoff({ storage: null }) === null);
    check("handoff: nothing to carry is not written", writeIdeaHandoff({ question: " ", answer: "", sheetText: "idea: " }, { storage: ss }) === false);
    check("handoff: no window here, so the default store is simply absent", writeIdeaHandoff(input) === false && takeIdeaHandoff() === null);
    writeIdeaHandoff({ ...input, question: "q".repeat(6_000) }, { storage: ss, now: 0 });
    check("handoff: an oversize question is cut on write, not lost", takeIdeaHandoff({ storage: ss, now: 0 })?.question.length === 4_200);
  }

  // ── Clearing the sheet's line ──────────────────────────────────────────
  {
    const g = globalThis as unknown as { window?: EventTarget };
    const hadWindow = "window" in g;
    const target = new EventTarget();
    const heard: string[] = [];
    target.addEventListener(SHEET_DRAFT_CLEARED_EVENT, (e) => heard.push((e as CustomEvent<{ text: string }>).detail.text));
    g.window = target;
    try {
      const ls = new MemStorage();
      const line = "idea: Why do bonds fall? :: Rates rise";
      ls.setItem(SHEET_DRAFT_KEY, JSON.stringify({ text: line, reverted: [] }));
      check("sheet line: removed when it still equals the carried text", clearSheetDraftIf(line, { storage: ls }) === true && ls.getItem(SHEET_DRAFT_KEY) === null);
      check("sheet line: the mounted sheet is told, with the text", eq(heard, [line]));
      ls.setItem(SHEET_DRAFT_KEY, JSON.stringify({ text: "buy milk tmr", reverted: [] }));
      check("sheet line: a line typed since is kept", clearSheetDraftIf(line, { storage: ls }) === false && ls.getItem(SHEET_DRAFT_KEY) !== null);
      check("sheet line: the event still names only the carried text (the sheet compares before clearing)", heard.length === 2 && heard[1] === line);
      ls.setItem(SHEET_DRAFT_KEY, "{oops");
      check("sheet line: malformed storage → false, kept", clearSheetDraftIf(line, { storage: ls }) === false && ls.getItem(SHEET_DRAFT_KEY) === "{oops");
      check("sheet line: storage that throws → false, never a throw", clearSheetDraftIf(line, { storage: THROWING }) === false);
      const before = heard.length;
      check("sheet line: an empty carried text clears nothing and tells no one", clearSheetDraftIf("  ", { storage: ls }) === false && heard.length === before);
    } finally {
      if (hadWindow) g.window = target;
      else delete g.window;
    }
  }

  // ── The autosave codec ─────────────────────────────────────────────────
  const typed: AddContentState = {
    ...EMPTY_ADD_CONTENT,
    type: "LIST",
    listPrompt: "Name the four bases in DNA",
    listItems: ["adenine", "thymine", "guanine", ""],
    shortQuestion: "kept too",
  };
  {
    check("autosave: a fresh form is empty (format alone and the default 0 tolerance are not content)", isEmptyAddContent(EMPTY_ADD_CONTENT) && isEmptyAddContent({ ...EMPTY_ADD_CONTENT, type: "CLOZE", numericTolerance: "0" }));
    check("autosave: one typed character is content", !isEmptyAddContent({ ...EMPTY_ADD_CONTENT, options: ["", "x"] }) && !isEmptyAddContent({ ...EMPTY_ADD_CONTENT, numericTolerance: "0.5" }));
    check("autosave: an empty form encodes as nothing to keep", encodeAddAutosave(EMPTY_ADD_CONTENT, 0).kind === "empty");
    const ls = new MemStorage();
    check("autosave: written", writeAddAutosave(typed, { storage: ls, now: 5 }) === "saved" && ls.getItem(ADD_AUTOSAVE_KEY) !== null);
    check("autosave: round trip (format and every field)", eq(readAddAutosave({ storage: ls }), typed));
    check("autosave: the Field, Domain and collection are not stored", !/fieldId|domainId|collection/i.test(ls.getItem(ADD_AUTOSAVE_KEY) ?? ""));
    check("autosave: emptying the form removes the entry", writeAddAutosave(EMPTY_ADD_CONTENT, { storage: ls }) === "cleared" && ls.getItem(ADD_AUTOSAVE_KEY) === null);
    writeAddAutosave(typed, { storage: ls, now: 5 });
    const huge = { ...typed, clozeText: "x".repeat(ADD_AUTOSAVE_MAX_CHARS) };
    check("autosave: over 20 KB is not written, and the last snapshot that fitted stays", ADD_AUTOSAVE_MAX_CHARS === 20_000 && writeAddAutosave(huge, { storage: ls }) === "too-big" && eq(readAddAutosave({ storage: ls }), typed));
    check("autosave: storage that throws → 'unavailable', never a throw", writeAddAutosave(typed, { storage: THROWING }) === "unavailable" && readAddAutosave({ storage: THROWING }) === null);
    const malformed = [
      "{x",
      JSON.stringify({ v: 2, state: typed }),
      JSON.stringify({ v: 1, state: { ...typed, type: "DIAGRAM" } }),
      JSON.stringify({ v: 1, state: { ...typed, listItems: ["a", 2] } }),
      JSON.stringify({ v: 1, state: { ...typed, options: ["only one"] } }),
      JSON.stringify({ v: 1, state: { ...typed, clozeText: null } }),
      JSON.stringify({ v: 1, state: EMPTY_ADD_CONTENT }),
    ];
    const read = malformed.filter((raw) => decodeAddAutosave(raw) !== null);
    check("autosave: malformed, a future version, an unknown format, wrong field types, an empty snapshot: none restore", read.length === 0, read.join(" | "));
    ls.setItem(ADD_AUTOSAVE_KEY, "{x");
    check("autosave: a malformed entry is removed on read", readAddAutosave({ storage: ls }) === null && ls.getItem(ADD_AUTOSAVE_KEY) === null);
    const bent = decodeAddAutosave(JSON.stringify({ v: 1, at: 0, state: { ...typed, correctIndex: 9 } }));
    check("autosave: a right-answer index outside the options falls back to the first", bent?.correctIndex === 0);
    check("autosave: the change key moves with any field and the format", addContentKey(typed) !== addContentKey({ ...typed, listItems: ["adenine", "thymine", "guanine", "c"] }) && addContentKey(typed) !== addContentKey({ ...typed, type: "ORDER" }) && addContentKey(typed) === addContentKey({ ...typed }));
  }

  // ── Restore precedence: ?draft > handoff > autosave ────────────────────
  {
    const setup = () => {
      const session = new MemStorage();
      const local = new MemStorage();
      writeIdeaHandoff({ question: "From the sheet", answer: "A", sheetText: "idea: From the sheet :: A" }, { storage: session, now: 0 });
      writeAddAutosave(typed, { storage: local, now: 0 });
      return { session, local };
    };
    let env = setup();
    const withDraft = restoreAddForm("note1", { ...env, now: 1 });
    check("restore: ?draft wins over a handoff and an autosave", withDraft.source === "draft");
    check("restore: … and consumes neither (the handoff expires on its own; the autosave waits)", env.session.getItem(IDEA_HANDOFF_KEY) !== null && env.local.getItem(ADD_AUTOSAVE_KEY) !== null);
    env = setup();
    const handoff = restoreAddForm(null, { ...env, now: 1 });
    check("restore: a handoff wins over the autosave", handoff.source === "handoff" && handoff.handoff.question === "From the sheet" && handoff.handoff.sheetText === "idea: From the sheet :: A");
    check("restore: … consuming the handoff, leaving the autosave", env.session.getItem(IDEA_HANDOFF_KEY) === null && env.local.getItem(ADD_AUTOSAVE_KEY) !== null);
    const next = restoreAddForm(null, { ...env, now: 2 });
    check("restore: with the handoff used, the autosave fills the form", next.source === "autosave" && eq(next.state, typed));
    env = setup();
    const stale = restoreAddForm(null, { ...env, now: IDEA_HANDOFF_TTL_MS + 5 });
    check("restore: an expired handoff falls through to the autosave", stale.source === "autosave");
    check("restore: nothing anywhere → none", restoreAddForm(null, { session: new MemStorage(), local: new MemStorage(), now: 0 }).source === "none");
    check("restore: blocked storage → none, never a throw", restoreAddForm(null, { session: THROWING, local: THROWING, now: 0 }).source === "none");
  }

  // ── Whose card it is: a note's edits, and unfinished cards set aside ─────
  {
    const local = new MemStorage();
    const env = { storage: local };
    const at = (q: string, a = ""): AddContentState => ({ ...EMPTY_ADD_CONTENT, shortQuestion: q, shortAnswer: a });
    const both = { session: new MemStorage(), local, now: 5 };

    writeAddAutosave(at("Why do bonds fall?", "Rates rise, so"), { ...env, card: "a", draftId: "note1" });
    const back = restoreAddForm("note1", both);
    check("note: its card half written, then reloaded: the edits come back, not the note as it was kept", back.source === "autosave" && back.state.shortAnswer === "Rates rise, so" && back.draftId === "note1" && back.card === "a");
    const plain = restoreAddForm(null, both);
    check("note: found again without ?draft, the card still files its note", plain.source === "autosave" && plain.draftId === "note1");
    const other = restoreAddForm("note2", both);
    check("note: another note opens as itself, and the unfinished card stays", other.source === "draft" && unfinishedCards("b", env).length === 1);

    writeAddAutosave(at("Second note"), { ...env, card: "b", draftId: "note2" });
    check("aside: writing another card moves the unfinished one to the list, never over it", readAddSnapshot(env)?.card === "b" && unfinishedCards("b", env).map((s) => s.state.shortQuestion).join() === "Why do bonds fall?");
    const again = restoreAddForm("note1", both);
    check("aside: opening the first note brings its own card back, and the other one waits", again.source === "autosave" && again.card === "a" && readAddSnapshot(env)?.card === "a" && unfinishedCards("a", env).map((s) => `${s.card}:${s.draftId}`).join() === "b:note2");
    writeAddAutosave(at("Third"), { ...env, card: "c", sheetText: "idea: Third" });
    check("aside: opening one puts the present one at the end of the list, so repeated taps go round them all", openUnfinished(unfinishedCards("c", env)[0].card, env)?.card === "b" && unfinishedCards("b", env).map((s) => s.card).join() === "a,c");
    check("aside: the sheet's line travels with its card", openUnfinished("c", env)?.sheetText === "idea: Third" && openUnfinished("gone", env) === null);
    writeAddAutosave(EMPTY_ADD_CONTENT, { ...env, card: "new" });
    check("aside: emptying a new form removes no other card", unfinishedCards("new", env).length === 3);
    clearAddAutosave({ ...env, card: "c" });
    clearAddAutosave({ ...env, card: "a" });
    check("aside: filing or clearing a card forgets that one, wherever it was kept", unfinishedCards("", env).map((s) => s.card).join() === "b" && readAddSnapshot(env) === null && local.getItem(ADD_ASIDE_KEY) !== null);
    clearAddAutosave({ ...env, card: "b" });
    check("aside: the last one takes the list with it", local.getItem(ADD_ASIDE_KEY) === null);

    // A snapshot from before cards had ids or notes.
    local.setItem(ADD_AUTOSAVE_KEY, JSON.stringify({ v: 1, at: 1, state: at("Old one") }));
    const old = restoreAddForm(null, both);
    check("autosave: one from before this still restores, with no note", old.source === "autosave" && old.state.shortQuestion === "Old one" && old.draftId === null && old.card === "");
    writeAddAutosave(at("From the sheet"), { ...env, card: "h" });
    check("aside: … and is set aside like any other when a new card is written", unfinishedCards("h", env).map((s) => s.state.shortQuestion).join() === "Old one" && openUnfinished("", env)?.state.shortQuestion === "Old one");

    // A store that refuses the list keeps the card already there.
    const full = new MemStorage();
    writeAddAutosave(at("Kept"), { storage: full, card: "a" });
    const refusing: StorageLike = { getItem: (k) => full.getItem(k), removeItem: (k) => full.removeItem(k), setItem: (k, v) => { if (k === ADD_ASIDE_KEY) throw new Error("full"); full.setItem(k, v); } };
    check("aside: when the list can't be written, the unfinished card is not overwritten", writeAddAutosave(at("Newer"), { storage: refusing, card: "b" }) === "unavailable" && readAddAutosave({ storage: full })?.shortQuestion === "Kept");
    full.setItem(ADD_ASIDE_KEY, "{broken");
    check("aside: a malformed list reads as none", unfinishedCards("a", { storage: full }).length === 0 && unfinishedCards("a", { storage: THROWING }).length === 0 && openUnfinished("x", { storage: THROWING }) === null);
    const many = new MemStorage();
    for (let i = 0; i < ADD_ASIDE_MAX + 5; i++) writeAddAutosave(at(`q${i}`), { storage: many, card: `k${i}` });
    check("aside: past the cap the oldest goes", unfinishedCards(`k${ADD_ASIDE_MAX + 4}`, { storage: many }).length === ADD_ASIDE_MAX && unfinishedCards("", { storage: many })[0].card === "k4");
  }

  // ── Row keys (LIST, ORDER, MULTI) ──────────────────────────────────────
  {
    const enter0 = rowKeyEdit(["a", "b"], 0, "Enter");
    check("rows: Enter adds an empty row after the current one and focuses it", eq(enter0, { items: ["a", "", "b"], focus: 1, insertedAt: 1 }));
    check("rows: Enter on the last row appends", eq(rowKeyEdit(["a", "b"], 1, "Enter"), { items: ["a", "b", ""], focus: 2, insertedAt: 2 }));
    check("rows: at the limit Enter only moves to the next row", eq(rowKeyEdit(["a", "b", "c"], 0, "Enter", { max: 3 }), { items: ["a", "b", "c"], focus: 1 }));
    check("rows: at the limit on the last row Enter does nothing (and the form still never submits)", rowKeyEdit(["a", "b", "c"], 2, "Enter", { max: 3 }) === null);
    check("rows: no limit by default (none exists today)", rowKeyEdit(Array.from({ length: 40 }, () => "x"), 39, "Enter")?.items.length === 41);
    check("rows: Backspace in an empty row (more than 2) removes it and focuses the previous", eq(rowKeyEdit(["a", "", "c"], 1, "Backspace"), { items: ["a", "c"], focus: 0, removedAt: 1 }));
    check("rows: Backspace in an empty first row focuses the new first row", eq(rowKeyEdit(["", "b", "c"], 0, "Backspace"), { items: ["b", "c"], focus: 0, removedAt: 0 }));
    check("rows: Backspace never drops below 2 rows", rowKeyEdit(["a", ""], 1, "Backspace") === null);
    check("rows: Backspace in a row with text is an ordinary Backspace", rowKeyEdit(["a", "b", "c"], 1, "Backspace") === null);
    check("rows: an index outside the list does nothing", rowKeyEdit(["a", "b"], 2, "Enter") === null && rowKeyEdit(["a", "b"], -1, "Enter") === null);
    check("rows: indices after an insert shift down one, before it stay", remapRowIndex(0, { insertedAt: 1 }) === 0 && remapRowIndex(1, { insertedAt: 1 }) === 2 && remapRowIndex(3, { insertedAt: 1 }) === 4);
    check("rows: after a removal later indices shift up, the removed one is gone", remapRowIndex(0, { removedAt: 1 }) === 0 && remapRowIndex(1, { removedAt: 1 }) === null && remapRowIndex(2, { removedAt: 1 }) === 1);
    // MULTI: the right option follows its row through an insert above it.
    const ins = rowKeyEdit(["Paris", "Lyon", "Nice"], 0, "Enter")!;
    check("rows: MULTI's right answer follows its row (Lyon stays right after an insert above)", ins.items[remapRowIndex(1, ins)!] === "Lyon");
  }

  // ── Blank it ───────────────────────────────────────────────────────────
  {
    const mid = wrapSelection("photosynthesis", 5, 10);
    check("blank it: mid-word wraps exactly the selection", mid?.text === "photo{{synth}}esis" && mid.start === 14 && mid.end === 14 && mid.blank === "synth", JSON.stringify(mid));
    const lines = "Line one\nThe capital of France is Paris\nLine three";
    const from = lines.indexOf("The");
    const to = lines.indexOf("Line three");
    const whole = wrapSelection(lines, from, to);
    check("blank it: a whole line (newline included in the selection) wraps the line's text only", whole?.text === "Line one\n{{The capital of France is Paris}}\nLine three", JSON.stringify(whole?.text));
    const spaced = wrapSelection("is Paris now", 3, 9);
    check("blank it: a double-click's trailing space stays outside the braces", spaced?.text === "is {{Paris}} now" && spaced.from === 3 && spaced.to === 8);
    check("blank it: a reversed selection works the same", wrapSelection("photosynthesis", 10, 5)?.text === "photo{{synth}}esis");
    const done = "The capital of France is {{Paris}}.";
    const inside = done.indexOf("Paris");
    check("blank it: inside an existing blank → not double-wrapped", wrapSelection(done, inside, inside + 5) === null);
    check("blank it: the blank with its braces → not double-wrapped", wrapSelection(done, done.indexOf("{{"), done.indexOf("}}") + 2) === null);
    check("blank it: across a blank's edge → refused", wrapSelection(done, done.indexOf("is"), inside + 2) === null);
    const twice = wrapSelection(mid!.text, 7, 12);
    check("blank it: wrapping the same words again is refused", twice === null);
    check("blank it: an empty or whitespace selection does nothing", wrapSelection("a b", 1, 1) === null && wrapSelection("a   b", 1, 4) === null);
    const before = "Water boils at 100 °C at sea level.";
    const b = wrapSelection(before, before.indexOf("100"), before.indexOf("100") + 3)!;
    check("blank it: the result is one more blank the reviewer sees", countClozeBlanks(b.text) === countClozeBlanks(before) + 1 && countClozeBlanks(b.text) === 1);
    check("blank it: a selection holding '}' is refused (the blank would not parse)", wrapSelection("f(x) = {x}", 7, 10) === null);
  }

  // ── The Inbox draft on /add ────────────────────────────────────────────
  check("draft id: cuid-shaped ids pass", validDraftId("cm1abcd2e0000xyz") === "cm1abcd2e0000xyz");
  check("draft id: over 64, spaces, punctuation, empty or not a string → null", [ "a".repeat(65), "a b", "x;drop", "", 42, null, undefined].every((v) => validDraftId(v) === null));
  check("archive table: created and merged archive the draft; saturated and error keep it", eq(ARCHIVES_DRAFT, { created: true, merged: true, saturated: false, error: false }));
  check("archive table: filingArchivesDraft reads it", filingArchivesDraft("created") && filingArchivesDraft("merged") && !filingArchivesDraft("saturated") && !filingArchivesDraft("error"));

  const row = (r: Partial<IdeaDraftRow>): IdeaDraftRow => ({ title: "Why do bonds fall?", note: null, rawText: null, ...r });
  check("draft content: title is the question, note the answer", eq(ideaDraftContent(row({ note: "Rates rise" })), { question: "Why do bonds fall?", answer: "Rates rise" }));
  check("draft content: an older draft with 'Q :: A' in the title", eq(ideaDraftContent(row({ title: "Why do bonds fall? :: Rates rise" })), { question: "Why do bonds fall?", answer: "Rates rise" }));
  check("draft content: no note, the answer read from the raw line", eq(ideaDraftContent(row({ rawText: "idea: Why do bonds fall? :: Rates rise" })), { question: "Why do bonds fall?", answer: "Rates rise" }));
  check("draft content: only the first '::' splits", ideaDraftContent(row({ title: "Q :: A :: B" })).answer === "A :: B");
  check("draft content: no answer anywhere → ''", ideaDraftContent(row({ rawText: "idea: Why do bonds fall?" })).answer === "");
  const longAnswer = "x".repeat(450);
  check("draft content: an answer over 200 characters is kept whole", ideaDraftContent(row({ note: longAnswer })).answer.length === 450);

  {
    const long = `Compounding ${"pays on what it already paid ".repeat(18)}in the end.`;
    const text = `Why does compounding matter? :: ${long}`;
    const opened = ideaDraftContent({ title: text.slice(0, 200), normTitle: normTitleOf(text.slice(0, 200)), note: null, rawText: `idea: ${text}` });
    check("draft content: nothing past the title's 200 characters is lost", opened.answer === long.trim() && long.length > 450);
    const plus = ideaDraftContent({ title: "C++ std", note: "vector grows by doubling", rawText: "idea: C++ std::vector grows by doubling" });
    check("draft content: an unspaced '::' is part of a word, not a split", eq(plus, { question: "C++ std::vector grows by doubling", answer: "" }));
  }

  // ── A note's text and its card (note-card.ts) ──────────────────────────
  const noteOf = (raw: string, over: Partial<IdeaDraftRow> = {}): IdeaDraftRow => {
    const title = raw.replace(/^\s*(?:idea|i)\s*:/i, "").replace(/\s+/g, " ").trim().slice(0, 200);
    return { title, normTitle: normTitleOf(title), note: null, rawText: raw, ...over };
  };
  {
    const long = `${"Interest compounds on the interest already paid, ".repeat(10)}so time matters.\n\nStart early.\n- even a little`;
    check("note text: over 450 characters and its line breaks are kept whole, the prefix removed", noteTextOf(noteOf(`idea: ${long}`)) === long && long.length > 450);
    check("note text: 'i:' and a CRLF paste read the same", noteTextOf(noteOf("I : one\r\ntwo")) === "one\ntwo");
    check("note text: a renamed note reads as its new title, with its note", noteTextOf(noteOf("idea: bonds fall when rates rise", { title: "Gilts drop when yields climb" })) === "Gilts drop when yields climb" && noteTextOf(noteOf("idea: old words :: a", { title: "New words", normTitle: "old words", note: "a" })) === "New words :: a");
    check("note text: a corrected figure is a rename too", noteTextOf(noteOf("idea: The war ended in 1944", { title: "The war ended in 1945" })) === "The war ended in 1945");
    check("note text: a line sent to Ideas with '?' keeps every word", noteTextOf(noteOf("why do people decide worse on friday?")) === "why do people decide worse on friday?");
    // As tasks.ts writes the row: the capture parser's title, then clarifyInbox's own when the line goes to Ideas.
    const sorted = (line: string) => {
      const title = noteTitleOf(line, parseCapture(line, { today: "2026-12-27" }).title);
      return noteTextOf({ title, normTitle: normTitleOf(title), note: null, rawText: line });
    };
    const funds = sorted("index funds beat most active managers ?");
    check("note text: an Inbox line sent to Ideas loses its ' ?' sorting mark, so a statement becomes a card", funds === "index funds beat most active managers" && planNote(funds).kind === "card" && noteStateLine(funds, true) === "Becomes a card by itself", funds);
    check(
      "note text: … and a line that asks keeps it as its question mark, so it still waits for an answer",
      ["whats the best time to trade gold ?", "hows a limit order different from a stop order ?", "when to cut a losing trade early ?", "if rates rise do bonds always fall ?", "any reason to hold cash during inflation ?", "difference between a stop and a limit order ?", "do bonds fall when rates rise ?", "is gold a hedge against inflation ?", "does coffee raise blood pressure ?", "should beginners trade options at all ?", "are index funds safer than stocks ?", "so why do bonds fall ?", "in what year did the gold standard end ?", "isn't gold a hedge ?", "why do people decide worse on friday ?", "is it worth paying off debt first ?", "when do bonds fall ?"].every((l) => sorted(l) === l.replace(" ?", "?") && eq(planNote(sorted(l)), { kind: "wait", why: "question" })) && planNote(sorted("when rates rise, prices fall ?")).kind === "card"
    );
    check("note text: a note typed as 'idea: … ?' keeps its own mark", noteTextOf(noteOf("idea: bonds fall when rates rise ?")) === "bonds fall when rates rise ?");
    check("note text: no raw line → the title and the note", noteTextOf({ title: "Q", note: "A", rawText: null }) === "Q :: A" && noteTextOf({ title: "Q", note: null, rawText: "" }) === "Q");
  }
  {
    const card = (front: string, back: string, exactFront: boolean): NotePlan => ({ kind: "card", front, back, exactFront });
    const wait = (why: string) => ({ kind: "wait", why });
    const same = (text: string, front: string) => [text, card(front, text, false)] as const;
    const PLANS: (readonly [string, unknown])[] = [
      ...["what is inflation", "why bonds fall", "is gold rare", "who invented radio"].map((q) => [q, { kind: "wait", why: "question" }] as const),
      ["Why do bonds fall? :: Rates rise", card("Why do bonds fall?", "Rates rise", true)],
      ["Why do bonds fall?:: Rates rise", card("Why do bonds fall?", "Rates rise", true)],
      ["Q :: A :: B", card("Q", "A :: B", true)],
      ["https://example.com/a?b=c", wait("link")],
      ["www.example.com", wait("link")],
      ["why do people decide worse on friday?", wait("question")],
      ["Why do bonds fall? And what lifts them?", wait("question")],
      ["Why do bonds fall? Because rates rise.\nNew ones pay more.", card("Why do bonds fall?", "Because rates rise.\nNew ones pay more.", true)],
      ["osmosis", wait("short")],
      ["", wait("short")],
      ["https://example.com/x great read", wait("link")],
      ...["compound interest", "Bayes rule", "effect of compound interest", "interest compounds every month", "ways and means"].map((w) => [w, { ...card(`What is the key fact about ${w}?`, w, false), subject: true }] as const),
      ["Compound interest.", { ...card("What is the key fact about Compound interest?", "Compound interest.", false), subject: true }],
      same("Gold is heavy", "What is Gold?"),
      same("Bond prices fall because new bonds pay more.", "Why: Bond prices fall?"),
      same("The mitochondria is the powerhouse of the cell", "What is the mitochondria?"),
      same("Enzymes are proteins that speed up reactions", "What are Enzymes?"),
      same("Mise en place means everything in its place", "What does Mise en place mean?"),
      same("It is the only way to win", "Finish the thought: “It is the…”"),
      same("When rates rise, prices are lower", "Finish the thought: “When rates rise…”"),
      same("interest compounds every single month", "Finish the thought: “interest compounds…”"),
      same("C++ std::vector grows by doubling", "Finish the thought: “C++ std::vector…”"),
      same("Light bends in glass. It is slower there.", "Finish the thought: “Light bends in glass…”"),
      same("he asked \"why?\" and then left the room", "Finish the thought: “he asked \"why?\" and…”"),
    ];
    for (const [text, want] of PLANS) check(`plan: ${JSON.stringify(text.slice(0, 60))}`, eq(planNote(text), want), eq(planNote(text), want) ? "" : JSON.stringify(planNote(text)));
    const wordy = `${"a very long question about bonds and rates ".repeat(8)}?`;
    const cut = planNote(`${wordy} :: Rates rise`) as Extract<NotePlan, { kind: "card" }>;
    check("plan: a question over 200 characters is cut at a word on the front and kept whole on the back", cut.front.length <= NOTE_FRONT_MAX && cut.front.endsWith("…") && !/\s…$/.test(cut.front) && cut.back === `${wordy} :: Rates rise`);
    const big = "word ".repeat(800).trim();
    const bigPlan = planNote(big);
    check("plan: a 4,000 character note is its own back, uncut", big.length <= NOTE_MAX_CHARS && bigPlan.kind === "card" && bigPlan.back === big && bigPlan.front.length <= NOTE_FRONT_MAX);
  }
  {
    const plan = planNote("Mitochondria make most of the ATP a cell uses") as Extract<NotePlan, { kind: "card" }>;
    check("front: the model's question replaces a cue", cardFrontOf(" What makes most of a cell's energy? ", plan) === "What makes most of a cell's energy?");
    check("front: a question that repeats the answer is refused", cardFrontOf("Do mitochondria make most of the ATP a cell uses?", plan) === plan.front);
    check("front: no question, not a question, or too long → the cue", [null, undefined, "", "Mitochondria", `${"x ".repeat(110)}?`].every((p) => cardFrontOf(p, plan) === plan.front));
    const own = planNote("Why do bonds fall? :: Rates rise") as Extract<NotePlan, { kind: "card" }>;
    check("front: the user's own question is never replaced", cardFrontOf("What moves bond prices?", own) === "Why do bonds fall?");
  }
  {
    const sides = (over: Partial<{ question: string; answer: string; isFact: boolean }>, words = "compound interest") => subjectCardOf({ question: "Why start saving early?", answer: "It pays on itself", isFact: false, ...over }, words);
    check("subject: both sides as the model wrote them", eq(sides({}), { front: "Why start saving early?", back: "It pays on itself" }));
    check("subject: a question that gives its answer away, or is none, falls back to a plain one", [{ question: "Is it that it pays on itself?" }, { question: "Compound interest" }].every((o) => sides(o)?.front === "What is the key fact about compound interest?"));
    check("subject: no answer, or a page of one, is no card", sides({ answer: " " }) === null && sides({ answer: "long ".repeat(100) }) === null);
    check("subject: a fact keeps the user's words", eq(sides({ isFact: true, question: "" }, "rates up, bonds down"), { front: "Finish the thought: “rates up…”", back: "rates up, bonds down" }));
  }
  check(
    "state line: what happens to a note next, both ways of the switch",
    noteStateLine("interest compounds every single month", true) === "Becomes a card by itself" &&
      noteStateLine("compound interest", true) === "Becomes a question and answer by itself" &&
      noteStateLine("interest compounds every month", false) === "Kept. Make a card when you like" &&
      noteStateLine("why do bonds fall?", true) === "Open question · needs your answer" &&
      noteStateLine("https://a.b/c", true) === "A link · kept, not reviewed" &&
      noteStateLine("osmosis", true) === "Kept, not reviewed"
  );
  check("switch: notes file themselves (the user's yes, 2026-12-27), 15 minutes after they are written", NOTE_FILING_LIVE === true && NOTE_SETTLE_MS === 15 * 60_000);

  // ── Filing one note (runIdeaFiling) ────────────────────────────────────
  /**
   * The flow in miniature: the note is a row first (the fake table), then
   * filing runs. The trace shows the model is reached only after the row is
   * read back, and never for a note that waits.
   */
  const AT = new Date("2026-12-20T01:00:00Z");
  type Submitted = { content: IdeaContent; note: Parameters<FilingDeps["submit"]>[2] };
  async function file(table: Map<string, OpenNote>, id: string, submit: () => Promise<unknown>, already: NoteFiling | null = null) {
    const trace: string[] = [];
    const seen: Submitted[] = [];
    const deps: FilingDeps = {
      loadDraft: async (d) => {
        trace.push("load");
        return table.get(d) ?? null;
      },
      filedAs: async () => already,
      submit: async (content, _id, note) => {
        trace.push("model");
        seen.push({ content, note });
        return (await submit()) as Awaited<ReturnType<FilingDeps["submit"]>>;
      },
      log: () => {},
    };
    return { outcome: await runIdeaFiling(deps, id), trace, seen };
  }
  const table = new Map<string, OpenNote>();
  const put = (id: string, raw: string) => table.set(id, { ...noteOf(raw), createdAt: AT });
  put("own", "idea: Why do bonds fall? :: Rates rise");
  put("said", "idea: P(A|B) is the chance of A\nonce B is known");
  put("ask", "idea: Why do bonds fall?");
  put("link", "idea: https://example.com/x");
  put("tiny", "idea: osmosis");
  put("few", "idea: compound interest");
  const made = async () => ({ status: "created", ideaId: "own" });
  {
    const r = await file(table, "own", made);
    check("filing: the note is read back before the one model call", eq(r.trace, ["load", "model"]), r.trace.join(" → "));
    check("filing: created → a card", eq(r.outcome, { status: "card", ideaId: "own" }));
    check("filing: the user's own question and answer, its date carried", eq(r.seen, [{ content: { type: "SHORT", question: "Why do bonds fall?", answer: "Rates rise" }, note: { text: "Rates rise", front: "Why do bonds fall?", exactFront: true, createdAt: AT } }]));
    const s = await file(table, "said", made);
    const c = s.seen[0].content as Extract<IdeaContent, { type: "SHORT" }>;
    check("filing: a statement's back is the user's exact words, bars and line breaks included", displayShortAnswer(c.answer) === "P(A|B) is the chance of A\nonce B is known" && s.seen[0].note.text === "P(A|B) is the chance of A\nonce B is known" && !s.seen[0].note.exactFront);
    for (const [id, why] of [["ask", "question"], ["link", "link"], ["tiny", "short"]] as const) {
      const w = await file(table, id, made);
      check(`filing: a bare ${why === "short" ? "word" : why} waits and is never sent to a model`, eq(w.outcome, { status: "waiting", why }) && eq(w.trace, ["load"]));
    }
    const quick = await file(table, "few", made);
    check("filing: a few words are filed as a subject, the words carried", quick.outcome.status === "card" && quick.seen[0].note.subject === true && quick.seen[0].note.text === "compound interest" && s.seen[0].note.subject === undefined);
    const merged = await file(table, "own", async () => ({ status: "merged", targetIdeaId: "other" }));
    check("filing: merged → attached to the card it matched", eq(merged.outcome, { status: "attached", ideaId: "other" }));
    const err = await file(table, "own", async () => EMBED_FAILED);
    check("filing: the embedding error comes back as itself (the note stays)", eq(err.outcome, EMBED_FAILED));
    const threw = await file(table, "own", async () => {
      throw new Error("Create a Field before adding ideas");
    });
    check("filing: a thrown submission → an error, never a throw", eq(threw.outcome, { status: "error", message: "Create a Field before adding ideas" }));
    const late = await file(
      table,
      "own",
      async () => {
        throw new Error("connection reset");
      },
      { status: "card", ideaId: "own" }
    );
    check("filing: a failure after the card was written is that card, never 'not made'", eq(late.outcome, { status: "card", ideaId: "own" }));
    const gone = await file(table, "nope", made);
    check("filing: no open note → no model call", eq(gone.outcome, NOTE_GONE) && eq(gone.trace, ["load"]));
    const twice = await file(table, "nope", made, { status: "card", ideaId: "nope" });
    check("filing: a second tap finds the first one's card, with no model call", eq(twice.outcome, { status: "card", ideaId: "nope" }) && eq(twice.trace, ["load"]));
    const raced = await file(table, "own", async () => NOTE_GONE, { status: "attached", ideaId: "other" });
    check("filing: another tab finished first → its result, not an error", eq(raced.outcome, { status: "attached", ideaId: "other" }));
    const down = await runIdeaFiling(
      { loadDraft: async () => Promise.reject(new Error("db down")), filedAs: async () => null, submit: async () => ({ status: "created" }) as never, log: () => {} },
      "own"
    );
    check("filing: a failed read → an error, no model call", eq(down, { status: "error", message: "db down" }));
  }

  // ── The sweep (runNoteSweep) ───────────────────────────────────────────
  {
    const sweep = async (results: Record<string, NoteFiling | Error>, max: number) => {
      const tried: string[] = [];
      const out = await runNoteSweep(
        Object.keys(results),
        async (id) => {
          tried.push(id);
          const r = results[id];
          if (r instanceof Error) throw r;
          return r;
        },
        max,
        () => {}
      );
      return { ...out, tried: tried.join("") };
    };
    const card = (ideaId: string): NoteFiling => ({ status: "card", ideaId });
    const att: NoteFiling = { status: "attached", ideaId: "x" };
    check("sweep: files at most max, in order, counting cards and attachments", eq(await sweep({ a: card("a"), b: att, c: card("c"), d: card("d") }, 3), { filed: 2, attached: 1, stopped: false, tried: "abc" }));
    check("sweep: the first failed model call stops it", eq(await sweep({ a: card("a"), b: EMBED_FAILED, c: card("c") }, 10), { filed: 1, attached: 0, stopped: true, tried: "ab" }));
    check("sweep: … the question's writer failing stops it the same", eq(await sweep({ a: SYNTH_FAILED, b: card("b") }, 10), { filed: 0, attached: 0, stopped: true, tried: "a" }));
    check("sweep: one note's own failure, returned or thrown, is passed over", eq(await sweep({ a: new Error("x"), b: { status: "error", message: "y" }, c: card("c") }, 10), { filed: 1, attached: 0, stopped: false, tried: "abc" }));
    check("sweep: a waiting note uses none of the allowance", eq(await sweep({ a: { status: "waiting", why: "link" }, b: card("b") }, 1), { filed: 1, attached: 0, stopped: false, tried: "ab" }));
  }
  await filingWorld();
  await quiet(async () => {
    check("filing: fileNote refuses a malformed note id, or no user, before touching the server", eq(await fileNote("user", "not a valid id!"), NOTE_GONE) && eq(await fileNote("", "cm1abc"), NOTE_GONE));
    check("sweep: nothing to do, or no user → zeros", eq(await sweepNotes("user", { max: 0 }), { filed: 0, attached: 0, stopped: false }) && eq(await sweepNotes("", { max: 3 }), { filed: 0, attached: 0, stopped: false }) && (await repairEmbeddings(0)) === 0);
  });

  // ── Source guards (what lives only in the action and the markup) ───────
  {
    const actions = read("src/app/actions/ideas.ts");
    const core = actions.slice(actions.indexOf("async function submitIdeaCore"));
    check("ideas.ts: submitIdeaCore takes a userId and is not exported from the \"use server\" module", /^async function submitIdeaCore\(userId: string/m.test(actions) && !/export async function submitIdeaCore/.test(actions));
    check(
      "ideas.ts: the embedding is in hand (or the error returned) before anything is written",
      core.indexOf("embedOrError(") > 0 && core.indexOf("embedOrError(") < core.indexOf("mergeIntoNode(") && core.indexOf("embedOrError(") < core.indexOf("attachNote(") && core.indexOf("embedOrError(") < core.indexOf("prisma.$transaction(") && /if \(!Array\.isArray\(embedded\)\) return embedded;/.test(core)
    );
    check("ideas.ts: submitIdea applies the draft rule by outcome", /if \(filingArchivesDraft\(res\.status\)\) await archiveIdeaDraft\(userId, input\.draftId\);/.test(actions));
    check(
      "ideas.ts: the archive is the draftId rule (this user's open IDEA_DRAFT only), then life and activity",
      /where: \{ id, userId, kind: "IDEA_DRAFT", archivedAt: null \}/.test(actions) && /data: \{ archivedAt: new Date\(\) \}/.test(actions) && /invalidate\("life", "activity"\)/.test(actions)
    );
    check("ideas.ts: linked and enriched archive the draft too", /await archiveIdeaDraft\(userId, input\.draftId\);\n\n  return \{\n    ideaId: idea\.id,/.test(actions) && /if \(res\.status === "enriched"\) await archiveIdeaDraft/.test(actions));
    check(
      "ideas.ts: an idea, its embedding and its Domain's points are written together or not at all",
      /const idea = await tx\.idea\.create\(\{ data \}\);[\s\S]{0,300}await tx\.\$executeRaw`UPDATE "Idea" SET embedding[\s\S]{0,200}await tx\.domain\.update\(/.test(actions) && (actions.match(/writeIdea\(tx, data, embedding, yieldPoints\)/g) ?? []).length === 2 && !/prisma\.idea\.create\(/.test(actions)
    );
    check(
      "ideas.ts: a note is claimed in the transaction that writes its card or attaches it, so it is filed once",
      /const claimed = noteId \? await claimNote\(tx, userId, noteId\) : false;\n\s+if \(note && !claimed\) return null;\n[^\n]*\n\s+if \(claimed && noteId\) data\.id = noteId;\n\s+return writeIdea\(/.test(core) && /if \(noteId && \(await claimNote\(tx, userId, noteId\)\)\) data\.id = noteId;/.test(actions) && /if \(!\(await claimNote\(tx, userId, noteId\)\)\) return false;\n\s+await tx\.ideaEnrichment\.create\(\{ data: \{ id: noteId,/.test(actions)
    );
    check("ideas.ts: a note's card takes its id and date, and has no premise", /\{ id: noteId, createdAt: note\.createdAt \}/.test(core) && /corePremise: note && !subject \? null :/.test(core));
    check("ideas.ts: a repeat is attached, any other close match is linked, a note is never 'saturated'", /new Set<Relation>\(\["IDENTICAL", "REWORDED", "COVERED"\]\)/.test(actions) && /const linkTo = note && decision\.action === "SATURATION"/.test(core) && /if \(!note && decision\.action === "SATURATION"/.test(core));
    check("ideas.ts: a note filed on a later day keeps no day", /!note \|\| dayKeyOf\(note\.createdAt\) === dayKeyOf\(at\)/.test(core));
    check("ideas.ts: a merge keeps any different wording, before it returns", core.indexOf("await keepMergedWording(") > 0 && core.indexOf("await keepMergedWording(") < core.indexOf("await mergeIntoNode("));
    check("ideas.ts: a linked idea is scored for difficulty too", (actions.match(/difficulty: estimateDifficulty\(questionType, (?:question|front), answer\)\.score/g) ?? []).length === 3);
    const filing = read("src/lib/idea-filing.ts");
    check("idea-filing.ts: the sweep does nothing while the switch is off, and takes only settled notes", /if \(!NOTE_FILING_LIVE \|\| sweeping \|\|/.test(filing) && /createdAt: settled, updatedAt: settled/.test(filing));
    check("idea-filing.ts: never \"use server\", and no static import of the database client", !/^["']use server["']/m.test(filing) && !/^import[^;]*from "\.\/prisma"/m.test(filing));
    const form = read("src/components/AddIdeaForm.tsx");
    check("AddIdeaForm: an error status is shown as the form error, the fields untouched", /if \(res\.status === "error"\) \{\n\s+\/\/[^\n]*\n\s+setPendingContent\(null\);\n\s+setFormError\(res\.message\);\n\s+return;/.test(form));
    check("AddIdeaForm: submit, link and enrich all carry the draftId", (form.match(/draftId,?\s*\}\)/g) ?? []).length >= 2 && /linkIdea\(\{[^}]*draftId \}\)/.test(form) && /enrichIdea\(\{[^}]*draftId \}\)/.test(form));
    check("AddIdeaForm: after a create from a draft, ?draft is dropped", /router\.replace\("\/add"/.test(form));
    const formLf = form.replace(/\r\n/g, "\n");
    check("AddIdeaForm: every autosave says whose card it is, and the restore is asked for this note", /writeAddAutosave\(latestContent\.current, owner\.current\);/.test(form) && /restoreAddForm\(urlDraftId \?\? null\)/.test(form) && !/writeAddAutosave\(latestContent\.current\);/.test(form));
    check("AddIdeaForm: once filed, the next words are a new card with no note behind it", /clearSheetDraftIf\(owner\.current\.sheetText\);\n\s+startNewCard\(\);/.test(formLf) && /own\(\{ card: newCardId\(\), draftId: null, sheetText: null \}\)/.test(form));
    check("AddIdeaForm: an unfinished card is said, with one button that opens it and keeps this one", form.includes("You also have an unfinished card") && /onClick=\{openOther\}/.test(form) && /function openOther\(\) \{\n\s+flushAutosave\(\);/.test(formLf));
    check("AddIdeaForm: a restored card says it is unfinished, never that it was saved", form.includes("Your unfinished card is back"));
    check("AddIdeaForm: Check first stands only for the words and the Field it was asked about", /const preview = checked && checked\.key === contentKey && checked\.fieldId === fieldId \? checked\.res : null;/.test(form) && /const asked = \{ key: contentKey, fieldId \};/.test(form) && /setChecked\(\{ \.\.\.asked, res \}\)/.test(form));
    check("AddIdeaForm: suggested wrong answers fail in words beside the button, not on the error page", /await reach\(\n\s+\(\) =>\n\s+suggestDistractors\(/.test(formLf) && (form.match(/suggestDistractors\(/g) ?? []).length === 1 && !/err instanceof Error \? err\.message : "Could not generate/.test(actions));
    check(
      "keep both: the other wordings go with the card, and a failed save of them is said",
      /linkIdea\(\{[^}]*variants: variantsAllowed\(questionType\) \? variants : undefined, draftId \}\)/.test(form) && (form.match(/if \(res\.variants\?\.error\) setFormError\(res\.variants\.error\);/g) ?? []).length === 3 &&
        (actions.match(/saveVariantsCore\(idea\.id, input\.variants, promptOfQuestion\(questionType, question\)\)/g) ?? []).length === 2 &&
        /if \(variantsAllowed\(questionType\) && Array\.isArray\(input\.variants\)/.test(actions.slice(actions.indexOf("export async function linkIdea"), actions.indexOf("export async function deleteIdea")))
    );
    check(
      "AddIdeaForm: Drop mine starts a new card, so the note behind this one is not used up by the next",
      /function dropMine\(\) \{\n\s+reset\(\);\n\s+forgetAutosave\(\);\n\s+setRestoredFrom\(null\);\n\s+startNewCard\(\);\n\s+leaveDraft\(\);\n/.test(formLf) && /onClick=\{dropMine\}>\s*Drop mine/.test(formLf)
    );
    check(
      "AddIdeaForm: Enter in an other wording adds the next one, never files the card",
      /data-add-list="WORDING"\s+data-add-row=\{i\}/.test(formLf) && /if \(!e\.defaultPrevented\) onRowKeyDown\(e\);\s*\}\}\s*data-add-list="WORDING"/.test(formLf) && /list === "WORDING" \? \{ min: 0, max: VARIANTS_MAX \}/.test(form) && /else if \(list === "WORDING"\) setVariants\(edit\.items\);/.test(form)
    );
    check("AddIdeaForm: a merge and an added detail say what became of the other wordings", /result\.variants && " Your other wordings are kept with it\."/.test(form) && /enrichIdea\(\{[^}]*variants: variantsAllowed\(questionType\) \? variants : undefined, draftId \}\)/.test(form));
    const formCode = form.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    check(
      "AddIdeaForm: Create answers Alt+Enter (shortcuts.ts 'idea-create', never a browser key), with a keycap",
      /aria-keyshortcuts=\{ariaKeysOf\("idea-create"\)\}/.test(form) && /className="kbd"[^>]*>\s*\{CREATE_KEY\}/.test(form) && /isKey\(e\.nativeEvent, CREATE_KEY\)/.test(form) && /requestSubmit\(\)/.test(form) && !/Control\+Enter|Ctrl\+Enter/.test(formCode)
    );
    check(
      "AddIdeaForm: Blank it answers Alt+B (shortcuts.ts 'idea-blank'), never Ctrl+Shift+C (DevTools' inspect)",
      /isKey\(e\.nativeEvent, BLANK_KEY\)/.test(form) && /aria-keyshortcuts=\{ariaKeysOf\("idea-blank"\)\}/.test(form) && !/Control\+Shift\+C|Ctrl\+Shift\+C|"KeyC"/.test(formCode)
    );
    check("AddIdeaForm: the form root carries --kb from visualViewport", /"--kb": `\$\{inset\}px`/.test(form) && /window\.visualViewport/.test(form));
    const css = read("src/components/library/study.css");
    check("study.css: the sticky bar rides on the keyboard (bottom: var(--kb))", /\.add-form\[data-kb\] \.add-sticky \{ bottom: var\(--kb, 0px\);/.test(css));
    const page = read("src/app/add/page.tsx");
    check("/add: the draft card says Create files the note, and the form gets the validated id", /Creating this card files your note\./.test(page) && /draftId=\{draft\?\.id\}/.test(page) && /validDraftId\(param\)/.test(page));
    check("/add: the draft is read with its normTitle, or a renamed note would open with its old words", /select: \{ id: true, title: true, normTitle: true, note: true, rawText: true \}/.test(page));
    {
      const old = noteOf("ask about bonds ?", { title: "Why do bond prices fall" });
      check("draft content: a renamed note opens with its new words", ideaDraftContent(old).question === "Why do bond prices fall" && ideaDraftContent({ ...old, normTitle: undefined }).question !== "Why do bond prices fall");
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
