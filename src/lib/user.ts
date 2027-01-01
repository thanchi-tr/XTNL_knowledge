/**
 * This is a single-tenant personal instance: one login (src/lib/login.ts)
 * stands in front of everything (src/proxy.ts), and "the current user" is a
 * fixed env var rather than something derived per-request. `UnlockedSkill.userId` exists for forward-compatibility with
 * multi-user later, not because this app has multiple users today.
 */
export function getCurrentUserId(): string {
  const userId = process.env.DEFAULT_USER_ID;
  if (!userId) {
    throw new Error("DEFAULT_USER_ID is not set");
  }
  return userId;
}
