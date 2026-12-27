/**
 * An in-memory stand-in for the database, for a check that runs Today's real cores (tasks.ts: the step tick, the tick,
 * the moves, the board's own read). Import it before any module that loads src/lib/prisma.ts: it takes the client's
 * place on globalThis, so the check cannot reach a real database.
 *
 * It holds tasks, their instances, steps, step ticks and ledger rows; every other model reads as empty. An operation
 * runs when it is awaited, and `$transaction([...])` puts everything back when one of its operations fails. The guards'
 * own SQL is not run here.
 */
import { Prisma } from "@prisma/client";

type Row = Record<string, unknown>;
type Table = "taskTemplate" | "taskInstance" | "taskSubtask" | "taskSubtaskTick" | "activityEvent";
const TABLES: readonly Table[] = ["taskTemplate", "taskInstance", "taskSubtask", "taskSubtaskTick", "activityEvent"];
const UNIQUE: Partial<Record<Table, readonly string[]>> = {
  taskInstance: ["templateId", "day", "slot"],
  taskSubtaskTick: ["subtaskId", "day"],
  activityEvent: ["userId", "dedupeKey"],
};

export const todayDb: Record<Table, Row[]> = { taskTemplate: [], taskInstance: [], taskSubtask: [], taskSubtaskTick: [], activityEvent: [] };
let seq = 0;

export function resetTodayDb(): void {
  for (const t of TABLES) todayDb[t] = [];
}

const known = (code: string) => new Prisma.PrismaClientKnownRequestError(`memory db: ${code}`, { code, clientVersion: "memory" });
const op = <T>(run: () => T) => ({ run, then: (ok: (v: T) => unknown, no?: (e: unknown) => unknown) => new Promise<T>((resolve) => resolve(run())).then(ok, no) });
const plain = (v: unknown) => (v instanceof Date ? v.getTime() : (v ?? null));

function matches(table: Table, row: Row, where: Row | undefined): boolean {
  return Object.entries(where ?? {}).every(([k, want]) => {
    if (want === undefined) return true;
    if (k === "OR") return (want as Row[]).some((w) => matches(table, row, w));
    if (k === "template") return todayDb.taskTemplate.some((t) => t.id === row.templateId && matches("taskTemplate", t, want as Row));
    // A compound unique key ({ templateId_day_slot: {...} }).
    if (k.includes("_")) return matches(table, row, want as Row);
    const have = plain(row[k]);
    if (want === null || typeof want !== "object" || want instanceof Date) return have === plain(want);
    const c = want as Row;
    const n = have as number;
    return Object.entries(c).every(([o, v]) => {
      if (o === "in") return (v as unknown[]).map(plain).includes(have);
      if (o === "not") return have !== plain(v);
      if (have === null) return false;
      const x = plain(v) as number;
      if (o === "lt") return n < x;
      if (o === "lte") return n <= x;
      if (o === "gt") return n > x;
      if (o === "gte") return n >= x;
      throw new Error(`memory db: no operator ${o}`);
    });
  });
}

const DEFAULTS: Record<Table, () => Row> = {
  taskTemplate: () => ({}),
  taskInstance: () => ({ source: "manual", minutes: null, xpPaid: 0, debtOpen: false, repaired: false, completedAt: null, workoutId: null }),
  taskSubtask: () => ({ archivedAt: null, ord: 0, createdAt: new Date(0) }),
  taskSubtaskTick: () => ({}),
  activityEvent: () => ({ receipt: null }),
};

export function insert(table: Table, data: Row, skipDuplicates = false): Row | null {
  const keys = UNIQUE[table];
  if (keys && keys.every((k) => data[k] != null) && todayDb[table].some((r) => keys.every((k) => plain(r[k]) === plain(data[k])))) {
    if (skipDuplicates) return null;
    throw known("P2002");
  }
  const row = { id: `${table}-${++seq}`, ...DEFAULTS[table](), ...data };
  todayDb[table].push(row);
  return row;
}

const seen = (table: Table, r: Row | undefined): Row | null =>
  r ? { ...r, ...(table === "taskInstance" ? { template: todayDb.taskTemplate.find((t) => t.id === r.templateId) } : {}) } : null;
const set = (r: Row, data: Row) => Object.assign(r, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));

