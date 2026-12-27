"use client";

/**
 * A scheduled task row's quick actions, shared by the Agenda and a customer's page: Done (the row's tick; Undo in the
 * dock), open again, Snooze to a preset (the dock says where it went). Each refreshes the route in its own response,
 * so the row moves to its new section at once (the focus stays at its place: focus.ts useKeepPlace); a refusal is one
 * line in the row that was tapped (`problem`), never somewhere above it. The reminder banner hears of each change.
 */
import { useState, useTransition } from "react";
import { doneScheduledTask, reopenScheduledTask, snoozeScheduledTask } from "@/app/actions/scheduled-tasks";
import { whenLineOf, type ScheduledView, type SnoozePreset } from "@/lib/scheduled-tasks";
import { reach } from "@/lib/reach";
import { pushToast } from "@/components/ui/toast-store";
import { useKeepPlace } from "./focus";
import { tellTasksChanged } from "./tasks-changed";
import { undo } from "./undo";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function useScheduledActions() {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const [, start] = useTransition();
  const keepPlace = useKeepPlace(busy !== null);

  function run<T>(id: string, fn: () => Promise<Result<T>>, then: (value: T) => void) {
    keepPlace();
    setBusy(id);
    setProblem(null);
    start(async () => {
      const res = await reach(fn);
      setBusy(null);
      if (!res.ok) {
        setProblem({ id, text: res.error });
        return;
      }
      tellTasksChanged();
      then(res.value);
    });
  }

  return {
    busy,
    /** The refusal of the last action, for the row it was on. */
    problemOf: (id: string) => (problem?.id === id ? problem.text : null),
    done(task: ScheduledView) {
      run(task.id, () => doneScheduledTask(task.id, null, { refresh: true }), () =>
        pushToast({
          key: `st-done-${task.id}`,
          title: "Done",
          body: task.title,
          holdMs: 10_000,
          action: { label: "Undo", onAction: () => undo(() => reopenScheduledTask(task.id, null, { refresh: true })) },
        })
      );
    },
    reopen(task: ScheduledView) {
      run(task.id, () => reopenScheduledTask(task.id, null, { refresh: true }), () => undefined);
    },
    snooze(task: ScheduledView, preset: SnoozePreset) {
      run(task.id, () => snoozeScheduledTask(task.id, preset, { refresh: true }), (v) =>
        pushToast({ key: `st-snooze-${task.id}`, title: "Snoozed", body: `${task.title} · ${whenLineOf({ dueAt: v.dueAt, allDay: false }, new Date())}` })
      );
    },
  };
}
