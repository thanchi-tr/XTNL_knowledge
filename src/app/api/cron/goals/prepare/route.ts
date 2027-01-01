import { yearShares } from "@/lib/year-goal-read";
import { handlePrepare } from "@/lib/year-goal-send";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The night before: the year's goals are planned on and the morning's messages written (year-goal-send.ts). Twice a night, since a run may not come. */
export async function GET(request: Request): Promise<Response> {
  return handlePrepare(request, { shares: yearShares });
}
