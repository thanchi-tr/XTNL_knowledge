"use client";

import { useDayTurn } from "@/components/ui/useDayTurn";

/** On a page the server draws whole: refreshes it once its life day is over (useDayTurn). Draws nothing. */
export function DayTurn({ day }: { day: string }) {
  useDayTurn(day);
  return null;
}
