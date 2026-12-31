"use client";

/**
 * The chest, in a sheet over the strip's chest button: the same stage as on the opening screen (reward/ChestStage), so it
 * opens, sounds and pays in one way everywhere. Not ready, it says what is still to do. Yesterday's, opened by the app at
 * the day's end, is shown on a tap, and this device remembers that it was; whichever waits comes after the other.
 *
 * Nothing opens by itself. Which chest is on the sheet is settled as it opens, so the page that comes back with it opened
 * never cuts the opening short.
 */
import { useState } from "react";
import Link from "next/link";
import type { ChestView, QuestView } from "@/lib/momentum-server";
import type { DayKey } from "@/lib/life-day";
import { ChestArt } from "@/components/reward/ChestArt";
import { ChestStage } from "@/components/reward/ChestStage";
import { chestDayWords, chestOddsWords, giftWords } from "@/components/reward/reward-words";
import { Sheet } from "@/components/ui/Sheet";
import { leftWords, type ChestButtonState, type MomentumCardActions } from "./MomentumCard";

/** Today's chest while something is still to do for it. */
export function ChestLocked({ chest, quests, trim }: { chest: ChestView; quests: readonly QuestView[]; trim: string | null }) {
  const [odds, setOdds] = useState(false);
  const left = leftWords(quests);
  return (
    <div className="rw-stage rw-chest-stage">
      <div className="rw-item">
        <p className="rw-note">Three things open it: your goal, your body, one task</p>
        <h2 className="rw-t">{chest.gift === "first" ? "Your first chest" : "Today's chest"}</h2>
        <div className="rw-ch-box">
          <ChestArt trim={trim} dim />
        </div>
        <div className="rw-ch-under">
          {left && (
            <p className="rw-sub">
              Still to do: <b>{left}</b>
            </p>
          )}
          {chest.gift === "first" && <p className="rw-sub">{giftWords()}</p>}
          <button type="button" className="rw-text" aria-expanded={odds} onClick={() => setOdds((o) => !o)}>
            What can be inside
          </button>
          {odds && (
            <ul className="rw-odds">
              {chestOddsWords(chest).map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChestBody({ chest, today, quests, trim, state, onDone, onRevealYesterday, openChest }: { chest: ChestView; today: DayKey; quests: readonly QuestView[]; trim: string | null; state: ChestButtonState; onDone: () => void; onRevealYesterday: () => void; openChest: MomentumCardActions["openChest"] }) {
  const [at, setAt] = useState(state);
  // The third thing was done while it was open.
  if (at === "locked" && state !== "locked") setAt(state);
  if (at === "yesterday" && !chest.yesterday) setAt(state);
  if (at === "locked") return <ChestLocked chest={chest} quests={quests} trim={trim} />;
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
        open={() => {
          onRevealYesterday();
          return Promise.resolve({ ok: true, value: { receipt: yesterday.receipt, duplicate: false } });
        }}
        onNext={() => (chest.state === "ready" ? setAt("ready") : onDone())}
      />
    );
  return (
    <ChestStage
      key="today"
      heading="h2"
      chest={chest}
      trim={trim}
      opened={at === "opened" ? chest.receipt : null}
      open={() => openChest({ refresh: true })}
      onNext={() => (state === "yesterday" ? setAt("yesterday") : onDone())}
    />
  );
}

export function ChestSheet({ open, onClose, ...body }: { open: boolean; onClose: () => void } & Omit<Parameters<typeof ChestBody>[0], "onDone">) {
  return (
    <Sheet open={open} onClose={onClose} title={<span className="sr-only">Chest</span>} className="mo-chestsheet">
      <ChestBody {...body} onDone={onClose} />
      <p className="t-meta mo-more">
        <Link className="link" href="/today/rules#rewards">
          How the chest works
        </Link>
      </p>
    </Sheet>
  );
}
