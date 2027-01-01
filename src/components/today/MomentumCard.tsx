"use client";

/**
 * What today has earned, on Today: the level bar, the days, the three things and the chest. No box; it renders only once
 * momentum is live (`{live: false}` draws nothing), and a work tab never draws it (TodayBoard).
 *
 *   phone   5 ▬▬▬▬▬▬▬──── 6            the bar, a link to You; a done task's check lands on its end
 *           Day 12  ● ● ◐ ○ · ·   [▣]  a button for the day sheet, and the chest
 *           (✓) Goal  ( ) Body  ( ) Task   each opens the sheet for the three; the row goes once the chest is opened
 *   wide    the same four on one line above the lanes (today.css .strip, momentum.css)
 *
 * Before the first deed there is nothing to count, so nothing is counted: an empty bar, and what opens the chest.
 * A task ticked on the board closes its ring and today's dot at once (`doneNow`, `activeNow`), before the page has it.
 *
 * The server actions arrive as props (TodayBoard passes actions/momentum's), so this module imports no server code and
 * the checks render it over fixtures. Styles: momentum.css and reward.css (imported by TodayBoard).
 *
 * Credits (blueprint P16): `credits` (Today's tags, null while CREDITS_LAUNCH_DAY is not in force) reaches the rows of
 * the three as their "+10 cr" price tags; the strip itself has no total of them.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { medalOf } from "@/lib/days";
import { addDays, type DayKey } from "@/lib/life-day";
import type { Receipt } from "@/lib/life-types";
import type { CelebrationEvent } from "@/lib/celebration-types";
import type { AwayResult, ChestOpenResult, ChestView, MomentumView, QuestView, RunMark, RunView, SwapResult } from "@/lib/momentum-server";
import type { DaysView, LevelView } from "@/lib/reward-types";
import type { CreditTags } from "@/lib/credits";
import { COSMETICS, MOMENTUM, questLabelOf, type QuestSlot } from "@/lib/momentum";
import { kneePay, receiptCritOf, roundTo } from "@/lib/life-grade";
import { levelOf } from "@/lib/level";
import { refreshPending } from "@/components/celebrate/stage";
import type { CollectionActions } from "@/components/collection/actions";
import { collectionWords } from "@/components/collection/collection-words";
import { ChestArt } from "@/components/reward/ChestArt";
import { FlameLook } from "@/components/reward/ChestStage";
import { LevelBar } from "@/components/reward/LevelBar";
import { MedalGlyph, WeekDots } from "@/components/reward/WeekDots";
import { readRevealed, writeRevealed } from "@/components/reward/revealed";
import { barWords, chestDayWords, chestTier, dayWords, paidXp, weekWords } from "@/components/reward/reward-words";
import { COLLECTION_PATH } from "@/components/shell/nav";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { ChestSheet } from "./ChestSheet";
import { QuestSheet } from "./QuestSheet";

// ═══ Pure display rules (exported for TodayBoard and scripts/today-ui-check.ts) ═══════════════════

/** An action's answer, as actions/momentum returns it. */
export type MomentumActionAnswer<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * The strip's writes: actions/momentum's, passed down by TodayBoard (fixtures pass recorders). pickFind takes one of a rare
 * chest's two, keepLine keeps a quote a chest held.
 */
export interface MomentumCardActions extends Pick<CollectionActions, "pickFind" | "keepLine"> {
  openChest: (opts?: { refresh?: boolean; day?: DayKey }) => Promise<MomentumActionAnswer<ChestOpenResult & { celebrations: CelebrationEvent[] }>>;
  swapQuest: (slot: QuestSlot, opts?: { refresh?: boolean }) => Promise<MomentumActionAnswer<SwapResult>>;
  setFlameSkin: (id: string | null, opts?: { refresh?: boolean }) => Promise<MomentumActionAnswer<{ flameSkin: string | null }>>;
  markAway: (days: DayKey[], opts?: { refresh?: boolean }) => Promise<MomentumActionAnswer<AwayResult>>;
}

/** The live view (loadMomentum's `{live: true}` branch). */
export type LiveMomentum = Extract<MomentumView, { live: true }>;

/** The three on screen: Goal (Mind with no goal to move), Body, Task. */
export const STRIP_ORDER: readonly QuestSlot[] = ["PLAN", "BODY", "TASK"];

/** Today's three in the strip's order. */
export function questsInStripOrder(quests: readonly QuestView[]): QuestView[] {
  return STRIP_ORDER.flatMap((slot) => quests.filter((q) => q.slot === slot));
}

