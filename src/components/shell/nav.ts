/**
 * FROZEN CONTRACT — the information architecture: Brain · Tasks · + · Body ·
 * Places, and the game layer and Settings behind the profile button (the crest).
 * Pure (the checks import it).
 *
 *   SECTIONS                 the four sections, their sub-pages, and the paths they own
 *   PROFILE                  the profile menu: Character, Emblems, Moments, Stats, Settings
 *   profileSubs(mall)        that menu as it is drawn: with Mall after Emblems once credits are live
 *   sectionOf(pathname)      "ideas" | "tasks" | "body" | "places" | null (null on a profile page)
 *   isProfilePath(pathname)  a profile page: no tab is current, the profile button is
 *   groupOf(pathname)        the section or PROFILE a path sits in, or null
 *   activeSub(pathname, mall?)  the sub-page href that is current (longest match), in either
 *   captureModeOf(pathname)  what the '+' and the capture hotkey start: an idea, a task or a weigh-in
 *   captureLinkOf(pathname)  the page the '+' opens instead, or null: on Places it checks in (the hotkey still
 *                            starts a task)
 *   shortDateOf(title)       a long date for a phone's narrow top bar ('Thu 1 Oct'), or null for any other title
 *   titleFor(pathname, day?) { eyebrow, title } for the top bar (a page may override it
 *                            with <ShellTitle/>); /today's title is the life day's date
 *   subsOf(group, work?)     a group's sub-pages, with the work tabs after Board on Tasks
 *                            (work tabs, 2026-10-12: a compatible addition; SECTIONS stay as they were); each work
 *                            tab links its Agenda (/today/work/<id>, the Office workspace's home, 2026-10-20)
 *   workSubsOf(board) · workSectionOf(pathname)   the Office workspace's own pages (Agenda · Customers · Deals ·
 *                            Orders · Tasks; a compatible addition; Deals since Phase 2, 2026-10-20): the work
 *                            frame's sub-navigation
 *
 * Brain (2026-12-27, second brain): the section that was Ideas. Its id stays
 * "ideas" (types, badges and capture modes use it); it lands on /library, and
 * its sub-pages are Brain (/library), Review, Goals (/library/goals, 2026-12-28:
 * a learning goal broken into milestones and cards), Write a card (/add),
 * Roadmap and Fields & Topics.
 *
 * Every URL stays where it was: the sections only regroup them. Roadmap
 * (/you/roadmap and its intake, /you/roadmap/new) is a Brain sub-page,
 * though the rest of /you is the profile; Brain's prefixes are matched first,
 * so the longer /you/roadmap wins over the profile's /you. /dev is in
 * neither: its pages light no tab and no profile button.
 *
 * Vocabulary (blueprint P2, decision D6; copy only): the /skills row is
 * labelled "Emblems" (the route, its paths and the Prisma enum Attribute
 * stay), its Life tree (/skills/life) is "Life perks", the 13 radar axes are
 * Traits and the five Status axes are Attributes. "Skills" is kept for the
 * real skills (named competencies) P5 lists.
 *
 * Five tabs under You (round 3, 2027-01-01): Skills (blueprint P5, SKILLS_PATH
 * /you/skills: the named competencies by hours and the Fields by level) is
 * reached from Character and lights it; Loadout (/you/loadout) is reached from
 * Emblems and lights that. Both keep their address and their title.
 *
 * Mall (blueprint P18, decision D30): /you/mall (MALL_PATH) lists the rewards
 * the user prices in credits. It is a row only once credits are live
 * (profileSubs(true)); its address and title work before that. Only what the
 * user lists is priced; #play stays free.
 *
 * Collection (2027-01-01): /you/collection (COLLECTION_PATH) is reached from
 * Character, which it lights, from the day's end on Now and from the chest on
 * Today. What was found and won; no tab, and no count on one.
 *
 * Places (the user's request of 2026-11-01, "a completely different tab"; a
 * compatible addition): the fourth section, after Body, /places (Visits: every
 * check-in as a photo journal, newest first, a place visited again grouped).
 * It is one sub-page, so it draws no strip: checking in (/places/new, titled
 * 'Check in'), a visit (/places/<id>) and its edit (/places/<id>/edit) light
 * Visits. The '+' on Visits and on a visit opens the check-in; on the check-in
 * and an edit it still captures a task, so a half-filled form is never left. A
 * record, never a reward: no count on its tab.
 */
