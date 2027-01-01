import { sameSite } from "@/lib/same-site";
import { getCurrentUserId } from "@/lib/user";
import { runYearGoal } from "@/lib/year-goal-read";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/year/run {goalId}: one piece of the model's work that is due for a goal, if any is. A route and not a Server
 * Action, as /api/goals/run is: a call takes up to two minutes and would hold up every other save. The page asks until
 * nothing is due; whatever it doesn't wait for is done by the nightly run.
 */
export async function POST(request: Request): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  if (!sameSite(request, false)) return json({ ok: false, error: "Same site only" }, 403);
  const body = (await request.json().catch(() => null)) as { goalId?: unknown } | null;
  if (typeof body?.goalId !== "string" || body.goalId.length > 64) return json({ ok: false, error: "Not a request" }, 400);
  return json(await runYearGoal(getCurrentUserId(), body.goalId));
}
