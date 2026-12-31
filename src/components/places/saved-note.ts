/**
 * What the form tells the visit's page it opens: that it was just saved, which of the user's places it is, and that it
 * went without its pin. Held in this page load alone (never in a URL or in storage), for the visit it was saved as.
 *
 *   noteSaved(id, note)   the form, as the save answers      savedNote(id) · dropNote(id)   the visit's page
 *   savedLineOf(note, others)   'Saved. Your 4th place.', or for a place visited before 'Saved. Your 3rd visit here.'
 */
export interface SavedNote {
  /** Which of the user's places this is; null when it isn't a new one, or isn't known. */
  place: number | null;
  /** It was saved while its location was still being found. */
  noPin: boolean;
}

let last: { id: string; note: SavedNote } | null = null;

export function noteSaved(id: string, note: SavedNote): void {
  last = { id, note };
}

export const savedNote = (id: string): SavedNote | null => (last?.id === id ? last.note : null);

export function dropNote(id: string): void {
  if (last?.id === id) last = null;
}

export function nth(n: number): string {
  const tens = n % 100;
  const end = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}

export function savedLineOf(note: SavedNote, others: number): string {
  if (others > 0) return `Saved. Your ${nth(others + 1)} visit here.`;
  return note.place === null ? "Saved." : note.place === 1 ? "Saved. Your first place." : `Saved. Your ${nth(note.place)} place.`;
}
