import type { Metadata } from "next";
import "@/components/collection/collection.css";
import { LiveCollection } from "@/components/collection/live";
import { BackLink } from "@/components/shell/BackLink";
import { PartFailed } from "@/components/shell/PartFailed";
import { ShellTitle } from "@/components/shell/ShellTitle";
import { loadCollection } from "@/lib/collection-server";
import { getCurrentUserId } from "@/lib/user";

export const metadata: Metadata = { title: "Collection" };

// A chest opened or a thing done anywhere changes it.
export const dynamic = "force-dynamic";

/**
 * You › Collection: everything found in chests and won by doing, by topic, and which chest is in use. Reached from Character,
 * from the day's end on Now and from the chest on Today. It only reads (collection-server loadCollection): what was won
 * is written where the day is settled, on those three pages.
 *
 * Counts that can't be read leave what is won on the shelves and say so; a ledger that can't be read is never shown as an
 * empty collection.
 */
export default async function CollectionRoute() {
  const view = await loadCollection(getCurrentUserId()).catch((err) => {
    console.error("[collection] unavailable", err instanceof Error ? err.name : "unknown");
    return null;
  });
  return (
    <>
      <ShellTitle eyebrow="You" title="Collection" />
      <BackLink href="/you">Character</BackLink>
      {view ? <LiveCollection view={view} /> : <PartFailed />}
    </>
  );
}