import type { IconName } from "@/components/ui/Icon";
import type { CaptureMode } from "@/components/capture/events";
import { WORK_BOARD_PATH, workBoardHref, workBoardIdOf, workTasksHref } from "../../lib/work-boards";
import { customersPathOf } from "../../lib/customers";
import { ordersPathOf } from "../../lib/work-orders";
import { dealsPathOf } from "../../lib/deals";

export type SectionId = "ideas" | "tasks" | "body" | "places";
/** A section, or the profile menu ("you"). */
export type NavGroupId = SectionId | "you";

export interface SubPage {
  href: string;
  label: string;
  /** Other paths that light this sub-page (redirected legacy routes). */
  also?: string[];
  /** The profile menu's row icon. */
  icon?: IconName;
}

export interface NavGroup<Id extends NavGroupId = NavGroupId> {
  id: Id;
  label: string;
  href: string;
  icon: IconName;
  /** Every path prefix this group owns. */
  prefixes: string[];
  subs: SubPage[];
}

export type Section = NavGroup<SectionId>;

export const SECTIONS: readonly Section[] = [
  {
    id: "ideas",
    label: "Brain",
    href: "/library",
    icon: "brain",
    prefixes: ["/review", "/workspace", "/library", "/add", "/you/roadmap", "/structure", "/taxonomy"],
    subs: [
      { href: "/library", label: "Brain" },
      { href: "/review", label: "Review", also: ["/workspace"] },
      { href: "/library/goals", label: "Goals" },
      { href: "/add", label: "Write a card" },
      { href: "/you/roadmap", label: "Roadmap" },
      { href: "/structure", label: "Fields & Topics", also: ["/taxonomy"] },
    ],
  },
  {
    id: "tasks",
    label: "Tasks",
    href: "/today",
    icon: "tasks",
    prefixes: ["/today"],
    subs: [
      { href: "/today", label: "Board" },
      { href: "/today/week", label: "Your week" },
      // Each habit's year (2026-10-15; habit-history.ts): a compatible addition, titled Tasks · Habits from here.
      { href: "/today/habits", label: "Habits" },
      { href: "/today/rules", label: "How it works" },
    ],
  },
  {
    id: "body",
    label: "Body",
    href: "/train",
    icon: "train",
    prefixes: ["/train"],
    subs: [
      { href: "/train", label: "This week" },
      { href: "/train/exercise", label: "Exercise" },
      // The check-in's home (health-2026-10-27.md D23: "This week, Exercise, Mind"; a compatible addition).
      { href: "/train/mind", label: "Mind" },
    ],
  },
  {
    // Places (2026-11-01): the location check-in, its own section (src/lib/places.ts).
    id: "places",
    label: "Places",
    href: "/places",
    icon: "pin",
    prefixes: ["/places"],
    subs: [{ href: "/places", label: "Visits" }],
  },
];

/** The profile menu (ProfileMenu.tsx): the character and its game layer, and Settings. Out of the tabs. */
export const PROFILE: NavGroup<"you"> = {
  id: "you",
  label: "You",
  href: "/you",
  icon: "sheet",
  prefixes: ["/you", "/skills", "/overview", "/dashboard", "/settings"],
  subs: [
    // Skills (the real ones, by hours) and the collection sit under Character, and Loadout under Emblems: pages with a way back, not tabs.
    { href: "/you", label: "Character", also: ["/overview", "/you/skills", "/you/collection"], icon: "sheet" },
    { href: "/skills", label: "Emblems", also: ["/you/loadout"], icon: "tree" },
    { href: "/you/moments", label: "Moments", icon: "star" },
    { href: "/you/stats", label: "Stats", also: ["/dashboard"], icon: "chart" },
    { href: "/settings", label: "Settings", icon: "gear" },
  ],
};

