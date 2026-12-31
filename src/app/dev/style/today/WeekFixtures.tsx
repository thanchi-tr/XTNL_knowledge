"use client";

/** "Your week" (/today/week) in each of its states. Save answers from here: nothing reaches a server. */
import { YourWeek } from "@/components/home/YourWeek";
import type { saveWeekNote } from "@/app/actions/rituals";
import { SectionHeader } from "@/components/ui/Tabs";
import { weekViewOf } from "@/lib/week-view";
import { WEEK_CASES } from "./week-fixtures";

const save: typeof saveWeekNote = async (_monday, text) => ({ ok: true, value: { text: text.trim() } });

export function WeekFixtures() {
  return (
    <>
      {WEEK_CASES.map((c) => (
        <section key={c.name} style={{ marginBottom: 56 }}>
          <SectionHeader title="Your week" aside={c.name} />
          <YourWeek view={weekViewOf(c.input)} save={save} name={c.name} />
        </section>
      ))}
    </>
  );
}
