import { sessionFetch } from "@/lib/admin/session-client";
import { requireTeamSuccess, teamRequest, TeamRequestError } from "../team/api";

export const channels = {
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  x: "X",
} as const;

export const statuses = {
  idea: "Idea",
  ready: "Ready",
  in_production: "In production",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  published: "Published",
} as const;

export type Channel = keyof typeof channels;
export type Status = keyof typeof statuses;
export type ReviewAction = "submit" | "approve" | "changes" | "publish";
export type Asset = { id: string; mime: string; size: number };
export type Working = {
  channel: Channel;
  caption: string;
  script?: string;
  intendedAt: string | null;
  sourceUrl: string;
  assets: Asset[];
};
type Brief = { title: string; brief: string; campaign: string; audience: string; format: string };
export type Snapshot = Working & Brief & {
  version: number;
  briefRevision: number;
  submittedBy: string;
  submittedAt: string;
};
export type Variant = Working & {
  status: Status;
  revision: number;
  snapshot: Snapshot | null;
  approvedBy: string | null;
  publications: { snapshot: Snapshot; approvedBy: string; publishedBy: string; publishedAt: string; publishedUrl: string }[];
};
export type Item = Brief & {
  deleted?:boolean;
  capabilities?: Record<string,boolean>;
  id: string;
  projectId: string;
  revision: number;
  briefRevision: number;
  deadline: string | null;
  ownerId: string | null;
  contributorIds: string[];
  archived: boolean;
  variants: Variant[];
  comments: { text: string; actor: string; at: string }[];
  history: { action: string; actor: string; at: string; channel?: Channel; reason?: string; snapshot?: Snapshot }[];
};

export type VariantSummary = Pick<Variant, "channel" | "status" | "intendedAt" | "revision">;
export type ItemSummary = Pick<Item, "id" | "projectId" | "title" | "campaign" | "format" | "deadline" | "ownerId" | "contributorIds" | "archived" | "revision">
  & { variants: VariantSummary[] };

export function summarizeItem(item: Item): ItemSummary {
  const { id, projectId, title, campaign, format, deadline, ownerId, contributorIds, archived, revision, variants } = item;
  return {
    id, projectId, title, campaign, format, deadline, ownerId, contributorIds, archived, revision,
    variants: variants.map(({ channel, status, intendedAt, revision }) => ({ channel, status, intendedAt, revision })),
  };
}

const assetExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "application/pdf": "pdf",
};
const maxAssetBytes = 25 * 1024 * 1024;
export const assetTypes = Object.keys(assetExtensions);
export const assetFilename = (asset: Asset) => `${asset.id}.${assetExtensions[asset.mime] ?? "bin"}`;
export const contentApi = <T,>(path: string, method = "GET", body?: unknown) =>
  teamRequest<T>(`/content${path}`, method, body);

export const itemCollection = (projectId: string) => `/projects/${projectId}/items`;
export const assetUrl = (projectId: string, assetId: string) =>
  `/api/v2/content/projects/${projectId}/assets/${assetId}`;

export async function getItems(projectId: string) {
  const items: ItemSummary[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: ItemSummary[]; nextCursor: string | null } = await contentApi(
      itemCollection(projectId) + (cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""),
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return items;
}

function sendUpload(path: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v2/content${path}/assets`);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.timeout = 125_000;
    xhr.upload.onprogress = ({ loaded, lengthComputable, total }) => {
      if (lengthComputable) onProgress(Math.round((loaded / total) * 100));
    };
    xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }));
    xhr.onerror = () => reject(new Error("The upload connection was interrupted."));
    xhr.ontimeout = () => reject(new Error("The upload timed out."));
    xhr.send(file);
  });
}

export async function uploadAsset(path: string, file: File, onProgress: (percent: number) => void) {
  if (!assetTypes.includes(file.type)) throw new Error("Choose a JPEG, PNG, WebP, MP4, or PDF.");
  if (file.size < 1 || file.size > maxAssetBytes) throw new Error("Choose a non-empty file up to 25 MiB.");
  let response = await sendUpload(path, file, onProgress);
  if (response.status === 401 && (await sessionFetch("/api/admin/session")).ok) {
    onProgress(0);
    response = await sendUpload(path, file, onProgress);
  }
  await requireTeamSuccess(response);
  return (await response.json() as { asset: Asset }).asset;
}

export async function readAsset(projectId: string, asset: Asset, signal: AbortSignal) {
  const response = await sessionFetch(assetUrl(projectId, asset.id), { signal });
  await requireTeamSuccess(response);
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  const length = response.headers.get("content-length");
  if (!type || !assetTypes.includes(type) || type !== asset.mime
    || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maxAssetBytes || (length !== null && Number(length) !== asset.size)) {
    await response.body?.cancel();
    throw new Error("The server returned an invalid review asset.");
  }
  // Bound reads even when an intermediary omits the expected length header.
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The review asset is empty.");
  const buffer = new Uint8Array(asset.size);
  let offset = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > buffer.byteLength) {
        await reader.cancel();
        throw new Error("The review asset exceeded its expected size.");
      }
      buffer.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== buffer.byteLength) throw new Error("The review asset download was incomplete.");
  return new Blob([buffer], { type });
}

export const isAccessDenied = (error: unknown) =>
  error instanceof TeamRequestError && [401, 403, 404].includes(error.status);

export const isConflict = (error: unknown) => error instanceof TeamRequestError && error.status === 409;

const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" });
const indiaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const indiaTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const humanInstant = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export const dayKey = (value: string | Date) => indiaDay.format(new Date(value));
export const localInput = (value?: string | null) => value ? `${dayKey(value)}T${indiaTime.format(new Date(value))}` : "";
export const toInstant = (value: string) => value ? new Date(`${value}+05:30`).toISOString() : null;
export const formatDate = (value: string) => indiaDate.format(new Date(value));
export const formatInstant = (value: string) => humanInstant.format(new Date(value));
