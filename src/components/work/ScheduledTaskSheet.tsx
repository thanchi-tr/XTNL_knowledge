"use client";

/**
 * Add or edit a scheduled task (scheduled-tasks.ts holds every rule the server holds too). The ONE sheet lives in the
 * work frame's header (ScheduledSheetHost) and opens from anywhere under it (work-store openScheduledSheet): the New
 * menu, an agenda row, a customer's page.
 *
 *   Task        the title (1..200)
 *   When        a date and a time on the user's clock (LIFE_TZ), or All day (the day only; its reminder at 09:00)
 *   How         Call · Visit · Email · Message · Other (the app's own glyphs, each with its word)
 *   Customer    only on a tab whose customer list is on (or a task that already has one): the same live matcher as
 *               the header (customer-search.ts) over the frame's index, "Jane Nguyen · C-1042"
 *   Collection  once a customer is chosen (Phase 2, crm.ts): their open task collections (the frame's index), or
 *               "New collection…" made right here (a name, optionally one of their orders); another customer clears it
 *   Detail      optional (≤ 500)
 *   Reminder    on by default: the bell, the in-app banner and a push to each device turned on in Settings ›
 *               Notifications. Moving the time arms it again (remindSentAt cleared on the server)
 *
 * An edit's footer also marks it done (with "Log to history" for a customer's task: an action, prefilled from the
 * channel, and a brief, prefilled from the title, written to their log in the same transaction), opens a done one
 * again, and archives (with Undo in the dock). Each of these saves what was typed first; Done and Open again stop when
 * it cannot be saved, Archive goes on and says so.
 *
 * What is typed is a draft on this device until it is saved (WorkDraft.tsx): Back, a reload or a failed save keeps it.
 */
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { archiveScheduledTask, createScheduledTask, doneScheduledTask, editScheduledTask, reopenScheduledTask, restoreScheduledTask } from "@/app/actions/scheduled-tasks";
import { createTaskCollection, customerOrderOptions } from "@/app/actions/crm";
import { COLLECTION_NAME_MAX, cleanCollectionInput, type CollectionOrderRef } from "@/lib/crm";
import {
  CHANNELS,
  CHANNEL_WORDS,
  SCHEDULED_DETAIL_MAX,
  SCHEDULED_TITLE_MAX,
  allDayPassed,
  channelOf,
  cleanScheduledInput,
  logActionOf,
  reminderPassed,
  whenLineOf,
  type Channel,
  type ScheduledTaskInput,
} from "@/lib/scheduled-tasks";
import { CUSTOMER_ACTIONS, CUSTOMER_ACTION_LABEL, INTERACTION_BRIEF_MAX, cleanAction, cleanBrief, type CustomerAction } from "@/lib/customers";
import { customerLabelOf, matchCustomers, prepareIndex, type WorkIndex } from "@/lib/customer-search";
import { reach } from "@/lib/reach";
import { newRowId } from "@/lib/work-once";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { Switch } from "@/components/ui/Switch";
import { pushToast } from "@/components/ui/toast-store";
import { ActionMark, ChannelGlyph } from "./ChannelGlyph";
import { CustomerResult } from "./WorkSearch";
import { DraftNote, useWorkDraft } from "./WorkDraft";
import { focusSoon } from "./focus";
import { tellTasksChanged } from "./tasks-changed";
import { undo } from "./undo";
import { isRef, type DraftRules } from "./work-draft";
import { clearScheduledSheet, closeScheduledSheet, useScheduledSheet, type SheetRequest, type WorkFrameBoard } from "./work-store";

const PICKER_CAP = 6;
const count = (s: string) => [...s].length;

/** The sheet, mounted once by the work header: it follows the work store's requests. */
export function ScheduledSheetHost({ board, index }: { board: WorkFrameBoard; index: WorkIndex | null }) {
  const req = useScheduledSheet();
  const pathname = usePathname();
  // The frame stays while the page under it changes (Back, a link): the sheet closes with its page. When the frame
  // itself goes, the request goes too, so the sheet never opens by itself on the next visit. Passive on purpose: a
  // frame that suspends for a moment keeps its open form. What was typed is kept as a draft either way.
  useEffect(() => closeScheduledSheet, [pathname]);
  useEffect(() => clearScheduledSheet, []);
  if (!req) return null;
  return <ScheduledTaskSheet key={req.key} req={req} board={board} index={index} />;
}