type Args = { where?: Row; data?: Row | Row[]; create?: Row; update?: Row; skipDuplicates?: boolean };
const model = (table: Table): Record<string, (a?: Args) => unknown> => {
  const find = (a?: Args) => todayDb[table].filter((r) => matches(table, r, a?.where));
  return {
    findMany: (a) => op(() => find(a).map((r) => seen(table, r))),
    findFirst: (a) => op(() => seen(table, find(a)[0])),
    findUnique: (a) => op(() => seen(table, find(a)[0])),
    count: (a) => op(() => find(a).length),
    groupBy: () => op(() => []),
    create: (a) => op(() => insert(table, a!.data as Row)),
    createMany: (a) => op(() => ({ count: (a!.data as Row[]).filter((d) => insert(table, d, a!.skipDuplicates)).length })),
    update: (a) =>
      op(() => {
        const r = find(a)[0];
        if (!r) throw known("P2025");
        return set(r, a!.data as Row);
      }),
    updateMany: (a) => op(() => ({ count: find(a).map((r) => set(r, a!.data as Row)).length })),
    upsert: (a) => op(() => (find(a)[0] ? set(find(a)[0], a!.update!) : insert(table, a!.create!))),
    deleteMany: (a) =>
      op(() => {
        const gone = new Set(find(a));
        todayDb[table] = todayDb[table].filter((r) => !gone.has(r));
        return { count: gone.size };
      }),
  };
};
const models = Object.fromEntries(TABLES.map((t) => [t, model(t)]));

/** The two raw reads a tick makes (tasks.ts readDayTaskEvents and readDayTotals), told apart by their SQL. */
function rawRead(strings: TemplateStringsArray, values: unknown[]): Row[] {
  const sql = strings.join("?");
  const text = JSON.stringify(values);
  const onDays = todayDb.activityEvent.filter((e) => text.includes((e.day as Date).toISOString().slice(0, 10)));
  if (sql.includes(`LEFT JOIN "TaskTemplate"`)) {
    return onDays
      .filter((e) => e.source === "TASK" || e.source === "UNDO")
      .map((e) => {
        const t = todayDb.taskTemplate.find((x) => x.id === e.templateId);
        return { ...e, normTitle: t?.normTitle, title: t?.title, band: t?.band, bandOverride: t?.bandOverride, estMinutes: t?.estMinutes, machineMinutes: t?.machineMinutes };
      });
  }
  if (!sql.includes(`GROUP BY "day", "source", "sink"`)) return [];
  const groups = new Map<string, Row & { n: number; nraw: number; xp: number; raw: number; units: number }>();
  for (const e of onDays) {
    const key = `${(e.day as Date).getTime()}|${e.source}|${e.sink}`;
    const g = groups.get(key) ?? { day: e.day, source: e.source, sink: e.sink, n: 0, nraw: 0, xp: 0, raw: 0, qty: null, units: 0 };
    g.n += 1;
    g.nraw += e.rawXp == null ? 0 : 1;
    g.xp += e.xp as number;
    g.raw += (e.rawXp as number | null) ?? 0;
    g.units += e.countsForStreak ? 1 : e.source === "UNDO" ? -1 : 0;
    groups.set(key, g);
  }
  return [...groups.values()];
}

const empty = (method: string) => (/^(findMany|groupBy)$/.test(method) ? [] : method === "count" ? 0 : method === "aggregate" ? { _sum: {}, _max: {}, _count: 0 } : null);
const none = new Proxy({}, { get: (_, method: string) => () => op(() => empty(method)) });

const client: Row = {
  $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => op(() => rawRead(strings, values)),
  $executeRaw: () => op(() => 1),
  $transaction: async (ops: { run: () => unknown }[]) => {
    const before = Object.fromEntries(TABLES.map((t) => [t, todayDb[t].map((r) => ({ ...r }))]));
    try {
      return ops.map((o) => o.run());
    } catch (err) {
      Object.assign(todayDb, before);
      throw err;
    }
  },
};

(globalThis as unknown as { prisma: unknown }).prisma = new Proxy(client, {
  get: (t, name: string) => (name in t ? t[name] : name === "then" ? undefined : (models[name] ?? none)),
});
