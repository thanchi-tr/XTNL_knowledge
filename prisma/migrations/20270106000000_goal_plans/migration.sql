-- goal_plans (2026-12-28): a learning goal broken into stages, milestones, topics and cards (src/lib/goal-plan.ts).
-- Two new tables:
--   GoalPlan       one goal
--     goal, level      the user's words, never rewritten; hoursPerWeek and weeks (the deadline) may be null
--     answers          [{q, a}]: Gemini's questions with the user's answers
--     phase            SIZE | ASK | CONFIRM | STAGES | OUTLINE | LADDER | LINKS | READY: the next thing to happen
--     stage            the stage being planned, or the last one planned (0 = the first)
--     plan             the replies as read (goal-view.ts StoredPlan)
--     marks            {"<stage>.<milestone>": {cards, addedAt, passedAt, skipped}}: what the user did
--     fieldName        the Field its cards go to; fieldId once that Field exists (a plain id, no foreign key)
--     busyUntil        a model call is running until then at the latest
--     error            why the last step stopped, in the app's words
--   GoalPlanCall   one Gemini call: the daily limit counts these, and usd is what it cost by its own token counts
-- Plain TEXT ids with no foreign key. Every timestamp is timestamptz.
-- Additive only: two new tables and their indexes; nothing existing is altered and nothing is backfilled.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first,
-- parse the ref out of DIRECT_URL, then apply with `npx prisma db execute --file <this file> --schema prisma/schema.prisma`
-- and `npx prisma migrate resolve --applied 20270106000000_goal_plans`.
-- Deployed code tolerates the tables being absent (goal-plan-server.ts isMissingGoalTable).
-- Prisma 6 cannot declare the CHECKs; a `migrate diff` proposal to drop them must be deleted, never applied.
BEGIN;
CREATE TABLE "public"."GoalPlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT '',
    "hoursPerWeek" INTEGER,
    "weeks" INTEGER,
    "answers" JSONB,
    "phase" TEXT NOT NULL DEFAULT 'SIZE',
    "stage" INTEGER NOT NULL DEFAULT 0,
    "plan" JSONB NOT NULL DEFAULT '{}',
    "marks" JSONB NOT NULL DEFAULT '{}',
    "fieldName" TEXT,
    "fieldId" TEXT,
    "busyUntil" TIMESTAMPTZ(3),
    "error" TEXT,
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GoalPlan_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "public"."GoalPlan" ADD CONSTRAINT "GoalPlan_goal_check" CHECK (char_length("goal") BETWEEN 1 AND 300);
ALTER TABLE "public"."GoalPlan" ADD CONSTRAINT "GoalPlan_level_check" CHECK (char_length("level") <= 600);
ALTER TABLE "public"."GoalPlan" ADD CONSTRAINT "GoalPlan_hours_check" CHECK ("hoursPerWeek" IS NULL OR "hoursPerWeek" BETWEEN 1 AND 80);
ALTER TABLE "public"."GoalPlan" ADD CONSTRAINT "GoalPlan_weeks_check" CHECK ("weeks" IS NULL OR "weeks" BETWEEN 1 AND 520);
ALTER TABLE "public"."GoalPlan" ADD CONSTRAINT "GoalPlan_phase_check" CHECK ("phase" IN ('SIZE', 'ASK', 'CONFIRM', 'STAGES', 'OUTLINE', 'LADDER', 'LINKS', 'READY'));
CREATE INDEX "GoalPlan_userId_createdAt_idx" ON "public"."GoalPlan"("userId", "createdAt");
CREATE TABLE "public"."GoalPlanCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "usd" DOUBLE PRECISION,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GoalPlanCall_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GoalPlanCall_userId_at_idx" ON "public"."GoalPlanCall"("userId", "at");
CREATE INDEX "GoalPlanCall_goalId_idx" ON "public"."GoalPlanCall"("goalId");
COMMIT;
