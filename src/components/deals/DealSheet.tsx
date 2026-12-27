"use client";

/**
 * Add or edit a deal (deals.ts holds every rule the server holds too). The fields: the title, the value in dollars
 * (AUD, "1,250" or "1250.50"; shown back as "$1,250"), the stage (New · Quoted · Won · Lost; Won and Lost stamp the day
 * it closed), the customer (optional: the work frame's matcher; fixed on a customer's own page), the day it is
 * expected to close, and a note. An edit adds Archive (Undo in the dock) and, for a Won deal with no order yet,
 * "Create order": the caller closes this sheet and opens the order sheet prefilled (deals.ts orderPrefillOf); while the
 * tab's order list is off it offers to switch it on (the tab's own switch, setOrdersOn). It calls the actions itself;
 * a parent remounts it (its `key`) each time it opens. "Create order" saves what was changed here first, and the order
 * starts from it. What is typed is a draft on this device until it is saved (WorkDraft.tsx).
 */
import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { archiveDeal, createDeal, editDeal, restoreDeal } from "@/app/actions/deals";
import { setOrdersOn } from "@/app/actions/work-orders";
import { DEAL_NOTE_MAX, DEAL_STAGES, DEAL_STAGE_LABEL, DEAL_TITLE_MAX, cleanDealInput, dealStageOf, formatMoney, type DealStage, type DealView } from "@/lib/deals";
import { ordersHref } from "@/lib/work-orders";
import { customerLabelOf } from "@/lib/customer-search";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { pushToast } from "@/components/ui/toast-store";
import { CustomerPicker, type PickedCustomer } from "@/components/work/CustomerPicker";
import { DraftNote, useWorkDraft } from "@/components/work/WorkDraft";
import { focusSoon } from "@/components/work/focus";
import { undo } from "@/components/work/undo";
import { isRef, type DraftRules } from "@/components/work/work-draft";
import { useWorkContext } from "@/components/work/work-store";

export const DEAL_UNREACHABLE = "Couldn't reach the server. Check the connection and try again.";
const count = (s: string) => [...s].length;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
export async function dealCall<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch {
    return { ok: false, error: DEAL_UNREACHABLE };
  }
}

export interface DealFormValue {
  title: string;
  /** Dollars as typed. */
  value: string;
  stage: DealStage;
  /** 'YYYY-MM-DD' or "". */
  expectedCloseDay: string;
  note: string;
  customer: PickedCustomer | null;
}

const DEAL_DRAFT: DraftRules<DealFormValue> = {
  checks: { stage: (v) => dealStageOf(v) !== null, customer: (v) => isRef(v, ["number", "name"]) },
};