/** Character › Skills (blueprint P5): the named competencies by hours, and the Fields by level and Field tier. */
export const SKILLS_PATH = "/you/skills";
/** Character › Collection: the shelves of what was found in chests and won by doing, and the chest in use. */
export const COLLECTION_PATH = "/you/collection";
/** "How it works", at what a day earns: where Settings and the '?' sheet send you. */
export const HOW_IT_WORKS_HREF = "/today/rules#rewards";

/** Emblems › Loadout: which emblems are in a slot. */
export const LOADOUT_PATH = "/you/loadout";

/** You › Mall (blueprint P18, D30): the rewards the user lists, each with a price in credits (buying is P19). */
export const MALL_PATH = "/you/mall";

/** Mall's row (the bag: what credits are spent on). Not in PROFILE.subs: a shop that is not open yet is no tab. */
export const MALL_SUB: SubPage = { href: MALL_PATH, label: "Mall", icon: "bag" };

/** The profile pages as every list draws them (YouTabs, ProfileMenu, the top bar): PROFILE's own, with Mall after Emblems while credits are live. */
export function profileSubs(mall: boolean): SubPage[] {
  if (!mall) return [...PROFILE.subs];
  const at = PROFILE.subs.findIndex((s) => s.href === "/skills") + 1;
  return [...PROFILE.subs.slice(0, at), MALL_SUB, ...PROFILE.subs.slice(at)];
}

/** The Life tree's route (momentum.md §B.5; PathChips' LIFE_SKILLS_HREF) and, since D6, its name: "Life perks". */
export const LIFE_PERKS_PATH = "/skills/life";
export const LIFE_PERKS_TITLE = "Life perks";

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);
const owns = (g: NavGroup, pathname: string) => g.prefixes.some((p) => under(pathname, p));

/** The section a path sits in; null on a profile page (and anywhere else). The sections are matched before the profile. */
export function sectionOf(pathname: string | null | undefined): SectionId | null {
  if (!pathname) return null;
  for (const s of SECTIONS) if (owns(s, pathname)) return s.id;
  return null;
}

/** A profile page (Character, Skills, Emblems, Loadout, Mall, Moments, Stats, Settings): no tab is current, the profile button is. */
export function isProfilePath(pathname: string | null | undefined): boolean {
  return !!pathname && sectionOf(pathname) === null && owns(PROFILE, pathname);
}

/** The section or the profile a path sits in, or null. */
export function groupOf(pathname: string | null | undefined): NavGroupId | null {
  return sectionOf(pathname) ?? (isProfilePath(pathname) ? "you" : null);
}

export function sectionById(id: SectionId): Section;
export function sectionById(id: "you"): NavGroup<"you">;
export function sectionById(id: NavGroupId): NavGroup;
/** A section by id; "you" is the profile menu (its tabs on compact, YouTabs). */
export function sectionById(id: NavGroupId): NavGroup {
  if (id === "you") return PROFILE;
  return SECTIONS.find((s) => s.id === id)!;
}

/**
 * The current sub-page's href: the longest href (or alias) the path sits under, in its section or the profile.
 * `mall`: Mall is one of the rows drawn (profileSubs), so it is current on its own page; without it, /you/mall lights Character.
 */
export function activeSub(pathname: string | null | undefined, mall = false): string | null {
  if (!pathname) return null;
  // A work tab (/today/work/<id>, and its customer and order pages under it) is its own sub-page, never Board's: known from the path, before any data.
  const work = workBoardIdOf(pathname);
  if (work) return workBoardHref(work);
  const id = groupOf(pathname);
  if (!id) return null;
  let best: { href: string; len: number } | null = null;
  for (const sub of id === "you" ? profileSubs(mall) : sectionById(id).subs) {
    for (const p of [sub.href, ...(sub.also ?? [])]) {
      if (under(pathname, p) && (!best || p.length > best.len)) best = { href: sub.href, len: p.length };
    }
  }
  return best?.href ?? null;
}

