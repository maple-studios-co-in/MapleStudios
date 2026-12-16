import { z } from "zod";
import { AppError } from "../../lib/AppError.js";

export const id = z.string().regex(/^[a-f0-9]{24}$/);
export const channel = z.enum(["instagram", "facebook", "linkedin", "x"]);
type Channel = z.infer<typeof channel>;
export const revision = z.number().int().nonnegative().safe();
const short = z.string().trim().max(240);
const instant = z
  .string()
  .datetime({ offset: true })
  .transform((s) => new Date(s).toISOString())
  .nullable();
export const https = z
  .string()
  .max(2048)
  .url()
  .refine((s) => {
    const u = new URL(s);
    return u.protocol === "https:" && !u.username && !u.password;
  }, "Use an HTTPS URL without credentials.");
const unique = (ids: string[]) => new Set(ids).size === ids.length;
export const shared = z
  .object({
    title: short.min(1),
    brief: z.string().trim().max(6000).optional(),
    campaign: short.optional(),
    audience: short.optional(),
    format: short.optional(),
    deadline: instant.optional(),
    ownerId: id.nullable().optional(),
    contributorIds: z.array(id).max(100).refine(unique).optional(),
  })
  .strict();
export const createInput = shared.extend({
  channels: z.array(channel).max(4).refine(unique).optional(),
});
export const variantInput = z
  .object({
    revision,
    variantRevision: revision,
    caption: z.string().max(6000).optional(),
    script: z.string().max(20000).optional(),
    assets: z.array(id).max(10).refine(unique).optional(),
    intendedAt: instant.optional(),
    sourceUrl: z.union([z.literal(""), https]).optional(),
    status: z.enum(["idea", "ready", "in_production"]).optional(),
  })
  .strict();
export const actionInput = z
  .object({
    revision,
    variantRevision: revision,
    reason: z.string().trim().min(1).max(1000).optional(),
    publishedUrl: https.optional(),
  })
  .strict();
export type Asset = { id: string; size: number; mime: string; sha256: string };
type Working = {
  channel: Channel;
  caption: string;
  script: string;
  assets: Asset[];
  intendedAt: string | null;
  sourceUrl: string;
};
type Snapshot = Working & {
  title: string;
  brief: string;
  campaign: string;
  audience: string;
  format: string;
  version: number;
  briefRevision: number;
  submittedAt: string;
  submittedBy: string;
};
type Publication = {
  channel: Channel;
  snapshot: Snapshot;
  approvedBy: string;
  publishedAt: string;
  publishedBy: string;
  publishedUrl: string;
};
type Status =
  | "idea"
  | "ready"
  | "in_production"
  | "in_review"
  | "changes_requested"
  | "approved"
  | "published";