/** The three as the board shows them now: a task of theirs ticked a moment ago is done here too. */
export function questsNow(quests: readonly QuestView[], doneNow?: ReadonlySet<string> | null): QuestView[] {
  if (!doneNow || doneNow.size === 0) return [...quests];
  return quests.map((q) => (!q.done && q.quest.kind === "TEMPLATE" && doneNow.has(q.quest.templateId) ? { ...q, done: true, swapsLeft: 0 } : q));
}

/** The days with today's deed in them, before the page has it. */
export function daysNow(days: DaysView, activeNow: boolean): DaysView {
  if (!activeNow || days.todayDone || !days.dots.some((d) => d.state === "open")) return days;
  const count = days.count + 1;
  return { ...days, total: days.total + 1, todayDone: true, count, medal: medalOf(count, days.need), dots: days.dots.map((d) => (d.state === "open" ? { ...d, state: "done" as const } : d)) };
}

/** A double, as its mark says it: "Double, +36 XP". A chain still pays and stands on the receipt; it is not said here. */
export function momentumMarkOf(receipt: Receipt | null | undefined): { kind: "crit"; text: string } | null {
  const crit = receipt ? receiptCritOf(receipt) : null;
  if (!receipt || !crit?.crit) return null;
  return { kind: "crit", text: `${crit.mult === 2 ? "Double" : crit.mult === 3 ? "Triple" : `${roundTo(crit.mult, 1)} times as much`}, ${paidXp(receipt.xp)}` };
}

/**
 * What a crit receipt would have paid without its X (§A.5: the board's "≈ N XP" never includes a crit):
 * the same knee position, raw ÷ X. A receipt with no crit pays what it says.
 */
export function xpWithoutCrit(receipt: Receipt): number {
  const crit = receiptCritOf(receipt);
  if (!crit?.crit || !(crit.mult > 0)) return receipt.xp;
  return roundTo(kneePay(receipt.kneeBefore, roundTo(receipt.raw / crit.mult, 1)), 3);
}

/** A receipt's chain multiplier (factor M), 1 without one. */
function chainMultOf(receipt: Receipt): number {
  const m = (receipt.factors as readonly { key: string; value: number }[] | undefined)?.find((f) => f.key === "M");
  return m && typeof m.value === "number" && m.value > 0 ? m.value : 1;
}

/** What a receipt pays without its luck: the crit (X) and the chain (M), re-kneed from the same day total. */
export function xpWithoutLuck(receipt: Receipt): number {
  const crit = receiptCritOf(receipt);
  const x = crit?.crit && crit.mult > 0 ? crit.mult : 1;
  const m = chainMultOf(receipt);
  if (x === 1 && m === 1) return receipt.xp;
  return roundTo(kneePay(receipt.kneeBefore, roundTo(receipt.raw / (x * m), 1)), 3);
}

/**
 * The paid-vs-projected notice (TodayBoard): only a difference that luck does not explain is worth saying. A crit (X)
 * is the published surprise, and the chain (M) depends on when the tap lands (two ticks a minute apart never link),
 * so both sides are compared without them: what is left is a real change of size or of the day's total.
 */
export function paidDiffersFromShown(receipt: Receipt, shown: Receipt | number): boolean {
  // A bare number is a projection already priced with its chain: only the crit can be taken out of the paid side.
  if (typeof shown === "number") return Math.abs(xpWithoutCrit(receipt) - shown) > (receiptCritOf(receipt)?.crit ? 0.15 : 0.05);
  const lucky = (receiptCritOf(receipt)?.crit ?? false) || chainMultOf(receipt) !== 1 || chainMultOf(shown) !== 1;
  return Math.abs(xpWithoutLuck(receipt) - xpWithoutLuck(shown)) > (lucky ? 0.15 : 0.05);
}

/** The chest button's state: today's ready chest first, then yesterday's waiting to be revealed, then today's. */
export type ChestButtonState = "locked" | "ready" | "opened" | "yesterday";

export function chestButtonOf(chest: ChestView, yesterdayRevealed: boolean): ChestButtonState {
  if (chest.state === "ready") return "ready";
  if (chest.yesterday && !yesterdayRevealed) return "yesterday";
  return chest.state;
}

