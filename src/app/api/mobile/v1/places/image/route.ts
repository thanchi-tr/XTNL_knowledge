import { handlePlacesImage } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// The user's own rows: never cached by the framework.
export const dynamic = "force-dynamic";

/** GET /places/image?id=: one stored image's bytes. */
export async function GET(request: Request): Promise<Response> {
  return handlePlacesImage(request, realPlacesDeps);
}
