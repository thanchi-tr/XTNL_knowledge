/**
 * Where the keyboard focus goes when a tap takes away the control that had it (the house's requestAnimationFrame
 * pattern: after the render the tap caused).
 */

/** Focus what `target` finds: for a tap that always replaces its own control (Fix, a menu, Back). */
export const focusLater = (target: () => HTMLElement | null | undefined): number => requestAnimationFrame(() => target()?.focus());

/** The same for a save's answer: only when the focus was lost with the control, never away from where you went meanwhile. */
export const focusIfLost = (target: () => HTMLElement | null | undefined, options?: FocusOptions): number =>
  requestAnimationFrame(() => {
    const at = document.activeElement;
    if (at && at !== document.body) return;
    target()?.focus(options);
  });
