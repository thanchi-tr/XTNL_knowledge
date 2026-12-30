-- place_kinds (2026-12-31): what sort of place a visit was, its tags, favourites, and when it was edited (src/lib/places.ts).
--   LocationCheckin.kind        'restaurant', 'scenery' or 'other'; null on a visit saved before this (places.ts kindOf
--                               reads those from their ratings)
--   LocationCheckin.tags        up to 8 short tags, each as the user typed it
--   LocationCheckin.favourite   the place is a favourite: set on every visit to it at once
--   LocationCheckin.editedAt    when Edit last changed the visit; a check-in sent again never writes over an edit
--   view, calm, access, worth   a scenery's own ratings, each 1..5 stars, or null: "Not rated"
-- Named CHECKs: LocationCheckin_kind_check, LocationCheckin_tags_check, LocationCheckin_view_check,
-- LocationCheckin_calm_check, LocationCheckin_access_check, LocationCheckin_worth_check.
-- A record, never a reward: nothing here pays, and nothing in the economy reads it.
-- Additive only: new columns with their checks; no visit already there is changed.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first.
-- Apply it BEFORE deploying the code that reads the columns: without them Places says it needs a database update.
-- Prisma 6 cannot declare the CHECKs or "tags" NOT NULL; a `migrate diff` proposal to drop them must be deleted.
BEGIN;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "kind" TEXT;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "favourite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "view" SMALLINT;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "calm" SMALLINT;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "access" SMALLINT;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "worth" SMALLINT;
ALTER TABLE "public"."LocationCheckin" ADD COLUMN "editedAt" TIMESTAMPTZ(3);
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_kind_check" CHECK ("kind" IS NULL OR "kind" IN ('restaurant', 'scenery', 'other'));
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_tags_check" CHECK (cardinality("tags") <= 8);
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_view_check" CHECK ("view" IS NULL OR "view" BETWEEN 1 AND 5);
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_calm_check" CHECK ("calm" IS NULL OR "calm" BETWEEN 1 AND 5);
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_access_check" CHECK ("access" IS NULL OR "access" BETWEEN 1 AND 5);
ALTER TABLE "public"."LocationCheckin" ADD CONSTRAINT "LocationCheckin_worth_check" CHECK ("worth" IS NULL OR "worth" BETWEEN 1 AND 5);
COMMIT;
