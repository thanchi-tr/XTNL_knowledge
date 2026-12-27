import { prisma } from "@/lib/prisma";

/**
 * Whether the database answers, and nothing else: { ok } with 200 or 503. The error screen asks it, to say
 * "the database can't be reached" instead of a guess.
 */
export const dynamic = "force-dynamic";

const LIMIT_MS = 3_000;

export async function GET(): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), LIMIT_MS);
  });
  const asked = prisma.$queryRaw`SELECT 1`.then(
    () => true,
    () => false
  );
  const ok = await Promise.race([asked, late]);
  clearTimeout(timer);
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
