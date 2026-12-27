/**
 * The pre-paint script (root layout <head>): sets html[data-theme] and
 * html[data-motion] from the localStorage prefs mirror before the first
 * paint, so a reduced-motion device never sees a frame of motion and a
 * Vellum user never sees a Night flash. Motion defaults to
 * prefers-reduced-motion (reduce → still) until the user picks one.
 *
 * It also writes the theme-color meta tag, which colours the browser's or the
 * phone's own bar: the page's colour in that theme. The tag is ours alone (the
 * layout's `viewport` sets none): React would not recognise its own tag with
 * the colour changed, and would add a second one. MotionPrefs.tsx keeps it in
 * step when the theme changes.
 *
 * Kept as a plain ES5 string with the storage key inlined, and mirrored by
 * parsePrefs()/resolveMotion() in celebration-types.ts (shell-check asserts
 * the two agree).
 */
import { PREFS_STORAGE_KEY, type FeedbackPrefs } from "@/lib/celebration-types";

/** Each theme's --bar (tokens.css), as the theme-color meta tag needs it: a plain colour. */
export const THEME_BAR: Record<FeedbackPrefs["theme"], string> = { night: "#0a0d13", vellum: "#f3efe6" };

export const PREPAINT_SCRIPT = `(function(){try{var d=document.documentElement,p={};try{p=JSON.parse(localStorage.getItem(${JSON.stringify(
  PREFS_STORAGE_KEY
)})||"{}")||{}}catch(e){}var t=p.theme==="vellum"?"vellum":"night";var m=p.motion;if(m!=="full"&&m!=="calm"&&m!=="still"){m=(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)?"still":"full"}d.setAttribute("data-theme",t);d.setAttribute("data-motion",m);var c=document.createElement("meta");c.name="theme-color";c.content=t==="vellum"?${JSON.stringify(THEME_BAR.vellum)}:${JSON.stringify(THEME_BAR.night)};document.head.appendChild(c)}catch(e){}})();`;
