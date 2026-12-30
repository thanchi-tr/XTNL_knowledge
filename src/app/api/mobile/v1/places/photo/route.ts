import { handlePlacesPhoto } from "@/lib/mobile-api-server";
import { realPlacesDeps } from "@/lib/places-mobile-cores";

// A write: never cached or prerendered.
export const dynamic = "force-dynamic";

/** POST /places/photo: one photo and its thumbnail, multipart. */
export async function POST(request: Request): Promise<Response> {
  return handlePlacesPhoto(request, realPlacesDeps);
}
