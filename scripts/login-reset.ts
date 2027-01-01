/**
 * Forgot the site's password: run this on your own computer, in the app's folder.
 *
 *   npx tsx scripts/login-reset.ts          says what it would do
 *   npx tsx scripts/login-reset.ts --yes    removes the password and signs every browser and the Android app out
 *
 * The next visit to the site then asks for a new password, so open it straight away. Nothing else is touched.
 */
import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { PrismaClient } from "@prisma/client";

const REF = "xvlkujmtdcpaoxdftgpl";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  const userId = process.env.DEFAULT_USER_ID ?? "";
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  if (!userId || (!local && !url.includes(REF))) throw new Error("This folder's settings don't name the app's own database. Nothing was changed.");
  const prisma = new PrismaClient();
  try {
    const row = await prisma.siteLogin.findUnique({ where: { userId }, select: { createdAt: true } });
    if (!row) return console.log("No password is set. Open the site to choose one.");
    console.log(`A password was set on ${row.createdAt.toLocaleDateString("en-AU", { dateStyle: "long" })}.`);
    let go = process.argv.includes("--yes");
    if (!go && process.stdin.isTTY) {
      const ask = createInterface({ input: process.stdin, output: process.stdout });
      go = (await ask.question("Remove it and sign every device out? Type yes: ")).trim().toLowerCase() === "yes";
      ask.close();
    }
    if (!go) return console.log("Nothing was changed.");
    await prisma.siteLogin.deleteMany({ where: { userId } });
    console.log("Removed. Open the site now and choose a new password.");
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
