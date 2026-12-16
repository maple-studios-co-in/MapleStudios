import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

/**
 * A local preview of the reel team on a throwaway database, with the Blue Tokai example loaded.
 *
 *   npx tsx src/scripts/reel-preview.ts <folder for the login file> [--reset]
 *
 * It is for a developer's own computer and refuses to be anything else: it sets its own environment, uses the database
 * `maple_reel_preview` on this computer, listens for the local site only, and removes every provider key from its own
 * process before anything loads, so no paid call is possible. The thinking is done by a local model (Ollama), the voice
 * by this computer and the clips by the stand-in provider. The sign-in is made up on each reset and written to the folder
 * given, never printed.
 */
const folder = process.argv[2];
if (!folder || folder.startsWith("--")) throw new Error("Give a folder for the login file.");
if (process.env.NODE_ENV === "production") throw new Error("The reel preview never runs in production.");
for (const name of Object.keys(process.env)) if (/(_API_KEY|_SECRET|_TOKEN|_CLIENT_ID|^R2_|^CONTENT_R2)/.test(name)) delete process.env[name];
// The same made-up signing keys across restarts, so a session and a stored connection survive one. They sit beside the login file.
const keyFile = folder + "/reel-preview-keys.json";
const keys = await readFile(keyFile, "utf8").then((t) => JSON.parse(t) as { jwt: string; seal: string }).catch(async () => { const made = { jwt: randomBytes(32).toString("hex"), seal: randomBytes(32).toString("hex") }; await writeFile(keyFile, JSON.stringify(made), { mode: 0o600 }); return made; });
Object.assign(process.env, {
  NODE_ENV: "development", PORT: process.env.PORT ?? "4006", LOG_LEVEL: "warn", MONGODB_URI: "mongodb://127.0.0.1:27017", MONGODB_DB: "maple_reel_preview",
  JWT_SECRET: keys.jwt, APP_ENCRYPTION_KEY: keys.seal, CORS_ORIGINS: "http://localhost:3006,http://127.0.0.1:3006", PUBLIC_BASE_URL: "http://localhost:3006",
  SCHEDULER_ENABLED: "true", SCHEDULER_INTERVAL_MS: "5000", CONTENT_WORKSPACE_ENABLED: "true", CONTENT_REEL_DIRECTOR_ENABLED: "true", CONTENT_REEL_LOCAL_AI: "true", CONTENT_REEL_LOCAL_VOICE: "true", CONTENT_REEL_LOCAL_VIDEO: "true", CONTENT_VIDEO_CLIPS_ENABLED: "true",
});
const { connectDb } = await import("../config/db.js");
const { createApp } = await import("../app.js");
const { startScheduler } = await import("../lib/scheduler.js");
const { db, items } = await import("../modules/content/storage.js");
const { marketingProject, settings } = await import("../modules/content/automation.js");
await connectDb();
if (db().databaseName !== "maple_reel_preview") throw new Error("The reel preview uses its own database only.");
if (process.argv.includes("--reset") || !(await items().countDocuments({}))) {
  await db().dropDatabase();
  const { AdminUser, hashPassword } = await import("../modules/auth/admin.model.js");
  const { Project } = await import("../modules/business/business.model.js");
  const { createItem } = await import("../modules/content/workflow.js");
  const { saveCreativeSettings } = await import("../modules/content/creative-settings.js");
  const fixture = JSON.parse(await readFile(new URL("../../../docs/platform/reels/blue-tokai-fixture.json", import.meta.url), "utf8")) as { profile: Record<string, any>; look: { background: string; foreground: string; accent: string }; item: { title: string; brief: string; campaign: string; audience: string; variants: { channel: "instagram"; script: string; intendedAt: string; sourceUrl: string }[] } };
  const password = randomBytes(18).toString("base64url");
  const owner = await AdminUser.create({ name: "Preview Owner", email: "owner@reel-preview.test", role: "owner", passwordHash: await hashPassword(password) });
  await Project.create([{ _id: marketingProject, title: "Blue Tokai (reel preview)", kind: "internal", status: "active" }]);
  await settings().insertOne({ _id: marketingProject, revision: 1, enabled: true, provider: "anthropic", time: "23:59", count: 1, monthlyUsd: 5, managerId: String(owner._id), brief: "Local preview.", generation: { perRunUsd: 2, dailyUsd: 3 } } as never);
  const req = { admin: { id: String(owner._id), email: owner.email, role: "owner" as const, tokenVersion: 0 } };
  const style = { id: "blue-morning", name: "Blue morning", markdown: "A home brewing guide for first-time coffee makers. Use the brand palette with clear, legible type.", active: true, tokens: { ...fixture.look, font: "sans", footer: "Blue Tokai" }, examples: [], revision: 1 };
  await db().collection("content_studio_style_versions").insertOne({ _id: "blue-morning:1" as never, styleId: style.id, revision: 1, profile: style, createdAt: new Date().toISOString(), createdBy: String(owner._id) });
  await db().collection("content_studio_styles").insertOne({ ...style, _id: "blue-morning" as never, versionId: "blue-morning:1" });
  await saveCreativeSettings(req, marketingProject, { revision: 0, profile: fixture.profile });
  const v = fixture.item.variants[0]!;
  const item = createItem(marketingProject, { title: fixture.item.title, brief: fixture.item.brief, campaign: fixture.item.campaign, audience: fixture.item.audience, format: "reel", channels: [v.channel] }, String(owner._id));
  Object.assign(item.variants[0]!, { script: v.script, intendedAt: v.intendedAt, sourceUrl: v.sourceUrl });
  await items().insertOne(item);
  await writeFile(folder + "/reel-preview-login.txt", `${owner.email}\n${password}\n`, { mode: 0o600 });
  console.log("The Blue Tokai example was loaded. The sign-in is in reel-preview-login.txt in the folder you gave.");
}
const port = Number(process.env.PORT);
createApp().listen(port, "127.0.0.1", () => { console.log(`Reel preview API on http://127.0.0.1:${port}`); startScheduler(); });
