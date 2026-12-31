/**
 * The user's quotes (quotes.ts has the rules, quotes-library.ts the app's own words): what they kept, hid, were shown or
 * added. Prisma reads and writes only; no model, no economy. A missing table reads as nothing kept, so a check-up still
 * gets its quote from the library.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { cached, invalidate } from "./cache";
import { QUOTES } from "./quotes-library";
import { OWN_PREFIX, OWN_QUOTES_MAX, answerOf, cleanQuote, quoteViews, type CheckAnswer, type CheckUp, type QuoteView } from "./quotes";
import { todayKey } from "./life-day";
import { needsPeople } from "./mind-support";
import { loadMindView } from "./mind-server";

export type QuoteResult<T = null> = { ok: true; value: T } | { ok: false; error: string };
export const QUOTES_NOT_READY = "Quotes need a one-time database update first.";
export const QUOTE_GONE = "That quote is no longer here.";
const SAVE_FAILED = "Couldn't save that. Try again.";

const isMissing = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && (err.code === "P2021" || err.code === "P2022");
/** A failure by its code alone: a quote's words stay out of the log. */
function failed(what: string, err: unknown): { ok: false; error: string } {
  if (isMissing(err)) return { ok: false, error: QUOTES_NOT_READY };
  console.error(`quotes: ${what} failed (${err instanceof Prisma.PrismaClientKnownRequestError ? err.code : err instanceof Error ? err.name : "unknown"}).`);
  return { ok: false, error: SAVE_FAILED };
}

/** Every quote with the user's marks. `failed`: theirs couldn't be read, so only the app's own are here. Never throws. */
export async function readQuotes(userId: string): Promise<{ quotes: QuoteView[]; failed: string | null }> {
  try {
    const quotes = await cached(`quotes:${userId}`, ["quotes"], async () =>
      quoteViews(QUOTES, await prisma.quote.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { key: true, text: true, author: true, needs: true, kept: true, hiddenAt: true, seenAt: true } }))
    );
    return { quotes, failed: null };
  } catch (err) {
    const { error } = failed("reading them", err);
    return { quotes: quoteViews(QUOTES, []), failed: error === QUOTES_NOT_READY ? error : "Couldn't load your quotes. Try again." };
  }
}
export const loadQuotes = async (userId: string): Promise<QuoteView[]> => (await readQuotes(userId)).quotes;

/**
 * What a check-up just logged gets back; the quote on top counts as shown. Null when nothing fits. Never throws. A word
 * or a tag of the user's own about wanting to die or self-harm (mind-support.ts) is answered with people, never a quote.
 */
export async function answerCheck(userId: string, check: CheckUp & { tags?: readonly string[] | null }, now = new Date()): Promise<CheckAnswer | null> {
  if ([check.word ?? "", ...(check.tags ?? [])].some((t) => needsPeople(t))) return { kind: "support" };
  const [all, view] = await Promise.all([loadQuotes(userId), loadMindView(userId, now)]);
  const answer = answerOf(all, check, todayKey(now), view.low.show, now);
  if (answer?.kind === "quotes") await markQuoteCore(userId, answer.quotes[0].key, "seen", now);
  return answer;
}

export type QuoteDeed = "seen" | "keep" | "unkeep" | "hide" | "show";
export const QUOTE_DEEDS: readonly QuoteDeed[] = ["seen", "keep", "unkeep", "hide", "show"];

/** Marks one quote. An own one is only ever seen: it is kept until it is removed. */
export async function markQuoteCore(userId: string, key: unknown, deed: unknown, now = new Date()): Promise<QuoteResult> {
  if (typeof key !== "string" || !(QUOTE_DEEDS as readonly unknown[]).includes(deed)) return { ok: false, error: QUOTE_GONE };
  const own = key.startsWith(OWN_PREFIX);
  if (own ? deed !== "seen" : !QUOTES.some((q) => q.key === key)) return { ok: false, error: QUOTE_GONE };
  const data = deed === "seen" ? { seenAt: now } : deed === "keep" ? { kept: true, hiddenAt: null } : deed === "unkeep" ? { kept: false } : deed === "hide" ? { hiddenAt: now, kept: false } : { hiddenAt: null };
  try {
    if (own) {
      const { count } = await prisma.quote.updateMany({ where: { userId, key }, data });
      if (count === 0) return { ok: false, error: QUOTE_GONE };
    } else await prisma.quote.upsert({ where: { userId_key: { userId, key } }, create: { userId, key, ...data }, update: data });
    invalidate("quotes");
    return { ok: true, value: null };
  } catch (err) {
    return failed("a mark", err);
  }
}

/** Adds one of the user's own. `id` is a UUID made once by the form, so a retry adds it once. */
export async function addQuoteCore(userId: string, id: unknown, raw: unknown): Promise<QuoteResult<{ key: string }>> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: SAVE_FAILED };
  const clean = cleanQuote(raw);
  if (!clean.ok) return clean;
  const key = `${OWN_PREFIX}${id.toLowerCase()}`;
  try {
    if ((await prisma.quote.count({ where: { userId, key: { startsWith: OWN_PREFIX, not: key } } })) >= OWN_QUOTES_MAX) return { ok: false, error: `You have ${OWN_QUOTES_MAX} of your own. Remove one first.` };
    await prisma.quote.upsert({ where: { userId_key: { userId, key } }, create: { userId, key, kept: true, ...clean.value }, update: clean.value });
    invalidate("quotes");
    return { ok: true, value: { key } };
  } catch (err) {
    return failed("adding one", err);
  }
}

/** Removes one of the user's own for good (the page asks first). */
export async function removeQuoteCore(userId: string, key: unknown): Promise<QuoteResult> {
  if (typeof key !== "string" || !key.startsWith(OWN_PREFIX)) return { ok: false, error: QUOTE_GONE };
  try {
    await prisma.quote.deleteMany({ where: { userId, key } });
    invalidate("quotes");
    return { ok: true, value: null };
  } catch (err) {
    return failed("removing one", err);
  }
}
