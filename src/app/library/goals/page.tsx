import type { Metadata } from "next";
import "@/components/goals/goals.css";
import "@/components/year/year.css";
import { after } from "next/server";
import { YearHome } from "@/components/year/YearHome";
import { getCurrentUserId } from "@/lib/user";
import { loadYear, workAfter } from "@/lib/year-goal-read";

export const dynamic = "force-dynamic";
/** What is planned after the page was shown (workAfter). */
export const maxDuration = 300;
export const metadata: Metadata = { title: "Your year" };

/** Brain › Goals: the year's one main goal and two side goals, from the year down to today. Goals from before are under older/. */
export default async function YearPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const userId = getCurrentUserId();
  const [view, { set }] = await Promise.all([loadYear(userId), searchParams]);
  after(() => workAfter(userId));
  return <div className="page gl-page">{view ? <YearHome view={view} set={typeof set === "string" ? Number(set) : null} /> : <p className="gl-text">Your year didn&apos;t load. Reload to try again.</p>}</div>;
}
