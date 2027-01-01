// Starts `next dev` on port 3100 against the local Docker rehearsal database only
// (container xtnl-rehearsal, see PROGRESS.md). Process env beats .env in both
// Next and Prisma, so Supabase is never reached. The Gemini key is blanked so
// the lexical fallback is what gets exercised. M5 (m5-refit.md F14): the
// rehearsal is launched as of XTNL_LIFE_LAUNCH_DAY (default 2026-09-21, a
// Monday, so a judgeable week exists) and may judge weeks on read
// (XTNL_LIFE_JUDGE=1); a production build ignores both. Page loads judge
// nothing until the launch has been applied to this database once:
//   DATABASE_URL=<LOCAL> DIRECT_URL=<LOCAL> XTNL_LIFE_LAUNCH_DAY=2026-09-21 //     npx tsx scripts/life-launch.ts            (dry run), then  --apply
// Set XTNL_LIFE_LAUNCH_DAY= (empty) in the shell to rehearse the not-launched state.
// M2 (blueprint P20): Duty is rehearsed as of XTNL_DUTY_LAUNCH_DAY (default 2026-09-28, the Monday after the life
// launch default), for the visual pass on seeded state; dutyLaunchDay honours it here because DATABASE_URL is the
// mirror. Settlement and the early settle switch on once the cursor is set on this database:
//   DATABASE_URL=<LOCAL> DIRECT_URL=<LOCAL> XTNL_LIFE_LAUNCH_DAY=2026-09-21 XTNL_DUTY_LAUNCH_DAY=2026-09-28 //     npx tsx scripts/duty-launch.ts --deploy=2026-09-28
// (dry run), then --apply. Set XTNL_DUTY_LAUNCH_DAY= (empty) in the shell to rehearse Duty inert.
// Blueprint P14: set XTNL_ROADMAP_GOALS_LIVE=1 in the shell to see the roadmap's Start button on this server
// (roadmap-types roadmapGoalsLive; ROADMAP_GOALS_LIVE stays false in code). scripts/roadmap-rehearse.ts runs the
// Start path end to end against this same database.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// XTNL_LOCAL_DB names another database in the same container (a throwaway copy of the mirror).
const LOCAL = `postgresql://postgres:rehearsal@localhost:55432/${process.env.XTNL_LOCAL_DB ?? "postgres"}`;
const child = spawn("npx", ["next", "dev", "-p", "3100"], {
  cwd: root,
  env: {
    ...process.env,
    DATABASE_URL: LOCAL,
    DIRECT_URL: LOCAL,
    // XTNL_STUB=1: the year's goals are answered by scripts/_year-stub.ts on this computer, never by Google.
    ...(process.env.XTNL_STUB ? { GEMINI_API_KEY: "stub", GOOGLE_GEMINI_BASE_URL: "http://127.0.0.1:3199" } : { GEMINI_API_KEY: "" }),
    XTNL_LIFE_JUDGE: "1",
    XTNL_LIFE_LAUNCH_DAY: process.env.XTNL_LIFE_LAUNCH_DAY ?? "2026-09-21",
    XTNL_DUTY_LAUNCH_DAY: process.env.XTNL_DUTY_LAUNCH_DAY ?? "2026-09-28",
  },
  stdio: "inherit",
  shell: true,
});
child.on("exit", (code) => process.exit(code ?? 0));
