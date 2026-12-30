import { handlePlacesFavourite } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// A write: never cached or prerendered.
export const dynamic = "force-dynamic";

/** POST /places/favourite: a visit's place made a favourite, or not. */
export async function POST(request: Request): Promise<Response> {
  return handlePlacesFavourite(request, realPlacesDeps);
}