/** A work tab as the strip shows it (the shell's data: shell-types ShellWorkTabs). */
export interface WorkTabLink {
  id: string;
  name: string;
}

/**
 * A group's sub-pages as the strips draw them (SectionTabs, the top bar's
 * tabs, the sidebar): nav.ts's own, and on Tasks the open work tabs right
 * after Board (Board · <work tabs> · Your week · Habits · How it works), each linking to
 * /today/work/<id>. `year`: a goal of the year stands, so Brain has no Roadmap tab (its page still opens). With
 * neither it is exactly the group's `subs`.
 */
export function subsOf(id: NavGroupId, work?: readonly WorkTabLink[] | null, year = false): SubPage[] {
  const all = sectionById(id).subs;
  const subs = year && id === "ideas" ? all.filter((s) => s.href !== "/you/roadmap") : all;
  if (id !== "tasks" || !work || work.length === 0) return [...subs];
  const tabs: SubPage[] = work.map((w) => ({ href: workBoardHref(w.id), label: w.name }));
  const at = subs.findIndex((s) => s.href === "/today") + 1;
  return [...subs.slice(0, at), ...tabs, ...subs.slice(at)];
}

/** The Office workspace's pages (a work tab, 2026-10-20; Deals joined in Phase 2). */
export type WorkSectionId = "agenda" | "customers" | "deals" | "orders" | "tasks";

export interface WorkSubPage extends SubPage {
  id: WorkSectionId;
}

/**
 * A work tab's own pages as its frame's sub-navigation draws them: Agenda (the tab's index), Customers and Deals (while
 * its customer list is on: deals live with it), Orders (while its order list is on), Tasks (its board). Every one stays
 * under /today/work/<id>, so the Tasks strip keeps the tab current on all of them (activeSub).
 */
export function workSubsOf(board: { id: string; crmOn?: boolean; ordersOn?: boolean }): WorkSubPage[] {
  const base = workBoardHref(board.id);
  return [
    { id: "agenda", href: base, label: "Agenda" },
    ...(board.crmOn ? [{ id: "customers" as const, href: `${base}/customers`, label: "Customers" }] : []),
    ...(board.crmOn ? [{ id: "deals" as const, href: `${base}/deals`, label: "Deals" }] : []),
    ...(board.ordersOn ? [{ id: "orders" as const, href: `${base}/orders`, label: "Orders" }] : []),
    { id: "tasks", href: workTasksHref(board.id), label: "Tasks" },
  ];
}

