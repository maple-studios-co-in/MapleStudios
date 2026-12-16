import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Request } from "express";
import { z } from "zod";
import { AppError } from "../../lib/AppError.js";
import { assertPermission, type PolicyRequest } from "../access/policy.js";
import { upload } from "./assets.js";
import { addReelTrack, markStandIn } from "./reel-edit.js";
import { readReel } from "./reel.js";
import { accessContext } from "./studio.js";
import { runProgram, videoTools } from "./video-tools.js";
import type { channel as channelSchema } from "./workflow.js";

/**
 * A stand-in voice for drafts: this computer's own system voice reads each scene's narration, so a draft can be timed and
 * captioned against real speech before anyone records.
 *
 * It is not a voice-over. Every line is stored as a stand-in, a finished video that uses one cannot be attached to a post,
 * and it exists only on a Mac with CONTENT_REEL_LOCAL_VOICE set to "true" outside production. It is the maker's standard
 * system voice and imitates nobody. The text is given to the program in a file, never on its command line.
 */
export const standInVoiceEnabled = () => process.env.CONTENT_REEL_LOCAL_VOICE === "true" && process.env.NODE_ENV !== "production" && process.platform === "darwin";
const input = z.object({ sceneIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).min(1).max(20) }).strict();
const stream = (bytes: Buffer) => {
  const out = Readable.from([bytes]) as unknown as Request;
  out.get = ((name: string) => (name === "content-type" ? "audio/mp4" : name === "content-length" ? String(bytes.length) : undefined)) as Request["get"];
  return out;
};
/** Only letters, digits and plain punctuation reach the voice, so nothing in a script can act as one of its spoken commands. */
export const speakable = (text: string) => text.replace(/\[\[[\s\S]*?\]\]/g, " ").replace(/[^\p{L}\p{N}\s.,!?;:'’%&()\-–]/gu, " ").replace(/\s+/g, " ").trim();
export async function makeStandInVoice(req: PolicyRequest, projectId: string, itemId: string, channel: z.infer<typeof channelSchema>, value: unknown) {
  if (!standInVoiceEnabled()) throw AppError.conflict("The stand-in voice is not available here. Upload a recorded voice-over instead.");
  const { sceneIds } = input.parse(value), item = await readReel(req, projectId, itemId, channel, "update"), reel = item.reels?.[channel];
  await assertPermission(req, "content", "upload", accessContext(item, req.admin!.id));
  if (!reel) throw AppError.conflict("Save the storyboard first.");
  const tools = await videoTools();
  if (!tools.available) throw AppError.conflict(tools.reason);
  const made: { sceneId: string; assetId: string; durationMs: number; name: string }[] = [];
  for (const sceneId of sceneIds) {
    const n = reel.scenes.findIndex((s) => s.id === sceneId), text = speakable(reel.scenes[n]?.narration ?? "");
    if (n < 0) throw AppError.badRequest("Choose scenes from the saved storyboard.");
    if (!text) continue;
    const folder = await mkdtemp(join(tmpdir(), "maple-voice-")), words = join(folder, "words.txt"), raw = join(folder, "voice.wav"), out = join(folder, "voice.m4a");
    try {
      await writeFile(words, text);
      const said = await runProgram("/usr/bin/say", ["-v", "Samantha", "-r", "172", "-f", words, "-o", raw, "--file-format=WAVE", "--data-format=LEI16@24000"], { timeoutMs: 30000, cwd: folder, keep: 1024 });
      // The stored file is a whole second at least, which is the shortest sound an edit takes.
      const packed = said.code === 0 ? await runProgram(tools.path, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-protocol_whitelist", "file", "-f", "wav", "-i", raw, "-af", "apad=whole_dur=1.1", "-ac", "1", "-ar", "48000", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-f", "ipod", out], { timeoutMs: 30000, cwd: folder, keep: 1024 }) : said;
      if (packed.code !== 0) throw AppError.unavailable("The stand-in voice could not be made on this computer.");
      const asset = await upload(stream(await readFile(out)), projectId, itemId, async () => { await readReel(req, projectId, itemId, channel, "update"); });
      const { track } = await addReelTrack(req, projectId, itemId, channel, { assetId: asset.id, name: `Stand-in voice, scene ${n + 1}`, role: "voice", sceneId });
      await markStandIn(projectId, itemId, asset.id, req.admin!.id);
      made.push({ sceneId, assetId: asset.id, durationMs: track.durationMs, name: track.name });
    } finally { await rm(folder, { recursive: true, force: true }).catch(() => {}); }
  }
  if (!made.length) throw AppError.conflict("None of these scenes has narration to read.");
  return { voice: made };
}
