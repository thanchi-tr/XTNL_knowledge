-- year_goals (2027-01-02): one main goal and two side goals a year, broken down to quarters, months and days
-- (docs/life-plan/year-goals-plan-2027-01-02.md; src/lib/year-goal.ts, year-goal-server.ts).
-- Seven new tables; nothing existing is changed. Days are life days as text, YYYY-MM-DD.
-- Row level security is on with no policy: only the app's own database role reads them, never Supabase's public API.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first.
-- Apply it BEFORE deploying the code.
BEGIN;
CREATE TABLE "public"."YearGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "slot" INTEGER NOT NULL,
    "words" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "level" TEXT NOT NULL DEFAULT '',
    "limits" TEXT NOT NULL DEFAULT '',
    "hoursPerWeek" DOUBLE PRECISION NOT NULL,
    "days" INTEGER[],
    "answers" JSONB NOT NULL DEFAULT '[]',
    "questions" JSONB,
    "phase" TEXT NOT NULL DEFAULT 'FRAME',
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "frame" JSONB,
    "quarters" JSONB,
    "fieldName" TEXT,
    "fieldId" TEXT,
    "fromDay" TEXT,
    "toDay" TEXT,
    "rev" INTEGER NOT NULL DEFAULT 1,
    "away" JSONB NOT NULL DEFAULT '[]',
    "staleAt" TIMESTAMPTZ(3),
    "rewroteDay" TEXT,
    "hurtAt" TIMESTAMPTZ(3),
    "hideWords" BOOLEAN NOT NULL DEFAULT false,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "closedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "YearGoal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "YearGoal_userId_year_idx" ON "public"."YearGoal"("userId", "year");
ALTER TABLE "public"."YearGoal" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."YearMonth" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "no" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "closes" TEXT NOT NULL,
    "fromDay" TEXT NOT NULL,
    "toDay" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "full" JSONB,
    "state" TEXT NOT NULL DEFAULT 'PLANNED',
    "tries" JSONB NOT NULL DEFAULT '[]',
    "taskTry" INTEGER NOT NULL DEFAULT 0,
    "openDay" TEXT,
    "cardIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "cardsAt" TIMESTAMPTZ(3),
    CONSTRAINT "YearMonth_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YearMonth_goalId_no_key" ON "public"."YearMonth"("goalId", "no");
ALTER TABLE "public"."YearMonth" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."YearStep" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "monthNo" INTEGER NOT NULL,
    "rev" INTEGER NOT NULL,
    "body" JSONB NOT NULL,
    "minutes" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "extra" TEXT,
    "taskTry" INTEGER NOT NULL DEFAULT 0,
    "openDay" TEXT,
    "doneDay" TEXT,
    "small" INTEGER NOT NULL DEFAULT 0,
    "said" TEXT,
    "recorded" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "YearStep_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YearStep_goalId_n_key" ON "public"."YearStep"("goalId", "n");
CREATE INDEX "YearStep_goalId_state_idx" ON "public"."YearStep"("goalId", "state");
ALTER TABLE "public"."YearStep" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."YearNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "because" TEXT NOT NULL,
    "dueDay" TEXT NOT NULL,
    "accepted" JSONB NOT NULL DEFAULT '{}',
    "sentAt" TIMESTAMPTZ(3),
    "seenAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "YearNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YearNote_goalId_level_period_rev_key" ON "public"."YearNote"("goalId", "level", "period", "rev");
CREATE INDEX "YearNote_userId_dueDay_idx" ON "public"."YearNote"("userId", "dueDay");
ALTER TABLE "public"."YearNote" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."YearWork" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "call" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "rev" INTEGER NOT NULL,
    "lease" TEXT,
    "leaseUntil" TIMESTAMPTZ(3),
    "tries" INTEGER NOT NULL DEFAULT 0,
    "misses" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMPTZ(3),
    "doneAt" TIMESTAMPTZ(3),
    "note" TEXT NOT NULL DEFAULT '',
    "error" TEXT,
    CONSTRAINT "YearWork_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "YearWork_goalId_call_period_rev_key" ON "public"."YearWork"("goalId", "call", "period", "rev");
ALTER TABLE "public"."YearWork" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."YearCall" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "call" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "tokensIn" INTEGER NOT NULL DEFAULT 0,
    "tokensOut" INTEGER NOT NULL DEFAULT 0,
    "usd" DOUBLE PRECISION NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "YearCall_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "YearCall_userId_at_idx" ON "public"."YearCall"("userId", "at");
ALTER TABLE "public"."YearCall" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "public"."PushKey" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "publicKey" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PushKey_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "public"."PushKey" ENABLE ROW LEVEL SECURITY;
-- A device whose address is dead is told so, instead of saving it again each day.
ALTER TABLE "public"."PushSubscription" ADD COLUMN "goneAt" TIMESTAMPTZ(3);
-- One goal a place a year; one put away leaves its place free.
CREATE UNIQUE INDEX "YearGoal_place_key" ON "public"."YearGoal"("userId", "year", "slot") WHERE "state" <> 'AWAY';
ALTER TABLE "public"."YearGoal" ADD CONSTRAINT "YearGoal_slot_check" CHECK ("slot" IN (0, 1, 2));
CREATE UNIQUE INDEX "YearStep_open_key" ON "public"."YearStep"("goalId") WHERE "state" = 'OPEN';
-- Nothing is sent without its why.
ALTER TABLE "public"."YearNote" ADD CONSTRAINT "YearNote_because_check" CHECK (length(btrim("because")) > 0);
ALTER TABLE "public"."PushKey" ADD CONSTRAINT "PushKey_one_check" CHECK ("id" = 1);
ALTER TABLE "public"."YearMonth" ADD CONSTRAINT "YearMonth_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "public"."YearGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."YearStep" ADD CONSTRAINT "YearStep_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "public"."YearGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."YearNote" ADD CONSTRAINT "YearNote_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "public"."YearGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."YearWork" ADD CONSTRAINT "YearWork_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "public"."YearGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