/** The Collection picker's "New collection…" choice. */
const NEW_COLLECTION = "__new";

type Picked = { id: string; number: string; name: string };

/** The customer a task starts with, as the picker shows it. */
function customerOf(req: SheetRequest, index: WorkIndex | null): Picked | null {
  if (req.task?.customer) return { id: req.task.customer.id, number: req.task.customer.number, name: req.task.customer.name };
  if (req.customer) return req.customer;
  if (!req.customerId) return null;
  const c = index?.customers.find((x) => x.id === req.customerId);
  return c ? { id: c.id, number: c.number, name: c.name } : null;
}

/** Everything typed or picked in the sheet, kept as a draft until it is saved. */
interface TaskForm {
  title: string;
  day: string;
  time: string;
  allDay: boolean;
  channel: Channel;
  customer: Picked | null;
  collection: { id: string; name: string } | null;
  detail: string;
  remind: boolean;
  newOpen: boolean;
  newName: string;
  newOrder: string;
  logOpen: boolean;
  logOn: boolean;
  /** Null: as the task's own way of contact and title have it. */
  logAction: CustomerAction | null;
  logBrief: string | null;
}

function formOf(req: SheetRequest, index: WorkIndex | null): TaskForm {
  const edit = req.task;
  const collection = edit?.collection ?? req.collection ?? null;
  return {
    title: edit?.title ?? req.title ?? "",
    day: req.when.slice(0, 10),
    time: edit?.allDay ? "09:00" : req.when.slice(11, 16),
    allDay: edit?.allDay ?? false,
    channel: edit?.channel ?? req.channel ?? "CALL",
    customer: customerOf(req, index),
    collection: collection ? { id: collection.id, name: collection.name } : null,
    detail: edit?.detail ?? "",
    remind: edit?.remind ?? true,
    newOpen: false,
    newName: "",
    newOrder: "",
    logOpen: false,
    logOn: true,
    logAction: null,
    logBrief: null,
  };
}

const TASK_DRAFT: DraftRules<TaskForm> = {
  checks: {
    channel: (v) => channelOf(v) !== null,
    customer: (v) => isRef(v, ["number", "name"]),
    collection: (v) => isRef(v, ["name"]),
    logAction: (v) => v === null || cleanAction(v).ok,
    logBrief: (v) => v === null || typeof v === "string",
  },
  together: [
    ["day", "time", "allDay"],
    ["customer", "collection", "newOpen", "newName", "newOrder"],
  ],
  quiet: ["newOpen", "logOpen", "logOn"],
};

/** Which draft a request opens: the task's own, or a new one's by where it starts from. */
export function taskDraftKey(boardId: string, req: Pick<SheetRequest, "task" | "customerId" | "title" | "collection">): string {
  return req.task ? `task:${req.task.id}` : ["task-new", boardId, req.customerId ?? "", req.collection?.id ?? "", req.title ?? ""].join(":");
}

/** The task's own fields, as the server takes them. */
export function taskInputOf(v: Omit<TaskForm, "newOpen" | "newName" | "newOrder" | "logOpen" | "logOn" | "logAction" | "logBrief">): ScheduledTaskInput {
  const { title, detail, day, time, allDay, channel, remind, customer } = v;
  const collectionId = v.collection?.id ?? null;
  return { title, detail, when: allDay ? day : `${day}T${time}`, allDay, channel, remind, customerId: customer?.id ?? null, collectionId: customer ? collectionId : null };
}

/** Something in the task's own fields differs from what is saved (an untouched task is never written again). */
export function taskChanged(saved: ScheduledTaskInput, now: ScheduledTaskInput): boolean {
  return JSON.stringify(saved) !== JSON.stringify(now);
}

