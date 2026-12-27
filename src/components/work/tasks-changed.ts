/**
 * "A scheduled task was just done, moved or changed here": a window event the reminder banner (WorkReminders, mounted
 * once by the root layout) answers by asking the server again, so a task done on the Agenda leaves the banner at once
 * and not a minute later.
 */
export const TASKS_CHANGED = "xtnl:work-tasks-changed";

export function tellTasksChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TASKS_CHANGED));
}
