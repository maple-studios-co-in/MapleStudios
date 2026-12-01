import { connectDb, disconnectDb } from "../config/db.js";
import { migrateMemberships } from "../modules/business/migrate-memberships.js";
async function main() {
  await connectDb();
  try {
    const result = await migrateMemberships(process.argv.includes("--apply"));
    process.stdout.write(JSON.stringify(result) + "\n");
  } finally {
    await disconnectDb();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