const listOf = (xs: readonly string[], and = "and") => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${and} ${xs.at(-1)}`);
/** What is still to do for the chest: "One more opens it: Goal or Task", "Two of Goal, Body and Task open it". Empty with nothing left. */
export function leftWords(quests: readonly QuestView[], need: number): string {
  const open = questsInStripOrder(quests).filter((q) => !q.done).map((q) => questLabelOf(q.quest));
  const left = need - (quests.length - open.length);
  if (left <= 0) return "";
  return left === 1 ? `One more opens it: ${listOf(open, "or")}` : open.length > left ? `Two of ${listOf(open)} open it` : `Still to do: ${listOf(open)}`;
}

/** The chest button's accessible name. */
export function chestLabelOf(state: ChestButtonState, chest: ChestView, quests: readonly QuestView[], today: DayKey): string {
  if (state === "ready") return "Today's chest is ready. Open it";
  if (state === "yesterday" && chest.yesterday) return `${chestDayWords(chest.yesterday.day, today)} is waiting. Open it`;
  if (state === "opened") return `Today's chest, opened${chest.receipt ? `: ${chestTier(chest.receipt).toLowerCase()}` : ""}`;
  const left = leftWords(quests, chest.need);
  return left ? `Today's chest. ${left}` : "Today's chest";
}

/** Only the bar and the days are left: every one of the three done and the chest opened. */
export function collapsedOf(view: Pick<LiveMomentum, "done" | "quests" | "chest">): boolean {
  return view.quests.length > 0 && view.done === view.quests.length && view.chest.state === "opened";
}

/** The flames there are to pick from; null is the default one. */
export const FLAME_SKINS = COSMETICS.filter((c) => c.kind === "FLAME");

// ═══ The strip ══════════════════════════════════════════════════════════════════════════════════

export interface MomentumCardProps {
  view: MomentumView;
  actions: MomentumCardActions;
  /** The one level; null when it could not be read (then there is no bar). */
  level?: LevelView | null;
  /** The total as it is on this screen, before the page has it. */
  xp?: number;
  /** Tasks done on the board now, by template. */
  doneNow?: ReadonlySet<string> | null;
  /** Something is done today, on the board now. */
  activeNow?: boolean;
  /** settleMomentum wrote rows for this render: the host pulls their persisted moments now. */
  settled?: boolean;
  /** Today's credit tags (blueprint P16; credits.ts creditTagsOn). Null while credits are off. */
  credits?: CreditTags | null;
}

/** The pending moments a render's settleMomentum persisted (a milestone, a checkpoint, an auto-opened chest), pulled once. */
export function MomentsPull({ when }: { when: boolean }) {
  useEffect(() => {
    if (when) refreshPending();
  }, [when]);
  return null;
}

/** A thing's ring: empty, or filled with its check. */
export function DoneRing({ done }: { done: boolean }) {
  return (
    <span className="mo-ring" data-on={done ? "" : undefined} aria-hidden="true">
      {done && <Icon name="check" size={14} />}
    </span>
  );
}

export function MomentumCard({ view, ...rest }: MomentumCardProps) {
  if (!view.live) return null;
  return <LiveStrip view={view} {...rest} />;
}

