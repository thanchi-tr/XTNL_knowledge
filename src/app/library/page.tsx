import type { Metadata } from "next";
import { after } from "next/server";
import { loadNotes, loadSearchExtras } from "@/lib/brain-server";
import { goalFieldIds } from "@/lib/field-create";
import { loadFieldInsights } from "@/lib/field-insight";
import { sweepNotes } from "@/lib/idea-filing";
import { getCurrentUserId } from "@/lib/user";
import { LibrarySearch } from "@/components/library/LibrarySearch";
import type { LibraryField } from "@/components/library/library-model";
// Revision 5, lane 9 (contracts ruling 67): the Gemini mark on a Domain Gemini named, until you rename it.
import { geminiNamedOf } from "@/lib/roadmap-types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Brain" };

/**
 * The tree, every idea with its outlook, and every Field's summary, the notes
 * and what else the search reads, and which Fields a goal owns, in one wave, plus the request time. The time is read here, once per request, and passed down so
 * the server render and the browser agree on what is "due now" and what is
 * fading (no clock read during a render).
 */
async function loadLibrary() {
  const now = new Date();
  const userId = getCurrentUserId();
  const [insight, notes, extras, goals] = await Promise.all([loadFieldInsights(userId, now), loadNotes(userId), loadSearchExtras(), goalFieldIds(userId)]);
  const ideas = insight.ideas.map((i) => (extras.has(i.id) ? { ...i, extra: extras.get(i.id) } : i));
  return { ...insight, ideas, notes, goals, now: now.getTime() };
}

/**
 * The Brain: search everything, what is due today, the newest thoughts, a
 * suggested connection and the Fields, with every filter and list behind
 * them (LibrarySearch). Search and filters live in the URL (the client reads
 * them with useSearchParams), a Field opens its pop-up ("Filter the
 * list", or "Open the Field" at /library/field/[fieldId]), and an idea opens as a sheet on compact and a
 * right drawer from 600, with its own page at /library/[id] for deep links from Review.
 * Opening it also files up to three settled notes, after the response.
 */
export default async function LibraryPage() {
  const { tree, ideas, notes, goals, summaries, now } = await loadLibrary();
  after(() => sweepNotes(getCurrentUserId(), { max: 3 }));

  const fields: LibraryField[] = tree.map((f) => ({
    id: f.id,
    name: f.name,
    level: f.level,
    goal: goals.has(f.id),
    domains: f.domains.map((d) => ({ id: d.id, name: d.name, level: d.level, geminiNamed: geminiNamedOf(d) })),
  }));

  // Tag vocabulary, ranked by frequency so the most useful filters lead.
  const tagCounts = new Map<string, number>();
  for (const idea of ideas) {
    for (const tag of idea.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const allTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);

  return (
    <div className="page cq-main br-page">
      <LibrarySearch ideas={ideas} notes={notes} fields={fields} summaries={summaries} allTags={allTags} now={now} />
    </div>
  );
}
