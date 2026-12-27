/**
 * An in-memory stand-in for the database, for a check that runs the real write paths (srs.ts degradeOverdueIdeas and
 * applyReviewResult, leveling.ts, nightly-runs.ts). Import it before any module that loads src/lib/prisma.ts: it takes
 * the client's place on globalThis, so the check cannot reach a real database.
 *
 * It holds ideas, Domains, Fields, ledger rows and mastery rows; every other model reads as empty. An operation runs
 * when it is awaited, and `$transaction([...])` puts everything back when one of its operations fails.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { Prisma } from "@prisma/client";

type Row = Record<string, unknown>;
export interface MemoryState {
  ideas: Row[];
  domains: Row[];
  fields: Row[];
  events: Row[];
  mastery: Row[];
}
export const db: MemoryState & { beforeTransaction: (() => void) | null } = { ideas: [], domains: [], fields: [], events: [], mastery: [], beforeTransaction: null };

export function resetDb(next: Partial<MemoryState> = {}): void {
  Object.assign(db, { ideas: [], domains: [], fields: [], events: [], mastery: [], beforeTransaction: null }, next);
}

const known = (code: string) => new Prisma.PrismaClientKnownRequestError(`memory db: ${code}`, { code, clientVersion: "memory" });
const op = <T>(run: () => T) => ({ run, then: (ok: (v: T) => unknown, no?: (e: unknown) => unknown) => new Promise<T>((resolve) => resolve(run())).then(ok, no) });
const ms = (v: unknown) => (v instanceof Date ? v.getTime() : v);

function matches(row: Row, where: Row | undefined): boolean {
  return Object.entries(where ?? {}).every(([k, want]) => {
    const have = ms(row[k]);
    if (want === null || typeof want !== "object" || want instanceof Date) return have === ms(want);
    const c = want as { in?: unknown[]; gt?: unknown; lt?: unknown; gte?: unknown; startsWith?: string };
    if (c.in && !c.in.includes(have)) return false;
    if (c.startsWith != null && !(typeof have === "string" && have.startsWith(c.startsWith))) return false;
    if (c.gt != null && !((have as number) > (ms(c.gt) as number))) return false;
    if (c.gte != null && !((have as number) >= (ms(c.gte) as number))) return false;
    if (c.lt != null && !((have as number) < (ms(c.lt) as number))) return false;
    return true;
  });
}

function write(rows: Row[], where: Row, data: Row): Row {
  const row = rows.find((r) => matches(r, where));
  if (!row) throw known("P2025");
  for (const [k, v] of Object.entries(data)) row[k] = v && typeof v === "object" && "increment" in v ? (row[k] as number) + (v as { increment: number }).increment : v;
  return row;
}

const fieldOf = (id: unknown): Row => {
  const field = db.fields.find((f) => f.id === id)!;
  return { ...field, domains: db.domains.filter((d) => d.fieldId === id).map((d) => ({ ...d, ideas: db.ideas.filter((i) => i.domainId === d.id && !i.isArchived).map((i) => ({ ...i })) })) };
};
const domainOf = (id: unknown): Row => {
  const domain = db.domains.find((d) => d.id === id);
  if (!domain) throw known("P2025");
  return { ...domain, field: fieldOf(domain.fieldId) };
};

const models: Record<string, Record<string, (a: { where?: Row; data?: Row; orderBy?: Row | Row[] }) => unknown>> = {
  idea: {
    findMany: ({ where, orderBy }) =>
      op(() => {
        const keys = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []).flatMap((o) => Object.entries(o));
        const rows = db.ideas.filter((i) => matches(i, where)).map((i) => ({ ...i }) as Row);
        return rows.sort((a, b) => {
          for (const [k, dir] of keys) {
            const [x, y] = [ms(a[k]) as number, ms(b[k]) as number];
            if (x !== y) return (x < y ? -1 : 1) * (dir === "desc" ? -1 : 1);
          }
          return 0;
        });
      }),
    findUniqueOrThrow: ({ where }) =>
      op(() => {
        const row = db.ideas.find((i) => matches(i, where));
        if (!row) throw known("P2025");
        return { ...row, domain: domainOf(row.domainId) };
      }),
    update: ({ where, data }) => op(() => write(db.ideas, where!, data!)),
  },
  domain: { findUniqueOrThrow: ({ where }) => op(() => domainOf(where!.id)), update: ({ where, data }) => op(() => write(db.domains, where!, data!)) },
  field: { findMany: ({ where }) => op(() => db.fields.filter((f) => matches(f, where)).map((f) => fieldOf(f.id))), update: ({ where, data }) => op(() => write(db.fields, where!, data!)) },
  activityEvent: {
    findMany: ({ where }) => op(() => db.events.filter((e) => matches(e, where))),
    findUnique: ({ where }) => op(() => db.events.find((e) => matches(e, (where!.userId_dedupeKey as Row) ?? where)) ?? null),
    create: ({ data }) =>
      op(() => {
        if (data!.dedupeKey != null && db.events.some((e) => e.dedupeKey === data!.dedupeKey)) throw known("P2002");
        db.events.push({ ...data });
        return data;
      }),
  },
  masteryLedgerEntry: { create: ({ data }) => op(() => (db.mastery.push({ ...data }), data)) },
};

const empty = (method: string) => (/^(findMany|groupBy)$/.test(method) ? [] : method === "count" ? 0 : method === "aggregate" ? { _sum: {}, _max: {}, _count: 0 } : null);
const modelOf = (name: string) => new Proxy({}, { get: (_, method: string) => models[name]?.[method] ?? (() => op(() => empty(method))) });

const client: Row = {
  $queryRaw: () => op(() => []),
  // The one raw write these paths make: srs.ts domainDebitOp (points, then the Domain's id).
  $executeRaw: (_: TemplateStringsArray, points: number, id: string) =>
    op(() => {
      const d = db.domains.find((x) => x.id === id)!;
      d.totalPoints = Math.max(0, (d.totalPoints as number) - points);
      return 1;
    }),
  $transaction: async (ops: { run: () => unknown }[]) => {
    db.beforeTransaction?.();
    const copy = (rows: Row[]) => rows.map((r) => ({ ...r }));
    const before = { ideas: copy(db.ideas), domains: copy(db.domains), fields: copy(db.fields), events: copy(db.events), mastery: copy(db.mastery) };
    try {
      return ops.map((o) => o.run());
    } catch (err) {
      Object.assign(db, before);
      throw err;
    }
  },
};

// Next reads this global for its request scope, which `after` needs.
(globalThis as unknown as { AsyncLocalStorage: unknown }).AsyncLocalStorage = AsyncLocalStorage;
(globalThis as unknown as { prisma: unknown }).prisma = new Proxy(client, { get: (t, name: string) => (name in t ? t[name] : name === "then" ? undefined : modelOf(name)) });
