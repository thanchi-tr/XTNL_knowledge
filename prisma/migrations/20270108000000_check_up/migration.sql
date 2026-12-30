-- check_up (2026-12-31): the daily check-up asks two more things, and answers with a quote (src/lib/quotes.ts).
--   MoodCheck.life   "How is life right now?" 0..4 (Really hard .. Really good); null when not answered
--   MoodCheck.goal   "How do you feel about your goal?" 0..4 (Stuck .. Fired up); null when not answered
--   Quote            one row for each quote the user kept, hid or was shown, and for each one they added
--     key            "b:..." a quote of the app's own list (src/lib/quotes-library.ts), or "own:<uuid>" one they added
--     text, author   only on an own one; the app's own words stay in the code
--     needs          the moments an own one is for (quotes.ts NEEDS)
--     kept, hiddenAt, seenAt   kept on purpose; never shown again; when it was last shown
-- A record, never a reward: nothing here pays, and nothing in the economy reads it.
-- Additive only: two nullable columns with their checks, one new table; nothing existing is changed or backfilled.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first.
-- Apply it BEFORE deploying the code that reads the columns: without them the check-in says it needs a database update.
-- Prisma 6 cannot declare the CHECKs or "needs" NOT NULL; a `migrate diff` proposal to drop them must be deleted.
BEGIN;
ALTER TABLE "public"."MoodCheck" ADD COLUMN "life" SMALLINT;
ALTER TABLE "public"."MoodCheck" ADD COLUMN "goal" SMALLINT;
ALTER TABLE "public"."MoodCheck" ADD CONSTRAINT "MoodCheck_life_check" CHECK ("life" IS NULL OR "life" BETWEEN 0 AND 4);
ALTER TABLE "public"."MoodCheck" ADD CONSTRAINT "MoodCheck_goal_check" CHECK ("goal" IS NULL OR "goal" BETWEEN 0 AND 4);
CREATE TABLE "public"."Quote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "text" TEXT,
    "author" TEXT,
    "needs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "kept" BOOLEAN NOT NULL DEFAULT false,
    "hiddenAt" TIMESTAMPTZ(3),
    "seenAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "public"."Quote" ADD CONSTRAINT "Quote_key_check" CHECK (char_length("key") BETWEEN 3 AND 64);
ALTER TABLE "public"."Quote" ADD CONSTRAINT "Quote_text_check" CHECK ("text" IS NULL OR char_length("text") BETWEEN 1 AND 400);
ALTER TABLE "public"."Quote" ADD CONSTRAINT "Quote_author_check" CHECK ("author" IS NULL OR char_length("author") <= 80);
CREATE UNIQUE INDEX "Quote_userId_key_key" ON "public"."Quote"("userId", "key");
COMMIT;
