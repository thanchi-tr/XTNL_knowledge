/** The bell's rows and its feed. Their own file, so a rule file can name their shape without reaching what notifications.ts reads. */
import type { TodayCounts } from "./tasks";
import type { OwedTotals } from "./rituals";

export type NoticeTone = "good" | "warn" | "bad" | "info";
export type NoticeGroup = "Due" | "Challenges" | "Active effects";

export interface Notice {
  id: string;
  group: NoticeGroup;
  tone: NoticeTone;
  title: string;
  detail: string;
  /** Where acting on it starts. */
  href?: string;
  /** The one action an Asks row offers ("Review", "Sort"); the row links to href. */
  action?: string;
}

/**
 * The feed (FROZEN shape for the redesign: the Asks bell and sheet, and the
 * Asks cards on Today, all read this). Derived and read-only.
 */
export interface NotificationFeed {
  notices: Notice[];
  /** Items worth interrupting for — drives the Asks bell's ink count. */
  actionable: number;
  /** True when anything is actively cutting the player's numbers. */
  hasPenalty: boolean;
  /** The counts behind the shell's badges, from the same reads. */
  counts: {
    /** Cards due now (the Study badge; agrees with the review queue via dueCutoff). */
    due: number;
    /** Cards past grace. */
    overdue: number;
    /** Today's open musts, due todos and inbox; null when that read failed. */
    today: TodayCounts | null;
    /**
     * M2 (a compatible extension): open debts and their total, the Sidebar's
     * owed pill and the bell's 'Owed' row; null when that read failed.
     */
    owed?: OwedTotals | null;
  };
}
