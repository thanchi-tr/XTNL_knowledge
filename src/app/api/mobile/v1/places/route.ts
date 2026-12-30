import { handlePlaces } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// The user's own rows: never cached by the framework.
export const dynamic = "force-dynamic";

/** GET /places: every visit, newest first, with the life day and the clock a new check-in starts at. */
export async function GET(request: Request): Promise<Response> {
  return handlePlaces(request, realPlacesDeps);
}
