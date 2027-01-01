"use server";

import { refresh } from "next/cache";
import { getCurrentUserId } from "@/lib/user";
import { addEntryCore, discardEmpty, entryOfSetCore, finishLiftCore, finishLiftMomentsCore, lastSetAtOf, logSetCore, startLiftCore } from "@/lib/training-server";
import { loadFieldInsights } from "@/lib/field-insight";
import { loadNotes, loadSearchExtras } from "@/lib/brain-server";
import { bestPassOf, type SearchPass } from "@/lib/brain-search";
import { displayAnswer, displayQuestion } from "@/lib/idea-display";
import { EMPTY_FILTERS, searchBrain } from "@/components/library/library-model";
import { searchElsewhere } from "./brain";

/**
 * The two things the opening screen's box needs that no other action does in one go. Neither asks a model.
 *   quickLift      "squat 3x8 60kg": a lift, its movement, its sets, finished, in one call
 *   findAnything   "find bond": cards, notes, tasks, goals and places together (reads only)
 */

export interface QuickLiftInput {
  key: string;
  sets: number;
  reps: number;
  kg: number | null;
  clientId: string;
}
/** `sessionId`: a lift of its own, to delete on Undo. `entryId`: it was added to the lift already open, so only that comes out. */
export type QuickLiftResult = { ok: true; value: { sessionId: string; entryId: string | null } } | { ok: false; error: string };

const UNSAVED = "Couldn't save that. Try again.";
/** A lift left open this long is over: what is typed now is a lift of its own, and the old one ends at its last set. One with movements and no set is a plan, and is joined. */
const JOIN_MINUTES = 90;
const isKey = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{8,48}$/.test(v);
const whole = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max;

/** Sent again with the same clientId it finds what the first try saved: the start, the movement's place and each set carry keys of their own. */
export async function quickLift(input: QuickLiftInput): Promise<QuickLiftResult> {
  const i = input && typeof input === "object" ? input : null;
  if (!i || !isKey(i.clientId) || typeof i.key !== "string" || !whole(i.sets, 12) || !whole(i.reps, 100)) return { ok: false, error: UNSAVED };
  if (i.kg !== null && (typeof i.kg !== "number" || !Number.isFinite(i.kg))) return { ok: false, error: UNSAVED };
  const userId = getCurrentUserId();
  try {
    let started = await startLiftCore(userId, { clientId: i.clientId });
    if (!started.ok) return started;
    if (started.value.already && !(await entryOfSetCore(userId, `${i.clientId}-1`))) {
      const open = started.value.session;
      const last = await lastSetAtOf(userId, open.id);
      const since = last ?? (open.startedAt ? new Date(open.startedAt) : null);
      const idle = since !== null && Date.now() - since.getTime() > JOIN_MINUTES * 60_000;
      if (idle && last) {
        const over = await finishLiftMomentsCore(userId, { sessionId: open.id });
        if (!over.ok) return over;
        // It has ended, and no screen would send its Finish again: one more try at the pay that didn't go through.
        if (over.value.pay?.kind === "UNPAID") await finishLiftMomentsCore(userId, { sessionId: open.id });
      }
      if (idle && (last || (open.entries.length === 0 && (await discardEmpty(userId, open.id))))) {
        started = await startLiftCore(userId, { clientId: i.clientId });
        if (!started.ok) return started;
      }
    }
    const { session, already } = started.value;
    if (started.value.replay && session.endedAt) return { ok: true, value: { sessionId: session.id, entryId: null } };
    // A lift of its own has one movement, so its place is fixed; one added to the lift under way goes after the rest, unless a first try got that far.
    let entryId = already ? await entryOfSetCore(userId, `${i.clientId}-1`) : null;
    if (!entryId) {
      const entry = await addEntryCore(userId, { sessionId: session.id, movementKey: i.key, ...(already ? {} : { ord: 1 }) });
      if (!entry.ok) return entry;
      entryId = entry.value.entry.id;
    }
    for (let n = 1; n <= i.sets; n++) {
      const set = await logSetCore(userId, { sessionId: session.id, entryId, clientId: `${i.clientId}-${n}`, ord: n, kind: "WORKING", reps: i.reps, ...(i.kg !== null ? { weightKg: i.kg } : {}) });
      if (!set.ok) return set;
    }
    if (!already) {
      // Typed after the fact it has no minutes, however long a second try took to come.
      const done = await finishLiftCore(userId, { sessionId: session.id, reportedMin: 0 });
      if (!done.ok) return done;
    }
    refresh();
    return { ok: true, value: { sessionId: session.id, entryId: already ? entryId : null } };
  } catch (err) {
    console.error("quickLift failed:", err);
    return { ok: false, error: UNSAVED };
  }
}

export interface Found {
  kind: "card" | "note" | "task" | "goal" | "place";
  id: string;
  title: string;
  more: string | null;
  href: string | null;
}
const CARDS_SHOWN = 8;
const NOTES_SHOWN = 4;

/** `pass`: how they were found. Words typed as they stand come alone; close matches only when nothing holds them. */
export async function findAnything(q: string): Promise<{ ok: true; found: Found[]; more: number; pass: SearchPass } | { ok: false }> {
  const query = typeof q === "string" ? q.trim().slice(0, 200) : "";
  if (query.length < 2) return { ok: true, found: [], more: 0, pass: "exact" };
  const userId = getCurrentUserId();
  try {
    const [insight, extras, notes, others] = await Promise.all([loadFieldInsights(userId, new Date()), loadSearchExtras(), loadNotes(userId), searchElsewhere(query)]);
    // As the Brain searches: the words added to a card later, and its other wordings, count too.
    const ideas = insight.ideas.map((i) => (extras.has(i.id) ? { ...i, extra: extras.get(i.id) } : i));
    const brain = searchBrain(ideas, notes, { ...EMPTY_FILTERS, q: query }, Date.now());
    const here = brain.ideas.length + brain.notes.length > 0 ? brain.pass : null;
    const there = others.length > 0 ? (others[0].near ?? "exact") : null;
    const pass = bestPassOf([here, there]);
    const [all, kept] = here === pass ? [brain.ideas, brain.notes] : [[], []];
    const elsewhere = there === pass ? others : [];
    const found: Found[] = [
      ...all.slice(0, CARDS_SHOWN).map((c): Found => ({ kind: "card", id: c.id, title: displayQuestion(c.questionType, c.question), more: displayAnswer(c.questionType, c.answer), href: `/library/${c.id}` })),
      ...kept.slice(0, NOTES_SHOWN).map((n): Found => ({ kind: "note", id: n.id, title: n.text.slice(0, 200), more: null, href: `/library/${n.id}` })),
      ...elsewhere.map((h): Found => ({ kind: h.kind, id: h.id, title: h.title, more: h.done ? "Done" : h.snippet, href: h.href })),
    ];
    return { ok: true, found, more: Math.max(0, all.length - CARDS_SHOWN) + Math.max(0, kept.length - NOTES_SHOWN), pass };
  } catch (err) {
    console.error("findAnything failed:", err);
    return { ok: false };
  }
}
