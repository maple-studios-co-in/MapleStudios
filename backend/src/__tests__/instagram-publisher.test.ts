import { afterEach, describe, expect, it, vi } from "vitest";
import { instagramPublisher } from "../lib/social/instagram.js";
import { setSocialHttp, type PublisherAccount, type PublisherPost } from "../lib/social/types.js";
const account: PublisherAccount = { platform: "instagram", externalId: "ig1", handle: "maple", accessToken: "test-token", meta: { igUserId: "ig1" } };
const image = "https://cdn.example.test/photo.jpg", video = "https://cdn.example.test/clip.mp4";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
interface Call { path: string; method: string; body: Record<string, unknown> }
function provider(override?: (call: Call) => Response | undefined) {
  const calls: Call[] = [];
  let containers = 0;
  setSocialHttp(async (url, init) => {
    const call = { path: new URL(url).pathname.split("/").slice(2).join("/"), method: init?.method ?? "GET", body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> };
    calls.push(call);
    const response = override?.(call);
    if (response) return response;
    if (call.path === "ig1/media") return json({ id: `c${++containers}` });
    if (call.path === "ig1/media_publish") return json({ id: "m1" });
    if (call.path === "m1") return json({ permalink: "https://www.instagram.com/p/test/" });
    if (/^c\d+$/.test(call.path)) return json({ status_code: "FINISHED" });
    throw new Error(`Unexpected provider request ${call.path}`);
  });
  return calls;
}
const publishCalls = (calls: Call[]) => calls.filter(c => c.path === "ig1/media_publish");
afterEach(() => { setSocialHttp(null); vi.useRealTimers(); });
describe("Instagram format publishing", () => {
  it("keeps legacy first-image behavior when format is omitted", async () => {
    const calls = provider();
    await instagramPublisher.publish(account, { text: "Caption", mediaUrls: [image, image] });
    expect(calls.map(c => c.path)).toEqual(["ig1/media", "ig1/media_publish", "m1"]);
    expect(calls[0]?.body).toEqual({ image_url: image, caption: "Caption" });
  });
  it("waits for an explicit image container before publishing", async () => {
    const calls = provider();
    await instagramPublisher.publish(account, { text: "Caption", format: "image", mediaUrls: [image] });
    expect(calls.map(c => c.path)).toEqual(["ig1/media", "c1", "ig1/media_publish", "m1"]);
  });
  it("publishes reels only after asynchronous processing finishes", async () => {
    vi.useFakeTimers();
    let checks = 0;
    const calls = provider(c => c.path === "c1" ? json({ status_code: ++checks === 1 ? "IN_PROGRESS" : "FINISHED" }) : undefined);
    const result = instagramPublisher.publish(account, { text: "Reel", format: "reel", mediaUrls: [video], mediaTypes: ["video"] });
    await vi.advanceTimersByTimeAsync(0);
    expect(publishCalls(calls)).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await result).toEqual({ externalId: "m1", url: "https://www.instagram.com/p/test/" });
    expect(calls[0]?.body).toEqual({ media_type: "REELS", video_url: video, caption: "Reel" });
  });
  it.each(["image", "video"] as const)("publishes %s stories without unsupported captions", async type => {
    const calls = provider();
    await instagramPublisher.publish(account, { text: "Internal caption", format: "story", mediaUrls: [type === "image" ? image : video], mediaTypes: [type] });
    expect(calls[0]?.body).toEqual({ media_type: "STORIES", [type === "image" ? "image_url" : "video_url"]: type === "image" ? image : video });
    expect(publishCalls(calls)).toHaveLength(1);
  });
  it("creates ordered mixed carousel children and publishes only the parent", async () => {
    const calls = provider();
    await instagramPublisher.publish(account, { text: "Carousel", format: "carousel", mediaUrls: [image, video], mediaTypes: ["image", "video"] });
    expect(calls.filter(c => c.path === "ig1/media").map(c => c.body)).toEqual([
      { image_url: image, is_carousel_item: true },
      { media_type: "VIDEO", video_url: video, is_carousel_item: true },
      { media_type: "CAROUSEL", children: ["c1", "c2"], caption: "Carousel" },
    ]);
    expect(publishCalls(calls).map(c => c.body)).toEqual([{ creation_id: "c3" }]);
    expect(calls.findIndex(c => c.path === "c2")).toBeLessThan(calls.findIndex(c => c.body.media_type === "CAROUSEL"));
  });
  it("accepts the documented twenty-item carousel maximum", async () => {
    const calls = provider();
    await instagramPublisher.publish(account, { text: "Twenty", format: "carousel", mediaUrls: Array.from({ length: 20 }, () => image) });
    expect(calls.filter(c => c.path === "ig1/media")).toHaveLength(21);
  });
  it.each([
    { format: "carousel", mediaUrls: [image] },
    { format: "carousel", mediaUrls: Array.from({ length: 21 }, () => image) },
    { format: "image", mediaUrls: [image, image] },
    { format: "reel", mediaUrls: [video], mediaTypes: ["image"] },
    { format: "story", mediaUrls: [image, image] },
    { format: "carousel", mediaUrls: [image, video], mediaTypes: ["image"] },
  ] as Partial<PublisherPost>[])("rejects malformed format input before API requests: %j", async input => {
    const calls = provider();
    await expect(instagramPublisher.publish(account, { text: "Caption", mediaUrls: [], ...input })).rejects.toMatchObject({ kind: "invalid" });
    expect(calls).toHaveLength(0);
  });
  it.each(["ERROR", "EXPIRED", "UNKNOWN"])("never publishes a container with %s status", async status_code => {
    const calls = provider(c => c.path === "c1" ? json({ status_code, status: "provider details" }) : undefined);
    await expect(instagramPublisher.publish(account, { text: "Caption", format: "reel", mediaUrls: [video] })).rejects.toMatchObject({ kind: "rejected" });
    expect(publishCalls(calls)).toHaveLength(0);
  });
  it("stops polling after five unfinished checks without publishing", async () => {
    vi.useFakeTimers();
    const calls = provider(c => c.path === "c1" ? json({ status_code: "IN_PROGRESS" }) : undefined);
    const result = instagramPublisher.publish(account, { text: "Caption", format: "reel", mediaUrls: [video] }).catch(error => error);
    await vi.runAllTimersAsync();
    expect(await result).toMatchObject({ kind: "rejected" });
    expect(calls.filter(c => c.path === "c1")).toHaveLength(5);
    expect(publishCalls(calls)).toHaveLength(0);
  });
  it.each([10, 190, 200])("marks permission/token code %s for reconnect", async code => {
    provider(() => json({ error: { code, message: "Permission or token invalid" } }, 400));
    await expect(instagramPublisher.publish(account, { text: "Caption", mediaUrls: [image] })).rejects.toMatchObject({ kind: "reconnect" });
  });
  it("awaits a durable checkpoint before dispatching publish", async () => {
    const calls = provider();
    let checkpoint: string | undefined;
    await instagramPublisher.publish(account, { text: "Caption", format: "image", mediaUrls: [image], onPublishAttempt: async id => {
      expect(publishCalls(calls)).toHaveLength(0);
      await Promise.resolve();
      checkpoint = id;
    } });
    expect(checkpoint).toBe("c1");
    expect(publishCalls(calls)).toHaveLength(1);
  });
  it("does not dispatch when saving the checkpoint fails", async () => {
    const calls = provider();
    await expect(instagramPublisher.publish(account, { text: "Caption", mediaUrls: [image], onPublishAttempt: async () => { throw new Error("Database unavailable"); } })).rejects.toThrow("Database unavailable");
    expect(publishCalls(calls)).toHaveLength(0);
  });
  it.each(["network", "server", "missing-id", "timeout", "transient"])("marks %s publish outcome uncertain and never repeats it", async scenario => {
    const calls = provider(c => {
      if (c.path !== "ig1/media_publish") return;
      if (scenario === "network") throw new Error("Connection lost");
      if (scenario === "timeout") return json({}, 408);
      if (scenario === "transient") return json({ error: { code: 2, message: "Service unavailable" } }, 400);
      return scenario === "server" ? json({ error: { message: "Server failure" } }, 503) : json({});
    });
    await expect(instagramPublisher.publish(account, { text: "Caption", mediaUrls: [image] })).rejects.toMatchObject({ kind: "uncertain" });
    expect(publishCalls(calls)).toHaveLength(1);
  });
  it("does not republish a container already marked published", async () => {
    const calls = provider(c => c.path === "c1" ? json({ status_code: "PUBLISHED" }) : undefined);
    await expect(instagramPublisher.publish(account, { text: "Caption", format: "image", mediaUrls: [image] })).rejects.toMatchObject({ kind: "uncertain" });
    expect(publishCalls(calls)).toHaveLength(0);
  });
  it("keeps a confirmed publication successful when permalink lookup fails", async () => {
    provider(c => c.path === "m1" ? json({ error: { code: 190 } }, 400) : undefined);
    expect(await instagramPublisher.publish(account, { text: "Caption", mediaUrls: [image] })).toEqual({ externalId: "m1", url: undefined });
  });
});
