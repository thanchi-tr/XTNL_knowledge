"use server";

import { refresh } from "next/cache";
import { getCurrentUserId } from "@/lib/user";
import { archiveDealCore, createDealCore, createOrderFromDealCore, editDealCore, moveDealCore, restoreDealCore, type DealResult } from "@/lib/deals-server";
import type { DealInput, DealPlace, DealStage } from "@/lib/deals";
import type { WorkOrderInput } from "@/lib/work-orders";

/**
 * A work tab's deals pipeline (src/lib/deals.ts holds the rules, deals-server.ts the cores): add and edit from the
 * sheet, "Move to…", archive and its Undo, and a Won deal's "Create order" (through the order list's own core). Every
 * write checks that the tab is the user's, open and keeps its customer list. Each action takes ids and a plain input,
 * never throws, and answers `{ ok, value } | { ok, error }`; `refresh: true` re-renders the current route in the same
 * response. Work, never the game: nothing here pays XP or writes the ledger.
 */

export interface DealActionOptions {
  refresh?: boolean;
}

export interface AddDealOptions extends DealActionOptions {
  /** The sheet's id for the new row (WorkDraft rowId): a second try never adds it twice. */
  id?: string;
}

async function run<T>(label: string, opts: DealActionOptions | undefined, fn: (userId: string) => Promise<DealResult<T>>): Promise<DealResult<T>> {
  try {
    const res = await fn(getCurrentUserId());
    if (res.ok && opts?.refresh === true) refresh();
    return res;
  } catch (err) {
    console.error(`${label} failed:`, err);
    return { ok: false, error: "Couldn't save that. Try again." };
  }
}

export async function createDeal(boardId: string, input: DealInput, opts?: AddDealOptions): Promise<DealResult<{ id: string }>> {
  return run("createDeal", opts, (userId) => createDealCore(userId, boardId, input, undefined, undefined, opts?.id));
}

export async function editDeal(dealId: string, input: DealInput, opts?: DealActionOptions): Promise<DealResult<{ id: string }>> {
  return run("editDeal", opts, (userId) => editDealCore(userId, dealId, input));
}

/** "Move to…": NEW | QUOTED | WON | LOST (Won and Lost stamp closedAt; back clears it). Its Undo hands back `place`: the day it closed and its order. */
export async function moveDeal(dealId: string, stage: DealStage, opts?: DealActionOptions & { place?: DealPlace | null }): Promise<DealResult<{ id: string; stage: DealStage; closedAt: string | null }>> {
  return run("moveDeal", opts, (userId) => moveDealCore(userId, dealId, stage, undefined, undefined, opts?.place));
}

export async function archiveDeal(dealId: string, opts?: DealActionOptions): Promise<DealResult<{ id: string }>> {
  return run("archiveDeal", opts, (userId) => archiveDealCore(userId, dealId));
}

export async function restoreDeal(dealId: string, opts?: DealActionOptions): Promise<DealResult<{ id: string }>> {
  return run("restoreDeal", opts, (userId) => restoreDealCore(userId, dealId));
}

/** A Won deal becomes a line on the tab's order list (the order list must be on); the deal keeps the order. */
export async function createOrderFromDeal(dealId: string, input: WorkOrderInput, opts?: AddDealOptions): Promise<DealResult<{ dealId: string; orderId: string }>> {
  return run("createOrderFromDeal", opts, (userId) => createOrderFromDealCore(userId, dealId, input, undefined, undefined, undefined, opts?.id));
}
