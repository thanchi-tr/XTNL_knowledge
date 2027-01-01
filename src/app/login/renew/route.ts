import type { NextRequest } from "next/server";
import { cookieNameOf, cookieOptionsOf, loginEnforced, makeToken, readPhoneKey, readToken, signingKeyOf } from "@/lib/login";
import { stands } from "@/lib/login-server";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** What the gate (src/proxy.ts) asks once an hour: does this login still stand? 204 with a renewed cookie, 401 no, 503 can't say. */
export async function GET(request: NextRequest): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  const key = signingKeyOf(process.env);
  if (!loginEnforced(process.env) || !key) return new Response(null, { status: 503, headers });
  const now = Date.now();
  const https = request.nextUrl.protocol === "https:";
  const name = cookieNameOf(https);
  const phone = readPhoneKey(key, request.headers.get("authorization"));
  const token = readToken(key, request.cookies.get(name)?.value, now);
  if (!phone && !token) return new Response(null, { status: 401, headers });
  try {
    if (!(await stands(phone ? { phone } : { epoch: token!.epoch }))) return new Response(null, { status: 401, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
  const res = new NextResponse(null, { status: 204, headers });
  if (!phone) res.cookies.set(name, makeToken(key, token!.epoch, now), cookieOptionsOf(https));
  return res;
}
