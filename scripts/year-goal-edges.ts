/**
 * What a close reading of the year's goals found, each as it happened, on the same throwaway Postgres as
 * year-goal-rehearse.ts: a proof brought forward by the head start, a goal put away while the model writes, a figure left
 * behind by a changed sentence, a draft kept over New Year, Google saying no for days, a step done before its message went.
 *   npx tsx scripts/year-goal-edges.ts
 */
import { randomUUID } from "node:crypto";
import type { Fake } from "./_year-fake";
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/year?connection_limit=10&options=-c%20synchronous_commit%3Doff";
Object.assign(process.env, { DATABASE_URL: LOCAL, DIRECT_URL: LOCAL, GEMINI_API_KEY: "", GOOGLE_API_KEY: "", ROADMAP_CHECK: "1" });

let bad = 0;
let checks = 0;
const ok = (name: string, cond: boolean, got?: unknown) => { checks++; if (!cond) bad++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` | got ${JSON.stringify(got)?.slice(0, 700)}`}`); };
const eq = (name: string, got: unknown, want: unknown) => ok(name, JSON.stringify(got) === JSON.stringify(want), got);

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (db !== "year") throw new Error("not the throwaway database");
  const S = await import("../src/lib/year-goal-server");
  const D = await import("../src/lib/year-goal-day");
  const N = await import("../src/lib/year-goal-send");
  const W = await import("../src/lib/year-goal-work");
  const R = await import("../src/lib/year-goal-read");
  const P = await import("../src/lib/year-goal-plan");
  const Y = await import("../src/lib/year-goal");
  const M = await import("../src/lib/year-goal-model");
  const T = await import("../src/lib/tasks");
  const { GOAL_NEEDS_PEOPLE } = await import("../src/lib/goal-own");
  const MO = await import("../src/lib/momentum-server");
  const { dateColumn, addDays, todayKey } = await import("../src/lib/life-day");
  const { spanOf, pacedOf } = await import("../src/lib/year-goal-view");
  const { todayOf } = await import("../src/lib/year-goal-page");
  const { fakeModel, sizeAnswer } = await import("./_year-fake");
  const users: string[] = [];
  const at = (day: string, h: number, m = 0) => new Date(Date.parse(`${day}T00:00:00Z`) + (h - 11) * 3_600_000 + m * 60_000);
  const world = (o: Parameters<typeof fakeModel>[0] = { kind: "SKILL" }) => {
    const user = `edges-${randomUUID()}`;
    users.push(user);
    const fake = fakeModel(o);
    const w: { user: string; fake: Fake; clock: Date; deps: import("../src/lib/year-goal-work").YearDeps } = { user, fake, clock: at("2027-01-02", 20), deps: { ask: fake.ask, now: () => w.clock } };
    const run = (id: string, more: object = {}) => W.advanceGoal(user, id, { until: new Date(w.clock.getTime() + 1_800_000), ...more }, w.deps);
    const form = (slot: number, more: object = {}) => ({ slot, words: `The whole thing ${slot} by the end of the year`, reason: "", level: "a beginner", limits: "", hoursPerWeek: 5, days: [1, 2, 3, 4, 5, 6, 7], ...more });
    const draft = async (slot: number, more: object = {}) => {
      const made = await S.createYearGoal(user, form(slot, more), w.clock);
      if (!made.ok) throw new Error(made.error);
      await run(made.value.id);
      return made.value.id;
    };
    const begin = async (slot: number, more: object = {}) => {
      const id = await draft(slot, more);
      const c = await S.confirmYearGoal(user, id, {}, w.clock);
      if (!c.ok) throw new Error(c.error);
      return id;
    };
    const goal = (id: string) => prisma.yearGoal.findUniqueOrThrow({ where: { id } });
    const task = (key: string) => prisma.taskTemplate.findFirst({ where: { userId: user, captureKey: { startsWith: key }, archivedAt: null, completedAt: null } });
    return Object.assign(w, { run, form, draft, begin, goal, task });
  };

  const scenes: Record<string, () => Promise<void>> = {
    // ── The head start brings the proof forward: the tap sees the same day as the page ──
    async share() {
      const w = world({ kind: "LANGUAGE" });
      // Two languages were reached before.
      for (const [i, name] of ["Speak Spanish", "Speak French"].entries()) {
        const old = await prisma.yearGoal.create({ data: { userId: w.user, year: 2025 + i, slot: 0, state: "CLOSED", phase: "LIVE", words: name, reason: "", level: "", hoursPerWeek: 5, days: [1, 2, 3], frame: { kind: "LANGUAGE", theme: "Other", name, activity: "", result: name, because: "x", proof: "x", unit: "", startFigure: null, yearFigure: null, hardPart: "", changed: "", material: [], watch: [], limits: [] }, fieldName: name, fromDay: `${2025 + i}-01-01`, toDay: `${2025 + i}-12-31` } });
        await prisma.yearMonth.create({ data: { goalId: old.id, no: 12, quarter: 4, closes: "YEAR", fromDay: `${2025 + i}-12-01`, toDay: `${2025 + i}-12-31`, draft: {}, state: "PASSED", tries: [{ day: `${2025 + i}-12-30`, passed: true, figure: "", paid: true }] } });
        await prisma.activityEvent.create({ data: { userId: w.user, source: "MILESTONE", sink: "NONE", day: dateColumn("2026-12-30"), occurredAt: at("2026-12-30", 12), xp: 1, dedupeKey: `ms:${Y.proofPayKey(old.id, 12)}` } });
      }
      const id = await w.begin(0, { words: "Speak Italian with my neighbour" });
      await prisma.yearGoal.update({ where: { id }, data: { frame: { ...((await w.goal(id)).frame as object), name: "Speak Italian" } } });
      await w.run(id);
      const { invalidate } = await import("../src/lib/cache");
      invalidate("activity", "life", "progress");
      const share = (await D.yearShares(w.user, w.clock))[id] ?? 0;
      ok("two languages behind it give the third a head start", share > 0, share);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      const g = await w.goal(id);
      const [late, soon] = [Y.proofDayOf(spanOf(m), pacedOf(g)), Y.proofDayOf(spanOf(m), pacedOf(g), share)];
      ok("…so its proof comes sooner", soon! < late!, [soon, late]);
      w.clock = at(soon!, 19);
      const day = await R.loadYearToday(w.user, w.clock);
      eq("the page shows the proof on that day", day.today.map((t) => t.kind), ["proof"]);
      const a = await D.answerProof(w.user, id, m.no, { passed: true, figure: "" }, w.clock);
      ok("…and the answer to it is taken, not called out of date", a.ok && a.value.passed, a);
    },

    // ── Put away while the model writes ──
    async away() {
      const w = world();
      const id = await w.begin(0);
      w.fake.during = async (call) => { if (call === "YEAR") { w.fake.during = null; await S.putAway(w.user, id, w.clock); } };
      await w.run(id);
      w.clock = new Date(w.clock.getTime() + 3_600_000);
      await S.bringBack(w.user, id, w.clock);
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      ok("a goal put away in the middle of a call is planned once it is back", (await w.goal(id)).quarters !== null && m.full !== null, { quarters: (await w.goal(id)).quarters });
    },

    // ── A figure never stays beside a sentence that says another ──
    async figure() {
      const w = world({ kind: "BODY", unit: "km", start: 5, end: 21 });
      const id = await w.draft(0);
      const c = await S.confirmYearGoal(w.user, id, { result: "I run 10 km without stopping", proof: "Run 10 km in the park without stopping." }, w.clock);
      const f = (await w.goal(id)).frame as { yearFigure: number | null; unit: string };
      eq("21 km made 10 by hand is 10 everywhere", [c.ok, f.yearFigure, f.unit], [true, 10, "km"]);
      const frame = { yearFigure: 21, startFigure: 5, unit: "km", result: "I run 21 km", proof: "Run 21 km." } as never as import("../src/lib/year-goal-plan").Frame;
      eq("…none when the new words have none, the same when no figure changed", [P.refigured({ ...frame, result: "I run a race", proof: "Run a race." }, frame).yearFigure, P.refigured({ ...frame, result: "I can run 21 km" }, frame).yearFigure], [null, 21]);
      await w.run(id);
      const over = await S.changeYearGoal(w.user, id, { proof: "Run 12 km in the park without stopping.", result: "I run 12 km without stopping" }, w.clock);
      eq("a change later does the same", [over.ok, ((await w.goal(id)).frame as { yearFigure: number }).yearFigure], [true, 12]);
      const people = await S.changeYearGoal(w.user, id, { because: "I want to kill myself" }, w.clock);
      ok("words that need a person first are stopped there too", !people.ok && people.error === GOAL_NEEDS_PEOPLE, people);
    },

    // ── The same form twice, and one with another line changed ──
    async twice() {
      const w = world();
      const a = await S.createYearGoal(w.user, w.form(0), w.clock);
      const b = await S.createYearGoal(w.user, w.form(0), w.clock);
      const c = await S.createYearGoal(w.user, w.form(0, { level: "I did it for ten years", hoursPerWeek: 2 }), w.clock);
      const rows = await prisma.yearGoal.findMany({ where: { userId: w.user, state: "DRAFT" } });
      ok("sent twice is one goal, and a changed line is not lost", a.ok && b.ok && c.ok && a.value.id === b.value.id && rows.length === 1 && rows[0].level === "I did it for ten years" && rows[0].hoursPerWeek === 2, rows.map((r) => [r.level, r.hoursPerWeek]));
    },

    // ── A goal bigger than its year: counted, chosen, chosen again, and never held up by the count ──
    async size() {
      const w = world({ kind: "SKILL", size: () => sizeAnswer(20) });
      const id = await w.draft(0);
      const calls = (c: string) => w.fake.calls.filter((x) => x.call === c).length;
      const road = async () => ((await w.goal(id)).frame as { road: { choice: string | null; part: number | null } }).road;
      eq("counted once, and it waits for the person", [(await w.goal(id)).phase, calls("SIZE"), calls("FRAME")], ["CHOOSE", 1, 0]);
      const page = (await R.loadYear(w.user, w.clock))!;
      const draft = page.places.find((p) => p.slot === 0)!.draft!;
      ok("the page has what the choice needs", draft.phase === "CHOOSE" && draft.size !== null && draft.size.size.stages.length === 3 && draft.size.year === 2027, draft);
      await w.run(id);
      eq("waiting costs nothing", w.fake.calls.length, 1);
      eq("starting it before the choice is refused", (await S.confirmYearGoal(w.user, id, {}, w.clock)).ok, false);
      eq("nor is a choice that is none", (await S.chooseYearGoal(w.user, id, { choice: "MAYBE" }, w.clock)).ok, false);
      eq("nor another person's", (await S.chooseYearGoal("someone-else", id, { choice: "PART" }, w.clock)).ok, false);
      await S.chooseYearGoal(w.user, id, { choice: "PART" }, w.clock);
      eq("this year's part is taken", [(await w.goal(id)).phase, (await road()).choice], ["FRAME", "PART"]);
      await w.run(id);
      const told = w.fake.calls.find((x) => x.call === "FRAME")!.prompt;
      ok("the plan is for the part", told.includes("What this year ends with: You can do piece") && (await w.goal(id)).phase === "CONFIRM", told.slice(0, 900));
      const shown = (await R.loadYear(w.user, w.clock))!.places.find((p) => p.slot === 0)!.draft!;
      ok("…and where it leads is shown before it starts", shown.road.length > 1 && shown.chosen && shown.sized.length === 0, [shown.road, shown.sized]);
      await S.chooseYearGoal(w.user, id, { choice: "AGAIN" }, w.clock);
      eq("it can be chosen again", [(await w.goal(id)).phase, calls("SIZE")], ["CHOOSE", 1]);
      await S.chooseYearGoal(w.user, id, { choice: "ALL", hoursPerWeek: 20 }, w.clock);
      const all = await w.goal(id);
      eq("with the time it needs all of it is planned, and nothing is counted again", [all.phase, all.hoursPerWeek, (await road()).choice, calls("SIZE")], ["FRAME", 20, null, 1]);
      await w.run(id);
      const c = await S.confirmYearGoal(w.user, id, {}, w.clock);
      eq("and it starts", [c.ok, (await w.goal(id)).state], [true, "LIVE"]);

      for (const [name, give, n] of [["refused twice", "GARBAGE", 2], ["no answer twice", "TIMEOUT", 2]] as const) {
        const b = world();
        b.fake.next.push(...Array.from({ length: n }, () => ({ call: "SIZE", give })));
        const made = await S.createYearGoal(b.user, b.form(0), b.clock);
        if (!made.ok) throw new Error(made.error);
        // In one go, the clock standing still: the person is waiting for it.
        await b.run(made.value.id);
        eq(`…after ${name} without a wait`, [b.fake.calls.filter((x) => x.call === "SIZE").length, b.fake.calls.filter((x) => x.call === "FRAME").length], [2, 1]);
        const g = await b.goal(made.value.id);
        eq(`a count ${name} holds nothing up`, [g.phase, (g.frame as { road?: unknown }).road ?? null], ["CONFIRM", null]);
      }
    },

    // ── It asks, is answered, and counts ──
    async asked() {
      let k = 0;
      const w = world({ kind: "SKILL", size: () => (k++ ? sizeAnswer(20) : { status: "ASK", questions: [{ text: "Which piece?", options: [] }], why: "" }) });
      const id = await w.draft(0);
      eq("it may ask before it counts", (await w.goal(id)).phase, "ASK");
      await S.answerYearGoal(w.user, id, ["The first one"]);
      eq("…and counts once it is answered", (await w.goal(id)).phase, "SIZE");
      await w.run(id);
      eq("two questions to it, and the person's choice", [w.fake.calls.map((x) => x.call), (await w.goal(id)).phase], [["SIZE", "SIZE"], "CHOOSE"]);
      ok("it was told the answer", w.fake.calls[1].prompt.includes("The first one"));
      const more = { level: "a beginner" };
      await S.createYearGoal(w.user, w.form(0, { ...more, words: "The whole other thing 0 by the end of the year" }), w.clock);
      eq("another wish has none of the old one's answers, and is counted", [(await w.goal(id)).answers, (await w.goal(id)).phase], [[], "SIZE"]);
    },

    // ── A goal that fitted in March and is started in October ──
    async late() {
      const w = world({ kind: "SKILL", size: () => sizeAnswer(5) });
      w.clock = at("2027-03-01", 20);
      const id = await w.draft(0);
      eq("it fits, and nothing is asked", [(await w.goal(id)).phase, w.fake.calls.map((x) => x.call)], ["CONFIRM", ["SIZE", "FRAME"]]);
      w.clock = at("2027-10-20", 20);
      const draft = (await R.loadYear(w.user, w.clock))!.places.find((p) => p.slot === 0)!.draft!;
      ok("the page says what has changed, and not that they chose it", draft.chosen && /Less of the year is left/.test(draft.sized[0] ?? ""), draft.sized);
      const typed = await S.confirmYearGoal(w.user, id, { because: "My mother will hear it at last." }, w.clock);
      ok("with another line typed they are told first, and nothing is lost", !typed.ok && /Choose again first/.test(typed.error) && (await w.goal(id)).phase === "CONFIRM", typed);
      await S.confirmYearGoal(w.user, id, {}, w.clock);
      const g = await w.goal(id);
      eq("started too late for it, it is chosen first, and says why", [g.state, g.phase, (g.frame as { moved?: string }).moved], ["DRAFT", "CHOOSE", "LESS"]);
      await S.chooseYearGoal(w.user, id, { choice: "ALL" }, w.clock);
      await w.run(id);
      await S.confirmYearGoal(w.user, id, {}, w.clock);
      eq("chosen, it starts", (await w.goal(id)).state, "LIVE");
      // The day it was for is over: a new end for the year doesn't get past that.
      const o = world({ kind: "SKILL", size: () => ({ ...(sizeAnswer(20) as object), day: "on 18 September", month: 9, date: 18 }) });
      o.clock = at("2027-06-01", 20);
      const made = await S.createYearGoal(o.user, o.form(0, { words: "Play the whole thing at the wedding on 18 September" }), o.clock);
      const wed = made.ok ? made.value.id : "";
      await o.run(wed);
      if ((await o.goal(wed)).phase === "CHOOSE") { await S.chooseYearGoal(o.user, wed, { choice: "ALL" }, o.clock); await o.run(wed); }
      o.clock = at("2027-09-20", 20);
      const over = await S.confirmYearGoal(o.user, wed, { result: "I play half of it at the wedding." }, o.clock);
      ok("with its day over they are told that, whatever they typed", !over.ok && /The day this was for has passed/.test(over.error) && (await o.goal(wed)).phase === "CONFIRM", [over, (await o.goal(wed)).phase]);
      await S.confirmYearGoal(o.user, wed, {}, o.clock);
      eq("…and asked once more", [(await o.goal(wed)).phase, ((await o.goal(wed)).frame as { moved?: string }).moved], ["CHOOSE", "DAY"]);
      // The same, but they wrote the year's end themselves before they tapped: it stands.
      const v = world({ kind: "SKILL", size: () => sizeAnswer(5) });
      v.clock = at("2027-03-01", 20);
      const own = await v.draft(0);
      v.clock = at("2027-10-20", 20);
      await S.confirmYearGoal(v.user, own, { result: "I do the first page alone." }, v.clock);
      const kept = await v.goal(own);
      eq("what they typed on the page is never thrown away", [kept.state, (kept.frame as { result: string }).result], ["LIVE", "I do the first page alone."]);
    },

    // ── A step that is sent back: another in its place, twice; then it is put right, and its day is never empty ──
    async placed() {
      const bad = { objection: "No hall was named.", serious: true, danger: true, falseIn: "STEP", mend: "Do the first piece once, then the second, and say where you stopped.", mendRight: "You can say at which note you stopped.", mendWhy: "With the stop unknown the proof breaks there again." };
      const w = world({ kind: "SKILL", judge: (i, n, of) => (n === 1 && i === 1 ? bad : n > 1 && of === 1 ? bad : {}) });
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      const rows = await prisma.yearStep.findMany({ where: { goalId: id, monthNo: 1 }, orderBy: { n: "asc" } });
      const kept = rows.filter((r) => r.state !== "DROPPED");
      const day = (r: (typeof rows)[number]) => (r.body as { day?: string }).day ?? "";
      const back = rows.filter((r) => r.note.startsWith("refused"));
      ok("the steps are in the order of their days, none missing between them", kept.length > 2 && kept.every((r, k) => r.n === k + 1 && (k === 0 || day(r) >= day(kept[k - 1]))), kept.map((r) => [r.n, day(r)]));
      ok("the one sent back was written again for the same day, twice", back.length === 2 && back.every((r) => day(r) === day(kept[1]) && r.minutes === kept[1].minutes) && back.every((r) => r.n > kept[kept.length - 1].n || r.n > 2), back.map((r) => [r.n, day(r), r.minutes]));
      eq("the third time it is put right instead of left out, with what goes with it", (({ do: a, rightWhen: b, because: c }) => [a, b, c])(kept[1].body as { do: string; rightWhen: string; because: string }), [bad.mend, bad.mendRight, bad.mendWhy]);
      const asks = w.fake.calls.filter((x) => x.call === "STEPS");
      const again = asks.filter((x) => /No hall was named/.test(x.note ?? ""));
      const first = (kept[0].body as { title: string; do: string }).do;
      ok("the writer saw what was said against it, and the steps that stand around it", again.length === 2 && again.every((x) => x.prompt.includes(first)), asks.map((x) => [x.note?.slice(0, 300), x.prompt.includes(first)]));
    },

    // ── Sent back in one line, and again in the line written anew ──
    async anew() {
      const no = { objection: "No hall was named.", serious: true, falseIn: "STEP" };
      const w = world({ kind: "SKILL", judge: (i, n) => (i === 1 && (n === 1 || n === 3) ? no : {}) });
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      await prisma.yearGoal.update({ where: { id }, data: { staleAt: w.clock, rewroteDay: null } });
      await w.run(id);
      // Three times a day is the most steps are written: the place is filled the next morning.
      w.clock = at(addDays(todayKey(w.clock), 1), 9);
      await w.run(id);
      const rows = await prisma.yearStep.findMany({ where: { goalId: id, monthNo: 1 }, orderBy: { n: "asc" } });
      const kept = rows.filter((r) => r.state !== "DROPPED").map((r) => (r.body as { day: string }).day);
      ok("the line was written anew", rows.some((r) => r.note === "written anew") && w.fake.calls.filter((x) => x.call === "STEPS").length === 4, w.fake.calls.map((x) => x.call));
      eq("its steps are in the order of their days, none twice and none lost", kept, [...new Set(kept)].sort());
      ok("and the day sent back in it has its step", rows.filter((r) => r.note.startsWith("refused")).every((r) => kept.includes((r.body as { day: string }).day)) && rows.some((r) => r.note.startsWith("refused")), rows.map((r) => [r.n, (r.body as { day: string }).day, r.note]));
    },

    // ── Money for a year of every day ──
    async purse() {
      const no = { objection: "No hall was named.", serious: true, falseIn: "STEP" };
      const w = world({ kind: "KNOW", judge: (i, n) => (i === 1 && n === 1 ? no : {}) });
      const id = await w.begin(0);
      await w.run(id);
      const calls = () => w.fake.calls.filter((x) => x.call === "STEPS").length;
      eq("one step sent back is not written again by itself when the year's money is short", calls(), 1);
      await prisma.yearGoal.update({ where: { id }, data: { staleAt: w.clock } });
      await w.run(id);
      eq("nor is the line, for a word about how it went", calls(), 1);
      await S.changeYearGoal(w.user, id, { hoursPerWeek: 3 }, w.clock);
      await w.run(id);
      eq("…but it is for days that have less time now", calls(), 2);
      const rows = await prisma.yearStep.findMany({ where: { goalId: id, state: "WAITING" }, orderBy: { n: "asc" } });
      await prisma.yearGoal.update({ where: { id }, data: { hoursPerWeek: 7, rewroteDay: null } });
      await prisma.yearStep.updateMany({ where: { goalId: id, state: "WAITING" }, data: { minutes: 60 } });
      for (const [k, d] of [[0, "2027-01-03"], [1, "2027-01-04"]] as const) await prisma.yearStep.update({ where: { id: rows[k].id }, data: { state: "DONE", doneDay: d } });
      w.clock = at("2027-01-04", 20);
      for (const k of [0, 1]) await D.sayStep(w.user, id, rows[k].n, { open: true }, w.clock);
      await w.run(id);
      const now = await prisma.yearStep.findMany({ where: { goalId: id, state: "WAITING", extra: null } });
      ok("…and for days that twice held too much", calls() === 3 && now.every((s) => s.minutes === 40), [calls(), now.map((s) => s.minutes)]);
    },

    // ── Not all of it, twice ──
    async open() {
      const w = world({ kind: "KNOW" });
      const id = await w.begin(0, { hoursPerWeek: 6, days: [1, 3, 5] });
      await w.run(id);
      const rows = await prisma.yearStep.findMany({ where: { goalId: id }, orderBy: { n: "asc" } });
      for (const [k, d] of [[0, "2027-01-04"], [1, "2027-01-06"]] as const) await prisma.yearStep.update({ where: { id: rows[k].id }, data: { state: "DONE", doneDay: d } });
      w.clock = at("2027-01-06", 20);
      const say = (n: number, more: object) => D.sayStep(w.user, id, n, { said: "RIGHT", recorded: "", ...more }, w.clock);
      ok("a word that is no yes is none", (await say(1, { open: "yes" })).ok && !(((await prisma.yearStep.findUniqueOrThrow({ where: { id: rows[0].id } })).body as { open?: boolean }).open));
      await say(1, { open: true });
      eq("once changes nothing", (await w.goal(id)).staleAt, null);
      await say(2, { open: true });
      ok("twice, and what waits is written anew", (await w.goal(id)).staleAt !== null);
      await w.run(id);
      const next = await prisma.yearStep.findMany({ where: { goalId: id, state: "WAITING" } });
      ok("…for days with less in them", next.length > 0 && next.every((s) => s.minutes === 85 && (s.body as { short?: string }).short === "TIME"), next.map((s) => s.minutes));
      const told = w.fake.calls.filter((x) => x.call === "STEPS").at(-1)!.prompt;
      ok("…and told why", told.includes("NOT ALL OF IT: I ran out of time"));
      const n = w.fake.calls.length;
      await w.run(id);
      eq("and that is that: nothing is written again", w.fake.calls.length, n);
    },

    // ── A test that asks for what isn't there ──
    async offer() {
      const w = world({ kind: "KNOW", cannot: (p) => (p.includes("the book names no such rule") ? { words: "from start to end", instead: "as far as the book goes", said: "the book names no such rule", why: "NOT_THERE" } : { words: "", instead: "", said: "", why: "NONE" }) });
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      const first = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, n: 1 } });
      await prisma.yearStep.update({ where: { id: first.id }, data: { state: "DONE", doneDay: "2027-01-04", recorded: "the book names no such rule" } });
      w.clock = at("2027-02-01", 9);
      await D.syncYearGoal(w.user, id, w.clock, 0);
      await w.run(id);
      const feb = async () => (await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id, no: 2 } }));
      const has = async () => ((await feb()).full as { offer?: object; proof: string } | null);
      ok("it is offered, and the proof stays as it was", Boolean((await has())?.offer) && (await has())!.proof.includes("from start to end"), await has());
      eq("nobody else can take it", (await S.answerOffer("someone-else", id, 2, true)).ok, false);
      const calls = w.fake.calls.length;
      const copies = async () => { const [g, ms] = [await w.goal(id), await prisma.yearMonth.findMany({ where: { goalId: id, no: { gte: 2 } } })]; return [(g.frame as { proof: string }).proof, ...(g.quarters as { proof: string }[]).map((q) => q.proof), ...ms.flatMap((m) => [(m.draft as { proof: string }).proof, ...(m.full ? [(m.full as { proof: string }).proof] : [])])]; };
      const before = await copies();
      const row = (await feb());
      ok("no thank you: it goes, and no word of any test changes", (await S.answerOffer(w.user, id, 2, false)).ok && (await has())!.offer === undefined && JSON.stringify(await copies()) === JSON.stringify(before), await copies());
      await prisma.yearMonth.update({ where: { id: row.id }, data: { full: row.full as object } });
      // A plan that is being written this minute was asked for with the old words.
      await prisma.yearWork.create({ data: { goalId: id, call: "PLAN", period: "Q9", rev: (await w.goal(id)).rev, lease: "x", leaseUntil: new Date(w.clock.getTime() + 60_000), tries: 1 } });
      const both = await Promise.all([S.answerOffer(w.user, id, 2, true), S.answerOffer(w.user, id, 2, true)]);
      ok("yes, tapped twice, is one answer", both.every((r) => r.ok) && (await has())!.offer === undefined, [both, await has()]);
      const after = await copies();
      ok("…and every test ahead has the new words, all of it", after.length === before.length && after.length > 12 && after.every((p) => p.includes("as far as the book goes") && !p.includes("from start to end")), after);
      eq("…and what was being written with the old ones doesn't save", await prisma.yearWork.findFirst({ where: { goalId: id, period: "Q9" }, select: { lease: true, tries: true } }), { lease: null, tries: 0 });
      await prisma.yearWork.deleteMany({ where: { goalId: id, period: "Q9" } });
      await w.run(id);
      ok("the plan isn't written again for it", w.fake.calls.slice(calls).every((x) => x.call !== "YEAR" && x.call !== "PLAN" && x.call !== "QUARTER"), w.fake.calls.slice(calls).map((x) => x.call));
      eq("January, which is over, keeps its words", ((await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id, no: 1 } })).full as { proof: string }).proof.includes("as far as the book goes"), false);
    },

    // ── Something small of a later year, and a step not got through, as the person meets them ──
    async small() {
      const w = world({ kind: "SKILL", size: () => sizeAnswer(20), early: () => ({ part: "Showing it", what: "one dated guess", do: "Write which of two sketches a stranger will like more, and ask one.", lost: "a year of guesses" }) });
      const id = await w.draft(0, { hoursPerWeek: 6, days: [1, 3, 6] });
      await S.chooseYearGoal(w.user, id, { choice: "PART" }, w.clock);
      await w.run(id);
      const shown = (await R.loadYear(w.user, w.clock))!.places.find((p) => p.slot === 0)!.draft!.frame!;
      ok("it is asked for, read, and shown before the start", shown.early?.what === "One dated guess" && w.fake.calls.some((x) => x.call === "FRAME" && /early/.test(x.prompt)), [shown.early, shown.needs]);
      const twin = world({ kind: "SKILL", size: () => sizeAnswer(20), early: () => ({ part: "Showing it", what: "one dated guess", do: "Write which of two sketches a stranger will like more, and ask one.", lost: "a year of guesses" }) });
      const no = await twin.draft(0, { hoursPerWeek: 6, days: [1, 3, 6] });
      await S.chooseYearGoal(twin.user, no, { choice: "PART" }, twin.clock);
      await twin.run(no);
      await S.confirmYearGoal(twin.user, no, { early: false }, twin.clock);
      eq("unticked, it is gone for good", ((await twin.goal(no)).frame as { early?: object }).early ?? null, null);
      await S.confirmYearGoal(w.user, id, {}, w.clock);
      await w.run(id);
      const seen: string[] = [];
      let noted = 0;
      for (let d = "2027-01-04"; d <= "2027-01-17"; d = addDays(d, 1)) {
        w.clock = at(d, 9);
        await w.run(id);
        const l = (await D.syncYearGoal(w.user, id, w.clock, 0))!;
        const t = todayOf(l, d);
        if (t?.beside) { seen.push(d); ok(`the morning's message has it too (${d})`, N.dueOf(l, d).some((x) => x.level === "DAY" && x.body.includes("Also today, 10 minutes: Write which"))); }
        const task = await w.task(`yg:${id}`);
        if (task?.note?.includes("Also today, 10 minutes: Write which")) noted++;
        if (!t || t.kind !== "step") continue;
        if (!task) { ok("there is a task for it", false, d); continue; }
        await T.completeInstanceCore(w.user, task.id, { now: w.clock });
        const a = await D.afterYearTick(w.user, task.id, w.clock);
        if (a?.done && d === "2027-01-09") {
          await D.sayStep(w.user, id, a.n, { said: "RIGHT", recorded: "", open: true }, w.clock);
          const next = todayOf((await D.syncYearGoal(w.user, id, at("2027-01-11", 9), 0))!, "2027-01-11");
          const more = await D.nextStepNow(w.user, id, w.clock);
          const second = await w.task(`yg:${id}`);
          ok("the next one on the same day doesn't bring the small thing twice", more.ok && Boolean(second?.note) && !second!.note!.includes("Also today"), [more, second?.note]);
          ok("a step not got through is spoken of on the next one", Boolean(next?.unfinished?.startsWith("You didn't get through")) && next!.extra === null, next);
        }
      }
      eq("the week's longest day has it, once a week, on its task as well", [seen, noted], [["2027-01-09", "2027-01-16"], 2]);
      const topics = async (m: number) => (((await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id, no: m } })).full as { topics: { name: string; beside?: boolean }[] }).topics);
      ok("and its month has cards for something of a later year", (await topics(1)).some((t) => t.beside), await topics(1));
    },

    // ── A step's task moved by hand to the day that has the small thing ──
    async noted() {
      const w = world({ kind: "SKILL", size: () => sizeAnswer(20), early: () => ({ part: "Showing it", what: "one dated guess", do: "Write which of two sketches a stranger will like more, and ask one.", lost: "a year of guesses" }) });
      const id = await w.draft(0, { hoursPerWeek: 6, days: [1, 3, 6] });
      await S.chooseYearGoal(w.user, id, { choice: "PART" }, w.clock);
      await w.run(id);
      await S.confirmYearGoal(w.user, id, {}, w.clock);
      await w.run(id);
      w.clock = at("2027-01-06", 9);
      await w.run(id);
      await D.syncYearGoal(w.user, id, w.clock, 0);
      const before = await w.task(`yg:${id}`);
      await prisma.taskTemplate.update({ where: { id: before!.id }, data: { planDay: new Date("2027-01-09T00:00:00Z") } });
      const l = await D.syncYearGoal(w.user, id, at("2027-01-09", 9), 0);
      const after = await w.task(`yg:${id}`);
      eq("its task says what the card says, on the day it was moved to", [Boolean(before?.note?.includes("Also today")), Boolean(todayOf(l!, "2027-01-09")?.beside), after?.id === before?.id, Boolean(after?.note?.includes("Also today"))], [false, true, true, true]);
    },

    // ── "Another: it's too hard" on a body's day of code's own ──
    async eased() {
      const w = world({ kind: "BODY" });
      const id = await w.begin(0, { hoursPerWeek: 6, days: [1, 3, 6] });
      await w.run(id);
      await prisma.yearStep.updateMany({ where: { goalId: id }, data: { state: "DROPPED", openDay: null } });
      const top = (await prisma.yearStep.findFirstOrThrow({ where: { goalId: id }, orderBy: { n: "desc" } })).n;
      await prisma.yearStep.createMany({ data: ["2027-01-06", "2027-01-09", "2027-01-11"].map((day, i) => ({ goalId: id, n: top + 1 + i, monthNo: 1, rev: 1, minutes: 60, state: "DONE", said: "RIGHT", doneDay: day, body: { title: "Easy run, 5 km", do: "5 km", rightWhen: "r", because: "b", tip: "", part: "a", load: { amount: 5, unit: "km", effort: "EASY" } } })) });
      const day = at("2027-01-13", 9);
      const one = (await D.syncYearGoal(w.user, id, day, 0))!.want as { step: { n: number; body: unknown } } | null;
      const km = (b: unknown): number | undefined => (b as { load?: { amount: number } }).load?.amount;
      const r = await D.anotherStep(w.user, id, one!.step.n, "HARD", day);
      const two = (await D.syncYearGoal(w.user, id, day, 0))!.want as { step: { n: number; body: unknown } } | null;
      ok("gives a smaller one, and it stays when the day is read again", r.ok && km(two?.step.body)! < km(one!.step.body)! * 0.75 && km(((await D.syncYearGoal(w.user, id, at("2027-01-13", 15), 0))!.want as typeof two)?.step.body) === km(two?.step.body), [r, km(one?.step.body), km(two?.step.body)]);
    },

    // ── An ache on a goal of short days ──
    async ached() {
      const w = world({ kind: "SKILL" });
      const id = await w.begin(0, { hoursPerWeek: 3, days: [1, 3, 5] });
      await w.run(id);
      const one = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, n: 1 } });
      await prisma.yearStep.update({ where: { id: one.id }, data: { state: "DONE", doneDay: "2027-01-04" } });
      await D.sayStep(w.user, id, 1, { said: "RIGHT", recorded: "my wrist was a bit sore" }, w.clock);
      eq("nothing that waits is too long for it, so nothing is paid for again", (await w.goal(id)).staleAt, null);
    },

    // ── A tap says it too, and only a body is laid off for it ──
    async tapped() {
      const w = world({ kind: "SKILL" });
      const id = await w.begin(0, { hoursPerWeek: 5.5, days: [1, 3, 6], times: { 1: 60, 3: 60, 6: 210 } });
      await w.run(id);
      const one = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, n: 1 } });
      await prisma.yearStep.update({ where: { id: one.id }, data: { state: "DONE", doneDay: "2027-01-04" } });
      w.clock = at("2027-01-04", 20);
      await D.sayStep(w.user, id, 1, { said: "HURT", recorded: "" }, w.clock);
      await w.run(id);
      const sat = () => prisma.yearStep.findFirst({ where: { goalId: id, state: "WAITING", extra: null, body: { path: ["day"], equals: "2027-01-09" } } });
      eq("It hurt: the Saturday is two hours, and the goal goes on", [(await sat())?.minutes, (await w.goal(id)).hurtAt], [120, null]);
      // Three done with nothing said of it: it is over, and the Saturday after is whole again.
      await prisma.yearStep.updateMany({ where: { goalId: id, n: 1 }, data: { said: "RIGHT" } });
      w.clock = at("2027-01-05", 20);
      await w.run(id);
      eq("…left as it is while it is days away", (await sat())?.minutes, 120);
      w.clock = at("2027-01-07", 20);
      await w.run(id);
      eq("…and whole again once nothing hurts", (await sat())?.minutes, 210);
      const calls = w.fake.calls.length;
      await w.run(id);
      eq("…written once for it, not again", w.fake.calls.length, calls);
    },

    // ── A step that nobody has read over yet is not put before the person ──
    async unread() {
      const w = world();
      w.clock = at("2027-01-04", 9);
      const id = await w.begin(0);
      w.clock = at("2027-01-05", 9);
      // One piece at a time with the page open, as the page asks for them.
      for (let k = 0; k < 20; k++) {
        await w.run(id, { max: 1 });
        await D.syncYearGoal(w.user, id, w.clock, 0, { floor: false });
        const last = w.fake.calls[w.fake.calls.length - 1]?.call;
        if (last === "STEPS") break;
      }
      const standing = () => prisma.yearStep.count({ where: { goalId: id, state: "OPEN" } });
      const written = await prisma.yearStep.count({ where: { goalId: id, state: "WAITING", extra: null } });
      eq("just written, none of them stands yet, nor one of code's own", [written > 0, await standing()], [true, 0]);
      await D.syncYearDay(w.user, w.clock);
      eq("…not by another page either", await standing(), 0);
      const planning = async () => (await R.loadYear(w.user, w.clock))?.places[0].live?.planning ?? null;
      eq("…the page still says that it is being planned, and asks on", await planning(), "STEPS");
      const later = new Date(w.clock.getTime() + 11 * 60_000);
      await w.run(id, { max: 1 });
      eq("…then they are read over, all of them", [w.fake.calls[w.fake.calls.length - 1].call, await prisma.yearStep.count({ where: { goalId: id, state: "WAITING", extra: null } })], ["CHECK", written]);
      await D.syncYearGoal(w.user, id, w.clock, 0, { floor: false });
      eq("…and the first one stands", await standing(), 1);
      eq("…and the page has nothing left to ask for", await planning(), null);
      // Nobody reads them over (Google is silent): they are not kept from the person for longer than that.
      await prisma.yearWork.deleteMany({ where: { goalId: id, call: "CHECK" } });
      await prisma.yearStep.updateMany({ where: { goalId: id, state: "OPEN" }, data: { state: "WAITING", openDay: null } });
      await D.syncYearGoal(w.user, id, w.clock, 0, { floor: false });
      const held = await standing();
      await D.syncYearGoal(w.user, id, later, 0, { floor: false });
      eq("…for ten minutes at most", [held, await standing()], [0, 1]);
    },

    // ── What the person wrote of a sore wrist makes the next long days shorter, and no other ──
    async wrist() {
      const times = { 1: 60, 3: 60, 6: 210 };
      for (const [name, note, longest] of [["sore", "my wrist was sore after 40 minutes", 120], ["well", "the wrist did not hurt", 210]] as const) {
        const w = world({ kind: "SKILL" });
        const id = await w.begin(0, { hoursPerWeek: 5.5, days: [1, 3, 6], times });
        await w.run(id);
        const before = await prisma.yearStep.findMany({ where: { goalId: id, monthNo: 1, state: { not: "DROPPED" } }, orderBy: { n: "asc" } });
        for (const s of before) await prisma.yearStep.update({ where: { id: s.id }, data: { state: "DONE", doneDay: (s.body as { day: string }).day, recorded: note } });
        const last = (before[before.length - 1].body as { day: string }).day;
        w.clock = at(addDays(last, 1), 20);
        await w.run(id);
        const after = await prisma.yearStep.findMany({ where: { goalId: id, state: "WAITING", n: { gt: before.length } } });
        const long = after.filter((s) => new Date(`${(s.body as { day?: string }).day}T00:00:00Z`).getUTCDay() === 6);
        ok(`${name}: the next Saturdays have ${longest} minutes`, long.length > 0 && long.every((s) => s.minutes === longest) && after.every((s) => s.minutes === 60 || long.includes(s)), after.map((s) => [(s.body as { day?: string }).day, s.minutes, s.monthNo]));
      }
    },

    // ── …and the long day that is written already, from one word on the first step ──
    async waiting() {
      const w = world({ kind: "SKILL" });
      const id = await w.begin(0, { hoursPerWeek: 5.5, days: [1, 3, 6], times: { 1: 60, 3: 60, 6: 210 } });
      await w.run(id);
      const sat = () => prisma.yearStep.findFirst({ where: { goalId: id, state: "WAITING", extra: null, body: { path: ["day"], equals: "2027-01-09" } } });
      eq("the Saturday is written, at its full length", (await sat())?.minutes, 210);
      const one = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, n: 1 } });
      await prisma.yearStep.update({ where: { id: one.id }, data: { state: "DONE", doneDay: "2027-01-04" } });
      w.clock = at("2027-01-04", 20);
      await S.changeYearGoal(w.user, id, { muted: false }, w.clock);
      await prisma.yearGoal.update({ where: { id }, data: { rewroteDay: "2027-01-03" } });
      const steps = () => w.fake.calls.filter((x) => x.call === "STEPS").length;
      const calls = steps();
      await D.sayStep(w.user, id, 1, { said: "RIGHT", recorded: "done" }, w.clock);
      await w.run(id);
      eq("a step that went right writes nothing anew", [steps() - calls, (await sat())?.minutes], [0, 210]);
      await D.sayStep(w.user, id, 1, { said: "RIGHT", recorded: "stopped because my wrist hurt" }, w.clock);
      await w.run(id);
      eq("the wrist makes it shorter, though the line was written the day before", (await sat())?.minutes, 120);
      const after = steps();
      eq("…in one rewrite", after - calls, 1);
      await D.sayStep(w.user, id, 1, { recorded: "stopped because my wrist hurt a lot" }, w.clock);
      await w.run(id);
      eq("told once, it is paid for once", steps(), after);
    },

    // ── A draft over New Year, and the December rule ──
    async newYear() {
      const w = world();
      w.clock = at("2026-11-20", 20);
      const id = await w.draft(0);
      w.clock = at("2027-01-02", 20);
      const c = await S.confirmYearGoal(w.user, id, {}, w.clock);
      const g = await w.goal(id);
      eq("a draft of November started in January is for the new year", [c.ok, g.year, g.fromDay, g.toDay], [true, 2027, "2027-01-03", "2027-12-31"]);
      // Counted for the year that is over: a part of it, or what no longer fits, is chosen again; the rest starts as it is.
      for (const [name, times, choice, want] of [["a part", 60, "PART", "CHOOSE"], ["all of it, knowing", 60, "ALL", "LIVE"]] as const) {
        const b = world({ kind: "SKILL", size: () => sizeAnswer(times) });
        b.clock = at("2026-06-20", 20);
        const big = await b.draft(0);
        eq(`${name}: too big stops for the person, with nothing framed yet`, [(await b.goal(big)).phase, b.fake.calls.filter((x) => x.call === "FRAME").length], ["CHOOSE", 0]);
        await S.chooseYearGoal(b.user, big, { choice }, b.clock);
        await b.run(big);
        b.clock = at("2027-01-02", 20);
        await S.confirmYearGoal(b.user, big, {}, b.clock);
        const now = await b.goal(big);
        eq(`${name}: started a year later`, [now.phase, now.year, (now.frame as { moved?: string }).moved ?? null, (now.frame as { road: { year: number } }).road.year], [want, 2027, want === "CHOOSE" ? "YEAR" : null, 2027]);
      }
      w.clock = at("2027-12-10", 20);
      const next = await w.draft(0, { words: "Next year's own goal" });
      const d = await S.confirmYearGoal(w.user, next, {}, w.clock);
      eq("in December the next one waits for its year", [d.ok, (await w.goal(next)).year, (await w.goal(next)).fromDay], [true, 2028, "2028-01-01"]);
      const page = (await R.loadYear(w.user, w.clock))!;
      const main = page.places.find((p) => p.slot === 0)!;
      eq("the page shows both", [main.live?.id, main.next?.id], [id, next]);
      eq("…and the other pages name this year's alone", (await R.yearBriefs(w.user, w.clock)).map((b) => b.slot), [0]);
    },

    // ── Before anything is planned, the first step is the year's own proof ──
    async floor() {
      const w = world();
      const id = await w.begin(0);
      w.clock = at("2027-01-03", 8);
      const day = await R.loadYearToday(w.user, w.clock);
      const proof = ((await w.goal(id)).frame as { proof: string }).proof;
      ok("it says the year's proof, whole, and why", day.today.length === 1 && day.today[0].do.startsWith(proof.slice(0, 40)) && /year's proof/.test(day.today[0].title) && !/again/i.test(day.today[0].do), day.today);
    },

    // ── Google says no for days ──
    async google() {
      const w = world();
      const id = await w.begin(0);
      const answer = w.fake.ask;
      const quota = `{"error":{"code":429,"message":"Your project is temporarily rate-limited to prevent exceeding its monthly spending cap.","status":"RESOURCE_EXHAUSTED"}}`;
      w.deps.ask = (async () => { const r = await M.askYear({ models: { generateContent: async () => { throw new Error(quota); } } } as never, { call: "YEAR", prompt: "x", schema: {}, maxTokens: 9 } as never, "", 1); return r; }) as never;
      const gaps: number[] = [];
      for (let i = 0; i < 12; i++) {
        await w.run(id);
        const row = await prisma.yearWork.findFirstOrThrow({ where: { goalId: id, call: "YEAR" } });
        gaps.push(Math.round((row.nextAt!.getTime() - w.clock.getTime()) / 60_000));
        w.clock = new Date(row.nextAt!.getTime() + 60_000);
      }
      const row = await prisma.yearWork.findFirstOrThrow({ where: { goalId: id, call: "YEAR" } });
      const held = await prisma.yearCall.aggregate({ where: { userId: w.user, call: "YEAR" }, _sum: { usd: true } });
      eq("twelve refusals use up no try and no money, and it is never more than six hours to the next", [row.tries, held._sum.usd, Math.max(...gaps)], [0, 0, 360]);
      w.clock = new Date(row.nextAt!.getTime() - 60_000);
      const said = R.ranOf(await w.run(id));
      ok("the page says whose limit it is, on a later visit too, and doesn't keep asking", /your Google project/.test(said.error ?? "") && !said.more && !said.wait, said);
      eq("…and never a server's own words", [R.ranOf({ did: 1, stopped: "WAIT", error: '{"error":{"code":500}}' })].map((x) => [x.wait, /code|500/.test(x.error ?? "")]), [[false, false]]);
      w.deps.ask = answer;
      w.clock = new Date(w.clock.getTime() + 7 * 3_600_000);
      await w.run(id);
      ok("when it answers again the plan is made", (await w.goal(id)).quarters !== null);
    },
    // ── No answer at all may have been billed: it stays at its most ──
    async silent() {
      const w = world();
      const id = await w.begin(0);
      w.fake.next.push({ call: "YEAR", give: "TIMEOUT" });
      await w.run(id);
      const held = await prisma.yearCall.aggregate({ where: { userId: w.user, call: "YEAR" }, _sum: { usd: true } });
      ok("a call nobody answered stays written down at its most", (held._sum.usd ?? 0) > 0, held);
    },

    // ── Material that had to be chosen ──
    async material() {
      const frame = { material: [{ name: "The song", known: false }], kind: "SKILL" } as never as import("../src/lib/year-goal-plan").Frame;
      const goal = { ...(await (async () => { const w = world(); return w.goal(await w.begin(0)); })()) };
      const step = (state: string, recorded: string) => ({ n: 1, monthNo: 1, state, said: "RIGHT", recorded, note: "", body: { title: "Choose", do: "Choose the song you will sing and write its name down.", rightWhen: "r", because: "b", tip: "", part: "x", load: null }, extra: null, doneDay: "2027-01-03" });
      const of = (s: object) => W.contextOf({ goal, months: [], steps: [s] } as never, frame).frame.material[0];
      eq("a song is open until the step that chose it is done, then it is known by its name", [of(step("OPEN", "")).known, of(step("DONE", "Blackbird"))], [false, { name: "The song (Blackbird)", known: true }]);
    },

    // ── Moved by hand, skipped by hand, brought back by hand ──
    async hands() {
      const w = world();
      // Monday, Wednesday and Friday: 29 January is a Friday.
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      w.clock = at("2027-01-04", 9);
      await D.syncYearDay(w.user, w.clock);
      const t = (await w.task(`yg:${id}:`))!;
      await T.archiveCore(w.user, t.id, w.clock);
      await D.syncYearDay(w.user, at("2027-01-06", 9));
      const s = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, state: "SKIPPED" } });
      ok("a step taken off is off on the day it stood, read two days later too", s.note.includes("2027-01-04"), s.note);
      const again = await w.task(`yg:${id}:`);
      ok("…and the next one stands on its next day", again !== null && again.id !== t.id, again);
      await T.unarchiveCore(w.user, t.id, at("2027-01-06", 10));
      await D.syncYearDay(w.user, at("2027-01-06", 10));
      const open = await prisma.yearStep.findMany({ where: { goalId: id, state: "OPEN" } });
      const tasks = await prisma.taskTemplate.count({ where: { userId: w.user, captureKey: { startsWith: `yg:${id}:` }, archivedAt: null, completedAt: null } });
      eq("brought back by hand it stands again, and it alone", [open.map((x) => x.n), tasks], [[s.n], 1]);
      // The proof, moved to a Saturday.
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      const proofDay = Y.proofDayOf(spanOf(m), pacedOf(await w.goal(id)))!;
      w.clock = at(proofDay, 9);
      await D.syncYearDay(w.user, w.clock);
      const proof = (await w.task(`yg:${id}:m`))!;
      const saturday = addDays(proofDay, 1);
      await prisma.taskTemplate.update({ where: { id: proof.id }, data: { dueDay: dateColumn(saturday) } });
      w.clock = at(saturday, 9);
      const day = await R.loadYearToday(w.user, w.clock);
      eq("a proof moved to a day off stands there", [new Date(`${saturday}T12:00:00Z`).getUTCDay() % 2 === 0, day.today.map((x) => x.kind), (await w.task(`yg:${id}:m`))?.id === proof.id], [true, ["proof"], true]);
      const a = await D.answerProof(w.user, id, m.no, { passed: true, figure: "" }, w.clock);
      const done = await prisma.taskInstance.findFirst({ where: { userId: w.user, templateId: proof.id } });
      const undo = done && (await T.undoCompletionCore(w.user, done.id, w.clock));
      ok("…is passed there, and its tick isn't taken back from under the month", a.ok && undo !== null && !undo.ok && undo.error === T.YEAR_PROOF_STANDS, [a, undo]);
    },

    // ── A step done, or a day off taken, before the message went ──
    async unsent() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const out: string[] = [];
      const push = { devices: [{ id: "phone", endpoint: "p", p256dh: "x", auth: "x" }], send: async (_: unknown, p: { body: string }) => { out.push(p.body); return "SENT" as const; } };
      w.clock = at("2027-01-03", 7, 5);
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      await N.sendMorning(w.user, w.clock, push);
      out.splice(0);
      w.clock = at("2027-01-04", 6, 30);
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      const t = (await w.task(`yg:${id}:`))!;
      await T.completeInstanceCore(w.user, t.id, { now: w.clock });
      await D.afterYearTick(w.user, t.id, w.clock);
      await N.sendMorning(w.user, at("2027-01-04", 7), push);
      eq("a step done at six is not sent at seven", out.splice(0), []);
      w.clock = at("2027-01-05", 6, 30);
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      await S.setAway(w.user, id, "2027-01-09", w.clock);
      await N.sendMorning(w.user, at("2027-01-05", 7), push);
      eq("nor anything on a day off", out.splice(0), []);
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      eq("…and its note is gone", await prisma.yearNote.count({ where: { goalId: id, level: "DAY", period: "2027-01-05" } }), 0);
    },

    // ── What follows a save is finished before the run ends ──
    async after() {
      const w = world();
      const id = await w.begin(0);
      let over = 0;
      w.deps.later = (async (work: () => Promise<void>) => { void work; await new Promise((r) => setTimeout(r, 60)); over++; }) as never;
      await w.run(id);
      w.clock = at("2027-01-03", 9);
      const before = w.fake.calls.filter((c) => c.call === "CARDS").length;
      await w.run(id);
      const cards = w.fake.calls.filter((c) => c.call === "CARDS").length - before;
      ok("the run waits for it", cards === 0 || over > 0, [cards, over]);
    },

    // ── The plan's second reader: talks nonsense, writes a month again, or never answers ──
    async reader() {
      const order = (w: ReturnType<typeof world>) => w.fake.calls.map((c) => c.call).filter((c, i, all) => c !== all[i - 1]).join(" ");
      const fine = world();
      const id = await fine.begin(0);
      await fine.run(id);
      ok("the plan is read a second time before its first month is planned, and only once when nothing was changed", /YEAR PLAN MONTH/.test(order(fine)) && fine.fake.calls.filter((c) => c.call === "PLAN").length === 1, order(fine));

      const odd = world();
      const two = await odd.begin(0);
      odd.fake.next.push({ call: "PLAN", give: "GARBAGE" }, { call: "PLAN", give: "CUT" });
      for (let i = 0; i < 4; i++) { await odd.run(two); odd.clock = new Date(odd.clock.getTime() + 30 * 60_000); }
      ok("a reader that talks nonsense twice doesn't hold the year up: it goes on as first planned", (await prisma.yearStep.count({ where: { goalId: two, state: "WAITING" } })) > 0 && odd.fake.calls.filter((c) => c.call === "PLAN").length === 2, order(odd));

      const mend = world();
      const three = await mend.begin(0);
      const ask = mend.fake.ask;
      mend.deps.ask = async (r, note, seed) => {
        const a = await ask(r, note, seed);
        return r.call === "PLAN" ? { ...a, raw: { months: [], whole: ["M5 needs June's work"], changes: [{ what: "M5", title: "Do the early thing first", result: "You can do the early thing alone.", proof: "Do the early thing once, start to end, with nobody near.", because: "Without the early thing June's test stops at its first minute.", figure: null }] } } : a;
      };
      await mend.run(three);
      const months = await prisma.yearMonth.findMany({ where: { goalId: three }, orderBy: { no: "asc" } });
      eq("what it writes again is the plan, and nothing else changes", months.map((m) => (m.draft as { title: string }).title === "Do the early thing first").map((x, i) => (x ? months[i].no : 0)).filter(Boolean), [5]);

      eq("…and the mended plan is read once more, and no more once nothing changes", mend.fake.calls.filter((c) => c.call === "PLAN").length, 2);

      const gone = world();
      const four = await gone.begin(0);
      gone.fake.next.push(...Array.from({ length: 3 }, () => ({ call: "PLAN", give: "THROW" as const })));
      await gone.run(four);
      ok("Google not there: no month is planned on a plan nobody read", !gone.fake.calls.some((c) => c.call === "MONTH"), order(gone));
      for (let i = 0; i < 6; i++) { gone.clock = new Date(gone.clock.getTime() + 4 * 3_600_000); await gone.run(four); }
      ok("…and when it is back everything comes", (await prisma.yearStep.count({ where: { goalId: four, state: "WAITING" } })) > 0, order(gone));
    },

    // ── A step for the Sunday call on a Saturday: the next one goes first, and it stands on its Sunday ──
    async sunday() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const line = await prisma.yearStep.findMany({ where: { goalId: id, state: "WAITING" }, orderBy: { n: "asc" } });
      // 2027-01-04 is a Monday.
      await prisma.yearStep.update({ where: { id: line[0].id }, data: { body: { ...(line[0].body as object), on: 2 } } });
      const open = async (day: string) => { w.clock = at(day, 7); await D.syncYearDay(w.user, w.clock); return (await prisma.yearStep.findFirst({ where: { goalId: id, state: "OPEN" } }))?.n; };
      const sunday = await open("2027-01-03");
      await D.syncYearDay(w.user, w.clock);
      const monday = await open("2027-01-04");
      const tuesday = await open("2027-01-05");
      eq("a step tied to Tuesday lets the next one go first on the days before, and has its Tuesday", [sunday, monday, tuesday], [line[1].n, line[1].n, line[0].n]);
      eq("…and no step is lost or stands twice", await prisma.yearStep.count({ where: { goalId: id, state: { in: ["WAITING", "OPEN"] }, extra: null } }), line.length);
    },

    // ── Two at once on the steps: a step of code's own moved the number on ──
    async writing() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id, { max: 4 });
      const calls = () => w.fake.calls.filter((c) => c.call === "STEPS").length;
      const had = calls();
      w.fake.during = async (call) => {
        if (call !== "STEPS") return;
        w.fake.during = null;
        // Meanwhile the page is opened: the day gets a step of code's own, and another run starts.
        w.clock = at("2027-01-03", 8);
        await prisma.yearWork.updateMany({ where: { goalId: id, call: "STEPS", doneAt: null }, data: { leaseUntil: new Date(w.clock.getTime() + 60_000) } });
        await D.syncYearDay(w.user, w.clock);
        await w.run(id);
      };
      await w.run(id);
      const waiting = await prisma.yearStep.count({ where: { goalId: id, extra: null, state: { in: ["WAITING", "OPEN"] } } });
      eq("the same days are written once", [calls() - had <= 1, waiting <= 6], [true, true]);
    },

    // ── The day's three ──
    async three() {
      const w = world();
      const main = await w.begin(0);
      const side = await w.begin(1);
      for (const id of [main, side]) await w.run(id);
      w.clock = at("2027-01-03", 9);
      await D.syncYearDay(w.user, w.clock);
      const data = await T.loadTodayBoard(w.user, "2027-01-03", w.clock);
      const { buildBoard } = await import("../src/lib/today-board");
      const b = buildBoard(data, [], w.clock.getTime());
      const c = MO.questCandidatesOf([...b.must, ...b.todayRows, ...b.anytime], data.ledger.today, "2027-01-03", main);
      const keys = await prisma.taskTemplate.findMany({ where: { id: { in: c.filter((x) => x.goalPractice).map((x) => x.templateId) } }, select: { captureKey: true } });
      eq("only the main goal's step is the main goal's practice", [c.filter((x) => x.boardId == null).length >= 2, keys.map((k) => Y.yearTaskOf(k.captureKey)?.goalId)], [true, [main]]);
    },

    // ── A reset of the life side pays nothing again; one of the cards writes them again ──
    async reset() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      w.clock = at("2027-01-30", 19);
      await D.syncYearDay(w.user, w.clock);
      const a = await D.answerProof(w.user, id, m.no, { passed: true, figure: "" }, w.clock);
      await prisma.activityEvent.deleteMany({ where: { userId: w.user } });
      eq("a passed proof is not paid again after a reset", [a.ok, await D.payWhatIsOwed(w.user, w.clock)], [true, 0]);
      await prisma.yearMonth.update({ where: { id: m.id }, data: { tries: [{ day: "2027-01-30", passed: true, figure: "" }] } });
      ok("…and one the run was cut off from paying still is", (await D.payWhatIsOwed(w.user, w.clock)) === 1);
    },

    // ── Side goals with no main goal, and what is changed keeps its cards apart ──
    async change() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      await prisma.yearMonth.updateMany({ where: { goalId: id, no: 1 }, data: { cardsAt: w.clock, cardIds: ["old"] } });
      await S.changeYearGoal(w.user, id, { result: "You do another thing altogether" }, w.clock);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      eq("a month planned again gets cards of its own", [m.cardsAt, m.cardIds], [null, []]);
    },

    // ── A batch for next month is judged against next month ──
    async check() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const months = await prisma.yearMonth.findMany({ where: { goalId: id }, orderBy: { no: "asc" } });
      await prisma.yearWork.deleteMany({ where: { goalId: id, call: "CHECK" } });
      await prisma.yearMonth.update({ where: { id: months[1].id }, data: { full: months[0].full as object } });
      await prisma.yearStep.updateMany({ where: { goalId: id, extra: null }, data: { monthNo: months[1].no, state: "WAITING", openDay: null } });
      const f = (await W.loadFacts(w.user, id, 0, "2027-01-30"))!;
      const next = W.nextWork(f, at("2027-01-30", 20));
      ok("its month is the batch's", next !== null && next !== "WAIT" && next.call === "CHECK" && next.month === months[1].no, next);
    },

    // ── Days off taken on the proof's own day, and over a day it was moved to ──
    async rest() {
      const w = world();
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      const proofDay = Y.proofDayOf(spanOf(m), pacedOf(await w.goal(id)))!;
      w.clock = at(proofDay, 9);
      await D.syncYearDay(w.user, w.clock);
      const stood = await w.task(`yg:${id}:m`);
      await S.setAway(w.user, id, addDays(proofDay, 2), w.clock);
      eq("days off from the proof's own day take it off that day", [stood !== null, await w.task(`yg:${id}:m`)], [true, null]);
      await S.setAway(w.user, id, null, w.clock);
      const back = (await w.task(`yg:${id}:m`))!;
      const saturday = addDays(proofDay, 1);
      await prisma.taskTemplate.update({ where: { id: back.id }, data: { dueDay: dateColumn(saturday) } });
      await S.setAway(w.user, id, addDays(saturday, 2), w.clock, saturday);
      w.clock = at(saturday, 9);
      await D.syncYearDay(w.user, w.clock);
      eq("…and from a day it was moved to", await w.task(`yg:${id}:m`), null);
    },

    // ── A body: one session a day, also one brought back by hand; and no test while something hurts ──
    async body() {
      const w = world({ kind: "BODY", unit: "km", start: 5, end: 21 });
      const id = await w.begin(0);
      await w.run(id);
      w.clock = at("2027-01-03", 9);
      await D.syncYearDay(w.user, w.clock);
      const first = (await w.task(`yg:${id}:`))!;
      await T.archiveCore(w.user, first.id, w.clock);
      w.clock = at("2027-01-04", 9);
      await D.syncYearDay(w.user, w.clock);
      const second = (await w.task(`yg:${id}:`))!;
      await T.completeInstanceCore(w.user, second.id, { now: w.clock });
      await D.afterYearTick(w.user, second.id, w.clock);
      await T.unarchiveCore(w.user, first.id, w.clock);
      await D.syncYearDay(w.user, w.clock);
      const open = await prisma.yearStep.findFirst({ where: { goalId: id, state: "OPEN" } });
      const day = await R.loadYearToday(w.user, w.clock);
      eq("one brought back after the day's session stands tomorrow, not today", [open?.openDay, day.today.length], ["2027-01-05", 0]);
    },

    // ── Days off that only start tomorrow, the moved test's day among them ──
    async ahead() {
      const w = world();
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      const proofDay = Y.proofDayOf(spanOf(m), pacedOf(await w.goal(id)))!;
      w.clock = at(proofDay, 9);
      await D.syncYearDay(w.user, w.clock);
      const proof = (await w.task(`yg:${id}:m`))!;
      const [saturday, sunday] = [addDays(proofDay, 1), addDays(proofDay, 2)];
      await prisma.taskTemplate.update({ where: { id: proof.id }, data: { dueDay: dateColumn(sunday) } });
      w.clock = at(saturday, 9);
      await D.syncYearDay(w.user, w.clock);
      const waits = await w.task(`yg:${id}:m`);
      await S.setAway(w.user, id, addDays(sunday, 1), w.clock, sunday);
      await D.syncYearDay(w.user, w.clock);
      eq("a moved test waits for its day, but not for one in days off to come", [waits?.id === proof.id, await w.task(`yg:${id}:m`)], [true, null]);
    },

    // ── A body's test moved to a day off, and then something hurts ──
    async sore() {
      const w = world({ kind: "BODY", unit: "km", start: 5, end: 21 });
      const id = await w.begin(0, { days: [1, 3, 5] });
      await w.run(id);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      // No figure, so the body needn't have come near it first.
      await prisma.yearMonth.update({ where: { id: m.id }, data: { draft: { ...(m.draft as object), figure: null }, ...(m.full ? { full: { ...(m.full as object), figure: null } } : {}) } });
      const proofDay = Y.proofDayOf(spanOf(m), pacedOf(await w.goal(id)))!;
      // It trains on its days until then: a body off for weeks isn't asked for a test.
      for (let d = "2027-01-03"; d < proofDay; d = addDays(d, 1)) {
        w.clock = at(d, 9);
        await D.syncYearDay(w.user, w.clock);
        const t = await prisma.taskTemplate.findFirst({ where: { userId: w.user, captureKey: { startsWith: `yg:${id}:` }, archivedAt: null, completedAt: null, dueDay: dateColumn(d) } });
        if (t) { await T.completeInstanceCore(w.user, t.id, { now: w.clock }); await D.afterYearTick(w.user, t.id, w.clock); }
      }
      w.clock = at(proofDay, 9);
      await D.syncYearDay(w.user, w.clock);
      const proof = (await w.task(`yg:${id}:m`))!;
      const off = addDays(proofDay, 1);
      await prisma.taskTemplate.update({ where: { id: proof.id }, data: { dueDay: dateColumn(off) } });
      w.clock = at(off, 9);
      await D.syncYearDay(w.user, w.clock);
      const well = await w.task(`yg:${id}:m`);
      await prisma.yearGoal.update({ where: { id }, data: { hurtAt: w.clock } });
      await D.syncYearDay(w.user, w.clock);
      eq("well, the moved test stands; while something hurts it doesn't", [well?.id === proof.id, await w.task(`yg:${id}:m`)], [true, null]);
    },

    // ── A test passed before the message about it went ──
    async passed() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const out: string[] = [];
      const push = (device: string) => ({ devices: [{ id: device, endpoint: device, p256dh: "x", auth: "x" }], send: async (_: unknown, p: { body: string }) => { out.push(p.body); return "SENT" as const; } });
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      const proofDay = Y.proofDayOf(spanOf(m), pacedOf(await w.goal(id)))!;
      const words = ((m.full ?? m.draft) as { proof: string }).proof.slice(0, 30);
      w.clock = at(proofDay, 6, 30);
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      await N.sendMorning(w.user, at(proofDay, 7), push("phone"));
      const first = out.splice(0).filter((b) => b.includes(words)).length;
      w.clock = at(proofDay, 8);
      await D.answerProof(w.user, id, m.no, { passed: true, figure: "" }, w.clock);
      await N.sendMorning(w.user, at(proofDay, 9), push("laptop"));
      eq("the phone had the test; the laptop isn't asked for it once it is passed", [first, out.filter((b) => b.includes(words)).length], [1, 0]);
    },

    // ── What was chosen in January is still known in June ──
    async chosen() {
      const w = world();
      const id = await w.begin(0);
      const g = await w.goal(id);
      await prisma.yearGoal.update({ where: { id }, data: { frame: { ...(g.frame as object), material: [{ name: "The song", known: false }] } } });
      const body = { title: "Choose it", do: "Choose the song you will sing and write its name down.", rightWhen: "r", because: "b", tip: "", part: "x", load: null };
      await prisma.yearStep.createMany({ data: [{ goalId: id, n: 1, monthNo: 1, rev: 0, minutes: 30, body, state: "DONE", doneDay: "2027-01-03", recorded: "Blackbird" }, ...Array.from({ length: 120 }, (_, i) => ({ goalId: id, n: i + 2, monthNo: 1, rev: 0, minutes: 30, body: { ...body, do: `Work ${i}` }, state: "DONE", doneDay: "2027-01-04" }))] });
      const f = (await W.loadFacts(w.user, id, 0, "2027-06-01"))!;
      eq("it is known a hundred steps later", [f.steps.length, W.contextOf(f, (await w.goal(id)).frame as never).frame.material[0]], [90, { name: "The song (Blackbird)", known: true }]);
    },

    // ── A question that never gets its answer, and a server that answers nobody ──
    async slow() {
      const w = world();
      const id = await w.begin(0);
      const ask = w.fake.ask;
      const seeds: number[] = [];
      let error = "timed out after 150000 ms";
      w.deps.ask = (async (r: { call: string }, _n: string, seed: number) => { if (r.call === "YEAR") { seeds.push(seed); return { ok: false, raw: null, error, used: null }; } return ask(r as never, _n, seed); }) as never;
      const again = async (times: number) => { for (let i = 0; i < times; i++) { await w.run(id); w.clock = new Date(w.clock.getTime() + 7 * 3_600_000); } };
      await again(3);
      eq("asked again after no answer it is another question, and a lighter one", seeds.splice(0), [7, 8, 9]);
      await prisma.yearWork.deleteMany({ where: { goalId: id, call: "YEAR" } });
      error = '{"error":{"code":429,"message":"over the cap"}}';
      await again(3);
      eq("…but a server that turns everything down changes nothing in it", seeds, [7, 7, 7]);
      w.deps.ask = ask;
      w.clock = new Date(w.clock.getTime() + 7 * 3_600_000);
      await w.run(id);
      // A quarter on, its quarter's call never ends.
      const april = await prisma.yearMonth.findMany({ where: { goalId: id }, orderBy: { no: "asc" } });
      const fourth = april.find((m) => m.quarter === 2)!;
      const facts = (await W.loadFacts(w.user, id, 0, fourth.fromDay))!;
      const row = (misses: number, e: string) => ({ goalId: id, call: "QUARTER", period: "Q2", rev: 0, lease: null, leaseUntil: null, tries: 0, misses, error: e, nextAt: at(fourth.fromDay, 20), doneAt: null, note: "" });
      const next = (misses: number, e: string) => { const x = W.nextWork({ ...facts, work: [row(misses, e)] } as never, at(fourth.fromDay, 9)); return x === null || x === "WAIT" ? x : x.call; };
      eq("one that never ends lets the month through after three, not after two, and not when nobody is answered", [next(2, "timed out after 1 ms"), next(3, "timed out after 1 ms"), next(9, '{"error":{"code":429}}')], ["WAIT", "MONTH", "WAIT"]);
    },

    // ── Only the limits changed: the month's cards stay its cards ──
    async limits() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      await prisma.yearMonth.updateMany({ where: { goalId: id, no: 1 }, data: { cardsAt: w.clock, cardIds: ["old"] } });
      await S.changeYearGoal(w.user, id, { limits: "Nothing after nine in the evening" }, w.clock);
      const m = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id }, orderBy: { no: "asc" } });
      eq("they are not written a second time, and the month is planned again", [m.cardIds, m.full], [["old"], null]);
    },

    // ── The figure, when something else in the sentence changed ──
    async figures() {
      const f = { unit: "km", startFigure: 5, yearFigure: 21, result: "I can run 21 km", proof: "After a 2 km warm-up, run 21 km by 20 December." } as never as import("../src/lib/year-goal-plan").Frame;
      const of = (proof: string, result = f.result) => { const x = P.refigured({ ...f, proof, result }, f); return [x.yearFigure, x.unit]; };
      eq("another date leaves it, another figure is found where the old one stood, another unit ends it", [of("After a 2 km warm-up, run 21 km by 13 December."), of("After a 2 km warm-up, run 15 km by 20 December.", "I can run 15 km"), of("After a walk, run 21 miles.", "I can run 21 miles"), of("After a 2 km warm-up and 3 km easy, run 21 km by 20 December.")], [[21, "km"], [15, "km"], [null, ""], [21, "km"]]);
      const bare = { ...f, proof: "Run 21 km by 20 December." };
      eq("…and one put in front of it doesn't take its place", P.refigured({ ...bare, proof: "After a 2 km warm-up, run 21 km by 20 December." }, bare).yearFigure, 21);
    },

    // ── What nothing waits for comes after the message ──
    async order() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      await prisma.yearMonth.updateMany({ where: { goalId: id, no: 1 }, data: { cardsAt: null } });
      await prisma.yearWork.deleteMany({ where: { goalId: id, call: "CARDS" } });
      w.clock = at("2027-01-03", 7, 5);
      const order: string[] = [];
      const user = process.env.DEFAULT_USER_ID;
      process.env.DEFAULT_USER_ID = w.user;
      const warn = console.error;
      const later = (work: () => Promise<void>) => void order.push("after") === undefined ? undefined : void work;
      console.error = () => undefined;
      await N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, { ...w.deps, later: (work) => { void prisma.yearNote.count({ where: { goalId: id } }).then((n) => order.push(`notes at save ${n}`)); void later(work); } });
      console.error = warn;
      process.env.DEFAULT_USER_ID = user;
      const cards = await prisma.yearMonth.findFirstOrThrow({ where: { goalId: id, no: 1 } });
      ok("the cards' own work is handed on, and the morning's rows are written without it", order.includes("after") && cards.cardIds.length > 0 && (await prisma.yearNote.count({ where: { goalId: id, level: "DAY" } })) === 1, [order, cards.cardIds.length]);
    },

    // ── What came stays listed; what was swapped isn't sent an hour later to another device ──
    async swapped() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const out: string[] = [];
      let laptop = false;
      const device = (d: string) => ({ id: d, endpoint: d, p256dh: "x", auth: "x" });
      const push = { devices: [device("phone"), device("laptop")], send: async (d: { id: string }, p: { body: string }) => { if (d.id === "laptop" && !laptop) return "FAILED" as const; out.push(`${d.id} ${p.body}`); return "SENT" as const; } };
      w.clock = at("2027-01-04", 7);
      const prepare = () => N.prepareYear(w.user, { until: new Date(w.clock.getTime() + 60_000), now: w.clock }, w.deps);
      await prepare();
      await N.sendMorning(w.user, w.clock, push);
      const step = await prisma.yearStep.findFirstOrThrow({ where: { goalId: id, state: "OPEN" } });
      const title = (step.body as { do: string }).do;
      const a = await D.anotherStep(w.user, id, step.n, "HARD", at("2027-01-04", 7, 30));
      laptop = true;
      w.clock = at("2027-01-04", 8);
      await prepare();
      await N.sendMorning(w.user, w.clock, push);
      eq("the phone had the first step; the laptop isn't sent it after it was swapped", [a.ok, out.filter((x) => x.startsWith("phone") && x.includes(title)).length, out.filter((x) => x.startsWith("laptop") && x.includes(title)).length], [true, 1, 0]);
      const w2 = world();
      const b = await w2.begin(0);
      await w2.run(b);
      w2.clock = at("2027-01-04", 9);
      const go = () => N.prepareYear(w2.user, { until: new Date(w2.clock.getTime() + 60_000), now: w2.clock }, w2.deps);
      await go();
      const t = (await w2.task(`yg:${b}:`))!;
      await T.completeInstanceCore(w2.user, t.id, { now: w2.clock });
      await D.afterYearTick(w2.user, t.id, w2.clock);
      await go();
      eq("a day that was done stays in the list of what came", await prisma.yearNote.count({ where: { goalId: b, level: "DAY", period: "2027-01-04" } }), 1);
    },

    // ── A device whose address is dead is told so; one that was signed out can't ask for messages again ──
    async device() {
      const { prismaPushStore, handleSubscribe } = await import("../src/lib/push-server");
      const user = `edges-${randomUUID()}`;
      users.push(user);
      const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"), auth: Buffer.alloc(16, 3).toString("base64url") };
      const post = (signedIn?: () => Promise<boolean>) => handleSubscribe(new Request("http://localhost/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }) }), { userId: () => user, signedIn }).then((r) => r.status);
      const out = [await post(async () => false), (await prismaPushStore.listFor(user)).length, await post(async () => true), (await prismaPushStore.listFor(user)).length];
      await prismaPushStore.remove((await prismaPushStore.listFor(user))[0].id);
      eq("signed out: refused; signed in: kept; dead: nothing is sent there and it isn't taken again", [...out, (await prismaPushStore.listFor(user)).length, await post(), (await prismaPushStore.listFor(user)).length], [401, 0, 200, 1, 0, 410, 0]);
      await prisma.pushSubscription.deleteMany({ where: { userId: user } });
    },

    // ── Written again in part: the writer knows what stands ──
    async standing() {
      const w = world();
      const id = await w.begin(0);
      await w.run(id);
      const f = (await W.loadFacts(w.user, id, 0, "2027-01-03"))!;
      const waiting = f.steps.filter((s) => s.state === "WAITING");
      const next = { call: "STEPS" as const, period: "S99", month: f.months[0].no, days: ["2027-01-20" as never], replace: false };
      const a = W.stepsAskOf(f, f.goal.frame as never, next, next.days![0])!;
      const prompt = P.REQUEST.steps(W.contextOf(f, f.goal.frame as never), a).prompt;
      const first = (waiting[0].body as { do: string; title: string });
      ok("the steps still to come are told, and not that these are the first", waiting.length > 0 && a.standing?.length === waiting.length && prompt.includes(first.do) && !prompt.includes("These are my first steps"), a.standing);
      const same = P.readSteps({ steps: [{ because: "In the proof you stop there.", do: first.do, rightWhen: "It came out whole twice.", tip: "", title: "Do it once more" }] }, W.contextOf(f, f.goal.frame as never), a);
      ok("…and one of them over again is sent back", !same.ok && /same work/.test(same.error), same);
      eq("batches that take their place are told of none", W.stepsAskOf(f, f.goal.frame as never, { ...next, replace: true }, next.days![0])!.standing, []);
    },

    // ── Reminders are promised only when something runs them ──
    async promised() {
      const { dispatchPossible } = await import("../src/lib/reminders-server");
      eq("the other routes' secret is no promise", [dispatchPossible({}), dispatchPossible({ CRON_SECRET: "x".repeat(40) }), dispatchPossible({ REMINDER_DISPATCH_SECRET: "x".repeat(40) })], [false, false, true]);
    },
  };

  const only = process.argv.slice(2);
  try {
    await Promise.all(Object.entries(scenes).filter(([k]) => !only.length || only.includes(k)).map(async ([k, play]) => { try { await play(); } catch (e) { ok(`${k} ran to its end`, false, e instanceof Error ? e.stack?.slice(0, 600) : e); } }));
  } finally {
    await prisma.yearGoal.deleteMany({ where: { userId: { in: users } } });
    await prisma.yearCall.deleteMany({ where: { userId: { in: users } } });
    for (const t of ["taskInstance", "taskTemplate", "activityEvent", "lifeSettings", "celebrationEvent"] as const) await (prisma[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { userId: { in: users } } }).catch((e: unknown) => console.warn(t, String(e).slice(0, 120)));
    await prisma.$disconnect();
  }
  console.log(`year-goal-edges: ${checks - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
}
void main();
