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
let modelCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
  const to = String(url instanceof Request ? url.url : url);
  if (!/googleapis\.com/.test(to)) return realFetch(url, init);
  if (modelDown) return Response.json({ error: { code: 400, message: "down", status: "UNAVAILABLE" } }, { status: 400 });
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (/embed/i.test(to)) return Response.json({ embeddings: (body.requests ?? [body]).map((r: { content?: { parts?: { text: string }[] } }) => ({ values: vectorOf(r.content?.parts?.map((p) => p.text).join(" ") ?? "") })) });
  modelCalls++;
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
  check("the sweep files a statement by the rules, for no language-model call, and leaves the question", swept.filed === 1 && modelCalls === 0 && c1?.questionType === "CLOZE" && c1.createdAt.getTime() === old.getTime() && t1?.archivedAt != null && (await card(q1)) === null, { swept, c1 });
  const [{ d }] = await prisma.$queryRaw<{ d: number }[]>`SELECT vector_dims(embedding) AS d FROM "Idea" WHERE id = ${n1}`;
  check("its embedding is stored in the same write", d === 1536, d);
  check("one ledger row records it", (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: n1 } })) === 1);

  const n2 = await note(`walrus${tag} tusks${tag} help it climb onto ice${tag}`);
  const both = await Promise.all([inRequest(() => fileNote(userId, n2)), inRequest(() => fileNote(userId, n2))]);
  check("two tabs filing one note make one card, and both say so", both.every((r) => r.status === "card") && (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: n2 } })) === 1, both);

  const n3 = await note(`walrus${tag} tusks${tag} help it climb onto ice${tag}`);
  const again = await inRequest(() => fileNote(userId, n3));
  check("a repeat goes under the card it repeats", again.status === "attached" && (await card(n2))?.enrichments.length === 1, again);

  const many = await note(`Narwhals${tag} grow a spiral tusk${tag}. Belugas${tag} sing under the ice${tag}. https://example.com/${tag}`);
  const three = await Promise.all([inRequest(() => fileNote(userId, many)), inRequest(() => fileNote(userId, many))]);
  const parts = await prisma.idea.findMany({ where: { id: { startsWith: many } }, include: { enrichments: true }, orderBy: { createdAt: "asc" } });
  check("two facts and a link, filed twice at once: two cards in one Topic, each paid once, the link kept under the first", three.every((r) => r.status === "card") && parts.map((p) => p.id).join() === `${many},${many}-1` && parts[0].domainId === parts[1].domainId && parts[0].enrichments.map((e) => e.payload).join() === `https://example.com/${tag}` && parts[1].enrichments.length === 0 && (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: { startsWith: many } } })) === 2, { three, parts: parts.map((p) => [p.id, p.question, p.enrichments.length]) });
  const half = await note(`Narwhals${tag} grow a spiral tusk${tag}. Puffins${tag} dig burrows${tag} with their beaks.`);
  const joined = await inRequest(() => fileNote(userId, half));
  const [firstNow, newOne] = [await card(many), await card(half)];
  check("half of a note is a card already: that half goes under it, the other half is the note's card", joined.status === "card" && newOne?.question.includes("Puffins") === true && firstNow?.enrichments.length === 2, { joined, q: newOne?.question, n: firstNow?.enrichments.length });
  const leftLobe = await note(`The left lobe${tag} of the walrus brain${tag} moves the right flipper${tag}`);
  await inRequest(() => fileNote(userId, leftLobe));
  const right = await note(`The right lobe${tag} of the walrus brain${tag} moves the left flipper${tag}`);
  const opposite = await inRequest(() => fileNote(userId, right));
  check("the opposite of a card is a card of its own, not a note under it", opposite.status === "card" && (await card(right)) !== null && (await card(leftLobe))?.enrichments.length === 0, opposite);
  // Dropped and undone from an old list after it was filed: open again, and nothing new to write.
  await prisma.taskTemplate.update({ where: { id: right }, data: { archivedAt: null } });
  const reopened = await inRequest(() => fileNote(userId, right));
  check("a filed note opened again is only cleared: no second card", (await prisma.taskTemplate.findUnique({ where: { id: right } }))?.archivedAt !== null && (await prisma.idea.count({ where: { id: { startsWith: right } } })) === 1, reopened);
  await prisma.taskTemplate.update({ where: { id: half }, data: { archivedAt: null } });
  await prisma.idea.update({ where: { id: half }, data: { question: `Something else${tag} [1]` } });
  const changed = await inRequest(() => fileNote(userId, half));
  check("… also when its card was reworded since", (await prisma.taskTemplate.findUnique({ where: { id: half } }))?.archivedAt !== null && (await card(half))?.question.startsWith("Something else") === true, changed);
  const bareName = await note(`gravity${tag} wells${tag}`);
  const waits = await inRequest(() => fileNote(userId, bareName));
  check("a name alone waits for its answer", waits.status === "waiting" && (await prisma.taskTemplate.findUnique({ where: { id: bareName } }))?.archivedAt === null, waits);
  await prisma.taskTemplate.update({ where: { id: bareName }, data: { archivedAt: new Date() } });
  const { editIdea } = await import("../src/app/actions/ideas");
  const edited = await inRequest(() => editIdea({ ideaId: half, content: { type: "SHORT", question: `What do puffins${tag} dig?`, answer: `Burrows${tag}` } } as never));
  check("editing such a card asks no language model and labels it again", edited.ok && modelCalls === 0 && Boolean((await card(half))?.title), { edited, modelCalls, title: (await card(half))?.title });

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

  // ── The forgetting curve: a miss, its retry, the rebuild, a late answer ──
  const { readReviewDay, loadRecallScore } = await import("../src/app/review/review-data");
  const { recordNightlyRun } = await import("../src/lib/nightly-runs");
  const { todayKey } = await import("../src/lib/life-day");
  const { lapsedJustNow } = await import("../src/lib/srs");
  const answer = async (id: string, self: "got" | "not-yet", extra: { at?: number } = {}) => inRequest(() => reviewCard({ ideaId: id, answerKey: `k-${tag}-${Math.random().toString(36).slice(2)}`, self, ...extra }));
  const daysLeft = async (id: string) => Math.round(((await card(id))!.dueDate.getTime() - Date.now()) / day);
  const kindOf = (r: Awaited<ReturnType<typeof answer>>) => (r.ok ? (r.value.outcome.outcome === "advanced" ? r.value.outcome.rise.kind : r.value.outcome.outcome) : r.code);
  await set(n2, { level: 12, graceEndsAt: new Date(Date.now() + 20 * day) });
  const dayBefore = await readReviewDay(userId, todayKey());
  const m1 = await answer(n2, "not-yet");
  const c0 = (await card(n2))!;
  check("L12 missed: due tomorrow, and it can be retried now", kindOf(m1) === "strike" && (await daysLeft(n2)) === 1 && c0.cycleMissed && lapsedJustNow(c0, new Date()));
  const m2 = await answer(n2, "got");
  check("its right retry: level held, back in 7 days, paid 0.3 of its price", kindOf(m2) === "relearned" && (await daysLeft(n2)) === 7 && m2.ok && m2.value.outcome.outcome === "advanced" && Math.abs(m2.value.outcome.pointsAwarded - m2.value.outcome.payout.base * m2.value.outcome.payout.yieldMultiplier * 0.3) < 1e-6, m2);
  const dayAfter = await readReviewDay(userId, todayKey());
  check("two answers on one card are one card of the quest", dayAfter.cardIds.has(n2) && dayAfter.reviews - dayBefore.reviews <= 1 && dayAfter.answers - dayBefore.answers === 2 && m2.ok && m2.value.quest.done === dayAfter.reviews, { dayBefore, dayAfter });
  check("answered again it is not due", kindOf(await answer(n2, "got")) === "not-due");
  await prisma.idea.update({ where: { id: n2 }, data: { dueDate: new Date() } });
  check("the next recall rebuilds: level held, about three weeks", kindOf(await answer(n2, "got")) === "recover" && Math.abs((await daysLeft(n2)) - 22) <= 1 && (await card(n2))!.level === 12, await card(n2));
  await set(n2, { level: 6, dueDate: new Date(Date.now() - 50 * day), graceEndsAt: new Date(Date.now() - 45 * day) });
  for (let d = 50; d >= 0; d--) await recordNightlyRun(userId, new Date(Date.now() - d * day));
  await run();
  const taken = (await card(n2))!.level;
  const lateGot = await answer(n2, "got");
  check("50 days late with the job running: levels go, a right answer brings them back, holds L6 and leaves it longer than its 18 days", taken < 6 && kindOf(lateGot) === "late" && (await card(n2))!.level === 6 && (await daysLeft(n2)) > 30 && lateGot.ok && lateGot.value.outcome.outcome === "advanced" && lateGot.value.outcome.pointsRefunded > 0, { taken, lateGot });
  await set(n2, { level: 4, dueDate: new Date(Date.now() - 3 * day) });
  const offline = await answer(n2, "got", { at: Date.now() - 2 * day });
  check("an answer sent two days later counts from when it was given", kindOf(offline) === "up" && (await card(n2))!.level === 5 && (await daysLeft(n2)) <= 18, await card(n2));
  const score = await loadRecallScore(userId, todayKey());
  check("today's recall counts first answers only", score.today.cards >= score.today.right && score.today.cards > 0, score);

  // ── Moving, renaming and merging ──
  const T = await import("../src/app/actions/taxonomy");
  const total = async () => (await prisma.domain.aggregate({ _sum: { totalPoints: true } }))._sum.totalPoints ?? 0;
  const home = (await card(n1))!.domainId;
  // Of the same Field: two Topics of different ones are never merged.
  const { fieldId } = await prisma.domain.findUniqueOrThrow({ where: { id: home } });
  const away = (await prisma.domain.findFirst({ where: { id: { not: home }, fieldId } })) ?? (await prisma.domain.create({ data: { name: `Elsewhere ${tag}`, fieldId } }));
  const t0 = await total();
  const mv = await inRequest(() => T.moveIdea(n1, away.id));
  check("moving an idea keeps its level and the points of both Topics together", mv.ok && (await card(n1))!.domainId === away.id && Math.abs((await total()) - t0) < 1e-6, mv);
  const dup = await inRequest(() => T.moveIdea(n1, "nope"));
  check("moving to a Topic that is gone changes nothing", !dup.ok && (await card(n1))!.domainId === away.id);
  // Two Topics of one Field that old goals both name.
  const pairs = await prisma.$queryRaw<{ a: string; b: string }[]>`
    SELECT x."id" AS a, y."id" AS b FROM "Domain" x JOIN "Domain" y ON x."fieldId" = y."fieldId" AND x."id" < y."id"
    WHERE EXISTS (SELECT 1 FROM "RoadmapTopic" t WHERE t."domainId" = x."id") AND EXISTS (SELECT 1 FROM "RoadmapTopic" t WHERE t."domainId" = y."id")
      AND EXISTS (SELECT 1 FROM "RoadmapReading" r WHERE position(x."id" IN r."measureKey") > 0) LIMIT 1`;
  const [from, into] = [pairs[0]?.a ?? home, pairs[0]?.b ?? away.id];
  const names = async (id: string) => {
    const tables = await prisma.$queryRaw<{ t: string }[]>`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'ActivityEvent'`;
    const out: Record<string, number> = {};
    for (const { t } of tables) {
      const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT COUNT(*)::int AS n FROM "${t}" x WHERE position($1 IN x::text) > 0`, id);
      if (n > 0) out[t] = n;
    }
    return out;
  };
  const named = await names(from);
  const ideasBefore = await prisma.idea.count();
  const p0 = await total();
  const mg = await inRequest(() => T.mergeDomains(from, into));
  const left = await names(from);
  // Both Topics read on one day: the kept one's reading stands and the old row stays, by design (repointRoadmaps).
  const [{ n: twins }] = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM "RoadmapReading" r WHERE position(${from} IN r."measureKey") > 0
      AND EXISTS (SELECT 1 FROM "RoadmapReading" k WHERE k."userId" = r."userId" AND k."day" = r."day" AND k."measureKey" = replace(r."measureKey", ${from}, ${into}))`;
  if (left.RoadmapReading === twins) delete left.RoadmapReading;
  check("merging two Topics: no idea lost, points together, the old one gone, nothing names it any more", mg.ok && (await prisma.idea.count()) === ideasBefore && Math.abs((await total()) - p0) < 1e-6 && (await prisma.domain.count({ where: { id: from } })) === 0 && Object.keys(left).length === 0, { mg, named, left });
  console.log("the merged Topic was named by:", JSON.stringify(named));
  const kept = await prisma.domain.findUniqueOrThrow({ where: { id: into }, select: { name: true, fieldId: true, field: { select: { name: true } } } });
  const rn = await inRequest(() => T.renameDomain(into, `Renamed ${tag}`));
  const rf = await inRequest(() => T.renameField(kept.fieldId, `Field ${tag}`));
  check("a Topic and a Field are renamed", rn.ok && rf.ok && (await prisma.domain.findUnique({ where: { id: into } }))?.name === `Renamed ${tag}`, { rn, rf });
  await inRequest(() => T.renameDomain(into, kept.name));
  await inRequest(() => T.renameField(kept.fieldId, kept.field.name));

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