/** Which of a work tab's pages a path is on (a customer's page is Customers'), or null off a work tab. */
export function workSectionOf(pathname: string | null | undefined): WorkSectionId | null {
  const id = workBoardIdOf(pathname);
  if (!id || !pathname) return null;
  const rest = pathname.slice(`${WORK_BOARD_PATH}/${id}`.length).replace(/[?#].*$/, "");
  if (rest === "" || rest === "/") return "agenda";
  const seg = rest.split("/")[1];
  return seg === "customers" || seg === "deals" || seg === "orders" || seg === "tasks" ? seg : null;
}

/** The href the strip's '+' (Add a work tab) sits after: the last work tab, else Board. */
export function addWorkTabAfter(work?: readonly WorkTabLink[] | null): string {
  return work && work.length > 0 ? workBoardHref(work[work.length - 1].id) : "/today";
}

/** What the '+' (and 'c' / Alt+N) starts on this path: an idea on Brain, a weigh-in on Body, a task everywhere else. */
export function captureModeOf(pathname: string | null | undefined): CaptureMode {
  const id = sectionOf(pathname);
  return id === "ideas" ? "idea" : id === "body" ? "body" : "task";
}

/** Where the '+' goes instead of opening the capture sheet: on Places, but for its two forms, the check-in (places.ts PLACES_NEW_PATH). */
export function captureLinkOf(pathname: string | null | undefined): string | null {
  if (!pathname || sectionOf(pathname) !== "places") return null;
  return /^\/places\/(new|[^/]+\/edit)\/?$/.test(pathname) ? null : "/places/new";
}

/** That '+', by name; the rail and the sidebar show its first two words. */
export const CHECK_IN_LABEL = "Check in at a place";

/** The Capture buttons' accessible names by mode (each holds the visible word 'Capture'). */
export const CAPTURE_LABEL: Readonly<Record<CaptureMode, string>> = {
  task: "Capture a task",
  idea: "Capture an idea",
  body: "Capture a weigh-in",
};

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-10-01" → "Thursday, 1 October". Pure calendar maths on the key (no time zone involved). */
export function longDate(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const weekday = WEEKDAYS[(utc.getUTCDay() + 6) % 7];
  return `${weekday}, ${d} ${MONTHS[m - 1]}`;
}

/** "Thursday, 1 October" → "Thu 1 Oct": longDate's words cut short, so a phone's top bar never cuts the day itself. Null for any other title. */
export function shortDateOf(title: string): string | null {
  const m = /^([A-Z][a-z]+), (\d{1,2}) ([A-Z][a-z]+)$/.exec(title);
  if (!m || !WEEKDAYS.includes(m[1]) || !MONTHS.includes(m[3])) return null;
  return `${m[1].slice(0, 3)} ${m[2]} ${m[3].slice(0, 3)}`;
}

export interface TopTitle {
  eyebrow: string | null;
  title: string;
}

/**
 * The /dev/style pages' own titles (each lane's fixture route). Static titles
 * live here rather than in a page's <ShellTitle/>, so the server-rendered top
 * bar is already right on first paint and nothing swaps after hydration.
 */
export const DEV_STYLE_PAGES: readonly SubPage[] = [
  { href: "/dev/style", label: "Style" },
  { href: "/dev/style/today", label: "Today fixtures" },
  { href: "/dev/style/train", label: "Train fixtures" },
  { href: "/dev/style/review", label: "Review fixtures" },
  { href: "/dev/style/celebrate", label: "Celebrations" },
  { href: "/dev/style/art", label: "Art" },
  { href: "/dev/style/settings", label: "Settings fixtures" },
  { href: "/dev/style/roadmap", label: "Roadmap fixtures" },
  // ui-motion.md §9.1–§9.2 (M0a, M0b): the glyph gallery and the shader slots.
  { href: "/dev/style/glyphs", label: "Glyphs" },
  { href: "/dev/style/fx", label: "Shader" },
  // Places (2026-11-01): the list, the form, a visit and the not-ready line on fixtures.
  { href: "/dev/style/places", label: "Places fixtures" },
  { href: "/dev/style/reward", label: "Reward fixtures" },
  // The collection (2027-01-01): its page and the topic row of a goal and a field on fixtures.
  { href: "/dev/style/collection", label: "Collection fixtures" },
];

/**
 * The top bar's default title for a path. `dayKey` is the life day (life-day.ts todayKey).
 * A page overrides it with <ShellTitle/> only for data-driven titles; any
 * title known from the path belongs here (an override paints one title on the
 * server and swaps to another after hydration). The eyebrow is the section
 * (or "You" on a profile page); /today keeps "Today" over its date, the
 * board's own eyebrow (its <ShellTitle/>), so nothing swaps.
 */
export function titleFor(pathname: string | null | undefined, dayKey?: string): TopTitle {
  const path = pathname ?? "/";
  if (under(path, "/dev/style")) {
    let best: SubPage | null = null;
    for (const p of DEV_STYLE_PAGES) if (under(path, p.href) && (!best || p.href.length > best.href.length)) best = p;
    return { eyebrow: "Dev · Style", title: best?.label ?? "Style" };
  }
  // The opening screen has no top bar: the name is for the history and the tab.
  if (path === "/now") return { eyebrow: null, title: "Now" };
  if (path === "/today" && dayKey) return { eyebrow: "Today", title: longDate(dayKey) };
  // The Brain landing is the section itself: one word, not "Brain · Brain".
  if (path === "/library") return { eyebrow: null, title: "Brain" };
  // A Field's page (/library/field/<id>): its name is data (the page's <ShellTitle/>); until then, 'Field'.
  if (under(path, "/library/field")) return { eyebrow: "Brain", title: "Field" };
  // A goal's own words are its page's heading.
  if (under(path, "/library/goals/older")) return { eyebrow: "Brain", title: "Older goals" };
  if (under(path, "/library/goals")) return { eyebrow: "Brain", title: path === "/library/goals" ? "Goals" : "Goal" };
  if (under(path, "/library") && path !== "/library") return { eyebrow: "Brain", title: "Idea" };
  // The intake form sits under the Roadmap tab, which would title it "Roadmap".
  if (under(path, "/you/roadmap/new")) return { eyebrow: "Brain", title: "Set an aim" };
  // The quotes a check-up answers with, under Body › Mind.
  if (under(path, "/train/mind/quotes")) return { eyebrow: "Mind", title: "Quotes" };
  // Pages of the profile that are no tab of their own keep their own title.
  if (under(path, SKILLS_PATH)) return { eyebrow: PROFILE.label, title: "Skills" };
  if (under(path, COLLECTION_PATH)) return { eyebrow: PROFILE.label, title: "Collection" };
  if (under(path, LOADOUT_PATH)) return { eyebrow: PROFILE.label, title: "Loadout" };
  if (under(path, MALL_PATH)) return { eyebrow: PROFILE.label, title: MALL_SUB.label };
  // The Life tree lights the Emblems tab (activeSub /skills) but is titled by its own name since D6: 'You · Life perks'.
  if (under(path, LIFE_PERKS_PATH)) return { eyebrow: "You", title: LIFE_PERKS_TITLE };
  // A work tab's customer list and a customer (customers.ts): the tab's name (the eyebrow) and the customer's are data
  // (the page's <ShellTitle/>); until then, 'Work'.
  const crm = customersPathOf(path);
  if (crm) return { eyebrow: "Work", title: crm.customerId ? "Customer" : "Customers" };
  // A work tab's order list (work-orders.ts): the tab's name (the eyebrow) is data (the page's <ShellTitle/>); until then, 'Work'.
  if (ordersPathOf(path)) return { eyebrow: "Work", title: "Orders" };
  // A work tab's deals pipeline (deals.ts, Phase 2): 'Work · Deals' until the page names the tab.
  if (dealsPathOf(path)) return { eyebrow: "Work", title: "Deals" };
  // The Office workspace (2026-10-20): 'Work · Agenda' (the tab's home) and 'Work · Tasks' (its board); the page's
  // <ShellTitle/> puts the tab's name in the eyebrow ('Acme · Agenda').
  const work = workSectionOf(path);
  if (work === "tasks") return { eyebrow: "Work", title: "Tasks" };
  if (work === "agenda") return { eyebrow: "Work", title: "Agenda" };
  if (under(path, WORK_BOARD_PATH)) return { eyebrow: "Work", title: "Agenda" };
  // Checking in is no sub-page of its own (Visits is the only one).
  if (under(path, "/places/new")) return { eyebrow: "Places", title: "Check in" };
  // A visit (/places/<id>) and its edit: the place's name is data (the page's own heading), so 'Places · Visit'.
  const visit = /^\/places\/([^/]+)(\/edit)?\/?$/.exec(path);
  if (visit && visit[1] !== "new" && visit[1] !== "photo") return { eyebrow: "Places", title: visit[2] ? "Edit visit" : "Visit" };
  const id = groupOf(path);
  if (!id) return { eyebrow: null, title: "XTNL" };
  const group = sectionById(id);
  const sub = activeSub(path);
  return { eyebrow: group.label, title: group.subs.find((s) => s.href === sub)?.label ?? group.label };
}
