import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { connectDb, disconnectDb } from "../config/db.js";
import { importNewsletterSuppressions } from "./newsletter-suppression-import.js";

async function main() {
  const args = process.argv.slice(2);
  const file = args.find(arg => !arg.startsWith("--"));
  if (!file || args.some(arg => arg.startsWith("--") && !["--execute", "--dry-run"].includes(arg)) || (args.includes("--execute") && args.includes("--dry-run")))
    throw new Error("Usage: tsx src/scripts/backfill-newsletter-suppressions.ts /absolute/path/newsletter.json [--dry-run|--execute]");
  const source = JSON.parse(await readFile(resolve(file), "utf8"));
  await connectDb();
  try { process.stdout.write(JSON.stringify(await importNewsletterSuppressions(source, args.includes("--execute")), null, 2) + "\n"); }
  finally { await disconnectDb(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Backfill failed."); process.exitCode = 1; });
