import { handlePlacesDelete } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// A write: never cached or prerendered.
export const dynamic = "force-dynamic";

/** POST /places/delete: a visit and its photos, for good. */
export async function POST(request: Request): Promise<Response> {
  return handlePlacesDelete(request, realPlacesDeps);
}
