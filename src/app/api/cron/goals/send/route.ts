import { yearShares } from "@/lib/year-goal-read";
import { handleSend } from "@/lib/year-goal-send";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The morning's messages, from 7 to 11 in Sydney (year-goal-send.ts SEND_HOURS). vercel.json calls it at four hours: what went is not sent again. */
export async function GET(request: Request): Promise<Response> {
  return handleSend(request, { shares: yearShares });
}
