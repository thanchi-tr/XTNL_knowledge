import { handlePlacesSave } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// A write: never cached or prerendered.
export const dynamic = "force-dynamic";

/** POST /places/save: a check-in, or an edit of the visit `id` names. */
export async function POST(request: Request): Promise<Response> {
  return handlePlacesSave(request, realPlacesDeps);
}