export type Variant = Working & {
  revision: number;
  status: Status;
  snapshot: Snapshot | null;
  approvedBy: string | null;
  publications: Publication[];
};
const now = () => new Date().toISOString();
type Event = {
  action: string;
  actor: string;
  at: string;
  channel?: string;
  reason?: string;
  snapshot?: Snapshot;
  version?: number;
};
export function newVariant(channel: Channel): Variant {
  return {
    channel,
    caption: "",
    script: "",
    assets: [],
    intendedAt: null,
    sourceUrl: "",
    revision: 0,
    status: "idea",
    snapshot: null,
    approvedBy: null,
    publications: [],
  };
}
export function createItem(
  projectId: string,
  input: z.infer<typeof createInput>,
  actor: string,
) {
  const {
    channels = [],
    title,
    brief = "",
    campaign = "",
    audience = "",
    format = "",
    deadline = null,
    ownerId = null,
    contributorIds = [],
  } = input;
  return {
    projectId,
    title,
    brief,
    campaign,
    audience,
    format,
    deadline,
    ownerId,
    contributorIds,
    revision: 0,
    briefRevision: 0,
    archived: false,
    variants: channels.map(newVariant),
    comments: [] as { text: string; actor: string; at: string }[],
    history: [{ action: "create", actor, at: now() }] as Event[],
  };
}
export type PostResult = {
  channel: Channel; publishedAt: string; format: string; views: number; interactions: number; recordedAt: string;
};
export type Item = ReturnType<typeof createItem> & { artDirection?: string; results?: PostResult[]; publishingLock?: string; productionTaskId?: string; ideaId?: string };
function invalidate(v: Variant) {
  if (
    ["approved", "in_review", "published", "changes_requested"].includes(
      v.status,
    )
  )
    v.status = "in_production";
  v.snapshot = null;
  v.approvedBy = null;
}
export function editShared(item: Item, patch: Partial<z.infer<typeof shared>>) {
  const changed = (
    ["title", "brief", "campaign", "audience", "format"] as const
  ).some((k) => patch[k] !== undefined && patch[k] !== item[k]);
  Object.assign(item, patch);
  if (!changed) return;
  item.briefRevision++;
  for (const v of item.variants)
    if (v.status !== "published") {
      invalidate(v);
      v.revision++;
    }
}
/** The longest caption each platform takes, in characters. */
export const captionRoom = (on: string) => (on === "x" ? 280 : 2200);
export function editVariant(
  v: Variant,
  patch: Partial<Omit<Working, "channel">> & {
    status?: "idea" | "ready" | "in_production";
  },
) {
  invalidate(v);
  Object.assign(v, patch);
  v.revision++;
}
export const actions = z.enum(["submit", "approve", "changes", "publish"]);
/** Shared by submission and the editor's saved-version preflight. */
export function submissionIssues(item: Item, v: Variant): string[] {
  if (!item.productionTaskId) return [];
  const issues: string[] = [];
  const images = v.assets.filter(a => ["image/jpeg", "image/png", "image/webp"].includes(a.mime)).length;
  const videos = v.assets.filter(a => a.mime === "video/mp4").length;
  const count = v.assets.length;
  // Match the connected Instagram publisher; other channels retain still-image carousels.
  const carouselMedia = v.channel === "instagram"
    ? v.assets.every(a => a.mime === "image/jpeg" || a.mime === "video/mp4")
    : images === count;
  const carouselDescription = v.channel === "instagram" ? "JPEG images or MP4 videos" : "images";
  const requirements: Record<string, [boolean, string]> = {
    text: [count === 0, "Text posts cannot include media. Remove the attachment or change the format."],
    reel: [videos === 1 && images <= 1 && count === videos + images, "A reel needs one MP4 video and, optionally, one cover image."],
    carousel: [count >= 2 && count <= 10 && carouselMedia, `A carousel needs 2–10 ${carouselDescription}. For a single MP4 video, change the format to Reel; your uploaded file will be kept.`],
    story: [images + videos > 0 && images + videos === count, "A story needs at least one image or MP4 frame."],
    image: [images === 1 && count === 1, "An image post needs one image. For an MP4 video, change the format to Reel."],
  };
  const rule = requirements[item.format];
  if (!rule) issues.push("Choose Reel, Carousel, Story, Image post or Text post as the format.");
  else if (!rule[0]) issues.push(rule[1]);
  if (!v.script?.trim()) issues.push("Save the production script before submitting.");
  return issues;
}
export function review(
  item: Item,
  v: Variant,
  action: z.infer<typeof actions>,
  actor: string,
  owner: boolean,
  input: { reason?: string; publishedUrl?: string },
) {
  const conflict = () =>
    AppError.conflict(
      "This action is unavailable for the current variant status.",
    );
  if (action === "submit") {
    const issues = submissionIssues(item, v);
    if (issues.length) throw AppError.badRequest(issues.join(" "));
    if (["published", "in_review", "approved"].includes(v.status))
      throw conflict();
    const { title, brief, campaign, audience, format, briefRevision } = item;
    const { caption, channel, sourceUrl, intendedAt, script = "" } = v;
    v.snapshot = {
      title,
      brief,
      campaign,
      audience,
      format,
      briefRevision,
      caption,
      script,
      channel,
      sourceUrl,
      intendedAt,
      assets: structuredClone(v.assets),
      version: v.revision + 1,
      submittedAt: now(),
      submittedBy: actor,
    };
    v.status = "in_review";
  } else if (action === "publish") {
    if (v.status !== "approved" || !v.snapshot || !v.approvedBy)
      throw conflict();
    if (!input.publishedUrl)
      throw AppError.badRequest("Supply the published HTTPS URL.");
    v.publications.push({
      channel: v.channel,
      snapshot: structuredClone(v.snapshot),
      approvedBy: v.approvedBy,
      publishedBy: actor,
      publishedAt: now(),
      publishedUrl: input.publishedUrl,
    });
    v.status = "published";
  } else {
    if (v.status !== "in_review" || !v.snapshot) throw conflict();
    if (actor === v.snapshot.submittedBy && !(owner && input.reason?.trim()))
      throw AppError.forbidden(
        "Self-review requires an organization owner and a recorded reason.",
      );
    if (action === "approve") {
      v.status = "approved";
      v.approvedBy = actor;
    } else {
      if (!input.reason?.trim())
        throw AppError.badRequest("Describe the requested changes.");
      v.status = "changes_requested";
    }
  }
  v.revision++;
  item.history.push({
    action,
    actor,
    at: now(),
    channel: v.channel,
    version: v.snapshot?.version,
    ...(action === "submit" && v.snapshot
      ? { snapshot: structuredClone(v.snapshot) }
      : {}),
    ...(input.reason ? { reason: input.reason } : {}),
  });
}
