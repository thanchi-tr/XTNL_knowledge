import { NextResponse, type NextRequest } from "next/server";
import { bearerIs, cookieNameOf, cookieOptionsOf, gateOf, loginEnforced, readPhoneKey, readToken, signingKeyOf } from "@/lib/login";
import { SIGNED_OUT_LINE } from "@/lib/login-words";

/**
 * The gate (src/lib/login.ts): every request passes here before any page, action, photo or route runs, and is refused
 * unless it is signed in. It reads no database itself: a cookie is signed, and once an hour it asks /login/renew whether
 * the login it names still stands. Left out below are only the build's own files, the same for everyone. Nothing else may
 * be: an address with no file behind it is answered by the app's own "not found" page, inside the app's layout.
 */
export const config = { matcher: ["/((?!_next/static/).*)"] };

const CONFIRM_TIMEOUT_MS = 10_000;
/** A phone key that was confirmed isn't asked about again for this long by the same server. */
const PHONE_MS = 5 * 60_000;
const phoneSeen = new Map<string, number>();

const MOBILE_LINE = "The site has a login now. Make a phone key in Settings on the web, then paste it in this app's settings.";
const NO_STORE = { "Cache-Control": "private, no-store" };

/** A Server Action's refusal is plain text, to the letter: only then does the page get the words (src/lib/reach.ts). */
const refused = (path: string, action: boolean): Response =>
  action
    ? new Response(SIGNED_OUT_LINE, { status: 401, headers: { ...NO_STORE, "Content-Type": "text/plain" } })
    : path.startsWith("/api/mobile/")
    ? Response.json({ ok: false, error: MOBILE_LINE, code: "auth" }, { status: 401, headers: NO_STORE })
    : Response.json({ ok: false, error: "Sign in first." }, { status: 401, headers: NO_STORE });
/** The login couldn't be asked about: nobody is let in on that, and nothing is signed out by it either. */
const unsure = (): Response => Response.json({ ok: false, error: "The server didn't answer. Try again.", code: "server" }, { status: 503, headers: NO_STORE });

/** Asks this same site's /login/renew. YES with the cookie it gave; NO: that login is over; UNKNOWN: it couldn't say. */
async function confirm(request: NextRequest, headers: Record<string, string>): Promise<{ kind: "YES"; cookies: string[] } | { kind: "NO" | "UNKNOWN" }> {
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : null;
  const url = new URL("/login/renew", host ? `https://${host}` : request.nextUrl.origin);
  try {
    const res = await fetch(url, { headers, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(CONFIRM_TIMEOUT_MS) });
    if (res.status === 204) return { kind: "YES", cookies: res.headers.getSetCookie() };
    return { kind: res.status === 401 ? "NO" : "UNKNOWN" };
  } catch {
    return { kind: "UNKNOWN" };
  }
}

export async function proxy(request: NextRequest): Promise<Response> {
  if (!loginEnforced(process.env)) return NextResponse.next();
  const key = signingKeyOf(process.env);
  if (!key) return new Response("The login isn't ready.", { status: 503, headers: NO_STORE });

  const now = Date.now();
  const path = request.nextUrl.pathname;
  const https = request.nextUrl.protocol === "https:";
  const name = cookieNameOf(https);
  const token = readToken(key, request.cookies.get(name)?.value, now);
  const authorization = request.headers.get("authorization");
  const phone = readPhoneKey(key, authorization);
  const action = request.headers.has("next-action");
  const gate = gateOf({
    method: request.method,
    path,
    action,
    token,
    phone,
    ownMobileToken: bearerIs(authorization, process.env.MOBILE_API_TOKEN),
    now,
  });

  const toLogin = (over: boolean): Response => {
    const url = new URL("/login", request.nextUrl.origin);
    if (path !== "/now" && path !== "/") url.searchParams.set("next", path + request.nextUrl.search);
    const res = NextResponse.redirect(url, { status: 307, headers: NO_STORE });
    if (over) res.cookies.set(name, "", { ...cookieOptionsOf(https), maxAge: 0 });
    return res;
  };

  switch (gate) {
    case "PASS":
      return NextResponse.next();
    case "LOGIN":
      return toLogin(request.cookies.has(name));
    case "DENY":
      return refused(path, action);
    case "PHONE": {
      if (now - (phoneSeen.get(phone!) ?? 0) < PHONE_MS) return NextResponse.next();
      const res = await confirm(request, { authorization: authorization! });
      if (res.kind === "NO") {
        phoneSeen.delete(phone!);
        return refused(path, action);
      }
      if (res.kind === "UNKNOWN") return unsure();
      phoneSeen.set(phone!, now);
      return NextResponse.next();
    }
    case "CONFIRM": {
      const res = await confirm(request, { cookie: `${name}=${request.cookies.get(name)!.value}` });
      const page = (request.method === "GET" || request.method === "HEAD") && !path.startsWith("/api/") && !action;
      // A page goes to /login even when it couldn't be asked: that page asks the database itself, and sends you back or says it is down.
      if (res.kind !== "YES") return page ? toLogin(res.kind === "NO") : res.kind === "NO" ? refused(path, action) : unsure();
      const out = NextResponse.next();
      for (const c of res.cookies) out.headers.append("set-cookie", c);
      return out;
    }
  }
}
