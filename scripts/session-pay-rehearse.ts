/**
 * What a run, a swim, a gym lift and the rest pay, end to end on a real Postgres: each kind once, one curve with the
 * walks, a habit's tick then the rest, a resend, two saves at once, a delete on the day and after it, and what must
 * stay a record. LOCAL ONLY: it refuses any database but the throwaway copy "brain" in the rehearsal container, works as
 * a made-up user, and takes away what it made.
 *
 *   npx tsx scripts/session-pay-rehearse.ts
 */
import { randomUUID } from "node:crypto";
const LOCAL = "postgresql://postgres:rehearsal@localhost:55432/brain";
process.env.DATABASE_URL = LOCAL;
process.env.DIRECT_URL = LOCAL;
process.env.GEMINI_API_KEY = "";
process.env.XTNL_SESSION_PAY_LAUNCH_DAY = "2027-03-01";

let bad = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const ok = (name: string, cond: boolean, got?: unknown) => {
  if (!cond) bad++;
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : ` | got ${JSON.stringify(got)}`}`);
};

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const [{ current_database: name }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (name !== "brain") throw new Error("not the throwaway database");
  const E = await import("../src/lib/exercise-server");
  const X = await import("../src/lib/exercise");
  const L = await import("../src/lib/training-server");
  const T = await import("../src/lib/tasks");
  const M = await import("../src/lib/momentum");
  const W = await import("../src/lib/life-weeks");
  const { invalidateAll } = await import("../src/lib/cache");
  const { addDays, dateColumn } = await import("../src/lib/life-day");
  const { parseCapture } = await import("../src/lib/capture-parse");

  const users: string[] = [];
  const U = () => {
    const id = `rehearse-${randomUUID()}`;
    users.push(id);
    return id;
  };
  /** 18:00 in Sydney on a March day. */
  const at = (day: string, h = 18, m = 0) => new Date(Date.parse(`${day}T00:00:00+11:00`) + (h * 60 + m) * 60_000);
  const D = "2027-03-10";
  const now = at(D);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const curve = (w: number) => 35 * (1 - Math.exp(-w / 70));
  const raws = async (u: string) => (await prisma.activityEvent.findMany({ where: { userId: u }, orderBy: { occurredAt: "asc" }, select: { source: true, rawXp: true, xp: true, dedupeKey: true } })).filter((r) => r.source !== "INGEST");
  const dayRaw = async (u: string) => round1((await raws(u)).reduce((n, r) => n + (r.rawXp ?? 0), 0));
  const rowsOf = async (u: string, source: string) => (await raws(u)).filter((r) => r.source === source).length;
  const habit = async (u: string, title: string, min: number, band: string) => {
    const res = await T.createTemplateCore(u, parseCapture(`${title} every day`, { today: D }), { rawText: title, captureSource: "manual" as never, now: at(D, 9) });
    const id = (res as { id: string }).id;
    await prisma.taskTemplate.update({ where: { id }, data: { category: "EXERCISE", track: "BODY", estMinutes: min, band } });
    return id;
  };
  const run = (min: number, more: object = {}) => ({ kind: "RUN", day: D, distanceKm: (min / 60) * 11, durationMin: min, ...more });
  const log = async (u: string, raw: object, when = now, opts: { countsAs?: string } = {}) => {
    const res = await E.logSessionMomentsCore(u, raw as never, when, opts);
    if (!res.ok) throw new Error(res.error);
    return res.value;
  };
  const walk = async (u: string, min: number, when = now) => {
    const res = await E.logWalkCore(u, { day: D, angleDeg: 0, distanceKm: (min / 60) * 5, durationMin: min }, when);
    if (!res.ok) throw new Error(res.error);
    return res.value;
  };
  /** A lift from `start` to `end` hours, a set every 8 minutes, finished. */
  const lift = async (u: string, start: Date, min: number, opts: { countsAs?: string } = {}, close = true) => {
    const s = await L.startLiftCore(u, {}, start);
    if (!s.ok) throw new Error(s.error);
    const entry = await L.addEntryCore(u, { sessionId: s.value.session.id, movementKey: "bench_press" }, start);
    if (!entry.ok) throw new Error(entry.error);
    let n = 0;
    for (let m = 5; m <= min; m += 8) {
      const t = new Date(start.getTime() + m * 60_000);
      const set = await L.logSetCore(u, { sessionId: s.value.session.id, entryId: entry.value.entry.id, clientId: `set-${randomUUID().slice(0, 12)}`, ord: ++n, kind: "WORKING", reps: 8, weightKg: 60, doneAt: t.toISOString() } as never, t);
      if (!set.ok) throw new Error(set.error);
    }
    const id = s.value.session.id;
    if (!close) return { id, done: null };
    const end = new Date(start.getTime() + min * 60_000);
    const res = await L.finishLiftMomentsCore(u, { sessionId: id }, end, opts);
    if (!res.ok) throw new Error(res.error);
    return { id, done: res.value };
  };

  try {
    // 1. Every kind pays, once, on the walks' curve.
    const kinds: [string, object][] = [
      ["RUN", { distanceKm: 8 }],
      ["CYCLE", { distanceKm: 18 }],
      ["SWIM", { distanceM: 1500 }],
      ["ROW", { distanceM: 9000 }],
      ["ELLIPTICAL", {}],
      ["HIIT", {}],
      ["CIRCUIT", {}],
      ["SPORT", { variant: "TENNIS_SINGLES" }],
      ["YOGA", {}],
      ["MOBILITY", {}],
    ];
    const paidKinds = await Promise.all(
      kinds.map(async ([kind, more]) => {
        const u = U();
        const variant = X.KIND_SPECS[kind as "SPORT"].variant;
        const key = randomUUID();
        const raw = { kind, day: D, durationMin: 45, clientId: key, ...more, ...(kind === "SPORT" ? { variant: variant!.options[0].key } : {}) };
        const v = await log(u, raw);
        const price = X.priceSession({ session: v, wBefore: 0, rawBefore: 0, mods: M.DEFAULT_LIFE_MODS, peak: false, critU: null, tickedRaw: 0 })!;
        const again = await log(u, raw);
        return { kind, paid: v.pay?.kind === "PAID" && v.pay.xp > 0 && v.pay.xp === price.xp, once: (await rowsOf(u, "WORKOUT")) === 1 && again.replay === true && JSON.stringify(again.pay) === JSON.stringify(v.pay), level: (v.celebrations ?? []).length >= 0 };
      })
    );
    for (const k of paidKinds) ok(`${k.kind}: pays its price, and a resend answers it and writes nothing`, k.paid && k.once, k);

    // 2. One curve with the walks, in either order.
    const [a, b] = [U(), U()];
    await log(a, run(45));
    await walk(a, 45);
    await walk(b, 45);
    await log(b, run(45));
    const both = round1(curve(90 + 45));
    ok("a run and a walk pay what their weighted minutes together are worth, whichever came first", Math.abs((await dayRaw(a)) - both) <= 0.11 && Math.abs((await dayRaw(b)) - both) <= 0.11, [await dayRaw(a), await dayRaw(b), both]);

    // 3. A lift: its minutes at Finish, once.
    const g = U();
    const l = await lift(g, at(D, 17), 60);
    eq("a 60 minute lift pays its moderate minutes", l.done?.pay?.kind === "PAID" && round1(l.done.pay.raw), round1(curve(60)));
    ok("…and says so", /\+20\.1 XP\.$/.test(l.done!.line), l.done!.line);
    const again = await L.finishLiftMomentsCore(g, { sessionId: l.id }, at(D, 18, 30), {});
    eq("Finish again answers the stored pay", [again.ok && again.value.replay, again.ok && again.value.pay, await rowsOf(g, "WORKOUT")], [true, l.done!.pay, 1]);

    // 4. "Counts as": the habit's tick, then the rest. Never under what a day paid while a lift was a record.
    for (const [band, min] of [["STANDARD", 60], ["DEMANDING", 90]] as const) {
      const [pay, rev] = [U(), U()];
      const [h1, h2] = [await habit(pay, "Gym", min, band), await habit(rev, "Gym", min, band)];
      // A tick may be doubled by its own sealed roll, so each day is held against its own tick: that, and the walk in full, is what it paid before.
      const tickOf = async (u: string) => round1((await raws(u)).find((r) => r.source === "TASK")!.rawXp!);
      const p = await lift(pay, at(D, 12), min, { countsAs: h1 });
      const tick = await tickOf(pay);
      const paidRaw = p.done?.pay?.kind === "PAID" ? p.done.pay.raw : -1;
      ok(`${band} gym habit, ${min} min: ticked at its own price (${tick}), then the rest (${paidRaw})`, Math.abs(tick + paidRaw - Math.max(tick, curve(min))) <= 0.11 && p.done?.link?.kind === "COUNTED", [tick, paidRaw, curve(min), p.done?.line]);
      await walk(pay, 60);
      ok(`…then a walk: the day pays no less than it did (${round1(tick + curve(60))} → ${await dayRaw(pay)})`, (await dayRaw(pay)) >= tick + curve(60) - 0.11);
      await walk(rev, 60, at(D, 10));
      await lift(rev, at(D, 12), min, { countsAs: h2 });
      const was = (await tickOf(rev)) + curve(60);
      ok(`…nor with the walk first (${round1(was)} → ${await dayRaw(rev)})`, (await dayRaw(rev)) >= was - 0.11);
    }

    // 5. A tick is taken off once, and a 0 XP row keeps a resend at 0.
    const c = U();
    const cardio = await habit(c, "Cardio", 30, "DEMANDING");
    const first = await log(c, run(8, { clientId: "first-run-key" }), now, { countsAs: cardio });
    const tick = (await raws(c)).find((r) => r.source === "TASK")!.rawXp!;
    const firstRaw = first.pay?.kind === "PAID" ? first.pay.raw : -1;
    const second = await log(c, run(60), now, { countsAs: cardio });
    eq("the second session finds the habit ticked", second.link?.kind, "ALREADY");
    const total = (await dayRaw(c)) - 0;
    ok("two runs on one habit: the tick is taken off once", total >= tick && total >= round1(curve(136)) - 0.3 && total <= round1(curve(136)) + Math.max(0, tick - curve(16)) + 0.3, { tick, firstRaw, second: second.pay, total });
    const resent = await log(c, run(8, { clientId: "first-run-key" }), now, {});
    eq("…and the first one sent again still answers what it paid", [resent.replay, resent.pay?.kind === "PAID" && resent.pay.raw, await rowsOf(c, "WORKOUT")], [true, firstRaw, 2]);
    // BODY's week counts one outing once.
    const e = U();
    const eh = await habit(e, "Cardio", 45, "STANDARD");
    await log(e, run(45), now, { countsAs: eh });
    const weekRows = await prisma.$queryRaw<{ id: string; source: "TASK"; day: Date; track: "BODY"; rawXp: number; receipt: never; dedupeKey: string; category: "EXERCISE" }[]>`SELECT e."id", e."source", e."day", e."track", e."rawXp", e."receipt", e."dedupeKey", 'EXERCISE' AS category FROM "ActivityEvent" e WHERE e."userId" = ${e} AND e."source" IN ('TASK','WORKOUT','UNDO')`;
    eq("a 45 minute run counted as a habit is 90 effort minutes of the week, once", W.effortMinutesOf(weekRows.map((r) => ({ ...r, day: D })) as never, D, D), 90);

    // 6. Two saves at the same moment: one curve, no lost or double pay.
    const t = U();
    await Promise.all([log(t, run(30, { clientId: "twice-same-key" })), log(t, run(30, { clientId: "twice-same-key" })), log(t, run(30, { clientId: "another-key-1" }))]);
    ok("two runs saved at once, one of them twice: two rows, one curve", (await rowsOf(t, "WORKOUT")) === 2 && Math.abs((await dayRaw(t)) - curve(120)) <= 0.15, [await rowsOf(t, "WORKOUT"), await dayRaw(t), curve(120)]);

    // 7. What stays a record.
    const r = U();
    eq("two days ago", (await log(r, run(30, { day: addDays(D, -2) }))).pay?.kind, "OLD");
    eq("yesterday pays", (await log(r, run(30, { day: addDays(D, -1) }))).pay?.kind, "PAID");
    eq("under 5 minutes", (await log(r, run(4))).pay, { kind: "REFUSED", reason: "TOO_SHORT" });
    eq("a run at 30 km/h", (await log(r, { kind: "RUN", day: D, distanceKm: 10, durationMin: 20 })).pay, { kind: "REFUSED", reason: "TOO_FAST" });
    const early = "2027-02-28";
    eq("the day before the launch, logged on it", (await log(r, run(30, { day: early }), at("2027-03-01"))).pay, null);
    const imp = await E.importSessionCore(r, { kind: "RUN", day: D, distanceKm: 8, durationMin: 45 } as never, now, { clientId: "hc:rehearsal-1", at: { start: at(D, 7), end: at(D, 7, 45) } });
    eq("one from Health Connect writes no pay", [imp.ok, await rowsOf(r, "WORKOUT")], [true, 1]);
    if (imp.ok) eq("…whoever asks for it", await E.paySession(r, imp.value, null, null, now), null);

    // 8. Deletes: the day it was paid takes it back, later keeps it; the habit stays ticked.
    const del = U();
    const gym = await habit(del, "Gym", 60, "STANDARD");
    const d1 = await lift(del, at(D, 12), 60, { countsAs: gym });
    const topUp = d1.done?.pay?.kind === "PAID" ? d1.done.pay.xp : -1;
    eq("a lift deleted on its day gives its own XP back", await E.deleteSessionCore(del, d1.id, at(D, 20)), { ok: true, value: topUp > 0 ? { kind: "REVERSED", xp: topUp } : null });
    const left = await raws(del);
    ok("…the habit's tick stays", Math.abs(left.reduce((n, x) => n + x.xp, 0) - left.find((x) => x.source === "TASK")!.xp) < 0.001, left);
    eq("…and its sets are gone", [await prisma.exerciseSet.count({ where: { userId: del } }), await prisma.exerciseEntry.count({ where: { userId: del } })], [0, 0]);
    eq("…a second tap finds nothing", await E.deleteSessionCore(del, d1.id, at(D, 20)), { ok: false, error: "That session is no longer here." });
    const late = U();
    const v = await log(late, run(30));
    eq("a run deleted the next day keeps its XP", await E.deleteSessionCore(late, v.id, at(addDays(D, 1), 9)), { ok: true, value: { kind: "KEPT", xp: v.pay?.kind === "PAID" ? v.pay.xp : -1, day: D } });
    const night = U();
    const n1 = await lift(night, at(addDays(D, 1), 3, 30), 60);
    eq("a lift over 4 am belongs to the day it began, and pays", [n1.done?.session.day, n1.done?.pay?.kind], [D, "PAID"]);
    const nb = await E.deleteSessionCore(night, n1.id, at(addDays(D, 1), 9));
    eq("…deleted that morning, its XP comes back", nb.ok && nb.value?.kind, "REVERSED");
    const w = await walk(late, 30);
    eq("a walk is never deleted here", (await E.deleteSessionCore(late, w.id, now)).ok, false);

    // 9. A lift left open is closed and paid by the next visit.
    const open = U();
    const o = await lift(open, at(D, 18), 45, {}, false);
    await L.closeStaleCore(open, at(addDays(D, 1), 8));
    eq("a lift left open pays to its last set and the grace", (await raws(open)).map((x) => [x.dedupeKey, round1(x.rawXp!)]), [[`workout:${o.id}`, round1(curve(55))]]);

    // 10. The card: XP on the row, and what a delete will do.
    invalidateAll();
    const list = await E.loadExerciseView(late, now, { momentum: true });
    ok("the list shows a walk's pay", Object.values(list.paid ?? {}).some((p) => p.xp > 0), list.paid);
    const view = await E.loadExerciseView(t, now, { momentum: true });
    eq("…and a run's", Object.values(view.paid ?? {}).map((p) => [p.xp > 0, p.reversible]), [[true, true], [true, true]]);
    // 11. Undoing the habit leaves what the session added.
    const undo = U();
    const uh = await habit(undo, "Gym", 60, "STANDARD");
    await lift(undo, at(D, 12), 60, { countsAs: uh });
    const inst = await prisma.taskInstance.findFirstOrThrow({ where: { userId: undo, day: dateColumn(D), templateId: uh } });
    const un = await T.undoCompletionCore(undo, inst.id, at(D, 13, 5));
    ok("undoing the habit takes only the tick back", un.ok && Math.abs((await dayRaw(undo)) - (await raws(undo)).find((x) => x.source === "WORKOUT")!.rawXp!) < 0.05, [un, await raws(undo)]);

    // 12. One session is paid once, however it is sent again.
    const re = U();
    const reHabit = await habit(re, "Cardio", 30, "STANDARD");
    const typed = { ...run(30), clientId: `resend-${randomUUID().slice(0, 12)}` };
    const full = await log(re, typed);
    const twice = await log(re, typed, at(D, 18, 1), { countsAs: reHabit });
    eq("a resend with a habit added ticks nothing: the run was paid in full", [twice.replay, twice.link, twice.pay?.kind === "PAID" && twice.pay.xp, await rowsOf(re, "TASK")], [true, null, full.pay?.kind === "PAID" ? full.pay.xp : -1, 0]);
    const lf = U();
    const lfHabit = await habit(lf, "Gym", 30, "STANDARD");
    const l1 = await lift(lf, at(D, 12), 60);
    const l2 = await L.finishLiftMomentsCore(lf, { sessionId: l1.id }, at(D, 13, 2), { countsAs: lfHabit });
    eq("…nor does a second Finish from a stale screen", [l2.ok && l2.value.replay, l2.ok && l2.value.link, await rowsOf(lf, "TASK"), await rowsOf(lf, "WORKOUT")], [true, null, 0, 1]);

    // 13. Deleted and logged again, it is one session: the tick it left is taken off.
    const rl = U();
    const rlHabit = await habit(rl, "Cardio", 20, "INTRO");
    const r1 = await log(rl, run(45), now, { countsAs: rlHabit });
    const whole = await dayRaw(rl);
    await E.deleteSessionCore(rl, r1.id, at(D, 18, 5));
    const before = await dayRaw(rl);
    const swim = await log(rl, { kind: "SWIM", day: D, distanceKm: 1, durationMin: 25 }, at(D, 18, 6));
    ok("another kind owes the tick of a deleted run nothing", swim.pay?.kind === "PAID" && swim.pay.topUp === null && swim.pay.raw > 10, [before, swim.pay]);
    await E.deleteSessionCore(rl, swim.id, at(D, 18, 6));
    const r2 = await log(rl, run(45), at(D, 18, 7));
    ok("a run deleted and logged again leaves the day as it was", Math.abs((await dayRaw(rl)) - whole) < 0.11 && r2.link === null && r2.pay?.kind === "PAID" && r2.pay.topUp?.title === "Cardio", [whole, await dayRaw(rl), r2.pay]);
    const r3 = await log(rl, run(20), at(D, 19));
    ok("…and the next run owes that tick nothing", r3.pay?.kind === "PAID" && r3.pay.topUp === null, r3.pay);

    // 13b. The deleted one is replaced once: with a tick worth more than the new session, the next is still paid whole.
    const big = U();
    const bigHabit = await habit(big, "Gym", 60, "SEVERE");
    const b1 = await log(big, run(20), now, { countsAs: bigHabit });
    await E.deleteSessionCore(big, b1.id, at(D, 18, 2));
    const b2 = await log(big, run(20), at(D, 18, 3));
    const b3 = await log(big, run(20), at(D, 19));
    ok("with tick to spare, the replacement pays 0 and the next run whole", b2.pay?.kind === "PAID" && b2.pay.raw === 0 && b2.pay.topUp?.title === "Gym" && b3.pay?.kind === "PAID" && b3.pay.topUp === null && Math.abs(b3.pay.raw - curve(40)) < 0.06, [b2.pay, b3.pay]);

    // 13c. A tick by hand over one a deleted session made has nothing to do with that session.
    const hand = U();
    const handHabit = await habit(hand, "Cardio", 20, "INTRO");
    const h1 = await log(hand, run(30), now, { countsAs: handHabit });
    const hi = await prisma.taskInstance.findFirstOrThrow({ where: { userId: hand, templateId: handHabit, day: dateColumn(D) } });
    const hu = await T.undoCompletionCore(hand, hi.id, at(D, 18, 1));
    await E.deleteSessionCore(hand, h1.id, at(D, 18, 1));
    const ht = await T.completeInstanceCore(hand, handHabit, { day: D, now: at(D, 18, 30) });
    const after = await prisma.taskInstance.findFirstOrThrow({ where: { id: hi.id } });
    const h2 = await log(hand, run(30), at(D, 19));
    ok("a run after a tick by hand is paid whole", hu.ok && ht.ok && after.workoutId === null && h2.pay?.kind === "PAID" && h2.pay.topUp === null && Math.abs(h2.pay.raw - curve(60)) < 0.06, [hu, ht, after.workoutId, h2.pay]);

    // 13d. Done again by hand, the habit's second tick is not the deleted run's to give back.
    const ag = U();
    const agHabit = await habit(ag, "Cardio", 20, "INTRO");
    const a1 = await log(ag, run(45), now, { countsAs: agHabit });
    const agWhole = await dayRaw(ag);
    const more = await T.againCore(ag, agHabit, { now: at(D, 18, 30) } as never);
    const agPaid = await dayRaw(ag);
    await E.deleteSessionCore(ag, a1.id, at(D, 18, 40));
    await log(ag, run(45), at(D, 18, 41));
    ok("a run logged again leaves the habit's second tick its own", more.ok && agPaid > agWhole && Math.abs((await dayRaw(ag)) - agPaid) < 0.11, [more, agWhole, agPaid, await dayRaw(ag)]);
    // 13e. A lift with no minutes is a record.
    const nm = U();
    const nl = await lift(nm, at(D, 12), 60, {}, false);
    const nf = await L.finishLiftCore(nm, { sessionId: nl.id, reportedMin: 0 }, at(D, 13));
    eq("a lift finished with no minutes pays nothing", [nf.ok && nf.value.session.durationMin, nf.ok && nf.value.pay?.kind, await rowsOf(nm, "WORKOUT")], [0, "REFUSED", 0]);

    // 14. A habit's tick is taken off once, whichever of the day's sessions it counts for.
    const mix = async (walkFirst: boolean) => {
      const u = U();
      const h = await habit(u, "Cardio", 20, "INTRO");
      const doRun = (m: number) => log(u, run(30), at(D, 18, m), { countsAs: h });
      const doWalk = async (m: number) => {
        const res = await E.logWalkCore(u, { day: D, angleDeg: 0, distanceKm: 3.75, durationMin: 45 }, at(D, 18, m), { countsAs: h });
        if (!res.ok) throw new Error(res.error);
        return res.value;
      };
      if (walkFirst) {
        await doWalk(0);
        const r = await doRun(5);
        return { u, r, tick: 0 };
      }
      const r = await doRun(0);
      await doWalk(5);
      return { u, r, tick: (await raws(u)).find((x) => x.source === "TASK")?.rawXp ?? 0 };
    };
    const runFirst = await mix(false);
    // The run took only its own share of the curve (what it paid above the tick), and the walk starts from there.
    const own = runFirst.r.pay?.kind === "PAID" ? runFirst.r.pay.raw : 0;
    const from = -70 * Math.log(1 - own / 35);
    ok("a walk after a run that used the tick is paid whole", Math.abs((await dayRaw(runFirst.u)) - runFirst.tick - own - (curve(from + 45) - curve(from))) < 0.25, [runFirst.tick, await raws(runFirst.u)]);
    const wf = await mix(true);
    ok("a run counted as a habit a walk did keeps all its minutes", wf.r.pay?.kind === "PAID" && wf.r.pay.topUp === null && Math.abs((await dayRaw(wf.u)) - round1(curve(105))) < 0.25, [wf.r.pay, await raws(wf.u)]);

    // 15. A lift whose pay failed stays open, and the next visit pays it.
    const shaky = U();
    const sh = await lift(shaky, at(D, 18), 45, {}, false);
    const tx = prisma.$transaction;
    const errors = console.error;
    console.error = () => {};
    Object.assign(prisma, { $transaction: () => Promise.reject(new Error("rehearsal: no connection")) });
    await L.closeStaleCore(shaky, at(addDays(D, 1), 8));
    Object.assign(prisma, { $transaction: tx });
    console.error = errors;
    const still = await prisma.exerciseSession.findUniqueOrThrow({ where: { id: sh.id }, select: { endedAt: true } });
    await L.closeStaleCore(shaky, at(addDays(D, 1), 9));
    const shut = await prisma.exerciseSession.findUniqueOrThrow({ where: { id: sh.id }, select: { endedAt: true } });
    eq("a lift whose pay failed stays open until it is paid", [still.endedAt, shut.endedAt !== null, await rowsOf(shaky, "WORKOUT")], [null, true, 1]);
  } finally {
    const mine = { where: { userId: { in: users } } };
    for (const t of ["exerciseSet", "exerciseEntry", "exerciseSession", "activityEvent", "celebrationEvent", "masteryLedgerEntry", "taskDecision", "taskInstance", "taskTemplate"] as const) await (prisma[t] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany(mine).catch((err: Error) => console.log("cleanup", t, err.message.slice(0, 120)));
    await prisma.$disconnect();
  }
  console.log(bad ? `${bad} FAILED` : "all ok");
  process.exit(bad ? 1 : 0);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
