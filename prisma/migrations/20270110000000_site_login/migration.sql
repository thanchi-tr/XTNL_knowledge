-- site_login (2027-01-02): the site's one login (src/lib/login.ts). One row a user, made when the first password is set.
--   passwordHash   scrypt with its own salt (login.ts hashPassword); never the password
--   epoch          what every signed-in browser's cookie names; a new one signs them all out
--   phoneEpoch     what the Android app's key names; null: no key
--   tries          wrong passwords by address (hashed), for the limit; never an address or a password
-- No row: the next visit to /login sets the password. scripts/login-reset.ts removes the row when it is forgotten.
-- Row level security is on with no policy: only the app's own database role reads it, never Supabase's public API.
-- Additive only: one new table; nothing existing is changed.
-- Target: the xtnl-idea Supabase project ONLY (ref xvlkujmtdcpaoxdftgpl, never XTNL_thesis). Rehearse locally first.
-- Apply it BEFORE deploying the code: without it the site answers "The login isn't ready" and shows nothing else.
BEGIN;
CREATE TABLE "public"."SiteLogin" (
    "userId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "epoch" TEXT NOT NULL,
    "phoneEpoch" TEXT,
    "phoneAt" TIMESTAMPTZ(3),
    "tries" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SiteLogin_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "public"."SiteLogin" ADD CONSTRAINT "SiteLogin_hash_check" CHECK ("passwordHash" LIKE 'scrypt$%');
ALTER TABLE "public"."SiteLogin" ENABLE ROW LEVEL SECURITY;
COMMIT;