export function DealSheet({
  open,
  onClose,
  board,
  editing,
  initial,
  fixedCustomer = false,
  onCreateOrder,
  draftKey = null,
}: {
  open: boolean;
  onClose: () => void;
  board: { id: string; name: string; ordersOn: boolean };
  editing: DealView | null;
  initial: DealFormValue;
  /** A customer's own page: the customer is shown, not picked. */
  fixedCustomer?: boolean;
  /** A Won deal's "Create order": the caller opens the order sheet. */
  onCreateOrder?: (deal: DealView) => void;
  /** Names what is being typed, so it is kept on this device until it is saved (null: not kept). */
  draftKey?: string | null;
}) {
  const ids = useId();
  const { index } = useWorkContext();
  const draft = useWorkDraft<DealFormValue>(draftKey, initial, open, DEAL_DRAFT);
  const { v, setV } = draft;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof DealFormValue>(k: K) => (value: DealFormValue[K]) => {
    setV((x) => ({ ...x, [k]: value }));
    if (error) setError(null);
  };

  function input() {
    return { title: v.title, value: v.value, stage: v.stage, expectedCloseDay: v.expectedCloseDay, note: v.note, customerId: v.customer?.id ?? null };
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const value = input();
    const local = cleanDealInput(value);
    if (!local.ok) {
      setError(local.error);
      return;
    }
    start(async () => {
      const res = editing ? await dealCall(() => editDeal(editing.id, value, { refresh: true })) : await dealCall(() => createDeal(board.id, value, { refresh: true, id: draft.rowId() }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      draft.discard();
      onClose();
      if (!editing) pushToast({ key: `deal-new-${res.value.id}`, title: "Deal added", body: `${local.value.title} · ${formatMoney(local.value.valueCents)} · ${DEAL_STAGE_LABEL[local.value.stage]}` });
    });
  }

  function archive() {
    if (!editing) return;
    start(async () => {
      const res = await dealCall(() => archiveDeal(editing.id, { refresh: true }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // Something typed and not saved stays as a draft: Undo brings the deal back, and the sheet opens with it.
      const unsaved = changed();
      if (!unsaved) draft.discard();
      onClose();
      pushToast({
        key: `deal-arch-${editing.id}`,
        title: "Deal archived",
        body: unsaved ? `${editing.title}. Your last changes were not saved.` : editing.title,
        holdMs: 10_000,
        action: { label: "Undo", onAction: () => undo(() => restoreDeal(editing.id, { refresh: true })) },
      });
    });
  }

  function ordersOn() {
    start(async () => {
      const res = await dealCall(() => setOrdersOn(board.id, true, { refresh: true }));
      if (!res.ok) setError(res.error);
      else focusSoon(`${ids}-make`);
    });
  }

  /** Something here differs from what the deal was opened with. */
  function changed(): boolean {
    return JSON.stringify(v) !== JSON.stringify(draft.start);
  }

  /** "Create order": what was changed here is saved first (never dropped), and the order starts from it. */
  function createOrder() {
    if (!editing || !onCreateOrder || pending) return;
    if (!changed()) {
      onCreateOrder(editing);
      return;
    }
    const value = input();
    const local = cleanDealInput(value);
    if (!local.ok) {
      setError(local.error);
      return;
    }
    setError(null);
    start(async () => {
      const res = await dealCall(() => editDeal(editing.id, value, { refresh: true }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      draft.discard();
      const c = v.customer;
      const phone = c ? (c.id === editing.customer?.id ? editing.customer.phone : (index?.customers.find((x) => x.id === c.id)?.phone ?? null)) : null;
      onCreateOrder({ ...editing, title: local.value.title, valueCents: local.value.valueCents, customer: c ? { id: c.id, number: c.number, name: c.name, phone } : null });
    });
  }

  // Moved off Won here and not saved: no order to make from it.
  const won = editing?.stage === "WON" && v.stage === "WON";
  return (
    <Sheet
      open={open}
      onClose={() => !pending && onClose()}
      title={editing ? "Edit deal" : "New deal"}
      description={editing ? `On ${board.name} · ${DEAL_STAGE_LABEL[editing.stage]}` : `On ${board.name}. What it is, what it is worth, and where it stands.`}
      footer={
        <div className="st-foot">
          {error && (
            <p className="st-err st-foot-err" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" type="submit" form={`${ids}-form`} disabled={pending}>
            {pending ? "Saving…" : editing ? "Save" : "Add deal"}
          </Button>
          {editing && (
            <Button variant="quiet" onClick={archive} disabled={pending}>
              Archive
            </Button>
          )}
        </div>
      }
    >
      <form id={`${ids}-form`} className="st-form" onSubmit={save} noValidate>
        <DraftNote
          show={draft.restored}
          disabled={pending}
          onAgain={() => {
            draft.startAgain();
            setError(null);
          }}
        />
        {editing && won && (
          <div className="dl-won">
            {editing.order ? (
              <p className="st-hint">
                Its order: <b>{editing.order.item}</b>. <Link href={ordersHref(board.id)}>Open the order list</Link>
              </p>
            ) : board.ordersOn ? (
              <>
                <p className="st-hint">Won. Put it on the order list: the customer and this deal&apos;s title are filled in.</p>
                <Button id={`${ids}-make`} variant="secondary" icon="plus" onClick={createOrder} disabled={pending || !onCreateOrder} aria-haspopup="dialog">
                  Create order
                </Button>
              </>
            ) : (
              <>
                <p className="st-hint">Won. This tab keeps no order list yet: switch it on to turn this deal into an order (nothing else changes).</p>
                <Button variant="secondary" onClick={ordersOn} disabled={pending}>
                  Turn the order list on
                </Button>
              </>
            )}
          </div>
        )}

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-title`}>
            Deal <span className="t-meta">{count(v.title.trim())}/{DEAL_TITLE_MAX}</span>
          </label>
          <input id={`${ids}-title`} className="st-input" value={v.title} onChange={(e) => set("title")(e.target.value)} maxLength={DEAL_TITLE_MAX + 8} autoComplete="off" placeholder="NBN 100 for the shop" data-autofocus />
        </div>

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-value`}>
            Value <span className="t-meta">AUD</span>
          </label>
          <div className="dl-money-in">
            <span aria-hidden="true">$</span>
            <input id={`${ids}-value`} className="st-input" inputMode="decimal" value={v.value} onChange={(e) => set("value")(e.target.value)} autoComplete="off" placeholder="1,250" />
          </div>
        </div>

        <fieldset className="st-field">
          <legend className="st-label">Stage</legend>
          <div className="st-channels" role="radiogroup" aria-label="Stage">
            {DEAL_STAGES.map((s) => (
              <label key={s} className="st-chan">
                <input type="radio" name={`${ids}-stage`} value={s} checked={v.stage === s} onChange={() => set("stage")(s)} />
                {DEAL_STAGE_LABEL[s]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-cust`}>
            Customer <span className="t-meta">optional</span>
          </label>
          {fixedCustomer && v.customer ? <p className="st-picked st-picked-l">{customerLabelOf(v.customer)}</p> : <CustomerPicker id={`${ids}-cust`} value={v.customer} onChange={(c) => set("customer")(c)} disabled={pending} />}
        </div>

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-close`}>
            Expected to close <span className="t-meta">optional</span>
          </label>
          <input id={`${ids}-close`} className="st-input" type="date" value={v.expectedCloseDay} min="2000-01-01" max="2099-12-31" onChange={(e) => set("expectedCloseDay")(e.target.value)} />
        </div>

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-note`}>
            Note <span className="t-meta">{count(v.note.trim())}/{DEAL_NOTE_MAX}</span>
          </label>
          <textarea id={`${ids}-note`} className="st-input" rows={3} value={v.note} onChange={(e) => set("note")(e.target.value)} maxLength={DEAL_NOTE_MAX + 20} />
        </div>
      </form>
    </Sheet>
  );
}
