import { handlePlacesVisit } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// The user's own rows: never cached by the framework.
export const dynamic = "force-dynamic";

/** GET /places/visit?id=: one visit and its photos. */
export async function GET(request: Request): Promise<Response> {
  return handlePlacesVisit(request, realPlacesDeps);
}
