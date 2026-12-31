/**
 * The chest: a small lacquered box with metal bands, in seven looks. The pictures are rendered once (scripts/chest-art)
 * and kept in public/chest/v1; nothing here draws.
 *
 *   <ChestArt trim open/>           closed or open, at `size` px (two pictures of 200 px in one small file)
 *   <ChestArt big/>                 the opening screen's: 16 pictures of the lid coming up; ChestStage turns them (setFrame)
 *   <PrizeArt kind="xp" size/>      what comes out of it, and the week's medals: solid metal
 *
 * `trim` is the look the user has (a COSMETICS trim id), null for the plain walnut one.
 */
import type { CSSProperties, Ref } from "react";

const AT = "/chest/v1";
const LOOKS = ["trim-oak", "trim-iron", "trim-jade", "trim-ivory", "trim-coral", "trim-star"];
export const chestLook = (trim: string | null | undefined): string => (trim && LOOKS.includes(trim) ? trim : "plain");
export const chestSheet = (trim: string | null | undefined): string => `${AT}/${chestLook(trim)}.webp`;

/** Asks for the large pictures ahead of the tap that needs them; the browser keeps them for good after that (next.config.ts). */
export function fetchChest(trim: string | null | undefined): void {
  if (typeof Image !== "undefined") new Image().src = chestSheet(trim);
}

export const FRAMES = 16;
const ACROSS = 4;
/** Shows one picture of the lid, 0 closed to 15 fully open. */
export function setFrame(el: HTMLElement | null | undefined, i: number): void {
  el?.style.setProperty("--fx", `${((i % ACROSS) / (ACROSS - 1)) * 100}%`);
  el?.style.setProperty("--fy", `${(Math.floor(i / ACROSS) / (ACROSS - 1)) * 100}%`);
}
const frameVars = (i: number) => ({ "--fx": `${((i % ACROSS) / (ACROSS - 1)) * 100}%`, "--fy": `${(Math.floor(i / ACROSS) / (ACROSS - 1)) * 100}%` });

export function ChestArt({ open = false, trim = null, size, dim = false, big = false, className, ref }: { open?: boolean; trim?: string | null; size?: number; /** Not to be opened yet. */ dim?: boolean; /** Its large pictures are here. */ big?: boolean; className?: string; ref?: Ref<HTMLSpanElement> }) {
  const look = chestLook(trim);
  const style = { width: size, height: size, backgroundImage: `url(${big ? chestSheet(trim) : `${AT}/${look}-s.webp`})`, ...(big ? frameVars(open ? FRAMES - 1 : 0) : {}) } as CSSProperties;
  return <span ref={ref} className={["rw-chest", className].filter(Boolean).join(" ")} data-trim={look} data-open={open ? "" : undefined} data-dim={dim ? "" : undefined} data-big={big ? "" : undefined} style={style} aria-hidden="true" />;
}

const PRIZES = ["xp", "mp", "rest", "flame-ember", "flame-cobalt", "flame-verdant", "flame-aurora", "flame-obsidian", "flame-gilt", "medal-bronze", "medal-silver", "medal-gold"];
export const prizeSrc = (kind: string): string => `${AT}/${PRIZES.includes(kind) ? kind : "xp"}.webp`;

export function PrizeArt({ kind, size, className }: { kind: string; size?: number; className?: string }) {
  return <span className={["rw-solid", className].filter(Boolean).join(" ")} data-kind={kind} style={{ width: size, height: size, backgroundImage: `url(${prizeSrc(kind)})` }} aria-hidden="true" />;
}
