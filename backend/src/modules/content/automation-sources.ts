import { createHash } from "node:crypto";
export type Source = { id: string; title: string; url: string; publishedAt: string; retrievedAt: string; excerpt: string; updatedAt?:string; provenance?:"feed"|"web_search"|"manual" };
export const feeds = ["https://openai.com/news/rss.xml", "https://blog.google/technology/ai/rss/", "https://www.microsoft.com/en-us/research/feed/", "https://deepmind.google/blog/rss.xml", "https://techcrunch.com/feed/", "https://arstechnica.com/feed/"];
function plain(value: string) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]*>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/<\/?[a-z][^>]*>/gi, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
export function parseFeed(xml: string, feed: string, now: Date,freshnessHours=72): Source[] {
  // RSS extraction only: no XML entity expansion, arbitrary URLs or embedded instructions.
  const entries = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].slice(0, 300);
  const field = (item: string, tag: string) => plain(item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i"))?.[1] ?? "");
  return entries.flatMap(([ ,item]) => {
    try {
      if (!item) return [];
      const title=field(item,"title"), url = new URL(field(item,"link")), date=new Date(field(item,"pubDate"));
      const excerpt=(field(item,"description")||field(item,"content:encoded")||field(item,"summary")).slice(0,900);
      if (!title || !excerpt || url.protocol !== "https:" || url.hostname !== new URL(feed).hostname || url.username || url.password || !Number.isFinite(+date) || +date > +now || +now-+date>Math.min(168,Math.max(6,freshnessHours))*3600000) return [];
      url.hash="";
      return [{id:createHash("sha256").update(url.href).digest("hex"),title:title.slice(0,240),url:url.href,publishedAt:date.toISOString(),retrievedAt:now.toISOString(),excerpt,provenance:"feed" as const}];
    } catch { return []; }
  });
}
export async function boundedText(response: Response, max: number) {
  if (!response.ok) throw new Error(`Source returned HTTP ${response.status}`);
  const reader=response.body?.getReader(); if(!reader) throw new Error("Empty response");
  const chunks: Uint8Array[]=[];let size=0;
  try { for (;;) { const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error("Response exceeded limit");chunks.push(value); } }
  finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
  return Buffer.concat(chunks).toString("utf8");
}
export async function discoverSources(now: Date,freshnessHours=72) {
  const results=await Promise.allSettled(feeds.map(async url=>parseFeed(await boundedText(await fetch(url,{redirect:"error",signal:AbortSignal.timeout(20000),headers:{"User-Agent":"MapleStudiosContent/1.0"}}),2*1024*1024),url,now,freshnessHours)));
  const sources=results.flatMap(r=>r.status==="fulfilled"?r.value.slice(0,6):[]);
  return [...new Map(sources.map(s=>[s.id,s])).values()].sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,24);
}
