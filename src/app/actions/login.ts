"use server";

import { cookies, headers } from "next/headers";
import { cookieNameOf, cookieOptionsOf } from "@/lib/login";
import { LOGIN_COPY, changePassword, currentLogin, makePhone, removePhone, signOutEverywhere } from "@/lib/login-server";

/** Settings › Login. Each asks the database whether this browser is signed in before it does anything. */
export type LoginActionResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

const FAILED = "That didn't work. Try again.";

async function here() {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  const https = (head.get("x-forwarded-proto") ?? "http").split(",")[0].trim() === "https";
  return { jar, https, name: cookieNameOf(https), ip: head.get("x-real-ip") ?? head.get("x-forwarded-for") };
}

async function signedIn<T>(run: (at: Awaited<ReturnType<typeof here>>) => Promise<LoginActionResult<T>>): Promise<LoginActionResult<T>> {
  try {
    const at = await here();
    if (!(await currentLogin((n) => at.jar.get(n)?.value, at.https))) return { ok: false, error: LOGIN_COPY.OUT };
    return await run(at);
  } catch (err) {
    console.error("[login] an action failed:", err);
    return { ok: false, error: FAILED };
  }
}

export async function setNewPassword(input: { current: string; password: string; again: string; device?: string | null }): Promise<LoginActionResult> {
  return signedIn(async ({ jar, https, name, ip }) => {
    const res = await changePassword(input?.current, input?.password, input?.again, ip, new Date(), typeof input?.device === "string" ? input.device.slice(0, 2048) : null);
    if (!res.ok) return { ok: false, error: res.error };
    jar.set(name, res.token, cookieOptionsOf(https));
    return { ok: true, value: null };
  });
}

/** The Android app's new key, sent this once and never stored as it is. */
export async function newPhoneKey(): Promise<LoginActionResult<{ key: string; at: string }>> {
  return signedIn(async () => {
    const now = new Date();
    return { ok: true, value: { key: await makePhone(now), at: now.toISOString() } };
  });
}

export async function dropPhoneKey(): Promise<LoginActionResult> {
  return signedIn(async () => {
    await removePhone();
    return { ok: true, value: null };
  });
}

/** This browser, or with `everywhere` every browser and the phone app. */
export async function signOut(everywhere: boolean): Promise<LoginActionResult> {
  return signedIn(async ({ jar, https, name }) => {
    if (everywhere === true) await signOutEverywhere();
    jar.set(name, "", { ...cookieOptionsOf(https), maxAge: 0 });
    return { ok: true, value: null };
  });
}
