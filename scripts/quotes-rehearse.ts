/**
 * The daily check-up end to end on a real Postgres. LOCAL ONLY: it refuses any database but the throwaway copy "brain"
 * in the rehearsal container, works as its own made-up user, and takes away what it made. No model.
 *
 *   npx tsx scripts/quotes-rehearse.ts
 */
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";
import { randomUUID } from "node:crypto";

let bad = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (name !== "brain") throw new Error("not the throwaway database");
  const M = await import("../src/lib/mind-server");
  const S = await import("../src/lib/quotes-server");
  const { invalidate } = await import("../src/lib/cache");
  const U = `rehearse-${randomUUID()}`;
  const ON = { launchDay: "2026-01-01" };
  const now = new Date();
  const log = (over: object, at = now) => M.logCheckCore(U, { at: at.toISOString(), valence: 1, energy: 1, trigger: "self", via: "today", clientId: randomUUID(), ...over }, now, ON);
  const answer = async (over: object) => S.answerCheck(U, { valence: 1, energy: 1, stress: null, life: null, goal: null, ...over }, now);
  const row = (key: string) => prisma.quote.findUnique({ where: { userId_key: { userId: U, key } } });
  try {
    const clientId = randomUUID();
    const a = await log({ clientId, stress: 1, life: 2, goal: 0 });
    eq("saved with life and goal", a.ok && [a.value.life, a.value.goal, a.value.replay], [2, 0, false]);
    const again = await log({ clientId, stress: 1, life: 2, goal: 0 });
    eq("sent again: the same row", [again.ok && again.value.replay, await prisma.moodCheck.count({ where: { userId: U } })], [true, 1]);
    const changed = await log({ clientId, stress: 1, life: 4, goal: null });
    eq("sent again with another answer: the one row changes", changed.ok && [changed.value.life, changed.value.goal, await prisma.moodCheck.count({ where: { userId: U } })], [4, null, 1]);
    const direct = await prisma.$executeRaw`UPDATE "MoodCheck" SET "life" = 5 WHERE "userId" = ${U}`.then(() => "taken", () => "refused");
    eq("the database itself refuses a fifth step up", direct, "refused");

    const one = await answer({ goal: 0 });
    if (one?.kind !== "quotes") throw new Error("no quotes");
    const top = one.quotes[0];
    eq("stuck: a quote for being stuck, and it counts as shown", [top.when, (await row(top.key))?.seenAt?.getTime() === now.getTime()], ["For when you're stuck", true]);
    const two = await answer({ goal: 0 });
    eq("the next check-up opens on another", two?.kind === "quotes" && two.quotes[0].key !== top.key, true);
    eq("kept, then let go", [await S.markQuoteCore(U, top.key, "keep"), (await row(top.key))?.kept, await S.markQuoteCore(U, top.key, "unkeep"), (await row(top.key))?.kept], [{ ok: true, value: null }, true, { ok: true, value: null }, false]);
    await S.markQuoteCore(U, top.key, "hide");
    eq("hidden: marked so, and never offered", [(await S.loadQuotes(U)).find((q) => q.key === top.key)?.hidden, await answer({ goal: 0 }).then((x) => x?.kind === "quotes" && x.quotes.some((q) => q.key === top.key))], [true, false]);
    await S.markQuoteCore(U, top.key, "show");
    eq("shown again", (await S.loadQuotes(U)).find((q) => q.key === top.key)?.hidden, false);
    eq("an unknown quote or deed is refused", [(await S.markQuoteCore(U, "b:nobody-1", "keep")).ok, (await S.markQuoteCore(U, top.key, "explode")).ok], [false, false]);

    const id = randomUUID();
    const add = () => S.addQuoteCore(U, id, { text: "“Rehearsal line.”", author: "— Me", needs: ["persist"] });
    const added = await add();
    await add();
    eq("one of the user's own, added twice by a retry, is there once", [added.ok, await prisma.quote.count({ where: { userId: U, key: { startsWith: "own:" } } })], [true, 1]);
    const own = await answer({ goal: 0 });
    eq("…and comes up in its moment, never yet shown", own?.kind === "quotes" && own.quotes.some((q) => q.own && q.text === "Rehearsal line." && q.author === "Me"), true);
    eq("another user can't remove or see it", [(await S.removeQuoteCore("someone-else", `own:${id}`)).ok, (await S.loadQuotes("someone-else")).some((q) => q.own), (await S.loadQuotes(U)).some((q) => q.own)], [true, false, true]);
    await S.removeQuoteCore(U, `own:${id}`);
    eq("removed", (await S.loadQuotes(U)).some((q) => q.own), false);

    for (let i = 0; i < 6; i++) await log({ valence: -4, energy: -3, stress: 4, life: 0 }, new Date(now.getTime() - i * 86_400_000));
    invalidate("mind");
    const view = await M.loadMindView(U, now, ON);
    eq("six very low days: Mind's own rule calls it heavy", view.low.show, true);
    if ((await M.loadMindView(U, now)).live) {
      eq("…and people to talk to come in place of a quote", await answer({ valence: -4, stress: 4, life: 0 }), { kind: "support" });
      await M.dismissLowCore(U, now);
      eq("…hidden for the week, a quiet quote comes back, never a push", await answer({ valence: -4, energy: -3, stress: 4, life: 0, goal: 4 }).then((x) => x?.kind === "quotes" && x.quotes.every((q) => ["For a tense moment", "For a low or tired day", "For a hard stretch"].includes(q.when))), true);
    }
    eq("nothing was paid for any of it", await Promise.all([prisma.activityEvent.count({ where: { userId: U } }), prisma.masteryLedgerEntry.count({ where: { userId: U } })]), [0, 0]);
  } finally {
    await prisma.moodCheck.deleteMany({ where: { userId: U } });
    await prisma.quote.deleteMany({ where: { userId: U } });
    await prisma.mindPrefs.deleteMany({ where: { userId: U } });
    await prisma.$disconnect();
  }
  console.log(bad === 0 ? "\nall ok" : `\n${bad} failed`);
  process.exit(bad === 0 ? 0 : 1);
}
void main();
