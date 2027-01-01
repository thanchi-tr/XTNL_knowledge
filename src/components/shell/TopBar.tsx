"use client";

/**
 * The top bar (56; 60 from 600; 52 when max-height is 760). Opaque, never blurred.
 *   compact: crest button (the profile menu) · eyebrow + display-s title · Asks bell
 *   medium:  title · the section's sub-page tabs (the profile's on a profile page) · Asks bell
 *            (Tasks: Board · <work tabs> · [+] · Your week · Habits · How it works; nav.ts subsOf over ShellData.work)
 *   wide:    title · Asks bell (the sidebar carries the sections' sub-pages); on a profile
 *            page the profile's tabs stay (data-group="you", chrome.css), since the
 *            sidebar lists only the sections
 * The MiniLedger docks here (absolute, fades in) once the page's ledger scrolls away.
 * Titles come from nav.titleFor(); a page overrides with <ShellTitle/>. Under 600 a date is drawn short ("Thu 1 Oct",
 * nav.ts shortDateOf) and any other long title a little smaller, so neither is cut at 344. A section with one page
 * (Places) has no tabs.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { todayKey } from "@/lib/life-day";
import { Crest } from "@/components/ui/Crest";
import { TabLinks } from "@/components/ui/Tabs";
import { cx } from "@/components/ui/cx";
import { AddWorkTab } from "./AddWorkTab";
import { AsksBell } from "./AsksSheet";
import { MiniLedger } from "./MiniLedger";
import { activeSub, addWorkTabAfter, groupOf, profileSubs, sectionById, shortDateOf, subsOf, titleFor } from "./nav";
import { useProfileButton } from "./ProfileMenu";
import { useShell } from "./shell-store";
import { crestLabel } from "./shell-types";

/** From this many letters a title is wider than a 344 screen leaves it at 20 px. */
const LONG_TITLE = 16;

export function TopBar() {
  const pathname = usePathname();
  const override = useShell((s) => s.title);
  const character = useShell((s) => s.data?.character ?? null);
  const work = useShell((s) => s.data?.work ?? null);
  const mall = useShell((s) => s.data?.mall ?? false);
  const year = useShell((s) => s.data?.year ?? false);
  const profile = useProfileButton();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const fallback = titleFor(pathname, todayKey());
  const eyebrow = override ? override.eyebrow ?? null : fallback.eyebrow;
  const title = override?.title ?? fallback.title;
  const short = shortDateOf(title);
  const group = groupOf(pathname);
  const sub = activeSub(pathname, mall);
  const tasks = group === "tasks";
  // The '+' is for a second and a third work tab; the first is added in Settings.
  const add = tasks && work?.canAdd && work.tabs.length > 0 ? { href: addWorkTabAfter(work.tabs), node: <AddWorkTab /> } : null;

  return (
    <header className={cx("topbar", scrolled && "scrolled")} data-chrome="" data-group={group ?? undefined}>
      <button type="button" className="crest-btn" aria-label={crestLabel(character)} data-tour="you-crest" {...profile}>
        <Crest level={character?.level ?? null} material={character?.material} size={38} />
      </button>
      <div className="tb-title">
        {eyebrow && <span className="t-eyebrow">{eyebrow}</span>}
        {short ? (
          <h1>
            <span className="tb-long" suppressHydrationWarning>
              {title}
            </span>
            <span className="tb-short" suppressHydrationWarning>
              {short}
            </span>
          </h1>
        ) : (
          <h1 data-long={title.length >= LONG_TITLE ? "" : undefined} suppressHydrationWarning>
            {title}
          </h1>
        )}
      </div>
      {group && sectionById(group).subs.length > 1 && <TabLinks className="tb-tabs" items={group === "you" ? profileSubs(mall) : subsOf(group, tasks ? work?.tabs : null, year)} current={sub} label={`${sectionById(group).label} pages`} after={add} />}
      <div className="tb-end">
        {/* The way back to the opening screen (/now), one thing at a time. */}
        <Link href="/now" className="tb-now" prefetch={false}>
          Now
        </Link>
        <MiniLedger />
        <AsksBell />
      </div>
    </header>
  );
}
