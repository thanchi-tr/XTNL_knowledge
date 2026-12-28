/**
 * An idea split into cards and saved, end to end on a real Postgres. LOCAL ONLY: it refuses any database but the
 * throwaway copy "brain" in the rehearsal container. Embeddings are a stand-in, and any call to a language model is
 * counted: the save must make none. Not part of the check suites (they need no database).
 *
 *   node --import tsx scripts/split-rehearse.ts
 */
import { AsyncLocalStorage } from "node:async_hooks";

(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage = AsyncLocalStorage;
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "stand-in";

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
let embedCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
  const to = String(url instanceof Request ? url.url : url);
  if (!/googleapis\.com/.test(to)) return realFetch(url, init);
  const body = JSON.parse(String(init?.body ?? "{}"));
  if (!/embed/i.test(to)) {
    modelCalls++;
    return Response.json({ error: { code: 400, message: "no model here", status: "FAILED" } }, { status: 400 });
  }
  embedCalls++;
  if (modelDown) return Response.json({ error: { code: 400, message: "down", status: "UNAVAILABLE" } }, { status: 400 });
  return Response.json({ embeddings: (body.requests ?? [body]).map((r: { content?: { parts?: { text: string }[] } }) => ({ values: vectorOf(r.content?.parts?.map((p) => p.text).join(" ") ?? "") })) });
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
  const { saveIdeaCards } = await import("../src/app/actions/ideas");
  const { savedState, splitIdea } = await import("../src/lib/idea-split");
  const { contentOfAddState } = await import("../src/lib/idea-edit");
  const { getCurrentUserId } = await import("../src/lib/user");
  const userId = getCurrentUserId();

  let later: (() => unknown)[] = [];
  const inRequest = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const store = { afterContext: { after: (cb: () => unknown) => later.push(cb) }, incrementalCache: undefined, route: "/", pendingRevalidatedTags: [] };
    const run = <R,>(f: () => Promise<R>) => workAsyncStorage.run(store as unknown as Parameters<typeof workAsyncStorage.run>[0], f) as Promise<R>;
    const out = await run(fn);
    const jobs = later;
    later = [];
    for (const j of jobs) await run(async () => j());
    return out;
  };
  const tag = Date.now().toString().replace(/\d/g, (c) => "abcdefghij"[Number(c)]);
  let seq = 0;
  const cardsOf = (text: string) => splitIdea(text).cards.map((c) => ({ id: `split-${tag}-${seq++}`, content: contentOfAddState(savedState(c))! }));
  const field = await prisma.field.create({ data: { name: `Split ${tag}`, level: 0 } });
  const save = (input: Parameters<typeof saveIdeaCards>[0]) => inRequest(() => saveIdeaCards(input));
  const base = { fieldId: field.id, collectionLabel: "BOOK" as const };

  const text = `Zorblax${tag}\nZorblax${tag} is made in the pancreas${tag}. The capital of Quand${tag} is Brimmel${tag}. Water${tag} boils at 100 °C. The three parts of a flurn${tag} are root${tag}, stem${tag} and leaf${tag}.`;
  const cards = cardsOf(text);
  const first = await save({ ...base, cards, topic: `Zorblax ${tag}` });
  const ids = cards.map((c) => c.id);
  const rows = await prisma.idea.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: "asc" }, include: { domain: true } });
  check("four sentences become four cards, saved under the ids the browser gave", first.status === "done" && cards.length === 4 && first.cards.every((c) => c.status === "saved") && rows.length === 4, first);
  check("each in the format that fits it, in the order written", rows.map((r) => r.questionType).join() === "CLOZE,SHORT,CLOZE,LIST" && rows.map((r) => r.id).join() === ids.join(), rows.map((r) => [r.id, r.questionType]));
  check("one Topic for the set, named by the text", first.status === "done" && first.place?.made === true && new Set(rows.map((r) => r.domainId)).size === 1 && rows[0].domain.name === `Zorblax ${tag}`, first);
  check("every card has a 2 to 4 word label and an attribute", rows.every((r) => { const n = (r.title ?? "").split(" ").length; return n >= 2 && n <= 4; }) && rows.every((r) => r.attribute !== null), rows.map((r) => [r.title, r.attribute]));
  const [{ n: embedded }] = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Idea" WHERE id = ANY(${ids}) AND vector_dims(embedding) = 1536`;
  check("every card has its embedding", embedded === 4, embedded);
  const total = rows.reduce((n, r) => n + r.yieldPoints, 0);
  check("the Topic holds exactly the points said", first.status === "done" && Math.abs(first.points - total) < 1e-6 && Math.abs(rows[0].domain.totalPoints - total) < 1e-6 && total > 0, { first, total });
  check("one ledger row per card", (await prisma.activityEvent.count({ where: { userId, source: "IDEA_CREATE", sourceId: { in: ids } } })) === 4);

  const pointsNow = async () => (await prisma.domain.findUniqueOrThrow({ where: { id: rows[0].domainId } })).totalPoints;
  const again = await save({ ...base, cards, topic: `Zorblax ${tag}` });
  check("sent again after a lost reply: the same answer, nothing twice", again.status === "done" && again.cards.every((c) => c.status === "saved") && Math.abs((await pointsNow()) - total) < 1e-6 && (await prisma.idea.count({ where: { domainId: rows[0].domainId } })) === 4, again);

  const repeat = cardsOf(text).slice(0, 2);
  const owned = await save({ ...base, cards: repeat });
  check("cards you have are not written, and say which card", owned.status === "done" && owned.cards.every((c) => c.status === "owned" && ids.includes(c.ideaId) && c.label.length > 0) && owned.place === null, owned);
  const anyway = await save({ ...base, cards: [{ ...repeat[0], anyway: true }] });
  const linked = await prisma.idea.findUnique({ where: { id: repeat[0].id } });
  check("saved anyway: beside its match and linked to it", anyway.status === "done" && anyway.cards[0].status === "saved" && linked?.linkedIdeaIds.join() === ids[0] && linked.domainId === rows[0].domainId, { anyway, linked });

  const twin = cardsOf(`Flumes${tag} carry gravel${tag} downhill. Marmots${tag} whistle at eagles${tag}.`);
  const both = await Promise.all([save({ ...base, cards: twin, topic: `Twin ${tag}` }), save({ ...base, cards: twin, topic: `Twin ${tag}` })]);
  const twinRows = await prisma.idea.findMany({ where: { id: { in: twin.map((c) => c.id) } } });
  const twinDomain = await prisma.domain.findUniqueOrThrow({ where: { id: twinRows[0].domainId } });
  check("the same save twice at once leaves one Topic of that name, not an empty one beside it", (await prisma.domain.count({ where: { fieldId: field.id, name: `Twin ${tag}` } })) === 1);
  const partly = await save({ ...base, cards: [...twin, { ...repeat[1], id: `split-${tag}-again` }], topic: `Twin ${tag}` });
  check("a retry with some saved and the rest owned still says the points and the place", partly.status === "done" && partly.points > 0 && partly.place?.domainId === twinDomain.id && partly.cards.map((c) => c.status).join() === "saved,saved,owned", partly);
  check("the same save twice at once writes and pays once", both.every((r) => r.status === "done" && r.cards.every((c) => c.status === "saved")) && twinRows.length === 2 && Math.abs(twinDomain.totalPoints - twinRows.reduce((n, r) => n + r.yieldPoints, 0)) < 1e-6, { both, total: twinDomain.totalPoints });

  const other = await save({ ...base, cards: [{ id: ids[0], content: { type: "SHORT", question: `What is a gorp${tag}?`, answer: `A snack${tag}` } }] });
  check("an id another card holds never overwrites it", other.status === "done" && other.cards[0].status === "saved" && other.cards[0].ideaId !== ids[0] && (await prisma.idea.findUnique({ where: { id: ids[0] } }))?.question === rows[0].question, other);

  const mixed = await save({ ...base, cards: [{ id: `split-${tag}-bad`, content: { type: "SHORT", question: "What?", answer: "" } }, ...cardsOf(`Yaks${tag} graze on lichen${tag}.`)] });
  check("a card that can't be saved is said, and the rest are", mixed.status === "done" && mixed.cards[0].status === "invalid" && mixed.cards[1].status === "saved", mixed);
  const gone = await save({ ...base, domainId: "nowhere", cards: cardsOf(`Otters${tag} hold hands${tag}.`) });
  check("a Topic that is gone is an answer, not a crash", gone.status === "error", gone);
  check("nothing to save is an answer too", (await save({ ...base, cards: [] })).status === "error" && (await save(null as never)).status === "error");

  // A note opened on /add.
  const sample = await prisma.taskTemplate.findFirstOrThrow({ where: { userId, kind: "IDEA_DRAFT" } });
  const { id: _id, captureKey: _key, ...columns } = sample as Record<string, unknown>;
  void _id; void _key;
  const note = await prisma.taskTemplate.create({ data: { ...Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== null)), title: `Puffins${tag}`, normTitle: `puffins ${tag}`, rawText: "idea: x", archivedAt: null } as never });
  const [p1, p2] = cardsOf(`Puffins${tag} nest in burrows${tag}. Puffins${tag} shed their beaks${tag}.`);
  const filed = await save({ ...base, draftId: note.id, cards: [{ ...p1, id: note.id }, p2] });
  check("a note's first card is the note, and the note leaves the Inbox", filed.status === "done" && filed.cards.every((c) => c.status === "saved") && (await prisma.idea.findUnique({ where: { id: note.id } })) !== null && (await prisma.taskTemplate.findUnique({ where: { id: note.id } }))?.archivedAt != null, filed);

  const note2 = await prisma.taskTemplate.create({ data: { ...Object.fromEntries(Object.entries(columns).filter(([, v]) => v !== null)), title: `Terns${tag}`, normTitle: `terns ${tag}`, rawText: "idea: y", archivedAt: null } as never });
  const set2 = [{ ...repeat[0], id: note2.id }, ...cardsOf(`Terns${tag} fly to antarctica${tag}.`)];
  const filed2 = await save({ ...base, draftId: note2.id, cards: set2 });
  const again2 = await save({ ...base, draftId: note2.id, cards: set2 });
  check("a note whose first card is a repeat still becomes a card, so Undo finds it", filed2.status === "done" && filed2.cards.map((c) => c.status).join() === "owned,saved" && (await prisma.idea.findUnique({ where: { id: note2.id } }))?.question.includes(`Terns${tag}`) === true, filed2);
  check("and sent again it is the same card", again2.status === "done" && again2.cards.map((c) => c.status).join() === "owned,saved" && (await prisma.idea.count({ where: { question: { contains: `Terns${tag}` } } })) === 1, again2);

  // A card that says something else than the one you have.
  await save({ ...base, cards: [{ id: `split-${tag}-tall`, content: { type: "SHORT", question: `How tall is Mount Quim${tag}?`, answer: "8848 metres" } }] });
  const conflict = await save({ ...base, cards: [{ id: `split-${tag}-tall2`, content: { type: "SHORT", question: `How tall is Mount Quim${tag}?`, answer: "8849 metres" } }] });
  check("a different answer to a question you have is said to differ, with your answer", conflict.status === "done" && conflict.cards[0].status === "owned" && conflict.cards[0].relation === "CONFLICT" && conflict.cards[0].answer === "8848 metres", conflict);

  // "50%" is a name, not a pattern.
  await prisma.domain.create({ data: { name: `50 ${tag} budget`, fieldId: field.id, level: 0 } });
  const percent = await save({ ...base, cards: cardsOf(`Skinks${tag} shed tails${tag}.`), topic: `50% ${tag}%` });
  check("a % in a subject is not a wildcard", percent.status === "done" && percent.place?.domainName !== `50 ${tag} budget`, percent);
  check("no Topic was left empty but the one made here", (await prisma.domain.count({ where: { fieldId: field.id, ideas: { none: {} } } })) === 1);

  // The embedding service down.
  modelDown = true;
  const down = cardsOf(`Quolls${tag} hunt at dusk${tag}. Numbats${tag} eat termites${tag}.`);
  const kept = await save({ ...base, cards: down, topic: `Night ${tag}` });
  const repeatDown = await save({ ...base, cards: [{ ...cardsOf(`Quolls${tag} hunt at dusk${tag}`)[0] }] });
  const routed = await save({ collectionLabel: "BOOK", cards: cardsOf(`Bilbies${tag} dig spirals${tag}.`), topic: `Bilby ${tag}` });
  modelDown = false;
  check("embeddings down: the cards are saved all the same", kept.status === "done" && kept.cards.every((c) => c.status === "saved") && (await prisma.idea.count({ where: { id: { in: down.map((c) => c.id) } } })) === 2, kept);
  check("an exact repeat is still caught, full stop or not", repeatDown.status === "done" && repeatDown.cards[0].status === "owned", repeatDown);
  check("with no Field chosen the words choose one", routed.status === "done" && routed.place !== null, routed);
  const { repairEmbeddings } = await import("../src/lib/idea-filing");
  for (let i = 0; i < 5 && (await repairEmbeddings(20)) > 0; i++);
  const [{ n: healed }] = await prisma.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM "Idea" WHERE id = ANY(${down.map((c) => c.id)}) AND embedding IS NOT NULL`;
  check("their embeddings are filled in later", healed === 2, healed);

  // Twenty at once.
  const many = Array.from({ length: 22 }, (_, i) => ({ id: `split-${tag}-many-${i}`, content: { type: "SHORT" as const, question: `What does gadget${i}x${tag} do${i}${tag}?`, answer: `job${i}${tag}` } }));
  const t0 = Date.now();
  const lots = await save({ ...base, cards: many, topic: `Many ${tag}` });
  check("twenty cards go in one save, and no more than twenty", lots.status === "done" && lots.cards.length === 20 && lots.cards.every((c) => c.status === "saved"), lots);
  console.log(`     twenty cards took ${Date.now() - t0} ms, ${embedCalls} embedding calls in all`);
  check("NO language model was called", modelCalls === 0, modelCalls);

  console.log(bad ? `\n${bad} FAILED` : "\nall passed");
  await prisma.$disconnect();
  process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
