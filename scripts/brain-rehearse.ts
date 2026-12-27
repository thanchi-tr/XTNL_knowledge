/**
 * The second brain end to end on a real Postgres: notes filed, reviews sent twice, the nightly job. LOCAL ONLY: it
 * refuses any database but the throwaway copy "brain" in the rehearsal container, and the model is a stand-in, so it
 * costs nothing. Not part of the check suites (they need no database).
 *
 *   node --import tsx scripts/brain-rehearse.ts
 */
import { AsyncLocalStorage } from "node:async_hooks";

// Next reads it from the global when its request store loads.
(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "stand-in";
process.env.CRON_SECRET = "rehearsal-only";

/** Words hashed into a unit vector: texts that share words sit close, so the vector search has something real to find. */
function vectorOf(text: string): number[] {
  const v = new Array<number>(1536).fill(0);
  for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
    let h = 7;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    v[h % 1536] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
let modelDown = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
  const to = String(url instanceof Request ? url.url : url);
  if (!/googleapis\.com/.test(to)) return realFetch(url, init);
  if (modelDown) return Response.json({ error: { code: 400, message: "down", status: "UNAVAILABLE" } }, { status: 400 });
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (/embed/i.test(to)) return Response.json({ embeddings: (body.requests ?? [body]).map((r: { content?: { parts?: { text: string }[] } }) => ({ values: vectorOf(r.content?.parts?.map((p) => p.text).join(" ") ?? "") })) });
  const text = /responseSchema/i.test(String(init?.body)) ? JSON.stringify({ title: "Rehearsal card", corePremise: "x", atomicPrompt: "What does this note say?", tags: ["rehearsal"] }) : "Rehearsal Topic";
  return Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] } }] });
};

