import {cancelTransfer,maxUploadBytes,transferUpload,uploadMimeTypes,validateUploadFile,type UploadProgress,type UploadResume,type UploadTransport} from "./upload-transfer";
export {validateUploadFile,UploadPendingError} from "./upload-transfer";
export type {UploadProgress,UploadResume} from "./upload-transfer";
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
export type PostResult={channel:Channel;publishedAt:string;format:string;views:number;interactions:number;recordedAt:string};
export type Item = Brief & {
  results?:PostResult[];
  artDirection?:string;
  publishingLock?:string;
  deleted?:boolean;
  capabilities?: Record<string,boolean>;
  reviewReadiness?: Partial<Record<Channel,{ready:boolean;issues:string[]}>>;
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
export type ItemSummary = Pick<Item, "results"|"artDirection"|"publishingLock"|"id" | "projectId" | "title" | "campaign" | "format" | "deadline" | "ownerId" | "contributorIds" | "archived" | "revision">
  & { variants: VariantSummary[] };

export function summarizeItem(item: Item): ItemSummary {
  const { id, projectId, title, campaign, format, deadline, ownerId, contributorIds, archived, revision, variants } = item;
  return {
    results:item.results,artDirection:item.artDirection,publishingLock:item.publishingLock,
    id, projectId, title, campaign, format, deadline, ownerId, contributorIds, archived, revision,
    variants: variants.map(({ channel, status, intendedAt, revision }) => ({ channel, status, intendedAt, revision })),
  };
}

const assetExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4", "application/pdf": "pdf",
};
export const assetTypes = uploadMimeTypes;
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

function sendUpload(url:string,method:string,file:Blob,headers:Record<string,string>,onBytes:(loaded:number)=>void,signal?:AbortSignal){
 return new Promise<Response>((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('Upload paused.','AbortError'));return;}
  const xhr=new XMLHttpRequest();xhr.open(method,url);for(const[name,value]of Object.entries(headers))xhr.setRequestHeader(name,value);xhr.timeout=125000;
  const abort=()=>xhr.abort(),cleanup=()=>signal?.removeEventListener('abort',abort);
  xhr.upload.onprogress=({loaded})=>onBytes(Math.min(file.size,loaded));
  xhr.onload=()=>{cleanup();if(!xhr.status){reject(Error('The upload connection was interrupted.'));return;}resolve(new Response(xhr.responseText,{status:xhr.status}));};
  xhr.onerror=()=>{cleanup();reject(Error('The upload connection was interrupted. Resume to retry.'));};
  xhr.ontimeout=()=>{cleanup();reject(Error('The upload timed out. Resume to retry.'));};
  xhr.onabort=()=>{cleanup();reject(new DOMException('Upload paused.','AbortError'));};
  signal?.addEventListener('abort',abort,{once:true});xhr.send(file);
 });
}
async function authenticatedUpload(url:string,method:string,file:Blob,headers:Record<string,string>,onBytes:(loaded:number)=>void,signal?:AbortSignal){
 let response=await sendUpload(url,method,file,headers,onBytes,signal);
 if(response.status===401&&!signal?.aborted&&(await fetch('/api/admin/session',{method:'PATCH',cache:'no-store',signal})).ok)response=await sendUpload(url,method,file,headers,onBytes,signal);
 await requireTeamSuccess(response);return response;
}
const uploadTransport:UploadTransport={
 async json(path,method,body,signal){const response=await sessionFetch('/api/v2/content'+path,{method,signal,headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});await requireTeamSuccess(response);return response.json();},
 async chunk(path,blob,hash,signal,onBytes){return(await authenticatedUpload('/api/v2/content'+path,'PUT',blob,{'content-type':'application/octet-stream','X-Chunk-SHA256':hash},onBytes,signal)).json();},
};
const uploadStorage=()=>{try{return window.localStorage;}catch{return undefined;}};
export type UploadOptions={resume:UploadResume;signal:AbortSignal;onState:(state:UploadProgress)=>void;scope:string};
export async function uploadAsset(path:string,file:File,onProgress:(percent:number)=>void,options?:UploadOptions){
 validateUploadFile(file);
 if(file.type==='video/mp4')return transferUpload(path,file,options?.resume??{eventId:crypto.randomUUID()},state=>{options?.onState(state);onProgress(state.phase==='hashing'?0:Math.floor(state.loaded/state.total*100));},uploadTransport,options?.signal,uploadStorage(),options?.scope);
 const response=await authenticatedUpload('/api/v2/content'+path+'/assets','POST',file,{'content-type':file.type},loaded=>{onProgress(Math.floor(loaded/file.size*100));options?.onState({phase:loaded===file.size?'completing':'uploading',loaded,total:file.size});},options?.signal);
 const asset=(await response.json() as {asset:Asset}).asset;
 if(!asset||!/^[a-f0-9]{24}$/i.test(asset.id)||asset.mime!==file.type||asset.size!==file.size)throw Error('The server has not confirmed a complete review asset.');
 return asset;
}
export async function cancelAssetUpload(path:string,file:File,resume:UploadResume,onRemaining?:(bytes:number)=>void){
 const transport:UploadTransport={...uploadTransport,json:async(...args)=>{const response=await uploadTransport.json(...args);if(Number.isSafeInteger(response.remainingBytes)&&(response.remainingBytes??-1)>=0)onRemaining?.(response.remainingBytes!);return response;}};
 return file.type==='video/mp4'?cancelTransfer(path,file,resume,transport,uploadStorage()):null;
}

export async function readAsset(projectId: string, asset: Asset, signal: AbortSignal) {
  const response = await sessionFetch(assetUrl(projectId, asset.id), { signal });
  await requireTeamSuccess(response);
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  const length = response.headers.get("content-length");
  if (!type || !assetTypes.includes(type) || type !== asset.mime
    || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maxUploadBytes(asset.mime) || (length !== null && Number(length) !== asset.size)) {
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

// "12 Dec 2026", the same day-month-year order as the date and time shown elsewhere.
const indiaDate = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
const indiaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const indiaTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const humanInstant = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

export const dayKey = (value: string | Date) => indiaDay.format(new Date(value));
export const localInput = (value?: string | null) => value ? `${dayKey(value)}T${indiaTime.format(new Date(value))}` : "";
export const toInstant = (value: string) => value ? new Date(`${value}+05:30`).toISOString() : null;
export const formatDate = (value: string) => indiaDate.format(new Date(value));
export const formatInstant = (value: string) => humanInstant.format(new Date(value));
