import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { ideaHistory } from "@/app/actions/ideas";
import { loadNote } from "@/lib/brain-server";
import { readVariants } from "@/lib/idea-variants-server";
import { ideaOutlook } from "@/lib/forgetting";
import { loadModifiers } from "@/lib/skill-effects";
import { getCurrentUserId } from "@/lib/user";
import { Button } from "@/components/ui/Button";
import { PageActions } from "@/components/ui/Tabs";
import { IdeaDetailPage } from "@/components/library/IdeaDetail";
import { NotePage } from "@/components/library/NotePage";
import { historyOf, ideaHeadline, type LibraryIdea } from "@/components/library/library-model";
import { BACK_LABEL, backToCards, fixFromOf, fixScopeOf } from "@/lib/fix-card";
import "@/components/library/study.css";
// Revision 5, lane 9 (contracts ruling 67): pv.named after a Domain Gemini named
import { DomainName } from "@/components/glyph/NamedMark";
import { geminiNamedOf } from "@/lib/roadmap-types";

export const dynamic = "force-dynamic";

/** One read per request, shared by the metadata and the page. */
const loadIdea = cache(async (id: string) => {
  if (!id || id.length > 64) return null;
  return prisma.idea.findUnique({
    where: { id },
    select: {
      id: true,
      question: true,
      answer: true,
      answerCaseSensitive: true,
      questionType: true,
      collectionLabel: true,
      level: true,
      yieldPoints: true,
      isArchived: true,
      title: true,
      corePremise: true,
      tags: true,
      linkedIdeaIds: true,
      difficulty: true,
      dueDate: true,
      graceEndsAt: true,
      cleanStreak: true,
      failedAttempts: true,
      ease: true,
      cycleMissed: true,
      createdAt: true,
      // nameOrigin and originName: the Gemini mark (revision 5, lane 9; contracts ruling 67; migration B's Domain columns)
      domain: { select: { id: true, name: true, nameOrigin: true, originName: true, field: { select: { id: true, name: true } } } },
    },
  });
});

/**
 * The id may still be a note's: a note's card keeps its id, so one link works before and after it is filed. A note
 * whose words were added to a card names that card.
 */
const loadKept = cache(async (id: string) => {
  if (!id || id.length > 64) return null;
  const [note, added] = await Promise.all([loadNote(getCurrentUserId(), id), prisma.ideaEnrichment.findUnique({ where: { id }, select: { ideaId: true } })]);
  if (note) return { note, now: Date.now() };
  return added ? { ideaId: added.ideaId } : null;
});

const titleOf = (text: string) => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);

/**
 * The idea's ledger history, the skills' grace extension (the outlook's), and the request time (read once, outside
 * render, so server and browser agree on "due" and "fading").
 */
async function loadHistory(id: string) {
  const [rows, modifiers] = await Promise.all([ideaHistory(id), loadModifiers(getCurrentUserId())]);
  return { rows, now: new Date(), graceExtraDays: Math.max(0, modifiers.graceExtraDays || 0) };
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const row = await loadIdea(id);
  if (row) return { title: titleOf(ideaHeadline(row)) };
  const kept = await loadKept(id);
  return { title: kept?.note ? titleOf(kept.note.text.replace(/\s+/g, " ")) : "Idea" };
}

/**
 * Brain › an idea: question, answer (and its other wordings), what it connects
 * to, its memory (level, outlook, history), Edit, Archive and a quiet Delete;
 * or, while the id is still a note's, the note (NotePage). Review results and the recap link here.
 * The Library opens the same detail as a sheet; this is its deep link. A review's "Fix this card" adds ?edit=1&from=
 * (fix-card.ts): the page opens in the editor, and its back button returns to the cards, still of
 * the one Field or topic it names (&field= or &domain=).
 *
 * The top bar keeps the shell's own "Brain / Idea" (nav.titleFor, rendered on
 * the server), so nothing swaps after the first paint; the headline is said
 * once, below, under its Topic and Field.
 */
export default async function IdeaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { id } = await params;
  const query = await searchParams;
  const from = fixFromOf(query.from);
  const scope = fixScopeOf(query.field, query.domain);
  const row = await loadIdea(id);
  if (!row) {
    const kept = await loadKept(id);
    if (kept?.note) {
      return (
        <div className="page narrow cq-main">
          <PageActions className="br-back">
            <Button variant="quiet" href="/library" icon="back">
              Brain
            </Button>
          </PageActions>
          <NotePage note={kept.note} now={kept.now} />
        </div>
      );
    }
    if (kept?.ideaId) redirect(`/library/${kept.ideaId}`);
    notFound();
  }
  const [{ rows, now: nowDate, graceExtraDays }, variants] = await Promise.all([loadHistory(row.id), readVariants(row.id)]);
  const now = nowDate.getTime();

  const idea: LibraryIdea = {
    id: row.id,
    question: row.question,
    answer: row.answer,
    answerCaseSensitive: row.answerCaseSensitive,
    questionType: row.questionType,
    collectionLabel: row.collectionLabel,
    level: row.level,
    yieldPoints: row.yieldPoints,
    isArchived: row.isArchived,
    fieldId: row.domain.field.id,
    fieldName: row.domain.field.name,
    domainId: row.domain.id,
    domainName: row.domain.name,
    domainGeminiNamed: geminiNamedOf(row.domain),
    title: row.title,
    corePremise: row.corePremise,
    tags: row.tags,
    linkedCount: row.linkedIdeaIds.length,
    difficulty: row.difficulty,
    dueAt: row.dueDate.getTime(),
    failedAttempts: row.failedAttempts,
    createdAt: row.createdAt.getTime(),
    outlook: ideaOutlook(
      { level: row.level, dueDate: row.dueDate, graceEndsAt: row.graceEndsAt, cleanStreak: row.cleanStreak, failedAttempts: row.failedAttempts, ease: row.ease, cycleMissed: row.cycleMissed },
      nowDate,
      graceExtraDays
    ),
  };
  const headline = ideaHeadline(idea);

  return (
    <div className="page narrow cq-main">
      <PageActions className="br-back">
        <Button variant="quiet" href={from ? backToCards(from, idea.id, scope) : "/library"} icon="back">
          {from ? BACK_LABEL : "Brain"}
        </Button>
      </PageActions>
      <div className="idea-page">
        <header className="idea-head">
          <div className="t-meta">
            {idea.domainGeminiNamed ? <DomainName name={idea.domainName} geminiNamed /> : idea.domainName} · {idea.fieldName}
          </div>
          <h2>{headline}</h2>
        </header>
        <IdeaDetailPage idea={idea} now={now} history={historyOf(rows)} variants={variants ?? "failed"} from={from} scope={scope} />
      </div>
    </div>
  );
}
