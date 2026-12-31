/**
 * A first habit in one tap, for an account that has none: the opening screen, Today and Habits offer the same four.
 * `line` is what a person would type, so it goes through the same reader (lib/capture-parse.ts) and can be changed
 * before it is saved. Pure and client-importable.
 */
export interface Starter {
  name: string;
  sub: string;
  line: string;
}
export const STARTERS: readonly Starter[] = [
  { name: "Walk", sub: "20 min, every day", line: "Walk 20m every day" },
  { name: "Read", sub: "15 min, every day", line: "Read 15m every day" },
  { name: "Practise", sub: "30 min, every day", line: "Practise 30m every day" },
  { name: "Stretch", sub: "10 min, every day", line: "Stretch 10m every day" },
];
export const isStarterLine = (text: string): boolean => STARTERS.some((s) => s.line === text.trim());