function LiveStrip({ view, actions, level = null, xp, doneNow = null, activeNow = false, settled = false, credits = null }: Omit<MomentumCardProps, "view"> & { view: LiveMomentum }) {
  const [dayOpen, setDayOpen] = useState(false);
  const [chestOpen, setChestOpen] = useState(false);
  const [questSlot, setQuestSlot] = useState<QuestSlot | null>(null);
  /** Yesterday's chest revealed on this device: read after mount (null until then, so hydration agrees). */
  const [revealed, setRevealed] = useState<boolean | null>(null);

  const yesterdayDay = view.chest.yesterday?.day ?? null;
  useEffect(() => {
    if (!yesterdayDay) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a device-local flag, read after mount
    setRevealed(readRevealed(yesterdayDay));
  }, [yesterdayDay]);

  const quests = useMemo(() => questsNow(questsInStripOrder(view.quests), doneNow), [view.quests, doneNow]);
  const days = useMemo(() => daysNow(view.days, activeNow), [view.days, activeNow]);
  const chestState = chestButtonOf(view.chest, revealed !== false);
  const collapsed = collapsedOf(view);
  const now = level && (xp === undefined ? level : levelOf(xp));
  const counted = days.total > 0;
  const chest = quests.length > 0 || chestState === "yesterday" || chestState === "opened";
  if (!counted && !chest) return <MomentsPull when={settled} />;
  const words = dayWords(days);

  return (
    <section id="momentum" className="mo-strip" aria-label="Your level and today" data-collapsed={collapsed ? "" : undefined}>
      <MomentsPull when={settled} />
      {level && now && (
        <Link href="/you" className="mo-bar" aria-label={now.xp > 0 ? `Level ${now.level}, ${barWords(now)}. Open You` : "Open You"}>
          <LevelBar view={level} xp={xp} />
        </Link>
      )}
      {counted ? (
        <button type="button" className="mo-day" aria-haspopup="dialog" onClick={() => setDayOpen(true)} aria-label={`${words?.day}. ${weekWords(days)}. Open your days`}>
          <FlameLook id={view.flameSkin ?? "default"} size={20} />
          <b>{words?.day}</b>
          <WeekDots days={days} />
        </button>
      ) : (
        <p className="mo-day mo-first">Two things open the chest</p>
      )}
      {quests.length > 0 && !collapsed && (
        <ul className="mo-locks" aria-label="Two of these open the chest">
          {quests.map((q) => (
            <li key={q.slot}>
              <button type="button" className="mo-lock" data-done={q.done ? "" : undefined} aria-haspopup="dialog" aria-label={`${questLabelOf(q.quest)}: ${q.quest.title}. ${q.done ? "Done" : "Not done yet"}`} onClick={() => setQuestSlot(q.slot)}>
                <DoneRing done={q.done} />
                {questLabelOf(q.quest)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {chest && (
        <button type="button" className="mo-chest" data-state={chestState} aria-haspopup="dialog" aria-label={chestLabelOf(chestState, view.chest, quests, view.day)} onClick={() => setChestOpen(true)}>
          <ChestArt size={28} open={chestState === "opened"} trim={view.trim} dim={chestState === "locked"} />
        </button>
      )}

      <DaySheet open={dayOpen} onClose={() => setDayOpen(false)} view={view} days={days} actions={actions} />
      <QuestSheet open={questSlot !== null} onClose={() => setQuestSlot(null)} focus={questSlot} quests={quests} frozen={view.frozen} swap={actions.swapQuest} credits={credits} />
      <ChestSheet
        open={chestOpen}
        onClose={() => setChestOpen(false)}
        chest={view.chest}
        today={view.day}
        quests={quests}
        trim={view.trim}
        state={chestState}
        onRevealYesterday={() => {
          if (!yesterdayDay) return;
          writeRevealed(yesterdayDay);
          setRevealed(true);
        }}
        finds={view.collect?.odds ?? null}
        openChest={actions.openChest}
        pickFind={actions.pickFind}
        keepLine={actions.keepLine}
      />
    </section>
  );
}

// ═══ The day sheet ══════════════════════════════════════════════════════════════════════════════

const MARK_WORD: Readonly<Record<RunMark, string>> = { active: "something done", held: "a rest day", rest: "set aside", missed: "nothing done", open: "today, nothing yet", before: "before you started" };

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 'Tue 6 Oct', from the key alone (no clock, no zone). */
export function dateWords(day: DayKey): string {
  const [y, m, d] = day.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAY[wd]} ${d} ${MONTH[m - 1]}`;
}

/** Days in a few words, a stretch at a time: "Wed 23 Dec to Sat 26 Dec and Tue 29 Dec". */
export function stretchWords(days: readonly DayKey[]): string {
  const parts: { from: DayKey; to: DayKey }[] = [];
  for (const d of [...days].sort()) {
    const last = parts.at(-1);
    if (last && addDays(last.to, 1) === d) last.to = d;
    else parts.push({ from: d, to: d });
  }
  return listOf(parts.map((p) => (p.from === p.to ? dateWords(p.from) : `${dateWords(p.from)} to ${dateWords(p.to)}`)));
}

/** What the day sheet offers to set aside: the missed days not sent yet; and whether the last ones were (so it says that). */
export function asideOf(days: Pick<DaysView, "canSetAside" | "awayToday">, sent: readonly DayKey[]): { left: DayKey[]; away: boolean } {
  const left = days.canSetAside.filter((d) => !sent.includes(d));
  return { left, away: left.length === 0 && (sent.length > 0 || days.awayToday) };
}

/** What this week asks for its medals; null in a week with too few free days for one. */
export const medalNeedWords = ({ need }: Pick<DaysView, "need">): string | null => need && `${need.bronze} ${need.bronze === 1 ? "day" : "days"} with something done is bronze, ${need.silver} silver, ${need.gold} gold.`;

const COUNT = ["none", "one", "two", "three"];
export const restWords = (run: Pick<RunView, "freezeMax">): string =>
  `A rest day covers a missed day by itself, so your week still counts it. You get one for every ${MOMENTUM.FREEZE_EVERY} days, and hold ${COUNT[run.freezeMax] ?? run.freezeMax}.`;

/** The week and its medal, the last 35 days, the rest days, the flames, and the way to what was found and won. */
export function DayBody({ view, days, busy, away = false, aside = [], onAway, onSkin }: { view: LiveMomentum; days: DaysView; busy?: boolean; away?: boolean; aside?: readonly DayKey[]; onAway?: () => void; onSkin?: (id: string | null) => void }) {
  const run = view.run;
  const owned = FLAME_SKINS.filter((c) => view.cosmetics.includes(c.id));
  const week = dayWords(days)?.week ?? null;
  const need = medalNeedWords(days);
  return (
    <div className="mo-days">
      <WeekDots days={days} />
      <div className="mo-part">
        {week && (
          <p className="mo-medal">
            {days.medal && <MedalGlyph medal={days.medal} />}
            <span>{week}</span>
          </p>
        )}
        {need && <p className="t-meta">{need}</p>}
      </div>
      <div className="mo-part">
        <p className="mo-row">
          In a row <b>{run.current}</b>, longest <b>{run.longest}</b>
        </p>
        <ol className="mo-grid" aria-label={`The last ${run.grid.length} days`}>
          {run.grid.map((g) => (
            <li key={g.day} data-mark={g.mark}>
              <span className="sr-only">
                {dateWords(g.day)}: {MARK_WORD[g.mark]}
              </span>
            </li>
          ))}
        </ol>
        <p className="mo-legend t-meta" aria-hidden="true">
          <span className="mo-key" data-mark="active" /> done <span className="mo-key" data-mark="held" /> rest day <span className="mo-key" data-mark="rest" /> set aside
        </p>
      </div>
      <div className="mo-part">
        <p className="mo-row">
          Rest days <b>{run.bank}</b> of {run.freezeMax}
        </p>
        <p className="t-meta">{restWords(run)}</p>
        {away ? (
          <p className="t-meta" role="status">
            Those days are set aside. They count against nothing.
          </p>
        ) : (
          onAway && (
            <>
              <button type="button" className="btn btn-secondary mo-away" onClick={onAway} disabled={busy} aria-describedby="mo-aside">
                I was ill or away
              </button>
              <p id="mo-aside" className="t-meta">
                {aside.length > 0 && `It sets aside ${stretchWords(aside)}. `}A day set aside counts against nothing.
              </p>
            </>
          )
        )}
      </div>
      {onSkin && (
        <div className="mo-part">
          <p className="mo-row">Flame</p>
          <div className="mo-skins" role="group" aria-label="Flame">
            {[{ id: null, name: "Default" }, ...owned].map((c) => (
              <button key={c.id ?? "default"} type="button" className="mo-skin" aria-pressed={view.flameSkin === c.id} disabled={busy} onClick={() => onSkin(c.id)} aria-label={`${c.name} flame`}>
                <FlameLook id={c.id ?? "default"} size={24} />
              </button>
            ))}
            {owned.length === 0 && <span className="t-meta">More come from chests.</span>}
          </div>
        </div>
      )}
      <Link className="mo-coll" href={COLLECTION_PATH}>
        <span>
          Your collection
          {view.collect && view.collect.objects > 0 && <small>{collectionWords(view.collect)}</small>}
        </span>
        <Icon name="chev" size={16} />
      </Link>
      <p className="t-meta">
        <Link className="link" href="/today/rules#rewards">
          How days are counted
        </Link>
      </p>
    </div>
  );
}

function DaySheet({ open, onClose, view, days, actions }: { open: boolean; onClose: () => void; view: LiveMomentum; days: DaysView; actions: MomentumCardActions }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The days set aside from here, until the page has them. */
  const [sent, setSent] = useState<readonly DayKey[]>([]);
  async function send<T>(call: () => Promise<MomentumActionAnswer<T>>, then?: () => void) {
    setBusy(true);
    setError(null);
    try {
      const res = await call();
      if (res.ok) then?.();
      else setError(res.error);
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const { left, away } = asideOf(view.days, sent);
  return (
    <Sheet open={open} onClose={onClose} title={dayWords(days)?.day ?? "Your days"} description="The days with something done. It only goes up.">
      <DayBody
        view={view}
        days={days}
        busy={busy}
        away={away}
        aside={left}
        onAway={left.length > 0 ? () => void send(() => actions.markAway(left, { refresh: true }), () => setSent([...sent, ...left])) : undefined}
        onSkin={(id) => void send(() => actions.setFlameSkin(id, { refresh: true }))}
      />
      {error && (
        <p role="alert" className="t-meta mo-error">
          {error}
        </p>
      )}
    </Sheet>
  );
}
