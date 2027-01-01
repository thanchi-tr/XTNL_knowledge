/**
 * The login's one row (SiteLogin) and what is done with it. Every write holds the row's lock, so two tries at once are
 * two tries. Nothing here logs a password, a cookie or a key.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getCurrentUserId } from "./user";
import { addressKey, checkPassword, clearTries, cookieNameOf, hashPassword, loginEnforced, makePhoneKey, makeToken, newEpoch, passwordProblem, readToken, reserveTry, signingKeyOf, waitLine } from "./login";

export const LOGIN_COPY = {
  WRONG: "That's not it. Try again.",
  TAKEN: "A password was already set. Sign in with it.",
  NOT_READY: "The login isn't ready. Try again in a minute.",
  OUT: "You're signed out. Sign in again first.",
} as const;

const keyOf = (): Buffer => {
  const key = signingKeyOf(process.env);
  if (!key) throw new Error("No secret to sign the login with");
  return key;
};

/** Whether a password is set yet. Throws when the database can't say. */
export async function loginExists(): Promise<boolean> {
  return (await prisma.siteLogin.count({ where: { userId: getCurrentUserId() } })) > 0;
}

type Tx = Prisma.TransactionClient;
interface Locked {
  passwordHash: string;
  epoch: string;
  tries: unknown;
}
const locked = async (tx: Tx, userId: string): Promise<Locked | null> =>
  (await tx.$queryRaw<Locked[]>`SELECT "passwordHash", "epoch", "tries" FROM "public"."SiteLogin" WHERE "userId" = ${userId} FOR UPDATE`)[0] ?? null;

export type SignIn = { ok: true; token: string } | { ok: false; error: string; status: number };

/** The very first password. Two at once: one is set, and the other is told to sign in. */
export async function createLogin(password: unknown, again: unknown, now = new Date()): Promise<SignIn> {
  const problem = passwordProblem(password, again);
  if (problem) return { ok: false, error: problem, status: 400 };
  const key = keyOf();
  const userId = getCurrentUserId();
  if (await loginExists()) return { ok: false, error: LOGIN_COPY.TAKEN, status: 409 };
  const epoch = newEpoch();
  const made = await prisma.siteLogin.createMany({ data: [{ userId, passwordHash: await hashPassword(password as string), epoch }], skipDuplicates: true });
  return made.count === 1 ? { ok: true, token: makeToken(key, epoch, now.getTime()) } : { ok: false, error: LOGIN_COPY.TAKEN, status: 409 };
}

/** The password against the stored one, inside the limit. Null: right. */
async function tryPassword(userId: string, password: unknown, address: string, now: Date, known = false): Promise<{ row: Locked; error: string | null; status: number } | null> {
  const row = await prisma.$transaction(async (tx) => {
    const r = await locked(tx, userId);
    if (!r) return null;
    const turn = reserveTry(r.tries, address, now.getTime(), known);
    if (turn.ok) await tx.siteLogin.update({ where: { userId }, data: { tries: turn.tries } });
    return { r, turn };
  });
  if (!row) return null;
  if (!row.turn.ok) return { row: row.r, error: waitLine(row.turn.waitMs), status: 429 };
  if (!(await checkPassword(password, row.r.passwordHash))) return { row: row.r, error: LOGIN_COPY.WRONG, status: 401 };
  await prisma.$transaction(async (tx) => {
    const r = await locked(tx, userId);
    if (r) await tx.siteLogin.update({ where: { userId }, data: { tries: clearTries(r.tries, address, now.getTime()) } });
  });
  return { row: row.r, error: null, status: 200 };
}

export async function signIn(password: unknown, ip: string | null, now = new Date()): Promise<SignIn> {
  const key = keyOf();
  const res = await tryPassword(getCurrentUserId(), password, addressKey(ip), now);
  if (!res) return { ok: false, error: LOGIN_COPY.NOT_READY, status: 409 };
  return res.error ? { ok: false, error: res.error, status: res.status } : { ok: true, token: makeToken(key, res.row.epoch, now.getTime()) };
}

