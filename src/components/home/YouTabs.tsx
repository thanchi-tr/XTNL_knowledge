"use client";

/**
 * The profile pages as tabs, on compact only (< 600 px): Character, Emblems,
 * Moments, Stats, Settings (nav.ts profileSubs, the profile menu's own list),
 * with Mall after Emblems once credits are live. The Emblems tab carries a gold dot while an emblem is ready to unlock.
 *
 * The strip is the shell's (shell/SubTabs.tsx: it scrolls the current tab
 * into view and fades the edge with more tabs past it), so the profile and
 * the three sections' strips look and behave alike. From 600 the top bar
 * carries these tabs, so this strip hides itself there (you.css).
 *
 * Only on a profile page: /you/roadmap sits under the You layout but is an
 * Ideas page (its strip is the shell's SectionTabs), so here it renders
 * nothing.
 */
import { usePathname } from "next/navigation";
import { PROFILE, activeSub, isProfilePath, profileSubs } from "@/components/shell/nav";
import { useShell } from "@/components/shell/shell-store";
import { SubTabs } from "@/components/shell/SubTabs";
// Travels with the tabs, so /settings (L5) can render them too.
import "./you.css";

export function YouTabs({ ready = 0 }: { ready?: number }) {
  const pathname = usePathname();
  const mall = useShell((s) => s.data?.mall ?? false);
  if (!isProfilePath(pathname)) return null;
  return (
    <SubTabs
      className="you-tabs"
      items={profileSubs(mall)}
      current={activeSub(pathname, mall)}
      label={PROFILE.label}
      extra={(href) => (href === "/skills" && ready > 0 ? <span className="rdot" role="img" aria-label={`${ready} ready to unlock`} /> : null)}
    />
  );
}
