/**
 * What the box saves, kind by kind: each reading goes to the app's own action for it, and each save comes back with how
 * to take it back. No model reads the text. The only file of this screen that imports Places (scripts/places-check.ts).
 *
 * Every save carries keys made once for the text (SaveKeys), so sending it again after a lost reply never saves it twice.
 */
import { createFromCapture, createManyFromCapture, undoWeightCapture, type CapturedItem } from "@/app/actions/capture";
import { deleteExercise, deleteSession, logSession, logWalk, type LogSessionInput } from "@/app/actions/exercise";
import { archiveGoal, createOwnGoal, type OwnGoalInput } from "@/app/actions/goals";
import { saveIdeaCards } from "@/app/actions/ideas";
import { undoNewCard } from "@/app/actions/brain";
import { deleteCheck } from "@/app/actions/mind";
import { quickLift } from "@/app/actions/now";
import { deleteVisit, saveVisit } from "@/app/actions/places";
import { checkUp } from "@/app/actions/quotes";
import { undoCapture, undoCompletion } from "@/app/actions/tasks";
import { removeLiftEntry } from "@/app/actions/training";
import { NOTE_PREFIX } from "@/lib/capture-parse";
import { wallInputOf } from "@/lib/places";
import { goalHref } from "@/lib/goal-view";
import { CAPTURE_UNDO_MS } from "@/lib/life-types";
import { capital, many, type BoxCard, type Reading } from "@/lib/now-box";
import type { CheckAnswer } from "@/lib/quotes";
import type { WeightUnit } from "@/lib/weight";
import { reach } from "@/lib/reach";
import { presentAll } from "@/components/celebrate/stage";
import { playSmall } from "@/components/reward/moments";
import { paidXp } from "@/components/reward/reward-words";
import { needsPeople } from "@/lib/mind-support";
import { newKey } from "./use-now-cards";
import type { Undoable } from "./now-model";

const REFRESH = { refresh: true } as const;

export interface SaveKeys {
  /** One line's, or a batch's (each line adds its number). */
  nonce: string;
  /** Each card's and each pasted line's, by its own words: they outlive an edit of the text around them. */
  parts: Map<string, string>;
  /** Kept on the device before anything is sent with a new one: a save whose reply was lost isn't made twice after a reload. */
  keep: () => void;
}
export const newKeys = (keep: SaveKeys["keep"], parts: SaveKeys["parts"] = new Map(), nonce: string = newKey()): SaveKeys => ({ nonce, parts, keep });
const keyOf = ({ parts, keep }: SaveKeys, words: string): string => {
  const had = parts.get(words);
  if (had) return had;
  const key = newKey();
  parts.set(words, key);
  keep();
  return key;
};

export interface SaveWith {
  unit: WeightUnit;
  keys: SaveKeys;
  /** Save cards that are here already as well. */
  anyway: boolean;
  /** Ticks a row of today; its Undo is handed back to be joined to what was saved with it. */
  tick: (templateId: string, opts: { minutes?: number | null; joined?: boolean }) => Undoable | null;
  /** The tick a row holds now, for the Undo of a walk that counted as it. */
  instanceOf: (templateId: string) => string | null;
  /** The page again, where the action itself brings none. */
  refresh: () => void;
}

/** A line of the day's list for what the board doesn't hold. */
export interface Logged {
  id: string;
  name: string;
  what: string;
  href?: string;
  /** A check-in: it is on the day's list, and is no work done. */
  check?: true;
}
/** The next step for what was just saved, beside the line that says so. */
export interface SavedLink {
  label: string;
  href: string;
}
export type Saved =
  | {
      ok: true;
      said: string | null;
      /** Lines that weren't saved, to stay in the box, and why. */
      rest?: string;
      note?: string;
      /** Cards kept back because they are here already, by key: they stay in the box. */
      held?: string[];
      link?: SavedLink;
      /** A goal that is the main one now: its practice is in the day, and comes first. */
      begun?: string;
      /** What comes back for a feeling: a quote, or people to talk to. */
      answer?: CheckAnswer | null;
      undo?: Omit<Undoable, "id" | "until"> & { ms: number }; log?: Omit<Logged, "id"> }
  | { ok: false; error: string; /** Every card is here already: it can be saved all the same. */ owned?: true };

