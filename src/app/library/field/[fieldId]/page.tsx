import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, cache } from "react";
import { loadFieldPage } from "@/lib/field-insight";
import { getCurrentUserId } from "@/lib/user";
import { Button } from "@/components/ui/Button";
import { PageActions } from "@/components/ui/Tabs";
import { ShellTitle } from "@/components/shell/ShellTitle";
import { FieldView } from "@/components/library/FieldView";
import { LiveTopicRow } from "@/components/collection/live";
import { loadTopicRow } from "@/lib/collection-server";
import "@/components/library/study.css";
import "@/components/collection/collection.css";
// What the topic row says when it isn't saved.
import "@/components/reward/reward.css";

// Due and fading turn on the clock: never statically cache it.
export const dynamic = "force-dynamic";

/**
 * One read per request, shared by the metadata and the page, with the request
 * time read here (outside render) and passed down, so the server render and
 * the browser agree on what is due and what is fading.
 */
const loadPage = cache(async (fieldId: string) => {
  const now = new Date();
  const page = await loadFieldPage(getCurrentUserId(), fieldId, now);
  return { page, now: now.getTime() };
});

export async function generateMetadata({ params }: { params: Promise<{ fieldId: string }> }): Promise<Metadata> {
  const { fieldId } = await params;
  const { page } = await loadPage(fieldId);
  return { title: page ? page.summary.name : "Field" };
}

/** Which shelf of the collection its cards count on. It needs the Field's name, so it follows the page in and holds its height meanwhile. */
async function Topic({ id, name }: { id: string; name: string }) {
  const row = await loadTopicRow(getCurrentUserId(), { of: "field", id, name });
  return row && <LiveTopicRow row={row} />;
}

/**
 * Study › Library › a Field: its summary (level, memory, attributes, record:
 * the Library's Field pop-up, as a header), then one section per Topic with
 * its ideas, most urgent first, behind All · Due · Fading · Mastered (?show=).
 * The top bar reads "Brain · Field" from the path (nav.titleFor) and the
 * Field's name once it is known (ShellTitle). An unknown Field is a 404.
 */
export default async function FieldPage({ params }: { params: Promise<{ fieldId: string }> }) {
  const { fieldId } = await params;
  const { page, now } = await loadPage(fieldId);
  if (!page) notFound();

  return (
    <div className="page cq-main">
      <ShellTitle eyebrow="Brain" title={page.summary.name} />
      <PageActions className="br-back">
        <Button variant="quiet" href="/library" icon="back">
          Brain
        </Button>
      </PageActions>
      <FieldView
        summary={page.summary}
        domains={page.domains}
        now={now}
        topic={
          <Suspense fallback={<div className="co-topic" aria-hidden="true" />}>
            <Topic id={page.summary.id} name={page.summary.name} />
          </Suspense>
        }
      />
    </div>
  );
}
