import { http, readBody, snippet, PublishError, type Publisher, type PublisherPost } from "./types.js";

/** Official Meta media endpoint examples, verified 2026-12-02. */
export const META_GRAPH_VERSION = "v27.0";
export const INSTAGRAM_CAROUSEL_MAX_ITEMS = 20;
export const META_API = {
  dialog: `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`,
  graph: `https://graph.facebook.com/${META_GRAPH_VERSION}`,
  scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"],
} as const;

type Json = Record<string, unknown>;

async function graph(method: "GET" | "POST", url: string, token: string, payload?: Json, publishing = false): Promise<Json> {
  let res: Response;
  try {
    res = await http(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(payload ? { "content-type": "application/json" } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
  } catch {
    throw new PublishError(publishing ? "uncertain" : "rejected", publishing
      ? "Instagram publish response was lost. Check the account before trying again to avoid a duplicate."
      : "Instagram could not be reached. No publish request was sent.");
  }
  const body = await readBody(res);
  const err = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  // A server/proxy error after dispatch cannot prove whether Meta published it.
  if (publishing && (res.status >= 500 || res.status === 408 || err?.code === 1 || err?.code === 2)) {
    throw new PublishError("uncertain", "Instagram could not confirm publication. Check the account before trying again to avoid a duplicate.");
  }
  if (res.status === 401 || err?.code === 190) {
    throw new PublishError("reconnect", "Instagram rejected the access token — reconnect the account.");
  }
  if (res.status === 403 || err?.code === 10 || (typeof err?.code === "number" && err.code >= 200 && err.code <= 299)) {
    throw new PublishError("reconnect", "Instagram publishing permission is missing — check account permissions and reconnect.");
  }
  if (!res.ok || err) {
    const why = typeof err?.message === "string" ? err.message : snippet(body);
    throw new PublishError("rejected", `Instagram ${res.status}: ${why}`);
  }
  return body && typeof body === "object" ? (body as Json) : {};
}

const idOf = (body: Json): string | undefined => typeof body.id === "string" && body.id ? body.id : undefined;

function validate(post: PublisherPost) {
  if (!post.mediaUrls[0]) throw new PublishError("invalid", "Instagram needs media — add a media URL to this post.");
  if (!post.format) return; // Backward compatibility for the original single-image publisher.
  if (!["image", "reel", "carousel", "story"].includes(post.format)) throw new PublishError("invalid", "Unsupported Instagram format.");
  if (post.format === "carousel") {
    if (post.mediaUrls.length < 2 || post.mediaUrls.length > INSTAGRAM_CAROUSEL_MAX_ITEMS) {
      throw new PublishError("invalid", `Instagram carousels need 2–${INSTAGRAM_CAROUSEL_MAX_ITEMS} media items.`);
    }
  } else if (post.mediaUrls.length !== 1) {
    throw new PublishError("invalid", "Instagram images, reels and stories need exactly one media item.");
  }
  if (post.mediaUrls.some(url => !url.trim())) throw new PublishError("invalid", "Every Instagram media item needs a URL.");
  if (post.mediaTypes && (post.mediaTypes.length !== post.mediaUrls.length || post.mediaTypes.some(type => type !== "image" && type !== "video"))) {
    throw new PublishError("invalid", "Instagram media types must match the media items.");
  }
  if ((post.format === "reel" && post.mediaTypes?.[0] === "image") || (post.format === "image" && post.mediaTypes?.[0] === "video")) {
    throw new PublishError("invalid", "Instagram reels need a video and image posts need an image.");
  }
}

/** Meta recommends one status check per minute, for no more than five minutes. */
async function waitUntilReady(ids: string[], token: string): Promise<void> {
  let pending = ids;
  for (let attempt = 0; attempt < 5; attempt++) {
    const unfinished: string[] = [];
    for (const id of pending) {
      const state = await graph("GET", `${META_API.graph}/${id}?fields=status_code,status`, token);
      if (state.status_code === "FINISHED") continue;
      if (state.status_code === "PUBLISHED") {
        throw new PublishError("uncertain", "Instagram reports this container already published. Review the account before retrying.");
      }
      if (state.status_code !== "IN_PROGRESS") {
        throw new PublishError("rejected", `Instagram media processing failed (${String(state.status_code ?? "unknown")}): ${snippet(state.status)}`);
      }
      unfinished.push(id);
    }
    if (!unfinished.length) return;
    pending = unfinished;
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 60_000));
  }
  throw new PublishError("rejected", "Instagram media is still processing after five checks. No publish request was sent.");
}

export const instagramPublisher: Publisher = {
  async publish(account, post) {
    const igUserId = account.meta.igUserId;
    if (!igUserId) throw new PublishError("reconnect", "This Instagram connection has no business account id — reconnect it.");
    validate(post);
    const create = async (payload: Json) => {
      const body = await graph("POST", `${META_API.graph}/${igUserId}/media`, account.accessToken, payload);
      const id = idOf(body);
      if (!id) throw new PublishError("rejected", "Instagram did not return a media container id.");
      return id;
    };
    let creationId: string;
    if (post.format === "carousel") {
      const children: string[] = [];
      for (const [index, url] of post.mediaUrls.entries()) {
        children.push(await create(post.mediaTypes?.[index] === "video"
          ? { media_type: "VIDEO", video_url: url, is_carousel_item: true }
          : { image_url: url, is_carousel_item: true }));
      }
      await waitUntilReady(children, account.accessToken);
      creationId = await create({ media_type: "CAROUSEL", children, caption: post.text });
    } else if (post.format === "reel") {
      creationId = await create({ media_type: "REELS", video_url: post.mediaUrls[0], caption: post.text });
    } else if (post.format === "story") {
      creationId = await create({ media_type: "STORIES", [post.mediaTypes?.[0] === "video" ? "video_url" : "image_url"]: post.mediaUrls[0] });
    } else {
      creationId = await create({ image_url: post.mediaUrls[0], caption: post.text });
    }
    if (post.format) await waitUntilReady([creationId], account.accessToken);
    // The caller durably marks dispatch before any irreversible request. If it
    // fails, do not publish. An interrupted caller must reconcile, not retry.
    await post.onPublishAttempt?.(creationId);
    const published = await graph("POST", `${META_API.graph}/${igUserId}/media_publish`, account.accessToken, { creation_id: creationId }, true);
    const mediaId = idOf(published);
    if (!mediaId) throw new PublishError("uncertain", "Instagram did not return a media id. Check the account before trying again to avoid a duplicate.");
    // A cosmetic permalink failure must not turn an already-live post into a retry.
    const url = await graph("GET", `${META_API.graph}/${mediaId}?fields=permalink`, account.accessToken)
      .then(b => typeof b.permalink === "string" ? b.permalink : undefined)
      .catch(() => undefined);
    return { externalId: mediaId, url };
  },
};