const no = (error: string): Saved => ({ ok: false, error });
type Reply = { ok: true } | { ok: false; error: string };
const why = (r: Reply): string | null => (r.ok ? null : r.error);
/** A day long: these have no clock of their own, and the screen starts again at 04:00. */
const ALL_DAY = 86_400_000;

function undoOfItem(item: CapturedItem, refresh: () => void): (Omit<Undoable, "id" | "until"> & { ms: number }) | undefined {
  const { weight, ticked } = item;
  if (weight) return weight.undoable ? { what: item.title, ms: ALL_DAY, run: async () => why(await reach(() => undoWeightCapture(weight, REFRESH))) } : undefined;
  if (ticked) return ticked.earlier ? undefined : { what: item.title, ms: CAPTURE_UNDO_MS, run: async () => why(await reach(() => undoCompletion(ticked.instanceId, REFRESH))) };
  if (item.duplicate) return undefined;
  return {
    what: item.title,
    ms: CAPTURE_UNDO_MS,
    run: async () => {
      const res = await reach(() => undoCapture(item.id, REFRESH));
      if (!res.ok) refresh();
      return why(res);
    },
  };
}

function saidOf(item: CapturedItem): string {
  const xp = item.projectedXp > 0 ? `, ${paidXp(item.projectedXp)}` : "";
  if (item.weight) return `${item.title}, saved`;
  if (item.ticked) return item.ticked.earlier ? `${item.title} was ticked already` : `${item.title}${xp}`;
  if (item.duplicate) return `${item.title} was saved already`;
  if (item.doneNow) return `${item.title}${xp}`;
  if (item.doneNowError) return `Added, not ticked. ${item.doneNowError}`;
  const cap = item.mustNote ?? item.sideNote;
  return cap ? `Added. ${cap.line}` : `Added ${item.title}`;
}

async function saveCards(cards: readonly BoxCard[], topic: string | null, w: SaveWith): Promise<Saved> {
  const idOf = (c: BoxCard) => keyOf(w.keys, `card:${c.key}:${c.answer}`);
  const asKey = new Map(cards.map((c) => [idOf(c), c.key]));
  const whole = cards.flatMap((c) => (c.content ? [{ id: idOf(c), content: c.content, ...(w.anyway ? { anyway: true } : {}) }] : []));
  const asked = cards.filter((c) => !c.content);
  const ideas: string[] = [];
  const notes: string[] = [];
  const held: string[] = [];
  let bad: string | null = null;
  let xp = 0;
  let level: string | undefined;
  // Words that ask for people are kept as they are, and answered with no sound and no amount.
  const quiet = cards.some((c) => needsPeople(c.question) || needsPeople(c.answer));
  if (whole.length > 0) {
    const res = await reach(() => saveIdeaCards({ cards: whole, topic, collectionLabel: "BOOK" }));
    if ("ok" in res) return no(res.error);
    if (res.status === "error") return no(res.message);
    for (const c of res.cards) {
      if (c.status === "saved") ideas.push(c.ideaId);
      else if (c.status === "owned") held.push(asKey.get(c.id) ?? "");
      else bad = c.message;
    }
    if (!quiet) {
      xp = res.xp;
      level = res.celebrations.find((e) => e.kind === "level-up")?.facts.title;
      presentAll(res.celebrations);
      playSmall(res.celebrations);
    }
  }
  // A question whose answer isn't known yet waits in the Brain as a note.
  for (const c of asked) {
    const res = await reach(() => createFromCapture(`idea: ${c.question}`, [], { refresh: true, captureKey: idOf(c) }));
    if (!res.ok) return no(res.error);
    notes.push(res.value.id);
  }
  // After this action has let go of the router: a call straight after it can be lost.
  if (ideas.length > 0) window.setTimeout(w.refresh, 0);
  if (bad) return no(bad);
  if (ideas.length + notes.length === 0) return { ok: false, error: held.length === 1 ? "You have that card already" : "You have those cards already", owned: true };
  const said = [
    ideas.length > 0 && `Saved ${ideas.length === 1 ? "the card" : many(ideas.length, "card")}`,
    notes.length > 0 && `${notes.length === 1 ? "Kept the question" : `Kept ${many(notes.length, "question")}`} for later`,
    paidXp(xp),
    level,
  ].filter(Boolean);
  return {
    ok: true,
    said: said.join(", "),
    ...(held.length > 0 ? { held } : {}),
    log: { name: (cards.find((c) => !held.includes(c.key)) ?? cards[0]).question, what: ideas.length + notes.length > 1 ? many(ideas.length + notes.length, "new card") : "New card", href: ideas.length > 0 ? `/library/${ideas[0]}` : `/library/${notes[0]}` },
    undo: {
      what: ideas.length + notes.length === 1 ? "the new card" : "the new cards",
      ms: CAPTURE_UNDO_MS,
      run: async () => {
        // Put away with what it paid, not deleted: it can still be brought back from the Brain.
        const put = [];
        for (const id of ideas) put.push(await reach(() => undoNewCard(id)));
        const back = [];
        for (const id of notes) back.push(await reach(() => undoCapture(id, REFRESH)));
        window.setTimeout(w.refresh, 0);
        return [...put, ...back].map(why).find(Boolean) ?? null;
      },
    },
  };
}

