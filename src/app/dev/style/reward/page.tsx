import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "@/components/now/now.css";
import "@/components/reward/reward.css";
import "../../../skies.css";
import { devStyleEnabled } from "../gate";
import { isRewardFixtureState } from "./fixtures";
import { RewardFixtures } from "./RewardFixtures";

export const metadata: Metadata = { title: "Reward fixtures" };

/**
 * /dev/style/reward: the level bar, the week, the chest, a choice and the ends of the opening screen on fixtures, with
 * fake actions that save nothing. ?state= is one of REWARD_FIXTURE_STATES (a fixed name, never a value) and draws that
 * state alone, as large as the window. Gated like every /dev/style page.
 */
export default async function DevStyleRewardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!devStyleEnabled()) notFound();
  const raw = (await searchParams).state;
  return <RewardFixtures state={isRewardFixtureState(raw) ? raw : null} />;
}
