"use client";

/**
 * The chest, in a sheet over the strip's chest button: the same stage as on the opening screen (reward/ChestStage), so it
 * opens, sounds and pays in one way everywhere. Not ready, it says what is still to do. Yesterday's, opened by the app at
 * the day's end, is shown on a tap, and this device remembers that it was; whichever waits comes after the other. A rare
 * one holds two things to keep: which of them is picked right after it, as on the opening screen.
 *
 * Nothing opens by itself. Which chest is on the sheet is settled as it opens, so the page that comes back with it opened
 * never cuts the opening short.
 */
import { useRef, useState } from "react";
import Link from "next/link";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import type { ChestShow, ChoiceShow, FindOdds } from "@/lib/collection-types";
import type { DayKey } from "@/lib/life-day";
import { ChestArt } from "@/components/reward/ChestArt";
import { ChestStage } from "@/components/reward/ChestStage";
import { PickFind } from "@/components/reward/PickFind";
import { chestDayWords, chestOddsWords, giftWords } from "@/components/reward/reward-words";
import { COLLECTION_PATH } from "@/components/shell/nav";
import { Sheet } from "@/components/ui/Sheet";
import { leftWords, type ChestButtonState, type MomentumCardActions } from "./MomentumCard";

/** Today's chest while something is still to do for it. */
export function ChestLocked({ chest, quests, trim, finds = null }: { chest: ChestView; quests: readonly QuestView[]; trim: string | null; /** What there can be to keep; null when it could not be read. */ finds?: FindOdds | null }) {
  const [odds, setOdds] = useState(false);
  const left = leftWords(quests, chest.need);
  return (
    <div className="rw-stage rw-chest-stage">
      <div className="rw-item">
        <p className="rw-note">Your goal, your body, one task</p>
        <h2 className="rw-t">{chest.gift === "first" ? "Your first chest" : "Today's chest"}</h2>
        <div className="rw-ch-box">
          <ChestArt trim={trim} dim />
        </div>
        <div className="rw-ch-under">
          {left && <p className="rw-sub">{left}</p>}
          {chest.gift === "first" && <p className="rw-sub">{giftWords()}</p>}
          <button type="button" className="rw-text" aria-expanded={odds} onClick={() => setOdds((o) => !o)}>
            What can be inside
          </button>
          {odds && (
            <ul className="rw-odds">
              {chestOddsWords(chest, finds).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

interface ChestBodyProps extends Pick<MomentumCardActions, "openChest" | "pickFind" | "keepLine"> {
  chest: ChestView;
  today: DayKey;
  quests: readonly QuestView[];
  trim: string | null;
  finds?: FindOdds | null;
  state: ChestButtonState;
  onDone: () => void;
  onRevealYesterday: () => void;
}

export function ChestBody({ chest, today, quests, trim, finds = null, state, onDone, onRevealYesterday, openChest, pickFind, keepLine }: ChestBodyProps) {
  const [at, setAt] = useState(state);
  /** One of two, still to be picked, and the chest that comes after it. */
  const [two, setTwo] = useState<{ choice: ChoiceShow; to: ChestButtonState | null } | null>(null);
  /** What the chest opened here held: the page may come back with it later than Next. */
  const held = useRef<ChestShow | null>(null);
  const go = (to: ChestButtonState | null) => {
    setTwo(null);
    if (to) setAt(to);
    else onDone();
  };
  const goOn = (show: ChestShow | null | undefined, to: ChestButtonState | null) => {
    const choice = show?.choice;
    if (choice && choice.picked === null) setTwo({ choice, to });
    else go(to);
  };
  // The last thing it needed was done while it was open.
  if (at === "locked" && state !== "locked") setAt(state);
  if (at === "yesterday" && !chest.yesterday) setAt(state);
  if (two) return <PickFind key={two.choice.day} heading="h2" choice={two.choice} onPick={pickFind} onKeep={() => go(two.to)} onKeepLine={keepLine} />;
  if (at === "locked") return <ChestLocked chest={chest} quests={quests} trim={trim} finds={finds} />;
  const { yesterday } = chest;
  if (at === "yesterday" && yesterday)
    return (
      <ChestStage
        key="yesterday"
        of="yesterday"
        name={chestDayWords(yesterday.day, today)}
        heading="h2"
        chest={chest}
        trim={trim}
        onKeepLine={keepLine}
        open={() => {
          onRevealYesterday();
          return Promise.resolve({ ok: true, value: { receipt: yesterday.receipt, show: yesterday.show, duplicate: false } });
        }}
        onNext={() => goOn(yesterday.show, chest.state === "ready" ? "ready" : null)}
      />
    );
  return (
    <ChestStage
      key="today"
      heading="h2"
      chest={chest}
      trim={trim}
      finds={finds}
      onKeepLine={keepLine}
      opened={at === "opened" ? chest.receipt : null}
      show={at === "opened" ? chest.show : null}
      open={async () => {
        const res = await openChest({ refresh: true });
        held.current = res.ok ? (res.value.show ?? null) : null;
        return res;
      }}
      onNext={() => goOn(held.current ?? chest.show, state === "yesterday" ? "yesterday" : null)}
    />
  );
}

export function ChestSheet({ open, onClose, ...body }: { open: boolean; onClose: () => void } & Omit<Parameters<typeof ChestBody>[0], "onDone">) {
  return (
    <Sheet open={open} onClose={onClose} title={<span className="sr-only">Chest</span>} className="mo-chestsheet">
      <ChestBody {...body} onDone={onClose} />
      <p className="t-meta mo-more">
        <Link className="link" href={COLLECTION_PATH}>
          Your collection
        </Link>
        <Link className="link" href="/today/rules#rewards">
          How the chest works
        </Link>
      </p>
    </Sheet>
  );
}