/** Whether the login a signed cookie or key names still stands. Throws when the database can't say. */
export async function stands(what: { epoch?: string; phone?: string }): Promise<boolean> {
  const row = await prisma.siteLogin.findUnique({ where: { userId: getCurrentUserId() }, select: { epoch: true, phoneEpoch: true } });
  if (!row) return false;
  return what.phone ? row.phoneEpoch === what.phone : Boolean(what.epoch) && row.epoch === what.epoch;
}

/** The signed-in browser's login, asked of the database now. Every action in Settings › Login starts here, whatever the gate said. */
export async function currentLogin(cookie: (name: string) => string | undefined, https: boolean, now = new Date()): Promise<{ epoch: string } | null> {
  if (!loginEnforced(process.env)) return null;
  const token = readToken(keyOf(), cookie(cookieNameOf(https)), now.getTime());
  return token && (await stands({ epoch: token.epoch })) ? { epoch: token.epoch } : null;
}

/** The same for one request that only needs yes or no; yes where there is no login. */
export const stillSignedIn = async (cookie: (name: string) => string | undefined, https: boolean): Promise<boolean> => !loginEnforced(process.env) || (await currentLogin(cookie, https)) !== null;

/** A new password: every other browser is signed out, and this one gets a new cookie. The phone app's key stays. `device`: this browser's push address, the only one that still gets messages. */
export async function changePassword(current: unknown, password: unknown, again: unknown, ip: string | null, now = new Date(), device: string | null = null): Promise<SignIn> {
  const problem = passwordProblem(password, again);
  if (problem) return { ok: false, error: problem, status: 400 };
  const key = keyOf();
  const userId = getCurrentUserId();
  const res = await tryPassword(userId, current, addressKey(ip), now, true);
  if (!res) return { ok: false, error: LOGIN_COPY.OUT, status: 401 };
  if (res.error) return { ok: false, error: res.status === 401 ? "The current password isn't right." : res.error, status: res.status };
  const epoch = newEpoch();
  const done = await prisma.siteLogin.updateMany({ where: { userId, passwordHash: res.row.passwordHash }, data: { passwordHash: await hashPassword(password as string), epoch } });
  if (done.count === 1) await prisma.pushSubscription.deleteMany({ where: { userId, ...(device ? { endpoint: { not: device } } : {}) } });
  return done.count === 1 ? { ok: true, token: makeToken(key, epoch, now.getTime()) } : { ok: false, error: "The password was just changed somewhere else.", status: 409 };
}

/** Every browser and the phone app, this one too. A device that is out gets no messages either: one in use asks for them again. */
export async function signOutEverywhere(): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId: getCurrentUserId() } });
  await prisma.siteLogin.updateMany({ where: { userId: getCurrentUserId() }, data: { epoch: newEpoch(), phoneEpoch: null, phoneAt: null } });
}

/** A new key for the Android app, shown once; the one before it stops working. */
export async function makePhone(now = new Date()): Promise<string> {
  const key = keyOf();
  const phoneEpoch = newEpoch();
  await prisma.siteLogin.update({ where: { userId: getCurrentUserId() }, data: { phoneEpoch, phoneAt: now } });
  return makePhoneKey(key, phoneEpoch);
}

export async function removePhone(): Promise<void> {
  await prisma.siteLogin.updateMany({ where: { userId: getCurrentUserId() }, data: { phoneEpoch: null, phoneAt: null } });
}

/** What Settings › Login shows: null where there is no login (a dev server) or the row can't be read. */
export async function loadLoginFacts(): Promise<{ phoneAt: string | null; ownToken: boolean } | null> {
  if (!loginEnforced(process.env)) return null;
  try {
    const row = await prisma.siteLogin.findUnique({ where: { userId: getCurrentUserId() }, select: { phoneAt: true, phoneEpoch: true } });
    return row && { phoneAt: row.phoneEpoch ? (row.phoneAt?.toISOString() ?? null) : null, ownToken: Boolean((process.env.MOBILE_API_TOKEN ?? "").trim()) };
  } catch {
    return null;
  }
}
