"use client";

/**
 * A toast's Undo in the Office workspace: the reverse write, and a word when it could not be made (the toast it came
 * from closes on the tap, so a silent failure would read as done). When the server could not be reached at all, the
 * word offers "Try again". A finished one tells the reminder banner to look again (tasks-changed.ts).
 */
import { reach } from "@/lib/reach";
import { pushToast } from "@/components/ui/toast-store";
import { tellTasksChanged } from "./tasks-changed";

export const UNDO_FAILED = "Couldn't undo that";

export function undo(fn: () => Promise<{ ok: true; value?: unknown } | { ok: false; error: string }>): void {
  void reach(fn).then((res) => {
    if (res.ok) {
      tellTasksChanged();
      return;
    }
    pushToast({
      title: UNDO_FAILED,
      body: res.error,
      holdMs: 10_000,
      action: "unreached" in res ? { label: "Try again", onAction: () => undo(fn) } : undefined,
    });
  });
}
