/**
 * What a level's gift is decided from, read (level-gift.ts has the rules). Server only, reads only: the pick is written by
 * actions/skills.ts pickFreeEmblem.
 *
 *   readGifts(userId)                what the chests and the gifts gave so far, kept for the usual seconds
 *   giftGround(db, userId, …)        all of it: the chests, the gifts and the cards are read through `db`, under the lock its
 *                                    transaction; what was done (`facts`) is the cached read of collect-server.ts, made before any lock
 */
import type { Prisma } from "@prisma/client";
import { cached } from "./cache";
import { NO_TALLY, tallyOf, wonOf, type Won } from "./collection";
import type { CollectFacts } from "./collection-types";
import { GUARD_FROM_LEVEL, type GiftGround } from "./level-gift";
import { keyOfDateColumn, type DayKey } from "./life-day";
import { isChestReceipt } from "./momentum";
import { prisma } from "./prisma";

type Db = Prisma.TransactionClient | typeof prisma;

async function readWon(db: Db, userId: string): Promise<Won> {
  const rows = await db.activityEvent.findMany({
    where: { userId, source: { in: ["CHEST", "COLLECT"] } },
    select: { source: true, day: true, occurredAt: true, qty: true, detail: true, dedupeKey: true, receipt: true },
  });
  return wonOf(
    rows.flatMap((r) => (r.source === "CHEST" && isChestReceipt(r.receipt) ? [{ day: keyOfDateColumn(r.day), receipt: r.receipt }] : [])),
    rows.flatMap((r) => (r.source === "COLLECT" ? [{ dedupeKey: r.dedupeKey, day: keyOfDateColumn(r.day), qty: r.qty, detail: r.detail, occurredAt: r.occurredAt }] : []))
  );
}

export const readGifts = (userId: string): Promise<Won["gifts"]> => cached(`gifts:${userId}`, ["activity", "life"], async () => (await readWon(prisma, userId)).gifts);

export async function giftGround(db: Db, userId: string, today: DayKey, facts: CollectFacts | null, held: Pick<GiftGround, "ownedCodes" | "freeCodes">): Promise<GiftGround> {
  // One after the other: a transaction has one connection.
  const won = await readWon(db, userId);
  const card = await db.idea.findFirst({ where: { level: { gte: GUARD_FROM_LEVEL } }, select: { id: true } });
  return { today, won, facts, tally: facts ? tallyOf(facts, today, won.topics) : NO_TALLY, cards: card !== null, ownedCodes: held.ownedCodes, freeCodes: held.freeCodes };
}
