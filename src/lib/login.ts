/**
 * The site's one login: its rules, with no database and no Next (scripts/login-check.ts runs them as they are).
 *
 *   gateOf(ask)                 what src/proxy.ts does with a request: everything is refused unless it is signed in, but for a short list
 *   makeToken · readToken       a browser's cookie: when it was last confirmed and the epoch it belongs to, signed
 *   makePhoneKey · readPhoneKey the Android app's key, signed the same way
 *   hashPassword · checkPassword   scrypt, a salt of its own
 *   passwordProblem             what a new password must be
 *   nextPathOf                  where to go after signing in: a path of this site, never another address
 *   reserveTry · clearTries     the limit on wrong passwords
 *
 * The signing key is derived from a secret the server already has (signingKeyOf), so there is none to set up. What a cookie
 * names (its epoch) is checked against the database once an hour (/login/renew), so a browser signed out elsewhere is out
 * within the hour, and no page waits on the database for it in between.
 */
import { createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./login-words";

// ── The signing key ─────────────────────────────────────────────────────────

export interface LoginEnv {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  DEFAULT_USER_ID?: string;
  /** "1" turns the gate on outside production, to rehearse it. */
  XTNL_LOGIN?: string;
}

/** The gate stands in production. A dev server on this computer stays open unless XTNL_LOGIN=1. */
export const loginEnforced = (env: LoginEnv): boolean => env.NODE_ENV === "production" || env.XTNL_LOGIN === "1";

/** Null: the server has no secret to sign with, and nothing may be let in. */
export function signingKeyOf(env: LoginEnv): Buffer | null {
  const secret = (env.DATABASE_URL ?? "").trim();
  const user = (env.DEFAULT_USER_ID ?? "").trim();
  if (secret.length < 16 || !user) return null;
  return Buffer.from(hkdfSync("sha256", secret, user, "xtnl-login|v1", 32));
}

const sign = (key: Buffer, body: string): string => createHmac("sha256", key).update(body).digest("base64url");

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const newEpoch = (): string => randomBytes(16).toString("base64url");
const EPOCH = /^[A-Za-z0-9_-]{22}$/;

// ── The cookie ──────────────────────────────────────────────────────────────

const MINUTE = 60_000;
/** A cookie confirmed this recently is let in as it is. */
export const FRESH_MS = 60 * MINUTE;
/** A browser not used for this long signs in again. */
export const DEVICE_DAYS = 180;
const DEVICE_MS = DEVICE_DAYS * 24 * 60 * MINUTE;
/** Clocks of two servers may differ by this much. */
const SKEW_MS = 5 * MINUTE;

/** Over https the name is bound to this host and to https. */
export const cookieNameOf = (https: boolean): string => (https ? "__Host-xtnl-login" : "xtnl-login");

export const cookieOptionsOf = (https: boolean) => ({ httpOnly: true, secure: https, sameSite: "lax" as const, path: "/", maxAge: DEVICE_DAYS * 24 * 60 * 60 });

export interface LoginToken {
  /** When the database last confirmed it. */
  at: number;
  epoch: string;
}

export function makeToken(key: Buffer, epoch: string, now: number): string {
  const body = `w1.${now.toString(36)}.${epoch}`;
  return `${body}.${sign(key, body)}`;
}

/** The token when this server signed it and it has not run out; null otherwise. */
export function readToken(key: Buffer, token: string | null | undefined, now: number): LoginToken | null {
  const p = (token ?? "").split(".");
  if (p.length !== 4 || p[0] !== "w1" || !/^[0-9a-z]{1,10}$/.test(p[1]) || !EPOCH.test(p[2])) return null;
  if (!same(p[3], sign(key, p.slice(0, 3).join(".")))) return null;
  const at = parseInt(p[1], 36);
  return at <= now + SKEW_MS && now - at < DEVICE_MS ? { at, epoch: p[2] } : null;
}

// ── The Android app's key ───────────────────────────────────────────────────

export function makePhoneKey(key: Buffer, epoch: string): string {
  return `xtnl-${epoch}.${sign(key, `p1.${epoch}`)}`;
}

/** The key's epoch when this server signed it; null otherwise. */
export function readPhoneKey(key: Buffer, authorization: string | null | undefined): string | null {
  const m = /^bearer\s+xtnl-([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/i.exec((authorization ?? "").trim());
  return m && same(m[2], sign(key, `p1.${m[1]}`)) ? m[1] : null;
}

/** Whether the request carries this token, where one is set. */
export function bearerIs(authorization: string | null | undefined, token: string | null | undefined): boolean {
  const want = (token ?? "").trim();
  const m = /^bearer\s+(.+)$/i.exec((authorization ?? "").trim());
  return want !== "" && m !== null && same(createHash("sha256").update(m[1].trim()).digest("hex"), createHash("sha256").update(want).digest("hex"));
}

// ── The gate ────────────────────────────────────────────────────────────────

/** What anyone may read: the login itself, and what a browser fetches without the cookie to draw an icon or install the app. None holds a word of the user's. */
export const PUBLIC_READS: readonly string[] = [
  "/login",
  "/login/renew",
  "/manifest.webmanifest",
  "/icon.svg",
  "/favicon.ico",
  "/icon-192.png",
  "/icon-192-maskable.png",
  "/icon-512.png",
  "/icon-512-maskable.png",
  "/sw.js",
  "/.well-known/assetlinks.json",
  "/api/assetlinks",
  // { ok } and nothing else: the error screen asks it whether the database is the trouble.
  "/api/health",
];
/** Called by a scheduler with a secret of its own, which each of them checks (and refuses without one in production). */
export const OWN_SECRET: readonly string[] = ["/api/cron/degrade", "/api/cron/life", "/api/reminders/dispatch", "/api/cron/goals/prepare", "/api/cron/goals/send"];
export const MOBILE_PREFIX = "/api/mobile/";

export interface GateAsk {
  method: string;
  path: string;
  /** A Server Action's call (Next-Action): never public, whatever address it is sent to. */
  action: boolean;
  token: LoginToken | null;
  /** The Android key's epoch, when it is one this server signed. */
  phone: string | null;
  /** The request carries MOBILE_API_TOKEN, where one is set. */
  ownMobileToken: boolean;
  now: number;
}

/**
 *   PASS      let it through
 *   CONFIRM   signed, but not confirmed lately: ask the database, and let it in only on a yes
 *   PHONE     the Android app with a signed key: the same question for its key
 *   LOGIN     a page: go and sign in
 *   DENY      anything else: 401
 */
export type Gate = "PASS" | "CONFIRM" | "PHONE" | "LOGIN" | "DENY";

export function gateOf(a: GateAsk): Gate {
  const reads = a.method === "GET" || a.method === "HEAD";
  if (!a.action) {
    if (reads && PUBLIC_READS.includes(a.path)) return "PASS";
    if (a.method === "POST" && a.path === "/login") return "PASS";
    if ((reads || a.method === "POST") && OWN_SECRET.includes(a.path)) return "PASS";
    if (a.path.startsWith(MOBILE_PREFIX)) return a.ownMobileToken ? "PASS" : a.phone ? "PHONE" : "DENY";
  }
  if (a.token) return a.now - a.token.at < FRESH_MS ? "PASS" : "CONFIRM";
  return reads && !a.action && !a.path.startsWith("/api/") ? "LOGIN" : "DENY";
}

/** Where to go after signing in: a path of this site. Anything else, and the login itself, is the opening screen. */
export function nextPathOf(raw: unknown): string {
  const home = "/now";
  if (typeof raw !== "string" || raw.length > 1000 || !raw.startsWith("/") || /[\\\u0000-\u001f]/.test(raw)) return home;
  let url: URL;
  try {
    url = new URL(raw, "http://here.invalid");
  } catch {
    return home;
  }
  if (url.host !== "here.invalid" || url.pathname.startsWith("//") || url.pathname === "/" || /^\/(login|api)(\/|$)/.test(url.pathname)) return home;
  return url.pathname + url.search;
}

// ── The password ────────────────────────────────────────────────────────────

/** The same letters typed on two keyboards are the same password. */
const plain = (p: string): string => p.normalize("NFKC");

/** What is wrong with a new password, in the words the form shows; null when it will do. */
export function passwordProblem(password: unknown, again?: unknown): string | null {
  const p = typeof password === "string" ? plain(password) : "";
  if ([...p].length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters. A few words together work well.`;
  if (p.length > PASSWORD_MAX) return "That's too long. Use fewer than 200 characters.";
  if (new Set(p.toLowerCase()).size < 5 || (p.length < 16 && /password|qwerty|12345/i.test(p))) return "That's too easy to guess. A few words together work well.";
  if (again !== undefined && plain(typeof again === "string" ? again : "") !== p) return "The two don't match. Type them again.";
  return null;
}

const COST = { N: 32768, r: 8, p: 1 };

function derive(password: string, salt: Buffer, c: typeof COST): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(plain(password), salt, 32, { ...c, maxmem: 256 * c.N * c.r }, (err, out) => (err ? reject(err) : resolve(out))));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64url"), (await derive(password, salt, COST)).toString("base64url")].join("$");
}

export async function checkPassword(password: unknown, stored: string): Promise<boolean> {
  const p = stored.split("$");
  if (typeof password !== "string" || password.length > PASSWORD_MAX || p.length !== 6 || p[0] !== "scrypt") return false;
  const want = Buffer.from(p[5], "base64url");
  const got = await derive(password, Buffer.from(p[4], "base64url"), { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]) });
  return want.length === got.length && timingSafeEqual(want, got);
}

// ── The limit on wrong passwords ────────────────────────────────────────────

/** Tries since `at`, by hashed address; `all` is every address together. */
export type Tries = Record<string, { n: number; at: number }>;
export const TRY_LIMIT = 8;
export const TRY_WINDOW_MS = 15 * MINUTE;
/** From everywhere together in an hour: a guesser with many addresses runs out too. Browsers already signed in are not asked. */
export const ALL_LIMIT = 200;
export const ALL_WINDOW_MS = 60 * MINUTE;
const ADDRESSES_KEPT = 100;

/** An address as the limit knows it: hashed, an IPv6 one by its network (one home has the whole of it). */
export function addressKey(ip: string | null | undefined): string {
  const a = (ip ?? "").split(",")[0].trim().toLowerCase() || "none";
  const net = a.includes(":") && !a.includes(".") ? a.split(":").slice(0, 4).join(":") : a;
  return createHash("sha256").update(`xtnl-address|${net}`).digest("base64url").slice(0, 16);
}

function readTries(raw: unknown, now: number): Tries {
  const out: Tries = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, { n?: unknown; at?: unknown } | null>)) {
    if (!v || typeof v.n !== "number" || typeof v.at !== "number") continue;
    if (now - v.at < (k === "all" ? ALL_WINDOW_MS : TRY_WINDOW_MS)) out[k] = { n: v.n, at: v.at };
  }
  return out;
}

/** Counted before the password is looked at, so many at once can't slip past. `waitMs`: none may be made yet, and nothing is
 *  counted. `known`: a browser already signed in, which strangers using up everyone's tries must not hold up. */
export function reserveTry(raw: unknown, address: string, now: number, known = false): { ok: true; tries: Tries } | { ok: false; waitMs: number } {
  const tries = readTries(raw, now);
  const mine = tries[address];
  const all = tries.all;
  if (mine && mine.n >= TRY_LIMIT) return { ok: false, waitMs: mine.at + TRY_WINDOW_MS - now };
  if (!known && all && all.n >= ALL_LIMIT) return { ok: false, waitMs: all.at + ALL_WINDOW_MS - now };
  const next: Tries = { ...tries, [address]: { n: (mine?.n ?? 0) + 1, at: mine?.at ?? now }, all: { n: (all?.n ?? 0) + 1, at: all?.at ?? now } };
  const kept = Object.entries(next)
    .filter(([k]) => k !== "all" && k !== address)
    .sort((a, b) => b[1].n - a[1].n || b[1].at - a[1].at)
    .slice(0, ADDRESSES_KEPT);
  return { ok: true, tries: { ...Object.fromEntries(kept), [address]: next[address], all: next.all } };
}

/** The right password: this address starts again. */
export function clearTries(raw: unknown, address: string, now: number): Tries {
  const tries = readTries(raw, now);
  delete tries[address];
  return tries;
}

export const waitLine = (ms: number): string => {
  const min = Math.max(1, Math.ceil(ms / MINUTE));
  return `Too many tries. Wait ${min} minute${min === 1 ? "" : "s"}, then try again.`;
};
