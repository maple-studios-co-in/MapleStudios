import type { Channel, Item, ItemSummary } from "./api";
import type { Row } from "./views";

export const platformColors = {instagram:"border-l-rose-600 bg-rose-50",facebook:"border-l-blue-600 bg-blue-50",linkedin:"border-l-teal-600 bg-teal-50",x:"border-l-slate-600 bg-slate-100"};

export function calendarDate(value:string | null, fallback:string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : fallback;
}

const dayMs = 86400000;
export function moveDate(day: string, offset: number) {
  return new Date(Date.parse(day+"T00:00:00Z") + offset * dayMs).toISOString().slice(0,10);
}
export function planWeek(day: string) {
  const monday = (new Date(day+"T00:00:00Z").getUTCDay()+6)%7;
  return Array.from({length:7},(_,i)=>moveDate(day,i-monday));
}

export function weeklyRows(items: ItemSummary[], days: string[], filter: string, dayOf: (iso:string)=>string) {
  const rows = new Map<string,Row[]>(days.map(day=>[day,[]]));
  for (const item of items) {
    if (item.archived) continue;
    for (const variant of item.variants) {
      if (!variant.intendedAt || filter !== "all" && filter !== variant.channel) continue;
      rows.get(dayOf(variant.intendedAt))?.push({item,variant});
    }
  }
  for (const entries of rows.values()) entries.sort((a,b)=>Date.parse(a.variant!.intendedAt!) - Date.parse(b.variant!.intendedAt!));
  return rows;
}

export type PlanTime = { channel: Channel; intendedAt: string };

// Creation and setting a time are separate existing API operations. Never
// submit a second create when a later save fails. Only touch new draft dates.
export async function applyPlanTimes(created: Item, times: PlanTime[],
  write: (channel: Channel, patch: {revision:number; variantRevision:number; intendedAt:string}) => Promise<Item>,
  saved: (item: Item) => void) {
  let item = created;
  for (const { channel, intendedAt } of times) {
    const variant = item.variants.find(v => v.channel === channel);
    if (!item.capabilities?.update || item.archived || item.publishingLock || !variant || variant.status !== "idea" || variant.intendedAt) {
      throw Error("Open the saved draft to check dates and access.");
    }
    item = await write(channel, {revision:item.revision, variantRevision:variant.revision, intendedAt});
    saved(item);
  }
  return item;
}
