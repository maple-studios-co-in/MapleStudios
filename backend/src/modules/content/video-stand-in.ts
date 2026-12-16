import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProgram, videoTools } from "./video-tools.js";
import { VideoProviderError, videoProviders, type VideoProvider } from "./video-provider.js";

/**
 * A video provider that is not one. It moves slowly over the picture a clip was asked to open on, with the server's own
 * video tool, so that the whole path of a clip (the estimate, the confirmation, the run, the take, the choice, the edit)
 * can be built and tested without sending anything anywhere or spending anything.
 *
 * What it makes is marked as a stand-in wherever it is shown, and a finished video that uses it cannot be attached to a
 * post. It exists only when CONTENT_REEL_LOCAL_VIDEO is "true" outside production.
 */
export const standInVideoEnabled = () => process.env.CONTENT_REEL_LOCAL_VIDEO === "true" && process.env.NODE_ENV !== "production";
const off = () => new VideoProviderError("unsent", "The stand-in for a video provider is switched off.");
const finished = new Map<string, Buffer>();
export const standInVideo: VideoProvider = {
  id: "stand-in", name: "Stand-in clips (this computer)", model: "stand-in", standIn: true, account: "no account: nothing is sent and nothing is charged",
  limitsNote: "These clips are a slow move over the scene's picture, made on this computer to test the steps. They are not generated video and cannot be attached to a post.",
  limits: { minSeconds: 3, maxSeconds: 15, images: 6, characterImages: 3, resolution: "720p", aspect: "9:16", extends: false, exactFirstFrame: true, imageBytes: 14 * 1024 * 1024, promptBytes: 12000 },
  rates: { readOn: "2026-12-16", source: "https://maplestudios.ai", outputPerMillionUsd: 0, inputPerMillionUsd: 0, outputTokensPerSecond: 0, inputTokensPerImage: 0, perSecondUsd: 0 },
  validate: async () => (standInVideoEnabled() ? { ok: true, modelListed: true } : { ok: false, reason: "refused", message: "The stand-in is switched off." }),
  estimateMicros: () => 0,
  costMicros: () => 0,
  async start(_key, request, accepted) {
    if (!standInVideoEnabled()) throw off();
    const picture = request.images.at(-1), tools = await videoTools();
    if (!picture) throw new VideoProviderError("unsent", "The stand-in needs the scene's picture. Add one first.");
    if (!tools.available || !tools.motion) throw new VideoProviderError("unsent", "The video tool on this computer cannot make a stand-in clip.");
    const folder = await mkdtemp(join(tmpdir(), "maple-stand-in-")), from = join(folder, "in"), to = join(folder, "out.mp4"), frames = request.seconds * 30;
    try {
      await writeFile(from, picture.bytes);
      const reader = { "image/png": "png_pipe", "image/jpeg": "jpeg_pipe", "image/webp": "webp_pipe" }[picture.mime];
      const back = /\b(?:back from|pulls? (?:out|back))\b/i.test(request.prompt), zoom = back ? `1.12-0.12*on/${frames}` : `1+0.12*on/${frames}`;
      const r = await runProgram(tools.path, ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-protocol_whitelist", "file", "-f", reader, "-i", from, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex",
        `[0:v]scale=1440:2560:force_original_aspect_ratio=increase,crop=1440:2560,setsar=1,zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=30,format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a", "-t", String(request.seconds), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-c:a", "aac", "-movflags", "+faststart", "-f", "mp4", to], { timeoutMs: 120000, cwd: folder, lowPriority: true, keep: 2048 });
      if (r.code !== 0) throw new VideoProviderError("failed", "The stand-in clip could not be made.");
      const id = randomUUID(), bytes = await readFile(to);
      finished.set(id, bytes);
      if (finished.size > 20) finished.delete(finished.keys().next().value!);
      accepted?.(id);
      return { interactionId: id, file: { kind: "inline", bytes }, usage: { outputTokens: 0, inputTokens: 0 } };
    } finally { await rm(folder, { recursive: true, force: true }).catch(() => {}); }
  },
  async read(_key, interactionId) {
    const bytes = finished.get(interactionId);
    if (!bytes) throw new VideoProviderError("failed", "The stand-in no longer holds this clip.", { interactionId });
    return { state: "done", result: { interactionId, file: { kind: "inline", bytes } } };
  },
  async fetch(_key, file, limit) {
    if (file.kind !== "inline" || file.bytes.length > limit) throw new VideoProviderError("failed", "The stand-in clip is larger than Maple stores for one clip.");
    return file.bytes;
  },
};
/** Offers the stand-in beside the real providers. Called once when the reel team's routes are loaded; it does nothing unless switched on. */
export function offerStandInVideo() { if (standInVideoEnabled()) videoProviders[standInVideo.id] = standInVideo; }
