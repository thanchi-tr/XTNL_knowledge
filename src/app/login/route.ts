import { NextResponse, type NextRequest } from "next/server";
import { cookieNameOf, cookieOptionsOf, loginEnforced, makeToken, nextPathOf, readToken, signingKeyOf } from "@/lib/login";
import { createLogin, loginExists, LOGIN_COPY, signIn, stands } from "@/lib/login-server";
import { loginPage, type LoginPage } from "@/lib/login-page";
import { sameSite } from "@/lib/same-site";

/**
 * The login. A page of its own, outside the app's layout: it loads none of the app's code and reads none of its data, and
 * it works as a plain form. The first visit sets the password; after that it asks for it.
 */
export const dynamic = "force-dynamic";

/** A path, never a whole address: the browser stays on the one it used, whatever this server calls itself. */
const go = (to: string): NextResponse => new NextResponse(null, { status: 303, headers: { Location: to, "Cache-Control": "private, no-store" } });
const show = (page: LoginPage, status = 200): Response => loginPage(page, status);

export async function GET(request: NextRequest): Promise<Response> {
  const next = nextPathOf(request.nextUrl.searchParams.get("next"));
  const key = signingKeyOf(process.env);
  if (!loginEnforced(process.env)) return go(next);
  if (!key) return show({ kind: "DOWN", next }, 503);
  try {
    const https = request.nextUrl.protocol === "https:";
    const token = readToken(key, request.cookies.get(cookieNameOf(https))?.value, Date.now());
    if (token && (await stands({ epoch: token.epoch }))) {
      // Renewed here too: sent here because the gate couldn't ask, it must not be sent straight back.
      const out = go(next);
      out.cookies.set(cookieNameOf(https), makeToken(key, token.epoch, Date.now()), cookieOptionsOf(https));
      return out;
    }
    return show({ kind: (await loginExists()) ? "ENTER" : "CREATE", next });
  } catch (err) {
    console.error("[login] the login couldn't be read:", err);
    return show({ kind: "DOWN", next }, 503);
  }
}

/** A form of three short fields. */
const MAX_FORM = 4096;

export async function POST(request: NextRequest): Promise<Response> {
  let next = "/now";
  if (!loginEnforced(process.env)) return go(next);
  if (!sameSite(request, false)) return new Response("Same site only", { status: 403 });
  let first = false;
  try {
    const text = await request.text();
    if (text.length > MAX_FORM) return new Response("Too large", { status: 413 });
    const form = new URLSearchParams(text);
    next = nextPathOf(form.get("next"));
    first = form.get("first") === "1";
    const password = form.get("password") ?? "";
    const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for");
    const res = first ? await createLogin(password, form.get("again") ?? "") : await signIn(password, ip);
    if (!res.ok) return show({ kind: first && res.error !== LOGIN_COPY.TAKEN ? "CREATE" : "ENTER", next, error: res.error }, res.status);
    const out = go(next);
    const https = request.nextUrl.protocol === "https:";
    out.cookies.set(cookieNameOf(https), res.token, cookieOptionsOf(https));
    return out;
  } catch (err) {
    console.error("[login] signing in failed:", err);
    return show({ kind: "DOWN", next }, 503);
  }
}