function ScheduledTaskSheet({ req, board, index }: { req: SheetRequest; board: WorkFrameBoard; index: WorkIndex | null }) {
  const ids = useId();
  const edit = req.task;
  const draft = useWorkDraft<TaskForm>(taskDraftKey(board.id, req), formOf(req, index), req.open, TASK_DRAFT);
  const { v, setV } = draft;
  const { title, day, time, allDay, channel, customer, detail, remind, newOpen, newName, newOrder, logOpen, logOn } = v;
  const set =
    <K extends keyof TaskForm>(k: K) =>
    (value: TaskForm[K]) =>
      setV((x) => ({ ...x, [k]: value }));
  const setTitle = set("title");
  const setDay = set("day");
  const setTime = set("time");
  const setAllDay = set("allDay");
  const setChannel = set("channel");
  const setDetail = set("detail");
  const setRemind = set("remind");
  const setNewOpen = set("newOpen");
  const setNewName = set("newName");
  const setNewOrder = set("newOrder");
  const setLogOpen = set("logOpen");
  const setLogOn = set("logOn");
  const setLogAction = set("logAction");
  const setLogBrief = set("logBrief");
  const collectionId = v.collection?.id ?? null;
  const setCollection = set("collection");
  // The log's action and brief follow the way of contact and the title until they are changed by hand.
  const logAction = v.logAction ?? logActionOf(channel);
  const logBrief = v.logBrief ?? title;
  /** The task as the server has it: what the fields are compared with. */
  const [saved, setSaved] = useState<ScheduledTaskInput>(() => taskInputOf(draft.start));
  // The collections made in this sheet (not in the index until it reloads).
  const [made, setMade] = useState<{ id: string; customerId: string; name: string }[]>([]);
  /** The id the next collection made here is added under (work-once.ts): a second try is still one collection. */
  const collectionRow = useRef<string | null>(null);
  const collectionRowId = () => (collectionRow.current ??= newRowId());
  const [orders, setOrders] = useState<CollectionOrderRef[] | "failed" | null>(null);
  const [newError, setNewError] = useState<string | null>(null);
  const [picking, setPicking] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  /** When the sheet opened: whether the 09:00 of an all-day task has gone by. */
  const [openedAt] = useState(() => new Date());

  const showCustomer = board.crmOn || Boolean(edit?.customer);
  const prepared = useMemo(() => (index ? prepareIndex(index.customers) : null), [index]);
  const picks = prepared && picking.trim() ? matchCustomers(prepared, picking, { limit: PICKER_CAP }) : null;
  const done = Boolean(edit?.doneAt);

  /** Another customer (or none) takes the task out of its collection. */
  function setCustomer(next: Picked | null) {
    if (next?.id !== customer?.id) {
      setCollection(null);
      collectionRow.current = null;
      setNewOpen(false);
      setOrders(null);
    }
    set("customer")(next);
    focusSoon(next ? `${ids}-cust-x` : `${ids}-cust`);
  }

  // The chosen customer's open collections: the frame's index, the ones made here, and the task's own (closed, say).
  const collections: { id: string; name: string }[] = [];
  if (customer) {
    const own = draft.start.collection && customer.id === draft.start.customer?.id ? [draft.start.collection] : [];
    const theirs = [...(index?.collections ?? []).filter((c) => c.customerId === customer.id), ...made.filter((c) => c.customerId === customer.id), ...own, ...(v.collection ? [v.collection] : [])];
    for (const c of theirs) if (!collections.some((x) => x.id === c.id)) collections.push(c);
  }

  // The customer's orders, for a new collection: read when it opens (a restored draft may hold it open).
  const ordersOf = board.ordersOn && newOpen && customer && orders === null ? customer.id : null;
  useEffect(() => {
    if (!ordersOf || !req.open) return;
    let live = true;
    void reach(() => customerOrderOptions(ordersOf)).then((res) => {
      if (live) setOrders(res.ok ? res.value : "failed");
    });
    return () => {
      live = false;
    };
  }, [ordersOf, req.open]);

  function pickCollection(value: string) {
    setNewError(null);
    if (value !== NEW_COLLECTION) {
      setNewOpen(false);
      const c = collections.find((x) => x.id === value);
      setCollection(c ? { id: c.id, name: c.name } : null);
      return;
    }
    setNewOpen(true);
    collectionRow.current = null;
    setNewName("");
    setNewOrder("");
    if (orders === "failed") setOrders(null);
    focusSoon(`${ids}-coll-name`);
  }

  function addCollection() {
    if (!customer) return;
    const value = { name: newName, orderId: newOrder || null };
    const local = cleanCollectionInput(value);
    if (!local.ok) {
      setNewError(local.error);
      return;
    }
    const forCustomer = customer.id;
    setNewError(null);
    start(async () => {
      const res = await reach(() => createTaskCollection(forCustomer, value, { refresh: true, id: collectionRowId() }));
      if (!res.ok) {
        setNewError(res.error);
        return;
      }
      joinCollection({ id: res.value.id, customerId: forCustomer, name: res.value.name });
      focusSoon(`${ids}-coll`);
    });
  }

  /** A collection just made: the task goes into it, and its form closes. */
  function joinCollection(c: { id: string; customerId: string; name: string }) {
    collectionRow.current = null;
    setMade((m) => [...m, c]);
    setV((x) => ({ ...x, collection: { id: c.id, name: c.name }, newOpen: false, newName: "", newOrder: "" }));
  }

  function input(): ScheduledTaskInput {
    return taskInputOf(v);
  }

  /** What is typed and not saved: checked here first (`error`), or null when there is nothing to save. */
  function unsaved(): { value: ScheduledTaskInput; collection: { name: string; orderId: string | null } | null } | { error: string } | null {
    const value = input();
    // A collection named but not yet added is made first, and the task goes into it (a save never drops the name).
    const collection = newOpen && customer && newName.trim() ? { name: newName, orderId: newOrder || null } : null;
    if (edit && !collection && !taskChanged(saved, value)) return null;
    const local = cleanScheduledInput(value);
    if (!local.ok) return { error: local.error };
    if (collection) {
      const checked = cleanCollectionInput(collection);
      if (!checked.ok) return { error: checked.error };
    }
    return { value, collection };
  }

  /** Writes it: the named collection, then the task. An edit then compares with what was just saved. */
  async function write(u: { value: ScheduledTaskInput; collection: { name: string; orderId: string | null } | null }) {
    let value = u.value;
    if (u.collection && customer) {
      const forCustomer = customer.id;
      const wanted = u.collection;
      const res = await reach(() => createTaskCollection(forCustomer, wanted, { id: collectionRowId() }));
      if (!res.ok) return res;
      joinCollection({ id: res.value.id, customerId: forCustomer, name: res.value.name });
      value = { ...value, collectionId: res.value.id };
    }
    const res = await reach(() => (edit ? editScheduledTask(edit.id, value, { refresh: true }) : createScheduledTask(board.id, value, { refresh: true, id: draft.rowId() })));
    if (res.ok) setSaved(value);
    return res;
  }

  /** It is all saved: the draft goes, the sheet closes, and the reminder banner looks again. */
  function finish() {
    draft.discard();
    closeScheduledSheet();
    tellTasksChanged();
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const u = unsaved();
    if (!u) {
      finish();
      return;
    }
    if ("error" in u) {
      setError(u.error);
      return;
    }
    setError(null);
    start(async () => {
      const res = await write(u);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      finish();
      if (!edit) pushToast({ key: `st-new-${res.value.id}`, title: "Scheduled", body: `${res.value.title} · ${whenLineOf(res.value, new Date())}` });
    });
  }

  /** What is typed goes in first (Done and Open again never drop it). False: it could not, and the sheet says why. */
  async function saveFirst(u: ReturnType<typeof unsaved>): Promise<boolean> {
    if (!u || "error" in u) return true;
    const res = await write(u);
    if (!res.ok) setError(res.error);
    return res.ok;
  }

  function markDone(withLog: boolean) {
    if (!edit) return;
    const u = unsaved();
    if (u && "error" in u) {
      setError(u.error);
      return;
    }
    let log: { action: string; brief: string } | null = null;
    if (withLog) {
      const action = cleanAction(logAction);
      const brief = cleanBrief(logBrief);
      if (!action.ok || !brief.ok) {
        setError(!action.ok ? action.error : brief.ok ? null : brief.error);
        return;
      }
      log = { action: action.value, brief: brief.value };
    }
    setError(null);
    start(async () => {
      if (!(await saveFirst(u))) return;
      const res = await reach(() => doneScheduledTask(edit.id, log, { refresh: true }));
      if (!res.ok) {
        setError(u ? `${res.error} Your changes are saved.` : res.error);
        return;
      }
      finish();
      const interactionId = res.value.interactionId;
      pushToast({
        key: `st-done-${edit.id}`,
        title: log ? "Done and logged" : "Done",
        body: title.trim(),
        holdMs: 10_000,
        action: { label: "Undo", onAction: () => undo(() => reopenScheduledTask(edit.id, interactionId, { refresh: true })) },
      });
    });
  }

  function reopen() {
    if (!edit) return;
    const u = unsaved();
    if (u && "error" in u) {
      setError(u.error);
      return;
    }
    setError(null);
    start(async () => {
      if (!(await saveFirst(u))) return;
      const res = await reach(() => reopenScheduledTask(edit.id, null, { refresh: true }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      finish();
    });
  }

  /** What is typed is saved with it when it can be; a field that is wrong, or a refusal, never holds the archive back. */
  function archive() {
    if (!edit) return;
    const u = unsaved();
    setError(null);
    start(async () => {
      let kept = true;
      if (u) kept = !("error" in u) && (await write(u)).ok;
      const res = await reach(() => archiveScheduledTask(edit.id, { refresh: true }));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (kept) finish();
      else {
        // The draft stays: after Undo the sheet opens with what was typed.
        closeScheduledSheet();
        tellTasksChanged();
      }
      pushToast({
        key: `st-arch-${edit.id}`,
        title: "Scheduled task archived",
        body: kept ? title.trim() : `${edit.title}. Your last changes were not saved.`,
        holdMs: 10_000,
        action: { label: "Undo", onAction: () => undo(() => restoreScheduledTask(edit.id, { refresh: true })) },
      });
    });
  }

  /** The log block opens at the top of a form taller than a phone, far from its button: it takes the focus there. */
  function toggleLog() {
    setLogOpen(!logOpen);
    if (!logOpen) focusSoon(`${ids}-log`);
  }

  const titleId = `${ids}-title`;
  return (
    <Sheet
      open={req.open}
      onClose={() => {
        if (!pending) closeScheduledSheet();
      }}
      title={edit ? "Edit scheduled task" : "New scheduled task"}
      description={edit ? `On ${board.name}${done ? " · done" : ""}` : `On ${board.name}. When, what, how, and for whom.`}
      footer={
        <div className="st-foot">
          {error && (
            <p className="st-err st-foot-err" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" size="lg" type="submit" form={`${ids}-form`} disabled={pending}>
            {pending ? "Saving…" : edit ? "Save" : "Schedule"}
          </Button>
          {edit && !done && (
            <Button variant="secondary" onClick={() => (customer ? toggleLog() : markDone(false))} disabled={pending} aria-expanded={customer ? logOpen : undefined}>
              Mark done
            </Button>
          )}
          {edit && done && (
            <Button variant="secondary" onClick={reopen} disabled={pending}>
              Open again
            </Button>
          )}
          {edit && (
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
            setNewError(null);
          }}
        />
        {edit && !done && customer && logOpen && (
          <fieldset className="st-log">
            <legend className="st-label">Mark done</legend>
            <div className="st-switch-row">
              <span>
                Log to history
                <span className="t-meta">An entry in {customerLabelOf(customer)}&apos;s log, now.</span>
              </span>
              <Switch id={`${ids}-log`} checked={logOn} onChange={setLogOn} label="Log to history" />
            </div>
            {logOn && (
              <>
                <div className="crm-chips" role="radiogroup" aria-label="What happened">
                  {CUSTOMER_ACTIONS.map((a) => (
                    <label key={a} className="crm-chip">
                      <input type="radio" name={`${ids}-act`} value={a} checked={logAction === a} onChange={() => setLogAction(a)} />
                      <ActionMark action={a} />
                      {CUSTOMER_ACTION_LABEL[a]}
                    </label>
                  ))}
                </div>
                <label className="st-label" htmlFor={`${ids}-brief`}>
                  Brief <span className="t-meta">{count(logBrief.trim())}/{INTERACTION_BRIEF_MAX}</span>
                </label>
                <textarea id={`${ids}-brief`} className="st-input" rows={2} value={logBrief} onChange={(e) => setLogBrief(e.target.value)} maxLength={INTERACTION_BRIEF_MAX + 20} />
              </>
            )}
            <div className="st-foot">
              <Button variant="primary" onClick={() => markDone(logOn)} disabled={pending}>
                {logOn ? "Done and log" : "Done"}
              </Button>
            </div>
          </fieldset>
        )}

        <div className="st-field">
          <label className="st-label" htmlFor={titleId}>
            Task <span className="t-meta">{count(title.trim())}/{SCHEDULED_TITLE_MAX}</span>
          </label>
          <input id={titleId} className="st-input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={SCHEDULED_TITLE_MAX + 8} autoComplete="off" placeholder="Ring Jane about the quote" data-autofocus />
        </div>

        <fieldset className="st-field">
          <legend className="st-label">When</legend>
          <div className="st-when">
            <input className="st-input" type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
            {!allDay && <input className="st-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />}
          </div>
          <div className="st-switch-row">
            <span>
              All day
              <span className="t-meta">{!allDay ? "At a time." : remind && allDayPassed(day, openedAt) ? "The day only. Its 09:00 has passed: for a reminder, turn this off and pick a time." : "The day only; its reminder at 09:00."}</span>
            </span>
            <Switch checked={allDay} onChange={setAllDay} label="All day" />
          </div>
        </fieldset>

        <fieldset className="st-field">
          <legend className="st-label">How</legend>
          <div className="st-channels" role="radiogroup" aria-label="How">
            {CHANNELS.map((c) => (
              <label key={c} className="st-chan">
                <input type="radio" name={`${ids}-chan`} value={c} checked={channel === c} onChange={() => setChannel(c)} />
                <ChannelGlyph channel={c} />
                {CHANNEL_WORDS[c]}
              </label>
            ))}
          </div>
        </fieldset>

        {showCustomer && (
          <div className="st-field">
            <label className="st-label" htmlFor={`${ids}-cust`}>
              Customer <span className="t-meta">optional</span>
            </label>
            {customer ? (
              <div className="st-picked">
                <span className="st-picked-l">{customerLabelOf(customer)}</span>
                <button id={`${ids}-cust-x`} type="button" className="st-x" onClick={() => setCustomer(null)} aria-label={`Remove the customer ${customerLabelOf(customer)}`}>
                  <Icon name="x" />
                </button>
              </div>
            ) : index ? (
              <>
                <input
                  id={`${ids}-cust`}
                  className="st-input"
                  type="search"
                  value={picking}
                  onChange={(e) => setPicking(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter takes the top match (as the header search does), never submits the sheet; ↓ moves into the list.
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const top = picks?.results[0];
                      if (top) {
                        setCustomer({ id: top.entry.id, number: top.entry.number, name: top.entry.name });
                        setPicking("");
                      }
                    } else if (e.key === "ArrowDown") {
                      const first = e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".st-pick");
                      if (first) {
                        e.preventDefault();
                        first.focus();
                      }
                    }
                  }}
                  placeholder="Customer ID, name or phone"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={`${ids}-cust-n`}
                />
                <p id={`${ids}-cust-n`} className="st-hint" aria-live="polite">
                  {!picking.trim() ? "Type to find a customer of this tab." : picks && picks.total > 0 ? `${picks.total} found.` : "No customer matches."}
                </p>
                {picks && picks.results.length > 0 && (
                  <ul className="st-picks" aria-label="Matching customers">
                    {picks.results.map((m) => (
                      <li key={m.entry.id}>
                        <button
                          type="button"
                          className="st-pick"
                          onClick={() => {
                            setCustomer({ id: m.entry.id, number: m.entry.number, name: m.entry.name });
                            setPicking("");
                          }}
                        >
                          <CustomerResult m={m} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="st-hint">The customer list couldn&apos;t load. Save without one, or try again.</p>
            )}
          </div>
        )}

        {showCustomer && customer && (
          <div className="st-field">
            <label className="st-label" htmlFor={`${ids}-coll`}>
              Collection <span className="t-meta">optional</span>
            </label>
            <select id={`${ids}-coll`} className="st-input st-select" value={newOpen ? NEW_COLLECTION : (collectionId ?? "")} onChange={(e) => pickCollection(e.target.value)} disabled={pending}>
              <option value="">No collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={NEW_COLLECTION}>New collection…</option>
            </select>
            {!newOpen && <p className="st-hint">Groups {customer.name}&apos;s tasks for one job: a new service, an order.</p>}
            {newOpen && (
              <fieldset className="st-newcoll">
                <legend className="st-label">New collection for {customer.name}</legend>
                <label className="st-label" htmlFor={`${ids}-coll-name`}>
                  Name <span className="t-meta">{count(newName.trim())}/{COLLECTION_NAME_MAX}</span>
                </label>
                <input
                  id={`${ids}-coll-name`}
                  className="st-input"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setNewError(null);
                  }}
                  onKeyDown={(e) => {
                    // Enter adds the collection, never submits the sheet.
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCollection();
                    }
                  }}
                  maxLength={COLLECTION_NAME_MAX + 8}
                  autoComplete="off"
                  placeholder="New NBN service"
                />
                {board.ordersOn && (
                  <>
                    <label className="st-label" htmlFor={`${ids}-coll-order`}>
                      For an order <span className="t-meta">optional</span>
                    </label>
                    <select id={`${ids}-coll-order`} className="st-input st-select" value={newOrder} onChange={(e) => setNewOrder(e.target.value)} disabled={!Array.isArray(orders)}>
                      <option value="">{orders === null ? "Loading their orders…" : orders === "failed" ? "Couldn't load their orders" : orders.length === 0 ? "No orders for them" : "No order"}</option>
                      {(Array.isArray(orders) ? orders : []).map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.item}
                          {o.ordered ? " (ordered)" : ""}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                {newError && (
                  <p className="st-err" role="alert">
                    {newError}
                  </p>
                )}
                <div className="st-foot">
                  <Button variant="secondary" onClick={addCollection} disabled={pending}>
                    Add collection
                  </Button>
                  <Button
                    variant="quiet"
                    onClick={() => {
                      setNewOpen(false);
                      setNewError(null);
                      focusSoon(`${ids}-coll`);
                    }}
                    disabled={pending}
                  >
                    Cancel
                  </Button>
                </div>
              </fieldset>
            )}
          </div>
        )}

        <div className="st-field">
          <label className="st-label" htmlFor={`${ids}-detail`}>
            Detail <span className="t-meta">{count(detail.trim())}/{SCHEDULED_DETAIL_MAX}</span>
          </label>
          <textarea id={`${ids}-detail`} className="st-input" rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} maxLength={SCHEDULED_DETAIL_MAX + 20} />
        </div>

        <div className="st-switch-row">
          <span>
            Reminder
            <span className="t-meta">
              {remind ? (
                <>
                  At its time: the bell, a banner while the app is open, and a notification on each device turned on in <Link href="/settings#notifications" target="_blank" rel="noopener">Settings › Notifications</Link>.
                </>
              ) : (
                "Off: it stays on the agenda, with no reminder."
              )}
            </span>
          </span>
          <Switch checked={remind} onChange={setRemind} label="Reminder" />
        </div>
        {edit?.remindSentAt && !reminderPassed(edit) && remind && <p className="st-hint">Its reminder was sent. Move the time to be reminded again.</p>}
      </form>
    </Sheet>
  );
}
