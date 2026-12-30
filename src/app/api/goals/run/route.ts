import { sameSite } from "@/lib/same-site";
import { syncGoalDaySafely } from "@/lib/goal-day-server";
import { addCardsStep, runGoalStep } from "@/lib/goal-plan-server";
import { getCurrentUserId } from "@/lib/user";

export const dynamic = "force-dynamic";
/** One Gemini call (at most 100 s), its save, and after the response the new cards' embeddings. */
export const maxDuration = 180;

/**
 * POST /api/goals/run {goalId, cards?: "<stage>.<milestone>"}: the next planning step, or that milestone's cards.
 * A route and not a Server Action: the browser runs actions one at a time, so a 40-second step would hold up every
 * other save in the app. Same site only, as an action would be.
 */
export async function POST(request: Request): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  if (!sameSite(request, false)) return json({ ok: false, error: "Same site only" }, 403);
  let body: { goalId?: unknown; cards?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: "Not a request" }, 400);
  }
  if (!body || typeof body.goalId !== "string") return json({ ok: false, error: "Not a request" }, 400);
  const userId = getCurrentUserId();
  if (body.cards !== undefined) return json(await addCardsStep(userId, body.goalId, body.cards));
  const step = await runGoalStep(userId, body.goalId);
  // The main goal's next stage is planned: its first practice goes on Today.
  if (step.ok && !step.more) await syncGoalDaySafely(userId, { restore: false });
  return json(step);
}
