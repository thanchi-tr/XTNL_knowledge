-- goal_main (2026-12-31): the one goal whose practice is on Today (src/lib/goal-day.ts).
--   GoalPlan.mainAt   when the goal became the main one; null on every other goal. At most one a user (the partial index).
-- Its tasks are ordinary TaskTemplate rows with captureKey 'gl:<goalId>:<stage>-<milestone>:<p|t|n>': no new table.
-- Additive only: one new nullable column and one new index; nothing existing is altered and nothing is backfilled.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first.
-- Apply it BEFORE deploying the code that reads the column: without it the goal pages say they are not ready yet.
-- Prisma 6 cannot declare the partial index; a `migrate diff` proposal to drop it must be deleted, never applied.
BEGIN;
ALTER TABLE "public"."GoalPlan" ADD COLUMN "mainAt" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX "GoalPlan_one_main_idx" ON "public"."GoalPlan"("userId") WHERE "mainAt" IS NOT NULL;
COMMIT;
