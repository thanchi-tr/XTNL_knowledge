"use server";

/** The quotes' saves (quotes-server.ts does the work and never throws). No model, no points. */
import { refresh } from "next/cache";
import { logCheck, type LogCheckInput } from "./mind";
import { addQuoteCore, answerCheck, markQuoteCore, removeQuoteCore, type QuoteDeed, type QuoteResult } from "@/lib/quotes-server";
import type { CheckAnswer } from "@/lib/quotes";
import { getCurrentUserId } from "@/lib/user";

const shown = <T>(r: QuoteResult<T>, page: boolean): QuoteResult<T> => {
  if (r.ok && page) refresh();
  return r;
};

/** The daily check-up: the check-in saved (actions/mind.ts), and what comes back for it. The answer alone may be missing. */
export async function checkUp(input: LogCheckInput, opts?: { refresh?: boolean }): Promise<QuoteResult<{ id: string; answer: CheckAnswer | null }>> {
  const saved = await logCheck(input, opts);
  if (!saved.ok) return saved;
  const { valence, energy, stress, life = null, goal = null } = saved.value;
  return { ok: true, value: { id: saved.value.id, answer: await answerCheck(getCurrentUserId(), { valence, energy, stress, life, goal }) } };
}

/** `page`: the quotes page redraws itself with the answer; a check-up does not. */
export async function markQuote(key: string, deed: QuoteDeed, page = false): Promise<QuoteResult> {
  return shown(await markQuoteCore(getCurrentUserId(), key, deed), page === true);
}
export async function addQuote(id: string, input: { text: string; author: string; needs: string[] }): Promise<QuoteResult<{ key: string }>> {
  return shown(await addQuoteCore(getCurrentUserId(), id, input), true);
}
export async function removeQuote(key: string): Promise<QuoteResult> {
  return shown(await removeQuoteCore(getCurrentUserId(), key), true);
}