/** The tick a walk or a session gave its habit, taken back with it. */
async function untick(templateId: string | undefined, w: SaveWith): Promise<string | null> {
  const instance = templateId ? w.instanceOf(templateId) : null;
  return instance ? why(await reach(() => undoCompletion(instance, REFRESH))) : null;
}

/**
 * A goal and how its practice starts, from the start screen's one field or a line in the box: the goals page's own save, so
 * with no other main goal it is in the day at once. The same words sent twice are one goal there (goal-plan-server SAME_OWN_MS).
 */
export async function saveGoal(d: OwnGoalInput): Promise<Saved> {
  const res = await reach(() => createOwnGoal(d));
  if (!res.ok) return no(res.error);
  const { id, main } = res.value;
  return {
    ok: true,
    said: main ? `In your day: ${d.minutes} min, starting now.` : "Goal saved.",
    link: { label: main ? "Change it" : "Open it", href: goalHref(id) },
    ...(main ? { begun: id } : {}),
    log: { name: d.goal.trim(), what: "New goal", href: goalHref(id) },
    undo: { what: "the new goal", undone: "Taken back", ms: ALL_DAY, run: async () => why(await reach(() => archiveGoal(id, true))) },
  };
}

export async function saveBox(r: Reading, w: SaveWith): Promise<Saved> {
  if (r.bad) return no(r.will);
  switch (r.kind) {
    case "find":
      return no("Tap what you were looking for");
    case "tick":
      if (r.row) w.tick(r.row.id, { minutes: r.minutes });
      return { ok: true, said: null };
    case "weight":
    case "task": {
      if (r.kind === "task" && r.lines.length > 1) {
        const res = await reach(() => createManyFromCapture(r.lines.map((l, i) => ({ text: l.text, reverted: l.reverted, ...(l.asNew ? { asNew: true } : {}), captureKey: keyOf(w.keys, `line:${l.text}:${r.lines.slice(0, i).filter((x) => x.text === l.text).length}`) })), { refresh: true, weightUnit: w.unit }));
        if ("ok" in res) return no(res.error);
        const items = res.results.flatMap((x) => (x.ok ? [x.item] : []));
        const failed = res.results.find((x) => !x.ok);
        for (const i of items) presentAll(i.celebrations);
        // Once for the whole list, and never over a line that asks for people.
        if (!r.lines.some((l) => needsPeople(l.text))) playSmall(items.flatMap((i) => i.celebrations ?? []));
        if (items.length === 0) return no(failed && !failed.ok ? failed.error : "Couldn't save that. Try again.");
        // The ones that didn't land stay in the box; the ones that did leave it, so they are never saved twice.
        const undone = r.lines.flatMap((l, i) => (res.results[i]?.ok ? [] : [l.text]));
        const undos = items.flatMap((i) => undoOfItem(i, w.refresh) ?? []);
        return {
          ok: true,
          said: `Added ${many(items.length, "task")}`,
          ...(undone.length > 0 ? { rest: [...undone, r.rest].filter(Boolean).join("\n"), note: failed && !failed.ok ? failed.error : undefined } : {}),
          ...(undos.length > 0
            ? {
                undo: {
                  what: many(undos.length, "new task"),
                  ms: CAPTURE_UNDO_MS,
                  run: async () => {
                    let failure: string | null = null;
                    for (const u of undos) failure = (await u.run()) ?? failure;
                    return failure;
                  },
                },
              }
            : {}),
        };
      }
      const line = r.kind === "weight" ? { text: r.line, reverted: [] } : r.lines[0];
      const res = await reach(() => createFromCapture(line.text, line.reverted, { refresh: true, captureKey: w.keys.nonce, weightUnit: w.unit, ...("asNew" in line && line.asNew ? { asNew: true } : {}) }));
      if (!res.ok) return no(res.error);
      presentAll(res.value.celebrations);
      // A line that asks for people is not answered with a sound.
      if (!needsPeople(line.text)) playSmall(res.value.celebrations);
      return { ok: true, said: saidOf(res.value), undo: undoOfItem(res.value, w.refresh) };
    }
    case "goal":
      return saveGoal({ goal: r.goal, steps: "", practice: "", minutes: String(r.minutes), often: r.often });
    case "mood": {
      // A check-in holds one word. The rest is kept first, so a save that fails halfway loses nothing.
      const note = r.keep ? await reach(() => createFromCapture(`${NOTE_PREFIX}${r.line}`, [], { captureKey: keyOf(w.keys, `note:${r.line}`) })) : null;
      if (note && !note.ok) return no(note.error);
      // The same save as the check-up's, so it gets the same answer (lib/quotes.ts).
      const res = await reach(() => checkUp({ valence: r.valence, energy: r.energy, word: r.word, trigger: "self", via: "capture", clientId: w.keys.nonce }, REFRESH));
      if (!res.ok) return no(res.error);
      let stays = false;
      return {
        ok: true,
        said: note ? "Check-up saved, your words kept as a note" : "Check-up saved",
        answer: res.value.answer,
        log: { name: "Check-up", what: r.word, href: "/train/mind", check: true },
        undo: {
          what: "the check-up",
          undone: () => (stays ? "Check-up undone. The note was kept in the Brain, and your words are back behind +" : "Undone. Your words are back behind +"),
          ms: note ? CAPTURE_UNDO_MS : ALL_DAY,
          run: async () => {
            // A note that was "there already" is this save's own first try: its key is dropped once the check-in is saved too.
            if (note?.ok) {
              const back = await reach(() => undoCapture(note.value.id, REFRESH));
              if (!back.ok && "unreached" in back) return back.error;
              // Too old to take back (the first try was a while ago): the check-in still goes.
              stays = !back.ok;
            }
            return why(await reach(() => deleteCheck(res.value.id, REFRESH)));
          },
        },
      };
    }
    case "lift": {
      if (!r.lift) return no(r.will);
      const { key, name, sets, reps, kg } = r.lift;
      const res = await reach(() => quickLift({ key, sets, reps, kg, clientId: w.keys.nonce }));
      if (!res.ok) return no(res.error);
      const { sessionId, entryId } = res.value;
      // One lift is one tick: added to an open lift, the habit waits for that lift's Finish.
      const ticked = r.tick && !entryId ? w.tick(r.tick.id, { joined: true }) : null;
      return {
        ok: true,
        // Typed after the fact it has no minutes, which are what a lift is paid for. One added to an open lift is paid at its Finish.
        said: entryId ? (r.tick ? `${name} added. ${r.tick.title} isn't ticked yet` : `${name} added to your open lift`) : ticked ? `${name} logged` : `${name} logged. No minutes, so no XP`,
        log: { name, what: r.more ?? "", href: "/train/exercise" },
        undo: {
          what: name,
          ms: CAPTURE_UNDO_MS,
          run: async () => (await ticked?.run()) || (entryId ? why(await reach(() => removeLiftEntry(entryId))) : why(await reach(() => deleteSession(sessionId)))),
        },
      };
    }
    case "walk": {
      const s = r.session as { kind: string; day?: string; distanceKm?: number; durationMin: number };
      const counts = r.tick ? { countsAs: r.tick.id } : {};
      const what = r.more ?? "";
      if (s.kind === "WALK") {
        const res = await reach(() => logWalk({ angleDeg: 0, ...(s.day ? { day: s.day } : {}), distanceKm: s.distanceKm ?? 0, durationMin: s.durationMin, clientId: w.keys.nonce, ...counts }));
        if (!res.ok) return no(res.error);
        const { id, pay, celebrations } = res.value;
        presentAll(celebrations);
        playSmall(celebrations);
        const xp = pay?.kind === "PAID" ? pay.xp : 0;
        return {
          ok: true,
          said: `${r.title} logged${xp > 0 ? `, ${paidXp(xp)}` : ""}`,
          log: { name: r.title ?? "Walk", what, href: "/train/exercise" },
          // The walk itself did the tick, which pays nothing of its own and can't be undone apart from it.
          undo: { what: "the walk", ...(r.tick ? { undone: `Walk taken back. ${r.tick.title} stays ticked` } : {}), ms: CAPTURE_UNDO_MS, run: async () => why(await reach(() => deleteExercise(id))) },
        };
      }
      const res = await reach(() => logSession({ ...(r.session as LogSessionInput), clientId: w.keys.nonce, ...counts }));
      if (!res.ok) return no(res.error);
      const { id, link, pay, celebrations } = res.value;
      const xp = pay?.kind === "PAID" ? pay.xp : 0;
      // The habit's own XP is on its row: this is what the session adds.
      const ticked = link?.kind === "COUNTED" ? `, ${link.title} ticked` : "";
      const paid = xp > 0 ? `, ${paidXp(xp)}${pay?.kind === "PAID" && pay.topUp ? " on top" : ""}` : "";
      presentAll(celebrations);
      playSmall(celebrations);
      const counted = link?.kind === "COUNTED" ? r.tick?.id : undefined;
      return {
        ok: true,
        said: link?.kind === "NOT_COUNTED" ? `${r.title} logged${paid}, not ticked. ${link.error}` : `${r.title} logged${ticked}${paid}`,
        log: { name: r.title ?? capital(s.kind.toLowerCase()), what, href: "/train/exercise" },
        undo: { what: `the ${(r.title ?? "session").toLowerCase()}`, ms: CAPTURE_UNDO_MS, run: async () => (await untick(counted, w)) || why(await reach(() => deleteSession(id))) },
      };
    }
    case "place": {
      const res = await reach(() => saveVisit({ placeName: r.name, visitedLocal: wallInputOf(new Date(Date.now() - r.ago * ALL_DAY)), ratings: r.ratings, clientId: w.keys.nonce }, REFRESH));
      if (!res.ok) return no(res.error);
      const { id } = res.value;
      return { ok: true, said: `${r.name} saved in Places`, link: { label: "Add a photo", href: `/places/${id}/edit` }, log: { name: r.name, what: "Visited", href: `/places/${id}` }, undo: { what: r.name, ms: CAPTURE_UNDO_MS, run: async () => why(await reach(() => deleteVisit(id, REFRESH))) } };
    }
    case "card":
      return saveCards(r.cards, r.topic, w);
  }
}
