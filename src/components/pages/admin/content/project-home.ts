import type { ItemSummary } from "./api";
import type { Row } from "./views";

export type PlannerView = "home" | "media" | "analytics" | "topics" | "saved" | "production" | "review" | "calendar" | "publishing";
export type ContentView = PlannerView | "channels";

export function contentPath(params: string, view: ContentView) {
  const query = new URLSearchParams(params);
  query.set("view", view);
  for (const key of ["item", "returnTo", "connected", "error"]) query.delete(key);
  if (view !== "calendar") { query.delete("day"); query.delete("platform"); }
  return "/admin/content?" + query;
}

export function contentView(requested: string | null, content: boolean, ideas: boolean, channels: boolean): ContentView | null {
  if (requested === "channels" && channels) return "channels";
  if (!content) return channels ? "channels" : null;
  if ((requested === "topics" || requested === "saved") && ideas) return requested;
  if (requested === "media" || requested === "analytics" || requested === "production" || requested === "review" || requested === "calendar" || requested === "publishing") return requested;
  return "home";
}

export const marketingProject = "6b0edcdd63642319d8242c9b";

export function resolveProject(projects: { id: string }[], requested: string | null) {
  return projects.find(p => p.id === requested)?.id ??
    projects.find(p => p.id === marketingProject)?.id ?? projects[0]?.id ?? "";
}

export function closeDraftPath(params: string) {
  const query = new URLSearchParams(params);
  const back = query.get("returnTo");
  if (query.has("item") && back && /^\/admin\/tasks(?:\?[^#\r\n]*)?$/.test(back)) return back;
  query.delete("item");
  query.delete("returnTo");
  return "/admin/content" + (query.size ? "?" + query : "");
}

function time(value?: string | null) {
  const date = value ? Date.parse(value) : NaN;
  return Number.isFinite(date) ? date : Infinity;
}

// Keep every review and planned date at channel level. Resume a multi-channel
// creative once, at the variant that needs changes first. Never infer a live
// publishing job from a date the author has merely proposed.
export function projectHome(items: ItemSummary[], userId: string) {
  const drafts: Row[] = [], reviews: Row[] = [];
  const priority = (row: Row) => row.variant?.status === "changes_requested" ? 0 : 1;
  const mine = ({ item }: Row) => Number(item.ownerId === userId || item.contributorIds.includes(userId));
  const due = (row: Row) => Math.min(time(row.item.deadline), time(row.variant?.intendedAt));
  const order = (a: Row, b: Row) => priority(a) - priority(b) || mine(b) - mine(a) || due(a) - due(b) || a.item.title.localeCompare(b.item.title);
  for (const item of items) {
    if (item.archived) continue;
    let draft: Row | undefined = item.variants.length ? undefined : { item };
    for (const variant of item.variants) {
      if (variant.status === "published") continue;
      const row = { item, variant };
      if (variant.status === "in_review") reviews.push(row);
      else if (variant.status !== "approved" && (!draft || order(row, draft) < 0)) draft = row;
    }
    if (draft) drafts.push(draft);
  }
  return {
    drafts: drafts.sort(order),
    reviews: reviews.sort((a,b) => due(a) - due(b) || order(a,b)),
  };
}

export function productionBreakdown(items:ItemSummary[]){
 const counts=new Map<string,{draft:number;review:number;approved:number;published:number}>();
 for(const item of items){
  if(item.archived)continue;
  for(const v of item.variants){
   const row=counts.get(v.channel)??{draft:0,review:0,approved:0,published:0};
   if(v.status==="in_review")row.review++;
   else if(v.status==="published")row.published++;
   else if(v.status==="approved")row.approved++;
   else row.draft++;
   counts.set(v.channel,row);
  }
 }
 return counts;
}

export function nextPlannedPost(items: ItemSummary[], now: number) {
  return items.flatMap(item => item.archived ? [] : item.variants
    .filter(variant => variant.status !== "published" && variant.intendedAt && Date.parse(variant.intendedAt) >= now)
    .map(variant => ({ item, variant })))
    .sort((a, b) => time(a.variant.intendedAt) - time(b.variant.intendedAt))[0];
}
