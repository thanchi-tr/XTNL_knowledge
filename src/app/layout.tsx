import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import { CelebrationHost } from "@/components/celebrate/CelebrationHost";
import { AppShell } from "@/components/shell/AppShell";
import { ShellDataSlot } from "@/components/shell/ShellDataSlot";
import { PREPAINT_SCRIPT } from "@/components/shell/prepaint";
import { IconSprite } from "@/components/ui/Icon";
import { QuickCapture } from "@/components/capture/QuickCapture";
import { dutyLaunchDay } from "@/lib/duty-economy";
import { Shortcuts } from "@/components/shell/Shortcuts";
import { Tour } from "@/components/tour/Tour";
import { WorkReminders } from "@/components/work/WorkReminders";
import { StreakProvider } from "@/components/StreakProvider";
import { PowerSaver } from "@/components/PowerSaver";
import "./globals.css";
// Separate global sheets, each starting with the layer order statement, so
// import order no longer decides who wins: the layer does. The art sheets
// are not global (globals.css says where each one is imported); powerbar.css
// renders only in the /dev/style/art previews, whose layout imports it.
import "./arcane.css";
import "./insignia.css";
import "./capture.css";

// Type (Calm): one family, Inter, as the variable font: every weight from 300
// to 650, and the optical-size axis, so large light text gets its display cut.
// JetBrains Mono for formulas and receipts only (on demand).
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap", preload: false });

export const viewport: Viewport = {
  // No themeColor: it depends on the theme, so the pre-paint script writes that tag (components/shell/prepaint.ts).
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  // The Fold's cover screen has a camera cutout; `cover` paints edge to edge
  // and the safe-area insets keep content out from under it. Zoom stays enabled.
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: "XTNL",
    template: "%s | XTNL",
  },
  description: "A character sheet for a real life: today's board, spaced review, and one honest ledger.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${mono.variable}`}
      data-theme="night"
      data-motion="full"
      // The pre-paint script rewrites data-theme and data-motion before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Runs during parsing, before first paint: theme (with the browser bar's
            colour) and motion from the prefs mirror, motion defaulting to
            prefers-reduced-motion. */}
        <script dangerouslySetInnerHTML={{ __html: PREPAINT_SCRIPT }} />
      </head>
      <body>
        <IconSprite />
        <PowerSaver />
        {/* The shell's data is a prop slot inside Suspense: the layout never
            awaits it, so loading.tsx fallbacks show and the chrome paints at
            once, filling in counts when the one cached query resolves. */}
        <AppShell
          dataSlot={
            <Suspense fallback={null}>
              <ShellDataSlot />
            </Suspense>
          }
        >
          <StreakProvider>{children}</StreakProvider>
        </AppShell>
        {/* The one capture sheet (L1). Outside <main>: its fixed layers must
            not sit under the @container. The tab bar's +, the rail and
            sidebar Capture, 'c' and Alt+N all open this instance. Its Must
            chip reads the server's Duty launch day (M2 leftover 7): the
            browser sees only the constant, so a rehearsal server's override
            reaches it only from here. */}
        <QuickCapture dutyLaunchDay={dutyLaunchDay()} />
        {/* The global keys (src/lib/shortcuts.ts) and the '?' sheet; the first-run tour. */}
        <Shortcuts />
        <Tour />
        {/* L3's host for T2 Seals and T3 Ascensions (a stub until L3 lands). */}
        <CelebrationHost />
        {/* The in-app reminder (scheduled tasks due while the app is open): a fixed layer outside <main>, every page. */}
        <WorkReminders />
      </body>
    </html>
  );
}
