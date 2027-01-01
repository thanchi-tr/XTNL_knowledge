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
 *   - Notes (note-card.ts, note-split.ts): the note's full text, one plan per
 *     rule, the cards the rules cut from it, no word lost, the state line.
 *   - Filing (idea-filing.ts): the runner reads the note back before it saves
 *     anything; a waiting note saves nothing; a second try finds the first
 *     one's card; every failure keeps the note; the sweep's cap and its stop.
 *   - The real filing path (fileNote, sweepNotes, ideas.ts saveIdeaCards) on
 *     an in-memory database, with a stand-in for the network: no language
 *     model is ever asked; the embedding service down leaves the note open
 *     and writes nothing; a card that is written is never reported as not made.
 *   - A card with nowhere to go (field-routing.ts fieldForCard): every way in
 *     makes one Field, General, as late as it can, and a goal's own Field is
 *     not the place for whatever comes.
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
import { NOTE_FILING_LIVE, NOTE_FRONT_MAX, NOTE_MAX_CHARS, NOTE_SETTLE_MS, noteStateLine, noteTextOf, planNote, type NotePlan } from "../src/lib/note-card";
import { CARD_XP } from "../src/lib/level";
import { cardsOfNote } from "../src/lib/note-split";
import { saysAlready } from "../src/lib/novelty";
import { normTitleOf } from "../src/lib/life-lexicon";
import { displayShortAnswer } from "../src/lib/short-answer";
import { countClozeBlanks, type IdeaContent } from "../src/lib/idea-payload";
import { parseCapture } from "../src/lib/capture-parse";
import { noteTitleOf } from "../src/lib/tasks";
import { makeCardFromNote } from "../src/app/actions/notes";
import { enrichIdea, linkIdea, previewIdea, saveIdeaCards, submitIdea, type SaveIdeaCardsInput } from "../src/app/actions/ideas";
import { undoNewCard } from "../src/app/actions/brain";
import { inferComposition } from "../src/lib/attribute-inference";
import { ATTRIBUTES } from "../src/lib/attributes";
import { fieldForCard } from "../src/lib/field-routing";
import { createField } from "../src/app/actions/taxonomy";
import { autocorrectAtCaret, isBoundaryKey } from "../src/lib/autocorrect";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/lib/prisma";
import { getCurrentUserId } from "../src/lib/user";
import { invalidateAll } from "../src/lib/cache";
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
  /** The goals' Fields; "down" when they can't be read. */
  let goals: string[] | "down" = [];
  let yearGoals: string[] | "down" = "down";
  /** When those goals were set: before their Fields, unless said. */
  let goalsAt = new Date(0);
  let lock: Promise<void> = Promise.resolve();
  const held = new AsyncLocalStorage<(() => void)[]>();
  let later: (() => unknown)[] = [];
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
      // saveIdeaCards asks for ids, or for cards of the same words.
      findMany: async ({ where }: { where?: Row & { OR?: Row[] } }) =>
        db.ideas.filter((r) => (where?.OR ? where.OR.some((w) => hit(r, w)) : hit(r, where))).map((r) => ({ yieldPoints: 0, atomicPrompt: null, ...r, domain: { id: r.domainId, name: "Money", field: { id: "f1", name: "Finance" } } })),
      createManyAndReturn: async ({ data }: { data: Row[] }) => {
        if (data.some((d) => db.ideas.some((r) => r.id === d.id))) throw new Prisma.PrismaClientKnownRequestError("taken", { code: "P2002", clientVersion: "memory" });
        const made = data.map((d, i) => ({ id: `idea${db.ideas.length + i}`, isArchived: false, failedAttempts: 0, ...d }));
        db.ideas.push(...made);
        return made;
      },
    }),
    domain: over("domain", {
      create: async ({ data }: Args) => (db.domains.push({ id: `d${db.domains.length}`, totalPoints: 0, attributes: [], ...data }), db.domains.at(-1)),
      deleteMany: async ({ where }: Args) => void (db.domains = db.domains.filter((d) => d.id !== where?.id || db.ideas.some((i) => i.domainId === d.id))),
      // Leveling is the reader that asks for the Field as well.
      findUniqueOrThrow: (a: Args & { select?: Row }) => {
        if (levelsDown && a.select) throw new Error("Timed out fetching a new connection from the pool");
        return readDomain(a);
      },
    }),
    field: over("field", {
      findUniqueOrThrow: async ({ where }: Args) => db.fields.find((f) => hit(f, where)),
      findFirst: async ({ where }: Args) => db.fields.find((f) => String(f.name).toLowerCase() === String((where?.name as Row).equals).toLowerCase()) ?? null,
      findUnique: async ({ where }: Args) => db.fields.find((f) => hit(f, where)) ?? null,
      create: async ({ data }: Args) => {
        if (fieldWrite) throw fieldWrite;
        if (db.fields.some((f) => f.name === data?.name)) throw new Prisma.PrismaClientKnownRequestError("unique", { code: "P2002", clientVersion: "memory" });
        db.fields.push({ id: `made${db.fields.length}`, createdAt: new Date(), ...data, attributes: [] });
        return db.fields.at(-1);
      },
    }),
    // The year's goals own a Field as the older ones do; here they are a table that isn't there yet.
    yearGoal: over("yearGoal", { findMany: async () => { if (yearGoals === "down") throw new Error("the YearGoal table isn't there"); return yearGoals.map((fieldId) => ({ fieldId, createdAt: goalsAt })); } }),
    goalPlan: over("goalPlan", {
      findMany: async () => {
        if (goals === "down") throw new Error("the GoalPlan table can't be read");
        return goals.map((fieldId) => ({ fieldId, createdAt: goalsAt }));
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
      createMany: async ({ data }: { data: Row[] }) => void added.push(...data.map((d, i) => ({ id: `e${added.length + i}`, ...d }))),
    }),
    activityEvent: over("activityEvent", {
      createMany: async ({ data }: { data: Row[] }) => void db.events.push(...data.filter((d) => !db.events.some((e) => e.dedupeKey === d.dedupeKey))),
      deleteMany: async ({ where }: Args) => {
        const had = db.events.length;
        db.events = db.events.filter((e) => !hit(e, where));
        return { count: had - db.events.length };
      },
    }),
    celebrationEvent: over("celebrationEvent", {
      createManyAndReturn: async ({ data }: { data: Row[] }) => data.map((d, i) => ({ id: `moment${i}`, createdAt: new Date(), ...d })),
    }),
    // The level's days (level-server.ts), else neighbours, nearest first; the count of close ones reads as none.
    $queryRaw: async (sql: TemplateStringsArray) => {
      const q = sql.join("");
      if (q.includes('AS "cards"')) {
        const priced = (e: Row) => (e.receipt as { levelXp?: number } | undefined)?.levelXp;
        const sum = (of: (e: Row) => unknown) => db.events.reduce((n, e) => n + Number(of(e) ?? 0), 0);
        return db.events.length ? [{ day: new Date(), track: 0, cards: sum((e) => (priced(e) === undefined ? e.xp : 0)), written: sum((e) => (e.source === "IDEA_CREATE" ? priced(e) : 0)), recalled: sum((e) => (e.source === "REVIEW" ? priced(e) : 0)) }] : [];
      }
      return /COUNT/i.test(q) ? [{ n: 0 }] : near;
    },
    $executeRaw: async (sql: TemplateStringsArray, ...values: unknown[]) => {
      if (sql.join("").includes('UPDATE "public"."Domain"')) {
        const d = db.domains.find((x) => x.id === values[1])!;
        d.totalPoints = Math.max(0, Number(d.totalPoints) - Number(values[0]));
      }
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
    const before = { ideas: [...db.ideas], points: db.domains.map((d) => d.totalPoints), notes: notes.map((n) => ({ ...n })), events: [...db.events] };
    try {
      return await work(prisma);
    } catch (err) {
      db.ideas = before.ideas;
      db.domains.forEach((d, i) => (d.totalPoints = before.points[i]));
      notes = before.notes;
      db.events = before.events;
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
    const text = asked.includes("hasNewInformation") && call === "synth" ? JSON.stringify({ hasNewInformation: true, payload: "Debt compounds too." }) : call === "synth" ? JSON.stringify({ title: "Early saving", corePremise: "It adds up.", atomicPrompt: "Why does starting early matter?", tags: ["compound-interest"] }) : "Compound Interest";
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] } }] });
  };
  process.env.GEMINI_API_KEY = "stand-in";

  let texts = 0;
  /** `n` settled notes, oldest first, each with words of its own (the embedding is cached by text). */
  const world = (n: number, state: Partial<{ down: typeof down; levelsDown: boolean; near: Row[]; words: string }> = {}) => {
    invalidateAll();
    resetDb({ fields: [{ id: "f1", name: "Finance", level: 0, createdAt: OLD, attributes: [] }] });
    down = state.down ?? [];
    levelsDown = state.levelsDown ?? false;
    near = state.near ?? [];
    wordings = [];
    added = [];
    unkept = false;
    fieldWrite = null;
    goals = [];
    goalsAt = new Date(0);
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
    const spent = () => calls.filter((x) => x !== "embed").length;
    check(
      "real filing: each note becomes a card under its own id, cut from its own words, and no language model is asked",
      eq(well, { filed: 2, attached: 0, stopped: false }) && db.ideas.map((i) => i.id).join() === "note0,note1" && db.ideas.every((i) => i.questionType === "CLOZE" && typeof i.title === "string" && i.atomicPrompt == null && i.corePremise == null) && open() === "" && spent() === 0 && calls.length === 2,
      JSON.stringify({ well, ideas: db.ideas.map((i) => [i.id, i.question, i.title]), open: open(), calls })
    );
    check("real filing: … with the note's own date", eq(db.ideas.map((i) => (i.createdAt as Date).getTime()), notes.map((n) => (n.createdAt as Date).getTime())));

    world(3, { down: ["embed"] });
    const res = await inRequest(() => sweepNotes(USER, { max: 3 }));
    check(
      "real filing: the embedding service down → the sweep stops at the first note, which stays open; no card, no Domain",
      eq(res, { filed: 0, attached: 0, stopped: true }) && db.ideas.length === 0 && db.domains.length === 0 && open() === "note0,note1,note2" && eq(calls, ["embed"]),
      JSON.stringify({ res, ideas: db.ideas.length, domains: db.domains.length, open: open(), calls })
    );
    notes.forEach((n) => n.id !== "note0" && Object.assign(n, { updatedAt: OLD }));
    down = [];
    await inRequest(() => sweepNotes(USER, { max: 1 }));
    check("real filing: the note it stopped at goes last, so one that can never be read doesn't hold up the rest", db.ideas.map((i) => i.id).join() === "note1", db.ideas.map((i) => i.id).join());

    world(1, { down: ["synth", "name"] });
    const tap = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: every language model down changes nothing", eq(tap, { ok: true, value: { kind: "card", ideaId: "note0", cards: 1 } }) && spent() === 0, JSON.stringify(tap));
    world(1, { down: ["embed"] });
    const tap2 = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: [Make a card] with the embedding down says it was not made and the note is here", eq(tap2, { ok: false, error: "The card wasn't made. Your note is still here. Try again in a minute." }) && open() === "note0" && db.ideas.length === 0, JSON.stringify(tap2));

    const nearOne = (over: Row) => [{ id: "old", domainId: "d-old", title: "Interest", corePremise: null, tags: [], similarity: 0.95, question: "What compounds?", answer: "interest compounds every month", questionType: "SHORT", domainName: "Money", fieldName: "Finance", ...over }];
    const file = async (words: string, state: Partial<{ near: Row[] }> = {}) => {
      world(1, { ...state, words });
      db.domains.push({ id: "d-old", name: "Money", fieldId: "f1", level: 0, totalPoints: 0, attributes: [] });
      const old = (state.near ?? []).map((n) => ({ ...n, endorsements: 0, isArchived: false }));
      db.ideas = [...old];
      const out = await inRequest(() => fileNote(USER, "note0"));
      return { out, cards: db.ideas.slice(old.length), open: open(), added: added.map((a) => [a.id, a.ideaId, a.payload]) };
    };
    const beside = await file("interest compounds every month so start early this year", { near: nearOne({}) });
    check("real filing: close to a card with more to say → a card of its own, linked to it", beside.out.status === "card" && beside.cards.length === 1 && eq(beside.cards[0].linkedIdeaIds, ["old"]) && beside.added.length === 0, JSON.stringify(beside));
    const again = await file("Why do bonds fall? :: Rates rise", { near: nearOne({ similarity: 0.999, question: "Why do bonds fall?", answer: "Rates rise" }) });
    check("real filing: a card already held is not made twice: the note's words go under it, keyed by the note", eq(again.out, { status: "attached", ideaId: "old" }) && again.cards.length === 0 && eq(again.added, [["note0", "old", "Why do bonds fall? :: Rates rise"]]) && again.open === "" && db.ideas[0].endorsements === 1, JSON.stringify(again));
    const older = await file("Everest is 8,849 m tall", { near: nearOne({ question: "How tall is Everest?", answer: "Everest is 8,849 m tall" }) });
    check("real filing: words a card made the old way already holds go under it, whatever format the rules pick", older.out.status === "attached" && older.cards.length === 0, JSON.stringify(older));
    const headed = await file("Kyoto\nThe Golden Pavilion burned down in 1950.", { near: nearOne({ questionType: "CLOZE", question: "The Golden Pavilion burned down in [1].", answer: '["1950"]', similarity: 0.95 }) });
    check("real filing: a heading goes along with the words it stood over", headed.out.status !== "attached" || headed.added.some((a) => String(a[2]).includes("Kyoto")), JSON.stringify(headed));
    for (const [mine, theirs] of [
      ["The right side of the brain controls the left side of the body", "The left side of the brain controls the right side of the body"],
      ["Buy when the price closes above the 50 day average", "Sell when the price closes below the 50 day average"],
      ["Bond prices rise when rates fall", "Bond prices fall when rates rise"],
      ["Rome defeated Carthage in the war", "Carthage defeated Rome in the war"],
      ["High rates strengthen the dollar", "High rates weaken the dollar"],
    ]) {
      const other = await file(mine, { near: nearOne({ question: "Finish the thought", answer: theirs }) });
      check(`real filing: "${mine}" is not swallowed by its opposite`, other.out.status === "card" && other.cards.length === 1 && other.added.length === 0, JSON.stringify(other));
    }
    const REPEATS: [string, string, string, string, boolean][] = [
      ["start insulin if glucose is < 10", "CLOZE", "Start insulin if glucose is > [1]", '["10"]', false],
      ["vitamin A deficiency causes night blindness", "CLOZE", "Vitamin D deficiency causes [1]", '["night blindness"]', false],
      ["amoxicillin 10 mg for 5 days", "SHORT", "Amoxicillin", "5 mg for 10 days", false],
      ["cracking knuckles causes arthritis", "CLOZE", "It is a myth that cracking knuckles causes [1]", '["arthritis"]', false],
      ["light is a wave, not a particle", "CLOZE", "Light is not a wave, it is a [1]", '["particle"]', false],
      ["speed = distance / time", "CLOZE", "Speed = [1]", '["distance * time"]', false],
      ["protamine reverses warfarin", "MULTI", '["Vitamin K reverses warfarin","Protamine reverses warfarin"]', "Vitamin K reverses warfarin", false],
      ["vitamin k reverses warfarin.", "MULTI", '["Vitamin K reverses warfarin","Protamine reverses warfarin"]', "Vitamin K reverses warfarin", true],
      ["insulin lowers blood sugar", "CLOZE", "Insulin lowers [1].", '["blood sugar"]', true],
      ["Everest is 8849 m tall", "SHORT", "How tall is Everest?", "Everest is 8,849 m tall.", true],
    ];
    check("a note is already said only by a card that says the same, word for word", REPEATS.every(([w, t, q, a, want]) => saysAlready(w, t as never, q, a) === want), JSON.stringify(REPEATS.filter(([w, t, q, a, want]) => saysAlready(w, t as never, q, a) !== want)));
    const artery = await file("The right coronary artery supplies blood to the right side of the heart", { near: nearOne({ questionType: "CLOZE", question: "The left coronary artery supplies [1] to the left side of the heart", answer: '["blood"]' }) });
    check("real filing: … nor by one with the same blank", artery.out.status === "card" && artery.cards.length === 1, JSON.stringify(artery));
    const bars = await file(`${"a | b | c\n".repeat(395)}`.trim());
    check("real filing: a long table is filed too, bars and all", bars.out.status === "card", JSON.stringify(bars.out));
    const three = await file("The heart has four chambers. The aorta carries blood away from the heart. Veins return blood to the heart. https://example.com/heart");
    check(
      "real filing: a note that says three things is three cards, the first under its id, and its link is kept under that one",
      three.out.status === "card" && three.out.cards === 3 && three.cards.map((x) => x.id).join() === "note0,note0-1,note0-2" && new Set(three.cards.map((x) => x.domainId)).size === 1 && eq(three.added.map((a) => a.slice(1)), [["note0", "https://example.com/heart"]]) && calls.length === 3 && spent() === 0,
      JSON.stringify(three)
    );
    const few = await file("compound interest");
    check("quick log: words that only name something wait for the answer; nothing is asked or written", eq(few.out, { status: "waiting", why: "answer" }) && few.cards.length === 0 && few.open === "note0" && calls.length === 0, JSON.stringify(few.out));
    check("quick log: … the sweep passes it over, and the tap says what it needs", eq(await inRequest(() => sweepNotes(USER, { max: 3 })), { filed: 0, attached: 0, stopped: false }) && eq(await inRequest(() => makeCardFromNote("note0")), { ok: false, error: "These words only name something. Add your answer first." }) && calls.length === 0);
    const says = await file("rates up, bonds down");
    check("quick log: a few words that say something are a card", says.out.status === "card" && says.cards[0]?.questionType === "CLOZE" && says.cards[0]?.question === "Rates up, [1] down", JSON.stringify(says.cards));
    world(1);
    const twice = await Promise.all([1, 2].map(() => inRequest(() => fileNote(USER, "note0"))));
    check("real filing: two tabs at once file it once", twice.every((t) => t.status === "card" && t.ideaId === "note0") && db.ideas.length === 1 && db.domains.length === 1, JSON.stringify([twice, db.ideas.length, db.domains.length]));
    // ── A card with nowhere to go: every way in makes General, once, at the last moment ──
    {
      const names = () => db.fields.map((f) => f.name).join();
      const inField = () => db.ideas.map((i) => db.fields.find((f) => f.id === db.domains.find((d) => d.id === i.domainId)?.fieldId)?.name).join();
      const none = (n = 0) => {
        world(n);
        db.fields = [];
      };
      const typed = (words: string) => ({ content: { type: "SHORT", question: `What is ${words}?`, answer: `The answer to ${words}.` } as IdeaContent, collectionLabel: "BOOK" as const });
      const boxed = (words: string): SaveIdeaCardsInput => ({ collectionLabel: "BOOK", cards: [{ id: `card-${words.replace(/\W/g, "")}`, content: typed(words).content }] });

      none(1);
      const firstTap = await inRequest(() => makeCardFromNote("note0"));
      check("no Field yet: [Make a card] on a note makes it, in a Field called General", firstTap.ok && names() === "General" && inField() === "General" && open() === "", JSON.stringify([firstTap, names(), inField()]));
      none(2);
      const swept = await inRequest(() => sweepNotes(USER, { max: 3 }));
      check("no Field yet: the sweep files the notes too, both under one General", swept.filed === 2 && names() === "General" && inField() === "General,General", JSON.stringify([swept, names(), inField()]));
      none();
      const box = await inRequest(() => saveIdeaCards(boxed("the first card")));
      check("no Field yet: the box behind + and /add save the first card, and say General", box.status === "done" && box.place?.fieldName === "General" && names() === "General" && db.ideas.length === 1, JSON.stringify([box, names()]));
      none();
      const form = await inRequest(() => submitIdea(typed("the first idea")));
      check("no Field yet: the step by step form and the phone (submitIdea) save it too", form.status === "created" && form.fieldName === "General" && form.routedField?.basis === "GENERAL" && form.routedField.fieldId === "made0" && names() === "General" && inField() === "General", JSON.stringify([form, names()]));

      none();
      const looked = await inRequest(() => previewIdea({ content: typed("only looking").content }));
      check("Check first writes nothing: it names General and leaves it unmade", !("status" in looked) && looked.fieldName === "General" && looked.fieldId === null && looked.action === "CREATE_NEW_NODE" && names() === "" && db.ideas.length === 0, JSON.stringify(looked));
      none(1);
      down = ["embed"];
      const cut = [await inRequest(() => submitIdea(typed("no signal at all"))), await inRequest(() => makeCardFromNote("note0"))];
      check("refused, nothing is left behind: with the embedding service down no empty General is made, and the note stays", eq(cut, [EMBED_FAILED, { ok: false, error: "The card wasn't made. Your note is still here. Try again in a minute." }]) && names() === "" && open() === "note0", JSON.stringify([cut, names()]));
      none();
      const blankCard = await inRequest(() => saveIdeaCards({ collectionLabel: "BOOK", cards: [] }));
      const lostTopic = await inRequest(() => saveIdeaCards({ ...boxed("a lost topic"), domainId: "gone" }));
      const lostField = await inRequest(() => saveIdeaCards({ ...boxed("a lost field"), fieldId: "gone" }));
      check(
        "… nor by a save with no card, a Topic that is gone or a Field that is gone",
        [blankCard, lostTopic, lostField].map((r) => r.status === "error" && r.message).join("|") === "There is no card to save.|That Topic is gone. Choose another one.|That Field is gone. Choose another one." && names() === "" && db.ideas.length === 0,
        JSON.stringify([blankCard, lostTopic, lostField, names()])
      );

      none();
      const pair = await Promise.all(["one of two", "two of two"].map((w) => inRequest(() => saveIdeaCards(boxed(w)))));
      check("two first saves at once share one General", pair.every((r) => r.status === "done") && names() === "General" && inField() === "General,General", JSON.stringify([pair, names()]));
      world(0);
      db.fields = [{ id: "g", name: "general", level: 0, createdAt: OLD, attributes: [] }];
      goals = ["g"];
      const reuse = await inRequest(() => saveIdeaCards(boxed("the same name")));
      check("a Field already called general, however it is written, is used and not made again", reuse.status === "done" && reuse.place?.fieldId === "g" && names() === "general", JSON.stringify([reuse, names()]));

      // A goal's Field holds the goal's subject: being the only one there is doesn't make it the place for a stray card.
      world(0);
      goals = ["f1"];
      const stray = await inRequest(() => saveIdeaCards(boxed("the price of tea")));
      check("the only Field is a goal's: an unrelated card goes to General", stray.status === "done" && stray.place?.fieldName === "General" && names() === "Finance,General", JSON.stringify([stray, names()]));
      world(0);
      goals = [];
      yearGoals = ["f1"];
      const ofYear = await inRequest(() => saveIdeaCards(boxed("the price of salt")));
      check("…and the same when it is a goal of the year's", ofYear.status === "done" && ofYear.place?.fieldName === "General" && names() === "Finance,General", JSON.stringify([ofYear, names()]));
      yearGoals = "down";
      world(0);
      const own = await inRequest(() => saveIdeaCards(boxed("the price of milk")));
      check("the only Field is your own: the card goes there, and no General is made", own.status === "done" && own.place?.fieldName === "Finance" && names() === "Finance", JSON.stringify([own, names()]));
      world(0);
      goals = "down";
      const blind = await inRequest(() => saveIdeaCards(boxed("the price of rice")));
      check("the goals can't be read: the card still saves, where it would have gone before", blind.status === "done" && blind.place?.fieldName === "Finance" && names() === "Finance", JSON.stringify([blind, names()]));
      world(0);
      db.fields.push({ id: "f2", name: "Cooking", level: 0, createdAt: new Date(), attributes: [] });
      goals = ["f1"];
      near = [{ fieldId: "f1", similarity: 0.9 }];
      const close = await inRequest(() => fieldForCard(USER, [1, 0], "a card close to what the goal holds"));
      near = [{ fieldId: "f1", similarity: 0.1 }];
      const far = await inRequest(() => fieldForCard(USER, [1, 0], "zzz qqq"));
      check("two Fields: a card close to the goal's own cards goes to the goal; one that fits nothing does not", close.fieldId === "f1" && close.basis === "SEMANTIC" && eq([far.fieldId, far.fieldName, far.basis], [null, "General", "GENERAL"]) && names() === "Finance,Cooking", JSON.stringify([close, far]));

      // "Learn guitar" and "Spanish" hold no word the inference knows, so their compositions resemble most texts.
      const named = (id: string, name: string) => {
        const { composition } = inferComposition({ text: name });
        return { id, name, level: 0, createdAt: OLD, attributes: ATTRIBUTES.map((attribute) => ({ attribute, weight: composition[attribute] })) };
      };
      const placed = async (fields: Row[], mine: string[], similarity: number) => {
        world(0);
        db.fields = fields;
        goals = mine;
        near = [{ fieldId: fields[0].id, similarity }];
        const c = await inRequest(() => fieldForCard(USER, [1, 0], "The French Revolution began in 1789"));
        return `${c.fieldName} ${c.basis}`;
      };
      const [guitar, spanish, general] = [named("gu", "Learn guitar"), named("sp", "Spanish"), named("ge", "General")];
      const unlike = [await placed([guitar, spanish], ["gu", "sp"], 0.5), await placed([guitar, general], ["gu"], 0.5), await placed([guitar, spanish], [], 0.5)];
      check("a goal's Field is never chosen by its name's shape: with goals' Fields alone, or beside General, a stray card goes to General", unlike[0] === "General GENERAL" && unlike[1].startsWith("General ") && unlike[2] === "Learn guitar ATTRIBUTE", JSON.stringify(unlike));
      const lone = [await placed([guitar], ["gu"], 0.93), await placed([guitar], ["gu"], 0.5), await placed([guitar], [], 0.5)];
      check("the only Field is a goal's: a card close to one it holds goes there, where the copy is found; another goes to General", eq(lone, ["Learn guitar SEMANTIC", "General GENERAL", "Learn guitar ONLY"]), JSON.stringify(lone));

      world(0);
      goals = ["f1"];
      goalsAt = new Date();
      const older = await inRequest(() => saveIdeaCards(boxed("the price of salt")));
      check("a goal set on a Field you already had leaves it yours: a stray card still goes there", older.status === "done" && older.place?.fieldName === "Finance" && names() === "Finance", JSON.stringify([older, names()]));

      none();
      fieldWrite = new Error("Can't reach database server");
      const thrown = await inRequest(() => saveIdeaCards(boxed("no database")).then((r) => r.status, () => "thrown"));
      check("a General that can't be written is a failed save, never a card in no Field", thrown === "thrown" && db.ideas.length === 0 && names() === "", thrown);
    }

    world(1, { levelsDown: true });
    const tap3 = await inRequest(() => makeCardFromNote("note0"));
    check("real filing: the levels failing after the card is written → the card, never 'not made'", eq(tap3, { ok: true, value: { kind: "card", ideaId: "note0", cards: 1 } }) && db.ideas.length === 1 && open() === "", JSON.stringify(tap3));
    levelsDown = false;
    await quiet(async () => {
      for (const run of later) await run();
    });
    check("real filing: … its ledger row is written with it, and its attribution still runs", later.length >= 1 && db.events.some((e) => e.source === "IDEA_CREATE" && e.sourceId === "note0"), `${later.length} later, ${db.events.length} rows`);

    world(0, { down: ["synth"], levelsDown: true });
    const typed = await inRequest(() => submitIdea({ content: { type: "SHORT", question: "Why start early?", answer: "Interest compounds" }, collectionLabel: "BOOK" }));
    check("real filing: a card typed on /add is still filed with its question's writer down, and with the levels failing", typed.status === "created" && db.ideas.length === 1 && db.ideas[0].question === "Why start early?" && db.ideas[0].title == null, JSON.stringify(typed.status));
    const linked = await inRequest(() => linkIdea({ content: { type: "SHORT", question: "And why not wait?", answer: "Less time to grow" }, collectionLabel: "BOOK", existingIdeaId: db.ideas[0].id as string }));
    check("real filing: a linked card is answered as made when the levels fail after it", "ideaId" in linked && db.ideas.length === 2, JSON.stringify(linked));

    // The first card of an empty account is told with the save, its row written with the card. Level 1 takes two cards and
    // one of them remembered, or a third card (2027-01-01: a new card adds a set 2 XP, not half of its points).
    world(0);
    const firstCard = { collectionLabel: "BOOK" as const, cards: [{ id: "first-card", content: { type: "SHORT", question: "What compounds?", answer: "Interest" } as IdeaContent }] };
    const first = await inRequest(() => saveIdeaCards(firstCard));
    const paid = db.events.filter((e) => e.source === "IDEA_CREATE").map((e) => [e.dedupeKey, e.sink]);
    check(
      "first card: the answer says the XP it added, whatever its points, before anything left for later has run",
      first.status === "done" && first.xp === CARD_XP.write && first.points !== first.xp && eq(db.events[0]?.receipt, { v: "card-pay/1", levelXp: CARD_XP.write }) && first.celebrations.length === 0 && eq(paid, [["idea:first-card", "DOMAIN"]]),
      JSON.stringify({ first, paid })
    );
    const resent = await inRequest(() => saveIdeaCards(firstCard));
    check("first card: … sent again, it adds nothing", resent.status === "done" && resent.xp === 0 && resent.celebrations.length === 0 && db.events.length === 1, JSON.stringify(resent));
    const undone = await inRequest(() => undoNewCard("first-card"));
    check("undo of a new card: it is put away, and its row and its Topic's points go with it", undone.ok && db.ideas[0].isArchived === true && db.ideas[0].yieldPoints === 0 && db.events.length === 0 && Number(db.domains.find((d) => d.id === db.ideas[0].domainId)?.totalPoints) === 0, JSON.stringify({ undone, ideas: db.ideas, domains: db.domains }));
    Object.assign(db.domains[0], { totalPoints: 30 });
    const undoneAgain = await inRequest(() => undoNewCard("first-card"));
    Object.assign(db.ideas[0], { isArchived: false, createdAt: OLD });
    const late = await inRequest(() => undoNewCard("first-card"));
    check("undo of a new card: a second tap takes nothing more, and an old card is not undone", undoneAgain.ok && db.domains[0].totalPoints === 30 && !late.ok && db.ideas[0].isArchived === false && !(await inRequest(() => undoNewCard("no-such"))).ok, JSON.stringify({ undoneAgain, late }));
    world(0);
    const typedFirst = await inRequest(() => submitIdea({ content: { type: "SHORT", question: "Why start early?", answer: "Interest compounds" }, collectionLabel: "BOOK" }));
    check("first card: typed step by step, the same", typedFirst.status === "created" && typedFirst.xp === CARD_XP.write && typedFirst.celebrations.length === 0 && db.events.length === 1, JSON.stringify(typedFirst));
    const cardOf = (id: string, content: IdeaContent) => ({ id, content });
    const nth = (n: number) => cardOf(`many-${n}`, { type: "SHORT", question: `What is fact number ${n}?`, answer: `Answer ${n}` });
    const save = (...cards: { id: string; content: IdeaContent }[]) => inRequest(() => saveIdeaCards({ collectionLabel: "BOOK", cards }));
    const twoMore = await save(nth(1), nth(2));
    check("first cards: the third brings Level 1, told with the save", twoMore.status === "done" && twoMore.xp === 2 * CARD_XP.write && twoMore.celebrations.some((e) => e.kind === "level-up" && e.facts.title === "Level 1"), JSON.stringify(twoMore));
    const shapes: IdeaContent[] = [
      { type: "SHORT", question: "What compounds?", answer: "Interest" },
      { type: "FORMULA", question: "Force?", answer: "m*a" },
      { type: "MULTI", options: ["Rates rise, bonds fall", "Rates rise, bonds rise"], correct: "Rates rise, bonds fall" },
      { type: "CLOZE", text: "Rates up, {{bonds}} down" },
      { type: "LIST", prompt: "Two primary colours?", items: ["red", "blue"] },
      { type: "ORDER", prompt: "The order of planets?", items: ["Mercury", "Venus"] },
      { type: "NUMERIC", prompt: "How tall is Everest?", value: 8849, tolerance: 0, unit: "m" },
    ];
    const added2: unknown[] = [];
    for (const shape of shapes) {
      world(0);
      const r = await save(cardOf("one-shape", shape));
      added2.push(r.status === "done" ? r.xp : r);
    }
    check("new cards: every kind adds the same 2", added2.every((x) => x === CARD_XP.write), JSON.stringify(added2));
    world(0);
    const dozen = await save(...Array.from({ length: 12 }, (_, i) => nth(i)));
    const over12 = await save(nth(12));
    check("new cards: twelve in a day add 20, not 24, and one more adds nothing and says so", dozen.status === "done" && dozen.xp === CARD_XP.writeDayMax && over12.status === "done" && over12.xp === 0 && db.events.length === 13, JSON.stringify({ dozen: dozen.status === "done" && dozen.xp, over12: over12.status === "done" && over12.xp, rows: db.events.length }));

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
    world(0);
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
      ...["compound interest", "Bayes rule", "effect of compound interest", "interest compounds every month", "ways and means", "Compound interest."].map((w) => [w, { kind: "words" }] as const),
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
    const said = (text: string) => {
      const n = cardsOfNote(text);
      return n.kind === "wait" ? n.why : [...n.cards.map((x) => (x.content.type === "SHORT" ? `${x.content.question} = ${displayShortAnswer(x.content.answer)}` : x.content.type === "CLOZE" ? x.content.text : x.content.type)), ...n.left.map((l) => `+ ${l}`)];
    };
    const SPLITS: [string, string | string[]][] = [
      ["compound interest", "answer"],
      ...["Bayes rule", "cash flow", "discounted cash flow", "effective interest rate", "supply and demand curve", "hedge fund", "limit order book"].map((w): [string, string] => [w, "answer"]),
      ["rates up, bonds down", ["Rates up, {{bonds}} down"]],
      ["Bond basics\nPrices fall when rates rise.", ["Bond basics: Prices {{fall}} when rates rise."]],
      ["osmosis", "short"],
      ["why do bonds fall?", "question"],
      ["https://example.com/x", "link"],
      ["interest compounds every month", ["Interest compounds every {{month}}"]],
      ["index funds beat most active managers", ["Index funds beat most {{active managers}}"]],
      ["Bond prices fall because new bonds pay more. https://a.b/c", ["Why do bond prices fall? = New bonds pay more", "+ https://a.b/c"]],
      ["Capital of France :: Paris\nCapital of Japan :: Tokyo", ["Capital of France = Paris", "Capital of Japan = Tokyo"]],
      // The user's own question keeps all of its answer.
      ["Why do bonds fall? Because rates rise.\nNew ones pay more.", ["Why do bonds fall? = Because rates rise.\nNew ones pay more."]],
      // A question nobody has answered yet: the note stays whole, on one card.
      ["Light bends in glass. It is slower there. Why is that?", ["Finish the thought: “Light bends in glass. It…” = Light bends in glass. It is slower there. Why is that?"]],
      // The second line carries the first one on, so the answer is all of it.
      ["P(A|B) is the chance of A\nonce B is known", ["What is P(A|B)? = The chance of A once B is known"]],
    ];
    SPLITS.push(
      // Lines that start with a small word are facts of their own.
      ["to eat = ăn\nto drink = uống", ["To eat = {{ăn}}", "To drink = {{uống}}"]],
      ["when rates rise bonds fall\nwhen rates fall bonds rise", ["When rates rise {{bonds fall}}", "When rates fall {{bonds rise}}"]],
      ["should i sell gold when the fed cuts", "question"],
      ["why is the sky blue", "question"],
      ["how does the fed set rates", "question"],
      ["is it worth paying down the mortgage early", "question"],
      ["interest rates forecast", "answer"],
      ["stock returns data", "answer"],
      ["Insulin lowers blood sugar.\n\nInsulin lowers blood sugar", ["Insulin lowers {{blood sugar}}."]],
      ["Steps to restart the router:\n1. unplug it\n2. wait 30 seconds\n3. plug it back in", ["ORDER"]]
    );
    SPLITS.push(
      // A question typed without its mark, answered on the next line or after a dash.
      ["how many bones in the body\n206", ["NUMERIC"]],
      ["whats a derivative\nthe slope at one point", ["Whats a derivative? = The slope at one point"]],
      ["can you take ibuprofen with paracetamol\nyes they work in different ways", ["Can you take ibuprofen with paracetamol? = Yes they work in different ways"]],
      ["what is alpha - return above the market", ["What is alpha? = Return above the market"]],
      // A condition and what to do are one rule; a dose keeps its warning.
      ["if a patient is on nitrates\nnever give sildenafil", ["If a patient is on nitrates, never give {{sildenafil}}"]],
      ["if vix is over 40\nbuy in thirds", ["If vix is over {{40}}, buy in thirds"]],
      // Orders and sayings are no questions.
      ["do i need a visa for japan", "question"],
      ["have i paid the tax", "question"],
      ["the first is in Africa and the second is not", ["The first is in {{Africa}} and the second is not"]],
      // Quoted whole, or by its blank.
      ['"the obstacle is the way"', ['"the obstacle is the {{way}}"']]
    );
    for (const [text, want] of SPLITS) check(`cards: ${JSON.stringify(text.slice(0, 60))}`, eq(said(text), want), JSON.stringify(said(text)));
    const all = (t: string) => JSON.stringify(said(t));
    check("cards: a statement that opens like a question is no question", ["what a trade needs is a stop", "do not add to losers in a downtrend", "what is important is consistency over years"].every((t) => cardsOfNote(t).kind === "cards"), ["what a trade needs is a stop", "do not add to losers in a downtrend", "what is important is consistency over years"].map(all).join());
    check("cards: a quotation of two sentences stays whole", cardsOfNote('Seneca: "Luck is what happens when preparation meets opportunity. It is not chance."').kind === "cards" && !all('Seneca: "Luck is what happens when preparation meets opportunity. It is not chance."').includes("Seneca is not"));
    check("cards: what someone said, a verdict and the noun 'mean' are not asked as a name or a verb", !/What is Seneca/.test(all("Seneca: we suffer more in imagination than in reality")) && !/What is FALSE/i.test(all("FALSE: the great wall is visible from space")) && !/What do/.test(all("regression to the mean is common in sports") + all("geometric mean is lower than arithmetic mean")), all("Seneca: we suffer more in imagination than in reality") + all("FALSE: the great wall is visible from space") + all("regression to the mean is common in sports"));
    check("cards: a sentence about the one before it brings it along", ["Warfarin thins the blood. Vitamin K reverses it.", "The ECB hiked in 2011. That was a mistake.", "Alexander died in 323 BC. His generals split the empire."].every((t) => String((said(t) as string[])[1]).startsWith(t.split(". ")[0])), ["Warfarin thins the blood. Vitamin K reverses it.", "The ECB hiked in 2011. That was a mistake.", "Alexander died in 323 BC. His generals split the empire."].map(all).join());
    check("cards: a password or a command keeps its small letter", /hunter22/.test(all("wifi password: hunter22")) && !/Npm/.test(all("npm run build && npm start")) && !/String/.test(all("type for text in ts: string")), all("wifi password: hunter22") + all("npm run build && npm start"));
    check("cards: orders and sayings that open like a question are cards", ["have a stop loss on every trade", "do the math before the trade", "how much you save matters more than what you earn", "who controls the past controls the future", "how you do anything is how you do everything"].every((t) => cardsOfNote(t).kind === "cards"), ["have a stop loss on every trade", "do the math before the trade", "how much you save matters more than what you earn", "who controls the past controls the future", "how you do anything is how you do everything"].map(all).join());
    const alone = (t: string) => { const r = cardsOfNote(t); return r.kind === "cards" && r.cards.length === 1 && JSON.stringify(r.cards[0].content).includes(t.split("\n")[1]); };
    check("cards: a warning under a dose, and orders under one condition, are never asked without it", alone("tramadol 50mg\ndo not mix with ssris") && alone("clopidogrel 75mg once a day\nstop 5 days before surgery") && alone("if a patient is on nitrates\nnever give sildenafil\nnever give tadalafil"), all("tramadol 50mg\ndo not mix with ssris") + all("if a patient is on nitrates\nnever give sildenafil\nnever give tadalafil"));
    const whole = (t: string) => { const r = cardsOfNote(t); return r.kind === "cards" && r.cards.length === 1 && t.split("\n").every((l) => JSON.stringify(r.cards[0].content).includes(l)); };
    const HANG = ["never average down\nif vix is over 40\nbuy in thirds", "keep stops tight\nwhen vix is low\ngive trades more room", "bonds fall\nwhen rates rise\ngold is a hedge", "do not buy stocks\nuntil the fed stops raising rates", "take aspirin daily\nunless you have a stomach ulcer or bleeding", "if earnings miss and guidance is cut\nsell the whole position", "if vix is over 40,\nbuy in thirds", "if vix is over 40 then\nbuy in thirds"];
    check("cards: a condition is never cut from its rule, nor joined to the wrong one", HANG.every(whole), HANG.filter((t) => !whole(t)).map(all).join());
    const FIGURES = ["tournament scoring\n1 point for a draw\n2 points for a win away\n3 points for a win", "pancakes\n1 egg\n2 cups flour\n3 spoons sugar", "sleep loss\n1 hour lost costs 10 points\n2 hours lost costs 25 points\n3 hours lost costs 40 points", "bun cha for 4\n1 kg pork\n2 packs noodles\n3 limes"];
    check("cards: counts are not step numbers", FIGURES.every((t) => { const r = cardsOfNote(t); return r.kind === "cards" && [1, 2, 3].every((n) => new RegExp(`(?<!\\d)${n}(?!\\d)`).test(JSON.stringify([r.cards.map((x) => x.content), r.left]))); }), FIGURES.map(all).join());
    const OPEN = ["who was us president 1861 - 1865", "what is the 60 - 40 portfolio", "what is the difference between npv - irr", "what is the best way to learn a language\nwithout living there", "why do i feel tired\neven when i sleep 8 hours", "can i eat eggs every day\nwith high cholesterol", "should i take the job\nor stay one more year"];
    check("cards: a question that goes on over a dash or a line has no answer yet", OPEN.every((t) => said(t) === "question"), OPEN.map(all).join());
    check("cards: 'the first' of three is shown after all three, once", /Stocks are risky\. Bonds are safer\. Cash is safest\. The first/.test(all("stocks are risky. bonds are safer. cash is safest. the first was up 20% last year.")) && !/Specificity rules in\. Sensitivity/.test(all("sensitivity rules out. specificity rules in. the first is for screening. the former is high in d dimer.")), all("stocks are risky. bonds are safer. cash is safest. the first was up 20% last year.") + all("sensitivity rules out. specificity rules in. the first is for screening. the former is high in d dimer."));
    check("cards: two conditions with an order each are two rules", (said("when rates rise\nbonds fall\nwhen rates fall\nbonds rise") as string[]).length === 2 && all("when rates rise\nbonds fall\nwhen rates fall\nbonds rise").includes("When rates fall"), all("when rates rise\nbonds fall\nwhen rates fall\nbonds rise"));
    check("cards: 'the former' and 'the first' bring both things along, or nothing", /TCP is reliable\. UDP is fast\. The former/.test(all("TCP is reliable. UDP is fast. The former is used for web pages.")) && !/^\["The Amazon/.test(JSON.stringify((said("The Nile is 6650 km long. The Amazon is 6400 km long. The first is in Africa.") as string[]).slice(2))), all("TCP is reliable. UDP is fast. The former is used for web pages.") + all("The Nile is 6650 km long. The Amazon is 6400 km long. The first is in Africa."));
    check("cards: a question that ends in a quotation keeps its answer", /Julius caesar/.test(all('who said "veni vidi vici?" julius caesar')) && /Test ideas early/.test(all('what is meant by "fail fast?" test ideas early and drop bad ones')), all('who said "veni vidi vici?" julius caesar') + all('what is meant by "fail fast?" test ideas early and drop bad ones'));
    check("cards: lines without full stops get one before the next is put after them", /lowers glucose\. Glucagon/.test(all("- Insulin lowers glucose\n- Glucagon raises it")) && /Bonds fall\. That is called/.test(all("rates rise\nbonds fall\nthat is called duration risk")) && /thins the blood\. Vitamin K/i.test(all("Warfarin thins the blood; vitamin K reverses it").replace(/[{}]/g, "")), all("- Insulin lowers glucose\n- Glucagon raises it") + all("rates rise\nbonds fall\nthat is called duration risk") + all("Warfarin thins the blood; vitamin K reverses it"));
    check("cards: a sentence that names its own subject stands alone, and 'his works' stay a list", /What were the first two presidents/.test(all("The constitution was ratified in 1788.\nThe first two presidents were Washington and Adams.")) && /LIST/.test(all("Bach was a composer. His works include the Brandenburg Concertos, the Mass in B minor and the Goldberg Variations.")) && !/ferritin\. Memories/.test(all("Iron is stored as ferritin.\nMemories fade unless you review them.")), all("Bach was a composer. His works include the Brandenburg Concertos, the Mass in B minor and the Goldberg Variations."));
    check("cards: definitions that open with never, if or you are still definitions; what a speaker said is not", ["Abstinence: never drinking alcohol", "Overfitting: if a model memorises the training data", "Myth: a traditional story explaining a natural event"].every((t) => /What is/.test(all(t))) && !/What (?:is|are)|Define/.test(all("feynman: what i cannot create i do not understand") + all("soros: its not whether youre right or wrong") + all("dr huberman: get sunlight within an hour of waking")), ["Abstinence: never drinking alcohol", "Overfitting: if a model memorises the training data", "Myth: a traditional story explaining a natural event", "feynman: what i cannot create i do not understand", "soros: its not whether youre right or wrong", "dr huberman: get sunlight within an hour of waking"].map(all).join());
    check("cards: 'mean' after a plural is the verb", ["Two red cards in a row mean suspension.", "More people mean more demand."].every((t) => /What do .* mean\?/.test(all(t))), all("Two red cards in a row mean suspension.") + all("More people mean more demand."));
    check("cards: steps numbered without a stop are steps", /ORDER/.test(all("steps to reset the router\n1 unplug it\n2 wait 30 seconds\n3 plug it back in")) && !/\{\{1\}\}/.test(all("1 boil water\n2 add salt\n3 add pasta")), all("steps to reset the router\n1 unplug it\n2 wait 30 seconds\n3 plug it back in") + all("1 boil water\n2 add salt\n3 add pasta"));
    check("cards: words quoted mid-sentence don't end it", !JSON.stringify(said('he asked "why?" and then left the room')).includes("And then left"), JSON.stringify(said('he asked "why?" and then left the room')));
    const flat = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const LINES = ["The heart has four chambers.", "interest compounds every month", "Osmosis", "why does gold shine?", "https://a.b/c", "Speed = distance / time", "What is a bond? A loan you can sell.", "Zinc :: a metal", "- first mix\n- then bake\n- then cool", "# Cells", "It lowers blood sugar.", "compound interest", "and the rest of it", "Water boils at 100 °C (at sea level)."];
    let seed = 7;
    const lost: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const note = Array.from({ length: 1 + (i % 4) }, () => LINES[(seed = (seed * 48271) % 2147483647) % LINES.length]).join(i % 3 ? "\n" : " ");
      const n = cardsOfNote(note);
      if (n.kind === "wait") continue;
      const kept = new Set(flat([...n.left, ...n.cards.flatMap((x) => [x.source, JSON.stringify(x.content)])].join(" ")));
      if (n.cards.some((x) => !x.source.trim()) || flat(note).some((w) => !kept.has(w))) lost.push(note);
    }
    check("cards: in 3,000 mixed notes no word is lost, on a card or kept beside it", lost.length === 0, JSON.stringify(lost.slice(0, 3)));
    const src = read("src/lib/note-split.ts") + read("src/lib/note-card.ts") + read("src/lib/idea-split.ts");
    check("cards: the rules reach no model and no network", !/gemini|fetch\(|use server/i.test(src.replace(/\/\*[\s\S]*?\*\//g, "")));
  }
  check(
    "state line: what happens to a note next, both ways of the switch",
    noteStateLine("interest compounds every single month", true) === "Becomes a card by itself" &&
      noteStateLine("compound interest", true) === "Becomes a card, or asks you for the answer" &&
      noteStateLine("interest compounds every month", false) === "Kept. Make a card when you like" &&
      noteStateLine("why do bonds fall?", true) === "Open question · needs your answer" &&
      noteStateLine("https://a.b/c", true) === "A link · kept, not reviewed" &&
      noteStateLine("osmosis", true) === "Kept, not reviewed"
  );
  check("switch: notes file themselves (the user's yes, 2026-12-27), 15 minutes after they are written", NOTE_FILING_LIVE === true && NOTE_SETTLE_MS === 15 * 60_000);

  // ── Filing one note (runIdeaFiling) ────────────────────────────────────
  /**
   * The flow in miniature: the note is a row first (the fake table), then
   * filing runs. The trace shows anything is saved only after the row is
   * read back, and never for a note that waits.
   */
  const AT = new Date("2026-12-20T01:00:00Z");
  type Sent = Parameters<FilingDeps["save"]>[0];
  async function file(table: Map<string, OpenNote>, id: string, save: () => Promise<unknown>, already: NoteFiling | null = null) {
    const trace: string[] = [];
    const seen: Sent[] = [];
    const deps: FilingDeps = {
      loadDraft: async (d) => {
        trace.push("load");
        return table.get(d) ?? null;
      },
      filedAs: async () => already,
      save: async (input) => {
        trace.push("save");
        seen.push(input);
        return (await save()) as Awaited<ReturnType<FilingDeps["save"]>>;
      },
      log: () => {},
    };
    return { outcome: await runIdeaFiling(deps, id), trace, seen };
  }
  const table = new Map<string, OpenNote>();
  const put = (id: string, raw: string) => table.set(id, { ...noteOf(raw), createdAt: AT });
  put("own", "idea: Why do bonds fall? :: Rates rise");
  put("said", "idea: P(A|B) grows\nwhy is that?");
  put("many", "idea: The heart has four chambers. Veins return blood to the heart.");
  put("ask", "idea: Why do bonds fall?");
  put("link", "idea: https://example.com/x");
  put("tiny", "idea: osmosis");
  put("few", "idea: compound interest");
  const HEAVY = ["I'm sad about dad", "I feel tired of my job", "I feel awful\nI don't know what to do", "I feel fine but I can't stop crying", "i want to die", "I took all my pills last night", "toi muon chet", "Why am I still alive? :: I don't know"];
  HEAVY.forEach((t, i) => put(`heavy${i}`, `idea: ${t}`));
  const wrote = (...cards: object[]) => async () => ({ status: "done", cards, points: 1, focus: null, place: null });
  const made = wrote({ id: "own", status: "saved", ideaId: "own" });
  {
    const r = await file(table, "own", made);
    check("filing: the note is read back before anything is saved", eq(r.trace, ["load", "save"]), r.trace.join(" → "));
    check("filing: saved → a card", eq(r.outcome, { status: "card", ideaId: "own", cards: 1 }));
    check(
      "filing: the user's own question and answer, under the note's id, its date and words carried",
      eq(r.seen, [{ cards: [{ id: "own", content: { type: "SHORT", question: "Why do bonds fall?", answer: "Rates rise", caseSensitive: false } }], draftId: "own", topic: null, collectionLabel: "BOOK", note: { createdAt: AT, sources: ["Why do bonds fall? :: Rates rise"], cues: [false], left: [] } }]),
      JSON.stringify(r.seen)
    );
    const s = await file(table, "said", made);
    const whole = s.seen[0].cards[0].content as Extract<IdeaContent, { type: "SHORT" }>;
    check("filing: a note the rules can't place keeps the user's exact words on its back, bars and line breaks included, and says its question is a cue", displayShortAnswer(whole.answer) === "P(A|B) grows\nwhy is that?" && eq(s.seen[0].note?.sources, ["P(A|B) grows\nwhy is that?"]) && eq(s.seen[0].note?.cues, [true]), JSON.stringify(s.seen));
    for (const [id, why] of [["ask", "question"], ["link", "link"], ["tiny", "short"], ["few", "answer"]] as const) {
      const w = await file(table, id, made);
      check(`filing: a bare ${why === "short" ? "word" : why === "answer" ? "subject" : why} waits and nothing is saved`, eq(w.outcome, { status: "waiting", why }) && eq(w.trace, ["load"]));
    }
    const heavy = await Promise.all(HEAVY.map((_, i) => file(table, `heavy${i}`, made)));
    check("filing: a feeling, or a line that asks for people to talk to, waits and is sent nowhere", heavy.every((w) => eq(w.outcome, { status: "waiting", why: "short" }) && eq(w.trace, ["load"])), JSON.stringify(heavy.map((w) => w.trace)));
    check("filing: ...it is no card, asks for no answer, and says only that it is kept", HEAVY.every((t) => planNote(t).kind === "wait" && cardsOfNote(t).kind === "wait" && noteStateLine(t, true) === "Kept, not reviewed"), HEAVY.map((t) => noteStateLine(t, true)).join(" | "));
    check("filing: ...and a fact about feelings or a topic is still a card", ["Anger is a secondary emotion", "Chronic stress raises cortisol", "Suicide rates peak in spring", "Apoptosis is planned cell death"].every((t) => cardsOfNote(t).kind === "cards"));
    const many = await file(table, "many", wrote({ id: "many", status: "owned", ideaId: "other" }, { id: "many-1", status: "saved", ideaId: "many" }));
    check("filing: several cards take ids from the note's, so sending it again finds them; one saved is a card", eq(many.seen[0].cards.map((x) => x.id), ["many", "many-1"]) && eq(many.outcome, { status: "card", ideaId: "many", cards: 1 }), JSON.stringify(many));
    const merged = await file(table, "own", wrote({ id: "own", status: "owned", ideaId: "other" }));
    check("filing: all of it on a card already → attached to that one", eq(merged.outcome, { status: "attached", ideaId: "other" }));
    const none = await file(table, "own", wrote({ id: "own", status: "invalid", message: "x" }));
    check("filing: nothing saved → an error, and the note stays", none.outcome.status === "error");
    const err = await file(table, "own", async () => EMBED_FAILED);
    check("filing: the embedding error comes back as itself (the note stays)", eq(err.outcome, EMBED_FAILED));
    const threw = await file(table, "own", async () => {
      throw new Error("Create a Field before adding ideas");
    });
    check("filing: a thrown save → an error, never a throw", eq(threw.outcome, { status: "error", message: "Create a Field before adding ideas" }));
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
    check("filing: no open note → nothing saved", eq(gone.outcome, NOTE_GONE) && eq(gone.trace, ["load"]));
    const twice = await file(table, "nope", made, { status: "card", ideaId: "nope" });
    check("filing: a second tap finds the first one's card, and saves nothing", eq(twice.outcome, { status: "card", ideaId: "nope" }) && eq(twice.trace, ["load"]));
    const raced = await file(table, "own", async () => NOTE_GONE, { status: "attached", ideaId: "other" });
    check("filing: another tab finished first → its result, not an error", eq(raced.outcome, { status: "attached", ideaId: "other" }));
    const down = await runIdeaFiling(
      { loadDraft: async () => Promise.reject(new Error("db down")), filedAs: async () => null, save: async () => ({ status: "done" }) as never, log: () => {} },
      "own"
    );
    check("filing: a failed read → an error, nothing saved", eq(down, { status: "error", message: "db down" }));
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
    check("sweep: the first failed embedding stops it", eq(await sweep({ a: card("a"), b: EMBED_FAILED, c: card("c") }, 10), { filed: 1, attached: 0, stopped: true, tried: "ab" }));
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
      core.indexOf("embedOrError(") > 0 && core.indexOf("embedOrError(") < core.indexOf("mergeIntoNode(") && core.indexOf("embedOrError(") < core.indexOf("prisma.$transaction(") && /if \(!Array\.isArray\(embedded\)\) return embedded;/.test(core)
    );
    check("ideas.ts: submitIdea applies the draft rule by outcome", /if \(filingArchivesDraft\(res\.status\)\) await archiveIdeaDraft\(userId, input\.draftId\);/.test(actions));
    check(
      "ideas.ts: the archive is the draftId rule (this user's open IDEA_DRAFT only), then life and activity",
      /where: \{ id, userId, kind: "IDEA_DRAFT", archivedAt: null \}/.test(actions) && /data: \{ archivedAt: new Date\(\) \}/.test(actions) && /invalidate\("life", "activity"\)/.test(actions)
    );
    check("ideas.ts: linked and enriched archive the draft too", /await archiveIdeaDraft\(userId, input\.draftId\);\n\n  return \{\n    ideaId: idea\.id,/.test(actions) && /if \(res\.status === "enriched"\) await archiveIdeaDraft/.test(actions));
    check(
      "ideas.ts: an idea, its embedding, its Domain's points and its ledger row are written together or not at all",
      /const idea = await tx\.idea\.create\(\{ data \}\);[\s\S]{0,300}await tx\.\$executeRaw`UPDATE "Idea" SET embedding[\s\S]{0,200}await tx\.domain\.update\([\s\S]{0,200}await recordIdeasCreated\(tx, userId, /.test(actions) && (actions.match(/writeIdea\(tx, userId, data, embedding, yieldPoints\)/g) ?? []).length === 2 && !/prisma\.idea\.create\(/.test(actions)
    );
    const saves = actions.slice(actions.indexOf("async function saveIdeaCardsCore"), actions.indexOf("export interface PreviewIdeaInput"));
    check(
      "ideas.ts: a note is claimed in the transaction that writes its cards or attaches it, and nothing is written without it, so it is filed once",
      /const claimed = noteId !== null && \(await claimNote\(tx, userId, noteId\)\);\n\s+if \(note && !claimed\) return null;[\s\S]*createManyAndReturn/.test(saves) && /if \(!\(await claimNote\(tx, userId, noteId\)\)\) return false;\n\s+await attach\(tx, \[\{ id: noteId,/.test(saves) && (actions.match(/if \(noteId && \(await claimNote\(tx, userId, noteId\)\)\) data\.id = noteId;/g) ?? []).length === 2
    );
    check("ideas.ts: saving cards, a note's too, reaches no language model", !/synthesize|nameNewDomain|createNoveltyDomain|refillNodeDataLater|generateContent|generateDistractors|analyzeCandidate|submitIdea/.test(saves.replace(/\/\*[\s\S]*?\*\//g, "")));
    check("ideas.ts: a repeat that says nothing new is attached, any other close match is linked", /new Set<Relation>\(\["IDENTICAL", "REWORDED", "COVERED", "REFORMATTED"\]\)/.test(actions) && /ATTACHES\.has\(seen\.verdict\.relation\) && saysAlready\(c\.words, m\.questionType, m\.question, m\.answer\)\) held\.add\(c\.id\)/.test(saves) && /!note \|\| held\.has\(c\.id\)/.test(saves));
    check("ideas.ts: a note filed on a later day keeps no day", /const sameDay = !note \|\| dayKeyOf\(note\.createdAt\) === dayKeyOf\(now\);/.test(saves) && /recordIdeasCreated\(tx, userId, [^\n]*, now, sameDay\)/.test(saves));
    check("ideas.ts: a merge keeps any different wording, before it returns", core.indexOf("await keepMergedWording(") > 0 && core.indexOf("await keepMergedWording(") < core.indexOf("await mergeIntoNode("));
    check("ideas.ts: a linked idea is scored for difficulty too", (actions.match(/difficulty: estimateDifficulty\(questionType, question, answer\)\.score/g) ?? []).length === 3);
    const filing = read("src/lib/idea-filing.ts");
    check("idea-filing.ts: the sweep does nothing while the switch is off, and takes only settled notes", /if \(!NOTE_FILING_LIVE \|\| sweeping \|\|/.test(filing) && /createdAt: settled, updatedAt: settled/.test(filing));
    check("idea-filing.ts: never \"use server\", and no static import of the database client", !/^["']use server["']/m.test(filing) && !/^import[^;]*from "\.\/prisma"/m.test(filing));
    const form = read("src/components/AddIdeaForm.tsx");
    const split = read("src/components/SplitIdea.tsx");
    const reward = read("src/components/card-reward.ts");
    check(
      "/add: both ways of saving play the moments and say the XP, and words that ask for people are answered with neither",
      /playBrought\(res, people\)/.test(split) && /saved\.brought/.test(split) && /playBrought\(brought, brought\.quiet\)/.test(form) && (form.match(/celebrations: res\.celebrations, quiet: heavy/g) ?? []).length === 2 && /if \(quiet\) return;\n\s+presentAll\(b\.celebrations\);\n\s+playSmall\(b\.celebrations\);/.test(reward)
    );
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
