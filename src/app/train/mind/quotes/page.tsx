import type { Metadata } from "next";
import "@/components/goals/goals.css";
import "@/components/quotes/quotes.css";
import { QuotesFailed, QuotesPage } from "@/components/quotes/QuotesPage";
import { todayKey } from "@/lib/life-day";
import { readQuotes } from "@/lib/quotes-server";
import { getCurrentUserId } from "@/lib/user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Quotes" };

export default async function MindQuotesPage() {
  const { quotes, failed } = await readQuotes(getCurrentUserId());
  const today = todayKey();
  return (
    <div className="page narrow">
      {/* A failed read says so: it must never look as if nothing was kept. */}
      {failed ? <QuotesFailed line={failed} /> : <QuotesPage quotes={quotes} today={today} />}
    </div>
  );
}
