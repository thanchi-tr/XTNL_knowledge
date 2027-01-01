/**
 * The shell's one data read, as an async Server Component. The root layout
 * passes it into AppShell as a prop, wrapped in <Suspense fallback={null}>:
 *
 *   <AppShell dataSlot={<Suspense fallback={null}><ShellDataSlot/></Suspense>}>
 *
 * so the layout itself never awaits uncached data (every loading.tsx shows on
 * navigation) and the chrome paints at once, filling in its counts when this
 * resolves. Fails to null: a badge must never take a page down.
 */
import { creditsOn } from "@/lib/credits";
import { todayKey } from "@/lib/life-day";
import { loadShellData } from "@/lib/shell-data";
import { getCurrentUserId } from "@/lib/user";
import { yearStands } from "@/lib/year-goal-stands";
import { ShellDataBridge } from "./ShellDataBridge";

async function load() {
  // The build makes the "not found" page once, for everyone: none of the user's words may be in it.
  if (process.env.NEXT_PHASE === "phase-production-build") return null;
  try {
    const [data, year] = await Promise.all([loadShellData(getCurrentUserId()), yearStands(getCurrentUserId())]);
    return data && { ...data, mall: creditsOn(todayKey()), year };
  } catch {
    return null;
  }
}

export async function ShellDataSlot() {
  const data = await load();
  return <ShellDataBridge data={data} />;
}
