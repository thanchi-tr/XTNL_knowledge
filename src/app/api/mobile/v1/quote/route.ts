import { handleQuote } from "@/lib/mobile-api-server";
import { realMindDeps } from "@/lib/mind-mobile-cores";

/** The Android app's POST /api/mobile/v1/quote (docs/mobile-api.md): keep a check-up's quote, or say it was shown. */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleQuote(request, realMindDeps);
}
