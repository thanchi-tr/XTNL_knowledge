/** Whether yesterday's chest, which the app opened by itself, was seen on this device: one mark for Now and Today (MomentumCard's key). */
import type { DayKey } from "@/lib/life-day";

const key = (day: DayKey) => `xtnl:chest-revealed:${day}`;

export function readRevealed(day: DayKey): boolean {
  try {
    return window.localStorage.getItem(key(day)) === "1";
  } catch {
    return false;
  }
}

export function writeRevealed(day: DayKey): void {
  try {
    window.localStorage.setItem(key(day), "1");
  } catch {
    // Private mode: it shows again next time, which is harmless.
  }
}