let bad = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | ${JSON.stringify(got)}`}`);
};

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (name !== "brain") throw new Error("not the throwaway database");
  const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external");
  const { sweepNotes, fileNote, repairEmbeddings } = await import("../src/lib/idea-filing");
  const { submitIdea } = await import("../src/app/actions/ideas");
  const { reviewCard, loadBacks } = await import("../src/app/actions/review");
  const { undoCaptureCore } = await import("../src/lib/tasks");
  const { searchElsewhere } = await import("../src/app/actions/brain");
  const { GET } = await import("../src/app/api/cron/degrade/route");
  const { normTitleOf } = await import("../src/lib/life-lexicon");
  const { getCurrentUserId } = await import("../src/lib/user");
  const userId = getCurrentUserId();

  let later: (() => unknown)[] = [];
  const inRequest = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const store = { afterContext: { after: (cb: () => unknown) => later.push(cb) }, incrementalCache: undefined, route: "/", pendingRevalidatedTags: [] };
    const out = await workAsyncStorage.run(store as unknown as Parameters<typeof workAsyncStorage.run>[0], fn);
    const jobs = later;
    later = [];
    for (const j of jobs) await workAsyncStorage.run(store as unknown as Parameters<typeof workAsyncStorage.run>[0], async () => j());
    return out;
  };
  const tag = Date.now().toString().replace(/\d/g, (c) => "abcdefghij"[Number(c)]); // letters: a note's normTitle drops digits
  const old = new Date(Date.now() - 3_600_000);
  // A real note's row is the pattern: it carries every column the capture sheet writes.
  const sample = await prisma.taskTemplate.findFirstOrThrow({ where: { userId, kind: "IDEA_DRAFT" } });
  const { id: _id, captureKey: _key, ...columns } = sample as Record<string, unknown>;
  const note = async (line: string) =>
    (await prisma.taskTemplate.create({ data: { ...Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== null)), title: line.slice(0, 200), normTitle: normTitleOf(line), rawText: `idea: ${line}`, archivedAt: null, createdAt: old, updatedAt: old } as never })).id;
  const card = (id: string) => prisma.idea.findUnique({ where: { id }, include: { enrichments: true } });

  // The notes other test runs left would come first.
  await prisma.taskTemplate.updateMany({ where: { userId, kind: "IDEA_DRAFT", archivedAt: null }, data: { archivedAt: new Date() } });
  for (let i = 0; i < 12 && (await repairEmbeddings(10)) > 0; i++);
  const [{ n: bare }] = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Idea" WHERE embedding IS NULL AND "isArchived" = false`;
  check("every card gets its embedding back (raw vector UPDATE)", bare === 0, bare);

  // ── Notes ──
  const n1 = await note(`zebra${tag} quokka${tag} migrate north when the river${tag} floods`);
  const q1 = await note(`why do zebras${tag} migrate?`);
  const swept = await inRequest(() => sweepNotes(userId, { max: 3 }));
  const c1 = await card(n1);
  const t1 = await prisma.taskTemplate.findUnique({ where: { id: n1 } });
  check("the sweep files a statement and leaves the question", swept.filed === 1 && c1?.question === "What does this note say?" && t1?.archivedAt != null && (await card(q1)) === null, { swept, c1 });
  const [{ d }] = await prisma.$queryRaw<{ d: number }[]>`SELECT vector_dims(embedding) AS d FROM "Idea" WHERE id = ${n1}`;
  check("its embedding is stored in the same write", d === 1536, d);
  check("one ledger row records it", (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: n1 } })) === 1);

  const n2 = await note(`walrus${tag} tusks${tag} help it climb onto ice${tag}`);
  const both = await Promise.all([inRequest(() => fileNote(userId, n2)), inRequest(() => fileNote(userId, n2))]);
  check("two tabs filing one note make one card, and both say so", both.every((r) => r.status === "card") && (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: n2 } })) === 1, both);

  const n3 = await note(`walrus${tag} tusks${tag} help it climb onto ice${tag}`);
  const again = await inRequest(() => fileNote(userId, n3));
  check("a repeat goes under the card it repeats", again.status === "attached" && (await card(n2))?.enrichments.length === 1, again);

  modelDown = true;
  const n4 = await note(`pelican${tag} pouch${tag} holds three times its belly${tag}`);
  const failed = await inRequest(() => sweepNotes(userId, { max: 3 }));
  modelDown = false;
  check("the model down: nothing written, the note is still open", failed.stopped && (await card(n4)) === null && (await prisma.taskTemplate.findUnique({ where: { id: n4 } }))?.archivedAt === null, failed);

  const made = await inRequest(() => submitIdea({ content: { type: "SHORT", question: `Why do zebras${tag} migrate?`, answer: `grass${tag} runs out` }, collectionLabel: "BOOK", draftId: q1 } as never));
  check("a question answered on /add becomes the note's own card", made.status === "created" && (await card(q1))?.answer.includes("grass") === true, made);
  const undo = await undoCaptureCore(userId, q1);
  check("Undo then says it is a card, never 'Removed'", !undo.ok && undo.code === "gone", undo);

  // ── Reviews ──
  const day = 86_400_000;
  const set = (id: string, over: object) => prisma.idea.update({ where: { id }, data: { level: 4, failedAttempts: 0, cycleMissed: false, cleanStreak: 0, ease: 1, lapseDay: null, dueDate: new Date(Date.now() - day), graceEndsAt: new Date(Date.now() + 5 * day), ...over } });
  await set(n1, {});
  const key = `k-${tag}-miss`;
  const twice = await Promise.all([1, 2].map(() => inRequest(() => reviewCard({ ideaId: n1, answerKey: key, self: "not-yet" }))));
  const afterMiss = await card(n1);
  check("one 'Not yet' sent twice at once is one strike", afterMiss?.failedAttempts === 1 && afterMiss.level === 4 && twice.filter((r) => r.ok).length === 1, { twice: twice.map((r) => (r.ok ? r.value.outcome.outcome : r)), f: afterMiss?.failedAttempts });
  await prisma.idea.update({ where: { id: n1 }, data: { dueDate: new Date(Date.now() - 1000), lapseDay: new Date(Date.now() - 2 * day) } });
  const resent = await inRequest(() => reviewCard({ ideaId: n1, answerKey: key, self: "not-yet" }));
  check("the same tap resent the next day changes nothing", !resent.ok && resent.code === "recorded" && resent.passed === false && (await card(n1))?.failedAttempts === 1, resent);

  await set(n2, {});
  const pass = await Promise.all([1, 2].map(() => inRequest(() => reviewCard({ ideaId: n2, answerKey: `k-${tag}-pass`, self: "got" }))));
  check("one 'Got it' sent twice at once rises once and pays once", (await card(n2))?.level === 5 && (await prisma.activityEvent.count({ where: { userId, source: "REVIEW", sourceId: n2 } })) === 1, pass.map((r) => (r.ok ? r.value.outcome : r)));
  const backs = await loadBacks([n1, n2, q1]);
  check("the answer sides load, each marked as from a note", backs.ok && backs.backs.length === 3 && backs.backs.every((b) => b.from.note), backs);

  // ── The nightly job after an outage ──
  await prisma.activityEvent.deleteMany({ where: { userId, dedupeKey: { startsWith: "nightly" } } });
  const late = { level: 6, dueDate: new Date(Date.now() - 60 * day), graceEndsAt: new Date(Date.now() - 40 * day) };
  await set(n1, late);
  const before = await prisma.idea.aggregate({ _sum: { level: true } });
  const run = () => inRequest(async () => (await GET(new Request("http://localhost/api/cron/degrade", { headers: { authorization: "Bearer rehearsal-only" } }) as never)) as Response);
  const r1 = await run();
  const b1 = await r1.json();
  const sum = await prisma.idea.aggregate({ _sum: { level: true } });
  check("the first night back takes no level from any card", r1.status === 200 && (await card(n1))?.level === 6 && sum._sum.level === before._sum.level, { status: r1.status, b1, before: before._sum.level, sum: sum._sum.level });
  const r2 = await run();
  check("a second run the same night changes nothing more", r2.status === 200 && (await card(n1))?.level === 6);
  const wrong = await inRequest(() => reviewCard({ ideaId: n1, answerKey: `k-${tag}-late`, self: "not-yet" }));
  check("a wrong answer on a card late only from the outage is a strike, not a level", wrong.ok && wrong.value.outcome.outcome === "strike" && (await card(n1))?.level === 6, wrong);
  const noAuth = (await GET(new Request("http://localhost/api/cron/degrade") as never)) as Response;
  check("the nightly job still refuses a caller without the secret", noAuth.status === 401, noAuth.status);

  const else_ = await inRequest(() => searchElsewhere("a"));
  check("the search of tasks, habits and places runs", else_ != null, else_);
  console.log("nightly answer:", JSON.stringify(b1).slice(0, 700));
  console.log(bad === 0 ? "\nall passed" : `\n${bad} FAILED`);
  await prisma.$disconnect();
  process.exit(bad ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
