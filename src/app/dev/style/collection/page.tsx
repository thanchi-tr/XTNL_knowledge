import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/reward/reward.css";
import "@/components/collection/collection.css";
import { devStyleEnabled } from "../gate";
import { CollectionFixtures } from "./CollectionFixtures";
import { isCollectionFixtureState } from "./fixtures";

export const metadata: Metadata = { title: "Collection fixtures" };

/**
 * /dev/style/collection: the collection's page and the topic row on fixtures, with fake actions that save nothing. ?state=
 * is one of COLLECTION_FIXTURE_STATES (a fixed name, never a value) and draws that state alone. Gated like every /dev/style
 * page.
 */
export default async function DevStyleCollectionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!devStyleEnabled()) notFound();
  const raw = (await searchParams).state;
  return <CollectionFixtures state={isCollectionFixtureState(raw) ? raw : null} />;
}
